<!-- round=1 reviewed_sha=62f9b5119abfcea08d6b9fe95afbb93520032b83 scope=full base=main reason="Round 1 (initial review)" -->

Shipping can report success while omitting task artifacts or archiving a pending check that the gate never saw. All 265 focused tests and the template and docs-reference checks passed, but separate Git fixtures reproduced those failures.

Full review comments:

- [P2] Check for hidden main-checkout edits before merging — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:3073-3076
  The main-checkout conflict check uses only `git status`, which hides edits to files marked `assume-unchanged`. In a real-worktree repro, the worktree `handoff.md` passed the gate and a `done.md` edit triggered carry, but a hidden `human_pending` row in the main checkout's `handoff.md` was archived and pushed. Reuse the flagged-entry check for paths inside each main-checkout carry folder so this refuses before merging.

- [P2] Carry files explicitly staged despite ignore rules — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2668-2670
  If an operator uses `git add -f` to stage a new task artifact, the real index reports it as an addition, but the temporary index starts at `HEAD` and `git add -A` treats the file as ignored again. I reproduced `--ship` exiting successfully and removing the only worktree copy without archiving it. Include paths already tracked in the real index when building the temporary tree, while still taking their content from the working copy.

- [P2] Verify carried additions are staged in the archive — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:3258-3261
  A new file can be unignored under `tasks/<id>/` but ignored under `tasks/_archive/<id>/`, or become ignored when the base brings in a new rule. In both cases the carry applies, but `stageArchiveChanges` silently skips the file and `--ship` reports success even though the pushed archive omits it. Stage the exact carried additions at their archive paths, or refuse before teardown if they cannot be included.

- [P2] Give a retry command that works after a partial merge — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:3220-3222
  If a multi-branch ship merges one live-worktree PR and a later merge fails, `formatMergeFailureMessage` tells the operator to rerun the full command after fixing the failure. That retry now hits the mixed-state guard because the first PR is merged and the second is still open. Update the failure message and the recovery paragraph in `docs/pipeline-orchestrator.md` to direct operators to separate invocations for the merged and open groups ([AGENTS.md:66–67](AGENTS.md#L66-L67)).

- [P2] Document when --allow-divergent-base cannot help — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/cli.ts:52-53
  The help still advertises `--allow-divergent-base` for `--ship` when the local base has commits not on origin, but external-merge cleanup with a live worktree now refuses that state even with the flag. The README and the pipeline flag table repeat the same unqualified guidance. State the exception in each flag summary so operators know to reconcile the base instead of retrying with the override ([AGENTS.md:66](AGENTS.md#L66)).