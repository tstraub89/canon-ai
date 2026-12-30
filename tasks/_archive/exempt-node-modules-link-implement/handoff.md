# Implementation Handoff: exempt-node-modules-link-implement

> Author: implementer | Spec: `tasks/exempt-node-modules-link-implement/spec.md` | Plan: `tasks/exempt-node-modules-link-implement/plan.md`
>
> This baseline records Iteration 1. Append subsequent review rounds under their own iteration headings.

## Changes

| File | What Changed |
|---|---|
| `src/orchestrator/worktree.ts` | Moved the canonical dependency-link verifier here and added a silent porcelain-entry filter for implement checks. |
| `src/orchestrator/git.ts` | Filtered the uncommitted implement change set before deriving paths and accept advice. |
| `src/orchestrator/phases/implement.ts` | Filtered the direct revision status read. Continued revisions already use the shared change set. |
| `src/task/index.ts` | Filtered verified entries before implement accept applies its existing raw-line task-artifact classifier. |
| `src/orchestrator/main.ts` | Used the shared verifier for existing gates, auto-commit and retry. A listed verified link aborts before staging and identifies the task and path. |
| `tests/implement-change-gate.test.ts` | Covered first pass, reroute, accept advice, ordinary revisions and narrowness. |
| `tests/codex-failure-reason.test.ts` | Covered no-change and counted-commit revisions after a usage-limit continuation. |
| `tests/task-cli.test.ts` | Exercised real implement accept from the fixture main checkout with root and workspace links, dirty source, an empty diff and non-exempt entries. |
| `tests/run-task-safety-staging.test.ts` | Covered operator acceptance, empty handoff, pre-staging refusal, unlisted links, retry and a listed regular file. |
| `tests/run-task-safety-helpers.ts` | Added link-visible fixture support and moved the verifier import used by the existing gate tests. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Documented the exemption across implement checks and how to recover from a listed link. |
| `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | Documented that verified links need no cleanup before implement accept. |
| `dist/cli/index.js`, `dist/orchestrator/run-task.js` | Rebuilt the published CLI and orchestrator bundles. |

## Canon Governance

The authoritative provenance stamp is in `tasks/exempt-node-modules-link-implement/status.json`.

| Field | Source |
|---|---|
| Upstream repo | canon.upstream_repo |
| Upstream commit | canon.upstream_commit |
| Orchestrator commit | canon.orchestrator_commit |
| Codex CLI | canon.codex_cli |
| Claude Code | canon.claude_code |
| Canon version | canon.canon_version |

## Intent & Rationale

Git exposes canon’s dependency symlinks as untracked files when the ignore rule is directory-only. Implement now removes only verified links before classifying changes. The auto-commit path with a populated Changes table checks the listed paths against those same verified links before staging. A handoff that names a verified link receives a targeted recovery message.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| Reused the same link-visible implement fixture for accept and staging tests. It uses the eligible workspace packages/x throughout. | One fixture commits the directory-only ignore rule on main and asserts porcelain visibility before each test. Existing staging, push/PR and ship fixtures retain their assertions. | Covers AC-3, AC-5, AC-6 and AC-10. |
| Seeded the continued-revision fixture with an earlier source commit, and split the other-task-file classifier pin into link-visible and link-free cases. | The prior commit lets the old revision reach code review after bypassing the warning, free of a downstream handoff-coverage error. The link-free case isolates the existing classifier before and after the fix. | Covers both branches of AC-4 and proves the isolated classifier behavior. |
| Kept the porcelain path matcher private to the worktree module. | The moved verifier and workspace lookup are its only callers. | AC-7 uses one rule with the same import direction as planned. |
| Verified the baseline operator-accepted decision through its existing auto-commit caller, then additionally asserted the boolean once the function was exported. | The baseline function had no export. The auto-commit output exposes its skip decision while running the baseline implementation untouched. | AC-5 exercises both the caller and the exported function after the fix. |

## AC Coverage

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Workspace and root directory rows block with exit 2. The workspace reroute also blocks. |
| AC-2 | Met | Link-only advice omits the other-files and cleanup sentences and prints the forced accept command. Dirty-source advice names the unrelated file only. |
| AC-3 | Met | Root-only and root-plus-workspace fixtures accept a non-empty diff. Dirty source is reported by itself. An empty diff reaches the empty-diff refusal. |
| AC-4 | Met | Link-only ordinary and continued revisions warn, clear the implementer session and block with exit 2. An ordinary uncommitted source edit and a continued interrupted source commit each proceed. A regular file under another task still does not count as revision work. |
| AC-5 | Met | At the accepted HEAD the operator predicate returns true with only verified links dirty. An empty Changes table returns without staging or committing and still refuses when a real file is dirty, naming that file alone. |
| AC-6 | Met | Both gate and accept count each wrong-target symlink, regular file and staged symlink at the root and the eligible workspace. |
| AC-7 | Met | One verifier definition in `src/orchestrator/worktree.ts`. Neither implement caller, task accept, nor the worktree module imports the orchestrator entry point. |
| AC-8 | Met | Existing QA-end, push/PR and ship link tests passed. The staging test file has only added lines, and the other two files have zero diff. |
| AC-9 | Met | Pipeline docs and recovery guidance describe the exemption and listed-row recovery. Both mirrors passed sync validation. |
| AC-10 | Met | Listed root and workspace links refuse before staging, preserve HEAD and stay visible as untracked. The unlisted workspace neighbor stays out of the commit. Link-only retry returns false. A listed regular file commits. |

## Edge Cases Considered

- The verifier checks untracked status, expected workspace destination and resolved symlink target. The existing resolvable root symlink behavior in the main checkout is covered by the existing QA-end test.
- Committed and staged changes remain visible to the relevant classifiers. Raw status reads retain leading status whitespace. Accept still resolves symlinks for its task-artifact test.
- When one handoff row lists multiple paths, the refusal tells the operator to remove the link path from that row so the remaining paths stay listed.

## Blockers

- [ambiguity] Should AC-4’s other-task-file pin pass on the baseline even when the verified link is visible? The baseline counted the link independently. The link-free control passed both runs and pins the classifier by itself. The mixed case failed on the baseline and passed after link filtering, pinning the requested link-visible behavior.

## Red-First Evidence

The shared command for the baseline and fixed-code runs was executed in the task worktree.

```sh
node --test --import ./tests/md-loader-register.mjs --import tsx \
  --test-name-pattern='visible canon|regular file under another task|satisfies the implement change gate|implement accept refuses a|listed verified link|listed workspace file|listed regular file' \
  tests/implement-change-gate.test.ts tests/codex-failure-reason.test.ts \
  tests/task-cli.test.ts tests/run-task-safety-staging.test.ts
