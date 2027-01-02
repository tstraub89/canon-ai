import { AgentSessionError, endSentence, isAgentSessionError, usageLimitError } from './agents/errors.js';
import { BACKEND_DISPLAY_NAMES } from '../lib/pipeline-policy.js';
import { loadDocsFreshnessConfig, requireDocsFreshnessConfig, resolveDocsFreshness, formatUnknownKeysWarning, SHIP_MERGE_METHODS } from './docs-freshness.js';
import type { ShipMergeMethod } from './docs-freshness.js';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findUnjudgedFullSendFilesFromData, fullSendScopeBlockReason, isFullSendScopeCheckExempt, scopeUnverifiedReason, runCodeReviewPhase } from './phases/code-review.js';
import { checkImplementEvidence, implementPhaseComplete, runImplementPhase } from './phases/implement.js';
import { runPlanPhase } from './phases/plan.js';
import { runQaPhase } from './phases/qa.js';
import { runSpecPhase } from './phases/spec.js';
import { restoreSpecReviewCounters, runSpecReviewPhase, specReviewPhaseComplete } from './phases/spec-review.js';
import * as splitTypes from './types.js';
import type { ImplementResume, PhaseEntry, PhaseRunResult } from './types.js';
import * as splitCli from './cli.js';
import * as splitEnv from './env.js';
import * as splitState from './state.js';
import * as splitGit from './git.js';
import * as splitForge from './forge.js';
import * as splitWorktree from './worktree.js';
import * as splitPolicy from './policy.js';
import * as splitValidation from './validation.js';
import { INSTALL_HINTS } from '../cli/deps.js';
import { agentBackendById, agentBackendFor, type AgentRunResult } from './agents/backend.js';
import { promptArtifactFixup } from './prompts/index.js';
import { refreshCanonSnapshotsAtPaths } from './canon-snapshot.js';
import { detachAndExit, readCanonPid, removeCanonPid, shouldAutoDetach } from './detach.js';
import { isHeartbeatStale, readHeartbeat, startHeartbeat, stopAllHeartbeats } from './heartbeat.js';
import { registerShutdownHook } from './signals.js';
import { archivePriorReview, rescaffoldReview } from './review-archive.js';
import { taskPhase } from '../../src/task/index.js';
import { foldTelemetryFragments, formatPostFoldFailureHint, sharedTelemetryDocsTouched } from './telemetry-fold.js';
import { formatShipFollowups, parseFollowups } from './followups.js';
import type { FollowupRow, FollowupsParse } from './followups.js';

const REPO_ROOT = splitEnv.REPO_ROOT;
const TASKS_DIR = splitEnv.TASKS_DIR;

// Worktree root location. Default is the in-repo `.canon/worktrees/` directory.
// Override via CANON_WORKTREES_ROOT env var when a different layout fits better
// (e.g., monorepos or nested checkouts). If you change this, also update
// `additionalDirectories` in `.claude/settings.json` to match — Claude Code's
// permission boundary needs the same path the orchestrator writes to.
// ── Constants ──────────────────────────────────────────────────────────────

const PHASE_ORDER = splitTypes.PHASE_ORDER;
type Phase = splitTypes.Phase;
type PhaseStatus = splitTypes.PhaseStatus;
type Verdict = splitTypes.Verdict;
type CurrentPhase = splitTypes.CurrentPhase;
const isPhaseStatus = splitTypes.isPhaseStatus;
const isVerdict = splitTypes.isVerdict;
type StatusJson = splitTypes.StatusJson;
type CliArgs = splitTypes.CliArgs;
type TaskContext = splitTypes.TaskContext;
type PipelineState = splitTypes.PipelineState;
type PorcelainEntry = splitGit.PorcelainEntry;

// Stall detection: if no stdout/stderr data arrives within this window, the
// child is assumed hung and gets killed. Override with PIPELINE_STALL_TIMEOUT_MS.
// Default 10 minutes — agent reasoning bursts (Sonnet on a hard plan, Opus on
// a delicate refactor) can sit silent for several minutes between tool calls,
// so the threshold needs to clear normal think-time. Symphony's daemon uses
// 5 min for stuck Codex sessions; we run longer agent calls and prefer to
// over-wait rather than nuke a working session.
// Files maintained by the pipeline itself (script-authored telemetry or
// high-level QA logs appended by sub-Claude). Auto-commit treats these as
// artifacts rather than source changes: they're excluded from the
// "dirty files not covered by handoff.md" check, and bundled into the
// task-artifacts commit so they don't leave the working tree dirty
// between phases.
export const PIPELINE_TELEMETRY_FILES = splitWorktree.PIPELINE_TELEMETRY_FILES;

// ── Module state ───────────────────────────────────────────────────────────

let cliArgs: CliArgs = {
    taskIds: [],
    interactive: false,
    step: false,
    expectPhase: null,
    push: false,
    pr: false,
    reroute: false,
    ship: false,
    dryRun: false,
    fullSend: false,
    force: false,
    allowDivergentBase: false,
};
let ghAvailable = false;
// Last phase session, including the one-off QA session used by its immediate fix-up.
let lastSessionId: string | null = null;

// A completed phase can survive a trailing non-zero exit, but an incomplete
// review must park before it can read a prior round's verdict.
const EXIT_STATUS_TRACKING: Record<splitPolicy.AgentBackendId, { name: string; crashCauses: string; completedNote: string } | null> = {
    claude: null,
    codex: { name: 'Codex', crashCauses: 'out-of-credits, auth, network, or an MCP crash', completedNote: ' (likely MCP warnings)' },
    agy: { name: 'agy', crashCauses: 'agy sign-in (run one interactive `agy` session), model availability (check `agy models`), or network', completedNote: '' },
};
let lastAgentExit: AgentExit | null = null;

export function setCliArgsForTest(next: Partial<CliArgs>): void {
    cliArgs = { ...cliArgs, ...next };
}

export function setLastCodexExitStatusForTest(status: number, backend: splitPolicy.AgentBackendId = 'codex', message: string | null = null): void {
    lastAgentExit = status === 0 ? null : { backend, status, message };
}

export function classifyMergeOutcome(opts: { exitOk: boolean; mergeConfirmed: boolean }): 'tolerate' | 'fail' {
    if (opts.exitOk) return 'tolerate';
    if (opts.mergeConfirmed) return 'tolerate';
    return 'fail';
}

function shipCommand(taskIds: readonly string[]): string {
    return `canon run ${taskIds.map(splitState.shellQuoteArg).join(' ')} --ship`;
}

export function formatMergeFailureMessage(options: {
    prNum: number;
    stderr: string;
    retryTaskIds?: readonly string[];
}): string {
    const message = `Failed to merge PR #${options.prNum}: ${options.stderr.trim() || 'unknown error'}`;
    return options.retryTaskIds
        ? `${message}\nNo local cleanup ran; fix the cause and re-run \`${shipCommand(options.retryTaskIds)}\`.`
        : message;
}

// ── Output helpers ─────────────────────────────────────────────────────────

const die = splitCli.die;
const info = splitCli.info;
const warn = splitCli.warn;

// ── Arg parsing ────────────────────────────────────────────────────────────

// ── File system ────────────────────────────────────────────────────────────

const taskDirFor = splitState.taskDirFor;
const taskDirForRepoRoot = splitState.taskDirForRepoRoot;
const readStatus = splitState.readStatus;
const deriveTopLevelStatus = splitState.deriveTopLevelStatus;

// ── Command runners ────────────────────────────────────────────────────────

const runCommand = splitGit.runCommand;

// ── Git helpers ────────────────────────────────────────────────────────────

const git = splitGit.git;
const gitSafe = splitGit.gitSafe;
const gitSafeAt = splitGit.gitSafeAt;
const gitSafeAtRaw = splitGit.gitSafeAtRaw;
const getBaseBranch = splitGit.getBaseBranch;
// ── Phase status helpers ───────────────────────────────────────────────────

function getCurrentPhase(status: StatusJson): CurrentPhase {
    // Always derive from phases — never trust the top-level pointer on its own.
    // A stale top-level value (e.g. from a hand-edited status.json or an older
    // manual phase-helper run) would otherwise silently route to the wrong phase.
    return deriveTopLevelStatus(status);
}

function getPhaseStatus(status: StatusJson, phase: Phase): PhaseStatus {
    const value = status.phases[phase]?.status;
    return isPhaseStatus(value) ? value : 'pending';
}

function getVerdict(status: StatusJson, phase: 'spec_review' | 'code_review'): Verdict {
    const value = status.phases[phase]?.verdict;
    return isVerdict(value) ? value : '';
}

function getIterations(status: StatusJson): number {
    return splitState.currentLoopReviewRounds(status.phases.code_review);
}

function getTitle(status: StatusJson): string {
    return status.title ?? '(untitled)';
}

// ── Concurrent-run guard ───────────────────────────────────────────────────

/**
 * Die if any task already has a live orchestrator. Checks .canon-pid first
 * (written by the detaching parent before the child starts) then the
 * heartbeat (covers TTY/foreground mode where no .canon-pid is written).
 * Both signals skip our own PID so a detached child doesn't block itself.
 * Exported for unit tests; the default dieImpl is the module-level die().
 */
export function guardConcurrentRun(
    taskIds: string[],
    resolveTaskDir: (id: string) => string,
    dieImpl: (msg: string) => never = die,
): void {
    for (const taskId of taskIds) {
        let taskDir: string;
        try {
            taskDir = resolveTaskDir(taskId);
        } catch {
            continue;
        }

        const pid = readCanonPid(taskDir);
        if (pid !== null && pid !== process.pid) {
            let alive = false;
            try { process.kill(pid, 0); alive = true; } catch { /* ESRCH: gone */ }
            if (alive) {
                dieImpl(
                    `Task '${taskId}' is already running (PID ${pid}).\n` +
                    `  Watch: canon watch ${taskId}  (blocks until it settles — do not poll status.json)\n` +
                    `  Stop:  canon stop ${taskId}`,
                );
            }
        }

        const hb = readHeartbeat(taskDir);
        if (hb !== null && !isHeartbeatStale(hb) && hb.pid !== process.pid) {
            const ageSec = Math.round((Date.now() - hb.last_update_ms) / 1000);
            dieImpl(
                `Task '${taskId}' appears to have a live orchestrator` +
                ` (PID ${hb.pid}, heartbeat ${ageSec}s ago).\n` +
                `  Watch: canon watch ${taskId}  (blocks until it settles — do not poll status.json)\n` +
                `  Stop:  canon stop ${taskId}`,
            );
        }
    }
}

// ── Pipeline state builder ─────────────────────────────────────────────────

// Pinned by main before any phase or task mutation; direct helpers resolve their task fixture.
let runProvider: splitPolicy.Provider | null = null;
let runRoles: splitPolicy.RoleConfig | null = null;
function providerForTasks(taskIds: string[]): splitPolicy.Provider {
    return runProvider ?? splitPolicy.resolveBundleProvider(taskIds.map(splitState.readStatus));
}
function rolesForTasks(taskIds: string[]): splitPolicy.RoleConfig {
    return runRoles ?? splitPolicy.resolveBundleRoles(taskIds.map(splitState.readStatus));
}
function roleName(taskIds: string[], role: splitPolicy.PrimaryAgentRole): string {
    return agentBackendFor(role, rolesForTasks(taskIds)).displayName;
}

export function buildPipelineState(taskIds: string[]): PipelineState {
    const statuses = taskIds.map(splitState.readStatus);
    const tier = splitPolicy.detectTier(statuses);
    const tasks: TaskContext[] = taskIds.map((taskId, i) => {
        const status = statuses[i];
        const codeReview = status.phases.code_review;
        const codeReviewCurrentLoop = splitState.currentLoopReviewRounds(codeReview);
        const codeReviewTotal = codeReview?.iterations_total ?? codeReview?.iterations ?? 0;
        return {
            taskId,
            title: getTitle(status),
            specReviewVerdict: getVerdict(status, 'spec_review'),
            iterations: codeReviewCurrentLoop,
            iterations_current_loop: codeReviewCurrentLoop,
            iterations_total: codeReviewTotal,
            rerouteCount: status.phases.implement?.reroute_count ?? 0,
            status,
        };
    });
    return { tasks, tier, isBundle: taskIds.length > 1, provider: providerForTasks(taskIds), roles: rolesForTasks(taskIds) };
}

// ── Phase assertion ────────────────────────────────────────────────────────

function assertSamePhase(taskIds: string[]): CurrentPhase {
    const phases = taskIds.map(id => getCurrentPhase(readStatus(id)));
    const unique = new Set(phases);
    if (unique.size > 1) {
        die(
            `Bundle tasks are at different phases — cannot proceed.\n` +
            taskIds.map((id, i) => `  ${id}: ${phases[i]}`).join('\n') +
            `\n  Resolve manually then re-run.`
        );
    }
    return phases[0];
}

function backupIndexFile(cwd: string): { restore(): boolean; discard(): void } | null {
    const indexPath = splitGit.gitSafeAt(cwd, 'rev-parse', '--path-format=absolute', '--git-path', 'index');
    if (!indexPath.ok) return null;
    const source = indexPath.stdout.trim();
    const backup = `${source}.canon-autocommit-backup`;
    try {
        fs.copyFileSync(source, backup);
    } catch {
        return null;
    }
    return {
        restore(): boolean {
            try {
                fs.renameSync(backup, source);
                return true;
            } catch {
                return false;
            }
        },
        discard(): void {
            fs.rmSync(backup, { force: true });
        },
    };
}

// A listed task artifact is exempt only when every task that lists it owns it,
// so one bundle member cannot claim another member's artifact.
function ownedTaskArtifactRows(taskIds: readonly string[]): Set<string> {
    const owned = new Set<string>();
    const foreign = new Set<string>();
    for (const taskId of taskIds) {
        for (const file of splitValidation.parseHandoffChangesRows(taskId).files) {
            if (splitValidation.isPipelineOwnedTaskArtifact(file, [taskId])) owned.add(file);
            else foreign.add(file);
        }
    }
    for (const file of foreign) owned.delete(file);
    return owned;
}

function verifyHandoffFilesCommitted(
    taskIds: string[],
    cwd: string,
    handoffFiles: readonly string[],
): void {
    const baseRef = getBaseBranch(taskIds);
    // Gitignored handoff entries (build-generated artifacts) skip the post-commit
    // verification entirely — they cannot appear in `git status` (ignored),
    // `git log` (untracked), or `git diff HEAD` (untracked). The same gitignored
    // exemption is applied upstream in `autoCommitCode` and downstream in
    // `verifyHandoffAgainstDiff`; without it here, the success path still aborts
    // after staging on a perfectly-valid generator+artifact handoff.
    const gitIgnoredHandoffFiles = splitGit.filterGitIgnoredPaths(handoffFiles, cwd);
    // A task's own listed artifacts are exempt too: the pipeline may have
    // rewritten one identical to the base, leaving no commit to find.
    const ownedArtifacts = ownedTaskArtifactRows(taskIds);
    const verifiableHandoffFiles = handoffFiles.filter(f => !gitIgnoredHandoffFiles.has(f) && !ownedArtifacts.has(f));
    if (verifiableHandoffFiles.length === 0) {
        return;
    }
    const postStatus = gitSafeAtRaw(cwd, 'status', '--porcelain=v1', '-uall', '--', ...verifiableHandoffFiles);
    const missing: string[] = [];

    if (!postStatus.ok) {
        die(`Auto-commit coverage check failed: could not inspect post-commit status: ${postStatus.stderr || 'unknown error'}`);
    }

    const stillDirty = splitGit.parsePorcelain(postStatus.stdout);

    for (const filePath of verifiableHandoffFiles) {
        if (stillDirty.has(filePath)) {
            missing.push(`${filePath} — still dirty after auto-commit`);
            continue;
        }
        const committed = gitSafeAt(cwd, 'log', '--format=%H', '--max-count=1', `${baseRef}..HEAD`, '--', filePath);
        if (!committed.ok || !committed.stdout.trim()) {
            missing.push(`${filePath} — no commit touches this path in ${baseRef}..HEAD`);
        }
    }

    // Belt-and-suspenders against the silent-omission case: `git diff HEAD` against
    // every handoff file. If the working tree differs from HEAD on any of them, the
    // file's current content is not in any commit — even if `git status` (above) and
    // `git log` (also above) both said it was. Both of those use the status cache;
    // `git diff HEAD` queries the merkle tree directly. Runs on EVERY return path
    // (this function is called from autoCommitCode's success path AND from every
    // early-return path), so the silent-status-omission failure mode is always caught
    // regardless of which path the auto-commit took. Surfaced 2026-05-07 via canon
    // iteration 3 of handoff-verifier; this is the canonical defense, not the
    // duplicate `git diff HEAD` check that originally lived only in autoCommitCode's
    // success path.
    const wtDiff = gitSafeAtRaw(cwd, 'diff', 'HEAD', '--name-only', '--', ...verifiableHandoffFiles);
    if (!wtDiff.ok) {
        die(`Auto-commit coverage check failed: \`git diff HEAD\` failed: ${wtDiff.stderr || 'unknown error'}`);
    }
    if (wtDiff.stdout.trim()) {
        const stillDifferent = wtDiff.stdout.split('\n').map(s => s.trim()).filter(Boolean).map(splitGit.decodePorcelainPath);
        for (const f of stillDifferent) {
            // Avoid duplicate messages if status already flagged it as still-dirty.
            if (missing.some(m => m.startsWith(`${f} —`))) continue;
            missing.push(`${f} — working tree differs from HEAD (status reported clean — silent-omission failure mode)`);
        }
    }

    if (missing.length > 0) {
        die(
            `Auto-commit coverage check failed: handoff.md lists files that are neither committed nor cleanly staged for review.\n` +
            missing.map(m => `    ${m}`).join('\n') +
            `\n  To recover: \`cd ${cwd} && git diff HEAD\` to inspect, then stage and commit the missing changes manually before code_review.`
        );
    }
}

/**
 * True for paths the pipeline writes itself and that the agent need not list
 * in the handoff Changes table: task artifacts under `tasks/<id>/` and
 * append-only telemetry files. Managed docs (architecture.md, decisions.md,
 * etc.) are deliberately NOT in this set — those are user content; if they're
 * dirty after implement, the agent should list them in Changes.
 */
function isPipelineOwnedPath(filePath: string, taskIds: readonly string[]): boolean {
    if (taskIds.some(id => filePath === `tasks/${id}` || filePath.startsWith(`tasks/${id}/`))) return true;
    return (splitWorktree.PIPELINE_TELEMETRY_FILES as readonly string[]).includes(filePath);
}

/**
 * True iff the bundle's auto-commit step should be skipped because the
 * operator already manually committed and ran `canon task accept`.
 *
 * Three checks (all must hold):
 *   1. Every task in the bundle has `phases.implement.operator_accepted: true`.
 *   2. Current HEAD matches the recorded `operator_accepted_sha` on every task.
 *      Pins the acceptance to a specific commit so a later commit on the
 *      task branch invalidates the skip.
 *   3. The working tree has no source-file dirt outside pipeline-owned paths.
 *      Without this, an operator could accept, then leave new uncommitted
 *      edits, and the next `canon run` would silently bypass auto-commit
 *      against fresh dirty files.
 *
 * Bundle is all-or-nothing — accepting one task's implement but not the
 * others would leave autocommit half-running on the unaccepted tasks.
 */
function implementAcceptedAtHead(taskIds: readonly string[], cwd: string): boolean {
    const allAccepted = taskIds.every(taskId => {
        const status = splitState.readStatus(taskId);
        return status.phases?.implement?.operator_accepted === true;
    });
    if (!allAccepted) return false;

    const head = splitGit.gitSafeAt(cwd, 'rev-parse', 'HEAD');
    if (!head.ok) return false;
    const currentSha = head.stdout.trim();
    if (!currentSha) return false;

    const shaMatch = taskIds.every(taskId => {
        const status = splitState.readStatus(taskId);
        const recorded = (status.phases?.implement?.operator_accepted_sha ?? '').trim();
        return recorded !== '' && recorded === currentSha;
    });
    if (!shaMatch) return false;

    return true;
}

export function operatorAcceptedImplement(taskIds: readonly string[], cwd: string): boolean {
    if (!implementAcceptedAtHead(taskIds, cwd)) return false;

    // Source-tree must be clean (pipeline-owned paths are fine). Skipping
    // auto-commit when the tree has fresh source edits would let them slip
    // straight into code_review.
    const dirty = splitGit.gitSafeAtRaw(cwd, 'status', '--porcelain=v1', '-uall');
    if (!dirty.ok) return false;
    if (dirty.stdout.trim() === '') return true;
    const entries = splitWorktree.withoutCanonNodeModulesLinks(splitGit.parsePorcelainEntries(dirty.stdout), cwd);
    return entries.every(entry => entry.paths.every(file => isPipelineOwnedPath(file, taskIds)));
}

type ScopeSnapshot = Map<string, string>;

export function diffScopeSnapshots(before: ScopeSnapshot, after: ScopeSnapshot, exempt: ReadonlySet<string>): string[] {
    const paths = new Set([...before.keys(), ...after.keys()]);
    return [...paths].filter(filePath => !exempt.has(filePath) && before.get(filePath) !== after.get(filePath)).sort();
}

function snapshotOutsideArtifacts(cwd: string, taskIds: readonly string[]):
    { ok: true; snap: ScopeSnapshot } | { ok: false; error: string } {
    const status = gitSafeAtRaw(cwd, 'status', '--porcelain=v1', '-uall');
    if (!status.ok) return { ok: false, error: status.stderr || 'git status failed' };
    const head = gitSafeAtRaw(cwd, 'rev-parse', 'HEAD');
    if (!head.ok || head.stdout.trim() === '') return { ok: false, error: head.stderr || 'git rev-parse HEAD failed' };
    const entries = splitGit.parsePorcelainEntries(status.stdout);
    const statusByPath = new Map<string, string>();
    for (const entry of entries) {
        for (const filePath of porcelainEntryPaths(entry)) statusByPath.set(filePath, `${entry.indexStatus}${entry.worktreeStatus}`);
    }
    for (const taskId of taskIds) {
        const statusPath = `tasks/${taskId}/status.json`;
        if (!statusByPath.has(statusPath)) statusByPath.set(statusPath, '  ');
    }
    const snap: ScopeSnapshot = new Map();
    snap.set('[git HEAD]', head.stdout.trim());
    try {
        for (const [filePath, xy] of statusByPath) {
            const absolute = path.join(cwd, filePath);
            let fingerprint: string;
            try {
                const stat = fs.lstatSync(absolute);
                if (stat.isSymbolicLink()) fingerprint = `symlink:${fs.readlinkSync(absolute)}`;
                else if (stat.isDirectory()) fingerprint = 'dir';
                else if (stat.isFile()) fingerprint = createHash('sha256').update(fs.readFileSync(absolute)).digest('hex');
                else fingerprint = `other:${stat.mode}`;
            } catch (error) {
                if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
                fingerprint = 'absent';
            }
            snap.set(filePath, `${xy}:${fingerprint}`);
        }
    } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
    return { ok: true, snap };
}

const ARTIFACT_FIXUP_MAX_ATTEMPTS = 2;

function fixupTaskContexts(taskIds: readonly string[]): TaskContext[] {
    return taskIds.map(taskId => {
        const status = splitState.readStatus(taskId);
        return { taskId, title: status.title ?? taskId, specReviewVerdict: '', iterations: 0,
            iterations_current_loop: 0, iterations_total: 0, rerouteCount: 0, status };
    });
}

async function fixUpOwnArtifactRefs(opts: {
    phase: 'implement' | 'qa' | 'code_review'; taskIds: string[]; cwd: string; sessionId: string | null;
    artifactNames: readonly string[]; runSession: (prompt: string) => Promise<boolean>; onStop?: (message: string) => never;
}): Promise<void> {
    const artifacts = opts.taskIds.flatMap(taskId => opts.artifactNames.map(name => `tasks/${taskId}/${name}`));
    const checkerPath = path.join(REPO_ROOT, 'scripts', 'docs-refs-check.mjs');
    const consequence = opts.phase === 'implement'
        ? 'Committing as before; the --pr docs-refs gate will stop on these findings, and a pre-commit hook may also reject the commit.'
        : 'Fix them before --pr; its docs-refs gate will stop on them.';
    const runCheck = () => splitValidation.runDocsRefsCheck(opts.cwd, checkerPath);
    const filter = (result: splitValidation.DocsRefsRunResult) =>
        result.kind === 'findings' ? splitValidation.filterArtifactFindings(result.findings, artifacts) : [];
    const initial = runCheck();
    if (initial.kind === 'absent' || initial.kind === 'clean') return;
    if (initial.kind === 'error') {
        warn(`Artifact fix-up skipped: docs-refs-check could not run in ${opts.cwd}:\n${initial.output}`);
        return;
    }
    let own = filter(initial);
    if (own.length === 0) return;
    if (!opts.sessionId) {
        const role = opts.phase === 'implement' ? 'implementer' : opts.phase === 'qa' ? 'qa' : 'reviewer';
        const agent = splitPolicy.roleBackendId(role, rolesForTasks(opts.taskIds));
        warn(`docs-refs-check found broken references in the ${opts.phase} artifacts, but no ${agent} session is available to fix them:\n` +
            `${own.map(f => f.raw).join('\n')}\n${consequence}`);
        return;
    }
    const exempt = new Set<string>(artifacts);
    for (const taskId of opts.taskIds) {
        for (const name of ['metrics.md', '.heartbeat.json', '.canon-pid', '.canon-run.log']) exempt.add(`tasks/${taskId}/${name}`);
    }
    for (let attempt = 1; attempt <= ARTIFACT_FIXUP_MAX_ATTEMPTS; attempt += 1) {
        const pre = snapshotOutsideArtifacts(opts.cwd, opts.taskIds);
        if (!pre.ok) {
            warn(`Artifact fix-up skipped: could not inspect the working tree before the fix session (${pre.error}).`);
            return;
        }
        info(`Artifact fix-up (attempt ${attempt}/${ARTIFACT_FIXUP_MAX_ATTEMPTS}): resuming the ${opts.phase} session to fix ${own.length} broken reference(s) in ${artifacts.join(', ')}.`);
        let ok = false;
        try {
            ok = await opts.runSession(promptArtifactFixup({ phase: opts.phase, findings: own.map(f => f.raw), artifacts,
                attempt, maxAttempts: ARTIFACT_FIXUP_MAX_ATTEMPTS }));
        } catch (error) {
            if (!isAgentSessionError(error)) throw error;
            warn(`Artifact fix-up session failed: ${error.reason}`);
        }
        const post = snapshotOutsideArtifacts(opts.cwd, opts.taskIds);
        if (!post.ok) {
            const cause = `Artifact fix-up stopped the run: could not inspect the working tree after the fix session (${post.error})`;
            if (opts.onStop) opts.onStop(cause);
            die(`${cause}. Nothing was committed; inspect the tree before re-running.`);
            return;
        }
        const changed = diffScopeSnapshots(pre.snap, post.snap, exempt);
        if (changed.length > 0) {
            const cause = `Artifact fix-up stopped the run: the ${opts.phase} fix session changed files outside its own artifacts:\n` +
                `${changed.map(file => `    ${file}`).join('\n')}`;
            if (opts.onStop) opts.onStop(cause);
            die(`${cause}\nNothing was committed. Review and revert those changes, then re-run canon run ${opts.taskIds.join(' ')}.`);
        }
        if (!ok) {
            warn(`Artifact fix-up failed; remaining findings:\n${own.map(f => f.raw).join('\n')}\n${consequence}`);
            return;
        }
        const checked = runCheck();
        if (checked.kind === 'absent') return;
        if (checked.kind === 'error') {
            warn(`Artifact fix-up could not re-run docs-refs-check in ${opts.cwd}:\n${checked.output}`);
            return;
        }
        own = filter(checked);
        if (own.length === 0) {
            info('Artifact fix-up fixed the broken references.');
            return;
        }
    }
    warn(`docs-refs-check still reports broken references in the ${opts.phase} artifacts after ${ARTIFACT_FIXUP_MAX_ATTEMPTS} fix-up attempts:\n` +
        `${own.map(f => f.raw).join('\n')}\n${consequence}`);
}

function stopReviewFixup(taskIds: string[], cause: string): never {
    const recovery = codeReviewResetCommands(taskIds);
    const reason = `${cause}\nCode review is auto-blocked for the full task set. Recover with: ${recovery}; then canon run ${taskIds.join(' ')}.`;
    warn(reason);
    splitState.autoBlockPhase(taskIds, 'code_review', phaseIterationCount(taskIds, 'code_review'), reason);
    splitCli.setExitReason(reason);
    process.exit(2);
}

async function fixUpReviewArtifactRefs(taskIds: string[], cwd: string, sessionId: string | null): Promise<void> {
    if (!taskIds.every(taskId => getPhaseStatus(splitState.readStatus(taskId), 'code_review') === 'done')) return;

    const assignment = rolesForTasks(taskIds);
    const reviewer = agentBackendFor('reviewer', assignment);
    const checkVerdicts = (): void => {
        for (const taskId of taskIds) {
            let content: string | null = null;
            try { content = fs.readFileSync(path.join(taskDirFor(taskId), 'review.md'), 'utf8'); } catch { /* missing */ }
            const checked = content === null ? null : splitValidation.extractCheckedVerdict(content);
            const recorded = getVerdict(splitState.readStatus(taskId), 'code_review');
            if (checked !== recorded) {
                stopReviewFixup(taskIds,
                    `Artifact fix-up verdict guard failed for task '${taskId}': checked verdict '${checked ?? 'none'}' in review.md differs from recorded verdict '${recorded || 'none'}'.`);
            }
        }
    };

    await fixUpOwnArtifactRefs({
        phase: 'code_review', taskIds, cwd, sessionId, artifactNames: ['review.md'],
        onStop: cause => stopReviewFixup(taskIds, cause),
        runSession: async prompt => {
            try {
                const result = await reviewer.run({ role: 'reviewer', phase: 'code_review', tasks: fixupTaskContexts(taskIds), prompt,
                    interactive: false, resumeId: sessionId,
                    metricsContext: { taskId: taskIds[0], phase: 'code_review_fixup', activeCwd: cwd }, cwd, wrapForResume: false });
                return result.exitCode === 0;
            } finally {
                checkVerdicts();
            }
        },
    });
}

async function fixUpImplementArtifactRefs(taskIds: string[], cwd: string): Promise<void> {
    if (operatorAcceptedImplement(taskIds, cwd)) return;
    const sessionId = splitState.usableSessionId(taskIds, 'implementer', rolesForTasks(taskIds));
    await fixUpOwnArtifactRefs({ phase: 'implement', taskIds, cwd, sessionId, artifactNames: ['handoff.md'],
        runSession: async prompt => {
            const result = await agentBackendFor('implementer', rolesForTasks(taskIds)).run({ role: 'implementer', phase: 'implement',
                tasks: fixupTaskContexts(taskIds), prompt, interactive: false, resumeId: sessionId,
                metricsContext: { taskId: taskIds[0], phase: 'implement_fixup', activeCwd: cwd }, cwd, wrapForResume: false });
            return result.exitCode === 0;
        },
    });
}

/** Retry a failed implement commit before code_review reads committed history. */
export async function retryImplementAutoCommitAtReviewEntry(taskIds: string[], cwd: string): Promise<boolean> {
    if (implementAcceptedAtHead(taskIds, cwd)) return false;

    const handoffFiles = new Set<string>();
    for (const taskId of taskIds) {
        for (const file of splitValidation.parseHandoffChangesRows(taskId).files) handoffFiles.add(file);
    }
    if (handoffFiles.size === 0) return false;

    const status = splitGit.gitSafeAtRaw(cwd, 'status', '--porcelain=v1', '-uall');
    if (!status.ok) return false;
    const entries = splitWorktree.withoutCanonNodeModulesLinks(splitGit.parsePorcelainEntries(status.stdout), cwd);
    if (!entries.some(entry => entry.paths.some(file => handoffFiles.has(file)))) return false;

    splitCli.info('Retrying the implement auto-commit that did not complete…');
    await fixUpImplementArtifactRefs(taskIds, cwd);
    autoCommitCode(taskIds, cwd);
    return true;
}

