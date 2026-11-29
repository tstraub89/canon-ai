# Code Review: ship-refuses-dirty-worktree

> Reviewer: Claude | Spec: `tasks/ship-refuses-dirty-worktree/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

Code review is synthesized by a foreman from its lenses: an anchored Claude lens that applies the Stage 1 / Stage 2 charter below and a cold-Claude lens that reads only the diff. In mixed mode a third, cold-Codex lens, pre-obtained by the orchestrator as an unanchored diff review from a different model family, joins them; Claude mode has the anchored and cold-Claude lenses only. The foreman writes this single consolidated artifact and verdict.

The anchored review runs in two stages on the first round. **Stage 1 is a gate.** If it fails, skip Stage 2 entirely and send back — do not write code-quality findings against code that's about to change.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

Reviewed head: `ff5a369`. Inputs: anchored Claude lens, cold-Claude lens, and the injected cold-Codex findings (all three returned in charter format).

## Stage 1 — Spec Compliance (gate)

### Validation Gate

Did the implementer's `handoff.md` pass all applicable checks?

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (Red-First Evidence row against pre-fix code, a [wrong-premise] Blocker, or the environment-bound escape's outcome)
- [x] Self-Check evidence in the effective record is not contradicted by the diff

The anchored lens re-ran `tests/run-task-ship-worktree-state.test.ts` (78/78 pass) and the AC-12 suites (181/181 pass). Red-first rows for AC-1, AC-2, AC-6, AC-7, AC-10 and AC-17 (i)–(iv) ran against base `a66e74e`.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1: open-PR carry of a resolved row | Pass | `red-first AC-1`: archive holds `Pass`, merge line equals the pre-fix line. The test itself does not assert "no task-branch push" (Finding C9). |
| AC-2: forge-UI merge carry | Pass | `red-first AC-2`: merged fixture, no merge request, archive holds `Pass`. |
| AC-3: mirror details table | Pass | All rows present. The CRLF row cannot detect a missing filtered comparison (Finding C9). |
| AC-4: post-merge readers see carried files | Pass | Hook, follow-ups and once-only quality-row fold asserted. |
| AC-5: merged-folder conflicts and in-place resolution | Pass | (a)–(d) with re-runs on an unmoved branch; preserved dirt restored. |
| AC-6: code paths with an open PR | Pass | Three red-first rows, mixed task+code, `.env` and `node_modules` link exemptions. |
| AC-7: off-tip worktree | Pass | Behind, detached, other branch, other branch + code path; pull-then-ship passes. |
| AC-8: gate hint | Pass | Hint present, no `--push`; `worktree: false` and `canon task phase` paths print no hint. |
| AC-9: Other state unchanged | Pass | Exact pre-fix stderr pinned for no-`gh`, no-PR, failed open listing. |
| AC-10: unusable worktree `status.json` | Pass | 3 states × 3 damage kinds. The recovery command for the committed-invalid case cannot succeed (Finding C7). |
| AC-11: canon's own worktree writes | Pass | Real-worktree full-send and stamp-refresh fixtures; named suites pass. |
| AC-12: nothing outside live worktrees | Pass | Existing suites pass unchanged. |
| AC-13: bundles, failures, re-runs | Pass | (a)–(e) covered, including exec + symlink fold rollback. |
| AC-14: probe failures | Pass | Open (7) and merged (5) probe rows. The merged-PR lookup itself is not a covered probe (Finding C2). |
| AC-15: `assertNoPrMergeInvoked` | Pass | Direct helper test plus exact merge line. |
| AC-16: docs and help | Pass | Docs paragraph, ordered steps, post-fold note, flag row, help, skill, mirrors. |
| AC-17: independent main-checkout edits | Pass | (i)–(vii) in both states. Refusal tests check less than the AC states (Finding C9). |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail** — skip Stage 2, final verdict below is `Changes requested`

## Stage 2 — Code Quality (only if Stage 1 passed)

### Summary

The design is implemented faithfully and the tests are thorough: every AC has a real-worktree fixture, the red-first evidence is credible, and the rollback paths are exercised. The blocking problems are regressions and fail-open holes at the edges of the new machinery. Plain `--ship` lost task-ID validation. The new registry probe breaks every worktree ship on Git older than 2.36. A transient merged-PR lookup failure silently skips the carry, which reproduces the exact data loss this task fixes. Several inputs (a nested repo, a file/directory swap, an edit to another shipped task's folder) either lose edits silently or block shipping with a "re-running is safe" message that is false. Each fix is local.

### Findings

#### Correctness Bugs

> Items that will cause incorrect behavior if shipped. All are `code-bug` altitude.

- **C1. `--ship` no longer validates task IDs.** `src/orchestrator/main.ts:4588-4602`. Flagged by 2 lenses (anchored, cold-Claude); also verified by the foreman. Plain `--ship` now skips the startup `statuses` block and calls `checkDeps([])`, and those were the only places `splitCli.validateTaskId` ran for `--ship`. `parseArgs` does not validate IDs, so the comment at `src/orchestrator/main.ts:4612` is wrong. Failure: `canon run _archive/x --ship` prints "No status.json…" instead of "Invalid task ID". The anchored lens shipped a task and then ran `canon run _archive/ship-edits --ship`. It passed the phase guard, called `teardownWorktree('_archive/ship-edits')`, rewrote the archived `status.json`, and crashed with a raw `ENOENT` stack. IDs containing `..` reach the git pathspecs, carry writes and archive move. Fix: validate every ID before any ship path resolution.
- **C2. The merged-PR classification fails open on an unreadable lookup.** `src/orchestrator/main.ts:2858-2870`. Flagged by 2 lenses (cold-Codex, cold-Claude); this is cross-model agreement. `readPR` returning `ok: false`, or `findMergedPRNumber` / `getMergedPRHeadSha` returning `null` on a forge error, is treated as "not merged". The task is then *Other*: no dirt check, no carry, no merged-state code warning. The later merge-proof lookups can still succeed. Codex reproduced this with one simulated 502: the gate accepted an uncommitted `Pass`, the archive held `human_pending`, and the worktree was removed. Spec evidence considered: the Judgment Calls row "Other PR states (none found, no `gh`, lookup failure) | Unchanged from today" justifies itself with "Today's merge-proof and lookup checks already refuse these". That premise fails for a transient failure at this new probe followed by a successful proof. The Probe failure row and `docs/patterns.md` §"Write-safety guards must fail closed when the underlying probe errors" require failing closed. Fix: keep an unreadable merged lookup distinct from "no merged PR" (this needs a lookup variant that reports the error) and refuse when a live worktree task has an unreadable lookup. AC-9's `gh`-unavailable and no-PR outputs must stay identical.
- **C3. `git worktree list --porcelain -z` requires Git 2.36.** `src/orchestrator/main.ts:2464`. Flagged by 3 lenses. On Git 2.31–2.35 (Ubuntu 22.04 ships 2.34), the probe fails and sets `registryFailure`. Every worktree ship with an open or merged PR then dies with "could not list git worktrees … Re-running --ship is safe", and re-running never helps. A flow that works on `main` is now broken. The other worktree listings in `src/orchestrator/state.ts` and `src/orchestrator/worktree.ts` do not use `-z`, and canon degrades gracefully elsewhere on older Git (the `merge-tree --write-tree` check in `src/orchestrator/main.ts`). Fix: fall back to the non-`-z` porcelain output when `-z` is rejected, still failing closed if the listing itself fails.
- **C4. An edit to another shipped task's folder is neither refused nor carried.** `src/orchestrator/main.ts:2920`. Flagged by 2 lenses (cold-Codex; anchored, which tagged it a spec gap). `codePaths` exempts paths under *any* shipped task's folder, but carry candidacy is per worktree group. Failure: tasks A and B ship in one invocation from separate worktrees, and A's worktree has an uncommitted edit to task B's `handoff.md`. Both PRs merge and A's edit is deleted at teardown without a warning, which violates the Decision's "never silently lost". Altitude: `code-bug`. The spec defines task-folder changes as paths inside a shipped task's *own* folder, so the implementation can scope the exemption to that worktree's group. Fix: treat other-task paths as code paths for that worktree (refuse with an open PR, warn when merged).
- **C5. An untracked nested repository makes every open or merged ship refuse with false advice.** `src/orchestrator/main.ts:2519-2527` (`shipStatus`), and `shipTaskFiles`. Flagged by 2 lenses (anchored, cold-Claude). Git reports an untracked embedded repo as `?? sub/` even with `-uall`. `isShipRelativePath` rejects the trailing slash, so ship throws "Unparseable git status output" and says "Re-running --ship is safe", which is untrue until the operator removes the repo. In the merged state this should be a code-path warning. Fix: accept a trailing-slash directory entry as a path (a code path outside the task folder, or a refusal with a specific message inside it).
- **C6. A file/directory swap under `tasks/<id>/` blocks shipping for good after the merge.** `src/orchestrator/main.ts:2580-2610`, `src/orchestrator/main.ts:2641`. Flagged by 2 lenses (cold-Codex, anchored). Replacing a tracked file `evidence` with `evidence/proof.md`, or a directory with a file, makes `shipWorkingCopy` throw ("expected a regular file or symlink") or `shipFileParent` throw ("is not a directory"). This happens after the PR merged. The message says re-running picks up at cleanup, but every re-run throws again, because the old leaf stays in worktree `HEAD` and the spec's "make both copies the same" resolution cannot clear it. Fix: plan leaf deletions and creations together (delete the replaced leaf, then create the new tree) without removing ignored files. At minimum, detect this before the merge and refuse with a specific message.
- **C7. The unusable-`status.json` recovery cannot fix a committed invalid file.** `src/orchestrator/main.ts:2485-2487`. Flagged by 2 lenses (cold-Codex, cold-Claude). The message says `git -C <wt> checkout HEAD -- tasks/<id>/status.json`. For AC-10's "invalid JSON committed" case, that restores the same bad file, so every re-run fails identically. The test only matches `/Restore a valid copy from git/`. Per the AGENTS.md rule on recovery paths, an advertised recovery that cannot succeed is a defect. Fix: suggest `HEAD` only when `git show HEAD:<rel>` parses as valid; otherwise say to restore from a known-good revision or repair the file in place.
- **C8. The behind refusal recommends `pull --ff-only` on a diverged branch.** `src/orchestrator/main.ts:2906-2910`. Flagged by cold-Codex; the foreman verified it in the code. When the task branch has local-only commits and origin also advanced, `HEAD..origin` is nonempty and the advice is a fast-forward pull that cannot succeed. Fix: also count `origin..HEAD`. If both counts are nonzero, report divergence and tell the operator to reconcile while keeping local commits.
- **C9. Test integrity: some tests assert less than their AC states.** Flagged by the anchored lens and verified.
  - `tests/run-task-ship-worktree-state.test.ts:50-65` (AC-1) does not assert "no task-branch push". Only the AC-8 test does, on a different invocation.
  - `tests/run-task-ship-worktree-state.test.ts:141-161` (AC-17 refusals) checks only the worktree `handoff.md` afterwards. The AC requires both checkouts' edits, modes included, to be unchanged.
  - `tests/run-task-ship-worktree-state.test.ts:252-258` (AC-3 CRLF row): the main and worktree copies are byte-identical, so `planShipCarry` never compares main against the LF `HEAD` blob. The row passes even with `--no-filters` hashing. Add a row where the worktree edits a CRLF file and the main copy is unchanged, which exercises the filtered main-versus-`HEAD` comparison.

#### Risk / Guardrails

> Address these in the same iteration; individually low severity.

- **R1. Case-only rename on a case-insensitive filesystem deletes the file.** `src/orchestrator/main.ts:2660-2666`. Flagged by cold-Codex; the foreman traced the plan logic. On default macOS APFS, a staged rename `Report.md` → `report.md` with unchanged bytes plans a deletion of `Report.md` (absent from the worktree listing). `report.md` then matches the same main file through the case-insensitive lookup, so no write is scheduled, and the carry deletes the only copy. Fix: compare exact directory-entry names, or refuse case-only renames in the carry.
- **R2. A sparse-checkout omission is treated as a deletion.** `src/orchestrator/main.ts:2660-2663`. Flagged by cold-Codex; verified in the plan logic. A skip-worktree path is listed by `ls-files -c` but absent on disk, so the carry deletes the committed file from the archive. Canon-created worktrees are not sparse, so this needs operator setup. Fix: refuse or skip task-folder paths with the skip-worktree bit.
- **R3. The new test file breaks Slow Test Discipline.** `tests/run-task-ship-worktree-state.test.ts` runs 78 real-git tests in about 92 s, as measured by the anchored lens. `docs/patterns.md` §"Slow Test Discipline" says to keep each file well under a minute and split by scenario. Fix: split it, for example into red-first/refusals, carry/mirror and retry/probe files, sharing `tests/run-task-ship-helpers.ts`.
- **R4. `shipRealDirectory` rethrows non-ENOENT errors outside any `try`.** `src/orchestrator/main.ts:2736-2742`. Flagged by the anchored lens. ENOTDIR or EACCES on a conventional worktree path produces an uncaught stack trace instead of a named refusal (Decision 1 and AC-14 expect no stack). Wrap the discovery loop with the same `die` used for the registry probe.
- **R5. Same-copy main-checkout dirt can make the post-merge pull fail.** Decision 3 at `src/orchestrator/main.ts:2945`. Flagged by 2 lenses (anchored, cold-Claude), both at low confidence. Decision 3 allows this dirt by design. If the merge then changes the same path, `git pull` in `mergeOpenPRsAndPull` refuses ("local changes would be overwritten") after the forge merge. Not blocking. Add a test or a doc sentence on what the operator does next. If cheap, revert same-copy carried leftovers before the pull, since the carry rewrites them anyway.

#### Optional Cleanup / Nit

- **N1.** `src/orchestrator/main.ts:3171`: on merge-proof failure, preserved shared-doc dirt is restored only when something was carried (anchored, which tagged it a spec gap, and cold-Claude). The spec's Implementation Notes say "The merge-proof `die` gets the same restore". Decision 4 keeps non-carry tasks "exactly as today", so the condition is defensible. Restoring unconditionally is cheap and changes no AC-9 output. The cold-Claude sibling sweep found that the other post-preservation `die` sites (`assertLocalBaseInSyncWithOrigin`, `assertNoOpenPRForTask`, `assertOriginTaskBranchAbsent`) already skipped the restore on base. That gap predates this task and is out of scope.
- **N2.** `src/orchestrator/main.ts:2945-2959`: the Decision 3 refusal stops at the first conflicting candidate, so a bundle with conflicts in two folders takes two runs to see both. Collect them all before refusing.
- **N3.** `docs/pipeline-orchestrator.md:602`, `docs/pipeline-orchestrator.md:610-629`: the rewrite dropped guidance that is still accurate. "Running `--ship` with no PR open at all archives the task without the implementation landing — don't do that" still applies on the no-branch path. The note that the PR listing is read-only and that unreadable results fail before local changes was also dropped. Restore both.
- **N4.** `src/orchestrator/main.ts:2994`: "Resolve the row or add an "Acknowledged:" waiver to done.md in <dir>" can read as though the row is in `done.md`. Name `handoff.md` for the row.
- **N5.** With `core.fileMode=false`, a staged `--chmod=+x` under the task folder is carried to disk, but `git add -A` records the archived new path as `100644`. The foreman confirmed this in a scratch repo. Codex flagged it as P3. Committed executables in such repos lose the bit on archive today too, and Known Risks says the mode comparison follows what Git reports. Optionally stage carried modes with `git update-index --chmod`.
- **N6 (for QA).** `docs/decisions.md` §"Worktree-canonical task state from implement onward" says not to reintroduce REPO_ROOT mirrors of task artifacts after plan. `applyShipCarry` is a one-shot ship-time mirror. The plan notes already flagged this for QA, and the anchored lens raised it again. QA should add an exception sentence for the ship carry there. The implement phase does not need to act, because `docs/decisions.md` is not in Affected Files.

#### Spec Gaps

(none) C4 was considered as a spec gap. It is classified `code-bug` because the spec's "own `tasks/<id>/`" qualifier lets the implementer close it without changing the spec.

### Dismissed Cold Findings

- Dismissed (cold-Codex): Stage carried files even when `tasks/_archive/` ignores them - this needs a project `.gitignore` that ignores a pattern under the archive but not under the live task folder. Not committing those files follows the project's own ignore rules. Untracked main-checkout task files are staged the same way on `main`, so the carry does not change this.
- Dismissed (cold-Claude): The conflict rule flags task files the worktree never edited when the PR branch moved on origin - this is spec-intended. Decision 4 checks every path in the union, and AC-5 (a) pins this case: B changes `done.md`, the worktree did not edit it, and ship must refuse.
- Dismissed (cold-Claude): The carry normalizes `0600` to `0644`, and a SIGKILLed temp file could be committed - Git records only 644/755, so the archive is unaffected. A stray `.canon-ship-*` file left by SIGKILL is a main-only untracked path on the next run, so Decision 3 / Decision 4 list it as a conflict instead of committing it silently.
- Dismissed (cold-Claude): The pinned-merged check accepts only a 40-hex head SHA - `getMergedPRHeadSha` on `main` has the same 40-hex rule, and the forge canon targets (GitHub) does not serve SHA-256 repositories. The check matches the existing proof helper.
- Dismissed (cold-Claude): A worktree whose own `status.json` says `worktree !== true` skips the new checks - this is spec-intended. Non-Goals: "No check or carry for `worktree: false` tasks". The plan's unattended call (3) chose this explicitly.

## Final Verdict

- [ ] **Approved** — ship as-is
- [ ] **Approved with nits** — ship after addressing optional items (or not)
- [x] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
- [ ] **Spec gap** - root cause is the spec, not the code; halt for human instead of routing to implement

Fix C1–C9 and R1–R5. N1–N5 are optional. N6 is a QA docs item.

---

<!--
On re-review, append below this line:

Heading rule for ANY append to this file: only real review rounds may use a
`## Round N` heading. The verdict parser scopes to the latest `## Round` body —
an administrative block (pre-flight rejection, halt note, audit stamp) headed
`## Round …` with no verdict checkbox makes the parser return no verdict and
breaks routing. Administrative appends use a non-Round heading (e.g.
`## Pre-Flight Rejection (round N)`) and omit the verdict checkbox entirely.

