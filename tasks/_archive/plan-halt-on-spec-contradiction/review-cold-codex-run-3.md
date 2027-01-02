<!-- round=3 reviewed_sha=97914a93f9300b28cb9d18daeaa20795d0c8312d scope=full base=main reason="delicate" -->

The new gate can let implementation start despite a reported problem or without a usable plan, and it can also mistake a pristine scaffold for a planner finding. Type checking and template sync passed; targeted probes confirmed the routing, parser, and path failures.

Full review comments:

- [P2] Require fresh evidence before clearing a status-only plan block — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/main.ts:4311-4312
  If a planner marks a populated plan `blocked` without writing a `Spec Problems` section, a plain rerun resets the status to `in_progress`. If the new session exits successfully without touching the plan or marking it done, evidence recovery advances the unchanged plan to implementation. Require fresh plan evidence or an explicit `plan done` after a status-only stop so the replan path cannot silently clear it. [AGENTS.md:48](AGENTS.md#L48)

- [P2] Don't treat fence examples as nested Markdown fences — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/validation.ts:295-302
  Inside a fenced Markdown example, a line with the same backtick delimiter followed by `ts` or `js` is literal content, not a nested opener. Incrementing `depth` for those lines keeps the scanner inside the fence after the real close. A subsequent `## Spec Problems` is then missed, allowing a clean session that skipped `plan blocked` to advance to implementation. The shared scanner can also hide a valid reroute heading from the phase gate. [AGENTS.md:48](AGENTS.md#L48)

- [P2] Reject blank plans before offering the continue command — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/validation.ts:960-961
  If a planner marks its phase `blocked` after creating an empty or whitespace-only `plan.md`, the first-pass phase gate accepts the file because it exists and does not match the scaffold. The stop then offers `canon task phase <id> plan done`, which lets the next run enter implementation with no plan. Reject blank content in the shared plan check so both the hint and the command require a populated plan. [AGENTS.md:48](AGENTS.md#L48)

- [P2] Print plan-stop paths that work from a task worktree — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/main.ts:4663-4666
  When `canon run` is launched from a managed task worktree, the stop prints paths relative to the supervising checkout, such as `.canon/worktrees/<id>/tasks/<id>/spec.md`. Those paths do not resolve from the caller's directory, so the operator cannot open the amendment using the printed recovery instructions. Use absolute paths outside the supervising checkout, or explicitly state the base directory. [AGENTS.md:48](AGENTS.md#L48)

- [P2] Update the architecture guide's plan failure routing — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/docs/pipeline-orchestrator.md:572-572
  [The architecture guide](docs/architecture.md#L175) still says a non-zero planner exit is handled as an agent-session failure and tells operators to fix the agent failure and rerun. This patch instead reports a spec problem when a backend returns non-zero after setting `plan blocked`, or after marking a plan with a problem entry `done`. Update the guide to distinguish returned exits from thrown failures and point operators to the spec recovery path. [AGENTS.md:47](AGENTS.md#L47)

- [P3] Ignore scaffold instructions when scanning for spec problems — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/main.ts:4693-4694
  If an adopter's plan template contains `## Spec Problems` with guidance such as “List any problems here,” a clean planner session that leaves the scaffold untouched triggers a false spec-problem stop. `runPlanPhase` correctly resets the pristine plan to `pending`, but routing scans the same template and blocks it again. Skip section detection on pristine scaffolds while still honoring an explicit `blocked` status.