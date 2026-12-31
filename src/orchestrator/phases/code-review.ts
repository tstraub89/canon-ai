import { rolesOf, effectiveTestFindings, requireCodeReviewSection } from '../policy.js';
import { AgentSessionError, endSentence, isAgentSessionError, usageLimitError } from '../agents/errors.js';
import fs from 'node:fs';
import path from 'node:path';

import { info, setExitReason, warn } from '../cli.js';
import { getAffectedFiles, getBaseBranch, getScopedDiff, getScopedDiffInRange, getPathsInRange, getDeltaLineStats, resolveCommit, resolveMergeBase, isAncestorCommit, verifyBranch } from '../git.js';
import { getEffectiveSize, getMaxReviewLoops } from '../policy.js';
import { agentBackendById, agentBackendFor, promptArgFor, type AgentRunResult } from '../agents/backend.js';
import { getActiveCwd, PIPELINE_TELEMETRY_FILES } from '../worktree.js';
import { autoBlockPhase, readStatus, taskDirFor } from '../state.js';
import { evaluateCodeReviewLoop } from '../review-loop.js';
import { buildAdmittedAllowlist, classifyPreflightBlockers, isTemplateUnfilled, verifyBaseDriftFromData, verifyHandoffAgainstDiff } from '../validation.js';
import type { AffectedFilesAllowlist, ClassifiedBlocker } from '../validation.js';
import type { PipelineState, PhaseRunResult, TaskContext } from '../types.js';
import { promptAnchoredReview, promptCodeReview, promptColdReviewClaude, resolveCodeReviewRound, pinsReviewRound, coldLensLabel, type ColdLensInput, type ColdReviewRange, type PinnedReviewRound } from '../prompts/index.js';
import { findColdCodexArchiveForRound, hasMalformedColdCodexArchive, hasConflictingRoundRecords, writeColdCodexArchive, writeRoundRecord } from '../review-archive.js';
import { AGENT_BACKENDS, resolveCodeReviewScope, type AgentBackendId } from '../../lib/pipeline-policy.js';
import { taskPhase, taskPhasePreflightRejected } from '../../task/index.js';

// Leave headroom below Linux's 131,072-byte limit on one argument.
export const CODE_REVIEW_PROMPT_BYTE_BUDGET = 100_000;

const ANCHORED_MARKER = /^(STAGE_1|AC_TABLE|STAGE_1_GAPS|STAGE_2_FINDINGS|OVERALL_SIGNAL):[ \t]*(.*)$/;
const COLD_MARKER = /^(COLD_FINDINGS|COLD_OVERALL_SIGNAL):[ \t]*(.*)$/;
const TABLE_SEPARATOR = /^\|[\s:|-]+$/;
const ANCHORED_FINDING_TAG = /^\[(?:correctness bug|risk\/guardrail|optional cleanup\/nit|spec gap)\]/i;
const COLD_FINDING_TAG = /^\[(?:correctness bug|race condition|lifecycle issue|consistency gap|security risk|code quality|test integrity)\]/i;
export const EMPTY_LENS_ITEM = /^(?:none(?:\s+found)?|n\s*[/.]?\s*a|not\s+applicable|no\s+(?:findings|gaps|issues)(?:\s+found)?)$/i;
export const LENS_LIST_MARKER = /^(?:[-*+•]|\d+[.)])(?:\s+|$)/;
const STAGE_2_NOT_RUN = /^(?:stage\s+2\s+(?:did|was)\s+not\s+run|not\s+run)(?:\s*(?:\(\s*stage\s+1\s+failed\s*\)|[—–-]\s*stage\s+1\s+failed))?$/i;

export function readLensSections(text: string, marker: RegExp, options: { preserveIndent?: boolean } = {}): Map<string, string[]> | null {
    const sections = new Map<string, string[]>();
    let section: string[] | undefined;
    for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        if (line.startsWith('```') || line.startsWith('~~~')) continue;
        const match = marker.exec(line);
        if (match) {
            if (sections.has(match[1])) return null;
            section = [match[2]];
            sections.set(match[1], section);
        } else {
            section?.push(options.preserveIndent ? raw.trimEnd() : line);
        }
    }
    return sections;
}

function lensFindingsState(lines: readonly string[] = [], category?: RegExp): 'listed' | 'none' | 'invalid' {
    const items = lines.map(line => line
        .replace(LENS_LIST_MARKER, '')
        .replace(/^[\s`*_(]+|[\s`*_().,;:!?…]+$/g, '')).filter(Boolean);
    if (items.length > 0 && items.every(item => EMPTY_LENS_ITEM.test(item))) return 'none';
    const hasFinding = items.some(item => category
        ? category.test(item)
        : /[\p{L}\p{N}]/u.test(item) && !EMPTY_LENS_ITEM.test(item));
    return hasFinding ? 'listed' : 'invalid';
}

function isStage2NotRun(lines: readonly string[]): boolean {
    const statements = lines.filter(Boolean);
    return statements.length === 1 && STAGE_2_NOT_RUN.test(statements[0]
        .replace(LENS_LIST_MARKER, '')
        .replace(/^[\s`*_]+|[\s`*_.!?…]+$/g, ''));
}

