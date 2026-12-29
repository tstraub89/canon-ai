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
| 2026-12-29T02:28:22.948Z | codex-failure-reason | implement | codex | gpt-6.2-sol | 0 | 804.5s | 6873702 | ok | high |
| 2026-12-29T02:31:52.240Z | codex-failure-reason | code_review | codex | gpt-6.2-sol | 0 | 207.9s | - | ok | high |
| 2026-12-29T02:40:22.162Z | codex-failure-reason | code_review | claude | opus | 0 | 509.9s | 1565504 | ok | high |
| 2026-12-29T02:40:22.170Z | codex-failure-reason | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 329.0s | 5193824 | ok | - |
| 2026-12-29T02:40:22.176Z | codex-failure-reason | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 396.4s | 6043282 | ok | - |
| 2026-12-29T02:47:18.815Z | codex-failure-reason | implement | codex | gpt-6.2-sol | 1 | 415.8s | 15292760 | ok | high |
| 2026-12-29T02:50:27.132Z | codex-failure-reason | code_review | codex | gpt-6.2-sol | 1 | 186.8s | - | ok | high |
| 2026-12-29T02:59:27.737Z | codex-failure-reason | code_review | claude | opus | 1 | 540.6s | 1884811 | ok | high |
| 2026-12-29T02:59:27.747Z | codex-failure-reason | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 311.0s | 4833976 | ok | - |
| 2026-12-29T02:59:27.754Z | codex-failure-reason | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 419.8s | 5786131 | ok | - |
| 2026-12-29T03:06:11.913Z | codex-failure-reason | implement | codex | gpt-6.2-sol | 2 | 403.3s | 22641627 | ok | high |
| 2026-12-29T03:09:17.640Z | codex-failure-reason | code_review | codex | gpt-6.2-sol | 2 | 184.0s | - | failed | high |
| 2026-12-29T03:17:06.110Z | codex-failure-reason | code_review | codex | gpt-6.2-sol | 2 | 286.9s | - | ok | high |
| 2026-12-29T03:27:16.262Z | codex-failure-reason | code_review | claude | opus | 2 | 610.1s | 1871585 | ok | high |
| 2026-12-29T03:27:16.271Z | codex-failure-reason | code_review | claude:code-review-anchored | claude-opus-5-5 | 2 | 340.5s | 5201637 | ok | - |
| 2026-12-29T03:27:16.278Z | codex-failure-reason | code_review | claude:code-review-cold | claude-opus-5-5 | 2 | 497.3s | 7167859 | ok | - |
| 2026-12-29T15:53:03.757Z | codex-failure-reason | implement | codex | gpt-6.2-sol | 3 | 313.8s | 32991483 | ok | high |
| 2026-12-29T15:57:15.319Z | codex-failure-reason | code_review | codex | gpt-6.2-sol | 3 | 250.0s | - | ok | high |
| 2026-12-29T16:08:00.734Z | codex-failure-reason | code_review | claude | opus | 3 | 645.4s | 1926803 | ok | high |
| 2026-12-29T16:08:00.742Z | codex-failure-reason | code_review | claude:code-review-anchored | claude-opus-5-5 | 3 | 290.0s | 4225619 | ok | - |
| 2026-12-29T16:08:00.748Z | codex-failure-reason | code_review | claude:code-review-cold | claude-opus-5-5 | 3 | 528.7s | 6194338 | ok | - |
| 2026-12-29T16:25:01.041Z | codex-failure-reason | implement | codex | gpt-6.2-sol | 4 | 735.6s | 56033585 | ok | high |
| 2026-12-29T16:28:44.089Z | codex-failure-reason | code_review | codex | gpt-6.2-sol | 4 | 221.4s | - | ok | high |
| 2026-12-29T16:37:24.751Z | codex-failure-reason | code_review | claude | opus | 4 | 520.6s | 1875825 | ok | high |
| 2026-12-29T16:37:24.759Z | codex-failure-reason | code_review | claude:code-review-anchored | claude-opus-5-5 | 4 | 314.8s | 2931168 | ok | - |
| 2026-12-29T16:37:24.765Z | codex-failure-reason | code_review | claude:code-review-cold | claude-opus-5-5 | 4 | 382.2s | 4746676 | ok | - |
| 2026-12-29T16:39:19.579Z | codex-failure-reason | qa | claude | claude-haiku-5-5 | 0 | 114.0s | 1606176 | ok | medium |
