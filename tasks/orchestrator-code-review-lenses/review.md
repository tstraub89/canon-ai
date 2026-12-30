# Code Review: orchestrator-code-review-lenses

> Reviewer: Claude | Spec: `tasks/orchestrator-code-review-lenses/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

Code review is synthesized by a foreman from its lenses: an anchored Claude lens that applies the Stage 1 / Stage 2 charter below and a cold-Claude lens that reads only the diff. In mixed and Gemini modes a third lens (cold-Codex or cold-Gemini), pre-obtained by the orchestrator as an unanchored diff review from a different model family, joins them; Claude mode has the anchored and cold-Claude lenses only. The foreman writes this single consolidated artifact and verdict.

The anchored review runs in two stages on the first round. **Stage 1 is a gate.** If it fails, skip Stage 2 entirely and send back — do not write code-quality findings against code that's about to change. Only when the reviewer's instructions allow carrying test gaps, Stage 2 still runs and a round with only test gaps marks Stage 1 Pass.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

Lens inputs this round: anchored Claude lens (sub-agent), cold-Claude lens (sub-agent, given only `git diff main...HEAD -- ':(top,exclude)tasks'`), and the orchestrator's cold-Codex findings (`tasks/orchestrator-code-review-lenses/review-cold-codex.md`). This round ran on the installed canon release, so the lenses were still spawned by the foreman; the code under review replaces that mechanism.

## Stage 1 — Spec Compliance (gate)

### Validation Gate

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (AC-10 has a row against pre-fix commit `23836e0`: "received 2, expected 1", consistent with the fresh-fallback mechanism in the spec's Problem section)
- [x] Self-Check evidence in the effective record is not contradicted by the diff (baseline rows only; named tests exist and assert what is claimed; the sweep's remaining hits are recorded as `[scope]` Blockers)

The anchored lens independently re-ran `npm run type-check`, `npm run sync-templates:check`, `npm run docs-refs-check`, and the three focused test files (215 passed). It did not re-run lint, the full suite, or the build; those rest on the handoff's Validation Outcomes. Cold-Codex reports the same focused results.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1: charters bundled, agent files retired | Pass | `src/orchestrator/prompts/templates/code-review-anchored.md` and `src/orchestrator/prompts/templates/code-review-cold.md` hold the full charters; the four [.claude/agents/code-review-anchored.md](.claude/agents/code-review-anchored.md)-family files are deleted and removed from `CANON_OWNED`; BACKLOG / harness-audit refs are links, BACKLOG item 2 marked superseded; sync test pins both basenames. |
| AC-2: task-excluded diff, lens prompts | Pass | `excludeTasks` applies `:(top,exclude)tasks` (`src/orchestrator/git.ts`); cold template names no spec/handoff/AC inputs; git-backed test keeps the `docs/decisions.md` hunk and finds no `tasks/` path. |
| AC-3: backend lens support, metrics | Pass | `agentBackendById`; `claudeBackend.coldReview` rejects non-`code_review` / blank prompt (`src/orchestrator/agents/claude.ts:368`); lens framing in Claude, Codex and agy adapters; metric rows asserted in `tests/agent-backend.test.ts`. |
| AC-4: `codeReviewColdBackends` | Pass | Literal table in `src/lib/pipeline-policy.ts`; `providerRunsColdLens` untouched; literal-list tests. |
| AC-5: parallel dispatch, deferred writes | Pass | `Promise.allSettled` dispatch and post-validation writes (`src/orchestrator/phases/code-review.ts:621-652`); lenses never receive `interactive`; tests cover all providers, delta, carry, interactive, exact persisted bytes, and no artifacts after a park. |
| AC-6: validators, retry, usage-limit priority | Partial | Required test cases are present and pass, and retry / priority behavior is correct. The validators accept some returns outside the charter format (Finding 2). |
| AC-7: synthesis-only foreman | Pass | No spawn wording or `blockedCommands`; exactly the 12 named golden keys changed; none contains `code_review blocked`. |
| AC-8: operator docs updated | Partial | Named docs updated; `README.md:310` trust model still says `--interactive` runs under your own permission settings, which the new headless lenses contradict (Finding 1). |
| AC-9: validation commands | Pass | Handoff reports all pass; partial independent re-run (above). |
| AC-10: resume-miss stop | Pass | `freshOnResumeMiss: false` only on `code_review` bookkeeping retries (`src/orchestrator/main.ts:4405-4408`); `resumeMissed` → `no_session` with message; fake-claude tests cover single, delicate full-send, split-phase bundle; plan retry keeps fallback. |
| AC-11: recovery skill, stop table, docs-refs exemption | Pass | New lens-park and resume-miss sections, reworded blocked section, split stop-table rows, auto-recovery exception, exemption + fixture. (TOC omission noted as nit.) |
| AC-12: prompt byte budget | Pass | 100,000-byte budget measured via `claudePromptArg` on the exact argv; foreman measured as max(resumed, fresh); all-or-nothing by-path fallback; tests (a)–(d) present, (d) on the real fake-claude argv. |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail** — skip Stage 2 (unless the reviewer's instructions allow carrying test gaps), final verdict below is `Changes requested`

The two Partial rows are Stage 2 defects in otherwise-met ACs, not missing implementation; they are adjudicated below.

## Stage 2 — Code Quality (only if Stage 1 passed, unless the reviewer's instructions allow carrying test gaps)

### Summary

The refactor is well structured: lens dispatch, validation, deferred writes, byte budgeting and the resume-miss stop are each implemented once and tested against real argv and git output. Two defects need fixing before QA: an operator-facing trust-model statement the change made false, and validators that let non-charter lens returns bypass the retry.

### Findings

#### Correctness Bugs

1. **`code-bug` — README trust model contradicted by headless lenses under `--interactive`.** Flagged by 3 lenses (anchored, cold-Claude, cold-Codex P1). `README.md:310` says "`--interactive` opens ordinary Claude Code sessions … under your own permission settings instead." After this change, an interactive `code_review` launches the anchored and cold-Claude lenses through the headless `runClaude` path with `--dangerously-skip-permissions` (`src/orchestrator/agents/claude.ts:166`), and their read-only status is enforced only by the `LENS_HEADLESS` prompt text. Before, those lenses were sub-agents inside the operator's interactive session and inherited its permission mode. Running lenses headlessly under `--interactive` is spec-mandated (Decision 4, AC-5), and `docs/pipeline-orchestrator.md:600` states it correctly, so the launch itself stays. The defect is the contract restatement the diff left false (AGENTS.md Code Review Rules: a stale restatement is P2), in a file this task already edits. Failure: an operator picks `--interactive` to approve every tool call, reads the trust model, and gets two unattended, permission-skipped sessions that can write to the checkout and the main checkout (`--add-dir`). Fix: add the exception to the trust model (code-review lenses run headless with permissions skipped even under `--interactive`, read-only by prompt, like the Gemini cold lens bullet). Optional hardening, your call: enforce read-only at the tool level for lens launches (for example disallowing Edit/Write/NotebookEdit); note that Bash still permits writes, so this narrows rather than closes the gap.

2. **`code-bug` — validators accept returns outside the charter format.** Flagged by 2 lenses (anchored, cold-Codex P2); anchored lens reproduced with a probe. `isValidColdLensReturn` (`src/orchestrator/phases/code-review.ts:67`) checks only that `COLD_FINDINGS:` is present, and `isValidAnchoredLensReturn` (`:61`) only that `STAGE_2_FINDINGS:` is present. Both charters define the empty form as `(none)`, and AC-6 requires validating "charter return formats". Accepted non-charter returns:
   - `COLD_FINDINGS:` with an empty body followed by `COLD_OVERALL_SIGNAL: approve`, or `… changes_requested` (asks for changes while listing nothing).
   - `STAGE_1: pass` with a bare `STAGE_2_FINDINGS:` line. In carry mode, a bare `STAGE_2_FINDINGS:` after `STAGE_1: fail` reads as "Stage 2 ran" when the charter requires `(none)` for that case.
   - `STAGE_1: fail` with `STAGE_1_GAPS: None.` or `N/A`, which the gap check (`:63`) counts as a listed gap.
   Failure: a lens that emitted an empty or cut-off section skips the one retry and reaches the foreman as validated evidence. Fix: require a findings section to contain either `(none)` or at least one non-empty item. Treat `none`/`n/a` variants as no gap. Add regression cases for each form above.

#### Risk / Guardrails

(none beyond the findings above; lower-severity items are listed as nits)

#### Optional Cleanup / Nit

- **Validator false rejections (anchored, cold-Claude).** `readLensSections` returns null on any repeated marker (`src/orchestrator/phases/code-review.ts:37`), and fenced content is parsed. A lens that echoes the return-format block before its real answer, or quotes it in a fenced snippet, is rejected twice and parks the phase. This is most likely when canon-ai reviews its own templates. A trailing comment on a signal line (`OVERALL_SIGNAL: changes_requested — see gaps`) is also rejected. The spec's Known Risks asks for tolerance here. Consider reading the last complete block instead of rejecting duplicates; the Finding 2 fix touches the same code.
- **Recovery skill TOC (anchored).** `.agents/skills/canon-pipeline/recovery.md` `## Contents` does not list the two new sections, "Code review parked before synthesis (orchestrator lens failure)" and "Code review bookkeeping retry could not resume".
- **Self-Check omission (anchored).** The Test integrity row does not mention `tests/red-first-evidence-template.test.ts`, which the diff changes behaviorally (charter path and carry-mode assertions). Add it to the next Iteration's Self-Check.
- **SessionStart context in cold-Claude (cold-Codex P2, downgraded).** As a top-level session, cold-Claude runs canon-ai's own `.claude/settings.json` SessionStart hook (`canon task list`), so it sees task IDs, titles and phases. AC-2 constrains the prompt text, which holds. Canon does not scaffold that hook for adopters, and titles are not spec, AC or handoff content. It is a dogfood-only, low-impact leak; an env guard in the hook or a lens launch flag would remove it.
- **`die()` after lenses spawn (anchored, cold-Claude).** `runColdCodexReview` calls `die()` on an invalid effort (`src/orchestrator/agents/codex.ts:217-229`). It can now fire after the two Claude lens children are spawned, and `die()` does not kill registered children. Codex effort comes from validated policy, so this is unreachable in practice.
- **Message attribution (anchored).** `stopIncompletePhase` prefixes the AC-10 message with "Claude reported:" (`src/orchestrator/main.ts:4617-4618`), which attributes canon's re-run advice to Claude.
- **Double-wrapped cold-Gemini message (cold-Claude).** `runNamedLens` prefixes "The cold-Gemini code-review lens failed." to a reason that already names cold-Gemini.
- **Oversized-prompt park (anchored, cold-Claude).** Per-member artifacts and round records are written before the foreman's by-path size check (`src/orchestrator/phases/code-review.ts:637-666`), so that park leaves records behind. The by-path size could be checked first. The park reuses `parkAgentSessionFailure`'s "raise `CLAUDE_BUDGET`" hint, which is spec-accepted (Non-Goals) but misleading for a deterministic overflow. On delta rounds the foreman inlines both a 50,000-byte-capped full diff and a capped delta diff. The 400-line delta threshold keeps this under budget in normal use, but very long lines, such as bundled `dist/` output, could approach it.
- **Dry-run wording (anchored).** `.agents/skills/canon-pipeline/SKILL.md:15` still says "orchestrator-run cold lenses resolve separately". Cold-Claude resolves through the `code_review` row like the foreman; the diff changed the parallel wording to "external cold lens" elsewhere. The file is outside Affected Files, so fix it or record a Blocker.
- **Interleaved output (cold-Claude).** Concurrent lenses stream live output to the same terminal, so the run log is hard to attribute per lens. Cosmetic.

