import {
    ANCHORED_LENS_RETURN, COLD_CLAUDE_LENS_RETURN, PLAN_LIMIT, codexLimitEvents, combinedOutput, prepareReviewEntryMainFixture, readAgentInvocations,
    runMainInline, setupInvocationLoggingCliTools, withTempDir,
} from './run-task-safety-helpers.js';
import { agentBackendById, agentBackendFor, type AgentBackend, type AgentRunRequest, type ColdReviewRequest } from '../src/orchestrator/agents/backend.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';

import { AgentSessionError } from '../src/orchestrator/agents/errors.js';
import { requireCodeReviewSection, roleConfigFor } from '../src/orchestrator/policy.js';
import { CODEX_HEADLESS } from '../src/orchestrator/prompts/helpers.js';
import { invalidCodexEffortMessage, runCodex, runColdCodexReview } from '../src/orchestrator/agents/codex.js';
import { claudePromptArg } from '../src/orchestrator/agents/claude.js';
import { promptColdReviewClaude } from '../src/orchestrator/prompts/index.js';
import { recordMetric } from '../src/orchestrator/metrics.js';
import { CODE_REVIEW_PROMPT_BYTE_BUDGET, isValidAnchoredLensReturn, isValidColdLensReturn, findUnjudgedFullSendFilesFromData, runCodeReviewPhase, type CodeReviewPhaseDeps } from '../src/orchestrator/phases/code-review.js';
import { writeColdCodexArchive, findColdCodexArchiveForRound, hasMalformedColdCodexArchive, writeRoundRecord, hasConflictingRoundRecords, ROUND_RECORD_PREFIX } from '../src/orchestrator/review-archive.js';
import { getPathsInRange, getDeltaLineStats, resolveCommit, resolveMergeBase, isAncestorCommit, getScopedDiffInRange } from '../src/orchestrator/git.js';
import { evaluateCodeReviewLoop, evaluateSpecReviewLoop } from '../src/orchestrator/review-loop.js';
import { deriveTopLevelStatus, readStatus, writeStatusToFile } from '../src/orchestrator/state.js';
import type { PipelineState, StatusJson, TaskContext, Verdict } from '../src/orchestrator/types.js';

async function withTempTasksAsync<T>(fn: (tasksRoot: string, activeCwd: string) => Promise<T>): Promise<T> {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'run-task-code-review-'));
    const tasksRoot = path.join(root, 'tasks');
    const activeCwd = path.join(root, 'worktree');
    const previousTasks = process.env.CANON_TASKS_DIR_OVERRIDE;
    process.env.CANON_TASKS_DIR_OVERRIDE = tasksRoot;
    try {
        fs.mkdirSync(tasksRoot, { recursive: true });
        fs.mkdirSync(activeCwd, { recursive: true });
        return await fn(tasksRoot, activeCwd);
    } finally {
        if (previousTasks === undefined) delete process.env.CANON_TASKS_DIR_OVERRIDE;
        else process.env.CANON_TASKS_DIR_OVERRIDE = previousTasks;
        fs.rmSync(root, { recursive: true, force: true });
    }
}

function makeCodeReviewStatus(taskId: string): StatusJson {
    return {
        id: taskId,
        title: taskId,
        status: 'code_review',
        created: '2026-06-26',
        updated: '2026-06-26',
        branch: '',
        base_branch: 'main',
        task_size: 'M',
        delicate: false,
        human_spec_gate: false,
        full_send: false,
        worktree: false,
        phases: {
            spec: { status: 'done', agent: 'claude' },
            spec_review: { status: 'done', agent: 'codex', verdict: 'approved', iterations: 0 },
            plan: { status: 'done', agent: 'claude' },
            implement: { status: 'done', agent: 'codex' },
            code_review: {
                status: 'pending',
                agent: 'claude',
                verdict: '',
                iterations: 0,
                iterations_current_loop: 0,
                iterations_total: 0,
                changes_requested_total: 0,
                preflight_rejections_current_loop: 0,
                preflight_rejections_total: 0,
                auto_block_count: 0,
            },
            qa: { status: 'pending', agent: 'claude' },
            human_review: { status: 'pending', agent: 'human' },
        },
        escalations: [],
        sessions: {},
    };
}

function writeTask(tasksRoot: string, taskId: string): void {
    const taskDir = path.join(tasksRoot, taskId);
    fs.mkdirSync(taskDir, { recursive: true });
    writeStatusToFile(path.join(taskDir, 'status.json'), makeCodeReviewStatus(taskId));
    fs.writeFileSync(path.join(taskDir, 'spec.md'), [
        '# Spec',
        '',
        '## Acceptance Criteria',
        '',
        '- [ ] AC-1: Fixture behavior',
        '',
        '## Validation Required',
        '',
        '- [x] `npm test`',
        '',
    ].join('\n'), 'utf8');
    fs.writeFileSync(path.join(taskDir, 'handoff.md'), [
        `# Implementation Handoff: ${taskId}`,
        '',
        '## Changes',
        '',
        '| File | What Changed |',
        '|---|---|',
        '| `src/foo.ts` | fixture change |',
        '',
        '## AC Coverage',
        '',
        '| AC | Status | Evidence |',
        '|---|---|---|',
        '| AC-1: Fixture behavior | Met | fixture evidence |',
        '',
        '## Self-Check',
        '',
        '| Check | Evidence |',
        '|---|---|',
        '| Test integrity | N/A — fixture handoff |',
        '| Restatement sweep | N/A — fixture handoff |',
        '| Sibling parity | N/A — fixture handoff |',
        '',
        '## Validation Outcomes',
        '',
        '| Check | Result | Notes |',
        '|---|---|---|',
        '| `npm test` | Pass | fixture |',
        '',
    ].join('\n'), 'utf8');
}

function taskContext(taskId: string): TaskContext {
    const status = readStatus(taskId);
    const codeReview = status.phases.code_review;
    return {
        taskId,
        title: status.title ?? taskId,
        specReviewVerdict: 'approved',
        iterations: codeReview?.iterations ?? 0,
        iterations_current_loop: codeReview?.iterations_current_loop ?? 0,
        iterations_total: codeReview?.iterations_total ?? 0,
        rerouteCount: codeReview?.reroute_count ?? 0,
        status,
    };
}

function makeState(taskIds: readonly string[]): PipelineState {
    return {
        tasks: taskIds.map(taskContext),
        provider: 'mixed', tier: 'full',
        isBundle: taskIds.length > 1,
    };
}

function reviewLoopContext(options: {
    taskId?: string;
    specCurrent?: number;
    codeCurrent?: number;
    preflightCurrent?: number;
    specTotal?: number;
    codeTotal?: number;
    specStatus?: 'pending' | 'done';
    implementStatus?: 'pending' | 'done';
} = {}): TaskContext {
    const taskId = options.taskId ?? 'task-a';
    const status = makeCodeReviewStatus(taskId);
    const specCurrent = options.specCurrent ?? 0;
    const codeCurrent = options.codeCurrent ?? 0;
    const preflightCurrent = options.preflightCurrent ?? 0;
    status.phases.spec = {
        status: options.specStatus ?? 'pending',
        agent: 'claude',
    };
    status.phases.spec_review = {
        status: 'pending',
        agent: 'codex',
        verdict: '',
        iterations: specCurrent,
        iterations_current_loop: specCurrent,
        iterations_total: options.specTotal ?? specCurrent,
    };
    status.phases.implement = {
        status: options.implementStatus ?? 'pending',
        agent: 'codex',
    };
    status.phases.code_review = {
        ...status.phases.code_review!,
        iterations: codeCurrent,
        iterations_current_loop: codeCurrent,
        iterations_total: options.codeTotal ?? codeCurrent,
        preflight_rejections_current_loop: preflightCurrent,
    };
    return {
        taskId,
        title: taskId,
        specReviewVerdict: '',
        iterations: codeCurrent,
        iterations_current_loop: codeCurrent,
        iterations_total: options.codeTotal ?? codeCurrent,
        rerouteCount: 0,
        status,
    };
}

function resumePhase(reason: string): string | undefined {
    return reason.match(/Resuming after raising the cap runs `([a-z_]+)`/)?.[1];
}

function writeFakeCodexScript(dir: string, body: string): string {
    const scriptPath = path.join(dir, 'fake-codex.mjs');
    fs.writeFileSync(scriptPath, `#!/usr/bin/env node\n${body}\n`, { mode: 0o755 });
    return scriptPath;
}

async function withMetricsFileAsync<T>(dir: string, fn: (metricsFile: string) => Promise<T>): Promise<T> {
    const metricsFile = path.join(dir, 'pipeline-invocations.md');
    const previous = process.env.CANON_METRICS_FILE_OVERRIDE;
    process.env.CANON_METRICS_FILE_OVERRIDE = metricsFile;
    try {
        return await fn(metricsFile);
    } finally {
        if (previous === undefined) delete process.env.CANON_METRICS_FILE_OVERRIDE;
        else process.env.CANON_METRICS_FILE_OVERRIDE = previous;
    }
}

function readMetricRows(metricsFile: string): string[][] {
    return fs.readFileSync(metricsFile, 'utf8')
        .split('\n')
        .filter(line => /^\| 20\d\d-/.test(line))
        .map(line => line.split('|').slice(1, -1).map(cell => cell.trim()));
}

async function captureDie(fn: () => Promise<unknown>): Promise<string> {
    const originalExit: typeof process.exit = process.exit.bind(process);
    const originalError = console.error;
    const errors: string[] = [];
    process.exit = (code?: string | number | null): never => {
        throw Object.assign(new Error('process.exit'), { code });
    };
    console.error = (...args: unknown[]): void => { errors.push(args.map(String).join(' ')); };
    try {
        await assert.rejects(fn, (error: unknown) => isProcessExitError(error, 1));
    } finally {
        process.exit = originalExit;
        console.error = originalError;
    }
    return errors.join('\n');
}

function assertInvalidEffortMessage(message: string): void {
    assert.match(message, /ultra/);
    assert.match(message, /none\|minimal\|low\|medium\|high\|xhigh\|max/);
    // The actionable negative: editing the user's own Codex config cannot fix
    // this, because canon's `-c model_reasoning_effort=` supersedes it.
    assert.match(message, /per-invocation override supersedes it/);
    assert.match(message, /~\/\.codex\/config\.toml/);
    // Config values are validated before resolution; a bad spawn value is a canon bug.
    assert.match(message, /bug in canon/);
    assert.doesNotMatch(message, /not configurable/);
    assert.doesNotMatch(message, /\bsrc\//);
}

void test('Codex max effort is accepted while unknown effort remains rejected', () => {
    assert.equal(invalidCodexEffortMessage('max'), null);
    assert.notEqual(invalidCodexEffortMessage('ultra'), null);
});

function makeDeps(options: {
    activeCwd: string;
    events: string[];
    coldSuccess?: boolean;
    findings?: string;
    onClaude?: (prompt: string, request: AgentRunRequest) => void;
    onLens?: (request: ColdReviewRequest | AgentRunRequest) => void;
    anchoredReturns?: string[];
    coldClaudeReturns?: string[];
}): CodeReviewPhaseDeps {
    const coldBackend: AgentBackend = {
        id: 'codex', displayName: 'Codex',
        resolveConfig: () => ({ model: 'mini-from-policy', effort: 'high' }),
        run: () => Promise.reject(new Error('unexpected cold session run')),
        coldReview: request => {
            const { model, effort } = coldBackend.resolveConfig(request.phase, request.tasks);
            options.events.push(`cold:${model}:${effort}:${request.cwd}:${request.metricsContext?.taskId}:${request.metricsContext?.iteration}`);
            return Promise.resolve({ success: options.coldSuccess ?? true,
                findings: options.findings ?? '[P2] src/foo.ts:10 - null deref', durationMs: 1 });
        },
    };
    const reviewerBackend: AgentBackend = {
        id: 'claude', displayName: 'Claude',
        resolveConfig: () => ({ model: 'sonnet', effort: 'high', budget: '20.00' }),
        coldReview: request => {
            options.events.push('cold-claude');
            options.onLens?.(request);
            return Promise.resolve({ success: true, findings: options.coldClaudeReturns?.shift() ?? COLD_CLAUDE_LENS_RETURN, durationMs: 1 });
        },
        run: request => {
            if (request.headlessMode === 'lens') {
                options.events.push('anchored');
                options.onLens?.(request);
                return Promise.resolve({ backend: 'claude', exitCode: 0, capturedStdout: '',
                    sessionId: 'anchored-session', text: options.anchoredReturns?.shift() ?? ANCHORED_LENS_RETURN });
            }
            options.events.push('foreman');
            options.onClaude?.(request.prompt, request);
            return Promise.resolve({ backend: 'claude', exitCode: 0, capturedStdout: '',
                sessionId: 'claude-session', text: '' });
        },
    };
    return {
        verifyBranch: () => { options.events.push('verifyBranch'); },
        getBaseBranch: () => 'main',
        getActiveCwd: () => options.activeCwd,
        getAffectedFiles: () => ({ ok: true, files: [] }),
        verifyHandoffAgainstDiff: () => [],
        getScopedDiff: () => ({ diff: 'diff --git a/src/foo.ts b/src/foo.ts\n', truncated: false }),
        getScopedDiffInRange: () => ({ diff: 'delta diff\n', truncated: false }),
        getPathsInRange: () => ['src/foo.ts'],
        getDeltaLineStats: () => [{ path: 'src/foo.ts', added: 1, deleted: 0 }],
        resolveCommit: ref => ref === 'HEAD' ? 'a'.repeat(40) : ref,
        resolveMergeBase: () => 'c'.repeat(40),
        isAncestorCommit: () => true,
        getEffectiveSize: () => 'M',
        findColdCodexArchiveForRound: () => null,
        hasMalformedColdCodexArchive: () => false,
        writeColdCodexArchive,
        writeRoundRecord,
        hasConflictingRoundRecords: () => false,
        getMaxReviewLoops: () => 3,
        requireCodeReviewSection: () => ({}),
        agentBackendFor: () => reviewerBackend,
        agentBackendById: id => {
            if (id === 'claude') return reviewerBackend;
            if (id === 'agy') return { ...coldBackend, id: 'agy', displayName: 'Gemini' };
            return coldBackend;
        },
    };
}

function assertAbsentLensArtifacts(taskDir: string): void {
    assert.deepEqual(fs.readdirSync(taskDir).filter(name => /^review-(?:anchored|cold-|round-)/.test(name)), []);
}

function gitAt(cwd: string, ...args: string[]): string {
    return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function initReviewRepo(cwd: string): string {
    gitAt(cwd, 'init', '-b', 'main');
    gitAt(cwd, 'config', 'user.email', 'test@example.com');
    gitAt(cwd, 'config', 'user.name', 'Test');
    fs.mkdirSync(path.join(cwd, 'src'));
    fs.writeFileSync(path.join(cwd, 'src/a.ts'), 'first\n');
    fs.writeFileSync(path.join(cwd, 'src/b.ts'), 'second\n');
    gitAt(cwd, 'add', '.');
    gitAt(cwd, 'commit', '-m', 'base');
    gitAt(cwd, 'branch', 'feature');
    gitAt(cwd, 'switch', 'feature');
    fs.appendFileSync(path.join(cwd, 'src/a.ts'), 'task\n');
    gitAt(cwd, 'add', '.');
    gitAt(cwd, 'commit', '-m', 'task');
    return gitAt(cwd, 'rev-parse', 'HEAD');
}

function runCheckAndRouteInFixture(
    tasksRoot: string, activeCwd: string, taskIds: string | readonly string[], env: NodeJS.ProcessEnv = {},
    initialExit?: { backend: 'codex' | 'agy'; status: number; message: string },
): { status: number | null; output: string } {
    const ids = typeof taskIds === 'string' ? [taskIds] : [...taskIds];
    const script = [
        `import { checkAndRoute, setLastCodexExitStatusForTest } from ${JSON.stringify(path.join(process.cwd(), 'src/orchestrator/main.ts'))};`,
        initialExit ? `setLastCodexExitStatusForTest(${initialExit.status}, ${JSON.stringify(initialExit.backend)}, ${JSON.stringify(initialExit.message)});` : '',
        `await checkAndRoute('code_review', ${JSON.stringify(ids)});`,
    ].join('\n');
    const result = spawnSync(process.execPath, [
        '--import', path.join(process.cwd(), 'tests/md-loader-register.mjs'),
        '--import', import.meta.resolve('tsx'), '--input-type=module', '-e', script,
    ], {
        cwd: activeCwd,
        env: { ...process.env, ...env, CANON_TASKS_DIR_OVERRIDE: tasksRoot },
        encoding: 'utf8',
    });
    return { status: result.status, output: String(result.stdout) + String(result.stderr) };
}

function realGitDeps(activeCwd: string, events: string[], onClaude?: (prompt: string) => void): CodeReviewPhaseDeps {
    const deps = makeDeps({ activeCwd, events, onClaude });
    deps.getPathsInRange = getPathsInRange;
    deps.getDeltaLineStats = getDeltaLineStats;
    deps.resolveCommit = resolveCommit;
    deps.resolveMergeBase = resolveMergeBase;
    deps.isAncestorCommit = isAncestorCommit;
    deps.getScopedDiffInRange = getScopedDiffInRange;
    deps.findColdCodexArchiveForRound = findColdCodexArchiveForRound;
    deps.hasMalformedColdCodexArchive = hasMalformedColdCodexArchive;
    deps.hasConflictingRoundRecords = hasConflictingRoundRecords;
    return deps;
}

function writeRoundTwoTask(tasksRoot: string, taskId: string): void {
    writeTask(tasksRoot, taskId);
    const dir = path.join(tasksRoot, taskId);
    fs.writeFileSync(path.join(dir, 'review.md'), '# Review\n\n## Stage 1\n\nfilled\n');
    const status = readStatus(taskId);
    status.phases.code_review!.iterations = 1;
    status.phases.code_review!.iterations_current_loop = 1;
    writeStatusToFile(path.join(dir, 'status.json'), status);
}

function isProcessExitError(error: unknown, code: number): boolean {
    return error instanceof Error &&
        error.message === 'process.exit' &&
        'code' in error &&
        error.code === code;
}

async function expectExitTwo(fn: () => Promise<unknown>): Promise<void> {
    const originalExit: typeof process.exit = process.exit.bind(process);
    process.exit = (code?: string | number | null): never => {
        throw Object.assign(new Error('process.exit'), { code });
    };
    try {
        await assert.rejects(fn, (error: unknown) => isProcessExitError(error, 2));
    } finally {
        process.exit = originalExit;
    }
}

function addAffectedFile(tasksRoot: string, taskId: string, file: string): void {
    fs.appendFileSync(path.join(tasksRoot, taskId, 'spec.md'), [
        '', '## Amendment (full-send scope)', '', '### Affected Files', '', '| File | Change |',
        '|---|---|', `| \`${file}\` | fixture reason |`, '',
    ].join('\n'));
}

function writeFilledReview(tasksRoot: string, taskId: string, verdict: 'Approved' | 'Changes requested'): void {
    fs.writeFileSync(path.join(tasksRoot, taskId, 'review.md'),
        `# Code Review\n\n## Stage 1\n\nReviewed.\n\n## Final Verdict\n\n- [x] ${verdict}\n`);
}

for (const fullSend of [false, true]) {
    void test(`unreadable scope blocks before handoff routing (full_send=${fullSend})`, { concurrency: false }, async () => {
        await withTempTasksAsync(async (tasksRoot, activeCwd) => {
            const id = 'unreadable';
            writeTask(tasksRoot, id);
            const status = readStatus(id);
            status.full_send = fullSend;
            writeStatusToFile(path.join(tasksRoot, id, 'status.json'), status);
            const events: string[] = [];
            const deps = makeDeps({ activeCwd, events });
            deps.getAffectedFiles = () => ({ ok: false, stderr: "fatal: ambiguous argument 'no-such-base...HEAD': unknown revision" });
            deps.verifyHandoffAgainstDiff = () => {
                events.push('handoffDiff');
                return ["git diff failed: fatal: ambiguous argument 'no-such-base...HEAD': unknown revision"];
            };
            await expectExitTwo(() => runCodeReviewPhase(makeState([id]), false, null, deps));
            assert.deepEqual(events, ['verifyBranch']);
            const blocked = readStatus(id);
            assert.equal(blocked.phases.code_review?.status, 'blocked');
            assert.notEqual(blocked.phases.code_review?.verdict, 'changes_requested');
            assert.equal(blocked.phases.code_review?.preflight_rejections_current_loop, 0);
            const reason = JSON.stringify(blocked.escalations);
            assert.match(reason, /could not verify scope/);
            assert.match(reason, /unknown revision/);
            assert.doesNotMatch(reason, /src\//);
            const reviewPath = path.join(tasksRoot, id, 'review.md');
            if (fs.existsSync(reviewPath)) assert.doesNotMatch(fs.readFileSync(reviewPath, 'utf8'), /## Pre-Flight Rejection/);
        });
    });
}

const failingScopeVerdicts: readonly (readonly Verdict[])[] = [
    ['approved'], ['approved', 'approved_with_nits'],
    ['spec_gap'], ['approved', 'spec_gap'],
    ['changes_requested'], ['approved', 'changes_requested'], ['approved', 'needs_re_review'],
];
for (const verdicts of failingScopeVerdicts) {
    void test(`unreadable full-send scope preserves bundle precedence: ${verdicts.join(', ')}`, { concurrency: false }, async () => {
        await withTempTasksAsync((tasksRoot, activeCwd) => {
            initReviewRepo(activeCwd);
            const ids = verdicts.map((verdict, index) => {
                const id = `fail-${index}`;
                writeTask(tasksRoot, id);
                const status = readStatus(id);
                status.full_send = true;
                status.base_branch = 'no-such-base';
                status.phases.code_review!.status = 'done';
                status.phases.code_review!.verdict = verdict;
                writeStatusToFile(path.join(tasksRoot, id, 'status.json'), status);
                if (verdict !== 'spec_gap') writeFilledReview(tasksRoot, id,
                    verdict === 'changes_requested' || verdict === 'needs_re_review' ? 'Changes requested' : 'Approved');
                return id;
            });
            const result = runCheckAndRouteInFixture(tasksRoot, activeCwd, ids);
            const specGap = verdicts.includes('spec_gap');
            const reroutes = !specGap && verdicts.some(v => v === 'changes_requested' || v === 'needs_re_review');
            assert.equal(result.status, reroutes ? 0 : 2, result.output);
            if (specGap) {
                for (const text of [/SPEC GAP/, /FIX/, /BLESS/]) assert.match(result.output, text);
                assert.doesNotMatch(result.output, /--pr will still reject/);
                assert.doesNotMatch(result.output, /re-run `canon run|and re-run, or/);
                assert.match(result.output, new RegExp(`canon run ${ids.join(' ')} --reroute`));
                assert.match(result.output, /verify scope manually.*before blessing/);
                assert.match(result.output, /\n  Git error: .*no-such-base/);
            }
            for (const id of ids) {
                const status = readStatus(id);
                if (reroutes) {
                    assert.equal(status.phases.implement?.status, 'pending');
                    assert.equal(status.phases.code_review?.status, 'pending');
                } else {
                    assert.equal(status.phases.code_review?.status, 'blocked');
                    const reason = JSON.stringify(status.escalations);
                    assert.match(reason, /no-such-base/);
                    assert.match(reason, /unknown revision/);
                    assert.doesNotMatch(reason, /src\//);
                    if (specGap) {
                        assert.match(reason, /spec_gap verdict/);
                        assert.match(reason, /scope could not be verified/i);
                        assert.doesNotMatch(reason, /--pr will still reject/);
                        assert.doesNotMatch(reason, /re-run `canon run|and re-run, or/);
                        assert.match(reason, new RegExp(`FIX: .*canon run ${ids.join(' ')} --reroute`));
                        assert.match(reason, /verify scope manually before blessing/);
                        assert.match(reason, /Git error:/);
                        assert.doesNotMatch(reason, /Full-send code review could not verify scope/);
                    } else {
                        assert.match(reason, /could not verify scope/);
                        for (const verdict of verdicts) assert.ok(reason.includes(verdict));
                        assert.match(reason, new RegExp(`canon run ${ids.join(' ')}`));
                    }
                }
            }
            return Promise.resolve();
        });
    });
}

void test('scope pre-flight blocks normal runs without consuming review counters, then resumes at Round 1', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        writeTask(tasksRoot, 'scope');
        const events: string[] = [];
        const deps = makeDeps({ activeCwd, events, onClaude: prompt => {
            assert.match(prompt, /This is Round 1/);
            assert.doesNotMatch(prompt, /Full-Send Scope Judgment/);
            writeFilledReview(tasksRoot, 'scope', 'Approved');
        } });
        deps.getAffectedFiles = () => ({ ok: true, files: ['src/extra-helper.ts'] });
        await expectExitTwo(() => runCodeReviewPhase(makeState(['scope']), false, null, deps));
        assert.deepEqual(events, ['verifyBranch']);
        const blocked = readStatus('scope');
        assert.equal(blocked.phases.code_review?.status, 'blocked');
        assert.match((blocked.escalations ?? []).map(e => JSON.stringify(e)).join('\n'), /src\/extra-helper\.ts/);
        assert.doesNotMatch((blocked.escalations ?? []).map(e => JSON.stringify(e)).join('\n'), /reset-code-review/);
        assert.match((blocked.escalations ?? []).map(e => JSON.stringify(e)).join('\n'), /reroute/);
        for (const key of ['iterations_current_loop', 'iterations_total', 'preflight_rejections_current_loop', 'preflight_rejections_total'] as const) {
            assert.equal(blocked.phases.code_review?.[key], 0);
        }
        addAffectedFile(tasksRoot, 'scope', 'src/extra-helper.ts');
        await runCodeReviewPhase(makeState(['scope']), false, null, deps);
        assert.ok(events.some(event => event.startsWith('cold:')));
        assert.ok(events.includes('foreman'));
    });
});

