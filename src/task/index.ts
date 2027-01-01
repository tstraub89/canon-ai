import { parseProvider, resolveProviderSetting, resolveTaskRoles } from '../orchestrator/policy.js';
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { refreshCanonSnapshotAtPath } from '../orchestrator/canon-snapshot.js';
import { writeQualityLogForTask } from '../orchestrator/quality-log.js';
import { archivePriorReview, rescaffoldReview } from '../orchestrator/review-archive.js';
import {
    checkPhaseGate,
    parseDiffNameStatus,
    parseHandoffChangesRows,
    verifyHandoffAgainstDiffFromData,
} from '../orchestrator/validation.js';
import { filterGitIgnoredPaths, parsePorcelainEntries } from '../orchestrator/git.js';
import { assertManagedInvocationRoot, clearMismatchedSessions, clearSessionPair, deriveTopLevelStatus, effectiveWorktreesRoot, isOrphanedWorktreeState, isRerouteAdmitted, resolveTaskCwd, storedSessionBackend, taskDirForRepoRoot, validateBranchField } from '../orchestrator/state.js';
import { PIPELINE_TELEMETRY_FILES, withoutCanonNodeModulesLinks } from '../orchestrator/worktree.js';
import { PHASE_ORDER, type Phase, type PhaseEntry, type PhaseStatus, type StatusJson, type Verdict } from '../orchestrator/types.js';
import { isPlanCombined, PROVIDERS, SIZE_ORDER, type AgentBackendId, type TaskSize } from '../lib/pipeline-policy.js';
import { isInsideGitRepository, isTaskEntry, isValidTaskId, resolveProjectRoot, tasksDirOverride } from '../lib/project-root.js';
import { renderTaskTemplate, resolveTaskTemplateSource, tasksRoot, templatesRoot } from './templates.js';
import { handlePreScan, type ArgDeclaration } from '../lib/cli-args.js';

const RESET_CLEARS_SPEC_REVIEWER: Record<AgentBackendId, boolean> = { claude: true, codex: false, agy: false };
const VALID_PHASES = new Set<string>(PHASE_ORDER);
export const VALID_STATUSES = new Set<string>(['pending', 'in_progress', 'done', 'changes_requested', 'blocked']);
export const VALID_VERDICTS = new Set<string>(['approved', 'approved_with_nits', 'changes_requested', 'needs_re_review', 'spec_gap', 'sanctioned']);
const REVIEW_PHASES = new Set<string>(['spec_review', 'code_review']);
export const SETTABLE_FIELDS = ['title', 'task_size', 'delicate', 'worktree', 'base_branch', 'human_spec_gate', 'provider'] as const;
const SETTABLE_FIELD_SET = new Set<string>(SETTABLE_FIELDS);
const IMMUTABLE_FIELDS = new Set<string>(['id', 'created', 'updated']);
const REDIRECT_MESSAGES: Record<string, string> = {
    full_send: 'persisted in status.json until `canon run --reroute` clears it or arming the gate with `canon task set <id> human_spec_gate true` does. Use `canon run --full-send <id>` to enable it; the delicate-task guard requires `--force`.',
    status: 'derived from phase states. Use `canon task phase <id> <phase> <status>`.',
    branch: 'load-bearing git identity; retargeting it desyncs the worktree. Not settable via `canon task set`.',
    phases: 'nested orchestrator-owned state. Use `canon task phase`, `canon task reset-spec-review`, `canon task reset-code-review`, or `canon task accept` instead.',
    session_backends: `nested orchestrator-owned state. Use \`canon task set <id> provider <${PROVIDERS.join('|')}>\` to switch providers and clear incompatible sessions.`,
    sessions: 'nested orchestrator-owned state. Use `canon task phase`, `canon task reset-spec-review`, `canon task reset-code-review`, or `canon task accept` instead.',
    canon: 'nested orchestrator-owned state. `status.json.canon` is stamped by canon snapshot; use `CANON_UPSTREAM_REPO` to override the upstream slug, not `canon task set`.',
    escalations: 'nested orchestrator-owned state. Use `canon task phase`, `canon task reset-spec-review`, `canon task reset-code-review`, or `canon task accept` instead.',
};
export const ACCEPT_PHASES = ['implement', 'spec_review', 'code_review'] as const;
const BOOLEAN_VALUES = ['true', 'false'] as const;
export const TASK_SET_FIELD_VALUES: Readonly<Partial<Record<(typeof SETTABLE_FIELDS)[number], readonly string[]>>> = {
    provider: PROVIDERS, task_size: SIZE_ORDER, delicate: BOOLEAN_VALUES, worktree: BOOLEAN_VALUES, human_spec_gate: BOOLEAN_VALUES,
};

type GitResult = SpawnSyncReturns<string>;

function today(): string {
    return new Date().toISOString().slice(0, 10);
}

export const TASK_USAGE = [
    'Usage: canon task <subcommand> [args]', '', 'Subcommands:',
    '  new <TASK-ID> <title> [--base <branch>]   Create tasks/<id>/ from .canon/templates/',
    '  list                                      Show all tasks and their current phase',
    '  status <TASK-ID>                          Show full status.json detail',
    '  phase <TASK-ID> <phase> <status> [verdict] Update a phase and its derived status',
    '  accept <TASK-ID...> <phase> [--reason "<text>"] [--force]  Accept implementation or sanction a review',
    '  set <TASK-ID> <field> <value>              Set task metadata',
    '  reset-spec-review <TASK-ID>                Reset an auto-blocked spec review',
    '  reset-code-review <TASK-ID>                Reset an auto-blocked code review',
    '  post-merge-sync [<branch>]                 Reconcile local branch after a PR merge',
    '', "Run 'canon task <subcommand> --help' for details.",
].join('\n');
export const TASK_ARGS: ArgDeclaration = { command: 'task', usage: TASK_USAGE, booleanFlags: [], valueFlags: [] };
const noTaskFlags = { booleanFlags: [] as readonly string[], valueFlags: [] as readonly string[] };
export const TASK_SUBCOMMAND_ARGS: Readonly<Record<string, ArgDeclaration>> = {
    new: { command: 'task new', usage: 'Usage: canon task new <TASK-ID> <title> [--base <branch>]\n\nCreate a task directory from .canon/templates/. The base branch is auto-detected from the current checkout; --base overrides it.', booleanFlags: [], valueFlags: ['--base'], equalsValueFlags: ['--base'], freeTextSlots: [1] },
    list: { command: 'task list', usage: 'Usage: canon task list\n\nShow all tasks and their current phase.', ...noTaskFlags },
    status: { command: 'task status', usage: 'Usage: canon task status <TASK-ID>\n\nShow full status.json detail for a task.', ...noTaskFlags, completion: { positionals: [{ kind: 'taskId' }] } },
    phase: { command: 'task phase', usage: `Usage: canon task phase <TASK-ID> <phase> <status> [verdict]\n\nPhases: ${PHASE_ORDER.join(' | ')}\nPipeline phases (in order): ${PHASE_ORDER.join(' → ')}\nStatuses: ${[...VALID_STATUSES].join(' | ')}\nVerdicts: ${[...VALID_VERDICTS].join(' | ')}\n(verdict applies to spec_review and code_review only; sanctioned is written via canon task accept --reason)`, ...noTaskFlags, completion: { positionals: [{ kind: 'taskId' }, { kind: 'phase' }, { kind: 'phaseStatus' }, { kind: 'reviewVerdict' }] } },
    accept: { command: 'task accept', usage: 'Usage: canon task accept <TASK-ID...> <phase> [--reason "<text>"] [--force]\n\nAccept implement, or sanction spec_review/code_review with an audit reason. --reason is required for spec_review and code_review. --force bypasses the missing-verdict and dirty-tree guards.', booleanFlags: ['--force'], valueFlags: ['--reason'], completion: { positionals: [{ kind: 'taskId', variadic: true }, { kind: 'acceptPhase' }] } },
    set: { command: 'task set', usage: `Usage: canon task set <TASK-ID> <field> <value>\n\nSettable fields: ${SETTABLE_FIELDS.join(', ')}. Guarded fields redirect to canon task phase/reset/accept; immutable fields are refused.`, ...noTaskFlags, freeTextSlots: [2], completion: { positionals: [{ kind: 'taskId' }, { kind: 'settableField' }, { kind: 'fieldValue' }] } },
    'reset-spec-review': { command: 'task reset-spec-review', usage: 'Usage: canon task reset-spec-review <TASK-ID>\n\nClear state for a fresh spec-review pass after an auto-block. Zeroes iterations, clears verdict, returns a blocked plan to pending, archives prior spec-review.md.', ...noTaskFlags, completion: { positionals: [{ kind: 'taskId' }] } },
    'reset-code-review': { command: 'task reset-code-review', usage: 'Usage: canon task reset-code-review <TASK-ID>\n\nClear state for a fresh code-review pass after an auto-block. Zeroes loop counters, clears verdict, archives prior review.md.', ...noTaskFlags, completion: { positionals: [{ kind: 'taskId' }] } },
    'post-merge-sync': { command: 'task post-merge-sync', usage: 'Usage: canon task post-merge-sync [<branch>]\n\nAfter a PR merge lands, reconcile the local branch with origin. Hard-reset when only pipeline telemetry diverged; refuse when real unmerged work is present.', ...noTaskFlags },
};
function usage(): string { return TASK_USAGE; }

/** Prefix of the error `taskPhase` throws when a phase gate rejects the artifact; callers match on it. */
export const PHASE_GATE_ERROR_PREFIX = 'check-phase-gate:';

export function validateTaskId(id: string): void {
    if (isValidTaskId(id)) return;
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(id)) {
        throw new Error(`Error: invalid task ID '${id}'. Must be lowercase alphanumeric, hyphens, dots, or underscores. No slashes, spaces, or leading special characters.`);
    }
    if (id.includes('..')) {
        throw new Error(`Error: invalid task ID '${id}'. Must not contain '..'.`);
    }
    throw new Error(`Error: invalid task ID '${id}'. Must be a valid lowercase task ID.`);
}

function taskDirFromRoot(taskId: string, root: string = tasksRoot()): string {
    return path.join(root, taskId);
}

