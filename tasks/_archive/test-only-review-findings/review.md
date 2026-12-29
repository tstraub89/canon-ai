# Code Review: test-only-review-findings

> Reviewer: Claude | Spec: `tasks/test-only-review-findings/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

Code review is synthesized by a foreman from its lenses: an anchored Claude lens that applies the Stage 1 / Stage 2 charter below and a cold-Claude lens that reads only the diff. In mixed and Gemini modes a third lens (cold-Codex or cold-Gemini), pre-obtained by the orchestrator as an unanchored diff review from a different model family, joins them; Claude mode has the anchored and cold-Claude lenses only. The foreman writes this single consolidated artifact and verdict.

The anchored review runs in two stages on the first round. **Stage 1 is a gate.** If it fails, skip Stage 2 entirely and send back — do not write code-quality findings against code that's about to change.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

> Before this round, the orchestrator's pre-flight rejected the handoff once because the Restatement sweep row had unescaped pipes. Handoff Iteration 1 fixed it. That was not a review round.

## Stage 1 — Spec Compliance (gate)

### Validation Gate

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (the spec has none)
- [ ] Self-Check evidence in the effective record is not contradicted by the diff — the Test integrity row claims verdict-rule coverage that the tests don't give (finding 5)

The anchored lens re-ran lint, type-check, build, template sync and docs-refs without errors. It did not re-run the full `npm test`, so that result is the handoff's claim.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1 | Pass | Parser in `src/orchestrator/docs-freshness.ts`, default in `effectiveTestFindings` in `src/orchestrator/policy.ts`. Each case is tested. |
| AC-2 | Pass | Errors name the key, received value and allowed values; unknown nested keys only warn. Tested. |
| AC-3 | Pass | `src/orchestrator/main.ts:5088` covers all providers and skips only plain `--ship`. Tested. |
| AC-4 | Pass | `src/cli/commands/doctor.ts:934`, registered in every provider. Four outcomes and Gemini visibility tested. |
| AC-5 | Partial | The code is correct (`src/orchestrator/phases/code-review.ts:405` passes no root). No test proves that the phase ignores the worktree copy (finding 4). |
| AC-6 | Pass | All four cases asserted in `tests/run-task-code-review.test.ts`. |
| AC-7 | Pass | Exactly one mode line asserted for block, carry and overridden. |
| AC-8 | Pass | All eight named golden values are unchanged. |
| AC-9 | Partial | Definition, blocking cases and absences are asserted. The mixed round 3+ golden is really a Round 2 prompt (finding 2). |
| AC-10 | Partial | All four rules are in the prompt; only the first is asserted (finding 3). |
| AC-11 | Partial | Prompt and charter text are correct. The product-code citation and conditional return form are not asserted on the rendered prompt (finding 3). |
| AC-12 | Partial | Prompt text is correct. Only the heading text is asserted, and nothing renders round 3+ (findings 2 and 3). |
| AC-13 | Pass | All QA rules present and asserted, and QA goldens updated. See finding 6 for a weakness in how QA finds the round. |
| AC-14 | Partial | The setting is documented and the listed statements are qualified, but the new section breaks the Gemini settings section (finding 1). |
| AC-15 | Pass | New entry in `docs/decisions.md` has the decision, evidence and blocking cases, and names no adopter. |
| AC-16 | Pass | Template sync passes and a fresh build leaves `dist/` unchanged. |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation

### Stage 1 Verdict

- [ ] **Pass** — proceed to Stage 2
- [x] **Fail** — skip Stage 2, final verdict below is `Changes requested`

Gaps: AC-5, AC-9, AC-10, AC-11, AC-12 and AC-14 are Partial, and the Test integrity row is contradicted. No lens found wrong runtime behavior in the config, startup, doctor or phase code.

## Stage 2 — Code Quality (only if Stage 1 passed)

**Not run — Stage 1 failed.** The anchored lens did no Stage 2 pass, so the next round must run it in full. The findings below are the Stage 1 gaps plus cold-lens findings that held up when checked against the code.

### Findings

#### Correctness Bugs

1. **The new docs section splits the Gemini settings section.** `code-bug`, flagged by 2 lenses (anchored, cold-Claude). `docs/pipeline-orchestrator.md:279`
   - The Code review settings section was inserted right after the Gemini intro paragraph. The Gemini model/effort table, the `AGY_MODEL_*` overrides, and the headless and interactive notes now sit under the code review heading.
   - `README.md`, `AGENTS.md`, `docs/architecture.md` and others link to `#gemini-settings`. A reader following `AGENTS.md` for model defaults and permissions now lands on one paragraph without them. The `templates/docs/pipeline-orchestrator.md` mirror ships the same break.
   - Fix: move the new section below the last Gemini paragraph ("Interactive agy requires a terminal…"), then run `npm run sync-templates`.

