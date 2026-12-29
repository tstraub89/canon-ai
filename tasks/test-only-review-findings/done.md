# Completion Summary: test-only-review-findings — Let projects carry test-only code review findings to QA

> For the human. This is what you need to know.

## What Changed

Projects can now opt in to letting test-only review findings go to QA instead of back to the implementer. With the new setting `code_review.test_findings` set to `"carry"`, a code review approves when the only problems left are test gaps: a missing or weak test around correct product code. Each gap is written into the review with the product code that shows the behavior is right. QA then lists each gap as a follow-up for you to decide on, and the task moves on without another fix pass.

The default is still `"block"`, so projects that don't set it see no change. Carry never applies to delicate tasks. Some test problems still block even with carry on: a failing or flaky check, a test that could hide a broken feature, a removed or weakened existing test, missing red-first evidence for a bug fix, or a task whose deliverable is only tests. The product code always gets its full review, including the code-quality pass, even when only test gaps were found. The setting is read from the main checkout, so a worktree copy can't loosen the review. An invalid value stops `canon run` at startup, `canon doctor` shows a "Code review config" check in every provider, and each review round prints which mode it used.

## Files Changed

- `src/orchestrator/docs-freshness.ts` — parses and loads `code_review.test_findings`, with defaults and hard errors for invalid values.
- `src/orchestrator/policy.ts` — main-checkout reader with warn-once unknown-key handling, and the effective-mode decision (delicate tasks override carry).
- `src/orchestrator/main.ts` — validates the section at startup in all providers, except plain `--ship`.
- `src/orchestrator/phases/code-review.ts` — reads the setting from the main checkout before the cold lens starts, applies the bundle-wide delicate override, prints the mode line.
- `src/orchestrator/prompts/index.ts` — passes the effective mode to the foreman template and keeps carried gaps through the round 3+ tightening rule.
- `src/orchestrator/prompts/templates/code-review-foreman.md` — carry-only rules: the test-gap class and its blocking cases, verdict rules, Stage 2 after a Stage 1 gap, and how to record carried gaps. The default render is unchanged.
- `src/orchestrator/prompts/templates/qa.md` — maps carried gaps in the final review round to untracked `risk` follow-ups, and leaves their Partial criteria out of the dropped-AC count.
- `src/cli/commands/doctor.ts` — adds the "Code review config" check.
- `.claude/agents/code-review-anchored.md`, `templates/.claude/agents/code-review-anchored.md` — the anchored lens runs Stage 2 after a failed Stage 1 only when the foreman asks.
- `.canon/templates/review.md`, `templates/.canon/templates/review.md` — qualify the Stage 1 gate, its Self-Check box and the round 3+ note for carry mode.
- `.canon/README.md`, `templates/.canon/README.md` — document the setting.
- `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` — document the setting and its blocking cases, and qualify the round 3+ text.
- `README.md` — documents the setting beside the other config sections.
- `docs/decisions.md` — qualifies the two existing review decisions and adds a new entry with the decision, evidence and blocking cases.
- `tests/docs-freshness.test.ts`, `tests/run-task-codex-config.test.ts`, `tests/run-task-code-review.test.ts`, `tests/run-task-prompts.test.ts`, `tests/red-first-evidence-template.test.ts`, `tests/cli.test.ts` — coverage for each acceptance criterion.
- `tests/run-task-prompts.golden.json` — four new carry goldens; three QA goldens updated. The eight default goldens are unchanged.
- `dist/cli/index.js`, `dist/orchestrator/run-task.js` — rebuilt output.

## How to Test

1. In a project with no `code_review` setting, run `canon doctor`. Expected: the "Code review config" check passes and says code review uses canon's defaults.
2. Add `"code_review": { "test_findings": "carry" }` to the project's canon config and run `canon doctor` again. Expected: the check passes and shows `carry`. Change the value to a misspelling. Expected: the check fails, lists the allowed values, and `canon run` stops before any phase starts.
3. With carry on, run a normal task whose spec asks for a test. Make the feature work but leave the test missing or weak. Expected: the review approves with nits, the task goes to QA, and the QA summary has a follow-up starting "Test gap:".
4. Open that review. Expected: it includes a full code-quality section, and each carried gap cites the product code where the behavior was checked.
5. Run a delicate task with carry on. Expected: the run says it is using strict review, and test gaps block as they do today.
6. Leave the setting unset and run any task. Expected: no change from today's review behavior.

## Test Results

QA did not run any checks itself. The results below come from the handoff's final validation and the reviewer's runs.

