<!-- round=1 reviewed_sha=ff5a36970bd145e5b57254bad7fde20433e214a4 scope=full base=main reason="Round 1 (initial review)" -->

All 259 scoped tests passed, but additional real-worktree fixtures reproduced lost validation edits, missing files in pushed archives, and a cleanup failure after merge.

Full review comments:

- [P1] Fail closed when merged-PR preflight is unreadable — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2860-2869
  If the first PR-detail request fails but the later merge-proof requests succeed, `--ship` skips the carry and still deletes the worktree. I reproduced this with a single simulated 502: the gate accepted an uncommitted `Pass`, but the archive contained `human_pending`. Distinguish an unreadable lookup from no merged PR, or require the carry checks before acting on later merge proof. See [AGENTS.md:67](AGENTS.md#L67).

- [P2] Do not treat sparse-checkout omissions as deletions — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2660-2663
  When a task worktree uses sparse checkout and excludes a committed evidence file, `ls-files` still lists it but `shipWorkingCopy` returns `null`. With an unrelated handoff edit, I reproduced `--ship` succeeding and omitting the committed evidence from the archive. Check the index's skip-worktree state before scheduling deletions, or refuse sparse task folders before merging.

- [P2] Exempt task edits only in the worktree that will carry them — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2920-2920
  When one `--ship` invocation names tasks A and B in separate worktrees, an edit to `tasks/B/handoff.md` in A's worktree is excluded from the code check because B is in `taskIds`, but only B's own worktree can supply its carry. I reproduced both PRs merging and A's copy being deleted without warning. Limit the exemption to tasks whose folders can actually be carried from that worktree. See [AGENTS.md:67](AGENTS.md#L67).

- [P2] Preserve case-only renames on case-insensitive checkouts — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2660-2663
  On a case-insensitive filesystem such as default macOS APFS, a staged rename from `Report.md` to `report.md` with unchanged bytes schedules deletion of `Report.md`, but the destination lookup finds that same file and skips writing `report.md`. The carry then deletes the only copy in the main checkout. Compare exact directory-entry names when planning the rename so the archive keeps the new spelling.

- [P2] Stage carried files even when the archive path ignores them — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:3135-3138
  If `tasks/_archive/.gitignore` ignores `*.log`, an untracked `tasks/<id>/manual.log` is eligible for carry but is silently skipped by `git add -A` after the move. I reproduced `--ship` reporting success while the file existed only in the local archive directory, not in the pushed commit. Stage or verify the specific carried paths without admitting ignored runtime files.

- [P2] Handle file-to-directory replacements in the carry plan — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2605-2607
  Replacing a tracked `tasks/<id>/evidence` file with `tasks/<id>/evidence/proof.md` is a valid task-only edit, but `--ship` merges the PR and then aborts because the old file path is now a directory. Making both checkouts match still leaves the directory in the comparison because the old file remains in worktree `HEAD`. Plan the old leaf's deletion and the new leaf's creation together, while protecting unrelated contents.

- [P2] Keep worktree shipping compatible with Git 2.31–2.35 — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2464-2464
  `git worktree list --porcelain -z` was added in Git 2.36. On Git 2.34, as shipped by Ubuntu 22.04, this new probe makes worktree `--ship` refuse even when the task is clean and current. Fall back to the older porcelain format when `-z` is unsupported, or explicitly raise and check the Git requirement.

- [P3] Preserve staged executable modes in the archive index — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2694-2696
  With `core.fileMode=false`, an explicit `git update-index --chmod=+x` under the task folder is detected and the carry sets the disk mode, but archive staging adds the file at a new path as `100644`. I reproduced a successful ship that lost the staged executable bit. Carry the intended mode through to the archive index rather than relying on `chmod` alone.

- [P3] Point status recovery to a known-good revision — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2486-2487
  If invalid `status.json` was committed at worktree `HEAD`, the refusal's `checkout HEAD -- …` command restores the same invalid file and the next `--ship` fails again. Tell the operator to restore from a known-good revision, and only recommend `HEAD` if its copy is valid. See [AGENTS.md:67](AGENTS.md#L67).

- [P3] Distinguish diverged task branches from fast-forwardable ones — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2906-2910
  If the checked-out task branch has local-only commits and origin also advanced, `HEAD..origin` is nonempty and the refusal recommends `git pull --ff-only`. That command cannot succeed on a diverged branch, and the later ahead check never runs. Check both directions and tell the operator to reconcile the branches while preserving local work. See [AGENTS.md:67](AGENTS.md#L67).