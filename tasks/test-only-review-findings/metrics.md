# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-29T02:20:47.197Z | test-only-review-findings | spec_review | codex | gpt-6-luna | 0 | 77.2s | 585022 | ok | high |
| 2026-12-29T02:20:48.476Z | test-only-review-findings | plan | claude | opus | 0 | 1.3s | - | failed | medium |
| 2026-12-29T02:25:18.517Z | test-only-review-findings | plan | claude | opus | 0 | 208.2s | 2263061 | ok | medium |
| 2026-12-29T03:03:08.768Z | test-only-review-findings | implement | codex | gpt-6-luna | 0 | 2265.7s | 23624696 | ok | high |
| 2026-12-29T03:09:24.099Z | test-only-review-findings | implement | codex | gpt-6-luna | 0 | 367.8s | - | failed | high |
| 2026-12-29T03:09:31.902Z | test-only-review-findings | code_review | codex | gpt-6-luna | 0 | 2.1s | - | failed | high |
| 2026-12-29T03:14:39.433Z | test-only-review-findings | code_review | codex | gpt-6-luna | 0 | 57.0s | - | ok | high |
| 2026-12-29T03:20:26.229Z | test-only-review-findings | code_review | claude | opus | 0 | 346.7s | 1182164 | ok | medium |
| 2026-12-29T03:20:26.235Z | test-only-review-findings | code_review | claude:code-review-cold | claude-opus-5-6 | 0 | 109.1s | 673961 | ok | - |
