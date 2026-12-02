# Spec Review: gemini-provider

> Reviewer: spec reviewer | Spec: `tasks/gemini-provider/spec.md`

## Shape Check

No concerns.

## Feasibility Check

- [x] The existing affected files are present, and the new adapter, prompt, and test are identified.
- [x] The provider can use the existing role dispatch, session tagging, and neutral round records.
- [x] The proposed scope and tests cover the foreman's injected diffs and retrieval instructions, with regression checks for mixed and Claude.

## Issues Found

### Correctness Issues

- **Nit — Qualify the live-base assumption in the range documentation.** Decision §4 and the full-range judgment call (`tasks/gemini-provider/spec.md:74`, `tasks/gemini-provider/spec.md:123`) say moving the base forward leaves its merge base with the pinned head unchanged. A normal forward move can incorporate task ancestry. I verified this on the existing merge `3bb88f5`: with its second parent held fixed as the pinned head, advancing the base from the first parent to the merge changed the merge base and reduced the three-dot diff from 33 files to zero. I read AC-11 as pinning the head for every lens and deliberately pinning the base only for agy. Keep the chosen foreman form and document that a base advance incorporating task commits can change its full diff during the round.

### Missing Edge Cases

None.

### Type Safety / Interface Gaps

None.

## Verdict

- [ ] **Approved** — spec is implementable as written
- [x] **Approved with nits** — implementable, with the documentation correction above for planning
- [ ] **Changes requested** — spec must be revised before plan phase
