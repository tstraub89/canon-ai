import { rolesOf, requiredAgentBackends, type AgentBackendId, type RoleConfig } from '../policy.js';
import { BACKEND_DISPLAY_NAMES } from '../../lib/pipeline-policy.js';
import { DEFAULT_PROTECTED_DOCS } from '../docs-freshness.js';
import fs from 'node:fs';
import path from 'node:path';

import { config } from '../env.js';
import { buildBlastRadiusBlock, resolveBlastRadiusRoot } from '../blast-radius.js';
import { getBaseBranch, TASKS_EXCLUDE_PATHSPEC, type ScopedDiff } from '../git.js';
import { buildContextBlock, buildImplementStateHeader, buildKnownRisks } from '../context.js';
import { buildRelevantPitfalls } from '../pitfalls.js';
import { taskDirFor } from '../state.js';
import { findNewestReviewArchive } from '../review-archive.js';
import { CLAUDE_STARTUP, startupFor, QA_STARTUP, phaseCommands, taskList } from './helpers.js';
import { renderTemplate } from './render.js';
import type { PipelineState, TaskContext } from '../types.js';
import codeReviewAnchoredTemplate from './templates/code-review-anchored.md';
import codeReviewColdTemplate from './templates/code-review-cold.md';
import codeReviewForemanTemplate from './templates/code-review-foreman.md';
import implementTemplate from './templates/implement.md';
import implementRerouteTemplate from './templates/implement-reroute.md';
import implementRevisionsTemplate from './templates/implement-revisions.md';
import planRerouteTemplate from './templates/plan-reroute.md';
import planTemplate from './templates/plan.md';
import qaTemplate from './templates/qa.md';
import specTemplate from './templates/spec.md';
import specRevisionTemplate from './templates/spec-revision.md';
import specReviewRerouteTemplate from './templates/spec-review-reroute.md';
import specReviewTemplate from './templates/spec-review.md';
import specReviewLensTemplate from './templates/spec-review-lens.md';
import specReviewForemanTemplate from './templates/spec-review-foreman.md';

const TEMPLATES: Record<string, string> = {
    'code-review-anchored.md': codeReviewAnchoredTemplate,
    'code-review-cold.md': codeReviewColdTemplate,
    'code-review-foreman.md': codeReviewForemanTemplate,
    'implement.md': implementTemplate,
    'implement-reroute.md': implementRerouteTemplate,
    'implement-revisions.md': implementRevisionsTemplate,
    'plan-reroute.md': planRerouteTemplate,
    'plan.md': planTemplate,
    'qa.md': qaTemplate,
    'spec.md': specTemplate,
    'spec-revision.md': specRevisionTemplate,
    'spec-review-reroute.md': specReviewRerouteTemplate,
    'spec-review.md': specReviewTemplate,
    'spec-review-lens.md': specReviewLensTemplate,
    'spec-review-foreman.md': specReviewForemanTemplate,
};

function loadTemplate(name: string): string {
    const template = TEMPLATES[name];
    if (!template) throw new Error(`Unknown template: ${name}`);
    return template;
}

function render(name: string, view: object): string {
    return renderTemplate(loadTemplate(name), view);
}

export const ARTIFACT_CITATION_RULE = '**Citing files in task artifacts:** cite every repository file by its full path from the repository root, including any workspace or package prefix — never a path relative to a package or to the current directory. For a file that does not exist — one this task deleted, or one only planned — use the markdown-link form `[path](path)` instead of backticks, because `docs-refs-check` reports a backticked path to a missing file as a broken reference.';

export function promptArtifactFixup(input: {
    phase: 'implement' | 'qa' | 'code_review'; findings: readonly string[]; artifacts: readonly string[]; attempt: number; maxAttempts: number;
}): string {
    const isCodeReview = input.phase === 'code_review';
    const lines = [
        `ARTIFACT FIX-UP (${input.attempt}/${input.maxAttempts}): ${isCodeReview ? 'before acting on the review, canon ran docs-refs-check and found broken references in task artifacts you wrote:' : 'before committing, canon ran docs-refs-check and found broken references in task artifacts you wrote:'}`,
        ...input.findings.map(line => `    ${line}`),
        '',
        `The ${input.phase} phase is already complete. This turn overrides the session instructions above about finishing with a phase command: do not run \`canon task phase\` or any other \`canon\` command.`,
        '',
        'Edit only these files:',
        ...input.artifacts.map(file => `- ${file}`),
        '',
        'Do not change any other file — including notes.md, status.json, and source or test files. Canon compares the working tree before and after this turn and stops the run if anything else changed.',
    ];
    if (isCodeReview) {
        lines.push('Canon checks these references before acting on the review. Edit only references; do not change any verdict checkbox or finding.');
    } else {
        lines.push('Do not run git add or git commit; the orchestrator commits after this turn.');
    }
    lines.push('', ARTIFACT_CITATION_RULE, '', 'Fix each listed reference — correct the path, switch a missing file to the markdown-link form, or rephrase it as plain prose if it is not a file reference. Reply with tool calls only.');
    return lines.join('\n');
}

function buildAffectedFilesBlock(affectedFiles: readonly string[] | null | undefined, baseBranch: string | undefined): string {
    // null means the committed diff probe failed; undefined omits the block.
    if (affectedFiles === undefined) return '';
    if (affectedFiles === null) {
        return [
            '## Committed diff vs base branch',
            '',
            'The committed diff vs the base branch could not be determined (the git diff failed). Apply the full default check matrix from the spec\'s *Validation Required* section — run every check unconditionally; do not evaluate predicate gates against an assumed file set.',
            '',
        ].join('\n');
    }
    if (affectedFiles.length === 0) {
        return [
            '## Committed diff vs base branch',
            '',
            'No prior commits on this task\'s branch yet. Apply the full default check matrix from the spec\'s *Validation Required* section — every check runs unconditionally on this first implement pass. Predicate gating is meaningful only once the task branch has committed changes.',
            '',
        ].join('\n');
    }

    const branch = baseBranch ?? 'base branch';
    return [
        '## Committed diff vs base branch',
        '',
        `The following files have committed changes on this task's branch vs \`${branch}\`:`,
        '',
        ...affectedFiles.map(file => `- \`${file}\``),
        '',
        'Use this set when applying predicate-gated checks from the spec\'s *Validation Required* section. If a check is gated (e.g., "run e2e only if `src/` changed"), evaluate the predicate against the affected-files set; when the predicate is false, skip the check and record the skip in the Validation Outcomes table with the predicate\'s verbatim condition in the Notes column. When no predicate gates a check in the spec, run the check unconditionally.',
        '',
    ].join('\n');
}

function planFeasibilityCheck(placement: string, indent = ''): string {
    const lines = [
        `**Feasibility check.** Before writing steps, confirm each item below and record the results in a few lines ${placement}. Mark an item that doesn't apply \`N/A\` in a word.`,
        '- **Exists:** the functions, files, and patterns the plan relies on exist — found by searching the code, not recalled.',
        '- **Real path:** the actual runtime call path the change sits on, including any existing code on it that already does part of the work.',
        '- **Callers:** every caller of each function whose behavior or error contract changes, found and accounted for.',
        '- **Tests that can fail:** for each regression test the plan prescribes, the input or state that sends it through the changed path, so it fails without the change.',
        '- **Predicates:** for each condition or state check the plan writes out, its boundary values (for example zero, empty, or non-numeric) and every state it must handle.',
        "- **Scope:** every file the steps change is inside the spec's Affected Files.",
        '- **Async/stateful:** for async or stateful changes — re-entry, cancellation or unmount, stale state, and ownership.',
    ];
    return lines.map((line, index) => (index === 0 ? line : indent + line)).join('\n');
}

