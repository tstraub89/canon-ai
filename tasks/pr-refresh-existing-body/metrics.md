# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-24T06:36:44.079Z | pr-refresh-existing-body | spec_review | codex | gpt-6-luna | 0 | 42.0s | 317230 | ok | high |
| 2026-12-24T06:46:47.353Z | pr-refresh-existing-body | plan | claude | sonnet | 0 | 55.3s | 990311 | ok | medium |
| 2026-12-24T06:50:21.865Z | pr-refresh-existing-body | implement | codex | gpt-6-luna | 0 | 212.3s | - | failed | high |
| 2026-12-24T07:35:16.990Z | pr-refresh-existing-body | implement | codex | gpt-6-luna | 0 | 261.1s | 2987337 | ok | high |
| 2026-12-24T07:35:47.698Z | pr-refresh-existing-body | implement | codex | gpt-6-luna | 0 | 29.0s | 3470232 | ok | high |
| 2026-12-24T07:38:23.935Z | pr-refresh-existing-body | code_review | codex | gpt-6-luna | 0 | 155.0s | - | ok | high |
| 2026-12-24T07:39:33.409Z | pr-refresh-existing-body | code_review | claude | sonnet | 0 | 69.4s | 920971 | ok | medium |
| 2026-12-24T07:39:33.413Z | pr-refresh-existing-body | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 21.7s | 537889 | ok | - |
| 2026-12-24T07:39:33.417Z | pr-refresh-existing-body | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 27.9s | 426483 | ok | - |
| 2026-12-24T07:41:03.990Z | pr-refresh-existing-body | qa | claude | claude-haiku-5-5 | 0 | 89.5s | 1269272 | ok | medium |