void test('scope halt after a prior review resumes at Round 2 without resetting counters', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        writeRoundTwoTask(tasksRoot, 'scope-round-two');
        const events: string[] = [];
        const deps = makeDeps({ activeCwd, events, onClaude: prompt => {
            assert.match(prompt, /This is Round 2/);
            writeFilledReview(tasksRoot, 'scope-round-two', 'Approved');
        } });
        deps.getAffectedFiles = () => ({ ok: true, files: ['src/new-helper.ts'] });
        await expectExitTwo(() => runCodeReviewPhase(makeState(['scope-round-two']), false, null, deps));
        const blocked = readStatus('scope-round-two');
        assert.equal(blocked.phases.code_review?.iterations_current_loop, 1);
        assert.doesNotMatch((blocked.escalations ?? []).map(e => JSON.stringify(e)).join('\n'), /reset-code-review/);
        addAffectedFile(tasksRoot, 'scope-round-two', 'src/new-helper.ts');
        await runCodeReviewPhase(makeState(['scope-round-two']), false, null, deps);
        assert.equal(readStatus('scope-round-two').phases.code_review?.iterations_current_loop, 1);
    });
});

void test('code review mode applies carry only to all-plain runs and prints one effective mode line', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const originalLog = console.log;
        const lines: string[] = [];
        console.log = ((...args: unknown[]) => { lines.push(args.map(String).join(' ')); }) as typeof console.log;
        try {
            for (const [ids, delicateIds, configured, expectedMode, carry] of [
                [['plain'], [], 'carry', 'carry', true],
                [['delicate'], ['delicate'], 'carry', 'overridden', false],
                [['bundle-a', 'bundle-b'], ['bundle-b'], 'carry', 'overridden', false],
                [['blocked'], [], 'block', 'block', false],
            ] as const) {
                for (const id of ids) writeTask(tasksRoot, id);
                const state = makeState(ids);
                for (const task of state.tasks) if ((delicateIds as readonly string[]).includes(task.taskId)) task.status.delicate = true;
                let prompt = '';
                const deps = makeDeps({ activeCwd, events: [], onClaude: text => { prompt = text; } });
                deps.requireCodeReviewSection = () => ({ testFindings: configured });
                const start = lines.length;
                await runCodeReviewPhase(state, false, null, deps);
                const modeLines = lines.slice(start).filter(line => line.includes('Code review test findings:'));
                assert.equal(modeLines.length, 1);
                assert.match(modeLines[0] ?? '', expectedMode === 'overridden'
                    ? /block \(code_review\.test_findings is "carry", but a delicate task keeps this run strict\)/
                    : expectedMode === 'carry' ? /Code review test findings: carry \(/ : /Code review test findings: block$/);
                assert.equal(prompt.includes('`test-gap`'), carry);
            }
        } finally { console.log = originalLog; }
    });
});

void test('invalid code review setting stops before the cold lens and leaves phase pending', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        fs.mkdirSync(path.join(activeCwd, '.canon'));
        for (const [name, content] of [
            ['invalid-review-mode', '{"code_review":{"test_findings":null}}'],
            ['unreadable-review-mode', null],
        ] as const) {
            const id = `review-${name}`;
            writeTask(tasksRoot, id);
            if (content === null) fs.mkdirSync(path.join(activeCwd, '.canon/config.json'));
            else fs.writeFileSync(path.join(activeCwd, '.canon/config.json'), content);
            const events: string[] = [];
            const deps = makeDeps({ activeCwd, events });
            deps.requireCodeReviewSection = (...roots) => {
                assert.equal(roots.length, 0, 'the code-review phase must use the main checkout default, not pass its task worktree');
                return requireCodeReviewSection(activeCwd);
            };
            const message = await captureDie(() => runCodeReviewPhase(makeState([id]), false, null, deps));
            assert.match(message, /\.canon\/config\.json/);
            assert.deepEqual(events, ['verifyBranch']);
            assert.equal(readStatus(id).phases.code_review?.status, 'pending');
            fs.rmSync(path.join(activeCwd, '.canon/config.json'), { recursive: true, force: true });
        }
    });
});

void test('full-send router blocks an approved review that left an out-of-scope file unjudged', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        initReviewRepo(activeCwd);
        writeTask(tasksRoot, 'retry-scope');
        const statusPath = path.join(tasksRoot, 'retry-scope', 'status.json');
        const status = readStatus('retry-scope');
        status.full_send = true;
        writeStatusToFile(statusPath, status);
        const deps = makeDeps({ activeCwd, events: [] });
        deps.getAffectedFiles = () => ({ ok: true, files: ['src/a.ts'] });
        await runCodeReviewPhase(makeState(['retry-scope']), false, null, deps);
        assert.equal(readStatus('retry-scope').phases.code_review?.status, 'pending');

        // Simulate the resumed Claude session writing a review and finishing the
        // phase. checkAndRoute must enforce the scope rule before routing to QA.
        writeFilledReview(tasksRoot, 'retry-scope', 'Approved');
        const retried = readStatus('retry-scope');
        retried.phases.code_review!.status = 'done';
        retried.phases.code_review!.verdict = 'approved';
        writeStatusToFile(statusPath, retried);
        const result = runCheckAndRouteInFixture(tasksRoot, activeCwd, 'retry-scope');
        assert.equal(result.status, 2, result.output);
        assert.equal(readStatus('retry-scope').phases.code_review?.status, 'blocked');
        assert.match((readStatus('retry-scope').escalations ?? []).map(e => JSON.stringify(e)).join('\n'), /src\/a\.ts/);
    });
});

for (const outcome of ['amended', 'directory_amended', 'changes_requested', 'spec_gap'] as const) {
    void test(`full-send router accepts ${outcome} after the foreman`, { concurrency: false }, async () => {
        await withTempTasksAsync((tasksRoot, activeCwd) => {
            initReviewRepo(activeCwd);
            writeTask(tasksRoot, 'router-scope');
            const statusPath = path.join(tasksRoot, 'router-scope', 'status.json');
            const status = readStatus('router-scope');
            status.full_send = true;
            status.phases.code_review!.status = 'done';
            status.phases.code_review!.verdict = outcome === 'amended' || outcome === 'directory_amended' ? 'approved' : outcome;
            writeStatusToFile(statusPath, status);
            if (outcome === 'amended') addAffectedFile(tasksRoot, 'router-scope', 'src/a.ts');
            if (outcome === 'directory_amended') addAffectedFile(tasksRoot, 'router-scope', 'src/');
            if (outcome !== 'spec_gap') writeFilledReview(tasksRoot, 'router-scope',
                outcome === 'changes_requested' ? 'Changes requested' : 'Approved');

            const result = runCheckAndRouteInFixture(tasksRoot, activeCwd, 'router-scope');
            if (outcome === 'spec_gap') {
                assert.equal(result.status, 2, result.output);
                assert.match(result.output, /src\/a\.ts/);
                assert.match(result.output, /BLESS does not amend/);
                assert.match(result.output, /--pr will still reject/);
                assert.match(result.output, /add them to Affected Files/);
            } else {
                assert.equal(result.status, 0, result.output);
                assert.notEqual(readStatus('router-scope').phases.code_review?.status, 'blocked');
                if (outcome === 'changes_requested') {
                    assert.equal(readStatus('router-scope').phases.implement?.status, 'pending');
                }
            }
            return Promise.resolve();
        });
    });
}

for (const amended of [true, false]) {
    void test(`full-send bundle router ${amended ? 'accepts an amendment in the sibling spec' : 'blocks a file no member amended'}`, { concurrency: false }, async () => {
        await withTempTasksAsync((tasksRoot, activeCwd) => {
            initReviewRepo(activeCwd);
            for (const id of ['router-a', 'router-b']) {
                writeTask(tasksRoot, id);
                const status = readStatus(id);
                status.full_send = true;
                status.phases.code_review!.status = 'done';
                status.phases.code_review!.verdict = 'approved';
                writeStatusToFile(path.join(tasksRoot, id, 'status.json'), status);
                writeFilledReview(tasksRoot, id, 'Approved');
            }
            if (amended) addAffectedFile(tasksRoot, 'router-b', 'src/a.ts');

            const result = runCheckAndRouteInFixture(tasksRoot, activeCwd, ['router-a', 'router-b']);
            if (amended) {
                assert.equal(result.status, 0, result.output);
                assert.notEqual(readStatus('router-a').phases.code_review?.status, 'blocked');
            } else {
                assert.equal(result.status, 2, result.output);
                assert.match(result.output, /src\/a\.ts/);
            }
            return Promise.resolve();
        });
    });
}

void test('partial full-send review without a verdict remains recoverable', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        writeTask(tasksRoot, 'partial-scope');
        const statusPath = path.join(tasksRoot, 'partial-scope', 'status.json');
        const status = readStatus('partial-scope');
        status.full_send = true;
        writeStatusToFile(statusPath, status);
        const deps = makeDeps({ activeCwd, events: [], onClaude: () => {
            fs.writeFileSync(path.join(tasksRoot, 'partial-scope', 'review.md'),
                '# Code Review\n\n## Stage 1\n\nPartial findings, no verdict yet.\n');
        } });
        deps.getAffectedFiles = () => ({ ok: true, files: ['src/extra-helper.ts'] });
        const originalExit: typeof process.exit = process.exit.bind(process);
        process.exit = (code?: string | number | null): never => {
            throw Object.assign(new Error('process.exit'), { code });
        };
        try {
            await runCodeReviewPhase(makeState(['partial-scope']), false, null, deps);
        } finally {
            process.exit = originalExit;
        }
        assert.notEqual(readStatus('partial-scope').phases.code_review?.status, 'blocked');
    });
});

void test('full-send scope exemptions match routing verdicts across a bundle', () => {
    const allowlist = { paths: new Set<string>(), prefixes: [] as string[] };
    const paths = ['src/unlisted.ts'];
    assert.deepEqual(findUnjudgedFullSendFilesFromData(paths, allowlist, ['task-a', 'task-b'], ['approved', 'changes_requested']), []);
    assert.deepEqual(findUnjudgedFullSendFilesFromData(paths, allowlist, ['task-a', 'task-b'], ['approved', 'needs_re_review']), []);
    assert.deepEqual(findUnjudgedFullSendFilesFromData(paths, allowlist, ['task-a', 'task-b'], ['spec_gap', 'approved']), []);
    assert.deepEqual(findUnjudgedFullSendFilesFromData(paths, allowlist, ['task-a', 'task-b'], ['approved', 'approved']), paths);
    const prefixed = { paths: new Set<string>(), prefixes: ['src/'] };
    assert.deepEqual(findUnjudgedFullSendFilesFromData(paths, prefixed, ['task-a'], ['approved']), []);
    assert.deepEqual(findUnjudgedFullSendFilesFromData(['lib/unlisted.ts'], prefixed, ['task-a'], ['approved']), ['lib/unlisted.ts']);
});

void test('mixed full-send bundle halts; once all members opt in the runner hands off to the foreman', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        for (const id of ['member-a', 'member-b']) writeTask(tasksRoot, id);
        const events: string[] = [];
        const deps = makeDeps({ activeCwd, events, onClaude: () => {
            addAffectedFile(tasksRoot, 'member-b', 'src/extra-helper.ts');
            for (const id of ['member-a', 'member-b']) writeFilledReview(tasksRoot, id, 'Approved');
        } });
        deps.getAffectedFiles = () => ({ ok: true, files: ['src/extra-helper.ts'] });
        const memberA = readStatus('member-a');
        memberA.full_send = true;
        writeStatusToFile(path.join(tasksRoot, 'member-a', 'status.json'), memberA);
        await expectExitTwo(() => runCodeReviewPhase(makeState(['member-a', 'member-b']), false, null, deps));
        assert.deepEqual(events, ['verifyBranch']);

        // Once every member is full-send, the runner defers judgment to the foreman
        // (post-foreman enforcement lives in checkAndRoute; see the bundle router tests).
        const memberB = readStatus('member-b');
        memberB.full_send = true;
        writeStatusToFile(path.join(tasksRoot, 'member-b', 'status.json'), memberB);
        await runCodeReviewPhase(makeState(['member-a', 'member-b']), false, null, deps);
        assert.ok(events.includes('foreman'));
        assert.notEqual(readStatus('member-a').phases.code_review?.status, 'blocked');
    });
});

for (const outcome of ['amended', 'directory_amended', 'changes_requested', 'unjudged', 'in_scope'] as const) {
    // The runner only hands off: it never blocks after the foreman, names the files in the
    // prompt, and leaves spec.md untouched. Outcome enforcement is covered by the router tests.
    void test(`full-send runner hands off to the foreman without enforcing (${outcome})`, { concurrency: false }, async () => {
        await withTempTasksAsync(async (tasksRoot, activeCwd) => {
            writeTask(tasksRoot, 'scope');
            const specPath = path.join(tasksRoot, 'scope', 'spec.md');
            const file = 'src/extra-helper.ts';
            if (outcome === 'in_scope') addAffectedFile(tasksRoot, 'scope', file);
            const originalSpec = fs.readFileSync(specPath);
            const status = readStatus('scope');
            status.full_send = true;
            writeStatusToFile(path.join(tasksRoot, 'scope', 'status.json'), status);
            const events: string[] = [];
            const deps = makeDeps({ activeCwd, events, onClaude: prompt => {
                assert.deepEqual(fs.readFileSync(specPath), originalSpec);
                if (outcome === 'in_scope') assert.doesNotMatch(prompt, /Full-Send Scope Judgment/);
                else {
                    assert.match(prompt, /Full-Send Scope Judgment/);
                    assert.match(prompt, /src\/extra-helper\.ts/);
                    assert.match(prompt, /Appropriate scope expansion/);
                    assert.match(prompt, /Spec miss/);
                    assert.match(prompt, /Should not have been changed/);
                }
                if (outcome === 'amended') addAffectedFile(tasksRoot, 'scope', file);
                if (outcome === 'directory_amended') addAffectedFile(tasksRoot, 'scope', 'src/');
                writeFilledReview(tasksRoot, 'scope', outcome === 'changes_requested' ? 'Changes requested' : 'Approved');
            } });
            deps.getAffectedFiles = () => ({ ok: true, files: [file] });
            if (outcome === 'unjudged') {
                await runCodeReviewPhase(makeState(['scope']), false, null, deps);
                assert.notEqual(readStatus('scope').phases.code_review?.status, 'blocked');
            } else {
                const originalExit: typeof process.exit = process.exit.bind(process);
                process.exit = (code?: string | number | null): never => {
                    throw Object.assign(new Error('process.exit'), { code });
                };
                try {
                    await runCodeReviewPhase(makeState(['scope']), false, null, deps);
                } finally {
                    process.exit = originalExit;
                }
                assert.notEqual(readStatus('scope').phases.code_review?.status, 'blocked');
            }
            assert.ok(events.some(event => event.startsWith('cold:')));
            assert.ok(events.includes('foreman'));
        });
    });
}

void test('review-loop evaluators apply cap thresholds and loop-local counters', () => {
    const cap = 3;
    for (const count of [cap - 1, cap, cap + 1]) {
        const expectedBlocked = count >= cap;
        assert.equal(
            evaluateSpecReviewLoop([reviewLoopContext({ specCurrent: count })], cap).blocked,
            expectedBlocked,
        );
        assert.equal(
            evaluateCodeReviewLoop([reviewLoopContext({ codeCurrent: count })], cap).blocked,
            expectedBlocked,
        );
    }

    assert.equal(
        evaluateSpecReviewLoop([
            reviewLoopContext({ specCurrent: cap, codeCurrent: 0 }),
        ], cap).blocked,
        true,
    );
    assert.equal(
        evaluateSpecReviewLoop([
            reviewLoopContext({ specCurrent: 0, codeCurrent: cap }),
        ], cap).blocked,
        false,
    );
    assert.equal(
        evaluateSpecReviewLoop([
            reviewLoopContext({ specCurrent: 0, specTotal: cap + 4 }),
        ], cap).blocked,
        false,
    );
    assert.equal(
        evaluateCodeReviewLoop([
            reviewLoopContext({ codeCurrent: 0, codeTotal: cap + 4 }),
        ], cap).blocked,
        false,
    );
    assert.deepEqual(
        evaluateSpecReviewLoop([reviewLoopContext()], Number.NaN),
        { blocked: false, count: 0 },
    );
    assert.deepEqual(
        evaluateCodeReviewLoop([reviewLoopContext()], Number.NaN),
        { blocked: false, count: 0 },
    );
    const zeroCapSpec = evaluateSpecReviewLoop([reviewLoopContext()], 0);
    assert.equal(zeroCapSpec.blocked, true);
    assert.equal(zeroCapSpec.count, 0);
    assert.equal(evaluateCodeReviewLoop([reviewLoopContext()], 0).blocked, true);

    const legacySpecCounter = reviewLoopContext({ specCurrent: cap });
    delete legacySpecCounter.status.phases.spec_review?.iterations_current_loop;
    assert.equal(evaluateSpecReviewLoop([legacySpecCounter], cap).blocked, true);

    assert.deepEqual(evaluateSpecReviewLoop([], cap), { blocked: false, count: 0 });
    assert.deepEqual(evaluateCodeReviewLoop([], cap), { blocked: false, count: 0 });
});

void test('code-review evaluator combines attempts per task before taking the bundle maximum', () => {
    const mixed = evaluateCodeReviewLoop([
        reviewLoopContext({ taskId: 'task-a', codeCurrent: 2, preflightCurrent: 0 }),
        reviewLoopContext({ taskId: 'task-b', codeCurrent: 0, preflightCurrent: 2 }),
    ], 3);
    assert.deepEqual(mixed, { blocked: false, count: 2 });

    const combined = evaluateCodeReviewLoop([
        reviewLoopContext({ codeCurrent: 2, preflightCurrent: 1 }),
    ], 3);
    assert.equal(combined.blocked, true);
    assert.equal(combined.count, 3);
});