export function isValidAnchoredLensReturn(text: string, carryTestGaps: boolean): boolean {
    const sections = readLensSections(text, ANCHORED_MARKER);
    if (!sections) return false;
    const stage = sections.get('STAGE_1')?.[0]?.toLowerCase();
    const signal = sections.get('OVERALL_SIGNAL')?.[0]?.toLowerCase();
    const gaps = sections.get('STAGE_1_GAPS');
    const table = sections.get('AC_TABLE') ?? [];
    const hasDataRow = table.some((line, i) => {
        if (!line.startsWith('|') || TABLE_SEPARATOR.test(line) || TABLE_SEPARATOR.test(table[i + 1] ?? '')) return false;
        const cells = line.slice(1).split('|');
        const ac = cells[0].trim();
        return ac !== '' && ac.toUpperCase() !== 'AC' && cells.length >= 3;
    });
    if (!hasDataRow || !gaps || (signal !== 'approve' && signal !== 'changes_requested')) return false;
    const stage2 = sections.get('STAGE_2_FINDINGS');
    if (stage === 'pass') return lensFindingsState(stage2, ANCHORED_FINDING_TAG) !== 'invalid';
    if (stage !== 'fail' || signal !== 'changes_requested' || lensFindingsState(gaps) !== 'listed') return false;
    if (stage2 === undefined) return true;
    return carryTestGaps && (isStage2NotRun(stage2) || lensFindingsState(stage2, ANCHORED_FINDING_TAG) !== 'invalid');
}

export function isValidColdLensReturn(text: string): boolean {
    const sections = readLensSections(text, COLD_MARKER);
    const signal = sections?.get('COLD_OVERALL_SIGNAL')?.[0]?.toLowerCase();
    const findings = lensFindingsState(sections?.get('COLD_FINDINGS'), COLD_FINDING_TAG);
    return signal === 'approve' ? findings !== 'invalid' : signal === 'changes_requested' && findings === 'listed';
}

export function oversizedPromptError(label: string, bytes: number, taskIds: readonly string[], agent: AgentBackendId): AgentSessionError {
    return new AgentSessionError({
        agent, kind: 'exit_code',
        reason: `The ${label} prompt is ${bytes} bytes, over canon's ${CODE_REVIEW_PROMPT_BYTE_BUDGET}-byte prompt budget for task(s) ${taskIds.join(', ')}. No agent was launched for it.`,
    });
}

export type LensAttempt = Pick<AgentRunResult, 'exitCode' | 'text' | 'failureMessage' | 'usageLimit'>;

export async function runValidatedLens(
    label: string, agent: AgentBackendId, invoke: () => Promise<LensAttempt>, validate: (text: string) => boolean, artifactName = 'review.md',
): Promise<string> {
    for (let attempt = 0; attempt < 2; attempt++) {
        const result = await invoke();
        if (result.usageLimit && result.failureMessage) {
            throw new AgentSessionError({
                agent, kind: 'usage_limit', exitCode: result.exitCode, failureMessage: result.failureMessage,
                reason: `Usage limit: ${result.failureMessage}`,
            });
        }
        if (result.exitCode !== 0) {
            throw new AgentSessionError({
                agent, kind: 'exit_code', exitCode: result.exitCode, failureMessage: result.failureMessage,
                reason: `The session exited with status ${result.exitCode ?? 'unknown'}.${result.failureMessage ? ` ${endSentence(result.failureMessage)}` : ''}`,
            });
        }
        if (result.text && validate(result.text)) return result.text;
        if (attempt === 0) warn(`The ${label} lens returned an invalid or empty response. Retrying once.`);
    }
    throw new AgentSessionError({
        agent, kind: 'exit_code',
        reason: `It returned an invalid or empty response twice. No ${artifactName} round was written.`,
    });
}

export async function runNamedLens(label: string, backendId: AgentBackendId, run: () => Promise<string>, phaseLabel = 'code-review'): Promise<string> {
    try {
        return await run();
    } catch (error) {
        if (isAgentSessionError(error)) {
            throw new AgentSessionError({
                agent: error.agent, kind: error.kind, exitCode: error.exitCode, signal: error.signal,
                sessionId: error.sessionId, failureMessage: error.failureMessage,
                reason: `The ${label} ${phaseLabel} lens failed. ${error.reason}`,
            });
        }
        throw new AgentSessionError({
            agent: backendId, kind: 'exit_code',
            reason: `The ${label} ${phaseLabel} lens failed. ${error instanceof Error ? error.message : String(error)}`,
        });
    }
}

function writeAgyFindings(dir: string, findings: string): void {
    const files = fs.readdirSync(dir);
    let last = 0;
    for (const file of files) {
        const match = /^review-cold-agy-run-(\d+)\.md$/.exec(file);
        if (match) last = Math.max(last, Number(match[1]));
    }
    fs.writeFileSync(path.join(dir, `review-cold-agy-run-${last + 1}.md`), findings, 'utf8');
    fs.writeFileSync(path.join(dir, 'review-cold-agy.md'), findings, 'utf8');
}