#### Spec Gaps

(none)

### Dismissed Cold Findings

- Dismissed (cold-Codex): "Finish updating the lens contract in QA before shipping" (stale `docs/architecture.md`, `docs/product-context.md`, `docs/codebase-map.md`, `docs/patterns.md`). The spec's Docs Impact assigns exactly these files to QA, and the handoff records them as a `[scope]` Blocker. This is not an implementation defect in this phase; QA must pick them up.
- Dismissed (cold-Claude): `fixUpReviewArtifactRefs` resumes the reviewer without `freshOnResumeMiss: false` (`src/orchestrator/main.ts:631-634`). The behavior predates this task. Spec Decision 5 limits the no-fallback change to the bookkeeping retry ("Other phases keep today's fresh-session fallback"). The fix-up's `checkVerdicts` guard stops the run if a fresh session changes the checked verdict.
- Dismissed (cold-Claude): up to 5× `CLAUDE_BUDGET` per round, and surviving lenses run to completion after another fails. The spec's Known Risk "Higher nominal Claude budget ceiling" and the per-invocation budget Judgment Call accept the cost. The one retry is spec-mandated (Decision 3), and the wait-for-all is the chosen orphan-avoidance design.
- Dismissed (cold-Claude): `CODE_REVIEW_COLD_BACKENDS` duplicates `RUNS_COLD_LENS` / `cold_reviewer`. AC-4 mandates the literal table and keeping `providerRunsColdLens`, and both are pinned by literal tests.
- Dismissed (cold-Claude): Codex/agy `headlessMode: 'lens'` is dead production surface. Spec Decision 2 makes it explicitly forward-looking for the next task, verified by direct unit tests.
- Dismissed (cold-Claude): adopters keep stale `.claude/agents/code-review-*.md` after upgrade. This is a named Non-Goal and Known Risk.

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