| Check | Result | Notes |
|---|---|---|
| Lint | Pass | Handoff, iteration 2 re-run. |
| Type-check | Pass | Handoff, iteration 2 re-run. |
| Unit tests | Pass | Handoff full suite (iteration 1): 2,629 passed, 1 skipped, 0 failed. Iteration 2 re-ran only the affected files: 168 passed. The round 2 reviewer's full `npm test` in a scratch clone at `6a3cb9d` reported 2,630 passed, 0 failed. The count differs from the handoff's and no full run was recorded after iteration 2 by the implementer. |
| E2E tests | Skipped | Spec: canon-ai has no UI surface. |
| Build | Pass | Handoff, iteration 2 re-run; `dist/` rebuilt. |
| Template sync (`npm run sync-templates:check`) | Pass | Handoff, iteration 2 re-run. |
| Docs refs (`npm run docs-refs-check`) | Pass | Handoff, iteration 2 re-run. |

## Human Verification Required

No `human_pending` validation checks remain. Every row in the latest Validation Outcomes is Pass. The items below are behavior the test suite cannot show. They come from the spec's Human Test Plan, and I could not confirm them:

- **Carry on a real review.** No carry-mode review has run on a real task. Every carry behavior is tested on prompt text, not on what a reviewer does. Spec steps 3 and 4: a feature that works with a weak test should be approved with nits, and the review should include the Stage 2 pass and cite product code for each carried gap.
- **Delicate override.** Spec step 5: a delicate task with carry on should say it is using strict review. The mode-line test covers the output, not the live run.
- **Health check output.** Spec steps 1 and 2 are covered by doctor tests. Confirm how the check reads in a real project.
- **Outcome over time.** Spec step 6 (after about ten tasks, compare how many went back for test problems only, and whether any carried gap should have caught a shipped bug) cannot be checked yet.

## Proposed Changelog

- **Projects can let test-only review findings go to QA instead of back to the implementer.** Set `code_review.test_findings` to `"carry"` in the project's canon config file to approve a code review whose only remaining problems are test gaps. Each gap is recorded in the review and listed as a QA follow-up, and the task moves on without another fix pass. Product code still gets its full review. Delicate tasks and tasks with product or spec problems still block. The default is `"block"`, so nothing changes unless you set it.
- **`canon doctor` reports the code review setting.** It shows a "Code review config" check in every provider and fails on an invalid value. `canon run` stops at startup when the value is invalid.

No breaking change: the default behavior and the rendered reviewer prompt are unchanged when the setting is absent or `"block"`.

## Judgment Calls to Confirm

- A handoff whose Test integrity row claims coverage the tests don't give can be carried. Alternative: block it, because the handoff is untrue. Chosen because the claim usually comes with the weak test, so blocking it would leave the setting with little effect. The Restatement sweep and Sibling parity rows still block.
- An existing test that was removed, skipped or loosened blocks, unless the spec called for it. Alternative: carry it like any weak test. Chosen because a silenced test may have caught a real regression.
- A round with both test gaps and a blocking finding sends everything back together, as today, for every task in a bundle. Alternative: send back only the blocking finding and carry the rest.
- The foreman alone classifies test problems, and the anchored lens always runs Stage 2 when carry is on. Alternative: the lens classifies Stage 1 gaps and runs Stage 2 only when all of them are test gaps. Chosen so one place holds the definition; the cost is Stage 2 work on rounds that go back anyway.
- Carried gaps are out of scope for a human reroute, and the new review judges the tests again. Alternative: make them binding on the reroute, unless the amendment names them.
- A bundle with one delicate member runs strict as a whole. Alternative: decide per task.
- The setting is read from the main checkout, like the `codex` and `agy` sections. Alternative: read the task's own checkout, like `ship`.
- QA labels a carried gap as an existing `risk` row with a "Test gap:" prefix. Alternative: a new `test` category, which would change the Follow-ups parser, template and gate.
- Code decides whether carrying is allowed, and the reviewer agents classify findings. Alternative: a code gate that parses `review.md` for the classification. Chosen because a parser can only check that the words are present, not that a gap is test-only.
- This task is not marked delicate, even though it touches the review verdict. Alternative: mark it delicate. Chosen because the default prompt is pinned by golden tests, the other shared text does nothing unless carry is on, phase routing doesn't change, and the size already gets a full spec review.

## Decisions Made

- **Dropped ACs = 1.** Only AC-14 counts: the first docs insertion split the Gemini settings section, and round 1 found it. AC-5 and AC-9 to AC-12 were Partial in round 1 because their tests were missing, not because the behavior was missing, so I did not count them as dropped. Round 2 marks all sixteen ACs Met.
- **Docs Impact not edited by QA.** The spec's Docs Impact assigns QA four docs: `docs/product-context.md`, `docs/architecture.md`, `docs/codebase-map.md` and `docs/patterns.md`. The QA prompt limits QA's permanent-doc edits to contradicted references, and none of these contradict the change. I did not add the new rows; they are a `scope` follow-up for the operator.
- **Stale-reference scan.** I searched the permanent docs, `README.md`, and `.canon/templates/review.md` for the old wording ("always code-bug", "test problems always block", "skip Stage 2 entirely", and similar). The one hit, `.canon/templates/review.md:9`, is already qualified in place. No other contradicting statement was found.
- **Round 2 nits left in place.** Round 2 approved with nits. QA does not edit product code or tests, so the ten open nits are listed as untracked `nit` follow-ups instead of being fixed.
- **Review count not reconciled.** `status.json` records `changes_requested_total: 2`. `review.md` documents one changes-requested review round (round 1) and a pre-flight rejection of the handoff, which the review says was not a review round. I could not account for the second count from the files.
- **Root Cause classes.** The commented-out round heading in the review template is classed as `context-conflicting`, because QA's prompt did not say to ignore headings in HTML comments, and that heading matches the form QA reads for the last round. The other five round 1 findings are `execution`: the context was adequate, and the implementation got them wrong.
- **Spec verdict.** The first spec_review verdict was `approved` (`status.json`: `iterations_total` 1, no changes requested).
- **Lessons.** I appended one entry to `tasks/test-only-review-findings/lessons.md`. I did not edit `docs/lessons-learned.md`.

