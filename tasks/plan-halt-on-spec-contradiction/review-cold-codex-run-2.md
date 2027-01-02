<!-- round=2 reviewed_sha=bb8ab3ff4aab632b570e1393d720a0ad6b3e540e scope=full base=main reason="delicate" -->

The stop can offer implementation with an untouched plan scaffold, miss real spec problems, or reject a valid reroute approval. Type checking and template synchronization passed; the full test suite was not run.

Full review comments:

- [P2] Withhold continue commands for untouched plan scaffolds — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/main.ts:4696-4697
  When the planner marks `plan blocked` without writing `plan.md`, the new recovery path can offer `canon task phase <id> plan done` even though no plan exists beyond the scaffold. `canon task new` substitutes `[TASK-ID]`, but `checkPhaseGate` only checks for that literal marker; I confirmed it accepts the rendered scaffold. Use scaffold-aware validation for both the recovery hint and `plan done`, and test the rendered artifact rather than the raw template ([AGENTS.md:48](AGENTS.md#L48)).

- [P2] Treat fence-looking lines inside code blocks as literal text — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/validation.ts:294-302
  A backtick fence followed by a same-length marker with an info string inside the example increments `depth`, so the real closing fence leaves the scanner stuck inside code. This can hide a subsequent `Spec Problems` heading or reject a valid reroute approval. I confirmed that the base parser accepts an `Amendment Review` after a fenced example containing literal backtick and tilde fence openers, while the new parser reports that the review heading is missing. Close the actual fence without counting literal info-string lines as nested openings ([AGENTS.md:48](AGENTS.md#L48)).

- [P2] Detect Spec Problems headings with trailing HTML comments — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/validation.ts:366-369
  A planner can write `## Spec Problems <!-- feasibility finding -->` followed by a real problem entry. The scanner strips the comment from the visible text, but the heading matcher still uses the raw line, so it misses the section. If the planner leaves `plan` in progress, evidence recovery can then advance the run to implementation. Match against the comment-stripped heading text while still ignoring headings entirely inside comments ([AGENTS.md:48](AGENTS.md#L48)).

- [P2] Update the architecture guide's plan failure routing — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/docs/pipeline-orchestrator.md:572-572
  `docs/architecture.md:173–175` still categorizes non-zero plan exits as agent-session failures and tells operators to fix the agent failure and retry. A Codex or agy planner that returns non-zero after explicitly blocking now takes the spec-problem route instead. Update the architecture guide to distinguish returned plan blocks from agent failures and point to the spec-recovery options ([AGENTS.md:47](AGENTS.md#L47)).

- [P3] Print plan-stop paths that resolve from the caller's checkout — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/main.ts:4661-4664
  When `canon run` is invoked from the managed task worktree, the stop prints `.canon/worktrees/<id>/tasks/<id>/spec.md` relative to the supervising checkout, not the caller's directory. I confirmed that the printed path does not exist from the worktree even though the intended file does. Print absolute paths in the stop and escalation so operators can open the right files from either checkout.

- [P3] End Spec Problems at an underlined sibling heading — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/validation.ts:370-374
  If `## Spec Problems` contains only `None.` and the next section uses a valid underlined level-two heading such as `Steps` followed by `-----`, the scanner treats the implementation steps as problem entries and blocks the run. Recognize underlined headings when finding the section boundary.