## Round N — verifying iteration N-1's response to round N-1

**Scope:** Full | Delta — base `<baseBranch or prevSHA>` — reason: <trigger reason, or "delta">

### Stage 1 — Acceptance Criteria Re-Check

Re-fill this table with every AC from spec.md against the latest code. Earlier AC tables were snapshots of earlier iterations, not reusable proof. ACs whose relevant code paths did not change may be marked `Met (unchanged from round N-1)` with a one-line evidence pointer.

| AC | Status | Notes |
|---|---|---|
| AC-1: ... | Met / Partial / Not Met | ... |
| AC-2: ... | Met / Partial / Not Met | ... |

### Verifying Round N-1 findings

- _correctness bug:_ "<one-line summary>" → addressed (file:line; AC-N now Met in table above) ✓ / still open / no longer relevant
- _risk/guardrail:_ ... → ...

### New findings (only NEW issues introduced by Iteration N's changes)

(none / list)

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [ ] Changes requested
- [ ] Spec gap

> Round 3+: findings must be `correctness bug` or `spec gap` only — no `optional cleanup/nit` and no wording-only changes. We are tightening, not exploring.
-->

## Round 2 — verifying iteration 2's response to round 1

**Scope:** Full — base `main` — reason: delicate

Reviewed head: `7252191`. Inputs: anchored Claude lens, cold-Claude lens, and the injected cold-Codex findings. All three returned in charter format. An earlier spawn of both Claude lenses for this round hit an API spend limit and returned nothing. Both were re-run on the same head and inputs, and the findings below come from those re-runs.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: pass. The baseline and Iteration 2 validation tables are all Pass. The anchored lens re-ran:
- `tests/run-task-ship-worktree-state.test.ts`: 94/94 pass in 47.5 s.
- The AC-11 and AC-12 suites: 181/181 pass.
- A scratch `tsup` build: byte-identical to the committed `dist/` apart from esbuild's module-path comment.

