import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test, { describe } from 'node:test';
import { METRICS_SKELETON } from '../src/orchestrator/metrics.js';
import {
    WORKTREE_ROOT, assertNoPrMergeInvoked, assertWorktreeShipRefused, checkoutState, commitLocalShipBase, gitIn, gitRawIn,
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
const scaffoldSubject = 'task(other-task): commit artifacts pre-pipeline';
const siblingScaffold = { 'tasks/other-task/spec.md': '# New task\n' };
const mergedBaseHint = /contain origin\/main[\s\S]*canon scaffold or telemetry commits[\s\S]*git rebase --autostash origin\/main/;

type Fixture = ReturnType<typeof prepareWorktreeShipFixture>;

function makeCarry(f: Fixture): void {
    fs.appendFileSync(path.join(f.worktreeDir, handoff), '\nCarried handoff edit.\n');
}

function preserveSibling(f: Fixture): void {
    fs.appendFileSync(path.join(f.localDir, metrics), sibling);
}

function addSecondaryWorktree(f: Fixture, taskId = 'secondary'): string {
    const cwd = path.join(path.dirname(f.worktreeDir), taskId);
    const branch = `task/${taskId}`;
    const statusFile = `tasks/${taskId}/status.json`;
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
            assert.match(denied.stderr, /These task-folder edits in the live worktree[\s\S]*handoff\.md[\s\S]*status\.json/);
            assert.match(denied.stderr, /copy the listed files from the worktree into the same paths in the main checkout/i);
            assert.ok(fs.existsSync(f.worktreeDir));
            gitIn(f.worktreeDir, 'checkout', '--', handoff, status);
            const gateDenied = await ship(f);
            assert.notEqual(gateDenied.status, 0);
            assert.match(gateDenied.stderr, /unresolved human_pending check[\s\S]*merged check/);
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
            assert.match(stopped.stderr, mergedBaseHint);
            assert.doesNotMatch(stopped.stderr, /--allow-divergent-base|post-merge-sync/);
            assert.equal(gitIn(f.localDir, 'status', '--porcelain', '--', folder), '');
            assert.match(readRel(f.localDir, done), /Base updated done/);
            assert.equal(readRel(f.localDir, fragment), telemetryFragments(id)[fragment]);
            assert.equal(readRel(f.localDir, metrics), METRICS_SKELETON + sibling);
            assert.deepEqual(checkoutState(f.worktreeDir), worktree);
            assert.equal(readRel(f.worktreeDir, handoff), original);
            assert.ok(!fs.existsSync(path.join(dir, 'hook-ran')));
            assert.ok(!fs.existsSync(path.join(f.localDir, archive)));
            const retry = await ship(f);
            assert.notEqual(retry.status, 0, retry.stderr);
            assert.match(retry.stderr, /These task-folder edits in the live worktree[\s\S]*handoff\.md/);
            assert.ok(fs.existsSync(f.worktreeDir));
            assert.match(readRel(f.worktreeDir, handoff), /Carried handoff edit/);
            assert.ok(!fs.existsSync(path.join(f.localDir, archive)));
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

    for (const config of [null, ['pull.rebase', 'true'], ['branch.main.rebase', 'true']] as const) {
        const name = config
            ? `AC-2: main task dirt is archived with ${config[0]} configured`
            : 'AC-8: main task dirt is archived for a clean worktree';
        void test(name, async () => {
            await withShipTempDir('ship-main-clean-worktree-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id], { syncBase: true });
                if (config) gitIn(f.localDir, 'config', config[0], config[1]);
                assert.equal(gitIn(f.worktreeDir, 'status', '--porcelain', '--', folder), '');
                fs.appendFileSync(path.join(f.localDir, handoff), '\nMain checkout edit.\n');
                const result = await ship(f);
                assert.equal(result.status, 0, result.stderr);
                assert.doesNotMatch(result.stderr, /--ship stopped after the PR merge succeeded/);
                assert.match(readRel(f.localDir, `${archive}/handoff.md`), /Main checkout edit/);
            });
        });
    }

    void test('A-1 (red-first): merge autostash cannot hide a conflicted post-merge pull', async () => {
        await withShipTempDir('ship-no-autostash-conflict-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id]);
            gitIn(f.localDir, 'config', 'pull.rebase', 'true');
            gitIn(f.localDir, 'config', 'merge.autostash', 'true');
            gitIn(f.localDir, 'config', 'rebase.autostash', 'false');
            const localStatus = readRel(f.localDir, status);
            const dirtyStatus = localStatus.replace('"status": "spec"', '"status": "complete"');
            assert.notEqual(dirtyStatus, localStatus);
            writeRel(f.localDir, status, dirtyStatus);

            const result = await ship(f);

            assert.notEqual(result.status, 0,
                `unexpected pull success; stash=${gitIn(f.localDir, 'stash', 'list')}; status=${gitRawIn(f.localDir, 'status', '--porcelain=v1', '-uall')}\n${result.stdout}\n${result.stderr}`);
            assert.match(result.stderr, /--ship stopped after the PR merge succeeded/);
            assert.match(result.stderr, /git pull --no-rebase --ff-only --no-autostash origin main failed/);
            assert.equal(gitIn(f.localDir, 'stash', 'list'), '', 'pull must not create an autostash entry');
            assert.doesNotMatch(gitRawIn(f.localDir, 'status', '--porcelain=v1', '-uall'), /^UU /m);
        });
    });

    void test('A-2 (red-first): merged retry stops before losing worktree-only task edits', async () => {
        await withShipTempDir('ship-retry-worktree-edit-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id]);
            const worktreeOnlyEdit = `${readRel(f.worktreeDir, handoff)}\nWorktree-only handoff edit.\n`;
            writeRel(f.worktreeDir, handoff, worktreeOnlyEdit);
            commitLocalShipBase(f, scaffoldSubject, siblingScaffold);

            const first = await run(f.localDir, [id, '--ship', '--allow-divergent-base'], f.fakeTools, f.env);
            assert.notEqual(first.status, 0);
            assert.match(first.stderr, /--ship stopped after the PR merge succeeded/);
            assert.match(first.stderr, /git rebase --autostash origin\/main/);
            assert.doesNotMatch(first.stderr, /worktree-only handoff edit/i);
            assert.ok(fs.existsSync(f.worktreeDir));
            assert.equal(readRel(f.worktreeDir, handoff), worktreeOnlyEdit);
            assert.ok(!fs.existsSync(path.join(f.localDir, archive)));

            gitIn(f.localDir, 'rebase', '--autostash', 'origin/main');
            const retry = await ship(f);
            const archiveHasEdit = fs.existsSync(path.join(f.localDir, archive, 'handoff.md')) &&
                readRel(f.localDir, `${archive}/handoff.md`).includes('Worktree-only handoff edit.');
            const worktreeStillExists = fs.existsSync(f.worktreeDir);
            const worktreeStillHasEdit = worktreeStillExists && readRel(f.worktreeDir, handoff).includes('Worktree-only handoff edit.');
            assert.notEqual(retry.status, 0,
                `retry exited ${retry.status}; archive has edit=${archiveHasEdit}; worktree exists=${worktreeStillExists}; worktree has edit=${worktreeStillHasEdit}\n${retry.stderr}`);
            assert.match(retry.stderr, /These task-folder edits in the live worktree[\s\S]*tasks\/ship-edits\/handoff\.md/);
            assert.match(retry.stderr, /copy the listed files from the worktree into the same paths in the main checkout/i);
            assert.match(retry.stderr, /git -C .* checkout HEAD -- tasks\/ship-edits\/handoff\.md/);
            assert.ok(worktreeStillExists);
            assert.ok(worktreeStillHasEdit);
            assert.ok(!fs.existsSync(path.join(f.localDir, archive)));

            writeRel(f.localDir, handoff, readRel(f.worktreeDir, handoff));
            const completed = await ship(f);
            assert.equal(completed.status, 0, completed.stderr);
            assert.match(readRel(f.localDir, `${archive}/handoff.md`), /Worktree-only handoff edit\./);
        });
    });

    void test('AC-3: divergent base with merge config stops after merge without reconciling', async () => {
        await withShipTempDir('ship-diverged-base-pull-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id]);
            const localTip = commitLocalShipBase(f, 'local-only base commit', { 'local-only.txt': 'private\n' });
            gitIn(f.localDir, 'config', 'pull.rebase', 'false');
            const remoteBefore = gitIn(f.originDir, 'rev-parse', 'main');
            const stopped = await run(f.localDir, [id, '--ship', '--allow-divergent-base'], f.fakeTools, f.env);
            assert.equal(gitIn(f.localDir, 'rev-parse', 'main'), localTip, 'the pull must not create a local merge or rebase');
            assert.notEqual(stopped.status, 0);
            assert.match(stopped.stderr, /--ship stopped after the PR merge succeeded/);
            assert.match(stopped.stderr, /git pull --no-rebase --ff-only --no-autostash origin main/);
            assert.match(stopped.stderr, /git rebase --autostash origin\/main/);
            assert.equal(gitIn(f.originDir, 'rev-parse', 'main'), remoteBefore);
            assert.equal(gitIn(f.originDir, 'rev-list', '--parents', '-n', '1', 'main').split(' ').length, 2);
            assert.throws(() => gitIn(f.originDir, 'merge-base', '--is-ancestor', localTip, 'main'));
        });
    });

    void test('AC-4: merged cleanup fast-forwards with rebase configured and archives accepted dirt', async () => {
        await withShipTempDir('ship-merged-pull-dirty-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], { merged: true, syncBase: false });
            gitIn(f.localDir, 'config', 'pull.rebase', 'true');
            fs.appendFileSync(path.join(f.localDir, handoff), '\nAccepted main checkout edit.\n');
            const result = await ship(f);
            assert.equal(result.status, 0, result.stderr);
            assert.equal(gitIn(f.localDir, 'rev-parse', 'HEAD'), gitIn(f.originDir, 'rev-parse', 'main'));
            assert.match(readRel(f.localDir, `${archive}/handoff.md`), /Accepted main checkout edit/);
        });
    });

    for (const flag of ['--assume-unchanged', '--skip-worktree']) {
        void test(`B2: open carry refuses a hidden main task edit (${flag})`, async () => {
            await withShipTempDir('ship-hidden-main-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id], { syncBase: true });
                const dirty = readRel(f.localDir, done) + '\nMain-only edit.\n';
                gitIn(f.localDir, 'update-index', flag, '--', done);
                writeRel(f.localDir, done, dirty);
                assert.equal(gitRawIn(f.localDir, 'status', '--porcelain', '--', done), '');
                makeCarry(f);
                const before = checkoutState(f.localDir);
                const beforeWorktree = checkoutState(f.worktreeDir);
                const result = await ship(f);
                assertWorktreeShipRefused(f, before, result, /main checkout has uncommitted task-folder changes[\s\S]*done\.md/);
                assert.equal(readRel(f.localDir, done), dirty);
                assert.match(readRel(f.worktreeDir, handoff), /Carried handoff edit/);
                assert.deepEqual(checkoutState(f.worktreeDir), beforeWorktree);
            });
        });
    }

    for (const merged of [false, true]) {
        void test(`${merged ? 'R4: merged cleanup warns about' : 'B2: open carry refuses'} a differing ignored main file`, async () => {
            await withShipTempDir('ship-ignored-main-', async dir => {
                const log = `${folder}/run.log`;
                const f = prepareWorktreeShipFixture(dir, [id], {
                    merged, syncBase: true, taskFiles: { [`${folder}/.gitignore`]: '*.log\n' },
                });
                writeRel(f.localDir, log, 'main copy\n');
                writeRel(f.worktreeDir, log, 'task copy\n');
                gitIn(f.worktreeDir, 'add', '-f', '--', log);
                assert.equal(gitRawIn(f.localDir, 'status', '--porcelain', '--', log), '');
                const before = checkoutState(f.localDir);
                const result = await ship(f);
                if (merged) {
                    assert.equal(result.status, 0, result.stderr);
                    assert.match(result.stderr, /ignored main-checkout copies are excluded from the archive commit[\s\S]*run\.log/);
                    assert.equal(gitIn(f.originDir, 'ls-tree', 'main', '--', `${archive}/run.log`), '');
                    assert.equal(readRel(f.localDir, `${archive}/run.log`), 'main copy\n');
                    assertNoPrMergeInvoked(f.log);
                } else {
                    assertWorktreeShipRefused(f, before, result, /main checkout has uncommitted task-folder changes[\s\S]*run\.log/);
                    assert.equal(readRel(f.localDir, log), 'main copy\n');
                    assert.equal(readRel(f.worktreeDir, log), 'task copy\n');
                }
            });
        });
    }

    void test('A-2: merged cleanup stops for an ignored worktree addition with no main copy', async () => {
        await withShipTempDir('ship-ignored-absent-', async dir => {
            const log = `${folder}/run.log`;
            const f = prepareWorktreeShipFixture(dir, [id], {
                merged: true, syncBase: true, taskFiles: { [`${folder}/.gitignore`]: '*.log\n' },
            });
            writeRel(f.worktreeDir, log, 'task copy\n');
            gitIn(f.worktreeDir, 'add', '-f', '--', log);
            assert.ok(!fs.existsSync(path.join(f.localDir, log)));
            const result = await ship(f);
            assert.notEqual(result.status, 0, result.stderr);
            assert.match(result.stderr, /--ship stopped before archive and worktree teardown[\s\S]*run\.log/);
            assert.equal(readRel(f.worktreeDir, log), 'task copy\n');
            assert.ok(!fs.existsSync(path.join(f.localDir, archive)));
            assertNoPrMergeInvoked(f.log);
        });
    });

    void test('B2: open carry accepts a matching ignored main file', async () => {
        await withShipTempDir('ship-identical-main-', async dir => {
            const log = `${folder}/run.log`;
            const f = prepareWorktreeShipFixture(dir, [id], {
                syncBase: true, taskFiles: { [`${folder}/.gitignore`]: '*.log\n' },
            });
            writeRel(f.localDir, log, 'same copy\n');
            writeRel(f.worktreeDir, log, 'same copy\n');
            gitIn(f.worktreeDir, 'add', '-f', '--', log);
            makeCarry(f);
            const result = await ship(f);
            assert.equal(result.status, 0, result.stderr);
            assert.equal(gitRawIn(f.originDir, 'show', `main:${archive}/run.log`), 'same copy\n');
            assert.match(readRel(f.localDir, `${archive}/handoff.md`), /Carried handoff edit/);
        });
    });

    for (const hasCarry of [false, true]) {
        void test(`AC-9/17: proof failure restores sibling telemetry ${hasCarry ? 'with' : 'without'} a carry`, async () => {
            await withShipTempDir('ship-proof-retry-', async dir => {
                const carriedLog = `${folder}/carried.log`;
                const f = prepareWorktreeShipFixture(dir, [id], {
                    initialFiles: { [metrics]: METRICS_SKELETON },
                    taskFiles: { [`${folder}/.gitignore`]: '*.log\n' },
                });
                if (hasCarry) {
                    makeCarry(f);
                    writeRel(f.worktreeDir, carriedLog, 'tracked in the worktree\n');
                    gitIn(f.worktreeDir, 'add', '-f', '--', carriedLog);
                }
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
                if (hasCarry) assert.equal(readRel(f.localDir, carriedLog), 'tracked in the worktree\n');
                fs.unlinkSync(path.join(f.fakeTools, 'git'));
                const retry = await ship(f);
                assert.equal(retry.status, 0, retry.stderr);
                assert.doesNotMatch(retry.stderr, /not archived/);
                assert.equal(readRel(f.localDir, metrics), METRICS_SKELETON + sibling);
                assert.equal(/Carried handoff edit/.test(readRel(f.localDir, `${archive}/handoff.md`)), hasCarry);
                if (hasCarry) {
                    assert.equal(gitRawIn(f.originDir, 'show', `refs/heads/main:${archive}/carried.log`), 'tracked in the worktree\n');
                }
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
            assert.match(stopped.stderr, /worktree task-folder edits were not carried/i);
            assert.match(stopped.stderr, mergedBaseHint);
            assert.doesNotMatch(stopped.stderr, /canon run ship-edits secondary --ship/);
            assert.deepEqual([checkoutState(f.localDir), checkoutState(f.worktreeDir), checkoutState(secondary)], before);
            assert.equal(readRel(f.localDir, metrics), METRICS_SKELETON + sibling);
            assert.ok(!fs.existsSync(path.join(dir, 'hook-ran')));
            const mergeLog = readRel(dir, 'gh.log');
            assert.match(mergeLog, /pulls\/42\/merge[\s\S]*pulls\/43\/merge/);
            const guardedRetry = await ship(f);
            assert.notEqual(guardedRetry.status, 0, guardedRetry.stderr);
            assert.match(guardedRetry.stderr, /These task-folder edits in the live worktree[\s\S]*handoff\.md/);
            assert.ok(fs.existsSync(f.worktreeDir));
            assert.ok(!fs.existsSync(path.join(f.localDir, archive)));
            writeRel(f.localDir, handoff, readRel(f.worktreeDir, handoff));
            const retry = await ship(f);
            assert.equal(retry.status, 0, retry.stderr);
            assert.doesNotMatch(readRel(dir, 'gh.log').slice(mergeLog.length), /pulls\/\d+\/merge\b/);
            assert.match(readRel(f.localDir, `${archive}/handoff.md`), /Carried handoff edit/);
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

    void test('AC-23: partial-bundle retry includes previously merged and unproven tasks', async () => {
        await withShipTempDir('ship-four-task-bundle-', async dir => {
            const scaffoldFiles: Record<string, string> = {};
            for (const taskId of ['c', 'd']) {
                scaffoldFiles[`tasks/${taskId}/status.json`] = JSON.stringify(makeHumanReviewStatus(taskId, `task/${taskId}`));
                scaffoldFiles[`tasks/${taskId}/handoff.md`] = '# Handoff\n\n## Validation Outcomes\n\n| Check | Result | Notes |\n|---|---|---|\n| lint | Pass | ok |\n';
                scaffoldFiles[`tasks/${taskId}/done.md`] = '# Done\n\n## Follow-ups\n\nNone.\n';
            }
            const f = prepareWorktreeShipFixture(dir, ['a', 'b'], {
                scaffoldFiles,
                beforeMerge: ({ localDir, originDir }) => {
                    const cCheckout = path.join(dir, 'prepare-c');
                    gitIn(localDir, 'worktree', 'add', '-b', 'task/c', cCheckout, 'main');
                    writeRel(cCheckout, 'tasks/c/done.md', '# C merged\n\n## Follow-ups\n\nNone.\n');
                    gitIn(cCheckout, 'commit', '-am', 'finish c');
                    gitIn(cCheckout, 'push', 'origin', 'task/c');
                    const cMerge = gitIn(originDir, '-c', 'user.email=test@example.com', '-c', 'user.name=Test User',
                        'commit-tree', 'task/c^{tree}', '-p', 'refs/heads/main', '-m', 'squash c externally');
                    gitIn(originDir, 'update-ref', 'refs/heads/main', cMerge);
                    gitIn(originDir, 'update-ref', '-d', 'refs/heads/task/c');
                    gitIn(localDir, 'worktree', 'remove', cCheckout);
                    gitIn(localDir, 'branch', 'task/d', 'main');
                    gitIn(localDir, 'push', 'origin', 'task/d');
                },
            });
            const bCheckout = addSecondaryWorktree(f, 'b');
            const listing = (taskId: string, number: number, state: string, mergedAt: string | null) =>
                JSON.stringify({ number, state, merged_at: mergedAt, head: { ref: `task/${taskId}` }, base: { ref: 'main' } });
            const cHead = gitIn(f.localDir, 'rev-parse', 'task/c');
            fs.renameSync(path.join(f.fakeTools, 'gh'), path.join(f.fakeTools, 'gh-original'));
            writeExecutable(f.fakeTools, 'gh', [
                'case "$*" in',
                `  *state=open*head=*task/b*) printf '%s\\n' '${listing('b', 43, 'open', null)}'; exit 0 ;;`,
                `  *state=closed*head=*task/c*) printf '%s\\n' '${listing('c', 44, 'closed', '2026-01-01')}'; exit 0 ;;`,
                `  *state=closed*head=*task/d*) printf '%s\\n' '${listing('d', 45, 'closed', null)}'; exit 0 ;;`,
                '  *PUT*pulls/43/merge*) printf "%s\\n" "$*" >> "$FAKE_GH_LOG"; printf "b merge denied\\n" >&2; exit 1 ;;',
                '  *pulls/43*) printf \'{"state":"open"}\\n\'; exit 0 ;;',
                `  *pulls/44*) printf '%s\\n' '{"state":"closed","merged_at":"2026-01-01","base":{"ref":"main"},"head":{"sha":"${cHead}"}}'; exit 0 ;;`,
                'esac',
                'exec "$0-original" "$@"',
            ]);
            writeRel(f.worktreeDir, 'tasks/a/handoff.md', '# Worktree-only edit\n\n## Validation Outcomes\n\n| Check | Result | Notes |\n|---|---|---|\n| lint | Pass | ok |\n');
            const stopped = await ship(f, {}, ['a', 'b', 'c', 'd']);
            assert.notEqual(stopped.status, 0);
            assert.match(stopped.stderr, /Failed to merge PR #43: b merge denied/);
            const mergeLog = readRel(dir, 'gh.log');
            assert.match(mergeLog, /pulls\/42\/merge[\s\S]*pulls\/43\/merge/);
            assert.match(stopped.stderr, /Merged before this run: c[\s\S]*`canon run a c --ship`/);
            assert.match(stopped.stderr, /Still open: b[\s\S]*`canon run b --ship`/);
            assert.match(stopped.stderr, /Merge not proven: d[\s\S]*`canon run d --ship`/);
            assert.doesNotMatch(stopped.stderr, /`canon run a(?: b(?: c d)?| c d)? --ship`/);

            const guardedCleanup = await ship(f, {}, ['a', 'c']);
            assert.notEqual(guardedCleanup.status, 0, guardedCleanup.stderr);
            assert.match(guardedCleanup.stderr, /These task-folder edits in the live worktree[\s\S]*tasks\/a\/handoff\.md/);
            assert.ok(fs.existsSync(f.worktreeDir));
            assert.ok(!fs.existsSync(path.join(f.localDir, 'tasks/_archive/a')));
            writeRel(f.localDir, 'tasks/a/handoff.md', readRel(f.worktreeDir, 'tasks/a/handoff.md'));
            const cleanup = await ship(f, {}, ['a', 'c']);
            assert.equal(cleanup.status, 0, cleanup.stderr);
            assert.doesNotMatch(readRel(dir, 'gh.log').slice(mergeLog.length), /pulls\/\d+\/merge\b/);
            assert.match(readRel(f.localDir, 'tasks/_archive/a/handoff.md'), /Worktree-only edit/);
            assert.match(readRel(f.localDir, 'tasks/_archive/c/done.md'), /C merged/);
            assert.ok(fs.existsSync(bCheckout));
            assert.ok(fs.existsSync(path.join(f.localDir, 'tasks/d/status.json')));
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
        { name: 'add', check: '[ "${3:-} ${4:-}" = "add -A" ]', probe: /git .*add -A/ },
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
                    assert.notEqual(retry.status, 0, retry.stderr);
                    assert.match(retry.stderr, /These task-folder edits in the live worktree[\s\S]*handoff\.md[\s\S]*new\.md/);
                    assert.ok(fs.existsSync(f.worktreeDir));
                    assert.ok(!fs.existsSync(path.join(f.localDir, archive)));
                }
            });
        });
    }

    void test('AC-18: a merged-state patch-build failure stops before archive and teardown', async () => {
        await withShipTempDir('ship-merged-patch-probe-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], { merged: true });
            makeCarry(f);
            writeWorktreeShipGitShim(f, '[ "${1:-}" = write-tree ]', `touch "${path.join(dir, 'write-tree-shim-fired')}"; exit 1`);
            const result = await ship(f);
            assert.notEqual(result.status, 0, result.stderr);
            assert.ok(fs.existsSync(path.join(dir, 'write-tree-shim-fired')));
            assert.match(result.stderr, /--ship stopped before archive and worktree teardown: could not read the worktree's task-folder state[\s\S]*git write-tree[\s\S]*git worktree remove --force/);
            assert.ok(fs.existsSync(f.worktreeDir));
            assert.match(readRel(f.worktreeDir, handoff), /Carried handoff edit/);
            assert.ok(!fs.existsSync(path.join(f.localDir, archive)));
            assertNoPrMergeInvoked(f.log);
        });
    });

    void test('R2: a pull failure after merge explains how to resume cleanup', async () => {
        await withShipTempDir('ship-post-merge-pull-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], { initialFiles: { ...hook, [metrics]: METRICS_SKELETON } });
            preserveSibling(f);
            const worktree = checkoutState(f.worktreeDir);
            writeWorktreeShipGitShim(f, '[ "$*" = "pull --no-rebase --ff-only --no-autostash origin main" ]', `printf "%s\\n" "failed post-merge pull" >&2; touch "${path.join(dir, 'pull-shim-fired')}"; exit 1`);
            const stopped = await ship(f);
            assert.notEqual(stopped.status, 0);
            assert.ok(fs.existsSync(path.join(dir, 'pull-shim-fired')), 'the pull failure shim must fire');
            assert.match(stopped.stderr, /PR merge succeeded[\s\S]*failed post-merge pull[\s\S]*resume cleanup with `canon run ship-edits --ship`/);
            assert.match(stopped.stderr, mergedBaseHint);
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

    for (const flags of [[], ['--allow-divergent-base']]) {
        void test(`AC-22(a,d): merged cleanup archives and publishes a sibling scaffold ${flags.length ? 'with' : 'without'} the flag`, async () => {
            await withShipTempDir('ship-merged-scaffold-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id], {
                    merged: true, initialFiles: { main: 'tracked file with the base branch name\n' },
                });
                const mergedHandoff = readRel(f.localDir, handoff);
                const scaffold = commitLocalShipBase(f, scaffoldSubject, siblingScaffold);
                const result = await run(f.localDir, [id, '--ship', ...flags], f.fakeTools, f.env);
                assert.equal(result.status, 0, result.stderr);
                assert.doesNotMatch(result.stderr, /not archived[\s\S]*handoff\.md/);
                assert.equal(readRel(f.localDir, `${archive}/handoff.md`), mergedHandoff);
                assert.equal(gitRawIn(f.originDir, 'show', 'refs/heads/main:main'), 'tracked file with the base branch name\n');
                for (const cwd of [f.localDir, f.originDir]) {
                    assert.doesNotThrow(() => gitIn(cwd, 'merge-base', '--is-ancestor', scaffold, 'refs/heads/main'));
                }
                assert.equal(gitIn(f.originDir, 'log', '-1', '--format=%s', 'main'), `chore: archive ${id}`);
                assertNoPrMergeInvoked(f.log);
            });
        });
    }

    void test('AC-22(b): a diverged base can rebase its scaffold with preserved telemetry and ship', async () => {
        await withShipTempDir('ship-rebase-scaffold-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], {
                merged: true, syncBase: false,
                initialFiles: { [metrics]: METRICS_SKELETON },
                taskFiles: { 'src/merged-code.ts': 'export const landed = true;\n' },
            });
            commitLocalShipBase(f, scaffoldSubject, siblingScaffold);
            preserveSibling(f);
            const before = checkoutState(f.localDir);
            const remote = gitIn(f.originDir, 'rev-parse', 'main');
            const stopped = await ship(f);
            assertWorktreeShipRefused(f, before, stopped,
                /before the gate[\s\S]*local-only commit[\s\S]*missing .*from origin\/main[\s\S]*git rebase --autostash origin\/main/);
            assert.doesNotMatch(stopped.stderr, /post-merge-sync|--allow-divergent-base/);
            assert.equal(gitIn(f.originDir, 'rev-parse', 'main'), remote);
            assert.equal(readRel(f.localDir, metrics), METRICS_SKELETON + sibling);
            gitIn(f.localDir, 'rebase', '--autostash', 'origin/main');
            assert.equal(readRel(f.localDir, metrics), METRICS_SKELETON + sibling);
            const shipped = await ship(f);
            assert.equal(shipped.status, 0, shipped.stderr);
            assert.equal(readRel(f.localDir, metrics), METRICS_SKELETON + sibling);
            assert.equal(gitIn(f.originDir, 'log', '-2', '--format=%s', 'main'), `chore: archive ${id}\n${scaffoldSubject}`);
        });
    });

    for (const variant of ['shipped handoff edit', 'rename out of shipped folder', 'ordinary commit'] as const) {
        void test(`AC-22(c): merged cleanup refuses a local-only ${variant}`, async () => {
            await withShipTempDir('ship-unsafe-ahead-base-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id], { merged: true, pending: true });
                const sha = variant === 'ordinary commit'
                    ? commitLocalShipBase(f, 'business code', { 'src/example.ts': 'export const localOnly = true;\n' })
                    : variant === 'shipped handoff edit'
                        ? commitLocalShipBase(f, scaffoldSubject, { [handoff]: '# Local handoff\n' })
                        : commitLocalShipBase(f, scaffoldSubject, {}, [handoff, 'tasks/other-task/handoff.md']);
                const before = checkoutState(f.localDir);
                const remote = gitIn(f.originDir, 'rev-parse', 'main');
                const stopped = await ship(f);
                assertWorktreeShipRefused(f, before, stopped, /before the gate[\s\S]*Push those commits or rebase them off/);
                if (variant === 'ordinary commit') {
                    assert.match(stopped.stderr, /subject is not a canon scaffold subject/);
                    assert.ok(stopped.stderr.includes(`${sha.slice(0, 7)} business code`));
                } else {
                    assert.match(stopped.stderr, /shipped task folders[\s\S]*tasks\/ship-edits\/handoff\.md/);
                }
                assert.doesNotMatch(stopped.stderr, /--allow-divergent-base|unresolved human_pending check/);
                assert.equal(gitIn(f.originDir, 'rev-parse', 'main'), remote);
                assert.equal(gitIn(f.localDir, 'rev-parse', 'HEAD'), sha);
            });
        });
    }

    void test('AC-22(e): a failed path comparison refuses merged cleanup before the gate', async () => {
        await withShipTempDir('ship-ahead-diff-fail-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], { merged: true, pending: true });
            commitLocalShipBase(f, scaffoldSubject, siblingScaffold);
            const before = checkoutState(f.localDir);
            writeWorktreeShipGitShim(f, '[ "${1:-} ${2:-}" = "diff --no-renames" ]', 'printf "diff probe failed\\n" >&2; exit 1');
            const result = await ship(f);
            assertWorktreeShipRefused(f, before, result, /before the gate[\s\S]*git diff --no-renames[\s\S]*diff probe failed/);
            assert.doesNotMatch(result.stderr, /unresolved human_pending check|--allow-divergent-base/);
        });
    });

    void test('AC-24: run help describes merged cleanup admission and the diverged-base remedy', () => {
        const result = spawnSync(process.execPath, [path.join(WORKTREE_ROOT, 'dist', 'cli', 'index.js'), 'run', '--help'], {
            cwd: WORKTREE_ROOT, encoding: 'utf8',
        });
        assert.equal(result.status, 0, result.stderr);
        const flagHelp = result.stdout.split(/^  --allow-divergent-base$/m)[1]?.split(/^  --ship\s/m)[0] ?? '';
        assert.match(flagHelp, /already merged[\s\S]*live worktree[\s\S]*contain origin\/<base>[\s\S]*canon scaffold or telemetry commits[\s\S]*shipped task folders/);
        assert.match(flagHelp, /git rebase --autostash origin\/<base>/);
        assert.doesNotMatch(flagHelp, /must match origin|post-merge-sync/);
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
        ['git pull --no-rebase --ff-only --no-autostash', '[ "${1:-} ${2:-} ${3:-} ${4:-} ${5:-} ${6:-}" = "pull --no-rebase --ff-only --no-autostash origin main" ]'],
    ] as const) {
        void test(`AC-21: merged cleanup refuses before the gate when ${step} fails`, async () => {
            await withShipTempDir('ship-merged-sync-probe-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id], { merged: true, syncBase: false, pending: true });
                const before = checkoutState(f.localDir);
                writeWorktreeShipGitShim(f, check, `printf "%s\\n" "failed sync probe" >&2; touch "${path.join(dir, 'failure-shim-fired')}"; exit 1`);
                const result = await ship(f);
                assertWorktreeShipRefused(f, before, result, /before the gate[\s\S]*failed sync probe/);
                assert.ok(fs.existsSync(path.join(dir, 'failure-shim-fired')), 'the git failure shim must fire');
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
