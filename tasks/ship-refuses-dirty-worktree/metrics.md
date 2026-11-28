# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex. Interactive-mode invocations are not tracked.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort |
|---|---|---|---|---|---|---|---|---|---|
| 2026-11-26T13:15:12.481Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 0 | 297.5s | 2839948 | ok | high |
| 2026-11-26T13:20:56.802Z | ship-refuses-dirty-worktree | spec | claude | opus | 0 | 344.2s | 2954215 | ok | high |
| 2026-11-26T13:24:41.815Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 1 | 224.9s | 4688857 | ok | high |
| 2026-11-26T13:26:13.819Z | ship-refuses-dirty-worktree | spec | claude | opus | 0 | 91.9s | 303413 | failed | high |
| 2026-11-26T16:17:27.126Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 2 | 152.0s | 6541807 | ok | high |
| 2026-11-26T21:38:16.849Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 3 | 173.1s | 8724007 | ok | high |
| 2026-11-27T00:18:26.751Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 4 | 103.6s | 10344198 | ok | high |
| 2026-11-28T01:36:28.250Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 0 | 199.3s | 13744519 | ok | high |
| 2026-11-28T01:44:57.912Z | ship-refuses-dirty-worktree | spec | claude | opus | 0 | 509.6s | 3031628 | ok | high |
| 2026-11-28T01:47:38.753Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 1 | 160.8s | 17187445 | ok | high |
| 2026-11-28T01:53:06.424Z | ship-refuses-dirty-worktree | spec | claude | opus | 0 | 327.6s | 1948079 | ok | high |
| 2026-11-28T01:55:28.442Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 2 | 142.0s | 19811598 | ok | high |
| 2026-11-28T02:12:07.145Z | ship-refuses-dirty-worktree | plan | claude | opus | 0 | 496.8s | 7203295 | ok | high |