export function autoCommitCode(taskIds: string[], cwd = REPO_ROOT): void {
    const primaryStatus = splitState.readStatus(taskIds[0]);
    const title = getTitle(primaryStatus);

    if (operatorAcceptedImplement(taskIds, cwd)) {
        splitCli.info('Auto-commit skipped — implement phase was operator-accepted (canon task accept) and HEAD still matches the accepted SHA.');
        return;
    }

    const allHandoffFiles = new Set<string>();
    const listedPaths: Array<{ taskId: string; file: string }> = [];
    const allMalformed: Array<{ taskId: string; cell: string; reason: string }> = [];
    for (const taskId of taskIds) {
        const { files, malformed } = splitValidation.parseHandoffChangesRows(taskId);
        for (const file of files) {
            allHandoffFiles.add(file);
            listedPaths.push({ taskId, file });
        }
        for (const entry of malformed) {
            allMalformed.push({ taskId, cell: entry.cell, reason: entry.reason });
        }
    }
    if (allMalformed.length > 0) {
        const lines = allMalformed.map(m => `    [${m.taskId}] '${m.cell}': ${m.reason}`);
        splitCli.die(
            `Auto-commit aborted: handoff.md Changes table has malformed rows.\n` +
            lines.join('\n') +
            `\n  Fix each row to a comma-separated list of paths in the form \`path/to/file.ext\` (or [path/to/file.ext](url)),\n` +
            `  optionally followed by a short note after the last path. Wildcards and unfilled \`<placeholder>\` rows are not accepted.`
        );
    }

    if (allHandoffFiles.size === 0) {
        // Empty handoff Changes table is hostile when the working tree has
        // *source-file* changes: it means the agent made changes but didn't
        // (or couldn't) populate the table, so auto-commit can't proceed AND
        // the downstream code-review step will read working-tree diff instead
        // of a real commit — a silent-false-success class. Distinguish:
        //   - Clean tree (or only pipeline-owned dirty paths) → genuinely no
        //     source changes. Silent return — preserves the legitimate "implement
        //     decided no source change was needed" path.
        //   - Source-file dirty paths present → bug. Hard fail so the operator
        //     sees it.
        //
        // (Pre-2026-05-18 this branch unconditionally warned and returned. The
        // source-dirty class slipped through silently; surfaced via the
        // pr-at-complete pipeline run where Codex's handoff used markdown-link
        // path syntax that the parser missed.)
        const dirtyCheck = splitGit.gitSafeAtRaw(cwd, 'status', '--porcelain=v1', '-uall');
        if (!dirtyCheck.ok) {
            splitCli.die(`Auto-commit aborted: handoff.md Changes table empty AND failed to inspect dirty files: ${dirtyCheck.stderr || 'unknown error'}`);
        }
        const entries = splitWorktree.withoutCanonNodeModulesLinks(splitGit.parsePorcelainEntries(dirtyCheck.stdout), cwd);
        const allDirty = new Set(entries.flatMap(entry => entry.paths));
        const sourceDirty = [...allDirty].filter(f => !isPipelineOwnedPath(f, taskIds));
        if (sourceDirty.length > 0) {
            splitCli.die(
                `Auto-commit aborted: handoff.md Changes table is empty but the working tree has\n` +
                `  source-file changes outside the pipeline-owned paths.\n` +
                `  This usually means the agent made changes but did not populate the Changes table\n` +
                `  in handoff.md — or the table format was not recognized by the parser (backtick\n` +
                `  paths and markdown links are both supported as of 2026-05-18).\n` +
                `  Dirty source files (truncated to first 20):\n` +
                sourceDirty.slice(0, 20).map(f => `    ${f}`).join('\n') +
                `\n  Resolve manually: fix handoff.md or commit/discard the dirty files.`,
            );
        }
        return;
    }

    const handoffFiles = [...allHandoffFiles];

    // `-uall` expands new directories into individual file entries. Without it,
    // `git status --porcelain` emits one `?? dir/` line per new directory, which
    // drops every file inside from the staged set (wall-textures regression,
    // 2026-04-17).
    const dirtyResult = splitGit.gitSafeAtRaw(cwd, 'status', '--porcelain=v1', '-uall');
    if (!dirtyResult.ok) {
        splitCli.die(`Auto-commit aborted: failed to inspect dirty files: ${dirtyResult.stderr || 'unknown error'}`);
    }
    if (!dirtyResult.stdout.trim()) {
        verifyHandoffFilesCommitted(taskIds, cwd, handoffFiles);
        splitCli.info('No uncommitted changes to auto-commit.');
        return;
    }

    const entries = splitGit.parsePorcelainEntries(dirtyResult.stdout);
    const workspaceDirs = splitWorktree.workspaceDirsForNodeModulesEntries(entries, { emitWarnings: false });
    const verifiedLinks = new Set<string>();
    for (const entry of entries) {
        const link = splitWorktree.exemptNodeModulesPath(entry, cwd, workspaceDirs);
        if (link !== null) verifiedLinks.add(splitWorktree.normalizeGitPath(link));
    }

    const listedLinks = listedPaths.filter(({ file }) => verifiedLinks.has(splitWorktree.normalizeGitPath(file)));
    if (listedLinks.length > 0) {
        const lines = listedLinks.map(({ taskId, file }) => `    [${taskId}] ${file}`);
        splitCli.die(
            `Auto-commit aborted: handoff.md Changes table lists canon's own node_modules link, which canon never commits.\n` +
            lines.join('\n') +
            `\n  Remove each listed link row from the Changes table, or remove the link from a row that lists other files. Then run again.\n` +
            `  If you are removing a link that git already tracks, commit the removal and the task's other changes yourself instead. Keep the row only if the base branch has the link.\n` +
            `  Then run \`canon task accept ${taskIds.join(' ')} implement\`.`,
        );
    }

    const dirtyFiles = new Set(entries.flatMap(entry => entry.paths));
    const toStage = handoffFiles.filter(f => dirtyFiles.has(f));
    // Gitignored handoff entries — typically build-generated artifacts like
    // `public/sitemap.xml` that Codex legitimately references in the Changes
    // table to describe build output. They will never appear in
    // `git diff base...HEAD` (not tracked), never show in `git status` (ignored),
    // and `ls-files --error-unmatch` rejects them. Exempt them from the
    // existence/tracked checks below — the script that generated them is the
    // real change and should be listed alongside.
    const gitIgnoredHandoffFiles = splitGit.filterGitIgnoredPaths(handoffFiles, cwd);

    // Verify every handoff file is accounted for. If a handoff entry isn't
    // dirty, it must either (a) exist on disk AND be tracked (= already
    // committed / clean), or (b) have already been committed in baseRef..HEAD
    // — covers files deleted or renamed in an earlier commit on this branch
    // (refactor pattern: round 1 deletes ProjectContext.tsx, round 2 review
    // fixes don't re-touch it, but handoff still lists it as a Change).
    //
    // Case (b) accepts an already-committed deletion in the pre-stage check.
    // Stage-path filtering below also handles index-staged removals.
    const missing: string[] = [];
    const baseRefForLog = splitGit.getBaseBranch(taskIds);
    // A task's own listed artifacts are not checked here either; see
    // verifyHandoffFilesCommitted.
    const ownedArtifacts = ownedTaskArtifactRows(taskIds);
    for (const f of allHandoffFiles) {
        if (dirtyFiles.has(f)) continue;
        if (gitIgnoredHandoffFiles.has(f)) continue;
        if (ownedArtifacts.has(f)) continue;
        const exists = fs.existsSync(path.join(cwd, f));
        if (!exists) {
            // Path is absent from the working tree — accept it if a commit on
            // this branch already touched it (delete, rename, or modify-then-
            // delete-in-later-commit all show up here).
            const committed = splitGit.gitSafeAt(cwd, 'log', '--format=%H', '--max-count=1', `${baseRefForLog}..HEAD`, '--', f);
            if (committed.ok && committed.stdout.trim()) {
                continue;
            }
            missing.push(`${f} — listed in handoff but missing from working tree (and no commit in ${baseRefForLog}..HEAD touches this path)`);
            continue;
        }
        const tracked = gitSafeAt(cwd, 'ls-files', '--error-unmatch', '--', f).ok;
        if (!tracked) {
            missing.push(`${f} — untracked on disk but git status did not report it (report this as a bug)`);
        }
    }
    if (missing.length > 0) {
        splitCli.die(
            `Auto-commit aborted: handoff.md lists files that can't be staged:\n` +
            missing.map(m => `    ${m}`).join('\n') +
            `\n  Verify the files exist and fix handoff.md's Changes table, or stage manually.`
        );
    }

    const stagedBefore = splitGit.gitSafeAt(cwd, 'diff', '--cached', '--name-only');
    const stagedBeforeUnexpected = stagedBefore.ok
        ? splitValidation.findStagedFilesOutsideHandoff(stagedBefore.stdout, allHandoffFiles)
        : [];
    if (!stagedBefore.ok) {
        splitCli.die(`Auto-commit aborted: failed to inspect staged files: ${stagedBefore.stderr || 'unknown error'}`);
    }
    if (stagedBeforeUnexpected.length > 0) {
        splitCli.die(
            `Auto-commit aborted: staged files are not covered by handoff.md.\n` +
            `  Staged files:\n${stagedBeforeUnexpected.map(f => `    ${f}`).join('\n')}\n` +
            `  Unstage them or list them in handoff.md before rerunning.`
        );
    }

    if (toStage.length === 0) {
        verifyHandoffFilesCommitted(taskIds, cwd, handoffFiles);
        splitCli.info('Handoff files are already committed or unchanged — skipping auto-commit.');
        return;
    }

    // Stage every handoff path, not just paths reported by `git status`. This is
    // idempotent for clean files and avoids porcelain-output or racy-status
    // omissions dropping a valid handoff file from the commit.
    //
    // A staged removal has nothing left in the index or working tree for
    // `git add` to match. It still needs the commit below. A gitignored entry
    // is never staged: `git add` refuses it and fails the whole call. The
    // default `check-ignore` does not report tracked files, so a tracked file
    // matching an ignore rule stays in the stage set.
    const stageable = splitGit.filterStageablePaths(
        handoffFiles.filter(f => !gitIgnoredHandoffFiles.has(f)),
        cwd,
    );
    if (stageable.length > 0) {
        // `git add` can fail after staging some paths. Copy the index file first
        // so a failure restores it byte for byte, keeping anything staged
        // beforehand (including intent-to-add entries).
        const indexBackup = backupIndexFile(cwd);
        const addResult = splitGit.gitSafeAt(cwd, 'add', '-A', '--', ...stageable);
        if (!addResult.ok) {
            // An add that never took the index lock staged nothing; the index may
            // now belong to another git process, so leave it alone.
            if (/index\.lock/.test(addResult.stderr)) indexBackup?.discard();
            else if (!indexBackup?.restore()) splitGit.gitSafeAt(cwd, 'reset', 'HEAD', '--', ...handoffFiles);
            die(`Failed to stage files: ${addResult.stderr || 'unknown error'}`);
        }
        indexBackup?.discard();
    }

    const preCheck = splitGit.gitSafeAtRaw(cwd, 'status', '--porcelain=v1', '-uall');
    const remaining = preCheck.ok ? splitValidation.findUncoveredTrackedChanges(preCheck.stdout, allHandoffFiles) : [];
    const stagedAfter = splitGit.gitSafeAt(cwd, 'diff', '--cached', '--name-only');
    const stagedAfterUnexpected = stagedAfter.ok
        ? splitValidation.findStagedFilesOutsideHandoff(stagedAfter.stdout, allHandoffFiles)
        : [];
    if (!preCheck.ok) {
        splitGit.gitSafeAt(cwd, 'reset', 'HEAD', '--', ...handoffFiles);
        splitCli.die(`Auto-commit aborted: failed to inspect working tree after staging: ${preCheck.stderr || 'unknown error'}`);
    }
    if (remaining.length > 0) {
        splitGit.gitSafeAt(cwd, 'reset', 'HEAD', '--', ...handoffFiles);
        splitCli.die(
            `Auto-commit aborted: working tree has source changes not covered by handoff.md.\n` +
            `  Dirty files:\n${remaining.map(l => `    ${l}`).join('\n')}\n` +
            `  Fix handoff.md to list all changed files (including both sides of renames),\n` +
            `  or stage and commit manually.`
        );
    }
    if (!stagedAfter.ok) {
        splitGit.gitSafeAt(cwd, 'reset', 'HEAD', '--', ...handoffFiles);
        splitCli.die(`Auto-commit aborted: failed to inspect staged files: ${stagedAfter.stderr || 'unknown error'}`);
    }
    if (stagedAfterUnexpected.length > 0) {
        splitGit.gitSafeAt(cwd, 'reset', 'HEAD', '--', ...handoffFiles);
        splitCli.die(
            `Auto-commit aborted: staged files are not covered by handoff.md.\n` +
            `  Staged files:\n${stagedAfterUnexpected.map(f => `    ${f}`).join('\n')}\n` +
            `  Unstage them or list them in handoff.md before rerunning.`
        );
    }
    if (!stagedAfter.stdout.trim()) {
        verifyHandoffFilesCommitted(taskIds, cwd, handoffFiles);
        splitCli.info('Handoff files are already committed or unchanged — skipping auto-commit.');
        return;
    }

    const idSuffix = taskIds.length > 1 ? `[${taskIds.join(', ')}]` : `[${taskIds[0]}]`;
    const message = `${title} ${idSuffix}`;
    const commitResult = splitGit.gitSafeAt(cwd, 'commit', '-m', message);
    if (!commitResult.ok) {
        splitCli.die(`Auto-commit failed: ${commitResult.stderr || 'unknown error'}`);
    }
    // verifyHandoffFilesCommitted now also runs `git diff HEAD` and aborts if any
    // handoff file's working-tree state still differs from HEAD — covering both the
    // success path (here) and every early-return path above.
    verifyHandoffFilesCommitted(taskIds, cwd, handoffFiles);
    const stagedCount = stagedAfter.stdout.trim().split('\n').filter(Boolean).length;
    info(`Auto-committed ${stagedCount} file(s): ${message}`);
}

function humanReviewAllowedPath(
    taskIds: string[],
    affectedManagedDocs: ReadonlySet<string>,
    filePath: string,
    affectedPrefixes: ReadonlySet<string> = new Set(),
): boolean {
    return classifyHumanReviewPath(taskIds, affectedManagedDocs, affectedPrefixes, filePath).allowed;
}

function porcelainEntryPaths(entry: PorcelainEntry): string[] {
    const untrackedPath = splitWorktree.untrackedPorcelainPath(entry);
    return untrackedPath === null ? entry.paths : [untrackedPath];
}

type HumanReviewPathDecision = {
    allowed: boolean;
    stagePath: string | null;
};

function classifyHumanReviewPath(
    taskIds: readonly string[],
    affectedManagedDocs: ReadonlySet<string>,
    affectedPrefixes: ReadonlySet<string>,
    filePath: string,
): HumanReviewPathDecision {
    if (splitWorktree.isNodeModulesEntryPath(filePath)) return { allowed: false, stagePath: null };

    const normalizedPath = splitWorktree.normalizeGitPath(filePath);
    for (const taskId of taskIds) {
        const taskPath = `tasks/${taskId}`;
        if (normalizedPath === taskPath || normalizedPath.startsWith(`${taskPath}/`)) {
            return { allowed: true, stagePath: taskPath };
        }
    }
    for (const telemetryPath of splitWorktree.PIPELINE_TELEMETRY_FILES) {
        if (normalizedPath === telemetryPath.normalize('NFC')) {
            return { allowed: true, stagePath: telemetryPath };
        }
    }
    for (const managedDoc of affectedManagedDocs) {
        if (normalizedPath === managedDoc.normalize('NFC')) {
            return { allowed: true, stagePath: managedDoc };
        }
    }
    for (const prefix of affectedPrefixes) {
        if (normalizedPath.startsWith(prefix.normalize('NFC'))) {
            return { allowed: true, stagePath: prefix };
        }
    }
    return { allowed: false, stagePath: null };
}

/**
 * Pathspec args that exclude every verified-exempt `node_modules` entry that
 * falls under `relPath` from an `-A` add. Applies to every staged path —
 * directory-form prefixes (`dist/`) and exact non-directory paths alike
 * (`tasks/<id>`) — because a workspace can resolve inside either shape; the
 * exclusion is a no-op when nothing exempt is nested under it.
 */
function nodeModulesExclusionArgs(relPath: string, exemptNodeModulesPaths: ReadonlySet<string>): string[] {
    const prefix = (relPath.endsWith('/') ? relPath : `${relPath}/`).normalize('NFC');
    return [...exemptNodeModulesPaths]
        .filter(exemptPath => exemptPath.normalize('NFC').startsWith(prefix))
        .map(exemptPath => `:(exclude,literal)${exemptPath}`);
}

export function buildHumanReviewStagePaths(
    taskIds: string[],
    affectedManagedDocs: ReadonlySet<string>,
    dirtyEntries: readonly PorcelainEntry[],
    affectedPrefixes: ReadonlySet<string> = new Set(),
): string[] {
    const stageCandidates = new Set<string>();
    for (const entry of dirtyEntries) {
        for (const filePath of porcelainEntryPaths(entry)) {
            const decision = classifyHumanReviewPath(
                taskIds,
                affectedManagedDocs,
                affectedPrefixes,
                filePath,
            );
            if (decision.allowed && decision.stagePath !== null) {
                stageCandidates.add(decision.stagePath);
            }
        }
    }

    const stagePaths: string[] = [];
    for (const taskId of taskIds) {
        const taskPath = `tasks/${taskId}`;
        if (stageCandidates.has(taskPath)) stagePaths.push(taskPath);
    }
    for (const relPath of splitWorktree.PIPELINE_TELEMETRY_FILES) {
        if (stageCandidates.has(relPath)) stagePaths.push(relPath);
    }
    for (const relPath of affectedManagedDocs) {
        if (stageCandidates.has(relPath)) stagePaths.push(relPath);
    }
    for (const prefix of affectedPrefixes) {
        if (stageCandidates.has(prefix)) stagePaths.push(prefix);
    }
    return stagePaths;
}

/**
 * Returns the path to the repo's pull-request template if one exists at any
 * of GitHub's recognized locations, or `null` if not. Exported for testing.
 */
export function findPullRequestTemplate(repoRoot: string): string | null {
    // GitHub recognizes both lowercase and uppercase basenames at three
    // canonical locations (`.github/`, `docs/`, repo root). On case-insensitive
    // filesystems (macOS, Windows) the variants collide; on case-sensitive
    // ones (Linux servers, CI runners) they are distinct files. Probe both
    // casings at each location so canon doesn't silently miss a template
    // because the repo happens to use the uppercase form.
    const candidates = [
        path.join(repoRoot, '.github', 'pull_request_template.md'),
        path.join(repoRoot, '.github', 'PULL_REQUEST_TEMPLATE.md'),
        path.join(repoRoot, 'docs', 'pull_request_template.md'),
        path.join(repoRoot, 'docs', 'PULL_REQUEST_TEMPLATE.md'),
        path.join(repoRoot, 'pull_request_template.md'),
        path.join(repoRoot, 'PULL_REQUEST_TEMPLATE.md'),
    ];
    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) return candidate;
    }
    return null;
}

/**
 * Returns canon’s configured PR body, or `null` to fall through to the QA body,
 * repository template, or commit-subject fallback.
 *
 * Default behavior (1.3.0+) is `null` — no body, no canon attribution.
 * Adopters who want the prior "Auto-generated by canon-ai" lead can set
 * `CANON_PR_BODY` to a template string. Placeholders:
 *   - `$LABEL` → the task ID(s) (single or comma-joined)
 *   - `$TITLE` → the PR title
 *
 * Exported for unit testing.
 */
export function resolveCanonPrBody(
    taskIds: readonly string[],
    title: string,
    env: NodeJS.ProcessEnv = process.env,
): string | null {
    const template = env.CANON_PR_BODY;
    if (template === undefined || template === '') return null;
    const label = taskIds.length === 1 ? taskIds[0] : taskIds.join(', ');
    return template.replaceAll('$LABEL', label).replaceAll('$TITLE', title);
}

type QaPrBodyResolution =
    | { kind: 'body-file'; path: string }
    | { kind: 'fallback'; reason: string };

export function resolveQaPrBody(taskIds: readonly string[], activeCwd: string): QaPrBodyResolution {
    if (taskIds.length !== 1) {
        return { kind: 'fallback', reason: 'bundle: per-task pr-body.md files are not combined in this version' };
    }

    const prBodyPath = path.join(activeCwd, 'tasks', taskIds[0], 'pr-body.md');
    if (!splitValidation.isPrBodyTemplate(prBodyPath)) {
        return { kind: 'body-file', path: prBodyPath };
    }

    return {
        kind: 'fallback',
        reason: fs.existsSync(prBodyPath) ? 'pr-body.md is still the stub template' : 'pr-body.md not found',
    };
}

export function commitQaArtifacts(taskIds: string[], cwd: string): void {
    const affectedManagedDocs = new Set<string>(resolveDocsFreshness(requireDocsFreshnessConfig(cwd), null).admitted);

    const dirtyResult = gitSafeAtRaw(cwd, 'status', '--porcelain=v1', '-uall');
    if (!dirtyResult.ok) {
        die(`QA-end commit aborted: failed to inspect dirty files: ${dirtyResult.stderr || 'unknown error'}`);
    }

    const dirtyEntries = splitGit.parsePorcelainEntries(dirtyResult.stdout);
    if (dirtyEntries.length === 0) return;
    const workspaceDirs = splitWorktree.workspaceDirsForNodeModulesEntries(dirtyEntries);

    const exemptNodeModulesPaths = new Set<string>();
    const unexpected: PorcelainEntry[] = [];
    for (const entry of dirtyEntries) {
        const exemptPath = splitWorktree.exemptNodeModulesPath(entry, cwd, workspaceDirs);
        if (exemptPath !== null) {
            exemptNodeModulesPaths.add(exemptPath);
            continue;
        }
        if (!porcelainEntryPaths(entry).every(filePath => humanReviewAllowedPath(taskIds, affectedManagedDocs, filePath))) {
            unexpected.push(entry);
        }
    }
    if (unexpected.length > 0) {
        die(
            `QA-end commit aborted: working tree has dirty files outside the QA-end allowlist.\n` +
            unexpected.map(entry => `  ${entry.raw}`).join('\n') + '\n' +
            `The allowlist is: tasks/<id>/, PIPELINE_TELEMETRY_FILES, and all admitted docs (protected plus mapped in .canon/config.json, minus flag-only).\n` +
            `Source or test edits must be committed during the implement phase, not left dirty at QA-end.`
        );
    }

    const stagePaths = new Set(buildHumanReviewStagePaths(taskIds, affectedManagedDocs, dirtyEntries));
    if (stagePaths.size === 0) return;

    const stagedBefore = gitSafeAt(cwd, 'diff', '--cached', '--name-only');
    if (!stagedBefore.ok) {
        die(`QA-end commit aborted: could not inspect staged files: ${stagedBefore.stderr || 'unknown error'}`);
    }
    const stagedBeforeUnexpected = stagedBefore.stdout
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean)
        .map(splitGit.decodePorcelainPath)
        .filter(filePath => !humanReviewAllowedPath(taskIds, affectedManagedDocs, filePath));
    if (stagedBeforeUnexpected.length > 0) {
        die(
            `QA-end commit aborted: staged files outside the QA-end allowlist:\n` +
            stagedBeforeUnexpected.map(filePath => `    ${filePath}`).join('\n')
        );
    }

    for (const relPath of splitGit.filterStageablePaths([...stagePaths], cwd)) {
        const exclusions = nodeModulesExclusionArgs(relPath, exemptNodeModulesPaths);
        const addResult = gitSafeAt(cwd, 'add', '-A', '--', relPath, ...exclusions);
        if (!addResult.ok) {
            die(`QA-end commit aborted: failed to stage ${relPath}: ${addResult.stderr || 'unknown error'}`);
        }
    }

    const stagedResult = gitSafeAt(cwd, 'diff', '--cached', '--name-only');
    if (!stagedResult.ok) {
        die(`QA-end commit aborted: could not inspect staged files after add: ${stagedResult.stderr || 'unknown error'}`);
    }
    const stagedNames = stagedResult.stdout.split('\n').map(line => line.trim()).filter(Boolean)
        .map(splitGit.decodePorcelainPath);
    if (stagedNames.length === 0) return;
    const stagedUnexpected = stagedNames.filter(filePath => !humanReviewAllowedPath(taskIds, affectedManagedDocs, filePath));
    if (stagedUnexpected.length > 0) {
        die(
            `QA-end commit aborted: staged files escaped the QA-end allowlist:\n` +
            stagedUnexpected.map(filePath => `    ${filePath}`).join('\n')
        );
    }

    const label = taskIds.length === 1 ? taskIds[0] : taskIds.join(', ');
    const commitMessage = `chore: QA artifacts for ${label}`;
    const commitResult = gitSafeAt(cwd, 'commit', '-m', commitMessage);
    if (!commitResult.ok) {
        die(`QA-end commit aborted: ${commitResult.stderr || 'unknown error'}`);
    }

    info(`Committed QA artifacts: ${commitMessage}`);
}

function createDraftPRForTask(taskIds: string[], branchName: string): void {
    if (!ghAvailable) die('--pr requires the gh CLI, but it is not available.');
    const baseBranch = getBaseBranch(taskIds);
    const title = getTitle(splitState.readStatus(taskIds[0]));
    let body = resolveCanonPrBody(taskIds, title);
    if (body === null) {
        const activeCwd = splitWorktree.getActiveCwd(taskIds);
        const qaPrBody = resolveQaPrBody(taskIds, activeCwd);
        if (qaPrBody.kind === 'body-file') body = fs.readFileSync(qaPrBody.path, 'utf8');
        else {
            warn(`PR body fallback (${qaPrBody.reason}) — falling back to repo PR template or the branch's commit subjects`);
            // Resolve the template from the active worktree so branch-head edits are respected.
            const templatePath = findPullRequestTemplate(activeCwd) ?? findPullRequestTemplate(REPO_ROOT);
            if (templatePath) body = fs.readFileSync(templatePath, 'utf8');
            else {
                const subjects = splitForge.commitSubjectsBody(branchName, baseBranch);
                if (!subjects.ok) warn(`Could not list the branch's commit subjects for the PR body (${subjects.reason}); opening the draft PR with an empty body.`);
                body = subjects.ok ? subjects.body : '';
            }
        }
    }
    const created = splitForge.createDraftPR({ base: baseBranch, head: branchName, title, body });
    if (!created.ok) { die(`Failed to create draft PR: ${created.stderr || 'unknown error'}`); return; }
    info(`Draft PR created: ${created.url ?? branchName}`);
}

export function formatExistingPRMessage(prNum: number, prUrl: string): string {
    return `Existing PR: #${prNum} (${prUrl})`;
}

function sidecarPathFor(taskId: string, taskDir: string = taskDirFor(taskId)): string {
    return path.join(taskDir, '.pr-number');
}

function recordPinnedPRNumber(taskIds: string[], prNum: number): void {
    const alreadyPinned = taskIds.every(taskId => readSidecarPRNumber(taskId) === prNum);
    if (alreadyPinned) return;

    for (const taskId of taskIds) {
        const sidecarPath = sidecarPathFor(taskId);
        fs.mkdirSync(path.dirname(sidecarPath), { recursive: true });
        fs.writeFileSync(sidecarPath, String(prNum), 'utf8');
    }
}

/**
 * Idempotent `--pr`: create the draft PR, or reuse the open PR for this
 * branch/base and refresh its body. Every `--pr` path must go through here
 * rather than calling `createDraftPRForTask` directly, which fails when the PR
 * already exists.
 *
 * The refreshed body comes from a non-empty `CANON_PR_BODY` or a populated
 * single-task `pr-body.md` and replaces GitHub-side edits. With only fallback
 * content, or a bundle without `CANON_PR_BODY`, the existing body is unchanged.
 * The PR number is pinned before the refresh so a failed update still leaves it
 * recorded for `--ship`.
 */
function reportOrCreatePR(taskIds: string[], branchName: string, cwd: string): void {
    if (!ghAvailable) die('--pr requires the gh CLI, but it is not available.');
    const baseBranch = splitGit.getBaseBranch(taskIds);
    const affected = splitGit.getAffectedFiles(baseBranch, cwd);
    if (affected.ok) {
        const touched = sharedTelemetryDocsTouched(affected.files);
        if (touched.length) warn(`Shared telemetry docs changed: ${touched.join(', ')}. Parallel tasks will conflict there; new runs write task fragments that --ship folds.`);
    } else {
        warn(`Could not check shared telemetry doc drift: ${affected.stderr}`);
    }
    const openPR = findOpenPRNumber(branchName, baseBranch);
    if (openPR !== null) {
        const prUrl = lookupPRUrl(openPR);
        info(formatExistingPRMessage(openPR, prUrl));
        recordPinnedPRNumber(taskIds, openPR);
        const title = getTitle(splitState.readStatus(taskIds[0]));
        let body = resolveCanonPrBody(taskIds, title);
        let source = 'CANON_PR_BODY';
        if (body === null) {
            const qaBody = resolveQaPrBody(taskIds, cwd);
            if (qaBody.kind === 'fallback') {
                info(`Existing PR #${openPR} body left unchanged (${qaBody.reason}).`);
            } else {
                body = fs.readFileSync(qaBody.path, 'utf8');
                source = qaBody.path;
            }
        }
        if (body !== null) {
            const updated = splitForge.updatePRBody(openPR, body);
            if (!updated.ok) {
                die(`Failed to update body of PR #${openPR}: ${updated.stderr || 'unknown error'}`);
                return;
            }
            info(`Updated PR #${openPR} body from ${source}.`);
        }
    } else {
        createDraftPRForTask(taskIds, branchName);
        const createdPR = findOpenPRNumber(branchName, baseBranch);
        if (createdPR === null) {
            die(
                `Draft PR was created for ${branchName}, but canon could not retrieve its PR number. ` +
                `Re-run --pr so canon can pin pr.number before --ship.`,
            );
            return;
        }
        recordPinnedPRNumber(taskIds, createdPR);
    }
}

function parseOriginRepoSlug(remoteUrl: string): string | null {
    const match = remoteUrl.trim().match(/github\.com[:/](.+?)(?:\.git)?$/);
    return match?.[1] ?? null;
}

function lookupPRUrl(prNum: number): string {
    if (ghAvailable) {
        const result = splitForge.readPR(prNum);
        if (result.ok && result.pr.url) return result.pr.url;
    }

    const remoteResult = splitGit.runCommand('git', ['remote', 'get-url', 'origin']);
    if (remoteResult.ok) {
        const repoSlug = parseOriginRepoSlug(remoteResult.stdout);
        if (repoSlug) return `https://github.com/${repoSlug}/pull/${prNum}`;
    }

    return `(PR #${prNum})`;
}

export type CompleteState =
    | { kind: 'open_pr'; branch: string; prNum: number; prUrl: string }
    | { kind: 'pushed_no_pr'; branch: string; baseBranch: string }
    | { kind: 'unpushed'; branch: string; baseBranch: string };

export function formatCompleteStateBanner(taskIds: string[], state: CompleteState): string {
    const body = (() => {
        switch (state.kind) {
            case 'open_pr':
                return `  Open PR: #${state.prNum} (${state.prUrl})\n  Next:    \`canon run ${taskIds.join(' ')} --ship\` to merge + archive.`;
            case 'pushed_no_pr':
                return `  Branch ${state.branch} is on origin but no open PR.\n  Next:    \`canon run ${taskIds.join(' ')} --pr\` to (re)open the draft PR, or\n           \`canon run ${taskIds.join(' ')} --ship\` if the work is already merged to ${state.baseBranch}.`;
            case 'unpushed':
                return `  Local branch ${state.branch} is not on origin.\n  Next:    \`canon run ${taskIds.join(' ')} --pr\` to push and open a draft PR.\n           (For a no-PR flow: merge to ${state.baseBranch} manually, push, then run --ship.)`;
        }
    })();
    return [
        '',
        '════════════════════════════════════════════════════════',
        '  TASK COMPLETE — already past human_review.',
        '',
        body,
        '════════════════════════════════════════════════════════',
        '',
    ].join('\n');
}

function inspectCompleteState(branch: string, taskIds: string[]): CompleteState {
    const baseBranch = splitGit.getBaseBranch(taskIds);
    const remoteExists = gitSafeAt(REPO_ROOT, 'rev-parse', '--verify', `origin/${branch}`).ok;
    if (!remoteExists) {
        return { kind: 'unpushed', branch, baseBranch };
    }
    const prNum = ghAvailable ? findOpenPRNumber(branch, baseBranch) : null;
    if (prNum === null) {
        return { kind: 'pushed_no_pr', branch, baseBranch };
    }
    const prUrl = lookupPRUrl(prNum);
    return { kind: 'open_pr', branch, prNum, prUrl };
}

function printCompleteStateBanner(taskIds: string[]): void {
    const branches = [...new Set(taskIds.map(id => resolveTaskBranchName(id)))];
    for (const branch of branches) {
        const tasksOnBranch = taskIds.filter(id => resolveTaskBranchName(id) === branch);
        const state = inspectCompleteState(branch, tasksOnBranch);
        console.log(formatCompleteStateBanner(tasksOnBranch, state));
    }
}

export function enableFullSend(taskIds: string[]): void {
    for (const taskId of taskIds) {
        const status = splitState.readStatus(taskId);
        status.full_send = true;
        status.human_spec_gate = false;
        splitState.writeStatus(taskId, status);
    }
}

function shouldRunFullSendTail(taskIds: string[]): boolean {
    return taskIds.every(taskId => {
        const status = splitState.readStatus(taskId);
        return status.full_send === true &&
            status.phases.qa?.status === 'done' &&
            status.phases.human_review?.status === 'pending';
    });
}