## Round 2 — verifying iteration 1's response to round 1

**Scope:** Full — base `main` — reason: delicate

Lens inputs: anchored Claude lens and cold-Claude lens (foreman-spawned sub-agents, as the installed canon release still does), plus the orchestrator's cold-Codex findings. The handoff section answering round 1 is headed "Iteration 2 — addressing review round 1"; this round treats it as the iteration-1 response.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: the latest re-run table has no `Fail` rows, and every required check ran. The anchored lens independently re-ran type-check, lint, sync-templates check, docs-refs check and four focused test files (222 pass). It did not re-run full `npm test` or the build; those rest on the handoff. Red-first: the AC-10 baseline row (against `23836e0`) and the iteration AC-6 row (against `f06434b`) are consistent with their mechanisms. Self-Check: the iteration rows are the effective record for all three checks, and the diff does not contradict them. The dry-run wording hit is recorded as an iteration `[scope]` Blocker. **Stage 1: Pass.**

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met (unchanged from round 1) | Charters bundled; retired agent files gone; `tests/red-first-evidence-template.test.ts` passes. |
| AC-2 | Met (unchanged) | Task-excluded cold diff; git-backed decisions-hunk test. |
| AC-3 | Met (unchanged) | Lens framing, `coldReview` rejection cases, metric rows. |
| AC-4 | Met (unchanged) | Literal backend table and tests. |
| AC-5 | Met | Dispatch and deferred writes unchanged; the interactive carry test now retries a bare Stage 2 return. |
| AC-6 | Partial | Required test rows are present and bare sections are now rejected, but the new `lensFindingsState` misclassifies empty-form variants and prose (Finding 1). |
| AC-7 | Met (unchanged) | Synthesis-only foreman; 12 goldens. |
| AC-8 | Met | `README.md:310` now states that the lenses run headless with `--dangerously-skip-permissions` under `--interactive`, matching `src/orchestrator/agents/claude.ts:166` and `docs/pipeline-orchestrator.md:600`. |
| AC-9 | Met | Re-run table all Pass; partial independent re-run (above). |
| AC-10 | Met (unchanged) | `src/orchestrator/main.ts` untouched this iteration. |
| AC-11 | Met | Round 1 TOC nit fixed in all four recovery copies. |
| AC-12 | Met (unchanged) | Byte budget on real argv; by-path fallback. |