Red-first evidence is present across the baseline and Iteration 2 sections. The strengthened AC-1 and AC-17 rows ran against `a66e74e`, and the C7 row ran against `ff5a369`. The effective Self-Check rows (Iteration 2) are not contradicted by the diff.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Archive holds `Pass`. The REST merge line is pinned. `watchTaskBranchPush` asserts no task-branch push. |
| AC-2 | Met | Unchanged from round 1. |
| AC-3 | Met | All spec rows, plus file↔directory, case-only leaf rename, and an edited-CRLF row that exercises the filtered main-versus-`HEAD` comparison. |
| AC-4 | Met (unchanged from round 1) | Hook, follow-ups, single quality-row fold. |
| AC-5 | Met (unchanged from round 1) | (a)–(d) re-run on an unmoved tip. |
| AC-6 | Met | Plus a cross-worktree code path. |
| AC-7 | Met | Plus a separate diverged-branch message. |
| AC-8 | Met | Hint names `handoff.md` for the row and `done.md` for the waiver. |
| AC-9 | Met | Exact pre-fix stderr still pinned for no `gh`, no PR, and a failed open listing. |
| AC-10 | Met | Committed-invalid no longer recommends `checkout HEAD`. |
| AC-11 | Met | Named suites pass. |
| AC-12 | Met | Docs-fold, proof and override suites pass unchanged. |
| AC-13 | Met | Plus a blocked-pull retry. |
| AC-14 | Met | Merged-PR lookup failures (listing, listed PR, pinned PR) now covered. |
| AC-15 | Met (unchanged from round 1) | |
| AC-16 | Met | Docs updated and mirror in sync. See N8 for the skill wording. |
| AC-17 | Met | Both checkouts' state, bytes and modes are asserted. |

