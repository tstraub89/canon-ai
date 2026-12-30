import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classifyIdle } from '../src/cli/commands/watch.js';
import { readStatusFromPath } from '../src/orchestrator/state.js';
import { gatherRunContext } from '../src/orchestrator/run-context.js';
import { codexUsageLimit, createCodexFailureTracker } from '../src/orchestrator/agents/codex.js';
import { pathToFileURL } from 'node:url';
import type { StatusJson } from '../src/orchestrator/types.js';
import {
    WORKTREE_ROOT, PLAN_LIMIT, codexLimitEvents, combinedOutput, implementGateSeedFile,
    API_SPEND, OUT_OF_CREDITS, QUOTA, SPEND_CAP, TSX_LOADER, gitIn, makeImplementGateFixture,
    makeReviewLoopStatus, prepareReviewEntryMainFixture, runReviewLoopMain, readAgentInvocations, runMainInline, runNodeInline, withTempDir,
    writeApprovedSpecReview, writeImplementEvidenceFixture,
} from './run-task-safety-helpers.js';

const codexUrl = JSON.stringify(pathToFileURL(path.join(WORKTREE_ROOT, 'src/orchestrator/agents/codex.ts')).href);
const limitResult = { events: codexLimitEvents(), exit: 1 };

function runFakeCodex(dir: string, events: unknown[], end = 'process.exitCode = 1;') {
    const stream = events.map(event => `console.log(${JSON.stringify(JSON.stringify(event))});`).join('\n');
    fs.writeFileSync(path.join(dir, 'codex'), `#!${process.execPath}\n${stream}\n${end}\n`, { mode: 0o755 });
    return runNodeInline(`
        import { runCodex } from ${codexUrl};
        try {
            const result = await runCodex('test', false, null, 'fake', 'high', undefined, process.cwd());
            console.log('RESULT', JSON.stringify({ failureMessage: result.failureMessage, usageLimit: result.usageLimit }));
        } catch (error) {
            console.log('THROWN', error.name, error.reason);
        }
    `, { ...process.env, PATH: dir + path.delimiter + process.env.PATH }, dir);
}

void test('red-first AC-1: Codex warning includes the exit and exactly one copy of the message', () => {
    withTempDir('codex-failure-', dir => {
        const result = runFakeCodex(dir, limitResult.events);
        assert.equal(result.status, 0, combinedOutput(result));
        const warning = result.stderr.split('\n').find(line => line.includes('Codex exited with status 1'));
        assert.ok(warning, combinedOutput(result));
        assert.equal(warning.split(PLAN_LIMIT).length - 1, 1, warning);
    });
});

void test('red-first AC-6: a limit stops the first changed implement pass before a retry', () => {
    withTempDir('implement-limit-', dir => {
        const fixture = makeImplementGateFixture(dir);
        const result = fixture.main([], {
            ...fixture.script(`fs.appendFileSync(${JSON.stringify(implementGateSeedFile)}, 'partial');`),
            FAKE_CODEX_RESULTS: JSON.stringify([limitResult]),
        });
        assert.deepEqual(readAgentInvocations(fixture.agentLog), ['codex'], combinedOutput(result));
        assert.equal(result.status, 2, combinedOutput(result));
        assert.equal(fixture.status().phases.implement?.status, 'blocked');
        assert.doesNotMatch(combinedOutput(result), /Attempting one-shot retry|Retry produced artifact/);
        assertLimitBlock(fixture, result, 'implement', 1);
        const id = fixture.ids[0];
        const context = gatherRunContext(id, { resolveTaskDirImpl: () => path.join(fixture.tasksRoot, id) });
        const idle = classifyIdle(context, id);
        assert.equal(idle.kind, 'auto_block');
        assert.equal(idle.phase, 'implement');
        assert.equal(idle.state, 'blocked');
    });
});

const failedTurn = (message: unknown) => ({ type: 'turn.failed', error: { message } });
const errorEvent = (message: unknown) => ({ type: 'error', message });

void test('Codex failure tracker keeps the latest usable message with turn.failed precedence', () => {
    const invalid = [failedTurn(42), failedTurn('  '), { type: 'turn.failed', error: 'text' }, errorEvent(null)];
    const cases = [
        { events: [errorEvent('first'), failedTurn('old turn'), failedTurn('last turn'), errorEvent('last error'), ...invalid], message: 'last turn' },
        { events: [errorEvent('old error'), errorEvent('last error'), ...invalid], message: 'last error' },
        { events: invalid, message: null },
        { events: [failedTurn(' first\nsecond\r\n  third\t')], message: 'first second third' },
        { events: [failedTurn('x'.repeat(600))], message: 'x'.repeat(499) + '…' },
    ];
    for (const { events, message } of cases) {
        const tracker = createCodexFailureTracker();
        for (const event of events) tracker.observe(event);
        assert.equal(tracker.message(), message);
    }
});

void test('only the five Codex usage-limit phrases qualify on a numeric non-zero exit', () => {
    for (const message of [PLAN_LIMIT, OUT_OF_CREDITS, SPEND_CAP, QUOTA, API_SPEND]) {
        assert.equal(codexUsageLimit(1, message), true, message);
        assert.equal(codexUsageLimit(1, message.toUpperCase()), true, message);
        assert.equal(codexUsageLimit(0, message), false, message);
        assert.equal(codexUsageLimit(null, message), false, message);
    }
    for (const message of ["You've reached your usage limit", 'Rate limit reached for requests', 'Quota exceeded']) {
        assert.equal(codexUsageLimit(1, message), false, message);
    }
});

void test('a successful Codex call ignores an earlier error event', () => {
    withTempDir('codex-success-', dir => {
        const result = runFakeCodex(dir, [errorEvent(PLAN_LIMIT), { type: 'turn.completed' }], '');
        assert.equal(result.status, 0, combinedOutput(result));
        assert.match(result.stdout, /RESULT \{"failureMessage":null,"usageLimit":false\}/);
        assert.ok(!combinedOutput(result).includes(PLAN_LIMIT), combinedOutput(result));
    });
});

void test('malformed Codex failure events leave the exit warning intact', () => {
    withTempDir('codex-malformed-', dir => {
        const result = runFakeCodex(dir, [null, failedTurn({ text: PLAN_LIMIT }), errorEvent(''), failedTurn('  ')],
            'console.log("{broken json"); process.exitCode = 1;');
        assert.equal(result.status, 0, combinedOutput(result));
        assert.match(result.stderr, /Codex exited with status 1 —/);
        assert.match(result.stdout, /RESULT \{"failureMessage":null,"usageLimit":false\}/);
        assert.doesNotMatch(result.stdout, /THROWN/);
    });
});

for (const message of [null, 'The stream disconnected']) {
    void test(`Codex signal error ${message ? 'includes the failure message' : 'keeps the existing reason'}`, () => {
        withTempDir('codex-signal-', dir => {
            const result = runFakeCodex(dir, message ? [failedTurn(message)] : [],
                'setTimeout(() => process.kill(process.pid, "SIGTERM"), 30);');
            assert.equal(result.status, 0, combinedOutput(result));
            const thrown = result.stdout.split('\n').find(line => line.startsWith('THROWN'));
            assert.equal(thrown, 'THROWN AgentSessionError codex session received signal SIGTERM' + (message ? `; Codex reported: ${message}` : ''));
        });
    });
}

type Fixture = ReturnType<typeof makeImplementGateFixture>;
type RunResult = ReturnType<Fixture['main']>;
const seed = implementGateSeedFile;
const changeSource = `fs.appendFileSync(${JSON.stringify(seed)}, 'work in progress');`;
const results = (...entries: (typeof limitResult & { stderr?: string; signal?: NodeJS.Signals })[]) => ({
    FAKE_CODEX_RESULTS: JSON.stringify(entries),
});
const success = { events: [], exit: 0 };
const firstFailure = { events: [failedTurn('The initial stream disconnected')], exit: 1 };

