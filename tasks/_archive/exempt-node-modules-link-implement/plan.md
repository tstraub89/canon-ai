# Implementation Plan: exempt-node-modules-link-implement

> Written by: Claude | Implements: `tasks/exempt-node-modules-link-implement/spec.md`

## Approach

Move canon's existing `node_modules` link rule (`exemptNodeModulesPath()` and the helpers it calls) out of `src/orchestrator/main.ts` into `src/orchestrator/worktree.ts`, unchanged. Add one small filter there, `withoutCanonNodeModulesLinks()`, that takes parsed porcelain entries and drops only the entries the rule verifies. Then apply that filter wherever an implement-phase check reads `git status`: the change set (`collectImplementChangeSet()`), the revision check's non-continued read, implement accept, `operatorAcceptedImplement()`, the empty-table branch of `autoCommitCode()`, and `retryImplementAutoCommitAtReviewEntry()`. `autoCommitCode()` also gets one new abort for a Changes row that names a verified link. Each check keeps its own criteria for everything the filter leaves in.

The filter goes on porcelain *entries*, before any check turns them into path strings, because the rule needs the `??` status. Putting it inside `collectImplementChangeSet()` filters `paths` and `uncommitted` together, so the gate verdict, `otherChanged`, `dirtyOutside` and the `--force` advice all agree (docs/patterns.md §"Apply a gate exemption before every decision that reads the same dirty set").

Why `worktree.ts`: `main.ts` imports `phases/implement.ts` and `task/index.ts`, so the rule can't stay there (spec Implementation Notes). `worktree.ts` already holds `probeNodeModulesEntry()`, `resolveWorkspaceDirs()` and `resolveContainedPath()`. `git.ts`, `task/index.ts` and `phases/implement.ts` already import `worktree.js` at runtime. The only new edge is `worktree.ts` → `git.ts`, and it is type-only (`PorcelainEntry`). `worktree.ts` already imports `git, gitSafe` from `git.js` at runtime, so even that edge isn't new.

### Feasibility check