function pushScaffoldBaseCommits(taskIds: string[], cwd: string, createPR: boolean): void {
    const baseBranch = splitGit.getBaseBranch(taskIds);
    const modePrefix = createPR ? '--pr' : '--push';
    const divergence = splitValidation.verifyBaseDivergence(baseBranch, cwd, { classifyMissingRemote: true });
    if (!divergence.ok) {
        die(`${modePrefix} aborted: git error checking base divergence: could not list unpushed ${baseBranch} commits (${divergence.stderr || 'unknown error'}). Nothing was pushed.`);
    }
    if (divergence.fetchFailed) return;
    const missing = 'remoteMissing' in divergence;
    if (!missing && divergence.commits.length === 0) return;

    const entries = divergence.commits.map(commit => {
        const result = splitGit.classifySafeToPushCommit(commit.sha, commit.subject, cwd);
        if (!result.ok) {
            return splitCli.die(`${modePrefix} aborted: could not inspect ${commit.sha.slice(0, 7)} on ${baseBranch} (${result.stderr || 'unknown error'}). Nothing was pushed.`);
        }
        return { ...commit, verdict: result.verdict };
    });
    const allSafe = entries.every(entry => entry.verdict.safe);
    if (missing && !allSafe) die(splitValidation.buildMissingRemoteBaseBlock(baseBranch, entries, modePrefix));

    let remaining = divergence.commits;
    if (allSafe) {
        const tipSha = missing ? divergence.tipSha : divergence.commits[0].sha;
        const push = splitGit.gitSafeAt(cwd, 'push', 'origin', `${tipSha}:refs/heads/${baseBranch}`);
        if (!push.ok) {
            const kind = splitGit.classifyBasePushRejection(push.stderr);
            const rerun = `canon run ${taskIds.join(' ')} ${modePrefix}`;
            const message = kind === 'non-fast-forward'
                ? `${modePrefix} aborted: origin/${baseBranch} has commits that local ${baseBranch} lacks, so canon could not push its scaffold commits.\n${push.stderr}\n` +
                  `Fix: on ${baseBranch}, run \`git pull --rebase origin ${splitState.shellQuoteArg(baseBranch)}\`, then re-run \`${rerun}\`. A plain pull would create a merge commit, which canon will not push.`
                : `${modePrefix} aborted: pushing ${baseBranch} scaffold commits to origin failed: ${push.stderr || 'unknown error'}\n` +
                  `The base branch may be protected. Push or merge these commits to origin/${baseBranch} manually ` +
                  `(they carry only task artifacts and pipeline telemetry), then re-run \`${rerun}\`.`;
            if (missing || !cliArgs.allowDivergentBase) {
                die(message + (missing ? `\n--allow-divergent-base does not apply when origin has no ${baseBranch}.` : ''));
            }
            warn(`Scaffold commits were not pushed to origin/${baseBranch} (${kind}): ${push.stderr || 'unknown error'}`);
        } else {
            info(divergence.commits.length === 0
                ? `Created origin/${baseBranch} at ${tipSha.slice(0, 7)}; every commit on local ${baseBranch} is already on an origin branch, so no new commit was published.`
                : `Pushed ${divergence.commits.length} unpushed ${baseBranch} commit(s) to origin/${baseBranch}` +
                  (missing ? ` and created origin/${baseBranch}` : '') +
                  ` (canon scaffold subjects; only task artifacts and pipeline telemetry):\n` +
                  divergence.commits.map(commit => `  ${commit.sha.slice(0, 7)}  ${commit.subject}`).join('\n'));
            // Re-list from the checked SHA so concurrent local commits still reach the gate.
            const relisted = splitGit.getUnpushedBaseCommits(baseBranch, cwd, tipSha);
            if (!relisted.ok) {
                die(`${modePrefix} aborted: pushed scaffold commits to origin/${baseBranch}, but could not re-list unpushed ${baseBranch} commits (${relisted.stderr || 'unknown error'}).`);
            }
            remaining = relisted.commits;
        }
    }
    if (remaining.length === 0) return;
    if (!cliArgs.allowDivergentBase) die(splitValidation.verifyBaseDivergenceFromData(remaining, baseBranch));
    warn(`--allow-divergent-base override: bypassing base-divergence gate. Divergent commits:\n` +
        remaining.map(commit => `  ${commit.sha.slice(0, 7)}  ${commit.subject}`).join('\n'));
}

function undoHumanReviewCommit(cwd: string, preSha: string, branchName: string, message: string): string {
    const head = splitGit.gitSafeAt(cwd, 'rev-parse', 'HEAD');
    const leftover = head.ok ? head.stdout.trim() : '(unknown)';
    const reset = splitGit.gitSafeAt(cwd, 'reset', '--soft', preSha);
    if (reset.ok) {
        return `${message}\n\nThe human_review commit was undone (HEAD reset to ${preSha.slice(0, 7)}); its changes are still staged. Re-run after resolving.`;
    }
    return `${message}\n\nCould not undo the human_review commit ${leftover} on ${branchName}: ${reset.stderr || 'unknown error'}\nUndo it manually with: git reset --soft ${preSha}`;
}

function runBaseDriftGate(
    taskIds: string[],
    baseBranch: string,
    cwd: string,
    abort: (message: string) => never,
): void {
    const result = splitValidation.verifyBaseDrift(taskIds, baseBranch, cwd);
    if (result.fetchFailed) return;
    if (result.diffFailed) {
        abort(
            `--pr aborted: could not compute base-drift diff against origin/${baseBranch}.\n` +
            `Git error: ${result.diffError ?? 'unknown error'}\n` +
            `This failure cannot be bypassed with --force.`,
        );
    }
    const probe = result.conflict;
    if (probe?.kind === 'error') {
        abort(
            `--pr aborted: could not check for merge conflicts with origin/${baseBranch}.\n` +
            `Git error: ${probe.stderr || 'unknown error'}\n` +
            `This failure cannot be bypassed with --force.`,
        );
    }
    if (probe?.kind === 'unsupported') {
        splitCli.warn(`Skipping the merge-conflict check against origin/${baseBranch}: git merge-tree --write-tree requires git 2.38 or newer. Conflicts were not checked.`);
    }
    const hasConflict = probe?.kind === 'conflicts';
    const conflicts = hasConflict ? probe.paths : [];
    let baseAdvanced: string[] = [];
    let taskChangedOutOfScope: string[] = [];
    if (result.drift.length > 0) {
        const taskChanged = splitGit.getAffectedFiles(`origin/${baseBranch}`, cwd);
        if (!taskChanged.ok) {
            abort(
                `--pr aborted: base-drift detected, but the task-changed files could not be computed against origin/${baseBranch}.\n` +
                `Drifted files:\n${result.drift.map(filePath => `  ${filePath}`).join('\n')}\n` +
                `Git error: ${taskChanged.stderr || 'unknown error'}\n` +
                `This failure cannot be bypassed with --force.`,
            );
        }
        ({ baseAdvanced, taskChangedOutOfScope } = splitValidation.classifyBaseDriftFilesFromData(
            result.drift, new Set(taskChanged.files),
        ));
    }
    if (hasConflict || taskChangedOutOfScope.length > 0) {
        if (!cliArgs.force) {
            abort(splitValidation.buildBaseDriftAbortMessage(
                baseBranch, { conflicts, taskChangedOutOfScope }, hasConflict,
            ));
        }
        if (hasConflict) {
            splitCli.warn(
                `--force override: merge conflicts with origin/${baseBranch}; proceeding at user request. Conflicted files:\n` +
                (conflicts.length ? conflicts.map(filePath => `  ${filePath}`).join('\n') : '  (git did not report paths)'),
            );
        }
        if (taskChangedOutOfScope.length > 0) {
            splitCli.warn(
                `--force override: base-drift detected; proceeding at user request. Drifted files:\n` +
                taskChangedOutOfScope.map(filePath => `  ${filePath}`).join('\n'),
            );
        }
    }
    if (baseAdvanced.length > 0) {
        const unchecked = probe?.kind === 'unsupported'
            ? '; not checked for conflicts.'
            : hasConflict ? '; these files were not reported as conflicted.' : '; they merge cleanly.';
        splitCli.info(`origin/${baseBranch} advanced on ${baseAdvanced.length} file${baseAdvanced.length === 1 ? '' : 's'} outside this task's Affected Files${unchecked}`);
    }
}

export function commitHumanReviewFiles(taskIds: string[], cwd: string, createPR: boolean): void {
    const docSets = resolveDocsFreshness(requireDocsFreshnessConfig(cwd), null);
    if (createPR) {
        ghAvailable = splitGit.isCommandAvailable('gh');
    }

    const baseBranch = splitGit.getBaseBranch(taskIds);
    pushScaffoldBaseCommits(taskIds, cwd, createPR);

    // Docs-refs gate: catch broken refs in QA/review artifacts before they hit CI.
    // printFindings() in docs-refs-check.mjs writes to stderr (console.error);
    // stdout only carries the "All refs OK" success message.
    const docsRefsScript = path.join(REPO_ROOT, 'scripts', 'docs-refs-check.mjs');
    if (fs.existsSync(docsRefsScript)) {
        const docsRefsResult = spawnSync('node', [docsRefsScript], {
            cwd,
            stdio: ['ignore', 'pipe', 'pipe'],
            encoding: 'utf8',
        });
        if (docsRefsResult.status !== 0) {
            const docsRefsOutput = (docsRefsResult.stderr ?? '').trim();
            if (cliArgs.force) {
                splitCli.warn(`--force: docs-refs-check found broken refs (bypassed):\n${docsRefsOutput}`);
            } else {
                splitCli.die(
                    `--pr aborted: docs-refs-check found broken refs in task artifacts that would be committed.\n` +
                    `${docsRefsOutput}\n` +
                    `Fix the references and re-run --pr/--push. Use --force to bypass.`,
                );
            }
        }
    }

    const affectedManagedDocs = new Set<string>();
    const affectedPrefixes = new Set<string>();
    for (const taskId of taskIds) {
        const parsed = splitValidation.parseAffectedFilesFromSpec(taskId);
        for (const filePath of parsed.files) {
            if (filePath.endsWith('/')) {
                // Directory-form entries like `dist/` cover any subpath.
                // Kept with the trailing slash so prefix matching is
                // boundary-correct (does not accept `dist-other/foo`).
                affectedPrefixes.add(filePath);
            } else if (docSets.admitted.includes(filePath) || docSets.flagOnly.includes(filePath)) {
                affectedManagedDocs.add(filePath);
            }
        }
        for (const malformed of parsed.malformed) {
            warn(`${taskId} spec.md Affected Files row malformed: ${malformed.reason}`);
        }

        // QA's "Docs Freshness" sweep can edit any admitted doc,
        // not just ones the spec author predicted. Once qa is done for a task,
        // union the full admitted set so the human-review gate accepts the
        // promotion without forcing a manual spec backfill before --pr.
        // Mirrors the same union in verifyBaseDrift (validation.ts).
        try {
            if (splitState.readStatus(taskId).phases.qa?.status === 'done') {
                for (const doc of docSets.admitted) {
                    affectedManagedDocs.add(doc);
                }
            }
        } catch {
            // Missing/malformed status.json: leave the spec-only allowlist as-is.
            // Strictly safer than auto-widening when state is unreadable.
        }
    }

    const dirtyResult = gitSafeAtRaw(cwd, 'status', '--porcelain=v1', '-uall');
    if (!dirtyResult.ok) {
        die(`Human review commit aborted: failed to inspect dirty files: ${dirtyResult.stderr || 'unknown error'}`);
    }

    const allDirtyEntries = splitGit.parsePorcelainEntries(dirtyResult.stdout);
    const workspaceDirs = splitWorktree.workspaceDirsForNodeModulesEntries(allDirtyEntries);
    const exemptNodeModulesPaths = new Set<string>();
    const dirtyEntries: PorcelainEntry[] = [];
    for (const entry of allDirtyEntries) {
        const exemptPath = splitWorktree.exemptNodeModulesPath(entry, cwd, workspaceDirs);
        if (exemptPath === null) {
            dirtyEntries.push(entry);
        } else {
            exemptNodeModulesPaths.add(exemptPath);
        }
    }

    // Idempotent --pr retry: tree is clean AND --pr is set AND the branch was
    // already pushed AND no open PR exists. This is the post-state of a prior
    // --pr run where commit+push succeeded but PR creation failed
    // transiently (network, rate limit). Skip the commit step and re-attempt
    // PR creation only. Caught via canon-ai PR #39 CodeRabbit finding #1.
    if (dirtyEntries.length === 0 && (createPR || cliArgs.push)) {
        const branchResult = gitSafeAt(cwd, 'rev-parse', '--abbrev-ref', 'HEAD');
        const branchName = branchResult.ok ? branchResult.stdout.trim() : '';
        if (branchName) {
            // Always push before reporting / creating the PR. `git push` is
            // idempotent — no-op when origin already has the local tip,
            // pushes the difference otherwise. We do NOT short-circuit on
            // `git rev-parse origin/<branch>` because the local
            // remote-tracking ref can be stale (a prior push failed
            // mid-flight, or refs were never fetched). Letting git push
            // run is the safe default.
            //
            // Important: this push runs even when an open PR is found
            // below. Codex P1 on release PR #82: skipping the push on the
            // "PR exists" branch leaves the PR stale when new local
            // commits landed after the PR was opened (clean tree + open
            // PR is NOT a guarantee that origin matches HEAD).
            // (Spec ACs 1+3, complete-state banner contract; PR #75 iter 2.)
            runBaseDriftGate(taskIds, baseBranch, cwd, message => die(message));
            info(`Clean tree. Pushing ${branchName}...`);
            const pushResult = gitSafeAt(cwd, 'push', '-u', 'origin', branchName);
            if (!pushResult.ok) {
                die(`Human review push failed: ${pushResult.stderr || 'unknown error'}`);
            }

            if (createPR) reportOrCreatePR(taskIds, branchName, cwd);
            return;
        }
    }

    if (dirtyEntries.length === 0) {
        die('Human review commit aborted: no dirty task artifacts, telemetry, or configured docs to commit.');
    }

    const unexpected = dirtyEntries.filter(entry => !porcelainEntryPaths(entry).every(pathName =>
        humanReviewAllowedPath(taskIds, affectedManagedDocs, pathName, affectedPrefixes)
    ));
    if (unexpected.length > 0) {
        die(
            `Human review commit aborted: working tree has dirty files outside the human_review allowlist.\n` +
            unexpected.map(entry => `  ${entry.raw}`).join('\n') + `\n` +
            `The allowlist is: tasks/<id>/, PIPELINE_TELEMETRY_FILES, protected, mapped, or flag-only docs listed\n` +
            `in your spec's '### Affected Files' table (directory-form entries like 'dist/' match subpaths),\n` +
            `and all admitted docs once qa.status = done (QA's Docs Freshness auto-allowlist).\n` +
            `If this is a configured doc this task legitimately edits before QA, add it to spec.md '### Affected Files' and rerun.\n` +
            `If this is a source or test file, it should have been committed during the implement phase — ` +
            `investigate why it is dirty now (unexpected late edits or base-drift/branch contamination are possible causes) ` +
            `and revert with: git checkout HEAD -- <path>`
        );
    }

    const stagePaths = new Set(buildHumanReviewStagePaths(taskIds, affectedManagedDocs, dirtyEntries, affectedPrefixes));

    for (const relPath of stagePaths) {
        if (affectedManagedDocs.has(relPath)) {
            warn(
                `WARNING: ${relPath} has uncommitted edits and is a configured doc — ` +
                `run \`git diff HEAD -- ${relPath}\` to verify these are this task's work before --ship.`
            );
        }
    }

    if (stagePaths.size === 0) {
        die('Human review commit aborted: no allowed dirty files found to stage.');
    }

    const stagedBefore = gitSafeAt(cwd, 'diff', '--cached', '--name-only');
    if (!stagedBefore.ok) {
        die(`Human review commit aborted: could not inspect staged files: ${stagedBefore.stderr || 'unknown error'}`);
    }
    const stagedBeforeUnexpected = stagedBefore.stdout
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean)
        .map(splitGit.decodePorcelainPath)
        .filter(filePath => !humanReviewAllowedPath(
            taskIds,
            affectedManagedDocs,
            filePath,
            affectedPrefixes,
        ));
    if (stagedBeforeUnexpected.length > 0) {
        die(
            `Human review commit aborted: staged files are not covered by the human_review allowlist.\n` +
            stagedBeforeUnexpected.map(f => `    ${f}`).join('\n') +
            `\n  Unstage them or list them in the task artifacts before rerunning.`
        );
    }

    for (const relPath of splitGit.filterStageablePaths([...stagePaths], cwd)) {
        const exclusions = nodeModulesExclusionArgs(relPath, exemptNodeModulesPaths);
        const addResult = gitSafeAt(cwd, 'add', '-A', '--', relPath, ...exclusions);
        if (!addResult.ok) {
            die(`Human review commit aborted: failed to stage ${relPath}: ${addResult.stderr || 'unknown error'}`);
        }
    }

    const stagedResult = gitSafeAt(cwd, 'diff', '--cached', '--name-only');
    if (!stagedResult.ok) {
        die(`Human review commit aborted: could not inspect staged files after add: ${stagedResult.stderr || 'unknown error'}`);
    }
    const stagedNames = stagedResult.stdout.split('\n').map(line => line.trim()).filter(Boolean)
        .map(splitGit.decodePorcelainPath);
    if (stagedNames.length === 0) {
        die('Human review commit aborted: staging produced no commit-ready files.');
    }
    const stagedUnexpected = stagedNames.filter(filePath => !humanReviewAllowedPath(
        taskIds,
        affectedManagedDocs,
        filePath,
        affectedPrefixes,
    ));
    if (stagedUnexpected.length > 0) {
        die(
            `Human review commit aborted: staged files escaped the allowlist.\n` +
            stagedUnexpected.map(f => `    ${f}`).join('\n')
        );
    }

    const branchResult = gitSafeAt(cwd, 'rev-parse', '--abbrev-ref', 'HEAD');
    if (!branchResult.ok || !branchResult.stdout.trim()) {
        die(`Human review commit aborted: could not determine the current branch: ${branchResult.stderr || 'unknown error'}`);
    }
    const branchName = branchResult.stdout.trim();
    const label = taskIds.length === 1 ? taskIds[0] : taskIds.join(', ');
    const commitMessage = `chore: add task artifacts for ${label}`;
    const preCommit = splitGit.gitSafeAt(cwd, 'rev-parse', 'HEAD');
    if (!preCommit.ok || !preCommit.stdout.trim()) {
        die(`Human review commit aborted: could not record HEAD before committing: ${preCommit.stderr || 'unknown error'}`);
    }
    const preSha = preCommit.stdout.trim();
    const commitResult = gitSafeAt(cwd, 'commit', '-m', commitMessage);
    if (!commitResult.ok) {
        die(`Human review commit aborted: ${commitResult.stderr || 'unknown error'}`);
    }

    info(`Committed human_review artifacts on ${branchName}: ${commitMessage}`);
    runBaseDriftGate(taskIds, baseBranch, cwd, message => die(undoHumanReviewCommit(cwd, preSha, branchName, message)));
    info(`Pushing ${branchName}...`);
    const pushResult = gitSafeAt(cwd, 'push', '-u', 'origin', branchName);
    if (!pushResult.ok) {
        die(`Human review push failed: ${pushResult.stderr || 'unknown error'}`);
    }

    if (createPR) reportOrCreatePR(taskIds, branchName, cwd);
}

function printDryRunPlan(state: PipelineState): void {
    const { tasks } = state;
    const taskIds = tasks.map(t => t.taskId);
    const currentPhase = assertSamePhase(taskIds);

    info(`Dry run (${state.tier} tier${state.isBundle ? `, bundle: ${taskIds.join(', ')}` : ''})`);
    if (currentPhase === 'complete') {
        info('No phases remain — tasks are already complete.');
        return;
    }

    console.log('Planned phases:');
    const currentIdx = PHASE_ORDER.indexOf(currentPhase);
    const roles = rolesForTasks(taskIds);
    const printLens = (kind: string, backend: ReturnType<typeof agentBackendById>, phase: splitTypes.Phase): void => {
        const cfg = backend.resolveConfig(phase, tasks);
        console.log(`    • ${kind} lens: ${backend.displayName} / ${cfg.model} / ${cfg.effort}`);
    };
    for (const phase of PHASE_ORDER.slice(currentIdx)) {
        if (phase === 'human_review') continue;
        if (phase === 'spec_review' && state.tier === 'fast') continue;
        const role = splitPolicy.phasePrimaryRole(phase);
        if (role) {
            const backend = agentBackendFor(role, roles);
            const cfg = backend.resolveConfig(phase, tasks);
            console.log(`  - ${phase}: ${backend.displayName} / ${cfg.model} / ${cfg.effort}`);
            if (phase === 'spec_review') {
                for (const id of roles.spec_reviewers) printLens('spec', agentBackendById(id), phase);
            } else if (phase === 'code_review') {
                printLens('anchored', backend, phase);
                for (const id of roles.cold_reviewers) printLens('cold', agentBackendById(id), phase);
            }
        }
    }
    console.log('  - human_review: no LLM');
}

// ── Ship (archive) ─────────────────────────────────────────────────────────

function shipBaseRebaseCommand(baseBranch: string): string {
    return `git rebase --autostash ${splitState.shellQuoteArg(`origin/${baseBranch}`)}`;
}

function shipMergedBaseRequirement(baseBranch: string): string {
    return 'Merged cleanup with a live worktree fast-forwards a base that is only behind. ' +
        `The local ${baseBranch} must then contain origin/${baseBranch}. An ahead-only base may add only ` +
        'canon scaffold or telemetry commits, and its tip must preserve the shipped task folders. ' +
        `If the base is ahead and behind, run \`${shipBaseRebaseCommand(baseBranch)}\` in the main checkout before retrying.`;
}

function describeUnappliedShipCarry(baseBranch: string): string {
    return 'The worktree task-folder edits were not carried. ' +
        "Re-running --ship takes the merged path and archives the main checkout's copy once the base meets the cleanup requirements. " +
        shipMergedBaseRequirement(baseBranch);
}

/**
 * Fast-forward local <baseBranch> when it is strictly behind origin/<baseBranch>.
 * Only called when no PR was merged in this process (i.e., user merged manually
 * or a prior --ship run merged before aborting).
 */
function assertLocalBaseInSyncWithOrigin(baseBranch: string, fail: (message: string) => never,
    strict?: { shippedTaskIds: readonly string[] }): void {
    const remote = `origin/${baseBranch}`;
    const fetchResult = gitSafe('fetch', 'origin', strict
        ? `+refs/heads/${baseBranch}:refs/remotes/${remote}` : baseBranch);
    const failSync = (step: string, detail: string): never =>
        fail(`--ship aborted before the gate: could not sync ${baseBranch} with origin. ${step}: ${detail}. Nothing was archived.`);
    if (!fetchResult.ok) {
        if (strict) failSync('git fetch', fetchResult.stderr);
        warn(
            `Could not fetch origin/${baseBranch} (network unavailable?). ` +
            `Skipping rebase-safety check; verify locally with \`git pull --rebase origin ${baseBranch}\` if you've recently merged the PR.`,
        );
        return;
    }

    const behindResult = gitSafe('rev-list', '--count', `HEAD..${remote}`);
    if (strict && (!behindResult.ok || !/^\d+$/.test(behindResult.stdout.trim()))) {
        failSync('git rev-list --count', behindResult.stderr || 'unparseable behind count');
    }
    if (!behindResult.ok) {
        warn(`Could not check sync with origin/${baseBranch}: ${behindResult.stderr}. Proceeding without check.`);
        return;
    }

    const behind = Number.parseInt(behindResult.stdout, 10);
    if (Number.isNaN(behind) || (!strict && behind === 0)) return;

    const aheadResult = gitSafe('rev-list', '--count', `${remote}..HEAD`);
    if (strict && (!aheadResult.ok || !/^\d+$/.test(aheadResult.stdout.trim()))) {
        failSync('git rev-list --count', aheadResult.stderr || 'unparseable ahead count');
    }
    const ahead = aheadResult.ok ? Number.parseInt(aheadResult.stdout, 10) : NaN;
    if (strict && ahead > 0) {
        if (behind > 0) {
            fail(
                `--ship aborted before the gate: local ${baseBranch} has ${ahead} local-only commit(s) and is missing ${behind} commit(s) from ${remote}. ` +
                `Run \`${shipBaseRebaseCommand(baseBranch)}\` in the main checkout (${splitState.shellQuotePath(REPO_ROOT)}), then re-run --ship. Nothing was archived.`,
            );
        }
        const listed = splitGit.getUnpushedBaseCommits(baseBranch, REPO_ROOT);
        if (!listed.ok || listed.commits.length !== ahead) {
            failSync(`git log ${remote}..${baseBranch}`, listed.stderr || `expected ${ahead} local-only commit(s), got ${listed.commits.length}`);
        }
        const unsafe: string[] = [];
        for (const { sha, subject } of listed.commits) {
            const result = splitGit.classifySafeToPushCommit(sha, subject, REPO_ROOT);
            if (!result.ok) return failSync(`inspect commit ${sha.slice(0, 7)}`, result.stderr || 'could not classify the commit');
            if (!result.verdict.safe) unsafe.push(`${sha.slice(0, 7)} ${subject}: ${result.verdict.reason}`);
        }

        const diff = splitGit.gitSafeAtRaw(REPO_ROOT, 'diff', '--no-renames', '--name-only', '-z',
            `refs/remotes/${remote}`, `refs/heads/${baseBranch}`, '--');
        if (!diff.ok || (diff.stdout && !diff.stdout.endsWith('\0'))) {
            failSync('git diff --no-renames --name-only', diff.stderr || 'invalid NUL-delimited path list');
        }
        const shippedFolders = strict.shippedTaskIds.map(taskId => `tasks/${taskId}`);
        const folderPaths = diff.stdout.split('\0').filter(file =>
            shippedFolders.some(folder => file === folder || file.startsWith(`${folder}/`)));
        if (unsafe.length || folderPaths.length) {
            fail([
                `--ship aborted before the gate: local ${baseBranch} is ${ahead} commit(s) ahead of ${remote}. Merged cleanup publishes admitted commits with the archive.`,
                ...(unsafe.length ? ['Not canon-safe:', ...unsafe.map(commit => `    ${commit}`)] : []),
                ...(folderPaths.length ? ['Local changes to shipped task folders:', ...folderPaths.map(file => `    ${file}`)] : []),
                `Push those commits or rebase them off ${baseBranch}, then re-run --ship. Nothing was archived.`,
            ].join('\n'));
        }
        info(`Local ${baseBranch} is ${ahead} commit(s) ahead of ${remote} with admitted canon scaffold or telemetry commits. The archive push publishes them.`);
        return;
    }
    if (behind > 0 && ahead > 0) {
        fail(
            `Local ${baseBranch} has diverged from origin/${baseBranch} (${behind} behind, ${ahead} ahead). ` +
            `Resolve with \`git rebase origin/${baseBranch}\` and re-run --ship.`,
        );
    }
    if (behind > 0) {
        info(`Local ${baseBranch} is ${behind} commit${behind === 1 ? '' : 's'} behind ${remote}; fast-forwarding...`);
        const pull = gitSafe('pull', '--no-rebase', '--ff-only', '--no-autostash', 'origin', baseBranch);
        if (!pull.ok) {
            if (strict) failSync('git pull --no-rebase --ff-only --no-autostash', pull.stderr);
            fail(`git pull --no-rebase --ff-only --no-autostash origin ${baseBranch} failed: ${pull.stderr}`);
        }
    }
    if (strict) {
        const local = gitSafe('rev-parse', 'HEAD');
        const upstream = gitSafe('rev-parse', remote);
        if (!local.ok || !upstream.ok || !local.stdout.trim() || local.stdout.trim() !== upstream.stdout.trim()) {
            failSync('base equality check failed', local.stderr || upstream.stderr || `${baseBranch} differs from ${remote}`);
        }
    }
}

/**
 * Verify the local task/<id> branch (if it exists) has been fully pushed to origin.
 * Aborts --ship if local has commits not on origin — those commits would be lost when
 * the orchestrator deletes the local branch after teardown.
 *
 * No-op when the local branch doesn't exist (already cleaned up, or worktree mode
 * never used). Treats "origin/<branch> does not exist" as a soft signal: if we just
 * fetched and origin doesn't have the branch, either it was deleted post-merge
 * (fine; a successful prior --ship or PR merge) or it was never pushed (bad).
 * We can't tell which without more state, so we warn and continue rather than block
 * legitimate post-merge re-runs.
 */
// Resolve the actual branch name for a task. `ensureBranch` records the branch
// in `status.branch` at task creation. Falls back to the conventional
// `task/<id>` form only if `status.branch` is absent (older tasks created
// before the field was tracked). Hardcoding `task/<id>` here previously caused
// `--ship` to verify the wrong ref when the operator was on a non-default
// branch at task creation time (canon-ai issue tracker, PR #39 CodeRabbit
// finding #2).
function resolveTaskBranchName(taskId: string): string {
    try {
        const recorded = splitState.readStatus(taskId).branch;
        if (recorded && recorded.trim()) return recorded.trim();
    } catch {
        // Status missing/unreadable — fall through to fallback.
    }
    return `task/${taskId}`;
}

function assertTaskBranchPushed(taskId: string, branchName?: string): void {
    const resolvedBranchName = branchName ?? resolveTaskBranchName(taskId);
    if (!splitGit.branchExistsLocally(resolvedBranchName)) return;

    // Refresh remote-tracking ref before comparing.
    splitGit.gitSafe('fetch', 'origin', resolvedBranchName);

    const remoteRefResult = splitGit.gitSafe('rev-parse', '--verify', `origin/${resolvedBranchName}`);
    if (!remoteRefResult.ok) {
        warn(
            `origin/${resolvedBranchName} not found (${remoteRefResult.stderr.trim() || 'unknown'}). ` +
            `Continuing — assuming the remote branch was deleted by an earlier merge. ` +
            `If you have unpushed work on local ${resolvedBranchName} you wanted to ship, abort with Ctrl+C and push it now.`,
        );
        return;
    }

    // Count commits in local branch that are NOT on origin. Strict SHA equality would
    // false-positive when origin is merely AHEAD of local (e.g., the PR branch was
    // advanced from another checkout, or remote was force-pushed forward) — that's
    // safe to delete; the work isn't unique to local. Only block when local has
    // commits the remote doesn't.
    const aheadResult = splitGit.gitSafe('rev-list', '--count', `origin/${resolvedBranchName}..${resolvedBranchName}`);
    if (!aheadResult.ok) {
        warn(`Could not compute ${resolvedBranchName} vs origin/${resolvedBranchName} divergence: ${aheadResult.stderr}. Skipping push-verify.`);
        return;
    }
    const ahead = Number.parseInt(aheadResult.stdout.trim(), 10);
    if (Number.isNaN(ahead) || ahead === 0) return;

    const localSha = splitGit.gitSafe('rev-parse', resolvedBranchName).stdout.trim();
    const remoteSha = splitGit.gitSafe('rev-parse', `origin/${resolvedBranchName}`).stdout.trim();
    splitCli.die(
        `--ship aborted: local ${resolvedBranchName} has ${ahead} commit${ahead === 1 ? '' : 's'} not on origin.\n` +
        `  Local HEAD: ${localSha.slice(0, 7)} | origin/${resolvedBranchName}: ${remoteSha.slice(0, 7)}\n` +
        `  Pushing first prevents work loss — --ship destroys the local branch after merging the PR,\n` +
        `  so unpushed commits would be unreachable. Push:\n` +
        `    git push origin ${resolvedBranchName}\n` +
        `  Then re-run --ship.`,
    );
}

/**
 * Verify origin/task/<id> no longer exists at the point we're about to ship. A
 * successful PR merge (followed by mergeOpenPRsAndPull's remote delete) removes the remote ref,
 * so its absence is the post-condition we expect when shipping. Presence here —
 * combined with mergeOpenPRsAndPull() returning false — means either:
 *   - The remote branch has commits that were never PR'd (someone pushed to it
 *     directly from another checkout without opening a PR), so its work is not
 *     in any base-branch merge.
 *   - A prior merge succeeded but the remote delete failed to drop the remote
 *     ref (rare — surface this so the operator can clean up manually rather
 *     than have the safety check pass spuriously next time).
 * Either way, shipping silently would orphan the remote commits.
 */
function assertOriginTaskBranchAbsent(branchName: string, baseBranch: string, taskIds: string[],
    fail: (message: string) => never = splitCli.die, mergedThisRun = false): void {
    // Query origin directly via ls-remote rather than the local tracking ref. When
    // origin/<branch> was deleted from another checkout, `git fetch --prune origin
    // <branch>` does NOT prune the stale local tracking ref, so a `rev-parse
    // origin/<branch>` would still resolve and falsely block. ls-remote talks to
    // the remote and reports the truth. Caught via codex review of 8c3bb7e.
    //
    // Pass the FULL ref `refs/heads/<branch>` rather than just `<branch>`. With the
    // short form, ls-remote pattern-matches by slash-separated suffix, so
    // `task/foo` would also match `backup/task/foo`. The full-ref form requires
    // an exact match. Caught via codex review of 9618171.
    const lsRemote = splitGit.gitSafe('ls-remote', '--heads', 'origin', `refs/heads/${branchName}`);
    if (!lsRemote.ok) {
        warn(
            `Could not query origin for ${branchName} (${lsRemote.stderr.trim() || 'unknown'}). ` +
            `Skipping origin-branch-absence check — re-run --ship when network access is restored if you ` +
            `want this verified.`,
        );
        return;
    }
    if (!lsRemote.stdout.trim()) return; // Empty output → branch absent on origin — expected.

    const remoteSha = lsRemote.stdout.trim().split(/\s+/)[0];

    // Recovery path: if a PR for this branch was already merged INTO THE
    // CURRENT BASE (e.g., the operator merged via the GitHub UI without
    // --delete-branch), the remote branch is a stale leftover, not unmerged
    // work. Auto-delete it instead of forcing the operator into a manual
    // `git push origin --delete` step. Detected by the paginated REST listing filtered by head and base — GitHub is authoritative
    // on origin's PR state.
    //
    // Safety: only auto-delete if the remote tip matches the merged PR's head
    // SHA. If new commits were pushed to the branch after the PR merged, the
    // remote tip will differ — refuse to avoid destroying that work. The
    // `--base` filter is also a safety property: a PR merged into a DIFFERENT
    // base branch doesn't prove the current base has the work, so we must not
    // delete the remote branch on that signal. (Codex P1 on PR #77.)
    const mergedPrNum = ghAvailable ? findMergedPRNumber(branchName, baseBranch) : null;
    if (mergedPrNum !== null) {
        const prHead = getMergedPRHeadSha(mergedPrNum);
        if (prHead === null) {
            // Couldn't verify the PR's head — fall through to the die path.
            // Safer than auto-deleting blind.
        } else if (prHead !== remoteSha) {
            fail(
                `--ship aborted: origin/${branchName} is at ${remoteSha.slice(0, 7)} but the merged ` +
                `PR #${mergedPrNum} merged head ${prHead.slice(0, 7)}. New commits were pushed to the ` +
                `branch after the PR merged. Resolve manually — those commits are not in the merged work.`,
            );
        } else {
            info(
                `origin/${branchName} still exists at ${remoteSha.slice(0, 7)} (matches merged PR #${mergedPrNum} head). ` +
                `Deleting the remote branch — the merged content is in the base.`,
            );
            const del = splitGit.gitSafe('push', 'origin', `--delete`, branchName);
            if (!del.ok) {
                if (del.stderr.includes('remote ref does not exist')) {
                    splitCli.info(
                        `Remote branch ${branchName} is already absent ("remote ref does not exist"). ` +
                        `No-op delete; continuing cleanup.`,
                    );
                } else {
                    fail(
                        `--ship aborted: detected merged PR #${mergedPrNum} for ${branchName}, but ` +
                        `\`git push origin --delete ${branchName}\` failed: ${del.stderr.trim() || 'unknown error'}. ` +
                        `Delete the remote branch manually and re-run --ship.`,
                    );
                }
            }
            return;
        }
    }

    if (mergedThisRun) {
        fail(
            `--ship aborted: could not verify that the remaining origin/${branchName} ref at ${remoteSha.slice(0, 7)} is safe to delete. ` +
            'Verify the merged PR head and resolve the remote branch before retrying.',
        );
    }
    fail(
        `--ship aborted: origin/${branchName} still exists at ${remoteSha.slice(0, 7)} but no PR was merged this run.\n` +
        `  Either the remote branch has commits that were never PR'd, or a prior merge\n` +
        `  failed to delete it. Shipping silently would orphan the remote work.\n` +
        `  Resolve manually:\n` +
        `    - If unmerged work: open a PR (gh pr create --base ${splitState.shellQuoteArg(baseBranch)} --head ${splitState.shellQuoteArg(branchName)} ...), then re-run \`canon run ${taskIds.map(splitState.shellQuoteArg).join(' ')} --ship\` — it merges the open PR.\n` +
        `    - If already merged elsewhere: \`git push origin --delete ${branchName}\` and re-run --ship.`,
    );
}

