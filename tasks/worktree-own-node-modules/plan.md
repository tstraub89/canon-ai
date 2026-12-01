# Implementation Plan: worktree-own-node-modules

> Written by: Claude | Implements: `tasks/worktree-own-node-modules/spec.md`

## ⚠️ Contradiction with the spec: the clone primitive does not clone on macOS (read first)

Checked in this phase on the operator's Mac (Node 24.21.0, libuv 1.52.1, APFS `/System/Volumes/Data`). The checks ran with the sandbox disabled, in a scratch directory on the repo's volume:

| Call | Result |
|---|---|
| `fs.copyFileSync(src, dst, COPYFILE_FICLONE_FORCE)` | `ENOSYS` |
| `fs.promises.copyFile(src, dst, COPYFILE_FICLONE_FORCE)` | `ENOSYS` |
| `fs.promises.cp(src, dst, { recursive, verbatimSymlinks, mode: COPYFILE_FICLONE_FORCE })` (the spec's primitive) | `ENOSYS` |
| `fs.cpSync(...)` with the same options | Succeeds, but a 400 MB file consumed 408,012 KB of free space. It made a byte copy and ignored the force flag |
| `fs.copyFileSync(src, dst, COPYFILE_FICLONE)` (non-force) | Consumed 447,764 KB: a byte copy |
| `cp -c` (control) | Consumed 10,460 KB (noise): a real clone |

Consequences, as the spec is written:
- On macOS with Node 24, the gate's strict copy-on-write probe always fails, so **every worktree falls back to symlinks**. Human Test Plan step 2 ("one line saying dependencies were cloned") cannot pass, and the problem this task fixes stays on macOS, its target platform.
- The spec's "Clone cost, measured" line (`fs.cpSync` with `COPYFILE_FICLONE_FORCE`, 20.7 s, "free disk space did not measurably change") almost certainly measured a byte copy, given the `cpSync` result above.
- AC-3 forbids `cp -c` and requires a force-clone mode. No Node API on this host satisfies both and also clones. Linux was **not checked**. The expectation is that the force mode works only on reflink filesystems (btrfs, XFS with reflink) and that ext4 refuses it, which is the fallback the spec already expects.

Per the phase rules, this plan **does not change the primitive or widen scope**. It implements the spec as written. The design stays correct: everything is safe and falls back to today's symlinks. Swapping the primitive means changing only `cloneTree` / `probeClone` (Step 2). The human must decide on a spec amendment (reroute) before the feature has any effect on macOS. Recorded in `notes.md` with a `[plan]` prefix.

## Approach

Add a new module, `src/orchestrator/worktree-deps.ts`, with two layers:

- **Core** (`runDependencySetup(ctx)`): pure with respect to process state. It takes explicit roots (`repoRoot`, `worktree`, `stagingDir`, `doneMarkerPath`) and injectable `hooks` (clone, probe, rename, same-filesystem check, pause). It returns a data outcome: `messages[]` to print, plus a terminal `{ kind: 'cloned' | 'linked' | 'existing' | 'repaired' | 'noop' | 'abort' }`. It never calls `die`/`info`/`warn` and never reads `REPO_ROOT`. Modeled on the `classifyNodeModulesLinkFromData` shape. Most AC rows can then run **in-process** against real git fixtures, with no node+tsx child at 1–3 s each (Slow Test Discipline).
- **Wrapper** (`setupWorktreeDependencies(taskId, branch)` and `setupTaskWorktreeDependencies(taskIds)`): checks registration, resolves the git-private paths, builds hooks (production by default, or from the `CANON_DEPS_TEST_SEAMS` env var), prints the messages, and calls `die` on `abort`.

`ensureWorktree()` loses all `node_modules` work. `runImplementPhase()` awaits the wrapper right after `ensureBranch()`.

Spec-review nit, incorporated: AC-8(e)–(h) stay as written. They inject an empty directory, a non-empty directory, or a file at a final path during a pause, and they are destination-collision and edit-preservation tests, not containment tests. The implementation assumes workspace parent directories and link targets stay stable within one uninterrupted run (spec Non-Goals, last bullet), and it re-reads on-disk state on every re-entry, as the state table specifies. The plan adds no re-check of link containment at Confirm (spec Known Risks: "Confirm does not re-check links").

### Feasibility check

- **Exists:** confirmed by reading the code. `ensureWorktree`, `probeNodeModulesEntry`, `resolveWorkspaceDirs(repoRoot, { emitWarnings })`, `resolveContainedPath`, `isContainedIn`, `createNodeModulesSymlink` (private), `realpathOrNull` (private) and `isAbsentPathError` (private) are in `src/orchestrator/worktree.ts`. `findExistingWorktreeForBranch` and `worktreePath` are in the same file. `ensureBranch` is in `src/orchestrator/git.ts:401`. `gitSafeAt` (stdin `ignore`, trimmed stdout) and `gitSafeAtRaw` are in `src/orchestrator/git.ts:43-53`. `die`/`info`/`warn` are in `src/orchestrator/cli.ts:177-189` (`die` calls `process.exit(1)`, so it is safe in async code). `readStatus` resolves the worktree's `status.json` first (`resolveTaskCwd`, `src/orchestrator/state.ts:331`), so `branch` is readable right after `ensureBranch()`. Test helpers `runNodeInline`, `runEnsureBranchInline`, `runEnsureWorktreeInline`, `runRealMainWithFakeAgents`, `makeBootstrappedTaskWorktreeFixture`, `makeEnsureWorktree*Fixture` and `commitIgnoreRules` are in `tests/run-task-safety-helpers.ts`. There is no existing env-var test-seam convention in `src/`; only `CANON_*_OVERRIDE` path overrides exist. This plan adds one (`CANON_DEPS_TEST_SEAMS`), read at call time.
- **Real path:** `main.ts:4112` → `runImplementPhase()` (`phases/implement.ts:36`) → `ensureBranch()` (line 87) → `ensureWorktree()` → today's `node_modules` linking (`worktree.ts:334-422`). The new step goes right after line 87. Nothing else on this path does dependency work. `getActiveCwd()` (line 89) only needs the worktree to exist.
- **Callers:** `ensureWorktree` is called only from `ensureBranch` (`git.ts:415`, `git.ts:441`). `ensureBranch` is called only from `runImplementPhase` (src) and from test helpers. `createNodeModulesSymlink` is called only inside `ensureWorktree`, and moves to the new module. `probeNodeModulesEntry`, `resolveWorkspaceDirs` and `resolveContainedPath` are also used by `main.ts:986-1024` (gate exemptions). Their contracts don't change; only their export status or location could, and this plan keeps them in `worktree.ts`. The new wrapper has one production caller (`implement.ts`).
- **Tests that can fail:** AC-1 fails on old code because `node_modules` is a symlink, and because the step function doesn't exist (import error). AC-10 wiring fails if the `await` line in `implement.ts` is deleted, because the real-main test asserts the done marker and the "cloned" line. AC-16 fails if any removal bypasses the helper (grep plus unit test). For K-rows, each pause point is reachable only on the path the row names (listed per test in Step 7).
- **Predicates:** written out in Step 3:
  - done marker absent, empty, unknown, or unreadable;
  - "empty directory" (`lstat` is a directory, not a symlink, and `readdir` returns `[]`); a `readdir` error means uninspectable, which aborts;
  - lockfile absent on both sides versus one side, and a read error (fails closed to fallback);
  - `check-ignore` exit 0 or 1 is OK, anything else fails, and a missing output record fails;
  - link-hop limit 40;
  - the gate's directory-form ignore query, checked in scratch with git, the directory absent, and paths `node_modules/` and `packages/a/node_modules/` through `check-ignore --stdin -z -v -n --no-index`:
    - `node_modules/` ignores both paths, and so does `node_modules`;
    - `/node_modules` ignores only the root, giving the AC-2 workspace row;
    - `node_modules/*` plus `!node_modules/extra` reports the root as ignored by `node_modules/*` (not a `!` pattern), so AC-4(b)'s gate passes as the spec expects;
    - a non-matching path comes back as a record with empty source, line and pattern, and exit 0;
  - containment includes the worktree root itself (`cur === wtReal`), decided below.
- **Scope:** every file in the steps is in the spec's Affected Files. The rebuild touches only `dist/orchestrator/run-task.js`: `grep -rl "Worktree setup aborted" dist/` returns only that bundle. The docs sweep found no stale restatement outside Affected Files: `git grep` over `*.md` hit only `docs/pipeline-orchestrator.md:370` and its mirror. `docs/patterns.md:267` and `:293` still hold (the fallback keeps symlinks), and `CHANGELOG.md` is history. Prompt templates, skills, `.canon/templates/`, the README, `architecture.md` and `product-context.md` don't mention `node_modules` linking.
- **Async/stateful:** the step is async. All file work uses `fs.promises` and the git calls use async `spawn`, so the 30 s heartbeat `setInterval` keeps firing. Re-entry is decided from on-disk state alone (the state table). The only persisted state is the done marker, written by temp file plus rename. Cancellation is SIGKILL at any point, covered by K1–K5. No in-memory state crosses phases. Ownership: the step deletes only under the staging directory (AC-16 helper).

## Steps

### Step 1: Strip `node_modules` work out of `ensureWorktree()` and export what the step reuses

Files: `src/orchestrator/worktree.ts`

1. Delete lines 334–422: the root probe/link block and the whole workspace loop.
2. In the reuse branch (lines 298–304), keep the registration check. Change the registered-reuse message to `` `Worktree already exists: ${wt}` `` with no repair clause, and keep falling through to `info('Worktree ready.')`. The unregistered branch is unchanged.
3. Add `export function missingMainInstallMessage(repoRoot: string): string`. It returns ``Worktree setup aborted: ${repoRoot}/node_modules does not exist, but package.json does. Canon needs the main checkout's dependencies installed to set up task worktrees. Run `npm install` (or `npm ci`) in ${repoRoot} and try again.`` Use it in the existing pre-creation `die` (line 313). The step uses the same builder; one clause builder per patterns §"Build a state-dependent operator message…". The string must not contain `symlinks node_modules` (AC-14).
4. Export `realpathOrNull` and `isAbsentPathError`, which the step needs. Leave `probeNodeModulesEntry`, `resolveWorkspaceDirs`, `resolveContainedPath`, `isContainedIn` and the `NodeModules*` types as they are (already exported).
5. Move `createNodeModulesSymlink` to the new module (Step 2). After this step nothing in `worktree.ts` creates a `node_modules` link.
6. Keep the `.env*` linking (new worktrees only) unchanged, along with `repoModulesSrc` and `repoPackageJson` for the pre-check.

Both `ensureWorktree()` and `ensureBranch()` keep their synchronous signatures (AC-10).

### Step 2: Create `src/orchestrator/worktree-deps.ts`: types, hooks and low-level helpers

Files: `src/orchestrator/worktree-deps.ts` (new)

**Types.**
```ts
export type DoneOutcome = 'clone' | 'symlink' | 'existing';
export type DepsMessage = { level: 'info' | 'warn'; text: string };
export type DepsResult =
  | { kind: 'noop'; messages: DepsMessage[] }
  | { kind: 'cloned' | 'linked' | 'existing' | 'repaired'; messages: DepsMessage[] }
  | { kind: 'abort'; messages: DepsMessage[]; abortMessage: string };
export type PausePoint = 'during-staging' | 'after-checks' | 'after-workspace-renames' | 'after-root-rename' | 'during-fallback';
export interface DepsHooks {
  probeClone(srcFile: string, dstFile: string): Promise<void>;
  cloneTree(srcDir: string, dstDir: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  sameFilesystem(a: string, b: string): Promise<boolean>;
  pause(point: PausePoint): Promise<void>;
}
export interface DepsContext {
  repoRoot: string; worktree: string; stagingDir: string; doneMarkerPath: string; hooks: DepsHooks;
}
```

**Production hooks** (`productionHooks()`):
- `cloneTree`: `fs.promises.cp(src, dst, CLONE_CP_OPTIONS)` with `export const CLONE_CP_OPTIONS = { recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE_FORCE, errorOnExist: true, force: false } as const`.
- `probeClone`: `fs.promises.copyFile(src, dst, PROBE_COPY_MODE)` with `export const PROBE_COPY_MODE = fs.constants.COPYFILE_FICLONE_FORCE`.
- `rename`: `fs.promises.rename`. No pre-check and no retry (spec Implementation Notes).
- `sameFilesystem`: `(await stat(a)).dev === (await stat(b)).dev`.
- `pause`: no-op.

To make AC-3 testable, `productionHooks(ops = { cp: fs.promises.cp, copyFile: fs.promises.copyFile })` takes the two fs functions as a parameter. The unit test passes recording fakes and asserts the captured options: the force-clone mode and `verbatimSymlinks: true`. These two hooks are the **only** clone and probe call sites. Never use `cpSync`, which byte-copies and ignores the mode (see the top section), and never use `cp -c` (AC-3 grep).

**Test seams from the environment** (`hooksFromEnv(env = process.env): DepsHooks`). The wrapper reads this at call time. `CANON_DEPS_TEST_SEAMS` holds JSON; unset means production hooks. Fields:
- `clone`: one of
  - `"copy"`: `fs.promises.cp` with `{ recursive: true, verbatimSymlinks: true }`, no mode. The probe uses plain `copyFile`.
  - `"fail-probe"`: the probe throws `ENOTSUP`.
  - `{ "failAfter": N }`: copy as above, with a `filter` that counts non-directory sources and rejects on the Nth.
  - `"stage-root-as-symlink"`: for the root source, `symlink(src, dst)` instead of copying; workspaces copy.
- `rename`: `{ "failFor": "<worktree-relative final path>" }` throws `EACCES` for that destination; every other rename goes through.
- `sameFs`: `false` makes `sameFilesystem` return false.
- `pause`: `{ "point": PausePoint, "dir": "<abs dir>" }`. At that point, write `<dir>/<point>.reached`, then poll every 25 ms with `setTimeout` (non-blocking) until `<dir>/<point>.release` exists.
- `record`: `"<abs file>"`. Append one JSON line per hook call (`{ "hook": "cloneTree", "src": … }`), so tests can assert "the clone seam is never called".

Unknown or invalid JSON throws, so a typo can't make a test pass vacuously.

**Staging-confined removal (AC-16).**
```ts
export async function removeStagingPath(target: string, stagingDir: string): Promise<void> {
  const t = path.resolve(target), s = path.resolve(stagingDir);
  if (path.basename(s) !== STAGING_NAME || (t !== s && !t.startsWith(s + path.sep))) {
    throw new Error(`Refusing to remove ${target}: not inside the dependency staging directory ${stagingDir}`);
  }
  await fs.promises.rm(t, { recursive: true, force: true });
}
```
This is the **only** `rm`/`unlink`/`rmdir` call in the module. Clean up the probe file by removing all of staging. Overwrite the marker temp file and never delete it.

**Async git helper.** `runGit(cwd, args, input?: Buffer): Promise<{ code: number | null; stdout: Buffer; stderr: string }>` uses `child_process.spawn` with `stdio: ['pipe', 'pipe', 'pipe']`. It collects stdout as a `Buffer[]` with no `maxBuffer`; a 75k-entry `-v -n` output is far beyond `spawnSync`'s 1 MB default. Don't use `gitSafeAt`: its stdin is `ignore` and it trims stdout.

**Link creation.** Move `createNodeModulesSymlink` here as `tryCreateLink(src, dst, strict): { created: boolean } | { abort: string }`. Keep the current semantics and message texts, but return the strict failure as an abort instead of calling `die`. The lenient branch returns `created: false` and pushes today's warning, `Could not repair missing workspace link …`.

**Done marker.** `GIT_PATH_DONE = 'canon-deps-done'`, `STAGING_NAME = 'canon-deps-staging'`.
- `readDoneMarker(p)` reads the file and trims it.
  - `clone`, `symlink` or `existing` → that value.
  - `ENOENT` → `null`.
  - Empty, any other content, or any other read error → push the warning `Ignoring unreadable dependency setup marker at <p>; re-checking node_modules from disk.` and return `null`. The no-marker path never removes a final path, so treating a marker as absent is safe.
- `writeDoneMarker(p, v)` writes `${v}\n` to `${p}.tmp`, overwriting it, and renames it onto `p` with plain `fs.promises.rename`, not the rename hook.

**Small predicates.**
- `entryKind(p)`: `'missing' | 'empty-dir' | 'dir' | 'file' | 'symlink' | 'error'`.
  - Built on `fs.promises.lstat`.
  - For a directory, `readdir(p)` decides between `empty-dir` (zero entries) and `dir`.
  - A `readdir` error gives `error`.
  - `ENOENT` and `ENOTDIR` from `lstat` give `missing`; any other error gives `error`.
- `holdsTrackedFiles(wtReal, rel)`: `runGit(wtReal, ['ls-files', '-z', '--', rel])`. Non-empty stdout → true. Non-zero exit → throws; the caller turns it into an abort (fail closed).
- `toGitRel(wtReal, abs)`: `path.relative(wtReal, abs).split(path.sep).join('/')`.

### Step 3: Core state machine: `runDependencySetup(ctx)`

Files: `src/orchestrator/worktree-deps.ts`

Precondition, checked by the wrapper: the main checkout has a `package.json`, and the worktree is canon's registered task worktree. `wtReal = await fs.promises.realpath(ctx.worktree)`. Compute every final path under `wtReal`; macOS `/tmp` → `/private/tmp`, per notes.md.

**A. Done marker** (`readDoneMarker`):
- `clone` or `existing` → `noop` with no messages.
- `symlink` → **lenient repair** (C), result `repaired`. The marker stays `symlink`.

**B. No marker. Root final path** `rootFinal = wtReal/node_modules`, `rootSource = repoRoot/node_modules`. Use `probeNodeModulesEntry(rootFinal, rootSource)` for the symlink verdict and `entryKind` for the rest:

| Root state | Action |
|---|---|
| `missing` or `empty-dir` | Full setup (D) |
| `symlink`, verdict `verified-symlink` | Lenient repair (C), then write marker `symlink`, result `repaired` |
| `symlink`, verdict `not-exempt` | Abort with today's text: ``Worktree setup aborted: ${rootFinal} is a symlink but does not resolve to ${rootSource} (found: ${resolved ?? 'unresolvable target'}). Remove or fix the stray symlink before retrying.`` |
| `error` | Abort: ``Worktree setup aborted: could not inspect ${rootFinal} (lstat failed).`` |
| `dir` (non-empty) or `file` | Existing row (E) |

**C. Lenient repair.** Port today's reuse loop as it is:
- `resolveWorkspaceDirs(repoRoot, { emitWarnings: false })`.
- Skip a workspace whose source is missing, silently.
- Keep the same info and warn texts for absent, uninspectable, escaping and not-a-directory worktree workspaces.
- `missing` destination → `tryCreateLink(…, strict = false)`, plus ``Symlinked node_modules into worktree workspace '${ws}'.`` when created.
- A wrong-target symlink or an error is ignored.
- First push the repair message `` `Repairing missing workspace links in ${ctx.worktree}.` `` (interpretation recorded in notes: "today's repair message" means the repair clause moved from `ensureWorktree`, and tests match `/repairing missing workspace links/i`).

**D. Full setup** (spec §"Full setup" 1–9):

1. `removeStagingPath(stagingDir, stagingDir)`.
2. If `!existsSync(repoRoot/node_modules)`, abort with `missingMainInstallMessage(repoRoot)`.
3. **Compute the set.** Start with `included = [{ rel: 'node_modules', final: rootFinal, source: rootSource, isRoot: true }]` and `leftovers = []`.
   - Workspaces come from `resolveWorkspaceDirs(repoRoot, { emitWarnings: true })`. Port today's new-worktree eligibility checks and messages exactly (`worktree.ts:362-394` before deletion): skip silently when the source is missing; for an absent worktree workspace, push the info message; for an uninspectable, escaping, unresolvable or non-directory one, push the warning.
   - `final = path.join(resolvedWorkspace, 'node_modules')`.
   - Classify `final`:
     - `missing` or `empty-dir` → included.
     - `symlink` with `verified-symlink` → excluded.
     - `symlink` with `not-exempt` → abort with today's workspace wrong-target text.
     - `error` → abort with today's "could not inspect" text.
     - `file` → excluded.
     - `dir` → `holdsTrackedFiles` true → excluded (the branch's own); false → **leftover**.
   - All aborts in this step happen before anything is written (AC-7).
4. **Gate**, in order. The first hit gives the fallback reason:
   1. Byte-compare `package.json` and each of `package-lock.json`, `npm-shrinkwrap.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lock`, `bun.lockb`, at `wtReal` and `repoRoot`, with `readFile` and `Buffer.equals`. `ENOENT` on both sides → equal. On one side only → reason `` `${name} exists only in ${which}` ``. Different bytes → `` `${name} differs from the main checkout` ``. Any other read error → reason `` `could not read ${name}` ``, which fails closed to the fallback.
   2. Each included `source`, by `lstat`, must be a real directory (not a symlink). Otherwise the reason is `` `${source} is not a real directory` ``.
   3. For each included entry, `hooks.sameFilesystem(path.dirname(stagingDir), path.dirname(final))`. The parent is the worktree's private git directory, which always exists, so this check needs no `mkdir`. False → reason `the task worktree is on a different filesystem from the main checkout`. This runs before any clone hook, so the AC-2 row can assert the clone seam was never called.
   4. Ignore pre-filter: `check-ignore` (helper in Step 4) on `` `${rel}/` `` for each included entry. Any not ignored → reason `` `${rel} would not be git-ignored in the worktree` ``.
   5. Probe: find the first regular file in the first included source with a breadth-first `readdir` and `withFileTypes`, never following links, stopping at the first `isFile()`. None → reason `no regular file to probe for copy-on-write cloning`. Otherwise `mkdir(stagingDir)` (the first point where staging is created) and call `hooks.probeClone(file, stagingDir/probe)`; a rejection gives reason `` `copy-on-write cloning is not available (${err.code ?? err.message})` ``.

   On a gate hit → **fallback** (F).
5. **Stage.** For each included entry at index `i`, `hooks.cloneTree(source, stagingDir/tree-${i})`. The pause point `during-staging` comes after the first tree is staged (K2). A rejection → `removeStagingPath`, then fallback with reason `` `cloning ${source} failed (${code})` ``.
6. **Checks** (Step 4) on the staged trees, `map = included.map(e => [e.final, stagedDir])`, plus the leftovers. Failure → `removeStagingPath`, then fallback with the Check's reason. Then `hooks.pause('after-checks')`.
7. **Place.** Order the workspace entries sorted by `rel`, then the root. Call `hooks.pause('after-workspace-renames')` right before the root rename and `hooks.pause('after-root-rename')` right after it. On each rename failure: `removeStagingPath` (if removal throws, add a warning; don't mask the abort), then abort: ``Dependency setup aborted: could not place ${final} (${code}). Already placed: ${placed.join(', ') || 'none'}. Nothing was removed; inspect or remove these paths, then re-run.``
8. **Confirm.** Each placed path must be a directory by `lstat` and not a symlink. Then `runGit(wtReal, ['status', '--porcelain=v1', '-uall', '-z', '--', ...rels(placed ∪ leftovers)])`. A non-zero exit, or any record, → abort naming the reported paths (strip the 3-character status prefix from each NUL record), with nothing removed. Text: ``Dependency setup aborted: these paths are not git-ignored after placement: ${paths}. Nothing was removed; inspect or remove the placed node_modules directories (${placedList}), then re-run.``
9. `removeStagingPath(stagingDir, stagingDir)`, then `writeDoneMarker('clone')`, then info `` `Dependencies: cloned node_modules into the task worktree (${placed.length} director${…}).` ``. Result `cloned`.

**E. Existing row** (root is a non-empty real directory or a file, no marker):
- `leftovers` = the root, if it is a `dir` without tracked files, plus each eligible workspace final path that is a `dir` without tracked files. Use the same eligibility walk as D3, with `emitWarnings: true` and today's messages.
- Run the Checks with an empty map. Failure → abort: ``Dependency setup aborted: ${reason}. Canon did not remove or link around ${leftoverList}; inspect or remove it, then re-run.``
- Then today's strict new-worktree workspace-link behavior for `missing` workspace final paths only: `tryCreateLink(strict = true)` plus the per-workspace info line. A wrong-target workspace symlink or an `error` aborts with today's texts. A `dir`, `empty-dir` or `file` is left alone.
- Then `writeDoneMarker('existing')` and info `Dependencies: kept the existing node_modules in the task worktree.` Result `existing`.

**F. Symlink fallback(reason)** (spec §"Symlink fallback"):
0. First, `removeStagingPath(stagingDir, stagingDir)`, on every route into F (gate hits included), so no route can leave the probe file or staging behind. AC-2 requires no staging on every row.
1. If `leftovers.length > 0` → abort: ``Dependency setup aborted: ${reason}, and these directories are in the way: ${leftovers}. Canon did not remove them or link around them; inspect or remove them, then re-run.`` Nothing is linked (AC-8(b), (d)).
2. Re-read every included final path with `entryKind`. On `empty-dir`, `dir`, `file` or `error` → abort naming it, creating nothing (AC-8(j)). The text says the path exists where canon would link, and that it was left in place.
3. Root first: `tryCreateLink(rootSource, rootFinal, strict = true)`, then the info `Symlinked node_modules into worktree.` when created. Then `hooks.pause('during-fallback')` (K5). Then each included workspace with strict linking, plus today's per-workspace info line.
4. Push the warning `` `Dependencies: linked node_modules from the main checkout because ${reason}.` `` Write the marker `symlink`. Result `linked`.

**Messages and reasons.** Every fallback reason and abort names the offending path, as AC-5 requires: "each fallback warning names the offending path". Human Test Plan steps 6 and 7 read "linked … because the lockfile differs" and "because a link points outside". Keep the words `differs` and `outside the worktree` in those reasons.

### Step 4: The Checks: walk, ignore query, link resolver

Files: `src/orchestrator/worktree-deps.ts`

`runChecks(wtReal, staged: Array<[final, stagedDir]>, leftovers: string[]): Promise<{ ok: true } | { ok: false; reason: string }>`:

1. **Real directories.** `lstat` each staged dir and each leftover. A non-directory or a symlink fails: `` `${rel} is not a real directory` ``.
2. **Walk.** For each tree, run an iterative stack of `fs.promises.readdir(dir, { withFileTypes: true })`. Never descend into a symlink. Where a dirent's type is unknown (none of directory, file or symlink), classify it with `lstat`. Record every non-directory entry as `{ finalPath, readPath, isSymlink }`. For a staged tree, `finalPath = final + rest` and `readPath` is the staging path. For a leftover, both are the same path.
3. **Links stay inside**: see item 4 for the resolver. It runs before the ignore query, so trees that already fail never reach the git spawn.
4. **Ignored.**
   - Spawn `git check-ignore --stdin -z -v -n --no-index` with cwd `wtReal`. Stdin is the NUL-joined `toGitRel(finalPath)` of all non-directory entries.
   - Parse stdout as 4-field NUL records: `source, linenum, pattern, pathname`. A path is **not ignored** when `pattern === ''` or `pattern.startsWith('!')`.
   - Exit code 0 or 1 → OK. Anything else → fail: `` `git check-ignore failed (${stderr})` ``.
   - The number of records must equal the number of inputs; otherwise fail closed.
   - The first non-ignored path → `` `${rel} would not be git-ignored in the worktree` ``.
   - With no entries at all, skip the spawn.
   - Expose `checkIgnored(wtReal, rels)` for the Step 3 gate's directory-form query too.
5. **Link resolver** (used by item 3). For each symlink entry, call `resolveVirtual(finalPath, map, wtReal)`, a port of the `notes.md` prototype with async `lstat`/`readlink`:
   - Start `cur = '/'` and split the final path into components. Handle `..` with `path.dirname(cur)` and `.` as a no-op.
   - Read `virt(next)`: for each `[final, staged]` in the map, if `next === final` or `next` starts with `final + sep`, read `staged + rest`; otherwise read `next`.
   - `lstat` fails → `dangling` at `next`.
   - Symlink: count a hop and fail with `loop` above 40. An absolute target fails with `absolute`. Otherwise prepend the target's components to the remaining components and continue.
   - At the end, `inside = cur === wtReal || cur.startsWith(wtReal + sep)`. Decision: the worktree root itself counts as inside, because writes through it land in the worktree. `cur` is symlink-free, since every component was `lstat`ed, so the lexical check is exact. **Don't** use `isContainedIn()` here: it calls `realpath`, which can't see the staged copies. This deviation from the spec's non-binding Implementation Notes is recorded in `notes.md`.
   - Failure reasons: `` `${rel} is an absolute link` ``, `` `${rel} links outside the worktree` ``, `` `${rel} dangles` ``, `` `${rel} is a link loop` ``.
   - Memoize `lstat`/`readlink` results by read path within one `runChecks` call. A Map is enough; pnpm trees resolve the same prefixes thousands of times.
   - Export `resolveVirtual` for direct unit tests.
6. The first failure ends the Checks. Order: real directories (1), then links (3), then ignore (4).

### Step 5: Wrapper and implement wiring

Files: `src/orchestrator/worktree-deps.ts`, `src/orchestrator/phases/implement.ts`

```ts
export async function setupWorktreeDependencies(taskId: string, branch: string): Promise<void> {
  const wt = worktreePath(taskId);
  const registered = findExistingWorktreeForBranch(branch);
  if (registered === null || realpathOrNull(registered) !== realpathOrNull(wt)) return;   // silent
  if (!fs.existsSync(path.join(REPO_ROOT, 'package.json'))) return;                      // silent
  const doneMarkerPath = gitPath(wt, GIT_PATH_DONE), stagingDir = gitPath(wt, STAGING_NAME);
  const result = await runDependencySetup({ repoRoot: REPO_ROOT, worktree: wt, stagingDir, doneMarkerPath, hooks: hooksFromEnv() });
  for (const m of result.messages) (m.level === 'info' ? info : warn)(m.text);
  if (result.kind === 'abort') die(result.abortMessage);
}
export async function setupTaskWorktreeDependencies(taskIds: string[]): Promise<void> {
  const s = readStatus(taskIds[0]);
  if (s.worktree !== true || !s.branch) return;
  await setupWorktreeDependencies(taskIds[0], s.branch);
}
```
`gitPath(wt, name)` = `gitSafeAt(wt, 'rev-parse', '--path-format=absolute', '--git-path', name)`. This is a sync one-shot. If it fails, `die` with a message naming the worktree (fail closed). Note `gitSafeAt` trims the output, which is fine for a path.

In `src/orchestrator/phases/implement.ts`, right after `ensureBranch(taskIds, { force });` (line 87), add `await setupTaskWorktreeDependencies(taskIds);` and import it from `../worktree-deps.js`. `worktree: false` tasks get nothing (AC-10).

Import cycle check: `worktree-deps.ts` imports from `worktree.ts`, `git.ts` (`gitSafeAt`), `cli.ts`, `env.ts` and `state.ts`. Nothing imports `worktree-deps.ts` except `implement.ts`. `git.ts` already imports `worktree.ts`, so there is no new cycle.

### Step 6: Comment touch-ups

Files: `src/cli/commands/watch.ts`, `scripts/normalize-dist-paths.mjs`

- `watch.ts:553`: drop "node_modules symlink" from the list of synchronous windows. Dependency setup is async now.
- `normalize-dist-paths.mjs:5-8`: replace the stale `worktree.ts:265` reference and the "canon's worktree setup does this for speed" wording. The new comment says canon's worktree setup may link `node_modules` to the main checkout when it cannot clone it. Keep the regex and the behavior unchanged.

### Step 7: Tests

Files:
- `tests/run-task-safety-helpers.ts`
- `tests/worktree-node-modules-setup.test.ts` (new)
- `tests/run-task-safety-staging.test.ts`
- `tests/run-task-safety-worktrees-pr.test.ts`
- `tests/run-task-ship-worktree-state.test.ts`

**Rule for every test touching this step: pin the outcome with a seam.** A fixture with `node_modules/` ignored and no lockfiles passes the gate, so without a seam it clones on a reflink host and falls back elsewhere. Use `clone: "copy"` when a test expects a clone, and `clone: "fail-probe"` (or a differing lockfile) when it expects symlinks. The real primitive appears only in the AC-3 host-gated leg.

**Helpers** (`tests/run-task-safety-helpers.ts`):
- `makeDepsFixture(dir, opts)`: a real-git main checkout with `package.json` (optional `workspaces: ['packages/*']` plus `packages/a/package.json`), an optional `package-lock.json`, a configurable `.gitignore`, and an installed root `node_modules` holding `pkg/index.js`, `nested/deep/file.txt` and the relative link `.bin/tool -> ../pkg/index.js`. It also takes optional extra `node_modules` entries and symlinks (the AC-5 shapes), an optional workspace install, and `gitConfig`. Returns `{ localDir, worktreesRoot, worktreeDir, branch }`.
- `createTaskWorktree(fixture)`: plain `git worktree add -b` at `worktreesRoot/<id>`, for in-process tests that don't need `ensureBranch`.
- `depsContextFor(fixture, hooks)`: resolves `stagingDir` and `doneMarkerPath` with `git rev-parse --git-path` and returns a `DepsContext` for in-process calls of `runDependencySetup`.
- `copyHooks(overrides)`: in-process hooks equivalent to the env seams. The pause hook is an async callback, so (e)–(h) can mutate the worktree in-process at the pause.
- `runEnsureBranchWithDepsInline(taskId, cwd, worktreesRoot, seams)`: a child that runs `ensureBranch([id])` and then `setupTaskWorktreeDependencies([id])`, with `CANON_DEPS_TEST_SEAMS`. Used by AC-1 and AC-14.
- `runEnsureWorktreeWithDepsInline(taskId, branch, cwd, worktreesRoot, seams = { clone: 'fail-probe' })`: a child that runs `ensureWorktree` and then `setupWorktreeDependencies(id, branch)`. Used by the AC-13 conversions.
- `startDepsChild(script, env, cwd)`: **async** `spawn`, not `runNodeInline`/`spawnSync`, because the parent must be able to SIGKILL a paused child. It returns `{ child, waitForPause(point, dir), release(point, dir), kill(), done: Promise<{ code, signal, stdout, stderr }> }`, and `waitForPause` polls for `<point>.reached` with a timeout. Used by K2–K5.
- `runRealMainWithFakeAgents`: add an optional `extraEnv` parameter for the seams.

**New file `tests/worktree-node-modules-setup.test.ts`.** In-process (`runDependencySetup` with explicit roots) unless marked *child*. Group rows into table loops per patterns §Slow Test Discipline.

- **AC-1** *(child, red-first)*: `runEnsureBranchWithDepsInline` with `clone: "copy"`, the `.gitignore` exactly `node_modules/` and identical `package-lock.json`. Assert:
  - `lstat` reports a directory, not a symlink;
  - the nested file is present;
  - `.bin/tool` resolves under the worktree's realpath;
  - stdout matches `/cloned node_modules/`;
  - the marker reads `clone`;
  - the staging path doesn't exist.
- **AC-2** *(in-process table)*: rows for `package.json` differs, the lockfile differs, the lockfile exists on one side only, the root not ignored (no `.gitignore`), a workspace not ignored (`/node_modules`), the probe fails (`fail-probe`), and `sameFs: false` (with the `record` hook asserting no `cloneTree` or `probeClone` call). Each row asserts:
  - `probeNodeModulesEntry(...).verdict === 'verified-symlink'` for the root and the workspace;
  - a warn message containing the reason;
  - marker `symlink`;
  - no staging left.

  An extra row with `.gitignore` = `node_modules` (no slash) → `cloned`. Set up conditions that would dirty the main checkout **after** the worktree exists (spec AC preamble).
- **AC-3**:
  - Unit: call `productionHooks(recordingOps)` and both hooks, then assert `mode === fs.constants.COPYFILE_FICLONE_FORCE` and `verbatimSymlinks === true`.
  - A grep test: `src/orchestrator/worktree-deps.ts` contains no `cp -c`.
  - A **separate** `test()` with the real primitive: skip with a reason when `probeClone` on a temp file rejects. Otherwise clone a tree, write into the clone, and assert the source is unchanged. **On the operator's Mac this leg skips (`ENOSYS`, see the top section).** Record it as unverified in the handoff, not as Pass (patterns: "A skipped test is unverified").
- **AC-4** *(in-process)*:
  - (a) `{ failAfter: 2 }`.
  - (b) The `node_modules/*`, `!node_modules/extra` and `status.showUntrackedFiles no` fixture, with `node_modules/extra` added to the main checkout after the worktree exists. Assert the pause hook `after-checks` is never called and the warning names `node_modules/extra`.
  - (c) `rename.failFor = 'node_modules'` in a workspace fixture. Assert:
    - the abort names the root and `packages/a/node_modules`;
    - the placed workspace bytes are unchanged (compare a file hash);
    - there is no symlink and no staging;
    - re-running with copy hooks gives `cloned`.
  - (d) The Confirm `.gitignore`-inside-tree fixture: the abort names `node_modules/keep.txt`, the root stays, and there is no marker.
- **AC-5** *(in-process table)*: one row per shape listed in the spec, each asserting the outcome and that the warning names the offending path:
  - links that clone: workspace link, pnpm store link, `.bin` through a linked package directory;
  - links that fall back: `file:` sibling, nested-layout escape `../../../../packages/a` (this row must use the default nested layout, worktrees under `localDir/.canon/worktrees`), absolute, dangling;
  - sources that fall back: the root source a symlink, the workspace source a symlink, `stage-root-as-symlink`.

  After every row, assert that no `cloned` outcome has a symlink at any final path.
- **AC-6**: a cloned root yields cloned workspace directories. A symlinked root (`fail-probe`) yields workspace links plus the info lines. A committed real root directory yields `existing`, workspace links, and the marker `existing`.
- **AC-7**: a committed wrong-target workspace link aborts before writing anything: no staging, no marker, and the `record` hook shows no clone. A wrong-target root symlink with no marker aborts with the today's-text match `/is a symlink but does not resolve to/`.
- **AC-8**:
  - **K1** *(child)*: `git worktree add -b task/<id>` by hand. The status has no branch. `runEnsureBranchWithDepsInline` then records the branch, the root is missing, and the run ends `cloned`.
  - **K2–K5** *(child, `startDepsChild`)*: the pause points are `during-staging` (K2), `after-workspace-renames` (K3, workspace fixture), `after-root-rename` (K4) and `during-fallback` (K5, `fail-probe`, workspace fixture). Each test:
    1. waits for `.reached`;
    2. SIGKILLs the child;
    3. asserts the table's on-disk state;
    4. re-runs without the pause and asserts the table's outcome: K3 `clone` with the placed workspaces excluded and unchanged; K4 `existing`; K5 `symlink` through repair, or full setup if nothing was created.
  - **(a), (b), (d), (i), (j)**: in-process operator-leftover and empty-directory rows.
  - **(e)–(h)**: in-process, the pause hook mutates at `after-checks`, `after-workspace-renames` or `after-root-rename`, as the spec describes. In (g), combine the pause with `rename.failFor = 'node_modules'`.
  - **(c)**: a shared helper snapshots every file under the final paths before the step (path plus content hash). After each row it asserts all of them still exist unchanged, except the empty directory replaced in (e) and (i).
- **AC-9** *(in-process)*:
  - marker `clone` → the `record` hook shows no calls, there are no messages, and a sentinel survives;
  - marker `symlink` → repair plus the repair message;
  - pre-change worktree (verified root symlink, no marker) → repair, the root link is kept, marker `symlink`;
  - wrapper-level *(child)*: a worktree path not registered for the branch gets no output and no marker.
- **AC-10**:
  - *child* `runEnsureWorktreeInline` on a new worktree: no root or workspace `node_modules`.
  - On reuse with a missing workspace link: no link created, and stdout doesn't match `/repair/i`.
  - **Wiring** *(child, real main)*: `makeBootstrappedTaskWorktreeFixture` with `package.json`, `.gitignore` `node_modules/` and an installed `node_modules`; the status set back to `implement: pending`; `runRealMainWithFakeAgents(…, extraEnv: { CANON_DEPS_TEST_SEAMS: '{"clone":"copy"}' })`. Assert the marker `clone` and the "cloned" line. Run the same with `worktree: false` and assert no marker file and no "Dependencies:" output. **Both rows must also assert that implement was reached**, through the `Phase: implement` line or an implementer entry in the fake-agent log. Otherwise an early exit, such as the manifest lint at `implement.ts:44`, passes the negative row vacuously. This phase did not confirm that the bootstrapped fixture reaches implement: it needs a populated `spec.md` with `## Validation Required` and Affected Files. Check `writeAffectedFilesSpec` / `writePopulatedPlan` in the helpers and prove the row red by deleting the `implement.ts` line. This is the only test that fails if that line is deleted.
  - A grep test: `src/orchestrator/worktree.ts` still has `export function ensureWorktree(` and `src/orchestrator/git.ts` still has `export function ensureBranch(`, both without `async`.
- **AC-14** *(child)*:
  - the pre-creation abort (`runEnsureWorktreeInline` with the main `node_modules` removed) — the message matches `/needs the main checkout's dependencies installed/` and doesn't match `/symlinks node_modules/`;
  - the K1 variant with the main `node_modules` removed before the step — the same message from the step.
- **AC-16**:
  - Unit: `removeStagingPath(wt/node_modules, stagingDir)` and `removeStagingPath(wt/packages/a/node_modules, stagingDir)` both reject, and both paths survive.
  - A grep test: `grep -nE "\b(rm|rmSync|rmdir|rmdirSync|unlink|unlinkSync)\(" src/orchestrator/worktree-deps.ts` lines all fall inside `removeStagingPath` (assert by line range).
- **Link resolver unit rows**: `resolveVirtual` on the shapes from the spec's Problem section, under both the nested and the `CANON_WORKTREES_ROOT` layouts. This is cheap and in-process.

**AC-11** (regression guard, passes on current code too): in `tests/run-task-safety-staging.test.ts`, add a QA-artifacts-commit row whose root and `packages/a/node_modules` are real git-ignored directories. In `tests/run-task-ship-worktree-state.test.ts`, add a matching ship-gate row. Model both on the neighbouring `verified-symlink` exemption tests and add them to an existing table loop where one exists. The existing exemption tests stay unchanged.

**AC-12**: no edits to `tests/agent-backend.test.ts` or `src/orchestrator/agents/codex.ts`.

**AC-13 conversions.** Switch each existing test below from `runEnsureWorktreeInline` to `runEnsureWorktreeWithDepsInline` (default seam `fail-probe`, so the symlink expectations still hold on every host), and keep its assertions:
- `run-task-safety-worktrees-pr.test.ts`:
  - default-root create plus teardown (about line 265);
  - wrong-target root (288);
  - destination-escape (307);
  - classify variants (327);
  - wrong-target workspace (360);
  - rerun repairs after a partial abort (402–416);
  - reuse leaves root links (434–450);
  - unsupported-pattern warning (474/478);
  - skip variants (505);
  - source containment (551);
  - unresolvable destination (566);
  - teardown (584).
- `run-task-safety-staging.test.ts`:
  - the gate-exemption setups (1736, 1777, 1811, 1846, 1879);
  - `ensureWorktree creates and reuses …` (2449);
  - prune (2476/2487).

  The prune test needs no `node_modules` and may stay on `ensureWorktree` alone.

Assertions that change meaning:
- "ensureWorktree rerun repairs workspace links after a prior partial-link abort" (`run-task-safety-worktrees-pr.test.ts` ~369–420; body read in this phase). The fixture commits a **wrong-target symlink** at `packages/b/node_modules` on the task branch, has no `.gitignore`, and has an empty main `node_modules`. Under the new design, D.3 aborts full setup on that entry **before anything is written** (AC-7). New expectations:
  1. The first run exits non-zero and `packages/a/node_modules` does **not** exist (the old test asserted a link).
  2. The second run also exits non-zero. The root is still missing and there is no marker, so this is strict full setup again, not lenient reuse. The old test asserted exit 0 and repaired links.
  3. After the test removes the stray `packages/b/node_modules`, the third run exits 0 and links the root plus `a`, `b` and `c` to the main checkout. That is a fallback, because the root isn't ignored and the empty main `node_modules` has no file to probe.

  Rename the test to say what it now checks: "a committed wrong-target workspace link blocks dependency setup until removed". It overlaps AC-7, so fold the AC-7 workspace row into it rather than adding a second child-process test.
- "reuse suppresses repeated unsupported-pattern warnings": after the first step writes the marker `symlink`, the second run takes the repair path with `emitWarnings: false`, so the assertion holds.
- "leaves an existing non-canon worktree untouched": with the step added, it still asserts nothing is created, because the wrapper's registration check fails silently.

Name every changed expectation in the handoff (AC-13). After the conversions, run the whole suite. Any other test that drives implement on a fixture with `package.json` and an installed `node_modules` now runs the step. Set `clone: "fail-probe"` in its env rather than editing assertions, and list it in the handoff.

### Step 8: Docs

Files:
- `docs/pipeline-orchestrator.md`, then `npm run sync-templates` to update `templates/docs/pipeline-orchestrator.md`
- `docs/decisions.md`
- `docs/codebase-map.md`

- `pipeline-orchestrator.md:370`: rename the paragraph **Dependency setup** (or keep the heading text and rewrite the body). It describes:
  - the step at implement entry after the branch is recorded;
  - the gate list;
  - clone versus symlink;
  - the Checks;
  - the outcome line and fallback warnings;
  - aborts naming paths;
  - the workspace rule;
  - the done marker in the worktree's git directory;
  - the final-path rule (never moves or removes anything there except replacing an empty directory; only staging is deleted);
  - on-disk re-entry;
  - that workspace-link repair applies only to linked worktrees.

  Drop "Worktree creation links". Adopter Scope: no canon-ai source paths in this text; it ships.
- Same doc, QA-end paragraph (line 399): add one sentence. Cloned, git-ignored `node_modules` directories never reach this gate, because `git status` doesn't list ignored paths. The symlink exemption remains for the fallback.
- `docs/decisions.md`: a new `## Task worktrees get their own node_modules when cloning is safe (2026-12)` entry in the house format. It records why canon stopped sharing one tree (sandbox, isolation, caches), why it doesn't install, and why the step never moves or removes anything at a final path.
- `docs/codebase-map.md`: add a row `| Worktree dependency setup | \`src/orchestrator/worktree-deps.ts\` | … |`. Change the worktree row (line 41) so it no longer implies `node_modules` linking. Change line 193, "normalizes worktree symlink path comments", to "normalizes path comments from a symlinked `node_modules`".

### Step 9: Build and validate

`npm run build` (commit `dist/orchestrator/run-task.js`), `npm run type-check`, `npm run lint`, `npm test`, `npm run sync-templates:check` and `npm run docs-refs-check`. Report the AC-3 real-clone leg as skipped or unverified wherever it skips. Per the reference memory, the Codex sandbox also skips the `gitDirWritable`-gated worktree tests. Report those rows as unverified, never as Pass.

## Testing Plan

- **Unit, in-process:**
  - option capture for `productionHooks`;
  - `removeStagingPath`;
  - `resolveVirtual` shape table;
  - `readDoneMarker` predicates (absent, empty, unknown, valid);
  - `entryKind` (missing, empty directory, non-empty directory, file, symlink).
- **Integration, in-process with real git fixtures:** AC-2, AC-4, AC-5, AC-6, AC-7, AC-8 (a)–(j), AC-9.
- **Child process:** AC-1, AC-8 K1–K5, the AC-9 unregistered row, AC-10 (`ensureWorktree` alone, plus real-main wiring), AC-14, AC-13 conversions.
- **Manual:** Human Test Plan steps 1–8. **Step 2 is expected to fail on macOS with Node 24 until the clone primitive is amended** (top section). Steps 6–8 should pass.

## Rollback Plan

Revert the commit. Worktrees created under the new code keep whatever they got: a cloned real directory, which is git-ignored and passes the gates as today; or a symlink, which is today's shape. A stray `canon-deps-done` file or `canon-deps-staging` directory under the worktree's git directory is inert and goes when `--ship` removes the worktree. `status.json` is unchanged, and no data migration is needed.

## Open questions recorded (unattended session)

1. **The clone primitive doesn't work on macOS/Node 24** (top section). Proceeding as specified; this needs a human decision before the feature has any effect.
2. "Today's repair message" is taken to be the repair clause moved into the step (`Repairing missing workspace links in <wt>.`).
3. An unreadable or unknown done marker is treated as absent, with a warning.
4. Link containment counts the worktree root itself as inside. It uses a lexical check on the virtually resolved path instead of `isContainedIn()`.