export type PreflightRoute = 'implement' | 'auto_block';

export type PreflightFailure = {
    taskId: string;
    classified: ClassifiedBlocker[];
};

/** The same scope matcher is used before and after the foreman, including directory entries. */
export function findUnjudgedFullSendFilesFromData(
    changedFiles: readonly string[],
    allowlist: AffectedFilesAllowlist,
    taskIds: readonly string[],
    verdicts: readonly (string | null)[],
): string[] {
    if (isFullSendScopeCheckExempt(verdicts)) return [];
    return verifyBaseDriftFromData(changedFiles, allowlist.paths, taskIds, allowlist.prefixes);
}

export function isFullSendScopeCheckExempt(verdicts: readonly (string | null)[]): boolean {
    // A bundle reroutes together. One changes_requested (or its legacy alias)
    // prevents an unamended file from advancing to QA; the next review checks
    // every still-out-of-scope file again. A spec_gap blocks at its own gate.
    return verdicts.some(verdict =>
        verdict === 'changes_requested' || verdict === 'needs_re_review' || verdict === 'spec_gap');
}

export function scopeUnverifiedReason(
    context: string, taskIds: readonly string[], baseBranch: string, stderr: string, verdictNote = '',
): string {
    return `${context} could not verify scope for ${taskIds.join(', ')}: ` +
        `the committed diff against base branch '${baseBranch}' could not be read.\n` +
        `Git error: ${stderr || 'unknown error'}\n` +
        `Check that the task's base branch exists and shares history with HEAD; resolve the git error above.` +
        `${verdictNote}\n` +
        `Then re-run \`canon run ${taskIds.join(' ')}\`.`;
}

export function fullSendScopeBlockReason(
    taskIds: readonly string[], files: readonly string[], recordedVerdicts: readonly string[],
): string {
    const verdictNote = recordedVerdicts.length > 0
        ? ` Recorded code-review verdict(s): ${recordedVerdicts.join(', ')}; inspect the review before resuming.`
        : '';
    return `Full-send code review left out-of-scope files unjudged: ${files.join(', ')}. ` +
        `Add them to a task spec's ### Affected Files table, then re-run \`canon run ${taskIds.join(' ')}\`; ` +
        `or reroute with a note telling the implementer to remove them.${verdictNote}`;
}

export type CodeReviewPhaseDeps = {
    agentBackendFor: typeof agentBackendFor;
    agentBackendById: typeof agentBackendById;
    verifyBranch: typeof verifyBranch;
    getBaseBranch: typeof getBaseBranch;
    getActiveCwd: typeof getActiveCwd;
    getAffectedFiles: typeof getAffectedFiles;
    verifyHandoffAgainstDiff: typeof verifyHandoffAgainstDiff;
    getScopedDiff: typeof getScopedDiff;
    getScopedDiffInRange: typeof getScopedDiffInRange;
    getPathsInRange: typeof getPathsInRange;
    getDeltaLineStats: typeof getDeltaLineStats;
    resolveCommit: typeof resolveCommit;
    resolveMergeBase: typeof resolveMergeBase;
    isAncestorCommit: typeof isAncestorCommit;
    getEffectiveSize: typeof getEffectiveSize;
    findColdCodexArchiveForRound: typeof findColdCodexArchiveForRound;
    hasMalformedColdCodexArchive: typeof hasMalformedColdCodexArchive;
    writeColdCodexArchive: typeof writeColdCodexArchive;
    writeRoundRecord: typeof writeRoundRecord;
    hasConflictingRoundRecords: typeof hasConflictingRoundRecords;
    getMaxReviewLoops: typeof getMaxReviewLoops;
    requireCodeReviewSection?: typeof requireCodeReviewSection;
};

const defaultDeps: CodeReviewPhaseDeps = {
    agentBackendFor,
    agentBackendById,
    verifyBranch,
    getBaseBranch,
    getActiveCwd,
    getAffectedFiles,
    verifyHandoffAgainstDiff,
    getScopedDiff,
    getScopedDiffInRange,
    getPathsInRange,
    getDeltaLineStats,
    resolveCommit,
    resolveMergeBase,
    isAncestorCommit,
    getEffectiveSize,
    findColdCodexArchiveForRound,
    hasMalformedColdCodexArchive,
    writeColdCodexArchive,
    writeRoundRecord,
    hasConflictingRoundRecords,
    getMaxReviewLoops,
    requireCodeReviewSection,
};

export function determinePreflightRoute(failures: readonly PreflightFailure[]): PreflightRoute {
    const allClassified = failures.flatMap(failure => failure.classified);
    const hasFixable = allClassified.some(blocker => blocker.bucket === 'format' || blocker.bucket === 'regression');
    return hasFixable ? 'implement' : 'auto_block';
}

function bullets(issues: readonly ClassifiedBlocker[]): string {
    return issues.map(issue => `- ${issue.message}`).join('\n');
}

