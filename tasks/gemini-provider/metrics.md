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
