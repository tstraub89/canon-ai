import fs from 'node:fs';
import path from 'node:path';
import {
    evaluateImplementChangeGate, isChangeGateIgnoredPath, lintSpecManifestForTasks,
    parseHandoffChangesRows, validateHandoffAgainstSpec, manifestPreflightMessage, readSpecManifestSnapshots, type ChangeGateTask, type TaskManifestLint,
} from '../validation.js';
import { detectTier, roleAssignmentFor, type AgentBackendId, type Provider } from '../policy.js';
import { info, setExitReason, warn } from '../cli.js';
import { getMaxReviewLoops } from '../policy.js';
import { codexLaunchResumeId } from '../agents/codex.js';
import { agentBackendFor, type AgentRunResult } from '../agents/backend.js';
import { promptImplement, promptImplementResume, promptImplementParkResume, promptImplementReroute, promptImplementRevisions } from '../prompts/index.js';
import { decodePorcelainPath, filterGitIgnoredPaths, getDefaultBaseBranch, gitSafeAt, collectImplementChangeSet, commitTaskArtifactsToBase, getAffectedFiles, getBaseBranch, gitSafeAtRaw, hasUnpushedScaffoldCommits, parsePorcelainEntries, ensureBranch, getPathsInRange, isAncestorCommit, resolveCommit } from '../git.js';
import { endSentence, usageLimitError } from '../agents/errors.js';
import { REPO_ROOT } from '../env.js';
import { formatHealthCell } from '../metrics.js';
import { getActiveCwd, worktreePath, TASK_ARTIFACT_FILES, withoutCanonNodeModulesLinks } from '../worktree.js';
import { autoBlockPhase, clearSessionPair, currentLoopReviewRounds, implementResumeRound, readStatus, storedSessionBackend, taskDirFor, writeStatus } from '../state.js';
import { evaluateCodeReviewLoop } from '../review-loop.js';
import { isVerdict, type Escalation, type ImplementCommitRange, type PipelineState, type PhaseRunResult, type TaskContext } from '../types.js';
import { taskPhase } from '../../task/index.js';

const RESUMES_PARKED_IMPLEMENT: Record<Provider, boolean> = { mixed: false, claude: true, gemini: false };
const printedManifestWarnings = new Set<string>();

function warnManifestOnce(message: string): void {
    if (printedManifestWarnings.has(message)) return;
    printedManifestWarnings.add(message);
    warn(message);
}

export function scaffoldCommitHint(baseBranch: string, unpushedScaffold: boolean | null): string | null {
    if (unpushedScaffold === false) return null;
    return `Scaffold committed to local ${baseBranch}; --pr, --push and full-send push it to origin/${baseBranch} ` +
        `when every unpushed ${baseBranch} commit carries only task artifacts and pipeline telemetry.`;
}

