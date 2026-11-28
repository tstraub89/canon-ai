import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { applyTelemetryFold, planTelemetryFold } from '../src/orchestrator/telemetry-fold.js';
import { METRICS_SKELETON } from '../src/orchestrator/metrics.js';
import {
    MD_LOADER, TSX_LOADER, WORKTREE_ROOT, advanceBranchOnOrigin, assertNoPrMergeInvoked, branchExists, gitIn, gitRawIn,
    prepareShipFixture, prepareWorktreeShipFixture, readRel, runCanon, telemetryFragments, withTempDir, writeExecutable, writeRel,
} from './run-task-ship-helpers.js';

const id = 'ship-edits';
const folder = `tasks/${id}`;
const handoff = `${folder}/handoff.md`;
const done = `${folder}/done.md`;
const status = `${folder}/status.json`;
const archive = `tasks/_archive/${id}`;
const otherTask = 'tasks/other/notes.md';
const extra = `${folder}/extra.md`;
type Fixture = ReturnType<typeof prepareWorktreeShipFixture>;

function ship(f: Fixture, env: Record<string, string> = {}, ids = [id]) {
    return runCanon(f.localDir, [...ids, '--ship'], f.fakeTools, { ...f.env, ...env });
}

function resolveCheck(f: Fixture): void {
    writeRel(f.worktreeDir, handoff, readRel(f.worktreeDir, handoff).replace('human_pending', 'Pass'));
}

function editHandoff(f: Fixture): void {
    fs.appendFileSync(path.join(f.worktreeDir, handoff), '\nWorktree-only edit.\n');
}

function checkoutState(cwd: string): string[] {
    return [gitIn(cwd, 'branch', '--show-current'), gitRawIn(cwd, 'status', '--porcelain=v1', '-uall')];
}

function assertRefusal(f: Fixture, before: string[], result: ReturnType<typeof ship>, reason: RegExp): void {
    assert.match(result.stderr, reason, `exit ${result.status}\n${result.stdout}\n${result.stderr}`);
    assert.notEqual(result.status, 0);
    assertNoPrMergeInvoked(f.log);
    assert.deepEqual(checkoutState(f.localDir), before);
    assert.ok(fs.existsSync(f.worktreeDir));
    assert.ok(branchExists(f.localDir, f.branch));
    assert.ok(!fs.existsSync(path.join(f.localDir, archive)));
}

for (const merged of [false, true]) {
    void test(`red-first AC-${merged ? 2 : 1}: archives a resolved worktree check`, () => {
        withTempDir('ship-edits-', dir => {
            const f = prepareWorktreeShipFixture(dir, [id], { merged, pending: true });
            resolveCheck(f);
            const result = ship(f);
            assert.equal(result.status, 0, result.stderr);
            assert.match(readRel(f.localDir, `${archive}/handoff.md`), /manual check \| Pass/);
            if (merged) assertNoPrMergeInvoked(f.log);
            else {
                const requests = readRel(dir, 'gh.log').split('\n').filter(line => /pulls\/42\/merge\b/.test(line));
                assert.deepEqual(requests, ['api -X PUT repos/{owner}/{repo}/pulls/42/merge -f merge_method=squash']);
            }
        });
    });
}

for (const rel of ['README.md', 'untracked.txt', otherTask]) {
    void test(`red-first AC-6: refuses uncommitted code at ${rel}`, () => {
        withTempDir('ship-code-', dir => {
            const f = prepareWorktreeShipFixture(dir, [id], { initialFiles: { [otherTask]: 'other original\n' } });
            const before = checkoutState(f.localDir);
            writeRel(f.worktreeDir, rel, 'uncommitted code\n');
            const result = ship(f);
            assertRefusal(f, before, result, /not part of the PR[\s\S]*Commit and push[\s\S]*or revert/);
            assert.ok(result.stderr.includes(rel));
            assert.equal(readRel(f.worktreeDir, rel), 'uncommitted code\n');
            assert.equal(gitIn(f.originDir, 'rev-parse', f.branch), f.tip);
        });
    });
}

for (const mismatch of ['behind', 'detached', 'other', 'other and dirty'] as const) {
    void test(`red-first AC-7: refuses a ${mismatch} worktree`, () => {
        withTempDir('ship-tip-', dir => {
            const f = prepareWorktreeShipFixture(dir, [id], {
                pending: mismatch === 'detached',
                taskFiles: { [extra]: 'older content\n' },
                beforeMerge: mismatch === 'behind'
                    ? ({ originDir, branch }) => advanceBranchOnOrigin(dir, originDir, branch)
                    : undefined,
            });
            const before = checkoutState(f.localDir);
            if (mismatch === 'detached') {
                gitIn(f.worktreeDir, 'checkout', '--detach', 'HEAD^');
                gitIn(f.worktreeDir, 'checkout', f.tip, '--', 'tasks');
                resolveCheck(f);
                gitIn(f.worktreeDir, 'add', 'tasks');
                gitIn(f.worktreeDir, 'commit', '-m', 'older passing artifacts');
            } else if (mismatch !== 'behind') {
                gitIn(f.worktreeDir, 'checkout', '-b', 'other-branch');
                if (mismatch === 'other and dirty') writeRel(f.worktreeDir, 'README.md', 'code edit\n');
            }
            const result = ship(f);
            const reason = mismatch === 'behind' ? /behind origin[\s\S]*pull --ff-only origin/ :
                mismatch === 'detached' ? /detached HEAD[\s\S]*checkout task\/ship-edits/ :
                    /other-branch[\s\S]*checkout task\/ship-edits/;
            assertRefusal(f, before, result, reason);
            if (mismatch === 'other and dirty') {
                assert.match(result.stderr, /not part of the PR[\s\S]*README.md/);
                assert.equal(Array.from(result.stderr.matchAll(/^❌ --ship aborted/gm)).length, 1);
            }
        });
    });
}

