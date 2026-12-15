# Implementation Plan: trim-phase-prompt-method-text

> Written by: Claude | Implements: `tasks/trim-phase-prompt-method-text/spec.md`

## Approach

Pure prompt-text refactor: delete method-only blocks from three templates, make one wording change in `promptImplementResume`, update the tests/docs that pin or restate the removed text, regenerate goldens, rebuild `dist/`. No routing, gate, parser or CLI change. Spec review verdict: `approved` (no nits to fold in).

**Feasibility check** (all confirmed by reading the files this session):
- **Exists:** `implement.md` (75 lines), `qa.md` (108), `code-review-foreman.md` (195) present with every block the spec names (Safe-First l.22–25, Lint rule 2 l.34, Parsing l.39–40, matrix l.53–65, flake paragraph l.67; qa tool warnings l.10/107, release rules l.22, pre-merge l.76–81, Output Format l.83–92, Code is Canonical l.94, Commit Ownership l.96–99; foreman Rules of Thumb l.5–10). `promptImplementResume` at `src/orchestrator/prompts/index.ts:399` with "included below" at l.405. `tests/validation-matrix-sync.test.ts` exists. Golden writer: `recordOrAssert()` honors `UPDATE_GOLDENS=1` (`tests/run-task-prompts.test.ts:199`). The canon-changelog Related bullet sits at `.claude/skills/canon-changelog/SKILL.md:224`; the file is in `CANON_OWNED`.
- **Real path:** templates are bundled by `tsup` into `dist/orchestrator/run-task.js` and rendered by the `prompt*` builders in `src/orchestrator/prompts/index.ts`; `promptImplementResume` embeds `promptImplement(state, 'resume')`, so the template edit flows through it. Existing code on the path that already does part of the work: `CLAUDE_HEADLESS` (`src/orchestrator/agents/claude.ts:145`), `checkPhaseGate`/`isDoneMdTemplate()`, QA salvage in `src/orchestrator/phases/qa.ts` (backstops for the shortened Write warning; unchanged).
- **Callers:** no function's behavior or error contract changes. Only string content of `promptImplement*`/`promptQa`/`promptCodeReview*` outputs changes; their consumers are the goldens and `tests/run-task-prompts.test.ts`. Grep for restatements (excluding `tasks/_archive/`, `.canon/worktrees/`, `dist/`, `CHANGELOG.md`): only `docs/architecture.md:128`, `README.md:523-524`, `docs/codebase-map.md:102,168`, `docs/patterns.md` Lint section, `.claude/skills/canon-changelog/SKILL.md:224` (+ template mirror), `src/orchestrator/prompts/index.ts:405`. `docs/decisions.md:380` names the templates generically (no removed block named) — no edit. `docs/BACKLOG.md` mentions of "validation matrix" are a different (future config) item — leave.
- **Tests that can fail:** the AC-17 conversions are `doesNotMatch` against phrases present before the change, so they fail if the block is restored. Goldens fail on any drift. AC-11 `## Judgment Calls to Confirm` (l.1449) fails if step 1 loses the literal heading. Docs-freshness test (l.1520–1531) fails if the folded sentence leaves the first line of the bullet or adds a backticked `docs/` token (exactly 5 expected).
- **Predicates:** the only new conditional text is "applicable" (not skipped by a predicate the committed-diff block evaluates) and "every checked `- [x]` row"; boundary: spec with zero checked rows is still blocked by the code_review pre-flight (unchanged). `{{#docsEditable}}` fold: the default render has editable docs; the `{ editable: [], flagged: [] }` render must still contain `no docs are configured for correction` and must not carry the Code is Canonical sentence.
- **Scope:** every file in the steps is in the spec's Affected Files. Mirrors: `templates/.claude/skills/canon-changelog/SKILL.md` is listed. `docs/patterns.md`/`docs/architecture.md`/`docs/codebase-map.md`/`README.md` are root-only or not mirrored (`templates/docs/*` are independent scaffolds; do not touch). Nothing in `CANON_OWNED` other than the skill is edited (`docs/` files: confirm with `grep -n 'docs/' src/lib/canon-owned.ts` — none of architecture/patterns/codebase-map are managed; README is not managed).
- **Async/stateful:** N/A (static text). Slim-prompt/resume rule (`docs/patterns.md` "Slim prompts must work whether the session resumed or fell back to fresh") is not affected: no slim prompt text is edited.

