# Spec Review: plan-halt-on-spec-contradiction

> Reviewer: spec reviewer | Spec: `tasks/plan-halt-on-spec-contradiction/spec.md`

## Shape Check

no concerns

## Feasibility Check

Does the spec's approach work against the actual codebase?

- [x] Affected files exist and contain what the spec assumes
- [x] Proposed patterns are consistent with existing conventions
- [x] No conflicts with existing functionality

## Issues Found

### Correctness Issues

none

### Missing Edge Cases

- **[nit]** On a reroute, when slicing the current round's plan (from the current round's heading to the next reroute-plan heading or EOF) in `src/orchestrator/validation.ts`, follow `sliceRerouteRoundSection`'s last-match rule so that if a planner mistakenly appended a second same-round `## Reroute Plan [Round N]` heading instead of replacing it, the latest section is inspected rather than a stale earlier one. Also treat an empty, whitespace-only, or comment-only `Spec Problems` section as having no content.
- **[nit]** Plan for two existing test pins when implementing:
  - `tests/run-task-prompts.test.ts` (around lines 394–395 and 1057–1063) asserts on phrases from the current `plan-reroute.md` (`Do **not** rewrite`) and `planFeasibilityCheck` (`Do not change the spec`, `widen scope`); update those assertions alongside the new AC-14/AC-15 tests.
  - `tests/recovery-hints.test.ts` scans every line under `src/` against `HINT_PATTERN` (`--reroute|reset-code-review|reset-spec-review|canon task accept`), so register every new line in `src/orchestrator/main.ts` that emits `reset-spec-review` (both the escalation/exit reason and any banner line) as well as any comment or negative note mentioning `--reroute`. Leave the existing `TASK_USAGE` / `TASK_SUBCOMMAND_ARGS['reset-spec-review']` snippets in `src/task/index.ts` compatible with their existing `HINT_SITES` entries (or update both together).

### Type Safety / Interface Gaps

none

## Verdict

- [ ] **Approved** — spec is implementable as written
- [x] **Approved with nits** — implementable, but noting observations for plan phase
- [ ] **Changes requested** — spec must be revised before plan phase (list items above)
