import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import test from 'node:test';
import { currentLoopReviewRounds, isRerouteAdmitted } from '../src/orchestrator/state.js';
import type { StatusJson } from '../src/orchestrator/types.js';
import { archivePriorReview, findNewestReviewArchive } from '../src/orchestrator/review-archive.js';
import { buildAffectedFilesAllowlist, checkPhaseGate, checkRerouteEvidence, sliceRerouteRoundSection, verifyBaseDriftFromData, verifyHandoffAgainstDiffFromData } from '../src/orchestrator/validation.js';

const WORKTREE_ROOT = process.cwd();
const TSX_LOADER = path.join(WORKTREE_ROOT, 'node_modules', 'tsx', 'dist', 'loader.mjs');
const MAIN_URL = pathToFileURL(path.join(WORKTREE_ROOT, 'src', 'orchestrator', 'main.ts')).href;
const PROMPTS_URL = pathToFileURL(path.join(WORKTREE_ROOT, 'src', 'orchestrator', 'prompts', 'index.ts')).href;
const MD_LOADER = path.join(WORKTREE_ROOT, 'tests', 'md-loader-register.mjs');

function withTempDir<T>(prefix: string, fn: (dir: string) => T): T {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    try {
        return fn(dir);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

function writeTaskStatus(tasksRoot: string, taskId: string, status: Record<string, unknown>): void {
    const taskDir = path.join(tasksRoot, taskId);
    fs.mkdirSync(taskDir, { recursive: true });
    fs.writeFileSync(path.join(taskDir, 'status.json'), `${JSON.stringify(status, null, 2)}\n`, 'utf8');
}

function initGitRepo(dir: string): void {
    execFileSync('git', ['init', '-q', '--initial-branch=main'], { cwd: dir });
}

function worktreeTasksRoot(worktreesRoot: string, taskId: string): string {
    return path.join(worktreesRoot, taskId, 'tasks');
}

type RerouteStatusOptions = {
    taskSize?: 'XS' | 'S' | 'M' | 'L' | 'XL';
    delicate?: boolean;
    worktree?: boolean;
    humanSpecGate?: boolean;
    sessions?: Record<string, string>;
    spec?: Record<string, unknown>;
    specReview?: Record<string, unknown>;
    plan?: Record<string, unknown>;
    implement?: Record<string, unknown>;
    codeReview?: Record<string, unknown>;
    qa?: Record<string, unknown>;
    humanReview?: Record<string, unknown>;
};

function makeRerouteStatus(
    taskId: string,
    branch: string,
    rerouteCount = 0,
    options: RerouteStatusOptions = {},
): Record<string, unknown> {
    return {
        id: taskId,
        title: taskId,
        status: 'human_review',
        branch,
        base_branch: 'main',
        task_size: options.taskSize ?? 'M',
        delicate: options.delicate ?? false,
        human_spec_gate: options.humanSpecGate ?? false,
        full_send: false,
        worktree: options.worktree ?? true,
        phases: {
            spec: { status: 'done', agent: 'claude', ...options.spec },
            spec_review: {
                status: 'done',
                agent: 'codex',
                verdict: 'approved',
                iterations: 2,
                iterations_current_loop: 2,
                iterations_total: 5,
                changes_requested_total: 2,
                auto_block_count: 1,
                ...options.specReview,
            },
            plan: { status: 'done', agent: 'claude', ...options.plan },
            implement: { status: 'done', agent: 'codex', reroute_count: rerouteCount, ...options.implement },
            code_review: { status: 'done', agent: 'claude', verdict: 'approved', ...options.codeReview },
            qa: { status: 'done', agent: 'claude', ...options.qa },
            human_review: { status: 'pending', agent: 'human', ...options.humanReview },
        },
        sessions: options.sessions,
    };
}

// Smallest spec scope a reroute accepts. writeSpec adds it unless the test writes its own table.
const SPEC_MANIFEST = '# Spec\n\n## Design\n\n### Affected Files\n\n| File | Change |\n|---|---|\n| `a.ts` | x |\n';

function writeSpec(root: string, taskId: string, content: string): void {
    const specPath = path.join(root, 'tasks', taskId, 'spec.md');
    fs.mkdirSync(path.dirname(specPath), { recursive: true });
    fs.writeFileSync(specPath, content.includes('### Affected Files') ? content : `${SPEC_MANIFEST}\n${content}`, 'utf8');
}

function writeReview(root: string, taskId: string, content: string): void {
    const reviewPath = path.join(root, 'tasks', taskId, 'review.md');
    fs.mkdirSync(path.dirname(reviewPath), { recursive: true });
    let existing = '';
    try {
        existing = fs.readFileSync(reviewPath, 'utf8');
    } catch {
        // An absent artifact is a fresh round-1 write.
    }
    const next = existing ? `${existing.replace(/\s*$/, '')}\n\n${content}` : content;
    fs.writeFileSync(reviewPath, next, 'utf8');
}

function runReroute(
    cwd: string,
    taskIds: readonly string[],
    force: boolean,
    failRenameForTaskId?: string,
): { status: number | null; stdout: string; stderr: string } {
    const telemetryDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reroute-preflight-metrics-'));
    const telemetryFile = path.join(telemetryDir, 'pipeline-invocations.md');
    const env: NodeJS.ProcessEnv = {
        ...process.env,
        CANON_WORKTREES_ROOT: path.join(cwd, 'worktrees'),
        CANON_METRICS_FILE_OVERRIDE: telemetryFile,
    };
    delete env.CANON_TASKS_DIR_OVERRIDE;
    const result = spawnSync(process.execPath, [
        '--import',
        MD_LOADER,
        '--import',
        TSX_LOADER,
        '-e',
        [
            failRenameForTaskId
                ? `import fs from 'node:fs';\nconst originalRenameSync = fs.renameSync;\nfs.renameSync = (from, to) => { if (String(from).includes(${JSON.stringify(failRenameForTaskId)})) throw new Error(${JSON.stringify(`EACCES: injected rename failure for ${failRenameForTaskId}`)}); return originalRenameSync(from, to); };`
                : '',
            `import { rerouteFromHumanReview, setCliArgsForTest } from ${JSON.stringify(MAIN_URL)};`,
            `setCliArgsForTest({ force: ${force ? 'true' : 'false'} });`,
            `rerouteFromHumanReview(${JSON.stringify([...taskIds])});`,
        ].join('\n'),
    ], {
        cwd,
        encoding: 'utf8',
        env,
    });
    fs.rmSync(telemetryDir, { recursive: true, force: true });
    return {
        status: result.status,
        stdout: result.stdout ?? '',
        stderr: result.stderr ?? '',
    };
}

function renderReroutePrompts(
    cwd: string,
    taskIds: readonly string[],
): { specReview: string; implement: string } {
    const env: NodeJS.ProcessEnv = {
        ...process.env,
        CANON_WORKTREES_ROOT: path.join(cwd, 'worktrees'),
    };
    delete env.CANON_TASKS_DIR_OVERRIDE;
    const result = spawnSync(process.execPath, [
        '--import',
        MD_LOADER,
        '--import',
        TSX_LOADER,
        '-e',
        [
            `import { buildPipelineState } from ${JSON.stringify(MAIN_URL)};`,
            `import { promptImplementReroute, promptSpecReview } from ${JSON.stringify(PROMPTS_URL)};`,
            `const state = buildPipelineState(${JSON.stringify([...taskIds])});`,
            `console.log('__PROMPTS__' + JSON.stringify({ specReview: promptSpecReview(state), implement: promptImplementReroute(state, false, [], 'main') }));`,
        ].join('\n'),
    ], {
        cwd,
        encoding: 'utf8',
        env,
    });
    assert.equal(result.status, 0, result.stderr);
    const marker = (result.stdout ?? '').split('\n').find(line => line.startsWith('__PROMPTS__'));
    assert.ok(marker, `missing prompt marker in stdout:\n${result.stdout ?? ''}`);
    return JSON.parse(marker.slice('__PROMPTS__'.length)) as { specReview: string; implement: string };
}

function readStatus(tasksRoot: string, taskId: string): Record<string, unknown> {
    return JSON.parse(fs.readFileSync(path.join(tasksRoot, taskId, 'status.json'), 'utf8')) as Record<string, unknown>;
}

function derivePhase(status: Record<string, unknown>): string {
    const phases = status.phases as Record<string, { status?: string }>;
    for (const phaseName of ['spec', 'spec_review', 'plan', 'implement', 'code_review', 'qa', 'human_review']) {
        if ((phases[phaseName]?.status ?? 'pending') !== 'done') return phaseName;
    }
    return 'complete';
}

function runCheckAndRoute(
    cwd: string,
    phase: 'spec_review' | 'code_review',
    taskIds: readonly string[],
): { status: number | null; stdout: string; stderr: string } {
    const env: NodeJS.ProcessEnv = {
        ...process.env,
        CANON_WORKTREES_ROOT: path.join(cwd, 'worktrees'),
    };
    delete env.CANON_TASKS_DIR_OVERRIDE;
    const result = spawnSync(process.execPath, [
        '--import',
        MD_LOADER,
        '--import',
        TSX_LOADER,
        '-e',
        [
            `import { checkAndRoute } from ${JSON.stringify(MAIN_URL)};`,
            `await checkAndRoute(${JSON.stringify(phase)}, ${JSON.stringify([...taskIds])});`,
        ].join('\n'),
    ], {
        cwd,
        encoding: 'utf8',
        env,
    });
    return {
        status: result.status,
        stdout: result.stdout ?? '',
        stderr: result.stderr ?? '',
    };
}

function makeCodeReviewBlockedStatus(
    taskId: string,
    branch: string,
    verdict: string,
    overrides: RerouteStatusOptions = {},
): Record<string, unknown> {
    return makeRerouteStatus(taskId, branch, 0, {
        taskSize: 'M',
        ...overrides,
        codeReview: {
            status: 'blocked',
            verdict,
            iterations: 3,
            iterations_current_loop: 3,
            iterations_total: 7,
            preflight_rejections_current_loop: 2,
            ...overrides.codeReview,
        },
        qa: { status: 'pending' },
        humanReview: { status: 'pending' },
    });
}

function writeFakeAgentBins(binDir: string): void {
    fs.mkdirSync(binDir, { recursive: true });
    const codexPath = path.join(binDir, 'codex');
    fs.writeFileSync(codexPath, [
        '#!/usr/bin/env node',
        'const fs = require("fs");',
        'const path = require("path");',
        'const capture = process.env.FAKE_AGENT_CAPTURE;',
        'if (capture) fs.appendFileSync(capture, JSON.stringify({ name: "codex", cwd: process.cwd(), args: process.argv.slice(2) }) + "\\n");',
        'const taskId = process.env.FAKE_CODEX_COMPLETE_SPEC_REVIEW_TASK;',
        'if (taskId) {',
        '  const taskDir = path.join(process.cwd(), "tasks", taskId);',
        '  fs.mkdirSync(taskDir, { recursive: true });',
        '  fs.writeFileSync(path.join(taskDir, "spec-review.md"), "# Spec Review\\n\\n## Verdict\\n\\n- [x] **Approved** — fixture\\n", "utf8");',
        '  const statusPath = path.join(taskDir, "status.json");',
        '  const status = JSON.parse(fs.readFileSync(statusPath, "utf8"));',
        '  status.phases.spec_review.status = "done";',
        '  status.phases.spec_review.verdict = "approved";',
        '  const order = ["spec", "spec_review", "plan", "implement", "code_review", "qa", "human_review"];',
        '  status.status = order.find(phase => (status.phases[phase]?.status ?? "pending") !== "done") ?? "complete";',
        '  fs.writeFileSync(statusPath, `${JSON.stringify(status, null, 2)}\\n`, "utf8");',
        '}',
        'console.log(JSON.stringify({ type: "thread.started", thread_id: "fake-codex-session" }));',
        'console.log(JSON.stringify({ type: "turn.completed", usage: { input_tokens: 1, output_tokens: 1 } }));',
        '',
    ].join('\n'), 'utf8');
    fs.chmodSync(codexPath, 0o755);

    const claudePath = path.join(binDir, 'claude');
    fs.writeFileSync(claudePath, [
        '#!/usr/bin/env node',
        'const fs = require("fs");',
        'const capture = process.env.FAKE_AGENT_CAPTURE;',
        'if (capture) fs.appendFileSync(capture, JSON.stringify({ name: "claude", cwd: process.cwd(), args: process.argv.slice(2) }) + "\\n");',
        'console.log(JSON.stringify({ type: "result", session_id: "fake-claude-session", usage: {} }));',
        '',
    ].join('\n'), 'utf8');
    fs.chmodSync(claudePath, 0o755);
}

function runMain(
    cwd: string,
    args: readonly string[],
    extraEnv: NodeJS.ProcessEnv,
): { status: number | null; stdout: string; stderr: string } {
    const env: NodeJS.ProcessEnv = {
        ...process.env,
        CANON_WORKTREES_ROOT: path.join(cwd, 'worktrees'),
        CANON_METRICS_FILE_OVERRIDE: path.join(cwd, 'metrics.md'),
        ...extraEnv,
    };
    delete env.CANON_TASKS_DIR_OVERRIDE;
    const result = spawnSync(process.execPath, [
        '--import',
        MD_LOADER,
        '--import',
        TSX_LOADER,
        '-e',
        [
            `import { main } from ${JSON.stringify(MAIN_URL)};`,
            `process.argv = ['node', 'run-task', ...${JSON.stringify([...args])}];`,
            'await main();',
        ].join('\n'),
    ], {
        cwd,
        encoding: 'utf8',
        env,
    });
    return {
        status: result.status,
        stdout: result.stdout ?? '',
        stderr: result.stderr ?? '',
    };
}

function probeActiveCwd(cwd: string, taskId: string): string {
    const env: NodeJS.ProcessEnv = {
        ...process.env,
        CANON_WORKTREES_ROOT: path.join(cwd, 'worktrees'),
    };
    delete env.CANON_TASKS_DIR_OVERRIDE;
    const result = spawnSync(process.execPath, [
        '--import',
        MD_LOADER,
        '--import',
        TSX_LOADER,
        '-e',
        [
            `import { getActiveCwd } from ${JSON.stringify(pathToFileURL(path.join(WORKTREE_ROOT, 'src', 'orchestrator', 'worktree.ts')).href)};`,
            `console.log(getActiveCwd([${JSON.stringify(taskId)}]));`,
        ].join('\n'),
    ], {
        cwd,
        encoding: 'utf8',
        env,
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
}

function readCapture(capturePath: string): Array<{ name: string; cwd: string; args: string[] }> {
    if (!fs.existsSync(capturePath)) return [];
    return fs.readFileSync(capturePath, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map(line => JSON.parse(line) as { name: string; cwd: string; args: string[] });
}

function replaceCodexPrompt(args: readonly string[]): string[] {
    const modelFlagIndex = args.lastIndexOf('-m');
    assert.ok(modelFlagIndex > 0, `missing model flag in Codex argv: ${JSON.stringify(args)}`);
    return args.map((arg, index) => index === modelFlagIndex - 1 ? '<prompt>' : arg);
}

void test('reroute archives stale review rounds before a fresh round-1 verdict is written', () => {
    withTempDir('reroute-review-archive-wedge-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const worktreeRoot = path.join(worktreesRoot, 'task-a');
        const worktreeTaskRoot = worktreeTasksRoot(worktreesRoot, 'task-a');
        const taskId = 'task-a';
        const status = makeRerouteStatus(taskId, 'task/task-a');
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTaskRoot, taskId, status);
        writeSpec(worktreeRoot, taskId, '# Spec\n\n## Amendment\n\nFix the stale review routing.\n');
        writeReview(worktreeRoot, taskId, [
            '# Code Review: task-a',
            '',
            '## Stage 1 — Spec Compliance (gate)',
            '',
            'Filled first-round findings.',
            '',
            '## Final Verdict',
            '',
            '- [ ] **Approved**',
            '- [x] **Changes requested**',
            '',
            '## Round 2 — verifying iteration 1',
            '',
            '### Verdict for this round',
            '',
            '- [ ] Approved',
            '- [x] Changes requested',
            '',
        ].join('\n'));

        const reroute = runReroute(dir, [taskId], false);
        assert.equal(reroute.status, 0, reroute.stderr);
        const reviewPath = path.join(worktreeTaskRoot, taskId, 'review.md');
        const archivePath = path.join(worktreeTaskRoot, taskId, 'review-prior-1.md');
        const reviewWasAbsentImmediatelyAfterReroute = !fs.existsSync(reviewPath);

        writeReview(worktreeRoot, taskId, [
            '# Code Review: task-a',
            '',
            '## Stage 1 — Spec Compliance (gate)',
            '',
            'Fresh round-1 review.',
            '',
            '## Final Verdict',
            '',
            '- [x] **Approved**',
            '- [ ] **Changes requested**',
            '',
        ].join('\n'));

        const gate = checkPhaseGate(taskId, 'code_review', 'approved', worktreeTaskRoot);
        assert.deepEqual(gate, { ok: true });
        assert.equal(reviewWasAbsentImmediatelyAfterReroute, true);
        assert.equal(fs.existsSync(archivePath), true);
        assert.match(fs.readFileSync(archivePath, 'utf8'), /## Round 2/);
    });
});

void test('reroute re-scaffolds review.md after archiving, preferring the adopter override', () => {
    const scenario = (withOverride: boolean) => withTempDir('reroute-review-rescaffold-', dir => {
        initGitRepo(dir);
        const taskId = 'task-a';
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const worktreeRoot = path.join(worktreesRoot, taskId);
        const worktreeTaskDir = path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId);
        const status = makeRerouteStatus(taskId, 'task/task-a');
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        writeSpec(worktreeRoot, taskId, '# Spec\n\n## Amendment\n\nRe-scaffold check.\n');
        writeReview(worktreeRoot, taskId, '# Code Review: task-a\n\n## Final Verdict\n\n- [x] **Changes requested**\n');
        // The reroute runs from the main checkout, so templates resolve there.
        fs.cpSync(path.join(WORKTREE_ROOT, '.canon', 'templates'), path.join(dir, '.canon', 'templates'), { recursive: true });
        const managedTemplate = fs.readFileSync(path.join(dir, '.canon', 'templates', 'review.md'), 'utf8');
        if (withOverride) {
            fs.mkdirSync(path.join(tasksRoot, '_templates'), { recursive: true });
            fs.writeFileSync(path.join(tasksRoot, '_templates', 'review.md'), '# Adopter Review: [TASK-ID]\n\n## Final Verdict\n', 'utf8');
        }

        const reroute = runReroute(dir, [taskId], false);
        assert.equal(reroute.status, 0, reroute.stderr);
        assert.match(fs.readFileSync(path.join(worktreeTaskDir, 'review-prior-1.md'), 'utf8'), /Changes requested/);
        const expected = withOverride
            ? '# Adopter Review: task-a\n\n## Final Verdict\n'
            : managedTemplate.replaceAll('[TASK-ID]', taskId).replaceAll('[Title]', String(status.title));
        assert.equal(fs.readFileSync(path.join(worktreeTaskDir, 'review.md'), 'utf8'), expected);
        assert.match(reroute.stdout + reroute.stderr, /Re-scaffolded tasks\/task-a\/review\.md/);

        // A second reroute must treat the untouched scaffold as pristine:
        // no blank archive, and the scaffold stays in place.
        const roundTwo = makeRerouteStatus(taskId, 'task/task-a', 1);
        writeTaskStatus(tasksRoot, taskId, roundTwo);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, roundTwo);
        writeSpec(worktreeRoot, taskId, '# Spec\n\n## Amendment\n\nRound one.\n\n## Amendment Round 2\n\nRound two.\n');
        const again = runReroute(dir, [taskId], false);
        assert.equal(again.status, 0, again.stderr);
        assert.equal(fs.existsSync(path.join(worktreeTaskDir, 'review-prior-2.md')), false);
        assert.equal(fs.readFileSync(path.join(worktreeTaskDir, 'review.md'), 'utf8'), expected);
    });
    scenario(false);
    scenario(true);
});

void test('reroute re-scaffolds a missing review.md even when there was nothing to archive', () => {
    withTempDir('reroute-review-missing-', dir => {
        initGitRepo(dir);
        const taskId = 'task-a';
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const worktreeRoot = path.join(worktreesRoot, taskId);
        const worktreeTaskDir = path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId);
        const status = makeRerouteStatus(taskId, 'task/task-a');
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        writeSpec(worktreeRoot, taskId, '# Spec\n\n## Amendment\n\nRetry after a failed re-scaffold.\n');
        fs.writeFileSync(path.join(worktreeTaskDir, 'review-prior-1.md'), '# Code Review: task-a\n\n- [x] **Changes requested**\n', 'utf8');
        fs.cpSync(path.join(WORKTREE_ROOT, '.canon', 'templates'), path.join(dir, '.canon', 'templates'), { recursive: true });

        const reroute = runReroute(dir, [taskId], false);
        assert.equal(reroute.status, 0, reroute.stderr);
        assert.equal(fs.existsSync(path.join(worktreeTaskDir, 'review-prior-2.md')), false);
        assert.match(fs.readFileSync(path.join(worktreeTaskDir, 'review.md'), 'utf8'), /^# Code Review: task-a/);
        assert.match(reroute.stdout + reroute.stderr, /Re-scaffolded tasks\/task-a\/review\.md/);
    });
});

void test('reroute warns and continues when the re-scaffold template cannot be read', () => {
    withTempDir('reroute-review-io-fail-', dir => {
        initGitRepo(dir);
        const taskId = 'task-a';
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const worktreeRoot = path.join(worktreesRoot, taskId);
        const worktreeTaskDir = path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId);
        const status = makeRerouteStatus(taskId, 'task/task-a');
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        writeSpec(worktreeRoot, taskId, '# Spec\n\n## Amendment\n\nUnreadable template.\n');
        writeReview(worktreeRoot, taskId, '# Code Review: task-a\n\n## Final Verdict\n\n- [x] **Changes requested**\n');
        fs.mkdirSync(path.join(tasksRoot, '_templates', 'review.md'), { recursive: true });

        const reroute = runReroute(dir, [taskId], false);
        assert.equal(reroute.status, 0, reroute.stderr);
        assert.equal(fs.existsSync(path.join(worktreeTaskDir, 'review-prior-1.md')), true);
        assert.equal(fs.existsSync(path.join(worktreeTaskDir, 'review.md')), false);
        assert.match(reroute.stderr, /could not be re-scaffolded/);
        const rerouted = JSON.parse(fs.readFileSync(path.join(worktreeTaskDir, 'status.json'), 'utf8')) as { phases: { implement: { rerouted?: boolean } } };
        assert.equal(rerouted.phases.implement.rerouted, true);
    });
});

void test('reroute warns instead of failing when no review template exists to re-scaffold', () => {
    withTempDir('reroute-review-no-template-', dir => {
        initGitRepo(dir);
        const taskId = 'task-a';
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const worktreeRoot = path.join(worktreesRoot, taskId);
        const worktreeTaskDir = path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId);
        const status = makeRerouteStatus(taskId, 'task/task-a');
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        writeSpec(worktreeRoot, taskId, '# Spec\n\n## Amendment\n\nNo template here.\n');
        writeReview(worktreeRoot, taskId, '# Code Review: task-a\n\n## Final Verdict\n\n- [x] **Changes requested**\n');

        const reroute = runReroute(dir, [taskId], false);
        assert.equal(reroute.status, 0, reroute.stderr);
        assert.equal(fs.existsSync(path.join(worktreeTaskDir, 'review-prior-1.md')), true);
        assert.equal(fs.existsSync(path.join(worktreeTaskDir, 'review.md')), false);
        assert.match(reroute.stderr, /no template was found to re-scaffold/);
    });
});

