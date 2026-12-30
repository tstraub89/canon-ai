import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { deriveTopLevelStatus, readStatusFromPath } from '../src/orchestrator/state.js';
import {
    WORKTREE_ROOT, aliasedWorkspaceNodeModules, assertPorcelainShows, combinedOutput, gitIn,
    makeImplementGateFixture as fixture, implementGateBranch as branch, implementGateSeedFile as seedFile,
    readAgentInvocations, runMainInline, runNodeInline, withTempDir,
    writeAffectedFilesSpec, writeImplementEvidenceFixture,
} from './run-task-safety-helpers.js';

const sourceUrl = (file: string) => JSON.stringify(pathToFileURL(path.join(WORKTREE_ROOT, file)).href);
const gitOutput = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' });

void test('red-first: a first pass whose handoff lists only its own handoff.md is blocked before code review', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        const id = f.ids[0];
        writeImplementEvidenceFixture(f.tasksRoot, id, ['`tasks/' + id + '/handoff.md`']);
        writeAffectedFilesSpec(f.tasksRoot, id, ['`' + seedFile + '`']);
        fs.appendFileSync(path.join(f.tasksRoot, id, 'spec.md'), '\n## Validation Required\n\n- [x] lint\n');
        assert.equal(deriveTopLevelStatus(f.status()), 'implement');
        const handoff = path.join(f.tasksRoot, id, 'handoff.md');
        const contents = fs.readFileSync(handoff, 'utf8');
        fs.unlinkSync(handoff);
        const result = f.main([], {
            ...f.script(`fs.writeFileSync(${JSON.stringify(handoff)}, ${JSON.stringify(contents)});`),
            FAKE_AGENT_COMPLETE_PHASE: 'implement',
        });
        assert.doesNotMatch(result.stdout, /Current phase: code_review/);
        assert.equal(f.status().phases.implement?.status, 'blocked', combinedOutput(result));
        assert.equal(result.status, 2, combinedOutput(result));
        assert.deepEqual(readAgentInvocations(f.agentLog), ['codex']);
    });
});

void test('red-first: a first pass with no edits and an unfilled handoff blocks with one agent call', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        assert.equal(deriveTopLevelStatus(f.status()), 'implement');
        const result = f.main(['--step']);
        assert.deepEqual(readAgentInvocations(f.agentLog), ['codex'], combinedOutput(result));
        assert.equal(result.status, 2, combinedOutput(result));
        assert.equal(f.status().phases.implement?.status, 'blocked');
    });
});

type Fixture = ReturnType<typeof fixture>;
type RunResult = ReturnType<Fixture['phase']>;

function assertBlocked(f: Fixture, result: RunResult, why: RegExp): string {
    assert.equal(result.status, 2, combinedOutput(result));
    for (const id of f.ids) {
        const state = f.status(id);
        assert.equal(state.phases.implement?.status, 'blocked', id);
        assert.equal(state.phases.implement?.auto_block_count, 1, id);
        assert.equal(state.escalations?.length, 1, id);
        const escalation = state.escalations?.[0];
        assert.ok(escalation, id);
        assert.equal(escalation.phase, 'implement', id);
        assert.match(escalation.reason, why, id);
    }
    assert.equal(f.argv().length, 1, combinedOutput(result));
    return f.status().escalations?.[0]?.reason ?? '';
}

function assertPassed(f: Fixture, result: RunResult): void {
    assert.equal(result.status, 0, combinedOutput(result));
    for (const id of f.ids) {
        assert.equal(f.status(id).phases.implement?.status, 'in_progress');
        assert.deepEqual(f.status(id).escalations, []);
    }
    assert.equal(f.argv().length, 1);
}

function commitEarlierChange(f: Fixture): void {
    f.edit();
    gitIn(f.activeCwd, 'add', seedFile);
    gitIn(f.activeCwd, 'commit', '-m', 'earlier implementation');
}

void test('a block clears only the implementer session of every worktree member and preserves uncommitted files', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir, ['change-gate', 'sibling'], true);
        const otherSessions = {
            author: 'author-role', claude_spec: 'author-legacy', spec_reviewer: 'spec-role',
            codex_spec_review: 'spec-legacy', reviewer: 'review-role', claude_review: 'review-legacy',
        };
        const otherBackends = { author: 'claude', spec_reviewer: 'codex', reviewer: 'claude' } as const;
        f.save('change-gate', state => {
            state.sessions = { ...otherSessions, implementer: 'old-thread', codex: 'old-legacy' };
            state.session_backends = { ...otherBackends, implementer: 'codex' };
            state.phases.implement!.status = 'in_progress';
        });
        f.save('sibling', state => {
            delete state.sessions;
            state.session_backends = { implementer: 'codex' };
        });
        f.edit('other.txt', 'preserved\n');
        const result = f.main(['--step']);
        const reason = assertBlocked(f, result, /No Affected Files changed for: change-gate, sibling/);
        assert.ok(result.stderr.includes(`■ orchestrator exit code=2 [reason=${reason}]`), result.stderr);
        assert.deepEqual(f.status().sessions, otherSessions);
        assert.deepEqual(f.status().session_backends, otherBackends);
        assert.equal(f.status('sibling').session_backends?.implementer, undefined);
        assert.equal(f.status('sibling').escalations?.[0]?.reason, reason);
        assert.equal(fs.readFileSync(path.join(f.activeCwd, 'other.txt'), 'utf8'), 'preserved\n');
        for (const id of f.ids) {
            const rootState = readStatusFromPath(path.join(f.rootTasks, id, 'status.json'));
            assert.equal(rootState.phases.implement?.status, 'pending');
            assert.deepEqual(rootState.escalations, []);
        }
        assert.ok(f.argv()[0].argv.includes('resume'));
        const next = f.main(['--step']);
        assert.equal(next.status, 2, combinedOutput(next));
        assert.equal(f.argv().length, 2);
        assert.ok(!f.argv()[1].argv.includes('resume'));
    });
});

