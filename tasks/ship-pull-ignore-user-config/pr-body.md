## Summary

- The post-merge pull in `--ship`, the merged-path fast-forward, and post-merge-sync now run `git pull --no-rebase --ff-only origin <base>`. Before, they inherited `pull.rebase` and `branch.<base>.rebase`. With rebase configured, git refused the pull whenever the main checkout had an unstaged tracked edit, so `--ship` stopped after the PR merged and archive and cleanup never ran.
- A base that has diverged from origin now stops ship after the merge, with the existing `git rebase --autostash origin/<base>` guidance. Before, `pull.rebase=false` created a merge commit that the archive push published, `pull.rebase=true` rebased silently, and an unset config refused with no guidance.
- Stop and failure messages print the pull command canon actually runs, so a hand re-run gets the same behavior.
- Docs and the canon-pipeline recovery guide name the new command, with their `templates/` mirrors synced.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

<!--
Anything reviewers should know that isn't obvious from the diff — behavior
changes that don't show up in tests, follow-up tasks already filed, risk
callouts, manual verification steps run. Optional.
-->

- Behavior change for anyone using `--allow-divergent-base` with merge or rebase config: ship now stops after the merge where it used to finish. The PR is already merged at that point. Running the printed rebase steps and re-running ship completes cleanup.
- Regression tests for each pull site run with the rebase config set in the fixture's local checkout. Each one was run against the pre-fix code first and fails there.
- Judgment calls: I sized this as S and did not mark it delicate. The spec review did not confirm that, so please check it. The alternative was delicate, as several earlier ship tasks were.
- Follow-ups from code review: a stale comment at `src/task/index.ts` still describes `git pull --ff-only`, and the default-config AC-8 test in `tests/run-task-ship-worktree-state-2.test.ts` was replaced by the rebase-config loop. Both are nits and are not in this PR.
