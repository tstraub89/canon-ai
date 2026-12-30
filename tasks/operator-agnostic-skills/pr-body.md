## Summary

- Moves the 11 canon-managed skills to `.agents/skills/`, which Codex, Antigravity and other agents discover natively. `.claude/skills/canon-*` is now a generated mirror, so Claude Code users keep working and `canon upgrade` refreshes it.
- Removes the Claude-only pieces from the skills: live-shell blocks, `AskUserQuestion`, `$ARGUMENTS`, and the hard stop when `spec-review-lens` is missing. `/canon-spec-review` now runs with read-only subagents, or one pass after another where there is no subagent tool.
- `canon init` points to `.agents/skills/canon-init/SKILL.md` and asks you to run `/canon-init` in your coding agent. The Claude-only allowlist and guard-hook steps in `canon-init` run only for Claude Code.
- `canon doctor` checks `.agents/skills/`, plus the `.claude/skills/` copies when Claude Code is in use. The discovery check reads the instruction file each agent loads: a standalone `CLAUDE.md` that doesn't mention canon now warns even if `AGENTS.md` does. The Claude settings checks run only when Claude is in use.
- Canon-ai's own `AGENTS.md` keeps the project overview, commands, conventions and boundaries. The operator norms and workflow moved to `docs/operator.md`, and `CLAUDE.md` is a one-line `@AGENTS.md` import. Headless runs load less.
- `scripts/docs-refs-check.mjs` allows `.agents`, and the sync script prints a notice whenever it regenerates a `.claude/skills/` mirror.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

- Judgment call: a standalone `CLAUDE.md` passes the discovery check only if it mentions canon. I didn't require `AGENTS.md` to mention canon too, because that would add a new warning for Claude-only repos that keep an unused `AGENTS.md`. Say if you want both files checked.
- Judgment call: `/canon-spec-review` no longer stops outside Claude Code. It runs the three passes with a subagent tool when one exists, and sequentially otherwise.
- Judgment call: the Claude settings checks in `canon doctor` also run when `.claude/settings.json` or `.claude/settings.local.json` exists, even under a provider that doesn't require Claude. Today every provider requires Claude, so the skip branch is covered only by unit tests.
- Judgment call: I kept the `allowed-tools` and `effort` keys in the skill frontmatter. Other agents ignore them, and Claude Code still uses them.
- Not yet run: the cross-agent check. Open the repo in Codex CLI or Antigravity, confirm the skills are discovered, and run `/canon-spec-review` on a spec.