const appendSeed = `fs.appendFileSync(${JSON.stringify(seedFile)}, 'session edit');`;
const firstPassCases = [
    { title: 'modified', action: appendSeed, file: seedFile },
    { title: 'added', action: "fs.writeFileSync('added.txt', 'new file');", file: 'added.txt' },
    { title: 'deleted', action: `fs.unlinkSync('${seedFile}');`, file: seedFile },
    { title: 'staged deletion', action: `execFileSync('git', ['rm', '${seedFile}']);`, file: seedFile },
    { title: 'rename matches the old name', action: `execFileSync('git', ['mv', '${seedFile}', 'renamed file.txt']);`, file: seedFile },
    { title: 'rename matches the new name', action: `execFileSync('git', ['mv', '${seedFile}', 'renamed file.txt']);`, file: 'renamed file.txt' },
    { title: 'directory entry with a leading dot slash', action: "fs.mkdirSync('src/lib', { recursive: true }); fs.writeFileSync('src/lib/helper.ts', 'created');", file: './src/lib/' },
    { title: 'repository-root directory entry', action: appendSeed, file: './' },
] as const;
for (const { title, action, file } of firstPassCases) {
    for (const resumed of [false, true]) {
        void test(`${resumed ? 'resumed' : 'fresh'} first pass proceeds for an Affected File: ${title}`, () => {
            withTempDir('change-gate-', dir => {
                const f = fixture(dir);
                f.spec(f.ids[0], file);
                if (resumed) f.save(f.ids[0], state => { state.phases.implement!.status = 'in_progress'; });
                assertPassed(f, f.phase({ resumeId: resumed ? 'old-thread' : undefined, env: f.script(action) }));
                assert.equal(f.argv()[0].argv.includes('resume'), resumed);
            });
        });
    }
}

void test('first pass proceeds when an Affected File was already committed on the branch', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        commitEarlierChange(f);
        assertPassed(f, f.phase());
    });
});

void test('resumed first pass proceeds with an uncommitted Affected File left by an interruption', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        f.save(f.ids[0], state => { state.phases.implement!.status = 'in_progress'; });
        f.edit();
        assertPassed(f, f.phase({ resumeId: 'old-thread' }));
        assert.ok(f.argv()[0].argv.includes('resume'));
    });
});

void test('a resumed first pass proceeds with a committed rename matched on its old path', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        f.save(f.ids[0], state => { state.phases.implement!.status = 'in_progress'; });
        gitIn(f.activeCwd, 'mv', seedFile, 'renamed file.txt');
        gitIn(f.activeCwd, 'commit', '-m', 'interrupted session renamed the file');
        assertPassed(f, f.phase({ resumeId: 'old-thread' }));
        assert.ok(f.argv()[0].argv.includes('resume'));
    });
});

void test('a reroute with only earlier committed Affected Files blocks', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        commitEarlierChange(f);
        f.reroute();
        assertBlocked(f, f.phase(), /This reroute changed no Affected Files for any gated task: change-gate/);
    });
});

void test('a resumed reroute blocks when an earlier session committed the only change', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        f.reroute();
        f.save(f.ids[0], state => { state.phases.implement!.status = 'in_progress'; });
        commitEarlierChange(f);
        assertBlocked(f, f.phase({ resumeId: 'old-thread' }), /This reroute changed no Affected Files/);
        assert.ok(f.argv()[0].argv.includes('resume'));
    });
});

void test('a reroute can satisfy the change gate with an Affected File declared only in its amendment', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        f.reroute();
        fs.appendFileSync(path.join(f.tasksRoot, f.ids[0], 'spec.md'),
            '\n### Affected Files\n\n| File | Change |\n|---|---|\n| `amended.txt` | fixture |\n');
        assertPassed(f, f.phase({ env: f.script("fs.writeFileSync('amended.txt', 'amendment edit');") }));
    });
});

void test('a reroute proceeds with an uncommitted Affected File changed in the session', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        commitEarlierChange(f);
        f.reroute();
        assertPassed(f, f.phase({ env: f.script(appendSeed) }));
    });
});

void test('a resumed reroute proceeds with an uncommitted Affected File from an interrupted session', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        commitEarlierChange(f);
        f.reroute();
        f.save(f.ids[0], state => { state.phases.implement!.status = 'in_progress'; });
        f.edit();
        assertPassed(f, f.phase({ resumeId: 'old-thread' }));
        assert.ok(f.argv()[0].argv.includes('resume'));
    });
});

void test('a reroute proceeds when the session commits an Affected File that restores the base contents', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        commitEarlierChange(f);
        f.reroute();
        assertPassed(f, f.phase({ env: f.script(`
            execFileSync('git', ['checkout', 'main', '--', '${seedFile}']);
            execFileSync('git', ['commit', '-m', 'restore file']);
        `) }));
    });
});