/**
 * Returns the number of a recently-merged PR whose head EXACTLY matches
 * `branch` AND whose base matches `baseBranch`, or null if none.
 *
 * the legacy branch query used to filter by branch-name prefix
 * (gh CLI issue #10816), so a query for `task/foo` can return PRs for
 * `task/foo-fix`. Auto-deleting based on that match would be a data-loss
 * bug. The REST response is checked for an exact `head.ref` match before returning. (Codex P1 on PR #77 iter 2; first P1
 * was about `--base` specificity.)
 *
 * Base-specific so we never read "merged into a different branch" as proof
 * that the current shipping base received the work.
 */
function findMergedPRNumber(branch: string, baseBranch: string): number | null {
    if (!ghAvailable) return null;
    return findPRNumberExact(branch, baseBranch, 'merged');
}

/**
 * Returns the head commit SHA of a PR, or null if the lookup fails.
 * Works for open and merged PRs; `assertOriginTaskBranchAbsent` also uses it
 * to verify the current remote tip matches what was actually merged before
 * auto-deleting the branch.
 */
function getMergedPRHeadSha(prNum: number): string | null {
    if (!ghAvailable) return null;
    const result = splitForge.readPR(prNum);
    const sha = result.ok ? result.pr.headSha : null;
    if (!sha || !/^[0-9a-f]{40}$/i.test(sha)) return null;
    return sha;
}

function getPRBaseRefName(prNum: number): string | null {
    if (!ghAvailable) return null;
    const result = splitForge.readPR(prNum);
    return result.ok ? result.pr.baseRef : null;
}

function readSidecarPRNumber(taskId: string, taskDir: string = taskDirFor(taskId)): number | null {
    const sidecarPath = sidecarPathFor(taskId, taskDir);
    let raw: string;
    try {
        raw = fs.readFileSync(sidecarPath, 'utf8').trim();
    } catch {
        return null;
    }
    if (!/^\d+$/.test(raw)) return null;
    const num = Number.parseInt(raw, 10);
    if (!Number.isFinite(num) || !Number.isInteger(num) || num <= 0) return null;
    return num;
}

type MergeProofResult = { proven: true } | { proven: false; reason: string };

function resolveProofPRNumberForPrefetch(taskId: string, branchName: string, baseBranch: string, taskCwd: string): number | null {
    if (!ghAvailable) return null;
    const pinnedPrNum = readSidecarPRNumber(taskId, path.join(taskCwd, 'tasks', taskId));
    if (pinnedPrNum !== null) return pinnedPrNum;
    return findOpenPRNumber(branchName, baseBranch) ?? findMergedPRNumber(branchName, baseBranch);
}

function commitObjectExists(cwd: string, sha: string): boolean {
    return splitGit.gitSafeAt(cwd, 'cat-file', '-e', `${sha}^{commit}`).ok;
}

function materializePRHead(cwd: string, prNum: number, headSha: string): boolean {
    if (commitObjectExists(cwd, headSha)) return true;

    splitGit.gitSafeAt(cwd, 'fetch', 'origin', `refs/pull/${prNum}/head`);
    if (commitObjectExists(cwd, headSha)) return true;

    splitGit.gitSafeAt(cwd, 'fetch', 'origin', headSha);
    return commitObjectExists(cwd, headSha);
}

function establishPRHeadAncestryProof(cwd: string, prNum: number, prHead: string | null, localTip: string): MergeProofResult {
    if (prHead === null) {
        return {
            proven: false,
            reason: `PR head SHA for PR #${prNum} could not be materialized locally; merge proof is unproven.`,
        };
    }

    const ancestorCheck = splitGit.gitSafeAt(cwd, 'merge-base', '--is-ancestor', localTip, prHead);
    if (!ancestorCheck.ok) {
        return {
            proven: false,
            reason:
                `Local tip ${localTip.slice(0, 7)} is not an ancestor of PR #${prNum} head ${prHead.slice(0, 7)}. ` +
                `Possible branch reuse or local-only commits not included in the merged PR.`,
        };
    }

    return { proven: true };
}

function establishMergeProof(
    taskId: string,
    branchName: string,
    localTip: string,
    baseBranch: string,
    cwd: string,
    prefetchedHeads: ReadonlyMap<number, string | null>,
): MergeProofResult {
    const pinnedPrNum = readSidecarPRNumber(taskId, path.join(cwd, 'tasks', taskId));

    if (ghAvailable && pinnedPrNum !== null) {
        if (!splitForge.isPRMerged(pinnedPrNum)) {
            return { proven: false, reason: `Pinned PR #${pinnedPrNum} is not in MERGED state.` };
        }
        const prBase = getPRBaseRefName(pinnedPrNum);
        if (prBase !== baseBranch) {
            return {
                proven: false,
                reason: `Pinned PR #${pinnedPrNum} was merged into '${prBase ?? 'unknown'}', not '${baseBranch}'.`,
            };
        }
        return establishPRHeadAncestryProof(cwd, pinnedPrNum, prefetchedHeads.get(pinnedPrNum) ?? null, localTip);
    }

    if (ghAvailable) {
        const mergedPrNum = findMergedPRNumber(branchName, baseBranch);
        if (mergedPrNum !== null) {
            return establishPRHeadAncestryProof(cwd, mergedPrNum, prefetchedHeads.get(mergedPrNum) ?? null, localTip);
        }
        return {
            proven: false,
            reason:
                `No merged PR found for ${branchName} targeting ${baseBranch}. Verify the PR was merged, then re-run --ship.`,
        };
    }

    return {
        proven: false,
        reason:
            `gh CLI is not available; cannot verify merge proof. Re-run --ship when gh is reachable, ` +
            `or delete the local branch manually and re-run to take the no-branch archive path.`,
    };
}

/**
 * Verify there is no open PR for the task's branch. Called after mergeOpenPRsAndPull
 * reports that no PR was merged this run — a defensive cross-check against REST
 * transient issues that might have caused findOpenPRNumber to return null spuriously.
 */
function assertNoOpenPRForTask(branchName: string, baseBranch: string, taskIds: string[], mergeMethod: ShipMergeMethod, fail: (message: string) => never = splitCli.die): void {
    const prNum = findOpenPRNumber(branchName, baseBranch);
    if (prNum !== null) {
        fail(
            `--ship aborted: PR #${prNum} is open for ${branchName} but the merge step did not run.\n` +
            `  This can happen during gh transient hiccups. Re-run \`canon run ${taskIds.map(splitState.shellQuoteArg).join(' ')} --ship\`; if it keeps failing,\n` +
            `  merge PR #${prNum} in the GitHub UI (the canon guard hook blocks \`gh pr merge\` of task PRs) and re-run --ship, or fix the cause.\n` +
            `  canon merges with \`ship.merge_method\` (currently ${mergeMethod}); set it to squash, rebase, or merge in .canon/config.json.`,
        );
    }
}

/**
 * Find the number of an open PR whose head branch EXACTLY matches `branch`
 * AND whose base branch matches `baseBranch`. Returns null if the gh CLI is
 * unavailable, no PR is found, or the REST lookup fails.
 *
 * Uses `findPRNumberExact`, which passes an exact owner-qualified REST head
 * filter and confirms `head.ref` in the response. A prefix-match would print the wrong PR's URL on
 * idempotent `--pr` retry, or false-block `--ship` via
 * `assertNoOpenPRForTask`. (Codex P1 on PR #77 iter 2.)
 *
 * `baseBranch` is required (not nullable like findPRNumberExact's param):
 * every caller in this file operates on a specific task with a known
 * base, and skipping the base filter risks merging a wrong-base
 * PR into the wrong base (e.g., an operator-opened PR targeting `main`
 * when canon expects `dev`). The symmetric base-filter in
 * findMergedPRNumber was added for exactly this reason on PR #77;
 * findOpenPRNumber + mergeOpenPRsAndPull missed it. (Codex P2 on
 * release PR #82 integration audit.)
 */
function findOpenPRNumber(branch: string, baseBranch: string): number | null {
    if (!ghAvailable) return null;
    return findPRNumberExact(branch, baseBranch, 'open');
}


function findPRNumberExact(branch: string, baseBranch: string | null, state: 'open' | 'merged' | 'closed'): number | null {
    if (!ghAvailable) return null;
    const result = splitForge.lookupPRByBranch(branch, baseBranch, state);
    return result.kind === 'found' ? result.number : null;
}

/**
 * For each task branch with an open PR: merge it using the configured method, delete the remote
 * branch, then pull the base branch.
 *
 * The REST merge does not delete either branch. The remote branch is deleted
 * here; local branches are deleted after worktree teardown.
 */
function mergeOpenPRsAndPull(
    taskIds: string[],
    baseBranch: string,
    branchByTaskId: ReadonlyMap<string, string>,
    openPRByBranch: ReadonlyMap<string, number>,
    mergeMethod: ShipMergeMethod,
    mergedBranches: Set<string>,
    fail: (message: string) => never,
): { merged: boolean } | { failed: { prNum: number; stderr: string } } | { pullFailed: string } {
    // Deduplicate branch names (bundles share one branch)
    const branches = [...new Set(taskIds.map(id => {
        const branchName = branchByTaskId.get(id);
        if (!branchName) fail(`Missing pre-switch branch snapshot for task '${id}'.`);
        return branchName;
    }))];
    for (const branch of branches) {
        const prNum = openPRByBranch.get(branch);
        if (!prNum) continue;
        splitCli.info(`Merging PR #${prNum} (${branch} → ${baseBranch}) via ${mergeMethod}...`);
        const result = splitForge.mergePR(prNum, mergeMethod);
        const outcome = classifyMergeOutcome({
            exitOk: result.ok,
            mergeConfirmed: result.ok ? true : splitForge.isPRMerged(prNum),
        });
        if (outcome === 'fail') {
            return { failed: { prNum, stderr: result.stderr } };
        }
        // A later cleanup or pull failure cannot reverse this merge.
        mergedBranches.add(branch);
        if (!result.ok) {
            splitCli.warn(`PR #${prNum} merged, but gh api exited non-zero and was tolerated: ${result.stderr.trim() || 'unknown error'}`);
        } else {
            splitCli.info(`PR #${prNum} merged.`);
        }
        const del = splitGit.gitSafe('push', 'origin', '--delete', branch);
        if (del.ok) {
            splitCli.info(`Deleted remote branch ${branch}.`);
        } else if (!del.stderr.includes('remote ref does not exist')) {
            // The downstream !merged safety net will be skipped, so verify the
            // remote branch is absent here instead. The check
            // retries the delete only when origin's tip matches the merged head.
            assertOriginTaskBranchAbsent(branch, baseBranch, taskIds, fail, true);
        }
    }
    const anyMerged = mergedBranches.size > 0;
    if (anyMerged) {
        splitCli.info(`Pulling ${baseBranch}...`);
        const pull = splitGit.gitSafe('pull', '--no-rebase', '--ff-only', '--no-autostash', 'origin', baseBranch);
        if (!pull.ok) return { pullFailed: pull.stderr || 'unknown error' };
    }
    return { merged: anyMerged };
}

/**
 * Hook for project-specific post-merge work (e.g., regenerating derived files,
 * syncing dates, refreshing a manifest). Runs after PRs merge and before tasks
 * are archived in --ship.
 *
 * Convention: drop a `.canon/hooks/post-merge.sh` script in your project. If it
 * exists and is executable, the orchestrator runs it via `bash` from REPO_ROOT
 * after merging PRs. The script should be self-contained: invoke whatever
 * commands your project needs, stage and commit any changes it produces, and
 * exit non-zero on hard failure. The orchestrator treats failures as non-fatal
 * (logs a warning and continues) — your hook should not block --ship for
 * recoverable issues.
 *
 * Absence of the hook is the default; canon-ai itself doesn't ship one.
 */
function runPostMergeHook(): void {
    const hookPath = path.join(REPO_ROOT, '.canon/hooks/post-merge.sh');
    if (!fs.existsSync(hookPath)) return;
    info('Running .canon/hooks/post-merge.sh...');
    const result = runCommand('bash', [hookPath]);
    if (!result.ok) {
        warn(`.canon/hooks/post-merge.sh exited non-zero — continuing. stderr: ${result.stderr.slice(0, 400)}`);
    }
}

export function stageArchiveChanges(stagedPaths: readonly string[]): void {
    for (const p of stagedPaths) gitSafe('add', '-A', '--', p);
}

export function commitArchiveChanges(
    taskIds: string[],
    baseBranch: string,
): { committed: boolean; stderr?: string } {
    const staged = gitSafe('diff', '--cached', '--name-only');
    if (!staged.stdout.trim()) return { committed: false };

    const label = taskIds.length === 1 ? taskIds[0] : taskIds.join(', ');
    const commitResult = gitSafe('commit', '-m', `chore: archive ${label}`);
    if (!commitResult.ok) {
        return { committed: false, stderr: commitResult.stderr || 'unknown error' };
    }

    info(`Pushing ${baseBranch}...`);
    git('push', 'origin', baseBranch);
    return { committed: true };
}

/**
 * After archiving, rewrite `tasks/<id>/` → `tasks/_archive/<id>/` in the docs
 * files that commonly carry task refs (lessons-learned.md, task-quality-log.md).
 * Prevents stale refs from tripping the docs-refs-check on the next release PR.
 */
function rewriteArchivedTaskRefs(taskIds: string[]): void {
    const targets = [
        path.join(REPO_ROOT, 'docs', 'lessons-learned.md'),
        path.join(REPO_ROOT, 'docs', 'task-quality-log.md'),
    ];
    for (const filePath of targets) {
        if (!fs.existsSync(filePath)) continue;
        let content = fs.readFileSync(filePath, 'utf8');
        let changed = false;
        for (const taskId of taskIds) {
            const stale = `tasks/${taskId}/`;
            const fresh = `tasks/_archive/${taskId}/`;
            if (content.includes(stale)) {
                content = content.replaceAll(stale, fresh);
                changed = true;
            }
        }
        if (changed) {
            fs.writeFileSync(filePath, content, 'utf8');
            info(`Updated stale task refs in ${path.relative(REPO_ROOT, filePath)}.`);
        }
    }
}

type PreservedTelemetryEntry = { relPath: string; suffix: string; backupPath: string };

export function classifyAndPreserveSharedDocDirt(): PreservedTelemetryEntry[] {
    const configured = resolveDocsFreshness(requireDocsFreshnessConfig(REPO_ROOT), null).configured;
    const sharedDocs = [...splitWorktree.PIPELINE_TELEMETRY_FILES, ...configured];
    const statusResult = splitGit.gitSafeAtRaw(
        REPO_ROOT,
        'status',
        '--porcelain=v1',
        '-uall',
        '--',
        ...sharedDocs,
    );
    if (!statusResult.ok) {
        die(`--ship aborted: failed to inspect shared-doc dirt before merging: ${statusResult.stderr}`);
        return [];
    }

    const porcelainByPath = new Map<string, string>();
    for (const entry of splitGit.parsePorcelainEntries(statusResult.stdout)) {
        const code = entry.indexStatus + entry.worktreeStatus;
        for (const entryPath of entry.paths) {
            porcelainByPath.set(splitWorktree.normalizeGitPath(entryPath), code);
        }
    }

    const dirty = sharedDocs.filter(relPath => porcelainByPath.has(relPath.normalize('NFC')));
    if (dirty.length === 0) return [];

    const modeResult = splitGit.gitSafeAtRaw(REPO_ROOT, 'diff', '--raw', '-z', '--', ...dirty);
    const modeByPath = new Map<string, splitValidation.SharedDocModeState>();
    let modeProbeValid = modeResult.ok;
    if (modeResult.ok) {
        const records = modeResult.stdout.split('\0');
        if (records.at(-1) === '') records.pop();
        if (records.length % 2 !== 0) modeProbeValid = false;
        for (let index = 0; modeProbeValid && index < records.length; index += 2) {
            const header = records[index];
            const relPath = records[index + 1];
            const match = /^:(\d{6}) (\d{6}) [0-9a-f]+ [0-9a-f]+ [A-Z][0-9]*$/.exec(header);
            if (!match || !relPath) { modeProbeValid = false; break; }
            if (match[1] !== match[2]) modeByPath.set(splitWorktree.normalizeGitPath(relPath), 'changed');
        }
    }

    const managedDocs: readonly string[] = configured;
    const entries = dirty.map(relPath => {
        const docClass: splitValidation.SharedDocClass = managedDocs.includes(relPath) ? 'managed' : 'telemetry';
        const porcelainCode = porcelainByPath.get(relPath.normalize('NFC')) ?? null;
        const mode = !modeProbeValid ? 'unknown' : modeByPath.get(relPath.normalize('NFC')) ?? 'unchanged';
        if (porcelainCode !== ' M') {
            return { relPath, docClass, porcelainCode, headContent: null, workingContent: null, mode };
        }
        const workingContent = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
        const headResult = splitGit.gitSafeAtRaw(REPO_ROOT, 'show', `HEAD:${relPath}`);
        return {
            relPath,
            docClass,
            porcelainCode,
            headContent: headResult.ok ? headResult.stdout : null,
            workingContent,
            mode,
        };
    });

    const verdict = splitValidation.classifySharedDocSetFromData(entries);
    if (!verdict.ok) {
        die(splitValidation.buildSharedDocAbortMessage(verdict.abortedFiles));
        return [];
    }
    const preserve = verdict.preserve;
    if (preserve.length === 0) return [];

    const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'canon-ship-shared-doc-backup-'));
    const preserved: PreservedTelemetryEntry[] = [];
    for (const { relPath, suffix } of preserve) {
        const backupPath = path.join(backupDir, relPath.replace(/[\\/]/g, '__'));
        fs.writeFileSync(backupPath, suffix, 'utf8');
        info(`Preserving uncommitted ${relPath} dirt during --ship; backup: ${backupPath}`);
        const checkoutResult = splitGit.gitSafe('checkout', 'HEAD', '--', relPath);
        if (!checkoutResult.ok) {
            die(`--ship aborted: failed to revert ${relPath} after writing backup ${backupPath}: ${checkoutResult.stderr}`);
        }
        preserved.push({ relPath, suffix, backupPath });
    }
    return preserved;
}

function shipRealDirectory(dir: string): string | null {
    try {
        const real = fs.realpathSync(dir);
        return fs.statSync(real).isDirectory() ? real : null;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
    }
}

function shipWorktreeRegistry(): Set<string> {
    const main = shipRealDirectory(REPO_ROOT);
    const nul = spawnSync('git', ['worktree', 'list', '--porcelain', '-z'], { cwd: REPO_ROOT, encoding: 'utf8' });
    // Git uses exit 129 for usage errors, including an unsupported -z.
    const legacy = nul.status === 129;
    if (!legacy && nul.status !== 0) {
        throw new Error(`git worktree list failed: ${nul.error?.message || nul.stderr?.trim() || 'unknown error'}`);
    }
    const stdout = legacy ? shipGit(REPO_ROOT, 'worktree', 'list', '--porcelain') : nul.stdout;
    const separator = legacy ? '\n' : '\0';
    const registry = new Set<string>();
    let foundMain = false;
    for (const stanza of stdout.split(separator + separator)) {
        if (!stanza) continue;
        const [location, ...attributes] = stanza.split(separator);
        if (!location.startsWith('worktree ') || location.length === 'worktree '.length) {
            throw new Error('Unparseable git worktree list output.');
        }
        if (attributes.some(attribute => attribute.startsWith('prunable'))) continue;
        const encoded = location.slice('worktree '.length);
        const real = shipRealDirectory(legacy ? splitGit.decodePorcelainPath(encoded) : encoded);
        if (real !== null && real === main) foundMain = true;
        else if (real !== null) registry.add(real);
    }
    if (!foundMain) throw new Error('Unparseable git worktree list output: main checkout is missing.');
    return registry;
}

function readValidatedShipStatus(file: string, taskId: string): StatusJson {
    const status = splitState.readStatusFromPath(file, taskId);
    if (!status.phases || typeof status.phases !== 'object' || Array.isArray(status.phases)) {
        throw new Error('expected a phases object');
    }
    for (const [name, entry] of Object.entries(status.phases)) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry) || !splitTypes.isPhaseStatus(entry.status)) {
            throw new Error(`phases.${name} must be an object with a known phase status`);
        }
    }
    return status;
}

