## Summary

- When a headless Codex call fails, canon now shows the message Codex reported in the exit warning and in the stop reason. Before, the only text was "Codex exited with status 1". This covers implement, spec review, the cold code review and the one-shot retry.
- A Codex usage limit (plan limit, out of credits, spend cap, quota, or spend limit) now stops the run after the one call that reported it. Canon no longer runs the change gate, the no-change revision check, evidence recovery, or a second retry for it. Every task in the run is blocked, and the exit reason gives Codex's message and the command to re-run once the limit resets or credits, cap or quota are added.
- Re-running after a usage-limit stop resumes the interrupted Codex session. Implement gets partial-work instructions. A revision or reroute gets its normal prompt, and commits made before the stop still count, as long as they are still on the branch and the review round has not changed.
- Other Codex failures keep today's routing. The agy and Claude runners are unchanged.
- Closes #232.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

- Reviewers: the usage-limit check runs only on a failed call, and it reads only Codex's own `turn.failed` and `error` events. Agent messages, command output and stderr never count. The five phrases come from the Codex 0.177.4 source, so a later Codex that rewords them falls back to today's routing.
- The re-run command never includes `--force`. For a delicate full-send task the reason adds a note: startup will ask for `--force`, and that flag also lets implement continue past Affected Files problems, skipping the change gate for the affected tasks. Fix any Affected Files problem before adding it.
- Commit credit on a reroute or revision is bounded to the attempt that was interrupted. An unrelated merge from the base keeps that credit. A commit made during the pause does not count. A revert during the pause is not detected yet (follow-up in `tasks/codex-failure-reason/done.md`).
- Judgment calls not explicitly confirmed in spec review:
  - A usage-limit stop after the phase is already complete continues as today. The change gate still runs.
  - A usage limit during an artifact fix-up shows the message and keeps the fix-up non-fatal, instead of blocking the phase.
  - Re-running `spec_review` after a limit resumes the stored session with today's re-review prompt, which can say the spec was revised.
  - A usage limit in the cold code review blocks `code_review`. The re-run starts a new cold review, since cold reviews are never stored.
  - The message is limited to one line of at most 500 characters, ending in `…` when cut.
  - In a bundle, a usage-limit stop blocks every member, including tasks that had already finished the phase.
  - In a bundle, a usage-limit stop in `spec_review` restores every member's counters and verdict to their values at phase entry, so the interrupted round does not count against the review cap.
