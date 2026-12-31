import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { RECOMMENDED_AGY_GUARD_HOOKS, RECOMMENDED_CODEX_GUARD_HOOKS, RECOMMENDED_GUARD_HOOKS } from '../src/cli/commands/doctor.js';

const SCRIPT_PATH = path.join(process.cwd(), '.claude', 'hooks', 'canon-guard.mjs');

type GuardResult = { status: number | null; denied: boolean; reason: string; stdout: string };
type GuardOptions = { cwd?: string; env?: NodeJS.ProcessEnv };
type GuardFixture = {
    root: string;
    repo: string;
    internalWorktree: string;
    externalWorktree: string;
    noCanonRepo: string;
};

function runGuard(payload: unknown, options: GuardOptions = {}): GuardResult {
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env.CANON_WORKTREES_ROOT;
    Object.assign(env, options.env ?? {});
    const input = typeof payload === 'string' ? payload : JSON.stringify(payload) ?? '';
    const result = spawnSync(process.execPath, [SCRIPT_PATH], {
        cwd: options.cwd ?? process.cwd(),
        env,
        input,
        encoding: 'utf8',
    });
    const stdout = result.stdout ?? '';
    let reason = '';
    let denied = false;
    if (stdout !== '') {
        const parsed: unknown = JSON.parse(stdout);
        if (isRecord(parsed) && isRecord(parsed.hookSpecificOutput)) {
            denied = parsed.hookSpecificOutput.permissionDecision === 'deny';
            reason = typeof parsed.hookSpecificOutput.permissionDecisionReason === 'string'
                ? parsed.hookSpecificOutput.permissionDecisionReason
                : '';
        }
    }
    assert.equal(result.status, 0, result.stderr ?? 'hook process must fail open with exit 0');
    return { status: result.status, denied, reason, stdout };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function withTempDir(fn: (dir: string) => void): void {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canon-guard-'));
    try { fn(dir); }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

async function withCanonRepo(fn: (fixture: GuardFixture) => void | Promise<void>): Promise<void> {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'canon-guard-repo-'));
    try { await fn(makeCanonRepo(root)); }
    finally { fs.rmSync(root, { recursive: true, force: true }); }
}

function makeCanonRepo(root: string): GuardFixture {
    const repo = path.join(root, 'repo');
    fs.mkdirSync(repo, { recursive: true });
    gitInit(repo);
    fs.mkdirSync(path.join(repo, '.canon'), { recursive: true });
    fs.writeFileSync(path.join(repo, '.canon', 'README.md'), '# Canon fixture\n');
    gitAddCommit(repo, 'seed canon marker');

    const internalWorktree = path.join(repo, '.canon', 'worktrees', 'foo');
    fs.mkdirSync(path.dirname(internalWorktree), { recursive: true });
    execFileSync('git', ['worktree', 'add', '-q', internalWorktree, '-b', 'task/foo'], { cwd: repo });

    const externalWorktree = path.join(root, 'outside', 'wt');
    fs.mkdirSync(path.dirname(externalWorktree), { recursive: true });
    execFileSync('git', ['worktree', 'add', '-q', externalWorktree, '-b', 'task/bar'], { cwd: repo });

    for (const worktree of [repo, internalWorktree, externalWorktree]) {
        fs.mkdirSync(path.join(worktree, 'tasks', 'foo'), { recursive: true });
        fs.mkdirSync(path.join(worktree, 'tasks', 'bar'), { recursive: true });
    }

    const noCanonRepo = path.join(root, 'no-canon');
    fs.mkdirSync(noCanonRepo, { recursive: true });
    gitInit(noCanonRepo);
    fs.mkdirSync(path.join(noCanonRepo, 'tasks', 'foo'), { recursive: true });

    return { root, repo, internalWorktree, externalWorktree, noCanonRepo };
}

function gitInit(cwd: string): void {
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd });
    execFileSync('git', ['config', 'user.email', 'guard-test@example.com'], { cwd });
    execFileSync('git', ['config', 'user.name', 'Guard Test'], { cwd });
}

function gitAddCommit(cwd: string, message: string): void {
    execFileSync('git', ['add', '-A'], { cwd });
    execFileSync('git', ['commit', '-q', '-m', message], { cwd });
}

function writeExecutable(dir: string, name: string, lines: string[]): string {
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, name);
    fs.writeFileSync(filePath, ['#!/bin/sh', 'set -eu', ...lines, ''].join('\n'), { mode: 0o755 });
    return filePath;
}

function makeGhShim(binDir: string): void {
    writeExecutable(binDir, 'gh', [
        'if [ -n "${CANON_GUARD_GH_LOG-}" ]; then printf "%s\\n" "$*" >> "$CANON_GUARD_GH_LOG"; fi',
        'if [ "${1:-}" = auth ] && [ "${2:-}" = token ]; then host="${4:-}"; case " ${CANON_GUARD_GH_AUTH_HOSTS-} " in *" $host "*) printf "%s\\n" "gho_FAKE_TOKEN_SHOULD_NOT_LEAK"; exit 0 ;; *) exit 1 ;; esac; fi',
        'if [ "${1:-}" != "api" ]; then printf "%s\\n" "HTTP 403: GitHub GraphQL is not available" >&2; exit 1; fi',
        'endpoint=""; while [ $# -gt 0 ]; do case "$1" in api|-X|--hostname) shift 2 ;; GET) shift ;; *) endpoint="$1"; shift ;; esac; done',
        'case "$endpoint" in',
        '  */12) printf \'{"head":{"ref":"task/foo"}}\\n\' ;;',
        '  */13) printf \'{"head":{"ref":"release/v1.2"}}\\n\' ;;',
        '  */98) exec sleep 5 ;;',
        '  */99) exit 1 ;;',
        '  *) exit 1 ;;',
        'esac',
    ]);
}

function statusPayload(toolName: string, filePath: string, cwd: string): unknown {
    return { tool_name: toolName, tool_input: { file_path: filePath }, cwd };
}