function taskDirForCwd(_cwd: string, taskId: string): string {
    const override = tasksDirOverride();
    // Explicit override check: the shared tasks dir must not replace worktree routing.
    return override ? path.join(override, taskId) : path.join(resolveTaskCwd(taskId), 'tasks', taskId);
}

function taskStatusFileForCwd(cwd: string, taskId: string): string {
    return path.join(taskDirForCwd(cwd, taskId), 'status.json');
}

function taskRootForGate(cwd: string): string {
    // Explicit override check: the shared tasks dir must not replace worktree routing.
    return tasksDirOverride() ?? path.join(cwd, 'tasks');
}

function readJsonFile<T>(filePath: string): T {
    try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Error: failed to read ${filePath}: ${message}`);
    }
}

function writeJsonAtomic(filePath: string, data: unknown): void {
    const tmpFile = `${filePath}.tmp`;
    fs.writeFileSync(tmpFile, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    fs.renameSync(tmpFile, filePath);
}

function writeStatusAtomic(filePath: string, status: StatusJson): void {
    status.status = deriveTopLevelStatus(status);
    writeJsonAtomic(filePath, status);
}

function runGit(args: string[], options: { cwd?: string; stdio?: 'pipe' | 'inherit' } = {}): GitResult {
    if (options.stdio === 'inherit') {
        return spawnSync('git', args, {
            cwd: options.cwd ?? process.cwd(),
            encoding: 'utf8',
            stdio: 'inherit',
        });
    }
    return spawnSync('git', args, {
        cwd: options.cwd ?? process.cwd(),
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
    });
}

function git(args: string[], options: { cwd?: string } = {}): string {
    const result = runGit(args, options);
    if (result.error) {
        throw new Error(result.error.message);
    }
    if (result.status !== 0) {
        throw new Error((result.stderr ?? '').trim() || `git ${args.join(' ')} failed`);
    }
    return (result.stdout ?? '').trim();
}

function gitOk(args: string[], options: { cwd?: string } = {}): boolean {
    const result = runGit(args, options);
    return !result.error && result.status === 0;
}

function currentBranchOrEmpty(cwd?: string): string {
    const result = runGit(['branch', '--show-current'], { cwd });
    if (result.error || result.status !== 0) return '';
    return (result.stdout ?? '').trim();
}

/** The remote default branch (`origin/HEAD` → `main`), or '' when it can't be resolved. */
function remoteDefaultBranchOrEmpty(cwd?: string): string {
    const result = runGit(['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'], { cwd });
    if (result.error || result.status !== 0) return '';
    return (result.stdout ?? '').trim().replace(/^origin\//, '');
}

function listTemplateFiles(root: string = templatesRoot()): string[] {
    if (!fs.existsSync(root)) {
        throw new Error(`Error: templates directory not found at ${root}`);
    }
    return fs.readdirSync(root)
        .filter(name => name.endsWith('.md') || name.endsWith('.json'))
        .sort();
}

function printCreatedTask(taskId: string, taskDir: string, displayTaskDir: string, baseBranch: string): void {
    console.log(`Created task: ${displayTaskDir}`);
    console.log('Files:');
    for (const file of fs.readdirSync(taskDir).sort()) {
        console.log(file);
    }
    console.log('');
    console.log(`Next: Write the spec in ${displayTaskDir}/spec.md`);
    console.log('');
    console.log(`  Defaults: task_size=M, delicate=false, human_spec_gate=true, base_branch=${baseBranch}`);
    console.log(`  Adjust with: canon task set ${taskId} <field> <value>`);
}

export function parseTaskNewArgs(args: readonly string[]): { id: string; title: string; baseBranch: string } {
    let id = '';
    let title = '';
    let baseBranch = '';

    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i] ?? '';
        if (arg === '--base') {
            const next = args[i + 1];
            if (!next) throw new Error('--base requires a branch name');
            baseBranch = next;
            i += 1;
        } else if (arg.startsWith('--base=')) {
            baseBranch = arg.slice('--base='.length);
        } else if (!id) {
            id = arg;
        } else if (!title) {
            title = arg;
        } else {
            throw new Error(`Error: unexpected argument '${arg}'.`);
        }
    }

    if (!id || !title) {
        throw new Error('Error: usage: canon task new <TASK-ID> <title> [--base <branch>]');
    }
    return { id, title, baseBranch };
}

export function taskNew(args: string[]): void {
    const provider = resolveProviderSetting();
    const { id, title, baseBranch: parsedBaseBranch } = parseTaskNewArgs(args);
    let baseBranch = parsedBaseBranch;
    validateTaskId(id);
    if (title.includes('\n')) {
        throw new Error('Error: title must be single-line (no embedded newlines).');
    }

    const projectRoot = resolveProjectRoot();
    const root = tasksRoot(projectRoot);
    const taskDir = taskDirFromRoot(id, root);
    const displayTaskDir = path.relative(safeRealpath(process.cwd()), safeRealpath(taskDir)) || '.';
    if (fs.existsSync(taskDir)) {
        throw new Error(`Error: Task directory ${displayTaskDir} already exists.`);
    }

    const templateRoot = templatesRoot(projectRoot);
    const templateFiles = listTemplateFiles(templateRoot);

    let implicitBaseWarning = '';
    if (!baseBranch) {
        baseBranch = currentBranchOrEmpty(projectRoot) || 'main';
        const defaultBranch = remoteDefaultBranchOrEmpty(projectRoot);
        if (defaultBranch && defaultBranch !== baseBranch) {
            implicitBaseWarning = `Warning: base_branch=${baseBranch} was taken from the current branch, not the default branch (${defaultBranch}).\n`
                + `  If that's unintended: canon task set ${id} base_branch ${defaultBranch}  (or pass --base <branch> to canon task new)`;
        }
    }

    fs.mkdirSync(taskDir, { recursive: true });
    for (const basename of templateFiles) {
        // listTemplateFiles guarantees the managed template exists, so the
        // resolver only ever returns null for a race with a concurrent delete.
        const source = resolveTaskTemplateSource(basename, projectRoot) ?? path.join(templateRoot, basename);
        fs.writeFileSync(path.join(taskDir, basename), renderTaskTemplate(source, id, title), 'utf8');
    }

    const statusPath = path.join(taskDir, 'status.json');
    const status = readJsonFile<StatusJson>(statusPath);
    status.id = id;
    status.title = title;
    status.created = today();
    status.updated = today();
    status.base_branch = baseBranch;
    status.provider = provider;
    writeStatusAtomic(statusPath, status);

    try {
        refreshCanonSnapshotAtPath(statusPath);
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`Warning: created task without canon snapshot refresh: ${message}`);
    }

    printCreatedTask(id, taskDir, displayTaskDir, baseBranch);
    if (implicitBaseWarning) console.error(`\n${implicitBaseWarning}`);
}

function derivePhase(status: StatusJson): string {
    return deriveTopLevelStatus(status);
}

export function taskList(): void {
    const root = tasksRoot();
    if (!fs.existsSync(root)) {
        console.log('No tasks found.');
        return;
    }
    const rows: Array<{ id: string; title: string; phase: string }> = [];
    // Track invalid tasks so we can exit non-zero — one malformed status.json
    // should not crash the entire listing (issue #83), but the operator
    // shouldn't be left thinking everything is fine either.
    let invalidCount = 0;
    for (const entry of fs.readdirSync(root).sort()) {
        if (!isTaskEntry(root, entry)) continue;
        // Detect orphan-worktree state BEFORE taskDirForCwd → resolveTaskCwd,
        // which die()s on this state and aborts the entire listing —
        // regressing the issue #83 graceful-degradation contract.
        if (isOrphanedWorktreeState(entry)) {
            invalidCount += 1;
            let title = '(untitled)';
            try {
                const frozen = readJsonFile<StatusJson>(path.join(taskDirForRepoRoot(entry), 'status.json'));
                title = frozen.title ?? title;
            } catch {
                // fall through — render the row with the default title
            }
            rows.push({
                id: entry,
                title,
                phase: `INVALID: worktree missing — restore ${path.join(effectiveWorktreesRoot(), entry)} or archive the task`,
            });
            continue;
        }
        const statusPath = path.join(taskDirForCwd(process.cwd(), entry), 'status.json');
        if (!fs.existsSync(statusPath)) continue;
        try {
            const status = readJsonFile<StatusJson>(statusPath);
            // `derivePhase` reads `status.phases[...].status` and crashes if
            // `phases` is missing — easy to hit with hand-written or imported
            // status.json shapes. Wrap so a single bad row degrades gracefully.
            const phase = derivePhase(status);
            rows.push({
                id: entry,
                title: status.title ?? '(untitled)',
                phase,
            });
        } catch (error) {
            invalidCount += 1;
            const message = error instanceof Error ? error.message : String(error);
            rows.push({
                id: entry,
                title: '(invalid status.json)',
                phase: `INVALID: ${message}`,
            });
        }
    }

    if (rows.length === 0) {
        console.log('No tasks found.');
        return;
    }

    console.log(`${'TASK'.padEnd(25)} ${'TITLE'.padEnd(40)} CURRENT PHASE`);
    console.log(`${'----'.padEnd(25)} ${'-----'.padEnd(40)} -------------`);
    for (const row of rows) {
        console.log(`${row.id.padEnd(25)} ${row.title.padEnd(40)} ${row.phase}`);
    }
    if (invalidCount > 0) {
        throw new Error(`${invalidCount} task(s) had invalid status.json — see INVALID: rows above. Ask the human to repair the malformed status.json files or remove the task dir.`);
    }
}

export function taskStatus(id: string): void {
    if (!id) throw new Error('Task ID required');
    validateTaskId(id);
    const cwd = resolveTaskCwd(id);
    const statusPath = taskStatusFileForCwd(cwd, id);
    if (!fs.existsSync(statusPath)) {
        throw new Error(`Error: No status.json found for task ${id}`);
    }
    const status = readJsonFile<unknown>(statusPath);
    console.log(JSON.stringify(status, null, 2));
}

export function assertValidPhase(phase: string): asserts phase is Phase {
    if (!VALID_PHASES.has(phase)) {
        throw new Error(`Error: invalid phase '${phase}'. Must be one of: ${PHASE_ORDER.join(', ')}`);
    }
}