export function checkImplementEvidence(taskId: string): { advanced: boolean; note: string } {
    // Four gates before auto-advancing (each rules out a different false-positive):
    //  1. handoff.md Changes table is non-empty (basic sanity)
    //  2. no malformed rows — wildcards, combined paths, unfilled placeholders
    //     each fail downstream in autoCommitCode anyway, but failing here lets
    //     the one-shot retry surface the cell-level error to Codex instead of
    //     letting the phase auto-advance and then die at auto-commit.
    //  3. validateHandoffAgainstSpec passes — the spec's required validation
    //     checks have acceptable outcomes in the handoff's latest Validation Outcomes rows.
    //     Catches "Codex wrote a draft handoff before required checks passed".
    //  4. at least one listed file exists on disk — catches phantom/hallucinated
    //     filenames in the Changes table.
    const { files, malformed } = parseHandoffChangesRows(taskId);
    if (files.length === 0 && malformed.length === 0) {
        return { advanced: false, note: 'handoff.md Changes table is empty' };
    }
    if (malformed.length > 0) {
        const sample = malformed.slice(0, 3).map(m => `'${m.cell}': ${m.reason}`).join('; ');
        const tail = malformed.length > 3 ? ` (+${malformed.length - 3} more)` : '';
        return { advanced: false, note: `handoff.md Changes table has malformed row(s): ${sample}${tail}` };
    }
    const issues = validateHandoffAgainstSpec(
        path.join(taskDirFor(taskId), 'spec.md'),
        path.join(taskDirFor(taskId), 'handoff.md'),
    );
    if (issues.length > 0) return { advanced: false, note: `handoff.md validation failed: ${issues.join('; ')}` };
    const checkRoots = [REPO_ROOT];
    const sForEvidence = readStatus(taskId);
    if (sForEvidence.worktree === true) {
        const wt = worktreePath(taskId);
        if (fs.existsSync(wt)) checkRoots.push(wt);
    }
    // Gitignored handoff entries (build-generated artifacts) are exempt
    // from the "exists on disk" check — they may not have been built yet
    // and don't represent real source changes anyway. Pre-filter so a
    // handoff of `[src/generator.ts, public/sitemap.xml]` advances on
    // the strength of the script existing, ignoring the artifact.
    // But a handoff containing ONLY gitignored entries has no real
    // source evidence — refuse to advance, same as zero-existing.
    //
    // Resolve gitignore from the active worktree (last-pushed checkRoot)
    // when present; branch-local `.gitignore` rules don't exist in the
    // supervising checkout. Falls back to REPO_ROOT for non-worktree tasks.
    const ignoreCwd = checkRoots[checkRoots.length - 1];
    const gitIgnored = filterGitIgnoredPaths(files, ignoreCwd);
    const verifiableFiles = files.filter(f => !gitIgnored.has(f));
    if (verifiableFiles.length === 0) {
        return {
            advanced: false,
            note: `handoff.md lists ${files.length} file(s) but all are gitignored — at least one tracked source file is required as evidence`,
        };
    }
    const existingFiles = verifiableFiles.filter(f =>
        checkRoots.some(root => fs.existsSync(path.join(root, f)))
    );
    if (existingFiles.length === 0) {
        // Deletion-only implements are legitimate: a listed file that is
        // absent from disk but known to git as a deletion (staged or unstaged
        // removal, or already deleted by a commit on the task
        // branch) is real evidence, same as an existing file. Without this,
        // a deletion-only handoff can never pass the gate — the retry
        // re-deletes nothing and the phase wedges (autoCommitCode already
        // handles deletions; this pre-check must not be stricter).
        const evidenceCwd = checkRoots[checkRoots.length - 1];
        // A diff from HEAD includes removals staged by `git rm` as well as
        // working-tree-only deletions. `ls-files --deleted` misses the former;
        // --no-renames keeps a deleted path visible beside a similar added path.
        const deletedDiff = gitSafeAt(evidenceCwd, 'diff', 'HEAD', '--name-only', '--no-renames', '--diff-filter=D');
        const deletedAgainstHead = new Set(
            (deletedDiff.ok ? deletedDiff.stdout : '')
                .split('\n').map(l => l.trim()).filter(Boolean).map(decodePorcelainPath),
        );
        const baseBranch = sForEvidence.base_branch || getDefaultBaseBranch();
        const committedDiff = gitSafeAt(
            evidenceCwd, 'diff', '--name-status', '--no-renames', `${baseBranch}...HEAD`,
        );
        const deletedInCommits = new Set(
            committedDiff.stdout.split('\n')
                .filter(l => l.startsWith('D'))
                .map(l => l.split('\t')[1]?.trim())
                .filter((p): p is string => Boolean(p))
                .map(decodePorcelainPath),
        );
        const deletedFiles = verifiableFiles.filter(f =>
            deletedAgainstHead.has(f) || deletedInCommits.has(f),
        );
        if (deletedFiles.length === 0) {
            return { advanced: false, note: `handoff.md lists ${files.length} file(s) but none exist on disk or are git-tracked deletions` };
        }
        return { advanced: true, note: `handoff.md lists ${files.length} file(s) (${deletedFiles.length} verified as git-tracked deletions, ${gitIgnored.size} gitignored), validation clean` };
    }
    return { advanced: true, note: `handoff.md lists ${files.length} file(s) (${existingFiles.length} verified on disk, ${gitIgnored.size} gitignored), validation clean` };
}

export function implementPhaseComplete(taskIds: readonly string[]): boolean {
    return taskIds.every(id => readStatus(id).phases.implement?.status === 'done' && checkImplementEvidence(id).advanced);
}

