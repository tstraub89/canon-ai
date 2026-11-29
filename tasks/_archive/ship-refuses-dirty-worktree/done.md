# Completion Summary: ship-refuses-dirty-worktree — --ship archives worktree task edits and refuses unmerged code edits or a stale worktree

> For the human. This is what you need to know.

## What Changed

`--ship` now archives what its gate read, for tasks with a live worktree. While a task's PR is open, `--ship` takes the task folder's uncommitted edits from the worktree as a git-generated patch, refuses first if the worktree has uncommitted code outside the task folder or is not at the PR branch's tip, merges, applies the patch to the merged base, and only then runs the gate and archive. A resolved manual check (for example, a pending check you mark passed in the worktree) now lands in the archive, where it used to be lost when the PR merged with the old row and teardown deleted the edit. When a PR was merged outside `--ship`, the gate and archive read the main checkout's merged task folder, `--ship` syncs the base first, and it warns about worktree task edits it will not archive in that state. The base may be ahead of origin when its only unpushed commits are canon's own scaffold and telemetry commits; the archive push publishes them. A diverged base refuses with a `git rebase --autostash origin/<base>` instruction. Other changes: a worktree `status.json` that is missing or invalid refuses with a clear message; a main-checkout task-folder edit that conflicts with the carry refuses before the gate; probe failures refuse rather than skip; the next-step hint on a gate refusal says where to resolve the check; partial bundle stops print one retry command per group; the telemetry fold consumes a worktree fragment copy only when it matches the folded copy, inside its existing rollback; and `assertNoPrMergeInvoked` now detects the REST merge request canon actually sends.

## Files Changed

- `src/orchestrator/main.ts` — ship flow: live-worktree discovery, PR state, open-PR refusals, the patch carry, merged-state base sync and gate, base admission, partial-bundle retry groups, and restoration of preserved shared-doc dirt on failure.
- `src/orchestrator/telemetry-fold.ts` — the fold consumes matching worktree fragment copies inside its all-or-nothing rollback; reports differing copies; restores modes and symlink targets.
- `src/orchestrator/cli.ts` — `canon run --help` text for the open-PR carry, merged-state admission and the rebase remedy.
- `tests/run-task-ship-helpers.ts` — real linked worktrees with a bare origin, controlled task and base changes, staged-tree checks, and the REST merge-request assertion.
- `tests/run-task-ship-worktree-state.test.ts` (new) and `tests/run-task-ship-worktree-state-2.test.ts` (new) — open carry and gates, code and worktree guards, merged cleanup, admission and publishing, partial bundles, probe failures and failure injection.
- `tests/run-task-ship-docs-fold.test.ts` — fold retention and mode- and symlink-preserving rollback at the fold boundary.
- `tests/run-task-safety-worktrees-pr.test.ts` — full-send to ship with a real worktree.
- `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` — the carry, refusals, merged-state admission, partial-bundle retry and telemetry recovery (mirror in sync).
- `.claude/skills/canon-pipeline/SKILL.md`, `templates/.claude/skills/canon-pipeline/SKILL.md`, `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` — open-PR checklist, where to resolve checks, the rebase route for a diverged base, and merged phase repair.
- `docs/decisions.md` — the scaffold-push decision records the merged-state admission and the archive push.
- `docs/codebase-map.md` — QA docs-freshness edit: the base-divergence row now names the strict merged-cleanup path (`assertLocalBaseInSyncWithOrigin`, `classifySafeToPushCommit`).
- `dist/orchestrator/run-task.js`, `dist/cli/index.js` — rebuilt by `npm run build`.
- `tasks/ship-refuses-dirty-worktree/lessons.md` (new), `tasks/ship-refuses-dirty-worktree/done.md`, `tasks/ship-refuses-dirty-worktree/pr-body.md` — QA artifacts.

## How to Test

