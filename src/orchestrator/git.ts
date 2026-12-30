import { spawnSync, type SpawnSyncOptions } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { REPO_ROOT } from './env.js';
import { die, info, warn } from './cli.js';
import { tickAllHeartbeats } from './heartbeat.js';
import { readStatus, readStatusFromPath, taskDirForRepoRoot, writeStatus, writeStatusToFile } from './state.js';
import { ensureWorktree, PIPELINE_TELEMETRY_FILES, withoutCanonNodeModulesLinks } from './worktree.js';
import type { CommandResult } from './types.js';

export function runCommand(command: string, args: string[]): CommandResult {
    const result = spawnSync(command, args, {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (result.error) return { ok: false, stdout: '', stderr: result.error.message };
    return {
        ok: result.status === 0,
        stdout: (result.stdout ?? '').trim(),
        stderr: (result.stderr ?? '').trim(),
    };
}

export function runCommandOrDie(command: string, args: string[], options: SpawnSyncOptions = {}): void {
    const result = spawnSync(command, args, { stdio: 'inherit', ...options });
    if (result.error) { console.error(result.error.message); process.exit(1); }
    if (typeof result.status === 'number' && result.status !== 0) process.exit(result.status);
    if (result.signal) process.exit(1);
}

export function git(...args: string[]): string {
    const result = runCommand('git', args);
    if (!result.ok) throw new Error(`git ${args.join(' ')} failed: ${result.stderr || 'unknown error'}`);
    return result.stdout;
}

export function gitSafe(...args: string[]): CommandResult {
    return runCommand('git', args);
}

export function gitSafeAt(cwd: string, ...args: string[]): CommandResult {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (result.error) return { ok: false, stdout: '', stderr: result.error.message };
    return { ok: result.status === 0, stdout: (result.stdout ?? '').trim(), stderr: (result.stderr ?? '').trim() };
}

export function gitSafeAtRaw(cwd: string, ...args: string[]): CommandResult {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (result.error) return { ok: false, stdout: '', stderr: result.error.message };
    return { ok: result.status === 0, stdout: result.stdout ?? '', stderr: (result.stderr ?? '').trim() };
}

export type MergeConflictProbe =
    | { kind: 'clean' }
    | { kind: 'conflicts'; paths: string[] }
    | { kind: 'unsupported' }
    | { kind: 'error'; stderr: string };

/** Check whether merging baseRef into headRef would conflict without changing the index or worktree. */
export function probeMergeConflicts(headRef: string, baseRef: string, cwd: string): MergeConflictProbe {
    const result = spawnSync('git', ['merge-tree', '--write-tree', '-z', '--name-only', '--no-messages', headRef, baseRef], {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    const stdout = result.stdout ?? '';
    const stderr = (result.stderr ?? '').trim();
    if (result.error) return { kind: 'error', stderr: result.error.message };
    if (result.status === 0) return { kind: 'clean' };
    if (result.status === 129) return { kind: 'unsupported' };
    if (result.status === 1) {
        const fields = stdout.split('\0');
        if (/^[0-9a-f]{40,64}$/i.test(fields[0] ?? '')) {
            return { kind: 'conflicts', paths: fields.slice(1).filter(Boolean) };
        }
    }
    return { kind: 'error', stderr: stderr || stdout.trim() || `git merge-tree exited ${String(result.status)}` };
}

/**
 * Returns the subset of `paths` that `git check-ignore` reports as gitignored
 * in `cwd`. Used to exempt build-generated artifacts (e.g. regenerated
 * `public/sitemap.xml`) from handoff coverage and auto-commit existence
 * checks — Codex may legitimately reference them in the Changes table to
 * describe build output, but they will never appear in `git diff base...HEAD`
 * and shouldn't trigger the "file missing from working tree" branch.
 *
 * Single batched invocation: `git check-ignore --stdin` reads NUL-delimited
 * paths and prints the ignored subset, NUL-delimited. Exit 0 = at least one
 * path was ignored, 1 = none were, 128 = error. We treat 0 and 1 as success
 * (the output is authoritative either way) and any error as "no paths
 * ignored" — failing closed would mean treating uncertain state as "definitely
 * not ignored," which is the same default as the pre-1.3.x behavior.
 */
export function filterGitIgnoredPaths(paths: readonly string[], cwd: string): Set<string> {
    if (paths.length === 0) return new Set();
    const result = spawnSync('git', ['check-ignore', '--stdin', '-z'], {
        cwd,
        input: `${paths.join('\0')}\0`,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
    });
    if (result.error || (result.status !== 0 && result.status !== 1)) {
        return new Set();
    }
    const stdout = result.stdout ?? '';
    return new Set(stdout.split('\0').filter(p => p.length > 0));
}

/** Keep paths that still have a working-tree entry or an index entry to stage. */
export function filterStageablePaths(paths: readonly string[], cwd: string): string[] {
    if (paths.length === 0) return [];

    return paths.filter(candidate => {
        // Probe one path at a time and discard stdout: a large directory prefix
        // can list more tracked files than spawnSync's output buffer holds.
        // Exit 0 = indexed (a directory prefix matches its entries), 1 = no
        // index entry; anything else leaves the index uncertain, and an
        // uncertain index must not cause us to silently omit a handoff path.
        const probe = spawnSync('git', ['ls-files', '--error-unmatch', '--', candidate], {
            cwd,
            stdio: ['ignore', 'ignore', 'ignore'],
        });
        if (probe.error || probe.status !== 1) return true;
        try {
            fs.lstatSync(path.join(cwd, candidate));
            return true;
        } catch (error) {
            // Only known absence means the staged removal needs no new `git add`.
            const code = (error as NodeJS.ErrnoException).code;
            return code !== 'ENOENT' && code !== 'ENOTDIR';
        }
    });
}

export function commitTaskArtifactsToBase(taskIds: string[], _artifactFiles: ReadonlySet<string>): void {
    void _artifactFiles;
    for (const taskId of taskIds) {
        const taskDir = path.relative(REPO_ROOT, taskDirForRepoRoot(taskId));
        const status = gitSafe('status', '--porcelain', '--', taskDir);
        if (!status.ok || status.stdout.trim().length === 0) continue;
        git('add', '--', taskDir);
        git('commit', '-m', `task(${taskId}): commit artifacts pre-pipeline`, '--only', '--', taskDir);
        info(`Committed task artifacts for ${taskId} to base branch.`);
    }

    const dirtyTelemetry: string[] = [];
    for (const relPath of PIPELINE_TELEMETRY_FILES) {
        const status = gitSafe('status', '--porcelain', '--', relPath);
        if (status.ok && status.stdout.trim().length > 0) dirtyTelemetry.push(relPath);
    }
    if (dirtyTelemetry.length > 0) {
        // A telemetry file removed with `git rm` has nothing left to add; the
        // pathspec commit below still records the staged removal.
        for (const relPath of filterStageablePaths(dirtyTelemetry, REPO_ROOT)) git('add', '--', relPath);
        git(
            'commit',
            '-m',
            `chore: absorb pre-implement telemetry into scaffold for ${taskIds.join(', ')}`,
            '--only',
            '--',
            ...dirtyTelemetry,
        );
        info(`Absorbed pre-implement telemetry into scaffold for ${taskIds.join(', ')}.`);
    }
}

export function getCurrentBranch(): string {
    return git('rev-parse', '--abbrev-ref', 'HEAD');
}

export function branchExistsLocally(name: string): boolean {
    return gitSafe('show-ref', '--verify', '--quiet', `refs/heads/${name}`).ok;
}

export function getDefaultBaseBranch(): string {
    if (branchExistsLocally('main')) return 'main';
    if (branchExistsLocally('master')) return 'master';
    die('Neither main nor master branch found locally.');
}

export function getBaseBranch(taskIds?: string[]): string {
    if (taskIds && taskIds.length > 0) {
        const bases = new Set<string>();
        for (const id of taskIds) {
            const status = readStatus(id);
            const declared = (status.base_branch ?? '').trim();
            bases.add(declared || getDefaultBaseBranch());
        }
        if (bases.size > 1) {
            die(
                `Bundle base_branch mismatch: tasks have different base branches (${[...bases].join(', ')}). ` +
                `All tasks in a bundle must target the same base. Align them with \`canon task set <id> base_branch <branch>\` before the tasks branch; once branched, ask the human to fix status.json.`,
            );
        }
        return [...bases][0];
    }
    return getDefaultBaseBranch();
}

export function getUnpushedBaseCommits(
    baseBranch: string,
    cwd: string,
    upstreamRef = `origin/${baseBranch}`,
): { commits: { sha: string; subject: string }[]; ok: boolean; stderr: string } {
    const result = gitSafeAtRaw(cwd, 'log', `${upstreamRef}..refs/heads/${baseBranch}`, '--format=%H%x09%s');
    if (!result.ok) {
        return { commits: [], ok: false, stderr: result.stderr };
    }

    return { commits: parseBaseCommits(result.stdout), ok: true, stderr: '' };
}

function parseBaseCommits(stdout: string): { sha: string; subject: string }[] {
    const commits: { sha: string; subject: string }[] = [];
    for (const line of stdout.split('\n')) {
        if (!line.trim()) continue;
        const tabIndex = line.indexOf('\t');
        if (tabIndex === -1) continue;
        commits.push({
            sha: line.slice(0, tabIndex),
            subject: line.slice(tabIndex + 1),
        });
    }
    return commits;
}

export type OriginBranchProbe = { kind: 'present' } | { kind: 'missing' } | { kind: 'error'; stderr: string };

export function probeOriginBranch(baseBranch: string, cwd: string): OriginBranchProbe {
    const ref = `refs/heads/${baseBranch}`;
    const result = spawnSync('git', ['ls-remote', '--exit-code', 'origin', ref], {
        cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (result.error) return { kind: 'error', stderr: result.error.message };
    if (result.status === 2) return { kind: 'missing' };
    if (result.status !== 0) return { kind: 'error', stderr: (result.stderr ?? '').trim() };
    // ls-remote tail-matches patterns; require the complete ref name.
    const exact = result.stdout.split('\n').some(line => line.split('\t')[1]?.trim() === ref);
    return exact ? { kind: 'present' } : { kind: 'missing' };
}

export function getLocalOnlyBaseCommits(baseBranch: string, cwd: string):
    | { ok: true; tipSha: string; commits: { sha: string; subject: string }[] }
    | { ok: false; pruneFailed: boolean; stderr: string } {
    // Explicit refspec: plain --prune only covers the configured fetch refspec,
    // so a narrowed clone could keep a stale origin/* ref that hides commits.
    const prune = gitSafeAtRaw(cwd, 'fetch', '--prune', 'origin', '+refs/heads/*:refs/remotes/origin/*');
    if (!prune.ok) return { ok: false, pruneFailed: true, stderr: prune.stderr };
    const tip = gitSafeAt(cwd, 'rev-parse', '--verify', `refs/heads/${baseBranch}^{commit}`);
    if (!tip.ok || !tip.stdout.trim()) {
        return { ok: false, pruneFailed: false, stderr: tip.stderr || 'could not resolve base tip' };
    }
    const tipSha = tip.stdout.trim();
    const result = gitSafeAtRaw(cwd, 'log', tipSha, '--not', '--remotes=origin', '--format=%H%x09%s');
    if (!result.ok) return { ok: false, pruneFailed: false, stderr: result.stderr };
    return { ok: true, tipSha, commits: parseBaseCommits(result.stdout) };
}

export function classifyBasePushRejection(stderr: string): 'non-fast-forward' | 'other' {
    return /\[rejected\]/.test(stderr) && /non-fast-forward|fetch first/.test(stderr) ? 'non-fast-forward' : 'other';
}

const CANON_TASK_ID_PATTERN = '[a-z0-9][a-z0-9._-]*';
const SCAFFOLD_ARTIFACTS_SUBJECT = new RegExp(`^task\\(${CANON_TASK_ID_PATTERN}\\): commit artifacts pre-pipeline$`);
const SCAFFOLD_TELEMETRY_SUBJECT = new RegExp(
    `^chore: absorb pre-implement telemetry into scaffold for ${CANON_TASK_ID_PATTERN}(?:, ${CANON_TASK_ID_PATTERN})*$`,
);

export function isScaffoldCommitSubject(subject: string): boolean {
    return SCAFFOLD_ARTIFACTS_SUBJECT.test(subject) || SCAFFOLD_TELEMETRY_SUBJECT.test(subject);
}

export type SafeToPushVerdict = { safe: true } | { safe: false; reason: string };

export function classifySafeToPushCommitFromData(input: {
    subject: string;
    parentCount: number;
    paths: readonly string[];
}): SafeToPushVerdict {
    if (!isScaffoldCommitSubject(input.subject)) return { safe: false, reason: 'subject is not a canon scaffold subject' };
    if (input.parentCount > 1) return { safe: false, reason: 'merge commit' };
    const disallowed = input.paths.find(candidate =>
        !candidate.startsWith('tasks/') && !(PIPELINE_TELEMETRY_FILES as readonly string[]).includes(candidate),
    );
    if (disallowed) return { safe: false, reason: `changes ${disallowed} outside tasks/ and pipeline telemetry` };
    return { safe: true };
}

export function classifySafeToPushCommit(
    sha: string,
    subject: string,
    cwd: string,
): { ok: true; verdict: SafeToPushVerdict } | { ok: false; stderr: string } {
    if (!isScaffoldCommitSubject(subject)) {
        return { ok: true, verdict: { safe: false, reason: 'subject is not a canon scaffold subject' } };
    }
    const parents = gitSafeAtRaw(cwd, 'rev-list', '--parents', '-n', '1', sha);
    if (!parents.ok || !parents.stdout.trim()) return { ok: false, stderr: parents.stderr || 'could not read commit parents' };
    const parentCount = Math.max(0, parents.stdout.trim().split(/\s+/).length - 1);
    const changed = gitSafeAtRaw(cwd, 'diff-tree', '--no-commit-id', '--root', '-r', '--name-only', '--no-renames', '-z', sha);
    if (!changed.ok) return { ok: false, stderr: changed.stderr };
    const paths = changed.stdout.split('\0').filter(Boolean);
    return { ok: true, verdict: classifySafeToPushCommitFromData({ subject, parentCount, paths }) };
}

/** true/false = safe unpushed scaffold commit exists; null = probe failed. */
export function hasUnpushedScaffoldCommits(baseBranch: string, cwd: string): boolean | null {
    const unpushed = getUnpushedBaseCommits(baseBranch, cwd);
    if (!unpushed.ok) return null;
    for (const commit of unpushed.commits) {
        const result = classifySafeToPushCommit(commit.sha, commit.subject, cwd);
        if (!result.ok) return null;
        if (result.verdict.safe) return true;
    }
    return false;
}

export type ScopedDiff = {
    diff: string;
    truncated: boolean;
};

function truncateUtf8(input: string, capBytes: number): string {
    const bytes = Buffer.from(input, 'utf8');
    if (bytes.length <= capBytes) return input;

    let end = capBytes;
    while (end > 0 && (bytes[end] & 0xc0) === 0x80) end--;
    return bytes.subarray(0, end).toString('utf8');
}

export const TASKS_EXCLUDE_PATHSPEC = ':(top,exclude)tasks';

export function getScopedDiff(
    baseBranch: string,
    cwd: string,
    capBytes = 50_000,
    options: { excludeTasks?: boolean } = {},
): ScopedDiff | null {
    return getScopedDiffInRange(`${baseBranch}...HEAD`, cwd, capBytes, options);
}

export function getScopedDiffInRange(
    rangeExpr: string, cwd: string, capBytes = 50_000, options: { excludeTasks?: boolean } = {},
): ScopedDiff | null {
    const pathspec = options.excludeTasks ? ['--', TASKS_EXCLUDE_PATHSPEC] : [];
    const result = gitSafeAtRaw(cwd, 'diff', rangeExpr, ...pathspec);
    if (!result.ok) return null;

    const raw = result.stdout;
    if (Buffer.byteLength(raw, 'utf8') <= capBytes) {
        return { diff: raw, truncated: false };
    }

    return {
        diff: truncateUtf8(raw, capBytes),
        truncated: true,
    };
}

export function isCommandAvailable(command: string): boolean {
    const result = spawnSync('which', [command], { stdio: 'ignore' });
    return !result.error && result.status === 0;
}

export type EnsureBranchOptions = {
    force?: boolean;
};

function isPipelineOwnedDirtyPath(filePath: string): boolean {
    if (filePath.startsWith('tasks/')) return true;
    // `canon update` writes the install record; it is canon-owned, not a stray source edit.
    if (filePath === '.canon/provenance.json') return true;
    return (PIPELINE_TELEMETRY_FILES as readonly string[]).includes(filePath);
}

export function findDirtyRepoRootSourcePaths(statusOutput: string): string[] {
    return parsePorcelainEntries(statusOutput)
        .flatMap(entry => entry.paths)
        .filter(filePath => !isPipelineOwnedDirtyPath(filePath));
}

function assertRepoRootCleanBeforeFirstWorktree(force: boolean): void {
    const status = gitSafeAtRaw(REPO_ROOT, 'status', '--porcelain=v1', '-uall');
    if (!status.ok) {
        die(`Could not inspect REPO_ROOT dirty state before creating a task worktree: ${status.stderr || 'unknown git status error'}`);
    }
    const dirtySourcePaths = findDirtyRepoRootSourcePaths(status.stdout);
    if (dirtySourcePaths.length === 0) return;

    const list = dirtySourcePaths.map(filePath => `  - ${filePath}`).join('\n');
    if (!force) {
        die(
            `Worktree creation aborted: REPO_ROOT has uncommitted source edits that would not be present in the new task worktree.\n` +
            `${list}\n\n` +
            `Commit or stash intentional edits before creating the worktree, or rerun with --force if this task should intentionally start from base without those edits.`
        );
    }
    warn(
        `--force override: creating task worktree from base despite uncommitted REPO_ROOT source edits:\n${list}`
    );
}

export function ensureBranch(taskIds: string[], options: EnsureBranchOptions = {}): void {
    const primaryStatus = readStatus(taskIds[0]);
    const useWorktree = primaryStatus.worktree === true;

    if (taskIds.length > 1) {
        for (const id of taskIds.slice(1)) {
            if ((readStatus(id).worktree === true) !== useWorktree) {
                die(`Mixed-worktree bundle: '${taskIds[0]}' has worktree=${useWorktree} but '${id}' differs. All bundled tasks must use the same worktree setting.`);
            }
        }
    }

    if (primaryStatus.branch) {
        if (useWorktree) {
            ensureWorktree(taskIds[0], primaryStatus.branch);
            try {
                tickAllHeartbeats();
            } catch {
                // Best-effort: a heartbeat refresh must never abort worktree reuse.
            }
        } else {
            const current = getCurrentBranch();
            if (current !== primaryStatus.branch) {
                info(`Switching from '${current}' to recorded branch '${primaryStatus.branch}'...`);
                git('checkout', primaryStatus.branch);
            }
        }
        return;
    }

    const branchName = `task/${taskIds[0]}`;
    const baseBranch = getBaseBranch(taskIds);

    if (useWorktree) {
        // First-implement worktree case: create task/<id> directly in the
        // worktree from baseBranch. Never mutate the main checkout's HEAD —
        // that would violate the documented isolation model where the main
        // checkout stays on the base branch while implementation, review, and
        // qa run in the task worktree.
        assertRepoRootCleanBeforeFirstWorktree(options.force === true);
        const leaderWorktree = ensureWorktree(taskIds[0], branchName, baseBranch);
        // Write secondaries first and the leader last because the leader branch
        // is the durable marker that bootstrap completed. Explicit destinations
        // avoid re-entering resolveTaskCwd before each worktree copy is populated.
        const orderedTaskIds = [...taskIds.slice(1), taskIds[0]];
        for (const taskId of orderedTaskIds) {
            const destination = process.env.CANON_TASKS_DIR_OVERRIDE
                ? path.join(process.env.CANON_TASKS_DIR_OVERRIDE, taskId, 'status.json')
                : path.join(leaderWorktree, 'tasks', taskId, 'status.json');
            const s = readStatusFromPath(destination, taskId);
            s.branch = branchName;
            writeStatusToFile(destination, s);
        }
        try {
            tickAllHeartbeats();
        } catch {
            // Best-effort: a heartbeat refresh must never abort worktree creation.
        }
        info(`Branch recorded: ${branchName} (worktree mode — main checkout untouched)`);
        return;
    }

    const current = getCurrentBranch();
    if (current !== branchName && current !== baseBranch) {
        if (!branchExistsLocally(baseBranch)) {
            die(
                `Task '${taskIds[0]}' declares base branch '${baseBranch}', but the current checkout is '${current}' ` +
                `and '${baseBranch}' is not available locally. Check out the declared base branch first or fetch it, then re-run.`,
            );
        }
        info(`Switching from '${current}' to declared base '${baseBranch}' before creating '${branchName}'...`);
        git('checkout', baseBranch);
    }

    const checkoutBase = getCurrentBranch();
    if (branchExistsLocally(branchName)) {
        info(`Branch '${branchName}' already exists — checking out.`);
        git('checkout', branchName);
    } else if (checkoutBase === baseBranch) {
        info(`Creating branch '${branchName}' off ${baseBranch}...`);
        git('checkout', '-b', branchName);
    } else {
        die(`Unable to create '${branchName}': expected to be on '${baseBranch}', but are on '${checkoutBase}'.`);
    }

    const resolvedBranch = getCurrentBranch();
    for (const taskId of taskIds) {
        const s = readStatus(taskId);
        s.branch = resolvedBranch;
        writeStatus(taskId, s);
    }
    info(`Branch recorded: ${resolvedBranch}`);
}

export function ensureCheckedOutBaseBranch(taskIds: string[]): string {
    const baseBranch = getBaseBranch(taskIds);
    const current = getCurrentBranch();
    if (current === baseBranch) return baseBranch;
    if (!branchExistsLocally(baseBranch)) {
        die(
            `Task bundle targets base branch '${baseBranch}', but the current checkout is '${current}' ` +
            `and '${baseBranch}' is not available locally. Check out the declared base branch first or fetch it, then re-run.`,
        );
    }
    info(`Switching from '${current}' to base branch '${baseBranch}' before shipping...`);
    git('checkout', baseBranch);
    return baseBranch;
}

export function verifyBranch(taskIds: string[]): void {
    const status = readStatus(taskIds[0]);
    if (!status.branch) return;
    if (status.worktree === true) return;
    const current = getCurrentBranch();
    if (current !== status.branch) {
        warn(`Expected branch '${status.branch}' but on '${current}'. Continuing anyway.`);
    }
}

export type PorcelainEntry = {
    raw: string;
    indexStatus: string;
    worktreeStatus: string;
    paths: string[];
};

const C_QUOTE_ESCAPES: Readonly<Record<string, number>> = {
    a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, '"': 34, '\\': 92,
};

// Reads one porcelain path starting at `start`. Git C-quotes a path (octal
// escapes for bytes >= 0x80 under the default core.quotePath, plus named
// escapes) only when it wraps it in double quotes, so unquoted text is literal.
// Returns the decoded path and the index just past it, or null when the text
// at `start` is not a complete quoted path.
function readQuotedPorcelainPath(text: string, start: number): { path: string; end: number } | null {
    if (text[start] !== '"') return null;
    const bytes: number[] = [];
    for (let i = start + 1; i < text.length; i += 1) {
        const ch = text[i];
        if (ch === '"') return { path: Buffer.from(bytes).toString('utf8'), end: i + 1 };
        if (ch === '\\' && i + 1 < text.length) {
            const octal = /^[0-7]{1,3}/.exec(text.slice(i + 1))?.[0];
            if (octal !== undefined) {
                bytes.push(Number.parseInt(octal, 8));
                i += octal.length;
                continue;
            }
            const escaped = C_QUOTE_ESCAPES[text[i + 1]];
            if (escaped !== undefined) {
                bytes.push(escaped);
                i += 1;
                continue;
            }
        }
        const codePoint = text.codePointAt(i) ?? 0;
        bytes.push(...Buffer.from(String.fromCodePoint(codePoint), 'utf8'));
        if (codePoint > 0xFFFF) i += 1;
    }
    return null;
}

export function decodePorcelainPath(text: string): string {
    const quoted = readQuotedPorcelainPath(text, 0);
    return quoted !== null && quoted.end === text.length ? quoted.path : text;
}

function splitRenamePaths(raw: string): string[] {
    const quotedOld = readQuotedPorcelainPath(raw, 0);
    if (quotedOld !== null && raw.startsWith(' -> ', quotedOld.end)) {
        return [quotedOld.path, decodePorcelainPath(raw.slice(quotedOld.end + 4))];
    }
    // Unquoted old path: a quoted new path starts at the last ` -> "`.
    const quotedNewArrow = raw.endsWith('"') ? raw.lastIndexOf(' -> "') : -1;
    const arrow = quotedNewArrow >= 0 ? quotedNewArrow : raw.indexOf(' -> ');
    if (arrow < 0) return [decodePorcelainPath(raw)];
    return [decodePorcelainPath(raw.slice(0, arrow)), decodePorcelainPath(raw.slice(arrow + 4))];
}

export function parsePorcelainEntries(output: string): PorcelainEntry[] {
    return output.split('\n').filter(line => line.length >= 3).flatMap(line => {
        if (!line.trim()) return [];
        if (line[2] !== ' ') {
            throw new Error(`Malformed git porcelain line. Preserve leading whitespace before parsing: ${JSON.stringify(line)}`);
        }
        const raw = line.slice(3).trim();
        if (!raw) return [];
        // Only rename/copy entries carry an `old -> new` pair; any other
        // status keeps ` -> ` as part of the path.
        const isRenameOrCopy = /[RC]/.test(line[0] + line[1]);
        const paths = isRenameOrCopy ? splitRenamePaths(raw) : [decodePorcelainPath(raw)];
        return [{
            raw: line,
            indexStatus: line[0],
            worktreeStatus: line[1],
            paths,
        }];
    });
}

export function parsePorcelain(output: string): Set<string> {
    return new Set(parsePorcelainEntries(output).flatMap(entry => entry.paths));
}

// Parses `git diff --name-status -z` output. With `-z`, each record is
// NUL-delimited (no quoting/escaping of paths), so we can recover filenames
// with spaces or special characters verbatim. Format per record:
//   non-rename/copy: STATUS\0PATH\0
//   rename/copy:     R100\0OLD\0NEW\0
export function parseNameStatusOutput(raw: string): string[] {
    const paths = new Set<string>();
    const tokens = raw.split('\0').filter(t => t.length > 0);
    let i = 0;
    while (i < tokens.length) {
        const status = tokens[i++];
        if ((status.startsWith('R') || status.startsWith('C')) && i + 1 < tokens.length) {
            paths.add(tokens[i++]);
            paths.add(tokens[i++]);
        } else if (i < tokens.length) {
            paths.add(tokens[i++]);
        }
    }
    return [...paths].sort();
}

export type AffectedFilesResult = { ok: true; files: string[] } | { ok: false; stderr: string };

export function getAffectedFiles(baseRef: string, cwd: string): AffectedFilesResult {
    return diffPathSet(cwd, `${baseRef}...HEAD`);
}

function diffPathSet(cwd: string, range: string): AffectedFilesResult {
    const result = gitSafeAtRaw(cwd, 'diff', range, '--name-status', '-M', '-z');
    if (!result.ok) return { ok: false, stderr: result.stderr };
    return { ok: true, files: parseNameStatusOutput(result.stdout) };
}

export function getPathsInRange(rangeExpr: string, cwd: string): string[] | null {
    const result = diffPathSet(cwd, rangeExpr);
    return result.ok ? result.files : null;
}

export function resolveCommit(ref: string, cwd: string): string | null {
    const result = gitSafeAt(cwd, 'rev-parse', '--verify', `${ref}^{commit}`);
    return result.ok ? result.stdout.trim() : null;
}

export function collectImplementChangeSet(
    cwd: string,
    source: { kind: 'branch'; baseRef: string } | { kind: 'session'; fromSha: string },
): { ok: true; paths: string[]; uncommitted: string[]; committed: string[] } | { ok: false; detail: string } {
    const diff = source.kind === 'branch'
        ? getAffectedFiles(source.baseRef, cwd)
        : diffPathSet(cwd, `${source.fromSha}..HEAD`);
    if (!diff.ok) return { ok: false, detail: diff.stderr || 'git diff failed' };

    const status = gitSafeAtRaw(cwd, 'status', '--porcelain=v1', '-uall');
    if (!status.ok) return { ok: false, detail: status.stderr || 'git status failed' };
    try {
        const entries = withoutCanonNodeModulesLinks(parsePorcelainEntries(status.stdout), cwd);
        const uncommitted = [...new Set(entries.flatMap(entry => entry.paths))].sort();
        const paths = [...new Set([...diff.files, ...uncommitted])].sort();
        return { ok: true, paths, uncommitted, committed: diff.files };
    } catch (error) {
        return { ok: false, detail: error instanceof Error ? error.message : String(error) };
    }
}

export function resolveMergeBase(baseRef: string, headSha: string, cwd: string): string | null {
    const result = gitSafeAt(cwd, 'merge-base', baseRef, headSha);
    const sha = result.stdout.trim();
    return result.ok && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(sha) ? sha : null;
}

export function isAncestorCommit(ancestorRef: string, descendantRef: string, cwd: string): boolean {
    return gitSafeAt(cwd, 'merge-base', '--is-ancestor', ancestorRef, descendantRef).ok;
}

export type DeltaFileStat = { path: string; added: number; deleted: number };

export function getDeltaLineStats(prevSha: string, cwd: string, headRef = 'HEAD'): DeltaFileStat[] | null {
    // A rename counted as delete + add may conservatively force a full review.
    const result = gitSafeAtRaw(cwd, 'diff', `${prevSha}..${headRef}`, '--numstat', '--no-renames');
    if (!result.ok) return null;
    const stats = result.stdout.split('\n').filter(Boolean).map(line => {
        const [addedRaw, deletedRaw, ...pathParts] = line.split('\t');
        return {
            path: pathParts.join('\t'),
            added: addedRaw === '-' ? 0 : Number(addedRaw),
            deleted: deletedRaw === '-' ? 0 : Number(deletedRaw),
        };
    });
    return stats.every(stat => stat.path.length > 0 && Number.isFinite(stat.added) && Number.isFinite(stat.deleted))
        ? stats
        : null;
}

export function getTreeDriftFiles(baseRef: string, cwd: string): { files: string[]; ok: boolean; stderr: string } {
    const result = gitSafeAtRaw(cwd, 'diff', baseRef, 'HEAD', '--name-status', '-M', '-z');
    if (!result.ok) {
        return { files: [], ok: false, stderr: result.stderr };
    }
    return { files: parseNameStatusOutput(result.stdout), ok: true, stderr: '' };
}
