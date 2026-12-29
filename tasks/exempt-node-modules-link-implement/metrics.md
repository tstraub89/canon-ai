# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-29T23:32:33.854Z | exempt-node-modules-link-implement | spec_review | codex | gpt-6.2-sol | 0 | 163.0s | 1639947 | ok | high |
| 2026-12-29T23:35:58.668Z | exempt-node-modules-link-implement | spec | claude | opus | 0 | 204.7s | 1926376 | ok | high |
| 2026-12-29T23:37:40.090Z | exempt-node-modules-link-implement | spec_review | codex | gpt-6.2-sol | 1 | 101.3s | 2725164 | ok | high |
| 2026-12-29T23:39:19.802Z | exempt-node-modules-link-implement | spec | claude | opus | 0 | 99.6s | 1877177 | ok | high |
| 2026-12-29T23:41:10.972Z | exempt-node-modules-link-implement | spec_review | codex | gpt-6.2-sol | 2 | 111.1s | 4218846 | ok | high |
| 2026-12-29T23:44:17.179Z | exempt-node-modules-link-implement | spec_review | codex | gpt-6.2-sol | 0 | 59.1s | 5463645 | ok | high |
| 2026-12-29T23:49:19.637Z | exempt-node-modules-link-implement | plan | claude | opus | 0 | 290.1s | 6902267 | ok | high |
