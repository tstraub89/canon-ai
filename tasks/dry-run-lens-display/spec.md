# Spec: dry-run-lens-display — Display configured spec_reviewers and cold_reviewers lenses in --dry-run

> Written by: author | Review by: spec reviewer
> Status: draft

## Problem

`printDryRunPlan` in `src/orchestrator/main.ts:1769-1792` prints only one primary line per phase:

```
  - <phase>: <displayName> / <model> / <effort>
```

When `roles.spec_reviewers` is configured (parallel spec-review lenses) or `roles.cold_reviewers` contains cold code-review lenses, `canon run <id> --dry-run` omits every lens backend, model, and effort. Operators must cross-check `canon doctor` and `docs/pipeline-orchestrator.md` to see which lens models will actually run.

## Decision

Extend `printDryRunPlan` in `src/orchestrator/main.ts` (importing `agentBackendById` from `./agents/backend.js` alongside `agentBackendFor`) to keep every existing primary phase line unchanged in format and order, and print indented lens sub-lines beneath `spec_review` and `code_review`:

- Under `spec_review`: when `roles.spec_reviewers.length > 0`, print one line per lens in `roles.spec_reviewers` in configured order, resolving each lens backend's `spec_review` cell via `agentBackendById(lensBackend).resolveConfig('spec_review', tasks)`:
  `    • spec lens: <displayName> / <model> / <effort>`
  When `roles.spec_reviewers` is empty, print no extra lines under `spec_review`.