2. **The "round 3" carry golden is a Round 2 prompt.** `code-bug` (test integrity), anchored lens. `tests/run-task-prompts.test.ts:840`
   - `promptCodeReview_carry_round3` uses `codeReviewRoundNState`, which has one iteration (`tests/run-task-prompts.test.ts:239`). The stored golden says "This is Round 2" and contains neither "synthesis discipline" nor "Test gaps are not nits".
   - The rule that keeps carried gaps from round 3 on (`src/orchestrator/prompts/index.ts:735`) is untested. The anchored lens removed that sentence in a scratch clone and the prompt and code-review tests still passed.
   - Fix: use a state with two completed iterations, regenerate that golden, and assert "This is Round 3" and the retention sentence.

3. **Required carry-prompt assertions are missing.** `code-bug` (test integrity), anchored lens. `tests/run-task-prompts.test.ts:844`
   - The goldens pin the text for rounds 1 and 2, but regenerating them would accept a lost rule. The spec asks for assertions. Add these:
   - AC-10: a `code-bug` or `spec-gap` in any task means nothing is carried in any task.
   - AC-10: no approval when the anchored lens didn't run Stage 2, and a round with only spec gaps is still `spec_gap`.
   - AC-10: the foreman checks product code itself, whichever lens reported the gap, and an unconfirmed behavior is a `code-bug`.
   - AC-11: the lens is asked for a product-code `file:line` for each test problem. `STAGE_1: fail` with Stage 2 findings is accepted with carrying on and not mentioned with it off.
   - AC-12, on both the round 1 and round 3+ renders: heading below H2, the three entry fields, Partial with `test gap only`, and Stage 1 marked Pass.

4. **No test proves the review phase ignores the worktree's config.** `code-bug` (test integrity), anchored lens. `tests/run-task-code-review.test.ts:595`, `tests/run-task-codex-config.test.ts:55`
   - One test calls `requireCodeReviewSection()` directly, without the phase. The phase test's stub uses `root ?? activeCwd`, so it accepts either root.
   - The anchored lens changed the phase to pass `activeCwd`, which would let a task loosen its own review, and the six relevant test files still passed.
   - Fix: assert that the phase calls the helper with no root argument, or run the phase with differing main and worktree copies.

5. **The handoff claims coverage the tests don't give.** `code-bug` (test integrity), anchored lens. `tasks/test-only-review-findings/handoff.md`
   - The effective Test integrity row claims the verdict rules are covered. The AC-9, AC-10 and AC-12 notes claim a mixed round 3 golden, all verdict and no-Stage-2 rules, and heading level, fields and round 3+ retention. Findings 2 and 3 contradict them.
   - Fix: once findings 2–4 are done, restate the Test integrity row in the next Iteration's Self-Check and record the AC deltas. The baseline `tests/cli.test.ts` row also still describes the Node-major allowance that was removed; correct it.

#### Risk / Guardrails

6. **QA can look in the wrong place for carried gaps.** `code-bug`, cold-Claude. `src/orchestrator/prompts/templates/qa.md:17`
   - QA is sent to the last `Round N` H2 section of the review, or the whole file if there is none. The review template keeps a commented-out heading of exactly that form at the end of the file, and round 1 is not wrapped in a round section.
   - A QA agent that takes the commented heading as the last round finds no gaps heading there and skips the mapping, so the gaps never reach Follow-ups. The orchestrator's own parser skips commented headings (`src/orchestrator/markdown-table.ts:90`); the prompt doesn't say to. This is a plausible misreading, not an observed failure.
   - Fix: say to ignore headings inside HTML comments, assert it, and update the QA goldens.

#### Optional Cleanup / Nit