void test('review archive allocator and lookup share a numeric highest-plus-one invariant', () => {
    withTempDir('review-archive-invariant-', taskDir => {
        const priorTwo = Buffer.from('archive two\n');
        const priorTen = Buffer.from('archive ten\n');
        const current = Buffer.from('# Filled review\n\n## Final Verdict\n\n- [x] **Changes requested**\n');
        fs.writeFileSync(path.join(taskDir, 'review-prior-2.md'), priorTwo);
        fs.writeFileSync(path.join(taskDir, 'review-prior-10.md'), priorTen);
        fs.writeFileSync(path.join(taskDir, 'review.md'), current);

        const archived = archivePriorReview(taskDir);

        assert.equal(archived, 'review-prior-11.md');
        assert.equal(findNewestReviewArchive(taskDir), archived);
        assert.deepEqual(fs.readFileSync(path.join(taskDir, 'review-prior-2.md')), priorTwo);
        assert.deepEqual(fs.readFileSync(path.join(taskDir, 'review-prior-10.md')), priorTen);
        assert.deepEqual(fs.readFileSync(path.join(taskDir, archived)), current);
        assert.equal(fs.existsSync(path.join(taskDir, 'review.md')), false);
    });
});

void test('reroute leaves a pristine review template in place without creating an archive', () => {
    withTempDir('reroute-review-template-stub-', dir => {
        initGitRepo(dir);
        const taskId = 'task-a';
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const worktreeRoot = path.join(worktreesRoot, taskId);
        const worktreeTaskDir = path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId);
        const status = makeRerouteStatus(taskId, 'task/task-a', 0, {
            codeReview: { status: 'pending', verdict: '' },
            qa: { status: 'pending' },
            humanReview: { status: 'pending' },
        });
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        writeSpec(worktreeRoot, taskId, '# Spec\n\n## Amendment\n\nReview was still pending.\n');
        const pristineTemplate = fs.readFileSync(path.join(WORKTREE_ROOT, '.canon', 'templates', 'review.md'));
        fs.writeFileSync(path.join(worktreeTaskDir, 'review.md'), pristineTemplate);

        const reroute = runReroute(dir, [taskId], false);

        assert.equal(reroute.status, 0, reroute.stderr);
        assert.deepEqual(fs.readFileSync(path.join(worktreeTaskDir, 'review.md')), pristineTemplate);
        assert.equal(findNewestReviewArchive(worktreeTaskDir), null);
    });
});

void test('repeat reroutes allocate monotonically even after an older archive is deleted', () => {
    withTempDir('reroute-review-repeat-', dir => {
        initGitRepo(dir);
        const taskId = 'task-a';
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const worktreeRoot = path.join(worktreesRoot, taskId);
        const worktreeTaskDir = path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId);
        const prepareRound = (priorReroutes: number, heading: string, reviewMarker: string): void => {
            const status = makeRerouteStatus(taskId, 'task/task-a', priorReroutes);
            writeTaskStatus(tasksRoot, taskId, status);
            writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
            writeSpec(worktreeRoot, taskId, `# Spec\n\n${heading}\n\nNext correction.\n`);
            writeReview(worktreeRoot, taskId, `# Filled review\n\n${reviewMarker}\n\n## Final Verdict\n\n- [x] **Changes requested**\n`);
        };

        prepareRound(0, '## Amendment', 'review-one');
        assert.equal(runReroute(dir, [taskId], false).status, 0);
        const archiveOnePath = path.join(worktreeTaskDir, 'review-prior-1.md');
        const archiveOne = fs.readFileSync(archiveOnePath);

        prepareRound(1, '## Amendment Round 2', 'review-two');
        assert.equal(runReroute(dir, [taskId], false).status, 0);
        const archiveTwoPath = path.join(worktreeTaskDir, 'review-prior-2.md');
        const archiveTwo = fs.readFileSync(archiveTwoPath);
        assert.deepEqual(fs.readFileSync(archiveOnePath), archiveOne);

        fs.rmSync(archiveOnePath);
        prepareRound(2, '## Amendment Round 3', 'review-three');
        assert.equal(runReroute(dir, [taskId], false).status, 0);
        assert.equal(fs.existsSync(path.join(worktreeTaskDir, 'review-prior-3.md')), true);
        assert.equal(fs.existsSync(archiveOnePath), false);
        assert.deepEqual(fs.readFileSync(archiveTwoPath), archiveTwo);
    });
});

void test('reroute removes stale approved review evidence before code_review restarts', () => {
    withTempDir('reroute-review-evidence-hole-', dir => {
        initGitRepo(dir);
        const taskId = 'task-a';
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const worktreeRoot = path.join(worktreesRoot, taskId);
        const worktreeTaskRoot = worktreeTasksRoot(worktreesRoot, taskId);
        const status = makeRerouteStatus(taskId, 'task/task-a', 0, {
            codeReview: { status: 'pending', verdict: '' },
            qa: { status: 'pending' },
            humanReview: { status: 'pending' },
        });
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTaskRoot, taskId, status);
        writeSpec(worktreeRoot, taskId, '# Spec\n\n## Amendment\n\nRestart review without stale evidence.\n');
        writeReview(worktreeRoot, taskId, '# Filled review\n\n## Final Verdict\n\n- [x] **Approved**\n');

        const reroute = runReroute(dir, [taskId], false);
        assert.equal(reroute.status, 0, reroute.stderr);
        const reviewWasAbsentAfterReroute = !fs.existsSync(path.join(worktreeTaskRoot, taskId, 'review.md'));

        const restarted = readStatus(worktreeTaskRoot, taskId) as {
            phases: Record<string, { status?: string; verdict?: string }>;
        };
        restarted.phases.spec_review.status = 'done';
        restarted.phases.plan.status = 'done';
        restarted.phases.implement.status = 'done';
        restarted.phases.code_review.status = 'pending';
        restarted.phases.code_review.verdict = '';
        writeTaskStatus(worktreeTaskRoot, taskId, restarted);

        const evidence = runTryEvidenceAdvance(dir, taskId, 'code_review');
        assert.equal(evidence.advanced, false);
        assert.match(evidence.note, /review\.md is missing or still the template/);
        assert.equal(reviewWasAbsentAfterReroute, true);
        const afterEvidence = readStatus(worktreeTaskRoot, taskId) as {
            phases?: { code_review?: { status?: string } };
        };
        assert.equal(afterEvidence.phases?.code_review?.status, 'pending');
    });
});

void test('reroute archive failure aborts before mutating any task status', () => {
    withTempDir('reroute-review-archive-failure-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const taskIds = ['task-a', 'task-b'];
        const statusBefore = new Map<string, Buffer>();
        for (const taskId of taskIds) {
            const status = makeRerouteStatus(taskId, `task/${taskId}`);
            writeTaskStatus(tasksRoot, taskId, status);
            writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
            writeSpec(path.join(worktreesRoot, taskId), taskId, '# Spec\n\n## Amendment\n\nArchive safely.\n');
            writeReview(path.join(worktreesRoot, taskId), taskId, `# Filled review\n\n${taskId} findings\n`);
            statusBefore.set(taskId, fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId, 'status.json')));
        }

        const reroute = runReroute(dir, taskIds, false, 'task-b');

        assert.notEqual(reroute.status, 0);
        assert.match(reroute.stderr, /task-b/);
        assert.match(reroute.stderr, /EACCES: injected rename failure for task-b/);
        assert.match(reroute.stderr, /Already-completed archives.*task-a → review-prior-1\.md/s);
        for (const taskId of taskIds) {
            assert.deepEqual(
                fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId, 'status.json')),
                statusBefore.get(taskId),
            );
        }
        assert.equal(fs.existsSync(path.join(worktreeTasksRoot(worktreesRoot, 'task-a'), 'task-a', 'review.md')), false);
        assert.equal(fs.existsSync(path.join(worktreeTasksRoot(worktreesRoot, 'task-a'), 'task-a', 'review-prior-1.md')), true);
        assert.equal(fs.existsSync(path.join(worktreeTasksRoot(worktreesRoot, 'task-b'), 'task-b', 'review.md')), true);
    });
});

