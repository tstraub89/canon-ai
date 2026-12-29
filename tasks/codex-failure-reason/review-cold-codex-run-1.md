<!-- round=1 reviewed_sha=5122dc7a4eb390106f89297383249d04b6fb6c48 scope=full base=main reason="Round 1 (initial review)" -->

The 198 focused tests, lint, type checks, template sync, and docs-reference checks passed. Separate fake-CLI reproductions showed two recovery paths that re-block after the usage limit clears and one failed retry that still records only a generic exit reason.

Full review comments:

- [P2] Snapshot counters before interactive spec review too — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/src/orchestrator/phases/spec-review.ts:130-132
  An interactive `spec_review` can still invoke a headless one-shot retry, but `!interactive` leaves that retry without a phase-entry snapshot. In a two-task bundle at 2 of 3 review rounds, I reproduced a retry that recorded `changes_requested` for one task and then hit the usage limit. Canon parked both tasks but left that member at 3, so the printed recovery command hit the cap before launching Codex. Capture the snapshot whenever Codex can run the retry, regardless of how the first call was launched. See [AGENTS.md:72](AGENTS.md#L72).

- [P2] Preserve the reroute baseline across a usage-limit stop — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/src/orchestrator/phases/implement.ts:409-411
  If Codex commits the required Affected File changes during a reroute and hits the limit before finishing validation or the handoff, the park discards the original `preSessionHead`. I reproduced the printed command resuming the same Codex session, completing implement, and then blocking with “This reroute changed no Affected Files” because the gate measured from the newer HEAD. Preserve the baseline for this usage-limit continuation so the gate counts the interrupted attempt’s commits without counting commits from earlier reroutes. See [AGENTS.md:72](AGENTS.md#L72).

- [P2] Record Codex’s error when a spec-review retry fails — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/src/orchestrator/main.ts:4618-4623
  When the initial `spec_review` exits 0 without a verdict and the headless retry exits 1 with an ordinary Codex error, `stopIncompletePhase` receives the retry message but discards it because the phase is not `implement`. I reproduced an authentication error appearing in the runner warning while the recorded exit reason was only `process.exit code=2`. Include the retry message in the exit reason without changing how the retry is routed, as required by the [task spec](tasks/codex-failure-reason/spec.md#L26).