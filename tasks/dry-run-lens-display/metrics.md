# Workflow Metrics

**Review lenses.** The orchestrator also logs `<backend>:spec-review-lens` for configured spec-review lenses. The orchestrator logs `<backend>:code-review-anchored` and `<backend>:code-review-cold` as headless sessions with resolved effort and session health. Older rows with those labels may record Claude sub-agents. In the shared Health note below, “cold reviews” refers to the external Codex and Gemini review calls.

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.
> Health: each non-interactive main agent session records `commands=<n>; empty=<n>; reasoning=<n>` for shell commands, commands empty after removing a shell wrapper such as `/bin/zsh -lc`, and reasoning tokens (`-` when unreported). Interactive sessions, Claude sub-agent rows and cold reviews record `-`. Older rows may have no Health cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort | Health |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-31T07:03:10.057Z | dry-run-lens-display | spec_review | claude | sonnet | 0 | 31.0s | 828725 | ok | medium | commands=9; empty=0; reasoning=1401 |
| 2026-12-31T07:04:39.249Z | dry-run-lens-display | plan | agy | gemini-helium-medium | 0 | 49.6s | 91680 | ok | medium | commands=10; empty=0; reasoning=2983 |
| 2026-12-31T07:11:36.295Z | dry-run-lens-display | implement | claude | sonnet | 0 | 415.8s | 2518274 | ok | medium | commands=21; empty=0; reasoning=2373 |
| 2026-12-31T07:12:01.271Z | dry-run-lens-display | code_review | claude:code-review-cold | sonnet | 0 | 23.9s | 370595 | ok | medium | commands=4; empty=0; reasoning=1588 |
| 2026-12-31T07:13:04.864Z | dry-run-lens-display | code_review | agy:code-review-anchored | gemini-helium-high | 0 | 87.5s | 124510 | ok | high | commands=24; empty=0; reasoning=9315 |
| 2026-12-31T07:14:04.602Z | dry-run-lens-display | code_review | agy | gemini-helium-high | 0 | 59.7s | 99621 | ok | high | commands=4; empty=0; reasoning=9264 |
| 2026-12-31T07:14:29.713Z | dry-run-lens-display | implement | claude | sonnet | 1 | 24.5s | 1000014 | ok | medium | commands=5; empty=0; reasoning=448 |
| 2026-12-31T07:14:39.700Z | dry-run-lens-display | code_review | claude:code-review-cold | sonnet | 1 | 9.0s | 147826 | ok | medium | commands=1; empty=0; reasoning=100 |
| 2026-12-31T07:15:53.074Z | dry-run-lens-display | code_review | agy:code-review-anchored | gemini-helium-high | 1 | 82.4s | 106188 | ok | high | commands=15; empty=0; reasoning=9682 |
| 2026-12-31T07:16:19.446Z | dry-run-lens-display | code_review | agy | gemini-helium-high | 1 | 26.4s | 128109 | ok | high | commands=2; empty=0; reasoning=11465 |
| 2026-12-31T07:17:03.522Z | dry-run-lens-display | qa | agy | gemini-helium-medium | 0 | 43.5s | 90571 | ok | medium | commands=6; empty=0; reasoning=4324 |
