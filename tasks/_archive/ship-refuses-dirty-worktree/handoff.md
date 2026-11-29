# Implementation Handoff: ship-refuses-dirty-worktree

> Author: Codex | Spec: `tasks/ship-refuses-dirty-worktree/spec.md` | Plan: `tasks/ship-refuses-dirty-worktree/plan.md` | Reroute 2

## Changes

| File | What Changed |
|---|---|
| `src/orchestrator/main.ts` | Validates live worktree phase entries and open-PR status, code paths, branch and tip. Builds each carry with a temporary Git index, checks the merged task trees, and applies all patches together. Already merged tasks gate and archive from the main checkout. Base admission uses the scaffold classifier and a shipped-folder tip diff. Recovery splits all partially shipped bundle tasks into retry groups and restores preserved telemetry. Ship validates task IDs before live status reads and skips detached heartbeat startup. |
| `src/orchestrator/telemetry-fold.ts` | Consumes a carried worktree fragment only when it matches the folded copy. Reports retained copies and keeps all-or-nothing rollback, including executable modes and symlinks. |
| `src/orchestrator/cli.ts` | Describes open-PR carry, merged-state base admission, and the rebase remedy in run help. |
| `tests/run-task-ship-helpers.ts` | Uses real linked worktrees and a bare origin, with controlled task and base changes, including local-only commits and renames. Checks the staged tree and actual REST merge requests. |
| `tests/run-task-ship-worktree-state.test.ts` | Covers open carry and gates, worktree and code guards, runtime links and files, shared worktrees, and unchanged Other behavior. |
| `tests/run-task-ship-worktree-state-2.test.ts` | Covers externally merged cleanup, admission and publishing, partial and mixed bundles, main-checkout dirt, phase recovery, and failure injection before and after the merge. |
| `tests/run-task-ship-docs-fold.test.ts` | Pins retained fragments and mode/symlink-preserving rollback at the fold boundary. |
| `tests/run-task-safety-worktrees-pr.test.ts` | Keeps the full-send-to-ship regression with a real worktree. Moves the ship-specific probe cases to the split ship suite. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Documents carry, merged-state admission and publishing, partial-bundle retry, and telemetry recovery. |
| `.claude/skills/canon-pipeline/SKILL.md`, `templates/.claude/skills/canon-pipeline/SKILL.md` | Documents the first-PR and open-PR checklist, where to resolve checks and phases, and how to recover a diverged base. |
| `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | Documents merged phase repair and the rebase route for diverged task shipping. |
| `docs/decisions.md` | Records the merged-state scaffold admission and the archive push in the scaffold-push decision. |
| `dist/orchestrator/run-task.js`, `dist/cli/index.js` | Regenerated from source. |

The pipeline owns the task-local amendment, plan, reviews, status, metrics, notes and this handoff. They stay out of the implementation Changes table under the task-artifact exemption in `src/orchestrator/main.ts` and `src/orchestrator/validation.ts`.

## Canon Governance

The authoritative provenance is the `canon` object in `tasks/ship-refuses-dirty-worktree/status.json`.

| Field | Source |
|---|---|
| Upstream repo | `status.json.canon.upstream_repo` |
| Upstream commit | `status.json.canon.upstream_commit` |
| Orchestrator commit | `status.json.canon.orchestrator_commit` |
| Codex CLI | `status.json.canon.codex_cli` |
| Claude Code | `status.json.canon.claude_code` |
| Canon version | `status.json.canon.canon_version` |

## Intent & Rationale

An open PR goes through GitHub as before. Git generates a task-only patch from the working copy and applies it after the updated base has the expected task trees. When the PR already merged, the main checkout supplies the phase, gate artifacts, and archive after synchronization. That also makes a retry after an interrupted carry read the previously applied files. Merged cleanup can start from an ahead-only base if every local-only commit is canon-safe and its tip preserves the shipped task folders. The existing archive push publishes the admitted commits. A diverged base has a separate rebase remedy. A partial merge prints commands for the confirmed merged group, still-open PRs, and each unproven task.

In `tasks/ship-refuses-dirty-worktree/review-prior-1.md`, C15–C16 concerned the removed per-path resolver and mirror. C17 is covered by live phase-entry validation, C18 by whole-worktree flagged path checks, and C19 by comparing fragment identity before consuming the worktree copy.

See `tasks/ship-refuses-dirty-worktree/review-prior-2.md` for the prior review. F1 uses the tested autostash rebase, F3 is covered by all three retry groups, and Amendment Round 2 resolves S2 by admitting safe ahead-only bases. The first-PR checklist, main-checkout phase repair, partial-carry rollback and post-merge pull recovery from earlier review rounds remain covered. S1 stays a post-ship documentation follow-up.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| Extended `assertLocalBaseInSyncWithOrigin` with strict mode. | Shares the existing sync path. This round passes all shipped task IDs to the strict mode, whose tip diff must protect the entire invocation. | AC-12, AC-21 and AC-22 pin both sync paths. |
| Passed the existing telemetry restoration callback into the post-merge helper refusals. | A helper can exit before its caller unwinds. D8 requires restoration even on helper refusal and without a carry. | AC-9 and AC-17 assert preserved telemetry before retry. |
| Parse the generated patch with read-only `git apply --numstat` before merging. | The tree diff supplies the candidate path list. Parsing the patch itself catches malformed output before the merge. | AC-18 injects malformed patch data and checks there is no merge request. |
| Read freshly carried status in the main checkout after apply. | The archive and post-merge readers then agree on the carried folder. | AC-2 verifies the edited field and final phase in the committed archive. |
| Reused `findMergedPRNumber` as the base-filtered listing adapter. | The adapter returns no number for an absent or unreadable listing. Recovery then places the task in the individual unproven group. The separate PR detail read still confirms merged state and base. | AC-23 covers a previously merged task and a closed unmerged task. |
| Separated probe failures from the shared base-admission hint. | Probe errors name the operation. The diverged refusal and the cleanup hint share the shell-quoted rebase command. Only flag documentation describes the flag exception. | AC-22 and AC-24 cover both kinds of output. |

## AC Coverage

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | A worktree-only Pass is committed in the archive. The exact REST merge request and absence of task-branch pushes are asserted. |
| AC-2 | Met | Table checks untracked, deleted, renamed, mode, symlink, binary, staged-plus-unstaged, assume-unchanged, CRLF, whitespace and non-ASCII names, Markdown hard breaks and the final status. A sparse checkout keeps the omitted file. The post-merge hook checks both ignored sidecars and Git excludes the sidecar from the archive commit. |
| AC-3 | Met | The configured hook reads the carried handoff, follow-up output uses the worktree row, and a fragment emitted by the actual QA phase command is folded once. |
| AC-4 | Met | A base commit changes the task tree before the squash. Ship stops post-merge before carry, hook or fold, restores sibling telemetry, and retries via merged cleanup. |
| AC-5 | Met | An externally merged, behind-base fixture fast-forwards before refusing the merged pending row. The worktree's completed phase cannot bypass the gate or override the merged title. Editing the main handoff and retrying succeeds. |
| AC-6 | Met | Code refusals cover tracked, untracked, foreign-task, assume-unchanged edits, removals and mode changes, present skip-worktree edits, and embedded repos. Verified links and absent skip-worktree paths with one or both flags ship. |
| AC-7 | Met | Behind, detached, other branch and combined refusal fixtures check the recovery commands and unchanged checkouts. The branch-at-tip case ships after a real pull. |
| AC-8 | Met | Unstaged and staged-only main dirt refuse before the gate, all conflicting bundle paths are named, ignored sidecars are accepted, and a clean worktree leaves the original main-only archive behavior. |
| AC-9 | Met | A merge-proof failure preserves shared-doc dirt and applied files. Retry archives those files with no omitted-edit warning. Forced partial apply restores a changed path and removes a patch addition before retry. |
| AC-10 | Met | Both PR states name the broken worktree status, omit stacks, and distinguish committed repair from restoration. In-place repair after merge ships without a new task-branch commit. Tests cover missing status, invalid JSON, missing/null/non-object phases and a string entry. |
| AC-11 | Met | Open and merged hints point at the gate's actual task folder. Direct phase close and worktree-disabled ship retain the shared message. |
| AC-12 | Met | No forge, no PR and unreadable open-listing output match the pinned baseline after timestamp normalization. |
| AC-13 | Met | Content- and mode-different fragments remain at the fold boundary and are reported. Forced unlink failure restores logs, bytes, modes and symlink targets in both checkouts. |
| AC-14 | Met | Full-send and plain-run stamp writers precede ship in real worktrees. Both tests inspect the archived status. |
| AC-15 | Met | Existing worktree-disabled, orphaned and override fixtures remain covered by the full suite. |
| AC-16 | Met | Two tasks in one worktree archive both edits. One outside code path produces one refusal. |
| AC-17 | Met | Merge rejection leaves both checkouts unchanged. Proof-failure fixtures restore telemetry with and without carry. Existing forced-rename recovery still preserves folded logs. Post-merge pull and remote deletion tests pin the shared failure route. |
| AC-18 | Met | Pre-merge probes name their failure with no merge request. Post-merge probes restore the checkout and sibling telemetry, and skip the hook, fold and archive. Broken merged-state patch probe warns and continues. |
| AC-19 | Met | The no-merge assertion rejects a REST merge call. AC-1 checks its exact, unchanged syntax. |
| AC-20 | Met | The flag table, run help, shipping guide, both recovery surfaces and generated mirrors match the amended workflow. The checklist covers the first PR and open-PR ship. |
| AC-21 | Met | Strict sync refuses on fetch, behind-count or fast-forward failure, a mixed bundle reports both task groups, and phase repair using the documented override updates and archives main while a live worktree still has its original status. |
| AC-22 | Met | Both flag settings admit a scaffold on an ahead-only base, read the merged handoff, and publish the scaffold and archive. The diverged fixture follows the autostash rebase and preserves sibling telemetry. Shipped-folder edit, rename-out, ordinary code and failed diff each refuse before the gate, naming the relevant path, commit or probe. |
| AC-23 | Met | Four tasks produce merged-group, open-group and individual unproven commands. The real merged retry archives both merged tasks without another merge request and preserves the other tasks. |
| AC-24 | Met | Runtime, help, flag table, shipping guide, skill and recovery mirrors describe the admitted ahead-only base and the autostash rebase. The scaffold-push decision and remote-boundary docs explain how the archive push publishes those commits. |

## Edge Cases Considered

- Case-only renames on case-insensitive filesystems are outside the amendment. The prior resolver and its case-alias tests are superseded.
- Missing sparse entries are read from worktree HEAD into the temporary index. They remain absent from the worktree and present in the committed archive.
- Reported fragment retention is at the fold boundary. Usual worktree teardown and the existing post-fold manual recovery still follow.
- A remote that rejects direct pushes can still reject the archive push after teardown. D4.5 retains that behavior.
- A `worktree: false` task, an orphan and a tasks override keep their existing ship path. The separate `canon task phase` override already works and required no source change.

## Blockers

- [ambiguity] AC-2 says the ignored runtime file is neither archived nor deleted, while the amendment keeps normal worktree teardown. I treated that as excluding it from the patch and archive commit and leaving both checkout copies untouched until normal teardown. The hook verifies both copies before teardown.
- [scope] `README.md` shipping summaries and the flag row remain outside Affected Files. S1 is assigned to QA as a post-ship docs follow-up. Include the ahead-only rule and open-PR carry and refusal conditions there.
- [scope] Amendment Round 2 admits the scaffold-push decision in `docs/decisions.md`. The worktree-canonical section remains a separate QA follow-up for the open-only carry and merged main-checkout gate.
- [ambiguity] For a partial merge, the merged group receives the omitted-carry hint when one of its members has an unapplied patch. The still-open group's separate command can still carry its worktree changes after its merge.

## Red-First Evidence

Amendment Round 1 uses `a66e74e` for AC-1, AC-5, AC-6, AC-7 and AC-10, with its separate baseline for AC-13. Amendment Round 2 uses `5463c21`. Historical rows describe the contract at the time and are retained when their wording or behavior was superseded.

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-1 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='red-first\|AC-9 baseline' tests/run-task-ship-worktree-state.test.ts` | `a66e74e1cb3daeab46398a5aaae5362bda5db8e2` | Exit 0 with archived `human_pending` instead of `Pass`. | Pass. |
| Former AC-2 | Same command | `a66e74e1cb3daeab46398a5aaae5362bda5db8e2` | External cleanup exited 0 with the pending row. | Passed under the superseded requirement. AC-5 now expects the merged gate to refuse. |
| AC-6, original rows | Same command | `a66e74e1cb3daeab46398a5aaae5362bda5db8e2` | All three dirty code cases merged PR 42 and exited 0. | Pass. |
| AC-7 | Same command | `a66e74e1cb3daeab46398a5aaae5362bda5db8e2` | All four off-tip or combined cases merged and exited 0. | Pass. |
| AC-10, original rows | Same command | `a66e74e1cb3daeab46398a5aaae5362bda5db8e2` | Missing status fell through to the scaffold phase guard. Malformed JSON raised a stack trace. | Pass. |
| Former AC-17 (i)–(iv) | Same command | `a66e74e1cb3daeab46398a5aaae5362bda5db8e2` | All eight independent main-edit cases shipped with exit 0. | Passed under the superseded requirement. AC-8 now scopes the refusal to open-PR carry candidates. |
| AC-10, committed repair | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='red-first\|round 1\|AC-3\|merged-PR cleanup' tests/run-task-ship-worktree-state.test.ts` | `ff5a36970bd145e5b57254bad7fde20433e214a4` | The committed-invalid cases offered an unusable HEAD restore. | Pass. |
| AC-1 and former AC-17, stronger assertions | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='red-first AC-(1:\|17:)' tests/run-task-ship-worktree-state.test.ts` | `a66e74e1cb3daeab46398a5aaae5362bda5db8e2` | AC-1 archived the pending row. All eight former AC-17 cases still shipped. | AC-1 passes. Former AC-17 expectations have been superseded. |
| Prior review C10–C14 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='round 2:' tests/run-task-ship-worktree-state.test.ts` | `7252191386c6407ec96668c39a1febe93ebc0768` | Six former resolver regressions failed, including hidden flags, an invalid filename, a parent obstruction and case/normalization cases. | Passed in round 2. The Git patch and amendment supersede the old resolver tests. |
| AC-5, AC-6 and AC-10 amendment rows | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='red-first (AC-5:\|AC-6: refuses (assume\|skip\|embedded)\|AC-10:.*(phases\|phase entry))' tests/run-task-ship-worktree-state.test.ts tests/run-task-ship-worktree-state-2.test.ts` | `a66e74e1cb3daeab46398a5aaae5362bda5db8e2` | The external merge shipped despite the pending merged row. Each of the five new code variants shipped. Missing/null phases threw in phase derivation, non-object phases reached the wrong-phase guard, and the string phase entry threw after teardown. | Pass. |
| Supplemental repeat of AC-1, AC-5–7 and AC-10 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='red-first AC-(1\|5\|6\|7\|10):' tests/run-task-ship-worktree-state.test.ts tests/run-task-ship-worktree-state-2.test.ts` | `a66e74e1cb3daeab46398a5aaae5362bda5db8e2` | All 28 red-first rows failed on the original source after strengthening the worktree and push assertions. | All 28 pass. |
| AC-13 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='red-first AC-13' tests/run-task-ship-docs-fold.test.ts` | `c05d6a6a4d67cc37787971e9d5a73ef166ddca81` | Applying the plan deleted the worktree fragment even though it had different bytes. | Pass for different bytes and mode, including the reported path. |
| C1–C2, R1–R2, AC-4 and AC-21 diagnostics | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='C1:\|R[12]:\|AC-4:\|AC-21: documented' tests/run-task-ship-worktree-state-2.test.ts` | `62f9b5119abfcea08d6b9fe95afbb93520032b83` | All seven assertions failed. Both strict-base cases lacked actionable exact-base guidance. Help and carry stop omitted the exception. The phase refusal omitted the archive source and override. The committed status advice omitted the merged case and the pull error omitted merge success and carry context. | All seven passed with the runtime, help and recovery updates. |
| B1, B2, R6 and AC-21 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='B[12]:\|C1:.*ahead and behind\|AC-21: a mixed' tests/run-task-ship-worktree-state-2.test.ts` | `97ec5355b72ea32a99170339c460ed4f9dd14638` | Five assertions failed as intended. The partial-merge message asked for the same bundle, remote deletion failure omitted merge progress and carry, the diverged branch offered a push, the mixed guard called a prior merge external, and the checklist lacked a first-PR instruction. | All five pass. The regression subset also passed the existing carry stop and post-merge pull retry. |
| AC-22(a–e), AC-23 and AC-24 help | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='AC-22\|AC-23\|AC-24: run help' tests/run-task-ship-worktree-state-2.test.ts` | `5463c21c4d9b70a65fee0a6221276a156c2edb3f` | All nine failed as expected. Safe ahead-only cleanup exited 1 with and without the flag, diverged cleanup pointed to post-merge-sync, unsafe commits and paths and the failed diff lacked their diagnostics, the partial retry omitted c and d, and the help required exact equality. | All nine pass. The enlarged targeted run also passed the D6, rejected remote deletion, partial merge and pull retry cases. |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | Earlier red runs pin the archived Pass, worktree status, hidden code, tip refusals, merged gate and retained fragments. `tests/run-task-ship-worktree-state.test.ts` checks committed paths, modes and bytes, hook and follow-up readers, QA and stamp writers, shared-worktree carry, and verbatim Other-state refusals. `tests/run-task-ship-worktree-state-2.test.ts` pins failed probes, containment, status repair, carry and telemetry preservation, and the three retry groups. The nine new red checks distinguish the historic equality rule from the classifier, rename-disabled tip check and post-rebase publication. They also verify the earlier-merged archive, unproven-task isolation and help. `tests/run-task-ship-docs-fold.test.ts` checks fold retention, byte/mode/link rollback and manual recovery. `tests/run-task-safety-worktrees-pr.test.ts` stages the actual full-send state before ship. |
| Restatement sweep | Searched for `must match origin`, `bases must match`, `exactly before`, `in sync`, `post-merge-sync`, `does not push the scaffold`, `--allow-divergent-base`, `later PR fails`, and `Merge not proven`, along with the earlier gate, phase and fold wording. Updated the shared runtime clause, command help, flag table, remote-boundary and cleanup sections, skills, managed mirrors and the scaffold decision. Remaining post-merge-sync references document the separate command or release and telemetry-only paths. `README.md` is S1, the root worktree-canonical decision is assigned to QA, and prior changelog entries are historical. `docs/product-context.md` describes the usual open-PR flow and `docs/patterns.md` the separate pre-QA edit boundary. |
| Sibling parity | Only merged cleanup with a live worktree uses the ahead-only admission check. The checked commit classifier is shared with `--pr`, and publication uses the existing archive push and post-merge hook. Equal and behind-only bases retain their strict path. `--allow-divergent-base` applies on its existing non-strict paths. The live mixed-bundle refusal, wrong-phase and gate hints, direct phase close, dry run, watch, `--push` and full-send keep their separate entry points. Stop-time PR reads are limited to retry grouping after a confirmed merge. The groups cover every invocation task, and unapplied-carry guidance is scoped to merged patches. Other-state output, forge proof, worktree-disabled/orphaned and override paths, and post-fold manual recovery remain covered. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint. |
| `npm run type-check` | Pass | TypeScript compile checks. |
| `npm run build` | Pass | Both tracked bundles regenerated from the final source. |
| `npm run sync-templates:check` | Pass | Canon-managed files match their mirrors. |
| `npm run docs-refs-check` | Pass | Repository references resolve. |
| `npm test` | Pass | 2,453 passed. 1 linked-worktree test skipped because the sandbox restricts Git metadata writes. |
| Focused worktree ship suites | Pass | 122 passed across both worktree suites. |
| `git diff --check` | Pass | No whitespace errors. |

## Ready for Review

- [x] All amended ACs covered.
- [x] Deviations documented.
- [x] All applicable validation checks pass.

## Iteration 2 — addressing review round 1

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/main.ts` | Seeds the carry's temporary index with Git-tracked ignored paths and reads their working bytes. Stages exact ignored additions after the archive move and recognizes matching main-checkout copies on merged retry. Uses fully qualified refs and a revision separator for the merged-cleanup tip diff. |
| `dist/orchestrator/run-task.js` | Regenerated the ship runtime from source. |
| `tests/run-task-ship-worktree-state.test.ts` | Checks that a staged rename and a force-added edit under ignored names are in the archive commit, with the working bytes and without the old name or an unrelated ignored file. |
| `tests/run-task-ship-worktree-state-2.test.ts` | Checks that an ignored carry survives a merge-proof stop and retry. Puts a tracked file named `main` in both ahead-only admission cases. Rejects the whole-bundle retry command. |