function readLiveShipStatus(cwd: string, taskId: string): StatusJson {
    const rel = `tasks/${taskId}/status.json`;
    const file = path.join(cwd, rel);
    try {
        return readValidatedShipStatus(file, taskId);
    } catch (error) {
        const inHead = splitGit.gitSafeAtRaw(cwd, 'cat-file', '-e', `HEAD:${rel}`).ok;
        const dirty = splitGit.gitSafeAtRaw(cwd, 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--', rel);
        const recovery = !inHead
            ? 'HEAD has no copy of it to restore: repair or recreate it by hand, or restore a known-good version from an earlier commit if one exists.'
            : dirty.ok && !dirty.stdout
                ? 'Fix the file and commit it if the PR has not merged. Push the fix if the PR is open. ' +
                    'If the PR already merged, fix the worktree copy in place without committing.'
                : `Restore it from git (\`git -C ${splitState.shellQuoteArg(cwd)} checkout HEAD -- ${rel}\`).`;
        return splitCli.die(`--ship aborted: ${file} is unusable (${shipErrorText(error)}). ${recovery} Then re-run --ship.`);
    }
}

function shipErrorText(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function shipGit(cwd: string, ...args: string[]): string {
    const result = splitGit.gitSafeAtRaw(cwd, ...args);
    if (!result.ok) throw new Error(`git ${args.join(' ')} in ${cwd} failed: ${result.stderr || 'unknown error'}`);
    return result.stdout;
}

const shipPathDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function decodeShipPath(bytes: Buffer, cwd: string, probe: string): string {
    try {
        return shipPathDecoder.decode(bytes);
    } catch {
        const escaped = Array.from(bytes, byte => byte >= 32 && byte <= 126
            ? String.fromCharCode(byte) : `\\x${byte.toString(16).padStart(2, '0')}`).join('');
        throw new Error(`Cannot represent invalid UTF-8 in ${probe} for ${cwd}: ${escaped}. Rename the path to a valid UTF-8 name and re-run --ship.`);
    }
}

function shipGitBytes(cwd: string, args: string[], env = process.env, input?: Buffer): Buffer {
    const result = spawnSync('git', args, {
        cwd, env: { ...env, GIT_OPTIONAL_LOCKS: '0' }, input, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024,
        stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });
    if (result.status !== 0 || result.error) {
        throw new Error(`git ${args.join(' ')} in ${cwd} failed: ${result.error?.message || result.stderr?.toString().trim() || 'unknown error'}`);
    }
    return result.stdout;
}

function shipPathRecords(cwd: string, ...args: string[]): string[] {
    const stdout = shipGitBytes(cwd, args);
    const probe = `git ${args.join(' ')}`;
    if (stdout.length === 0) return [];
    if (stdout.at(-1) !== 0) throw new Error(`Unparseable ${probe} output.`);
    const records: string[] = [];
    for (let start = 0; start < stdout.length;) {
        const end = stdout.indexOf(0, start);
        records.push(decodeShipPath(stdout.subarray(start, end), cwd, probe));
        start = end + 1;
    }
    return records;
}

function isShipRelativePath(rel: string): boolean {
    return rel.split('/').every(part => part !== '' && part !== '.' && part !== '..');
}

function shipStatus(cwd: string, folder?: string): PorcelainEntry[] {
    const records = shipPathRecords(cwd, 'status', '--porcelain=v1', '-uall', '-z', ...(folder ? ['--', folder] : []));
    const entries: PorcelainEntry[] = [];
    for (let index = 0; index < records.length; index += 1) {
        const raw = records[index];
        const status = raw.slice(0, 2);
        const paths = [raw.slice(3)];
        if (/[RC]/.test(status)) paths.push(records[++index] ?? '');
        if (
            raw[2] !== ' ' || !/^(?:\?\?|[ MADRCUT]{2})$/.test(status) || status === '  ' ||
            paths.some(rel => !isShipRelativePath(status === '??' && rel.endsWith('/') ? rel.slice(0, -1) : rel))
        ) {
            throw new Error(`Unparseable git status output in ${cwd}.`);
        }
        entries.push({ raw, indexStatus: status[0], worktreeStatus: status[1], paths });
    }
    return entries;
}

type ShipFileMode = '100644' | '100755' | '120000';
type ShipBlob = { mode: ShipFileMode; oid: string };
type ShipIndexEntry = { tag: string; rel: string; stage: string; mode: ShipFileMode | '160000'; oid: string };
type ShipPatch = {
    head: string;
    tree: string;
    patch: Buffer;
    changes: Array<{ rel: string; kind: string }>;
    additions: Map<string, ShipBlob>;
};
type ShipCarryCandidate = ShipPatch & { taskId: string; cwd: string; matchingAdditions: string[] };

function shipIndexEntries(cwd: string, folder?: string): ShipIndexEntry[] {
    return shipPathRecords(cwd, 'ls-files', '-v', '-s', '-z', ...(folder ? ['--', folder] : [])).map(record => {
        const match = /^([HSMRCKhsmrck]) (100644|100755|120000|160000) ([a-f0-9]{40}|[a-f0-9]{64}) ([0-3])\t([\s\S]+)$/.exec(record);
        if (!match || !isShipRelativePath(match[5])) throw new Error(`Unparseable git ls-files -v -s output in ${cwd}.`);
        const [, tag, mode, oid, stage, rel] = match;
        return { tag, rel, stage, mode: mode as ShipIndexEntry['mode'], oid };
    });
}

function shipFileMode(cwd: string): boolean {
    const value = shipGit(cwd, 'config', '--type=bool', '--get', '--default', 'true', 'core.fileMode').trim();
    if (value !== 'true' && value !== 'false') throw new Error(`Unparseable git config core.fileMode output in ${cwd}.`);
    return value === 'true';
}

function shipWorkingBlob(cwd: string, rel: string, stat: fs.Stats, oldMode: ShipFileMode, fileMode: boolean): ShipBlob | undefined {
    if (stat.isSymbolicLink()) {
        return {
            mode: '120000',
            oid: shipGitBytes(cwd, ['hash-object', '--no-filters', '--stdin'], undefined,
                fs.readlinkSync(path.join(cwd, rel), { encoding: 'buffer' })).toString().trim(),
        };
    }
    if (stat.isFile()) {
        return {
            mode: fileMode ? ((stat.mode & 0o100) ? '100755' : '100644') : oldMode === '100755' ? '100755' : '100644',
            oid: shipGit(cwd, 'hash-object', `--path=${rel}`, '--', rel).trim(),
        };
    }
}

function isShipFileCopy(stat: fs.Stats | undefined): boolean {
    return !!stat && (stat.isFile() || stat.isSymbolicLink());
}

function shipPathStat(cwd: string, rel: string): fs.Stats | undefined {
    try {
        return fs.lstatSync(path.join(cwd, rel), { throwIfNoEntry: false });
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOTDIR') throw error;
    }
}

function shipIndexFlagged(tag: string): boolean {
    return tag === 'S' || /^[a-z]$/.test(tag);
}

function shipDirtyPaths(cwd: string, entries: readonly PorcelainEntry[], index: readonly ShipIndexEntry[],
    includes: (rel: string) => boolean, exempt: ReadonlySet<string>): string[] {
    const paths = new Set(entries.flatMap(entry => entry.paths).filter(rel => includes(rel) && !exempt.has(rel)));
    const flagged = index.filter(({ tag, rel, stage, mode }) =>
        stage === '0' && mode !== '160000' && shipIndexFlagged(tag) && includes(rel) && !paths.has(rel));
    if (!flagged.length) return [...paths];
    const fileMode = shipFileMode(cwd);
    for (const { rel, tag, mode, oid } of flagged) {
        if (mode === '160000') continue;
        const stat = shipPathStat(cwd, rel);
        const current = stat && shipWorkingBlob(cwd, rel, stat, mode, fileMode);
        if (stat ? current?.mode !== mode || current.oid !== oid : tag.toUpperCase() !== 'S') paths.add(rel);
    }
    return [...paths];
}

function buildShipTaskTree(cwd: string, taskId: string, head: string, index: readonly ShipIndexEntry[],
    tracked: ReadonlyArray<{ rel: string; mode: ShipIndexEntry['mode']; oid: string }>, exempt: ReadonlySet<string>): string {
    const folder = `tasks/${taskId}/`;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canon-ship-index-'));
    const env = { ...process.env, GIT_INDEX_FILE: path.join(dir, 'index') };
    try {
        shipGitBytes(cwd, ['read-tree', '--no-sparse-checkout', head], env);
        // Preserve trackedness for ignored paths. The following add still
        // reads their working copies, including modifications after staging.
        if (tracked.length) {
            const entries = tracked.map(({ mode, oid, rel }) => `${mode} ${oid}\t${rel}\0`).join('');
            shipGitBytes(cwd, ['update-index', '-z', '--index-info'], env, Buffer.from(entries));
        }
        const excludes = nodeModulesExclusionArgs(folder, exempt);
        shipGitBytes(cwd, ['-c', 'core.sparseCheckout=false', 'add', '-A', '--', `:(literal)${folder}`, ...excludes], env);
        const omitted = index.filter(({ tag, rel }) => tag.toUpperCase() === 'S' && rel.startsWith(folder) &&
            !fs.lstatSync(path.join(cwd, rel), { throwIfNoEntry: false })).map(({ rel }) => rel);
        if (omitted.length) {
            const headEntries = shipGitBytes(cwd, ['--literal-pathspecs', 'ls-tree', '-z', head, '--', ...omitted]);
            shipGitBytes(cwd, ['update-index', '-z', '--index-info'], env, headEntries);
        }
        const tree = shipGitBytes(cwd, ['write-tree'], env).toString().trim();
        if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(tree)) throw new Error(`Unparseable git write-tree output in ${cwd}.`);
        return tree;
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

function buildShipPatch(cwd: string, taskId: string, index: readonly ShipIndexEntry[], exempt: ReadonlySet<string>): ShipPatch {
    const folder = `tasks/${taskId}/`;
    const head = shipGit(cwd, 'rev-parse', 'HEAD').trim();
    const ignored = new Set(shipPathRecords(cwd, '--literal-pathspecs',
        'ls-files', '--cached', '--ignored', '--exclude-standard', '-z', '--', folder));
    const ignoredTracked = index.filter(({ rel, stage }) => stage === '0' && ignored.has(rel));
    const tree = buildShipTaskTree(cwd, taskId, head, index, ignoredTracked, exempt);
    const treeEntries = shipPathRecords(cwd, 'ls-tree', '-r', '-z', tree, '--', folder);
    const gitlink = treeEntries.find(record => record.startsWith('160000 '));
    if (gitlink) {
        throw new Error(`Embedded repository at ${gitlink.slice(gitlink.indexOf('\t') + 1)} in ${cwd}. Remove or ignore it before shipping.`);
    }
    const { patch, changes } = diffShipTaskTree(cwd, taskId, head, tree);
    const added = new Set(changes.filter(({ kind }) => kind === 'A').map(({ rel }) => rel));
    const additions = new Map<string, ShipBlob>();
    for (const entry of treeEntries) {
        const tab = entry.indexOf('\t');
        const rel = entry.slice(tab + 1);
        if (!added.has(rel)) continue;
        const match = /^(100644|100755|120000) blob ([a-f0-9]{40}|[a-f0-9]{64})$/.exec(entry.slice(0, tab));
        if (!match) throw new Error(`Unparseable git ls-tree output in ${cwd} for ${rel}.`);
        additions.set(rel, { mode: match[1] as ShipFileMode, oid: match[2] });
    }
    if (added.size !== additions.size) throw new Error(`Incomplete git ls-tree output in ${cwd}.`);
    return { head, tree, patch, changes, additions };
}

function diffShipTaskTree(cwd: string, taskId: string, head: string, tree: string, omit: readonly string[] = []):
    Pick<ShipPatch, 'patch' | 'changes'> {
    const folder = `tasks/${taskId}/`;
    const diff = ['diff-tree', '-r', '--no-renames', '--no-commit-id'];
    const range = [head, tree, '--', `:(literal)${folder}`, ...omit.map(rel => `:(exclude,literal)${rel}`)];
    const records = shipPathRecords(cwd, ...diff, '--name-status', '-z', ...range);
    const changes: ShipPatch['changes'] = [];
    for (let idx = 0; idx < records.length; idx += 2) {
        const [kind, rel] = [records[idx], records[idx + 1]];
        if (!/^[ADMT]$/.test(kind) || !rel?.startsWith(folder) || !isShipRelativePath(rel)) {
            throw new Error(`Unparseable git diff-tree output in ${cwd}.`);
        }
        changes.push({ rel, kind });
    }
    const patch = changes.length ? shipGitBytes(cwd, [...diff,
        '-p', '--binary', '--full-index', '--no-ext-diff', '--no-textconv', '--no-color', '--unified=3',
        '--src-prefix=a/', '--dst-prefix=b/', ...range,
    ]) : Buffer.alloc(0);
    if (changes.length) {
        try {
            const stats = shipGitBytes(cwd, ['apply', '--numstat', '-z', '--whitespace=nowarn'], undefined, patch);
            const paths = new Set(decodeShipPath(stats, cwd, 'git apply --numstat').split('\0').slice(0, -1)
                .map(record => record.slice(record.indexOf('\t', record.indexOf('\t') + 1) + 1)));
            if (paths.size !== changes.length || changes.some(({ rel }) => !paths.has(rel))) {
                throw new Error('patch paths differ from the tree diff');
            }
        } catch (error) {
            throw new Error(`Unparseable git diff-tree patch in ${cwd}: ${shipErrorText(error)}`);
        }
    }
    return { patch, changes };
}

function shipFolderTree(cwd: string, head: string, taskId: string): string | null {
    const records = shipPathRecords(cwd, 'ls-tree', '-z', head, '--', `tasks/${taskId}`);
    if (records.length === 0) return null;
    const match = /^040000 tree ([a-f0-9]{40}|[a-f0-9]{64})\ttasks\/[\s\S]+$/.exec(records[0]);
    if (records.length !== 1 || !match) throw new Error(`Unparseable git ls-tree folder identity for tasks/${taskId} in ${cwd}.`);
    return match[1];
}

function restoreShipPatch(changes: readonly ShipPatch['changes'][number][]): void {
    // Additions can obstruct paths restored from HEAD in a file/directory
    // replacement. Remove only these exact leaves and any empty task parents.
    for (const { rel, kind } of changes) {
        if (kind !== 'A') continue;
        const absolute = path.join(REPO_ROOT, rel);
        try {
            if (fs.lstatSync(absolute, { throwIfNoEntry: false })?.isDirectory() === false) fs.unlinkSync(absolute);
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOTDIR') throw error;
        }
        const taskDir = path.join(REPO_ROOT, ...rel.split('/').slice(0, 2));
        for (let parent = path.dirname(absolute); parent !== taskDir; parent = path.dirname(parent)) {
            try { fs.rmdirSync(parent); } catch { break; }
        }
    }
    const tracked = changes.filter(({ kind }) => kind !== 'A').map(({ rel }) => rel);
    if (tracked.length) shipGit(REPO_ROOT, '--literal-pathspecs', 'checkout', 'HEAD', '--', ...tracked);
}

function checkUnarchivedShipEdits(taskId: string, cwd: string, exempt: ReadonlySet<string>):
    { matching: string[]; differing: string[]; omitted: ShipPatch['changes']; ignoredAdditions: string[] } {
    const folder = `tasks/${taskId}/`;
    const result = {
        matching: [] as string[],
        differing: [] as string[],
        omitted: [] as ShipPatch['changes'],
        ignoredAdditions: [] as string[],
    };
    try {
        const worktree = buildShipPatch(cwd, taskId, shipIndexEntries(cwd, folder), exempt);
        if (!worktree.changes.length) return result;
        // A prior carry can leave ignored additions on disk in the main
        // checkout. Recognize matching copies without applying another patch.
        const additions = [...worktree.additions].map(([rel, blob]) => ({ rel, ...blob }));
        const mainTree = buildShipTaskTree(REPO_ROOT, taskId, 'HEAD',
            shipIndexEntries(REPO_ROOT, folder), additions, new Set());
        const different = new Set(shipPathRecords(REPO_ROOT, 'diff-tree', '-r', '-z', '--no-renames',
            '--name-only', worktree.tree, mainTree, '--', folder));
        result.omitted = worktree.changes.filter(({ rel }) => different.has(rel));
        const ignored = new Set(shipPathRecords(cwd, '--literal-pathspecs',
            'ls-files', '--cached', '--ignored', '--exclude-standard', '-z', '--', folder));
        // Exempt an ignored addition only when the main checkout holds its own
        // copy; that copy is reported as excluded from the archive. Without
        // one, teardown would delete the only copy, so the guard must stop.
        result.ignoredAdditions = result.omitted
            .filter(({ rel, kind }) => kind === 'A' && ignored.has(rel) && isShipFileCopy(shipPathStat(REPO_ROOT, rel)))
            .map(({ rel }) => rel);
        for (const { rel } of additions) (different.has(rel) ? result.differing : result.matching).push(rel);
    } catch (error) {
        throw new Error(`could not read the worktree's task-folder state in ${cwd} (${shipErrorText(error)})`);
    }
    return result;
}

function isShipWorktreeEnvLink(entry: PorcelainEntry, cwd: string): boolean {
    const rel = splitWorktree.untrackedPorcelainPath(entry);
    if (!rel || !rel.startsWith('.env') || rel.includes('/')) return false;
    try {
        const link = path.join(cwd, rel);
        const target = fs.realpathSync(path.join(REPO_ROOT, rel));
        return fs.lstatSync(link).isSymbolicLink() && fs.statSync(target).isFile() && fs.realpathSync(link) === target;
    } catch {
        return false;
    }
}

function exemptShipPaths(entries: readonly PorcelainEntry[], cwd: string): Set<string> {
    const workspaceDirs = splitWorktree.workspaceDirsForNodeModulesEntries(entries);
    return new Set(entries.filter(entry =>
        splitWorktree.exemptNodeModulesPath(entry, cwd, workspaceDirs) || isShipWorktreeEnvLink(entry, cwd)).flatMap(entry => entry.paths));
}

function shipAdditionObstruction(rel: string, removals: ReadonlySet<string>): string | null | undefined {
    const parts = rel.split('/');
    for (let count = 1; count < parts.length; count += 1) {
        const parent = parts.slice(0, count).join('/');
        const stat = shipPathStat(REPO_ROOT, parent);
        if (!stat) return null;
        if (!stat.isDirectory()) return removals.has(parent) ? null : parent;
    }
}

function shipDirectoryWillBeReplaced(rel: string, removals: ReadonlySet<string>): boolean {
    if (![...removals].some(file => file.startsWith(`${rel}/`))) return false;
    return fs.readdirSync(path.join(REPO_ROOT, rel), { withFileTypes: true }).every(entry => {
        const child = `${rel}/${entry.name}`;
        return entry.isDirectory() ? shipDirectoryWillBeReplaced(child, removals) : removals.has(child);
    });
}

function checkShipAdditions(candidate: ShipCarryCandidate, paths: Set<string>): void {
    const removals = new Set(candidate.changes.filter(({ kind }) => kind === 'D').map(({ rel }) => rel));
    let fileMode: boolean | undefined;
    for (const [rel, expected] of candidate.additions) {
        const parent = shipAdditionObstruction(rel, removals);
        if (parent === null) continue;
        if (parent) {
            paths.add(parent);
            continue;
        }
        if (paths.has(rel)) continue;
        const stat = shipPathStat(REPO_ROOT, rel);
        if (!stat || (stat.isDirectory() && shipDirectoryWillBeReplaced(rel, removals))) continue;
        fileMode ??= shipFileMode(REPO_ROOT);
        const actual = shipWorkingBlob(REPO_ROOT, rel, stat, expected.mode, fileMode);
        if (actual?.mode === expected.mode && actual.oid === expected.oid) candidate.matchingAdditions.push(rel);
        else paths.add(rel);
    }
}

function shipArchivePath(rel: string): string {
    return `tasks/_archive/${rel.slice('tasks/'.length)}`;
}

function stageShipArchives(stagedPaths: readonly string[], trackedArchivePaths: ReadonlySet<string>,
    flaggedSources: readonly string[], differingArchivePaths: ReadonlySet<string>): void {
    stageArchiveChanges(stagedPaths);
    // Git can leave flagged tracked entries at the old name even after a move.
    if (flaggedSources.length) {
        shipGitBytes(REPO_ROOT, ['update-index', '--force-remove', '-z', '--stdin'], undefined,
            Buffer.from(`${flaggedSources.join('\0')}\0`));
    }
    const paths = [...new Set([...trackedArchivePaths, ...differingArchivePaths])].filter(rel => {
        const stat = shipPathStat(REPO_ROOT, rel);
        return stat?.isFile() || stat?.isSymbolicLink();
    });
    if (!paths.length) return;
    const ignored = shipPathRecords(REPO_ROOT, '--literal-pathspecs',
        'ls-files', '--others', '--ignored', '--exclude-standard', '-z', '--', ...paths);
    const tracked = ignored.filter(rel => trackedArchivePaths.has(rel));
    if (tracked.length) {
        shipGitBytes(REPO_ROOT, ['--literal-pathspecs', 'add', '-f', '--pathspec-from-file=-', '--pathspec-file-nul'],
            undefined, Buffer.from(`${tracked.join('\0')}\0`));
    }
    const differing = ignored.filter(rel => differingArchivePaths.has(rel) && !trackedArchivePaths.has(rel));
    if (differing.length) {
        warn(`These differing ignored main-checkout copies are excluded from the archive commit:\n${differing.map(rel => `    ${rel}`).join('\n')}`);
    }
}

function shipTasks(taskIds: string[], mergeMethod: ShipMergeMethod): void {
    const resolveShipCwd = (taskId: string): string => {
        const tasksDirOverride = process.env.CANON_TASKS_DIR_OVERRIDE;
        if (tasksDirOverride) {
            // The override points at a tasks/ root. Ship reads join back through
            // its parent cwd so downstream path joins continue to land under the
            // override tree instead of the supervising checkout.
            return path.dirname(tasksDirOverride);
        }
        if (splitState.isOrphanedWorktreeState(taskId)) return REPO_ROOT;
        return path.dirname(path.dirname(taskDirFor(taskId)));
    };

    let registry = new Set<string>();
    let registryFailure: string | undefined;
    if (!process.env.CANON_TASKS_DIR_OVERRIDE) {
        try {
            registry = shipWorktreeRegistry();
        } catch (error) {
            registryFailure = shipErrorText(error);
        }
    }

    const liveWorktreeByTask = new Map<string, string>();
    const checkLiveStatus = (taskId: string, cwd: string): void => {
        if (registry.has(cwd) && readLiveShipStatus(cwd, taskId).worktree === true) {
            liveWorktreeByTask.set(taskId, cwd);
        }
    };
    // A conventional worktree can be found even after its status file is deleted.
    try {
        if (registry.size > 0) {
            const conventional = new Map(taskIds.map(taskId => [taskId, shipRealDirectory(splitWorktree.worktreePath(taskId))]));
            for (const [taskId, cwd] of conventional) {
                if (cwd !== null) checkLiveStatus(taskId, cwd);
            }
            for (const [taskId, direct] of conventional) {
                const resolved = shipRealDirectory(resolveShipCwd(taskId));
                if (resolved !== null && resolved !== direct) checkLiveStatus(taskId, resolved);
            }
        }
    } catch (error) {
        splitCli.die(`--ship aborted: could not resolve a task worktree: ${shipErrorText(error)}.`);
    }

    const mainStatusTasks = new Set<string>();
    const trackedArchivePaths = new Set<string>();
    const differingArchivePaths = new Set<string>();
    const taskStatuses = new Map<string, StatusJson>();
    const readShipStatus = (taskId: string): StatusJson => {
        if (mainStatusTasks.has(taskId)) return readValidatedShipStatus(path.join(taskDirForRepoRoot(taskId), 'status.json'), taskId);
        const taskCwd = resolveShipCwd(taskId);
        const candidates = [
            path.join(taskCwd, 'tasks', taskId, 'status.json'),
            path.join(taskCwd, taskId, 'status.json'),
            path.join(taskDirForRepoRoot(taskId), 'status.json'),
        ];
        for (const candidate of candidates) {
            if (fs.existsSync(candidate)) return splitState.readStatusFromPath(candidate, taskId);
        }
        const snapshot = taskStatuses.get(taskId);
        if (snapshot) return snapshot;
        return splitState.readStatusFromPath(candidates[0], taskId);
    };
    const readShipBranchName = (taskId: string): string => {
        const branch = readShipStatus(taskId).branch;
        return branch && branch.trim() ? branch.trim() : `task/${taskId}`;
    };
    const baseBranches = new Set<string>();
    try {
        for (const taskId of taskIds) {
            const checkout = resolveShipCwd(taskId);
            if (!fs.existsSync(path.join(checkout, 'tasks', taskId, 'status.json')) &&
                !fs.existsSync(path.join(taskDirForRepoRoot(taskId), 'status.json'))) {
                splitCli.die(`No status.json at tasks/${taskId}/status.json — run canon task new ${taskId} first`);
            }
            const status = readShipStatus(taskId);
            const declared = status.base_branch?.trim() ?? '';
            baseBranches.add(declared || splitGit.getDefaultBaseBranch());
        }
    } catch (error) {
        splitCli.die(shipErrorText(error));
    }
    if (baseBranches.size > 1) {
        splitCli.die(
            `Bundle base_branch mismatch: tasks have different base branches (${[...baseBranches].join(', ')}). ` +
            `All tasks in a bundle must target the same base. Align them with \`canon task set <id> base_branch <branch>\` before the tasks branch; once branched, ask the human to fix status.json.`,
        );
    }
    const baseBranch = [...baseBranches][0];

    const requireShipPhase = (taskId: string, status: StatusJson, fail: (message: string) => never, merged = false): void => {
        const currentPhase = getCurrentPhase(status);
        if (currentPhase !== 'human_review' && currentPhase !== 'complete') {
            const hint = merged
                ? `\n  --ship read ${path.join(TASKS_DIR, taskId, 'status.json')} in the main checkout. ` +
                    `Run \`CANON_TASKS_DIR_OVERRIDE=${splitState.shellQuoteArg(TASKS_DIR)} canon task phase ${taskId} ${currentPhase} done\`. ` +
                    'Include the verdict when required, then re-run --ship.'
                : '';
            fail(`--ship requires tasks at human_review or complete. '${taskId}' is at: ${currentPhase}${hint}`);
        }
    };
    for (const taskId of taskIds) {
        if (!liveWorktreeByTask.has(taskId)) requireShipPhase(taskId, readShipStatus(taskId), splitCli.die);
    }
    // Snapshot only the values that are stable across the upcoming branch
    // switch + merge: `branch` is set at task creation, `worktree` likewise.
    // We deliberately do NOT capture the full `status` object — using a
    // pre-switch snapshot for the archive-loop write would overwrite fields
    // that landed via the PR merge if local was behind origin (Codex P2
    // on PR #103). The archive loop reads status fresh post-merge instead.
    type ShipTaskSnapshot = { branch: string; worktree: boolean };
    const taskSnapshots = new Map<string, ShipTaskSnapshot>();
    const branchByTaskId = new Map<string, string>();
    for (const taskId of taskIds) {
        const status = readShipStatus(taskId);
        const branch = readShipBranchName(taskId);
        taskStatuses.set(taskId, status);
        taskSnapshots.set(taskId, {
            branch,
            worktree: status.worktree === true,
        });
        branchByTaskId.set(taskId, branch);
    }
    const taskSnapshot = (taskId: string): ShipTaskSnapshot => {
        const snapshot = taskSnapshots.get(taskId);
        if (!snapshot) splitCli.die(`Missing pre-switch ship snapshot for task '${taskId}'.`);
        return snapshot;
    };

    // Read-only pre-flight before shared-doc preservation, branch switches, or any merge.
    const openPRByBranch = new Map<string, number>();
    if (ghAvailable) {
        for (const branch of new Set(branchByTaskId.values())) {
            const lookup = splitForge.lookupPRByBranch(branch, baseBranch, 'open');
            if (lookup.kind === 'unreadable') {
                splitCli.die(
                    `--ship aborted: could not read the open-PR listing for ${branch}: ${lookup.reason}. ` +
                    'Nothing was changed; re-running `--ship` is safe.',
                );
            }
            if (lookup.kind === 'found') openPRByBranch.set(branch, lookup.number);
        }
        if (openPRByBranch.size > 0) {
            const parsed = splitForge.readAllowedMergeMethods();
            if (!parsed.ok) {
                splitCli.die(
                    `--ship aborted: could not read the repository's merge settings for ${mergeMethod} ` +
                    `(\`ship.merge_method\` in \`.canon/config.json\`). Nothing was changed; re-running \`--ship\` is safe.`,
                );
            }
            if (!parsed.allowed[mergeMethod]) {
                const allowed = SHIP_MERGE_METHODS.filter(method => parsed.allowed[method]);
                splitCli.die(
                    `--ship aborted: the repository does not allow configured merge method '${mergeMethod}' ` +
                    `(\`ship.merge_method\` in \`.canon/config.json\`). Allowed methods: ${allowed.length ? allowed.join(', ') : 'none'}.`,
                );
            }
        }
    }

    const prStateByBranch = new Map<string, 'open' | 'merged'>();
    for (const [taskId, branch] of branchByTaskId) {
        if (prStateByBranch.has(branch) || !ghAvailable) continue;
        if (openPRByBranch.has(branch)) {
            prStateByBranch.set(branch, 'open');
            continue;
        }
        const cwd = liveWorktreeByTask.get(taskId);
        if (!cwd && !(registryFailure && taskSnapshot(taskId).worktree)) continue;
        const pinned = readSidecarPRNumber(taskId, path.join(cwd ?? resolveShipCwd(taskId), 'tasks', taskId));
        let number = pinned;
        if (number === null) {
            const lookup = splitForge.lookupPRByBranch(branch, baseBranch, 'merged');
            if (lookup.kind === 'unreadable') {
                splitCli.die(`--ship aborted: could not read the merged-PR listing for ${branch}: ${lookup.reason}. Re-run --ship.`);
            }
            if (lookup.kind === 'none') continue;
            number = lookup.number;
        }

        const result = splitForge.readPR(number);
        if (!result.ok || result.pr.state === null ||
            (pinned === null && (result.pr.state !== 'MERGED' || result.pr.baseRef !== baseBranch)) ||
            (result.pr.state === 'MERGED' && (!result.pr.baseRef || !/^[a-f0-9]{40}$/i.test(result.pr.headSha ?? '')))) {
            splitCli.die(`--ship aborted: could not read reliable merged state for PR #${number} (${branch}). Re-run --ship.`);
        }
        if (result.pr.state === 'MERGED' && result.pr.baseRef === baseBranch) {
            prStateByBranch.set(branch, 'merged');
        }
    }
    if (registryFailure && taskIds.some(taskId => {
        const snapshot = taskSnapshot(taskId);
        return snapshot.worktree && prStateByBranch.has(snapshot.branch);
    })) {
        splitCli.die(`--ship aborted: could not list git worktrees: ${registryFailure}. Re-running --ship is safe.`);
    }

    const mergedLive = new Set(taskIds.filter(taskId =>
        liveWorktreeByTask.has(taskId) && prStateByBranch.get(taskSnapshot(taskId).branch) === 'merged'));
    if (mergedLive.size && openPRByBranch.size) {
        const open = taskIds.filter(taskId => openPRByBranch.has(taskSnapshot(taskId).branch));
        splitCli.die(`--ship aborted: ${[...mergedLive].join(', ')} already merged and ${open.join(', ')} have an open PR. Ship them separately.`);
    }

    const carryCandidates: ShipCarryCandidate[] = [];
    const openProblems: string[] = [];
    const exemptByCheckout = new Map<string, Set<string>>();
    const worktreeEntries = new Map<string, Array<{ taskId: string; branch: string }>>();
    for (const [taskId, cwd] of liveWorktreeByTask) {
        const { branch } = taskSnapshot(taskId);
        if (!prStateByBranch.has(branch)) continue;
        const group = worktreeEntries.get(cwd) ?? [];
        group.push({ taskId, branch });
        worktreeEntries.set(cwd, group);
    }
    try {
        for (const [cwd, group] of worktreeEntries) {
            const openBranches = [...new Set(group.map(({ branch }) => branch))]
                .filter(branch => prStateByBranch.get(branch) === 'open');
            for (const branch of openBranches) {
                const remoteRef = `refs/remotes/origin/${branch}`;
                shipGit(cwd, 'fetch', 'origin', `+refs/heads/${branch}:${remoteRef}`);
                const ref = shipGit(cwd, 'rev-parse', '--symbolic-full-name', 'HEAD').trim();
                const checkout = `git -C ${splitState.shellQuoteArg(cwd)} checkout ${splitState.shellQuoteArg(branch)}`;
                if (ref === 'HEAD') {
                    openProblems.push(`${cwd} has a detached HEAD. Check out ${branch} with \`${checkout}\`.`);
                } else if (!ref.startsWith('refs/heads/') || ref.length === 'refs/heads/'.length) {
                    throw new Error(`Unparseable git rev-parse branch output in ${cwd}.`);
                } else if (ref !== `refs/heads/${branch}`) {
                    openProblems.push(`${cwd} has ${ref.slice('refs/heads/'.length)} checked out. Check out ${branch} with \`${checkout}\`.`);
                } else {
                    const count = shipGit(cwd, 'rev-list', '--count', `HEAD..${remoteRef}`).trim();
                    if (!/^\d+$/.test(count)) throw new Error(`Unparseable git rev-list behind count in ${cwd}.`);
                    if (Number(count) > 0) {
                        const ahead = shipGit(cwd, 'rev-list', '--count', `${remoteRef}..HEAD`).trim();
                        if (!/^\d+$/.test(ahead)) throw new Error(`Unparseable git rev-list ahead count in ${cwd}.`);
                        if (Number(ahead) > 0) {
                            openProblems.push(
                                `${cwd} has diverged from origin/${branch} (${count} behind, ${ahead} ahead). ` +
                                'Reconcile the branches while preserving local commits, push the reconciled branch, then re-run --ship.',
                            );
                        } else {
                            const pull = `git -C ${splitState.shellQuoteArg(cwd)} pull --ff-only origin ${splitState.shellQuoteArg(branch)}`;
                            openProblems.push(`${cwd} is ${count} commit(s) behind origin/${branch}. Pull with \`${pull}\`.`);
                        }
                    }
                }
            }

            let entries: PorcelainEntry[];
            try {
                entries = shipStatus(cwd);
            } catch (error) {
                if (openBranches.length) throw error;
                warn(`Could not read the worktree's state in ${cwd}: ${shipErrorText(error)}`);
                entries = [];
            }
            const exempt = exemptShipPaths(entries, cwd);
            exemptByCheckout.set(cwd, exempt);
            const folders = group.map(({ taskId }) => `tasks/${taskId}/`);
            const isCode = (rel: string) => !folders.some(folder => rel.startsWith(folder));
            let index: ShipIndexEntry[] = [];
            let codePaths: string[];
            try {
                index = shipIndexEntries(cwd);
                codePaths = shipDirtyPaths(cwd, entries, index, isCode, exempt);
            } catch (error) {
                if (openBranches.length) throw error;
                warn(`Could not check for hidden worktree code edits in ${cwd}: ${shipErrorText(error)}`);
                codePaths = shipDirtyPaths(cwd, entries, [], isCode, exempt);
            }
            if (codePaths.length > 0) {
                const lines = codePaths.map(rel => `    ${rel}${rel.endsWith('/') ? ' (embedded repository: remove or ignore it)' : ''}`).join('\n');
                if (openBranches.length > 0) {
                    openProblems.push(
                        `These uncommitted changes in ${cwd} are not part of the PR:\n${lines}\n` +
                        `  Commit and push them to ${openBranches.join(', ')}, or revert them, then re-run --ship.`,
                    );
                } else {
                    warn(`These uncommitted changes in ${cwd} are not part of the merged PR:\n${lines}`);
                }
            }
            if (openBranches.length && openProblems.length === 0) {
                for (const { taskId } of group) {
                    const folder = `tasks/${taskId}/`;
                    const embedded = entries.flatMap(entry => entry.paths).find(rel => rel.startsWith(folder) && rel.endsWith('/'));
                    if (embedded) throw new Error(`Embedded repository at ${embedded} in ${cwd}. Remove or ignore it before shipping.`);
                    const patch = buildShipPatch(cwd, taskId, index, exempt);
                    if (patch.patch.length) carryCandidates.push({ taskId, cwd, ...patch, matchingAdditions: [] });
                }
            }
        }
    } catch (error) {
        splitCli.die(`--ship aborted: could not check the task worktree: ${shipErrorText(error)}. Re-running --ship is safe.`);
    }
    if (openProblems.length > 0) splitCli.die(`--ship aborted:\n  ${openProblems.join('\n  ')}`);

    const mainChanges: string[] = [];
    try {
        for (const candidate of carryCandidates) {
            const { taskId, cwd } = candidate;
            const folder = `tasks/${taskId}/`;
            const paths = new Set(shipDirtyPaths(REPO_ROOT, shipStatus(REPO_ROOT, folder),
                shipIndexEntries(REPO_ROOT, folder), rel => rel.startsWith(folder), new Set()));
            checkShipAdditions(candidate, paths);
            if (paths.size) {
                mainChanges.push(`  ${[...paths].join(', ')}. Move each edit into ${path.join(cwd, 'tasks', taskId)} or revert it in the main checkout.`);
            }
        }
    } catch (error) {
        splitCli.die(`--ship aborted: could not check main-checkout task files: ${shipErrorText(error)}. Re-running --ship is safe.`);
    }
    if (mainChanges.length) {
        splitCli.die(`--ship aborted: the main checkout has uncommitted task-folder changes:\n${mainChanges.join('\n')}\n` +
            'Move any ignored files that block the carry out of the way. Re-run --ship after resolving the listed paths.');
    }

    // Ship closes human_review directly, so it must run the same gate as the
    // task CLI. The phase check and artifact root come from the same copy.
    const runShipGate = (taskId: string, status: StatusJson, tasksRoot: string, hintDir: string | null,
        fail: (message: string) => never): void => {
        if (getCurrentPhase(status) !== 'human_review') return;
        const result = splitValidation.checkPhaseGate(taskId, 'human_review', undefined, tasksRoot);
        if (result.ok) return;
        const hint = hintDir && /unresolved human_pending check/.test(result.reason)
            ? `\n  In ${hintDir}, resolve the row in handoff.md or add an "Acknowledged:" waiver to done.md, then re-run --ship. No commit or push is needed.`
            : '';
        fail(`--ship aborted for '${taskId}': ${result.reason}${hint}`);
    };
    for (const taskId of taskIds) {
        if (mergedLive.has(taskId)) continue;
        const status = readShipStatus(taskId);
        requireShipPhase(taskId, status, splitCli.die);
        const cwd = liveWorktreeByTask.get(taskId);
        const tasksRoot = process.env.CANON_TASKS_DIR_OVERRIDE ?? path.join(resolveShipCwd(taskId), 'tasks');
        const hintDir = cwd && openPRByBranch.has(taskSnapshot(taskId).branch) ? path.join(cwd, 'tasks', taskId) : null;
        runShipGate(taskId, status, tasksRoot, hintDir, splitCli.die);
    }

    // Keep local-only commits out of the teardown path even if the open-PR lookup found nothing.
    for (const taskId of taskIds) {
        assertTaskBranchPushed(taskId, readShipBranchName(taskId));
    }

    // Worktree-mode tasks should leave no REPO_ROOT task-state mirror dirty under
    // the worktree-canonical model. Classify shared-doc dirt before merge-time
    // branch changes so live managed-doc edits fail closed and pure-append
    // telemetry can be restored after archive staging and before commit/push.
    let preservedSharedDocDirt: PreservedTelemetryEntry[] = [];
    // Re-append preserved sibling telemetry dirt and drop its backups. Safe to call
    // more than once: the list is emptied after restoring.
    const restorePreservedSharedDocDirt = (): void => {
        for (const { relPath, suffix, backupPath } of preservedSharedDocDirt) {
            fs.appendFileSync(path.join(REPO_ROOT, relPath), suffix, 'utf8');
            fs.rmSync(backupPath, { force: true });
            info(`Re-applied preserved ${relPath} dirt as uncommitted changes; backup removed.`);
        }
        preservedSharedDocDirt = [];
    };
    const restoreThenDie = (message: string): never => {
        try {
            restorePreservedSharedDocDirt();
        } catch (error) {
            const backups = preservedSharedDocDirt.map(({ backupPath }) => backupPath)
                .filter(backupPath => fs.existsSync(backupPath)).join(', ') || 'none';
            warn(`Could not restore the telemetry notes set aside for this --ship (${shipErrorText(error)}). Backups that may remain: ${backups}`);
        }
        return splitCli.die(message);
    };
    if (taskIds.some(id => taskSnapshot(id).worktree)) {
        preservedSharedDocDirt = classifyAndPreserveSharedDocDirt();
    }

    const orphanedStatusPaths = taskIds
        .filter(taskId => taskSnapshot(taskId).worktree && resolveShipCwd(taskId) === REPO_ROOT)
        .map(taskId => path.join('tasks', taskId, 'status.json'));
    if (orphanedStatusPaths.length > 0) {
        splitGit.gitSafe('checkout', 'HEAD', '--', ...orphanedStatusPaths);
    }

    const currentBaseCheckout = splitGit.getCurrentBranch();
    if (currentBaseCheckout !== baseBranch) {
        if (!splitGit.branchExistsLocally(baseBranch)) {
            restoreThenDie(
                `Task bundle targets base branch '${baseBranch}', but the current checkout is '${currentBaseCheckout}' ` +
                `and '${baseBranch}' is not available locally. Check out the declared base branch first or fetch it, then re-run.`,
            );
        }
        splitCli.info(`Switching from '${currentBaseCheckout}' to base branch '${baseBranch}' before shipping...`);
        const checkout = splitGit.gitSafe('checkout', baseBranch);
        if (!checkout.ok) restoreThenDie(`--ship aborted: could not check out ${baseBranch}: ${checkout.stderr}`);
    }

    if (mergedLive.size) {
        assertLocalBaseInSyncWithOrigin(baseBranch, restoreThenDie, { shippedTaskIds: taskIds });
        for (const taskId of mergedLive) {
            mainStatusTasks.add(taskId);
            const cwd = liveWorktreeByTask.get(taskId)!;
            let unarchived: ReturnType<typeof checkUnarchivedShipEdits>;
            try {
                unarchived = checkUnarchivedShipEdits(taskId, cwd, exemptByCheckout.get(cwd) ?? new Set());
            } catch (error) {
                return restoreThenDie(
                    `--ship stopped before archive and worktree teardown: ${shipErrorText(error)}. ` +
                    `Its uncommitted task edits cannot be checked against the main checkout, so the worktree is left in place. ` +
                    `Fix the problem and re-run --ship, or, if the worktree holds nothing you need, remove it with ` +
                    `\`git worktree remove --force ${splitState.shellQuoteArg(cwd)}\` and re-run --ship.`,
                );
            }
            const { matching, differing, omitted, ignoredAdditions } = unarchived;
            const unsafeOmitted = omitted.filter(({ rel }) => !ignoredAdditions.includes(rel));
            if (unsafeOmitted.length) {
                const files = unsafeOmitted.map(({ rel }) => `    ${rel}`).join('\n');
                const worktreeArg = splitState.shellQuoteArg(cwd);
                const tracked = unsafeOmitted.filter(({ kind }) => kind !== 'A').map(({ rel }) => splitState.shellQuoteArg(rel));
                const additions = unsafeOmitted.filter(({ kind }) => kind === 'A').map(({ rel }) => splitState.shellQuoteArg(rel));
                const discard = [
                    tracked.length ? `restore tracked edits with \`git -C ${worktreeArg} checkout HEAD -- ${tracked.join(' ')}\`` : '',
                    additions.length ? `remove untracked additions with \`(cd ${worktreeArg} && rm -f -- ${additions.join(' ')})\`` : '',
                ].filter(Boolean).join(' and ');
                return restoreThenDie(
                    `--ship stopped before archive and worktree teardown: These task-folder edits in the live worktree ${cwd} differ from the main checkout:\n${files}\n` +
                    `To keep them, copy the listed files from the worktree into the same paths in the main checkout (and apply any listed deletions there), then re-run --ship. ` +
                    `To deliberately discard them, ${discard}, then re-run --ship.`,
                );
            }
            for (const rel of matching) trackedArchivePaths.add(shipArchivePath(rel));
            for (const rel of differing) differingArchivePaths.add(shipArchivePath(rel));
            let status: StatusJson;
            try {
                status = readShipStatus(taskId);
            } catch (error) {
                return restoreThenDie(
                    `--ship aborted: ${path.join(taskDirForRepoRoot(taskId), 'status.json')} is unusable (${shipErrorText(error)}). Fix the main checkout's copy and re-run --ship.`,
                );
            }
            requireShipPhase(taskId, status, restoreThenDie, true);
            runShipGate(taskId, status, TASKS_DIR, taskDirForRepoRoot(taskId), restoreThenDie);
        }
    } else {
        const shipBaseDivergenceResult = splitValidation.verifyBaseDivergence(baseBranch, REPO_ROOT);
        if (!shipBaseDivergenceResult.ok) {
            restoreThenDie(`--ship aborted: git error checking base divergence: ${shipBaseDivergenceResult.stderr || 'unknown error'}`);
        } else if (!shipBaseDivergenceResult.fetchFailed && shipBaseDivergenceResult.commits.length > 0) {
            if (!cliArgs.allowDivergentBase) {
                restoreThenDie(splitValidation.verifyBaseDivergenceFromData(shipBaseDivergenceResult.commits, baseBranch));
            }
            splitCli.warn(
                `--allow-divergent-base override: bypassing base-divergence gate at --ship. Divergent commits:\n` +
                shipBaseDivergenceResult.commits.map(commit => `  ${commit.sha.slice(0, 7)}  ${commit.subject}`).join('\n'),
            );
        }
    }

    const prefetchedPRHeads = new Map<number, string | null>();
    for (const taskId of taskIds) {
        const { branch: branchName } = taskSnapshot(taskId);
        if (!splitGit.branchExistsLocally(branchName)) continue;

        const activeCwd = resolveShipCwd(taskId);
        const prNum = resolveProofPRNumberForPrefetch(taskId, branchName, baseBranch, activeCwd);
        if (prNum === null || prefetchedPRHeads.has(prNum)) continue;

        const prHead = getMergedPRHeadSha(prNum);
        if (prHead === null) {
            prefetchedPRHeads.set(prNum, null);
            continue;
        }

        prefetchedPRHeads.set(prNum, materializePRHead(activeCwd, prNum, prHead) ? prHead : null);
    }
    const mergedBranches = new Set<string>();
    const carriedTaskDirs = new Map<string, string>();
    const mergedBeforeRun = (taskId: string): boolean => {
        const branch = taskSnapshot(taskId).branch;
        if (prStateByBranch.get(branch) === 'merged') return true;
        if (!ghAvailable) return false;
        try {
            const taskDir = path.join(resolveShipCwd(taskId), 'tasks', taskId);
            const number = readSidecarPRNumber(taskId, taskDir) ?? findMergedPRNumber(branch, baseBranch);
            if (number === null) return false;
            const result = splitForge.readPR(number);
            return result.ok && result.pr.state === 'MERGED' && result.pr.baseRef === baseBranch;
        } catch {
            // A failed lookup must not place an unproven task in merged cleanup.
            return false;
        }
    };
    const stopShip = (message: string): never => {
        if (mergedBranches.size === 0) return restoreThenDie(message);

        const alreadyMerged = (taskId: string): boolean => mergedBranches.has(taskSnapshot(taskId).branch);
        const mergedTasks = taskIds.filter(alreadyMerged);
        const stillOpen = (taskId: string): boolean => !alreadyMerged(taskId) && openPRByBranch.has(taskSnapshot(taskId).branch);
        const openTasks = taskIds.filter(stillOpen);
        const earlier = new Set(taskIds.filter(taskId => !alreadyMerged(taskId) && !stillOpen(taskId) && mergedBeforeRun(taskId)));
        const mergedGroup = taskIds.filter(taskId => alreadyMerged(taskId) || earlier.has(taskId));
        const unproven = taskIds.filter(taskId => !alreadyMerged(taskId) && !stillOpen(taskId) && !earlier.has(taskId));
        const mergedPRs = [...openPRByBranch].flatMap(([branch, pr]) => mergedBranches.has(branch) ? [`#${pr}`] : []);
        const lines = [
            message,
            `Already merged (${mergedPRs.length === 1 ? 'PR' : 'PRs'} ${mergedPRs.join(', ')}): ${mergedTasks.join(', ')}.`,
        ];
        if (earlier.size) lines.push(`Merged before this run: ${[...earlier].join(', ')}.`);
        if (openTasks.length) lines.push('The base branch has not been pulled yet. No task-folder carry ran for the merged group.');
        if (openTasks.length || unproven.length) {
            lines.push(`Ship the merged group separately with \`${shipCommand(mergedGroup)}\`.`);
        } else {
            lines.push(`After resolving the reported problem, resume cleanup with \`${shipCommand(taskIds)}\`.`);
        }
        if (carryCandidates.some(({ taskId }) => alreadyMerged(taskId) && !carriedTaskDirs.has(taskId))) {
            lines.push(describeUnappliedShipCarry(baseBranch));
        } else if (mergedGroup.some(taskId => liveWorktreeByTask.has(taskId))) {
            lines.push(shipMergedBaseRequirement(baseBranch));
        }
        if (openTasks.length) {
            lines.push(`Still open: ${openTasks.join(', ')}. Fix the reported problem and ship this group separately with \`${shipCommand(openTasks)}\`.`);
        }
        if (unproven.length) {
            lines.push(`Merge not proven: ${unproven.join(', ')}. Ship each one on its own: ${unproven.map(taskId => `\`${shipCommand([taskId])}\``).join(', ')}.`);
        }
        return restoreThenDie(lines.join('\n'));
    };

    // Keep the existing fallback safety checks for cleanup and Other.
    let mergeResult: ReturnType<typeof mergeOpenPRsAndPull>;
    try {
        mergeResult = mergeOpenPRsAndPull(taskIds, baseBranch, branchByTaskId, openPRByBranch, mergeMethod, mergedBranches, stopShip);
        if ('merged' in mergeResult && !mergeResult.merged && !mergedLive.size) {
            assertLocalBaseInSyncWithOrigin(baseBranch, restoreThenDie);
        }
    } catch (error) {
        return stopShip(`--ship could not update the base checkout: ${shipErrorText(error)}`);
    }
    if ('failed' in mergeResult) {
        return stopShip(formatMergeFailureMessage({
            ...mergeResult.failed, retryTaskIds: mergedBranches.size ? undefined : taskIds,
        }));
    }
    if ('pullFailed' in mergeResult) {
        return stopShip(`--ship stopped after the PR merge succeeded: git pull --no-rebase --ff-only --no-autostash origin ${baseBranch} failed: ${mergeResult.pullFailed}`);
    }
    if (!mergeResult.merged) {
        for (const taskId of taskIds) assertNoOpenPRForTask(taskSnapshot(taskId).branch, baseBranch, taskIds, mergeMethod, restoreThenDie);
        for (const taskId of taskIds) assertOriginTaskBranchAbsent(taskSnapshot(taskId).branch, baseBranch, taskIds, restoreThenDie);
    }

    if (carryCandidates.length) {
        const stopCarry = (reason: string): never => stopShip(`--ship stopped after merging the PR: ${reason}`);
        try {
            const mismatches = carryCandidates.filter(({ cwd, taskId, head }) =>
                shipFolderTree(REPO_ROOT, 'HEAD', taskId) !== shipFolderTree(cwd, head, taskId));
            if (mismatches.length) {
                stopCarry(`The base changed the task folder during the merge for ${mismatches.map(({ taskId }) => taskId).join(', ')}.`);
            }
            const patches = carryCandidates.map(candidate => {
                if (!candidate.matchingAdditions.length) return candidate;
                const fileMode = shipFileMode(REPO_ROOT);
                for (const rel of candidate.matchingAdditions) {
                    const expected = candidate.additions.get(rel)!;
                    const stat = shipPathStat(REPO_ROOT, rel);
                    const actual = stat && shipWorkingBlob(REPO_ROOT, rel, stat, expected.mode, fileMode);
                    if (actual?.mode !== expected.mode || actual.oid !== expected.oid) {
                        stopCarry(`The main checkout copy of ${rel} changed during the merge.`);
                    }
                }
                return diffShipTaskTree(candidate.cwd, candidate.taskId, candidate.head, candidate.tree, candidate.matchingAdditions);
            });
            const patch = Buffer.concat(patches.map(entry => entry.patch));
            if (patch.length) {
                shipGitBytes(REPO_ROOT, ['apply', '--check', '--whitespace=nowarn'], undefined, patch);
                try {
                    shipGitBytes(REPO_ROOT, ['apply', '--whitespace=nowarn'], undefined, patch);
                } catch (applyError) {
                    const changes = patches.flatMap(entry => entry.changes);
                    try {
                        restoreShipPatch(changes);
                    } catch (restoreError) {
                        const added = changes.filter(change => change.kind === 'A').map(change => splitState.shellQuoteArg(change.rel));
                        const tracked = changes.filter(change => change.kind !== 'A').map(change => splitState.shellQuoteArg(change.rel));
                        const cwd = splitState.shellQuoteArg(REPO_ROOT);
                        const remove = added.length ? `Remove these patch additions with (cd ${cwd} && rm -f -- ${added.join(' ')}). ` : '';
                        const restore = tracked.length ? `Run git -C ${cwd} --literal-pathspecs checkout HEAD -- ${tracked.join(' ')} before retrying.` : '';
                        stopCarry(`${shipErrorText(applyError)}. Main-checkout task folders may be partially updated (${shipErrorText(restoreError)}). ${remove}${restore}`);
                    }
                    stopCarry(`${shipErrorText(applyError)}. The main checkout's task folders were restored to the merged state.`);
                }
            }
            for (const { cwd, taskId, additions } of carryCandidates) {
                carriedTaskDirs.set(taskId, path.join(cwd, 'tasks', taskId));
                mainStatusTasks.add(taskId);
                for (const rel of additions.keys()) trackedArchivePaths.add(shipArchivePath(rel));
            }
        } catch (error) {
            stopCarry(shipErrorText(error));
        }
    }

    // Post-merge: project-specific hook (default no-op; edit runPostMergeHook).
    runPostMergeHook();

    const proofFailures: Array<{ taskId: string; reason: string }> = [];
    for (const taskId of taskIds) {
        const branchName = taskSnapshot(taskId).branch;
        if (!splitGit.branchExistsLocally(branchName)) continue;

        const activeCwd = resolveShipCwd(taskId);
        const tipResult = splitGit.gitSafeAt(activeCwd, 'rev-parse', branchName);
        if (!tipResult.ok || !tipResult.stdout.trim()) {
            proofFailures.push({ taskId, reason: `Could not resolve local tip for ${branchName}.` });
            continue;
        }

        const proof = establishMergeProof(taskId, branchName, tipResult.stdout.trim(), baseBranch, activeCwd, prefetchedPRHeads);
        if (!proof.proven) proofFailures.push({ taskId, reason: proof.reason });
    }
    if (proofFailures.length > 0) {
        const lines = proofFailures.map(({ taskId, reason }) => `  ${taskId}: ${reason}`).join('\n');
        const message =
            `--ship aborted: merge proof could not be established for the following task(s):\n` +
            `${lines}\n\n` +
            `Recovery:\n` +
            `  - Verify the PR was merged: gh pr list --head <branch> --state merged.\n` +
            `  - If merged but proof fails after branch reuse or local advancement, delete the local branch\n` +
            `    (git branch -D <branch>) and re-run --ship; the no-branch path archives without proof.\n` +
            `  - --force does not bypass this gate.`;
        stopShip(message);
    }

    const followupsByTask: Array<{ taskId: string; rows: FollowupRow[] }> = [];
    for (const taskId of taskIds) {
        let parsed: FollowupsParse;
        try {
            parsed = parseFollowups(fs.readFileSync(path.join(taskDirForRepoRoot(taskId), 'done.md'), 'utf8'));
        } catch (err) {
            const missing = (err as NodeJS.ErrnoException).code === 'ENOENT';
            const detail = missing ? 'done.md is missing' : `done.md could not be read (${err instanceof Error ? err.message : String(err)})`;
            warn(`Follow-ups for '${taskId}' not listed: ${detail}.`);
            continue;
        }
        if (parsed.kind === 'missing') {
            warn(`Follow-ups for '${taskId}' not listed: done.md has no \`## Follow-ups\` section.`);
        } else if (parsed.kind === 'unparseable') {
            warn(`Follow-ups for '${taskId}' not listed: ${parsed.reason}.`);
        } else {
            followupsByTask.push({ taskId, rows: parsed.rows });
        }
    }

    // Fold before teardown, status writes, or archive moves so a fold failure leaves
    // --ship re-runnable. Failures after the fold need the documented manual recovery.
    let foldedDocs: string[] = [];
    try {
        foldedDocs = foldTelemetryFragments(REPO_ROOT, taskIds, taskDirForRepoRoot, carriedTaskDirs, retained =>
            warn(`These worktree telemetry fragments differ from the folded copy and were left in place:\n${retained.map(file => `    ${file}`).join('\n')}`));
        for (const file of foldedDocs) {
            info(`Folded task telemetry into ${file}.`);
        }
    } catch (error) {
        stopShip(`--ship aborted: could not fold task telemetry fragments: ${error instanceof Error ? error.message : String(error)}. ` +
            'Fix the shared docs or fragment write/read error and re-run --ship; no task has been archived.');
    }

    const localBranchesToDelete: string[] = [];
    const flaggedArchiveSources: string[] = [];
    try {
        const archiveDir = path.join(TASKS_DIR, '_archive');
        if (!fs.existsSync(archiveDir)) fs.mkdirSync(archiveDir, { recursive: true });

        for (const taskId of taskIds) {
            const { worktree: hasWorktree, branch: branchName } = taskSnapshot(taskId);

            // Read the status in the selected checkout before teardown. A
            // pre-switch snapshot would overwrite fields landed by the merge.
            const status = readShipStatus(taskId);

            if (liveWorktreeByTask.has(taskId) && prStateByBranch.has(branchName)) {
                for (const { rel, stage, tag } of shipIndexEntries(REPO_ROOT, `tasks/${taskId}/`)) {
                    if (stage !== '0') continue;
                    trackedArchivePaths.add(shipArchivePath(rel));
                    if (shipIndexFlagged(tag) && shipPathStat(REPO_ROOT, rel)) flaggedArchiveSources.push(rel);
                }
            }

            // Teardown before the final write so the worktree can disappear cleanly.
            if (hasWorktree) splitWorktree.teardownWorktree(taskId);

            status.updated = new Date().toISOString().slice(0, 10);
            const humanReview = status.phases.human_review;
            if (humanReview) humanReview.status = 'done';
            // Write directly to the supervising checkout now that the worktree is gone.
            splitState.writeStatusToFile(path.join(REPO_ROOT, 'tasks', taskId, 'status.json'), status);

            const src = taskDirForRepoRoot(taskId);
            const dest = path.join(archiveDir, taskId);
            fs.renameSync(src, dest);
            info(`📦 ${taskId} → tasks/_archive/${taskId}`);

            // Queue local branch for deletion after worktree is gone.
            if (splitGit.branchExistsLocally(branchName)) localBranchesToDelete.push(branchName);
        }

        // Rewrite stale tasks/<id>/... refs → tasks/_archive/<id>/... in docs.
        rewriteArchivedTaskRefs(taskIds);

        // Commit the archive move + any status changes and push.
        const stagedPaths: string[] = taskIds.flatMap(id => [
            path.join(TASKS_DIR, id),                        // deleted source (if not cleaned up)
            path.join(TASKS_DIR, '_archive', id),            // new archive destination
            path.join(REPO_ROOT, 'docs', 'lessons-learned.md'),
            path.join(REPO_ROOT, 'docs', 'task-quality-log.md'),
            path.join(REPO_ROOT, 'docs', 'pipeline-invocations.md'),
        ]);
        stageShipArchives(stagedPaths, trackedArchivePaths, flaggedArchiveSources, differingArchivePaths);

        // Re-apply preserved telemetry dirt after the archive changes are staged
        // but before commit/push. That keeps sibling rows out of this task's
        // archive commit while restoring them before commit/push failure paths.
        restorePreservedSharedDocDirt();
    } catch (error) {
        restorePreservedSharedDocDirt();
        if (foldedDocs.length === 0) throw error;
        const message = error instanceof Error ? error.message : String(error);
        die(`--ship aborted: archive step failed after folding task telemetry: ${message}\n\n` +
            formatPostFoldFailureHint(foldedDocs, 'uncommitted', baseBranch));
    }

    let archiveCommit: ReturnType<typeof commitArchiveChanges>;
    try {
        archiveCommit = commitArchiveChanges(taskIds, baseBranch);
    } catch (error) {
        // commitArchiveChanges uses gitSafe until commit succeeds; only its push throws.
        if (foldedDocs.length === 0) throw error;
        const message = error instanceof Error ? error.message : String(error);
        return die(`--ship aborted: archive commit was created locally but the push failed: ${message}\n\n` +
            formatPostFoldFailureHint(foldedDocs, 'unpushed', baseBranch));
    }
    if (archiveCommit.stderr) {
        const hint = foldedDocs.length > 0
            ? `\n\n${formatPostFoldFailureHint(foldedDocs, 'uncommitted', baseBranch)}` : '';
        die(`--ship aborted: failed to commit archive changes: ${archiveCommit.stderr}${hint}`);
    }

    // Delete local task branches (safe to force — merge proof was established above).
    for (const branch of localBranchesToDelete) {
        const result = splitGit.gitSafe('branch', '-D', branch);
        if (result.ok) info(`Deleted local branch ${branch}.`);
        else warn(`Could not delete local branch ${branch}: ${result.stderr}`);
    }

    info(`Shipped ${taskIds.length} task${taskIds.length > 1 ? 's' : ''} to _archive/.`);
    const followupLines = formatShipFollowups(followupsByTask);
    if (followupLines.length > 0) {
        // Exit from the write callback: process.exit() right after console.log
        // drops queued output when stdout is a pipe with a slow reader.
        process.stdout.write(`\n${followupLines.join('\n')}\n`, () => process.exit(0));
        return;
    }
    process.exit(0);
}

