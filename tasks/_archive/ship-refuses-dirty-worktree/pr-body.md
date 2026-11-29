## Summary

- `--ship` now archives the task-folder edits you make in a task's worktree. A check you resolve there (for example, a pending manual check marked passed) reaches the archive without a commit or push to the PR. Before this, the PR could merge with the old `human_pending` row while the worktree edit was deleted at teardown, so the archive contradicted the gate.
- While the PR is open, `--ship` builds the carry as a git-generated patch from a temporary index, refuses first if the worktree has uncommitted code outside the task folder or is not at the PR branch's tip, and only then merges and applies the carry. Each refusal names the paths and the next command.
- Refusals before any mutation: a missing or invalid worktree `status.json`, and main-checkout task-folder edits that would conflict with the carry. Probe failures refuse rather than skip.
- When a PR was merged outside `--ship`, the gate and archive read the main checkout's merged task folder. `--ship` syncs the base before the gate and warns about worktree task edits it will not archive in that state.
- The base may be ahead of origin when its only unpushed commits are canon's scaffold and telemetry commits. The archive push publishes them. A diverged base refuses with a `git rebase --autostash origin/<base>` instruction.
- Partial bundle stops print one retry command for each group: merged, still open, and unproven.
- The telemetry fold removes a worktree fragment copy only when it matches the folded copy, inside its existing all-or-nothing rollback.
- `assertNoPrMergeInvoked` now fails on the REST merge request that canon sends. The old pattern could never match.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

- `npm test` reports 2,464 passed and 0 failed. One linked-worktree root import test is skipped because the sandbox restricts Git metadata writes. Run it outside that sandbox before merging.
- The manual flows are in the spec's Human Test Plan: pending check with the PR open, PR merged on GitHub, code edit refusal, off-tip push, full-send, ahead-only base, and diverged base.
- Two code-review findings are accepted as edge cases and tracked for follow-up. A task file flagged `assume-unchanged` or `skip-worktree` in the main checkout can leave its old path in the archive when the worktree deletes or renames it. A clean tracked main-checkout file at an added path can be refused, or its carried edits dropped, in the carry.
- With a second task's scaffold commit unpushed on the local base, open-PR `--ship` still refuses unless `--allow-divergent-base` is passed. That is a known follow-up.

Judgment calls, not confirmed in spec review:

- I refuse any staged or unstaged change under a carry candidate's task folder in the main checkout. I did not add provenance tracking for earlier carries.
- The patch uses `git diff-tree` with diff config disabled, and it is applied with `git apply --whitespace=nowarn`.
- Code paths are detected with porcelain status plus flagged index entries, not a full temporary index of the worktree.
- If the base changes the task folder during the merge, `--ship` stops with nothing carried. The re-run takes the merged path.
- In the merged state, a failed patch build only produces a warning, because nothing is carried in that state.
- Case-only renames on case-insensitive filesystems are not handled.
- The gate hint points at the task folder the gate read.
- Only live worktrees change. The other PR state is unchanged.
- A bundle with both merged and open PRs refuses and asks you to ship them separately.
- In the merged state, a base-sync failure refuses before the gate.
- A diverged base is refused with the rebase instruction, not `canon task post-merge-sync`.