export function buildPreflightReviewBlock(classified: readonly ClassifiedBlocker[], route: PreflightRoute): string {
    const formatIssues = classified.filter(issue => issue.bucket === 'format');
    const regressionIssues = classified.filter(issue => issue.bucket === 'regression');
    const blockedIssues = classified.filter(issue => issue.bucket === 'blocked');
    const sections: string[] = [
        '## Validation Gate',
        '',
        '## Pre-Flight Rejection',
        '',
    ];

    if (route === 'auto_block') {
        sections.push(
            '**HALTED — infrastructure unavailable before full review:**',
            '',
            '### Human triage required',
            '',
            bullets(blockedIssues),
            '',
            'Infrastructure was unavailable, so the required check status is unknown. Re-implementing cannot resolve this. Triage the infrastructure, update the Validation Outcomes rows once the checks can run, reset `phases.code_review.status` to `pending`, and re-run the pipeline.',
        );
        return `${sections.join('\n')}\n`;
    }

    sections.push('**BLOCKED — pre-flight rejected before full review:**', '');
    if (formatIssues.length > 0) {
        sections.push(
            '### Fix the handoff',
            '',
            bullets(formatIssues),
            '',
            'Fix the handoff structure called out above, then resubmit.',
            '',
        );
    }
    if (regressionIssues.length > 0) {
        sections.push(
            '### Fix the code',
            '',
            bullets(regressionIssues),
            '',
            'You broke one or more required checks. Fix the regression, re-run the failing check, and update the Validation Outcomes row. Use `Fail – unrelated` only when the failure is genuinely outside your changed files and the Notes cite a specific file/line reference outside your diff.',
            '',
        );
    }
    if (blockedIssues.length > 0) {
        sections.push(
            '### Infra note (address the above first)',
            '',
            bullets(blockedIssues),
            '',
            'Address the fixable items above first; blocked rows will be re-evaluated on the next pre-flight.',
            '',
        );
    }
    sections.push(
        '## Verdict',
        '',
        '- [x] **Changes requested** — address the items above and resubmit.',
    );
    return `${sections.join('\n')}\n`;
}

function siblingBullets(siblingTaskIds: readonly string[]): string {
    return siblingTaskIds.map(taskId => `- \`${taskId}\` — see \`tasks/${taskId}/review.md\``).join('\n');
}

export function buildCleanTaskReviewStub(
    taskId: string,
    siblingTaskIds: readonly string[],
    route: PreflightRoute,
    appendHeadingN: number | null,
): string {
    const siblings = siblingBullets(siblingTaskIds);
    if (route === 'auto_block') {
        const heading = appendHeadingN === null
            ? '## Bundle Pre-Flight Halt'
            : `## Bundle Pre-Flight Halt (round ${appendHeadingN}) — sibling infrastructure unavailable`;
        const sections = [
            ...(appendHeadingN === null ? [`# Code Review: ${taskId}`, ''] : []),
            heading,
            '',
            'This task is part of a bundle whose handoff pre-flight found only infrastructure-blocked validation rows. The required checks could not run, so no code review ran and re-implementation cannot resolve it.',
            '',
            'This task itself had no per-task pre-flight findings — the halt was triggered by sibling task(s) in the bundle:',
            '',
            siblings,
            '',
            'Human triage required: restore the infrastructure, update the affected sibling\'s `handoff.md` Validation Outcomes rows, set `phases.code_review.status = "pending"` for all bundle tasks, and re-run the pipeline.',
        ];
        return `${sections.join('\n')}\n`;
    }

    const heading = appendHeadingN === null
        ? '## Bundle Pre-Flight Rejection'
        : `## Bundle Pre-Flight Rejection (round ${appendHeadingN}) — sibling task(s) failed`;
    const sections = [
        ...(appendHeadingN === null ? [`# Code Review: ${taskId}`, ''] : []),
        heading,
        '',
        'This task is part of a bundle whose handoff failed orchestrator pre-flight validation. No code review ran for the bundle.',
        '',
        'This task itself had no per-task pre-flight findings — the rejection was triggered by sibling task(s) in the bundle:',
        '',
        siblings,
    ];

    if (appendHeadingN === null) {
        sections.push(
            '',
            '## Verdict',
            '',
            '- [x] **Changes requested** — fix the sibling task(s) above and resubmit handoff.',
        );
    }

    return `${sections.join('\n')}\n`;
}

