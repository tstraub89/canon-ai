<!-- round=1 reviewed_sha=7234537d2c50b786b218a368f72fcac5051b663b scope=full base=main reason="Round 1 (initial review)" -->

The 189 focused shipping and telemetry tests passed, but an additional fixture reproduced silent loss of a staged task artifact during shipping.

Review comment:

- [P2] Preserve staged task renames to ignored filenames — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2723-2724
  If `git mv` renames a tracked task artifact to a name ignored in the active task folder, the real index records the rename, but the temporary index starts from `HEAD` and `git add -A` sees only the deletion. I verified that `--ship` exits successfully, removes the worktree, and archives neither filename; the base version at least archived the original. Preserve the staged destination when building the carry patch, or refuse before merging if it cannot be carried.