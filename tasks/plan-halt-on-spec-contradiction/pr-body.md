## Summary

- When the planner finds that the spec can't be followed as written, the run now stops before implement. The planner still writes the full plan and records each problem in a `Spec Problems` section. The stop covers a contradiction, a needed file missing from Affected Files, or a knowingly wrong result for a named input. Canon parks every task in the run at plan `blocked`, records an escalation and exits 2.
- The stop is printed with the plan and spec paths for each task and the ways forward: fix the spec and replan, fix the spec and re-review (first pass only), or continue as planned after a `Human` row is recorded. Continue is offered only when every task's plan passes the plan gate.
- A planner-set `blocked` is no longer overwritten by evidence recovery. An untouched `canon task new` plan is recognized as unfilled, and `reset-spec-review` returns a blocked plan to pending.
- The plan has a `Judgment Calls` section. QA lists those rows next to the spec's `Author` rows in `done.md` and in the PR body.
- Fast-tier runs (XS, not delicate) keep their existing behavior, and the combined spec-and-plan prompt is unchanged.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

<!--
Anything reviewers should know that isn't obvious from the diff — behavior
changes that don't show up in tests, follow-up tasks already filed, risk
callouts, manual verification steps run. Optional.
-->

- Judgment call: full-send no longer skips the plan check. A plan-found problem stops a full-send run too, and `full_send` stays on, because continuing would knowingly build the wrong thing.
- A delicate task with full-send on gets the existing `--force` note in the stop text.
- Judgment call: a re-review after a first-pass spec fix is optional. A plain rerun only replans, which skips spec review. A larger spec edit can therefore go unreviewed if the short path is chosen.
- Judgment call: no re-review is offered for a fix made during a reroute. The replan and code review still check the change.
- Judgment call: choices the spec leaves open are recorded in the plan and shown at QA, without a stop. Reviewers see them late, not before implement.
- Judgment call: a session that fails but has written a `blocked` plan, or a `done` plan with a problem section, stops as a spec problem. A half-written plan after a failed exit is still treated as an agent failure.
- Judgment call: the status command, backed up by the plan section, is how a stop is detected. Status alone would miss a planner that skipped the command.
- Judgment call: `reset-spec-review` clears a `blocked` plan to pending, rather than a separate `canon task phase <id> plan pending` step that could be half-run.
- Judgment call: the planner writes the full plan before stopping, so the human can continue without another planning session.
- Judgment call: continuing anyway uses the existing `canon task phase <id> plan done` and writes no audit record. The decision is recorded in the spec instead.
- Judgment call: one problem in a bundle stops every task in the run, because they share a branch and must stay at the same phase.
- Judgment call: the stop prints paths to the plan, not the problem text, so the escalation doesn't need to parse free text.
- Judgment call made during planning: the fence and comment scan is one helper shared by the stop and the plan gate, so they agree on what counts as a heading.
- Judgment call made during planning: the stop's paths are relative to the main checkout, and absolute only when outside it, because `status.json` is committed.
- Judgment call made during planning: two fast-tier goldens were recorded before any prompt edit, so they keep guarding that prompt after this change.
- Judgment call made during planning: the canon-spec skill's two "no interrupts" sentences were corrected too, since they are wrong once the plan can stop a full-send run.
- Docs: `docs/architecture.md` and `docs/patterns.md` now say that a plan session returning a non-zero exit takes the plan stop when it leaves an explicit block or a done plan with a problem section.
- Fixed after QA, before merge: an amendment that overrides older text is no longer described as a contradiction, the reroute prompt skips exempt tasks, a blank `plan.md` counts as unfilled, and a `Spec Problems` heading with a trailing HTML comment is detected.
- The live-agent run of the spec's Human Test Plan hasn't been done yet. The unit and routing tests cover the stop, the reset and the continue commands with a fake agent.
