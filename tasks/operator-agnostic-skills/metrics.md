# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.
> Health: each non-interactive main agent session records `commands=<n>; empty=<n>; reasoning=<n>` for shell commands, commands empty after removing a shell wrapper such as `/bin/zsh -lc`, and reasoning tokens (`-` when unreported). Interactive sessions, Claude sub-agent rows and cold reviews record `-`. Older rows may have no Health cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort | Health |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-30T05:13:58.931Z | operator-agnostic-skills | spec_review | codex | gpt-6-luna | 0 | 65.4s | 562528 | ok | high | commands=7; empty=0; reasoning=1230 |
| 2026-12-30T05:14:45.050Z | operator-agnostic-skills | spec | claude | opus | 0 | 46.0s | 725176 | ok | medium | commands=7; empty=0; reasoning=1222 |
| 2026-12-30T05:15:38.631Z | operator-agnostic-skills | spec_review | codex | gpt-6-luna | 1 | 53.5s | 1081296 | ok | high | commands=3; empty=0; reasoning=2855 |
| 2026-12-30T05:23:36.234Z | operator-agnostic-skills | plan | claude | opus | 0 | 285.2s | 4499513 | ok | medium | commands=32; empty=0; reasoning=9936 |
| 2026-12-30T05:41:40.824Z | operator-agnostic-skills | implement | codex | gpt-6-luna | 0 | 1082.3s | 7666894 | ok | high | commands=45; empty=0; reasoning=8406 |
| 2026-12-30T05:44:38.437Z | operator-agnostic-skills | code_review | codex | gpt-6-luna | 0 | 143.1s | - | ok | high | - |
| 2026-12-30T05:50:53.224Z | operator-agnostic-skills | code_review | claude | opus | 0 | 374.7s | 1826791 | ok | medium | commands=10; empty=0; reasoning=4608 |
| 2026-12-30T05:50:53.230Z | operator-agnostic-skills | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 161.8s | 2562557 | ok | - | - |
| 2026-12-30T05:50:53.236Z | operator-agnostic-skills | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 233.1s | 4159500 | ok | - | - |
| 2026-12-30T06:02:01.534Z | operator-agnostic-skills | implement | codex | gpt-6-luna | 1 | 667.6s | 15403311 | ok | high | commands=26; empty=0; reasoning=14983 |
| 2026-12-30T06:03:03.400Z | operator-agnostic-skills | code_review | codex | gpt-6-luna | 1 | 59.6s | - | ok | high | - |
| 2026-12-30T06:06:23.034Z | operator-agnostic-skills | code_review | claude | opus | 1 | 199.6s | 916497 | ok | medium | commands=3; empty=0; reasoning=1147 |
| 2026-12-30T06:06:23.038Z | operator-agnostic-skills | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 87.8s | 1649387 | ok | - | - |
| 2026-12-30T06:06:23.042Z | operator-agnostic-skills | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 142.1s | 1746210 | ok | - | - |
| 2026-12-30T06:08:48.946Z | operator-agnostic-skills | qa | claude | claude-haiku-5-5 | 0 | 145.1s | 2121844 | ok | medium | commands=9; empty=0; reasoning=20440 |