const FAST_TIER_FINDING_RULE = 'A finding that changes a step goes in that step. If the check contradicts the spec, record the contradiction in the plan and in `tasks/<id>/notes.md` with a `[plan]` prefix. Do not change the spec or widen scope to resolve it.';

function planFindingRules(heading: string, tasks: string): string {
    return `**Sort each finding.** Give everything the feasibility check turns up one outcome:
- **You can satisfy the spec as written:** put the finding in the step it changes. Keep planning.
- **A known failure that a \`Human\` row in the spec's *Judgment Calls* already accepts:** plan it as written. Keep planning.
- **The spec leaves a choice open:** choose and record it under Judgment Calls in the plan. Keep planning.
- **The spec text is inaccurate or incomplete, but no criterion, required check or behavior suffers:** record it in \`tasks/<id>/notes.md\` with a \`[plan]\` prefix. Keep planning.
- **Any other known failure:** stop the run after finishing the plan.

A *known failure* is any of these:
- **Can't be followed:** the spec contradicts itself or the code, so a criterion can't be met as written. A newer amendment that overrides older text is not a contradiction.
- **Needs an unlisted file:** a criterion or required check can't pass without editing a file outside Affected Files, including an existing test the change will break. Files canon admits without a row include this run's own task files, canon's telemetry files, and docs admitted by the project's docs-freshness settings. These files do not count as unlisted.
- **Knowingly wrong result:** following the spec would produce a wrong result for an input or state you can name.

Name the evidence from the code. Suspicion, a better design, or a risk with no concrete failing case does not qualify as a known failure.

Still write the full plan, following the spec as written, for ${tasks}. Do not change the spec or widen scope to resolve a problem. In each affected task's plan, add a \`${heading}\` section with one entry per problem. Include these fields:
- **Problem** — what can't work.
- **Affects** — the criterion, required check or behavior.
- **Evidence** — the file and symbol, or the input and its wrong result.
- **Suggested spec change** — what would fix it.

Canon stops the run when this section has an entry. Leave the section out if there are no problems.`;
}

