<!-- round=3 reviewed_sha=9e5e1d637f67d4c291b7b576f2211f4a0944e148 scope=full base=main reason="delicate" -->

A no-op reroute can bypass the new gate, and the printed recovery command can reject an otherwise clean worktree. All 112 scoped tests passed, as did type-checking, template sync, and docs-reference validation; separate Git fixtures reproduced the workflow failures.

Full review comments:

- [P2] Make the printed accept command work with tracked task artifacts — /Users/tstraub/canon-ai/.canon/worktrees/block-no-change-implement/src/orchestrator/phases/implement.ts:76-83
  On a no-op reroute with prior commits, the gate prints `canon task accept <id> implement` without `--force` when only pipeline artifacts are dirty. I reproduced that command rejecting the gate's own tracked `status.json` edit: `taskAccept` trims the leading space from the first porcelain line, then reads `tasks/...` as `asks/...`. Make accept and the hint use the same raw porcelain parser, and exercise the printed command in a worktree with tracked task artifacts. [AGENTS.md:72](AGENTS.md#L72)

- [P2] Read reroute state from the checked-out task branch — /Users/tstraub/canon-ai/.canon/worktrees/block-no-change-implement/src/orchestrator/phases/implement.ts:244-251
  When a `worktree: false` task is resumed from `main`, `ensureBranch` can switch to a branch whose `status.json` records a reroute, but the new gate still uses the pre-switch state to decide whether to capture HEAD. I reproduced a no-op reroute reaching `code_review` because the first-pass comparison counted an earlier commit. Refresh the task state after checkout before choosing the comparison and exemptions. [AGENTS.md:72](AGENTS.md#L72)

- [P2] Reject invalid first-pass manifests before creating the worktree — /Users/tstraub/canon-ai/.canon/worktrees/block-no-change-implement/src/orchestrator/phases/implement.ts:201-205
  For a new worktree-backed task with a missing or malformed Affected Files table, the moved pre-flight now runs after canon commits the invalid scaffold to the local base branch and creates the task branch and worktree. I reproduced all three Git side effects before exit `2`; the base implementation refused before any of them. Keep the early check when the current checkout already supplies the spec, and recheck after checkout only when the source can change.

- [P3] Handle the shell option terminator before an empty script — /Users/tstraub/canon-ai/.canon/worktrees/block-no-change-implement/src/orchestrator/metrics.ts:63-65
  `/bin/bash -c -- ''` executes an empty script successfully, but the Health tally reports `commands=1; empty=0` because it treats `--` as the script. Recognize the option terminator when locating the `-c` argument and test both empty and non-empty scripts in that form.