void test('review-loop recovery reasons keep invariant details while deriving state-dependent block and resume guidance', () => {
    const specPending = evaluateSpecReviewLoop([
        reviewLoopContext({ specCurrent: 3, specStatus: 'pending' }),
    ], 3);
    const specDone = evaluateSpecReviewLoop([
        reviewLoopContext({ specCurrent: 3, specStatus: 'done' }),
    ], 3);
    const codePending = evaluateCodeReviewLoop([
        reviewLoopContext({ codeCurrent: 3, implementStatus: 'pending' }),
    ], 3);
    const codeDone = evaluateCodeReviewLoop([
        reviewLoopContext({ codeCurrent: 3, implementStatus: 'done' }),
    ], 3);
    assert.equal(specPending.blocked, true);
    assert.equal(specDone.blocked, true);
    assert.equal(codePending.blocked, true);
    assert.equal(codeDone.blocked, true);
    if (!specPending.blocked || !specDone.blocked || !codePending.blocked || !codeDone.blocked) {
        assert.fail('at-cap evaluator fixtures must block');
    }

    assert.notEqual(specPending.reason, specDone.reason);
    assert.notEqual(codePending.reason, codeDone.reason);

    assert.match(specPending.reason, /auto-blocked before the next spec revision/);
    assert.doesNotMatch(specDone.reason, /auto-blocked before the next spec revision/);
    assert.match(codePending.reason, /auto-blocked before the next re-implementation/);
    assert.doesNotMatch(codeDone.reason, /auto-blocked before the next re-implementation/);

    assert.equal(resumePhase(specPending.reason), 'spec');
    assert.equal(resumePhase(specDone.reason), 'spec_review');
    assert.equal(resumePhase(codePending.reason), 'implement');
    assert.equal(resumePhase(codeDone.reason), 'code_review');

    for (const reason of [codePending.reason, codeDone.reason]) {
        assert.match(reason, /Read tasks\/<id>\/review\.md/);
        assert.match(reason, /If the spec itself needs to change, add the next Amendment section.*canon run task-a --reroute/);
        assert.match(reason, /canon task reset-code-review task-a/);
        assert.match(reason, /Validation Outcomes rows using prose labels instead of backticked check keys/);
        assert.match(reason, /accepts the current implementation as-is/);
        assert.match(reason, /enters `code_review` without another implementation pass/);
    }
    for (const reason of [specPending.reason, specDone.reason]) {
        assert.match(reason, /accepts the current spec as-is/);
        assert.match(reason, /enters `spec_review` without another spec revision/);
    }
    assert.match(codePending.reason, /raise the cap instead if you want the deferred implementation pass/i);
    assert.doesNotMatch(codeDone.reason, /raise the cap instead if you want the deferred implementation pass/i);
    assert.match(specPending.reason, /raise the cap instead if you want the deferred spec revision/i);
    assert.doesNotMatch(specDone.reason, /raise the cap instead if you want the deferred spec revision/i);

    for (const [pendingReason, doneReason, opening, resetCommand] of [
        [specPending.reason, specDone.reason, 'Spec review hit 3 changes_requested iterations in a row (limit: 3).', 'reset-spec-review'],
        [codePending.reason, codeDone.reason, 'Code review hit 3 attempts in a row for task task-a (3 reviewer rounds + 0 pre-flight rejections; limit: 3).', 'reset-code-review'],
    ] as const) {
        for (const reason of [pendingReason, doneReason]) {
            assert.ok(reason.startsWith(opening));
            assert.ok(reason.indexOf('MAX_REVIEW_LOOPS') >= 0);
            assert.ok(reason.indexOf('MAX_REVIEW_LOOPS') < reason.indexOf(resetCommand));
            assert.match(reason, /MAX_REVIEW_LOOPS=<n> canon run task-a\./);
            assert.doesNotMatch(reason, /MAX_REVIEW_LOOPS=<n> canon run task-a --step/);
            assert.doesNotMatch(reason, /iterations_current_loop\s*=/);
            assert.doesNotMatch(reason, /phases\.\w+\.status\s*=/);
        }
    }
});

void test('runCodeReviewPhase retains the capped-loop review-entry backstop', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const taskId = 'code-review-backstop';
        writeTask(tasksRoot, taskId);
        const statusPath = path.join(tasksRoot, taskId, 'status.json');
        const status = readStatus(taskId);
        status.phases.implement!.status = 'done';
        status.phases.code_review!.status = 'pending';
        status.phases.code_review!.iterations = 2;
        status.phases.code_review!.iterations_current_loop = 2;
        status.phases.code_review!.preflight_rejections_current_loop = 1;
        writeStatusToFile(statusPath, status);

        const events: string[] = [];
        const deps = makeDeps({ activeCwd, events });
        deps.getMaxReviewLoops = () => 3;
        const originalExit: typeof process.exit = process.exit.bind(process);
        process.exit = (code?: string | number | null): never => {
            throw Object.assign(new Error('process.exit'), { code });
        };
        try {
            await assert.rejects(
                () => runCodeReviewPhase(makeState([taskId]), false, null, deps),
                (error: unknown) => isProcessExitError(error, 2),
            );
        } finally {
            process.exit = originalExit;
        }

        assert.deepEqual(events, ['verifyBranch']);
        const blocked = readStatus(taskId);
        assert.equal(blocked.status, 'code_review');
        assert.equal(blocked.phases.code_review?.status, 'blocked');
        assert.equal(blocked.escalations?.at(-1)?.phase, 'code_review');
        assert.equal(resumePhase(blocked.escalations?.at(-1)?.reason ?? ''), 'code_review');
    });
});

