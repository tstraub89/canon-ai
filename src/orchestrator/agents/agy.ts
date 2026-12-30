import { BACKEND_DISPLAY_NAMES } from '../../lib/pipeline-policy.js';
import { die, info, warn } from '../cli.js';
import { REPO_ROOT } from '../env.js';
import { runCommandOrDie } from '../git.js';
import { createSessionHealthTally, recordMetric } from '../metrics.js';
import { getAgyConfig } from '../policy.js';
import { CODEX_HEADLESS, LENS_HEADLESS, makePromptArgSafe, toResumePrompt } from '../prompts/helpers.js';
import { promptColdReviewAgy, type ColdReviewRange } from '../prompts/index.js';
import type { AgentBackend, AgentMetricsContext, AgentRunRequest, AgentRunResult, ColdReviewResult } from './backend.js';
import { AgentSessionError } from './errors.js';
import { formatLiveTick, streamProcess } from './stream.js';
import type { SessionHealth } from '../types.js';

function asObject(value: unknown): Record<string, unknown> | undefined {
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        return value as Record<string, unknown>;
    }
    return undefined;
}

async function streamAgy(command: string, prompt: string, model: string, resumeId: string | null, cwd: string, label: string) {
    let sessionId: string | null = null;
    let sawResult = false;
    let resultStatus: string | null = null;
    let response = '';
    let tokens: number | undefined;
    const health = createSessionHealthTally();
    const args = [
        '--output-format', 'stream-json', '--dangerously-skip-permissions', '--mode', 'accept-edits',
        '--model', model, ...(resumeId ? ['--conversation', resumeId] : []), '-p', prompt,
    ];
    const processResult = await streamProcess(command, args, {
        cwd,
        label,
        onLine(line) {
            let value: unknown;
            try { value = JSON.parse(line); } catch { return; }
            const event = asObject(value);
            if (!event) return;
            if (event.event === 'init' || event.event === 'step_update') {
                const tick = formatLiveTick(event);
                if (tick) console.log(tick);
            }
            if (event.event === 'init' && typeof event.conversation_id === 'string' && event.conversation_id.trim()) {
                sessionId = event.conversation_id;
            } else if (event.event === 'step_update') {
                const step = asObject(event.step_update);
                if (step?.step_type === 'tool' && step.tool_name === 'run_command') {
                    const parameters = asObject(asObject(step.tool_info)?.parameters);
                    health.command(typeof step.step_index === 'number' ? step.step_index : null, parameters?.CommandLine);
                } else if (step?.step_type === 'agent_response' && step.state === 'DONE') {
                    health.addReasoning(asObject(step.usage)?.thinking_tokens);
                }
            } else if (event.event === 'result') {
                sawResult = true;
                const result = asObject(event.result);
                resultStatus = typeof result?.status === 'string' ? result.status : null;
                response = typeof result?.response === 'string' ? result.response : '';
                const usage = asObject(result?.usage);
                const total = usage?.total_tokens;
                tokens = typeof total === 'number' ? total : undefined;
                health.setReasoningTotal(usage?.thinking_tokens);
            }
        },
    });
    return { ...processResult, sessionId, sawResult, resultStatus, response, tokens, health: health.snapshot() };
}

export function agyPromptArg(
    prompt: string,
    { interactive, resumeId, wrapForResume = true, headlessMode }:
        Pick<AgentRunRequest, 'interactive' | 'resumeId' | 'wrapForResume' | 'headlessMode'>,
): string {
    const safePrompt = makePromptArgSafe(prompt);
    const rendered = resumeId && wrapForResume ? toResumePrompt(safePrompt) : safePrompt;
    return interactive ? rendered : `${headlessMode === 'lens' ? LENS_HEADLESS : CODEX_HEADLESS}\n\n${rendered}`;
}

function agyFailureMessage(stderr: string, fallback: string): string {
    const maxLength = 500;
    const text = stderr.replace(/\s+/g, ' ').trim();
    if (!text) return fallback;
    return text.length > maxLength ? `…${text.slice(-(maxLength - 1))}` : text;
}

function missingSuccessMessage(result: Pick<Awaited<ReturnType<typeof streamAgy>>, 'sawResult' | 'resultStatus'>): string {
    const detail = result.sawResult ? `status ${result.resultStatus ?? 'unreadable'}` : 'no result event';
    return `agy exited 0 without a SUCCESS result (${detail})`;
}

