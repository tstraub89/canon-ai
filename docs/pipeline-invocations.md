# Workflow Metrics

> Auto-logged by canon's orchestrator. One row per agent invocation.
> Tokens: per-invocation total (input + cache + output). Parsed from the agent's structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex. Interactive-mode invocations are not tracked.
> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent's own cumulative usage and are separate from (not included in) the session row.
> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.

| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort |
|---|---|---|---|---|---|---|---|---|---|
| 2026-05-07T20:45:34.763Z | handoff-verifier | spec_review | codex | gpt-5.4-mini | 0 | 72.8s | 537901 | ok |
| 2026-05-07T20:47:46.561Z | handoff-verifier | spec | claude | opus | - | 131.7s | 588989 | ok |
| 2026-05-07T20:49:08.187Z | handoff-verifier | spec_review | codex | gpt-5.4-mini | 1 | 81.5s | 1322902 | ok |
| 2026-05-07T23:27:22.789Z | handoff-verifier | plan | claude | sonnet | - | 293.2s | 823592 | ok |
| 2026-05-07T23:35:12.875Z | handoff-verifier | implement | codex | gpt-5.4-mini | 0 | 469.4s | 17719106 | ok |
| 2026-05-07T23:38:27.166Z | handoff-verifier | code_review | claude | sonnet | 0 | 193.2s | 598923 | ok |
| 2026-05-07T23:40:44.109Z | handoff-verifier | qa | claude | sonnet | - | 136.6s | 908876 | ok |
| 2026-05-08T03:22:35.127Z | handoff-verifier | implement | codex | gpt-5.4-mini | 0 | 98.3s | 18583065 | ok |
| 2026-05-08T04:09:20.055Z | handoff-verifier | code_review | claude | sonnet | 0 | 334.6s | 897304 | ok |
| 2026-05-08T04:12:48.050Z | handoff-verifier | qa | claude | sonnet | - | 207.7s | 787893 | ok |
| 2026-05-08T17:35:25.599Z | adopt-eslint | spec_review | codex | gpt-5.4-mini | 0 | 75.8s | 511499 | ok |
| 2026-05-08T17:42:00.484Z | adopt-eslint | plan | claude | sonnet | - | 143.9s | 547996 | ok |
| 2026-05-08T17:50:30.769Z | adopt-eslint | implement | codex | gpt-5.4-mini | 0 | 509.5s | 6390098 | ok |
| 2026-05-08T17:54:32.659Z | adopt-eslint | code_review | claude | sonnet | 0 | 240.0s | 1067039 | ok |
| 2026-05-08T17:56:23.543Z | adopt-eslint | qa | claude | sonnet | - | 110.6s | 662989 | ok |
| 2026-05-09T05:20:07.759Z | smoke-split-run-task | spec | claude | opus | - | 113.0s | 459995 | ok |
| 2026-05-09T05:22:41.068Z | smoke-split-run-task | spec_review | codex | gpt-5.4-mini | 0 | 64.0s | 194496 | ok |
| 2026-05-10T02:39:49.609Z | add-ci | spec_review | codex | gpt-5.4-mini | 0 | 88.7s | 560735 | ok |
| 2026-05-10T02:40:43.158Z | add-ci | spec | claude | opus | - | 53.5s | 413096 | ok |
| 2026-05-10T02:41:40.111Z | add-ci | spec_review | codex | gpt-5.4-mini | 1 | 56.9s | 989649 | ok |
| 2026-05-10T02:42:02.100Z | add-ci | spec | claude | opus | - | 21.9s | 298145 | ok |
| 2026-05-10T02:42:50.213Z | add-ci | spec_review | codex | gpt-5.4-mini | 2 | 48.1s | 1571974 | ok |
| 2026-05-10T02:57:25.825Z | add-ci | plan | claude | sonnet | - | 118.5s | 450212 | ok |
| 2026-05-10T03:00:33.492Z | add-ci | implement | codex | gpt-5.4-mini | 0 | 187.5s | 3798009 | ok |
| 2026-05-10T03:03:11.428Z | add-ci | code_review | claude | sonnet | 0 | 157.6s | 595863 | ok |
| 2026-05-10T03:05:03.859Z | add-ci | qa | claude | sonnet | - | 112.4s | 671280 | ok |
| 2026-05-11T03:33:27.479Z | markdown-table-parser | implement | codex | gpt-5.4-mini | 0 | 241.7s | 1778053 | ok |
| 2026-05-11T03:34:19.018Z | markdown-table-parser | implement | codex | gpt-5.4-mini | 1 | 51.2s | 2453605 | ok |
| 2026-05-11T03:34:52.026Z | markdown-table-parser | implement | codex | gpt-5.4-mini | 2 | 32.7s | 3064056 | ok |
| 2026-05-11T03:35:17.343Z | markdown-table-parser | implement | codex | gpt-5.4-mini | 3 | 23.9s | 3581481 | ok |
| 2026-05-11T04:07:44.955Z | markdown-table-parser | implement | codex | gpt-5.4-mini | 1 | 85.1s | 5425986 | ok |
| 2026-05-11T04:08:16.836Z | markdown-table-parser | implement | codex | gpt-5.4-mini | 2 | 31.4s | 6193827 | ok |
| 2026-05-11T04:08:41.913Z | markdown-table-parser | implement | codex | gpt-5.4-mini | 3 | 24.4s | 6829034 | ok |
| 2026-05-11T04:27:47.535Z | markdown-table-parser | implement | codex | gpt-5.4-mini | 1 | 78.0s | 8830426 | ok |
| 2026-05-11T04:28:16.081Z | markdown-table-parser | implement | codex | gpt-5.4-mini | 2 | 28.1s | 9709841 | ok |
| 2026-05-11T04:28:40.043Z | markdown-table-parser | implement | codex | gpt-5.4-mini | 3 | 23.5s | 10617262 | ok |
| 2026-05-11T11:59:48.997Z | runtime-validation-phase | spec_review | codex | gpt-5.5 | 0 | 219.3s | 1289664 | ok |
| 2026-05-11T12:02:35.666Z | runtime-validation-phase | spec | claude | opus | - | 166.6s | 1033625 | ok |
| 2026-05-11T12:05:04.145Z | runtime-validation-phase | spec_review | codex | gpt-5.5 | 1 | 148.4s | 2990773 | ok |
| 2026-05-11T12:07:16.047Z | runtime-validation-phase | spec | claude | opus | - | 131.9s | 1059076 | ok |
| 2026-05-11T12:10:15.668Z | runtime-validation-phase | spec_review | codex | gpt-5.5 | 2 | 179.6s | 5864587 | ok |
| 2026-05-11T12:11:40.927Z | runtime-validation-phase | spec | claude | opus | - | 85.2s | 932983 | ok |
| 2026-05-11T12:17:07.556Z | runtime-validation-phase | spec_review | codex | gpt-5.5 | 3 | 72.3s | 7159825 | ok |
| 2026-05-11T12:18:35.534Z | runtime-validation-phase | spec | claude | opus | - | 87.9s | 1178283 | ok |
| 2026-05-11T12:20:41.617Z | runtime-validation-phase | spec_review | codex | gpt-5.5 | 4 | 126.0s | 7571802 | ok |
| 2026-05-11T12:36:23.725Z | runtime-validation-phase | plan | claude | sonnet | - | 520.9s | 1449400 | ok |
| 2026-05-11T12:36:46.156Z | prompt-fidelity-tests | implement | codex | gpt-5.4-mini | 0 | 264.1s | 2545749 | ok |
| 2026-05-11T12:48:15.319Z | prompt-fidelity-tests | code_review | claude | sonnet | 2 | 179.9s | 332751 | ok |
| 2026-05-11T13:01:04.132Z | prompt-fidelity-tests | qa | claude | sonnet | - | 139.0s | 556318 | ok |
| 2026-05-11T13:07:50.734Z | runtime-validation-phase | implement | codex | gpt-5.5 | 0 | 1886.9s | 29028864 | ok |
| 2026-05-11T13:17:28.082Z | runtime-validation-phase | code_review | claude | sonnet | 0 | 577.0s | 2012438 | ok |
| 2026-05-11T13:21:26.896Z | runtime-validation-phase | qa | claude | sonnet | - | 238.7s | 1110652 | ok |
| 2026-05-11T19:39:10.035Z | counter-schema-migration | spec_review | codex | gpt-5.4-mini | 0 | 154.7s | 903222 | ok |
| 2026-05-11T19:41:47.211Z | counter-schema-migration | spec | claude | opus | - | 157.1s | 1033974 | ok |
| 2026-05-11T19:43:56.140Z | counter-schema-migration | spec_review | codex | gpt-5.4-mini | 1 | 128.9s | 1909991 | ok |
| 2026-05-11T19:52:50.059Z | counter-schema-migration | plan | claude | sonnet | - | 376.1s | 1104356 | ok |
| 2026-05-11T20:04:45.674Z | counter-schema-migration | implement | codex | gpt-5.4-mini | 0 | 715.4s | 12689269 | ok |
| 2026-05-11T20:12:06.104Z | counter-schema-migration | implement | codex | gpt-5.4-mini | 1 | 439.9s | 17169664 | ok |
| 2026-05-11T20:14:08.881Z | counter-schema-migration | code_review | claude | sonnet | 1 | 122.3s | 264926 | ok |
| 2026-05-11T20:18:00.003Z | counter-schema-migration | qa | claude | sonnet | - | 231.1s | 1020591 | ok |
| 2026-05-15T03:50:25.157Z | scope-review-diff | implement | codex | gpt-5.4-mini | 0 | 237.0s | 2597454 | ok |
| 2026-05-15T03:53:49.243Z | scope-review-diff | code_review | claude | sonnet | 0 | 203.8s | 403175 | ok |
| 2026-05-15T03:56:00.155Z | scope-review-diff | qa | claude | sonnet | 0 | 130.8s | 526336 | ok |
| 2026-05-16T04:52:15.792Z | retire-runtime-validation | spec_review | codex | gpt-5.5 | 0 | 159.6s | 891618 | ok |
| 2026-05-16T04:58:11.500Z | retire-runtime-validation | spec | claude | opus | 0 | 355.7s | 2675849 | ok |
| 2026-05-16T05:00:47.817Z | retire-runtime-validation | spec_review | codex | gpt-5.5 | 1 | 156.3s | 2766312 | ok |
| 2026-05-16T05:02:10.300Z | retire-runtime-validation | spec | claude | opus | 0 | 82.4s | 1412963 | ok |
| 2026-05-16T05:04:00.733Z | retire-runtime-validation | spec_review | codex | gpt-5.5 | 2 | 110.4s | 5201922 | ok |
| 2026-05-16T05:04:52.160Z | retire-runtime-validation | spec | claude | opus | 0 | 51.4s | 1060684 | ok |
| 2026-05-16T05:05:45.148Z | retire-runtime-validation | spec_review | codex | gpt-5.5 | 3 | 52.9s | 6577007 | ok |
| 2026-05-16T05:12:14.877Z | retire-runtime-validation | plan | claude | sonnet | 0 | 389.7s | 959399 | ok |
| 2026-05-16T05:34:37.511Z | retire-runtime-validation | implement | codex | gpt-5.5 | 0 | 1342.4s | 19528263 | ok |
| 2026-05-16T05:46:14.011Z | retire-runtime-validation | code_review | claude | sonnet | 0 | 349.3s | 2009567 | ok |
| 2026-05-16T05:50:48.421Z | retire-runtime-validation | qa | claude | sonnet | 0 | 274.2s | 940399 | ok |
| 2026-05-17T02:03:41.192Z | canon-self-contained | spec_review | codex | gpt-5.5 | 0 | 158.5s | 1317208 | ok |
| 2026-05-17T02:06:00.158Z | canon-self-contained | spec | claude | opus | 0 | 138.9s | 993142 | ok |
| 2026-05-17T02:08:37.524Z | canon-self-contained | spec_review | codex | gpt-5.5 | 1 | 157.3s | 3284368 | ok |
| 2026-05-17T02:11:20.863Z | canon-self-contained | spec | claude | opus | 0 | 163.3s | 1034499 | ok |
| 2026-05-17T02:12:29.464Z | canon-self-contained | spec_review | codex | gpt-5.5 | 2 | 68.6s | 4601784 | ok |
| 2026-05-17T02:13:05.009Z | canon-self-contained | spec | claude | opus | 0 | 35.5s | 620318 | ok |
| 2026-05-17T02:14:07.094Z | canon-self-contained | spec_review | codex | gpt-5.5 | 3 | 62.0s | 6047581 | ok |
| 2026-05-17T02:31:20.462Z | canon-self-contained | plan | claude | sonnet | 0 | 579.6s | 1810620 | ok |
| 2026-05-17T03:05:53.401Z | canon-self-contained | implement | codex | gpt-5.5 | 0 | 2072.7s | 23734382 | ok |
| 2026-05-17T03:28:47.105Z | canon-self-contained | code_review | claude | sonnet | 0 | 267.1s | 1333235 | ok |
| 2026-05-17T03:34:48.017Z | canon-self-contained | qa | claude | sonnet | 0 | 360.5s | 1676684 | ok |
| 2026-05-17T22:16:55.313Z | claude-min-version | implement | codex | gpt-5.4-mini | 0 | 219.5s | 2451103 | ok |
| 2026-05-17T22:18:31.948Z | claude-min-version | code_review | claude | sonnet | 0 | 96.4s | 347346 | ok |
| 2026-05-17T22:20:22.346Z | claude-min-version | qa | claude | sonnet | 0 | 110.2s | 399177 | ok |
| 2026-05-18T14:11:35.455Z | pr-at-complete | implement | codex | gpt-5.4-mini | 0 | 848.9s | 10410641 | ok |
| 2026-05-18T14:14:49.009Z | pr-at-complete | code_review | claude | sonnet | 0 | 193.3s | 1055353 | ok |
| 2026-05-18T14:17:22.453Z | pr-at-complete | qa | claude | sonnet | 0 | 153.3s | 484439 | ok |
| 2026-05-20T16:21:00.032Z | full-send-mode | spec_review | codex | gpt-5.4-mini | 0 | 177.6s | 1574143 | ok |
| 2026-05-20T16:24:35.717Z | full-send-mode | spec | claude | opus | 0 | 215.7s | 776004 | ok |
| 2026-05-20T16:26:33.178Z | full-send-mode | spec_review | codex | gpt-5.4-mini | 1 | 117.5s | 2441416 | ok |
| 2026-05-20T16:29:22.369Z | full-send-mode | spec | claude | opus | 0 | 169.2s | 1341307 | ok |
| 2026-05-20T16:31:04.512Z | full-send-mode | spec_review | codex | gpt-5.4-mini | 2 | 102.1s | 4008902 | ok |
| 2026-05-20T16:33:06.316Z | full-send-mode | spec | claude | opus | 0 | 121.8s | 1434186 | ok |
| 2026-05-20T16:55:50.005Z | full-send-mode | spec_review | codex | gpt-5.4-mini | 3 | 225.8s | 4643384 | ok |
| 2026-05-20T18:54:24.740Z | full-send-mode | plan | claude | sonnet | 0 | 411.2s | 1156449 | ok |
| 2026-05-20T19:13:45.610Z | full-send-mode | implement | codex | gpt-5.4-mini | 0 | 1160.7s | 19389636 | ok |
| 2026-05-20T19:20:22.000Z | full-send-mode | code_review | claude | sonnet | 0 | 395.9s | 1595692 | ok |
| 2026-05-20T23:16:21.560Z | full-send-mode | implement | codex | gpt-5.4-mini | 1 | 461.4s | 31159621 | ok |
| 2026-05-20T23:19:25.117Z | full-send-mode | code_review | claude | sonnet | 1 | 182.6s | 1636709 | ok |
| 2026-05-20T23:23:37.078Z | full-send-mode | qa | claude | sonnet | 0 | 251.7s | 1007289 | ok |
| 2026-05-20T23:43:44.453Z | full-send-mode | implement | codex | gpt-5.4-mini | 0 | 225.4s | 37515927 | ok |
| 2026-05-20T23:46:30.227Z | full-send-mode | code_review | claude | sonnet | 0 | 164.8s | 1332626 | ok |
| 2026-05-20T23:48:31.858Z | full-send-mode | qa | claude | sonnet | 0 | 121.4s | 732023 | ok |
| 2026-05-21T02:36:39.693Z | full-send-mode | implement | codex | gpt-5.4-mini | 0 | 472.1s | 45960642 | ok |
| 2026-05-21T02:37:49.860Z | full-send-mode | implement | codex | gpt-5.4-mini | 1 | 69.3s | 47238444 | ok |
| 2026-05-21T04:04:57.055Z | full-send-mode | code_review | claude | sonnet | 1 | 205.0s | 806273 | ok |
| 2026-05-21T04:06:39.446Z | full-send-mode | qa | claude | sonnet | 0 | 102.2s | 750490 | ok |
| 2026-05-22T17:54:47.392Z | scope-pr-auto-commit-to-affected-files | spec_review | codex | gpt-5.5 | 0 | 192.4s | 989450 | ok |
| 2026-05-22T17:55:38.954Z | scope-pr-auto-commit-to-affected-files | spec | claude | opus | 0 | 51.6s | 458240 | ok |
| 2026-05-22T17:57:44.317Z | scope-pr-auto-commit-to-affected-files | spec_review | codex | gpt-5.5 | 1 | 125.4s | 1900084 | ok |
| 2026-05-22T18:00:53.376Z | scope-pr-auto-commit-to-affected-files | spec | claude | opus | 0 | 189.1s | 1004876 | ok |
| 2026-05-22T18:02:18.223Z | scope-pr-auto-commit-to-affected-files | spec_review | codex | gpt-5.5 | 2 | 84.8s | 3026561 | ok |
| 2026-05-22T18:03:47.807Z | scope-pr-auto-commit-to-affected-files | spec | claude | opus | 0 | 89.6s | 870768 | ok |
| 2026-05-22T18:42:37.452Z | scope-pr-auto-commit-to-affected-files | spec_review | codex | gpt-5.5 | 3 | 69.5s | 3988758 | ok |
| 2026-05-22T18:46:48.129Z | scope-pr-auto-commit-to-affected-files | spec | claude | opus | 0 | 126.3s | 1074342 | ok |
| 2026-05-22T18:47:47.501Z | scope-pr-auto-commit-to-affected-files | spec_review | codex | gpt-5.5 | 4 | 59.4s | 5067859 | ok |
| 2026-05-22T18:48:49.858Z | scope-pr-auto-commit-to-affected-files | spec | claude | opus | 0 | 62.4s | 824572 | ok |
| 2026-05-22T19:04:41.011Z | scope-pr-auto-commit-to-affected-files-v2 | spec_review | codex | gpt-5.5 | 0 | 185.0s | 1154676 | ok |
| 2026-05-22T19:08:48.869Z | scope-pr-auto-commit-to-affected-files-v2 | spec | claude | opus | 0 | 247.9s | 877323 | ok |
| 2026-05-22T19:10:30.152Z | scope-pr-auto-commit-to-affected-files-v2 | spec_review | codex | gpt-5.5 | 1 | 101.3s | 2049934 | ok |
| 2026-05-22T19:54:31.260Z | scope-pr-auto-commit-to-affected-files-v2 | plan | claude | sonnet | 0 | 255.7s | 752719 | ok |
| 2026-05-22T20:06:18.049Z | scope-pr-auto-commit-to-affected-files-v2 | implement | codex | gpt-5.5 | 0 | 706.4s | 7368297 | ok |
| 2026-05-22T20:09:56.837Z | scope-pr-auto-commit-to-affected-files-v2 | code_review | claude | sonnet | 0 | 217.8s | 537580 | ok |
| 2026-05-22T20:14:15.246Z | scope-pr-auto-commit-to-affected-files-v2 | qa | claude | sonnet | 0 | 257.8s | 799362 | ok |
| 2026-05-23T16:54:58.212Z | prepr-base-drift-check | spec_review | codex | gpt-5.5 | 0 | 160.1s | 1007482 | ok |
| 2026-05-23T17:00:03.179Z | prepr-base-drift-check | spec | claude | opus | 0 | 305.0s | 1457924 | ok |
| 2026-05-23T17:01:52.981Z | prepr-base-drift-check | spec_review | codex | gpt-5.5 | 1 | 109.8s | 2075420 | ok |
| 2026-05-23T17:04:26.999Z | prepr-base-drift-check | spec | claude | opus | 0 | 154.0s | 1855395 | ok |
| 2026-05-23T17:06:01.631Z | prepr-base-drift-check | spec_review | codex | gpt-5.5 | 2 | 94.6s | 3267828 | ok |
| 2026-05-23T17:21:22.294Z | prepr-base-drift-check | plan | claude | sonnet | 0 | 837.5s | 1715876 | ok |
| 2026-05-23T17:38:14.342Z | prepr-base-drift-check | implement | codex | gpt-5.5 | 0 | 1011.8s | 11094625 | ok |
| 2026-05-23T17:42:19.936Z | prepr-base-drift-check | code_review | claude | sonnet | 0 | 245.2s | 700463 | ok |
| 2026-05-23T17:46:49.546Z | prepr-base-drift-check | qa | claude | sonnet | 0 | 269.4s | 1366246 | ok |
| 2026-05-23T20:24:22.289Z | parser-cwd-worktree-mode | spec_review | codex | gpt-5.4-mini | 0 | 100.1s | 786302 | ok |
| 2026-05-23T20:27:44.170Z | parser-cwd-worktree-mode | spec | claude | opus | 0 | 201.9s | 939112 | ok |
| 2026-05-23T20:29:40.319Z | parser-cwd-worktree-mode | spec_review | codex | gpt-5.4-mini | 1 | 116.1s | 1669263 | ok |
| 2026-05-23T20:31:16.850Z | parser-cwd-worktree-mode | spec | claude | opus | 0 | 96.5s | 1082988 | ok |
| 2026-05-23T20:32:26.357Z | parser-cwd-worktree-mode | spec_review | codex | gpt-5.4-mini | 2 | 69.5s | 2710533 | ok |
| 2026-05-23T20:34:21.142Z | parser-cwd-worktree-mode | spec | claude | opus | 0 | 114.8s | 1244784 | ok |
| 2026-05-24T00:22:40.700Z | docs-refs-check-canon-template | spec_review | codex | gpt-5.4-mini | 0 | 133.6s | 1383413 | ok |
| 2026-05-24T00:25:21.285Z | docs-refs-check-canon-template | spec | claude | opus | 0 | 160.6s | 1007158 | ok |
| 2026-05-24T00:27:46.551Z | docs-refs-check-canon-template | spec_review | codex | gpt-5.4-mini | 1 | 145.3s | 2593543 | ok |
| 2026-05-24T00:54:05.416Z | docs-refs-check-canon-template | plan | claude | sonnet | 0 | 291.5s | 851355 | ok |
| 2026-05-24T01:17:33.430Z | docs-refs-check-canon-template | implement | codex | gpt-5.4-mini | 0 | 1407.8s | 15189059 | ok |
| 2026-05-24T01:20:45.677Z | docs-refs-check-canon-template | implement | codex | gpt-5.4-mini | 1 | 191.7s | 18465299 | ok |
| 2026-05-24T01:26:49.937Z | docs-refs-check-canon-template | implement | codex | gpt-5.4-mini | 2 | 212.1s | 20234936 | ok |
| 2026-05-24T01:27:45.707Z | docs-refs-check-canon-template | implement | codex | gpt-5.4-mini | 3 | 54.9s | 20639855 | ok |
| 2026-05-24T01:39:02.683Z | docs-refs-check-canon-template | code_review | claude | sonnet | 0 | 270.4s | 652998 | ok |
| 2026-05-24T01:46:48.978Z | docs-refs-check-canon-template | qa | claude | sonnet | 0 | 466.1s | 2686658 | ok |
| 2026-05-24T05:01:36.280Z | reroute-preflight-spec-amendment-check | implement | codex | gpt-5.4-mini | 0 | 1099.0s | 13930713 | ok |
| 2026-05-24T05:48:19.685Z | reroute-preflight-spec-amendment-check | qa | claude | sonnet | 0 | 233.8s | 682266 | ok |
| 2026-05-24T15:07:45.867Z | docs-refs-adopter-skip-and-ellipsis | spec_review | codex | gpt-5.4-mini | 0 | 191.5s | 576906 | ok |
| 2026-05-24T15:09:13.563Z | docs-refs-adopter-skip-and-ellipsis | spec | claude | opus | 0 | 87.7s | 432309 | ok |
| 2026-05-24T15:10:51.913Z | docs-refs-adopter-skip-and-ellipsis | spec_review | codex | gpt-5.4-mini | 1 | 98.3s | 1119158 | ok |
| 2026-05-24T15:12:39.259Z | docs-refs-adopter-skip-and-ellipsis | spec | claude | opus | 0 | 107.3s | 508840 | ok |
| 2026-05-24T15:14:27.971Z | docs-refs-adopter-skip-and-ellipsis | spec_review | codex | gpt-5.4-mini | 2 | 108.7s | 1480592 | ok |
| 2026-05-24T15:15:15.560Z | docs-refs-adopter-skip-and-ellipsis | spec | claude | opus | 0 | 47.6s | 434121 | ok |
| 2026-05-24T15:27:52.702Z | docs-refs-adopter-skip-and-ellipsis | spec_review | codex | gpt-5.4-mini | 3 | 65.5s | 2089712 | ok |
| 2026-05-24T15:39:12.869Z | docs-refs-adopter-skip-and-ellipsis | spec_review | codex | gpt-5.4-mini | 0 | 101.5s | 2925223 | ok |
| 2026-05-24T15:41:21.877Z | docs-refs-adopter-skip-and-ellipsis | spec | claude | opus | 0 | 129.0s | 878225 | ok |
| 2026-05-24T15:42:34.052Z | docs-refs-adopter-skip-and-ellipsis | spec_review | codex | gpt-5.4-mini | 1 | 72.2s | 3452548 | ok |
| 2026-05-24T15:43:13.781Z | docs-refs-adopter-skip-and-ellipsis | spec | claude | opus | 0 | 39.7s | 587329 | ok |
| 2026-05-24T15:45:04.860Z | docs-refs-adopter-skip-and-ellipsis | spec_review | codex | gpt-5.4-mini | 2 | 111.1s | 4493412 | ok |
| 2026-05-24T15:48:05.207Z | docs-refs-adopter-skip-and-ellipsis | plan | claude | sonnet | 0 | 180.3s | 544683 | ok |
| 2026-05-24T16:09:05.335Z | docs-refs-adopter-skip-and-ellipsis | implement | codex | gpt-5.4-mini | 0 | 281.9s | 1808499 | ok |
| 2026-05-24T16:10:45.943Z | docs-refs-adopter-skip-and-ellipsis | implement | codex | gpt-5.4-mini | 1 | 100.0s | 2993100 | ok |
| 2026-05-24T16:11:55.940Z | docs-refs-adopter-skip-and-ellipsis | implement | codex | gpt-5.4-mini | 2 | 69.5s | 5031163 | ok |
| 2026-05-24T16:16:29.931Z | docs-refs-adopter-skip-and-ellipsis | code_review | claude | sonnet | 2 | 273.6s | 1111069 | ok |
| 2026-05-24T16:19:28.704Z | docs-refs-adopter-skip-and-ellipsis | qa | claude | sonnet | 0 | 178.6s | 591916 | ok |
| 2026-05-24T18:04:09.537Z | canon-docs-dedup | spec_review | codex | gpt-5.4-mini | 0 | 291.8s | 1525116 | ok |
| 2026-05-24T18:05:02.405Z | canon-docs-dedup | spec | claude | opus | 0 | 52.9s | 358250 | ok |
| 2026-05-24T18:08:36.537Z | canon-docs-dedup | spec_review | codex | gpt-5.4-mini | 1 | 214.1s | 2416927 | ok |
| 2026-05-24T18:19:16.523Z | canon-docs-dedup | plan | claude | sonnet | 0 | 488.4s | 709693 | ok |
| 2026-05-24T18:33:47.721Z | canon-docs-dedup | implement | codex | gpt-5.4-mini | 0 | 871.0s | 10530922 | ok |
| 2026-05-24T18:41:27.588Z | canon-docs-dedup | code_review | claude | sonnet | 0 | 459.4s | 743260 | ok |
| 2026-05-24T18:45:34.459Z | canon-docs-dedup | qa | claude | sonnet | 0 | 246.7s | 891265 | ok |
| 2026-05-24T19:32:09.528Z | canon-docs-dedup | implement | codex | gpt-5.4-mini | 0 | 179.7s | 12166274 | ok |
| 2026-05-24T19:34:06.683Z | canon-docs-dedup | implement | codex | gpt-5.4-mini | 1 | 116.5s | 12893487 | ok |
| 2026-05-24T19:35:52.292Z | canon-docs-dedup | implement | codex | gpt-5.4-mini | 2 | 105.0s | 14058890 | ok |
| 2026-05-24T19:38:29.844Z | canon-docs-dedup | code_review | claude | sonnet | 2 | 157.1s | 656521 | ok |
| 2026-05-25T02:10:27.019Z | fix-ship-non-worktree-enoent | spec_review | codex | gpt-5.5 | 0 | 184.7s | 910920 | ok |
| 2026-05-25T02:14:10.026Z | fix-ship-non-worktree-enoent | spec | claude | opus | 0 | 223.0s | 1066461 | ok |
| 2026-05-25T02:16:31.468Z | fix-ship-non-worktree-enoent | spec_review | codex | gpt-5.5 | 1 | 141.4s | 2567771 | ok |
| 2026-05-25T02:17:26.605Z | fix-ship-non-worktree-enoent | spec | claude | opus | 0 | 55.1s | 754235 | ok |
| 2026-05-25T02:19:08.622Z | fix-ship-non-worktree-enoent | spec_review | codex | gpt-5.5 | 2 | 102.0s | 4084167 | ok |
| 2026-05-25T03:08:18.518Z | fix-ship-non-worktree-enoent | plan | claude | sonnet | 0 | 882.1s | 3032676 | ok |
| 2026-05-25T03:19:59.935Z | fix-ship-non-worktree-enoent | implement | codex | gpt-5.5 | 0 | 700.9s | 6811306 | ok |
| 2026-05-25T13:15:41.155Z | fix-ship-non-worktree-enoent | code_review | claude | sonnet | 0 | 215.6s | 510154 | ok |
| 2026-05-25T13:18:53.577Z | fix-ship-non-worktree-enoent | qa | claude | sonnet | 0 | 192.2s | 470367 | ok |
| 2026-05-25T17:40:33.145Z | worktree-canonical-task-state | spec_review | codex | gpt-5.5 | 0 | 257.6s | 2189767 | ok |
| 2026-05-25T17:46:25.695Z | worktree-canonical-task-state | spec | claude | opus | 0 | 352.5s | 2686919 | ok |
| 2026-05-25T17:48:14.929Z | worktree-canonical-task-state | spec_review | codex | gpt-5.5 | 1 | 109.2s | 3688127 | ok |
| 2026-05-25T17:51:13.799Z | worktree-canonical-task-state | spec | claude | opus | 0 | 178.9s | 1363820 | ok |
| 2026-05-25T20:04:52.069Z | worktree-canonical-task-state | spec_review | codex | gpt-5.5 | 2 | 89.1s | 5113595 | ok |
| 2026-05-25T20:07:24.199Z | worktree-canonical-task-state | spec | claude | opus | 0 | 152.1s | 1694495 | ok |
| 2026-05-25T20:10:13.663Z | worktree-canonical-task-state | spec_review | codex | gpt-5.5 | 3 | 169.5s | 6167542 | ok |
| 2026-05-25T20:12:26.404Z | worktree-canonical-task-state | spec | claude | opus | 0 | 132.7s | 2021778 | ok |
| 2026-05-25T20:14:45.081Z | worktree-canonical-task-state | spec_review | codex | gpt-5.5 | 4 | 138.7s | 7413993 | ok |
| 2026-05-25T20:17:47.500Z | worktree-canonical-task-state | spec | claude | opus | 0 | 182.4s | 2565222 | ok |
| 2026-05-25T22:50:36.750Z | worktree-canonical-task-state | spec_review | codex | gpt-5.5 | 5 | 100.9s | 9036433 | ok |
| 2026-05-25T22:58:16.827Z | worktree-canonical-task-state | plan | claude | sonnet | 0 | 460.1s | 1487520 | ok |
| 2026-05-25T23:10:09.414Z | worktree-canonical-task-state | implement | codex | gpt-5.5 | 0 | 712.1s | - | failed |
| 2026-05-25T23:52:00.618Z | worktree-canonical-task-state | implement | codex | gpt-5.5 | 1 | 155.3s | 29936536 | ok |
| 2026-05-25T23:55:18.569Z | worktree-canonical-task-state | code_review | claude | sonnet | 1 | 196.9s | 409725 | ok |
| 2026-05-26T00:00:09.099Z | worktree-canonical-task-state | qa | claude | sonnet | 0 | 290.3s | 1000966 | ok |
| 2026-05-26T02:17:30.635Z | orchestrator-survive-sighup | implement | codex | gpt-5.4-mini | 0 | 825.3s | 11271694 | ok |
| 2026-05-26T02:19:38.287Z | orchestrator-survive-sighup | code_review | claude | sonnet | 0 | 127.0s | 459008 | ok |
| 2026-05-26T02:22:25.693Z | orchestrator-survive-sighup | qa | claude | sonnet | 0 | 167.4s | 900549 | ok |
| 2026-05-26T03:52:08.763Z | preflight-exempt-telemetry | implement | codex | gpt-5.4-mini | 0 | 141.2s | 1196238 | ok |
| 2026-05-26T03:53:31.038Z | preflight-exempt-telemetry | code_review | claude | sonnet | 0 | 81.8s | 289703 | ok |
| 2026-05-26T03:55:49.374Z | preflight-exempt-telemetry | qa | claude | sonnet | 0 | 138.3s | 441413 | ok |
| 2026-05-26T06:25:06.610Z | codex-code-review-phase | spec_review | codex | gpt-5.5 | 0 | 250.5s | 2073498 | ok |
| 2026-05-26T06:33:22.678Z | codex-code-review-phase | spec | claude | opus | 0 | 496.1s | 2559216 | ok |
| 2026-05-26T06:35:32.474Z | codex-code-review-phase | spec_review | codex | gpt-5.5 | 1 | 129.8s | 4207347 | ok |
| 2026-05-26T06:38:39.243Z | codex-code-review-phase | spec | claude | opus | 0 | 186.8s | 2285890 | ok |
| 2026-05-26T06:40:15.639Z | codex-code-review-phase | spec_review | codex | gpt-5.5 | 2 | 96.4s | 5671038 | ok |
| 2026-05-26T06:41:58.069Z | codex-code-review-phase | spec | claude | opus | 0 | 102.4s | 1789972 | ok |
| 2026-05-26T06:43:04.287Z | codex-code-review-phase | spec_review | codex | gpt-5.5 | 3 | 66.2s | 6806882 | ok |
| 2026-05-26T06:52:01.123Z | codex-code-review-phase | plan | claude | sonnet | 0 | 536.8s | 3659376 | ok |
| 2026-05-29T12:01:18.095Z | base-divergence-gate | spec_review | codex | gpt-5.5 | 0 | 155.1s | 1042861 | ok |
| 2026-05-29T12:04:05.046Z | base-divergence-gate | spec_review | codex | gpt-5.5 | 1 | 69.2s | 1722827 | ok |
| 2026-05-29T15:19:47.330Z | base-divergence-gate | spec_review | codex | gpt-5.5 | 0 | 104.2s | 2859102 | ok |
| 2026-05-29T16:38:25.505Z | base-divergence-gate | spec_review | codex | gpt-5.5 | 1 | 83.6s | 4064945 | ok |
| 2026-05-29T16:41:59.817Z | base-divergence-gate | spec_review | codex | gpt-5.5 | 2 | 90.6s | 5481306 | ok |
| 2026-05-29T16:52:43.873Z | base-divergence-gate | plan | claude | sonnet | 0 | 394.2s | 1198291 | ok |
| 2026-05-29T17:10:50.094Z | base-divergence-gate | implement | codex | gpt-5.5 | 0 | 1085.4s | 7224796 | ok |
| 2026-05-29T17:13:57.889Z | base-divergence-gate | code_review | claude | opus | 0 | 187.2s | 1879437 | ok |
| 2026-05-29T17:18:10.281Z | base-divergence-gate | qa | claude | sonnet | 0 | 252.4s | 1108368 | ok |
| 2026-05-29T23:09:48.432Z | adopter-gitignore-sync | spec_review | codex | gpt-5.5 | 0 | 190.3s | 1131032 | ok |
| 2026-05-29T23:13:09.185Z | adopter-gitignore-sync | spec | claude | opus | 0 | 200.7s | 1199661 | ok |
| 2026-05-29T23:15:21.606Z | adopter-gitignore-sync | spec_review | codex | gpt-5.5 | 1 | 132.4s | 2317997 | ok |
| 2026-05-29T23:18:19.141Z | adopter-gitignore-sync | spec | claude | opus | 0 | 177.5s | 1048763 | ok |
| 2026-05-29T23:19:48.945Z | adopter-gitignore-sync | spec_review | codex | gpt-5.5 | 2 | 89.8s | 3422957 | ok |
| 2026-05-29T23:25:23.761Z | canon-watch | spec_review | codex | gpt-5.4-mini | 0 | 106.5s | 1250698 | ok |
| 2026-05-29T23:26:43.108Z | canon-watch | spec | claude | opus | 0 | 79.3s | 376154 | ok |
| 2026-05-29T23:28:31.600Z | canon-watch | spec_review | codex | gpt-5.4-mini | 1 | 108.5s | 2286211 | ok |
| 2026-05-29T23:30:09.698Z | canon-watch | spec | claude | opus | 0 | 98.1s | 695721 | ok |
| 2026-05-29T23:32:08.279Z | canon-watch | spec_review | codex | gpt-5.4-mini | 2 | 118.6s | 3794916 | ok |
| 2026-05-29T23:34:01.952Z | canon-watch | spec | claude | opus | 0 | 113.7s | 790930 | ok |
| 2026-05-30T00:19:09.888Z | canon-watch | spec_review | codex | gpt-5.4-mini | 3 | 128.6s | 5617886 | ok |
| 2026-05-30T00:23:11.742Z | canon-watch | spec | claude | opus | 0 | 241.8s | 1558657 | ok |
| 2026-05-30T00:26:56.586Z | canon-watch | spec_review | codex | gpt-5.4-mini | 4 | 224.8s | 6965314 | ok |
| 2026-05-30T00:28:32.643Z | canon-watch | spec | claude | opus | 0 | 96.1s | 1123557 | ok |
| 2026-05-30T00:32:15.741Z | canon-watch | spec_review | codex | gpt-5.4-mini | 5 | 223.1s | 8073999 | ok |
| 2026-05-30T00:33:26.256Z | canon-watch | spec | claude | opus | 0 | 70.5s | 890132 | ok |
| 2026-05-30T01:07:07.972Z | canon-watch | spec_review | codex | gpt-5.4-mini | 6 | 84.1s | 8868978 | ok |
| 2026-05-30T01:41:26.115Z | canon-watch | plan | claude | sonnet | 0 | 364.8s | 1043863 | ok |
| 2026-05-30T02:14:11.554Z | canon-watch | implement | codex | gpt-5.4-mini | 0 | 1964.7s | 26877227 | ok |
| 2026-05-30T02:14:15.425Z | canon-watch | implement | codex | gpt-5.4-mini | 0 | 3.3s | - | failed |
| 2026-05-30T03:01:03.476Z | canon-watch | implement | codex | gpt-5.4-mini | 0 | 184.2s | 28367508 | ok |
| 2026-05-30T03:08:03.094Z | canon-watch | code_review | claude | opus | 0 | 419.0s | 4560488 | ok |
| 2026-05-30T03:14:14.245Z | canon-watch | implement | codex | gpt-5.4-mini | 1 | 371.1s | 35306309 | ok |
| 2026-05-30T03:16:07.493Z | canon-watch | code_review | claude | opus | 1 | 112.7s | 2696400 | ok |
| 2026-05-30T03:21:41.143Z | canon-watch | qa | claude | sonnet | 0 | 333.6s | 2216604 | ok |
| 2026-05-30T05:42:56.397Z | canon-watch | implement | codex | gpt-5.4-mini | 0 | 622.3s | 43442075 | ok |
| 2026-05-30T05:46:21.208Z | canon-watch | code_review | claude | opus | 0 | 204.0s | 2515860 | ok |
| 2026-05-30T05:48:06.278Z | canon-watch | qa | claude | sonnet | 0 | 105.1s | 988234 | ok |
| 2026-05-30T19:57:14.979Z | adopter-gitignore-sync | plan | claude | sonnet | 0 | 303.6s | 969457 | ok |
| 2026-05-30T20:09:47.860Z | adopter-gitignore-sync | implement | codex | gpt-5.5 | 0 | 752.0s | 8208419 | ok |
| 2026-05-30T20:15:27.075Z | adopter-gitignore-sync | code_review | claude | opus | 0 | 338.7s | 3169271 | ok |
| 2026-05-30T20:19:38.974Z | adopter-gitignore-sync | qa | claude | sonnet | 0 | 251.9s | 979944 | ok |
| 2026-05-31T02:22:13.215Z | docs-refs-adopter-config | spec_review | codex | gpt-5.4-mini | 0 | 202.1s | 868734 | ok |
| 2026-05-31T03:34:29.831Z | docs-refs-adopter-config | plan | claude | sonnet | 0 | 425.0s | 929943 | ok |
| 2026-05-31T03:45:37.758Z | docs-refs-adopter-config | implement | codex | gpt-5.4-mini | 0 | 667.1s | 9362830 | ok |
| 2026-05-31T03:50:30.258Z | docs-refs-adopter-config | code_review | claude | sonnet | 0 | 291.9s | 976387 | ok |
| 2026-05-31T03:53:21.326Z | docs-refs-adopter-config | qa | claude | sonnet | 0 | 171.1s | 482748 | ok |
| 2026-05-31T04:48:04.898Z | docs-refs-adopter-config | implement | codex | gpt-5.4-mini | 0 | 272.3s | 13003079 | ok |
| 2026-05-31T04:52:43.877Z | docs-refs-adopter-config | code_review | claude | sonnet | 0 | 278.3s | 895949 | ok |
| 2026-05-31T04:54:33.407Z | docs-refs-adopter-config | qa | claude | sonnet | 0 | 109.5s | 475860 | ok |
| 2026-05-31T22:18:33.218Z | reroute-spec-review-symmetry | spec_review | codex | gpt-5.5 | 0 | 148.0s | 723064 | ok |
| 2026-05-31T22:21:21.826Z | reroute-spec-review-symmetry | spec | claude | opus | 0 | 168.6s | 1239431 | ok |
| 2026-05-31T22:23:37.835Z | reroute-spec-review-symmetry | spec_review | codex | gpt-5.5 | 1 | 136.0s | 1803702 | ok |
| 2026-05-31T22:26:49.534Z | reroute-spec-review-symmetry | spec | claude | opus | 0 | 191.7s | 1271401 | ok |
| 2026-05-31T22:28:45.162Z | reroute-spec-review-symmetry | spec_review | codex | gpt-5.5 | 2 | 115.6s | 3431927 | ok |
| 2026-05-31T23:02:52.947Z | reroute-spec-review-symmetry | plan | claude | sonnet | 0 | 423.6s | 1075042 | ok |
| 2026-05-31T23:27:44.572Z | reroute-spec-review-symmetry | implement | codex | gpt-5.5 | 0 | 1490.8s | 18337273 | ok |
| 2026-06-01T00:42:29.917Z | reroute-spec-review-symmetry | code_review | claude | opus | 0 | 301.6s | 5150277 | ok |
| 2026-06-01T00:46:53.873Z | reroute-spec-review-symmetry | qa | claude | sonnet | 0 | 263.9s | 768486 | ok |
| 2026-06-01T06:50:28.424Z | watch-worktree-flip-false-idle | spec_review | codex | gpt-5.4-mini | 0 | 225.5s | 1310274 | ok |
| 2026-06-01T06:55:42.767Z | reset-preflight-counter-on-changes-requested | spec_review | codex | gpt-5.5 | 0 | 160.9s | 857978 | ok |
| 2026-06-01T06:56:28.006Z | watch-worktree-flip-false-idle | spec_review | codex | gpt-5.4-mini | 1 | 174.3s | 2750486 | ok |
| 2026-06-01T07:03:10.786Z | reset-preflight-counter-on-changes-requested | plan | claude | sonnet | 0 | 343.1s | 654446 | ok |
| 2026-06-01T07:09:24.276Z | watch-worktree-flip-false-idle | plan | claude | sonnet | 0 | 575.5s | 1348440 | ok |
| 2026-06-01T07:13:02.272Z | reset-preflight-counter-on-changes-requested | implement | codex | gpt-5.5 | 0 | 293.2s | 2506456 | ok |
| 2026-06-01T07:13:51.457Z | retire-release-init | spec_review | codex | gpt-5.4-mini | 0 | 131.0s | 545056 | ok |
| 2026-06-01T07:15:04.531Z | reset-preflight-counter-on-changes-requested | code_review | claude | opus | 0 | 121.6s | 1043527 | ok |
| 2026-06-01T07:17:04.480Z | reset-preflight-counter-on-changes-requested | qa | claude | sonnet | 0 | 119.9s | 488605 | ok |
| 2026-06-01T07:18:22.757Z | retire-release-init | plan | claude | sonnet | 0 | 226.5s | 821604 | ok |
| 2026-06-01T07:22:31.671Z | watch-worktree-flip-false-idle | implement | codex | gpt-5.4-mini | 0 | 786.4s | 8032457 | ok |
| 2026-06-01T07:26:20.072Z | watch-worktree-flip-false-idle | code_review | claude | sonnet | 0 | 227.7s | 858968 | ok |
| 2026-06-01T07:28:26.355Z | watch-worktree-flip-false-idle | qa | claude | sonnet | 0 | 126.3s | 550994 | ok |
| 2026-06-01T07:30:52.248Z | retire-release-init | implement | codex | gpt-5.4-mini | 0 | 748.6s | 10879473 | ok |
| 2026-06-01T07:32:26.883Z | retire-release-init | implement | codex | gpt-5.4-mini | 0 | 93.9s | 11318580 | ok |
| 2026-06-01T07:39:15.065Z | retire-release-init | code_review | claude | sonnet | 0 | 407.4s | 2710334 | ok |
| 2026-06-01T07:41:02.755Z | retire-release-init | qa | claude | sonnet | 0 | 107.7s | 630236 | ok |
| 2026-06-01T12:33:53.944Z | watch-worktree-flip-false-idle | spec_review | codex | gpt-5.4-mini | 0 | 118.4s | 428928 | ok |
| 2026-06-01T12:35:15.054Z | watch-worktree-flip-false-idle | plan | claude | sonnet | 0 | 81.1s | 264785 | ok |
| 2026-06-01T12:43:39.010Z | watch-worktree-flip-false-idle | implement | codex | gpt-5.4-mini | 0 | 503.9s | 12760771 | ok |
| 2026-06-01T12:48:10.567Z | watch-worktree-flip-false-idle | implement | codex | gpt-5.4-mini | 0 | 271.0s | 15160809 | ok |
| 2026-06-01T12:51:18.887Z | watch-worktree-flip-false-idle | code_review | claude | sonnet | 0 | 187.7s | 604468 | ok |
| 2026-06-01T12:54:21.693Z | watch-worktree-flip-false-idle | qa | claude | sonnet | 0 | 182.8s | 511852 | ok |
| 2026-06-01T15:35:24.889Z | retire-codex-md | spec_review | codex | gpt-5.4-mini | 0 | 173.0s | 1290723 | ok |
| 2026-06-01T15:37:40.481Z | retire-codex-md | spec | claude | opus | 0 | 135.6s | 379476 | ok |
| 2026-06-01T15:41:17.528Z | retire-codex-md | spec_review | codex | gpt-5.4-mini | 1 | 217.0s | 2415636 | ok |
| 2026-06-01T15:54:12.728Z | retire-codex-md | plan | claude | sonnet | 0 | 321.2s | 1313891 | ok |
| 2026-06-01T16:05:04.351Z | retire-codex-md | implement | codex | gpt-5.4-mini | 0 | 650.7s | 8715861 | ok |
| 2026-06-01T16:12:30.181Z | retire-codex-md | code_review | claude | opus | 0 | 445.1s | 2096340 | ok |
| 2026-06-01T16:18:44.300Z | retire-codex-md | implement | codex | gpt-5.4-mini | 1 | 374.1s | 13481591 | ok |
| 2026-06-01T16:21:04.128Z | retire-codex-md | code_review | claude | opus | 1 | 139.0s | 1158589 | ok |
| 2026-06-01T16:24:30.583Z | retire-codex-md | qa | claude | sonnet | 0 | 206.4s | 739014 | ok |
| 2026-06-02T01:03:01.995Z | release-agnostic-surface | spec_review | codex | gpt-5.4-mini | 0 | 133.9s | 488295 | ok |
| 2026-06-02T01:06:11.423Z | release-agnostic-surface | spec | claude | opus | 0 | 189.4s | 1035811 | ok |
| 2026-06-02T01:07:39.928Z | release-agnostic-surface | spec_review | codex | gpt-5.4-mini | 1 | 88.5s | 1075208 | ok |
| 2026-06-02T01:09:00.643Z | release-agnostic-surface | spec | claude | opus | 0 | 80.7s | 907744 | ok |
| 2026-06-02T01:10:46.337Z | release-agnostic-surface | spec_review | codex | gpt-5.4-mini | 2 | 105.7s | 1663221 | ok |
| 2026-06-02T02:01:21.368Z | qa-drafts-pr-body | spec_review | codex | gpt-5.4-mini | 0 | 182.3s | 1000689 | ok |
| 2026-06-02T02:02:30.078Z | qa-drafts-pr-body | spec | claude | opus | 0 | 68.7s | 510232 | ok |
| 2026-06-02T02:04:20.906Z | qa-drafts-pr-body | spec_review | codex | gpt-5.4-mini | 1 | 110.8s | 2107534 | ok |
| 2026-06-02T02:17:53.167Z | qa-drafts-pr-body | plan | claude | sonnet | 0 | 454.1s | 3018115 | ok |
| 2026-06-02T02:32:37.323Z | qa-drafts-pr-body | implement | codex | gpt-5.4-mini | 0 | 883.3s | 14032432 | ok |
| 2026-06-02T02:36:20.124Z | qa-drafts-pr-body | code_review | claude | sonnet | 0 | 222.1s | 1039897 | ok |
| 2026-06-02T02:40:13.387Z | qa-drafts-pr-body | qa | claude | sonnet | 0 | 233.3s | 988878 | ok |
| 2026-06-04T01:25:43.160Z | release-agnostic-surface | plan | claude | sonnet | 0 | 221.4s | 796590 | ok |
| 2026-06-04T01:32:26.798Z | release-agnostic-surface | implement | codex | gpt-5.4-mini | 0 | 402.7s | 3564560 | ok |
| 2026-06-04T01:37:24.076Z | release-agnostic-surface | code_review | claude | sonnet | 0 | 296.6s | 559220 | ok |
| 2026-06-04T01:43:07.305Z | release-agnostic-surface | implement | codex | gpt-5.4-mini | 1 | 343.2s | 7037986 | ok |
| 2026-06-04T01:45:03.373Z | release-agnostic-surface | code_review | claude | sonnet | 1 | 115.5s | 532618 | ok |
| 2026-06-04T01:48:44.547Z | release-agnostic-surface | qa | claude | sonnet | 0 | 221.2s | 919930 | ok |
| 2026-06-04T02:52:57.930Z | release-agnostic-surface | spec_review | codex | gpt-5.4-mini | 0 | 57.3s | 231123 | ok |
| 2026-06-04T02:54:27.099Z | release-agnostic-surface | plan | claude | sonnet | 0 | 89.2s | 284093 | ok |
| 2026-06-04T02:58:00.450Z | release-agnostic-surface | implement | codex | gpt-5.4-mini | 0 | 213.3s | 8624468 | ok |
| 2026-06-04T03:00:17.532Z | release-agnostic-surface | code_review | claude | sonnet | 0 | 136.3s | 1022837 | ok |
| 2026-06-04T03:01:55.274Z | release-agnostic-surface | qa | claude | sonnet | 0 | 97.7s | 440660 | ok |
| 2026-06-04T03:30:29.775Z | release-agnostic-surface | spec_review | codex | gpt-5.4-mini | 0 | 78.3s | 315279 | ok |
| 2026-06-04T03:33:54.503Z | release-agnostic-surface | spec_review | codex | gpt-5.4-mini | 1 | 103.5s | 919839 | ok |
| 2026-06-04T03:35:47.117Z | release-agnostic-surface | plan | claude | sonnet | 0 | 112.6s | 286820 | ok |
| 2026-06-04T03:40:35.289Z | release-agnostic-surface | implement | codex | gpt-5.4-mini | 0 | 288.1s | 12519250 | ok |
| 2026-06-04T03:46:15.419Z | release-agnostic-surface | code_review | claude | sonnet | 0 | 339.5s | 648889 | ok |
| 2026-06-04T03:49:37.812Z | release-agnostic-surface | qa | claude | sonnet | 0 | 202.4s | 801917 | ok |
| 2026-06-04T04:54:04.353Z | reroute-latest-amendment-section | implement | codex | gpt-5.4-mini | 0 | 278.3s | 1587505 | ok |
| 2026-06-04T04:56:59.029Z | reroute-latest-amendment-section | code_review | claude | sonnet | 0 | 174.1s | 433150 | ok |
| 2026-06-04T04:59:14.716Z | reroute-latest-amendment-section | qa | claude | sonnet | 0 | 135.7s | 692572 | ok |
| 2026-06-04T05:43:11.888Z | pr-body-completeness-guards | implement | codex | gpt-5.4-mini | 0 | 261.4s | 3018040 | ok |
| 2026-06-04T05:45:14.165Z | pr-body-completeness-guards | code_review | claude | sonnet | 0 | 121.6s | 394786 | ok |
| 2026-06-04T05:47:46.191Z | pr-body-completeness-guards | qa | claude | sonnet | 0 | 152.0s | 769856 | ok |
| 2026-06-05T03:36:19.352Z | multi-agent-code-review | spec_review | codex | gpt-5.5 | 0 | 228.2s | 1595465 | ok |
| 2026-06-05T03:46:59.727Z | preflight-failure-routing | spec_review | codex | gpt-5.5 | 0 | 180.8s | 1238206 | ok |
| 2026-06-05T03:48:24.539Z | multi-agent-code-review | spec_review | codex | gpt-5.5 | 1 | 147.4s | 3231491 | ok |
| 2026-06-05T03:51:12.464Z | preflight-failure-routing | spec | claude | opus | 0 | 252.7s | 1494457 | ok |
| 2026-06-05T03:52:58.622Z | preflight-failure-routing | spec_review | codex | gpt-5.5 | 1 | 106.1s | 2551606 | ok |
| 2026-06-05T03:54:45.898Z | multi-agent-code-review | spec_review | codex | gpt-5.5 | 2 | 71.4s | 4559421 | ok |
| 2026-06-05T03:55:21.651Z | preflight-failure-routing | spec | claude | opus | 0 | 143.0s | 1237279 | ok |
| 2026-06-05T03:56:25.243Z | preflight-failure-routing | spec_review | codex | gpt-5.5 | 2 | 63.6s | 3553802 | ok |
| 2026-06-05T03:57:31.625Z | multi-agent-code-review | spec_review | codex | gpt-5.5 | 3 | 68.5s | 6008245 | ok |
| 2026-06-05T04:07:05.435Z | preflight-failure-routing | plan | claude | sonnet | 0 | 576.5s | 1495163 | ok |
| 2026-06-05T04:20:22.687Z | preflight-failure-routing | implement | codex | gpt-5.5 | 0 | 796.4s | 8143419 | ok |
| 2026-06-05T04:26:01.595Z | preflight-failure-routing | code_review | claude | opus | 0 | 338.4s | 2893066 | ok |
| 2026-06-05T04:30:43.318Z | preflight-failure-routing | qa | claude | sonnet | 0 | 281.7s | 1590266 | ok |
| 2026-06-05T18:10:57.019Z | preflight-failure-routing | spec_review | codex | gpt-5.5 | 0 | 80.3s | 483000 | ok |
| 2026-06-05T18:13:45.239Z | preflight-failure-routing | spec_review | codex | gpt-5.5 | 1 | 94.0s | 960244 | ok |
| 2026-06-05T18:16:03.234Z | preflight-failure-routing | plan | claude | sonnet | 0 | 138.0s | 236775 | ok |
| 2026-06-05T18:25:33.172Z | preflight-failure-routing | implement | codex | gpt-5.5 | 0 | 569.9s | 11802728 | ok |
| 2026-06-05T18:32:38.766Z | preflight-failure-routing | code_review | claude | opus | 0 | 424.9s | 4281899 | ok |
| 2026-06-05T18:34:11.952Z | preflight-failure-routing | qa | claude | sonnet | 0 | 93.2s | 662575 | ok |
| 2026-06-05T19:41:33.056Z | preflight-failure-routing | spec_review | codex | gpt-5.5 | 0 | 87.7s | 567668 | ok |
| 2026-06-05T19:42:25.650Z | preflight-failure-routing | spec_review | codex | gpt-5.5 | 1 | 45.2s | 1037637 | ok |
| 2026-06-05T19:43:44.008Z | preflight-failure-routing | spec_review | codex | gpt-5.5 | 2 | 54.3s | 1603682 | ok |
| 2026-06-05T19:45:14.234Z | preflight-failure-routing | plan | claude | sonnet | 0 | 90.2s | 361986 | ok |
| 2026-06-05T19:49:21.917Z | preflight-failure-routing | implement | codex | gpt-5.5 | 0 | 247.6s | 15010503 | ok |
| 2026-06-05T19:56:21.324Z | preflight-failure-routing | code_review | claude | opus | 0 | 418.8s | 3070158 | ok |
| 2026-06-05T19:58:46.081Z | preflight-failure-routing | qa | claude | sonnet | 0 | 144.8s | 640840 | ok |
| 2026-06-05T21:36:18.457Z | preflight-failure-routing | spec_review | codex | gpt-5.5 | 0 | 71.7s | 493901 | ok |
| 2026-06-05T21:37:18.990Z | preflight-failure-routing | spec_review | codex | gpt-5.5 | 1 | 52.5s | 1034882 | ok |
| 2026-06-05T21:39:21.376Z | preflight-failure-routing | spec_review | codex | gpt-5.5 | 2 | 78.9s | 1832872 | ok |
| 2026-06-05T21:40:55.780Z | preflight-failure-routing | plan | claude | sonnet | 0 | 94.4s | 527073 | ok |
| 2026-06-05T21:44:38.234Z | preflight-failure-routing | implement | codex | gpt-5.5 | 0 | 222.4s | 18920368 | ok |
| 2026-06-05T21:50:01.361Z | preflight-failure-routing | code_review | claude | opus | 0 | 322.4s | 2352972 | ok |
| 2026-06-05T21:52:44.437Z | preflight-failure-routing | qa | claude | sonnet | 0 | 163.1s | 650345 | ok |
| 2026-06-06T02:52:07.901Z | multi-agent-code-review | plan | claude | sonnet | 0 | 543.0s | 1549472 | ok |
| 2026-06-06T03:12:47.437Z | multi-agent-code-review | implement | codex | gpt-5.5 | 0 | 1050.9s | 11518413 | ok |
| 2026-06-06T03:22:43.720Z | multi-agent-code-review | code_review | claude | opus | 0 | 398.2s | 3047390 | ok |
| 2026-06-06T03:28:11.094Z | multi-agent-code-review | qa | claude | sonnet | 0 | 313.1s | 1687380 | ok |
| 2026-06-06T13:51:04.590Z | bundle-preflight-atomic-rejection | spec_review | codex | gpt-5.5 | 0 | 134.4s | 884535 | ok |
| 2026-06-06T13:57:36.351Z | bundle-preflight-atomic-rejection | spec | claude | opus | 0 | 391.8s | 2427137 | ok |
| 2026-06-06T13:59:57.811Z | bundle-preflight-atomic-rejection | spec_review | codex | gpt-5.5 | 1 | 141.5s | 2383074 | ok |
| 2026-06-06T14:10:36.962Z | bundle-preflight-atomic-rejection | spec | claude | opus | 0 | 639.1s | 3605527 | ok |
| 2026-06-06T14:12:07.847Z | bundle-preflight-atomic-rejection | spec_review | codex | gpt-5.5 | 2 | 90.9s | 3536398 | ok |
| 2026-06-06T14:16:53.824Z | bundle-preflight-atomic-rejection | plan | claude | sonnet | 0 | 227.5s | 1162972 | ok |
| 2026-06-06T14:27:54.635Z | bundle-preflight-atomic-rejection | implement | codex | gpt-5.5 | 0 | 659.8s | 4779314 | ok |
| 2026-06-06T14:32:50.773Z | bundle-preflight-atomic-rejection | code_review | claude | opus | 0 | 295.5s | 1780309 | ok |
| 2026-06-06T14:36:42.308Z | bundle-preflight-atomic-rejection | qa | claude | sonnet | 0 | 231.5s | 1270509 | ok |
| 2026-06-07T01:59:19.695Z | ship-merge-proof | spec_review | codex | gpt-5.5 | 0 | 179.5s | 1113141 | ok |
| 2026-06-07T02:03:56.679Z | ship-merge-proof | spec_review | codex | gpt-5.5 | 1 | 124.2s | 2296585 | ok |
| 2026-06-07T03:01:29.942Z | ship-merge-proof | spec_review | codex | gpt-5.5 | 0 | 94.7s | 3605761 | ok |
| 2026-06-07T03:14:47.681Z | ship-merge-proof | plan | claude | sonnet | 0 | 635.4s | 1822382 | ok |
| 2026-06-07T03:46:23.729Z | ship-merge-proof | implement | codex | gpt-5.5 | 0 | 1895.2s | 14524216 | ok |
| 2026-06-07T04:09:53.162Z | ship-merge-proof | code_review | claude | opus | 0 | 443.0s | 838615 | ok |
| 2026-06-07T04:14:22.830Z | ship-merge-proof | qa | claude | sonnet | 0 | 269.7s | 852398 | ok |
| 2026-06-07T04:47:46.535Z | ship-merge-proof | spec_review | codex | gpt-5.5 | 0 | 98.4s | 634200 | ok |
| 2026-06-07T04:49:32.838Z | ship-merge-proof | plan | claude | sonnet | 0 | 106.3s | 299018 | ok |
| 2026-06-07T04:58:42.023Z | ship-merge-proof | implement | codex | gpt-5.5 | 0 | 549.1s | 19461029 | ok |
| 2026-06-07T05:11:12.499Z | ship-merge-proof | qa | claude | sonnet | 0 | 281.7s | 868795 | ok |
| 2026-06-08T02:37:49.533Z | upgrade-template-override-nudge | spec_review | codex | gpt-5.4-mini | 0 | 219.9s | 1503611 | ok |
| 2026-06-08T02:39:28.628Z | upgrade-template-override-nudge | spec | claude | opus | 0 | 99.1s | 425348 | ok |
| 2026-06-08T02:41:58.454Z | upgrade-template-override-nudge | spec_review | codex | gpt-5.4-mini | 1 | 149.8s | 2633777 | ok |
| 2026-06-08T02:47:16.659Z | upgrade-template-override-nudge | spec | claude | opus | 0 | 318.2s | 2228367 | ok |
| 2026-06-08T02:49:08.508Z | upgrade-template-override-nudge | spec_review | codex | gpt-5.4-mini | 2 | 111.8s | 3694420 | ok |
| 2026-06-08T03:10:16.698Z | upgrade-template-override-nudge | plan | claude | sonnet | 0 | 270.8s | 972836 | ok |
| 2026-06-08T03:19:56.752Z | upgrade-template-override-nudge | implement | codex | gpt-5.4-mini | 0 | 579.2s | 5170962 | ok |
| 2026-06-08T03:34:35.811Z | upgrade-template-override-nudge | code_review | claude | sonnet | 0 | 878.5s | 587793 | ok |
| 2026-06-08T03:50:02.118Z | upgrade-template-override-nudge | code_review | claude | sonnet | 0 | 566.9s | 565623 | ok |
| 2026-06-08T03:54:04.827Z | upgrade-template-override-nudge | implement | codex | gpt-5.4-mini | 1 | 242.7s | 9081539 | ok |
| 2026-06-08T04:05:34.835Z | upgrade-template-override-nudge | code_review | claude | sonnet | 1 | 689.5s | 801090 | ok |
| 2026-06-08T04:09:35.773Z | upgrade-template-override-nudge | qa | claude | sonnet | 0 | 240.9s | 1372547 | ok |
| 2026-06-08T04:39:35.692Z | upgrade-template-override-nudge | spec_review | codex | gpt-5.4-mini | 0 | 40.5s | 347366 | ok |
| 2026-06-08T04:40:51.520Z | upgrade-template-override-nudge | plan | claude | sonnet | 0 | 75.8s | 357169 | ok |
| 2026-06-08T04:45:28.079Z | upgrade-template-override-nudge | implement | codex | gpt-5.4-mini | 0 | 276.5s | 11180698 | ok |
| 2026-06-08T04:53:14.971Z | upgrade-template-override-nudge | code_review | claude | sonnet | 0 | 466.3s | 626180 | ok |
| 2026-06-08T04:56:48.259Z | upgrade-template-override-nudge | qa | claude | sonnet | 0 | 213.3s | 1184590 | ok |
| 2026-06-08T14:00:24.116Z | operator-review-recovery | spec_review | codex | gpt-5.5 | 0 | 195.5s | 1301588 | ok |
| 2026-06-08T14:12:13.604Z | operator-review-recovery | spec | claude | opus | 0 | 709.5s | 4475197 | ok |
| 2026-06-08T14:14:48.866Z | operator-review-recovery | spec_review | codex | gpt-5.5 | 1 | 155.3s | 2593163 | ok |
| 2026-06-08T14:19:40.479Z | operator-review-recovery | spec | claude | opus | 0 | 291.6s | 1611682 | ok |
| 2026-06-08T14:21:25.848Z | operator-review-recovery | spec_review | codex | gpt-5.5 | 2 | 105.4s | 3941670 | ok |
| 2026-06-08T14:47:36.196Z | operator-review-recovery | spec_review | codex | gpt-5.5 | 3 | 71.0s | 5271935 | ok |
| 2026-06-08T15:24:29.074Z | operator-review-recovery | plan | claude | sonnet | 0 | 572.0s | 1528653 | ok |
| 2026-06-08T15:36:54.479Z | operator-review-recovery | implement | codex | gpt-5.5 | 0 | 744.4s | 7660831 | ok |
| 2026-06-08T16:02:35.658Z | operator-review-recovery | code_review | claude | opus | 0 | 632.0s | 987886 | ok |
| 2026-06-08T16:07:13.572Z | operator-review-recovery | qa | claude | sonnet | 0 | 277.9s | 1212460 | ok |
| 2026-06-08T19:35:23.547Z | v1.11-harness-cleanup | spec_review | codex | gpt-5.4-mini | 0 | 222.5s | 1754840 | ok |
| 2026-06-08T19:46:29.474Z | v1.11-harness-cleanup | spec | claude | opus | 0 | 665.9s | 4292911 | ok |
| 2026-06-08T19:48:38.945Z | v1.11-harness-cleanup | spec_review | codex | gpt-5.4-mini | 1 | 129.5s | 2410132 | ok |
| 2026-06-08T20:01:22.190Z | v1.11-harness-cleanup | plan | claude | sonnet | 0 | 583.2s | 1671225 | ok |
| 2026-06-08T20:19:07.802Z | v1.11-harness-cleanup | implement | codex | gpt-5.4-mini | 0 | 902.4s | 12658790 | ok |
| 2026-06-08T20:33:53.303Z | v1.11-harness-cleanup | code_review | claude | sonnet | 0 | 884.8s | 837637 | ok |
| 2026-06-08T20:38:07.870Z | v1.11-harness-cleanup | qa | claude | sonnet | 0 | 254.6s | 1467270 | ok |
| 2026-06-09T00:30:25.450Z | v1.11-harness-cleanup | spec_review | codex | gpt-5.4-mini | 0 | 156.6s | 741399 | ok |
| 2026-06-09T00:32:55.558Z | v1.11-harness-cleanup | plan | claude | sonnet | 0 | 150.1s | 577568 | ok |
| 2026-06-09T00:58:48.645Z | v1.11-harness-cleanup | implement | codex | gpt-5.4-mini | 0 | 706.6s | 23578402 | ok |
| 2026-06-09T01:01:42.352Z | v1.11-harness-cleanup | implement | codex | gpt-5.4-mini | 0 | 173.0s | 24435236 | ok |
| 2026-06-09T01:02:55.230Z | v1.11-harness-cleanup | implement | codex | gpt-5.4-mini | 0 | 72.2s | 25047025 | ok |
| 2026-06-09T01:16:44.106Z | v1.11-harness-cleanup | code_review | claude | sonnet | 0 | 828.0s | 560209 | ok |
| 2026-06-09T01:23:52.392Z | v1.11-harness-cleanup | qa | claude | sonnet | 0 | 428.3s | 1047964 | ok |
| 2026-06-09T05:07:25.848Z | v1.11-harness-cleanup | spec_review | codex | gpt-5.4-mini | 0 | 94.6s | 499772 | ok |
| 2026-06-09T05:09:53.715Z | v1.11-harness-cleanup | plan | claude | sonnet | 0 | 147.9s | 984063 | ok |
| 2026-06-09T06:07:33.472Z | v1.11-harness-cleanup | implement | codex | gpt-5.4-mini | 0 | 1444.3s | 57931042 | ok |
| 2026-06-09T06:25:03.582Z | v1.11-harness-cleanup | code_review | claude | sonnet | 0 | 1049.2s | 1561714 | ok |
| 2026-06-09T06:26:46.377Z | v1.11-harness-cleanup | implement | codex | gpt-5.4-mini | 1 | 102.8s | 60719467 | ok |
| 2026-06-09T06:38:11.241Z | v1.11-harness-cleanup | code_review | claude | sonnet | 1 | 684.2s | 916783 | ok |
| 2026-06-09T06:43:47.568Z | v1.11-harness-cleanup | qa | claude | sonnet | 0 | 336.3s | 1427951 | ok |
| 2026-06-10T02:06:05.064Z | v1.11-harness-cleanup | spec_review | codex | gpt-5.4-mini | 0 | 79.7s | 488025 | ok |
| 2026-06-10T02:07:33.817Z | v1.11-harness-cleanup | plan | claude | sonnet | 0 | 88.8s | 686864 | ok |
| 2026-06-10T02:08:25.680Z | v1.11-harness-cleanup | implement | codex | gpt-5.4-mini | 0 | 51.8s | 61005082 | ok |
| 2026-06-10T02:17:28.003Z | v1.11-harness-cleanup | code_review | claude | sonnet | 0 | 541.4s | 575937 | ok |
| 2026-06-10T02:19:34.175Z | v1.11-harness-cleanup | implement | codex | gpt-5.4-mini | 1 | 126.1s | 62370894 | ok |
| 2026-06-10T02:26:31.908Z | v1.11-harness-cleanup | code_review | claude | sonnet | 1 | 417.0s | 887490 | ok |
| 2026-06-10T03:26:00.299Z | v1.11-harness-cleanup | implement | codex | gpt-5.4-mini | 2 | 2332.2s | 81918126 | ok |
| 2026-06-10T03:49:11.625Z | v1.11-harness-cleanup | code_review | claude | sonnet | 2 | 1390.6s | 1689117 | ok |
| 2026-06-10T04:07:20.054Z | v1.11-harness-cleanup | implement | codex | gpt-5.4-mini | 3 | 1088.4s | 94639533 | ok |
| 2026-06-10T04:29:18.591Z | v1.11-harness-cleanup | code_review | claude | sonnet | 3 | 845.5s | 1177551 | ok |
| 2026-06-10T04:34:29.954Z | v1.11-harness-cleanup | qa | claude | sonnet | 0 | 311.4s | 1300743 | ok |
| 2026-06-10T18:17:13.143Z | recovery-surface-hardening | spec_review | codex | gpt-5.5 | 0 | 197.7s | 1338455 | ok |
| 2026-06-10T18:23:23.051Z | recovery-surface-hardening | plan | claude | sonnet | 0 | 369.9s | 1111840 | ok |
| 2026-06-10T18:31:45.278Z | recovery-surface-hardening | implement | codex | gpt-5.5 | 0 | 501.3s | 4436543 | ok |
| 2026-06-10T18:40:39.743Z | recovery-surface-hardening | code_review | claude | opus | 0 | 534.0s | 798426 | ok |
| 2026-06-10T18:43:58.179Z | recovery-surface-hardening | qa | claude | sonnet | 0 | 198.4s | 855847 | ok |
| 2026-06-11T09:42:51.563Z | recovery-surface-hardening | spec_review | codex | gpt-5.5 | 0 | 113.6s | 606341 | ok |
| 2026-06-11T09:54:11.293Z | recovery-surface-hardening | spec_review | codex | gpt-5.5 | 1 | 67.6s | 1322938 | ok |
| 2026-06-11T09:57:07.244Z | recovery-surface-hardening | plan | claude | sonnet | 0 | 175.9s | 816765 | ok |
| 2026-06-11T10:04:26.719Z | recovery-surface-hardening | implement | codex | gpt-5.5 | 0 | 439.4s | 9477291 | ok |
| 2026-06-11T10:12:14.293Z | recovery-surface-hardening | code_review | claude | opus | 0 | 466.9s | 1361631 | ok |
| 2026-06-11T10:16:42.067Z | recovery-surface-hardening | qa | claude | sonnet | 0 | 267.8s | 648575 | ok |
| 2026-06-10T18:41:28.663Z | implement-done-evidence-guard+orchestrator-exit-logging | implement | codex | gpt-5.4-mini | 0 | 1645.3s | 24712448 | ok |
| 2026-06-10T18:52:59.977Z | implement-done-evidence-guard+orchestrator-exit-logging | code_review | claude | sonnet | 0 | 690.6s | 1172356 | ok |
| 2026-06-10T18:56:59.336Z | implement-done-evidence-guard+orchestrator-exit-logging | qa | claude | sonnet | 0 | 239.3s | 1526334 | ok |
| 2026-06-12T02:48:35.997Z | qa-end-commit | spec_review | codex | gpt-5.5 | 0 | 160.4s | 1045944 | ok |
| 2026-06-12T02:56:43.947Z | qa-end-commit | spec | claude | opus | 0 | 487.9s | 1734513 | ok |
| 2026-06-12T03:07:06.174Z | qa-end-commit | plan | claude | sonnet | 0 | 381.1s | 1832281 | ok |
| 2026-06-12T02:54:52.598Z | push-upstream-tracking | implement | codex | gpt-5.4-mini | 0 | 532.8s | 7068688 | ok |
| 2026-06-12T03:04:53.042Z | push-upstream-tracking | code_review | claude | sonnet | 0 | 599.9s | 880312 | ok |
| 2026-06-12T03:07:41.872Z | push-upstream-tracking | qa | claude | sonnet | 0 | 168.8s | 851003 | ok |
| 2026-06-12T03:15:02.537Z | code-review-counter-reset-helper | implement | codex | gpt-5.4-mini | 0 | 352.5s | 3949849 | ok |
| 2026-06-12T03:21:10.331Z | code-review-counter-reset-helper | implement | codex | gpt-5.4-mini | 0 | 367.2s | 5340077 | ok |
| 2026-06-12T03:30:30.790Z | code-review-counter-reset-helper | code_review | claude | sonnet | 0 | 559.7s | 470467 | ok |
| 2026-06-12T03:33:38.609Z | code-review-counter-reset-helper | qa | claude | sonnet | 0 | 187.8s | 891368 | ok |
| 2026-06-12T05:10:38.849Z | qa-end-commit | implement | codex | gpt-5.5 | 0 | 534.0s | 5835257 | ok |
| 2026-06-12T05:20:32.030Z | qa-end-commit | code_review | claude | opus | 0 | 592.6s | 717523 | ok |
| 2026-06-12T05:24:30.041Z | qa-end-commit | qa | claude | sonnet | 0 | 238.0s | 1613599 | ok |
| 2026-06-13T03:57:32.253Z | docs-refs-validate-cited-paths | implement | codex | gpt-5.4-mini | 0 | 264.7s | 3130521 | ok |
| 2026-06-13T04:03:51.719Z | docs-refs-validate-cited-paths | code_review | claude | sonnet | 0 | 325.9s | 449217 | ok |
| 2026-06-13T04:06:04.867Z | docs-refs-validate-cited-paths | qa | claude | sonnet | 0 | 133.1s | 716094 | ok |
| 2026-06-13T18:45:52.003Z | docs-refs-validate-cited-paths | implement | codex | gpt-5.4-mini | 0 | 695.5s | 14661750 | ok |
| 2026-06-13T21:54:23.961Z | docs-refs-validate-cited-paths | code_review | claude | sonnet | 0 | 360.9s | 470007 | ok |
| 2026-06-13T21:57:52.460Z | docs-refs-validate-cited-paths | qa | claude | sonnet | 0 | 208.5s | 857951 | ok |
| 2026-06-14T03:44:57.452Z | docs-refs-validate-cited-paths | implement | codex | gpt-5.4-mini | 0 | 186.0s | 18205576 | ok |
| 2026-06-14T04:51:12.808Z | docs-refs-validate-cited-paths | code_review | claude | sonnet | 0 | 440.3s | 743123 | ok |
| 2026-06-14T04:52:40.639Z | docs-refs-validate-cited-paths | qa | claude | sonnet | 0 | 87.8s | 473222 | ok |
| 2026-06-14T05:20:30.827Z | docs-refs-validate-cited-paths | implement | codex | gpt-5.4-mini | 0 | 251.5s | 22143581 | ok |
| 2026-06-14T05:32:03.165Z | docs-refs-validate-cited-paths | code_review | claude | sonnet | 0 | 691.8s | 1049726 | ok |
| 2026-06-14T05:35:50.931Z | docs-refs-validate-cited-paths | qa | claude | sonnet | 0 | 227.8s | 1045472 | ok |
| 2026-06-14T18:03:24.266Z | reroute-detaches-before-loop | spec_review | codex | gpt-5.5 | 0 | 155.7s | 1109527 | ok |
| 2026-06-14T18:27:56.404Z | reroute-detaches-before-loop | plan | claude | sonnet | 0 | 382.3s | 1236524 | ok |
| 2026-06-14T18:37:56.070Z | reroute-detaches-before-loop | implement | codex | gpt-5.5 | 0 | 598.9s | 5608497 | ok |
| 2026-06-14T18:44:23.791Z | reroute-detaches-before-loop | code_review | claude | opus | 0 | 387.1s | 679935 | ok |
| 2026-06-14T18:48:44.216Z | reroute-detaches-before-loop | qa | claude | sonnet | 0 | 260.4s | 2062887 | ok |
| 2026-06-14T23:51:10.431Z | release-agnostic-adopter-guidance | spec_review | codex | gpt-5.4-mini | 0 | 143.3s | 736931 | ok |
| 2026-06-15T01:26:53.154Z | release-agnostic-adopter-guidance | plan | claude | sonnet | 0 | 264.3s | 608780 | ok |
| 2026-06-15T01:35:45.493Z | release-agnostic-adopter-guidance | implement | codex | gpt-5.4-mini | 0 | 531.3s | 3457948 | ok |
| 2026-06-15T01:45:09.815Z | release-agnostic-adopter-guidance | code_review | claude | sonnet | 0 | 563.7s | 456238 | ok |
| 2026-06-15T01:48:14.811Z | release-agnostic-adopter-guidance | qa | claude | sonnet | 0 | 185.0s | 1099475 | ok |
| 2026-06-15T07:05:59.963Z | canon-inline-review-skill | spec_review | codex | gpt-5.4-mini | 0 | 160.6s | 997242 | ok |
| 2026-06-15T07:09:10.129Z | canon-inline-review-skill | spec | claude | opus | 0 | 190.2s | 1262338 | ok |
| 2026-06-15T07:11:16.694Z | canon-inline-review-skill | spec_review | codex | gpt-5.4-mini | 1 | 126.6s | 1691785 | ok |
| 2026-06-15T07:18:28.643Z | canon-inline-review-skill | spec | claude | opus | 0 | 431.9s | 1549749 | ok |
| 2026-06-15T07:20:20.033Z | canon-inline-review-skill | spec_review | codex | gpt-5.4-mini | 2 | 111.4s | 2584927 | ok |
| 2026-06-15T15:45:58.609Z | canon-inline-review-skill | plan | claude | sonnet | 0 | 263.5s | 923228 | ok |
| 2026-06-15T15:58:23.230Z | canon-inline-review-skill | implement | codex | gpt-5.4-mini | 0 | 743.9s | 7845951 | ok |
| 2026-06-15T16:07:58.217Z | canon-inline-review-skill | code_review | claude | sonnet | 0 | 574.4s | 464068 | ok |
| 2026-06-15T16:11:34.506Z | canon-inline-review-skill | qa | claude | sonnet | 0 | 216.3s | 1111619 | ok |
| 2026-06-16T00:43:11.062Z | canon-inline-review-skill | spec_review | codex | gpt-5.4-mini | 0 | 47.7s | 234985 | ok |
| 2026-06-16T00:44:39.297Z | canon-inline-review-skill | plan | claude | sonnet | 0 | 88.2s | 265063 | ok |
| 2026-06-16T00:53:41.632Z | canon-inline-review-skill | implement | codex | gpt-5.4-mini | 0 | 542.3s | 12569151 | ok |
| 2026-06-16T01:02:36.138Z | canon-inline-review-skill | code_review | claude | sonnet | 0 | 533.9s | 568472 | ok |
| 2026-06-16T01:05:28.429Z | canon-inline-review-skill | qa | claude | sonnet | 0 | 172.3s | 795563 | ok |
| 2026-06-16T04:00:04.788Z | canon-spec-review-rename | spec_review | codex | gpt-5.4-mini | 0 | 208.3s | 826446 | ok |
| 2026-06-16T04:05:05.985Z | canon-spec-review-rename | spec | claude | opus | 0 | 301.2s | 1442609 | ok |
| 2026-06-16T04:05:58.196Z | canon-spec-review-rename | spec_review | codex | gpt-5.4-mini | 1 | 52.2s | 1344053 | ok |
| 2026-06-16T04:10:15.293Z | canon-spec-review-rename | spec | claude | opus | 0 | 257.1s | 1574885 | ok |
| 2026-06-16T04:11:36.589Z | canon-spec-review-rename | spec_review | codex | gpt-5.4-mini | 2 | 81.3s | 2081775 | ok |
| 2026-06-16T04:19:44.265Z | canon-spec-review-rename | plan | claude | sonnet | 0 | 169.2s | 898202 | ok |
| 2026-06-16T04:27:25.181Z | canon-spec-review-rename | implement | codex | gpt-5.4-mini | 0 | 460.2s | 5251655 | ok |
| 2026-06-16T05:10:55.198Z | canon-spec-review-rename | code_review | claude | sonnet | 0 | 427.3s | 458215 | ok |
| 2026-06-16T05:14:44.918Z | canon-spec-review-rename | qa | claude | sonnet | 0 | 229.7s | 854000 | ok |
| 2026-06-17T19:02:07.737Z | relocate-rules-to-prompts | spec_review | codex | gpt-5.5 | 0 | 374.2s | 1337305 | ok |
| 2026-06-17T19:09:04.641Z | relocate-rules-to-prompts | spec | claude | opus | 0 | 416.9s | 2329359 | ok |
| 2026-06-17T19:10:45.729Z | relocate-rules-to-prompts | spec_review | codex | gpt-5.5 | 1 | 101.1s | 2574349 | ok |
| 2026-06-17T19:19:23.807Z | relocate-rules-to-prompts | spec | claude | opus | 0 | 518.1s | 1605930 | ok |
| 2026-06-17T19:21:17.227Z | relocate-rules-to-prompts | spec_review | codex | gpt-5.5 | 2 | 113.4s | 3919958 | ok |
| 2026-06-17T19:30:09.714Z | relocate-rules-to-prompts | spec | claude | opus | 0 | 532.5s | 2293353 | ok |
| 2026-06-18T03:24:37.339Z | relocate-rules-to-prompts | spec_review | codex | gpt-5.5 | 3 | 31.5s | 5514972 | ok |
| 2026-06-18T03:38:02.454Z | relocate-rules-to-prompts | plan | claude | sonnet | 0 | 746.7s | 1610193 | ok |
| 2026-06-18T03:48:21.439Z | relocate-rules-to-prompts | implement | codex | gpt-5.5 | 0 | 617.9s | 5896663 | ok |
| 2026-06-18T03:56:44.946Z | relocate-rules-to-prompts | code_review | claude | opus | 0 | 502.7s | 989721 | ok |
| 2026-06-18T04:01:33.203Z | relocate-rules-to-prompts | qa | claude | sonnet | 0 | 288.3s | 1204559 | ok |
| 2026-06-18T06:04:44.463Z | relocate-rules-to-prompts | spec_review | codex | gpt-5.5 | 0 | 157.1s | 970159 | ok |
| 2026-06-18T06:09:08.570Z | relocate-rules-to-prompts | spec_review | codex | gpt-5.5 | 1 | 92.7s | 1599412 | ok |
| 2026-06-18T06:18:48.799Z | relocate-rules-to-prompts | spec_review | codex | gpt-5.5 | 2 | 50.3s | 2304678 | ok |
| 2026-06-18T06:20:11.608Z | relocate-rules-to-prompts | plan | claude | sonnet | 0 | 82.8s | 476207 | ok |
| 2026-06-18T06:28:39.652Z | relocate-rules-to-prompts | implement | codex | gpt-5.5 | 0 | 508.0s | 8612370 | ok |
| 2026-06-18T06:37:35.072Z | relocate-rules-to-prompts | code_review | claude | opus | 0 | 534.4s | 1172652 | ok |
| 2026-06-18T06:43:45.004Z | relocate-rules-to-prompts | qa | claude | sonnet | 0 | 369.9s | 1301846 | ok |
| 2026-06-18T17:15:12.725Z | discovery-nudge | implement | codex | gpt-5.4-mini | 0 | 257.7s | 1877425 | ok |
| 2026-06-18T17:21:25.110Z | discovery-nudge | code_review | claude | sonnet | 0 | 371.8s | 547775 | ok |
| 2026-06-18T17:24:21.281Z | discovery-nudge | qa | claude | sonnet | 0 | 176.2s | 968873 | ok |
| 2026-06-19T01:51:29.686Z | vacate-adopter-md | spec_review | codex | gpt-5.5 | 0 | 249.6s | 1849206 | ok |
| 2026-06-19T02:02:31.839Z | vacate-adopter-md | spec | claude | opus | 0 | 662.1s | 3483626 | ok |
| 2026-06-19T02:05:30.837Z | vacate-adopter-md | spec_review | codex | gpt-5.5 | 1 | 179.0s | 3828782 | ok |
| 2026-06-19T02:09:42.569Z | vacate-adopter-md | spec | claude | opus | 0 | 251.7s | 1235837 | ok |
| 2026-06-19T02:11:30.095Z | vacate-adopter-md | spec_review | codex | gpt-5.5 | 2 | 107.5s | 5642090 | ok |
| 2026-06-19T02:28:56.080Z | vacate-adopter-md | plan | claude | sonnet | 0 | 694.9s | 1682695 | ok |
| 2026-06-19T02:48:34.261Z | vacate-adopter-md | implement | codex | gpt-5.5 | 0 | 1105.0s | - | failed |
| 2026-06-19T02:50:58.589Z | vacate-adopter-md | implement | codex | gpt-5.5 | 0 | 3.0s | - | failed |
| 2026-06-19T02:57:03.333Z | vacate-adopter-md | implement | codex | gpt-5.5 | 0 | 99.6s | 9852268 | ok |
| 2026-06-19T03:11:39.009Z | vacate-adopter-md | code_review | claude | opus | 0 | 874.9s | 1491152 | ok |
| 2026-06-19T03:14:55.277Z | vacate-adopter-md | implement | codex | gpt-5.5 | 1 | 196.2s | 12188380 | ok |
| 2026-06-19T03:22:31.072Z | vacate-adopter-md | code_review | claude | opus | 1 | 454.9s | 1575957 | ok |
| 2026-06-19T03:29:28.019Z | vacate-adopter-md | qa | claude | sonnet | 0 | 416.9s | 1223708 | ok |
| 2026-06-20T00:12:33.375Z | vacate-adopter-md | spec_review | codex | gpt-5.5 | 0 | 58.8s | 304564 | ok |
| 2026-06-20T00:14:32.282Z | vacate-adopter-md | plan | claude | sonnet | 0 | 118.9s | 600542 | ok |
| 2026-06-20T00:20:10.577Z | vacate-adopter-md | implement | codex | gpt-5.5 | 0 | 338.2s | 15017394 | ok |
| 2026-06-20T00:32:07.785Z | vacate-adopter-md | code_review | claude | opus | 0 | 716.3s | 2242843 | ok |
| 2026-06-20T00:43:55.241Z | vacate-adopter-md | qa | claude | sonnet | 0 | 707.4s | 1496505 | ok |
| 2026-06-20T04:23:02.770Z | adopter-agent-file-redesign | spec_review | codex | gpt-5.4-mini | 0 | 4.1s | - | failed |
| 2026-06-20T04:32:37.530Z | adopter-agent-file-redesign | spec_review | codex | gpt-5.4-mini | 0 | 229.4s | 1869747 | ok |
| 2026-06-20T04:38:57.153Z | adopter-agent-file-redesign | spec | claude | opus | 0 | 379.6s | 2481888 | ok |
| 2026-06-20T04:40:30.510Z | adopter-agent-file-redesign | spec_review | codex | gpt-5.4-mini | 1 | 93.4s | 3133443 | ok |
| 2026-06-20T04:42:07.380Z | adopter-agent-file-redesign | spec | claude | opus | 0 | 96.9s | 378203 | ok |
| 2026-06-20T04:44:39.134Z | adopter-agent-file-redesign | spec_review | codex | gpt-5.4-mini | 2 | 151.8s | 4579683 | ok |
| 2026-06-20T04:46:35.107Z | adopter-agent-file-redesign | spec | claude | opus | 0 | 116.0s | 499896 | ok |
| 2026-06-20T04:50:47.719Z | adopter-agent-file-redesign | spec_review | codex | gpt-5.4-mini | 3 | 252.6s | 6178498 | ok |
| 2026-06-20T04:57:14.412Z | adopter-agent-file-redesign | spec | claude | opus | 0 | 386.7s | 1780326 | ok |
| 2026-06-20T05:02:46.194Z | adopter-agent-file-redesign | spec_review | codex | gpt-5.4-mini | 4 | 331.8s | 7799518 | ok |
| 2026-06-20T05:11:29.308Z | adopter-agent-file-redesign | spec_review | codex | gpt-5.4-mini | 0 | 191.9s | 1215917 | ok |
| 2026-06-20T06:08:44.884Z | adopter-agent-file-redesign | spec_review | codex | gpt-5.4-mini | 0 | 265.8s | 979555 | ok |
| 2026-06-20T06:10:27.513Z | adopter-agent-file-redesign | spec | claude | opus | 0 | 102.6s | 463701 | ok |
| 2026-06-20T06:14:20.673Z | adopter-agent-file-redesign | spec_review | codex | gpt-5.4-mini | 1 | 233.2s | 2932519 | ok |
| 2026-06-20T06:23:47.773Z | adopter-agent-file-redesign | plan | claude | sonnet | 0 | 567.1s | 1719702 | ok |
| 2026-06-20T06:56:37.241Z | adopter-agent-file-redesign | implement | codex | gpt-5.4-mini | 1 | 184.3s | 17538262 | ok |
| 2026-06-20T06:59:38.529Z | adopter-agent-file-redesign | code_review | claude | sonnet | 1 | 180.5s | 775833 | ok |
| 2026-06-20T07:05:58.155Z | adopter-agent-file-redesign | qa | claude | sonnet | 0 | 379.6s | 1267382 | ok |
| 2026-06-20T14:12:16.258Z | adopter-agent-file-redesign | implement | codex | gpt-5.4-mini | 1 | 229.0s | 27084323 | ok |
| 2026-06-20T14:16:35.087Z | adopter-agent-file-redesign | code_review | claude | sonnet | 1 | 258.1s | 981545 | ok |
| 2026-06-20T14:21:50.711Z | adopter-agent-file-redesign | qa | claude | sonnet | 0 | 315.6s | 1423739 | ok |
| 2026-06-20T23:45:20.162Z | internal-leak-gate-and-matrix-sync | spec_review | codex | gpt-5.4-mini | 0 | 165.2s | 987775 | ok |
| 2026-06-20T23:46:18.022Z | internal-leak-gate-and-matrix-sync | spec | claude | opus | 0 | 57.9s | 302699 | ok |
| 2026-06-20T23:47:15.812Z | internal-leak-gate-and-matrix-sync | spec_review | codex | gpt-5.4-mini | 1 | 57.8s | 1415342 | ok |
| 2026-06-20T23:55:49.340Z | internal-leak-gate-and-matrix-sync | plan | claude | sonnet | 0 | 360.7s | 941696 | ok |
| 2026-06-21T00:02:29.862Z | internal-leak-gate-and-matrix-sync | implement | codex | gpt-5.4-mini | 0 | 399.8s | 3727718 | ok |
| 2026-06-21T00:13:53.750Z | internal-leak-gate-and-matrix-sync | code_review | claude | sonnet | 0 | 683.4s | 635630 | ok |
| 2026-06-21T00:18:42.051Z | internal-leak-gate-and-matrix-sync | qa | claude | sonnet | 0 | 288.3s | 781860 | ok |
| 2026-06-25T02:55:38.850Z | spec-bugfix-diagnosis-rule | spec_review | codex | gpt-5.4-mini | 0 | 238.5s | 645649 | ok |
| 2026-06-25T03:48:08.347Z | spec-bugfix-diagnosis-rule | plan | claude | sonnet | 0 | 149.9s | 615460 | ok |
| 2026-06-25T03:55:30.411Z | spec-bugfix-diagnosis-rule | implement | codex | gpt-5.4-mini | 0 | 349.2s | - | failed |
| 2026-06-25T04:01:57.130Z | spec-bugfix-diagnosis-rule | code_review | claude | sonnet | 0 | 386.3s | 391054 | ok |
| 2026-06-25T04:23:18.290Z | spec-bugfix-diagnosis-rule | spec_review | codex | gpt-5.4-mini | 0 | 149.5s | 269443 | ok |
| 2026-06-25T04:26:09.985Z | spec-bugfix-diagnosis-rule | plan | claude | sonnet | 0 | 171.7s | 513803 | ok |
| 2026-06-25T04:30:53.517Z | spec-bugfix-diagnosis-rule | implement | codex | gpt-5.4-mini | 0 | 283.5s | 4449474 | ok |
| 2026-06-25T04:40:53.861Z | spec-bugfix-diagnosis-rule | code_review | claude | sonnet | 0 | 599.9s | 515401 | ok |
| 2026-06-25T04:44:01.967Z | spec-bugfix-diagnosis-rule | qa | claude | sonnet | 0 | 188.1s | 610182 | ok |
| 2026-06-25T06:20:26.027Z | spec-bugfix-diagnosis-rule | spec_review | codex | gpt-5.4-mini | 0 | 2.7s | - | failed |
| 2026-06-25T06:21:41.482Z | spec-bugfix-diagnosis-rule | spec_review | codex | gpt-5.4-mini | 0 | 3.2s | - | failed |
| 2026-06-25T06:50:02.837Z | spec-bugfix-diagnosis-rule | spec_review | codex | gpt-5.4-mini | 0 | 263.2s | 294784 | ok |
| 2026-06-25T06:51:51.543Z | spec-bugfix-diagnosis-rule | plan | claude | sonnet | 0 | 108.7s | 270955 | ok |
| 2026-06-25T06:55:09.228Z | spec-bugfix-diagnosis-rule | implement | codex | gpt-5.4-mini | 0 | 197.6s | - | failed |
| 2026-06-25T07:01:16.972Z | spec-bugfix-diagnosis-rule | implement | codex | gpt-5.4-mini | 0 | 326.4s | - | failed |
| 2026-06-25T07:14:43.638Z | spec-bugfix-diagnosis-rule | code_review | claude | sonnet | 0 | 722.3s | 512707 | ok |
| 2026-06-25T07:18:39.018Z | spec-bugfix-diagnosis-rule | qa | claude | sonnet | 0 | 235.4s | 655223 | ok |
| 2026-06-25T20:22:30.295Z | add-xs-tier | spec_review | codex | gpt-5.5 | 0 | 117.9s | 705829 | ok |
| 2026-06-25T20:24:27.469Z | add-xs-tier | spec | claude | opus | 0 | 117.2s | 476597 | ok |
| 2026-06-25T20:25:50.716Z | add-xs-tier | spec_review | codex | gpt-5.5 | 1 | 83.2s | 1389073 | ok |
| 2026-06-25T20:36:48.659Z | add-xs-tier | spec | claude | opus | 0 | 657.9s | 1891538 | ok |
| 2026-06-25T20:37:37.352Z | add-xs-tier | spec_review | codex | gpt-5.5 | 2 | 48.7s | 2106550 | ok |
| 2026-06-26T00:41:53.704Z | add-xs-tier | spec_review | codex | gpt-5.5 | 3 | 114.2s | 3548664 | ok |
| 2026-06-26T00:58:56.347Z | add-xs-tier | spec | claude | opus | 0 | 1022.6s | 2699772 | ok |
| 2026-06-26T01:00:46.231Z | add-xs-tier | spec_review | codex | gpt-5.5 | 4 | 109.9s | 5404132 | ok |
| 2026-06-26T01:05:57.861Z | add-xs-tier | spec | claude | opus | 0 | 311.6s | 1260516 | ok |
| 2026-06-26T01:56:31.126Z | add-xs-tier | spec_review | codex | gpt-5.5 | 5 | 125.1s | 6341984 | ok |
| 2026-06-26T02:16:09.303Z | add-xs-tier | spec | claude | opus | 0 | 1178.2s | 5348636 | ok |
| 2026-06-26T02:17:55.469Z | add-xs-tier | spec_review | codex | gpt-5.5 | 6 | 106.2s | 7192212 | ok |
| 2026-06-26T06:29:47.989Z | code-review-codex-lens | spec_review | codex | gpt-5.5 | 0 | 190.8s | 1698704 | ok |
| 2026-06-26T06:33:28.881Z | code-review-codex-lens | spec | claude | opus | 0 | 220.9s | 1021009 | ok |
| 2026-06-26T06:34:29.447Z | code-review-codex-lens | spec_review | codex | gpt-5.5 | 1 | 60.6s | 2482405 | ok |
| 2026-06-26T06:44:25.379Z | code-review-codex-lens | spec | claude | opus | 0 | 595.9s | 2262798 | ok |
| 2026-06-26T06:46:44.217Z | code-review-codex-lens | spec_review | codex | gpt-5.5 | 2 | 138.8s | 3340889 | ok |
| 2026-06-26T06:58:07.649Z | code-review-codex-lens | spec | claude | opus | 0 | 683.4s | 2022472 | ok |
| 2026-06-26T21:38:27.984Z | code-review-codex-lens | spec_review | codex | gpt-5.5 | 3 | 124.1s | 5754816 | ok |
| 2026-06-27T00:05:45.632Z | code-review-codex-lens | spec_review | codex | gpt-5.5 | 0 | 117.8s | 7655817 | ok |
| 2026-06-27T00:24:28.077Z | code-review-codex-lens | spec_review | codex | gpt-5.5 | 1 | 165.7s | 8434870 | ok |
| 2026-06-27T00:33:37.900Z | code-review-codex-lens | spec | claude | opus | 0 | 549.8s | 2161883 | ok |
| 2026-06-27T00:33:41.214Z | code-review-codex-lens | spec_review | codex | gpt-5.5 | 2 | 3.3s | - | failed |
| 2026-06-27T00:36:23.599Z | code-review-codex-lens | spec | claude | opus | 0 | 162.4s | 395580 | ok |
| 2026-06-27T00:36:26.440Z | code-review-codex-lens | spec_review | codex | gpt-5.5 | 3 | 2.8s | - | failed |
| 2026-06-27T00:38:59.151Z | code-review-codex-lens | spec | claude | opus | 0 | 152.7s | 404106 | ok |
| 2026-06-27T00:39:02.008Z | code-review-codex-lens | spec_review | codex | gpt-5.5 | 4 | 2.9s | - | failed |
| 2026-06-27T00:45:23.552Z | code-review-codex-lens | spec | claude | opus | 0 | 381.5s | 1380718 | ok |
| 2026-06-27T01:05:28.420Z | code-review-codex-lens | spec_review | codex | gpt-5.5 | 0 | 153.5s | 9840850 | ok |
| 2026-06-27T01:13:44.491Z | code-review-codex-lens | spec | claude | opus | 0 | 496.1s | 1375972 | ok |
| 2026-06-27T01:15:49.866Z | code-review-codex-lens | spec_review | codex | gpt-5.5 | 1 | 125.4s | 10826302 | ok |
| 2026-06-27T01:40:18.301Z | code-review-codex-lens | plan | claude | sonnet | 0 | 543.1s | 1356838 | ok |
| 2026-06-27T01:53:27.010Z | code-review-codex-lens | implement | codex | gpt-5.5 | 0 | 787.8s | 8390634 | ok |
| 2026-06-27T02:04:42.164Z | code-review-codex-lens | code_review | claude | opus | 0 | 674.5s | 2132030 | ok |
| 2026-06-27T02:10:44.559Z | code-review-codex-lens | qa | claude | sonnet | 0 | 362.4s | 930528 | ok |
| 2026-06-27T05:28:05.137Z | add-xs-tier | plan | claude | sonnet | 0 | 349.8s | 892099 | ok |
| 2026-06-27T05:39:31.998Z | add-xs-tier | implement | codex | gpt-5.5 | 0 | 686.0s | 8737097 | ok |
| 2026-06-27T05:43:48.843Z | add-xs-tier | implement | codex | gpt-5.5 | 0 | 2.6s | - | failed |
| 2026-06-27T05:51:40.267Z | add-xs-tier | code_review | claude | opus | 0 | 470.7s | 1034868 | ok |
| 2026-06-27T05:56:38.666Z | add-xs-tier | qa | claude | sonnet | 0 | 298.4s | 1845175 | ok |
| 2026-06-29T01:02:00.760Z | task-metadata-helpers+canon-snapshot-robustness | spec_review | codex | gpt-5.4-mini | 0 | 345.9s | 1123731 | ok |
| 2026-06-29T01:04:38.010Z | task-metadata-helpers+canon-snapshot-robustness | spec | claude | opus | 0 | 157.2s | 634799 | ok |
| 2026-06-29T01:07:18.161Z | task-metadata-helpers+canon-snapshot-robustness | spec_review | codex | gpt-5.4-mini | 1 | 160.1s | 2042712 | ok |
| 2026-06-29T01:09:14.923Z | task-metadata-helpers+canon-snapshot-robustness | spec | claude | opus | 0 | 116.8s | 585953 | ok |
| 2026-06-29T01:13:29.877Z | task-metadata-helpers+canon-snapshot-robustness | spec_review | codex | gpt-5.4-mini | 2 | 254.9s | 4000158 | ok |
| 2026-06-29T01:24:22.810Z | task-metadata-helpers+canon-snapshot-robustness | plan | claude | sonnet | 0 | 348.7s | 789603 | ok |
| 2026-06-29T01:42:28.047Z | task-metadata-helpers+canon-snapshot-robustness | implement | codex | gpt-5.4-mini | 0 | 1083.8s | 8492522 | ok |
| 2026-06-29T01:56:28.319Z | task-metadata-helpers+canon-snapshot-robustness | code_review | claude | sonnet | 0 | 476.2s | 946259 | ok |
| 2026-06-29T02:03:45.238Z | task-metadata-helpers+canon-snapshot-robustness | implement | codex | gpt-5.4-mini | 1 | 436.7s | 10848128 | ok |
| 2026-06-29T02:21:59.820Z | task-metadata-helpers+canon-snapshot-robustness | code_review | claude | sonnet | 1 | 652.0s | 2170097 | ok |
| 2026-06-29T02:28:42.114Z | task-metadata-helpers+canon-snapshot-robustness | qa | claude | sonnet | 0 | 402.2s | 1066406 | ok |
| 2026-06-29T15:46:10.804Z | task-metadata-helpers+canon-snapshot-robustness | spec_review | codex | gpt-5.4-mini | 0 | 171.3s | 557473 | ok |
| 2026-06-29T15:48:20.506Z | task-metadata-helpers+canon-snapshot-robustness | spec_review | codex | gpt-5.4-mini | 1 | 2.9s | - | failed |
| 2026-06-29T15:50:50.022Z | task-metadata-helpers+canon-snapshot-robustness | spec_review | codex | gpt-5.4-mini | 2 | 5.1s | - | failed |
| 2026-06-29T19:32:36.962Z | task-metadata-helpers+canon-snapshot-robustness | spec_review | codex | gpt-5.4-mini | 3 | 200.3s | 585895 | ok |
| 2026-06-29T19:35:22.667Z | task-metadata-helpers+canon-snapshot-robustness | plan | claude | sonnet | 0 | 165.6s | 580228 | ok |
| 2026-06-29T19:44:07.233Z | task-metadata-helpers+canon-snapshot-robustness | implement | codex | gpt-5.4-mini | 0 | 524.4s | 15567143 | ok |
| 2026-06-29T20:00:57.379Z | task-metadata-helpers+canon-snapshot-robustness | code_review | claude | sonnet | 0 | 573.6s | 568110 | ok |
| 2026-06-29T20:06:34.294Z | task-metadata-helpers+canon-snapshot-robustness | qa | claude | sonnet | 0 | 336.8s | 817699 | ok |
| 2026-07-07T01:04:08.474Z | ship-shared-doc-dirt-preservation | spec_review | codex | gpt-5.5 | 0 | 122.7s | 742142 | ok |
| 2026-07-07T01:11:00.032Z | ship-shared-doc-dirt-preservation | spec | claude | opus | 0 | 411.6s | 1020039 | ok |
| 2026-07-07T01:12:42.070Z | ship-shared-doc-dirt-preservation | spec_review | codex | gpt-5.5 | 1 | 102.0s | 1417469 | ok |
| 2026-07-09T00:40:29.772Z | ship-shared-doc-dirt-preservation | plan | claude | sonnet | 0 | 802.0s | 4844263 | ok |
| 2026-07-09T00:50:30.132Z | ship-shared-doc-dirt-preservation | implement | codex | gpt-5.5 | 0 | 599.5s | 3957167 | ok |
| 2026-07-09T01:12:17.578Z | ship-shared-doc-dirt-preservation | code_review | claude | opus | 0 | 790.7s | 1004788 | ok |
| 2026-07-09T01:15:13.757Z | ship-shared-doc-dirt-preservation | qa | claude | sonnet | 0 | 176.2s | 1098829 | ok |
| 2026-07-09T02:20:12.503Z | ship-shared-doc-dirt-preservation | spec_review | codex | gpt-5.5 | 0 | 94.6s | 416589 | ok |
| 2026-07-09T03:02:18.890Z | ship-shared-doc-dirt-preservation | spec_review | codex | gpt-5.5 | 1 | 100.9s | 1087002 | ok |
| 2026-07-09T03:57:41.112Z | ship-shared-doc-dirt-preservation | spec_review | codex | gpt-5.5 | 2 | 70.1s | 1775224 | ok |
| 2026-07-09T04:54:13.886Z | ship-shared-doc-dirt-preservation | spec_review | codex | gpt-5.5 | 0 | 90.1s | 2588306 | ok |
| 2026-07-09T04:58:49.751Z | ship-shared-doc-dirt-preservation | plan | claude | sonnet | 0 | 275.9s | 2630797 | ok |
| 2026-07-09T05:05:37.510Z | ship-shared-doc-dirt-preservation | implement | codex | gpt-5.5 | 0 | 407.7s | 9167252 | ok |
| 2026-07-09T05:26:45.424Z | ship-shared-doc-dirt-preservation | code_review | claude | opus | 0 | 934.6s | 994411 | ok |
| 2026-07-09T13:19:16.914Z | ship-shared-doc-dirt-preservation | spec_review | codex | gpt-5.5 | 0 | 168.4s | 671593 | ok |
| 2026-07-09T15:58:40.740Z | ship-shared-doc-dirt-preservation | spec_review | codex | gpt-5.5 | 1 | 90.6s | 1382694 | ok |
| 2026-07-09T16:02:39.293Z | ship-shared-doc-dirt-preservation | plan | claude | sonnet | 0 | 238.5s | 1621707 | ok |
| 2026-07-09T16:11:02.082Z | ship-shared-doc-dirt-preservation | implement | codex | gpt-5.5 | 0 | 502.8s | 12552190 | ok |
| 2026-07-09T16:33:58.992Z | ship-shared-doc-dirt-preservation | code_review | claude | opus | 0 | 1023.2s | 906901 | ok |
| 2026-07-09T16:37:58.462Z | ship-shared-doc-dirt-preservation | qa | claude | sonnet | 0 | 239.5s | 1352680 | ok |
| 2026-07-11T16:15:57.892Z | per-phase-code-review-budget | spec_review | codex | gpt-5.5 | 0 | 141.9s | 1139435 | ok |
| 2026-07-11T16:18:55.624Z | per-phase-code-review-budget | spec | claude | opus | 0 | 177.7s | 562341 | ok |
| 2026-07-11T16:21:20.113Z | per-phase-code-review-budget | spec_review | codex | gpt-5.5 | 1 | 144.5s | 2453897 | ok |
| 2026-07-11T16:42:06.215Z | per-phase-code-review-budget | plan | claude | sonnet | 0 | 339.6s | 938314 | ok |
| 2026-07-11T16:48:09.305Z | per-phase-code-review-budget | implement | codex | gpt-5.5 | 0 | 362.1s | 2246224 | ok |
| 2026-07-11T17:17:55.905Z | per-phase-code-review-budget | implement | codex | gpt-5.5 | 0 | 2.0s | - | failed |
| 2026-07-11T17:32:44.703Z | per-phase-code-review-budget | code_review | claude | opus | 0 | 482.5s | 690402 | ok |
| 2026-07-11T17:37:10.139Z | per-phase-code-review-budget | qa | claude | sonnet | 0 | 265.4s | 1957177 | ok |
| 2026-07-11T23:04:44.979Z | upgrade-destination-classification | spec_review | codex | gpt-5.5 | 0 | 120.6s | 467748 | ok |
| 2026-07-13T02:42:36.364Z | upgrade-destination-classification | plan | claude | sonnet | 0 | 870.8s | 3299107 | ok |
| 2026-07-13T02:50:40.876Z | upgrade-destination-classification | implement | codex | gpt-5.5 | 0 | 483.4s | 4638216 | ok |
| 2026-07-13T03:13:14.241Z | upgrade-destination-classification | code_review | claude | opus | 0 | 898.2s | 1032733 | ok |
| 2026-07-13T03:17:23.368Z | upgrade-destination-classification | implement | codex | gpt-5.5 | 1 | 249.1s | 8696995 | ok |
| 2026-07-13T03:36:10.902Z | upgrade-destination-classification | code_review | claude | opus | 1 | 675.6s | 898471 | ok |
| 2026-07-13T03:39:22.670Z | upgrade-destination-classification | qa | claude | sonnet | 0 | 191.8s | 1461280 | ok |
| 2026-07-13T14:08:28.836Z | worktree-node-modules-gate-carveout | spec_review | codex | gpt-5.5 | 0 | 156.9s | 1239060 | ok |
| 2026-07-13T14:16:10.902Z | worktree-node-modules-gate-carveout | spec | claude | opus | 0 | 462.1s | 1624968 | ok |
| 2026-07-13T14:17:30.762Z | worktree-node-modules-gate-carveout | spec_review | codex | gpt-5.5 | 1 | 79.9s | 2244411 | ok |
| 2026-07-13T15:54:24.797Z | worktree-node-modules-gate-carveout | plan | claude | sonnet | 0 | 817.3s | 4810731 | ok |
| 2026-07-13T16:02:03.623Z | worktree-node-modules-gate-carveout | implement | codex | gpt-5.5 | 0 | 458.2s | 4923537 | ok |
| 2026-07-13T16:23:28.250Z | worktree-node-modules-gate-carveout | code_review | claude | opus | 0 | 889.2s | 1268782 | ok |
| 2026-07-13T16:26:08.041Z | worktree-node-modules-gate-carveout | qa | claude | sonnet | 0 | 159.8s | 693492 | ok |
| 2026-07-16T03:33:22.955Z | cold-codex-review-invocation-policy | spec_review | codex | gpt-5.6-sol | 0 | 241.6s | 2369953 | ok |
| 2026-07-16T03:39:16.582Z | cold-codex-review-invocation-policy | spec | claude | opus | 0 | 353.6s | 1784419 | ok |
| 2026-07-16T03:42:35.719Z | cold-codex-review-invocation-policy | spec_review | codex | gpt-5.6-sol | 1 | 199.1s | 4379755 | ok |
| 2026-07-16T04:00:35.931Z | cold-codex-review-invocation-policy | plan | claude | sonnet | 0 | 296.1s | 1946038 | ok |
| 2026-07-16T04:07:19.604Z | cold-codex-review-invocation-policy | implement | codex | gpt-5.6-sol | 0 | 402.3s | 3408894 | ok |
| 2026-07-16T04:22:00.416Z | cold-codex-review-invocation-policy | code_review | claude | opus | 0 | 590.0s | 848776 | ok |
| 2026-07-16T04:26:16.919Z | cold-codex-review-invocation-policy | qa | claude | sonnet | 0 | 256.5s | 2790143 | ok |
| 2026-07-16T05:44:55.453Z | review-verdict-freshness-guard | spec_review | codex | gpt-5.6-sol | 0 | 180.4s | 864978 | ok |
| 2026-07-16T06:01:41.411Z | review-verdict-freshness-guard | spec | claude | opus | 0 | 1006.0s | 2549871 | ok |
| 2026-07-16T06:04:47.031Z | review-verdict-freshness-guard | spec_review | codex | gpt-5.6-sol | 1 | 185.6s | 2232986 | ok |
| 2026-07-16T06:20:17.365Z | review-verdict-freshness-guard | spec | claude | opus | 0 | 930.3s | 1916443 | ok |
| 2026-07-16T06:22:25.705Z | review-verdict-freshness-guard | spec_review | codex | gpt-5.6-sol | 2 | 128.3s | 3850497 | ok |
| 2026-07-16T18:04:03.020Z | review-verdict-freshness-guard | plan | claude | sonnet | 0 | 640.0s | 5476159 | ok |
| 2026-07-16T18:11:25.425Z | review-verdict-freshness-guard | implement | codex | gpt-5.6-sol | 0 | 441.4s | 5197822 | ok |
| 2026-07-16T18:14:05.310Z | review-verdict-freshness-guard | code_review | codex | gpt-5.6-luna | 0 | 159.3s | 0 | ok |
| 2026-07-16T18:23:41.782Z | review-verdict-freshness-guard | code_review | claude | opus | 0 | 576.4s | 755287 | ok |
| 2026-07-16T18:27:55.301Z | review-verdict-freshness-guard | qa | claude | sonnet | 0 | 253.5s | 1497048 | ok |
| 2026-07-17T02:00:18.891Z | allow-comma-separated-multipath-cells | spec_review | codex | gpt-5.6-sol | 0 | 226.1s | 1493307 | ok |
| 2026-07-17T02:07:42.416Z | allow-comma-separated-multipath-cells | spec | claude | opus | 0 | 443.5s | 2065348 | ok |
| 2026-07-17T02:10:40.666Z | allow-comma-separated-multipath-cells | spec_review | codex | gpt-5.6-sol | 1 | 178.2s | 3129496 | ok |
| 2026-07-17T02:41:18.287Z | allow-comma-separated-multipath-cells | plan | claude | sonnet | 0 | 662.4s | 3462687 | ok |
| 2026-07-17T02:47:34.143Z | allow-comma-separated-multipath-cells | implement | codex | gpt-5.6-sol | 0 | 375.1s | 3725504 | ok |
| 2026-07-17T02:49:50.992Z | allow-comma-separated-multipath-cells | code_review | codex | gpt-5.6-luna | 0 | 109.1s | 0 | ok |
| 2026-07-17T03:02:27.379Z | allow-comma-separated-multipath-cells | code_review | claude | opus | 0 | 756.4s | 878684 | ok |
| 2026-07-17T03:05:13.484Z | allow-comma-separated-multipath-cells | qa | claude | sonnet | 0 | 166.1s | 1860490 | ok |
| 2026-07-17T16:11:12.731Z | bundle-secondary-branch-worktree-routing | spec_review | codex | gpt-5.6-sol | 0 | 386.9s | 1119782 | ok |
| 2026-07-17T16:19:06.485Z | bundle-secondary-branch-worktree-routing | spec | claude | opus | 0 | 473.8s | 2543458 | ok |
| 2026-07-17T16:21:30.557Z | bundle-secondary-branch-worktree-routing | spec_review | codex | gpt-5.6-sol | 1 | 144.1s | 1846422 | ok |
| 2026-07-17T16:32:53.715Z | bundle-secondary-branch-worktree-routing | spec | claude | opus | 0 | 683.2s | 2288532 | ok |
| 2026-07-17T16:35:49.955Z | bundle-secondary-branch-worktree-routing | spec_review | codex | gpt-5.6-sol | 2 | 176.2s | 3067446 | ok |
| 2026-07-17T16:39:14.346Z | bundle-secondary-branch-worktree-routing | spec | claude | opus | 0 | 204.4s | 282279 | ok |
| 2026-07-18T13:32:49.699Z | bundle-secondary-branch-worktree-routing | spec_review | codex | gpt-5.6-sol | 0 | 453.7s | 1658952 | ok |
| 2026-07-18T13:42:01.678Z | bundle-secondary-branch-worktree-routing | spec | claude | opus | 0 | 552.0s | 2195121 | ok |
| 2026-07-18T13:47:38.378Z | bundle-secondary-branch-worktree-routing | spec_review | codex | gpt-5.6-sol | 1 | 336.7s | 3726881 | ok |
| 2026-07-18T14:01:07.664Z | bundle-secondary-branch-worktree-routing | plan | claude | sonnet | 0 | 537.2s | 3019288 | ok |
| 2026-07-18T14:09:23.242Z | bundle-secondary-branch-worktree-routing | implement | codex | gpt-5.6-sol | 0 | 494.9s | 2519133 | ok |
| 2026-07-18T14:13:43.459Z | bundle-secondary-branch-worktree-routing | code_review | codex | gpt-5.6-luna | 0 | 259.8s | 0 | ok |
| 2026-07-18T14:27:05.723Z | bundle-secondary-branch-worktree-routing | code_review | claude | opus | 0 | 802.2s | 820469 | ok |
| 2026-07-18T14:30:43.435Z | bundle-secondary-branch-worktree-routing | qa | claude | sonnet | 0 | 217.7s | 1514326 | ok |
| 2026-07-18T19:29:04.567Z | update-install-root-provenance | spec_review | codex | gpt-5.6-luna | 0 | 296.9s | 1300715 | ok |
| 2026-07-18T19:34:24.746Z | update-install-root-provenance | spec | claude | opus | 0 | 320.0s | 2084273 | ok |
| 2026-07-18T19:37:32.763Z | update-install-root-provenance | spec_review | codex | gpt-5.6-luna | 1 | 187.9s | 2809360 | ok |
| 2026-07-18T19:43:02.784Z | update-install-root-provenance | spec | claude | opus | 0 | 329.9s | 1619161 | ok |
| 2026-07-18T19:47:19.696Z | update-install-root-provenance | spec_review | codex | gpt-5.6-luna | 2 | 256.8s | 4988835 | ok |
| 2026-07-18T19:52:19.840Z | update-install-root-provenance | spec | claude | opus | 0 | 300.0s | 1238622 | ok |
| 2026-07-18T20:02:11.921Z | update-install-root-provenance | spec_review | codex | gpt-5.6-luna | 3 | 267.4s | 5993305 | ok |
| 2026-07-18T20:24:52.724Z | update-install-root-provenance | spec_review | codex | gpt-5.6-luna | 4 | 207.7s | 6968152 | ok |
| 2026-07-18T20:33:34.056Z | update-install-root-provenance | spec_review | codex | gpt-5.6-luna | 5 | 183.8s | 8256941 | ok |
| 2026-07-18T20:51:45.368Z | update-install-root-provenance | spec_review | codex | gpt-5.6-luna | 6 | 423.2s | 9518543 | ok |
| 2026-07-18T21:34:04.062Z | update-install-root-provenance | plan | claude | sonnet | 0 | 756.6s | 4038464 | ok |
| 2026-07-18T21:45:57.528Z | update-install-root-provenance | implement | codex | gpt-5.6-luna | 0 | 712.7s | 6613857 | ok |
| 2026-07-18T21:49:53.598Z | update-install-root-provenance | code_review | codex | gpt-5.6-luna | 0 | 235.6s | 0 | ok |
| 2026-07-18T22:00:04.112Z | update-install-root-provenance | code_review | claude | sonnet | 0 | 610.5s | 1714097 | ok |
| 2026-07-18T22:05:18.866Z | update-install-root-provenance | implement | codex | gpt-5.6-luna | 1 | 314.7s | 12397444 | ok |
| 2026-07-18T22:09:18.418Z | update-install-root-provenance | code_review | codex | gpt-5.6-luna | 1 | 239.2s | 0 | ok |
| 2026-07-18T22:21:51.035Z | update-install-root-provenance | code_review | claude | sonnet | 1 | 752.6s | 2162633 | ok |
| 2026-07-19T00:44:56.245Z | update-install-root-provenance | qa | claude | sonnet | 0 | 204.1s | 2817615 | ok |
| 2026-07-19T01:05:22.366Z | update-install-root-provenance | spec_review | codex | gpt-5.6-luna | 0 | 96.3s | 352802 | ok |
| 2026-07-19T01:07:10.377Z | update-install-root-provenance | spec_review | codex | gpt-5.6-luna | 1 | 72.9s | 770327 | ok |
| 2026-07-19T01:11:15.463Z | update-install-root-provenance | plan | claude | sonnet | 0 | 177.5s | 431750 | ok |
| 2026-07-19T01:19:46.851Z | update-install-root-provenance | implement | codex | gpt-5.6-luna | 0 | 511.4s | 15322684 | ok |
| 2026-07-19T01:24:09.156Z | update-install-root-provenance | code_review | codex | gpt-5.6-luna | 0 | 261.8s | 0 | ok |
| 2026-07-19T01:34:00.072Z | update-install-root-provenance | code_review | claude | sonnet | 0 | 590.9s | 1307052 | ok |
| 2026-07-19T01:35:53.114Z | update-install-root-provenance | implement | codex | gpt-5.6-luna | 1 | 113.0s | 16692438 | ok |
| 2026-07-19T01:40:36.370Z | update-install-root-provenance | code_review | codex | gpt-5.6-luna | 1 | 282.8s | 0 | ok |
| 2026-07-19T01:49:59.542Z | update-install-root-provenance | code_review | claude | sonnet | 1 | 563.1s | 2133201 | ok |
| 2026-07-19T01:50:44.346Z | update-install-root-provenance | qa | claude | sonnet | 0 | 44.8s | 597831 | ok |
| 2026-07-21T00:41:22.697Z | stable-validation-ids | spec_review | codex | gpt-5.6-sol | 0 | 399.8s | 2765963 | ok |
| 2026-07-21T00:49:37.019Z | stable-validation-ids | spec | claude | opus | 0 | 494.1s | 2387259 | ok |
| 2026-07-21T00:53:48.228Z | stable-validation-ids | spec_review | codex | gpt-5.6-sol | 1 | 251.0s | 4770547 | ok |
| 2026-07-21T01:00:36.981Z | stable-validation-ids | spec | claude | opus | 0 | 408.6s | 1762811 | ok |
| 2026-07-21T01:05:16.518Z | stable-validation-ids | spec_review | codex | gpt-5.6-sol | 2 | 279.4s | 7638707 | ok |
| 2026-07-21T01:10:27.282Z | stable-validation-ids | spec | claude | opus | 0 | 310.6s | 1274912 | ok |
| 2026-07-21T01:23:11.456Z | stable-validation-ids | spec_review | codex | gpt-5.6-sol | 0 | 225.4s | 8636071 | ok |
| 2026-07-21T02:08:52.512Z | stable-validation-ids | spec_review | codex | gpt-5.6-sol | 1 | 320.2s | 10465872 | ok |
| 2026-07-21T02:17:07.206Z | stable-validation-ids | spec_review | codex | gpt-5.6-sol | 2 | 272.7s | 12931966 | ok |
| 2026-07-21T20:27:27.697Z | fix-installed-provenance-version | spec_review | codex | gpt-5.6-luna | 0 | 105.3s | 577172 | ok |
| 2026-07-21T20:31:21.742Z | fix-installed-provenance-version | spec | claude | opus | 0 | 233.9s | 1097181 | ok |
| 2026-07-21T20:32:44.415Z | fix-installed-provenance-version | spec_review | codex | gpt-5.6-luna | 1 | 82.5s | 1075530 | ok |
| 2026-07-21T20:35:24.395Z | fix-installed-provenance-version | spec | claude | opus | 0 | 159.8s | 859545 | ok |
| 2026-07-21T20:36:20.632Z | fix-installed-provenance-version | spec_review | codex | gpt-5.6-luna | 2 | 56.0s | 1474673 | ok |
| 2026-07-21T20:38:13.031Z | fix-installed-provenance-version | spec | claude | opus | 0 | 112.2s | 661643 | ok |
| 2026-07-22T16:28:40.335Z | fix-installed-provenance-version | spec_review | codex | gpt-5.6-luna | 3 | 59.4s | 1930449 | ok |
| 2026-07-22T17:25:38.598Z | fix-installed-provenance-version | spec_review | codex | gpt-5.6-luna | 4 | 61.8s | 2436890 | ok |
| 2026-07-22T17:31:37.870Z | fix-installed-provenance-version | spec_review | codex | gpt-5.6-luna | 5 | 95.2s | 3302249 | ok |
| 2026-07-22T18:13:00.178Z | fix-installed-provenance-version | plan | claude | sonnet | 0 | 187.5s | 1480272 | ok |
| 2026-07-22T21:59:59.131Z | recalibrate-spec-review-for-stronger-reviewer | spec_review | codex | gpt-5.6-sol | 0 | 136.4s | 944938 | ok |
| 2026-07-22T22:13:12.152Z | recalibrate-spec-review-for-stronger-reviewer | spec_review | codex | gpt-5.6-sol | 1 | 116.0s | 1819393 | ok |
| 2026-07-22T18:18:32.007Z | fix-installed-provenance-version | implement | codex | gpt-5.6-luna | 0 | 330.7s | 2489515 | ok |
| 2026-07-22T18:21:30.799Z | fix-installed-provenance-version | code_review | codex | gpt-5.6-luna | 0 | 178.2s | 0 | ok |
| 2026-07-22T18:26:40.265Z | fix-installed-provenance-version | code_review | claude | sonnet | 0 | 309.4s | 507972 | ok |
| 2026-07-22T18:29:39.246Z | fix-installed-provenance-version | qa | claude | sonnet | 0 | 179.0s | 2261388 | ok |
| 2026-07-23T18:37:59.269Z | recalibrate-spec-review-for-stronger-reviewer | plan | claude | sonnet | 0 | 300.6s | 2368002 | ok |
| 2026-07-23T18:45:34.833Z | recalibrate-spec-review-for-stronger-reviewer | implement | codex | gpt-5.6-sol | 0 | 454.7s | 3398334 | ok |
| 2026-07-23T18:47:58.798Z | recalibrate-spec-review-for-stronger-reviewer | code_review | codex | gpt-5.6-luna | 0 | 143.6s | 0 | ok |
| 2026-07-23T18:56:28.962Z | recalibrate-spec-review-for-stronger-reviewer | code_review | claude | opus | 0 | 510.1s | 947778 | ok |
| 2026-07-23T18:59:13.139Z | recalibrate-spec-review-for-stronger-reviewer | qa | claude | sonnet | 0 | 164.2s | 1769138 | ok |
| 2026-07-24T15:32:26.728Z | default-codex-models-to-5-6-generation | spec_review | codex | gpt-5.6-luna | 0 | 75.3s | 412592 | ok |
| 2026-07-24T16:00:30.992Z | default-codex-models-to-5-6-generation | spec_review | codex | gpt-5.6-luna | 1 | 78.8s | 922453 | ok |
| 2026-07-24T16:18:56.672Z | default-codex-models-to-5-6-generation | plan | claude | sonnet | 0 | 165.2s | 1030121 | ok |
| 2026-07-24T16:22:59.681Z | default-codex-models-to-5-6-generation | implement | codex | gpt-5.6-luna | 0 | 242.0s | 1521772 | ok |
| 2026-07-24T16:25:23.752Z | default-codex-models-to-5-6-generation | code_review | codex | gpt-5.6-luna | 0 | 143.6s | 0 | ok |
| 2026-07-24T16:29:21.185Z | default-codex-models-to-5-6-generation | code_review | claude | sonnet | 0 | 237.4s | 559932 | ok |
| 2026-07-24T16:31:38.571Z | default-codex-models-to-5-6-generation | qa | claude | sonnet | 0 | 137.4s | 1403885 | ok |
| 2026-07-24T21:10:30.591Z | reconcile-qa-quality-log-summary | spec_review | codex | gpt-5.6-sol | 0 | 322.7s | 2117086 | ok |
| 2026-07-25T01:02:23.762Z | reconcile-qa-quality-log-summary | spec_review | codex | gpt-5.6-sol | 1 | 308.3s | 5357239 | ok |
| 2026-07-25T01:26:45.014Z | reconcile-qa-quality-log-summary | spec_review | codex | gpt-5.6-sol | 2 | 358.9s | 7410355 | ok |
| 2026-07-25T01:40:26.771Z | reconcile-qa-quality-log-summary | spec_review | codex | gpt-5.6-sol | 3 | 423.8s | 9954060 | ok |
| 2026-07-25T01:45:12.381Z | reconcile-qa-quality-log-summary | spec_review | codex | gpt-5.6-sol | 4 | 153.0s | 11695761 | ok |
| 2026-07-25T01:50:24.596Z | reconcile-qa-quality-log-summary | spec_review | codex | gpt-5.6-sol | 5 | 161.7s | 13668404 | ok |
| 2026-07-25T02:10:39.189Z | reconcile-qa-quality-log-summary | plan | claude | sonnet | 0 | 847.7s | 2039834 | ok |
| 2026-07-25T02:21:57.521Z | reconcile-qa-quality-log-summary | implement | codex | gpt-5.6-sol | 0 | 677.4s | 7686540 | ok |
| 2026-07-25T02:26:06.558Z | reconcile-qa-quality-log-summary | code_review | codex | gpt-5.6-luna | 0 | 248.4s | 0 | ok |
| 2026-07-25T02:40:16.754Z | reconcile-qa-quality-log-summary | code_review | claude | opus | 0 | 850.2s | 1047492 | ok |
| 2026-07-25T02:47:02.899Z | reconcile-qa-quality-log-summary | qa | claude | sonnet | 0 | 406.1s | 3267092 | ok |
| 2026-07-27T02:19:33.313Z | doctor-quality-log-header-check | spec_review | codex | gpt-5.6-luna | 0 | 105.2s | 661088 | ok |
| 2026-07-27T02:20:49.480Z | doctor-quality-log-header-check | spec | claude | opus | 0 | 76.0s | 475288 | ok |
| 2026-07-27T02:22:06.173Z | doctor-quality-log-header-check | spec_review | codex | gpt-5.6-luna | 1 | 76.5s | 1165081 | ok |
| 2026-07-27T03:01:41.617Z | doctor-quality-log-header-check | plan | claude | sonnet | 0 | 129.4s | 1089741 | ok |
| 2026-07-27T03:05:04.110Z | doctor-quality-log-header-check | implement | codex | gpt-5.6-luna | 0 | 201.5s | 1418862 | ok |
| 2026-07-27T03:07:44.700Z | doctor-quality-log-header-check | code_review | codex | gpt-5.6-luna | 0 | 160.1s | - | ok |
| 2026-07-27T03:11:11.509Z | doctor-quality-log-header-check | code_review | claude | sonnet | 0 | 206.8s | 688174 | ok |
| 2026-07-27T03:13:11.123Z | doctor-quality-log-header-check | qa | claude | sonnet | 0 | 119.6s | 802736 | ok |
| 2026-07-31T04:46:39.889Z | preroute-review-loop-autoblock | spec_review | codex | gpt-5.6-sol | 0 | 219.1s | 1528809 | ok |
| 2026-07-31T04:51:03.441Z | preroute-review-loop-autoblock | spec | claude | opus | 0 | 263.4s | 2140919 | ok |
| 2026-07-31T04:53:56.557Z | preroute-review-loop-autoblock | spec_review | codex | gpt-5.6-sol | 1 | 173.0s | 2904265 | ok |
| 2026-07-31T05:07:11.846Z | preroute-review-loop-autoblock | spec | claude | opus | 0 | 795.1s | 2803811 | ok |
| 2026-07-31T05:09:32.477Z | preroute-review-loop-autoblock | spec_review | codex | gpt-5.6-sol | 2 | 140.5s | 4660803 | ok |
| 2026-07-31T05:15:20.287Z | preroute-review-loop-autoblock | spec | claude | opus | 0 | 347.6s | 2337519 | ok |
| 2026-07-31T05:22:24.076Z | preroute-review-loop-autoblock | spec_review | codex | gpt-5.6-sol | 3 | 141.2s | 6760237 | ok |
| 2026-07-31T05:32:53.848Z | preroute-review-loop-autoblock | spec | claude | opus | 0 | 601.1s | 4125997 | ok |
| 2026-07-31T05:36:51.842Z | preroute-review-loop-autoblock | spec_review | codex | gpt-5.6-sol | 4 | 189.5s | 8153571 | ok |
| 2026-07-31T06:11:36.955Z | preroute-review-loop-autoblock | plan | claude | sonnet | 0 | 692.9s | 5447116 | ok |
| 2026-07-31T06:26:03.771Z | preroute-review-loop-autoblock | implement | codex | gpt-5.6-sol | 0 | 865.9s | 8720041 | ok |
| 2026-07-31T06:34:19.621Z | preroute-review-loop-autoblock | code_review | codex | gpt-5.6-luna | 0 | 278.5s | - | ok |
| 2026-07-31T06:55:10.919Z | preroute-review-loop-autoblock | code_review | claude | opus | 0 | 1251.3s | 2370977 | ok |
| 2026-07-31T07:02:27.613Z | preroute-review-loop-autoblock | implement | codex | gpt-5.6-sol | 1 | 436.7s | 14831574 | ok |
| 2026-07-31T07:07:02.402Z | preroute-review-loop-autoblock | code_review | codex | gpt-5.6-luna | 1 | 274.2s | - | ok |
| 2026-07-31T07:25:11.382Z | preroute-review-loop-autoblock | code_review | claude | opus | 1 | 1088.9s | 3862076 | ok |
| 2026-07-31T13:27:56.523Z | preroute-review-loop-autoblock | spec_review | codex | gpt-5.6-sol | 0 | 260.3s | 2206953 | ok |
| 2026-07-31T13:35:06.038Z | preroute-review-loop-autoblock | spec_review | codex | gpt-5.6-sol | 1 | 180.1s | 3770050 | ok |
| 2026-07-31T13:42:01.376Z | preroute-review-loop-autoblock | spec_review | codex | gpt-5.6-sol | 2 | 219.3s | 5583168 | ok |
| 2026-07-31T13:49:24.547Z | preroute-review-loop-autoblock | spec_review | codex | gpt-5.6-sol | 3 | 281.2s | 7164924 | ok |
| 2026-07-31T13:54:09.104Z | preroute-review-loop-autoblock | spec_review | codex | gpt-5.6-sol | 4 | 211.6s | 9099540 | ok |
| 2026-07-31T14:00:03.831Z | preroute-review-loop-autoblock | spec_review | codex | gpt-5.6-sol | 5 | 187.8s | 11190246 | ok |
| 2026-07-31T14:04:02.306Z | preroute-review-loop-autoblock | spec_review | codex | gpt-5.6-sol | 6 | 171.6s | 12104506 | ok |
| 2026-07-31T15:21:54.899Z | preroute-review-loop-autoblock | spec_review | codex | gpt-5.6-sol | 7 | 100.7s | 12832952 | ok |
| 2026-07-31T15:24:30.960Z | preroute-review-loop-autoblock | spec_review | codex | gpt-5.6-sol | 8 | 100.7s | 13779665 | ok |
| 2026-07-31T15:27:44.228Z | preroute-review-loop-autoblock | spec_review | codex | gpt-5.6-sol | 9 | 83.4s | 14925313 | ok |
| 2026-07-31T15:35:45.595Z | preroute-review-loop-autoblock | plan | claude | sonnet | 0 | 481.4s | 3813282 | ok |
| 2026-07-31T15:50:27.589Z | preroute-review-loop-autoblock | implement | codex | gpt-5.6-sol | 0 | 881.9s | 24162097 | ok |
| 2026-07-31T15:55:38.954Z | preroute-review-loop-autoblock | code_review | codex | gpt-5.6-luna | 0 | 310.7s | - | ok |
| 2026-07-31T16:17:44.424Z | preroute-review-loop-autoblock | code_review | claude | opus | 0 | 1325.4s | 2142389 | ok |
| 2026-07-31T16:22:03.500Z | preroute-review-loop-autoblock | implement | codex | gpt-5.6-sol | 1 | 259.1s | 27974705 | ok |
| 2026-07-31T16:25:31.939Z | preroute-review-loop-autoblock | code_review | codex | gpt-5.6-luna | 1 | 207.7s | - | ok |
| 2026-07-31T16:42:14.893Z | preroute-review-loop-autoblock | code_review | claude | opus | 1 | 1002.9s | 1786130 | ok |
| 2026-07-31T16:47:11.354Z | preroute-review-loop-autoblock | implement | codex | gpt-5.6-sol | 2 | 296.4s | 33106495 | ok |
| 2026-07-31T16:51:27.980Z | preroute-review-loop-autoblock | code_review | codex | gpt-5.6-luna | 2 | 255.9s | - | ok |
| 2026-07-31T17:07:35.558Z | preroute-review-loop-autoblock | code_review | claude | opus | 2 | 967.5s | 1522544 | ok |
| 2026-07-31T17:13:52.636Z | preroute-review-loop-autoblock | qa | claude | sonnet | 0 | 377.1s | 3619566 | ok |
| 2026-08-09T16:52:31.520Z | worktree-workspace-node-modules-links | spec_review | codex | gpt-5.6-sol | 0 | 247.4s | 1090115 | ok |
| 2026-08-09T16:56:53.371Z | worktree-workspace-node-modules-links | spec | claude | opus | 0 | 261.6s | 729895 | ok |
| 2026-08-09T17:00:39.371Z | worktree-workspace-node-modules-links | spec_review | codex | gpt-5.6-sol | 1 | 225.8s | 2160113 | ok |
| 2026-08-09T17:07:10.340Z | worktree-workspace-node-modules-links | spec | claude | opus | 0 | 390.8s | 1522162 | ok |
| 2026-08-09T17:10:31.816Z | worktree-workspace-node-modules-links | spec_review | codex | gpt-5.6-sol | 2 | 201.3s | 3412943 | ok |
| 2026-08-09T17:18:47.852Z | worktree-workspace-node-modules-links | spec_review | codex | gpt-5.6-sol | 3 | 198.5s | 4733796 | ok |
| 2026-08-09T17:23:47.104Z | worktree-workspace-node-modules-links | plan | claude | sonnet | 0 | 269.0s | 2382209 | ok |
| 2026-08-09T17:38:06.238Z | worktree-workspace-node-modules-links | implement | codex | gpt-5.6-sol | 0 | 857.9s | 7502506 | ok |
| 2026-08-09T17:42:48.054Z | worktree-workspace-node-modules-links | code_review | codex | gpt-5.6-luna | 0 | 281.3s | - | ok |
| 2026-08-09T18:01:40.316Z | worktree-workspace-node-modules-links | code_review | claude | opus | 0 | 1132.2s | 1829890 | ok |
| 2026-08-09T18:16:25.726Z | worktree-workspace-node-modules-links | implement | codex | gpt-5.6-sol | 1 | 885.4s | 15438918 | ok |
| 2026-08-09T18:19:52.936Z | worktree-workspace-node-modules-links | code_review | codex | gpt-5.6-luna | 1 | 206.7s | - | ok |
| 2026-08-09T18:39:58.506Z | worktree-workspace-node-modules-links | code_review | claude | opus | 1 | 1205.5s | 6504489 | ok |
| 2026-08-09T18:57:14.340Z | worktree-workspace-node-modules-links | implement | codex | gpt-5.6-sol | 2 | 1035.8s | 24759505 | ok |
| 2026-08-09T19:02:39.289Z | worktree-workspace-node-modules-links | code_review | codex | gpt-5.6-luna | 2 | 324.4s | - | ok |
| 2026-08-09T19:16:24.055Z | worktree-workspace-node-modules-links | code_review | claude | opus | 2 | 824.7s | 4451541 | ok |
| 2026-08-09T20:16:53.171Z | worktree-workspace-node-modules-links | implement | codex | gpt-5.6-sol | 3 | 301.0s | 27333907 | ok |
| 2026-08-09T20:22:49.497Z | worktree-workspace-node-modules-links | code_review | codex | gpt-5.6-luna | 3 | 355.8s | - | ok |
| 2026-08-09T20:44:30.807Z | worktree-workspace-node-modules-links | code_review | claude | opus | 3 | 1301.3s | 1684377 | ok |
| 2026-08-09T20:57:28.865Z | worktree-workspace-node-modules-links | implement | codex | gpt-5.6-sol | 4 | 778.0s | 36755742 | ok |
| 2026-08-09T21:03:20.725Z | worktree-workspace-node-modules-links | code_review | codex | gpt-5.6-luna | 4 | 351.4s | - | ok |
| 2026-08-09T21:20:25.345Z | worktree-workspace-node-modules-links | code_review | claude | opus | 4 | 1024.6s | 1009550 | ok |
| 2026-08-09T23:40:23.278Z | worktree-workspace-node-modules-links | spec_review | codex | gpt-5.6-sol | 0 | 85.1s | 672183 | ok |
| 2026-08-10T01:11:40.200Z | worktree-workspace-node-modules-links | spec_review | codex | gpt-5.6-sol | 1 | 139.5s | 1718953 | ok |
| 2026-08-10T01:13:09.206Z | worktree-workspace-node-modules-links | plan | claude | sonnet | 0 | 89.0s | 706378 | ok |
| 2026-08-10T01:18:52.033Z | worktree-workspace-node-modules-links | implement | codex | gpt-5.6-sol | 0 | 342.8s | 39331008 | ok |
| 2026-08-10T01:23:53.596Z | worktree-workspace-node-modules-links | code_review | codex | gpt-5.6-luna | 0 | 301.3s | - | ok |
| 2026-08-10T01:48:09.767Z | worktree-workspace-node-modules-links | code_review | claude | opus | 0 | 1456.1s | 1499491 | ok |
| 2026-08-10T01:52:06.620Z | worktree-workspace-node-modules-links | qa | claude | sonnet | 0 | 236.8s | 2022293 | ok |
| 2026-08-11T01:36:43.550Z | relocate-orchestrator-to-src | spec_review | codex | gpt-5.6-sol | 0 | 338.8s | 2740256 | ok |
| 2026-08-11T01:44:19.305Z | relocate-orchestrator-to-src | spec | claude | opus | 0 | 455.6s | 4692915 | ok |
| 2026-08-11T01:49:38.593Z | relocate-orchestrator-to-src | spec_review | codex | gpt-5.6-sol | 1 | 319.1s | 5784649 | ok |
| 2026-08-11T01:56:21.078Z | relocate-orchestrator-to-src | spec | claude | opus | 0 | 402.3s | 3335137 | ok |
| 2026-08-11T01:58:30.506Z | relocate-orchestrator-to-src | spec_review | codex | gpt-5.6-sol | 2 | 129.3s | 6603003 | ok |
| 2026-08-11T02:21:08.937Z | relocate-orchestrator-to-src | plan | claude | sonnet | 0 | 287.4s | 1719467 | ok |
| 2026-08-11T02:40:54.866Z | relocate-orchestrator-to-src | implement | codex | gpt-5.6-sol | 0 | 1184.9s | 14382561 | ok |
| 2026-08-11T02:51:19.561Z | relocate-orchestrator-to-src | code_review | codex | gpt-5.6-luna | 0 | 334.0s | - | ok |
| 2026-08-11T03:15:04.255Z | relocate-orchestrator-to-src | code_review | claude | opus | 0 | 1424.6s | 2920408 | ok |
| 2026-08-11T03:26:10.205Z | relocate-orchestrator-to-src | implement | codex | gpt-5.6-sol | 1 | 665.9s | 24079356 | ok |
| 2026-08-11T03:34:44.051Z | relocate-orchestrator-to-src | code_review | codex | gpt-5.6-luna | 1 | 510.7s | - | ok |
| 2026-08-11T03:59:20.030Z | relocate-orchestrator-to-src | code_review | claude | opus | 1 | 1475.9s | 4547555 | ok |
| 2026-08-11T04:01:54.675Z | relocate-orchestrator-to-src | qa | claude | sonnet | 0 | 154.6s | 1560149 | ok |
| 2026-08-20T06:01:52.564Z | relax-reroute-gate-post-implement | spec_review | codex | gpt-5.6-sol | 0 | 220.3s | 1496869 | ok |
| 2026-08-20T06:11:45.261Z | relax-reroute-gate-post-implement | spec | claude | opus | 0 | 592.5s | 5286858 | ok |
| 2026-08-20T06:16:29.959Z | relax-reroute-gate-post-implement | spec_review | codex | gpt-5.6-sol | 1 | 284.5s | 4127705 | ok |
| 2026-08-20T06:25:22.268Z | relax-reroute-gate-post-implement | spec | claude | opus | 0 | 532.1s | 2779269 | ok |
| 2026-08-20T06:28:06.105Z | relax-reroute-gate-post-implement | spec_review | codex | gpt-5.6-sol | 2 | 163.7s | 5242438 | ok |
| 2026-08-20T06:34:28.404Z | relax-reroute-gate-post-implement | spec | claude | opus | 0 | 267.1s | 1787989 | ok |
| 2026-08-20T06:39:21.302Z | relax-reroute-gate-post-implement | spec_review | codex | gpt-5.6-sol | 3 | 292.8s | 7786914 | ok |
| 2026-08-20T06:44:27.637Z | relax-reroute-gate-post-implement | spec | claude | opus | 0 | 306.2s | 1858017 | ok |
| 2026-08-20T06:46:48.041Z | relax-reroute-gate-post-implement | spec_review | codex | gpt-5.6-sol | 4 | 140.3s | 10555440 | ok |
| 2026-08-21T03:05:56.002Z | relax-reroute-gate-post-implement | plan | claude | sonnet | 0 | 446.7s | 4288080 | ok |
| 2026-08-21T03:16:53.325Z | relax-reroute-gate-post-implement | implement | codex | gpt-5.6-sol | 0 | 656.1s | 6524869 | ok |
| 2026-08-21T03:20:58.676Z | relax-reroute-gate-post-implement | code_review | codex | gpt-5.6-luna | 0 | 244.7s | - | ok |
| 2026-08-21T03:43:05.671Z | relax-reroute-gate-post-implement | code_review | claude | opus | 0 | 1327.0s | 2932180 | ok |
| 2026-08-21T03:46:23.711Z | relax-reroute-gate-post-implement | qa | claude | sonnet | 0 | 198.0s | 2077385 | ok |
| 2026-08-22T04:48:17.133Z | archive-review-on-reroute | spec_review | codex | gpt-5.6-sol | 0 | 184.3s | 1679656 | ok |
| 2026-08-22T04:53:30.028Z | archive-review-on-reroute | spec | claude | opus | 0 | 312.8s | 1478953 | ok |
| 2026-08-22T04:56:07.089Z | archive-review-on-reroute | spec_review | codex | gpt-5.6-sol | 1 | 156.9s | 1557734 | ok |
| 2026-08-22T05:04:39.766Z | archive-review-on-reroute | plan | claude | sonnet | 0 | 512.5s | 7282302 | ok |
| 2026-08-22T05:18:54.789Z | archive-review-on-reroute | implement | codex | gpt-5.6-sol | 0 | 854.2s | 8149029 | ok |
| 2026-08-22T05:22:54.794Z | archive-review-on-reroute | code_review | codex | gpt-5.6-luna | 0 | 239.5s | - | ok |
| 2026-08-22T05:43:03.545Z | archive-review-on-reroute | code_review | claude | opus | 0 | 1208.7s | 4064638 | ok |
| 2026-08-22T05:45:19.913Z | archive-review-on-reroute | qa | claude | sonnet | 0 | 136.4s | 1071520 | ok |
| 2026-09-03T04:47:58.073Z | worktree-root-in-repo | spec_review | codex | gpt-5.6-luna | 0 | 295.7s | 1944059 | ok |
| 2026-09-03T04:59:21.465Z | worktree-root-in-repo | spec_review | codex | gpt-5.6-luna | 1 | 264.4s | 2941844 | ok |
| 2026-09-03T05:07:11.267Z | worktree-root-in-repo | spec | claude | opus | 0 | 469.7s | 1885527 | ok |
| 2026-09-03T05:13:13.334Z | worktree-root-in-repo | spec_review | codex | gpt-5.6-luna | 2 | 361.9s | 2427069 | ok |
| 2026-09-03T05:23:05.202Z | worktree-root-in-repo | spec | claude | opus | 0 | 515.5s | 2405590 | ok |
| 2026-09-03T05:25:57.177Z | worktree-root-in-repo | spec_review | codex | gpt-5.6-luna | 3 | 171.8s | 1724707 | ok |
| 2026-09-03T05:31:25.702Z | worktree-root-in-repo | spec | claude | opus | 0 | 328.4s | 3216754 | ok |
| 2026-09-03T05:33:52.785Z | worktree-root-in-repo | spec_review | codex | gpt-5.6-luna | 4 | 147.0s | 1727412 | ok |
| 2026-09-03T05:38:48.170Z | worktree-root-in-repo | plan | claude | sonnet | 0 | 269.9s | 2796514 | ok |
| 2026-09-03T05:58:32.998Z | worktree-root-in-repo | implement | codex | gpt-5.6-luna | 0 | 1184.0s | 14477246 | ok |
| 2026-09-03T06:04:12.747Z | worktree-root-in-repo | code_review | codex | gpt-5.6-luna | 0 | 339.2s | - | ok |
| 2026-09-03T06:16:54.470Z | worktree-root-in-repo | code_review | claude | sonnet | 0 | 761.7s | 934874 | ok |
| 2026-09-03T14:24:34.977Z | worktree-root-in-repo | spec_review | codex | gpt-5.6-luna | 0 | 229.7s | 1083965 | ok |
| 2026-09-03T14:30:55.797Z | worktree-root-in-repo | spec_review | codex | gpt-5.6-luna | 1 | 235.5s | 1415766 | ok |
| 2026-09-03T14:36:25.190Z | worktree-root-in-repo | spec_review | codex | gpt-5.6-luna | 2 | 193.9s | 1208777 | ok |
| 2026-09-03T14:41:21.379Z | worktree-root-in-repo | spec_review | codex | gpt-5.6-luna | 3 | 187.9s | 491817 | ok |
| 2026-09-03T14:44:50.328Z | worktree-root-in-repo | spec_review | codex | gpt-5.6-luna | 4 | 151.2s | 814804 | ok |
| 2026-09-03T14:47:30.028Z | worktree-root-in-repo | spec_review | codex | gpt-5.6-luna | 5 | 16.5s | - | failed |
| 2026-09-03T15:24:58.358Z | worktree-root-in-repo | spec_review | codex | gpt-5.6-luna | 5 | 168.9s | 750501 | ok |
| 2026-09-03T15:28:08.129Z | worktree-root-in-repo | plan | claude | sonnet | 0 | 189.8s | 1625802 | ok |
| 2026-09-03T15:45:24.755Z | worktree-root-in-repo | implement | codex | gpt-5.6-luna | 0 | 1036.6s | 11423005 | ok |
| 2026-09-03T15:53:50.157Z | worktree-root-in-repo | code_review | codex | gpt-5.6-luna | 0 | 504.8s | - | ok |
| 2026-09-03T16:08:15.219Z | worktree-root-in-repo | code_review | claude | sonnet | 0 | 865.0s | 1388693 | ok |
| 2026-09-03T18:25:01.148Z | worktree-root-in-repo | qa | claude | sonnet | 0 | 117.2s | 1440622 | ok |
| 2026-09-04T20:04:31.567Z | update-from-npm-registry | spec_review | codex | gpt-5.6-luna | 0 | 115.5s | 611551 | ok |
| 2026-09-04T20:09:30.094Z | update-from-npm-registry | plan | claude | sonnet | 0 | 279.4s | 2360647 | ok |
| 2026-09-04T20:16:33.264Z | update-from-npm-registry | implement | codex | gpt-5.6-luna | 0 | 422.4s | 3382976 | ok |
| 2026-09-04T20:22:56.875Z | update-from-npm-registry | code_review | codex | gpt-5.6-luna | 0 | 383.2s | - | ok |
| 2026-09-04T20:30:49.637Z | update-from-npm-registry | code_review | claude | sonnet | 0 | 472.7s | 1391613 | ok |
| 2026-09-04T20:33:15.957Z | update-from-npm-registry | implement | codex | gpt-5.6-luna | 1 | 146.3s | 2241234 | ok |
| 2026-09-04T20:38:48.936Z | update-from-npm-registry | code_review | codex | gpt-5.6-luna | 1 | 332.5s | - | ok |
| 2026-09-04T20:47:56.840Z | update-from-npm-registry | code_review | claude | sonnet | 1 | 547.9s | 2336961 | ok |
| 2026-09-04T20:50:14.051Z | update-from-npm-registry | implement | codex | gpt-5.6-luna | 2 | 137.2s | 2240774 | ok |
| 2026-09-04T20:55:26.086Z | update-from-npm-registry | code_review | codex | gpt-5.6-luna | 2 | 311.6s | - | ok |
| 2026-09-04T21:04:15.637Z | update-from-npm-registry | code_review | claude | sonnet | 2 | 529.5s | 1708646 | ok |
| 2026-09-04T23:26:39.663Z | update-from-npm-registry | spec_review | codex | gpt-5.6-luna | 0 | 80.7s | 288397 | ok |
| 2026-09-04T23:28:31.697Z | update-from-npm-registry | plan | claude | sonnet | 0 | 112.0s | 1528965 | ok |
| 2026-09-04T23:33:43.355Z | update-from-npm-registry | implement | codex | gpt-5.6-luna | 0 | 311.6s | 4399062 | ok |
| 2026-09-04T23:37:54.835Z | update-from-npm-registry | code_review | codex | gpt-5.6-luna | 0 | 250.9s | - | ok |
| 2026-09-04T23:47:10.670Z | update-from-npm-registry | code_review | claude | sonnet | 0 | 555.8s | 1048969 | ok |
| 2026-09-04T23:49:30.692Z | update-from-npm-registry | implement | codex | gpt-5.6-luna | 1 | 140.0s | 1033408 | ok |
| 2026-09-04T23:54:55.508Z | update-from-npm-registry | code_review | codex | gpt-5.6-luna | 1 | 324.3s | - | ok |
| 2026-09-05T00:02:44.178Z | update-from-npm-registry | code_review | claude | sonnet | 1 | 468.6s | 2202657 | ok |
| 2026-09-05T00:04:50.655Z | update-from-npm-registry | qa | claude | sonnet | 0 | 126.5s | 1473635 | ok |
| 2026-09-24T02:30:12.988Z | default-codex-models-to-gpt-6-generation | spec_review | codex | gpt-6-luna | 0 | 50.7s | 233185 | ok |
| 2026-09-24T02:36:29.978Z | default-codex-models-to-gpt-6-generation | plan | claude | sonnet | 0 | 112.7s | 1081029 | ok |
| 2026-09-24T02:46:50.529Z | default-codex-models-to-gpt-6-generation | implement | codex | gpt-6-luna | 0 | 619.0s | 2316943 | ok |
| 2026-09-24T02:47:22.376Z | default-codex-models-to-gpt-6-generation | code_review | codex | gpt-6-luna | 0 | 31.2s | - | ok |
| 2026-09-24T02:51:44.159Z | default-codex-models-to-gpt-6-generation | code_review | claude | sonnet | 0 | 261.7s | 1275064 | ok |
| 2026-09-24T02:52:53.064Z | default-codex-models-to-gpt-6-generation | qa | claude | sonnet | 0 | 68.9s | 604704 | ok |
| 2026-09-24T03:15:13.523Z | default-codex-models-to-gpt-6-generation | spec_review | codex | gpt-6-luna | 0 | 45.0s | 362406 | ok |
| 2026-09-24T03:16:36.656Z | default-codex-models-to-gpt-6-generation | plan | claude | sonnet | 0 | 83.1s | 928316 | ok |
| 2026-09-24T03:27:37.836Z | default-codex-models-to-gpt-6-generation | implement | codex | gpt-6-luna | 0 | 661.1s | 6015929 | ok |
| 2026-09-24T03:28:24.004Z | default-codex-models-to-gpt-6-generation | code_review | codex | gpt-6-luna | 0 | 45.4s | - | ok |
| 2026-09-24T03:34:19.826Z | default-codex-models-to-gpt-6-generation | code_review | claude | sonnet | 0 | 355.8s | 1410226 | ok |
| 2026-09-24T03:35:59.717Z | default-codex-models-to-gpt-6-generation | qa | claude | sonnet | 0 | 99.9s | 1374599 | ok |
| 2026-09-27T01:22:18.755Z | code-review-delta-rerounds | spec_review | codex | gpt-6-sol | 0 | 124.7s | 576784 | ok |
| 2026-09-27T01:24:51.922Z | code-review-delta-rerounds | spec | claude | opus | 0 | 153.0s | 1330464 | ok |
| 2026-09-27T01:25:58.835Z | code-review-delta-rerounds | spec_review | codex | gpt-6-sol | 1 | 66.8s | 1269035 | ok |
| 2026-09-27T01:39:31.364Z | code-review-delta-rerounds | plan | claude | sonnet | 0 | 576.4s | 4800246 | ok |
| 2026-09-27T01:59:06.924Z | code-review-delta-rerounds | implement | codex | gpt-6-sol | 0 | 1173.6s | 9110864 | ok |
| 2026-09-27T02:00:54.110Z | code-review-delta-rerounds | code_review | codex | gpt-6-luna | 0 | 106.6s | - | ok |
| 2026-09-27T02:13:07.728Z | code-review-delta-rerounds | code_review | claude | opus | 0 | 733.6s | 1164385 | ok |
| 2026-09-27T02:21:51.292Z | code-review-delta-rerounds | implement | codex | gpt-6-sol | 1 | 523.5s | 16734046 | ok |
| 2026-09-27T02:23:16.398Z | code-review-delta-rerounds | code_review | codex | gpt-6-luna | 1 | 84.6s | - | ok |
| 2026-09-27T02:36:30.376Z | code-review-delta-rerounds | code_review | claude | opus | 1 | 793.9s | 1573921 | ok |
| 2026-09-27T02:39:08.371Z | code-review-delta-rerounds | qa | claude | sonnet | 0 | 158.0s | 1570880 | ok |
| 2026-09-27T01:54:40.194Z | fix-staged-deletion-autocommit-and-dir-refs | spec_review | codex | gpt-6-sol | 0 | 163.2s | 925290 | ok |
| 2026-09-27T01:58:58.238Z | fix-staged-deletion-autocommit-and-dir-refs | spec | claude | opus | 0 | 257.8s | 2558127 | ok |
| 2026-09-27T02:01:03.422Z | fix-staged-deletion-autocommit-and-dir-refs | spec_review | codex | gpt-6-sol | 1 | 125.0s | 1803357 | ok |
| 2026-09-27T09:31:33.944Z | anchored-lens-patterns-check | implement | codex | gpt-6-luna | 0 | 360.0s | 1249840 | ok |
| 2026-09-27T09:32:07.950Z | anchored-lens-patterns-check | code_review | codex | gpt-6-luna | 0 | 33.4s | - | ok |
| 2026-09-27T09:35:18.152Z | anchored-lens-patterns-check | code_review | claude | sonnet | 0 | 190.2s | 614976 | ok |
| 2026-09-27T09:36:16.667Z | anchored-lens-patterns-check | qa | claude | sonnet | 0 | 58.5s | 661084 | ok |
| 2026-09-27T09:29:55.566Z | affected-files-preflight-at-code-review | spec_review | codex | gpt-6-sol | 0 | 140.7s | 979697 | ok |
| 2026-09-27T09:30:45.675Z | affected-files-preflight-at-code-review | spec | claude | opus | 0 | 49.9s | 579321 | ok |
| 2026-09-27T09:31:47.923Z | affected-files-preflight-at-code-review | spec_review | codex | gpt-6-sol | 1 | 62.0s | 1467687 | ok |
| 2026-09-27T10:21:37.764Z | fix-staged-deletion-autocommit-and-dir-refs | plan | claude | sonnet | 0 | 623.1s | 8044244 | ok |
| 2026-09-27T10:38:28.011Z | fix-staged-deletion-autocommit-and-dir-refs | implement | codex | gpt-6-sol | 0 | 1009.4s | 3338949 | ok |
| 2026-09-27T10:39:51.237Z | fix-staged-deletion-autocommit-and-dir-refs | code_review | codex | gpt-6-luna | 0 | 81.9s | - | ok |
| 2026-09-27T10:57:02.319Z | fix-staged-deletion-autocommit-and-dir-refs | code_review | claude | opus | 0 | 1031.0s | 1619725 | ok |
| 2026-09-27T11:07:47.063Z | fix-staged-deletion-autocommit-and-dir-refs | implement | codex | gpt-6-sol | 1 | 644.7s | 8119756 | ok |
| 2026-09-27T11:09:22.941Z | fix-staged-deletion-autocommit-and-dir-refs | code_review | codex | gpt-6-luna | 1 | 95.2s | - | ok |
| 2026-09-27T11:23:52.243Z | fix-staged-deletion-autocommit-and-dir-refs | code_review | claude | opus | 1 | 869.3s | 1860115 | ok |
| 2026-09-27T11:28:52.120Z | fix-staged-deletion-autocommit-and-dir-refs | implement | codex | gpt-6-sol | 2 | 299.8s | 11585026 | ok |
| 2026-09-27T11:30:38.647Z | fix-staged-deletion-autocommit-and-dir-refs | code_review | codex | gpt-6-luna | 2 | 106.0s | - | ok |
| 2026-09-27T11:47:33.335Z | fix-staged-deletion-autocommit-and-dir-refs | code_review | claude | opus | 2 | 1014.7s | 2720461 | ok |
| 2026-09-27T11:50:30.486Z | fix-staged-deletion-autocommit-and-dir-refs | qa | claude | sonnet | 0 | 177.1s | 1686927 | ok |
| 2026-09-27T13:06:51.020Z | affected-files-preflight-at-code-review | plan | claude | sonnet | 0 | 763.0s | 5768483 | ok |
| 2026-09-27T13:20:19.012Z | affected-files-preflight-at-code-review | implement | codex | gpt-6-sol | 0 | 806.0s | 9193389 | ok |
| 2026-09-27T13:21:56.893Z | affected-files-preflight-at-code-review | code_review | codex | gpt-6-luna | 0 | 97.1s | - | ok |
| 2026-09-27T13:43:54.984Z | affected-files-preflight-at-code-review | code_review | claude | opus | 0 | 1318.1s | 2496826 | ok |
| 2026-09-27T13:56:42.442Z | affected-files-preflight-at-code-review | implement | codex | gpt-6-sol | 1 | 767.4s | 21399702 | ok |
| 2026-09-27T13:58:37.335Z | affected-files-preflight-at-code-review | code_review | codex | gpt-6-luna | 1 | 114.2s | - | ok |
| 2026-09-27T14:16:25.971Z | affected-files-preflight-at-code-review | code_review | claude | opus | 1 | 1068.6s | 2707436 | ok |
| 2026-09-27T14:24:17.171Z | affected-files-preflight-at-code-review | implement | codex | gpt-6-sol | 2 | 471.1s | 25985055 | ok |
| 2026-09-27T14:25:52.469Z | affected-files-preflight-at-code-review | code_review | codex | gpt-6-luna | 2 | 94.5s | - | ok |
| 2026-09-27T14:38:07.846Z | affected-files-preflight-at-code-review | code_review | claude | opus | 2 | 735.3s | 1926226 | ok |
| 2026-09-27T14:51:30.791Z | affected-files-preflight-at-code-review | qa | claude | sonnet | 0 | 365.7s | 3406349 | ok |
| 2026-09-29T01:03:40.034Z | rebaseline-claude-matrix-for-5-5 | spec_review | codex | gpt-6-sol | 0 | 103.5s | 556633 | ok |
| 2026-09-29T01:04:50.665Z | claude-55-calibration | spec_review | codex | gpt-6-sol | 0 | 174.6s | 1022038 | ok |
| 2026-09-29T01:11:47.068Z | claude-55-calibration | spec | claude | opus | 0 | 416.2s | 4975686 | ok |
| 2026-09-29T01:13:46.384Z | claude-55-calibration | spec_review | codex | gpt-6-sol | 1 | 119.2s | 2012335 | ok |
| 2026-09-29T02:42:50.258Z | rebaseline-claude-matrix-for-5-5 | plan | claude | sonnet | 0 | 335.9s | 2476319 | ok |
| 2026-09-29T02:51:29.394Z | rebaseline-claude-matrix-for-5-5 | implement | codex | gpt-6-sol | 0 | 518.2s | 2271867 | ok |
| 2026-09-29T02:53:27.484Z | rebaseline-claude-matrix-for-5-5 | code_review | codex | gpt-6-luna | 0 | 72.9s | - | ok |
| 2026-09-29T03:08:26.741Z | rebaseline-claude-matrix-for-5-5 | code_review | claude | opus | 0 | 899.2s | 1857023 | ok |
| 2026-09-29T03:13:25.418Z | rebaseline-claude-matrix-for-5-5 | implement | codex | gpt-6-sol | 1 | 298.6s | 5480914 | ok |
| 2026-09-29T03:19:20.495Z | rebaseline-claude-matrix-for-5-5 | implement | codex | gpt-6-sol | 1 | 248.6s | 8639837 | ok |
| 2026-09-29T03:20:38.154Z | rebaseline-claude-matrix-for-5-5 | code_review | codex | gpt-6-luna | 1 | 77.0s | - | ok |
| 2026-09-29T03:31:20.145Z | rebaseline-claude-matrix-for-5-5 | code_review | claude | opus | 1 | 642.0s | 1808653 | ok |
| 2026-09-29T03:33:32.662Z | rebaseline-claude-matrix-for-5-5 | qa | claude | sonnet | 0 | 132.5s | 1072379 | ok |
| 2026-09-29T03:51:48.693Z | claude-55-calibration | plan | claude | opus | 0 | 421.2s | 6859230 | ok |
| 2026-09-29T04:04:00.742Z | claude-55-calibration | implement | codex | gpt-6-sol | 0 | 731.1s | 6297607 | ok |
| 2026-09-29T04:05:25.066Z | claude-55-calibration | code_review | codex | gpt-6-luna | 0 | 83.3s | - | ok |
| 2026-09-29T04:14:30.024Z | claude-55-calibration | code_review | claude | opus | 0 | 544.9s | 973044 | ok |
| 2026-09-29T04:17:01.252Z | claude-55-calibration | qa | claude | sonnet | 0 | 151.2s | 1995179 | ok |
| 2026-09-30T04:41:18.002Z | recalibrate-canon-spec-review-for-5-5 | spec_review | codex | gpt-6-luna | 0 | 54.7s | 226428 | ok |
| 2026-09-30T04:52:33.327Z | recalibrate-canon-spec-review-for-5-5 | plan | claude | sonnet | 0 | 71.9s | 882404 | ok |
| 2026-09-30T05:02:06.752Z | recalibrate-canon-spec-review-for-5-5 | implement | codex | gpt-6-luna | 0 | 572.5s | 3437676 | ok |
| 2026-09-30T05:02:51.204Z | recalibrate-canon-spec-review-for-5-5 | code_review | codex | gpt-6-luna | 0 | 43.3s | - | ok |
| 2026-09-30T05:03:55.167Z | recalibrate-canon-spec-review-for-5-5 | code_review | claude | sonnet | 0 | 63.9s | 576080 | ok |
| 2026-09-30T05:04:32.019Z | recalibrate-canon-spec-review-for-5-5 | qa | claude | sonnet | 0 | 36.8s | 369971 | ok |
| 2026-10-02T03:30:30.274Z | refactor-spec-correctness-audit-ac | spec_review | codex | gpt-6-luna | 0 | 38.6s | 241295 | ok |
| 2026-10-02T03:34:13.145Z | refactor-spec-correctness-audit-ac | plan | claude | sonnet | 0 | 56.7s | 856550 | ok |
| 2026-10-02T03:42:58.948Z | refactor-spec-correctness-audit-ac | implement | codex | gpt-6-luna | 0 | 524.7s | 2115727 | ok |
| 2026-10-02T03:43:24.483Z | refactor-spec-correctness-audit-ac | code_review | codex | gpt-6-luna | 0 | 24.7s | - | ok |
| 2026-10-02T03:44:33.804Z | refactor-spec-correctness-audit-ac | code_review | claude | sonnet | 0 | 69.3s | 698879 | ok |
| 2026-10-02T03:45:18.566Z | refactor-spec-correctness-audit-ac | qa | claude | sonnet | 0 | 44.8s | 433704 | ok |
| 2026-10-02T04:00:42.371Z | refactor-spec-correctness-audit-ac | spec_review | codex | gpt-6-luna | 0 | 39.3s | 152014 | ok |
| 2026-10-02T04:01:17.142Z | refactor-spec-correctness-audit-ac | plan | claude | sonnet | 0 | 34.8s | 372989 | ok |
| 2026-10-02T04:04:24.990Z | refactor-spec-correctness-audit-ac | implement | codex | gpt-6-luna | 0 | 187.8s | 3009275 | ok |
| 2026-10-02T04:05:48.722Z | refactor-spec-correctness-audit-ac | code_review | codex | gpt-6-luna | 0 | 82.9s | - | ok |
| 2026-10-02T04:06:43.226Z | refactor-spec-correctness-audit-ac | code_review | claude | sonnet | 0 | 54.5s | 585198 | ok |
| 2026-10-02T04:07:14.061Z | refactor-spec-correctness-audit-ac | qa | claude | sonnet | 0 | 30.8s | 374295 | ok |
| 2026-10-02T04:25:48.239Z | refactor-spec-correctness-audit-ac | spec_review | codex | gpt-6-luna | 0 | 22.0s | 77126 | ok |
| 2026-10-02T04:26:47.542Z | refactor-spec-correctness-audit-ac | plan | claude | sonnet | 0 | 59.3s | 490809 | ok |
| 2026-10-02T04:32:30.235Z | refactor-spec-correctness-audit-ac | implement | codex | gpt-6-luna | 0 | 342.6s | 5133360 | ok |
| 2026-10-02T04:33:46.842Z | refactor-spec-correctness-audit-ac | code_review | codex | gpt-6-luna | 0 | 75.8s | - | ok |
| 2026-10-02T04:34:51.153Z | refactor-spec-correctness-audit-ac | code_review | claude | sonnet | 0 | 64.3s | 597770 | ok |
| 2026-10-02T04:35:35.171Z | refactor-spec-correctness-audit-ac | qa | claude | sonnet | 0 | 44.0s | 464621 | ok |
| 2026-10-04T01:33:33.431Z | affected-files-fail-closed | spec_review | codex | gpt-6.1-sol | 0 | 194.8s | 1039076 | ok |
| 2026-10-04T01:35:01.628Z | affected-files-fail-closed | spec | claude | opus | 0 | 88.0s | 1062222 | ok |
| 2026-10-04T01:36:37.641Z | affected-files-fail-closed | spec_review | codex | gpt-6.1-sol | 1 | 95.9s | 1698004 | ok |
| 2026-10-04T01:42:48.460Z | affected-files-fail-closed | plan | claude | opus | 0 | 246.0s | 2377966 | ok |
| 2026-10-04T01:51:43.126Z | affected-files-fail-closed | implement | codex | gpt-6.1-sol | 0 | 533.9s | 2459728 | ok |
| 2026-10-04T01:53:01.639Z | affected-files-fail-closed | code_review | codex | gpt-6-luna | 0 | 78.0s | - | ok |
| 2026-10-04T01:59:16.670Z | affected-files-fail-closed | code_review | claude | opus | 0 | 375.0s | 873294 | ok |
| 2026-10-04T02:05:05.922Z | affected-files-fail-closed | implement | codex | gpt-6.1-sol | 1 | 349.2s | 4665856 | ok |
| 2026-10-04T02:07:12.815Z | affected-files-fail-closed | code_review | codex | gpt-6-luna | 1 | 126.4s | - | ok |
| 2026-10-04T02:13:57.819Z | affected-files-fail-closed | code_review | claude | opus | 1 | 405.0s | 1040913 | ok |
| 2026-10-04T02:18:02.673Z | affected-files-fail-closed | implement | codex | gpt-6.1-sol | 2 | 244.8s | 7218250 | ok |
| 2026-10-04T02:19:39.876Z | affected-files-fail-closed | code_review | codex | gpt-6-luna | 2 | 96.6s | - | ok |
| 2026-10-04T02:24:56.522Z | affected-files-fail-closed | code_review | claude | opus | 2 | 316.6s | 964187 | ok |
| 2026-10-04T02:25:42.429Z | affected-files-fail-closed | qa | claude | sonnet | 0 | 45.9s | 408087 | ok |
| 2026-10-06T00:28:42.631Z | rearm-spec-gate | spec_review | codex | gpt-6-luna | 0 | 47.8s | 401813 | ok |
| 2026-10-06T00:34:27.609Z | rearm-spec-gate | plan | claude | sonnet | 0 | 70.2s | 620221 | ok |
| 2026-10-06T00:45:22.184Z | rearm-spec-gate | implement | codex | gpt-6-luna | 0 | 653.5s | 5320194 | ok |
| 2026-10-06T00:47:51.132Z | rearm-spec-gate | code_review | codex | gpt-6-luna | 0 | 147.8s | - | ok |
| 2026-10-06T00:49:26.133Z | rearm-spec-gate | code_review | claude | sonnet | 0 | 95.0s | 439926 | ok |
| 2026-10-06T00:51:22.948Z | rearm-spec-gate | implement | codex | gpt-6-luna | 1 | 116.8s | 6898940 | ok |
| 2026-10-06T00:53:42.165Z | rearm-spec-gate | code_review | codex | gpt-6-luna | 1 | 19.6s | - | ok |
| 2026-10-06T00:54:47.085Z | rearm-spec-gate | code_review | claude | sonnet | 1 | 64.9s | 745529 | ok |
| 2026-10-06T00:55:36.718Z | rearm-spec-gate | qa | claude | sonnet | 0 | 49.6s | 407000 | ok |
| 2026-10-16T01:43:47.695Z | configurable-docs-freshness | spec_review | codex | gpt-6.1-sol | 0 | 247.7s | 1514573 | ok |
| 2026-10-16T01:45:00.159Z | configurable-docs-freshness | spec | claude | opus | 0 | 72.0s | 953016 | ok |
| 2026-10-16T01:46:13.873Z | configurable-docs-freshness | spec_review | codex | gpt-6.1-sol | 1 | 73.6s | 2386435 | ok |
| 2026-10-16T02:25:19.186Z | configurable-docs-freshness | plan | claude | opus | 0 | 506.5s | 10708696 | ok |
| 2026-10-16T02:40:56.006Z | configurable-docs-freshness | implement | codex | gpt-6.1-sol | 0 | 935.9s | 6325159 | ok |
| 2026-10-16T02:42:02.886Z | configurable-docs-freshness | code_review | codex | gpt-6-luna | 0 | 65.5s | - | ok |
| 2026-10-16T02:52:38.502Z | configurable-docs-freshness | code_review | claude | opus | 0 | 635.5s | 1059354 | ok |
| 2026-10-16T03:02:14.910Z | configurable-docs-freshness | implement | codex | gpt-6.1-sol | 1 | 576.3s | 11427723 | ok |
| 2026-10-16T03:03:31.314Z | configurable-docs-freshness | code_review | codex | gpt-6-luna | 1 | 74.7s | - | ok |
| 2026-10-16T03:11:57.031Z | configurable-docs-freshness | code_review | claude | opus | 1 | 505.6s | 1439949 | ok |
| 2026-10-16T03:15:31.403Z | configurable-docs-freshness | qa | claude | claude-haiku-5-5 | 0 | 214.4s | 1103803 | ok |
| 2026-10-17T02:58:45.833Z | per-task-telemetry-fragments | spec_review | codex | gpt-6.1-sol | 0 | 84.8s | 1040130 | ok |
| 2026-10-17T02:59:26.597Z | per-task-telemetry-fragments | spec | claude | opus | 0 | 40.6s | 638019 | ok |
| 2026-10-17T02:59:58.230Z | per-task-telemetry-fragments | spec_review | codex | gpt-6.1-sol | 1 | 31.5s | 1601655 | ok |
| 2026-10-17T03:11:23.875Z | per-task-telemetry-fragments | plan | claude | opus | 0 | 650.2s | 8505068 | ok |
| 2026-10-17T03:20:23.439Z | per-task-telemetry-fragments | implement | codex | gpt-6.1-sol | 0 | 538.6s | 5841486 | ok |
| 2026-10-17T03:22:35.654Z | per-task-telemetry-fragments | code_review | codex | gpt-6-luna | 0 | 131.4s | - | ok |
| 2026-10-17T03:31:55.415Z | per-task-telemetry-fragments | code_review | claude | opus | 0 | 559.7s | 1321146 | ok |
| 2026-10-17T03:35:33.482Z | per-task-telemetry-fragments | implement | codex | gpt-6.1-sol | 1 | 218.0s | 9385085 | ok |
| 2026-10-17T03:36:37.608Z | per-task-telemetry-fragments | code_review | codex | gpt-6-luna | 1 | 63.2s | - | ok |
| 2026-10-17T03:44:42.279Z | per-task-telemetry-fragments | code_review | claude | opus | 1 | 484.6s | 1819984 | ok |
| 2026-10-17T12:34:01.660Z | per-task-telemetry-fragments | spec_review | codex | gpt-6.1-sol | 0 | 124.5s | 1186719 | ok |
| 2026-10-17T12:35:41.554Z | per-task-telemetry-fragments | spec_review | codex | gpt-6.1-sol | 1 | 62.9s | 2203147 | ok |
| 2026-10-17T12:38:21.645Z | per-task-telemetry-fragments | plan | claude | opus | 0 | 160.1s | 1965498 | ok |
| 2026-10-17T12:43:24.697Z | per-task-telemetry-fragments | implement | codex | gpt-6.1-sol | 0 | 303.0s | 14360995 | ok |
| 2026-10-17T12:44:35.223Z | per-task-telemetry-fragments | code_review | codex | gpt-6-luna | 0 | 67.7s | - | ok |
| 2026-10-17T12:53:34.916Z | per-task-telemetry-fragments | code_review | claude | opus | 0 | 539.6s | 1343609 | ok |
| 2026-10-17T12:54:49.379Z | per-task-telemetry-fragments | qa | claude | claude-haiku-5-5 | 0 | 74.4s | 1050680 | ok |
| 2026-10-20T03:12:25.602Z | agent-failure-parks-phase | spec_review | codex | gpt-6.1-sol | 0 | 149.5s | 1290910 | ok |
| 2026-10-20T03:14:36.989Z | agent-failure-parks-phase | spec | claude | opus | 0 | 131.2s | 1724440 | ok |
| 2026-10-20T03:15:40.518Z | agent-failure-parks-phase | spec_review | codex | gpt-6.1-sol | 1 | 63.4s | 2230065 | ok |
| 2026-10-20T03:24:21.648Z | agent-failure-parks-phase | plan | claude | opus | 0 | 505.6s | 8646016 | ok |
| 2026-10-20T03:31:38.128Z | agent-failure-parks-phase | implement | codex | gpt-6.1-sol | 0 | 435.0s | 3384562 | ok |
| 2026-10-20T03:32:50.286Z | agent-failure-parks-phase | code_review | codex | gpt-6-luna | 0 | 70.8s | - | ok |
| 2026-10-20T03:43:20.054Z | agent-failure-parks-phase | code_review | claude | opus | 0 | 629.7s | 1206255 | ok |
| 2026-10-20T03:44:25.556Z | agent-failure-parks-phase | qa | claude | claude-haiku-5-5 | 0 | 65.5s | 619982 | ok |
| 2026-10-20T03:48:40.330Z | autocommit-retry-at-review-entry | spec_review | codex | gpt-6-luna | 0 | 35.1s | 405582 | ok |
| 2026-10-20T03:49:26.754Z | autocommit-retry-at-review-entry | spec | claude | sonnet | 0 | 46.3s | 827823 | ok |
| 2026-10-20T03:49:54.611Z | autocommit-retry-at-review-entry | spec_review | codex | gpt-6-luna | 1 | 27.7s | 745788 | ok |
| 2026-10-20T03:51:13.759Z | autocommit-retry-at-review-entry | plan | claude | sonnet | 0 | 79.0s | 1368123 | ok |
| 2026-10-20T03:56:38.939Z | autocommit-retry-at-review-entry | implement | codex | gpt-6-luna | 0 | 324.5s | 3699506 | ok |
| 2026-10-20T03:58:00.700Z | autocommit-retry-at-review-entry | code_review | codex | gpt-6-luna | 0 | 62.7s | - | ok |
| 2026-10-20T03:59:03.027Z | autocommit-retry-at-review-entry | code_review | claude | sonnet | 0 | 62.3s | 747485 | ok |
| 2026-10-20T04:04:22.162Z | autocommit-retry-at-review-entry | implement | codex | gpt-6-luna | 1 | 319.1s | 12953669 | ok |
| 2026-10-20T04:04:47.711Z | autocommit-retry-at-review-entry | code_review | codex | gpt-6-luna | 1 | 24.9s | - | ok |
| 2026-10-20T04:05:48.346Z | autocommit-retry-at-review-entry | code_review | claude | sonnet | 1 | 60.6s | 646008 | ok |
| 2026-10-20T04:07:07.445Z | autocommit-retry-at-review-entry | qa | claude | claude-haiku-5-5 | 0 | 79.1s | 987192 | ok |
| 2026-10-20T03:08:38.593Z | watch-crash-not-step-done | spec_review | codex | gpt-6-luna | 0 | 22.1s | 237696 | ok |
| 2026-10-20T03:09:23.843Z | watch-crash-not-step-done | spec | claude | sonnet | 0 | 45.1s | 1030696 | ok |
| 2026-10-20T03:09:40.932Z | watch-crash-not-step-done | spec_review | codex | gpt-6-luna | 1 | 17.0s | 521211 | ok |
| 2026-10-20T03:10:50.517Z | watch-crash-not-step-done | plan | claude | sonnet | 0 | 69.5s | 931301 | ok |
| 2026-10-20T03:14:05.562Z | watch-crash-not-step-done | implement | codex | gpt-6-luna | 0 | 194.4s | 2799691 | ok |
| 2026-10-20T03:14:36.787Z | watch-crash-not-step-done | code_review | codex | gpt-6-luna | 0 | 21.5s | - | ok |
| 2026-10-20T03:16:11.285Z | watch-crash-not-step-done | code_review | claude | sonnet | 0 | 94.5s | 616506 | ok |
| 2026-10-20T03:16:53.235Z | watch-crash-not-step-done | spec_review | codex | gpt-6-luna | 0 | 19.4s | 145088 | ok |
| 2026-10-20T03:17:33.602Z | watch-crash-not-step-done | plan | claude | sonnet | 0 | 40.4s | 577355 | ok |
| 2026-10-20T03:20:11.793Z | watch-crash-not-step-done | implement | codex | gpt-6-luna | 0 | 158.1s | 6870864 | ok |
| 2026-10-20T03:21:52.721Z | watch-crash-not-step-done | code_review | codex | gpt-6-luna | 0 | 70.6s | - | ok |
| 2026-10-20T03:23:06.756Z | watch-crash-not-step-done | code_review | claude | sonnet | 0 | 74.0s | 616101 | ok |
| 2026-10-20T03:23:55.552Z | watch-crash-not-step-done | spec_review | codex | gpt-6-luna | 0 | 21.0s | 159002 | ok |
| 2026-10-20T03:24:44.844Z | watch-crash-not-step-done | plan | claude | sonnet | 0 | 49.3s | 688958 | ok |
| 2026-10-20T03:28:18.860Z | watch-crash-not-step-done | implement | codex | gpt-6-luna | 0 | 214.0s | 13617502 | ok |
| 2026-10-20T03:29:24.218Z | watch-crash-not-step-done | code_review | codex | gpt-6-luna | 0 | 64.8s | - | ok |
| 2026-10-20T03:30:59.595Z | watch-crash-not-step-done | code_review | claude | sonnet | 0 | 95.4s | 863961 | ok |
| 2026-10-20T03:34:50.339Z | watch-crash-not-step-done | qa | claude | claude-haiku-5-5 | 0 | 204.4s | 749107 | ok |
| 2026-10-20T03:44:27.396Z | watch-crash-not-step-done | spec_review | codex | gpt-6-luna | 0 | 23.2s | 234558 | ok |
| 2026-10-20T03:45:31.650Z | watch-crash-not-step-done | plan | claude | sonnet | 0 | 64.2s | 760412 | ok |
| 2026-10-20T03:49:19.460Z | watch-crash-not-step-done | implement | codex | gpt-6-luna | 0 | 227.8s | 20941167 | ok |
| 2026-10-20T03:49:51.836Z | watch-crash-not-step-done | code_review | codex | gpt-6-luna | 0 | 31.9s | - | ok |
| 2026-10-20T03:51:33.040Z | watch-crash-not-step-done | code_review | claude | sonnet | 0 | 101.2s | 433535 | ok |
| 2026-10-20T03:54:32.349Z | watch-crash-not-step-done | qa | claude | claude-haiku-5-5 | 0 | 179.3s | 1129891 | ok |
| 2026-10-20T04:28:32.334Z | watch-late-attach-crash | spec_review | codex | gpt-6-luna | 0 | 23.8s | 307895 | ok |
| 2026-10-20T04:29:47.068Z | watch-late-attach-crash | plan | claude | sonnet | 0 | 74.6s | 1060108 | ok |
| 2026-10-20T04:35:38.202Z | watch-late-attach-crash | implement | codex | gpt-6-luna | 0 | 350.4s | 2337740 | ok |
| 2026-10-20T04:36:16.575Z | watch-late-attach-crash | code_review | codex | gpt-6-luna | 0 | 37.9s | - | ok |
| 2026-10-20T04:37:42.427Z | watch-late-attach-crash | code_review | claude | sonnet | 0 | 85.8s | 543076 | ok |
| 2026-10-20T04:38:26.843Z | watch-late-attach-crash | qa | claude | claude-haiku-5-5 | 0 | 44.4s | 790668 | ok |
| 2026-10-21T01:40:13.923Z | base-drift-conflicts-only | spec_review | codex | gpt-6-luna | 0 | 43.5s | 434622 | ok |
| 2026-10-21T01:41:38.531Z | base-drift-conflicts-only | spec | claude | opus | 0 | 84.5s | 574187 | ok |
| 2026-10-21T01:42:17.990Z | base-drift-conflicts-only | spec_review | codex | gpt-6-luna | 1 | 39.4s | 710872 | ok |
| 2026-10-21T01:43:37.546Z | base-drift-conflicts-only | spec | claude | opus | 0 | 79.5s | 557525 | ok |
| 2026-10-21T01:44:12.177Z | base-drift-conflicts-only | spec_review | codex | gpt-6-luna | 2 | 34.5s | 956442 | ok |
| 2026-10-21T01:48:22.071Z | base-drift-conflicts-only | plan | claude | opus | 0 | 249.8s | 2058399 | ok |
| 2026-10-21T01:56:16.467Z | base-drift-conflicts-only | implement | codex | gpt-6-luna | 0 | 473.8s | 9361730 | ok |
| 2026-10-21T01:57:12.660Z | base-drift-conflicts-only | code_review | codex | gpt-6-luna | 0 | 55.7s | - | ok |
| 2026-10-21T02:01:07.533Z | base-drift-conflicts-only | code_review | claude | opus | 0 | 234.8s | 912487 | ok |
| 2026-10-21T02:03:52.712Z | base-drift-conflicts-only | implement | codex | gpt-6-luna | 1 | 165.1s | 13978345 | ok |
| 2026-10-21T02:04:18.857Z | base-drift-conflicts-only | code_review | codex | gpt-6-luna | 1 | 25.6s | - | ok |
| 2026-10-21T02:12:49.445Z | base-drift-conflicts-only | code_review | claude | opus | 1 | 510.6s | 1176490 | ok |
| 2026-10-21T02:15:44.000Z | base-drift-conflicts-only | qa | claude | claude-haiku-5-5 | 0 | 174.5s | 990496 | ok |
| 2026-10-21T01:41:52.276Z | full-send-tail-push-and-watch | spec_review | codex | gpt-6-luna | 0 | 40.9s | 199761 | ok |
| 2026-10-21T02:17:24.214Z | full-send-tail-push-and-watch | spec_review | codex | gpt-6-luna | 0 | 40.0s | 531990 | ok |
| 2026-10-21T02:19:29.186Z | full-send-tail-push-and-watch | spec | claude | opus | 0 | 124.9s | 961521 | ok |
| 2026-10-21T02:20:23.992Z | full-send-tail-push-and-watch | spec_review | codex | gpt-6-luna | 1 | 54.7s | 883724 | ok |
| 2026-10-21T02:21:38.590Z | full-send-tail-push-and-watch | spec | claude | opus | 0 | 74.5s | 491747 | ok |
| 2026-10-21T02:22:53.484Z | full-send-tail-push-and-watch | spec_review | codex | gpt-6-luna | 2 | 74.8s | 1434622 | ok |
| 2026-10-21T02:25:23.528Z | full-send-tail-push-and-watch | spec_review | codex | gpt-6-luna | 0 | 78.7s | 2240497 | ok |
| 2026-10-21T02:26:08.184Z | full-send-tail-push-and-watch | spec | claude | opus | 0 | 44.5s | 691367 | ok |
| 2026-10-21T02:27:11.224Z | full-send-tail-push-and-watch | spec_review | codex | gpt-6-luna | 1 | 63.0s | 2869269 | ok |
| 2026-10-21T02:28:07.490Z | full-send-tail-push-and-watch | spec | claude | opus | 0 | 56.2s | 472243 | ok |
| 2026-10-21T02:28:59.446Z | full-send-tail-push-and-watch | spec_review | codex | gpt-6-luna | 2 | 51.9s | 3256369 | ok |
| 2026-10-21T02:35:35.479Z | full-send-tail-push-and-watch | plan | claude | opus | 0 | 395.9s | 3897866 | ok |
| 2026-10-21T02:41:47.415Z | full-send-tail-push-and-watch | implement | codex | gpt-6-luna | 0 | 371.4s | 4451441 | ok |
| 2026-10-21T02:42:55.258Z | full-send-tail-push-and-watch | code_review | codex | gpt-6-luna | 0 | 67.4s | - | ok |
| 2026-10-21T02:47:25.009Z | full-send-tail-push-and-watch | code_review | claude | opus | 0 | 269.7s | 670088 | ok |
| 2026-10-21T03:02:25.982Z | full-send-tail-push-and-watch | implement | codex | gpt-6-luna | 1 | 900.9s | 15202297 | ok |
| 2026-10-21T03:03:23.945Z | full-send-tail-push-and-watch | code_review | codex | gpt-6-luna | 1 | 57.4s | - | ok |
| 2026-10-21T03:09:03.534Z | full-send-tail-push-and-watch | code_review | claude | opus | 1 | 339.6s | 1296438 | ok |
| 2026-10-21T03:14:26.531Z | full-send-tail-push-and-watch | implement | codex | gpt-6-luna | 2 | 323.0s | 17944173 | ok |
| 2026-10-21T03:15:27.939Z | full-send-tail-push-and-watch | code_review | codex | gpt-6-luna | 2 | 60.6s | - | ok |
| 2026-10-21T03:18:47.670Z | full-send-tail-push-and-watch | code_review | claude | opus | 2 | 199.7s | 689602 | ok |
| 2026-10-21T05:24:44.266Z | full-send-tail-push-and-watch | code_review | codex | gpt-6-luna | 0 | 161.9s | - | ok |
| 2026-10-21T05:29:18.957Z | full-send-tail-push-and-watch | code_review | claude | opus | 0 | 274.6s | 945086 | ok |
| 2026-10-21T05:40:09.989Z | full-send-tail-push-and-watch | implement | codex | gpt-6-luna | 1 | 651.0s | 26816239 | ok |
| 2026-10-21T05:40:25.884Z | full-send-tail-push-and-watch | code_review | codex | gpt-6-luna | 1 | 15.3s | - | ok |
| 2026-10-21T05:45:25.664Z | full-send-tail-push-and-watch | code_review | claude | opus | 1 | 299.8s | 711951 | ok |
| 2026-10-21T05:46:45.227Z | full-send-tail-push-and-watch | qa | claude | claude-haiku-5-5 | 0 | 79.5s | 725793 | ok |
| 2026-10-21T02:18:06.326Z | artifact-lint-agent-fixup | spec_review | codex | gpt-6-luna | 0 | 39.1s | 376466 | ok |
| 2026-10-21T02:18:30.711Z | artifact-lint-agent-fixup | spec | claude | opus | 0 | 24.3s | 384271 | ok |
| 2026-10-21T02:18:57.467Z | artifact-lint-agent-fixup | spec_review | codex | gpt-6-luna | 1 | 26.7s | 752577 | ok |
| 2026-10-21T02:25:38.571Z | artifact-lint-agent-fixup | plan | claude | opus | 0 | 401.0s | 4623847 | ok |
| 2026-10-21T02:39:49.281Z | artifact-lint-agent-fixup | implement | codex | gpt-6-luna | 0 | 850.2s | 17483398 | ok |
| 2026-10-21T02:41:26.020Z | artifact-lint-agent-fixup | code_review | codex | gpt-6-luna | 0 | 96.2s | - | ok |
| 2026-10-21T02:45:55.688Z | artifact-lint-agent-fixup | code_review | claude | opus | 0 | 269.6s | 777136 | ok |
| 2026-10-21T02:54:55.978Z | artifact-lint-agent-fixup | implement | codex | gpt-6-luna | 1 | 540.2s | 22045925 | ok |
| 2026-10-21T02:55:16.814Z | artifact-lint-agent-fixup | code_review | codex | gpt-6-luna | 1 | 20.2s | - | ok |
| 2026-10-21T02:58:01.544Z | artifact-lint-agent-fixup | code_review | claude | opus | 1 | 164.7s | 873558 | ok |
| 2026-10-21T03:08:37.067Z | artifact-lint-agent-fixup | implement | codex | gpt-6-luna | 2 | 635.5s | 29937662 | ok |
| 2026-10-21T03:09:01.804Z | artifact-lint-agent-fixup | code_review | codex | gpt-6-luna | 2 | 24.1s | - | ok |
| 2026-10-21T03:13:46.328Z | artifact-lint-agent-fixup | code_review | claude | opus | 2 | 284.5s | 925730 | ok |
| 2026-10-21T03:18:16.408Z | artifact-lint-agent-fixup | implement | codex | gpt-6-luna | 3 | 270.0s | 32623974 | ok |
| 2026-10-21T03:18:35.549Z | artifact-lint-agent-fixup | code_review | codex | gpt-6-luna | 3 | 18.6s | - | ok |
| 2026-10-21T03:18:58.657Z | artifact-lint-agent-fixup | code_review | claude | opus | 3 | 23.1s | 407482 | failed |
| 2026-10-21T05:23:14.871Z | artifact-lint-agent-fixup | code_review | codex | gpt-6-luna | 0 | 72.3s | - | ok |
| 2026-10-21T05:32:56.365Z | artifact-lint-agent-fixup | code_review | claude | opus | 0 | 581.5s | 1691357 | ok |
| 2026-10-21T05:37:19.280Z | artifact-lint-agent-fixup | implement | codex | gpt-6-luna | 1 | 262.9s | 36946710 | ok |
| 2026-10-21T05:37:48.002Z | artifact-lint-agent-fixup | code_review | codex | gpt-6-luna | 1 | 28.1s | - | ok |
| 2026-10-21T05:42:15.428Z | artifact-lint-agent-fixup | code_review | claude | opus | 1 | 267.4s | 647099 | ok |
| 2026-10-21T05:43:34.828Z | artifact-lint-agent-fixup | qa | claude | claude-haiku-5-5 | 0 | 79.4s | 946425 | ok |
| 2026-10-23T01:47:29.320Z | red-first-evidence-slot | spec_review | codex | gpt-6-luna | 0 | 26.5s | 301073 | ok |
| 2026-10-23T01:48:29.688Z | red-first-evidence-slot | plan | claude | sonnet | 0 | 60.2s | 826254 | ok |
| 2026-10-23T01:55:01.287Z | red-first-evidence-slot | implement | codex | gpt-6-luna | 0 | 390.9s | 4921950 | ok |
| 2026-10-23T01:55:34.254Z | red-first-evidence-slot | code_review | codex | gpt-6-luna | 0 | 31.8s | - | ok |
| 2026-10-23T01:56:59.654Z | red-first-evidence-slot | code_review | claude | sonnet | 0 | 85.4s | 887159 | ok |
| 2026-10-23T01:58:03.677Z | red-first-evidence-slot | qa | claude | claude-haiku-5-5 | 0 | 64.0s | 987569 | ok |
| 2026-10-23T01:47:33.615Z | code-review-lens-timing | spec_review | codex | gpt-6-luna | 0 | 30.3s | 292150 | ok |
| 2026-10-23T01:48:38.452Z | code-review-lens-timing | plan | claude | sonnet | 0 | 64.7s | 931350 | ok |
| 2026-10-23T01:55:26.609Z | code-review-lens-timing | implement | codex | gpt-6-luna | 0 | 407.5s | 6030303 | ok |
| 2026-10-23T01:56:31.452Z | code-review-lens-timing | code_review | codex | gpt-6-luna | 0 | 63.9s | - | ok |
| 2026-10-23T01:57:45.462Z | code-review-lens-timing | code_review | claude | sonnet | 0 | 74.0s | 751992 | ok |
| 2026-10-23T01:58:39.486Z | code-review-lens-timing | qa | claude | claude-haiku-5-5 | 0 | 54.0s | 575191 | ok |
| 2026-10-23T01:59:30.237Z | recovery-command-fixtures | spec_review | codex | gpt-6-luna | 0 | 52.7s | 456949 | ok |
| 2026-10-23T02:08:10.067Z | recovery-command-fixtures | plan | claude | opus | 0 | 519.6s | 6202008 | ok |
| 2026-10-23T02:22:53.325Z | recovery-command-fixtures | implement | codex | gpt-6-luna | 0 | 882.6s | 7040352 | ok |
| 2026-10-23T02:41:45.085Z | recovery-command-fixtures | code_review | codex | gpt-6-luna | 0 | 55.7s | - | ok |
| 2026-10-23T02:46:07.366Z | recovery-command-fixtures | code_review | claude | opus | 0 | 262.2s | 769122 | ok |
| 2026-10-23T02:54:21.335Z | recovery-command-fixtures | implement | codex | gpt-6-luna | 1 | 493.9s | 29732167 | ok |
| 2026-10-23T02:54:49.964Z | recovery-command-fixtures | code_review | codex | gpt-6-luna | 1 | 27.6s | - | ok |
| 2026-10-23T02:58:09.194Z | recovery-command-fixtures | code_review | claude | opus | 1 | 199.2s | 1400561 | ok |
| 2026-10-23T03:04:19.940Z | recovery-command-fixtures | implement | codex | gpt-6-luna | 2 | 370.7s | 32236154 | ok |
| 2026-10-23T03:05:28.435Z | recovery-command-fixtures | code_review | codex | gpt-6-luna | 2 | 64.2s | - | ok |
| 2026-10-23T03:07:14.060Z | recovery-command-fixtures | code_review | claude | opus | 2 | 105.6s | 882014 | ok |
| 2026-10-23T03:08:29.232Z | recovery-command-fixtures | qa | claude | claude-haiku-5-5 | 0 | 75.1s | 917595 | ok |
| 2026-10-24T13:09:15.089Z | pr-pushes-scaffold-base | spec_review | codex | gpt-6.1-sol | 0 | 210.9s | 812341 | ok |
| 2026-10-24T13:10:46.396Z | pr-pushes-scaffold-base | spec | claude | opus | 0 | 91.2s | 682021 | ok |
| 2026-10-24T13:13:06.199Z | pr-pushes-scaffold-base | spec_review | codex | gpt-6.1-sol | 1 | 139.7s | 1633827 | ok |
| 2026-10-24T14:17:15.129Z | pr-pushes-scaffold-base | plan | claude | opus | 0 | 389.9s | 3072362 | ok |
| 2026-10-24T14:46:15.605Z | pr-pushes-scaffold-base | implement | codex | gpt-6.1-sol | 0 | 694.2s | 5142946 | ok |
| 2026-10-24T14:47:15.439Z | pr-pushes-scaffold-base | code_review | codex | gpt-6-luna | 0 | 58.9s | - | ok |
| 2026-10-24T14:55:22.002Z | pr-pushes-scaffold-base | code_review | claude | opus | 0 | 486.5s | 981735 | ok |
| 2026-10-24T14:55:22.009Z | pr-pushes-scaffold-base | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 208.0s | 1417358 | ok |
| 2026-10-24T14:55:22.015Z | pr-pushes-scaffold-base | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 353.9s | 3112554 | ok |
| 2026-10-24T14:56:26.667Z | pr-pushes-scaffold-base | qa | claude | claude-haiku-5-5 | 0 | 64.6s | 984240 | ok |
| 2026-10-24T14:52:21.527Z | per-command-help | spec_review | codex | gpt-6-luna | 0 | 54.3s | 490069 | ok |
| 2026-10-24T16:50:13.920Z | per-command-help | plan | claude | opus | 0 | 379.9s | 3862086 | ok |
| 2026-10-24T17:10:03.305Z | per-command-help | implement | codex | gpt-6-luna | 0 | 1188.8s | 22274930 | ok |
| 2026-10-24T17:11:07.387Z | per-command-help | code_review | codex | gpt-6-luna | 0 | 63.2s | - | ok |
| 2026-10-24T17:15:53.083Z | per-command-help | code_review | claude | opus | 0 | 285.7s | 896241 | ok |
| 2026-10-24T17:15:53.086Z | per-command-help | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 110.3s | 735656 | ok |
| 2026-10-24T17:15:53.089Z | per-command-help | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 203.1s | 2145955 | ok |
| 2026-10-24T17:21:22.447Z | per-command-help | implement | codex | gpt-6-luna | 1 | 329.3s | 26129608 | ok |
| 2026-10-24T17:22:07.379Z | per-command-help | code_review | codex | gpt-6-luna | 1 | 43.9s | - | ok |
| 2026-10-24T17:25:12.090Z | per-command-help | code_review | claude | opus | 1 | 184.7s | 785811 | ok |
| 2026-10-24T17:25:12.092Z | per-command-help | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 79.4s | 636536 | ok |
| 2026-10-24T17:25:12.093Z | per-command-help | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 123.4s | 1176339 | ok |
| 2026-10-24T17:26:45.186Z | per-command-help | implement | codex | gpt-6-luna | 2 | 93.1s | 28009858 | ok |
| 2026-10-24T17:27:07.298Z | per-command-help | code_review | codex | gpt-6-luna | 2 | 21.2s | - | ok |
| 2026-10-24T17:31:26.993Z | per-command-help | code_review | claude | opus | 2 | 259.7s | 586274 | ok |
| 2026-10-24T17:31:26.997Z | per-command-help | code_review | claude:code-review-cold | claude-opus-5-5 | 2 | 38.5s | 384915 | ok |
| 2026-10-24T17:31:27.000Z | per-command-help | code_review | claude:code-review-anchored | claude-opus-5-5 | 2 | 222.0s | 454253 | ok |
| 2026-10-24T17:32:36.567Z | per-command-help | qa | claude | claude-haiku-5-5 | 0 | 69.5s | 632734 | ok |
| 2026-10-25T12:37:08.815Z | shell-completion | spec_review | codex | gpt-6-luna | 0 | 39.6s | 380361 | ok |
| 2026-10-25T12:46:06.439Z | shell-completion | plan | claude | opus | 0 | 435.5s | 2064317 | ok |
| 2026-10-25T13:16:26.919Z | shell-completion | implement | codex | gpt-6-luna | 0 | 1819.4s | 38852867 | ok |
| 2026-10-25T13:18:05.501Z | shell-completion | code_review | codex | gpt-6-luna | 0 | 97.4s | - | ok |
| 2026-10-25T13:22:15.487Z | shell-completion | code_review | claude | opus | 0 | 250.0s | 723355 | ok |
| 2026-10-25T13:22:15.491Z | shell-completion | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 166.9s | 1524192 | ok |
| 2026-10-25T13:22:15.494Z | shell-completion | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 172.5s | 1328895 | ok |
| 2026-10-25T13:33:35.412Z | shell-completion | implement | codex | gpt-6-luna | 1 | 679.9s | 47794969 | ok |
| 2026-10-25T13:35:14.245Z | shell-completion | code_review | codex | gpt-6-luna | 1 | 97.8s | - | ok |
| 2026-10-25T13:40:06.077Z | shell-completion | code_review | claude | opus | 1 | 291.8s | 761513 | ok |
| 2026-10-25T13:40:06.081Z | shell-completion | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 189.6s | 1609366 | ok |
| 2026-10-25T13:40:06.084Z | shell-completion | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 229.7s | 2420485 | ok |
| 2026-10-25T13:48:06.450Z | shell-completion | implement | codex | gpt-6-luna | 2 | 480.3s | 52334806 | ok |
| 2026-10-25T13:48:43.472Z | shell-completion | code_review | codex | gpt-6-luna | 2 | 35.6s | - | ok |
| 2026-10-25T13:52:44.232Z | shell-completion | code_review | claude | opus | 2 | 240.8s | 1381734 | ok |
| 2026-10-25T13:52:44.238Z | shell-completion | code_review | claude:code-review-anchored | claude-opus-5-5 | 2 | 138.4s | 1436668 | ok |
| 2026-10-25T13:52:44.242Z | shell-completion | code_review | claude:code-review-cold | claude-opus-5-5 | 2 | 168.0s | 1095466 | ok |
| 2026-10-25T13:58:04.066Z | shell-completion | implement | codex | gpt-6-luna | 3 | 247.1s | 54582000 | ok |
| 2026-10-25T13:58:48.662Z | shell-completion | code_review | codex | gpt-6-luna | 3 | 43.5s | - | ok |
| 2026-10-25T14:02:09.160Z | shell-completion | code_review | claude | opus | 3 | 200.5s | 2276158 | ok |
| 2026-10-25T14:02:09.164Z | shell-completion | code_review | claude:code-review-cold | claude-opus-5-5 | 3 | 64.4s | 308850 | ok |
| 2026-10-25T14:02:09.168Z | shell-completion | code_review | claude:code-review-anchored | claude-opus-5-5 | 3 | 128.3s | 623785 | ok |
| 2026-10-25T14:03:13.660Z | shell-completion | qa | claude | claude-haiku-5-5 | 0 | 64.5s | 1038704 | ok |
| 2026-10-25T13:17:54.620Z | reroute-from-implement | spec_review | codex | gpt-6.1-sol | 0 | 182.8s | 1424501 | ok |
| 2026-10-25T13:26:41.473Z | reroute-from-implement | plan | claude | opus | 0 | 430.0s | 6865188 | ok |
| 2026-10-25T13:36:35.059Z | reroute-from-implement | implement | codex | gpt-6.1-sol | 0 | 592.6s | 6688080 | ok |
| 2026-10-25T13:37:33.210Z | reroute-from-implement | code_review | codex | gpt-6-luna | 0 | 57.2s | - | ok |
| 2026-10-25T13:49:14.230Z | reroute-from-implement | code_review | claude | opus | 0 | 701.0s | 1828884 | ok |
| 2026-10-25T13:49:14.236Z | reroute-from-implement | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 289.7s | 4965870 | ok |
| 2026-10-25T13:49:14.242Z | reroute-from-implement | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 544.1s | 6657333 | ok |
| 2026-10-25T13:50:18.727Z | reroute-from-implement | qa | claude | claude-haiku-5-5 | 0 | 64.5s | 601650 | ok |
| 2026-10-25T13:57:22.516Z | reroute-from-implement | spec_review | codex | gpt-6.1-sol | 0 | 199.7s | 821684 | ok |
| 2026-10-25T13:59:46.579Z | reroute-from-implement | spec_review | codex | gpt-6.1-sol | 1 | 108.5s | 1757954 | ok |
| 2026-10-25T14:03:08.044Z | reroute-from-implement | plan | claude | opus | 0 | 201.5s | 2972186 | ok |
| 2026-10-25T14:12:14.255Z | reroute-from-implement | implement | codex | gpt-6.1-sol | 0 | 546.2s | 13662169 | ok |
| 2026-10-25T14:13:08.555Z | reroute-from-implement | code_review | codex | gpt-6-luna | 0 | 53.0s | - | ok |
| 2026-10-25T14:23:13.786Z | reroute-from-implement | code_review | claude | opus | 0 | 605.2s | 1684436 | ok |
| 2026-10-25T14:23:13.794Z | reroute-from-implement | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 314.7s | 5138317 | ok |
| 2026-10-25T14:23:13.799Z | reroute-from-implement | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 412.9s | 7603010 | ok |
| 2026-10-25T15:07:01.600Z | reroute-from-implement | spec_review | codex | gpt-6.1-sol | 0 | 388.5s | 1974845 | ok |
| 2026-10-25T15:20:26.418Z | reroute-from-implement | spec_review | codex | gpt-6.1-sol | 1 | 294.4s | 3438981 | ok |
| 2026-10-25T17:54:53.754Z | reroute-from-implement | implement | codex | gpt-6.1-sol | 0 | 929.6s | 25299052 | ok |
| 2026-10-25T17:56:10.505Z | reroute-from-implement | code_review | codex | gpt-6-luna | 0 | 75.7s | - | ok |
| 2026-10-25T18:05:21.388Z | reroute-from-implement | code_review | claude | opus | 0 | 550.8s | 1689515 | ok |
| 2026-10-25T18:05:21.398Z | reroute-from-implement | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 315.0s | 4659864 | ok |
| 2026-10-25T18:05:21.403Z | reroute-from-implement | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 327.6s | 3804702 | ok |
| 2026-10-25T18:08:45.163Z | reroute-from-implement | implement | codex | gpt-6.1-sol | 1 | 203.7s | 26826246 | ok |
| 2026-10-25T18:10:22.949Z | reroute-from-implement | code_review | codex | gpt-6-luna | 1 | 96.7s | - | ok |
| 2026-10-25T18:19:04.619Z | reroute-from-implement | code_review | claude | opus | 1 | 521.6s | 1237635 | ok |
| 2026-10-25T18:19:04.623Z | reroute-from-implement | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 321.0s | 1652229 | ok |
| 2026-10-25T18:19:04.628Z | reroute-from-implement | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 417.2s | 5782407 | ok |
| 2026-10-25T18:20:39.209Z | reroute-from-implement | qa | claude | claude-haiku-5-5 | 0 | 94.6s | 1152566 | ok |
| 2026-10-25T18:30:41.487Z | shared-tasks-root | spec_review | codex | gpt-6-luna | 0 | 70.8s | 808231 | ok |
| 2026-10-25T18:31:51.693Z | shared-tasks-root | spec | claude | opus | 0 | 70.1s | 634102 | ok |
| 2026-10-25T18:32:31.777Z | shared-tasks-root | spec_review | codex | gpt-6-luna | 1 | 40.0s | 1389839 | ok |
| 2026-10-25T20:38:44.546Z | shared-tasks-root | plan | claude | opus | 0 | 345.0s | 3688821 | ok |
| 2026-10-25T20:53:06.838Z | shared-tasks-root | implement | codex | gpt-6-luna | 0 | 861.6s | 10265165 | ok |
| 2026-10-25T21:14:51.216Z | shared-tasks-root | spec_review | codex | gpt-6-luna | 0 | 44.4s | 398749 | ok |
| 2026-10-25T21:16:18.370Z | shared-tasks-root | spec_review | codex | gpt-6-luna | 1 | 58.3s | 964902 | ok |
| 2026-10-25T21:17:22.275Z | shared-tasks-root | spec_review | codex | gpt-6-luna | 2 | 37.9s | 1338961 | ok |
| 2026-10-25T21:22:45.806Z | shared-tasks-root | spec_review | codex | gpt-6-luna | 3 | 68.1s | 2277011 | ok |
| 2026-10-25T21:25:45.603Z | shared-tasks-root | plan | claude | opus | 0 | 179.8s | 2516386 | ok |
| 2026-10-25T21:36:05.941Z | shared-tasks-root | implement | codex | gpt-6-luna | 0 | 620.3s | 19625661 | ok |
| 2026-10-25T21:37:18.366Z | shared-tasks-root | code_review | codex | gpt-6-luna | 0 | 71.6s | - | ok |
| 2026-10-25T21:44:34.193Z | shared-tasks-root | code_review | claude | opus | 0 | 435.8s | 970832 | ok |
| 2026-10-25T21:44:34.199Z | shared-tasks-root | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 173.1s | 1806665 | ok |
| 2026-10-25T21:44:34.204Z | shared-tasks-root | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 345.1s | 1608138 | ok |
| 2026-10-25T21:49:52.689Z | shared-tasks-root | implement | codex | gpt-6-luna | 1 | 318.4s | 23533342 | ok |
| 2026-10-25T21:50:14.074Z | shared-tasks-root | code_review | codex | gpt-6-luna | 1 | 20.4s | - | ok |
| 2026-10-25T21:56:06.006Z | shared-tasks-root | code_review | claude | opus | 1 | 351.9s | 845308 | ok |
| 2026-10-25T21:56:06.011Z | shared-tasks-root | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 265.4s | 851403 | ok |
| 2026-10-25T21:56:06.015Z | shared-tasks-root | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 298.0s | 1381591 | ok |
| 2026-10-25T21:57:25.846Z | shared-tasks-root | qa | claude | claude-haiku-5-5 | 0 | 79.8s | 1046374 | ok |
| 2026-10-27T19:21:39.384Z | codex-implement-effort-xhigh | spec_review | codex | gpt-6-luna | 0 | 26.7s | 323624 | ok |
| 2026-10-27T19:23:03.650Z | codex-implement-effort-xhigh | plan | claude | sonnet | 0 | 70.0s | 1070164 | ok |
| 2026-10-27T19:30:44.622Z | codex-implement-effort-xhigh | implement | codex | gpt-6-luna | 0 | 460.2s | 7371591 | ok |
| 2026-10-27T19:31:39.343Z | codex-implement-effort-xhigh | code_review | codex | gpt-6-luna | 0 | 53.7s | - | ok |
| 2026-10-27T19:32:38.822Z | codex-implement-effort-xhigh | code_review | claude | sonnet | 0 | 59.4s | 610172 | ok |
| 2026-10-27T19:32:38.826Z | codex-implement-effort-xhigh | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 21.0s | 432854 | ok |
| 2026-10-27T19:32:38.829Z | codex-implement-effort-xhigh | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 26.5s | 476935 | ok |
| 2026-10-27T19:33:43.866Z | codex-implement-effort-xhigh | qa | claude | claude-haiku-5-5 | 0 | 65.0s | 817964 | ok |
| 2026-10-27T23:25:59.880Z | default-qa-model-to-haiku | spec_review | codex | gpt-6-luna | 0 | 20.6s | 266337 | ok |
| 2026-10-27T23:28:56.502Z | default-qa-model-to-haiku | plan | claude | sonnet | 0 | 69.7s | 1141821 | ok |
| 2026-10-27T23:40:35.205Z | default-qa-model-to-haiku | implement | codex | gpt-6-luna | 0 | 697.9s | 4978054 | ok |
| 2026-10-27T23:42:18.322Z | default-qa-model-to-haiku | code_review | codex | gpt-6-luna | 0 | 46.6s | - | ok |
| 2026-10-27T23:43:12.811Z | default-qa-model-to-haiku | code_review | claude | sonnet | 0 | 54.5s | 731892 | ok |
| 2026-10-27T23:43:12.815Z | default-qa-model-to-haiku | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 15.7s | 343307 | ok |
| 2026-10-27T23:43:12.820Z | default-qa-model-to-haiku | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 25.7s | 492245 | ok |
| 2026-10-27T23:44:11.960Z | default-qa-model-to-haiku | qa | claude | claude-haiku-5-5 | 0 | 59.1s | 726693 | ok |
| 2026-10-27T23:44:26.609Z | default-qa-model-to-haiku | qa_fixup | claude | claude-haiku-5-5 | - | 14.3s | 350326 | ok |
| 2026-10-28T23:42:01.424Z | agent-backend-role-routing | spec_review | codex | gpt-6.1-sol | 0 | 156.8s | 1524293 | ok |
| 2026-10-28T23:59:24.095Z | agent-backend-role-routing | plan | claude | opus | 0 | 484.6s | 5981694 | ok |
| 2026-10-29T00:16:16.946Z | agent-backend-role-routing | implement | codex | gpt-6.1-sol | 0 | 1011.7s | 9702755 | ok |
| 2026-10-29T00:17:51.809Z | agent-backend-role-routing | code_review | codex | gpt-6-luna | 0 | 62.2s | - | ok |
| 2026-10-29T00:25:21.635Z | agent-backend-role-routing | code_review | claude | opus | 0 | 449.8s | 963903 | ok |
| 2026-10-29T00:25:21.644Z | agent-backend-role-routing | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 304.5s | 5678766 | ok |
| 2026-10-29T00:25:21.649Z | agent-backend-role-routing | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 323.8s | 4134783 | ok |
| 2026-10-29T00:31:47.629Z | agent-backend-role-routing | implement | codex | gpt-6.1-sol | 1 | 385.9s | 13904266 | ok |
| 2026-10-29T00:33:10.800Z | agent-backend-role-routing | code_review | codex | gpt-6-luna | 1 | 81.7s | - | ok |
| 2026-10-29T00:39:26.621Z | agent-backend-role-routing | code_review | claude | opus | 1 | 375.8s | 1234464 | ok |
| 2026-10-29T00:39:26.627Z | agent-backend-role-routing | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 103.0s | 1461549 | ok |
| 2026-10-29T00:39:26.633Z | agent-backend-role-routing | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 285.4s | 6140351 | ok |
| 2026-10-29T00:40:31.219Z | agent-backend-role-routing | qa | claude | claude-haiku-5-5 | 0 | 64.6s | 1320812 | ok |
| 2026-10-30T14:56:24.015Z | claude-provider-mode | spec_review | codex | gpt-6.1-sol | 0 | 225.1s | 1739674 | ok |
| 2026-10-30T14:57:19.386Z | claude-provider-mode | spec | claude | opus | 0 | 55.2s | 1046359 | ok |
| 2026-10-30T14:58:54.351Z | claude-provider-mode | spec_review | codex | gpt-6.1-sol | 1 | 94.7s | 3216459 | ok |
| 2026-10-30T17:33:33.842Z | claude-provider-mode | plan | claude | opus | 0 | 639.7s | 9921652 | ok |
| 2026-10-30T17:54:57.273Z | claude-provider-mode | implement | codex | gpt-6.1-sol | 0 | 1282.6s | 13268844 | ok |
| 2026-10-30T17:56:13.961Z | claude-provider-mode | code_review | codex | gpt-6-luna | 0 | 75.0s | - | ok |
| 2026-10-30T18:17:14.481Z | claude-provider-mode | code_review | claude | opus | 0 | 1260.5s | 2374921 | ok |
| 2026-10-30T18:17:14.490Z | claude-provider-mode | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 423.7s | 9435472 | ok |
| 2026-10-30T18:17:14.500Z | claude-provider-mode | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 1043.3s | 12709074 | ok |
| 2026-10-30T18:27:02.655Z | claude-provider-mode | implement | codex | gpt-6.1-sol | 1 | 588.1s | 20644545 | ok |
| 2026-10-30T18:28:51.014Z | claude-provider-mode | code_review | codex | gpt-6-luna | 1 | 106.8s | - | ok |
| 2026-10-30T18:39:06.028Z | claude-provider-mode | code_review | claude | opus | 1 | 615.0s | 1364112 | ok |
| 2026-10-30T18:39:06.035Z | claude-provider-mode | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 317.3s | 4876441 | ok |
| 2026-10-30T18:39:06.039Z | claude-provider-mode | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 519.8s | 4276267 | ok |
| 2026-10-30T18:40:50.454Z | claude-provider-mode | qa | claude | claude-haiku-5-5 | 0 | 104.4s | 1195526 | ok |
| 2026-10-30T19:01:25.467Z | claude-provider-mode | spec_review | codex | gpt-6.1-sol | 0 | 98.3s | 985108 | ok |
| 2026-10-30T19:05:15.057Z | claude-provider-mode | plan | claude | opus | 0 | 229.6s | 2897762 | ok |
| 2026-10-30T19:19:09.788Z | claude-provider-mode | implement | codex | gpt-6.1-sol | 0 | 834.6s | 28770702 | ok |
| 2026-10-30T19:20:31.322Z | claude-provider-mode | code_review | codex | gpt-6-luna | 0 | 79.6s | - | ok |
| 2026-10-30T19:30:41.466Z | claude-provider-mode | code_review | claude | opus | 0 | 610.1s | 1958632 | ok |
| 2026-10-30T19:30:41.473Z | claude-provider-mode | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 294.5s | 2774059 | ok |
| 2026-10-30T19:30:41.480Z | claude-provider-mode | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 434.3s | 9253651 | ok |
| 2026-10-30T19:44:19.174Z | claude-provider-mode | implement | codex | gpt-6.1-sol | 1 | 817.7s | 34169505 | ok |
| 2026-10-30T19:45:54.023Z | claude-provider-mode | code_review | codex | gpt-6-luna | 1 | 93.0s | - | ok |
| 2026-10-30T20:00:29.404Z | claude-provider-mode | code_review | claude | opus | 1 | 875.3s | 1802357 | ok |
| 2026-10-30T20:00:29.412Z | claude-provider-mode | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 472.8s | 9996461 | ok |
| 2026-10-30T20:00:29.417Z | claude-provider-mode | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 747.1s | 2870497 | ok |
| 2026-10-30T20:07:08.784Z | claude-provider-mode | implement | codex | gpt-6.1-sol | 2 | 399.3s | 37449175 | ok |
| 2026-10-30T20:08:23.618Z | claude-provider-mode | code_review | codex | gpt-6-luna | 2 | 73.2s | - | ok |
| 2026-10-30T20:22:35.679Z | claude-provider-mode | code_review | claude | opus | 2 | 852.0s | 1000091 | ok |
| 2026-10-30T20:22:35.686Z | claude-provider-mode | code_review | claude:code-review-cold | claude-opus-5-5 | 2 | 504.3s | 10274803 | ok |
| 2026-10-30T20:22:35.692Z | claude-provider-mode | code_review | claude:code-review-anchored | claude-opus-5-5 | 2 | 779.5s | 3628210 | ok |
| 2026-10-30T20:24:19.856Z | claude-provider-mode | qa | claude | claude-haiku-5-5 | 0 | 104.1s | 1990102 | ok |
| 2026-10-31T15:04:54.501Z | provider-neutral-vendor-wording | spec_review | codex | gpt-6-luna | 0 | 56.5s | 764194 | ok |
| 2026-10-31T15:09:12.041Z | provider-neutral-vendor-wording | plan | claude | opus | 0 | 241.2s | 4190625 | ok |
| 2026-10-31T15:31:51.765Z | provider-neutral-vendor-wording | implement | codex | gpt-6-luna | 0 | 1358.9s | 12611284 | ok |
| 2026-10-31T15:32:18.802Z | provider-neutral-vendor-wording | code_review | codex | gpt-6-luna | 0 | 22.8s | - | ok |
| 2026-10-31T15:36:18.289Z | provider-neutral-vendor-wording | code_review | claude | opus | 0 | 239.4s | 1206513 | ok |
| 2026-10-31T15:36:18.295Z | provider-neutral-vendor-wording | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 102.0s | 2473883 | ok |
| 2026-10-31T15:36:18.300Z | provider-neutral-vendor-wording | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 143.6s | 2465621 | ok |
| 2026-10-31T15:37:22.374Z | provider-neutral-vendor-wording | qa | claude | claude-haiku-5-5 | 0 | 64.1s | 912629 | ok |
| 2026-10-31T19:11:28.423Z | provider-pin-agent-free-paths | spec_review | claude | sonnet | 0 | 30.7s | 567061 | ok |
| 2026-11-01T01:54:12.266Z | provider-pin-agent-free-paths | plan | claude | sonnet | 0 | 65.9s | 963873 | ok |
| 2026-11-01T02:01:47.437Z | provider-pin-agent-free-paths | implement | claude | sonnet | 0 | 454.4s | 2716467 | ok |
| 2026-11-01T02:02:47.590Z | provider-pin-agent-free-paths | code_review | claude | sonnet | 0 | 59.1s | 383446 | ok |
| 2026-11-01T02:02:47.593Z | provider-pin-agent-free-paths | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 20.6s | 295674 | ok |
| 2026-11-01T02:02:47.595Z | provider-pin-agent-free-paths | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 22.4s | 584533 | ok |
| 2026-11-01T02:03:31.783Z | provider-pin-agent-free-paths | qa | claude | claude-haiku-5-5 | 0 | 44.2s | 770989 | ok |
| 2026-11-01T03:45:39.588Z | spec-manifest-lint | spec_review | codex | gpt-6.1-sol | 0 | 163.3s | 1280176 | ok |
| 2026-11-01T03:47:16.569Z | spec-manifest-lint | spec | claude | opus | 0 | 96.6s | 1168317 | ok |
| 2026-11-01T03:48:25.213Z | spec-manifest-lint | spec_review | codex | gpt-6.1-sol | 1 | 68.1s | 2081155 | ok |
| 2026-11-01T03:57:55.177Z | spec-manifest-lint | plan | claude | opus | 0 | 481.2s | 7293340 | ok |
| 2026-11-01T04:20:35.236Z | spec-manifest-lint | implement | codex | gpt-6.1-sol | 0 | 1359.1s | 5684974 | ok |
| 2026-11-01T04:21:40.560Z | spec-manifest-lint | code_review | codex | gpt-6-luna | 0 | 63.9s | - | ok |
| 2026-11-01T04:35:36.232Z | spec-manifest-lint | code_review | claude | opus | 0 | 835.6s | 1855586 | ok |
| 2026-11-01T04:35:36.241Z | spec-manifest-lint | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 445.6s | 6793008 | ok |
| 2026-11-01T04:35:36.248Z | spec-manifest-lint | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 635.8s | 6512179 | ok |
| 2026-11-01T04:44:32.925Z | spec-manifest-lint | implement | codex | gpt-6.1-sol | 1 | 536.6s | 10121561 | ok |
| 2026-11-01T04:45:46.634Z | spec-manifest-lint | code_review | codex | gpt-6-luna | 1 | 72.0s | - | ok |
| 2026-11-01T04:55:27.510Z | spec-manifest-lint | code_review | claude | opus | 1 | 580.8s | 1341358 | ok |
| 2026-11-01T04:55:27.515Z | spec-manifest-lint | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 345.3s | 4757863 | ok |
| 2026-11-01T04:55:27.520Z | spec-manifest-lint | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 457.4s | 2585140 | ok |
| 2026-11-01T05:02:53.683Z | spec-manifest-lint | implement | codex | gpt-6.1-sol | 2 | 446.1s | 14651941 | ok |
| 2026-11-01T05:03:59.140Z | spec-manifest-lint | code_review | codex | gpt-6-luna | 2 | 63.9s | - | ok |
| 2026-11-01T05:12:50.473Z | spec-manifest-lint | code_review | claude | opus | 2 | 531.3s | 1438050 | ok |
| 2026-11-01T05:12:50.477Z | spec-manifest-lint | code_review | claude:code-review-anchored | claude-opus-5-5 | 2 | 396.8s | 1361256 | ok |
| 2026-11-01T05:12:50.481Z | spec-manifest-lint | code_review | claude:code-review-cold | claude-opus-5-5 | 2 | 430.4s | 4745256 | ok |
| 2026-11-01T05:14:04.495Z | spec-manifest-lint | qa | claude | claude-haiku-5-5 | 0 | 74.0s | 902008 | ok |
| 2026-11-01T05:39:59.204Z | spec-manifest-lint | spec_review | codex | gpt-6.1-sol | 0 | 137.3s | 683180 | ok |
| 2026-11-01T05:41:12.497Z | spec-manifest-lint | spec_review | codex | gpt-6.1-sol | 1 | 49.1s | 1179237 | ok |
| 2026-11-01T05:51:23.155Z | spec-manifest-lint | plan | claude | opus | 0 | 610.7s | 1030625 | ok |
| 2026-11-01T06:07:16.157Z | spec-manifest-lint | implement | codex | gpt-6.1-sol | 0 | 952.9s | 22681347 | ok |
| 2026-11-01T06:16:10.086Z | spec-manifest-lint | implement | codex | gpt-6.1-sol | 0 | 370.9s | 28436760 | ok |
| 2026-11-01T06:17:38.427Z | spec-manifest-lint | code_review | codex | gpt-6-luna | 0 | 86.5s | - | ok |
| 2026-11-01T06:36:23.618Z | spec-manifest-lint | code_review | claude | opus | 0 | 1125.1s | 1781685 | ok |
| 2026-11-01T06:36:23.625Z | spec-manifest-lint | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 677.7s | 5618928 | ok |
| 2026-11-01T06:36:23.629Z | spec-manifest-lint | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 918.6s | 4299180 | ok |
| 2026-11-01T06:37:07.857Z | spec-manifest-lint | qa | claude | claude-haiku-5-5 | 0 | 44.2s | 758424 | ok |
| 2026-11-01T04:33:36.228Z | adopter-bypass-guards | spec_review | codex | gpt-6-luna | 0 | 62.3s | 840783 | ok |
| 2026-11-01T04:34:30.460Z | adopter-bypass-guards | spec | claude | opus | 0 | 54.1s | 721620 | ok |
| 2026-11-01T04:35:04.654Z | adopter-bypass-guards | spec_review | codex | gpt-6-luna | 1 | 34.1s | 1530684 | ok |
| 2026-11-01T04:36:13.929Z | adopter-bypass-guards | spec | claude | opus | 0 | 69.2s | 717447 | ok |
| 2026-11-01T04:37:22.859Z | adopter-bypass-guards | spec_review | codex | gpt-6-luna | 2 | 68.8s | 3544562 | ok |
| 2026-11-01T04:43:53.662Z | adopter-bypass-guards | spec | claude | opus | 0 | 34.3s | 682329 | ok |
| 2026-11-01T04:44:19.050Z | adopter-bypass-guards | spec_review | codex | gpt-6-luna | 3 | 25.3s | 4698344 | ok |
| 2026-11-01T05:01:18.177Z | adopter-bypass-guards | spec | claude | opus | 0 | 25.5s | 507799 | ok |
| 2026-11-01T05:01:35.898Z | adopter-bypass-guards | spec_review | codex | gpt-6-luna | 4 | 17.6s | 5578116 | ok |
| 2026-11-01T17:17:56.844Z | adopter-bypass-guards | plan | claude | opus | 0 | 340.4s | 4608420 | ok |
| 2026-11-01T17:52:29.629Z | adopter-bypass-guards | implement | codex | gpt-6-luna | 0 | 2071.7s | 22111946 | ok |
| 2026-11-01T17:53:45.856Z | adopter-bypass-guards | code_review | codex | gpt-6-luna | 0 | 73.7s | - | ok |
| 2026-11-01T18:00:46.323Z | adopter-bypass-guards | code_review | claude | opus | 0 | 420.4s | 1005391 | ok |
| 2026-11-01T18:00:46.329Z | adopter-bypass-guards | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 152.3s | 1305011 | ok |
| 2026-11-01T18:00:46.334Z | adopter-bypass-guards | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 309.9s | 4314574 | ok |
| 2026-11-01T18:08:22.772Z | adopter-bypass-guards | implement | codex | gpt-6-luna | 1 | 456.4s | 26216661 | ok |
| 2026-11-01T18:09:18.653Z | adopter-bypass-guards | code_review | codex | gpt-6-luna | 1 | 54.5s | - | ok |
| 2026-11-01T18:11:59.194Z | adopter-bypass-guards | code_review | claude | opus | 1 | 160.5s | 985628 | ok |
| 2026-11-01T18:11:59.198Z | adopter-bypass-guards | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 63.5s | 347191 | ok |
| 2026-11-01T18:11:59.202Z | adopter-bypass-guards | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 96.6s | 918370 | ok |
| 2026-11-01T18:29:50.492Z | adopter-bypass-guards | implement | codex | gpt-6-luna | 2 | 1071.3s | 39243943 | ok |
| 2026-11-01T18:31:11.766Z | adopter-bypass-guards | code_review | codex | gpt-6-luna | 2 | 79.8s | - | ok |
| 2026-11-01T18:34:22.092Z | adopter-bypass-guards | code_review | claude | opus | 2 | 190.3s | 821493 | ok |
| 2026-11-01T18:34:22.095Z | adopter-bypass-guards | code_review | claude:code-review-cold | claude-opus-5-5 | 2 | 118.0s | 460665 | ok |
| 2026-11-01T18:34:22.098Z | adopter-bypass-guards | code_review | claude:code-review-anchored | claude-opus-5-5 | 2 | 134.5s | 1119310 | ok |
| 2026-11-01T18:47:14.869Z | adopter-bypass-guards | implement | codex | gpt-6-luna | 3 | 522.4s | 43053825 | ok |
| 2026-11-01T18:47:51.399Z | adopter-bypass-guards | code_review | codex | gpt-6-luna | 3 | 35.1s | - | ok |
| 2026-11-01T18:49:27.894Z | adopter-bypass-guards | code_review | claude | opus | 3 | 96.5s | 904056 | ok |
| 2026-11-01T18:49:27.898Z | adopter-bypass-guards | code_review | claude:code-review-anchored | claude-opus-5-5 | 3 | 53.8s | 500342 | ok |
| 2026-11-01T18:49:27.901Z | adopter-bypass-guards | code_review | claude:code-review-cold | claude-opus-5-5 | 3 | 52.9s | 343276 | ok |
| 2026-11-01T18:50:42.895Z | adopter-bypass-guards | qa | claude | claude-haiku-5-5 | 0 | 75.0s | 1073909 | ok |
| 2026-11-01T05:51:42.012Z | ship-merge-method | spec_review | codex | gpt-6-luna | 0 | 42.1s | 550943 | ok |
| 2026-11-01T05:52:47.099Z | ship-merge-method | spec | claude | sonnet | 0 | 45.6s | 554180 | ok |
| 2026-11-01T05:53:09.944Z | ship-merge-method | spec_review | codex | gpt-6-luna | 1 | 22.7s | 1057360 | ok |
| 2026-11-01T20:00:05.088Z | ship-merge-method | plan | claude | sonnet | 0 | 145.6s | 1324144 | ok |
| 2026-11-01T21:13:39.834Z | ship-merge-method | implement | codex | gpt-6-luna | 0 | 1601.7s | 17354395 | ok |
| 2026-11-01T22:46:45.802Z | ship-merge-method | code_review | codex | gpt-6-luna | 0 | 56.0s | - | ok |
| 2026-11-01T22:48:16.212Z | ship-merge-method | code_review | claude | sonnet | 0 | 90.4s | 614604 | ok |
| 2026-11-01T22:48:16.215Z | ship-merge-method | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 30.1s | 365616 | ok |
| 2026-11-01T22:48:16.218Z | ship-merge-method | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 52.1s | 575437 | ok |
| 2026-11-01T22:49:26.991Z | ship-merge-method | qa | claude | claude-haiku-5-5 | 0 | 70.8s | 986790 | ok |
| 2026-11-01T22:49:38.436Z | ship-merge-method | qa_fixup | claude | claude-haiku-5-5 | - | 11.0s | 343285 | ok |
| 2026-11-02T04:32:02.756Z | spec-judgment-calls | spec_review | codex | gpt-6-luna | 0 | 54.5s | 921241 | ok |
| 2026-11-02T04:36:15.820Z | spec-judgment-calls | plan | claude | opus | 0 | 189.6s | 2347998 | ok |
| 2026-11-02T04:45:54.175Z | spec-judgment-calls | implement | codex | gpt-6-luna | 0 | 577.6s | 11177604 | ok |
| 2026-11-02T04:46:20.503Z | spec-judgment-calls | code_review | codex | gpt-6-luna | 0 | 25.2s | - | ok |
| 2026-11-02T04:48:51.304Z | spec-judgment-calls | code_review | claude | opus | 0 | 150.8s | 879130 | ok |
| 2026-11-02T04:48:51.308Z | spec-judgment-calls | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 69.2s | 986033 | ok |
| 2026-11-02T04:48:51.310Z | spec-judgment-calls | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 71.0s | 1028106 | ok |
| 2026-11-02T04:53:50.234Z | spec-judgment-calls | implement | codex | gpt-6-luna | 1 | 298.9s | 14283145 | ok |
| 2026-11-02T04:54:20.151Z | spec-judgment-calls | code_review | codex | gpt-6-luna | 1 | 28.6s | - | ok |
| 2026-11-02T04:55:39.834Z | spec-judgment-calls | code_review | claude | opus | 1 | 79.7s | 538439 | ok |
| 2026-11-02T04:55:39.838Z | spec-judgment-calls | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 34.4s | 353727 | ok |
| 2026-11-02T04:55:39.840Z | spec-judgment-calls | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 34.6s | 446875 | ok |
| 2026-11-02T04:56:35.594Z | spec-judgment-calls | qa | claude | claude-haiku-5-5 | 0 | 55.7s | 621055 | ok |
| 2026-11-04T04:01:34.119Z | cold-lens-full-model-l-xl | spec_review | codex | gpt-6.1-sol | 0 | 112.6s | 1541257 | ok |
| 2026-11-04T15:03:47.386Z | cold-lens-full-model-l-xl | plan | claude | opus | 0 | 201.2s | 2911021 | ok |
| 2026-11-04T15:09:50.564Z | cold-lens-full-model-l-xl | implement | codex | gpt-6.1-sol | 0 | 362.1s | 1878888 | ok |
| 2026-11-04T15:10:18.279Z | cold-lens-full-model-l-xl | code_review | codex | gpt-6-luna | 0 | 26.5s | - | ok |
| 2026-11-04T15:14:07.900Z | cold-lens-full-model-l-xl | code_review | claude | opus | 0 | 229.6s | 893520 | ok |
| 2026-11-04T15:14:07.906Z | cold-lens-full-model-l-xl | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 118.8s | 1960599 | ok |
| 2026-11-04T15:14:07.910Z | cold-lens-full-model-l-xl | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 147.3s | 2491342 | ok |
| 2026-11-04T15:15:27.063Z | cold-lens-full-model-l-xl | qa | claude | claude-haiku-5-5 | 0 | 79.1s | 951560 | ok |
| 2026-11-08T04:35:45.010Z | implementer-blast-radius-map | spec_review | codex | gpt-6-luna | 0 | 56.5s | 270614 | ok |
| 2026-11-08T04:39:29.955Z | implementer-blast-radius-map | plan | claude | opus | 0 | 224.8s | 1611540 | ok |
| 2026-11-08T05:01:06.360Z | implementer-blast-radius-map | implement | codex | gpt-6-luna | 0 | 1295.6s | 11561067 | ok |
| 2026-11-08T05:02:32.643Z | implementer-blast-radius-map | code_review | codex | gpt-6-luna | 0 | 85.3s | - | ok |
| 2026-11-08T05:07:12.744Z | implementer-blast-radius-map | code_review | claude | opus | 0 | 280.1s | 717996 | ok |
| 2026-11-08T05:07:12.748Z | implementer-blast-radius-map | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 117.5s | 1122802 | ok |
| 2026-11-08T05:07:12.751Z | implementer-blast-radius-map | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 195.3s | 2246187 | ok |
| 2026-11-08T05:17:26.274Z | implementer-blast-radius-map | implement | codex | gpt-6-luna | 1 | 613.5s | 14846589 | ok |
| 2026-11-08T05:18:26.985Z | implementer-blast-radius-map | code_review | codex | gpt-6-luna | 1 | 59.7s | - | ok |
| 2026-11-08T05:20:41.713Z | implementer-blast-radius-map | code_review | claude | opus | 1 | 134.7s | 539108 | ok |
| 2026-11-08T05:20:41.720Z | implementer-blast-radius-map | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 80.2s | 678261 | ok |
| 2026-11-08T05:20:41.723Z | implementer-blast-radius-map | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 84.6s | 991277 | ok |
| 2026-11-08T05:22:17.000Z | implementer-blast-radius-map | qa | claude | claude-haiku-5-5 | 0 | 95.3s | 850638 | ok |
| 2026-11-08T14:13:54.841Z | handoff-self-check-evidence | spec_review | codex | gpt-6.1-sol | 0 | 147.4s | 1190381 | ok |
| 2026-11-08T14:15:50.909Z | handoff-self-check-evidence | spec | claude | opus | 0 | 115.9s | 822057 | ok |
| 2026-11-08T14:16:50.240Z | handoff-self-check-evidence | spec_review | codex | gpt-6.1-sol | 1 | 59.3s | 1862309 | ok |
| 2026-11-08T14:23:05.731Z | handoff-self-check-evidence | plan | claude | opus | 0 | 375.4s | 5389821 | ok |
| 2026-11-08T14:32:41.711Z | handoff-self-check-evidence | implement | codex | gpt-6.1-sol | 0 | 574.6s | 4078702 | ok |
| 2026-11-08T14:35:09.993Z | handoff-self-check-evidence | code_review | codex | gpt-6.1-sol | 0 | 147.2s | - | ok |
| 2026-11-08T14:43:04.753Z | handoff-self-check-evidence | code_review | claude | opus | 0 | 474.7s | 789641 | ok |
| 2026-11-08T14:43:04.761Z | handoff-self-check-evidence | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 332.2s | 4871263 | ok |
| 2026-11-08T14:43:04.765Z | handoff-self-check-evidence | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 371.8s | 3039583 | ok |
| 2026-11-08T14:44:39.399Z | handoff-self-check-evidence | qa | claude | claude-haiku-5-5 | 0 | 94.6s | 1340639 | ok |
| 2026-11-08T14:49:51.394Z | path-scoped-pitfalls | spec_review | codex | gpt-6-luna | 0 | 88.6s | 574175 | ok |
| 2026-11-08T14:53:03.298Z | path-scoped-pitfalls | plan | claude | opus | 0 | 191.8s | 1627763 | ok |
| 2026-11-08T15:38:15.767Z | path-scoped-pitfalls | implement | codex | gpt-6-luna | 0 | 2711.7s | 13380047 | ok |
| 2026-11-08T15:40:03.669Z | path-scoped-pitfalls | code_review | codex | gpt-6-luna | 0 | 106.7s | - | ok |
| 2026-11-08T15:44:43.502Z | path-scoped-pitfalls | code_review | claude | opus | 0 | 279.8s | 595249 | ok |
| 2026-11-08T15:44:43.507Z | path-scoped-pitfalls | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 120.1s | 596322 | ok |
| 2026-11-08T15:44:43.513Z | path-scoped-pitfalls | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 179.6s | 1467718 | ok |
| 2026-11-08T16:02:57.221Z | path-scoped-pitfalls | implement | codex | gpt-6-luna | 1 | 1093.7s | 21290891 | ok |
| 2026-11-08T16:04:44.430Z | path-scoped-pitfalls | code_review | codex | gpt-6-luna | 1 | 106.1s | - | ok |
| 2026-11-08T16:08:45.685Z | path-scoped-pitfalls | code_review | claude | opus | 1 | 241.3s | 865473 | ok |
| 2026-11-08T16:08:45.690Z | path-scoped-pitfalls | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 92.8s | 607158 | ok |
| 2026-11-08T16:08:45.694Z | path-scoped-pitfalls | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 173.5s | 2100754 | ok |
| 2026-11-08T16:28:08.196Z | path-scoped-pitfalls | implement | codex | gpt-6-luna | 2 | 1162.5s | 27991344 | ok |
| 2026-11-08T16:29:31.239Z | path-scoped-pitfalls | code_review | codex | gpt-6-luna | 2 | 82.0s | - | ok |
| 2026-11-08T16:33:35.851Z | path-scoped-pitfalls | code_review | claude | opus | 2 | 244.6s | 1100534 | ok |
| 2026-11-08T16:33:35.857Z | path-scoped-pitfalls | code_review | claude:code-review-cold | claude-opus-5-5 | 2 | 99.1s | 527564 | ok |
| 2026-11-08T16:33:35.861Z | path-scoped-pitfalls | code_review | claude:code-review-anchored | claude-opus-5-5 | 2 | 157.3s | 1341873 | ok |
| 2026-11-08T16:36:09.971Z | path-scoped-pitfalls | spec_review | codex | gpt-6-luna | 0 | 79.7s | 267448 | ok |
| 2026-11-08T16:38:39.632Z | path-scoped-pitfalls | plan | claude | opus | 0 | 149.7s | 1358844 | ok |
| 2026-11-08T16:59:41.576Z | path-scoped-pitfalls | implement | codex | gpt-6-luna | 0 | 1261.9s | 37063737 | ok |
| 2026-11-08T17:01:48.793Z | path-scoped-pitfalls | code_review | codex | gpt-6-luna | 0 | 126.1s | - | ok |
| 2026-11-08T17:08:33.655Z | path-scoped-pitfalls | code_review | claude | opus | 0 | 404.8s | 1289051 | ok |
| 2026-11-08T17:08:33.660Z | path-scoped-pitfalls | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 203.1s | 1281328 | ok |
| 2026-11-08T17:08:33.663Z | path-scoped-pitfalls | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 260.8s | 3016384 | ok |
| 2026-11-08T17:09:53.112Z | path-scoped-pitfalls | qa | claude | claude-haiku-5-5 | 0 | 79.4s | 1254136 | ok |
| 2026-11-08T15:12:30.688Z | support-node-26 | spec_review | codex | gpt-6-luna | 0 | 72.7s | 454394 | ok |
| 2026-11-09T02:07:25.992Z | support-node-26 | plan | claude | sonnet | 0 | 59.5s | 664967 | ok |
| 2026-11-09T02:19:50.603Z | support-node-26 | implement | codex | gpt-6-luna | 0 | 743.8s | 4924511 | ok |
| 2026-11-09T02:20:25.700Z | support-node-26 | code_review | codex | gpt-6-luna | 0 | 33.7s | - | ok |
| 2026-11-09T02:21:40.365Z | support-node-26 | code_review | claude | sonnet | 0 | 74.6s | 435914 | ok |
| 2026-11-09T02:21:40.368Z | support-node-26 | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 22.6s | 234166 | ok |
| 2026-11-09T02:21:40.370Z | support-node-26 | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 34.3s | 438985 | ok |
| 2026-11-09T02:22:44.691Z | support-node-26 | qa | claude | claude-haiku-5-5 | 0 | 64.3s | 646053 | ok |
| 2026-11-09T02:19:37.319Z | pitfalls-coverage-gaps | spec_review | codex | gpt-6-luna | 0 | 81.4s | 540639 | ok |
| 2026-11-09T02:21:12.054Z | pitfalls-coverage-gaps | plan | claude | sonnet | 0 | 94.6s | 711721 | ok |
| 2026-11-09T02:34:49.108Z | pitfalls-coverage-gaps | implement | codex | gpt-6-luna | 0 | 816.2s | 3993743 | ok |
| 2026-11-09T02:35:40.899Z | pitfalls-coverage-gaps | code_review | codex | gpt-6-luna | 0 | 50.8s | - | ok |
| 2026-11-09T02:36:50.392Z | pitfalls-coverage-gaps | code_review | claude | sonnet | 0 | 69.5s | 321140 | ok |
| 2026-11-09T02:36:50.396Z | pitfalls-coverage-gaps | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 37.9s | 474527 | ok |
| 2026-11-09T02:36:50.399Z | pitfalls-coverage-gaps | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 36.3s | 177078 | ok |
| 2026-11-09T02:37:54.678Z | pitfalls-coverage-gaps | qa | claude | claude-haiku-5-5 | 0 | 64.3s | 804272 | ok |
| 2026-11-09T03:11:28.813Z | post-ship-cleanup | implement | codex | gpt-6-luna | 0 | 914.3s | 9194301 | ok |
| 2026-11-09T03:12:39.426Z | post-ship-cleanup | code_review | codex | gpt-6-luna | 0 | 69.6s | - | ok |
| 2026-11-09T03:13:39.961Z | post-ship-cleanup | code_review | claude | sonnet | 0 | 60.5s | 442547 | ok |
| 2026-11-09T03:13:39.966Z | post-ship-cleanup | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 25.3s | 405660 | ok |
| 2026-11-09T03:13:39.968Z | post-ship-cleanup | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 23.8s | 294196 | ok |
| 2026-11-09T03:15:15.929Z | post-ship-cleanup | qa | claude | claude-haiku-5-5 | 0 | 95.9s | 1078150 | ok |
| 2026-11-09T03:52:16.901Z | review-artifact-refs-fixup | spec_review | codex | gpt-6-luna | 0 | 130.9s | 745345 | ok |
| 2026-11-09T03:53:02.807Z | review-artifact-refs-fixup | spec | claude | sonnet | 0 | 45.8s | 740010 | ok |
| 2026-11-09T03:54:06.272Z | review-artifact-refs-fixup | spec_review | codex | gpt-6-luna | 1 | 63.4s | 1210036 | ok |
| 2026-11-09T03:54:32.130Z | review-artifact-refs-fixup | spec | claude | sonnet | 0 | 25.8s | 443258 | ok |
| 2026-11-09T03:55:37.591Z | review-artifact-refs-fixup | spec_review | codex | gpt-6-luna | 2 | 65.4s | 1869739 | ok |
| 2026-11-09T03:56:33.008Z | review-artifact-refs-fixup | spec | claude | sonnet | 0 | 30.4s | 453599 | ok |
| 2026-11-09T03:57:25.709Z | review-artifact-refs-fixup | spec_review | codex | gpt-6-luna | 3 | 52.6s | 2359828 | ok |
| 2026-11-09T03:59:17.785Z | review-artifact-refs-fixup | plan | claude | sonnet | 0 | 112.0s | 1284231 | ok |
| 2026-11-09T04:29:51.065Z | review-artifact-refs-fixup | implement | codex | gpt-6-luna | 0 | 1831.7s | 17665747 | ok |
| 2026-11-09T04:31:19.485Z | review-artifact-refs-fixup | code_review | codex | gpt-6-luna | 0 | 87.5s | - | ok |
| 2026-11-09T04:32:54.734Z | review-artifact-refs-fixup | code_review | claude | sonnet | 0 | 95.2s | 1003285 | ok |
| 2026-11-09T04:32:54.738Z | review-artifact-refs-fixup | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 28.5s | 331744 | ok |
| 2026-11-09T04:32:54.740Z | review-artifact-refs-fixup | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 48.4s | 545768 | ok |
| 2026-11-09T04:34:29.235Z | review-artifact-refs-fixup | qa | claude | claude-haiku-5-5 | 0 | 94.5s | 1415277 | ok |
| 2026-11-09T06:05:32.742Z | spec-prompts-term-renames-rule | implement | codex | gpt-6-luna | 0 | 594.4s | 1860505 | ok |
| 2026-11-09T06:05:57.711Z | spec-prompts-term-renames-rule | implement_fixup | codex | gpt-6-luna | - | 24.4s | 2194519 | ok |
| 2026-11-09T06:06:29.160Z | spec-prompts-term-renames-rule | code_review | codex | gpt-6-luna | 0 | 30.7s | - | ok |
| 2026-11-09T06:07:08.443Z | spec-prompts-term-renames-rule | code_review | claude | sonnet | 0 | 39.3s | 442750 | ok |
| 2026-11-09T06:07:08.447Z | spec-prompts-term-renames-rule | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 11.9s | 176810 | ok |
| 2026-11-09T06:07:08.449Z | spec-prompts-term-renames-rule | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 12.9s | 270176 | ok |
| 2026-11-09T06:07:57.785Z | spec-prompts-term-renames-rule | qa | claude | claude-haiku-5-5 | 0 | 49.3s | 888596 | ok |
| 2026-11-15T05:41:14.747Z | ship-followup-capture | spec_review | codex | gpt-6-luna | 0 | 60.3s | 494278 | ok |
| 2026-11-15T05:42:04.347Z | ship-followup-capture | spec | claude | opus | 0 | 49.4s | 716391 | ok |
| 2026-11-15T05:42:58.333Z | ship-followup-capture | spec_review | codex | gpt-6-luna | 1 | 53.8s | 831435 | ok |
| 2026-11-15T06:31:39.911Z | ship-followup-capture | plan | claude | opus | 0 | 759.2s | 7912872 | ok |
| 2026-11-15T07:04:48.737Z | ship-followup-capture | implement | codex | gpt-6-luna | 0 | 1982.4s | 13994926 | ok |
| 2026-11-15T07:10:09.013Z | ship-followup-capture | implement | codex | gpt-6-luna | 0 | 313.8s | 16198044 | ok |
| 2026-11-15T07:11:45.702Z | ship-followup-capture | code_review | codex | gpt-6-luna | 0 | 95.3s | - | ok |
| 2026-11-15T07:17:20.251Z | ship-followup-capture | code_review | claude | opus | 0 | 334.5s | 1704009 | ok |
| 2026-11-15T07:17:20.255Z | ship-followup-capture | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 94.8s | 1777623 | ok |
| 2026-11-15T07:17:20.258Z | ship-followup-capture | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 220.2s | 2078631 | ok |
| 2026-11-15T07:29:06.702Z | ship-followup-capture | implement | codex | gpt-6-luna | 1 | 705.9s | 21992710 | ok |
| 2026-11-15T16:04:50.192Z | ship-followup-capture | spec_review | codex | gpt-6-luna | 0 | 90.1s | 531231 | ok |
| 2026-11-15T16:06:15.908Z | ship-followup-capture | spec_review | codex | gpt-6-luna | 1 | 67.3s | 925738 | ok |
| 2026-11-15T16:08:08.755Z | ship-followup-capture | spec_review | codex | gpt-6-luna | 2 | 82.3s | 1400780 | ok |
| 2026-11-15T16:11:10.349Z | ship-followup-capture | plan | claude | opus | 0 | 181.6s | 1783351 | ok |
| 2026-11-15T16:22:41.894Z | ship-followup-capture | implement | codex | gpt-6-luna | 0 | 689.3s | 26730300 | ok |
| 2026-11-15T16:24:14.311Z | ship-followup-capture | code_review | codex | gpt-6-luna | 0 | 91.1s | - | ok |
| 2026-11-15T16:29:44.416Z | ship-followup-capture | code_review | claude | opus | 0 | 330.0s | 1391573 | ok |
| 2026-11-15T16:29:44.422Z | ship-followup-capture | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 158.6s | 2598667 | ok |
| 2026-11-15T16:29:44.426Z | ship-followup-capture | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 225.8s | 2308347 | ok |
| 2026-11-15T16:31:18.968Z | ship-followup-capture | qa | claude | claude-haiku-5-5 | 0 | 94.1s | 999566 | ok |
| 2026-11-15T16:31:28.602Z | ship-followup-capture | qa_fixup | claude | claude-haiku-5-5 | - | 9.2s | 288895 | ok |
| 2026-11-19T05:34:53.158Z | codex-config-models-effort | spec_review | codex | gpt-6.1-sol | 0 | 155.1s | 1589328 | ok |
| 2026-11-19T05:35:34.179Z | codex-config-models-effort | spec | claude | opus | 0 | 40.8s | 829002 | ok |
| 2026-11-19T05:36:39.466Z | codex-config-models-effort | spec_review | codex | gpt-6.1-sol | 1 | 65.2s | 2634051 | ok |
| 2026-11-19T06:08:08.216Z | codex-config-models-effort | plan | claude | opus | 0 | 882.0s | 9553077 | ok |
| 2026-11-19T06:23:46.981Z | codex-config-models-effort | implement | codex | gpt-6.1-sol | 0 | 935.2s | 7786833 | ok |
| 2026-11-19T06:26:30.278Z | codex-config-models-effort | code_review | codex | gpt-6.1-sol | 0 | 161.3s | - | ok |
| 2026-11-19T06:40:50.983Z | codex-config-models-effort | code_review | claude | opus | 0 | 860.6s | 2522533 | ok |
| 2026-11-19T06:40:51.047Z | codex-config-models-effort | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 249.6s | 5592359 | ok |
| 2026-11-19T06:40:51.090Z | codex-config-models-effort | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 572.5s | 6422653 | ok |
| 2026-11-19T06:48:47.319Z | codex-config-models-effort | implement | codex | gpt-6.1-sol | 1 | 474.4s | 13952633 | ok |
| 2026-11-19T06:52:20.855Z | codex-config-models-effort | code_review | codex | gpt-6.1-sol | 1 | 208.9s | - | ok |
| 2026-11-19T07:03:03.850Z | codex-config-models-effort | code_review | claude | opus | 1 | 642.7s | 1847539 | ok |
| 2026-11-19T07:03:03.860Z | codex-config-models-effort | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 350.3s | 6178740 | ok |
| 2026-11-19T07:03:03.865Z | codex-config-models-effort | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 536.5s | 4895862 | ok |
| 2026-11-19T07:18:11.846Z | codex-config-models-effort | implement | codex | gpt-6.1-sol | 2 | 907.3s | 17531415 | ok |
| 2026-11-19T07:18:31.822Z | codex-config-models-effort | code_review | codex | gpt-6.1-sol | 2 | 18.4s | - | failed |
| 2026-11-19T13:08:18.330Z | codex-config-models-effort | code_review | codex | gpt-6.1-sol | 2 | 126.2s | - | ok |
| 2026-11-19T13:18:38.910Z | codex-config-models-effort | code_review | claude | opus | 2 | 620.5s | 1275097 | ok |
| 2026-11-19T13:18:38.916Z | codex-config-models-effort | code_review | claude:code-review-anchored | claude-opus-5-5 | 2 | 87.4s | 1301558 | ok |
| 2026-11-19T13:18:38.922Z | codex-config-models-effort | code_review | claude:code-review-cold | claude-opus-5-5 | 2 | 546.2s | 8272928 | ok |
| 2026-11-19T13:20:13.760Z | codex-config-models-effort | qa | claude | claude-haiku-5-5 | 0 | 94.3s | 1739636 | ok |
| 2026-11-20T02:54:18.082Z | canon-prune-skill | spec_review | codex | gpt-6-luna | 0 | 85.5s | 443330 | ok | high |
| 2026-11-20T03:09:43.021Z | canon-prune-skill | plan | claude | opus | 0 | 366.5s | 4173184 | ok | medium |
| 2026-11-20T03:17:20.568Z | canon-prune-skill | implement | codex | gpt-6-luna | 0 | 455.0s | 2095624 | ok | high |
| 2026-11-20T03:18:54.508Z | canon-prune-skill | code_review | codex | gpt-6-luna | 0 | 91.2s | - | ok | high |
| 2026-11-20T03:23:26.260Z | canon-prune-skill | code_review | claude | opus | 0 | 271.7s | 1306192 | ok | medium |
| 2026-11-20T03:23:26.266Z | canon-prune-skill | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 101.4s | 1889897 | ok | - |
| 2026-11-20T03:23:26.270Z | canon-prune-skill | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 147.0s | 2905981 | ok | - |
| 2026-11-20T03:31:27.863Z | canon-prune-skill | implement | codex | gpt-6-luna | 1 | 481.1s | 4732207 | ok | high |
| 2026-11-20T03:32:25.370Z | canon-prune-skill | code_review | codex | gpt-6-luna | 1 | 54.5s | - | ok | high |
| 2026-11-20T03:35:01.036Z | canon-prune-skill | code_review | claude | opus | 1 | 155.7s | 1203442 | ok | medium |
| 2026-11-20T03:35:01.040Z | canon-prune-skill | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 72.0s | 1022481 | ok | - |
| 2026-11-20T03:35:01.043Z | canon-prune-skill | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 82.8s | 1376687 | ok | - |
| 2026-11-20T03:38:50.714Z | canon-prune-skill | implement | codex | gpt-6-luna | 2 | 229.1s | 6503408 | ok | high |
| 2026-11-20T03:39:23.081Z | canon-prune-skill | code_review | codex | gpt-6-luna | 2 | 29.4s | - | ok | high |
| 2026-11-20T03:41:33.146Z | canon-prune-skill | code_review | claude | opus | 2 | 130.1s | 1165478 | ok | medium |
| 2026-11-20T03:41:33.150Z | canon-prune-skill | code_review | claude:code-review-anchored | claude-opus-5-5 | 2 | 48.7s | 796243 | ok | - |
| 2026-11-20T03:41:33.152Z | canon-prune-skill | code_review | claude:code-review-cold | claude-opus-5-5 | 2 | 60.5s | 762064 | ok | - |
| 2026-11-20T03:43:12.987Z | canon-prune-skill | qa | claude | claude-haiku-5-5 | 0 | 99.4s | 812994 | ok | medium |
| 2026-11-20T07:16:22.466Z | canon-prune-run-lessons | implement | codex | gpt-6-luna | 0 | 280.3s | 2311008 | ok | medium |
| 2026-11-20T07:17:49.043Z | canon-prune-run-lessons | code_review | codex | gpt-6-luna | 0 | 82.7s | - | ok | high |
| 2026-11-20T07:19:19.577Z | canon-prune-run-lessons | code_review | claude | sonnet | 0 | 90.5s | 642031 | ok | medium |
| 2026-11-20T07:19:19.581Z | canon-prune-run-lessons | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 20.2s | 313086 | ok | - |
| 2026-11-20T07:19:19.584Z | canon-prune-run-lessons | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 35.1s | 352141 | ok | - |
| 2026-11-20T07:26:29.065Z | canon-prune-run-lessons | implement | codex | gpt-6-luna | 1 | 428.7s | 7297978 | ok | medium |
| 2026-11-20T07:27:06.020Z | canon-prune-run-lessons | code_review | codex | gpt-6-luna | 1 | 32.5s | - | ok | high |
| 2026-11-20T07:28:03.676Z | canon-prune-run-lessons | code_review | claude | sonnet | 1 | 57.6s | 623721 | ok | medium |
| 2026-11-20T07:28:03.685Z | canon-prune-run-lessons | code_review | claude:code-review-cold | claude-sonnet-5-5 | 1 | 13.7s | 214373 | ok | - |
| 2026-11-20T07:28:03.690Z | canon-prune-run-lessons | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 1 | 18.9s | 238808 | ok | - |
| 2026-11-20T07:29:38.954Z | canon-prune-run-lessons | qa | claude | claude-haiku-5-5 | 0 | 92.5s | 702036 | ok | medium |
| 2026-11-25T06:12:21.172Z | fix-codex-resume-sandbox | implement | codex | gpt-6-luna | 0 | 445.1s | 1716513 | ok | medium |
| 2026-11-25T06:25:51.410Z | fix-codex-resume-sandbox | code_review | codex | gpt-6-luna | 0 | 46.3s | - | ok | high |
| 2026-11-25T06:26:33.170Z | fix-codex-resume-sandbox | code_review | claude | sonnet | 0 | 41.7s | 327391 | ok | medium |
| 2026-11-25T06:26:33.173Z | fix-codex-resume-sandbox | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 9.4s | 197073 | ok | - |
| 2026-11-25T06:26:33.174Z | fix-codex-resume-sandbox | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 18.3s | 220791 | ok | - |
| 2026-11-25T06:27:32.412Z | fix-codex-resume-sandbox | qa | claude | claude-haiku-5-5 | 0 | 58.8s | 617217 | ok | medium |
| 2026-11-25T06:47:26.485Z | rest-forge-pr-calls | spec_review | codex | gpt-6-luna | 0 | 66.8s | 370873 | ok | high |
| 2026-11-25T06:53:01.503Z | rest-forge-pr-calls | plan | claude | opus | 0 | 335.0s | 3592642 | ok | medium |
| 2026-11-25T07:24:59.697Z | rest-forge-pr-calls | implement | codex | gpt-6-luna | 0 | 1916.1s | 18231745 | ok | high |
| 2026-11-25T07:27:03.019Z | rest-forge-pr-calls | code_review | codex | gpt-6-luna | 0 | 122.0s | - | ok | high |
| 2026-11-25T07:31:09.624Z | rest-forge-pr-calls | code_review | claude | opus | 0 | 246.6s | 1190086 | ok | medium |
| 2026-11-25T07:31:09.628Z | rest-forge-pr-calls | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 104.6s | 367299 | ok | - |
| 2026-11-25T07:42:24.584Z | rest-forge-pr-calls | implement | codex | gpt-6-luna | 1 | 674.5s | 23700283 | ok | high |
| 2026-11-25T07:43:24.079Z | rest-forge-pr-calls | code_review | codex | gpt-6-luna | 1 | 58.0s | - | ok | high |
| 2026-11-25T07:49:24.802Z | rest-forge-pr-calls | code_review | claude | opus | 1 | 360.7s | 850898 | ok | medium |
| 2026-11-25T07:51:44.373Z | rest-forge-pr-calls | spec_review | codex | gpt-6-luna | 0 | 78.3s | 278790 | ok | high |
| 2026-11-25T07:53:26.785Z | rest-forge-pr-calls | spec_review | codex | gpt-6-luna | 1 | 70.1s | 609024 | ok | high |
| 2026-11-25T07:54:13.615Z | rest-forge-pr-calls | spec_review | codex | gpt-6-luna | 2 | 36.3s | 932876 | ok | high |
| 2026-11-25T07:55:29.847Z | rest-forge-pr-calls | spec_review | codex | gpt-6-luna | 3 | 44.1s | 1310105 | ok | high |
| 2026-11-25T07:58:11.167Z | rest-forge-pr-calls | plan | claude | opus | 0 | 161.3s | 1313900 | ok | medium |
| 2026-11-25T08:10:31.624Z | rest-forge-pr-calls | implement | codex | gpt-6-luna | 0 | 738.8s | 32616912 | ok | high |
| 2026-11-25T08:12:19.539Z | rest-forge-pr-calls | implement | codex | gpt-6-luna | 0 | 106.1s | 34810643 | ok | high |
| 2026-11-25T08:13:57.605Z | rest-forge-pr-calls | code_review | codex | gpt-6-luna | 0 | 97.3s | - | ok | high |
| 2026-11-25T08:21:13.130Z | rest-forge-pr-calls | code_review | claude | opus | 0 | 435.5s | 1782453 | ok | medium |
| 2026-11-25T08:21:13.136Z | rest-forge-pr-calls | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 115.3s | 769633 | ok | - |
| 2026-11-25T08:32:18.300Z | rest-forge-pr-calls | implement | codex | gpt-6-luna | 1 | 664.6s | 40068597 | ok | high |
| 2026-11-25T08:33:07.160Z | rest-forge-pr-calls | code_review | codex | gpt-6-luna | 1 | 47.5s | - | ok | high |
| 2026-11-25T08:38:50.540Z | rest-forge-pr-calls | code_review | claude | opus | 1 | 343.4s | 1591221 | ok | medium |
| 2026-11-25T08:41:09.021Z | rest-forge-pr-calls | spec_review | codex | gpt-6-luna | 0 | 82.4s | 215880 | ok | high |
| 2026-11-25T08:41:11.266Z | rest-forge-pr-calls | plan | claude | opus | 0 | 2.2s | - | failed | medium |
| 2026-11-25T10:54:42.857Z | rest-forge-pr-calls | plan | claude | opus | 0 | 164.9s | 1438692 | ok | medium |
| 2026-11-25T11:06:43.393Z | rest-forge-pr-calls | implement | codex | gpt-6-luna | 0 | 718.4s | 49109693 | ok | high |
| 2026-11-25T11:08:11.299Z | rest-forge-pr-calls | code_review | codex | gpt-6-luna | 0 | 86.0s | - | ok | high |
| 2026-11-25T11:14:14.675Z | rest-forge-pr-calls | code_review | claude | opus | 0 | 353.6s | 437857 | ok | medium |
| 2026-11-25T11:14:14.679Z | rest-forge-pr-calls | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 118.9s | 656339 | ok | - |
| 2026-11-25T11:18:43.630Z | rest-forge-pr-calls | implement | codex | gpt-6-luna | 1 | 268.3s | 53160021 | ok | high |
| 2026-11-25T11:19:44.569Z | rest-forge-pr-calls | code_review | codex | gpt-6-luna | 1 | 59.4s | - | ok | high |
| 2026-11-25T11:27:34.656Z | rest-forge-pr-calls | code_review | claude | opus | 1 | 470.1s | 258051 | ok | medium |
| 2026-11-25T11:27:34.658Z | rest-forge-pr-calls | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 32.7s | 214739 | ok | - |
| 2026-11-25T11:30:23.981Z | rest-forge-pr-calls | qa | claude | claude-haiku-5-5 | 0 | 168.6s | 936190 | ok | medium |
| 2026-11-25T16:37:48.137Z | empty-model-env-unset | implement | codex | gpt-6-luna | 0 | 308.1s | 2417354 | ok | medium |
| 2026-11-25T16:41:19.572Z | empty-model-env-unset | implement | codex | gpt-6-luna | 0 | 210.0s | 4699810 | ok | medium |
| 2026-11-25T16:45:42.389Z | empty-model-env-unset | implement | codex | gpt-6-luna | 0 | 261.9s | 8497347 | ok | medium |
| 2026-11-25T16:46:06.043Z | empty-model-env-unset | code_review | codex | gpt-6-luna | 0 | 23.1s | - | ok | high |
| 2026-11-25T16:46:49.054Z | empty-model-env-unset | code_review | claude | sonnet | 0 | 43.0s | 260876 | ok | medium |
| 2026-11-25T16:46:49.056Z | empty-model-env-unset | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 8.2s | 158506 | ok | - |
| 2026-11-25T16:46:49.058Z | empty-model-env-unset | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 17.7s | 194786 | ok | - |
| 2026-11-25T16:51:17.818Z | empty-model-env-unset | implement | codex | gpt-6-luna | 1 | 268.4s | 13514204 | ok | medium |
| 2026-11-25T16:51:48.721Z | empty-model-env-unset | code_review | codex | gpt-6-luna | 1 | 30.0s | - | ok | high |
| 2026-11-25T16:52:17.073Z | empty-model-env-unset | code_review | claude | sonnet | 1 | 28.4s | 238961 | ok | medium |
| 2026-11-25T16:52:17.075Z | empty-model-env-unset | code_review | claude:code-review-cold | claude-sonnet-5-5 | 1 | 8.1s | 119806 | ok | - |
| 2026-11-25T16:52:17.076Z | empty-model-env-unset | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 1 | 13.7s | 202317 | ok | - |
| 2026-11-25T16:53:50.106Z | empty-model-env-unset | qa | claude | claude-haiku-5-5 | 0 | 92.6s | 730270 | ok | medium |
| 2026-11-25T17:08:33.690Z | metrics-header-mode-dirt | implement | codex | gpt-6-luna | 0 | 508.3s | 3088062 | ok | medium |
| 2026-11-25T17:09:26.486Z | metrics-header-mode-dirt | code_review | codex | gpt-6-luna | 0 | 51.8s | - | ok | high |
| 2026-11-25T17:10:21.228Z | metrics-header-mode-dirt | code_review | claude | sonnet | 0 | 54.7s | 384446 | ok | medium |
| 2026-11-25T17:10:21.229Z | metrics-header-mode-dirt | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 20.0s | 136988 | ok | - |
| 2026-11-25T17:10:21.231Z | metrics-header-mode-dirt | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 27.4s | 245756 | ok | - |
| 2026-11-25T17:11:24.660Z | metrics-header-mode-dirt | qa | claude | claude-haiku-5-5 | 0 | 63.1s | 520803 | ok | medium |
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
| 2026-11-29T22:51:58.475Z | codex-sandbox-linux-sockets | spec_review | codex | gpt-6-luna | 0 | 75.8s | 569647 | ok | high |
| 2026-11-30T01:03:46.815Z | codex-sandbox-linux-sockets | plan | claude | sonnet | 0 | 56.9s | 602009 | ok | medium |
| 2026-11-30T01:19:07.776Z | codex-sandbox-linux-sockets | implement | codex | gpt-6-luna | 0 | 916.5s | 6370960 | ok | high |
| 2026-11-30T01:19:48.288Z | codex-sandbox-linux-sockets | code_review | codex | gpt-6-luna | 0 | 39.3s | - | ok | high |
| 2026-11-30T01:20:51.273Z | codex-sandbox-linux-sockets | code_review | claude | sonnet | 0 | 63.0s | 706925 | ok | medium |
| 2026-11-30T01:20:51.277Z | codex-sandbox-linux-sockets | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 18.2s | 278512 | ok | - |
| 2026-11-30T01:20:51.281Z | codex-sandbox-linux-sockets | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 27.4s | 360984 | ok | - |
| 2026-11-30T01:23:43.435Z | codex-sandbox-linux-sockets | implement | codex | gpt-6-luna | 1 | 171.6s | 8785679 | ok | high |
| 2026-11-30T01:24:17.693Z | codex-sandbox-linux-sockets | code_review | codex | gpt-6-luna | 1 | 33.1s | - | ok | high |
| 2026-11-30T01:24:57.149Z | codex-sandbox-linux-sockets | code_review | claude | sonnet | 1 | 39.5s | 435393 | ok | medium |
| 2026-11-30T01:24:57.151Z | codex-sandbox-linux-sockets | code_review | claude:code-review-cold | claude-sonnet-5-5 | 1 | 8.8s | 87262 | ok | - |
| 2026-11-30T01:24:57.154Z | codex-sandbox-linux-sockets | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 1 | 17.8s | 273193 | ok | - |
| 2026-11-30T01:26:23.032Z | codex-sandbox-linux-sockets | qa | claude | claude-haiku-5-5 | 0 | 85.4s | 991328 | ok | medium |
| 2026-11-30T03:12:27.366Z | codex-sandbox-linux-sockets | spec_review | codex | gpt-6-luna | 0 | 74.9s | 223534 | ok | high |
| 2026-11-30T03:13:55.374Z | codex-sandbox-linux-sockets | spec_review | codex | gpt-6-luna | 1 | 50.2s | 498584 | ok | high |
| 2026-11-30T03:14:39.936Z | codex-sandbox-linux-sockets | plan | claude | sonnet | 0 | 44.5s | 509245 | ok | medium |
| 2026-11-30T03:22:38.497Z | codex-sandbox-linux-sockets | implement | codex | gpt-6-luna | 0 | 477.2s | 14420292 | ok | high |
| 2026-11-30T03:23:24.436Z | codex-sandbox-linux-sockets | code_review | codex | gpt-6-luna | 0 | 44.8s | - | ok | high |
| 2026-11-30T03:24:36.741Z | codex-sandbox-linux-sockets | code_review | claude | sonnet | 0 | 72.3s | 545048 | ok | medium |
| 2026-11-30T03:24:36.744Z | codex-sandbox-linux-sockets | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 16.7s | 140987 | ok | - |
| 2026-11-30T03:24:36.747Z | codex-sandbox-linux-sockets | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 34.4s | 247862 | ok | - |
| 2026-11-30T03:27:52.617Z | codex-sandbox-linux-sockets | qa | claude | claude-haiku-5-5 | 0 | 195.3s | 1403693 | ok | medium |
| 2026-12-02T14:49:28.362Z | gemini-provider | spec_review | codex | gpt-6.2-sol | 0 | 269.3s | 2571419 | ok | high |
| 2026-12-02T14:55:29.393Z | gemini-provider | spec | claude | opus | 0 | 360.9s | 3665428 | ok | high |
| 2026-12-02T14:59:39.743Z | gemini-provider | spec_review | codex | gpt-6.2-sol | 1 | 250.2s | 5485459 | ok | high |
| 2026-12-02T15:08:30.325Z | gemini-provider | spec | claude | opus | 0 | 530.4s | 3944036 | ok | high |
| 2026-12-02T15:08:30.325Z | gemini-provider | spec | claude:web-fetch | claude-haiku-5-5 | 0 | 24.1s | - | ok | - |
| 2026-12-02T15:11:00.477Z | gemini-provider | spec_review | codex | gpt-6.2-sol | 2 | 150.0s | 7854250 | ok | high |
| 2026-12-02T15:15:16.514Z | gemini-provider | spec | claude | opus | 0 | 255.9s | 1917434 | ok | high |
| 2026-12-02T15:16:37.848Z | gemini-provider | spec_review | codex | gpt-6.2-sol | 3 | 81.2s | 10784362 | ok | high |
| 2026-12-02T15:46:28.222Z | gemini-provider | plan | claude | opus | 0 | 1011.0s | 16893984 | ok | high |
| 2026-12-02T16:10:42.316Z | gemini-provider | implement | codex | gpt-6.2-sol | 0 | 1450.0s | 17685595 | ok | high |
| 2026-12-02T16:16:07.219Z | gemini-provider | code_review | codex | gpt-6.2-sol | 0 | 322.6s | - | ok | high |
| 2026-12-02T16:31:18.284Z | gemini-provider | code_review | claude | opus | 0 | 911.0s | 2614790 | ok | high |
| 2026-12-02T16:31:18.294Z | gemini-provider | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 590.9s | 11655117 | ok | - |
| 2026-12-02T16:31:18.302Z | gemini-provider | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 606.8s | 15884703 | ok | - |
| 2026-12-02T16:36:43.196Z | gemini-provider | implement | codex | gpt-6.2-sol | 1 | 324.1s | 25361577 | ok | high |
| 2026-12-02T16:45:34.355Z | gemini-provider | code_review | codex | gpt-6.2-sol | 1 | 528.4s | - | ok | high |
| 2026-12-02T16:56:28.462Z | gemini-provider | code_review | claude | opus | 1 | 654.0s | 3804156 | ok | high |
| 2026-12-02T16:56:28.468Z | gemini-provider | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 359.1s | 4641309 | ok | - |
| 2026-12-02T16:56:28.477Z | gemini-provider | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 356.1s | 9653379 | ok | - |
| 2026-12-02T17:01:12.057Z | gemini-provider | implement | codex | gpt-6.2-sol | 2 | 282.8s | 33681118 | ok | high |
| 2026-12-02T17:06:30.529Z | gemini-provider | code_review | codex | gpt-6.2-sol | 2 | 312.6s | - | ok | high |
| 2026-12-02T17:19:56.029Z | gemini-provider | code_review | claude | opus | 2 | 805.4s | 3609088 | ok | high |
| 2026-12-02T17:19:56.036Z | gemini-provider | code_review | claude:code-review-cold | claude-opus-5-5 | 2 | 312.7s | 8533707 | ok | - |
| 2026-12-02T17:19:56.040Z | gemini-provider | code_review | claude:code-review-anchored | claude-opus-5-5 | 2 | 454.2s | 5319188 | ok | - |
| 2026-12-02T17:24:19.226Z | gemini-provider | implement | codex | gpt-6.2-sol | 3 | 262.5s | 38341705 | ok | high |
| 2026-12-02T17:31:04.741Z | gemini-provider | code_review | codex | gpt-6.2-sol | 3 | 402.8s | - | ok | high |
| 2026-12-02T17:41:36.757Z | gemini-provider | code_review | claude | opus | 3 | 631.9s | 2258276 | ok | high |
| 2026-12-02T17:41:36.763Z | gemini-provider | code_review | claude:code-review-anchored | claude-opus-5-5 | 3 | 344.8s | 5020361 | ok | - |
| 2026-12-02T17:41:36.769Z | gemini-provider | code_review | claude:code-review-cold | claude-opus-5-5 | 3 | 362.8s | 11742500 | ok | - |
| 2026-12-02T17:50:36.238Z | gemini-provider | qa | claude | claude-haiku-5-5 | 0 | 304.8s | 3413346 | ok | medium |
| 2026-12-15T02:38:04.930Z | trim-phase-prompt-method-text | spec_review | codex | gpt-6-luna | 0 | 101.9s | 393419 | ok | high |
| 2026-12-15T02:38:49.918Z | trim-phase-prompt-method-text | spec | claude | sonnet | 0 | 44.8s | 976790 | ok | medium |
| 2026-12-15T02:40:21.303Z | trim-phase-prompt-method-text | spec_review | codex | gpt-6-luna | 1 | 91.3s | 921257 | ok | high |
| 2026-12-15T19:00:45.389Z | trim-phase-prompt-method-text | plan | claude | sonnet | 0 | 80.6s | 1646648 | ok | medium |
| 2026-12-15T19:12:47.090Z | trim-phase-prompt-method-text | implement | codex | gpt-6-luna | 0 | 719.6s | 4220991 | ok | high |
| 2026-12-15T19:15:45.375Z | trim-phase-prompt-method-text | code_review | codex | gpt-6-luna | 0 | 150.1s | - | ok | high |
| 2026-12-15T19:17:29.937Z | trim-phase-prompt-method-text | code_review | claude | sonnet | 0 | 104.5s | 937318 | ok | medium |
| 2026-12-15T19:17:29.942Z | trim-phase-prompt-method-text | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 23.7s | 506731 | ok | - |
| 2026-12-15T19:17:29.946Z | trim-phase-prompt-method-text | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 61.1s | 1550108 | ok | - |
| 2026-12-15T19:19:09.937Z | trim-phase-prompt-method-text | qa | claude | claude-haiku-5-5 | 0 | 99.1s | 1183919 | ok | medium |
| 2026-12-15T19:19:24.809Z | trim-phase-prompt-method-text | qa_fixup | claude | claude-haiku-5-5 | - | 14.1s | 769255 | ok | medium |
| 2026-12-15T23:57:25.229Z | ship-pull-ignore-user-config | spec_review | codex | gpt-6-luna | 0 | 78.9s | 417926 | ok | high |
| 2026-12-16T02:53:36.718Z | ship-pull-ignore-user-config | plan | claude | sonnet | 0 | 75.1s | 1005203 | ok | medium |
| 2026-12-16T03:01:51.751Z | ship-pull-ignore-user-config | implement | codex | gpt-6-luna | 0 | 493.3s | 5114500 | ok | high |
| 2026-12-16T03:06:47.151Z | ship-pull-ignore-user-config | implement | codex | gpt-6-luna | 0 | 293.3s | 8138367 | ok | high |
| 2026-12-16T03:07:39.617Z | ship-pull-ignore-user-config | code_review | codex | gpt-6-luna | 0 | 51.1s | - | ok | high |
| 2026-12-16T03:08:29.989Z | ship-pull-ignore-user-config | code_review | claude | sonnet | 0 | 50.3s | 453961 | ok | medium |
| 2026-12-16T03:08:29.993Z | ship-pull-ignore-user-config | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 18.0s | 327988 | ok | - |
| 2026-12-16T03:08:29.997Z | ship-pull-ignore-user-config | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 22.6s | 357326 | ok | - |
| 2026-12-16T03:09:36.182Z | ship-pull-ignore-user-config | qa | claude | claude-haiku-5-5 | 0 | 65.4s | 1167267 | ok | medium |
| 2026-12-16T04:02:04.091Z | ship-pull-ignore-user-config | spec_review | codex | gpt-6-luna | 0 | 60.7s | 224842 | ok | high |
| 2026-12-16T04:03:51.055Z | ship-pull-ignore-user-config | spec_review | codex | gpt-6-luna | 1 | 72.1s | 551087 | ok | high |
| 2026-12-16T04:05:00.231Z | ship-pull-ignore-user-config | spec_review | codex | gpt-6-luna | 2 | 49.3s | 819365 | ok | high |
| 2026-12-16T04:06:32.585Z | ship-pull-ignore-user-config | spec_review | codex | gpt-6-luna | 3 | 71.5s | 1135113 | ok | high |
| 2026-12-16T04:07:17.819Z | ship-pull-ignore-user-config | spec_review | codex | gpt-6-luna | 4 | 33.9s | 1569862 | ok | high |
| 2026-12-16T04:08:07.900Z | ship-pull-ignore-user-config | plan | claude | sonnet | 0 | 50.1s | 827596 | ok | medium |
| 2026-12-16T04:33:09.741Z | ship-pull-ignore-user-config | implement | codex | gpt-6-luna | 0 | 1500.5s | 22929346 | ok | high |
| 2026-12-16T04:33:56.473Z | ship-pull-ignore-user-config | code_review | codex | gpt-6-luna | 0 | 45.2s | - | ok | high |
| 2026-12-16T04:35:41.220Z | ship-pull-ignore-user-config | code_review | claude | sonnet | 0 | 104.7s | 1063741 | ok | medium |
| 2026-12-16T04:35:41.224Z | ship-pull-ignore-user-config | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 31.3s | 490917 | ok | - |
| 2026-12-16T04:35:41.228Z | ship-pull-ignore-user-config | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 44.0s | 699091 | ok | - |
| 2026-12-16T04:37:20.985Z | ship-pull-ignore-user-config | qa | claude | claude-haiku-5-5 | 0 | 99.0s | 1603393 | ok | medium |
| 2026-12-24T06:36:44.079Z | pr-refresh-existing-body | spec_review | codex | gpt-6-luna | 0 | 42.0s | 317230 | ok | high |
| 2026-12-24T06:46:47.353Z | pr-refresh-existing-body | plan | claude | sonnet | 0 | 55.3s | 990311 | ok | medium |
| 2026-12-24T06:50:21.865Z | pr-refresh-existing-body | implement | codex | gpt-6-luna | 0 | 212.3s | - | failed | high |
| 2026-12-24T07:35:16.990Z | pr-refresh-existing-body | implement | codex | gpt-6-luna | 0 | 261.1s | 2987337 | ok | high |
| 2026-12-24T07:35:47.698Z | pr-refresh-existing-body | implement | codex | gpt-6-luna | 0 | 29.0s | 3470232 | ok | high |
| 2026-12-24T07:38:23.935Z | pr-refresh-existing-body | code_review | codex | gpt-6-luna | 0 | 155.0s | - | ok | high |
| 2026-12-24T07:39:33.409Z | pr-refresh-existing-body | code_review | claude | sonnet | 0 | 69.4s | 920971 | ok | medium |
| 2026-12-24T07:39:33.413Z | pr-refresh-existing-body | code_review | claude:code-review-cold | claude-sonnet-5-5 | 0 | 21.7s | 537889 | ok | - |
| 2026-12-24T07:39:33.417Z | pr-refresh-existing-body | code_review | claude:code-review-anchored | claude-sonnet-5-5 | 0 | 27.9s | 426483 | ok | - |
| 2026-12-24T07:41:03.990Z | pr-refresh-existing-body | qa | claude | claude-haiku-5-5 | 0 | 89.5s | 1269272 | ok | medium |
| 2026-12-24T05:31:19.787Z | block-no-change-implement | spec_review | codex | gpt-6.2-sol | 0 | 285.1s | 3334718 | ok | high |
| 2026-12-24T05:34:39.696Z | block-no-change-implement | spec | claude | opus | 0 | 199.8s | 2589851 | ok | high |
| 2026-12-24T05:37:26.455Z | block-no-change-implement | spec_review | codex | gpt-6.2-sol | 1 | 166.6s | 5263601 | ok | high |
| 2026-12-24T05:41:41.580Z | block-no-change-implement | spec | claude | opus | 0 | 255.0s | 2151038 | ok | high |
| 2026-12-24T05:44:16.974Z | block-no-change-implement | spec_review | codex | gpt-6.2-sol | 2 | 155.3s | 7120067 | ok | high |
| 2026-12-24T05:50:31.098Z | block-no-change-implement | spec_review | codex | gpt-6.2-sol | 0 | 115.8s | 9286253 | ok | high |
| 2026-12-24T06:03:52.242Z | block-no-change-implement | plan | claude | opus | 0 | 541.7s | 14305150 | ok | high |
| 2026-12-24T06:24:52.415Z | block-no-change-implement | implement | codex | gpt-6.2-sol | 0 | 1256.2s | 15402503 | ok | high |
| 2026-12-24T06:29:13.002Z | block-no-change-implement | code_review | codex | gpt-6.2-sol | 0 | 258.9s | - | ok | high |
| 2026-12-24T06:47:48.638Z | block-no-change-implement | code_review | claude | opus | 0 | 1115.6s | 1780569 | ok | high |
| 2026-12-24T06:47:48.645Z | block-no-change-implement | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 338.2s | 4344511 | ok | - |
| 2026-12-24T06:47:48.655Z | block-no-change-implement | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 968.2s | 10625203 | ok | - |
| 2026-12-24T06:50:22.396Z | block-no-change-implement | implement | codex | gpt-6.2-sol | 1 | 151.6s | - | failed | high |
| 2026-12-24T06:50:27.217Z | block-no-change-implement | code_review | codex | gpt-6.2-sol | 1 | 2.8s | - | failed | high |
| 2026-12-24T07:36:20.031Z | block-no-change-implement | code_review | codex | gpt-6.2-sol | 1 | 311.1s | - | ok | high |
| 2026-12-24T07:46:16.741Z | block-no-change-implement | code_review | claude | opus | 1 | 596.7s | 2772563 | ok | high |
| 2026-12-24T07:46:16.746Z | block-no-change-implement | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 341.0s | 4444208 | ok | - |
| 2026-12-24T07:46:16.750Z | block-no-change-implement | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 431.0s | 3264059 | ok | - |
| 2026-12-24T07:52:56.061Z | block-no-change-implement | implement | codex | gpt-6.2-sol | 2 | 398.5s | 25727323 | ok | high |
| 2026-12-24T07:57:37.489Z | block-no-change-implement | code_review | codex | gpt-6.2-sol | 2 | 279.7s | - | ok | high |
| 2026-12-24T08:07:27.703Z | block-no-change-implement | code_review | claude | opus | 2 | 590.2s | 1619481 | ok | high |
| 2026-12-24T08:07:27.710Z | block-no-change-implement | code_review | claude:code-review-cold | claude-opus-5-5 | 2 | 316.9s | 5063438 | ok | - |
| 2026-12-24T08:07:27.715Z | block-no-change-implement | code_review | claude:code-review-anchored | claude-opus-5-5 | 2 | 500.0s | 3125166 | ok | - |
| 2026-12-24T15:56:43.917Z | block-no-change-implement | spec_review | codex | gpt-6.2-sol | 0 | 173.2s | 1341600 | ok | high |
| 2026-12-24T15:59:06.198Z | block-no-change-implement | spec_review | codex | gpt-6.2-sol | 1 | 121.7s | 2622866 | ok | high |
| 2026-12-24T16:00:52.978Z | block-no-change-implement | spec_review | codex | gpt-6.2-sol | 2 | 81.4s | 4051795 | ok | high |
| 2026-12-24T16:13:06.117Z | block-no-change-implement | plan | claude | opus | 0 | 215.4s | 4218836 | ok | high |
| 2026-12-24T16:20:34.169Z | block-no-change-implement | implement | codex | gpt-6.2-sol | 0 | 444.9s | 34666491 | ok | high |
| 2026-12-24T16:24:34.002Z | block-no-change-implement | code_review | codex | gpt-6.2-sol | 0 | 238.2s | - | ok | high |
| 2026-12-24T16:37:19.429Z | block-no-change-implement | code_review | claude | opus | 0 | 765.4s | 2518621 | ok | high |
| 2026-12-24T16:37:19.437Z | block-no-change-implement | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 472.7s | 7536478 | ok | - |
| 2026-12-24T16:37:19.445Z | block-no-change-implement | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 588.2s | 11254390 | ok | - |
| 2026-12-24T16:38:50.577Z | block-no-change-implement | qa | claude | claude-haiku-5-5 | 0 | 90.4s | 1295671 | ok | medium |
| 2026-12-29T02:20:47.197Z | test-only-review-findings | spec_review | codex | gpt-6-luna | 0 | 77.2s | 585022 | ok | high |
| 2026-12-29T02:20:48.476Z | test-only-review-findings | plan | claude | opus | 0 | 1.3s | - | failed | medium |
| 2026-12-29T02:25:18.517Z | test-only-review-findings | plan | claude | opus | 0 | 208.2s | 2263061 | ok | medium |
| 2026-12-29T03:03:08.768Z | test-only-review-findings | implement | codex | gpt-6-luna | 0 | 2265.7s | 23624696 | ok | high |
| 2026-12-29T03:09:24.099Z | test-only-review-findings | implement | codex | gpt-6-luna | 0 | 367.8s | - | failed | high |
| 2026-12-29T03:09:31.902Z | test-only-review-findings | code_review | codex | gpt-6-luna | 0 | 2.1s | - | failed | high |
| 2026-12-29T03:14:39.433Z | test-only-review-findings | code_review | codex | gpt-6-luna | 0 | 57.0s | - | ok | high |
| 2026-12-29T03:20:26.229Z | test-only-review-findings | code_review | claude | opus | 0 | 346.7s | 1182164 | ok | medium |
| 2026-12-29T03:20:26.235Z | test-only-review-findings | code_review | claude:code-review-cold | claude-opus-5-6 | 0 | 109.1s | 673961 | ok | - |
| 2026-12-29T03:25:23.370Z | test-only-review-findings | implement | codex | gpt-6-luna | 1 | 294.5s | 29199868 | ok | high |
| 2026-12-29T03:25:55.995Z | test-only-review-findings | code_review | codex | gpt-6-luna | 1 | 26.6s | - | ok | high |
| 2026-12-29T03:33:54.942Z | test-only-review-findings | code_review | claude | opus | 1 | 478.9s | 3318102 | ok | medium |
| 2026-12-29T03:33:54.945Z | test-only-review-findings | code_review | claude:code-review-cold | claude-opus-5-6 | 1 | 64.4s | 416798 | ok | - |
| 2026-12-29T03:36:23.572Z | test-only-review-findings | qa | claude | claude-haiku-5-5 | 0 | 146.8s | 999196 | ok | medium |
| 2026-12-29T03:36:31.423Z | test-only-review-findings | qa_fixup | claude | claude-haiku-5-5 | - | 6.0s | 296262 | ok | medium |
| 2026-12-29T01:58:58.324Z | codex-failure-reason | spec_review | codex | gpt-6.2-sol | 0 | 225.2s | 2509414 | ok | high |
| 2026-12-29T02:01:03.713Z | codex-failure-reason | spec | claude | opus | 0 | 125.2s | 1787174 | ok | high |
| 2026-12-29T02:02:53.985Z | codex-failure-reason | spec_review | codex | gpt-6.2-sol | 1 | 110.1s | 3923187 | ok | high |
| 2026-12-29T02:04:25.727Z | codex-failure-reason | spec | claude | opus | 0 | 91.6s | 1156019 | ok | high |
| 2026-12-29T02:05:32.980Z | codex-failure-reason | spec_review | codex | gpt-6.2-sol | 2 | 67.1s | 5168822 | ok | high |
| 2026-12-29T02:14:55.326Z | codex-failure-reason | plan | claude | opus | 0 | 496.9s | 8686757 | ok | high |
| 2026-12-29T02:28:22.948Z | codex-failure-reason | implement | codex | gpt-6.2-sol | 0 | 804.5s | 6873702 | ok | high |
| 2026-12-29T02:31:52.240Z | codex-failure-reason | code_review | codex | gpt-6.2-sol | 0 | 207.9s | - | ok | high |
| 2026-12-29T02:40:22.162Z | codex-failure-reason | code_review | claude | opus | 0 | 509.9s | 1565504 | ok | high |
| 2026-12-29T02:40:22.170Z | codex-failure-reason | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 329.0s | 5193824 | ok | - |
| 2026-12-29T02:40:22.176Z | codex-failure-reason | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 396.4s | 6043282 | ok | - |
| 2026-12-29T02:47:18.815Z | codex-failure-reason | implement | codex | gpt-6.2-sol | 1 | 415.8s | 15292760 | ok | high |
| 2026-12-29T02:50:27.132Z | codex-failure-reason | code_review | codex | gpt-6.2-sol | 1 | 186.8s | - | ok | high |
| 2026-12-29T02:59:27.737Z | codex-failure-reason | code_review | claude | opus | 1 | 540.6s | 1884811 | ok | high |
| 2026-12-29T02:59:27.747Z | codex-failure-reason | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 311.0s | 4833976 | ok | - |
| 2026-12-29T02:59:27.754Z | codex-failure-reason | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 419.8s | 5786131 | ok | - |
| 2026-12-29T03:06:11.913Z | codex-failure-reason | implement | codex | gpt-6.2-sol | 2 | 403.3s | 22641627 | ok | high |
| 2026-12-29T03:09:17.640Z | codex-failure-reason | code_review | codex | gpt-6.2-sol | 2 | 184.0s | - | failed | high |
| 2026-12-29T03:17:06.110Z | codex-failure-reason | code_review | codex | gpt-6.2-sol | 2 | 286.9s | - | ok | high |
| 2026-12-29T03:27:16.262Z | codex-failure-reason | code_review | claude | opus | 2 | 610.1s | 1871585 | ok | high |
| 2026-12-29T03:27:16.271Z | codex-failure-reason | code_review | claude:code-review-anchored | claude-opus-5-5 | 2 | 340.5s | 5201637 | ok | - |
| 2026-12-29T03:27:16.278Z | codex-failure-reason | code_review | claude:code-review-cold | claude-opus-5-5 | 2 | 497.3s | 7167859 | ok | - |
| 2026-12-29T15:53:03.757Z | codex-failure-reason | implement | codex | gpt-6.2-sol | 3 | 313.8s | 32991483 | ok | high |
| 2026-12-29T15:57:15.319Z | codex-failure-reason | code_review | codex | gpt-6.2-sol | 3 | 250.0s | - | ok | high |
| 2026-12-29T16:08:00.734Z | codex-failure-reason | code_review | claude | opus | 3 | 645.4s | 1926803 | ok | high |
| 2026-12-29T16:08:00.742Z | codex-failure-reason | code_review | claude:code-review-anchored | claude-opus-5-5 | 3 | 290.0s | 4225619 | ok | - |
| 2026-12-29T16:08:00.748Z | codex-failure-reason | code_review | claude:code-review-cold | claude-opus-5-5 | 3 | 528.7s | 6194338 | ok | - |
| 2026-12-29T16:25:01.041Z | codex-failure-reason | implement | codex | gpt-6.2-sol | 4 | 735.6s | 56033585 | ok | high |
| 2026-12-29T16:28:44.089Z | codex-failure-reason | code_review | codex | gpt-6.2-sol | 4 | 221.4s | - | ok | high |
| 2026-12-29T16:37:24.751Z | codex-failure-reason | code_review | claude | opus | 4 | 520.6s | 1875825 | ok | high |
| 2026-12-29T16:37:24.759Z | codex-failure-reason | code_review | claude:code-review-anchored | claude-opus-5-5 | 4 | 314.8s | 2931168 | ok | - |
| 2026-12-29T16:37:24.765Z | codex-failure-reason | code_review | claude:code-review-cold | claude-opus-5-5 | 4 | 382.2s | 4746676 | ok | - |
| 2026-12-29T16:39:19.579Z | codex-failure-reason | qa | claude | claude-haiku-5-5 | 0 | 114.0s | 1606176 | ok | medium |
| 2026-12-29T23:32:33.854Z | exempt-node-modules-link-implement | spec_review | codex | gpt-6.2-sol | 0 | 163.0s | 1639947 | ok | high |
| 2026-12-29T23:35:58.668Z | exempt-node-modules-link-implement | spec | claude | opus | 0 | 204.7s | 1926376 | ok | high |
| 2026-12-29T23:37:40.090Z | exempt-node-modules-link-implement | spec_review | codex | gpt-6.2-sol | 1 | 101.3s | 2725164 | ok | high |
| 2026-12-29T23:39:19.802Z | exempt-node-modules-link-implement | spec | claude | opus | 0 | 99.6s | 1877177 | ok | high |
| 2026-12-29T23:41:10.972Z | exempt-node-modules-link-implement | spec_review | codex | gpt-6.2-sol | 2 | 111.1s | 4218846 | ok | high |
| 2026-12-29T23:44:17.179Z | exempt-node-modules-link-implement | spec_review | codex | gpt-6.2-sol | 0 | 59.1s | 5463645 | ok | high |
| 2026-12-29T23:49:19.637Z | exempt-node-modules-link-implement | plan | claude | opus | 0 | 290.1s | 6902267 | ok | high |
| 2026-12-29T23:58:25.416Z | exempt-node-modules-link-implement | implement | codex | gpt-6.2-sol | 0 | 543.4s | 6000871 | ok | high |
| 2026-12-30T00:01:51.358Z | exempt-node-modules-link-implement | code_review | codex | gpt-6.2-sol | 0 | 204.5s | - | ok | high |
| 2026-12-30T00:09:51.696Z | exempt-node-modules-link-implement | code_review | claude | opus | 0 | 480.3s | 1900484 | ok | high |
| 2026-12-30T00:09:51.701Z | exempt-node-modules-link-implement | code_review | claude:code-review-cold | claude-opus-5-5 | 0 | 175.8s | 3280953 | ok | - |
| 2026-12-30T00:09:51.706Z | exempt-node-modules-link-implement | code_review | claude:code-review-anchored | claude-opus-5-5 | 0 | 326.5s | 6686133 | ok | - |
| 2026-12-30T00:15:25.278Z | exempt-node-modules-link-implement | implement | codex | gpt-6.2-sol | 1 | 332.7s | 11705454 | ok | high |
| 2026-12-30T00:18:11.623Z | exempt-node-modules-link-implement | code_review | codex | gpt-6.2-sol | 1 | 164.9s | - | ok | high |
| 2026-12-30T00:23:36.772Z | exempt-node-modules-link-implement | code_review | claude | opus | 1 | 325.1s | 1434142 | ok | high |
| 2026-12-30T00:23:36.778Z | exempt-node-modules-link-implement | code_review | claude:code-review-anchored | claude-opus-5-5 | 1 | 144.8s | 2702526 | ok | - |
| 2026-12-30T00:23:36.784Z | exempt-node-modules-link-implement | code_review | claude:code-review-cold | claude-opus-5-5 | 1 | 230.9s | 4850376 | ok | - |
| 2026-12-30T00:46:38.853Z | exempt-node-modules-link-implement | qa | claude | claude-haiku-5-5 | 0 | 99.6s | 1160661 | ok | medium |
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