function assertStatusDenied(result: GuardResult): void {
    assert.equal(result.denied, true, result.reason || result.stdout || 'expected task status write to be denied');
    assert.match(result.reason, /canon task phase/);
    assert.match(result.reason, /canon task set/);
    assert.match(result.reason, /canon task accept/);
    assert.match(result.reason, /give the human the exact edit/);
}

void test('status.json rule denies task-state writes and allows read and neighboring paths', async t => {
    await withCanonRepo(async fixture => {
        const mainStatus = 'tasks/foo/status.json';
        const internalStatus = 'tasks/foo/status.json';
        const internalAbsolute = path.join(fixture.internalWorktree, 'tasks', 'foo', 'status.json');
        const externalStatus = path.join(fixture.externalWorktree, 'tasks', 'foo', 'status.json');

        for (const toolName of ['Edit', 'Write', 'MultiEdit']) {
            await t.test(`${toolName} on the main checkout task status`, () => {
                assertStatusDenied(runGuard(statusPayload(toolName, mainStatus, fixture.repo), { cwd: fixture.repo }));
            });
        }
        for (const toolName of ['Edit', 'Write']) {
            await t.test(`${toolName} on an in-repo linked worktree task status`, () => {
                assertStatusDenied(runGuard(statusPayload(toolName, internalStatus, fixture.internalWorktree), { cwd: fixture.internalWorktree }));
            });
            await t.test(`${toolName} on an in-repo linked worktree by absolute path from the main checkout`, () => {
                assertStatusDenied(runGuard(statusPayload(toolName, internalAbsolute, fixture.repo), { cwd: fixture.repo }));
            });
        }
        await t.test('Edit on an external linked worktree by absolute path from the main checkout', () => {
            assertStatusDenied(runGuard(statusPayload('Edit', externalStatus, fixture.repo), { cwd: fixture.repo }));
        });
        await t.test('Write on an external linked worktree by absolute path from the main checkout', () => {
            assertStatusDenied(runGuard(statusPayload('Write', externalStatus, fixture.repo), { cwd: fixture.repo }));
        });
        await t.test('Edit on an external linked worktree by relative path from inside that worktree', () => {
            assertStatusDenied(runGuard(statusPayload('Edit', 'tasks/foo/status.json', fixture.externalWorktree), { cwd: fixture.externalWorktree }));
        });
        await t.test('Write on an external linked worktree by relative path from inside that worktree', () => {
            assertStatusDenied(runGuard(statusPayload('Write', 'tasks/foo/status.json', fixture.externalWorktree), { cwd: fixture.externalWorktree }));
        });

        const externalAbsolute = path.join(fixture.externalWorktree, 'tasks', 'foo', 'status.json');
        const bashDenied = [
            ['sed -i on an external worktree from the main checkout', `sed -i 's/a/b/' ${externalAbsolute}`, fixture.repo],
            ['sed -i on an external worktree from inside that worktree', "sed -i 's/a/b/' tasks/foo/status.json", fixture.externalWorktree],
            ['sed -i task status write', "sed -i 's/a/b/' tasks/foo/status.json", fixture.repo],
            ['perl -pi task status write', "perl -pi -e 's/a/b/' tasks/foo/status.json", fixture.repo],
            ['perl in-place with backup extension', "perl -pi.bak -e 's/a/b/' tasks/foo/status.json", fixture.repo],
            ['perl line-processing in-place cluster', "perl -lpi -e 's/a/b/' tasks/foo/status.json", fixture.repo],
            ['perl octal-record in-place cluster', "perl -0777pi -e 's/a/b/' tasks/foo/status.json", fixture.repo],
            ['perl unicode-setting followed by in-place option', "perl -C16 -pi -e 's/a/b/' tasks/foo/status.json", fixture.repo],
            ['jq output redirect task status write', "jq '.phases' tasks/foo/status.json > tasks/foo/status.json", fixture.repo],
            ['append redirect task status write', 'echo x >> tasks/foo/status.json', fixture.repo],
            ['attached redirect target task status write', 'echo x >tasks/foo/status.json', fixture.repo],
            ['tee task status write', 'echo x | tee tasks/foo/status.json', fixture.repo],
            ['jq temp file moved over task status', "jq '.a=1' tasks/foo/status.json > /tmp/s && mv /tmp/s tasks/foo/status.json", fixture.repo],
            ['mv with flags over task status', 'mv -f /tmp/s tasks/foo/status.json', fixture.repo],
            ['cp over task status', 'cp /tmp/s tasks/foo/status.json', fixture.repo],
            ['install over task status', 'install -m 644 /tmp/s tasks/foo/status.json', fixture.repo],
        ] as const;
        for (const [name, command, cwd] of bashDenied) {
            await t.test(name, () => {
                assertStatusDenied(runGuard({ tool_name: 'Bash', tool_input: { command }, cwd }, { cwd }));
            });
        }

        const allowed = [
            ['Read tool call', { tool_name: 'Read', tool_input: { file_path: mainStatus }, cwd: fixture.repo }, fixture.repo],
            ['cat read', { tool_name: 'Bash', tool_input: { command: 'cat tasks/foo/status.json' }, cwd: fixture.repo }, fixture.repo],
            ['cat read with stderr redirect', { tool_name: 'Bash', tool_input: { command: 'cat tasks/foo/status.json 2>/dev/null' }, cwd: fixture.repo }, fixture.repo],
            ['read redirected to another file', { tool_name: 'Bash', tool_input: { command: "jq '.phases' tasks/foo/status.json > /tmp/x.json" }, cwd: fixture.repo }, fixture.repo],
            ['sed read', { tool_name: 'Bash', tool_input: { command: "sed -n '1,5p' tasks/foo/status.json" }, cwd: fixture.repo }, fixture.repo],
            ['perl -Mstrict read', { tool_name: 'Bash', tool_input: { command: "perl -Mstrict -ne 'print' tasks/foo/status.json" }, cwd: fixture.repo }, fixture.repo],
            ['perl -F pattern read', { tool_name: 'Bash', tool_input: { command: "perl -Fi -ane 'print' tasks/foo/status.json" }, cwd: fixture.repo }, fixture.repo],
            ['perl unicode input setting read', { tool_name: 'Bash', tool_input: { command: "perl -Ci -ane 'print' tasks/foo/status.json" }, cwd: fixture.repo }, fixture.repo],
            ['perl debugger flag list read', { tool_name: 'Bash', tool_input: { command: "perl -Dpi -ane 'print' tasks/foo/status.json" }, cwd: fixture.repo }, fixture.repo],
            ['perl unicode cluster swallowing later letters', { tool_name: 'Bash', tool_input: { command: "perl -C16pi -e 's/a/b/' tasks/foo/status.json" }, cwd: fixture.repo }, fixture.repo],
            ['quoted redirect-looking commit message', { tool_name: 'Bash', tool_input: { command: 'git commit -m "fix > tasks/foo/status.json"' }, cwd: fixture.repo }, fixture.repo],
            ['cp task status out to a backup', { tool_name: 'Bash', tool_input: { command: 'cp tasks/foo/status.json /tmp/status.bak' }, cwd: fixture.repo }, fixture.repo],
            ['cp task status into a target directory', { tool_name: 'Bash', tool_input: { command: 'cp -t /tmp tasks/foo/status.json' }, cwd: fixture.repo }, fixture.repo],
            ['mv a neighboring task file', { tool_name: 'Bash', tool_input: { command: 'mv /tmp/s tasks/foo/notes.md' }, cwd: fixture.repo }, fixture.repo],
            ['read piped to tee elsewhere', { tool_name: 'Bash', tool_input: { command: 'cat tasks/foo/status.json | tee /tmp/x' }, cwd: fixture.repo }, fixture.repo],
            ['canon template status', statusPayload('Edit', '.canon/templates/status.json', fixture.repo), fixture.repo],
            ['task template status', statusPayload('Edit', 'tasks/_templates/status.json', fixture.repo), fixture.repo],
            ['archived task status', statusPayload('Edit', 'tasks/_archive/foo/status.json', fixture.repo), fixture.repo],
            ['non-root tasks path', statusPayload('Edit', 'src/tasks/foo/status.json', fixture.repo), fixture.repo],
            ['task spec path', statusPayload('Edit', 'tasks/foo/spec.md', fixture.repo), fixture.repo],
            ['invalid task id with repeated dots', statusPayload('Edit', 'tasks/foo../status.json', fixture.repo), fixture.repo],
            ['status path in a repo without .canon', statusPayload('Edit', 'tasks/foo/status.json', fixture.noCanonRepo), fixture.noCanonRepo],
        ] as const;
        for (const [name, payload, cwd] of allowed) {
            await t.test(name, () => assert.equal(runGuard(payload, { cwd }).denied, false));
        }
    });
});