- `src/orchestrator/prompts/templates/qa.md:13` (cold-Claude): a carried gap also fits source 2, "every code-review finding not resolved". Say it gets only its `Test gap:` row.
- `src/orchestrator/prompts/templates/code-review-foreman.md:213` (cold-Claude): the Findings bullet still lists only `code-bug` and `spec-gap` altitudes with carrying on. The later carry bullet covers it. Any edit must leave the default render unchanged.
- `.canon/templates/review.md:47` (cold-Claude): the Stage 2 heading still says "only if Stage 1 passed" with no qualifier. The notes around it are qualified.
- `README.md:492` (cold-Claude): `code_review.test_findings` lacks code formatting, and `.canon/README.md:73` refers to that section by a name it doesn't have.

#### Spec Gaps

(none)

### Dismissed Cold Findings

- Dismissed (cold-Claude): a failed Stage 1 without Stage 2 can force `changes_requested` on disproved gaps, and the lens is not re-spawned - AC-10 forbids approval when Stage 2 didn't run, and the spec's "Older installed agent file" note accepts falling back to today's rules. The plan-phase entry in `tasks/test-only-review-findings/notes.md` records this choice.
- Dismissed (cold-Claude): the reroute prompt doesn't classify carried gaps, and later rounds don't re-list them - the spec's Judgment Calls and Interaction Dependencies put carried gaps out of scope for a reroute and have the new review judge the tests afresh. A carried round approves, so it has no ordinary next round.
- Dismissed (cold-Claude): `requireCodeReviewSection` is optional in `CodeReviewPhaseDeps` - deliberate, per `tasks/test-only-review-findings/notes.md`: `tests/recovery-hints.test.ts` passes a hand-written deps object and is outside Affected Files. Production always supplies the helper.
- Dismissed (cold-Claude): doctor labels the current directory's config as the main checkout's - true only when doctor runs inside a task worktree, and it matches the existing Codex config check. Changing one check alone would make them disagree.
- Dismissed (cold-Claude): no test pairs the review template with the QA rule, runs a carry round 3+ through the phase, or edits config between rounds - the parts that matter are in findings 2 and 6. The phase reads the setting on every call (`src/orchestrator/phases/code-review.ts:405`), and no AC asks for a between-rounds test.
- Dismissed (cold-Claude): `docs/codebase-map.md` and `docs/patterns.md` don't list `code_review`, nor does `.claude/skills/canon-pipeline/SKILL.md` - the spec's Docs Impact assigns both docs to QA. The skill line describes where Codex models and effort live and is still accurate.

Cold-Codex reported no actionable defects, so it has nothing to dismiss.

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

> Round 3+: findings must be `correctness bug` or `spec gap` only — no `optional cleanup/nit` and no wording-only changes. We are tightening, not exploring.
-->

## Round 2 — verifying iteration 2's response to round 1

**Scope:** Delta — base `90c6fe67652ea4427b0826cc6e10d8be2b64a7a5` — reason: small fix within the files already under review

> The anchored lens reviewed the full task diff and ran Stage 2 in full, which round 1 had not done. The cold lenses reviewed the delta. The handoff section that answers review round 1 is headed "Iteration 2"; its "Iteration 1" answered the earlier pre-flight rejection.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: pass. The handoff has no `Fail` rows, every required check was run, the spec has no red-first ACs, and the effective Self-Check rows are not contradicted by the diff. In a scratch clone at `6a3cb9d`, the anchored lens ran lint, type-check, build, template sync, docs-refs and the full `npm test`; all passed (2,630 tests passed, 0 failed).

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | `src/orchestrator/docs-freshness.ts:226`, default in `src/orchestrator/policy.ts:88`. Tested. |
| AC-2 | Met | `src/orchestrator/docs-freshness.ts:59` admits the key; errors name key, value and allowed values. Tested. |
| AC-3 | Met | `src/orchestrator/main.ts:5088`. Removing the line fails all three provider tests. |
| AC-4 | Met | `src/cli/commands/doctor.ts:934`, registered in every provider. Tested. |
| AC-5 | Met | `src/orchestrator/phases/code-review.ts:405`. A test now fails if the phase passes its worktree root, and `tests/run-task-codex-config.test.ts:55` covers the default root. |
| AC-6 | Met | Bundle-wide check at `src/orchestrator/phases/code-review.ts:404`. All four cases asserted. |
| AC-7 | Met | Exactly one mode line asserted for each of the three outcomes. |
| AC-8 | Met | All eight named golden values are identical to `main`. |
| AC-9 | Met | `promptCodeReview_carry_round3` now renders Round 3. |
| AC-10 | Met | All four verdict rules asserted. |
| AC-11 | Met | Citation request and conditional return form asserted, including its absence with carrying off. |
| AC-12 | Met | Heading level, entry fields, Partial note, Stage 1 Pass and round 3+ retention asserted. |
| AC-13 | Met | `src/orchestrator/prompts/templates/qa.md:17` now also ignores commented headings. |
| AC-14 | Met | The new section sits after the complete Gemini section in both copies, and the listed statements are qualified. |
| AC-15 | Met | Decision entry present; names no adopter. |
| AC-16 | Met | Template sync passes and a fresh build leaves `dist/` unchanged. |

