# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-24T05:31:19.787Z | block-no-change-implement | spec_review | codex | gpt-6.2-sol | 0 | 285.1s | 3334718 | ok | high |
| 2026-12-24T05:34:39.696Z | block-no-change-implement | spec | claude | opus | 0 | 199.8s | 2589851 | ok | high |
| 2026-12-24T05:37:26.455Z | block-no-change-implement | spec_review | codex | gpt-6.2-sol | 1 | 166.6s | 5263601 | ok | high |
| 2026-12-24T05:41:41.580Z | block-no-change-implement | spec | claude | opus | 0 | 255.0s | 2151038 | ok | high |
| 2026-12-24T05:44:16.974Z | block-no-change-implement | spec_review | codex | gpt-6.2-sol | 2 | 155.3s | 7120067 | ok | high |
| 2026-12-24T05:50:31.098Z | block-no-change-implement | spec_review | codex | gpt-6.2-sol | 0 | 115.8s | 9286253 | ok | high |
| 2026-12-24T06:03:52.242Z | block-no-change-implement | plan | claude | opus | 0 | 541.7s | 14305150 | ok | high |
