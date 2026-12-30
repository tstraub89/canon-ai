# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.
> Health: each non-interactive main agent session records `commands=<n>; empty=<n>; reasoning=<n>` for shell commands, commands empty after removing a shell wrapper such as `/bin/zsh -lc`, and reasoning tokens (`-` when unreported). Interactive sessions, Claude sub-agent rows and cold reviews record `-`. Older rows may have no Health cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort | Health |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-30T21:49:45.974Z | multi-slot-spec-review | spec_review | codex | gpt-6.2-sol | 0 | 190.5s | 1695047 | ok | high | commands=41; empty=0; reasoning=2677 |
| 2026-12-30T21:53:56.743Z | multi-slot-spec-review | spec | claude | opus | 0 | 250.7s | 2456646 | ok | high | commands=18; empty=0; reasoning=7003 |
| 2026-12-30T21:56:08.952Z | multi-slot-spec-review | spec_review | codex | gpt-6.2-sol | 1 | 132.1s | 4058226 | ok | high | commands=20; empty=0; reasoning=5171 |
| 2026-12-30T22:06:25.622Z | multi-slot-spec-review | plan | claude | opus | 0 | 590.3s | 15428888 | ok | high | commands=61; empty=0; reasoning=27714 |
| 2026-12-30T22:09:33.305Z | multi-slot-spec-review | implement | codex | gpt-6.1-terra | 0 | 183.8s | 1823455 | ok | high | commands=27; empty=0; reasoning=954 |
| 2026-12-30T23:07:15.160Z | multi-slot-spec-review | implement | codex | gpt-6.1-terra | 0 | 754.8s | 32882137 | ok | high | commands=103; empty=0; reasoning=11509 |
| 2026-12-30T23:07:46.685Z | multi-slot-spec-review | code_review | codex | gpt-6.1-terra | 0 | 30.0s | - | ok | high | - |
| 2026-12-30T23:16:11.499Z | multi-slot-spec-review | code_review | claude | opus | 0 | 504.8s | 1784314 | ok | high | commands=22; empty=0; reasoning=3832 |
| 2026-12-30T23:16:11.506Z | multi-slot-spec-review | code_review | claude:general-purpose | claude-opus-5-6 | 0 | 147.5s | 1950918 | ok | - | - |
| 2026-12-30T23:16:11.513Z | multi-slot-spec-review | code_review | claude:general-purpose | claude-opus-5-6 | 0 | 381.2s | 1732997 | ok | - | - |
| 2026-12-30T23:23:34.242Z | multi-slot-spec-review | implement | codex | gpt-6.1-terra | 1 | 442.0s | 48483825 | ok | high | commands=54; empty=0; reasoning=15995 |
| 2026-12-30T23:24:14.690Z | multi-slot-spec-review | code_review | codex | gpt-6.1-terra | 1 | 36.9s | - | ok | high | - |
| 2026-12-30T23:30:19.081Z | multi-slot-spec-review | code_review | claude | opus | 1 | 364.3s | 1486811 | ok | high | commands=8; empty=0; reasoning=2675 |
| 2026-12-30T23:30:19.090Z | multi-slot-spec-review | code_review | claude:general-purpose | claude-opus-5-6 | 1 | 179.2s | 2307491 | ok | - | - |
| 2026-12-30T23:30:19.097Z | multi-slot-spec-review | code_review | claude:general-purpose | claude-opus-5-6 | 1 | 277.9s | 2069438 | ok | - | - |
| 2026-12-30T23:34:39.036Z | multi-slot-spec-review | implement | codex | gpt-6.1-terra | 2 | 259.3s | 59410597 | ok | high | commands=33; empty=0; reasoning=18974 |
| 2026-12-30T23:35:10.229Z | multi-slot-spec-review | code_review | codex | gpt-6.1-terra | 2 | 29.4s | - | ok | high | - |
| 2026-12-30T23:41:09.715Z | multi-slot-spec-review | code_review | claude | opus | 2 | 359.4s | 2192898 | ok | high | commands=7; empty=0; reasoning=2575 |
| 2026-12-30T23:41:09.724Z | multi-slot-spec-review | code_review | claude:general-purpose | claude-opus-5-6 | 2 | 161.3s | 2152315 | ok | - | - |
| 2026-12-30T23:41:09.730Z | multi-slot-spec-review | code_review | claude:general-purpose | claude-opus-5-6 | 2 | 263.9s | 1044977 | ok | - | - |
| 2026-12-30T23:44:45.095Z | multi-slot-spec-review | implement | codex | gpt-6.1-terra | 3 | 214.7s | 68088053 | ok | high | commands=23; empty=0; reasoning=20386 |
| 2026-12-30T23:45:21.473Z | multi-slot-spec-review | code_review | codex | gpt-6.1-terra | 3 | 34.7s | - | ok | high | - |
| 2026-12-30T23:53:11.427Z | multi-slot-spec-review | code_review | claude | opus | 3 | 469.9s | 1460445 | ok | high | commands=11; empty=0; reasoning=1356 |
| 2026-12-30T23:53:11.435Z | multi-slot-spec-review | code_review | claude:general-purpose | claude-opus-5-6 | 3 | 217.8s | 2406003 | ok | - | - |
| 2026-12-30T23:53:11.441Z | multi-slot-spec-review | code_review | claude:general-purpose | claude-opus-5-6 | 3 | 336.6s | 1739694 | ok | - | - |
| 2026-12-30T23:55:26.258Z | multi-slot-spec-review | qa | claude | claude-haiku-5-5 | 0 | 134.2s | 1467976 | ok | medium | commands=5; empty=0; reasoning=19496 |
| 2026-12-30T23:55:36.069Z | multi-slot-spec-review | qa_fixup | claude | claude-haiku-5-5 | - | 9.2s | 758316 | ok | medium | commands=1; empty=0; reasoning=230 |
| 2026-12-30T23:55:45.841Z | multi-slot-spec-review | qa_fixup | claude | claude-haiku-5-5 | - | 9.1s | 385546 | ok | medium | commands=0; empty=0; reasoning=485 |
