# Spec Review: per-role-providers

> Reviewer: Codex | Spec: `tasks/per-role-providers/spec.md`

## Shape Check

No concerns.

## Feasibility Check

- [x] Affected files exist and contain what the spec assumes
- [x] Proposed patterns are consistent with existing conventions
- [x] No blocking conflicts with existing functionality

The manifest linter reported no issues and all 81 listed paths exist. Three focused tests passed on the current checkout, covering clean-exit review recovery and the two Claude bookkeeping resume-miss cases.

## Issues Found

### Correctness Issues

None.

### Missing Edge Cases

None.

### Type Safety / Interface Gaps

None.

### Non-blocking Notes for Plan

- AC-13 uses “parks” for the bookkeeping retry's `no_session` outcome. I read “today's `no_session` outcome” as preserving the existing exit-2 stop with no agent launch, no `blocked` status write, and no new escalation. Keep the durable park and reviewer-session clear for the unfinished nonzero foreman or retry exits specified separately. `tasks/per-role-providers/spec.md:93`, `tasks/per-role-providers/spec.md:97`, `tasks/per-role-providers/spec.md:149`, `src/orchestrator/main.ts:4373`, `src/orchestrator/main.ts:4458`, `src/orchestrator/main.ts:4615`, `tests/run-task-code-review.test.ts:2721`.

## Verdict

- [ ] **Approved** — spec is implementable as written
- [x] **Approved with nits** — implementable, but noting observations for plan phase
- [ ] **Changes requested** — spec must be revised before plan phase
