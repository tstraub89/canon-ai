# Code Review: multi-slot-spec-review

> Reviewer: code reviewer | Spec: `tasks/multi-slot-spec-review/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

The orchestrator runs one anchored lens on the code reviewer's backend and zero or more configured spec-blind cold lenses. The foreman adjudicates the supplied findings and writes the review and verdict.

The anchored review runs in two stages on the first round. **Stage 1 is a gate.** If it fails, skip Stage 2 entirely and send back — do not write code-quality findings against code that's about to change. Only when the reviewer's instructions allow carrying test gaps, Stage 2 still runs and a round with only test gaps marks Stage 1 Pass.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

**Lens inputs:** all three were valid. This session had no `code-review-anchored` or `code-review-cold` agent types (the repo removed them in #248), so both Claude lenses ran once each as general-purpose sub-agents following those charters as last committed. The cold lens got only the diff (without `tasks/` and `dist/`) and the base ref. Cold-Codex was supplied by the orchestrator.

## Stage 1 — Spec Compliance (gate)

### Validation Gate

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (Red-First Evidence row against pre-fix code, a [wrong-premise] Blocker, or the environment-bound escape's outcome)
- [x] Self-Check evidence in the effective record is not contradicted by the diff.

The anchored lens reports re-running lint, type-check, `sync-templates:check`, `docs-refs-check` and the full suite (2,834 passed, 0 failed, 1 skipped), and comparing a fresh build with the committed `dist/`. The foreman re-ran only `tests/run-task-spec-review.test.ts` (10 passed).

Handoff questions, answered:

- **AC-12 ordering caveat:** not material. Evidence recorded later against the pre-fix commit is acceptable, and the anchored lens reproduced the failure on 7c27223 (`pending`, expected `done`).
- **Untagged prose after a tagged finding:** a wrapped line of the same item is a continuation. A new list item without a tag is not. See finding 1.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1 | Pass | All six presets default to `[]`; required backends and agy reachability include the list. |
| AC-2 | Pass | Shared `parseBackendList`; errors name the key, received value and allowed values. |
| AC-3 | Pass | Defaults preserved; `tests/run-task-code-review.test.ts` is unchanged from `main` and passes. |
| AC-4 | Partial | The tested rows hold, but `approve` is accepted with a `[blocking]` item or an untagged item when another item is tagged. Finding 1. The anchored lens marked this Met and reported the bypass in Stage 2. |
| AC-5 | Pass | Empty list makes one call and writes no lens files; `tests/run-task-prompts.golden.json` is unchanged. |
| AC-6 | Pass | Parallel start, flags, failure mapping, precedence, restore, bundle writes, cleanup and park are tested. |
| AC-6a | Pass | `sessionId: null` on every rethrown lens error; the anchored lens's mutation made the park test fail. |
| AC-7 | Pass | Required headings, exemptions, ordering and cross-review rule render. Finding 2 covers a conflicting round label. |
| AC-8 | Pass | (a), (b) and (c) are tested. Finding 4 covers the untested resumed form in the phase. |
| AC-9 | Pass | Basename list, `docs-refs-check` exemption with a negative case, and metrics wording are updated. |
| AC-10 | Pass | Required statements are present and the `docs/pipeline-orchestrator.md` mirror is identical. Finding 5 covers related sentences left stale. |
| AC-11 | Pass | See the validation note above. |
| AC-12 | Pass | Red-first failure reproduced; `resolveTaskCwd` is gone from `src/orchestrator/phases/spec-review.ts`. |
| AC-13 | Pass | Headless lenses, then an interactive foreman after the files exist; measurement uses the interactive form. |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation (by reading; no real agent sessions were launched)

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail** — skip Stage 2 (unless the reviewer's instructions allow carrying test gaps), final verdict below is `Changes requested`

The anchored lens passed this gate and ran Stage 2. The AC-4 gap is carried as finding 1 so the implementer gets everything in one round.

## Stage 2 — Code Quality (only if Stage 1 passed, unless the reviewer's instructions allow carrying test gaps)

### Summary

The core flow is sound: parallel dispatch, failure mapping, session isolation, counter restore, evidence publication and exact-argument budgeting all behave as specified. The problems are at the edges: the lens validator can accept a self-contradictory approval, and the two new prompts give conflicting instructions because they reuse the single-session body.

### Findings

#### Correctness Bugs

1. **The lens validator accepts `approve` alongside a blocking or untagged finding.** `code-bug`. `src/orchestrator/phases/spec-review.ts:36-39`. Flagged by 3 lenses (cold-Codex, cold-Claude, anchored). Severity: medium.
   - **Cause:** `tagged` uses `some(...)`, so one `[nit]` validates the whole section, and `blocking` only sees a tag at the start of an item.
   - **Confirmed by foreman probe:** with `SHAPE_CHECK: no concerns`, `OVERALL_SIGNAL: approve` and a first item `- [nit] a`, each of these second items returns `true`: `- Untagged: AC-2 cannot be implemented`, `1. **P1** [blocking] b`, `- **Blocking**: AC-2 is wrong`, `- spec.md:4 [blocking] AC-2 wrong`.
   - **Result:** the malformed return skips the retry and is published as a valid approval, contrary to AC-4. The foreman still sees the text, which limits the harm.
   - **Fix:** classify every finding item. A new list item must start with `[blocking]` or `[nit]`, and `approve` must fail when a `[blocking]` tag appears later in an item. Keep accepting wrapped continuation lines. Add these cases to the validator matrix test.

2. **On reroutes, the foreman prompt states two different round numbers.** `code-bug`. `src/orchestrator/prompts/index.ts:342`, `src/orchestrator/prompts/templates/spec-review-foreman.md:1`. Flagged by the anchored lens. Severity: medium.
   - **Cause:** the opening line uses `iterations_current_loop + 1`, while the reroute body and the evidence gate count reroutes. A reroute resets the loop counter to 0 (`src/orchestrator/main.ts:4015`).
   - **Confirmed by foreman render:** on the second reroute the prompt opens with "This is Round 1" but requires `## Amendment Review Round 2`. On the first reroute after one requested change it opens with "This is Round 2" but requires `## Amendment Review`.
   - **Result:** a foreman that follows the opening line writes a heading the gate rejects (`src/orchestrator/validation.ts:363-367`). The explicit heading list lowers the odds.
   - **Fix:** on reroutes, drop the opening round number or call it a synthesis pass, and leave amendment rounds to the per-task heading list. Add a test for both cases above.

