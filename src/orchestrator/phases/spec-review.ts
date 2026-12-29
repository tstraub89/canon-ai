import { roleAssignmentFor, type Provider } from '../policy.js';
import fs from 'node:fs';
import path from 'node:path';

import { info, warn } from '../cli.js';
import { getMaxReviewLoops, isPlanCombined } from '../policy.js';
import { agentBackendFor } from '../agents/backend.js';
import { codexLaunchResumeId } from '../agents/codex.js';
import { usageLimitError } from '../agents/errors.js';
import { autoBlockPhase, readStatus, resolveTaskCwd, taskDirFor, writeStatus } from '../state.js';
import type { PipelineState, PhaseRunResult, SpecReviewCounterFields, SpecReviewCounterSnapshot } from '../types.js';
import { promptSpecReview } from '../prompts/index.js';
import { extractCheckedVerdict, isTemplateUnfilled } from '../validation.js';
import { getActiveCwd } from '../worktree.js';
import { evaluateSpecReviewLoop } from '../review-loop.js';
import { taskPhase } from '../../task/index.js';

const RESUMED_REVIEW_IS_RE_REVIEW: Record<Provider, boolean> = { mixed: true, claude: false, gemini: true };

export function autoBlockSpecReview(taskIds: string[], iterationCount: number, reason: string): void {
    autoBlockPhase(taskIds, 'spec_review', iterationCount, reason);
}

// The phase gate (checkPhaseGate) requires spec-review.md to carry a checked
// verdict matching the one being recorded. Fast tier skips Codex spec review —
// the human's conversational approval IS the verdict — so record it in the
// artifact before advancing, rather than bypassing the gate. No-op when the
// operator already recorded a verdict; a missing artifact is left for the
// gate to report.
function recordFastTierSpecApproval(taskId: string, reviewer: string): void {
    const artifactPath = path.join(taskDirFor(taskId), 'spec-review.md');
    let content: string;
    try {
        content = fs.readFileSync(artifactPath, 'utf8');
    } catch {
        return;
    }
    if (extractCheckedVerdict(content)) return;
    const checked = content.replace(/^- \[ \] (\*\*Approved\*\*)/m, '- [x] $1');
    const note = `\n> Fast tier: ${reviewer} spec review skipped — human conversational spec approval recorded by the orchestrator.\n`;
    fs.writeFileSync(
        artifactPath,
        (checked !== content
            ? checked
            : `${content}\n## Verdict\n\n- [x] **Approved** — fast tier human approval\n`) + note,
    );
}

const SPEC_REVIEW_COUNTER_FIELDS = [
    'verdict', 'iterations', 'iterations_current_loop', 'iterations_total',
    'changes_requested_total', 'preflight_rejections_current_loop',
] as const satisfies readonly (keyof SpecReviewCounterFields)[];

export function snapshotSpecReviewCounters(taskIds: readonly string[]): SpecReviewCounterSnapshot {
    return taskIds.map(taskId => ({ taskId, fields: { ...readStatus(taskId).phases.spec_review } }));
}

export function restoreSpecReviewCounters(snapshot: SpecReviewCounterSnapshot): void {
    for (const { taskId, fields } of snapshot) {
        const status = readStatus(taskId);
        const entry = status.phases.spec_review;
        if (!entry) continue;
        for (const key of SPEC_REVIEW_COUNTER_FIELDS) {
            if (fields[key] === undefined) delete entry[key];
            else Object.assign(entry, { [key]: fields[key] });
        }
        writeStatus(taskId, status);
    }
}

export function specReviewPhaseComplete(taskIds: readonly string[]): boolean {
    return taskIds.every(id => readStatus(id).phases.spec_review?.status === 'done');
}