void test('runColdCodexReview captures agent_message findings and uses codex review args', async (t) => {
    const logs: string[] = [];
    t.mock.method(console, 'log', (...args: unknown[]) => { logs.push(args.map(String).join(' ')); });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-review-'));
    try {
        const argsFile = path.join(dir, 'args.txt');
        const fakeCodex = writeFakeCodexScript(dir, [
            `import fs from 'node:fs';`,
            `fs.writeFileSync(${JSON.stringify(argsFile)}, process.argv.slice(2).join('\\n'));`,
            `console.log(JSON.stringify({ type: 'error', message: ${JSON.stringify(PLAN_LIMIT)} }));`,
            `console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: '[P2] src/foo.ts:10 - null deref' } }));`,
            `console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'second paragraph' } }));`,
            `console.log(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 1, output_tokens: 1 } }));`,
        ].join('\n'));

        const result = await runColdCodexReview('main', 'gpt-mini', 'high', dir, undefined, { codexBinary: fakeCodex });

        assert.equal(result.success, true);
        assert.equal(result.findings, '[P2] src/foo.ts:10 - null deref\n\nsecond paragraph');
        assert.equal(result.failureMessage, undefined);
        assert.equal(result.usageLimit, undefined);
        assert.ok(logs.some(line => line.endsWith('Model: gpt-mini | Effort: high')), logs.join('\n'));
        assert.ok(result.durationMs >= 0);
        assert.deepEqual(fs.readFileSync(argsFile, 'utf8').split('\n'), [
            'exec',
            'review',
            '--json',
            '-c',
            'model_reasoning_effort=high',
            '-c',
            'sandbox_mode="read-only"',
            '--base',
            'main',
            '-m',
            'gpt-mini',
        ]);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('runColdCodexReview reports unavailable when no findings output is captured', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-review-empty-'));
    try {
        const fakeCodex = writeFakeCodexScript(dir, `process.exit(1);`);
        const result = await runColdCodexReview('main', 'gpt-mini', 'high', dir, undefined, { codexBinary: fakeCodex });
        assert.equal(result.success, false);
        assert.equal(result.findings, '');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('runColdCodexReview reports unavailable when the stream truncates before turn.completed', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-review-truncated-'));
    try {
        // A partial review: an agent_message is emitted, then the process crashes (non-zero
        // exit) before the turn completes. Captured findings are non-empty but incomplete, so
        // the review must NOT be treated as obtained — this is the case both PR bots flagged.
        const fakeCodex = writeFakeCodexScript(dir, [
            `console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: '[P2] src/foo.ts:10 - partial finding' } }));`,
            `process.exit(1);`,
        ].join('\n'));
        const result = await runColdCodexReview('main', 'gpt-mini', 'high', dir, undefined, { codexBinary: fakeCodex });
        assert.equal(result.success, false);
        assert.equal(result.findings, '[P2] src/foo.ts:10 - partial finding');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('runColdCodexReview rejects an invalid effort before spawning', { concurrency: false }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-review-effort-'));
    try {
        const sentinel = path.join(dir, 'spawned.txt');
        const fakeCodex = writeFakeCodexScript(dir, `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(sentinel)}, 'spawned');`);
        const message = await captureDie(() => runColdCodexReview(
            'main',
            'gpt-mini',
            'ultra',
            dir,
            undefined,
            { codexBinary: fakeCodex },
        ));

        assert.equal(fs.existsSync(sentinel), false);
        assertInvalidEffortMessage(message);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('runCodex rejects an invalid effort before spawning on the fresh path', { concurrency: false }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-fresh-effort-'));
    const previousPath = process.env.PATH;
    try {
        const sentinel = path.join(dir, 'spawned.txt');
        const binary = path.join(dir, 'codex');
        fs.writeFileSync(binary, `#!/usr/bin/env node\nrequire('node:fs').writeFileSync(${JSON.stringify(sentinel)}, 'spawned');\n`, { mode: 0o755 });
        process.env.PATH = `${dir}${path.delimiter}${previousPath ?? ''}`;

        const message = await captureDie(() => runCodex('prompt', false, null, 'gpt-mini', 'ultra', undefined, dir));

        assert.equal(fs.existsSync(sentinel), false);
        assertInvalidEffortMessage(message);
    } finally {
        if (previousPath === undefined) delete process.env.PATH;
        else process.env.PATH = previousPath;
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('runCodex rejects an invalid effort before spawning on the resumed path', { concurrency: false }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-resume-effort-'));
    const previousPath = process.env.PATH;
    try {
        const sentinel = path.join(dir, 'spawned.txt');
        const binary = path.join(dir, 'codex');
        fs.writeFileSync(binary, `#!/usr/bin/env node\nrequire('node:fs').writeFileSync(${JSON.stringify(sentinel)}, 'spawned');\n`, { mode: 0o755 });
        process.env.PATH = `${dir}${path.delimiter}${previousPath ?? ''}`;

        const message = await captureDie(() => runCodex('prompt', false, 'resume-id', 'gpt-mini', 'ultra', undefined, dir));

        assert.equal(fs.existsSync(sentinel), false);
        assertInvalidEffortMessage(message);
    } finally {
        if (previousPath === undefined) delete process.env.PATH;
        else process.env.PATH = previousPath;
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('runCodex adds headless guidance to fresh and resumed non-interactive prompts only', { concurrency: false }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-headless-gate-'));
    const previousPath = process.env.PATH;
    try {
        const argsFile = path.join(dir, 'args.jsonl');
        const binary = path.join(dir, 'codex');
        fs.writeFileSync(binary, [
            '#!/usr/bin/env node',
            `require('node:fs').appendFileSync(${JSON.stringify(argsFile)}, JSON.stringify(process.argv.slice(2)) + '\\n');`,
        ].join('\n'), { mode: 0o755 });
        process.env.PATH = `${dir}${path.delimiter}${previousPath ?? ''}`;

        await runCodex('fresh prompt', false, null, 'gpt-mini', 'high', undefined, dir);
        await runCodex('resumed prompt', false, 'resume-id', 'gpt-mini', 'high', undefined, dir);
        await runCodex('interactive prompt', true, null, 'gpt-mini', 'high', undefined, dir);

        const capturedArgs = fs.readFileSync(argsFile, 'utf8')
            .trim().split('\n').map(line => JSON.parse(line) as string[]);
        const prompts = capturedArgs.map(args => args.find(arg => arg.includes('prompt')) ?? '');
        assert.equal(prompts.length, 3);
        const freshPrompt = prompts[0] ?? '';
        const resumedPrompt = prompts[1] ?? '';
        const interactivePrompt = prompts[2] ?? '';
        assert.ok(freshPrompt.startsWith(CODEX_HEADLESS));
        assert.ok(freshPrompt.endsWith('fresh prompt'));
        assert.match(resumedPrompt, /Headless session: this runs non-interactively/);
        assert.match(resumedPrompt, /\[Resumed session/);
        assert.ok(resumedPrompt.endsWith('resumed prompt'));
        assert.doesNotMatch(interactivePrompt, /Headless session: this runs non-interactively/);
        assert.equal(interactivePrompt, 'interactive prompt');
    } finally {
        if (previousPath === undefined) delete process.env.PATH;
        else process.env.PATH = previousPath;
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('runCodex passes the matrix effort to interactive sessions', { concurrency: false }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-interactive-effort-'));
    const previousPath = process.env.PATH;
    try {
        const argsFile = path.join(dir, 'args.jsonl');
        const binary = path.join(dir, 'codex');
        fs.writeFileSync(binary, [
            '#!/usr/bin/env node',
            `require('node:fs').appendFileSync(${JSON.stringify(argsFile)}, JSON.stringify(process.argv.slice(2)) + '\\n');`,
        ].join('\n'), { mode: 0o755 });
        process.env.PATH = `${dir}${path.delimiter}${previousPath ?? ''}`;

        await runCodex('interactive prompt', true, null, 'gpt-mini', 'max', undefined, dir);

        const args = JSON.parse(fs.readFileSync(argsFile, 'utf8').trim()) as string[];
        assert.deepEqual(args, ['-m', 'gpt-mini', '-c', 'model_reasoning_effort=max', '-C', dir, 'interactive prompt']);
    } finally {
        if (previousPath === undefined) delete process.env.PATH;
        else process.env.PATH = previousPath;
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('reviewer-set code_review blocked stops before evidence recovery', { concurrency: false }, async () => {
    await withTempTasksAsync((tasksRoot, activeCwd) => {
        writeTask(tasksRoot, 'reviewer-stop');
        const status = readStatus('reviewer-stop');
        status.phases.code_review!.status = 'blocked';
        writeStatusToFile(path.join(tasksRoot, 'reviewer-stop', 'status.json'), status);
        fs.writeFileSync(path.join(tasksRoot, 'reviewer-stop', 'review.md'), '# Code Review\n\n## Stage 1\n\nLens missing twice.\n');
        const result = runCheckAndRouteInFixture(tasksRoot, activeCwd, 'reviewer-stop');
        assert.equal(result.status, 2, result.output);
        assert.equal(readStatus('reviewer-stop').phases.code_review?.status, 'blocked');
        assert.equal(readStatus('reviewer-stop').escalations?.length, 1);
        assert.match(result.output, /reviewer-stop\/review\.md/);
        assert.match(result.output, /reset-code-review/);
        assert.doesNotMatch(result.output, /Evidence insufficient/);
        return Promise.resolve();
    });
});

void test('reviewer block covers a mixed bundle, and reset restores the review phase', { concurrency: false }, async () => {
    await withTempTasksAsync((tasksRoot, activeCwd) => {
        for (const id of ['blocked-peer', 'active-peer']) {
            writeTask(tasksRoot, id);
            const status = readStatus(id);
            status.phases.code_review!.status = id === 'blocked-peer' ? 'blocked' : 'in_progress';
            writeStatusToFile(path.join(tasksRoot, id, 'status.json'), status);
            fs.writeFileSync(path.join(tasksRoot, id, 'review.md'), '# Code Review\n\n## Stage 1\n\nLens missing twice.\n');
        }
        const result = runCheckAndRouteInFixture(tasksRoot, activeCwd, ['blocked-peer', 'active-peer']);
        assert.equal(result.status, 2, result.output);
        assert.doesNotMatch(result.output, /Evidence insufficient/);
        const outputCommands = [...result.output.matchAll(/canon task (reset-code-review) ([\w-]+)/g)].map(match => [match[1], match[2]] as const);
        const outputIds = [...new Set(outputCommands.map(([, id]) => id))].sort();
        const reasonIds = [...new Set(['blocked-peer', 'active-peer'].flatMap(id => {
            const status = readStatus(id);
            const reason = status.escalations?.[0]?.reason ?? '';
            const matches = [...reason.matchAll(/canon task reset-code-review ([\w-]+)/g)].map(match => match[1]);
            assert.ok(matches.length > 0, reason);
            return matches;
        }))].sort();
        assert.deepEqual(outputIds, ['active-peer', 'blocked-peer']);
        assert.deepEqual(reasonIds, outputIds);
        for (const id of ['blocked-peer', 'active-peer']) {
            assert.match(result.output, new RegExp(`${id}/review\\.md`));
            assert.equal(readStatus(id).phases.code_review?.status, 'blocked');
            assert.equal(readStatus(id).escalations?.length, 1);
            const [command, commandId] = outputCommands.find(([, emittedId]) => emittedId === id)!;
            const script = `import { taskCmd } from ${JSON.stringify(path.join(process.cwd(), 'src/task/index.ts'))}; taskCmd([${JSON.stringify(command)}, ${JSON.stringify(commandId)}]);`;
            const reset = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), '--input-type=module', '-e', script], {
                cwd: process.cwd(), env: { ...process.env, CANON_TASKS_DIR_OVERRIDE: tasksRoot }, encoding: 'utf8',
            });
            assert.equal(reset.status, 0, String(reset.stdout) + String(reset.stderr));
            assert.equal(readStatus(id).phases.implement?.status, 'done');
            assert.equal(readStatus(id).phases.code_review?.status, 'pending');
        }
        return Promise.resolve();
    });
});

void test('ordinary incomplete code_review still uses evidence recovery', { concurrency: false }, async () => {
    await withTempTasksAsync((tasksRoot, activeCwd) => {
        writeTask(tasksRoot, 'ordinary-incomplete');
        const status = readStatus('ordinary-incomplete');
        status.phases.code_review!.status = 'in_progress';
        writeStatusToFile(path.join(tasksRoot, 'ordinary-incomplete', 'status.json'), status);
        fs.writeFileSync(path.join(tasksRoot, 'ordinary-incomplete', 'review.md'), '# Code Review\n\n## Stage 1\n\nStill reviewing.\n');
        const result = runCheckAndRouteInFixture(tasksRoot, activeCwd, 'ordinary-incomplete');
        assert.equal(result.status, 2, result.output);
        assert.match(result.output, /Evidence insufficient/);
        assert.equal(readStatus('ordinary-incomplete').escalations?.length, 0);
        return Promise.resolve();
    });
});

for (const scenario of ['fresh', 'resumed', 'fallback', 'interactive'] as const) {
    void test(`runClaude headless preamble: ${scenario}`, { concurrency: false }, async () => {
        const { CLAUDE_HEADLESS } = await import('../src/orchestrator/prompts/helpers.js') as { CLAUDE_HEADLESS?: string };
        const { runClaude } = await import('../src/orchestrator/agents/claude.js');
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-claude-headless-'));
        const previousPath = process.env.PATH;
        try {
            const capture = path.join(dir, 'args.jsonl');
            fs.writeFileSync(path.join(dir, 'claude'), [
                '#!/usr/bin/env node',
                `require('node:fs').appendFileSync(${JSON.stringify(capture)}, JSON.stringify(process.argv.slice(2)) + '\\n');`,
                scenario === 'fallback' ? "if (process.argv.includes('--resume')) { console.error('No conversation found with session ID'); process.exit(1); }" : '',
            ].join('\n'), { mode: 0o755 });
            process.env.PATH = `${dir}${path.delimiter}${previousPath ?? ''}`;
            await runClaude(`${scenario} prompt`, scenario === 'interactive', scenario === 'resumed' || scenario === 'fallback' ? 'missing-id' : null, 'sonnet', 'medium', '1', undefined, dir);
            const calls = fs.readFileSync(capture, 'utf8').trim().split('\n').map(line => JSON.parse(line) as string[]);
            const args = calls.at(-1) ?? [];
            const prompt = scenario === 'interactive' ? args.at(-1) ?? '' : args[args.indexOf('-p') + 1] ?? '';
            if (scenario === 'fallback') {
                assert.equal(calls.length, 2);
                assert.ok(!args.includes('--resume'));
                assert.doesNotMatch(prompt, /\[Resumed session/);
            }
            if (scenario === 'interactive') {
                assert.equal(prompt, 'interactive prompt');
                assert.ok(!prompt.includes(CLAUDE_HEADLESS ?? 'Unattended session:'));
            } else {
                assert.ok(CLAUDE_HEADLESS && prompt.startsWith(CLAUDE_HEADLESS));
                assert.ok(prompt.endsWith(`${scenario} prompt`));
                if (scenario === 'resumed') assert.ok(prompt.indexOf('[Resumed session') > CLAUDE_HEADLESS.length - 1);
            }
        } finally {
            if (previousPath === undefined) delete process.env.PATH;
            else process.env.PATH = previousPath;
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });
}

void test('runColdCodexReview records one successful metric row with usage and round attribution', { concurrency: false }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-review-metrics-ok-'));
    try {
        const fakeCodex = writeFakeCodexScript(dir, [
            `console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'clean review' } }));`,
            `console.log(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 3, output_tokens: 4 } }));`,
        ].join('\n'));

        await withMetricsFileAsync(dir, async metricsFile => {
            recordMetric({
                taskId: 'task-a+task-b',
                phase: 'code_review',
                agent: 'claude',
                model: 'sonnet',
                effort: 'medium',
                iteration: 2,
                durationMs: 1,
                status: 'ok',
            });
            const result = await runColdCodexReview(
                'main',
                'gpt-mini',
                'high',
                dir,
                { taskId: 'task-a+task-b', phase: 'code_review', iteration: 2, activeCwd: dir },
                { codexBinary: fakeCodex },
            );
            assert.equal(result.success, true);

            const rows = readMetricRows(metricsFile);
            const codexRows = rows.filter(row => row[2] === 'code_review' && row[3] === 'codex');
            const claudeRows = rows.filter(row => row[2] === 'code_review' && row[3] === 'claude');
            assert.equal(codexRows.length, 1);
            assert.equal(claudeRows.length, 1);
            assert.deepEqual(codexRows[0]?.slice(1, 6), ['task-a+task-b', 'code_review', 'codex', 'gpt-mini', '2']);
            assert.match(codexRows[0]?.[6] ?? '', /^\d+\.\d+s$/);
            assert.equal(codexRows[0]?.[7], '7');
            assert.equal(codexRows[0]?.[8], 'ok');
            assert.equal(codexRows[0]?.length, 11);
            assert.equal(codexRows[0]?.[9], 'high');
            assert.equal(codexRows[0]?.[10], '-');
            assert.equal(claudeRows[0]?.[9], 'medium');
        });
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('runColdCodexReview records one failed metric row for an incomplete stream', { concurrency: false }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-review-metrics-failed-'));
    try {
        const fakeCodex = writeFakeCodexScript(dir, [
            `console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'partial review' } }));`,
            `process.exit(1);`,
        ].join('\n'));

        await withMetricsFileAsync(dir, async metricsFile => {
            const result = await runColdCodexReview(
                'main',
                'gpt-mini',
                'high',
                dir,
                { taskId: 'task-a', phase: 'code_review', iteration: 0, activeCwd: dir },
                { codexBinary: fakeCodex },
            );
            assert.equal(result.success, false);

            const rows = readMetricRows(metricsFile);
            assert.equal(rows.length, 1);
            assert.equal(rows[0]?.[8], 'failed');
            assert.equal(rows[0]?.length, 11);
            assert.equal(rows[0]?.[9], 'high');
            assert.equal(rows[0]?.[10], '-');
            assert.equal(rows.filter(row => row[8] === 'ok').length, 0);
        });
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('runColdCodexReview records one failed metric row for invalid effort without spawning', { concurrency: false }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-review-metrics-guard-'));
    try {
        const sentinel = path.join(dir, 'spawned.txt');
        const fakeCodex = writeFakeCodexScript(dir, `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(sentinel)}, 'spawned');`);

        await withMetricsFileAsync(dir, async metricsFile => {
            const message = await captureDie(() => runColdCodexReview(
                'main',
                'gpt-mini',
                'ultra',
                dir,
                { taskId: 'task-a', phase: 'code_review', iteration: 0, activeCwd: dir },
                { codexBinary: fakeCodex },
            ));
            assertInvalidEffortMessage(message);
            assert.equal(fs.existsSync(sentinel), false);

            const rows = readMetricRows(metricsFile);
            assert.equal(rows.length, 1);
            assert.equal(rows[0]?.[8], 'failed');
            assert.equal(rows[0]?.length, 11);
            assert.equal(rows[0]?.[9], 'ultra');
            assert.equal(rows[0]?.[10], '-');
            assert.equal(rows.filter(row => row[8] === 'ok').length, 0);
        });
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('runColdCodexReview records a dash token cell when completion usage is absent', { concurrency: false }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-review-metrics-no-usage-'));
    try {
        const fakeCodex = writeFakeCodexScript(dir, [
            `console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'clean review' } }));`,
            `console.log(JSON.stringify({ type: 'turn.completed' }));`,
        ].join('\n'));

        await withMetricsFileAsync(dir, async metricsFile => {
            const result = await runColdCodexReview(
                'main',
                'gpt-mini',
                'high',
                dir,
                { taskId: 'task-a', phase: 'code_review', iteration: 0, activeCwd: dir },
                { codexBinary: fakeCodex },
            );
            assert.equal(result.success, true);

            const rows = readMetricRows(metricsFile);
            assert.equal(rows.length, 1);
            assert.equal(rows[0]?.[7], '-');
            assert.equal(rows[0]?.[8], 'ok');
        });
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('runColdCodexReview records a dash token cell when completion usage is all-zero', { concurrency: false }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-review-metrics-zero-usage-'));
    try {
        const fakeCodex = writeFakeCodexScript(dir, [
            `console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'clean review' } }));`,
            `console.log(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 0, cached_input_tokens: 0, output_tokens: 0, reasoning_output_tokens: 0 } }));`,
        ].join('\n'));

        await withMetricsFileAsync(dir, async metricsFile => {
            const result = await runColdCodexReview(
                'main',
                'gpt-mini',
                'high',
                dir,
                { taskId: 'task-a', phase: 'code_review', iteration: 0, activeCwd: dir },
                { codexBinary: fakeCodex },
            );
            assert.equal(result.success, true);

            const rows = readMetricRows(metricsFile);
            assert.equal(rows.length, 1);
            assert.equal(rows[0]?.[7], '-');
            assert.equal(rows[0]?.[8], 'ok');
        });
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

void test('runCodeReviewPhase runs cold-Codex before the foreman and writes artifacts for a bundle', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        for (const taskId of ['task-a', 'task-b']) writeTask(tasksRoot, taskId);
        const events: string[] = [];
        const deps = makeDeps({
            activeCwd,
            events,
            findings: '[P2] src/foo.ts:10 - null deref',
            onClaude: (prompt) => {
                assert.deepEqual(events, ['verifyBranch', 'anchored', 'cold-claude', `cold:mini-from-policy:high:${activeCwd}:task-a+task-b:0`, 'foreman']);
                assert.match(prompt, /\[P2\] src\/foo\.ts:10 - null deref/);
                assert.match(prompt, /Cold Lens Findings — Cold-Codex/);
                assert.ok(prompt.includes(ANCHORED_LENS_RETURN));
                assert.ok(prompt.includes(COLD_CLAUDE_LENS_RETURN));
                for (const taskId of ['task-a', 'task-b']) {
                    const artifact = fs.readFileSync(path.join(tasksRoot, taskId, 'review-cold-codex.md'), 'utf8');
                    assert.equal(artifact, '[P2] src/foo.ts:10 - null deref');
                    assert.equal(fs.readFileSync(path.join(tasksRoot, taskId, 'review-anchored.md'), 'utf8'), ANCHORED_LENS_RETURN);
                    assert.equal(fs.readFileSync(path.join(tasksRoot, taskId, 'review-cold-claude.md'), 'utf8'), COLD_CLAUDE_LENS_RETURN);
                    fs.writeFileSync(path.join(tasksRoot, taskId, 'review.md'), [
                        `# Code Review: ${taskId}`,
                        '',
                        '## Stage 1',
                        '',
                        'filled review',
                        '',
                    ].join('\n'));
                }
            },
        });

        const result = await runCodeReviewPhase(makeState(['task-a', 'task-b']), false, null, deps);

        assert.deepEqual(result, { agent: 'claude', sessionId: 'claude-session', exitCode: 0, failureMessage: undefined, usageLimit: undefined });
        assert.deepEqual(events, ['verifyBranch', 'anchored', 'cold-claude', `cold:mini-from-policy:high:${activeCwd}:task-a+task-b:0`, 'foreman']);
        for (const taskId of ['task-a', 'task-b']) {
            const status = readStatus(taskId);
            assert.equal(status.phases.code_review?.status, 'in_progress');
            assert.equal(status.phases.qa?.status, 'pending');
        }
        assert.equal(
            fs.readFileSync(path.join(tasksRoot, 'task-a', 'review-cold-codex-run-1.md'), 'utf8'),
            fs.readFileSync(path.join(tasksRoot, 'task-b', 'review-cold-codex-run-1.md'), 'utf8'),
        );
    });
});

void test('runCodeReviewPhase stops the whole bundle before foreman when cold-Codex is unavailable', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        for (const taskId of ['task-a', 'task-b']) writeTask(tasksRoot, taskId);
        const events: string[] = [];
        const deps = makeDeps({
            activeCwd,
            events,
            coldSuccess: false,
            findings: '',
            onClaude: () => {
                throw new Error('foreman must not run when cold-Codex review is unavailable');
            },
        });
        await assert.rejects(
            () => runCodeReviewPhase(makeState(['task-a', 'task-b']), false, null, deps),
            (error: unknown) => error instanceof AgentSessionError && error.agent === 'codex' && /cold-Codex review could not be obtained.*no findings output \/ spawn error \/ stall \/ signal/.test(error.reason),
        );

        assert.deepEqual(events, ['verifyBranch', 'anchored', 'cold-claude', `cold:mini-from-policy:high:${activeCwd}:task-a+task-b:0`]);
        for (const taskId of ['task-a', 'task-b']) {
            assert.equal(fs.existsSync(path.join(tasksRoot, taskId, 'review-cold-codex.md')), false);
            assertAbsentLensArtifacts(path.join(tasksRoot, taskId));
            const status = readStatus(taskId);
            assert.equal(status.phases.code_review?.status, 'in_progress');
            assert.equal(status.phases.qa?.status, 'pending');
        }
    });
});

void test('pre-flight rejection writes no cold-Codex archive', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        writeTask(tasksRoot, 'reject');
        const deps = makeDeps({ activeCwd, events: [] });
        deps.verifyHandoffAgainstDiff = () => ['[reject] handoff→diff: src/foo.ts missing from handoff'];
        const before = readStatus('reject');
        before.phases.code_review!.agent = 'unchanged';
        writeStatusToFile(path.join(tasksRoot, 'reject', 'status.json'), before);
        const result = await runCodeReviewPhase(makeState(['reject']), false, null, deps);
        assert.equal(result?.agent, null);
        assert.equal(readStatus('reject').phases.code_review?.agent, 'unchanged');
        assert.equal(fs.readdirSync(path.join(tasksRoot, 'reject')).some(name => name.startsWith('review-cold-codex-run-')), false);
    });
});

void test('rename-aware delta path set forces full when an untouched source moves onto a prior path', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        writeTask(tasksRoot, 'rename');
        gitAt(activeCwd, 'init', '-b', 'main');
        gitAt(activeCwd, 'config', 'user.email', 'test@example.com');
        gitAt(activeCwd, 'config', 'user.name', 'Test');
        fs.writeFileSync(path.join(activeCwd, 'X'), 'same content\n');
        fs.writeFileSync(path.join(activeCwd, 'Y'), 'other content\n');
        gitAt(activeCwd, 'add', '.');
        gitAt(activeCwd, 'commit', '-m', 'base');
        gitAt(activeCwd, 'switch', '-c', 'feature');
        gitAt(activeCwd, 'rm', 'Y');
        gitAt(activeCwd, 'commit', '-m', 'remove Y');
        const prior = gitAt(activeCwd, 'rev-parse', 'HEAD');
        gitAt(activeCwd, 'mv', 'X', 'Y');
        gitAt(activeCwd, 'commit', '-m', 'rename X to Y');
        assert.deepEqual(getPathsInRange(`${prior}..HEAD`, activeCwd), ['X', 'Y']);
        const dir = path.join(tasksRoot, 'rename');
        fs.writeFileSync(path.join(dir, 'review.md'), '# Review\n\n## Stage 1\n');
        const status = readStatus('rename');
        status.phases.code_review!.iterations = 1;
        status.phases.code_review!.iterations_current_loop = 1;
        writeStatusToFile(path.join(dir, 'status.json'), status);
        writeColdCodexArchive(dir, { round: 1, reviewedSha: prior, scope: 'full', base: 'main', reason: 'Round 1' }, 'prior');
        const bases: string[] = [];
        const deps = realGitDeps(activeCwd, []);
        const coldBackend = deps.agentBackendById('codex');
        const cold = coldBackend.coldReview.bind(coldBackend);
        deps.agentBackendById('codex').coldReview = (request) => { bases.push(request.baseBranch); return cold(request); };
        await runCodeReviewPhase(makeState(['rename']), false, null, deps);
        assert.deepEqual(bases, ['main']);
        assert.match(fs.readFileSync(path.join(dir, 'review-cold-codex-run-2.md'), 'utf8'), /X is outside the previous round's change set/);
    });
});

void test('cold-Codex archives use numeric max+1 and newest matching round', { concurrency: false }, async () => {
    await withTempTasksAsync((tasksRoot) => {
        const dir = path.join(tasksRoot, 'archive');
        fs.mkdirSync(dir);
        const sha = 'a'.repeat(40);
        const header = { round: 1, reviewedSha: sha, scope: 'full' as const, base: 'main', reason: 'Round 1' };
        for (const n of [1, 2, 10]) fs.writeFileSync(path.join(dir, `review-cold-codex-run-${n}.md`),
            `<!-- round=1 reviewed_sha=${sha} scope=full base=main reason="Round 1" -->\n\nold ${n}`);
        assert.equal(writeColdCodexArchive(dir, { ...header, round: 2 }, 'new findings'), 'review-cold-codex-run-11.md');
        assert.equal(findColdCodexArchiveForRound(dir, 1)?.reviewedSha, sha);
        assert.equal(findColdCodexArchiveForRound(dir, 2)?.round, 2);
        return Promise.resolve();
    });
});

void test('review scope follows prompt round, archives each invocation, and chooses delta base', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const taskId = 'scope-task';
        writeTask(tasksRoot, taskId);
        const previousSha = initReviewRepo(activeCwd);
        const bases: string[] = [];
        const prompts: string[] = [];
        const lensPrompts: (ColdReviewRequest | AgentRunRequest)[] = [];
        const deps = realGitDeps(activeCwd, [], prompt => {
            prompts.push(prompt);
            fs.writeFileSync(path.join(tasksRoot, taskId, 'review.md'), '# Review\n\n## Stage 1\n\nfilled\n');
        });
        const lookup = deps.agentBackendById;
        const claude = lookup('claude');
        const originalClaudeReview = claude.coldReview.bind(claude);
        const originalClaudeRun = claude.run.bind(claude);
        claude.run = request => {
            if (request.headlessMode === 'lens') lensPrompts.push(request);
            return originalClaudeRun(request);
        };
        claude.coldReview = request => {
            lensPrompts.push(request);
            return originalClaudeReview(request);
        };
        const coldBackend = deps.agentBackendById('codex');
        const cold = coldBackend.coldReview.bind(coldBackend);
        deps.agentBackendById('codex').coldReview = (request) => { bases.push(request.baseBranch); return cold(request); };

        // A stale counter with no real Stage 1 still renders and archives Round 1.
        const statusPath = path.join(tasksRoot, taskId, 'status.json');
        const stale = readStatus(taskId);
        stale.phases.code_review!.iterations = 1;
        stale.phases.code_review!.iterations_current_loop = 1;
        writeStatusToFile(statusPath, stale);
        await runCodeReviewPhase(makeState([taskId]), false, null, deps);
        assert.deepEqual(bases, ['main']);
        const dir = path.join(tasksRoot, taskId);
        assert.match(fs.readFileSync(path.join(dir, 'review-cold-codex-run-1.md'), 'utf8'), /round=1 .*scope=full.*reason="Round 1/);
        assert.match(prompts[0], /Scope:\*\* Full/);

        const next = readStatus(taskId);
        next.phases.code_review!.iterations = 1;
        next.phases.code_review!.iterations_current_loop = 1;
        writeStatusToFile(statusPath, next);
        fs.appendFileSync(path.join(activeCwd, 'src/a.ts'), 'fix\n');
        gitAt(activeCwd, 'add', '.');
        gitAt(activeCwd, 'commit', '-m', 'fix');
        await runCodeReviewPhase(makeState([taskId]), false, null, deps);
        assert.deepEqual(bases, ['main', previousSha]);
        const second = fs.readFileSync(path.join(dir, 'review-cold-codex-run-2.md'), 'utf8');
        assert.match(second, /round=2 .*scope=delta/);
        assert.match(second, /\n\n\[P2\] src\/foo.ts:10 - null deref$/);
        assert.equal(fs.readFileSync(path.join(dir, 'review-cold-codex.md'), 'utf8'), '[P2] src/foo.ts:10 - null deref');
        assert.match(prompts[1], /Scope:\*\* Delta/);
        const anchor = lensPrompts[2];
        const coldClaude = lensPrompts[3];
        assert.equal(anchor.role, 'reviewer');
        assert.match(anchor.prompt ?? '', /Retrieve the full task diff with `git diff main\.\.\.HEAD`/);
        assert.doesNotMatch(anchor.prompt ?? '', /^\+fix$/m);
        assert.ok('baseBranch' in coldClaude);
        assert.equal(coldClaude.baseBranch, previousSha);
        assert.match(coldClaude.prompt ?? '', /^\+fix$/m);
        assert.doesNotMatch(coldClaude.prompt ?? '', /^\+task$/m);
        assert.ok(coldClaude.prompt?.includes(`git diff ${previousSha}..${gitAt(activeCwd, 'rev-parse', 'HEAD')} -- ':(top,exclude)tasks'`));
        assert.ok(prompts[1].includes(COLD_CLAUDE_LENS_RETURN));
    });
});

void test('review retry uses round N-1 archive; equal HEAD and non-ancestor force full', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const id = 'retry';
        writeTask(tasksRoot, id);
        const prior = initReviewRepo(activeCwd);
        const dir = path.join(tasksRoot, id);
        fs.writeFileSync(path.join(dir, 'review.md'), '# Review\n\n## Stage 1\n\nfilled\n');
        const status = readStatus(id);
        status.phases.code_review!.iterations = 1;
        status.phases.code_review!.iterations_current_loop = 1;
        writeStatusToFile(path.join(dir, 'status.json'), status);
        const header = { round: 1, reviewedSha: prior, scope: 'full' as const, base: 'main', reason: 'Round 1' };
        writeColdCodexArchive(dir, header, 'prior');
        fs.appendFileSync(path.join(activeCwd, 'src/a.ts'), 'fix\n');
        gitAt(activeCwd, 'add', '.');
        gitAt(activeCwd, 'commit', '-m', 'fix');
        writeColdCodexArchive(dir, { ...header, round: 2, reviewedSha: gitAt(activeCwd, 'rev-parse', 'HEAD') }, 'aborted attempt');
        const bases: string[] = [];
        const deps = realGitDeps(activeCwd, []);
        const coldBackend = deps.agentBackendById('codex');
        const cold = coldBackend.coldReview.bind(coldBackend);
        deps.agentBackendById('codex').coldReview = (request) => { bases.push(request.baseBranch); return cold(request); };
        await runCodeReviewPhase(makeState([id]), false, null, deps);
        assert.equal(bases.at(-1), prior);
        assert.equal(findColdCodexArchiveForRound(dir, 2)?.base, prior);

        // The previous reviewed SHA now equals HEAD.
        writeColdCodexArchive(dir, { ...header, reviewedSha: gitAt(activeCwd, 'rev-parse', 'HEAD') }, 'same head');
        await runCodeReviewPhase(makeState([id]), false, null, deps);
        assert.equal(bases.at(-1), 'main');
        assert.match(fs.readFileSync(path.join(dir, 'review-cold-codex-run-5.md'), 'utf8'), /reason="previous reviewed commit equals HEAD"/);

        // Rewriting the branch leaves a valid but non-ancestor SHA.
        gitAt(activeCwd, 'switch', '-c', 'rewritten', 'main');
        fs.appendFileSync(path.join(activeCwd, 'src/b.ts'), 'new branch\n');
        gitAt(activeCwd, 'add', '.');
        gitAt(activeCwd, 'commit', '-m', 'rewritten');
        await runCodeReviewPhase(makeState([id]), false, null, deps);
        assert.equal(bases.at(-1), 'main');
        assert.match(fs.readFileSync(path.join(dir, 'review-cold-codex-run-6.md'), 'utf8'), /not an ancestor/);
    });
});

void test('missing, malformed, and unresolved previous records force full review', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const id = 'unusable';
        writeTask(tasksRoot, id);
        initReviewRepo(activeCwd);
        const dir = path.join(tasksRoot, id);
        fs.writeFileSync(path.join(dir, 'review.md'), '# Review\n\n## Stage 1\n');
        const status = readStatus(id);
        status.phases.code_review!.iterations = 1;
        status.phases.code_review!.iterations_current_loop = 1;
        writeStatusToFile(path.join(dir, 'status.json'), status);
        const deps = realGitDeps(activeCwd, []);
        const bases: string[] = [];
        const coldBackend = deps.agentBackendById('codex');
        const cold = coldBackend.coldReview.bind(coldBackend);
        deps.agentBackendById('codex').coldReview = (request) => { bases.push(request.baseBranch); return cold(request); };
        await runCodeReviewPhase(makeState([id]), false, null, deps);
        assert.match(fs.readFileSync(path.join(dir, 'review-cold-codex-run-1.md'), 'utf8'), /no round record for the previous round/);
        fs.writeFileSync(path.join(dir, 'review-cold-codex-run-2.md'), 'malformed header\n');
        await runCodeReviewPhase(makeState([id]), false, null, deps);
        assert.match(fs.readFileSync(path.join(dir, 'review-cold-codex-run-3.md'), 'utf8'), /unparseable round record/);
        writeColdCodexArchive(dir, { round: 1, reviewedSha: 'f'.repeat(40), scope: 'full', base: 'main', reason: 'old' }, 'prior');
        await runCodeReviewPhase(makeState([id]), false, null, deps);
        assert.match(fs.readFileSync(path.join(dir, 'review-cold-codex-run-5.md'), 'utf8'), /does not resolve/);
        assert.deepEqual(bases, ['main', 'main', 'main']);
    });
});

void test('failed delta facts force full scope before cold-Codex runs', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const prior = 'b'.repeat(40);
        for (const [name, failedProbe, expectedReason] of [
            ['delta-paths', 'delta', /delta path probe failed/],
            ['prior-paths', 'prior', /previous change-set path probe failed/],
            ['line-stats', 'lines', /delta line-stat probe failed/],
        ] as const) {
            writeRoundTwoTask(tasksRoot, name);
            const bases: string[] = [];
            const deps = makeDeps({ activeCwd, events: [] });
            deps.findColdCodexArchiveForRound = () => ({
                round: 1, reviewedSha: prior, scope: 'full', base: 'main', reason: 'Round 1',
            });
            deps.getPathsInRange = range => {
                if (failedProbe === 'delta' && !range.includes('...')) return null;
                if (failedProbe === 'prior' && range.includes('...')) return null;
                return ['src/foo.ts'];
            };
            deps.getDeltaLineStats = () => failedProbe === 'lines'
                ? null : [{ path: 'src/foo.ts', added: 1, deleted: 0 }];
            const coldBackend = deps.agentBackendById('codex');
            const cold = coldBackend.coldReview.bind(coldBackend);
            deps.agentBackendById('codex').coldReview = (request) => { bases.push(request.baseBranch); return cold(request); };
            await runCodeReviewPhase(makeState([name]), false, null, deps);
            assert.deepEqual(bases, ['main']);
            assert.match(fs.readFileSync(path.join(tasksRoot, name, 'review-cold-codex-run-1.md'), 'utf8'), expectedReason);
        }
    });
});

void test('git range helpers distinguish failed probes from empty diffs', { concurrency: false }, async () => {
    await withTempTasksAsync((_tasksRoot, activeCwd) => {
        const head = initReviewRepo(activeCwd);
        assert.deepEqual(getPathsInRange(`${head}..${head}`, activeCwd), []);
        assert.deepEqual(getDeltaLineStats(head, activeCwd), []);
        assert.equal(getPathsInRange('missing-ref..HEAD', activeCwd), null);
        assert.equal(getDeltaLineStats('missing-ref', activeCwd), null);
        return Promise.resolve();
    });
});

void test('bundle disagreement is named as the full-scope reason', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        for (const id of ['member-a', 'member-b']) writeRoundTwoTask(tasksRoot, id);
        const deps = makeDeps({ activeCwd, events: [] });
        deps.findColdCodexArchiveForRound = dir => ({
            round: 1, reviewedSha: path.basename(dir) === 'member-a' ? 'b'.repeat(40) : 'c'.repeat(40),
            scope: 'full', base: 'main', reason: 'Round 1',
        });
        await runCodeReviewPhase(makeState(['member-a', 'member-b']), false, null, deps);
        assert.match(fs.readFileSync(path.join(tasksRoot, 'member-a', 'review-cold-codex-run-1.md'), 'utf8'), /bundle members disagree/);
        deps.findColdCodexArchiveForRound = dir => path.basename(dir) === 'member-a'
            ? { round: 1, reviewedSha: 'b'.repeat(40), scope: 'full', base: 'main', reason: 'Round 1' }
            : null;
        await runCodeReviewPhase(makeState(['member-a', 'member-b']), false, null, deps);
        assert.match(fs.readFileSync(path.join(tasksRoot, 'member-a', 'review-cold-codex-run-2.md'), 'utf8'), /no round record for the previous round/);
    });
});

void test('HEAD must resolve before cold-Codex and no review artifact is written on failure', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        writeTask(tasksRoot, 'no-head');
        const events: string[] = [];
        const deps = makeDeps({ activeCwd, events });
        deps.resolveCommit = () => null;
        const originalExit: typeof process.exit = process.exit.bind(process);
        process.exit = (code?: string | number | null): never => {
            throw Object.assign(new Error('process.exit'), { code });
        };
        try {
            await assert.rejects(
                () => runCodeReviewPhase(makeState(['no-head']), false, null, deps),
                (error: unknown) => isProcessExitError(error, 1),
            );
        } finally {
            process.exit = originalExit;
        }
        assert.deepEqual(events, ['verifyBranch']);
        assert.equal(fs.readdirSync(path.join(tasksRoot, 'no-head')).some(name => name.startsWith('review-cold-codex')), false);
    });
});

