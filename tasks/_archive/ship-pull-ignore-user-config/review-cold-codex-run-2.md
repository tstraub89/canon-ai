<!-- round=1 reviewed_sha=9edb4d4f89eb932999d6ee98bdf12c3605d56633 scope=full base=main reason="Round 1 (initial review)" -->

The new merged-cleanup guard can fail open when worktree inspection errors, allowing cleanup to discard task-folder edits it could not verify. The other reviewed changes did not reveal a definite additional issue.

Review comment:

- [P2] Stop cleanup when worktree state cannot be inspected — /Users/tstraub/canon-ai/.canon/worktrees/ship-pull-ignore-user-config/src/orchestrator/main.ts:3382-3384
  If `checkUnarchivedShipEdits` hits a Git or filesystem error, it warns and returns empty arrays; this caller then sees no unsafe edits and continues to archive and tear down the worktree. Any uncommitted task-folder edits that triggered the inspection failure can therefore be lost despite this new guard. Propagate the inspection failure and stop shipping before cleanup.