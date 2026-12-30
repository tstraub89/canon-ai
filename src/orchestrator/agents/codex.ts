import { BACKEND_DISPLAY_NAMES, VALID_CODEX_EFFORTS } from '../../lib/pipeline-policy.js';
export { VALID_CODEX_EFFORTS } from '../../lib/pipeline-policy.js';
import type { AgentBackend, AgentRunRequest, ColdReviewResult } from './backend.js';
import { getCodexConfig } from '../policy.js';
import { AgentSessionError } from './errors.js';
import { REPO_ROOT } from '../env.js';
import { die, info, warn } from '../cli.js';
import { createSessionHealthTally, recordMetric } from '../metrics.js';
import { runCommandOrDie } from '../git.js';
import { CODEX_HEADLESS, LENS_HEADLESS, makePromptArgSafe, toResumePrompt } from '../prompts/helpers.js';
import { formatLiveTick, streamProcess } from './stream.js';
import type { CodexRunResult } from '../types.js';

// codex-rs/protocol/src/error.rs at rust-v0.177.4.
const CODEX_USAGE_LIMIT_PHRASES = [
    'hit your usage limit',
    'workspace is out of credits',
    'hit your spend cap',
    'quota exceeded. check your plan and billing details',
    'has reached its spend limit',
];

export function codexUsageLimit(exitCode: number | null, message: string | null): boolean {
    if (exitCode === null || exitCode === 0 || !message) return false;
    const lower = message.toLowerCase();
    return CODEX_USAGE_LIMIT_PHRASES.some(phrase => lower.includes(phrase));
}

type CodexFailureEvent = { type?: string; message?: unknown; error?: unknown };

export function createCodexFailureTracker() {
    let lastError: string | null = null;
    let lastTurnFailure: string | null = null;
    const selectedMessage = () => lastTurnFailure ?? lastError;
    return {
        observe(event: CodexFailureEvent): void {
            if (event.type !== 'error' && event.type !== 'turn.failed') return;
            const raw = event.type === 'error' ? event.message
                : event.error && typeof event.error === 'object' && 'message' in event.error ? event.error.message : null;
            if (typeof raw !== 'string') return;
            const line = raw.replace(/\s+/g, ' ').trim();
            if (!line) return;
            if (event.type === 'turn.failed') lastTurnFailure = line;
            else lastError = line;
        },
        message(): string | null {
            const message = selectedMessage();
            if (message === null) return null;
            const characters = Array.from(message);
            return characters.length > 500 ? characters.slice(0, 499).join('') + '…' : message;
        },
        usageLimit(exitCode: number | null): boolean {
            return codexUsageLimit(exitCode, selectedMessage());
        },
    };
}

export function invalidCodexEffortMessage(effort: string): string | null {
    if ((VALID_CODEX_EFFORTS as readonly string[]).includes(effort)) return null;
    return (
        `Invalid Codex reasoning effort "${effort}" — canon resolved this value for the current phase/size ` +
        `and passes it via \`--effort ${effort}\` (or \`-c model_reasoning_effort=${effort}\` interactively), but the Codex CLI only accepts: ` +
        `${VALID_CODEX_EFFORTS.join('|')}. This is a bug in canon rather than in your setup: config ` +
        `values are validated before resolution. Editing ` +
        `model_reasoning_effort in ~/.codex/config.toml will not help: the per-invocation override ` +
        `supersedes it. Please report this along with the task size and phase.`
    );
}

export function codexLaunchResumeId(resumeId: string | null, interactive: boolean): string | null {
    return interactive ? null : resumeId;
}

export function codexPromptArg(
    prompt: string,
    { interactive, resumeId, wrapForResume = true, headlessMode }:
        Pick<AgentRunRequest, 'interactive' | 'resumeId' | 'wrapForResume' | 'headlessMode'>,
): string {
    const safePrompt = makePromptArgSafe(prompt);
    const rendered = codexLaunchResumeId(resumeId, interactive) && wrapForResume ? toResumePrompt(safePrompt) : safePrompt;
    return interactive ? rendered : `${headlessMode === 'lens' ? LENS_HEADLESS : CODEX_HEADLESS}\n\n${rendered}`;
}