export async function runAgy(
    prompt: string,
    interactive: boolean,
    resumeId: string | null,
    model: string,
    effort: string,
    metricsContext?: AgentMetricsContext,
    cwd = REPO_ROOT,
    wrapForResume = true,
    options: { agyBinary?: string; hasTerminal?: () => boolean; headlessMode?: 'lens'; metricAgent?: AgentRunRequest['metricAgent'] } = {},
): Promise<AgentRunResult> {
    if (interactive && !(options.hasTerminal?.() ?? (process.stdin.isTTY && process.stdout.isTTY))) {
        die('Interactive agy requires a terminal on stdin and stdout. Re-run from a terminal or omit --interactive for headless mode.');
    }
    const command = options.agyBinary ?? 'agy';
    const promptArg = agyPromptArg(prompt, { interactive, resumeId, wrapForResume, headlessMode: options.headlessMode });
    info(resumeId ? `Calling Gemini (agy, resuming ${resumeId.slice(0, 8)}...)...` : 'Calling Gemini (agy)...');
    info(`Model: ${model} | Effort: ${effort}`);

    const startMs = Date.now();
    if (interactive) {
        info(`Check that agy shows model ${model}. agy can fall back to another model in interactive mode.`);
        runCommandOrDie(command, ['--model', model, '--prompt-interactive', promptArg], { cwd });
        if (metricsContext) recordMetric({
            ...metricsContext, agent: options.metricAgent ?? 'agy', model, effort, durationMs: Date.now() - startMs, status: 'ok',
        });
        return { backend: 'agy', exitCode: 0, sessionId: null, capturedStdout: '', text: '' };
    }

    let success = false;
    let tokens: number | undefined;
    let health: SessionHealth | undefined;
    try {
        const result = await streamAgy(command, promptArg, model, resumeId, cwd, 'agy');
        tokens = result.tokens;
        health = result.health;
        if (result.response) process.stdout.write(`${result.response}\n`);

        if (result.spawnError) {
            throw new AgentSessionError({ agent: 'agy', kind: 'spawn_error', reason: `agy session spawn error: ${result.spawnError.message}` });
        }
        if (result.stalled) {
            throw new AgentSessionError({ agent: 'agy', kind: 'stalled', reason: 'agy session stalled' });
        }
        if (result.signal) {
            throw new AgentSessionError({ agent: 'agy', kind: 'signal', reason: `agy session received signal ${result.signal}`, signal: result.signal });
        }

        let exitCode = result.exitCode ?? 1;
        let failureMessage: string | undefined;
        if (exitCode !== 0) {
            const fallback = `agy exited with status ${exitCode}`;
            failureMessage = agyFailureMessage(result.capturedStderr, fallback);
            warn(`${fallback} — will verify phase completion via status.json.`);
        } else if (result.resultStatus !== 'SUCCESS') {
            const fallback = missingSuccessMessage(result);
            failureMessage = agyFailureMessage(result.capturedStderr, fallback);
            warn(`${fallback} — treating the run as failed; will verify phase completion via status.json.`);
            exitCode = 1;
        }
        success = exitCode === 0;
        return {
            backend: 'agy', exitCode, sessionId: result.sessionId,
            capturedStdout: result.capturedStdout, text: result.response, health,
            ...(failureMessage ? { failureMessage } : {}),
        };
    } finally {
        if (metricsContext) recordMetric({
            ...metricsContext, agent: options.metricAgent ?? 'agy', model, effort, durationMs: Date.now() - startMs,
            status: success ? 'ok' : 'failed', tokens, health,
        });
    }
}

export async function runColdAgyReview(
    range: ColdReviewRange,
    model: string,
    effort: string,
    cwd: string,
    metricsContext?: AgentMetricsContext,
    options: { agyBinary?: string; metricAgent?: AgentRunRequest['metricAgent'] } = {},
): Promise<ColdReviewResult> {
    const startMs = Date.now();
    info(`Model: ${model} | Effort: ${effort}`);
    const prompt = makePromptArgSafe(promptColdReviewAgy(range));
    const result = await streamAgy(options.agyBinary ?? 'agy', prompt, model, null, cwd, 'agy cold review');
    const success = result.resultStatus === 'SUCCESS' && result.exitCode === 0 &&
        result.response.trim() !== '' && !result.spawnError && !result.stalled && !result.signal;
    const durationMs = Date.now() - startMs;
    if (metricsContext) recordMetric({
        ...metricsContext, agent: options.metricAgent ?? 'agy', model, effort, durationMs,
        status: success ? 'ok' : 'failed', tokens: result.tokens,
    });
    const summary = result.spawnError?.message ?? (result.stalled ? 'agy cold review stalled'
        : result.signal ? `agy cold review received signal ${result.signal}`
        : result.exitCode !== 0 ? `agy exited with status ${result.exitCode ?? 1}`
        : result.resultStatus !== 'SUCCESS' ? missingSuccessMessage(result) : 'agy cold review returned an empty response');
    return {
        success, findings: result.response, durationMs,
        ...(success ? {} : { failureMessage: agyFailureMessage(result.capturedStderr, summary) }),
    };
}

export const agyBackend: AgentBackend = {
    id: 'agy',
    displayName: BACKEND_DISPLAY_NAMES.agy,
    resolveConfig(phase, tasks) {
        if (phase === 'human_review') {
            throw new Error(`agy has no config for phase ${phase}`);
        }
        return getAgyConfig(phase, tasks);
    },
    run(request) {
        const { model, effort } = agyBackend.resolveConfig(request.phase, request.tasks);
        return runAgy(request.prompt, request.interactive, request.resumeId, model, effort,
            request.metricsContext, request.cwd, request.wrapForResume, { headlessMode: request.headlessMode, metricAgent: request.metricAgent });
    },
    async coldReview(request) {
        if (!request.range) return { success: false, findings: '', durationMs: 0 };
        const { model, effort } = agyBackend.resolveConfig(request.phase, request.tasks);
        return runColdAgyReview(request.range, model, effort, request.cwd, request.metricsContext, { metricAgent: request.metricAgent });
    },
};