function buildDocsMapBlock(paths?: Readonly<Record<string, readonly string[]>>): string {
    if (!paths || Object.keys(paths).length === 0) return '';
    return [
        '**Docs-freshness map** — this project maps code paths to docs QA keeps current:',
        ...Object.entries(paths).map(([glob, docs]) => `- \`${glob}\` → ${docs.map(doc => `\`${doc}\``).join(', ')}`),
        'For every path you put in Affected Files that matches one of these globs, name the mapped docs in Docs Impact. List a mapped doc in Affected Files only if the implementer should edit it.',
    ].join('\n');
}

function crossReviewRule(roles: RoleConfig): string {
    const { author, spec_reviewer: specReviewer, implementer, reviewer } = roles;
    const name = (id: AgentBackendId) => BACKEND_DISPLAY_NAMES[id];
    const specBlind = 'Reviewers use independent sessions; cold code-review lenses remain spec-blind.';
    if (author === specReviewer && author === implementer && author === reviewer) {
        return `**Cross-review rule**: Separate ${name(author)} sessions write specs, review specs, implement code and review code. ${specBlind}`;
    }
    const spec = author === specReviewer
        ? `Separate ${name(author)} sessions write specs and review specs.`
        : `${name(author)} writes specs → ${name(specReviewer)} reviews specs.`;
    const code = implementer === reviewer
        ? `Separate ${name(implementer)} sessions implement code and review code.`
        : `${name(implementer)} writes code → ${name(reviewer)} reviews code.`;
    const separation = author === specReviewer || implementer === reviewer ? ` ${specBlind}` : '';
    return `**Cross-review rule**: No agent reviews its own output. ${spec} ${code}${separation}`;
}

function roleView(state: PipelineState): object {
    const roles = rolesOf(state);
    return {
        author: BACKEND_DISPLAY_NAMES[roles.author],
        specReviewer: BACKEND_DISPLAY_NAMES[roles.spec_reviewer],
        implementer: BACKEND_DISPLAY_NAMES[roles.implementer],
        reviewer: BACKEND_DISPLAY_NAMES[roles.reviewer],
        crossReviewRule: crossReviewRule(roles),
        toolExamples: `${requiredAgentBackends(roles).map(id => BACKEND_DISPLAY_NAMES[id]).join(', ')}, canon, an LLM`,
    };
}

export const SPEC_MANIFEST_CONTRACT = 'Affected Files uses exactly one `### Affected Files` heading under `## Design` and at most one per `## Amendment…` section (a behavior-only amendment needs none), with one file per row: comma-join extra paths for the same change in the first column, put notes in the Change column, and never put a second backticked token in a first-column note (directory entries ending in `/` are fine).';

export function promptSpec(state: PipelineState, docsPaths?: Readonly<Record<string, readonly string[]>>): string {
    const { tasks, tier, isBundle } = state;
    const combined = tier === 'fast';
    const task = tasks[0];
    return render('spec.md', {
        ...roleView(state),
        docsMapBlock: buildDocsMapBlock(docsPaths),
        header: isBundle
            ? `You are writing specs for a bundle of ${tasks.length} related tasks for ${config.projectName}.\n\nBundle tasks:\n${taskList(tasks)}`
            : `You are working on task "${task.taskId}" for ${config.projectName}.\n\nTask: ${task.title}\nDirectory: tasks/${task.taskId}/`,
        startup: CLAUDE_STARTUP,
        instructions: isBundle
            ? tasks.map((t) =>
                `**Task \`${t.taskId}\`**: Write tasks/${t.taskId}/spec.md using the template.` +
                (combined ? ` Also write tasks/${t.taskId}/plan.md with ordered implementation steps, specific file references, and existing patterns.` : '')
            ).join('\n\n') + (combined ? `\n\n${planFeasibilityCheck("in each plan.md's Approach section")}\n${FAST_TIER_FINDING_RULE}` : '')
            : `Write tasks/${task.taskId}/spec.md using the template in .canon/templates/spec.md. Be concrete — ${BACKEND_DISPLAY_NAMES[rolesOf(state).implementer]} implements directly from this.` +
              (combined ? `\n\nAlso write tasks/${task.taskId}/plan.md with ordered implementation steps, specific file references, and existing patterns to use.\n\n${planFeasibilityCheck("in plan.md's Approach section")}\n${FAST_TIER_FINDING_RULE}` : ''),
        bundleNote: isBundle ? '\nThese tasks are related — consider cross-task interactions while speccing.' : '',
        doneNote: combined
            ? 'The orchestrator will handle spec_review and plan-phase advancement automatically for fast-tier tasks.'
            : '',
        selfCheck: [
            'Before running the canon task command, self-check each spec against this list. Fix anything that fails:',
            '- Every AC is verifiable with a specific test (not just "it works" — state exactly how to verify)',
            `- ${SPEC_MANIFEST_CONTRACT} Marking the spec done enforces this format, and canon re-checks it before planning and implementation. Each row has a specific, actionable change description.`,
            combined ? '- Plan steps reference actual function/file names from the codebase (not just concepts)' : null,
            combined ? "- plan.md's Approach records the feasibility check (exists, real path, callers, tests that can fail, predicates, Affected Files, async/stateful; N/A where it doesn't apply)" : null,
            '- If this spec replaces existing behavior: frame it as one replacement ("replace X with Y; X must not exist after") and add a structural/grep AC when practical; use paired add/remove bullets only when true replacement framing doesn\'t fit',
            '- Non-Goals rules out the most tempting scope expansions. `### Affected Files` already bounds which files change, so do not write an AC that lists the files that may change. Back a load-bearing exclusion inside a file the spec touches with a grep or behavioral AC (e.g. "function X is not called on this path"), not prose "NOT" alone',
            '- Symbols named in ACs actually exist in the codebase (grep-verify before marking the spec done)',
            '- Known Risks covers failure modes for the trickiest ACs',
            '- Human Test Plan describes product behavior only (no code, no file names, no TypeScript)',
            '- Validation Required has at least one entry marked `- [x]` (or a single checked `- [x] None - <reason>`); a section with none blocks the code_review pre-flight. Unchecked rows are ignored, so delete a template placeholder that does not apply (such as `<E2E>` with no end-to-end surface) and record the N/A reason in the spec',
            '- (Bug/flake fixes; N/A for features/refactors) *Problem* states the confirmed mechanism and how it was confirmed, with evidence matching the mechanism class (runtime-dependent mechanisms need executed confirmation), not merely a plausible cause; *Acceptance Criteria* includes a red-first regression-test AC or an explicit environment-bound and faithful-repro-impractical escape with a deterministic alternative',
            '- (Refactors; N/A for features/bug fixes) the spec records a correctness audit of each behavior declared preserved, with one outcome each: correct as-is, fixed deliberately (with its own AC), split into a separate task, or kept as a named quirk',
            '- *Judgment Calls* lists every judgment call the spec makes, each with its strongest alternative and a Decided by value (`Human` or `Author`), or says `None — <reason>`',
        ].filter(Boolean).join('\n'),
        phaseCommands: phaseCommands(tasks.map(t => t.taskId), 'spec', 'done'),
    });
}

export function promptSpecRevision(state: PipelineState, docsPaths?: Readonly<Record<string, readonly string[]>>): string {
    const { tasks, tier } = state;
    const combined = tier === 'fast';
    const reviewLines = tasks
        .filter(t => t.specReviewVerdict === 'changes_requested')
        .map(t => `- \`${t.taskId}\`: read tasks/${t.taskId}/spec-review.md for findings`)
        .join('\n');

    return render('spec-revision.md', {
        ...roleView(state),
        docsMapBlock: buildDocsMapBlock(docsPaths),
        projectName: config.projectName,
        startup: CLAUDE_STARTUP,
        taskScope: tasks.length > 1 ? 'a bundle of tasks' : `task "${tasks[0].taskId}"`,
        reviewLines,
        combined,
        phaseCommands: phaseCommands(tasks.map(t => t.taskId), 'spec', 'done'),
    });
}

// A spec_gap-entry reroute exempts non-gap bundle siblings from amending
// (rerouteFromHumanReview sets implement.reroute_exempt). The evidence gates
// already treat exempt tasks as first-pass; the reroute prompts must mirror
// that and not direct agents at an Amendment section that doesn't exist. The
// prior verdict controls whether the exempt task rides as approved or still
// has binding review findings to address during implementation.
type RerouteExemptInfo =
    | { exempt: false }
    | { exempt: true; priorVerdict: string };

function getRerouteExemptInfo(t: TaskContext): RerouteExemptInfo {
    const impl = t.status.phases.implement as {
        reroute_exempt?: unknown;
        reroute_exempt_prior_verdict?: unknown;
    } | undefined;
    if (impl?.reroute_exempt !== true) return { exempt: false };
    const priorVerdict = typeof impl.reroute_exempt_prior_verdict === 'string'
        ? impl.reroute_exempt_prior_verdict
        : 'approved';
    return { exempt: true, priorVerdict };
}

function isAdvancingPriorVerdict(verdict: string): boolean {
    return verdict === 'approved' || verdict === 'approved_with_nits';
}

export function promptSpecReview(state: PipelineState, startupBackend = rolesOf(state).spec_reviewer, startupOverride?: string): string {
    const { tasks, tier } = state;
    const isReroute = tasks.some(t => t.status.phases.implement?.rerouted === true);

    if (isReroute) {
        const roundBanner = tasks.length === 1
            ? (() => {
                const rerouteCount = tasks[0].rerouteCount;
                return rerouteCount <= 1
                    ? '**This is reroute amendment review round 1.** Review the `## Amendment` section.\n\n'
                    : `**This is reroute amendment review round ${rerouteCount}.** Review the \`## Amendment Round ${rerouteCount}\` section.\n\n`;
            })()
            : '**This is a reroute amendment review for a bundle.** Each task has its own round; use the per-task heading below.\n\n';
        const taskLines = tasks.map(t => {
            const exemptInfo = getRerouteExemptInfo(t);
            if (exemptInfo.exempt) {
                if (isAdvancingPriorVerdict(exemptInfo.priorVerdict)) {
                    return `- \`${t.taskId}\`: "${t.title}" — EXEMPT from this reroute's amendment (its prior code review approved; it rides the bundle). There is NO Amendment section in tasks/${t.taskId}/spec.md and none is required — review the spec as-is under first-pass rules.`;
                }
                return `- \`${t.taskId}\`: "${t.title}" — EXEMPT from amendment (verdict was \`${exemptInfo.priorVerdict}\`; spec was not amended). No Amendment section exists — review the spec as-is under first-pass rules. Prior review findings in ${priorReviewReference(t.taskId)} remain binding; do NOT describe this task as passing.`;
            }
            const expectedHeading = t.rerouteCount <= 1
                ? '`## Amendment`'
                : `\`## Amendment Round ${t.rerouteCount}\``;
            return `- \`${t.taskId}\`: "${t.title}" (reroute round ${t.rerouteCount}) → review ${expectedHeading} in tasks/${t.taskId}/spec.md`;
        }).join('\n');

        return render('spec-review-reroute.md', {
            ...roleView(state),
            projectName: config.projectName,
            startup: startupOverride ?? startupFor(startupBackend),
            taskScope: tasks.length > 1 ? 'a bundle of amended specs' : 'an amended spec',
            roundBanner,
            taskLines,
            phaseCommands: phaseCommands(tasks.map(t => t.taskId), 'spec_review', 'done', '<verdict>'),
        });
    }

    const combined = tier === 'fast';
    const fullSendActive = tasks.some(t => t.status.full_send === true);
    const taskLines = tasks.map(t =>
        `- \`${t.taskId}\`: "${t.title}" → tasks/${t.taskId}/spec.md${combined ? ` and tasks/${t.taskId}/plan.md` : ''}`
    ).join('\n');

    return render('spec-review.md', {
        ...roleView(state),
        projectName: config.projectName,
        startup: startupOverride ?? startupFor(startupBackend),
        taskScope: tasks.length > 1 ? 'a bundle of specs' : 'a spec',
        taskLines,
        combined,
        isBundle: tasks.length > 1,
        fullSendActive,
        phaseCommands: phaseCommands(tasks.map(t => t.taskId), 'spec_review', 'done', '<verdict>'),
    });
}

export type SpecLensInput = { backend: AgentBackendId; label: string; findings?: string; path: string };
export function specLensLabel(id: AgentBackendId): string { return `spec-${BACKEND_DISPLAY_NAMES[id]}`; }

function multiSlotSpecCrossReviewRule(roles: RoleConfig): string {
    const names = roles.spec_reviewers.map(id => BACKEND_DISPLAY_NAMES[id]);
    const lensNames = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
    const overlap = new Set([roles.author, ...roles.spec_reviewers, roles.spec_reviewer]).size < roles.spec_reviewers.length + 2;
    return `**Cross-review rule**: No agent reviews its own output. ${BACKEND_DISPLAY_NAMES[roles.author]} writes specs → ${lensNames} spec-review lens${names.length === 1 ? '' : 'es'} review them → ${BACKEND_DISPLAY_NAMES[roles.spec_reviewer]} synthesizes the spec review.${overlap ? ' Where one backend holds more than one of these roles, each runs in a separate session.' : ''}`;
}

export function promptSpecReviewLens(state: PipelineState, options: { backend: AgentBackendId; isReroute: boolean; fullSendActive: boolean }): string {
    const reviewBody = promptSpecReview(state, options.backend, CLAUDE_STARTUP).split('If you encounter surprising codebase behavior')[0]
        .split('For each task, append a new amendment-review section')[0]
        .split('**Verdict rules')[0]
        .replace('write it under the Shape Check section in spec-review.md', 'report it under SHAPE_CHECK')
        .replace(/^\*\*Cross-review rule\*\*.*$/gm, '')
        .replace(/For each task, write tasks\/<id>\/spec-review\.md[\s\S]*/, '');
    return render('spec-review-lens.md', { label: specLensLabel(options.backend), reviewBody, crossReview: multiSlotSpecCrossReviewRule(rolesOf(state)), isBundle: state.tasks.length > 1 });
}

export function promptSpecReviewForeman(state: PipelineState, lenses: readonly SpecLensInput[], mode: 'inline' | 'by_path', _options: { isReroute: boolean; fullSendActive: boolean }): string {
    const crossReview = multiSlotSpecCrossReviewRule(rolesOf(state));
    const evidence = lenses.map(lens => `### ${lens.label}\n${mode === 'inline' ? lens.findings ?? '' : `Read \`${lens.path}\``}`).join('\n\n');
    const round = Math.max(...state.tasks.map(t => t.status.phases.spec_review?.iterations_current_loop ?? t.status.phases.spec_review?.iterations ?? 0)) + 1;
    let reviewBody = promptSpecReview(state).replace(/^\*\*Cross-review rule\*\*.*$/gm, '');
    if (_options.isReroute) {
        const headings = state.tasks.filter(t => !getRerouteExemptInfo(t).exempt).map(t =>
            `- \`${t.taskId}\`: \`## Amendment Review${t.rerouteCount <= 1 ? '' : ` Round ${t.rerouteCount}`}\``).join('\n');
        reviewBody = reviewBody.replace('For each task, append a new amendment-review section', `For each non-exempt task, append a new amendment-review section`);
        reviewBody = `Use these required headings for the non-exempt tasks only:\n${headings}\n\n${reviewBody}`;
    }
    return render('spec-review-foreman.md', { reviewBody, crossReview, evidence, round, isReroute: _options.isReroute, followUp: round > 1 });
}