void test('rerouteFromHumanReview reads worktree spec.md when a task worktree exists', () => {
    withTempDir('reroute-preflight-worktree-source-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const taskId = 'task-a';
        const status = makeRerouteStatus(taskId, 'task/task-a');
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        // REPO_ROOT still has the pre-implement scaffold.
        writeSpec(dir, taskId, [
            '# Spec',
            '',
            '## Overview',
            '',
            'No amendment heading here.',
            '',
        ].join('\n'));
        // The worktree copy is canonical past implement and carries the amendment.
        writeSpec(path.join(worktreesRoot, taskId), taskId, [
            '# Spec',
            '',
            '## Amendment',
            '',
            'Worktree amendment that should satisfy the gate.',
            '',
        ].join('\n'));

        const rootBefore = fs.readFileSync(path.join(tasksRoot, taskId, 'status.json'), 'utf8');
        const result = runReroute(dir, [taskId], false);

        assert.equal(result.status, 0, `expected reroute to succeed; stderr was:\n${result.stderr}`);
        assert.equal(fs.readFileSync(path.join(tasksRoot, taskId, 'status.json'), 'utf8'), rootBefore);
        const updated = readStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId) as {
            phases?: { implement?: { status?: string; rerouted?: boolean; reroute_count?: number } };
        };
        assert.equal(updated.phases?.implement?.status, 'pending');
        assert.equal(updated.phases?.implement?.rerouted, true);
        assert.equal(updated.phases?.implement?.reroute_count, 1);
    });
});

void test('rerouteFromHumanReview rejects stale worktree spec even if REPO_ROOT spec is amended', () => {
    withTempDir('reroute-preflight-worktree-required-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const taskId = 'task-a';
        const status = makeRerouteStatus(taskId, 'task/task-a');
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        // REPO_ROOT has the amendment, but it is no longer the live source once the worktree exists.
        writeSpec(dir, taskId, [
            '# Spec',
            '',
            '## Amendment',
            '',
            'Operator amended the wrong copy.',
            '',
        ].join('\n'));
        writeSpec(path.join(worktreesRoot, taskId), taskId, [
            '# Spec',
            '',
            '## Overview',
            '',
            'Worktree copy is stale and should block reroute.',
            '',
        ].join('\n'));

        const rootBefore = fs.readFileSync(path.join(tasksRoot, taskId, 'status.json'), 'utf8');
        const worktreeBefore = fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId, 'status.json'), 'utf8');
        const result = runReroute(dir, [taskId], false);

        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /spec\.md amendment required before reroute/);
        assert.match(result.stderr, /worktrees\/task-a\/tasks\/task-a\/spec\.md/);
        assert.equal(fs.readFileSync(path.join(tasksRoot, taskId, 'status.json'), 'utf8'), rootBefore);
        assert.equal(fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId, 'status.json'), 'utf8'), worktreeBefore);
    });
});

void test('rerouteFromHumanReview with --force proceeds and records reroute metadata', () => {
    withTempDir('reroute-preflight-force-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const taskId = 'task-a';
        const status = makeRerouteStatus(taskId, 'task/task-a');
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        // Worktree spec lacks the amendment; --force bypasses.
        writeSpec(dir, taskId, [
            '# Spec',
            '',
            '## Overview',
            '',
            'This amendment is intentionally omitted.',
            '',
        ].join('\n'));
        writeSpec(path.join(worktreesRoot, taskId), taskId, [
            '# Spec',
            '',
            '## Overview',
            '',
            'This amendment is intentionally omitted.',
            '',
        ].join('\n'));

        const rootBefore = fs.readFileSync(path.join(tasksRoot, taskId, 'status.json'), 'utf8');
        const result = runReroute(dir, [taskId], true);

        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stderr, /--force bypass: task-a spec\.md missing required ## Amendment heading for round 1/);
        assert.equal(fs.readFileSync(path.join(tasksRoot, taskId, 'status.json'), 'utf8'), rootBefore);
        const updated = readStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId) as {
            phases?: { implement?: { status?: string; rerouted?: boolean; reroute_count?: number } };
        };
        assert.equal(updated.phases?.implement?.status, 'pending');
        assert.equal(updated.phases?.implement?.rerouted, true);
        assert.equal(updated.phases?.implement?.reroute_count, 1);
    });
});

void test('rerouteFromHumanReview accepts code_review blocked spec_gap and cleanly resets review state', () => {
    withTempDir('reroute-preflight-spec-gap-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const taskId = 'task-a';
        const status = makeCodeReviewBlockedStatus(taskId, 'task/task-a', 'spec_gap', {
            taskSize: 'M',
            sessions: { codex_spec_review: 'stale-spec-session' },
        });
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        writeSpec(path.join(worktreesRoot, taskId), taskId, [
            '# Spec',
            '',
            '## Amendment',
            '',
            'Spec-gap fix.',
            '',
        ].join('\n'));

        const result = runReroute(dir, [taskId], false);

        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stdout, /code_review spec_gap → spec_review/);
        const updated = readStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId) as {
            status?: string;
            sessions?: Record<string, string>;
            phases?: {
                spec_review?: { status?: string };
                plan?: { status?: string };
                implement?: { status?: string; rerouted?: boolean; reroute_count?: number };
                code_review?: {
                    status?: string;
                    verdict?: string;
                    iterations?: number;
                    iterations_current_loop?: number;
                    preflight_rejections_current_loop?: number;
                };
                qa?: { status?: string };
                human_review?: { status?: string };
            };
        };
        assert.equal(updated.status, 'spec_review');
        assert.equal(updated.phases?.spec_review?.status, 'pending');
        assert.equal(updated.phases?.plan?.status, 'pending');
        assert.equal(updated.phases?.implement?.status, 'pending');
        assert.equal(updated.phases?.implement?.rerouted, true);
        assert.equal(updated.phases?.implement?.reroute_count, 1);
        assert.equal(updated.phases?.code_review?.status, 'pending');
        assert.equal(updated.phases?.code_review?.verdict, '');
        assert.equal(updated.phases?.code_review?.iterations_current_loop, 0);
        assert.equal(updated.phases?.code_review?.iterations, 0);
        assert.equal(updated.phases?.code_review?.preflight_rejections_current_loop, 0);
        assert.equal(updated.phases?.qa?.status, 'pending');
        assert.equal(updated.phases?.human_review?.status, 'pending');
        assert.equal(updated.sessions?.codex_spec_review, undefined);
    });
});

void test('rerouteFromHumanReview admits a lone non-spec-gap code_review-blocked task', () => {
    withTempDir('reroute-preflight-non-gap-admitted-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const taskId = 'task-b';
        const status = makeCodeReviewBlockedStatus(taskId, `task/${taskId}`, 'approved');
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        writeSpec(path.join(worktreesRoot, taskId), taskId, '# Spec\n\n## Amendment\n\nAllowed.\n');

        const result = runReroute(dir, [taskId], false);

        assert.equal(result.status, 0, result.stderr);
        const updated = readStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId) as {
            phases?: { implement?: { status?: string; rerouted?: boolean; reroute_count?: number } };
        };
        assert.equal(updated.phases?.implement?.status, 'pending');
        assert.equal(updated.phases?.implement?.rerouted, true);
        assert.equal(updated.phases?.implement?.reroute_count, 1);
    });
});

void test('rerouteFromHumanReview rejects an off-phase sibling in an otherwise-admitted bundle without mutation', () => {
    withTempDir('reroute-preflight-off-phase-sibling-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const admitted = makeCodeReviewBlockedStatus('task-a', 'task/task-a', 'spec_gap');
        const offPhase = makeRerouteStatus('task-c', 'task/task-c', 0, {
            codeReview: { status: 'pending', verdict: '' },
            implement: { status: 'pending' },
            qa: { status: 'pending' },
        });
        for (const [taskId, status] of [['task-a', admitted], ['task-c', offPhase]] as const) {
            writeTaskStatus(tasksRoot, taskId, status);
            writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
            writeSpec(path.join(worktreesRoot, taskId), taskId, '# Spec\n\n## Amendment\n\nAllowed.\n');
        }

        const beforeA = fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, 'task-a'), 'task-a', 'status.json'), 'utf8');
        const beforeC = fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, 'task-c'), 'task-c', 'status.json'), 'utf8');
        const mixed = runReroute(dir, ['task-a', 'task-c'], false);
        assert.notEqual(mixed.status, 0);
        assert.match(mixed.stderr, /Current state:/);
        assert.match(mixed.stderr, /'task-a': code_review/);
        assert.match(mixed.stderr, /'task-c': implement/);
        assert.equal(fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, 'task-a'), 'task-a', 'status.json'), 'utf8'), beforeA);
        assert.equal(fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, 'task-c'), 'task-c', 'status.json'), 'utf8'), beforeC);
    });
});

const implementEntryRows: Array<{ name: string; expectedPhase: string; options: RerouteStatusOptions; bannerDetail?: RegExp }> = [
    { name: 'implement in_progress', expectedPhase: 'implement', options: { implement: { status: 'in_progress' } } },
    { name: 'implement blocked', expectedPhase: 'implement', options: { implement: { status: 'blocked' } } },
    { name: 'implement-entry loop-cap auto-block (implement pending, code_review blocked, verdict empty)', expectedPhase: 'implement', bannerDetail: /\(code_review blocked\) →/, options: {
        implement: { status: 'pending' }, codeReview: { status: 'blocked', verdict: '' },
    } },
    { name: 'route-back after changes_requested', expectedPhase: 'implement', bannerDetail: /\(code_review pending, 1 review round this loop\) →/, options: {
        implement: { status: 'pending' }, codeReview: { status: 'pending', verdict: '', iterations_current_loop: 1 },
    } },
    { name: 'implement pending after pre-flight rejection', expectedPhase: 'implement', bannerDetail: /\(code_review pending, 1 pre-flight rejection this loop\) →/, options: {
        implement: { status: 'pending' }, codeReview: { status: 'pending', verdict: '', iterations_current_loop: 0, preflight_rejections_current_loop: 1 },
    } },
].map(row => ({ ...row, options: {
    ...row.options,
    codeReview: { status: 'pending', verdict: '', iterations_current_loop: 0, preflight_rejections_current_loop: 0, ...row.options.codeReview },
    qa: { status: 'pending' },
} }));

const admittedStateRows: Array<{
    name: string;
    expectedPhase: string;
    bannerDetail?: RegExp;
    options: RerouteStatusOptions;
}> = [
    ...implementEntryRows,
    {
        name: 'legacy iterations alias without current-loop field (implement pending, code_review pending)',
        expectedPhase: 'implement',
        bannerDetail: /\(code_review pending, 1 review round this loop\) →/,
        options: {
            implement: { status: 'pending' },
            codeReview: { status: 'pending', verdict: '', iterations: 1 },
            qa: { status: 'pending' },
        },
    },
    {
        name: 'implement pending after multiple review rounds and pre-flight rejections',
        expectedPhase: 'implement',
        bannerDetail: /\(code_review pending, 2 review rounds this loop, 3 pre-flight rejections this loop\) →/,
        options: {
            implement: { status: 'pending' },
            codeReview: { status: 'pending', verdict: '', iterations_current_loop: 2, preflight_rejections_current_loop: 3 },
            qa: { status: 'pending' },
        },
    },
    { name: 'human_review pending', expectedPhase: 'human_review', options: {} },
    {
        name: 'code_review-phase auto-block (blocked changes_requested)',
        expectedPhase: 'code_review',
        options: {
            codeReview: { status: 'blocked', verdict: 'changes_requested' },
            qa: { status: 'pending' },
        },
    },
    {
        name: 'code_review changes_requested',
        expectedPhase: 'code_review',
        options: {
            codeReview: { status: 'changes_requested', verdict: 'changes_requested' },
            qa: { status: 'pending' },
        },
    },
    {
        name: 'code_review in_progress',
        expectedPhase: 'code_review',
        options: {
            codeReview: { status: 'in_progress', verdict: '' },
            qa: { status: 'pending' },
        },
    },
    {
        name: 'code_review pending',
        expectedPhase: 'code_review',
        options: {
            codeReview: { status: 'pending', verdict: '' },
            qa: { status: 'pending' },
        },
    },
    {
        name: 'qa pending after approved code_review',
        expectedPhase: 'qa',
        options: {
            codeReview: { status: 'done', verdict: 'approved' },
            qa: { status: 'pending' },
        },
    },
    {
        name: 'qa in_progress',
        expectedPhase: 'qa',
        options: { qa: { status: 'in_progress' } },
    },
];

for (const { name, expectedPhase, bannerDetail, options } of admittedStateRows) {
    for (const taskSize of ['M', 'XS'] as const) {
        void test(`rerouteFromHumanReview admits ${name} (${taskSize})`, () => {
            withTempDir('reroute-preflight-admitted-state-', dir => {
                initGitRepo(dir);
                const tasksRoot = path.join(dir, 'tasks');
                const worktreesRoot = path.join(dir, 'worktrees');
                const taskId = 'task-a';
                const status = makeRerouteStatus(taskId, `task/${taskId}`, 2, { ...options, taskSize });
                assert.equal(derivePhase(status), expectedPhase);
                writeTaskStatus(tasksRoot, taskId, status);
                writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
                writeSpec(path.join(worktreesRoot, taskId), taskId, '# Spec\n\n## Amendment Round 3\n\nAllowed.\n');

                const result = runReroute(dir, [taskId], false);

                assert.equal(result.status, 0, result.stderr);
                const updated = readStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId) as {
                    phases?: { implement?: { status?: string; rerouted?: boolean; reroute_count?: number }; code_review?: { status?: string; verdict?: string; iterations_current_loop?: number; preflight_rejections_current_loop?: number } };
                };
                assert.equal(updated.phases?.implement?.status, 'pending');
                assert.equal(updated.phases?.implement?.rerouted, true);
                assert.equal(updated.phases?.implement?.reroute_count, 3);
                assert.equal(updated.phases?.code_review?.status, 'pending');
                assert.equal(updated.phases?.code_review?.verdict, '');
                assert.equal(updated.phases?.code_review?.iterations_current_loop, 0);
                assert.equal(updated.phases?.code_review?.preflight_rejections_current_loop, 0);
                assert.equal(derivePhase(updated), taskSize === 'M' ? 'spec_review' : 'implement');
                if (bannerDetail) assert.match(result.stdout, bannerDetail);
                if (expectedPhase === 'implement') {
                    assert.ok(result.stdout.includes(`Rerouting: implement ${String(options.implement?.status)} (code_review ${String(options.codeReview?.status)}`), result.stdout);
                    assert.doesNotMatch(result.stdout, /Rerouting: implement pending \(code_review pending\) →/);
                }
            });
        });
    }
}

