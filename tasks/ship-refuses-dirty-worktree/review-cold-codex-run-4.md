<!-- round=2 reviewed_sha=7252191386c6407ec96668c39a1febe93ebc0768 scope=full base=main reason="delicate" -->

The 249 focused tests passed, but additional real-worktree checks reproduced successful ships that dropped task edits and a failed carry that partially modified the main checkout. Those outcomes violate the patch's preservation and conflict guarantees.

Full review comments:

- [P2] Check for index flags before treating the worktree as clean — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:3013-3018
  If `handoff.md` is marked `assume-unchanged`, `git status` omits it even after the operator changes a `human_pending` row to `Pass`. The gate reads the edited file, but this loop never selects the task for carry. In a real-worktree fixture, `--ship` exited successfully, deleted the worktree, and archived the original `human_pending` row. Check for flags that hide changes before deciding which tasks to carry, and either inspect those paths directly or refuse with instructions to clear the flags.

- [P2] Detect blocked parent directories before applying the carry — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2711-2716
  If the main checkout has an ignored file at `tasks/<id>/artifact` and the worktree adds `artifact/evidence.md`, the planner skips the destination because its parent is not a directory. The apply step then performs other planned deletions before failing on that parent. I reproduced a failed ship that deleted an unrelated tracked task file from the main checkout before reporting the obstruction. Detect parent files and symlinks that are not scheduled for removal during planning, so conflicts stop the carry before any files change ([task spec](tasks/ship-refuses-dirty-worktree/spec.md#L64-L65)).

- [P2] Preserve or reject non-UTF-8 filenames before teardown — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2505-2508
  On Linux, Git can report a task filename containing bytes that are not valid UTF-8. `gitSafeAtRaw` decodes those bytes with replacement characters, so the carry looks up a different filename and treats the real file as absent. A fixture with one such untracked task file reported success, removed the worktree, and omitted the file from the archive. Preserve path bytes or reject undecodable paths before proceeding, as required for a destructive safety probe ([docs/patterns.md](docs/patterns.md#L249-L251)).

- [P2] Document the ship-time exception to worktree-only task state — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/docs/pipeline-orchestrator.md:612-612
  The new carry writes task artifacts into the supervising checkout before teardown, but `docs/decisions.md:71` still prohibits all post-plan mirrors and names only the post-teardown archive move as a ship operation that uses the supervising checkout. Update that decision to distinguish the one-time carry from ongoing mirroring, as required for contradictory contract restatements ([AGENTS.md](AGENTS.md#L66)).

- [P3] Split the ship worktree tests across CI shards — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/tests/run-task-ship-worktree-state.test.ts:62-65
  This single file contains 94 tests and took about 51 seconds on its own and 58 seconds alongside the related suites, despite running four cases concurrently. CI shards by file, so the suite cannot be distributed further and leaves little headroom on slower runners. Split refusal, carry, and recovery cases into separate files with shared fixture setup, per the repository's test runtime rule ([docs/patterns.md](docs/patterns.md#L110-L114)).