export function promptPlan(state: PipelineState): string {
    const { tasks } = state;
    const isReroute = tasks.some(t => t.status.phases.implement?.rerouted === true);

    if (isReroute) {
        const roundBanner = tasks.length === 1
            ? (() => {
                const rerouteCount = tasks[0].rerouteCount;
                return rerouteCount <= 1
                    ? '**Reroute round 1.** Write `## Reroute Plan` in plan.md. Replace the section if it exists.\n\n'
                    : `**Reroute round ${rerouteCount}.** Write \`## Reroute Plan Round ${rerouteCount}\` in plan.md. Replace the section if it exists.\n\n`;
            })()
            : '**Bundle reroute.** Each task has its own round; use the per-task lines below for the exact section heading.\n\n';
        const verdictLines = tasks.map(t => {
            const exemptInfo = getRerouteExemptInfo(t);
            if (exemptInfo.exempt) {
                if (isAdvancingPriorVerdict(exemptInfo.priorVerdict)) {
                    return `- \`${t.taskId}\`: EXEMPT from this reroute's amendment (no Amendment section exists; prior code review approved). Do NOT append a Reroute Plan section for this task — its existing plan.md stands. Touch it only if a sibling's amendment changes shared behavior.`;
                }
                return `- \`${t.taskId}\`: EXEMPT from amendment (verdict was \`${exemptInfo.priorVerdict}\`; spec unchanged). Do NOT append a Reroute Plan section for this task. Prior review findings remain binding and will be re-evaluated at code review.`;
            }
            const planHeading = t.rerouteCount <= 1
                ? '`## Reroute Plan`'
                : `\`## Reroute Plan Round ${t.rerouteCount}\``;
            return `- \`${t.taskId}\`: amendment review verdict = ${t.specReviewVerdict}; reroute round ${t.rerouteCount}; write or replace ${planHeading}${archivedReviewGuidance(t.taskId)}`;
        }).join('\n');

        return render('plan-reroute.md', {
            ...roleView(state),
            projectName: config.projectName,
            startup: CLAUDE_STARTUP,
            taskScope: tasks.length > 1 ? 'a bundle of tasks' : `task "${tasks[0].taskId}"`,
            roundBanner,
            verdictLines,
            feasibilityCheck: planFeasibilityCheck("at the top of this round's `### Round Scope` section", '   '),
            findingRules: planFindingRules('### Spec Problems', 'every task in the run that is not EXEMPT'),
            blockedCommands: phaseCommands(tasks.filter(t => !getRerouteExemptInfo(t).exempt).map(t => t.taskId), 'plan', 'blocked'),
            phaseCommands: phaseCommands(tasks.map(t => t.taskId), 'plan', 'done'),
        });
    }

    const verdictLines = tasks.map(t =>
        `- \`${t.taskId}\`: spec review verdict = ${t.specReviewVerdict}`
    ).join('\n');

    return render('plan.md', {
        ...roleView(state),
        projectName: config.projectName,
        startup: CLAUDE_STARTUP,
        taskScope: tasks.length > 1 ? 'a bundle of tasks' : `task "${tasks[0].taskId}"`,
        verdictLines,
        feasibilityCheck: planFeasibilityCheck("in the plan's Approach section"),
        findingRules: planFindingRules('## Spec Problems', 'every task in the run'),
        blockedCommands: phaseCommands(tasks.map(t => t.taskId), 'plan', 'blocked'),
        phaseCommands: phaseCommands(tasks.map(t => t.taskId), 'plan', 'done'),
    });
}

