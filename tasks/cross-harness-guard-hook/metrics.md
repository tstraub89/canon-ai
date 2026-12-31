# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.
> Health: each non-interactive main agent session records `commands=<n>; empty=<n>; reasoning=<n>` for shell commands, commands empty after removing a shell wrapper such as `/bin/zsh -lc`, and reasoning tokens (`-` when unreported). Interactive sessions, Claude sub-agent rows and cold reviews record `-`. Older rows may have no Health cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort | Health |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-31T02:43:33.564Z | cross-harness-guard-hook | spec_review | codex | gpt-6-luna | 0 | 48.9s | 353132 | ok | high | commands=6; empty=0; reasoning=513 |
| 2026-12-31T02:44:59.163Z | cross-harness-guard-hook | spec | claude | opus | 0 | 85.3s | 1206923 | ok | medium | commands=19; empty=0; reasoning=2195 |
| 2026-12-31T02:45:47.703Z | cross-harness-guard-hook | spec_review | codex | gpt-6-luna | 1 | 48.4s | 702004 | ok | high | commands=4; empty=0; reasoning=1897 |
| 2026-12-31T02:49:51.832Z | cross-harness-guard-hook | plan | claude | opus | 0 | 220.2s | 1906482 | ok | medium | commands=28; empty=0; reasoning=6122 |
| 2026-12-31T03:05:56.173Z | cross-harness-guard-hook | implement | codex | gpt-6-luna | 0 | 962.0s | 8735138 | ok | high | commands=44; empty=0; reasoning=5431 |
| 2026-12-31T03:07:07.307Z | cross-harness-guard-hook | code_review | codex | gpt-6-luna | 0 | 69.5s | - | ok | high | - |
| 2026-12-31T03:11:16.855Z | cross-harness-guard-hook | code_review | claude | opus | 0 | 249.5s | 1775606 | ok | medium | commands=19; empty=0; reasoning=1926 |
| 2026-12-31T03:11:16.860Z | cross-harness-guard-hook | code_review | claude:general-purpose | claude-opus-5-6 | 0 | 96.9s | 705727 | ok | - | - |
| 2026-12-31T03:11:16.864Z | cross-harness-guard-hook | code_review | claude:general-purpose | claude-opus-5-6 | 0 | 112.8s | 891924 | ok | - | - |
| 2026-12-31T03:15:53.188Z | cross-harness-guard-hook | implement | codex | gpt-6-luna | 1 | 275.6s | 12751402 | ok | high | commands=16; empty=0; reasoning=9690 |
| 2026-12-31T03:16:35.820Z | cross-harness-guard-hook | code_review | codex | gpt-6-luna | 1 | 41.3s | - | ok | high | - |
| 2026-12-31T03:26:55.893Z | cross-harness-guard-hook | code_review | claude | opus | 1 | 620.1s | 977528 | ok | medium | commands=3; empty=0; reasoning=447 |
| 2026-12-31T03:26:55.899Z | cross-harness-guard-hook | code_review | claude:general-purpose | claude-opus-5-6 | 1 | 62.7s | 612892 | ok | - | - |
| 2026-12-31T03:26:55.903Z | cross-harness-guard-hook | code_review | claude:general-purpose | claude-opus-5-6 | 1 | 551.3s | 1057976 | ok | - | - |
| 2026-12-31T03:28:18.856Z | cross-harness-guard-hook | implement | codex | gpt-6-luna | 2 | 82.1s | 14319786 | ok | high | commands=5; empty=0; reasoning=11003 |
| 2026-12-31T03:28:57.721Z | cross-harness-guard-hook | code_review | codex | gpt-6-luna | 2 | 37.4s | - | ok | high | - |
| 2026-12-31T03:34:04.082Z | cross-harness-guard-hook | code_review | claude | opus | 2 | 306.4s | 1072924 | ok | medium | commands=3; empty=0; reasoning=132 |
| 2026-12-31T03:34:04.085Z | cross-harness-guard-hook | code_review | claude:general-purpose | claude-opus-5-6 | 2 | 21.6s | 419116 | ok | - | - |
| 2026-12-31T03:34:04.088Z | cross-harness-guard-hook | code_review | claude:general-purpose | claude-opus-5-6 | 2 | 269.7s | 617001 | ok | - | - |
| 2026-12-31T03:35:57.663Z | cross-harness-guard-hook | spec_review | codex | gpt-6-luna | 0 | 35.4s | 168762 | ok | high | commands=4; empty=0; reasoning=588 |
| 2026-12-31T03:37:12.184Z | cross-harness-guard-hook | plan | claude | opus | 0 | 74.5s | 908545 | ok | medium | commands=17; empty=0; reasoning=1092 |
| 2026-12-31T03:46:59.743Z | cross-harness-guard-hook | implement | codex | gpt-6-luna | 0 | 586.1s | 20731300 | ok | high | commands=13; empty=0; reasoning=18676 |
| 2026-12-31T03:48:14.174Z | cross-harness-guard-hook | code_review | codex | gpt-6-luna | 0 | 73.2s | - | ok | high | - |
| 2026-12-31T03:55:09.493Z | cross-harness-guard-hook | code_review | claude | opus | 0 | 415.3s | 1266505 | ok | medium | commands=17; empty=0; reasoning=2095 |
| 2026-12-31T03:55:09.501Z | cross-harness-guard-hook | code_review | claude:general-purpose | claude-opus-5-6 | 0 | 110.2s | 630198 | ok | - | - |
| 2026-12-31T03:55:09.513Z | cross-harness-guard-hook | code_review | claude:general-purpose | claude-opus-5-6 | 0 | 314.0s | 816350 | ok | - | - |
| 2026-12-31T03:56:45.923Z | cross-harness-guard-hook | qa | claude | claude-haiku-5-5 | 0 | 95.7s | 1705148 | ok | medium | commands=6; empty=0; reasoning=10720 |
| 2026-12-31T03:57:05.739Z | cross-harness-guard-hook | qa_fixup | claude | claude-haiku-5-5 | - | 19.1s | 974246 | ok | medium | commands=1; empty=0; reasoning=646 |