Non-Goals, Known Risks and the Human Test Plan are intact.

Stage 1 verdict: **Pass**

### Verifying Round 1 findings

- Finding 1, Gemini settings section split → addressed. The Gemini section's text again matches `main` exactly. ✓
- Finding 2, "round 3" golden rendered Round 2 → addressed. Removing the retention sentence now fails a test. ✓
- Finding 3, missing carry assertions → addressed. ✓
- Finding 4, worktree config not covered → addressed. The mutation that survived round 1 now fails. ✓
- Finding 5, handoff overclaimed coverage → addressed. ✓
- Finding 6, QA could stop at the commented heading → addressed. ✓
- The four round 1 nits → addressed. The README fix introduced the first nit below.

### Stage 2 — Findings

#### Correctness Bugs

(none)

#### Risk / Guardrails

(none)

#### Spec Gaps

(none)

#### Optional Cleanup / Nit

None of these block. For the test items, the product behavior is correct and the goldens or other assertions still fail if the text is lost, so they are cleanup rather than test-integrity failures.

- `README.md:492` (flagged by 2 lenses: anchored, cold-Claude): "Set the `"code_review.test_findings"` key" reads like a flat JSON key. Setting that flat key leaves the mode at `block` with only an unknown-key warning at startup. The nested example below it is correct. Suggested wording: set `test_findings` under `code_review`.
- `src/orchestrator/prompts/index.ts:735` (cold-Claude): the round 3+ line says to record every `test-gap` under the carried heading, without saying "only when the round carries gaps". The verdict rules do say to carry nothing when any task has a `code-bug` or `spec-gap`, and to report test problems as `code-bug`, so the outcome is defined. A short qualifier would remove the tension.
- `.canon/templates/review.md:43` (cold-Claude): the Stage 1 Fail checkbox still says "skip Stage 2" with no exception. The note two lines below it has the exception.
- `docs/pipeline-orchestrator.md:271`, `README.md:435` (anchored): two older sentences about which config checks still run or fail don't mention the Code review config check. Neither is false.
- `docs/pipeline-orchestrator.md:290` (cold-Claude): two blank lines before the new heading.
- `tests/run-task-prompts.test.ts:837` (anchored): the "Never use an H2" clause, the "report every test problem as a `code-bug`" clause and the fallback for a skipped Stage 2 are pinned only by goldens.
- `tests/run-task-prompts.test.ts:1208` (anchored): one pattern matches both the quality-log and root-cause sentences, so only the goldens protect each one separately.
- `tests/run-task-prompts.test.ts:1202` (cold-Claude): the new `risk`-row assertion is a substring of the next one, and the older carried-heading assertion is now redundant.
- `tests/run-task-code-review.test.ts` (anchored): the plain `block` pattern would also match the delicate-override line, and the invalid-setting test creates one task it never uses.
- `tasks/test-only-review-findings/handoff.md` (anchored): the Iteration 2 Test integrity row covers only that round's two test files, not the whole branch. This is an omission, not a contradiction.

### Dismissed Cold Findings

- Dismissed (cold-Claude): the phase test doesn't check that the no-argument default resolves to the main checkout - another test does: `tests/run-task-codex-config.test.ts:55` runs the helper from inside a worktree with differing copies, in both directions.

Cold-Codex reported no actionable findings, so it has nothing to dismiss.

### Verdict for this round

- [ ] Approved
- [x] Approved with nits
- [ ] Changes requested
- [ ] Spec gap
