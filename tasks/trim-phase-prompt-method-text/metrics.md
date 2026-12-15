# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-15T02:38:04.930Z | trim-phase-prompt-method-text | spec_review | codex | gpt-6-luna | 0 | 101.9s | 393419 | ok | high |
| 2026-12-15T02:38:49.918Z | trim-phase-prompt-method-text | spec | claude | sonnet | 0 | 44.8s | 976790 | ok | medium |
| 2026-12-15T02:40:21.303Z | trim-phase-prompt-method-text | spec_review | codex | gpt-6-luna | 1 | 91.3s | 921257 | ok | high |
| 2026-12-15T19:00:45.389Z | trim-phase-prompt-method-text | plan | claude | sonnet | 0 | 80.6s | 1646648 | ok | medium |
