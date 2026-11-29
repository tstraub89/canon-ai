<!-- round=3 reviewed_sha=5463c21c4d9b70a65fee0a6221276a156c2edb3f scope=full base=main reason="delicate" -->

All 273 focused tests passed, but additional real-Git fixtures reproduced two successful ships with incorrect archives: one omitted a carried file, and the other archived a pending check the gate did not see.

Full review comments:

- [P2] Verify carried files are staged before removing the worktree — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:3317-3319
  If the base branch adds an ignore rule matching a new task file that was not ignored in the worktree, the carry patch applies successfully, but `stageArchiveChanges` skips the file at its archive path. I reproduced `--ship` exiting successfully and pushing an archive commit without the file; it remained only as an ignored local copy after the worktree was removed. Stage the intended carried files explicitly or refuse before teardown if they cannot be included in the archive commit.

- [P2] Check hidden main-checkout edits before carrying task files — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:3099-3102
  The main-checkout conflict guard only reads porcelain status, which hides unstaged edits to `assume-unchanged` files. I reproduced an open-PR ship that carried a new `notes.md`, passed the gate on the worktree's `handoff.md`, and pushed an archive containing a hidden main-checkout edit that changed the same check to `human_pending`. Reuse the flagged-entry check for the candidate's main-checkout task folder so this refuses before merging, as required by [D5](tasks/ship-refuses-dirty-worktree/spec.md#L309).

- [P2] Document the merged-cleanup exception in the README — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/docs/pipeline-orchestrator.md:108-108
  `README.md:361` still says `--allow-divergent-base` bypasses the ahead-of-origin block at `--ship` without qualification. After an external merge with a live worktree, that advice leads to a refusal even when the flag is set. Add the exact-base exception to the README's flag row, as required by the [contract-restatement rule](AGENTS.md#L66).