function assertLimitBlock(f: Fixture, run: RunResult, phase: 'implement' | 'spec_review' | 'code_review', calls: number, message = PLAN_LIMIT): string {
    assert.equal(run.status, 2, combinedOutput(run));
    for (const id of f.ids) {
        const status = f.status(id);
        assert.equal(status.phases[phase]?.status, 'blocked', id);
        assert.equal(status.phases[phase]?.auto_block_count, 1, id);
        assert.equal(status.escalations?.length, 1, id);
        const escalation = status.escalations?.[0];
        assert.equal(escalation?.usage_limit, true, combinedOutput(run));
        assert.equal(escalation.phase, phase);
        assert.ok(escalation.cause, escalation.reason);
        assert.ok(escalation.cause.includes(message), escalation.cause);
        assert.doesNotMatch(escalation.cause, /canon run|Once the limit clears/);
        assert.ok(escalation.reason.includes(message), escalation.reason);
        assert.match(escalation.reason, /it resets, or you add credits or raise the cap or quota/);
        assert.doesNotMatch(escalation.reason, /Fix the cause|canon task accept|hallucination|No Affected Files changed|changed no Affected Files/);
        assert.deepEqual(printedCommand(escalation.reason).slice(0, 2), ['canon', 'run']);
        assert.deepEqual(printedCommand(escalation.reason).slice(2), f.ids);
        assert.ok(run.stderr.includes(`[reason=${escalation.reason}]`), run.stderr);
    }
    assert.deepEqual(f.argv().map(call => call.agent), Array.from({ length: calls }, () => 'codex'));
    return f.status().escalations![0].reason;
}

function printedCommand(reason: string): string[] {
    return reason.match(/\x60(canon run [^\x60]+)\x60/)?.[1].split(' ') ?? [];
}

function rerun(f: Fixture, reason: string, env: NodeJS.ProcessEnv = {}): RunResult {
    const [, , taskId, ...args] = printedCommand(reason);
    assert.ok(taskId, reason);
    return runMainInline(taskId, args, { ...f.env, ...env }, f.localDir);
}

function setImplementRevision(f: Fixture): void {
    f.save(f.ids[0], status => { status.phases.code_review!.iterations_current_loop = 1; });
}

function writeValidHandoff(f: Fixture, id = f.ids[0]): void {
    const spec = path.join(f.tasksRoot, id, 'spec.md');
    const contents = fs.readFileSync(spec, 'utf8');
    writeImplementEvidenceFixture(f.tasksRoot, id, ['`' + seed + '`']);
    fs.writeFileSync(spec, contents);
}

function preserveHandoffBeforeSession(f: Fixture): void {
    writeValidHandoff(f);
    const file = path.join(f.tasksRoot, f.ids[0], 'handoff.md');
    gitIn(f.localDir, 'add', '-f', file);
    gitIn(f.localDir, 'commit', '-m', 'prior round handoff');
}

for (const { scenario, revision, reroute: isReroute, partial, validHandoff } of [
    { scenario: 'first pass without changes' },
    { scenario: 'reroute without changes', reroute: true },
    { scenario: 'revision with a previous valid handoff and no changes', revision: true, validHandoff: true },
    { scenario: 'revision with a previous valid handoff and partial changes', revision: true, partial: true, validHandoff: true },
    { scenario: 'reroute with a previous valid handoff and partial changes', reroute: true, partial: true, validHandoff: true },
    { scenario: 'first pass marked done with invalid handoff and no changes' },
    { scenario: 'revision marked done with invalid handoff and no changes', revision: true },
]) {
    void test(`usage limit blocks implement before gates or evidence recovery: ${scenario}`, () => {
        withTempDir('implement-limit-', dir => {
            const f = makeImplementGateFixture(dir);
            if (revision) setImplementRevision(f);
            if (isReroute) f.reroute();
            if (validHandoff) preserveHandoffBeforeSession(f);
            const run = f.main([], {
                ...results(limitResult),
                ...(partial ? f.script(changeSource) : {}),
                ...(scenario.includes('marked done') ? { FAKE_AGENT_COMPLETE_PHASE: 'implement' } : {}),
            });
            const reason = assertLimitBlock(f, run, 'implement', 1);
            assert.doesNotMatch(combinedOutput(run), /Current phase: code_review|Attempting one-shot retry|Auto-advanced/);
            assert.equal(f.status().sessions?.implementer, 'test-thread');
            if (validHandoff && (revision && !partial || isReroute)) {
                rerun(f, reason, partial ? f.script(changeSource) : {});
                assert.deepEqual(f.argv()[1]?.argv.slice(0, 3), ['exec', 'resume', 'test-thread']);
                const prompt = f.argv()[1].argv.join('\n');
                assert.match(prompt, revision ? /ITERATION 2/ : /[Rr]eroute/);
                assert.doesNotMatch(prompt, /Work may be partial/);
            }
        });
    });
}

for (const initial of [firstFailure, success]) {
    void test(`an incomplete implement retry parks on a usage limit after initial exit ${initial.exit}`, () => {
        withTempDir('implement-retry-limit-', dir => {
            const f = makeImplementGateFixture(dir);
            writeValidHandoff(f);
            const handoff = path.join(f.tasksRoot, f.ids[0], 'handoff.md');
            const contents = fs.readFileSync(handoff, 'utf8');
            fs.writeFileSync(handoff, '');
            const run = f.main([], {
                ...results(initial, limitResult),
                ...f.script(`${changeSource}
                    if (process.argv.includes('resume')) fs.writeFileSync(${JSON.stringify(handoff)}, ${JSON.stringify(contents)});`),
            });
            assertLimitBlock(f, run, 'implement', 2);
            assert.match(combinedOutput(run), /Attempting one-shot retry/);
            assert.doesNotMatch(combinedOutput(run), /Retry produced artifact|Current phase: code_review/);
        });
    });
}

void test('a retry that finished implement with valid evidence can report a trailing limit', () => {
    withTempDir('implement-retry-complete-', dir => {
        const f = makeImplementGateFixture(dir);
        writeValidHandoff(f);
        const handoff = path.join(f.tasksRoot, f.ids[0], 'handoff.md');
        const contents = fs.readFileSync(handoff, 'utf8');
        fs.writeFileSync(handoff, '');
        const run = f.main(['--step'], {
            ...results(success, limitResult),
            ...f.script(`${changeSource}
                if (process.argv.includes('resume')) fs.writeFileSync(${JSON.stringify(handoff)}, ${JSON.stringify(contents)});`),
            FAKE_AGENT_COMPLETE_SEQUENCE: 'skip,implement',
        });
        assert.equal(run.status, 0, combinedOutput(run));
        assert.match(run.stdout, /Next phase: code_review/);
        assert.deepEqual(f.status().escalations, []);
        assert.equal(f.argv().length, 2);
    });
});

void test('a complete implement with a trailing limit still runs the Affected Files change gate', () => {
    withTempDir('implement-complete-limit-', dir => {
        const f = makeImplementGateFixture(dir);
        preserveHandoffBeforeSession(f);
        const run = f.main([], { ...results(limitResult), FAKE_AGENT_COMPLETE_PHASE: 'implement' });
        assert.equal(run.status, 2, combinedOutput(run));
        const escalation = f.status().escalations?.[0];
        assert.match(escalation?.reason ?? '', /No Affected Files changed/);
        assert.equal(escalation?.usage_limit, undefined);
        assert.equal(f.argv().length, 1);
    });
});

for (const where of ['retry', 'initial', 'only agent, command and stderr'] as const) {
    void test(`ordinary implement failure retries and selects the correct exit reason: ${where}`, () => {
        withTempDir('implement-ordinary-failure-', dir => {
            const f = makeImplementGateFixture(dir);
            const retryMessage = 'The retry stream disconnected';
            const noise = {
                events: [
                    { type: 'item.completed', item: { type: 'agent_message', text: PLAN_LIMIT } },
                    { type: 'item.completed', item: { type: 'command_execution', command: 'test', aggregated_output: PLAN_LIMIT } },
                ],
                stderr: PLAN_LIMIT,
                exit: 1,
            };
            const run = f.main([], {
                ...results(where === 'only agent, command and stderr' ? noise : firstFailure,
                    where === 'retry' ? { events: [failedTurn(retryMessage)], exit: 1 } : success),
                ...f.script(changeSource),
            });
            assert.deepEqual(f.argv().map(call => call.agent), ['codex', 'codex'], combinedOutput(run));
            assert.equal(run.status, 2, combinedOutput(run));
            assert.deepEqual(f.status().escalations, []);
            const marker = run.stderr.split('\n').find(line => line.includes('orchestrator exit code=2'));
            assert.ok(marker, run.stderr);
            assert.ok(marker.includes("reason=Phase 'implement' did not reach 'done'"), marker);
            if (where === 'retry') {
                assert.ok(marker.includes(retryMessage));
                assert.ok(!marker.includes('initial stream'));
            } else if (where === 'initial') {
                assert.ok(marker.includes('The initial stream disconnected'));
            } else {
                assert.ok(!marker.includes(PLAN_LIMIT));
            }
        });
    });
}