### Verifying Round 1 findings

- _correctness bug 1:_ "README trust model contradicted under `--interactive`" → addressed (`README.md:310`; AC-8 Met) ✓
- _correctness bug 2:_ "validators accept non-charter returns" → partly addressed. Every form round 1 cited is now rejected: bare `COLD_FINDINGS:` / `STAGE_2_FINDINGS:`, `None.` / `N/A` gaps, and cold `(none)` + `changes_requested`. The new classifier introduces false rejections and still accepts some incomplete forms (Finding 1).
- _nits:_ recovery TOC ✓; Self-Check omission ✓; dry-run wording → recorded as Blocker; the rest remain optional and open.

### Stage 2 — Findings

#### Correctness Bugs

1. **`code-bug` — `lensFindingsState` misclassifies empty forms and prose.** Flagged by 3 lenses: anchored (three findings), cold-Claude, and cold-Codex (two P2s). Confirmed by a foreman probe against `src/orchestrator/phases/code-review.ts:47-55`:
   - **New false rejections (regression from this iteration).** Only the exact `(none)` counts as empty. Any other none-variant normalizes to `none`, is excluded from "listed", and makes the section `invalid`. Probe: `COLD_FINDINGS: None.` + `approve` → invalid; `STAGE_2_FINDINGS: none` after a pass → invalid; `(none).` also fails. All of these passed before this iteration. A lens that writes `None.` twice parks the whole bundle, and the park message points at budget, auth or network, so a re-run can fail the same way. The spec's Known Risks asks for tolerance of clean empty forms.
   - **Incomplete returns still accepted.** Any item with a letter counts as a listed finding. Probe: `COLD_FINDINGS: Review incomplete: unable to inspect the diff.` + `approve` → valid; `COLD_FINDINGS: No findings` + `changes_requested` → valid. The second contradicts the rule this iteration added to `docs/pipeline-orchestrator.md:608` ("a cold-Claude changes-requested return requires a finding"). On `STAGE_1: fail`, `STAGE_1_GAPS: No gaps found` and `` STAGE_1_GAPS: `(none)` `` count as real gaps (probe: valid).

   Required fix: one shared classifier with three outcomes. To converge rather than ping-pong:
   - Normalize each item by stripping list markers, backticks, bold/italic markers, surrounding parentheses and trailing punctuation.
   - Classify a section as **empty** when every item is an empty form: at least `none`, `n/a`, `not applicable`, `no findings`, `no gaps`, `none found`.
   - In findings sections (`STAGE_2_FINDINGS`, `COLD_FINDINGS`), count a section as **listed** when at least one item starts with a charter `[category]` tag. Continuation prose lines may follow it. Otherwise the section is **invalid**.
   - On `STAGE_1_GAPS` (free-form bullets in the charter), a gap is any item that is not an empty form.
   - On `approve`, accept empty or listed. A cold `changes_requested` requires listed.
   - Add regression cases for each probe form above, both directions.

#### Risk / Guardrails

(none blocking)

#### Optional Cleanup / Nit

- **AC-table empty row (cold-Codex P2, downgraded; anchored).** `| AC-1 | | |` counts as a data row. This matches the spec's literal data-row definition and the Judgment Call's "smallest check", so it is not an AC gap. Requiring a non-empty status cell is cheap if you are already in this code.
- **Invalid-return diagnostics (anchored).** The park reason is the same for every validation failure, and the rejected text is not kept. Logging which check failed, or saving the last rejected return, would make false rejections diagnosable.
- **Signal consistency (anchored).** The anchored validator accepts `STAGE_1: pass` + `STAGE_2_FINDINGS: (none)` + `OVERALL_SIGNAL: changes_requested`, which the cold validator rejects. It also does not check `STAGE_1_GAPS` on a pass.
- **Cold template marker instruction (cold-Claude).** `src/orchestrator/prompts/templates/code-review-cold.md` lacks the anchored template's "Start each marker on its own line without bold formatting". Bold cold markers fail validation twice and park.
- **`runNamedLens` wraps programming errors (cold-Claude).** A `TypeError` or a backend precondition error is converted into an `AgentSessionError` park with a "fix auth/budget/network" hint. Spec Decision 3 parks on `AgentSessionError` and on `!success` returns; letting other errors propagate would avoid hiding bugs.
- **README lead (anchored).** The removed sentence "Everything below describes the default headless runs" scoped the bullets under `README.md:310`. Consider restoring a scoping clause.
- **Carried from round 1, still optional:** duplicate-marker and trailing-comment rejection; dogfood-only SessionStart context in cold-Claude; Codex `die()` after the Claude lenses spawn (flagged again by cold-Claude); "Claude reported:" attribution; doubled cold-Gemini/Codex reason text; oversized-prompt park after artifact writes and its misleading hint; interleaved lens output.