void test('monitoring rule denies piped run/watch and log polling but allows neighboring commands', async t => {
    const denied = [
        ['bare run pipe', 'canon run foo | tail', /canon watch <id>/],
        ['watch pipe with stderr', 'canon watch foo |& grep x', /canon watch <id>/],
        ['npx canon pipe', 'npx canon run foo | cat', /canon watch <id>/],
        ['canon-dev watch pipe', 'canon-dev watch foo | head', /canon watch <id>/],
        ['node CLI watch pipe', 'node ~/x/dist/cli/index.js watch foo | tail', /canon watch <id>/],
        ['env wrapper', 'env X=1 canon watch foo | head', /canon watch <id>/],
        ['exec wrapper', 'exec canon run foo | tail', /canon watch <id>/],
        ['fd redirect is not a separator', 'canon run foo 2>&1 | tail', /canon watch <id>/],
        ['second simple command', 'cd x && canon watch foo | head', /canon watch <id>/],
        ['line continuation', 'canon watch foo \\\n| head', /canon watch <id>/],
        ['foreground ship pipe', 'canon run foo --ship | tail', /without the pipe/],
        ['foreground PR pipe', 'canon run foo --pr | cat', /without the pipe/],
        ['tail follow', 'tail -f tasks/foo/.canon-run.log', /canon watch <id>/],
        ['sleep polling loop', 'while sleep 5; do tail -n 5 tasks/foo/.canon-run.log; done', /canon watch <id>/],
    ] as const;
    for (const [name, command, reason] of denied) {
        await t.test(name, () => {
            const result = runGuard({ tool_name: 'Bash', tool_input: { command }, cwd: process.cwd() });
            assert.equal(result.denied, true, result.reason || command);
            assert.match(result.reason, reason);
            if (name.startsWith('foreground')) assert.doesNotMatch(result.reason, /canon watch/);
        });
    }

    const heredoc = "cat <<'EOF' > notes.txt\ncanon run foo | tail\nEOF";
    const tabHeredoc = 'cat <<-EOF > notes.txt\ncanon run foo | tail\n\tEOF';
    const allowed = [
        ['bare run', 'canon run foo'],
        ['bare watch', 'canon watch foo'],
        ['other canon subcommand pipe', 'canon task status foo | jq .'],
        ['doctor pipe', 'canon doctor | head'],
        ['dry run pipe', 'canon run foo --dry-run | less'],
        ['help pipe', 'canon run --help | head'],
        ['quoted command text', 'echo "canon run foo | tail"'],
        ['quoted commit message', "git commit -m 'canon watch foo | head'"],
        ['comment', 'ls # canon run foo | tail'],
        ['heredoc body', heredoc],
        ['tab-stripped heredoc body', tabHeredoc],
        ['fd redirect without a pipe', 'canon run foo 2>&1'],
        ['pipe belongs to later command', 'canon run foo; echo done | cat'],
        ['other program pipe', "grep 'canon run' log.txt | head"],
        ['single log read', 'tail -n 50 tasks/foo/.canon-run.log'],
        ['one sleep then log read', 'sleep 60 && tail -n 20 tasks/foo/.canon-run.log'],
    ] as const;
    for (const [name, command] of allowed) {
        await t.test(name, () => {
            const result = runGuard({ tool_name: 'Bash', tool_input: { command }, cwd: process.cwd() });
            assert.equal(result.denied, false, result.reason || command);
        });
    }
});