void test('an implement usage-limit phrase past the display limit still parks without a retry', () => {
    withTempDir('implement-long-limit-', dir => {
        const f = makeImplementGateFixture(dir);
        const prefix = 'x'.repeat(520);
        const message = `${prefix} ${OUT_OF_CREDITS}`;
        const displayed = 'x'.repeat(499) + '…';
        const run = f.main([], {
            ...f.script(changeSource),
            ...results({ events: codexLimitEvents(message), exit: 1 }),
        });
        assert.deepEqual(f.argv().map(call => call.agent), ['codex'], combinedOutput(run));
        const reason = assertLimitBlock(f, run, 'implement', 1, displayed);
        assert.match(run.stderr, /Codex exited with status 1: x{499}… —/);
        assert.match(reason, /x{499}… Once the limit clears/);
        assert.doesNotMatch(combinedOutput(run), /x{500}|Attempting one-shot retry/);
    });
});

for (const retryMessage of [null, 'Authentication expired during the retry']) {
    void test(`an implement retry killed by SIGTERM ${retryMessage ? 'uses its own message' : 'keeps the initial message'}`, () => {
        withTempDir('implement-retry-signal-', dir => {
            const f = makeImplementGateFixture(dir);
            const run = f.main([], {
                ...f.script(changeSource),
                ...results(firstFailure, {
                    events: retryMessage ? [failedTurn(retryMessage)] : [], exit: 1, signal: 'SIGTERM',
                }),
            });
            assert.equal(run.status, 2, combinedOutput(run));
            assert.deepEqual(f.argv().map(call => call.agent), ['codex', 'codex']);
            assert.equal(f.status().phases.implement?.status, 'blocked');
            const escalation = f.status().escalations?.[0];
            assert.ok(escalation, combinedOutput(run));
            const diagnostic = retryMessage ?? 'The initial stream disconnected';
            assert.ok(escalation.reason.includes(`codex session received signal SIGTERM; Codex reported: ${diagnostic}`), escalation.reason);
            const marker = run.stderr.split('\n').find(line => line.includes('orchestrator exit code=2'));
            assert.ok(marker, run.stderr);
            assert.ok(marker.includes('codex session received signal SIGTERM') && marker.includes(diagnostic), marker);
            if (retryMessage) assert.doesNotMatch(marker, /initial stream/);
        });
    });
}

