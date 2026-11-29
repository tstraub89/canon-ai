<!-- round=2 reviewed_sha=7252191386c6407ec96668c39a1febe93ebc0768 scope=full base=main reason="delicate" -->

The focused 94-test suite, lint, type checks, and docs checks passed. Additional fixtures showed that ship can report success without committing a carried artifact, and a case-only directory rename can block cleanup after the merge.

Full review comments:

- [P2] Reject undecodable Git paths before removing the worktree — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2505-2508
  On Linux, Git can report filenames containing bytes that are not valid UTF-8. `gitSafeAtRaw` replaces those bytes before `shipGit` sees them, so the carry planner looks up a different name and treats the real file as absent. I reproduced `--ship` succeeding, deleting the worktree, and omitting an untracked task artifact from the archive. Preserve the raw path bytes or reject undecodable paths before teardown, consistent with the [fail-closed rule](docs/patterns.md#write-safety-guards-must-fail-closed-when-the-underlying-probe-errors).

- [P2] Handle case-only directory renames before applying the carry — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2586-2593
  On a case-insensitive filesystem, renaming `Evidence/proof.md` to `evidence/proof.md` deletes the old file but leaves the `Evidence` directory. The exact-name lookup then treats `evidence` as missing, and `mkdirSync` fails with `EEXIST` after the PR has merged. A plain retry hits the same obstruction. Plan the parent-directory rename before deleting files, or refuse with instructions that clear the obstruction ([AGENTS.md:67](AGENTS.md#L67)).

- [P2] Detect carried files that the archive commit would omit — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:3237-3240
  If an ignore rule matches a file only under `tasks/_archive/`, the file is eligible for carry under `tasks/<id>/` but `git add -A` silently leaves it out after the move. I reproduced `--ship` reporting success and removing the worktree while the new evidence file remained local-only in the archive directory. Check destination eligibility before teardown and name any excluded paths rather than overriding the repository’s ignore rules.

- [P2] Reconcile the ship carry with the worktree-authority rule — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/docs/pipeline-orchestrator.md:612-612
  The shipping guide now says `--ship` copies task artifacts into the main checkout before teardown, but `docs/decisions.md:65–71` still explicitly forbids reintroducing main-checkout mirrors after plan. Document the one-time ship carry as an exception there so maintainers do not mistake the new behavior for a routing bug or take it as permission for ongoing mirroring ([AGENTS.md:66](AGENTS.md#L66)).

- [P3] Preserve explicitly staged executable modes in the archive commit — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2750-2754
  With `core.fileMode=false`, a worktree can still stage an executable-bit change using `git update-index --chmod=+x`. The carry reads that index mode and sets it on disk, but `git add -A` records the new archive path as `100644`. I verified that ship exits successfully with the executable bit missing from the commit. Stage the selected mode explicitly at the archive path.