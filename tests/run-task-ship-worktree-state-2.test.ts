import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test, { describe } from 'node:test';
import { METRICS_SKELETON } from '../src/orchestrator/metrics.js';
import {
    WORKTREE_ROOT, assertNoPrMergeInvoked, assertWorktreeShipRefused, checkoutState, gitIn, gitRawIn,
    makeHumanReviewStatus, prepareWorktreeShipFixture, readRel, telemetryFragments, useWorktreeShipTestRunner, writeExecutable, writeWorktreeShipGitShim,
    withShipTempDir, writeRel,
} from './run-task-ship-helpers.js';

const id = 'ship-edits';
const folder = `tasks/${id}`;
const handoff = `${folder}/handoff.md`;
const status = `${folder}/status.json`;
const archive = `tasks/_archive/${id}`;
const done = `${folder}/done.md`;
const metrics = 'docs/pipeline-invocations.md';
const fragment = `${folder}/metrics.md`;
const sibling = '| 2026-01-03 | sibling | qa | claude | test | 1 | 1s | 42 | ok |\n';
const hook = { '.canon/hooks/post-merge.sh': 'touch ../hook-ran\n' };

type Fixture = ReturnType<typeof prepareWorktreeShipFixture>;

function makeCarry(f: Fixture): void {
    fs.appendFileSync(path.join(f.worktreeDir, handoff), '\nCarried handoff edit.\n');
}

function preserveSibling(f: Fixture): void {
    fs.appendFileSync(path.join(f.localDir, metrics), sibling);
}

function addSecondaryWorktree(f: Fixture): string {
    const cwd = path.join(path.dirname(f.worktreeDir), 'secondary');
    const branch = 'task/secondary';
    const statusFile = 'tasks/secondary/status.json';
    gitIn(f.localDir, 'worktree', 'add', '-b', branch, cwd, f.tip);
    const data = JSON.parse(readRel(cwd, statusFile)) as Record<string, unknown>;
    writeRel(cwd, statusFile, JSON.stringify({ ...data, branch }));
    gitIn(cwd, 'commit', '-am', 'give secondary its own branch');
    gitIn(cwd, 'push', 'origin', branch);
    return cwd;
}