for (const phaseStatus of ['blocked', 'in_progress', 'provider switched'] as const) {
    void test(`first-pass usage-limit continuity when implement is ${phaseStatus}`, () => {
        withTempDir('implement-resume-limit-', dir => {
            const f = makeImplementGateFixture(dir);
            const run = f.main([], { ...results({ events: codexLimitEvents(OUT_OF_CREDITS), exit: 1 }),
                ...f.script(changeSource), FAKE_CODEX_THREAD_ID: 'limit-thread' });
            const reason = assertLimitBlock(f, run, 'implement', 1, OUT_OF_CREDITS);
            assert.equal(f.status().sessions?.implementer, 'limit-thread');
            assert.equal(f.status().session_backends?.implementer, 'codex');
            if (phaseStatus === 'provider switched') {
                const taskUrl = JSON.stringify(pathToFileURL(path.join(WORKTREE_ROOT, 'src/task/index.ts')).href);
                const change = runNodeInline(`import { taskCmd } from ${taskUrl}; taskCmd(['set', 'change-gate', 'provider', 'claude']);`, f.env, f.localDir);
                assert.equal(change.status, 0, combinedOutput(change));
            } else {
                f.save(f.ids[0], state => { state.phases.implement!.status = phaseStatus; });
            }
            const next = rerun(f, reason);
            const call = f.argv()[1];
            assert.ok(call, combinedOutput(next));
            const prompt = call.argv.join('\n');
            if (phaseStatus === 'provider switched') {
                assert.equal(call.agent, 'claude');
                assert.doesNotMatch(prompt, /limit-thread/);
            } else {
                assert.deepEqual(call.argv.slice(0, 3), ['exec', 'resume', 'limit-thread']);
                assert.match(prompt, /Work may be partial/);
                assert.ok(prompt.includes(OUT_OF_CREDITS));
                assert.doesNotMatch(prompt, /Once the limit clears|re-run `canon run|The code changes are already complete/);
            }
        });
    });
}

for (const limitWithoutId of [true, false]) {
    void test(limitWithoutId ? 'fresh limit with no thread.started clears the stale implementer id' :
        'latest ordinary implement block starts fresh with a stored mixed session', () => {
        withTempDir('implement-stale-session-', dir => {
            const f = makeImplementGateFixture(dir);
            f.save(f.ids[0], state => {
                state.sessions = { implementer: 'stale-id', codex: 'stale-legacy-id' };
                state.session_backends = { implementer: 'codex' };
                if (!limitWithoutId) {
                    state.phases.implement!.status = 'blocked';
                    state.escalations = [
                        { date: '2026-01-01', phase: 'implement', usage_limit: true, reason: PLAN_LIMIT },
                        { date: '2026-01-02', phase: 'implement', reason: 'Ordinary block' },
                    ];
                }
            });
            const first = f.main([], limitWithoutId ? { ...results(limitResult), FAKE_CODEX_THREAD_ID: '' } : {});
            assert.ok(!f.argv()[0].argv.includes('resume'), combinedOutput(first));
            if (limitWithoutId) {
                const reason = assertLimitBlock(f, first, 'implement', 1);
                assert.equal(f.status().sessions?.implementer, undefined);
                assert.equal(f.status().sessions?.codex, undefined);
                assert.equal(f.status().session_backends?.implementer, undefined);
                const second = rerun(f, reason);
                assert.ok(f.argv()[1] && !f.argv()[1].argv.includes('resume'), combinedOutput(second));
            }
        });
    });
}

const missingManifest = '# Spec\n\n## Design\n\nThe manifest is missing.\n';
for (const scenario of ['delicate full-send', 'forced invalid manifest', 'late invalid manifest', 'delicate bundle with late sibling manifest'] as const) {
    void test(`the printed implement usage-limit command honors startup and manifest gates: ${scenario}`, () => {
        withTempDir('implement-limit-command-', dir => {
            const bundled = scenario === 'delicate bundle with late sibling manifest';
            const delicate = bundled || scenario === 'delicate full-send';
            const forcedInvalid = scenario === 'forced invalid manifest';
            const f = makeImplementGateFixture(dir, bundled ? ['change-gate', 'sibling'] : undefined);
            const manifest = path.join(f.tasksRoot, bundled ? 'sibling' : f.ids[0], 'spec.md');
            if (forcedInvalid) fs.writeFileSync(manifest, missingManifest);
            if (delicate) f.save(f.ids[0], state => { state.delicate = true; state.full_send = true; });
            const edit = bundled || scenario === 'late invalid manifest'
                ? f.script(`fs.writeFileSync(${JSON.stringify(manifest)}, ${JSON.stringify(missingManifest)});`)
                : {};
            const run = f.main(delicate || forcedInvalid ? ['--force'] : [], { ...results(limitResult), ...edit });
            const reason = assertLimitBlock(f, run, 'implement', 1);
            assert.equal(reason.includes('startup requires --force'), delicate);
            if (delicate) assert.match(reason, /skips the change gate for each task with a manifest problem/);
            const next = rerun(f, reason);
            assert.equal(next.status, delicate ? 1 : 2, combinedOutput(next));
            assert.match(combinedOutput(next), delicate ? /requires --force/ : /Spec manifest pre-flight before implement/);
            assert.equal(f.argv().length, 1);
        });
    });
}

function prepareSpecReview(f: Fixture, count: number): void {
    for (const id of f.ids) {
        f.save(id, state => {
            const review = makeReviewLoopStatus(id, 'spec_review', count, 0, true) as typeof state;
            state.phases = review.phases;
            state.phases.spec_review!.verdict = 'approved_with_nits';
            state.phases.spec_review!.preflight_rejections_current_loop = 1;
            state.sessions = { spec_reviewer: 'previous-review-thread' };
            state.session_backends = { spec_reviewer: 'codex' };
        });
    }
}

const reviewState = (f: Fixture, id: string) => {
    const entry = f.status(id).phases.spec_review!;
    return {
        verdict: entry.verdict,
        iterations: entry.iterations,
        iterations_current_loop: entry.iterations_current_loop,
        iterations_total: entry.iterations_total,
        changes_requested_total: entry.changes_requested_total,
        preflight_rejections_current_loop: entry.preflight_rejections_current_loop,
    };
};
const taskUrl = JSON.stringify(pathToFileURL(path.join(WORKTREE_ROOT, 'src/task/index.ts')).href);
function recordReview(f: Fixture, id: string, reopen: boolean, amendment = false): string {
    const statusPath = path.join(f.tasksRoot, id, 'status.json');
    const commands = [
        `import { taskPhase } from ${taskUrl};`,
        `taskPhase(${JSON.stringify(id)}, 'spec_review', 'done', 'changes_requested');`,
        ...(reopen ? [`taskPhase(${JSON.stringify(id)}, 'spec_review', 'in_progress');`] : []),
    ];
    const heading = amendment ? '## Amendment Review' : '## Verdict';
    const review = `# Review

${heading}

- [x] **Changes requested**
`;
    return `
        fs.writeFileSync(${JSON.stringify(path.join(f.tasksRoot, id, 'spec-review.md'))}, ${JSON.stringify(review)});
        execFileSync(process.execPath, ['--import', ${JSON.stringify(TSX_LOADER)}, '-e', ${JSON.stringify(commands.join(' '))}],
            { stdio: 'inherit' });
        fs.copyFileSync(${JSON.stringify(statusPath)}, ${JSON.stringify(statusPath + '.observed')});
    `;
}

for (const mode of ['single', 'bundle', 'retry', 'delicate full-send', 'worktree'] as const) {
    void test(`spec_review usage limit restores phase-entry counters and parks: ${mode}`, () => {
        withTempDir('spec-review-limit-', dir => {
            const bundle = mode === 'bundle';
            const worktree = mode === 'worktree';
            const f = makeImplementGateFixture(dir, bundle ? ['change-gate', 'sibling'] : undefined, worktree);
            prepareSpecReview(f, 2);
            const id = f.ids[0];
            if (worktree) f.reroute();
            if (mode === 'single') f.save(id, state => { delete state.phases.spec_review!.changes_requested_total; });
            if (mode === 'delicate full-send') f.save(id, state => { state.delicate = true; state.full_send = true; });
            if (mode !== 'retry') writeApprovedSpecReview(f.tasksRoot, id);
            const before = f.ids.map(member => reviewState(f, member));
            const completed = bundle ? 'sibling' : id;
            const record = recordReview(f, completed, worktree || mode === 'retry', worktree);
            const completion = bundle || worktree ? f.script(record)
                : mode === 'retry' ? f.script(`if (fs.readFileSync(${JSON.stringify(f.agentLog)}, 'utf8').trim().split('\\n').length === 2) { ${record} }`)
                    : {};
            const cap = '3';
            const run = f.main(mode === 'delicate full-send' ? ['--force'] : [], {
                ...results(...(mode === 'retry' ? [success, limitResult] : [limitResult])),
                ...completion,
                MAX_REVIEW_LOOPS: cap,
            });
            const reason = assertLimitBlock(f, run, 'spec_review', mode === 'retry' ? 2 : 1);
            assert.deepEqual(f.ids.map(member => reviewState(f, member)), before);
            assert.doesNotMatch(combinedOutput(run), /Auto-advanced|Retry produced artifact|out-of-credits, auth/);
            if (bundle || worktree || mode === 'retry') {
                const observed = readStatusFromPath(path.join(f.tasksRoot, completed, 'status.json.observed'), completed);
                assert.equal(observed.phases.spec_review?.iterations_current_loop, 3);
                assert.equal(observed.phases.spec_review?.verdict, 'changes_requested');
                if (bundle) assert.equal(observed.phases.spec_review?.status, 'done');
            }
            if (worktree) {
                assert.equal(readStatusFromPath(path.join(f.rootTasks, id, 'status.json'), id).phases.spec_review?.status, 'done');
                assert.equal(f.status().phases.spec_review?.status, 'blocked');
            }
            if (mode === 'single' || bundle || mode === 'delicate full-send') {
                const priorCalls = f.argv().length;
                const next = rerun(f, reason, { MAX_REVIEW_LOOPS: cap });
                if (mode === 'delicate full-send') {
                    assert.match(reason, /startup requires --force/);
                    assert.equal(next.status, 1, combinedOutput(next));
                    assert.match(combinedOutput(next), /requires --force/);
                    assert.equal(f.argv().length, priorCalls);
                } else {
                    assert.deepEqual(f.argv()[priorCalls]?.argv.slice(0, 3), ['exec', 'resume', 'test-thread'], combinedOutput(next));
                }
            }
        });
    });
}

void test('a non-limit spec_review crash adds the event message to its escalation', () => {
    withTempDir('spec-review-ordinary-failure-', dir => {
        const f = makeImplementGateFixture(dir);
        prepareSpecReview(f, 1);
        writeApprovedSpecReview(f.tasksRoot, f.ids[0]);
        const run = f.main([], results(firstFailure));
        assert.equal(run.status, 2, combinedOutput(run));
        assert.match(f.status().escalations?.[0].reason ?? '', /no verdict was recorded this round\. Codex reported: The initial stream disconnected/);
        assert.equal(f.status().escalations?.[0].usage_limit, undefined);
        assert.equal(f.argv().length, 1);
    });
});

void test('a limit on a retry parks the whole implement bundle when only the retried task finished', () => {
    withTempDir('implement-bundle-retry-', dir => {
        const f = makeImplementGateFixture(dir, ['change-gate', 'sibling']);
        for (const id of f.ids) writeValidHandoff(f, id);
        const handoff = path.join(f.tasksRoot, f.ids[0], 'handoff.md');
        const contents = fs.readFileSync(handoff, 'utf8');
        fs.writeFileSync(handoff, '');
        const run = f.main([], {
            ...results(success, limitResult),
            ...f.script(`${changeSource}
                if (process.argv.includes('resume')) fs.writeFileSync(${JSON.stringify(handoff)}, ${JSON.stringify(contents)});`),
            FAKE_AGENT_COMPLETE_SEQUENCE: 'skip,implement',
        });
        assertLimitBlock(f, run, 'implement', 2);
        assert.doesNotMatch(combinedOutput(run), /Retry succeeded|Auto-advanced/);
    });
});

void test('an interactive spec review restores bundle counters when its headless retry hits a limit', () => {
    withTempDir('spec-review-interactive-limit-', dir => {
        const f = makeImplementGateFixture(dir, ['change-gate', 'sibling']);
        prepareSpecReview(f, 2);
        const before = f.ids.map(id => reviewState(f, id));
        const record = recordReview(f, 'sibling', false);
        const run = f.main(['--interactive'], {
            ...f.script(`if (!process.argv.includes('exec')) { ${record} }`),
            ...results(success, limitResult),
            MAX_REVIEW_LOOPS: '3',
        });
        const reason = assertLimitBlock(f, run, 'spec_review', 2);
        assert.equal(f.argv()[0].argv[0], '-m');
        assert.doesNotMatch(f.argv()[0].argv.join('\n'), /\[Resumed session|revised since your last review/);
        assert.deepEqual(f.argv()[1].argv.slice(0, 3), ['exec', 'resume', 'previous-review-thread']);
        const observed = readStatusFromPath(path.join(f.tasksRoot, 'sibling', 'status.json.observed'), 'sibling');
        assert.equal(observed.phases.spec_review?.iterations_current_loop, 3);
        assert.deepEqual(f.ids.map(id => reviewState(f, id)), before);
        const next = rerun(f, reason, { MAX_REVIEW_LOOPS: '3' });
        assert.deepEqual(f.argv()[2]?.argv.slice(0, 3), ['exec', 'resume', 'test-thread'], combinedOutput(next));
    });
});

void test('a non-limit spec review retry reports its failure in the exit reason', () => {
    withTempDir('spec-review-retry-failure-', dir => {
        const f = makeImplementGateFixture(dir);
        prepareSpecReview(f, 1);
        const message = 'Authentication expired during the retry';
        const run = f.main([], results(success, { events: [failedTurn(message)], exit: 1 }));
        assert.equal(run.status, 2, combinedOutput(run));
        assert.equal(f.argv().length, 2);
        assert.deepEqual(f.status().escalations, []);
        const marker = run.stderr.split('\n').find(line => line.includes('orchestrator exit code=2'));
        assert.ok(marker, run.stderr);
        assert.ok(marker.includes(`[reason=Phase 'spec_review' did not reach 'done' for 'change-gate'. Stopping for human review. Codex reported: ${message}.]`), marker);
    });
});

const commitImplementEdit = `${changeSource}
    execFileSync('git', ['add', '--', ${JSON.stringify(seed)}]);
    execFileSync('git', ['commit', '-m', 'reroute source change']);`;

for (const retry of [false, true]) {
    void test(`a resumed reroute counts affected work committed before a ${retry ? 'retry' : 'first-call'} usage limit`, () => {
        withTempDir('reroute-committed-limit-', dir => {
            const f = makeImplementGateFixture(dir);
            f.reroute();
            writeValidHandoff(f);
            const handoff = path.join(f.tasksRoot, f.ids[0], 'handoff.md');
            const contents = fs.readFileSync(handoff, 'utf8');
            fs.writeFileSync(handoff, '');
            const first = f.main([], {
                ...f.script(`if (!process.argv.includes('resume')) { ${commitImplementEdit} }`),
                ...results(...(retry ? [success, limitResult] : [limitResult])),
            });
            let calls = retry ? 2 : 1;
            let reason = assertLimitBlock(f, first, 'implement', calls);
            const firstPark = f.status().escalations?.at(-1)?.implement_resume;
            assert.ok(firstPark, combinedOutput(first));
            if (!retry) {
                const interruptedAgain = rerun(f, reason, {
                    ...results(success, limitResult),
                    FAKE_CODEX_THREAD_ID: '',
                });
                assert.equal(interruptedAgain.status, 2, combinedOutput(interruptedAgain));
                const latest = f.status().escalations?.at(-1);
                assert.equal(latest?.usage_limit, true, combinedOutput(interruptedAgain));
                assert.deepEqual(latest.implement_resume, firstPark);
                reason = latest.reason;
                calls++;
            }

            const [, , id, ...args] = printedCommand(reason);
            const next = runMainInline(id, [...args, '--step'], {
                ...f.env,
                ...f.script(`fs.writeFileSync(${JSON.stringify(handoff)}, ${JSON.stringify(contents)});`),
                FAKE_AGENT_COMPLETE_PHASE: 'implement',
                FAKE_CODEX_THREAD_ID: '',
            }, f.localDir);
            assert.deepEqual(f.argv()[calls]?.argv.slice(0, 3), ['exec', 'resume', 'test-thread'], combinedOutput(next));
            assert.equal(next.status, 0, combinedOutput(next));
            assert.match(next.stdout, /Next phase: code_review/);
            assert.equal(f.status().phases.implement?.status, 'done');
            assert.equal(f.status().escalations?.length, retry ? 1 : 2);
        });
    });
}

for (const discontinuity of ['a later amendment', 'a different session'] as const) {
    void test(`${discontinuity} cannot count commits from a prior usage-limit stop`, () => {
        withTempDir('reroute-old-limit-', dir => {
            const f = makeImplementGateFixture(dir);
            f.reroute();
            const first = f.main([], { ...f.script(commitImplementEdit), ...results(limitResult) });
            const reason = assertLimitBlock(f, first, 'implement', 1);

            f.save(f.ids[0], state => {
                if (discontinuity === 'a later amendment') {
                    // The new amendment started, then its run was interrupted.
                    state.phases.implement!.reroute_count = 2;
                    state.phases.implement!.status = 'in_progress';
                } else {
                    state.sessions = { ...state.sessions, implementer: 'different-thread' };
                }
            });
            if (discontinuity === 'a later amendment') {
                fs.appendFileSync(path.join(f.tasksRoot, f.ids[0], 'spec.md'), '\n## Amendment Round 2\n\nA new change.\n');
            }
            const next = rerun(f, reason);
            assert.equal(next.status, 2, combinedOutput(next));
            assert.match(f.status().escalations?.at(-1)?.reason ?? '', /This reroute changed no Affected Files/);
            assert.equal(f.status().escalations?.at(-1)?.usage_limit, undefined);
        });
    });
}

function makeHistoryFixture(dir: string): Fixture {
    const f = makeImplementGateFixture(dir);
    // Keep phase bookkeeping out of fixture history so the test can move the
    // branch even on platforms where the scaffold commit runs.
    fs.appendFileSync(path.join(f.localDir, '.git', 'info', 'exclude'), '\n/tasks/\n');
    return f;
}

for (const move of ['rebase', 'merge', 'fast-forward', 'reset', 'reset of the interrupted commit'] as const) {
    void test(`a parked reroute does not credit changes from a branch ${move}`, () => {
        withTempDir('reroute-moved-limit-', dir => {
            const f = makeHistoryFixture(dir);
            f.reroute();
            writeValidHandoff(f);
            if (move === 'reset') {
                f.edit(seed, '\nOld task work\n');
                gitIn(f.localDir, 'add', '--', seed);
                gitIn(f.localDir, 'commit', '-m', 'previous task round');
            } else if (move !== 'fast-forward') {
                f.edit('prior-round.txt', 'unrelated old task work\n');
                gitIn(f.localDir, 'add', 'prior-round.txt');
                gitIn(f.localDir, 'commit', '-m', 'previous task round');
            }
            const first = f.main([], {
                ...results(limitResult),
                ...(move === 'reset of the interrupted commit' ? f.script(commitImplementEdit) : {}),
            });
            const reason = assertLimitBlock(f, first, 'implement', 1);
            if (move.startsWith('reset')) {
                gitIn(f.localDir, 'reset', '--hard', 'HEAD^');
            } else {
                const upstream = path.join(dir, 'upstream');
                gitIn(f.localDir, 'worktree', 'add', upstream, 'main');
                fs.appendFileSync(path.join(upstream, seed), '\nUpstream work\n');
                gitIn(upstream, 'add', '--', seed);
                gitIn(upstream, 'commit', '-m', 'upstream edit');
                if (move === 'rebase') gitIn(f.localDir, 'rebase', 'main');
                else gitIn(f.localDir, 'merge', move === 'merge' ? '--no-ff' : '--ff-only', 'main');
            }
            const [, , id, ...args] = printedCommand(reason);
            const next = runMainInline(id, [...args, '--step'], {
                ...f.env, FAKE_AGENT_COMPLETE_PHASE: 'implement',
            }, f.localDir);
            assert.equal(next.status, 2, combinedOutput(next));
            assert.match(f.status().escalations?.at(-1)?.reason ?? '', /This reroute changed no Affected Files/);
            assert.equal(f.status().escalations?.at(-1)?.usage_limit, undefined);
        });
    });
}

function assertFreshInteractivePrompt(prompt: string): void {
    assert.match(prompt, /Read docs\/patterns.md and docs\/codebase-map.md before starting/);
    assert.doesNotMatch(prompt, /\[Resumed session|Your session is being continued with spec amendments|since you last read it/);
    assert.match(prompt, /Work may be partial/);
    assert.ok(prompt.includes(PLAN_LIMIT));
}

void test('an interactive first-pass continuation gets startup context and the limit cause', () => {
    withTempDir('implement-interactive-limit-', dir => {
        const f = makeImplementGateFixture(dir);
        const first = f.main([], { ...f.script(changeSource), ...results(limitResult) });
        const reason = assertLimitBlock(f, first, 'implement', 1);
        assert.ok(f.status().escalations?.at(-1)?.implement_resume, reason);
        const [, , id, ...args] = printedCommand(reason);
        const next = runMainInline(id, [...args, '--interactive'], f.env, f.localDir);
        assert.equal(f.argv()[1]?.argv[0], '-m', combinedOutput(next));
        assertFreshInteractivePrompt(f.argv()[1].argv.join('\n'));
    });
});

void test('an interactive reroute continuation counts the interrupted Codex commits', () => {
    withTempDir('reroute-interactive-limit-', dir => {
        const f = makeHistoryFixture(dir);
        f.reroute();
        writeValidHandoff(f);
        const first = f.main([], { ...f.script(commitImplementEdit), ...results(limitResult) });
        const reason = assertLimitBlock(f, first, 'implement', 1);
        assert.ok(f.status().escalations?.at(-1)?.implement_resume, reason);
        const [, , id, ...args] = printedCommand(reason);
        const next = runMainInline(id, [...args, '--step', '--interactive'], {
            ...f.env, FAKE_AGENT_COMPLETE_PHASE: 'implement',
        }, f.localDir);
        assert.equal(f.argv()[1]?.argv[0], '-m', combinedOutput(next));
        assertFreshInteractivePrompt(f.argv()[1].argv.join('\n'));
        assert.match(next.stdout, /Opening interactive Codex session/);
        assert.doesNotMatch(next.stdout, /Calling Codex \(resuming|Resuming interactive Codex session/);
        assert.equal(next.status, 0, combinedOutput(next));
        assert.match(next.stdout, /Next phase: code_review/);
        assert.equal(f.status().escalations?.length, 1);
    });
});

for (const newReviewRound of [false, true]) {
    void test(`a clean revision after a usage limit ${newReviewRound ? 'rejects work from an earlier review round' : 'counts its committed fix and handoff'}`, () => {
        withTempDir('revision-committed-limit-', dir => {
            const f = makeHistoryFixture(dir);
            setImplementRevision(f);
            writeValidHandoff(f);
            const handoff = path.join(f.tasksRoot, f.ids[0], 'handoff.md');
            const first = f.main([], {
                ...f.script(`${commitImplementEdit}
                    execFileSync('git', ['add', '-f', '--', ${JSON.stringify(handoff)}]);
                    execFileSync('git', ['commit', '-m', 'revision handoff']);`),
                ...results(limitResult),
            });
            const reason = assertLimitBlock(f, first, 'implement', 1);
            if (newReviewRound) {
                f.save(f.ids[0], state => {
                    state.phases.code_review!.iterations_current_loop = 2;
                    state.phases.code_review!.iterations_total = (state.phases.code_review!.iterations_total ?? 0) + 1;
                    state.phases.implement!.status = 'in_progress';
                });
            }
            const [, , id, ...args] = printedCommand(reason);
            const next = runMainInline(id, [...args, '--step'], {
                ...f.env, FAKE_AGENT_COMPLETE_PHASE: 'implement',
            }, f.localDir);
            assert.deepEqual(f.argv()[1]?.argv.slice(0, 3), ['exec', 'resume', 'test-thread'], combinedOutput(next));
            if (newReviewRound) {
                assert.equal(next.status, 2, combinedOutput(next));
                assert.match(f.status().escalations?.at(-1)?.reason ?? '', /resumed-session hallucination signature/);
            } else {
                assert.equal(next.status, 0, combinedOutput(next));
                assert.match(next.stdout, /Next phase: code_review/);
                assert.equal(f.status().escalations?.length, 1);
            }
        });
    });
}


for (const pause of ['unrelated base merge', 'operator commit', 'operator commit and second limit'] as const) {
    void test(`a usage-limit reroute separates interrupted commits from an ${pause}`, () => {
        withTempDir('reroute-pause-limit-', dir => {
            const f = makeHistoryFixture(dir);
            f.reroute();
            writeValidHandoff(f);
            const merge = pause === 'unrelated base merge';
            const first = f.main([], { ...results(limitResult), ...(merge ? f.script(commitImplementEdit) : {}) });
            let reason = assertLimitBlock(f, first, 'implement', 1);
            if (merge) {
                const upstream = path.join(dir, 'upstream');
                gitIn(f.localDir, 'worktree', 'add', upstream, 'main');
                fs.writeFileSync(path.join(upstream, 'upstream.txt'), 'Unrelated upstream update\n');
                gitIn(upstream, 'add', '--', 'upstream.txt');
                gitIn(upstream, 'commit', '-m', 'unrelated upstream update');
                gitIn(f.localDir, 'merge', '--no-ff', 'main');
            } else {
                f.edit(seed, '\nOperator edit while Codex was stopped\n');
                gitIn(f.localDir, 'add', '--', seed);
                gitIn(f.localDir, 'commit', '-m', 'operator edit during pause');
                if (pause === 'operator commit and second limit') {
                    const second = rerun(f, reason, results(success, limitResult));
                    assert.equal(second.status, 2, combinedOutput(second));
                    const park = f.status().escalations?.at(-1);
                    assert.equal(park?.usage_limit, true, combinedOutput(second));
                    reason = park.reason;
                }
            }
            const [, , id, ...args] = printedCommand(reason);
            const next = runMainInline(id, [...args, '--step'], { ...f.env, FAKE_AGENT_COMPLETE_PHASE: 'implement' }, f.localDir);
            if (merge) {
                assert.equal(next.status, 0, combinedOutput(next));
                assert.match(next.stdout, /Next phase: code_review/);
                assert.equal(f.status().escalations?.length, 1);
            } else {
                assert.equal(next.status, 2, combinedOutput(next));
                const park = f.status().escalations?.at(-1);
                assert.match(park?.reason ?? '', /This reroute changed no Affected Files/);
                assert.equal(park?.usage_limit, undefined);
            }
        });
    });
}

for (const committedEdit of [false, true]) {
    void test(`continued revision with a visible canon link and ${committedEdit ? 'an interrupted commit proceeds' : 'no edits blocks'}`, () => {
        withTempDir('revision-visible-link-limit-', dir => {
            const f = makeImplementGateFixture(dir, undefined, true, { nodeModules: { workspaces: [] } });
            const id = f.ids[0];
            setImplementRevision(f);
            writeValidHandoff(f);
            f.edit(`tasks/${id}/notes.md`, 'Previous revision notes\n');
            f.edit(seed, '\nPreviously committed implementation\n');
            gitIn(f.activeCwd, 'add', 'tasks', seed);
            gitIn(f.activeCwd, 'commit', '-m', 'prior revision artifacts');
            const first = f.main([], {
                ...results(limitResult),
                ...(committedEdit ? f.script(commitImplementEdit) : {}),
            });
            const reason = assertLimitBlock(f, first, 'implement', 1);
            assert.equal(f.status().escalations?.[0]?.implement_resume?.commit_ranges.length, committedEdit ? 1 : 0);
            const [, , taskId, ...args] = printedCommand(reason);
            const next = runMainInline(taskId, [...args, '--step'], {
                ...f.env, FAKE_AGENT_COMPLETE_PHASE: 'implement',
            }, f.localDir);
            assert.deepEqual(f.argv()[1]?.argv.slice(0, 3), ['exec', 'resume', 'test-thread'], combinedOutput(next));
            if (committedEdit) {
                assert.equal(next.status, 0, combinedOutput(next));
                assert.match(next.stdout, /Next phase: code_review/);
                assert.equal(f.status().escalations?.length, 1);
            } else {
                assert.equal(next.status, 2, combinedOutput(next));
                assert.match(next.stderr, /produced no source-file changes/);
                assert.match(f.status().escalations?.at(-1)?.reason ?? '', /resumed-session hallucination signature/);
                assert.equal(f.status().phases.implement?.status, 'blocked');
                assert.equal(f.status().sessions?.implementer, undefined);
                assert.equal(f.status().sessions?.codex, undefined);
            }
        });
    });
}

for (const phase of ['spec', 'plan', 'qa'] as const) {
    void test(`an incomplete Codex ${phase} stops on a usage limit before evidence recovery`, () => {
        withTempDir('new-role-limit-', dir => {
            const id = 'new-role-limit';
            const fixture = prepareReviewEntryMainFixture(dir, id, true, false);
            const status = JSON.parse(fs.readFileSync(fixture.statusPath, 'utf8')) as StatusJson;
            status.status = phase;
            const phases = ['spec', 'spec_review', 'plan', 'implement', 'code_review', 'qa', 'human_review'] as const;
            for (const step of phases) {
                status.phases[step]!.status = phases.indexOf(step) < phases.indexOf(phase) ? 'done' : 'pending';
            }
            status.phases.spec_review!.verdict = 'approved';
            status.phases.code_review!.verdict = 'approved';
            fs.writeFileSync(fixture.statusPath, JSON.stringify(status));
            fs.mkdirSync(path.join(fixture.localDir, '.canon'), { recursive: true });
            fs.writeFileSync(path.join(fixture.localDir, '.canon/config.json'),
                JSON.stringify({ roles: { [phase === 'qa' ? 'qa' : 'author']: 'codex' } }));
            fs.writeFileSync(path.join(fixture.fakeBins, 'codex'), [
                `#!${process.execPath}`,
                'if (process.argv.includes("--version")) { console.log("codex-cli fixture"); process.exit(0); }',
                ...codexLimitEvents().map(event => `console.log(${JSON.stringify(JSON.stringify(event))});`),
                'process.exitCode = 1;',
            ].join('\n'), { mode: 0o755 });
            const run = runReviewLoopMain(fixture.localDir, fixture.tasksRoot, fixture.fakeBins, id, 3, [], {
                CANON_WORKTREES_ROOT: path.join(fixture.localDir, '.canon/worktrees'),
            });
            const output = combinedOutput(run);
            assert.equal(run.status, 2, output);
            assert.match(output, new RegExp(`CODEX USAGE LIMIT — ${phase} parked as blocked`));
            assert.ok(output.includes(PLAN_LIMIT), output);
            assert.doesNotMatch(output, /Attempting one-shot retry|Auto-advanced/);
            const parked = JSON.parse(fs.readFileSync(fixture.statusPath, 'utf8')) as StatusJson;
            assert.equal(parked.phases[phase]?.status, 'blocked');
            assert.equal(parked.escalations?.at(-1)?.usage_limit, true);
        });
    });
}