### Verifying Round 1 findings

- _C1 task-ID validation_ → addressed: `src/orchestrator/main.ts:4679-4682`, with a test ✓
- _C2 merged lookup fails open_ → addressed: `src/orchestrator/main.ts:2919-2941`. It distinguishes unreadable, none, and inconsistent detail, and 502 tests cover each case ✓
- _C3 Git < 2.36_ → addressed: `src/orchestrator/main.ts:2461-2481`, with a legacy porcelain fallback ✓
- _C4 cross-worktree task edit_ → addressed: the exemption is limited to the worktree's own group ✓
- _C5 embedded repo_ → addressed: `src/orchestrator/main.ts:2534`, `src/orchestrator/main.ts:2632-2641` ✓ (see N9 for the message)
- _C6 file/directory swap_ → addressed for the plain swap ✓. A sibling case remains (C10).
- _C7 status recovery advice_ → addressed: `src/orchestrator/main.ts:2495-2496` ✓
- _C8 diverged branch_ → addressed: `src/orchestrator/main.ts:2979-2990` ✓
- _C9 tests asserting less than their ACs_ → addressed for AC-1, AC-17 and the CRLF row ✓
- _R1 case-only rename_ → addressed for leaf names ✓. Directory names are still open (C10).
- _R2 sparse checkout_ → addressed and tested ✓
- _R3 slow test file_ → still open (R6)
- _R4 discovery stack trace_ → addressed with a real ENOTDIR test ✓
- _R5 same-copy dirt blocks the pull_ → addressed with a test and docs ✓
- _N3, N4_ → addressed ✓. N1, N2 and N5 were left optional, which is acceptable. N6 is still a QA item (see below).

