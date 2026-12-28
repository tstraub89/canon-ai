## Summary

- Implement now blocks when a non-revision session changes none of a task's Affected Files. A first pass needs a change for every gated task. A reroute needs one gated task to change, so a sibling that needs no edits isn't blocked. The block exits 2, clears the stored implementer session, and leaves the worktree alone. The reason names what changed and what didn't, shows the exit code, points to Blockers in `handoff.md`, and prints the re-run and accept commands.
- The manifest check now runs before any scaffold commit or branch creation. After branch setup, one snapshot of status and manifest decides the pass kind, exemptions, and gate eligibility, so a `worktree: false` branch switch can't leave decisions based on the old checkout.
- Metrics gain a Health column for non-interactive Codex, Claude, and agy sessions: commands, empty commands, and reasoning tokens. Nothing blocks on it. Existing rows are kept as they are, and `canon upgrade` widens the shared log header.
- `canon task accept <id> implement` without `--force` now works in a linked worktree whose only uncommitted files are tracked task artifacts. Its dirty-tree check read `git status` after trimming, which dropped the leading space on the first line and refused the task's own status file.

Closes #231. Closes #213. Closes #235. Follow-up: #236.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

- The block only sees Affected Files, so a session that edits one listed file still passes. Health counts are recorded but not used. Both are deliberate until real runs give a baseline.
- Accept's dirty-tree check now reads raw porcelain output. Its other callers still use the trimmed helper.
- Judgment calls not confirmed in spec review:
  - A reroute change set counts uncommitted and untracked files plus commits made during that session. Comparing file contents before and after the session was the alternative.
  - On a first pass, every gated task in a bundle must change. The alternative was one change anywhere in the bundle.
  - All three providers are gated, because the gate reads git and not the agent's stream. Codex-only was the alternative.
  - A non-zero exit from an interactive session is gated too, once the backend returns. The alternative was to gate only clean non-interactive exits.
  - If git can't compute the change set, the gate warns and continues rather than blocking.
  - Claude sub-agent commands are left out of the session's Health counts, matching how their tokens are kept separate.
  - Health is one column with named counts, not three numeric columns.
  - An interrupted reroute that committed and then resumed counts only its own session's commits.
  - `--force` appears in the printed re-run command only when the re-run would otherwise stop before an implementer starts.
  - Accept's fix reads untrimmed output in its dirty-tree check only. The shared `git()` helper still trims.
  - A `worktree: false` task checks its manifest in the starting checkout and again after the branch switch, and either check can block.