#### Risk / Guardrails

3. **The read-only lens prompt includes instructions to edit files.** `code-bug`. `src/orchestrator/prompts/index.ts:330-338`. Flagged by 2 lenses (cold-Claude, anchored). Severity: medium.
   - **Confirmed by foreman render:** after "Do not write any file", the lens prompt says "Edit files in the working tree only" and "Record it as a Blocker in handoff.md". The code-review lens templates have no startup block.
   - **Result:** this weakens the only write guard a Gemini lens has, since it runs with `--dangerously-skip-permissions` and `--mode accept-edits` (`src/orchestrator/agents/agy.ts:29`). Claude lenses are also prompt-limited for Bash.
   - **Fix:** leave the writer startup text out of the lens prompt and keep only the reading guidance. Assert in tests that no file-editing, artifact-writing or phase-command instruction remains, for both first-pass and reroute lenses.

4. **No test runs the multi-slot phase with a stored session.** `code-bug` (test gap). `tests/run-task-spec-review.test.ts`. Flagged by the anchored lens. Severity: medium.
   - Every `runSpecReviewPhase` call passes `null` for `resumeId` (foreman checked). The anchored lens forced the foreman's `resumeId` to `null`, and separately measured only the fresh form; the spec-review and prompt tests stayed green both times.
   - Product behavior is correct today (`src/orchestrator/phases/spec-review.ts`, `bytesFor` and the `backend.run` call).
   - **Fix:** add a multi-slot case with a non-null `resumeId` that asserts the foreman receives it while lenses get `null`, and one near the budget where only the larger of the resumed and fresh forms exceeds it.

5. **Related operator statements were not extended to spec lenses.** `code-bug` (stale restatement, per the `AGENTS.md` code-review rules). Severity: low. Fix together with the items above.
   - `docs/pipeline-orchestrator.md:305` and `docs/pipeline-orchestrator.md:315` tie Gemini model and config checks to roles and cold lenses only; a `spec_reviewers` entry now triggers them too. Line 317 lists only the anchored and cold lenses as relying on read-only prompts. (Anchored)
   - `docs/pipeline-orchestrator.md:554` and `docs/pipeline-orchestrator.md:563` describe lens parks for `code_review` only. (Anchored)
   - `.agents/skills/canon-pipeline/SKILL.md:15` explains which model cell the code-review lenses use but not that each spec lens uses its own backend's `spec_review` cell. (Cold-Claude)
   - Run `npm run sync-templates` afterwards.

