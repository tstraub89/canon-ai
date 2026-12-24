# Spec Review: block-no-change-implement

> Reviewer: Codex | Spec: `tasks/block-no-change-implement/spec.md`

## Shape Check

1. **Blocking. The stateless review-entry check can reject work that passed implement in the same run.** The claim at `spec.md:45` and AC-24 fails when a reroute intentionally restores the only changed Affected File to its base contents. The reroute session's HEAD-to-HEAD diff contains the file, so the implement gate passes under `spec.md:59`. The branch's three-dot diff is empty and the tree is clean, so the proposed review-entry gate then blocks. I reproduced both results with the current Git helpers at `src/orchestrator/git.ts:628` and `src/orchestrator/git.ts:634`. The main loop already knows whether it just dispatched and routed implement in this invocation (`src/orchestrator/main.ts:5245` and `src/orchestrator/main.ts:5271`). Revisit the decision to recheck those in-process transitions, and specify how a later invocation should handle the same legitimate revert after a stepped implement. Add the revert case to AC-24.

## Feasibility Check

- [x] Affected files exist and contain what the spec assumes, apart from the explicitly new test file
- [ ] Proposed patterns are consistent with existing conventions
- [ ] No conflicts with existing functionality

## Issues Found

### Correctness Issues

2. **Blocking. The new gate can undo a documented `reset-code-review` recovery.** The reset command marks implement done and zeroes both counters used by the revision exemption, without setting implement's operator-accept flag (`src/task/index.ts:1182`, `src/orchestrator/phases/implement.ts:22`). Starting with a loop-capped, handoff-only task that has no accepted-at-HEAD marker, reset succeeds and the next run derives `code_review`. The new check would block implement again because its change set contains no Affected File. The documented command advances directly to review with the implementation as it stands (`docs/pipeline-orchestrator.md:514`). Define whether the reset still reaches review and test the state produced by the real reset command through main dispatch. The existing reset pre-flight test calls the phase handler directly and bypasses the proposed check (`tests/recovery-hints.test.ts:982`).

### Missing Edge Cases

3. **Blocking. Review entry can block a non-worktree task using the wrong checkout.** For a `worktree: false` task with an Affected File committed on its task branch, running from a clean base checkout gives the proposed review-entry check the base's empty diff. `getActiveCwd` returns the main checkout (`src/orchestrator/worktree.ts:40`), the Git helper compares to the current `HEAD` (`src/orchestrator/git.ts:628`), and the existing review branch check is a warning that runs later (`src/orchestrator/phases/code-review.ts:308`, `src/orchestrator/git.ts:510`). The new check would mark implement blocked and clear the session even though the recorded task branch has the required work. Define the branch mismatch behavior before the gate mutates task state. Test a clean base checkout with a recorded task branch that contains an Affected File change.

### Type Safety / Interface Gaps

None.

## Verification

Used a temporary Git history to verify the session diff and the branch diff for a reroute that restores the base file. The session diff contained the Affected File, the branch diff was empty, and the working tree was clean. The same fixture confirmed that a base checkout's empty diff can coexist with an Affected File change on the recorded branch. Ran the real reset command against a temporary status file and confirmed that it produced code-review entry with both gate exemptions false. The proposed gate's outcomes were traced from the revised spec and current code.

## Verdict

- [ ] **Approved** — spec is implementable as written
- [ ] **Approved with nits** — implementable, but noting observations for plan phase
- [x] **Changes requested** — spec must be revised before plan phase