export function assertValidStatus(status: string): asserts status is PhaseStatus {
    if (!VALID_STATUSES.has(status)) {
        throw new Error(`Error: invalid status '${status}'. Must be one of: pending, in_progress, done, changes_requested, blocked`);
    }
}

export function assertValidVerdict(phase: Phase, verdict: string | undefined): asserts verdict is Verdict | undefined {
    if (!verdict) return;
    if (!REVIEW_PHASES.has(phase)) {
        throw new Error('Error: verdict is only valid for spec_review and code_review phases');
    }
    if (!VALID_VERDICTS.has(verdict)) {
        throw new Error(`Error: invalid verdict '${verdict}'. Must be one of: approved, approved_with_nits, changes_requested, needs_re_review, spec_gap, sanctioned`);
    }
    // spec_gap is a code_review-only verdict: it means "the implementation is
    // correct but the spec is wrong," which halts for human amendment. On
    // spec_review the equivalent outcome is changes_requested. Accepting
    // spec_gap on spec_review would slip past checkAndRoute's spec_review case
    // (which only blocks on changes_requested) and silently advance instead of
    // halting. Reject it at the boundary.
    if (verdict === 'spec_gap' && phase !== 'code_review') {
        throw new Error(`Error: verdict 'spec_gap' is only valid for the code_review phase, not '${phase}'.`);
    }
    if (verdict === 'sanctioned') {
        throw new Error(
            `Error: verdict 'sanctioned' cannot be set via \`canon task phase\`. ` +
            `Use \`canon task accept <id> ${phase} --reason "<why>"\` instead so operator_accepted audit fields and notes.md are written.`
        );
    }
}

function priorIncompletePhases(status: StatusJson, phase: Phase): Phase[] {
    const index = PHASE_ORDER.indexOf(phase);
    if (index <= 0) return [];
    return PHASE_ORDER.slice(0, index).filter(prior => (status.phases[prior]?.status ?? 'pending') !== 'done');
}

function ensurePhaseEntry(status: StatusJson, phase: Phase): PhaseEntry {
    const existing = status.phases[phase];
    if (existing) return existing;
    const next: PhaseEntry = { status: 'pending', agent: '' };
    status.phases[phase] = next;
    return next;
}

function updateReviewCounters(entry: PhaseEntry, verdict: Verdict | undefined): void {
    entry.iterations_current_loop ??= entry.iterations ?? 0;
    entry.iterations_total ??= entry.iterations ?? 0;
    entry.changes_requested_total ??= 0;
    entry.auto_block_count ??= 0;

    if (verdict === 'changes_requested' || verdict === 'needs_re_review') {
        entry.iterations_current_loop += 1;
        entry.iterations_total += 1;
        entry.changes_requested_total += 1;
        entry.iterations = entry.iterations_current_loop;
        // A real review verdict ends the current pre-flight streak — the
        // handoff was good enough to actually be reviewed.
        entry.preflight_rejections_current_loop = 0;
    } else if (verdict === 'approved' || verdict === 'approved_with_nits' || verdict === 'spec_gap') {
        entry.iterations_total += 1;
        entry.iterations_current_loop = 0;
        entry.iterations = 0;
        // A real review approval ends the current pre-flight streak — the
        // handoff was good enough to actually be reviewed.
        entry.preflight_rejections_current_loop = 0;
    }
}

export function taskPhase(id: string, phaseArg: string, statusArg: string, verdictArg?: string): void {
    if (!id) throw new Error('Task ID required');
    if (!phaseArg) throw new Error('Phase required (spec, spec_review, plan, implement, code_review, qa, human_review)');
    if (!statusArg) throw new Error('Status required (pending, in_progress, done, changes_requested, blocked)');
    validateTaskId(id);
    assertValidPhase(phaseArg);
    assertValidStatus(statusArg);
    assertValidVerdict(phaseArg, verdictArg);

    const taskCwd = resolveTaskCwd(id);
    const statusPath = taskStatusFileForCwd(taskCwd, id);
    if (!fs.existsSync(statusPath)) {
        throw new Error(`Error: No status.json found for task ${id} (looked in ${taskDirForCwd(taskCwd, id)}/)`);
    }

    const status = readJsonFile<StatusJson>(statusPath);
    if (statusArg !== 'pending') {
        const blocked = priorIncompletePhases(status, phaseArg);
        if (blocked.length > 0) {
            throw new Error(`Error: cannot mark ${phaseArg} as ${statusArg} — prior phases not done: ${blocked.join(',')}`);
        }
    }

    if (statusArg === 'done' && !process.env.CANON_SKIP_PHASE_GATE) {
        const result = checkPhaseGate(id, phaseArg, verdictArg, taskRootForGate(taskCwd));
        if (!result.ok) {
            throw new Error(
                `${PHASE_GATE_ERROR_PREFIX} ${result.reason}\n` +
                `  Resolution: either fix the artifact (most common) or, for a known-template case, do not advance the phase to 'done'.`,
            );
        }
    }

    const entry = ensurePhaseEntry(status, phaseArg);
    const previousStatus = entry.status;
    entry.status = statusArg;
    status.updated = today();
    // Clear a stale verdict when resetting a review phase to pending — the
    // next review round will re-derive it from a fresh review artifact.
    if (statusArg === 'pending' && Object.hasOwn(entry, 'verdict')) {
        entry.verdict = '';
    }
    if (verdictArg && Object.hasOwn(entry, 'verdict')) {
        entry.verdict = verdictArg;
    }
    if (REVIEW_PHASES.has(phaseArg)) {
        updateReviewCounters(entry, verdictArg);
    }
    // Any manual reopen of an operator-accepted phase invalidates the prior
    // accept. For implement, the accepted SHA belongs to a discarded iteration;
    // for review phases, a stale sanction must not mask the next agent verdict.
    if (
        (phaseArg === 'implement' || phaseArg === 'spec_review' || phaseArg === 'code_review') &&
        previousStatus === 'done' &&
        statusArg !== 'done'
    ) {
        delete entry.operator_accepted;
        delete entry.operator_accepted_sha;
        delete entry.operator_accepted_at;
    }
    writeStatusAtomic(statusPath, status);
    if (phaseArg === 'qa' && statusArg === 'done') {
        writeQualityLogForTask(
            id,
            taskCwd,
            path.join(taskDirForCwd(taskCwd, id), 'done.md'),
            status,
        );
    }

    if (verdictArg) {
        console.log(`Updated ${id}: ${phaseArg} → ${statusArg} (verdict: ${verdictArg})`);
    } else {
        console.log(`Updated ${id}: ${phaseArg} → ${statusArg}`);
    }
}

/**
 * Marks a review phase done with verdict `changes_requested` due to an
 * orchestrator-side pre-flight rejection — NOT a real reviewer round.
 *
 * Pre-flight rejection happens before the reviewer agent is invoked (e.g.,
 * code_review rejects a handoff with malformed Validation Outcomes rows).
 * Counting it as a Claude review round caused a silent-skip bug: the next
 * code_review run saw `iterations_current_loop > 0` and was issued the
 * round-N prompt, which explicitly says "Stage 1 AC table already passed in
 * round 1, do not redo it." But round 1 was just the orchestrator gate — the
 * AC table had never been filled. Result: tasks that hit a pre-flight
 * rejection shipped without a proper Claude Stage 1 + Stage 2 review of the
 * source diff.
 *
 * Fix: this function bumps `changes_requested_total` (so the rejection is
 * still visible in telemetry) but leaves `iterations_current_loop`,
 * `iterations_total`, and the `iterations` alias untouched. The next
 * reviewer invocation sees the loop counter at 0 and gets the Round-1
 * prompt with full Stage 1 + Stage 2 framing.
 */
export function taskPhasePreflightRejected(id: string, phaseArg: string): void {
    if (!id) throw new Error('Task ID required');
    if (!phaseArg) throw new Error('Phase required');
    validateTaskId(id);
    assertValidPhase(phaseArg);
    if (!REVIEW_PHASES.has(phaseArg)) {
        throw new Error(`taskPhasePreflightRejected: phase '${phaseArg}' is not a review phase; only ${[...REVIEW_PHASES].join(', ')} support pre-flight rejection.`);
    }

    const taskCwd = resolveTaskCwd(id);
    const statusPath = taskStatusFileForCwd(taskCwd, id);
    if (!fs.existsSync(statusPath)) {
        throw new Error(`Error: No status.json found for task ${id} (looked in ${taskDirForCwd(taskCwd, id)}/)`);
    }

    const status = readJsonFile<StatusJson>(statusPath);
    const entry = ensurePhaseEntry(status, phaseArg);
    entry.status = 'done';
    entry.verdict = 'changes_requested';

    // Seed the cumulative counter shape from the legacy `iterations` alias
    // before mutating anything. Mirrors `updateReviewCounters` to keep schema
    // consistent across paths. Without this, legacy status files where only
    // `iterations` is populated would have `iterations_current_loop` left
    // undefined, and `buildPipelineState`'s fallback chain (iterations_current_loop
    // → iterations → 0) would still see the legacy value as the canonical
    // counter — recreating the round-N prompt bug we're trying to prevent.
    // (Codex P2 finding on the initial fix.)
    entry.iterations_current_loop ??= entry.iterations ?? 0;
    entry.iterations_total ??= entry.iterations ?? 0;
    entry.changes_requested_total ??= 0;
    entry.preflight_rejections_current_loop ??= 0;
    entry.preflight_rejections_total ??= 0;
    entry.auto_block_count ??= 0;

    // Bump changes_requested_total (cumulative signal) and the per-loop
    // pre-flight counter (watched by the review-loop auto-block). Do NOT
    // touch iterations_current_loop / iterations_total / iterations — those
    // track real reviewer rounds and drive round-N prompt selection.
    entry.changes_requested_total += 1;
    entry.preflight_rejections_current_loop += 1;
    entry.preflight_rejections_total += 1;

    status.updated = today();
    status.status = deriveTopLevelStatus(status);
    writeStatusAtomic(statusPath, status);

    console.log(`Updated ${id}: ${phaseArg} → done (verdict: changes_requested, pre-flight; iteration counters preserved)`);
}

