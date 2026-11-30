# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex. Interactive-mode invocations are not tracked.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort |
|---|---|---|---|---|---|---|---|---|---|
| 2026-11-29T22:51:58.475Z | codex-sandbox-linux-sockets | spec_review | codex | gpt-6-luna | 0 | 75.8s | 569647 | ok | high |
| 2026-11-30T01:03:46.815Z | codex-sandbox-linux-sockets | plan | claude | sonnet | 0 | 56.9s | 602009 | ok | medium |
| 2026-11-30T01:19:07.776Z | codex-sandbox-linux-sockets | implement | codex | gpt-6-luna | 0 | 916.5s | 6370960 | ok | high |
| 2026-11-30T01:19:48.288Z | codex-sandbox-linux-sockets | code_review | codex | gpt-6-luna | 0 | 39.3s | - | ok | high |
| 2026-11-30T01:20:51.273Z | codex-sandbox-linux-sockets | code_review | claude | sonnet | 0 | 63.0s | 706925 | ok | medium |
| 2026-11-30T01:20:51.277Z | codex-sandbox-linux-sockets | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 18.2s | 278512 | ok | - |
| 2026-11-30T01:20:51.281Z | codex-sandbox-linux-sockets | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 27.4s | 360984 | ok | - |
| 2026-11-30T01:23:43.435Z | codex-sandbox-linux-sockets | implement | codex | gpt-6-luna | 1 | 171.6s | 8785679 | ok | high |
| 2026-11-30T01:24:17.693Z | codex-sandbox-linux-sockets | code_review | codex | gpt-6-luna | 1 | 33.1s | - | ok | high |
| 2026-11-30T01:24:57.149Z | codex-sandbox-linux-sockets | code_review | claude | sonnet | 1 | 39.5s | 435393 | ok | medium |
| 2026-11-30T01:24:57.151Z | codex-sandbox-linux-sockets | code_review | claude:code-review-cold | claude-sonnet-5-5 | 1 | 8.8s | 87262 | ok | - |
| 2026-11-30T01:24:57.154Z | codex-sandbox-linux-sockets | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 1 | 17.8s | 273193 | ok | - |
| 2026-11-30T01:26:23.032Z | codex-sandbox-linux-sockets | qa | claude | claude-haiku-5-5 | 0 | 85.4s | 991328 | ok | medium |
| 2026-11-30T03:12:27.366Z | codex-sandbox-linux-sockets | spec_review | codex | gpt-6-luna | 0 | 74.9s | 223534 | ok | high |
| 2026-11-30T03:13:55.374Z | codex-sandbox-linux-sockets | spec_review | codex | gpt-6-luna | 1 | 50.2s | 498584 | ok | high |
| 2026-11-30T03:14:39.936Z | codex-sandbox-linux-sockets | plan | claude | sonnet | 0 | 44.5s | 509245 | ok | medium |
| 2026-11-30T03:22:38.497Z | codex-sandbox-linux-sockets | implement | codex | gpt-6-luna | 0 | 477.2s | 14420292 | ok | high |
| 2026-11-30T03:23:24.436Z | codex-sandbox-linux-sockets | code_review | codex | gpt-6-luna | 0 | 44.8s | - | ok | high |
| 2026-11-30T03:24:36.741Z | codex-sandbox-linux-sockets | code_review | claude | sonnet | 0 | 72.3s | 545048 | ok | medium |
| 2026-11-30T03:24:36.744Z | codex-sandbox-linux-sockets | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 16.7s | 140987 | ok | - |
| 2026-11-30T03:24:36.747Z | codex-sandbox-linux-sockets | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 34.4s | 247862 | ok | - |
| 2026-11-30T03:27:52.617Z | codex-sandbox-linux-sockets | qa | claude | claude-haiku-5-5 | 0 | 195.3s | 1403693 | ok | medium |
