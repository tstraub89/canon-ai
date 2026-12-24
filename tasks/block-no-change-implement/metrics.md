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
| 2026-12-24T06:24:52.415Z | block-no-change-implement | implement | codex | gpt-6.2-sol | 0 | 1256.2s | 15402503 | ok | high |
| 2026-12-24T06:29:13.002Z | block-no-change-implement | code_review | codex | gpt-6.2-sol | 0 | 258.9s | - | ok | high |
| 2026-12-24T06:47:48.638Z | block-no-change-implement | code_review | claude | opus | 0 | 1115.6s | 1780569 | ok | high |
| 2026-12-24T06:47:48.645Z | block-no-change-implement | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 338.2s | 4344511 | ok | - |
| 2026-12-24T06:47:48.655Z | block-no-change-implement | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 968.2s | 10625203 | ok | - |
| 2026-12-24T06:50:22.396Z | block-no-change-implement | implement | codex | gpt-6.2-sol | 1 | 151.6s | - | failed | high |
| 2026-12-24T06:50:27.217Z | block-no-change-implement | code_review | codex | gpt-6.2-sol | 1 | 2.8s | - | failed | high |
| 2026-12-24T07:36:20.031Z | block-no-change-implement | code_review | codex | gpt-6.2-sol | 1 | 311.1s | - | ok | high |
| 2026-12-24T07:46:16.741Z | block-no-change-implement | code_review | claude | opus | 1 | 596.7s | 2772563 | ok | high |
| 2026-12-24T07:46:16.746Z | block-no-change-implement | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 341.0s | 4444208 | ok | - |
| 2026-12-24T07:46:16.750Z | block-no-change-implement | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 431.0s | 3264059 | ok | - |
| 2026-12-24T07:52:56.061Z | block-no-change-implement | implement | codex | gpt-6.2-sol | 2 | 398.5s | 25727323 | ok | high |
| 2026-12-24T07:57:37.489Z | block-no-change-implement | code_review | codex | gpt-6.2-sol | 2 | 279.7s | - | ok | high |
| 2026-12-24T08:07:27.703Z | block-no-change-implement | code_review | claude | opus | 2 | 590.2s | 1619481 | ok | high |
| 2026-12-24T08:07:27.710Z | block-no-change-implement | code_review | claude:code-review-cold | claude-opus-5-5 | 2 | 316.9s | 5063438 | ok | - |
| 2026-12-24T08:07:27.715Z | block-no-change-implement | code_review | claude:code-review-anchored | claude-opus-5-5 | 2 | 500.0s | 3125166 | ok | - |
| 2026-12-24T15:56:43.917Z | block-no-change-implement | spec_review | codex | gpt-6.2-sol | 0 | 173.2s | 1341600 | ok | high |
| 2026-12-24T15:59:06.198Z | block-no-change-implement | spec_review | codex | gpt-6.2-sol | 1 | 121.7s | 2622866 | ok | high |
| 2026-12-24T16:00:52.978Z | block-no-change-implement | spec_review | codex | gpt-6.2-sol | 2 | 81.4s | 4051795 | ok | high |
| 2026-12-24T16:13:06.117Z | block-no-change-implement | plan | claude | opus | 0 | 215.4s | 4218836 | ok | high |
| 2026-12-24T16:20:34.169Z | block-no-change-implement | implement | codex | gpt-6.2-sol | 0 | 444.9s | 34666491 | ok | high |
| 2026-12-24T16:24:34.002Z | block-no-change-implement | code_review | codex | gpt-6.2-sol | 0 | 238.2s | - | ok | high |
| 2026-12-24T16:37:19.429Z | block-no-change-implement | code_review | claude | opus | 0 | 765.4s | 2518621 | ok | high |
| 2026-12-24T16:37:19.437Z | block-no-change-implement | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 472.7s | 7536478 | ok | - |
| 2026-12-24T16:37:19.445Z | block-no-change-implement | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 588.2s | 11254390 | ok | - |
| 2026-12-24T16:38:50.577Z | block-no-change-implement | qa | claude | claude-haiku-5-5 | 0 | 90.4s | 1295671 | ok | medium |
