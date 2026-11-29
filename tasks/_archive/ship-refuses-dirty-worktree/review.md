# Code Review: ship-refuses-dirty-worktree

> Reviewer: Claude | Spec: `tasks/ship-refuses-dirty-worktree/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

Code review is synthesized by a foreman from its lenses: an anchored Claude lens that applies the Stage 1 / Stage 2 charter below and a cold-Claude lens that reads only the diff. In mixed mode a third, cold-Codex lens, pre-obtained by the orchestrator as an unanchored diff review from a different model family, joins them; Claude mode has the anchored and cold-Claude lenses only. The foreman writes this single consolidated artifact and verdict.

The anchored review runs in two stages on the first round. **Stage 1 is a gate.** If it fails, skip Stage 2 entirely and send back — do not write code-quality findings against code that's about to change.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

Lens inputs this round: the anchored Claude lens (`STAGE_1: pass`, signal `changes_requested`), the cold-Claude lens (13 findings, signal `changes_requested`), and the injected cold-Codex review (1 finding, archived in `tasks/ship-refuses-dirty-worktree/review-cold-codex.md`). All three lens returns were valid.

## Stage 1 — Spec Compliance (gate)

### Validation Gate

Did the implementer's `handoff.md` pass all applicable checks?

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification. One linked-worktree test is skipped because the sandbox restricts Git metadata writes, and the handoff records why.
- [x] Red-first evidence recorded for each red-first AC. The anchored lens re-ran AC-22 and AC-23 against `5463c21` and confirmed that they fail there.
- [x] Self-Check evidence in the effective record is not contradicted by the diff

The anchored lens re-ran `lint`, `type-check`, `sync-templates:check` and `docs-refs-check`, and all passed. Its scratch `tsup` build matched the committed `dist/` byte for byte. The targeted suites passed: 119 of 119 for the second worktree suite plus the fold suite, and 186 of 186 for the first worktree suite, `tests/run-task-safety-worktrees-pr.test.ts` and `tests/run-task-ship-proof.test.ts`. The full `npm test` was not re-run in review. The handoff records 2,453 passing tests.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1 | Pass | A worktree-only `Pass` row is archived, the exact REST merge request is asserted, and the task branch is not pushed. Red-first against `a66e74e`. |
| AC-2 | Pass | The table-driven carry covers every listed row, the ignored sidecar and the absent `skip-worktree` path. The staged rename to an ignored name is not among the listed rows (see F1). |
| AC-3 | Pass | The hook, the follow-ups listing and the QA fold read the carried copy. |
| AC-4 | Pass | A base change to the task tree stops ship before the hook and fold, and preserved telemetry is restored. |
| AC-5 | Pass | A merged, behind base fast-forwards before the gate, ship refuses on the merged pending row with the main-checkout hint, and the retry archives. Red-first. |
| AC-6 | Pass | All code-path variants refuse. Canon's links and an absent `skip-worktree` file ship. Red-first. |
| AC-7 | Pass | Behind, detached, other-branch and combined cases refuse. The at-tip case ships. Red-first. |
| AC-8 | Pass | Unstaged and staged-only main-checkout dirt, ignored sidecars, dirt in non-candidate tasks, and conflicts from several bundle tasks. |
| AC-9 | Pass | A retry after a merge-proof failure, and the restore after a partial `git apply`. |
| AC-10 | Pass | Every kind of damaged `status.json`, in both the open and merged states, with no stack trace. Red-first. |
| AC-11 | Pass | Gate hints for the open and merged states. The direct phase close and the `worktree: false` path keep the shared message. |
| AC-12 | Pass | The baselines for no forge, no PR and an unreadable open listing match. |
| AC-13 | Pass | Fold retention and rollback that preserves modes and symlinks. Red-first against `c05d6a6`. |
| AC-14 | Pass | Full-send then ship, and a stamp refresh then ship, in real worktrees. |
| AC-15 | Pass | The `worktree: false`, orphaned-worktree and override fixtures pass unchanged. |
| AC-16 | Pass | A shared worktree archives both edits. One code path gives one refusal. |
| AC-17 | Pass | Merge rejection, and the merge-proof restore with and without a carry. |
| AC-18 | Pass | Pre-merge and post-merge probe failures, the warning when the merged-state patch build fails, and the embedded-repository refusal. |
| AC-19 | Pass | Asserted directly. AC-1 pins the request line. |
| AC-20 | Pass | Docs, help, skills and mirrors updated. `sync-templates:check` passes. |
| AC-21 | Pass | Fetch, rev-list and pull probe refusals, the mixed bundle, and the override route for phase repair. |
| AC-22 | Pass | Cases (a)–(e) pass and fail on `5463c21`. The tip-diff probe is not covered when a path shares the base branch's name (see F2). |
| AC-23 | Pass | The four-task bundle prints the merged, open and unproven commands, and the merged retry archives the merged tasks. |
| AC-24 | Pass | Runtime text, help, the flag table, the skill, the recovery guide and the scaffold-push decision describe ahead-only admission and the `--autostash` rebase. |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation. Item 1 has the open-PR scaffold-commit caveat noted in R1.

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail** — skip Stage 2, final verdict below is `Changes requested`

## Stage 2 — Code Quality (only if Stage 1 passed)

### Summary

The implementation is thorough. It builds the carry from Git rather than a hand-written resolver, and it covers worktree state, phase repair, base admission and partial-bundle recovery with real linked-worktree fixtures. All 24 ACs pass. Two verified correctness bugs remain, each from a different lens. F1 silently drops a staged task artifact during the carry, which the base version did not do. F2 makes merged cleanup with an admitted ahead-only base refuse permanently when the main checkout has a path with the same name as the base branch. Both have narrow fixes. The rest are risks and nits.

### Findings

#### Correctness Bugs

- **F1 (`code-bug`, cold-Codex; verified by the foreman against the code): staged task files under a gitignored name are dropped from the carry.** At `src/orchestrator/main.ts:2723-2724`, `buildShipTaskTree` starts the temporary index from `HEAD` (`read-tree`) and then runs `git add -A -- tasks/<id>/`. It never looks at the real index's staged entries (`src/orchestrator/main.ts:3099-3121` passes the real index only for the `skip-worktree` omissions). Suppose an operator runs `git mv tasks/<id>/notes.md tasks/<id>/notes.log`, and `*.log` is ignored in the task folder. The real index has the new file as a staged addition. The temporary index sees the old path deleted and the new path as an untracked ignored file, which `add -A` does not add. The patch carries only the deletion, `--ship` exits 0, teardown removes the worktree, and neither name is archived. Before this change, `main` at least archived the original file. A file force-added under an ignored name (`git add -f`) is lost the same way. Git does not treat a staged file as ignored, so the spec counts it as a task-folder change: `tasks/ship-refuses-dirty-worktree/spec.md:45` lists "staged … renamed" separately from "untracked and not gitignored". The spec does not justify the loss. Fix: add to the temporary index every real-index stage-0 entry under `tasks/<id>/` that is missing from `HEAD`, before `add -A`. For example, run `git add -f` on those paths, or force-add every path the real index tracks. Alternatively, refuse before the merge when such an entry exists. Add a test row that covers `git mv` and `git add -f` to an ignored name.
- **F2 (`code-bug`, anchored; reproduced by the lens, code confirmed by the foreman): the tip-diff probe is ambiguous when a path shares the base branch's name.** At `src/orchestrator/main.ts:1905`, the probe runs `gitSafeAtRaw(REPO_ROOT, 'diff', '--no-renames', '--name-only', '-z', remote, baseBranch)` with a bare branch name and no `--`. Take a base `dev` and a top-level `dev/` directory or `dev` file in the main checkout. Git exits 128 with "ambiguous argument 'dev': both revision and filename". Merged cleanup with a live worktree and an ahead-only base then always refuses with "could not sync dev with origin. git diff …", and a re-run cannot clear it. Fix: pass `refs/heads/${baseBranch}`, as the sibling `getUnpushedBaseCommits` already does, and end the arguments with `--`. Add a fixture in which a path in the checkout has the base branch's name.

#### Risk / Guardrails

- **R1 (anchored; pre-existing, now more visible): open-PR `--ship` still refuses an ahead-only scaffold base that merged cleanup now admits.** `verifyBaseDivergence` (`src/orchestrator/main.ts:2362`, `src/orchestrator/main.ts:3239-3250`) still refuses another task's unpushed scaffold commit at open-PR `--ship` unless `--allow-divergent-base` is passed. With the flag, the plain `git pull origin <base>` after the merge can fail on a divergent base under the default config of Git 2.27 and later. That run gives `pullFailed`, and the retry takes the merged path, where the worktree's resolved row is not archived. It is outside the amendment's scope. QA should record it as a follow-up, because it affects Human Test Plan item 1 whenever a second task has been started.
- **R2 (cold-Claude, low): the main-checkout dirt check for carry candidates (`src/orchestrator/main.ts:3134`) uses porcelain status only.** It misses `assume-unchanged` or `skip-worktree` edits in the main checkout's task folder, which the worktree side detects with `shipFlaggedCodePaths`. If the hidden edit conflicts with the carry, `git apply --check` fails after the PR has merged, and the recoverable post-merge stop and merged retry follow. If it does not conflict, the edit is archived. D5 in `tasks/ship-refuses-dirty-worktree/spec.md:309` and its Judgment Call at `tasks/ship-refuses-dirty-worktree/spec.md:372` base this check on porcelain status, so this is not blocking. The implementer may close it cheaply by reusing `shipFlaggedCodePaths` while fixing F1.
- **R3 (anchored, low): a merged-path retry refuses a commit made by a post-merge hook.** If a failure after `runPostMergeHook` leaves the hook's commit local, the merged-path retry refuses it as not canon-safe (`src/orchestrator/main.ts:1895-1910`). The old equality rule also refused it, so this is not a regression. The docs' "as today" wording is accurate only for the first run.

#### Optional Cleanup / Nit

- **N1 (anchored + cold-Claude, flagged by 2 lenses): the retained-fragment warning says "left in place", but teardown removes the copy.** `src/orchestrator/main.ts:3436-3437` warns that differing worktree fragments "were left in place", and `teardownWorktree` force-removes them later in the same run. The rule in D7 (`tasks/ship-refuses-dirty-worktree/spec.md:319`) holds at the fold boundary, where AC-13 tests it. The operator-facing wording should say the fragment is not folded and will be removed with the worktree, or name the path to copy it out first.
- **N2 (anchored + cold-Claude, flagged by 2 lenses): the trust in the pinned `.pr-number` sidecar is not cross-checked.** `mergedBeforeRun` (`src/orchestrator/main.ts:3272-3286`) puts a task in the merged retry group on the sidecar alone, with no check of the head SHA. The merged-state lookup is skipped when a sidecar is pinned (`src/orchestrator/main.ts:3002-3013`). A reused branch whose sidecar names a stale PR could be misgrouped, or could miss the merged-live path. Both are unlikely.
- **N3 (anchored): the guard in `tests/run-task-ship-worktree-state-2.test.ts:314` does not reject the full-bundle command.** The regex `` /`canon run a(?: b| c d)? --ship`/ `` does not reject `` `canon run a b c d --ship` ``. Add an explicit `doesNotMatch` assertion.
- **N4 (anchored): misleading help placement.** In `src/orchestrator/cli.ts:48-50`, "If canon's scaffold base push is rejected, warns and continues." now follows "This flag does not change merged cleanup." and reads as if it applies to `--ship`. Move it, or scope it to `--pr`/`--push`.
- **N5 (anchored): the recovery pointer does not match one runtime message.** `.claude/skills/canon-pipeline/recovery.md:127-129` sends every task-ship refusal to the `--autostash` section. The non-strict refusal at `src/orchestrator/main.ts:1924-1926` (pre-existing) still prints a plain `git rebase origin/<base>`, which fails when telemetry dirt has been restored. Consider adding `--autostash` to that message.
- **N6 (cold-Claude): a stale `docs/codebase-map.md:64` row.** It describes the `--ship` base-divergence gate only as `verifyBaseDivergence`. Merged cleanup with a live worktree now uses the strict admission in `assertLocalBaseInSyncWithOrigin`. The update is one clause.
- **N7 (cold-Claude, low): false positive for flagged symlinks with `core.symlinks=false`.** In `shipFlaggedCodePaths` (`src/orchestrator/main.ts:2702-2714`), an `assume-unchanged` or `skip-worktree` symlink entry checked out as a regular file computes as mode `100644`. It is then reported as a code edit and refuses with a false positive. This is rare.
- **N8 (cold-Claude, low): an operator who exports the override can ship without the new checks.** `CANON_TASKS_DIR_OVERRIDE` disables the new worktree checks, as the spec intends (`tasks/ship-refuses-dirty-worktree/spec.md:43`, `tasks/ship-refuses-dirty-worktree/spec.md:105`, AC-12). The docs now show the override for phase repair, as an inline prefix on `canon task phase` and not on `canon run`. An operator who exports it before running `--ship` with an open PR skips the new refusals. Consider a one-line note in the recovery docs: "set it per command; do not export it".

#### Spec Gaps

(none new.) The stale `README.md` shipping and flag text (`README.md:108`, `README.md:316`, `README.md:358`, `README.md:361`, flagged by the anchored and cold-Claude lenses) is the spec's out-of-scope follow-up S1 (`tasks/ship-refuses-dirty-worktree/spec.md:627`). The worktree-canonical decision follow-up in `docs/decisions.md` stays a QA follow-up, as the handoff Blockers record. QA must list both in `done.md` follow-ups. Neither is a new spec gap.

### Dismissed Cold Findings

- Dismissed (cold-Claude): Ship warns about uncommitted code in a live worktree when the PR merged before the run, then deletes it at teardown (`src/orchestrator/main.ts:3113`). The behavior is real, but the spec explicitly intends it: `tasks/ship-refuses-dirty-worktree/spec.md:67` says that merged-state code paths "get a warning listing them as not part of the merged PR; they are deleted at teardown, as today". `tasks/ship-refuses-dirty-worktree/spec.md:305` repeats this. Only cold-Claude flagged it. Cold-Codex did not, so there is no cross-model agreement to override the spec.
- Dismissed (cold-Claude): `CANON_TASKS_DIR_OVERRIDE` skips every new open-PR check. The exclusion is the spec's definition of a live worktree (`tasks/ship-refuses-dirty-worktree/spec.md:43`) and a Non-goal (`tasks/ship-refuses-dirty-worktree/spec.md:105`), pinned by AC-12 and AC-15. The documented usage is per command. The operator-facing caveat is kept as nit N8.
- Dismissed (cold-Claude): An edit made in the worktree between the carry snapshot and teardown is lost (`src/orchestrator/main.ts:3121` vs `:3357`/`:3459`). `--ship` has never locked the worktree. Its concurrency model is unchanged by this diff, and an operator does not ship while a pipeline is still writing in the worktree. This is low likelihood and outside the task.
- Dismissed (cold-Claude): The phase guard now runs after the GitHub lookups and the remote-tracking fetch (`src/orchestrator/main.ts:2937`, `:3055`, `:3161`). The source of the phase depends on the PR state, by design: D4 reads the merged `status.json` from the main checkout after the sync. The deferred step changes only remote-tracking refs, which is not a destructive change to git state.
- Dismissed (cold-Claude): Admitted scaffold commits that touch `tasks/_archive/<id>/` cause a `renameSync` failure after the fold (`src/orchestrator/main.ts:1894-1911`). Canon's scaffold subjects never produce a local archive commit for a task that has not shipped. This is speculative, and the lens rated it low confidence.
- Dismissed (cold-Claude): After a carry, a retry's `git pull --ff-only` can be blocked by the carried dirt when origin later changes the same files (`src/orchestrator/main.ts:1929-1935`). The refusal names the failed pull, and nothing is lost, because AC-9's retry path archives the carried files. Only the hint is generic. Low confidence and low severity.
- Dismissed (cold-Claude): Without `gh`, no live-worktree checks run (`src/orchestrator/main.ts:2966-3024`). Without a forge, `--ship` is in the spec's "Other" state, which deliberately keeps today's behavior (AC-12, no-forge baseline). The behavior predates this diff.
- Dismissed (cold-Claude): The `--pr` dirty-tree guard (`src/orchestrator/main.ts:1634-1700`) does not detect hidden index flags. `--pr` is outside this task's scope. The new checklist line is an operator instruction ("commit or revert"), not a claim that `--pr` enforces it. A possible follow-up, not a defect in this diff.

## Final Verdict

- [ ] **Approved** — ship as-is
- [ ] **Approved with nits** — ship after addressing optional items (or not)
- [x] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
- [ ] **Spec gap** - root cause is the spec, not the code; halt for human instead of routing to implement

Required for the next iteration: F1 and F2, each with a regression test. Optional items for the same pass: R2, N1 and N3–N8. QA records R1 and the S1 and decisions follow-ups.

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

## Round 2 — verifying iteration 1's response to round 1

**Scope:** Full — base `main` — reason: delicate

Lens inputs this round: the anchored Claude lens (`STAGE_1: pass`, signal `approve`, with three risks and two nits), the cold-Claude lens (12 findings, signal `changes_requested`), and the injected cold-Codex review (4 findings, archived in `tasks/ship-refuses-dirty-worktree/review-cold-codex.md`). All three lens returns were valid. The handoff's response to round 1 is the section headed "Iteration 2 — addressing review round 1" in `tasks/ship-refuses-dirty-worktree/handoff.md`.

### Stage 1 — Acceptance Criteria Re-Check

The validation gate passes:

- **Iteration re-run:** the handoff's re-run shows lint, type-check, build, `sync-templates:check`, `docs-refs-check`, `npm test` (2,455 passed, 1 sandbox skip) and `git diff --check` all passing.
- **Lens re-checks:** the anchored lens re-ran type-check, lint and `sync-templates:check`, plus 36 targeted tests, and all passed. A scratch `tsup` build matched `dist/cli/index.js` byte for byte. `dist/orchestrator/run-task.js` differed only in a `node_modules` path comment caused by the symlinked `node_modules`.
- **Red-first:** the lens re-confirmed the iteration's red-first rows by running the new tests against `7234537`. All five fail there.
- **Self-Check:** the effective rows (Iteration 2) are not contradicted by the diff.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met (unchanged from round 1) | Exact REST merge line, no task-branch push. |
| AC-2 | Met | New rows: a `git mv` to an ignored name and a `git add -f` file with an unstaged edit, both checked in the committed archive blob. Tracked files that become ignored, or that were committed under an ignored name, are still dropped (B1). |
| AC-3 | Met (unchanged) | |
| AC-4 | Met (unchanged) | |
| AC-5 | Met (unchanged) | |
| AC-6 | Met (unchanged) | |
| AC-7 | Met (unchanged) | |
| AC-8 | Met (unchanged) | The listed rows pass. The main-checkout check still misses hidden and ignored obstructions (B2). |
| AC-9 | Met | The ignored carry survives the merge-proof stop and reaches the published archive after the retry. |
| AC-10 | Met (unchanged) | |
| AC-11 | Met (unchanged) | |
| AC-12 | Met (unchanged) | |
| AC-13 | Met (unchanged) | `src/orchestrator/telemetry-fold.ts` is unchanged this iteration. |
| AC-14 | Met (unchanged) | |
| AC-15 | Met (unchanged) | |
| AC-16 | Met (unchanged) | |
| AC-17 | Met (unchanged) | |
| AC-18 | Met (unchanged) | |
| AC-19 | Met (unchanged) | |
| AC-20 | Met (unchanged) | |
| AC-21 | Met (unchanged) | |
| AC-22 | Met | The tip diff uses fully qualified refs and `--`. The (a,d) fixture adds a tracked file named `main` and checks that it is published. |
| AC-23 | Met | The regex now also rejects the full four-task retry command. |
| AC-24 | Met (unchanged) | |

### Verifying Round 1 findings

- _correctness bug:_ "F1: staged task files under gitignored names are dropped from the carry". **Partially addressed.** Staged and force-added *additions* are now seeded into the temporary index (`src/orchestrator/main.ts:2733-2737`, `src/orchestrator/main.ts:2756-2758`). The archive step force-stages them (`src/orchestrator/main.ts:3518-3525`), and the merged retry recognizes them (`src/orchestrator/main.ts:2824-2840`). The same bug class persists for tracked files that are modified, unmodified, or become ignored (B1 below).
- _correctness bug:_ "F2: the tip-diff probe is ambiguous when a path shares the base branch's name". **Addressed** at `src/orchestrator/main.ts:1905-1906`, with a fixture containing a tracked file named `main`.
- _nit:_ N3 is **addressed** (`tests/run-task-ship-worktree-state-2.test.ts:326`). N6 is recorded as an Iteration 2 Blocker. N1, N2, N4, N5, N7 and N8 are still open, as optional items. R2 is **still open and now blocking** (it is folded into B2). R1, R3, S1 and the worktree-canonical decision remain QA follow-ups or accepted risks.

### New findings

#### Correctness Bugs

- **B1 (`code-bug`, flagged by 3 lenses: cold-Codex, anchored, cold-Claude): tracked task files under ignored names are still dropped from the archive commit.**
  - **Where:** `src/orchestrator/main.ts:2792-2793` and `src/orchestrator/main.ts:3518-3525`.
  - **Why:** the force-stage list contains only `ignoredAdditions`, the paths whose diff-tree status is `A`. Everything else goes through `stageArchiveChanges` (`src/orchestrator/main.ts:2394`, `git add -A`). That stages the deletion of `tasks/<id>/x.log` but skips `tasks/_archive/<id>/x.log`, which became an untracked ignored file when `renameSync` moved it.
  - **Codex's reproduction:** an open-PR worktree edits a tracked `evidence.log` and adds a task-local `.gitignore` with `*.log`. The carry applies both. The archive commit then deletes `evidence.log` and never adds the archived copy. `--ship` exits 0, and the evidence is gone from the base. In `main`, without the carry, the evidence was archived.
  - **Committed force-added file:** the same happens to a force-added file committed on the PR branch, with or without an uncommitted edit (anchored lens). That case predates this task, but the carry now reaches it with an edit applied and then discarded.
  - **Pattern:** this is the second round in which this class (a tracked path dropped because Git ignores its name) has come back at a new site.
  - **Fix:** preserve every *tracked* path of the shipped folders, not just carried additions. Before the archive move, list the main checkout's `ls-files --cached --ignored --exclude-standard -- tasks/<id>/`, after the carry and with the carried `.gitignore` in place. Force-stage the archive counterpart of each path in one shared helper, used by both the open-PR and merged paths. Add test rows for a carried modification to a tracked file that a carried `.gitignore` makes ignored, and for an unmodified committed force-added file.
- **B2 (`code-bug`, flagged by 3 lenses: cold-Codex, anchored, cold-Claude; round-1 R2 escalated): the pre-merge main-checkout check sees only porcelain status.**
  - **Where:** `src/orchestrator/main.ts:3155-3168` builds the carry-candidate refusal from `shipStatus` alone.
  - **First failure, hidden edits (Codex reproduced it):** an `assume-unchanged` or `skip-worktree` edit to a task file in the main checkout passes the refusal. The main-only edit is then archived, even though the gate read the worktree's copy, and the original tracked path is left behind. This breaks the task's core invariant that the gate and the archive read one copy. D5 (`tasks/ship-refuses-dirty-worktree/spec.md:309`) requires a refusal on "any uncommitted, non-gitignored change", and a flagged edit is an uncommitted change. The Judgment Call at `tasks/ship-refuses-dirty-worktree/spec.md:372` justified porcelain only by staged visibility and did not exempt index flags. The implementer can fix this within the spec.
  - **Second failure, ignored obstructions (anchored lens; new with F1's fix):** an untracked ignored main-checkout file at a path the patch now adds (for example a stale `tasks/<id>/run.log`) passes the refusal. `git apply --check` then fails *after the merge*. `stopCarry` drops every carried edit, including the `Pass` row, and the retry refuses at the merged gate.
  - **Fix:** for each carry candidate, run the same hidden-edit detector the worktree uses (`shipFlaggedCodePaths`, scoped to the task folder) against the main checkout. Before the merge, also refuse when any path the patch adds already exists in the main checkout, ignored or not, unless it is already the same copy. Add red-first rows for an `assume-unchanged` main edit and an ignored obstruction.
- **B3 (`code-bug`, cold-Codex; verified by the foreman against the code): verified `node_modules` symlinks inside a shipped task folder enter the carry patch.**
  - **Where:** `buildShipTaskTree` (`src/orchestrator/main.ts:2725-2750`) runs `add -A` over the whole folder. The `exemptNodeModulesPath` filter is applied only to the code-path list (`src/orchestrator/main.ts:3093-3096`).
  - **Spec:** `tasks/ship-refuses-dirty-worktree/spec.md:268` says that a verified `node_modules` symlink is "exempt from every list".
  - **Failure:** a `node_modules/` ignore rule written with a trailing slash does not match a symlink. Codex reproduced an npm workspace inside a task folder with a populated `node_modules` directory in the main checkout. `--ship` merged the PR, deleted the remote branch, and then failed to apply the carry.
  - **Severity and fix:** the case is unlikely, but the spec is explicit and the failure comes after the merge. Pass the verified exemptions into patch construction, so these links are neither carried nor archived.

#### Risk / Guardrails

- **R4 (anchored): the merged-retry treatment of ignored additions is identified by content comparison** (`src/orchestrator/main.ts:2836`). A main-checkout ignored file that happens to match a worktree addition is force-archived even with no earlier interrupted carry. When the two copies differ, the main checkout's ignored copy is also left out of the archive, and nothing says so. The handoff Blocker records the first half. If B1's helper force-stages every tracked path, this goes away for tracked files. Otherwise add a test for the differing case.
- **R5 (cold-Claude): unresolved conflict entries in the task folder are carried with conflict markers** (`src/orchestrator/main.ts:2725-2750`, `src/orchestrator/main.ts:3117-3120`). The lens verified this in a scratch repo. A `UU tasks/<id>/handoff.md` left by a conflicted stash pop is not a code path, and `add -A` carries the working file, markers included. The gate reads that same copy, so the "one copy" invariant holds, but an unresolved conflict reaches the base without review. Refusing stage 1–3 entries under shipped folders before the merge would be a cheap guard. This is not blocking.

#### Optional Cleanup / Nit

- **N9 (cold-Codex): a deleted `status.json` for a secondary task in a shared worktree gives a misleading message.** If the main checkout still has a branchless scaffold, `resolveShipCwd` falls back to it (`src/orchestrator/main.ts:2895-2897`), and ship refuses with a wrong-phase message instead of D1's "restore it from git". Ship still refuses, so nothing is lost. Identifying shared-worktree ownership from the committed status would fix the message.
- **N10 (anchored): the other strict-branch probes still use the short `origin/<base>` name** (`src/orchestrator/main.ts:1869`, `src/orchestrator/main.ts:1882`, `src/orchestrator/main.ts:1946`), while the F2 diff uses `refs/remotes/origin/<base>`. A local branch named `origin/<base>` would make them read a different ref. This is rare. Qualify them alongside the B1 and B2 work.
- **N11 (anchored): test gap for a root ignore rule.** No test covers a root `.gitignore` rule such as `/tasks/*/*.log`, which stops matching at the archive depth. B1's helper tests should include one.
- **N12 (cold-Claude): the post-merge carry stop could say how to keep the edits.** The stop message (`describeUnappliedShipCarry`) says the edits were not carried, and that the re-run archives the main checkout's copy. It could also tell the operator to copy the worktree's task edits into the main checkout's `tasks/<id>/` before re-running, so the forced teardown on the merged path does not discard them.
- Round 1 N1, N2, N4, N5 (cold-Claude re-flagged N5 at `src/orchestrator/main.ts:1927`), N7 and N8 remain open as optional items.

### Dismissed Cold Findings

- Dismissed (cold-Claude): After a post-merge carry stop, the re-run takes the merged path, only warns, and teardown removes the worktree's edits (`src/orchestrator/main.ts:3250`). The spec intends this. AC-4 pins the post-merge stop followed by a merged-cleanup retry, and `tasks/ship-refuses-dirty-worktree/spec.md:264`, `tasks/ship-refuses-dirty-worktree/spec.md:305` and `tasks/ship-refuses-dirty-worktree/spec.md:549` define the merged state as "nothing is carried … listed in a warning as not archived". Codex did not flag it. The improvement to the message is kept as nit N12.
- Dismissed (cold-Claude): `checkUnarchivedShipEdits` catches every error and proceeds to teardown (`src/orchestrator/main.ts:2842`). The spec says so explicitly: `tasks/ship-refuses-dirty-worktree/spec.md:339` ("If it fails, the warning says the worktree's state could not be read, and `--ship` proceeds") and the Judgment Call at `tasks/ship-refuses-dirty-worktree/spec.md:376`. AC-18 pins it.
- Dismissed (cold-Claude): Merged-state detection accepts only a 40-hex `headSha` and so fails in SHA-256 repositories (`src/orchestrator/main.ts:3041`). The code is as described, but the path needs a GitHub PR, and GitHub does not host SHA-256 repositories. The failure also refuses safely with a retry message.
- Dismissed (cold-Claude): Merged cleanup with a live worktree admits ahead-only scaffold commits without `--allow-divergent-base`, and `tasks/_archive/<id>/` is not covered (`src/orchestrator/main.ts:1897-1920`). Admitting safe ahead-only bases without the flag is Amendment Round 2's explicit rule (AC-22, AC-24, the scaffold-push decision in `docs/decisions.md`). The `tasks/_archive/<id>/` variant was dismissed in round 1 as speculative, and the scaffold subjects canon writes do not produce it. The asymmetry with open PRs is round 1's R1 (a QA follow-up).
- Dismissed (cold-Claude): Phase repair through the override followed by a manual worktree removal reverts the edited `status.json` on the orphaned path (`src/orchestrator/main.ts:3226-3231`). D12's recovery (`tasks/ship-refuses-dirty-worktree/spec.md:350`) assumes the worktree is still live. Removing the worktree by hand in between is outside the documented flow. Low confidence.
- Dismissed (cold-Claude): `readLiveShipStatus` runs on any registered conventional worktree before the PR state is known (`src/orchestrator/main.ts:2884`). D1 (`tasks/ship-refuses-dirty-worktree/spec.md:274`) requires this check "for each live worktree, before anything else reads it" in all states. The recovery wording for a file never committed to git is a minor edge case.
- Dismissed (cold-Claude): Live worktrees whose PR is neither open nor base-matching merged get no guard before teardown (`src/orchestrator/main.ts:3027`, `src/orchestrator/main.ts:3068`). That is the spec's Other state, deliberately unchanged (AC-12, `tasks/ship-refuses-dirty-worktree/spec.md:105`).
- Dismissed (cold-Claude): The README and the `docs/codebase-map.md:64` restatements are stale (`README.md:358`, `README.md:361`). This is valid, but it is already tracked: `README.md` is the spec's out-of-scope follow-up S1 (`tasks/ship-refuses-dirty-worktree/spec.md:627`), and the codebase-map row is round 1's N6, recorded as an Iteration 2 Blocker. QA must list both as follow-ups.
- Cold-Claude's main-checkout hidden-edit gap and its tracked-but-ignored archive gap are not dismissed. They are folded into B2 and B1. Codex's shared-worktree status finding is kept as N9, and its other three findings are B1–B3.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

Required for the next iteration: B1, B2 and B3, each with red-first regression rows. B1 and B2 should each go through one shared helper: tracked-path preservation at the archive move, and one dirt detector for the main checkout and the worktree. That way this bug class stops reappearing at new sites. Optional: R5, N9–N12, and the open round-1 nits. The anchored lens signalled approve, but the foreman's verdict follows the code bugs that survived verification, and all three are verified against the code.

## Round 3 — verifying iteration 2's response to round 2

**Scope:** Full — base `main` — reason: delicate

Lens inputs this round:

- **Anchored Claude lens:** `STAGE_1: pass`, signal `changes_requested`.
- **Cold-Claude lens:** 11 findings, signal `changes_requested`.
- **Injected cold-Codex review:** 4 findings, archived in `tasks/ship-refuses-dirty-worktree/review-cold-codex.md`.

All three lens returns were valid. The handoff's response to round 2 is the section headed "Iteration 3 — addressing review round 2" in `tasks/ship-refuses-dirty-worktree/handoff.md`. Under round-3 discipline, only correctness bugs and spec gaps drive the verdict. Optional nits and wording findings are folded or omitted below.

### Stage 1 — Acceptance Criteria Re-Check

The validation gate passes:

- **Iteration re-run:** the handoff's re-run shows lint, type-check, build, `sync-templates:check`, `docs-refs-check`, `npm test` (2,464 passed, 1 sandbox skip), the focused ship run (33 of 33) and `git diff --check` all passing.
- **Red-first:** the anchored lens re-ran this iteration's red-first rows against an export of `e182d3a` with HEAD's tests. All 9 new cases failed: the B1 rows, the B2 hidden, differing and matching rows, B3 and R4.
- **Targeted tests:** 38 of 38 targeted tests pass on HEAD, and the lens re-ran `sync-templates:check`.
- **Self-Check:** the effective rows (Iteration 3) are not contradicted by the diff.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met (unchanged) | |
| AC-2 | Met | New B1 rows: a carried ignore rule over a tracked edit, and a committed force-added file in both states. A carried *deletion* of a file flagged in the main checkout is still mishandled (C1). |
| AC-3 | Met (unchanged) | |
| AC-4 | Met (unchanged) | |
| AC-5 | Met (unchanged) | |
| AC-6 | Met | A verified in-task workspace link is excluded through `:(exclude,literal)` pathspecs. |
| AC-7 | Met (unchanged) | |
| AC-8 | Met | `shipDirtyPaths` now checks index flags in the main checkout, and `checkShipAdditions` refuses obstructions. For a path that is tracked and clean in the main checkout, the obstruction and reuse logic misfires (C2). |
| AC-9 | Met | |
| AC-10 | Met (unchanged) | |
| AC-11 | Met (unchanged) | |
| AC-12 | Met (unchanged) | |
| AC-13 | Met (unchanged) | |
| AC-14 | Met (unchanged) | |
| AC-15 | Met (unchanged) | |
| AC-16 | Met (unchanged) | |
| AC-17 | Met (unchanged) | Rollback now leaves matching additions out of `restoreShipPatch`. |
| AC-18 | Met | The add-probe shim was updated to match the new argv. |
| AC-19 | Met (unchanged) | |
| AC-20 | Met | Help, flag table, guide and checklist mention hidden edits and obstructions. Mirrors are in sync. |
| AC-21 | Met (unchanged) | |
| AC-22 | Met (unchanged) | |
| AC-23 | Met (unchanged) | |
| AC-24 | Met (unchanged) | |

### Verifying Round 2 findings

- _correctness bug:_ B1, "tracked task files under ignored names dropped from the archive commit". **Addressed for present files.**
  - Main-index trackedness is recorded before the move (`src/orchestrator/main.ts:3619-3624`).
  - `stageShipArchives` force-stages the ignored archive counterparts (`src/orchestrator/main.ts:2943-2967`).
  - The removal of flagged entries at their old names still depends on the file being on disk (C1).
- _correctness bug:_ B2, "pre-merge main-checkout check sees only porcelain status". **Addressed.**
  - Hidden index flags go through the shared `shipDirtyPaths` (`src/orchestrator/main.ts:3270-3271`).
  - Ignored, parent-file and directory obstructions refuse before the merge (`src/orchestrator/main.ts:2919-2939`).
  - Equal copies are rechecked after the merge.
  - The obstruction logic introduced a new misfire on tracked paths (C2).
- _correctness bug:_ B3, "verified `node_modules` symlinks enter the carry patch". **Addressed** in both the open carry and the merged comparison.
- _risk:_ R4. **Addressed for the differing case.** The identification by content match is an accepted, recorded Blocker.
- R5, N9–N12 and the round-1 optional items remain deferred, as round 2 allowed.

### New findings

#### Correctness Bugs

- **C1 (`code-bug`, flagged by 3 lenses: cold-Codex reproduced it, the anchored lens reproduced it on HEAD, cold-Claude flagged it): a carried deletion of a task file flagged in the main checkout leaves the old tracked path in the archive commit.**
  - **Where:** `src/orchestrator/main.ts:3620-3623` adds flagged entries to `flaggedArchiveSources` only when `shipPathStat(REPO_ROOT, rel)` finds the file.
  - **Why:** `git apply` has already deleted the file, and `git add -A` (`stageArchiveChanges`) never stages the removal of an `assume-unchanged` or `skip-worktree` entry.
  - **Reproduced:** with an open PR, mark an unchanged `tasks/<id>/extra.md` `assume-unchanged` (or, separately, `skip-worktree`) in the main checkout, and delete it in the worktree. `--ship` exits 0 and pushes a base whose tree still contains `tasks/<id>/extra.md` beside `tasks/_archive/<id>/`. `git status` stays clean, because the flag hides the stale entry.
  - **Other cases:** the merged retry after a post-apply stop takes the same listing. A flagged telemetry fragment that the fold just deleted is another case (cold-Claude).
  - **Pattern:** this is the third consecutive round in which the class "tracked path not carried correctly across the archive move" has come back at a new site.
  - **Fix:** remove every old-name index entry of each shipped folder after the move, regardless of flags and of whether the file is on disk. For example, run `git rm -r --cached -q --ignore-unmatch -- tasks/<id>` after `renameSync`, before staging the archive. Then stage the recorded archive counterparts that exist on disk, force-adding ignored ones as now. An absent sparse `skip-worktree` source whose HEAD blob should move into the archive is a related case that predates this task. The fix may cover it by staging the HEAD entry under the archive name.
  - **Tests:** add red-first rows for a carried deletion and a rename-out of a file flagged in the main checkout, with both flags. Assert that nothing remains under `tasks/<id>/` in `git ls-tree -r main`.
- **C2 (`code-bug`, flagged by 2 lenses: cold-Claude reproduced it, the anchored lens flagged it as a risk): `checkShipAdditions` treats a tracked, clean main-checkout file as an obstruction or as a reusable ignored copy.**
  - **Where:** `src/orchestrator/main.ts:2919-2935` stats any existing path at a carried addition, with no check of the main index.
  - **What the implementer intended:** the handoff Blocker for Iteration 3 says equality applies "only to additions hidden by Git ignores". The code applies it to any file.
  - **Scenario A (cold-Claude reproduced it):** `tasks/<id>/old.md` is tracked on the base. The PR deletes it, and the worktree recreates it uncommitted.
    - With *different* bytes, ship refuses before the merge with "the main checkout has uncommitted task-folder changes", but `git status` is empty in the main checkout, so the suggested "revert it" cannot work.
    - With *equal* bytes, the path goes into `matchingAdditions` and is left out of the patch. The merge deletes the tracked file. The recheck at `src/orchestrator/main.ts:3500-3505` then stops with "The main checkout copy of … changed during the merge" after the PR has merged. Every carried edit is dropped, and the retry takes the merged path.
  - **Scenario B (anchored lens):** a base commit adds `tasks/<id>/x` at a path the worktree adds uncommitted. Ship refuses with the same unworkable "revert it" guidance.
  - **Fix:** limit the obstruction and reuse check to paths that are not tracked in the main checkout's index. A tracked path is handled by the existing folder-identity check, and by `git apply` against the post-merge tree. Add red-first rows for scenario A with both equal and different bytes.

#### Folded or non-blocking (recorded, not verdict-driving)

- **Archive staging at sibling sites (cold-Claude, not reproduced; predates this task).** Tasks without a live worktree or PR state still use plain `stageArchiveChanges`. A force-added tracked file under an ignored name is therefore still lost there, as on `main`. Routing all archive staging through the C1 helper would close it at no extra cost. Optional. The spec keeps these paths unchanged (AC-12, AC-15).
- **Codex P3, deleted `status.json` for a secondary task in a shared worktree (round 2 N9).** Ship still refuses, only with a wrong-phase message instead of D1's message. Nothing is lost. Deferred as a diagnostic improvement.
- Dropped as optional cleanup or wording under round-3 discipline:
  - an empty main-checkout directory falsely refused as an obstruction (fails safe before the merge; anchored lens);
  - contradictory double warnings for a differing ignored copy on merged cleanup (anchored lens);
  - the "left in place" fragment warning (round 1 N1, cold-Claude);
  - the `docs/pipeline-orchestrator.md:359` example naming phase repair (cold-Claude);
  - the anchored lens's test-gap row, now required under C1.

### Dismissed Cold Findings

- Dismissed (cold-Claude): Merged cleanup warns about, then force-removes, uncommitted worktree task edits, code and embedded repositories (`src/orchestrator/main.ts:3628`). The spec intends this, as already dismissed in rounds 1 and 2. `tasks/ship-refuses-dirty-worktree/spec.md:67` ("deleted at teardown, as today"), `tasks/ship-refuses-dirty-worktree/spec.md:264`, `tasks/ship-refuses-dirty-worktree/spec.md:305`, `tasks/ship-refuses-dirty-worktree/spec.md:549` and AC-4 define the merged state and the post-merge-stop retry. Cold-Codex did not flag it. Whether the docs should say "deleted" rather than "not archived" is wording only.
- Dismissed (cold-Claude): The check that the base changed the task folder could run before the merge (`src/orchestrator/main.ts:3493`). Decision 4 (`tasks/ship-refuses-dirty-worktree/spec.md:63`) and AC-4 define it as a check after `mergeOpenPRsAndPull`. Moving it would be a spec change, not a defect.
- Dismissed (cold-Claude): The post-merge non-fast-forward `git pull` can leave a conflicted merge, with guidance that omits `git merge --abort` (`src/orchestrator/main.ts:2363`). The base also ran a plain `git pull` here and left the same state on conflict. It is reachable only with `--allow-divergent-base` (round 1 R1). The change moves the refusal from `die` to `stopShip`, and the remaining gap is wording.
- Dismissed (cold-Claude): The main-checkout pre-checks run before the main checkout is switched to the base branch (`src/orchestrator/main.ts:3267-3285`). This is low confidence and was not reproduced. A divergence would surface as the defined post-merge carry stop, which is recoverable.
- Dismissed (cold-Claude): A non-conventional live worktree path survives teardown (`src/orchestrator/main.ts:3628`). Low confidence and not reproduced. Teardown by `worktreePath(taskId)` predates this task.
- Dismissed (cold-Claude): The main-checkout `status.json` edit is overwritten when a live worktree has no carry (`src/orchestrator/main.ts:3617`). This predates the task: on `main`, `readShipStatus` also preferred the worktree copy and wrote it to the main checkout.
- Dismissed (cold-Codex): The README flag row is stale (`README.md:361`). It is valid, but it is the spec's declared out-of-scope follow-up S1 (`tasks/ship-refuses-dirty-worktree/spec.md:627`), already assigned to QA in rounds 1 and 2. QA must list it, and the `docs/codebase-map.md` row, in the `done.md` follow-ups.
- Dismissed (cold-Codex): The telemetry fold raises `EISDIR` when a worktree-only ignored `metrics.md` is a directory (`src/orchestrator/telemetry-fold.ts:98-104`). It needs a directory named after a telemetry fragment inside a task folder, which is implausible. The resulting stop is recoverable through the merged retry, which passes no carried directories.
- Cold-Claude's flagged-entries-present-only finding is not dismissed; it is folded into C1. Its tracked-path obstruction finding is C2. Cold-Codex's P2 on flagged deletions is C1.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

Required for the next iteration: C1 and C2, each with red-first rows. Implement C1 as the single archive-staging rule described above (remove every old-name entry after the move, then stage the recorded archive counterparts), rather than adding another per-site condition. This is the third consecutive round in this bug class.
