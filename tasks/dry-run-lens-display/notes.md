# Notes

Raw observations from any phase. Prefix with phase name. Distilled into the task’s `lessons.md` fragment during QA; `--ship` folds it into `docs/lessons-learned.md`.

<!-- Append below this line -->

[implement] In a linked worktree, some tests read the main checkout's `.canon/config.json`, so local `roles` overrides there fail cases in `tests/agent-backend.test.ts` and `tests/run-task-safety-worktrees-pr.test.ts`. A standalone copy of the repository passes.