export async function runCodex(
    prompt: string,
    interactive: boolean,
    resumeId: string | null,
    model: string,
    effort: string,
    metricsContext?: { taskId: string; phase: string; iteration?: number; activeCwd?: string },
    cwd = REPO_ROOT,
    wrapForResume = true, // set false when the prompt is already purpose-built for a resumed session
    headlessMode?: 'lens',
    metricAgent?: AgentRunRequest['metricAgent'],
): Promise<CodexRunResult> {
    const invalidEffort = invalidCodexEffortMessage(effort);
    if (invalidEffort) die(invalidEffort);

    const launchResumeId = codexLaunchResumeId(resumeId, interactive);
    const effectivePrompt = codexPromptArg(prompt, { interactive, resumeId, wrapForResume, headlessMode });
    info(launchResumeId ? `Calling Codex (resuming ${launchResumeId.slice(0, 8)}...)...` : 'Calling Codex...');
    info(`Model: ${model} | Effort: ${effort}`);

    const startMs = Date.now();
    let status: 'ok' | 'failed' = 'ok';
    let tokens: number | undefined;
    let sessionId: string | null = null;
    const health = createSessionHealthTally();

    // Top-level interactive `codex` has no --effort flag; use -c.
    const interactiveEffortFlag = ['-c', `model_reasoning_effort=${effort}`];
    const execEffortFlag = ['--effort', effort];

    try {
        if (interactive) {
            console.log('');
            console.log('─── Opening interactive Codex session ───');
            console.log("Prompt loaded. You're in the driver's seat.");
            console.log('───────────────────────────────────────────');
            console.log('');
            runCommandOrDie('codex', ['-m', model, ...interactiveEffortFlag, '-C', cwd, effectivePrompt], { cwd });
            return {
                exitCode: 0,
                signal: null,
                spawnError: null,
                stalled: false,
                capturedStdout: '',
                capturedStderr: '',
                sessionId: null,
                text: '',
            };
        }

        const sandbox = headlessMode === 'lens' ? 'read-only' : 'workspace-write';
        const args = launchResumeId
            // `codex exec resume` has no --sandbox flag, so preserve the mode through config.
            ? ['exec', 'resume', launchResumeId, '--json', ...execEffortFlag, '-c', `sandbox_mode="${sandbox}"`, effectivePrompt, '-m', model]
            : ['exec', '--json', ...execEffortFlag, '--sandbox', sandbox, effectivePrompt, '-m', model, '-C', cwd];

        const displayChunks: string[] = [];
        let tokenTotal = 0;
        let sawUsage = false;

        const failures = createCodexFailureTracker();
        const onLine = (line: string): void => {
            let event: CodexFailureEvent & {
                thread_id?: string;
                item?: { type?: string; text?: string; name?: string; id?: string; command?: string };
                usage?: { input_tokens?: number; output_tokens?: number; reasoning_output_tokens?: number };
            };
            try { event = JSON.parse(line) as typeof event; } catch { return; }
            if (!event || typeof event !== 'object') return;
            failures.observe(event);
            const tick = formatLiveTick(event);
            if (tick) console.log(tick);
            if (event.type === 'thread.started' && typeof event.thread_id === 'string') {
                sessionId = event.thread_id;
            } else if (event.type === 'turn.completed' && event.usage) {
                tokenTotal += (event.usage.input_tokens ?? 0) + (event.usage.output_tokens ?? 0);
                sawUsage = true;
                health.addReasoning(event.usage.reasoning_output_tokens);
            } else if ((event.type === 'item.started' || event.type === 'item.completed') && event.item?.type === 'command_execution') {
                health.command(event.item.id ?? null, event.item.command);
            } else if (event.type === 'item.completed' && event.item?.type === 'agent_message' && event.item.text) {
                displayChunks.push(event.item.text);
            }
        };

        const result = await streamProcess('codex', args, {
            cwd,
            label: 'Codex',
            onLine,
        });

        if (sawUsage) tokens = tokenTotal;
        if (displayChunks.length > 0) {
            process.stdout.write(`${displayChunks.join('\n\n')}\n`);
        }

        const failed = result.exitCode !== 0 || result.spawnError || result.stalled || result.signal;
        const failureMessage = failed ? failures.message() : null;
        const report = failureMessage ? `; Codex reported: ${failureMessage}` : '';
        if (result.spawnError) {
            console.error(result.spawnError.message);
            status = 'failed';
            throw new AgentSessionError({ agent: 'codex', kind: 'spawn_error', failureMessage, reason: `codex session spawn error: ${result.spawnError.message}${report}` });
        }
        if (result.stalled) {
            status = 'failed';
            throw new AgentSessionError({ agent: 'codex', kind: 'stalled', failureMessage, reason: `codex session stalled${report}` });
        }
        if (result.signal) {
            status = 'failed';
            throw new AgentSessionError({ agent: 'codex', kind: 'signal', failureMessage, reason: `codex session received signal ${result.signal}${report}`, signal: result.signal });
        }

        if (result.exitCode !== 0) {
            status = 'failed';
            warn(`Codex exited with status ${result.exitCode ?? 0}${failureMessage ? `: ${failureMessage}` : ''} — will verify phase completion via status.json.`);
        }

        return {
            ...result,
            sessionId,
            text: displayChunks.join('\n\n'),
            health: health.snapshot(),
            failureMessage,
            usageLimit: failures.usageLimit(result.exitCode),
        };
    } catch (err) {
        status = 'failed';
        throw err;
    } finally {
        if (metricsContext) recordMetric({ ...metricsContext, agent: metricAgent ?? 'codex', model, effort, durationMs: Date.now() - startMs,
            status, tokens, health: interactive ? undefined : health.snapshot() });
    }
}

