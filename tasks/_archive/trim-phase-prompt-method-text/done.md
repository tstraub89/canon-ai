# Completion Summary: trim-phase-prompt-method-text — Trim method-only text from the implement, QA and foreman prompts

> For the human. This is what you need to know.

## What Changed

The three largest phase prompts were carrying advice a frontier model already follows, plus copies of contracts held elsewhere. This change removes that text and keeps every rule a parser, gate or reviewer depends on. The implement prompt loses its product-specific Safe-First rules, its TypeScript `any` rule, its parsing block and its copy of the validation matrix; it now points each run at the checked rows in the spec's Validation Required section. The QA prompt keeps its done.md, Follow-ups, waiver and changelog contracts but loses the long tool warnings' extra text, the release-rule restatements, the pre-merge checklist, the output-format list and the Commit Ownership block. The code-review foreman keeps only its shared-helper rule of thumb. The validation matrix now has one copy, in the spec template. Rendered prompts get shorter; no routing, gate, verdict or CLI behavior changes.

## Files Changed

- `src/orchestrator/prompts/templates/implement.md` — removed the Safe-First, `any` rule, Parsing and matrix blocks; added the Validation Required pointer; shortened the flakiness paragraph.
- `src/orchestrator/prompts/index.ts` — `promptImplementResume` points at each spec's Validation Required section instead of the matrix "included below".
- `src/orchestrator/prompts/templates/qa.md` — shortened the Write and Bash tool guidance; cut release rules to the breaking-change check; replaced the pre-merge checklist with one spec-intent check; moved the Judgment Calls heading and How to Test qualifier into step 1; deleted Commit Ownership; folded Code is Canonical into the editable Docs freshness bullet.
- `src/orchestrator/prompts/templates/code-review-foreman.md` — kept only the shared-helper Rules of Thumb bullet.
- `dist/orchestrator/run-task.js` — rebuilt.
- `tests/run-task-prompts.test.ts` — removed-phrase assertions converted to `doesNotMatch`.
- [tests/validation-matrix-sync.test.ts](tests/validation-matrix-sync.test.ts) — deleted (redundant with `npm run sync-templates:check`).
- `tests/run-task-prompts.golden.json` — regenerated for the implement, QA and code-review keys only.
- `docs/architecture.md`, `README.md`, `docs/codebase-map.md`, `docs/patterns.md` — restatements updated to the new homes.
- `.claude/skills/canon-changelog/SKILL.md` and `templates/.claude/skills/canon-changelog/SKILL.md` — the separate bump-commit rule is attributed to the release skill, not QA.

## How to Test

1. Start a small canon task and run it through the full pipeline.
2. Watch implementation: it should still run every check the spec lists and write a complete handoff.
3. Watch code review: it should still produce a review with a verdict.
4. Watch QA: it should still write the completion summary file (not just print it) and advance the task.
5. Expected: the task reaches human review with the same artifacts as before, and the agent prompts shown in the run log are shorter.

## Test Results

These results come from the implement handoff's Validation Outcomes. QA did not re-run them.

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | |
| `npm run type-check` | Pass | |
| `npm test` | Fail – unrelated | 131 failures in the ship and worktree fixture suites (`tests/run-task-ship-worktree-state-2.test.ts:72`, `tests/run-task-ship-worktree-state.test.ts:311`), outside Affected Files. 2,383 passed, 2 skipped. The prompt suite passed (83 tests per the Self-Check). Repro: `npm test`. |
| `npm run build` | Pass | Only `dist/orchestrator/run-task.js` changed; a second build produced the same SHA-256. |
| `npm run docs-refs-check` | Pass | |
| `npm run sync-templates:check` | Pass | Root and generated skill mirror in sync. |

No check has a `human_pending` result, so no check is hidden here.

## Human Verification Required

No `human_pending` checks remain.

Pre-merge items QA cannot confirm yet:

- [ ] Version correct — the release step decides; this proposal carries no version.
- [ ] Changelog updated — the release step lands it.
- [ ] PR body current — `pr-body.md` is written; re-check after `--pr` opens the draft.
- [ ] Final CI/CD checks green — not yet run.
- [ ] Final diff matches spec intent — QA did not read the full diff in this pass. Code review's Stage 1 table marked all 21 ACs Pass.

## Proposed Changelog