/**
 * Marks a phase done AND flags it as operator-accepted so the orchestrator's
 * post-phase dispatch (e.g. autoCommitCode for implement) early-returns
 * without running its own validation. Required because canon's normal
 * dispatch assumes "uncommitted work + handoff describes it" and there is
 * no path through it once the operator has manually committed and pushed
 * past a transient failure.
 *
 * Today this is implement-only; the helper validates the phase argument so
 * future phases (qa accept? code_review accept?) can be added the same way.
 *
 * Guards: (1) base branch on origin is reachable and the task branch's
 * `baseRef..HEAD` is non-empty (we won't accept zero work as "done"),
 * (2) `git status` reports a clean tree (no surprise uncommitted work that
 * would silently be skipped), (3) every handoff path is either in
 * `baseRef..HEAD` or absent from the worktree (matching autoCommitCode's
 * own coverage rule). Bypass the guards with `--force` when recovering from
 * a fundamentally broken state.
 */
export function taskAccept(ids: readonly string[], phaseArg: string, options: { force?: boolean; reason?: string } = {}): void {
    if (ids.length === 0) throw new Error('Error: usage: canon task accept <TASK-ID...> <phase> [--reason "<text>"] [--force]');
    if (!phaseArg) throw new Error('Error: phase required (implement, spec_review, or code_review)');
    for (const id of ids) validateTaskId(id);
    assertValidPhase(phaseArg);

    if (!(ACCEPT_PHASES as readonly string[]).includes(phaseArg)) {
        throw new Error(
            `Error: 'canon task accept' supports implement, spec_review, and code_review phases. ` +
            `Got '${phaseArg}'. For other phases use \`canon task phase <id> ${phaseArg} done [verdict]\`.`
        );
    }

    type TaskCtx = {
        id: string;
        taskCwd: string;
        statusPath: string;
        status: StatusJson;
    };

    const ctxByTask = new Map<string, TaskCtx>();
    for (const id of ids) {
        const taskCwd = resolveTaskCwd(id);
        const statusPath = taskStatusFileForCwd(taskCwd, id);
        if (!fs.existsSync(statusPath)) {
            throw new Error(`Error: No status.json found for task ${id} (looked in ${taskDirForCwd(taskCwd, id)}/)`);
        }
        const status = readJsonFile<StatusJson>(statusPath);
        ctxByTask.set(id, { id, taskCwd, statusPath, status });
    }

    // All bundled tasks must share a single working tree — accept's coverage
    // check unions every task's handoff against ONE `baseRef..HEAD` diff.
    //
    // First: bundles that mix `worktree: true` and `worktree: false` tasks
    // are rejected outright. There is no `process.cwd()` value that maps
    // sensibly to both the main checkout AND a worktree at once, so attempting
    // a unified diff baseline would silently target only one of them (Codex
    // P1, rounds 9-10). Operators with mixed bundles must accept each tree
    // separately.
    const worktreeModes = new Set<boolean>();
    for (const ctx of ctxByTask.values()) {
        worktreeModes.add(ctx.status.worktree === true);
    }
    if (worktreeModes.size > 1) {
        const worktreeTasks: string[] = [];
        const mainTasks: string[] = [];
        for (const ctx of ctxByTask.values()) {
            (ctx.status.worktree === true ? worktreeTasks : mainTasks).push(ctx.id);
        }
        throw new Error(
            `Error: bundled accept cannot mix worktree and non-worktree tasks. ` +
            `Worktree tasks: [${worktreeTasks.join(', ')}]. Non-worktree tasks: [${mainTasks.join(', ')}]. ` +
            `Run accept separately for each tree.`
        );
    }

    // Same-tree check for the homogeneous case:
    //   - All worktree → each task's resolveTaskCwd points at its own worktree.
    //     Two different worktrees → reject.
    //   - All non-worktree → there's only one main checkout per repo by
    //     definition, so the comparison is a no-op but harmless.
    //
    // For non-worktree tasks, we deliberately do NOT use `process.cwd()` or
    // `git rev-parse --show-toplevel` as the reference — both are sensitive to
    // where the operator invoked canon from. If the shell is inside a linked
    // worktree, `--show-toplevel` returns the worktree path even though the
    // non-worktree task's files live in the main checkout (codex P1, round 11).
    // Resolve the supervising checkout through the shared project-root resolver.
    // Canonicalize via realpath before comparing — macOS aliases `/var` and
    // `/private/var`, and resolveTaskCwd() vs. the derived root can return
    // equivalent directories with different string spellings.
    function resolveExpectedTreeForCtx(ctx: TaskCtx): string {
        if (ctx.status.worktree === true) return ctx.taskCwd;
        return resolveProjectRoot();
    }
    const primary = ctxByTask.get(ids[0])!;
    const gitCwdRaw = resolveExpectedTreeForCtx(primary);
    const gitCwd = safeRealpath(gitCwdRaw);
    for (const ctx of ctxByTask.values()) {
        const expectedRaw = resolveExpectedTreeForCtx(ctx);
        const expected = safeRealpath(expectedRaw);
        if (expected !== gitCwd) {
            throw new Error(
                `Error: bundled accept requires all tasks to share a working tree. ` +
                `Task '${ids[0]}' resolves to ${gitCwdRaw} but task '${ctx.id}' resolves to ${expectedRaw}. ` +
                `Run accept once per worktree.`
            );
        }
    }

    if (phaseArg === 'spec_review' || phaseArg === 'code_review') {
        const reason = options.reason;
        if (!reason?.trim()) {
            throw new Error(
                `Error: --reason "<text>" is required when accepting ${phaseArg}. ` +
                `Use it to record why the review verdict is being sanctioned.`
            );
        }

        if (!options.force) {
            for (const ctx of ctxByTask.values()) {
                const blocked = priorIncompletePhases(ctx.status, phaseArg);
                if (blocked.length > 0) {
                    throw new Error(`Error: cannot accept ${phaseArg} for '${ctx.id}' — prior phases not done: ${blocked.join(',')}`);
                }
            }
        }

        const baseBranches = new Set<string>();
        for (const ctx of ctxByTask.values()) {
            const b = (ctx.status.base_branch ?? '').trim();
            if (!b) throw new Error(`Error: status.json for '${ctx.id}' is missing base_branch — cannot accept a bundled review phase.`);
            baseBranches.add(b);
        }
        if (baseBranches.size > 1) {
            throw new Error(
                `Error: bundled accept requires all tasks to share base_branch. ` +
                `Got: ${[...baseBranches].join(', ')}. Accept one bundle at a time.`
            );
        }

        const verdictlessTasks = [...ctxByTask.values()]
            .filter(ctx => !(ctx.status.phases[phaseArg]?.verdict ?? '').trim())
            .map(ctx => ctx.id);
        if (verdictlessTasks.length > 0) {
            const taskList = verdictlessTasks.join(', ');
            const message =
                `Error: cannot accept ${phaseArg} for [${taskList}] - no review verdict exists to sanction. ` +
                `Run the review first, or pass --force to override.`;
            if (!options.force) throw new Error(message);
            for (const id of verdictlessTasks) {
                console.error(`Warning: --force bypass: ${id} has no ${phaseArg} verdict; sanctioning anyway.`);
            }
        }

        const headRevParse = runGit(['rev-parse', 'HEAD'], { cwd: gitCwd });
        if (headRevParse.error || headRevParse.status !== 0) {
            const stderr = (headRevParse.stderr ?? '').trim() || 'unknown error';
            throw new Error(
                `Error: failed to read HEAD from ${gitCwd} (${stderr}). ` +
                `Cannot record operator_accepted_sha for ${phaseArg}; verify the working tree has a HEAD, then re-run.`
            );
        }
        const sharedSha = (headRevParse.stdout ?? '').trim();
        if (!sharedSha) {
            throw new Error(`Error: \`git rev-parse HEAD\` from ${gitCwd} returned an empty string; refusing to accept without a usable SHA.`);
        }

        const precedingPhase = phaseArg === 'spec_review' ? 'spec' : 'implement';
        const shouldCompletePreceding = new Map<string, boolean>();
        const projectedNextPhases = new Map<string, string>();
        for (const ctx of ctxByTask.values()) {
            const completePreceding = options.force === true &&
                ctx.status.phases[phaseArg]?.status === 'blocked' &&
                ctx.status.phases[precedingPhase]?.status === 'pending' &&
                deriveTopLevelStatus(ctx.status) === precedingPhase;
            shouldCompletePreceding.set(ctx.id, completePreceding);

            const projected = structuredClone(ctx.status);
            ensurePhaseEntry(projected, phaseArg).status = 'done';
            if (completePreceding) ensurePhaseEntry(projected, precedingPhase).status = 'done';
            projectedNextPhases.set(ctx.id, deriveTopLevelStatus(projected));
        }
        if (new Set(projectedNextPhases.values()).size > 1) {
            const details = ids.map(id => `${id}: ${projectedNextPhases.get(id)}`).join(', ');
            throw new Error(
                `Error: bundled accept would leave tasks at different next phases (${details}). ` +
                `Run accept separately for each phase-aligned group.`
            );
        }

        const originalSnapshots = new Map<string, string>();
        for (const ctx of ctxByTask.values()) {
            try {
                originalSnapshots.set(ctx.statusPath, fs.readFileSync(ctx.statusPath, 'utf8'));
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                throw new Error(`Error: failed to read ${ctx.statusPath} for rollback snapshot: ${message}`);
            }
        }

        const advancingVerdicts = new Set<string>(['approved', 'approved_with_nits']);
        const completedWrites: string[] = [];
        try {
            for (const ctx of ctxByTask.values()) {
                const reviewEntry = ensurePhaseEntry(ctx.status, phaseArg);
                if (shouldCompletePreceding.get(ctx.id) === true) {
                    ensurePhaseEntry(ctx.status, precedingPhase).status = 'done';
                }
                const currentVerdict = reviewEntry.verdict ?? '';
                if (!advancingVerdicts.has(currentVerdict)) {
                    reviewEntry.verdict = 'sanctioned';
                    reviewEntry.operator_accepted = true;
                    reviewEntry.operator_accepted_at = today();
                    reviewEntry.operator_accepted_sha = sharedSha;
                } else {
                    delete reviewEntry.operator_accepted;
                    delete reviewEntry.operator_accepted_at;
                    delete reviewEntry.operator_accepted_sha;
                }
                reviewEntry.status = 'done';
                ctx.status.updated = today();
                writeStatusAtomic(ctx.statusPath, ctx.status);
                completedWrites.push(ctx.statusPath);
            }
        } catch (error) {
            const rollbackErrors: string[] = [];
            for (const filePath of completedWrites) {
                const original = originalSnapshots.get(filePath);
                if (original === undefined) continue;
                try {
                    const tmpFile = `${filePath}.rollback.tmp`;
                    fs.writeFileSync(tmpFile, original, 'utf8');
                    fs.renameSync(tmpFile, filePath);
                } catch (rollbackErr) {
                    const message = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
                    rollbackErrors.push(`    ${filePath}: ${message}`);
                }
            }
            const originalMessage = error instanceof Error ? error.message : String(error);
            if (rollbackErrors.length > 0) {
                throw new Error(
                    `Error: bundled review accept failed mid-write AND rollback also failed.\n` +
                    `  Original error: ${originalMessage}\n` +
                    `  Rollback failures:\n${rollbackErrors.join('\n')}`
                );
            }
            throw new Error(`Error: bundled review accept failed; rolled back to pre-accept state. Original error: ${originalMessage}`);
        }

        for (const ctx of ctxByTask.values()) {
            const notesPath = path.join(taskDirForCwd(ctx.taskCwd, ctx.id), 'notes.md');
            const entry = ctx.status.phases[phaseArg];
            const sanctioned = entry?.verdict === 'sanctioned';
            const bundleNote = ids.length > 1 ? ` Bundle: ${ids.join(', ')}.` : '';
            const noteLine =
                `[${today()}] Operator accepted ${phaseArg} via \`canon task accept\` — ` +
                `${sanctioned ? 'sanctioned (agent verdict overridden)' : 'unblocked (advancing verdict preserved)'}. ` +
                `Reason: ${reason}.${bundleNote}`;
            try {
                if (fs.existsSync(notesPath)) {
                    fs.appendFileSync(notesPath, `\n${noteLine}\n`, 'utf8');
                } else {
                    fs.writeFileSync(notesPath, `${noteLine}\n`, 'utf8');
                }
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                console.error(`Warning: failed to log to notes.md for ${ctx.id}: ${message}`);
            }
        }

        const label = ids.length === 1 ? ids[0] : `[${ids.join(', ')}]`;
        const nextPhase = deriveTopLevelStatus(ctxByTask.get(ids[0])!.status);
        console.log(
            `Accepted ${label}: ${phaseArg} → done.` +
            `\n  Next phase: ${nextPhase}. Run \`canon run ${ids.join(' ')}\` to continue.`
        );
        return;
    }

    if (!options.force) {
        for (const ctx of ctxByTask.values()) {
            const blocked = priorIncompletePhases(ctx.status, phaseArg);
            if (blocked.length > 0) {
                throw new Error(`Error: cannot accept ${phaseArg} for '${ctx.id}' — prior phases not done: ${blocked.join(',')}`);
            }
        }

        ensureGitAvailable();

        // Filter out verified dependency links and pipeline-owned paths from the dirty check:
        //   - `tasks/<id>/...` for every task being accepted (each command run
        //     mutates that task's status.json and notes.md, so these are always
        //     "dirty" by the time the check runs)
        //   - pipeline telemetry files
        // Surprises from genuine uncommitted source edits still trip the guard.
        const statusResult = runGit(['status', '--porcelain=v1', '-uall'], { cwd: gitCwd });
        if (statusResult.error) throw new Error(statusResult.error.message);
        if (statusResult.status !== 0) throw new Error((statusResult.stderr ?? '').trim() || 'git status --porcelain=v1 -uall failed');
        const entries = withoutCanonNodeModulesLinks(parsePorcelainEntries(statusResult.stdout ?? ''), gitCwd);
        const sourceDirty = entries.map(entry => entry.raw).filter(line => {
            const dirtyPath = parsePorcelainPath(line);
            if (!dirtyPath) return true;
            return !ids.some(id => isPipelineOwnedAcceptPath(dirtyPath, id, gitCwd));
        });
        if (sourceDirty.length > 0) {
            throw new Error(
                `Error: working tree is not clean — accept would silently skip uncommitted changes.\n` +
                `  Dirty source paths (first 20):\n` +
                sourceDirty.slice(0, 20).map(line => `    ${line}`).join('\n') +
                `\n  Commit or stash these changes first, or re-run with --force if you genuinely want to ignore them.`
            );
        }

        // Every task in a bundle must agree on base_branch. Mismatched bases
        // would imply two separate diff baselines — there's no single
        // `baseRef..HEAD` that satisfies coverage for both.
        const baseBranches = new Set<string>();
        for (const ctx of ctxByTask.values()) {
            const b = (ctx.status.base_branch ?? '').trim();
            if (!b) throw new Error(`Error: status.json for '${ctx.id}' is missing base_branch — cannot determine the diff baseline for accept.`);
            baseBranches.add(b);
        }
        if (baseBranches.size > 1) {
            throw new Error(
                `Error: bundled accept requires all tasks to share base_branch. ` +
                `Got: ${[...baseBranches].join(', ')}. Accept one bundle at a time.`
            );
        }
        const baseBranch = [...baseBranches][0];
        if (!gitOk(['rev-parse', '--verify', baseBranch], { cwd: gitCwd })) {
            throw new Error(
                `Error: base branch '${baseBranch}' is not reachable from ${gitCwd}. ` +
                `Fetch it or pass --force if you know the diff baseline is intentional.`
            );
        }

        const diffResult = runGit(['diff', `${baseBranch}...HEAD`, '--name-status', '-M'], { cwd: gitCwd });
        if (diffResult.error || diffResult.status !== 0) {
            throw new Error(`Error: git diff ${baseBranch}...HEAD failed: ${(diffResult.stderr ?? '').trim() || 'unknown error'}`);
        }
        const { diffFiles, renamePairs } = parseDiffNameStatus(diffResult.stdout ?? '');
        if (diffFiles.length === 0 && renamePairs.length === 0) {
            throw new Error(
                `Error: ${baseBranch}...HEAD is empty — no work has landed on this branch.\n` +
                `  Commit your changes on the task branch first, or pass --force to accept an empty implement phase anyway.`
            );
        }

        // Per-task handoff parse, then union for coverage. Each task's
        // malformed rows are reported with the task ID so the operator can
        // fix the right file. Coverage is bundle-wide: a single manual commit
        // can legitimately contain files belonging to multiple tasks, and
        // each task's handoff only lists its own.
        const handoffFilesByTask = new Map<string, string[]>();
        const allHandoffFiles = new Set<string>();
        const allMalformed: Array<{ taskId: string; cell: string; reason: string }> = [];
        for (const ctx of ctxByTask.values()) {
            const { files, malformed } = parseHandoffChangesRows(ctx.id);
            handoffFilesByTask.set(ctx.id, files);
            for (const file of files) allHandoffFiles.add(file);
            for (const m of malformed) allMalformed.push({ taskId: ctx.id, cell: m.cell, reason: m.reason });
        }
        if (allMalformed.length > 0) {
            const lines = allMalformed.slice(0, 10).map(m => `    [${m.taskId}] '${m.cell}': ${m.reason}`);
            const tail = allMalformed.length > 10 ? `\n    (+${allMalformed.length - 10} more)` : '';
            throw new Error(
                `Error: handoff.md has malformed Changes rows — fix these before accepting.\n` +
                lines.join('\n') + tail +
                `\n  Use --force to accept anyway, but the code_review pre-flight will still reject the run.`
            );
        }
        const gitIgnoredHandoffFiles = filterGitIgnoredPaths([...allHandoffFiles], gitCwd);
        const coverageIssues = verifyHandoffAgainstDiffFromData(
            [...ids],
            {
                diffFiles,
                renamePairs,
                handoffFilesByTask,
                gitIgnoredHandoffFiles,
            },
        );
        if (coverageIssues.length > 0) {
            const lines = coverageIssues.slice(0, 10).map(i => `    ${i}`);
            const tail = coverageIssues.length > 10 ? `\n    (+${coverageIssues.length - 10} more)` : '';
            throw new Error(
                `Error: handoff.md does not match \`git diff ${baseBranch}...HEAD\` — fix the Changes table before accepting:\n` +
                lines.join('\n') + tail +
                `\n  Use --force to accept anyway, but the code_review pre-flight will still reject the run.`
            );
        }
    }

    // Capture HEAD once for the whole bundle — every accepted task pins the
    // same SHA so the orchestrator's all-or-nothing skip logic remains
    // symmetric across the bundle. Refuse to write an empty SHA: the
    // orchestrator correctly rejects empty SHAs at skip-time, so writing
    // accepted=true with sha='' silently demotes the accept (operator thinks
    // it stuck; the next run runs auto-commit normally anyway, no harm done
    // but the report is misleading). Better to fail loudly here so the
    // operator can resolve the HEAD lookup issue first.
    const headRevParse = runGit(['rev-parse', 'HEAD'], { cwd: gitCwd });
    if (headRevParse.error || headRevParse.status !== 0) {
        const stderr = (headRevParse.stderr ?? '').trim() || 'unknown error';
        throw new Error(
            `Error: failed to read HEAD from ${gitCwd} (${stderr}). ` +
            `Cannot pin operator_accepted_sha — accept would silently demote on the next run. ` +
            `Verify the working tree has a HEAD (no unborn branch / detached state issues), then re-run.`
        );
    }
    const sharedSha = (headRevParse.stdout ?? '').trim();
    if (!sharedSha) {
        throw new Error(
            `Error: \`git rev-parse HEAD\` from ${gitCwd} returned an empty string. ` +
            `Refusing to accept without a usable SHA — see above for the working-tree state.`
        );
    }

    // Snapshot original status.json bytes BEFORE any mutation so a mid-bundle
    // write failure can roll the bundle back to its pre-accept state. POSIX
    // doesn't give us cross-file atomicity, but rollback is the next-best
    // guarantee: either every task in the bundle ends accepted, or none do.
    const originalSnapshots = new Map<string, string>();
    for (const ctx of ctxByTask.values()) {
        try {
            originalSnapshots.set(ctx.statusPath, fs.readFileSync(ctx.statusPath, 'utf8'));
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            throw new Error(`Error: failed to read ${ctx.statusPath} for rollback snapshot: ${message}`);
        }
    }

    const completedWrites: string[] = [];
    try {
        for (const ctx of ctxByTask.values()) {
            const implementEntry = ensurePhaseEntry(ctx.status, 'implement');
            implementEntry.status = 'done';
            implementEntry.operator_accepted = true;
            implementEntry.operator_accepted_at = today();
            implementEntry.operator_accepted_sha = sharedSha;
            ctx.status.updated = today();
            writeStatusAtomic(ctx.statusPath, ctx.status);
            completedWrites.push(ctx.statusPath);
        }
    } catch (error) {
        // Roll back any status writes that already succeeded before the failure.
        // Use tmp+rename (same shape as writeStatusAtomic) instead of a direct
        // writeFileSync — the forward path writes atomically, so rollback must
        // too. A signal/crash mid-rollback with a non-atomic writeFileSync
        // would corrupt the very file rollback was trying to restore.
        const rollbackErrors: string[] = [];
        for (const filePath of completedWrites) {
            const original = originalSnapshots.get(filePath);
            if (original === undefined) continue;
            try {
                const tmpFile = `${filePath}.rollback.tmp`;
                fs.writeFileSync(tmpFile, original, 'utf8');
                fs.renameSync(tmpFile, filePath);
            } catch (rollbackErr) {
                const message = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
                rollbackErrors.push(`    ${filePath}: ${message}`);
            }
        }
        const originalMessage = error instanceof Error ? error.message : String(error);
        if (rollbackErrors.length > 0) {
            throw new Error(
                `Error: bundled accept failed mid-write AND rollback also failed.\n` +
                `  Original error: ${originalMessage}\n` +
                `  Rollback failures (the following status.json files are in an inconsistent state):\n` +
                rollbackErrors.join('\n') +
                `\n  Restore manually from git history.`
            );
        }
        throw new Error(`Error: bundled accept failed; rolled back to pre-accept state. Original error: ${originalMessage}`);
    }

    for (const ctx of ctxByTask.values()) {
        const notesPath = path.join(taskDirForCwd(ctx.taskCwd, ctx.id), 'notes.md');
        const noteLine = `[${today()}] Operator accepted implement phase via \`canon task accept\` — auto-commit will be skipped.${options.force ? ' (--force)' : ''}`;
        try {
            if (fs.existsSync(notesPath)) {
                fs.appendFileSync(notesPath, `\n${noteLine}\n`, 'utf8');
            } else {
                fs.writeFileSync(notesPath, `${noteLine}\n`, 'utf8');
            }
        } catch (error) {
            // notes.md is diagnostic-only — a write failure here doesn't
            // invalidate the accept itself. Warn and continue.
            const message = error instanceof Error ? error.message : String(error);
            console.error(`Warning: failed to log to notes.md for ${ctx.id}: ${message}`);
        }
    }

    const label = ids.length === 1 ? ids[0] : `[${ids.join(', ')}]`;
    console.log(
        `Accepted ${label}: implement → done (operator_accepted=true).` +
        (options.force ? ' (--force)' : '') +
        `\n  Auto-commit will be skipped on subsequent \`canon run\` invocations. The next phase (code_review) will run normally against the committed work.`
    );
}

