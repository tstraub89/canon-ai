# Spec: ship-refuses-dirty-worktree — --ship archives worktree task edits and refuses unmerged code edits or a stale worktree

> Written by: Claude | Review by: spec reviewer
> Status: draft

## Problem

Issue #155. `canon run <id> --ship` runs the `human_review` close gate against one copy of the task's files and merges a different copy, then deletes the first copy without warning.

Confirmed mechanism (deterministic; traced in code at HEAD `48d1e05`, reproduced by the issue author on canon 3.18.0):

1. In `shipTasks` (`src/orchestrator/main.ts`), the gate reads from `path.join(resolveShipCwd(taskId), 'tasks')`. For a task with a live worktree, `resolveShipCwd` returns the worktree, so `checkPhaseGate(taskId, 'human_review', …)` in `src/orchestrator/validation.ts` reads `handoff.md` and `done.md` from disk, uncommitted edits included.
2. `mergeOpenPRsAndPull` merges the PR head on the forge, which contains only what was committed and pushed, and pulls the base, so the main checkout's `tasks/<id>/` holds the merged copy. `runPostMergeHook`, the follow-ups listing and `foldTelemetryFragments` read that copy, and the archive loop moves it to `tasks/_archive/<id>/` and commits it to the base (`commitArchiveChanges`).
3. `teardownWorktree` (`src/orchestrator/worktree.ts`) runs `git worktree remove --force` with no status check, so any uncommitted worktree edit is deleted.
4. Nothing on the `--ship` path inspects the task worktree's git status. `assertTaskBranchPushed` refuses only when the local branch has commits that origin lacks.

The operator-visible failure, from the issue: `--ship` refuses on an unresolved `human_pending` row, the operator runs the check and edits the row to `Pass` in the worktree, re-runs `--ship`, the gate passes on the uncommitted edit, the PR head merges with the row still `human_pending`, and the edit is deleted at teardown. The archived `handoff.md` contradicts the gate that let it through. The same happens when the operator merges the PR in the forge UI and runs `--ship` for cleanup: `--ship` detects the merge, the gate reads the worktree, and the archive keeps the merged copy.