- **Implement, QA and code-review prompts are shorter.** The implement prompt no longer carries the Safe-First, `any`→`unknown` or parsing guidance, and it points each run at the checked rows in the spec's Validation Required section instead of its own copy of the validation matrix. The QA prompt drops repeated release rules, the pre-merge checklist and the output-format list, and keeps every done.md, Follow-ups and waiver contract. The code-review foreman keeps only its shared-helper rule. Adopters who relied on the removed Safe-First or parsing guidance can add it to their own `docs/patterns.md`.

## Judgment Calls to Confirm

- Keep the `any`→`unknown` rule out of the implement prompt. It stays in `docs/patterns.md` and reaches only tasks that touch that row's key file; alternative: re-key the row to canon-ai's TypeScript sources (needs an edit to `tests/pitfalls.test.ts`).
- Attribute the separate version-bump commit to the canon-changelog skill, not QA. Alternative: keep rule 3 in `qa.md`.
- Fold "Code is Canonical" into the first line of the editable-docs Docs freshness bullet. Alternative: delete it.
- Delete the pre-merge checklist and keep only "confirm the final diff matches the spec's intent." Alternative: keep the whole checklist.
- Keep only the foreman's shared-helper Rules of Thumb bullet. Alternative: cut all four.
- Delete [tests/validation-matrix-sync.test.ts](tests/validation-matrix-sync.test.ts). Alternative: retarget it to `.canon/templates/spec.md` against its mirror.
- Reword the implement N/A clause to "record every applicable checked row as Pass or Fail; never mark one N/A." Alternative: keep "do not mark a required check N/A unless the spec explicitly removed it."

## Decisions Made

- Left the `docs/patterns.md` Trigger Table row for "Lint / TS suppression / `any`" pointing at `implement.md`. The spec's Judgment Calls and AC-15 keep that row unchanged, and the code-review cold lens flagged it as a stale pointer. The foreman dismissed the finding. See Open Questions and Follow-ups.
- Kept the Stage 1 review result as approved_with_nits. The only findings were nits, and none was fixed in a later round.
- Recorded the first spec_review verdict as `changes_requested`. The spec was revised once: `status.json` shows `changes_requested_total: 1` and `iterations_total: 2`, and the final verdict is `approved`. The text of the first verdict is not kept in the task folder, so this is inferred.
- Grepped `docs/`, `README.md` and `templates/docs/` for the removed text and the deleted test's name. No stale reference is left, so QA made no permanent-doc edits.
- Wrote `pr-body.md` for `--pr`.

## Open Questions

- Should the `docs/patterns.md` Trigger Table row for "Lint / TS suppression / `any`" move from `implement.md` to the Lint & Type Safety section? The spec keeps it unchanged to avoid widening pitfall injection. Changing it means editing `tests/pitfalls.test.ts`.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| risk | The `docs/patterns.md` Trigger Table row for "Lint / TS suppression / `any`" (line 24) still names `implement.md` as its key file. The cold review flagged it as P2 and the foreman dismissed it. Contributors who look up `any` get a pointer to a prompt that no longer carries the rule. | untracked |
| nit | `src/orchestrator/prompts/templates/implement.md` (around lines 27–29): no blank lines around the Lint & Type Safety block, so the Red-First header renders inline with the suppression rule. Found by the anchored and cold-Claude lenses; not fixed. | untracked |
| nit | `src/orchestrator/prompts/templates/implement.md` (around line 43): no fallback when a spec lists no checked Validation Required rows. Accepted in Known Risks; the code_review pre-flight blocks such a spec. The reviewer said no action. | untracked |
| scope | `npm test` fails in 131 ship and worktree fixture tests outside Affected Files (`Fail – unrelated`). The cause is unverified; it may be the Codex-sandbox issue noted in the lessons buffer. | untracked |
| observation | Watch the first few QA runs after release for done.md being streamed instead of written, since the long Write-tool warning is gone. The phase gate and single-task salvage are the backstops. | untracked |
| observation | canon-ai's own TypeScript tasks no longer see the `any`→`unknown` rule unless they touch its key file. Revisit if code review starts catching stray `any` values. | untracked |

## Quality Log

- Spec verdict: changes_requested
- Human reroute?: No
- Dropped ACs: 0
- Validation gaps: 0
- Notes: Spec revised once after changes_requested; code review round 1 approved_with_nits; npm test fails only in out-of-scope fixture suites (Fail – unrelated).

## Root Cause

- execution: the cause of the spec_review changes_requested round is not recorded in the task artifacts (the first verdict's text was replaced when the spec was approved), so this class is unverified.

Maintenance: lessons-learned.md plus this task's fragment have 19 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