const rejectedStateRows: Array<{
    name: string;
    expectedPhase: string;
    options: RerouteStatusOptions;
}> = [
    {
        name: 'spec pending',
        expectedPhase: 'spec',
        options: {
            spec: { status: 'pending' },
            specReview: { status: 'pending' },
            plan: { status: 'pending' },
            implement: { status: 'pending' },
            codeReview: { status: 'pending', verdict: '' },
            qa: { status: 'pending' },
        },
    },
    {
        name: 'spec_review pending',
        expectedPhase: 'spec_review',
        options: {
            specReview: { status: 'pending', verdict: '' },
            plan: { status: 'pending' },
            implement: { status: 'pending' },
            codeReview: { status: 'pending', verdict: '' },
            qa: { status: 'pending' },
        },
    },
    {
        name: 'plan pending',
        expectedPhase: 'plan',
        options: {
            plan: { status: 'pending' },
            implement: { status: 'pending' },
            codeReview: { status: 'pending', verdict: '' },
            qa: { status: 'pending' },
        },
    },
    {
        name: 'implement pending with absent counters',
        expectedPhase: 'implement',
        options: {
            implement: { status: 'pending' },
            codeReview: { status: 'pending', verdict: '' },
            qa: { status: 'pending' },
        },
    },
    {
        name: 'implement pending with zero counters', expectedPhase: 'implement',
        options: { implement: { status: 'pending' }, codeReview: { status: 'pending', verdict: '', iterations_current_loop: 0, preflight_rejections_current_loop: 0 }, qa: { status: 'pending' } },
    },
    {
        name: 'complete',
        expectedPhase: 'complete',
        options: { humanReview: { status: 'done' } },
    },
];

for (const { name, expectedPhase, options } of rejectedStateRows) {
    void test(`rerouteFromHumanReview rejects ${name} without mutation`, () => {
        withTempDir('reroute-preflight-rejected-state-', dir => {
            initGitRepo(dir);
            const tasksRoot = path.join(dir, 'tasks');
            const worktreesRoot = path.join(dir, 'worktrees');
            const taskId = 'task-a';
            const status = makeRerouteStatus(taskId, `task/${taskId}`, 0, options);
            writeTaskStatus(tasksRoot, taskId, status);
            writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
            writeSpec(path.join(worktreesRoot, taskId), taskId, '# Spec\n\n## Amendment\n\nShould not be reached.\n');
            const statusPath = path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId, 'status.json');
            writeReview(path.join(worktreesRoot, taskId), taskId, '# Filled review\n\nPrior findings.\n');
            const reviewPath = path.join(path.dirname(statusPath), 'review.md');
            const reviewBefore = fs.readFileSync(reviewPath);
            const before = fs.readFileSync(statusPath, 'utf8');

            const result = runReroute(dir, [taskId], false);

            assert.notEqual(result.status, 0);
            assert.match(result.stderr, /requires implementation to have begun on every named task/);
            assert.doesNotMatch(result.stderr, /or implement once implementation has begun/);
            assert.match(result.stderr, /code_review, qa, or human_review; or implement in progress or blocked, a blocked code review, or a code review already run in the current loop/);
            if (expectedPhase === 'implement') {
                assert.match(result.stderr, /'task-a': implement pending \(code_review pending\)/);
                assert.doesNotMatch(result.stdout, /Rerouting:/);
            }
            assert.match(result.stderr, /Current state:/);
            assert.deepEqual(fs.readFileSync(reviewPath), reviewBefore);
            assert.equal(fs.existsSync(path.join(path.dirname(statusPath), 'review-prior-1.md')), false);
            assert.match(result.stderr, new RegExp(`'${taskId}': ${expectedPhase}`));
            assert.equal(fs.readFileSync(statusPath, 'utf8'), before);
        });
    });
}

for (const [admitted, rows] of [[true, admittedStateRows], [false, rejectedStateRows]] as const) {
    for (const { name, options } of rows) {
        void test(`isRerouteAdmitted ${name}: ${admitted}`, () => {
            assert.equal(isRerouteAdmitted(makeRerouteStatus('predicate', '', 0, options) as unknown as StatusJson), admitted);
        });
    }
}

void test('isRerouteAdmitted rejects a blocked code review when the implement entry is missing', () => {
    const status = makeRerouteStatus('predicate', '', 0, { codeReview: { status: 'blocked', verdict: '' } });
    delete (status.phases as Record<string, unknown>).implement;
    assert.equal(isRerouteAdmitted(status as unknown as StatusJson), false);
});

void test('reroute refuses a partial shared-branch bundle and accepts the printed whole-bundle command', () => withTempDir('reroute-partial-bundle-', dir => {
    initGitRepo(dir);
    const tasksRoot = path.join(dir, 'tasks');
    const interrupted = { implement: { status: 'in_progress' }, codeReview: { status: 'pending', verdict: '' }, qa: { status: 'pending' } };
    for (const id of ['task-a', 'task-b']) {
        writeTaskStatus(tasksRoot, id, makeRerouteStatus(id, 'task/task-a', 0, { worktree: false, ...interrupted }));
        writeSpec(dir, id, '# Spec\n\n## Amendment\n\nNew requirements.\n');
    }
    writeTaskStatus(tasksRoot, 'task-c', makeRerouteStatus('task-c', 'task/task-c', 0, { worktree: false, ...interrupted }));
    const before = fs.readFileSync(path.join(tasksRoot, 'task-a', 'status.json'));
    const partial = runReroute(dir, ['task-a'], false);
    assert.notEqual(partial.status, 0);
    assert.match(partial.stderr, /Reroute must name every task of a shared-branch bundle: 'task-b' shares branch 'task\/task-a' with 'task-a'\. Nothing was changed\. Name every bundle task in one reroute: canon run task-a task-b --reroute/);
    assert.doesNotMatch(partial.stderr, /task-c/);
    assert.deepEqual(fs.readFileSync(path.join(tasksRoot, 'task-a', 'status.json')), before);
    const whole = runReroute(dir, ['task-a', 'task-b'], false);
    assert.equal(whole.status, 0, whole.stderr);
}));

void test('reroute counts a shared-branch task with an orphaned worktree as part of the bundle', () => withTempDir('reroute-orphan-bundle-', dir => {
    initGitRepo(dir);
    const tasksRoot = path.join(dir, 'tasks');
    const interrupted = { implement: { status: 'in_progress' }, codeReview: { status: 'pending', verdict: '' }, qa: { status: 'pending' } };
    writeTaskStatus(tasksRoot, 'task-a', makeRerouteStatus('task-a', 'task/task-a', 0, { worktree: false, ...interrupted }));
    writeTaskStatus(tasksRoot, 'task-b', makeRerouteStatus('task-b', 'task/task-a', 0, { worktree: true, ...interrupted }));
    writeSpec(dir, 'task-a', '# Spec\n\n## Amendment\n\nNew requirements.\n');
    const before = fs.readFileSync(path.join(tasksRoot, 'task-a', 'status.json'));
    const partial = runReroute(dir, ['task-a'], false);
    assert.notEqual(partial.status, 0);
    assert.match(partial.stderr, /Reroute must name every task of a shared-branch bundle: 'task-b' shares branch 'task\/task-a' with 'task-a'/);
    assert.deepEqual(fs.readFileSync(path.join(tasksRoot, 'task-a', 'status.json')), before);
}));

void test('bundle rejection lists sibling-clause tasks separately from qualifying tasks', () => withTempDir('reroute-sibling-listing-', dir => {
    initGitRepo(dir);
    const pending = { implement: { status: 'pending' }, codeReview: { status: 'pending', verdict: '' } };
    writeTaskStatus(path.join(dir, 'tasks'), 'task-a', makeRerouteStatus('task-a', 'task/task-a', 0, { worktree: false, ...pending }));
    writeTaskStatus(path.join(dir, 'tasks'), 'task-b', makeRerouteStatus('task-b', 'task/task-b', 0, { worktree: false }));
    writeTaskStatus(path.join(dir, 'tasks'), 'task-c', makeRerouteStatus('task-c', 'task/task-b', 0, { worktree: false, ...pending }));
    const result = runReroute(dir, ['task-a', 'task-b', 'task-c'], false);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Qualifying: task-b\. Admitted as sibling: task-c\. Not qualifying: task-a/);
    assert.doesNotMatch(result.stderr, /approved sibling/);
}));

for (const value of [undefined, null, '1', -1, 0, NaN, Infinity]) {
    void test(`isRerouteAdmitted ignores invalid counter ${String(value)}`, () => {
        for (const field of ['iterations_current_loop', 'preflight_rejections_current_loop']) {
            const status = makeRerouteStatus('predicate', '', 0, { implement: { status: 'pending' }, codeReview: { status: 'pending', verdict: '', [field]: value } });
            assert.equal(isRerouteAdmitted(status as unknown as StatusJson), false);
        }
    });
}
void test('isRerouteAdmitted rejects earlier phases despite stale activity or a blocked review', () => {
    for (const phase of ['spec', 'spec_review', 'plan'] as const) {
        const status = makeRerouteStatus('predicate', '', 0, { [phase === 'spec_review' ? 'specReview' : phase]: { status: 'pending' }, implement: { status: 'blocked' }, codeReview: { status: 'blocked', iterations_current_loop: 2 } });
        assert.equal(isRerouteAdmitted(status as unknown as StatusJson), false);
    }
});

for (const implementStatus of ['pending', 'in_progress'] as const) {
    void test(`reroute missing code_review renders missing from implement ${implementStatus}`, () => {
        withTempDir('reroute-missing-review-', dir => {
            initGitRepo(dir);
            const taskId = 'task-a';
            const tasksRoot = path.join(dir, 'tasks');
            const worktreesRoot = path.join(dir, 'worktrees');
            const status = makeRerouteStatus(taskId, `task/${taskId}`, 2, {
                implement: { status: implementStatus }, qa: { status: 'pending' },
            });
            delete (status.phases as Record<string, unknown>).code_review;
            assert.equal(derivePhase(status), 'implement');
            writeTaskStatus(tasksRoot, taskId, status);
            writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
            writeSpec(path.join(worktreesRoot, taskId), taskId, '# Spec\n\n## Amendment Round 3\n\nRequirements.\n');
            const statusPath = path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId, 'status.json');
            const before = fs.readFileSync(statusPath);
            const result = runReroute(dir, [taskId], false);
            if (implementStatus === 'pending') {
                assert.notEqual(result.status, 0);
                assert.match(result.stderr, /'task-a': implement pending \(code_review missing\)/);
                assert.deepEqual(fs.readFileSync(statusPath), before);
            } else {
                assert.equal(result.status, 0, result.stderr);
                assert.match(result.stdout, /Rerouting: implement in_progress \(code_review missing\) →/);
            }
        });
    });
}

void test('legacy iterations does not override a present non-positive or invalid current-loop count', () => {
    for (const value of [0, -1, '1', NaN, Infinity]) {
        const status = makeRerouteStatus('legacy', '', 0, {
            implement: { status: 'pending' },
            codeReview: { status: 'pending', verdict: '', iterations: 3, iterations_current_loop: value },
        });
        assert.equal(isRerouteAdmitted(status as unknown as StatusJson), false);
    }
});

for (const rerouted of [false, true]) {
    void test(`unstarted single-task reroute recovery (rerouted=${String(rerouted)})`, () => withTempDir('reroute-single-recovery-', dir => {
        initGitRepo(dir);
        const status = makeRerouteStatus('task-a', 'task/task-a', 0, {
            worktree: false, implement: { status: 'pending', rerouted },
            codeReview: { status: 'pending', verdict: '', iterations_current_loop: 0, preflight_rejections_current_loop: 0 },
        });
        assert.equal(derivePhase(status), 'implement');
        writeTaskStatus(path.join(dir, 'tasks'), 'task-a', status);
        const statusPath = path.join(dir, 'tasks/task-a/status.json');
        const before = fs.readFileSync(statusPath);
        const result = runReroute(dir, ['task-a'], false);
        assert.notEqual(result.status, 0);
        assert.deepEqual(fs.readFileSync(statusPath), before);
        if (rerouted) {
            assert.match(result.stderr, /If this task is mid-reroute, revise the current amendment.*plain `canon run task-a`/);
            assert.doesNotMatch(result.stderr, /Revise the spec or plan/);
        } else {
            assert.match(result.stderr, /Revise the spec or plan.*plain `canon run task-a`/);
            assert.doesNotMatch(result.stderr, /revise the current amendment/);
        }
    }));
}

void test('missing implement entry renders missing and cannot ride a shared branch', () => withTempDir('reroute-missing-implement-', dir => {
    initGitRepo(dir);
    const status = makeRerouteStatus('task-a', 'task/task-a', 0, {
        worktree: false, codeReview: { status: 'pending', verdict: '' },
    });
    delete (status.phases as Record<string, unknown>).implement;
    assert.equal(derivePhase(status), 'implement');
    writeTaskStatus(path.join(dir, 'tasks'), 'task-a', status);
    const statusPath = path.join(dir, 'tasks/task-a/status.json');
    const before = fs.readFileSync(statusPath);
    const result = runReroute(dir, ['task-a'], false);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /'task-a': implement missing \(code_review pending\)/);
    assert.deepEqual(fs.readFileSync(statusPath), before);
    const anchor = makeRerouteStatus('task-b', 'task/task-a', 0, { worktree: false });
    writeTaskStatus(path.join(dir, 'tasks'), 'task-b', anchor);
    const bundled = runReroute(dir, ['task-a', 'task-b'], false);
    assert.notEqual(bundled.status, 0);
    assert.match(bundled.stderr, /Qualifying: task-b\. Not qualifying: task-a/);
    assert.deepEqual(fs.readFileSync(statusPath), before);
}));

for (const { name, input, expected } of [
    { name: 'null falls back', input: { iterations_current_loop: null, iterations: 2 }, expected: 2 },
    { name: 'absent falls back', input: { iterations: 2 }, expected: 2 },
    { name: 'zero wins', input: { iterations_current_loop: 0, iterations: 2 }, expected: 0 },
    { name: 'string', input: { iterations_current_loop: '1', iterations: 2 }, expected: 0 },
    { name: 'negative', input: { iterations_current_loop: -1, iterations: 2 }, expected: 0 },
    { name: 'NaN', input: { iterations_current_loop: NaN }, expected: 0 },
    { name: 'Infinity', input: { iterations_current_loop: Infinity }, expected: 0 },
    { name: 'legacy string', input: { iterations: '3' }, expected: 0 },
    { name: 'empty', input: {}, expected: 0 },
    { name: 'missing entry', input: undefined, expected: 0 },
]) {
    void test(`shared review-round reader ${name}`, () => {
        assert.equal(currentLoopReviewRounds(input as unknown as StatusJson['phases']['code_review']), expected);
    });
}