### New findings

#### Correctness Bugs

All are `code-bug` altitude.

The same bug class has now come back three times: C6 (file/directory shape), R1 (case-only leaf), and C10–C13 below. Each time, the carry's view of a task-folder path diverges from the bytes Git reported or the entry actually on disk. Per the shared-helper rule, fix this class once rather than at each new site. Build one task-path resolver that both `planShipCarry`/`shipMainTaskConflicts` and `applyShipCarry` use. It should:
- read Git paths as raw bytes;
- resolve each path to its exact on-disk entry (case and Unicode normalization);
- classify index flags that hide changes;
- refuse **before the merge** any path it cannot represent losslessly, with a message naming the path and what to do.

- **C10. A case-only directory rename on a case-insensitive filesystem leaves `--ship` stuck after the merge.** Flagged by 2 lenses (cold-Codex, anchored). The foreman traced it in the code. Location: `src/orchestrator/main.ts:2583-2596` (`shipFileParent` `mkdirSync`) with `applyShipCarry`.
  - Steps on default macOS APFS: `git mv tasks/<id>/Evidence tasks/<id>/evidence` plus a task edit. The plan deletes `Evidence/a.md` and writes `evidence/a.md`. Phase 1 deletes the file but leaves the empty `Evidence/` directory.
  - Phase 2's exact-name lookup misses `evidence`, and `mkdirSync` throws EEXIST. The message says "The PR is merged. Re-running --ship picks up at cleanup", but every re-run hits the same EEXIST.
  - Fix: rename the parent to the exact spelling, or detect case-only directory renames in the worktree status and refuse before the merge.
- **C11. A blocked parent path is not detected during planning, so a failed carry partially mutates the main checkout.** Flagged by cold-Codex. The foreman verified the skip at `src/orchestrator/main.ts:2713` (`if (!copy || !shipFileParent(REPO_ROOT, rel)) continue;`).
  - Example: the main checkout has an ignored file `tasks/<id>/artifact`, and the worktree adds `artifact/evidence.md`. The obstruction scan skips the write because its parent is not a directory.
  - `applyShipCarry` phase 1 then performs the planned deletions, and phase 2 throws "is not a directory". Main is left partly carried, contrary to Decision 4's "Every candidate in the run is checked before any is carried". The retry advice is also false until the operator removes an ignored file nobody named.
  - Fix: in planning, report non-directory parents (files or symlinks not scheduled for removal) as obstructions.
- **C12. Exact-name matching breaks on Unicode normalization (regression from `ff5a369`).** Flagged by 2 lenses (anchored, cold-Claude), both at low confidence. Location: `src/orchestrator/main.ts:2578-2581` (`shipExactEntry`).
  - `readdirSync` names are compared byte for byte with Git's path. When Git reports NFC (`core.precomposeUnicode`, the macOS default) and the entry is stored as NFD, the file resolves as absent on both sides. It is not carried and is deleted at teardown.
  - Round 1's `lstat` found it. Fold this into the shared resolver.
- **C13. Non-UTF-8 filenames are silently dropped.** Flagged by cold-Codex in three separate runs. Verified: `gitSafeAtRaw` (`src/orchestrator/git.ts:49-53`) decodes stdout as UTF-8, so invalid bytes become U+FFFD and the carry looks up a different name. A task file with such a name is treated as absent, omitted from the archive, and deleted at teardown while ship reports success. This violates `docs/patterns.md` §"Write-safety guards must fail closed when the underlying probe errors". Fix: read paths as buffers, or refuse before the merge when any task-folder path contains U+FFFD.
- **C14. An `assume-unchanged` task file hides the edit the gate read.** Flagged by cold-Codex. Verified: `git status` omits assume-unchanged paths. A worktree whose `handoff.md` has that flag and an uncommitted `Pass` edit is never a carry candidate. The gate reads `Pass` and the archive gets `human_pending`, which is the issue's original failure.
  - `shipTaskFiles`' `ls-files -t` would report a lowercase tag and fail to parse, but it only runs for carry candidates.
  - Fix: same class as R2's skip-worktree check. Inspect `ls-files -v` for the shipped task folders before choosing candidates, and refuse with instructions to clear the flag.

#### Risk / Guardrails

- **R6. The test file still breaks Slow Test Discipline.** Flagged by 2 lenses (anchored, cold-Codex). `tests/run-task-ship-worktree-state.test.ts` holds 94 real-git tests and runs in 47–58 s, measured three ways, even with in-file concurrency 4. `docs/patterns.md` §"Slow Test Discipline" asks for "well under a minute" and splitting by scenario. CI shards by file, so concurrency does not help a small runner.
  - Splitting into refusal, carry and recovery files that share `tests/run-task-ship-helpers.ts` is a normal documented deviation from Affected Files, not a scope change. Do it this iteration.

#### Optional Cleanup / Nit