### Findings addressed

- F1, correctness bug. Git-tracked ignored names survive both the temporary-index snapshot and the archive move. After an interrupted carry, merged cleanup uses the copy already present in the main checkout when it matches the worktree addition.
- F2, correctness bug. The tip diff compares the fetched remote-tracking ref with the checked-out branch ref. A same-named tracked file no longer interferes with admission, with either flag setting.
- N3, optional test cleanup. The AC-23 test rejects the full four-task command in addition to the other invalid groups. R2 and the remaining optional items were deferred. R1, S1 and the worktree-canonical decision remain QA follow-ups per the review verdict.

### AC deltas

| AC | Status | Notes |
|---|---|---|
| AC-2 | Met | Pins archived ignored-name rename and force-add, including working bytes and runtime-file exclusion. |
| AC-9 | Met | Pins the ignored carry's presence before retry and in the published archive after retry. |
| AC-22(a,d) | Met | Pins successful admission, preservation of the same-named file, and publication of the scaffold and archive, with and without the flag. |
| AC-23 | Met | Rejects a retry command containing the original bundle. |

### Blockers

- [ambiguity] D8 describes an interrupted carry without intervening edits. Should merged cleanup force-stage a same-named ignored file if the two copies differ on retry? This revision requires a content and mode match to identify an interrupted carry. Differing ignored names follow Git’s normal archive ignore rules and the omitted-worktree warning.
- [scope] Review N6 found the base-divergence entry in `docs/codebase-map.md` still omits the strict merged-cleanup path in `src/orchestrator/main.ts`. That map is outside Affected Files. The operator guide, skill, help, and scaffold decision already describe the rule.

### Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-2 and AC-22(a,d) | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='AC-2: archive additions\|AC-22\(a,d\)' tests/run-task-ship-worktree-state.test.ts tests/run-task-ship-worktree-state-2.test.ts` | `7234537d2c50b786b218a368f72fcac5051b663b` | Ship exited 0 and both ignored tracked names were missing from the archive commit. The two ahead-only cases exited 1 because Git reported `main` as both revision and filename. | Both archive blobs have the expected bytes. Both ahead-only cases publish the scaffold and archive and preserve the file named `main`. |
| AC-9/17 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='AC-9/17: proof failure' tests/run-task-ship-worktree-state-2.test.ts` | `7234537d2c50b786b218a368f72fcac5051b663b` | The fixture reached the intended merge-proof stop. The main checkout had the carried handoff and lacked the force-added log. | Both cases pass. The carry case verifies the log remains after the stop and reads it from the published archive after retry. |

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | The red-first tables cover the archived manual check, worktree status, concealed code edits, tip refusals, merged gate and telemetry retention. `tests/run-task-ship-worktree-state.test.ts` checks committed paths, modes and bytes, hook and follow-up readers, QA and stamp writers, shared-worktree carry and verbatim Other refusals. Its new tracked ignored cases failed on missing Git blobs before the fix. `tests/run-task-ship-worktree-state-2.test.ts` checks failed probes, containment, repair, carry, telemetry, retry groups and ahead-only publication. The proof-retry red run found the missing main-checkout log and both same-named-base cases failed at the tip diff. A direct check verified that the stronger retry assertion matches the forbidden full bundle and accepts the valid merged group. `tests/run-task-ship-docs-fold.test.ts` covers retention, byte/mode/link rollback and manual recovery. `tests/run-task-safety-worktrees-pr.test.ts` exercises actual full-send state. |
| Restatement sweep | Searched for `Git-generated patch`, `gitignored runtime`, `staged.*ignored`, `stageArchiveChanges`, `--no-renames`, `shipped task folders` and `verifyBaseDivergence` in source, tests, docs, skills and templates. The general carry and ahead-only descriptions still apply. The baseline sweep covers gate, phase, fold, partial-bundle retry and `--allow-divergent-base` text. The codebase map gap is recorded above. `README.md` remains S1. The worktree-canonical decision is still a QA follow-up. Historical changelog references and the separate post-merge sync command do not state this contract. |
| Sibling parity | Open-PR carry seeds only names the worktree index tracks. Merged cleanup uses matching copies already on the main checkout and applies no worktree patch. Existing staging handles ordinary archive files and the exact-name staging step excludes ignored runtime files. The ahead-only tip check uses explicit refs and shares the commit classifier with `--pr`. Equal and behind-only paths, `--pr` and `--push` retain their existing admission. The baseline checks cover live mixed bundles, phase/gate hints, direct phase close, dry run, watch, full-send, retry groups, Other-state proof, worktree-disabled/orphaned and override paths, and post-fold manual recovery. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint. |
| `npm run type-check` | Pass | TypeScript compile checks. |
| `npm run build` | Pass | Regenerated both bundles. Only the orchestrator bundle differs. |
| `npm run sync-templates:check` | Pass | Canon-managed files match their mirrors. |
| `npm run docs-refs-check` | Pass | Repository references resolve. |
| `npm test` | Pass | 2,455 passed, zero failures. The linked-worktree root import test skipped because this sandbox restricts Git metadata writes. |
| Focused worktree ship regressions | Pass | 25 passed, including the ignored-name cases, merge-proof retry, same-named ref cases and partial-bundle retry. |
| `git diff --check` | Pass | No whitespace errors. |

## Iteration 3 — addressing review round 2

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/main.ts` | Uses shared dirt detection for task worktrees and main-checkout carry candidates. Checks added paths for filesystem obstructions before merging. Excludes verified workspace links from the temporary index. Uses shared archive staging for paths tracked before the move, additions from a carry, and exact main-checkout matches on retry. |
| `tests/run-task-ship-worktree-state.test.ts` | Adds tracked files covered by new or existing ignores and an in-task workspace link. Asserts Git archive blobs, removal of old tracked names, and exclusion of runtime files. |
| `tests/run-task-ship-worktree-state-2.test.ts` | Pins pre-merge refusal on hidden edits and ignored collisions, successful reuse of an equal ignored file, and the warning for a differing ignored file on merged cleanup. Updates the temporary-index add probe for its literal pathspec form. |
| `src/orchestrator/cli.ts` | Adds main-checkout obstructions to the run help summary. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Describes hidden edits, ignored obstructions, reuse of equal files, and tracked archive staging. |
| `.claude/skills/canon-pipeline/SKILL.md`, `templates/.claude/skills/canon-pipeline/SKILL.md` | Adds the recovery step for main-checkout edits and obstructing ignored files to the open-PR checklist. |
| `dist/orchestrator/run-task.js`, `dist/cli/index.js` | Regenerated from source. |

