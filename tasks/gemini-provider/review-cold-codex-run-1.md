<!-- round=1 reviewed_sha=aeca0b7ede22924ca294304bc0ac036cdd3d3f23 scope=full base=main reason="Round 1 (initial review)" -->

The Gemini provider can send resume-only instructions to a fresh session, and its cold-review prompt can expose task artifacts or fail to launch on large diffs. Static checks and the fresh build passed; with a canonical temporary path, the full suite had one failure that also reproduced on the base commit.

Full review comments:

- [P2] Exclude task artifacts from the cold-Gemini diff — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/prompts/index.ts:646-652
  When a task is rerouted after QA has committed its artifacts, the pinned range can contain `tasks/<id>/handoff.md`, `review.md`, and other task context. The prompt lists those paths and tells agy to run an unrestricted `git diff`, so following the prescribed command exposes the very context the cold lens is supposed to avoid. Exclude `tasks/` from both the injected file list and the diff command, as required by the spec-blind review contract (`tasks/gemini-provider/spec.md:214–216`).

- [P2] Use fresh prompts when interactive agy opens a fresh session — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/agents/agy.ts:69-77
  Running `canon run <id> -I` with a stored agy implementer session can select the resumed reroute prompt, which drops startup guidance. The adapter also logs that it is resuming, but its interactive command never passes the conversation ID, so agy opens without the context the prompt assumes. If interactive session selection stays with the operator, treat the launch as fresh before selecting the phase prompt (`AGENTS.md:72`).

- [P2] Bound the changed-file list passed to agy — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/agents/agy.ts:132-133
  The cold-review prompt embeds every changed path in one `-p` argument. On Linux with 4 KiB pages, a range whose rendered path list exceeds the roughly 128 KiB per-argument limit fails to spawn agy with `E2BIG`; for example, 1,500 paths of about 125 bytes each exceed it. That parks the mandatory cold lens, and rerunning the same range cannot help. Cap the inline list by bytes and tell agy how to retrieve the complete list from the pinned range.

- [P2] Include Gemini in the provider-switch instructions — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/docs/pipeline-orchestrator.md:269-271
  The Provider Selection section lists Gemini as a valid provider, but the adjacent instructions for switching an existing task still name only `claude` and `mixed`. An operator migrating a task is not shown the supported `canon task set <id> provider gemini` command. Update the switch instructions and their adopter mirror to match the accepted values (`AGENTS.md:71`).

- [P3] Record metrics for the one-shot agy retry — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/agents/agy.ts:114-118
  When an unfinished Gemini implementation triggers the one-shot retry, `retryAgentForPhase()` calls the backend without `metricsContext`, so the retry emits no metrics row. A successful retry therefore leaves only the failed first attempt in the log and omits the retry’s duration and tokens. Pass task and phase context to the retry and assert both rows in the existing retry test (`tasks/gemini-provider/spec.md:198`).