- **Exists:** all confirmed by grep in this session. `exemptNodeModulesPath`, `isExemptNodeModulesEntry`, `workspaceDirsForNodeModulesEntries`, `normalizeGitPath`, `matchesPorcelainPath`, `untrackedPorcelainPath`, `isNodeModulesEntryPath`, `porcelainEntryPaths` are at `src/orchestrator/main.ts:925-1044`. `operatorAcceptedImplement` (`main.ts:451`), `retryImplementAutoCommitAtReviewEntry` (`main.ts:658`), `autoCommitCode` (`main.ts:678`). `collectImplementChangeSet` (`git.ts:648`), `parsePorcelainEntries` (`git.ts:580`), `PorcelainEntry` type (`git.ts:520`). `probeNodeModulesEntry`, `resolveWorkspaceDirs(repoRoot, { emitWarnings })`, `resolveContainedPath` in `worktree.ts`. `isMeaningfulRevisionChange` and the revision branch (`phases/implement.ts:328, 486-512`). Accept's dirty check and `parsePorcelainPath` (`src/task/index.ts:894-911, 1219`). Test helpers `makeNodeModulesGateFixture`, `makeWorkspaceNodeModulesGateFixture`, `makeImplementGateFixture`, `runAutoCommitCodeInline`, `runReviewEntryRetryInline`, `runIsExemptNodeModulesEntryInline` (`tests/run-task-safety-helpers.ts`), `runTaskCmd` (`tests/task-cli.test.ts:2717`), `checkAcceptHint` (`tests/implement-change-gate.test.ts:483`).
- **Real path:** the gate goes `runImplementPhase` → `enforceImplementChangeGate` → `collectImplementChangeSet` (first pass, `branch`) or `collectContinuedImplementChanges` → `collectImplementChangeSet` (`session`) → `evaluateImplementChangeGate` and `buildChangeGateReason(dirtyOutside: changed.uncommitted…)`. The revision check takes `collectContinuedImplementChanges` when ranges exist, else its own `gitSafeAtRaw` + `parsePorcelain`. Accept runs in the CLI process, where `REPO_ROOT = resolveProjectRoot()` is the supervising main checkout and `gitCwd` is the task worktree. The rule's probe compares `cwd/<path>` with `REPO_ROOT/<path>`, which is the pair accept needs. Nothing on these paths applies the rule today. The QA-end (`commitQaArtifacts`), `--push`/`--pr` (`commitHumanReviewFiles`) and ship (`exemptShipPaths`) paths already apply it and only change their import.
- **Callers:** `collectImplementChangeSet`: `phases/implement.ts:223` and `:320` only, and both want the filter. `exemptNodeModulesPath`: `main.ts:1181, 1664, 2934`, all switching to the imported copy. `workspaceDirsForNodeModulesEntries`: `main.ts:1176, 1660, 2932`; they keep the default (warnings on), so AC-8 behavior holds. `isExemptNodeModulesEntry`: only `tests/run-task-safety-helpers.ts:1574`, whose import moves to `worktree.ts`. `operatorAcceptedImplement`: `main.ts:645, 682`. `retryImplementAutoCommitAtReviewEntry`: `main.ts:5252`. `parsePorcelain` in `phases/implement.ts` has only the one use at `:492`; drop it from the import once replaced.
- **Tests that can fail:** each red-first test needs a visible link: a trailing-slash `node_modules/` rule plus a real symlink, with the status assertion run first. AC-1: the gate passes on old code because `packages/x/node_modules` prefix-matches `packages/x/` and any path matches `./`. AC-2: old code puts `"node_modules"` in "Other files that did change" and leaves out `--force`. AC-3: old accept throws `working tree is not clean … ?? node_modules`. AC-4: old `isMeaningfulRevisionChange('node_modules')` is true, so there's no block. AC-5: old code finds `sourceDirty=['node_modules']`, so it returns false or aborts. AC-10 abort: old code stages and commits the listed link. AC-10 retry: old `dirty` contains a listed `node_modules`, so it returns true and commits.
- **Predicates:** the rule is unchanged (moved verbatim). The new filter keeps an entry unless `exemptNodeModulesPath(...) !== null`; it returns `[]` for an empty list, and it skips the workspace lookup when no entry is an untracked non-root `…/node_modules` (existing `workspaceDirsForNodeModulesEntries` short-circuit). `operatorAcceptedImplement` keeps its `stdout.trim() === ''` fast path, and a link-only tree then falls through to an empty `sourceDirty`, so it returns true. In `worktree: false` the root link is exempt and workspace links are not (existing `cwdReal === repoRootReal` branch). The spec records this.
- **Scope:** every file in the steps is in the spec's Affected Files. `src/orchestrator/validation.ts` (`evaluateImplementChangeGate`, `isChangeGateIgnoredPath`) is **not** changed. Filtering upstream covers it.
- **Async/stateful:** `retryImplementAutoCommitAtReviewEntry` is async but the change is a sync filter before its first `await`. The probe reads the filesystem at call time, with no cached state. N/A otherwise.

Spec contradictions found: none. Spec review verdict was `approved` with no nits.

## Steps

### Step 1: Move the link rule into `worktree.ts` and add the filter

Files: `src/orchestrator/worktree.ts`, `src/orchestrator/main.ts`

1. In `worktree.ts` add `import type { PorcelainEntry } from './git.js';` (type-only; leave the existing runtime import line alone).
2. Move these from `main.ts` to `worktree.ts` **verbatim**, exporting each: `normalizeGitPath`, `matchesPorcelainPath`, `untrackedPorcelainPath`, `isNodeModulesEntryPath`, `workspaceDirsForNodeModulesEntries`, `exemptNodeModulesPath`, `isExemptNodeModulesEntry`. Inside `worktree.ts`, replace `splitWorktree.X` with plain `X`. Keep the "Porcelain paths arrive decoded…" comment and the "Untracked-only…" comment.
3. Give `workspaceDirsForNodeModulesEntries` an optional second parameter `options: { emitWarnings?: boolean } = {}` and pass it through: `resolveWorkspaceDirs(REPO_ROOT, options)`. Existing callers pass nothing, so their warnings are unchanged.
4. Add the filter, next to the moved code:

   ```ts
   /**
    * Drops canon's own verified node_modules links (see exemptNodeModulesPath)
    * from a porcelain read and returns every other entry unchanged. Callers
    * keep their own criteria for what remains. Workspace lookup is silent:
    * worktree setup already reported any workspace problems.
    */
   export function withoutCanonNodeModulesLinks(entries: readonly PorcelainEntry[], cwd: string): PorcelainEntry[] {
       const workspaceDirs = workspaceDirsForNodeModulesEntries(entries, { emitWarnings: false });
       return entries.filter(entry => exemptNodeModulesPath(entry, cwd, workspaceDirs) === null);
   }
   ```

   In comments, don't write the phrases `canon task accept` or `--reroute`: `tests/recovery-hints.test.ts` registers every `src/` line containing them.
