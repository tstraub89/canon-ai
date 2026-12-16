# Implementation Handoff: ship-pull-ignore-user-config

> Author: implementer | Spec: `tasks/ship-pull-ignore-user-config/spec.md` | Plan: `tasks/ship-pull-ignore-user-config/plan.md`

## Changes

| File | What Changed |
|---|---|
| `.claude/skills/canon-pipeline/recovery.md` | Updated the post-merge pull command to include `--no-autostash`. |
| `dist/cli/index.js` | Rebuilt post-merge-sync bundle with the pinned pull argv. |
| `dist/orchestrator/run-task.js` | Rebuilt orchestrator bundle with the pinned pull argv and A-2 merged-retry guard. |
| `docs/pipeline-orchestrator.md` | Documented the pinned pull command and the merged-retry keep/discard recovery. |
| `src/orchestrator/main.ts` | Added `--no-autostash` to both pulls; changed unarchived-edit reporting into a pre-archive refusal for unsafe differing edits. |
| `src/task/index.ts` | Added `--no-autostash` to post-merge-sync and corrected its comment. |
| `templates/.claude/skills/canon-pipeline/recovery.md` | Synced mirror of the recovery skill. |
| `templates/docs/pipeline-orchestrator.md` | Synced mirror of the shipping documentation. |
| `tests/run-task-ship-worktree-state-2.test.ts` | Added A-1/A-2 red-first regressions; updated pull shims and merged-cleanup expectations affected by A-2. |
| `tests/run-task-ship-worktree-state.test.ts` | Updated merged-cleanup test to assert refusal preserves omitted task edits while still reporting code edits. |
| `tests/task-cli.test.ts` | Existing original-pass AC-5 coverage for the post-merge-sync argv; carried forward in the cumulative diff. |
| `tasks/ship-pull-ignore-user-config/done.md` | Existing task lifecycle artifact in the cumulative branch diff. |
| `tasks/ship-pull-ignore-user-config/handoff.md` | Rewritten as the complete current implementation record. |
| `tasks/ship-pull-ignore-user-config/lessons.md` | Existing task lifecycle artifact in the cumulative branch diff. |
| `tasks/ship-pull-ignore-user-config/metrics.md` | Existing task lifecycle artifact in the cumulative branch diff. |
| `tasks/ship-pull-ignore-user-config/notes.md` | Existing phase notes, including the reroute mechanism choice. |
| `tasks/ship-pull-ignore-user-config/plan.md` | Existing plan plus the A-2 mechanism choice and reroute steps. |
| `tasks/ship-pull-ignore-user-config/pr-body.md` | Existing task lifecycle artifact in the cumulative branch diff. |
| `tasks/ship-pull-ignore-user-config/quality-log.md` | Existing task lifecycle artifact in the cumulative branch diff. |
| `tasks/ship-pull-ignore-user-config/review-cold-codex-run-1.md` | Existing task lifecycle artifact in the cumulative branch diff. |
| `tasks/ship-pull-ignore-user-config/review-cold-codex.md` | Existing task lifecycle artifact in the cumulative branch diff. |
| `tasks/ship-pull-ignore-user-config/review-prior-1.md` | Archived prior review supplied for this reroute. |
| `tasks/ship-pull-ignore-user-config/review.md` | Existing review artifact in the cumulative branch diff. |
| `tasks/ship-pull-ignore-user-config/spec-review.md` | Existing task lifecycle artifact in the cumulative branch diff. |
| `tasks/ship-pull-ignore-user-config/spec.md` | Human-amended spec for reroute round 1. |
| `tasks/ship-pull-ignore-user-config/status.json` | Existing task lifecycle artifact in the cumulative branch diff. |

## Intent & Rationale

All three base pulls now use `pull --no-rebase --ff-only --no-autostash origin <base>`, so inherited rebase, fast-forward, and autostash settings cannot change the pull outcome. The post-merge error messages and adopter guidance use the same command.

