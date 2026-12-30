<!-- round=1 reviewed_sha=b9acc68e0e8170af16229752e907cc3a0c5f32e0 scope=full base=main reason="Round 1 (initial review)" -->

The full suite has one regression: the reset-and-rerun test passes on the merge base but fails after the anchored lens dispatch changes. Reproduced failure paths also show that canon can advance on stale artifacts or block a bundle rerun before review restarts.

Full review comments:

- [P1] Update the recovery test stub for anchored review — /Users/tstraub/canon-ai/.canon/worktrees/per-role-providers/src/orchestrator/phases/code-review.ts:665-669
  The anchored lens now calls `backend.run()`, but the reset-and-rerun fixture in `tests/recovery-hints.test.ts:1043–1051` returns the anchored findings only from `coldReview()`. After the reset, the stub returns exit 0 with no text, so both lens attempts fail and the recovery test exits 1 instead of 0. The test passes on the merge base. Have the fixture return a valid anchored response from `run()` in lens mode and keep the foreman assertion separate.

- [P1] Stop failed author and QA runs before reusing old artifacts — /Users/tstraub/canon-ai/.canon/worktrees/per-role-providers/src/orchestrator/main.ts:4659-4664
  With Codex or Gemini now eligible for `author` and `qa`, an ordinary non-zero exit reaches evidence recovery rather than throwing as Claude did. If a reopened spec phase still has its pre-revision `spec.md`, or a rerouted task still has its pre-reroute `done.md`, canon marks the phase done even when the agent failed before editing anything. Both transitions reproduced with a simulated Codex exit 7. Park incomplete failed runs before evidence recovery, or require evidence written by the current attempt. [AGENTS.md:48](AGENTS.md#L48)

- [P2] Check the whole bundle after a foreman retry crashes — /Users/tstraub/canon-ai/.canon/worktrees/per-role-providers/src/orchestrator/main.ts:4437-4438
  The crash check looks only at the task that triggered the retry. If the retry marks task A done and then exits non-zero while task B is still incomplete, canon reports retry success and goes on to read B's artifact. A fake Codex retry reproduced this: B's prior `changes_requested` verdict was accepted and sent the bundle back to implementation. Use the same all-members completion check as the initial foreman path. [AGENTS.md:48](AGENTS.md#L48)

- [P2] Restore review counters when a partial bundle round is discarded — /Users/tstraub/canon-ai/.canon/worktrees/per-role-providers/src/orchestrator/main.ts:4642-4649
  If the foreman records `changes_requested` for one member and crashes before finishing the others, the park reopens every member but leaves the completed member's incremented counters intact. With a cap of 2 and both members entering round 2 at count 1, the printed rerun hits the cap before any lens starts because one member is already at count 2. Restore the phase-entry verdict and counters when discarding a partial bundle round. [AGENTS.md:48](AGENTS.md#L48)

- [P2] Explain the force requirement in the new review recovery hints — /Users/tstraub/canon-ai/.canon/worktrees/per-role-providers/src/orchestrator/main.ts:4634-4641
  For a delicate task with full-send already enabled, the crashed-foreman hint prints a plain `canon run <ids>` command that startup rejects without `--force` (`main.ts:5153–5156`). The pinned-HEAD park has the same problem in `phases/code-review.ts:679–682`. Reuse the state-aware guidance from the usage-limit path so both hints explain the force requirement and its effect on validation. [AGENTS.md:48](AGENTS.md#L48)

- [P2] Update the remaining provider and role contract references — /Users/tstraub/canon-ai/.canon/worktrees/per-role-providers/docs/pipeline-orchestrator.md:273-282
  `docs/product-context.md:35–51,95–96` and `docs/architecture.md:63–99` still list only three provider values and describe Claude as required for planning, review, and QA. `docs/patterns.md:42,164` also describes backend config checks by preset, and `docs/decisions.md:447` says the Claude implement and spec-review pins apply only to the `claude` preset. These statements give the wrong setup and model instructions for zero-Claude presets and role overrides. Point the affected references to the effective-role contract and describe the default mappings as defaults. [AGENTS.md:47](AGENTS.md#L47)