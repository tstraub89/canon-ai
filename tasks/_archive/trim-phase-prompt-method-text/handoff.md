# Implementation Handoff: trim-phase-prompt-method-text

> Author: Codex | Spec: `tasks/trim-phase-prompt-method-text/spec.md` | Plan: `tasks/trim-phase-prompt-method-text/plan.md`

## Changes

| File | What Changed |
|---|---|
| `src/orchestrator/prompts/templates/implement.md` | Removed method-only instructions and the inline validation matrix; redirected validation requirements to checked rows in each spec; shortened unrelated-flake guidance. |
| `src/orchestrator/prompts/index.ts` | Updated the implement-resume validation pointer. |
| `src/orchestrator/prompts/templates/qa.md` | Shortened tool guidance, removed redundant release/checklist/output/ownership blocks, and folded retained guidance into the relevant steps. |
| `src/orchestrator/prompts/templates/code-review-foreman.md` | Removed three Rules of Thumb bullets; retained the shared-helper rule verbatim. |
| `dist/orchestrator/run-task.js` | Rebuilt prompt bundle. |
| `tests/run-task-prompts.test.ts` | Updated relocation assertions for removed prompt text. |
| [tests/validation-matrix-sync.test.ts](tests/validation-matrix-sync.test.ts) | Deleted redundant matrix-copy test. |
| `tests/run-task-prompts.golden.json` | Regenerated affected implement, QA, and code-review prompt goldens; no other key families changed. |
| `docs/architecture.md` | Identified `.canon/templates/spec.md` as the only home of the validation category matrix. |
| `README.md` | Corrected matrix and implement-prompt guidance descriptions. |
| `docs/codebase-map.md` | Updated QA prompt description and removed the deleted test row. |
| `docs/patterns.md` | Made this section the canonical home for lint and type-safety guidance. |
| `.claude/skills/canon-changelog/SKILL.md`, `templates/.claude/skills/canon-changelog/SKILL.md` | Clarified that QA proposes changelog entry text and the separate version-bump commit belongs to the release skill. |

## Intent & Rationale

Trim method-only and duplicate instructions from the implement, QA, and code-review foreman prompts while preserving parser and reviewer contracts. The validation matrix now has one canonical copy in the spec scaffold, and prompt tests and documentation reflect that change.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| None | Implemented the spec and plan as written. | None |

## AC Coverage

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Removed Safe-First, `any`/`unknown`, Parsing Structured Input, and matrix text. |
| AC-2 | Met | Required phrases remain; Red-First and `{{#selfCheck}}` blocks match the base bytes. |
| AC-3 | Met | Checked Validation Required rows and the docs/architecture command-binding pointer are explicit. |
| AC-4 | Met | Paragraph is 53 words vs. 129 before and retains the outside-scope reporting contract. |
| AC-5 | Met | Resume prompt points to each spec's Validation Required section. |
| AC-6 | Met | Specified long QA blocks and warnings are absent. |
| AC-7 | Met | Write tool directions cover `done.md` and `pr-body.md`; phase command names Bash. |
| AC-8 | Met | Breaking-change instruction and changelog entry-only/human-finalization directions remain. |
| AC-9 | Met | Literal Judgment Calls heading and product-level How to Test direction remain in step 1. |
| AC-10 | Met | QA must confirm spec intent and report anything unconfirmed under Human Verification Required. |
| AC-11 | Met | Code-is-canonical sentence is on the Docs freshness first line within `{{#docsEditable}}`; existing render test passes. |
| AC-12 | Met | Remaining QA artifact and gate contracts are unchanged. |
| AC-13 | Met | Only the shared-helper Rules of Thumb bullet remains, verbatim; later foreman content is unchanged. |
| AC-14 | Met | Architecture, README, and codebase map descriptions match the new prompt/matrix homes. |
| AC-15 | Met | Patterns section is canonical; its trigger row and suppression paragraph are unchanged. |
| AC-16 | Met | Root and template changelog skills match and no longer assign the separate bump commit to QA. |
| AC-17 | Met | Removed-text assertions are negative; retained assertions and the spec-scaffold matrix assertion remain. |
| AC-18 | Met | Deleted the redundant test; no remaining references found. |
| AC-19 | Met | Deleted rules were not relocated into docs. |
| AC-20 | Met | Only the specified implement, QA, and code-review golden key families changed. |
| AC-21 | Met | Built bundle is reproducible; a second build produced the same SHA-256. |

## Edge Cases Considered

- Predicate-gated checks are evaluated against the committed-diff block; checked rows without a false predicate run and are recorded as Pass or Fail.
- QA's Code-is-Canonical sentence remains only in the editable-docs branch and on the first physical line of the Docs freshness bullet.
- The removed phrase assertion was checked red by temporarily restoring `Parse cell-by-cell with explicit rejection`; the focused relocation test failed on its `doesNotMatch` assertion, then passed after the temporary phrase was removed.
- The golden diff changed only `promptImplement_fresh`, `gemini_implement`, `promptQa`, `promptQa_withTemplate`, `gemini_qa`, and the `promptCodeReview_*`, `claude_code_review_*`, and `gemini_code_review_*` keys.

## Blockers

- None. The full-suite failure is outside the Affected Files and is recorded in Validation Outcomes as unrelated.

## Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| None — no red-first ACs | | | | |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/run-task-prompts.test.ts` relocation assertions now require removed strings to be absent. Temporarily restoring `Parse cell-by-cell with explicit rejection` made the assertion fail with `doesNotMatch`; removing it restored the pass. The 83-test prompt file passed, including the unchanged Docs freshness render check and structural relocation test. Goldens are regenerated snapshots. |
| Restatement sweep | Searched the prompt templates, resume builder, docs, test references, and both changelog skill copies for the removed method text and matrix/prompt-home claims. Updated all in-scope hits in `docs/architecture.md`, `README.md`, `docs/codebase-map.md`, `docs/patterns.md`, and the skill pair; no required out-of-scope edit remained. Confirmed the validation-matrix-sync reference grep is empty. |
| Sibling parity | Reviewed fresh/resume implement prompt paths and provider/render variants through the shared templates. The fresh/resume builder uses the same validation section pointer; Claude/Gemini and QA template variants are covered by the regenerated allowed goldens and the prompt test suite. No new guard or branch was added. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Re-run against final source. |
| `npm run type-check` | Pass | Re-run against final source. |
| `npm test` | Fail – unrelated | 131 failures in the out-of-scope ship/worktree fixture suites (2,383 passed, 2 skipped). Representative: `tests/run-task-ship-worktree-state-2.test.ts:72`, “red-first AC-5: external merge gates and archives from the synchronized base,” expected nonzero but received exit 0; related fixture failures include `tests/run-task-ship-worktree-state.test.ts:311` receiving empty output where a symlink mode was expected. Repro: `npm test`. Repeated with the same counts. |
| `npm run build` | Pass | Only `dist/orchestrator/run-task.js` changed; a subsequent clean build left its SHA-256 unchanged. |
| `npm run docs-refs-check` | Pass | Re-run against final source and docs. |
| `npm run sync-templates:check` | Pass | Root and generated skill mirror are in sync. |

## Ready for Review

- [x] All spec ACs met (see AC Coverage table above)
- [ ] All applicable validation checks pass (full test suite has the unrelated failures above)
- [x] All deviations from plan documented with rationale