export async function runColdCodexReview(
    baseBranch: string,
    model: string,
    effort: string,
    activeCwd: string,
    metricsContext?: { taskId: string; phase: string; iteration?: number; activeCwd?: string },
    options: { codexBinary?: string; metricAgent?: AgentRunRequest['metricAgent'] } = {},
): Promise<ColdReviewResult> {
    const startMs = Date.now();
    const invalidEffort = invalidCodexEffortMessage(effort);
    if (invalidEffort) {
        if (metricsContext) {
            recordMetric({
                ...metricsContext,
                agent: options.metricAgent ?? 'codex',
                model,
                effort,
                durationMs: Date.now() - startMs,
                status: 'failed',
            });
        }
        die(invalidEffort);
    }

    info(`Model: ${model} | Effort: ${effort}`);
    const command = options.codexBinary ?? 'codex';
    const args = ['exec', 'review', '--json', '--effort', effort, '-c', 'sandbox_mode="read-only"', '--base', baseBranch, '-m', model];
    const displayChunks: string[] = [];
    let sawTurnCompleted = false;
    let tokenTotal = 0;
    let sawUsage = false;
    let success = false;
    let findings = '';

    try {
        const failures = createCodexFailureTracker();
        const onLine = (line: string): void => {
            let event: CodexFailureEvent & {
                item?: { type?: string; text?: string };
                usage?: { input_tokens?: number; output_tokens?: number };
            };
            try { event = JSON.parse(line) as typeof event; } catch { return; }
            if (!event || typeof event !== 'object') return;
            failures.observe(event);
            const tick = formatLiveTick(event);
            if (tick) console.log(tick);
            if (event.type === 'turn.completed') {
                sawTurnCompleted = true;
                // `codex exec review` reports an all-zero usage object regardless of actual
                // token spend (verified against codex-cli 0.144.5: plain `codex exec` returns
                // real counts on the identical event shape, `review` never does). Treat an
                // all-zero usage as unavailable rather than record a misleading "0".
                const turnTokens = (event.usage?.input_tokens ?? 0) + (event.usage?.output_tokens ?? 0);
                if (turnTokens > 0) {
                    tokenTotal += turnTokens;
                    sawUsage = true;
                }
            } else if (event.type === 'item.completed' && event.item?.type === 'agent_message' && event.item.text) {
                displayChunks.push(event.item.text);
            }
        };

        const result = await streamProcess(command, args, {
            cwd: activeCwd,
            label: 'Codex cold review',
            onLine,
        });
        findings = displayChunks.join('\n\n');
        // A review is "obtained" only when the stream ran to completion (`turn.completed`).
        // Captured findings from a stream that crashed/truncated before completing (e.g. a
        // rate-limit or process error after a partial `agent_message`) are incomplete and must
        // not be fed to the foreman as a finished review. We gate on the completion event rather
        // than the exit code so a complete review followed by a benign non-zero teardown still
        // counts as obtained (AC-2: "obtained" = a review that ran, not a non-zero-on-findings code).
        success =
            findings.trim().length > 0 &&
            sawTurnCompleted &&
            !result.spawnError &&
            !result.stalled &&
            !result.signal;

        const failureMessage = success ? null : failures.message();
        return {
            success,
            ...(failureMessage ? { failureMessage } : {}),
            ...(!success && failures.usageLimit(result.exitCode) ? { usageLimit: true } : {}),
            findings,
            durationMs: Date.now() - startMs,
        };
    } finally {
        if (metricsContext) {
            recordMetric({
                ...metricsContext,
                agent: options.metricAgent ?? 'codex',
                model,
                effort,
                durationMs: Date.now() - startMs,
                status: success ? 'ok' : 'failed',
                tokens: sawUsage ? tokenTotal : undefined,
            });
        }
    }
}


export const codexBackend: AgentBackend = {
    id: 'codex',
    displayName: BACKEND_DISPLAY_NAMES.codex,
    resolveConfig(phase, tasks) {
        if (phase === 'human_review') {
            throw new Error(`Codex has no config for phase ${phase}`);
        }
        return getCodexConfig(phase, tasks);
    },
    async run(request) {
        const cfg = codexBackend.resolveConfig(request.phase, request.tasks);
        const result = await runCodex(request.prompt, request.interactive, request.resumeId,
            cfg.model, cfg.effort, request.metricsContext, request.cwd, request.wrapForResume, request.headlessMode, request.metricAgent);
        return { backend: codexBackend.id, sessionId: result.sessionId, exitCode: result.exitCode,
            capturedStdout: result.capturedStdout, text: result.text, health: result.health,
            ...(result.failureMessage ? { failureMessage: result.failureMessage } : {}),
            ...(result.usageLimit ? { usageLimit: true } : {}),
        };
    },
    coldReview(request) {
        const cfg = codexBackend.resolveConfig(request.phase, request.tasks);
        return runColdCodexReview(request.baseBranch, cfg.model, cfg.effort, request.cwd, request.metricsContext, { metricAgent: request.metricAgent });
    },
};