- **N7.** Preserved shared-doc dirt is restored on a pull failure or proof failure only when a carry is involved (`src/orchestrator/main.ts:3184`, `src/orchestrator/main.ts:3273-3274`). This is round 1's N1, now flagged again by cold-Claude. It is still optional, but restoring unconditionally is cheap.
- **N8.** `.claude/skills/canon-pipeline/SKILL.md` and `.claude/skills/canon-pipeline/recovery.md` say worktree task edits are archived without a push, with no condition. The carry runs only for an open or proven-merged PR with `gh` available, as `docs/pipeline-orchestrator.md` correctly says. Flagged by cold-Claude. Add the condition.
- **N9.** The embedded-repo refusal says "Move them outside the task folder". With an open PR, moving the repo elsewhere in the worktree turns it into a code-path refusal. Say to move it out of the worktree, or delete it. The wrapper's "could not check … Re-running --ship is safe" also makes deterministic refusals (embedded repo, skip-worktree) read as transient. Flagged by the anchored lens.
- **N10.** The C7 fix dropped the copy-pasteable `checkout HEAD -- …` even when `HEAD`'s copy is valid. Suggest it only in that case (anchored).
- **N11.** The test bundle build relies on `tsup.config.ts` being found from `process.cwd()`. Pass the config path explicitly (anchored).
- **N12.** The behind-refusal's `pull --ff-only` fails when uncommitted worktree edits overlap the incoming commits. Mention committing or setting aside the task edit first (cold-Claude). Git's own error explains it, so this is non-blocking.
- **N13.** The merged-state warning says code paths "will be deleted when the worktree is removed", which is untrue for a live worktree found only through `resolveShipCwd` at a non-conventional path, because `teardownWorktree` removes only the conventional one. Separately, an ignored main-checkout file that differs from a worktree file is reported with the "merged task folder changed" wording. Both flagged by cold-Claude.

#### Items for QA (not implement)

- **N6 (carried over; flagged by 2 lenses: anchored in round 1, cold-Codex this round).** `docs/decisions.md` §"Worktree-canonical task state from implement onward" still says "Do not reintroduce REPO_ROOT mirrors of task artifacts or telemetry after plan". It names only the post-teardown archive move as a ship-time REPO_ROOT operation.
  - QA must add a sentence that distinguishes the one-shot ship carry from ongoing mirroring. `docs/decisions.md` is a protected doc outside Affected Files, so this belongs in QA's docs pass, not implement.
- **N14 (anchored).** Iteration 2 departs from two spec passages, as round 1 directed and as the handoff's Iteration 2 Blockers record:
  - The Judgment Calls row "Other PR states (none found, no `gh`, lookup failure) | Unchanged from today". An unreadable merged lookup for a live worktree now refuses.
  - The code-path definition "outside every shipped task's folder". Ownership is now per worktree.

  The behavior is right. QA should record both amendments in `done.md` so a later reader does not revert the code to match the old spec text.

#### Spec Gaps

(none)

### Dismissed Cold Findings

- Dismissed (cold-Claude): Task files are carried before the post-merge hook and merge proof, and a proof failure leaves them as main-checkout dirt — this is spec-intended. Judgment Calls "Carry timing | After the merge and pull, before `runPostMergeHook`". Decision 6 and Known Risks ("A failure after the carry and before the fold succeeds leaves carried files uncommitted … A re-run treats them as the same copy … and carries again"). The proof message's `git branch -D` advice with a live worktree predates this task. It is unchanged on `main` and outside this task's Non-Goals scope ("No change to … the forge-proof gate").
- Dismissed (cold-Claude): With no `gh`, the new worktree protections are skipped and the no-branch path can tear down edits — this is spec-intended. No `gh` is the *Other* state: Judgment Calls "Other PR states (none found, no `gh`, lookup failure) | Unchanged from today". Known Risks: "The *Other* state keeps today's behavior, including deleting uncommitted worktree edits". AC-9 pins this output.
- Dismissed (cold-Claude): `shipMainTaskConflicts` runs before the main checkout is switched to the base branch — Decision 3 compares working copies, which do not depend on the checked-out branch. A checkout failure on dirt is the existing pre-merge behavior. Low confidence and no concrete wrong result.
- Dismissed (cold-Claude): The carry widens `0600` files to `0644` — repeated from round 1. Git records only 644 and 755, so the archive commit is unaffected.
- Dismissed (cold-Claude): The merged-state probe accepts only a 40-hex head SHA — repeated from round 1. It matches `getMergedPRHeadSha` on `main`, and GitHub does not serve SHA-256 repositories.
- Dismissed (cold-Claude): `readLiveShipStatus` refuses for a registered conventional worktree whose status file is missing — this is spec-intended. The Decision's *Live worktree* definition (registered at the conventional path, found before any status read) and Decision 1 ("a missing, unreadable or invalid `tasks/<id>/status.json` … refuses `--ship` before anything else reads it").

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

Fix C10–C14 through one shared task-path resolver, and do R6. N7–N13 are optional. N6 and N14 go to QA.

## Round 3 — verifying iteration 3's response to round 2

**Scope:** Full — base `main` — reason: delicate

Reviewed head: `c05d6a6`. Inputs: anchored Claude lens, cold-Claude lens, and the injected cold-Codex findings. All three returned in charter format. Round 3 synthesis discipline applies: only `code-bug` and `spec-gap` findings drive the verdict. Nits and wording-only items are omitted or listed as non-blocking.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: pass. The Iteration 3 re-run validation table is all Pass. The anchored lens re-ran:
- `tests/run-task-ship-worktree-state.test.ts`: 90/90 pass in 45.5 s.
- `tests/run-task-safety-worktrees-pr.test.ts`: 102/102 pass in 48.8 s.
- The docs-fold and proof suites: 91/91 pass.
- `sync-templates:check`, `docs-refs-check` and `type-check`: clean.
- A scratch `tsup` build: matches the committed `dist/` apart from path comments.

