# Code Review: ship-refuses-dirty-worktree

> Reviewer: Claude | Spec: `tasks/ship-refuses-dirty-worktree/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

Code review is synthesized by a foreman from its lenses: an anchored Claude lens that applies the Stage 1 / Stage 2 charter below and a cold-Claude lens that reads only the diff. In mixed mode a third, cold-Codex lens, pre-obtained by the orchestrator as an unanchored diff review from a different model family, joins them; Claude mode has the anchored and cold-Claude lenses only. The foreman writes this single consolidated artifact and verdict.

The anchored review runs in two stages on the first round. **Stage 1 is a gate.** If it fails, skip Stage 2 entirely and send back — do not write code-quality findings against code that's about to change.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

Reviewed head: `62f9b51`. This is the first review after the implement reroute that adopted the spec's `## Amendment`. The pre-reroute review history is in `tasks/ship-refuses-dirty-worktree/review-prior-1.md`. Inputs: the anchored Claude lens, the cold-Claude lens, and the injected cold-Codex findings. All three returned in charter format. ACs below are the Amendment's ACs, which supersede the base spec's.

## Stage 1 — Spec Compliance (gate)

### Validation Gate

Did the implementer's `handoff.md` pass all applicable checks?

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (Red-First Evidence row against pre-fix code, a [wrong-premise] Blocker, or the environment-bound escape's outcome)
- [x] Self-Check evidence in the effective record is not contradicted by the diff

Re-run evidence in this round:
- **Anchored lens:**
  - the four targeted suites (`tests/run-task-ship-worktree-state.test.ts`, `tests/run-task-ship-worktree-state-2.test.ts`, `tests/run-task-ship-docs-fold.test.ts`, `tests/run-task-safety-worktrees-pr.test.ts`): 265/265 pass;
  - `npm run lint`, `type-check`, `sync-templates:check` and `docs-refs-check`: pass;
  - a scratch tsup build matches the committed `dist/`;
  - AC-1 and AC-5 re-run against the pre-fix `a66e74e` source: both fail as the spec says;
  - the AC-12 baseline tests against `a66e74e`: pass, so output is unchanged.
- **Cold-Claude lens:** the two worktree-state files pass 108/108.
- **Foreman:** `sync-templates:check` and `docs-refs-check` pass.
- **Not re-run this round:** full `npm test`. The handoff records 2,439 passing.

One Self-Check caveat: the handoff's restatement sweep says it searched `--allow-divergent-base`, yet several flag references still contradict the new behavior. This is recorded as Stage 2 finding C1, not as a Stage 1 failure, because AC-20's named surfaces are all updated.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1: open-PR carry of a `Pass` edit (red-first) | Pass | Pins the exact REST merge line and no task-branch push. Fails on `a66e74e` (re-run by the anchored lens). |
| AC-2: carry details table | Pass | Every listed row, plus the gitignored sidecar and the absent `skip-worktree` sparse path. |
| AC-3: post-merge readers see the carry | Pass | Hook, follow-ups and quality-log fold, in `tests/run-task-ship-worktree-state.test.ts`. |
| AC-4: base changed the task folder during the merge (D6 stop) | Pass | Main clean at the merged state, worktree unchanged, no hook or fold, dirt restored, retry takes D4. |
| AC-5: merged state with a behind base (red-first) | Pass | Fast-forward before the gate, D4 warning, main-checkout hint, retry archives the merged copy. Fails on `a66e74e`. |
| AC-6: code paths, open PR (red-first) | Pass | All eight variants refuse; `node_modules`/`.env` links and absent `skip-worktree` ship. |
| AC-7: worktree off the tip (red-first) | Pass | Behind, detached, other branch and the combined case refuse; the at-tip fixture ships. |
| AC-8: main-checkout task-folder changes | Pass | Unstaged, staged-only, ignored sidecar, non-candidate dirt archived, two candidates in one refusal. |
| AC-9: re-run after an interrupted carry | Pass | Merge-proof failure and partial `git apply` restore; merged-state retry lists nothing. |
| AC-10: D1 unusable `status.json` (red-first) | Pass | Every damage kind, in the open and merged states, with no stack trace. |
| AC-11: gate hint | Pass | Open names the worktree folder (no `--push`); merged names the main checkout; no line for `worktree: false` or `canon task phase`. |
| AC-12: *other* state unchanged | Pass | Baseline tests pass against `a66e74e`. |
| AC-13: D7 at the fold boundary | Pass | Retained fragments by content and mode; rollback restores bytes, mode and symlinks. Red-first against `c05d6a6`, as the AC allows. |
| AC-14: canon's own writes don't block `--ship` | Pass | Full-send then `--ship`, and stamp refresh then `--ship`; pinned files unchanged. |
| AC-15: `worktree: false`, orphaned and override tests unchanged | Pass | Unchanged and passing in the handoff's full `npm test`. |
| AC-16: bundles | Pass | Shared worktree archives both edits; one code path gives one refusal. |
| AC-17: failures | Pass | Merge reject, merge-proof restore with and without a carry, forced-rename regression unchanged. |
| AC-18: probe failures | Pass | 19 pre-merge rows, 4 post-merge rows, merged patch-build warning, embedded repo refusal. |
| AC-19: `assertNoPrMergeInvoked` | Pass | Direct helper test; AC-1 pins the request line. |
| AC-20: docs and help | Pass | The named surfaces are updated and the mirrors are in sync. Contradicting flag references outside those surfaces are C1. |
| AC-21: strict sync, mixed bundle, D12 recovery | Pass | Fetch, rev-list and pull failures refuse before the gate; the mixed bundle refuses; the override phase repair archives the repaired phases. |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation

There are small out-of-spec entry-point changes in `src/orchestrator/main.ts`, around the `checkDeps(shipping ? [] : …)` call and the `CANON_DETACHED` heartbeat guard. They support D1's "before anything else reads it" ordering and are not listed in the handoff. See nit N7.

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail** — skip Stage 2, final verdict below is `Changes requested`

## Stage 2 — Code Quality (only if Stage 1 passed)

### Summary

The git-native carry is a large improvement over the pre-reroute hand-written mirror. The open-PR refusals, the D6 stop and restore, and the merged-state rule that the gate and archive read one copy are all implemented and well tested. The lenses found no correctness bug in the carry itself. The blocking items are in the operator contract around the new strict merged-state base sync and the merged-state phase recovery. The flag references and some runtime messages still promise escapes and retries that the new code refuses. Each item is a small text or message fix inside the existing helpers.

### Findings

#### Correctness Bugs

- **C1 — `--allow-divergent-base` is still documented as bypassing the ahead-of-origin block at `--ship`, but the strict merged-state sync ignores it (`code-bug`; flagged by 3 lenses: anchored, cold-Claude, cold-Codex).**
  - **Code:** for a task merged outside `--ship` with a live worktree, `src/orchestrator/main.ts:3163` skips `verifyBaseDivergence` and runs `assertLocalBaseInSyncWithOrigin(…, true)`. At `src/orchestrator/main.ts:1880` that refuses any ahead-only base, whatever the flag. The anchored lens reproduced it: merged fixture, one local-only commit on `main`, `--ship --allow-divergent-base` → exit 1, `base equality check failed: local main is 1 commit(s) ahead of origin/main. Reconcile the base and re-run --ship`. The refusal doesn't say the flag was ignored.
  - **Stale restatements (AGENTS.md §"Code Review Rules": P2):**
    - `src/orchestrator/cli.ts:41-47` help;
    - the `docs/pipeline-orchestrator.md:108` flag row;
    - the `docs/pipeline-orchestrator.md:642` "Guardrail in code" paragraph;
    - `README.md:361`;
    - the `templates/docs/pipeline-orchestrator.md` mirror.

    Only `docs/pipeline-orchestrator.md:614` states the exception.
  - **Retry advice the new path rejects:**
    - The diverged message at `src/orchestrator/main.ts:1874-1877` says "`git rebase origin/<base>` and re-run". When a local-only commit survives the rebase, the strict re-run refuses as ahead (cold-Codex reproduced both refusals).
    - The D6 `stopCarry` text at `src/orchestrator/main.ts:3232` promises "Re-running --ship takes the merged path", which requires local base == `origin/<base>`. An unpushed `canon task new` scaffold commit for another task is a normal way to fail that.
  - **Fix:**
    - State the merged-with-live-worktree exception in each flag reference (and its mirror).
    - In strict mode, make the ahead and diverged refusals say that the base must equal `origin/<base>` exactly, that `--allow-divergent-base` does not apply here, and to push or otherwise reconcile the local-only commits before re-running.
    - Have the `stopCarry` text mention that requirement.

    D4's equality requirement itself is the spec's `Author` call and is not in question.

- **C2 — On the merged path, the phase refusal gives no pointer to the copy it read, so the natural fix dead-ends (`code-bug`; flagged by 2 lenses: anchored, cold-Claude).**
  - **Code:** at `src/orchestrator/main.ts:3175`, `requireShipPhase` for a merged live-worktree task reads the main checkout's `status.json` (D4.2). The refusal is still the generic "requires tasks at human_review or complete. '<id>' is at: code_review".
  - **Failure:** an operator who runs `canon task phase <id> code_review done <verdict>` without the override writes the live worktree's copy, because `resolveTaskCwd` returns the worktree. The re-run refuses identically. D12's override recipe exists only in `.claude/skills/canon-pipeline/SKILL.md` and `.claude/skills/canon-pipeline/recovery.md`, and the first SKILL.md code block for this symptom is the plain, non-override form.
  - **Fix:** for `mergedLive` tasks, add a line to this refusal that names the main checkout's `tasks/<id>/status.json` and gives the `CANON_TASKS_DIR_OVERRIDE=<main>/tasks canon task phase …` form. This mirrors what D10 does for the gate refusal.

#### Risk / Guardrails

- **R1 — The `readLiveShipStatus` advice "Fix the file and commit it" dead-ends in the merged state (flagged by 2 lenses: anchored, cold-Claude). Low severity; recommended, not blocking.**
  - **Location:** `src/orchestrator/main.ts:2537`.
  - **Repro (anchored lens):** after the fix is committed in the worktree, `assertTaskBranchPushed` refuses on the stale tracking ref. Pushing then trips `assertOriginTaskBranchAbsent`.
  - **Why not blocking:** D1 prescribes this exact wording, and D1 runs before the PR state is known, so the advice cannot branch on state without reordering. The state is rare: a committed invalid `status.json` plus an external merge.
  - **Suggested wording:** add "(push it if the PR is still open; if it already merged, fix it in place without committing)".
- **R2 — The pull failure after a successful merge loses context (flagged by 2 lenses: anchored, cold-Claude).**
  - **Location:** `src/orchestrator/main.ts:3211-3219`.
  - **What's missing:** "--ship could not update the base checkout: …" doesn't say the PR already merged, that a re-run resumes at cleanup through D4, or that worktree task edits will not be carried. It is better than the previous uncaught throw. The trigger needs a failing `git pull` after a merge, for example a local-ahead base with `--allow-divergent-base`.
  - **Suggested fix:** add the same context `stopCarry` gives.
- **R3 — A partially merged bundle's merge-failure advice now hits the mixed-bundle refusal (cold-Codex).**
  - **Locations:** `formatMergeFailureMessage` at `src/orchestrator/main.ts:114-132`, and the mixed-bundle refusal at `src/orchestrator/main.ts:2976`.
  - **Failure:** the merge-failure message says to re-run the whole bundle. For worktree tasks the re-run then refuses at the mixed-bundle guard, which calls the earlier `--ship` merge "merged outside --ship". The refusal still names the right next step (ship separately), so this is not a dead end. Rare.
- **R4 — The phase guard for live-worktree tasks now runs after the PR lookups, the task-branch fetch and the D2/D5 checks (anchored; cold-Claude).**
  - **Location:** `src/orchestrator/main.ts:2900-2902`.
  - **Effect:** a mistaken `--ship` on a task still at `implement` gets a code-path or behind-origin refusal instead of the phase error. This is deliberate: plan reroute call (4) needs the PR state to choose the status source. Known Risks covers the reordered lookups. Harmless (read-only plus a tracking-ref refresh).
- **R5 — A dangling canon-made `.env` link counts as a code path (anchored).**
  - **Location:** `src/orchestrator/main.ts:2769-2779`.
  - **Failure:** if the main checkout's `.env` is removed after the worktree was created, `realpathSync` throws and the link counts as a code path. The refusal then gives "commit and push … or revert" advice for a canon-created link. Rare.

#### Optional Cleanup / Nit

- **N1 — The retained-fragment warning says "left in place", then teardown deletes it (anchored; cold-Claude).** At `src/orchestrator/main.ts:3323`, the warning implies the file survives, but teardown force-removes the worktree in the same run. D7 specifies leaving and warning. Consider saying the copy will be removed at teardown, so the operator copies out any rows they want.
- **N2 — The README's `--ship` descriptions at `README.md:108` and `README.md:358` don't mention the new refusals, the carry or the strict sync (cold-Claude; anchored).** The `--ship` help in `src/orchestrator/cli.ts` dropped "Run after the PR is approved — do NOT merge the PR manually first", and `docs/pipeline-orchestrator.md` dropped "Running `--ship` with no PR open at all archives the task without the implementation landing". Restore those two warnings, or confirm they are intentionally gone.
- **N3 — Step 2 of the `docs/pipeline-orchestrator.md` ordered list, "Run the gate against the open PR's worktree", is too narrow (anchored).** The same loop also gates *other*-state and `worktree: false` tasks.
- **N4 — Index states the spec doesn't name (cold-Codex).** These fall in the Amendment's §Accepted edge cases ("index states not named in D2 or D3"):
  - a force-staged gitignored new file under `tasks/<id>/` is not carried (`src/orchestrator/main.ts:2668-2669`: the temporary index starts at `HEAD` and `git add -A` skips ignored paths);
  - a main-checkout `assume-unchanged` task file edited out of `git status`'s view escapes D5 (`src/orchestrator/main.ts:3073-3076`).

  Applying `shipFlaggedCodePaths` to the candidate's main-checkout folder would close the second cheaply.
- **N5 — `docs/decisions.md` §"Worktree-canonical task state from implement onward" now contradicts the merged-state main-checkout reads and D12's override recipe (anchored; cold-Codex).** The spec's Docs Impact assigns this to QA as a follow-up, and the handoff records it as a `[scope]` Blocker. QA must record it.
- **N6 — `tests/run-task-ship-worktree-state.test.ts` took 56.7 s under concurrent execution (anchored).** That is at the limit in `docs/patterns.md` §"Slow Test Discipline". QA may record a split follow-up.
- **N7 — Small `main.ts` entry-point changes are not in the handoff (anchored).** The ship task-id validation moved before `assertManagedInvocationRoot`, `checkDeps([])` is used for `--ship`, and the heartbeat boot is suppressed for `--ship` under `CANON_DETACHED`. They look like support for D1's ordering, but list them in the handoff Changes table.
- **N8 — The 64 MB `maxBuffer` on whole-worktree probes (cold-Claude).** A very large untracked tree would refuse every time with "Re-running --ship is safe". This is resource exhaustion under the Accepted edge cases.

#### Spec Gaps

(none)

### Dismissed Cold Findings

- Dismissed (cold-Claude): With an open PR and a clean worktree task folder, the gate reads the worktree, but the archive keeps main-checkout task-folder dirt, including a `human_pending` row or a deleted `handoff.md` - spec-intended. Amendment AC-8 (d): "A task with a clean worktree task folder (not a carry candidate) has its main-checkout dirt archived, as today". The base spec's Judgment Calls row also limits the main-checkout check to carry candidates "to leave today's behavior for tasks with nothing to carry". The gate-versus-archive split predates the task on `main`. It needs an operator to hand-edit the main checkout's task folder while the worktree is live. QA may record it as a follow-up.
- Dismissed (cold-Claude): On the external-merge path, uncommitted worktree code and omitted task edits are only warned about, then deleted at teardown - spec-intended. D4.4 says to warn and list them as not archived or not part of the merged PR. Known Risks: "After a merge outside `--ship`, worktree task edits are not archived"; the Judgment Calls row for this is `Human`.
- Dismissed (cold-Claude): An exported `CANON_TASKS_DIR_OVERRIDE` skips the registry, so every new guard is bypassed - Amendment Non-Goal: "No check or carry for … `CANON_TASKS_DIR_OVERRIDE` tasks (AC-15)". The docs show the override as a one-command prefix.
- Dismissed (cold-Claude): A non-conventional live worktree has its fragments consumed but survives teardown - low confidence, no reproduction. `teardownWorktree`'s target is a Non-Goal. It was already optional N13 in the pre-reroute review.
- Dismissed (cold-Claude): The worktree `status.json` advice lacks "push", and `checkout HEAD --` fails for an untracked file - merged into R1. D1 prescribes the wording, and the untracked-`status.json` case is not a state canon produces.
- Dismissed (cold-Codex): Verify that carried files reach the archive commit when an archive-only ignore rule matches - raised and dismissed in three earlier rounds; the reasons stand. Committing per the adopter's own ignore configuration matches how untracked main-checkout task files are staged on `main`. It falls under the Accepted edge cases ("adopter git configuration beyond the diff and whitespace settings D3 and D6 pin"), and no gate-read artifact is affected.

The two cold-Codex retry-advice findings (diverged-base retry, `--allow-divergent-base` flag tables) are kept, merged into C1. The partial-bundle finding is R3; the staged-ignored and `assume-unchanged` findings are N4; the decision-record finding is N5.

## Final Verdict

- [ ] **Approved** — ship as-is
- [ ] **Approved with nits** — ship after addressing optional items (or not)
- [x] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
- [ ] **Spec gap** - root cause is the spec, not the code; halt for human instead of routing to implement

Fix C1 and C2. Both are text and message changes in the existing helpers (`assertLocalBaseInSyncWithOrigin`'s strict branch, `stopCarry`, `requireShipPhase` for `mergedLive` tasks) and the flag references, with their `templates/` mirrors regenerated. Add a test asserting each new message. R1 and R2 are cheap, recommended companions. Everything else is non-blocking or a QA item.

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

Reviewed head: `97ec535`. Inputs: the anchored Claude lens, the cold-Claude lens, and the injected cold-Codex findings. All three returned in charter format. The handoff section answering round 1 is headed "Iteration 2 — addressing review round 1". The anchored lens read red-first and Self-Check evidence across the baseline and every Iteration subsection, and judged the latest filled row for each check.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: pass. No `Fail` rows. The Iteration 2 red-first row was run against `62f9b51`: seven assertions failed before the fix and pass after it. The Iteration Self-Check (test integrity, restatement sweep, sibling parity) is the effective record, and the diff does not contradict it, except that the sweep defers `README.md:361` as a scope blocker (S1 below).

Re-run this round:
- **Anchored lens:**
  - `tests/run-task-ship-worktree-state.test.ts`, `tests/run-task-ship-worktree-state-2.test.ts` and `tests/run-task-ship-docs-fold.test.ts`: 180/180 pass (59.4 s);
  - `sync-templates:check`, `docs-refs-check` and `tsc --noEmit`: pass;
  - a scratch tsup build matches the committed `dist/`, apart from one esbuild path comment.
- **Cold-Codex:** reports 270 focused tests, type-check, template sync and docs-refs passing.
- **Not re-run this round:** full `npm test` and lint. The handoff records 2,444 passing and lint passing.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met (unchanged from round 1) | Red-first on `a66e74e` in the baseline evidence; passes. |
| AC-2 | Met (unchanged from round 1) | Carry table passes. |
| AC-3 | Met (unchanged from round 1) | |
| AC-4 | Met | The D6 stop now names the exact-base prerequisite (`tests/run-task-ship-worktree-state-2.test.ts`). No carry, hook or fold; dirt restored; the retry takes D4. |
| AC-5 | Met | The strict ahead check now precedes the diverged message. A pure-behind base still fast-forwards. |
| AC-6 | Met (unchanged from round 1) | |
| AC-7 | Met (unchanged from round 1) | |
| AC-8 | Met (unchanged from round 1) | |
| AC-9 | Met | `stopCarry` uses `describeUnappliedShipCarry` (`src/orchestrator/main.ts:3258`). |
| AC-10 | Met | Committed-invalid advice now depends on PR state and keeps D1's "fix the file and commit it". The new fixture fixes the file in place after a merge and ships. |
| AC-11 | Met (unchanged from round 1) | |
| AC-12 | Met | The *other*-state paths, including the non-strict sync branch, are unchanged. |
| AC-13 | Met (unchanged from round 1) | Docs-fold suite passes. |
| AC-14 | Met (unchanged from round 1) | Per the handoff's full suite. |
| AC-15 | Met (unchanged from round 1) | Per the handoff's full suite. |
| AC-16 | Met (unchanged from round 1) | |
| AC-17 | Met | The new `pullFailed` branch also restores dirt, and its retry sends no second merge request. |
| AC-18 | Met | Post-merge stops carry the exact-base text. |
| AC-19 | Met (unchanged from round 1) | |
| AC-20 | Met | Help, flag table, base-divergence paragraph, the task-worktree-state paragraph, both skill recipes and the checklist line are updated; mirrors in sync. See B2 for the checklist regression. |
| AC-21 | Met | Strict-sync refusals cover ahead and ahead-and-behind with the flag exception. (c) asserts the shell-quoted override in the C2 hint, and the built-CLI recovery archives the repaired phases. |

### Verifying Round 1 findings

- _correctness bug:_ C1, the strict merged sync vs `--allow-divergent-base`. → addressed. `src/orchestrator/main.ts:1885-1889` names exact equality and the flag exception before the diverged message. `stopCarry` and the new pull-failure stop share `describeUnappliedShipCarry` and `shipMergedBaseRequirement`. CLI help (`src/orchestrator/cli.ts:44-45`), the flag row (`docs/pipeline-orchestrator.md:108`), the base-divergence paragraph (`docs/pipeline-orchestrator.md:642`) and the mirrors are updated. ✓ The remaining `README.md:361` restatement is S1 below.
- _correctness bug:_ C2, the merged-live wrong-phase refusal. → addressed. `requireShipPhase(…, true)` names the main checkout's `status.json` and prints the shell-quoted override command. A test follows it through the built CLI. Both skill recipes lead with the override form. ✓
- _risk/guardrail:_ R1, committed-invalid `status.json` advice. → addressed (`src/orchestrator/main.ts:2551-2554`). ✓
- _risk/guardrail:_ R2, pull failure after a merge. → addressed. `mergeOpenPRsAndPull` returns `{ pullFailed }`, and the caller restores dirt and states that the merge succeeded. ✓
- _risk/guardrail:_ R3, partial-bundle retry advice. → still open. Elevated to blocking as B1: two lenses from different model families flagged it this round, and the iteration added carry context to the other post-merge stops but not this one.
- _risk/guardrail:_ R4, R5. → left as is, as the round-1 verdict allowed. No change.
- _nit:_ N7. → addressed (listed in the Iteration Changes table). ✓

### New findings

#### Correctness Bugs

- **B1 — Not every exit after a successful merge says what happened or gives a retry that works (`code-bug`; flagged by 2 lenses from different model families: cold-Claude, cold-Codex; round-1 R3).**
  - **Failure:** a bundle `canon run a b --ship` where each task has its own PR, with live worktrees. PR a merges, then PR b fails (conflict or branch protection). `formatMergeFailureMessage` (`src/orchestrator/main.ts:3241`, defined at `:114-132`) says "fix the cause and re-run `canon run a b --ship`".
    - That retry always refuses at the mixed-bundle guard (`src/orchestrator/main.ts:2996`). The guard also misdescribes a's merge as "merged outside --ship".
    - a's worktree task-folder edits were never carried, and the message doesn't say so. Shipping a alone then takes the merged path, which only warns that those edits are not archived.
  - **Sibling exits:** two other stops after a merge also drop the carry without saying so:
    - `assertOriginTaskBranchAbsent` failing inside `mergeOpenPRsAndPull` (`src/orchestrator/main.ts:2315`);
    - the catch-all "could not update the base checkout" (`src/orchestrator/main.ts:3238`).

    Only the pull-failure and D6 stops append `describeUnappliedShipCarry`.
  - **Why blocking:** AGENTS.md §"Code Review Rules" flags any path that advertises a recovery that can't succeed. D4's mixed-bundle refusal is spec-intended, but the advice pointing at it is stale.
  - **Fix:** route every post-merge stop through one helper (Rules of Thumb: one shared helper, not per-site patches). When some PRs merged and others did not, the helper:
    - names the merged and still-open task groups as separate `--ship` commands;
    - says no carry ran for the merged group;
    - appends `describeUnappliedShipCarry` whenever carry candidates exist.

    Update the matching sentence at `docs/pipeline-orchestrator.md:608` ("If a later PR fails after an earlier PR merged … re-run `--ship`") and its mirror. Add a test for the partial-bundle message.

- **B2 — The pre-flight checklist no longer covers the `--pr` case (`code-bug`; flagged by 3 lenses: anchored, cold-Claude, cold-Codex).**
  - **Location:** `.claude/skills/canon-pipeline/SKILL.md:191` (and its mirror).
  - **Problem:** the checklist is headed "before `--pr` or `--ship`", but item 1 now reads "For an open PR, commit and push code edits …". Before the first `--pr` there is no PR. Uncommitted source or test edits still make `--pr` refuse at the human_review allowlist (`src/orchestrator/main.ts:1696-1709`). The old line, "Working tree clean inside the worktree", covered that case.
  - **Fix:** restore the commit-or-revert-before-`--pr` instruction and keep the open-PR push rule as its own item. The file is in Affected Files. AC-20 asked for the line to cover code outside the task folder, not to drop the `--pr` case.

#### Spec Gaps

- **S1 — `README.md:361` still says `--allow-divergent-base` bypasses the ahead-of-origin block at `--ship`, with no exception for merged cleanup with a live worktree (`spec-gap`; flagged by 3 lenses: anchored, cold-Claude, cold-Codex).** `README.md:108` and `README.md:358` likewise omit the new refusals and the carry (round-1 N2).
  - **Why a spec gap:** the handoff's `[scope]` Blocker is legitimate. The Amendment's Affected Files leaves out `README.md`, and the `code_review`-entry pre-flight blocks out-of-scope files (`docs/pipeline-orchestrator.md:424`). The implementer cannot fix it without a spec change.
  - **Routing:** this does not drive the verdict on its own (B1 and B2 do). **Implementer: do not edit `README.md` in this iteration.** QA should record the README rows as a Post-ship follow-up in `done.md`, as the Docs Impact already routes `docs/decisions.md`.
  - **Question for the human (unattended session):** should `README.md` be added to Affected Files so the row is fixed inside this task? The interpretation chosen here is the post-ship docs commit.

#### Risk / Guardrails (non-blocking; recommended alongside B1 and B2)

- **R6 — Point the strict-sync refusal at `canon task post-merge-sync` when the base is also behind (anchored; cold-Claude).** The ahead-and-behind case at `src/orchestrator/main.ts:1885-1889` usually means telemetry commits an external squash already absorbed. "Push or otherwise reconcile" is wrong there, because a push fails non-fast-forward. `.claude/skills/canon-pipeline/recovery.md` §"Local branch diverged from origin after a squash or rebase merge" is the documented route.
- **R7 — Strict equality refuses an ahead-only base that already contains the merge (cold-Claude).** D4 requires equality explicitly ("the local base must then equal `origin/<base>`"), so this is the spec's `Author` call, not a code bug. A protected base plus an unpushed local commit has no in-tool exit. QA may record it for the human as a candidate to relax to "HEAD contains `origin/<base>`".
- **R8 — Docs still call the override internal (anchored).** `docs/pipeline-orchestrator.md:359` calls `CANON_TASKS_DIR_OVERRIDE` "the internal … test seam", while the runtime phase hint and both skill recipes now tell operators to use it. The file is in scope.
- **R9 — Pre-existing: the post-merge pull fails on a divergent base (cold-Claude).** The plain `git pull origin <base>` after a merge (`src/orchestrator/main.ts:2322`) has no reconcile mode. With `--allow-divergent-base` and a divergent base, it fails under default Git config. This predates the task (it used to be an uncaught throw). The retry text now asks for exact sync, which the operator's flag was meant to avoid.

#### Optional Cleanup / Nit

- **N9 — The C2 hint prints only the current phase's command (anchored).** When both `code_review` and `qa` landed pending, the operator needs two or three round trips. Printing the full sequence would take one.
- **N10 — The skill recipes show only the override example with a literal `approved` verdict (anchored).** An agent could paste it where `review.md` says `approved_with_nits`. The phase gate rejects that, so it fails closed.
- **N11 — `docs/pipeline-orchestrator.md:642` is now too narrow and drops a guarantee (anchored).** It says the divergence check runs "before merging an open PR", but it also runs for the *other* state and for merged `worktree: false` tasks. It also dropped "a diverged base is still refused".
- **N12 — The `pullFailed` text says "the PR merge succeeded" (singular) for a multi-PR bundle (anchored).**
- **N13 — Overstated help, and an R1 fixture with a valid merged `status.json` (cold-Claude).**
  - The `--ship` help says it "refuses uncommitted code" for open PRs, but `worktree: false` tasks are not checked. That is a Non-Goal, so this is wording only.
  - The R1 fixture's merged copy has a valid `status.json`. A real squash would also land the invalid file on main, so the operator meets a second, accurate stop ("Fix the main checkout's copy"). The merged-state advice could mention both copies.
- **N14 — Two tests run the committed `dist/cli/index.js` instead of a fresh build (cold-Claude).** They are the help-text test and the wrong-phase recovery test. Validation requires `dist/` to match the build, so they still pin what ships.
- **N1 and N5 (round 1) still apply:** the "left in place" warning wording, and the QA follow-up for `docs/decisions.md`.

### Dismissed Cold Findings

- Dismissed (cold-Claude): The worktree tip check is not bound to the merge, because the REST merge has no `sha` pin - Amendment Non-Goal: "No change to the merge request (no SHA pin)".
- Dismissed (cold-Claude): An exported `CANON_TASKS_DIR_OVERRIDE` silently skips every live-worktree check - Amendment Non-Goal: "No check or carry for … `CANON_TASKS_DIR_OVERRIDE` tasks (AC-15)". Dismissed in round 1 too. The recipes and runtime hint use a one-command prefix. The doc wording that calls it internal is R8.
- Dismissed (cold-Claude): The merged-live phase guard runs after telemetry preservation, the base switch and the fast-forward - spec-intended. D4.1 runs the sync "before the gate", and the Implementation Notes say: "Resolve the PR state first, then choose the status source. The phase guard and gate-skip check then read that source."
- Dismissed (cold-Claude): The merge-proof recovery's `git branch -D` fails while a live worktree holds the branch - pre-existing text, pinned by the AC-12 baseline. The forge-proof gate is a Non-Goal; dismissed in earlier rounds.
- Dismissed (cold-Claude): The override recipe could be run before ship's strict sync and edit a stale main copy - low confidence. The refusal that leads an operator to this recipe fires only after the strict sync, so the main checkout is already current.
- Dismissed (cold-Claude): `restoreShipPatch` could follow a symlinked parent after a partial typechange apply - low confidence, no reproduction. It needs a `git apply` failure mid-typechange with a symlinked parent inside the main checkout's task folder, which is an Accepted edge case (concurrent or odd state beyond D6's restore).
- Dismissed (cold-Claude): "Re-running --ship is safe" appears for failures that will repeat - the statement is about safety (nothing mutated), which is accurate. Each message also names the failed probe.

Cold-Codex findings: all three survive. The partial-bundle retry is B1, the README row is S1 and the checklist is B2.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

Fix B1 (one shared post-merge stop helper, the partial-bundle message, `docs/pipeline-orchestrator.md:608` and its mirror, plus a test) and B2 (the checklist line and its mirror). R6 and R8 are cheap, recommended companions. Do not edit `README.md`; S1 goes to QA as a post-ship follow-up unless the human amends Affected Files.

## Round 3 — verifying iteration 3's response to round 2

**Scope:** Full — base `main` — reason: delicate

Reviewed head: `5463c21`. Inputs: the anchored Claude lens, the cold-Claude lens, and the injected cold-Codex findings. All three returned in charter format. The anchored lens read the handoff section "Iteration 3 — addressing review round 2", red-first evidence across the whole handoff, and the effective Self-Check record. Round 3 synthesis discipline applies: only correctness bugs and spec gaps drive the verdict. Nits and wording-only findings are omitted.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: pass. No `Fail` rows.
- The Iteration 3 red-first row (against `97ec535`) was re-run by the anchored lens against an extracted `97ec535`. All 5 targeted tests fail there, matching the handoff.
- The effective Self-Check rows are not contradicted. Every post-merge exit routes through `stopShip`.

Re-run this round:
- **Anchored lens:** the three ship suites (`tests/run-task-ship-worktree-state.test.ts`, `tests/run-task-ship-worktree-state-2.test.ts`, `tests/run-task-ship-docs-fold.test.ts`): 183/183 pass. `type-check`, `lint`, `sync-templates:check` and `docs-refs-check` pass. A scratch tsup build matches the committed `dist/`, apart from one esbuild path comment.
- **Cold-Claude:** the same three suites, 183/183 pass.
- **Cold-Codex:** reports 273 focused tests passing.
- **Not re-run this round:** full `npm test`. The handoff records 2,447 passing.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met (unchanged from round 2) | Red-first on `a66e74e` (baseline evidence). |
| AC-2 | Met (unchanged from round 2) | |
| AC-3 | Met (unchanged from round 2) | |
| AC-4 | Met | The D6 stop goes through `stopShip` (`src/orchestrator/main.ts:3292`) and still appends `describeUnappliedShipCarry`. |
| AC-5 | Met (unchanged from round 2) | |
| AC-6 | Met (unchanged from round 2) | |
| AC-7 | Met (unchanged from round 2) | |
| AC-8 | Met (unchanged from round 2) | |
| AC-9 | Met | Proof-failure retry, with and without a carry, passes. |
| AC-10 | Met (unchanged from round 2) | |
| AC-11 | Met (unchanged from round 2) | |
| AC-12 | Met | Before any merge, `stopShip` falls through to `restoreThenDie(message)`, so *other*-state output is unchanged. |
| AC-13 | Met (unchanged from round 2) | |
| AC-14 | Met (unchanged from round 2) | Per the handoff's full suite. |
| AC-15 | Met (unchanged from round 2) | Per the handoff's full suite. |
| AC-16 | Met (unchanged from round 2) | |
| AC-17 | Met | A first-PR merge failure keeps the "No local cleanup ran … re-run" text. Every post-merge stop restores telemetry. |
| AC-18 | Met | Post-merge probes go through `stopShip`. |
| AC-19 | Met (unchanged from round 2) | |
| AC-20 | Met | The checklist is split into first-`--pr` and open-PR `--ship` items. `docs/pipeline-orchestrator.md:608` and the mirrors are updated. |
| AC-21 | Met | Strict-sync refusals distinguish ahead-only from ahead-and-behind, and both are pinned. But see F1 for the ahead-and-behind advice. |

### Verifying Round 2 findings

- _correctness bug:_ B1, post-merge stops and partial-bundle retry. → addressed.
  - Every exit after a merge goes through one `stopShip` helper (`src/orchestrator/main.ts:3238-3266`): catch-all, failed merge, remote delete, pull, D6, proof and fold.
  - The anchored lens traced the partial-bundle case end to end. The test follows `canon run a --ship` to exit 0 with no second merge request.
  - `docs/pipeline-orchestrator.md:608` and its mirror are updated.
  - ✓ One gap remains (F3).
- _correctness bug:_ B2, the pre-flight checklist. → addressed (`.claude/skills/canon-pipeline/SKILL.md:191-192` and its mirror). ✓
- _spec gap:_ S1, `README.md:361`. → respected: `README.md` is unchanged. It remains a QA post-ship follow-up.
- _risk/guardrail:_ R6, post-merge-sync pointer. → implemented, but the advised command fails in the case it is printed for. See F1.
- _risk/guardrail:_ R8, the "internal test seam" wording. → addressed. ✓

### New findings

#### Correctness Bugs

- **F1 — The strict-sync ahead-and-behind refusal advises `canon task post-merge-sync`, which refuses in exactly that case (`code-bug`; cold-Claude, reproduced; anchored lens noted a related refusal).**
  - **Where:** `src/orchestrator/main.ts:1883`, with the same text in `docs/pipeline-orchestrator.md:642` (the base-divergence paragraph) and its mirror. Test pin: `tests/run-task-ship-worktree-state-2.test.ts:387`.
  - **Why it fails:** `post-merge-sync` decides whether it may hard-reset from `git diff --name-only origin/<base>..<base>` (`src/task/index.ts:1363`). That is a tree comparison, so it also lists the merged PR's own source files, which the local base lacks.
  - **Failure:** after an external squash merge, the local base also holds one canon telemetry or scaffold commit (behind 1, ahead 1). `--ship` refuses and prints `canon task post-merge-sync main`. That command then refuses with "non-telemetry changes", because the diff lists the PR's code. The cold lens reproduced this in a scratch repository.
  - **Second refusal (anchored lens):** `restoreThenDie` has just re-applied preserved telemetry as uncommitted dirt, and `post-merge-sync` also refuses on dirty tracked files (`src/task/index.ts:1379-1384`).
  - **Why it blocks:** AGENTS.md §"Code Review Rules" flags advertised recovery that can't succeed.
  - **History:** round 2 recommended this pointer as R6, so the defect traces to that recommendation and not to the implementer's judgment.
  - **Fix:** replace the advice with a route that works.
    - Rebase the local-only commits onto `origin/<base>` (`git rebase origin/<base>`), which leaves the base only ahead.
    - Then take the ahead-only route: push them, or otherwise reconcile.
    - Update `tests/run-task-ship-worktree-state-2.test.ts:387` and the doc paragraph to match.
    - Whether ahead-only should keep refusing at all is S2.
- **F3 — The partial-bundle stop leaves out tasks that are in neither printed group (`code-bug`; 2 lenses: anchored, cold-Claude).**
  - **Where:** `src/orchestrator/main.ts:3242-3263`. `mergedTasks` holds only tasks merged in this run, and `openTasks` only tasks with an open PR.
  - **Failure:** take a bundle `canon run a b c --ship`, where a and b have open PRs and c is a non-live task (for example `worktree: false`, already merged outside `--ship`, or in the *other* state). The mixed-bundle guard allows this bundle. PR a merges, then PR b fails. The stop prints `canon run a --ship` and `canon run b --ship`. c is not named, so following the advice never archives c.
  - **Fix:** put every task not in `openTasks` into the merged-group command (`taskIds` minus `openTasks`), and add a test row.
  - Low severity, but it is a recovery path that silently drops part of the bundle, in the helper this iteration introduced. The fix is one line.

#### Spec Gaps

- **S2 — D4's exact-equality requirement leaves no in-tool exit when the local base holds canon's own unpushed commits on a base that only accepts PRs (`spec-gap`; cold-Claude in rounds 2 and 3; round-2 R7, raised with new evidence).**
  - **Where:** `src/orchestrator/main.ts:1878-1890` enforces D4.1: "the local base must then equal `origin/<base>`".
  - **Mechanism:** `commitTaskArtifactsToBase` (`src/orchestrator/git.ts:138`) commits each new task's scaffold and pre-implement telemetry to the local base. Those commits stay local until that task's `--pr` pushes them. So whenever a second task has started, a PR merged on GitHub for a live-worktree task (Human Test Plan step 2) meets a base that is ahead of origin.
  - **Recovery today:** on a pushable base, rebase plus push works once F1's advice is fixed. On a PR-only protected base, those commits cannot be pushed, and `--allow-divergent-base` no longer applies on this path. Before this task, rebase plus `--allow-divergent-base` got through. The only exits left are discarding local commits or removing the worktree by hand.
  - **Why a spec gap:** D4 mandates equality, and its Judgment Calls row ("Merged-state base sync failure → Refuse before the gate") is an `Author` call. The implementer cannot relax it.
  - **Question for the human:** should D4 accept a base that *contains* `origin/<base>` (ahead-only) when the local-only commits don't touch the shipped task folders, or let `--allow-divergent-base` cover ahead-only on this path? Either keeps D4's purpose: the gate still reads the merged copy.
  - **Interpretation chosen for this round:** keep D4 as written. F1 must still be fixed regardless, so the verdict stays `changes_requested`. The question is also in `tasks/ship-refuses-dirty-worktree/notes.md` so the human sees it.
- **S1 (carried from round 2) — the `README.md:361`, `:108` and `:358` restatements (now flagged by all three lenses again).** Still a QA post-ship follow-up. Do not edit `README.md` in this iteration.

Non-blocking items from the lenses: a state-varying test pair for `stopShip`'s carry-applied branch (`docs/patterns.md` §"Build a state-dependent operator message from one parameterized clause builder — and pin it with a state-varying pair"), and a test asserting the new `mergedThisRun` text in `assertOriginTaskBranchAbsent` (`src/orchestrator/main.ts:2070-2075`). They are recommended alongside F1 and F3, but don't drive the verdict. Wording-only findings were omitted under the round-3 discipline:
- "Still open … Fix the reported problem" after a remote-delete stop;
- "externally merged" phrasing;
- "left in place";
- the `docs/pipeline-orchestrator.md:102` override example;
- the catch-all label.

### Dismissed Cold Findings

- Dismissed (cold-Codex): Verify carried files are staged when the base adds an ignore rule matching a carried file - raised and dismissed in four earlier rounds. It falls under §Accepted edge cases ("adopter git configuration beyond the diff and whitespace settings D3 and D6 pin"). Staging per the repository's own ignore rules matches `main`'s archive staging.
- Dismissed (cold-Codex): Check hidden (`assume-unchanged`) main-checkout task edits before carrying - §Accepted edge cases: "index states not named in D2 or D3 (for example an `assume-unchanged` entry …)". D5 is defined over porcelain status ("staged or unstaged"). It needs the operator to flag and hand-edit a main-checkout task file. It loses no edit; it archives what that file holds.
- Dismissed (cold-Codex): README flag row - not dismissed as a defect. It is carried as S1, a QA post-ship follow-up, because `README.md` is outside the Amendment's Affected Files.
- Dismissed (cold-Claude): The merged path warns, then teardown deletes worktree edits, including on retries after a skipped carry - spec-intended. D4.4 warns and lists them as not archived. D6: "a re-run of `--ship` takes the merged path (D4), where those edits are not archived". D8 covers the retry. AC-4 requires "A re-run takes D4's path". The Judgment Calls row for merged-state behavior is `Human`.
- Dismissed (cold-Claude): A failed post-merge `git pull` can leave a conflicted merge, and the retry's `pull --ff-only` fails without saying `git merge --abort` - the non-ff `git pull` predates this task (on `main` it was an uncaught throw). A conflicted pull is an odd Git state under §Accepted edge cases.
- Dismissed (cold-Claude): The committed broken `status.json` after a merge gets a second refusal for the main checkout's copy - the second refusal is accurate and actionable ("Fix the main checkout's copy"). This is wording-level; round 2 N13.
- Dismissed (cold-Claude): The proof-failure text `git branch -D` fails with a live worktree - the text predates this task and is pinned by the AC-12 baseline. The forge-proof gate is a Non-Goal; dismissed in earlier rounds.
- Dismissed (cold-Claude): The catch-all "could not update the base checkout" label also covers throws before any merge - low confidence; it is wording only, and `stopShip` falls through unchanged when nothing merged.
- Dismissed (cold-Claude): The phase guard runs after the GitHub lookups and the task-branch fetch - deliberate (plan reroute call 4; Amendment Implementation Notes: "Resolve the PR state first, then choose the status source"). Dismissed in rounds 1 and 2.
- Dismissed (cold-Claude): The 40-hex `headSha` check versus 64-hex parsers elsewhere - harmless. GitHub returns SHA-1 heads, and a mismatch fails closed.
- Dismissed (cold-Claude): The retained-fragment warning says "left in place" before teardown - wording; round 1 N1 (omitted under the round-3 discipline).
- Dismissed (cold-Claude): The `docs/pipeline-orchestrator.md:102` override example names phase repair for a `canon run`-only guard - doc wording (omitted under the round-3 discipline). Worth fixing alongside F1.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

Fix F1 (a working ahead-and-behind recovery in `src/orchestrator/main.ts:1883`, `docs/pipeline-orchestrator.md:642`, its mirror and the pinning test) and F3 (name every non-open task in the merged-group command, plus a test row). Keep both inside `assertLocalBaseInSyncWithOrigin`'s strict branch and `stopShip`. Do not edit `README.md` (S1), and do not relax D4's equality without a spec change (S2 is for the human).