export function taskResetSpecReview(id: string): void {
    if (!id) throw new Error('Error: usage: canon task reset-spec-review <TASK-ID>');
    validateTaskId(id);
    const taskCwd = resolveTaskCwd(id);
    const taskDir = taskDirForCwd(taskCwd, id);
    const statusPath = path.join(taskDir, 'status.json');
    if (!fs.existsSync(statusPath)) {
        throw new Error(`Error: no status.json at ${statusPath}`);
    }

    const reviewPath = path.join(taskDir, 'spec-review.md');
    if (fs.existsSync(reviewPath)) {
        let n = 1;
        while (fs.existsSync(path.join(taskDir, `spec-review-prior-${n}.md`))) n += 1;
        fs.renameSync(reviewPath, path.join(taskDir, `spec-review-prior-${n}.md`));
        console.log(`Archived prior spec-review.md → spec-review-prior-${n}.md`);
    }

    const status = readJsonFile<StatusJson>(statusPath);
    const spec = ensurePhaseEntry(status, 'spec');
    const specReview = ensurePhaseEntry(status, 'spec_review');
    spec.status = 'done';
    specReview.status = 'pending';
    specReview.iterations = 0;
    specReview.iterations_current_loop = 0;
    specReview.verdict = '';
    const blockedPlan = status.phases.plan?.status === 'blocked' ? status.phases.plan : undefined;
    if (blockedPlan) blockedPlan.status = 'pending';
    clearSessionPair(status, 'author');
    if (RESET_CLEARS_SPEC_REVIEWER[storedSessionBackend(status, 'spec_reviewer')] === true) clearSessionPair(status, 'spec_reviewer');
    // The spec gate disarms itself when it halts, so a reset after that halt
    // would otherwise let the next run continue straight past spec_review.
    const rearmGate = status.full_send !== true && status.human_spec_gate !== true;
    if (rearmGate) status.human_spec_gate = true;
    status.updated = today();
    writeStatusAtomic(statusPath, status);
    console.log(`Reset ${id}: spec → done, spec_review → pending (iter=0, verdict cleared, author session dropped)`);
    if (blockedPlan) console.log(`Reset ${id}: plan blocked → pending`);
    if (rearmGate) {
        console.log(
            `Re-armed the spec gate: the next \`canon run ${id}\` stops after spec_review approves. ` +
            `To continue past it instead, run \`canon task set ${id} human_spec_gate false\` first.`,
        );
    }
}

