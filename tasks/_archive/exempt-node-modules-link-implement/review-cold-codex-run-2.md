<!-- round=2 reviewed_sha=401f851ab466b44690ebb22cff7bb73a501b5f9c scope=full base=main reason="delicate" -->

The targeted suite had 524 passes and one skip; lint, type checking, template sync, and docs-reference checks also passed. A separate Git fixture reproduced an auto-commit dead end when a staged deletion and a recreated dependency link share a path.

Full review comments:

- [P2] Preserve staged deletions when a dependency link is recreated — /Users/tstraub/canon-ai/.canon/worktrees/exempt-node-modules-link-implement/src/orchestrator/main.ts:771-777
  If Git reports both `D  packages/x/node_modules` and `?? packages/x/node_modules` after canon recreates the workspace link, the handoff row describes a real staged deletion, not the untracked link. I reproduced both failures: keeping the row triggers this new abort, and removing it as instructed triggers the uncovered staged-files check. Keep the deletion covered by the handoff and exclude only the recreated link from staging. [AGENTS.md:72](AGENTS.md#L72)

- [P2] Carry the link exception into the bundled reroute prompt — /Users/tstraub/canon-ai/.canon/worktrees/exempt-node-modules-link-implement/docs/pipeline-orchestrator.md:638-638
  The guide now says to omit verified links, but `src/orchestrator/prompts/templates/implement-reroute.md:31` still tells the implementer to build the Changes table from `git status --porcelain` and says listed untracked files are committed. In a worktree where `node_modules/` leaves canon’s symlink visible, following that guidance can add a row that the new auto-commit guard rejects. State the same exception in the bundled prompt. [AGENTS.md:71](AGENTS.md#L71)

- [P3] Verify the filesystem entry Git actually reported — /Users/tstraub/canon-ai/.canon/worktrees/exempt-node-modules-link-implement/src/orchestrator/worktree.ts:352-357
  On filesystems that allow NFC and NFD spellings to coexist, a workspace’s verified link and a regular `node_modules` file in a differently spelled sibling can be distinct Git paths with the same normalized name. This code probes the configured workspace’s link rather than the reported entry, so implement accept can overlook the regular file; the normalized handoff lookup can also reject a row that names that file. Require both paths to identify the same filesystem entry before applying the exemption. [AGENTS.md:72](AGENTS.md#L72)