One file already escapes this: the archive loop reads `status.json` with `readShipStatus(taskId)`, which reads the **worktree** copy, then sets `human_review` to `done` and writes it into the main checkout before archiving. Canon relies on that (the full-send tail's never-committed `human_review` done mark, the canon-stamp refresh on plain runs, the "`--ship` refuses: wrong phase" recovery).

Task files are not code. They reach the base through the archive commit regardless of the PR, so requiring them to be pushed to the PR would rerun CI and the PR bot just to record a resolved manual check. The fix extends what `status.json` already gets to the whole task folder, when that is safe. Code is different: an uncommitted edit outside the task folder never reaches the base, and when `--ship` is about to merge an open PR, that is the mismatch to refuse. So is a worktree that is behind the PR branch or not on it, because then the gate reads stale committed task files.

Related test defect: `assertNoPrMergeInvoked` in `tests/run-task-ship-helpers.ts` asserts the fake `gh` log does not match `/pr merge/`. Canon merges through the REST API (`api -X PUT repos/…/pulls/<n>/merge …`), so the assertion can never fail.

## Revision Notes

- **After spec_review round 5 (operator redesign).** Round 5 approved a design that required task-file edits to be pushed to the PR. The human rejected its cost (CI and PR-bot reruns for a checkbox). Task-folder edits are now carried into the archive.
- **After a pre-flight `/canon-spec-review` of that redesign.** Its blocking findings came from carrying in every PR state (stale overwrite, an impossible no-PR acceptance criterion, a lookup-failure contradiction), the post-merge hook reading before the carry, and fragments folding twice on a re-run. This revision: carries only when `--ship` merges an open PR or the PR is proven merged, and only when the worktree's committed task folder equals the merged one; leaves every other state as today; mirrors the whole task folder before `runPostMergeHook`; removes folded fragments from the worktree; refuses an unusable worktree `status.json` in every state; uses `readShipBranchName`; drops the staged-versus-unstaged refusal; limits the gate hint to live worktrees; exempts canon's `.env*` symlinks; and raises the size to M.
- **After spec_review round 1 of the redesign (6th round overall).** Four blocking findings. Two share a root, so this revision removes the cause instead of adding more hardening:
  - *Independent main-checkout edits* (scope expansion: a new case). The mirror would overwrite or delete them. Now a main-checkout task-folder edit that differs from the worktree's copy refuses before the gate (Decision 3, AC-17). An edit equal to the worktree's copy, which an interrupted run leaves, is not a conflict. No provenance tracking is needed.
  - *Retry after teardown* and *a failed worktree-fragment removal* (one root: the retry promise added in the previous revision). The promise is dropped: failures after the fold keep today's manual-recovery contract (Decision 6, AC-13 (c)). The worktree's fragment copies are consumed inside the fold's existing all-or-nothing step, so a removal failure rolls back like any fold failure (Decision 5, AC-13 (b)).
  - *The gate hint promising an archive the safety check can reject.* A mismatch with uncommitted task-folder edits now refuses after the merge and before any archive step, instead of warning and losing the edit (Decision 4, AC-5). The hint names that stop (Decision 7). This replaces the "warn otherwise" half of the forge-UI-merge row; that change is recorded as its own `Author` row in Judgment Calls.
- **After spec_review round 2 of the redesign (8th round overall).** Three blocking findings. Classification: the first two are *scope-expansion* within one mechanism class, and they share a root. That class is the mismatch refusal's recovery routes. The fast-forward route leaves a stale `origin/<branch>` tracking ref that `assertTaskBranchPushed` then refuses. The remove-the-worktree route triggers the orphaned-status revert, which discards a saved `status.json` edit. Both routes move the task branch or the worktree, and other ship guards treat those moves as suspect. Following the ≥3-iteration rule, the routes are deleted, not hardened:
  - The carry's safety condition is now checked per path (Decision 4). Committed-tree equality is gone. A path conflicts only when the main checkout's copy matches neither the worktree's committed copy nor its working copy. The operator resolves a conflict in place by making both copies of each listed path the same. The task branch and the worktree stay put, and the existing guards already accept that state: a worktree behind the merged head still passes merge proof (`establishPRHeadAncestryProof` checks ancestry) and `assertTaskBranchPushed` (nothing ahead). AC-5 tests each resolution end to end.
  - The third finding (*edge fine-tune*, a mode-only edit) is fixed by defining *same copy* as content plus file mode. Decisions 3 and 4 both use it (AC-3, AC-17 (iv)).

- **Spec gate (after spec_review approved with nits).** The human approved; two nits folded in: the fold rollback restores mode and symlink identity (AC-13 (b)), and the per-path comparison hashes with the repository's path filters (AC-3, Implementation Notes). The human chose the post-merge refusal for an unsafe carry (Judgment Calls, now `Human`).

## Decision

`--ship` archives what its gate read. When it cannot do that safely, it stops before archiving anything, so a resolved check is never silently lost. When `--ship` is about to merge an open PR, it refuses first if the worktree holds uncommitted code the merge would not include, or is not at the PR branch's tip.

**Live worktree.** A worktree registered in `git worktree list --porcelain` whose directory exists, that is not the main checkout, with `CANON_TASKS_DIR_OVERRIDE` unset, and that is either (a) registered at a shipped task's conventional worktree path (found **before any `status.json` is read**), or (b) the directory `resolveShipCwd(taskId)` returns for a shipped task, when that differs from (a). Each worktree is checked once, even when several bundle members resolve to it.

**Task folder and code paths.** A shipped task's folder is `tasks/<id>/` for a task in this `--ship` invocation. In a live worktree, an uncommitted path (modified, staged, deleted, renamed, or untracked and not gitignored) outside every shipped task's folder is a *code path*, including another task's folder. These are exempt and are neither: a verified `node_modules` symlink (reuse `exemptNodeModulesPath`), and a `.env*` symlink that resolves to the same file in the main checkout, as `ensureWorktree` creates. *Task-folder changes* are a live worktree's uncommitted paths of the same kinds inside a shipped task's own `tasks/<id>/`. A task whose live worktree has any is a *carry candidate*.

**Branch.** The task's branch as `--ship` already reads it (`readShipBranchName`).

**Same copy.** Two copies of a path are the *same copy* when both are absent, or when both exist with identical content and the same file mode as git records it (regular or executable file, or a symlink with the same target). A path present on only one side is not the same copy, and neither is a path that differs only in its executable bit.

**PR state**, decided by the lookups `--ship` already performs, before the gate:
- *Open:* an open PR for the branch into the base. `--ship` will merge it.
- *Merged:* no open PR, and a merged PR for the branch into the base whose head commit can be read (the pinned `.pr-number` sidecar when present, otherwise `findMergedPRNumber`, with `getMergedPRHeadSha`).
- *Other:* everything else. `--ship` behaves exactly as today in this state; nothing in this spec applies to it except Decision 1.

1. **Unusable worktree `status.json` refuses, in every state.** For a live worktree, a missing, unreadable or invalid `tasks/<id>/status.json` (committed or not) refuses `--ship` before anything else reads it, with a message naming the file and saying to restore it from git. No stack trace.
2. **Open PR: refuse code paths and a worktree off the tip.** Before the `human_review` gate, before `assertTaskBranchPushed`, before any merge request, and before any change to a local branch, a working tree or the main checkout, `--ship` refuses when, for a live worktree:
   - it has code paths. The message lists them and says they are not part of the PR: commit and push them to the PR branch, or revert them, then re-run `--ship`; or
   - it does not have the branch checked out (detached `HEAD` or another branch), or, after a fetch, `origin/<branch>` has commits its `HEAD` lacks. The message names the problem and gives the checkout or pull command.

   A worktree with several problems reports all of them in one refusal. Only the PR lookups and a fetch that refreshes `refs/remotes/origin/<branch>` run earlier.
3. **Open or merged PR: a conflicting main-checkout task-folder edit refuses.** Before the gate and before any mutation (the same point as Decision 2), for each carry candidate, `--ship` refuses when the main checkout's `tasks/<id>/` has an uncommitted, non-gitignored path (modified, staged, deleted, renamed, or untracked) that is not the same copy as the worktree's working copy of that path (a mode-only change counts). The message lists the paths and says that the gate reads the worktree's copy. It says to move each edit into the worktree's task folder or revert it in the main checkout, noting that an earlier interrupted `--ship` may have left it, and then to re-run `--ship`. A main-checkout path that is the same copy as the worktree's does not refuse. That is the state an interrupted run leaves, and the state Decision 4's conflict resolution produces. For a task that is not a carry candidate, main-checkout task-folder dirt is archived as today.
4. **Open or merged PR: carry the task folder into the archive when it is safe, and refuse when it is not.** After `mergeOpenPRsAndPull` (and the existing no-merge safety nets) and before `runPostMergeHook`, `--ship` checks each carry candidate's task folder path by path. It covers every non-gitignored path under `tasks/<id>/` that exists in the worktree's `HEAD`, in the worktree's working copy, or in the main checkout's working copy after the pull. A path is *in conflict* when the main checkout's copy is not the same copy as the worktree's committed copy at `HEAD`, nor as its working copy. That means the merge (or the base) changed the path, and the worktree's working copy does not hold that change. Every candidate in the run is checked before any is carried, so one conflict refuses with nothing carried.
   - **No conflict:** the main checkout's `tasks/<id>/` is made to match the worktree's working copy of it. Every file that is not gitignored is copied (content and mode), and every non-gitignored file in the main checkout's copy that the worktree lacks is deleted. Gitignored files on either side are left alone. Every path this overwrites or deletes in the main checkout is either unchanged from what the worktree branched from or already the same copy as the worktree's, so no merged change and no independent main-checkout edit (Decision 3) is lost. `runPostMergeHook`, the follow-ups listing, `foldTelemetryFragments` and the archive commit then read the files the gate read.
   - **Conflict** (for example, the merged PR head is ahead of the worktree and changes a task file, or the base's own commit changed the task folder): nothing is carried, and `--ship` refuses. It stops before `runPostMergeHook`, the follow-ups listing, the fold, teardown, or any archive change, and restores preserved shared-doc dirt (Decision 6). The message lists each conflicting path and says the merged task folder changed it but the worktree's copy does not include that change. It says the PR is merged and that re-running `--ship` picks up at cleanup. The one way forward: for each listed path, make the worktree's copy and the main checkout's copy the same, holding the content to archive, then re-run `--ship`. The main checkout holds the merged version, and for a path the operator also edited, the content combines both. The message does not tell the operator to move the task branch or remove the worktree. The worktree, its edits, and the main checkout's `tasks/<id>/` are left unchanged. After that resolution, the re-run passes Decision 3 (the edited main-checkout paths are the same copy as the worktree's), finds no conflict, and carries.
   - Tasks that are not carry candidates are not compared and not carried. They proceed exactly as today, with no message.
   - Uncommitted code paths in the merged state get a warning listing them as not part of the merged PR; they are deleted at teardown, as today.
5. **Carried fragments fold once.** For a task whose folder was carried, the fold removes the worktree's copy of each fragment it folds, in the same all-or-nothing step that writes the shared logs and removes the main checkout's copy. If any write or removal in that step fails, the shared logs and every removed fragment copy, in both checkouts, are restored. `--ship` then stops with the existing fold-failure message: no task archived, safe to re-run. A later re-run therefore cannot carry and fold an already-folded fragment.
6. **Failures and re-runs.** Every failure between the carry and the archive commit restores what `classifyAndPreserveSharedDocDirt` set aside, as the fold failure path already does. That includes the Decision 4 refusal and a merge-proof failure. A failure before the fold succeeds (Decision 4's refusal, merge proof, the fold itself) leaves `--ship` re-runnable. The re-run sees the carried files as main-checkout dirt that is the same copy as the worktree's, so neither Decision 3 nor Decision 4's conflict check refuses, and the carry repeats harmlessly. Failures after the fold keep today's manual-recovery contract (`docs/pipeline-orchestrator.md` §"Failure after the telemetry fold"). This spec does not make them automatically retryable.
7. **The `--ship` human_pending refusal says what to do next, for live worktrees.** When the gate refuses inside `--ship` for a task with a live worktree in the open or merged state, the output adds a line. The line says to resolve the row (or add an `Acknowledged:` waiver) in the worktree's task files and re-run `--ship`. It says no commit or push is needed, unless `--ship` then stops on a conflict with the merged task folder, in which case the operator follows that message. Otherwise the gate's output is unchanged. The shared gate text in `checkPhaseGate` is unchanged.
8. **`assertNoPrMergeInvoked` actually detects a merge request.**

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Uncommitted task-folder edits | Carry them into the archive | Refuse and require a push to the PR (round 5's approved design) | Task files reach the base through the archive commit anyway; pushing them reruns CI and the PR bot. `status.json` already works this way | `Human` |
| Uncommitted code edits with an open PR | Refuse and list them; no auto-commit | Commit them automatically | Code must go through the PR; pushing moves the PR head after review and CI, which is the operator's choice | `Human` |
| PR merged in the forge UI | Carry too, under the same safety condition | Leave the merged state as today | The forge-UI merge reproduces the issue's contradiction; the carry is safe when the task folders match | `Human` |
| Carry not safe, with uncommitted task-folder changes (both states) | Refuse after the merge and pull, before the post-merge hook, fold, teardown or archive; worktree and edits kept; the operator resolves the listed paths in place | Skip the carry, warn, and archive the merged copy (the previous revision's "warn otherwise", and the round-6 reviewer's suggested keep) | Skipping archives a copy that contradicts the gate's pass and tears down the worktree, so the edit is lost; no hint can then truthfully say no push is needed. After a refusal the PR is merged and a re-run is the documented merged-state cleanup path. The escape is always available: make both copies of each listed path the same and re-run | `Human` |
| Independent main-checkout task-folder edits | Refuse before the gate when one is not the same copy (content or mode) as the worktree's, only for carry candidates; dirt that is the same copy passes | Track which main-checkout files an earlier carry wrote and replace only those; or refuse on any main-checkout dirt, even with nothing to carry | Same-copy equality identifies an interrupted run's leftovers without a provenance record. Limiting it to carry candidates leaves today's behavior for tasks with nothing to carry | `Author` |
| Retry after a post-fold failure | Keep today's manual-recovery contract; only failures before the fold succeeds are re-runnable | Make a plain re-run finish after teardown or a partial archive | After teardown the worktree is gone and the orphaned-status revert and the shared-doc guard both interfere; the documented manual recovery already covers this window | `Author` |
| Removing the worktree's fragment copies | Inside the fold's existing all-or-nothing step (`applyTelemetryFold`), with rollback | A separate removal after the fold; or make the fold skip rows already present | Reuses the existing rollback, so a removal failure leaves nothing folded. Duplicate detection would change the fold for every task | `Author` |
| Worktree behind origin or off-branch | Refuse with an open PR and give the pull or checkout command | Run the gate against the PR head's task files; or pin the merge to the checked SHA | Keeps the gate reading the PR tip plus worktree edits; leaves the merge call unchanged (Non-Goal) | `Human` |
| Other PR states (none found, no `gh`, lookup failure) | Unchanged from today | Warn or carry there too | Today's merge-proof and lookup checks already refuse these; carrying there kept producing contradictions | `Author` |
| Carry safety condition | Per path: the main checkout's copy after the pull is the same copy as the worktree's committed copy or its working copy | Committed `tasks/<id>/` trees equal at worktree `HEAD` and in the main checkout (the previous revision); or worktree `HEAD` equals the merged PR head | Tree equality refused whenever the merged folder moved at all. Its only recoveries moved the task branch or removed the worktree, which a stale tracking ref in `assertTaskBranchPushed` and the orphaned-status revert then broke (round-8 findings). The per-path rule refuses only paths carrying a merged change the worktree lacks. It still catches a squash or base commit that changed the folder, and it works in both states | `Author` |
| Conflict recovery | Make the worktree's and the main checkout's copies of each listed path the same, in place, and re-run | Fast-forward the worktree's task branch to the merged head, or remove the worktree and edit the main checkout (the previous revision) | File edits leave the branch and worktree where every existing guard accepts them: behind-but-ancestor passes merge proof and the push check. The other routes collided with guards this spec does not change (Non-Goals) | `Author` |
| Copy identity | Content plus file mode, with absence as its own value | Content bytes only | The mirror writes mode, so a mode-only main-checkout edit would otherwise be silently replaced. The shared-doc guard already treats mode changes as distinct | `Author` |
| Carry shape | Mirror the whole folder (copy and delete, gitignored files untouched) | Copy only currently dirty paths | With Decision 4's per-path check and Decision 3's conflict check, the mirror changes only files equal to the worktree's committed copy or already the same as its working copy. It needs no per-entry rename or delete handling | `Author` |
| Carry timing | After the merge and pull, before `runPostMergeHook` | After the merge proof | The post-merge hook, follow-ups listing and fold all read the task folder | `Author` |
| Staged-versus-unstaged task files | Carry the working copy | Refuse when the index differs | The gate read the working copy; the staged version never reaches the PR or the base in any design | `Author` |
| Unusable worktree `status.json` | Refuse in every state | Warn and proceed | Today's code crashes on it (unguarded `JSON.parse`) or silently falls back to the scaffold copy | `Author` |
| Another task's folder | Code path | Task path | Only tasks in this invocation are archived | `Author` |
| Canon-created symlinks | Exempt a verified `node_modules` symlink and `.env*` symlinks into the main checkout | Treat them as code paths | Canon creates them; without the exemption a repo that doesn't gitignore them could never ship | `Author` |
| Where the next-step hint goes | Only `--ship` gate refusals for live worktrees in the open or merged state | Every `--ship` gate refusal, or the shared `checkPhaseGate` message | Elsewhere there is no carry, so "no commit needed" would be wrong | `Author` |
| Probe failure | A failing probe refuses in the open and merged states. That covers worktree list, `git status` in either checkout, unparseable status output, and the main-checkout content comparison. With an open PR it also covers the fetch, branch read and behind count. For a carry candidate it covers the per-path conflict check | Warn and skip the carry in the merged state (the previous revision) | `docs/patterns.md` §"Write-safety guards must fail closed when the underlying probe errors". Skipping now means losing an edit the gate accepted, the outcome Decision 4 refuses | `Author` |
| Hint wording | One conditional line: no commit or push needed unless `--ship` then stops on a task-folder conflict | Predict the carry's safety at gate time and print different hints | The merged tree is not known until after the pull, and the stop is non-destructive, so the conditional line stays true without a prediction | `Author` |

## Non-Goals

- No auto-commit, auto-push, or `git stash` by `--ship`. Carried task files reach the base only through the existing archive commit.
- No change in the *Other* PR state, apart from Decision 1 (AC-9).
- No change to the full-send tail, `canon watch`, or the canon-stamp refresh (AC-11).
- No change to the shared `checkPhaseGate` message text (AC-8).
- No check or carry for `worktree: false` tasks, orphaned worktrees, or `CANON_TASKS_DIR_OVERRIDE` runs (AC-12).
- No automatic retry after the fold: failures after it keep the manual-recovery contract (AC-13 (c)).
- No provenance record of what an earlier carry wrote; same-copy equality decides (AC-17).
- No branch movement, worktree removal or other git surgery in the conflict recovery. The refusal names file edits only, and AC-5's re-runs ship with the task branch unmoved and the worktree still registered.
- No change to the merge request itself (no SHA pin), the merge method, the forge-proof gate, `assertOriginTaskBranchAbsent`, `assertTaskBranchPushed`, or which worktree `teardownWorktree` removes (AC-15 pins the merge request).

## Acceptance Criteria

All `--ship` fixtures use a real worktree registered with `git worktree add` and a bare origin, unless an AC says otherwise. "Open PR" and "merged PR" are what the fake forge reports. "No merge request" means the fake `gh` log has no line matching `pulls/<n>/merge`. "Main checkout unchanged" means its current branch and `git status --porcelain` output are identical before and after the run. "No task-branch push" means origin's task-branch ref is not moved by the run before the merge.

- [ ] AC-1 (red-first regression): task at `human_review`, open PR, committed and pushed `handoff.md` with a `human_pending` row, and an uncommitted worktree edit changing it to `Pass`. `--ship` exits 0, merges with no task-branch push, and the archived `tasks/_archive/<id>/handoff.md` on the base contains `Pass`. Fails on pre-fix code because the archived row is `human_pending`.
- [ ] AC-2 (red-first): merged in the forge UI. Same worktree as AC-1, but the fake forge reports the PR merged with head equal to the worktree `HEAD`, and origin's task branch is deleted. `--ship` exits 0 and the archive contains `Pass`. Fails on pre-fix code for the same reason.
- [ ] AC-3: mirror details, open PR, one table-driven test. Each row ships successfully with the stated archive result: an untracked non-gitignored file under `tasks/<id>/` is archived; a committed file deleted in the worktree is absent from the archive; a renamed file is archived under its new name only; a file with a staged edit and a different unstaged edit is archived with the working-copy content; a valid `status.json` edit is archived with `human_review` `done`; a gitignored runtime file (`tasks/<id>/.pr-number`) is not archived and is not deleted from either side; a path with a space, and a path ending in a space, are carried under the right names; a mode-only change (executable bit set) to a tracked file is archived with the new mode. An unchanged CRLF file committed under a `text eol=crlf` attribute, alongside an uncommitted `handoff.md` edit, does not conflict, and the run ships.
- [ ] AC-4: carried files are what the post-merge steps read. With an open PR: a configured post-merge hook that records the main checkout's `tasks/<id>/handoff.md` sees the carried copy; an uncommitted `done.md` with a different `## Follow-ups` table makes the follow-ups listing print the worktree's rows; an uncommitted quality-log fragment (as written by `canon task phase <id> qa done`) is folded into the shared quality log exactly once and is not in the archive. (Removal of the worktree's copy is pinned by AC-13 (b).)
- [ ] AC-5: conflicts with the merged task folder, and their in-place resolution. Fixture for (a), (b) and (d): a merged PR whose head B is one commit ahead of the worktree `HEAD` A. B was pushed from another clone, then origin's task branch was deleted, so this clone's `origin/<branch>` tracking ref still points at A. The main checkout's base already holds the merge. The worktree has an uncommitted `handoff.md` edit and an uncommitted valid `status.json` edit that changes `title`.
  - (a) B changes `tasks/<id>/done.md`. `--ship` exits non-zero. The message lists `done.md`, says the merged task folder changed it and the worktree's copy lacks that change, says re-running picks up at cleanup, and says to make the worktree's and the main checkout's copies of each listed path the same. It does not mention fast-forwarding, resetting or checking out the task branch, or removing the worktree. The post-merge hook did not run; nothing was folded or archived; the worktree and its edits are byte-identical; the main checkout's `tasks/<id>/` equals the merged copy with no uncommitted changes; preserved shared-doc dirt is restored. Then copy the main checkout's `done.md` into the worktree and re-run. `--ship` exits 0 with no "not on origin" refusal. The local task branch still pointed at A when the re-run started. The archive holds B's `done.md`, the edited `handoff.md`, and the edited `title` with `human_review` `done`.
  - (b) B changes a different line of `handoff.md` than the worktree's edit, and not `done.md`. `--ship` refuses as in (a), listing only `handoff.md`. Then write the same combined content (B's change plus the edit) to `handoff.md` in both checkouts and re-run. `--ship` exits 0, and the archive holds the combined `handoff.md`.
  - (c) Open PR whose squash merge changes `tasks/<id>/` beyond the task branch (the base had its own commit changing `tasks/<id>/notes.md`), with an uncommitted worktree `handoff.md` edit. `--ship` merges, then refuses as in (a), listing `notes.md`. After the main checkout's `notes.md` is copied into the worktree, a re-run exits 0 and archives the base's `notes.md` and the edited `handoff.md`.
  - (d) As (a), but with no uncommitted task-folder change: `--ship` exits 0 as today, with no conflict message.
  - Each of (a) to (c) fails if the conflict check is removed (the mirror then archives the worktree's older copy of the listed path) or replaced by a skip-and-warn.
- [ ] AC-6 (red-first): code paths with an open PR. Refuses, listing each path, for each alone: a modified file outside `tasks/`; an untracked file outside `tasks/`; a modified file under another task's `tasks/<other>/`. For each: non-zero exit; the message says the changes are not part of the PR and to commit and push or revert them; no merge request; no task-branch push; the worktree and its edits survive; main checkout unchanged. A worktree with a code path and a task-folder edit lists only the code path. A verified `node_modules` symlink and a `.env` symlink into the main checkout, each alone, do not refuse. Fails on pre-fix code because `--ship` merges and deletes the edit.
- [ ] AC-7 (red-first): worktree off the tip, open PR, clean worktree. Refuses with the stated message for each: (a) worktree `HEAD` behind `origin/<branch>` (origin advanced from another clone): the pull command; (b) detached `HEAD` on an older commit whose `handoff.md` passes the gate, while the branch and origin hold a newer `human_pending` row: the detached state and the branch; (c) another local branch checked out: both names; (d) as (c) plus a code path: one refusal reporting both. Each: no merge request, task and branch survive, main checkout unchanged; each fails on pre-fix code because `--ship` merges. On the branch and equal to origin, the same fixture ships.
- [ ] AC-8: the `--ship` gate hint. Committed `human_pending` row, clean worktree at the tip, open PR: the output has the existing gate text plus a line. The line says to resolve or waive the row in the worktree and re-run, and that no commit or push is needed unless `--ship` stops on a conflict with the merged task folder. The output does not mention `--push`. Following it (edit the worktree's `handoff.md`, re-run `--ship`) ships and archives the resolved row with no task-branch push. The same gate refusal for a `worktree: false` task, and `canon task phase <id> human_review done` on the open-PR task, print the gate text without that line.
- [ ] AC-9: the *Other* state is unchanged. With an uncommitted task-folder edit and a code path, for (i) `gh` unavailable and (ii) no PR found: the output is identical to pre-fix output on the same fixture (today's merge-proof refusal). A failed open-PR lookup refuses as it does today.
- [ ] AC-10: unusable worktree `status.json`, in the open, merged and other states. Refuses, naming the file, with no stack trace and no merge request, for each: deleted in the worktree (the main checkout's copy is the pre-implement scaffold); modified to invalid JSON; invalid JSON committed. Each fails on pre-fix code (the phase-guard message for the deleted case, an uncaught `SyntaxError` otherwise).
- [ ] AC-11: canon's own worktree writes do not block `--ship`. (a) After a successful full-send tail in a real-worktree fixture, `--ship` with an open PR proceeds and archives the uncommitted `status.json`. (b) After a plain `canon run <id>` at `human_review` that refreshes the stamp in the worktree's `status.json`, `--ship` with an open PR proceeds. `tests/watch.test.ts`, `tests/run-task-canon-snapshot.test.ts` and `main full-send tail fails closed when draft PR creation fails` in `tests/run-task-safety-base-drift.test.ts` pass unchanged.
- [ ] AC-12: nothing applies outside live worktrees. Existing `--ship` tests for `worktree: false`, orphaned-worktree, and `CANON_TASKS_DIR_OVERRIDE` fixtures pass unchanged, including those in `tests/run-task-ship-docs-fold.test.ts` and `tests/run-task-ship-proof.test.ts`.
- [ ] AC-13: bundles, failures and re-runs.
  - (a) Two tasks sharing one worktree with an open PR and an uncommitted `handoff.md` edit each: ships and archives both edits; adding one code path makes it refuse once, listing that path.
  - (b) Fragment removal is all-or-nothing. A unit test of the fold forces removal of the worktree's copy of a carried fragment to fail after the shared logs were written (e.g. by mocking the unlink, as the existing `applyTelemetryFold` rollback test does). The fold throws, the shared logs equal their pre-fold content, and both copies of every fragment exist with their original content, file mode and symlink identity (the fixture includes an executable fragment). In an end-to-end run that fails at the fold, the merge-proof step or Decision 4's refusal, the re-run exits 0 after the cause is cleared. It archives the carried edits, and each carried fragment's rows appear exactly once in the shared logs.
  - (c) Post-fold failures keep today's contract. A run forced to fail at the first task's archive rename exits non-zero with the existing post-fold failure hint. The folded shared logs remain. No carried fragment remains in the worktree or the main checkout. The existing forced-rename regression in `tests/run-task-ship-docs-fold.test.ts` passes unchanged. No plain re-run outcome is asserted.
  - (d) A merge failure leaves the main checkout's `tasks/<id>/` unchanged and the worktree edits intact.
  - (e) A failure forced between the carry and the archive commit restores preserved shared-doc dirt (the merge-proof failure and Decision 4's refusal each covered).
- [ ] AC-14: probe failures refuse with a message naming the failed probe. With an open PR, each also sends no merge request: a failing (a) `git worktree list`, (b) `git status` in the worktree or (for a carry candidate) in the main checkout, (c) fetch of `origin <branch>`, (d) behind count, (e) worktree branch read. Each is simulated with a fake `git` earlier on `PATH` that fails only that subcommand. Unparseable status output is handled the same way. In the merged state, (a), (b) and a failing per-path conflict check for a carry candidate each refuse before the post-merge hook, the fold, teardown or any archive change. The worktree's edits stay intact.
- [ ] AC-15: `assertNoPrMergeInvoked` fails when the fake `gh` log contains a REST merge request (`pulls/<n>/merge`), verified by a direct test of the helper; every existing caller still passes. AC-1's merge request line in `FAKE_GH_LOG` equals the pre-fix line for the same fixture (no SHA pin or other argument added).
- [ ] AC-16: docs and help.
  - **`docs/pipeline-orchestrator.md`.** §"Shipping & Post-Merge Reconciliation" gains a "Task worktree state at `--ship`" paragraph beside "Shared-doc dirt at `--ship`": the carry and its safety condition, the open-PR refusals, the main-checkout conflict refusal, the merged-folder conflict refusal and its in-place resolution, the merged-state code-path warning, and that the *Other* state is unchanged. The ordered `--ship` steps list the refusals and the carry. The post-fold recovery note says the fold also removes the worktree's copies of carried fragments in its all-or-nothing step, and that failures before the fold succeeds can be re-run while failures after it still need the manual recovery.
  - **Flag table and help.** The `--ship` row and the `--ship` help text in `src/orchestrator/cli.ts` mention both.
  - **canon-pipeline skill.** In `SKILL.md`, the ship section says resolved manual checks and other task-folder edits in the worktree need no commit or push before `--ship`, unless `--ship` stops on a conflict with the merged task folder (then follow its message), and that uncommitted code outside the task folder must be committed and pushed to the PR first; the checklist line "Working tree clean inside the worktree" covers code outside the task folder. Both copies of the "wrong phase" recovery (`SKILL.md` and `recovery.md`) say its edits are archived without a push.
  - **Mirrors.** `templates/` mirrors are regenerated, and `npm run sync-templates:check` passes.
- [ ] AC-17: independent main-checkout task-folder edits, for both an open and a merged PR, with an uncommitted worktree `handoff.md` edit. Each of these refuses before the gate: (i) a committed main-checkout `tasks/<id>/done.md` modified so it is not the same copy as the worktree's; (ii) an untracked, non-gitignored main-checkout file under `tasks/<id>/` that the worktree lacks; (iii) a main-checkout `handoff.md` edited to differ from the worktree's edit; (iv) a committed main-checkout `tasks/<id>/done.md` whose only change is the executable bit, with content equal to the worktree's. For each: non-zero exit; the message lists the path, says the gate reads the worktree's copy, and says to move the edit into the worktree or revert it; no merge request; both checkouts' edits, modes included, are unchanged after the run. Each fails on pre-fix code because `--ship` archives without refusing. These do not refuse and ship with the worktree's content archived: (v) a main-checkout `handoff.md` whose uncommitted content and mode are the same copy as the worktree's; (vi) a runtime file (`.canon-run.log`) in the main checkout's `tasks/<id>/` that the fixture's canon-managed `.gitignore` block ignores. (vii) With a clean worktree task folder, the main-checkout edit from (i) does not refuse and is archived as today.

## Design

### Affected Files

| File | Change |
|---|---|
| `src/orchestrator/main.ts` | `shipTasks`: registry-based live-worktree discovery and the unusable-`status.json` refusal before any status read; PR state (open, merged, other) ahead of the gate; open-PR refusals for code paths and an off-tip worktree, and the main-checkout conflict refusal, before the gate and any mutation; after the merge and pull and before `runPostMergeHook`, the per-path conflict check with the task-folder mirror or the conflict refusal; passing the worktree fragment copies to the fold; restoring preserved shared-doc dirt on every carry-to-commit failure, including merge proof; the conditional `--ship` next-step line on the gate refusal for live worktrees |
| `src/orchestrator/telemetry-fold.ts` | Let the fold consume additional fragment copies (the worktree's copy of each carried task's fragment) inside `applyTelemetryFold`'s existing all-or-nothing step, so its rollback restores them too (Decision 5) |
| `src/orchestrator/cli.ts` | `--ship` help text mentions the carry and the refusals |
| `dist/orchestrator/run-task.js`, `dist/cli/index.js` | Rebuilt by `npm run build` |
| `tests/run-task-ship-helpers.ts` | Fix `assertNoPrMergeInvoked` to match REST merge requests; add a real-worktree `human_review` ship fixture helper with a bare origin and a merged-PR option |
| `tests/run-task-ship-worktree-state.test.ts` | New: AC-1 to AC-10, AC-11 (b), AC-13 to AC-15, AC-17, including AC-13 (b)'s fold unit test |
| `tests/run-task-safety-worktrees-pr.test.ts` | AC-11 (a): full-send output followed by `--ship` |
| `tests/run-task-safety-helpers.ts` | Only if the full-send fixture needs a real worktree for AC-11 (a) |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | AC-16 (mirror regenerated by `npm run sync-templates`) |
| `.claude/skills/canon-pipeline/SKILL.md`, `templates/.claude/skills/canon-pipeline/SKILL.md` | AC-16 ship section, checklist line and wrong-phase recovery (mirror regenerated) |
| `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | AC-16 wrong-phase recovery (mirror regenerated) |

### Implementation Notes (non-binding; owned by plan/implement)

- **Discovery.** Parse `git worktree list --porcelain` once and match entries whose `worktree` path equals the conventional path for a shipped id (the same root `resolveTaskCwd` uses). The entry's `branch refs/heads/…` line (or `detached`) gives the checked-out branch. Skip entries marked `prunable` or whose directory is missing. After statuses are read, add any `resolveShipCwd` result that is neither `REPO_ROOT` nor already checked. Deduplicate by real path.
- **Status read.** `gitSafeAtRaw(cwd, 'status', '--porcelain=v1', '-uall')`, parsed without trimming path text (`parsePorcelainEntries` trims, which breaks names ending in a space), catching malformed lines. Rename entries carry two paths; classify both. For the mirror, enumerate files with `git ls-files -co --exclude-standard -z -- tasks/<id>/` in each checkout.
- **Per-path conflict check.** Represent each copy as a (mode, blob id) pair, or as absent. For the worktree's committed copy, use `git ls-tree -r -z HEAD -- tasks/<id>/`. For a working copy, use `lstat` for the mode (100644, 100755 or 120000) and `git hash-object --path=<path>` on the content (or the link target) for the id, so the repository's clean filters and line-ending rules apply (a CRLF working file under `text eol=crlf` must match its LF blob). AC-3 adds a row: an unchanged CRLF file under `text eol=crlf` alongside a `handoff.md` edit does not conflict and ships. The path set is the union of that `HEAD` listing and `git ls-files -co --exclude-standard -z -- tasks/<id>/` in each checkout. A path is in conflict when main ≠ committed and main ≠ worktree working.
- **Placement.** The read-only open-PR lookup (`lookupPRByBranch`) and merge-method pre-flight currently run after the gate. Move them above the gate. For the merged state, prefer the `.pr-number` sidecar (`readSidecarPRNumber`, as `resolveProofPRNumberForPrefetch` does), then `findMergedPRNumber`, then `getMergedPRHeadSha`. Every open-PR refusal precedes `assertTaskBranchPushed`, `classifyAndPreserveSharedDocDirt`, the orphaned-status revert, the base checkout and `mergeOpenPRsAndPull`.
- **Behind check.** A single-branch fetch with an explicit destination (`+refs/heads/<branch>:refs/remotes/origin/<branch>`; the base-divergence code in `src/orchestrator/git.ts` uses the wildcard form for narrowed clones), then count `HEAD..origin/<branch>`.
- **Fragments.** The fragment names are those `planTelemetryFold` handles (`metrics.md`, `quality-log.md`, `lessons.md`). One shape: for carried tasks, append the worktree copies (path and content) to the plan's `fragments`, so `applyTelemetryFold` unlinks them after the doc renames and restores them on rollback. The rollback must restore each removed copy's content, file mode and symlink identity; today's rollback rewrites bytes only (`writeFileSync`), so it needs the mode and link target recorded before removal. The existing rollback test in `tests/run-task-ship-docs-fold.test.ts` shows the unlink mock.
- **Main-checkout conflicts.** `git status --porcelain=v1 -uall -z -- tasks/<id>/` in the main checkout, then the same (mode, blob id) comparison of each listed path with the worktree's working copy (absent on one side means different). The `-z` form keeps names with trailing spaces intact.
- **Refusal after the merge.** Decision 4's refusal sits after the merge and pull, so it goes through the same restore of preserved shared-doc dirt as a merge failure. The merge-proof `die` gets the same restore.
- **Fake `gh` merges.** Merge requests appear in `FAKE_GH_LOG` as `api -X PUT repos/{owner}/{repo}/pulls/<n>/merge …`. `tests/run-task-ship-docs-fold.test.ts` already uses the meaningful pattern.

### Interaction Dependencies

- The archive loop in `shipTasks` (`readShipStatus`, `writeStatusToFile`, the rename into `tasks/_archive/`, `stageArchiveChanges`, `commitArchiveChanges`): unchanged; carried files are inside `tasks/<id>/` and ride the existing archive commit.
- `runPostMergeHook` and the follow-ups listing: unchanged; they now read carried files. `foldTelemetryFragments` / `applyTelemetryFold`: also consume the worktree's copies of carried fragments, under the existing rollback.
- The post-fold failure hint (`formatPostFoldFailureHint`) and §"Failure after the telemetry fold": the contract is unchanged; the doc gains the worktree-copy sentence (AC-16).
- `--push` / `--pr` (`commitHumanReviewFiles`): still the way to publish task-file edits to the PR for review; no longer required before `--ship`.
- The full-send tail, `canon watch`, and the canon-stamp refresh: unchanged.
- `.claude/hooks/canon-guard.mjs` blocks `gh pr merge` on task branches; a forge-UI merge is covered by the merged state.

### Data Model Changes

None.

## Validation Required

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test` — full suite
- [x] `npm run build` — committed `dist/` must match
- [x] `npm run sync-templates:check`
- [x] `npm run docs-refs-check`

No end-to-end surface: canon-ai has no E2E suite.

## Docs Impact

- `docs/pipeline-orchestrator.md` (protected; edited under AC-16) and its mapped mirror `templates/docs/pipeline-orchestrator.md`.
- `docs/product-context.md` Flow 2 step 5 describes `--ship`; QA checks whether it needs the carry mentioned.
- `docs/patterns.md` §"Operator git surgery before first QA can still discard uncommitted pipeline state" discusses uncommitted state around `--ship`; QA checks it stays accurate.

## Known Risks

- **The archived task folder can differ from the merged PR's.** That is intended: the archive records what the gate read. Task-file edits made after `--pr` reach the base through the archive commit, not through PR review.
- **When a path conflicts** (AC-5), `--ship` stops after the PR merged, leaving the task unarchived until the operator resolves the listed paths and re-runs. The re-run is the merged-state cleanup path. The message deliberately names only file edits. Two other routes would hit guards this spec leaves unchanged. Moving the task branch to the merged head after the remote branch was deleted leaves a stale `origin/<branch>` tracking ref, and `assertTaskBranchPushed` then counts the branch as ahead. Removing the worktree makes the task orphaned, and the orphaned-status revert then restores `status.json` from `HEAD`.
- **The conflict check compares copies; it does not understand edits.** An operator who resolves a conflict by copying the worktree's copy over the main checkout's discards the merged change for that path, and `--ship` accepts it because the copies are now the same. The message says the main checkout holds the merged version.
- **Stale gate reads with no task-folder edits are unchanged.** In the merged state, when the worktree is behind the merged head and has no uncommitted task-folder change, the gate reads the older committed files while the archive holds the merged ones. That is today's behavior (AC-5 (d)). With any task-folder edit, Decision 4 lists every path the merge changed, so the gate and the archive agree after resolution.
- **A failure after the carry and before the fold succeeds** leaves carried files uncommitted in the main checkout's `tasks/<id>/`. A re-run treats them as the same copy as the worktree's and carries again (AC-13 (b)). If the operator edits the worktree between attempts, those leftovers now differ, and Decision 3 refuses. Its message says an interrupted `--ship` may have left them, so reverting them in the main checkout is the fix.
- **A failure after the fold** keeps today's manual recovery (AC-13 (c)). The worktree copies of carried fragments are already consumed, so a documented retry of a still-unarchived bundle member cannot fold them twice.
- **Same-copy equality, not provenance, decides Decision 3.** An operator edit that happens to be the same copy as the worktree's passes. That is harmless, because the archive then holds the same content and mode. A repository with `core.fileMode=false` reports no mode changes, so there the mode part of the comparison follows what git reports.
- **The *Other* state keeps today's behavior**, including deleting uncommitted worktree edits if a later run reaches teardown.
- **Moving the PR lookups above the gate** changes which message a task with both a gate failure and a forge problem sees first. Both stop before any merge.
- **Ordering within `shipTasks`.** A refusal placed after a mutation would leave partial local state. AC-6 and AC-7 assert the main checkout is unchanged.

## Human Test Plan

1. Take a task at human review with its pull request open and a manual check marked pending. Run the check, mark it as passed in the worktree's task folder, and don't commit. Run ship.
2. Expected: ship merges without asking you to push, and the archived task shows the check as passed.
3. Do the same on another task, but merge its pull request on GitHub before running ship. Expected: ship cleans up, and the archived task shows the check as passed.
4. With a task's pull request open, change a source file in its worktree and leave it uncommitted. Run ship. Expected: ship stops before merging, lists the file, and tells you to commit and push it or revert it.
5. With a task's pull request open, push a commit to the task branch from somewhere other than the worktree, then run ship. Expected: it stops and tells you to pull in the worktree. After you pull, ship works.
6. Run a full-send task through to its draft pull request, approve it, and run ship. Expected: ship merges without an extra push.
7. With a task's pull request open and an uncommitted change in the worktree's task folder, edit a different file in the same task folder of your main checkout and run ship. Expected: it stops before merging, names the main-checkout file, and tells you to move the change into the worktree or revert it. Your edits in both places are untouched.
8. Push a newer task file to a task's branch from somewhere else, merge the pull request on GitHub, then mark a check as passed in the old worktree and run ship. Expected: it stops before archiving and names the task file the merge changed. Copy that file from your main checkout into the worktree and run ship again. Expected: ship archives both the newer file and your passed check, with no pull, push or branch change.

---

## Spec Quality Checklist

- [x] Every AC states exactly how to verify it (not just "it works")
- [x] Affected Files uses exactly one `### Affected Files` heading under `## Design`, with one file per row; each row has a specific change description.
- [x] Plan steps (fast tier) reference actual function/file names from the codebase — N/A, full tier
- [x] If this spec replaces existing behavior: frame it as one replacement — teardown's silent deletion of task-folder edits is replaced by the carry when safe; `assertNoPrMergeInvoked`'s pattern is replaced
- [x] Non-Goals rules out the most tempting scope expansions; backed by AC-8, AC-9, AC-11, AC-12, AC-13 (c), AC-15, AC-17
- [x] Symbols named in ACs actually exist in the codebase (grep-verified: `shipTasks`, `resolveShipCwd`, `readShipStatus`, `readShipBranchName`, `checkPhaseGate`, `teardownWorktree`, `ensureWorktree`, `assertTaskBranchPushed`, `assertOriginTaskBranchAbsent`, `commitHumanReviewFiles`, `commitArchiveChanges`, `stageArchiveChanges`, `runPostMergeHook`, `foldTelemetryFragments`, `planTelemetryFold`, `applyTelemetryFold`, `formatPostFoldFailureHint`, `assertNoPrMergeInvoked`, `gitSafeAtRaw`, `parsePorcelainEntries`, `exemptNodeModulesPath`, `lookupPRByBranch`, `findMergedPRNumber`, `getMergedPRHeadSha`, `readSidecarPRNumber`, `resolveProofPRNumberForPrefetch`, `classifyAndPreserveSharedDocDirt`, `mergeOpenPRsAndPull`, `establishPRHeadAncestryProof`)
- [x] Known Risks covers failure modes for the trickiest ACs
- [x] Human Test Plan uses product language only
- [x] Validation Required has at least one entry marked `- [x]`
- [x] (Bug/flake fixes) *Problem* states the confirmed mechanism (deterministic, traced); AC-1, AC-2, AC-6, AC-7, AC-10 and AC-17 (i)–(iv) are red-first
- [x] (Refactors) N/A
- [x] *Judgment Calls* lists every judgment call with its strongest alternative and Decided by


## Amendment

**Supersedes.** This amendment replaces the base spec's Revision Notes, Decision, Judgment Calls, Non-Goals, Acceptance Criteria, Design (Affected Files, Implementation Notes, Interaction Dependencies), Validation Required, Docs Impact, Known Risks and Human Test Plan in full. The base Problem section stands. Where any base section disagrees with this one, this one wins.

**Why.** Code review rounds 1–3 kept finding git and filesystem edge cases in the hand-written carry. The human chose a git-native carry instead. Two reviews of that design (a pre-flight `/canon-spec-review` and the reroute's amendment review) then found that every attempt to *carry* worktree edits after a PR merged outside `--ship` hit a new timing or state problem:
- a stale local base;
- the gate's skip rule and the archived `status.json` coming from the worktree;
- recovery paths that dead-ended.

The human then chose the narrower shape below. Worktree task edits are carried only when `--ship` itself merges an open PR. After an outside merge, the gate, its skip rule and the archive all read the main checkout's merged copy.

### Decision

`--ship` archives what its gate read.
- **Open PR:** `--ship` first refuses if the worktree holds uncommitted code the merge would not include, or is not at the PR branch's tip. It then merges and carries the worktree's uncommitted task-folder edits into the archive with a git-generated patch.
- **PR already merged:** nothing is carried. The gate and the archive both use the main checkout's merged copy, and uncommitted worktree task edits are listed in a warning as not archived.

**Terms.**
- *Live worktree*, *task folder*, *code path*, *branch* (`readShipBranchName`) and the *open / merged / other* PR states keep the base definitions.
- A verified `node_modules` symlink (`exemptNodeModulesPath`) and a `.env*` symlink into the main checkout (as `ensureWorktree` creates) are exempt from every list.
- *W* is the tree id of `tasks/<id>/` at the worktree's `HEAD`.
- *M* is the tree id of `tasks/<id>/` at the main checkout's `HEAD` after `mergeOpenPRsAndPull`.
- The *carry patch* is the task folder's uncommitted changes, built with git (D3).
- A *carry candidate* is an open-PR task with a live worktree and a non-empty carry patch.

**D1. Usable worktree `status.json` (all states).** For each live worktree, before anything else reads it, `--ship` refuses when `tasks/<id>/status.json` is any of:
- missing;
- unparseable;
- rejected by `validateStatus`;
- missing a `phases` object, or has a `phases` that is `null` or not an object;
- has any `phases` entry that is not an object with a known phase-status string.

The message names the file and shows no stack trace. It says "restore it from git" for an uncommitted change, and "fix the file and commit it" for a committed invalid file.

**D2. Open PR: refuse code paths and a worktree off the tip.** For a live worktree, `--ship` refuses before the gate, before `assertTaskBranchPushed`, before any merge request, and before any change to a local branch, a working tree or the main checkout, when either of these holds:
- **It has code paths.** The refusal lists them and says to commit and push them to the PR branch, or revert them.
  - Code paths come from porcelain status (staged and unstaged), plus every real-index entry flagged `assume-unchanged` whose file is absent from disk or differs from its index entry in content, file type or mode.
  - `skip-worktree` entries count only when the file is present and differs the same way; an absent `skip-worktree` file is a sparse-checkout omission. An entry with both flags (`ls-files -v` reports `s`) follows the `skip-worktree` rule.
  - An untracked embedded repository is a code path, named with "remove or ignore it".
- **It is not at the PR branch's tip:** it does not have the branch checked out, or, after a fetch, `origin/<branch>` has commits its `HEAD` lacks. The refusal gives the checkout or pull command.

Only the PR lookups, a fetch, and D3's read-only patch build run earlier. One refusal reports every problem.

**D3. The carry patch (open PR, built before the gate).**
1. Build a temporary index (`GIT_INDEX_FILE`) from the worktree's `HEAD`.
2. Stage `tasks/<id>/` into it from the working tree with `git add -A`. Skip `skip-worktree` paths that are absent from disk.
3. Write a tree and diff it against `HEAD` with plumbing that ignores user diff configuration: `git diff-tree -p --binary --full-index --no-renames`, with `--no-ext-diff`, `--no-textconv` and `--no-color` where they apply.

The worktree's real index, refs and files are not changed. An embedded repository (gitlink) inside `tasks/<id>/` refuses `--ship`, naming it.

**D4. Merged state: gate and archive the merged copy.** For a task in the merged state with a live worktree:
1. `--ship` runs its existing base checkout and sync with origin (`assertLocalBaseInSyncWithOrigin`, which fast-forwards a behind base) **before the gate**, and requires a positive result: the fetch and the behind count must both succeed, and the local base must then equal `origin/<base>`. Otherwise `--ship` refuses before the gate, teardown or any archive change, naming the failed step. The gate therefore sees the merged copy that will be archived.

   **Mixed bundles.** An invocation whose tasks are not all in the same PR state (some merged, some open) refuses before any merge request or mutation and says to ship them separately.
2. The gate's phase and skip rule, the gate's artifacts (`handoff.md`, `done.md`), and the `status.json` the archive loop writes then all come from the main checkout's `tasks/<id>/`, not the worktree's. That is what `readShipStatus` and the gate's tasks root resolve to for this path.
3. Nothing is carried.
4. `--ship` warns, listing as not archived each path in the worktree's carry patch (D3's build) whose worktree copy differs from the main checkout's copy (content or mode, or present on one side only). Paths that already match the main checkout, as after an interrupted carry (D8), are not listed. Uncommitted code paths in the worktree are warned about too, as not part of the merged PR.

This path never refuses on its own account. The gate still refuses on a pending check in the merged copy, with D10's hint. A failing sync or base checkout stops as it does today.

**D5. Main-checkout task-folder changes for carry candidates (open PR).** Before the gate, `--ship` refuses on any uncommitted, non-gitignored change, staged or unstaged, under a candidate's `tasks/<id>/` in the main checkout. The refusal lists the paths and says to move each edit into the worktree's task folder or revert it in the main checkout. All candidates are checked before refusing, so one refusal lists every conflict.

**D6. Applying the carry (open PR).** After `mergeOpenPRsAndPull` and its existing safety nets, and before `runPostMergeHook`, `--ship` checks each candidate's M against W.
- **Any M ≠ W** (the base changed the task folder during the merge, which is rare): nothing is carried. `--ship` stops before the hook, the follow-ups listing, the fold, teardown or any archive change, and restores preserved shared-doc dirt. The message says:
  - the PR is merged;
  - the base changed this task's folder during the merge;
  - the worktree's uncommitted task-folder edits are therefore not carried;
  - a re-run of `--ship` takes the merged path (D4), where those edits are not archived.
- **Otherwise:** `--ship` applies every carry patch in one `git apply --whitespace=nowarn` invocation, after a matching `--check`. If the apply fails after the check passed (for example a write error), `--ship` restores every path the patches touch in the main checkout to `HEAD` (tracked paths checked out from `HEAD`, paths the patches added removed), then stops as for M ≠ W. If that restore also fails, the stop message says the main checkout's `tasks/<id>/` may be partially updated and gives the restore command to run before re-running `--ship`. `runPostMergeHook`, the follow-ups listing, `foldTelemetryFragments` and the archive commit then read the carried files.

**D7. Fragments fold once.** For a carried task, the fold removes the worktree's copy of a fragment only when its content and mode equal the main checkout's folded copy, inside the fold's existing all-or-nothing step. Rollback restores each removed copy's content, mode and symlink identity. A differing worktree fragment is left in place, and `--ship` warns, naming it.

**D8. Failures and re-runs.** Every failure between the first post-merge step and the archive commit restores what `classifyAndPreserveSharedDocDirt` set aside, whether or not anything was carried. That includes the D6 stop and a merge-proof failure.

A failure after the carry and before the fold leaves the carried files uncommitted in the main checkout. The re-run is in the merged state, so D4 gates and archives the main checkout's copy, carried files included, and nothing needs to recognize the earlier carry.

Failures after the fold keep today's manual-recovery contract (`docs/pipeline-orchestrator.md` §"Failure after the telemetry fold").

**D9. Probe failures.** These are listed by state and by where each probe runs.
- **Open PR, before the merge.** These probes refuse with no merge request, naming the probe:
  - worktree list;
  - `git status` (either checkout);
  - `ls-files -v`;
  - the task-branch fetch, branch read and behind count;
  - D3's `read-tree` / `add` / `write-tree` / `diff-tree`;
  - unparseable output from any of them.
- **Open PR, after the merge.** These stop as D6 does, with preserved state restored:
  - tree-id lookup of M or W;
  - `git apply --check`;
  - `git apply`.
- **Merged state.** D4's patch build is used only for the warning. If it fails, the warning says the worktree's state could not be read, and `--ship` proceeds. A failing base fetch, behind count or fast-forward refuses before the gate (D4).
- **Other state:** unchanged.

**D10. The `--ship` gate hint.** When the gate refuses inside `--ship` for a task with a live worktree, the output adds one line. The line names where to resolve the `handoff.md` row, or where to add an `Acknowledged:` waiver to `done.md`, and says to re-run `--ship`, with no commit or push needed:
- open PR: the worktree's task folder;
- merged state: the main checkout's task folder.

Otherwise the gate's output is unchanged. The shared `checkPhaseGate` text is unchanged.

**D11. `assertNoPrMergeInvoked` actually detects a merge request.**

**D12. Wrong-phase recovery after a merge outside `--ship`.** D4 reads the merged `status.json` from the main checkout, but `canon task phase` writes the live worktree's copy. The documented recovery for this case runs the phase commands against the main checkout's task folder (`CANON_TASKS_DIR_OVERRIDE=<main checkout>/tasks canon task phase …`), then `canon run <id> --ship`. If the override does not route `canon task phase` there, make the smallest change to `src/task/index.ts` that does, and list it in the handoff.

### Accepted edge cases

The human asked for normal use to work and accepted that rare edge cases may slip through. These are out of scope; reviewers should not block on them or on new cases of the same kind:

- case-only renames on case-insensitive filesystems;
- resource exhaustion or concurrent edits to either checkout while `--ship` runs, beyond D6's restore;
- index states not named in D2 or D3 (for example an `assume-unchanged` entry with a staged change);
- adopter git configuration beyond the diff and whitespace settings D3 and D6 pin.

A finding in one of these classes is a nit. A finding that breaks a normal flow in the Human Test Plan, or silently loses an edit in a flow the Decision names, still blocks.

### Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Uncommitted task-folder edits with an open PR | Carry them into the archive | Require a push to the PR | Task files reach the base through the archive commit; a push reruns CI and the PR bot | `Human` |
| Uncommitted code edits with an open PR | Refuse and list them; no auto-commit | Commit automatically | Code goes through the PR | `Human` |
| PR merged outside `--ship` | Gate and archive the main checkout's merged copy after syncing the base; warn about uncommitted worktree edits; no carry | Carry on equal trees and gate the merged copy otherwise (rejected draft) | Every carry design for this state hit a new timing or state problem in review; reading one copy for gate, skip rule and archive keeps them equal | `Human` |
| Worktree behind origin or off-branch, open PR | Refuse with the pull or checkout command | Gate against the PR head | Keeps the gate reading the PR tip | `Human` |
| Carry mechanism | Git-generated patch from a temporary index | Hand-written comparison and mirror | Every review round found cases git already handles | `Human` |
| Main-checkout task-folder dirt for a carry candidate | Refuse on any staged or unstaged change | Exact-tree comparison to recognize an earlier carry | An earlier carry is only ever re-run in the merged state (D8), so the open state never needs to recognize one; porcelain sees staged changes | `Author` |
| Patch and apply commands | Plumbing `diff-tree` with diff config disabled; `--whitespace=nowarn` | Porcelain `git diff`, default `git apply` | User config would corrupt or rewrite the carry | `Author` |
| Code-path detection | Porcelain plus flagged-entry checks from `ls-files -v` (absent `assume-unchanged` counts; absent `skip-worktree` does not) | Whole-worktree temporary index | Same coverage without rehashing the tree; only `skip-worktree` marks sparse omissions | `Author` |
| Open-state post-merge mismatch | Stop with nothing carried; the re-run takes the merged path | Carry anyway | Only happens when the base touched the task folder during the merge | `Author` |
| Merged-state probe failure | Warn and proceed (the patch build is only for the warning) | Refuse | Nothing is carried in that state, so a failed read loses nothing the gate accepted | `Author` |
| Case-only renames on case-insensitive filesystems | Documented limitation | Read staged renames from the real index | Git does not record an on-disk case-only rename without `git mv` | `Author` |
| Where the gate hint points | The folder the gate read | Always the worktree | In the merged state the gate reads the main checkout | `Author` |
| Scope | Only live worktrees; the *other* state unchanged | Check `worktree: false` / orphaned tasks | Nothing is torn down there | `Author` |
| Edge-case policy | Accept rare edge cases (Accepted edge cases) | Keep hardening until review finds nothing | About a dozen review rounds kept finding new rare cases; the human wants the normal flows shipped | `Human` |
| Mixed-state bundles | Refuse and ask to ship separately | Gate the merged task again after the open task's merge | Rare, and splitting the invocation is easy | `Author` |
| Merged-state base sync failure | Refuse before the gate | Warn and proceed, as the helper does today | The gate must read the copy that is archived | `Author` |

### Non-Goals

- No auto-commit, auto-push or `git stash` by `--ship`.
- No carry in the merged state (AC-5).
- No change in the *other* PR state, apart from D1 (AC-12).
- No change to the full-send tail, `canon watch`, or the canon-stamp refresh (AC-14).
- No change to the shared `checkPhaseGate` text (AC-11).
- No check or carry for `worktree: false`, orphaned-worktree, or `CANON_TASKS_DIR_OVERRIDE` tasks (AC-15).
- No change to the merge request (no SHA pin), the merge method, the forge-proof gate, `assertOriginTaskBranchAbsent`, `assertTaskBranchPushed`, or which worktree `teardownWorktree` removes (AC-19).
- No automatic retry after the fold (AC-17 (c)).
- No support for case-only renames on case-insensitive filesystems.

### Acceptance Criteria

Fixtures use a real worktree registered with `git worktree add` and a bare origin, unless an AC says otherwise.
- *Open PR* and *merged PR* are what the fake forge reports.
- *No merge request* means the fake `gh` log has no line matching `pulls/<n>/merge`.
- *Main checkout unchanged* means its current branch, `git status --porcelain` output and `git ls-files -s` output are identical before and after the run. *Worktree unchanged* means the same for the worktree.
- *Fails on pre-fix code* means the test fails on base commit `a66e74e`, unless the AC names another baseline.

- [ ] AC-1 (red-first): open PR, a committed `handoff.md` with a `human_pending` row, and an uncommitted worktree edit changing it to `Pass`. `--ship` exits 0, merges with no task-branch push, and the archived `handoff.md` contains `Pass`. Fails on pre-fix code.
- [ ] AC-2: carry details, open PR, one table-driven test. Each row ships, with the stated archive result:
  - an untracked file;
  - a deleted committed file (absent from the archive);
  - a rename (new name only);
  - a mode-only change;
  - a symlink;
  - a binary file;
  - a file with a staged edit and a different unstaged edit (the working copy is archived);
  - an `assume-unchanged` task file with an edit (the edit is archived);
  - an unchanged CRLF file under `text eol=crlf` beside a `handoff.md` edit (no spurious change);
  - names with a space, a trailing space, and non-ASCII characters;
  - a markdown line ending in two spaces, under `apply.whitespace=fix` (the spaces are kept);
  - a valid `status.json` edit (archived with `human_review` `done`).

  A gitignored runtime file (`tasks/<id>/.pr-number`) is neither archived nor deleted. A sparse-checkout fixture whose `skip-worktree` task path is absent from disk ships, and the archive keeps that path.
- [ ] AC-3: post-merge readers see the carry. A configured post-merge hook that records the main checkout's `handoff.md` sees the carried copy. A changed `done.md` `## Follow-ups` table drives the follow-ups listing. An uncommitted quality-log fragment is folded.
- [ ] AC-4: open state, the base changed the task folder during the merge. A squash merge, where the base already had a commit to `tasks/<id>/done.md`, makes M ≠ W. `--ship` stops after the merge with D6's message, and:
  - the main checkout's `tasks/<id>/` equals the merged state, with no uncommitted changes;
  - the worktree is unchanged;
  - the post-merge hook did not run, and nothing was folded;
  - preserved shared-doc dirt is restored.

  A re-run takes D4's path.
- [ ] AC-5 (red-first): the merged state, using the local base still **behind** origin after the forge merge. The merged copy adds a new `human_pending` row to `handoff.md` and changes a field in `status.json`. The worktree flips a different row to `Pass` and marks `human_review` done in its own `status.json`.
  - (a) `--ship` fast-forwards the base before the gate. It warns, listing the worktree's `handoff.md` and `status.json` as not archived. The gate (not skipped) refuses on the merged copy's pending row, with D10's main-checkout hint.
  - (b) After the row is resolved in the main checkout's `handoff.md` and `--ship` is re-run, it ships. The archive holds the merged copy plus that edit. The archived `status.json` keeps the merged field change, with `human_review` `done` set by the archive loop, and contains no worktree-only field.

  Fails on pre-fix code, which gates the worktree's copy and archives the merged pending row.
- [ ] AC-6 (red-first): code paths, open PR. Each of these, alone, refuses and lists the path:
  - a modified file outside `tasks/`;
  - an untracked file outside `tasks/`;
  - a file under another task's folder;
  - an `assume-unchanged` tracked file, edited;
  - an `assume-unchanged` tracked file, deleted;
  - an `assume-unchanged` tracked file whose executable bit changed;
  - a `skip-worktree` tracked file, present and edited;
  - an untracked embedded repository (named).

  Each case sends no merge request, makes no task-branch push, and leaves the worktree and the main checkout unchanged. A verified `node_modules` symlink and a `.env` symlink into the main checkout do not refuse. An absent `skip-worktree` file does not refuse either, including one with both flags. Fails on pre-fix code.
- [ ] AC-7 (red-first): worktree off the tip, open PR. Each case refuses with the stated command, sends no merge request, and leaves both checkouts unchanged; each fails on pre-fix code:
  - (a) `HEAD` behind `origin/<branch>`;
  - (b) a detached `HEAD` on an older commit;
  - (c) another branch checked out;
  - (d) (c) plus a code path, reported together in one refusal.

  The same fixture with the worktree on the branch and equal to origin ships successfully.
- [ ] AC-8: main-checkout task-folder changes, open PR.
  - (a) An unstaged edit refuses before the gate, with no merge request.
  - (b) A staged edit whose working bytes equal `HEAD` refuses.
  - (c) A gitignored runtime file does not refuse.
  - (d) A task with a clean worktree task folder (not a carry candidate) has its main-checkout dirt archived, as today.
  - (e) Two conflicting candidates are listed in one refusal.
- [ ] AC-9: re-run after an interrupted carry. A run forced to fail at merge proof after D6 applied the carry restores preserved shared-doc dirt. The re-run, now in the merged state, ships and archives the carried edits, and D4's warning lists none of them (they match the main checkout). A forced `git apply` failure after a successful `--check` (a fake `git` that writes one file, then exits non-zero) restores the main checkout's touched paths to `HEAD` and stops as D6 says; the re-run takes D4's path, and no partial carry is archived.
- [ ] AC-21: (a) merged state with the forge reachable and the base behind-count probe failing refuses before the gate, with no teardown or archive change; (b) one invocation with one merged task and one open-PR task refuses before any merge request, saying to ship them separately; (c) wrong-phase recovery after an external squash: following D12's commands with the worktree still live, the next `--ship` passes the phase guard and archives the repaired phases.
- [ ] AC-10 (red-first): D1, in the open and merged states. Each of these refuses before any merge request, naming the file, with no stack trace:
  - `status.json` deleted in the worktree, while the main checkout holds a scaffold copy;
  - invalid JSON (uncommitted);
  - invalid JSON (committed);
  - a `phases` map that is missing, `null`, or not an object;
  - every phase entry valid and done except `human_review`, which is the string `"done"`.

  The last fixture fails on pre-fix code by throwing after teardown; the others fail by crashing or with the phase-guard message.
- [ ] AC-11: the gate hint.
  - Open PR: the hint names the worktree's task folder and `handoff.md`, and does not contain `--push`.
  - Merged state: the hint names the main checkout's task folder.
  - A `worktree: false` task, and `canon task phase <id> human_review done`, print the gate text without the line.
- [ ] AC-12: the *other* state is unchanged. With an uncommitted task-folder edit and a code path, the output for each of `gh` unavailable and no PR found is identical to pre-fix output on the same fixture. A failed open-PR lookup refuses, as today.
- [ ] AC-13 (red-first; baseline is the task branch's implementation before this amendment, commit `ff5a369` plus its review iterations): D7, asserted at the fold boundary. Calling `planTelemetryFold`/`applyTelemetryFold` with a carried task whose worktree fragment differs from the main checkout's leaves the worktree copy in place and reports it, so the warning is emitted. A fold-removal failure (mocked unlink) rolls back the shared logs and restores every removed copy's content, mode and symlink identity; the fixture includes an executable fragment.
- [ ] AC-14: canon's own writes do not block `--ship`. After a full-send tail, and after a plain `canon run` that refreshed the stamp, `--ship` with an open PR proceeds and archives the uncommitted `status.json`. These pass unchanged:
  - `tests/watch.test.ts`;
  - `tests/run-task-canon-snapshot.test.ts`;
  - `main full-send tail fails closed when draft PR creation fails`.
- [ ] AC-15: existing `--ship` tests for `worktree: false`, orphaned-worktree and `CANON_TASKS_DIR_OVERRIDE` fixtures pass unchanged.
- [ ] AC-16: bundles. Two tasks sharing one worktree, each with a `handoff.md` edit and an open PR, ship and archive both edits. Adding one code path refuses once, listing it.
- [ ] AC-17: failures.
  - (a) A merge failure leaves both checkouts unchanged.
  - (b) A failure forced at merge proof restores preserved shared-doc dirt, both with and without a carry applied.
  - (c) A failure forced at the first archive rename exits with the existing post-fold hint, and the folded logs remain. The existing forced-rename regression in `tests/run-task-ship-docs-fold.test.ts` passes unchanged.
- [ ] AC-18: probe failures, per D9's list. Each probe is failed by a fake `git` placed earlier on `PATH`.
  - Pre-merge open-PR probes refuse with no merge request, naming the probe.
  - Post-merge open-PR probes stop with preserved state restored, and no hook, fold or archive change.
  - A merged-state patch-build failure warns and proceeds.
  - An embedded repository inside `tasks/<id>/` refuses with an open PR, naming it.
- [ ] AC-19: `assertNoPrMergeInvoked` fails on a log containing a REST merge request (a direct test of the helper), and every existing caller passes. AC-1's merge-request line in `FAKE_GH_LOG` equals the pre-fix line for the same fixture.
- [ ] AC-20: docs and help.
  - **`docs/pipeline-orchestrator.md`.** §"Shipping & Post-Merge Reconciliation" describes:
    - the open-PR carry;
    - the open-PR refusals;
    - the D6 stop;
    - the merged-state rule (gate and archive the merged copy, a warning, no carry);
    - that the *other* state is unchanged.

    It removes the per-path and same-copy text. The ordered `--ship` steps list the refusals, the carry, and the merged-state base sync before the gate.
  - **Help.** The `--ship` flag-table row and the help text in `src/orchestrator/cli.ts` mention the carry and the refusals.
  - **canon-pipeline skill.**
    - `SKILL.md`'s ship section says task-folder edits need no commit or push **while the PR is open and `--ship` merges it**. It also says that after a merge outside `--ship`, they are not archived and checks are resolved in the main checkout's task folder.
    - Both copies of the wrong-phase recovery (`SKILL.md`, `recovery.md`) say the same, and give D12's commands for the merged-outside-`--ship` case.
    - The checklist line covers code outside the task folder.
  - **Mirrors.** `templates/` mirrors are regenerated, and `npm run sync-templates:check` passes.

### Affected Files

| File | Change |
|---|---|
| `src/orchestrator/main.ts` | Replace the hand-written same-copy comparison, per-path conflict check, obstruction handling, mirror and their messages with D1–D10. D4 also moves the merged-state base checkout and sync before the gate and points the gate, skip rule and archived status at the main checkout. Keep the worktree registry read with its existing non-`-z` fallback |
| `src/orchestrator/telemetry-fold.ts` | D7: remove a worktree fragment only when equal; mode- and symlink-preserving rollback |
| `src/orchestrator/cli.ts` | `--ship` help text (AC-20) |
| `src/task/index.ts` | Only if D12's `CANON_TASKS_DIR_OVERRIDE` route needs a change for `canon task phase` |
| `dist/orchestrator/run-task.js`, `dist/cli/index.js` | Rebuilt by `npm run build` |
| `tests/run-task-ship-worktree-state.test.ts` | Replace the mirror and same-copy tests with AC-1 to AC-13, AC-16 to AC-19, AC-21; split into a second file if it exceeds a minute (`docs/patterns.md` §"Slow Test Discipline") |
| `tests/run-task-ship-worktree-state-2.test.ts` | New, only if the split is needed |
| `tests/run-task-ship-helpers.ts` | Fixture support: a merged forge with the base behind, a base commit to the task folder, flagged index entries, sparse checkout |
| `tests/run-task-ship-docs-fold.test.ts` | AC-13 fold rows beside the existing rollback test |
| `tests/run-task-safety-worktrees-pr.test.ts` | AC-14: full-send, then `--ship` |
| `tests/run-task-safety-helpers.ts` | Only if the full-send fixture needs a real worktree for AC-14 |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | AC-20 (mirror regenerated by `npm run sync-templates`) |
| `.claude/skills/canon-pipeline/SKILL.md`, `templates/.claude/skills/canon-pipeline/SKILL.md` | AC-20 (mirror regenerated) |
| `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | AC-20 (mirror regenerated) |

### Implementation Notes (non-binding)

- Temporary index files live under the worktree's git dir or `os.tmpdir()` and are removed on every exit path. Pass `GIT_INDEX_FILE` only to the commands that need it.
- Tree ids: `git rev-parse <commit>:tasks/<id>`. A missing folder is an explicit "absent" value, and absent on both sides is equal.
- D4 needs `readShipStatus` and the gate's tasks root to resolve to the main checkout for merged-state tasks. Resolve the PR state first, then choose the status source. The phase guard and gate-skip check then read that source.
- Messages that list paths decode porcelain with `-z`. Don't parse `git apply` stderr for paths.

### Validation Required

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test` — full suite
- [x] `npm run build` — committed `dist/` must match
- [x] `npm run sync-templates:check`
- [x] `npm run docs-refs-check`

### Docs Impact

- `docs/pipeline-orchestrator.md` (edited under AC-20) and its mirror.
- `docs/product-context.md` Flow 2 step 5.
- `docs/decisions.md` §"Worktree-canonical task state from implement onward": QA records the one-shot ship carry and the merged-state main-checkout gate as a follow-up.
- `docs/patterns.md` §"Operator git surgery before first QA can still discard uncommitted pipeline state".

### Known Risks

- **After a merge outside `--ship`, worktree task edits are not archived.** The warning names them, and the gate reads the merged copy, so a pending check stops the run and the hint points at the main checkout. This trades the earlier carry ambition for one copy that gate and archive both read.
- **The merged-state base sync now runs before the gate.** A sync that dies (a diverged base) dies earlier than today, with the same message.
- **The open-state D6 stop** leaves a merged PR with nothing archived. It is rare: the base must have changed the task folder during the merge. A re-run finishes through D4.
- **Case-only renames** on case-insensitive filesystems are not carried.
- **Ordering.** Any open-PR refusal placed after a mutation would leave partial state. AC-6 to AC-8 assert both checkouts are unchanged.
- **Failures after the fold** keep today's manual recovery.

### Human Test Plan

1. With a task's pull request open and a manual check pending, run the check, mark it passed in the worktree's task folder without committing, and run ship. Expected: it merges without a push, and the archived task shows the check passed.
2. Merge a task's pull request on GitHub while its check is still pending in the pull request, after marking it passed only in the worktree. Run ship. Expected: ship warns that your worktree edits won't be archived and stops on the pending check, telling you to resolve it in the main checkout's task folder. After you do, ship finishes and the archive shows the check passed.
3. With a pull request open, change a source file in the worktree and run ship. Expected: it stops before merging and tells you to commit and push it or revert it.
4. With a pull request open, push to the task branch from elsewhere and run ship. Expected: it stops and tells you to pull. After you pull, ship works.
5. Run a full-send task to its draft pull request, approve it, and run ship. Expected: it merges without an extra push.

## Amendment Round 2

**Scope.** This round changes only what is listed here. The first `## Amendment` stands everywhere else and still supersedes the base sections. Where the two disagree, this round wins.

**Why.** Code review round 3 (S2) found that D4.1's exact-equality rule refuses a normal flow. Canon commits each new task's scaffold to the local base (`commitTaskArtifactsToBase`), and those commits stay local until that task's `--pr`. So once a second task has started, cleaning up a PR merged on GitHub meets a base that is ahead of origin and refuses, and on a base that only accepts PRs there is no exit. The human chose to accept an ahead-only base when it holds only canon's own commits. Round 3 also found F1: the ahead-and-behind advice pointed at a command that refuses in exactly that case. And it found F3: the partial-bundle stop message left some tasks out.

### Decision

**D4.1 (replaced).** For a task in the merged state with a live worktree, `--ship` still runs the base checkout and sync with origin (`assertLocalBaseInSyncWithOrigin`, which fast-forwards a behind base) before the gate. The fetch and the behind and ahead counts must all succeed. Otherwise it refuses before the gate, teardown or any archive change, naming the failed step, as before. After the sync:
- **Equal to `origin/<base>`:** proceed, as before.
- **Ahead only** (the local base contains `origin/<base>` and has local-only commits): proceed only when both of these hold.
  - Every local-only commit (`origin/<base>..<base>`) is canon-safe under the classifier `--pr` already uses to push scaffold commits (`classifySafeToPushCommit`: a canon scaffold or telemetry subject, not a merge, touching only `tasks/` and pipeline telemetry files).
  - The tip comparison `git diff --no-renames --name-only -z origin/<base> <base>` lists no path under any shipped task's `tasks/<id>/`. `--no-renames` reports both sides of a rename, so a file renamed out of the folder counts.

  Otherwise it refuses before the gate, teardown or any archive change. The message lists each commit that is not canon-safe with the classifier's reason, and each shipped-task-folder path. It says to push those commits or rebase them off the base, then re-run `--ship`. A failure of the classifier or the diff refuses the same way, naming the failed step (it joins D9's probe list).
- **Behind and ahead (diverged):** refuse before the gate, teardown or any archive change. The message says the local base has local-only commits and is missing commits from `origin/<base>`. It tells the operator to run `git rebase --autostash origin/<base>` in the main checkout, then re-run `--ship`. It does not mention `canon task post-merge-sync`. After that rebase the base is ahead only, and the rule above applies.
- `--allow-divergent-base` does not change these outcomes on this path, and the refusals above don't mention it. The flag keeps its existing meaning elsewhere.

**D4.5 (new): publishing.** The archive commit's existing push of the base (`commitArchiveChanges`) then publishes the admitted canon-safe commits along with the archive. That is the same class of commits `--pr` is already consented to push. The classifier governs only the local-only range that exists when D4.1 admits the base. Commits the post-merge hook (`.canon/hooks/post-merge.sh`) makes later in the run are published by the same push, exactly as they are today on an equal base; that behavior is unchanged. On a base that rejects direct pushes, the archive push fails after teardown, as it already does for every `--ship` on such a base; that is unchanged and out of scope.

**D13. Partial-bundle stop (F3).** When a bundle `--ship` stops after some PRs merged and others did not, the printed re-run commands cover every task in the invocation, in three groups:
- **Merged:** the tasks merged in this run plus the tasks whose PR was already in the merged state at lookup, in one command.
- **Still open:** unchanged.
- **Merge unproven:** every other task (no PR found, or a PR closed without merging) gets its own `canon run <id> --ship` line, so its existing refusals can't stop the merged group's cleanup.

**D14. Restatements.** Every operator-facing copy of the merged-state sync rule says what D4.1 says. That covers stop messages that say the base must match origin exactly, including the post-merge stop guidance in `src/orchestrator/main.ts`, the docs, and the pipeline skill. None of them points at `post-merge-sync` for a diverged base after an external merge.

### Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Merged-state base ahead of origin | Accept it when every local-only commit is canon-safe and none touches a shipped task folder | Require exact equality (first Amendment D4.1) | Canon's own scaffold commits make an ahead base normal; the gate still reads the merged copy | `Human` |
| Which ahead commits to admit | The `--pr` push classifier | Any commit outside the shipped task folders | The archive push publishes whatever it admits; the classifier limits that to commits `--pr` may already push | `Author` |
| Merged-state base that is diverged | Refuse; advise `git rebase --autostash origin/<base>` | Advise `canon task post-merge-sync` | `post-merge-sync` compares whole trees and refuses when the merged PR's code is missing locally; `--autostash` carries the shared-doc dirt the refusal restores | `Author` |

### Acceptance Criteria

The first Amendment's AC-21 (a)–(c) still holds. AC-21 (b) keeps the live-worktree mixed-bundle refusal. Any existing test that pins the exact-equality refusal for an ahead-only base, or the `post-merge-sync` advice, is updated to these ACs.

- [ ] AC-22 (red-first against this branch's round-3 code): merged state with a live worktree and the PR merged outside `--ship`. The local base holds one canon-safe scaffold commit (scaffold subject) that adds `tasks/other-task/spec.md`.
  - (a) With the base otherwise containing `origin/<base>`: `--ship` exits 0, the gate reads the main checkout's merged copy, and the task is archived. The scaffold commit is in local history, and after the run `origin/<base>` contains both it and the archive commit (D4.5).
  - (b) The scaffold commit made before the external merge was pulled (behind and ahead): `--ship` refuses before the gate with the `git rebase --autostash origin/<base>` advice and no mention of `post-merge-sync`. Nothing is torn down or archived. The test runs that command in the main checkout, re-runs `--ship`, and the run exits 0 as in (a).
  - (c) Each of these refuses before the gate, listing the commit or path, with no teardown, no archive change and no push: (i) the scaffold commit instead changes the shipped task's `tasks/<id>/handoff.md`; (ii) a canon-safe commit renames `tasks/<id>/handoff.md` to `tasks/other-task/handoff.md`; (iii) a local-only commit with an ordinary subject changes `src/example.ts`.
  - (d) (a) passes with and without `--allow-divergent-base`.
  - (e) A fake `git` that fails the new `diff` probe refuses before the gate, naming it.
- [ ] AC-23: D13. Bundle `canon run a b c d --ship`: a and b have open PRs and live worktrees; c's PR was already merged outside `--ship`; d has a pushed branch whose PR was closed without merging. Neither c nor d has a live worktree. The test asserts merge attempts for a and b; a's merge succeeds and b's fails. The stop prints a merged-group command naming a and c, a command for b, and a separate command for d. Following the merged-group command exits 0 and archives a and c. Fails on round-3 code.
- [ ] AC-24: D14. `docs/pipeline-orchestrator.md`'s flag table and merged-state and base-divergence paragraphs, `.claude/skills/canon-pipeline/SKILL.md`, `.claude/skills/canon-pipeline/recovery.md`, the `--ship` stop messages, and `canon run --help` (`src/orchestrator/cli.ts`, with its pinning assertion updated) describe the ahead-only rule and the diverged `git rebase --autostash` route. None points at `post-merge-sync` for this path. `docs/pipeline-orchestrator.md`'s remote-boundary paragraph distinguishes the separate scaffold push `--ship` does not make from the archive push that now carries admitted canon-safe commits. `docs/decisions.md` §"--pr/--push push canon's own scaffold commits to base (2026-10)" says merged-state `--ship` cleanup publishes admitted canon-safe commits with the archive.

### Affected Files

| File | Change |
|---|---|
| `src/orchestrator/main.ts` | D4.1 strict branch of `assertLocalBaseInSyncWithOrigin`; D13 in `stopShip`; D14 stop-message text |
| `src/orchestrator/cli.ts` | AC-24: `--ship` help text for the merged-state sync rule |
| `src/orchestrator/git.ts` | Only if a helper is needed for the `--no-renames -z` diff or classifier reuse |
| `dist/orchestrator/run-task.js`, `dist/cli/index.js` | Rebuilt by `npm run build` |
| `tests/run-task-ship-worktree-state.test.ts`, `tests/run-task-ship-worktree-state-2.test.ts` | AC-22, AC-23; update the old pins |
| `tests/run-task-ship-helpers.ts` | Fixture support for local-only base commits, if needed |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | AC-24 (mirror regenerated by `npm run sync-templates`) |
| `.claude/skills/canon-pipeline/SKILL.md`, `templates/.claude/skills/canon-pipeline/SKILL.md` | AC-24 (mirror regenerated) |
| `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | AC-24 (mirror regenerated) |
| `docs/decisions.md` | AC-24: the scaffold-push decision's `--ship` sentence |

`README.md` stays out of scope (QA follow-up S1).

### Validation Required

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test` — full suite
- [x] `npm run build` — committed `dist/` must match
- [x] `npm run sync-templates:check`
- [x] `npm run docs-refs-check`

### Known Risks

- **Merged-state `--ship` now publishes other tasks' scaffold commits** with the archive. At admission they are only ever canon-safe commits, which `--pr` would push anyway. Post-merge hook commits are published as they are today.
- **A base that rejects direct pushes** still fails at the archive push, as every `--ship` there already does.
- **The diverged route needs one manual rebase.** If the rebase conflicts, the operator resolves it with plain git. That case falls under the accepted edge cases.

### Human Test Plan

6. Merge a task's PR on GitHub and pull `main`. Then start a second task until its scaffold commit sits on local `main`, unpushed. Run `--ship` for the first task. Expected: it ships without asking you to push or reset `main`, and the second task's scaffold commit is on origin afterwards.
7. Start a second task first, then merge the first task's PR on GitHub without pulling. Run `--ship`. Expected: it refuses and tells you to run `git rebase --autostash origin/main`. After you do, re-running `--ship` ships.
