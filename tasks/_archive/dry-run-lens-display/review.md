# Code Review: dry-run-lens-display

> Reviewer: code reviewer (Gemini synthesis foreman) | Spec: `tasks/dry-run-lens-display/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

The orchestrator ran the anchored lens and cold-Claude lens before this session. This review adjudicates those supplied findings against `tasks/dry-run-lens-display/spec.md` and the current code.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

## Stage 1 — Spec Compliance (gate)

### Validation Gate

Did the implementer's `handoff.md` pass all applicable checks?

- [x] Validation Outcomes table has no `Fail` results (caveat: `npm test` is logged as `Fail – unrelated` with 5 failures caused by an uncommitted `roles` override in the main checkout's config file; the anchored lens reproduced those 5 failures against the worktree, and did not re-run the standalone-copy 2868/0/1 run or `npm run build` cited in `tasks/dry-run-lens-display/handoff.md`)
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (N/A — no red-first ACs in `tasks/dry-run-lens-display/spec.md`)
- [ ] Self-Check evidence in the effective record is not contradicted by the diff. **FAILED** — see Stage 1 Gap below: the `Sibling parity` row in `tasks/dry-run-lens-display/handoff.md:73` contradicts `src/orchestrator/main.ts:5078,5172-5176,5182` and `src/orchestrator/cli.ts:242-255`.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1: Primary `- <phase>: <displayName> / <model> / <effort>` lines unchanged; no agent CLI spawned | Met | `src/orchestrator/main.ts:1794` keeps the primary line format and loop order unchanged; `printLens` only calls `backend.resolveConfig(phase, tasks)`; tests assert `agent-invocations.log` does not exist. |
| AC-2: `roles.spec_reviewers` prints `    • spec lens: <displayName> / <model> / <effort>` in order under `spec_review`, empty prints none | Met | `src/orchestrator/main.ts:1795-1796` prints one `spec lens` line per entry in `roles.spec_reviewers` in configured order, resolving the `spec_review` cell; empty prints no extra lines. |
| AC-3: Under `code_review`, prints `anchored lens` then `cold lens` lines in order; empty `cold_reviewers` prints only `anchored lens` | Met | `src/orchestrator/main.ts:1797-1799` always prints `anchored lens` for the `reviewer` backend's `code_review` cell, then one `cold lens` line per entry in `roles.cold_reviewers` in order. |
| AC-4: Unit tests in `tests/run-task-safety-providers.test.ts` cover populated, empty `spec_reviewers`, and empty `cold_reviewers` without spawning any agent CLI | Met | `tests/run-task-safety-providers.test.ts:328-387` covers all three cases with exact phase-specific literals at size L non-delicate and no agent invocation; anchored lens verified all 56 tests in that file pass. |
| AC-5: `npm run build`, `npm run lint`, `npm run type-check`, `npm test`, and `npm run docs-refs-check` pass; `dist/orchestrator/run-task.js` matches HEAD | Met | Anchored lens verified `npm run lint`, `npm run type-check`, and `npm run docs-refs-check` exited 0; `git diff --exit-code -- dist/` is clean against `HEAD` (`5ad71c04d250f86f72cca0406fca1937e515d59c`, also re-verified in foreman session). The 5 `Fail – unrelated` worktree failures reproduced directly and trace to the uncommitted `roles` override in the main checkout's `.canon/config.json`. Neither `npm run build` nor the standalone-copy full suite (2868/0/1 in `tasks/dry-run-lens-display/handoff.md`) was re-run in review. |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work; docs deferred to QA per `tasks/dry-run-lens-display/spec.md` §"Non-Goals" and §"Docs Impact")
- [x] Known Risks addressed or documented as accepted (`resolveConfig` spawns no CLI; fast-tier skips `spec_review` and therefore `spec lens` lines)
- [x] Human Test Plan is satisfiable by the implementation

### Stage 1 Gaps

1. **Contradicted Self-Check `Sibling parity` row** — altitude: `code-bug` (Stage 1 validation-gate failure; handoff accuracy, no source-code defect) | source: anchored lens (verified by foreman) | `tasks/dry-run-lens-display/handoff.md:73` (anchored lens cited `:72`; `nl -ba` confirms `Sibling parity` is line `73`), vs `src/orchestrator/main.ts:5078,5172-5176,5182` and `src/orchestrator/cli.ts:242-255`.
   - The `Sibling parity` row claims: "`--ship --dry-run` is a separate path that runs no agent, so it gets no lens lines."
   - Actual behavior verified in code: `parseArgs` in `src/orchestrator/cli.ts:250-255` permits `--ship` and `--dry-run` together; `src/orchestrator/main.ts:5078` sets `const shipping = cliArgs.ship && !cliArgs.dryRun;`; and `src/orchestrator/main.ts:5172-5176` executes `printDryRunPlan(state)` and calls `process.exit(0)` before `if (cliArgs.ship)` at `src/orchestrator/main.ts:5182`. Existing repo docs and tests agree (`docs/architecture.md:99`, `tests/run-task-safety-providers.test.ts:164`, `tests/run-task-codex-config.test.ts:85,97,121,255`).
   - Required fix: append an Iteration 2 update to `tasks/dry-run-lens-display/handoff.md` correcting the `Sibling parity` claim to state accurately that `--ship --dry-run` routes through `printDryRunPlan` and **does** print lens lines (only `--ship` without `--dry-run` is a separate path that prints none). No source change in `src/orchestrator/main.ts` is required; `src/orchestrator/main.ts`, `tests/run-task-safety-providers.test.ts`, and `dist/orchestrator/run-task.js` already meet AC-1 through AC-5.

### Stage 1 Verdict

- [ ] **Pass** — proceed to Stage 2
- [x] **Fail** — skip Stage 2 (unless the reviewer's instructions allow carrying test gaps), final verdict below is `Changes requested`

## Stage 2 — Code Quality (only if Stage 1 passed, unless the reviewer's instructions allow carrying test gaps)

Not run — Stage 1 failed.

### Summary

All five ACs are met in the code and cold-Claude returned no findings (`COLD_OVERALL_SIGNAL: approve`). Stage 1 failed solely on a contradicted `Sibling parity` statement in `tasks/dry-run-lens-display/handoff.md:73`, which per the Validation Gate rule requires `changes_requested`.

### Findings

#### Correctness Bugs

- **Stage 1 Validation Gate — contradicted `Sibling parity` row** (`code-bug` — handoff record inaccuracy, no source bug) | source: anchored lens | `tasks/dry-run-lens-display/handoff.md:73` vs `src/orchestrator/main.ts:5078,5172-5176,5182`: see Stage 1 Gaps item 1 above.

#### Risk / Guardrails

(none — Stage 2 not run)

#### Optional Cleanup / Nit

(none — Stage 2 not run)

#### Spec Gaps

(none)

### Dismissed Cold Findings

(none — cold-Claude returned `COLD_FINDINGS: (none)` and `COLD_OVERALL_SIGNAL: approve`.)

## Final Verdict

- [ ] **Approved** — ship as-is
- [ ] **Approved with nits** — ship after addressing optional items (or not)
- [x] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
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

## Round N — verifying iteration N's response to round N-1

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

> Round 3+: findings must be `correctness bug` or `spec gap` only — no `optional cleanup/nit` and no wording-only changes. We are tightening, not exploring. Only when the reviewer's instructions allow carrying test gaps, carried test gaps stay listed, and other test problems still count as correctness bugs.
-->


## Round 2 — verifying iteration 2's response to round 1

**Scope:** Delta — base `5ad71c04d250f86f72cca0406fca1937e515d59c` — reason: small fix within the files already under review

### Stage 1 — Validation Gate & Acceptance Criteria Re-Check

**Validation Gate:** **Pass** — Iteration 2 corrected the contradicted `Sibling parity` row in `tasks/dry-run-lens-display/handoff.md:107`. Anchored lens reported `STAGE_1: pass` and `STAGE_1_GAPS: (none)`. `npm run docs-refs-check` exited 0 (`All refs OK`) and `git diff --exit-code -- dist/` is clean against `da57b9bdfb17257e4b9641885b3a6d74e5064fda` (`lint`, `type-check`, `build`, and the standalone full suite were not re-run in this delta review; `npm test` remains `Fail – unrelated` in this worktree due to the main checkout's uncommitted `.canon/config.json` `roles` override).

| AC | Status | Notes |
|---|---|---|
| AC-1: Primary `- <phase>: <displayName> / <model> / <effort>` lines unchanged; no agent CLI spawned | Met (unchanged from round 1) | `src/orchestrator/main.ts:1794` keeps primary line format and order unchanged; `printLens` only calls `backend.resolveConfig(phase, tasks)`; anchored lens verified all 56 tests in `tests/run-task-safety-providers.test.ts` pass including no `agent-invocations.log` assertions. |
| AC-2: `roles.spec_reviewers` prints `    • spec lens: <displayName> / <model> / <effort>` in order under `spec_review`, empty prints none | Met (unchanged from round 1) | `src/orchestrator/main.ts:1795-1796` prints one `spec lens` line per configured backend resolving `'spec_review'`; empty prints none. |
| AC-3: Under `code_review`, prints `anchored lens` then `cold lens` lines in order; empty `cold_reviewers` prints only `anchored lens` | Met (unchanged from round 1) | `src/orchestrator/main.ts:1797-1799` prints `anchored lens` then `cold lens` lines in configured order resolving `'code_review'`; empty `cold_reviewers` prints only `anchored lens`. |
| AC-4: Unit tests in `tests/run-task-safety-providers.test.ts` cover populated, empty `spec_reviewers`, and empty `cold_reviewers` without spawning any agent CLI | Met (unchanged from round 1) | `tests/run-task-safety-providers.test.ts:328-387` covers all three cases with exact size-L non-delicate literals, order, total lens-line count, and no agent CLI invocation; anchored lens verified all 56 tests in that file pass. |
| AC-5: `npm run build`, `npm run lint`, `npm run type-check`, `npm test`, and `npm run docs-refs-check` pass; `dist/orchestrator/run-task.js` matches HEAD | Met | `tasks/dry-run-lens-display/handoff.md` records `lint`, `type-check`, `build`, and `docs-refs-check` as `Pass` and `npm test` as `Fail – unrelated` citing `tests/agent-backend.test.ts`, `tests/run-task-safety-worktrees-pr.test.ts`, and main-checkout `.canon/config.json`. Anchored lens re-verified `npm run docs-refs-check` exits 0 and `git diff --exit-code -- dist/` is clean against `da57b9bdfb17257e4b9641885b3a6d74e5064fda` (re-confirmed in foreman session). `lint`, `type-check`, `build`, and the standalone full suite were not re-run in this delta review. |

### Verifying Round 1 findings

- _correctness bug (Stage 1 Validation Gate):_ "Contradicted Self-Check `Sibling parity` row (`tasks/dry-run-lens-display/handoff.md:73`)" → **addressed** (`tasks/dry-run-lens-display/handoff.md:103-107` accurately states that `--ship --dry-run` routes through `printDryRunPlan` and prints lens lines, and only `--ship` without `--dry-run` takes the separate ship path; consistent with `src/orchestrator/cli.ts:250-255` and `src/orchestrator/main.ts:5078,5172-5176,5182`) ✓

### Stage 2 — Code Quality & Findings

No `code-bug` or `spec-gap` findings. Cold-Claude returned `COLD_FINDINGS: (none)` and `COLD_OVERALL_SIGNAL: approve` (note: delta `5ad71c04..da57b9bd` touched only `tasks/`, so Cold-Claude had no non-task diff to re-review; Round 1 Cold-Claude on the full diff also returned `approve` with no findings). Three low-severity optional nits from the anchored lens survive as non-blocking cleanup items.

#### Correctness Bugs

(none)

#### Risk / Guardrails

(none)

#### Optional Cleanup / Nit

- **Redundant `resolveConfig` call and wide `kind` type** (`optional cleanup/nit`, non-blocking) | source: anchored lens | `src/orchestrator/main.ts:1783-1799`: `printLens` calls `backend.resolveConfig(phase, tasks)` a second time for the `anchored` lens instead of reusing `cfg` resolved on line `1793`, and types `kind` as `string` instead of `'spec' | 'anchored' | 'cold'`. Pure/cheap lookup with no behavioral impact.
- **Historical Iteration 1 AC-5 bundle note** (`optional cleanup/nit`, non-blocking) | source: anchored lens | `tasks/dry-run-lens-display/handoff.md:49` (anchored lens cited `:53`; `nl -ba` confirms line `49`): baseline AC-5 note still reads "The rebuilt bundle is uncommitted until the orchestrator commits it, so the diff against `HEAD` cannot be clean yet", though `dist/orchestrator/run-task.js` is committed and clean against `da57b9bdfb17257e4b9641885b3a6d74e5064fda`. Harmless historical baseline text.
- **Unexercised optional edge-case tests** (`optional cleanup/nit`, non-blocking) | source: anchored lens | `tests/run-task-safety-providers.test.ts:355-386`: no dedicated `--dry-run` test asserts fast-tier skips `spec lens` lines (structurally covered by `if (phase === 'spec_review' && state.tier === 'fast') continue;` at `src/orchestrator/main.ts:1789`) or `agy` lens formatting (neither required by AC-4). Anchored lens verified the `--ship --dry-run` probe claim in `tasks/dry-run-lens-display/handoff.md:107` by code inspection rather than re-running the fixture probe.

#### Spec Gaps

(none)

### Dismissed Cold Findings

(none — cold-Claude returned `COLD_FINDINGS: (none)` and `COLD_OVERALL_SIGNAL: approve`.)

### Verdict for this round

- [ ] Approved
- [x] Approved with nits
- [ ] Changes requested
- [ ] Spec gap