#### Spec Gaps

(none)

### Dismissed Cold Findings

- Dismissed (cold-Codex): "Resolve lens artifact paths from the active task directory" (`CANON_TASKS_DIR_OVERRIDE`). `src/orchestrator/state.ts:288` documents the override as the test-harness escape hatch, not an operator setting for `canon run`. Every phase prompt already cites relative `tasks/<id>/` paths (anchored lens confirms the pattern predates this task). With the override unset, `taskDirFor()` resolves to the worktree's `tasks/<id>`, which is what the prompts name.
- Dismissed (cold-Codex), and Dismissed (cold-Claude): stale `docs/architecture.md:79`, `docs/architecture.md:175`, `docs/product-context.md:38`, `docs/codebase-map.md:187`. Two lenses agree on this. The explicit spec evidence for dismissing it in this phase: spec §"Docs Impact" (`tasks/orchestrator-code-review-lenses/spec.md:197-204`) lists exactly these files and states "QA checks and updates these protected docs", and the handoff records them as a `[scope]` Blocker. QA must update them before ship.
- Dismissed (cold-Claude): non-carry `STAGE_1: fail` with `STAGE_2_FINDINGS: (none)` rejected. AC-6 mandates it: "rejects `STAGE_2_FINDINGS:` when `carryTestGaps` is `false`", and the anchored charter says to omit Stage 2 findings on a failed Stage 1.
- Dismissed (cold-Claude): `allSettled` spends Claude budget after a Codex failure and discards successful returns on a park. This is the spec's chosen design (Judgment Call "Parallel execution and failure priority"; Known Risk "Orphaned parallel subprocesses on failure") with deferred writes (Decision 3).
- Dismissed (cold-Claude): fake lens CLI not logged in the shared invocation log (`tests/run-task-safety-helpers.ts:252`). The handoff states that lens calls have their own log, and lens launch is asserted directly in `tests/run-task-code-review.test.ts` and the provider synthesis tests. Lenses running alongside a Codex failure is the spec-intended parallel behavior, not a regression the log hides.
- Dismissed (cold-Claude): stale adopter `.claude/agents/code-review-*.md` after upgrade. This is a named Non-Goal and Known Risk.
- Dismissed (cold-Claude): `fixUpReviewArtifactRefs` keeps the fresh fallback. Same reason as round 1: spec Decision 5 scope, and the `checkVerdicts` guard.
- Dismissed (cold-Claude): Codex/agy `headlessMode: 'lens'` unused in production. Spec Decision 2 makes it forward-looking and tested.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

## Round 3 — verifying iteration 2's response to round 2

**Scope:** Full — base `main` — reason: delicate

Lens inputs: anchored Claude lens and cold-Claude lens (foreman-spawned sub-agents on the installed release), plus the orchestrator's cold-Codex findings. The handoff section answering round 2 is headed "Iteration 3 — addressing review round 2". Round 3 discipline applies: only `correctness bug` and `spec gap` findings drive this verdict, and nits are recorded as non-blocking.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: the latest re-run table has no `Fail` rows, and every required check ran. The anchored lens re-ran type-check, lint, sync-templates check, docs-refs check and `tests/run-task-code-review.test.ts` (100/100). It did not re-run the full `npm test` or the build. Red-first: the AC-10 baseline row and the AC-6 rows against `f06434b` and `be194cf` match their mechanisms; the anchored lens confirmed the `be194cf` row by probe. Self-Check: the iteration 3 rows are the effective record and are not contradicted. **Stage 1: Pass.**

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met (unchanged from round 2) | Bundled charters; retired agent files removed. |
| AC-2 | Met (unchanged) | Task-excluded cold diff; git-backed test. |
| AC-3 | Met (unchanged) | Lens framing, rejection cases, metric rows. |
| AC-4 | Met (unchanged) | Literal backend table. |
| AC-5 | Met | Dispatch and deferred writes unchanged; the tagged oversized fixtures still reach the by-path path. |
| AC-6 | Partial | Round 2's probe forms are fixed and tested in both directions. The carry-mode branch now rejects a form AC-6 and the foreman contract treat as valid (Finding 1). |
| AC-7 | Met (unchanged) | No golden changes this iteration. The foreman line cited in Finding 1 is unchanged text. |
| AC-8 | Met (unchanged) | |
| AC-9 | Met | Re-run table all Pass; partial independent re-run. |
| AC-10 | Met (unchanged) | |
| AC-11 | Met (unchanged) | Operator guide mirror identical. |
| AC-12 | Met (unchanged) | |

