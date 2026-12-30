<!-- round=1 reviewed_sha=414453196f324c88bfcef4d4944cf4e6ced20bb5 scope=full base=main reason="Round 1 (initial review)" -->

The workspace alias case lets a link canon created satisfy the implement change check and bypass the new auto-commit safeguard. The 60 focused tests, type check, lint, template sync check, and docs reference check passed, but the alias failure was reproduced separately.

Full review comments:

- [P2] Check every workspace that resolves to the link destination — /Users/tstraub/canon-ai/.canon/worktrees/exempt-node-modules-link-implement/src/orchestrator/worktree.ts:354-358
  If `packages/a` resolves to `packages/b` in the task worktree, and only `b` has a dependency install in the main checkout, `ensureWorktree()` creates `packages/b/node_modules` from `b`. The verifier stops at `a` and returns `null` when its source is missing, without checking `b`. I reproduced the link counting as the only implement change and then being committed as a symlink when listed in the handoff. Continue checking matching workspaces until one verifies the target. [AGENTS.md:72](AGENTS.md#L72)

- [P2] Tell rerouted implementers to leave verified links out of handoffs — /Users/tstraub/canon-ai/.canon/worktrees/exempt-node-modules-link-implement/docs/pipeline-orchestrator.md:454-454
  The reroute prompt (`src/orchestrator/prompts/templates/implement-reroute.md:31`) and Human Reroute guide (`docs/pipeline-orchestrator.md:638` and its template mirror) still say an omitted untracked file will be rejected at QA. For a verified link visible in `git status`, the opposite is true: leaving it unlisted is correct, while adding it now aborts auto-commit. State this exception in the reroute instructions so implementers don't list or remove the link. [AGENTS.md:71](AGENTS.md#L71)

- [P3] Verify the actual status path before exempting it — /Users/tstraub/canon-ai/.canon/worktrees/exempt-node-modules-link-implement/src/orchestrator/worktree.ts:353-358
  On filesystems that allow distinct NFC and NFD directory names, a real untracked `node_modules` file in one directory can normalize to the same path as a verified link in the other. The verifier probes the configured workspace destination rather than the path Git reported, so implement accept can hide the real file; the normalized lookup in `autoCommitCode()` can also reject a handoff that correctly lists it. Match filesystem entries rather than normalized spellings alone. [AGENTS.md:72](AGENTS.md#L72)