Red-first evidence is present across the baseline, Iteration 2 and Iteration 3 sections. The round-2 regressions ran against `7252191`. The effective Self-Check rows (Iteration 3) are not contradicted by the diff.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Unchanged. The C14 flag retry also archives `Pass`. |
| AC-2 | Met (unchanged from round 2) | |
| AC-3 | Met | Adds an NFC/NFD row. Case-only leaf renames are kept. See C15 for a case alias the resolver mishandles. |
| AC-4 | Met (unchanged from round 2) | |
| AC-5 | Met | (a)–(d) pass. See C16 for obstruction versus conflict ordering. |
| AC-6 | Met (unchanged from round 2) | |
| AC-7 | Met (unchanged from round 2) | |
| AC-8 | Met (unchanged from round 2) | |
| AC-9 | Met | `worktreeEntries` still filters to open or merged PR states. The pinned Other output passes. |
| AC-10 | Met | Damaged-status matrix unchanged. See C17 for a schema-invalid phase entry. |
| AC-11 | Met | |
| AC-12 | Met | |
| AC-13 | Met | Both obstruction timings show no partial carry. |
| AC-14 | Met | The 12 probe rows moved to `tests/run-task-safety-worktrees-pr.test.ts` with their assertions unchanged. |
| AC-15 | Met (unchanged from round 2) | |
| AC-16 | Met | |
| AC-17 | Met (unchanged from round 2) | |

### Verifying Round 2 findings

- _C10 case-only directory rename stuck after merge_ → addressed for the worktree rename: `src/orchestrator/main.ts:2632-2637` refuses before the merge, with a test ✓
- _C11 blocked parent found only after mutation starts_ → addressed. `checkShipCarryParents` refuses before the merge, and `planShipCarry` re-checks after the pull before any write ✓
- _C12 NFC/NFD alias_ → addressed: `shipDiskName` (`src/orchestrator/main.ts:2602-2615`) matches by inode ✓
- _C13 non-UTF-8 names_ → addressed: strict decoding in `shipPathRecords` (`src/orchestrator/main.ts:2511-2539`) ✓
- _C14 `assume-unchanged` hides the gate's edit_ → addressed for task folders: `shipTaskFiles` uses `ls-files -v` and runs for every open or merged worktree task ✓. The same gap remains for code paths outside the task folder (C18).
- _R6 Slow Test Discipline_ → accepted as is. The handoff's Iteration 3 Blocker reads the spec's Affected Files cap as binding, so the probe rows moved into the other authorized test file. Both files are now under a minute (45–55 s and 49 s). This is a guardrail, not a correctness bug, so under the round-3 discipline it does not drive the verdict. A further split into new files is a reasonable follow-up for QA to record.

### New findings

#### Correctness Bugs

All are `code-bug` altitude.

The index-flag check (C18) and path representation (C15) are the same bug classes as round 2's C14 and C10–C13. Route them through the shared helpers iteration 3 introduced (`shipTaskFiles`' tagged index listing and `resolveShipTaskPath`), not new per-site checks.

- **C15. A leaf whose on-disk name is a case alias of a path Git still tracks is treated as absent, so the carry deletes it.** Flagged by the anchored lens. The foreman traced it in the code. Location: `src/orchestrator/main.ts:2632-2633` (`resolveShipTaskPath` returns `blockedBy` with no `stat` for a leaf), via `shipWorkingCopy` and `planShipCarry`.
  - Scenario on default macOS APFS (`core.ignorecase=true`), open PR: the operator renames `tasks/<id>/handoff.md` to `Handoff.md` outside Git and edits `notes.md`. `git status` and `ls-files` still show `handoff.md` as clean and tracked. The worktree copy resolves to `null`, while main's copy equals `HEAD`.
  - `planShipCarry` schedules a deletion, `applyShipCarry` deletes main's `handoff.md`, and the archive commits without it. Ship exits 0 even though the gate read that file. Iteration 2's exact-name lookup introduced this, and iteration 3's resolver kept it.
  - Fix: when a path is in that checkout's Git listing but resolves only to a case alias, refuse before the merge instead of returning absent. This is round 2's "refuse what you can't represent" rule applied to leaves.
- **C16. The obstruction refusal fires before the conflict refusal, and following its advice drops a merged file from the archive.** Flagged by 2 lenses (anchored, cold-Codex). Verified: the obstruction check at `src/orchestrator/main.ts:3331` runs before the conflict check. The planner's `deleted` set holds only planned writes, so a conflicting merged path is listed as an obstruction.
  - Scenario: the worktree replaces directory `d/` with a file `d`, and the merge adds tracked `d/new.md`. The refusal says "Move the listed entries to a safe location, then re-run". Following it removes the merged file from main. The re-run sees both sides absent and archives without the merged change, with no warning.
  - Per the AGENTS.md rule on recovery paths, this advertised recovery silently loses data. Fix: report conflicts first, or leave conflicting paths out of the obstruction list.
- **C17. A schema-invalid worktree `status.json` passes Decision 1's check and crashes after teardown.** Flagged by cold-Codex (it also raised this in round 1's first run). Verified: `readLiveShipStatus` (`src/orchestrator/main.ts:2484-2499`) checks only that `phases` is an object.
  - With `phases.human_review` set to the string `"done"`, `getPhaseStatus` reads it as `pending`, so the gate runs and can pass. Ship merges, folds and tears down the worktree. Then `humanReview.status = 'done'` (`src/orchestrator/main.ts:3449-3450`) throws a TypeError on a string, leaving the post-fold manual recovery.
  - Decision 1 says an invalid worktree `status.json` refuses before anything else reads it. Fix: validate each present phase entry (an object whose `status` is a known phase status) inside `readLiveShipStatus`, and use the existing repair message.
