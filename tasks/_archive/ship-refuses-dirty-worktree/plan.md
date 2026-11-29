# Implementation Plan: ship-refuses-dirty-worktree

> Written by: Claude | Implements: `tasks/ship-refuses-dirty-worktree/spec.md`

## Approach

All runtime logic stays in `shipTasks` (`src/orchestrator/main.ts`) plus a small extension of `applyTelemetryFold` (`src/orchestrator/telemetry-fold.ts`). The new probes are local helpers in `main.ts`, because `git.ts` is not in Affected Files. `shipTasks` gains two new blocks:

- **Pre-gate block.** This covers live-worktree discovery, Decision 1, PR state, Decisions 2 and 3, and the merged-state code-path warning. It runs before the `human_review` gate and before any mutation. To get there, the read-only open-PR lookup and merge-method pre-flight move above the gate.
- **Carry block.** This runs after `mergeOpenPRsAndPull` and its `!merged` safety nets, and before `runPostMergeHook`. It does Decision 4's per-path check across every candidate, then either mirrors the folders or refuses. A refusal first restores the preserved shared-doc dirt.

The worktree copies of carried fragments go to the fold as extra fragment paths. That way the fold's existing all-or-nothing rollback covers them. The rollback now restores each removed copy's file mode and symlink target as well as its bytes (spec-review nit 1). Copy identity is a `(mode, blob id)` pair. Working copies are hashed with `git hash-object --path=<rel>` in their own checkout, so `.gitattributes` filters and eol rules apply (spec-review nit 2).

Why this shape: every Decision is a check or a file copy placed at a specific point on the existing `--ship` path. No guard the spec lists as a Non-Goal changes (`assertTaskBranchPushed`, `assertOriginTaskBranchAbsent`, merge proof, the merge request, teardown).

**Feasibility check**
- **Exists:** I grepped each of these and they exist: `shipTasks`, the `resolveShipCwd`, `readShipStatus` and `readShipBranchName` closures (`main.ts:2452-2482`), `checkPhaseGate` (`validation.ts`, human_pending reason at `:1101`), `lookupPRByBranch`, `readPR` and `isPRMerged` (`forge.ts:80-115`), `findMergedPRNumber`, `getMergedPRHeadSha` and `readSidecarPRNumber` (`main.ts:2054-2091`), `exemptNodeModulesPath(entry, cwd)` (`main.ts:994`, takes a `PorcelainEntry`), `untrackedPorcelainPath`, `mergeOpenPRsAndPull` (`:2236`), `runPostMergeHook` (`:2302`), `classifyAndPreserveSharedDocDirt` with the `restorePreservedSharedDocDirt` closure (`:2365`, `:2619`), `planTelemetryFold` and `applyTelemetryFold` (`telemetry-fold.ts:63-135`), `splitWorktree.worktreePath` (the conventional path under `WORKTREES_ROOT`), `splitState.readStatusFromPath`, `splitState.shellQuoteArg`, and `spawnSync` (already imported in `main.ts`). Test seams: `prepareShipFixture`, `prepareSharedWorktreeShipFixture`, `setupFakeTools` (fake `gh`: `FAKE_GH_OPEN_PR_NUMBER`, `FAKE_GH_MERGED_PR_NUMBER`, `FAKE_GH_PR_STATE`, `FAKE_GH_HEAD_REF_OID`, `FAKE_GH_LOG`, `FAKE_GH_STATE_FILE`), `setupGitArchiveFailure` (the fake-`git` wrapper pattern), the unlink-mock rollback test (`tests/run-task-ship-docs-fold.test.ts:746`), and the post-fold `rename` sentinel test (`:922`).
- **Real path:** `main()` → `shipTasks(taskIds, mergeMethod)` (`main.ts:4240`). For `--ship`, `main()` reads the *main checkout's* `status.json` when it exists (`:4163`), so an invalid worktree copy first fails inside `shipTasks` at the base-branch loop's `readShipStatus` (an uncaught `SyntaxError`). Decision 1 must therefore be the first statement of `shipTasks`. Existing code already does part of the work: the gate already reads the worktree (`tasksRootForGate`). `readShipStatus` already carries the worktree's `status.json` into the archive. The fold already rolls back main-checkout fragment removals. The merge-failure path already restores preserved dirt.
- **Callers:** `shipTasks` has one caller (`main.ts:4240`). `foldTelemetryFragments` has one runtime caller (`main.ts:2770`) and test callers in `run-task-ship-docs-fold.test.ts`. The new parameter is optional, so those are unchanged. `planTelemetryFold` and `applyTelemetryFold` are called only from that test file, and their signatures stay compatible. `assertNoPrMergeInvoked` has seven callers, all in `run-task-ship-proof.test.ts` (`:240-512`), and all are pre-merge aborts, so they keep passing with the REST pattern. If one turns red, it was hiding a real merge: record it, don't weaken the helper. No `checkPhaseGate` caller changes, because the hint is appended in `shipTasks` only.
- **Tests that can fail:** AC-1 and AC-2: an uncommitted worktree `Pass` edit over a committed `human_pending` row. Before the fix, the archive holds `human_pending`. AC-6 and AC-7: before the fix, the run merges (the log has `pulls/<n>/merge`) and deletes the edit. AC-10: before the fix, there is a phase-guard message or an uncaught `SyntaxError`. AC-17 (i)–(iv): before the fix, the run archives without refusing. AC-5 (a)–(c): with the conflict check removed, the mirror archives the worktree's older copy. AC-13 (b) unit test: a forced unlink of the worktree copy, with the rollback restoring bytes only, loses the executable bit, which the test asserts. AC-15: the old `/pr merge/` helper doesn't throw on a REST line. Step 7 requires each red-first test to be shown red before the fix, by stashing the `src/` change.
- **Predicates:** Behind count: an empty or `NaN` parse is a probe failure, `0` is OK, and `>0` refuses. Branch read: `refs/heads/<b>` is on the branch, `HEAD` is detached, and anything else is another branch. The worktree registry skips `prunable` entries and missing directories, and the first entry is the main checkout. A copy is absent, regular (`100644`/`100755`), a symlink (`120000`), or *other* (a directory, gitlink, or socket). *Other* is a probe failure. It never equals a file copy and is never written. Sidecar: a non-numeric value is `null` (existing). A sidecar PR that isn't `MERGED` into the base, or has no head SHA, is *Other*. Porcelain `-z`: an empty output means clean. A record shorter than 4 characters, or a rename with no second path, means unparseable output, which refuses (AC-14). Under `core.fileMode=false`, a regular working file's mode comes from its index entry, falling back to `100644` (Known Risks).
- **Scope:** Every file the steps change is in Affected Files. The new test file and `tests/run-task-ship-helpers.ts` are listed. `tests/run-task-safety-helpers.ts` is listed conditionally, and Step 8 needs it for a real-worktree full-send fixture. `docs/decisions.md` is not touched (see notes).
- **Async/stateful:** Everything is synchronous. The state that matters across runs is the files left in the main checkout's `tasks/<id>/` after a failure between the carry and the fold. Decision 3's same-copy rule accepts them on a re-run, and the re-run carries them again. Ownership: the main checkout's `tasks/<id>/` is written only by the carry. The worktree is written only by the fold's removal of its fragment copies. Nothing is cached between `shipTasks` calls, and the registry is parsed once per run, inside the run (patterns: "Don't introduce orchestrator state that lives only in memory").

**Plan-level calls (unattended; recorded in notes.md):**
1. **Decision 7's hint is added only when the gate reason is the human_pending refusal** (`/unresolved human_pending check/`). A missing-`handoff.md` refusal gets no "resolve the row" line. This follows the Decision's title, "The `--ship` human_pending refusal says what to do next".
2. **A failing `git worktree list` is held until the PR state is known.** It refuses in the open and merged states, as the Probe failure row says. In the *Other* state it is ignored, so Decision 1 cannot run there and `--ship` behaves as today. Discovery has to run before any status read, but the state is only known after the PR lookups.
3. **A discovered worktree whose task `status.json` (read from that worktree) has `worktree !== true` gets Decision 1 and nothing else.** This keeps the Non-Goal "no check or carry for `worktree: false` tasks".
4. **Merged state through the sidecar** means `readPR(n)` reports `state === 'MERGED'`, `baseRef === baseBranch`, and a 40-hex `headSha`. Any other result is *Other*.

## Steps

### Step 1: Test helpers: fix `assertNoPrMergeInvoked`; add a real-worktree ship fixture and fake-tool seams

Files: `tests/run-task-ship-helpers.ts`

- `assertNoPrMergeInvoked`: change the pattern to `/pulls\/\d+\/merge\b/`. `mergePR` logs `api -X PUT repos/{owner}/{repo}/pulls/<n>/merge -f merge_method=<m>` (`forge.ts:114`), and `run-task-ship-docs-fold.test.ts:739` already matches that shape.
- Add `prepareWorktreeShipFixture(dir, taskIds, options)`. It returns `{ localDir, originDir, worktreeDir, branch, tip, fakeTools, env }`.
  1. `makeGitFixture(dir, options.initialFiles)`. Commit a pre-implement scaffold for each task to `main` and push it: `status.json` with `worktree: true`, `branch: ''`, at `spec` done. This is the copy AC-10's deleted case expects in the main checkout.
  2. `git worktree add <dir>/worktrees/<taskIds[0]> -b task/<taskIds[0]> main`.
  3. In the worktree, write each task's `makeHumanReviewStatus(id, branch)` with `worktree: true` and `base_branch: 'main'`, a `handoff.md` with a Validation Outcomes table (option `pendingRow: boolean`), a `done.md` with `## Follow-ups` `None.`, and `options.taskFiles`. Commit and push with `-u`. `tip` is that commit.
  4. Optionally write `tasks/<id>/.pr-number` in the worktree (option `sidecar`).
  5. Merged-content option `merge: 'none' | 'squash'`. For `'squash'`, use a new helper `squashMergeOnOrigin(dir, originDir, ref)`: clone, `checkout main`, `git merge --squash <ref>`, commit, push `main`. Don't use `simulateMergeOnOrigin`: it rewrites `status.json`, so the merged task folder would differ from the branch, and AC-5 needs them equal outside the listed path. Then `git -C localDir pull --ff-only origin main` only when `options.syncBase` is set (the merged state). The open state leaves the pull to `--ship`.
  6. `env` sets `CANON_WORKTREES_ROOT: <dir>/worktrees` and leaves `CANON_TASKS_DIR_OVERRIDE` unset. That makes the worktree conventional, which is discovery (a).
- Add `setupGitSubcommandFailure(scriptDir, realGit, guards: string[][])`. It writes a fake `git` that exits 1 with `simulated <args> failure` when `"$@"` starts with any guard's arguments, and otherwise runs `exec realGit "$@"`. Follow the `setupGitArchiveFailure` shape. AC-14 uses it for `worktree list`, `status --porcelain=v1`, `fetch origin +refs/heads/…`, `rev-list --count`, `rev-parse --symbolic-full-name`, and `ls-tree -r -z`. Match on leading arguments only.
- Add `hideGhFromWhich(scriptDir)`. It writes a fake `which` that exits 1 for `gh` and otherwise runs `exec /usr/bin/env which "$@"`. Resolve the real `which` once with `execFileSync('which', ['which'])` and exec that absolute path, so the fake doesn't recurse. AC-9 (i) needs it, because `isCommandAvailable` uses `which` and a real `gh` may be installed.
- Add `squashMergeOnOrigin`, and a `materializeWithoutTracking(localDir, ref)` that runs `git fetch origin +<ref>:refs/canon-test/pr-head`. AC-5 needs the PR head B available locally while `origin/<branch>` stays at A, and `git fetch origin <branch>` would move the tracking ref.

