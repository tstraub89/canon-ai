# Completion Summary: orchestrator-code-review-lenses — Run code-review lenses from the orchestrator instead of Claude sub-agents

> For the human. This is what you need to know.

## What Changed

The code-review foreman no longer spawns lens sub-agents. canon now runs the anchored lens and the cold-Claude lens itself, in parallel with the cold-Codex (mixed) or cold-Gemini (Gemini) review, so every provider mode can use the same lens path. Each lens return is checked for the charter's format and retried once if it is invalid. A lens that still fails parks `code_review` before the foreman runs. The foreman now only adjudicates the findings it is given and writes `review.md`. The lens charters moved into bundled prompt templates, and the two old `.claude/agents/code-review-*.md` files were retired. A code-review bookkeeping retry now stops with a re-run message when the reviewer session cannot be resumed, instead of starting a fresh session that has no review context. QA fixed four stale architecture and product references and the `CLAUDE_BUDGET` row in the operator docs.

## Files Changed

Source and bundles:
- `src/orchestrator/phases/code-review.ts`: parallel lens dispatch, return validators with one retry, deferred writes, prompt byte budget.
- `src/orchestrator/main.ts`: bookkeeping retry stops on a resume miss; shared startup-prerequisite wording.
- `src/orchestrator/prompts/index.ts`, `src/orchestrator/prompts/helpers.ts`: lens prompts, foreman evidence inline or by path, read-only lens framing.
- `src/orchestrator/prompts/templates/code-review-anchored.md`, `src/orchestrator/prompts/templates/code-review-cold.md`: new charter templates.
- `src/orchestrator/prompts/templates/code-review-foreman.md`: synthesis-only protocol.
- `src/orchestrator/agents/backend.ts`, `src/orchestrator/agents/claude.ts`, `src/orchestrator/agents/codex.ts`, `src/orchestrator/agents/agy.ts`, `src/orchestrator/types.ts`: lens backend support, resume-miss option, lens framing.
- `src/orchestrator/git.ts`: `excludeTasks` on scoped diffs.
- `src/orchestrator/metrics.ts`: lens metric rows documented.
- `src/lib/pipeline-policy.ts`, `src/orchestrator/policy.ts`: `codeReviewColdBackends`.
- `src/lib/canon-owned.ts`: retired agent files removed from the managed set.
- `dist/cli/index.js`, `dist/orchestrator/run-task.js`: rebuilt.

Retired (deleted): [.claude/agents/code-review-anchored.md](.claude/agents/code-review-anchored.md), [.claude/agents/code-review-cold.md](.claude/agents/code-review-cold.md), [templates/.claude/agents/code-review-anchored.md](templates/.claude/agents/code-review-anchored.md), [templates/.claude/agents/code-review-cold.md](templates/.claude/agents/code-review-cold.md).

Skills, templates, and docs:
- `.agents/skills/canon-pipeline/recovery.md` and its three mirrors: lens-park section, reworded blocked section, resume-miss section.
- `.canon/templates/review.md`, `templates/.canon/templates/review.md`.
- `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`: stop table, lens execution, metrics, `CLAUDE_BUDGET` row (QA).
- `docs/decisions.md`, `docs/architecture.md`, `docs/product-context.md`, `docs/codebase-map.md`, `docs/patterns.md`: lens wording and task-exclusion notes (the last four are QA edits).
- `docs/BACKLOG.md`, `docs/harness-audit-2026-06.md`: retired paths converted to links.
- `README.md`: provider, install, and `--interactive` wording.
- `scripts/docs-refs-check.mjs`, `templates/scripts/docs-refs-check.mjs`: exempt the two new lens artifact names.

Tests and goldens:
- `tests/run-task-code-review.test.ts`, `tests/agent-backend.test.ts`, `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json` (12 foreman goldens), `tests/pipeline-policy.test.ts`, `tests/recovery-hints.test.ts`, `tests/run-task-safety-helpers.ts`, `tests/run-task-safety-providers.test.ts`, `tests/run-task-safety-scaffold-push.test.ts`, `tests/red-first-evidence-template.test.ts`, `tests/sync-canon-templates.test.ts`, `tests/docs-refs-check.test.ts`.

## How to Test