void test('archive records the SHA captured before cold-Codex if HEAD moves during the run', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        writeTask(tasksRoot, 'moving-head');
        const pinnedSha = initReviewRepo(activeCwd);
        const deps = realGitDeps(activeCwd, []);
        const coldBackend = deps.agentBackendById('codex');
        const cold = coldBackend.coldReview.bind(coldBackend);
        deps.agentBackendById('codex').coldReview = (...args) => {
            fs.appendFileSync(path.join(activeCwd, 'src/a.ts'), 'arrived during review\n');
            gitAt(activeCwd, 'add', '.');
            gitAt(activeCwd, 'commit', '-m', 'concurrent');
            return cold(...args);
        };
        await runCodeReviewPhase(makeState(['moving-head']), false, null, deps);
        const archive = findColdCodexArchiveForRound(path.join(tasksRoot, 'moving-head'), 1);
        assert.equal(archive?.reviewedSha, pinnedSha);
        assert.notEqual(gitAt(activeCwd, 'rev-parse', 'HEAD'), pinnedSha);
    });
});

for (const iteration of [0, 1]) {
    void test(`review invocation parity: foreman round ${iteration + 1} and cold lens`, { concurrency: false }, async () => {
        await withTempTasksAsync(async (tasksRoot, activeCwd) => {
            const { runClaude } = await import('../src/orchestrator/agents/claude.js');
            const { getClaudeConfig, getCodexConfig } = await import('../src/orchestrator/policy.js');
            const { promptCodeReview } = await import('../src/orchestrator/prompts/index.js');
            const previousPath = process.env.PATH;
            const previousLog = process.env.REVIEW_PARITY_LOG;
            const log = path.join(activeCwd, 'capture.jsonl');
            for (const binary of ['claude', 'codex']) {
                fs.writeFileSync(path.join(activeCwd, binary), `#!${process.execPath}
const fs = require('fs');
fs.appendFileSync(process.env.REVIEW_PARITY_LOG,JSON.stringify({binary:'${binary}',argv:process.argv.slice(2),cwd:process.cwd()})+'\\n');
const prompt = process.argv[process.argv.indexOf('-p') + 1];
const result = prompt?.startsWith('Read-only review lens:')
    ? prompt.includes('COLD_OVERALL_SIGNAL') ? ${JSON.stringify(COLD_CLAUDE_LENS_RETURN)} : ${JSON.stringify(ANCHORED_LENS_RETURN)}
    : 'clean review';
console.log(JSON.stringify({type:'result',result,session_id:'foreman-session'}));
console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'clean review'}}));
console.log(JSON.stringify({type:'turn.completed'}));
`, { mode: 0o755 });
            }
            try {
                process.env.PATH = `${activeCwd}${path.delimiter}${previousPath ?? ''}`;
                process.env.REVIEW_PARITY_LOG = log;
                writeTask(tasksRoot, 'parity-review');
                const status = readStatus('parity-review');
                status.task_size = 'L';
                status.phases.code_review!.iterations = iteration;
                status.phases.code_review!.iterations_current_loop = iteration;
                writeStatusToFile(path.join(tasksRoot, 'parity-review/status.json'), status);
                fs.writeFileSync(path.join(tasksRoot, 'parity-review/review.md'), '# Review\n\n## Stage 1\n\nfilled\n');
                const state = makeState(['parity-review']);
                const deps = makeDeps({ activeCwd, events: [] });
                deps.agentBackendFor = agentBackendFor;
                deps.agentBackendById = agentBackendById;
                const result = await runCodeReviewPhase(state, false, 'prior-review', deps);
                assert.equal(result?.agent, 'claude');
                const scope = { scope: 'full' as const, base: 'main', reason: iteration === 0
                    ? 'Round 1 (initial review)' : 'no round record for the previous round' };
                const prompt = promptCodeReview(state, 'main', deps.getScopedDiff('main', activeCwd), [
                    { backend: 'claude', label: 'cold-Claude', findings: COLD_CLAUDE_LENS_RETURN },
                    { backend: 'codex', label: 'cold-Codex', findings: 'clean review' },
                ], { ...scope, deltaDiff: null }, [], null, false, ANCHORED_LENS_RETURN);
                const claude = getClaudeConfig('code_review', state.tasks);
                await runClaude(prompt, false, iteration > 0 ? 'prior-review' : null, claude.model, claude.effort, claude.budget, undefined, activeCwd);
                const codex = getCodexConfig('code_review', state.tasks);
                await runColdCodexReview('main', codex.model, codex.effort, activeCwd);
                const captures = fs.readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line) as {binary:string;argv:string[];cwd:string});
                assert.equal(captures.length, 6);
                const lenses = captures.slice(0, 3).filter(call => call.binary === 'claude');
                assert.equal(lenses.length, 2);
                for (const lens of lenses) {
                    assert.match(lens.argv[1], /^Read-only review lens:/);
                    assert.ok(!lens.argv.includes('--resume'));
                }
                const cold = captures.slice(0, 3).find(call => call.binary === 'codex');
                assert.ok(cold);
                assert.deepEqual(captures[3], captures[4]);
                assert.deepEqual(cold, captures[5]);
                assert.deepEqual(cold.argv, ['exec','review','--json','-c','model_reasoning_effort=high','-c','sandbox_mode="read-only"','--base','main','-m',codex.model]);
                assert.equal(fs.realpathSync(cold.cwd), fs.realpathSync(activeCwd));
            } finally {
                if (previousPath === undefined) delete process.env.PATH; else process.env.PATH = previousPath;
                if (previousLog === undefined) delete process.env.REVIEW_PARITY_LOG; else process.env.REVIEW_PARITY_LOG = previousLog;
            }
        });
    });
}

void test('cold lens model follows effective size: L and delicate use CODEX_MODEL_FULL, M uses CODEX_MODEL_MINI', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const log = path.join(activeCwd, 'capture.jsonl');
        await fs.promises.writeFile(path.join(activeCwd, 'codex'), `#!${process.execPath}
const fs = require('fs');
fs.appendFileSync(process.env.REVIEW_PARITY_LOG, JSON.stringify({binary:'codex',argv:process.argv.slice(2),cwd:process.cwd()})+'\\n');
console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'clean review'}}));
console.log(JSON.stringify({type:'turn.completed'}));
`, { mode: 0o755 });
        // Model overrides freeze at import time, so resolve the real backend in a fresh process.
        const script = `
            import { agentBackendById } from ${JSON.stringify(path.join(process.cwd(), 'src/orchestrator/agents/backend.ts'))};
            const backend = agentBackendById('codex');
            for (const status of [
                { task_size: 'L', delicate: false },
                { task_size: 'M', delicate: true },
                { task_size: 'M', delicate: false },
            ]) {
                const result = await backend.coldReview({
                    role: 'cold_reviewer', phase: 'code_review', tasks: [{ taskId: 'model-review', status }],
                    baseBranch: 'main', cwd: process.env.COLD_LENS_CWD,
                });
                if (!result.success) throw new Error('cold review failed: ' + JSON.stringify(status));
            }
        `;
        const result = spawnSync(process.execPath, [
            '--import', path.join(process.cwd(), 'tests/md-loader-register.mjs'),
            '--import', import.meta.resolve('tsx'), '--input-type=module', '-e', script,
        ], {
            cwd: process.cwd(), encoding: 'utf8',
            env: {
                ...process.env,
                PATH: `${activeCwd}${path.delimiter}${process.env.PATH ?? ''}`,
                REVIEW_PARITY_LOG: log, CANON_TASKS_DIR_OVERRIDE: tasksRoot, COLD_LENS_CWD: activeCwd,
                CODEX_MODEL_MINI: 'cold-lens-test-mini', CODEX_MODEL_FULL: 'cold-lens-test-full',
            },
        });
        assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
        const captures = fs.readFileSync(log, 'utf8').trim().split('\n')
            .map(line => JSON.parse(line) as { binary: string; argv: string[]; cwd: string });
        assert.equal(captures.length, 3);
        for (const [index, model] of ['cold-lens-test-full', 'cold-lens-test-full', 'cold-lens-test-mini'].entries()) {
            assert.equal(captures[index].binary, 'codex');
            assert.deepEqual(captures[index].argv, [
                'exec', 'review', '--json', '-c', 'model_reasoning_effort=high', '-c', 'sandbox_mode="read-only"', '--base', 'main', '-m', model,
            ]);
            assert.equal(fs.realpathSync(captures[index].cwd), fs.realpathSync(activeCwd));
        }
    });
});

void test('Claude provider dispatches both Claude lenses, removes stale findings and preserves delta round records', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const id = 'claude-review';
        writeTask(tasksRoot, id);
        const dir = path.join(tasksRoot, id);
        fs.writeFileSync(path.join(dir, 'review-cold-codex.md'), 'stale Codex finding');
        const events: string[] = [];
        const deps = makeDeps({ activeCwd, events, onClaude: prompt => {
            assert.ok(prompt.includes(ANCHORED_LENS_RETURN));
            assert.ok(prompt.includes(COLD_CLAUDE_LENS_RETURN));
            assert.doesNotMatch(prompt, /cold-Codex|codex review|\bCodex\b/);
        } });
        const lookup = deps.agentBackendFor;
        deps.agentBackendFor = (role, assignment) => {
            assert.equal(role, 'reviewer');
            assert.equal(assignment[role], 'claude');
            return lookup(role, assignment);
        };
        deps.findColdCodexArchiveForRound = findColdCodexArchiveForRound;
        const state = makeState([id]); state.provider = 'claude';
        await runCodeReviewPhase(state, false, null, deps);
        assert.deepEqual(events, ['verifyBranch', 'anchored', 'cold-claude', 'foreman']);
        assert.equal(fs.existsSync(path.join(dir, 'review-cold-codex.md')), false);
        const first = findColdCodexArchiveForRound(dir, 1);
        assert.deepEqual(first, { round: 1, reviewedSha: 'a'.repeat(40), scope: 'full', base: 'main', reason: 'Round 1 (initial review)' });
        const firstBody = fs.readFileSync(path.join(dir, 'review-round-1.md'), 'utf8');
        assert.match(firstBody, /round=1 .*scope=full/);
        assert.doesNotMatch(firstBody, /No orchestrator cold lens|\bCodex\b/);
        assert.equal(fs.readdirSync(dir).some(name => name.startsWith('review-cold-codex-run-')), false);
        fs.writeFileSync(path.join(dir, 'review.md'), '# Review\n\n## Stage 1\n');
        const status = readStatus(id);
        status.phases.code_review!.iterations_current_loop = 1;
        status.phases.code_review!.iterations = 1;
        writeStatusToFile(path.join(dir, 'status.json'), status);
        deps.resolveCommit = ref => ref === 'HEAD' ? 'b'.repeat(40) : ref;
        const secondState = makeState([id]); secondState.provider = 'claude';
        await runCodeReviewPhase(secondState, false, 'foreman-session', deps);
        const second = findColdCodexArchiveForRound(dir, 2);
        assert.equal(second?.scope, 'delta');
        assert.equal(second?.base, first?.reviewedSha);
        assert.equal(second?.reviewedSha, 'b'.repeat(40));
        assert.match(fs.readFileSync(path.join(dir, 'review-round-2.md'), 'utf8'), /round=2 .*scope=delta/);
        assert.equal(fs.readdirSync(dir).some(name => name.startsWith('review-cold-codex-run-')), false);
        assert.equal(fs.existsSync(path.join(dir, 'review-cold-codex.md')), false);
    });
});

for (const scenario of ['mixed-to-claude', 'claude-to-mixed', 'conflict', 'agreement', 'malformed'] as const) {
    void test(`round lookup across record families: ${scenario}`, { concurrency: false }, async () => {
        await withTempTasksAsync(async (tasksRoot, activeCwd) => {
            const id = `family-${scenario}`;
            writeRoundTwoTask(tasksRoot, id);
            const dir = path.join(tasksRoot, id);
            fs.writeFileSync(path.join(dir, 'review-cold-agy.md'), 'stale agy findings');
            const prior = 'a'.repeat(40);
            const header = { round: 1, reviewedSha: prior, scope: 'full' as const, base: 'main', reason: 'Round 1' };
            if (scenario !== 'claude-to-mixed' && scenario !== 'malformed') writeColdCodexArchive(dir, header, 'prior findings');
            if (scenario !== 'mixed-to-claude') {
                const sha = scenario === 'conflict' ? 'c'.repeat(40) : prior;
                fs.writeFileSync(path.join(dir, 'review-round-1.md'), scenario === 'malformed' ? 'malformed header\n'
                    : `<!-- round=1 reviewed_sha=${sha} scope=full base=main reason="Round 1" -->\n\nCode-review round record.\n`);
            }
            const events: string[] = [];
            const deps = makeDeps({ activeCwd, events });
            deps.findColdCodexArchiveForRound = findColdCodexArchiveForRound;
            deps.hasMalformedColdCodexArchive = hasMalformedColdCodexArchive;
            deps.hasConflictingRoundRecords = hasConflictingRoundRecords;
            deps.resolveCommit = ref => ref === 'HEAD' ? 'b'.repeat(40) : ref;
            const state = makeState([id]);
            state.provider = scenario === 'claude-to-mixed' ? 'mixed' : 'claude';
            await runCodeReviewPhase(state, false, null, deps);
            assert.equal(fs.existsSync(path.join(dir, 'review-cold-agy.md')), false);
            const record = findColdCodexArchiveForRound(dir, 2);
            assert.ok(record);
            if (scenario === 'conflict') {
                assert.equal(record.scope, 'full');
                assert.match(record.reason, /round records for the previous round disagree on the reviewed commit/);
            } else if (scenario === 'malformed') {
                assert.equal(record.scope, 'full');
                assert.match(record.reason, /unparseable round record/);
                assert.equal(hasMalformedColdCodexArchive(dir), true);
            } else {
                assert.equal(record.scope, 'delta');
                assert.equal(record.base, prior);
            }
            if (state.provider === 'mixed') {
                assert.match(fs.readFileSync(path.join(dir, 'review-cold-codex-run-1.md'), 'utf8'), /round=2 .*scope=delta/);
                assert.equal(fs.readFileSync(path.join(dir, 'review-cold-codex.md'), 'utf8'), '[P2] src/foo.ts:10 - null deref');
                assert.deepEqual(fs.readdirSync(dir).filter(name => name.startsWith('review-round-')), ['review-round-1.md']);
                assert.ok(events.some(event => event.startsWith('cold:')));
            } else {
                const newName = scenario === 'mixed-to-claude' ? 'review-round-1.md' : 'review-round-2.md';
                assert.match(fs.readFileSync(path.join(dir, newName), 'utf8'), /round=2 /);
                assert.equal(fs.existsSync(path.join(dir, 'review-cold-codex.md')), false);
                assert.equal(events.some(event => event.startsWith('cold:')), false);
            }
        });
    });
}

void test('round-record families number independently and select the newest matching header round', { concurrency: false }, async () => {
    await withTempTasksAsync(tasksRoot => {
        const dir = path.join(tasksRoot, 'record-numbering');
        fs.mkdirSync(dir);
        const sha = 'a'.repeat(40);
        const header = { round: 1, reviewedSha: sha, scope: 'full' as const, base: 'main', reason: 'Round 1' };
        fs.writeFileSync(path.join(dir, 'review-cold-codex-run-12.md'),
            `<!-- round=1 reviewed_sha=${sha} scope=full base=main reason="Round 1" -->\n\nold findings`);
        for (const n of [1, 2, 10]) {
            const reviewedSha = n === 10 ? sha : 'c'.repeat(40);
            fs.writeFileSync(path.join(dir, `${ROUND_RECORD_PREFIX}${n}.md`),
                `<!-- round=1 reviewed_sha=${reviewedSha} scope=full base=main reason="Round 1" -->\n\nround record`);
        }
        fs.writeFileSync(path.join(dir, 'review-round-99.md.bak'), 'ignored backup');
        fs.writeFileSync(path.join(dir, 'review-round-other.md'), 'ignored name');
        fs.writeFileSync(path.join(dir, 'review-prior-100.md'), 'unrelated archive');
        assert.equal(hasMalformedColdCodexArchive(dir), false);
        assert.equal(hasConflictingRoundRecords(dir, 1), false);
        const next = { ...header, round: 2, reviewedSha: 'b'.repeat(40), reason: 'fix "quoted"' };
        assert.equal(writeRoundRecord(dir, next), 'review-round-11.md');
        const neutral = fs.readFileSync(path.join(dir, 'review-round-11.md'), 'utf8');
        assert.equal(neutral, `<!-- round=2 reviewed_sha=${next.reviewedSha} scope=full base=main reason="fix 'quoted'" -->\n\nCode-review round record. No lens findings: the header above is the round state that delta scope reads.\n`);
        assert.equal(writeColdCodexArchive(dir, next, 'verbatim findings\n'), 'review-cold-codex-run-13.md');
        assert.equal(fs.readFileSync(path.join(dir, 'review-cold-codex-run-13.md'), 'utf8'),
            `<!-- round=2 reviewed_sha=${next.reviewedSha} scope=full base=main reason="fix 'quoted'" -->\n\nverbatim findings\n`);
        assert.equal(findColdCodexArchiveForRound(dir, 1)?.reviewedSha, sha);
        assert.equal(findColdCodexArchiveForRound(dir, 2)?.reviewedSha, next.reviewedSha);
        assert.equal(findColdCodexArchiveForRound(dir, 3), null);
        fs.writeFileSync(path.join(dir, 'review-round-12.md'),
            `<!-- round=1 reviewed_sha=${'c'.repeat(40)} scope=full base=main reason="latest round 1" -->\n\nround record`);
        assert.equal(hasConflictingRoundRecords(dir, 1), true);
        assert.equal(findColdCodexArchiveForRound(dir, 1), null);
        assert.equal(hasConflictingRoundRecords(dir, 2), false);
        return Promise.resolve();
    });
});