for (const state of ['open', 'merged', 'other'] as const) {
    for (const damage of ['deleted', 'invalid', 'committed invalid'] as const) {
        void test(`red-first AC-10: ${state} PR refuses ${damage} status`, () => {
            withTempDir('ship-status-', dir => {
                const f = prepareWorktreeShipFixture(dir, [id], { merged: state === 'merged', syncBase: state !== 'merged' ? false : damage !== 'deleted' });
                if (damage === 'deleted') fs.unlinkSync(path.join(f.worktreeDir, status));
                else writeRel(f.worktreeDir, status, '{bad JSON\n');
                if (damage === 'committed invalid') gitIn(f.worktreeDir, 'commit', '-am', 'invalid status');
                const before = checkoutState(f.localDir);
                const result = ship(f, state === 'other' ? { FAKE_GH_OPEN_PR_NUMBER: '', FAKE_GH_STATE_FILE: '' } : {});
                assertRefusal(f, before, result, /status\.json[\s\S]*Restore a valid copy from git/);
                assert.doesNotMatch(result.stderr, /\n\s+at |SyntaxError:/);
            });
        });
    }
}

type MainEdit = (f: Fixture) => string;
const mainConflicts: Record<string, MainEdit> = {
    'modified committed file': f => { writeRel(f.localDir, done, 'main edit\n'); return done; },
    'untracked file': f => { writeRel(f.localDir, extra, 'main untracked\n'); return extra; },
    'different handoff': f => { writeRel(f.localDir, handoff, 'main handoff\n'); return handoff; },
    'mode only': f => { fs.chmodSync(path.join(f.localDir, done), 0o755); return done; },
};

