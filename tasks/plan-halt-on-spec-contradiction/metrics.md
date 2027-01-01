# Workflow Metrics

**Review lenses.** The orchestrator also logs `<backend>:spec-review-lens` for configured spec-review lenses. The orchestrator logs `<backend>:code-review-anchored` and `<backend>:code-review-cold` as headless sessions with resolved effort and session health. Older rows with those labels may record Claude sub-agents. In the shared Health note below, “cold reviews” refers to the external Codex and Gemini review calls.

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.
> Health: each non-interactive main agent session records `commands=<n>; empty=<n>; reasoning=<n>` for shell commands, commands empty after removing a shell wrapper such as `/bin/zsh -lc`, and reasoning tokens (`-` when unreported). Interactive sessions, Claude sub-agent rows and cold reviews record `-`. Older rows may have no Health cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort | Health |
|---|---|---|---|---|---|---|---|---|---|---|
| 2027-01-01T16:53:14.021Z | plan-halt-on-spec-contradiction | spec_review | agy | gemini-4-neon-high | 0 | 287.3s | 335333 | ok | high | commands=20; empty=0; reasoning=30860 |
| 2027-01-01T16:57:31.146Z | plan-halt-on-spec-contradiction | plan | claude | opus | 0 | 3.3s | - | failed | high | commands=0; empty=0; reasoning=0 |
| 2027-01-01T18:31:31.677Z | plan-halt-on-spec-contradiction | plan | claude | opus | 0 | 472.2s | 3996261 | ok | high | commands=42; empty=0; reasoning=23449 |