export function taskResetCodeReview(id: string): void {
    if (!id) throw new Error('Error: usage: canon task reset-code-review <TASK-ID>');
    validateTaskId(id);
    const taskCwd = resolveTaskCwd(id);
    const taskDir = taskDirForCwd(taskCwd, id);
    const statusPath = path.join(taskDir, 'status.json');
    if (!fs.existsSync(statusPath)) {
        throw new Error(`Error: no status.json at ${statusPath}`);
    }

    const status = readJsonFile<StatusJson>(statusPath);
    const currentPhase = deriveTopLevelStatus(status);
    const blockedAtImplementEntry =
        currentPhase === 'implement' &&
        status.phases.implement?.status === 'pending' &&
        status.phases.code_review?.status === 'blocked';
    if (currentPhase !== 'code_review' && !blockedAtImplementEntry) {
        throw new Error(`Error: reset-code-review only operates on tasks currently at code_review. Current phase: ${currentPhase}.`);
    }

    const archivedReview = archivePriorReview(taskDir);
    if (archivedReview) {
        console.log(`Archived prior review.md → ${archivedReview}`);
    }
    // Re-scaffold whenever review.md is missing, not only when this call
    // archived it, so a retry after a failed re-scaffold restores the file.
    const rescaffold = rescaffoldReview(taskDir, { taskId: id, title: status.title ?? '' });
    if (rescaffold.outcome === 'written') {
        console.log(`Re-scaffolded review.md from ${path.relative(process.cwd(), rescaffold.source)}`);
    } else if (rescaffold.outcome === 'no-template') {
        console.warn(
            'Warning: review.md is missing and no template was found to re-scaffold it ' +
            '(looked for a review.md override under tasks/_templates/ and .canon/templates/review.md); ' +
            'the next code review will write it from scratch.'
        );
    } else if (rescaffold.outcome === 'error') {
        console.warn(
            `Warning: review.md is missing and could not be re-scaffolded: ${rescaffold.message}; ` +
            'the next code review will write it from scratch.'
        );
    }

    const implement = ensurePhaseEntry(status, 'implement');
    const codeReview = ensurePhaseEntry(status, 'code_review');
    implement.status = 'done';
    codeReview.status = 'pending';
    codeReview.iterations_current_loop = 0;
    // `iterations` is the legacy alias for the current-loop counter (mirrors
    // `iterations_current_loop`); `iterations_total` is the lifetime audit field.
    // Reset the alias too — back-compat / external readers consume `iterations`,
    // and leaving it stale would still show the loop as round-N. Matches the
    // reroute reset (main.ts) and taskResetSpecReview. Preserve `iterations_total`.
    codeReview.iterations = 0;
    codeReview.preflight_rejections_current_loop = 0;
    codeReview.verdict = '';
    clearSessionPair(status, 'reviewer');
    status.updated = today();
    writeStatusAtomic(statusPath, status);
    console.log(
        `Reset ${id}: implement → done, code_review → pending (iter_current_loop=0, iterations=0, preflight_rejections_current_loop=0, verdict cleared, reviewer session dropped)`
    );
}

function ensureGitAvailable(): void {
    const result = spawnSync('git', ['--version'], { stdio: 'ignore' });
    if (result.error || result.status !== 0) {
        throw new Error('Error: git is required.');
    }
}

/**
 * Extracts the path from a single `git status --porcelain=v1 -uall` line.
 * Returns null for malformed lines. Handles rename arrows (` -> `) by
 * returning the post-image path, which is what's relevant for "is this a
 * task artifact?" filtering.
 */
function parsePorcelainPath(line: string): string | null {
    if (line.length < 3) return null;
    const raw = line.slice(3).trim();
    if (!raw) return null;
    const arrow = raw.lastIndexOf(' -> ');
    const tail = arrow >= 0 ? raw.slice(arrow + 4) : raw;
    return tail.replace(/^"|"$/g, '');
}

/**
 * Pipeline-owned paths exempt from accept's dirty-tree guard:
 *   - `tasks/<id>/...` for the accepting task (the accept command itself
 *     writes to status.json and notes.md)
 *   - PIPELINE_TELEMETRY_FILES (append-only telemetry like docs/lessons-learned.md
 *     that gets touched between phases; rejecting accept because of these
 *     blocks the operator on noise rather than real uncommitted work)
 *
 * Resolves relative paths against the git repo root (not `process.cwd()`) so
 * the matcher works the same whether canon is invoked from the repo root or a
 * subdirectory. Canonicalizes symlinks before comparison so macOS's
 * `/var → /private/var` cwd quirk doesn't cause spurious mismatches.
 */