#### Optional Cleanup / Nit

- `src/orchestrator/prompts/index.ts:330-338`: the lens body is built by splitting and replacing rendered prose, so rewording `src/orchestrator/prompts/templates/spec-review.md` could silently leak writer instructions. Template flags would be safer and would also fix finding 3. (2 lenses)
- `src/orchestrator/prompts/index.ts:330-350`: `promptSpecReviewLens` ignores `isReroute` and `fullSendActive`, and the foreman ignores `fullSendActive`; both are re-derived from state. Drop the unused options. (2 lenses)
- `src/orchestrator/phases/spec-review.ts:32`: `no concerns — framing is right` and `No shape concerns.` are rejected with `approve`, and two such replies park the phase. This follows the spec and fails safe. Telling the lens to write exactly `no concerns` with no explanation would reduce wasted retries. (2 lenses)
- `src/orchestrator/prompts/index.ts:327`: the cross-review rule opens with "No agent reviews its own output" even when the author's backend is also a lens. The separate-session sentence softens it. (Cold-Claude)
- `tasks/multi-slot-spec-review/handoff.md`: the Changes table repeats one generic sentence, and "All spec ACs met" is unchecked although every AC row says Met. (Anchored)

#### Spec Gaps

(none)

### Dismissed Cold Findings

- Dismissed (cold-Claude): counters and status are not restored when every lens succeeds, so a lens that ran the phase command could leave its own verdict behind - not reproduced. It needs a lens to break an explicit instruction, return valid text anyway, and have a `spec-review.md` already carrying the matching checked verdict, followed by a foreman crash. Finding 3 removes the conflicting instructions that make this more likely.
- Dismissed (cold-Claude): a lens usage-limit stop records the lens's backend as the phase agent - true in the code (`src/orchestrator/main.ts:4553-4582`), but the spec's Non-Goals explicitly keep `recordPhaseAgent` behavior on lens `usage_limit` stops, and the lens found no routing effect.
- Dismissed (cold-Claude): old lens files remain after `spec_reviewers` returns to `[]`, after a failed later round, or after a spec-review reset - the first is a recorded Judgment Call ("single-slot mode ignores lens files when `[]`"), the second is AC-6 (a failed round writes no artifacts), and in every case the next multi-slot round overwrites or removes the files before its foreman starts.
- Dismissed (cold-Claude): dry run prints only the primary spec-review model - this matches how `code_review` lenses are already treated. The documentation half of the finding is kept in finding 5.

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

> Round 3+: findings must be `correctness bug` or `spec gap` only — no `optional cleanup/nit` and no wording-only changes. We are tightening, not exploring. Only when the reviewer's instructions allow carrying test gaps, carried test gaps stay listed, and other test problems still count as correctness bugs.
-->

## Round 2 — verifying iteration 2's response to round 1

**Scope:** Full — base `main` — reason: delicate

**Lens inputs:** all three were valid. As in round 1, the named lens agent types are not registered in this session, so both Claude lenses ran once each as general-purpose sub-agents following the same charters. The anchored lens disclosed that it saw the cold-Codex findings file while reading task notes, so agreement between those two is not counted as independent this round. The prompt for this round calls the revision "Iteration 1"; the handoff section reviewed is headed "Iteration 2 — addressing review round 1".

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: **Pass**. No `Fail` results, all required checks were run, red-first evidence is present, and the effective Self-Check rows are not contradicted. The anchored lens reports re-running lint, type-check, `sync-templates:check`, `docs-refs-check` and the full suite (2,835 passed, 0 failed, 1 skipped), and matching a fresh build to the committed `dist/`. The foreman re-ran the spec-review and prompt tests (100 passed). No real agent sessions were launched.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | All six presets default to `[]`; union, deduplication and agy reachability are tested. |
| AC-2 | Met | Shared parser and its error cases, doctor and dependency tests pass. |
| AC-3 | Met | Default wording preserved; `tests/run-task-code-review.test.ts` is unchanged from `main` and passes. |
| AC-4 | Met | The written matrix is enforced and the round 1 bypasses are rejected (foreman probe). Finding 1 is a regression in how multi-line findings are read, which the matrix does not mention. |
| AC-5 | Met | One call, no lens files, prompt goldens unchanged. |
| AC-6 | Met | Dispatch, failure mapping, restore, publication, cleanup and park are tested. |
| AC-6a | Met | Keeping the lens session ID makes the park test fail (anchored mutation). |
| AC-7 | Met | Headings, exempt siblings, order and cross-review rule render. Finding 2 covers the re-review wording. |
| AC-8 | Met | The resumed and fresh forms are now tested in the phase; both round 1 mutations are caught. |
| AC-9 | Met | Basename list, refs exemption and metrics wording are done. |
| AC-10 | Met | Required statements are present and mirrors are in sync. |
| AC-11 | Met | See the validation gate above. |
| AC-12 | Met | Red-first failure reproduced again on 7c27223. |
| AC-13 | Met | Headless lenses, then an interactive foreman after the files exist. |