// ── Reroute ────────────────────────────────────────────────────────────────

export function rerouteAmendmentHeading(status: StatusJson): { round: number; heading: string } {
    const round = (status.phases.implement?.reroute_count ?? 0) + 1;
    return { round, heading: round === 1 ? '## Amendment' : `## Amendment Round ${round}` };
}

function describeRerouteEntryPhase(status: StatusJson): string {
    const phase = getCurrentPhase(status);
    if (phase === 'implement') {
        const implementStatus = status.phases.implement?.status ?? 'missing';
        const codeReview = status.phases.code_review;
        const details = [`code_review ${codeReview?.status ?? 'missing'}`];
        const rounds = splitState.currentLoopReviewRounds(codeReview);
        const preflight = splitState.currentLoopCount(codeReview?.preflight_rejections_current_loop);
        if (rounds > 0) details.push(`${rounds} review round${rounds === 1 ? '' : 's'} this loop`);
        if (preflight > 0) details.push(`${preflight} pre-flight rejection${preflight === 1 ? '' : 's'} this loop`);
        return `implement ${implementStatus} (${details.join(', ')})`;
    }
    if (phase === 'code_review') {
        const codeReviewStatus = status.phases.code_review?.status ?? 'pending';
        const verdict = getVerdict(status, 'code_review');
        return verdict ? `code_review ${codeReviewStatus} (${verdict})` : `code_review ${codeReviewStatus}`;
    }
    return phase;
}

function rerouteAdmissions(entries: readonly { taskId: string; status: StatusJson }[]): Array<'qualifies' | 'sibling' | 'rejected'> {
    const individuallyAdmitted = entries.map(({ status }) => splitState.isRerouteAdmitted(status));
    return entries.map(({ status }, index) => {
        if (individuallyAdmitted[index]) return 'qualifies';
        const branch = status.branch;
        const pendingSibling = getCurrentPhase(status) === 'implement'
            && status.phases.implement?.status === 'pending'
            && status.phases.code_review?.status === 'pending'
            && typeof branch === 'string' && branch.trim() !== '';
        // One independently admitted anchor suffices for a sibling; the caller still requires every task to be admitted.
        const hasAnchor = pendingSibling && entries.some((entry, anchorIndex) =>
            anchorIndex !== index && individuallyAdmitted[anchorIndex] && entry.status.branch === branch);
        return hasAnchor ? 'sibling' : 'rejected';
    });
}

// Tasks implemented as a bundle share one branch and worktree, so rerouting part of the bundle fails the downstream handoff and Affected Files checks.
function unnamedBranchMates(entries: readonly { taskId: string; status: StatusJson }[]): Array<{ taskId: string; branch: string; with: string }> {
    const named = new Set(entries.map(entry => entry.taskId));
    const branchOwners = new Map<string, string>();
    for (const { taskId, status } of entries) {
        const branch = typeof status.branch === 'string' ? status.branch : '';
        if (branch.trim() !== '' && !branchOwners.has(branch)) branchOwners.set(branch, taskId);
    }
    if (branchOwners.size === 0) return [];
    const root = process.env.CANON_TASKS_DIR_OVERRIDE ?? TASKS_DIR;
    let candidates: string[];
    try {
        candidates = fs.readdirSync(root).sort();
    } catch {
        return [];
    }
    const mates: Array<{ taskId: string; branch: string; with: string }> = [];
    for (const taskId of candidates) {
        if (named.has(taskId) || taskId === '_archive' || taskId === '_templates') continue;
        let status: StatusJson;
        try {
            // An orphaned worktree still leaves the repo-root status; readStatus would die resolving the missing worktree.
            status = splitState.isOrphanedWorktreeState(taskId)
                ? splitState.readStatusFromPath(path.join(splitState.taskDirForRepoRoot(taskId), 'status.json'), taskId)
                : splitState.readStatus(taskId);
        } catch {
            continue;
        }
        const owner = typeof status.branch === 'string' ? branchOwners.get(status.branch) : undefined;
        if (owner && getCurrentPhase(status) !== 'complete') mates.push({ taskId, branch: status.branch as string, with: owner });
    }
    return mates;
}

export function rerouteFromHumanReview(taskIds: string[]): void {
    const entryStatuses = taskIds.map(taskId => ({ taskId, status: splitState.readStatus(taskId) }));
    const allCodeReviewBlocked = entryStatuses.every(({ status }) => {
        const codeReview = status.phases.code_review;
        return getCurrentPhase(status) === 'code_review' && codeReview?.status === 'blocked';
    });
    const someSpecGap = entryStatuses.some(({ status }) => getVerdict(status, 'code_review') === 'spec_gap');
    const isSpecGapReroute = allCodeReviewBlocked && someSpecGap;
    const admissions = rerouteAdmissions(entryStatuses);
    const allAdmitted = admissions.every(admission => admission !== 'rejected');
    if (!allAdmitted) {
        const summary = entryStatuses
            .map(({ taskId, status }) => {
                const currentPhase = getCurrentPhase(status);
                if (currentPhase === 'implement') return `'${taskId}': ${describeRerouteEntryPhase(status)}`;
                const verdict = getVerdict(status, 'code_review') || 'none';
                const codeReviewStatus = status.phases.code_review?.status ?? 'missing';
                return `'${taskId}': ${currentPhase} (code_review ${codeReviewStatus}, verdict ${verdict})`;
            })
            .join(', ');
        const bundleDetails = taskIds.length > 1
            ? `In a bundle, a sibling at implement pending with no current-loop activity is admitted alongside a task that qualifies when both record the same non-empty task branch. ` +
                `Qualifying: ${entryStatuses.filter((_, index) => admissions[index] === 'qualifies').map(entry => entry.taskId).join(', ') || 'none'}. ` +
                (admissions.includes('sibling')
                    ? `Admitted as sibling: ${entryStatuses.filter((_, index) => admissions[index] === 'sibling').map(entry => entry.taskId).join(', ')}. `
                    : '') +
                `Not qualifying: ${entryStatuses.filter((_, index) => admissions[index] === 'rejected').map(entry => entry.taskId).join(', ') || 'none'}. `
            : '';
        const singleEntry = entryStatuses.length === 1 ? entryStatuses[0] : undefined;
        const nextStep = singleEntry && getCurrentPhase(singleEntry.status) === 'implement'
            ? (singleEntry.status.phases.implement?.rerouted === true
                ? ` If this task is mid-reroute, revise the current amendment in spec.md and run plain \`canon run ${singleEntry.taskId}\`.`
                : ` Revise the spec or plan and run plain \`canon run ${singleEntry.taskId}\`.`)
                + ` If it was implemented in a bundle on a shared task branch, name every bundle task in one reroute instead.`
            : '';
        splitCli.die(
            `--reroute requires implementation to have begun on every named task: current phase code_review, qa, or human_review; ` +
            `or implement in progress or blocked, a blocked code review, ` +
            `or a code review already run in the current loop (a review round or a pre-flight rejection). ` +
            bundleDetails + `Current state: ${summary}${nextStep}`
        );
    }
    const branchMates = unnamedBranchMates(entryStatuses);
    if (branchMates.length > 0) {
        const allIds = [...taskIds, ...new Set(branchMates.map(mate => mate.taskId))];
        const shared = branchMates.map(mate => `'${mate.taskId}' shares branch '${mate.branch}' with '${mate.with}'`).join(', ');
        splitCli.die(`Reroute must name every task of a shared-branch bundle: ${shared}. Nothing was changed. Name every bundle task in one reroute: canon run ${allIds.join(' ')} --reroute`);
    }
    const amendmentFailures: Array<{
        taskId: string;
        specPath: string;
        requiredRound: number;
        expectedHeading: string;
        reason: string;
    }> = [];
    for (const taskId of taskIds) {
        const status = splitState.readStatus(taskId);
        const codeReviewVerdict = getVerdict(status, 'code_review');
        if (isSpecGapReroute && codeReviewVerdict !== 'spec_gap') {
            continue;
        }
        const { round: requiredRound, heading: expectedHeading } = rerouteAmendmentHeading(status);
        const result = splitValidation.verifyRerouteAmendment(taskId, requiredRound);
        if (!result.amended) {
            amendmentFailures.push({
                taskId,
                specPath: path.join(taskDirFor(taskId), 'spec.md'),
                requiredRound,
                expectedHeading,
                reason: result.reason,
            });
        }
    }
    if (amendmentFailures.length > 0) {
        if (!cliArgs.force) {
            die(
                `--reroute aborted: spec.md amendment required before reroute.\n` +
                amendmentFailures.map(failure =>
                    [
                        `  ${failure.taskId}: ${failure.specPath}`,
                        `    required round: ${failure.requiredRound}`,
                        `    expected heading: ${failure.expectedHeading}`,
                        `    reason: ${failure.reason}`,
                    ].join('\n')
                ).join('\n') +
                `\n  Bypass with --force if you have verified the lack of amendment is intentional.\n` +
                `  See docs/pipeline-orchestrator.md § Human Reroute for the contract.`
            );
        }
        for (const failure of amendmentFailures) {
            warn(
                `--force bypass: ${failure.taskId} spec.md missing required ${failure.expectedHeading} heading for round ${failure.requiredRound}; ` +
                `${roleName(taskIds, 'implementer')} will re-implement against the existing spec.`
            );
        }
    }
    // Checked before any state changes, so a scope table canon can't read never costs a review.
    const manifestFailures = splitValidation.lintSpecManifestForTasks(taskIds);
    if (manifestFailures.length > 0) {
        const detail = manifestFailures
            .map(({ taskId, issues }) => `[${taskId}] ${path.join(taskDirFor(taskId), 'spec.md')}\n${splitValidation.formatManifestLintIssues(issues)}`)
            .join('\n');
        if (!cliArgs.force) {
            die(
                `--reroute aborted: canon can't read the Affected Files scope in spec.md. Nothing was changed.\n${detail}\n` +
                `Fix each spec.md listed above, then rerun canon run ${taskIds.join(' ')} --reroute.`
            );
        }
        warn(`--force bypass: rerouting with Affected Files problems in spec.md:\n${detail}`);
    }
    const rerouteStatuses = taskIds.map(splitState.readStatus);
    const reroutableTier = splitPolicy.detectTier(rerouteStatuses);
    const isFullTierReroute = reroutableTier === 'full';
    const rerouteSource = isSpecGapReroute
        ? 'code_review spec_gap'
        : entryStatuses.length === 1
            ? describeRerouteEntryPhase(entryStatuses[0].status)
            : entryStatuses
                .map(({ taskId, status }) => `${taskId}: ${describeRerouteEntryPhase(status)}`)
                .join(', ');
    splitCli.info(isFullTierReroute
        ? `Rerouting: ${rerouteSource} → spec_review (resetting spec_review, plan, implement, code_review, qa)`
        : `Rerouting: ${rerouteSource} → implement (resetting implement, code_review, qa)`);
    const archivedReviewByTask = new Map<string, string | null>();
    for (const taskId of taskIds) {
        let archivedReview: string | null = null;
        const scaffoldIdentity = { taskId, title: readStatus(taskId).title ?? '' };
        try {
            archivedReview = archivePriorReview(taskDirFor(taskId), { skipUnfilledTemplate: true, scaffold: scaffoldIdentity });
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            const completedArchives = [...archivedReviewByTask.entries()]
                .filter((entry): entry is [string, string] => entry[1] !== null)
                .map(([completedTaskId, archiveName]) => `${completedTaskId} → ${archiveName}`)
                .join(', ') || 'none';
            die(
                `--reroute aborted: failed to archive tasks/${taskId}/review.md: ${message}\n` +
                `  No task's status.json was modified. Already-completed archives before the failure ` +
                `(nothing was lost — content is preserved on disk): ${completedArchives}.`
            );
        }
        archivedReviewByTask.set(taskId, archivedReview);
        if (archivedReview) {
            splitCli.info(
                `Archived tasks/${taskId}/review.md → ${archivedReview} ` +
                `(post-reroute review starts a fresh round 1).`
            );
        }
        // The code-review foreman is told to fill the existing template
        // structure; give it one whenever review.md is missing — not only
        // when this run archived it, so a retry after a failed re-scaffold
        // still restores the artifact. A failed re-scaffold is not fatal:
        // every review.md reader tolerates a missing file, the foreman just
        // has to reconstruct the verdict layout unaided.
        const rescaffold = rescaffoldReview(taskDirFor(taskId), scaffoldIdentity);
        if (rescaffold.outcome === 'written') {
            splitCli.info(`Re-scaffolded tasks/${taskId}/review.md from ${path.relative(process.cwd(), rescaffold.source)}.`);
        } else if (rescaffold.outcome === 'no-template') {
            warn(
                `tasks/${taskId}/review.md is missing and no template was found to re-scaffold it ` +
                `(looked for a review.md override under tasks/_templates/ and .canon/templates/review.md). ` +
                `The code-review foreman will have to write the file from scratch.`
            );
        } else if (rescaffold.outcome === 'error') {
            warn(
                `tasks/${taskId}/review.md is missing and could not be re-scaffolded: ${rescaffold.message}. ` +
                `The code-review foreman will have to write the file from scratch.`
            );
        }
    }
    let clearedFullSend = false;
    for (const taskId of taskIds) {
        const status = splitState.readStatus(taskId);
        status.updated = new Date().toISOString().slice(0, 10);
        // writeStatus() derives top-level .status from phases — the earliest
        // reset phase becomes the next pipeline phase (spec_review for full-tier
        // reroutes, implement for fast-tier reroutes).
        const implement = status.phases.implement;
        if (implement) {
            const currentCodeReviewVerdict = getVerdict(status, 'code_review');
            implement.status = 'pending';
            // implement.rerouted is set on reroute entry and intentionally not
            // cleared. Dispatch correctness relies on the invariant that, at
            // spec_review / plan / implement dispatch time, rerouted === true
            // iff a human reroute is in progress: task creation starts falsy;
            // the original spec_review loop routes to spec only before reroute
            // because reroute+changes_requested is intercepted first; code_review
            // loops prefer the revision prompt before the reroute prompt; and
            // this path sets the flag when a human reroute starts.
            implement.rerouted = true;
            // Accumulate (never reset). The reroute prompt reads this to inject a round
            // marker so session-resumed Codex can't confuse a new reroute with a duplicate
            // of a prior one — the static prompt text is otherwise identical each round.
            implement.reroute_count = (implement.reroute_count ?? 0) + 1;
            const rerouteState = implement as PhaseEntry & {
                reroute_exempt?: boolean;
                reroute_exempt_prior_verdict?: string;
            };
            if (isSpecGapReroute && currentCodeReviewVerdict !== 'spec_gap') {
                rerouteState.reroute_exempt = true;
                rerouteState.reroute_exempt_prior_verdict = currentCodeReviewVerdict;
            } else {
                delete rerouteState.reroute_exempt;
                delete rerouteState.reroute_exempt_prior_verdict;
            }
            clearPhaseOperatorAcceptance(implement);
        }
        const codeReview = status.phases.code_review;
        if (codeReview) {
            codeReview.status = 'pending';
            codeReview.verdict = '';
            // Reset the loop counter so the next review pass starts fresh.
            // Preserve iterations_total / changes_requested_total /
            // preflight_rejections_total / auto_block_count — those are
            // monotonic across reroutes. Writes both the new field and the
            // legacy `iterations` alias for back-compat readers. Caught
            // post-implementation: forgotten consumer from the
            // counter-schema-migration grep audit.
            codeReview.iterations_current_loop = 0;
            codeReview.iterations = 0;
            // Clear the per-loop pre-flight counter too — runCodeReviewPhase
            // auto-blocks on iterations_current_loop + preflight_rejections_current_loop;
            // forgetting this resets stale pre-flight counts from the prior
            // review cycle into the next reroute's loop and can trip the cap
            // before the new Claude session runs.
            codeReview.preflight_rejections_current_loop = 0;
            clearPhaseOperatorAcceptance(codeReview);
        }
        splitState.clearSessionPair(status, 'reviewer');
        const qa = status.phases.qa;
        if (qa) qa.status = 'pending';
        const humanReview = status.phases.human_review;
        if (humanReview) humanReview.status = 'pending';
        if (isFullTierReroute) {
            const specReview = status.phases.spec_review;
            if (specReview) {
                specReview.status = 'pending';
                specReview.verdict = '';
                // Reset the current-loop counter for the new amendment-review
                // loop. Preserve monotonic history fields.
                specReview.iterations_current_loop = 0;
                specReview.iterations = 0;
                clearPhaseOperatorAcceptance(specReview);
            }
            const plan = status.phases.plan;
            if (plan) plan.status = 'pending';
            splitState.clearSessionPair(status, 'spec_reviewer');
        }
        if (status.full_send === true) {
            status.full_send = false;
            clearedFullSend = true;
        }
        splitState.writeStatus(taskId, status);
    }
    if (isFullTierReroute) {
        splitCli.info('Status reset. This run resumes the rerouted pipeline from spec_review → plan → implement.');
    } else {
        splitCli.info('Status reset. This run resumes the rerouted pipeline from the implement phase with amended-spec context.');
        splitCli.info(`Note: ${roleName(taskIds, 'implementer')} will re-read spec.md carefully (looking for new Amendment sections) and update the implementation.`);
    }
    splitCli.info('');
    if (clearedFullSend) {
        splitCli.info('⚠ full_send cleared. Reroutes indicate the prior result needed correction; re-engage at human_review to verify the fix before another PR opens. Re-enable with \'canon run --full-send <id>\' if you\'re confident.');
    }
    // This same invocation drives the rerouted pipeline — bare --reroute auto-detaches
    // when non-interactive (the phase loop continues in the detached child). Do NOT
    // launch a second `canon run` on this task while it is active: two orchestrators on
    // one worktree corrupt each other's git state. The amendment (if any) was already
    // validated above; it lives in tasks/<id>/spec.md (the worktree copy for
    // worktree-backed tasks) — review.md alone is not the contract.
    splitCli.info('This run resumes the pipeline now — auto-detached when non-interactive (monitor with `canon watch <id>`).');
    splitCli.info('Do not start a second `canon run` on this task while it is active. To advance one phase at a time,');
    const stepPhase = isFullTierReroute ? 'spec_review' : 'implement';
    splitCli.info(`combine the flags in this one command: \`canon run <id> --reroute --step --expect ${stepPhase}\`.`);
}