export function promptImplement(
    state: PipelineState,
    mode: 'fresh' | 'resume' = 'fresh',
    affectedFiles?: readonly string[] | null,
    baseBranch?: string,
): string {
    const { tasks } = state;
    const taskIds = tasks.map(t => t.taskId);
    const taskLines = tasks.map(t =>
        `- \`${t.taskId}\`: "${t.title}" → read tasks/${t.taskId}/spec.md and tasks/${t.taskId}/plan.md`
    ).join('\n');

    return render('implement.md', {
        ...roleView(state),
        projectName: config.projectName,
        taskScope: tasks.length > 1 ? 'a bundle of related tasks' : `task "${tasks[0].taskId}"`,
        stateHeader: buildImplementStateHeader(state, mode),
        startup: startupFor(rolesOf(state).implementer),
        risksBlock: buildKnownRisks(taskIds),
        pitfallsBlock: buildRelevantPitfalls(taskIds),
        contextBlock: buildContextBlock(taskIds),
        selfCheck: mode === 'fresh',
        blastRadiusBlock: mode === 'fresh' ? buildBlastRadiusBlock(taskIds, resolveBlastRadiusRoot(taskIds)) : '',
        affectedFilesBlock: buildAffectedFilesBlock(affectedFiles, baseBranch),
        taskLines,
        isBundle: tasks.length > 1,
        phaseCommands: phaseCommands(taskIds, 'implement', 'done'),
    });
}

export function promptImplementParkResume(
    state: PipelineState, affectedFiles?: readonly string[] | null, baseBranch?: string, continuationPrompt?: string,
): string {
    const escalation = state.tasks.flatMap(task => task.status.escalations ?? []).filter(entry => entry.phase === 'implement').at(-1);
    const reason = escalation?.cause ?? escalation?.reason ?? 'agent session failure';
    return [
        `The previous session stopped before finishing: ${reason}`,
        'Work may be partial. Re-read the spec and plan and inspect the current working tree. Continue the implementation against the spec and plan, then validate, write handoff.md, and run the phase command for every task.',
        '',
        continuationPrompt ?? promptImplement(state, 'fresh', affectedFiles, baseBranch).replace(
            '- Mode: **fresh** — first implementation pass — no prior work on this phase',
            '- Mode: **park resume** — previous session stopped before finishing; work may be partial',
        ),
    ].join('\n');
}

export function promptImplementResume(state: PipelineState): string {
    return [
        'Your implementation session was interrupted before you could write handoffs.',
        'The code changes are already complete in the working tree.',
        '',
        'Your only remaining tasks:',
        '1. Run the project\'s validation commands (see each spec\'s "Validation Required" section) and record results.',
        '2. Write handoff.md for each task (intent/rationale, deviations, AC coverage, the `## Self-Check` evidence table — test integrity, restatement sweep, sibling parity, each with evidence or `N/A — <reason>` — and validation outcomes).',
        '3. Run canon task to mark implement done for each task.',
        '',
        promptImplement(state, 'resume'),
    ].join('\n');
}

export function promptImplementRevisions(
    state: PipelineState,
    affectedFiles: readonly string[] | null,
    baseBranch: string,
): string {
    const { tasks } = state;
    const stateHeader = buildImplementStateHeader(state, 'revision');
    const maxCodeReviewIter = tasks.reduce((m, t) => Math.max(m, t.iterations), 0);
    // Pre-flight rejection also routes back to implement but doesn't bump
    // `iterations` (it's not a Claude review round — see
    // taskPhasePreflightRejected). Detect it so the revision prompt still
    // points Codex at review.md (which contains the BLOCKED block listing
    // pre-flight issues to fix). Without this branch, the prompt's
    // reviewLines would be empty and Codex wouldn't be told to address the
    // pre-flight findings (Codex P1 on the prior iteration of the fix).
    const maxPreflightRejections = tasks.reduce(
        (m, t) => Math.max(m, t.status.phases.code_review?.preflight_rejections_current_loop ?? 0),
        0,
    );
    // Pre-flight takes priority when present — the orchestrator rejected the
    // submission before any further code-review work, even if prior real
    // review rounds also had findings. Mutually exclusive routing simplifies
    // Codex's task: address the pre-flight now, get back into a state where
    // the real review can run, then any unresolved prior findings will
    // surface in the next real review round naturally.
    // (Codex P2 on the prior iteration: pre-flight after a real review round
    // was rendering review-revision instructions instead of pre-flight
    // instructions in the mixed-history case.)
    const hasPreflightFindings = maxPreflightRejections > 0;
    const hasReviewFindings = maxCodeReviewIter > 0 && !hasPreflightFindings;
    const iterationN = maxCodeReviewIter + 1;
    const priorRound = maxCodeReviewIter;
    const iterBanner = hasPreflightFindings
        ? `[ITERATION ${iterationN} — addressing pre-flight rejection]`
        : `[ITERATION ${iterationN} — addressing code review round ${priorRound}]`;
    const handoffAppend = hasPreflightFindings
        ? `## Iteration ${iterationN} — addressing pre-flight rejection`
        : `## Iteration ${iterationN} — addressing review round ${priorRound}`;
    const reviewLines = hasReviewFindings
        ? tasks.map(t =>
            `- \`${t.taskId}\` → read \`tasks/${t.taskId}/review.md\` (most recent \`## Round ${priorRound}\` section only — earlier rounds are already addressed)`
        ).join('\n')
        : hasPreflightFindings
            ? tasks.map(t =>
                `- \`${t.taskId}\` → read \`tasks/${t.taskId}/review.md\` (\`## Validation Gate\` / \`## Pre-Flight Rejection\` block). Follow whichever framing it carries: fix the handoff, fix the code, or both.`
            ).join('\n')
            : '';

    return render('implement-revisions.md', {
        ...roleView(state),
        projectName: config.projectName,
        taskScope: tasks.length > 1 ? 'a bundle of related tasks' : `task "${tasks[0].taskId}"`,
        stateHeader,
        startup: startupFor(rolesOf(state).implementer),
        affectedFilesBlock: buildAffectedFilesBlock(affectedFiles, baseBranch),
        iterBanner,
        handoffAppend,
        hasReviewFindings,
        hasPreflightFindings,
        iterationN,
        priorRound,
        reviewLines,
        tightenLine: iterationN >= 3 ? ` (note: round ${iterationN} is tightening — prefer to defer nits).` : '',
        phaseCommands: phaseCommands(tasks.map(t => t.taskId), 'implement', 'done'),
    });
}