export function shouldUseImplementRevision(
    tasks: readonly Pick<TaskContext, 'iterations_current_loop' | 'status'>[],
): boolean {
    // Pre-flight rejection routes back to implement but leaves
    // `iterations_current_loop` at 0 (the pre-flight isn't a Claude review
    // round — see taskPhasePreflightRejected). Without also checking the
    // pre-flight counter here, the next implement pass would receive the
    // initial-pass prompt instead of the revision prompt, and Codex would
    // not be told to read the rejected review.md / address its findings
    // (Codex P1 on the prior iteration of the pre-flight-rejection fix).
    return tasks.some(t => {
        const preflightCount = t.status.phases.code_review?.preflight_rejections_current_loop ?? 0;
        return t.iterations_current_loop > 0 || preflightCount > 0;
    });
}

function buildChangeGateReason(input: {
    pass: 'first' | 'reroute';
    taskIds: string[];
    unchangedTaskIds: string[];
    otherChanged: string[];
    result: AgentRunResult;
    backendName: string;
    dirtyOutside: string[];
    baseBranch: string;
    missingBaseTaskIds: string[];
    committed: 'present' | 'empty' | 'unreadable';
    manifestProblem: boolean;
    delicateFullSend: boolean;
}): string {
    const { pass, taskIds, unchangedTaskIds, otherChanged, result, backendName, dirtyOutside,
        baseBranch, missingBaseTaskIds, committed, manifestProblem, delicateFullSend } = input;
    const exitCode = result.exitCode ?? 'unknown';
    const sentences: string[] = [];
    const listFiles = (files: string[]) => files.slice(0, 20).map(file => JSON.stringify(file)).join(', ') +
        (files.length > 20 ? ` (+${files.length - 20} more)` : '');
    if (result.exitCode !== 0) sentences.push(`${backendName} exited with status ${exitCode}. The session failed.`);
    if (result.failureMessage) sentences.push(`${backendName} reported: ${endSentence(result.failureMessage)}`);
    sentences.push(pass === 'first'
        ? `No Affected Files changed for: ${unchangedTaskIds.join(', ')}.`
        : `This reroute changed no Affected Files for any gated task: ${unchangedTaskIds.join(', ')}.`);
    if (otherChanged.length > 0) sentences.push(`Other files that did change: ${listFiles(otherChanged)}.`);
    sentences.push(`Session exit code ${exitCode}${result.health ? `; ${formatHealthCell(result.health)}` : ''}.`);
    sentences.push(`Check Blockers in ${taskIds.map(id => `tasks/${id}/handoff.md`).join(', ')}.`);

    const rerunForce = manifestProblem || delicateFullSend;
    sentences.push(`Re-run \`canon run ${taskIds.join(' ')}${rerunForce ? ' --force' : ''}\` for a fresh implementer session.`);
    if (manifestProblem) sentences.push("The re-run needs --force because an Affected Files manifest has problems. Fix the spec's Affected Files to remove that requirement.");
    if (delicateFullSend) sentences.push('The re-run needs --force because a delicate task has full-send on. Turn full-send off to remove that requirement.');

    const acceptForce = missingBaseTaskIds.length > 0 || committed === 'unreadable' ||
        (committed === 'empty' && dirtyOutside.length === 0);
    const acceptCommand = `canon task accept ${taskIds.join(' ')} implement${acceptForce ? ' --force' : ''}`;
    sentences.push("If no change is correct, fill in handoff.md before accepting. Code review's pre-flight still checks it.");
    if (dirtyOutside.length > 0) {
        sentences.push(`Commit or discard the uncommitted files first: ${listFiles(dirtyOutside)}. Accept refuses a dirty tree, and using --force on it would leave those files uncommitted and outside the code-review diff.`);
    }
    sentences.push(`Run \`${acceptCommand}\` to accept.`);
    if (missingBaseTaskIds.length > 0) {
        sentences.push(`Accept needs --force because status.json is missing base_branch for ${missingBaseTaskIds.join(', ')}.`);
    } else if (acceptForce) {
        sentences.push(`Accept needs --force because the committed diff against ${baseBranch} is ${committed}.`);
    }
    if (dirtyOutside.length > 0) {
        sentences.push(acceptForce
            ? 'Drop --force if, after cleanup, every task records the same base_branch and the committed diff against it is readable and non-empty.'
            : `Use --force only if a task is missing base_branch or the committed diff against ${baseBranch} is still empty or unreadable after cleanup.`);
    }
    return sentences.join(' ');
}