export async function runSpecReviewPhase(
    state: PipelineState,
    interactive: boolean,
    resumeId: string | null,
): Promise<PhaseRunResult> {
    const { tasks } = state;
    const backend = agentBackendFor('spec_reviewer', roleAssignmentFor(state.provider));
    const implementer = agentBackendFor('implementer', roleAssignmentFor(state.provider)).displayName;
    const taskIds = tasks.map(t => t.taskId);

    if (state.tier === 'fast') {
        const anyGateOn = tasks.some(t => t.status.human_spec_gate);
        const allFullSend = tasks.every(t => t.status.full_send === true);
        // Bundle gate skip is all-or-nothing: one normal task re-engages the
        // spec gate for the whole invocation.
        if (anyGateOn && !allFullSend) {
            for (const t of tasks) {
                if (t.status.human_spec_gate) {
                    t.status.human_spec_gate = false;
                    writeStatus(t.taskId, t.status);
                }
            }
            const specList = taskIds.map(id => `  tasks/${id}/spec.md`).join('\n');
            const planList = taskIds.map(id => `  tasks/${id}/plan.md`).join('\n');
            console.log('');
            console.log('════════════════════════════════════════════════════════');
            console.log(`  ✋  SPEC GATE — Review before ${implementer} implements.`);
            console.log('');
            console.log('  Specs:');
            console.log(specList);
            console.log('  Plans:');
            console.log(planList);
            console.log('');
            console.log(`  When ready: canon run ${taskIds.join(' ')}`);
            console.log('════════════════════════════════════════════════════════');
            console.log('');
            process.exit(0);
        }
        info('Fast tier: auto-advancing spec_review and plan (written during spec phase).');
        for (const t of tasks) {
            recordFastTierSpecApproval(t.taskId, backend.displayName);
            taskPhase(t.taskId, 'spec_review', 'done', 'approved');
            if (isPlanCombined(t.status)) {
                taskPhase(t.taskId, 'plan', 'done');
            }
        }
        return null;
    }

    const specReviewCheck = evaluateSpecReviewLoop(tasks, getMaxReviewLoops(tasks));
    if (specReviewCheck.blocked) {
        warn(specReviewCheck.reason);
        autoBlockSpecReview(taskIds, specReviewCheck.count, specReviewCheck.reason);
        process.exit(2);
    }

    info(`Phase: spec_review (${backend.displayName} reviews spec${state.isBundle ? 's' : ''})`);
    // Even an interactive review can be followed by a headless recovery retry.
    const specReviewEntry = backend.id === 'codex' ? snapshotSpecReviewCounters(taskIds) : undefined;
    for (const t of tasks) taskPhase(t.taskId, 'spec_review', 'in_progress');
    const launchResumeId = backend.id === 'codex' ? codexLaunchResumeId(resumeId, interactive) : resumeId;
    const isReReview = launchResumeId !== null && (RESUMED_REVIEW_IS_RE_REVIEW[state.provider] || specReviewCheck.count > 0);
    const specReviewPrompt = isReReview
        ? `The spec${state.isBundle ? 's have' : ' has'} been revised since your last review. Re-read the current spec.md ${state.isBundle ? 'files' : 'file'} from disk and produce a completely fresh review — do not replay or summarise your previous output.\n\n${promptSpecReview(state)}`
        : promptSpecReview(state);
    const activeCwd = getActiveCwd(taskIds);
    const result = await backend.run({ role: 'spec_reviewer', phase: 'spec_review', tasks, prompt: specReviewPrompt, interactive: interactive, resumeId: launchResumeId, metricsContext: {
        taskId: taskIds.join('+'),
        phase: 'spec_review',
        iteration: specReviewCheck.count,
        activeCwd,
    }, cwd: activeCwd });

    if (result.usageLimit && result.failureMessage && !specReviewPhaseComplete(taskIds)) {
        if (specReviewEntry) restoreSpecReviewCounters(specReviewEntry);
        throw usageLimitError('spec_review', result.failureMessage, result.sessionId ?? resumeId);
    }

    // Mirror the post-run template check that code-review.ts and plan.ts
    // already run for their artifacts. Catches the failure mode where Codex
    // marks spec_review done but spec-review.md is still the unfilled
    // template (observed downstream on intel-001 in TokenAnxiety dogfood,
    // discussion #27). Reset to pending so the next run retries instead of
    // silently advancing on a stale phase pointer.
    for (const t of tasks) {
        const reviewPath = path.join(resolveTaskCwd(t.taskId), 'tasks', t.taskId, 'spec-review.md');
        let reviewContent: string | null = null;
        try { reviewContent = fs.readFileSync(reviewPath, 'utf8'); } catch { /* missing */ }
        if (isTemplateUnfilled(reviewContent)) {
            warn(`[${t.taskId}] spec-review.md is still the template after spec_review run — sub-agent did not write it. Resetting to pending for retry.`);
            taskPhase(t.taskId, 'spec_review', 'pending');
        }
    }

    return {
        agent: result.backend, sessionId: result.sessionId, exitCode: result.exitCode,
        ...(result.failureMessage ? { failureMessage: result.failureMessage } : {}),
        ...(specReviewEntry ? { specReviewEntry } : {}),
    };
}