A-2 uses the plan’s mechanism (b): on the merged-live cleanup path, canon refuses before the archive, hook, or worktree teardown if task-folder edits in the live worktree differ from the main checkout. It lists the paths and gives instructions to copy them into the main checkout or deliberately restore/remove them in the worktree. Ignored additions covered by the existing R4 behavior remain allowed, and unreadable worktree state keeps the existing warning path.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| None. | Used the amended plan’s stop-before-teardown mechanism (b), including its ignored-addition exception. | A-2 met. |

## AC Coverage

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | All three git argv lists are exactly `'pull', '--no-rebase', '--ff-only', '--no-autostash', 'origin', <base>`. `rg -n "'pull', 'origin'\|'pull', '--ff-only'" src` returned no matches. |
| AC-2 | Met | Both `pull.rebase=true` and `branch.main.rebase=true` cases still assert clean completion and archive the accepted main-checkout edit. Original red-first evidence is carried below. |
| AC-3 | Met | Explicit merge config plus `--allow-divergent-base` stops after merge; local base remains at its pre-ship tip and the new pull command and rebase guidance are named. |
| AC-4 | Met | Merged-path fast-forward with rebase configured completes and archives accepted main-checkout dirt. |
| AC-5 | Met | Post-merge-sync fast-forwards with rebase configured and preserves unrelated tracked dirt. |
| AC-6 | Met | Updated R2 and AC-21 exact-argv shims still write their firing markers; both are exercised. AC-21 also checks the updated step label. |
| AC-7 | Met | Original pull behavior is unchanged except for the command flags; the amended A-2 adds only the necessary merged-live refusal before teardown. |
| AC-8 | Met | Updated `docs/pipeline-orchestrator.md`, `.claude/skills/canon-pipeline/recovery.md`, and both canon-managed mirrors. The only remaining `pull --ff-only origin` references are the explicitly exempt task-branch pull hint in `src/orchestrator/main.ts` and its test in `tests/run-task-ship-worktree-state.test.ts`. |
| AC-9 | Met | `npm run build` rebuilt both declared bundles. They contain the new pull argv and A-2 guard. The orchestrator owns the post-commit `git diff --exit-code -- dist/` check; this phase leaves the generated dist changes for that commit boundary. |
| A-1 | Met | All three pulls include `--no-autostash`; the regression test uses the specified three config values and overlapping dirty tracked file, verifies the existing pull-failure stop, no stash entry, and no `UU` path. |
| A-2 | Met | Plan records mechanism (b). The red-first scenario stops at site 1, rebases as instructed, then verifies retry refusal names the worktree-only handoff, gives keep/discard guidance, retains the worktree/edit, and completes after copying the edit to the main checkout. |
| A-3 | Met | Fresh build updated `dist/`; both managed documentation mirrors pass the sync check. |

## Edge Cases Considered

- Site 1 config has `pull.rebase=true`, `merge.autostash=true`, and `rebase.autostash=false`, with a local tracked status edit overlapping the incoming fast-forward.
- A-2 uses a valid canon scaffold commit as the unpushed base commit so the first ship reaches the intended pull stop; the retry rebases as directed.
- The merged-retry refusal excludes ignored additions to preserve R4’s warning-and-complete behavior for a differing ignored main-checkout copy.
- Existing merged-cleanup tests that deliberately left task-folder edits in the worktree now verify the refusal and retention; tests focused on other behavior clear or resolve those edits before proceeding.

## Blockers

- None.

## Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-2 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='AC-2:' tests/run-task-ship-worktree-state-2.test.ts` | `e613554038ef4464fa4e49056d6ca5561ad7876e` | Both config variants stopped after merge with `git pull origin main failed: error: cannot pull with rebase: You have unstaged changes.` | Both variants pass with the pinned argv. |
| AC-3 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='AC-3: divergent base' tests/run-task-ship-worktree-state-2.test.ts` with the baseline site-1 argv temporarily restored | `e613554038ef4464fa4e49056d6ca5561ad7876e` | Local `main` tip changed because the plain pull created a merge commit under `pull.rebase=false`. | Local `main` remains at its original tip; ship stops with rebase guidance. |
| AC-4 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='AC-4: merged cleanup fast-forwards' tests/run-task-ship-worktree-state-2.test.ts` | `e613554038ef4464fa4e49056d6ca5561ad7876e` | Merged cleanup failed before the gate with `git pull --ff-only: error: cannot pull with rebase: You have unstaged changes.` | Fast-forward and archive pass with the pinned argv. |
| AC-5 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='task post-merge-sync fast-forwards with pull.rebase true' tests/task-cli.test.ts` | `e613554038ef4464fa4e49056d6ca5561ad7876e` | `taskPostMergeSync()` threw `Error: git pull failed` after Git refused to pull over unstaged changes. | The base fast-forwards and the unrelated dirty edit survives. |
| A-1 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='A-1 \(red-first\)\|A-2 \(red-first\)' tests/run-task-ship-worktree-state-2.test.ts` | `42c6743de9c60d1edd586cad93fb930d83ba86bc` | The test observed exit 0, an `autostash` entry, and the merged cleanup completing despite the overlapping conflict. | Pass: ship stops through the pull-failure path, creates no stash entry, and leaves no `UU` path. |
| A-2 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='A-1 \(red-first\)\|A-2 \(red-first\)' tests/run-task-ship-worktree-state-2.test.ts` | `42c6743de9c60d1edd586cad93fb930d83ba86bc` | After the instructed rebase, retry exited 0; the edit was absent from the archive and the worktree had been removed. | Pass: retry refuses before teardown, names the file and both recovery choices, retains the edit, then completes after copying it to the main checkout. |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | A-1 pins the pull-failure message, absence of an autostash entry, absence of `UU`, and has the recorded pre-fix exit-0/autostash failure. A-2 pins both recovery choices, the named handoff, retained worktree/edit, and successful archive after copying; its pre-fix run recorded the edit missing from both archive and removed worktree. Existing AC-2 through AC-5 tests keep their result/state assertions. R2 and AC-21 assert marker files written only inside exact-argv shims. Updated merged-cleanup tests assert refusal before archive and preserved worktree state, or explicitly resolve/remove unrelated worktree dirt before testing their original gate/scaffold behavior. |
| Restatement sweep | Searched source argv with `rg -n "'pull', 'origin'\|'pull', '--ff-only'" src` (no hits); searched old command text with `rg -n --fixed-strings "git pull --no-rebase --ff-only origin" src docs templates .claude/skills tests` and `rg -n --fixed-strings "pull --no-rebase --ff-only origin" src docs templates .claude/skills tests` (no hits). Search for `pull --ff-only origin` leaves only the declared task-branch hint in `src/orchestrator/main.ts` and its assertion in `tests/run-task-ship-worktree-state.test.ts`; both are outside the base-pull contract. The command and A-2 recovery text are synchronized in both docs mirrors. |
| Sibling parity | Checked all three base-pull call sites in `src/orchestrator/main.ts` (site 1 and merged-path site 2) and `src/task/index.ts` (site 3); all use the same argv. The only caller of `checkUnarchivedShipEdits` is the merged-live cleanup loop. The ignored-addition path remains deliberately exempt and R4 passes. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| Focused ship/worktree/task CLI suites | Pass | 246 tests passed across `tests/run-task-ship-worktree-state.test.ts`, `tests/run-task-ship-worktree-state-2.test.ts`, and `tests/task-cli.test.ts`. |
| `npm test` | Pass | 2,523 tests; 2,521 passed, 2 skipped, 0 failed. |
| `npm run lint` | Pass | |
| `npm run type-check` | Pass | |
| `npm run build` | Pass | Fresh build generated `dist/orchestrator/run-task.js` and `dist/cli/index.js`; both contain the amended argv. |
| `npm run sync-templates:check` | Pass | All canon-managed files in sync. |
| `npm run docs-refs-check` | Pass | All refs OK. |
| `git diff --check` | Pass | No whitespace errors. |

## Ready for Review

- [x] All original and amended ACs are met (see AC Coverage).
- [x] All required validation checks pass.
- [x] A-2 mechanism choice is recorded in `tasks/ship-pull-ignore-user-config/plan.md`.