```

For the continued-revision baseline rerun, the same runner used `--test-name-pattern='continued revision with a visible canon link'` and `tests/codex-failure-reason.test.ts` after the fixture seeded the prior source commit.

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-1 | Shared command | `9ed8651b2fb9ce8bcb0d45d13effbb1dd0a36da5` | All three link-only gate cases returned 0 instead of 2. | All three return 2 and name the missing Affected File changes. |
| AC-2 | Shared command | `9ed8651b2fb9ce8bcb0d45d13effbb1dd0a36da5` | The clean-case reason listed node_modules as another change and as a cleanup target. The printed accept lacked the force flag. The dirty-source case listed both the link and the unrelated file. | Clean reason has no cleanup advice and prints the force flag. The dirty case names only the unrelated file. |
| AC-3 | Shared command | `9ed8651b2fb9ce8bcb0d45d13effbb1dd0a36da5` | Root and workspace cases returned 1 and listed the untracked links. The dirty-source case listed the link beside the source file. The empty-diff case hit the dirty guard first. | Both clean cases accept. The dirty and empty-diff cases report their own causes. |
| AC-4 | Shared command and continued-revision rerun | `9ed8651b2fb9ce8bcb0d45d13effbb1dd0a36da5` | The ordinary link-only revision returned 0. After the prior source commit was added to the continuation fixture, the resumed no-edit revision returned 0 and reached code review. | Both return 2, emit the existing warning and clear the saved session. The positive controls still proceed. |
| AC-5 | Shared command | `9ed8651b2fb9ce8bcb0d45d13effbb1dd0a36da5` | The accepted-HEAD caller fell through to the regular commit check instead of printing the operator-accepted skip. Empty Changes returned 1 with only the links and included them in the dirty-source error with real edits. | The predicate returns true and the caller reports the operator skip. Link-only empty Changes returns 0 with HEAD and index intact. The dirty error lists only the real source file. |
| AC-10 | Shared command | `9ed8651b2fb9ce8bcb0d45d13effbb1dd0a36da5` | Both listed-link cases committed the listed files and moved HEAD. Link-only retry returned true and ran the commit. | Both listed-link cases refuse with recovery text and preserve HEAD and the empty index. Retry returns false. The unlisted-link and listed-regular-file controls pass. |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | Red-first rows identify the verdict, reason, session or commit assertion that failed on the baseline. The positive controls in `tests/implement-change-gate.test.ts`, `tests/codex-failure-reason.test.ts`, `tests/task-cli.test.ts` and `tests/run-task-safety-staging.test.ts` pin the existing behavior: revision credit for real edits, the other-task classifier by itself, visible non-exempt entries still counted by gate and accept, and exact commit contents for legitimate handoff paths. All these controls passed against the baseline and fixed code. Every link-visible setup checks porcelain before entering the code under test. |
| Restatement sweep | Searched for node_modules, the old QA-end/Human Review exemption wording, Other files that did change, produced no source-file changes, working tree is not clean, retry messages and the verifier/change-set identifiers across source, tests, skills, docs and templates. Updated the pipeline guide, recovery skill and their mirrors. `docs/codebase-map.md` still accurately locates the worktree and implement flow. `docs/patterns.md` describes Git behavior and the existing human-review carve-out. `docs/decisions.md` still governs exact-file staging. `README.md` documents setup and sandbox behavior, and `CHANGELOG.md` records historical behavior. Existing assertions in `tests/recovery-hints.test.ts` and `tests/run-task-safety-scaffold-push.test.ts` remain accurate. No restatement outside scope required an edit. |
| Sibling parity | First pass and reroute use the filtered change set, continued revisions use it via their attempt ranges, and ordinary revisions filter their direct status read. Operator accept, empty Changes and review-entry retry all filter before their dirty decisions. Nonempty Changes checks listed links before staging. Existing post-stage checks already skip untracked paths and compare staged paths to the handoff. QA-end, push/PR and ship use the moved verifier with their existing warning behavior. Forced implement accept bypasses the same guard as before, review accept uses its own branch, and the first-worktree clean-base and artifact fix-up scope guards serve separate boundaries. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint exited 0. |
| `npm run type-check` | Pass | TypeScript exited 0. |
| `npm test` | Pass | 2,727 passed, zero failed. Two unrelated environment-gated cases skipped: the Linux doctor check and the supervising-checkout test that requires writes to the project Git directory. All affected link cases ran. |
| `npm run build` | Pass | Both bundles rebuilt and matched byte-for-byte on a second build. |
| `npm run sync-templates:check` | Pass | Both managed mirrors are in sync. |
| `npm run docs-refs-check` | Pass | All references OK. |
| Focused regression run | Pass | 35 passed, zero skipped. |
| Existing dependency-link gate selection | Pass | 36 passed, zero skipped in the staging, worktree/PR and ship suites. |
| Recovery hint registry | Pass | 14 passed in `tests/recovery-hints.test.ts`. |
| AC-7 structural checks and Affected Files comparison | Pass | One verifier definition, no forbidden entry-point imports, all 16 product files inside the Affected Files table, and clean whitespace check. |

## Ready for Review

- [x] All spec ACs met
- [x] All applicable validation checks pass
- [x] All deviations from plan documented

## Iteration 2 — addressing review round 1

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/worktree.ts` | Continue through eligible workspaces that share a canonical destination until one verifies the dependency link. |
| `tests/run-task-safety-helpers.ts` | Added a fixture with two eligible main-checkout workspaces, only the second installed, and a tracked alias from the first to the second in the task worktree. |
| `tests/implement-change-gate.test.ts` | Pinned the no-change block for the aliased workspace layout. |
| `tests/run-task-safety-staging.test.ts` | Added the alias layout to the listed-link pre-staging refusal cases. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Clarified the reroute handoff exception for verified links and the operator-accepted auto-commit skip condition. |
| `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | Added recovery instructions for a listed dependency link, including iteration Changes tables. |
| `dist/cli/index.js`, `dist/orchestrator/run-task.js` | Rebuilt both bundles with the verifier change. |

### Findings addressed

- **Finding 1, correctness bug** — Fixed in `src/orchestrator/worktree.ts:349`. A failed target probe for an earlier alias now leaves the actual workspace eligible for verification. The gate and listed-link auto-commit tests reproduce the prior failure and pass with the fix.
- **Finding 2, correctness bug** — Updated the Human Reroute guide and its mirror to tell implementers to leave verified links out of the handoff. The bundled prompt portion is still open under the scope blocker below.
- **Optional documentation nits** — Described the accepted-HEAD skip condition and added the recovery skill instructions. The Unicode-spelling, non-canonical handoff path, abort-message location and revision-coverage nits were deferred to keep the verifier fix focused on workspace alias ordering.

### AC deltas

- **AC-1** — The visible link in the aliased workspace layout cannot satisfy the affected directory row. The gate returns 2 with the no-change reason.
- **AC-10** — A handoff listing the visible link in the aliased workspace layout refuses before staging. The error names the link and its remedy. HEAD and the index remain intact and the link stays untracked.
- **AC-8 and AC-9** — Existing QA-end, push/PR and ship cases pass with their original assertions. The guide and recovery mirrors validate, including the Human Reroute clarification.

### Blockers

- [scope] Finding 2 still requires an edit to `src/orchestrator/prompts/templates/implement-reroute.md` and updates to its two expectations in `tests/run-task-prompts.golden.json`. Both files are outside the Affected Files cap. The prompt still instructs implementers to list all dirty files without excluding canon’s verified dependency links. `docs/patterns.md` also restates the reroute guidance without that exception. The architectural summary in `docs/architecture.md` describes QA-end allow-list admission but omits the separate verified-link exemption. Those files require scope approval before editing.

### Red-First Evidence

Both cases used this command before and after the verifier change.

```sh
node --test --import ./tests/md-loader-register.mjs --import tsx \
  --test-name-pattern='workspace alias' \
  tests/implement-change-gate.test.ts tests/run-task-safety-staging.test.ts