### Findings addressed

- **B1.** Archive staging records tracked source paths before moving the task folder, including unmodified files. It force-stages only the known archive counterparts Git would otherwise ignore. Staging also removes flagged entries at their old names after the move.
- **B2.** Both checkout gates use porcelain plus the same index-flag checks. The open-PR preflight also checks additions against the main checkout's filesystem. Equal ignored copies are rechecked after the merge and kept out of the apply and rollback path sets. Visible edits still refuse under D5.
- **B3.** Verified workspace symlinks use the existing literal Git exclusion pathspec in the temporary index as well as the worktree dirt filter, in open carry and merged comparison.
- **R4.** Main-index trackedness takes precedence during archive staging. For a differing untracked file Git ignores at the archive destination, the merged path warns that the main copy is outside the commit. The test checks that the local copy survives the move. The matching-copy recovery from Iteration 2 remains covered by the failed-proof retry.
- R5, N9–N12 and earlier optional findings were deferred. The review's QA follow-ups for README, the codebase map, the worktree-canonical decision and open-PR scaffold divergence still apply.

### AC deltas

| AC | Status | Notes |
|---|---|---|
| AC-2 | Met | Covers a tracked modification with a carried ignore rule and a committed force-added file in both ship states. Existing rename, force-add, mode, sparse and runtime rows still run. |
| AC-6 | Met | A verified link in a task workspace is excluded even when the repo ignores only real dependency directories. |
| AC-8 | Met | Refuses hidden main-checkout dirt and a differing ignored addition before the gate or merge. An equal ignored copy can be archived alongside the other carry edits. |
| AC-9 | Met | An interrupted ignored addition is still archived on retry. A differing ignored main-checkout copy is reported and remains on disk outside Git's archive commit. |