### Verifying Round 2 findings

- _correctness bug:_ "`lensFindingsState` misclassifies empty forms and prose" → addressed ✓. `None.`, `none`, `(none).` and `` `(none)` `` are accepted. Untagged prose and `No findings` with `changes_requested` are rejected. `No gaps found` and a backticked `(none)` gap are rejected. Tagged findings with continuation lines are accepted (anchored-lens probes plus the new tests at `tests/run-task-code-review.test.ts:2390-2437`).

### Stage 2 — Findings

#### Correctness Bugs

1. **`code-bug` — carry mode rejects an explicit "Stage 2 did not run" return that the foreman contract declares valid.** Flagged by 3 lenses (anchored, cold-Claude, cold-Codex P2). This is a regression from iteration 3's tag requirement; round 2's classifier recipe did not carve out this case. With `carryTestGaps: true`, `STAGE_1: fail` with a real gap and `OVERALL_SIGNAL: changes_requested`, a `STAGE_2_FINDINGS:` section reading `Stage 2 did not run` or `Not run (Stage 1 failed)` is now invalid (`src/orchestrator/phases/code-review.ts:77-78`). The anchored lens probed it: false now, true at `be194cf`.
   - **Where the form is declared valid:** the foreman template in this diff still says so in two places, the carry validity paragraph ("A failed Stage 1 whose return omits `STAGE_2_FINDINGS`, or says Stage 2 was not run, is valid but means Stage 2 did not run") and the carry verdict rule (`src/orchestrator/prompts/templates/code-review-foreman.md:176`). AC-6 says carry mode "allows but does not require `STAGE_2_FINDINGS:` … matching today's carry rule", and spec Problem marks carry mode "correct as-is; preserved".
   - **Failure:** a carry-mode anchored lens that reports it skipped Stage 2 is retried. If it repeats the form, the bundle parks with the generic infrastructure hint, and the foreman's documented handling (withhold approval, keep the Stage 1 gaps as code-bugs) is never reached.
   - **Fix:** in the carry `STAGE_1: fail` branch only, accept a Stage 2 section that states Stage 2 did not run, as a third outcome distinct from a clean `(none)`, so the foreman still treats it as "Stage 2 did not run". Alternatively, drop both foreman clauses and state the rule in the carry charter; either way the gate and the foreman contract must agree. Add carry-mode tests for the not-run statement and for a tagged non-empty Stage 2 after a failed Stage 1; the anchored lens notes neither is covered. Block mode stays as AC-6 requires (see dismissals).

#### Spec Gaps

(none)

#### Non-blocking (recorded; not driving the verdict)

- **Validator tolerance residue (anchored, cold-Claude, cold-Codex P2).**
  - A bare tag with no text (`- [correctness bug]`) counts as a finding.
  - Empty wordings outside the list (`None identified`, `No findings — diff looks correct`) are rejected.
  - Placeholder or denial Stage 1 gaps (`TBD`, `No Stage 1 gaps.`) count as real gaps.
  - Cold tags outside the fixed list (`[data loss]`) are rejected.
  - Bold or punctuated cold signals (`**approve**`, `approve.`) are rejected.
  - Repeated markers, including markers inside fenced quotes, are rejected.
  
  Each is a low-likelihood retry or park, or a contentless item the foreman can dismiss. Requiring non-space text after the tag is a one-line change if you are already editing the classifier for Finding 1.
- **Partial Claude text as lens evidence (cold-Codex P2, anchored and cold-Claude low).** When Claude ends with no final `result` text, `runClaude` falls back to the joined assistant text (`src/orchestrator/agents/claude.ts:259-263`), and `coldReview` returns `success: true` (`src/orchestrator/agents/claude.ts:379`). That fallback predates this task and covers every Claude phase. The validator rejects most partial text, because drafts produce duplicate markers or lack markers entirely. A lens-specific "final result required" check is a reasonable follow-up.
- **Codex `die()` after Claude lenses spawn (cold-Claude, third round).** It is now also reachable through `requireCodexSection` on a malformed mid-run config edit. The orphaned lens sessions stay bounded by budget. Resolving the Codex config before launching the lenses would close it.
- **Park diagnostics (anchored, citing `docs/patterns.md` §"Validation Gate Discipline").** The invalid-return reason ("returned an invalid or empty response twice") is distinct from session failures, and the shared park hint is a spec Non-Goal (`parkAgentSessionFailure` unchanged). Keeping the last rejected text would make it easier to diagnose false rejections.
- Carried from earlier rounds: anchored/cold signal inconsistencies, prose between sections, dropped secondary failures, and the cold template's missing "no bold markers" line.

### Dismissed Cold Findings

