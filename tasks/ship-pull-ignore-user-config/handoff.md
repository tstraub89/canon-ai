# Implementation Handoff: ship-pull-ignore-user-config

> Author: implementer | Spec: `tasks/ship-pull-ignore-user-config/spec.md` | Plan: `tasks/ship-pull-ignore-user-config/plan.md`

## Changes

| File | What Changed |
|---|---|
| `src/orchestrator/main.ts`, `src/task/index.ts` | Pinned all three base pulls to `pull --no-rebase --ff-only origin <base>` and updated the related failure text. |
| `dist/orchestrator/run-task.js`, `dist/cli/index.js` | Rebuilt bundles from the updated source. |
| `tests/run-task-ship-worktree-state-2.test.ts`, `tests/task-cli.test.ts` | Added AC-2 through AC-5 regression coverage, updated the old pull shims and AC-21 label, and asserted that both failure shims fired. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Updated the Base fast-forward command and synchronized its mirror. |
| `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | Updated the post-merge-sync symptom command and synchronized its mirror. |

## Intent & Rationale

All three base pulls now explicitly disable rebase and require fast-forward-only behavior. This prevents `pull.rebase` or `branch.<base>.rebase` from changing ship behavior and ensures a diverged base stops for the existing recovery path. Failure messages name the command canon runs.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| None. | The planned argv, tests, documentation updates, and generated bundles were used. | None. |

## AC Coverage

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | All three argv lists use `pull`, `--no-rebase`, `--ff-only`, `origin`, and the base. `rg -n "'pull', 'origin'\|'pull', '--ff-only'" src` returned no matches. |
| AC-2 | Met | Added `pull.rebase=true` and `branch.main.rebase=true` variants, both archiving the main-checkout edit successfully. |
| AC-3 | Met | With `pull.rebase=false` and `--allow-divergent-base`, ship stops after merge, prints the new pull and rebase guidance, and leaves local base at its original tip. Origin's tip remains at its pre-ship merged-PR tip and does not contain the local-only commit. |
| AC-4 | Met | A behind merged base with `pull.rebase=true` fast-forwards and archives accepted task-folder dirt. |
| AC-5 | Met | Post-merge-sync fast-forwards with `pull.rebase=true`; the unrelated dirty tracked edit survives. |
| AC-6 | Met | Updated the R2 exact-argv shim and AC-21 pull shim/step label. Both tests assert a marker created only inside the matching shim branch. |
| AC-7 | Met | Source diff changes only the three pull argv lists and failure-message text. No control flow or other source strings changed. |
| AC-8 | Met | Updated the Base fast-forward and post-merge-sync symptom documentation and both generated mirrors. `rg -n "pull --ff-only origin\|git pull origin <base>" docs templates .claude/skills` returned no matches. The exempt task-branch hint remains unchanged. |
| AC-9 | Met | `npm run build` completed and rebuilt both declared dist artifacts. A post-commit clean-diff check remains part of the orchestrator's commit/CI boundary; this phase does not commit. |

## Edge Cases Considered

- Both supported config keys that select rebase behavior are exercised at site 1.
- Site 1 divergence is exercised with explicit merge config and the divergent-base override; the local commit is neither merged nor rebased.
- Site 2 uses task-folder dirt accepted by merged cleanup, so an unrelated dirt refusal cannot mask the pull behavior.
- Site 3's dirty tracked file is untouched by the incoming fast-forward and is checked after synchronization.
- The updated failure shims are verified by marker files written only when their exact argv condition matches.

## Blockers

- None.

## Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-2 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='AC-2:' tests/run-task-ship-worktree-state-2.test.ts` | `e613554038ef4464fa4e49056d6ca5561ad7876e` | Both config variants stopped after merge with `git pull origin main failed: error: cannot pull with rebase: You have unstaged changes.` | Both variants pass in the focused regression run. |
| AC-3 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='AC-3: divergent base' tests/run-task-ship-worktree-state-2.test.ts` with the baseline site-1 argv temporarily restored | `e613554038ef4464fa4e49056d6ca5561ad7876e` | Local `main` tip differed from the captured pre-ship tip; the plain pull created a merge commit under `pull.rebase=false`. | With the new argv, local `main` remains at its original tip and ship stops with rebase guidance. |
| AC-4 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='AC-4: merged cleanup fast-forwards' tests/run-task-ship-worktree-state-2.test.ts` | `e613554038ef4464fa4e49056d6ca5561ad7876e` | Merged cleanup failed before the gate with `git pull --ff-only: error: cannot pull with rebase: You have unstaged changes.` | Fast-forward and archive pass with the new argv. |
| AC-5 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='task post-merge-sync fast-forwards with pull.rebase true' tests/task-cli.test.ts` | `e613554038ef4464fa4e49056d6ca5561ad7876e` | `taskPostMergeSync()` threw `Error: git pull failed` after Git reported it could not pull with rebase over unstaged changes. | The base fast-forwards and the unrelated dirty edit survives. |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | AC-2 asserts successful ship, no post-merge stop, and archived dirt; AC-3 asserts the unchanged local tip and stop guidance; AC-4 asserts fast-forward completion and archived dirt; AC-5 asserts origin equality and dirty-edit survival. Their pre-fix failures are recorded above. The R2 and AC-21 failure tests assert marker files created only by their matching shim conditions; the focused run passed those tests. |
| Restatement sweep | Searched source argv with `rg -n "'pull', 'origin'\|'pull', '--ff-only'" src` (no matches); searched doc/skill wording with `rg -n "pull --ff-only origin\|git pull origin <base>" docs templates .claude/skills` (no matches). `tests/run-task-ship-worktree-state.test.ts` contains an unchanged `pull --ff-only` worktree task-branch hint/refusal check, exempt by spec. `docs/release-process.md` pulls are also exempt. |
| Sibling parity | Checked the three base-pull paths: post-merge pull and merged-path sync in `src/orchestrator/main.ts`, plus post-merge-sync in `src/task/index.ts`. All use the same explicit flags; both `main.ts` failure-message paths name the new command. The separate worktree task-branch hint is outside this contract and remains unchanged. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | |
| `npm run type-check` | Pass | |
| `npm test` | Pass | 2,520 tests; 2,518 passed, 2 skipped, 0 failed. |
| `npm run build` | Pass | Rebuilt `dist/orchestrator/run-task.js` and `dist/cli/index.js`. |
| `npm run sync-templates:check` | Pass | All canon-managed files in sync. |
| `npm run docs-refs-check` | Pass | All refs OK. |
| `git diff --check` | Pass | No whitespace errors. |

## Ready for Review

- [x] All spec ACs met (see AC Coverage table above)
- [x] All applicable validation checks pass (no failures)
- [x] All deviations from plan documented with rationale

## Iteration 1 — addressing pre-flight rejection

### Changes

| File | What Changed |
|---|---|
| `tasks/ship-pull-ignore-user-config/handoff.md` | Escaped literal regex alternation pipes in the AC Coverage and baseline Self-Check tables so Markdown parses each row into its intended columns. |
| `tasks/ship-pull-ignore-user-config/done.md`, `tasks/ship-pull-ignore-user-config/metrics.md`, `tasks/ship-pull-ignore-user-config/notes.md`, `tasks/ship-pull-ignore-user-config/plan.md`, `tasks/ship-pull-ignore-user-config/pr-body.md`, `tasks/ship-pull-ignore-user-config/review.md`, `tasks/ship-pull-ignore-user-config/spec-review.md`, `tasks/ship-pull-ignore-user-config/spec.md`, `tasks/ship-pull-ignore-user-config/status.json` | Existing task lifecycle artifacts in the cumulative branch diff; this round changed only the handoff. Listed to reconcile the Changes tables with `git diff origin/main...HEAD --name-only`. |

### Findings addressed

- **Fix the handoff:** escaped literal `|` characters in the AC-1, AC-8, and baseline Self-Check search patterns. The Restatement sweep row now has exactly two cells; no implementation or tests changed.

### AC deltas

- None. The baseline AC coverage remains unchanged.

### Self-Check

| Check | Evidence |
|---|---|
| Restatement sweep | Rechecked the baseline table structure and reran `rg -n "'pull', 'origin'\|'pull', '--ff-only'" src` and `rg -n "pull --ff-only origin\|git pull origin <base>" docs templates .claude/skills`; both searches returned no matches. The exempt task-branch hint in `tests/run-task-ship-worktree-state.test.ts` and pulls in `docs/release-process.md` remain unchanged. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | |
| `npm run type-check` | Pass | |
| `npm test` | Pass | 2,520 tests; 2,518 passed, 2 skipped, 0 failed. |
| `npm run build` | Pass | `git diff --exit-code -- dist/` was clean after the fresh build. |
| `npm run sync-templates:check` | Pass | All canon-managed files in sync. |
| `npm run docs-refs-check` | Pass | All refs OK, including after the handoff update. |
| `git diff --check` | Pass | No whitespace errors. |
