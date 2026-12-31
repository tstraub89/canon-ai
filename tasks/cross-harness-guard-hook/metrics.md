# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.
> Health: each non-interactive main agent session records `commands=<n>; empty=<n>; reasoning=<n>` for shell commands, commands empty after removing a shell wrapper such as `/bin/zsh -lc`, and reasoning tokens (`-` when unreported). Interactive sessions, Claude sub-agent rows and cold reviews record `-`. Older rows may have no Health cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort | Health |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-31T02:43:33.564Z | cross-harness-guard-hook | spec_review | codex | gpt-6-luna | 0 | 48.9s | 353132 | ok | high | commands=6; empty=0; reasoning=513 |
| 2026-12-31T02:44:59.163Z | cross-harness-guard-hook | spec | claude | opus | 0 | 85.3s | 1206923 | ok | medium | commands=19; empty=0; reasoning=2195 |
| 2026-12-31T02:45:47.703Z | cross-harness-guard-hook | spec_review | codex | gpt-6-luna | 1 | 48.4s | 702004 | ok | high | commands=4; empty=0; reasoning=1897 |
| 2026-12-31T02:49:51.832Z | cross-harness-guard-hook | plan | claude | opus | 0 | 220.2s | 1906482 | ok | medium | commands=28; empty=0; reasoning=6122 |
