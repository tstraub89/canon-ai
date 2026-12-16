# Code Review: ship-pull-ignore-user-config

> Reviewer: Claude (foreman synthesis) | Spec: `tasks/ship-pull-ignore-user-config/spec.md`

Synthesized from three lenses: anchored Claude, cold-Claude, and the pre-obtained cold-Codex findings. Test results below are carried from `tasks/ship-pull-ignore-user-config/handoff.md`; the lenses and foreman did not re-run the suite.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

## Stage 1 — Spec Compliance (gate)

### Validation Gate

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (AC-2 to AC-5, A-1, A-2 rows against pre-fix commits)
- [x] Self-Check evidence in the effective record is not contradicted by the diff

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1 | Pass | All three pull argvs (`src/orchestrator/main.ts:1937`, `src/orchestrator/main.ts:2368`, `src/task/index.ts:1359`) are `pull --no-rebase --ff-only --no-autostash origin <base>` (the amended form). The old-argv greps return no hits. |
| AC-2 | Pass | Red-first rows for both `pull.rebase true` and `branch.main.rebase true`. |
| AC-3 | Pass | Stop message names the new command; local base tip unchanged. |
| AC-4 | Pass | Merged-path fast-forward under rebase config completes. |
| AC-5 | Pass | post-merge-sync fast-forwards and keeps unrelated dirt. |
| AC-6 | Pass | R2 and AC-21 shims updated and write firing markers the tests assert. |
| AC-7 | Pass | Only the argvs, messages, and the amendment-sanctioned A-2 guard changed under `src/`. |
| AC-8 | Pass | Docs, recovery skill, and both mirrors updated. Remaining `pull --ff-only origin` hits are the exempt task-branch hint and `docs/release-process.md`. |
| AC-9 | Pass | Both bundles rebuilt. |
| A-1 | Pass | `--no-autostash` on all three; red-first test asserts the pull-failure path, no autostash entry, no `UU`. |
| A-2 | Pass | Plan chose mechanism (b). `src/orchestrator/main.ts:3384-3399` refuses before archive, hook and teardown, names each file, and gives keep and discard guidance. |
| A-3 | Pass | `dist/` rebuilt and mirrors in sync. |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail** — skip Stage 2, final verdict below is `Changes requested`

## Stage 2 — Code Quality

### Summary

The core change is small and consistent: one argv and message form at every pull site, with regression tests that were run red-first. The A-2 merged-live guard is the only control-flow addition and matches the amendment's mechanism (b). One robustness gap survives (the guard fails open when the worktree can't be inspected), but it is existing, tested warn-and-proceed behavior, not something this diff introduced. It is recorded as a nit with a follow-up.

### Findings

#### Correctness Bugs

(none)

#### Risk / Guardrails

(none blocking)

#### Optional Cleanup / Nit

- **Guard fails open when the worktree can't be inspected** (`src/orchestrator/main.ts:2892`, caller at `src/orchestrator/main.ts:3382-3384`). Flagged by 2 lenses (cold-Codex, anchored Claude). If `checkUnarchivedShipEdits` hits a git or filesystem error, it warns and returns empty arrays. The caller then sees no unsafe edits and goes on to archive and teardown, so uncommitted worktree task edits could be lost. Verified against the code: this is true. It is not new. The same `catch` and warning exist on `main`, and `tests/run-task-ship-worktree-state-2.test.ts:595` (AC-18) pins warn-and-proceed on a `write-tree` failure. The warning also states the edits are not archived. A-2 and the plan scope the guard to the diffing case and say unreadable state keeps the existing path. Not blocking, but a data-loss guard that fails open is worth closing: make an unreadable worktree stop before teardown and update AC-18 to match.
- **`rm -f --` discard hint for untracked additions** (`src/orchestrator/main.ts:3390-3392`). Flagged by 2 lenses (anchored Claude, cold-Claude), both low confidence. If an addition is also staged in the worktree index, `rm` leaves a staged entry that may still differ, so a retry might refuse again. The ignored-addition exemption covers the force-added fixture, and the loop is recoverable. Consider `git rm -f` or a note.
- `!ignoredAdditions.includes(rel)` at `src/orchestrator/main.ts:3384` is an array scan; a `Set` is cleaner (anchored lens).
- The `M` case (an ignored but force-tracked modified file) is not tested (anchored lens, low confidence).
- Handoff Changes table row for `tests/task-cli.test.ts` is described as carried forward (anchored lens). Accurate, so no action.

#### Spec Gaps

(none)

### Dismissed Cold Findings

- Dismissed (cold-Claude): the old warning became a hard `restoreThenDie` stop, so this is scope creep. Spec Amendment A-2(b) explicitly sanctions this ("the retry stops before archive and teardown, names each differing worktree file…"). The plan records mechanism (b), the docs describe it, and a red-first test covers it. The user-visible behavior change is in the spec's Known Risks ("A-2 mechanism choice").
- Dismissed (cold-Claude): ignored additions are silently dropped with no warning. Not borne out. Ignored differing additions still reach the existing `stageShipArchives` warning (`src/orchestrator/main.ts:2977`, "These differing ignored main-checkout copies are excluded from the archive commit"), and the R4 test pins that path.
- Dismissed (cold-Claude): ignored additions not in the worktree index would trigger the hard stop (low confidence). The guard's `A` entries come from `buildShipPatch` over `shipIndexEntries`, so they are index entries. The unverifiable branch is the conservative one (stop), so no data is lost.
- Dismissed (cold-Claude): `--ff-only` at the post-merge pull now fails where a plain pull merged. This is the spec Decision (Judgment Call 1, decided by the human) and a named Known Risk. The stop path and resume guidance already exist.
- Dismissed (cold-Claude): nearby hints at `src/orchestrator/main.ts:1461` and `src/orchestrator/main.ts:1870` still say `git pull --rebase origin <base>`. They are operator advice for other situations (a diverged base needing a rebase, and a skipped safety check), not a pull canon runs on a base. The spec exempts only the task-branch hint explicitly, but the first is the intended rebase guidance and the second is a verify-locally hint. Neither contradicts the contract.
- Dismissed (cold-Claude): the default-config AC-8 test was replaced, so coverage may be thin. Unverified test-integrity speculation. The plain-config case is covered by the other ship tests per the handoff, and the new tests pin the stop, the retained worktree, and the recovery text. The handoff already records the nit.
- Cold-Codex's single finding is not dismissed; it is recorded above as a nit, because it is existing, tested behavior outside the new guard's spec scope.

## Final Verdict

- [ ] **Approved** — ship as-is
- [x] **Approved with nits** — ship after addressing optional items (or not)
- [ ] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
- [ ] **Spec gap** - root cause is the spec, not the code; halt for human instead of routing to implement

---

<!--
On re-review, append below this line:

Heading rule for ANY append to this file: only real review rounds may use a
`## Round N` heading. The verdict parser scopes to the latest `## Round` body —
an administrative block (pre-flight rejection, halt note, audit stamp) headed
`## Round …` with no verdict checkbox makes the parser return no verdict and
breaks routing. Administrative appends use a non-Round heading (e.g.
`## Pre-Flight Rejection (round N)`) and omit the verdict checkbox entirely.
-->
