# Implementation Handoff: pr-refresh-existing-body

> Author: implementer | Spec: `tasks/pr-refresh-existing-body/spec.md` | Plan: `tasks/pr-refresh-existing-body/plan.md`

## Changes

| File | What Changed |
|---|---|
| `src/orchestrator/forge.ts`, `tests/forge-rest.test.ts` | Added the body-only PATCH helper and tests for argv, payload shape, cleanup, failure shape, host propagation, auth gating, and token-leak coverage. |
| `src/orchestrator/main.ts`, `tests/run-task-safety-worktrees-pr.test.ts`, `tests/run-task-safety-helpers.ts` | Refresh existing PR bodies from authoritative sources, skip fallback bodies, pin before errors, and cover file, env precedence, fallback, bundle, failure, and fake-gh behavior. |
| `tests/run-task-ship-helpers.ts` | Restricted the fake PR read branch to GET. |
| `src/orchestrator/cli.ts`, `README.md` | Documented existing PR body refresh in `canon run --help` and README descriptions. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Documented refresh source precedence, GitHub-side overwrite, and fallback behavior; synced mirror. |
| `.claude/skills/canon-pipeline/SKILL.md`, `templates/.claude/skills/canon-pipeline/SKILL.md` | Documented refresh behavior and rerun guidance; synced mirror. |
| `dist/cli/index.js`, `dist/orchestrator/run-task.js` | Rebuilt committed CLI bundles. |

## Canon Governance

| Field | Source |
|---|---|
| Upstream repo | `tasks/pr-refresh-existing-body/status.json` field `canon.upstream_repo` |
| Upstream commit | `tasks/pr-refresh-existing-body/status.json` field `canon.upstream_commit` |
| Orchestrator commit | `tasks/pr-refresh-existing-body/status.json` field `canon.orchestrator_commit` |
| Codex CLI | `tasks/pr-refresh-existing-body/status.json` field `canon.codex_cli` |
| Claude Code | `tasks/pr-refresh-existing-body/status.json` field `canon.claude_code` |
| Canon version | `tasks/pr-refresh-existing-body/status.json` field `canon.canon_version` |

## Intent & Rationale

When `--pr` finds an open PR, `reportOrCreatePR()` now uses non-empty `CANON_PR_BODY` first, then a populated single-task `tasks/<id>/pr-body.md` from the active checkout. It pins the PR number before an update attempt and reports success, fallback skip, or the `gh api` failure. This preserves an existing description when only template/commit-subject fallback content or a bundle is available.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| Integration cases use a shared local fixture helper in `tests/run-task-safety-worktrees-pr.test.ts`; stub body content is read from the canonical stub file. | Keeps repeated CLI setup consistent and ensures the stub test matches the actual template predicate. | None |

## AC Coverage

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | `updatePRBody()` sends only `{ body }`, uses `ghApi` with PATCH and `--input`, cleans temporary files on success/failure, returns stderr on failure; unit coverage includes exact route/method, payload keys, cleanup, host/auth gating, and token-leak path. |
| AC-2 | Met | Red-first integration test proves active worktree body is sent, `.pr-number` is pinned, existing PR message and update confirmation print. |
| AC-3 | Met | Integration test proves `CANON_PR_BODY` takes precedence and expands `$LABEL` / `$TITLE`. |
| AC-4 | Met | Missing, actual stub, and bundle integration cases exit successfully, pin the PR, explain unchanged body, and create no captured PATCH payload. |
| AC-5 | Met | PATCH failure integration test checks non-zero exit, PR number and stderr, and pinned sidecar. |
| AC-6 | Met | Updated operator help, README, docs, skill, report comment, and both canon-managed mirrors. |
| AC-7 | Met | Both fake-gh per-PR branches require GET; safety fake handles PATCH explicitly with payload capture/failure injection. Full `npm test` includes ship tests. |
| AC-8 | Met | Required validation passed; build output is stable across repeated builds. two consecutive builds produced identical dist output; the base comparison sees expected generated changes because the pipeline owns committing source and dist together. |