1. **Pending check, PR open.** Take a task at human review with its PR open and a manual check pending. Mark the check passed in the worktree's task folder, do not commit, and run `canon run <id> --ship`. Expected: it merges without asking you to push, and the archived task shows the check as passed.
2. **Code edit, PR open.** With the PR open, change a source file in the worktree and leave it uncommitted. Run `--ship`. Expected: it stops before merging, lists the file, and says to commit and push it or revert it.
3. **Branch moved elsewhere.** With the PR open, push a commit to the task branch from another clone and run `--ship`. Expected: it stops and tells you to pull in the worktree. After you pull, `--ship` works.
4. **Conflicting main-checkout edit.** With the PR open and an uncommitted task-folder edit in the worktree, edit a different file in the same task folder in the main checkout and run `--ship`. Expected: it stops before merging, names the main-checkout file, and leaves both copies untouched.
5. **PR merged outside `--ship`.** Merge the PR on GitHub, mark a check passed only in the worktree, and run `--ship`. Expected: it warns that your worktree edit will not be archived and stops on the pending check, pointing at the main checkout's task folder. Resolve it there and run `--ship` again. Expected: it finishes and the archive shows the check passed.
6. **Full-send.** Run a full-send task to its draft PR, approve it, and run `--ship`. Expected: it merges without an extra push.
7. **Ahead-only base.** Start a second task so its scaffold commit sits unpushed on local `main`, then merge the first task's PR on GitHub, pull, and run `--ship` for the first task. Expected: it ships without asking you to push or reset, and the second task's scaffold commit is on origin afterwards.
8. **Diverged base.** Start a second task first, merge the first task's PR on GitHub without pulling, and run `--ship`. Expected: it refuses and tells you to run `git rebase --autostash origin/main`. After you do, re-running `--ship` ships.

## Test Results

The results below are the implementer's recorded final run (`tasks/ship-refuses-dirty-worktree/handoff.md`, Iteration 3, Re-run validation). QA did not re-run the suite. The one exception is `docs-refs-check`, which QA re-ran after its docs edit.

| Check | Result |
|---|---|
| Lint (`npm run lint`) | Pass |
| Type-check (`npm run type-check`) | Pass |
| Unit tests (`npm test`) | Pass: 2,464 passed, 0 failed. One linked-worktree root import test skipped because the sandbox restricts Git metadata writes. |
| Focused ship regressions | Pass: 33 passed (B1–B3, R4, failed-proof retry, temporary-index add probe) |
| Build (`npm run build`) | Pass (both tracked bundles regenerated) |
| sync-templates:check | Pass |
| docs-refs-check | Pass (re-run by QA after its `docs/codebase-map.md` edit) |
| git diff --check | Pass |
| E2E tests | Skipped (canon-ai has no E2E suite) |

## Human Verification Required

None. The latest validation tables have no `human_pending` row, so there is nothing to waive and no `Acknowledged:` line is needed.

Pre-merge checklist items QA cannot confirm:
- Version correct: not confirmed. The repo is versioned (3.23.1 in `tasks/ship-refuses-dirty-worktree/status.json`); QA did not bump it.
- Changelog updated if needed: not confirmed. The proposed text is below; `CHANGELOG.md` is untouched.
- Final CI/CD checks green: not confirmed. No CI run was observed from this session.
- Final diff matches spec intent: not confirmed. QA read the artifacts, not the full diff.

PR body current: `tasks/ship-refuses-dirty-worktree/pr-body.md` is written.

Maintenance: lessons-learned.md plus this task’s fragment have 16 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").

## Proposed Changelog

