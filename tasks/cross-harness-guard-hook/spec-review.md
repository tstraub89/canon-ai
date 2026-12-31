# Spec Review: cross-harness-guard-hook

> Reviewer: Codex | Spec: `tasks/cross-harness-guard-hook/spec.md`

## Shape Check

no concerns

## Feasibility Check

- [x] Affected files exist and contain what the spec assumes
- [x] Proposed patterns are consistent with existing conventions
- [x] No conflicts with existing functionality

## Issues Found

### Correctness Issues

(none)

### Missing Edge Cases

(none)

### Type Safety / Interface Gaps

(none)

## Verdict

- [x] **Approved** — spec is implementable as written
- [ ] **Approved with nits** — implementable, but noting observations for plan phase
- [ ] **Changes requested** — spec must be revised before plan phase (list items above)

## Amendment Review

- [x] **Approved**

> Findings: none. The amendment identifies the deterministic cwd mismatch in the current `evaluateAntigravity` path: `run_command` shell rules receive `payload.cwd`, while the command-specific `args.Cwd` can direct shell execution elsewhere. AC-15 supplies concrete pre-fix and post-fix outcomes for status writes and task-branch merge lookup, satisfying the red-first regression requirement. AC-16 preserves the original fail-open behavior when `args.Cwd` is unusable or `payload.cwd` is missing, and the `~/` handling is aligned with the existing `isTaskStatusFile` expansion. The amendment is scoped to shell cwd resolution, its tests, and the managed mirror; it does not weaken the approved guard behavior.
