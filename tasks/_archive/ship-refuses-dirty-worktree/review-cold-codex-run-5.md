<!-- round=3 reviewed_sha=c05d6a6a4d67cc37787971e9d5a73ef166ddca81 scope=full base=main reason="delicate" -->

{
  "findings": [
    {
      "title": "[P2] Check for hidden code edits before merging",
      "body": "An open PR can still ship and lose an uncommitted code edit if the tracked file is marked `assume-unchanged`. I reproduced this by marking `README.md`, editing it, and running `--ship`: the PR merged, the worktree was removed, and base kept the old file. The index-flag check covers only task folders. Check flagged code paths too, and refuse when their working copies cannot be verified.",
      "confidence_score": 1.0,
      "priority": 2,
      "code_location": {
        "absolute_file_path": "/home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts",
        "line_range": {"start": 3097, "end": 3102}
      }
    },
    {
      "title": "[P2] Verify carried files reach the archive commit",
      "body": "If a file is unignored in `tasks/<id>/` but ignored at its `tasks/_archive/<id>/` destination, ship copies it, removes the worktree, and reports success even though `stageArchiveChanges` omits it from the pushed commit. I reproduced this with a destination-specific ignore rule for `extra.md`; the evidence existed only on local disk. Check the intended carry paths against archive staging before teardown and refuse if a file would be omitted.",
      "confidence_score": 1.0,
      "priority": 2,
      "code_location": {
        "absolute_file_path": "/home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts",
        "line_range": {"start": 3347, "end": 3350}
      }
    },
    {
      "title": "[P2] Consume only worktree fragments included in the fold",
      "body": "When an unrelated task edit triggers carry, this code deletes any readable worktree fragment with the same name as a main-checkout fragment, even if the carry excluded it. I reproduced this with different ignored `metrics.md` files in the two checkouts: ship folded the main rows and deleted the only copy of the worktree rows from a relocated worktree that otherwise survived. Pass the fold the exact fragment pairs verified by the carry, not just the task directory.",
      "confidence_score": 1.0,
      "priority": 2,
      "code_location": {
        "absolute_file_path": "/home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/telemetry-fold.ts",
        "line_range": {"start": 83, "end": 87}
      }
    },
    {
      "title": "[P2] Report merged-file conflicts before directory obstructions",
      "body": "If the worktree replaces a task directory with a file and base adds a tracked file inside that directory, the new file is both a merge conflict and an obstruction. The obstruction message wins and tells the operator to move it away. I followed that advice: the retry succeeded, but the pushed archive omitted the newly merged file. Report the merge conflict first so the operator can reconcile both copies instead of moving tracked data out of the archive. [AGENTS.md:67](AGENTS.md#L67)",
      "confidence_score": 1.0,
      "priority": 2,
      "code_location": {
        "absolute_file_path": "/home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts",
        "line_range": {"start": 3330, "end": 3338}
      }
    },
    {
      "title": "[P2] Reject malformed phase entries before merging",
      "body": "The new status check accepts a valid JSON object with `phases.human_review` set to the string `\"done\"`. With earlier phases complete and passing validation evidence, ship merges and removes the worktree before throwing when it tries to set `human_review.status`; no archive is created. Validate the phase entries before the merge and use the existing status-file repair message.",
      "confidence_score": 1.0,
      "priority": 2,
      "code_location": {
        "absolute_file_path": "/home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts",
        "line_range": {"start": 2488, "end": 2491}
      }
    },
    {
      "title": "[P2] Document the ship-time exception to worktree-only task state",
      "body": "This paragraph documents a pre-teardown copy into the main checkout, but `docs/decisions.md:71` still explicitly prohibits mirroring task artifacts there after plan and describes only the post-teardown archive move. Add the one-time ship carry as an exception so contributors do not mistake the temporary copy for a second source of truth. [AGENTS.md:66](AGENTS.md#L66)",
      "confidence_score": 0.99,
      "priority": 2,
      "code_location": {
        "absolute_file_path": "/home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/docs/pipeline-orchestrator.md",
        "line_range": {"start": 612, "end": 612}
      }
    },
    {
      "title": "[P3] Preserve carried executable modes in the archive index",
      "body": "With `core.fileMode=false` and a task file staged with `git update-index --chmod=+x`, the carry writes an executable file to disk, but the archive's `git add -A` records the new path as `100644`. The pushed archive therefore loses the staged mode change. Apply the planned mode explicitly when staging the archive destination.",
      "confidence_score": 1.0,
      "priority": 3,
      "code_location": {
        "absolute_file_path": "/home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts",
        "line_range": {"start": 2853, "end": 2858}
      }
    },
    {
      "title": "[P3] Tell operators to move embedded repos outside the worktree",
      "body": "With an open PR, moving an untracked embedded repo outside the task folder but leaving it elsewhere in the worktree just turns this refusal into an uncommitted-code refusal on retry. Direct operators to move it outside the entire worktree so the suggested recovery clears both checks. [AGENTS.md:67](AGENTS.md#L67)",
      "confidence_score": 0.99,
      "priority": 3,
      "code_location": {
        "absolute_file_path": "/home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts",
        "line_range": {"start": 2685, "end": 2688}
      }
    }
  ],
  "overall_correctness": "patch is incorrect",
  "overall_explanation": "The 283 targeted tests passed, along with type-checking, lint, and template and docs checks. Additional Git fixtures reproduced cases where ship reports success while discarding uncommitted code, omitting carried evidence from the pushed archive, or deleting telemetry it never folded."
}