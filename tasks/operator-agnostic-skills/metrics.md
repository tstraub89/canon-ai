# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.
> Health: each non-interactive main agent session records `commands=<n>; empty=<n>; reasoning=<n>` for shell commands, commands empty after removing a shell wrapper such as `/bin/zsh -lc`, and reasoning tokens (`-` when unreported). Interactive sessions, Claude sub-agent rows and cold reviews record `-`. Older rows may have no Health cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort | Health |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-30T05:13:58.931Z | operator-agnostic-skills | spec_review | codex | gpt-6-luna | 0 | 65.4s | 562528 | ok | high | commands=7; empty=0; reasoning=1230 |
| 2026-12-30T05:14:45.050Z | operator-agnostic-skills | spec | claude | opus | 0 | 46.0s | 725176 | ok | medium | commands=7; empty=0; reasoning=1222 |
| 2026-12-30T05:15:38.631Z | operator-agnostic-skills | spec_review | codex | gpt-6-luna | 1 | 53.5s | 1081296 | ok | high | commands=3; empty=0; reasoning=2855 |
| 2026-12-30T05:23:36.234Z | operator-agnostic-skills | plan | claude | opus | 0 | 285.2s | 4499513 | ok | medium | commands=32; empty=0; reasoning=9936 |