Non-goals, Known Risks and the Human Test Plan are respected.

### Verifying Round 1 findings

- _correctness bug 1:_ validator accepts `approve` beside a blocking or untagged item → addressed (`src/orchestrator/phases/spec-review.ts:37-54`; all four examples now return `false`) ✓. The fix introduced finding 1 below.
- _correctness bug 2:_ two round numbers on reroutes → addressed (`src/orchestrator/prompts/templates/spec-review-foreman.md:1`) ✓. Side effect in finding 2 below.
- _risk 3:_ file-editing instructions in the lens prompt → addressed (`src/orchestrator/prompts/index.ts:331`; none found in foreman renders) ✓
- _risk 4:_ no stored-session phase test → addressed (`tests/run-task-spec-review.test.ts`) ✓
- _risk 5:_ stale operator statements → addressed (`docs/pipeline-orchestrator.md:305`, `:315`, `:317`, `:554`, `:563`; `.agents/skills/canon-pipeline/SKILL.md:15`) ✓

### Stage 2 — New findings

#### Correctness Bugs

1. **The validator now rejects valid findings that have evidence sub-bullets.** `code-bug`. `src/orchestrator/phases/spec-review.ts:43-47`. Flagged by 2 lenses (cold-Claude, anchored). Severity: medium.
   - **Cause:** `readLensSections` trims indentation, so an indented `- Evidence: …` line looks like a new untagged item. Round 1's fix advice ("a new list item must start with a tag") did not separate nested bullets from top-level ones, so this traces partly to the review.
   - **Confirmed by foreman probe:** `- [blocking] AC-2 is wrong` followed by `  - Evidence: spec.md:4`, with `changes_requested`, returns `false`. The `[nit]` plus `approve` form does too. The previous iteration accepted both, per the anchored lens.
   - **Result:** a real blocking review is thrown away and retried with the same prompt. A second such reply parks the whole bundle and discards the other lenses' work. The lens prompt asks for "concrete evidence for each concern" and never forbids sub-bullets, so this shape is likely.
   - **Bundles have the same problem:** the prompt never says how to name the task, and `- task-a: [blocking] x` and a `**task-a**` line above tagged items are both rejected, while `- [blocking] task-a: x` is accepted. (Cold-Claude)
   - **Fix, both parts:**
     - Treat a list item indented deeper than its tagged parent as a continuation. This needs raw indentation, so add a default-preserving option to `readLensSections` and leave code-review behavior unchanged. Untagged top-level items stay invalid, and a `[blocking]` tag inside a continuation still fails `approve`.
     - State the format in `src/orchestrator/prompts/templates/spec-review-lens.md`: one top-level item per finding, tag first, then the task ID when reviewing a bundle, with no headings between findings.
   - **Tests:** add matrix rows for nested evidence under `[blocking]` with `changes_requested` and under `[nit]` with `approve`, plus a bundle prompt assertion for the task ID instruction.

#### Risk / Guardrails

2. **A resumed foreman is not clearly told to re-read a revised spec.** `code-bug`. `src/orchestrator/prompts/templates/spec-review-foreman.md:4`, `src/orchestrator/prompts/index.ts:351`. Flagged by 2 lenses (cold-Claude, anchored). Severity: low to medium.
   - **First-pass re-review:** the prompt says "If your context is cold, re-read the current spec.md". A warm resumed session is the one holding the old spec, so the condition points the wrong way.
   - **Reroute re-review:** `followUp` is now off for every reroute, so after a requested change to an amendment nothing says the spec was revised. The foreman rendered both cases.
   - **Limits:** the prompt also says to verify findings against the current spec, and the amendment steps say to read `spec.md`.
   - **Fix:** make the re-read unconditional, and show the block on reroutes when the loop count is above 0, without a round number. Assert both in `tests/run-task-prompts.test.ts`. This does not change the recorded decision to keep the foreman's session.