Add a direct test for the helper in the new test file (Step 7, AC-15): a log with a REST merge line makes it throw, and a log of only GETs passes.

### Step 2: Telemetry fold: consume carried worktree fragment copies, with identity-preserving rollback

Files: `src/orchestrator/telemetry-fold.ts`

- `planTelemetryFold(repoRoot, taskIds, taskDirFor, carriedTaskDirs?: ReadonlyMap<string, string>)`. After the existing per-task loop, for each `taskId` in `taskIds` order that has an entry in `carriedTaskDirs`, and each `kind.name`, read `path.join(carriedTaskDirs.get(taskId), kind.name)` with `readOptional`. When it is present, push `{ path, content }` onto `fragments`. **Do not fold it.** After the carry, it is the same copy as the main-checkout fragment that was already folded.
- `foldTelemetryFragments(repoRoot, taskIds, taskDirFor, carriedTaskDirs?)` passes it through. Existing call sites stay valid.
- `applyTelemetryFold`: just before each `fs.unlinkSync(fragment.path)`, record the identity: `const st = fs.lstatSync(fragment.path)` and `const link = st.isSymbolicLink() ? fs.readlinkSync(fragment.path) : null`. Push `{ fragment, mode: st.mode & 0o7777, link }` onto `deleted` only after the unlink succeeds, as today. Rollback restores each one:
  ```ts
  if (entry.link !== null) fs.symlinkSync(entry.link, entry.fragment.path);
  else { fs.writeFileSync(entry.fragment.path, entry.fragment.content, 'utf8'); fs.chmodSync(entry.fragment.path, entry.mode); }
  ```
  `chmodSync` is needed because `writeFileSync`'s `mode` is masked by umask and doesn't apply to an existing file. Keep `TelemetryFoldPlan['fragments']` as `{ path, content }` so test callers compile unchanged. Use a local `deleted` element type.
- A symlinked fragment: `readOptional` follows the link, so the fold reads the target's content (unchanged behavior). The unlink removes the link only, and the rollback re-creates the link.

### Step 3: Worktree-state helpers in `main.ts`

Files: `src/orchestrator/main.ts`. Put them next to the other ship helpers, above `shipTasks`, and export only what Step 7's unit tests need.

- `type WorktreeRegistryEntry = { path: string; real: string; branchRef: string | null; detached: boolean; prunable: boolean }`. `readWorktreeRegistry(): { ok: true; entries } | { ok: false; stderr }` uses `splitGit.gitSafeAtRaw(REPO_ROOT, 'worktree', 'list', '--porcelain')` and parses stanzas separated by blank lines (`worktree `, `branch refs/heads/…`, `detached`, `prunable`). `real` is `fs.realpathSync(path)`, or `null` when the directory is missing. Skip entries that are `prunable` or have `real === null`, and skip the entry whose `real` equals `realpath(REPO_ROOT)`.
- `parsePorcelainZ(stdout): PorcelainEntry[] | null`. Split on `\0` and drop the trailing empty string. Each record is `XY<space><path>`, with no trimming. When `X` or `Y` is `R` or `C`, the *next* token is the source path, and the entry's `paths` are `[new, old]`. Set `raw` to the record. Return `null` for a record shorter than 4 characters, for `record[2] !== ' '`, or for a rename with no next token. Don't use `parsePorcelainEntries`: it trims, and AC-3 has a name ending in a space.
- `type CopyId = { kind: 'absent' } | { kind: 'blob'; mode: '100644' | '100755' | '120000'; oid: string }`.
  - `committedCopies(cwd, taskId): Map<string, CopyId> | null` uses `gitSafeAtRaw(cwd, 'ls-tree', '-r', '-z', 'HEAD', '--', `tasks/${taskId}/`)` and parses `<mode> <type> <oid>\t<path>`. A mode outside `100644`, `100755` or `120000` returns `null`, which is a probe failure.
  - `workingCopy(cwd, rel, fileModeFromIndex: Map<string,string> | null): CopyId | null`. If `lstat` gives ENOENT, the copy is absent. A symlink is mode `120000`, with its oid from `spawnSync('git', ['hash-object', '--no-filters', '--stdin'], { cwd, input: fs.readlinkSync(abs) })`. A regular file is mode `100755` when `st.mode & 0o111` and otherwise `100644`. When `fileModeFromIndex` is set (`core.fileMode=false`), use `fileModeFromIndex.get(rel) ?? '100644'` instead. Its oid comes from `gitSafeAt(cwd, 'hash-object', `--path=${rel}`, '--', rel)` (nit 2: path filters apply). Anything else, or a hash failure, returns `null`.
  - `readFileModeOverride(cwd): Map | null | 'error'`. `git config --type=bool --get core.fileMode`: exit 1 (unset) or `true` gives `null`. `false` loads `git ls-files -s -z -- tasks/` into a map. Any other failure is `'error'`.
  - `sameCopy(a, b)`: both absent, or both `blob` with equal `mode` and `oid`.
- `listTaskFolderFiles(cwd, taskId): string[] | null` uses `git ls-files -co --exclude-standard -z -- tasks/<id>/`.
- `classifyWorktreeDirt(entries, wtCwd, shippedIds)` returns `{ codePaths: string[]; taskChanges: Map<taskId, string[]> }`. For each path of each entry, a path under `tasks/<shippedId>/` is a task change for that id. Otherwise it is a code path, unless it is exempt: `exemptNodeModulesPath(entry, wtCwd) !== null`, or an untracked, slash-free `.env*` entry that is a symlink whose `realpath` equals `realpath(REPO_ROOT/<name>)`. Classify both paths of a rename.

### Step 4: `shipTasks` pre-gate block (Decisions 1, 2, 3; merged warning; state)

Files: `src/orchestrator/main.ts` (`shipTasks`)

Required order (each item precedes the next):

1. **Discovery and Decision 1, as the first statements.** Skip this block when `CANON_TASKS_DIR_OVERRIDE` is set. Call `readWorktreeRegistry()` and keep a failure as `registryError`. For each `taskId`, match the entry whose `real` equals `realpath(splitWorktree.worktreePath(taskId))`. Build `live: Map<real, { cwd, entry, taskIds: Set<string> }>`. For each matched task, check `<cwd>/tasks/<id>/status.json` with `splitState.readStatusFromPath` in a try/catch. When the file is missing, unreadable or invalid, call `splitCli.die`:
   `--ship aborted: <cwd>/tasks/<id>/status.json is missing|not valid JSON|invalid (<message>). Restore a valid copy from git (for example \`git -C <q(cwd)> checkout HEAD -- tasks/<id>/status.json\`) and re-run --ship.`
   This prints no stack trace. Distinguish ENOENT, `SyntaxError` and validation errors only in the wording.
2. **Existing base-branch loop and phase guard.** These are unchanged. Then add the (b) resolution: for each task, `const cwd = resolveShipCwd(taskId)`. When `cwd !== REPO_ROOT`, the realpath is not already in `live`, and it equals a registry entry's `real`, add it. Run the same Decision 1 check there. When it is already in `live`, add the `taskId` to that entry's set, so a shared worktree is checked once with every bundle member. Then apply plan-level call 3: drop each `taskId` whose worktree-side status has `worktree !== true`, and drop any worktree left with no tasks.
3. **Move the snapshot loop** (`taskSnapshots` and `branchByTaskId`, `:2547-2564`) above the gate. It is read-only.
4. **Move the open-PR lookup and merge-method pre-flight** (`:2566-2595`) above the gate, unchanged.
5. **PR state per branch:** `'open' | 'merged' | 'other'`. A branch is `open` when it is in `openPRByBranch`. Otherwise, only for branches with a live worktree and only when `ghAvailable`, it is `merged` when one of these holds:
   - the first task's worktree sidecar (`readSidecarPRNumber(id, <cwd>/tasks/<id>)`) passes plan-level call 4;
   - with no sidecar, `findMergedPRNumber(branch, baseBranch)` is non-null and `getMergedPRHeadSha(n)` is non-null.

   Everything else is `other`. A task's state is its branch's state. After this, if `registryError` is set and any branch is `open` or `merged`, die: `--ship aborted: could not list git worktrees (git worktree list): <stderr>. Nothing was changed; re-running --ship is safe.`
6. **Probes for each live worktree whose branch state is open or merged.** Run the open-only probes only in the open state. A failing probe dies, naming the probe, with `Nothing was changed; re-running --ship is safe.`
   - Open only: `gitSafeAt(cwd, 'fetch', 'origin', `+refs/heads/${b}:refs/remotes/origin/${b}`)`. Then `gitSafeAt(cwd, 'rev-parse', '--symbolic-full-name', 'HEAD')`. When the result is `refs/heads/<b>`, run `gitSafeAt(cwd, 'rev-list', '--count', `HEAD..origin/${b}`)`. A non-integer result is a probe failure.
   - Both states: `gitSafeAtRaw(cwd, 'status', '--porcelain=v1', '-uall', '-z')`, then `parsePorcelainZ`. A `null` result is a probe failure (`unparseable git status output`). Then `classifyWorktreeDirt`.
7. **Decision 2 (open):** collect problems for every open-state worktree: code paths, detached `HEAD`, another branch, behind by N. Die once, with every problem for every worktree:
   - Code paths: `These uncommitted changes in <cwd> are not part of the PR:\n    <path>…\n  Commit and push them to <b>, or revert them, then re-run --ship.`
   - Detached: `<cwd> has a detached HEAD, not <b>. Check out the branch: git -C <q> checkout <b>`.
   - Other branch: `<cwd> has <other> checked out, not <b>. …checkout <b>`.
   - Behind: `<cwd> is N commit(s) behind origin/<b>. Pull: git -C <q> pull --ff-only origin <b>`.

   A worktree with code paths and task-folder changes lists only the code paths (AC-6). Task changes are never listed here.
8. **Decision 3 (open or merged, carry candidates only):** for each candidate task, run `gitSafeAtRaw(REPO_ROOT, 'status', '--porcelain=v1', '-uall', '-z', '--', `tasks/${id}/`)` and parse it. Load the mode override for both checkouts. For each listed path (both sides of a rename), compare `workingCopy(REPO_ROOT, p)` with `workingCopy(wtCwd, p)`. A `null` on either side is a probe failure. When they are not `sameCopy`, it conflicts. On any conflict, die:
   `The gate reads the worktree's copy of these task files, but the main checkout has different uncommitted versions:\n    <paths>\n  Move each edit into <wt>/tasks/<id>/ or revert it in the main checkout (an earlier interrupted --ship may have left it), then re-run --ship.`
   Gitignored files never appear (`-uall` without `--ignored`), which covers AC-17 (vi).
