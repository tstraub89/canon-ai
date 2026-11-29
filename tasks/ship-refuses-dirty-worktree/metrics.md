# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex. Interactive-mode invocations are not tracked.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort |
|---|---|---|---|---|---|---|---|---|---|
| 2026-11-26T13:15:12.481Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 0 | 297.5s | 2839948 | ok | high |
| 2026-11-26T13:20:56.802Z | ship-refuses-dirty-worktree | spec | claude | opus | 0 | 344.2s | 2954215 | ok | high |
| 2026-11-26T13:24:41.815Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 1 | 224.9s | 4688857 | ok | high |
| 2026-11-26T13:26:13.819Z | ship-refuses-dirty-worktree | spec | claude | opus | 0 | 91.9s | 303413 | failed | high |
| 2026-11-26T16:17:27.126Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 2 | 152.0s | 6541807 | ok | high |
| 2026-11-26T21:38:16.849Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 3 | 173.1s | 8724007 | ok | high |
| 2026-11-27T00:18:26.751Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 4 | 103.6s | 10344198 | ok | high |
| 2026-11-28T01:36:28.250Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 0 | 199.3s | 13744519 | ok | high |
| 2026-11-28T01:44:57.912Z | ship-refuses-dirty-worktree | spec | claude | opus | 0 | 509.6s | 3031628 | ok | high |
| 2026-11-28T01:47:38.753Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 1 | 160.8s | 17187445 | ok | high |
| 2026-11-28T01:53:06.424Z | ship-refuses-dirty-worktree | spec | claude | opus | 0 | 327.6s | 1948079 | ok | high |
| 2026-11-28T01:55:28.442Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 2 | 142.0s | 19811598 | ok | high |
| 2026-11-28T02:12:07.145Z | ship-refuses-dirty-worktree | plan | claude | opus | 0 | 496.8s | 7203295 | ok | high |
| 2026-11-28T02:31:06.036Z | ship-refuses-dirty-worktree | implement | codex | gpt-6.2-sol | 0 | 1137.0s | 9400983 | ok | high |
| 2026-11-28T02:37:08.059Z | ship-refuses-dirty-worktree | code_review | codex | gpt-6.2-sol | 0 | 361.1s | - | ok | high |
| 2026-11-28T02:46:58.831Z | ship-refuses-dirty-worktree | code_review | codex | gpt-6.2-sol | 0 | 272.4s | - | ok | high |
| 2026-11-28T03:01:39.538Z | ship-refuses-dirty-worktree | code_review | claude | opus | 0 | 880.7s | 4040552 | ok | high |
| 2026-11-28T03:15:03.861Z | ship-refuses-dirty-worktree | implement | codex | gpt-6.2-sol | 1 | 803.8s | 20602802 | ok | high |
| 2026-11-28T03:20:17.892Z | ship-refuses-dirty-worktree | code_review | codex | gpt-6.2-sol | 1 | 312.9s | - | ok | high |
| 2026-11-28T03:32:50.120Z | ship-refuses-dirty-worktree | code_review | claude | opus | 1 | 752.2s | 1186933 | failed | high |
| 2026-11-28T13:06:34.469Z | ship-refuses-dirty-worktree | code_review | codex | gpt-6.2-sol | 1 | 328.7s | - | ok | high |
| 2026-11-28T13:18:53.573Z | ship-refuses-dirty-worktree | code_review | claude | opus | 1 | 739.1s | 2207859 | ok | high |
| 2026-11-28T13:32:21.446Z | ship-refuses-dirty-worktree | implement | codex | gpt-6.2-sol | 2 | 807.3s | 30359722 | ok | high |
| 2026-11-28T13:37:38.371Z | ship-refuses-dirty-worktree | code_review | codex | gpt-6.2-sol | 2 | 315.8s | - | ok | high |
| 2026-11-28T13:51:03.345Z | ship-refuses-dirty-worktree | code_review | claude | opus | 2 | 804.9s | 3052107 | ok | high |
| 2026-11-29T01:34:17.762Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 0 | 226.7s | 1457073 | ok | high |
| 2026-11-29T02:35:44.865Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 1 | 197.7s | 3164102 | ok | high |
| 2026-11-29T02:46:53.030Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 2 | 176.8s | 5479926 | ok | high |
| 2026-11-29T02:53:27.419Z | ship-refuses-dirty-worktree | plan | claude | opus | 0 | 394.4s | 3229360 | ok | high |
| 2026-11-29T03:12:55.197Z | ship-refuses-dirty-worktree | implement | codex | gpt-6.2-sol | 0 | 1166.0s | 41618714 | ok | high |
| 2026-11-29T03:16:58.234Z | ship-refuses-dirty-worktree | code_review | codex | gpt-6.2-sol | 0 | 242.0s | - | ok | high |
| 2026-11-29T03:19:58.374Z | ship-refuses-dirty-worktree | code_review | claude | opus | 0 | 180.1s | - | failed | high |
| 2026-11-29T13:28:51.196Z | ship-refuses-dirty-worktree | code_review | codex | gpt-6.2-sol | 0 | 314.3s | - | ok | high |
| 2026-11-29T13:41:28.898Z | ship-refuses-dirty-worktree | code_review | claude | opus | 0 | 757.6s | 791915 | ok | high |
| 2026-11-29T13:49:40.972Z | ship-refuses-dirty-worktree | implement | codex | gpt-6.2-sol | 1 | 491.4s | 49020663 | ok | high |
| 2026-11-29T13:55:42.144Z | ship-refuses-dirty-worktree | code_review | codex | gpt-6.2-sol | 1 | 359.9s | - | ok | high |
| 2026-11-29T14:10:57.752Z | ship-refuses-dirty-worktree | code_review | claude | opus | 1 | 915.6s | 901102 | ok | high |
| 2026-11-29T14:19:06.763Z | ship-refuses-dirty-worktree | implement | codex | gpt-6.2-sol | 2 | 488.5s | 55466533 | ok | high |
| 2026-11-29T14:23:10.874Z | ship-refuses-dirty-worktree | code_review | codex | gpt-6.2-sol | 2 | 242.9s | - | ok | high |
| 2026-11-29T14:34:58.468Z | ship-refuses-dirty-worktree | code_review | claude | opus | 2 | 707.6s | 1400598 | ok | high |
| 2026-11-29T14:59:39.977Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 0 | 155.2s | 1424408 | ok | high |
| 2026-11-29T15:03:58.644Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 1 | 159.5s | 3149125 | ok | high |
| 2026-11-29T15:06:55.641Z | ship-refuses-dirty-worktree | spec_review | codex | gpt-6.2-sol | 2 | 128.0s | 4949500 | ok | high |
| 2026-11-29T15:11:36.180Z | ship-refuses-dirty-worktree | plan | claude | opus | 0 | 280.5s | 3379635 | ok | high |
| 2026-11-29T15:21:21.486Z | ship-refuses-dirty-worktree | implement | codex | gpt-6.2-sol | 0 | 583.5s | 66354725 | ok | high |
| 2026-11-29T15:25:25.796Z | ship-refuses-dirty-worktree | code_review | codex | gpt-6.2-sol | 0 | 243.0s | - | ok | high |
| 2026-11-29T15:35:38.134Z | ship-refuses-dirty-worktree | code_review | claude | opus | 0 | 612.3s | 1006487 | ok | high |
| 2026-11-29T15:44:08.702Z | ship-refuses-dirty-worktree | implement | codex | gpt-6.2-sol | 1 | 510.1s | 71638420 | ok | high |
| 2026-11-29T15:50:46.191Z | ship-refuses-dirty-worktree | code_review | codex | gpt-6.2-sol | 1 | 396.3s | - | ok | high |
| 2026-11-29T16:02:36.645Z | ship-refuses-dirty-worktree | code_review | claude | opus | 1 | 710.4s | 765062 | ok | high |
| 2026-11-29T16:13:44.695Z | ship-refuses-dirty-worktree | implement | codex | gpt-6.2-sol | 2 | 667.5s | 77834655 | ok | high |
| 2026-11-29T16:19:11.043Z | ship-refuses-dirty-worktree | code_review | codex | gpt-6.2-sol | 2 | 325.2s | - | ok | high |
| 2026-11-29T16:32:22.076Z | ship-refuses-dirty-worktree | code_review | claude | opus | 2 | 791.0s | 744435 | ok | high |
| 2026-11-29T16:40:25.054Z | ship-refuses-dirty-worktree | qa | claude | claude-haiku-5-5 | 0 | 208.9s | 1802041 | ok | medium |