for (const prefix of ['review-round-', 'review-cold-codex-run-']) {
    void test(`record parsing and malformed checks: ${prefix}`, { concurrency: false }, async () => {
        await withTempTasksAsync(tasksRoot => {
            const dir = path.join(tasksRoot, 'record-parsing'); fs.mkdirSync(dir);
            const sha = 'a'.repeat(40);
            const header = `<!-- round=1 reviewed_sha=${sha} scope=full base=main reason="CRLF" -->\r\n\r\nrecord`;
            fs.writeFileSync(path.join(dir, `${prefix}0.md`), header);
            assert.equal(findColdCodexArchiveForRound(dir, 1)?.reason, 'CRLF');
            assert.equal(hasMalformedColdCodexArchive(dir), false);
            fs.writeFileSync(path.join(dir, `${prefix}1.md`), 'malformed');
            assert.equal(hasMalformedColdCodexArchive(dir), true);
            // The newest malformed file is skipped by lookup, just as for legacy archives.
            assert.equal(findColdCodexArchiveForRound(dir, 1)?.reviewedSha, sha);
            fs.writeFileSync(path.join(dir, `${prefix}1.md`), header);
            fs.mkdirSync(path.join(dir, `${prefix}2.md`));
            assert.equal(hasMalformedColdCodexArchive(dir), true);
            assert.equal(findColdCodexArchiveForRound(dir, 1)?.reviewedSha, sha);
            return Promise.resolve();
        });
    });
}

void test('Gemini cold review and foreman keep the pinned head when the checkout returns to that head', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const ids = ['gemini-primary', 'gemini-secondary'];
        for (const id of ids) {
            writeTask(tasksRoot, id);
            fs.writeFileSync(path.join(tasksRoot, id, 'review-cold-codex.md'), 'stale');
        }
        initReviewRepo(activeCwd);
        fs.mkdirSync(path.join(activeCwd, 'tasks', 'archived-task'), { recursive: true });
        fs.writeFileSync(path.join(activeCwd, 'tasks/archived-task/spec.md'), 'Spec text from an earlier round\n');
        fs.writeFileSync(path.join(activeCwd, 'tasks-guide.md'), 'Project guide outside the artifact directory\n');
        gitAt(activeCwd, 'add', 'tasks', 'tasks-guide.md');
        gitAt(activeCwd, 'commit', '-m', 'committed task artifacts and project guide');
        const head = gitAt(activeCwd, 'rev-parse', 'HEAD');
        const base = gitAt(activeCwd, 'rev-parse', 'main');
        const events: string[] = [];
        const findings = '[P2] Example finding — src/a.ts:2\n';
        const deps = realGitDeps(activeCwd, events, prompt => {
            assert.match(prompt, /Cold Lens Findings — Cold-Gemini/);
            assert.ok(prompt.includes(findings));
            assert.ok(prompt.includes(`cold-Gemini reviewed \`${base}..${head}\``));
            assert.match(prompt, /diff --git a\/src\/a\.ts/);
            assert.doesNotMatch(prompt, /added-late|\.\.\.?HEAD\b/);
        });
        deps.getScopedDiff = () => { throw new Error('must use the pinned diff'); };
        deps.resolveMergeBase = (...args) => {
            fs.writeFileSync(path.join(activeCwd, 'src/added-late.ts'), 'added during review\n');
            gitAt(activeCwd, 'add', 'src/added-late.ts');
            gitAt(activeCwd, 'commit', '-m', 'concurrent change');
            return resolveMergeBase(...args);
        };
        const lookup = deps.agentBackendById;
        deps.agentBackendById = id => {
            const backend = lookup(id);
            if (id !== 'agy') return backend;
            return { ...backend, id: 'agy', coldReview: async request => {
                events.push('cold');
                assert.deepEqual(request.range, { baseSha: base, headSha: head, files: ['src/a.ts', 'tasks-guide.md', 'tasks/archived-task/spec.md'] });
                assert.ok(request.range);
                const { promptColdReviewAgy } = await import('../src/orchestrator/prompts/index.js');
                const prompt = promptColdReviewAgy(request.range);
                assert.match(prompt, /- `src\/a\.ts`/);
                assert.match(prompt, /- `tasks-guide\.md`/);
                assert.doesNotMatch(prompt, /\bHEAD\b|added-late|tasks\/archived-task/);
                const command = prompt.match(/Inspect it with `([^`]+)`/)?.[1];
                assert.equal(command, `git diff ${base}..${head} -- ':(top,exclude)tasks'`);
                assert.match(gitAt(activeCwd, 'diff', `${base}..${head}`), /Spec text from an earlier round/);
                const patch = execFileSync('sh', ['-c', command], { cwd: activeCwd, encoding: 'utf8' });
                assert.match(patch, /src\/a\.ts/);
                assert.match(patch, /tasks-guide\.md/);
                assert.doesNotMatch(patch, /tasks\/archived-task|Spec text from an earlier round/);
                gitAt(activeCwd, 'reset', '--hard', head);
                return { success: true, findings, durationMs: 1 };
            } };
        };
        await runCodeReviewPhase({ ...makeState(ids), provider: 'gemini' }, false, null, deps);
        assert.deepEqual(events, ['verifyBranch', 'anchored', 'cold-claude', 'cold', 'foreman']);
        for (const id of ids) {
            const dir = path.join(tasksRoot, id);
            assert.equal(findColdCodexArchiveForRound(dir, 1)?.reviewedSha, head);
            assert.match(fs.readFileSync(path.join(dir, 'review-round-1.md'), 'utf8'), /scope=full/);
            for (const file of ['review-cold-agy.md', 'review-cold-agy-run-1.md']) {
                assert.equal(fs.readFileSync(path.join(dir, file), 'utf8'), findings);
            }
            assert.equal(fs.existsSync(path.join(dir, 'review-cold-codex.md')), false);
        }
        assert.equal(gitAt(activeCwd, 'rev-parse', 'HEAD'), head);
        assert.equal(resolveMergeBase('unknown-base', head, activeCwd), null);
    });
});

for (const failure of ['merge base', 'changed-file list', 'agy result'] as const) {
    void test(`Gemini review parks before Claude when the ${failure} fails`, { concurrency: false }, async () => {
        await withTempTasksAsync(async (tasksRoot, activeCwd) => {
            const id = 'gemini-cold-failure';
            writeTask(tasksRoot, id);
            const events: string[] = [];
            const deps = makeDeps({ activeCwd, events, coldSuccess: false });
            if (failure === 'merge base') deps.resolveMergeBase = () => null;
            if (failure === 'changed-file list') deps.getPathsInRange = () => null;
            await assert.rejects(
                runCodeReviewPhase({ ...makeState([id]), provider: 'gemini' }, false, null, deps),
                (error: unknown) => error instanceof AgentSessionError && (failure === 'merge base'
                    ? error.agent === 'claude' && /pinned code-review round.*merge base/.test(error.reason)
                    : error.agent === 'agy' && error.reason.includes('cold-Gemini') &&
                        error.reason.includes(failure === 'agy result' ? 'agy did not complete' : failure)),
            );
            assert.equal(events.includes('foreman'), false);
            assert.equal(events.some(event => event.startsWith('cold:')), failure === 'agy result');
            assertAbsentLensArtifacts(path.join(tasksRoot, id));
        });
    });
}

void test('Gemini delta reuses the previous mixed scope record without resolving a merge base', { concurrency: false }, async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const id = 'gemini-delta';
        writeRoundTwoTask(tasksRoot, id);
        const dir = path.join(tasksRoot, id);
        const prior = 'a'.repeat(40);
        const head = 'b'.repeat(40);
        writeColdCodexArchive(dir, { round: 1, reviewedSha: prior, scope: 'full', base: 'main', reason: 'initial' }, 'prior mixed findings');
        fs.writeFileSync(path.join(dir, 'review-cold-agy-run-3.md'), 'unparsed prior agy output');
        const deps = makeDeps({ activeCwd, events: [], onClaude: prompt => {
            assert.ok(prompt.includes(`git diff main...${head}`));
            assert.ok(prompt.includes(`cold-Gemini reviewed \`${prior}..${head}\``));
        } });
        deps.findColdCodexArchiveForRound = findColdCodexArchiveForRound;
        deps.resolveCommit = ref => ref === 'HEAD' ? head : ref;
        deps.resolveMergeBase = () => { throw new Error('delta already has a base SHA'); };
        const lookup = deps.agentBackendById;
        deps.agentBackendById = id => {
            const mock = lookup(id);
            return id === 'agy' ? { ...mock, coldReview: request => {
                assert.deepEqual(request.range, { baseSha: prior, headSha: head, files: ['src/foo.ts'] });
                return mock.coldReview(request);
            } } : mock;
        };
        await runCodeReviewPhase({ ...makeState([id]), provider: 'gemini' }, false, null, deps);
        const record = findColdCodexArchiveForRound(dir, 2);
        assert.equal(record?.base, prior);
        assert.equal(record?.scope, 'delta');
        assert.equal(record?.reviewedSha, head);
        assert.match(fs.readFileSync(path.join(dir, 'review-cold-agy-run-4.md'), 'utf8'), /null deref/);
        assert.equal(fs.readFileSync(path.join(dir, 'review-cold-agy-run-3.md'), 'utf8'), 'unparsed prior agy output');
    });
});

for (const scenario of ['ordinary failure', 'usage limit', 'long usage limit message', 'delicate full-send usage limit'] as const) {
    void test(`cold Codex review parks with its failure reason: ${scenario}`, () => {
        withTempDir('cold-review-failure-', dir => {
            const id = 'review-limit';
            const fixture = prepareReviewEntryMainFixture(dir, id, true, false);
            setupInvocationLoggingCliTools(fixture.fakeBins);
            const saved = JSON.parse(fs.readFileSync(fixture.statusPath, 'utf8')) as StatusJson;
            const delicate = scenario === 'delicate full-send usage limit';
            saved.delicate = delicate;
            saved.full_send = delicate;
            writeStatusToFile(fixture.statusPath, saved);
            const message = scenario === 'ordinary failure' ? 'Codex authentication expired'
                : scenario === 'long usage limit message' ? `${'x'.repeat(520)} ${PLAN_LIMIT}` : PLAN_LIMIT;
            const displayed = scenario === 'long usage limit message' ? 'x'.repeat(499) + '…' : message;
            const usageLimit = scenario !== 'ordinary failure';
            const env = {
                ...process.env, CANON_PROVIDER: undefined, CANON_TASKS_DIR_OVERRIDE: fixture.tasksRoot,
                CANON_WORKTREES_ROOT: path.join(fixture.localDir, '.canon', 'worktrees'),
                PATH: fixture.fakeBins + path.delimiter + process.env.PATH,
                FAKE_AGENT_LOG: path.join(dir, 'agents.log'),
                FAKE_LENS_LOG: path.join(dir, 'lenses.log'),
                FAKE_CODEX_RESULTS: JSON.stringify([{ events: codexLimitEvents(message), exit: 1 }]),
            };
            const run = runMainInline(id, delicate ? ['--force'] : [], env, fixture.localDir);
            assert.equal(run.status, 2, combinedOutput(run));
            const blocked = JSON.parse(fs.readFileSync(fixture.statusPath, 'utf8')) as StatusJson;
            assert.equal(blocked.phases.code_review?.status, 'blocked');
            const escalation = blocked.escalations?.[0];
            assert.ok(escalation, combinedOutput(run));
            assert.ok(escalation.reason.includes(displayed), escalation.reason);
            assert.doesNotMatch(escalation.reason, /x{500}/);
            assert.equal(escalation.usage_limit, usageLimit ? true : undefined);
            assert.deepEqual(readAgentInvocations(env.FAKE_AGENT_LOG), ['codex']);
            assert.deepEqual(readAgentInvocations(env.FAKE_LENS_LOG).sort(), ['anchored', 'cold']);
            assert.match(escalation.reason, /cold-Codex review could not be obtained/);
            assert.match(escalation.reason, /the code_review phase has not advanced/i);
            if (!usageLimit) {
                assert.doesNotMatch(escalation.reason, /no findings output/);
                return;
            }
            assert.match(escalation.reason, /it resets, or you add credits or raise the cap or quota/);
            assert.doesNotMatch(escalation.reason, /Fix the cause/);
            assert.equal(escalation.reason.includes('startup requires --force'), delicate);
            const command = escalation.reason.match(/\x60(canon run [^\x60]+)\x60/)?.[1].split(' ');
            assert.deepEqual(command, ['canon', 'run', id]);
            if (delicate) {
                const next = runMainInline(command[2], command.slice(3), env, fixture.localDir);
                assert.equal(next.status, 1, combinedOutput(next));
                assert.match(combinedOutput(next), /requires --force/);
                assert.deepEqual(readAgentInvocations(env.FAKE_AGENT_LOG), ['codex']);
            }
        });
    });
}

void test('lens validators require compliance evidence and accept fenced, indented returns', () => {
    const passed = ANCHORED_LENS_RETURN;
    const failed = passed.replace('STAGE_1: pass', 'STAGE_1: fail')
        .replace('STAGE_1_GAPS: (none)', 'STAGE_1_GAPS:\n- AC-1 has no implementation')
        .replace('OVERALL_SIGNAL: approve', 'OVERALL_SIGNAL: changes_requested');
    const failWithoutStage2 = failed.replace('STAGE_2_FINDINGS: (none)\n', '');
    const frame = (body: string) => '```text\r\n' + body.split('\n').map(line => '    ' + line + ' ').join('\r\n') + '\r\n```';
    const markerOnly = 'STAGE_1: pass\nSTAGE_2_FINDINGS: (none)\nOVERALL_SIGNAL: approve';
    const emptyTable = passed.replace('| AC-1 | Met | fixture evidence |\n', '');
    for (const [label, body, carry, valid] of [
        ['pass', passed, false, true],
        ['fenced pass', frame(passed), false, true],
        ['markers only', markerOnly, false, false],
        ['header and separator only', emptyTable, false, false],
        ['no Stage 1 gaps section', passed.replace('STAGE_1_GAPS: (none)\n', ''), false, false],
        ['failed without a gap', failWithoutStage2.replace('- AC-1 has no implementation', '(none)'), false, false],
        ['failed with a blank bullet', failWithoutStage2.replace('- AC-1 has no implementation', '- '), false, false],
        ['failed without Stage 2', failWithoutStage2, false, true],
        ['failed without Stage 2 in carry', frame(failWithoutStage2), true, true],
        ['failed with Stage 2 in carry', frame(failed), true, true],
        ['failed with Stage 2 in block', failed, false, false],
        ['failed with approve in block', failWithoutStage2.replace('changes_requested', 'approve'), false, false],
        ['failed with approve in carry', failed.replace('changes_requested', 'approve'), true, false],
    ] as const) assert.equal(isValidAnchoredLensReturn(body, carry), valid, label);
    assert.ok(isValidColdLensReturn(COLD_CLAUDE_LENS_RETURN));
    assert.ok(isValidColdLensReturn(frame('COLD_FINDINGS:\n- [correctness bug] src/a.ts:1 bug\nCOLD_OVERALL_SIGNAL: changes_requested')));
    assert.ok(!isValidColdLensReturn('COLD_FINDINGS: (none)\nOVERALL_SIGNAL: approve'));
    assert.ok(!isValidColdLensReturn('COLD_OVERALL_SIGNAL: approve'));
    assert.ok(!isValidColdLensReturn(''));
    assert.ok(!isValidColdLensReturn('COLD_FINDINGS: (none)\nCOLD_OVERALL_SIGNAL: approve_this'));
});

void test('lens validators reject bare findings sections and placeholder gaps', () => {
    const bareStage2 = ANCHORED_LENS_RETURN.replace('STAGE_2_FINDINGS: (none)', 'STAGE_2_FINDINGS:');
    const failed = ANCHORED_LENS_RETURN.replace('STAGE_1: pass', 'STAGE_1: fail')
        .replace('OVERALL_SIGNAL: approve', 'OVERALL_SIGNAL: changes_requested');
    const bareCarryStage2 = failed.replace('STAGE_1_GAPS: (none)', 'STAGE_1_GAPS:\n- AC-1 is missing')
        .replace('STAGE_2_FINDINGS: (none)', 'STAGE_2_FINDINGS:');
    const gapWith = (item: string): string => failed.replace('STAGE_1_GAPS: (none)', `STAGE_1_GAPS: ${item}`)
        .replace('STAGE_2_FINDINGS: (none)\n', '');

    const results = {
        bareColdApproval: isValidColdLensReturn('COLD_FINDINGS:\nCOLD_OVERALL_SIGNAL: approve'),
        bareColdChangesRequested: isValidColdLensReturn('COLD_FINDINGS:\nCOLD_OVERALL_SIGNAL: changes_requested'),
        coldChangesRequestedWithNoFindings: isValidColdLensReturn('COLD_FINDINGS: (none)\nCOLD_OVERALL_SIGNAL: changes_requested'),
        coldBlankBullet: isValidColdLensReturn('COLD_FINDINGS:\n- \nCOLD_OVERALL_SIGNAL: approve'),
        bareStage2AfterPass: isValidAnchoredLensReturn(bareStage2, false),
        bareStage2InCarry: isValidAnchoredLensReturn(bareCarryStage2, true),
        gapWithNone: isValidAnchoredLensReturn(gapWith('None.'), false),
        gapWithNA: isValidAnchoredLensReturn(gapWith('N/A'), false),
        gapWithNumberedPlaceholder: isValidAnchoredLensReturn(gapWith('1. (N/A).'), true),
        carryWithExplicitEmptyStage2: isValidAnchoredLensReturn(bareCarryStage2.replace('STAGE_2_FINDINGS:', 'STAGE_2_FINDINGS: (none)'), true),
        stage2WithFinding: isValidAnchoredLensReturn(bareStage2.replace('STAGE_2_FINDINGS:', 'STAGE_2_FINDINGS:\n- [correctness bug] src/a.ts:1 bug'), false),
    };
    assert.deepEqual(results, {
        bareColdApproval: false,
        bareColdChangesRequested: false,
        coldChangesRequestedWithNoFindings: false,
        coldBlankBullet: false,
        bareStage2AfterPass: false,
        bareStage2InCarry: false,
        gapWithNone: false,
        gapWithNA: false,
        gapWithNumberedPlaceholder: false,
        carryWithExplicitEmptyStage2: true,
        stage2WithFinding: true,
    });
});

void test('lens validators distinguish clean empty variants from incomplete prose', () => {
    const cold = (findings: string, signal = 'approve'): boolean =>
        isValidColdLensReturn(`COLD_FINDINGS: ${findings}\nCOLD_OVERALL_SIGNAL: ${signal}`);
    const anchored = (findings: string): boolean =>
        isValidAnchoredLensReturn(ANCHORED_LENS_RETURN.replace('STAGE_2_FINDINGS: (none)', `STAGE_2_FINDINGS: ${findings}`), false);
    const gap = (item: string): boolean => isValidAnchoredLensReturn(ANCHORED_LENS_RETURN
        .replace('STAGE_1: pass', 'STAGE_1: fail')
        .replace('STAGE_1_GAPS: (none)', `STAGE_1_GAPS: ${item}`)
        .replace('STAGE_2_FINDINGS: (none)\n', '')
        .replace('OVERALL_SIGNAL: approve', 'OVERALL_SIGNAL: changes_requested'), false);
    const incomplete = 'Review incomplete: unable to inspect the diff.';
    const results = {
        coldNoneWithPeriod: cold('None.'),
        anchoredPlainNone: anchored('none'),
        coldParenthesesWithPeriod: cold('(none).'),
        anchoredEmptyList: anchored('\n- **Not applicable.**\n- _None found._'),
        coldInlineCodeEmpty: cold('`(none)`.'),
        coldNoGaps: cold('No gaps'),
        incompleteCold: cold(incomplete),
        incompleteStage2: anchored(incomplete),
        coldNoFindingsWithChanges: cold('No findings', 'changes_requested'),
        noGapsFound: gap('No gaps found'),
        gapWithInlineCodeEmpty: gap('`(none)`'),
        coldUnknownCategory: cold('[note] Review stopped early.'),
        anchoredColdOnlyCategory: anchored('[race condition] src/a.ts:1 shared state changed'),
        taggedColdWithContinuation: cold('\n- **[race condition]** src/a.ts:1 shared state changed\n  The next reader sees an old value.', 'changes_requested'),
        taggedStage2WithContinuation: anchored('\n1) [risk/guardrail] src/a.ts:1 missing check\n   Calls can bypass it.'),
        actualFreeFormGap: gap('AC-1 still lacks the required behavior.'),
    };
    assert.deepEqual(results, {
        coldNoneWithPeriod: true,
        anchoredPlainNone: true,
        coldParenthesesWithPeriod: true,
        anchoredEmptyList: true,
        coldInlineCodeEmpty: true,
        coldNoGaps: true,
        incompleteCold: false,
        incompleteStage2: false,
        coldNoFindingsWithChanges: false,
        noGapsFound: false,
        gapWithInlineCodeEmpty: false,
        coldUnknownCategory: false,
        anchoredColdOnlyCategory: false,
        taggedColdWithContinuation: true,
        taggedStage2WithContinuation: true,
        actualFreeFormGap: true,
    });
});