## Steps

### Step 1: Trim `implement.md`

Files: `src/orchestrator/prompts/templates/implement.md`

1. Delete the **Safe-First Rules** block (l.22–25) and the **Parsing Structured Input** block (l.39–40).
2. Lint & Type Safety Policy: keep rule 1 (suppression, wording verbatim: `**Suppressing a lint or type error is a last resort**`…) and delete rule 2 (`any`/`unknown`). With one rule left, drop the numeral so it reads as a plain paragraph under the heading; keep the exact phrase `Suppressing a lint or type error is a last resort`. Note AC-2's grep phrase is `Suppressing a lint or type error is a last resort` and AC-1's `\bunknown\b` grep must return nothing in the file.
3. Leave Grounding, Spec ACs, Scope Discipline 1–3, Red-First block and the `{{#selfCheck}}…{{/selfCheck}}` block byte-identical (verify with `git diff`: no hunk inside them).
4. Replace l.53–65 (the "Run ALL applicable…" sentence, matrix table, command-binding line, N/A clause) with, keeping the literal `Run ALL applicable validation checks` (ordering test at `tests/run-task-prompts.test.ts:512`):

   > Run ALL applicable validation checks before writing handoff: every check marked `- [x]` in each spec.md's "Validation Required" section, except one skipped by a predicate the committed-diff block evaluates. For which command runs each category: see `docs/architecture.md` §Validation (project command bindings). Record every applicable checked row as Pass or Fail; never mark one N/A.

   Do not retain the matrix table, `Change Type`, `Migration runner`, `cell-by-cell`, or the phrase `unless the spec explicitly removed it`. Before wording, re-read the committed-diff block in `promptImplement` (`src/orchestrator/prompts/index.ts`, `grep -n 'committed' ` in the implement builders) so "predicate the committed-diff block evaluates" matches how that block actually words it; if its wording differs, use its terms.
5. Shorten the **Test flakiness** paragraph (l.67). Keep: failure outside Affected Files → do not fix; record test name, file and a repro hint under handoff.md Blockers or as a Validation Outcomes row with status `Fail – unrelated` (en dash); `Fail – unrelated` is valid only for files outside Affected Files. Drop the narrative (timing races, "Scope discipline > …", reviewer/operator sentence). Target ≤ ~55 words (current ≈ 120); confirm `wc -w` strictly lower than before (record both counts in handoff).
6. Keep l.69 (handoff template line with the `Fail`-except-unrelated rule), the citing-files paragraph, notes line and phase commands unchanged.

### Step 2: Update `promptImplementResume`

Files: `src/orchestrator/prompts/index.ts`

Line 405: replace `(see the change-type → check-category validation matrix included below and each spec's "Validation Required" section)` with `(see each spec's "Validation Required" section)`. Keep the `'1. Run the project\'s validation commands …'` string structure and the single-quote escaping. No other edits in this file. `grep -n 'included below' src/orchestrator/prompts/index.ts` must return nothing.

### Step 3: Trim `qa.md`

Files: `src/orchestrator/prompts/templates/qa.md`