for (const scenario of ['reject-unstarted', 'admit-started', 'mixed-spec-gap'] as const) {
    void test(`reroute implement-entry bundle ${scenario}`, () => withTempDir('reroute-entry-bundle-', dir => {
        initGitRepo(dir);
        const worktreesRoot = path.join(dir, 'worktrees');
        const options: RerouteStatusOptions[] = scenario === 'mixed-spec-gap'
            ? [{ codeReview: { status: 'blocked', verdict: 'spec_gap' } }, implementEntryRows[2].options]
            : [implementEntryRows[scenario === 'admit-started' ? 0 : 1].options,
                scenario === 'admit-started' ? {} : { implement: { status: 'pending' }, codeReview: { status: 'pending', verdict: '', iterations_current_loop: 0, preflight_rejections_current_loop: 0 } }];
        const before = ['task-a', 'task-b'].map((id, index) => {
            const status = makeRerouteStatus(id, `task/${id}`, 0, options[index]);
            assert.equal(derivePhase(status), scenario === 'mixed-spec-gap' && index === 0 ? 'code_review' : scenario === 'admit-started' && index === 1 ? 'human_review' : 'implement');
            writeTaskStatus(path.join(dir, 'tasks'), id, status);
            writeTaskStatus(worktreeTasksRoot(worktreesRoot, id), id, status);
            writeSpec(path.join(worktreesRoot, id), id, scenario === 'mixed-spec-gap' ? '# Spec\n' : '# Spec\n\n## Amendment\n\nNew requirements.\n');
            return fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, id), id, 'status.json'));
        });
        const result = runReroute(dir, ['task-a', 'task-b'], false);
        if (scenario === 'admit-started') {
            assert.equal(result.status, 0, result.stderr);
            assert.match(result.stdout, /Rerouting: task-a: implement in_progress \(code_review pending\), task-b: human_review →/);
            for (const id of ['task-a', 'task-b']) {
                const updated = readStatus(worktreeTasksRoot(worktreesRoot, id), id) as unknown as StatusJson;
                assert.equal(updated.phases.implement?.status, 'pending');
                assert.equal(updated.phases.implement?.rerouted, true);
                assert.equal(updated.phases.implement?.reroute_count, 1);
                assert.equal(updated.phases.code_review?.status, 'pending');
                assert.equal(updated.phases.code_review?.verdict, '');
                assert.equal(updated.phases.code_review?.iterations_current_loop, 0);
                assert.equal(updated.phases.code_review?.preflight_rejections_current_loop, 0);
                assert.equal(derivePhase(updated as unknown as Record<string, unknown>), 'spec_review');
            }
        } else {
            assert.notEqual(result.status, 0);
            assert.match(result.stderr, scenario === 'mixed-spec-gap' ? /amendment required before reroute/ : /requires implementation to have begun/);
            for (const [index, id] of ['task-a', 'task-b'].entries()) {
                assert.match(result.stderr, new RegExp(id));
                assert.deepEqual(fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, id), id, 'status.json')), before[index]);
                if (scenario === 'mixed-spec-gap') assert.match(result.stderr, new RegExp(`${id}:[\\s\\S]*expected heading: ## Amendment`));
            }
        }
    }));
}

for (const scenario of ['admit', 'empty-branch', 'whitespace-branch', 'missing-branch', 'different-branch', 'missing-review', 'both-unstarted', 'single'] as const) {
    void test(`reroute shared-branch sibling ${scenario}`, () => withTempDir('reroute-shared-branch-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const ids = scenario === 'single' ? ['task-a'] : ['task-a', 'task-b'];
        const branchA = scenario === 'empty-branch' ? '' : scenario === 'whitespace-branch' ? '  ' : scenario === 'different-branch' ? 'task/other' : 'task/task-a';
        const before = new Map<string, Buffer>();
        for (const id of ids) {
            const status = makeRerouteStatus(id, id === 'task-a' ? branchA : 'task/task-a', scenario === 'both-unstarted' ? 1 : 0, {
                implement: { status: 'pending', rerouted: scenario === 'both-unstarted' },
                codeReview: { status: 'pending', verdict: '', iterations: 0, iterations_current_loop: id === 'task-b' && scenario !== 'both-unstarted' ? 1 : 0, preflight_rejections_current_loop: 0 },
                qa: { status: 'pending' },
            });
            assert.equal(derivePhase(status), 'implement');
            if (id === 'task-a' && scenario === 'missing-branch') delete status.branch;
            if (id === 'task-a' && scenario === 'missing-review') delete (status.phases as Record<string, unknown>).code_review;
            assert.equal(isRerouteAdmitted(status as unknown as StatusJson), id === 'task-b' && scenario !== 'both-unstarted');
            for (const root of [tasksRoot, worktreeTasksRoot(worktreesRoot, id)]) {
                writeTaskStatus(root, id, status);
                const statusPath = path.join(root, id, 'status.json');
                before.set(statusPath, fs.readFileSync(statusPath));
            }
            const spec = `# Spec\n\n## Design\n\n### Affected Files\n\n| File | Change |\n|---|---|\n| \`src/${id}.ts\` | distinct source |\n\n## Amendment\n\nNew requirements.\n`;
            writeSpec(dir, id, spec);
            writeSpec(path.join(worktreesRoot, id), id, spec);
        }
        const result = runReroute(dir, ids, false);
        if (scenario === 'admit') {
            assert.equal(result.status, 0, result.stderr);
            for (const id of ids) {
                const updated = readStatus(worktreeTasksRoot(worktreesRoot, id), id) as unknown as StatusJson;
                assert.equal(derivePhase(updated as unknown as Record<string, unknown>), 'spec_review');
                assert.equal(updated.phases.implement?.status, 'pending');
                assert.equal(updated.phases.implement?.rerouted, true);
                assert.equal(updated.phases.implement?.reroute_count, 1);
                assert.equal(updated.phases.code_review?.status, 'pending');
                assert.equal(updated.phases.code_review?.verdict, '');
                assert.equal(updated.phases.code_review?.iterations_current_loop, 0);
                assert.equal(updated.phases.code_review?.preflight_rejections_current_loop, 0);
                assert.ok(result.stdout.includes(`${id}: implement pending (code_review pending`), result.stdout);
            }
            const diffFiles = ['src/task-a.ts', 'src/task-b.ts'];
            const inputs = { diffFiles, handoffFilesByTask: new Map([['task-a', ['src/task-a.ts']], ['task-b', ['src/task-b.ts']]]) };
            assert.deepEqual(verifyHandoffAgainstDiffFromData(ids, inputs), []);
            assert.match(verifyHandoffAgainstDiffFromData(['task-b'], inputs).join('\n'), /src\/task-a\.ts/);
            const previousOverride = process.env.CANON_TASKS_DIR_OVERRIDE;
            process.env.CANON_TASKS_DIR_OVERRIDE = tasksRoot;
            try {
                const whole = buildAffectedFilesAllowlist(ids, { admittedDocs: [] });
                assert.deepEqual(verifyBaseDriftFromData(diffFiles, whole.paths, ids, whole.prefixes), []);
                const partial = buildAffectedFilesAllowlist(['task-b'], { admittedDocs: [] });
                assert.deepEqual(verifyBaseDriftFromData(diffFiles, partial.paths, ['task-b'], partial.prefixes), ['src/task-a.ts']);
            } finally {
                if (previousOverride === undefined) delete process.env.CANON_TASKS_DIR_OVERRIDE;
                else process.env.CANON_TASKS_DIR_OVERRIDE = previousOverride;
            }
        } else {
            assert.notEqual(result.status, 0);
            for (const [statusPath, bytes] of before) assert.deepEqual(fs.readFileSync(statusPath), bytes);
            if (scenario !== 'single') {
                assert.doesNotMatch(result.stderr, /split|separately|subset/i);
                if (scenario === 'both-unstarted') assert.match(result.stderr, /Qualifying: none\. Not qualifying: task-a, task-b/);
                else assert.match(result.stderr, /Qualifying: task-b\. Not qualifying: task-a/);
            }
        }
    }));
}

void test('rerouteFromHumanReview accepts and normalizes a mixed admitted-phase bundle', () => {
    withTempDir('reroute-preflight-mixed-admitted-bundle-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const statuses = {
            'task-a': makeRerouteStatus('task-a', 'task/task-a', 0, { qa: { status: 'pending' } }),
            'task-b': makeRerouteStatus('task-b', 'task/task-b'),
        };
        for (const [taskId, status] of Object.entries(statuses)) {
            writeTaskStatus(tasksRoot, taskId, status);
            writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
            writeSpec(path.join(worktreesRoot, taskId), taskId, '# Spec\n\n## Amendment\n\nAllowed.\n');
        }

        const result = runReroute(dir, Object.keys(statuses), false);

        assert.equal(result.status, 0, result.stderr);
        const updatedA = readStatus(worktreeTasksRoot(worktreesRoot, 'task-a'), 'task-a');
        const updatedB = readStatus(worktreeTasksRoot(worktreesRoot, 'task-b'), 'task-b');
        assert.equal(derivePhase(updatedA), 'spec_review');
        assert.equal(derivePhase(updatedB), 'spec_review');
        const banner = result.stdout.split('\n').find(line => line.includes('Rerouting:')) ?? '';
        assert.match(banner, /task-a: qa/);
        assert.match(banner, /task-b: human_review/);
    });
});

void test('rerouteFromHumanReview does not grant exemptions to a non-spec-gap bundle', () => {
    withTempDir('reroute-preflight-no-general-exemption-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        for (const taskId of ['task-a', 'task-b']) {
            const status = makeCodeReviewBlockedStatus(taskId, `task/${taskId}`, 'changes_requested');
            writeTaskStatus(tasksRoot, taskId, status);
            writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        }
        writeSpec(path.join(worktreesRoot, 'task-a'), 'task-a', '# Spec\n\n## Amendment\n\nOnly task A changed.\n');
        writeSpec(path.join(worktreesRoot, 'task-b'), 'task-b', '# Spec\n\nNo amendment.\n');
        const paths = ['task-a', 'task-b'].map(taskId => path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId, 'status.json'));
        const before = paths.map(statusPath => fs.readFileSync(statusPath, 'utf8'));

        const result = runReroute(dir, ['task-a', 'task-b'], false);

        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /task-b:/);
        paths.forEach((statusPath, index) => {
            const after = fs.readFileSync(statusPath, 'utf8');
            assert.equal(after, before[index]);
            assert.doesNotMatch(after, /reroute_exempt/);
        });
    });
});

void test('rerouteFromHumanReview never exempts an unamended spec_gap task', () => {
    withTempDir('reroute-preflight-unamended-gap-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const statuses = {
            'task-a': makeCodeReviewBlockedStatus('task-a', 'task/task-a', 'spec_gap'),
            'task-b': makeCodeReviewBlockedStatus('task-b', 'task/task-b', 'approved'),
        };
        for (const [taskId, status] of Object.entries(statuses)) {
            writeTaskStatus(tasksRoot, taskId, status);
            writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
            writeSpec(path.join(worktreesRoot, taskId), taskId, '# Spec\n\nNo amendment.\n');
        }
        const gapStatusPath = path.join(worktreeTasksRoot(worktreesRoot, 'task-a'), 'task-a', 'status.json');
        const gapBefore = fs.readFileSync(gapStatusPath, 'utf8');

        const result = runReroute(dir, ['task-a', 'task-b'], false);

        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /task-a:/);
        assert.doesNotMatch(result.stderr, /task-b:/);
        assert.equal(fs.readFileSync(gapStatusPath, 'utf8'), gapBefore);
        assert.doesNotMatch(gapBefore, /reroute_exempt/);
    });
});

void test('rerouteFromHumanReview requires an amendment for a non-blocked task carrying spec_gap', () => {
    withTempDir('reroute-preflight-non-blocked-gap-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const statuses = {
            'task-a': makeRerouteStatus('task-a', 'task/task-a', 0, {
                codeReview: { status: 'changes_requested', verdict: 'spec_gap' },
                qa: { status: 'pending' },
            }),
            'task-b': makeRerouteStatus('task-b', 'task/task-b', 0, {
                codeReview: { status: 'changes_requested', verdict: 'changes_requested' },
                qa: { status: 'pending' },
            }),
        };
        for (const [taskId, status] of Object.entries(statuses)) {
            writeTaskStatus(tasksRoot, taskId, status);
            writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        }
        writeSpec(path.join(worktreesRoot, 'task-a'), 'task-a', '# Spec\n\nNo amendment.\n');
        writeSpec(path.join(worktreesRoot, 'task-b'), 'task-b', '# Spec\n\n## Amendment\n\nSibling amendment.\n');
        const gapStatusPath = path.join(worktreeTasksRoot(worktreesRoot, 'task-a'), 'task-a', 'status.json');
        const gapBefore = fs.readFileSync(gapStatusPath, 'utf8');

        const result = runReroute(dir, ['task-a', 'task-b'], false);

        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /task-a:/);
        assert.doesNotMatch(result.stderr, /task-b:/);
        assert.equal(fs.readFileSync(gapStatusPath, 'utf8'), gapBefore);
        assert.doesNotMatch(gapBefore, /reroute_exempt/);
    });
});

void test('rerouteFromHumanReview keeps the amendment gate and --force behavior at qa', () => {
    withTempDir('reroute-preflight-qa-force-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const taskId = 'task-a';
        const status = makeRerouteStatus(taskId, `task/${taskId}`, 0, { qa: { status: 'in_progress' } });
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        writeSpec(path.join(worktreesRoot, taskId), taskId, '# Spec\n\nNo amendment.\n');
        const statusPath = path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId, 'status.json');
        const before = fs.readFileSync(statusPath, 'utf8');

        const rejected = runReroute(dir, [taskId], false);

        assert.notEqual(rejected.status, 0);
        assert.match(rejected.stderr, /task-a:[\s\S]*tasks\/task-a\/spec\.md/);
        assert.match(rejected.stderr, /required round: 1/);
        assert.match(rejected.stderr, /expected heading: ## Amendment/);
        assert.match(rejected.stderr, /reason: no `## Amendment` heading found/);
        assert.equal(fs.readFileSync(statusPath, 'utf8'), before);

        const forced = runReroute(dir, [taskId], true);

        assert.equal(forced.status, 0, forced.stderr);
        assert.match(forced.stderr, /--force bypass: task-a spec\.md missing required ## Amendment heading for round 1/);
        const updated = fs.readFileSync(statusPath, 'utf8');
        assert.doesNotMatch(updated, /reroute_exempt/);
    });
});

void test('rerouteFromHumanReview banner names the real entry state', () => {
    const runBannerCase = (prefix: string, status: Record<string, unknown>): string => withTempDir(prefix, dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const taskId = 'task-a';
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        writeSpec(path.join(worktreesRoot, taskId), taskId, '# Spec\n\n## Amendment\n\nAllowed.\n');
        const result = runReroute(dir, [taskId], false);
        assert.equal(result.status, 0, result.stderr);
        const banner = result.stdout.split('\n').find(line => line.includes('Rerouting:')) ?? '';
        const match = banner.match(/Rerouting: (.*?) →/);
        assert.ok(match, `missing reroute banner in stdout:\n${result.stdout}`);
        return match[1];
    });

    const codeReviewLabel = runBannerCase(
        'reroute-preflight-banner-code-review-',
        makeCodeReviewBlockedStatus('task-a', 'task/task-a', 'changes_requested'),
    );
    assert.match(codeReviewLabel, /code_review blocked \(changes_requested\)/);
    assert.doesNotMatch(codeReviewLabel, /human_review|spec_gap/);

    const humanReviewLabel = runBannerCase(
        'reroute-preflight-banner-human-review-',
        makeRerouteStatus('task-a', 'task/task-a'),
    );
    assert.match(humanReviewLabel, /human_review/);
    assert.doesNotMatch(humanReviewLabel, /code_review/);
});

void test('rerouteFromHumanReview reroutes mixed spec_gap bundle when only gap task is amended', () => {
    withTempDir('reroute-preflight-spec-gap-bundle-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const statuses = {
            'task-a': makeCodeReviewBlockedStatus('task-a', 'task/task-a', 'spec_gap'),
            'task-b': makeCodeReviewBlockedStatus('task-b', 'task/task-b', 'approved'),
        };
        for (const [taskId, status] of Object.entries(statuses)) {
            writeTaskStatus(tasksRoot, taskId, status);
            writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        }
        writeSpec(path.join(worktreesRoot, 'task-a'), 'task-a', '# Spec\n\n## Amendment\n\nBundle fix.\n');
        writeSpec(path.join(worktreesRoot, 'task-b'), 'task-b', '# Spec\n\nNo amendment needed for approved sibling.\n');

        const result = runReroute(dir, ['task-a', 'task-b'], false);

        assert.equal(result.status, 0, result.stderr);
        for (const taskId of ['task-a', 'task-b']) {
            const updated = readStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId) as {
                status?: string;
                phases?: {
                    implement?: { reroute_exempt?: boolean; reroute_exempt_prior_verdict?: string };
                    code_review?: {
                        status?: string;
                        verdict?: string;
                        iterations?: number;
                        iterations_current_loop?: number;
                        preflight_rejections_current_loop?: number;
                    };
                };
            };
            assert.equal(updated.status, 'spec_review');
            assert.equal(updated.phases?.code_review?.status, 'pending');
            assert.equal(updated.phases?.code_review?.verdict, '');
            assert.equal(updated.phases?.code_review?.iterations_current_loop, 0);
            assert.equal(updated.phases?.code_review?.iterations, 0);
            assert.equal(updated.phases?.code_review?.preflight_rejections_current_loop, 0);
            assert.equal(updated.phases?.implement?.reroute_exempt, taskId === 'task-b' ? true : undefined);
            assert.equal(updated.phases?.implement?.reroute_exempt_prior_verdict, taskId === 'task-b' ? 'approved' : undefined);
        }
    });
});

