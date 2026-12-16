## Summary

- The post-merge pull in `--ship`, the merged-path fast-forward, and post-merge-sync now run `git pull --no-rebase --ff-only --no-autostash origin <base>`. Before, they inherited `pull.rebase`, `branch.<base>.rebase` and `merge.autostash`. With rebase configured, git refused the pull whenever the main checkout had an unstaged tracked edit, so `--ship` stopped after the PR merged and archive and cleanup never ran. With `merge.autostash` set, a conflicting pull could exit 0 and leave a conflicted file.
- A base that has diverged from origin now stops ship after the merge, with the existing `git rebase --autostash origin/<base>` guidance. Before, `pull.rebase=false` created a merge commit that the archive push published, `pull.rebase=true` rebased silently, and an unset config refused with no guidance.
- A retry after that stop no longer deletes task edits that exist only in the worktree. Cleanup refuses before archive and teardown when a worktree task-folder file differs from the main checkout's copy, lists the files, and says how to keep or discard each one.
- Stop and failure messages print the pull command canon actually runs, so a hand re-run gets the same behavior.
- Docs and the canon-pipeline recovery guide name the new command and describe the retry refusal, with their `templates/` mirrors synced.

## Validation

- [ ] `npm run lint`
- [ ] `npm run type-check`
- [ ] `npm test`
- [ ] `npm run docs-refs-check`
- [ ] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

<!--
Anything reviewers should know that isn't obvious from the diff — behavior
changes that don't show up in tests, follow-up tasks already filed, risk
callouts, manual verification steps run. Optional.
-->

- Behavior change for anyone using `--allow-divergent-base` with merge or rebase config: ship now stops after the merge where it used to finish. The PR is already merged at that point. Running the printed rebase steps and re-running ship completes cleanup.
- Behavior change on the merged-cleanup retry: a differing task-folder file in the worktree now stops cleanup before archive. Copy the file into the main checkout's task folder or discard it, then re-run ship. Ignored additions still warn and complete, as before.
- Regression tests for each pull site set the rebase config in the fixture's local checkout. Each was run against the pre-fix code first and fails there. The tests and the implement-phase checks are recorded in `tasks/ship-pull-ignore-user-config/handoff.md`. The validation boxes above are unchecked because I have not re-run them on the final commit.
- Judgment calls: I sized this as S and did not mark it delicate. The spec review did not confirm that, so please check it. The alternative was delicate, as several earlier ship tasks were.
- Known nits from code review, not in this PR: the cleanup guard warns and proceeds when it cannot inspect the worktree, and the discard hint for a staged untracked addition may need `git rm -f`.
