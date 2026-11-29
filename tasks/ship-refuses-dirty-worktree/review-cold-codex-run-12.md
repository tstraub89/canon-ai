<!-- round=3 reviewed_sha=e30db8349d7a00ce5cf519763efdf28f10aa1340 scope=full base=main reason="delicate" -->

All 290 focused tests passed, but a real-Git fixture showed that `--ship` can report success and push an archive while retaining a file the carry was meant to delete.

Full review comments:

- [P2] Stage carried deletions of flagged task files — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:3620-3623
  If the worktree deletes a tracked task file whose main-checkout copy is marked `skip-worktree` or `assume-unchanged`, the carry removes the file from disk, but the existence check here excludes it from forced index removal. I reproduced `--ship` exiting successfully and pushing an archive commit that still tracked `tasks/<id>/evidence.md` at its old location. Include flagged paths deleted by the carry when staging source removals.

- [P2] Document the merged-cleanup exception in the README — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/docs/pipeline-orchestrator.md:108-108
  `README.md:361` still says `--allow-divergent-base` bypasses the commit-divergence block at `--ship` without qualification. After an external merge with a live worktree, the flag cannot admit a diverged base; the operator must rebase and satisfy the ahead-only checks. Update the README flag row to match the new rule, as required by [AGENTS.md:66](AGENTS.md#L66).

- [P3] Detect missing status files for secondary bundle tasks — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:3005-3007
  If a secondary task's `status.json` is deleted from the shared worktree while the main checkout still has its branchless scaffold, `resolveShipCwd` falls back to the scaffold. I reproduced `--ship` reporting that the secondary task was at `spec_review` instead of identifying the missing file and telling the operator to restore it. Use the shared worktree's committed metadata to establish ownership before validating the working copy, so this bundle path runs the same status gate ([AGENTS.md:67](AGENTS.md#L67)).

- [P3] Skip worktree content reads when no fragment will be folded — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/telemetry-fold.ts:98-104
  When another task edit is carried but an ignored worktree-only `metrics.md` is a directory, the main checkout has no metrics fragment to fold. The unconditional worktree read still raises `EISDIR` and stops shipping after the PR has merged. If there is no main-checkout fragment, use an existence check to report any retained worktree copy without reading its contents.