for (const priorVerdict of ['changes_requested', 'needs_re_review'] as const) {
    void test(`rerouteFromHumanReview preserves ${priorVerdict} verdict for exempt failing sibling`, () => {
        withTempDir(`reroute-preflight-failing-sibling-${priorVerdict}-`, dir => {
            initGitRepo(dir);
            const tasksRoot = path.join(dir, 'tasks');
            const worktreesRoot = path.join(dir, 'worktrees');
            const statuses = {
                'task-a': makeCodeReviewBlockedStatus('task-a', 'task/task-a', 'spec_gap'),
                'task-b': makeCodeReviewBlockedStatus('task-b', 'task/task-b', priorVerdict),
            };
            for (const [taskId, status] of Object.entries(statuses)) {
                writeTaskStatus(tasksRoot, taskId, status);
                writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
            }
            writeSpec(path.join(worktreesRoot, 'task-a'), 'task-a', '# Spec\n\n## Amendment\n\nBundle fix.\n');
            writeSpec(path.join(worktreesRoot, 'task-b'), 'task-b', '# Spec\n\nNo amendment needed for failing non-gap sibling.\n');

            const result = runReroute(dir, ['task-a', 'task-b'], false);

            assert.equal(result.status, 0, result.stderr);
            const updatedA = readStatus(worktreeTasksRoot(worktreesRoot, 'task-a'), 'task-a') as {
                phases?: { implement?: { reroute_exempt?: boolean; reroute_exempt_prior_verdict?: string } };
            };
            const updatedB = readStatus(worktreeTasksRoot(worktreesRoot, 'task-b'), 'task-b') as {
                status?: string;
                phases?: {
                    implement?: { reroute_exempt?: boolean; reroute_exempt_prior_verdict?: string };
                    code_review?: { status?: string; verdict?: string };
                };
            };
            assert.equal(updatedA.phases?.implement?.reroute_exempt, undefined);
            assert.equal(updatedA.phases?.implement?.reroute_exempt_prior_verdict, undefined);
            assert.equal(updatedB.status, 'spec_review');
            assert.equal(updatedB.phases?.implement?.reroute_exempt, true);
            assert.equal(updatedB.phases?.implement?.reroute_exempt_prior_verdict, priorVerdict);
            assert.equal(updatedB.phases?.code_review?.status, 'pending');
            assert.equal(updatedB.phases?.code_review?.verdict, '');
        });
    });
}

void test('reroute prompts locate the archive created for an exempt failing sibling', () => {
    withTempDir('reroute-preflight-exempt-archive-prompt-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const statuses = {
            'task-a': makeCodeReviewBlockedStatus('task-a', 'task/task-a', 'spec_gap'),
            'task-b': makeCodeReviewBlockedStatus('task-b', 'task/task-b', 'changes_requested'),
        };
        for (const [taskId, status] of Object.entries(statuses)) {
            writeTaskStatus(tasksRoot, taskId, status);
            writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        }
        writeSpec(path.join(worktreesRoot, 'task-a'), 'task-a', '# Spec\n\n## Amendment\n\nBundle fix.\n');
        writeSpec(path.join(worktreesRoot, 'task-b'), 'task-b', '# Spec\n\nNo amendment for exempt sibling.\n');
        const taskBDir = path.join(worktreeTasksRoot(worktreesRoot, 'task-b'), 'task-b');
        fs.writeFileSync(path.join(taskBDir, 'review-prior-2.md'), 'older two\n');
        fs.writeFileSync(path.join(taskBDir, 'review-prior-10.md'), 'older ten\n');
        writeReview(path.join(worktreesRoot, 'task-b'), 'task-b', '# Filled review\n\nfindings under test\n');

        const reroute = runReroute(dir, ['task-a', 'task-b'], false);
        assert.equal(reroute.status, 0, reroute.stderr);
        assert.match(fs.readFileSync(path.join(taskBDir, 'review-prior-11.md'), 'utf8'), /findings under test/);

        const prompts = renderReroutePrompts(dir, ['task-a', 'task-b']);
        for (const prompt of [prompts.specReview, prompts.implement]) {
            const taskBLine = prompt.split('\n').find(line => line.includes('`task-b`')) ?? '';
            assert.match(taskBLine, /tasks\/task-b\/review-prior-11\.md/);
            assert.doesNotMatch(taskBLine, /tasks\/task-b\/review-prior-10\.md/);
            assert.doesNotMatch(taskBLine, /tasks\/task-b\/review\.md(?:\s|$)/);
            assert.match(taskBLine, /remain binding/);
        }
    });
});

void test('rerouteFromHumanReview full-tier resets spec_review and plan, preserves monotonic counters, and clears stale spec_review session', () => {
    withTempDir('reroute-preflight-full-tier-reset-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const taskId = 'task-a';
        const status = makeRerouteStatus(taskId, 'task/task-a', 2, {
            taskSize: 'M',
            sessions: { author: 'author-id', claude_spec: 'legacy-author', spec_reviewer: 'spec-id', codex_spec_review: 'legacy-spec', implementer: 'implement-id', codex: 'legacy-implement', reviewer: 'review-id', claude_review: 'legacy-review' },
        });
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        writeSpec(path.join(worktreesRoot, taskId), taskId, [
            '# Spec',
            '',
            '## Amendment Round 3',
            '',
            'Round 3 amendment.',
            '',
        ].join('\n'));

        const result = runReroute(dir, [taskId], false);

        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stdout, /human_review → spec_review/);
        assert.match(result.stdout, /--step --expect spec_review/);
        const updated = readStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId) as {
            status?: string;
            sessions?: Record<string, string>;
            phases?: {
                spec_review?: {
                    status?: string;
                    verdict?: string;
                    iterations?: number;
                    iterations_current_loop?: number;
                    iterations_total?: number;
                    changes_requested_total?: number;
                    auto_block_count?: number;
                };
                plan?: { status?: string };
                implement?: { status?: string; rerouted?: boolean; reroute_count?: number };
            };
        };
        assert.equal(updated.status, 'spec_review');
        assert.equal(updated.phases?.spec_review?.status, 'pending');
        assert.equal(updated.phases?.spec_review?.verdict, '');
        assert.equal(updated.phases?.spec_review?.iterations_current_loop, 0);
        assert.equal(updated.phases?.spec_review?.iterations, 0);
        assert.equal(updated.phases?.spec_review?.iterations_total, 5);
        assert.equal(updated.phases?.spec_review?.changes_requested_total, 2);
        assert.equal(updated.phases?.spec_review?.auto_block_count, 1);
        assert.equal(updated.phases?.plan?.status, 'pending');
        assert.equal(updated.phases?.implement?.status, 'pending');
        assert.equal(updated.phases?.implement?.rerouted, true);
        assert.equal(updated.phases?.implement?.reroute_count, 3);
        assert.equal(updated.sessions?.codex_spec_review, undefined);
        assert.equal(updated.sessions?.claude_review, undefined);
        assert.equal(updated.sessions?.codex, 'legacy-implement');
        const expectedSessions: Record<string, string> = { author: 'author-id', claude_spec: 'legacy-author', spec_reviewer: 'spec-id', codex_spec_review: 'legacy-spec', implementer: 'implement-id', codex: 'legacy-implement', reviewer: 'review-id', claude_review: 'legacy-review' };
        delete expectedSessions.reviewer;
        delete expectedSessions.claude_review;
        delete expectedSessions.spec_reviewer;
        delete expectedSessions.codex_spec_review;
        assert.deepEqual(updated.sessions, expectedSessions);
    });
});

void test('rerouteFromHumanReview fast-tier leaves spec_review and plan untouched and resumes at implement', () => {
    withTempDir('reroute-preflight-fast-tier-reset-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const taskId = 'task-a';
        const status = makeRerouteStatus(taskId, 'task/task-a', 0, {
            taskSize: 'XS',
            delicate: false,
            sessions: { author: 'author-id', claude_spec: 'legacy-author', spec_reviewer: 'spec-id', codex_spec_review: 'legacy-spec', implementer: 'implement-id', codex: 'legacy-implement', reviewer: 'review-id', claude_review: 'legacy-review' },
        });
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        writeSpec(path.join(worktreesRoot, taskId), taskId, [
            '# Spec',
            '',
            '## Amendment',
            '',
            'Round 1 amendment.',
            '',
        ].join('\n'));

        const result = runReroute(dir, [taskId], false);

        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stdout, /human_review → implement/);
        assert.doesNotMatch(result.stdout, /--step --expect spec_review/);
        const updated = readStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId) as {
            status?: string;
            sessions?: Record<string, string>;
            phases?: {
                spec_review?: { status?: string; verdict?: string; iterations_current_loop?: number };
                plan?: { status?: string };
                implement?: { status?: string; rerouted?: boolean; reroute_count?: number };
            };
        };
        assert.equal(updated.status, 'implement');
        assert.equal(updated.phases?.spec_review?.status, 'done');
        assert.equal(updated.phases?.spec_review?.verdict, 'approved');
        assert.equal(updated.phases?.spec_review?.iterations_current_loop, 2);
        assert.equal(updated.phases?.plan?.status, 'done');
        assert.equal(updated.phases?.implement?.status, 'pending');
        assert.equal(updated.phases?.implement?.rerouted, true);
        assert.equal(updated.phases?.implement?.reroute_count, 1);
        assert.equal(updated.sessions?.codex_spec_review, 'legacy-spec');
        assert.equal(updated.sessions?.claude_review, undefined);
        const expectedSessions: Record<string, string> = { author: 'author-id', claude_spec: 'legacy-author', spec_reviewer: 'spec-id', codex_spec_review: 'legacy-spec', implementer: 'implement-id', codex: 'legacy-implement', reviewer: 'review-id', claude_review: 'legacy-review' };
        delete expectedSessions.reviewer;
        delete expectedSessions.claude_review;
        assert.deepEqual(updated.sessions, expectedSessions);
    });
});

void test('checkAndRoute blocks reroute amendment rejection to the human and resets the whole bundle to spec_review', () => {
    withTempDir('reroute-preflight-option-b-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const taskA = makeRerouteStatus('task-a', 'task/task-a', 1, {
            worktree: false,
            specReview: { status: 'done', verdict: 'changes_requested' },
            plan: { status: 'pending' },
            implement: { status: 'pending', rerouted: true },
        });
        const taskB = makeRerouteStatus('task-b', 'task/task-b', 2, {
            worktree: false,
            specReview: { status: 'done', verdict: 'approved' },
            plan: { status: 'pending' },
            implement: { status: 'pending', rerouted: true },
        });
        writeTaskStatus(tasksRoot, 'task-a', taskA);
        writeTaskStatus(tasksRoot, 'task-b', taskB);

        const result = runCheckAndRoute(dir, 'spec_review', ['task-a', 'task-b']);

        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stdout, /AMENDMENT REVIEW/);
        assert.match(result.stdout, /tasks\/task-a\/spec\.md/);
        assert.match(result.stdout, /tasks\/task-a\/spec-review\.md/);
        assert.doesNotMatch(result.stdout, /tasks\/task-b\/spec\.md/);
        assert.match(result.stdout, /canon run task-a task-b/);
        const updatedA = readStatus(tasksRoot, 'task-a') as { status?: string; phases?: { spec?: { status?: string }; spec_review?: { status?: string; verdict?: string } } };
        const updatedB = readStatus(tasksRoot, 'task-b') as { status?: string; phases?: { spec?: { status?: string }; spec_review?: { status?: string; verdict?: string } } };
        assert.equal(updatedA.status, 'spec_review');
        assert.equal(updatedB.status, 'spec_review');
        assert.equal(updatedA.phases?.spec?.status, 'done');
        assert.equal(updatedB.phases?.spec?.status, 'done');
        assert.equal(updatedA.phases?.spec_review?.status, 'pending');
        assert.equal(updatedB.phases?.spec_review?.status, 'pending');
        assert.equal(updatedA.phases?.spec_review?.verdict, '');
        assert.equal(updatedB.phases?.spec_review?.verdict, '');
    });
});

void test('checkAndRoute preserves non-reroute spec_review changes_requested routing back to spec', () => {
    withTempDir('reroute-preflight-non-reroute-spec-loop-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const taskId = 'task-a';
        const status = makeRerouteStatus(taskId, 'task/task-a', 0, {
            worktree: false,
            specReview: { status: 'done', verdict: 'changes_requested' },
            implement: { rerouted: undefined },
        });
        writeTaskStatus(tasksRoot, taskId, status);

        const result = runCheckAndRoute(dir, 'spec_review', [taskId]);

        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stdout, /routing back to spec/);
        const updated = readStatus(tasksRoot, taskId) as {
            status?: string;
            phases?: { spec?: { status?: string }; spec_review?: { status?: string } };
        };
        assert.equal(updated.status, 'spec');
        assert.equal(updated.phases?.spec?.status, 'pending');
        assert.equal(updated.phases?.spec_review?.status, 'pending');
    });
});

void test('checkAndRoute lets approved reroute spec_review flow through to plan without re-arming the spec gate', () => {
    withTempDir('reroute-preflight-approved-flow-through-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const taskId = 'task-a';
        const status = makeRerouteStatus(taskId, 'task/task-a', 1, {
            worktree: false,
            humanSpecGate: false,
            specReview: { status: 'done', verdict: 'approved' },
            plan: { status: 'pending' },
            implement: { status: 'pending', rerouted: true },
        });
        writeTaskStatus(tasksRoot, taskId, status);

        const result = runCheckAndRoute(dir, 'spec_review', [taskId]);

        assert.equal(result.status, 0, result.stderr);
        assert.doesNotMatch(result.stdout, /SPEC GATE/);
        const updated = readStatus(tasksRoot, taskId) as { phases?: { plan?: { status?: string } } };
        assert.equal(derivePhase(updated as Record<string, unknown>), 'plan');
        assert.equal(updated.phases?.plan?.status, 'pending');
    });
});

void test('checkAndRoute halts after approved full-tier reroute when the spec gate is re-armed', () => {
    withTempDir('reroute-preflight-approved-armed-gate-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const taskId = 'task-a';
        const status = makeRerouteStatus(taskId, 'task/task-a', 1, {
            worktree: false,
            humanSpecGate: true,
            specReview: { status: 'done', verdict: 'approved' },
            plan: { status: 'pending' },
            implement: { status: 'pending', rerouted: true },
        });
        writeTaskStatus(tasksRoot, taskId, status);
        const result = runCheckAndRoute(dir, 'spec_review', [taskId]);
        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stdout, /SPEC GATE — Human review required before planning\./);
        assert.equal((readStatus(tasksRoot, taskId) as { human_spec_gate?: boolean }).human_spec_gate, false);
    });
});