export function promptImplementReroute(
    state: PipelineState,
    isResumedSession = false,
    affectedFiles?: readonly string[] | null,
    baseBranch?: string,
    isInteractiveContinuation = false,
): string {
    const { tasks } = state;
    const stateHeader = buildImplementStateHeader(state, 'reroute');
    const taskIds = tasks.map(t => t.taskId);
    // Banner derivation rule:
    // - **Single task**: anchor with the task's own reroute count. Round numbers
    //   are unambiguous here, and the strong "you've been sent back N times"
    //   reminder is most valuable on repeat reroutes.
    // - **Bundle**: tasks may legally carry mixed reroute counts (e.g., task A
    //   entering round 1 alongside task B entering round 2). A single
    //   bundle-wide round number would mislead at least one task per the
    //   anchoring problem Codex flagged. Use a neutral banner and defer to the
    //   per-task `taskLines` below for round-specific direction.
    const roundBanner = tasks.length === 1
        ? (() => {
            const rerouteCount = tasks[0].rerouteCount;
            const priorReroutes = rerouteCount - 1;
            return rerouteCount >= 2
                ? `⚠️  **THIS IS REROUTE ROUND ${rerouteCount} FOR THIS TASK.** You have already been sent back ${priorReroutes} time${priorReroutes === 1 ? '' : 's'} before this one. This prompt is **not** a duplicate of the previous reroute you already addressed — a human decided to reroute this task and wrote **new** amendment feedback on top of the reroute #${priorReroutes} amendment. If your session memory says "I just finished this," that memory is from the PRIOR round. The spec has additional amendments since then. If your handoff.md references reroute round ${rerouteCount - 1} or earlier, it is out-of-date — the current round is ${rerouteCount}.\n\n`
                : `**This is the first reroute for this task.** A human decided this task needed a spec amendment after implementation began, wrote it into spec.md, and rerouted the task.\n\n`;
        })()
        : `⚠️  **This is a reroute round for a bundle of tasks.** Each task carries its own reroute count — see the per-task lines below for the round number and amendment heading specific to each task. Do **not** assume a single bundle-wide round: a bundle can mix tasks on different reroute rounds. A human decided these tasks needed spec amendments after implementation began, wrote the amendments, and rerouted the bundle with **new** feedback. If your session memory says "I just finished this," that memory is from a prior round — re-read each task's amended spec before changing anything.\n\n`;
    // Per-task heading direction. Each task carries its OWN reroute_count
    // (mixed-count bundles are legal), so the prompt names the exact heading
    // each task's amendment lives under rather than relying on a single
    // bundle-wide round number. Round 1 uses the bare `## Amendment` form;
    // round 2+ uses `## Amendment Round N` where N === t.rerouteCount (the
    // post-increment value already reflects the round being entered).
    const taskLines = tasks.map(t => {
        const exemptInfo = getRerouteExemptInfo(t);
        if (exemptInfo.exempt) {
            if (isAdvancingPriorVerdict(exemptInfo.priorVerdict)) {
                return `- \`${t.taskId}\`: "${t.title}" — EXEMPT from this reroute's amendment: its spec was NOT amended (prior code review approved this task; it rides the bundle while a sibling's spec gap is fixed). Do NOT look for an Amendment section in tasks/${t.taskId}/spec.md. Re-verify this task only where a sibling's amendment changes shared behavior. Your previous handoff is at tasks/${t.taskId}/handoff.md.`;
            }
            return `- \`${t.taskId}\`: "${t.title}" — EXEMPT from amendment (verdict was \`${exemptInfo.priorVerdict}\`). There is no Amendment section in tasks/${t.taskId}/spec.md. Your prior review findings at ${priorReviewReference(t.taskId)} remain binding — read that file and address ALL findings from the most recent review round before submitting. Do NOT treat this task as passing. Your previous handoff is at tasks/${t.taskId}/handoff.md.`;
        }
        const expectedHeading = t.rerouteCount <= 1
            ? '`## Amendment`'
            : `\`## Amendment Round ${t.rerouteCount}\``;
        return `- \`${t.taskId}\`: "${t.title}" (entering reroute round ${t.rerouteCount}) — a human amended the spec and rerouted this task after implementation began. Locate ${expectedHeading} in tasks/${t.taskId}/spec.md: it holds the newest requirements and wins where it conflicts with an earlier section; earlier sections (the original ACs and prior amendment rounds) stay binding wherever their work is not yet implemented. Your previous handoff is at tasks/${t.taskId}/handoff.md (use it only if it has been filled in).${archivedReviewGuidance(t.taskId)}`;
    }).join('\n');

    const preamble = isResumedSession
        ? 'Your session is being continued with spec amendments. The spec has been updated since your last turn — new ACs, new sections, or revised requirements have been added. The prior implementation round may be complete or partial, so confirm the current state from the worktree rather than from memory: this round’s scope is the amendment plus any unfinished work from the original ACs and earlier amendment rounds.'
        : isInteractiveContinuation
            ? 'A human amended spec.md after implementation began and rerouted the task. This is a fresh agent session. The prior implementation round may be complete or partial. Read the updated spec to identify new or revised requirements and check the current checkout for any unfinished work from the original ACs and earlier amendment rounds.'
            : 'A human decided this task needed a spec amendment after implementation began, wrote the amendment into spec.md, and rerouted the task. The spec has been updated in place — new ACs, new sections, or revised requirements have been added since you last read it. This is a fresh agent session, **not** a resume of a prior session — that refers to the session, not to whether the prior implementation round finished. The prior implementation round may be complete or partial: this round’s scope is the amendment plus any unfinished work from the original ACs and earlier amendment rounds.';
    const startup = isResumedSession && rolesOf(state).implementer !== 'claude' ? '' : startupFor(rolesOf(state).implementer);
    const groundingRule = isResumedSession
        ? 'Grounding rule: re-read the amended spec.md, and handoff.md if it has been filled in, before changing anything. The spec has new requirements — do not assume your prior memory of the spec is complete.'
        : isInteractiveContinuation
            ? 'Grounding rule: read the amended spec and any completed handoff before changing anything. Inspect the current checkout to establish what is already implemented.'
            : 'Grounding rule: re-open the amended spec, and the current handoff if it has been filled in, before changing anything. Session memory is stale by design on reroute rounds.';

    return render('implement-reroute.md', {
        ...roleView(state),
        projectName: config.projectName,
        taskScope: tasks.length > 1 ? 'a bundle of tasks' : `task "${tasks[0].taskId}"`,
        stateHeader,
        startup,
        roundBanner,
        preamble,
        groundingRule,
        risksBlock: buildKnownRisks(taskIds),
        pitfallsBlock: buildRelevantPitfalls(taskIds),
        contextBlock: buildContextBlock(taskIds),
        blastRadiusBlock: buildBlastRadiusBlock(taskIds, resolveBlastRadiusRoot(taskIds)),
        affectedFilesBlock: buildAffectedFilesBlock(affectedFiles, baseBranch),
        taskLines,
        phaseCommands: phaseCommands(taskIds, 'implement', 'done'),
    });
}

// Resolve the archive from disk at render time: a process may die after the
// reroute reset and a later plain `canon run` must still point at the durable
// prior findings. A stub-only or incomplete reset has no archive, so retain
// the binding-findings wording without inventing a filename that does not exist.
function priorReviewReference(taskId: string): string {
    return newestArchivedReview(taskId) ?? `tasks/${taskId}/review.md`;
}

function newestArchivedReview(taskId: string): string | null {
    try {
        const archive = findNewestReviewArchive(taskDirFor(taskId));
        return archive ? `tasks/${taskId}/${archive}` : null;
    } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
        throw error;
    }
}

function archivedReviewGuidance(taskId: string): string {
    const archivedReview = newestArchivedReview(taskId);
    return archivedReview
        ? ` Prior review findings are archived at ${archivedReview}: read it; its unresolved findings remain binding unless the amendment supersedes them. Blocking findings (correctness bugs, risks, spec gaps) are in this round's scope; optional nits are not, and findings the worktree already resolves need no further work. Gaps listed under "Test Gaps Carried to QA" are out of scope unless the amendment names them: an acceptance criterion that review marks Partial with the note \`test gap only\` is not unfinished work for this round. This exception overrides every instruction in this prompt that keeps unfinished or unmet ACs in scope; do not plan or write those tests.`
        : '';
}

/**
 * Defense-in-depth check against the historical "pre-flight rejection counts
 * as a Claude review round" bug. If review.md lacks a `## Stage 1` heading
 * for ANY task in the bundle, the prior "round" was a pre-flight rejection
 * (or template, or missing entirely) — not a real Stage 1 + Stage 2 review.
 * In that case we must use the Round-1 prompt so Claude fills the AC table
 * from scratch, regardless of what iteration counters say.
 *
 * This guards two scenarios the iteration-counter fix alone can't catch:
 *   1. Legacy status files whose counters are already corrupted from past
 *      pre-flight rejections.
 *   2. Future regressions that bump iteration counters incorrectly without
 *      writing a real Stage 1 review.
 */
