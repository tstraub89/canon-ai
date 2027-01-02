import { lintSpecManifest, parseHandoffPathCell } from '../src/orchestrator/validation.js';
import { scanSpecManifest, blocksToRecords } from '../src/orchestrator/markdown-table.js';
import { resolveQaDocsFreshness } from '../src/orchestrator/phases/qa.js';
import { DEFAULT_PROTECTED_DOCS } from '../src/orchestrator/docs-freshness.js';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';

import { REPO_ROOT } from '../src/orchestrator/env.js';
import { BLAST_RADIUS_HEADING, BLAST_RADIUS_ROOT_ENV } from '../src/orchestrator/blast-radius.js';
import { PITFALLS_DOCS_ROOT_ENV, PITFALLS_HEADING } from '../src/orchestrator/pitfalls.js';
import {
    SPEC_MANIFEST_CONTRACT,
    promptCodeReview,
    promptAnchoredReview,
    promptColdReviewClaude,
    type CodeReviewScopeForPrompt,
    promptImplement,
    promptImplementResume,
    promptImplementParkResume,
    promptImplementReroute,
    promptImplementRevisions,
    promptArtifactFixup,
    ARTIFACT_CITATION_RULE,
    promptPlan,
    promptQa,
    promptSpec,
    promptSpecRevision,
    promptSpecReview,
    promptSpecReviewLens, promptSpecReviewForeman,
} from '../src/orchestrator/prompts/index.js';
import { ANCHORED_LENS_RETURN, COLD_CLAUDE_LENS_RETURN } from './run-task-safety-helpers.js';
import { CODE_REVIEW_PROMPT_BYTE_BUDGET } from '../src/orchestrator/phases/code-review.js';
import { claudePromptArg, runClaude } from '../src/orchestrator/agents/claude.js';
import { CLAUDE_HEADLESS, CLAUDE_STARTUP, CODEX_STARTUP, toResumePrompt } from '../src/orchestrator/prompts/helpers.js';
import type { PipelineState, StatusJson, TaskContext } from '../src/orchestrator/types.js';

const TASK_ID = 'test-pf-001';
const PATTERNS_STUB_PATH = path.resolve('tests/fixtures/patterns.stub.md');
const GOLDEN_PATH = path.resolve('tests/run-task-prompts.golden.json');

type GoldenMap = Record<string, string>;

const goldenTemplate = [
    '# Prompt Fidelity Fixture',
    '',
    '## Validation Required',
    '',
    '- [x] `type-check`',
    '- [x] `test`',
    '- [x] `lint`',
    '',
    '## Design',
    '',
    'The fixture calls `fixtureWidget()`.',
    '',
    '### Affected Files',
    '',
    '| File | Change |',
    '|---|---|',
    '| `fixture/widget/core.ts` | fixture change |',
    '',
].join('\n');

const planTemplate = [
    '# Plan',
    '',
    '1. Placeholder plan step.',
    '',
].join('\n');

const handoffTemplate = [
    '# Implementation Handoff: test-pf-001',
    '',
    '## Changes',
    '',
    '| File | What Changed |',
    '|---|---|',
    '| `src/orchestrator/state.ts` | fixture handoff |',
    '',
    '## Iteration 1 — addressing review round 0',
    '',
    '### Re-run validation (only checks that re-ran)',
    '',
    '| Check | Result | Notes |',
    '|---|---|---|',
    '| `npm test` | Pass | fixture |',
    '',
].join('\n');

// Must include a `## Stage 1` heading so promptCodeReview's
// `bundleHasRealPriorReview` defense-in-depth check treats this fixture as a
// real prior review and selects the Round-N prompt for codeReviewRoundNState.
// Without the heading the check would force Round-1 (the defensive path that
// guards against pre-flight-rejection state) and the round-N golden test
// would no longer exercise the round-N template.
const reviewTemplate = [
    '# Review',
    '',
    '## Stage 1 — Spec Compliance (gate)',
    '',
    '- [x] AC-1: ...',
    '',
    '## Round 1',
    '',
    '- approved',
    '',
].join('\n');

let tmpRoot = '';
let previousBlastRadiusRoot: string | undefined;
let previousPitfallsDocsRoot: string | undefined;
let baseState: PipelineState;
let specRevisionState: PipelineState;
let planState: PipelineState;
let iterState: PipelineState;
let rerouteState: PipelineState;
let codeReviewRoundNState: PipelineState;
function reviewLenses(external: string | null, backend: 'codex' | 'agy' = 'codex') {
    const claudeLens = { backend: 'claude' as const, label: 'cold-Claude', findings: COLD_CLAUDE_LENS_RETURN };
    return external === null ? [claudeLens] : [
        claudeLens, { backend, label: backend === 'agy' ? 'cold-Gemini' : 'cold-Codex', findings: external },
    ];
}

let goldens: GoldenMap = {};

function phase(agent: string, extras: Record<string, unknown> = {}): StatusJson['phases'][keyof StatusJson['phases']] {
    return { status: 'pending', agent, ...extras };
}

function makeStatus(overrides: Partial<StatusJson> = {}): StatusJson {
    return {
        id: TASK_ID,
        title: 'Prompt fidelity fixture',
        status: 'spec',
        created: '2026-05-11',
        updated: '2026-05-11',
        branch: '',
        base_branch: 'main',
        task_size: 'S',
        delicate: false,
        human_spec_gate: false,
        full_send: false,
        worktree: false,
        phases: {
            spec: phase('claude'),
            spec_review: phase('codex'),
            plan: phase('claude'),
            implement: phase('codex'),
            code_review: phase('claude'),
            qa: phase('claude'),
            human_review: phase('human'),
        },
        ...overrides,
    };
}

function makeTask(overrides: Partial<TaskContext> = {}): TaskContext {
    const task = {
        taskId: TASK_ID,
        title: 'Prompt fidelity fixture',
        specReviewVerdict: '' as TaskContext['specReviewVerdict'],
        iterations: 0,
        iterations_current_loop: 0,
        iterations_total: 0,
        rerouteCount: 0,
        status: makeStatus(),
        ...overrides,
    };
    return {
        ...task,
        iterations: task.iterations ?? 0,
        iterations_current_loop: task.iterations_current_loop ?? task.iterations ?? 0,
        iterations_total: task.iterations_total ?? task.iterations_current_loop ?? task.iterations ?? 0,
    };
}

function makeReroutedTask(taskId = TASK_ID, rerouteCount = 1, title = 'Prompt fidelity fixture'): TaskContext {
    const status = makeStatus({ id: taskId, title });
    status.phases.spec_review = phase('codex', { status: 'done', verdict: 'approved' });
    status.phases.implement = phase('codex', { rerouted: true, reroute_count: rerouteCount });
    return makeTask({
        taskId,
        title,
        specReviewVerdict: 'approved',
        rerouteCount,
        status,
    });
}

function makeState(task: TaskContext): PipelineState {
    return {
        tasks: [task],
        provider: 'mixed', tier: 'full',
        isBundle: false,
    };
}

function normalize(value: string): string {
    return value.replaceAll(REPO_ROOT, '<REPO_ROOT>');
}

function outputLineFor(output: string, taskId: string): string {
    return output.split('\n').find(line => line.includes(`\`${taskId}\``)) ?? '';
}

function recordOrAssert(key: string, actual: string): void {
    if (process.env.UPDATE_GOLDENS === '1') {
        goldens[key] = actual;
        return;
    }
    assert.equal(actual, goldens[key]);
}

// Run UPDATE_GOLDENS=1 npm test after intentional template changes to regenerate.
before(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-fidelity-tests-'));
    const blastRadiusRoot = path.join(tmpRoot, 'blast-radius-repo');
    fs.mkdirSync(path.join(blastRadiusRoot, 'docs'), { recursive: true });
    execFileSync('git', ['init', '-q'], { cwd: blastRadiusRoot });
    fs.writeFileSync(path.join(blastRadiusRoot, 'docs/widget.md'), 'fixtureWidget\n');
    execFileSync('git', ['add', '-A'], { cwd: blastRadiusRoot });
    previousBlastRadiusRoot = process.env[BLAST_RADIUS_ROOT_ENV];
    process.env[BLAST_RADIUS_ROOT_ENV] = blastRadiusRoot;
    previousPitfallsDocsRoot = process.env[PITFALLS_DOCS_ROOT_ENV];
    process.env[PITFALLS_DOCS_ROOT_ENV] = path.resolve('tests/fixtures/pitfalls-docs');
    const taskDir = path.join(tmpRoot, TASK_ID);
    fs.mkdirSync(taskDir, { recursive: true });
    fs.writeFileSync(path.join(taskDir, 'status.json'), JSON.stringify(makeStatus(), null, 2));
    fs.writeFileSync(path.join(taskDir, 'spec.md'), goldenTemplate);
    fs.writeFileSync(path.join(taskDir, 'plan.md'), planTemplate);
    fs.writeFileSync(path.join(taskDir, 'handoff.md'), handoffTemplate);
    fs.writeFileSync(path.join(taskDir, 'review.md'), reviewTemplate);
    process.env.CANON_TASKS_DIR_OVERRIDE = tmpRoot;
    process.env.CANON_PATTERNS_MD_PATH = PATTERNS_STUB_PATH;

    const loaded = fs.existsSync(GOLDEN_PATH)
        ? JSON.parse(fs.readFileSync(GOLDEN_PATH, 'utf8')) as GoldenMap
        : {};
    goldens = loaded;

    const baseTask = makeTask();
    baseState = makeState(baseTask);
    specRevisionState = makeState(makeTask({ specReviewVerdict: 'changes_requested' }));
    planState = makeState(makeTask({ specReviewVerdict: 'approved' }));
    iterState = makeState(makeTask({ iterations: 1, iterations_current_loop: 1, iterations_total: 1 }));
    rerouteState = makeState(makeTask({ rerouteCount: 1, specReviewVerdict: 'approved' }));
    codeReviewRoundNState = makeState(makeTask({ iterations: 1, iterations_current_loop: 1, iterations_total: 1 }));
});

const codeReviewRound3State = makeState(makeTask({ iterations: 2, iterations_current_loop: 2, iterations_total: 2 }));