void test('first-pass bundle blocks both members and names only the member whose Affected Files did not change', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir, ['change-gate', 'sibling']);
        f.spec('sibling', 'sibling.txt');
        f.edit();
        assertBlocked(f, f.phase(), /^No Affected Files changed for: sibling\./);
    });
});

for (const edited of [seedFile, 'sibling.txt', null] as const) {
    void test(`reroute bundle ${edited ? 'proceeds when only ' + edited + ' changed' : 'blocks when neither member changed'}`, () => {
        withTempDir('change-gate-', dir => {
            const f = fixture(dir, ['change-gate', 'sibling']);
            f.spec('sibling', 'sibling.txt');
            f.reroute();
            if (edited) {
                f.edit(edited);
                assertPassed(f, f.phase());
            } else {
                assertBlocked(f, f.phase(), /any gated task: change-gate, sibling/);
            }
        });
    });
}

void test('a change matching only a reroute-exempt member does not satisfy the gate', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir, ['change-gate', 'sibling']);
        f.spec('sibling', 'sibling.txt');
        f.reroute('sibling');
        f.edit('sibling.txt');
        assertBlocked(f, f.phase(), /any gated task: change-gate\. Other files that did change: "sibling\.txt"/);
    });
});

void test('a reroute-exempt member causes no block when the gated member changes', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir, ['change-gate', 'sibling']);
        f.spec('sibling', 'sibling.txt');
        f.reroute('sibling');
        f.edit();
        assertPassed(f, f.phase());
    });
});

void test('an all-artifact spec is not gated', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        f.spec(f.ids[0], 'tasks/change-gate/', 'tasks/change-gate/handoff.md');
        assertPassed(f, f.phase());
    });
});

for (const edited of [false, true]) {
    void test(`tasks/_templates entry ${edited ? 'satisfies the gate when changed' : 'requires a change'}`, () => {
        withTempDir('change-gate-', dir => {
            const f = fixture(dir);
            f.spec(f.ids[0], 'tasks/_templates/');
            if (edited) {
                f.edit('tasks/_templates/handoff.md');
                assertPassed(f, f.phase());
            } else {
                assertBlocked(f, f.phase(), /No Affected Files changed for: change-gate/);
            }
        });
    });
}

void test('a reroute with no gated members proceeds', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir, ['change-gate', 'sibling']);
        f.spec('change-gate', 'tasks/sibling/handoff.md');
        f.reroute('sibling');
        assertPassed(f, f.phase());
    });
});

void test('a telemetry edit neither satisfies the gate nor appears in its reason', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir, undefined, true);
        f.spec(f.ids[0], seedFile, 'docs/pipeline-invocations.md');
        f.edit('docs/pipeline-invocations.md');
        assert.doesNotMatch(assertBlocked(f, f.phase(), /No Affected Files changed/), /pipeline-invocations|Other files|Commit or discard/);
    });
});

void test('edits outside Affected Files block and are listed', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        f.edit('other.txt');
        assertBlocked(f, f.phase(), /No Affected Files changed.*Other files that did change: "other\.txt"/);
    });
});

for (const [provider, binary] of [['mixed', 'codex'], ['claude', 'claude'], ['gemini', 'agy']] as const) {
    void test(`${provider} block reason shows health, the Blockers pointer and a fresh re-run command`, () => {
        withTempDir('change-gate-', dir => {
            const f = fixture(dir);
            f.save(f.ids[0], state => { state.provider = provider; });
            const result = f.phase();
            const reason = assertBlocked(f, result, /Session exit code 0; commands=0; empty=0; reasoning=-\./);
            assert.match(reason, /Check Blockers in tasks\/change-gate\/handoff\.md/);
            assert.match(reason, /Re-run `canon run change-gate` for a fresh implementer session/);
            assert.equal(f.argv()[0].agent, binary);
        });
    });
}

void test('interactive implement still gates and omits health from its reason', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        const result = f.phase({ interactive: true });
        const reason = assertBlocked(f, result, /Session exit code 0\./);
        assert.doesNotMatch(reason, /commands=|empty=|reasoning=/);
        assert.ok(!f.argv()[0].argv.includes('--json'));
    });
});

void test('git failure skips the change gate with a warning', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        const result = f.phase({ env: f.script("execFileSync('git', ['branch', '-D', 'main']);") });
        assertPassed(f, result);
        assert.match(result.stderr, /Change gate skipped: could not compute what the implement session changed/);
    });
});

void test('empty commands and zero reasoning do not block a changed Affected File', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        const metrics = path.join(dir, 'metrics.md');
        const env = f.script(appendSeed + `
            console.log(JSON.stringify({type:'item.completed', item:{id:'c1', type:'command_execution', command:"/bin/zsh -lc ''"}}));
            console.log(JSON.stringify({type:'turn.completed', usage:{reasoning_output_tokens:0}}));
        `);
        assertPassed(f, f.phase({ env: { ...env, CANON_METRICS_FILE_OVERRIDE: metrics } }));
        assert.match(fs.readFileSync(metrics, 'utf8'), /commands=1; empty=1; reasoning=0/);
    });
});

void test('a resumed first pass without changes blocks and clears its session', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        f.save(f.ids[0], state => {
            state.phases.implement!.status = 'in_progress';
            state.sessions = { implementer: 'old-thread' };
            state.session_backends = { implementer: 'codex' };
        });
        assertBlocked(f, f.phase({ resumeId: 'old-thread' }), /No Affected Files changed/);
        assert.ok(f.argv()[0].argv.includes('resume'));
        assert.equal(f.status().sessions?.implementer, undefined);
        assert.equal(f.status().session_backends?.implementer, undefined);
    });
});