- **`--ship` archives the task-file edits you make in the worktree.** A check resolved in a task's worktree, such as a pending manual check marked passed, now reaches the archive without a commit or push to the PR. Before this, `--ship` could merge the PR with the old row and then delete your edit at teardown.
- **`--ship` stops before merging when the merge would not include what it gates.** It refuses uncommitted code outside the task folder, a worktree that is behind or off the PR branch, an unusable `status.json`, and main-checkout task-folder edits that conflict with the worktree. Each refusal lists the paths and the command to run next.
- **`--ship` gates the merged copy when a PR was merged outside `--ship`.** It syncs the base first, reads the merged task folder, and warns about worktree task edits it will not archive in that state.
- **`--ship` cleans up merged PRs on a base that is ahead of origin only with canon's own commits.** The archive push publishes those commits. A diverged base refuses with a `git rebase --autostash origin/<base>` instruction.
- **Partial bundle stops print a retry command for each group** (merged, still open, and unproven), so one task's refusal no longer blocks the cleanup of the others.

Scope check: every bullet is user-facing. The spec flags each new refusal, so this QA pass found no unflagged breaking change. The bump tier is for the release step.

## Judgment Calls to Confirm

The effective spec is the first Amendment and Amendment Round 2. Both supersede the base table. The Author rows below are from those amendments. The base table's Author rows (the per-path comparison and mirror) were superseded and are not listed.

- Main-checkout task-folder dirt for a carry candidate: refuse on any staged or unstaged change. Alternative: exact-tree comparison to recognize an earlier carry.
- Patch and apply commands: plumbing `diff-tree` with diff config disabled, and `git apply --whitespace=nowarn`. Alternative: porcelain `git diff` and default `git apply`.
- Code-path detection: porcelain plus flagged-entry checks from `ls-files -v`. Alternative: a whole-worktree temporary index.
- Open-state post-merge mismatch: if the base changed the task folder during the merge, stop with nothing carried, and re-run through the merged path. Alternative: carry anyway.
- Merged-state probe failure: warn and proceed, since nothing is carried in that state. Alternative: refuse.
- Case-only renames on case-insensitive filesystems: documented limitation. Alternative: read staged renames from the real index.
- Where the gate hint points: the folder the gate read. Alternative: always the worktree.
- Scope: only live worktrees change; the other PR state is unchanged. Alternative: check `worktree: false` and orphaned tasks.
- Mixed-state bundles: refuse and ask to ship separately. Alternative: gate the merged task again after the open task's merge.
- Merged-state base-sync failure: refuse before the gate. Alternative: warn and proceed, as the helper does today.
- Which ahead commits to admit: the `--pr` push classifier (`classifySafeToPushCommit`). Alternative: any commit outside the shipped task folders.
- Merged-state diverged base: refuse and advise `git rebase --autostash origin/<base>`. Alternative: advise `canon task post-merge-sync`.

## Decisions Made

- The carry is a patch built in a temporary index (`GIT_INDEX_FILE`) from the worktree's `HEAD`. It is checked with `git apply --check` before the merge and applied after the merge and pull.
- Equal copies of ignored files in the main checkout are reused, and differing ones are warned about and kept on disk outside the archive commit (Iteration 2 and 3 decision; see Open Questions).
- The ignored runtime file `tasks/<id>/.pr-number` is excluded from the patch and the archive. It stays in place until normal teardown (Iteration 1 decision; see Open Questions).
- Verified workspace links (`node_modules`, and `.env*` links into the main checkout) are excluded from the temporary index and from the dirt filter, using a literal pathspec.
- The fold removes a worktree fragment copy only when its content and mode match the folded copy. Rollback restores bytes, modes and symlink targets in both checkouts.
- Deviations from the plan, recorded in `handoff.md`: the strict mode of `assertLocalBaseInSyncWithOrigin` was extended; the preserved-telemetry restore was passed into helper refusals; the patch is parsed with `git apply --numstat` before the merge; `findMergedPRNumber` is reused as the listing adapter; probe-failure messages are separate from the shared base-admission hint.

## Open Questions