### Blockers

- [ambiguity] Round 2 says an existing addition can match the carry, while D5 still refuses staged and unstaged main-checkout edits. I applied equality only to additions hidden by Git ignores. Porcelain-visible edits still trigger D5. On merged cleanup, equality recognizes an already-present copy without proving its origin. A differing untracked ignored copy follows the archive destination's ignore rules, with a warning if excluded.
- [scope] The README summary and the base-divergence row in `docs/codebase-map.md` are outside Affected Files. The guide, help and skill changes are in scope. The documentation follow-ups from the previous iteration remain pending.

### Red-First Evidence

| AC / Finding | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-2 / B1 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='AC-2: archive additions' tests/run-task-ship-worktree-state.test.ts` | `e182d3a0ddfba85be1913d8be65be38d61a4ccc4` | All three new B1 rows shipped with the evidence file on disk and missing from the Git archive. | All three commit the expected blob. The committed cases verify the flagged source names disappear. |
| AC-8 / B2 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='AC-2: archive additions\|B[23]:\|R4:' tests/run-task-ship-worktree-state.test.ts tests/run-task-ship-worktree-state-2.test.ts` | `e182d3a0ddfba85be1913d8be65be38d61a4ccc4` | Both hidden-edit fixtures merged and exited 0. Both ignored copies reached the merge and failed `git apply --check` because the path already existed. | Hidden and differing ignored cases refuse without a merge or checkout change. The matching copy and the separate handoff edit are in the archive. |
| AC-6 / B3 | Same command | `e182d3a0ddfba85be1913d8be65be38d61a4ccc4` | Ship merged, then could not write the symlink over the populated directory in the main checkout. | The handoff edit ships and the link is absent from the archive tree. |
| AC-9 / R4 | Same command | `e182d3a0ddfba85be1913d8be65be38d61a4ccc4` | Merged cleanup finished without warning that the differing ignored main copy was outside the archive commit. | The warning identifies the path. The file remains on disk and is absent from the published archive commit. |

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | All three blocking findings and the R4 diagnostic reproduced on the pre-fix HEAD. The worktree suites pin Git archive paths, bytes, modes, hook and follow-up reads, QA and stamp writers, task status, tip, hidden code, mixed bundles, state-specific gates, and verbatim Other refusals. This round verifies archive blobs and source deletion for B1, preservation of checkout state and avoidance of the REST merge for B2 refusals, successful archival for the identical copy, and an archived handoff with an absent workspace link for B3. The R4 test checks the warning, preserved disk copy and absent published blob. Earlier red evidence covers merge-proof retry and pre/post-merge probe handling, same-named ref admission and partial-bundle retry. `tests/run-task-ship-docs-fold.test.ts` pins retention, mode/link rollback and manual recovery. `tests/run-task-safety-worktrees-pr.test.ts` pins full-send reaches ship through a real worktree. |
| Restatement sweep | Searched for `main-checkout edits to task folders`, `main-checkout task-folder changes`, `carry worktree task-folder`, `stageArchiveChanges`, `ignored main-checkout copies` and `node_modules` across help, source, tests, skills, docs and mirrors. Updated run help, the ship guide and checklist. Earlier sweeps cover the gate and phase hints, fold, retry groups, and ahead-only base admission. The root README and codebase-map follow-ups remain recorded. The root worktree-canonical decision is a QA follow-up. Product context summarizes the routine ship flow and the separate post-merge sync command has its own contract. |
| Sibling parity | The shared detector scopes worktree code outside shipped task folders and main dirt inside each open carry candidate. Merged cleanup keeps the main checkout as source and uses the same link exclusions in its read-only worktree comparison. Archive staging preserves recorded source paths in both live-worktree PR states. Only ignored exact archive paths get force-staged. Other-state proof, worktree-disabled/orphaned and override paths retain the existing archive behavior. Base admission still uses the shared commit classifier and qualified tip diff, and earlier parity checks cover `--pr`, `--push`, direct phase close, dry run, watch, full-send, retry groups, live mixed bundles and post-fold manual recovery. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint. |
| `npm run type-check` | Pass | TypeScript compile checks. |
| `npm run build` | Pass | Regenerated both tracked bundles. |
| `npm run sync-templates:check` | Pass | Canon-managed guide and skill mirrors match. |
| `npm run docs-refs-check` | Pass | Repository references resolve. |
| `npm test` | Pass | 2,464 passed and zero failed. One linked-worktree root import test skipped because the sandbox restricts Git metadata writes. |
| Focused ship regression run | Pass | All 33 passed, including B1–B3, R4, the failed-proof retry, and the temporary-index add probe. The full suite also passed after the final runtime and docs changes. |
| `git diff --check` | Pass | No whitespace errors. |