1. Run a code review on an ordinary task in the default mixed mode. Expected: the anchored, cold-Claude, and cold-Codex reviews run at the same time, and one `review.md` verdict follows.
2. Run one in Gemini mode. Expected: the anchored, cold-Claude, and cold-Gemini reviews run together.
3. Run one in Claude-only mode. Expected: only the anchored and cold-Claude reviews run, and synthesis gives a normal verdict.
4. Run one with `--interactive`. Expected: only the foreman opens interactively; the lenses still run headless, with permission prompts skipped.
5. Make a lens return unusable (for example, a review cut off before its signal line). Expected: the lens is retried once; if the second answer is also unusable, the phase parks and the message names that lens. After you fix the cause, re-running the same command without a reset runs a fresh review round.
6. Make the reviewer's saved session unavailable after a review stops without a verdict. Expected: the run stops and says the session could not be resumed; re-running the same command runs a fresh review round with all lenses. On a delicate task with full-send on, the message also says the re-run needs the force acknowledgment, and a plain re-run is still refused at startup.
7. Run a review on a task whose change edits a project doc as well as code. Expected: the spec-blind reviewer comments on the doc change, and never on the task's own spec or handoff.

## Test Results

Recorded from the implementer's final validation run (handoff, Iteration 4). QA did not re-run lint, type-check, the full test suite, or the build.

| Check | Result |
|---|---|
| Lint | Pass (handoff, Iteration 4) |
| Type-check | Pass (handoff, Iteration 4) |
| Unit tests | Pass: 2,762 passed, 2 skipped, 0 failed (handoff, Iteration 4) |
| E2E tests | Skipped: canon-ai is a CLI with no UI surface (spec) |
| Build | Pass; two builds gave identical checksums (handoff, Iteration 4) |
| Template sync (`npm run sync-templates:check`) | Pass; re-run by QA after the doc edits |
| Docs refs (`npm run docs-refs-check`) | Pass; re-run by QA after the doc edits |
| Code review rounds | 4 rounds: rounds 1–3 Changes requested, round 4 Approved with nits (review.md) |
| Acceptance criteria | AC-1 through AC-12 Met in review.md round 4 (Stage 1 pass) |

Deferred by spec: none.

## Human Verification Required

No `human_pending` checks remain in the handoff validation tables.

- Human Test Plan items 1–7 in the spec (live reviews with real Codex, agy, and Claude; a real malformed return; a real resume miss; a real oversized review). These were not run here. The fake-CLI tests cover the mechanics but not live model output.
- Final diff against the spec's intent: confirmed through review.md round 4 (all ACs Met, Stage 1 pass) and the handoff. QA did not re-read the code diff itself.

## Proposed Changelog

- **Code review lenses now run from canon instead of from Claude sub-agents.** The anchored and cold-Claude lenses run in parallel with the cold-Codex or cold-Gemini review, and the foreman only combines their findings. Under `--interactive`, only the foreman opens interactively; the lenses still run headless, with permission prompts skipped. A lens return that is malformed is retried once. If it fails again, the phase parks before the foreman runs, and the message names the lens. Fix the cause and re-run `canon run <id>`; no reset is needed.
- **A code review that cannot resume its reviewer session now stops with a re-run message.** It no longer starts a fresh session with no review context. Re-running `canon run <id>` starts a fresh review round. A delicate full-send task still needs `--force`, and bundle members must be at the same phase.
- **The retired `code-review-anchored` and `code-review-cold` agent files are no longer installed.** Copies already in your repo are unused and can be deleted. The spec-review lens file is unchanged.

## Judgment Calls to Confirm

