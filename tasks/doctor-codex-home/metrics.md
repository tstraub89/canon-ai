# Workflow Metrics

**Review lenses.** The orchestrator also logs `<backend>:spec-review-lens` for configured spec-review lenses. The orchestrator logs `<backend>:code-review-anchored` and `<backend>:code-review-cold` as headless sessions with resolved effort and session health. Older rows with those labels may record Claude sub-agents. In the shared Health note below, “cold reviews” refers to the external Codex and Gemini review calls.

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.
> Health: each non-interactive main agent session records `commands=<n>; empty=<n>; reasoning=<n>` for shell commands, commands empty after removing a shell wrapper such as `/bin/zsh -lc`, and reasoning tokens (`-` when unreported). Interactive sessions, Claude sub-agent rows and cold reviews record `-`. Older rows may have no Health cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort | Health |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-31T06:10:03.386Z | doctor-codex-home | spec_review | claude:spec-review-lens | sonnet | 0 | 29.7s | 576340 | ok | medium | commands=6; empty=0; reasoning=1922 |
| 2026-12-31T06:10:19.683Z | doctor-codex-home | spec_review | codex:spec-review-lens | gpt-6-luna | 0 | 46.0s | 126487 | ok | high | commands=2; empty=0; reasoning=1615 |
| 2026-12-31T06:11:00.045Z | doctor-codex-home | spec_review | codex | gpt-6-luna | 0 | 40.3s | 129486 | ok | high | commands=3; empty=0; reasoning=747 |
| 2026-12-31T06:12:09.873Z | doctor-codex-home | plan | agy | gemini-helium-medium | 0 | 41.4s | 78774 | ok | medium | commands=3; empty=0; reasoning=2045 |
| 2026-12-31T06:28:07.766Z | doctor-codex-home | implement | codex | gpt-6-luna | 0 | 504.8s | 4329511 | ok | high | commands=30; empty=0; reasoning=6075 |
| 2026-12-31T06:30:49.958Z | doctor-codex-home | code_review | codex:code-review-cold | gpt-6-luna | 0 | 21.8s | - | ok | high | - |
| 2026-12-31T06:34:00.755Z | doctor-codex-home | code_review | agy:code-review-anchored | gemini-helium-high | 0 | 212.6s | 160023 | ok | high | commands=14; empty=0; reasoning=16734 |
| 2026-12-31T06:35:12.467Z | doctor-codex-home | code_review | agy | gemini-helium-high | 0 | 71.7s | 109629 | ok | high | commands=4; empty=0; reasoning=9576 |
| 2026-12-31T06:37:56.112Z | doctor-codex-home | implement | codex | gpt-6-luna | 1 | 163.1s | 7462368 | ok | high | commands=10; empty=0; reasoning=13222 |
| 2026-12-31T06:38:39.886Z | doctor-codex-home | code_review | codex:code-review-cold | gpt-6-luna | 1 | 42.8s | - | ok | high | - |
| 2026-12-31T06:39:02.537Z | doctor-codex-home | code_review | agy:code-review-anchored | gemini-helium-high | 1 | 65.4s | 89146 | ok | high | commands=9; empty=0; reasoning=11010 |
| 2026-12-31T06:39:30.337Z | doctor-codex-home | code_review | agy | gemini-helium-high | 1 | 27.8s | 136300 | ok | high | commands=2; empty=0; reasoning=12574 |
| 2026-12-31T06:40:31.627Z | doctor-codex-home | qa | agy | gemini-helium-medium | 0 | 60.7s | 93198 | ok | medium | commands=5; empty=0; reasoning=4090 |