after(() => {
    delete process.env.CANON_TASKS_DIR_OVERRIDE;
    delete process.env.CANON_PATTERNS_MD_PATH;
    if (previousBlastRadiusRoot === undefined) delete process.env[BLAST_RADIUS_ROOT_ENV];
    else process.env[BLAST_RADIUS_ROOT_ENV] = previousBlastRadiusRoot;
    if (previousPitfallsDocsRoot === undefined) delete process.env[PITFALLS_DOCS_ROOT_ENV];
    else process.env[PITFALLS_DOCS_ROOT_ENV] = previousPitfallsDocsRoot;
    if (tmpRoot) {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
    if (process.env.UPDATE_GOLDENS === '1') {
        fs.writeFileSync(GOLDEN_PATH, `${JSON.stringify(goldens, null, 2)}\n`);
    }
});

void test('promptSpec', () => {
    const actual = normalize(promptSpec(baseState));
    recordOrAssert('promptSpec', actual);
});

void test('promptSpecRevision', () => {
    const actual = normalize(promptSpecRevision(specRevisionState));
    recordOrAssert('promptSpecRevision', actual);
});

void test('promptSpecReview', () => {
    const actual = normalize(promptSpecReview(baseState));
    recordOrAssert('promptSpecReview', actual);
});

void test('promptSpecReview_reroute_round1', () => {
    const actual = normalize(promptSpecReview(makeState(makeReroutedTask(TASK_ID, 1))));
    recordOrAssert('promptSpecReview_reroute_round1', actual);
});

void test('promptSpecReview_reroute_round2', () => {
    const actual = normalize(promptSpecReview(makeState(makeReroutedTask(TASK_ID, 2))));
    recordOrAssert('promptSpecReview_reroute_round2', actual);
});

void test('promptSpecReview_reroute_bundle', () => {
    const taskA = makeReroutedTask(TASK_ID, 1);
    const taskBId = 'test-pf-002';
    const taskB = makeReroutedTask(taskBId, 2, 'Bundle peer');
    const taskBDir = path.join(tmpRoot, taskBId);
    fs.mkdirSync(taskBDir, { recursive: true });
    fs.writeFileSync(path.join(taskBDir, 'status.json'), JSON.stringify(taskB.status, null, 2));
    const actual = normalize(promptSpecReview({ tasks: [taskA, taskB], provider: 'mixed', tier: 'full', isBundle: true }));
    recordOrAssert('promptSpecReview_reroute_bundle', actual);
});

void test('promptSpecReview injects the full-send rigor block when status.full_send is true', () => {
    const fullSendState = makeState(makeTask({ status: makeStatus({ full_send: true }) }));
    const actual = normalize(promptSpecReview(fullSendState));
    assert.match(actual, /Full-send mode active/);
    assert.match(actual, /primary rigor layer before implementation/);
});

void test('promptPlan', () => {
    const actual = normalize(promptPlan(planState));
    recordOrAssert('promptPlan', actual);
});

void test('promptPlan_reroute_round1', () => {
    const actual = normalize(promptPlan(makeState(makeReroutedTask(TASK_ID, 1))));
    recordOrAssert('promptPlan_reroute_round1', actual);
});

void test('promptPlan_reroute_bundle', () => {
    const taskA = makeReroutedTask(TASK_ID, 1);
    const taskBId = 'test-pf-003';
    const taskB = makeReroutedTask(taskBId, 2, 'Bundle plan peer');
    const taskBDir = path.join(tmpRoot, taskBId);
    fs.mkdirSync(taskBDir, { recursive: true });
    fs.writeFileSync(path.join(taskBDir, 'status.json'), JSON.stringify(taskB.status, null, 2));
    const actual = normalize(promptPlan({ tasks: [taskA, taskB], provider: 'mixed', tier: 'full', isBundle: true }));
    recordOrAssert('promptPlan_reroute_bundle', actual);
});

void test('promptSpecReview and promptPlan dispatch reroute variants only when implement.rerouted is true', () => {
    const normalSpecReview = normalize(promptSpecReview(baseState));
    const rerouteSpecReview = normalize(promptSpecReview(makeState(makeReroutedTask(TASK_ID, 1))));
    assert.doesNotMatch(normalSpecReview, /reroute amendment review/);
    assert.match(rerouteSpecReview, /reroute amendment review/);

    const normalPlan = normalize(promptPlan(planState));
    const reroutePlan = normalize(promptPlan(makeState(makeReroutedTask(TASK_ID, 1))));
    assert.doesNotMatch(normalPlan, /Reroute Plan/);
    assert.match(reroutePlan, /Reroute Plan/);
});

void test('promptSpecReview and promptPlan reroute bundle lines preserve per-task rounds', () => {
    const taskA = makeReroutedTask(TASK_ID, 1);
    const taskBId = 'test-pf-004';
    const taskB = makeReroutedTask(taskBId, 2, 'Bundle mixed round peer');
    const taskBDir = path.join(tmpRoot, taskBId);
    fs.mkdirSync(taskBDir, { recursive: true });
    fs.writeFileSync(path.join(taskBDir, 'status.json'), JSON.stringify(taskB.status, null, 2));
    const state: PipelineState = { tasks: [taskA, taskB], provider: 'mixed', tier: 'full', isBundle: true };

    const specReviewOutput = normalize(promptSpecReview(state));
    assert.match(specReviewOutput, /test-pf-001.*reroute round 1.*`## Amendment`/);
    assert.match(specReviewOutput, /test-pf-004.*reroute round 2.*`## Amendment Round 2`/);

    const planOutput = normalize(promptPlan(state));
    assert.match(planOutput, /test-pf-001.*reroute round 1.*`## Reroute Plan`/);
    assert.match(planOutput, /test-pf-004.*reroute round 2.*`## Reroute Plan Round 2`/);
});

void test('reroute prompts mark reroute_exempt siblings exempt instead of directing them at an Amendment', () => {
    const gapTask = makeReroutedTask(TASK_ID, 1);
    const exemptId = 'test-pf-005';
    const exemptTask = makeReroutedTask(exemptId, 1, 'Approved sibling riding the bundle');
    const exemptImpl = exemptTask.status.phases.implement as {
        reroute_exempt?: boolean;
        reroute_exempt_prior_verdict?: string;
    };
    exemptImpl.reroute_exempt = true;
    exemptImpl.reroute_exempt_prior_verdict = 'approved';
    const exemptDir = path.join(tmpRoot, exemptId);
    fs.mkdirSync(exemptDir, { recursive: true });
    fs.writeFileSync(path.join(exemptDir, 'status.json'), JSON.stringify(exemptTask.status, null, 2));
    const state: PipelineState = { tasks: [gapTask, exemptTask], provider: 'mixed', tier: 'full', isBundle: true };

    const specReviewOutput = normalize(promptSpecReview(state));
    assert.match(specReviewOutput, /test-pf-001.*reroute round 1.*`## Amendment`/);
    assert.match(specReviewOutput, /test-pf-005.*EXEMPT from this reroute's amendment/);
    assert.doesNotMatch(specReviewOutput, /test-pf-005.*review `## Amendment`/);
    // The template's global per-task steps must defer to the EXEMPT lines,
    // not unconditionally direct the reviewer at an Amendment heading.
    assert.match(specReviewOutput, /EXCEPT tasks whose line above marks them EXEMPT/);

    const planOutput = normalize(promptPlan(state));
    assert.match(planOutput, /test-pf-001.*`## Reroute Plan`/);
    assert.match(planOutput, /test-pf-005.*EXEMPT from this reroute's amendment/);
    assert.doesNotMatch(planOutput, /test-pf-005.*append `## Reroute Plan/);
    assert.match(planOutput, /EXCEPT tasks whose line above marks them EXEMPT/);
    assert.ok(planOutput.indexOf('Feasibility check') > planOutput.indexOf('EXCEPT tasks whose line above marks them EXEMPT'));
    assert.ok(planOutput.indexOf('Feasibility check') < planOutput.indexOf('Do **not** rewrite'));
    assert.match(planOutput, /### Round Scope/);
    assert.doesNotMatch(planOutput, /### Delta/);
    assert.doesNotMatch(outputLineFor(planOutput, exemptId), /Feasibility|Real path/);
    assert.match(planOutput, /Record a problem that involves an EXEMPT sibling under an amended task/);
    assert.ok(planOutput.includes(`canon task phase ${exemptId} plan done`));
    assert.ok(!planOutput.includes(`canon task phase ${exemptId} plan blocked`));

    const implementOutput = normalize(promptImplementReroute(state, false, [], 'main'));
    assert.match(implementOutput, /test-pf-001.*entering reroute round 1.*`## Amendment`/);
    assert.match(implementOutput, /test-pf-005.*EXEMPT from this reroute's amendment/);
    assert.doesNotMatch(implementOutput, /test-pf-005.*Locate `## Amendment/);
    assert.match(implementOutput, /If a task's line above marks it EXEMPT, skip steps 1-2/);
});

for (const priorVerdict of ['changes_requested', 'needs_re_review'] as const) {
    void test(`reroute prompts preserve ${priorVerdict} findings for exempt failing siblings`, () => {
        const gapTask = makeReroutedTask(TASK_ID, 1);
        const exemptId = `test-pf-failing-${priorVerdict.replaceAll('_', '-')}`;
        const exemptTask = makeReroutedTask(exemptId, 1, 'Failing sibling riding the bundle');
        exemptTask.status.phases.code_review = phase('claude', { status: 'pending', verdict: '' });
        const exemptImpl = exemptTask.status.phases.implement as {
            reroute_exempt?: boolean;
            reroute_exempt_prior_verdict?: string;
        };
        exemptImpl.reroute_exempt = true;
        exemptImpl.reroute_exempt_prior_verdict = priorVerdict;
        const exemptDir = path.join(tmpRoot, exemptId);
        fs.mkdirSync(exemptDir, { recursive: true });
        fs.writeFileSync(path.join(exemptDir, 'status.json'), JSON.stringify(exemptTask.status, null, 2));
        fs.writeFileSync(path.join(exemptDir, 'review-prior-1.md'), reviewTemplate);
        const state: PipelineState = { tasks: [gapTask, exemptTask], provider: 'mixed', tier: 'full', isBundle: true };

        const specReviewLine = outputLineFor(normalize(promptSpecReview(state)), exemptId);
        assert.match(specReviewLine, new RegExp(priorVerdict));
        assert.match(specReviewLine, /review-prior-1\.md/);
        assert.doesNotMatch(specReviewLine, /approved/i);

        const planLine = outputLineFor(normalize(promptPlan(state)), exemptId);
        assert.match(planLine, new RegExp(priorVerdict));
        assert.doesNotMatch(planLine, /approved/i);

        const implementLine = outputLineFor(normalize(promptImplementReroute(state, false, [], 'main')), exemptId);
        assert.match(implementLine, new RegExp(priorVerdict));
        assert.match(implementLine, /review-prior-1\.md/);
        assert.match(implementLine, /address ALL findings/);
        assert.doesNotMatch(implementLine, /approved/i);
    });
}

for (const builder of ['plan', 'implement'] as const) {
    for (const withArchive of [true, false]) {
        void test(`non-exempt ${builder} reroute archive pointer (${withArchive ? 'with archive' : 'no archive'})`, () => {
            const taskId = `test-pf-archive-${builder}-${String(withArchive)}`;
            const task = makeReroutedTask(taskId, 2);
            const taskDir = path.join(tmpRoot, taskId);
            fs.mkdirSync(taskDir, { recursive: true });
            fs.writeFileSync(path.join(taskDir, 'status.json'), JSON.stringify(task.status));
            if (withArchive) {
                fs.writeFileSync(path.join(taskDir, 'review-prior-2.md'), reviewTemplate);
                fs.writeFileSync(path.join(taskDir, 'review-prior-10.md'), reviewTemplate);
            }
            const output = builder === 'plan'
                ? promptPlan(makeState(task))
                : promptImplementReroute(makeState(task), false, [], 'main');
            const line = outputLineFor(normalize(output), taskId);
            if (withArchive) {
                assert.ok(line.includes(`tasks/${taskId}/review-prior-10.md`), line);
                assert.doesNotMatch(line, /review-prior-2\.md/);
                assert.match(line, /read it; its unresolved findings remain binding unless the amendment supersedes them/);
                assert.match(line, /optional nits are not/);
                assert.match(line, /"Test Gaps Carried to QA" are out of scope unless the amendment names them/);
                assert.match(line, /Partial with the note `test gap only` is not unfinished work for this round/);
                assert.match(line, /This exception overrides every instruction in this prompt that keeps unfinished or unmet ACs in scope/);
            } else {
                assert.doesNotMatch(line, /review-prior|archived/i);
            }
        });
    }
}

void test('promptImplement_fresh', () => {
    const actual = normalize(promptImplement(baseState, 'fresh', [], 'main'));
    recordOrAssert('promptImplement_fresh', actual);
    assert.ok(goldens.promptImplement_fresh.includes(BLAST_RADIUS_HEADING));
    assert.ok(goldens.promptImplement_fresh.includes('These files are surfaces to check for restatements and sibling paths.'));
    assert.ok(goldens.promptImplement_fresh.includes('`docs/widget.md`'));
});

void test('AC-1: prompt selects pitfalls from spec files when affectedFiles argument is empty', () => {
    const taskId = 'pitfalls-prompt-ac-1';
    const taskDir = path.join(tmpRoot, taskId);
    const patternsPath = path.join(tmpRoot, 'patterns-ac-1.md');
    fs.mkdirSync(taskDir, { recursive: true });
    fs.writeFileSync(path.join(taskDir, 'spec.md'), [
        '# Spec',
        '',
        '## Design',
        '',
        '### Affected Files',
        '',
        '| File | Change |',
        '|---|---|',
        '| `src/a/b.ts` | fixture change |',
        '',
    ].join('\n'));
    fs.writeFileSync(patternsPath, '## Known Pitfalls\n\n### AC-1 matching entry\n\nAC1_MATCHING_SENTINEL cites `src/a/b.ts`.\n');
    const previousPatternsPath = process.env.CANON_PATTERNS_MD_PATH;
    process.env.CANON_PATTERNS_MD_PATH = patternsPath;
    try {
        const status = makeStatus({ id: taskId, title: 'Pitfall prompt fixture' });
        const prompt = promptImplement(makeState(makeTask({ taskId, title: 'Pitfall prompt fixture', status })), 'fresh', [], 'main');
        assert.ok(prompt.includes(PITFALLS_HEADING));
        assert.match(prompt, /### AC-1 matching entry[\s\S]*AC1_MATCHING_SENTINEL/);
    } finally {
        if (previousPatternsPath === undefined) delete process.env.CANON_PATTERNS_MD_PATH;
        else process.env.CANON_PATTERNS_MD_PATH = previousPatternsPath;
    }
});

void test('implement self-check appears in authoring prompts at the required point and is absent on resume', () => {
    const selfCheck = '**Pre-handoff self-check**';
    const selfCheckEnd = 'in handoff.md.';
    const assertSelfCheckOrder = (prompt: string): void => {
        const start = prompt.indexOf(selfCheck);
        assert.ok(start >= 0, 'prompt should include the self-check');
        const end = prompt.indexOf(selfCheckEnd, start);
        assert.ok(end > start, 'self-check should include the Blocker instruction');
        const block = prompt.slice(start, end + selfCheckEnd.length);
        assert.ok(block.indexOf('Test integrity') < block.indexOf('Restatement sweep'));
        assert.ok(block.indexOf('Restatement sweep') < block.indexOf('Sibling parity'));
        assert.match(block, /record it under Blockers in handoff\.md\./);
        return;
    };

    const fresh = promptImplement(baseState, 'fresh', [], 'main');
    const freshCheck = fresh.indexOf(selfCheck);
    assertSelfCheckOrder(fresh);
    assert.ok(freshCheck < fresh.indexOf('Run ALL applicable validation checks'));

    for (const resumed of [false, true]) {
        const reroute = promptImplementReroute(rerouteState, resumed, [], 'main');
        assertSelfCheckOrder(reroute);
        assert.ok(reroute.indexOf(selfCheck) < reroute.indexOf('Re-run ALL applicable validation checks'));
    }

    const revisions = promptImplementRevisions(iterState, [], 'main');
    assertSelfCheckOrder(revisions);
    assert.ok(revisions.indexOf(selfCheck) < revisions.indexOf('Tasks with new review feedback:'));

    const parkResume = promptImplementParkResume(baseState);
    assertSelfCheckOrder(parkResume);
    assert.ok(parkResume.includes(BLAST_RADIUS_HEADING));
    assert.ok(parkResume.includes('`docs/widget.md`'));
    assert.ok(parkResume.includes(PITFALLS_HEADING));
    assert.match(parkResume, /### Fixture pitfall citing the widget[\s\S]*fixture\/widget\/core\.ts/);

    const interruptedResume = promptImplementResume(baseState);
    assert.ok(!interruptedResume.includes(selfCheck));
    assert.ok(!interruptedResume.includes(BLAST_RADIUS_HEADING));
    assert.ok(!goldens.promptImplementRevisions.includes(BLAST_RADIUS_HEADING));
});

void test('numbered implement self-check items stay identical across prompt variants', () => {
    const prompts = [
        promptImplement(baseState),
        promptImplementReroute(rerouteState),
        promptImplementRevisions(iterState, [], 'main'),
    ];
    const numberedItems = prompts.map(prompt => {
        const start = prompt.indexOf('**Pre-handoff self-check**');
        const end = prompt.indexOf('\n\nIf a check finds an edit needed', start);
        assert.ok(start >= 0 && end > start, 'prompt should contain the full self-check block');
        const block = prompt.slice(start, end);
        return [...block.matchAll(/^\d+\. \*\*[^\n]+$/gm)].map(match => match[0]).join('\n');
    });
    assert.match(numberedItems[0], /^1\. \*\*Test integrity\./);
    assert.equal((numberedItems[0].match(/^\d+\./gm) ?? []).length, 3);
    assert.equal(numberedItems[1], numberedItems[0]);
    assert.equal(numberedItems[2], numberedItems[0]);
});

void test('self-check and blast-radius framing stay adopter-neutral across providers', () => {
    for (const provider of ['mixed', 'claude', 'gemini'] as const) {
        const state: PipelineState = { ...baseState, provider };
        const prompts = [
            promptImplement(state),
            promptImplementParkResume(state),
            promptImplementRevisions({ ...iterState, provider }, [], 'main'),
            promptImplementReroute({ ...rerouteState, provider }),
        ];
        for (const prompt of prompts) {
            const start = prompt.indexOf('**Pre-handoff self-check**');
            const end = prompt.indexOf('in handoff.md.', start);
            assert.ok(start >= 0 && end > start);
            const selfCheck = prompt.slice(start, end + 'in handoff.md.'.length);
            assert.doesNotMatch(selfCheck, /src\/|scripts\/|tests\/|templates\/|Codex|Claude/);
        }

        for (const [prompt, nextHeading] of [
            [prompts[0], 'Tasks to implement:'],
            [prompts[1], 'Tasks to implement:'],
            [prompts[3], 'Tasks with amended specs:'],
        ] as const) {
            const start = prompt.indexOf(BLAST_RADIUS_HEADING);
            assert.ok(start >= 0);
            const end = prompt.indexOf(nextHeading, start);
            const map = prompt.slice(start, end < 0 ? undefined : end);
            assert.doesNotMatch(map, /src\/|scripts\/|tests\/|templates\/|Codex|Claude/);
            assert.match(map, /surfaces to check for restatements and sibling paths/);
        }
    }
});

void test('implement prompt omits the blast-radius heading when the root is not a git repository', () => {
    const previous = process.env[BLAST_RADIUS_ROOT_ENV];
    process.env[BLAST_RADIUS_ROOT_ENV] = tmpRoot;
    try {
        assert.doesNotMatch(promptImplement(baseState), /## Blast Radius/);
    } finally {
        if (previous === undefined) delete process.env[BLAST_RADIUS_ROOT_ENV];
        else process.env[BLAST_RADIUS_ROOT_ENV] = previous;
    }
});

void test('implement prompts state red-first evidence and pre-fix commit', () => {
    const fresh = promptImplement(baseState, 'fresh', [], 'main');
    const revisions = promptImplementRevisions(iterState, [], 'main');
    const reroute = promptImplementReroute(rerouteState);
    for (const [prompt, phrase] of [[fresh, /base commit/], [revisions, /HEAD before this round’s edits/], [reroute, /committed HEAD/]] as const) {
        assert.match(prompt, /Red-First Evidence/);
        assert.match(prompt, phrase);
        assert.doesNotMatch(prompt, /Report the red run/);
    }
    assert.match(revisions, /scratch checkout of that commit with only the test applied/);
    assert.match(reroute, /Carry existing Red-First Evidence rows forward/);
    // A reroute rewrites the handoff whole, so new rows go in its one table, not an Iteration subsection.
    assert.match(reroute, /rewritten handoff’s `## Red-First Evidence` table/);
    assert.doesNotMatch(reroute, /this round’s Iteration subsection/);
});

for (const resumed of [false, true]) {
    void test(`reroute red-first verifies backups before clearing leftovers (resumed=${resumed})`, () => {
        const prompt = promptImplementReroute(rerouteState, resumed, [], 'main');
        const checkpoint = prompt.slice(prompt.indexOf('**Bug/flake-fix red-first checkpoint**'));
        const verification = checkpoint.indexOf('Confirm every set-aside copy exists');
        assert.ok(verification >= 0, 'the checkpoint must require backup verification');
        for (const action of [
            'restore their paths to committed contents',
            'remove untracked non-test leftovers from the worktree',
        ]) {
            const actionIndex = checkpoint.indexOf(action);
            assert.ok(actionIndex >= 0, `the checkpoint must direct agents to ${action}`);
            assert.ok(verification < actionIndex, `verify backups before directing agents to ${action}`);
        }
        const redRun = checkpoint.indexOf('Run the red test against that isolated state');
        const restore = checkpoint.indexOf('restore every set-aside file');
        const fix = checkpoint.indexOf('before applying the fix');
        assert.ok(checkpoint.indexOf('remove untracked non-test leftovers from the worktree') < redRun, 'isolate before the red run');
        assert.ok(redRun < restore && restore < fix, 'restore every set-aside file after the red run and before the fix');
        assert.match(checkpoint, /re-apply each noted deletion or rename/);
    });
}

const FULL_REVIEW_SCOPE = { scope: 'full', reason: 'Round 1 (initial review)', base: 'main', deltaDiff: null } as const;

function anchoredPrompt(state: PipelineState, carryTestGaps = false, scope: CodeReviewScopeForPrompt = FULL_REVIEW_SCOPE): string {
    return promptAnchoredReview(state, {
        baseBranch: 'main', scope, carryTestGaps, pin: null, diff: { diff: 'inline full patch', truncated: false },
    });
}

void test('anchored prompts read task files by path, with delta and carry instructions per round', () => {
    const first = anchoredPrompt(baseState);
    assert.match(first, /Round 1 \(implementation iteration 1\)/);
    assert.ok(first.includes('inline full patch'));
    assert.match(first, /Read each file listed below before reviewing/);
    assert.ok(first.includes(`tasks/${TASK_ID}/spec.md`));
    assert.ok(first.includes(`tasks/${TASK_ID}/handoff.md`));
    assert.ok(!first.includes(`tasks/${TASK_ID}/review.md`));
    assert.doesNotMatch(first, /Run Stage 2 this round even if Stage 1 fails/);
    const later = anchoredPrompt(codeReviewRoundNState, true, { scope: 'delta', base: 'prior', reason: 'delta', deltaDiff: null });
    assert.match(later, /Round 2.*review scope: Delta/i);
    assert.ok(later.includes(`tasks/${TASK_ID}/review.md`));
    assert.match(later, /Read the Iteration 2 section.*red-first evidence across the whole handoff.*latest filled Self-Check row/);
    assert.match(later, /Retrieve the full task diff with `git diff main\.\.\.HEAD`/);
    assert.doesNotMatch(later, /inline full patch/);
    assert.match(later, /Run Stage 2 this round even if Stage 1 fails.*product-code `file:line`/);
});

void test('anchored prompt stays within budget for an oversized spec', () => {
    const specPath = path.join(tmpRoot, TASK_ID, 'spec.md');
    const spec = fs.readFileSync(specPath, 'utf8');
    const marker = 'FULL-SPEC-TEXT-SENTINEL';
    try {
        fs.appendFileSync(specPath, marker.repeat(10_000));
        assert.ok(fs.statSync(specPath).size > CODE_REVIEW_PROMPT_BYTE_BUDGET);
        const prompt = anchoredPrompt(baseState);
        assert.ok(prompt.includes(`tasks/${TASK_ID}/spec.md`));
        assert.ok(!prompt.includes(marker));
        assert.ok(Buffer.byteLength(claudePromptArg(prompt, { interactive: false, resumeId: null, headlessMode: 'lens' })) <= CODE_REVIEW_PROMPT_BYTE_BUDGET);
    } finally {
        fs.writeFileSync(specPath, spec);
    }
});

void test('cold-Claude prompt supplies only the spec-blind diff and retrieval range', () => {
    const prompt = promptColdReviewClaude({
        diff: { diff: 'reviewed patch', truncated: true }, coldRange: 'prior..pinned', scopeWord: 'Delta', pinned: true,
    });
    assert.match(prompt, /Delta review range: `prior\.\.pinned`/);
    assert.match(prompt, /reviewed patch/);
    assert.ok(prompt.includes("git diff prior..pinned -- ':(top,exclude)tasks'"));
    assert.match(prompt, /Treat those hunks as reviewed text/);
    assert.doesNotMatch(prompt, /spec\.md|handoff\.md|review\.md|acceptance criteria|tasks\//i);
});

void test('task artifact prompts carry the canonical file citation rule', () => {
    const prompts = [
        promptImplement(baseState),
        promptImplementRevisions(iterState, [], 'main'),
        promptImplementReroute(rerouteState),
        promptCodeReview(baseState),
        promptCodeReview(codeReviewRoundNState),
        promptQa(baseState),
    ];
    for (const prompt of prompts) assert.ok(prompt.includes(ARTIFACT_CITATION_RULE));
    const implementFixup = normalize(promptArtifactFixup({ phase: 'implement', findings: ['tasks/test-pf-001/handoff.md:1: `gone.ts` — missing file', 'other'], artifacts: ['tasks/test-pf-001/handoff.md'], attempt: 1, maxAttempts: 2 }));
    const qaFixup = normalize(promptArtifactFixup({ phase: 'qa', findings: ['tasks/test-pf-001/done.md:1: `gone.ts` — missing file'], artifacts: ['tasks/test-pf-001/done.md', 'tasks/test-pf-001/pr-body.md'], attempt: 2, maxAttempts: 2 }));
    const reviewFixup = normalize(promptArtifactFixup({ phase: 'code_review', findings: ['tasks/test-pf-001/review.md:1: `gone.ts` — missing file'], artifacts: ['tasks/test-pf-001/review.md'], attempt: 1, maxAttempts: 2 }));
    assert.doesNotMatch(reviewFixup, /commits after this turn|git commit/i);
    assert.match(reviewFixup, /before acting on the review/i);
    assert.match(reviewFixup, /do not change any verdict checkbox or finding/i);
    for (const [key, prompt] of [['promptArtifactFixup_implement', implementFixup], ['promptArtifactFixup_qa', qaFixup], ['promptArtifactFixup_code_review', reviewFixup]] as const) {
        assert.ok(prompt.includes(ARTIFACT_CITATION_RULE));
        assert.match(prompt, /phase is already complete/);
        assert.match(prompt, /do not run `canon task phase`/);
        recordOrAssert(key, prompt);
    }
});

void test('promptImplement renders empty affected-files branch', () => {
    const actual = normalize(promptImplement(baseState, 'fresh', [], 'main'));
    assert.match(actual, /No prior commits on this task's branch yet/);
    assert.match(actual, /every check runs unconditionally on this first implement pass/);
});

void test('implement prompt reports when the spec has no Affected Files table', () => {
    const specPath = path.join(tmpRoot, TASK_ID, 'spec.md');
    const originalSpec = fs.readFileSync(specPath, 'utf8');
    fs.writeFileSync(specPath, '# Fixture spec\n\n## Design\n\nNo Affected Files table here.\n');
    try {
        const actual = normalize(promptImplement(baseState, 'fresh', [], 'main'));
        assert.match(actual, /^- Relevant files: none \(spec has no Affected Files table\)$/m);
    } finally {
        fs.writeFileSync(specPath, originalSpec);
    }
});

void test('implement prompt builders render an unreadable committed diff conservatively', () => {
    for (const actual of [
        promptImplement(baseState, 'fresh', null, 'main'),
        promptImplementRevisions(iterState, null, 'main'),
        promptImplementReroute(baseState, false, null, 'main'),
    ]) {
        assert.match(actual, /committed diff vs the base branch could not be determined/);
        assert.match(actual, /Apply the full default check matrix/);
        assert.match(actual, /run every check unconditionally/);
        assert.doesNotMatch(actual, /No prior commits/);
    }
});

void test('promptImplement renders affected files when provided', () => {
    const actual = normalize(promptImplement(baseState, 'fresh', ['src/a.ts', 'src/b.ts'], 'main'));
    assert.match(actual, /## Committed diff vs base branch/);
    assert.match(actual, /- `src\/a\.ts`/);
    assert.match(actual, /- `src\/b\.ts`/);
    assert.match(actual, /vs `main`/);
});

void test('promptImplementRevisions', () => {
    const actual = normalize(promptImplementRevisions(iterState, [], 'main'));
    recordOrAssert('promptImplementRevisions', actual);
    assert.ok(!goldens.promptImplementRevisions.includes(BLAST_RADIUS_HEADING));
});

void test('toResumePrompt strips CODEX_STARTUP from spec-review, fresh-implement, and implement-revisions prompts', () => {
    const specReview = promptSpecReview(baseState);
    const implementFresh = promptImplement(baseState, 'fresh', [], 'main');
    const implementRevisions = promptImplementRevisions(iterState, [], 'main');

    for (const rendered of [specReview, implementFresh, implementRevisions]) {
        const resumed = toResumePrompt(rendered);
        assert.ok(!resumed.includes(CODEX_STARTUP));
        assert.ok(resumed.startsWith('[Resumed session'));
    }
});

void test('promptImplementRevisions selects review-findings branch when preflight counter is 0 and iterations >= 1', () => {
    const reviewFindingsTask = makeTask({
        iterations: 1,
        iterations_current_loop: 1,
        iterations_total: 1,
        status: makeStatus({
            phases: {
                ...makeStatus().phases,
                code_review: phase('claude', { preflight_rejections_current_loop: 0 }),
            },
        }),
    });

    const output = normalize(promptImplementRevisions(makeState(reviewFindingsTask), [], 'main'));

    assert.match(output, /addressing code review round \d+/);
    assert.doesNotMatch(output, /addressing pre-flight handoff rejection/);
});

void test('promptImplementRevisions selects pre-flight branch when preflight counter is >= 1', () => {
    const preflightTask = makeTask({
        iterations: 0,
        iterations_current_loop: 0,
        iterations_total: 0,
        status: makeStatus({
            phases: {
                ...makeStatus().phases,
                code_review: phase('claude', { preflight_rejections_current_loop: 1 }),
            },
        }),
    });

    const output = normalize(promptImplementRevisions(makeState(preflightTask), [], 'main'));

    assert.match(output, /addressing pre-flight rejection/);
    assert.doesNotMatch(output, /addressing pre-flight handoff rejection/);
    assert.doesNotMatch(output, /addressing code review round/);
    assert.doesNotMatch(output, /input-validation failure/);
    assert.doesNotMatch(output, /Fix the handoff itself/);
    assert.doesNotMatch(output, /Source-code changes are usually unnecessary/);
    assert.match(output, /review\.md/);
    assert.match(output, /Validation Gate|Pre-Flight Rejection/);
    assert.match(output, /fix the handoff, fix the code, or both/);
});

void test('promptImplementReroute', () => {
    const actual = normalize(promptImplementReroute(rerouteState, false, [], 'main'));
    recordOrAssert('promptImplementReroute', actual);
    assert.ok(goldens.promptImplementReroute.includes(BLAST_RADIUS_HEADING));
    assert.ok(goldens.promptImplementReroute.includes('`docs/widget.md`'));
});

void test('promptImplementReroute_resumed', () => {
    const actual = normalize(promptImplementReroute(rerouteState, true, [], 'main'));
    recordOrAssert('promptImplementReroute_resumed', actual);
});

// Regression: a bundle of tasks at mixed reroute counts must NOT receive a single
// bundle-wide round number in the banner (Codex P2 — anchoring problem: task A
// entering reroute #1 was previously told the bundle was on "round 3 / reroute #2"
// because the banner was derived from max(rerouteCount) across the bundle).
void test('promptImplementReroute mixed-bundle banner is neutral and per-task lines are correct', () => {
    const taskA = makeTask({ rerouteCount: 1 });
    const taskBId = 'test-pf-002';
    const taskBStatus = makeStatus({ id: taskBId, title: 'Bundle peer' });
    const taskB = makeTask({
        taskId: taskBId,
        title: 'Bundle peer',
        rerouteCount: 2,
        status: taskBStatus,
    });
    // Materialize task B's directory so context helpers (taskDirFor) find it.
    const taskBDir = path.join(tmpRoot, taskBId);
    fs.mkdirSync(taskBDir, { recursive: true });
    fs.writeFileSync(path.join(taskBDir, 'status.json'), JSON.stringify(taskBStatus, null, 2));
    fs.writeFileSync(path.join(taskBDir, 'spec.md'), goldenTemplate);

    const bundleState: PipelineState = { tasks: [taskA, taskB], provider: 'mixed', tier: 'full', isBundle: true };
    const output = normalize(promptImplementReroute(bundleState, false, [], 'main'));

    // Banner is neutral and explicitly disclaims a single bundle-wide round.
    assert.match(output, /This is a reroute round for a bundle of tasks/);
    assert.match(output, /Each task carries its own reroute count/);
    assert.match(output, /a bundle can mix tasks on different reroute rounds/);

    // A bundle must not inherit the single-task strong anchor.
    assert.doesNotMatch(output, /THIS IS REROUTE ROUND \d+ FOR THIS TASK/);

    // Per-task lines name the correct heading for each task's own reroute count.
    assert.match(output, /test-pf-001.*entering reroute round 1.*`## Amendment`/);
    assert.match(output, /test-pf-002.*entering reroute round 2.*`## Amendment Round 2`/);
});

// Regression: a single task at reroute #2+ should retain the strong "you've been
// sent back N times" banner — that anchoring is unambiguous for a single task.
void test('promptImplementReroute single-task at reroute #2 retains strong-anchor banner', () => {
    const task = makeTask({ rerouteCount: 2, specReviewVerdict: 'approved' });
    const state: PipelineState = { tasks: [task], provider: 'mixed', tier: 'full', isBundle: false };
    const output = normalize(promptImplementReroute(state, false, [], 'main'));

    assert.match(output, /THIS IS REROUTE ROUND 2 FOR THIS TASK/);
    assert.match(output, /sent back 1 time before this one/);
    // Per-task line for round 2 uses the `## Amendment Round 2` heading form.
    assert.match(output, new RegExp(`${TASK_ID}.*entering reroute round 2.*\`## Amendment Round 2\``));
});

void test('promptCodeReview_round1', () => {
    const actual = normalize(promptCodeReview(baseState, 'main', null, reviewLenses('No findings.'), null, [], null, false, ANCHORED_LENS_RETURN));
    recordOrAssert('promptCodeReview_round1', actual);
});

void test('carrying code-review test gaps is opt-in and has provider and round goldens', () => {
    const gemini = (state: PipelineState): PipelineState => ({ ...state, provider: 'gemini' });
    const claude = (state: PipelineState): PipelineState => ({ ...state, provider: 'claude' });
    const carryRounds = {
        promptCodeReview_carry_round1: promptCodeReview(baseState, 'main', null, reviewLenses('No findings.'), null, [], null, true, ANCHORED_LENS_RETURN),
        promptCodeReview_carry_round3: promptCodeReview(codeReviewRound3State, 'main', null, reviewLenses('No findings.'), null, [], null, true, ANCHORED_LENS_RETURN),
        claude_code_review_carry_round1: promptCodeReview(claude(baseState), 'main', null, reviewLenses(null), null, [], null, true, ANCHORED_LENS_RETURN),
        gemini_code_review_carry_round1: promptCodeReview(gemini(baseState), 'main', null, reviewLenses('No findings.', 'agy'), null, [], AGY_PIN, true, ANCHORED_LENS_RETURN),
    };
    for (const [key, prompt] of Object.entries(carryRounds)) {
        recordOrAssert(key, normalize(prompt));
        assert.match(prompt, /`test-gap`/);
        assert.match(prompt, /A required check failed, was not run, or can't pass/);
        assert.match(prompt, /Fixing it needs changes only in test code/);
        assert.match(prompt, /confirmed from the product code.*file:line/);
        assert.match(prompt, /covered product behavior is wrong or can't be confirmed/);
        assert.match(prompt, /mock or fixture that differs from the real dependency/);
        assert.match(prompt, /Red-first evidence.*missing or invalid/);
        assert.match(prompt, /change removed, skipped or loosened an existing test or assertion/);
        assert.match(prompt, /The diff contradicts the handoff's Restatement sweep or Sibling parity row, even when the row is about tests/);
        assert.match(prompt, /deliverable is the tests themselves/);
        assert.match(prompt, /outside the spec's scope was changed and has to be reverted/);
        assert.match(prompt, /A test problem that isn't a test gap is a `code-bug` in every round/);
        assert.match(prompt, /If any task in this run has a `code-bug` or `spec-gap` finding, carry nothing in any task/);
        assert.match(prompt, /Never choose `approved` or `approved_with_nits` when the anchored lens returned without running Stage 2/);
        assert.match(prompt, /a round with only spec gaps is still `spec_gap`/);
        assert.match(prompt, /Check the product code yourself for every test gap, whichever lens reported it/);
        assert.match(prompt, /If you can't confirm the behavior, the finding is a `code-bug`/);
        assert.match(prompt, /### Test Gaps Carried to QA/);
        assert.match(prompt, /Never use an H2, which would cut the verdict off from the round/);
        assert.match(prompt, /report every test problem as a `code-bug` finding in the task it belongs to/);
        assert.match(prompt, /If that would leave no blocking finding, keep the Stage 1 gaps the lens reported as `code-bug` findings/);
        assert.match(prompt, /Each entry gives the untested behavior, the acceptance criterion or test file, and the product-code `file:line`/);
        assert.match(prompt, /Mark each affected acceptance criterion Partial with the note `test gap only`, and mark Stage 1 as Pass/);
        assert.match(prompt, /Only `test-gap` findings, with or without nits/);
        assert.doesNotMatch(prompt, /Test-integrity findings are always code-bugs\./);
        assert.doesNotMatch(prompt, /or test integrity is compromised/);
    }
    assert.match(normalize(carryRounds.promptCodeReview_carry_round3), /This is Round 3/);
    assert.match(normalize(carryRounds.promptCodeReview_carry_round3), /Test gaps are not nits: keep every `test-gap` finding and, when this round carries gaps, record it/);
    assert.match(normalize(carryRounds.promptCodeReview_carry_round3), /### Test Gaps Carried to QA/);
    assert.doesNotMatch(promptCodeReview(baseState), /This round, `STAGE_1: fail` may come with Stage 2 findings/);
    assert.doesNotMatch(promptCodeReview(baseState), /`test-gap`|Test Gaps Carried to QA/);
});

void test('rendered code-review foreman requires quoted citations to match exact headings', () => {
    const output = promptCodeReview(baseState);
    assert.match(output, /When you cite a section of a Markdown doc with the quoted form `§"…"`, the quoted text must be an exact heading in that file\./);
    assert.match(output, /use `file:line` or the unquoted `§Name` form instead\./);
});

void test('foreman template and render omit reviewer dispatch and blocked commands', () => {
    const template = fs.readFileSync('src/orchestrator/prompts/templates/code-review-foreman.md', 'utf8');
    const forbidden = /subagent_type|code-review-anchored|code-review-cold|run_in_background|blockedCommands|spawn|code_review blocked/;
    assert.doesNotMatch(template, forbidden);
    for (const output of [
        promptCodeReview(baseState),
        promptCodeReview(codeReviewRoundNState),
        promptCodeReview(codeReviewRoundNState, 'main', null, null, { scope: 'delta', base: 'HEAD~1', reason: 'delta', deltaDiff: null }),
        promptCodeReview(baseState, 'main', null, null, null, ['src/extra-helper.ts']),
    ]) {
        assert.doesNotMatch(output, forbidden);
        assert.match(output, /A missing lens is not approval evidence/);
        assert.match(output, /code_review done <verdict>/);
    }
});

void test('Claude headless guidance stays out of interactive startup', () => {
    for (const token of [
        'nobody reads', 'ambiguous', 'interpretation', 'notes.md', 'phase command',
        'not completion', 'Do only this phase', 'canon run', 'reviewer sub-agents',
        'review passes', 'never as passed', 'no one to ask',
        'Skip that action unless this prompt explicitly authorizes it',
    ]) {
        assert.ok(CLAUDE_HEADLESS.includes(token), token);
        assert.ok(!CLAUDE_STARTUP.includes(token), token);
    }
});

void test('lens charters preserve clean forms and high recall while limiting delegation', () => {
    const anchored = fs.readFileSync(path.resolve('src/orchestrator/prompts/templates/code-review-anchored.md'), 'utf8');
    const cold = fs.readFileSync(path.resolve('src/orchestrator/prompts/templates/code-review-cold.md'), 'utf8');
    assert.match(anchored, /STAGE_2_FINDINGS: \(none\)/);
    assert.match(cold, /COLD_FINDINGS: \(none\)/);
    for (const charter of [anchored, cold]) {
        assert.match(charter, /Coverage is your job; filtering is not\./);
        assert.match(charter, /Do this review yourself: spawn no sub-agents/);
    }
});

void test('spec-review-lens charter and canon-spec-review skill carry the calibrated contract', () => {
    const charter = fs.readFileSync(path.resolve('.claude/agents/spec-review-lens.md'), 'utf8');
    const skill = fs.readFileSync(path.resolve('.agents/skills/canon-spec-review/SKILL.md'), 'utf8');
    const frontmatter = charter.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
    const skillFrontmatter = skill.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
    assert.match(frontmatter, /name: spec-review-lens/);
    const toolsLine = frontmatter.match(/^tools:\s*(.*)$/m)?.[1];
    assert.ok(toolsLine, 'tools allowlist must be explicit');
    const toolList = toolsLine.split(',').map(tool => tool.trim());
    assert.deepEqual([...new Set(toolList)].sort(), ['Bash', 'Glob', 'Grep', 'Read']);
    assert.equal(new Set(toolList).size, toolList.length, 'tools allowlist must not contain duplicates');
    assert.doesNotMatch(toolsLine, /Agent|Skill|Edit|Write/);

    for (const token of [
        /Bash is read-only/, /spawn no sub-agents/, /Invoke no skills/, /Write no files/,
        /file:line/, /Coverage first/, /Filtering is the synthesizer's job/, /\[NO FINDINGS\]/,
    ]) assert.match(charter, token);

    // These structural assertions prove the text is present, not that a model will behave accordingly.
    for (const file of [charter, skill]) {
        assert.match(file, /BLOCKING/);
        assert.match(file, /STRONG/);
        assert.match(file, /NIT/);
        assert.match(file, /explicitly exclude|Non-Goals/);
        assert.match(file, /verif\w* (as )?unaffected/);
        assert.match(file, /omitted required change/);
        assert.match(file, /transitive effect/);
        assert.match(file, /internal contradiction/);
        for (const line of file.split('\n')) {
            if (/explicitly exclude|Non-Goals/.test(line)) assert.match(line, /verif\w* (as )?unaffected/);
        }
    }

    assert.match(skill, /subagent_type: spec-review-lens/);
    assert.match(skill, /canon upgrade/);
    assert.doesNotMatch(skill, /do not fall back to another agent type/);
    assert.match(skill, /sequential/i);
    assert.doesNotMatch(skill, /general-purpose/);
    assert.doesNotMatch(skill, /\bExplore\b/);
    assert.doesNotMatch(skill, /Shape Check rubric/);
    assert.match(skill, /Name effects to DELETE/);
    assert.match(skill, /Prefer positive or structural assertions/);
    assert.doesNotMatch(skill, /Calibration applied to every angle/);
    const angleA = skill.split('#### Agent A')[1]?.split('#### Agent B')[0] ?? '';
    for (const token of [/problem real/, /framing right/, /simpler solution/, /AC decomposition/]) assert.match(angleA, token);
    const angleB = skill.split('#### Agent B')[1]?.split('#### Agent C')[0] ?? '';
    for (const token of [/Read whole functions/, /call sites/, /return shapes/]) assert.match(angleB, token);
    const angleC = skill.split('#### Agent C')[1]?.split('### 3.')[0] ?? '';
    for (let n = 1; n <= 9; n++) assert.ok(angleC.includes(`(${n}) **`), `Agent C check (${n}) must exist`);
    const synthesis = skill.split('### 3. Synthesize and report')[1] ?? '';
    for (const token of [/uncited/, /scope boundary/, /de-dupe/]) assert.match(synthesis, token);
    const c3 = skill.split('(3) **Affected Files**')[1]?.split('\n(4)')[0] ?? '';
    assert.ok(c3, 'C3 text must exist');
    assert.match(c3, /### Affected Files/);
    assert.match(c3, /## Design/);
    assert.match(c3, /generated|rebuilt/i);
    assert.match(skillFrontmatter, /effort: high/);
    assert.match(skill, /canon-inline-review/);
    assert.doesNotMatch(skill, /codex review --/);
    assert.doesNotMatch(skill, /worktree-canonical-task-state/);
    assert.doesNotMatch(skill, /~15-min/);
    const trivialRow = skill.split('\n').find(line => line.startsWith('| Run on ')) ?? '';
    assert.match(trivialRow, /XS/);
});

for (const [key, isBundle] of [['promptSpec_fast_single', false], ['promptSpec_fast_bundle', true]] as const) {
    void test(key, () => {
        const peer = makeTask({ taskId: 'test-pf-bundle', title: 'Bundle peer' });
        const state: PipelineState = {
            ...baseState, tier: 'fast', isBundle,
            tasks: isBundle ? [baseState.tasks[0], peer] : baseState.tasks,
        };
        const output = promptSpec(state);
        assert.match(output, /If the check contradicts the spec, record the contradiction in the plan and in/);
        assert.doesNotMatch(output, /plan blocked/);
        recordOrAssert(key, normalize(output));
    });
}

void test('separate plan prompts distinguish known failures and direct the planner to the matching status', () => {
    const shared = [
        'You can satisfy the spec as written', 'put the finding in the step it changes',
        "a `Human` row in the spec's *Judgment Calls* already accepts",
        'The spec leaves a choice open', 'record it under Judgment Calls',
        'no criterion, required check or behavior suffers', 'with a `[plan]` prefix',
        'Any other known failure', "Can't be followed", 'Needs an unlisted file', 'Knowingly wrong result',
        "so a criterion can't be met as written", 'including an existing test the change will break',
        'a wrong result for an input or state you can name',
        'Name the evidence from the code. Suspicion, a better design, or a risk with no concrete failing case does not qualify as a known failure.',
        "Files canon admits without a row include this run's own task files, canon's telemetry files, and docs admitted by the project's docs-freshness settings.",
        'write the full plan, following the spec as written, for every task in the run',
        'A newer amendment that overrides older text is not a contradiction.',
        'Do not change the spec or widen scope',
        '**Problem**', '**Affects**', '**Evidence**', '**Suggested spec change**',
        `canon task phase ${TASK_ID} plan done`, `canon task phase ${TASK_ID} plan blocked`,
    ];
    for (const [round, state] of [
        [0, planState], [1, makeState(makeReroutedTask(TASK_ID, 1))], [2, makeState(makeReroutedTask(TASK_ID, 2))],
    ] as const) {
        const output = promptPlan(state);
        for (const phrase of shared) assert.ok(output.includes(phrase), `round ${round}: ${phrase}`);
        assert.ok(output.includes(round === 0 ? '`## Spec Problems`' : '`### Spec Problems`'));
        const resolved = round === 0 ? 'the spec now resolves' : 'the current amendment now resolves';
        assert.ok(output.includes(`${resolved} or that a \`Human\` row in the spec's Judgment Calls now accepts`));
        assert.doesNotMatch(output, /If the check contradicts the spec, record the contradiction/);
        assert.equal(output.includes('for every task in the run that is not EXEMPT.'), round !== 0);
        if (round !== 0) {
            assert.match(output, /replacing the existing section for this round if present/);
            assert.match(output, /Do \*\*not\*\* rewrite or remove any sections outside this round's section/);
            assert.ok(output.split('\n').every(line => line.includes('EXEMPT') || !/\bappend\b/i.test(line)));
        }
    }
});

void test('plan and reroute artifacts use the spec Judgment Calls columns', () => {
    const spec = fs.readFileSync('.canon/templates/spec.md', 'utf8');
    const header = spec.split('\n').find(line => line.startsWith('| Call |'));
    assert.ok(header);
    const plan = fs.readFileSync('.canon/templates/plan.md', 'utf8');
    assert.match(plan, /^## Judgment Calls$/m);
    assert.ok(plan.includes(header));
    assert.doesNotMatch(plan, /^#+ Spec Problems/m);
    const reroute = promptPlan(makeState(makeReroutedTask()));
    assert.match(reroute, /Within this round's section, add `### Judgment Calls`/);
    assert.ok(reroute.includes(header));
    assert.match(reroute, /Mark every row `Author`/);
});

void test('QA reports plan Judgment Calls, including reroute rounds, in the summary and PR body', () => {
    const qa = normalize(promptQa(baseState));
    const template = fs.readFileSync('.canon/templates/done.md', 'utf8');
    for (const output of [qa, template]) {
        assert.match(output, /every `Author` row from the \*Judgment Calls\* sections in the spec and the plan, including reroute rounds/);
        assert.match(output, /Mark each plan row `\(from the plan\)`/);
        assert.match(output, /A missing section contributes no rows/);
    }
    assert.match(qa, /For each `Author` row in the \*Judgment Calls\* sections of the spec and the plan, including reroute rounds[\s\S]*?say the call was made during planning/);
    assert.match(qa, /Treat a plan with no section as having no rows/);
});

void test('plan feasibility reaches ordinary, bundle, reroute, and fast-tier combined planning', () => {
    const ordinary = promptPlan(planState);
    for (const token of [
        'Feasibility check', 'searching', 'Real path', 'Callers', 'Tests that can fail',
        'Predicates', 'boundary', 'Affected Files', 're-entry', 'N/A', '[plan]',
        'notes.md', 'Do not change the spec', 'widen scope', 'Approach section',
    ]) assert.ok(ordinary.includes(token), token);
    const peer = makeTask({ taskId: 'test-pf-bundle', title: 'Bundle peer' });
    const bundle: PipelineState = { tasks: [planState.tasks[0], peer], provider: 'mixed', tier: 'full', isBundle: true };
    assert.match(promptPlan(bundle), /Feasibility check[\s\S]*Approach section/);
    assert.match(promptPlan(makeState(makeReroutedTask())), /Feasibility check[\s\S]*### Round Scope/);
    for (const state of [
        { ...baseState, tier: 'fast' as const },
        { ...bundle, tier: 'fast' as const },
    ]) {
        const output = promptSpec(state);
        assert.match(output, /Feasibility check/);
        assert.match(output, /records the feasibility check/);
    }
    assert.doesNotMatch(promptSpec(baseState), /Feasibility check/);
});

void test('promptCodeReview_fullSendOutOfScope', () => {
    const actual = normalize(promptCodeReview(baseState, 'main', null, reviewLenses('No findings.'), null, ['src/extra-helper.ts'], null, false, ANCHORED_LENS_RETURN));
    recordOrAssert('promptCodeReview_fullSendOutOfScope', actual);
    assert.match(actual, /src\/extra-helper\.ts/);
    assert.match(actual, /### Affected Files/);
});

void test('promptCodeReview inlines the three lens returns verbatim', () => {
    const external = 'P2 - null deref at src/foo.ts:10';
    const actual = promptCodeReview(baseState, 'main', null, reviewLenses(external), null, [], null, false, ANCHORED_LENS_RETURN);
    assert.match(actual, /synthesis foreman/);
    assert.ok(actual.includes(ANCHORED_LENS_RETURN));
    assert.ok(actual.includes(COLD_CLAUDE_LENS_RETURN));
    assert.ok(actual.includes(external));
    assert.match(actual, /Cold Lens Findings — Cold-Codex/);
    assert.match(actual, /Use the supplied returns/);
});

void test('promptCodeReview_roundN', () => {
    const actual = normalize(promptCodeReview(codeReviewRoundNState, 'main', null, reviewLenses('No findings.'), null, [], null, false, ANCHORED_LENS_RETURN));
    assert.match(actual, /read `tasks\/test-pf-001\/spec\.md`, the prior rounds in `tasks\/test-pf-001\/review\.md`, and the Iteration 2 section of `tasks\/test-pf-001\/handoff\.md`/);
    recordOrAssert('promptCodeReview_roundN', actual);
});

void test('promptCodeReview_deltaRound', () => {
    const actual = normalize(promptCodeReview(codeReviewRoundNState, 'main',
        { diff: 'full diff', truncated: false }, reviewLenses('cold findings'), {
            scope: 'delta', base: 'a'.repeat(40), reason: 'delta',
            deltaDiff: { diff: 'delta diff', truncated: false },
        }, [], null, false, ANCHORED_LENS_RETURN));
    recordOrAssert('promptCodeReview_deltaRound', actual);
    assert.match(actual, /Cold Lens Findings — Cold-Claude/);
    assert.match(actual, /delta diff/);
    assert.doesNotMatch(actual, /```diff\nfull diff\n```/);
    assert.match(actual, /git diff main\.\.\.HEAD/);
});

void test('promptCodeReview delta round retrieves the diff when injection fails', () => {
    const actual = promptCodeReview(codeReviewRoundNState, 'main', null, reviewLenses('cold findings'), {
        scope: 'delta', base: 'a'.repeat(40), reason: 'delta', deltaDiff: null,
    });
    assert.match(actual, /The delta diff could not be injected\. Retrieve it with `git diff a{40}\.\.HEAD`/);
    assert.doesNotMatch(actual, /```diff\s*```/);
});

// Defense in depth against the historical pre-flight-rejection-counts-as-round
// bug. Even with iteration counters > 0, if review.md lacks a `## Stage 1`
// heading (because the prior "round" was a pre-flight rejection, not a real
// Claude review), the orchestrator MUST select the Round-1 prompt so Claude
// fills the AC table from scratch. This test temporarily stomps the review.md
// fixture with a BLOCKED-only stub and confirms the prompt switches to Round-1.
void test('promptCodeReview forces Round-1 when review.md lacks a Stage 1 heading even if iterations > 0', () => {
    const reviewPath = path.join(tmpRoot, TASK_ID, 'review.md');
    const original = fs.readFileSync(reviewPath, 'utf8');
    try {
        // BLOCKED-only stub — no `## Stage 1` heading. This is exactly the
        // shape the orchestrator's pre-flight rejection writes.
        fs.writeFileSync(reviewPath, [
            '# Code Review: test-pf-001',
            '',
            '## Validation Gate',
            '',
            '**BLOCKED — pre-flight rejected handoff before full review:**',
            '',
            '- some handoff issue',
            '',
            '## Verdict',
            '',
            '- [x] **Changes requested** — fix the above and resubmit handoff.',
            '',
        ].join('\n'));

        const output = promptCodeReview(codeReviewRoundNState);

        // Round-N prompt would include this string verbatim. Round-1 does not.
        assert.doesNotMatch(output, /REVIEW ROUND \d+ — verifying iteration/);
        // Round-1 prompt asks for AC cross-reference against spec.md.
        assert.match(output, /cross-reference tasks\/.+\/spec\.md ACs/);
    } finally {
        fs.writeFileSync(reviewPath, original);
    }
});

// Complement to the test above: a review.md where the foreman deviated and
// used `### Stage 1` nested under `## Round 1` (instead of filling the
// template directly with H2 headings) must still be recognised as a real prior
// review — so Round-N is selected, not Round-1, and no data loss occurs.
void test('promptCodeReview treats ### Stage 1 (nested) as a real prior review and selects Round-N', () => {
    const reviewPath = path.join(tmpRoot, TASK_ID, 'review.md');
    const original = fs.readFileSync(reviewPath, 'utf8');
    try {
        // Foreman-deviated structure: `### Stage 1` under `## Round 1`.
        // No H2 `## Stage 1` is present — this is the heading-level mismatch.
        fs.writeFileSync(reviewPath, [
            '# Code Review: test-pf-001',
            '',
            '## Round 1',
            '',
            '### Stage 1 — Spec Compliance (gate)',
            '',
            '| AC | Status | Notes |',
            '|---|---|---|',
            '| AC-1: something | Fail | missing implementation |',
            '',
            '### Stage 1 Verdict',
            '',
            '- [x] **Fail** — skip Stage 2',
            '',
            '## Verdict',
            '',
            '- [x] **Changes requested**',
            '',
        ].join('\n'));

        const output = promptCodeReview(codeReviewRoundNState);

        // Must select Round-N (real prior review exists): foreman says "This is Round N: re-review…"
        assert.match(output, /This is Round \d+: re-review after iteration/);
        // Must NOT fall back to Round-1 (which would say "cross-reference … spec.md ACs").
        assert.doesNotMatch(output, /This is Round 1, the initial code review/);
    } finally {
        fs.writeFileSync(reviewPath, original);
    }
});

// Guard against false-positive: a stray `### Stage 1` that is NOT inside a
// real `## Round N` section (e.g. the HTML comment scaffold in the review
// template) must NOT be treated as a real prior review.
void test('promptCodeReview treats ### Stage 1 without a ## Round N wrapper as no prior review (forces Round-1)', () => {
    const reviewPath = path.join(tmpRoot, TASK_ID, 'review.md');
    const original = fs.readFileSync(reviewPath, 'utf8');
    try {
        // ### Stage 1 present but no ## Round N heading — stray / comment scaffold shape.
        fs.writeFileSync(reviewPath, [
            '# Code Review: test-pf-001',
            '',
            '<!--',
            'On re-review, append below this line:',
            '',
            '## Round N — verifying ...',
            '',
            '### Stage 1 — Acceptance Criteria Re-Check',
            '-->',
            '',
        ].join('\n'));

        const output = promptCodeReview(codeReviewRoundNState);

        // Must fall back to Round-1 — the stray H3 must not count as a real prior review.
        assert.match(output, /This is Round 1, the initial code review/);
        assert.doesNotMatch(output, /This is Round \d+: re-review after iteration/);
    } finally {
        fs.writeFileSync(reviewPath, original);
    }
});

void test('promptQa', () => {
    const actual = normalize(promptQa(baseState));
    recordOrAssert('promptQa', actual);
});

void test('promptQa names the Follow-ups section and its post-ship and nit values', () => {
    const prompt = promptQa(baseState);
    assert.match(prompt, /## Follow-ups/);
    assert.match(prompt, /`post-ship`/);
    assert.match(prompt, /`nit`/);
});

void test('promptQa maps carried test gaps to risk follow-ups without counting their ACs as dropped', () => {
    const prompt = promptQa(baseState);
    assert.match(prompt, /final review round.*last real `## Round N` section.*Test Gaps Carried to QA/);
    assert.match(prompt, /Ignore headings inside HTML comments/);
    assert.match(prompt, /one `risk` row per gap, Tracked `untracked`, with text starting `Test gap:`/);
    assert.match(prompt, /Do not also list its Partial acceptance criterion as `scope`/);
    assert.match(prompt, /Do not write or edit tests for these rows/);
    assert.match(prompt, /If the heading is absent, skip this/);
    assert.match(prompt, /except one that is Partial only because of a carried test gap/);
    assert.match(prompt, /Dropped ACs:.*Partial only because of a carried test gap does not count as dropped>/);
    assert.match(prompt, /`unrequested-change`.*Partial only because of a carried test gap does not count as dropped\. If the task had none/);
});

void test('promptQa renders each task’s own lessons fragment and combined buffer count', () => {
    for (const ids of [['example-task'], ['bundle-a', 'bundle-b']]) {
        const state: PipelineState = { tasks: ids.map(taskId => makeTask({ taskId })), provider: 'mixed', tier: 'full', isBundle: ids.length > 1 };
        const prompt = promptQa(state);
        if (ids.length === 1) {
            assert.ok(prompt.includes(`\n  Append the lesson to \`tasks/${ids[0]}/lessons.md\`.\n`));
            assert.doesNotMatch(prompt, /each member’s lesson/);
        } else {
            assert.ok(prompt.includes('\n  Append each member’s lesson to that member’s fragment:\n'));
            for (const id of ids) assert.ok(prompt.includes(`\n  - Task \`${id}\`: \`tasks/${id}/lessons.md\`\n`));
        }
        // The list stays nested under the notes bullet, not at column 0.
        assert.doesNotMatch(prompt, /^- Task `/m);
        assert.doesNotMatch(prompt, /tasks\/<id>\/lessons\.md|tasks\/\/lessons\.md/);
        assert.match(prompt, /docs\/lessons-learned\.md plus this task's lessons fragment/);
    }
});

void test('promptQa_withTemplate', () => {
    const actual = normalize(promptQa(baseState, '## Summary\n- Fill this section.\n'));
    recordOrAssert('promptQa_withTemplate', actual);
});

void test('promptQa bundle ignores prTemplate — bundles skip pr-body.md', () => {
    const t1 = makeTask({ taskId: 'bundle-qa-a', title: 'Task A' });
    const t2 = makeTask({ taskId: 'bundle-qa-b', title: 'Task B' });
    const bundleState: PipelineState = { tasks: [t1, t2], provider: 'mixed', tier: 'full', isBundle: true };
    const withTemplate = promptQa(bundleState, '## Summary\n- Fill this section.\n');
    const withoutTemplate = promptQa(bundleState);
    assert.equal(withTemplate, withoutTemplate, 'bundle QA prompt must not change when a PR template is passed');
    assert.ok(!withTemplate.includes('Fill this section'), 'PR template content must not appear in bundle QA prompt');
});

void test('anchored review charter checks project patterns without changing categories or the cold lens', () => {
    const worktreeRoot = process.cwd();
    const anchored = fs.readFileSync(path.join(worktreeRoot, 'src/orchestrator/prompts/templates/code-review-anchored.md'), 'utf8');
    const cold = fs.readFileSync(path.join(worktreeRoot, 'src/orchestrator/prompts/templates/code-review-cold.md'), 'utf8');

    assert.match(anchored, /docs\/patterns\.md/);
    assert.match(anchored, /Trigger Table/);
    assert.match(anchored, /TODO\[canon\]/);
    assert.ok(anchored.includes('- [correctness bug | risk/guardrail | optional cleanup/nit | spec gap]'));
    assert.doesNotMatch(cold, /patterns\.md/);
});

void test('AC-11 — structural relocation: presence tokens appear in destinations, absence tokens do not bleed', () => {
    const worktreeRoot = process.cwd();
    function readRepoFile(relPath: string): string {
        return fs.readFileSync(path.join(worktreeRoot, relPath), 'utf8');
    }

    const impl = readRepoFile('src/orchestrator/prompts/templates/implement.md');
    assert.doesNotMatch(impl, /ship the safer guarded behavior first/);
    assert.match(impl, /No unauthorized new abstractions/);
    assert.match(impl, /No incidental dependency changes/);
    assert.match(impl, /Suppressing a lint or type error is a last resort/);
    assert.doesNotMatch(impl, /Parse cell-by-cell with explicit rejection/);
    assert.doesNotMatch(impl, /Migration runner \+ manual review/);

    const implRev = readRepoFile('src/orchestrator/prompts/templates/implement-revisions.md');
    assert.match(implRev, /git show origin\//);
    assert.match(implRev, /the pre-flight diff is cumulative/);
    assert.match(implRev, /Referencing deleted/);

    const specRevTpl = readRepoFile('src/orchestrator/prompts/templates/spec-review.md');
    assert.match(specRevTpl, /crossReviewRule/);
    assert.match(specRevTpl, /Each role owns a checkpoint/);

    const qa = readRepoFile('src/orchestrator/prompts/templates/qa.md');
    assert.doesNotMatch(qa, /Agents do not bump versions/);
    assert.doesNotMatch(qa, /Handoff Validation/);
    assert.doesNotMatch(qa, /One-paragraph plain-English summary/);
    assert.match(qa, /Two-checkpoint/);
    assert.match(qa, /Code is Canonical/);
    assert.doesNotMatch(qa, /Commit Ownership/);

    const specJit = readRepoFile('src/orchestrator/prompts/templates/spec.md');
    assert.match(specJit, /Name effects to DELETE/);
    assert.match(specJit, /Prefer positive or structural assertions/);

    const specRevJit = readRepoFile('src/orchestrator/prompts/templates/spec-revision.md');
    assert.match(specRevJit, /Name effects to DELETE/);
    assert.match(specRevJit, /Prefer positive or structural assertions/);

    for (const phrase of [
        'auth, billing / payments',
        'privacy / data handling',
        'destructive operations',
        'schema / data-model migrations',
        'analytics-event changes',
    ]) {
        assert.ok(specJit.includes(phrase), `spec.md missing escalation trigger: ${phrase}`);
        assert.ok(specRevJit.includes(phrase), `spec-revision.md missing escalation trigger: ${phrase}`);
    }

    const canonSpec = readRepoFile('.claude/skills/canon-spec/SKILL.md');
    assert.match(canonSpec, /Name effects to DELETE/);
    assert.match(canonSpec, /Prefer positive or structural assertions/);

    const canonSpecReview = readRepoFile('.claude/skills/canon-spec-review/SKILL.md');
    assert.match(canonSpecReview, /Name effects to DELETE/);
    assert.match(canonSpecReview, /Prefer positive or structural assertions/);

    const helpers = readRepoFile('src/orchestrator/prompts/helpers.ts');
    assert.match(helpers, /honest signal is canon/);
    assert.match(helpers, /Branch state: the orchestrator manages it — do not fetch, pull, rebase, or push/);
    assert.doesNotMatch(helpers.match(/export const CODEX_STARTUP =[\s\S]*?;\n/)?.[0] ?? '', /Headless session|wait for approval/);
    assert.match(helpers, /export const CODEX_HEADLESS =/);
    assert.doesNotMatch(helpers.match(/export const CLAUDE_STARTUP =[\s\S]*?;\n/)?.[0] ?? '', /Unattended session|no one to ask/);

    const scaffoldSpec = readRepoFile('.canon/templates/spec.md');
    assert.match(scaffoldSpec, /Migration runner \+ manual review/);
    assert.match(scaffoldSpec, /heads-up, not a change/);

    assert.doesNotMatch(specJit, /task baseline/);
    assert.doesNotMatch(specJit, /git -C/);
    assert.doesNotMatch(specRevJit, /task baseline/);
    assert.doesNotMatch(specRevJit, /git -C/);
    assert.doesNotMatch(specRevTpl, /task baseline/);
    assert.doesNotMatch(specRevTpl, /git -C/);

    const foreman = readRepoFile('src/orchestrator/prompts/templates/code-review-foreman.md');
    assert.doesNotMatch(foreman, /Name effects to DELETE/);
    assert.doesNotMatch(foreman, /Prefer positive or structural assertions/);

    const anchored = readRepoFile('src/orchestrator/prompts/templates/code-review-anchored.md');
    assert.doesNotMatch(anchored, /Name effects to DELETE/);
    assert.doesNotMatch(anchored, /Prefer positive or structural assertions/);

    const cold = readRepoFile('src/orchestrator/prompts/templates/code-review-cold.md');
    assert.match(cold, /Sibling-site sweep/);
    assert.doesNotMatch(cold, /Name effects to DELETE/);
    assert.doesNotMatch(cold, /Prefer positive or structural assertions/);

    const scaffoldDir = path.join(worktreeRoot, '.canon/templates');
    const walk = (dir: string): string[] => {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        return entries.flatMap(e =>
            e.isDirectory()
                ? walk(path.join(dir, e.name))
                : [path.join(dir, e.name)],
        );
    };
    for (const filePath of walk(scaffoldDir)) {
        const content = fs.readFileSync(filePath, 'utf8');
        const rel = path.relative(worktreeRoot, filePath);
        assert.doesNotMatch(
            content,
            /AGENTS\.md|CLAUDE\.md/,
            `Scaffold ${rel} still references AGENTS.md or CLAUDE.md`,
        );
    }
});

void test('refactor correctness-audit guidance stays aligned across spec surfaces', () => {
    const worktreeRoot = process.cwd();
    const readRepoFile = (relPath: string): string => fs.readFileSync(path.join(worktreeRoot, relPath), 'utf8');
    const O = 'correct as-is, fixed deliberately (with its own AC), split into a separate task, or kept as a named quirk';
    const A = `For each behavior a refactor declares preserved, record in Problem whether it is correct today, and state one outcome: ${O}. A behavior confirmed correct needs only a one-line record.`;
    const R = `does the spec record, for each behavior it declares preserved, whether it is correct today and one outcome: ${O}? A behavior confirmed correct needs only a one-line record.`;
    assert.ok(A.includes(O));
    assert.ok(R.includes(O));
    const carriersWithA = [
        '.claude/skills/canon-spec/SKILL.md',
        '.canon/templates/spec.md',
        'src/orchestrator/prompts/templates/spec.md',
        'src/orchestrator/prompts/templates/spec-revision.md',
        'templates/.claude/skills/canon-spec/SKILL.md',
        'templates/.canon/templates/spec.md',
    ];
    const carriersWithR = [
        'src/orchestrator/prompts/templates/spec-review.md',
        '.claude/skills/canon-spec-review/SKILL.md',
        'templates/.claude/skills/canon-spec-review/SKILL.md',
    ];
    const carriersWithO = [
        '.claude/skills/canon-spec/SKILL.md',
        '.canon/templates/spec.md',
        'src/orchestrator/prompts/index.ts',
        'templates/.claude/skills/canon-spec/SKILL.md',
        'templates/.canon/templates/spec.md',
    ];
    for (const file of carriersWithA) {
        assert.ok(readRepoFile(file).includes(A), `${file} is missing canonical author rule A`);
    }
    for (const file of carriersWithR) {
        assert.ok(readRepoFile(file).includes(R), `${file} is missing canonical review question R`);
    }
    for (const file of carriersWithO) {
        assert.ok(readRepoFile(file).includes(O), `${file} is missing canonical outcome list O`);
    }
    for (const file of [...carriersWithA, ...carriersWithR, ...carriersWithO]) {
        assert.doesNotMatch(readRepoFile(file), /is actually correct/);
    }
    const carriers = [
        '.claude/skills/canon-spec/SKILL.md',
        '.canon/templates/spec.md',
        'src/orchestrator/prompts/templates/spec.md',
        'src/orchestrator/prompts/templates/spec-revision.md',
        'src/orchestrator/prompts/templates/spec-review.md',
        '.claude/skills/canon-spec-review/SKILL.md',
    ];
    for (const file of carriers) {
        assert.ok(readRepoFile(file).includes('correctness audit'), `${file} is missing correctness audit guidance`);
    }

    const specPrompt = readRepoFile('src/orchestrator/prompts/templates/spec.md');
    const revisionPrompt = readRepoFile('src/orchestrator/prompts/templates/spec-revision.md');
    const bulletLead = '- **Refactor specs need a correctness audit** —';
    const extractBullet = (content: string): string => {
        const matches = content.split('\n').filter(line => line.startsWith(bulletLead));
        assert.equal(matches.length, 1);
        const [match] = matches;
        assert.ok(match);
        return match;
    };
    const specBullet = extractBullet(specPrompt);
    const revisionBullet = extractBullet(revisionPrompt);
    assert.equal(specBullet, revisionBullet);
    for (const content of [specPrompt, revisionPrompt]) {
        const lines = content.split('\n');
        const index = lines.findIndex(line => line.startsWith(bulletLead));
        assert.ok(lines[index - 1]?.startsWith('- **Refactor specs need structural caps**'));
    }

    const builder = readRepoFile('src/orchestrator/prompts/index.ts');
    const selfCheckLine = builder.split('\n').find(line => line.includes('correctness audit'));
    assert.ok(selfCheckLine);
    assert.ok(selfCheckLine.includes('(Refactors; N/A for features/bug fixes)'));
    assert.ok(selfCheckLine.includes('outcome'));
    const reviewLine = readRepoFile('src/orchestrator/prompts/templates/spec-review.md')
        .split('\n').find(line => line.includes('correctness audit'));
    assert.ok(reviewLine);
    assert.ok(reviewLine.startsWith('- For a refactor:'));
    assert.match(reviewLine, /Blocking/);
    assert.doesNotMatch(reviewLine, /STRONG/);
    assert.doesNotMatch(reviewLine, /never BLOCKING/i);
    assert.ok(reviewLine.includes(R));
    assert.ok(readRepoFile('.claude/skills/canon-spec-review/SKILL.md').includes('Missing audit evidence is STRONG, never BLOCKING.'));
    assert.ok(selfCheckLine.includes(O));
    for (const line of [specBullet, revisionBullet, selfCheckLine, reviewLine]) {
        assert.doesNotMatch(line, /`/);
    }

    const specOutput = promptSpec(baseState);
    const revisionOutput = promptSpecRevision(specRevisionState);
    const distinctive = 'correctness audit of each behavior declared preserved';
    assert.ok(specOutput.includes(distinctive));
    assert.ok(goldens.promptSpec?.includes(distinctive));
    assert.ok(!revisionOutput.includes(distinctive));
    assert.ok(!goldens.promptSpecRevision?.includes(distinctive));
});

void test('judgment-call guidance stays aligned across spec surfaces', () => {
    const worktreeRoot = process.cwd();
    const readRepoFile = (relPath: string): string => fs.readFileSync(path.join(worktreeRoot, relPath), 'utf8');
    const D = 'A judgment call is a choice between two or more defensible options where the choice changes behavior or scope.';
    const S = 'A choice a project doc already settles is not a judgment call: follow the doc and cite it.';
    const B = 'Name the call, a defensible alternative the spec does not record, and the AC or behavior that would differ under it; if you cannot name all three, do not raise it.';
    const carriersWithDS = [
        '.canon/templates/spec.md',
        '.canon/templates/spec-review.md',
        '.claude/skills/canon-spec/SKILL.md',
        '.claude/skills/canon-spec-review/SKILL.md',
        'src/orchestrator/prompts/templates/spec.md',
        'src/orchestrator/prompts/templates/spec-revision.md',
        'src/orchestrator/prompts/templates/spec-review.md',
        'docs/pipeline-orchestrator.md',
        'templates/.canon/templates/spec.md',
        'templates/.canon/templates/spec-review.md',
        'templates/.claude/skills/canon-spec/SKILL.md',
        'templates/.claude/skills/canon-spec-review/SKILL.md',
        'templates/docs/pipeline-orchestrator.md',
    ];
    const carriersWithB = [
        'src/orchestrator/prompts/templates/spec-review.md',
        '.claude/skills/canon-spec-review/SKILL.md',
        'templates/.claude/skills/canon-spec-review/SKILL.md',
    ];
    for (const list of [carriersWithDS, carriersWithB]) {
        assert.ok(list.length > 0);
        for (const file of list) assert.ok(fs.existsSync(path.join(worktreeRoot, file)), `${file} does not exist`);
    }
    for (const file of carriersWithDS) {
        const content = readRepoFile(file);
        assert.ok(content.includes(D), `${file} is missing canonical definition D`);
        assert.ok(content.includes(S), `${file} is missing canonical settled-choice rule S`);
        assert.ok(content.includes(`${D} ${S}`), `${file} must state S immediately after D`);
    }
    for (const file of carriersWithB) {
        assert.ok(readRepoFile(file).includes(B), `${file} is missing canonical review bar B`);
    }

    const specOutput = promptSpec(baseState);
    assert.ok(specOutput.includes(D));
    assert.ok(specOutput.includes('or says `None — <reason>`'));
    assert.ok(promptSpecRevision(specRevisionState).includes(D));
    const confirmHeading = '## Judgment Calls to Confirm';
    assert.ok(promptQa(baseState).includes(confirmHeading));
    // The QA prompt and the done.md template must name the same section, in the same place.
    for (const file of ['.canon/templates/done.md', 'templates/.canon/templates/done.md']) {
        const content = readRepoFile(file);
        const confirmAt = content.indexOf(`\n${confirmHeading}\n`);
        const decisionsAt = content.indexOf('\n## Decisions Made\n');
        assert.ok(confirmAt >= 0, `${file} is missing ${confirmHeading}`);
        assert.ok(decisionsAt > confirmAt, `${file} must place ${confirmHeading} before ## Decisions Made`);
    }
    assert.ok(promptSpecReview(baseState).includes(B));
});

void test('term-renames guidance stays aligned across spec surfaces', () => {
    const worktreeRoot = process.cwd();
    const readRepoFile = (relPath: string): string => fs.readFileSync(path.join(worktreeRoot, relPath), 'utf8');
    const title = 'Codebase-wide term renames: gate per string family, not per enumerated hit';
    const carriers = [
        '.claude/skills/canon-spec/SKILL.md',
        'templates/.claude/skills/canon-spec/SKILL.md',
        'src/orchestrator/prompts/templates/spec.md',
        'src/orchestrator/prompts/templates/spec-revision.md',
    ];

    for (const file of carriers) {
        assert.ok(readRepoFile(file).includes(title), `${file} is missing ${title}`);
    }

    const specLines = readRepoFile('src/orchestrator/prompts/templates/spec.md').split('\n').filter((line) => line.includes(title));
    const revisionLines = readRepoFile('src/orchestrator/prompts/templates/spec-revision.md').split('\n').filter((line) => line.includes(title));
    assert.equal(specLines.length, 1, 'spec.md must contain one term-renames bullet');
    assert.equal(revisionLines.length, 1, 'spec-revision.md must contain one term-renames bullet');
    assert.equal(specLines[0], revisionLines[0], 'term-renames bullets must be identical');

    assert.ok(promptSpec(baseState).includes(title));
    assert.ok(promptSpecRevision(specRevisionState).includes(title));
});

void test('interactive runClaude omits --max-budget-usd', { concurrency: false }, async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'interactive-claude-args-'));
    const binDir = path.join(tempDir, 'bin');
    const argsFile = path.join(tempDir, 'claude-args.txt');
    fs.mkdirSync(binDir, { recursive: true });
    fs.writeFileSync(path.join(binDir, 'claude'), [
        '#!/bin/sh',
        'set -eu',
        'printf "%s\\n" "$@" > "$FAKE_CLAUDE_ARGS_FILE"',
        'exit 0',
        '',
    ].join('\n'), { mode: 0o755 });

    const originalPath = process.env.PATH ?? '';
    process.env.PATH = `${binDir}${path.delimiter}${originalPath}`;
    process.env.FAKE_CLAUDE_ARGS_FILE = argsFile;
    let args = '';
    try {
        await runClaude('interactive prompt', true, null, 'opus', 'high', '20.00', undefined, tempDir);
        args = fs.readFileSync(argsFile, 'utf8');
    } finally {
        process.env.PATH = originalPath;
        delete process.env.FAKE_CLAUDE_ARGS_FILE;
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
    assert.doesNotMatch(args, /--max-budget-usd/);
    assert.match(args, /--model\nopus\n--effort\nhigh/);
});

void test('QA docs prompt renders configured matches, flag-only drift, empty sets, and diff failure', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-docs-'));
    try {
        const configFile = path.join(root, '.canon/config.json');
        fs.mkdirSync(path.dirname(configFile), { recursive: true });
        const defaults = promptQa(baseState).split('- **Docs freshness')[1]?.split('\n')[0] ?? '';
        for (const doc of DEFAULT_PROTECTED_DOCS) assert.ok(defaults.includes(doc));
        assert.equal((defaults.match(/`docs\//g) ?? []).length, 5);
        assert.doesNotMatch(promptQa(baseState), /## Docs drift/);
        fs.writeFileSync(configFile, JSON.stringify({ docs_freshness: {
            protected: [], paths: { 'api/**': ['docs/api.md', 'AGENTS.md'], 'web/**': ['docs/web.md'] }, flag_only: ['AGENTS.md'],
        } }));
        const docs = resolveQaDocsFreshness(['task-a'], root, {
            getBaseBranch: () => 'main', getAffectedFiles: () => ({ ok: true, files: ['api/.internal/x.ts'] }),
        });
        const rendered = promptQa(baseState, null, docs);
        const bullet = rendered.split('- **Docs freshness')[1]?.split('\n')[0] ?? '';
        assert.match(bullet, /docs\/api.md/);
        assert.doesNotMatch(bullet, /AGENTS.md|docs\/web.md/);
        assert.match(rendered, /Docs drift.*AGENTS.md.*## Docs drift/);
        assert.match(promptQa(baseState, null, { editable: [], flagged: [] }), /no docs are configured for correction/);
        const warnings: string[] = [];
        const previous = console.error;
        console.error = (...args: unknown[]) => { warnings.push(args.join(' ')); };
        try {
            fs.writeFileSync(configFile, JSON.stringify({ docs_freshness: { protected: ['docs/protected.md'], paths: { '**': ['docs/mapped.md'] } } }));
            const fallback = resolveQaDocsFreshness(['task-a'], root, {
                getBaseBranch: () => 'main', getAffectedFiles: () => ({ ok: false, stderr: 'fixture diff failure' }),
            });
            assert.deepEqual(fallback, { editable: ['docs/protected.md'], flagged: [] });
            assert.match(warnings.join('\n'), /fixture diff failure.*docs\/mapped.md/);
        } finally { console.error = previous; }
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

void test('spec prompts inject maps only when configured', () => {
    const map = { 'api/**': ['docs/api-contract.md', 'docs/environment.md'] };
    for (const [builder, state, key] of [
        [promptSpec, baseState, 'promptSpec_withDocsMap'],
        [promptSpecRevision, specRevisionState, 'promptSpecRevision_withDocsMap'],
    ] as const) {
        assert.equal(builder(state, {}), builder(state));
        const rendered = builder(state, map);
        assert.match(rendered, /`api\/\*\*` → `docs\/api-contract.md`, `docs\/environment.md`/);
        assert.match(rendered, /List a mapped doc in Affected Files only if the implementer should edit it/);
        recordOrAssert(key, normalize(rendered));
    }
});

void test('implement park-resume prompt quotes the failure cause without operator recovery text', () => {
    const task = baseState.tasks[0];
    const parked: PipelineState = { ...baseState, provider: 'claude', tasks: [{ ...task, status: { ...task.status, escalations: [
        { date: '2026-10-31', phase: 'implement', reason: 'claude hit error_max_budget_usd. Fix the cause (auth, budget, network), then re-run `canon run test-pf-001`.', cause: 'claude hit error_max_budget_usd' },
    ] } }] };
    const prompt = promptImplementParkResume(parked);
    assert.match(prompt, /stopped before finishing: claude hit error_max_budget_usd\n/);
    assert.doesNotMatch(prompt, /Fix the cause|re-run `canon run/);
});

void test('Claude provider prompt builders use role holders and preserve task content verbatim', () => {
    const asClaude = (state: PipelineState): PipelineState => ({ ...state, provider: 'claude' });
    const initial = asClaude(baseState);
    const reroute = asClaude(makeState(makeReroutedTask()));
    for (const prompt of [
        promptSpec(initial), promptSpecRevision(asClaude(specRevisionState)), promptSpecReview(initial), promptSpecReview(reroute),
        promptPlan(asClaude(planState)), promptPlan(reroute), promptImplement(initial), promptImplementResume(initial),
        promptImplementParkResume(initial), promptImplementRevisions(asClaude(iterState), [], 'main'),
        promptImplementReroute(reroute), promptImplementReroute(reroute, true), promptCodeReview(initial, 'main'),
        promptQa(initial), promptArtifactFixup({ phase: 'implement', findings: ['fixture'], artifacts: ['tasks/test-pf-001/handoff.md'], attempt: 1, maxAttempts: 2 }),
    ]) assert.doesNotMatch(prompt, /\bCodex\b/);
    for (const prompt of [promptSpecReview(initial), promptImplement(initial), promptImplementRevisions(asClaude(iterState), [], 'main')]) {
        assert.match(prompt, /orchestrator owns commits/);
        assert.doesNotMatch(prompt, /sandbox blocks/);
        assert.doesNotMatch(prompt, /nobody reads your messages|Headless session:/);
        const resumed = toResumePrompt(prompt);
        assert.doesNotMatch(resumed, /Read docs\/patterns.md|orchestrator owns commits/);
    }
    const specPath = path.join(tmpRoot, TASK_ID, 'spec.md');
    const previous = fs.readFileSync(specPath, 'utf8');
    try {
        fs.appendFileSync(specPath, '\n## Known Risks\n\nCodex is a literal task-content sentinel.\n');
        assert.match(promptImplement(initial), /Codex is a literal task-content sentinel/);
    } finally { fs.writeFileSync(specPath, previous); }
});

for (const [key, getState] of [
    ['claude_code_review_round1', () => baseState], ['claude_code_review_round2', () => codeReviewRoundNState],
] as const) {
    void test(`${key} golden`, () => {
        const prompt = promptCodeReview({ ...getState(), provider: 'claude' }, 'main', null, reviewLenses(null), null, [], null, false, ANCHORED_LENS_RETURN);
        assert.doesNotMatch(prompt, /cold-Codex|codex review|\bCodex\b/);
        assert.ok(prompt.includes(ANCHORED_LENS_RETURN));
        assert.ok(prompt.includes(COLD_CLAUDE_LENS_RETURN));
        recordOrAssert(key, normalize(prompt));
    });
}

for (const interactive of [false, true]) {
    void test(`Claude role prompts gate unattended instructions (interactive=${interactive})`, { concurrency: false }, async () => {
        const { agentBackendFor } = await import('../src/orchestrator/agents/backend.js');
        const { roleConfigFor } = await import('../src/lib/pipeline-policy.js');
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-role-headless-'));
        const argvFile = path.join(dir, 'argv.json');
        const oldPath = process.env.PATH;
        fs.writeFileSync(path.join(dir, 'claude'), `#!${process.execPath}
require('fs').writeFileSync(${JSON.stringify(argvFile)},JSON.stringify(process.argv.slice(2)));
console.log(JSON.stringify({type:'result',session_id:'phase-session',result:'done'}));
`, { mode: 0o755 });
        try {
            process.env.PATH = `${dir}${path.delimiter}${oldPath ?? ''}`;
            const state: PipelineState = { ...baseState, provider: 'claude' };
            for (const role of ['implementer', 'spec_reviewer'] as const) {
                const prompt = role === 'implementer' ? promptImplement(state) : promptSpecReview(state);
                await agentBackendFor(role, roleConfigFor('claude')).run({ role, phase: role === 'implementer' ? 'implement' : 'spec_review', tasks: state.tasks, prompt, interactive, resumeId: null, cwd: dir });
                const args = JSON.parse(fs.readFileSync(argvFile, 'utf8')) as string[];
                const sent = interactive ? args.at(-1)! : args[args.indexOf('-p') + 1];
                assert.equal((sent.match(/this runs non-interactively/g) ?? []).length, interactive ? 0 : 1);
                assert.doesNotMatch(sent, /Headless session:/);
                if (interactive) assert.doesNotMatch(sent, /nobody reads your messages|Always end by writing the phase artifact/);
                else assert.match(sent, /Always end by writing the phase artifact and running the phase command\(s\).*including when you recorded Blockers/);
            }
        } finally {
            if (oldPath === undefined) delete process.env.PATH; else process.env.PATH = oldPath;
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });
}

void test('scope manifest contract agrees across authoring surfaces', () => {
    const carriers = [
        promptSpec(makeState(makeTask())),
        ...['.canon/templates/spec.md', '.claude/skills/canon-spec/SKILL.md', 'src/orchestrator/prompts/templates/spec-revision.md', 'src/orchestrator/prompts/templates/code-review-foreman.md']
            .map(file => fs.readFileSync(path.join(process.cwd(), file), 'utf8')),
    ];
    for (const carrier of carriers) {
        assert.ok(carrier.includes(SPEC_MANIFEST_CONTRACT));
        assert.doesNotMatch(carrier, /not directories/);
    }
});

void test('amendment AC-A3: full-send foreman carries the contract and a valid scope row', () => {
    const prompt = promptCodeReview(baseState, 'main', null, null, null, ['src/extra-helper.ts']);
    assert.ok(prompt.includes(SPEC_MANIFEST_CONTRACT));
    const row = prompt.split('\n').find(line => line.startsWith('| `path/to/changed-file.ts`'));
    assert.ok(row, 'foreman example row must be rendered');
    const markdown = ['## Design', '### Affected Files', '| File | Change |', '|---|---|', '| `base.ts` | base |',
        '## Amendment (full-send scope)', '### Affected Files', '| File | Change |', '|---|---|', row].join('\n');
    assert.deepEqual(lintSpecManifest(markdown), []);
    const paths = scanSpecManifest(markdown).sections.flatMap(section => blocksToRecords(section.affectedFiles[0]?.blocks ?? []))
        .flatMap(record => parseHandoffPathCell(Object.values(record)[0]).paths);
    assert.ok(paths.includes('path/to/changed-file.ts'));
});


void test('promptImplementRevisions_preflight', () => {
    const status = makeStatus();
    status.phases.code_review = phase('claude', { preflight_rejections_current_loop: 1 });
    const prompt = normalize(promptImplementRevisions(makeState(makeTask({ status })), [], 'main'));
    recordOrAssert('promptImplementRevisions_preflight', prompt);
    assert.match(prompt, /Self-Check table, Changes table/);
    assert.match(prompt, /adding or repairing the baseline `## Self-Check` section in place — an Iteration `### Self-Check` subsection does not satisfy the pre-flight/);
});

void test('Self-Check authoring prompts retain evidence and whole-branch supersession instructions', () => {
    for (const prompt of [promptImplement(baseState), promptImplementReroute(rerouteState)]) {
        assert.match(prompt, /Record each check's evidence in handoff.md's `## Self-Check` table/);
        assert.match(prompt, /Write the section even if the handoff template you are using lacks it/);
    }
    assert.match(promptImplementReroute(rerouteState), /covers all work on the branch: carry earlier rounds' Self-Check evidence forward/);
    const revision = promptImplementRevisions(iterState, [], 'main');
    assert.match(revision, /One exception: a `### Self-Check` subsection[^\n]*restates whole-branch evidence rather than this round's delta/);
    assert.match(revision, /adds, renames, or changes behavioral tests, contracts, or guards, or a review finding says an earlier row is contradicted/);
    assert.match(revision, /Each row you write restates that check's evidence for all work on the branch, not only this round, and supersedes the earlier version of that row; leave earlier rows in place as history/);
    assert.match(promptImplementResume(baseState), /the `## Self-Check` evidence table — test integrity, restatement sweep, sibling parity, each with evidence or `N\/A — <reason>`/);
    const anchored = anchoredPrompt(codeReviewRoundNState);
    assert.match(anchored, /red-first evidence across the whole handoff.*latest filled Self-Check row per check/);
});

const AGY_PIN = { headSha: 'f'.repeat(40), coldRange: `${'e'.repeat(40)}..${'f'.repeat(40)}` };

void test('Gemini prompts name their roles without Codex wording', () => {
    const gemini = (state: PipelineState): PipelineState => ({ ...state, provider: 'gemini' });
    const initial = gemini(baseState);
    const reroute = gemini(rerouteState);
    const reviewed = 'No findings.';
    const rendered = {
        gemini_spec_review: promptSpecReview(initial),
        gemini_implement: promptImplement(initial),
        gemini_qa: promptQa(initial),
        gemini_code_review_round1: promptCodeReview(initial, 'main', null, reviewLenses(reviewed, 'agy'), null, [], AGY_PIN, false, ANCHORED_LENS_RETURN),
        gemini_code_review_round2: promptCodeReview(gemini(codeReviewRoundNState), 'main', null, reviewLenses(reviewed, 'agy'), null, [], AGY_PIN, false, ANCHORED_LENS_RETURN),
    };
    for (const [key, prompt] of Object.entries(rendered)) {
        assert.doesNotMatch(prompt, /codex/i, key);
        recordOrAssert(key, normalize(prompt));
    }
    for (const prompt of [
        promptSpecReview(reroute), promptPlan(gemini(planState)), promptPlan(reroute),
        promptImplementResume(initial), promptImplementRevisions(gemini(iterState), [], 'main'),
        promptImplementReroute(reroute), promptImplementReroute(reroute, true),
    ]) assert.doesNotMatch(prompt, /codex/i);
    assert.match(rendered.gemini_spec_review, /Claude writes specs → Gemini reviews specs/);
    assert.match(rendered.gemini_implement, /the orchestrator owns commits/);
    assert.doesNotMatch(rendered.gemini_implement.split('## Relevant Pitfalls')[0], /sandbox/);
    assert.match(rendered.gemini_code_review_round2, /This is Round 2/);
    assert.match(rendered.gemini_code_review_round1, /Cold Lens Findings — Cold-Gemini/);
    assert.doesNotMatch(toResumePrompt(rendered.gemini_implement), /the orchestrator owns commits/);
    assert.doesNotMatch(promptImplementReroute(reroute, true), /the orchestrator owns commits/);
});

void test('every Gemini foreman range ends at the pinned reviewed head', () => {
    const state: PipelineState = { ...codeReviewRoundNState, provider: 'gemini' };
    const deltaBase = 'e'.repeat(40);
    const fullCommand = `git diff main...${AGY_PIN.headSha}`;
    const deltaCommand = `git diff ${AGY_PIN.coldRange}`;
    assert.throws(() => promptCodeReview(state, 'main'), /need the pinned head SHA/);
    for (const diff of [null, { diff: 'fixture full diff', truncated: true }]) {
        const prompt = promptCodeReview(state, 'main', diff, reviewLenses('No findings.', 'agy'), null, [], AGY_PIN);
        assert.doesNotMatch(prompt, /\.\.\.?HEAD\b/);
        assert.match(prompt, new RegExp(`cold-Gemini reviewed .${AGY_PIN.coldRange.replace('..', '\\.\\.')}.`));
        assert.ok(prompt.includes(fullCommand));
        if (diff) assert.ok(prompt.includes(`Retrieve the omitted remainder with \`${fullCommand}\``));
    }
    for (const deltaDiff of [null, { diff: 'fixture delta', truncated: false }, { diff: 'fixture delta', truncated: true }]) {
        const prompt = promptCodeReview(state, 'main', null, reviewLenses('No findings.', 'agy'), { scope: 'delta', base: deltaBase, reason: 'delta', deltaDiff }, [], AGY_PIN);
        assert.doesNotMatch(prompt, /\.\.\.?HEAD\b/);
        assert.ok(prompt.includes(`Retrieve the task diff with \`${fullCommand}\``));
        assert.ok(prompt.includes(`cold-Gemini reviewed \`${AGY_PIN.coldRange}\``));
        assert.ok(prompt.includes(deltaDiff ? `Delta diff (\`${AGY_PIN.coldRange}\`)` : `Retrieve it with \`git diff ${AGY_PIN.coldRange}\``));
        if (deltaDiff?.truncated) assert.ok(prompt.includes(`Retrieve the omitted remainder with \`${deltaCommand}\``));
    }
});

void test('spec review names the effective holders at each review boundary', () => {
    const rule = (state: PipelineState): string | undefined =>
        promptSpecReview(state).split('\n').find(line => line.startsWith('**Cross-review rule**'));
    const prefix = '**Cross-review rule**: No agent reviews its own output.';
    const independent = 'Reviewers use independent sessions; cold code-review lenses remain spec-blind.';
    assert.equal(rule(baseState), `${prefix} Claude writes specs → Codex reviews specs. Codex writes code → Claude reviews code.`);
    assert.equal(rule({ ...baseState, provider: 'gemini' }), `${prefix} Claude writes specs → Gemini reviews specs. Gemini writes code → Claude reviews code.`);
    assert.equal(rule({ ...baseState, provider: 'agy-codex' }), `${prefix} Gemini writes specs → Codex reviews specs. Codex writes code → Gemini reviews code.`);
    for (const [provider, display] of [['claude', 'Claude'], ['codex', 'Codex']] as const) {
        assert.equal(rule({ ...baseState, provider }), `**Cross-review rule**: Separate ${display} sessions write specs, review specs, implement code and review code. ${independent}`);
    }
    const roles = { author: 'agy', spec_reviewer: 'agy', implementer: 'codex', reviewer: 'codex', qa: 'agy', spec_reviewers: [], cold_reviewers: [] } as const;
    assert.equal(rule({ ...baseState, roles }), `${prefix} Separate Gemini sessions write specs and review specs. Separate Codex sessions implement code and review code. ${independent}`);
    assert.equal(rule({ ...baseState, roles: { ...roles, author: 'claude', spec_reviewer: 'codex', implementer: 'agy', reviewer: 'agy' } }),
        `${prefix} Claude writes specs → Codex reviews specs. Separate Gemini sessions implement code and review code. ${independent}`);
    assert.match(promptImplement(baseState), /Claude will evaluate/);
    assert.match(promptImplement({ ...baseState, provider: 'agy-codex' }), /Gemini will evaluate/);
});

void test('split role startup follows the active reviewer or implementer', async () => {
    const { roleConfigFor } = await import('../src/lib/pipeline-policy.js');
    for (const [spec_reviewer, implementer] of [['codex', 'agy'], ['agy', 'codex']] as const) {
        const roles = { ...roleConfigFor('mixed'), spec_reviewer, implementer };
        for (const original of [baseState, rerouteState]) {
            const state = { ...original, roles };
            const review = promptSpecReview(state);
            assert.equal(review.includes('sandbox blocks'), spec_reviewer === 'codex');
            for (const prompt of [promptImplement(state), promptImplementRevisions(state, [], 'main')]) {
                assert.equal(prompt.includes('sandbox blocks'), implementer === 'codex');
            }
        }
    }
});

void test('multi-slot spec prompts preserve review framing and ordered evidence', async () => {
    const { roleConfigFor } = await import('../src/orchestrator/policy.js');
    const roles = { ...roleConfigFor('mixed'), spec_reviewers: ['claude', 'codex'] as const };
    const state = { ...baseState, roles };
    const opts = { isReroute: false, fullSendActive: false };
    const lens = promptSpecReviewLens(state, { ...opts, backend: 'claude' });
    assert.match(lens, /spec-Claude/);
    const clean = /```text\n([\s\S]*?)\n```/.exec(lens)?.[1];
    assert.ok(clean);
    const { isValidSpecReviewLensReturn } = await import('../src/orchestrator/phases/spec-review.js');
    assert.equal(isValidSpecReviewLensReturn(clean), true);
    assert.doesNotMatch(lens, /canon task phase/);
    assert.doesNotMatch(lens, /Edit files in the working tree|Record it as a Blocker|git ownership|write it under the Shape Check section/i);
    assert.match(lens, /Read docs\/patterns\.md/);
    assert.match(lens, /For a judgment call:/);
    const evidence = [{ backend: 'claude' as const, label: 'spec-Claude', path: '/tmp/a', findings: 'FIRST-EVIDENCE' }, { backend: 'codex' as const, label: 'spec-Codex', path: '/tmp/b', findings: 'SECOND-EVIDENCE' }];
    const foreman = promptSpecReviewForeman(state, evidence, 'inline', opts);
    assert.ok(foreman.indexOf('spec-Claude') < foreman.indexOf('spec-Codex'));
    assert.match(foreman, /FIRST-EVIDENCE/);
    assert.match(foreman, /Claude and Codex spec-review lenses review them/);
    const byPath = promptSpecReviewForeman(state, evidence, 'by_path', opts);
    assert.match(byPath, /\/tmp\/a/);
    assert.doesNotMatch(byPath, /FIRST-EVIDENCE/);
    const reroute = { ...makeState(makeReroutedTask()), roles };
    const amendment = promptSpecReviewForeman(reroute, evidence, 'inline', { isReroute: true, fullSendActive: false });
    assert.match(amendment, /## Amendment Review/);
    assert.doesNotMatch(promptSpecReviewLens(reroute, { backend: 'codex', isReroute: true, fullSendActive: false }), /canon task phase|For a judgment call:/);
    for (const backend of ['claude', 'codex', 'agy'] as const) {
        for (const [reviewState, isReroute] of [[state, false], [reroute, true]] as const) {
            const rendered = promptSpecReviewLens(reviewState, { backend, isReroute, fullSendActive: false });
            assert.doesNotMatch(rendered, /Edit files in the working tree|Record it as a Blocker|git ownership|write it under the Shape Check section/i);
            assert.doesNotMatch(rendered, /canon task phase/i);
            assert.match(rendered, /Read docs\/patterns\.md/);
        }
    }
    assert.doesNotMatch(amendment, /This is Round \d/);
    const first = makeReroutedTask('first', 1);
    first.status.phases.spec_review!.iterations_current_loop = 1;
    const firstAmendment = promptSpecReviewForeman({ ...makeState(first), roles }, evidence, 'inline', { isReroute: true, fullSendActive: false });
    assert.doesNotMatch(firstAmendment, /This is Round \d/);
    assert.match(firstAmendment, /`first`: `## Amendment Review`/);
    assert.match(firstAmendment, /re-read the current spec\.md and spec-review\.md/i);
    assert.doesNotMatch(firstAmendment, /If your context is cold/i);
    const rule = promptSpecReview(state).split('\n').find(line => line.startsWith('- For a judgment call:'))!;
    assert.ok(lens.includes(rule));
    assert.ok(foreman.includes(rule));
    assert.doesNotMatch(amendment, /For a judgment call:/);
    assert.ok(foreman.indexOf('FIRST-EVIDENCE') < foreman.indexOf('canon task phase'));
    const reversed = promptSpecReviewForeman({ ...state, roles: { ...roles, spec_reviewers: ['codex', 'claude'] } }, [...evidence].reverse(), 'inline', opts);
    assert.ok(reversed.indexOf('### spec-Codex') < reversed.indexOf('### spec-Claude'));
    const fullTask = { ...state.tasks[0], status: { ...state.tasks[0].status, full_send: true } };
    const fullState = { ...state, tasks: [fullTask] };
    assert.match(promptSpecReviewLens(fullState, { backend: 'codex', isReroute: false, fullSendActive: true }), /Full-send mode active/);
    assert.match(promptSpecReviewForeman(fullState, evidence, 'inline', { isReroute: false, fullSendActive: true }), /Full-send mode active/);
    const second = makeReroutedTask('second', 2);
    const exempt = makeReroutedTask('exempt', 1);
    exempt.status.phases.implement = { ...exempt.status.phases.implement!, reroute_exempt: true } as typeof exempt.status.phases.implement;
    const bundle = { ...state, tasks: [second, exempt], isBundle: true };
    const bundlePrompt = promptSpecReviewForeman(bundle, evidence, 'inline', { isReroute: true, fullSendActive: false });
    const bundleLens = promptSpecReviewLens(bundle, { backend: 'claude', isReroute: true, fullSendActive: false });
    assert.match(bundleLens, /tag first, then the task ID/i);
    assert.match(bundleLens, /no headings between findings/i);
    assert.doesNotMatch(bundlePrompt, /This is Round \d/);
    assert.match(bundlePrompt, /`second`: `## Amendment Review Round 2`/);
    assert.doesNotMatch(bundlePrompt, /`exempt`: `## Amendment Review/);
    assert.match(bundlePrompt, /EXEMPT/);
    assert.doesNotMatch(bundlePrompt, /produce a completely fresh review/);
    const followTask = makeTask();
    followTask.status.phases.spec_review!.iterations_current_loop = 1;
    const follow = promptSpecReviewForeman({ ...state, tasks: [followTask] }, evidence, 'inline', opts);
    assert.match(follow, /This is Round 2/);
    assert.match(follow, /each lens reviewed the current spec fresh/);
    assert.match(follow, /re-read the current spec\.md and spec-review\.md/i);
    assert.doesNotMatch(follow, /If your context is cold/i);
});