for (const merged of [false, true]) {
    for (const [name, edit] of Object.entries(mainConflicts)) {
        void test(`red-first AC-17: ${merged ? 'merged' : 'open'} PR refuses main checkout's ${name}`, () => {
            withTempDir('ship-main-edit-', dir => {
                const f = prepareWorktreeShipFixture(dir, [id], { merged, syncBase: true });
                editHandoff(f);
                const worktreeCopy = readRel(f.worktreeDir, handoff);
                const rel = edit(f);
                const mainCopy = readRel(f.localDir, rel);
                const mode = fs.statSync(path.join(f.localDir, rel)).mode;
                const before = checkoutState(f.localDir);
                const result = ship(f);
                assertRefusal(f, before, result, /gate reads the worktree's copy[\s\S]*Move each edit[\s\S]*or revert/);
                assert.ok(result.stderr.includes(rel));
                assert.equal(readRel(f.worktreeDir, handoff), worktreeCopy);
                assert.equal(readRel(f.localDir, rel), mainCopy);
                assert.equal(fs.statSync(path.join(f.localDir, rel)).mode, mode);
            });
        });
    }
}

function normalizeExit(stderr: string): string {
    return stderr.replace(/ at \d{4}-\d\d-\d\dT[^\n]+\n/g, '\n');
}

for (const state of ['no gh', 'no PR', 'failed open listing'] as const) {
    void test(`AC-9 baseline: ${state}`, () => {
        withTempDir('ship-other-', dir => {
            const f = prepareWorktreeShipFixture(dir, [id], { merged: true });
            editHandoff(f);
            writeRel(f.worktreeDir, 'README.md', 'worktree code\n');
            if (state === 'no gh') {
                const which = execFileSync('which', ['which'], { encoding: 'utf8' }).trim();
                writeExecutable(f.fakeTools, 'which', ['if [ "${1:-}" = gh ]; then exit 1; fi', `exec "${which}" "$@"`]);
            }
            const result = ship(f, {
                FAKE_GH_STATE_FILE: '',
                FAKE_GH_MERGED_PR_NUMBER: '',
                FAKE_GH_PR_LIST_FAIL: state === 'failed open listing' ? '1' : '',
            });
            assert.equal(result.status, 1);
            assertNoPrMergeInvoked(f.log);
            assert.equal(result.stdout, '');
            const reason = state === 'no gh'
                ? 'gh CLI is not available; cannot verify merge proof. Re-run --ship when gh is reachable, or delete the local branch manually and re-run to take the no-branch archive path.'
                : 'No merged PR found for task/ship-edits targeting main. Verify the PR was merged, then re-run --ship.';
            const refusal = state === 'failed open listing' ? [
                '--ship aborted: could not read the open-PR listing for task/ship-edits: open PR listing failed. Nothing was changed; re-running `--ship` is safe.',
            ] : [
                '--ship aborted: merge proof could not be established for the following task(s):',
                `  ${id}: ${reason}`,
                '',
                'Recovery:',
                '  - Verify the PR was merged: gh pr list --head <branch> --state merged.',
                '  - If merged but proof fails after branch reuse or local advancement, delete the local branch',
                '    (git branch -D <branch>) and re-run --ship; the no-branch path archives without proof.',
                '  - --force does not bypass this gate.',
            ];
            assert.equal(normalizeExit(result.stderr),
                `❌ ${refusal.join('\n')}\n■ orchestrator exit code=1 [reason=${refusal.map(line => line.trim()).filter(Boolean).join(' · ')}]\n`);
        });
    });
}

function archived(f: Fixture, file: string): string {
    return gitRawIn(f.localDir, 'show', `main:${archive}/${file}`);
}

function assertArchivedAbsent(f: Fixture, file: string): void {
    assert.ok(!gitIn(f.localDir, 'ls-tree', 'main', '--', `${archive}/${file}`));
}

function editStatus(f: Fixture, fields: Record<string, unknown>): void {
    const current: unknown = JSON.parse(readRel(f.worktreeDir, status));
    assert.ok(current && typeof current === 'object');
    writeRel(f.worktreeDir, status, JSON.stringify({ ...current, ...fields }));
}

void test('AC-3: mirror paths, working bytes and modes while leaving runtime files to normal cleanup', async t => {
    const rows: Array<{ name: string; edit: (f: Fixture) => void; check: (f: Fixture) => void }> = [
        { name: 'untracked', edit: f => writeRel(f.worktreeDir, `${folder}/new.md`, 'new\n'),
            check: f => assert.equal(archived(f, 'new.md'), 'new\n') },
        { name: 'deleted', edit: f => fs.unlinkSync(path.join(f.worktreeDir, extra)),
            check: f => assertArchivedAbsent(f, 'extra.md') },
        { name: 'renamed', edit: f => { gitIn(f.worktreeDir, 'mv', extra, `${folder}/renamed.md`); },
            check: f => { assertArchivedAbsent(f, 'extra.md'); assert.equal(archived(f, 'renamed.md'), 'original\n'); } },
        { name: 'staged and unstaged', edit: f => {
            writeRel(f.worktreeDir, extra, 'staged\n');
            gitIn(f.worktreeDir, 'add', extra);
            writeRel(f.worktreeDir, extra, 'working\n');
        }, check: f => assert.equal(archived(f, 'extra.md'), 'working\n') },
        { name: 'status', edit: f => editStatus(f, { title: 'Edited in worktree' }), check: f => {
            assert.match(archived(f, 'status.json'), /"title": "Edited in worktree"/);
            assert.match(archived(f, 'status.json'), /"human_review": \{\s+"status": "done"/);
        } },
        { name: 'gitignored sidecar', edit: f => {
            editHandoff(f);
            writeRel(f.worktreeDir, `${folder}/.pr-number`, '42\n');
            writeRel(f.localDir, `${folder}/.pr-number`, 'main only\n');
        }, check: f => {
            assertArchivedAbsent(f, '.pr-number');
            assert.equal(readRel(f.localDir, `${archive}/.pr-number`), 'main only\n');
            assert.equal(readRel(f.localDir, '../hook-output'), 'main only\n42\n');
        } },
        ...['name with space.md', 'trailing space '].map(name => ({
            name, edit: (f: Fixture) => writeRel(f.worktreeDir, `${folder}/${name}`, 'proper name\n'),
            check: (f: Fixture) => assert.equal(archived(f, name), 'proper name\n'),
        })),
        { name: 'mode only', edit: f => fs.chmodSync(path.join(f.worktreeDir, extra), 0o755),
            check: f => assert.match(gitIn(f.localDir, 'ls-tree', 'main', '--', `${archive}/extra.md`), /^100755 blob/) },
        { name: 'CRLF under a path filter', edit: f => {
            assert.equal(readRel(f.worktreeDir, `${folder}/crlf.md`), 'CRLF on disk\r\n');
            editHandoff(f);
        }, check: f => {
            assert.equal(archived(f, 'crlf.md'), 'CRLF on disk\n');
            assert.match(archived(f, 'handoff.md'), /Worktree-only edit/);
        } },
    ];
    for (const row of rows) {
        await t.test(row.name, () => {
            withTempDir('ship-mirror-', dir => {
                const hook = `cat '${folder}/.pr-number' '../worktrees/${id}/${folder}/.pr-number' > ../hook-output\n`;
                const initialFiles = row.name === 'gitignored sidecar' ? { '.canon/hooks/post-merge.sh': hook } : undefined;
                const f = prepareWorktreeShipFixture(dir, [id], {
                    initialFiles: row.name === 'CRLF under a path filter' ? { '.gitattributes': '*.md text eol=crlf\n' } : initialFiles,
                    taskFiles: { [extra]: 'original\n', [`${folder}/crlf.md`]: 'CRLF on disk\r\n' },
                });
                row.edit(f);
                const result = ship(f);
                assert.equal(result.status, 0, result.stderr);
                row.check(f);
            });
        });
    }
});

const qualityFragment = `${folder}/quality-log.md`;
const metricsFragment = `${folder}/metrics.md`;
const qualityDoc = 'docs/task-quality-log.md';
const metricsDoc = 'docs/pipeline-invocations.md';
const siblingMetrics = '| 2026-01-03 | sibling | qa | claude | test | 1 | 1s | 42 | ok |\n';

function assertQualityFoldedOnce(f: Fixture): void {
    assert.equal(readRel(f.localDir, qualityDoc).split('\n').filter(line => line.includes(`| ${id} |`)).length, 1);
    assertArchivedAbsent(f, 'quality-log.md');
}

void test('AC-4: hook, follow-ups and telemetry fold read the carried files', () => {
    withTempDir('ship-carry-readers-', dir => {
        const f = prepareWorktreeShipFixture(dir, [id], {
            initialFiles: { '.canon/hooks/post-merge.sh': `cat '${handoff}' > ../hook-output\n` },
        });
        editHandoff(f);
        writeRel(f.worktreeDir, done, '# Done\n\n## Follow-ups\n\n| Category | Follow-up | Tracked |\n|---|---|---|\n| nit | Carried follow-up | post-ship |\n');
        const qa = runTaskPhase(f, 'qa');
        assert.equal(qa.status, 0, qa.stderr);
        assert.match(readRel(f.worktreeDir, qualityFragment), new RegExp(id));
        const result = ship(f);
        assert.equal(result.status, 0, result.stderr);
        assert.match(readRel(dir, 'hook-output'), /Worktree-only edit/);
        assert.match(result.stdout, /Post-ship follow-ups:[\s\S]*Carried follow-up/);
        assertQualityFoldedOnce(f);
    });
});

function advanceMergedFiles(
    dir: string, f: Pick<Fixture, 'originDir' | 'localDir' | 'branch'>, branch: string, rel: string, content: string,
): string {
    const clone = path.join(dir, 'advanced-clone');
    execFileSync('git', ['clone', '-b', branch, f.originDir, clone], { stdio: 'ignore' });
    gitIn(clone, 'config', 'user.email', 'test@example.com');
    gitIn(clone, 'config', 'user.name', 'Test User');
    writeRel(clone, rel, content);
    gitIn(clone, 'add', rel);
    gitIn(clone, 'commit', '-m', 'advance merged file');
    gitIn(clone, 'push', 'origin', branch);
    const sha = gitIn(clone, 'rev-parse', 'HEAD');
    gitIn(f.localDir, 'fetch', '--refmap=', 'origin', `refs/heads/${branch}:refs/canon-test/pr-head`);
    return sha;
}

for (const scenario of ['merged done', 'merged handoff', 'open base advance', 'merged without carry'] as const) {
    void test(`AC-5/13: ${scenario}`, () => {
        withTempDir('ship-conflict-', dir => {
            const merged = scenario !== 'open base advance';
            const rel = scenario === 'merged handoff' ? handoff : merged ? done : `${folder}/notes.md`;
            const f = prepareWorktreeShipFixture(dir, [id], {
                merged, initialFiles: {
                    [metricsDoc]: METRICS_SKELETON,
                    '.canon/hooks/post-merge.sh': 'touch ../hook-ran\n',
                    ...(!merged ? { [rel]: 'old notes\n' } : {}),
                },
                beforeMerge: fixture => {
                    const mergedContent = rel === handoff
                        ? readRel(fixture.worktreeDir, handoff) + '\nMerged handoff line.\n'
                        : '# Changed on GitHub\n\n## Follow-ups\n\nNone.\n';
                    const sha = advanceMergedFiles(dir, fixture, merged ? fixture.branch : 'main', rel, mergedContent);
                    return merged ? sha : undefined;
                },
            });
            if (scenario === 'merged without carry') {
                const result = ship(f);
                assert.equal(result.status, 0, result.stderr);
                assert.doesNotMatch(result.stderr, /merged task folder changed/);
                assert.match(archived(f, 'done.md'), /Changed on GitHub/);
                return;
            }
            if (merged) assert.equal(gitIn(f.localDir, 'rev-parse', `origin/${f.branch}`), f.tip);
            editHandoff(f);
            editStatus(f, { title: 'Title from worktree' });
            writeRel(f.worktreeDir, qualityFragment, telemetryFragments(id)[qualityFragment]);
            fs.appendFileSync(path.join(f.localDir, metricsDoc), siblingMetrics);
            const wtBefore = [handoff, status, rel, qualityFragment].map(file => readRel(f.worktreeDir, file));
            const stop = ship(f);
            assert.notEqual(stop.status, 0);
            const error = stop.stderr.split('\n■ orchestrator')[0];
            assert.match(error, /merged task folder changed[\s\S]*worktree's copy does not include[\s\S]*picks up at cleanup/);
            assert.match(error, /make the worktree's copy and the main checkout's copy the same/);
            assert.deepEqual([...error.matchAll(/^    (tasks\/.*?) \(worktree /gm)].map(match => match[1]), [rel]);
            assert.doesNotMatch(error, /reset|fast-forward|checkout task\/|remove the worktree/);
            assert.equal(fs.existsSync(path.join(dir, 'hook-ran')), false);
            assert.equal(fs.existsSync(path.join(f.localDir, archive)), false);
            assert.equal(fs.existsSync(path.join(f.localDir, qualityDoc)), false);
            assert.deepEqual([handoff, status, rel, qualityFragment].map(file => readRel(f.worktreeDir, file)), wtBefore);
            assert.equal(gitRawIn(f.localDir, 'status', '--porcelain', '--', folder), '');
            assert.equal(readRel(f.localDir, rel), gitRawIn(f.localDir, 'show', `main:${rel}`));
            assert.equal(readRel(f.localDir, metricsDoc), METRICS_SKELETON + siblingMetrics);
            if (merged) assertNoPrMergeInvoked(f.log);
            else assert.match(readRel(dir, 'gh.log'), /pulls\/42\/merge/);

            let resolution = readRel(f.localDir, rel);
            if (rel === handoff) {
                resolution += '\nWorktree-only edit.\n';
                writeRel(f.localDir, rel, resolution);
            }
            writeRel(f.worktreeDir, rel, resolution);
            assert.equal(gitIn(f.worktreeDir, 'rev-parse', 'HEAD'), f.tip);
            assert.equal(gitIn(f.localDir, 'rev-parse', f.branch), f.tip);
            const retry = ship(f);
            assert.equal(retry.status, 0, retry.stderr);
            assert.equal(archived(f, path.basename(rel)), resolution);
            assert.match(archived(f, 'handoff.md'), /Worktree-only edit/);
            assert.match(archived(f, 'status.json'), /"title": "Title from worktree"[\s\S]*"human_review": \{\s+"status": "done"/);
            assertQualityFoldedOnce(f);
            assert.equal(readRel(f.localDir, metricsDoc), METRICS_SKELETON + siblingMetrics);
        });
    });
}

void test('AC-6: a mix of task and code edits lists only code', () => {
    withTempDir('ship-code-only-', dir => {
        const f = prepareWorktreeShipFixture(dir, [id]);
        editHandoff(f);
        writeRel(f.worktreeDir, 'README.md', 'worktree code\n');
        const before = checkoutState(f.localDir);
        const result = ship(f);
        assertRefusal(f, before, result, /not part of the PR[\s\S]*README.md/);
        assert.doesNotMatch(result.stderr, /handoff.md/);
    });
});

for (const name of ['.env', 'node_modules']) {
    void test(`AC-6: ships with a verified ${name} link`, () => {
        withTempDir('ship-link-', dir => {
            const f = prepareWorktreeShipFixture(dir, [id]);
            const target = path.join(f.localDir, name);
            if (name === '.env') fs.writeFileSync(target, 'FIXTURE=1\n');
            else fs.mkdirSync(target);
            fs.symlinkSync(target, path.join(f.worktreeDir, name));
            assert.match(gitRawIn(f.worktreeDir, 'status', '--porcelain'), /\?\?/);
            const result = ship(f);
            assert.equal(result.status, 0, result.stderr);
            assert.ok(fs.existsSync(target));
        });
    });
}

void test('AC-7: pulling the current PR head lets the worktree ship', () => {
    withTempDir('ship-updated-tip-', dir => {
        const f = prepareWorktreeShipFixture(dir, [id], {
            beforeMerge: ({ originDir, branch }) => advanceBranchOnOrigin(dir, originDir, branch),
        });
        const denied = ship(f);
        assert.match(denied.stderr, /1 commit\(s\) behind origin/);
        assertNoPrMergeInvoked(f.log);
        gitIn(f.worktreeDir, 'pull', '--ff-only', 'origin', f.branch);
        const result = ship(f);
        assert.equal(result.status, 0, result.stderr);
        assert.ok(fs.existsSync(path.join(f.localDir, 'remote-advance.txt')));
    });
});

function runTaskPhase(f: Fixture, phase: string) {
    return spawnSync(process.execPath, [
        '--import', MD_LOADER, '--import', TSX_LOADER, '-e',
        `import { taskPhase } from ${JSON.stringify(path.join(WORKTREE_ROOT, 'src/task/index.ts'))};` +
        `try { taskPhase(${JSON.stringify(id)}, ${JSON.stringify(phase)}, 'done'); } catch (error) { console.error(error.message); process.exitCode = 1; }`,
    ], { cwd: f.localDir, env: { ...process.env, ...f.env }, encoding: 'utf8' });
}

void test('AC-8: only the live-worktree ship gate adds the resolve or waive hint', () => {
    withTempDir('ship-gate-hint-', dir => {
        const f = prepareWorktreeShipFixture(dir, [id], { pending: true });
        const refusal = ship(f);
        assert.match(refusal.stderr, /unresolved human_pending check[\s\S]*Acknowledged:[\s\S]*No commit or push is needed, unless --ship stops on a conflict with the merged task folder/);
        assert.doesNotMatch(refusal.stderr, /--push/);
        assertNoPrMergeInvoked(f.log);
        const phase = runTaskPhase(f, 'human_review');
        assert.equal(phase.status, 1);
        assert.match(phase.stderr, /unresolved human_pending check/);
        assert.doesNotMatch(phase.stderr, /No commit or push is needed/);
        resolveCheck(f);
        const pushLog = path.join(dir, 'task-push.log');
        const realGit = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
        writeExecutable(f.fakeTools, 'git', [
            `if [ "\${1:-}" = push ] && [ "\${3:-}" = "${f.branch}" ]; then printf '%s\\n' "$*" >> "${pushLog}"; fi`,
            `exec "${realGit}" "$@"`,
        ]);
        const result = ship(f);
        assert.equal(result.status, 0, result.stderr);
        assert.match(archived(f, 'handoff.md'), /manual check \| Pass/);
        assert.ok(!fs.existsSync(pushLog));
    });
    withTempDir('ship-gate-no-worktree-', dir => {
        const f = prepareShipFixture(dir, [id], { mergeToOrigin: false, deleteRemote: false });
        const rel = path.join(f.localDir, status);
        const data: unknown = JSON.parse(fs.readFileSync(rel, 'utf8'));
        assert.ok(typeof data === 'object' && data && 'phases' in data && typeof data.phases === 'object' && data.phases);
        fs.writeFileSync(rel, JSON.stringify({ ...data, status: 'human_review', phases: { ...data.phases, human_review: { status: 'pending', agent: 'human' } } }));
        writeRel(f.localDir, handoff, readRel(f.localDir, handoff).replace('| lint | Pass |', '| lint | human_pending |'));
        const result = runCanon(f.localDir, [id, '--ship'], f.fakeTools, { FAKE_GH_OPEN_PR_NUMBER: '42' });
        assert.match(result.stderr, /unresolved human_pending check/);
        assert.doesNotMatch(result.stderr, /No commit or push is needed/);
    });
});

void test('AC-11: plain run status stamp refresh can ship without a task-branch push', () => {
    withTempDir('ship-stamp-', dir => {
        const f = prepareWorktreeShipFixture(dir, [id], {
            initialFiles: { '.canon/config.json': '{"codex":{}}\n' },
        });
        const before = readRel(f.worktreeDir, status);
        const run = runCanon(f.localDir, [id], f.fakeTools, f.env);
        assert.equal(run.status, 0, run.stderr);
        assert.notEqual(readRel(f.worktreeDir, status), before);
        assert.match(readRel(f.worktreeDir, status), /"canon":/);
        assert.equal(gitIn(f.worktreeDir, 'rev-parse', 'HEAD'), f.tip);
        const result = ship(f);
        assert.equal(result.status, 0, result.stderr);
        assert.match(archived(f, 'status.json'), /"canon":/);
    });
});

for (const dirty of [false, true]) {
    void test(`AC-13: checks a shared worktree once and ${dirty ? 'refuses its code' : 'carries both tasks'}`, () => {
        withTempDir('ship-carry-bundle-', dir => {
            const secondary = 'ship-secondary';
            const ids = [id, secondary];
            const f = prepareWorktreeShipFixture(dir, ids);
            editHandoff(f);
            fs.appendFileSync(path.join(f.worktreeDir, 'tasks', secondary, 'handoff.md'), '\nSecondary worktree edit.\n');
            if (dirty) writeRel(f.worktreeDir, 'README.md', 'code\n');
            const before = checkoutState(f.localDir);
            const result = ship(f, {}, ids);
            if (dirty) {
                assertRefusal(f, before, result, /not part of the PR/);
                assert.equal(Array.from(result.stderr.matchAll(/^    README\.md$/gm)).length, 1);
            } else {
                assert.equal(result.status, 0, result.stderr);
                assert.match(archived(f, 'handoff.md'), /Worktree-only edit/);
                assert.match(gitRawIn(f.localDir, 'show', `main:tasks/_archive/${secondary}/handoff.md`), /Secondary worktree edit/);
            }
        });
    });
}

void test('AC-13: fragment unlink failure rolls back both checkouts including executable modes and links', t => {
    withTempDir('ship-fold-identity-', dir => {
        const mainDir = path.join(dir, 'main');
        const worktreeDir = path.join(dir, 'worktree');
        const original = { [metricsDoc]: METRICS_SKELETON, [qualityDoc]: telemetryFragments('existing')['tasks/existing/quality-log.md'], 'docs/lessons-learned.md': '# Lessons\n' };
        for (const [file, text] of Object.entries(original)) writeRel(mainDir, file, text);
        for (const cwd of [mainDir, worktreeDir]) {
            for (const [file, text] of Object.entries(telemetryFragments(id))) writeRel(cwd, file, text);
            fs.chmodSync(path.join(cwd, folder, 'metrics.md'), 0o755);
            fs.renameSync(path.join(cwd, qualityFragment), path.join(cwd, folder, 'quality-target.md'));
            fs.symlinkSync('quality-target.md', path.join(cwd, qualityFragment));
        }
        const plan = planTelemetryFold(mainDir, [id], () => path.join(mainDir, folder),
            new Map([[id, path.join(worktreeDir, folder)]]));
        const failedPath = path.join(worktreeDir, folder, 'lessons.md');
        const unlink = fs.unlinkSync;
        const stub = t.mock.method(fs, 'unlinkSync', (file: fs.PathLike) => {
            if (file === failedPath) throw new Error('forced worktree fragment removal failure');
            unlink(file);
        });
        try {
            assert.throws(() => applyTelemetryFold(plan), /forced worktree fragment removal failure/);
        } finally {
            stub.mock.restore();
        }
        for (const [file, expected] of Object.entries(original)) assert.equal(readRel(mainDir, file), expected);
        for (const cwd of [mainDir, worktreeDir]) {
            for (const [file, text] of Object.entries(telemetryFragments(id))) assert.equal(readRel(cwd, file), text);
            assert.equal(fs.lstatSync(path.join(cwd, folder, 'metrics.md')).mode & 0o777, 0o755);
            const link = path.join(cwd, qualityFragment);
            assert.equal(fs.lstatSync(link).isSymbolicLink(), true);
            assert.equal(fs.readlinkSync(link), 'quality-target.md');
        }
    });
});

function fakeGit(f: Fixture, condition: string, action: string): void {
    const realGit = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
    writeExecutable(f.fakeTools, 'git', [`if ${condition}; then ${action}; fi`, `exec "${realGit}" "$@"`]);
}

for (const failure of ['fold', 'merge proof', 'post-fold rename', 'merge request'] as const) {
    void test(`AC-13: ${failure} failure keeps the documented retry boundary`, () => {
        withTempDir('ship-retry-', dir => {
            const f = prepareWorktreeShipFixture(dir, [id], {
                merged: failure === 'merge proof',
                initialFiles: {
                    [metricsDoc]: METRICS_SKELETON,
                    ...(failure === 'post-fold rename' ? { [`${archive}/sentinel.md`]: 'existing archive\n' } : {}),
                },
            });
            editHandoff(f);
            writeRel(f.worktreeDir, qualityFragment, telemetryFragments(id)[qualityFragment]);
            writeRel(f.worktreeDir, metricsFragment, telemetryFragments(id)[metricsFragment]);
            if (failure === 'fold') {
                const stub = path.join(dir, 'unlink.cjs');
                fs.writeFileSync(stub, `const fs = require('node:fs'); const unlink = fs.unlinkSync; fs.unlinkSync = file => {
                    if (file === ${JSON.stringify(path.join(f.worktreeDir, qualityFragment))}) throw Error('simulated worktree unlink failure');
                    return unlink(file);
                };`);
                const stopped = ship(f, { NODE_OPTIONS: `--require=${stub}` });
                assert.match(stopped.stderr, /could not fold task telemetry fragments[\s\S]*simulated worktree unlink failure[\s\S]*no task has been archived/);
                assert.equal(fs.existsSync(path.join(f.localDir, qualityDoc)), false);
                assert.equal(readRel(f.localDir, qualityFragment), readRel(f.worktreeDir, qualityFragment));
                assert.equal(readRel(f.localDir, handoff), readRel(f.worktreeDir, handoff));
            } else if (failure === 'merge proof') {
                fs.appendFileSync(path.join(f.localDir, metricsDoc), siblingMetrics);
                fakeGit(f, '[ "${1:-}" = merge-base ] && [ "${2:-}" = --is-ancestor ]',
                    'printf "%s\\n" "simulated ancestry failure" >&2; exit 1');
                const stopped = ship(f);
                assert.match(stopped.stderr, /merge proof could not be established[\s\S]*not an ancestor/);
                assert.equal(readRel(f.localDir, metricsDoc), METRICS_SKELETON + siblingMetrics);
                assert.equal(readRel(f.localDir, handoff), readRel(f.worktreeDir, handoff));
                assert.equal(fs.existsSync(path.join(f.localDir, qualityDoc)), false);
                fs.unlinkSync(path.join(f.fakeTools, 'git'));
            } else if (failure === 'post-fold rename') {
                const probe = path.join(dir, 'fragments-gone');
                fakeGit(f, '[ "${1:-}" = worktree ] && [ "${2:-}" = remove ]', [
                    `test ! -e "${path.join(f.worktreeDir, qualityFragment)}"`,
                    `test ! -e "${path.join(f.localDir, qualityFragment)}"`,
                    `touch "${probe}"`,
                ].join('; '));
                const stopped = ship(f);
                assert.match(stopped.stderr, /archive step failed after folding[\s\S]*Failure after the telemetry fold/);
                assert.match(readRel(f.localDir, qualityDoc), new RegExp(id));
                assert.ok(fs.existsSync(probe));
                assert.equal(fs.existsSync(path.join(f.localDir, qualityFragment)), false);
                assert.equal(fs.existsSync(path.join(f.worktreeDir, qualityFragment)), false);
                return;
            } else {
                const before = [handoff, status].map(file => readRel(f.localDir, file));
                const worktree = readRel(f.worktreeDir, handoff);
                const stopped = ship(f, { FAKE_GH_MERGE_FAIL: '1', FAKE_GH_PR_STATE: 'OPEN' });
                assert.match(stopped.stderr, /Failed to merge PR #42|could not merge PR #42/i);
                assert.deepEqual([handoff, status].map(file => readRel(f.localDir, file)), before);
                assert.equal(readRel(f.worktreeDir, handoff), worktree);
                return;
            }

            const retry = ship(f);
            assert.equal(retry.status, 0, retry.stderr);
            assert.match(archived(f, 'handoff.md'), /Worktree-only edit/);
            assertQualityFoldedOnce(f);
            const metrics = readRel(f.localDir, metricsDoc);
            for (const phase of ['spec', 'plan']) {
                assert.equal(metrics.split('\n').filter(line => line.includes(`| ${id} | ${phase} |`)).length, 1);
            }
            assertArchivedAbsent(f, 'metrics.md');
            if (failure === 'merge proof') assert.ok(metrics.endsWith(siblingMetrics));
        });
    });
}

const gitProbeRows = [
    { name: 'worktree list', check: '[ "${1:-} ${2:-}" = "worktree list" ]', probe: /git worktree list/ },
    { name: 'worktree status', check: '[ "${1:-}" = status ] && [ "$PWD" = "$WORKTREE_PROBE_DIR" ]', probe: /git status/ },
    { name: 'main checkout status', check: '[ "${1:-} ${2:-}" = "status --porcelain=v1" ] && [ "$PWD" = "$MAIN_PROBE_DIR" ]', probe: /git status/ },
    { name: 'status parse', check: '[ "${1:-}" = status ] && [ "$PWD" = "$WORKTREE_PROBE_DIR" ]', probe: /[Uu]nparseable git status/, malformed: true },
    { name: 'fetch', check: '[ "${1:-} ${2:-}" = "fetch origin" ] && [ "$PWD" = "$WORKTREE_PROBE_DIR" ]', probe: /git fetch origin/ },
    { name: 'branch read', check: '[ "${1:-} ${2:-}" = "rev-parse --symbolic-full-name" ]', probe: /git rev-parse --symbolic-full-name/ },
    { name: 'behind count', check: '[ "${1:-} ${2:-}" = "rev-list --count" ] && [ "$PWD" = "$WORKTREE_PROBE_DIR" ]', probe: /git rev-list --count/ },
    { name: 'per-path conflict check', check: '[ "${1:-}" = ls-tree ] && [ "$PWD" = "$WORKTREE_PROBE_DIR" ]', probe: /git ls-tree/ },
] as const;

for (const merged of [false, true]) {
    for (const row of (merged ? [...gitProbeRows.slice(0, 4), gitProbeRows[7]] : gitProbeRows.slice(0, 7))) {
        void test(`AC-14: ${merged ? 'merged' : 'open'} PR fails closed on ${row.name}`, () => {
            withTempDir('ship-probe-', dir => {
                const f = prepareWorktreeShipFixture(dir, [id], { merged, initialFiles: { '.canon/hooks/post-merge.sh': 'touch ../hook-ran\n' } });
                editHandoff(f);
                const wtCopy = readRel(f.worktreeDir, handoff);
                const before = checkoutState(f.localDir);
                fakeGit(f, row.check, 'malformed' in row ? 'printf "XY garbage\\000"; exit 0' : 'printf "%s\\n" "simulated probe failure" >&2; exit 1');
                const result = ship(f, { WORKTREE_PROBE_DIR: f.worktreeDir, MAIN_PROBE_DIR: f.localDir });
                assertRefusal(f, before, result, row.probe);
                assert.equal(fs.existsSync(path.join(dir, 'hook-ran')), false);
                assert.equal(readRel(f.worktreeDir, handoff), wtCopy);
            });
        });
    }
}

void test('AC-15: no-merge assertion catches REST merge calls', () => {
    withTempDir('ship-merge-helper-', dir => {
        const log = path.join(dir, 'gh.log');
        fs.writeFileSync(log, 'api -X GET repos/{owner}/{repo}/pulls/42\n');
        assertNoPrMergeInvoked(log);
        fs.appendFileSync(log, 'api -X PUT repos/{owner}/{repo}/pulls/42/merge -f merge_method=squash\n');
        assert.throws(() => assertNoPrMergeInvoked(log), assert.AssertionError);
    });
});

for (const [name, alter] of [
    ['same-copy main handoff', (f: Fixture) => { editHandoff(f); writeRel(f.localDir, handoff, readRel(f.worktreeDir, handoff)); }],
    ['ignored main runtime', (f: Fixture) => { editHandoff(f); writeRel(f.localDir, `${folder}/.canon-run.log`, 'main runtime\n'); }],
    ['main dirt with a clean worktree', (f: Fixture) => { writeRel(f.localDir, done, 'main checkout edit\n'); }],
] as const) {
    for (const merged of [false, true]) {
        void test(`AC-17: ${merged ? 'merged' : 'open'} PR archives with ${name}`, () => {
            withTempDir('ship-main-compatible-', dir => {
                const f = prepareWorktreeShipFixture(dir, [id], { merged, syncBase: true });
                alter(f);
                const result = ship(f);
                assert.equal(result.status, 0, result.stderr);
                if (name === 'main dirt with a clean worktree') assert.equal(archived(f, 'done.md'), 'main checkout edit\n');
                else assert.match(archived(f, 'handoff.md'), /Worktree-only edit/);
                if (name === 'ignored main runtime') {
                    assertArchivedAbsent(f, '.canon-run.log');
                    assert.equal(readRel(f.localDir, `${archive}/.canon-run.log`), 'main runtime\n');
                }
            });
        });
    }
}

void test('merged-PR cleanup warns about code and archives the task edit', () => {
    withTempDir('ship-merged-code-', dir => {
        const f = prepareWorktreeShipFixture(dir, [id], { merged: true });
        editHandoff(f);
        writeRel(f.worktreeDir, 'README.md', 'unmerged edit\n');
        const result = ship(f);
        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stderr, /not part of the merged PR[\s\S]*README.md/);
        assert.match(archived(f, 'handoff.md'), /Worktree-only edit/);
        assert.equal(readRel(f.localDir, 'README.md'), '# fixture\n');
        assert.ok(!fs.existsSync(f.worktreeDir));
        assertNoPrMergeInvoked(f.log);
    });
});