- Differing ignored copy on merged cleanup: today it is warned about and kept on disk, outside the archive commit. Keep the warning, or refuse the run instead?
- The ignored runtime file `tasks/<id>/.pr-number`: confirm that excluding it from the carry and the archive, and leaving it until teardown, is the intended behavior, rather than archiving it.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| correctness | C1 (code review round 3; the operator sanctioned it as an edge case): a carried deletion, or a rename out of the folder, of a task file flagged `assume-unchanged` or `skip-worktree` in the main checkout leaves the old tracked path in the archive commit. Fix: remove every old-name index entry of each shipped folder after the move, then stage the recorded archive counterparts. Add red-first rows for both flags, and assert nothing remains under `tasks/<id>/` in the base tree. Include the root `.gitignore` rule test from round 2 (N11). | untracked |
| correctness | C2 (code review round 3; sanctioned as an edge case): `checkShipAdditions` in `src/orchestrator/main.ts` treats a clean tracked main-checkout file as an obstruction or as a reusable ignored copy. With different bytes, ship refuses with "revert it" advice that cannot work, because `git status` is clean. With equal bytes, the merge deletes the tracked file and the post-merge recheck drops every carried edit. Fix: limit the obstruction and reuse check to untracked paths. Add red-first rows for both byte cases. | untracked |
| risk | R1 (code review round 1; open): open-PR `--ship` still runs `verifyBaseDivergence` and refuses another task's unpushed scaffold commit unless `--allow-divergent-base` is passed. With the flag, the plain `git pull` after the merge can fail. The retry then takes the merged path, where the resolved row is not archived. This affects Human Test Plan item 7 whenever a second task has started. | untracked |
| risk | R3 (code review round 1; open): a failure after `runPostMergeHook` can leave the hook's commit local. The merged retry then refuses it as not canon-safe. The old rule refused it too, so this is not a regression. | untracked |
| risk | R5 (code review round 2; deferred): an unresolved conflict entry (`UU`) under a shipped task folder is carried with its conflict markers. Refuse stage 1–3 entries under shipped folders before the merge. | untracked |
| risk | Archive staging at sibling sites (round 3, cold review; predates this task, not reproduced): tasks without a live worktree still use plain `stageArchiveChanges`, so a force-added tracked file under an ignored name is lost there. | untracked |
| risk | Round 3, cold review, predates this task: `readShipStatus` prefers the worktree's `status.json` and writes it to the main checkout. A main-checkout edit to a live worktree task's status is therefore overwritten when there is no carry. Confirm this is intended. | untracked |
| risk | Round 3, cold review, low confidence, not reproduced: main-checkout pre-checks run before the checkout switches to the base branch in `src/orchestrator/main.ts`. A divergence would surface as the post-merge carry stop. Verify. | untracked |
| risk | Round 3, cold review, low confidence, not reproduced, predates this task: a live worktree at a non-conventional path survives teardown, because teardown targets the conventional worktree path. | untracked |
| nit | N2 (round 1): `mergedBeforeRun` places a task in the merged retry group from the `.pr-number` sidecar alone, without checking the head SHA. Unlikely. | untracked |
| nit | N4 (round 1): in `src/orchestrator/cli.ts`, the line "If canon's scaffold base push is rejected, warns and continues" follows "This flag does not change merged cleanup" and reads as if it applies to `--ship`. Not confirmed fixed. | untracked |
| nit | N5 (round 1): `.claude/skills/canon-pipeline/recovery.md` sends every task-ship refusal to the `--autostash` section. The non-strict refusal in `src/orchestrator/main.ts` still prints a plain `git rebase origin/<base>`, which fails when telemetry dirt is restored. Add `--autostash` to that message. | untracked |
| nit | N7 (round 1): `shipFlaggedCodePaths` reports a flagged symlink that is checked out as a regular file under `core.symlinks=false` as a code edit, a false refusal. | untracked |
| nit | N8 (round 1): an operator who exports `CANON_TASKS_DIR_OVERRIDE` before running `--ship` with an open PR skips the new checks. The recovery docs should say to set it per command, not export it. | untracked |
| nit | N9 (round 2, Codex P3): a deleted `status.json` for a secondary task in a shared worktree gets a wrong-phase message instead of D1's "restore it from git". Ship still refuses, so nothing is lost. | untracked |
| nit | N10 (round 2): the other strict-base probes in `src/orchestrator/main.ts` still use the short `origin/<base>` name. Only the tip diff was qualified, so a local branch named `origin/<base>` could be misread. | untracked |
| nit | N12 (round 2): the post-merge carry stop could tell the operator to copy the worktree's task edits into the main checkout's `tasks/<id>/` before re-running. | untracked |
| nit | Round 3 dropped: the fold's "left in place" wording for a differing fragment (round 1 N1). Teardown removes that copy, so the warning should say so. | untracked |
| nit | Round 3 dropped: the empty main-checkout directory that is falsely refused as an obstruction. It fails safe before the merge. | untracked |
| nit | Round 3 dropped: double warnings for a differing ignored copy on merged cleanup. | untracked |
| nit | Round 3 dropped: a `docs/pipeline-orchestrator.md` example that names phase repair (cold review, wording). | untracked |
| nit | Dismissed cold finding, wording only: merged cleanup deletes uncommitted worktree code and task edits at teardown, as the spec intends. The docs say "not archived", and the wording could say "deleted". | untracked |
| nit | Dismissed cold finding: the post-merge non-fast-forward `git pull` can leave a conflicted merge, and its guidance omits `git merge --abort`. It is reachable only with `--allow-divergent-base`. | untracked |
| nit | Dismissed cold finding: the telemetry fold raises `EISDIR` if a worktree-only ignored fragment name is a directory. This is implausible, and the stop is recoverable through the merged retry. | untracked |
| scope | `README.md`: the shipping summary and the `--ship` flag row still describe the old behavior. The spec keeps this out of scope (S1). Edit it after ship. | post-ship |
| scope | `docs/decisions.md` §"Worktree-canonical task state from implement onward": record the one-shot ship carry and the merged-state main-checkout gate. The spec's Docs Impact assigns this to QA as a follow-up, so it is not edited here. | post-ship |
| observation | Open a tracked issue for C1 and C2. The operator's note says a follow-up issue is to be filed. Record its reference here once it exists. | untracked |
| observation | Route archive staging for tasks without a live worktree through the same helper as C1. This predates the task, and the spec keeps those paths unchanged. | untracked |