function clearPhaseOperatorAcceptance(entry: PhaseEntry | undefined): void {
    if (!entry) return;
    // When a phase reopens, a prior operator accept is stale. For implement,
    // the accepted SHA belongs to a discarded iteration; for review phases,
    // a stale sanction must not mask the next agent verdict.
    delete entry.operator_accepted;
    delete entry.operator_accepted_sha;
    delete entry.operator_accepted_at;
}

function routeBackTo(taskIds: string[], targetPhase: Phase): void {
    const targetIdx = PHASE_ORDER.indexOf(targetPhase);
    for (const taskId of taskIds) {
        const status = splitState.readStatus(taskId);
        if (targetIdx <= PHASE_ORDER.indexOf('implement')) {
            clearPhaseOperatorAcceptance(status.phases.implement);
        }
        // Reset the target phase AND every downstream phase back to pending.
        //
        // Why downstream too: deriveTopLevelStatus() walks PHASE_ORDER and
        // returns the first phase whose status !== 'done'. If we only reset
        // the target, a downstream phase still stamped 'done' from a previous
        // cycle (e.g. code_review with a stale 'changes_requested' verdict,
        // or qa from an earlier attempt) would be skipped entirely on the
        // next dispatch: once the target re-runs and flips back to 'done',
        // the loop skips straight past the un-reset downstream phase to the
        // first still-pending one. That's how changes_requested on code_review
        // used to silently skip the re-review after Codex iterated — the fix
        // came in after the bug bit a real task.
        for (let i = targetIdx; i < PHASE_ORDER.length; i += 1) {
            const phaseEntry = status.phases[PHASE_ORDER[i]];
            if (phaseEntry) {
                phaseEntry.status = 'pending';
                // Clear any stale verdict so the next review round starts clean.
                if (Object.hasOwn(phaseEntry, 'verdict')) {
                    phaseEntry.verdict = '';
                }
                clearPhaseOperatorAcceptance(phaseEntry);
            }
        }
        // writeStatus() derives top-level .status from phases. With target
        // and all downstream flipped to 'pending', derivation correctly lands
        // on the target phase.
        splitState.writeStatus(taskId, status);
    }
}

// ── runPhase ───────────────────────────────────────────────────────────────

async function runPhase(phase: CurrentPhase, state: PipelineState): Promise<PhaseRunResult | undefined> {
    const { tasks } = state;
    const taskIds = tasks.map(t => t.taskId);
    const assignment = splitPolicy.rolesOf(state);
    const slot = splitPolicy.phaseSessionSlot(phase as Phase);
    const session = slot ? splitState.usableSessionId(taskIds, slot, assignment) : null;

    if ((phase as Phase) === 'spec') {
        return runSpecPhase(state, cliArgs.interactive, session);
    }
    if ((phase as Phase) === 'spec_review') {
        return runSpecReviewPhase(state, cliArgs.interactive, session);
    }
    if ((phase as Phase) === 'plan') {
        return runPlanPhase(state, cliArgs.interactive, cliArgs.force);
    }
    if ((phase as Phase) === 'implement') {
        return runImplementPhase(state, cliArgs.interactive, session, cliArgs.force);
    }
    if ((phase as Phase) === 'code_review') {
        return runCodeReviewPhase(state, cliArgs.interactive, session);
    }
    if ((phase as Phase) === 'qa') {
        const activeCwd = splitWorktree.getActiveCwd(taskIds);
        const qaTemplatePath = state.isBundle
            ? null
            : (findPullRequestTemplate(activeCwd) ?? findPullRequestTemplate(REPO_ROOT));
        const resolvedPrTemplate = qaTemplatePath ? fs.readFileSync(qaTemplatePath, 'utf8') : null;
        return runQaPhase(state, cliArgs.interactive, resolvedPrTemplate);
    }
    if (phase === 'human_review') {
        const taskIds = tasks.map(t => t.taskId);
        if (shouldRunFullSendTail(taskIds)) {
            const branches = new Set(taskIds.map(id => resolveTaskBranchName(id)));
            if (branches.size !== 1) {
                die(
                    `Full-send tail aborted: bundle spans multiple branches (${[...branches].join(', ')}). Today's --pr flow operates on one branch per invocation; multi-branch full-send is out of scope. Run each branch's tasks as a separate invocation.`
                );
            }

            const branch = [...branches][0];
            const cwd = splitWorktree.getActiveCwd(taskIds);
            const tasksRootForGate = process.env.CANON_TASKS_DIR_OVERRIDE ?? path.join(cwd, 'tasks');

            // Bundle atomicity: write human_review.status = done only after the
            // PR-creation helper returns successfully for every task.
            for (const taskId of taskIds) {
                const gateResult = splitValidation.checkPhaseGate(taskId, 'human_review', undefined, tasksRootForGate);
                if (!gateResult.ok) {
                    die(gateResult.reason);
                }
            }

            commitHumanReviewFiles(taskIds, cwd, true);

            for (const taskId of taskIds) {
                const status = splitState.readStatus(taskId);
                if (status.phases.human_review) {
                    status.phases.human_review.status = 'done';
                }
                splitState.writeStatus(taskId, status);
            }

            const completeState = inspectCompleteState(branch, taskIds);
            let prUrl = '(PR URL unavailable — check GitHub)';
            if (completeState.kind === 'open_pr') {
                prUrl = completeState.prUrl;
            } else {
                warn(`Full-send: PR URL unavailable for branch ${branch}; expected open PR after --pr step`);
            }

            console.log('');
            console.log('════════════════════════════════════════════════════════');
            console.log('  ✅ FULL-SEND COMPLETE — draft PR open.');
            console.log('');
            console.log(`  PR: ${prUrl}`);
            console.log('');
            console.log(`  Merge at your discretion via \`canon run ${taskIds.join(' ')} --ship\`,`);
            console.log('  or via GitHub once the PR is marked ready.');
            console.log('════════════════════════════════════════════════════════');
            console.log('');
            process.exit(0);
        }

        if (cliArgs.push || cliArgs.pr) {
            const cwd = splitWorktree.getActiveCwd(taskIds);
            commitHumanReviewFiles(taskIds, cwd, cliArgs.pr);
            process.exit(0);
        }

        console.log('');
        console.log('════════════════════════════════════════════════════════');
        console.log('  HUMAN REVIEW — no push requested.');
        console.log('');
        console.log('  Done files:');
        for (const taskId of taskIds) {
            console.log(`  tasks/${taskId}/done.md`);
        }
        console.log('');
        console.log('  Re-run with --push to commit task artifacts and push, or --pr to also create a draft PR.');
        console.log('════════════════════════════════════════════════════════');
        console.log('');
        process.exit(0);
    }
    if (phase === 'complete') {
        const taskIds = tasks.map(t => t.taskId);
        if (cliArgs.push || cliArgs.pr) {
            const cwd = splitWorktree.getActiveCwd(taskIds);
            commitHumanReviewFiles(taskIds, cwd, cliArgs.pr);
            process.exit(0);
        }

        printCompleteStateBanner(taskIds);
        process.exit(0);
    }

    die(`Unknown phase: ${String(phase)}`);
}

// ── Evidence-based phase advance + one-shot retry ─────────────────────────
// Background (2026-04-19): Codex "ran" the phase-advance helper for <task-id>
// implement done in its final summary — but never actually invoked the tool
// call. Every other action (code edits, validation) was real; only the
// silent-side-effect bookkeeping command was hallucinated. Pipeline bailed
// because phases.implement.status was still in_progress.
//
// Two-layer recovery, in order:
//
//   1. Evidence-based auto-advance. If the phase artifact (handoff.md,
//      review.md, etc.) shows the work actually completed, the pipeline
//      advances phases.X.status itself. Bookkeeping is pipeline-owned, not
//      agent-owned — the agent can't skip what isn't its job.
//
//   2. One-shot retry. If the artifact itself is missing/template (i.e.
//      the agent genuinely didn't finish), resume the session with a terse
//      corrective prompt and re-check. Single turn, cheap.
//
// If both fail, bail to human review as before.

interface EvidenceResult {
    advanced: boolean;
    verdict?: Verdict;
    note: string;
}

// `extractCheckedVerdict` was moved to src/orchestrator/validation.ts so the
// phase gate (1a-2) can call it without creating a circular import from
// main.ts. Re-exported here for back-compat with `tests/run-task-extract-verdict.test.ts`.
export const extractCheckedVerdict = splitValidation.extractCheckedVerdict;

function readArtifact(taskId: string, name: string): string | null {
    const p = path.join(taskDirFor(taskId), name);
    try { return fs.readFileSync(p, 'utf8'); } catch { return null; }
}

export function tryEvidenceAdvance(taskId: string, phase: Phase): EvidenceResult {
    switch (phase) {
        case 'implement': {
            const evidence = checkImplementEvidence(taskId);
            if (!evidence.advanced) return evidence;
            taskPhase(taskId, 'implement', 'done');
            return evidence;
        }
        case 'code_review': {
            const content = readArtifact(taskId, 'review.md');
            if (splitValidation.isTemplateUnfilled(content)) return { advanced: false, note: 'review.md is missing or still the template' };
            const verdict = extractCheckedVerdict(content!);
            if (!verdict) return { advanced: false, note: 'no verdict box checked in review.md' };
            taskPhase(taskId, 'code_review', 'done', verdict);
            return { advanced: true, verdict, note: `verdict=${verdict}` };
        }
        case 'spec_review': {
            const content = readArtifact(taskId, 'spec-review.md');
            if (splitValidation.isTemplateUnfilled(content)) return { advanced: false, note: 'spec-review.md is missing or still the template' };
            // Guard the status read: recoverPhaseForTask does not catch throws, so a
            // missing/partial status.json must fail closed (advanced:false → retry),
            // not abort the recovery flow.
            let sSR: ReturnType<typeof splitState.readStatus>;
            try { sSR = splitState.readStatus(taskId); }
            catch { return { advanced: false, note: 'spec_review: status.json unreadable — cannot evaluate reroute evidence' }; }
            // On a reroute the verdict must come from the current round's `## Amendment
            // Review` section, not the stale whole-file approval (checkRerouteEvidence
            // is the shared invariant, also enforced in checkPhaseGate).
            const ev = splitValidation.checkRerouteEvidence('spec_review', content!, sSR);
            if (ev.reroute) {
                if (!ev.ok) return { advanced: false, note: `reroute spec_review: ${ev.reason}` };
                taskPhase(taskId, 'spec_review', 'done', ev.verdict);
                return { advanced: true, verdict: ev.verdict, note: `verdict=${ev.verdict} (reroute amendment review)` };
            }
            const verdict = extractCheckedVerdict(content!);
            if (!verdict) return { advanced: false, note: 'no verdict box checked in spec-review.md' };
            taskPhase(taskId, 'spec_review', 'done', verdict);
            return { advanced: true, verdict, note: `verdict=${verdict}` };
        }
        case 'plan': {
            const content = readArtifact(taskId, 'plan.md');
            // Guard the status read (recoverPhaseForTask does not catch throws).
            let sPlan: ReturnType<typeof splitState.readStatus>;
            try { sPlan = splitState.readStatus(taskId); }
            catch { return { advanced: false, note: 'plan: status.json unreadable — cannot evaluate reroute evidence' }; }
            if (splitValidation.isPlanTemplateUnfilled(content, taskId, sPlan.title)) {
                return { advanced: false, note: 'plan.md is missing or still the template' };
            }
            // On a reroute, require the current round's `## Reroute Plan` delta so
            // implement-reroute doesn't fall back to the stale plan as if fast-tier
            // (checkRerouteEvidence is the shared invariant, also in checkPhaseGate).
            const ev = splitValidation.checkRerouteEvidence('plan', content!, sPlan);
            if (ev.reroute && !ev.ok) return { advanced: false, note: `reroute plan: ${ev.reason}` };
            taskPhase(taskId, 'plan', 'done');
            return { advanced: true, note: 'plan.md is populated' };
        }
        case 'spec': {
            const content = readArtifact(taskId, 'spec.md');
            if (splitValidation.isTemplateUnfilled(content)) return { advanced: false, note: 'spec.md is missing or still the template' };
            if (!process.env.CANON_SKIP_PHASE_GATE) {
                const issues = splitValidation.lintSpecManifest(content!);
                if (issues.length > 0) return { advanced: false, note: splitValidation.formatManifestLintIssues(issues) };
            }
            taskPhase(taskId, 'spec', 'done');
            return { advanced: true, note: 'spec.md is populated' };
        }
        case 'qa': {
            // Upstream salvage (runPhase case 'qa') already handles the Haiku
            // stdout-streaming case. If we're still at qa != done here, the
            // done.md on disk is what we have to work with.
            const donePath = path.join(splitState.taskDirFor(taskId), 'done.md');
            if (splitValidation.isDoneMdTemplate(donePath)) return { advanced: false, note: 'done.md is still the template' };
            if (!process.env.CANON_SKIP_PHASE_GATE) {
                let content: string;
                try { content = fs.readFileSync(donePath, 'utf8'); }
                catch { return { advanced: false, note: 'done.md unreadable' }; }
                const problem = splitValidation.followupsProblem(content);
                if (problem) return { advanced: false, note: problem };
            }
            taskPhase(taskId, 'qa', 'done');
            return { advanced: true, note: 'done.md is populated' };
        }
        default:
            return { advanced: false, note: `phase '${phase}' has no evidence rule` };
    }
}

const RETRY_ORCHESTRATOR_COMMITS = 'Your previous turn ended without completing the phase. Finish the work now (write the artifact if missing; the orchestrator owns commits), then run:';
export function shouldParkCrashedReview(phase: Phase, exitStatus: number): boolean {
    return (phase === 'spec_review' || phase === 'code_review') && exitStatus !== 0;
}

function checksAuthorOrQaEvidence(phase: Phase): phase is 'spec' | 'plan' | 'qa' {
    return phase === 'spec' || phase === 'plan' || phase === 'qa';
}

function failedArtifactPhase(phase: 'spec' | 'plan' | 'qa', failure: AgentExit): AgentSessionError {
    const diagnostic = failure.message ? ` ${endSentence(failure.message)}` : '';
    return new AgentSessionError({
        agent: failure.backend, kind: 'exit_code', exitCode: failure.status, failureMessage: failure.message,
        reason: `${BACKEND_DISPLAY_NAMES[failure.backend]} exited with status ${failure.status} before completing ${phase}.${diagnostic}`,
    });
}

// Resume the last agent session for this phase and prompt them to complete.
// Single turn, terse — the agent has full conversational context already.
export async function retryAgentForPhase(taskId: string, phase: Phase, evidenceNote: string): Promise<RetryOutcome['outcome']> {
    return (await runRetryForPhase(taskId, phase, evidenceNote, [taskId])).outcome;
}

type PhaseRecoveryContext = Pick<NonNullable<PhaseRunResult>, 'specReviewEntry' | 'implementAttempt'>;
type AgentFailure = { backend: splitPolicy.AgentBackendId; message: string };
type AgentExit = { backend: splitPolicy.AgentBackendId; status: number; message: string | null };
type RetryOutcome =
    | { outcome: 'done' | 'drift' | 'no_session'; failure?: AgentFailure }
    | { outcome: 'crashed'; crash: AgentExit };

async function runRetryForPhase(
    taskId: string,
    phase: Phase,
    evidenceNote: string,
    taskIds: string[],
    context?: PhaseRecoveryContext,
): Promise<RetryOutcome> {
    const status = splitState.readStatus(taskId);
    const role = splitPolicy.phasePrimaryRole(phase);
    if (!role || phase === 'human_review') return { outcome: 'no_session' };
    const backend = agentBackendFor(role, rolesForTasks([taskId]));
    const agent = backend.id;
    const slot = splitPolicy.phaseSessionSlot(phase);
    const sessionId = slot ? splitState.usableSessionId([taskId], slot, rolesForTasks([taskId])) : null;
    if (!sessionId) {
        warn(`Cannot retry ${phase} for ${taskId}: no ${agent} session ID stored.`);
        return { outcome: 'no_session' };
    }

    const verdictHint = (phase === 'spec_review' || phase === 'code_review') ? ' <verdict>' : '';
    const prompt = [
        `PIPELINE GUARDRAIL: phases.${phase}.status for task ${taskId} is still '${getPhaseStatus(status, phase)}'.`,
        `Evidence check: ${evidenceNote}.`,
        '',
        RETRY_ORCHESTRATOR_COMMITS,
        `  canon task phase ${taskId} ${phase} done${verdictHint}`,
        '',
        'Reply with tool calls only. No summary, no explanation.',
    ].join('\n');

    warn(`Retrying ${agent} session ${sessionId.slice(0, 8)}... for ${taskId} ${phase}.`);
    // Retries must use the same cwd as the original phase. implement and
    // code_review always use the active worktree when worktree mode is enabled.
    // spec_review also uses the worktree during human reroutes, because the
    // amended spec lives there and the reroute clears the old REPO_ROOT-bound
    // Codex spec_review session before creating a fresh one. spec, plan, and qa
    // keep REPO_ROOT retry semantics.
    const isWorktreePhase = phase === 'implement' || phase === 'code_review' ||
        (phase === 'spec_review' && status.phases.implement?.rerouted === true);
    const retryCwd = isWorktreePhase ? splitWorktree.getActiveCwd([taskId]) : REPO_ROOT;
    const retryTasks: TaskContext[] = [{
        taskId, title: status.title ?? taskId, specReviewVerdict: '',
        iterations: 0, iterations_current_loop: 0, iterations_total: 0, rerouteCount: 0, status,
    }];
    let result: AgentRunResult;
    try {
        result = await backend.run({
            role, phase, tasks: retryTasks, prompt, interactive: false, resumeId: sessionId, cwd: retryCwd,
            ...(phase === 'code_review' ? { freshOnResumeMiss: false } : {}),
        });
    } catch (error) {
        const initial = lastAgentExit;
        if (!isAgentSessionError(error) || error.failureMessage || !initial?.message) throw error;
        throw new AgentSessionError({
            agent: error.agent,
            kind: error.kind,
            exitCode: error.exitCode,
            signal: error.signal,
            sessionId: error.sessionId,
            implementAttempt: error.implementAttempt,
            reason: `${error.reason}; ${BACKEND_DISPLAY_NAMES[initial.backend]} reported: ${initial.message}`,
        });
    }

    if (result.resumeMissed) {
        return { outcome: 'no_session', failure: { backend: result.backend, message: codeReviewResumeMissMessage(taskIds, sessionId) } };
    }

    const retryStatus = splitState.readStatus(taskId);
    const taskDone = getPhaseStatus(retryStatus, phase) === 'done';
    if (phase === 'code_review') {
        stopIfReviewerBlocked(taskIds, taskIds.map(id => id === taskId ? retryStatus : splitState.readStatus(id)));
    }
    if (result.usageLimit && result.failureMessage) {
        const complete = phase === 'implement' ? implementPhaseComplete(taskIds)
            : phase === 'spec_review' ? specReviewPhaseComplete(taskIds)
            : taskIds.every(id => getPhaseStatus(splitState.readStatus(id), phase) === 'done');
        if (!complete) {
            if (phase === 'spec_review' && context?.specReviewEntry) restoreSpecReviewCounters(context.specReviewEntry);
            throw usageLimitError(phase, result.failureMessage, result.sessionId ?? sessionId, context?.implementAttempt);
        }
    }

    const allDone = taskIds.every(id => getPhaseStatus(id === taskId ? retryStatus : splitState.readStatus(id), phase) === 'done');
    if (result.exitCode && !allDone) {
        const failure = { backend: result.backend, status: result.exitCode, message: result.failureMessage ?? null };
        if (phase === 'code_review') return { outcome: 'crashed', crash: failure };
        if (checksAuthorOrQaEvidence(phase)) throw failedArtifactPhase(phase, failure);
    }
    return {
        outcome: taskDone ? 'done' : 'drift',
        failure: result.failureMessage ? { backend: result.backend, message: result.failureMessage } : undefined,
    };
}

// Wraps evidence-advance + retry + post-retry-evidence in a single recovery
// attempt for one task.
async function recoverPhaseForTask(
    taskId: string,
    phase: Phase,
    initialStatus: PhaseStatus,
    taskIds: string[],
    context?: PhaseRecoveryContext,
): Promise<{ recovered: boolean; failure?: AgentFailure }> {
    const evidence = tryEvidenceAdvance(taskId, phase);
    if (evidence.advanced) {
        warn(`Auto-advanced '${phase}' for '${taskId}' (was ${initialStatus}; ${evidence.note}). Agent skipped canon task bookkeeping.`);
        return { recovered: true };
    }

    warn(`Evidence insufficient for '${taskId}' ${phase}: ${evidence.note}. Attempting one-shot retry.`);
    const retry = await runRetryForPhase(taskId, phase, evidence.note, taskIds, context);
    if (retry.outcome === 'crashed') parkCrashedReview('code_review', taskIds, taskId, retry.crash);
    const { outcome, failure } = retry;
    if (outcome === 'no_session') return { recovered: false, failure };
    if (outcome === 'done') {
        if (phase === 'implement') {
            const postRetryEvidence = checkImplementEvidence(taskId);
            if (!postRetryEvidence.advanced) {
                taskPhase(taskId, 'implement', 'in_progress');
                warn(`Retry completed but handoff evidence is still missing/invalid: ${postRetryEvidence.note}`);
                return { recovered: false, failure };
            }
        }
        warn(`Retry succeeded — '${taskId}' ${phase} is now done.`);
        return { recovered: true };
    }

    // Retry ran but status still isn't done. Check evidence once more — maybe
    // the agent produced the artifact on retry but skipped canon task again.
    const postEvidence = tryEvidenceAdvance(taskId, phase);
    if (postEvidence.advanced) {
        warn(`Retry produced artifact — auto-advanced (${postEvidence.note}).`);
        return { recovered: true };
    }
    warn(`Retry did not recover '${taskId}' ${phase} (${postEvidence.note}).`);
    return { recovered: false, failure };
}

// ── checkAndRoute ──────────────────────────────────────────────────────────

function phaseIterationCount(taskIds: string[], phase: Phase): number {
    return taskIds.reduce((max, id) => {
        const entry = splitState.readStatus(id).phases[phase];
        return Math.max(max, entry?.iterations_current_loop ?? entry?.iterations ?? 0);
    }, 0);
}

const PARK_CAUSES: Record<splitPolicy.AgentBackendId, string> = {
    claude: 'auth, budget — raise `CLAUDE_BUDGET`, network',
    codex: 'auth, credits/quota, network',
    agy: 'agy sign-in — run one interactive `agy` session, model availability — check `agy models`, network',
};
const RETAINABLE_SESSION: Record<splitPolicy.AgentBackendId, boolean> = { claude: true, codex: false, agy: false };

function delicateFullSendForceNote(taskIds: string[]): string {
    const delicateFullSend = taskIds.some(id => {
        const status = splitState.readStatus(id);
        return status.delicate === true && status.full_send === true;
    });
    if (!delicateFullSend) return '';
    return ' A delicate task in this run has full-send on, so startup requires --force. ' +
        'Canon still checks every Affected Files manifest, but --force lets implement continue past manifest problems ' +
        'and skips the change gate for each task with a manifest problem. Fix any Affected Files problem first, or turn full-send off.';
}

function usageLimitRecovery(taskIds: string[]): string {
    return `Once the limit clears (it resets, or you add credits or raise the cap or quota), re-run \`canon run ${taskIds.join(' ')}\`.` +
        delicateFullSendForceNote(taskIds);
}

function codeReviewResumeMissMessage(taskIds: string[], sessionId: string): string {
    const phases = taskIds.map(id => getCurrentPhase(splitState.readStatus(id)));
    const command = `\`canon run ${taskIds.join(' ')}\``;
    const cause = `the stored reviewer session ${sessionId.slice(0, 8)}... could not be resumed (no conversation found for that session ID). ` +
        'The bookkeeping prompt requires the original review session. ';
    const recovery = new Set(phases).size === 1
        ? `Re-running ${command} runs a fresh review round with all lenses.`
        : `The run's tasks are now at different phases (${taskIds.map((id, i) => `${id}: ${phases[i]}`).join(', ')}), ` +
            `so re-running ${command} stops at startup's same-phase check until they are brought back to one phase by hand.`;
    return cause + recovery + delicateFullSendForceNote(taskIds);
}

function parkAgentSessionFailure(phase: Phase, taskIds: string[], error: AgentSessionError): never {
    const usageLimit = error.kind === 'usage_limit';
    const attempt = usageLimit && phase === 'implement' ? error.implementAttempt : undefined;
    let implementResume: ImplementResume | undefined;
    if (attempt && error.sessionId) {
        const { cwd, startHead: start } = attempt;
        const stop = splitGit.resolveCommit('HEAD', cwd);
        const commitRanges = [...attempt.interruptedRanges];
        if (stop && stop !== start && splitGit.isAncestorCommit(start, stop, cwd)) {
            commitRanges.push({ start, stop });
        }
        implementResume = { commit_ranges: commitRanges, session_id: error.sessionId };
    }
    const recovery = usageLimit ? usageLimitRecovery(taskIds)
        : (error.recovery ?? `Fix the cause (${PARK_CAUSES[error.agent]}), then re-run \`canon run ${taskIds.join(' ')}\`.`) +
            delicateFullSendForceNote(taskIds);
    if (phase === 'implement' || phase === 'spec_review') {
        const retainClaudeSession = RETAINABLE_SESSION[error.agent] && error.sessionId !== null;
        if (usageLimit || retainClaudeSession) {
            const slot = splitPolicy.phaseSessionSlot(phase);
            if (slot && error.sessionId) {
                splitState.storeSessionId(taskIds, slot, error.sessionId, error.agent);
            } else if (usageLimit && phase === 'implement') {
                for (const id of taskIds) {
                    const status = splitState.readStatus(id);
                    splitState.clearSessionPair(status, 'implementer');
                    splitState.writeStatus(id, status);
                }
            }
            splitState.recordPhaseAgent(taskIds, phase, error.agent);
        }
    }
    if (phase === 'spec' && !usageLimit && error.agent !== 'claude') {
        for (const id of taskIds) {
            const status = splitState.readStatus(id);
            splitState.clearSessionPair(status, 'author');
            splitState.writeStatus(id, status);
        }
    }
    // Reopen even completed members so the whole bundle re-enters this phase.
    // This is safe only while no agent session runs after routing writes.
    const reason = `${endSentence(error.reason)} ${recovery}`;
    splitState.autoBlockPhase(taskIds, phase, phaseIterationCount(taskIds, phase), reason, error.reason, { usageLimit, implementResume });
    const title = usageLimit ? 'CODEX USAGE LIMIT' : 'AGENT SESSION FAILED';
    console.log('');
    console.log('════════════════════════════════════════════════════════');
    console.log(`  ✋  ${title} — ${phase} parked as blocked.`);
    console.log(`  Agent:  ${error.agent}`);
    console.log(`  Reason: ${error.reason}`);
    console.log(`  ${recovery}`);
    console.log('════════════════════════════════════════════════════════');
    console.log('');
    splitCli.setExitReason(usageLimit ? reason : error.reason);
    process.exit(2);
}

// Covers phase sessions and checkAndRoute's recovery sessions; other bugs propagate.
export async function withAgentSessionPark<T>(phase: CurrentPhase, taskIds: string[], run: () => Promise<T>): Promise<T> {
    try {
        return await run();
    } catch (error) {
        if (!isAgentSessionError(error) || phase === 'complete') throw error;
        parkAgentSessionFailure(phase, taskIds, error);
    }
}

function codeReviewResetCommands(taskIds: string[]): string {
    const recovery = taskIds.map(id => `canon task reset-code-review ${id}`).join('; ');
    return recovery;
}

function stopIfReviewerBlocked(taskIds: string[], statuses: readonly StatusJson[]): void {
    const blockedIds = taskIds.filter((_, index) => getPhaseStatus(statuses[index], 'code_review') === 'blocked');
    if (blockedIds.length === 0) return;

    const maxIter = statuses.reduce((max, status) => Math.max(max, getIterations(status)), 0);
    const recovery = codeReviewResetCommands(taskIds);
    const reason =
        `Code review stopped without a verdict for task(s): ${blockedIds.join(', ')}. ` +
        `The reviewer set code_review blocked; see ${taskIds.map(id => `tasks/${id}/review.md`).join(', ')}. ` +
        `No evidence recovery or retry was attempted. Recovery for the full blocked bundle [${taskIds.join(' ')}]: ` +
        `${recovery}; then canon run ${taskIds.join(' ')}.`;
    console.log('');
    console.log('════════════════════════════════════════════════════════');
    console.log('  ✋  CODE REVIEW STOPPED — the reviewer could not reach a verdict.');
    console.log('  Read the stopped review:');
    for (const id of taskIds) console.log(`    tasks/${id}/review.md`);
    console.log('  Reset every task in the bundle, then run again:');
    for (const id of taskIds) console.log(`    canon task reset-code-review ${id}`);
    console.log(`    canon run ${taskIds.join(' ')}`);
    console.log('  Re-running without the reset starts a fresh review pass without archiving the stopped review.md.');
    console.log('════════════════════════════════════════════════════════');
    console.log('');
    splitState.autoBlockPhase(taskIds, 'code_review', maxIter, reason);
    process.exit(2);
}

function taskFileLabel(taskId: string, name: string): string {
    const file = path.join(splitState.taskDirFor(taskId), name);
    const relative = path.relative(REPO_ROOT, file);
    return relative.startsWith('..' + path.sep) || path.isAbsolute(relative) ? file : relative;
}

function planStopRecovery(taskIds: string[], isReroute: boolean, incompleteIds: string[]): string[] {
    const replanCommand = `\`canon run ${taskIds.join(' ')}\``;
    const options = [isReroute
        ? `Fix the spec and replan by editing the current round's amendment and running ${replanCommand}. This plans the same round again.`
        : `Fix the spec and replan by editing the spec and running ${replanCommand}. This plans again without another spec review.`];
    if (!isReroute) {
        const resets = taskIds.map(id => `\`canon task reset-spec-review ${id}\``).join(', ');
        options.push(`For a change to behavior or scope, review the fix first. Edit the spec, run ${resets}, then run ${replanCommand}.`);
    }
    if (incompleteIds.length === 0) {
        const accepts = taskIds.map(id => `\`canon task phase ${id} plan done\``).join(', ');
        options.push(`To continue as planned, record the human's decision as a \`Human\` row in the spec's Judgment Calls, run ${accepts}, then run ${replanCommand}.`);
    } else {
        options.push(`The plan is missing or incomplete for ${incompleteIds.join(', ')}. The run must plan again first.`);
    }
    return options;
}

function stopIfPlanFoundSpecProblems(taskIds: string[], statuses: readonly StatusJson[]): void {
    const affected = taskIds.filter((id, index) => {
        const status = statuses[index];
        const planStatus = getPhaseStatus(status, 'plan');
        if (planStatus === 'blocked') return true;
        if (lastAgentExit && planStatus !== 'done') return false;
        const content = readArtifact(id, 'plan.md');
        return content !== null && splitValidation.planHasSpecProblems(content, status);
    });
    if (affected.length === 0) return;

    const isReroute = statuses.some(status => status.phases.implement?.rerouted === true);
    const incomplete = taskIds.filter((id, index) => {
        const status = statuses[index];
        const planStatus = getPhaseStatus(status, 'plan');
        // After a failed session, a populated file can still be a partial draft.
        if (lastAgentExit && planStatus !== 'done' && planStatus !== 'blocked') return true;
        if (!splitValidation.checkPhaseGate(id, 'plan').ok) return true;
        // The standalone gate preserves combined XS planning, but this XS task
        // ran through a separate plan session as part of a full-tier bundle.
        return splitPolicy.isPlanCombined(status) &&
            splitValidation.isPlanTemplateUnfilled(readArtifact(id, 'plan.md'), id, status.title);
    });
    const files = affected.map(id => `${taskFileLabel(id, 'plan.md')} and ${taskFileLabel(id, 'spec.md')}`).join(', ');
    const cause = `Planning found a problem in the spec for task(s): ${affected.join(', ')}. Read ${files}.`;
    const lines = [cause, ...planStopRecovery(taskIds, isReroute, incomplete)];
    const forceNote = delicateFullSendForceNote(taskIds).trim();
    if (forceNote) lines.push(forceNote);

    const reason = lines.join(' ');
    splitState.autoBlockPhase(taskIds, 'plan', phaseIterationCount(taskIds, 'plan'), reason, cause);
    console.log(['', '════════════════════════════════════════════════════════',
        '  ✋  PLAN STOPPED', ...lines.map(line => `  ${line}`),
        '════════════════════════════════════════════════════════', ''].join('\n'));
    splitCli.setExitReason(reason);
    process.exit(2);
}

function stopIncompletePhase(phase: Phase, taskId: string, retryFailure?: AgentFailure): never {
    const report = retryFailure ?? lastAgentExit;
    const reason = `Phase '${phase}' did not reach 'done' for '${taskId}'. Stopping for human review.` +
        (report?.message ? ` ${BACKEND_DISPLAY_NAMES[report.backend]} reported: ${endSentence(report.message)}` : '');
    warn(reason);
    splitCli.setExitReason(reason);
    process.exit(2);
}