#### Optional Cleanup / Nit

- `src/orchestrator/phases/spec-review.ts:32`: `no concerns. The problem is real.` is still rejected with `approve`. This follows the spec and fails safe. While editing the lens prompt for finding 1, tell the lens to add nothing after `no concerns` or `none`. (Cold-Claude)
- `src/orchestrator/phases/spec-review.ts:45`: an unbulleted paragraph after `- [nit] a` is still accepted with `approve`, including `**Blocking**: AC-2 is wrong`. The foreman sees the text. Tightening this risks rejecting valid wrapped prose, so leaving it is acceptable. (Anchored)
- `src/orchestrator/prompts/index.ts:330-340`: the lens body is still cut out of rendered prose, `promptSpecReviewLens` ignores `isReroute` and `fullSendActive`, and `startupBackend` no longer has any effect because its only caller also passes `startupOverride`. (2 lenses)
- `src/orchestrator/prompts/index.ts:331-333`: the reroute lens gets no general definition of blocking versus nit. (Anchored)
- `.agents/skills/canon-pipeline/recovery.md:88-94` and `.agents/skills/canon-inline-review/SKILL.md:12` do not mention spec-review lenses. Both are outside Affected Files and still true as written; follow-up candidates for QA. (2 lenses for the first, cold-Claude for the second)

#### Spec Gaps

(none)

### Dismissed Cold Findings

- Dismissed (cold-Codex): multi-slot review skips a required first-pass review of an exempt sibling in a bundled reroute - that review is not required. `src/orchestrator/prompts/templates/spec-review-reroute.md:10`, unchanged from `main`, says exempt tasks "have no amendment and require no review work this round", and `src/orchestrator/validation.ts:352` deliberately lets them advance on their existing verdict. The single-session path behaves the same way, and AC-7 asks for exempt siblings to be handled this way. The finding does expose an older contradiction: the per-task line also says "review the spec as-is under first-pass rules" (`src/orchestrator/prompts/index.ts:281-284`). That wording predates this task and is a follow-up candidate.
- Dismissed (cold-Claude): old lens files remain after `spec_reviewers` is emptied or spec review is reset - the first is a recorded Judgment Call ("single-slot mode ignores lens files when `[]`"). After a reset, the next multi-slot round overwrites or removes them before its foreman starts. The remaining concern, that a later lens might read an earlier round's file, was not shown to cause a wrong result.
- Dismissed (cold-Claude): counters and status are not restored when every lens succeeds - not reproduced, and it needs a lens to break an explicit instruction and still return valid text. The new round 2 variant would record a verdict that has to match the previous round's checked box, normally `changes_requested`, so it would not approve a spec.
- Dismissed (cold-Claude): a lens usage-limit stop records the lens's backend as the phase agent - the spec's Non-Goals explicitly keep this `recordPhaseAgent` behavior, and the lens found only a metadata effect.
- Merged (cold-Claude, test integrity): the validator table lacks realistic multi-line output - covered by the test requirement in finding 1.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

## Round 3 — verifying iteration 3's response to round 2

**Scope:** Full — base `main` — reason: delicate

**Lens inputs:** all three were valid. As before, the named lens agent types are not registered in this session, so both Claude lenses ran once each as general-purpose sub-agents following the same charters. The prompt calls this revision "Iteration 2"; the handoff section reviewed is headed "Iteration 3 — addressing review round 2".

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: **Pass**. No `Fail` results, all required checks were run, red-first evidence is present, and the effective Self-Check rows are not contradicted. The anchored lens reports re-running lint, type-check, `sync-templates:check`, `docs-refs-check` and the full suite (2,836 passed, 0 failed, 1 skipped), and matching a fresh build to the committed `dist/`. The foreman re-ran the spec-review and prompt tests (101 passed). No real agent sessions were launched.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Presets, dependency union and agy reachability are tested. |
| AC-2 | Met | Shared parser, doctor and dependency tests pass. |
| AC-3 | Met | The new `preserveIndent` option is off by default; `tests/run-task-code-review.test.ts` is unchanged from `main` and passes. |
| AC-4 | Partial | Nested evidence now validates and earlier bypasses stay closed, but `changes_requested` with a `[blocking]` item is rejected when that item is indented deeper than the finding before it. Finding 1. The anchored lens marked this Met and reported the case in Stage 2. |
| AC-5 | Met | One call, no lens files, prompt goldens unchanged. |
| AC-6 | Met | Dispatch, failure mapping, restore, publication, cleanup and park are tested. |
| AC-6a | Met | Restoring the lens session ID fails the test (anchored mutation). |
| AC-7 | Met | Headings, exemption, order, cross-review rule and re-read text render correctly. |
| AC-8 | Met | Prefix fallback, exact argument, override paths and the resumed/fresh maximum are tested. |
| AC-9 | Met | Basename list, refs exemption and metrics wording are in place. |
| AC-10 | Met | Required statements are present and mirrors are in sync. Finding 2 covers a related sentence that is now wrong. |
| AC-11 | Met | See the validation gate above. |
| AC-12 | Met | Red-first failure reproduced on 7c27223. |
| AC-13 | Met | Headless lenses, then an interactive foreman after the files exist. |