function enforceImplementChangeGate(input: {
    tasks: readonly TaskContext[];
    taskIds: string[];
    gated: ChangeGateTask[];
    pass: 'first' | 'reroute';
    activeCwd: string;
    baseBranch: string;
    preSessionHead: string | null;
    interruptedRanges: readonly ImplementCommitRange[];
    backendName: string;
    result: AgentRunResult;
}): void {
    const { tasks, taskIds, gated, pass, activeCwd, baseBranch, preSessionHead, interruptedRanges, backendName, result } = input;
    if (gated.length === 0) return;

    const changed = pass === 'first'
        ? collectImplementChangeSet(activeCwd, { kind: 'branch', baseRef: baseBranch })
        : preSessionHead
            ? collectContinuedImplementChanges(activeCwd, preSessionHead, interruptedRanges)
            : { ok: false as const, detail: 'could not resolve HEAD before the session' };
    if (!changed.ok) {
        warn(`Change gate skipped: could not compute what the implement session changed (${changed.detail}). Code review's pre-flight still checks the branch diff.`);
        return;
    }
    const decision = evaluateImplementChangeGate(pass, gated, changed.paths, taskIds);
    if (!decision.blocked) return;

    const branchDiff = pass === 'first' ? { ok: true as const, files: changed.committed } : getAffectedFiles(baseBranch, activeCwd);
    // The next run reads the spec and status again, including any edits made during this session.
    const manifestProblem = lintSpecManifestForTasks(taskIds).length > 0;
    const statuses = taskIds.map(taskId => ({ taskId, status: readStatus(taskId) }));
    const reason = buildChangeGateReason({
        pass, taskIds, ...decision, result, backendName, baseBranch, manifestProblem,
        dirtyOutside: changed.uncommitted.filter(file => !isChangeGateIgnoredPath(file, taskIds)),
        missingBaseTaskIds: statuses.filter(({ status }) => !status.base_branch?.trim()).map(({ taskId }) => taskId),
        committed: !branchDiff.ok ? 'unreadable' : branchDiff.files.length > 0 ? 'present' : 'empty',
        delicateFullSend: statuses.some(({ status }) => status.delicate === true && status.full_send === true),
    });
    for (const { taskId, status } of statuses) {
        clearSessionPair(status, 'implementer');
        writeStatus(taskId, status);
    }
    warn(reason);
    autoBlockPhase(taskIds, 'implement', tasks[0].iterations_current_loop, reason);
    setExitReason(reason);
    process.exit(2);
}

function checkImplementManifest(taskIds: string[], failures: readonly TaskManifestLint[], force: boolean): void {
    if (failures.length === 0) return;
    const message = manifestPreflightMessage(failures, 'implement', force, taskIds);
    warnManifestOnce(message);
    if (!force) {
        autoBlockPhase(taskIds, 'implement', 0, message);
        process.exit(2);
    }
}

function implementSessionFromSnapshot(tasks: readonly TaskContext[], backend: AgentBackendId): string | null {
    const sessionIds = tasks.map(({ status }) => status.sessions?.implementer ?? status.sessions?.codex ?? null);
    let mismatch = false;
    for (const [index, { taskId, status }] of tasks.entries()) {
        if (!sessionIds[index]) continue;
        const stored = storedSessionBackend(status, 'implementer');
        if (stored === backend) continue;
        warn(`[${taskId}] Session implementer: stored backend ${stored}, current backend ${backend}; clearing slot pair and starting fresh.`);
        mismatch = true;
    }
    if (!mismatch) return sessionIds[0];
    for (const { taskId, status } of tasks) {
        clearSessionPair(status, 'implementer');
        writeStatus(taskId, status);
    }
    return null;
}

function isCommitRangeList(value: unknown): value is readonly ImplementCommitRange[] {
    const commitId = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
    return Array.isArray(value) && value.every((range: unknown) =>
        typeof range === 'object' && range !== null &&
        'start' in range && typeof range.start === 'string' && commitId.test(range.start) &&
        'stop' in range && typeof range.stop === 'string' && commitId.test(range.stop),
    );
}