## Edge Cases Considered

- Empty/unset `CANON_PR_BODY` falls through to active-checkout `tasks/<id>/pr-body.md` resolution.
- Bundles, missing body files, and canonical stub bodies skip PATCH.
- Failed PATCH leaves `tasks/<id>/.pr-number` pinned before `die()`.
- PATCH goes through the existing `ghApi()` host selection and auth probe path.

## Blockers

- None.

## Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-2 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='refreshes an existing PR body from the active worktree' tests/run-task-safety-worktrees-pr.test.ts` | `d66a080fc4b6f937d3b2f96a8f5f84b0b173badd` | Failed because stdout contained the existing PR line but no `Updated PR #88 body` confirmation; no PATCH was sent. | The targeted integration test passed after implementation. |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/forge-rest.test.ts` asserts exact PATCH route/method, body-only keys, payload value, cleanup on success/failure, and `{ ok: false, stderr }`; `exerciseForgeCalls()` and the token probe include `updatePRBody()`. `tests/run-task-safety-worktrees-pr.test.ts` pins active-worktree body, env precedence/expansion, no-PATCH fallback and bundle, and failure pinning. The AC-2 test was observed failing on base as recorded above; targeted tests and full `npm test` passed after the change. |
| Restatement sweep | Ran `rg -n "refresh an existing\|existing open PR\|body left unchanged\|CANON_PR_BODY" README.md docs/pipeline-orchestrator.md templates/docs/pipeline-orchestrator.md .claude/skills/canon-pipeline/SKILL.md templates/.claude/skills/canon-pipeline/SKILL.md src/orchestrator/cli.ts src/orchestrator/main.ts src/cli/index.ts`. All relevant hits are in affected files; `src/cli/index.ts` had no matching duplicate help description. Updated docs mirrors via sync. |
| Sibling parity | Examined create vs existing-PR paths in `reportOrCreatePR()` / `createDraftPRForTask()`: refresh uses the same `resolveCanonPrBody()` precedence and active `cwd` body resolver; existing-PR clean/dirty callers both funnel through `reportOrCreatePR()`. `ghApi()` supplies host/auth gating and `exerciseForgeCalls()` covers the new call. Both safety and ship fake-gh `/pulls/:n` GET handlers are GET-only; safety has an explicit PATCH branch. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Completed successfully. |
| `npm run type-check` | Pass | Completed successfully. |
| `npm test` | Pass | 2530 tests; 2528 passed, 2 skipped by existing environment constraints, 0 failed. |
| `npm run build` | Pass | Completed successfully; repeated build produced identical SHA-256 values for both dist bundles. |
| `npm run sync-templates:check` | Pass | All canon-managed files in sync. |
| `npm run docs-refs-check` | Pass | All refs OK. |
| `dist/` reproducibility | Pass | Two consecutive `npm run build` runs produced identical SHA-256 values for both bundles. `git diff --exit-code -- dist/` sees the expected generated delta against the base because the orchestrator commits source and dist together. |

## Ready for Review

- [x] All spec ACs met (see AC Coverage table above)
- [x] All applicable validation checks pass (no failures)
- [x] All deviations from plan documented with rationale


## Iteration 1 — addressing pre-flight rejection

### Changes

| File | What Changed |
|---|---|
| `tasks/pr-refresh-existing-body/handoff.md` | Escaped literal alternation pipes in the baseline Self-Check Restatement sweep evidence so the Markdown table parses as exactly two cells. |

### Findings addressed

- _risk/guardrail:_ Restatement sweep evidence split the baseline Self-Check row into extra Markdown cells because the `rg` pattern used literal pipes → escaped each pipe as `\|`; the row now has exactly two cells.

### AC deltas (if any)

- None; implementation and validation results are unchanged.

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run docs-refs-check` | Pass | Re-run after editing the handoff; all refs OK. |