for (const phase of ['spec', 'plan', 'qa'] as const) {
    for (const backend of ['codex', 'agy'] as const) {
        void test(`failed ${backend} ${phase} cannot use a stale artifact`, () => {
            withTempDir('stale-artifact-after-failure-', dir => {
                const id = 'stale-artifact';
                const fixture = prepareReviewEntryMainFixture(dir, id, true, false);
                const status = JSON.parse(fs.readFileSync(fixture.statusPath, 'utf8')) as StatusJson;
                const phases = ['spec', 'spec_review', 'plan', 'implement', 'code_review', 'qa', 'human_review'] as const;
                for (const step of phases) {
                    status.phases[step]!.status = phases.indexOf(step) < phases.indexOf(phase) ? 'done' : 'pending';
                }
                status.status = phase;
                status.phases.spec_review!.verdict = phase === 'spec' ? 'changes_requested' : 'approved';
                status.phases.code_review!.verdict = 'approved';
                fs.writeFileSync(fixture.statusPath, JSON.stringify(status));
                const artifactPaths = { spec: 'spec.md', plan: 'plan.md', qa: 'done.md' };
                const artifact = path.join(fixture.tasksRoot, id, artifactPaths[phase]);
                if (phase !== 'spec') {
                    fs.writeFileSync(artifact, phase === 'plan' ? '# Plan\n\nEarlier plan.\n' : '# Done\n\n## Follow-ups\n\nNone.\n');
                }
                const priorArtifact = fs.readFileSync(artifact, 'utf8');
                fs.mkdirSync(path.join(fixture.localDir, '.canon'), { recursive: true });
                fs.writeFileSync(path.join(fixture.localDir, '.canon/config.json'),
                    JSON.stringify({ roles: { [phase === 'qa' ? 'qa' : 'author']: backend } }));
                const diagnostic = `fixture ${phase} backend failed`;
                fs.writeFileSync(path.join(fixture.fakeBins, backend), [
                    `#!${process.execPath}`,
                    'if (process.argv.includes("--version")) { console.log("fixture version"); process.exit(0); }',
                    backend === 'codex'
                        ? `console.log(${JSON.stringify(JSON.stringify({ type: 'error', message: diagnostic }))});`
                        : `console.error(${JSON.stringify(diagnostic)});`,
                    ...(phase === 'qa' && backend === 'codex' ? [
                        `console.log(${JSON.stringify(JSON.stringify({
                            type: 'item.completed', item: { type: 'agent_message', text: '# QA Summary\n\n## Follow-ups\n\nNone.\n' },
                        }))});`,
                    ] : []),
                    'process.exitCode = 7;',
                ].join('\n'), { mode: 0o755 });
                const run = runReviewLoopMain(fixture.localDir, fixture.tasksRoot, fixture.fakeBins, id, 3, [], {
                    CANON_WORKTREES_ROOT: path.join(fixture.localDir, '.canon/worktrees'),
                });
                const output = combinedOutput(run);
                assert.equal(run.status, 2, output);
                assert.match(output, new RegExp(`exited with status 7.*${phase}`));
                assert.ok(output.includes(diagnostic), output);
                assert.doesNotMatch(output, /Auto-advanced|Attempting one-shot retry|Salvaged/);
                const after = JSON.parse(fs.readFileSync(fixture.statusPath, 'utf8')) as StatusJson;
                assert.equal(after.phases[phase]?.status, 'blocked');
                assert.ok(after.escalations?.at(-1)?.reason.includes(diagnostic));
                assert.equal(fs.readFileSync(artifact, 'utf8'), priorArtifact);
                if (phase === 'qa' && backend === 'codex') {
                    // The failed command must not salvage an otherwise valid summary.
                    fs.writeFileSync(fixture.statusPath, JSON.stringify(status));
                    const template = fs.readFileSync(path.join(WORKTREE_ROOT, '.canon/templates/done.md'), 'utf8');
                    fs.writeFileSync(artifact, template);
                    const second = runReviewLoopMain(fixture.localDir, fixture.tasksRoot, fixture.fakeBins, id, 3, [], {
                        CANON_WORKTREES_ROOT: path.join(fixture.localDir, '.canon/worktrees'),
                    });
                    assert.equal(second.status, 2, combinedOutput(second));
                    assert.doesNotMatch(combinedOutput(second), /Salvaged|Auto-advanced/);
                    assert.equal(fs.readFileSync(artifact, 'utf8'), template);
                }
            });
        });
    }
}

