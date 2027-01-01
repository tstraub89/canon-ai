# Completion Summary: plan-halt-on-spec-contradiction — Stop for the human when the plan finds the spec can't work

> For the human. This is what you need to know.

## What Changed

The planner now checks the spec against the code before implementation starts. When it finds a problem that canon already treats as a known failure (a criterion that can't be met as written, a needed file the spec doesn't list, or a knowingly wrong result for a named input), it writes the full plan, records each problem in a `Spec Problems` section, and marks the plan blocked. Canon then stops the run before any code is written. It names the tasks with problems, the plan and spec files to read, and the ways forward: fix the spec and plan again, fix the spec and send it back through spec review (first pass only), or continue as planned after recording a human decision. The stop also applies under full-send. Choices the spec leaves open are recorded in the plan's new Judgment Calls section and listed at QA. Fast-tier runs (XS, not delicate) keep their existing behavior.

## Files Changed

- `src/orchestrator/main.ts` — plan stop before evidence recovery, the stop text and escalation, and the rule for when continue commands are offered.
- `src/orchestrator/phases/plan.ts` — keeps a planner-set `blocked` when `plan.md` is still the template.
- `src/orchestrator/validation.ts` — problem-section detection, the shared Markdown heading scan, the rendered-scaffold plan check, and the reroute gate scan.
- `src/task/index.ts` — `reset-spec-review` returns a blocked plan to pending and says so.
- `src/orchestrator/prompts/index.ts` — plan-phase feasibility wording, separated from the fast-tier wording.
- `src/orchestrator/prompts/templates/plan.md`, `src/orchestrator/prompts/templates/plan-reroute.md` — stop rule, `Spec Problems`, `Judgment Calls`, and rerun cleanup.
- `src/orchestrator/prompts/templates/qa.md` — reports the plan's judgment calls in `done.md` and the PR body.
- `.canon/templates/plan.md`, `templates/.canon/templates/plan.md` — adds the Judgment Calls table.
- `.canon/templates/done.md`, `templates/.canon/templates/done.md` — Judgment Calls to Confirm covers plan rows.
- `.agents/skills/canon-pipeline/recovery.md`, `.claude/skills/canon-pipeline/recovery.md`, `templates/.agents/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` — plan-stop recovery section and its contents entry.
- `.agents/skills/canon-pipeline/SKILL.md`, `.claude/skills/canon-pipeline/SKILL.md`, `templates/.agents/skills/canon-pipeline/SKILL.md`, `templates/.claude/skills/canon-pipeline/SKILL.md` — full-send description and snag list name the plan stop.
- `.agents/skills/canon-spec/SKILL.md`, `.claude/skills/canon-spec/SKILL.md`, `templates/.agents/skills/canon-spec/SKILL.md`, `templates/.claude/skills/canon-spec/SKILL.md` — fast-tier feasibility wording and how full-send can stop.
- `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` — routing row, ways forward, `reset-spec-review` row, `--full-send` row.
- `docs/decisions.md` — new decision entry; the issue #150 pointer is gone.
- `docs/product-context.md` — the stop is named in the recovery flow.
- `docs/architecture.md`, `docs/patterns.md` — QA docs-freshness correction: a plan session that returns a non-zero exit takes the plan stop, not the park, when it leaves an explicit block or a done plan with a `Spec Problems` section.
- `tests/run-task-safety-routing.test.ts`, `tests/run-task-validation.test.ts`, `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json`, `tests/task-cli.test.ts`, `tests/recovery-hints.test.ts` — routing, detection, prompt, CLI and printed-command tests.
- `dist/cli/index.js`, `dist/orchestrator/run-task.js` — rebuilt by `npm run build`.

## How to Test

1. In a scratch project, create a task whose spec asks for a change that can't work without editing a file the spec does not list. Make it full tier.
2. Approve the spec and run `canon run <id>`.
3. Expected: the run exits with code 2 before any code is written. The message names the task, gives the path to its `plan.md` and `spec.md`, and lists the ways forward. `canon task status <id>` shows plan as blocked and implement as pending.
4. Fix the spec (add the file, or correct the criterion) and run `canon run <id>` again.
5. Expected: canon plans again. With no remaining problem, the run reaches implement.
6. Run a fresh task with the same problem. This time record a `Human` row in its spec's Judgment Calls, run `canon task phase <id> plan done`, then `canon run <id>`.
7. Expected: canon goes to implement without planning again.
8. Run a task whose spec leaves a small choice open, and let it finish.
9. Expected: no stop. The completion summary and the draft PR list the choice the plan made, marked as made during planning.