for (const [provider, name] of [['mixed', 'Codex'], ['gemini', 'Gemini']] as const) {
    void test(`${name} non-zero exit with no edits leads the block reason with the failed exit`, () => {
        withTempDir('change-gate-', dir => {
            const f = fixture(dir);
            f.save(f.ids[0], state => { state.provider = provider; });
            const message = 'Codex authentication expired';
            const env = provider === 'mixed'
                ? { FAKE_CODEX_RESULTS: JSON.stringify([{ events: [{ type: 'turn.failed', error: { message } }], exit: 3 }]) }
                : { FAKE_AGY_EXIT: '3' };
            const reason = assertBlocked(f, f.phase({ env }), new RegExp(`^${name} exited with status 3\\. The session failed\\.`));
            if (provider === 'mixed') assert.ok(reason.includes(`Codex reported: ${message}`), reason);
        });
    });
}

for (const malformed of ['missing', 'fused rows'] as const) {
    void test(`--force skips a ${malformed} manifest with a warning`, () => {
        withTempDir('change-gate-', dir => {
            const f = fixture(dir);
            const file = path.join(f.tasksRoot, f.ids[0], 'spec.md');
            if (malformed === 'missing') {
                fs.writeFileSync(file, '# Spec\n\n## Design\n\nNo table.\n');
            } else {
                f.spec(f.ids[0], seedFile, 'second.txt', 'third.txt');
                const text = fs.readFileSync(file, 'utf8');
                fs.writeFileSync(file, text.replace('fixture change |\n| `third.txt`', 'fixture change || `third.txt`'));
            }
            const result = f.phase({ force: true });
            assertPassed(f, result);
            assert.match(result.stderr, /Change gate skipped for change-gate:.*manifest problems.*--force/);
        });
    });
}

void test('red-first: an Affected Files table with duplicate column names is still gated', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        const spec = path.join(f.tasksRoot, 'change-gate/spec.md');
        const original = fs.readFileSync(spec, 'utf8');
        const duplicated = original.replace('| File | Change |', '| File | File |');
        assert.notEqual(duplicated, original);
        fs.writeFileSync(spec, duplicated);
        assertBlocked(f, f.phase(), /No Affected Files changed for: change-gate\./);
    });
});

void test('--force does not bypass the change gate for a valid manifest', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        const reason = assertBlocked(f, f.phase({ force: true }), /No Affected Files changed/);
        assert.match(reason, /Re-run `canon run change-gate`/);
    });
});