void test('a failed Codex spec bookkeeping retry cannot advance from the file it left', () => {
    withTempDir('failed-spec-bookkeeping-', dir => {
        const id = 'spec-retry-failure';
        const fixture = prepareReviewEntryMainFixture(dir, id, true, false);
        const status = JSON.parse(fs.readFileSync(fixture.statusPath, 'utf8')) as StatusJson;
        status.status = 'spec';
        status.phases.spec!.status = 'in_progress';
        status.sessions = { author: 'spec-author' };
        status.session_backends = { author: 'codex' };
        status.provider = 'codex';
        fs.writeFileSync(fixture.statusPath, JSON.stringify(status));
        const artifact = path.join(fixture.tasksRoot, id, 'spec.md');
        const validSpec = fs.readFileSync(artifact, 'utf8');
        fs.writeFileSync(artifact, fs.readFileSync(path.join(WORKTREE_ROOT, '.canon/templates/spec.md')));
        fs.writeFileSync(path.join(fixture.fakeBins, 'codex'), [
            `#!${process.execPath}`,
            `require('node:fs').writeFileSync(${JSON.stringify(artifact)}, ${JSON.stringify(validSpec)});`,
            'console.log(JSON.stringify({type:"error",message:"bookkeeping transport failed"}));',
            'process.exitCode = 7;',
        ].join('\n'), { mode: 0o755 });
        const mainUrl = pathToFileURL(path.join(WORKTREE_ROOT, 'src/orchestrator/main.ts')).href;
        const result = runNodeInline(`
            import { checkAndRoute, withAgentSessionPark } from ${JSON.stringify(mainUrl)};
            await withAgentSessionPark('spec', ['${id}'], () => checkAndRoute('spec', ['${id}']));
        `, {
            ...process.env, CANON_TASKS_DIR_OVERRIDE: fixture.tasksRoot,
            PATH: fixture.fakeBins + path.delimiter + process.env.PATH,
        }, fixture.localDir);
        const output = combinedOutput(result);
        assert.equal(result.status, 2, output);
        assert.match(output, /Retrying codex session spec-aut/);
        assert.match(output, /exited with status 7 before completing spec.*bookkeeping transport failed/);
        assert.doesNotMatch(output, /Retry produced artifact/);
        assert.equal(fs.readFileSync(artifact, 'utf8'), validSpec);
        assert.equal(readStatusFromPath(fixture.statusPath).phases.spec?.status, 'blocked');
    });
});