function isPipelineOwnedAcceptPath(filePath: string, taskId: string, gitCwd: string): boolean {
    const repoRootForPaths = resolveRepoRootForAccept(gitCwd);
    const dirtyAbsolute = path.isAbsolute(filePath) ? filePath : path.resolve(repoRootForPaths, filePath);
    const canonicalDirty = safeRealpath(dirtyAbsolute);

    // Explicit override check: the shared tasks dir must not replace worktree routing.
    const rootAbsolute = tasksDirOverride() ?? path.resolve(repoRootForPaths, 'tasks');
    const canonicalRoot = safeRealpath(rootAbsolute);
    const taskCanonical = path.join(canonicalRoot, taskId);
    if (canonicalDirty === taskCanonical) return true;
    if (canonicalDirty.startsWith(`${taskCanonical}${path.sep}`)) return true;

    for (const telemetry of PIPELINE_TELEMETRY_FILES) {
        const telemetryAbsolute = path.resolve(repoRootForPaths, telemetry);
        if (safeRealpath(telemetryAbsolute) === canonicalDirty) return true;
    }
    return false;
}

/** Repo (or worktree) toplevel for the given cwd. Falls back to cwd if git lookup fails. */
function resolveRepoRootForAccept(gitCwd: string): string {
    const result = runGit(['rev-parse', '--show-toplevel'], { cwd: gitCwd });
    if (result.error || result.status !== 0) return gitCwd;
    return (result.stdout ?? '').trim() || gitCwd;
}

/**
 * realpath that gracefully falls back to canonicalizing each existing ancestor
 * if the leaf doesn't exist yet (e.g., an untracked file's parent dir exists
 * but the file does not at check time on some platforms).
 */
function safeRealpath(target: string): string {
    try {
        return fs.realpathSync(target);
    } catch {
        const parent = path.dirname(target);
        if (parent === target) return target;
        try {
            return path.join(fs.realpathSync(parent), path.basename(target));
        } catch {
            return target;
        }
    }
}

/**
 * Returns the subset of `untracked` paths that `git reset --hard <target>`
 * would clobber. Three collision modes:
 *
 *   (A) Exact match: untracked `foo/bar.txt` AND target `foo/bar.txt`.
 *   (B) Local dir / target file: untracked `foo/bar.txt` AND target tracks
 *       `foo` as a file. Reset wipes the `foo/` directory to make room.
 *   (C) Local file / target dir: untracked `foo` AND target tracks
 *       `foo/bar.txt`. Reset removes the file to make a `foo/` directory.
 *
 * `git ls-files --others --exclude-standard` lists files, so `untracked`
 * entries are always file paths. Exported for unit testing without the
 * full git fixture setup.
 */
export function findUntrackedClobberPaths(
    untracked: readonly string[],
    targetTreeFiles: ReadonlySet<string>,
): string[] {
    const conflicts: string[] = [];
    for (const u of untracked) {
        // Case A
        if (targetTreeFiles.has(u)) { conflicts.push(u); continue; }
        // Case B: walk up u's ancestors; if any is a tracked target file, conflict.
        let p = u;
        let hit = false;
        while (true) {
            const slash = p.lastIndexOf('/');
            if (slash === -1) break;
            p = p.slice(0, slash);
            if (targetTreeFiles.has(p)) { conflicts.push(u); hit = true; break; }
        }
        if (hit) continue;
        // Case C: any target path under `u/` means u (a file locally) collides
        // with a directory in target.
        const prefix = `${u}/`;
        for (const t of targetTreeFiles) {
            if (t.startsWith(prefix)) { conflicts.push(u); break; }
        }
    }
    return conflicts;
}

export function taskPostMergeSync(branchArg?: string): void {
    ensureGitAvailable();
    let targetBranch = branchArg ?? '';
    if (!targetBranch) targetBranch = currentBranchOrEmpty();
    if (!targetBranch) {
        throw new Error('Error: could not determine current branch (detached HEAD?). Pass branch as arg.');
    }

    const current = currentBranchOrEmpty();
    if (current !== targetBranch) {
        throw new Error(`Error: post-merge-sync expects you to be on '${targetBranch}' (you are on '${current}').`);
    }
    // Note: no blanket dirty-tree check here. `git fetch` doesn't care about
    // the working tree; `git pull --no-rebase --ff-only --no-autostash` will error on real conflicts
    // itself; the only destructive op is `git reset --hard` below, which we
    // guard specifically before invoking.

    console.log(`→ Fetching origin/${targetBranch}...`);
    const fetch = runGit(['fetch', 'origin', targetBranch]);
    if (fetch.error || fetch.status !== 0) {
        throw new Error('Error: git fetch failed.');
    }

    const ahead = Number.parseInt(git(['rev-list', '--count', `origin/${targetBranch}..${targetBranch}`]) || '0', 10);
    const behind = Number.parseInt(git(['rev-list', '--count', `${targetBranch}..origin/${targetBranch}`]) || '0', 10);

    if (ahead === 0 && behind === 0) {
        console.log(`✓ ${targetBranch} is in sync with origin/${targetBranch}.`);
        nudgeShippableTasks();
        return;
    }

    if (ahead === 0 && behind > 0) {
        console.log(`→ ${targetBranch} is ${behind} commit(s) behind origin/${targetBranch}, fast-forwarding...`);
        const pull = runGit(['pull', '--no-rebase', '--ff-only', '--no-autostash', 'origin', targetBranch], { stdio: 'inherit' });
        if (pull.error || pull.status !== 0) throw new Error(pull.error?.message ?? 'git pull failed');
        nudgeShippableTasks();
        return;
    }

    const diff = git(['diff', '--name-only', `origin/${targetBranch}..${targetBranch}`]);
    const sourcePaths = diff.split('\n').filter(Boolean).filter(file =>
        !/^(docs\/pipeline-invocations\.md|docs\/task-quality-log\.md|docs\/lessons-learned\.md|tasks\/)/.test(file),
    );

    if (sourcePaths.length === 0) {
        // About to `git reset --hard` — narrow guard that refuses only in the
        // cases where reset --hard can destroy real local work:
        //   1. Dirty tracked files (modified/staged): reset --hard discards them.
        //   2. Untracked files whose path is tracked in the target tree:
        //      reset --hard silently overwrites them.
        // Untracked files NOT in the target tree, and `.gitignore`-ignored
        // files, are safe — reset --hard leaves them alone. That carve-out
        // is the point: the previous blanket `git status --porcelain` check
        // refused on any untracked file even when it could not be clobbered,
        // forcing adopters into needless stash/pop dances over unrelated work.
        if (git(['diff', '--name-only', 'HEAD']) || git(['diff', '--cached', '--name-only'])) {
            throw new Error(
                'Error: working tree has dirty tracked files and post-merge-sync is about to `git reset --hard`.\n' +
                '  Commit or stash the tracked changes before re-running.',
            );
        }
        // `--others` without `--exclude-standard` lists both untracked AND
        // .gitignore'd files. We need both: gitignored content at a
        // target-tracked path is just as clobber-prone as plain untracked
        // content. The non-colliding ignored content (the common case, e.g.
        // a `dist/` or `_scratch/` dir not present in origin) passes the
        // collision check below and never blocks the reset.
        const localFiles = git(['ls-files', '--others']).split('\n').filter(Boolean);
        if (localFiles.length > 0) {
            const targetTreeFiles = new Set(
                git(['ls-tree', '-r', `origin/${targetBranch}`, '--name-only']).split('\n').filter(Boolean),
            );
            const conflicting = findUntrackedClobberPaths(localFiles, targetTreeFiles);
            if (conflicting.length > 0) {
                throw new Error(
                    'Error: local files (untracked or gitignored) match paths tracked in `origin/' + targetBranch + '`.\n' +
                    '  `git reset --hard` would silently overwrite them:\n' +
                    conflicting.map(f => `    ${f}`).join('\n') +
                    '\n  Move, rename, or remove these files before re-running.',
                );
            }
        }
        console.log(`→ ${targetBranch} is ${ahead} commit(s) ahead of origin/${targetBranch}, but only via`);
        console.log('  pipeline telemetry / task-state edits that have been absorbed by PR merges.');
        console.log(`  Hard-resetting to origin/${targetBranch}...`);
        const reset = runGit(['reset', '--hard', `origin/${targetBranch}`], { stdio: 'inherit' });
        if (reset.error || reset.status !== 0) throw new Error(reset.error?.message ?? 'git reset failed');
        console.log(`✓ ${targetBranch} reset to origin/${targetBranch} (${git(['log', '-1', '--format=%h'])}).`);
        nudgeShippableTasks();
        return;
    }

    console.log(`⚠️  ${targetBranch} is ${ahead} commit(s) ahead of origin/${targetBranch} with non-telemetry changes:`);
    console.log('');
    for (const file of sourcePaths) console.log(`    ${file}`);
    console.log('');
    console.log('Refusing to hard-reset. Either push these commits to origin');
    console.log(`(\`git push origin ${targetBranch}\`) if they're real work, or rebase manually`);
    console.log('if they conflict with the PR merge.');
    throw new Error('');
}

/**
 * After a successful post-merge-sync, surface any task that looks "merged but
 * not archived" — i.e., still at human_review locally, but its remote task
 * branch is gone (typical of a PR merge with --delete-branch). Routes the
 * user to `canon run <id> --ship`, which is the canonical archive command.
 *
 * Intentionally silent on false negatives: we don't fail or warn if we can't
 * tell. This is a nudge, not a guard.
 */