9. **Merged-state warning:** for merged-state worktrees with code paths, warn `These uncommitted changes in <cwd> are not part of the merged PR and will be deleted when the worktree is removed:` followed by the paths.
10. **Gate with hint:** in the existing gate loop, when `!gateResult.ok`, the task has a live worktree in the open or merged state, and `/unresolved human_pending check/.test(gateResult.reason)`, append this (no `--push` mention):
    `\n  Next step: resolve the row (or add an "Acknowledged:" waiver to done.md) in <wt>/tasks/<id>/, then re-run \`canon run <ids> --ship\`. No commit or push is needed, unless --ship then stops on a conflict with the merged task folder; then follow that message.`
    Otherwise the message is byte-identical to today's.

Keep the computed `carryCandidates: Array<{ taskId, wtCwd }>` (state open or merged, non-empty `taskChanges`) for Step 5. Everything from `assertTaskBranchPushed` (`:2608`) to `mergeOpenPRsAndPull` stays in its current order.

### Step 5: `shipTasks` carry block (Decision 4), restores (Decision 6), fold wiring (Decision 5)

Files: `src/orchestrator/main.ts` (`shipTasks`)

- Factor the merge-failure restore (`:2684-2689`) into `const restoreThenDie = (message: string): never => { try { restorePreservedSharedDocDirt(); } catch (error) { warn(…same text…); } return splitCli.die(message); }`. Use it for the merge failure, the Decision 4 refusal and probe failures, and the merge-proof die (`:2735`). The fold-failure path already restores. Leave it as is.
- **Right after the `if (!merged) { … }` safety nets and before `runPostMergeHook()`**, when `carryCandidates.length > 0`:
  1. For each candidate, build the path set: the `committedCopies(wt, id)` keys ∪ `listTaskFolderFiles(wt, id)` ∪ `listTaskFolderFiles(REPO_ROOT, id)`. For each path, compute `committed` (absent if not listed), `wtWorking`, and `mainWorking`. Any `null` means `restoreThenDie('--ship aborted after the merge: could not compare task files for <id> (<probe>): <stderr>. The PR is merged; re-running --ship picks up at cleanup.')`.
  2. A path conflicts when `!sameCopy(main, committed) && !sameCopy(main, wtWorking)`. Collect conflicts for **all** candidates before writing anything.
  3. Any conflict calls `restoreThenDie` with this message: each `tasks/<id>/<path>`; `The merged task folder changed these files, but the worktree's copy does not include that change.`; `The PR is merged; re-running --ship picks up at cleanup.`; `For each listed path, make the worktree's copy (<wt>/…) and the main checkout's copy the same, holding the content to archive. The main checkout holds the merged version; for a file you also edited in the worktree, combine both. Then re-run --ship.`. Don't mention branches, reset, fast-forward, or removing the worktree (AC-5 (a) asserts that).
  4. With no conflict, mirror each candidate. For each path where `!sameCopy(mainWorking, wtWorking)`: when `wtWorking` is absent, `fs.rmSync(mainAbs, { force: true })`. Otherwise, `fs.mkdirSync(dirname, { recursive: true })`, `fs.rmSync(mainAbs, { force: true })` (so a symlink at the destination is never followed), and then either `fs.symlinkSync(fs.readlinkSync(wtAbs), mainAbs)` or `fs.copyFileSync(wtAbs, mainAbs)` plus `fs.chmodSync(mainAbs, mode === '100755' ? 0o755 : 0o644)`. Paths outside the set (gitignored, such as `.pr-number` and `.canon-run.log`) are untouched on both sides. A write error goes through `restoreThenDie` with the cleanup-rerun wording.
  5. Record `carriedTaskDirs.set(id, path.join(wt, 'tasks', id))`.
- Change the fold call to `foldTelemetryFragments(REPO_ROOT, taskIds, taskDirForRepoRoot, carriedTaskDirs)`.
- The archive loop, teardown and commit are unchanged (Interaction Dependencies).

### Step 6: Help text

Files: `src/orchestrator/cli.ts`

Extend the `--ship` block (`:48-54`) with lines in the same 22-column indent:
- `With a task worktree, uncommitted edits in its tasks/<id>/ folder are archived` / `without a commit or push; --ship stops if the merged task folder changed a file` / `the worktree's copy lacks.`
- `With an open PR it refuses first when the worktree has uncommitted code outside` / `the task folder, is not on the task branch, or is behind origin.`

No test pins this text (grepped).

### Step 7: New test file `tests/run-task-ship-worktree-state.test.ts`

Files: `tests/run-task-ship-worktree-state.test.ts`

Use `prepareWorktreeShipFixture` (Step 1) and `runCanon(localDir, [...ids, '--ship'], fakeTools, { ...env, FAKE_GH_LOG, … })`. Open state: `FAKE_GH_OPEN_PR_NUMBER`, `FAKE_GH_PR_HEAD: branch`, `FAKE_GH_PR_BASE: 'main'`, `FAKE_GH_PR_STATE: 'MERGED'` (so the post-merge `readPR` proves the merge), `FAKE_GH_HEAD_REF_OID: tip`, with `merge: 'squash'` pre-applied on origin. Merged state: no open number, plus `FAKE_GH_MERGED_PR_NUMBER`, `syncBase: true`, and origin's task branch deleted. Shared assertion helpers:
- `expectNoMergeRequest(log)` is the fixed `assertNoPrMergeInvoked`.
- `expectNoTaskBranchPush(originDir, branch, before)` compares `git --git-dir origin rev-parse refs/heads/<b>` with `before`.
- `expectMainUnchanged(localDir, snapshot)` compares the current branch and `git status --porcelain` output.
- `archived(localDir, id, file)` reads `git show main:tasks/_archive/<id>/<file>` (the committed base, not just disk).

Before each red-first case, assert the derived phase is `human_review` from `status.phases` (patterns: "Prove each regression test can fail").