void test('a crashed Codex spec revision clears the dead author session so the re-run starts fresh', () => {
    withTempDir('spec-revision-dead-session-', dir => {
        const id = 'spec-dead-author';
        const fixture = prepareReviewEntryMainFixture(dir, id, true, false);
        const status = JSON.parse(fs.readFileSync(fixture.statusPath, 'utf8')) as StatusJson;
        status.status = 'spec';
        status.provider = 'codex';
        status.phases.spec!.status = 'in_progress';
        status.phases.spec_review!.status = 'done';
        status.phases.spec_review!.verdict = 'changes_requested';
        status.sessions = { author: 'dead-author-thread', reviewer: 'keep-reviewer' };
        status.session_backends = { author: 'codex', reviewer: 'codex' };
        fs.writeFileSync(fixture.statusPath, JSON.stringify(status));
        const argvLog = path.join(dir, 'codex-argv.jsonl');
        const artifact = path.join(fixture.tasksRoot, id, 'spec.md');
        const specContent = fs.readFileSync(artifact, 'utf8');
        fs.writeFileSync(path.join(fixture.fakeBins, 'codex'), [
            `#!${process.execPath}`,
            'const fs = require("node:fs");',
            'const args = process.argv.slice(2);',
            'if (args.includes("--version")) { console.log("fixture version"); process.exit(0); }',
            `fs.appendFileSync(${JSON.stringify(argvLog)}, JSON.stringify(args) + "\\n");`,
            'if (args.includes("resume")) {',
            '  console.log(JSON.stringify({ type: "error", message: "thread not found" }));',
            '  process.exitCode = 1;',
            '} else {',
            `  fs.writeFileSync(${JSON.stringify(artifact)}, ${JSON.stringify(specContent)});`,
            '  console.log(JSON.stringify({ type: "thread.started", thread_id: "fresh-author-thread" }));',
            '  console.log(JSON.stringify({ type: "turn.completed" }));',
            '  const s = JSON.parse(fs.readFileSync(' + JSON.stringify(fixture.statusPath) + ', "utf8"));',
            '  s.phases.spec.status = "done";',
            '  s.phases.spec_review.status = "pending";',
            '  fs.writeFileSync(' + JSON.stringify(fixture.statusPath) + ', JSON.stringify(s));',
            '}',
        ].join('\n'), { mode: 0o755 });
        const env = { CANON_WORKTREES_ROOT: path.join(fixture.localDir, '.canon/worktrees') };
        const first = runReviewLoopMain(fixture.localDir, fixture.tasksRoot, fixture.fakeBins, id, 3, ['--step', '--expect', 'spec'], env);
        assert.equal(first.status, 2, combinedOutput(first));
        assert.match(combinedOutput(first), /thread not found/);
        const afterFirst = readStatusFromPath(fixture.statusPath);
        assert.equal(afterFirst.phases.spec?.status, 'blocked');
        assert.deepEqual(afterFirst.sessions, { reviewer: 'keep-reviewer' });
        assert.deepEqual(afterFirst.session_backends, { reviewer: 'codex' });

        const second = runReviewLoopMain(fixture.localDir, fixture.tasksRoot, fixture.fakeBins, id, 3, ['--step', '--expect', 'spec'], env);
        assert.equal(second.status, 0, combinedOutput(second));
        const calls = fs.readFileSync(argvLog, 'utf8').trim().split('\n').map(line => JSON.parse(line) as string[]);
        assert.equal(calls.length, 2);
        assert.ok(calls[0].includes('resume'));
        assert.ok(!calls[1].includes('resume'), `expected fresh author call, got ${calls[1].join(' ')}`);
        const afterSecond = readStatusFromPath(fixture.statusPath);
        assert.equal(afterSecond.phases.spec?.status, 'done');
        assert.equal(afterSecond.sessions?.author, 'fresh-author-thread');
    });
});

