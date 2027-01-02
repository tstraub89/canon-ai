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
| 2027-01-01T18:48:33.917Z | plan-halt-on-spec-contradiction | implement | codex | gpt-6.2-sol | 0 | 1012.8s | 12248371 | ok | high | commands=71; empty=0; reasoning=13141 |
| 2027-01-01T18:51:05.527Z | plan-halt-on-spec-contradiction | code_review | claude:code-review-cold | opus | 0 | 142.7s | 1270148 | ok | high | commands=19; empty=0; reasoning=8607 |
| 2027-01-01T18:52:56.377Z | plan-halt-on-spec-contradiction | code_review | codex:code-review-cold | gpt-6.2-sol | 0 | 253.5s | - | ok | high | - |
| 2027-01-01T19:01:42.007Z | plan-halt-on-spec-contradiction | code_review | claude:code-review-anchored | opus | 0 | 779.2s | 1083611 | ok | high | commands=26; empty=0; reasoning=7051 |
| 2027-01-01T19:05:10.579Z | plan-halt-on-spec-contradiction | code_review | claude | opus | 0 | 208.6s | 1160239 | ok | high | commands=21; empty=0; reasoning=5484 |
| 2027-01-01T19:14:40.401Z | plan-halt-on-spec-contradiction | implement | codex | gpt-6.2-sol | 1 | 566.4s | 24767543 | ok | high | commands=26; empty=0; reasoning=22117 |
| 2027-01-01T19:19:03.421Z | plan-halt-on-spec-contradiction | code_review | codex:code-review-cold | gpt-6.2-sol | 1 | 253.7s | - | ok | high | - |
| 2027-01-01T19:20:50.527Z | plan-halt-on-spec-contradiction | code_review | claude:code-review-cold | opus | 1 | 360.8s | 1723902 | ok | high | commands=20; empty=0; reasoning=6659 |
| 2027-01-01T19:24:20.931Z | plan-halt-on-spec-contradiction | code_review | claude:code-review-anchored | opus | 1 | 571.2s | 1192931 | ok | high | commands=29; empty=0; reasoning=5470 |
| 2027-01-01T19:27:43.369Z | plan-halt-on-spec-contradiction | code_review | claude | opus | 1 | 202.4s | 1408725 | ok | high | commands=13; empty=0; reasoning=5642 |
| 2027-01-01T19:37:43.219Z | plan-halt-on-spec-contradiction | implement | codex | gpt-6.2-sol | 2 | 596.3s | 40501326 | ok | high | commands=31; empty=0; reasoning=31383 |
| 2027-01-01T19:40:49.615Z | plan-halt-on-spec-contradiction | code_review | claude:code-review-cold | opus | 2 | 176.4s | 1599741 | ok | high | commands=26; empty=0; reasoning=8524 |
| 2027-01-01T19:41:50.648Z | plan-halt-on-spec-contradiction | code_review | codex:code-review-cold | gpt-6.2-sol | 2 | 237.5s | - | ok | high | - |
| 2027-01-01T19:46:15.653Z | plan-halt-on-spec-contradiction | code_review | claude:code-review-anchored | opus | 2 | 502.5s | 1561450 | ok | high | commands=29; empty=0; reasoning=3999 |
| 2027-01-01T19:49:38.167Z | plan-halt-on-spec-contradiction | code_review | claude | opus | 2 | 202.5s | 1191224 | ok | high | commands=9; empty=0; reasoning=4085 |
| 2027-01-01T19:55:36.297Z | plan-halt-on-spec-contradiction | implement | codex | gpt-6.2-sol | 3 | 305.8s | - | failed | high | commands=19; empty=0; reasoning=- |
| 2027-01-01T22:02:31.888Z | plan-halt-on-spec-contradiction | implement | codex | gpt-6.2-sol | 3 | 531.4s | 61071004 | ok | high | commands=13; empty=0; reasoning=38977 |
| 2027-01-01T22:06:21.062Z | plan-halt-on-spec-contradiction | code_review | claude:code-review-cold | opus | 3 | 216.7s | 1593986 | ok | high | commands=21; empty=0; reasoning=6928 |
| 2027-01-01T22:07:11.433Z | plan-halt-on-spec-contradiction | code_review | codex:code-review-cold | gpt-6.2-sol | 3 | 267.1s | - | ok | high | - |
| 2027-01-01T22:13:50.341Z | plan-halt-on-spec-contradiction | code_review | claude:code-review-anchored | opus | 3 | 666.0s | 933620 | ok | high | commands=29; empty=0; reasoning=3447 |
| 2027-01-01T22:16:54.393Z | plan-halt-on-spec-contradiction | code_review | claude | opus | 3 | 184.0s | 1383085 | ok | high | commands=7; empty=0; reasoning=743 |
| 2027-01-01T22:19:55.157Z | plan-halt-on-spec-contradiction | qa | claude | claude-haiku-5-5 | 0 | 176.4s | 1669258 | ok | medium | commands=6; empty=0; reasoning=26533 |