- Dismissed (cold-Codex), and Dismissed (cold-Claude): `| AC-1 | | |` or the template placeholder row counts as an AC data row. Both cold lenses agree, so here is the explicit spec evidence: AC-6 defines a data row as "a table row other than the header and the `|---|` separator", and the Judgment Call "Anchored compliance-evidence check" chose "a row count [as] the smallest check … without parsing AC IDs".
- Dismissed (cold-Codex), and Dismissed (cold-Claude): stale `docs/architecture.md:79`, `docs/product-context.md:38`, `docs/codebase-map.md:187`. Spec §"Docs Impact" (`tasks/orchestrator-code-review-lenses/spec.md:197-204`) assigns exactly these files to QA, and they are recorded as a `[scope]` Blocker. QA must update them.
- Dismissed (cold-Codex): historical links in `docs/harness-audit-2026-06.md` and `docs/BACKLOG.md` resolve to files that no longer exist. AC-1 / Decision 1 prescribe the markdown-link form for these deleted paths so `docs-refs-check` passes. The targets are deliberately removed history, and commit-pinned links are a wording preference.
- Dismissed (cold-Claude): non-carry `STAGE_1: fail` with any `STAGE_2_FINDINGS:` (including "Not run") rejected. AC-6 explicitly "rejects `STAGE_2_FINDINGS:` when `carryTestGaps` is `false`", and the anchored charter says to omit Stage 2 findings on a failed Stage 1.
- Dismissed (cold-Claude): no sanctioned stop for a foreman that finds a by-path file empty. Spec Decision 4 deliberately removed the foreman's blocked path (Judgment Call "Foreman's `code_review blocked` path"). The files are written immediately before the foreman launches, and `stopForReviewerBlock` remains the fail-safe.
- Dismissed (cold-Claude): headless permission-skipped lenses under `--interactive`. Spec Decision 4 / AC-5 require it, and round 1's README fix documents it at `README.md:310`.
- Dismissed (cold-Claude): `CODE_REVIEW_COLD_BACKENDS` duplication, stale adopter agent files, secondary failures dropped, no cancellation of in-flight lenses. Same spec evidence as rounds 1–2: AC-4, the Non-Goals and Known Risks, and the Judgment Call "Parallel execution and failure priority".

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

## Round 4 — verifying iteration 3's response to round 3

**Scope:** Full — base `main` — reason: delicate

Lens inputs: anchored Claude lens and cold-Claude lens (foreman-spawned sub-agents on the installed release), plus the orchestrator's cold-Codex findings. The handoff section answering round 3 is headed "Iteration 4 — addressing review round 3". Round 4 discipline applies: only `correctness bug` and `spec gap` findings drive the verdict.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: the latest re-run table has no `Fail` rows. The anchored lens independently re-ran lint, type-check, sync-templates check, docs-refs check and full `npm test` (2,764 tests: 2,763 pass, 0 fail, 1 skipped). It also built into `/tmp`: `dist/cli/index.js` is identical, and `dist/orchestrator/run-task.js` differs only in an esbuild `node_modules` path comment. Cold-Claude made the same `dist/` observation. Red-first: the anchored lens ran the `23bb41f` validator against the three new skip forms, and all were rejected; they are accepted now in carry mode and still rejected in block mode, which matches the iteration row. Self-Check: the iteration 4 rows are effective and not contradicted. A restatement re-search for "did not run" / "Not run" finds only `docs/decisions.md:101` and `.canon/templates/review.md:45`, which describe `review.md` marking, not lens returns. **Stage 1: Pass.**

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Only `spec-review-lens.md` remains under `.claude/agents/` and its mirror; one carry sentence was added to the bundled anchored charter. |
| AC-2 | Met (unchanged from round 3) | |
| AC-3 | Met (unchanged) | Full suite green. |
| AC-4 | Met (unchanged) | |
| AC-5 | Met | Dispatch and deferred writes untouched; the carry fixture checks that the persisted `review-anchored.md` bytes equal the forwarded skip return. |
| AC-6 | Met | Carry `STAGE_1: fail` accepts a standalone Stage 2 skip line as a distinct outcome (`src/orchestrator/phases/code-review.ts:63-68`, `:86-88`); block mode still rejects any `STAGE_2_FINDINGS:` after a failed Stage 1; every AC-6 validator case passes. |
| AC-7 | Met | No spawn or blocked references; no golden changes this round. |
| AC-8 | Met (unchanged) | |
| AC-9 | Met | Independently re-run; see above. |
| AC-10 | Met (unchanged) | |
| AC-11 | Met | Operator guide and mirror identical. |
| AC-12 | Met (unchanged) | |

### Verifying Round 3 findings

- _correctness bug:_ "carry mode rejects an explicit 'Stage 2 did not run' return the foreman contract declares valid" → addressed ✓. The validator now accepts the explicit not-run statement in carry mode only. The foreman rule (`src/orchestrator/prompts/templates/code-review-foreman.md:176`), the anchored charter's canonical form (`src/orchestrator/prompts/templates/code-review-anchored.md:65`), and `docs/pipeline-orchestrator.md:608` (plus its mirror) now agree. Tests cover the skip forms, a tagged finding after a failed Stage 1, rejection in block mode and on a pass, and retry forwarding. The anchored lens confirmed these tests fail against `23bb41f`.

### Stage 2 — Findings

#### Correctness Bugs

(none)

#### Spec Gaps

(none)

#### Non-blocking (recorded for follow-up; not driving the verdict)