void describe('ship merged cleanup and failures', { concurrency: 4 }, () => {
    const run = useWorktreeShipTestRunner();
    const ship = (f: ReturnType<typeof prepareWorktreeShipFixture>, env: Record<string, string> = {}, ids = [id]) =>
        run(f.localDir, [...ids, '--ship'], f.fakeTools, { ...f.env, ...env });

    void test('red-first AC-5: external merge gates and archives from the synchronized base', async () => {
        await withShipTempDir('ship-merged-gate-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], {
                merged: true, syncBase: false, pending: true,
                mergedChanges: clone => {
                    const rows = readRel(clone, handoff).replace('human_pending', 'Pass');
                    writeRel(clone, handoff, rows.trimEnd() + '\n| merged check | human_pending | extra browser |\n');
                    const info = JSON.parse(readRel(clone, status)) as Record<string, unknown>;
                    writeRel(clone, status, JSON.stringify({ ...info, title: 'Merged title' }));
                },
            });
            assert.notEqual(gitIn(f.localDir, 'rev-parse', 'HEAD'), gitIn(f.originDir, 'rev-parse', 'main'));
            writeRel(f.worktreeDir, handoff, readRel(f.worktreeDir, handoff).replace('human_pending', 'Pass'));
            const info = JSON.parse(readRel(f.worktreeDir, status)) as { phases: Record<string, { status: string }> };
            info.phases.human_review.status = 'done';
            writeRel(f.worktreeDir, status, JSON.stringify({ ...info, title: 'Worktree title', worktree_only: true }));
            const denied = await ship(f);
            assert.notEqual(denied.status, 0, denied.stdout);
            assert.equal(gitIn(f.localDir, 'rev-parse', 'HEAD'), gitIn(f.originDir, 'rev-parse', 'main'));
            assert.match(denied.stderr, /not archived[\s\S]*handoff\.md[\s\S]*status\.json/);
            assert.match(denied.stderr, /unresolved human_pending check[\s\S]*merged check/);
            assert.ok(denied.stderr.includes(path.join(fs.realpathSync(f.localDir), folder)));
            assert.ok(fs.existsSync(f.worktreeDir));
            writeRel(f.localDir, handoff, readRel(f.localDir, handoff).replace('human_pending', 'Pass'));
            const shipped = await ship(f);
            assert.equal(shipped.status, 0, shipped.stderr);
            assert.match(gitRawIn(f.localDir, 'show', `main:${archive}/handoff.md`), /merged check \| Pass/);
            const archived = gitRawIn(f.localDir, 'show', `main:${archive}/status.json`);
            assert.match(archived, /"title": "Merged title"/);
            assert.match(archived, /"human_review": \{\s*"status": "done"/);
            assert.doesNotMatch(archived, /worktree_only|Worktree title/);
        });
    });
    void test('AC-4: a changed task tree stops after merge before applying any carry', async () => {
        await withShipTempDir('ship-tree-mismatch-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], {
                initialFiles: { ...hook, [metrics]: METRICS_SKELETON },
                scaffoldFiles: { [done]: '# Done\n\n## Follow-ups\n\nNone.\n' },
                taskFiles: { [fragment]: telemetryFragments(id)[fragment] },
                beforeMerge: ({ localDir }) => {
                    writeRel(localDir, done, '# Base updated done\n\n## Follow-ups\n\nNone.\n');
                    gitIn(localDir, 'commit', '-am', 'change done on base');
                    gitIn(localDir, 'push', 'origin', 'main');
                },
            });
            makeCarry(f);
            preserveSibling(f);
            const worktree = checkoutState(f.worktreeDir);
            const original = readRel(f.worktreeDir, handoff);
            const stopped = await ship(f);
            assert.notEqual(stopped.status, 0);
            assert.match(stopped.stderr, /stopped after merging the PR[\s\S]*base changed the task folder[\s\S]*were not carried[\s\S]*Re-running --ship takes the merged path/);
            assert.match(stopped.stderr, /local main must match origin\/main exactly[\s\S]*--allow-divergent-base does not apply/i);
            assert.equal(gitIn(f.localDir, 'status', '--porcelain', '--', folder), '');
            assert.match(readRel(f.localDir, done), /Base updated done/);
            assert.equal(readRel(f.localDir, fragment), telemetryFragments(id)[fragment]);
            assert.equal(readRel(f.localDir, metrics), METRICS_SKELETON + sibling);
            assert.deepEqual(checkoutState(f.worktreeDir), worktree);
            assert.equal(readRel(f.worktreeDir, handoff), original);
            assert.ok(!fs.existsSync(path.join(dir, 'hook-ran')));
            assert.ok(!fs.existsSync(path.join(f.localDir, archive)));
            const retry = await ship(f);
            assert.equal(retry.status, 0, retry.stderr);
            assert.match(retry.stderr, /not archived[\s\S]*handoff.md/);
            assert.doesNotMatch(readRel(f.localDir, `${archive}/handoff.md`), /Carried handoff edit/);
            assert.match(readRel(f.localDir, `${archive}/done.md`), /Base updated done/);
        });
    });

    for (const kind of ['unstaged', 'staged with unchanged working bytes', 'two candidates'] as const) {
        void test(`AC-8: open carry refuses main task dirt (${kind})`, async () => {
            await withShipTempDir('ship-main-dirt-', async dir => {
                const ids = kind === 'two candidates' ? [id, 'secondary'] : [id];
                const f = prepareWorktreeShipFixture(dir, ids, { pending: true });
                for (const taskId of ids) {
                    const rel = `tasks/${taskId}/handoff.md`;
                    const original = readRel(f.localDir, rel);
                    writeRel(f.localDir, rel, original + '\nmain edit\n');
                    writeRel(f.worktreeDir, rel, readRel(f.worktreeDir, rel) + '\nworktree edit\n');
                    if (kind === 'staged with unchanged working bytes') {
                        gitIn(f.localDir, 'add', rel);
                        writeRel(f.localDir, rel, original);
                        assert.match(gitRawIn(f.localDir, 'status', '--porcelain', '--', rel), /^MM /);
                    }
                }
                const before = checkoutState(f.localDir);
                const worktree = checkoutState(f.worktreeDir);
                const result = await ship(f, {}, ids);
                assertWorktreeShipRefused(f, before, result,
                    /main checkout has uncommitted task-folder changes[\s\S]*Move each edit[\s\S]*or revert/);
                for (const taskId of ids) assert.ok(result.stderr.includes(`tasks/${taskId}/handoff.md`));
                assert.doesNotMatch(result.stderr, /unresolved human_pending check/);
                assert.deepEqual(checkoutState(f.worktreeDir), worktree);
            });
        });
    }

    void test('AC-8: main task dirt is archived for a clean worktree', async () => {
        await withShipTempDir('ship-main-clean-worktree-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], { syncBase: true });
            assert.equal(gitIn(f.worktreeDir, 'status', '--porcelain', '--', folder), '');
            fs.appendFileSync(path.join(f.localDir, handoff), '\nMain checkout edit.\n');
            const result = await ship(f);
            assert.equal(result.status, 0, result.stderr);
            assert.match(readRel(f.localDir, `${archive}/handoff.md`), /Main checkout edit/);
        });
    });

    for (const hasCarry of [false, true]) {
        void test(`AC-9/17: proof failure restores sibling telemetry ${hasCarry ? 'with' : 'without'} a carry`, async () => {
            await withShipTempDir('ship-proof-retry-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id], { initialFiles: { [metrics]: METRICS_SKELETON } });
                if (hasCarry) makeCarry(f);
                preserveSibling(f);
                const worktree = checkoutState(f.worktreeDir);
                writeWorktreeShipGitShim(f, '[ "${1:-} ${2:-}" = "merge-base --is-ancestor" ]', 'exit 1');
                const stopped = await ship(f);
                assert.notEqual(stopped.status, 0);
                assert.match(stopped.stderr, /merge proof could not be established[\s\S]*not an ancestor/);
                assert.equal(readRel(f.localDir, metrics), METRICS_SKELETON + sibling);
                assert.deepEqual(checkoutState(f.worktreeDir), worktree);
                assert.ok(!fs.existsSync(path.join(f.localDir, archive)));
                assert.equal(readRel(f.localDir, handoff), readRel(f.worktreeDir, handoff));
                fs.unlinkSync(path.join(f.fakeTools, 'git'));
                const retry = await ship(f);
                assert.equal(retry.status, 0, retry.stderr);
                assert.doesNotMatch(retry.stderr, /not archived/);
                assert.equal(readRel(f.localDir, metrics), METRICS_SKELETON + sibling);
                assert.equal(/Carried handoff edit/.test(readRel(f.localDir, `${archive}/handoff.md`)), hasCarry);
            });
        });
    }

    void test('AC-17: a rejected merge leaves both checkouts unchanged', async () => {
        await withShipTempDir('ship-rejected-merge-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], { initialFiles: { [metrics]: METRICS_SKELETON } });
            makeCarry(f);
            preserveSibling(f);
            const before = [checkoutState(f.localDir), checkoutState(f.worktreeDir)];
            const stopped = await ship(f, { FAKE_GH_MERGE_FAIL: '1', FAKE_GH_PR_STATE: 'OPEN' });
            assert.notEqual(stopped.status, 0);
            assert.match(stopped.stderr, /Failed to merge PR #42|could not merge PR #42/i);
            assert.deepEqual([checkoutState(f.localDir), checkoutState(f.worktreeDir)], before);
            assert.equal(readRel(f.localDir, metrics), METRICS_SKELETON + sibling);
            assert.match(readRel(f.worktreeDir, handoff), /Carried handoff edit/);
        });
    });

    void test('B1: a partial bundle merge names separate retry commands and omitted carry', async () => {
        await withShipTempDir('ship-partial-bundle-', async dir => {
            const ids = [id, 'secondary'];
            const f = prepareWorktreeShipFixture(dir, ids, { initialFiles: { ...hook, [metrics]: METRICS_SKELETON } });
            const secondary = addSecondaryWorktree(f);

            const originalGh = path.join(f.fakeTools, 'gh');
            fs.renameSync(originalGh, originalGh + '-original');
            writeExecutable(f.fakeTools, 'gh', [
                'case "$*" in',
                '  *state=open*head=*secondary*|*head=*secondary*state=open*)',
                '    printf "%s\\n" \'{"number":43,"state":"open","head":{"ref":"task/secondary"},"base":{"ref":"main"}}\'; exit 0 ;;',
                '  *PUT*pulls/43/merge*)',
                '    printf "%s\\n" "$*" >> "$FAKE_GH_LOG"; printf "secondary merge denied\\n" >&2; exit 1 ;;',
                '  *pulls/43*)',
                '    printf "%s\\n" \'{"state":"open","merged_at":null,"base":{"ref":"main"}}\'; exit 0 ;;',
                'esac',
                'exec "$0-original" "$@"',
            ]);
            makeCarry(f);
            preserveSibling(f);
            const before = [checkoutState(f.localDir), checkoutState(f.worktreeDir), checkoutState(secondary)];
            const stopped = await ship(f, {}, ids);
            assert.notEqual(stopped.status, 0);
            assert.match(stopped.stderr, /Failed to merge PR #43: secondary merge denied/);
            assert.match(stopped.stderr, /Already merged \(PR #42\)[\s\S]*canon run ship-edits --ship/);
            assert.match(stopped.stderr, /Still open[\s\S]*canon run secondary --ship/);
            assert.match(stopped.stderr, /worktree task-folder edits were not carried[\s\S]*local main must match origin\/main exactly/i);
            assert.doesNotMatch(stopped.stderr, /canon run ship-edits secondary --ship/);
            assert.deepEqual([checkoutState(f.localDir), checkoutState(f.worktreeDir), checkoutState(secondary)], before);
            assert.equal(readRel(f.localDir, metrics), METRICS_SKELETON + sibling);
            assert.ok(!fs.existsSync(path.join(dir, 'hook-ran')));
            const mergeLog = readRel(dir, 'gh.log');
            assert.match(mergeLog, /pulls\/42\/merge[\s\S]*pulls\/43\/merge/);
            const retry = await ship(f);
            assert.equal(retry.status, 0, retry.stderr);
            assert.doesNotMatch(readRel(dir, 'gh.log').slice(mergeLog.length), /pulls\/\d+\/merge\b/);
            assert.doesNotMatch(readRel(f.localDir, `${archive}/handoff.md`), /Carried handoff edit/);
            assert.ok(fs.existsSync(secondary));
        });
    });

    void test('B1: failed remote cleanup after a merge reports the omitted carry', async () => {
        await withShipTempDir('ship-post-merge-delete-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], { initialFiles: { ...hook, [metrics]: METRICS_SKELETON } });
            makeCarry(f);
            preserveSibling(f);
            writeWorktreeShipGitShim(f, '[ "$*" = "push origin --delete task/ship-edits" ]', 'printf "branch deletion denied\\n" >&2; exit 1');
            const result = await ship(f);
            assert.notEqual(result.status, 0);
            assert.match(result.stderr, /branch deletion denied/);
            assert.match(result.stderr, /Already merged \(PR #42\)[\s\S]*canon run ship-edits --ship/);
            assert.match(result.stderr, /The worktree task-folder edits were not carried/);
            assert.equal(readRel(f.localDir, metrics), METRICS_SKELETON + sibling);
            assert.match(readRel(f.worktreeDir, handoff), /Carried handoff edit/);
            assert.ok(!fs.existsSync(path.join(dir, 'hook-ran')));
        });
    });

    const preMergeProbes = [
        { name: 'worktree list', check: '[ "${1:-} ${2:-}" = "worktree list" ]', probe: /git worktree list/ },
        { name: 'worktree list parse', check: '[ "${1:-} ${2:-}" = "worktree list" ]', probe: /Unparseable git worktree list/, output: 'exit 0' },
        { name: 'worktree status', check: '[ "${1:-}" = status ] && [ "$PWD" = "$WORKTREE_PROBE_DIR" ]', probe: /git status/ },
        { name: 'main status', check: '[ "${1:-} ${2:-}" = "status --porcelain=v1" ] && [ "$PWD" = "$MAIN_PROBE_DIR" ]', probe: /git status/ },
        { name: 'status parse', check: '[ "${1:-}" = status ] && [ "$PWD" = "$WORKTREE_PROBE_DIR" ]', probe: /Unparseable git status/, output: 'printf "XY garbage\\000"; exit 0' },
        { name: 'ls-files', check: '[ "${1:-} ${2:-}" = "ls-files -v" ]', probe: /git ls-files -v/ },
        { name: 'ls-files parse', check: '[ "${1:-} ${2:-}" = "ls-files -v" ]', probe: /Unparseable git ls-files -v/, output: 'printf "bogus\\000"; exit 0' },
        { name: 'fetch', check: '[ "${1:-} ${2:-}" = "fetch origin" ] && [ "$PWD" = "$WORKTREE_PROBE_DIR" ]', probe: /git fetch origin/ },
        { name: 'branch read', check: '[ "${1:-} ${2:-}" = "rev-parse --symbolic-full-name" ]', probe: /git rev-parse --symbolic-full-name/ },
        { name: 'branch parse', check: '[ "${1:-} ${2:-}" = "rev-parse --symbolic-full-name" ]', probe: /Unparseable git rev-parse branch/, output: 'printf "bogus\\n"; exit 0' },
        { name: 'behind count', check: '[ "${1:-} ${2:-}" = "rev-list --count" ] && [ "$PWD" = "$WORKTREE_PROBE_DIR" ]', probe: /git rev-list --count/ },
        { name: 'behind count parse', check: '[ "${1:-} ${2:-}" = "rev-list --count" ] && [ "$PWD" = "$WORKTREE_PROBE_DIR" ]', probe: /Unparseable git rev-list behind count/, output: 'printf "bogus\\n"; exit 0' },
        { name: 'read-tree', check: '[ "${1:-}" = read-tree ]', probe: /git read-tree/ },
        { name: 'add', check: '[ "${4:-}" = add ]', probe: /git .*add -A/ },
        { name: 'write-tree', check: '[ "${1:-}" = write-tree ]', probe: /git write-tree/ },
        { name: 'write-tree parse', check: '[ "${1:-}" = write-tree ]', probe: /Unparseable git write-tree/, output: 'printf "bogus\\n"; exit 0' },
        { name: 'diff-tree', check: '[ "${1:-}" = diff-tree ]', probe: /git diff-tree/ },
        { name: 'diff-tree parse', check: '[ "${1:-}" = diff-tree ]', probe: /Unparseable git diff-tree/, output: 'printf "bogus\\000"; exit 0' },
        { name: 'diff-tree patch parse', check: '[ "${1:-}" = diff-tree ] && [ "${5:-}" = -p ]', probe: /Unparseable git diff-tree patch/, output: 'printf "bogus\\n"; exit 0' },
    ];

    for (const row of preMergeProbes) {
        void test(`AC-18: an open PR refuses before merge on ${row.name}`, async () => {
            await withShipTempDir('ship-pre-merge-probe-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id], { initialFiles: hook });
                makeCarry(f);
                const before = checkoutState(f.localDir);
                const worktree = checkoutState(f.worktreeDir);
                writeWorktreeShipGitShim(f, row.check, row.output ?? 'printf "%s\\n" "simulated probe failure" >&2; exit 1');
                const result = await ship(f, { WORKTREE_PROBE_DIR: f.worktreeDir, MAIN_PROBE_DIR: f.localDir });
                assertWorktreeShipRefused(f, before, result, row.probe);
                assert.deepEqual(checkoutState(f.worktreeDir), worktree);
                assert.ok(!fs.existsSync(path.join(dir, 'hook-ran')));
            });
        });
    }

    for (const [name, check, action, message] of [
        ['M tree id', '[ "${1:-} ${2:-} ${3:-} ${4:-}" = "ls-tree -z HEAD --" ]', 'exit 1', /git ls-tree -z HEAD/],
        ['W tree id', '[ "${1:-} ${2:-}" = "ls-tree -z" ] && [ "${3:-}" != HEAD ]', 'exit 1', /git ls-tree -z/],
        ['apply --check', '[ "${1:-} ${2:-}" = "apply --check" ]', 'exit 1', /git apply --check/],
        ['partial apply', '[ "${1:-} ${2:-}" = "apply --whitespace=nowarn" ]',
            `printf 'partial edit\\n' > "${handoff}"; printf 'partial addition\\n' > "${folder}/new.md"; exit 1`,
            /git apply --whitespace=nowarn[\s\S]*restored to the merged state/],
    ] as const) {
        void test(`AC-9/18: a post-merge ${name} failure leaves the main task folder at HEAD`, async () => {
            await withShipTempDir('ship-post-merge-probe-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id], {
                    initialFiles: { ...hook, [metrics]: METRICS_SKELETON },
                    taskFiles: { [fragment]: telemetryFragments(id)[fragment] },
                });
                makeCarry(f);
                writeRel(f.worktreeDir, `${folder}/new.md`, 'new carry file\n');
                preserveSibling(f);
                const worktree = checkoutState(f.worktreeDir);
                writeWorktreeShipGitShim(f, check, action);
                const stopped = await ship(f);
                assert.notEqual(stopped.status, 0);
                assert.match(stopped.stderr, message);
                assert.match(stopped.stderr, /after merging the PR[\s\S]*were not carried[\s\S]*merged path/);
                assert.match(readRel(dir, 'gh.log'), /pulls\/42\/merge/);
                assert.equal(gitIn(f.localDir, 'status', '--porcelain', '--', folder), '');
                assert.equal(readRel(f.localDir, fragment), telemetryFragments(id)[fragment]);
                assert.equal(readRel(f.localDir, metrics), METRICS_SKELETON + sibling);
                assert.deepEqual(checkoutState(f.worktreeDir), worktree);
                assert.ok(!fs.existsSync(path.join(dir, 'hook-ran')));
                assert.ok(!fs.existsSync(path.join(f.localDir, archive)));
                if (name === 'partial apply') {
                    const retry = await ship(f);
                    assert.equal(retry.status, 0, retry.stderr);
                    assert.doesNotMatch(readRel(f.localDir, `${archive}/handoff.md`), /partial edit|Carried handoff edit/);
                    assert.ok(!fs.existsSync(path.join(f.localDir, archive, 'new.md')));
                }
            });
        });
    }

    void test('AC-18: a merged-state patch-build failure warns and proceeds', async () => {
        await withShipTempDir('ship-merged-patch-probe-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], { merged: true });
            makeCarry(f);
            writeWorktreeShipGitShim(f, '[ "${1:-}" = write-tree ]', 'exit 1');
            const result = await ship(f);
            assert.equal(result.status, 0, result.stderr);
            assert.match(result.stderr, /Could not read the worktree's task-folder state[\s\S]*git write-tree[\s\S]*not archived/);
            assert.doesNotMatch(readRel(f.localDir, `${archive}/handoff.md`), /Carried handoff edit/);
            assertNoPrMergeInvoked(f.log);
        });
    });

    void test('R2: a pull failure after merge explains how to resume cleanup', async () => {
        await withShipTempDir('ship-post-merge-pull-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], { initialFiles: { ...hook, [metrics]: METRICS_SKELETON } });
            makeCarry(f);
            preserveSibling(f);
            const worktree = checkoutState(f.worktreeDir);
            writeWorktreeShipGitShim(f, '[ "$*" = "pull origin main" ]', 'printf "%s\\n" "failed post-merge pull" >&2; exit 1');
            const stopped = await ship(f);
            assert.notEqual(stopped.status, 0);
            assert.match(stopped.stderr, /PR merge succeeded[\s\S]*failed post-merge pull[\s\S]*were not carried[\s\S]*Re-running --ship takes the merged path/);
            assert.match(stopped.stderr, /local main must match origin\/main exactly/i);
            const forgeLog = readRel(dir, 'gh.log');
            assert.match(forgeLog, /pulls\/42\/merge/);
            assert.equal(readRel(f.localDir, metrics), METRICS_SKELETON + sibling);
            assert.deepEqual(checkoutState(f.worktreeDir), worktree);
            assert.ok(!fs.existsSync(path.join(dir, 'hook-ran')));
            assert.ok(!fs.existsSync(path.join(f.localDir, archive)));
            fs.unlinkSync(path.join(f.fakeTools, 'git'));
            const retry = await ship(f);
            assert.equal(retry.status, 0, retry.stderr);
            assert.doesNotMatch(readRel(dir, 'gh.log').slice(forgeLog.length), /pulls\/\d+\/merge\b/);
            assert.doesNotMatch(readRel(f.localDir, `${archive}/handoff.md`), /Carried handoff edit/);
        });
    });

    for (const syncBase of [true, false]) {
        void test(`C1: merged cleanup explains why the flag cannot bypass an ${syncBase ? 'ahead' : 'ahead and behind'} base`, async () => {
            await withShipTempDir('ship-merged-local-commits-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id], { merged: true, syncBase, pending: true });
                gitIn(f.localDir, 'commit', '--allow-empty', '-m', 'unpushed scaffold');
                const before = checkoutState(f.localDir);
                const localHead = gitIn(f.localDir, 'rev-parse', 'HEAD');
                const result = await run(f.localDir, [id, '--ship', '--allow-divergent-base'], f.fakeTools, f.env);
                assertWorktreeShipRefused(f, before, result, /before the gate[\s\S]*base equality check failed[\s\S]*1 commit\(s\) ahead of origin\/main/);
                assert.match(result.stderr, /local main must match origin\/main exactly[\s\S]*--allow-divergent-base does not apply/i);
                if (syncBase) assert.match(result.stderr, /Push or otherwise reconcile/);
                else {
                    assert.match(result.stderr, /1 commit\(s\) behind[\s\S]*canon task post-merge-sync main/);
                    assert.doesNotMatch(result.stderr, /Push or otherwise reconcile/);
                }
                assert.doesNotMatch(result.stderr, /git rebase|unresolved human_pending check/);
                assert.equal(gitIn(f.localDir, 'rev-parse', 'HEAD'), localHead);
            });
        });
    }

    void test('C1: run help documents the exact-base requirement for merged cleanup', () => {
        const result = spawnSync(process.execPath, [path.join(WORKTREE_ROOT, 'dist', 'cli', 'index.js'), 'run', '--help'], {
            cwd: WORKTREE_ROOT, encoding: 'utf8',
        });
        assert.equal(result.status, 0, result.stderr);
        const flagHelp = result.stdout.split(/^  --allow-divergent-base$/m)[1]?.split(/^  --ship\s/m)[0] ?? '';
        assert.match(flagHelp, /already merged[\s\S]*live worktree[\s\S]*base must match origin\/<base> exactly/);
    });

    void test('R1: committed-invalid worktree status can be repaired in place after merge', async () => {
        await withShipTempDir('ship-merged-invalid-commit-', async dir => {
            const mergedStatus = JSON.stringify({ ...makeHumanReviewStatus(id, `task/${id}`), worktree: true });
            const f = prepareWorktreeShipFixture(dir, [id], {
                merged: true, taskFiles: { [status]: '{invalid JSON\n' },
                mergedChanges: clone => writeRel(clone, status, mergedStatus),
            });
            const before = checkoutState(f.localDir);
            const worktree = checkoutState(f.worktreeDir);
            const result = await ship(f);
            assertWorktreeShipRefused(f, before, result, /status\.json is unusable[\s\S]*If the PR already merged, fix the worktree copy in place/);
            assert.deepEqual(checkoutState(f.worktreeDir), worktree);
            assert.match(result.stderr, /Fix the file and commit it if the PR has not merged/);
            writeRel(f.worktreeDir, status, mergedStatus);
            const retry = await ship(f);
            assert.equal(retry.status, 0, retry.stderr);
            assert.match(readRel(f.localDir, `${archive}/status.json`), /"human_review": \{\s*"status": "done"/);
        });
    });

    for (const [step, check] of [
        ['git fetch', '[ "${1:-} ${2:-}" = "fetch origin" ] && [ "${3:-}" = "+refs/heads/main:refs/remotes/origin/main" ]'],
        ['git rev-list --count', '[ "${1:-} ${2:-} ${3:-}" = "rev-list --count HEAD..origin/main" ]'],
        ['git pull --ff-only', '[ "${1:-} ${2:-}" = "pull --ff-only" ]'],
    ] as const) {
        void test(`AC-21: merged cleanup refuses before the gate when ${step} fails`, async () => {
            await withShipTempDir('ship-merged-sync-probe-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id], { merged: true, syncBase: false, pending: true });
                const before = checkoutState(f.localDir);
                writeWorktreeShipGitShim(f, check, 'printf "%s\\n" "failed sync probe" >&2; exit 1');
                const result = await ship(f);
                assertWorktreeShipRefused(f, before, result, /before the gate[\s\S]*failed sync probe/);
                assert.ok(result.stderr.includes(step));
                assert.doesNotMatch(result.stderr, /unresolved human_pending check/);
            });
        });
    }

    void test('AC-21: a mixed open and merged bundle must be shipped separately', async () => {
        await withShipTempDir('ship-mixed-pr-states-', async dir => {
            const ids = [id, 'secondary'];
            const f = prepareWorktreeShipFixture(dir, ids, { merged: true });
            const separate = addSecondaryWorktree(f);
            const originalGh = path.join(f.fakeTools, 'gh');
            fs.renameSync(originalGh, originalGh + '-original');
            writeExecutable(f.fakeTools, 'gh', [
                'case "$*" in',
                '  *state=open*head=*secondary*|*head=*secondary*state=open*)',
                '    printf "%s\\n" \'{"number":43,"state":"open","head":{"ref":"task/secondary"},"base":{"ref":"main"}}\'; exit 0 ;;',
                'esac',
                'exec "$0-original" "$@"',
            ]);
            const before = checkoutState(f.localDir);
            const worktrees = [checkoutState(f.worktreeDir), checkoutState(separate)];
            const result = await ship(f, {}, ids);
            assertWorktreeShipRefused(f, before, result, /ship-edits already merged[\s\S]*secondary have an open PR[\s\S]*Ship them separately/);
            assert.deepEqual([checkoutState(f.worktreeDir), checkoutState(separate)], worktrees);
        });
    });

    void test('AC-21: documented wrong-phase recovery updates the merged status with a live worktree', async () => {
        await withShipTempDir('ship merged-phase-recovery-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], {
                merged: true, syncBase: false,
                mergedChanges: clone => {
                    const data = JSON.parse(readRel(clone, status)) as { phases: Record<string, { status: string }> };
                    data.phases.code_review = { status: 'pending' };
                    data.phases.qa = { status: 'pending' };
                    writeRel(clone, status, JSON.stringify({ ...data, status: 'code_review' }));
                    writeRel(clone, `${folder}/review.md`, '# Code review\n\n## Verdict\n\n- [x] Approved\n');
                },
            });
            const originalWorktreeStatus = readRel(f.worktreeDir, status);
            const stopped = await ship(f);
            assert.notEqual(stopped.status, 0);
            assert.match(stopped.stderr, /requires tasks at human_review or complete[\s\S]*is at: code_review/);
            const main = fs.realpathSync(f.localDir);
            assert.ok(stopped.stderr.includes(path.join(main, status)));
            assert.ok(stopped.stderr.includes(`CANON_TASKS_DIR_OVERRIDE='${path.join(main, 'tasks')}' canon task phase ${id} code_review done`));
            assert.match(stopped.stderr, /verdict when required[\s\S]*re-run --ship/i);
            for (const args of [['code_review', 'done', 'approved'], ['qa', 'done']]) {
                const result = spawnSync(process.execPath, [
                    path.join(WORKTREE_ROOT, 'dist', 'cli', 'index.js'), 'task', 'phase', id, ...args,
                ], { cwd: f.localDir, env: { ...process.env, ...f.env, CANON_TASKS_DIR_OVERRIDE: path.join(f.localDir, 'tasks') }, encoding: 'utf8' });
                assert.equal(result.status, 0, result.stderr);
            }
            assert.equal(readRel(f.worktreeDir, status), originalWorktreeStatus);
            const result = await ship(f);
            assert.equal(result.status, 0, result.stderr);
            const saved = JSON.parse(readRel(f.localDir, `${archive}/status.json`)) as { phases: Record<string, { status: string }> };
            for (const phase of ['code_review', 'qa', 'human_review']) assert.equal(saved.phases[phase].status, 'done');
        });
    });
});

void test('B2: the pipeline checklist covers the first --pr and shipping an open PR', () => {
    const skill = readRel(WORKTREE_ROOT, '.claude/skills/canon-pipeline/SKILL.md');
    const checklist = skill.split('## Pre-flight checklist before `--pr` or `--ship`')[1] ?? '';
    assert.match(checklist, /^1\. Before `--pr`, commit or revert code edits outside the shipped task folders\./m);
    assert.match(checklist, /^2\. Before `--ship` with an open PR, commit and push code edits outside the shipped task folders, or revert them\./m);
});