void test('checkAndRoute spec_gap block prints and stores audited full-bundle recovery commands', () => {
    withTempDir('reroute-preflight-spec-gap-message-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const taskA = makeRerouteStatus('task-a', 'task/task-a', 0, {
            worktree: false,
            codeReview: { status: 'done', verdict: 'spec_gap' },
            qa: { status: 'pending' },
        });
        const taskB = makeRerouteStatus('task-b', 'task/task-b', 0, {
            worktree: false,
            codeReview: { status: 'done', verdict: 'approved' },
            qa: { status: 'pending' },
        });
        writeTaskStatus(tasksRoot, 'task-a', taskA);
        writeTaskStatus(tasksRoot, 'task-b', taskB);

        const result = runCheckAndRoute(dir, 'code_review', ['task-a', 'task-b']);

        assert.equal(result.status, 2);
        const output = `${result.stdout}\n${result.stderr}`;
        assert.match(output, /canon run task-a task-b --reroute/);
        assert.match(output, /canon task accept task-a task-b code_review --reason/);
        assert.doesNotMatch(output, /code_review pending/);
        assert.doesNotMatch(output, /done approved/);
        for (const taskId of ['task-a', 'task-b']) {
            const status = readStatus(tasksRoot, taskId) as {
                phases?: { code_review?: { status?: string; verdict?: string } };
                escalations?: Array<{ reason?: string }>;
            };
            assert.equal(status.phases?.code_review?.status, 'blocked');
            const reason = status.escalations?.at(-1)?.reason ?? '';
            assert.match(reason, /canon run task-a task-b --reroute/);
            assert.match(reason, /canon task accept task-a task-b code_review --reason/);
            assert.doesNotMatch(reason, /code_review pending/);
            assert.doesNotMatch(reason, /done approved/);
        }
    });
});

void test('spec_review phase runs in REPO_ROOT on first pass and fresh in the worktree on reroute', () => {
    withTempDir('reroute-preflight-spec-review-cwd-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const binDir = path.join(dir, 'bin');
        writeFakeAgentBins(binDir);

        const firstPassCapture = path.join(dir, 'first-pass-capture.jsonl');
        const firstPassStatus = makeRerouteStatus('task-first', 'task/task-first', 0, {
            worktree: false,
            specReview: { status: 'pending', verdict: '' },
            plan: { status: 'pending' },
            implement: { status: 'pending' },
        });
        writeTaskStatus(tasksRoot, 'task-first', firstPassStatus);
        writeSpec(dir, 'task-first', '# Spec\n\n## Design\n\nFixture.\n');

        const firstPass = runMain(dir, ['--step', '--expect', 'spec_review', 'task-first'], {
            PATH: `${binDir}${path.delimiter}${process.env.PATH ?? ''}`,
            CODEX_MODEL_MINI: 'fixture-mini',
            FAKE_AGENT_CAPTURE: firstPassCapture,
            FAKE_CODEX_COMPLETE_SPEC_REVIEW_TASK: 'task-first',
        });

        assert.equal(firstPass.status, 0, firstPass.stderr);
        const firstPassCodex = readCapture(firstPassCapture)
            .find(entry => entry.name === 'codex' && entry.args[0] === 'exec');
        assert.equal(firstPassCodex ? fs.realpathSync(firstPassCodex.cwd) : '', fs.realpathSync(dir));
        assert.deepEqual(replaceCodexPrompt(firstPassCodex?.args ?? []), [
            'exec',
            '--json',
            '-c',
            'model_reasoning_effort=high',
            '--sandbox',
            'workspace-write',
            '<prompt>',
            '-m',
            'fixture-mini',
            '-C',
            fs.realpathSync(dir),
        ]);

        const worktreesRoot = path.join(dir, 'worktrees');
        const taskId = 'task-reroute';
        const rerouteStatus = makeRerouteStatus(taskId, 'task/task-reroute', 0, {
            taskSize: 'M',
            sessions: { codex_spec_review: 'old-root-session' },
        });
        writeTaskStatus(tasksRoot, taskId, rerouteStatus);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, rerouteStatus);
        writeSpec(path.join(worktreesRoot, taskId), taskId, '# Spec\n\n## Amendment\n\nFixture.\n');

        const reroute = runReroute(dir, [taskId], false);
        assert.equal(reroute.status, 0, reroute.stderr);
        assert.equal(
            fs.realpathSync(probeActiveCwd(dir, taskId)),
            fs.realpathSync(path.join(worktreesRoot, taskId)),
        );

        const rerouteCapture = path.join(dir, 'reroute-capture.jsonl');
        const rerouteStep = runMain(dir, ['--step', '--expect', 'spec_review', taskId], {
            PATH: `${binDir}${path.delimiter}${process.env.PATH ?? ''}`,
            FAKE_AGENT_CAPTURE: rerouteCapture,
            FAKE_CODEX_COMPLETE_SPEC_REVIEW_TASK: taskId,
        });

        assert.equal(rerouteStep.status, 0, rerouteStep.stderr);
        const rerouteCaptures = readCapture(rerouteCapture).filter(entry => entry.name === 'codex');
        const rerouteCodex = rerouteCaptures.find(entry => entry.args[0] === 'exec');
        assert.equal(
            rerouteCodex ? fs.realpathSync(rerouteCodex.cwd) : '',
            fs.realpathSync(path.join(worktreesRoot, taskId)),
            JSON.stringify(rerouteCaptures, null, 2),
        );
        assert.equal(rerouteCodex?.args.includes('resume'), false);
    });
});

void test('retryAgentForPhase uses worktree cwd for reroute spec_review and REPO_ROOT otherwise', () => {
    withTempDir('reroute-preflight-retry-cwd-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const binDir = path.join(dir, 'bin');
        const capturePath = path.join(dir, 'retry-capture.jsonl');
        writeFakeAgentBins(binDir);
        const taskId = 'task-a';
        const status = makeRerouteStatus(taskId, 'task/task-a', 1, {
            sessions: { codex_spec_review: 'retry-session' },
            specReview: { status: 'in_progress', verdict: '' },
            plan: { status: 'pending' },
            implement: { status: 'pending', rerouted: true },
        });
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        const retryEnv: NodeJS.ProcessEnv = {
            ...process.env,
            CANON_WORKTREES_ROOT: worktreesRoot,
            CODEX_MODEL_MINI: 'fixture-mini',
            PATH: `${binDir}${path.delimiter}${process.env.PATH ?? ''}`,
            FAKE_AGENT_CAPTURE: capturePath,
        };
        delete retryEnv.CANON_TASKS_DIR_OVERRIDE;

        const rerouteResult = spawnSync(process.execPath, [
            '--import',
            MD_LOADER,
            '--import',
            TSX_LOADER,
            '-e',
            [
                `import { retryAgentForPhase } from ${JSON.stringify(MAIN_URL)};`,
                `await retryAgentForPhase(${JSON.stringify(taskId)}, 'spec_review', 'fixture evidence');`,
            ].join('\n'),
        ], {
            cwd: dir,
            encoding: 'utf8',
            env: retryEnv,
        });
        assert.equal(rerouteResult.status, 0, rerouteResult.stderr);
        let captures = readCapture(capturePath).filter(entry => entry.name === 'codex');
        let latestCapture = captures.at(-1);
        assert.equal(
            latestCapture ? fs.realpathSync(latestCapture.cwd) : '',
            fs.realpathSync(path.join(worktreesRoot, taskId)),
        );
        assert.deepEqual(replaceCodexPrompt(latestCapture?.args ?? []), [
            'exec',
            'resume',
            'retry-session',
            '--json',
            '-c',
            'model_reasoning_effort=high',
            '-c',
            'sandbox_mode="workspace-write"',
            '<prompt>',
            '-m',
            'fixture-mini',
        ]);

        const nonRerouteStatus = readStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId) as {
            phases?: { implement?: Record<string, unknown> };
        };
        if (nonRerouteStatus.phases?.implement) {
            delete nonRerouteStatus.phases.implement.rerouted;
        }
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, nonRerouteStatus);

        const nonRerouteResult = spawnSync(process.execPath, [
            '--import',
            MD_LOADER,
            '--import',
            TSX_LOADER,
            '-e',
            [
                `import { retryAgentForPhase } from ${JSON.stringify(MAIN_URL)};`,
                `await retryAgentForPhase(${JSON.stringify(taskId)}, 'spec_review', 'fixture evidence');`,
            ].join('\n'),
        ], {
            cwd: dir,
            encoding: 'utf8',
            env: retryEnv,
        });
        assert.equal(nonRerouteResult.status, 0, nonRerouteResult.stderr);
        captures = readCapture(capturePath).filter(entry => entry.name === 'codex');
        latestCapture = captures.at(-1);
        assert.equal(latestCapture ? fs.realpathSync(latestCapture.cwd) : '', fs.realpathSync(dir));
    });
});

void test('rerouteFromHumanReview reports every failing task in a bundle', () => {
    withTempDir('reroute-preflight-bundle-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const taskIds = ['task-a', 'task-b', 'task-c'];
        for (const taskId of taskIds) {
            const status = makeRerouteStatus(taskId, `task/${taskId}`);
            writeTaskStatus(tasksRoot, taskId, status);
            writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
            // Each worktree spec lacks the amendment; pre-flight reads the active worktree.
            writeSpec(path.join(worktreesRoot, taskId), taskId, [
                '# Spec',
                '',
                '## Overview',
                '',
                `Task ${taskId} forgot to amend spec.md.`,
                '',
            ].join('\n'));
        }

        const before = taskIds.map(taskId => fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId, 'status.json'), 'utf8'));
        const result = runReroute(dir, taskIds, false);

        assert.notEqual(result.status, 0);
        for (const taskId of taskIds) {
            assert.match(result.stderr, new RegExp(taskId));
            assert.match(result.stderr, new RegExp(`tasks/${taskId}/spec\\.md`));
        }
        assert.match(result.stderr, /Bypass with --force if you have verified the lack of amendment is intentional\./);
        taskIds.forEach((taskId, index) => {
            assert.equal(fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, taskId), taskId, 'status.json'), 'utf8'), before[index]);
        });
    });
});

void test('rerouteFromHumanReview enforces the round-2 heading and accepts the strict round-2 form after amendment', () => {
    withTempDir('reroute-preflight-round-two-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const taskId = 'task-a';
        const status = makeRerouteStatus(taskId, 'task/task-a', 1);
        writeTaskStatus(tasksRoot, taskId, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        // Worktree spec only has the round-1 form; pre-flight requires Round 2.
        writeSpec(path.join(worktreesRoot, taskId), taskId, [
            '# Spec',
            '',
            '## Amendment',
            '',
            'Round 1 amendment only.',
            '',
        ].join('\n'));

        const first = runReroute(dir, [taskId], false);
        assert.notEqual(first.status, 0);
        assert.match(first.stderr, /expected heading: ## Amendment Round 2/);
        assert.match(first.stderr, /found `## Amendment`/);

        // Operator updates the worktree spec to the strict round-2 form; gate clears.
        writeSpec(path.join(worktreesRoot, taskId), taskId, [
            '# Spec',
            '',
            '## Amendment Round 2',
            '',
            'Round 2 amendment now present.',
            '',
        ].join('\n'));

        const second = runReroute(dir, [taskId], false);
        assert.equal(second.status, 0, second.stderr);
        const updated = readStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId) as {
            phases?: { implement?: { status?: string; rerouted?: boolean; reroute_count?: number } };
        };
        assert.equal(updated.phases?.implement?.status, 'pending');
        assert.equal(updated.phases?.implement?.rerouted, true);
        assert.equal(updated.phases?.implement?.reroute_count, 2);
    });
});

void test('rerouteFromHumanReview second spec_gap reroute requires round-2 headings for amended and previously exempt tasks', () => {
    withTempDir('reroute-preflight-mixed-round-two-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const statuses = {
            'task-a': makeCodeReviewBlockedStatus('task-a', 'task/task-a', 'spec_gap', {
                implement: { reroute_count: 1, rerouted: true },
            }),
            'task-b': makeCodeReviewBlockedStatus('task-b', 'task/task-b', 'spec_gap', {
                implement: { reroute_count: 1, rerouted: true, reroute_exempt: true },
            }),
        };
        for (const [taskId, status] of Object.entries(statuses)) {
            writeTaskStatus(tasksRoot, taskId, status);
            writeTaskStatus(worktreeTasksRoot(worktreesRoot, taskId), taskId, status);
        }
        writeSpec(path.join(worktreesRoot, 'task-a'), 'task-a', [
            '# Spec',
            '',
            '## Amendment',
            '',
            'Round 1 amendment only.',
            '',
        ].join('\n'));
        writeSpec(path.join(worktreesRoot, 'task-b'), 'task-b', [
            '# Spec',
            '',
            'No amendment headings have ever been added for task B.',
            '',
        ].join('\n'));
        const beforeA = fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, 'task-a'), 'task-a', 'status.json'), 'utf8');
        const beforeB = fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, 'task-b'), 'task-b', 'status.json'), 'utf8');

        const result = runReroute(dir, ['task-a', 'task-b'], false);

        assert.notEqual(result.status, 0);
        for (const taskId of ['task-a', 'task-b']) {
            assert.match(result.stderr, new RegExp(`${taskId}:[\\s\\S]*required round: 2[\\s\\S]*expected heading: ## Amendment Round 2`));
        }
        assert.match(result.stderr, /task-a:[\s\S]*found `## Amendment`/);
        assert.match(result.stderr, /task-b:[\s\S]*no `## Amendment Round 2` heading found/);
        assert.equal(fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, 'task-a'), 'task-a', 'status.json'), 'utf8'), beforeA);
        assert.equal(fs.readFileSync(path.join(worktreeTasksRoot(worktreesRoot, 'task-b'), 'task-b', 'status.json'), 'utf8'), beforeB);
    });
});

// ── Amendment 1: round-aware reroute evidence gates (P1/P2) ──────────────────

void test('sliceRerouteRoundSection matches only the round-specific section', () => {
    const has = (c: string, l: string, r: number): boolean => sliceRerouteRoundSection(c, l, r) !== null;
    // Round 1 = bare heading.
    assert.equal(has('## Amendment Review\n- [x] Approved', 'Amendment Review', 1), true);
    // Round 1 must reject an original review with no amendment-review section.
    assert.equal(has('## Verdict\n- [x] Approved\n', 'Amendment Review', 1), false);
    // Round 1 must reject a round-2-only heading (end-of-line anchor).
    assert.equal(has('## Amendment Review Round 2\n', 'Amendment Review', 1), false);
    // Round 2 matches "Round 2" and rejects round-1-only / round-3.
    assert.equal(has('## Amendment Review Round 2\n', 'Amendment Review', 2), true);
    assert.equal(has('## Amendment Review\n', 'Amendment Review', 2), false);
    assert.equal(has('## Amendment Review Round 3\n', 'Amendment Review', 2), false);
    // Single-line anchoring: bare round-1 heading + body text "Round 2" ≠ round 2.
    assert.equal(has('## Amendment Review\nRound 2 notes\n', 'Amendment Review', 2), false);
    // Tolerant of heading level and extra horizontal whitespace.
    assert.equal(has('###   Amendment   Review   Round   2  \n', 'Amendment Review', 2), true);
    // Reroute Plan label.
    assert.equal(has('## Reroute Plan\n### Delta\n', 'Reroute Plan', 1), true);
    assert.equal(has('## Reroute Plan Round 2\n', 'Reroute Plan', 2), true);
    assert.equal(has('## Reroute Plan\n', 'Reroute Plan', 2), false);

    // Returns ONLY the current round's section — excludes an earlier first-pass
    // verdict block above it (the basis for scoping the reroute verdict).
    const sr = '## Verdict\n- [x] **Approved**\n\n## Amendment Review\n- [x] **Changes requested**\n';
    const slice = sliceRerouteRoundSection(sr, 'Amendment Review', 1);
    assert.ok(slice !== null && slice.includes('Changes requested') && !slice.includes('## Verdict'));
    assert.equal(sliceRerouteRoundSection(sr, 'Amendment Review', 2), null);

    // A heading-like line inside a fenced code block must NOT truncate the section
    // before the verdict checkbox below it (P2 hardening).
    const fenced = '## Amendment Review\n```md\n## not a real heading\n```\n- [x] **Approved**\n';
    const fencedSlice = sliceRerouteRoundSection(fenced, 'Amendment Review', 1);
    assert.ok(fencedSlice !== null && fencedSlice.includes('- [x] **Approved**'));
    // A round heading that only appears inside a fence is not a real heading.
    assert.equal(sliceRerouteRoundSection('```\n## Amendment Review\n```\n', 'Amendment Review', 1), null);

    // A fenced block INSIDE an HTML comment must not corrupt comment/fence state.
    const cf = '## Amendment Review\n- [x] **Approved**\n<!--\n```\n## x\n```\n-->\n## Next\n- [x] **Changes requested**\n';
    const cfSlice = sliceRerouteRoundSection(cf, 'Amendment Review', 1);
    assert.ok(cfSlice !== null && cfSlice.includes('- [x] **Approved**') && !cfSlice.includes('Changes requested'));
});