function usageLimitContinuationRanges(
    tasks: readonly TaskContext[],
    blocks: readonly (Escalation | undefined)[],
    sessionId: string,
    activeCwd: string,
    currentHead: string,
): readonly ImplementCommitRange[] | null {
    const ranges = blocks[0]?.implement_resume?.commit_ranges;
    if (!isCommitRangeList(ranges)) return null;
    const sameRound = tasks.every(({ status }, index) => {
        const saved = blocks[index]?.implement_resume;
        const round = implementResumeRound(status);
        return saved?.session_id === sessionId &&
            saved.reroute_count === round.reroute_count &&
            saved.code_review_iterations === round.code_review_iterations &&
            saved.code_review_preflight_rejections === round.code_review_preflight_rejections &&
            isCommitRangeList(saved.commit_ranges) && saved.commit_ranges.length === ranges.length &&
            saved.commit_ranges.every((range, i) => range.start === ranges[i].start && range.stop === ranges[i].stop);
    });
    if (!sameRound) return null;
    return ranges.filter(({ start, stop }) =>
        isAncestorCommit(start, stop, activeCwd) && isAncestorCommit(stop, currentHead, activeCwd),
    );
}

function collectContinuedImplementChanges(
    cwd: string, startHead: string, interruptedRanges: readonly ImplementCommitRange[],
): ReturnType<typeof collectImplementChangeSet> {
    const current = collectImplementChangeSet(cwd, { kind: 'session', fromSha: startHead });
    if (!current.ok || interruptedRanges.length === 0) return current;

    // The gaps between ranges are operator time. Diff each attempt separately.
    const interruptedPaths = interruptedRanges.flatMap(({ start, stop }) => getPathsInRange(`${start}..${stop}`, cwd) ?? []);
    return { ...current, paths: [...new Set([...current.paths, ...interruptedPaths])].sort() };
}

function isMeaningfulRevisionChange(file: string): boolean {
    return !file.startsWith('tasks/') || file.endsWith('/handoff.md') || file.endsWith('/notes.md');
}

