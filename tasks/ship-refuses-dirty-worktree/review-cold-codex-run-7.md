<!-- round=1 reviewed_sha=62f9b5119abfcea08d6b9fe95afbb93520032b83 scope=full base=main reason="Round 1 (initial review)" -->

All 291 targeted tests passed, but additional local fixtures reproduced successful ships that omitted task artifacts or archived a pending check the gate never saw. Two recovery paths also recommend retries that the new guards reject.

Full review comments:

- [P2] Preserve explicitly staged task files when building the carry — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2668-2669
  If an operator force-stages a new task artifact that matches `.gitignore`, the real index reports it as added, but the temporary index starts at `HEAD` and `git add -A` skips it. In a local ship fixture, `--ship` exited 0, removed the worktree, and pushed an archive without the artifact. Include explicitly staged paths in the carry or refuse before merging rather than silently dropping them.

- [P2] Verify carried files reach the archive commit — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:3258-3261
  If an artifact is unignored under `tasks/<id>/` but ignored under `tasks/_archive/<id>/`, the patch carries it to the main checkout, then archive staging silently skips it. I reproduced a successful push that omitted a new evidence file and left it only in the local archive directory. Check the intended archive paths before teardown and stop with a clear diagnostic if a carried file would not be committed.

- [P2] Check main-checkout edits hidden by index flags — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:3073-3076
  The new main-checkout guard only uses `git status`, so it misses unstaged edits to files marked `assume-unchanged`. With a main-checkout `handoff.md` changed to `human_pending` and an unrelated worktree edit to `done.md`, I verified that ship accepted the worktree's passing handoff and pushed the main checkout's pending one. Apply the existing flagged-path check to each carry candidate's main-checkout folder as well. [AGENTS.md:67](AGENTS.md#L67)

- [P2] Tell operators to split a partially merged bundle on retry — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:3220-3221
  If one worktree PR merges and a later PR fails, `formatMergeFailureMessage` tells the operator to rerun the original bundle after fixing the failure. That command now stops at the mixed-state guard, even after the failed PR is ready to merge. Give separate commands for the merged and still-open task groups, and note that no carry ran for the already-merged group. Update the matching recovery advice in the shipping docs and their mirror. [AGENTS.md:66–67](AGENTS.md#L66-L67)

- [P2] Give a recovery that actually synchronizes the base — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:1874-1877
  After an external merge with a live worktree, the divergence error still recommends rebasing and immediately rerunning ship. When a local-only commit survives the rebase, the next run refuses because the base is now ahead rather than equal to origin; I reproduced both refusals. In strict mode, explain that the operator must preserve or reconcile the surviving commits and bring the base into exact sync before retrying. [AGENTS.md:67](AGENTS.md#L67)

- [P2] Qualify the divergent-base override in help and flag tables — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/cli.ts:52-53
  The `--allow-divergent-base` descriptions in CLI help, the README flag table, and the orchestrator flag table still say the flag bypasses the local-ahead block at `--ship`. After an external merge with a live worktree, the new strict sync refuses that state regardless of the flag. State the exception in each flag reference so operators do not retry with an override that cannot help. [AGENTS.md:66](AGENTS.md#L66)

- [P2] Record the ship-time exception to worktree authority — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/docs/pipeline-orchestrator.md:614-614
  The new shipping guide correctly directs operators to edit the main checkout after an external merge, but `docs/decisions.md:65–71` still says the worktree is the source of truth from implement onward and names only the post-teardown archive move as a ship-time main-checkout operation. Following that rule during recovery sends phase and manual-check edits to the copy ship now ignores. Add the external-merge exception to the decision record. [AGENTS.md:66](AGENTS.md#L66)