function bundleHasRealPriorReview(taskIds: readonly string[]): boolean {
    return taskIds.every(taskId => {
        // taskDirFor honors CANON_TASKS_DIR_OVERRIDE (test paths) AND the
        // standard worktree+tasks/<id>/ production layout — required for the
        // golden tests in run-task-prompts.test.ts to see the test fixture's
        // review.md at the override path.
        const reviewPath = path.join(taskDirFor(taskId), 'review.md');
        try {
            const content = fs.readFileSync(reviewPath, 'utf8');
            // Stage 1 heading present and review.md isn't the unfilled template.
            // Accept H2 (template-fill path) or H3 when it appears inside a real
            // ## Round N section — not a stray ### in the HTML comment scaffold.
            const hasH2 = /^## Stage 1\b/m.test(content);
            const hasNested = /^## Round \d+\b/m.test(content) && /^### Stage 1\b/m.test(content);
            return (hasH2 || hasNested) && !content.includes('[TASK-ID]');
        } catch {
            return false;
        }
    });
}

export function resolveCodeReviewRound(tasks: readonly TaskContext[]): { isRound1: boolean; roundN: number; maxIter: number } {
    const rawMaxIter = tasks.reduce((max, t) => Math.max(max, t.iterations), 0);
    const maxIter = bundleHasRealPriorReview(tasks.map(t => t.taskId)) ? rawMaxIter : 0;
    return { isRound1: maxIter === 0, roundN: maxIter + 1, maxIter };
}

export type CodeReviewScopeForPrompt = {
    scope: 'full' | 'delta';
    base: string;
    reason: string;
    deltaDiff: ScopedDiff | null;
};

export function coldLensLabel(id: AgentBackendId): string {
    return `cold-${BACKEND_DISPLAY_NAMES[id]}`;
}

export type ColdLensInput = { backend: AgentBackendId; label: string; findings?: string; path?: string; range?: string };

export function pinsReviewRound(roles: RoleConfig): boolean {
    return roles.reviewer === 'agy' || roles.cold_reviewers.includes('agy');
}

export type PinnedReviewRound = { headSha: string; coldRange: string };
export type ColdReviewRange = { baseSha: string; headSha: string; files: readonly string[] };

const COLD_REVIEW_TASK_EXCLUSION = `-- '${TASKS_EXCLUDE_PATHSPEC}'`;

// Leave room for the rest of the prompt in agy's single -p argument.
const COLD_REVIEW_FILE_LIST_BYTE_CAP = 50_000;

const COLD_REVIEW_AGY_TEMPLATE = `You are a cold code reviewer for {{projectName}}. Review one commit range adversarially. You have no spec, plan, or task context, and you must not look for any.

Review range: \`{{{range}}}\`. Inspect it with \`git diff {{{range}}} {{{taskExclusion}}}\`. For surrounding context, read files at the reviewed commit with \`git show {{{headSha}}}:<path>\`. Review only this range.

Changed files in review scope:
{{{fileList}}}
{{#omittedPaths}}

{{omittedPaths}} changed paths omitted from the inline list. Retrieve the full list with \`git diff --name-only --no-renames {{{range}}} {{{taskExclusion}}}\`.
{{/omittedPaths}}

Rules:
- Do not open, list, or search anything under \`tasks/\`.
- This is a read-only review. Do not create, modify, or delete any file. Do not run commands that change the repository or worktree.
- Report correctness bugs, missed cases, broken contracts, and behavior changes without a test. Skip wording and style.
- You may search other code files for existing guards, checks, or invariants the changed code should follow.

Report one entry per finding, most severe first. Start each with the format below, then explain the concrete input or state and the wrong result.

[P1] <short title> — <path>:<line>

Use P1 for data loss, security, or a broken core path, P2 for a real bug on a narrower path, and P3 for a minor defect. If you find nothing, reply with exactly: No findings.
`;

export function promptColdReviewAgy(range: ColdReviewRange): string {
    const files = range.files.filter(file => file !== 'tasks' && !file.startsWith('tasks/'));
    const lines: string[] = [];
    let bytes = 0;
    for (const file of files) {
        const line = `- \`${file}\``;
        bytes += Buffer.byteLength(line, 'utf8') + 1;
        if (bytes > COLD_REVIEW_FILE_LIST_BYTE_CAP) break;
        lines.push(line);
    }
    return renderTemplate(COLD_REVIEW_AGY_TEMPLATE, {
        projectName: config.projectName,
        range: `${range.baseSha}..${range.headSha}`,
        headSha: range.headSha,
        taskExclusion: COLD_REVIEW_TASK_EXCLUSION,
        fileList: files.length ? lines.join('\n') : '- (no files in review scope)',
        omittedPaths: files.length - lines.length,
    });
}

export function promptAnchoredReview(state: PipelineState, input: {
    baseBranch: string;
    diff: ScopedDiff | null;
    scope: CodeReviewScopeForPrompt;
    pin: PinnedReviewRound | null;
    carryTestGaps: boolean;
}): string {
    const { tasks } = state;
    const { isRound1, roundN } = resolveCodeReviewRound(tasks);
    const taskPaths = tasks.map(({ taskId }) => {
        const dir = `tasks/${taskId}`;
        const prior = isRound1 ? '' : `, \`${dir}/review.md\``;
        return `- \`${dir}/spec.md\`, \`${dir}/handoff.md\`${prior}`;
    }).join('\n');
    const isDelta = input.scope.scope === 'delta';
    const diff = isDelta ? null : input.diff;
    return render('code-review-anchored.md', {
        isRound1, roundN, priorIteration: roundN, iteration: roundN, taskPaths,
        scopeWord: isDelta ? 'Delta' : 'Full',
        scopeBase: input.scope.base,
        fullRange: `${input.baseBranch}...${input.pin?.headSha ?? 'HEAD'}`,
        hasDiff: diff !== null,
        diffContent: diff?.diff ?? '',
        diffTruncated: diff?.truncated ?? false,
        carryTestGaps: input.carryTestGaps,
    });
}

export function promptColdReviewClaude(input: {
    diff: ScopedDiff | null; coldRange: string; scopeWord: 'Full' | 'Delta'; pinned: boolean;
}): string {
    return render('code-review-cold.md', {
        coldLabel: coldLensLabel('claude'),
        coldRange: input.coldRange,
        scopeWord: input.scopeWord,
        pinned: input.pinned,
        hasDiff: input.diff !== null,
        diffContent: input.diff?.diff ?? '',
        diffTruncated: input.diff?.truncated ?? false,
        taskExclusion: COLD_REVIEW_TASK_EXCLUSION,
    });
}

