# Spec: trim-phase-prompt-method-text — Trim method-only text from the implement, QA and foreman prompts

> Written by: Claude | Review by: spec reviewer
> Status: draft

## Problem

The three largest per-phase prompt templates — `src/orchestrator/prompts/templates/implement.md` (~1,400 words), `src/orchestrator/prompts/templates/qa.md` (~2,000) and `src/orchestrator/prompts/templates/code-review-foreman.md` (~2,400) — carry instructions that tell a frontier model *how* to do work it already does well, or that restate a contract held elsewhere. Most of these blocks arrived wholesale when the `relocate-rules-to-prompts` task moved the old `AGENTS.md` rules into the phase prompts; they were relocated, not re-evaluated.

External evidence (an independent benchmark of a process-enforcing coding-agent plugin, Dec 2026) found that prescriptive "how" scaffolding lowered solve rates for frontier models while raising cost, and that goal- and contract-focused instructions age better as models improve. `docs/decisions.md` §"Guardrail prompts carry an implicit model-strength calibration (2026-07)" already asks canon to re-check prompt calibration against stronger models. This task applies that lens to the method text in these three templates, keeping every contract a parser, gate or reviewer depends on.

An audit classified each instruction as **contract** (a parser, gate or reviewer depends on it), **goal** (what good looks like) or **method** (how to do it). The method-only or redundant blocks are:

**`implement.md`**
- *Safe-First Rules* (3 rules). Rules 1–2 (app reloads, replacing local state, dismissing user work) are product-specific predicates inherited from the project canon was extracted from and are unmeetable in most adopter repos. Rule 3 ("prefer shared types") is general coding advice.
- *Lint & Type Safety Policy* rule 2 (`any` → `unknown`): TypeScript-specific method advice. Rule 1 (justify every suppression) is reviewable and stays.
- *Parsing Structured Input*: a narrow parser method. Its bug class is covered more concretely by `docs/lessons-learned.md` (classify tables by position/header, pin each layout in a test) and `docs/patterns.md` §"Read a CLI's option grammar before parsing or matching its argv"; the lessons buffer already tracks a parse-and-rewrite candidate for promotion.
- The inline change-type → check-category validation matrix. The spec author already selects checks from the identical matrix in `.canon/templates/spec.md` "Validation Required", and the handoff gate reads the spec's checked rows, not the matrix.
- The *Test flakiness* paragraph is wordier than its contract (the `Fail – unrelated` label, which `src/orchestrator/validation.ts` and the code_review pre-flight read).

