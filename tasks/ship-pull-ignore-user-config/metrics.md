# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-15T23:57:25.229Z | ship-pull-ignore-user-config | spec_review | codex | gpt-6-luna | 0 | 78.9s | 417926 | ok | high |
| 2026-12-16T02:53:36.718Z | ship-pull-ignore-user-config | plan | claude | sonnet | 0 | 75.1s | 1005203 | ok | medium |
| 2026-12-16T03:01:51.751Z | ship-pull-ignore-user-config | implement | codex | gpt-6-luna | 0 | 493.3s | 5114500 | ok | high |
| 2026-12-16T03:06:47.151Z | ship-pull-ignore-user-config | implement | codex | gpt-6-luna | 0 | 293.3s | 8138367 | ok | high |
| 2026-12-16T03:07:39.617Z | ship-pull-ignore-user-config | code_review | codex | gpt-6-luna | 0 | 51.1s | - | ok | high |
| 2026-12-16T03:08:29.989Z | ship-pull-ignore-user-config | code_review | claude | sonnet | 0 | 50.3s | 453961 | ok | medium |
| 2026-12-16T03:08:29.993Z | ship-pull-ignore-user-config | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 18.0s | 327988 | ok | - |
| 2026-12-16T03:08:29.997Z | ship-pull-ignore-user-config | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 22.6s | 357326 | ok | - |
| 2026-12-16T03:09:36.182Z | ship-pull-ignore-user-config | qa | claude | claude-haiku-5-5 | 0 | 65.4s | 1167267 | ok | medium |
| 2026-12-16T04:02:04.091Z | ship-pull-ignore-user-config | spec_review | codex | gpt-6-luna | 0 | 60.7s | 224842 | ok | high |
| 2026-12-16T04:03:51.055Z | ship-pull-ignore-user-config | spec_review | codex | gpt-6-luna | 1 | 72.1s | 551087 | ok | high |
| 2026-12-16T04:05:00.231Z | ship-pull-ignore-user-config | spec_review | codex | gpt-6-luna | 2 | 49.3s | 819365 | ok | high |
| 2026-12-16T04:06:32.585Z | ship-pull-ignore-user-config | spec_review | codex | gpt-6-luna | 3 | 71.5s | 1135113 | ok | high |
| 2026-12-16T04:07:17.819Z | ship-pull-ignore-user-config | spec_review | codex | gpt-6-luna | 4 | 33.9s | 1569862 | ok | high |
| 2026-12-16T04:08:07.900Z | ship-pull-ignore-user-config | plan | claude | sonnet | 0 | 50.1s | 827596 | ok | medium |
| 2026-12-16T04:33:09.741Z | ship-pull-ignore-user-config | implement | codex | gpt-6-luna | 0 | 1500.5s | 22929346 | ok | high |
| 2026-12-16T04:33:56.473Z | ship-pull-ignore-user-config | code_review | codex | gpt-6-luna | 0 | 45.2s | - | ok | high |
| 2026-12-16T04:35:41.220Z | ship-pull-ignore-user-config | code_review | claude | sonnet | 0 | 104.7s | 1063741 | ok | medium |
| 2026-12-16T04:35:41.224Z | ship-pull-ignore-user-config | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 31.3s | 490917 | ok | - |
| 2026-12-16T04:35:41.228Z | ship-pull-ignore-user-config | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 44.0s | 699091 | ok | - |
| 2026-12-16T04:37:20.985Z | ship-pull-ignore-user-config | qa | claude | claude-haiku-5-5 | 0 | 99.0s | 1603393 | ok | medium |
