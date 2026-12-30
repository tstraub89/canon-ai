# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.
> Health: each non-interactive main agent session records `commands=<n>; empty=<n>; reasoning=<n>` for shell commands, commands empty after removing a shell wrapper such as `/bin/zsh -lc`, and reasoning tokens (`-` when unreported). Interactive sessions, Claude sub-agent rows and cold reviews record `-`. Older rows may have no Health cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort | Health |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-30T06:54:02.812Z | orchestrator-code-review-lenses | spec_review | codex | gpt-6.2-sol | 0 | 244.1s | 2629745 | ok | high | commands=45; empty=0; reasoning=2848 |
| 2026-12-30T06:58:02.187Z | orchestrator-code-review-lenses | spec | claude | opus | 0 | 239.3s | 4353684 | ok | high | commands=26; empty=0; reasoning=9010 |
| 2026-12-30T07:00:41.216Z | orchestrator-code-review-lenses | spec_review | codex | gpt-6.2-sol | 1 | 158.9s | 4795963 | ok | high | commands=21; empty=0; reasoning=5700 |
| 2026-12-30T07:06:50.648Z | orchestrator-code-review-lenses | spec | claude | opus | 0 | 369.3s | 6126323 | ok | high | commands=35; empty=0; reasoning=15543 |
| 2026-12-30T07:09:18.210Z | orchestrator-code-review-lenses | spec_review | codex | gpt-6.2-sol | 2 | 147.5s | 7046414 | ok | high | commands=17; empty=0; reasoning=8495 |
| 2026-12-30T07:13:37.555Z | orchestrator-code-review-lenses | spec | claude | opus | 0 | 259.2s | 3202160 | ok | high | commands=17; empty=0; reasoning=10116 |
| 2026-12-30T07:14:56.601Z | orchestrator-code-review-lenses | spec_review | codex | gpt-6.2-sol | 3 | 79.0s | 9368433 | ok | high | commands=13; empty=0; reasoning=9800 |
| 2026-12-30T07:16:25.748Z | orchestrator-code-review-lenses | spec | claude | opus | 0 | 89.0s | 1677488 | ok | high | commands=13; empty=0; reasoning=2413 |
| 2026-12-30T07:17:55.222Z | orchestrator-code-review-lenses | spec_review | codex | gpt-6.2-sol | 4 | 89.4s | 12902711 | ok | high | commands=13; empty=0; reasoning=10991 |
| 2026-12-30T07:28:11.199Z | orchestrator-code-review-lenses | plan | claude | opus | 0 | 589.7s | 8053818 | ok | high | commands=40; empty=0; reasoning=28717 |
| 2026-12-30T07:48:47.566Z | orchestrator-code-review-lenses | implement | codex | gpt-6.2-sol | 0 | 1232.6s | 14004054 | ok | high | commands=94; empty=0; reasoning=10186 |
| 2026-12-30T07:55:56.121Z | orchestrator-code-review-lenses | code_review | codex | gpt-6.2-sol | 0 | 231.6s | - | ok | high | - |
| 2026-12-30T08:09:11.471Z | orchestrator-code-review-lenses | code_review | claude | opus | 0 | 795.3s | 3513981 | ok | high | commands=16; empty=0; reasoning=12803 |
| 2026-12-30T08:09:11.478Z | orchestrator-code-review-lenses | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 351.1s | 7103851 | ok | - | - |
| 2026-12-30T08:09:11.486Z | orchestrator-code-review-lenses | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 537.0s | 12491185 | ok | - | - |
| 2026-12-30T08:09:31.087Z | orchestrator-code-review-lenses | implement | codex | gpt-6.2-sol | 1 | 18.9s | - | failed | high | commands=4; empty=0; reasoning=- |
| 2026-12-30T08:25:01.943Z | orchestrator-code-review-lenses | implement | codex | gpt-6.2-sol | 1 | 328.5s | 28853986 | ok | high | commands=15; empty=0; reasoning=16949 |
| 2026-12-30T08:30:00.160Z | orchestrator-code-review-lenses | code_review | codex | gpt-6.2-sol | 1 | 296.5s | - | ok | high | - |
| 2026-12-30T08:37:51.086Z | orchestrator-code-review-lenses | code_review | claude | opus | 1 | 470.9s | 2087195 | ok | high | commands=7; empty=0; reasoning=3223 |
| 2026-12-30T08:37:51.092Z | orchestrator-code-review-lenses | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 233.0s | 3035737 | ok | - | - |
| 2026-12-30T08:37:51.097Z | orchestrator-code-review-lenses | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 353.7s | 6892247 | ok | - | - |
| 2026-12-30T08:43:30.377Z | orchestrator-code-review-lenses | implement | codex | gpt-6.2-sol | 2 | 338.6s | 37076256 | ok | high | commands=16; empty=0; reasoning=22046 |
| 2026-12-30T08:47:50.310Z | orchestrator-code-review-lenses | code_review | codex | gpt-6.2-sol | 2 | 258.3s | - | ok | high | - |
| 2026-12-30T08:58:00.024Z | orchestrator-code-review-lenses | code_review | claude | opus | 2 | 609.6s | 2291941 | ok | high | commands=6; empty=0; reasoning=4755 |
| 2026-12-30T08:58:00.032Z | orchestrator-code-review-lenses | code_review | claude:code-review-anchored | claude-opus-5-5 | 2 | 241.4s | 3665499 | ok | - | - |
| 2026-12-30T08:58:00.039Z | orchestrator-code-review-lenses | code_review | claude:code-review-cold | claude-opus-5-5 | 2 | 487.4s | 9055911 | ok | - | - |
| 2026-12-30T09:03:39.212Z | orchestrator-code-review-lenses | implement | codex | gpt-6.2-sol | 3 | 338.5s | 45542784 | ok | high | commands=14; empty=0; reasoning=27973 |
| 2026-12-30T09:09:44.648Z | orchestrator-code-review-lenses | code_review | codex | gpt-6.2-sol | 3 | 363.7s | - | ok | high | - |
| 2026-12-30T09:18:49.260Z | orchestrator-code-review-lenses | code_review | claude | opus | 3 | 544.6s | 2026425 | ok | high | commands=4; empty=0; reasoning=1628 |
| 2026-12-30T09:18:49.266Z | orchestrator-code-review-lenses | code_review | claude:code-review-anchored | claude-opus-5-5 | 3 | 331.9s | 3150098 | ok | - | - |
| 2026-12-30T09:18:49.273Z | orchestrator-code-review-lenses | code_review | claude:code-review-cold | claude-opus-5-5 | 3 | 462.1s | 8287427 | ok | - | - |
| 2026-12-30T09:21:34.977Z | orchestrator-code-review-lenses | qa | claude | claude-haiku-5-5 | 0 | 165.1s | 1846348 | ok | medium | commands=7; empty=0; reasoning=25027 |
| 2026-12-30T09:21:44.636Z | orchestrator-code-review-lenses | qa_fixup | claude | claude-haiku-5-5 | - | 9.0s | 886694 | ok | medium | commands=2; empty=0; reasoning=146 |
