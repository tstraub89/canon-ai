# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex. Interactive-mode invocations are not tracked.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-01T05:43:59.865Z | worktree-own-node-modules | spec_review | codex | gpt-6.2-sol | 0 | 186.9s | 1011823 | ok | high |
| 2026-12-01T05:58:31.457Z | worktree-own-node-modules | spec | claude | opus | 0 | 871.5s | 4340873 | ok | high |
| 2026-12-01T06:00:48.533Z | worktree-own-node-modules | spec_review | codex | gpt-6.2-sol | 1 | 137.0s | 1840772 | ok | high |
| 2026-12-01T06:14:19.041Z | worktree-own-node-modules | spec | claude | opus | 0 | 810.3s | 3773134 | ok | high |
| 2026-12-01T06:16:38.889Z | worktree-own-node-modules | spec_review | codex | gpt-6.2-sol | 2 | 139.7s | 3096516 | ok | high |
| 2026-12-01T06:20:20.143Z | worktree-own-node-modules | spec_review | codex | gpt-6.2-sol | 0 | 63.7s | 4164790 | ok | high |
| 2026-12-01T06:42:46.528Z | worktree-own-node-modules | plan | claude | opus | 0 | 1005.8s | 7274451 | ok | high |