void test('cold-Claude retains committed canon doc hunks and excludes committed task paths', async () => {
    await withTempTasksAsync((_, activeCwd) => {
        const prior = initReviewRepo(activeCwd);
        fs.mkdirSync(path.join(activeCwd, 'tasks/example-task'), { recursive: true });
        fs.mkdirSync(path.join(activeCwd, 'docs'));
        fs.writeFileSync(path.join(activeCwd, 'tasks/example-task/spec.md'), 'spec-only sentinel\n');
        fs.writeFileSync(path.join(activeCwd, 'docs/decisions.md'), 'changed decision sentinel\n');
        gitAt(activeCwd, 'add', 'tasks', 'docs');
        gitAt(activeCwd, 'commit', '-m', 'docs and artifacts');
        const coldRange = `${prior}..HEAD`;
        assert.match(gitAt(activeCwd, 'diff', coldRange), /spec-only sentinel/);
        const diff = getScopedDiffInRange(coldRange, activeCwd, 50_000, { excludeTasks: true });
        assert.ok(diff);
        const prompt = promptColdReviewClaude({ diff, coldRange, scopeWord: 'Delta', pinned: false });
        assert.match(prompt, /diff --git a\/docs\/decisions\.md b\/docs\/decisions\.md/);
        assert.match(prompt, /^\+changed decision sentinel$/m);
        assert.doesNotMatch(prompt, /tasks\/|spec-only sentinel/);
        return Promise.resolve();
    });
});

const FAILED_ANCHORED_RETURN = ANCHORED_LENS_RETURN.replace('STAGE_1: pass', 'STAGE_1: fail')
    .replace('STAGE_1_GAPS: (none)', 'STAGE_1_GAPS:\n- AC-1 is missing')
    .replace('OVERALL_SIGNAL: approve', 'OVERALL_SIGNAL: changes_requested');

void test('explicit Stage 2 not-run is valid only for carry mode after failed Stage 1', () => {
    const withStage2 = (body: string): string =>
        FAILED_ANCHORED_RETURN.replace('STAGE_2_FINDINGS: (none)', `STAGE_2_FINDINGS: ${body}`);
    const skipped = withStage2('Stage 2 did not run');
    const results = {
        explicitCarrySkip: isValidAnchoredLensReturn(skipped, true),
        parenthesizedCarrySkip: isValidAnchoredLensReturn(withStage2('Not run (Stage 1 failed)'), true),
        formattedCarrySkip: isValidAnchoredLensReturn(withStage2('\n- **Stage 2 was not run.**'), true),
        taggedCarryFinding: isValidAnchoredLensReturn(withStage2('\n- [correctness bug] src/a.ts:1 wrong value'), true),
        cleanEmptyCarryStage2: isValidAnchoredLensReturn(withStage2('(none)'), true),
        blockModeSkip: isValidAnchoredLensReturn(skipped, false),
        passWithSkip: isValidAnchoredLensReturn(ANCHORED_LENS_RETURN.replace('(none)\nOVERALL_SIGNAL', 'Stage 2 did not run\nOVERALL_SIGNAL'), true),
        failedWithPlaceholderGap: isValidAnchoredLensReturn(skipped.replace('- AC-1 is missing', 'No gaps found'), true),
        failedWithApproval: isValidAnchoredLensReturn(skipped.replace('OVERALL_SIGNAL: changes_requested', 'OVERALL_SIGNAL: approve'), true),
        contradictoryCarryStage2: isValidAnchoredLensReturn(withStage2('Stage 2 did not run\n- (none)'), true),
        unanchoredSkip: isValidColdLensReturn('COLD_FINDINGS: Stage 2 did not run\nCOLD_OVERALL_SIGNAL: approve'),
    };
    assert.deepEqual(results, {
        explicitCarrySkip: true,
        parenthesizedCarrySkip: true,
        formattedCarrySkip: true,
        taggedCarryFinding: true,
        cleanEmptyCarryStage2: true,
        blockModeSkip: false,
        passWithSkip: false,
        failedWithPlaceholderGap: false,
        failedWithApproval: false,
        contradictoryCarryStage2: false,
        unanchoredSkip: false,
    });
});

void test('interactive carry round retries invalid prose and forwards the explicit Stage 2 skip', async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const id = 'retry-carry';
        writeTask(tasksRoot, id);
        const events: string[] = [];
        const prompts: (ColdReviewRequest | AgentRunRequest)[] = [];
        const skipped = FAILED_ANCHORED_RETURN.replace('STAGE_2_FINDINGS: (none)', 'STAGE_2_FINDINGS: Stage 2 did not run');
        const deps = makeDeps({
            activeCwd, events,
            anchoredReturns: [
                FAILED_ANCHORED_RETURN.replace('STAGE_2_FINDINGS: (none)', 'STAGE_2_FINDINGS: Review incomplete: unable to inspect the diff.'),
                skipped,
            ],
            onLens: request => prompts.push(request),
            onClaude: (prompt, request) => {
                assert.equal(request.interactive, true);
                assert.equal(request.resumeId, null);
                assert.ok(prompt.includes(skipped));
                assert.doesNotMatch(prompt, /Review incomplete/);
                assert.match(prompt, /Never choose `approved` or `approved_with_nits` when the anchored lens returned without running Stage 2/);
                assert.ok(prompt.includes(COLD_CLAUDE_LENS_RETURN));
                assert.match(prompt, /Test Gaps Carried to QA/);
            },
        });
        deps.requireCodeReviewSection = () => ({ testFindings: 'carry' });
        await runCodeReviewPhase({ ...makeState([id]), provider: 'claude' }, true, 'old-round', deps);
        assert.deepEqual(events, ['verifyBranch', 'anchored', 'cold-claude', 'anchored', 'foreman']);
        assert.equal(fs.readFileSync(path.join(tasksRoot, id, 'review-anchored.md'), 'utf8'), skipped);
        assert.deepEqual(prompts[0], prompts[2]);
        assert.match(prompts[0].prompt ?? '', /Run Stage 2 this round even if Stage 1 fails/);
        assert.doesNotMatch(prompts[1].prompt ?? '', /Stage 2/);
        for (const request of prompts) {
            if ('interactive' in request) {
                assert.equal(request.interactive, false);
                assert.equal(request.resumeId, null);
                assert.equal(request.wrapForResume, false);
                assert.equal(request.headlessMode, 'lens');
            } else {
                assert.equal(request.role, 'cold_reviewer');
            }
        }
    });
});

for (const label of ['anchored', 'cold-Claude'] as const) {
    void test(`${label} invalid return twice leaves no round artifacts`, async () => {
        await withTempTasksAsync(async (tasksRoot, activeCwd) => {
            const id = 'bad-lens';
            writeTask(tasksRoot, id);
            const events: string[] = [];
            const invalid = label === 'anchored' ? ['', 'unstructured']
                : ['COLD_FINDINGS: Review incomplete: unable to inspect the diff.\nCOLD_OVERALL_SIGNAL: approve', 'unstructured'];
            const deps = makeDeps({
                activeCwd, events, anchoredReturns: label === 'anchored' ? invalid : undefined,
                coldClaudeReturns: label === 'cold-Claude' ? invalid : undefined,
            });
            await assert.rejects(runCodeReviewPhase(makeState([id]), false, null, deps),
                (error: unknown) => error instanceof AgentSessionError && error.kind === 'exit_code' &&
                    error.reason.includes(`${label} code-review lens`) && /invalid or empty response twice/.test(error.reason));
            assert.equal(events.filter(event => event === label.toLowerCase()).length, 2);
            assert.ok(!events.includes('foreman'));
            assertAbsentLensArtifacts(path.join(tasksRoot, id));
        });
    });
}

void test('all lenses settle and Codex usage limit takes precedence over an anchored failure', async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const id = 'parallel-failure';
        writeTask(tasksRoot, id);
        const events: string[] = [];
        const deps = makeDeps({
            activeCwd, events, onLens: request => {
                if (request.role === 'reviewer') throw new AgentSessionError({ agent: 'claude', kind: 'exit_code', reason: 'lost authorization' });
            },
        });
        const lookup = deps.agentBackendById;
        let finishCold!: () => void;
        const delayed = new Promise<void>(resolve => { finishCold = resolve; });
        deps.agentBackendById = id => {
            const backend = lookup(id);
            return { ...backend, coldReview: async request => {
                if (id === 'codex') {
                    events.push('codex limit');
                    return { success: false, findings: '', durationMs: 0, usageLimit: true, failureMessage: PLAN_LIMIT };
                }
                const review = await backend.coldReview(request);
                await delayed;
                events.push('cold-Claude settled');
                return review;
            } };
        };
        let settled = false;
        const run = runCodeReviewPhase(makeState([id]), false, null, deps).finally(() => { settled = true; });
        const rejection = assert.rejects(run, (error: unknown) => error instanceof AgentSessionError &&
            error.kind === 'usage_limit' && error.agent === 'codex' && error.reason.includes(PLAN_LIMIT));
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(settled, false, 'must wait for the cold-Claude process to finish even after the other failures');
        assertAbsentLensArtifacts(path.join(tasksRoot, id));
        finishCold();
        await rejection;
        assert.deepEqual(events, ['verifyBranch', 'anchored', 'cold-claude', 'codex limit', 'cold-Claude settled']);
        assertAbsentLensArtifacts(path.join(tasksRoot, id));
    });
});

const OVERSIZED_FINDING = 'uncut-lens-evidence '.repeat(32_000);
const LARGE_ANCHORED = ANCHORED_LENS_RETURN.replace('STAGE_2_FINDINGS: (none)', `STAGE_2_FINDINGS:\n- [correctness bug] ${OVERSIZED_FINDING}`);
const LARGE_COLD = COLD_CLAUDE_LENS_RETURN.replace('COLD_FINDINGS: (none)', `COLD_FINDINGS:\n- [correctness bug] ${OVERSIZED_FINDING}`);

void test('oversized lens returns are read by path and persisted exactly, including with real Claude argv', async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const id = 'oversized-returns';
        writeTask(tasksRoot, id);
        const dir = path.join(tasksRoot, id);
        const deps = makeDeps({
            activeCwd, events: [], anchoredReturns: [LARGE_ANCHORED], coldClaudeReturns: [LARGE_COLD],
            onClaude: prompt => {
                assert.match(prompt, /read each file below in full/);
                assert.match(prompt, /tasks\/oversized-returns\/review-anchored\.md/);
                assert.match(prompt, /tasks\/oversized-returns\/review-cold-claude\.md/);
                assert.match(prompt, /tasks\/oversized-returns\/review-cold-codex\.md/);
                assert.doesNotMatch(prompt, /uncut-lens-evidence|null deref/);
                assert.ok(Buffer.byteLength(claudePromptArg(prompt, { interactive: false, resumeId: null })) <= CODE_REVIEW_PROMPT_BYTE_BUDGET);
            },
        });
        deps.getScopedDiff = () => ({ diff: 'é'.repeat(25_000), truncated: false });
        await runCodeReviewPhase(makeState([id]), false, null, deps);
        assert.equal(fs.readFileSync(path.join(dir, 'review-anchored.md'), 'utf8'), LARGE_ANCHORED);
        assert.equal(fs.readFileSync(path.join(dir, 'review-cold-claude.md'), 'utf8'), LARGE_COLD);

        // Isolate CLI stdout from the test runner since the mock returns over 1 MB of findings.
        const log = path.join(activeCwd, 'foreman-arg');
        fs.writeFileSync(path.join(activeCwd, 'claude'), `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
const prompt = args[args.indexOf('-p') + 1];
let result = 'foreman finished';
if (prompt.startsWith('Read-only review lens:')) {
    const file = prompt.includes('COLD_OVERALL_SIGNAL') ? 'review-cold-claude.md' : 'review-anchored.md';
    result = fs.readFileSync(${JSON.stringify(dir)} + '/' + file, 'utf8');
} else {
    fs.writeFileSync(${JSON.stringify(log)}, prompt);
}
console.log(JSON.stringify({type:'result',result,session_id:'fixture'}));
`, { mode: 0o755 });
        const modulePath = (file: string) => JSON.stringify(path.join(process.cwd(), file));
        const script = `
            import { runCodeReviewPhase } from ${modulePath('src/orchestrator/phases/code-review.ts')};
            import { agentBackendFor, agentBackendById } from ${modulePath('src/orchestrator/agents/backend.ts')};
            const cwd = process.cwd();
            const diff = { diff: 'é'.repeat(25_000), truncated: false };
            const deps = {
                agentBackendFor, agentBackendById, getActiveCwd: () => cwd, verifyBranch() {},
                getBaseBranch: () => 'main', getAffectedFiles: () => ({ ok: true, files: [] }),
                verifyHandoffAgainstDiff: () => [], getMaxReviewLoops: () => 3, getEffectiveSize: () => 'M',
                resolveCommit: () => 'a'.repeat(40), getScopedDiff: () => diff, getScopedDiffInRange: () => diff,
                requireCodeReviewSection: () => ({}), writeRoundRecord() {},
            };
            await runCodeReviewPhase(${JSON.stringify({ ...makeState([id]), provider: 'claude' })}, false, null, deps);
        `;
        const run = spawnSync(process.execPath, [
            '--import', path.join(process.cwd(), 'tests/md-loader-register.mjs'),
            '--import', import.meta.resolve('tsx'), '--input-type=module', '-e', script,
        ], { cwd: activeCwd, env: { ...process.env, PATH: `${activeCwd}${path.delimiter}${process.env.PATH ?? ''}` },
            encoding: 'utf8', maxBuffer: 4_000_000 });
        assert.equal(run.status, 0, run.error?.message ?? run.stderr);
        const sent = fs.readFileSync(log, 'utf8');
        assert.match(sent, /^Unattended session:/);
        assert.ok(Buffer.byteLength(sent) <= CODE_REVIEW_PROMPT_BYTE_BUDGET);
        assert.match(sent, /review-anchored\.md/);
        assert.match(sent, /review-cold-claude\.md/);
        assert.doesNotMatch(sent, /uncut-lens-evidence/);
        assert.equal(fs.readFileSync(path.join(dir, 'review-anchored.md'), 'utf8'), LARGE_ANCHORED);
        assert.equal(fs.readFileSync(path.join(dir, 'review-cold-claude.md'), 'utf8'), LARGE_COLD);
    });
});

void test('oversized foreman by-path and lens argv park before the corresponding launch', async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const id = 'argv-budget';
        writeTask(tasksRoot, id);
        const events: string[] = [];
        const deps = makeDeps({ activeCwd, events });
        const state = { ...makeState([id]), provider: 'claude' as const };
        deps.getScopedDiff = () => ({ diff: 'é'.repeat(50_000), truncated: false });
        await assert.rejects(runCodeReviewPhase(state, false, null, deps), /anchored lens prompt is \d+ bytes.*prompt budget/);
        assert.deepEqual(events, ['verifyBranch']);
        assertAbsentLensArtifacts(path.join(tasksRoot, id));

        state.tasks[0].status.full_send = true;
        deps.getScopedDiff = () => ({ diff: 'diff', truncated: false });
        deps.getAffectedFiles = () => ({ ok: true, files: Array.from({ length: 2000 }, (_, i) => `src/${i}/${'é'.repeat(28)}.ts`) });
        await assert.rejects(runCodeReviewPhase(state, false, null, deps), /code_review foreman prompt is \d+ bytes.*prompt budget/);
        assert.deepEqual(events, ['verifyBranch', 'verifyBranch', 'anchored', 'cold-claude']);
    });
});

for (const delicate of [false, true]) {
    void test(`foreman bookkeeping stops without a fresh Claude session (delicate full-send=${delicate})`, () => {
        withTempDir('review-resume-miss-', dir => {
            const id = 'resume-miss';
            const fixture = prepareReviewEntryMainFixture(dir, id, true, false);
            const before = JSON.parse(fs.readFileSync(fixture.statusPath, 'utf8')) as StatusJson;
            Object.assign(before, { provider: 'claude', delicate, full_send: delicate });
            writeStatusToFile(fixture.statusPath, before);
            fs.writeFileSync(path.join(fixture.tasksRoot, id, 'review.md'), '# Code Review\n');
            const log = path.join(dir, 'argv.jsonl');
            const env = {
                ...process.env, CANON_PROVIDER: undefined, CANON_TASKS_DIR_OVERRIDE: fixture.tasksRoot,
                CANON_WORKTREES_ROOT: path.join(fixture.localDir, '.canon/worktrees'),
                PATH: fixture.fakeBins + path.delimiter + process.env.PATH,
                FAKE_AGENT_LOG: path.join(dir, 'agents.log'),
                FAKE_AGENT_ARGV_LOG: log,
                FAKE_LENS_LOG: path.join(dir, 'lenses.log'),
                FAKE_CLAUDE_SESSION_ID: 'unavailable-review-session',
                FAKE_CLAUDE_RESUME_MISSING: '1',
            };
            const run = runMainInline(id, delicate ? ['--force'] : [], env, fixture.localDir);
            const output = combinedOutput(run);
            assert.equal(run.status, 2, output);
            assert.match(output, /Phase 'code_review' did not reach 'done'.*stored reviewer session.*could not be resumed/);
            assert.match(output, /Re-running `canon run resume-miss` runs a fresh review round with all lenses/);
            assert.equal(output.includes('startup requires --force'), delicate);
            assert.deepEqual(readAgentInvocations(env.FAKE_LENS_LOG).sort(), ['anchored', 'cold']);
            const calls = fs.readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line) as { agent: string; argv: string[] });
            assert.deepEqual(calls.map(({ agent, argv }) => [agent, argv.includes('--resume')]), [['claude', false], ['claude', true]]);
            assert.doesNotMatch(calls[0].argv[1], /PIPELINE GUARDRAIL/);
            assert.match(calls[1].argv[1], /PIPELINE GUARDRAIL/);
            assert.equal(calls[1].argv.at(-1), 'unavailable-review-session');
            const after = JSON.parse(fs.readFileSync(fixture.statusPath, 'utf8')) as StatusJson;
            assert.ok(!['done', 'blocked'].includes(after.phases.code_review?.status ?? ''));
            for (const key of ['iterations', 'iterations_current_loop', 'iterations_total', 'changes_requested_total', 'preflight_rejections_current_loop', 'preflight_rejections_total', 'auto_block_count'] as const) {
                assert.equal(after.phases.code_review?.[key], before.phases.code_review?.[key], key);
            }
            assert.deepEqual(after.escalations, before.escalations);
            if (delicate) {
                assert.match(output, /A delicate task in this run has full-send on, so startup requires --force\. Canon still checks every Affected Files manifest, but --force lets implement continue past manifest problems and skips the change gate for each task with a manifest problem\. Fix any Affected Files problem first, or turn full-send off\./);
                const next = runMainInline(id, [], env, fixture.localDir);
                assert.equal(next.status, 1, combinedOutput(next));
                assert.match(combinedOutput(next), /requires --force/);
                assert.deepEqual(readAgentInvocations(env.FAKE_AGENT_LOG), ['claude', 'claude']);
            }
        });
    });
}

void test('foreman bookkeeping resume miss names the bundle phases at the stop', async () => {
    await withTempTasksAsync((tasksRoot, activeCwd) => {
        const ids = ['bundle-first', 'bundle-second'];
        for (const id of ids) {
            writeTask(tasksRoot, id);
            const status = readStatus(id);
            status.phases.code_review!.status = 'in_progress';
            status.sessions = { reviewer: 'stored-review-session' };
            status.session_backends = { reviewer: 'claude' };
            writeStatusToFile(path.join(tasksRoot, id, 'status.json'), status);
            assert.equal(deriveTopLevelStatus(status), 'code_review');
        }
        // A checked verdict is enough to recover the first member at routing time.
        fs.writeFileSync(path.join(tasksRoot, ids[0], 'review.md'), '# Review\n\n## Final Verdict\n\n- [x] **Approved**\n');
        setupInvocationLoggingCliTools(activeCwd);
        const env = {
            PATH: activeCwd + path.delimiter + process.env.PATH,
            FAKE_AGENT_LOG: path.join(activeCwd, 'agents.log'),
            FAKE_CLAUDE_RESUME_MISSING: '1',
        };
        const run = runCheckAndRouteInFixture(tasksRoot, activeCwd, ids, env);
        assert.equal(run.status, 2, run.output);
        assert.match(run.output, /could not be resumed/);
        assert.match(run.output, /different phases \(bundle-first: qa, bundle-second: code_review\)/);
        assert.match(run.output, /same-phase check until they are brought back to one phase/);
        assert.doesNotMatch(run.output, /runs a fresh review round/);
        assert.equal(deriveTopLevelStatus(readStatus(ids[0])), 'qa');
        assert.equal(deriveTopLevelStatus(readStatus(ids[1])), 'code_review');
        assert.deepEqual(readAgentInvocations(env.FAKE_AGENT_LOG), ['claude']);
        return Promise.resolve();
    });
});

