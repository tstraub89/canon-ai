# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.
> Health: each non-interactive main agent session records `commands=<n>; empty=<n>; reasoning=<n>` for shell commands, commands empty after removing a shell wrapper such as `/bin/zsh -lc`, and reasoning tokens (`-` when unreported). Interactive sessions, Claude sub-agent rows and cold reviews record `-`. Older rows may have no Health cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort | Health |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-30T21:49:45.974Z | multi-slot-spec-review | spec_review | codex | gpt-6.2-sol | 0 | 190.5s | 1695047 | ok | high | commands=41; empty=0; reasoning=2677 |
| 2026-12-30T21:53:56.743Z | multi-slot-spec-review | spec | claude | opus | 0 | 250.7s | 2456646 | ok | high | commands=18; empty=0; reasoning=7003 |
| 2026-12-30T21:56:08.952Z | multi-slot-spec-review | spec_review | codex | gpt-6.2-sol | 1 | 132.1s | 4058226 | ok | high | commands=20; empty=0; reasoning=5171 |
| 2026-12-30T22:06:25.622Z | multi-slot-spec-review | plan | claude | opus | 0 | 590.3s | 15428888 | ok | high | commands=61; empty=0; reasoning=27714 |