export function promptCodeReview(
    state: PipelineState,
    baseBranch?: string,
    scopedDiff: ScopedDiff | null = null,
    coldLenses: readonly ColdLensInput[] | null = null,
    scopeInfo: CodeReviewScopeForPrompt | null = null,
    outOfScopeFiles: readonly string[] = [],
    pin: PinnedReviewRound | null = null,
    carryTestGaps = false,
    anchoredFindings: string | null = null,
    lensEvidence: 'inline' | 'by_path' = 'inline',
): string {
    const roles = rolesOf(state);
    if (pinsReviewRound(roles) && !pin) throw new Error('Pinned code_review prompts need the pinned head SHA');
    const { tasks } = state;
    // Force Round 1 if any task's review.md lacks a real prior Stage 1 review —
    // see bundleHasRealPriorReview docstring for the bug class this prevents.
    const { maxIter, isRound1, roundN } = resolveCodeReviewRound(tasks);
    const resolvedBaseBranch = baseBranch ?? getBaseBranch(tasks.map(t => t.taskId));
    const isDeltaScope = scopeInfo?.scope === 'delta';
    const effectiveScopedDiff = isDeltaScope ? null : scopedDiff;
    const hasDiff = effectiveScopedDiff !== null;
    const priorIteration = roundN;
    const diffView = hasDiff
        ? {
            hasDiff,
            baseBranch: resolvedBaseBranch,
            diffContent: effectiveScopedDiff.diff,
            diffTruncated: effectiveScopedDiff.truncated,
        }
        : {
            hasDiff,
            baseBranch: resolvedBaseBranch,
            diffContent: '',
            diffTruncated: false,
        };

    const taskLines = isRound1
        ? tasks.map(t =>
            `- \`${t.taskId}\`: read tasks/${t.taskId}/handoff.md and cross-reference tasks/${t.taskId}/spec.md ACs`
        ).join('\n')
        : tasks.map(t =>
            `- \`${t.taskId}\`: read \`tasks/${t.taskId}/spec.md\`, the prior rounds in \`tasks/${t.taskId}/review.md\`, and the Iteration ${priorIteration} section of \`tasks/${t.taskId}/handoff.md\``
        ).join('\n');
    const tightenLine = roundN >= 3
        ? `**Round ${roundN} synthesis discipline.** The lenses report all findings by charter. At synthesis, drop \`optional cleanup/nit\` and wording-only findings from the verdict — fold or omit them. Only \`correctness bug\` and \`spec gap\` drive the verdict now. If after filtering your only finding is a wording preference, approve.${carryTestGaps ? ' Test gaps are not nits: keep every `test-gap` finding and, when this round carries gaps, record it under "Test Gaps Carried to QA". A test problem that is not a test gap is a `code-bug` and still drives the verdict.' : ''}`
        : '';

    const evidenceDir = `tasks/${tasks[0].taskId}`;
    const inputs: readonly ColdLensInput[] = coldLenses ?? roles.cold_reviewers.map(backend => ({ backend, label: coldLensLabel(backend) }));
    const lenses = roles.cold_reviewers.length > 0 ? inputs.map(lens => ({
        ...lens,
        heading: `Cold-${BACKEND_DISPLAY_NAMES[lens.backend]}`,
        hasFindings: lens.findings !== undefined,
        path: lens.path ?? `${evidenceDir}/review-cold-${lens.backend}.md`,
        range: lens.range ?? (lens.backend === 'agy' ? pin?.coldRange
            : lens.backend === 'codex' && isDeltaScope ? `${scopeInfo.base}..HEAD` : undefined),
        reviewedFullDiff: lens.backend === 'codex' && !isDeltaScope,
    })) : [];
    const lensNames = ['anchored', ...lenses.map(lens => lens.label)];
    const lensList = lensNames.length === 1 ? 'the anchored lens'
        : `the ${lensNames.slice(0, -1).join(', ')} and ${lensNames.at(-1)} lenses`;
    return render('code-review-foreman.md', {
        ...roleView(state),
        lensList,
        coldLenses: lenses,
        coldLabelList: lenses.map(lens => lens.label).join(', '),
        hasColdLenses: roles.cold_reviewers.length > 0,
        hasColdClaudeLens: roles.cold_reviewers.includes('claude'),
        coldArchiveIsRecord: roles.cold_reviewers.includes('codex'),
        lensCountPhrase: ['Use the anchored lens input', 'Use both lens inputs', 'Use the three lens inputs', 'Use the four lens inputs'][lenses.length],
        rangeEnd: pin?.headSha ?? 'HEAD',
        coldRangePinned: pin !== null,
        projectName: config.projectName,
        startup: CLAUDE_STARTUP,
        taskScope: tasks.length > 1 ? 'a bundle of tasks' : `task "${tasks[0].taskId}"`,
        taskLines,
        isBundle: tasks.length > 1,
        isRound1,
        roundN,
        priorIteration,
        maxIter,
        tightenLine,
        carryTestGaps,
        ...diffView,
        isDeltaScope,
        scopeWord: isDeltaScope ? 'Delta' : 'Full',
        scopeBase: scopeInfo?.base ?? resolvedBaseBranch,
        scopeReason: scopeInfo?.reason === 'delta'
            ? 'small fix within the files already under review'
            : scopeInfo?.reason ?? (isRound1 ? 'Round 1 (initial review)' : 'full review'),
        deltaBase: scopeInfo?.base ?? '',
        deltaDiffContent: scopeInfo?.deltaDiff?.diff ?? '',
        hasDeltaDiff: scopeInfo?.deltaDiff !== null && scopeInfo?.deltaDiff !== undefined,
        deltaDiffTruncated: scopeInfo?.deltaDiff?.truncated ?? false,
        lensInline: lensEvidence === 'inline',
        anchoredFindings: anchoredFindings ?? '',
        hasAnchoredFindings: anchoredFindings !== null,
        anchoredPath: `${evidenceDir}/review-anchored.md`,
        hasOutOfScopeFiles: outOfScopeFiles.length > 0,
        outOfScopeFilesList: outOfScopeFiles.map(file => `- \`${file}\``).join('\n'),
        phaseCommands: phaseCommands(tasks.map(t => t.taskId), 'code_review', 'done', '<verdict>'),
    });
}

export type QaDocsFreshnessPrompt = { editable: readonly string[]; flagged: readonly string[] };

export function promptQa(state: PipelineState, prTemplate?: string | null,
    docs: QaDocsFreshnessPrompt = { editable: DEFAULT_PROTECTED_DOCS, flagged: [] }): string {
    const { tasks } = state;
    const taskLines = tasks.map(t =>
        `- \`${t.taskId}\`: "${t.title}" → tasks/${t.taskId}/`
    ).join('\n');

    return render('qa.md', {
        ...roleView(state),
        lessonsFragments: tasks.length === 1
            ? `  Append the lesson to \`tasks/${tasks[0].taskId}/lessons.md\`.`
            : [
                '  Append each member’s lesson to that member’s fragment:',
                ...tasks.map(t => `  - Task \`${t.taskId}\`: \`tasks/${t.taskId}/lessons.md\``),
            ].join('\n'),
        docsEditable: docs.editable.map(doc => `\`${doc}\``).join(', '),
        docsFlagged: docs.flagged.map(doc => `\`${doc}\``).join(', '),
        projectName: config.projectName,
        docsScope: tasks.length > 1 ? 'these tasks' : 'this task',
        startup: QA_STARTUP,
        taskScope: tasks.length > 1 ? 'a bundle of tasks' : `task "${tasks[0].taskId}"`,
        taskLines,
        // Bundles skip pr-body.md entirely — don't inject a template that won't be used.
        prTemplate: state.isBundle ? null : (prTemplate ?? null),
        phaseCommands: phaseCommands(tasks.map(t => t.taskId), 'qa', 'done'),
    });
}