for (const coldReviewers of [null, ['agy', 'codex'], ['agy', 'claude', 'codex']] as const) {
    for (const movement of ['unchanged', 'moved', 'moved back'] as const) {
        void test(`pinned Gemini reviewer round with ${coldReviewers?.join(', ') ?? 'preset lenses'} and HEAD ${movement}`, async () => {
            await withTempTasksAsync(async (tasksRoot, activeCwd) => {
                const ids = ['pinned-first', 'pinned-second'];
                for (const id of ids) writeTask(tasksRoot, id);
                const state: PipelineState = { ...makeState(ids), provider: 'agy-codex' };
                if (coldReviewers) state.roles = { ...roleConfigFor(state.provider), cold_reviewers: coldReviewers };
                const events: string[] = [];
                const pinned = 'a'.repeat(40);
                const moved = 'b'.repeat(40);
                let head = pinned;
                let prompt = '';
                const deps = makeDeps({ activeCwd, events, onClaude: text => { prompt = text; } });
                deps.resolveCommit = ref => ref === 'HEAD' ? head : ref;
                const reviewer = deps.agentBackendFor('reviewer', roleConfigFor(state.provider));
                deps.agentBackendFor = () => ({ ...reviewer, id: 'agy', displayName: 'Gemini' });
                const lookup = deps.agentBackendById;
                deps.agentBackendById = id => {
                    const cold = lookup(id);
                    if (id !== 'codex') return cold;
                    return { ...cold, coldReview: async request => {
                        if (movement !== 'unchanged') head = moved;
                        const result = await cold.coldReview(request);
                        if (movement === 'moved back') head = pinned;
                        return result;
                    } };
                };
                const review = runCodeReviewPhase(state, false, null, deps);
                if (movement === 'moved') {
                    await assert.rejects(review, new RegExp(`HEAD moved.*${pinned}.*${moved}`));
                    for (const id of ids) assertAbsentLensArtifacts(path.join(tasksRoot, id));
                    assert.ok(!events.includes('foreman'));
                } else {
                    await review;
                    for (const id of ids) {
                        const dir = path.join(tasksRoot, id);
                        assert.equal(findColdCodexArchiveForRound(dir, 1)?.reviewedSha, pinned);
                        assert.ok(fs.existsSync(path.join(dir, 'review-cold-codex-run-1.md')));
                        assert.equal(fs.existsSync(path.join(dir, 'review-cold-agy-run-1.md')), coldReviewers !== null);
                    }
                    assert.match(prompt, /Gemini synthesis foreman/);
                    assert.ok(events.includes('foreman'));
                    if (coldReviewers) {
                        assert.deepEqual(Array.from(prompt.matchAll(/^### Cold Lens Findings — (.+)$/gm), match => match[1]),
                            coldReviewers.map(id => `Cold-${id === 'agy' ? 'Gemini' : id === 'claude' ? 'Claude' : 'Codex'}`));
                    }
                }
            });
        });
    }
}

for (const behavior of ['empty', 'nonzero', 'usage limit', 'foreman limit'] as const) {
    void test(`Codex anchored-only review with ${behavior}`, async () => {
        await withTempTasksAsync(async (tasksRoot, activeCwd) => {
            const id = 'anchored-only';
            writeTask(tasksRoot, id);
            const dir = path.join(tasksRoot, id);
            for (const backend of ['claude', 'codex', 'agy']) fs.writeFileSync(path.join(dir, `review-cold-${backend}.md`), 'stale');
            fs.writeFileSync(path.join(dir, 'review-cold-agy-run-1.md'), 'prior round');
            const state: PipelineState = { ...makeState([id]), provider: 'codex', roles: { ...roleConfigFor('codex'), cold_reviewers: [] } };
            const deps = makeDeps({ activeCwd, events: [] });
            let calls = 0;
            let foremanCalls = 0;
            deps.agentBackendById = id => { throw new Error(`Unexpected cold lens ${id}`); };
            deps.agentBackendFor = () => ({
                id: 'codex', displayName: 'Codex',
                resolveConfig: () => ({ model: 'model', effort: 'high' }),
                coldReview: () => Promise.reject(new Error('Anchored review must use run')),
                run: request => {
                    const baseline = { backend: 'codex' as const, exitCode: 0, capturedStdout: '', sessionId: 'anchored-id', text: ANCHORED_LENS_RETURN };
                    if (request.headlessMode !== 'lens') {
                        ++foremanCalls;
                        assert.match(request.prompt, /Codex synthesis foreman/);
                        assert.doesNotMatch(request.prompt, /Cold Lens Findings|Dismissed Cold Findings/);
                        if (behavior === 'foreman limit') return Promise.resolve({ ...baseline, exitCode: 1, usageLimit: true, failureMessage: PLAN_LIMIT });
                        return Promise.resolve({ ...baseline, sessionId: 'foreman-id' });
                    }
                    ++calls;
                    assert.equal(request.interactive, false);
                    assert.equal(request.resumeId, null);
                    assert.equal(request.wrapForResume, false);
                    assert.equal(request.metricAgent, 'codex:code-review-anchored');
                    if (behavior === 'nonzero') return Promise.resolve({ ...baseline, exitCode: 7, failureMessage: 'review backend unavailable' });
                    if (behavior === 'usage limit') return Promise.resolve({ ...baseline, exitCode: 1, usageLimit: true, failureMessage: PLAN_LIMIT });
                    return Promise.resolve(calls === 1 && behavior === 'empty' ? { ...baseline, text: '' } : baseline);
                },
            });
            const result = runCodeReviewPhase(state, false, 'old-id', deps);
            if (behavior !== 'empty') {
                await assert.rejects(result, (error: unknown) => {
                    assert.ok(error instanceof AgentSessionError);
                    assert.equal(error.agent, 'codex');
                    assert.equal(error.kind, behavior === 'nonzero' ? 'exit_code' : 'usage_limit');
                    assert.match(error.reason, behavior === 'nonzero' ? /status 7.*review backend unavailable/ : /usage limit/i);
                    if (behavior !== 'foreman limit') assert.equal(error.sessionId, null);
                    return true;
                });
                assert.equal(calls, 1);
                assert.equal(foremanCalls, behavior === 'foreman limit' ? 1 : 0);
            } else {
                assert.equal((await result)?.sessionId, 'foreman-id');
                assert.equal(calls, 2);
                assert.equal(foremanCalls, 1);
                assert.equal(readStatus(id).sessions?.reviewer, undefined);
                assert.equal(fs.readFileSync(path.join(dir, 'review-anchored.md'), 'utf8'), ANCHORED_LENS_RETURN);
                assert.deepEqual(fs.readdirSync(dir).filter(name => /^review-(?:cold|round)/.test(name)).sort(),
                    ['review-cold-agy-run-1.md', 'review-round-1.md']);
            }
        });
    });
}

void test('the oversized cold-Claude prompt is attributed to Claude under a Codex reviewer', async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const id = 'claude-prompt-budget';
        writeTask(tasksRoot, id);
        const deps = makeDeps({ activeCwd, events: [] });
        const reviewer = deps.agentBackendFor('reviewer', roleConfigFor('codex'));
        deps.agentBackendFor = () => ({ ...reviewer, id: 'codex', displayName: 'Codex' });
        deps.getScopedDiffInRange = () => ({ diff: 'é'.repeat(50_000), truncated: false });
        const state = { ...makeState([id]), provider: 'codex' as const, roles: { ...roleConfigFor('codex'), cold_reviewers: ['claude'] as const } };
        await assert.rejects(runCodeReviewPhase(state, false, null, deps), (error: unknown) => {
            assert.ok(error instanceof AgentSessionError);
            assert.equal(error.agent, 'claude');
            assert.match(error.reason, /cold-Claude lens prompt is \d+ bytes/);
            return true;
        });
        assertAbsentLensArtifacts(path.join(tasksRoot, id));
    });
});

for (const scenario of ['codex resume miss', 'agy stderr', 'agy silent', 'retry crash', 'agy retry crash', 'retry quota', 'blocked on retry', 'done then crash', 'no session'] as const) {
    void test(`real foreman adapter handles ${scenario}`, () => {
        withTempDir('foreman-exit-', root => {
            const id = 'foreman-exit';
            const fixture = prepareReviewEntryMainFixture(root, id, true, false);
            const agy = scenario.startsWith('agy');
            const backend = agy ? 'agy' : 'codex';
            const crashesOnRetry = scenario.endsWith('retry crash');
            const failsOnRetry = crashesOnRetry || scenario === 'retry quota' || scenario === 'blocked on retry';
            const reviewPath = path.join(fixture.tasksRoot, id, 'review.md');
            const prior = '# Code Review\n\n## Stage 1\n\nFilled\n\n## Verdict\n\n- [x] **Changes requested**\n';
            const status = JSON.parse(fs.readFileSync(fixture.statusPath, 'utf8')) as StatusJson;
            status.provider = agy || crashesOnRetry ? 'agy-codex' : 'codex';
            Object.assign(status.phases.code_review!, {
                iterations: 1, iterations_current_loop: 1, iterations_total: 4, changes_requested_total: 3,
            });
            status.sessions = { reviewer: 'missing-thread' };
            status.session_backends = { reviewer: backend };
            writeStatusToFile(fixture.statusPath, status);
            fs.writeFileSync(reviewPath, failsOnRetry || scenario === 'no session' ? '# Code Review\n' : prior);
            fs.mkdirSync(path.join(fixture.localDir, '.canon'), { recursive: true });
            fs.writeFileSync(path.join(fixture.localDir, '.canon/config.json'), JSON.stringify({ roles: { reviewer: backend, cold_reviewers: [] } }));

            // Keep only the fake agents and system utilities on PATH for the run.
            fs.unlinkSync(path.join(fixture.fakeBins, 'claude'));
            const argvLog = path.join(root, 'foreman.jsonl');
            fs.writeFileSync(path.join(fixture.fakeBins, backend), `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('fake-agent 1.0'); process.exit(0); }
const prompt = args.find(arg => /^(?:Read-only review lens:|Headless session:)/.test(arg)) ?? '';
const lens = prompt.startsWith('Read-only review lens:');
const retry = prompt.includes('PIPELINE GUARDRAIL');
const qa = prompt.includes('You are writing QA summaries');
const resume = args.includes('resume') || args.includes('--conversation');
fs.appendFileSync(${JSON.stringify(argvLog)}, JSON.stringify({lens,retry,resume,qa,prompt})+'\\n');
function output(text, sessionId) {
  if (${agy}) {
    if (sessionId) console.log(JSON.stringify({event:'init',conversation_id:sessionId}));
    console.log(JSON.stringify({event:'result',result:{status:'SUCCESS',response:text}}));
  } else {
    if (sessionId) console.log(JSON.stringify({type:'thread.started',thread_id:sessionId}));
    console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text}}));
    console.log(JSON.stringify({type:'turn.completed'}));
  }
}
const scenario = ${JSON.stringify(scenario)};
const statusPath = ${JSON.stringify(fixture.statusPath)};
const reviewPath = ${JSON.stringify(reviewPath)};
if (lens) {
  output(${JSON.stringify(ANCHORED_LENS_RETURN)}, 'one-off-lens');
} else if (qa) {
  const task = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
  task.phases.qa.status = 'done';
  task.status = 'human_review';
  fs.writeFileSync(require('node:path').join(require('node:path').dirname(statusPath), 'done.md'), '# Done\\n\\n## Follow-ups\\n\\nNone.\\n');
  fs.writeFileSync(statusPath, JSON.stringify(task));
  output('completed QA', 'qa-thread');
} else if (process.env.FOREMAN_RECOVER === '1' || scenario === 'done then crash') {
  const task = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
  task.phases.code_review.status = 'done';
  task.phases.code_review.verdict = 'approved';
  task.status = 'qa';
  fs.writeFileSync(reviewPath, '# Code Review\\n\\n## Stage 1\\n\\nFilled\\n\\n## Verdict\\n\\n- [x] **Approved**\\n');
  fs.writeFileSync(statusPath, JSON.stringify(task));
  if (scenario === 'done then crash') process.exitCode = 7;
  else output('completed', 'fresh-thread');
} else if (${failsOnRetry} && !retry) {
  output('will need recovery', 'retry-thread');
} else if (scenario === 'blocked on retry') {
  const task = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
  task.phases.code_review.status = 'blocked';
  fs.writeFileSync(statusPath, JSON.stringify(task));
  fs.writeFileSync(reviewPath, ${JSON.stringify(prior)});
  process.exitCode = 7;
} else if (scenario === 'retry quota') {
  for (const event of ${JSON.stringify(codexLimitEvents())}) console.log(JSON.stringify(event));
  fs.writeFileSync(reviewPath, ${JSON.stringify(prior)});
  process.exitCode = 1;
} else if (scenario !== 'no session') {
  if (scenario === 'agy stderr') console.error('interactive agy sign-in required');
  if (scenario === 'agy retry crash') console.error('agy bookkeeping failed');
  if (!${agy}) console.log(JSON.stringify({type:'error',message:retry ? 'bookkeeping failed' : 'thread no longer exists'}));
  if (retry) fs.writeFileSync(reviewPath, ${JSON.stringify(prior)});
  process.exitCode = 7;
}
`, { mode: 0o755 });
            if (scenario === 'no session') {
                delete status.sessions;
                delete status.session_backends;
                writeStatusToFile(fixture.statusPath, status);
            }
            const env = {
                ...process.env,
                PATH: `${fixture.fakeBins}:/usr/bin:/bin`,
                CANON_TASKS_DIR_OVERRIDE: fixture.tasksRoot,
                CANON_WORKTREES_ROOT: path.join(fixture.localDir, '.canon/worktrees'),
            };
            const run = (recover = false) => runMainInline(id, recover ? [] : ['--step'], { ...env, FOREMAN_RECOVER: recover ? '1' : undefined }, fixture.localDir);
            const calls = () => fs.readFileSync(argvLog, 'utf8').trim().split('\n').map(line => JSON.parse(line) as {
                lens: boolean; retry: boolean; resume: boolean; qa: boolean; prompt: string;
            });
            const first = run();
            const log = combinedOutput(first);
            const after = JSON.parse(fs.readFileSync(fixture.statusPath, 'utf8')) as StatusJson;
            if (scenario === 'done then crash') {
                assert.equal(first.status, 0, log);
                assert.equal(after.phases.code_review?.status, 'done');
                assert.match(log, /completed despite Codex exit status 7/);
                return;
            }
            assert.equal(first.status, 2, log);
            for (const key of ['iterations', 'iterations_current_loop', 'iterations_total', 'changes_requested_total'] as const) {
                assert.equal(after.phases.code_review?.[key], status.phases.code_review?.[key], key);
            }
            if (scenario === 'no session') {
                assert.equal(after.phases.code_review?.status, 'in_progress');
                assert.match(log, /no codex session ID stored/);
                assert.equal(calls().length, 2);
                assert.deepEqual(after.escalations, status.escalations);
                return;
            }
            assert.equal(after.phases.code_review?.status, 'blocked');
            if (scenario === 'blocked on retry') {
                assert.deepEqual(calls().map(call => call.retry), [false, false, true]);
                assert.match(log, /canon task reset-code-review foreman-exit/);
                assert.doesNotMatch(log, /Retry produced artifact|no verdict was recorded this round/);
                assert.equal(after.sessions?.reviewer, 'retry-thread');
                assert.equal(after.session_backends?.reviewer, 'codex');
                return;
            }
            if (scenario === 'retry quota') {
                assert.match(log, /CODEX USAGE LIMIT — code_review parked as blocked/);
                assert.ok(log.includes(PLAN_LIMIT), log);
                assert.equal(after.escalations?.at(-1)?.usage_limit, true);
                assert.deepEqual(calls().map(call => call.retry), [false, false, true]);
                assert.doesNotMatch(log, /Retry produced artifact/);
                return;
            }
            assert.equal(after.sessions?.reviewer, undefined);
            assert.equal(after.session_backends?.reviewer, undefined);
            assert.equal(after.escalations?.at(-1)?.phase, 'code_review');
            const diagnostic = scenario === 'agy stderr' ? /interactive agy sign-in required/
                : scenario === 'agy silent' ? /agy exited with status 7/
                    : crashesOnRetry ? /bookkeeping failed/ : /thread no longer exists/;
            assert.match(after.escalations?.at(-1)?.reason ?? '', diagnostic);
            assert.match(log, diagnostic);
            assert.deepEqual(calls().map(call => [call.lens, call.retry]), crashesOnRetry
                ? [[true, false], [false, false], [false, true]] : [[true, false], [false, false]]);
            if (crashesOnRetry) {
                assert.equal(calls()[1].resume, true);
                assert.match(calls().at(-1)?.prompt ?? '', /the orchestrator owns commits/);
            }
            else assert.doesNotMatch(log, /Attempting one-shot retry/);
            if (scenario === 'codex resume miss') {
                assert.equal(calls().at(-1)?.resume, true);
                const second = run(true);
                assert.equal(second.status, 0, combinedOutput(second));
                const fresh = calls().filter(call => !call.lens && !call.retry && !call.qa).at(-1);
                assert.equal(fresh?.resume, false);
                assert.match(fresh?.prompt ?? '', /Codex synthesis foreman.*\n[\s\S]*This is Round 2/);
                assert.equal(calls().at(-1)?.qa, true);
                const recovered = JSON.parse(fs.readFileSync(fixture.statusPath, 'utf8')) as StatusJson;
                assert.equal(recovered.phases.code_review?.status, 'done');
                assert.equal(recovered.sessions?.reviewer, 'fresh-thread');
                assert.equal(recovered.phases.qa?.status, 'done');
                assert.equal(recovered.phases.qa?.agent, 'codex');
                assert.match(combinedOutput(second), /human review/i);
            }
        });
    });
}

for (const backend of ['codex', 'agy'] as const) {
    void test(`reviewer block wins over a trailing ${backend} failure`, async () => {
        await withTempTasksAsync((tasksRoot, activeCwd) => {
            const ids = ['reviewer-stopped', 'reviewer-peer'];
            for (const id of ids) {
                writeTask(tasksRoot, id);
                const status = readStatus(id);
                status.phases.code_review!.status = id === ids[0] ? 'blocked' : 'in_progress';
                status.sessions = { reviewer: 'keep-for-reset' };
                status.session_backends = { reviewer: backend };
                writeStatusToFile(path.join(tasksRoot, id, 'status.json'), status);
                writeFilledReview(tasksRoot, id, 'Approved');
            }
            const result = runCheckAndRouteInFixture(tasksRoot, activeCwd, ids, {}, { backend, status: 7, message: 'trailing failure' });
            assert.equal(result.status, 2, result.output);
            assert.match(result.output, /The reviewer|the reviewer could not reach a verdict/);
            assert.doesNotMatch(result.output, /trailing failure|Auto-advanced|Attempting one-shot retry/);
            for (const id of ids) {
                const status = readStatus(id);
                assert.equal(status.phases.code_review?.status, 'blocked');
                assert.equal(status.sessions?.reviewer, 'keep-for-reset');
                assert.equal(status.session_backends?.reviewer, backend);
                assert.match(status.escalations?.at(-1)?.reason ?? '', new RegExp(`canon task reset-code-review ${id}`));
            }
            return Promise.resolve();
        });
    });
}

void test('a missing merge base names the pinned round when Gemini is only the reviewer', async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const id = 'missing-pinned-merge-base';
        writeTask(tasksRoot, id);
        const events: string[] = [];
        const deps = makeDeps({ activeCwd, events });
        deps.agentBackendFor = () => agentBackendById('agy');
        deps.resolveMergeBase = () => null;
        await assert.rejects(runCodeReviewPhase({ ...makeState([id]), provider: 'agy-codex' }, false, null, deps),
            (error: unknown) => {
                assert.ok(error instanceof AgentSessionError);
                assert.match(error.reason, /pinned code-review round.*merge base.*main/);
                assert.doesNotMatch(error.reason, /cold-Gemini/);
                return true;
            });
        assert.deepEqual(events, ['verifyBranch']);
        assertAbsentLensArtifacts(path.join(tasksRoot, id));
    });
});

for (const stop of ['crashed foreman', 'moved pinned HEAD'] as const) {
    void test(`${stop} recovery explains the delicate full-send prerequisite`, async () => {
        await withTempTasksAsync((tasksRoot, activeCwd) => {
            const id = 'force-on-rerun';
            writeTask(tasksRoot, id);
            const status = readStatus(id);
            status.delicate = true;
            status.full_send = true;
            writeStatusToFile(path.join(tasksRoot, id, 'status.json'), status);

            let result: { status: number | null; output: string };
            if (stop === 'crashed foreman') {
                result = runCheckAndRouteInFixture(tasksRoot, activeCwd, id, {}, { backend: 'codex', status: 7, message: 'foreman failed' });
            } else {
                const main = JSON.stringify(path.join(process.cwd(), 'src/orchestrator/main.ts'));
                const errors = JSON.stringify(path.join(process.cwd(), 'src/orchestrator/agents/errors.ts'));
                const script = `
                    import { withAgentSessionPark } from ${main};
                    import { AgentSessionError } from ${errors};
                    await withAgentSessionPark('code_review', ['${id}'], async () => {
                        throw new AgentSessionError({
                            agent: 'agy', kind: 'exit_code', reason: 'HEAD moved during the pinned code-review round.',
                            recovery: "Check the checkout's HEAD, then re-run \`canon run ${id}\`.",
                        });
                    });
                `;
                const command = spawnSync(process.execPath, [
                    '--import', path.join(process.cwd(), 'tests/md-loader-register.mjs'),
                    '--import', import.meta.resolve('tsx'), '--input-type=module', '-e', script,
                ], { cwd: activeCwd, env: { ...process.env, CANON_TASKS_DIR_OVERRIDE: tasksRoot }, encoding: 'utf8' });
                result = { status: command.status, output: String(command.stdout) + String(command.stderr) };
                assert.match(result.output, /Check the checkout's HEAD/);
            }

            assert.equal(result.status, 2, result.output);
            for (const message of [result.output, readStatus(id).escalations?.at(-1)?.reason ?? '']) {
                assert.match(message, /canon run force-on-rerun.*startup requires --force/);
                assert.match(message, /Fix any Affected Files problem first, or turn full-send off/);
            }
            return Promise.resolve();
        });
    });
}

void test('external cold lenses receive backend-specific metric tags', async () => {
    await withTempTasksAsync(async (tasksRoot, activeCwd) => {
        const id = 'cold-metrics';
        writeTask(tasksRoot, id);
        const deps = makeDeps({ activeCwd, events: [] });
        const lookup = deps.agentBackendById;
        const labels = new Map<string, string | undefined>();
        deps.agentBackendById = backendId => {
            const backend = lookup(backendId);
            return { ...backend, coldReview: request => {
                labels.set(backendId, request.metricAgent);
                return backend.coldReview(request);
            } };
        };
        const state = { ...makeState([id]), provider: 'agy-codex' as const,
            roles: { ...roleConfigFor('agy-codex'), cold_reviewers: ['agy', 'codex'] as const } };
        await runCodeReviewPhase(state, false, null, deps);
        assert.equal(labels.get('agy'), 'agy:code-review-cold');
        assert.equal(labels.get('codex'), 'codex:code-review-cold');
    });
});