- Under `code_review`: always print the anchored lens (the `reviewer` backend's `code_review` cell, matching the already-resolved `backend` and `cfg` on the `code_review` line) followed by one line per lens in `roles.cold_reviewers` in configured order, resolving each cold lens backend's `code_review` cell via `agentBackendById(lensBackend).resolveConfig('code_review', tasks)`:
  `    • anchored lens: <displayName> / <model> / <effort>`
  `    • cold lens: <displayName> / <model> / <effort>`
  When `roles.cold_reviewers` is empty, print only the `anchored lens` line under `code_review`.

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Output format | Keep existing `- <phase>: <displayName> / <model> / <effort>` lines intact and add indented `    • <kind> lens: <displayName> / <model> / <effort>` sub-lines underneath | Inline lenses on the primary phase line | Preserves existing regex assertions in `tests/run-task-safety-providers.test.ts:323` and `tests/run-task-codex-config.test.ts` and stays readable with 2–3 lenses. | `Author` |
| Empty `spec_reviewers` vs. `code_review` | Omit lens sub-lines under `spec_review` when `spec_reviewers` is empty; always print `anchored lens` (plus any `cold lens` lines) under `code_review` | Omit `anchored lens` when `cold_reviewers` is empty | Single-agent `spec_review` has no separate lens fan-out, whereas `code_review` always runs an anchored lens pass followed by foreman synthesis even with zero cold lenses. | `Author` |

## Non-Goals

- Do not change `--dry-run` exit behavior, `skipAgentDeps`, or `canon doctor` output.
- Do not change how lenses are dispatched during live runs or how models/efforts are resolved in `src/lib/pipeline-policy.ts`.
- Do not edit `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`, or `.agents/skills/canon-pipeline/SKILL.md` in the implement phase (noted under Docs Impact for QA).

## Acceptance Criteria

- [ ] AC-1: In `printDryRunPlan` (`src/orchestrator/main.ts`), every existing `- <phase>: <displayName> / <model> / <effort>` line remains unchanged in format and order, and no agent CLI is spawned.
- [ ] AC-2: When `roles.spec_reviewers` is non-empty (e.g. `["codex", "claude"]`), `canon run <id> --dry-run` prints one indented `    • spec lens: <displayName> / <model> / <effort>` line per configured backend in order under `- spec_review: ...`, resolving each backend's `spec_review` cell. When `roles.spec_reviewers` is empty, no `spec lens` line is printed.
- [ ] AC-3: Under `- code_review: ...`, `canon run <id> --dry-run` prints `    • anchored lens: <displayName> / <model> / <effort>` (for the `reviewer` backend's `code_review` cell) followed by one `    • cold lens: <displayName> / <model> / <effort>` line per configured backend in `roles.cold_reviewers` in order (resolving each cold backend's `code_review` cell). When `roles.cold_reviewers` is empty, only the `anchored lens` line is printed.
- [ ] AC-4: Unit tests in `tests/run-task-safety-providers.test.ts` verify `--dry-run` output for: (a) non-empty `spec_reviewers` and `cold_reviewers` (asserting exact lens lines and order), (b) empty `spec_reviewers` (no `spec lens` line), and (c) empty `cold_reviewers` (`anchored lens` present, no `cold lens` line), without spawning any agent CLI.
- [ ] AC-5: `npm run build`, `npm run lint`, `npm run type-check`, `npm test`, and `npm run docs-refs-check` all pass, and `dist/orchestrator/run-task.js` matches the rebuilt output (`git diff --exit-code -- dist/` is clean against committed `HEAD`).

## Design

### Affected Files

| File | Change |
|---|---|
| `src/orchestrator/main.ts` | Import `agentBackendById` from `./agents/backend.js` and extend `printDryRunPlan` to print indented `spec lens`, `anchored lens`, and `cold lens` lines beneath `spec_review` and `code_review`. |
| `tests/run-task-safety-providers.test.ts` | Add `--dry-run` tests covering `spec_reviewers`, `anchored lens`, and `cold_reviewers` (populated and empty cases) without spawning any agent CLI. |
| `dist/orchestrator/run-task.js` | Rebuilt orchestrator bundle emitted by `npm run build`. |

### Interaction Dependencies

- `agentBackendById` is already exported by `src/orchestrator/agents/backend.ts:73`.
- `rolesForTasks(taskIds)` in `src/orchestrator/main.ts` already returns the effective `RoleConfig` including `spec_reviewers` and `cold_reviewers`.
- `printDryRunPlan` bundles only into `dist/orchestrator/run-task.js` (verified via grep across `dist/`).
- Existing tests asserting `- <phase>: <displayName> /` in `tests/run-task-safety-providers.test.ts:323` and `tests/run-task-codex-config.test.ts` stay untouched because primary phase lines are unchanged.

### Data Model Changes

None.

## Validation Required

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run build`
- [x] `npm run docs-refs-check`

N/A categories: End-to-end tests (no UI/E2E surface), prerender/sitemap/feed (no static-site surface), migration runner (no `status.json` schema change).

## Docs Impact

- `docs/pipeline-orchestrator.md` (and mirror `templates/docs/pipeline-orchestrator.md`) describes `--dry-run` output.
- `.agents/skills/canon-pipeline/SKILL.md` (and mirror `.claude/skills/canon-pipeline/SKILL.md`) describes `canon run <id> --dry-run` as printing each primary phase's model and effort plus a parenthetical note about lenses.

## Known Risks

- `agentBackendById(lensBackend).resolveConfig(...)` must not spawn any CLI or mutate state during `--dry-run` (all backends resolve configs purely from policy/config). Existing no-invocation assertion in `tests/run-task-safety-providers.test.ts` guards this.
- When `state.tier === 'fast'`, `spec_review` is skipped in `printDryRunPlan`, so `spec lens` lines must also be skipped for fast-tier tasks (naturally handled by placing lens printing inside the existing loop iteration for `spec_review`).

## Human Test Plan

1. Configure custom spec-review and cold code-review lenses for the project.
2. Run a dry-run preview of a full-tier task.
3. Expected: the preview lists each configured spec-review lens under the spec review phase, and lists the anchored lens plus each configured cold lens in order under the code review phase, without invoking any agent.

---

## Spec Quality Checklist

> Author: complete this before marking spec done. Fix anything unchecked.

- [x] Every AC states exactly how to verify it (not just "it works")
- [x] Affected Files uses exactly one `### Affected Files` heading under `## Design` and at most one per `## Amendment…` section (a behavior-only amendment needs none), with one file per row: comma-join extra paths for the same change in the first column, put notes in the Change column, and never put a second backticked token in a first-column note (directory entries ending in `/` are fine). Marking the spec done enforces this format, and canon re-checks it before planning and implementation. Each row has a specific change description.
- [x] Plan steps (fast tier) reference actual function/file names from the codebase (N/A — full tier S task)
- [x] If this spec replaces existing behavior: frame it as one replacement ("replace X with Y; X must not exist after") and add a structural/grep AC when practical; use paired add/remove bullets only when true replacement framing doesn't fit
- [x] Non-Goals rules out the most tempting scope expansions; back load-bearing exclusions with a positive scope-bound or grep AC, not prose "NOT" alone
- [x] Symbols named in ACs actually exist in the codebase (grep-verify before marking spec done)
- [x] Known Risks covers failure modes for the trickiest ACs
- [x] Human Test Plan uses product language only (no code, no file names)
- [x] Validation Required has at least one entry marked `- [x]` (not `- [ ]`). `- [ ]` is a placeholder; the spec author flips required checks to `- [x]` before marking spec done, deletes any placeholder that does not apply, and records the N/A reason in the spec. The orchestrator's code_review pre-flight blocks if no `[x]` items are present.
- [x] (Bug/flake fixes; N/A for features/refactors) *Problem* states the confirmed mechanism and how it was confirmed, with evidence matching the mechanism class (runtime-dependent mechanisms need executed confirmation), not merely a plausible cause; *Acceptance Criteria* includes a red-first regression-test AC or an explicit environment-bound and faithful-repro-impractical escape with a deterministic alternative
- [x] (Refactors; N/A for features/bug fixes) *Problem* records the correctness audit of each behavior declared preserved, with one outcome each (correct as-is, fixed deliberately (with its own AC), split into a separate task, or kept as a named quirk) stated before any "preserve" AC
- [x] *Judgment Calls* lists every judgment call the spec makes, each with its strongest alternative and a Decided by value (`Human` or `Author`), or says `None — <reason>`