- **Skip-form drift guard (anchored, citing the `docs/patterns.md` multi-surface canonical-text rule).** No test links the charter's canonical `Stage 2 did not run` sentence to `STAGE_2_NOT_RUN` (`src/orchestrator/phases/code-review.ts:32`). If the charter wording changes, carry lenses would park while tests stay green. A one-test fix: render the carry anchored prompt, extract the backticked form, and assert the validator accepts it.
- **`CLAUDE_BUDGET` env-table wording (cold-Codex P2).** `docs/pipeline-orchestrator.md:371` (and its mirror) still says "Max spend per Claude phase". The Budget Matrix paragraph this task updated states the `code_review` curve applies separately to each lens and the foreman, so the env row understates the round ceiling. QA can align it with the protected-doc updates below.
- **Validator tolerance residue (all three lenses, carried).**
  - Narrow skip phrasings (`Stage 2 not run`, `… because Stage 1 failed`) are rejected.
  - A skip line plus a tagged finding is accepted.
  - A bare tag counts as a finding.
  - Cold tags outside the fixed list (`[data loss]`) and bold or annotated cold signals are rejected; the cold template lacks the "no bold markers" line.
  - Repeated or fenced markers are rejected.
  - Each costs at most a retry and a recoverable park, or the foreman dismisses a contentless item.
- **Carried operational items:**
  - Partial Claude text can become lens evidence; the fallback predates this task.
  - Codex `die()` can fire after the Claude lenses spawn.
  - A format or oversize park prints the generic infrastructure hint, which is a spec Non-Goal.
  - Artifacts are written before the foreman size check.
  - Non-session errors are wrapped into a park.
  - Only one failure is reported when several lenses fail.
  - Lens output interleaves in the run log.
  - The SessionStart task-list context reaches cold-Claude, in this repo only.
  - `CANON_TASKS_DIR_OVERRIDE` path mismatch; the override is a test-harness escape hatch.
  - Unquoted ranges in lens retrieval commands, the same unquoted pattern the foreman template already uses.

### QA must carry

- Update `docs/architecture.md:79`, `docs/product-context.md:38`, `docs/codebase-map.md:187` and `docs/patterns.md:148` to orchestrator dispatch, the bundled charters and task exclusion in every provider (spec §"Docs Impact"; flagged again by cold-Codex and cold-Claude). Also fix the `CLAUDE_BUDGET` row noted above and the dry-run wording in `.agents/skills/canon-pipeline/SKILL.md` that the iteration 2 handoff records as a Blocker.

### Dismissed Cold Findings

- Dismissed (cold-Claude): block mode rejects `STAGE_1: fail` with any `STAGE_2_FINDINGS:` section, including `(none)` or a not-run line. AC-6 explicitly "rejects `STAGE_2_FINDINGS:` when `carryTestGaps` is `false`", and the anchored charter says to omit Stage 2 findings on a failed Stage 1. A one-retry-then-park consequence is a residual risk of that spec rule, not an implementation defect. A human could relax it with an amendment.
- Dismissed (cold-Claude): the `claude`-provider spec_review bookkeeping retry still falls back to a fresh session on a resume miss. This is a named Non-Goal: "No change to the resume-miss fresh-session fallback for any phase other than the `code_review` bookkeeping retry".
- Dismissed (cold-Codex): unquoted range in the cold lens retrieval command. The foreman and lens prompts already interpolate ranges unquoted, and the round-1 foreman template did too. The only failing input is a branch name containing shell metacharacters, and the lens is an agent that can quote when needed. This is a pre-existing pattern, not introduced here.
- Dismissed (cold-Codex), and Dismissed (cold-Claude): `CANON_TASKS_DIR_OVERRIDE` path mismatch. `src/orchestrator/state.ts:288` documents the override as the test-harness escape hatch; every phase prompt uses relative `tasks/<id>/` paths.
- Dismissed (cold-Codex), and Dismissed (cold-Claude): `| AC-1 | | |` counts as an AC row, and the stale protected docs. Same spec evidence as round 3: AC-6's data-row definition and the "Anchored compliance-evidence check" Judgment Call, and spec §"Docs Impact", which assigns those docs to QA (carried above).
- Dismissed (cold-Codex): SessionStart context in cold-Claude. AC-2 constrains the prompt text, which holds. The hook is canon-ai's own `.claude/settings.json`, not scaffolded for adopters, and it exposes task titles, not spec, AC or handoff content. Kept as a non-blocking item above.
- Dismissed (cold-Claude): `docs/BACKLOG.md` links to deleted agent files. AC-1 prescribes the markdown-link form for these deleted paths.
- Dismissed (cold-Claude): metrics label reuse, dead `headlessMode` threading, stale adopter agent files, headless lenses under `--interactive`. The spec evidence is unchanged from earlier rounds: Decision 2 (metric labels; forward-looking lens mode), the Non-Goals and Known Risks, and Decision 4 / AC-5 with the `README.md:310` disclosure.

### Verdict for this round

- [ ] Approved
- [x] Approved with nits
- [ ] Changes requested
- [ ] Spec gap
