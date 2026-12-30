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

## Amendment Review

- [x] **Changes requested**

> Findings:

1. **Blocking — bug-fix diagnosis and red-first criteria are missing** (`tasks/per-role-providers/spec.md:255`, `tasks/per-role-providers/spec.md:265`, `tasks/per-role-providers/spec.md:270`). The amendment changes incorrect startup selection and missing cold-lens metric tags, but neither the original Problem nor the amendment states their confirmed mechanisms and evidence, and AC-17 and AC-18 require only post-change unit assertions, not a regression run against the pre-fix code. The existing code selects `roles.implementer` in `implementationStartup` and omits `metricAgent` on the non-Claude cold call (`src/orchestrator/prompts/helpers.ts:33`, `src/orchestrator/phases/code-review.ts:648`); those observations support a deterministic diagnosis but are not recorded as the spec author's evidence. Add the trigger, observed wrong branch/result and evidence for each bug to Problem or the amendment, and require the implementer to run the corresponding regression tests red-first against pre-fix code. Apply the same checkpoint to any other amendment item characterized as a bug fix.

## Amendment Review

- [x] **Changes requested**

> Findings:

1. **Blocking — AC-16 omits the implementer's red-first checkpoint** (`tasks/per-role-providers/spec.md:263`, `tasks/per-role-providers/spec.md:280`). The amendment identifies F1 as a deterministic bug fix and cites an earlier test failure, but AC-16 only requires the test to pass after the fixture change. It does not require the implementer to run the named regression against the pre-fix fixture and report that result. The existing fixture returns no lens text from `run()` and asserts that the resumed review exits zero (`tests/recovery-hints.test.ts:1049`, `tests/recovery-hints.test.ts:1077`), so a pre-fix run is available. Require that run and its handoff evidence, as AC-17 and AC-18 do for their fixes.

## Amendment Review

- [x] **Approved**

> Findings: No findings. The amendment specifies deterministic diagnoses and red-first checks for the identified fixes, and its role-specific startup and cold-lens metrics requirements fit the approved per-role design. No tests were run during this spec review.