5. In `main.ts`, delete the moved definitions. Import what `main.ts` still uses: either reference `splitWorktree.normalizeGitPath` etc. (the `splitWorktree` namespace is already imported), or add a named import from `./worktree.js`. Pick one style and use it for all of them. `porcelainEntryPaths` stays in `main.ts` and calls the imported `untrackedPorcelainPath`. Update the three gate sites (`commitQaArtifacts` ~1176/1181, `commitHumanReviewFiles` ~1660/1664, `exemptShipPaths` ~2932/2934) only to call the imported functions. Their logic and warning behavior stay as they are (AC-8).
6. Do not re-export `isExemptNodeModulesEntry` from `main.ts`. AC-7 wants one definition and no second copy under another name.

Check: `grep -rnE "function exemptNodeModulesPath" src/` returns one line, in `worktree.ts`.

### Step 2: Filter the implement change set

Files: `src/orchestrator/git.ts`

`git.ts` already imports from `./worktree.js`; add `withoutCanonNodeModulesLinks` to that import. In `collectImplementChangeSet()`, inside the existing `try`:

```ts
const uncommitted = [...new Set(
    withoutCanonNodeModulesLinks(parsePorcelainEntries(status.stdout), cwd).flatMap(entry => entry.paths),
)].sort();
```

This matches today's `parsePorcelain` (a Set of every entry's paths), minus exempt entries. Leave `diff.files`/`committed` alone: a committed `node_modules` is a real change. `status.stdout` comes from `gitSafeAtRaw`, which doesn't trim. Keep it that way.

This one change covers the first-pass gate, reroute gate, resumed reroute and the revision check's continued branch (`collectContinuedImplementChanges` → `collectImplementChangeSet`).

### Step 3: Filter the revision check's own status read

Files: `src/orchestrator/phases/implement.ts`

In the `if (isRevision)` block (~line 490), replace `[...parsePorcelain(dirtyResult.stdout)]` with:

```ts
withoutCanonNodeModulesLinks(parsePorcelainEntries(dirtyResult.stdout), activeCwd).flatMap(entry => entry.paths)
```

Import `parsePorcelainEntries` from `../git.js` and `withoutCanonNodeModulesLinks` from `../worktree.js` (`worktree.js` is already imported there). Remove `parsePorcelain` from the `../git.js` import (no other use; lint will flag it). **Do not touch `isMeaningfulRevisionChange`.** A non-exempt `tasks/other/node_modules` stays not meaningful (spec Decision, the AC-4 pin).

No change to `enforceImplementChangeGate` or `buildChangeGateReason`. Both read the already-filtered `changed`.

### Step 4: Filter implement accept's dirty-tree check

Files: `src/task/index.ts`

