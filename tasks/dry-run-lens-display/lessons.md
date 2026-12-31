### Isolate or verify linked-worktree test failures against a standalone copy when main has local config overrides

*(2026-12-31, source: dry-run-lens-display)*

Tests in `tests/agent-backend.test.ts` and `tests/run-task-safety-worktrees-pr.test.ts` can read the main checkout's `.canon/config.json` when run from a linked worktree. Here an uncommitted `roles` override in the main checkout caused 5 unrelated failures during `npm test` in the task worktree (2863 pass, 5 fail, 1 skip), while the same changes passed 2868/0/1 in a standalone copy. Before treating worktree failures in those test files as task regressions, check whether the main checkout has an uncommitted `.canon/config.json` override and confirm in a standalone copy if needed.