void test('task PR merge rule denies every merge strategy and allows lookup failures', async t => {
    await withCanonRepo(async fixture => {
        const binDir = path.join(fixture.root, 'bin');
        makeGhShim(binDir);
        const pathEnv = `${binDir}${path.delimiter}${process.env.PATH ?? ''}`;
        const run = (command: string, cwd = fixture.repo, env: NodeJS.ProcessEnv = {}) => runGuard(
            { tool_name: 'Bash', tool_input: { command }, cwd },
            { cwd, env: { ...env, PATH: pathEnv } },
        );

        for (const [name, command] of [
            ['explicit squash', 'gh pr merge 12 --squash'],
            ['default merge', 'gh pr merge 12'],
            ['non-strategy short-option cluster', 'gh pr merge 12 -ds'],
            ['strategy-looking title value', 'gh pr merge 12 --squash -t -dr'],
            ['strategy-looking title after a clustered value flag', 'gh pr merge 12 -dt -r'],
            ['cluster mixing squash with rebase', 'gh pr merge 12 -sr'],
            ['rebase explicitly disabled', 'gh pr merge 12 --rebase=false'],
            ['rebase merge', 'gh pr merge 12 --rebase'],
            ['merge commit', 'gh pr merge 12 --merge'],
            ['delete branch plus rebase short cluster', 'gh pr merge 12 -dr'],
            ['delete branch plus merge-commit short cluster', 'gh pr merge 12 -dm'],
            ['rebase cluster ending in a value flag', 'gh pr merge 12 -rt subject'],
            ['explicit boolean rebase', 'gh pr merge 12 --rebase=true'],
            ['explicit boolean merge commit', 'gh pr merge 12 --merge=true'],
            ['merge-commit cluster ending in a value flag', 'gh pr merge 12 -mb body'],
        ] as const) {
            await t.test(name, () => {
                const result = run(command);
                assert.equal(result.denied, true, result.reason || command);
                assert.match(result.reason, /canon run foo --ship/);
                assert.match(result.reason, /ship\.merge_method/);
                assert.match(result.reason, /"rebase"/);
                assert.match(result.reason, /\.canon\/config\.json/);
                assert.doesNotMatch(result.reason, /merge outside canon/);
            });
        }
        const repoFlagCases = [
            ['global -R flag', 'gh -R owner/repo pr merge 12 --squash'],
            ['global --repo flag', 'gh --repo owner/repo pr merge 12 --squash'],
            ['global --repo=value flag', 'gh --repo=owner/repo pr merge 12 --squash'],
            ['global -R=value flag', 'gh -R=owner/repo pr merge 12 --squash'],
            ['global joined -R flag', 'gh -Rowner/repo pr merge 12 --squash'],
            ['-R between pr and merge', 'gh pr -R owner/repo merge 12 --squash'],
            ['--repo between pr and merge', 'gh pr --repo owner/repo merge 12 --squash'],
            ['--repo=value between pr and merge', 'gh pr --repo=owner/repo merge 12 --squash'],
            ['-R=value between pr and merge', 'gh pr -R=owner/repo merge 12 --squash'],
            ['joined -R between pr and merge', 'gh pr -Rowner/repo merge 12 --squash'],
            ['joined -R before PR reference', 'gh pr merge -Rowner/repo 12 --squash'],
            ['-R=value before PR reference', 'gh pr merge -R=owner/repo 12 --squash'],
            ['joined -R after PR reference', 'gh pr merge 12 -Rowner/repo --squash'],
            ['-R=value after PR reference', 'gh pr merge 12 -R=owner/repo --squash'],
            ['host-qualified -R repository', 'gh -R ghe.example/other/repo pr merge 12 --squash'],
            ['URL-form -R repository', 'gh -R https://ghe.example/other/repo pr merge 12 --squash'],
        ] as const;
        const ghLogPath = path.join(fixture.root, 'gh-lookup.log');
        for (const [name, command] of repoFlagCases) {
            await t.test(name, () => {
                fs.rmSync(ghLogPath, { force: true });
                const result = run(command, fixture.repo, { CANON_GUARD_GH_LOG: ghLogPath });
                assert.equal(result.denied, true, result.reason || command);
                assert.match(result.reason, /canon run foo --ship/);
                const log = fs.readFileSync(ghLogPath, 'utf8');
                if (name.includes('host-qualified') || name.includes('URL-form')) {
                    assert.match(log, /--hostname ghe\.example/);
                    assert.match(log, /repos\/other\/repo\/pulls\/12/);
                } else {
                    assert.match(log, /repos\/owner\/repo\/pulls\/12/);
                }
            });
        }
        for (const [name, command] of [
            ['PR URL', 'gh pr merge https://github.com/owner/repo/pull/12 --squash'],
            ['number ref with hash prefix', "gh pr merge '#12' --squash"],
            ['owner-qualified task branch', 'gh pr merge owner:task/foo --squash'],
            ['task branch ref', 'gh pr merge task/foo --squash'],
            ['enterprise PR URL', 'gh pr merge https://ghe.example/owner/repo/pull/12 --squash'],
            ['PR URL with trailing path', 'gh pr merge https://github.com/owner/repo/pull/12/files --squash'],
            ['PR URL with trailing slash', 'gh pr merge https://github.com/owner/repo/pull/12/ --squash'],
        ] as const) {
            await t.test(name, () => {
                fs.rmSync(ghLogPath, { force: true });
                const result = run(command, fixture.repo, { CANON_GUARD_GH_LOG: ghLogPath });
                assert.equal(result.denied, true, result.reason || command);
                assert.match(result.reason, /canon run foo --ship/);
                if (name === 'enterprise PR URL') assert.match(fs.readFileSync(path.join(fixture.root, 'gh-lookup.log'), 'utf8'), /--hostname ghe\.example/);
            });
        }
        await t.test('bundle PR names every task recorded on the shared branch', () => {
            for (const id of ['foo', 'baz']) {
                fs.mkdirSync(path.join(fixture.internalWorktree, 'tasks', id), { recursive: true });
                fs.writeFileSync(path.join(fixture.internalWorktree, 'tasks', id, 'status.json'), JSON.stringify({ branch: 'task/foo' }));
            }
            fs.mkdirSync(path.join(fixture.internalWorktree, 'tasks', 'qux'), { recursive: true });
            fs.writeFileSync(path.join(fixture.internalWorktree, 'tasks', 'qux', 'status.json'), JSON.stringify({ branch: 'task/qux' }));
            try {
                const result = run('gh pr merge 12 --squash');
                assert.equal(result.denied, true);
                assert.match(result.reason, /canon run foo baz --ship/);
                assert.doesNotMatch(result.reason, /qux/);
            } finally {
                for (const id of ['foo', 'baz', 'qux']) fs.rmSync(path.join(fixture.internalWorktree, 'tasks', id, 'status.json'), { force: true });
            }
        });
        await t.test('implicit PR on the current task branch', () => {
            const result = run('gh pr merge', fixture.internalWorktree);
            assert.equal(result.denied, true, result.reason);
            assert.match(result.reason, /task\/foo/);
        });
        for (const [name, command] of [
            ['non-task PR', 'gh pr merge 13 --squash'],
            ['create PR', 'gh pr create --head task/foo --title x'],
            ['edit PR', 'gh pr edit 12 --body x'],
            ['check PR', 'gh pr checks 12'],
            ['lookup failure', 'gh pr merge 99'],
        ] as const) {
            await t.test(name, () => assert.equal(run(command).denied, false, command));
        }
        await t.test('lookup timeout fails open', () => {
            assert.equal(run('gh pr merge 98', fixture.repo, { CANON_GUARD_GH_TIMEOUT_MS: '300' }).denied, false);
        });
    });
});

