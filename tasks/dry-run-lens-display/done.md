# Completion Summary: dry-run-lens-display — Display configured spec_reviewers and cold_reviewers lenses in --dry-run

> For the human. This is what you need to know.

## What Changed

`canon run <id> --dry-run` now displays the configured review lenses beneath the primary `spec_review` and `code_review` phase lines, without spawning any agent CLI. Existing primary phase lines remain unchanged in format and order. When parallel spec-review lenses are configured, each appears in order beneath `spec_review` as an indented `spec lens` line; when none are configured, no extra lines appear under `spec_review`. Beneath `code_review`, dry-run now always prints the `anchored lens` line followed by one indented `cold lens` line per configured cold reviewer in order. Each lens line resolves through the same backend config lookup used for live dispatch. Docs describing `--dry-run` output were also updated and synced to their mirrors.

## Files Changed

- `src/orchestrator/main.ts` — imported `agentBackendById` and extended `printDryRunPlan` with a local `printLens` helper to print indented `spec lens`, `anchored lens`, and `cold lens` lines beneath `spec_review` and `code_review`.
- `tests/run-task-safety-providers.test.ts` — added three `--dry-run` test cases covering populated lenses, empty `spec_reviewers`, and empty `cold_reviewers` (at size L non-delicate, asserting exact phase-specific model/effort lines, order, lens-line count, and no agent invocation).
- `dist/orchestrator/run-task.js` — rebuilt orchestrator bundle via `npm run build`.
- `docs/pipeline-orchestrator.md` — updated the `--dry-run` flag table row to note that lenses are printed.
- `templates/docs/pipeline-orchestrator.md` — synced mirror of `docs/pipeline-orchestrator.md` via `npm run sync-templates`.

## How to Test

1. Configure custom spec-review and cold code-review lenses for the project.
2. Run a dry-run preview of a full-tier task.
3. Expected: the preview lists each configured spec-review lens in order under the spec review phase, and lists the anchored lens plus each configured cold lens in order under the code review phase, without invoking any agent.

## Test Results

| Check | Result |
|---|---|
| `npm run lint` | Pass (Iteration 1) |
| `npm run type-check` | Pass (Iteration 1) |
| `npm test` | Fail – unrelated (in worktree: 2863 pass, 5 fail, 1 skip due to uncommitted `roles` override in main checkout's `.canon/config.json` affecting `tests/agent-backend.test.ts` and `tests/run-task-safety-worktrees-pr.test.ts`; standalone copy with task changes: 2868 pass, 0 fail, 1 skip) |
| `npm run build` | Pass (Iteration 1; second build produced the same bundle hash) |
| `npm run docs-refs-check` | Pass (Iteration 1, Iteration 2, and after QA doc updates) |
| `npm run sync-templates:check` | Pass (after QA doc updates) |

## Human Verification Required

None.

## Proposed Changelog

- **`canon run --dry-run` shows configured review lenses.** Indented lens lines now appear beneath `spec_review` (each backend in `roles.spec_reviewers`, when non-empty) and `code_review` (the anchored lens followed by each backend in `roles.cold_reviewers`), showing each lens's backend, model, and effort without spawning an agent.

## Judgment Calls to Confirm

- Output format — kept existing `- <phase>: <displayName> / <model> / <effort>` lines intact and added indented `    • <kind> lens: <displayName> / <model> / <effort>` sub-lines underneath; strongest alternative: inline lenses on the primary phase line.
- Empty `spec_reviewers` vs. `code_review` — omitted lens sub-lines under `spec_review` when `spec_reviewers` is empty, and always printed `anchored lens` (plus any `cold lens` lines) under `code_review`; strongest alternative: omit `anchored lens` when `cold_reviewers` is empty.

## Decisions Made

- Used a local `printLens` helper in `printDryRunPlan` (`src/orchestrator/main.ts`) instead of repeating the format block three times.
- Used a size L, non-delicate fixture in `tests/run-task-safety-providers.test.ts` because Codex's `spec_review` and `code_review` models differ there, catching any wrong-phase cell lookup.
- Updated `docs/pipeline-orchestrator.md` (and regenerated `templates/docs/pipeline-orchestrator.md` via `npm run sync-templates`) during QA per the spec's Docs Impact section; `.agents/skills/canon-pipeline/SKILL.md` (and its mirrors) is outside the QA-admitted docs allowlist and deferred to `post-ship`.

## Open Questions

None.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| scope | Update `.agents/skills/canon-pipeline/SKILL.md` (and regenerated mirrors) to mention indented lens lines under `spec_review` and `code_review` in `--dry-run` output. | post-ship |
| nit | `src/orchestrator/main.ts:1783-1799`: `printLens` calls `backend.resolveConfig(phase, tasks)` a second time for the `anchored` lens instead of reusing `cfg` from line `1793`, and types `kind` as `string` instead of `'spec' \| 'anchored' \| 'cold'`. | dropped |
| nit | `tasks/dry-run-lens-display/handoff.md:49`: baseline Iteration 1 AC-5 note still says the rebuilt bundle is uncommitted until the orchestrator commits it, though `dist/orchestrator/run-task.js` is now committed and clean. | dropped |
| nit | `tests/run-task-safety-providers.test.ts:355-386`: no dedicated `--dry-run` test asserts fast-tier skips `spec lens` lines or `agy` lens formatting (neither required by AC-4); the `--ship --dry-run` probe claim in `tasks/dry-run-lens-display/handoff.md:107` was checked by code inspection rather than re-running the fixture probe. | dropped |
| observation | Isolate linked-worktree tests in `tests/agent-backend.test.ts` and `tests/run-task-safety-worktrees-pr.test.ts` from the main checkout's `.canon/config.json` `roles` override so local overrides don't produce false failures in linked worktrees. | dropped |

## Quality Log

- Spec verdict: approved_with_nits
- Human reroute?: No
- Dropped ACs: 0
- Validation gaps: 0
- Notes: Round 1 code review failed Stage 1 on a contradicted Sibling parity row in handoff.md; corrected in Iteration 2 and approved with nits in Round 2. Unrelated npm test failures in the linked worktree trace to the main checkout's uncommitted .canon/config.json roles override.

## Root Cause

- execution: Round 1 Stage 1 code review failed on handoff.md claiming `--ship --dry-run` takes a separate path without lens lines; `src/orchestrator/main.ts` routes any `--dry-run` through `printDryRunPlan` before the ship branch.

Maintenance: lessons-learned.md plus this task’s fragment have 17 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
