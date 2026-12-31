# Implementation Handoff: dry-run-lens-display

> Author: implementer | Spec: `tasks/dry-run-lens-display/spec.md` | Plan: `tasks/dry-run-lens-display/plan.md`
>
> **Per-iteration sections.** This file is cumulative across review rounds. The sections below cover Iteration 1 (initial implementation). On subsequent revisions, append a new `## Iteration N — addressing review round N-1` section near the bottom rather than rewriting the file — the reviewer reads it as the cumulative record.

## Changes

| File | What Changed |
|---|---|
| `src/orchestrator/main.ts` | `printDryRunPlan` prints `spec lens` lines under `spec_review` and `anchored lens` / `cold lens` lines under `code_review`; imports `agentBackendById`. |
| `tests/run-task-safety-providers.test.ts` | Three `--dry-run` cases: populated lenses, empty `spec_reviewers`, empty `cold_reviewers`. |
| `dist/orchestrator/run-task.js` | Rebuilt with `npm run build`. |

## Canon Governance

The authoritative provenance stamp for this task lives in `status.json.canon`. Reference those fields here instead of duplicating them as a second source of truth.

| Field | Source |
|---|---|
| Upstream repo | `status.json.canon.upstream_repo` |
| Upstream commit | `status.json.canon.upstream_commit` |
| Orchestrator commit | `status.json.canon.orchestrator_commit` |
| Codex CLI | `status.json.canon.codex_cli` |
| Claude Code | `status.json.canon.claude_code` |
| Canon version | `status.json.canon.canon_version` |

Each CLI version row applies when that tool holds any role for the task. Gemini runs use agy, whose resolved model and effort appear in invocation metrics.

## Intent & Rationale

Lens lines resolve through the same `agentBackendById(...).resolveConfig(phase, tasks)` lookup that live dispatch uses. Primary phase lines are unchanged. Roles are resolved once before the loop.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| A local `printLens` helper replaces the plan's three inline print blocks. | One place defines the line format. | None |
| The test fixture is size L, non-delicate, rather than the fixture default. | At size L the Codex `spec_review` and `code_review` models differ, so a lookup of the wrong phase cell fails. | None |

## AC Coverage

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Primary `console.log` line is unchanged; the existing Claude dry-run test passes; new cases assert no agent invocation log. |
| AC-2 | Met | Populated and empty `spec_reviewers` cases. |
| AC-3 | Met | Populated and empty `cold_reviewers` cases. |
| AC-4 | Met | Exact lines and order asserted per phase, plus the total lens-line count. |
| AC-5 | Met | See Validation Outcomes. The rebuilt bundle is uncommitted until the orchestrator commits it, so the diff against `HEAD` cannot be clean yet (spec-review nit); a second build produced an identical file hash. |

## Edge Cases Considered

- Fast tier: `spec_review` is skipped before any lens line is printed (existing `continue`; no dedicated test).
- Bundles: lens cells resolve from the whole task list, as the primary lines do (no dedicated test).

## Blockers

- None blocking.
- Docs deferred by the spec (§Non-Goals, §Docs Impact), for QA: `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`, `.agents/skills/canon-pipeline/SKILL.md` and its `.claude/skills/canon-pipeline/SKILL.md` mirror.

## Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| _(none — no red-first ACs)_ | | | | |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | Three `dry run:` cases in `tests/run-task-safety-providers.test.ts` use `deepEqual` on the lines directly beneath `spec_review` and `code_review`. With `src/orchestrator/main.ts` restored to `d980fd6`, all three failed with an actual value of `[]` against the expected lens lines; with the change, all pass. |
| Restatement sweep | Searched `dry` in `README.md`, `docs/pipeline-orchestrator.md`, `docs/architecture.md`, `.agents/skills/canon-pipeline/SKILL.md`, `src/orchestrator/cli.ts`. The help text in `src/orchestrator/cli.ts`, the flag table in `docs/pipeline-orchestrator.md` and the `README.md` descriptions remain true. The note in `.agents/skills/canon-pipeline/SKILL.md` stays accurate about which cell each lens resolves but does not say the lines are printed; deferred to QA (see Blockers). |
| Sibling parity | Compared live dispatch in `src/orchestrator/phases/spec-review.ts` (lenses from `roles.spec_reviewers`) and `src/orchestrator/phases/code-review.ts` (cold lenses from `roles.cold_reviewers`): the preview reads the same lists. `--ship --dry-run` is a separate path that runs no agent, so it gets no lens lines. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | |
| `npm run type-check` | Pass | |
| `npm test` | Fail – unrelated | In this worktree: 2863 pass, 5 fail, 1 skip. Failures: four `init` / `Gemini dispatches` cases in `tests/agent-backend.test.ts` and `fast-tier spec review keeps the gate when a bundle mixes full-send and normal tasks` in `tests/run-task-safety-worktrees-pr.test.ts`. The main checkout's `.canon/config.json` has an uncommitted `roles` override that a linked worktree reads. Repro: run those cases here (fail), then in a standalone copy of the repository (pass). The full suite in a standalone copy holding this task's changes: 2868 pass, 0 fail, 1 skip. |
| `npm run build` | Pass | Second build gave the same bundle hash. |
| `npm run docs-refs-check` | Pass | |

## Ready for Review

- [x] All spec ACs met (see AC Coverage table above)
- [x] All applicable validation checks pass (no failures other than the unrelated ones noted above)
- [x] All deviations from plan documented with rationale

## Iteration 2 — addressing review round 1

### Changes

| File | What Changed |
|---|---|
| `tasks/dry-run-lens-display/handoff.md` | Corrected the `Sibling parity` evidence. No source, test or bundle change. |

### Findings addressed

- _correctness bug:_ "`Sibling parity` row wrongly says `--ship --dry-run` gets no lens lines" → confirmed and corrected in the Self-Check below. `src/orchestrator/main.ts` routes any `--dry-run`, with or without `--ship`, through `printDryRunPlan` and exits before the ship branch.

### Self-Check

| Check | Evidence |
|---|---|
| Sibling parity | Compared live dispatch in `src/orchestrator/phases/spec-review.ts` (lenses from `roles.spec_reviewers`) and `src/orchestrator/phases/code-review.ts` (cold lenses from `roles.cold_reviewers`): the preview reads the same lists. `--ship --dry-run` goes through the same `printDryRunPlan` as `--dry-run` and does print lens lines; a probe on a fixture task at `spec_review` printed the anchored and cold lens lines, exited 0 and spawned no agent. Only `--ship` without `--dry-run` takes the separate ship path, which prints no plan. |

### Re-run validation (only checks that re-ran)

| Check | Result | Notes |
|---|---|---|
| `npm run docs-refs-check` | Pass | Only this check covers an artifact-only edit. |