void test('hook fails open on malformed, incomplete, unknown, and internal-error inputs', async () => {
    await withCanonRepo(fixture => {
        const missingInput = runGuard({ tool_name: 'Edit', cwd: fixture.repo });
        const missingCwd = runGuard({ tool_name: 'Edit', tool_input: { file_path: 'tasks/foo/status.json' } });
        const cases = [
            ['malformed JSON', runGuard('{not json', { cwd: fixture.repo })],
            ['unknown tool', runGuard({ tool_name: 'Frobnicate', tool_input: {}, cwd: fixture.repo })],
            ['missing tool_input', missingInput],
            ['missing cwd', missingCwd],
            ['internal error', runGuard(statusPayload('Edit', 'tasks/foo/status.json', fixture.repo), { cwd: fixture.repo, env: { CANON_GUARD_TEST_THROW: '1' } })],
        ] as const;
        for (const [name, result] of cases) {
            assert.equal(result.status, 0, name);
            assert.equal(result.stdout, '', name);
            assert.equal(result.denied, false, name);
        }
    });
});

void test('task PR REST lookup follows origin host and rejects unparseable repo overrides without fallback', async t => {
    await withCanonRepo(async fixture => {
        const binDir = path.join(fixture.root, 'bin');
        makeGhShim(binDir);
        const pathEnv = `${binDir}${path.delimiter}${process.env.PATH ?? ''}`;
        const logPath = path.join(fixture.root, 'gh-lookup.log');
        const runLogged = (command: string, authHosts = '') => {
            fs.rmSync(logPath, { force: true });
            const result = runGuard({ tool_name: 'Bash', tool_input: { command }, cwd: fixture.repo }, {
                cwd: fixture.repo,
                env: { PATH: pathEnv, CANON_GUARD_GH_LOG: logPath, CANON_GUARD_GH_AUTH_HOSTS: authHosts },
            });
            const lines = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8').trim().split('\n') : [];
            return { result, lines };
        };
        const assertLogged = (command: string, expected: string, authHosts = '') => {
            const { result, lines } = runLogged(command, authHosts);
            assert.equal(result.denied, true, result.reason || command);
            assert.deepEqual(lines, expected.split('\n'), command);
            assert.equal(JSON.stringify({ result, lines }).includes('gho_FAKE_TOKEN_SHOULD_NOT_LEAK'), false, command);
        };
        const setOrigin = (url: string) => {
            const exists = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: fixture.repo, stdio: 'ignore' }).status === 0;
            execFileSync('git', ['remote', exists ? 'set-url' : 'add', 'origin', url], { cwd: fixture.repo });
        };

        await t.test('cwd fallback uses https origin host', () => {
            execFileSync('git', ['remote', 'add', 'origin', 'https://ghe.example/o/r.git'], { cwd: fixture.repo });
            assertLogged('gh pr merge 12', 'auth token --hostname ghe.example\napi -X GET --hostname ghe.example repos/{owner}/{repo}/pulls/12', 'ghe.example');
        });
        await t.test('cwd fallback accepts scp origin and lowercases host', () => {
            execFileSync('git', ['remote', 'set-url', 'origin', 'git@GHE.example:o/r.git'], { cwd: fixture.repo });
            assertLogged('gh pr merge 12', 'auth token --hostname ghe.example\napi -X GET --hostname ghe.example repos/{owner}/{repo}/pulls/12', 'ghe.example');
        });
        await t.test('cwd fallback omits hostname when origin is missing', () => {
            execFileSync('git', ['remote', 'remove', 'origin'], { cwd: fixture.repo });
            assertLogged('gh pr merge 12', 'api -X GET repos/{owner}/{repo}/pulls/12');
        });

        await t.test('cwd fallback skips SSH alias host when gh auth does not know it', () => {
            setOrigin('git@github-work:o/r.git');
            assertLogged('gh pr merge 12', 'auth token --hostname github-work\napi -X GET repos/{owner}/{repo}/pulls/12', 'github.com');
        });
        await t.test('cwd fallback normalises ssh.github.com and gates github.com', () => {
            setOrigin('ssh://git@ssh.github.com:443/o/r.git');
            assertLogged('gh pr merge 12', 'auth token --hostname github.com\napi -X GET --hostname github.com repos/{owner}/{repo}/pulls/12', 'github.com');
        });
        await t.test('cwd fallback omits Enterprise host when gh auth does not know it', () => {
            setOrigin('https://ghe.example/o/r.git');
            assertLogged('gh pr merge 12', 'auth token --hostname ghe.example\napi -X GET repos/{owner}/{repo}/pulls/12');
        });

        for (const [name, value] of [
            ['https .git', 'https://ghe.example/o/r.git'],
            ['uppercase scheme and trailing slash', 'HTTPS://ghe.example/o/r/'],
            ['trailing slash then .git', 'https://ghe.example/o/r.git/'],
            ['scp', 'git@ghe.example:o/r'],
            ['ssh with port and .git', 'ssh://git@ghe.example:2222/o/r.git'],
            ['host owner repo', 'ghe.example/o/r.git'],
        ] as const) {
            await t.test(`-R parses ${name}`, () => assertLogged(`gh -R '${value}' pr merge 12`, 'api -X GET --hostname ghe.example repos/o/r/pulls/12'));
        }
        await t.test('-R normalises explicit github subdomain without probing auth', () => {
            assertLogged('gh -R api.github.com/o/r pr merge 12', 'api -X GET --hostname github.com repos/o/r/pulls/12');
        });
        await t.test('PR URL normalises explicit github subdomain without probing auth', () => {
            assertLogged('gh pr merge https://api.github.com/o/r/pull/12', 'api -X GET --hostname github.com repos/o/r/pulls/12');
        });
        await t.test('explicit Enterprise host is not gated by cwd auth state', () => {
            assertLogged('gh -R https://ghe.example/o/r.git pr merge 12', 'api -X GET --hostname ghe.example repos/o/r/pulls/12');
        });
        await t.test('-R OWNER/REPO uses the default host', () => assertLogged('gh -R o/r.git pr merge 12', 'api -X GET repos/o/r/pulls/12'));
        await t.test('empty -R is treated as absent and uses the cwd repo', () => {
            execFileSync('git', ['remote', 'remove', 'origin'], { cwd: fixture.repo });
            assertLogged("gh -R '' pr merge 12", 'api -X GET repos/{owner}/{repo}/pulls/12');
        });
        for (const value of ['only', 'a/b/c/d', 'a/b/c/d/e', 'https://ghe.example/o/r/tree/main', 'ghe.example:', 'o//r', '/r', 'o/']) {
            await t.test(`unparseable -R skips lookup: ${value}`, () => {
                const { result, lines } = runLogged(`gh -R '${value}' pr merge 12`);
                assert.equal(result.denied, false, value);
                assert.deepEqual(lines, [], `${value} must not trigger a cwd-repo lookup`);
            });
        }
    });
});

