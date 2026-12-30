# Spec Review: orchestrator-code-review-lenses

> Reviewer: Codex | Spec: `tasks/orchestrator-code-review-lenses/spec.md`

## Shape Check

No concerns.

## Feasibility Check

- [x] The Affected Files manifest passes the parser. All listed paths exist apart from the two prompt templates the spec creates.
- [x] The existing implement and cold code-review usage-limit tests for delicate full-send both pass on the current code.
- [x] The resume-miss path can pass its diagnostic through the existing stop while leaving the startup guards and bundle state intact.

## Issues Found

### Correctness Issues

- **Nit — Keep the cold backends' diff guarantees distinct in the plan.** The task-path exclusion in AC-2 applies to cold-Claude, and the current cold-Gemini prompt uses the same exclusion. Cold-Codex invokes `codex exec review --base` without a pathspec. The spec's statement that the cold lenses already see the same filtered diff should be qualified. Use AC-2's explicit rule for changed canon docs in the diff, and leave cold-Codex dispatch unchanged as specified. See `tasks/orchestrator-code-review-lenses/spec.md:45`, `tasks/orchestrator-code-review-lenses/spec.md:94`, `tasks/orchestrator-code-review-lenses/spec.md:118`, `src/orchestrator/agents/codex.ts:233`, and `src/orchestrator/prompts/index.ts:658`.

### Missing Edge Cases

- **Nit — Update the invocation assertion in the existing cold-Codex failure fixture.** The fixture currently requires a log containing only Codex. Under AC-5 it should account for the two headless Claude lenses and still verify that there was no foreman launch. Keep the fixture's startup and `--force` assertions intact as AC-10 requires. See `tests/run-task-code-review.test.ts:2242`, `tests/run-task-code-review.test.ts:2251`, `tasks/orchestrator-code-review-lenses/spec.md:121`, and `tasks/orchestrator-code-review-lenses/spec.md:126`.

### Type Safety / Interface Gaps

None.

## Verdict

- [ ] **Approved** — spec is implementable as written
- [x] **Approved with nits** — implementable, with observations for the plan phase
- [ ] **Changes requested** — spec must be revised before the plan phase