export function writePreflightReviewArtifacts(
    tasks: readonly Pick<TaskContext, 'taskId' | 'status'>[],
    preflightFailed: readonly PreflightFailure[],
    route: PreflightRoute,
): boolean {
    if (preflightFailed.length === 0) return false;

    const failuresByTask = new Map(preflightFailed.map(failure => [failure.taskId, failure]));
    const siblingTaskIds = preflightFailed.map(failure => failure.taskId);
    for (const t of tasks) {
        // taskDirFor honors CANON_TASKS_DIR_OVERRIDE; required to keep the
        // pre-flight write path consistent with bundleHasRealPriorReview's
        // read path in prompts/index.ts.
        const reviewPath = path.join(taskDirFor(t.taskId), 'review.md');
        let existing = '';
        try { existing = fs.readFileSync(reviewPath, 'utf8'); } catch { /* missing — first run */ }
        // Accept H2 Stage 1 (template-fill path) or H3 Stage 1 only when a real
        // ## Round N section (digit, not the comment scaffold's literal "Round N") exists.
        const hasH2Stage1 = /^## Stage 1\b/m.test(existing);
        const hasNestedStage1 = /^## Round \d+\b/m.test(existing) && /^### Stage 1\b/m.test(existing);
        const hasPriorRealReview =
            existing.length > 0 && !isTemplateUnfilled(existing) && (hasH2Stage1 || hasNestedStage1);

        const failure = failuresByTask.get(t.taskId);
        if (failure) {
            const blockedBlock = buildPreflightReviewBlock(failure.classified, route);
            const reviewContent = hasPriorRealReview
                ? `${existing.replace(/\s*$/, '')}\n\n---\n\n${blockedBlock}`
                : `# Code Review: ${t.taskId}\n\n${blockedBlock}`;
            fs.writeFileSync(reviewPath, reviewContent, 'utf8');
            continue;
        }

        const currentPreflight = t.status.phases.code_review?.preflight_rejections_current_loop ?? 0;
        const appendHeadingN = hasPriorRealReview ? currentPreflight + 1 : null;
        const stub = buildCleanTaskReviewStub(t.taskId, siblingTaskIds, route, appendHeadingN);
        const reviewContent = hasPriorRealReview
            ? `${existing.replace(/\s*$/, '')}\n\n---\n\n${stub}`
            : stub;
        fs.writeFileSync(reviewPath, reviewContent, 'utf8');
    }

    return true;
}