- Parallel execution and failure priority — run the anchored and cold lenses concurrently with `Promise.allSettled`, and prefer a usage-limit error; alternative: run lenses one at a time.
- Lens counts per provider — keep 3 lenses for `mixed` and `gemini` and 2 for `claude`; alternative: collapse every provider to 2 now.
- Missing or malformed lens return — retry once in code, then park without calling the foreman; alternative: pass the missing lens to the foreman so it writes a blocked `review.md`.
- Lens headless prompt wrapper and `subagentResults` — add a read-only lens block and keep the sub-agent metrics helper; alternative: reuse the existing headless block or remove the helper.
- Per-invocation Claude budget — apply `CODE_REVIEW_BUDGET_BY_SIZE` to each Claude call (anchored, cold-Claude, foreman); alternative: split one cap across the three calls.
- Claude lens outputs on disk — write `review-anchored.md` and `review-cold-claude.md` to each member's task directory; alternative: keep them in memory and pass only inline text.
- Oversized foreman evidence — switch every lens body to a file path when the inline prompt would exceed the budget; alternative: move only the largest bodies to files.
- Anchored lens spec and handoff inputs — pass `spec.md`, `handoff.md`, and prior `review.md` by path; alternative: inline their full text.
- Bundle stranding after a not-recovered `code_review` stop — split into a follow-up task and leave `stopIncompletePhase` unchanged; alternative: park the whole bundle with a pre-foreman rollback of counters and `review.md`.
- Round records after an interrupted round — keep append-per-attempt numbering; only lens parks skip the writes; alternative: replace earlier records for the same round or mark stopped attempts.
- Changed canon docs in the cold-Claude diff — keep a doc's diff hunks in scope and withhold background reading of canon docs; alternative: exclude canon-doc paths from the diff entirely.
- Foreman bookkeeping retry after a resume miss — stop as `no_session` through the unchanged `stopIncompletePhase`; alternative: carry the rendered foreman prompt into recovery so the fresh fallback gets the lens findings.
- Foreman's `code_review blocked` path — delete the missing-lens instructions and `blockedCommands`; keep `stopForReviewerBlock` as a fail-safe; alternative: keep `blockedCommands` for "cannot reach a verdict".
- Re-run guidance on the resume-miss stop — state the `--force` prerequisite and a different-phases notice; alternative: print a ready command that already includes `--force`, or repair the stranded bundle.
- Lens-park message for delicate full-send tasks — leave `parkAgentSessionFailure`'s message unchanged and document the `--force` note in the recovery skill and stop table; alternative: add the note to every non-usage-limit park message.
- Anchored compliance-evidence check — require an `AC_TABLE` with at least one data row and a `STAGE_1_GAPS` section on both Stage 1 outcomes, and at least one listed gap on `STAGE_1: fail`; alternative: check section markers only.

## Decisions Made

- QA fixed the stale doc references that the spec's Docs Impact section assigned to QA: `docs/architecture.md` (code-review step), `docs/product-context.md` (Review row), `docs/codebase-map.md` (review lens row), `docs/patterns.md` (cold-diff exclusion gap), and the `CLAUDE_BUDGET` row in `docs/pipeline-orchestrator.md` and its `templates/docs/pipeline-orchestrator.md` mirror. The last one is a round 4 finding that QA resolved, so it is not in Follow-ups.
- The dry-run wording in `.agents/skills/canon-pipeline/SKILL.md` is outside Affected Files and needs a template sync, so QA left it for the operator (Follow-ups, `scope`, post-ship).
- Spec verdict recorded as `changes_requested`. `status.json` keeps only the latest spec_review verdict (`approved_with_nits`); notes.md records that round 1 had four blocking findings.
- No breaking change raised. The spec flagged none and QA found none. Removing the two agent files from the managed set leaves existing adopter copies unused, as the spec's Known Risks already states.
- The PR body is written in the engineer's voice and has no AI attribution line, following the pipeline's PR-body rule.

## Open Questions

