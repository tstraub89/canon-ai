## Summary

- Removes method-only and duplicated text from the implement, QA and code-review foreman prompts. Every parser and gate contract stays in place.
- `implement.md`: drops the Safe-First rules (their predicates were specific to one product), the `any`→`unknown` rule, the Parsing Structured Input block and the inline validation matrix. Implementers now run the checked rows in each spec's Validation Required section. The flakiness paragraph is shorter (129 → 53 words) and keeps its `Fail – unrelated` contract.
- `qa.md`: the two long tool warnings become one clause each. Release rules reduce to the breaking-change check. The pre-merge checklist becomes one spec-intent check, and the Output Format list moves into step 1. Commit Ownership is removed, and Code is Canonical folds into the editable Docs freshness bullet.
- `code-review-foreman.md`: keeps only the shared-helper rule of thumb.
- The validation matrix now has one copy, in `.canon/templates/spec.md`. I deleted [tests/validation-matrix-sync.test.ts](tests/validation-matrix-sync.test.ts), since `npm run sync-templates:check` already enforces byte identity. The architecture doc, README, codebase map and canon-changelog skill now match the new homes. Goldens are regenerated for the implement, QA and code-review keys only.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [ ] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

- `npm test` has 131 failures in the ship and worktree fixture suites. Those files are outside this change, and the prompt suite passes. I have not checked the box above. Run `npm test` to reproduce.
- `npm run sync-templates:check` passes.
- I kept the `any`→`unknown` rule out of the implement prompt. It stays in `docs/patterns.md`, so TypeScript tasks in this repo see it only when they touch that row's key file. Watch for stray `any` values in review.
- The separate version-bump commit rule now belongs to the canon-changelog skill. QA no longer carries it.
- "Code is Canonical" is one sentence on the Docs freshness line, and it appears only in the editable-docs branch.
- I removed the pre-merge checklist. Spec intent is the one item QA still checks.
- The foreman's Rules of Thumb now have one bullet. The other three are gone.
- I deleted [tests/validation-matrix-sync.test.ts](tests/validation-matrix-sync.test.ts). The sync check covers the single matrix copy.
- The implement N/A clause now says "never mark an applicable checked row N/A." The old "unless the spec explicitly removed it" wording is gone.
- The Trigger Table row for Lint / TS / `any` still names `implement.md`. Review flagged it. I left it alone because re-keying would widen pitfall injection. I can re-point it if you want that.