export async function runCodeReviewPhase(
    state: PipelineState,
    interactive: boolean,
    resumeId: string | null,
    deps: CodeReviewPhaseDeps = defaultDeps,
): Promise<PhaseRunResult> {
    const { tasks } = state;
    const taskIds = tasks.map(t => t.taskId);
    deps.verifyBranch(taskIds);
    const baseBranch = deps.getBaseBranch(taskIds);
    const activeCwd = deps.getActiveCwd(taskIds);
    const maxIter = tasks.reduce((max, t) => Math.max(max, t.iterations_current_loop), 0);
    const codeReviewCheck = evaluateCodeReviewLoop(tasks, deps.getMaxReviewLoops(tasks));
    if (codeReviewCheck.blocked) {
        warn(codeReviewCheck.reason);
        autoBlockPhase(taskIds, 'code_review', codeReviewCheck.count, codeReviewCheck.reason);
        process.exit(2);
    }

    // Pre-flight: reject obviously invalid handoffs without spending an agent session.
    // Classify blockers by who can fix them so a real regression is not framed
    // as a handoff-format problem.
    // Keep this ahead of handoff classification: its "git diff failed:" issue
    // is classified as a format problem and would otherwise reroute to implement.
    const affected = deps.getAffectedFiles(baseBranch, activeCwd);
    if (!affected.ok) {
        const reason = scopeUnverifiedReason('Code review pre-flight', taskIds, baseBranch, affected.stderr);
        warn(reason);
        autoBlockPhase(taskIds, 'code_review', codeReviewCheck.count, reason);
        process.exit(2);
    }
    const changedFiles = new Set(affected.files);
    const bundleIssues = deps.verifyHandoffAgainstDiff(taskIds, baseBranch);
    const preflightFailed: PreflightFailure[] = [];
    for (const t of tasks) {
        // Task-prefixed issues (e.g. "[task-a] handoff→diff: ...") are scoped to
        // their own task — passing all of them to every classifier in a bundle
        // would make clean siblings appear to fail with another task's problem.
        // Bundle-level issues (no leading "[") apply to every task.
        const taskBundleIssues = bundleIssues.filter(issue =>
            !issue.startsWith('[') || issue.startsWith(`[${t.taskId}]`),
        );
        const classified = classifyPreflightBlockers(t.taskId, changedFiles, taskBundleIssues);
        if (classified.length > 0) preflightFailed.push({ taskId: t.taskId, classified });
    }
    if (preflightFailed.length > 0) {
        const route = determinePreflightRoute(preflightFailed);
        warn('Validation pre-flight FAILED — rejecting handoff without code review:');
        for (const { taskId, classified } of preflightFailed) {
            for (const issue of classified) warn(`  [${taskId}:${issue.bucket}] ${issue.message}`);
        }
        writePreflightReviewArtifacts(tasks, preflightFailed, route);

        if (route === 'auto_block') {
            const reason =
                `Code review pre-flight found only blocked validation rows for task(s) ${preflightFailed.map(f => f.taskId).join(', ')}. ` +
                `Infrastructure was unavailable, and re-implementation cannot resolve it. ` +
                `Human triage required. To resume after infrastructure is restored: update the affected ` +
                `handoff.md Validation Outcomes rows, run \`canon task reset-code-review <id>\` for each ` +
                `bundle task that needs recovery, and re-run the pipeline.`;
            warn(reason);
            autoBlockPhase(taskIds, 'code_review', codeReviewCheck.count, reason);
            process.exit(2);
        }

        for (const { taskId } of tasks) {
            // Pre-flight rejection: orchestrator-side handoff validation, not a
            // reviewer round. Use the dedicated helper that bumps
            // changes_requested_total only — counting this as an iteration
            // would cause the next code_review run to receive the round-N
            // prompt, which skips Stage 1 (AC table) under the assumption that
            // round 1 was a real review. In bundle mode, this applies to clean
            // siblings too because the code-review attempt was rejected by the
            // bundle pre-flight before the reviewer ran.
            taskPhasePreflightRejected(taskId, 'code_review');
        }
        return { agent: null, sessionId: null, exitCode: 0 };
    }

    const allowlist = buildAdmittedAllowlist(taskIds, activeCwd);
    const outOfScopeFiles = verifyBaseDriftFromData(
        [...changedFiles], allowlist.paths, taskIds, allowlist.prefixes,
    );
    const scopeFullSend = tasks.every(t => t.status.full_send === true);
    if (outOfScopeFiles.length > 0 && !scopeFullSend) {
        const reason =
            `Code review pre-flight found files outside the spec's Affected Files for ${taskIds.join(', ')}:\n` +
            outOfScopeFiles.map(file => `  ${file}`).join('\n') + '\n' +
            `Add them to the affected task spec's ### Affected Files table in the active checkout, ` +
            `then re-run \`canon run ${taskIds.join(' ')}\`; ` +
            `or reroute with a note telling the implementer to remove them.`;
        warn(reason);
        autoBlockPhase(taskIds, 'code_review', codeReviewCheck.count, reason);
        process.exit(2);
    }

    const headSha = deps.resolveCommit('HEAD', activeCwd);
    if (!headSha) {
        setExitReason(`Cannot start code_review for task(s) ${taskIds.join(', ')}: HEAD does not resolve to a commit.`);
        process.exit(1);
    }

    const delicate = tasks.some(t => t.status.delicate === true);
    const testFindings = effectiveTestFindings((deps.requireCodeReviewSection ?? requireCodeReviewSection)().testFindings, delicate);

    const roles = rolesOf(state);
    const backend = deps.agentBackendFor('reviewer', roles);
    info(`Phase: code_review (${backend.displayName}${state.isBundle ? ' bundle' : ''}, iteration ${maxIter + 1})`);
    info(testFindings.delicateOverride
        ? 'Code review test findings: block (code_review.test_findings is "carry", but a delicate task keeps this run strict)'
        : testFindings.mode === 'carry'
            ? 'Code review test findings: carry (test-only gaps go to QA follow-ups)'
            : 'Code review test findings: block');
    for (const t of tasks) taskPhase(t.taskId, 'code_review', 'in_progress');

    const { isRound1, roundN } = resolveCodeReviewRound(tasks);
    const effectiveSize = deps.getEffectiveSize(tasks);
    const records = !isRound1 && effectiveSize !== 'XL'
        ? tasks.map(t => deps.findColdCodexArchiveForRound(taskDirFor(t.taskId), roundN - 1))
        : [];
    const agreed = records.length === tasks.length && records.every(record =>
        record !== null && record.reviewedSha === records[0]?.reviewedSha);
    const previousRecordsDisagree = records.length === tasks.length &&
        records.every(record => record !== null) && !agreed;
    const previousArchiveMalformed = records.some((record, index) =>
        record === null && deps.hasMalformedColdCodexArchive(taskDirFor(tasks[index].taskId)));
    const previousRecordConflict = records.some((record, index) =>
        record === null && deps.hasConflictingRoundRecords(taskDirFor(tasks[index].taskId), roundN - 1));
    const reviewedSha = agreed ? records[0]?.reviewedSha : undefined;
    const resolved = reviewedSha ? deps.resolveCommit(reviewedSha, activeCwd) : null;
    const prevRecord = reviewedSha ? {
        reviewedSha,
        exists: resolved !== null,
        isAncestor: resolved !== null && deps.isAncestorCommit(reviewedSha, headSha, activeCwd),
        equalsHead: resolved !== null && resolved === headSha,
    } : null;
    const canProbe = prevRecord?.exists === true && prevRecord.isAncestor && !prevRecord.equalsHead;
    const scope = resolveCodeReviewScope({
        isRound1, effectiveSize, delicate, baseBranch, prevRecord, previousArchiveMalformed, previousRecordsDisagree, previousRecordConflict,
        deltaPaths: canProbe ? deps.getPathsInRange(`${reviewedSha}..${headSha}`, activeCwd) : [],
        priorChangeSetPaths: canProbe ? deps.getPathsInRange(`${baseBranch}...${reviewedSha}`, activeCwd) : [],
        deltaFileStats: canProbe && reviewedSha ? deps.getDeltaLineStats(reviewedSha, activeCwd, headSha) : [],
        taskIds, telemetryFiles: PIPELINE_TELEMETRY_FILES,
    });
    const deltaDiff = scope.scope === 'delta'
        ? deps.getScopedDiffInRange(`${scope.base}..${headSha}`, activeCwd)
        : null;

    const coldIds = roles.cold_reviewers;
    const pinned = pinsReviewRound(roles);
    const roundRecord = { round: roundN, reviewedSha: headSha, scope: scope.scope, base: scope.base, reason: scope.reason };
    const metricsContext = { taskId: taskIds.join('+'), phase: 'code_review', iteration: maxIter, activeCwd };
    const coldRequest = { role: 'cold_reviewer', phase: 'code_review', tasks, baseBranch: scope.base, cwd: activeCwd, metricsContext } as const;
    const carryTestGaps = testFindings.mode === 'carry';
    const scopeInfo = { ...scope, deltaDiff };
    const scopedDiff = scope.scope === 'delta' ? null
        : pinned ? deps.getScopedDiffInRange(`${baseBranch}...${headSha}`, activeCwd)
            : deps.getScopedDiff(baseBranch, activeCwd);

    const failAgy = (detail: string): never => {
        throw new AgentSessionError({
            agent: 'agy', kind: 'exit_code',
            reason: `cold-Gemini review could not be obtained for task(s) ${taskIds.join(', ')}: ${detail} The code_review phase has not advanced.`,
        });
    };
    let pin: PinnedReviewRound | null = null;
    let agyRange: ColdReviewRange | undefined;
    if (pinned) {
        const baseSha = scope.scope === 'full' ? deps.resolveMergeBase(baseBranch, headSha, activeCwd) : scope.base;
        if (!baseSha) {
            throw new AgentSessionError({
                agent: backend.id, kind: 'exit_code',
                reason: `Cannot start the pinned code-review round: the merge base of '${baseBranch}' and ${headSha} could not be resolved.`,
                recovery: `Check the base branch and Git history, then re-run \`canon run ${taskIds.join(' ')}\`.`,
            });
        }
        const coldRange = `${baseSha}..${headSha}`;
        pin = { headSha, coldRange };
        if (coldIds.includes('agy')) {
            const files = deps.getPathsInRange(coldRange, activeCwd);
            if (files === null) return failAgy(`the changed-file list for ${coldRange} could not be read.`);
            agyRange = { baseSha, headSha, files };
        }
    }

    const anchoredPrompt = promptAnchoredReview(state, { baseBranch, diff: scopedDiff, scope: scopeInfo, pin, carryTestGaps });
    const lensOptions = { interactive: false, resumeId: null, wrapForResume: false, headlessMode: 'lens' } as const;
    const checkLensBytes = (label: string, id: AgentBackendId, prompt: string) => {
        const bytes = Buffer.byteLength(promptArgFor(id, prompt, lensOptions));
        if (bytes > CODE_REVIEW_PROMPT_BYTE_BUDGET) throw oversizedPromptError(label, bytes, taskIds, id);
    };
    checkLensBytes('anchored lens', backend.id, anchoredPrompt);

    let coldClaudePrompt: string | undefined;
    if (coldIds.includes('claude')) {
        const coldClaudeRange = scope.scope === 'delta' ? `${scope.base}..${headSha}` : `${baseBranch}...${pin?.headSha ?? 'HEAD'}`;
        coldClaudePrompt = promptColdReviewClaude({
            diff: deps.getScopedDiffInRange(coldClaudeRange, activeCwd, 50_000, { excludeTasks: true }),
            coldRange: coldClaudeRange,
            scopeWord: scope.scope === 'delta' ? 'Delta' : 'Full',
            pinned: scope.scope === 'delta' || pinned,
        });
        checkLensBytes('cold-Claude lens', 'claude', coldClaudePrompt);
    }

    const runCold = async (id: AgentBackendId): Promise<string> => {
        const coldBackend = deps.agentBackendById(id);
        if (id === 'claude') {
            return runValidatedLens('cold-Claude', id, async () => {
                const review = await coldBackend.coldReview({
                    ...coldRequest, prompt: coldClaudePrompt, metricAgent: 'claude:code-review-cold',
                });
                return { exitCode: review.success ? 0 : 1, text: review.findings, failureMessage: review.failureMessage, usageLimit: review.usageLimit };
            }, isValidColdLensReturn);
        }
        const review = await coldBackend.coldReview({ ...(id === 'agy' ? { ...coldRequest, range: agyRange } : coldRequest), metricAgent: `${id}:code-review-cold` });
        if (!review.success) {
            if (id === 'agy') return failAgy(review.failureMessage
                ? `agy reported: ${endSentence(review.failureMessage)}`
                : 'agy did not complete a review with findings output. Re-run when agy is available.');
            const subject = `cold-Codex review could not be obtained for task(s) ${taskIds.join(', ')}`;
            if (review.usageLimit && review.failureMessage) {
                throw new AgentSessionError({
                    agent: id, kind: 'usage_limit',
                    reason: `${subject}. The code_review phase has not advanced. Codex reported: ${endSentence(review.failureMessage)}`,
                });
            }
            const detail = review.failureMessage ? `. Codex reported: ${endSentence(review.failureMessage)}`
                : ' (no findings output / spawn error / stall / signal).';
            throw new AgentSessionError({
                agent: id, kind: 'exit_code',
                reason: `${subject}${detail} Re-run when Codex is available — the code_review phase has not advanced.`,
            });
        }
        info(`→ ${coldLensLabel(id)} review (${taskIds.join(', ')}): ${Math.round(review.durationMs / 1000)}s`);
        return review.findings;
    };

    const settled = await Promise.allSettled([
        runNamedLens('anchored', backend.id, () => runValidatedLens('anchored', backend.id, () => backend.run({
            ...lensOptions, role: 'reviewer', phase: 'code_review', tasks, prompt: anchoredPrompt,
            metricAgent: `${backend.id}:code-review-anchored`, cwd: activeCwd, metricsContext,
        }), text => isValidAnchoredLensReturn(text, carryTestGaps))),
        ...coldIds.map(id => runNamedLens(coldLensLabel(id), id, () => runCold(id))),
    ]);
    const failures = settled.flatMap(result => result.status === 'rejected' ? [result.reason as unknown] : []);
    if (failures.length > 0) {
        throw failures.find(error => isAgentSessionError(error) && error.kind === 'usage_limit') ?? failures[0];
    }
    if (pin) {
        const currentHead = deps.resolveCommit('HEAD', activeCwd);
        if (currentHead !== pin.headSha) {
            throw new AgentSessionError({
                agent: backend.id, kind: 'exit_code',
                reason: `HEAD moved during the pinned code-review round from ${pin.headSha} to ${currentHead ?? 'an unresolvable commit'}. No review evidence was published.`,
                recovery: `Check the checkout's HEAD, then re-run \`canon run ${taskIds.join(' ')}\`.`,
            });
        }
    }

    const [anchoredFindings, ...coldReturns] = settled.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
    const coldLenses: ColdLensInput[] = coldIds.map((id, index) => ({
        backend: id, label: coldLensLabel(id), findings: coldReturns[index],
        range: id === 'agy' ? pin?.coldRange : undefined,
    }));
    const codexFindings = coldLenses.find(lens => lens.backend === 'codex')?.findings;

    // No evidence for this round is published until all lens calls validate.
    for (const id of taskIds) {
        const dir = taskDirFor(id);
        fs.writeFileSync(path.join(dir, 'review-anchored.md'), anchoredFindings, 'utf8');
        for (const lens of coldLenses) {
            if (lens.backend === 'agy') writeAgyFindings(dir, lens.findings ?? '');
            else fs.writeFileSync(path.join(dir, `review-cold-${lens.backend}.md`), lens.findings ?? '', 'utf8');
        }
        for (const backendId of AGENT_BACKENDS) {
            if (!coldIds.includes(backendId)) fs.rmSync(path.join(dir, `review-cold-${backendId}.md`), { force: true });
        }
        if (codexFindings !== undefined) deps.writeColdCodexArchive(dir, roundRecord, codexFindings);
        else deps.writeRoundRecord(dir, roundRecord);
    }

    const reviewResumeId = maxIter > 0 ? resumeId : null;
    const renderForeman = (evidence: 'inline' | 'by_path'): string => promptCodeReview(
        state, baseBranch, scopedDiff, coldLenses, scopeInfo,
        outOfScopeFiles, pin, carryTestGaps, anchoredFindings, evidence,
    );
    const foremanBytes = (prompt: string): number => Math.max(
        Buffer.byteLength(promptArgFor(backend.id, prompt, { interactive, resumeId: reviewResumeId })),
        // A stale Claude session can fall back to a fresh invocation with startup text restored.
        Buffer.byteLength(promptArgFor(backend.id, prompt, { interactive, resumeId: null })),
    );
    let prompt = renderForeman('inline');
    if (foremanBytes(prompt) > CODE_REVIEW_PROMPT_BYTE_BUDGET) prompt = renderForeman('by_path');
    const bytes = foremanBytes(prompt);
    if (bytes > CODE_REVIEW_PROMPT_BYTE_BUDGET) throw oversizedPromptError('code_review foreman', bytes, taskIds, backend.id);
    const result = await backend.run({
        role: 'reviewer', phase: 'code_review', tasks, prompt, interactive,
        resumeId: reviewResumeId, metricsContext, cwd: activeCwd,
    });

    if (result.usageLimit && result.failureMessage) {
        const statuses = taskIds.map(id => readStatus(id).phases.code_review?.status);
        if (!statuses.includes('blocked') && statuses.some(status => status !== 'done')) {
            throw usageLimitError('code_review', result.failureMessage, result.sessionId ?? reviewResumeId);
        }
    }

    if (result.exitCode === 0) {
        for (const t of tasks) {
            if (readStatus(t.taskId).phases.code_review?.status === 'blocked') continue;
            // Read from the same active task directory that the foreman just wrote.
            const reviewPath = path.join(taskDirFor(t.taskId), 'review.md');
            let reviewContent: string | null = null;
            try { reviewContent = fs.readFileSync(reviewPath, 'utf8'); } catch { /* missing */ }
            if (isTemplateUnfilled(reviewContent)) {
                warn(`[${t.taskId}] review.md is still the template after code_review run — the foreman did not write it. Resetting to pending for retry.`);
                taskPhase(t.taskId, 'code_review', 'pending');
            }
        }
    }

    return { agent: result.backend, sessionId: result.sessionId, exitCode: result.exitCode, failureMessage: result.failureMessage, usageLimit: result.usageLimit };
}