Non-goals, Known Risks and the Human Test Plan are respected.

### Verifying Round 2 findings

- _correctness bug 1:_ evidence sub-bullets rejected, and no bundle format stated → addressed (`src/orchestrator/phases/spec-review.ts:24`, `:45-50`; `src/orchestrator/prompts/templates/spec-review-lens.md:14`) ✓. The fix introduced finding 1 below.
- _risk 2:_ unclear re-read of a revised spec → addressed (`src/orchestrator/prompts/templates/spec-review-foreman.md:4`, `src/orchestrator/prompts/index.ts:351`) ✓

The anchored lens confirmed that all five round 1 fixes still hold.

### Stage 2 — New findings

#### Correctness Bugs

1. **An indented `[blocking]` finding is not counted, so a valid blocking review is rejected.** `code-bug`. `src/orchestrator/phases/spec-review.ts:46-50`. Flagged by the anchored lens. Severity: low.
   - **Cause:** `nested` is decided from indentation before the tag is considered, so a tagged item deeper than the previous finding is treated as evidence.
   - **Confirmed by foreman probe:** with `SHAPE_CHECK: no concerns` and `changes_requested`, all of these return `false`: `FINDINGS: - [nit] a` then `  - [blocking] b`; ` - [nit] a` then `  - [blocking] b`; and `- [nit] a` then `  - [blocking] b`. With both items at the same indentation the result is `true`. The anchored lens reports that iteration 2 accepted the first two.
   - **Result:** AC-4 allows `changes_requested` when a `[blocking]` item exists, but this return is retried, and a second one parks the bundle. It is narrow and fails safe: no bad approval gets through.
   - **Complete rule, to end the back-and-forth on this parser:**
     - An item that starts with `[blocking]` or `[nit]` is a finding at any depth.
     - An untagged list item is evidence only if it is indented deeper than the shallowest finding so far. Otherwise it is invalid.
     - Any `[blocking]` tag anywhere still fails `approve`.
   - **Fix:** require `!tag` for `nested`, and keep `parentIndent` at the minimum indentation of the findings seen so far. The foreman tried this in a scratch copy: all three cases passed, the matching `approve` case still failed, and the existing matrix test passed.
   - **Tests:** add the three cases above with `changes_requested`, and one of them with `approve` expecting `false`.
   - This also settles the iteration 3 Blocker: indentation zero for a finding on the marker line is fine.

2. **The Codex matrix section states the wrong model for a spec-review lens at L.** `code-bug` (statement made false by this change, per the `AGENTS.md` code-review rules). `docs/pipeline-orchestrator.md:242`. Flagged by cold-Codex, which cited line 596. Severity: low.
   - **Problem:** "A Codex lens uses the full model when the bundle contains an L, XL or delicate task" was true when only code review had lenses. A spec-review lens uses the `spec_review` cell, which is mini / high at L (the matrix just above it).
   - **Result:** someone configuring a Codex spec lens expects the full model and its cost at L but gets mini. The sentence also contradicts the updated `.agents/skills/canon-pipeline/SKILL.md:15`.
   - **Fix:** limit that sentence to code-review lenses and add that a Codex spec-review lens uses the `spec_review` cell: mini through L, full at XL or delicate. `docs/pipeline-orchestrator.md:228` ("each Codex phase and the cold-Codex lens") should name spec-review lenses too. Then run `npm run sync-templates`.