**`qa.md`**
- The "⚠️ CRITICAL: Use the `Write` tool" warning and the "use the Bash tool — do not just output the command as text" line are long-form guards. Unattended QA runs already get `CLAUDE_HEADLESS` ("The phase is complete only when its artifact is written and its phase command … has run"; `src/orchestrator/agents/claude.ts:145`), the qa phase gate rejects a missing or template-only `done.md` (`checkPhaseGate` / `isDoneMdTemplate()` in `src/orchestrator/validation.ts`), and single-task QA salvages streamed content (`src/orchestrator/phases/qa.ts`). (`PHASE_ARTIFACT_COMPLETION` does not apply: it is prepended only for the implementer and spec_reviewer roles, `src/orchestrator/agents/claude.ts:327`.)
- *Canon release rules (non-negotiable)*: rule 1 (agents don't bump or land changelog edits) is already covered for QA by the same step's "changelog **entry text only**" instruction and "The human finalizes the changelog entry." line; rule 2 repeats the line above it; rule 3 (separate changelog/bump commit) governs the release step, not QA. Rule 4 (raise an unflagged breaking change) is a QA goal and stays.
- *Handoff Validation pre-merge checklist* (5 items), audited item by item: "Version correct" and "Changelog updated" are release-step outcomes QA cannot produce (QA proposes entry text only); "PR body current" and "Final CI/CD checks green" cannot be confirmed at QA time because the PR and final CI do not exist yet; "Final diff matches spec intent" is a check QA can make and is the only place the QA prompt asks for it. Outcome: delete the block and keep the last item as a one-line QA instruction (see Judgment Calls).
- *Output Format for Human*: a numbered list restating step 1 and the section headings of the `done.md` template, with two exceptions that must move into step 1 rather than be lost: the only literal `## Judgment Calls to Confirm` heading in the prompt (step 1 names it in bold only, and `tests/run-task-prompts.test.ts:1448-1449` requires the literal heading), and the only "product-level steps, not code" qualifier for How to Test.
- *Code is Canonical; Docs Reference Symbols*: only relevant when QA edits docs under Docs freshness.
- *Commit Ownership*: describes who commits what; QA commits nothing and cannot act on it.

**`code-review-foreman.md`**
- *Code-Review Rules of Thumb (Foreman)* (4 bullets): the baseline-diff rule repeats the scope base the prompt already injects; `git -C` is shell mechanics; the git-invariant rule concerns origin/PR state the foreman never checks (the anchored lens keeps its own copy). The fourth bullet (a bug class recurring round after round at ≥3 sites → require a shared helper) is an adjudication rule only the foreman can apply, because only it sees findings across rounds; it is not restated elsewhere and stays.

Every other block in the three templates is a contract or goal and stays (see Non-Goals).

**Correctness audit of preserved behaviors.** This is a refactor, so each behavior the task declares preserved is audited below (read in the current templates and the code that keys on it). Every outcome is *correct as-is*: none is changed, split out or kept as a quirk, so no preserved behavior needs its own AC beyond the verbatim-survival greps in AC-2, AC-8, AC-12 and AC-13.

| Preserved behavior | Template | Audit: correct today? | Outcome |
|---|---|---|---|
| Spec ACs are binding; plan is guidance | implement | Yes: matches the spec/plan hierarchy in `docs/decisions.md`; code_review checks ACs, not plan steps | correct as-is |
| Scope Discipline 1–3 (Affected Files cap, no new abstractions, no incidental dependency changes) | implement | Yes: code_review's scope-compliance check reads the same Affected Files cap; the Blockers escape hatch exists in the handoff template | correct as-is |
| Suppression rule (Lint & Type Safety rule 1) | implement | Yes: reviewable, no conflicting restatement (`docs/patterns.md` §"Lint & Type Safety Policy" is the same rule) | correct as-is |
| Grounding rule | implement | Yes: a goal (re-open changed files and verify the diff against the spec before handoff); names no mechanism that can go stale | correct as-is |
| Bug/Flake-Fix Red-First Checkpoint | implement | Yes: mirrors the spec template's red-first AC and the code_review check on it | correct as-is |
| Pre-handoff self-check (`{{#selfCheck}}`): test integrity, restatement sweep, sibling parity, `## Self-Check` table | implement | Yes: the handoff template and the gate read the `## Self-Check` rows named here; the block is gated by the `selfCheck` flag the renderer supplies | correct as-is |
| "Run ALL applicable validation checks" line, command-binding pointer and Pass/Fail recording | implement | Yes: ordering assertion at `tests/run-task-prompts.test.ts:512` keys on the phrase; the N/A clause is the one part reworded (AC-3, Judgment Calls), not preserved | correct as-is (phrase kept; N/A clause reworded deliberately) |
| `Fail – unrelated` label and the "no Fail results except unrelated-flake rows" handoff rule | implement | Yes: `src/orchestrator/validation.ts` and the code_review pre-flight read the label; only the flakiness paragraph's wording is trimmed (AC-4) | correct as-is |
| Citing files by full repo-root path | implement, qa, foreman | Yes: same rule in all three, matching `docs-refs-check` expectations | correct as-is |
| done.md step 1 contents, Judgment Calls to Confirm (`Author` rows) and Follow-ups table with category/Tracked rules and `None.` | qa | Yes: the done.md template and the follow-up parser accept exactly these categories and Tracked forms | correct as-is |
| Step 2 validation read: latest Validation Outcomes incl. re-run tables, `Acknowledged:` waiver, `deferred_by_spec` rows | qa | Yes: matches the handoff template and the human-review gate's waiver parsing | correct as-is |
| Step 3 Proposed Changelog = entry text only, no version or bump tier; human finalizes; "would a user notice" scope test | qa | Yes: consistent with `docs/decisions.md` §"Versioning and release policy" and the canon-changelog skill | correct as-is |
| Step 4 pr-body.md (single tasks only, PR template branch, Author-row notes, human-engineer voice, skipped for bundles) | qa | Yes: `--pr` reads the file; bundle PRs do not combine bodies | correct as-is |
| Lessons fragments, notes.md read, Buffer signal line | qa | Yes: `--ship` folds the fragment; the ~15-entry threshold matches the sweep skill | correct as-is |
| Quality Log (five cells) and Root Cause (six classes) | qa | Yes: the done.md template defines the same five cells and six classes, and `docs/task-quality-log.md` ingestion reads them | correct as-is |
| Docs freshness two-checkpoint, Docs drift (flag only) | qa | Yes: pinned by the Docs freshness test; the first-line parse constraint is why the Code is Canonical fold stays on one line | correct as-is |
| Release rule 4 (raise an unflagged breaking change) | qa | Yes: a QA goal; kept as a single instruction (AC-8) | correct as-is |
| Foreman protocol steps 1–5, lens inputs and spawn contracts, injected cold findings, Full-Send Scope Judgment (three outcomes and `## Amendment (full-send scope)` format) | foreman | Yes: the code_review phase parser reads `review.md`; the amendment format is read by the spec-gate checks | correct as-is |
| Adjudication (dedup, two reconciliation checks, altitude classification), verdict mapping and `review.md` format, Set Phase Verdict | foreman | Yes: verdict values match `status.json` `_verdict_values` and `docs/pipeline-orchestrator.md`; unchanged by this task | correct as-is |
| Shared-helper rule of thumb | foreman | Yes: only the foreman sees findings across rounds; no restatement elsewhere | correct as-is |

## Decision

Remove the method-only and redundant blocks listed in *Problem* from the three templates, shorten the two QA tool warnings to one clause each, and replace the implement prompt's inline validation matrix with a pointer to each spec's "Validation Required" section. Every parser and gate contract stays word-for-word where a test or gate keys on it. Update every place that restates the removed text or names these templates as its home, update the tests that pin the removed text, and regenerate the prompt goldens.

The rendered prompts are what change for agents: the implement, QA and code-review foreman prompts get shorter; no phase routing, gate, verdict, artifact format or CLI behavior changes.

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| QA Write/Bash tool warnings | Shorten each to one clause | Keep both verbatim, because QA runs on Haiku 5.5 (the weakest pipeline model) and stdout-streaming is a known failure with a salvage path | Haiku 5.5 is capable; the headless completion contract, the phase gate and the salvage path already backstop the failure | `Human` |
| implement.md validation matrix | Drop it; point at the spec's Validation Required | Keep a one-line fallback ("lint, type-check and unit tests always run") | The spec is the contract and the spec author picks checks from the same matrix; the gate reads the spec's checked rows | `Human` |
| Parsing Structured Input rule | Delete it | Move it to `docs/patterns.md` Known Pitfalls scoped to `src/orchestrator/validation.ts` | Its bug class is already covered by a concrete lesson and an argv pitfall; the residue is standard practice code review catches | `Human` |
| `any` → `unknown` rule delivery | Accept that it stops reaching every implementer: it remains in `docs/patterns.md` (injected only for tasks touching the row's key file) and in the adopter scaffold's patterns section; leave the Trigger Table row unchanged | Re-key the row to canon-ai's TypeScript sources so TS tasks get it (requires editing `tests/pitfalls.test.ts:700`) | It is method advice frontier implementers already follow (the premise of this task), and code review catches a stray `any`; re-keying would widen pitfall injection for most canon-ai tasks to restore one line | `Author` |
| Home of the "separate bump commit" rule | The canon-changelog skill (already states it at its "No decisions.md policy" paragraph); reword its Related bullet so it no longer says QA enforces it | Keep rule 3 in qa.md | QA never makes that commit; the release step that does already carries the rule, satisfying `docs/decisions.md` §"JIT rule delivery" | `Author` |
| Where "Code is Canonical" lands | One sentence, keeping the literal phrase `Code is Canonical`, on the first line of the Docs freshness bullet inside the `{{#docsEditable}}` branch only | Delete it outright | It guides the one docs edit QA makes, and does nothing in the branch where QA edits no docs; the Docs freshness test parses only that bullet's first line (default render has editable docs), so the fold stays on it without adding a backticked `docs/` path | `Author` |
| Pre-merge checklist | Delete the block; keep "confirm the final diff matches the spec's intent" as one QA instruction | Keep the whole checklist | Four items are release-step or post-PR outcomes QA cannot confirm (see *Problem*); the fifth is a real QA check | `Author` |
| Foreman shared-helper bullet | Keep it (the section shrinks to this one bullet); cut the other three | Cut all four bullets | It is a cross-round adjudication rule only the foreman can apply, with no other home; an archived review used it to decide a finding | `Author` |
| `tests/validation-matrix-sync.test.ts` | Delete it (and its `docs/codebase-map.md` row) | Retarget it to `.canon/templates/spec.md` vs its `templates/` mirror | With one copy of the matrix left, `npm run sync-templates:check` already enforces that byte-identity, and the AC-11 relocation test already pins the matrix row in `.canon/templates/spec.md` | `Author` |
| implement.md N/A clause | Reword to "record every applicable checked row as Pass or Fail; never mark one N/A", leaving predicate-gated skips to the committed-diff block | Keep "do not mark a required check N/A unless the spec explicitly removed it" verbatim | With the matrix gone, "required" means a checked row, which the spec cannot have removed; nothing keys on the old wording | `Author` |

## Non-Goals

- No change to the *Spec ACs are binding*, *Grounding rule*, *Scope Discipline*, *Bug/Flake-Fix Red-First Checkpoint* or *Pre-handoff self-check* blocks of `implement.md`. Whether those process steps help frontier implementers is an A/B question, not a cut.
- No change to qa.md's done.md steps 1–4 contracts other than the tool-warning shortening, the release-rules cut and the two items moved into step 1 from the Output Format list: Judgment Calls, Follow-ups (categories, Tracked values, `None.`), Human Verification Required, `Acknowledged:`, `deferred_by_spec`, Proposed Changelog (no version), pr-body.md, lessons fragments, Quality Log, Root Cause, Docs drift and Buffer signal all stay.
- No change to the foreman protocol (steps 1–5), lens inputs, Full-Send Scope Judgment, citation rules or verdict mapping, and no change to the kept shared-helper bullet's wording.
- No change to any other prompt template (`spec.md`, `spec-revision.md`, `spec-review.md`, `spec-review-reroute.md`, `plan.md`, `plan-reroute.md`, `implement-reroute.md`, `implement-revisions.md`), to `src/orchestrator/prompts/helpers.ts`, or to agent charters (`.claude/agents/`), including the anchored lens's own Rules of Thumb.
- No change to `.canon/templates/spec.md` (its matrix becomes the only copy) or to the adopter scaffold `templates/docs/patterns.md`.
- No model, effort, budget or routing changes.
- No relocation of the deleted rules into `docs/patterns.md` or any other doc (AC-19).

## Acceptance Criteria

**implement.md**

- [ ] AC-1: `src/orchestrator/prompts/templates/implement.md` no longer contains the Safe-First block, the `any`/`unknown` rule, the Parsing Structured Input block or the inline matrix. Verify: `grep -nE 'Safe-First|safer guarded|shared types|cell-by-cell|Parsing Structured Input|\bunknown\b|Change Type|Migration runner' src/orchestrator/prompts/templates/implement.md` returns no matches.
- [ ] AC-2: `implement.md` still contains, verbatim: `Suppressing a lint or type error is a last resort`, `No unauthorized new abstractions`, `No incidental dependency changes`, `Affected Files is the scope cap`, `Run ALL applicable validation checks` (an ordering assertion at `tests/run-task-prompts.test.ts:512` keys on it) and `Fail – unrelated` (en dash); the Red-First and `{{#selfCheck}}` blocks are byte-identical to before. Verify by grep for each phrase plus `git diff` showing no hunk inside those two blocks.
- [ ] AC-3: `implement.md` tells the implementer to run every applicable check marked `- [x]` in each spec's "Validation Required" section (applicable meaning not skipped by a predicate the committed-diff block evaluates), to record every applicable checked row as Pass or Fail and never mark one N/A, and still points at `docs/architecture.md` §Validation for the command bindings. The old clause is gone. Verify: `grep -n 'Validation Required' src/orchestrator/prompts/templates/implement.md` matches; `grep -n 'unless the spec explicitly removed it' src/orchestrator/prompts/templates/implement.md` returns no match.
- [ ] AC-4: The *Test flakiness* guidance keeps its contract: a failure outside Affected Files is not fixed, is recorded with test name, file and a repro hint under Blockers or as a `Fail – unrelated` Validation Outcomes row, and `Fail – unrelated` is valid only for files outside Affected Files. The paragraph is shorter than before (word count strictly lower). Verify by reading the paragraph and `wc -w` on before/after.
- [ ] AC-5: `promptImplementResume` in `src/orchestrator/prompts/index.ts` replaces the matrix "included below" reference with a pointer to each spec's "Validation Required" section. Verify: `grep -n 'included below' src/orchestrator/prompts/index.ts` returns no match, and the `promptImplementResume` body contains `Validation Required`.

**qa.md**

- [ ] AC-6: `src/orchestrator/prompts/templates/qa.md` no longer contains the long tool warnings, release rules 1–3, the pre-merge checklist, the Output Format list or Commit Ownership. Verify: `grep -nE 'CRITICAL|Content in your chat reply|Canon release rules|Agents do not bump versions|committed separately|Handoff Validation|pre-merge checklist|Output Format for Human|One-paragraph plain-English summary|Commit Ownership|do not just output the command' src/orchestrator/prompts/templates/qa.md` returns no matches.
- [ ] AC-7: `qa.md` still tells QA, in one clause each, to write `done.md` (and `pr-body.md`) with the Write tool rather than in its reply, and to run the phase commands with the Bash tool. Verify by reading the template.
- [ ] AC-8: `qa.md` keeps release rule 4 as a single instruction to raise any breaking change the spec did not flag before shipping, and keeps the existing instructions that Proposed Changelog is entry text only with no version number or bump tier and that the human finalizes it. Verify by reading the template.
- [ ] AC-9: Step 1 of `qa.md` names the section with the literal heading `## Judgment Calls to Confirm` and says How to Test uses product-level steps, not code. Verify: `grep -c '## Judgment Calls to Confirm' src/orchestrator/prompts/templates/qa.md` is at least 1, `grep -n 'product-level' src/orchestrator/prompts/templates/qa.md` matches inside step 1, and the existing test at `tests/run-task-prompts.test.ts:1448-1449` passes unchanged.
- [ ] AC-10: `qa.md` instructs QA to confirm the final diff matches the spec's intent and to list anything it could not confirm under Human Verification Required. Verify: `grep -n "spec's intent" src/orchestrator/prompts/templates/qa.md` matches.
- [ ] AC-11: The "Code is Canonical" guidance is one sentence containing the literal phrase `Code is Canonical`, on the first line of the `- **Docs freshness` bullet, inside the `{{#docsEditable}}` branch only. The existing Docs freshness test (`QA docs prompt renders configured matches, flag-only drift, empty sets, and diff failure` in `tests/run-task-prompts.test.ts`) passes unchanged, including its count of exactly 5 backticked `docs/` tokens. Verify: `grep -c 'Code is Canonical' src/orchestrator/prompts/templates/qa.md` is 1 and that line contains `{{#docsEditable}}`; the test passes without edits.
- [ ] AC-12: Every other qa.md gate contract survives verbatim: `## Follow-ups` with `| Category | Follow-up | Tracked |`, `Human Verification Required`, `Acknowledged:`, `deferred_by_spec`, `## Quality Log` and its five cell labels, `## Root Cause` and its six class names, `## Docs drift`, `Two-checkpoint`, and the Buffer signal line. Verify by grep for each phrase.

**code-review-foreman.md**

- [ ] AC-13: `src/orchestrator/prompts/templates/code-review-foreman.md` keeps only the shared-helper bullet of its Rules of Thumb, verbatim. Verify: `grep -nE 'git -C|infer one git invariant|task.s baseline' src/orchestrator/prompts/templates/code-review-foreman.md` returns no matches; `grep -n 'A cross-cutting invariant belongs in one shared helper' src/orchestrator/prompts/templates/code-review-foreman.md` matches. Everything from the role paragraph (`{{#crossFamily}}Your job is…`) onward is unchanged (`git diff` shows hunks only above it).

**Restatements**

- [ ] AC-14: No doc still claims the removed text lives in these templates, and each claim gets a true replacement: `docs/architecture.md` §Validation says the matrix lives in `.canon/templates/spec.md` "Validation Required" only; `README.md` says the category matrix ships in `.canon/templates/spec.md`, and that the implement prompt carries scope discipline, the suppression policy and the red-first and self-check steps (no longer "the universal implementation rules ship complete"); `docs/codebase-map.md`'s qa.md line no longer lists Handoff Validation, Release Rules or Commit Ownership, and its "Validation matrix sync" test row is removed. Verify: `grep -nE 'inlined in .implement\.md|matrix ships complete in .implement|rules ship complete in .implement|Handoff Validation, Release Rules|validation-matrix-sync' docs/architecture.md README.md docs/codebase-map.md` returns no matches.
- [ ] AC-15: `docs/patterns.md` §"Lint & Type Safety Policy" no longer says its canonical home is the implement prompt template; it states that this section is the canonical home and the implement prompt carries only the suppression rule. The Trigger Table row and the `**Lint suppression comments**` paragraph are unchanged, and `tests/pitfalls.test.ts` passes without edits. Verify: `grep -n 'Canonical home is the .implement. prompt' docs/patterns.md` returns no match; the test passes.
- [ ] AC-16: `.claude/skills/canon-changelog/SKILL.md`'s Related bullet no longer says the separate bump commit is enforced in QA; it says QA proposes entry text only and flags unflagged breaking changes, and that the separate bump commit is this skill's release step. `templates/.claude/skills/canon-changelog/SKILL.md` matches it. Verify: `grep -n 'enforced during canon.s QA phase' .claude/skills/canon-changelog/SKILL.md templates/.claude/skills/canon-changelog/SKILL.md` returns no match, and `npm run sync-templates:check` passes.

**Tests and build**

- [ ] AC-17: The AC-11 relocation test in `tests/run-task-prompts.test.ts` is updated: the assertions for removed phrases (`ship the safer guarded behavior first`, `Parse cell-by-cell with explicit rejection`, `Migration runner \+ manual review` in implement.md; `Agents do not bump versions`, `Handoff Validation`, `One-paragraph plain-English summary`, `Commit Ownership` in qa.md) become `doesNotMatch` assertions; the `Code is Canonical`, `Two-checkpoint` and other kept-phrase assertions stay `match`; the `.canon/templates/spec.md` `Migration runner + manual review` assertion stays. Verify: the test passes and its source shows the converted assertions.
- [ ] AC-18: `tests/validation-matrix-sync.test.ts` is deleted. Verify: the file does not exist, and `grep -rn 'validation-matrix-sync' tests docs scripts package.json` returns no match.
- [ ] AC-19: None of the deleted rules is relocated into a doc. Verify: `grep -nE 'safer guarded|cell-by-cell|Prefer shared types' docs/patterns.md docs/decisions.md docs/architecture.md` returns no matches.
- [ ] AC-20: `tests/run-task-prompts.golden.json` is regenerated with `UPDATE_GOLDENS=1`, and the regenerated diff touches only the implement, QA and code-review prompt keys (`promptImplement_fresh`, `gemini_implement`, `promptQa`, `promptQa_withTemplate`, `gemini_qa`, and the `promptCodeReview_*`, `claude_code_review_*` and `gemini_code_review_*` keys); every other key is byte-identical. Verify by inspecting `git diff tests/run-task-prompts.golden.json`.
- [ ] AC-21: `dist/orchestrator/run-task.js` is rebuilt and committed, and a fresh `npm run build` leaves `git diff --exit-code -- dist/` clean.

## Design

### Affected Files

| File | Change |
|---|---|
| `src/orchestrator/prompts/templates/implement.md` | Delete Safe-First, `any` rule, Parsing block and matrix; add the Validation Required pointer; tighten the flake paragraph |
| `src/orchestrator/prompts/templates/qa.md` | Shorten tool warnings; cut release rules to rule 4; replace the pre-merge checklist with a one-line spec-intent check; delete the Output Format list after moving its `## Judgment Calls to Confirm` heading and product-level How to Test qualifier into step 1; delete Commit Ownership; fold Code is Canonical into the editable Docs freshness branch |
| `src/orchestrator/prompts/templates/code-review-foreman.md` | Rules of Thumb: delete the baseline-diff, `git -C` and git-invariant bullets; keep the shared-helper bullet |
| `src/orchestrator/prompts/index.ts` | `promptImplementResume`: replace the "matrix included below" reference with the Validation Required pointer |
| `dist/orchestrator/run-task.js` | Rebuilt output carrying the template and index.ts changes |
| `tests/run-task-prompts.test.ts` | Convert AC-11 relocation assertions for removed phrases to `doesNotMatch`; the ordering assertion on `Run ALL applicable validation checks` and the `## Judgment Calls to Confirm` assertion stay and must pass unchanged |
| `tests/validation-matrix-sync.test.ts` | Delete (redundant with `npm run sync-templates:check` once one matrix copy remains) |
| `tests/run-task-prompts.golden.json` | Regenerate the implement, QA and code-review goldens |
| `docs/architecture.md` | §Validation: the matrix lives in `.canon/templates/spec.md` only |
| `README.md` | Drop the claims that the matrix and universal implementation rules ship in `implement.md` |
| `docs/codebase-map.md` | qa.md entry: drop Handoff Validation, Release Rules and Commit Ownership from its inline list; remove the Validation matrix sync test row |
| `docs/patterns.md` | Lint & Type Safety Policy: make the section the rule's canonical home |
| `.claude/skills/canon-changelog/SKILL.md`, `templates/.claude/skills/canon-changelog/SKILL.md` | Related bullet: QA proposes entry text and flags breaking changes; the separate bump commit is this skill's step |

### Implementation Notes (non-binding; owned by plan/implement)

- `dist/cli/index.js` does not bundle these templates (only `dist/orchestrator/run-task.js` contains them today); confirm after the build and add a row via the handoff if the build rewrites another artifact.
- `tests/run-task-prompts.test.ts`'s Docs freshness test splits on `- **Docs freshness` and reads only the first line; keep the folded sentence on that line and do not add backticked `docs/` paths to it.
- The canon-changelog skill is canon-managed: edit the root copy, then `npm run sync-templates`.

### Interaction Dependencies

- The qa phase gate (`checkPhaseGate` / `isDoneMdTemplate()` in `src/orchestrator/validation.ts`) and QA stdout salvage (`src/orchestrator/phases/qa.ts`) are the backstop for the shortened Write-tool warning; they are unchanged.
- The code_review pre-flight and `validation.ts` read `Fail – unrelated` and the spec's checked Validation Required rows; both strings stay.
- Path-scoped pitfall injection reads the real `docs/patterns.md`; `tests/pitfalls.test.ts` pins its Lint Trigger Table row and `Lint suppression comments` heading, both unchanged.

### Data Model Changes

None.

## Validation Required

Project command bindings are in `docs/architecture.md` §Validation.

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test` — run the full suite; check here means "suite runs clean," not "new tests were added"
- [x] `npm run build` — `dist/orchestrator/run-task.js` must match a fresh build
- [x] `npm run docs-refs-check`
- [x] `npm run sync-templates:check`

E2E: N/A — canon-ai has no end-to-end surface.

## Docs Impact

- `docs/architecture.md`, `docs/codebase-map.md`, `docs/patterns.md`: edited by this task (in Affected Files).
- `docs/decisions.md`: §"JIT rule delivery" still holds (every pipeline-facing rule kept has a JIT home; the separate-bump-commit rule's home is the canon-changelog skill). QA should confirm no decisions entry names a removed block as living in qa.md or implement.md.
- `docs/pipeline-orchestrator.md`, `docs/product-context.md`: no expected staleness; QA confirms.

## Known Risks

- **Haiku streams done.md instead of writing it** once the long warning is gone. Backstops: `CLAUDE_HEADLESS`, the qa phase gate and single-task stdout salvage (`PHASE_ARTIFACT_COMPLETION` is not sent to QA). Bundle QA has no salvage path, so a regression would surface there as a gate stop the operator reruns. Watch the first few QA runs after release.
- **Implementers run fewer checks** when a spec under-lists Validation Required, because the matrix fallback is gone. The code_review pre-flight still blocks a spec with no checked row, and the spec author still picks checks from the same matrix.
- **The Docs freshness fold breaks the first-line parse** if the sentence lands on a new line or adds a backticked `docs/` path. AC-9 pins it by requiring the existing test to pass unchanged.
- **Golden churn hides an unintended change.** AC-17 limits the regenerated diff to the expected keys.
- **Adopters lose the Safe-First, Parsing and `any`→`unknown` guidance.** Accepted: the Safe-First predicates were product-specific, and all three were method advice. The adopter scaffold's own patterns section still carries the `any` rule as an example; adopters can add any of them to their own `docs/patterns.md`.
- **canon-ai's own TypeScript tasks stop receiving the `any`→`unknown` rule** unless they touch the Lint row's key file. Accepted per Judgment Calls; code review catches a stray `any`.
- **QA no longer reminds the human to confirm version, changelog, PR body and CI before merging.** Those are covered at human review by `--pr`, CI and the release step; the one QA-confirmable item (spec intent) stays.

## Human Test Plan

1. Start a small canon task through the full pipeline after this ships.
2. Watch the implementation phase: it should still run the checks the spec lists and write a complete handoff.
3. Watch code review: it should still produce a review with a verdict.
4. Watch QA: it should still write the completion summary file (not just print it) and advance the task.
5. Expected: the task reaches human review with the same artifacts as before; the agent prompts shown in the run log are shorter.

---

## Spec Quality Checklist

- [x] Every AC states exactly how to verify it (not just "it works")
- [x] Affected Files uses exactly one `### Affected Files` heading under `## Design` and at most one per `## Amendment…` section (a behavior-only amendment needs none), with one file per row: comma-join extra paths for the same change in the first column, put notes in the Change column, and never put a second backticked token in a first-column note (directory entries ending in `/` are fine). Marking the spec done enforces this format, and canon re-checks it before planning and implementation. Each row has a specific change description.
- [x] Plan steps (fast tier) reference actual function/file names from the codebase — N/A (full tier)
- [x] If this spec replaces existing behavior: frame it as one replacement ("replace X with Y; X must not exist after") and add a structural/grep AC when practical; use paired add/remove bullets only when true replacement framing doesn't fit
- [x] Non-Goals rules out the most tempting scope expansions; back load-bearing exclusions with a positive scope-bound or grep AC, not prose "NOT" alone
- [x] Symbols named in ACs actually exist in the codebase (grep-verify before marking spec done)
- [x] Known Risks covers failure modes for the trickiest ACs
- [x] Human Test Plan uses product language only (no code, no file names)
- [x] Validation Required has at least one entry marked `- [x]` (not `- [ ]`). `- [ ]` is a placeholder; the spec author flips required checks to `- [x]` before marking spec done, deletes any placeholder that does not apply, and records the N/A reason in the spec. The orchestrator's code_review pre-flight blocks if no `[x]` items are present.
- [x] (Bug/flake fixes; N/A for features/refactors) — N/A (prompt refactor)
- [x] (Refactors; N/A for features/bug fixes) *Problem* records the correctness audit of each behavior declared preserved — the kept blocks are contracts or goals confirmed correct as-is (Non-Goals); each removed block's audit outcome is in *Problem*
- [x] *Judgment Calls* lists every judgment call the spec makes, each with its strongest alternative and a Decided by value (`Human` or `Author`), or says `None — <reason>`