## Test Results

| Check | Result |
|---|---|
| Lint | Pass (from the implementation handoff's final re-run; not re-run in QA) |
| Type-check | Pass (from the handoff final re-run; the code review also re-ran it) |
| Unit tests | Pass: 2,927 passed, 1 skipped by its restricted-Git fixture guard (handoff final re-run; not re-run in QA) |
| E2E tests | Skipped (no end-to-end suite in this repo) |
| Build | Pass (handoff final re-run; not re-run in QA) |
| Docs refs (`npm run docs-refs-check`) | Pass (re-run in QA after the docs correction) |
| Template sync (`npm run sync-templates:check`) | Pass (re-run in QA) |

Per-AC evidence is in `tasks/plan-halt-on-spec-contradiction/handoff.md` (AC Coverage and Red-First Evidence). Final review: Round 4, approved with nits.

## Human Verification Required

No validation check has a `human_pending` result in the latest handoff outcomes.

Not confirmed by QA or review:

- The live-agent Human Test Plan in `tasks/plan-halt-on-spec-contradiction/spec.md` has not been run. It covers a real planner stopping on a practice spec, correcting and replanning, continuing as planned, and the judgment-call note in the completion summary and PR. The review confirmed the implementation can satisfy it by reading, not by running it.
- The byte-identical fast-tier prompt claim (AC-15) and the build result come from the handoff and the review's own reads. QA did not re-run them.

## Proposed Changelog

- **Canon stops for you when the plan finds that the spec can't work.** The planner now checks the spec against the code before implementation. If a criterion can't be met as written, following the spec would need a file the spec doesn't list, or it would produce a wrong result, the run stops before any code is written. It names the task, the files to read and the ways forward. This also applies under `--full-send`.
- **The completion summary and the single-task PR body list the judgment calls the planner made.** Choices the spec left open are now shown at QA, marked as made during planning.

## Judgment Calls to Confirm

Spec rows (`Decided by: Author`):

- Full-send — stops on a plan-found problem; alternative: continue and report in the PR.
- Re-review after a first-pass spec fix — optional, a plain rerun only replans; alternative: always send the changed spec back through spec review.
- Re-review after a fix during a reroute — not offered, the run only replans; alternative: send the amendment back through spec review.
- Choices the spec leaves open — recorded in the plan and shown at QA, no stop; alternative: stop, or print them before implementation.
- Session fails but reported a problem — an explicit `blocked`, or `done` with the section, stops as a spec problem; an unfinished plan with the section is an agent failure; alternative: treat every failed exit as an agent failure.
- Clearing a plan's `blocked` on re-review — `reset-spec-review` does it; alternative: print an extra `canon task phase <id> plan pending`.
- Detecting a stop — status, backed up by the plan section; alternative: status only.
- How much plan to write before stopping — the full plan; alternative: stop at the first problem.
- Continuing anyway — the existing `canon task phase <id> plan done`; alternative: add `plan` to `canon task accept`.
- Bundles — one problem stops all tasks in the run; alternative: let the other tasks continue.
- What the stop prints — paths to the plan, not the problem text; alternative: copy the entries into the escalation.

Plan rows (`Decided by: Author`, from the plan):

- Fence and comment scan (from the plan) — one private helper shared by the stop and the plan gate; alternative: a third copy of the scan.
- Path format in the stop text (from the plan) — relative to the main checkout, absolute only outside it; alternative: always absolute.
- Proof the fast-tier prompt is unchanged (from the plan) — two goldens recorded before any prompt edit; alternative: a one-time manual diff.
- Full-send wording in the canon-spec skill (from the plan) — also corrects two "no interrupts" sentences; alternative: change only the feasibility wording.

## Decisions Made

- The stop reuses the existing `blocked` plan status, the escalation list and the phase gate. No new status, phase, flag or verdict was added, per the spec's Non-Goals.
- Stop criteria are defined by outcome (a known failure with named evidence), not by the word "contradiction". Two of the three motivating cases were not labeled contradictions.
- An untouched plan from `canon task new` counts as unfilled. Review round 2 found that the raw-template check missed it. The fix checks the rendered scaffold for separately planned tasks. Fast-tier combined planning keeps its old check, which review round 3 found was needed.
- The docs-freshness correction to `docs/architecture.md` and `docs/patterns.md` was made by QA, as the docs-freshness step allows. Both files sit outside Affected Files, and the handoff Blocker named them.
- `pr-body.md` ends without the Claude Code attribution line from the session reminder, because this phase's PR-body rules ask for text written as the engineer. Add the line if you want it.

## Open Questions

- Ship as approved with nits, or address the follow-up nits and the two risks before merge? Review round 4 says the nits are optional. The two risk rows are edge cases that need a planner to write an empty or untouched plan file.
- Run the live Human Test Plan before merge, or after release? The stop is only exercised by unit and routing tests until then.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| scope | Handoff Blocker (also review round 1 finding 10): `docs/architecture.md:175` and `docs/patterns.md:275` did not say that a plan stop takes precedence over a non-zero planning exit. QA's docs-freshness pass corrected both in this working tree. The row stays so the handoff Blocker is traceable; drop it if you consider it closed. | untracked |
| nit | Fence scanner: a same-length fence opener quoted as literal text inside another fence hides later headings from the reroute gate and the plan stop (review round 2 finding 3; still open at round 4). | untracked |
| nit | `src/orchestrator/prompts/index.ts:145`: "A newer amendment can override older text" should state that such an amendment is not a contradiction (review round 2 finding 4; still open at round 4). | untracked |
| nit | `src/orchestrator/prompts/index.ts:151`: in the reroute prompt, "for every task in the run" conflicts with skipping exempt tasks (review round 2 finding 5; still open at round 4). | untracked |
| nit | A `Spec Problems` heading followed by an HTML comment on the same line is missed (review round 2 finding 6). | untracked |
| nit | An all-fast-tier run that reaches the printed `reset-spec-review` path fails on its next run, because the reset archives `spec-review.md` and the fast-tier approval then does nothing. It needs a plan reopened by hand (review round 2 finding 7). | untracked |
| nit | A comment opener in plain prose, or in an inline code span that wraps onto two lines, hides later headings (review round 2 finding 9). | untracked |
| nit | `None.` followed on the next line by a bold field, such as `**Problem**`, counts as an empty section (review round 2 finding 10). | untracked |
| risk | A whitespace-only or blank `plan.md` counts as a filled-in plan, so continue can be offered for it. Needs a planner that empties the file (review round 3, not blocking). | untracked |
| risk | A template changed after the task was created makes an untouched plan look filled in. Needs a planner that writes nothing (review round 3, not blocking). | untracked |
| observation | Four review rounds found edge cases in the hand-written Markdown scanner that the plan stop and the reroute gate share. If another gate needs the same parsing, consider a real Markdown parser instead of extending this scanner. | untracked |
| observation | The spec's stop-rate estimate (4 or 5 of 52 archived tasks) came from reading their notes, not from a measurement. Record how often the plan stop fires on real runs before tightening or loosening the prompt. | untracked |

## Quality Log
- Spec verdict: approved_with_nits
- Human reroute?: No
- Dropped ACs: 1
- Validation gaps: 0
- Notes: Four code-review rounds; round 2 caught AC-3 (an untouched `canon task new` plan counted as complete) and round 3 caught a fast-tier crash from the gate change, both fixed before round 4 approved with nits.

## Root Cause

- execution: the rewritten shared scanner was not checked against the inputs the existing reroute gate already accepted, so adjacent inline code spans, nested fences and CRLF were refused (review round 1, findings 1–2).
- execution: the first scanner missed indented headings and inline comment openers, and read several valid `None` forms as problems (review round 1, findings 3–5).
- execution: the first prompts omitted the human-accepted cleanup case and part of the spec's exclusion rule (review round 1, findings 6–7).
- context-missing: task creation substitutes placeholders before writing `plan.md`, which the implementer's fixtures did not do, so an untouched plan passed as complete (review round 2, finding 1; dropped AC-3).
- execution: a returned non-zero planner exit offered continue for a bundle sibling whose plan was half-written (review round 2, finding 2).
- execution: the phase gate started throwing on an untouched plan, which broke fast-tier bundles the spec had ruled out of scope. The change did not trace the fast-tier caller (review round 3, finding 1).

Maintenance: lessons-learned.md plus this task’s fragment have 18 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