function parkCrashedReview(phase: 'spec_review' | 'code_review', taskIds: string[], taskId: string, crash: AgentExit): never {
    const details = EXIT_STATUS_TRACKING[crash.backend];
    const name = details?.name ?? BACKEND_DISPLAY_NAMES[crash.backend];
    const causes = details?.crashCauses ?? PARK_CAUSES[crash.backend];
    const review = phase === 'spec_review' ? 'spec review' : 'code review';
    const command = `canon run ${taskIds.join(' ')}`;
    warn(`${name} ${review} exited with status ${crash.status} and did not complete — no verdict was recorded this round for '${taskId}'.`);
    const report = crash.message ? `${name} reported: ${endSentence(crash.message)}` : '';
    if (report) warn(report);
    warn(`This is typically caused by ${causes}.`);
    const forceNote = delicateFullSendForceNote(taskIds);
    warn(`Fix the cause, then re-run \`${command}\`.${forceNote}`);
    const reason = `${name} ${review} exited with status ${crash.status} and did not complete for '${taskId}' — ` +
        `no verdict was recorded this round. ${report ? report + ' ' : ''}Fix the cause (${causes}), then re-run \`${command}\`.${forceNote}`;
    if (phase === 'code_review') {
        for (const id of taskIds) {
            const status = splitState.readStatus(id);
            splitState.clearSessionPair(status, 'reviewer');
            splitState.writeStatus(id, status);
        }
    }
    splitState.autoBlockPhase(taskIds, phase, phaseIterationCount(taskIds, phase), reason);
    splitCli.setExitReason(reason);
    process.exit(2);
}

export async function checkAndRoute(phase: Phase, taskIds: string[], context?: PhaseRecoveryContext): Promise<void> {
    const exitStatus = lastAgentExit?.status ?? 0;
    const exitDetails = lastAgentExit ? EXIT_STATUS_TRACKING[lastAgentExit.backend] : null;
    let statuses = taskIds.map(splitState.readStatus);

    if (phase === 'code_review') stopIfReviewerBlocked(taskIds, statuses);

    if ((phase === 'spec_review' || phase === 'code_review') && lastAgentExit && shouldParkCrashedReview(phase, exitStatus)) {
        const incomplete = statuses.findIndex(status => getPhaseStatus(status, phase) !== 'done');
        if (incomplete !== -1) {
            if (exitDetails) warn(`${exitDetails.name} exited with status ${exitStatus} and '${phase}' was not completed for '${taskIds[incomplete]}'.`);
            parkCrashedReview(phase, taskIds, taskIds[incomplete], lastAgentExit);
        }
    }

    if (phase === 'plan') stopIfPlanFoundSpecProblems(taskIds, statuses);

    // A QA session that blocked itself stops here; evidence recovery would turn a salvaged done.md into qa done.
    if (phase === 'qa') {
        const blockedIds = taskIds.filter((_, index) => getPhaseStatus(statuses[index], 'qa') === 'blocked');
        if (blockedIds.length > 0) {
            const reason = `The QA session marked qa blocked for task(s): ${blockedIds.join(', ')}. ` +
                `See ${blockedIds.map(id => `tasks/${id}/done.md`).join(', ')}; resolve the block, then re-run \`canon run ${taskIds.join(' ')}\`.`;
            // Park every member so the bundle re-enters qa together on the re-run.
            splitState.autoBlockPhase(taskIds, 'qa', phaseIterationCount(taskIds, 'qa'), reason);
            warn(reason);
            splitCli.setExitReason(reason);
            process.exit(2);
        }
    }

    // Verify all tasks completed this phase. If any didn't, attempt
    // evidence-based auto-advance, then a one-shot retry, before bailing.
    let recoveredReview = false;
    for (let i = 0; i < taskIds.length; i += 1) {
        const phaseStatus = getPhaseStatus(statuses[i], phase);
        if (phase === 'implement' && phaseStatus === 'done') {
            const evidence = checkImplementEvidence(taskIds[i]);
            if (!evidence.advanced) {
                warn(`${roleName(taskIds, 'implementer')} marked implement done but handoff.md evidence is missing/invalid: ${evidence.note}. Re-run \`canon run ${taskIds[i]}\` to resume the session.`);
                taskPhase(taskIds[i], 'implement', 'in_progress');
                statuses[i] = splitState.readStatus(taskIds[i]);
                const { recovered, failure } = await recoverPhaseForTask(taskIds[i], phase, phaseStatus, taskIds, context);
                if (!recovered) stopIncompletePhase(phase, taskIds[i], failure);
                continue;
            }
        }
        if (phaseStatus !== 'done') {
            if (lastAgentExit && checksAuthorOrQaEvidence(phase)) {
                parkAgentSessionFailure(phase, taskIds, failedArtifactPhase(phase, lastAgentExit));
            }
            if (exitDetails && exitStatus !== 0) {
                warn(`${exitDetails.name} exited with status ${exitStatus} and '${phase}' was not completed for '${taskIds[i]}'.`);
            }
            const { recovered, failure } = await recoverPhaseForTask(taskIds[i], phase, phaseStatus, taskIds, context);
            if (phase === 'code_review' && recovered) recoveredReview = true;
            if (!recovered) stopIncompletePhase(phase, taskIds[i], failure);
        }
    }

    // Re-read after any auto-advances so downstream verdict/iteration checks
    // see the fresh state.
    statuses = taskIds.map(splitState.readStatus);

    if (phase === 'code_review' && recoveredReview) {
        const sessionId = cliArgs.interactive ? null : splitState.usableSessionId(taskIds, 'reviewer', rolesForTasks(taskIds));
        await fixUpReviewArtifactRefs(taskIds, splitWorktree.getActiveCwd(taskIds), sessionId);
        statuses = taskIds.map(splitState.readStatus);
    }

    // A Claude session can finish code_review during one-shot recovery after an
    // unfilled review. Enforce the same full-send scope rule here before QA.
    let specGapScopeFiles: string[] = [];
    let specGapScopeError: string | null = null;
    if (phase === 'code_review' && statuses.every(status => status.full_send === true)) {
        const cwd = splitWorktree.getActiveCwd(taskIds);
        const baseBranch = splitGit.getBaseBranch(taskIds);
        const affected = splitGit.getAffectedFiles(baseBranch, cwd);
        const verdicts = statuses.map(status => getVerdict(status, 'code_review'));
        const maxIter = statuses.reduce((max, status) => Math.max(max, getIterations(status)), 0);
        if (!affected.ok) {
            // Preserve bundle precedence: spec_gap halts below, requested changes
            // reroute below, and only a bundle that would advance to QA blocks here.
            if (verdicts.includes('spec_gap')) {
                specGapScopeError = affected.stderr || 'unknown error';
            } else if (!isFullSendScopeCheckExempt(verdicts)) {
                const recorded = verdicts.filter(Boolean);
                const verdictNote = ` Recorded code-review verdict(s): ${recorded.length > 0 ? recorded.join(', ') : 'none'}; inspect the review before resuming.`;
                const reason = scopeUnverifiedReason('Full-send code review', taskIds, baseBranch, affected.stderr, verdictNote);
                warn(reason);
                splitState.autoBlockPhase(taskIds, 'code_review', maxIter, reason);
                process.exit(2);
            }
        } else {
            const changedFiles = affected.files;
            const allowlist = splitValidation.buildAdmittedAllowlist(taskIds, cwd);
            if (verdicts.includes('spec_gap')) {
                specGapScopeFiles = splitValidation.verifyBaseDriftFromData(
                    changedFiles, allowlist.paths, taskIds, allowlist.prefixes,
                );
            }
            const unjudged = findUnjudgedFullSendFilesFromData(
                changedFiles, allowlist, taskIds, verdicts,
            );
            if (unjudged.length > 0) {
                const reason = fullSendScopeBlockReason(taskIds, unjudged, verdicts.filter(Boolean));
                warn(reason);
                splitState.autoBlockPhase(taskIds, 'code_review', maxIter, reason);
                process.exit(2);
            }
        }
    }

    if (exitDetails && exitStatus !== 0) {
        warn(`Phase '${phase}' completed despite ${exitDetails.name} exit status ${exitStatus}${exitDetails.completedNote}. Continuing.`);
        lastAgentExit = null;
    }

    switch (phase) {
        case 'spec_review': {
            const anyChangesRequested = statuses.some(s => getVerdict(s, 'spec_review') === 'changes_requested');
            const isRerouteInProgress = statuses.some(s => s.phases.implement?.rerouted === true);
            // Reroute amendment rejection is human-owned. This must run before
            // routeBackTo('spec'); otherwise a stale rerouted=true flag could
            // send the pipeline through the normal spec loop with reroute prompt
            // variants selected later.
            if (isRerouteInProgress && anyChangesRequested) {
                for (const taskId of taskIds) {
                    const s = splitState.readStatus(taskId);
                    const specReview = s.phases.spec_review;
                    if (specReview) {
                        specReview.status = 'pending';
                        specReview.verdict = '';
                    }
                    splitState.writeStatus(taskId, s);
                }
                const rejectedIds = taskIds.filter((_, index) =>
                    getVerdict(statuses[index], 'spec_review') === 'changes_requested'
                );
                console.log('');
                console.log('════════════════════════════════════════════════════════');
                console.log('  ✋  AMENDMENT REVIEW — Changes requested.');
                console.log('');
                console.log('  Revise the amendment in these files:');
                for (const taskId of rejectedIds) {
                    console.log(`    tasks/${taskId}/spec.md`);
                    console.log(`    tasks/${taskId}/spec-review.md  ← review findings`);
                }
                console.log('');
                console.log('  After revising, re-run the normal pipeline command (NOT --reroute):');
                console.log(`  canon run ${taskIds.join(' ')}`);
                console.log('════════════════════════════════════════════════════════');
                console.log('');
                process.exit(0);
            }
            if (anyChangesRequested) {
                info('Spec review requested changes — routing back to spec.');
                routeBackTo(taskIds, 'spec');
                return;
            }
            // Full tier: human gate fires after Codex spec_review completes
            const tier = splitPolicy.detectTier(statuses);
            const allFullSend = statuses.every(s => s.full_send === true);
            // Bundle gate skip is all-or-nothing: one normal task re-engages the
            // gate for the whole invocation.
            if (tier === 'full' && statuses.some(s => s.human_spec_gate) && !allFullSend) {
                for (const taskId of taskIds) {
                    const s = splitState.readStatus(taskId);
                    s.human_spec_gate = false;
                    splitState.writeStatus(taskId, s);
                }
                const specList = taskIds.map(id => `  tasks/${id}/spec.md`).join('\n');
                const reviewList = taskIds.map(id => `  tasks/${id}/spec-review.md`).join('\n');
                console.log('');
                console.log('════════════════════════════════════════════════════════');
                console.log('  ✋  SPEC GATE — Human review required before planning.');
                console.log('');
                console.log('  Specs:');
                console.log(specList);
                console.log(`  ${roleName(taskIds, 'spec_reviewer')} reviews:`);
                console.log(reviewList);
                console.log('');
                console.log(`  When ready: canon run ${taskIds.join(' ')}`);
                console.log('════════════════════════════════════════════════════════');
                console.log('');
                process.exit(0);
            }
            return;
        }

        case 'implement': {
            const cwd = splitWorktree.getActiveCwd(taskIds);
            await fixUpImplementArtifactRefs(taskIds, cwd);
            autoCommitCode(taskIds, cwd);
            return;
        }

        case 'code_review': {
            const specGapIds = taskIds.filter((_, index) => getVerdict(statuses[index], 'code_review') === 'spec_gap');
            if (specGapIds.length > 0) {
                const amendHeadings = specGapIds.map(id => ({
                    id,
                    heading: rerouteAmendmentHeading(statuses[taskIds.indexOf(id)]).heading,
                }));
                const fullSendScopeAction =
                    `add them to Affected Files under ${splitValidation.FULL_SEND_SCOPE_AMENDMENT_HEADING} or remove them from the branch`;
                const maxIter = statuses.reduce((max, s) => Math.max(max, getIterations(s)), 0);
                const scopeNote = specGapScopeFiles.length > 0
                    ? `Full-send files remain outside Affected Files: ${specGapScopeFiles.join(', ')}. ` +
                        `A BLESS accepts the verdict but does not amend the spec, so --pr will still reject these files: before blessing, ${fullSendScopeAction}. `
                    : specGapScopeError !== null
                        ? `Full-send scope could not be verified: the committed diff against the base branch could not be read.\n` +
                            `Git error: ${specGapScopeError}\n` +
                            `Scope was not checked. Fix the base branch or repository history before choosing a recovery option below, and verify scope manually before blessing.\n`
                        : '';
                const reason =
                    `Code review surfaced a spec_gap verdict for task(s): ${specGapIds.join(', ')}. ` +
                    `The implementation cannot resolve this — the root cause is in the spec. ` +
                    scopeNote +
                    `Recovery options (both operate on the full blocked bundle [${taskIds.join(' ')}]):\n` +
                    `  FIX: add ${amendHeadings.map(a => `${a.heading} to tasks/${a.id}/spec.md`).join('; ')}, then: canon run ${taskIds.join(' ')} --reroute\n` +
                    `  BLESS: canon task accept ${taskIds.join(' ')} code_review --reason "<why>"`;
                console.log('');
                console.log('════════════════════════════════════════════════════════');
                console.log('  ✋  SPEC GAP — Code review surfaced a spec problem.');
                console.log('');
                console.log('  The code review found a problem in the spec, not a fixable');
                console.log('  implementation bug. Review the findings:');
                for (const id of specGapIds) console.log(`    tasks/${id}/review.md`);
                if (specGapScopeFiles.length > 0) {
                    console.log('  Full-send files still outside Affected Files:');
                    for (const file of specGapScopeFiles) console.log(`    ${file}`);
                    console.log('  BLESS does not amend the spec, so --pr will still reject these files.');
                    console.log(`  Before blessing, ${fullSendScopeAction}.`);
                } else if (specGapScopeError !== null) {
                    console.log('  Full-send scope could not be verified.');
                    console.log(`  Git error: ${specGapScopeError}`);
                    console.log('  Fix the base branch or repository history before choosing FIX or BLESS; verify scope manually before blessing.');
                }
                console.log('');
                console.log('  Two recovery options:');
                console.log('');
                console.log('  FIX  — Amend the spec and re-run the full review chain:');
                for (const { id, heading } of amendHeadings) {
                    console.log(`    # Edit tasks/${id}/spec.md — add a ${heading} section`);
                }
                console.log(`    canon run ${taskIds.join(' ')} --reroute`);
                console.log('');
                console.log('  BLESS — Sanction the gap as acceptable (adds an audit trail):');
                console.log(`    canon task accept ${taskIds.join(' ')} code_review --reason "<why this gap is acceptable>"`);
                console.log('════════════════════════════════════════════════════════');
                console.log('');
                // Block the entire bundle, not just specGapIds. Bundle members
                // share one branch and one commit history: an approved sibling
                // must not advance to qa while a gap task can force a shared
                // re-implementation. Both recovery paths operate on all IDs.
                splitState.autoBlockPhase(taskIds, 'code_review', maxIter, reason);
                process.exit(2);
            }

            const anyChangesRequested = statuses.some(s =>
                getVerdict(s, 'code_review') === 'changes_requested' ||
                getVerdict(s, 'code_review') === 'needs_re_review'
            );
            if (anyChangesRequested) {
                const maxIter = statuses.reduce((max, s) => Math.max(max, getIterations(s)), 0);
                info(`Code review requested changes (iteration ${maxIter}) — routing back to implement`);
                routeBackTo(taskIds, 'implement');
            }
            return;
        }

        case 'qa': {
            const cwd = splitWorktree.getActiveCwd(taskIds);
            const sessionId = lastSessionId;
            await fixUpOwnArtifactRefs({ phase: 'qa', taskIds, cwd, sessionId, artifactNames: ['done.md', 'pr-body.md'],
                runSession: async prompt => {
                    await agentBackendFor('qa', rolesForTasks(taskIds)).run({ role: 'qa', phase: 'qa', tasks: fixupTaskContexts(taskIds),
                        prompt, interactive: false, resumeId: sessionId,
                        metricsContext: { taskId: taskIds[0], phase: 'qa_fixup', activeCwd: cwd }, cwd });
                    return true;
                },
            });
            commitQaArtifacts(taskIds, cwd);
            return;
        }

        default:
            return;
    }
}

// ── Dependency check ───────────────────────────────────────────────────────

const DEP_REQUIREMENTS: Record<splitPolicy.AgentBackendId, string> = {
    claude: 'Claude Code CLI is required',
    codex: 'Codex CLI is required',
    agy: `Antigravity CLI (agy) is required. ${INSTALL_HINTS.agy}`,
};
function checkDeps(taskIds: string[], skipAgentDeps = false): void {
    if (!skipAgentDeps) {
        for (const dep of splitPolicy.requiredAgentBackends(rolesForTasks(taskIds))) {
            const result = spawnSync('which', [dep], { stdio: 'ignore' });
            if (result.error || result.status !== 0) {
                splitCli.die(DEP_REQUIREMENTS[dep]);
            }
        }
    }
    // gh availability must be detected even when skipAgentDeps is true.
    // --ship and --dry-run set skipAgentDeps to skip the agent CLI checks
    // (those CLIs aren't invoked on those paths), but gh IS invoked: --ship
    // calls findOpenPRNumber/findMergedPRNumber/getMergedPRHeadSha for its
    // merge step and externally-merged recovery path. Until this fix, those
    // calls all returned null silently because ghAvailable stayed at its
    // module-load default of false, causing --ship to never invoke
    // the forge REST merge and recovery in assertOriginTaskBranchAbsent to never
    // detect an already-merged PR. "--ship is post-merge-only" framing in
    // earlier docs/memory was a symptom of this bug, not a design choice.
    // Diagnosed live in PR #95's ship attempt on 2026-05-21.
    ghAvailable = splitGit.isCommandAvailable('gh');
    if (!skipAgentDeps) {
        splitCli.info(ghAvailable
            ? 'gh CLI found — draft PR creation is available.'
            : 'gh CLI not found — canon run requires gh for --pr, --push, and --full-send; --ship needs gh for PR lookup and merge.');
    }

    for (const taskId of taskIds) {
        splitCli.validateTaskId(taskId);
        const repoRootStatusFile = path.join(REPO_ROOT, 'tasks', taskId, 'status.json');
        const statusFile = cliArgs.ship && fs.existsSync(repoRootStatusFile)
            ? repoRootStatusFile
            : splitState.statusFileFor(taskId);
        if (!fs.existsSync(statusFile)) {
            splitCli.die(`No status.json at tasks/${taskId}/status.json — run canon task new ${taskId} first`);
        }
    }
}

// ── Main ───────────────────────────────────────────────────────────────────

/**
 * Register all heartbeat-shutdown + `.canon-pid` cleanup hooks BEFORE writing
 * the first heartbeat. `startHeartbeat` writes synchronously on its first
 * call ([src/orchestrator/heartbeat.ts](./heartbeat.ts)) — if a signal lands
 * between that write and a later hook registration, the file leaks. Bundling
 * both steps into one helper enforces the right ordering by construction
 * and gives every call site (early child path, original post-validation
 * path) the same guarantees.
 */
function bootHeartbeatWithHooks(
    taskIds: string[],
    resolveTaskDir: (id: string) => string,
): void {
    // 1. Hooks first — register everything that needs to fire on shutdown
    //    or signal so a SIGINT/SIGTERM arriving mid-write still cleans up.
    process.on('exit', () => stopAllHeartbeats());
    registerShutdownHook(stopAllHeartbeats);

    const cleanupCanonPids = (): void => {
        for (const id of taskIds) {
            try { removeCanonPid(resolveTaskDir(id)); }
            catch { /* best-effort */ }
        }
    };
    process.on('exit', cleanupCanonPids);
    registerShutdownHook(cleanupCanonPids);

    // 2. Heartbeat starts — writeOnce() inside startHeartbeat fires
    //    synchronously here. Any signal that arrives now has the hooks in
    //    place and a SIGTERM forwarder that knows to sweep both files.
    startHeartbeat(taskIds, resolveTaskDir);
}

export async function main(): Promise<void> {
    splitCli.registerExitHandlers();
    // Signal-driven shutdown re-raises with Node's default action, which
    // bypasses 'exit' handlers — the marker must be written from the
    // shutdown-hook path before the re-raise (Codex PR #156 finding).
    registerShutdownHook(sig => splitCli.writeSignalExitMarker(sig));
    // Mark all child processes as orchestrator-driven so .githooks/pre-commit
    // and .githooks/pre-push know to skip — the orchestrator already runs
    // validation per phase and re-running it on every auto-commit is waste.
    process.env.RUN_TASK_ORCHESTRATOR = '1';
    cliArgs = splitCli.parseArgs(process.argv.slice(2));
    const shipping = cliArgs.ship && !cliArgs.dryRun;
    if (shipping) {
        for (const id of cliArgs.taskIds) splitCli.validateTaskId(id);
    }
    splitState.assertManagedInvocationRoot();
    if (!cliArgs.ship && !cliArgs.dryRun) {
        splitState.assertNoMissingCanonWorktrees();
    }
    splitEnv.warnLegacyEnvVars();
    splitEnv.warnWorktreesRootMismatch();
    if (!cliArgs.ship) {
        for (const taskId of cliArgs.taskIds) {
            splitState.assertTaskWorktreeWithinRoot(taskId);
        }
    }
    runProvider = null;
    runRoles = null;
    if (!shipping) {
        const roleOverrides = splitPolicy.requireRolesSection();
        try {
            const statuses = cliArgs.taskIds.map(id => {
                splitCli.validateTaskId(id);
                const mainFile = path.join(REPO_ROOT, 'tasks', id, 'status.json');
                const statusFile = cliArgs.ship && fs.existsSync(mainFile) ? mainFile : splitState.statusFileFor(id);
                if (!fs.existsSync(statusFile)) die(`No status.json at tasks/${id}/status.json — run canon task new ${id} first`);
                return splitState.readStatusFromPath(statusFile, id);
            });
            runProvider = splitPolicy.resolveBundleProvider(statuses);
            runRoles = { ...splitPolicy.roleConfigFor(runProvider), ...roleOverrides };
        } catch (error) { die(shipErrorText(error)); }
    }
    const skipAgentDeps = cliArgs.ship || cliArgs.dryRun;
    checkDeps(shipping ? [] : cliArgs.taskIds, skipAgentDeps);
    const configRoot = cliArgs.ship || cliArgs.taskIds.length === 0 || splitState.isOrphanedWorktreeState(cliArgs.taskIds[0])
        ? REPO_ROOT : splitWorktree.getActiveCwd(cliArgs.taskIds, { tolerateMissingWorktree: true });
    const runBackends = runRoles ? splitPolicy.requiredAgentBackends(runRoles) : null;
    // Preserve Codex config validation for Claude-only runs and runs without a resolved provider.
    const needsCodexSection = !runBackends || runBackends.includes('codex') || !runBackends.includes('agy');
    if ((!cliArgs.ship || cliArgs.dryRun) && needsCodexSection) splitPolicy.requireCodexSection();
    if (runBackends?.includes('agy')) {
        splitPolicy.requireAgyConfig();
    }
    if (!cliArgs.ship || cliArgs.dryRun) splitPolicy.requireCodeReviewSection();
    const docsConfig = loadDocsFreshnessConfig(configRoot);
    if (!docsConfig.ok) die(docsConfig.message);
    if (docsConfig.ok && docsConfig.unknownKeys.length > 0) warn(formatUnknownKeysWarning(docsConfig.unknownKeys));

    // Early-start the heartbeat for detached children. By the time we reach
    // this point:
    //   - validateTaskId has rejected malformed IDs
    //   - checkDeps has rejected missing claude/codex/gh
    // So writing a heartbeat here represents a real, going-to-run
    // orchestrator. Earlier (right after parseArgs, before checkDeps) would
    // leak heartbeat files for runs that were about to fail dep checks.
    //
    // This shrinks the launch window from "Node boot + module load +
    // parseArgs + checkDeps + ship/reroute/fullSend + delicate check +
    // refreshCanonSnapshotsAtPaths + buildPipelineState" down to just the
    // first three — meaningful on slow filesystems where the snapshot
    // refresh and state-validation reads dominate.
    //
    // CANON_DETACHED=1 is set by detachAndExit on the child's spawn env;
    // the parent (which is about to detach and exit) intentionally skips
    // this so we don't briefly have a heartbeat-with-parent-pid that gets
    // immediately cleaned up.
    const earlyHeartbeatTaskIds = cliArgs.taskIds;
    let heartbeatStarted = false;
    const earlyHeartbeatResolver = (id: string): string => {
        const repoRootStatusFile = path.join(REPO_ROOT, 'tasks', id, 'status.json');
        return path.dirname(cliArgs.ship && fs.existsSync(repoRootStatusFile)
            ? repoRootStatusFile
            : splitState.statusFileFor(id));
    };
    // Block a second concurrent run on the same task(s). Placed before the
    // early-heartbeat write so we never overwrite a live run's signal before
    // we've had a chance to detect it.
    // --ship: terminal one-shot that never enters the pipeline loop.
    // --dry-run: read-only inspection; must be allowed through even when a
    //   pipeline is already running (blocking it would hide useful context).
    // Race note: this is a read-only preflight. Two invocations that start
    // within the same Node-boot window (~200ms) can both pass before either
    // writes a runtime file. Closing that window requires OS-level file
    // locking (O_EXCL on .canon-pid before the spawn) — deferred; the window
    // is too narrow to hit in manual operation and the guard covers the common
    // "accidentally launched twice" scenario completely.
    if (!cliArgs.ship && !cliArgs.dryRun) {
        guardConcurrentRun(cliArgs.taskIds, earlyHeartbeatResolver);
    }

    if (!shipping && process.env.CANON_DETACHED === '1' && earlyHeartbeatTaskIds.length > 0) {
        bootHeartbeatWithHooks(earlyHeartbeatTaskIds, earlyHeartbeatResolver);
        heartbeatStarted = true;
    }

    if (cliArgs.dryRun) {
        const state = buildPipelineState(cliArgs.taskIds);
        printDryRunPlan(state);
        process.exit(0);
    }

    if (cliArgs.pr && !ghAvailable) {
        die('--pr requires the gh CLI, but it is not available.');
    }

    if (cliArgs.ship) {
        shipTasks(cliArgs.taskIds, docsConfig.ok ? docsConfig.shipMergeMethod : 'squash');
        return;
    }

    if (cliArgs.reroute) {
        rerouteFromHumanReview(cliArgs.taskIds);
    }

    const { taskIds } = cliArgs;
    if (cliArgs.fullSend) {
        enableFullSend(taskIds);
    }
    for (const taskId of taskIds) {
        const status = splitState.readStatus(taskId);
        if (status.full_send === true && status.delicate === true && !cliArgs.force) {
            die(`--full-send on delicate task '${taskId}' requires --force. Canon's full-model review chains still run on delicate tasks under full-send, but the combination is a high-commitment stance. Re-run with --force to acknowledge.`);
        }
    }
    refreshCanonSnapshotsAtPaths(taskIds.map(splitState.statusFileFor));
    const initialState = buildPipelineState(taskIds);

    const heartbeatDirResolver = (id: string): string => path.dirname(splitState.statusFileFor(id));

    // Detach AFTER all validation has surfaced any errors to the operator.
    // Once we detach, the parent exits and any later die() in the child only
    // hits the log file — operators wouldn't see it inline. shouldAutoDetach()
    // returns true when stdout is not a TTY AND CANON_NO_DETACH is not set
    // AND we aren't already the detached child. The detached child runs
    // setsid()'d into its own session so harness pgroup-kill (Claude Code
    // operator-session resume, SSH disconnect, etc.) cannot reach it.
    //
    // Only detach when entering the long-running phase loop. Synchronous
    // control modes stay foreground so the operator gets the exit status
    // they're waiting on:
    //   - --pr / --push / --ship — one-shot operations, complete in
    //     seconds, operator wants the result inline.
    //   - --step — runs one phase then exits with a status that signals
    //     "phase advanced" (0) or "phase didn't advance / sub-agent
    //     failed" (1). Backgrounding would make scripts/operators see
    //     exit 0 from the parent before the phase actually ran, hiding
    //     the real result.
    //   - --expect <phase> — fail-fast guard that dies if current phase
    //     doesn't match. Detaching turns "fail fast" into "fail silently
    //     in the log," which is exactly the misuse this flag exists to
    //     prevent. (Codex PR #112 P2 finding.)
    //   - --dry-run — exits even earlier (line ~2451) so this branch is
    //     unreachable for it; kept in the predicate defensively.
    // --reroute alone DETACHES: rerouteFromHumanReview() (above) runs in the
    // parent to print the reset banner and validate the amendment, then the
    // parent detaches and the child inherits the rerouted pipeline from the
    // new phase. Both tiers enter the long-running loop: fast-tier runs
    // implement -> code_review -> qa; full-tier runs spec_review -> plan ->
    // implement -> ... Neither resets-and-exits. Use `canon watch <id>` after
    // a bare `--reroute` to follow progress.
    //
    // --reroute --step stays foreground because --step is in the synchronous
    // set. That is the stepped escape hatch:
    //   Full tier: canon run <id> --reroute --step --expect spec_review
    //   Fast tier: canon run <id> --reroute --step --expect implement
    //
    // See src/orchestrator/detach.ts and docs/BACKLOG.md "Orchestrator dies
    // silently in background mode" for the failure-mode story.
    if (!splitCli.isSynchronousMode(cliArgs) && shouldAutoDetach()) {
        detachAndExit({
            taskIds,
            resolveTaskDir: heartbeatDirResolver,
            argv: process.argv,
        });
    }

    // Start the heartbeat ticker. Every 30s the orchestrator writes
    // `<taskDir>/.heartbeat.json` so detectors (canon doctor, status-line
    // plugins) can distinguish "alive and working" from "killed by harness
    // session-resume / OOM / SIGKILL" within ~60–90s. The same hook setup
    // also handles `.canon-pid` cleanup on clean shutdown so a re-resume
    // doesn't see a stale pid pointing at a dead process. See
    // bootHeartbeatWithHooks above for the hooks-before-write ordering
    // invariant. Skipped if the detached-child early-start path above
    // already booted the heartbeat (we don't want to double-start).
    if (!heartbeatStarted) {
        bootHeartbeatWithHooks(taskIds, heartbeatDirResolver);
        heartbeatStarted = true;
    }

    info(initialState.isBundle
        ? `Pipeline (bundle, ${initialState.tier} tier): ${taskIds.join(', ')}`
        : `Pipeline (${initialState.tier} tier): ${taskIds[0]} — ${initialState.tasks[0].title}`);
    console.log('');

    let expectChecked = false;

    while (true) {
        const currentPhase = assertSamePhase(taskIds);

        if (!expectChecked && cliArgs.expectPhase) {
            if (currentPhase !== cliArgs.expectPhase) {
                die(`--expect ${cliArgs.expectPhase} but current phase is ${currentPhase}`);
            }
            expectChecked = true;
        }

        console.log('────────────────────────────────────────');
        info(`Current phase: ${currentPhase}`);
        console.log('────────────────────────────────────────');

        if (currentPhase === 'code_review') {
            await retryImplementAutoCommitAtReviewEntry(taskIds, splitWorktree.getActiveCwd(taskIds));
        }

        const state = buildPipelineState(taskIds);
        await withAgentSessionPark(currentPhase, taskIds, async () => {
            const phaseResult = await runPhase(currentPhase, state);
            lastSessionId = phaseResult?.sessionId ?? null;
            lastAgentExit = phaseResult?.agent && phaseResult.exitCode && EXIT_STATUS_TRACKING[phaseResult.agent]
                ? { backend: phaseResult.agent, status: phaseResult.exitCode, message: phaseResult.failureMessage ?? null } : null;

            // Only spec, spec_review, implement and code_review persist continuity.
            // plan and qa are one-offs even when they share a role with a stored phase.
            if (currentPhase !== 'complete' && currentPhase !== 'human_review') {
                if (phaseResult?.agent) {
                    splitState.recordPhaseAgent(taskIds, currentPhase, phaseResult.agent);
                    const slot = splitPolicy.phaseSessionSlot(currentPhase);
                    if (slot && lastSessionId) {
                        splitState.storeSessionId(taskIds, slot, lastSessionId, phaseResult.agent);
                        const role = splitPolicy.phasePrimaryRole(currentPhase);
                        const label = role ? agentBackendFor(role, rolesForTasks(taskIds)).displayName : phaseResult.agent;
                        splitCli.info(`${label} session stored (${slot}): ${lastSessionId.slice(0, 8)}...`);
                    }
                }
                if (currentPhase === 'code_review') {
                    const sessionId = cliArgs.interactive || !lastSessionId
                        ? null
                        : splitState.usableSessionId(taskIds, 'reviewer', rolesForTasks(taskIds));
                    await fixUpReviewArtifactRefs(taskIds, splitWorktree.getActiveCwd(taskIds), sessionId);
                }
                await checkAndRoute(currentPhase, taskIds, phaseResult ?? undefined);
            }
        });

        if (cliArgs.step) {
            const nextPhase = assertSamePhase(taskIds);
            splitCli.info('Step mode: stopping after one phase.');
            splitCli.info(`Next phase: ${nextPhase}`);
            // Exit non-zero if the phase didn't advance (artifact check reset it to pending,
            // or the sub-agent failed without calling canon task). This makes failures visible
            // to callers checking $? instead of silently exiting 0.
            if (nextPhase === currentPhase) {
                warn(`Phase ${currentPhase} did not advance after running — sub-agent likely failed. Check the artifact and logs.`);
                process.exit(1);
            }
            process.exit(0);
        }

        console.log('');
    }
}
