<!-- round=1 reviewed_sha=ff5a36970bd145e5b57254bad7fde20433e214a4 scope=full base=main reason="Round 1 (initial review)" -->

The 233 targeted tests passed, as did the template-sync and docs-reference checks. Additional fixtures reproduced successful ships that discarded task edits, and malformed input that reached merge or teardown when it should have been rejected.

Full review comments:

- [P1] Fail closed when merged-PR preflight is unreadable — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2861-2869
  If the first merged-PR lookup times out but the later merge-proof lookups succeed, `--ship` skips the carry and removes the worktree anyway. A one-time lookup failure reproduced a successful ship that discarded an uncommitted `handoff.md` edit without warning. Keep unreadable evidence distinct from “no merged PR,” and stop or retry before deciding which worktrees to carry ([AGENTS.md:67](AGENTS.md#L67)).

- [P1] Limit task-folder exemptions to the owning worktree — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2915-2921
  When one `--ship` invocation includes tasks A and B in separate worktrees, an edit to `tasks/B/notes.md` in A's worktree is exempted because B is in the invocation, but only B's own worktree is eligible to carry it. Cleanup can therefore delete A's worktree and lose the edit without warning. Use the current worktree's `group` to decide which paths are safe to exempt ([AGENTS.md:67](AGENTS.md#L67)).

- [P1] Validate task IDs before entering the ship path — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:4588-4593
  Both calls that validated task IDs now skip real `--ship` runs, and `parseArgs()` does not validate them. For example, `canon run ./example-task --ship` can resolve the paths, merge the PR, and remove the worktree instead of rejecting the malformed ID; the raw ID also does not match the new task-folder prefix checks. Validate every ID before any ship-specific path resolution.

- [P2] Reject malformed phase entries before merging — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2479-2483
  A worktree `status.json` with `phases.human_review` set to the string `"pending"` passes the new validation. With the other phases done and a passing handoff, `--ship` merges, removes the worktree, then throws when it tries to set `humanReview.status`. Validate the phase entry shape before any merge or teardown so the operator gets the intended repair message ([AGENTS.md:67](AGENTS.md#L67)).

- [P2] Preserve task artifacts with non-UTF-8 filenames — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2619-2624
  Git's NUL-delimited listings preserve raw filename bytes, but `shipGit` decodes the output as UTF-8. On Linux, an untracked task artifact with a non-UTF-8 name is then looked up under a different name, treated as absent, and lost when `--ship` reports success and removes the worktree. Preserve the path bytes or refuse before teardown when a name cannot be represented losslessly.

- [P2] Carry task files that replace directories and vice versa — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2660-2666
  If a worktree replaces a tracked file with a directory of task artifacts, or replaces a tracked directory's contents with a file at that path, `--ship` merges the PR and then aborts on the directory or blocked parent even when the main checkout still matches the worktree's HEAD. Compare these as leaf additions and deletions, and apply the safe deletions before copying replacements without removing ignored files.

- [P2] Report missing status files for bundle secondaries — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2736-2743
  If a bundle secondary's `status.json` is deleted from the shared worktree before merge, its main-checkout scaffold can still have an empty `branch`. `resolveShipCwd()` then falls back to the main checkout, so the new guard misses the missing file and reports that the secondary is at `spec_review`. Use committed ownership evidence from the registered worktree so this case names the missing file and tells the operator to restore it ([AGENTS.md:67](AGENTS.md#L67)).

- [P2] Give a usable recovery when HEAD contains invalid status — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2485-2487
  If the invalid `status.json` is already committed, the suggested `checkout HEAD -- …` restores the same invalid file and the next `--ship` fails identically. Tell the operator to restore from a known-good revision or repair the file in place; only suggest `HEAD` when its copy is valid ([AGENTS.md:67](AGENTS.md#L67)).

- [P2] Distinguish diverged task branches from behind-only branches — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2906-2910
  If the task branch and origin each have a commit the other lacks, `HEAD..origin/<branch>` is nonempty, but the suggested `pull --ff-only` cannot succeed. Detect divergence separately and tell the operator to reconcile the branches while preserving any local-only commits; reserve the fast-forward command for a worktree that is strictly behind ([AGENTS.md:67](AGENTS.md#L67)).

- [P2] Keep worktree shipping compatible with Git 2.31–2.35 — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2461-2464
  `git worktree list --porcelain -z` was added in Git 2.36. On Git 2.31–2.35, the new probe aborts worktree shipping for an open or merged PR even when the worktree is clean; the previous ship path used plain `--porcelain`. Fall back to the older output format when Git rejects `-z`, while still failing closed if enumeration itself fails.

- [P2] Stage the carried executable mode explicitly — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2693-2696
  With `core.fileMode=false`, a staged executable-bit change is visible in the worktree index and the carry applies it with `chmod`, but `git add -A` records the new archive path as `100644`. The archive commit silently loses the staged change even though `--ship` succeeds. Stage the recorded mode explicitly for carried files instead of relying on the destination's filesystem mode.