for (const force of [false, true]) {
    void test(`manifest pre-flight uses the checked-out task branch with worktree disabled (force=${force})`, () => {
        withTempDir('change-gate-', dir => {
            const f = fixture(dir);
            const id = f.ids[0];
            const spec = path.join(f.tasksRoot, id, 'spec.md');
            gitIn(f.localDir, 'add', 'tasks');
            gitIn(f.localDir, 'commit', '-m', 'add valid task scaffold');
            gitIn(f.localDir, 'checkout', 'main');
            gitIn(f.localDir, 'merge', '--ff-only', branch);
            gitIn(f.localDir, 'checkout', branch);
            fs.writeFileSync(spec, '# Spec\n\n## Design\n\nMissing manifest on the task branch.\n');
            gitIn(f.localDir, 'add', 'tasks');
            gitIn(f.localDir, 'commit', '-m', 'remove task branch manifest');
            gitIn(f.localDir, 'checkout', 'main');
            assert.match(fs.readFileSync(spec, 'utf8'), /### Affected Files/);

            const result = f.phase({ force });
            assert.doesNotMatch(fs.readFileSync(spec, 'utf8'), /### Affected Files/);
            assert.match(result.stderr, /Spec manifest pre-flight before implement:[\s\S]*No ### Affected Files table/);
            if (force) {
                assertPassed(f, result);
                assert.match(result.stderr, /Change gate skipped for change-gate:.*--force is set/);
            } else {
                assert.equal(result.status, 2, combinedOutput(result));
                assert.equal(f.status().phases.implement?.status, 'blocked');
                assert.match(f.status().escalations?.[0]?.reason ?? '', /No ### Affected Files table/);
                assert.deepEqual(f.argv(), []);
            }
        });
    });
}

function checkAcceptHint({ reroute, dirty, unreadable, forced, missingBase }: {
    reroute: boolean; dirty: boolean; unreadable: boolean; forced: boolean; missingBase?: 'change-gate' | 'sibling';
}): void {
    withTempDir('change-gate-', dir => {
        // Without a worktree, implement commits the scaffold to the task branch, so the
        // branch is not empty. (That commit is skipped when the temp path is an alias,
        // as on macOS.) A worktree branch starts with the scaffold already on main.
        const f = fixture(dir, missingBase === 'sibling' ? ['change-gate', 'sibling'] : undefined, !reroute);
        if (reroute) {
            commitEarlierChange(f);
            f.reroute();
        }
        if (missingBase) f.save(missingBase, state => { delete state.base_branch; });
        if (dirty) f.edit('unrelated.txt');
        for (const id of f.ids) assert.equal(deriveTopLevelStatus(f.status(id)), 'implement');
        const result = f.main(['--step'], unreadable
            ? f.script("execFileSync('git', ['branch', '-D', 'main']);")
            : {});
        const reason = assertBlocked(f, result, /No Affected Files changed|changed no Affected Files/);
        assert.match(reason, /fill in handoff\.md before accepting/);
        assert.equal(/Commit or discard the uncommitted files first: "unrelated.txt"/.test(reason), dirty);
        if (dirty) {
            assert.match(reason, forced
                ? /Drop --force if, after cleanup, every task records the same base_branch and the committed diff against it is readable and non-empty/
                : /Use --force only if a task is missing base_branch or the committed diff .* is still empty or unreadable/);
            fs.unlinkSync(path.join(f.activeCwd, 'unrelated.txt'));
        }
        const tokens = reason.match(/\x60(canon task accept [^\x60]+)\x60/)?.[1].split(' ');
        assert.ok(tokens, reason);
        for (const id of f.ids) {
            const spec = path.join(f.tasksRoot, id, 'spec.md');
            const savedSpec = fs.readFileSync(spec, 'utf8');
            writeImplementEvidenceFixture(f.tasksRoot, id, reroute ? ['`' + seedFile + '`'] : ['`tasks/' + id + '/handoff.md`']);
            fs.writeFileSync(spec, savedSpec);
        }
        const accepted = runNodeInline(`
            import { taskCmd } from ${sourceUrl('src/task/index.ts')};
            taskCmd(${JSON.stringify(tokens.slice(2))});
        `, f.env, f.localDir);
        assert.equal(accepted.status, 0, combinedOutput(accepted));
        assert.deepEqual(tokens, ['canon', 'task', 'accept', ...f.ids, 'implement', ...(forced ? ['--force'] : [])]);
        if (missingBase) assert.ok(reason.includes(`missing base_branch for ${missingBase}.`), reason);
        for (const id of f.ids) {
            assert.equal(f.status(id).phases.implement?.status, 'done');
            assert.equal(deriveTopLevelStatus(f.status(id)), 'code_review');
        }
        assert.match(f.main(['--step']).stdout, /Current phase: code_review/);
    });
}

void test('change-gate accept hint: empty branch with a clean tree accepts with --force', () =>
    checkAcceptHint({ reroute: false, dirty: false, unreadable: false, forced: true }));

void test('change-gate accept hint: reroute branch with commits and a clean tree accepts without --force', () =>
    checkAcceptHint({ reroute: true, dirty: false, unreadable: false, forced: false }));

void test('change-gate accept hint: reroute branch with commits and dirty files outside Affected Files accepts after discarding them', () =>
    checkAcceptHint({ reroute: true, dirty: true, unreadable: false, forced: false }));

void test('change-gate accept hint: reroute with an unresolvable base and dirty files accepts with --force after discarding them', () =>
    checkAcceptHint({ reroute: true, dirty: true, unreadable: true, forced: true }));

void test('change-gate accept hint: clean reroute with commits and no stored base_branch accepts with --force', () =>
    checkAcceptHint({ reroute: true, dirty: false, unreadable: false, forced: true, missingBase: 'change-gate' }));

void test('change-gate accept hint: clean reroute with commits and a secondary missing base_branch accepts with --force', () =>
    checkAcceptHint({ reroute: true, dirty: false, unreadable: false, forced: true, missingBase: 'sibling' }));

for (const mode of ['forced bundle with one malformed manifest', 'delicate full-send', 'plain task'] as const) {
    void test(`printed change-gate re-run starts a fresh session: ${mode}`, () => {
        withTempDir('change-gate-', dir => {
            const bundle = mode === 'forced bundle with one malformed manifest';
            const f = fixture(dir, bundle ? ['change-gate', 'sibling'] : undefined);
            if (bundle) fs.writeFileSync(path.join(f.tasksRoot, 'sibling/spec.md'), '# Spec\n\n## Design\n\nMissing manifest.\n');
            if (mode === 'delicate full-send') {
                f.save(f.ids[0], state => { state.delicate = true; state.full_send = true; });
            }
            f.save(f.ids[0], state => {
                state.phases.implement!.status = 'in_progress';
                state.sessions = { implementer: 'old-thread' };
                state.session_backends = { implementer: 'codex' };
            });
            assert.equal(deriveTopLevelStatus(f.status()), 'implement');
            const force = mode !== 'plain task';
            const reason = assertBlocked(f, f.main(force ? ['--force'] : []), /^No Affected Files changed for: change-gate\./);
            if (bundle) assert.match(reason, /Fix the spec's Affected Files to remove that requirement/);
            if (mode === 'delicate full-send') assert.match(reason, /Turn full-send off to remove that requirement/);
            const tokens = reason.match(/\x60(canon run [^\x60]+)\x60/)?.[1].split(' ');
            assert.deepEqual(tokens, ['canon', 'run', ...f.ids, ...(force ? ['--force'] : [])]);
            const retry = runMainInline(tokens[2], tokens.slice(3), f.env, f.localDir);
            assert.match(retry.stdout, /Phase: implement/);
            assert.equal(retry.status, 2, combinedOutput(retry));
            assert.equal(f.argv().length, 2);
            assert.ok(f.argv()[0].argv.includes('resume'));
            assert.ok(!f.argv()[1].argv.includes('resume'));
        });
    });
}

for (const startsMalformed of [true, false]) {
    void test(`printed re-run reflects a manifest the session ${startsMalformed ? 'repaired' : 'broke'}`, () => {
        withTempDir('change-gate-', dir => {
            const f = fixture(dir, ['change-gate', 'sibling']);
            const manifest = path.join(f.tasksRoot, 'sibling/spec.md');
            const valid = fs.readFileSync(manifest, 'utf8');
            const malformed = '# Spec\n\n## Design\n\nMissing manifest.\n';
            if (startsMalformed) fs.writeFileSync(manifest, malformed);
            const env = f.script(`fs.writeFileSync(${JSON.stringify(manifest)}, ${JSON.stringify(startsMalformed ? valid : malformed)});`);
            const reason = assertBlocked(f, f.main(startsMalformed ? ['--force'] : [], env), /No Affected Files changed/);
            const tokens = reason.match(/\x60(canon run [^\x60]+)\x60/)?.[1].split(' ');
            assert.deepEqual(tokens, ['canon', 'run', ...f.ids, ...(startsMalformed ? [] : ['--force'])]);
            const retry = runMainInline(tokens[2], tokens.slice(3), f.env, f.localDir);
            assert.match(retry.stdout, /Phase: implement/);
            assert.equal(retry.status, 2, combinedOutput(retry));
            assert.equal(f.argv().length, 2);
        });
    });
}

const malformedManifest = '# Spec\n\n## Design\n\nMissing Affected Files.\n';

function blockMalformedScaffold(dir: string) {
    const f = fixture(dir, undefined, 'bootstrap');
    const spec = path.join(f.tasksRoot, f.ids[0], 'spec.md');
    const originalSpec = fs.readFileSync(spec, 'utf8');
    const baseTip = gitOutput(f.localDir, 'rev-parse', 'main');
    fs.writeFileSync(spec, malformedManifest);
    assert.equal(gitOutput(f.localDir, 'status', '--porcelain=v1', '--', 'tasks/change-gate/spec.md'), ' M tasks/change-gate/spec.md\n');
    const blocked = f.phase();
    assert.equal(blocked.status, 2, combinedOutput(blocked));
    assert.match(blocked.stderr, /No ### Affected Files table/);
    assert.deepEqual(f.argv(), []);
    return { f, spec, originalSpec, baseTip };
}

void test('red-first: a first worktree pass with a malformed manifest blocks before any git side effect', () => {
    withTempDir('change-gate-', dir => {
        const { f, spec, baseTip } = blockMalformedScaffold(dir);
        assert.equal(gitOutput(f.localDir, 'rev-parse', 'main'), baseTip, 'base tip moved when the malformed scaffold was committed');
        assert.equal(f.status().phases.implement?.status, 'blocked');
        assert.equal(fs.readFileSync(spec, 'utf8'), malformedManifest);
        assert.equal(gitOutput(f.localDir, 'status', '--porcelain=v1', '--', 'tasks/change-gate/spec.md'), ' M tasks/change-gate/spec.md\n');
        assert.equal(gitOutput(f.localDir, 'branch', '--list', branch), '');
        assert.ok(!fs.existsSync(f.activeCwd));
        assert.doesNotMatch(gitOutput(f.localDir, 'worktree', 'list', '--porcelain'), /branch refs\/heads\/task\/change-gate/);
    });
});

void test('red-first: fixing the spec after an entry block lets a plain re-run start the implementer', () => {
    withTempDir('change-gate-', dir => {
        const { f, spec, originalSpec } = blockMalformedScaffold(dir);
        fs.writeFileSync(spec, originalSpec);
        const rerun = f.main([], { ...f.script(appendSeed), FAKE_CODEX_THREAD_ID: '' });
        assert.deepEqual(f.argv().map(call => call.agent), ['codex'], combinedOutput(rerun));
        assert.match(rerun.stdout, /Phase: implement/);
    });
});

function saveStartingBranch(f: Fixture): void {
    gitIn(f.localDir, 'add', 'tasks');
    gitIn(f.localDir, 'commit', '-m', 'starting task scaffold');
    gitIn(f.localDir, 'branch', '-f', 'main', 'HEAD');
}

function setupRerouteBranchSplit(
    dir: string, { bundle = false, startSession, taskSession }: { bundle?: boolean; startSession?: string; taskSession?: string } = {},
): Fixture {
    const f = fixture(dir, bundle ? ['change-gate', 'sibling'] : undefined);
    if (bundle) {
        f.spec('sibling', 'sibling.txt');
        f.reroute();
    }
    if (startSession) f.save(f.ids[0], state => {
        state.sessions = { implementer: startSession };
        state.session_backends = { implementer: 'codex' };
        state.phases.implement!.status = 'in_progress';
    });
    saveStartingBranch(f);
    if (bundle) {
        f.save('sibling', state => Object.assign(state.phases.implement!, {
            reroute_exempt: true, reroute_exempt_prior_verdict: 'approved',
        }));
        const spec = path.join(f.tasksRoot, 'sibling', 'spec.md');
        fs.writeFileSync(spec, fs.readFileSync(spec, 'utf8').split('\n## Amendment')[0]);
    } else {
        f.reroute();
        f.save(f.ids[0], state => {
            state.phases.implement!.reroute_count = 2;
            state.sessions = taskSession ? { implementer: taskSession } : {};
            state.session_backends = taskSession ? { implementer: 'codex' } : {};
        });
        fs.appendFileSync(path.join(f.tasksRoot, f.ids[0], 'spec.md'), '\n## Amendment Round 2\n\nSecond fixture amendment.\n');
        commitEarlierChange(f);
    }
    gitIn(f.localDir, 'add', 'tasks');
    gitIn(f.localDir, 'commit', '-m', 'task branch reroute status');
    gitIn(f.localDir, 'checkout', 'main');
    return f;
}

void test('red-first: a worktree-disabled reroute uses the task branch status and round in its prompt', () => {
    withTempDir('change-gate-', dir => {
        const f = setupRerouteBranchSplit(dir);
        assert.equal(f.status().phases.implement?.rerouted, undefined);
        const result = f.phase();
        assert.match(f.argv()[0].argv.join('\n'), /THIS IS REROUTE ROUND 2 FOR THIS TASK[\s\S]*Locate `## Amendment Round 2`/);
        assertBlocked(f, result, /This reroute changed no Affected Files for any gated task: change-gate/);
    });
});

void test('red-first: a worktree-disabled bundle reroute takes its exemption from the task branch', () => {
    withTempDir('change-gate-', dir => {
        const f = setupRerouteBranchSplit(dir, { bundle: true });
        const result = f.phase({ env: f.script("fs.writeFileSync('sibling.txt', 'only the exempt path');") });
        const prompt = f.argv()[0].argv.join('\n');
        assert.match(prompt, /- `sibling`:[^\n]*EXEMPT from this reroute's amendment/);
        assert.doesNotMatch(prompt, /Locate `## Amendment` in tasks\/sibling\/spec\.md/);
        assertBlocked(f, result, /gated task: change-gate\. Other files that did change: "sibling\.txt"/);
    });
});

for (const taskSession of [undefined, 'task-session']) {
    void test(`a branch-switch reroute selects ${taskSession ? 'the task branch session' : 'a fresh session'}`, () => {
        withTempDir('change-gate-', dir => {
            const f = setupRerouteBranchSplit(dir, { startSession: 'start-session', taskSession });
            assertPassed(f, f.phase({ resumeId: 'start-session', env: f.script(appendSeed) }));
            const argv = f.argv()[0].argv;
            assert.ok(!argv.includes('start-session'), argv.join('\n'));
            if (taskSession) assert.deepEqual(argv.slice(0, 3), ['exec', 'resume', taskSession]);
            else assert.ok(!argv.includes('resume'), argv.join('\n'));
            assert.match(argv.join('\n'), /THIS IS REROUTE ROUND 2 FOR THIS TASK[\s\S]*Locate `## Amendment Round 2`/);
        });
    });
}

for (const sameManifest of [true, false]) {
    void test(`--force: malformed starting manifest with ${sameManifest ? 'the same malformed' : 'a valid'} task-branch manifest`, () => {
        withTempDir('change-gate-', dir => {
            const f = fixture(dir);
            const spec = path.join(f.tasksRoot, f.ids[0], 'spec.md');
            if (sameManifest) fs.writeFileSync(spec, malformedManifest);
            saveStartingBranch(f);
            gitIn(f.localDir, 'checkout', 'main');
            if (!sameManifest) {
                fs.writeFileSync(spec, malformedManifest);
                gitIn(f.localDir, 'add', 'tasks');
                gitIn(f.localDir, 'commit', '-m', 'malformed starting manifest');
            }
            const result = f.phase({ force: true });
            assert.equal(result.stderr.match(/--force bypass: Spec manifest pre-flight before implement/g)?.length, 1, combinedOutput(result));
            if (sameManifest) {
                assertPassed(f, result);
                assert.equal(result.stderr.match(/Change gate skipped for change-gate:/g)?.length, 1, combinedOutput(result));
            } else {
                assertBlocked(f, result, /No Affected Files changed for: change-gate/);
                assert.doesNotMatch(result.stderr, /Change gate skipped for change-gate:/);
            }
        });
    });
}

void test('red-first: the printed unforced accept succeeds in a linked worktree with tracked task edits', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir, undefined, true);
        const id = f.ids[0];
        writeImplementEvidenceFixture(f.tasksRoot, id, ['`' + seedFile + '`']);
        f.spec(id, seedFile);
        fs.appendFileSync(path.join(f.tasksRoot, id, 'spec.md'), '\n## Validation Required\n\n- [x] lint\n');
        f.reroute();
        commitEarlierChange(f);
        gitIn(f.activeCwd, 'add', 'tasks');
        gitIn(f.activeCwd, 'commit', '-m', 'tracked reroute artifacts');

        const result = f.main(['--step']);
        const reason = assertBlocked(f, result, /This reroute changed no Affected Files/);
        const tokens = reason.match(/\x60(canon task accept [^\x60]+)\x60/)?.[1].split(' ');
        assert.deepEqual(tokens, ['canon', 'task', 'accept', id, 'implement']);
        const dirty = gitOutput(f.activeCwd, 'status', '--porcelain=v1', '-uall');
        assert.match(dirty, /^ M tasks\/change-gate\/status\.json\n$/);
        const accepted = runNodeInline(`
            import { taskCmd } from ${sourceUrl('src/task/index.ts')};
            taskCmd(${JSON.stringify(tokens.slice(2))});
        `, f.env, f.activeCwd);
        assert.equal(accepted.status, 0, combinedOutput(accepted));
        assert.equal(f.status().phases.implement?.status, 'done');
        assert.match(f.main(['--step']).stdout, /Current phase: code_review/);
    });
});

void test('the no-change revision escalation includes the ordinary Codex failure message', () => {
    withTempDir('change-gate-', dir => {
        const f = fixture(dir);
        f.save(f.ids[0], state => { state.phases.code_review!.iterations_current_loop = 1; });
        const events = [{ type: 'turn.failed', error: { message: 'Codex stream disconnected' } }];
        const run = f.main([], { FAKE_CODEX_RESULTS: JSON.stringify([{ events, exit: 1 }]) });
        const reason = assertBlocked(f, run, /resumed-session hallucination signature/);
        assert.match(reason, /Codex reported: Codex stream disconnected/);
        assert.equal(f.status().escalations?.[0].usage_limit, undefined);
    });
});

for (const { affected, workspaces, reroute } of [
    { affected: 'packages/x/', workspaces: ['packages/x'], reroute: false },
    { affected: './', workspaces: [], reroute: false },
    { affected: 'packages/x/', workspaces: ['packages/x'], reroute: true },
]) {
    void test(`visible canon link alone cannot satisfy ${affected} on ${reroute ? 'reroute' : 'first pass'}`, () => {
        withTempDir('change-gate-link-', dir => {
            const f = fixture(dir, undefined, true, { nodeModules: { workspaces } });
            f.spec(f.ids[0], affected);
            if (reroute) {
                commitEarlierChange(f);
                f.reroute();
            }
            assertBlocked(f, f.phase(), reroute ? /This reroute changed no Affected Files/ : /No Affected Files changed/);
        });
    });
}

void test('a workspace alias with no main install cannot hide the verified link from the implement gate', () => {
    withTempDir('change-gate-workspace-alias-', dir => {
        const f = fixture(dir, undefined, true, { nodeModules: aliasedWorkspaceNodeModules });
        f.spec(f.ids[0], 'packages/b/');
        assertBlocked(f, f.phase(), /No Affected Files changed/);
    });
});

for (const extraDirty of [false, true]) {
    void test(`visible canon link is absent from the accept hint with ${extraDirty ? 'a dirty source edit' : 'an empty branch diff'}`, () => {
        withTempDir('change-gate-link-', dir => {
            const f = fixture(dir, undefined, true, { nodeModules: { workspaces: [] } });
            if (extraDirty) f.edit('unrelated.txt');
            const reason = assertBlocked(f, f.phase(), /No Affected Files changed/);
            if (extraDirty) {
                assert.match(reason, /Other files that did change: "unrelated\.txt"/);
                assert.match(reason, /Commit or discard the uncommitted files first: "unrelated\.txt"/);
            } else {
                assert.doesNotMatch(reason, /Other files that did change|Commit or discard/);
                assert.match(reason, /\x60canon task accept change-gate implement --force\x60/);
            }
            assert.doesNotMatch(reason, /node_modules/);
        });
    });
}

for (const { title, visible, action, blocks } of [
    { title: 'only the visible canon link', visible: true, action: '', blocks: true },
    { title: 'a source edit beside the visible canon link', visible: true, action: appendSeed, blocks: false },
    { title: 'a regular file under another task', visible: false, action: 'other-task', blocks: true },
    { title: 'a regular file under another task beside the visible canon link', visible: true, action: 'other-task', blocks: true },
]) {
    void test(`revision with ${title} ${blocks ? 'blocks' : 'proceeds'}`, () => {
        withTempDir('revision-link-', dir => {
            const f = fixture(dir, undefined, true, visible ? { nodeModules: { workspaces: [] } } : {});
            const id = f.ids[0];
            f.save(id, state => { state.phases.code_review!.iterations_current_loop = 1; });
            writeImplementEvidenceFixture(f.tasksRoot, id, ['`' + seedFile + '`']);
            f.spec(id, seedFile);
            f.edit(`tasks/${id}/notes.md`, 'Previous revision notes\n');
            gitIn(f.activeCwd, 'add', 'tasks');
            gitIn(f.activeCwd, 'commit', '-m', 'prior revision artifacts');

            const script = action === 'other-task'
                ? "fs.mkdirSync('tasks/other'); fs.writeFileSync('tasks/other/node_modules', 'regular file');"
                : action;
            const result = f.phase({ resumeId: 'revision-thread', env: f.script(script) });
            if (blocks) {
                assertBlocked(f, result, /resumed-session hallucination signature/);
                assert.match(result.stderr, /produced no source-file changes/);
                assert.equal(f.status().sessions?.implementer, undefined);
                assert.equal(f.status().sessions?.codex, undefined);
            } else {
                assertPassed(f, result);
                assert.doesNotMatch(result.stderr, /produced no source-file changes/);
            }
        });
    });
}

for (const linkPath of ['node_modules', 'packages/x/node_modules']) {
    for (const variant of ['wrong-target symlink', 'regular file', 'staged symlink']) {
        void test(`${variant} at ${linkPath} satisfies the implement change gate`, () => {
            withTempDir('change-gate-altered-link-', dir => {
                const f = fixture(dir, undefined, true, { nodeModules: { workspaces: ['packages/x'] } });
                f.spec(f.ids[0], linkPath);
                const link = JSON.stringify(linkPath);
                const target = path.join(dir, 'other-dependencies');
                fs.mkdirSync(target);
                const edit = variant === 'staged symlink'
                    ? `execFileSync('git', ['add', '-f', '--', ${link}]);`
                    : `fs.unlinkSync(${link}); ` + (variant === 'regular file'
                        ? `fs.writeFileSync(${link}, 'real change');`
                        : `fs.symlinkSync(${JSON.stringify(target)}, ${link}, 'dir');`);
                assertPassed(f, f.phase({ env: f.script(edit) }));
                assertPorcelainShows(f.activeCwd, `${variant === 'staged symlink' ? 'A ' : '??'} ${linkPath}`);
            });
        });
    }
}