function nudgeShippableTasks(): void {
    const root = tasksRoot();
    if (!fs.existsSync(root)) return;
    const shippable: string[] = [];
    for (const entry of fs.readdirSync(root).sort()) {
        if (!isTaskEntry(root, entry)) continue;
        const statusPath = path.join(root, entry, 'status.json');
        if (!fs.existsSync(statusPath)) continue;
        let status: StatusJson;
        try { status = readJsonFile<StatusJson>(statusPath); }
        catch { continue; }
        // Derive the phase from phases[] (authoritative) rather than trusting
        // status.status (cached pointer; can be stale if a ship was
        // interrupted mid-flight). Include both `human_review` (the typical
        // case: pipeline parked, PR merged elsewhere, no --ship yet) and
        // `complete` (the off-script case: user manually advanced
        // human_review without running --ship — still archive-ready).
        // (Codex P2 on PR #76.)
        const phase = derivePhase(status);
        if (phase !== 'human_review' && phase !== 'complete') continue;
        const branchName = status.branch?.trim();
        if (!branchName) continue;
        // Hit origin directly to determine whether the branch still exists.
        // The local `refs/remotes/origin/<branch>` cache is only updated when
        // we fetch that specific branch; post-merge-sync fetched only the
        // base branch, so the cache for deleted task branches is unreliable.
        // `git ls-remote` queries origin authoritatively.
        const ls = runGit(['ls-remote', '--heads', '--exit-code', 'origin', branchName]);
        // exit 0 = branch exists; exit 2 = no matching ref (deleted); other = network/other failure.
        if (ls.error) continue;       // network/git error — stay silent, don't false-alarm.
        if (ls.status === 0) continue; // branch still on origin — not yet merged.
        if (ls.status === 2) shippable.push(entry);
    }
    if (shippable.length === 0) return;
    console.log('');
    console.log('ℹ Task(s) appear merged (remote branch gone) but not yet archived:');
    for (const id of shippable) console.log(`    ${id}`);
    console.log('  Run `canon run <id> --ship` on each to archive + clean up.');
}

function taskSetValue(taskId: string, field: string, value: string, status: StatusJson): string[] {
    switch (field) {
        case 'provider': {
            const provider = parseProvider(value);
            const cleared = clearMismatchedSessions(status, resolveTaskRoles({ ...status, provider }, resolveProjectRoot()));
            status.provider = provider;
            return cleared.length ? [`Cleared sessions: ${cleared.join(', ')}.`] : [];
        }
        case 'title':
            if (value.includes('\n') || value.includes('\r')) {
                throw new Error('Error: title must be single-line (no embedded newlines).');
            }
            status.title = value;
            return [];
        case 'task_size':
            if (!TASK_SET_FIELD_VALUES.task_size?.includes(value)) {
                throw new Error(`Error: invalid task_size '${value}'. Must be one of: XS, S, M, L, XL.`);
            }
            status.task_size = value as TaskSize;
            return [];
        case 'delicate':
        case 'worktree': {
            const normalized = value.toLowerCase();
            if (!TASK_SET_FIELD_VALUES[field]?.includes(normalized)) {
                throw new Error(`Error: invalid ${field} '${value}'. Must be true or false.`);
            }
            status[field] = normalized === 'true';
            return [];
        }
        case 'human_spec_gate': {
            const normalized = value.toLowerCase();
            if (!TASK_SET_FIELD_VALUES[field]?.includes(normalized)) {
                throw new Error(`Error: invalid ${field} '${value}'. Must be true or false.`);
            }
            if (normalized === 'false') {
                if (status.delicate === true) {
                    throw new Error(`Error: human_spec_gate cannot be disarmed on delicate task ${taskId}. Use \`canon run --full-send --force ${taskId}\` to skip the spec gate on a delicate task, or re-run \`canon run ${taskId}\` to proceed past a gate that already halted.`);
                }
                status.human_spec_gate = false;
                return [];
            }
            status.human_spec_gate = true;
            if (status.full_send === true) {
                status.full_send = false;
                return [`Note: full-send was cleared on task ${taskId} because arming the spec gate re-introduces a human checkpoint. Run \`canon run --full-send ${taskId}\` to re-enable it.`];
            }
            return [];
        }
        case 'base_branch': {
            const trimmed = value.trim();
            if (trimmed === '') {
                throw new Error('Error: base_branch must not be empty or whitespace-only.');
            }
            validateBranchField(trimmed, taskId, 'base_branch');
            status.base_branch = trimmed;
            return [];
        }
        default:
            throw new Error(`Error: internal error — unsupported settable field '${field}'.`);
    }
}

function taskSetRedirectMessage(field: string): string {
    return REDIRECT_MESSAGES[field] ?? 'nested orchestrator-owned state. Use the owning canon task command instead.';
}

function specGateDoneNote(id: string, status: StatusJson): string {
    if (isPlanCombined(status)) {
        return `Note: spec_review is already done on task ${id}. A fast-tier reroute skips spec_review, so the armed gate fires again only if this task is rerouted in a bundle with a full-tier task.`;
    }
    if (isRerouteAdmitted(status)) {
        return `Note: spec_review is already done on task ${id}. The armed gate fires after the next spec_review, which a full-tier reroute runs: add an amendment to the spec, then run \`canon run --reroute ${id}\`.`;
    }
    return `Note: spec_review is already done on task ${id}, so the armed gate will not fire on this pass. On a full-tier task it can fire again only if an amendment is rerouted once implementation has begun: the task reaches code_review, qa, or human_review, or is at implement with implement in progress or blocked, a blocked code review, or a code review already run in the current loop (a review round or a pre-flight rejection), or, in a bundle, alongside such a task on the same non-empty task branch.`;
}

function taskHasStarted(status: StatusJson): boolean {
    return Object.values(status.phases).some(entry => (entry?.status ?? 'pending') !== 'pending');
}

export function taskSet(args: string[]): void {
    const [id, field, value] = args;
    if (!id || !field || value === undefined) {
        throw new Error('Error: usage: canon task set <TASK-ID> <field> <value>');
    }
    if (args.length > 3) {
        throw new Error(`Error: unexpected argument '${args[3]}'. Quote multi-word values, e.g. canon task set <id> title "My Title".`);
    }
    validateTaskId(id);

    const taskCwd = resolveTaskCwd(id);
    const statusPath = taskStatusFileForCwd(taskCwd, id);
    if (!fs.existsSync(statusPath)) {
        throw new Error(`Error: No status.json found for task ${id}`);
    }

    const status = readJsonFile<StatusJson>(statusPath);

    const recordedBranch = (status.branch ?? '').trim();
    if (recordedBranch && (field === 'worktree' || field === 'base_branch')) {
        throw new Error(
            `Error: ${field} is locked once branch '${recordedBranch}' is recorded. ` +
            'Topology changes are only allowed before branching; recreate the task or ask the human to migrate status.json.',
        );
    }

    if (SETTABLE_FIELD_SET.has(field)) {
        const notes = taskSetValue(id, field, value, status);
        status.updated = today();
        writeStatusAtomic(statusPath, status);
        for (const note of notes) console.log(note);
        const specReviewDone = status.phases.spec_review?.status === 'done';
        if (field === 'human_spec_gate' && specReviewDone) {
            if (status.human_spec_gate === true) {
                console.log(specGateDoneNote(id, status));
            }
        } else if (taskHasStarted(status)) {
            console.log(`Warning: ${field} on task ${id} takes effect on the next canon run.`);
        }
        return;
    }

    if (field === 'full_send') {
        throw new Error(`Error: full_send is ${taskSetRedirectMessage(field)}`);
    }
    if (field === 'status') {
        throw new Error(`Error: status is ${taskSetRedirectMessage(field)}`);
    }
    if (field === 'branch') {
        throw new Error(`Error: branch is ${taskSetRedirectMessage(field)}`);
    }
    if (field === 'phases' || field === 'sessions' || field === 'session_backends' || field === 'canon' || field === 'escalations') {
        throw new Error(`Error: ${field} is ${taskSetRedirectMessage(field)}`);
    }
    if (IMMUTABLE_FIELDS.has(field) || field.startsWith('_')) {
        throw new Error(`Error: field '${field}' is immutable / not editable.`);
    }

    throw new Error(
        `Error: unknown field '${field}'. Settable fields: ${SETTABLE_FIELDS.join(', ')}. ` +
        'Other recognized fields are redirected or immutable.',
    );
}

export function parseTaskAcceptArgs(rest: readonly string[]): { ids: string[]; phase: string; force: boolean; reason: string | undefined } {
    const force = rest.includes('--force');
    let reason: string | undefined;
    const positional: string[] = [];
    for (let i = 0; i < rest.length; i += 1) {
        const arg = rest[i];
        if (arg === '--force') continue;
        if (arg === '--reason') {
            reason = rest[i + 1];
            i += 1;
            continue;
        }
        positional.push(arg);
    }
    if (positional.length < 2) {
        throw new Error('Error: usage: canon task accept <TASK-ID...> <phase> [--reason "<text>"] [--force]');
    }
    return { ids: positional.slice(0, -1), phase: positional[positional.length - 1], force, reason };
}

export function taskCmd(args: string[]): void {
    const [subcommand, ...rest] = args;
    try {
        const io = { out: console.log, err: console.error, exit: (code: number) => process.exit(code) };
        const decl = subcommand && Object.hasOwn(TASK_SUBCOMMAND_ARGS, subcommand)
            ? TASK_SUBCOMMAND_ARGS[subcommand]
            : undefined;
        if (decl) handlePreScan(decl, rest, io);
        else handlePreScan(TASK_ARGS, args, io);
        if (!isInsideGitRepository()) throw new Error('Error: canon task requires a git repository; run it inside one (git init)');
        assertManagedInvocationRoot();
        switch (subcommand) {
            case 'new':
                taskNew(rest);
                break;
            case 'list':
                taskList();
                break;
            case 'status':
                taskStatus(rest[0] ?? '');
                break;
            case 'phase':
                taskPhase(rest[0] ?? '', rest[1] ?? '', rest[2] ?? '', rest[3]);
                break;
            case 'set':
                taskSet(rest);
                break;
            case 'accept': {
                const parsed = parseTaskAcceptArgs(rest);
                taskAccept(parsed.ids, parsed.phase, { force: parsed.force, reason: parsed.reason });
                break;
            }
            case 'reset-spec-review':
                taskResetSpecReview(rest[0] ?? '');
                break;
            case 'reset-code-review':
                taskResetCodeReview(rest[0] ?? '');
                break;
            case 'post-merge-sync':
                taskPostMergeSync(rest[0]);
                break;
            default:
                console.error(`Unknown subcommand: ${subcommand ?? '(none)'}\n${usage()}`);
                process.exit(1);
        }
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message) console.error(message);
        process.exit(1);
    }
}