#### Spec Gaps

(none)

Nits and wording-only findings are left out of the verdict from this round on.

### Dismissed Cold Findings

- Dismissed (cold-Codex): exempt bundle siblings skip a required first-pass review, stalling the bundle or reusing a stale verdict - raised again as P1 and checked again. The review is not required: `src/orchestrator/prompts/templates/spec-review-reroute.md:10`, unchanged from `main`, says exempt tasks "require no review work this round". The bundle does not stall: a foreman probe of the evidence gate returned `{"reroute":false}` for an exempt task, so its existing checked verdict is accepted, while a non-exempt task without an amendment section was rejected. Reusing that verdict is the established exemption, because the sibling's spec did not change, and the single-session path has the same rule. The conflicting phrase "review the spec as-is under first-pass rules" (`src/orchestrator/prompts/index.ts:281-284`) predates this task. Follow-up candidate: settle that wording for both paths.
- Dismissed (cold-Claude): the validator rejects extra words after `no concerns`, untagged evidence at column 0, and list items or markers inside fenced snippets - the rejections are real but match the spec: AC-4 requires an empty phrase for `approve`, rejects untagged items, and rules out fence tracking. They fail safe with one retry. How often models do this is unmeasured, so it is worth watching after release.
- Dismissed (cold-Claude, two entries): counters and status are not restored when every lens succeeds, and no test covers it - the lens showed the mechanism with a mocked lens, where one round was counted twice. It needs a lens to run a phase command it is told not to run, with a verdict matching the previous round's checked box, and still return valid text. The effect is one extra loop count, or a repeated `changes_requested`, not an approval. Code-review lenses have the same exposure. Low likelihood and low severity; follow-up candidate for both phases.
- Dismissed (cold-Claude): a lens usage-limit stop records the lens's backend as the phase agent - the spec's Non-Goals explicitly keep this behavior, and the lens found no reader of the field.
- Dismissed (cold-Claude): old lens files remain after `spec_reviewers` is emptied or spec review is reset - the first is a recorded Judgment Call ("single-slot mode ignores lens files when `[]`"), and no wrong result was shown for the second.
- Dismissed (cold-Claude): an interactive Gemini foreman without a terminal fails only after the lenses have run - from reading only. The spec's Judgment Calls accept running lenses before the interactive session opens, and the trigger is `--interactive` with no terminal.
- Dismissed (cold-Claude): the `claude:spec-review-lens` metric label can match a sub-agent of the same name - the spec requires this exact label, and the lens notes the phase column may differ. Not verified further.
- Dismissed (cold-Claude, code quality): prompt text cut from rendered prose, unused options, an always-true assignment and an outdated comment in `src/orchestrator/agents/backend.ts` - cleanup only, no wrong behavior shown.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

## Round 4 — verifying iteration 4's response to round 3

**Scope:** Full — base `main` — reason: delicate

**Lens inputs:** all three were valid. As before, the named lens agent types are not registered in this session, so both Claude lenses ran once each as general-purpose sub-agents following the same charters. The prompt calls this revision "Iteration 3"; the handoff section reviewed is headed "Iteration 4 — addressing review round 3".

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: **Pass**. No `Fail` results, all required checks were run, red-first evidence is present, and the effective Self-Check rows are not contradicted. The anchored lens reports re-running lint, type-check, `sync-templates:check`, `docs-refs-check` and the full suite (2,836 passed, 0 failed, 1 skipped), and matching a fresh build to both committed bundles. The foreman re-ran the spec-review, prompt and code-review tests (231 passed, 0 failed), type-check, `sync-templates:check` and `docs-refs-check`, all clean. The foreman did not re-run lint, the full suite or the build. No real agent sessions were launched.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Presets, dependency union and agy reachability are tested. |
| AC-2 | Met | Shared parser, doctor and dependency tests pass. |
| AC-3 | Met | Code-review validators are unchanged and their tests pass. |
| AC-4 | Met | Every matrix row holds, including the round 3 indentation cases. The nit below concerns text after the signal line, which the matrix does not cover. |
| AC-5 | Met | One call, no lens files, prompt goldens unchanged. |
| AC-6 | Met | Dispatch, failure mapping, restore, publication, cleanup and park are tested. |
| AC-6a | Met | Failed lenses never store a lens session ID. |
| AC-7 | Met | Headings, exemption, order, cross-review rule and re-read text render correctly. |
| AC-8 | Met | Prefix fallback, exact argument, override paths and the resumed/fresh maximum are tested. |
| AC-9 | Met | Basename list, refs exemption and metrics wording are in place. |
| AC-10 | Met | The Codex lens model statement is corrected and mirrors are in sync. |
| AC-11 | Met | See the validation gate above. |
| AC-12 | Met | The anchored lens reproduced the red-first failure on 7c27223. |
| AC-13 | Met | Headless lenses, then an interactive foreman after the files exist. |