```

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-1 | Workspace alias selection above | `414453196f324c88bfcef4d4944cf4e6ced20bb5` | No qualifying work in the installed workspace, yet the gate returned 0 instead of 2. | Returns 2 and reports no Affected File changes. |
| AC-10 | Workspace alias selection above | `414453196f324c88bfcef4d4944cf4e6ced20bb5` | Auto-commit reported committing two files and advanced HEAD after the handoff listed the visible link. | Reports the listed link and row removal instructions, exits nonzero, preserves HEAD and the empty index, and leaves the link untracked. |

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | The baseline Red-First Evidence rows cover ordinary first pass and reroute gate verdicts, message and force advice, unforced accept, ordinary and continued revision verdicts and session state, operator acceptance and empty Changes behavior, and listed-link rejection and retry. This round’s red-first rows reproduce the failed gate and unintended commit in a shared-destination layout. Both now pass. Existing positives still verify real source changes, the other-task classifier, specific wrong-target, staged and regular entries, and the exact contents of legitimate commits. The alias fixture and the ordinary link-visible fixtures assert porcelain visibility before dispatch. |
| Restatement sweep | Searched source, templates, tests and guidance for node_modules, the former exemption wording, Other files that did change, produced no source-file changes, working tree is not clean, commit retry wording, the verifier/change-set identifiers, The Changes table must list every file, left out of the commit, stays out of the commit, and an untracked file is committed only. Updated the pipeline guide, recovery skill and mirrors, including the Human Reroute paragraph. The bundled reroute prompt, its two snapshot cases and the rationale in the patterns and architecture docs are recorded in the scope blocker. The codebase map still locates the relevant modules, README addresses setup, and CHANGELOG describes historical behavior. The recovery hint registry contains no reroute Changes-table wording pin. |
| Sibling parity | First pass, reroute and continued revisions use the filtered change set. Ordinary revisions filter their direct status read. Implement accept, the accepted-HEAD check, empty Changes and review-entry retry also filter before classification. The listed-link refusal runs before staging and the existing post-stage rules check tracked and staged files. All these paths, QA-end, push/PR and ship share the one verifier and therefore see the alias fix. The root-link rule, non-exempt classification, forced-accept bypass, review accept, first-worktree clean-base guard and artifact fix-up scope guard retain their respective rules. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint exited 0. |
| `npm run type-check` | Pass | TypeScript exited 0. |
| `npm test` | Pass | 2,729 passed, zero failed. The same two environment-gated cases skipped, for Linux doctor behavior and Git-directory writes. |
| `npm run build` | Pass | Both bundles rebuilt and matched byte-for-byte on a second build. |
| `npm run sync-templates:check` | Pass | Both managed documentation mirrors are in sync. |
| `npm run docs-refs-check` | Pass | All references OK. |
| Workspace alias selection | Pass | Both red-first regressions passed after the fix. |
| Existing dependency-link gate selection | Pass | 37 passed, zero skipped in the staging, worktree/PR and ship suites, including the added alias staging case. The cumulative diff against base adds tests and leaves existing link assertions intact. |
| AC-7 structural checks and Affected Files comparison | Pass | One verifier definition, no forbidden entry-point imports, cumulative Changes tables cover the branch diff, and the whitespace check is clean. |

## Operator follow-up — closing the round 2 spec gaps

The human chose to fix both gaps (R2-1, R2-2) by hand instead of rerouting. Claude made the edits and Codex reviewed them in two rounds, with one finding each. This resolves the `[scope]` Blocker in Iteration 2.

### Changes

| File | Change |
|---|---|
| `src/orchestrator/prompts/templates/implement-reroute.md` | R2-1: leave canon's untracked link out of the Changes table, except when the task removes a link the base branch tracks. |
| `tests/run-task-prompts.golden.json` | Regenerated for the prompt change. |
| `docs/patterns.md`, `docs/architecture.md` | R2-1: state the exception and the pre-staging stop. |
| `src/orchestrator/main.ts` | R2-2: the listed-link stop now explains how to remove a link git already tracks (commit by hand, then accept). Message text only. |
| `tests/run-task-safety-staging.test.ts`, `tests/recovery-hints.test.ts` | Two tests follow the printed recovery, with the link on the base branch and only on the task branch; registered the new hint. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Same recovery and exception. |
| `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | Same recovery. |
| `dist/orchestrator/run-task.js` | Rebuilt. |

### Codex findings

- "Commit only the removal" left accept blocked by other uncommitted edits. Fixed: commit the task's other changes too. Its second case, an empty branch diff, was left alone because accept's own error already points to `--force`.
- The prompt's "leave the link out" contradicted the tracked-removal case. Fixed with an exception. Codex has not reviewed that last wording fix.

### Validation

`npm test`: 2,732 passed, 1 skipped, zero failed. `npm run lint`, `npm run type-check`, `npm run build`, `npm run sync-templates:check` and `npm run docs-refs-check` pass.
