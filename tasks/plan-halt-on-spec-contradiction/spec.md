# Spec: plan-halt-on-spec-contradiction — Stop for the human when the plan finds the spec can't work

> Written by: author | Review by: spec reviewer
> Status: draft

## Problem

The planner is the first agent that checks the spec against the real code, but nothing acts on what it finds. The feasibility check (`planFeasibilityCheck` in `src/orchestrator/prompts/index.ts`) tells it to note a contradiction in the plan and in `notes.md`, leave the spec alone, and carry on. The run then goes straight to `implement`, so a problem canon already knows about costs an implement pass and a code review before anyone hears of it (issue #150).

Three archived tasks show the cost. In each, the plan recorded a problem that came back in code review and ended in a reroute:

- `ship-followup-capture`: the plan said a salvage path, test fixtures and a recovery guide outside Affected Files had to change.
- `watch-crash-not-step-done`: the plan said the mandated line-start anchor would miss a real exit marker. It labeled this "not a contradiction".
- `cross-harness-guard-hook`: the plan said commands that set their own directory would be checked against the wrong one. It labeled this a "spec gap, not acted on".

Two of the three were not called contradictions, so a stop limited to that word would have missed them.

Telling the planner to block is not enough, because canon overrides it today. This was traced in the code, not run:

- `checkAndRoute('plan', …)` in `src/orchestrator/main.ts` treats any status other than `done` as skipped bookkeeping. `tryEvidenceAdvance` then sees a filled-in `plan.md` and marks the plan `done`. A planner that set `blocked` would be advanced to `implement`.
- `runPlanPhase` in `src/orchestrator/phases/plan.ts` resets a task whose `plan.md` is still the template to `pending`, whatever status the planner set.
- QA already has the needed shape: `checkAndRoute` stops on a session-set `qa blocked` before evidence recovery.

A related, milder gap: when the spec leaves a choice open, the planner decides it in `notes.md`. QA reports the spec's own `Author` calls in `done.md` and the PR body, but not the planner's, so the human does not see them.

## Decision

**1. When the planner stops.** In the separate plan phase (first pass and reroute), the planner sorts each finding into one of five outcomes:

| Finding | Outcome |
|---|---|
| The planner can satisfy the spec as written | Put it in the step. No stop. |
| A *known failure* (below) | Stop. |
| A known failure that a `Human` row in the spec's Judgment Calls already accepts | Plan it as written. No stop. |
| The spec leaves a choice open | Record it under Judgment Calls (part 4). No stop. |
| The spec text is inaccurate or incomplete, but no criterion, required check or behavior suffers | Note it in `notes.md` with the `[plan]` prefix. No stop. |

A *known failure* is any of:

- **Can't be followed:** the spec contradicts itself or the code, so a criterion can't be met as written. A newer amendment that overrides older text is not a contradiction.
- **Needs an unlisted file:** a criterion or required check can't pass without editing a file outside Affected Files. This includes an existing test the change will break. Files that canon already admits without a row don't count.
- **Knowingly wrong result:** following the spec would produce a wrong result for an input or state the planner can name.

The planner must name evidence from the code for a stop. Suspicion, a better design, or a risk with no concrete failing case is not a known failure.

**2. What the planner does.** It still writes the full plan, following the spec as written, for every task in the run. That makes the human's "continue anyway" choice usable without another planning session. In each affected task's plan it adds a `Spec Problems` section: `## Spec Problems` on a first pass, or `### Spec Problems` inside the current round's reroute section. Each entry gives the problem, the affected criterion or check, the evidence, and a suggested spec change. In a reroute bundle, a problem that involves a sibling exempt from the amendment is recorded under an amended task, because the exempt task has no current amendment to fix; the planner never blocks the exempt task. It marks that task's plan `blocked` and the other tasks' plans `done`. It does not edit the spec.

**3. What canon does.** After a plan session, and before any evidence recovery or retry, canon stops if either holds for any task in the run:

- its plan status is `blocked`; or
- its current plan has a `Spec Problems` section with content, and either the session exited cleanly or that task's plan is `done`. This catches a planner that wrote the problem down but skipped or misreported its status.

"Current plan" means the whole file on a first pass. On a reroute it runs from the current round's heading to the next reroute-plan heading or the end of the file, so a `Spec Problems` heading at the wrong level is still found. The section counts at any heading level and ends at the next heading of the same or higher level. Headings inside code fences or HTML comments don't count, and neither does a section whose only content is `None` (with or without a period or a reason). A bundle sibling that is exempt from the reroute's amendment is judged by status alone.

The stop parks every task in the run at plan `blocked`, records an escalation for each, sets the exit reason and exits `2`. It applies under full-send too, and leaves the full-send setting on. Its text names the tasks with problems and the path to each `plan.md` and `spec.md` in the active task directory, then gives the ways forward. Every command names every task in the run:

- **Fix the spec and replan:** edit the spec, then `canon run <ids>`. The next run plans again without another spec review. During a reroute, edit the current round's amendment; do not start a new reroute.
- **Fix the spec and review it again first** (first pass only): for a change to behavior or scope. Run `canon task reset-spec-review <id>` for each task, then `canon run <ids>`.
- **Continue as planned:** the human accepts the plan as written. Record the decision as a `Human` row in the spec's Judgment Calls, run `canon task phase <id> plan done` for each task, then `canon run <ids>`. Canon offers this only when every task's plan would pass the plan phase gate. Otherwise it names the tasks whose plan is missing or incomplete and says the run must plan again first.

If a delicate task has full-send on, the stop adds the existing note that startup needs `--force`.

On a rerun, the planner removes `Spec Problems` entries that the spec now resolves. On a reroute it replaces the current round's plan section rather than adding a second one; earlier rounds stay untouched.

`canon task reset-spec-review` also returns a `blocked` plan to `pending`. Without this, a task waiting at the spec gate would still be reported as blocked at plan.

**4. Judgment calls made in the plan.** The plan gets a `Judgment Calls` section with the same columns as the spec's. It lists only choices the spec left open, and every row is `Author`. If there are none it says so. On a reroute the section sits inside the current round's section. QA lists these rows together with the spec's `Author` rows in `done.md` and, for single tasks, the PR body, and says which came from the plan. A plan without the section, such as one written before this change, counts as having none.

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| What stops the run | Any known failure | Direct contradictions only | Two of the three motivating cases were not labeled contradictions | `Human` |
| Full-send | Stops | Continue and report in the PR | Continuing would knowingly build the wrong thing; code review's `spec_gap` also stops under full-send | `Author` |
| Re-review after a first-pass spec fix | Optional; a plain rerun only replans | Always send the changed spec back through spec review | A missing-file fix doesn't need a review round, and the replan checks the spec again. The cost is that a larger edit can skip review if the human picks the short path | `Author` |
| Re-review after a fix during a reroute | Not offered; the run only replans | Send the amendment back through spec review | The earlier approval of the same round stays in the review file and could be read as the new verdict, and archiving the file breaks exempt siblings. The replan and code review still check the change | `Author` |
| Choices the spec leaves open | Recorded in the plan and shown at QA; no stop | Stop, or print them before implementation | They are common and defensible either way, so stopping would interrupt most runs. The cost is that the human sees them late | `Author` |
| Session fails but reported a problem | An explicit `blocked`, or `done` with the section, stops as a spec problem; an unfinished plan with the section is an agent failure | Treat every failed exit as an agent failure | The status command is a deliberate signal; a half-written plan is not | `Author` |
| Clearing the plan's `blocked` on re-review | `reset-spec-review` does it | Print an extra `canon task phase <id> plan pending` | One command can't be half-run, and a pending plan is what the reset already implies | `Author` |
| Detecting a stop | Status, backed up by the plan section | Status only | Agents have skipped the status command before, and the existing recovery would then advance a plan that says the spec is broken | `Author` |
| How much plan to write before stopping | The full plan | Stop at the first problem | The human can continue without paying for another session, and sees every problem at once | `Author` |
| Continuing anyway | Existing `canon task phase <id> plan done` | Add `plan` to `canon task accept` | It already works and keeps the artifact check. It writes no audit record, so the decision goes in the spec | `Author` |
| Bundles | One problem stops all tasks | Let the other tasks continue | They share a branch, and canon requires every task in a run to be at the same phase | `Author` |
| What the stop prints | Paths to the plan, not the problem text | Copy the entries into the escalation | Avoids parsing free text; the plan already holds the detail | `Author` |

## Non-Goals

- No automatic spec edits or amendments.
- No review step for plans (issue #68).
- No new verdict, status value, phase, setting or CLI flag.
- No change to planning in fast-tier runs (every task XS and not delicate), where one author writes the spec and plan together and can fix the spec directly. An XS task bundled into a full-tier run is planned separately, so the stop applies to it.
- No change to code review's `spec_gap` handling or to when `--reroute` is allowed.
- No parser or gate that checks the plan's Judgment Calls section.

## Acceptance Criteria

**The stop**

- [ ] AC-1: A plan session that exits `0`, fills in `plan.md` and marks plan `blocked` ends the run with exit `2`. Plan stays `blocked`, `implement` stays `pending`, no second agent session starts, and one new `escalations` entry has phase `plan`. Verify with a routing test that runs `runPlanPhase` and then `checkAndRoute` against a fake agent. Red-first: on the current code the plan becomes `done`.
- [ ] AC-2: The same stop happens when the session exits `0` with a non-empty `Spec Problems` section and plan left `in_progress`, and when it is marked `done`. Verify with two routing cases.
- [ ] AC-3: A planner that marks plan `blocked` but leaves `plan.md` as the template stays `blocked` and stops as in AC-1, rather than being reset to `pending`. Verify with a routing case. The text leaves out the continue commands and says why. A template plan that is not `blocked` still gets today's reset to `pending` and never reaches `implement` (existing behavior; keep or add a case).
- [ ] AC-4: Section detection follows part 3. Verify with unit cases: no section; content; `None`, `None.` and `None — reason`; heading inside a fence and inside an HTML comment; a first-pass section ignored on a later reroute; a section in the current round; the same section written one level too high after the current round's heading; `None` followed by another heading of the same level; a section only in an earlier round; an exempt sibling whose old plan has a section.
- [ ] AC-5: A non-zero session exit with plan `in_progress` and a `Spec Problems` section still parks as an agent failure. A non-zero exit with plan `blocked` stops as a spec problem, on a backend that returns its exit code rather than throwing. Verify with two routing cases.
- [ ] AC-6: In a two-task bundle where one plan is `blocked` and the other `done`, both end at plan `blocked` with an escalation, and the text names only the first as having a problem while every command names both. Verify with a routing case.
- [ ] AC-7: With `full_send: true` the run still stops, and `full_send` stays `true`. With a delicate full-send task the text includes the `--force` note. Verify with routing cases.
- [ ] AC-8: The stop's file paths point to the task's active directory: the main checkout on a first pass, the task worktree on a reroute. Verify both with test cases.

**Ways forward**

- [ ] AC-9: After a stop, `canon run <ids>` plans again. If the new plan has no problem, the run reaches `implement`; if the plan still has one, it stops again. Verify both with a fake agent.
- [ ] AC-10: The printed first-pass re-review commands work: `reset-spec-review` is accepted from plan `blocked`, leaves plan `pending`, and re-arms the spec gate as it does today; the next run enters `spec_review`. A plan that was `done` or `pending` keeps its status. Verify in the task CLI tests and the recovery-hint tests.
- [ ] AC-11: A reroute-round stop offers fixing the amendment and replanning, plus continuing when allowed, and no re-review. Rerunning after an amendment edit enters `plan` in the same round: the reroute count does not change. Verify with a test.
- [ ] AC-12: The printed continue commands work, with `Spec Problems` still in the plan, and the next run enters `implement`. Verify three cases: first pass; a reroute with the current round's plan section; and a reroute without it, where the stop omits the commands and `canon task phase <id> plan done` is refused. Include a bundle where one task's plan is incomplete, which also omits them.
- [ ] AC-13: The stop text offers `reset-spec-review` only on a first pass, and never suggests `--reroute` as a way forward. Verify by asserting on both texts. New hint sites are registered in `tests/recovery-hints.test.ts`.

**Prompts and artifacts**

- [ ] AC-14: The first-pass and reroute plan prompts state the three kinds of known failure, the evidence requirement, the four non-stop outcomes (including a failure already accepted by a `Human` row), the full-plan rule, the `Spec Problems` section for that prompt with its four fields, the `canon task phase <id> plan blocked` command for affected tasks and `done` for the others, the rule against editing the spec, and the cleanup rule for reruns. The reroute prompt also carries the exempt-sibling rule, and no line of it, including the per-task lines, still tells a rerun to append a second section for the same round. Neither prompt still says only to record a contradiction and continue. Verify with prompt tests and regenerated goldens.
- [ ] AC-15: The fast-tier combined spec-and-plan prompt is unchanged. Verify that `promptSpec` output for a fast-tier single task and bundle is byte-identical before and after the change, and pin its contradiction sentence in a test that also rejects `plan blocked`.
- [ ] AC-16: `.canon/templates/plan.md` has a `## Judgment Calls` section with the spec template's column names, and no `Spec Problems` heading. The reroute prompt asks for the same table inside the round section. Verify with a test.
- [ ] AC-17: The QA prompt and `.canon/templates/done.md` both say to list `Author` rows from the spec and the plan, including reroute rounds, and to mark the plan's rows. The QA prompt says the same for the PR body and treats a missing plan section as none. Verify with prompt tests and regenerated goldens.
- [ ] AC-18: `docs/pipeline-orchestrator.md` has a routing-table row for the plan stop and covers its ways forward, the canon-pipeline recovery guide has a matching section and contents entry, and `docs/decisions.md` records the rule and no longer says plan handling is tracked separately. `docs/product-context.md` names this stop in its recovery flow. The canon-pipeline skill and the `--full-send` flag row no longer say that full-send has no stop before the PR, and the canon-spec skill no longer says its feasibility check is the same as the planner's without noting that outcomes differ. Verify by reading, plus `grep -n "tracked separately (issue #150)" docs/decisions.md` returning nothing.

## Design

### Affected Files

| File | Change |
|---|---|
| `src/orchestrator/main.ts` | Plan stop in `checkAndRoute` before evidence recovery, with its text and escalation |
| `src/orchestrator/phases/plan.ts` | Keep a planner-set `blocked` when `plan.md` is still the template |
| `src/orchestrator/validation.ts` | Helper that reports whether the current plan has a non-empty `Spec Problems` section |
| `src/orchestrator/prompts/index.ts` | Separate the plan-phase feasibility wording from the fast-tier wording; fix the reroute banner and per-task lines that say to append |
| `src/orchestrator/prompts/templates/plan.md` | Stop rule, `Spec Problems`, `Judgment Calls`, and rerun cleanup |
| `src/orchestrator/prompts/templates/plan-reroute.md` | The same, inside the round section, with an exception allowing the current round's section to be replaced |
| `src/orchestrator/prompts/templates/qa.md` | Report the plan's judgment calls in `done.md` and the PR body |
| `src/task/index.ts` | `reset-spec-review` returns a `blocked` plan to `pending` and says so |
| `.canon/templates/plan.md`, `templates/.canon/templates/plan.md` | Add `## Judgment Calls` |
| `.canon/templates/done.md`, `templates/.canon/templates/done.md` | Judgment Calls to Confirm covers spec and plan rows |
| `.agents/skills/canon-pipeline/recovery.md`, `.claude/skills/canon-pipeline/recovery.md`, `templates/.agents/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | New recovery section and contents entry; `reset-spec-review` description |
| `.agents/skills/canon-pipeline/SKILL.md`, `.claude/skills/canon-pipeline/SKILL.md`, `templates/.agents/skills/canon-pipeline/SKILL.md`, `templates/.claude/skills/canon-pipeline/SKILL.md` | Full-send description and snag list name the plan stop |
| `.agents/skills/canon-spec/SKILL.md`, `.claude/skills/canon-spec/SKILL.md`, `templates/.agents/skills/canon-spec/SKILL.md`, `templates/.claude/skills/canon-spec/SKILL.md` | The XS feasibility check shares the planner's checklist, but the author fixes the spec instead of stopping |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Routing row, ways forward, `reset-spec-review` row, `--full-send` row |
| `docs/decisions.md` | New decision entry; update the pointer to issue #150 |
| `docs/product-context.md` | Name the stop in the recovery flow |
| `tests/run-task-safety-routing.test.ts` | Stop, bundle, full-send, exit-code and rerun cases |
| `tests/run-task-validation.test.ts` | Section-detection cases |
| `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json` | Prompt assertions and regenerated goldens |
| `tests/task-cli.test.ts` | `reset-spec-review` and continue-command cases |
| `tests/recovery-hints.test.ts` | Register the new hint sites and prove each printed command |
| `dist/cli/index.js`, `dist/orchestrator/run-task.js` | Rebuilt by `npm run build` |

### Interaction Dependencies

- **Verdicts:** plan has no verdict, and this adds none. `approved`, `approved_with_nits` and `sanctioned` at spec review lead to planning as today. `changes_requested` and `needs_re_review` routes never reach the new check. `spec_gap` stays a code-review verdict.
- **Recovery commands:** `canon task accept` does not support plan and already points to `canon task phase <id> plan done`. `--reroute` is refused at plan because implementation has not begun. `reset-code-review` is refused outside code review.
- **`canon watch`:** reports a blocked phase as an auto-block (exit `3`) once the run exits. No change needed.
- **Startup manifest check:** it still runs before the planner and blocks with its own message. Affected Files rows added as a fix are checked there on the rerun.
- **Usage limits and thrown agent failures:** these keep their own parks. The rerun plans again, so a problem found in the lost session is found again.
- **Older canon versions:** a project on an older CLI with the new templates gets the extra plan section and no stop.

### Data Model Changes

None. Existing `blocked` status and `escalations` entries are reused.

### Implementation Notes (non-binding)

`sliceRerouteRoundSection` in `src/orchestrator/validation.ts` already finds headings while skipping fences and comments, and can find the round heading. It ends a section only at the next h1 or h2, so it does not fit `Spec Problems` as is (see AC-4). `checkPhaseGate` can decide whether to offer the continue commands. Plan sessions are never stored, so recovery has no agent retry to cover. The QA block in `checkAndRoute` is the closest pattern for the stop, and `delicateFullSendForceNote` supplies the `--force` note.

## Validation Required

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test` — full suite
- [x] `npm run build` — commit any `dist/` changes
- [x] `npm run docs-refs-check`
- [x] `npm run sync-templates:check`

End-to-end tests: N/A, this is a CLI with no end-to-end suite.

## Docs Impact

`docs/architecture.md` (pipeline diagram and the blocking description) and `docs/codebase-map.md` may go stale. `docs/lessons-learned.md` has an entry to prune at the next sweep once this ships.

## Known Risks

- **Too many stops.** The author's read of 52 recently archived tasks found 4 or 5 that would have stopped. That is a judgment from the `[plan]` lines in those tasks' notes, not a measurement, and a planner told that it may stop could do so more often. The evidence requirement and the non-stop outcomes are the guard. If stops prove noisy, narrow the rule in the prompt; the routing does not depend on it.
- **Too few stops.** The planner may still describe a known failure as a mere risk, as in `watch-crash-not-step-done`. The prompt defines the stop by outcome rather than by the word "contradiction" for this reason. Code review remains the backstop.
- **A leftover section stops a resolved plan.** If a rerun fixes the plan but leaves old entries, canon stops again. That costs a rerun, or the human can continue with the printed command. The opposite error would be silent.
- **A spec edit can skip review.** The short path replans without spec review, and it is the only path during a reroute. On a first pass the stop text says when to choose the longer one.
- **The new rules don't apply to this task's own run.** The pipeline uses the installed canon version, so this takes effect after release and update.

## Human Test Plan

1. Start a small practice task whose spec asks for a change that can't work without touching something the spec leaves out.
2. Approve the spec and let canon plan it.
3. Expected: canon stops before writing any code, tells you which task has a problem and where to read about it, and lists the ways forward.
4. Correct the spec and run the task again.
5. Expected: canon plans again and moves on to implementation.
6. Repeat with a fresh task, and this time choose to continue as planned.
7. Expected: canon goes to implementation without planning again.
8. Run a task whose spec leaves a small choice open and let it finish.
9. Expected: canon does not stop, and the completion summary and draft PR list the choice the plan made.

---

## Spec Quality Checklist

- [x] Every AC states exactly how to verify it
- [x] Affected Files uses one heading under Design, with a specific change per row
- [x] Plan steps (fast tier) — N/A, full tier
- [x] Replaced behavior is framed as one replacement (AC-14: neither prompt still says only to record and continue)
- [x] Non-Goals rules out the most tempting scope expansions; AC-15 backs the fast-tier exclusion
- [x] Symbols named exist in the codebase
- [x] Known Risks covers the trickiest ACs
- [x] Human Test Plan uses product language only
- [x] Validation Required has checked entries
- [x] Bug fixes — N/A, this is a feature; AC-1 is red-first anyway
- [x] Refactors — N/A
- [x] Judgment Calls lists every call with its alternative and Decided by value
