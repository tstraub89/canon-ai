## Summary

- Implement no longer treats canon's own `node_modules` link as the implementer's change. In a repo whose `.gitignore` ends the dependencies rule with a slash, git lists that link as untracked. The change gate could then pass a session that changed nothing, and accept refused without `--force`.
- The shared link rule now lives in `src/orchestrator/worktree.ts`. The change gate and its block message, the code-review revision check, `canon task accept <id> implement`, the operator-accept predicate and the auto-commit checks all ignore only canon's verified link. Everything else still counts.
- Auto-commit refuses a handoff row that names canon's link. It stops before staging, names the row and asks for the row to be removed. Rows for real files still commit.
- Workspaces that alias to another workspace are now verified correctly. The verifier keeps looking past a failed probe.
- The reroute prompt and the pipeline, pattern, architecture and recovery docs (with their mirrors) describe the exemption and the listed-link recovery.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

- Judgment calls, each made without an explicit go-ahead in spec review:
  - Accept with only the link dirty and an empty committed diff still needs `--force`. The block message now prints it. I did not let accept pass without it, because the empty-diff refusal is a separate guard.
  - A root `node_modules` symlink in a `worktree: false` run is exempt, as the existing gates already treat it. Limiting the rule to task worktrees would have changed the QA-end behavior a test pins.
  - The new call sites print no workspace lookup warnings. Worktree setup already reports them, and repeating them inside a block message or accept error hides the real cause.
  - Non-exempt `node_modules` entries under `tasks/` still count as not meaningful for the revision check. The task left that classifier alone.
- Known gap: if a branch already tracks a `node_modules` link and that link is removed with `git rm --cached`, the path shows as both a staged deletion and an untracked link. Listing it in the handoff hits the new abort, and the printed fix is to commit by hand and run accept. Auto-commit cannot finish that case on its own yet.
- Manual check still to run: the five-step human test plan in `tasks/exempt-node-modules-link-implement/spec.md`, against a real project.
