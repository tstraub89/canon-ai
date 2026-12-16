import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';

import {
    MD_LOADER, TSX_LOADER, WORKTREE_ROOT, advanceBranchOnOrigin, assertNoPrMergeInvoked, assertWorktreeShipRefused, checkoutState, gitIn, gitRawIn,
    prepareShipFixture, prepareWorktreeShipFixture, readRel, useWorktreeShipTestRunner, withShipTempDir, withTempDir, writeExecutable, writeRel, writeWorktreeShipGitShim,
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

function resolveCheck(f: Fixture): void {
    writeRel(f.worktreeDir, handoff, readRel(f.worktreeDir, handoff).replace('human_pending', 'Pass'));
}

function editHandoff(f: Fixture): void {
    fs.appendFileSync(path.join(f.worktreeDir, handoff), '\nWorktree-only edit.\n');
}

void describe('ship worktree carry and recovery', { concurrency: 4 }, () => {
    const run = useWorktreeShipTestRunner();
    const ship = (f: Fixture, env: Record<string, string> = {}, ids = [id]) =>
        run(f.localDir, [...ids, '--ship'], f.fakeTools, { ...f.env, ...env });

    void test('red-first AC-1: archives a resolved worktree check', async () => {
        await withShipTempDir('ship-edits-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], { pending: true });
            resolveCheck(f);
            const pushLog = watchTaskBranchPush(f, dir);
            const result = await ship(f);
            assert.equal(result.status, 0, result.stderr);
            assert.match(readRel(f.localDir, `${archive}/handoff.md`), /manual check \| Pass/);
            assert.ok(!fs.existsSync(pushLog), 'ship must not push the task ref');
            const requests = readRel(dir, 'gh.log').split('\n').filter(line => /pulls\/42\/merge\b/.test(line));
            assert.deepEqual(requests, ['api -X PUT repos/{owner}/{repo}/pulls/42/merge -f merge_method=squash']);
        });
    });

    for (const rel of ['README.md', 'untracked.txt', otherTask]) {
        void test(`red-first AC-6: refuses uncommitted code at ${rel}`, async () => {
            await withShipTempDir('ship-code-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id], { initialFiles: { [otherTask]: 'other original\n' } });
                const before = checkoutState(f.localDir);
                writeRel(f.worktreeDir, rel, 'uncommitted code\n');
                const worktree = checkoutState(f.worktreeDir);
                const pushLog = watchTaskBranchPush(f, dir);
                const result = await ship(f);
                assertWorktreeShipRefused(f, before, result, /not part of the PR[\s\S]*Commit and push[\s\S]*or revert/);
                assert.ok(result.stderr.includes(rel));
                assert.deepEqual(checkoutState(f.worktreeDir), worktree);
                assert.ok(!fs.existsSync(pushLog));
                assert.equal(readRel(f.worktreeDir, rel), 'uncommitted code\n');
                assert.equal(gitIn(f.originDir, 'rev-parse', f.branch), f.tip);
            });
        });
    }

    for (const mismatch of ['behind', 'detached', 'other', 'other and dirty'] as const) {
        void test(`red-first AC-7: refuses a ${mismatch} worktree`, async () => {
            await withShipTempDir('ship-tip-', async dir => {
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
                const worktree = checkoutState(f.worktreeDir);
                const result = await ship(f);
                const reason = mismatch === 'behind' ? /behind origin[\s\S]*pull --ff-only origin/ :
                    mismatch === 'detached' ? /detached HEAD[\s\S]*checkout task\/ship-edits/ :
                        /other-branch[\s\S]*checkout task\/ship-edits/;
                assertWorktreeShipRefused(f, before, result, reason);
                assert.deepEqual(checkoutState(f.worktreeDir), worktree);
                if (mismatch === 'other and dirty') {
                    assert.match(result.stderr, /not part of the PR[\s\S]*README.md/);
                    assert.equal(Array.from(result.stderr.matchAll(/^❌ --ship aborted/gm)).length, 1);
                }
            });
        });
    }

    for (const assumeUnchanged of [false, true]) {
        void test(`AC-6: absent skip-worktree code ships with assume-unchanged=${assumeUnchanged}`, async () => {
            await withShipTempDir('ship-omitted-code-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id]);
                gitIn(f.worktreeDir, 'update-index', '--skip-worktree', 'README.md');
                if (assumeUnchanged) gitIn(f.worktreeDir, 'update-index', '--assume-unchanged', 'README.md');
                fs.unlinkSync(path.join(f.worktreeDir, 'README.md'));
                assert.match(gitIn(f.worktreeDir, 'ls-files', '-v', 'README.md'), assumeUnchanged ? /^s / : /^S /);
                editHandoff(f);
                const result = await ship(f);
                assert.equal(result.status, 0, result.stderr);
                assert.equal(readRel(f.localDir, 'README.md'), '# fixture\n');
                assert.match(archived(f, 'handoff.md'), /Worktree-only edit/);
            });
        });
    }

    for (const state of ['open', 'merged'] as const) {
        for (const damage of ['deleted', 'invalid', 'committed invalid', 'missing phases', 'null phases', 'non-object phases', 'string phase entry', 'untracked invalid', 'staged new invalid'] as const) {
            void test(`red-first AC-10: ${state} PR refuses ${damage} status`, async () => {
                await withShipTempDir('ship-status-', async dir => {
                    const f = prepareWorktreeShipFixture(dir, [id], { merged: state === 'merged', syncBase: state !== 'merged' ? false : damage !== 'deleted' });
                    if (damage === 'deleted') fs.unlinkSync(path.join(f.worktreeDir, status));
                    else if (damage === 'invalid' || damage === 'committed invalid') writeRel(f.worktreeDir, status, '{bad JSON\n');
                    else {
                        const document = JSON.parse(readRel(f.worktreeDir, status)) as Record<string, unknown>;
                        const phases = { ...document.phases as Record<string, unknown>, human_review: 'done' };
                        document.phases = damage === 'missing phases' ? undefined : damage === 'null phases' ? null :
                            damage === 'non-object phases' ? 'pending' : phases;
                        writeRel(f.worktreeDir, status, JSON.stringify(document));
                    }
                    if (damage === 'committed invalid') gitIn(f.worktreeDir, 'commit', '-am', 'invalid status');
                    if (damage === 'untracked invalid' || damage === 'staged new invalid') {
                        gitIn(f.worktreeDir, 'rm', '-q', '--cached', status);
                        gitIn(f.worktreeDir, 'commit', '-qm', 'untrack status');
                        writeRel(f.worktreeDir, status, '{bad JSON\n');
                        if (damage === 'staged new invalid') gitIn(f.worktreeDir, 'add', status);
                    }
                    const before = checkoutState(f.localDir);
                    const result = await ship(f);
                    assertWorktreeShipRefused(f, before, result, /status\.json[\s\S]*is unusable/);
                    assert.doesNotMatch(result.stderr, /\n\s+at |SyntaxError:/);
                    assert.match(result.stderr, damage === 'committed invalid' ? /Fix the file and commit it/
                        : damage === 'untracked invalid' || damage === 'staged new invalid' ? /HEAD has no copy[\s\S]*repair or recreate it by hand/ : /Restore it from git/);
                    if (damage === 'untracked invalid' || damage === 'staged new invalid') assert.doesNotMatch(result.stderr, /checkout HEAD --/);
                });
            });
        }
    }

    for (const variant of ['assume edit', 'assume deletion', 'assume mode', 'skip edit', 'embedded'] as const) {
        void test(`red-first AC-6: refuses ${variant} code`, async () => {
            await withShipTempDir('ship-flagged-code-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id]);
                const rel = variant === 'embedded' ? 'embedded-code/' : 'README.md';
                const file = path.join(f.worktreeDir, rel);
                if (variant === 'embedded') {
                    gitIn(f.worktreeDir, 'init', rel);
                    writeRel(f.worktreeDir, rel + 'file', 'embedded\n');
                } else {
                    gitIn(f.worktreeDir, 'update-index', variant === 'skip edit' ? '--skip-worktree' : '--assume-unchanged', '--', rel);
                    if (variant === 'assume deletion') fs.unlinkSync(file);
                    else if (variant === 'assume mode') fs.chmodSync(file, 0o755);
                    else writeRel(f.worktreeDir, rel, 'hidden code\n');
                }
                const before = checkoutState(f.localDir);
                const worktreeBefore = checkoutState(f.worktreeDir);
                const pushLog = watchTaskBranchPush(f, dir);
                const result = await ship(f);
                assertWorktreeShipRefused(f, before, result, /not part of the PR/);
                assert.ok(result.stderr.includes(rel));
                if (variant === 'embedded') assert.match(result.stderr, /embedded repository: remove or ignore it/);
                assert.deepEqual(checkoutState(f.worktreeDir), worktreeBefore);
                assert.ok(!fs.existsSync(pushLog));
                if (variant === 'assume deletion') assert.ok(!fs.existsSync(file));
                else if (variant === 'assume mode') assert.equal(fs.statSync(file).mode & 0o777, 0o755);
                else assert.equal(readRel(f.worktreeDir, variant === 'embedded' ? rel + 'file' : rel), variant === 'embedded' ? 'embedded\n' : 'hidden code\n');
            });
        });
    }

    function normalizeExit(stderr: string): string {
        return stderr.replace(/ at \d{4}-\d\d-\d\dT[^\n]+\n/g, '\n');
    }

    for (const state of ['no gh', 'no PR', 'failed open listing'] as const) {
        void test(`AC-12 baseline: ${state}`, async () => {
            await withShipTempDir('ship-other-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id], { merged: true });
                editHandoff(f);
                writeRel(f.worktreeDir, 'README.md', 'worktree code\n');
                if (state === 'no gh') {
                    const which = execFileSync('which', ['which'], { encoding: 'utf8' }).trim();
                    writeExecutable(f.fakeTools, 'which', ['if [ "${1:-}" = gh ]; then exit 1; fi', `exec "${which}" "$@"`]);
                }
                const result = await ship(f, {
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

    void test('AC-2: archive additions, deletions, working content and file modes', { concurrency: 3 }, async t => {
        const rows: Array<{
            name: string;
            options?: Parameters<typeof prepareWorktreeShipFixture>[2];
            edit: (f: Fixture) => void;
            check: (f: Fixture) => void;
        }> = [
            { name: 'untracked', edit: f => writeRel(f.worktreeDir, `${folder}/new.md`, 'new\n'),
                check: f => assert.equal(archived(f, 'new.md'), 'new\n') },
            { name: 'deleted', edit: f => fs.unlinkSync(path.join(f.worktreeDir, extra)),
                check: f => assertArchivedAbsent(f, 'extra.md') },
            { name: 'renamed', edit: f => { gitIn(f.worktreeDir, 'mv', extra, `${folder}/renamed.md`); },
                check: f => { assertArchivedAbsent(f, 'extra.md'); assert.equal(archived(f, 'renamed.md'), 'original\n'); } },
            { name: 'renamed to an ignored name', edit: f => {
                gitIn(f.worktreeDir, 'mv', extra, `${folder}/renamed.log`);
                writeRel(f.worktreeDir, `${folder}/runtime.log`, 'ignored runtime data\n');
            }, check: f => {
                assert.equal(archived(f, 'renamed.log'), 'original\n');
                assertArchivedAbsent(f, 'extra.md');
                assertArchivedAbsent(f, 'runtime.log');
            } },
            { name: 'force-added under an ignored name', edit: f => {
                const rel = `${folder}/new.log`;
                writeRel(f.worktreeDir, rel, 'staged\n');
                gitIn(f.worktreeDir, 'add', '-f', '--', rel);
                writeRel(f.worktreeDir, rel, 'working\n');
            }, check: f => assert.equal(archived(f, 'new.log'), 'working\n') },
            { name: 'B1: a carried ignore rule covers a tracked modification',
                options: { taskFiles: { [`${folder}/.gitignore`]: '', [`${folder}/evidence.log`]: 'original\n' } },
                edit: f => {
                    writeRel(f.worktreeDir, `${folder}/evidence.log`, 'working evidence\n');
                    writeRel(f.worktreeDir, `${folder}/.gitignore`, '*.log\n');
                    writeRel(f.worktreeDir, `${folder}/runtime.log`, 'worktree runtime data\n');
                },
                check: f => {
                    assert.equal(archived(f, 'evidence.log'), 'working evidence\n');
                    assertArchivedAbsent(f, 'runtime.log');
                } },
            ...[false, true].map(merged => ({
                name: `B1: a committed ignored file survives ${merged ? 'merged cleanup' : 'an open PR'}`,
                options: {
                    merged,
                    syncBase: true,
                    beforeMerge: ({ worktreeDir, branch }) => {
                        const rel = `${folder}/evidence.log`;
                        writeRel(worktreeDir, rel, 'committed evidence\n');
                        gitIn(worktreeDir, 'add', '-f', '--', rel);
                        gitIn(worktreeDir, 'commit', '-m', 'Record evidence');
                        gitIn(worktreeDir, 'push', 'origin', branch);
                        return gitIn(worktreeDir, 'rev-parse', 'HEAD');
                    },
                } satisfies Parameters<typeof prepareWorktreeShipFixture>[2],
                edit: (f: Fixture) => {
                    writeRel(f.localDir, `${folder}/runtime.log`, 'main runtime data\n');
                    gitIn(f.localDir, 'update-index', merged ? '--skip-worktree' : '--assume-unchanged', '--', `${folder}/evidence.log`);
                },
                check: (f: Fixture) => {
                    assert.equal(archived(f, 'evidence.log'), 'committed evidence\n');
                    assertArchivedAbsent(f, 'runtime.log');
                    assert.doesNotMatch(gitIn(f.localDir, 'ls-tree', 'main', '--', `${folder}/evidence.log`), /evidence\.log/);
                },
            })),
            { name: 'staged and unstaged', edit: f => {
                writeRel(f.worktreeDir, extra, 'staged\n');
                gitIn(f.worktreeDir, 'add', extra);
                writeRel(f.worktreeDir, extra, 'working\n');
            }, check: f => assert.equal(archived(f, 'extra.md'), 'working\n') },
            { name: 'symlink', edit: f => fs.symlinkSync('extra.md', path.join(f.worktreeDir, folder, 'link')),
                check: f => {
                    assert.match(gitIn(f.localDir, 'ls-tree', 'main', '--', `${archive}/link`), /^120000 blob/);
                    assert.equal(archived(f, 'link'), 'extra.md');
                } },
            { name: 'binary', edit: f => fs.writeFileSync(path.join(f.worktreeDir, extra), Buffer.from([0, 0xff, 5, 0])),
                check: f => {
                    const blob = execFileSync('git', ['show', `main:${archive}/extra.md`], { cwd: f.localDir });
                    assert.deepEqual(blob, Buffer.from([0, 0xff, 5, 0]));
                } },
            { name: 'assume-unchanged task edit', edit: f => {
                gitIn(f.worktreeDir, 'update-index', '--assume-unchanged', extra);
                writeRel(f.worktreeDir, extra, 'hidden task edit\n');
                assert.equal(gitIn(f.worktreeDir, 'status', '--porcelain', '--', extra), '');
            }, check: f => assert.equal(archived(f, 'extra.md'), 'hidden task edit\n') },
            { name: 'absent sparse task path', edit: f => {
                gitIn(f.worktreeDir, 'sparse-checkout', 'set', '--no-cone', '/*', `!/${extra}`);
                assert.equal(fs.existsSync(path.join(f.worktreeDir, extra)), false);
                assert.match(gitIn(f.worktreeDir, 'ls-files', '-v', extra), /^S /);
                editHandoff(f);
            }, check: f => {
                assert.equal(archived(f, 'extra.md'), 'original\n');
                assert.match(archived(f, 'handoff.md'), /Worktree-only edit/);
            } },
            { name: 'markdown hard break with apply.whitespace=fix', edit: f => {
                gitIn(f.worktreeDir, 'config', 'apply.whitespace', 'fix');
                gitIn(f.worktreeDir, 'config', 'diff.noprefix', 'true');
                writeRel(f.worktreeDir, extra, 'hard break  \nnext line\n');
            }, check: f => assert.equal(archived(f, 'extra.md'), 'hard break  \nnext line\n') },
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
            ...['name with space.md', 'trailing space ', 'résumé.md'].map(name => ({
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
            { name: 'edited CRLF under a path filter', edit: f => {
                assert.equal(readRel(f.worktreeDir, `${folder}/crlf.md`), 'CRLF on disk\r\n');
                writeRel(f.worktreeDir, `${folder}/crlf.md`, 'new CRLF content\r\n');
            }, check: f => assert.equal(archived(f, 'crlf.md'), 'new CRLF content\n') },
        ];
        await Promise.all(rows.map(row => t.test(row.name, async () => {
            await withShipTempDir('ship-carry-', async dir => {
                const hook = `cat '${folder}/.pr-number' '../worktrees/${id}/${folder}/.pr-number' > ../hook-output\n`;
                const initialFiles = row.name === 'gitignored sidecar' ? { '.canon/hooks/post-merge.sh': hook } : undefined;
                const f = prepareWorktreeShipFixture(dir, [id], {
                    ...row.options,
                    initialFiles: row.name.includes('path filter') ? { '.gitattributes': '*.md text eol=crlf\n' } : initialFiles,
                    taskFiles: {
                        [extra]: 'original\n', [`${folder}/crlf.md`]: 'CRLF on disk\r\n', [`${folder}/.gitignore`]: '*.log\n',
                        ...row.options?.taskFiles,
                    },
                });
                row.edit(f);
                const result = await ship(f);
                assert.equal(result.status, 0, result.stderr);
                row.check(f);
            });
        })));
    });

    const qualityFragment = `${folder}/quality-log.md`;
    const qualityDoc = 'docs/task-quality-log.md';

    function assertQualityFoldedOnce(f: Fixture): void {
        assert.equal(readRel(f.localDir, qualityDoc).split('\n').filter(line => line.includes(`| ${id} |`)).length, 1);
        assertArchivedAbsent(f, 'quality-log.md');
    }

    void test('AC-3: hook, follow-ups and telemetry fold read the carried files', async () => {
        await withShipTempDir('ship-carry-readers-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], {
                initialFiles: { '.canon/hooks/post-merge.sh': `cat '${handoff}' > ../hook-output\n` },
            });
            editHandoff(f);
            writeRel(f.worktreeDir, done, '# Done\n\n## Follow-ups\n\n| Category | Follow-up | Tracked |\n|---|---|---|\n| nit | Carried follow-up | post-ship |\n');
            const qa = runTaskPhase(f, 'qa');
            assert.equal(qa.status, 0, qa.stderr);
            assert.match(readRel(f.worktreeDir, qualityFragment), new RegExp(id));
            const result = await ship(f);
            assert.equal(result.status, 0, result.stderr);
            assert.match(readRel(dir, 'hook-output'), /Worktree-only edit/);
            assert.match(result.stdout, /Post-ship follow-ups:[\s\S]*Carried follow-up/);
            assertQualityFoldedOnce(f);
        });
    });

    void test('AC-6: a mix of task and code edits lists only code', async () => {
        await withShipTempDir('ship-code-only-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id]);
            editHandoff(f);
            writeRel(f.worktreeDir, 'README.md', 'worktree code\n');
            const before = checkoutState(f.localDir);
            const result = await ship(f);
            assertWorktreeShipRefused(f, before, result, /not part of the PR[\s\S]*README.md/);
            assert.doesNotMatch(result.stderr, /handoff.md/);
        });
    });

    for (const name of ['.env', 'node_modules']) {
        void test(`AC-6: ships with a verified ${name} link`, async () => {
            await withShipTempDir('ship-link-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id]);
                const target = path.join(f.localDir, name);
                if (name === '.env') fs.writeFileSync(target, 'FIXTURE=1\n');
                else fs.mkdirSync(target);
                fs.symlinkSync(target, path.join(f.worktreeDir, name));
                assert.match(gitRawIn(f.worktreeDir, 'status', '--porcelain'), /\?\?/);
                const result = await ship(f);
                assert.equal(result.status, 0, result.stderr);
                assert.ok(fs.existsSync(target));
            });
        });
    }

    void test('B3: a verified workspace node_modules link stays out of a task carry', async () => {
        await withShipTempDir('ship-workspace-link-', async dir => {
            const workspace = `${folder}/playground`;
            const modules = `${workspace}/node_modules`;
            const f = prepareWorktreeShipFixture(dir, [id], { initialFiles: {
                '.gitignore': 'node_modules/\n',
                'package.json': JSON.stringify({ workspaces: [workspace] }),
                [`${workspace}/package.json`]: '{"name":"playground"}\n',
            } });
            writeRel(f.localDir, `${modules}/fixture-dep/index.js`, '// installed dependency\n');
            fs.symlinkSync(path.join(f.localDir, modules), path.join(f.worktreeDir, modules), 'dir');
            assert.match(gitRawIn(f.worktreeDir, 'status', '--porcelain', '--', modules), /^\?\? /);
            editHandoff(f);
            const result = await ship(f);
            assert.equal(result.status, 0, result.stderr);
            assert.match(archived(f, 'handoff.md'), /Worktree-only edit/);
            assertArchivedAbsent(f, 'playground/node_modules');
        });
    });

    void test('AC-7: pulling the current PR head lets the worktree ship', async () => {
        await withShipTempDir('ship-updated-tip-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], {
                beforeMerge: ({ originDir, branch }) => advanceBranchOnOrigin(dir, originDir, branch),
            });
            const denied = await ship(f);
            assert.match(denied.stderr, /1 commit\(s\) behind origin/);
            assertNoPrMergeInvoked(f.log);
            gitIn(f.worktreeDir, 'pull', '--ff-only', 'origin', f.branch);
            const result = await ship(f);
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

    void test('AC-11: only the live-worktree ship gate adds the resolve or waive hint', async () => {
        await withShipTempDir('ship-gate-hint-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], { pending: true });
            const refusal = await ship(f);
            assert.match(refusal.stderr, /unresolved human_pending check[\s\S]*Acknowledged:[\s\S]*No commit or push is needed/);
            assert.ok(refusal.stderr.includes(path.join(fs.realpathSync(f.worktreeDir), folder)));
            assert.match(refusal.stderr, /handoff\.md/);
            assert.doesNotMatch(refusal.stderr, /--push/);
            assertNoPrMergeInvoked(f.log);
            const phase = runTaskPhase(f, 'human_review');
            assert.equal(phase.status, 1);
            assert.match(phase.stderr, /unresolved human_pending check/);
            assert.doesNotMatch(phase.stderr, /No commit or push is needed/);
            resolveCheck(f);
            const pushLog = watchTaskBranchPush(f, dir);
            const result = await ship(f);
            assert.equal(result.status, 0, result.stderr);
            assert.match(archived(f, 'handoff.md'), /manual check \| Pass/);
            assert.ok(!fs.existsSync(pushLog));
        });
        await withShipTempDir('ship-gate-no-worktree-', async dir => {
            const f = prepareShipFixture(dir, [id], { mergeToOrigin: false, deleteRemote: false });
            const rel = path.join(f.localDir, status);
            const data: unknown = JSON.parse(fs.readFileSync(rel, 'utf8'));
            assert.ok(typeof data === 'object' && data && 'phases' in data && typeof data.phases === 'object' && data.phases);
            fs.writeFileSync(rel, JSON.stringify({ ...data, status: 'human_review', phases: { ...data.phases, human_review: { status: 'pending', agent: 'human' } } }));
            writeRel(f.localDir, handoff, readRel(f.localDir, handoff).replace('| lint | Pass |', '| lint | human_pending |'));
            const result = await run(f.localDir, [id, '--ship'], f.fakeTools, { FAKE_GH_OPEN_PR_NUMBER: '42' });
            assert.match(result.stderr, /unresolved human_pending check/);
            assert.doesNotMatch(result.stderr, /No commit or push is needed/);
        });
    });

    void test('AC-14: plain run status stamp refresh can ship without a task-branch push', async () => {
        await withShipTempDir('ship-stamp-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], {
                initialFiles: { '.canon/config.json': '{"codex":{}}\n' },
            });
            const before = readRel(f.worktreeDir, status);
            const plainRun = await run(f.localDir, [id], f.fakeTools, f.env);
            assert.equal(plainRun.status, 0, plainRun.stderr);
            assert.notEqual(readRel(f.worktreeDir, status), before);
            assert.match(readRel(f.worktreeDir, status), /"canon":/);
            assert.equal(gitIn(f.worktreeDir, 'rev-parse', 'HEAD'), f.tip);
            const result = await ship(f);
            assert.equal(result.status, 0, result.stderr);
            assert.match(archived(f, 'status.json'), /"canon":/);
        });
    });

    for (const dirty of [false, true]) {
        void test(`AC-16: checks a shared worktree once and ${dirty ? 'refuses its code' : 'carries both tasks'}`, async () => {
            await withShipTempDir('ship-carry-bundle-', async dir => {
                const secondary = 'ship-secondary';
                const ids = [id, secondary];
                const f = prepareWorktreeShipFixture(dir, ids);
                editHandoff(f);
                fs.appendFileSync(path.join(f.worktreeDir, 'tasks', secondary, 'handoff.md'), '\nSecondary worktree edit.\n');
                if (dirty) writeRel(f.worktreeDir, 'README.md', 'code\n');
                const before = checkoutState(f.localDir);
                const result = await ship(f, {}, ids);
                if (dirty) {
                    assertWorktreeShipRefused(f, before, result, /not part of the PR/);
                    assert.equal(Array.from(result.stderr.matchAll(/^    README\.md$/gm)).length, 1);
                } else {
                    assert.equal(result.status, 0, result.stderr);
                    assert.match(archived(f, 'handoff.md'), /Worktree-only edit/);
                    assert.match(gitRawIn(f.localDir, 'show', `main:tasks/_archive/${secondary}/handoff.md`), /Secondary worktree edit/);
                }
            });
        });
    }

    function watchTaskBranchPush(f: Fixture, dir: string): string {
        const pushLog = path.join(dir, 'task-push.log');
        const realGit = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
        writeExecutable(f.fakeTools, 'git', [
            'if [ "${1:-}" = push ]; then',
            '  case "$*" in',
            `    "push origin main"|"push origin --delete ${f.branch}") ;;`,
            `    *) printf '%s\\n' "$*" >> "${pushLog}" ;;`,
            '  esac',
            'fi',
            `exec "${realGit}" "$@"`,
        ]);
        return pushLog;
    }

    void test('AC-19: no-merge assertion catches REST merge calls', () => {
        withTempDir('ship-merge-helper-', dir => {
            const log = path.join(dir, 'gh.log');
            fs.writeFileSync(log, 'api -X GET repos/{owner}/{repo}/pulls/42\n');
            assertNoPrMergeInvoked(log);
            fs.appendFileSync(log, 'api -X PUT repos/{owner}/{repo}/pulls/42/merge -f merge_method=squash\n');
            assert.throws(() => assertNoPrMergeInvoked(log), assert.AssertionError);
        });
    });

    void test('merged-PR cleanup stops before losing omitted task edits and reports code edits', async () => {
        await withShipTempDir('ship-merged-code-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], { merged: true });
            editHandoff(f);
            writeRel(f.worktreeDir, 'README.md', 'unmerged edit\n');
            gitIn(f.worktreeDir, 'init', 'embedded');
            writeRel(f.worktreeDir, 'embedded/evidence.md', 'embedded repo file\n');
            assert.match(checkoutState(f.worktreeDir)[1], /^\?\? embedded\/$/m);
            const result = await ship(f);
            assert.notEqual(result.status, 0, result.stderr);
            assert.match(result.stderr, /not part of the merged PR[\s\S]*README.md[\s\S]*embedded\//);
            assert.match(result.stderr, /These task-folder edits in the live worktree[\s\S]*handoff\.md/);
            assert.ok(!fs.existsSync(path.join(f.localDir, archive)));
            assert.match(readRel(f.worktreeDir, handoff), /Worktree-only edit/);
            assert.equal(readRel(f.localDir, 'README.md'), '# fixture\n');
            assert.ok(fs.existsSync(f.worktreeDir));
            assertNoPrMergeInvoked(f.log);
        });
    });

    void test('round 1: invalid ship ID is rejected before archive resolution', async () => {
        await withShipTempDir('ship-invalid-id-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id]);
            const archivedStatus = `${archive}/status.json`;
            writeRel(f.localDir, archivedStatus, readRel(f.worktreeDir, status));
            const before = readRel(f.localDir, archivedStatus);
            const result = await ship(f, {}, [`_archive/${id}`]);
            assert.notEqual(result.status, 0);
            assert.match(result.stderr, /Invalid task ID/);
            assert.equal(readRel(f.localDir, archivedStatus), before);
            assertNoPrMergeInvoked(f.log);
        });
    });

    for (const failure of ['listing', 'listed PR', 'pinned PR']) {
        void test(`round 1: unreadable merged ${failure} refuses before carry and can be retried`, async () => {
            await withShipTempDir('ship-merged-lookup-', async dir => {
                const f = prepareWorktreeShipFixture(dir, [id], { merged: true, pending: true });
                if (failure === 'pinned PR') writeRel(f.worktreeDir, `${folder}/.pr-number`, '42\n');
                resolveCheck(f);
                const before = checkoutState(f.localDir);
                const result = await ship(f, { FAKE_GH_FAIL_MERGED_READ: failure === 'listing' ? 'listing' : 'detail' });
                assertWorktreeShipRefused(f, before, result, failure === 'listing' ? /could not read the merged-PR listing/ : /could not read.*PR #42/);
                assert.match(readRel(f.worktreeDir, handoff), /manual check \| Pass/);
                writeRel(f.localDir, handoff, readRel(f.worktreeDir, handoff));
                const retry = await ship(f);
                assert.equal(retry.status, 0, retry.stderr);
                assert.match(archived(f, 'handoff.md'), /manual check \| Pass/);
            });
        });
    }

    void test('round 1: falls back to the worktree registry format accepted by older Git', async () => {
        await withShipTempDir('ship-old-git-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id]);
            editHandoff(f);
            writeWorktreeShipGitShim(f, '[ "$*" = "worktree list --porcelain -z" ]', 'printf "error: unknown switch \\140z\\047\\n" >&2; exit 129');
            const result = await ship(f);
            assert.equal(result.status, 0, result.stderr);
            assert.match(archived(f, 'handoff.md'), /Worktree-only edit/);
        });
    });

    void test('round 1: a different worktree cannot exempt edits to another shipped task', async () => {
        await withShipTempDir('ship-separate-worktrees-', async dir => {
            const secondary = 'other';
            const ids = [id, secondary];
            const f = prepareWorktreeShipFixture(dir, ids);
            const separate = path.join(path.dirname(f.worktreeDir), secondary);
            gitIn(f.localDir, 'worktree', 'add', '-b', 'task/other', separate, f.branch);
            const separateStatus: unknown = JSON.parse(readRel(separate, `tasks/${secondary}/status.json`));
            assert.ok(separateStatus && typeof separateStatus === 'object');
            writeRel(separate, `tasks/${secondary}/status.json`, JSON.stringify({ ...separateStatus, branch: 'task/other' }));
            gitIn(separate, 'commit', '-am', 'assign secondary its own branch');
            gitIn(separate, 'push', 'origin', 'task/other');
            const foreignHandoff = `tasks/${secondary}/handoff.md`;
            writeRel(f.worktreeDir, foreignHandoff, 'edit from the wrong worktree\n');
            const before = checkoutState(f.localDir);
            const result = await ship(f, { FAKE_GH_PR_HEAD: '', FAKE_GH_OPEN_PR_NUMBER: '42', FAKE_GH_STATE_FILE: '' }, ids);
            assertWorktreeShipRefused(f, before, result, /not part of the PR[\s\S]*tasks\/other\/handoff.md/);
            assert.equal(readRel(f.worktreeDir, foreignHandoff), 'edit from the wrong worktree\n');
            assert.ok(fs.existsSync(separate));
        });
    });

    void test('round 1: a nested repository inside the task folder refuses with its path', async () => {
        await withShipTempDir('ship-task-embedded-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id]);
            gitIn(f.worktreeDir, 'init', `${folder}/embedded`);
            writeRel(f.worktreeDir, `${folder}/embedded/evidence.md`, 'nested file\n');
            const result = await ship(f);
            assertWorktreeShipRefused(f, checkoutState(f.localDir), result, /Embedded repository[\s\S]*tasks\/ship-edits\/embedded\//);
        });
    });

    void test('round 1: a diverged worktree is given recovery that retains local commits', async () => {
        await withShipTempDir('ship-diverged-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id], {
                beforeMerge: ({ originDir, branch }) => advanceBranchOnOrigin(dir, originDir, branch),
            });
            gitIn(f.worktreeDir, 'commit', '--allow-empty', '-m', 'local-only commit');
            const local = gitIn(f.worktreeDir, 'rev-parse', 'HEAD');
            const result = await ship(f);
            assertWorktreeShipRefused(f, checkoutState(f.localDir), result, /diverged from origin[\s\S]*preserving local commits/);
            assert.doesNotMatch(result.stderr, /pull --ff-only/);
            assert.equal(gitIn(f.worktreeDir, 'rev-parse', 'HEAD'), local);
        });
    });

    void test('round 1: a bad conventional worktree root gets an actionable refusal', async () => {
        await withShipTempDir('ship-conventional-probe-', async dir => {
            const f = prepareWorktreeShipFixture(dir, [id]);
            const result = await ship(f, { CANON_WORKTREES_ROOT: path.join(f.localDir, 'README.md') });
            assertWorktreeShipRefused(f, checkoutState(f.localDir), result, /could not resolve.*worktree[\s\S]*README.md/);
            assert.doesNotMatch(result.stderr, /\n\s+at /);
        });
    });

});
