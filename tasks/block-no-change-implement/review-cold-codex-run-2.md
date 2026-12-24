<!-- round=2 reviewed_sha=84b43366820899a588d65e5eaddf6e10cc843995 scope=full base=main reason="delicate" -->

I reproduced two workflow failures: the printed accept command rejects a worktree whose only dirty file is tracked task state, and a branch switch can silently bypass the new gate. All 110 scoped tests passed, but they did not cover those cases.

Full review comments:

- [P2] Make the printed accept command work with tracked task artifacts — /Users/tstraub/canon-ai/.canon/worktrees/block-no-change-implement/src/orchestrator/phases/implement.ts:128-131
  On a no-change reroute with prior commits, the gate prints `canon task accept <id> implement` without `--force` when only task artifacts are dirty. In a real worktree, the gate itself modifies tracked `status.json`. If that is the first porcelain entry, `taskAccept` trims its leading status space, then parses `tasks/...` as `asks/...` and wrongly rejects the checkout as dirty (`src/task/index.ts:150–158, 893–899`). I reproduced the rejection by running the printed command. Have accept parse raw porcelain with the same parser as the gate, and test recovery with tracked task artifacts. [AGENTS.md:72](AGENTS.md#L72)

- [P2] Validate the manifest in the checkout the implementer uses — /Users/tstraub/canon-ai/.canon/worktrees/block-no-change-implement/src/orchestrator/phases/implement.ts:228-240
  When a `worktree: false` task starts on `main` and `ensureBranch` checks out an existing task branch, `manifestFailureIds` still describes the spec on `main`, but `parseAffectedFilesFromSpec` reads the task branch. With a valid manifest on `main` and a missing Affected Files heading on the task branch, I reproduced a zero-edit session advancing to code review without `--force` or a warning. Validate and parse the same active-checkout manifest after branch selection so an empty parse cannot silently exempt the task. [AGENTS.md:72](AGENTS.md#L72)

- [P3] Check the shell's command argument for emptiness — /Users/tstraub/canon-ai/.canon/worktrees/block-no-change-implement/src/orchestrator/metrics.ts:29-32
  Health reports `empty=0` for both `/bin/bash -o pipefail -lc ''` and `/bin/zsh -lc '' --`, even though both execute an empty script. The wrapper regex cannot consume `pipefail` as an option value, and it treats the trailing `--` as part of the script rather than a positional argument. Identify the argument consumed by `-c` before testing it for emptiness so wrapper options and positional arguments do not skew the count.