Around lines 894-911. Keep `runGit` (it doesn't trim). Replace the line-based filter with an entry-based one that still uses accept's existing per-path classifier:

```ts
const dirtyEntries = withoutCanonNodeModulesLinks(parsePorcelainEntries(statusResult.stdout ?? ''), gitCwd);
const sourceDirty = dirtyEntries.map(entry => entry.raw).filter(line => {
    const dirtyPath = parsePorcelainPath(line);
    if (!dirtyPath) return true;
    return !ids.some(id => isPipelineOwnedAcceptPath(dirtyPath, id, gitCwd));
});
```

- Import `parsePorcelainEntries` from `../orchestrator/git.js` (that import line already exists) and `withoutCanonNodeModulesLinks` from `../orchestrator/worktree.js` (already imported for `PIPELINE_TELEMETRY_FILES`).
- Keep `parsePorcelainPath` + `isPipelineOwnedAcceptPath` exactly as they are. Accept's symlink resolution into task folders is a Non-Goal. The only change is which entries reach that classifier.
- `parsePorcelainEntries` throws on a malformed line. That happens inside `taskAccept`, which already reports errors by throwing `Error`, so a throw is acceptable. Don't swallow it.
- Error text is unchanged (`entry.raw` is the same porcelain line as before).
- Update the comment above the block to mention that canon's verified `node_modules` link is also left out. Don't write `canon task accept` in it.

### Step 5: Auto-commit checks in `main.ts`

Files: `src/orchestrator/main.ts`

1. **`operatorAcceptedImplement()`** (~451): export it (AC-5 tests call it directly). Replace `[...splitGit.parsePorcelain(dirty.stdout)]` with `withoutCanonNodeModulesLinks(splitGit.parsePorcelainEntries(dirty.stdout), cwd).flatMap(e => e.paths)`. Keep the `trim() === ''` fast path and the `isPipelineOwnedPath` filter.
2. **`autoCommitCode()`, empty-table branch** (~722-737): same replacement for `allDirty`. Abort text is unchanged.
3. **`autoCommitCode()`, listed-link abort** (new). Put it right after `dirtyResult` is read and the `!dirtyResult.stdout.trim()` early return (~749-756), and before `dirtyFiles`/`toStage`. That is before any `git add`, so nothing needs restoring.
   - Parse `const dirtyEntries = splitGit.parsePorcelainEntries(dirtyResult.stdout);`
   - Compute the verified link paths: `const workspaceDirs = workspaceDirsForNodeModulesEntries(dirtyEntries, { emitWarnings: false });` then collect `exemptNodeModulesPath(entry, cwd, workspaceDirs)` for every entry where it isn't null.
   - Find listed rows: walk `taskIds` × `parseHandoffChangesRows(taskId).files` (you can collect a `Map<path, taskId[]>` in the existing loop at ~689-696 instead of parsing twice). A row matches when `normalizeGitPath(file) === normalizeGitPath(linkPath)`.
   - If any row matches, call `splitCli.die(...)` with a message that names each row and the fix, for example:
     ```
     Auto-commit aborted: handoff.md's Changes table lists canon's own node_modules link, which canon never commits.
         [task-a] packages/x/node_modules
       Remove that row from the Changes table and run again.
     ```
     Don't use the phrases `canon task accept` or `--reroute`.
   - Keep `const dirtyFiles = splitGit.parsePorcelain(dirtyResult.stdout);` as it is for the rest of the function. A listed `node_modules` that fails verification (a regular file, a wrong-target link, staged) goes through the existing staging path unchanged (AC-10 case 4). Don't add any other `node_modules` handling: an *unlisted* link next to listed files is already left alone, because staging only adds listed paths and `findUncoveredTrackedChanges` skips untracked entries (AC-10 case 2 pins this).
4. **`retryImplementAutoCommitAtReviewEntry()`** (~667-669): replace `splitGit.parsePorcelain(status.stdout)` with `new Set(withoutCanonNodeModulesLinks(splitGit.parsePorcelainEntries(status.stdout), cwd).flatMap(e => e.paths))`. A handoff whose only dirty listed path is the link then returns false before any fix-up or commit.

### Step 6: Tests

Files: `tests/run-task-safety-helpers.ts`, `tests/implement-change-gate.test.ts`, `tests/codex-failure-reason.test.ts`, `tests/task-cli.test.ts`, `tests/run-task-safety-staging.test.ts`

**Helpers (`tests/run-task-safety-helpers.ts`):**
- `runIsExemptNodeModulesEntryInline`: change the import from `src/orchestrator/main.ts` to `src/orchestrator/worktree.ts`. That is the only change to existing helper behavior.
- Add `assertPorcelainShows(cwd: string, lines: readonly string[])`: runs `git status --porcelain=v1 -uall` and asserts each `?? <path>` line is present. Every link-visible fixture calls it before the code under test runs.
- Add `linkCanonNodeModules(localDir, worktreeDir, workspaces: readonly string[] = [])`: symlinks `worktreeDir/node_modules → localDir/node_modules` and each `worktreeDir/<ws>/node_modules → localDir/<ws>/node_modules`, then calls `assertPorcelainShows` for them.
- Extend `makeImplementGateFixture` with an optional 4th parameter `options: { nodeModules?: { workspaces: readonly string[] } } = {}`, valid only with `mode === true` (assert that). When it's set, before the existing `gitIn(localDir, 'add', 'tasks')` + `commit 'add scaffold'` on `main`:
  - write `.gitignore` = `node_modules/\n`;
  - write `package.json` = `{"name":"fixture","workspaces":["packages/*"]}`;
  - for each workspace, write `<ws>/package.json` = `{"name":"<basename>","version":"1.0.0"}`;
  - `git add` these so they land in the same `main` commit (the task branch diff stays empty);
  - create `localDir/node_modules/marker.txt` and `localDir/<ws>/node_modules/marker.txt` (both ignored on `main` by the trailing-slash rule).
  
  After `git worktree add`, call `linkCanonNodeModules(localDir, activeCwd, workspaces)`. Return `linkPaths` (`['node_modules', ...ws/node_modules]`) on the fixture object.
- Give `runAutoCommitCodeInline` an optional `env` argument merged over `childEnvWithoutTasksOverride()`, so worktree tests can set `CANON_TASKS_DIR_OVERRIDE` the way `runReviewEntryRetryInline` does. Add an `runOperatorAcceptedImplementInline(taskId, cwd, env)` that imports `main.ts` and prints `String(m.operatorAcceptedImplement([id], cwd))`.

Use `packages/x` as the workspace name in the new tests, to match the ACs. The existing `makeWorkspaceNodeModulesGateFixture` uses `packages/a`; that's fine for the unit tests that reuse it (AC-5, AC-6, AC-10, accept). Use `packages/x` where you build the workspace yourself.

**`tests/implement-change-gate.test.ts` (AC-1, AC-2, AC-4 non-continued, AC-6 gate):**
- AC-1 (red-first): `fixture(dir, undefined, true, { nodeModules: { workspaces: ['packages/x'] } })`; `f.spec(id, 'packages/x/')`; `assertBlocked(f, f.phase(), /No Affected Files changed/)`. Second case: same fixture with no workspaces, `f.spec(id, './')`, first pass blocks. Add a reroute variant of one of them: `commitEarlierChange(f)` (seed file, outside `packages/x/`), `f.reroute()`, and expect `/This reroute changed no Affected Files/`.
- AC-2 (red-first): link-visible fixture, first pass, no edits, empty branch. Assert the reason does not match `/node_modules/`, `/Other files that did change/` or `/Commit or discard/`, and that its accept command (the `\x60(canon task accept [^\x60]+)\x60` capture used by `checkAcceptHint`) ends with `--force`. Second case: `f.edit('unrelated.txt')` too, so the reason names `"unrelated.txt"` and not `node_modules`. Optionally run the printed command, as `checkAcceptHint` does, to show it succeeds.
- AC-4, non-continued: set `code_review.iterations_current_loop = 1` (as at line ~775), write a valid handoff with `writeImplementEvidenceFixture`, keep the spec as is, create `notes.md`, and commit `tasks/<id>/handoff.md` and `notes.md` in `f.activeCwd`. Run `f.main([])` or `f.phase()`:
  - only the links are uncommitted → `assertBlocked(f, run, /resumed-session hallucination signature/)` and the "produced no source-file changes" warning in stderr (red-first);
  - the session leaves an uncommitted seed edit (`f.script(appendSeed)`) → not blocked;
  - the session writes a regular file at `tasks/other/node_modules` (via `f.script`) → still blocks (regression pin; must pass on old code too).
- AC-6, gate side: one test per variant at the root and at `packages/x/node_modules`: a symlink to a fresh directory under `dir` outside every task folder, a regular file, and a staged link (`git add -f`). Create each **in the session script** (`f.script(...)`), not before the run: implement-entry worktree setup aborts on a wrong-target root symlink, and the session is where the implementer would create it anyway. Remove the canon link at that path first, inside the same script. Use an Affected File matching the path (`./` for root, `packages/x/` for workspace), and `assertPassed`, so the entry still counts as a change.

**`tests/codex-failure-reason.test.ts` (AC-4 continued):**
Build on `a clean revision after a usage limit …` (~line 783) and `makeHistoryFixture`. Make a link-visible worktree variant: add the same `nodeModules` option to `makeHistoryFixture`, or build `makeImplementGateFixture(dir, undefined, true, { nodeModules: … })` and add the same `.git/info/exclude` line. Cases:
- a continued revision whose interrupted attempt committed nothing and whose resumed session changes nothing, with only the link uncommitted → blocked with the hallucination signature (red-first);
- a continued revision whose interrupted attempt committed a counted seed change → not blocked (mirror the existing `newReviewRound=false` branch).

**`tests/task-cli.test.ts` (AC-3, AC-6 accept):**
Follow `task accept … routes to the task worktree` (~line 2990) and `runTaskCmd(repo, ['accept', id, 'implement'], { CANON_WORKTREES_ROOT, CANON_SKIP_PHASE_GATE: '1' })`. Run it with `cwd` set to the fixture main checkout so the child's `REPO_ROOT` is the fixture and not canon-ai. Commit a `.gitignore` with `node_modules/` (plus `package.json` with `workspaces` and `packages/x/package.json` for the workspace case) on `main` before `git worktree add`, create the `node_modules` dirs in the main checkout, link them, and call `assertPorcelainShows`. Cases:
- committed non-empty diff, valid handoff, only the root link → status 0 (red-first);
- the same with the workspace link too → status 0;
- plus an uncommitted `src2.txt` → non-zero, stderr matches `src2.txt` and doesn't match `node_modules`;
- no committed diff → non-zero, stderr matches `is empty — no work has landed`, not `working tree is not clean`;
- AC-6 accept: a regular file, a symlink to a directory outside every task folder, and a staged link at `node_modules` (and at `packages/x/node_modules`) → refuses with `working tree is not clean` naming that path.

**`tests/run-task-safety-staging.test.ts` (AC-5, AC-10):**
Use `makeWorkspaceNodeModulesGateFixture(dir, 'task-a', 'node_modules/\n')` with `linkCanonNodeModules(localDir, worktreeDir, ['packages/a'])`. Write the task folder (spec, handoff via `writeImplementEvidenceFixture`, status via `makeCompleteStatus`) under `worktreeDir/tasks/task-a` and commit it on the task branch. Pass `CANON_TASKS_DIR_OVERRIDE=<worktreeDir>/tasks` to the inline runners.
- AC-5: status with `phases.implement.operator_accepted = true` and `operator_accepted_sha = HEAD`, only the links dirty → `operatorAcceptedImplement` prints `true` (red-first). Empty Changes table (`writeImplementEvidenceFixture(..., [])`) → `runAutoCommitCodeInline` exits 0, `git diff --cached --name-only` is empty, HEAD is unchanged (red-first). Add a dirty `src/a.ts` → it exits non-zero, stderr names `src/a.ts` and not `node_modules`.
- AC-10.1: handoff lists `` `src/a.ts` `` (dirty, tracked) and `` `packages/a/node_modules` `` → non-zero, stderr names `packages/a/node_modules` and "Remove that row", the index is empty, HEAD is unchanged, `?? packages/a/node_modules` is still present. Repeat with the root `` `node_modules` ``.
- AC-10.2: handoff lists the new file `` `packages/a/b.ts` `` only → exit 0; `git ls-tree -r HEAD --name-only` has no `node_modules` path; the links are still `??`.
- AC-10.3: `src/a.ts` committed and clean, handoff lists `` `src/a.ts` `` and `` `node_modules` ``, only the root link dirty → `runReviewEntryRetryInline` prints/returns `false` and HEAD is unchanged. The runner's `.then(m => m.retry…)` doesn't print the boolean; add `.then(r => console.log(String(r)))` in a new runner or an optional flag (red-first).
- AC-10.4: no root link; a regular file at `worktreeDir/node_modules` listed in the handoff → committed (`latestNameStatuses` contains `A\tnode_modules`).

**Red-first proof:** for each red-first test, stash the `src/` change (or revert the single filter call it exercises), confirm the test fails for the stated reason, then restore. Record the result per AC in the handoff.

### Step 7: Docs

Files: `docs/pipeline-orchestrator.md`, `.claude/skills/canon-pipeline/recovery.md` (then `npm run sync-templates` to update both `templates/` mirrors)

- `docs/pipeline-orchestrator.md`:
  - §Implement change gate (~line 448, the "The gate ignores telemetry…" paragraph): add that the gate, and the revision check, ignore canon's verified `node_modules` link (the same rule as the QA-end exemption), and that anything else at those paths still counts.
  - The `accept` row (~line 131): say that implement accept's dirty-tree guard also ignores canon's verified link.
  - Auto-commit (~line 452): say that the auto-commit checks ignore canon's verified link, never commit it, and abort when a Changes row names it, naming the row.
  - QA-end paragraph (~line 458): reword "is exempt from both this gate's dirty-tree check and the `human_review` dirty-tree check below" so it no longer says the exemption covers only those two. For example, "is exempt from this gate's dirty-tree check, the `human_review` dirty-tree check below, and the implement-phase checks (change gate, revision check, implement accept, auto-commit)". Keep the rule's full predicate as it is.
- `.claude/skills/canon-pipeline/recovery.md` line 38 ("No change is correct"): add that canon's own `node_modules` link doesn't count as an uncommitted file and needs no cleanup before the accept command.
- Run `npm run sync-templates` and then `npm run sync-templates:check`. Both files are in `CANON_OWNED`.

### Step 8: Build and validate

Files: `dist/cli/index.js`, `dist/orchestrator/run-task.js`

Run `npm run build && npm run type-check && npm run lint && npm test`, `npm run sync-templates:check`, `npm run docs-refs-check`. Commit the rebuilt `dist/` with the change. Confirm the AC-7 greps:
- `grep -rnE "function exemptNodeModulesPath" src/` → exactly one line, in `src/orchestrator/worktree.ts`;
- `grep -nE "from '[^']*/main(\.js)?'" src/task/index.ts src/orchestrator/phases/implement.ts src/orchestrator/git.ts src/orchestrator/worktree.ts` → no output.

AC-8: `git diff` on `tests/run-task-safety-staging.test.ts`, `tests/run-task-safety-worktrees-pr.test.ts` and `tests/run-task-ship-worktree-state.test.ts` must show no changed assertions in existing `node_modules` tests (only added tests in the staging file).

## Testing Plan

- **Unit / integration (node:test):** listed per AC in Step 6. Every link-visible fixture asserts `git status --porcelain=v1 -uall` shows the link before the code under test runs. Red-first ACs (1, 2, 3, 4, 5, 10.1, 10.3) must be shown failing on the pre-fix code.
- **Regression pins (pass before and after):** AC-4 `tasks/other/node_modules`, AC-6 (all variants), AC-8 (existing tests untouched), AC-10.2, AC-10.4.
- **Structural:** the AC-7 greps in Step 8.
- **E2E:** N/A. No UI. The Human Test Plan is the live check.

## Risks for the implementer

- **Vacuous pass:** with a bare `node_modules` ignore rule, or with the link created before `.gitignore` is committed on `main`, the link is hidden. Always assert the status first.
- **`REPO_ROOT` is fixed at import:** run accept, auto-commit and implement in a child process whose `cwd` is the fixture main checkout or worktree (`resolveProjectRoot` resolves a linked worktree to its main checkout). Never call accept in-process from the canon-ai test runner.
- **macOS `/var` vs `/private/var`:** the rule already realpaths both sides. Don't add string comparisons of absolute paths in new tests without `canonicalizeTestPath`.
- **Workspace eligibility:** `resolveWorkspaceDirs` needs a regular `package.json` in the workspace and a pattern in the *main checkout's* `package.json`. If a workspace test can't see `?? packages/x/node_modules` exempted, check that first.