void test('checkRerouteEvidence is the shared reroute-evidence invariant', () => {
    const reroute = (round?: number) => round === undefined
        ? { phases: { implement: { rerouted: true } } }
        : { phases: { implement: { rerouted: true, reroute_count: round } } };
    const firstPass = { phases: { implement: { rerouted: false, reroute_count: 0 } } };

    // Not a reroute → caller uses first-pass logic.
    assert.deepEqual(checkRerouteEvidence('spec_review', '## Amendment Review\n- [x] **Approved**\n', firstPass), { reroute: false });
    assert.deepEqual(
        checkRerouteEvidence('spec_review', '## Verdict\n- [x] **Approved**\n', {
            phases: { implement: { rerouted: true, reroute_count: 1, reroute_exempt: true } },
        }),
        { reroute: false },
    );
    assert.deepEqual(
        checkRerouteEvidence('plan', '# Plan\n\n## Steps\n1. unchanged\n', {
            phases: { implement: { rerouted: true, reroute_count: 1, reroute_exempt: true } },
        }),
        { reroute: false },
    );
    assert.deepEqual(
        checkRerouteEvidence('spec_review', '## Verdict\n- [x] **Approved**\n', {
            phases: {
                implement: {
                    rerouted: true,
                    reroute_count: 1,
                    reroute_exempt: true,
                    reroute_exempt_prior_verdict: 'changes_requested',
                },
            },
        }),
        { reroute: false },
    );

    // Reroute but reroute_count missing/invalid → fail closed (R4 P2).
    let r = checkRerouteEvidence('spec_review', '## Amendment Review\n- [x] **Approved**\n', reroute(undefined));
    assert.ok(r.reroute && !r.ok && /reroute_count/.test(r.reason));
    r = checkRerouteEvidence('plan', '## Reroute Plan\n', reroute(0));
    assert.ok(r.reroute && !r.ok);

    // A present-but-non-boolean `rerouted` is a corrupted reroute signal → fail
    // closed (must not silently fall back to first-pass).
    r = checkRerouteEvidence('spec_review', '## Amendment Review\n- [x] **Approved**\n', { phases: { implement: { rerouted: 'true' } } });
    assert.ok(r.reroute && !r.ok && /not a boolean/.test(r.reason));
    // A missing implement entry can't be a reroute (reroute implies implemented) →
    // first-pass, NOT fail-closed.
    assert.deepEqual(checkRerouteEvidence('plan', '## Reroute Plan\n', {}), { reroute: false });
    // code_review is never reroute-gated, even with a corrupt status.
    assert.deepEqual(checkRerouteEvidence('code_review', 'x', { phases: { implement: { rerouted: 'true' } } }), { reroute: false });

    // spec_review reroute: verdict scoped to the round section — a Changes
    // requested amendment below a stale Approved box yields changes_requested.
    r = checkRerouteEvidence('spec_review', '## Verdict\n- [x] **Approved**\n## Amendment Review\n- [x] **Changes requested**\n', reroute(1));
    assert.ok(r.reroute && r.ok && r.verdict === 'changes_requested');
    // Approved amendment → approved.
    r = checkRerouteEvidence('spec_review', '## Verdict\n- [x] **Approved**\n## Amendment Review\n- [x] **Approved**\n', reroute(1));
    assert.ok(r.reroute && r.ok && r.verdict === 'approved');
    // Missing amendment section → reject.
    r = checkRerouteEvidence('spec_review', '## Verdict\n- [x] **Approved**\n', reroute(1));
    assert.ok(r.reroute && !r.ok && /Amendment Review/.test(r.reason));
    // Section present, no checked box → reject.
    r = checkRerouteEvidence('spec_review', '## Amendment Review\n(no box)\n', reroute(1));
    assert.ok(r.reroute && !r.ok && /verdict box/.test(r.reason));

    // plan reroute: requires the round's Reroute Plan section, carries no verdict.
    r = checkRerouteEvidence('plan', '# Plan\n## Steps\n1. x\n## Reroute Plan\n- delta\n', reroute(1));
    assert.ok(r.reroute && r.ok && r.verdict === undefined);
    r = checkRerouteEvidence('plan', '# Plan\n## Steps\n1. x\n', reroute(1));
    assert.ok(r.reroute && !r.ok && /Reroute Plan/.test(r.reason));
    // round 2 needs the Round 2 heading; the stale round-1 section is insufficient.
    r = checkRerouteEvidence('plan', '## Reroute Plan\n- old\n', reroute(2));
    assert.ok(r.reroute && !r.ok);
    r = checkRerouteEvidence('plan', '## Reroute Plan\n- old\n## Reroute Plan Round 2\n- new\n', reroute(2));
    assert.ok(r.reroute && r.ok);

    // code_review is not reroute-gated by this helper.
    assert.deepEqual(checkRerouteEvidence('code_review', 'anything', reroute(1)), { reroute: false });
});

function runTryEvidenceAdvance(
    cwd: string,
    taskId: string,
    phase: string,
): { advanced: boolean; verdict?: string; note: string } {
    const env: NodeJS.ProcessEnv = {
        ...process.env,
        CANON_WORKTREES_ROOT: path.join(cwd, 'worktrees'),
    };
    delete env.CANON_TASKS_DIR_OVERRIDE;
    const result = spawnSync(process.execPath, [
        '--import', MD_LOADER,
        '--import', TSX_LOADER,
        '-e',
        [
            `import { tryEvidenceAdvance } from ${JSON.stringify(MAIN_URL)};`,
            `const r = tryEvidenceAdvance(${JSON.stringify(taskId)}, ${JSON.stringify(phase)});`,
            `process.stdout.write('RESULT:' + JSON.stringify(r));`,
        ].join('\n'),
    ], { cwd, encoding: 'utf8', env });
    const m = (result.stdout ?? '').match(/RESULT:(\{.*\})/);
    if (!m) throw new Error(`no tryEvidenceAdvance result; stdout=${result.stdout} stderr=${result.stderr}`);
    return JSON.parse(m[1]) as { advanced: boolean; verdict?: string; note: string };
}

void test('reroute spec_review evidence gate scopes the verdict to the current round amendment review (AC-15 / P1)', () => {
    withTempDir('reroute-evidence-', (dir) => {
        initGitRepo(dir);
        const taskId = 'evidence-sr';
        const status = makeRerouteStatus(taskId, 'task/evidence-sr', 1, {
            worktree: false,
            implement: { status: 'done', agent: 'codex', reroute_count: 1, rerouted: true },
            specReview: { status: 'pending' },
        });
        writeTaskStatus(path.join(dir, 'tasks'), taskId, status);
        const reviewPath = path.join(dir, 'tasks', taskId, 'spec-review.md');
        // Original approved review, no fresh "## Amendment Review" section → reject.
        const original = '# Spec Review\n\n## Verdict\n- [x] **Approved** — implementable as written\n';
        fs.writeFileSync(reviewPath, original);
        const stale = runTryEvidenceAdvance(dir, taskId, 'spec_review');
        assert.equal(stale.advanced, false, stale.note);
        assert.match(stale.note, /Amendment Review/);

        // The original approved box is still present, but the fresh amendment
        // review is Changes requested — the verdict must reflect the AMENDMENT,
        // not the stale original approval (the exact bug Codex's PR review caught).
        fs.writeFileSync(reviewPath, `${original}\n## Amendment Review\n- [x] **Changes requested** — amendment contradicts AC-3\n`);
        const cr = runTryEvidenceAdvance(dir, taskId, 'spec_review');
        assert.equal(cr.advanced, true, cr.note);
        assert.equal(cr.verdict, 'changes_requested', cr.note);

        // Amendment review approved → approved.
        fs.writeFileSync(reviewPath, `${original}\n## Amendment Review\n- [x] **Approved**\n`);
        const ok = runTryEvidenceAdvance(dir, taskId, 'spec_review');
        assert.equal(ok.advanced, true, ok.note);
        assert.equal(ok.verdict, 'approved', ok.note);

        // Amendment section present but no verdict box checked → reject.
        fs.writeFileSync(reviewPath, `${original}\n## Amendment Review\n(no verdict yet)\n`);
        const noVerdict = runTryEvidenceAdvance(dir, taskId, 'spec_review');
        assert.equal(noVerdict.advanced, false, noVerdict.note);
    });
});

void test('first-pass spec_review evidence gate still advances on a normal review (AC-15 regression)', () => {
    withTempDir('reroute-evidence-', (dir) => {
        initGitRepo(dir);
        const taskId = 'evidence-fp';
        const status = makeRerouteStatus(taskId, 'task/evidence-fp', 0, {
            worktree: false,
            implement: { status: 'pending', agent: 'codex' }, // rerouted falsy → first pass
            specReview: { status: 'pending' },
        });
        writeTaskStatus(path.join(dir, 'tasks'), taskId, status);
        fs.writeFileSync(path.join(dir, 'tasks', taskId, 'spec-review.md'),
            '# Spec Review\n\n## Verdict\n- [x] **Approved**\n');
        const r = runTryEvidenceAdvance(dir, taskId, 'spec_review');
        assert.equal(r.advanced, true, r.note);
    });
});

void test('reroute plan evidence gate rejects the stale original plan, accepts a fresh reroute plan (AC-16 / P2)', () => {
    withTempDir('reroute-evidence-', (dir) => {
        initGitRepo(dir);
        const taskId = 'evidence-plan';
        const status = makeRerouteStatus(taskId, 'task/evidence-plan', 1, {
            worktree: false,
            implement: { status: 'done', agent: 'codex', reroute_count: 1, rerouted: true },
            plan: { status: 'pending', agent: 'claude' },
        });
        writeTaskStatus(path.join(dir, 'tasks'), taskId, status);
        const planPath = path.join(dir, 'tasks', taskId, 'plan.md');
        fs.writeFileSync(planPath, '# Plan\n\n## Steps\n1. original step\n');
        const stale = runTryEvidenceAdvance(dir, taskId, 'plan');
        assert.equal(stale.advanced, false, stale.note);
        assert.match(stale.note, /Reroute Plan/);

        fs.appendFileSync(planPath, '\n## Reroute Plan\n### Delta\n- new step\n');
        const fresh = runTryEvidenceAdvance(dir, taskId, 'plan');
        assert.equal(fresh.advanced, true, fresh.note);
    });
});

for (const taskSize of ['XS', 'M'] as const) {
    void test(`reroute refuses an unreadable amendment scope before any state change (${taskSize})`, () => withTempDir('reroute-manifest-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const id = 'manifest-preflight';
        const sibling = 'manifest-clean';
        for (const taskId of [id, sibling]) {
            writeTaskStatus(tasksRoot, taskId, makeRerouteStatus(taskId, 'task/manifest', 0, { taskSize, worktree: false }));
            writeReview(dir, taskId, '# Review\n\nReal findings.\n');
        }
        const spec = (heading: string) => `${SPEC_MANIFEST}\n## Amendment\n\n${heading}\n\n| File | Change |\n|---|---|\n| \`b.ts\` | y |\n`;
        writeSpec(dir, id, spec('### Affected Files (amendment)'));
        writeSpec(dir, sibling, spec('### Affected Files'));
        const statusPath = path.join(tasksRoot, id, 'status.json');
        const before = fs.readFileSync(statusPath, 'utf8');

        const refused = runReroute(dir, [id, sibling], false);
        assert.notEqual(refused.status, 0);
        assert.match(refused.stderr, /Heading ### Affected Files \(amendment\) is not read as scope/);
        assert.match(refused.stderr, /canon run manifest-preflight manifest-clean --reroute/);
        assert.doesNotMatch(refused.stderr, /\[manifest-clean\]/);
        assert.equal(fs.readFileSync(statusPath, 'utf8'), before);
        assert.equal(fs.existsSync(path.join(tasksRoot, id, 'review-prior-1.md')), false);

        writeSpec(dir, id, spec('### Affected Files'));
        const accepted = runReroute(dir, [id, sibling], false);
        assert.equal(accepted.status, 0, accepted.stderr);
        assert.equal((readStatus(tasksRoot, id) as StatusJson).phases.implement?.reroute_count, 1);
    }));
}

void test('manifest lint follows fast-tier reroute to the active amendment spec', () => {
    withTempDir('manifest-reroute-', dir => {
        initGitRepo(dir);
        const tasksRoot = path.join(dir, 'tasks');
        const worktreesRoot = path.join(dir, 'worktrees');
        const id = 'manifest-reroute';
        const status = makeRerouteStatus(id, `task/${id}`, 0, { taskSize: 'XS', delicate: false });
        writeTaskStatus(tasksRoot, id, status);
        writeTaskStatus(worktreeTasksRoot(worktreesRoot, id), id, status);
        writeSpec(dir, id, '# Spec: clean main checkout\n');
        writeSpec(path.join(worktreesRoot, id), id, `${SPEC_MANIFEST}\n## Amendment\n### Affected Files\n| File | Change |\n|---|---|\n| \`a.ts\` | x || \`b.ts\` | y |\n`);
        const before = fs.readFileSync(path.join(tasksRoot, id, 'status.json'), 'utf8');
        const reroute = runReroute(dir, [id], true);
        assert.equal(reroute.status, 0, reroute.stderr);
        assert.match(reroute.stdout + reroute.stderr, /--force bypass: rerouting with Affected Files problems/);
        const updated = readStatus(worktreeTasksRoot(worktreesRoot, id), id) as StatusJson;
        assert.equal(updated.phases.implement?.status, 'pending');
        assert.equal(updated.phases.implement?.rerouted, true);
        assert.equal(updated.phases.plan?.status, 'done');
        const env: NodeJS.ProcessEnv = { ...process.env, CANON_WORKTREES_ROOT: worktreesRoot };
        delete env.CANON_TASKS_DIR_OVERRIDE;
        const result = spawnSync(process.execPath, ['--import', MD_LOADER, '--import', TSX_LOADER, '-e', `
import assert from 'node:assert/strict';
import { lintSpecManifestForTasks } from '${pathToFileURL(path.join(WORKTREE_ROOT, 'src/orchestrator/validation.ts')).href}';
const failures = lintSpecManifestForTasks(['${id}']);
assert.equal(failures.length, 1);
assert.equal(failures[0].issues[0].section, '## Amendment');
assert.equal(failures[0].issues[0].kind, 'fused-cells');
`], { cwd: dir, env, encoding: 'utf8' });
        assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
        assert.equal(fs.readFileSync(path.join(tasksRoot, id, 'status.json'), 'utf8'), before);
    });
});
