<!-- round=3 reviewed_sha=33e432efa13d63c8ca5aae4ab43b87e59ff9cf50 scope=full base=main reason="delicate" -->

The new routing can park a completed worktree bundle or retry a call that already reported a usage limit. All 211 focused tests passed, along with lint, type-check, template sync, docs references, and a fresh build comparison; separate fake-CLI runs reproduced the routing failures.

Full review comments:

- [P2] Check completion in the shared task worktree — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/src/orchestrator/phases/implement.ts:63-67
  When a secondary bundle member’s handoff lists only a new file in the leader’s worktree, `worktreePath(taskId)` points at a directory that does not exist and the evidence check falls back to the supervising checkout. A fake-CLI run marked both members `done` with valid handoffs before reporting a limit, but the new completion gate blocked both instead of continuing to code review. Resolve the owning checkout before checking file existence, ignores, and deletions, as required by [docs/patterns.md:160–164](docs/patterns.md#L160-L164).

- [P2] Classify usage limits before truncating the diagnostic — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/src/orchestrator/agents/codex.ts:40-45
  If Codex puts a recognized usage-limit phrase after a long error prefix, the tracker truncates it before `codexUsageLimit()` can see it. In a fake-CLI implement run with the plan-limit phrase after character 500, Canon made a second Codex call instead of parking after the first. Match the selected, normalized event message before applying the 500-character display limit.

- [P2] Clarify that interactive recovery starts a fresh Codex session — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/.claude/skills/canon-pipeline/recovery.md:30-30
  The recovery instructions describe `--interactive` as a re-run of the same Codex session, but `runCodex()` launches plain `codex -m …` in that mode and never passes the stored ID. The reroute test confirms that invocation. Distinguish resuming the stored conversation in a headless run from continuing work in the same checkout interactively, and update the operator docs and mirrors together ([AGENTS.md:71](AGENTS.md#L71)).

- [P3] Keep the first Codex diagnostic when the retry throws — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/src/orchestrator/main.ts:4490-4492
  If the first implement call reports a non-limit error and the retry is killed before emitting a failure event, the retry throws past `stopIncompletePhase()`. I reproduced an escalation and exit marker that contained only `SIGTERM`, dropping the first call’s diagnostic. Preserve the retry’s transport cause and fall back to the first Codex message when the retry supplied none, as required by [AC-5](tasks/codex-failure-reason/spec.md#L81).