export async function runImplementPhase(
    state: PipelineState,
    interactive: boolean,
    _resumeId: string | null, // The session recorded in the active checkout is authoritative.
    force = false,
): Promise<PhaseRunResult> {
    const entryTasks = state.tasks;
    const taskIds = entryTasks.map(t => t.taskId);
    checkImplementManifest(taskIds, lintSpecManifestForTasks(taskIds), force);

    // Gated on count > 0 so MAX_REVIEW_LOOPS=0 (a valid, tested "no retries"
    // override — tests/pipeline-policy.test.ts) still lets the very first
    // implementation run. count >= cap alone would also trip at count=0,
    // turning "zero retries after review requests changes" into "zero
    // implementation, ever" — a real Codex PR finding on this task
    // (src/orchestrator/phases/implement.ts). The retained review-entry
    // backstop in code-review.ts is unaffected and keeps blocking the
    // first review round for cap=0, matching pre-relocation behavior.
    const codeReviewCheck = evaluateCodeReviewLoop(entryTasks, getMaxReviewLoops(entryTasks));
    if (codeReviewCheck.count > 0 && codeReviewCheck.blocked) {
        warn(codeReviewCheck.reason);
        autoBlockPhase(taskIds, 'code_review', codeReviewCheck.count, codeReviewCheck.reason);
        process.exit(2);
    }

    // Only commit task artifacts to base on the FIRST implement-phase call.
    // On the first call the worktree doesn't exist yet, and the commit puts
    // the scaffold onto base so the new worktree inherits it via branch
    // creation in `ensureBranch`. On subsequent calls (reroutes,
    // code-review-driven iteration cycles) the worktree already exists, and
    // re-committing the latest REPO_ROOT snapshot to base creates divergent
    // commits that fight with the task branch's evolved state at PR-merge
    // time. Worktree-mode tasks with a recorded branch are post-first-implement;
    // skip the commit. Legacy worktree:false tasks always run it.
    const primaryStatus = readStatus(taskIds[0]);
    const worktreeAlreadyCreated = primaryStatus.worktree === true && Boolean(primaryStatus.branch);
    if (!worktreeAlreadyCreated) {
        commitTaskArtifactsToBase(taskIds, TASK_ARTIFACT_FILES);
        const scaffoldBase = getBaseBranch(taskIds);
        const unpushedScaffold = hasUnpushedScaffoldCommits(scaffoldBase, process.cwd());
        const hint = scaffoldCommitHint(scaffoldBase, unpushedScaffold);
        if (hint) info(hint);
    }
    ensureBranch(taskIds, { force });

    // A legacy non-worktree task can switch branches in the same directory.
    // Validate the same checkout that supplies Affected Files to the change gate.
    const manifests = readSpecManifestSnapshots(taskIds);
    const manifestFailures = [...manifests].flatMap(([taskId, { issues }]) => issues.length > 0 ? [{ taskId, issues }] : []);
    checkImplementManifest(taskIds, manifestFailures, force);
    const tasks: TaskContext[] = taskIds.map(taskId => {
        const status = readStatus(taskId);
        const codeReview = status.phases.code_review;
        const loop = currentLoopReviewRounds(codeReview);
        const verdict = status.phases.spec_review?.verdict;
        return {
            taskId,
            title: status.title ?? '(untitled)',
            specReviewVerdict: isVerdict(verdict) ? verdict : '',
            iterations: loop,
            iterations_current_loop: loop,
            iterations_total: codeReview?.iterations_total ?? codeReview?.iterations ?? 0,
            rerouteCount: status.phases.implement?.reroute_count ?? 0,
            status,
        };
    });
    const snapshot: PipelineState = { ...state, tasks, tier: detectTier(tasks.map(task => task.status)) };
    const activeCwd = getActiveCwd(taskIds);
    const baseBranch = getBaseBranch(taskIds);
    const affected = getAffectedFiles(baseBranch, activeCwd);
    if (!affected.ok) {
        warn(`Could not compute the committed diff vs ${baseBranch} (${affected.stderr || 'unknown error'}); the full check matrix applies.`);
    }
    const affectedFiles = affected.ok ? affected.files : null;
    const isRevision = shouldUseImplementRevision(tasks);
    const isRerouted = tasks.some(t => t.status.phases.implement?.rerouted === true);
    const wasImplementInProgress = tasks.some(t => t.status.phases.implement?.status === 'in_progress');
    const phaseLabel = isRevision ? ', revision' : isRerouted ? ', reroute (spec amended)' : '';
    const backend = agentBackendFor('implementer', roleAssignmentFor(snapshot.provider));
    const resumeId = implementSessionFromSnapshot(tasks, backend.id);
    info(`Phase: implement (${backend.displayName}${snapshot.isBundle ? ' bundle' : ''}${phaseLabel})`);
    for (const t of tasks) taskPhase(t.taskId, 'implement', 'in_progress');

    const latestImplementBlocks = tasks.map(({ status }) =>
        status.escalations?.filter(entry => entry.phase === 'implement').at(-1),
    );
    const resumesUsageLimit = backend.id === 'codex' && tasks.every(({ status }, index) => {
        const phaseStatus = status.phases.implement?.status;
        return latestImplementBlocks[index]?.usage_limit === true && (phaseStatus === 'blocked' || phaseStatus === 'in_progress');
    });
    const isParkResume = resumeId !== null && !isRevision && !isRerouted &&
        (resumesUsageLimit || (RESUMES_PARKED_IMPLEMENT[snapshot.provider] && tasks.some(t => t.status.phases.implement?.status === 'blocked')));
    const isResume = resumeId !== null && !isRevision && !isRerouted && wasImplementInProgress;
    // Only pass a resumeId when we're deliberately continuing an implement session.
    // A stored codex session from spec_review (full-tier tasks) must not bleed into
    // implement: that session's project root is REPO_ROOT, not the worktree, so Codex
    // file ops would land in the wrong tree.
    const shouldResume = isRevision || isRerouted || isResume || isParkResume;
    const storedResumeId = shouldResume ? resumeId : null;
    const launchResumeId = backend.id === 'codex' ? codexLaunchResumeId(storedResumeId, interactive) : storedResumeId;
    const isInteractiveContinuation = interactive && resumesUsageLimit && resumeId !== null;
    let implementPrompt = isRevision
        ? promptImplementRevisions(snapshot, affectedFiles, baseBranch)
        : isRerouted
            ? promptImplementReroute(snapshot, launchResumeId !== null, affectedFiles, baseBranch, isInteractiveContinuation)
            : isParkResume
                ? promptImplementParkResume(snapshot, affectedFiles, baseBranch)
                : isResume
                    ? promptImplementResume(snapshot)
                    : promptImplement(snapshot, 'fresh', affectedFiles, baseBranch);
    if (isInteractiveContinuation && (isRevision || isRerouted)) {
        implementPrompt = promptImplementParkResume(snapshot, affectedFiles, baseBranch, implementPrompt);
    }
    const gated: ChangeGateTask[] = [];
    if (!isRevision) {
        for (const { taskId, status } of tasks) {
            const manifest = manifests.get(taskId)!;
            if (manifest.issues.length > 0) {
                warnManifestOnce(`Change gate skipped for ${taskId}: its spec's Affected Files has manifest problems and --force is set.`);
                continue;
            }
            if (isRerouted && (status.phases.implement as { reroute_exempt?: unknown } | undefined)?.reroute_exempt === true) continue;
            const affected = manifest.files
                .map(entry => path.posix.normalize(entry))
                .filter(entry => !isChangeGateIgnoredPath(entry, taskIds));
            if (affected.length > 0) gated.push({ taskId, affected });
        }
    }
    const preSessionHead = backend.id === 'codex' || (isRerouted && gated.length > 0)
        ? resolveCommit('HEAD', activeCwd) : null;
    const interruptedRanges = (isRevision || isRerouted) && resumesUsageLimit && resumeId && preSessionHead
        ? usageLimitContinuationRanges(tasks, latestImplementBlocks, resumeId, activeCwd, preSessionHead)
        : null;
    const implementAttempt = backend.id === 'codex' && preSessionHead
        ? { cwd: activeCwd, startHead: preSessionHead, interruptedRanges: interruptedRanges ?? [] }
        : undefined;
    const result = await backend.run({ role: 'implementer', phase: 'implement', tasks, prompt: implementPrompt, interactive: interactive, resumeId: launchResumeId, metricsContext: {
            taskId: taskIds.join('+'),
            phase: 'implement',
            iteration: tasks[0].iterations_current_loop,
            activeCwd,
        }, cwd: activeCwd, wrapForResume: !isRerouted });

    if (result.usageLimit && result.failureMessage && !implementPhaseComplete(taskIds)) {
        throw usageLimitError('implement', result.failureMessage, result.sessionId ?? launchResumeId, implementAttempt);
    }

    if (!isRevision) {
        enforceImplementChangeGate({
            tasks, taskIds, gated, pass: isRerouted ? 'reroute' : 'first', activeCwd, baseBranch,
            preSessionHead, interruptedRanges: interruptedRanges ?? [], backendName: backend.displayName, result,
        });
    }

    if (isRevision) {
        const continued = interruptedRanges && preSessionHead
            ? collectContinuedImplementChanges(activeCwd, preSessionHead, interruptedRanges)
            : null;
        const dirtyResult = continued?.ok ? null : gitSafeAtRaw(activeCwd, 'status', '--porcelain=v1', '-uall');
        const changedPaths = continued?.ok ? continued.paths
            : dirtyResult?.ok
                ? withoutCanonNodeModulesLinks(parsePorcelainEntries(dirtyResult.stdout), activeCwd).flatMap(entry => entry.paths)
                : null;
        if (changedPaths && !changedPaths.some(isMeaningfulRevisionChange)) {
            warn('');
            warn(`⚠️  ${backend.displayName} revision iteration produced no source-file changes.`);
            warn(`    This is the resumed-session hallucination signature: ${backend.displayName} believed`);
            warn('    the work was already done from a prior round and skipped re-editing.');
            warn(`    Dropping the stored ${backend.displayName} session so the next run starts fresh.`);
            warn('');
            for (const taskId of taskIds) {
                const s = readStatus(taskId);
                if (s.sessions) {
                    clearSessionPair(s, 'implementer');
                    writeStatus(taskId, s);
                }
            }
            const report = result.failureMessage
                ? ` ${backend.displayName} reported: ${endSentence(result.failureMessage)}`
                : '';
            if (report) warn(report.trim());
            autoBlockPhase(taskIds, 'implement', tasks[0].iterations_current_loop + 1,
                `Revision iteration produced no source-file diff — ${backend.displayName} resumed-session hallucination signature. Stored session cleared. Re-run pipeline for a fresh attempt, or apply the fix inline.${report}`);
            process.exit(2);
        }
    }

    return {
        agent: result.backend, sessionId: result.sessionId, exitCode: result.exitCode,
        ...(result.failureMessage ? { failureMessage: result.failureMessage } : {}),
        ...(implementAttempt ? { implementAttempt } : {}),
    };
}
