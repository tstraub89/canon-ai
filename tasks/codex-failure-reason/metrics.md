# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-29T01:58:58.324Z | codex-failure-reason | spec_review | codex | gpt-6.2-sol | 0 | 225.2s | 2509414 | ok | high |
| 2026-12-29T02:01:03.713Z | codex-failure-reason | spec | claude | opus | 0 | 125.2s | 1787174 | ok | high |
| 2026-12-29T02:02:53.985Z | codex-failure-reason | spec_review | codex | gpt-6.2-sol | 1 | 110.1s | 3923187 | ok | high |
| 2026-12-29T02:04:25.727Z | codex-failure-reason | spec | claude | opus | 0 | 91.6s | 1156019 | ok | high |
| 2026-12-29T02:05:32.980Z | codex-failure-reason | spec_review | codex | gpt-6.2-sol | 2 | 67.1s | 5168822 | ok | high |
| 2026-12-29T02:14:55.326Z | codex-failure-reason | plan | claude | opus | 0 | 496.9s | 8686757 | ok | high |