void test('exported snippet is a no-op when missing and reaches the hook when installed', () => {
    withTempDir(projectDir => {
        const command = RECOMMENDED_GUARD_HOOKS.hooks.PreToolUse[0].hooks[0].command;
        const payload = JSON.stringify({
            tool_name: 'Bash',
            tool_input: { command: 'canon run foo | tail' },
            cwd: projectDir,
        });
        const missing = spawnSync('sh', ['-c', command], {
            cwd: projectDir,
            env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
            input: payload,
            encoding: 'utf8',
        });
        assert.equal(missing.status, 0);
        assert.equal(missing.stdout, '');

        const target = path.join(projectDir, '.claude', 'hooks', 'canon-guard.mjs');
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(SCRIPT_PATH, target);
        const installed = spawnSync('sh', ['-c', command], {
            cwd: projectDir,
            env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
            input: payload,
            encoding: 'utf8',
        });
        assert.equal(installed.status, 0);
        const output: unknown = JSON.parse(installed.stdout ?? '');
        assert.ok(isRecord(output) && isRecord(output.hookSpecificOutput));
        assert.equal(output.hookSpecificOutput.permissionDecision, 'deny');
    });
});

void test('deny reasons stay adopter-safe, actionable, and end with the next action', async () => {
    await withCanonRepo(fixture => {
        const binDir = path.join(fixture.root, 'bin');
        makeGhShim(binDir);
        const ghEnv = { PATH: `${binDir}${path.delimiter}${process.env.PATH ?? ''}` };
        const reasons = [
            runGuard(statusPayload('Edit', 'tasks/foo/status.json', fixture.repo), { cwd: fixture.repo }).reason,
            runGuard({ tool_name: 'Bash', tool_input: { command: 'canon run foo | tail' }, cwd: fixture.repo }, { cwd: fixture.repo }).reason,
            runGuard({ tool_name: 'Bash', tool_input: { command: 'canon run foo --ship | tail' }, cwd: fixture.repo }, { cwd: fixture.repo }).reason,
            runGuard({ tool_name: 'Bash', tool_input: { command: 'tail -f tasks/foo/.canon-run.log' }, cwd: fixture.repo }, { cwd: fixture.repo }).reason,
            runGuard({ tool_name: 'Bash', tool_input: { command: 'gh pr merge 12 --squash' }, cwd: fixture.repo }, { cwd: fixture.repo, env: ghEnv }).reason,
        ];
        assert.ok(reasons.every(reason => reason.length > 0));
        for (const reason of reasons) {
            assert.doesNotMatch(reason, /\b(?:src|scripts|tests)\//);
            assert.match(reason.trim().split(/(?<=\.)\s+/).at(-1) ?? '', /^(?:Retry|hand the edit to the human)/i);
        }
        assert.match(reasons[1], /canon watch <id>/);
        assert.match(reasons[2], /without the pipe/);
        assert.match(reasons[3], /canon watch <id>/);
        assert.match(reasons[4], /canon run foo --ship/);
    });
});

function runAgy(payload: unknown, cwd: string, env: NodeJS.ProcessEnv = {}): { stdout: string; parsed: Record<string, unknown> | null } {
    const result = spawnSync(process.execPath, [SCRIPT_PATH], { cwd, env: { ...process.env, ...env }, input: JSON.stringify(payload), encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr ?? 'hook process must fail open with exit 0');
    const stdout = result.stdout ?? '';
    return { stdout, parsed: stdout ? JSON.parse(stdout) as Record<string, unknown> : null };
}

function agyPayload(name: string, args: unknown, cwd: string): unknown {
    return { hookEventName: 'PreToolUse', cwd, conversationId: 'fixture', stepIdx: 1, workspacePaths: [cwd], toolCall: { id: 'fixture', name, args } };
}

void test('Antigravity shell and file hooks deny with strict protojson and use payload cwd', async () => {
    await withCanonRepo(fixture => {
        const agents = path.join(fixture.repo, '.agents');
        fs.mkdirSync(agents, { recursive: true });
        const blocked = [
            'echo x > tasks/foo/status.json',
            'canon run foo | cat',
            'canon watch foo | cat',
            'tail -f tasks/foo/.canon-run.log',
            'while true; do tail -f tasks/foo/.canon-run.log; sleep 1; done',
        ];
        for (const command of blocked) {
            const result = runAgy(agyPayload('run_command', { CommandLine: command }, fixture.repo), agents);
            assert.deepEqual(Object.keys(result.parsed ?? {}).sort(), ['decision', 'reason']);
            assert.equal(result.parsed?.decision, 'deny');
            assert.match(String(result.parsed?.reason), /Retry|hand the edit to the human/);
        }
        const binDir = path.join(fixture.root, 'bin');
        makeGhShim(binDir);
        const merge = runAgy(agyPayload('run_command', { CommandLine: 'gh pr merge' }, fixture.internalWorktree), agents, { PATH: `${binDir}${path.delimiter}${process.env.PATH ?? ''}` });
        assert.deepEqual(Object.keys(merge.parsed ?? {}).sort(), ['decision', 'reason']);
        assert.equal(merge.parsed?.decision, 'deny');
        assert.match(String(merge.parsed?.reason), /canon run foo --ship/);
        assert.equal(runAgy(agyPayload('run_command', { CommandLine: 'echo okay' }, fixture.repo), agents).stdout, '');
        for (const name of ['write_file', 'edit_file']) {
            const denied = runAgy(agyPayload(name, { Path: 'status.json' }, path.join(fixture.repo, 'tasks', 'foo')), agents);
            assert.deepEqual(Object.keys(denied.parsed ?? {}).sort(), ['decision', 'reason']);
            assert.equal(denied.parsed?.decision, 'deny');
            assert.match(String(denied.parsed?.reason), /tasks\/foo\/status\.json/);
            for (const target of [path.join(fixture.repo, 'tasks', 'foo', 'status.json'), path.join(fixture.internalWorktree, 'tasks', 'foo', 'status.json')]) {
                const absolute = runAgy(agyPayload(name, { Path: target }, fixture.repo), agents);
                assert.equal(absolute.parsed?.decision, 'deny');
                assert.match(String(absolute.parsed?.reason), /tasks\/foo\/status\.json/);
            }
            assert.equal(runAgy(agyPayload(name, { Path: 'README.md' }, fixture.repo), agents).stdout, '');
            assert.equal(runAgy(agyPayload(name, { Path: path.join(fixture.noCanonRepo, 'tasks', 'foo', 'status.json') }, fixture.repo), agents).stdout, '');
        }
    });
});

void test('Antigravity malformed and unhandled payloads fail open', () => {
    const cwd = process.cwd();
    for (const payload of [
        { hookEventName: 'PreToolUse', cwd: '', toolCall: { name: 'run_command', args: { CommandLine: 'canon run foo | cat' } } },
        { hookEventName: 'PreToolUse', cwd: 7, toolCall: { name: 'run_command', args: { CommandLine: 'canon run foo | cat' } } },
        { hookEventName: 'PreToolUse', toolCall: { name: 'run_command', args: { CommandLine: 'canon run foo | cat' } } },
        agyPayload('run_command', null, cwd),
        agyPayload('run_command', {}, cwd),
        agyPayload('run_command', { CommandLine: 7 }, cwd),
        agyPayload('write_file', {}, cwd),
        agyPayload('write_file', { Path: 7 }, cwd),
        agyPayload('edit_file', null, cwd),
        agyPayload('edit_file', { Path: 7 }, cwd),
        agyPayload('read_file', { Path: 'tasks/foo/status.json' }, cwd),
    ]) assert.equal(runAgy(payload, cwd).stdout, '');
});

void test('AC-15 args.Cwd selects Antigravity command directory relative to payload cwd', async t => {
    await withCanonRepo(async fixture => {
        const agents = path.join(fixture.repo, '.agents');
        fs.mkdirSync(agents, { recursive: true });
        const homeEnv = { HOME: fixture.root, USERPROFILE: fixture.root };
        const denied = (reason: string, cwd: string, env: NodeJS.ProcessEnv = {}) => {
            const result = runAgy(agyPayload('run_command', { CommandLine: 'echo x > status.json', Cwd: cwd }, fixture.repo), agents, env);
            assert.deepEqual(Object.keys(result.parsed ?? {}).sort(), ['decision', 'reason']);
            assert.equal(result.parsed?.decision, 'deny');
            assert.match(String(result.parsed?.reason), new RegExp(reason));
        };
        await t.test('relative task directory', () => denied('tasks/foo/status\\.json', 'tasks/foo'));
        await t.test('absolute task directory', () => denied('tasks/foo/status\\.json', path.join(fixture.repo, 'tasks', 'foo')));
        await t.test('home-prefixed task directory', () => denied('tasks/foo/status\\.json', '~/repo/tasks/foo', homeEnv));
        await t.test('args.Cwd overrides task-directory payload cwd', () => {
            const result = runAgy(agyPayload('run_command', { CommandLine: 'echo x > status.json', Cwd: fixture.repo }, path.join(fixture.repo, 'tasks', 'foo')), agents);
            assert.equal(result.stdout, '');
        });
        await t.test('bare merge uses task worktree branch', () => {
            const result = runAgy(agyPayload('run_command', { CommandLine: 'gh pr merge', Cwd: fixture.internalWorktree }, fixture.repo), agents);
            assert.deepEqual(Object.keys(result.parsed ?? {}).sort(), ['decision', 'reason']);
            assert.equal(result.parsed?.decision, 'deny');
            assert.match(String(result.parsed?.reason), /canon run foo --ship/);
        });
        await t.test('missing Cwd uses payload cwd', () => {
            const result = runAgy(agyPayload('run_command', { CommandLine: 'echo x > status.json' }, fixture.repo), agents);
            assert.equal(result.stdout, '');
        });
        await t.test('missing Cwd leaves bare merge at payload branch', () => {
            const result = runAgy(agyPayload('run_command', { CommandLine: 'gh pr merge' }, fixture.repo), agents);
            assert.equal(result.stdout, '');
        });
    });
});

void test('AC-16 args.Cwd falls back safely and payload cwd remains required', async t => {
    await withCanonRepo(async fixture => {
        const agents = path.join(fixture.repo, '.agents');
        fs.mkdirSync(agents, { recursive: true });
        for (const [label, cwd] of [['absent', undefined], ['empty', ''], ['whitespace', '   '], ['number', 123], ['null', null]] as const) {
            await t.test(`${label} Cwd falls back to payload cwd`, () => {
                const args: Record<string, unknown> = { CommandLine: 'echo x > tasks/foo/status.json' };
                if (cwd !== undefined) args.Cwd = cwd;
                const denied = runAgy(agyPayload('run_command', args, fixture.repo), agents);
                assert.equal(denied.parsed?.decision, 'deny');
                assert.match(String(denied.parsed?.reason), /tasks\/foo\/status\.json/);
                args.CommandLine = 'echo okay';
                assert.equal(runAgy(agyPayload('run_command', args, fixture.repo), agents).stdout, '');
            });
        }
        for (const [label, payloadCwd] of [['missing', undefined], ['empty', '']] as const) {
            await t.test(`${label} payload cwd still fails open`, () => {
                const payload = { hookEventName: 'PreToolUse', ...(payloadCwd === undefined ? {} : { cwd: payloadCwd }), toolCall: { name: 'run_command', args: { CommandLine: 'echo x > status.json', Cwd: path.join(fixture.repo, 'tasks', 'foo') } } };
                assert.equal(runAgy(payload, agents).stdout, '');
            });
        }
    });
});

void test('Codex Bash payload preserves Claude deny envelope', () => {
    const result = runGuard({ cwd: process.cwd(), tool_name: 'Bash', tool_input: { command: 'canon run foo | cat' } });
    assert.equal(result.denied, true);
    assert.match(result.reason, /canon watch/);
    const parsed: unknown = JSON.parse(result.stdout);
    assert.ok(isRecord(parsed) && isRecord(parsed.hookSpecificOutput));
    assert.equal(parsed.hookSpecificOutput.hookEventName, 'PreToolUse');
    const allowed = runGuard({ cwd: process.cwd(), tool_name: 'Bash', tool_input: { command: 'echo allowed' } });
    assert.equal(allowed.stdout, '');
});

void test('Claude status writes resolve relative task ids against payload cwd', async () => {
    await withCanonRepo(fixture => {
        const taskDir = path.join(fixture.repo, 'tasks', 'foo');
        const result = runGuard(statusPayload('Edit', 'status.json', taskDir), { cwd: fixture.repo });
        assertStatusDenied(result);
        assert.match(result.reason, /tasks\/foo\/status\.json/);
        assert.doesNotMatch(result.reason, /tasks\/\.\/status\.json/);
    });
});

void test('recommended Codex and Antigravity commands resolve the installed script from their hook directories', async () => {
    await withCanonRepo(fixture => {
        const command = RECOMMENDED_CODEX_GUARD_HOOKS.hooks.PreToolUse[0].hooks[0].command;
        const payload = JSON.stringify({ cwd: fixture.repo, tool_name: 'Bash', tool_input: { command: 'canon run foo | cat' } });
        const run = (cwd: string, cmd: string, input: string) => spawnSync('sh', ['-c', cmd], { cwd, input, encoding: 'utf8' });
        const missing = run(fixture.root, command, payload);
        assert.equal(missing.status, 0);
        assert.equal(missing.stdout, '');

        const install = (repo: string) => {
            const hook = path.join(repo, '.claude', 'hooks', 'canon-guard.mjs');
            fs.mkdirSync(path.dirname(hook), { recursive: true });
            fs.copyFileSync(SCRIPT_PATH, hook);
        };
        const agyCommand = RECOMMENDED_AGY_GUARD_HOOKS['canon-guard'].PreToolUse[0].hooks[0].command;
        const agents = path.join(fixture.repo, '.agents');
        fs.mkdirSync(agents, { recursive: true });
        const absentAgy = run(agents, agyCommand, JSON.stringify({ hookEventName: 'PreToolUse', cwd: fixture.repo, toolCall: { name: 'run_command', args: { CommandLine: 'canon run foo | cat' } } }));
        assert.equal(absentAgy.status, 0);
        assert.equal(absentAgy.stdout, '');

        install(fixture.repo);
        for (const cwd of [fixture.repo, path.join(fixture.repo, 'nested')]) {
            fs.mkdirSync(cwd, { recursive: true });
            const result = run(cwd, command, payload);
            assert.equal(result.status, 0);
            const parsed: unknown = JSON.parse(result.stdout ?? '');
            assert.ok(isRecord(parsed) && isRecord(parsed.hookSpecificOutput));
            assert.equal(parsed.hookSpecificOutput.permissionDecision, 'deny');
        }
        install(fixture.internalWorktree);
        const worktreeResult = run(fixture.internalWorktree, command, payload.replace(fixture.repo, fixture.internalWorktree));
        assert.equal(worktreeResult.status, 0);
        const parsedWorktree: unknown = JSON.parse(worktreeResult.stdout ?? '');
        assert.ok(isRecord(parsedWorktree) && isRecord(parsedWorktree.hookSpecificOutput));
        assert.equal(parsedWorktree.hookSpecificOutput.permissionDecision, 'deny');

        const agyPayload = JSON.stringify({ hookEventName: 'PreToolUse', cwd: fixture.repo, toolCall: { id: 'x', name: 'run_command', args: { CommandLine: 'canon run foo | cat' } } });
        const agyResult = run(agents, agyCommand, agyPayload);
        assert.equal(agyResult.status, 0);
        const parsedAgy: unknown = JSON.parse(agyResult.stdout ?? '');
        assert.ok(isRecord(parsedAgy));
        assert.equal(parsedAgy.decision, 'deny');
    });
});
