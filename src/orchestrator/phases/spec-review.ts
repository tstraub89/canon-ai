import { rolesOf } from '../policy.js';
import fs from 'node:fs';
import path from 'node:path';

import { info, warn } from '../cli.js';
import { getMaxReviewLoops, isPlanCombined } from '../policy.js';
import { agentBackendFor, agentBackendById, promptArgFor } from '../agents/backend.js';
import { codexLaunchResumeId } from '../agents/codex.js';
import { usageLimitError, AgentSessionError, isAgentSessionError } from '../agents/errors.js';
import { autoBlockPhase, readStatus, taskDirFor, writeStatus } from '../state.js';
import type { PipelineState, PhaseRunResult, SpecReviewCounterFields, SpecReviewCounterSnapshot } from '../types.js';
import { promptSpecReview, promptSpecReviewLens, promptSpecReviewForeman, specLensLabel, type SpecLensInput } from '../prompts/index.js';
import { extractCheckedVerdict, isTemplateUnfilled } from '../validation.js';
import { getActiveCwd } from '../worktree.js';
import { evaluateSpecReviewLoop } from '../review-loop.js';
import { taskPhase } from '../../task/index.js';
import { AGENT_BACKENDS } from '../../lib/pipeline-policy.js';
import { readLensSections, EMPTY_LENS_ITEM, LENS_LIST_MARKER, CODE_REVIEW_PROMPT_BYTE_BUDGET, oversizedPromptError, runNamedLens, runValidatedLens } from './code-review.js';


const SPEC_LENS_MARKER = /^(SHAPE_CHECK|FINDINGS|OVERALL_SIGNAL):[ \t]*(.*)$/;