## Open Questions

- Should the ten untracked round 2 nits be fixed before `--pr`, or deferred? They are small wording and test-assertion items. Round 2 approved with nits, so the pipeline does not require a fix.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| nit | `README.md:492`: "Set the `"code_review.test_findings"` key" reads as a flat JSON key, and a flat key leaves the mode at `block`. Name `test_findings` under `code_review`, as the nested example below it shows. | untracked |
| nit | `src/orchestrator/prompts/index.ts:735`: the round 3+ line tells the foreman to record every `test-gap` under the carried heading, without saying this applies only when the round carries gaps. Add that qualifier. | untracked |
| nit | `.canon/templates/review.md:43`: the Stage 1 Fail checkbox says "skip Stage 2" with no exception. The note two lines below has the exception. Qualify the checkbox the same way. | untracked |
| nit | `docs/pipeline-orchestrator.md:271` and `README.md:435`: two sentences about which config checks still run or fail do not mention the Code review config check. Neither is false. Add the new check. | untracked |
| nit | `docs/pipeline-orchestrator.md:290`: two blank lines before the new heading. | untracked |
| nit | `tests/run-task-prompts.test.ts:837`: the "Never use an H2" clause, the "report every test problem as a `code-bug`" clause and the fallback for a skipped Stage 2 are pinned only by goldens. Add explicit assertions. | untracked |
| nit | `tests/run-task-prompts.test.ts:1208`: one pattern matches both the quality-log and root-cause sentences, so each is protected only by its golden. Split the pattern. | untracked |
| nit | `tests/run-task-prompts.test.ts:1202`: the new `risk`-row assertion is a substring of the next assertion, and the older carried-heading assertion is now redundant. | untracked |
| nit | `tests/run-task-code-review.test.ts`: the plain `block` pattern also matches the delicate-override line, and the invalid-setting test creates a task it never uses. | untracked |
| nit | `tasks/test-only-review-findings/handoff.md`: the Iteration 2 Test integrity row covers only that round's two test files, not the whole branch. Restate it for the branch. | untracked |
| scope | The spec's Docs Impact asks QA to update `docs/product-context.md`, `docs/architecture.md`, `docs/codebase-map.md` and `docs/patterns.md` (the Review and Verdict terms, the code review step, the config loader and doctor rows, and the config-section lists). The QA prompt limits QA's permanent-doc edits to contradicted references, so these were not edited. | post-ship |
| observation | Run `npm test` on the final head before `--pr`. The handoff's 2,629 count predates iteration 2, and the round 2 reviewer's scratch run reported 2,630. | untracked |
| observation | Run the spec's Human Test Plan steps 3 and 4 on one non-delicate task before turning carry on in an adopter project. No carry-mode review has run on a real task yet. | untracked |
| observation | A project that sets `"carry"` without refreshing its canon-managed files keeps today's verdict rules, because its installed reviewer charter still says to skip Stage 2. A doctor warning for a stale charter would make this visible. | untracked |

## Quality Log

- Spec verdict: approved
- Human reroute?: No
- Dropped ACs: 1
- Validation gaps: 0
- Notes: Round 1 requested changes (six blocking findings, mostly missing test assertions and one docs section split); round 2 approved with nits, and the ten open nits are listed as follow-ups.

## Root Cause

- `execution`: the new docs section was inserted between the Gemini intro and its model table, splitting the `#gemini-settings` section, and the placement was not re-checked after insertion.
- `execution`: the round 3 carry golden was built from a one-iteration state, so it rendered Round 2; the fixture was not checked against the state its name claims.
- `execution`: the carry-prompt rules were pinned only by goldens, not by the explicit assertions AC-9 to AC-12 call for.
- `execution`: the worktree-config test called the helper directly, so no test showed the phase ignores the worktree copy (AC-5).
- `execution`: the handoff's Test integrity row claimed verdict-rule and round 3 coverage the tests did not give.
- `context-conflicting`: the review template keeps a commented-out `## Round N` heading in the form QA reads for the last round, and QA's prompt did not say to ignore headings inside HTML comments.

Maintenance: lessons-learned.md plus this task’s fragment have 26 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