- **C18. Index flags still hide code edits from the open-PR refusal.** Flagged by 2 lenses (anchored, cold-Codex). Codex reproduced it: an `assume-unchanged` `README.md` edited in the worktree; the PR merged and teardown deleted the edit.
  - The C14 fix inspects flags only under the shipped task folders. The Decision 2 code-path refusal still relies on `shipStatus(cwd)` (`src/orchestrator/main.ts:3097-3102`), which cannot see flagged paths.
  - Fix, with an open PR: list `assume-unchanged` paths, plus `skip-worktree` paths present on disk, across the worktree with the same tagged listing. Treat any whose working copy differs from the index as a code path, or refuse naming the flag. A blanket `skip-worktree` refusal would break sparse checkouts outside the task folder.
  - Spec evidence considered: Decision 2 refuses "uncommitted code the merge would not include" with no exception for flagged paths.
- **C19. The fold deletes a worktree fragment it did not fold.** Flagged by cold-Codex. Verified: `planTelemetryFold` (`src/orchestrator/telemetry-fold.ts:83-87`) queues the worktree's same-named fragment for removal whenever it is readable, without checking that it matches the main copy that was folded.
  - After a successful carry the copies differ only when the fragment is gitignored on both sides. In that case the worktree's rows are deleted unfolded. That matters for a live worktree at a non-conventional path, which teardown does not remove.
  - Decision 5 says the fold removes "the worktree's copy of each fragment it folds". Fix: queue the worktree copy only when its bytes equal the folded main copy.

#### Non-blocking (recorded, not driving the verdict)

- A merged-state case mismatch on a **main-checkout** directory refuses after the merge with worktree-oriented advice (anchored, low confidence).
- The pull-failure recovery says to "restore those copies … from git", which doesn't fit untracked leftovers (cold-Claude).
- A persistently unreadable pinned PR loops on "Re-run --ship" without naming the sidecar (cold-Claude).
- The ordered `--ship` steps in `docs/pipeline-orchestrator.md` omit the new pre-gate flag and obstruction checks (anchored).
- N7–N10, N12, N13 and N5 from earlier rounds stay optional.

#### Items for QA (not implement)

- **N6 (flagged again by cold-Codex; 3 lenses across rounds).** Amend `docs/decisions.md` §"Worktree-canonical task state from implement onward" for the one-shot ship carry.
- **N14 plus F7 (anchored).** Record these spec amendments in `done.md`:
  - An unreadable merged lookup refuses (round 1, C2).
  - Task-folder ownership is decided per worktree (round 1, C4).
  - The index-flag and path checks also run for live worktree tasks that are not carry candidates, which departs from Decision 4's "proceed exactly as today".
  - In the merged state, an invalid-UTF-8 name outside the task folder refuses instead of warning.

  All of these are correct fail-closed behavior.
- **R6 residue.** The two ship test files run in 45–55 s each. QA may record a follow-up to split them further.

#### Spec Gaps

(none)

### Dismissed Cold Findings

- Dismissed (cold-Codex): Verify carried files reach the archive commit when an archive-only ignore rule matches — this is the third time it has been raised, and the earlier reasons stand. Not committing such files follows the project's own ignore configuration. Untracked main-checkout task files are staged the same way on `main`, and no gate-read artifact is affected.
- Dismissed (cold-Codex): Preserve staged executable modes under `core.fileMode=false` — this is optional N5 (low severity). Committed executables lose the bit on archive in such repos on `main` too, and Known Risks says the mode comparison follows what Git reports.
- Dismissed (cold-Codex): Tell operators to move embedded repos outside the worktree — a wording-only message change (N9). Dropped under the round-3 discipline.
- Dismissed (cold-Claude): Merged-state code paths are only warned about and then deleted at teardown — this is spec-intended. Decision 4: "Uncommitted code paths in the merged state get a warning listing them as not part of the merged PR; they are deleted at teardown, as today."
- Dismissed (cold-Claude): Preserved telemetry is restored on proof or pull failure only when something was carried, and other post-preservation die sites skip the restore — this predates the task (on `main` those paths did not restore either). Decision 4 keeps non-carry tasks "exactly as today". Already recorded as optional N7.
- Dismissed (cold-Claude): Pipeline-owned telemetry files are not exempt from the code-path rule — the spec lists the exemptions exhaustively: a verified `node_modules` symlink and `.env*` symlinks into the main checkout ("These are exempt and are neither").
- Dismissed (cold-Claude): The main-checkout conflict check runs only for carry candidates — this is spec-intended. Decision 3: "For a task that is not a carry candidate, main-checkout task-folder dirt is archived as today."
- Dismissed (cold-Claude): Files are carried before merge proof, and the proof message's `git branch -D` fails with a live worktree — dismissed in round 2 with spec evidence (Carry timing row, Decision 6, Known Risks). The proof message predates the task, and the forge-proof gate is a Non-Goal.
- Dismissed (cold-Claude): The merged-state warning is untrue for a non-conventional worktree that teardown leaves in place — the inaccuracy errs toward keeping data. This is optional N13.
- Dismissed (cold-Claude): Flag and path checks run for tasks with clean folders — this is a correct fail-closed choice (a flag can hide the edit the gate read). It is recorded for QA with F7 above.
- Dismissed (cold-Claude): The legacy `worktree list` path is decoded with `decodePorcelainPath` — low confidence and unverified that older Git emits an unquoted path beginning with `"`. No concrete reproduction.
- Dismissed (cold-Claude): A symlinked fragment's target is folded into shared docs — the same behavior exists for main-checkout fragments on `main`. Low confidence and outside this task's scope.
- Dismissed (cold-Claude): A stray `.canon-ship-*` temp file after SIGKILL — dismissed in round 1. The next run surfaces it as a conflict instead of committing it silently.
- Dismissed (cold-Claude): Repeated directory scans and `git hash-object` spawns per file — a performance note with no incorrect result.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

Fix C15–C19. Keep each fix inside the shared helpers from iteration 3 (`resolveShipTaskPath`, `shipTaskFiles`' tagged index listing, `readLiveShipStatus`) and the fold plan. Everything else is non-blocking or a QA item.
