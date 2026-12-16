# Implementation Plan: ship-pull-ignore-user-config

> Written by: Claude | Implements: `tasks/ship-pull-ignore-user-config/spec.md`

## Approach

Replace the argv at the three base-pull sites with `pull --no-rebase --ff-only origin <base>`, rename the command in the messages that quote it, update the old-argv test shims, add red-first tests for each site, update the two docs that quote the pulls, then rebuild `dist/`. No control flow changes (AC-7). Spec review verdict: `approved` (no nits).

**Feasibility check** (all found by searching code this session):

- **Exists:** `grep -rn "'pull'" src` finds exactly three argvs: `src/orchestrator/main.ts:1937` (`gitSafe('pull','--ff-only','origin',baseBranch)` in `assertLocalBaseInSyncWithOrigin`), `src/orchestrator/main.ts:2368` (`splitGit.gitSafe('pull','origin',baseBranch)` in `mergeOpenPRsAndPull`), `src/task/index.ts:1359` (`runGit(['pull','--ff-only','origin',targetBranch], …)` in `taskPostMergeSync`). Helpers `commitLocalShipBase`, `prepareWorktreeShipFixture`, `writeWorktreeShipGitShim`, `makeGitFixture`, `checkoutState` exist in `tests/run-task-ship-helpers.ts`. `makeGitFixture` pins `pull.rebase false` at line 45.
- **Real path:** Site 1 is reached from `shipTasks` (`main.ts` ~3490: `'pullFailed' in mergeResult` → `stopShip(...)`). Site 2 is reached before the gate and, for `strict`, goes through `failSync` (line 1864, `--ship aborted before the gate…`); the non-strict branch uses `fail(...)`. Site 3 is the `ahead === 0 && behind > 0` branch of `taskPostMergeSync`. Existing code on the path already does the divergence refusal for sites 2 and 3 (the `behind > 0 && ahead > 0` guard and `--ff-only`); site 1 had no such guard, which is why `--ff-only` fixes divergence there.
- **Callers:** the three pulls are inline statements, not functions with a changed return contract. Error-message consumers: tests matching `git pull --ff-only` (the AC-21 loop step label at `tests/run-task-ship-worktree-state-2.test.ts:640`) and the R2 shim (`:500`). `grep -rn "pull --ff-only\|git pull origin\|pull origin" docs .claude/skills templates src` found, beyond the three sites: `docs/pipeline-orchestrator.md:658` and `.claude/skills/canon-pipeline/recovery.md:146` (plus `templates/` mirrors), and `main.ts:3220` (the exempt worktree task-branch hint).
- **Tests that can fail:** AC-2 sets `pull.rebase true` / `branch.main.rebase true` after fixture creation, with an unstaged tracked main-checkout edit, so the pre-fix pull errors. AC-3 leaves the local base ahead and behind with `pull.rebase false`, so the pre-fix pull creates a merge commit and the base-tip assertion fails. AC-4 uses a base strictly behind, `pull.rebase true`, and dirt on a tracked file the incoming fast-forward does not touch. AC-5 is the same state through `taskPostMergeSync`. Each must be run against pre-fix code (stash the `src/` edits, or write the tests first) and seen red for the stated reason.
- **Predicates:** no new conditions. `behind > 0` / `ahead === 0 && behind > 0` stay unchanged. Boundary of the new argv: a base that is already up to date (site 1 after a merge whose commit is already local, as in AC-8's `syncBase: true`) is a no-op `--ff-only` pull and must still succeed.
- **Scope:** every file touched is in the spec's Affected Files. `tests/run-task-ship-helpers.ts` only if a helper is needed (see Step 4).
- **Async/stateful:** N/A (no async or cancellation change); only the one existing synchronous git call changes argv.

## Steps

### Step 1: Change the three argvs and the message text

Files: `src/orchestrator/main.ts`, `src/task/index.ts`

- `main.ts:1937`: `gitSafe('pull', '--no-rebase', '--ff-only', 'origin', baseBranch)`. Update line 1939 `failSync('git pull --no-rebase --ff-only', …)` and line 1940 to `` `git pull --no-rebase --ff-only origin ${baseBranch} failed: ${pull.stderr}` ``.
- `main.ts:2368`: `splitGit.gitSafe('pull', '--no-rebase', '--ff-only', 'origin', baseBranch)`.
- `main.ts:3491`: `` `--ship stopped after the PR merge succeeded: git pull --no-rebase --ff-only origin ${baseBranch} failed: …` ``.
- `src/task/index.ts:1359`: `runGit(['pull', '--no-rebase', '--ff-only', 'origin', targetBranch], …)`; update the comment at 1338 to name `git pull --no-rebase --ff-only`.
- Do not touch `main.ts:3220` (exempt task-branch hint) or `:1461`/`:1870` (`pull --rebase` hints about `--pr`, out of scope).
- Check: `grep -n "'pull', 'origin'\|'pull', '--ff-only'" src -r` returns nothing (AC-1). Diff of `src/` shows only argv and message strings (AC-7).

### Step 2: Update the old-argv test shims (AC-6)

Files: `tests/run-task-ship-worktree-state-2.test.ts`

- R2 (line ~500): condition `[ "$*" = "pull --no-rebase --ff-only origin main" ]`. Extend the shim action to write a marker first, for example `touch "${dir}/pull-shim-fired"; printf … ; exit 1`, and assert `fs.existsSync(path.join(dir, 'pull-shim-fired'))` after the first `ship`. The existing `/failed post-merge pull/` assertion already requires the shim output; the marker makes the guard lasting.
- AC-21 loop (line ~640): change the step label to `'git pull --no-rebase --ff-only'` and the check to `[ "$*" = "pull --no-rebase --ff-only origin main" ]`. Add a marker write to the action in the loop (one marker per step) and assert it exists, keeping the `result.stderr.includes(step)` assertion.
- Confirm each shim fires: temporarily change a shim condition to a never-matching value and see the test fail, then revert.

### Step 3: Add the red-first site tests (AC-2, AC-3, AC-4)

Files: `tests/run-task-ship-worktree-state-2.test.ts`

Follow `AC-8: main task dirt is archived for a clean worktree` (line 153) and the AC-22 divergence tests (line ~519). Use `withShipTempDir`, `prepareWorktreeShipFixture`, `gitIn(f.localDir, 'config', …)`. Keep each file under the Slow Test Discipline limits (this file already runs under `concurrency: 4`; if it grows past roughly a minute, move the new tests to a new `tests/run-task-ship-pull-config.test.ts` that reuses the helpers, and list it in the handoff Changes table as a deviation from the spec's Affected Files).

- **AC-2** (site 1 dirt): loop over `[['pull.rebase', 'true'], ['branch.main.rebase', 'true']]`. Fixture `{ syncBase: true }`; after creation set the config with `gitIn(f.localDir, 'config', key, value)`; append to `handoff` in the main checkout; run `ship(f)`. Assert `status === 0`, `doesNotMatch(result.stderr, /--ship stopped after the PR merge succeeded/)` and `match(readRel(f.localDir, `${archive}/handoff.md`), /Main checkout edit/)`. Name it `AC-8 variant: …` or `AC-2: … (${key})`.
- **AC-3** (site 1 divergence): fixture `{ initialFiles: {...hook?} }` with the default open PR and `syncBase: false` (local base stays behind once origin has the squash). `gitIn(f.localDir, 'config', 'pull.rebase', 'false')`; `commitLocalShipBase(f, scaffoldSubject, siblingScaffold)` (a canon-safe local commit so the divergence is the one `--allow-divergent-base` bypasses; if the open-PR gate still refuses with a different commit, use an ordinary commit). Record `before = gitIn(f.localDir, 'rev-parse', 'HEAD')` and `remote = gitIn(f.originDir, 'rev-parse', 'main')` before shipping. Run `run(f.localDir, [id, '--ship', '--allow-divergent-base'], f.fakeTools, f.env)`. Assert: non-zero status; stderr matches `/--ship stopped after the PR merge succeeded: git pull --no-rebase --ff-only origin main failed/` and `/git rebase --autostash origin\/main/`; local `HEAD` equals `before`; `gitIn(f.localDir, 'rev-list', '--merges', '--count', 'HEAD')` is `0`; origin `main` is unchanged from `remote` and `git merge-base --is-ancestor <local commit> refs/heads/main` in origin fails (use `assert.throws`). Run on the pre-fix code and confirm red on the base-tip assertion (merge commit created).
- **AC-4** (site 2): fixture `prepareWorktreeShipFixture(dir, [id], { merged: true, syncBase: false, scaffoldFiles: { [`${folder}/notes.md`]: 'base notes\n' } })`. That file is committed to the base before the task worktree forks and the squash tree keeps it unchanged, so it is a tracked task-folder file the incoming fast-forward does not touch (verify with `git -C <local> diff --name-only HEAD origin/main`; pick another scaffold file if it appears). `gitIn(f.localDir, 'config', 'pull.rebase', 'true')`, append a line to that file in the main checkout, run `ship(f)`. Assert `status === 0`, the task is archived (`fs.existsSync(path.join(f.localDir, archive))`), the archived `notes.md` contains the edit, and `assertNoPrMergeInvoked(f.log)`. Before asserting, confirm the dirt is accepted for another reason by checking the same fixture without the rebase config passes (one-off manual check, not a separate test). Red-first: pre-fix stderr contains `cannot pull with rebase`.

### Step 4: Add the site 3 test (AC-5)

Files: `tests/task-cli.test.ts`

Next to `task post-merge-sync allows untracked files that do NOT conflict…` (line 2627), add `task post-merge-sync fast-forwards with pull.rebase=true and an unrelated dirty tracked file`. Copy that test's setup (`withTempDir`, `origin.git`, `work`, `git(...)`, `withCwd`, `captureStdout`). Differences: commit and push `src.txt` plus `other.txt`; `git(work, ['config', 'pull.rebase', 'true'])`; clone origin to a second dir, commit a change to `other.txt`, push; in `work` append to `src.txt` (dirty, tracked, untouched by the incoming commit). Inside `withCwd(work, …)` call `taskPostMergeSync()` and assert it does not throw, `git rev-parse HEAD` equals `git rev-parse origin/main`, and `fs.readFileSync(src.txt)` still contains the edit. Pre-fix this throws `git pull failed` (git output is `stdio: 'inherit'`, so it appears on the test's stderr). Only touch `tests/run-task-ship-helpers.ts` if a helper turns out to be needed; none is expected.

### Step 5: Update docs and skill text (AC-8)

Files: `docs/pipeline-orchestrator.md`, `.claude/skills/canon-pipeline/recovery.md`, `templates/docs/pipeline-orchestrator.md`, `templates/.claude/skills/canon-pipeline/recovery.md`

- Edit the roots only: `docs/pipeline-orchestrator.md:658` ("`--ship` fast-forwards with `git pull --no-rebase --ff-only`") and `recovery.md:146` (symptom: `git pull --no-rebase --ff-only origin <base>` fails). Add no new claims beyond the command name.
- Run `npm run sync-templates`, then `npm run sync-templates:check`. Do not hand-edit the `templates/` mirrors.
- `grep -rn "pull --ff-only origin\|git pull origin" docs templates .claude/skills` must find only the exempt references (`docs/release-process.md`, the task-branch hint in prose, if any). Also read `docs/pipeline-orchestrator.md` for any sentence describing the post-merge pull as merging or following the operator's config (Docs Impact check) and fix only if it says so.

### Step 6: Rebuild `dist/` and validate (AC-9)

Files: `dist/orchestrator/run-task.js`, `dist/cli/index.js`

- `npm run build`, then `grep -ln "no-rebase" dist -r` to confirm which bundles carry the change. If a bundle other than the two in the spec's Affected Files changes, list it in the handoff Changes table and record it in `notes.md`.
- Run the spec's Validation Required set: `npm run lint`, `npm run type-check`, `npm test` (full), `npm run build` then `git status --short dist` shows only the expected bundles, `npm run sync-templates:check`, `npm run docs-refs-check`.
- Skipped tests (worktree-guard tests the Codex sandbox may skip) are unverified; report them as such in the handoff.

## Testing Plan

- **Unit/integration (new):** AC-2 (two config variants), AC-3, AC-4 in `tests/run-task-ship-worktree-state-2.test.ts`; AC-5 in `tests/task-cli.test.ts`. Each verified red against pre-fix `src/` for the stated reason, then green.
- **Updated:** R2 and AC-21 shims in `tests/run-task-ship-worktree-state-2.test.ts`, with lasting marker assertions.
- **Checks:** full validation set from the spec. E2E/prerender/migration are N/A per `docs/architecture.md`.
- **Handoff:** the Changes table must list the four `templates/` and docs rows (two roots plus two mirrors), both rebuilt `dist/` files, and every test file touched.

## Reroute Plan

### Round Scope

Feasibility (found by searching the worktree, not recalled):
- **Exists:** pull argvs at `src/orchestrator/main.ts:1937` (`gitSafe`, site 2) and `:2368` (`splitGit.gitSafe`, site 1, inside `mergeOpenPRsAndPull`), `src/task/index.ts:1359` (`runGit`, site 3). Messages naming the command: `main.ts:1941-1942`, `:3491`, comment `task/index.ts:1338`. `checkUnarchivedShipEdits` (`main.ts:2865`) has one caller, the `mergedLive` loop (`main.ts:3376`). `restoreThenDie` is defined at `main.ts:3337`.
- **Real path (A-2):** site 1 `pullFailed` → `stopShip` (`main.ts:3490`) returns before the `carryCandidates` block (`:3498`). The retry sees the PR merged → `mergedLive` → `assertLocalBaseInSyncWithOrigin` → `checkUnarchivedShipEdits` (warn only) → archive of the main copy → `git worktree remove --force`. Confirmed by reading those lines; the red-first test is the executed confirmation.
- **Callers:** the three pull sites have no other callers of changed contracts; message text is asserted in `tests/run-task-ship-worktree-state-2.test.ts` (AC-3, shim at AC-6/AC-21) and `tests/task-cli.test.ts` (AC-5 shim). The only caller of `checkUnarchivedShipEdits` is `main.ts:3376`, so changing it affects only the merged-live path. R4 (`worktree-state-2.test.ts:222`) pins the current warn-and-exit-0 behavior for a differing *ignored* main file.
- **Tests that can fail:** A-1 needs `pull.rebase=true`, `merge.autostash=true`, `rebase.autostash=false`, and a tracked main-checkout file edited both locally (uncommitted) and by the incoming fast-forward; without `--no-autostash` the pull exits 0 with a `UU` file and an `autostash` stash entry. A-2 needs an open-PR ship with `--allow-divergent-base`, a live worktree with an uncommitted tracked task-folder edit that the main checkout lacks, and one unpushed local base commit; pre-fix the retry exits 0 and the edit is in neither the archive nor the worktree.
- **Predicates:** A-2 refusal fires on a non-empty set of worktree task edits that differ from the main copy. Boundaries: empty (no worktree edits) → no refusal; edits identical to the main copy (`matching`) → no refusal; a differing ignored file (R4) → still warn per R4 (see Step 3). Unreadable worktree state (the existing `catch` warn) stays a warn.
- **Scope:** every file below is in the amendment's Affected Files table. `tests/run-task-ship-worktree-state.test.ts`, `tests/run-task-ship-helpers.ts` only if needed.
- **Async/stateful:** the mechanism touches no concurrency. State across the stop is on disk only (worktree + main checkout); the retry is a fresh process. Nothing is deleted before the refusal (it runs before `runShipGate`, archive and teardown).
- No contradiction with the spec found.

Already implemented (not re-planned): original Steps 1–6 (three argvs, AC-2–AC-5 tests, AC-6 shims, docs/skill, dist). The prior review (`review-prior-1.md`) was approved-with-nits with no blocking findings; the restored default-config test is in commit `5329ad1`. The one optional nit still open (`task/index.ts:1338` comment) is fixed in Step 1 because that line changes anyway.

**A-2 mechanism decision (recorded per the amendment): (b) stop before teardown.** Why not (a): the carry needs the base to contain the merge and relies on the pre-merge `head`/tree mismatch checks (`main.ts:3501-3503`); after an operator rebase the retry has no `carryCandidates` (the PR is merged, so the open-PR carry setup at `:3182-3266` is skipped) and rebuilding that state would widen scope into the carry machinery. (b) is a refusal in one place with nothing lost.

### Steps

1. **A-1: add `--no-autostash` (AC-1 amended).** Change the three argvs to `'pull', '--no-rebase', '--ff-only', '--no-autostash', 'origin', <base>` (`main.ts:1937`, `main.ts:2368`, `task/index.ts:1359`). Update every message naming the command: `main.ts:1941-1942` (`failSync` label and `fail` text) and `main.ts:3491`, plus the `task/index.ts:1338` comment (stale-comment nit). Then `rg -n "'pull'" src` must show only the new form, and `rg -n "pull --no-rebase --ff-only origin" src docs templates .claude/skills tests` finds every restatement to update.
2. **A-1 red-first test** in `tests/run-task-ship-worktree-state-2.test.ts`: reuse the AC-2 fixture shape (site 1). Set the three config values, dirty a tracked file in the main checkout that the merged PR also changes (it must be dirt that open-PR ship admits). Assert ship stops through the pull-failure path (non-zero, `--ship stopped after the PR merge succeeded` plus the new command), `git stash list` is empty, and no file is `UU`. Run it against the pre-fix argv first to record that it fails (exit 0, `Created autostash`). Update the AC-3 and any other assertions that match the old command text, and the AC-6/AC-21 shim argv (`worktree-state-2.test.ts`) and the AC-5 shim/expectation in `tests/task-cli.test.ts`; keep each fired-marker assertion.
3. **A-2 implementation (`main.ts`, mergedLive loop at `:3376`).** After `checkUnarchivedShipEdits` and before `runShipGate`/archive, if the worktree has task-folder edits that differ from the main copy, `restoreThenDie` with: the cwd, each differing relative path, a *keep* instruction (copy the file into the main checkout's `tasks/<id>/` path, then re-run `--ship`), and a *discard* instruction (revert or remove it in the worktree, e.g. `git -C <worktree> checkout -- <path>` for tracked files, delete for untracked, then re-run `--ship`). Use `shipErrorText`/`splitState.shellQuoteArg` for quoting like neighboring messages. Refactor `checkUnarchivedShipEdits` to also return the `omitted` list rather than only warning, so the caller decides; keep the `catch` warn path unchanged (cannot read state → warn, as today). Scope the refusal so R4 keeps passing: ignored-file differences that R4 pins stay a warn (they are already excluded from the archive commit and called out by `stageShipArchives`); refuse only for `omitted` paths that are not ignored additions. The implementer must verify this split against the R4 fixture; if it cannot be separated cleanly, update R4 deliberately and say so in handoff rather than weakening the refusal.
4. **A-2 red-first test** (`worktree-state-2.test.ts`; use `tests/run-task-ship-helpers.ts` only if the fixture needs a helper): build the Finding 2 scenario (`--allow-divergent-base`, uncommitted tracked task-folder edit only in the worktree, one unpushed local base commit); run ship (stops at the pull); reconcile with `git rebase --autostash origin/<base>` as the guidance says; re-run ship. Assert for (b): exit non-zero; message names the differing file, a keep instruction (copy into the main checkout's task folder) and a discard instruction; worktree dir and the edit still on disk; nothing archived. Add a follow-through case: after the operator copies the edit into the main checkout, the retry succeeds and the archive contains it. Run the first test against the unfixed Step 3 to confirm it fails (retry exit 0, edit lost). Check `run-task-ship-worktree-state.test.ts` for any merged-cleanup test with a differing tracked worktree edit and update only if Step 3 changes its outcome.
5. **Docs (A-1/A-2/A-3).** `docs/pipeline-orchestrator.md` (new pull command in the Base fast-forward text; describe the merged-retry refusal and keep/discard recovery in the `--ship` recovery text), `.claude/skills/canon-pipeline/recovery.md` (new command), then `npm run sync-templates` and `npm run sync-templates:check`. Words must work for adopters (no canon-ai-only paths).
6. **Validate.** `npm run build` (commit `dist/orchestrator/run-task.js` and `dist/cli/index.js`), `npm run type-check`, `npm run lint`, the two ship test files and `tests/task-cli.test.ts` plus the full `npm test` (one expected run-task-safety failure in a Claude worktree; do not report it as passing), `npm run docs-refs-check`. Record red-first evidence for A-1 and A-2 in the handoff.

### Testing Plan (round)

A-1 and A-2 tests above are red-first; existing AC-2–AC-6, R4 and B2 stay green. The default-config pull test from `5329ad1` stays.
