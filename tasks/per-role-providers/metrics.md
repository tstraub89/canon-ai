# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.
> Health: each non-interactive main agent session records `commands=<n>; empty=<n>; reasoning=<n>` for shell commands, commands empty after removing a shell wrapper such as `/bin/zsh -lc`, and reasoning tokens (`-` when unreported). Interactive sessions, Claude sub-agent rows and cold reviews record `-`. Older rows may have no Health cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort | Health |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-30T13:49:28.523Z | per-role-providers | spec_review | codex | gpt-6.2-sol | 0 | 251.4s | 3459312 | ok | high | commands=49; empty=0; reasoning=3467 |
| 2026-12-30T13:55:48.675Z | per-role-providers | spec | claude | opus | 0 | 380.1s | 7227430 | ok | high | commands=35; empty=0; reasoning=13591 |
| 2026-12-30T13:59:15.293Z | per-role-providers | spec_review | codex | gpt-6.2-sol | 1 | 206.5s | 6605462 | ok | high | commands=25; empty=0; reasoning=7485 |
| 2026-12-30T14:01:59.487Z | per-role-providers | spec | claude | opus | 0 | 164.1s | 1916295 | ok | high | commands=14; empty=0; reasoning=5105 |
| 2026-12-30T14:05:30.461Z | per-role-providers | spec_review | codex | gpt-6.2-sol | 2 | 210.9s | 9996717 | ok | high | commands=17; empty=0; reasoning=13252 |
| 2026-12-30T14:07:14.785Z | per-role-providers | spec | claude | opus | 0 | 104.2s | 2087818 | ok | high | commands=15; empty=0; reasoning=5137 |
| 2026-12-30T14:08:19.905Z | per-role-providers | spec_review | codex | gpt-6.2-sol | 3 | 65.0s | 12287112 | ok | high | commands=10; empty=0; reasoning=14044 |
| 2026-12-30T14:22:32.327Z | per-role-providers | plan | claude | opus | 0 | 819.9s | 17654407 | ok | high | commands=71; empty=0; reasoning=38099 |
| 2026-12-30T14:47:20.561Z | per-role-providers | implement | codex | gpt-6.2-sol | 0 | 1444.5s | 17897776 | ok | high | commands=84; empty=0; reasoning=9465 |
| 2026-12-30T14:51:35.772Z | per-role-providers | code_review | codex | gpt-6.2-sol | 0 | 211.8s | - | failed | high | - |
| 2026-12-30T18:52:55.733Z | per-role-providers | code_review | codex | gpt-6.2-sol | 0 | 315.2s | - | ok | high | - |
| 2026-12-30T19:10:21.252Z | per-role-providers | code_review | claude | opus | 0 | 1045.5s | 5808591 | ok | high | commands=41; empty=0; reasoning=16578 |
| 2026-12-30T19:10:21.262Z | per-role-providers | code_review | claude:general-purpose | claude-opus-5-5 | 0 | 515.1s | 10468778 | ok | - | - |
| 2026-12-30T19:10:21.270Z | per-role-providers | code_review | claude:general-purpose | claude-opus-5-5 | 0 | 646.6s | 10188643 | ok | - | - |
| 2026-12-30T19:18:19.348Z | per-role-providers | implement | codex | gpt-6.2-sol | 1 | 477.4s | 29288466 | ok | high | commands=26; empty=0; reasoning=15743 |
| 2026-12-30T20:04:31.454Z | per-role-providers | spec_review | codex | gpt-6.1-terra | 0 | 32.6s | 254461 | ok | high | commands=19; empty=0; reasoning=109 |
| 2026-12-30T20:05:44.595Z | per-role-providers | spec_review | codex | gpt-6.1-terra | 1 | 24.1s | 582517 | ok | high | commands=8; empty=0; reasoning=162 |
| 2026-12-30T20:06:32.487Z | per-role-providers | spec_review | codex | gpt-6.1-terra | 2 | 17.1s | 899553 | ok | high | commands=4; empty=0; reasoning=187 |
| 2026-12-30T20:09:02.719Z | per-role-providers | plan | claude | opus | 0 | 150.2s | 3314655 | ok | high | commands=26; empty=0; reasoning=3326 |
| 2026-12-30T20:13:33.123Z | per-role-providers | implement | codex | gpt-6.1-terra | 0 | 267.2s | 47171823 | ok | high | commands=33; empty=0; reasoning=16522 |
| 2026-12-30T20:14:28.440Z | per-role-providers | code_review | codex | gpt-6.1-terra | 0 | 53.0s | - | ok | high | - |
| 2026-12-30T20:23:10.110Z | per-role-providers | code_review | claude | opus | 0 | 521.6s | 2681270 | ok | high | commands=19; empty=0; reasoning=6637 |
| 2026-12-30T20:23:10.119Z | per-role-providers | code_review | claude:general-purpose | claude-opus-5-5 | 0 | 333.3s | 10653924 | ok | - | - |
| 2026-12-30T20:23:10.126Z | per-role-providers | code_review | claude:general-purpose | claude-opus-5-5 | 0 | 344.2s | 8139270 | ok | - | - |
| 2026-12-30T20:25:59.853Z | per-role-providers | qa | claude | claude-haiku-5-5 | 0 | 169.1s | 2821369 | ok | medium | commands=9; empty=0; reasoning=20197 |