## Quality Log

- Spec verdict: changes_requested
- Human reroute?: Yes
- Dropped ACs: 0
- Validation gaps: 1
- Notes: The operator rejected the round-5 spec design, which required task-file pushes, and directed the redesign; code review ended with sanctioned C1 and C2; the spec verdict is from the round-1 Revision Notes, not the committed review history.

## Root Cause

- spec-gap: The round-5 approved design required task-file edits to be pushed to the PR. The human rejected that cost, and Amendment 1 carries task-folder edits into the archive instead.
- context-conflicting: The archive loop read status from the worktree, while the gate and post-merge readers read the main checkout. The spec had to choose one source for the merged state (Amendment 1, D4).
- plan-error: The planned hand-written per-path comparison and mirror produced edge cases in code review rounds 1–3. Amendment 1 replaced it with a git-generated patch (D3).
- context-missing: The exact-equality base rule (Amendment 1, D4.1) did not account for canon's local-only scaffold commits, so a normal ahead-of-origin base refused (code review round 3, S2). Amendment 2 admits canon-safe ahead commits.
- execution: Code review rounds 1–2 found implementation misses: tracked files under ignored names dropped from the archive, a tip-diff ambiguity with a branch named `main`, and obstruction checks on tracked paths. These were fixed in iterations 2 and 3.
- execution: C1 and C2 in code review round 3 are the same class (a tracked path not carried correctly across the archive move) and reached a third round. The operator sanctioned them, and they are not fixed.