One `void test` per AC, with table rows where the spec gives a table:
- **AC-1, AC-2:** as specified.
- **AC-3:** rows for untracked, deleted, renamed (`git mv` then uncommitted), staged plus different unstaged, `status.json` edit, `.pr-number` gitignored on both sides (seed a different `.pr-number` in each checkout; assert it is not in the committed archive, and the carry neither overwrote nor deleted the main checkout's copy, so it sits in `tasks/_archive/<id>/` on disk with its original content), a name with a space, a name ending in a space, and mode-only (`chmod +x`). The CRLF row: commit `.gitattributes` with `tasks/** text eol=crlf` in the initial files and an LF-committed `tasks/<id>/notes.md`, and check the worktree copy is CRLF on disk.
- **AC-4:** a post-merge hook in the fixture's `.canon/hooks/post-merge.sh` that copies `tasks/<id>/handoff.md` to a file outside the repo; a `done.md` follow-ups row; a `quality-log.md` fragment written by running `canon task phase <id> qa done` in the worktree, or by writing the same row shape. Assert exactly one row in `docs/task-quality-log.md`.
- **AC-5 (a)–(d):** B is created by a second clone on `task/<id>`, pushed, `materializeWithoutTracking(localDir, 'refs/heads/task/<id>')`, `squashMergeOnOrigin` of B, the main checkout pulled, then `git push origin --delete task/<id>` from the second clone. Assert `git -C localDir rev-parse origin/task/<id>` still equals A. For (c), open state with `merge: 'squash'` plus an extra base commit on origin `main` touching `tasks/<id>/notes.md` before the squash. The worktree's `notes.md` is unchanged. Each re-run asserts exit 0, no `not on origin` text, and the `git -C wt rev-parse HEAD` equals A at re-run start.
- **AC-6, AC-7, AC-8, AC-10, AC-11 (b), AC-14, AC-15, AC-17:** as specified. AC-11 (b): run a plain `canon run <id>` at `human_review` (the stamp refresh), or write the stamp change to the worktree's `status.json` directly if a plain run spawns agents in the fixture; prefer the real run. AC-14: `setupGitSubcommandFailure` per row; the unparseable row uses a fake `git` that prints `XY` garbage for `status --porcelain=v1`.
- **AC-9:** (i) `hideGhFromWhich`; (ii) no `FAKE_GH_*` PR numbers. "Identical to pre-fix output": before implementing Steps 3–5, run the AC-9 fixtures against the pre-fix code, capture stdout and stderr with the temp dir replaced by `<TMP>`, and pin that normalized text in the test. Record the captured strings in the handoff.
- **AC-12:** no new test. The listed suites must pass unchanged.
- **AC-13:**
  - (a) Build two tasks in one worktree (the leader's) on the `prepareSharedWorktreeShipFixture` model, with bare origin, matching base `main`, and `CANON_WORKTREES_ROOT` set, so the secondary is discovery (b).
  - (b) The unit test calls `planTelemetryFold(dir, [id], mainDir, new Map([[id, wtDir]]))` with an executable `metrics.md` (`0o755`) in both dirs, plus one fragment that is a symlink in the worktree copy. Mock `fs.unlinkSync` to throw on the worktree copy's path. Assert the shared docs equal their pre-fold content, and every fragment path has its content, `lstat` mode bits and `readlink` target. This fails with today's rollback.
  - (b) end to end: three runs, each followed by a clean re-run that asserts exit 0, edits archived, and each fragment row exactly once:
    1. Fold failure: a malformed `docs/task-quality-log.md`, as in `run-task-ship-docs-fold.test.ts:619`.
    2. Merge-proof failure: the merged state with a sidecar and `FAKE_GH_BASE_REF_NAME: 'release/v1'`; clear the cause by re-running with `main`.
    3. Decision 4 refusal: resolved as in AC-5 (a).
  - (c) A real-worktree carried task with the `tasks/_archive/<id>/sentinel.md` rename-failure trick (`run-task-ship-docs-fold.test.ts:931`). Assert the post-fold hint, folded logs present, and no `metrics.md` in either checkout.
  - (d) `FAKE_GH_MERGE_FAIL: '1'` with `FAKE_GH_PR_STATE: 'OPEN'`.
  - (e) Seed a pure-append telemetry suffix and assert it is restored after the merge-proof failure and after the Decision 4 refusal.

Before writing the fix code, show red: write AC-1, AC-6, AC-10 and AC-17 (i) first, run them against the unmodified `src/`, and confirm they fail for the stated reason. Record that in the handoff.

### Step 8: AC-11 (a): full-send tail then `--ship` in a real worktree

Files: `tests/run-task-safety-worktrees-pr.test.ts`, `tests/run-task-safety-helpers.ts`

`setupFullSendTailFixture` uses `CANON_TASKS_DIR_OVERRIDE` with a renamed clone, so it never reaches a live worktree. Add `setupFullSendTailWorktreeFixture(dir)` to `run-task-safety-helpers.ts` with the same task status and `handoff.md`, but in a main clone plus `git worktree add <dir>/worktrees/task-a -b task/task-a`, with no override. Use the ship helpers' `setupFakeTools` (its fake `gh` handles `POST /pulls` and `PUT …/merge` via `FAKE_GH_STATE_FILE`). The test:
1. Runs `canon run task-a --full-send --force` with `CANON_WORKTREES_ROOT` and `FAKE_GH_STATE_FILE`, and asserts exit 0 and an uncommitted worktree `status.json` with `human_review` `done`.
2. Runs `squashMergeOnOrigin` of the pushed branch.
3. Runs `--ship` with the same state file and `FAKE_GH_HEAD_REF_OID` set to the pushed tip, and asserts exit 0 and the archived `status.json` with `human_review` `done`.

If the full-send tail can't run in that fixture for a reason unrelated to this task, record it in the handoff as a deviation, rather than silently falling back to writing the status by hand.

### Step 9: Docs, skill, mirrors

Files: `docs/pipeline-orchestrator.md`, `.claude/skills/canon-pipeline/SKILL.md`, `.claude/skills/canon-pipeline/recovery.md`, the `templates/` mirrors (generated)

- In `docs/pipeline-orchestrator.md` §"Shipping & Post-Merge Reconciliation" (`:600`), add a **Task worktree state at `--ship`** paragraph after "Shared-doc dirt at `--ship`" (`:608`). Cover the open, merged and other states, Decision 1, the open-PR refusals, the main-checkout conflict refusal, the carry and its per-path safety condition, the merged-folder conflict refusal and its in-place resolution, the merged-state code-path warning, and that *Other* is unchanged. Use no canon-ai paths (Adopter Scope).
- Ordered steps (`:610`): renumber. Insert after (1): the live-worktree checks and refusals (before the gate). Insert after (5): the carry or conflict refusal.
- In "Failure after the telemetry fold" (`:612`), add a sentence saying the fold also removes the worktree's copies of carried fragments in its all-or-nothing step. Failures before the fold succeeds can be re-run; failures after it still need this manual recovery.
- Flag table `--ship` row (`:107`): add one sentence on each.
- `SKILL.md` §ship (`:89-103`): resolved manual checks and other task-folder edits in the worktree need no commit or push before `--ship`, unless it stops on a conflict with the merged task folder (follow its message). Uncommitted code outside the task folder must be committed and pushed to the PR first. Checklist line 1 (`:186`) becomes "Working tree clean inside the worktree outside `tasks/<id>/` (no uncommitted code)". In the wrong-phase recovery (`:96-103`) and `recovery.md` §"`--ship` refuses: wrong phase" (`:106-117`), add: "These edits are archived by `--ship` without a commit or push."
- Run `npm run sync-templates`, then `npm run sync-templates:check`.

### Step 10: Build and validate

Run `npm run build` (updates `dist/orchestrator/run-task.js` and `dist/cli/index.js`), then the spec's Validation Required set: `npm run lint`, `npm run type-check`, `npm test`, `npm run sync-templates:check`, `npm run docs-refs-check`. Report any skipped test (for example POSIX-mode rows on win32, which CI doesn't run) as skipped, not passed.

## Testing Plan

- **Unit:** the AC-13 (b) identity rollback test (Step 7). The AC-15 helper test. Optionally, direct tests of `parsePorcelainZ` (rename, trailing-space name, malformed) and `sameCopy`, if exported.
- **E2E:** canon-ai has no E2E suite. The subprocess `--ship` fixtures in `tests/run-task-ship-worktree-state.test.ts` and the AC-11 (a) test are the integration layer.
- **Regression (must pass unchanged):**
  - `tests/run-task-ship-docs-fold.test.ts`
  - `tests/run-task-ship-proof.test.ts`
  - `tests/watch.test.ts`
  - `tests/run-task-canon-snapshot.test.ts`
  - `main full-send tail fails closed when draft PR creation fails` in `tests/run-task-safety-base-drift.test.ts`
- **Manual:** the spec's Human Test Plan (steps 1–8) at `human_review`.

## Rollback Plan

Revert the PR. There is no data or schema change, and no new persisted file. After a revert, `--ship` goes back to archiving the merged copy and silently deleting uncommitted worktree edits at teardown. Files a failed new-version run left in a main checkout's `tasks/<id>/` are ordinary uncommitted edits. Inspect and revert them by hand before shipping with the old version.

## Open questions recorded for the human (unattended)

- Plan-level calls 1–4 in Approach (also in `notes.md`).
- `docs/decisions.md` §"Worktree-canonical task state" says not to reintroduce REPO_ROOT mirrors after plan. The carry is a one-shot `--ship`-time copy, consumed by the archive move that the same section already names as a REPO_ROOT operation. I read it as consistent. QA may want that section to name the carry beside the archive move. It is not in Affected Files, so this plan does not edit it.

## Reroute Plan

### Round Scope

**Feasibility check**
- **Exists:** found by grep in the worktree at `c05d6a6`. `shipTasks` is at `src/orchestrator/main.ts:2865`. Ship helpers this round keeps: `shipRealDirectory` (`:2451`), `shipWorktreeRegistry` (`:2461`, including the legacy non-`-z` fallback the amendment says to keep), `readLiveShipStatus` (`:2484`), `shipErrorText`, `shipGit`, `decodeShipPath`/`shipPathRecords` (`:2513-2539`), `shipStatus` (`:2545`), `shipTrackedCopies`/`shipIndexModes`/`shipWorkingCopy` (`:2573-2678`), and `isShipWorktreeEnvLink` (`:2718`). Helpers it deletes: `shipDiskName`, `resolveShipTaskPath`, `checkShipTaskEntries`, `shipTaskFiles`, `shipMainTaskConflicts`, `shipParentObstructions`, `checkShipCarryParents`, `shipDirectoryObstructions`, `planShipCarry`, `removeEmptyShipDirectory`, and `applyShipCarry` (`:2602-2863`). Other code the plan uses: `assertLocalBaseInSyncWithOrigin` (`:1842`, which warns and returns on a failed fetch or behind count), `mergeOpenPRsAndPull` (`:2236`), `restoreThenDie` (inside `shipTasks`), `isPhaseStatus` (`src/orchestrator/types.ts:23`), `validateStatus` (`src/orchestrator/state.ts:418`, which does not check phase entries), and `planTelemetryFold`/`applyTelemetryFold`/`foldTelemetryFragments` (`src/orchestrator/telemetry-fold.ts`, already extended last round with `carriedTaskDirs` and identity rollback). Test helpers that exist: `prepareWorktreeShipFixture` (options `merged`, `syncBase`, `prepareMerge`, `beforeMerge`), `squashShipBranch`, `writeWorktreeShipGitShim`, `assertWorktreeShipRefused`, `checkoutState`, and `useWorktreeShipTestRunner` (`tests/run-task-ship-helpers.ts:522-640`).
- **Real path:** `main()` → `shipTasks`. Today the order is: registry and D1 → base-branch loop → phase guard → snapshots → open-PR lookup → PR state → worktree probes and candidates → main conflicts and parents → merged warnings → gate → `assertTaskBranchPushed` → preserve shared-doc dirt → orphan revert → base checkout → divergence → prefetch → merge or `assertLocalBaseInSyncWithOrigin` → carry → hook → proof → follow-ups → fold → archive.
  - Already done and kept: registry discovery, the open-PR refusals for code paths and an off-tip worktree, the moved open-PR lookup, PR-state classification, `restoreThenDie`, the fold's identity rollback, the fixed `assertNoPrMergeInvoked`, the real-worktree fixture, and the full-send-then-ship test.
  - Replaced: the per-path comparison, the mirror, obstruction handling, and the same-copy main-checkout check.
  - Reordered: in the merged state the gate and phase guard move after the base sync.
- **Callers:** `readShipStatus` is read by the base-branch loop, the phase guard, the snapshots, `readShipBranchName` (and through it `assertTaskBranchPushed`), the gate loop and the archive loop. Only the phase guard, the gate and the archive loop must see the new main-checkout source. That source is switched on only after the base sync (Step R4), when every other reader has already run, and branch and base are unchanged across the two copies.
  - `foldTelemetryFragments` has one runtime caller (`main.ts:3411`). Test callers are in `tests/run-task-ship-docs-fold.test.ts:776,886,892`, and they compare its `string[]` return. The return type stays; a new optional `onRetained` callback is added.
  - `planTelemetryFold` is also called at `tests/run-task-ship-worktree-state.test.ts:554`. That test moves (Step R9).
  - `assertLocalBaseInSyncWithOrigin` is unchanged. A new strict helper is used only on the merged path.
  - `readLiveShipStatus` is called only from `checkLiveStatus`.
- **Tests that can fail:**
  - AC-1, AC-6, AC-7 and AC-10 (`a66e74e`): the same inputs as last round. AC-6 adds rows for an `assume-unchanged` file that is edited, deleted, or has its executable bit changed, a present `skip-worktree` file that is edited, and an untracked embedded repo. At `a66e74e` each of these merges.
  - AC-10's last row: every phase entry is done except `human_review`, which is the string `"done"`. It passes `validateStatus`, then throws at `humanReview.status = 'done'` after teardown.
  - AC-5 (`a66e74e`): the local base is behind and the worktree's `handoff.md` holds `Pass`. Pre-fix code gates the worktree copy, then archives the merged pending row.
  - AC-13 (baseline `c05d6a6`, the current head): a carried worktree fragment that differs from the main checkout's copy. Current `planTelemetryFold` queues it for unlink whenever it is readable.
  - AC-21 (a): a fake `git` fails `rev-list --count HEAD..origin/main` in the main checkout. Today the helper warns and proceeds.
  - AC-9's forced apply failure: a fake `git` whose `apply` (without `--check`) writes one file, then exits 1.
- **Predicates:**
  - Tree ids: `ls-tree` with empty output means absent, and absent equals absent. A non-zero exit is a probe failure.
  - Carry patch: zero-length output means the task is not a candidate.
  - Behind and ahead counts: a non-integer is a probe failure, `0` is OK, and `>0` acts.
  - Strict sync passes only when `rev-parse HEAD` equals `rev-parse origin/<base>` after the fast-forward.
  - Phase entries: refuse when the entry is `null`, an array, not an object, or has `!isPhaseStatus(entry.status)`. `phases` itself must be a non-null, non-array object.
  - `ls-files -v` tags: a lowercase tag is `assume-unchanged`; `S` or `s` follows the `skip-worktree` rule (`s` means both flags). A missing file is `lstat` ENOENT. A present file differs on content oid (`hash-object --path`), on type (symlink or file), or on the executable bit when `core.fileMode` is true. Index entries with mode `160000` are skipped.
  - Mixed bundle: at least one merged-state task with a live worktree **and** at least one open-PR task. A task in the *other* state does not count (spec-review nit 2).
  - D5: any porcelain record under `tasks/<id>/` in the main checkout refuses. Gitignored files never appear.
- **Scope:** every file below is in the amendment's Affected Files. Moving AC-18's probe rows out of `tests/run-task-safety-worktrees-pr.test.ts` edits a listed file. `src/task/index.ts` needs no change: the amendment review ran D12's override against the current CLI, and it routed to the main checkout. The plan doesn't touch it, but the implementer confirms this with AC-21 (c).
- **Async/stateful:** everything is synchronous.
  - Temporary index files are removed in a `finally` **inside** the builder, before any caller calls `die`, because `process.exit` skips outer `finally` blocks.
  - Patches stay in memory and reach `git apply` on stdin.
  - Re-entry: a failure after the carry is applied re-runs in the merged state (D8), where the main checkout's working copy is the archive source. Nothing has to recognize the earlier carry.
  - Ownership: the main checkout's `tasks/<id>/` is written only by `git apply` and the D6 restore. The worktree is written only by the fold's removal of fragment copies whose content and mode are equal.
  - Concurrent edits during a run are an accepted edge case.

**Archived review findings (`review-prior-1.md`, round 3):**
- **C17** (schema-invalid phase entry) is binding. It is D1, Step R2.
- **C18** (index flags hide code edits) is binding. It is D2, Step R3.
- **C19** (the fold deletes an unfolded worktree fragment) is binding. It is D7, Step R7.
- **C15** (case-alias leaf) and **C16** (obstruction before conflict) are superseded. The resolver and the mirror they sit in are deleted, and case-only renames are an accepted edge case.
- Rounds 1–2 findings were all verified as addressed in round 3. The non-blocking and QA items stay out of scope.

**Spec-review nits (amendment review, approved with nits):** all three are cheap, and two of them settle readings the code has to choose anyway, so the plan includes them:
- Nit 2 sets the mixed-bundle scope above.
- Nit 3 makes an apply-failure stop report the apply error, not "the base changed".
- Nit 1 adds a docs sentence: merged cleanup needs a synchronized base even with `--allow-divergent-base`, and a retry must meet that first.

**Unattended plan-level calls (also in `notes.md`):**
1. D10's hint stays limited to the `unresolved human_pending check` reason, as in last round's plan-level call 1.
2. A registry failure still refuses when a worktree-mode task is open or merged. This is unchanged from the current code. D9's merged list doesn't name it, but without the registry the status source can't be chosen.
3. Failures inside helpers that already call `die` keep today's no-restore behavior. That covers `assertNoOpenPRForTask`, `assertOriginTaskBranchAbsent`, and the divergence `die` in `assertLocalBaseInSyncWithOrigin`. D8's restore is added at the sites that `shipTasks` itself owns: the pull failure, D6, merge proof, the strict sync, the merged-state gate refusal and the fold.
4. For live-worktree tasks, the phase guard is deferred until the PR state is known. In the *other* state that changes only which message comes first when a lookup also fails. AC-12's pinned outputs come from human_review fixtures, so they are unaffected.

### Step R1: Remove the hand-written carry

Files: `src/orchestrator/main.ts`

- Delete the helpers listed under **Exists** as deleted. Delete their call sites in `shipTasks`:
  - the `shipTaskFiles`/`resolveShipTaskPath` loop in the worktree probe block;
  - the `shipMainTaskConflicts` + `checkShipCarryParents` loop;
  - the `planShipCarry`/`applyShipCarry` block after the merge.
- Slim `shipWorkingCopy(cwd, rel, index)` so it calls `fs.lstatSync(path.join(cwd, rel), { throwIfNoEntry: false })` directly, with no resolver. D2's flagged-entry check still uses it.
- Generalize `shipTrackedCopies` to take `folder = ''` for the whole worktree. Skip mode-`160000` records instead of throwing, in the index form only.

### Step R2: D1, validate phase entries

Files: `src/orchestrator/main.ts` (`readLiveShipStatus`)

- Keep the existing `phases` object check.
- Add: for each `[name, entry]` of `Object.entries(status.phases)`, throw `phases.<name> is not an object with a known status` when `entry` is `null`, not an object, or an array, or when `!splitTypes.isPhaseStatus(entry.status)`.
- Message: run `git status --porcelain=v1 -z -- tasks/<id>/status.json` in `cwd`.
  - Non-empty output (an uncommitted change, a deletion included): `… is unusable (<reason>). Restore it from git (\`git -C <q(cwd)> checkout HEAD -- tasks/<id>/status.json\`), then re-run --ship.`
  - Empty output: `… is unusable (<reason>). Fix the file and commit it, then re-run --ship.`
  - If the probe fails: use the restore wording.
- No stack trace (`splitCli.die`).

### Step R3: D2 flagged entries and embedded repositories

Files: `src/orchestrator/main.ts` (worktree probe block in `shipTasks`, open state)

- After `shipStatus(cwd)`, for open-state worktrees only, add `shipFlaggedCodePaths(cwd, shippedFolders)`:
  - Read `shipPathRecords(cwd, 'ls-files', '-v', '-s', '-z')`. The implementer first confirms that `-v -s` gives `<tag> <mode> <oid> <stage>\t<path>`; if not, join a `-v` listing with a `-s` listing by path. Drop paths under the group's `tasks/<id>/` folders, which D3 covers.
  - Load the `core.fileMode` override once with `shipIndexModes(cwd, '')`.
  - For each record with a lowercase tag, `S`, or `s`:
    - If `lstat` is ENOENT, it counts as a code path only when the tag is lowercase **and** not `s`. `s` follows the `skip-worktree` rule.
    - Otherwise compare `shipWorkingCopy(cwd, rel, override)` with the index `(mode, oid)`. A difference is a code path.
- Merge those paths into `codePaths`. Untracked porcelain entries ending in `/` stay code paths, but render them as `    <path> (embedded repository: remove or ignore it)`.
- Merged state: no flagged-entry check. A `shipStatus` failure there warns `could not read the worktree's state in <cwd>: <err>` and proceeds (D9 merged). The existing merged code-path warning stays.
- Remove the merged-state refusals the old helpers raised (the flag refusal and the UTF-8 refusal inside task folders). D4 says that path never refuses on its own account.

### Step R4: D3 patch builder, D5, mixed bundles, merged path before the gate

Files: `src/orchestrator/main.ts`

- **`buildShipTaskTree(cwd, taskId): { head: string; tree: string; changed: string[]; patch: Buffer }`.**
  - Create the temp index under `os.tmpdir()` (`fs.mkdtempSync`). Its absolute path is `GIT_INDEX_FILE`, passed through a small `spawnSync` wrapper's `env` to only these commands:
    1. `git read-tree HEAD`.
    2. `git --literal-pathspecs add -A -- tasks/<id>/`.
    3. Absent `skip-worktree` paths: list the real index's `ls-files -v -z -- tasks/<id>/` records tagged `S` or `s` whose file is missing. Pipe `git ls-tree -z HEAD -- <those paths>` into `git update-index -z --index-info`, which accepts `ls-tree` output, so HEAD's entries go back.
    4. `git write-tree`.
  - Do this in a `try/finally` that removes the temp dir. Throw on any failure, naming the step (`read-tree`, `add`, `write-tree`, `update-index`).
  - Then, without `GIT_INDEX_FILE`:
    - `changed = shipPathRecords(cwd, 'diff-tree', '-r', '-z', '--no-renames', '--name-only', 'HEAD', tree, '--', 'tasks/<id>/')`.
    - `git diff-tree -r --raw -z --no-renames HEAD <tree> -- tasks/<id>/`: any `160000` mode on either side throws `embedded repository at <path>`.
    - `patch = diff-tree -p --binary --full-index --no-renames --no-ext-diff --no-textconv --no-color --src-prefix=a/ --dst-prefix=b/ HEAD <tree> -- tasks/<id>/`, read with `encoding: 'buffer'`.
  - `head` is `rev-parse HEAD`.
- **Open state.** In the worktree probe block, for each open-state task in a live worktree, call `buildShipTaskTree`. A failure goes into the same `--ship aborted: could not check the task worktree: …` die (D9 pre-merge; no merge request). A non-empty `patch` makes it a candidate: `{ taskId, cwd, patch, changed }`.
- **D5.** Replace the old main-checkout loop. For each candidate, take `shipStatus(REPO_ROOT, 'tasks/<id>/')`. Collect every listed path for every candidate, then die once:
  - first, the list;
  - `Move each edit into <wt>/tasks/<id>/ or revert it in the main checkout, then re-run --ship.`

  A probe failure dies with `could not check main-checkout task files`.
- **Mixed bundle.** Right after PR state is classified, die before any probe that writes when both of these hold:
  - some task has a live worktree in the merged state;
  - some task's branch is open.

  Message: `--ship aborted: <merged ids> were merged outside --ship and <open ids> have an open PR. Ship them in separate invocations.`
- **Phase guard split.** The existing early guard skips tasks in `liveWorktreeByTask`. After PR state:
  - Open or other: run the same guard on `readShipStatus` (the worktree).
  - Merged: run it in Step R5 after the sync.
- **Gate split.** The existing gate loop runs for every task except merged-state live-worktree tasks (`mergedLive`).
  - Open hint text: `In <wt>/tasks/<id>, resolve the row in handoff.md or add an "Acknowledged:" waiver to done.md, then re-run --ship. No commit or push is needed.` Drop the conflict clause.
  - Extract the loop body into `runShipGate(taskId, tasksRoot, hintDir | null, fail)` so Step R5 can reuse it.

### Step R5: D4, the merged state (base sync, status source, warning, gate)

Files: `src/orchestrator/main.ts`

- Add `syncShipBaseStrict(baseBranch): string | null`. It returns the failed step's message, or `null`.
  1. `gitSafe('fetch', 'origin', baseBranch)`.
  2. Behind count `HEAD..origin/<base>`, then ahead count `origin/<base>..HEAD`. A non-integer is a failure.
  3. `ahead > 0`: return `Local <base> is <n> commit(s) ahead of origin/<base>; merged cleanup needs the base equal to origin, even with --allow-divergent-base. Reconcile it and re-run --ship.`
  4. `behind > 0`: `gitSafe('pull', '--ff-only', 'origin', baseBranch)`.
  5. Confirm `rev-parse HEAD === rev-parse origin/<base>`.
- Placement, when `mergedLive.size > 0`: right after the existing base checkout and `verifyBaseDivergence` block, and before the PR-head prefetch. Run `syncShipBaseStrict`. On failure: `restoreThenDie('--ship aborted before the gate: could not sync <base> with origin (<step>): <detail>. Nothing was archived; fix it and re-run --ship.')`. Set `strictSynced = true`. In the later `if (!merged) assertLocalBaseInSyncWithOrigin(baseBranch)`, skip the call when `strictSynced` is set. The *other* state keeps the old helper.
- **Status source.** Add `const mainStatusTasks = new Set<string>()`. `readShipStatus` checks it first: for a task in the set, read `path.join(REPO_ROOT, 'tasks', id, 'status.json')` with `readStatusFromPath`, wrapped so that a failure becomes `restoreThenDie('… <file> is unusable (<reason>). Fix the file and commit it on <base>, then re-run --ship.')`. Fill the set with `mergedLive` after the sync.
- **Warning (D4.4).** For each `mergedLive` task, in a `try`:
  - `const wt = buildShipTaskTree(wtCwd, id)`, then `const main = buildShipTaskTree(REPO_ROOT, id)`. In the main checkout, use only `tree`.
  - `differs = diff-tree -r -z --no-renames --name-only <wt.tree> <main.tree> -- tasks/<id>/`.
  - List `wt.changed ∩ differs` in `warn('These uncommitted task edits in <wtCwd> are not archived; the PR was merged outside --ship, so --ship archives the main checkout's copy:\n    …')`.
  - On a throw: `warn('Could not read the worktree's task-folder state in <wtCwd> (<err>); its uncommitted task edits, if any, are not archived.')`.

  Decode the paths for messages with `TextDecoder` non-fatal (lossy), so the warning never refuses.
- **Phase guard and gate.** For each `mergedLive` task, run the phase guard on `readShipStatus` (now the main checkout), then `runShipGate(id, path.join(REPO_ROOT, 'tasks'), path.join(REPO_ROOT, 'tasks', id), restoreThenDie)`. The merged hint names the main checkout's task folder.
- Nothing is carried for `mergedLive`; `carryCandidates` holds only open-state tasks. The archive loop's `readShipStatus` now reads the main copy, so `human_review` `done` is set on the merged status (AC-5 (b)).

### Step R6: D6 and D8, apply the carry after the merge

Files: `src/orchestrator/main.ts`

- Replace the old carry block, which sits after the `!merged` safety nets and before `runPostMergeHook`, with this:
  1. For each candidate: `M = ls-tree -z HEAD -- tasks/<id>` in `REPO_ROOT`, and `W = ls-tree -z HEAD -- tasks/<id>` in its worktree. Each gives the tree oid, or absent. A probe failure stops (below) with the probe named.
  2. If any `M !== W`, nothing is applied. `restoreThenDie` with D6's four points: the PR is merged; the base changed this task's folder during the merge; the worktree's uncommitted task-folder edits are therefore not carried; a re-run of `--ship` takes the merged path, where they are not archived.
  3. Otherwise, concatenate every candidate's `patch` and run `git apply --check --whitespace=nowarn` in `REPO_ROOT` with the patch on stdin, then `git apply --whitespace=nowarn`. A `--check` failure stops as in (2), but the reason is `git apply --check failed: <stderr>`.
  4. **Apply failure after a passed check:**
     - Restore the main checkout. Paths in the candidates' `changed` lists that exist in `HEAD` (a listing from `ls-tree -r -z --name-only HEAD -- tasks/<id>/`) are restored with `git --literal-pathspecs checkout HEAD -- <paths>`. The others are removed with `fs.rmSync(abs, { force: true })`, followed by a best-effort removal of empty parent directories up to `tasks/<id>/`. Never parse `git apply` stderr.
     - Then call `restoreThenDie` with `the carry could not be applied (<apply stderr>); the main checkout's task folder was restored to the merged state`, plus D6's merged-path re-run sentence (nit 3).
     - If the restore throws, the message instead says `tasks/<id>/` may be partially updated and gives `git -C <q> checkout HEAD -- tasks/<id>/ && git -C <q> clean -fd -- tasks/<id>/`. That is safe because D5 made the folder clean before the merge, so `clean` without `-x` removes only files the patch added.
  5. On success: `carriedTaskDirs.set(id, <wt>/tasks/<id>)`.
- D8 restore at the sites `shipTasks` owns:
  - The `git pull` catch around `mergeOpenPRsAndPull` drops the `carryCandidates.length === 0` condition and calls `restoreThenDie` for any `git pull ` failure. The message drops the old "restore those copies" sentence.
  - The merge-proof failure always calls `restoreThenDie`, with or without a carry. Remove the `carriedTaskDirs.size > 0` branch.

### Step R7: D7, fold removes only equal worktree fragments

Files: `src/orchestrator/telemetry-fold.ts`

- In `planTelemetryFold`, for a carried copy, `lstat` both the main fragment path and the carried path. Treat them as equal only when:
  - both are symlinks with equal `readlinkSync` buffers; or
  - both are regular files with equal `readFileSync` buffers and equal `mode & 0o777`.

  When equal, push the copy onto `fragments`, as today. Otherwise push its path onto a new `retained: string[]` field of `TelemetryFoldPlan`. Existing test literals that build a plan by hand are unaffected, because the field is only produced.
- `foldTelemetryFragments(repoRoot, taskIds, taskDirFor, carriedTaskDirs?, onRetained?: (paths: readonly string[]) => void)`. After `applyTelemetryFold` succeeds, call `onRetained?.(plan.retained)` when the list is non-empty. The return stays `string[]`.
- In `main.ts`, pass `paths => warn('These worktree telemetry fragments differ from the folded copy and were left in place:\n    …')`.
- Keep last round's identity rollback.

### Step R8: Help, docs, skill, mirrors (AC-20)

Files: `src/orchestrator/cli.ts`, `docs/pipeline-orchestrator.md`, `.claude/skills/canon-pipeline/SKILL.md`, `.claude/skills/canon-pipeline/recovery.md`, `templates/` mirrors (generated)

- **`cli.ts` `--ship` block (`:48-54`).** Replace last round's lines with:
  - with an open PR, uncommitted edits in the worktree's `tasks/<id>/` are archived without a commit or push;
  - it refuses first on uncommitted code, a worktree off the branch, or one behind origin;
  - after a merge outside `--ship`, it archives the merged copy and warns about worktree edits.
- **`docs/pipeline-orchestrator.md`.** Rewrite the "Task worktree state at `--ship`" paragraph (`:610`) to cover:
  - D1;
  - the open-PR refusals, with flagged index entries and embedded repos;
  - D5;
  - the open-PR carry by a git patch;
  - the D6 stop and the apply-failure restore;
  - the merged-state rule: a strict base sync before the gate, which needs the base equal to origin even with `--allow-divergent-base` and which a retry must meet first (nit 1); the gate, skip rule and archived status coming from the main checkout; the not-archived warning; no carry;
  - the mixed-bundle refusal (merged plus open only; nit 2);
  - the *other* state being unchanged.

  Remove the per-path and same-copy text. Update the ordered `--ship` steps (`:612` onward): pre-gate refusals and the patch build; the merged-state base sync and gate after the base checkout; the carry after the merge and pull. In "Failure after the telemetry fold", say the fold removes a worktree fragment only when it equals the folded copy, and that failures before the fold re-run through the merged path. Update the flag-table `--ship` row (`:107`) to match. No canon-ai-only paths (Adopter Scope).
- **`SKILL.md`.**
  - The ship section says task-folder edits need no commit or push **while the PR is open and `--ship` merges it**. After a merge outside `--ship` they are not archived, and checks are resolved in the main checkout's task folder.
  - The checklist line covers code outside the task folder.
- **Wrong-phase recovery** (`SKILL.md` and `recovery.md` §"`--ship` refuses: wrong phase"). Keep the open-PR wording, minus last round's conditional. Add D12's merged-outside-`--ship` commands: `CANON_TASKS_DIR_OVERRIDE=<main checkout>/tasks canon task phase <id> <phase> done` for each phase, then `canon run <id> --ship`.
- Run `npm run sync-templates`, then `npm run sync-templates:check`.

### Step R9: Tests

Files: `tests/run-task-ship-worktree-state.test.ts`, `tests/run-task-ship-worktree-state-2.test.ts` (new, because the split is needed: the first file is already 45 s), `tests/run-task-ship-helpers.ts`, `tests/run-task-ship-docs-fold.test.ts`, `tests/run-task-safety-worktrees-pr.test.ts`

**Helpers** (`run-task-ship-helpers.ts`):
- `prepareWorktreeShipFixture` gains `mergedChanges?: (clone) => void`, which edits the merge clone before the squash commit, for AC-5's merged pending row and status field. It also gets `merged: true, syncBase: false` for a base that is still behind.
- Add `setIndexFlag(cwd, rel, flag)`, which runs one `update-index` command per flag.
- Add `sparseOmit(cwd, rel)`: `update-index --skip-worktree` plus `rm`.
- Add a `writeWorktreeShipGitShim` condition for "`apply` without `--check`: write one byte to the first `b/` path, then exit 1".

**Delete** the tests for removed behavior:
- AC-2 merged carry, the AC-3 mirror table, AC-5/13 conflict scenarios, and the AC-17 same-copy rows;
- round 1: "matching main dirt that blocks a pull" and "replacing a directory with a file";
- round 2: flags hiding a check, the invalid UTF-8 name, parent obstructions, and "handles … before carry mutation";
- the AC-13 unlink unit test at `:542` (it moves; see below).

**Keep, renamed to the new AC numbers:**
- AC-1;
- AC-6 and AC-7 red-first loops, verified-link rows and the pull recovery;
- the hint test, now AC-11, with the conflict clause dropped;
- the stamp refresh, now AC-14;
- the shared worktree, now AC-16;
- the helper test, now AC-19;
- the AC-9 baseline, now AC-12;
- round-1 tests still valid: invalid id, unreadable merged lookup, legacy registry, a different worktree not exempting, the nested repo (now through D3's gitlink check), the diverged worktree, the bad worktree root.

**File 1 (open state):**
- AC-1.
- AC-2: one table-driven test with the twelve listed rows, plus the `.pr-number` row and the sparse-checkout row. The `apply.whitespace=fix` row sets it in the fixture repo's config. The non-ASCII row uses `tasks/<id>/naïve.md`.
- AC-3 (from last round's AC-4).
- AC-6 with the new flag and embedded-repo rows, including the absent `skip-worktree` row and the both-flags row that does not refuse.
- AC-7.
- AC-8 (a)–(e).
- AC-10 open-state rows, including the new phases rows.
- AC-11, AC-16, AC-19.

**File 2 (merged state, failures, probes):**
- AC-4: `beforeMerge` commits to `tasks/<id>/done.md` on the base, then the squash. Assert D6's message, the main folder at merged with clean status, the worktree unchanged, no hook marker, no fold, and restored dirt. Then re-run in the merged state.
- AC-5 (a)/(b): the base still behind. Assert the warning lists `handoff.md` and `status.json`, and that the gate refuses with the main-checkout hint. Then resolve the row in the main checkout and ship. The archived `status.json` holds the merged field, `human_review` `done`, and no worktree-only field.
- AC-9: merge proof forced to fail after the carry (last round's ancestry shim), then a re-run with no warning; and the forced `apply` failure.
- AC-10 merged-state rows.
- AC-12, AC-17 (a)–(c), AC-21 (a)–(c).
- AC-18: move the probe rows out of `tests/run-task-safety-worktrees-pr.test.ts` into this file, regrouped by D9:
  - pre-merge open: `worktree list`, `status` (each checkout), `ls-files -v`, `fetch`, `rev-parse --symbolic-full-name`, `rev-list --count`, `read-tree`, `add`, `write-tree`, `diff-tree`, plus an unparseable-status row. Each: no merge request.
  - post-merge open: `ls-tree`, `apply --check`, `apply`. Each: restored dirt, no hook, fold or archive change.
  - merged: a `read-tree` failure warns and ships.
  - an embedded repo in `tasks/<id>/` with an open PR.
- `tests/run-task-safety-worktrees-pr.test.ts` keeps only AC-14's full-send test and the registry-probe regression.

**AC-13** (`run-task-ship-docs-fold.test.ts`, beside the rollback test at `:746`):
- Move the identity-rollback unit test here, with an executable fragment and a symlink.
- Add a row: a carried worktree `metrics.md` whose bytes differ from the main copy (and one whose only difference is mode). Assert `plan.retained` lists it, it is not in `fragments`, it survives `applyTelemetryFold`, and `onRetained` fires.

**Red-first runs, without stash or git surgery:**
- Run the red-first ACs against `a66e74e`: `git archive a66e74e | tar -x -C <scratch>`, symlink `node_modules`, copy in the new test files and `tests/run-task-ship-helpers.ts`, and run `node --test` there.
- Run AC-13's new row against `c05d6a6` the same way, or before editing `telemetry-fold.ts`.
- Record each failure reason in the handoff.

Keep each test file under a minute (`docs/patterns.md` §"Slow Test Discipline"). If file 2 still exceeds a minute, record it as a Blocker rather than adding a third file, which is not in Affected Files.

### Step R10: Build and validate

`npm run build` (updates `dist/orchestrator/run-task.js` and `dist/cli/index.js`), then:
- `npm run lint`
- `npm run type-check`
- `npm test`
- `npm run sync-templates:check`
- `npm run docs-refs-check`

Report any skipped or failing check as exactly that. Rewrite `handoff.md` for this round: the Changes table, a Deviations table that includes the plan-level calls above, AC Coverage under the new AC numbers, red-first evidence, and Validation Outcomes.

## Reroute Plan Round 2

### Round Scope

This round implements `## Amendment Round 2` (D4.1 replaced, D4.5, D13, D14; AC-22 to AC-24) on top of head `5463c21`. The worktree has no uncommitted source changes; only task artifacts are dirty. Everything planned in `## Reroute Plan` is implemented and was verified in review round 3 (AC-1 to AC-21 met). It is not re-planned.

**Feasibility check**
- **Exists** (found by grep at `5463c21`):
  - `assertLocalBaseInSyncWithOrigin(baseBranch, fail, strict)` is at `src/orchestrator/main.ts:1848`. Its strict branch refuses at any `ahead > 0` (`:1879-1888`), and the diverged case prints `canon task post-merge-sync` (`:1883`). Its only strict caller is the `mergedLive` block (`:3189`). The non-strict caller at `:3273` is unchanged.
  - `shipMergedBaseRequirement` (`:1832`) and `describeUnappliedShipCarry` (`:1837`) are the shared message clauses. `stopShip` is at `:3238`.
  - In `src/orchestrator/git.ts`, all exported and reusable unchanged: `getUnpushedBaseCommits(base, cwd)` (`:203`, lists `origin/<base>..refs/heads/<base>`), `classifySafeToPushCommit(sha, subject, cwd)` (`:292`, the `--pr` classifier), and `gitSafeAtRaw` (`:49`). No `git.ts` change is needed.
  - `readSidecarPRNumber` (`main.ts:2124`), `splitForge.lookupPRByBranch(branch, base, 'merged')` (`forge.ts:80`), `splitForge.readPR` (`forge.ts:108`), `prStateByBranch` (`main.ts:2961`) and `shipCommand` (`main.ts:114`).
  - `commitArchiveChanges` (`main.ts:2363`) already runs `git push origin <base>`.
- **Real path:** `shipTasks` → base checkout → `if (mergedLive.size) assertLocalBaseInSyncWithOrigin(base, restoreThenDie, true)` → status source switch, phase guard and gate → … → `commitArchiveChanges` push. The `verifyBaseDivergence` / `--allow-divergent-base` block sits in the `else` branch (`:3204`), so it never runs on the merged-live path. D4.1(d) therefore holds once the strict helper admits the base, and the flag needs no new code.
  - D4.5 needs no code. The archive push already publishes every ancestor of the archive commit, as the spec-review probe confirmed. Steps R2.1–R2.3 change only admission and text.
  - `prStateByBranch` is filled only for tasks with a live worktree (`:2967`: `if (!cwd && …) continue`). An externally merged task with no live worktree (AC-23's c) is therefore unknown to `stopShip` today. D13 has to look it up (Step R2.2).
- **Callers:**
  - The strict helper has one caller, so its new parameter (the shipped task ids) is added there only.
  - `shipMergedBaseRequirement` has three uses: inside `describeUnappliedShipCarry`, in `stopShip`, and in the strict refusal. All three take the new wording from the one builder.
  - `stopShip` is passed into `mergeOpenPRsAndPull` (`:3271`), which calls it from `assertOriginTaskBranchAbsent`, and is called directly at `:3276-3387`. Its pre-merge behavior (`mergedBranches.size === 0` → `restoreThenDie`) is unchanged.
  - Tests that pin the old text, all in `tests/run-task-ship-worktree-state-2.test.ts`: `:104` and `:227` ("must match origin/main exactly … does not apply"), `:360`, the C1 pair `:375-394` (ahead-only and diverged refusals, including `post-merge-sync`), and the help pin `:402`. Every one is updated (AC-22's lead-in requires this). No other test file matches `must match origin|post-merge-sync|Already merged`.
- **Tests that can fail** (red-first against `5463c21`):
  - AC-22(a) and (d): one canon-safe scaffold commit makes the base ahead by 1, so the current strict branch refuses and the test's exit-0 assertion fails.
  - AC-22(b): the current code prints `post-merge-sync`, so the autostash assertion fails.
  - AC-22(c)(i)–(iii): the current code refuses, but with "base equality check failed". The assertions that the message lists the classifier reason or the shipped-folder path fail.
  - AC-22(e): the current code has no `diff --no-renames` probe. It refuses on ahead > 0 without naming `git diff`, so the probe-name assertion fails.
  - AC-23: the current `stopShip` puts only a in the merged command and omits c and d, so the c and d assertions fail.
  - AC-24's help pin: the current help says "exactly", so the new regex fails.
- **Predicates:**
  - Behind and ahead counts must each match `^\d+$`, otherwise the probe fails.
  - Outcomes by count: (0, 0) keeps the existing equality check; (behind > 0, 0) keeps the fast-forward plus equality check; (0, ahead > 0) runs admission; both > 0 refuses as diverged.
  - Admission: a commit list that fails, or whose length differs from `ahead` (including empty), is a probe failure.
  - A classifier `{ ok: false }` result is a probe failure naming the commit. `{ safe: false }` records the commit with its `reason`.
  - Diff output split on `\0` with empties dropped. Empty output means no folder paths, which is not a failure.
  - A path counts against shipped task `<id>` when it equals `tasks/<id>` or starts with `tasks/<id>/`. That covers a file replacing the folder as well as content inside it. `<id>` ranges over every task id in the invocation.
  - D13: a task is in exactly one group, in precedence order: merged this run (`mergedBranches`), still open (`openPRByBranch`), merged before this run (see R2.2), merge unproven.
- **Scope:** every file the steps change is in Round 2's Affected Files:
  - `main.ts` and `cli.ts`;
  - `dist/`, rebuilt;
  - the two worktree-state test files and the helpers;
  - `docs/pipeline-orchestrator.md`, the two skill files and their mirrors;
  - `docs/decisions.md`.

  The partial-bundle sentence in the shared-doc paragraph (`docs/pipeline-orchestrator.md:608`) restates D13's groups, so it is updated. It is in a listed file. `README.md` is not touched (S1). `docs/decisions.md` has no `templates/` mirror; `templates/docs/decisions.md` is a hand-edited adopter scaffold and is left alone.
- **Async/stateful:** everything is synchronous.
  - The D4.1 refusals all run before the gate, so `restoreThenDie` re-applies set-aside telemetry. That dirt is why the diverged advice uses `--autostash`.
  - Re-entry: after the operator's rebase the base is ahead-only, and the next run takes admission. An admitted run that fails at the archive push after teardown is the accepted protected-base limitation (Known Risks).
  - D13's lookup runs only inside `stopShip` after a merge and is read-only. Any failure puts the task in the unproven group, which is fail-safe: it only splits the retry commands.

**Archived review findings (`review-prior-2.md`, round 3):**
- **F1** (diverged advice points at `post-merge-sync`): binding, superseded in form by the amendment's D4.1 diverged route. Step R2.1.
- **F3** (partial-bundle stop omits tasks): binding, superseded by D13's three groups. Step R2.2.
- **S2** (exact equality has no in-tool exit): resolved by the amendment (ahead-only admission). Step R2.1.
- **S1** (`README.md` restatements): stays a QA post-ship follow-up; not edited.
- The non-blocking items are out of scope: a state-varying pair for `stopShip`'s carry branch, and a test of the `mergedThisRun` text in `assertOriginTaskBranchAbsent`. The existing B1 test and AC-23 together already pin `stopShip`'s group output across two states.

**Spec-review nits:** the latest amendment review is `Approved` with no findings. Nothing to fold in.

**Unattended plan-level calls (also in `notes.md`):**
1. **No flag mention in runtime text.** D4.1 says the refusals don't mention `--allow-divergent-base`. The single builder `shipMergedBaseRequirement` therefore drops its flag sentence everywhere: the D4.1 refusals, the D6 stop and the partial-bundle stop. The docs flag table and the help text still say the flag doesn't change merged cleanup, because those describe the flag itself.
2. **D13 lookup timing.** "Merged before this run" is resolved inside `stopShip`, not at pre-flight. It covers the live-worktree tasks already in `prStateByBranch`, plus a lookup (sidecar or merged listing, then `readPR`) for tasks that have no live worktree. Pre-flight stays unchanged, with no new forge calls or refusals on the normal path. A PR merged externally before the run is still merged at stop time, so the grouping is the same.
3. **Which folders count.** The shipped-folder check covers every task id in the invocation, not only `mergedLive`. On this path every task in the invocation is merged with a live worktree, or in the *other* state, and all of them are archived by this run.

### Step R2.1: D4.1, admit an ahead-only base in the strict helper

Files: `src/orchestrator/main.ts`

- **Signature.** `assertLocalBaseInSyncWithOrigin(baseBranch, fail, strict?: { shippedTaskIds: readonly string[] })`. The `:3189` caller passes `{ shippedTaskIds: taskIds }`, and the non-strict caller is unchanged. Keep `failSync(step, detail, hint)` and the existing fetch, behind and ahead probe failures.
- **Strict branch order**, after both counts parse:
  1. **`behind > 0 && ahead > 0` (diverged):** `fail('--ship aborted before the gate: local <base> has <ahead> local-only commit(s) and is missing <behind> commit(s) from origin/<base>. Run \`git rebase --autostash origin/<base>\` in the main checkout (<q(REPO_ROOT)>), then re-run --ship. Nothing was archived.')`. Delete the `post-merge-sync` branch (`:1882-1885`). Use `splitState.shellQuoteArg` for `origin/<base>`.
  2. **`ahead > 0` (ahead only)**, admission:
     - `const listed = splitGit.getUnpushedBaseCommits(baseBranch, REPO_ROOT)`. Stop with `failSync('git log origin/<base>..<base>', …)` if `!listed.ok` or `listed.commits.length !== ahead`.
     - For each commit, run `splitGit.classifySafeToPushCommit(sha, subject, REPO_ROOT)`. `!ok` → `failSync('inspect <sha7>', stderr)`. `{ safe: false, reason }` → push `<sha7> <subject>: <reason>` onto `unsafe`.
     - `const diff = splitGit.gitSafeAtRaw(REPO_ROOT, 'diff', '--no-renames', '--name-only', '-z', \`origin/${base}\`, base)`. `!ok` → `failSync('git diff --no-renames --name-only', stderr)`. Split on `\0`, drop empties, and keep the paths that match a shipped id (Predicates) as `folderPaths`. The comparison is plain JS string matching: canon task ids are ASCII and git emits the raw path with `-z`, so no decoding is needed to match. Decode lossily only for the message.
     - If `unsafe.length || folderPaths.length`: `fail('--ship aborted before the gate: local <base> is <ahead> commit(s) ahead of origin/<base>, and merged cleanup publishes those commits with the archive.' + (unsafe ? '\nNot canon-safe:\n    <list>' : '') + (folderPaths ? '\nThey change shipped task folders:\n    <list>' : '') + '\nPush those commits or rebase them off <base>, then re-run --ship. Nothing was archived.')`.
     - Otherwise: `info('Local <base> is <ahead> commit(s) ahead of origin/<base> with canon scaffold commits only; they are published with the archive.')` and return. Skip the equality check: `behind === 0` already proves the base contains `origin/<base>`.
  3. **`behind > 0` (behind only):** the existing `pull --ff-only` (strict: `failSync`), then the existing equality check.
  4. **`0/0`:** the existing equality check.
- **Shared builder.** Rewrite `shipMergedBaseRequirement(base)` to say what D4.1 says, with no flag and no `post-merge-sync`: `Merged cleanup with a live worktree needs the local <base> to contain origin/<base>; it may be ahead only by canon scaffold or telemetry commits that don't touch the shipped task folders. If it is also behind, run \`git rebase --autostash origin/<base>\` in the main checkout first.` In `describeUnappliedShipCarry`, change "once the base is in sync" to "once the base meets this rule". This one edit covers both the D6 stop and `stopShip` (`docs/patterns.md` §"Operator-facing text is often rendered by independently-authored duplicates").

### Step R2.2: D13, three retry groups in `stopShip`

Files: `src/orchestrator/main.ts`

- **New helper** inside `shipTasks`, so it can read `prStateByBranch`: `const mergedBeforeRun = (taskId): boolean => { … }`. It never throws (the body is wrapped in `try`, and a catch returns `false`).
  - `prStateByBranch.get(branch) === 'merged'` → `true`.
  - `!ghAvailable` → `false`.
  - Otherwise take the PR number from `readSidecarPRNumber(taskId, path.join(resolveShipCwd(taskId), 'tasks', taskId))`, or else from `lookupPRByBranch(branch, base, 'merged')` when it returns `found`. No number → `false`.
  - Then `readPR(number)`: `true` only when `ok`, `state === 'MERGED'` and `baseRef === base`.
- **`stopShip`, when `mergedBranches.size > 0`:**
  - `mergedTasks` (this run) and `openTasks` are as today.
  - `earlier = taskIds.filter(id => !merged(id) && !open(id) && mergedBeforeRun(id))`.
  - `mergedGroup = taskIds.filter(id => merged(id) || earlier.includes(id))`, in invocation order.
  - `unproven` = the rest.
  - Keep the `Already merged (PR …): <mergedTasks>.` line. Add `Merged before this run: <earlier>.` when non-empty.
  - If `openTasks.length || unproven.length`: `Ship the merged group separately with \`shipCommand(mergedGroup)\`.` Keep the "base branch has not been pulled yet …" line under `openTasks.length` only, as today. Otherwise keep today's `After resolving the reported problem, resume cleanup with \`shipCommand(taskIds)\`.`, so the single-task and all-merged outputs that B1 and AC-12 pin are unchanged.
  - The carry and base-requirement lines are unchanged in structure and use the R2.1 builder.
  - The `Still open` line is unchanged.
  - When `unproven.length`, add: `Merge not proven: <ids>. Ship each one on its own: \`canon run <a> --ship\`, \`canon run <b> --ship\`.`, with one `shipCommand([id])` per task.

### Step R2.3: D14 and AC-24, runtime help and docs

Files: `src/orchestrator/cli.ts`, `docs/pipeline-orchestrator.md`, `.claude/skills/canon-pipeline/SKILL.md`, `.claude/skills/canon-pipeline/recovery.md`, `docs/decisions.md`; then `npm run sync-templates` for the `templates/` mirrors.

- **`cli.ts:44-45`** (`--allow-divergent-base`), kept within the 22-column indent and the existing width: `If the PR already merged and a live worktree remains, --ship needs local <base> to contain origin/<base>, ahead only by canon scaffold commits outside the shipped task folders; this flag does not change that.`
- **`docs/pipeline-orchestrator.md`:**
  - **`:108` (flag table):** the same rule as the help text, plus "a diverged base is refused with `git rebase --autostash origin/<base>` advice".
  - **`:420` (remote boundary):** `--ship` makes no separate scaffold push. After a proven external merge with a live worktree, the archive commit's push of `<base>` also publishes the admitted canon-safe local-only commits, and any post-merge hook commits as on every `--ship`. On a base that rejects direct pushes, that push fails after teardown, as it already does.
  - **`:608`** (partial-bundle sentence in the shared-doc paragraph): name the three printed groups. They are the merged group (merged now or before this run), still-open PRs, and one command per task whose merge is unproven.
  - **`:613`** (carry stops): replace "Get the local base in sync with `origin/<base>`" with "Re-run `--ship`; it takes the merged path below".
  - **`:614`** (PR already merged): the ahead-only admission rule; diverged → `git rebase --autostash origin/<base>` in the main checkout, then re-run; `--allow-divergent-base` doesn't change it.
  - **`:642`** (base divergence guard): replace the "bases must match exactly … `post-merge-sync` … push or otherwise reconcile" sentences with the D4.1 three-way rule.
- **`SKILL.md:92`:** replace the `post-merge-sync` clause with "if the local base has diverged after an external merge with a live worktree, `--ship` refuses and asks for `git rebase --autostash origin/<base>` in the main checkout; a base ahead only by canon scaffold commits ships, and those commits are published with the archive". Leave the release step at `:133` alone, since it is a different flow.
- **`recovery.md`:** add a short section, `## --ship refuses: local base diverged after an external merge`. It gives the D4.1 diverged refusal and the `git rebase --autostash origin/<base>` fix, and says not to use `post-merge-sync` here, because it compares trees and refuses when the merged PR's code is missing locally. Under the existing `post-merge-sync` section (`:120-127`), add one line pointing `--ship`'s diverged refusal to the new section.
- **`docs/decisions.md:502`:** change "`--ship` does not push the scaffold to base." to: "`--ship` makes no separate scaffold push. Merged-state cleanup with a live worktree admits a base ahead only by canon-safe commits outside the shipped task folders, and the archive push publishes them."
- Then grep the source and docs once more for `must match origin`, `exactly before`, `post-merge-sync` and `in sync` (pattern 303), and fix any other copy on this path.

### Step R2.4: Tests

Files: `tests/run-task-ship-worktree-state-2.test.ts` (the main home, next to the C1 tests it replaces), `tests/run-task-ship-helpers.ts`

- **Helper:** add `commitLocalBase(f, { subject, files?: Record<string,string>, renames?: [from, to][] }): string` to `run-task-ship-helpers.ts`. It writes, renames or removes files in `f.localDir`, runs `git add -A`, commits with the given subject, and returns the sha. The canon scaffold subject is `task(other-task): commit artifacts pre-pipeline` (matches `SCAFFOLD_ARTIFACTS_SUBJECT`, `git.ts:267`).
- **AC-22** (fixture: `prepareWorktreeShipFixture(dir, [id], { merged: true, syncBase })`):
  - **(a)+(d)**, looped over `[[], ['--allow-divergent-base']]` with `syncBase: true`:
    - Setup: give the worktree a different uncommitted `handoff.md` edit (as the existing D4 tests do). Commit a scaffold that adds `tasks/other-task/spec.md`.
    - Assert exit 0, and that the archived `handoff.md` equals the main checkout's merged copy.
    - Assert the scaffold sha is still in local history.
    - Assert `git -C originDir merge-base --is-ancestor <scaffoldSha> refs/heads/main` succeeds and that origin `main`'s tip subject is `chore: archive <id>`.
  - **(b)**, with `syncBase: false`:
    - Commit the scaffold, then add `preserveSibling(f)`, the telemetry dirt that autostash must carry.
    - Ship. `assertWorktreeShipRefused(… /before the gate[\s\S]*git rebase --autostash origin\/main/)`, `doesNotMatch(/post-merge-sync|--allow-divergent-base/)`.
    - Run `gitIn(f.localDir, 'rebase', '--autostash', 'origin/main')`, re-ship, and assert exit 0. Origin contains a commit with the scaffold subject (the rebase rewrites the sha, so match by subject via `git log --format=%s`).
  - **(c)**, three rows with `syncBase: true`. For each: `assertWorktreeShipRefused` (no teardown, no archive change), the origin `main` ref unchanged, and the message lists the item and has no flag mention:
    - (i) a scaffold-subject commit that edits `tasks/<id>/handoff.md` → the message lists `tasks/<id>/handoff.md`.
    - (ii) a scaffold-subject commit that renames `tasks/<id>/handoff.md` to `tasks/other-task/handoff.md` → the message lists `tasks/<id>/handoff.md`.
    - (iii) an ordinary-subject commit that adds `src/example.ts` → the message lists `<sha7>` and `subject is not a canon scaffold subject`.
  - **(e):** a scaffold commit as in (a), plus `writeWorktreeShipGitShim(f, '[ "${1:-} ${2:-}" = "diff --no-renames" ]', 'printf "diff probe failed\\n" >&2; exit 1')`. Assert a refusal before the gate naming `git diff --no-renames` and `diff probe failed`. Before relying on the shim check, confirm with grep that no earlier ship call starts with `diff --no-renames`.
  - **Replace the old C1 pair (`:375-394`).** Its ahead-only row is (c)(iii) once the subject is checked. Its diverged row is (b). Delete the old `post-merge-sync` and "Push or otherwise reconcile" assertions.
- **Old pins:**
  - Update `:104`, `:227` and `:360` to the new builder text: `/contain origin\/main[\s\S]*git rebase --autostash origin\/main/`, and assert `doesNotMatch(/--allow-divergent-base/)` in one of them.
  - Update the help test at `:402` to `/already merged[\s\S]*live worktree[\s\S]*contain origin\/<base>[\s\S]*canon scaffold commits/`. Rename it to `AC-24: …`.
- **AC-23** (four tasks `a b c d`; mirror the B1 fixture at `:200`):
  - a and b: open PRs with live worktrees. Reuse `prepareWorktreeShipFixture` + `addSecondaryWorktree`, or the B1 wrapper. b's merge is denied.
  - c: an already-merged task with no live worktree. Give it a status in the main checkout with `worktree: false` and a `human_review`-ready state. Its branch `task/c` is pushed, squashed onto origin `main` and deleted from origin, and the fake `gh` returns a merged PR for `head=…c` and `pulls/<n>` with `MERGED`/`main`/head sha.
  - d: a pushed `task/d` whose PR the fake `gh` reports as closed with `merged_at: null`. The merged listing returns nothing.
  - Assert the `gh.log` merge attempts for a and b. Assert the stop's stderr has `canon run a c --ship`, `canon run b --ship` and a separate `canon run d --ship`, and none of `canon run a --ship\b` alone, `a c d` or `a b`.
  - Then run `canon run a c --ship`: exit 0, `tasks/_archive/a` and `tasks/_archive/c` exist, `tasks/d` stays active, and no new merge request appears in `gh.log`.
  - If the four-task fixture can't be built from the existing helpers, extend `run-task-ship-helpers.ts` (listed in Affected Files). Don't add a new test file.
- **Speed.** Keep `-2.test.ts` under a minute. If the new rows push it over, move the AC-22 (c) rows to `tests/run-task-ship-worktree-state.test.ts`, which is also listed.

### Step R2.5: Build and validate

- `npm run sync-templates`
- `npm run build` (updates `dist/orchestrator/run-task.js` and `dist/cli/index.js`)
- `npm run lint`
- `npm run type-check`
- `npm test`
- `npm run sync-templates:check`
- `npm run docs-refs-check`

Record red-first evidence for AC-22(a)–(e), AC-23 and the AC-24 help pin against `5463c21`. Report any skipped or failing check as exactly that. Add a handoff section `Iteration — reroute round 2` with the Changes table (including the mirrors), a Deviations table carrying the three plan-level calls above, AC-22 to AC-24 coverage, and Validation Outcomes.
