<!-- round=1 reviewed_sha=c62196c77d24bec31a5561238d4eaa0fdcab3a3b scope=full base=main reason="Round 1 (initial review)" -->

The new gate can print an accept command that fails for a task with no recorded base branch. The full suite passed (2,593 passed, 2 skipped), and lint, type checking, template sync, docs references, and build reproducibility checks passed.

Full review comments:

- [P2] Print a working accept command for tasks without `base_branch` — /Users/tstraub/canon-ai/.canon/worktrees/block-no-change-implement/src/orchestrator/phases/implement.ts:75-76
  For a clean reroute with existing commits but no `base_branch` in `status.json`, the gate resolves the default base and prints `canon task accept <id> implement` without `--force`. I reproduced that command failing because `taskAccept()` requires an explicit `base_branch` for an unforced accept (`src/task/index.ts:913–916`). Check the stored field separately from the resolved diff and tell the operator to restore it or explicitly use `--force`. [AGENTS.md:72](AGENTS.md#L72)

- [P3] Count empty commands when shell flags are passed separately — /Users/tstraub/canon-ai/.canon/worktrees/block-no-change-implement/src/orchestrator/metrics.ts:27-31
  The wrapper matcher handles `/bin/bash -lc ''` but not the equivalent `/bin/bash -l -c ''`. The latter records `commands=1; empty=0` in Health and in any change-gate block reason, even though the shell received an empty command. Recognize separate flags before `-c` and cover both spellings in the telemetry tests.