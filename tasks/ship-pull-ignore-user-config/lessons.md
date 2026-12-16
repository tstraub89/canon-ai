### A git flag that refuses on one config value does not override that config; test the flag against the config that triggers it

*(2026-12-15, source: ship-pull-ignore-user-config)*

Adding `--ff-only` to a pull looked like enough to make it independent of the operator's git config. The repro showed it was not: under `pull.rebase=true`, `git pull --ff-only` still refused a dirty tree with "cannot pull with rebase". Only `--no-rebase` removed that refusal. The ordering inside git was not checked. Prevention: when a command must behave the same under any operator config, list each config key that selects its mode (rebase, ff, merge strategy) and pin each one on the command line. Then run the command once with each key set, against a dirty tree and against a diverged history, before writing the fix. A flag that restricts one outcome can leave another config path open. Canonical example: the three base pulls in `src/orchestrator/main.ts` and `src/task/index.ts`, with the rebase-config tests in `tests/run-task-ship-worktree-state-2.test.ts`.

### An early stop must leave skipped side effects recoverable on the retry path, not only report the error

*(2026-12-15, source: ship-pull-ignore-user-config)*

The post-merge pull stopped ship before the step that carried worktree-only edits into the archive ran. The stop message was correct, but the operator's documented retry took a different branch (the PR was already merged) that archived the main checkout's copy and removed the worktree with `--force`, so the worktree-only edits were lost. The failure was in what the stop skipped, not in the error it reported. Prevention: for each early return in a multi-step command, list the steps it skips, then check that the path the operator takes to resume still preserves what those steps would have saved. Write the red-first test as stop, then the documented recovery, then the retry, and assert on the files. Canonical example: the merged-live refusal in `checkUnarchivedShipEdits` in `src/orchestrator/main.ts`, tested in `tests/run-task-ship-worktree-state-2.test.ts`.