Edit in this order (line numbers refer to the current file):
1. l.9–10: keep step 1 intro but fold in the two moved items and shorten the warning to one clause: e.g. `Use the Write tool to create tasks/<id>/done.md (not your chat reply) — …`. Delete the `⚠️ CRITICAL …` line entirely (`CRITICAL` and `Content in your chat reply` must not appear). In the intro list, name the section as the literal heading `## Judgment Calls to Confirm` (the existing l.11 sub-bullet already says `**Judgment Calls to Confirm**: add the section immediately before …` — change it to start with the literal `` `## Judgment Calls to Confirm` `` heading, keeping the `Author`-row instruction verbatim) and state How to Test uses product-level steps, not code (`product-level` must appear inside step 1, before step 2).
2. l.28 (step 4): change `use the Write tool` to a plain clause only if needed; keep one-clause Write instruction for `pr-body.md` ("with the Write tool rather than in your reply" once is enough; AC-7 wants done.md and pr-body.md covered).
3. l.22: replace the four-rule parenthetical with a single instruction: `If a task introduces a breaking change the spec did not flag, raise it before shipping.` (grep `Agents do not bump versions`, `Canon release rules`, `committed separately` must return nothing). Keep l.21 (entry text only, no version number/bump tier), l.23–27 and l.27 `The human finalizes the changelog entry.` unchanged.
4. Delete l.76–81 (pre-merge checklist) and add one instruction in step 2 or after step 2's sub-bullets: `Confirm the final diff matches the spec's intent; list anything you could not confirm under **Human Verification Required**.` (must contain `spec's intent`; use the straight apostrophe as in the AC grep `spec's intent`).
5. Delete l.83–92 (Output Format list) and l.96–99 (Commit Ownership). Check that the blank-line spacing around the removed blocks stays tidy.
6. l.94 (Code is Canonical): remove the standalone paragraph and fold one sentence into the first line of the `- **Docs freshness — Two-checkpoint**` bullet inside the `{{#docsEditable}}…{{/docsEditable}}` branch, e.g. after "…correct those stale references." add `Code is Canonical: reference a symbol or path instead of restating a value derivable from code.` Constraints: same physical line as `- **Docs freshness`; inside the `docsEditable` branch only (the `{{^docsEditable}}` branch gets nothing); no new backticked `docs/` token (the existing test counts exactly 5); `grep -c 'Code is Canonical' qa.md` = 1 and that line contains `{{#docsEditable}}`. Keep literal `Two-checkpoint`.
7. l.107: change `(use the Bash tool — do not just output the command as text)` to `(with the Bash tool)`; `do not just output the command` must not appear.
8. Everything else byte-identical: Follow-ups block, Human Verification Required, `Acknowledged:`, `deferred_by_spec`, Proposed Changelog, pr-body template branches, lessons fragments, `## Quality Log` and its five cells, `## Root Cause` and six classes, `## Docs drift`, Buffer signal line.

### Step 4: Trim `code-review-foreman.md`

Files: `src/orchestrator/prompts/templates/code-review-foreman.md`

Delete bullets 1–3 of Rules of Thumb (l.7–9; baseline-diff, `git -C`, git-invariant). Keep the heading and the shared-helper bullet (l.10) verbatim. Nothing from l.12 (`{{#crossFamily}}Your job is…`) onward changes; `git diff` hunks must be above it. `grep -nE 'git -C|infer one git invariant|task.s baseline'` returns nothing.

### Step 5: Update the tests

Files: `tests/run-task-prompts.test.ts`, `tests/validation-matrix-sync.test.ts`

1. AC-11 relocation test (l.1196–1225): change to `assert.doesNotMatch` for implement.md `ship the safer guarded behavior first`, `Parse cell-by-cell with explicit rejection`, `Migration runner \+ manual review`; and for qa.md `Agents do not bump versions`, `Handoff Validation`, `One-paragraph plain-English summary`, `Commit Ownership`. Keep as `match`: implement `No unauthorized new abstractions`, `No incidental dependency changes`, `Suppressing a lint or type error is a last resort`; qa `Two-checkpoint`, `Code is Canonical`; the `.canon/templates/spec.md` `Migration runner \+ manual review` assertion (l.1262) and everything else. Do not touch l.512 or l.1448–1449.
2. Delete `tests/validation-matrix-sync.test.ts` (`git rm` is not needed for the implementer; plain delete). Then `grep -rn 'validation-matrix-sync' tests docs scripts package.json` — the only remaining hit will be the `docs/codebase-map.md` row removed in Step 7.
3. Prove the new `doesNotMatch` assertions can fail: temporarily restoring one deleted phrase in a template must turn the test red (quick manual check, then revert).
4. Do not add new tests; the existing Docs freshness test and goldens cover the fold and renders. Per `docs/patterns.md` "Slow Test Discipline" nothing here spawns a subprocess.

### Step 6: Regenerate goldens

Files: `tests/run-task-prompts.golden.json`

Run `UPDATE_GOLDENS=1 npx tsx --test tests/run-task-prompts.test.ts` (match how `npm test` invokes the runner; check `package.json` `scripts.test`), then `git diff tests/run-task-prompts.golden.json` and confirm only keys `promptImplement_fresh`, `gemini_implement`, `promptQa`, `promptQa_withTemplate`, `gemini_qa` and the `promptCodeReview_*`, `claude_code_review_*`, `gemini_code_review_*` keys changed. If `promptImplementResume`-based or other keys changed, inspect: AC-20 allows only the listed families, so a changed key outside them means an unintended edit — find and fix the edit rather than accepting. Run steps 1–5 first so the goldens are generated once. Then run the suite without `UPDATE_GOLDENS` to confirm green.

### Step 7: Docs and skill restatements

Files: `docs/architecture.md`, `README.md`, `docs/codebase-map.md`, `docs/patterns.md`, `.claude/skills/canon-changelog/SKILL.md`, `templates/.claude/skills/canon-changelog/SKILL.md`

1. `docs/architecture.md:128`: replace "is inlined in `implement.md` and in `.canon/templates/spec.md` "Validation Required"" with "lives in `.canon/templates/spec.md` "Validation Required"" (one copy).
2. `README.md:523`: "the universal category matrix ships in `.canon/templates/spec.md`" (drop `implement.md`). `README.md:524`: drop "the universal implementation rules ship complete in `implement.md`"; say the implement prompt carries scope discipline, the suppression policy, and the red-first and self-check steps. Grep README for other `ship complete` claims.
3. `docs/codebase-map.md:102`: qa.md line keeps "two-checkpoint guidance" and drops Handoff Validation, Release Rules, Code-is-Canonical?? — spec requires dropping Handoff Validation, Release Rules and Commit Ownership; Code-is-Canonical is now a folded sentence, so drop it from the list too or reword to "Docs freshness guidance" (either satisfies AC-14). Remove the row at l.168 (`Validation matrix sync`).
4. `docs/patterns.md` §"Lint & Type Safety Policy": replace the blockquote's "Canonical home is the `implement` prompt template (…); reproduced here for convenience…" with a statement that this section is the canonical home and the implement prompt carries only the suppression rule. Leave the Trigger Table row and the `**Lint suppression comments**` paragraph unchanged, leave the `any` paragraph in place (it stays here per the Judgment Call). `grep -n 'Canonical home is the .implement. prompt' docs/patterns.md` must return nothing; `tests/pitfalls.test.ts` must pass without edits. Do not add `safer guarded`, `cell-by-cell` or `Prefer shared types` anywhere in docs (AC-19).
5. `.claude/skills/canon-changelog/SKILL.md:224`: reword the Related bullet to: "…Canon's general release rules apply: the QA phase proposes changelog entry text only and flags unflagged breaking changes; the separate version-bump commit is this skill's release step." (must not contain `enforced during canon's QA phase`; the grep uses `.` for the apostrophe). Then `npm run sync-templates` to regenerate `templates/.claude/skills/canon-changelog/SKILL.md`, and confirm `npm run sync-templates:check` passes. Edit the root copy only.

### Step 8: Build and validate

Files: `dist/orchestrator/run-task.js`

`npm run build`; confirm `git diff --stat -- dist/` shows only `dist/orchestrator/run-task.js` (spec Implementation Notes: if another dist file changes, list it in the handoff Changes table). Then run the spec's Validation Required checks in order: `npm run lint`, `npm run type-check`, `npm test`, `npm run build` then `git diff --exit-code -- dist/` clean after a second build, `npm run docs-refs-check`, `npm run sync-templates:check`. Run all AC verify greps from the spec (AC-1, 2, 3, 6, 9–11, 13, 14–16, 18, 19) and record results. In handoff.md, list `templates/.claude/skills/canon-changelog/SKILL.md` and `tests/validation-matrix-sync.test.ts` (deleted — use the `[path](path)` link form for it, not backticks, per the citing-files rule) in Changes. Note any skipped/CI-only tests as unverified.

## Testing Plan

- **Unit:** converted AC-11 relocation assertions (Step 5); existing Docs freshness test, ordering test (l.512), Judgment Calls heading test (l.1448–1449) and `tests/pitfalls.test.ts` must pass unedited; goldens regenerated (Step 6).
- **Structural:** the spec's grep ACs, plus `wc -w` before/after for the flake paragraph (AC-4).
- **E2E:** N/A — canon-ai has no end-to-end surface.