- Should lens launches also restrict Edit and Write at the tool level? Lens read-only status is enforced only by prompt text, with `--dangerously-skip-permissions` on. This is a call for you; it is listed as a Follow-up risk.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| scope | `.agents/skills/canon-pipeline/SKILL.md` line 15, and its three mirrors, still say orchestrator-run cold lenses "resolve separately". Cold-Claude now resolves through the `code_review` row like the foreman. This file is outside Affected Files, so the operator fixes it and runs the template sync. | post-ship |
| risk | Lens read-only status is enforced only by prompt text. Anchored and cold-Claude run with `--dangerously-skip-permissions`, and Bash still allows writes. A tool-level restriction for lens launches would narrow this. | untracked |
| risk | No test ties the charter's canonical "Stage 2 did not run" sentence to `STAGE_2_NOT_RUN` in `src/orchestrator/phases/code-review.ts`. If the charter wording changes, carry-mode lenses would park while tests stay green. | untracked |
| risk | Partial Claude text can become lens evidence. When Claude ends without a final result, `runClaude` falls back to joined assistant text and `coldReview` returns success (`src/orchestrator/agents/claude.ts`). This predates the task. | untracked |
| risk | A delta-round foreman prompt inlines a 50,000-byte full diff and a delta diff. Long lines, such as bundled `dist/` output, could approach the 100,000-byte budget. | untracked |
| nit | Validators reject duplicate markers (including an echoed return format or a fenced quote) and a trailing comment on a signal line. A lens that does this parks after two tries. | untracked |
| nit | The cold charter lacks the anchored charter's "start each marker on its own line without bold formatting" line. Bold cold markers or signals fail validation twice and park. | untracked |
| nit | The anchored validator accepts `STAGE_1: pass` with `STAGE_2_FINDINGS: (none)` and `changes_requested`, which the cold validator rejects. It also does not check `STAGE_1_GAPS` on a pass. | untracked |
| nit | A bare tag with no text counts as a finding. Skip wording such as `Stage 2 not run` is rejected, and a skip line with a tagged finding is accepted. Empty wordings outside the list, such as `None identified`, are rejected. | untracked |
| nit | The invalid-return park gives one reason for every validation failure and does not keep the rejected text, so false rejections are hard to diagnose. | untracked |
| nit | Oversized-prompt and format parks print the generic "raise CLAUDE_BUDGET" hint from `parkAgentSessionFailure`, which misleads on a deterministic overflow. The spec keeps that message unchanged. | untracked |
| nit | Per-lens artifacts and round records are written before the foreman's by-path size check, so an oversized park leaves them behind. | untracked |
| nit | A Codex `die()` can fire after the two Claude lenses spawn (`src/orchestrator/agents/codex.ts`). The lens sessions are budget-bounded but not killed. Resolving the Codex config before launching lenses would close it. | untracked |
| nit | `stopIncompletePhase` prefixes the resume-miss re-run advice with "Claude reported:", which attributes canon's advice to Claude (`src/orchestrator/main.ts`). | untracked |
| nit | `runNamedLens` prefixes "The cold-Gemini code-review lens failed." to reasons that already name the lens, so the text doubles. | untracked |
| nit | `runNamedLens` turns programming errors (TypeError, backend precondition errors) into an `AgentSessionError` park with an auth or budget hint, which hides bugs. | untracked |
| nit | When several lenses fail, only one failure is reported. A usage limit has priority. | untracked |
| nit | Concurrent lenses stream output to one terminal, so the run log cannot be attributed to a lens. | untracked |
| nit | The README lost its "Everything below describes the default headless runs" scoping sentence, so the bullets under the `--interactive` trust-model paragraph have no scoping clause. | untracked |
| nit | In this repo only, canon-ai's own SessionStart hook gives cold-Claude the task list (IDs, titles, phases). The hook is not scaffolded for adopters. | untracked |
| observation | Bundle recovery after a partly finished `code_review` foreman. `stopIncompletePhase` can leave members at different phases, and `tryEvidenceAdvance` accepts a previous round's checked verdict on re-review. This was split out of this task (spec Non-Goals). | untracked |
| observation | Other phases keep the fresh-session resume-miss fallback with the short guardrail prompt, including `fixUpReviewArtifactRefs` in `src/orchestrator/main.ts`. That is the same hazard AC-10 removed for code review. | untracked |
| observation | Configurable N-slot `cold_reviewers` and provider role presets are the next task (spec Non-Goal). | untracked |
| observation | Codex and agy `headlessMode: 'lens'` branches have no production caller until a non-Claude reviewer backend lands. Only unit tests cover them (`tests/agent-backend.test.ts`). | untracked |
| observation | If resume misses prove common, carry the rendered foreman prompt into recovery instead of stopping (spec Known Risk). | untracked |
| observation | Adopters keep unused `.claude/agents/code-review-*.md` copies after `canon upgrade`. Removing them would need an explicit cleanup path (spec Non-Goal). | untracked |

## Quality Log

- Spec verdict: changes_requested
- Human reroute?: No
- Dropped ACs: 2
- Validation gaps: 0
- Notes: Four code-review rounds (three Changes requested) fixed a stale README trust model, validator edge cases, and a carry-mode skip form; the spec went through four spec_review rounds.

## Root Cause

- execution: README trust-model sentence (AC-8) was left stating `--interactive` runs under the user's own permissions after headless lenses shipped; the restatement sweep missed `README.md` line 310.
- execution: lens validators accepted returns outside the charter format (AC-6): an empty `COLD_FINDINGS:`, a bare `STAGE_2_FINDINGS:`, and `None.` as a gap.
- execution: the round 1 fix replaced the validators with a classifier that rejected clean empty forms and accepted incomplete prose (AC-6), a regression from the same change.
- context-conflicting: the foreman template and docs called a carry-mode "Stage 2 did not run" return valid, while the validator rejected it (AC-6).

Maintenance: lessons-learned.md plus this task’s fragment have 34 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