Non-goals, Known Risks and the Human Test Plan are respected.

### Verifying Round 3 findings

- _correctness bug 1:_ indented `[blocking]` finding not counted → addressed (`src/orchestrator/phases/spec-review.ts:49`, `:52`; `tests/run-task-spec-review.test.ts:16-23`) ✓. A foreman probe of the reported shape now returns `true`.
- _correctness bug 2:_ wrong model stated for a Codex spec-review lens at L → addressed (`docs/pipeline-orchestrator.md:228`, `:242`, and the identical mirror) ✓

### Stage 2 — New findings

#### Correctness Bugs

(none)

#### Spec Gaps

(none)

#### Optional nit (does not drive the verdict)

- **The lens validator ignores text after the signal line.** `src/orchestrator/phases/spec-review.ts:26-27`. Flagged by cold-Codex (P2). Severity: low.
  - **Confirmed by foreman probe:** `SHAPE_CHECK: no concerns`, `FINDINGS: none`, `OVERALL_SIGNAL: approve`, then `- [blocking] AC-2 is wrong` returns `true`.
  - **Why it is a nit:** the lens output is contradictory, but nothing is lost. The foreman gets the full text, inline or by path, and is told that a verified finding stands even if another lens approved, so the only effect is a missed retry. The spec's `approve` rule covers `[blocking]` items in `FINDINGS`, and that rule holds. Both code-review validators accept the same shape. Round 1 finding 1 was different: there the contradiction was inside `FINDINGS`, which AC-4 covers directly.
  - **If taken up:** reject only when a line after the signal carries a `[blocking]` tag. Rejecting all trailing text would retry, and could park, returns that merely end with a closing sentence. Consider the code-review validators in the same follow-up, since this spec's Non-Goals exclude them.

### Dismissed Cold Findings

- Dismissed (cold-Codex): exempt bundle siblings skip a first-pass review - third report of the same behavior, with no new evidence. `src/orchestrator/prompts/templates/spec-review-reroute.md:10`, unchanged from `main`, says exempt tasks "require no review work this round", and the single-session path follows the same rule. The conflicting phrase "review the spec as-is under first-pass rules" (`src/orchestrator/prompts/index.ts:281-286`) also predates this task. Still a follow-up candidate: settle that wording for both paths.
- Dismissed (cold-Claude): the validator rejects extra words after `no concerns`, untagged evidence at column 0 or in fenced snippets, and an `approve` whose `[nit]` text mentions `[blocking]` - the first two follow AC-4 (empty phrase required, untagged items rejected, no fence tracking), and the third is the rule set in rounds 1 and 3. All fail safe with one retry. How often models do this is unmeasured, so it is worth watching after release.
- Dismissed (cold-Claude): counters are not restored when every lens succeeds - repeat from round 3. It needs a lens to run a phase command it is told not to run and still return valid text. Low likelihood, and code-review lenses have the same exposure. Follow-up candidate for both phases.
- Dismissed (cold-Claude): a lens usage-limit stop records the lens's backend as the phase agent - the spec's Non-Goals explicitly keep this behavior.
- Dismissed (cold-Claude): old lens files remain after `spec_reviewers` is emptied or spec review is reset - the first is a recorded Judgment Call, and no wrong result was shown for the second.
- Dismissed (cold-Claude): the lens prompt is cut at literal marker text, so a task title containing `**Verdict rules` truncates it - the lens reproduced this, but such a title is very unlikely. Low severity; follow-up candidate.
- Dismissed (cold-Claude): `.agents/skills/canon-inline-review/SKILL.md:12` and `.agents/skills/canon-pipeline/recovery.md:88` mention only code-review lenses - incomplete rather than false.
- Dismissed (cold-Claude, code quality): unused options, a single-session prompt rendered and then discarded, and banner wording - cleanup only, no wrong behavior shown.

### Verdict for this round

- [ ] Approved
- [x] Approved with nits
- [ ] Changes requested
- [ ] Spec gap