void test('a failed bundle bookkeeping retry parks when a sibling is still incomplete', () => {
    withTempDir('bundle-retry-sibling-incomplete-', dir => {
        const ids = ['bundle-a', 'bundle-b'];
        const fixture = prepareReviewEntryMainFixture(dir, ids[0], true, false);
        const statusA = JSON.parse(fs.readFileSync(fixture.statusPath, 'utf8')) as StatusJson;
        statusA.status = 'code_review';
        statusA.provider = 'codex';
        statusA.phases.code_review = { ...statusA.phases.code_review!, status: 'in_progress', verdict: '' };
        statusA.sessions = { reviewer: 'bundle-reviewer' };
        statusA.session_backends = { reviewer: 'codex' };
        const statusB = structuredClone(statusA);
        statusB.id = ids[1];
        fs.mkdirSync(path.join(fixture.tasksRoot, ids[1]), { recursive: true });
        fs.writeFileSync(path.join(fixture.tasksRoot, ids[0], 'status.json'), JSON.stringify(statusA));
        fs.writeFileSync(path.join(fixture.tasksRoot, ids[1], 'status.json'), JSON.stringify(statusB));
        const reviewBPath = path.join(fixture.tasksRoot, ids[1], 'review.md');
        fs.writeFileSync(path.join(fixture.tasksRoot, ids[0], 'review.md'), '# Review A\n\n(no verdict yet)\n');
        fs.writeFileSync(reviewBPath, '# Review B\n\n(no verdict yet)\n');
        fs.writeFileSync(path.join(fixture.fakeBins, 'codex'), [
            `#!${process.execPath}`,
            'const fs = require("node:fs");',
            `const p = ${JSON.stringify(fixture.statusPath)};`,
            'const s = JSON.parse(fs.readFileSync(p, "utf8"));',
            's.phases.code_review.status = "done";',
            's.phases.code_review.verdict = "approved";',
            'fs.writeFileSync(p, JSON.stringify(s));',
            `fs.writeFileSync(${JSON.stringify(reviewBPath)}, "# Review B\\n\\n## Final Verdict\\n\\n- [x] **Approved**\\n");`,
            'console.log(JSON.stringify({ type: "error", message: "retry crashed after updating task A" }));',
            'process.exitCode = 7;',
        ].join('\n'), { mode: 0o755 });
        const mainUrl = pathToFileURL(path.join(WORKTREE_ROOT, 'src/orchestrator/main.ts')).href;
        const result = runNodeInline(`
            import { checkAndRoute, withAgentSessionPark } from ${JSON.stringify(mainUrl)};
            await withAgentSessionPark('code_review', ${JSON.stringify(ids)}, () => checkAndRoute('code_review', ${JSON.stringify(ids)}));
        `, {
            ...process.env, CANON_TASKS_DIR_OVERRIDE: fixture.tasksRoot,
            PATH: fixture.fakeBins + path.delimiter + process.env.PATH,
        }, fixture.localDir);
        const output = combinedOutput(result);
        assert.equal(result.status, 2, output);
        assert.match(output, /retry crashed after updating task A/);
        for (const id of ids) {
            const after = readStatusFromPath(path.join(fixture.tasksRoot, id, 'status.json'));
            assert.equal(after.phases.code_review?.status, 'blocked');
            assert.equal(after.sessions?.reviewer, undefined);
        }
    });
});
