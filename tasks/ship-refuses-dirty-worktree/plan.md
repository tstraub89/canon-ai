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
