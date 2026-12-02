# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex. Interactive-mode invocations are not tracked.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-02T14:49:28.362Z | gemini-provider | spec_review | codex | gpt-6.2-sol | 0 | 269.3s | 2571419 | ok | high |
| 2026-12-02T14:55:29.393Z | gemini-provider | spec | claude | opus | 0 | 360.9s | 3665428 | ok | high |
| 2026-12-02T14:59:39.743Z | gemini-provider | spec_review | codex | gpt-6.2-sol | 1 | 250.2s | 5485459 | ok | high |
| 2026-12-02T15:08:30.325Z | gemini-provider | spec | claude | opus | 0 | 530.4s | 3944036 | ok | high |
| 2026-12-02T15:08:30.325Z | gemini-provider | spec | claude:web-fetch | claude-haiku-5-5 | 0 | 24.1s | - | ok | - |
| 2026-12-02T15:11:00.477Z | gemini-provider | spec_review | codex | gpt-6.2-sol | 2 | 150.0s | 7854250 | ok | high |
| 2026-12-02T15:15:16.514Z | gemini-provider | spec | claude | opus | 0 | 255.9s | 1917434 | ok | high |
| 2026-12-02T15:16:37.848Z | gemini-provider | spec_review | codex | gpt-6.2-sol | 3 | 81.2s | 10784362 | ok | high |
| 2026-12-02T15:46:28.222Z | gemini-provider | plan | claude | opus | 0 | 1011.0s | 16893984 | ok | high |
| 2026-12-02T16:10:42.316Z | gemini-provider | implement | codex | gpt-6.2-sol | 0 | 1450.0s | 17685595 | ok | high |
| 2026-12-02T16:16:07.219Z | gemini-provider | code_review | codex | gpt-6.2-sol | 0 | 322.6s | - | ok | high |
| 2026-12-02T16:31:18.284Z | gemini-provider | code_review | claude | opus | 0 | 911.0s | 2614790 | ok | high |
| 2026-12-02T16:31:18.294Z | gemini-provider | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 590.9s | 11655117 | ok | - |
| 2026-12-02T16:31:18.302Z | gemini-provider | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 606.8s | 15884703 | ok | - |
| 2026-12-02T16:36:43.196Z | gemini-provider | implement | codex | gpt-6.2-sol | 1 | 324.1s | 25361577 | ok | high |
| 2026-12-02T16:45:34.355Z | gemini-provider | code_review | codex | gpt-6.2-sol | 1 | 528.4s | - | ok | high |
| 2026-12-02T16:56:28.462Z | gemini-provider | code_review | claude | opus | 1 | 654.0s | 3804156 | ok | high |
| 2026-12-02T16:56:28.468Z | gemini-provider | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 359.1s | 4641309 | ok | - |
| 2026-12-02T16:56:28.477Z | gemini-provider | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 356.1s | 9653379 | ok | - |
| 2026-12-02T17:01:12.057Z | gemini-provider | implement | codex | gpt-6.2-sol | 2 | 282.8s | 33681118 | ok | high |
| 2026-12-02T17:06:30.529Z | gemini-provider | code_review | codex | gpt-6.2-sol | 2 | 312.6s | - | ok | high |
| 2026-12-02T17:19:56.029Z | gemini-provider | code_review | claude | opus | 2 | 805.4s | 3609088 | ok | high |
| 2026-12-02T17:19:56.036Z | gemini-provider | code_review | claude:code-review-cold | claude-opus-5-5 | 2 | 312.7s | 8533707 | ok | - |
| 2026-12-02T17:19:56.040Z | gemini-provider | code_review | claude:code-review-anchored | claude-opus-5-5 | 2 | 454.2s | 5319188 | ok | - |
| 2026-12-02T17:24:19.226Z | gemini-provider | implement | codex | gpt-6.2-sol | 3 | 262.5s | 38341705 | ok | high |
| 2026-12-02T17:31:04.741Z | gemini-provider | code_review | codex | gpt-6.2-sol | 3 | 402.8s | - | ok | high |
| 2026-12-02T17:41:36.757Z | gemini-provider | code_review | claude | opus | 3 | 631.9s | 2258276 | ok | high |
| 2026-12-02T17:41:36.763Z | gemini-provider | code_review | claude:code-review-anchored | claude-opus-5-5 | 3 | 344.8s | 5020361 | ok | - |
| 2026-12-02T17:41:36.769Z | gemini-provider | code_review | claude:code-review-cold | claude-opus-5-5 | 3 | 362.8s | 11742500 | ok | - |
| 2026-12-02T17:50:36.238Z | gemini-provider | qa | claude | claude-haiku-5-5 | 0 | 304.8s | 3413346 | ok | medium |