export function isValidSpecReviewLensReturn(text: string): boolean {
    const sections = readLensSections(text, SPEC_LENS_MARKER, { preserveIndent: true });
    if (!sections) return false;
    const signal = sections.get('OVERALL_SIGNAL')?.[0]?.toLowerCase();
    if (signal !== 'approve' && signal !== 'changes_requested') return false;
    const items = (key: string): string[] => (sections.get(key) ?? []).map(line => line.trim()
        .replace(LENS_LIST_MARKER, '')
        .replace(/^[\s`*_(]+|[\s`*_().,;:!?…]+$/g, '')).filter(Boolean);
    const empty = (item: string): boolean => EMPTY_LENS_ITEM.test(item) || /^no\s+concerns$/i.test(item);
    const shape = items('SHAPE_CHECK');
    const findings = items('FINDINGS');
    if (!shape.length || !findings.length) return false;
    const shapeConcern = shape.some(item => !empty(item));
    if (findings.every(empty)) return signal === 'approve' ? !shapeConcern : shapeConcern;
    let inTaggedItem = false;
    let parentIndent = 0;
    let blocking = false;
    let mentionsBlocking = false;
    for (const line of sections.get('FINDINGS') ?? []) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const isListItem = LENS_LIST_MARKER.test(trimmed);
        const indent = (line.match(/^[ \t]*/)?.[0] ?? '').replace(/\t/g, '    ').length;
        const item = trimmed.replace(LENS_LIST_MARKER, '').replace(/^[\s`*_(]+|[\s`*_().,;:!?…]+$/g, '');
        if (!item) continue;
        const tag = /^\[(blocking|nit)\]/i.exec(item);
        const nested = !tag && inTaggedItem && isListItem && indent > parentIndent;
        if (!nested && (isListItem || tag || !inTaggedItem)) {
            if (!tag) return false;
            parentIndent = inTaggedItem ? Math.min(parentIndent, indent) : indent;
            inTaggedItem = true;
            if (tag?.[1].toLowerCase() === 'blocking') blocking = true;
        }
        if (/\[blocking\]/i.test(item)) mentionsBlocking = true;
    }
    return signal === 'approve' ? !shapeConcern && !mentionsBlocking : shapeConcern || blocking;
}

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
    const backend = agentBackendFor('spec_reviewer', rolesOf(state));
    const implementer = agentBackendFor('implementer', rolesOf(state)).displayName;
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
    const roles = rolesOf(state);
    const multiSlot = roles.spec_reviewers.length > 0;
    const specReviewEntry = backend.id === 'codex' || multiSlot ? snapshotSpecReviewCounters(taskIds) : undefined;
    for (const t of tasks) taskPhase(t.taskId, 'spec_review', 'in_progress');
    const launchResumeId = backend.id === 'codex' ? codexLaunchResumeId(resumeId, interactive) : resumeId;
    const isReReview = launchResumeId !== null && (backend.id !== 'claude' || specReviewCheck.count > 0);
    let specReviewPrompt = isReReview && !multiSlot
        ? `The spec${state.isBundle ? 's have' : ' has'} been revised since your last review. Re-read the current spec.md ${state.isBundle ? 'files' : 'file'} from disk and produce a completely fresh review — do not replay or summarise your previous output.\n\n${promptSpecReview(state)}`
        : promptSpecReview(state);
    const activeCwd = getActiveCwd(taskIds);
    if (multiSlot && specReviewEntry) {
        const isReroute = tasks.some(t => t.status.phases.implement?.rerouted === true);
        const fullSendActive = tasks.some(t => t.status.full_send === true);
        const options = { isReroute, fullSendActive };
        const lensPrompts = roles.spec_reviewers.map(id => ({ id, prompt: promptSpecReviewLens(state, { ...options, backend: id }) }));
        for (const { id, prompt } of lensPrompts) {
            const bytes = Buffer.byteLength(promptArgFor(id, prompt, { interactive: false, resumeId: null, wrapForResume: false, headlessMode: 'lens' }));
            if (bytes > CODE_REVIEW_PROMPT_BYTE_BUDGET) {
                restoreSpecReviewCounters(specReviewEntry);
                throw oversizedPromptError(specLensLabel(id), bytes, taskIds, id);
            }
        }
        const metricsContext = { taskId: taskIds.join('+'), phase: 'spec_review', iteration: specReviewCheck.count, activeCwd };
        const settled = await Promise.allSettled(lensPrompts.map(({ id, prompt }) => runNamedLens(specLensLabel(id), id,
            () => runValidatedLens(specLensLabel(id), id, () => agentBackendById(id).run({
                role: 'spec_reviewer', phase: 'spec_review', tasks, prompt, interactive: false, resumeId: null,
                wrapForResume: false, headlessMode: 'lens', metricAgent: `${id}:spec-review-lens`, cwd: activeCwd, metricsContext,
            }), isValidSpecReviewLensReturn, 'spec-review.md'), 'spec-review')));
        const errors = settled.filter((r): r is PromiseRejectedResult => r.status === 'rejected').map(r => r.reason as unknown);
        if (errors.length) {
            restoreSpecReviewCounters(specReviewEntry);
            const error = errors.find(e => isAgentSessionError(e) && e.kind === 'usage_limit') ?? errors[0];
            if (isAgentSessionError(error)) throw new AgentSessionError({ agent: error.agent, kind: error.kind, reason: error.reason, exitCode: error.exitCode, signal: error.signal, failureMessage: error.failureMessage, sessionId: null });
            throw error;
        }
        const lenses: SpecLensInput[] = lensPrompts.map(({ id }, index) => {
            const result = settled[index];
            if (result.status !== 'fulfilled') throw new Error('Unreachable rejected spec lens');
            return { backend: id, label: specLensLabel(id), findings: result.value, path: path.resolve(taskDirFor(taskIds[0]), `spec-review-lens-${id}.md`) };
        });
        for (const taskId of taskIds) {
            const dir = taskDirFor(taskId);
            for (const lens of lenses) fs.writeFileSync(path.join(dir, `spec-review-lens-${lens.backend}.md`), lens.findings ?? '', 'utf8');
            for (const id of AGENT_BACKENDS) if (!roles.spec_reviewers.includes(id)) fs.rmSync(path.join(dir, `spec-review-lens-${id}.md`), { force: true });
        }
        const bytesFor = (prompt: string): number => Math.max(...[launchResumeId, ...(launchResumeId !== null ? [null] : [])].map(id => Buffer.byteLength(promptArgFor(backend.id, prompt, { role: 'spec_reviewer', interactive, resumeId: id }))));
        specReviewPrompt = promptSpecReviewForeman(state, lenses, 'inline', options);
        if (bytesFor(specReviewPrompt) > CODE_REVIEW_PROMPT_BYTE_BUDGET) specReviewPrompt = promptSpecReviewForeman(state, lenses, 'by_path', options);
        const bytes = bytesFor(specReviewPrompt);
        if (bytes > CODE_REVIEW_PROMPT_BYTE_BUDGET) {
            restoreSpecReviewCounters(specReviewEntry);
            throw oversizedPromptError('spec_review foreman', bytes, taskIds, backend.id);
        }
    }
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
        const reviewPath = path.join(taskDirFor(t.taskId), 'spec-review.md');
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
        ...(result.usageLimit ? { usageLimit: true } : {}),
        ...(specReviewEntry ? { specReviewEntry } : {}),
    };
}
