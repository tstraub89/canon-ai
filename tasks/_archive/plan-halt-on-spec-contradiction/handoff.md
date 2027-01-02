# Implementation Handoff: plan-halt-on-spec-contradiction

> Author: implementer | Spec: `tasks/plan-halt-on-spec-contradiction/spec.md` | Plan: `tasks/plan-halt-on-spec-contradiction/plan.md`

## Changes

| File | What Changed |
|---|---|
| `src/orchestrator/main.ts` | Stops before plan evidence recovery, parks the bundle and prints recovery options using active artifact paths. |
| `src/orchestrator/phases/plan.ts` | Preserves a planner-set block even when the plan remains a template. |
| `src/orchestrator/validation.ts` | Recognizes problem sections in the active plan round and ignores hidden headings and empty sections. |
| `src/task/index.ts` | Moves blocked plans to pending on spec-review reset and reports the reset. |
| `src/orchestrator/prompts/index.ts`, `src/orchestrator/prompts/templates/plan.md`, `src/orchestrator/prompts/templates/plan-reroute.md` | Gives both separate plan prompts the stop rule and reporting, rerun and completion instructions. |
| `src/orchestrator/prompts/templates/qa.md` | Reads and reports plan judgment calls in summaries and single-task PR bodies. |
| `.canon/templates/plan.md`, `templates/.canon/templates/plan.md` | Provides the Judgment Calls table for a first-pass plan. |
| `.canon/templates/done.md`, `templates/.canon/templates/done.md` | Includes plan judgment calls in the QA summary. |
| `.agents/skills/canon-pipeline/recovery.md`, `.claude/skills/canon-pipeline/recovery.md`, `templates/.agents/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | Documents the plan stop and the available recovery paths. |
| `.agents/skills/canon-pipeline/SKILL.md`, `.claude/skills/canon-pipeline/SKILL.md`, `templates/.agents/skills/canon-pipeline/SKILL.md`, `templates/.claude/skills/canon-pipeline/SKILL.md` | Adds the plan stop to snag recovery and explains its effect under full-send. |
| `.agents/skills/canon-spec/SKILL.md`, `.claude/skills/canon-spec/SKILL.md`, `templates/.agents/skills/canon-spec/SKILL.md`, `templates/.claude/skills/canon-spec/SKILL.md` | Explains how combined fast-tier authoring resolves feasibility findings and how full-send can stop. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Documents plan routing, the spec-review reset and the operator's recovery choices. |
| `docs/decisions.md` | Records the plan stop decision and links it to the prior judgment-call and full-send decisions. |
| `docs/product-context.md` | Adds the plan stop to the recovery flow. |
| `tests/run-task-safety-routing.test.ts` | Exercises planner status, evidence recovery, exit precedence, bundle state, reruns and active paths. |
| `tests/run-task-validation.test.ts` | Pins Markdown and round scope for problem detection. |
| `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json` | Checks prompt contracts and templates, freezes the fast-tier output and updates plan and QA snapshots. |
| `tests/task-cli.test.ts` | Checks the reset command across blocked, done and pending plan states. |
| `tests/recovery-hints.test.ts` | Registers the printed commands and runs them through the task CLI and pipeline. |
| `dist/cli/index.js`, `dist/orchestrator/run-task.js` | Rebuilds and normalizes the shipped CLI and orchestrator. |

## Canon Governance

Provenance for this run is recorded in `tasks/plan-halt-on-spec-contradiction/status.json` under `canon`.

## Intent & Rationale

A plan reporting a concrete problem should reach the operator before evidence recovery can advance it to implementation. The stop uses the existing blocked status, escalation and phase gate. The same message builder feeds the console, escalation and exit reason. Bundles stay together, and the phase gate determines whether the operator can accept an existing plan.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| The shared heading scan checks the fence character and length and treats comment markers inside a fence as literal. The problem scanner finds the round boundaries itself, using the same round heading grammar as the gate and stopping at the next reroute plan heading. | The old scanner could misread a shorter fence nested inside a longer one or a comment opener in a code example. Scanning the whole round is needed to catch a misplaced h2 and allows the stop to recognize CRLF content even when the existing phase gate requires another planning pass. | AC-4 adds cases for fence nesting and comment markers inside fences, plus last same-round heading wins. |
| Used table-driven subprocess tests against real exits for the routing matrix, with fake CLI agents. The printed-command fixtures also cover same-round replanning. | The matrix exercises real exit 2 and keeps full pipeline bootstrapping to the cases that need it. The targeted routing suite finished in seconds. | AC-1 through AC-13 cover the same state and command contracts described in the plan. |
| The new stop is also named in the existing full-send decision. | That entry described an uninterrupted flow, so it now states which gates full-send clears and which failures still halt. | AC-18 restatement sweep. |

## AC Coverage

| AC | Status | Evidence |
|---|---|---|
| AC-1 | Met | `tests/run-task-safety-routing.test.ts` runs `runPlanPhase` and `checkAndRoute` against a fake planner. It asserts exit 2, plan blocked, implement pending, one agent call and one plan escalation. |
| AC-2 | Met | `tests/run-task-safety-routing.test.ts` exercises both in-progress and done plans with current problem entries. |
| AC-3 | Met | `tests/run-task-safety-routing.test.ts` distinguishes a planner-blocked template from the pending reset, and checks the incomplete-plan explanation and omitted continue command. |
| AC-4 | Met | `tests/run-task-validation.test.ts` covers no content, entries, None forms, heading boundaries, fences and comments, current versus earlier or later rounds, duplicate rounds, wrong heading level and exemption. |
| AC-5 | Met | `tests/run-task-safety-routing.test.ts` checks returned agy exit 3 with an in-progress plan, an explicit block and a done plan. Only the incomplete attempt uses the agent failure reason. |
| AC-6 | Met | `tests/run-task-safety-routing.test.ts` verifies both tasks park and get escalations, only the first task is named in the cause, and each command path covers both tasks. |
| AC-7 | Met | `tests/run-task-safety-routing.test.ts` checks full-send remains true and only the delicate case receives the startup force note. |
| AC-8 | Met | `tests/run-task-safety-routing.test.ts` checks a first-pass path and worktree-relative reroute paths, plus an unchanged main-checkout status in the reroute case. |
| AC-9 | Met | `tests/run-task-safety-routing.test.ts` relaunches the fake planner, checks a second stop while the entry remains and verifies a clean plan reaches implement. |
| AC-10 | Met | `tests/task-cli.test.ts` preserves done and pending and clears blocked. `tests/recovery-hints.test.ts` runs the printed reset and verifies the next run enters spec review and halts at the spec gate. |
| AC-11 | Met | `tests/recovery-hints.test.ts` edits the amendment, executes the printed command, checks planning ran in round 2 and confirms the stop offered the continue path and same-round replan. |
| AC-12 | Met | `tests/recovery-hints.test.ts` executes the printed phase commands and enters implement with the problem still in both complete plans. It verifies refusal for a missing round and suppression when a bundle sibling holds a template. |
| AC-13 | Met | `tests/recovery-hints.test.ts` registers the three command sites and checks the text on first-pass and reroute stops. Only the first pass offers re-review. |
| AC-14 | Met | `tests/run-task-prompts.test.ts` checks each decision rule, field and command in ordinary planning and both reroute round forms. It checks that exempt tasks lack blocked commands and reruns replace the current section. |
| AC-15 | Met | `tests/run-task-prompts.test.ts` pins the contradiction sentence and absence of the blocked command. Both fast-tier outputs matched byte for byte when rendered against base and final source in the same isolated checkout. |
| AC-16 | Met | `tests/run-task-prompts.test.ts` checks the plan template and reroute prompt against the spec template's header and checks the plan template lacks a Spec Problems heading. |
| AC-17 | Met | `tests/run-task-prompts.test.ts` checks `src/orchestrator/prompts/templates/qa.md` and `.canon/templates/done.md` for both sources, reroute rounds, planning attribution and missing sections. |
| AC-18 | Met | Read all affected guidance and mirrors. Verified the routing and recovery docs and confirmed `rg -n -F 'tracked separately (issue #150)' docs/decisions.md` returned no match. |

## Edge Cases Considered

- A template can be explicitly blocked. An incomplete bundle cannot be continued until all plans pass the existing gate.
- Ordinary non-zero returns leave an unfinished plan parked as an agent failure. A returned failure after a definitive planner result still reaches the plan stop. Thrown agent failures and incomplete usage-limit sessions retain their existing parks.
- Reroute detection uses the latest occurrence of the current round. Exempt siblings can contribute only through phase status. A manually accepted plan bypasses planning on the next run, so its retained entries do not reopen it.

## Blockers

- [scope] `docs/architecture.md` still lists non-zero planning exits under agent-session failures without the returned-exit precedence. `docs/patterns.md` describes the same precedence for QA and code review but omits the explicit plan block and done-with-problems case. These restatements need a docs follow-up because both files sit outside Affected Files.

## Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-1 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern=AC-1 tests/run-task-safety-routing.test.ts` | `123f2977590d56c12588874a6a2ac713abca3fc2` plus the test | The fake planner completed and set blocked. Recovery logged “Auto-advanced 'plan' for 'plan-problem' (was blocked; plan.md is populated).” Actual status was done, expected blocked. | The same filter passed after the fix. The final routing case also passes in the targeted matrix. |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | The base replay in an isolated checkout reproduced AC-1, both AC-2 branches, AC-3's template reset and AC-6's failure to park. Removing only the template guard returned pending for AC-3. `tests/run-task-validation.test.ts` asserts each visibility, None, exemption and round predicate as a boolean. `tests/recovery-hints.test.ts` extracts actual command strings, checks reset state and next phases, verifies omitted actions and enforces source registration. The recovery tests fail on the base because no plan-stop hint is emitted. `tests/task-cli.test.ts` on the base left the blocked plan blocked and passed both status-preservation cases. Base prompt tests failed on missing stop and reporting instructions. Both fast-tier snapshots matched the isolated baseline, including a separate comparison of the raw prompts. |
| Restatement sweep | Searched for `plan.*blocked`, `plan.*non-zero`, `non-zero.*plan`, `reset-spec-review`, `no interrupts`, `uninterrupted`, `no human checkpoint`, `same feasibility check`, `append.*reroute`, `reroute.*append`, `Judgment Calls to Confirm` and the issue-150 wording. Updated the prompts, guides and canonical skills and regenerated their mirrors. The precedence restatements in `docs/architecture.md` and `docs/patterns.md` are recorded above. The brief review-loop use of reset in `README.md` still applies. The fast-tier optional plan append and code-review amendment instructions describe different paths. |
| Sibling parity | Checked full-tier author dispatch for normal and reroute plans, the exempt-sibling status path, the fast-tier combined author dispatch, and Codex and agy returned-exit tracking versus thrown Claude errors. Review verdicts still route through the existing switches. The plan-specific stop precedes artifact recovery, while authored completions still pass the existing task CLI gate. Checked reset, same-round rerun and manual plan completion. QA covers plan rows in all completion summaries and in single-task PR bodies. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint completed. |
| `npm run type-check` | Pass | TypeScript check completed. |
| `npm test` | Pass | 2,903 passed and one skipped by its restricted-Git fixture guard. The final round-heading whitespace adjustment also passed the related suites below. |
| `npm run build` | Pass | Rebuilt both committed bundles. |
| `npm run docs-refs-check` | Pass | All references resolved. |
| `npm run sync-templates:check` | Pass | All canon-managed files matched their mirrors. |
| Targeted plan routing, parsing and recovery | Pass | 19 targeted cases passed on the final code. |
| Related prompt, validation, task CLI, recovery and reroute suites | Pass | 686 tests passed on the final code. |
| Fast-tier golden comparison | Pass | The single-task and bundle strings match the pre-change captures. |

## Ready for Review

- [x] All spec ACs met.
- [x] All applicable validation completed.
- [x] Deviations documented.

The spec's live-agent Human Test Plan remains for human review.

## Iteration 2 — addressing review round 1

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/validation.ts` | Preserves reroute gate evidence around inline spans, nested fences and mixed line endings. Uses the shared scan for problem headings and bodies, including indented headings and additional empty forms. |
| `tests/run-task-validation.test.ts` | Exercises both the approval gate and plan-stop detection against the reviewed inputs and nearby cases. |
| `src/orchestrator/prompts/index.ts`, `src/orchestrator/prompts/templates/plan.md`, `src/orchestrator/prompts/templates/plan-reroute.md` | Makes the evidence exclusions and admitted files explicit and removes entries that a human has accepted on a replan. |
| `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json` | Pins the full rules in all separate planning variants and updates their snapshots. |
| `.agents/skills/canon-pipeline/recovery.md`, `.claude/skills/canon-pipeline/recovery.md`, `templates/.agents/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | Points detached operators to the escalation containing the file paths and commands. |
| `dist/cli/index.js`, `dist/orchestrator/run-task.js` | Rebuilt both bundles from the revised scanner and prompts. |

### Findings addressed

- **1–2. Reroute gate scanning and coverage.** The shared scan checks backtick info strings, tolerates trailing carriage returns on fences, and tracks nesting for equal-length delimiters with info strings. Direct gate tests exercise both plan evidence and amendment review approval. They also preserve the shorter-fence and fenced-comment fixes. A separate run against pre-task source at `123f297` confirmed all three restored inputs passed before this feature.
- **3. Inline comment delimiters.** The scanner handles matched inline code spans before treating their content as HTML comment syntax. It also preserves the remainder of the body after a literal comment opener, so a later real problem still stops the plan.
- **4. Indented headings.** The plan problem heading and its closing boundary both allow up to three leading spaces. Cases assert a stop for an indented problem and continuation when an indented sibling follows `None`.
- **5. Empty forms.** The problem scanner disregards a thematic break by itself and recognizes `None found.`, `None identified.` and `None at this time.`. It still counts a distinct prose paragraph or list item after `None.` as content, as the review directs.
- **6–7. Planner instructions.** Both prompts remove problems accepted by a human, require a concrete failing case with evidence, and name the admitted task files, telemetry files and docs.
- **8–9. Optional cleanup.** Fixed the scanner comment and documented where a detached operator can find the full escalation after `canon watch`.
- **10. Documentation outside Affected Files.** The existing scope Blocker tracks the two precedence restatements in `docs/patterns.md` and `docs/architecture.md`.

### AC deltas

- **AC-4 — Met.** Added gate and section-detection regressions for the reviewed Markdown forms while preserving the previous round-scope and exemption cases.
- **AC-14 — Met.** The first-pass and both reroute prompt cases assert the evidence exclusions, admitted files and human-acceptance cleanup.
- **AC-15 — Met.** The combined fast-tier prompts passed both existing goldens. Regeneration changed only the three separate plan snapshots.

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | The original AC-1 red-first row still applies. The base replay also reproduced the two AC-2 branches, the AC-3 template reset and AC-6's failure to park. Removing only the template guard returned pending for AC-3. On iteration 2's pre-fix commit `006cb4d`, the added gate cases in `tests/run-task-validation.test.ts` lost the amendment heading, the plan heading, and the approval checkbox respectively. The added problem cases missed real headings after inline code and nested fences, missed indented headings, and returned true for indented sibling content and empty forms. The separate check with an inline comment opener in a None reason also missed the subsequent list entry. All now pass, and the guard cases for shorter fences, fenced comments and separate content after None still pass. `tests/run-task-prompts.test.ts` asserts the specific exclusions, admitted paths and accepted-entry cleanup in three separate prompts. The pre-fix prompt failed the required clause check. Removing either cleanup clause or the admitted-file list in an isolated copy also failed its assertion. The fast-tier goldens stayed byte-identical. `tests/recovery-hints.test.ts` extracts commands and tests reset, implement entry, same-round replanning and command omission. `tests/task-cli.test.ts` pins resetting only blocked plans, and failed that case on the task baseline. |
| Restatement sweep | Searched for `plan.*blocked`, `plan.*non-zero`, `non-zero.*plan`, `reset-spec-review`, `no interrupts`, `uninterrupted`, `no human checkpoint`, `same feasibility check`, `append.*reroute`, `reroute.*append`, `Judgment Calls to Confirm` and the issue-150 wording. In this revision also searched `now resolves`, `known failure`, `Spec Problems`, `unlisted file` and `the printed paths`. Both planner templates carry the cleanup rule and share the evidence rule. The recovery guide and its mirrors explain the persisted message, alongside the pipeline and product guides that already point to the stop and status. The existing scope Blocker covers the precedence restatements in `docs/architecture.md` and `docs/patterns.md`. The brief review-loop use of reset in `README.md` still applies. |
| Sibling parity | `src/orchestrator/validation.ts` shares heading visibility between plan problem detection and reroute evidence. Reroute spec-review and plan both use that evidence in manual completion and orchestrator recovery. These two gates retain their round-heading grammar and original artifact slices. Plan detection separately uses heading levels to bound Spec Problems in the active round, and the first-pass whole-file scope and reroute exemptions stay in place. Checked ordinary and reroute planning, returned exits versus thrown agent errors, review verdict routing, same-round replanning, explicit acceptance and bundle recovery. Separate planning prompts share the evidence rule. Fast-tier combined authoring keeps its own rule, and QA continues to report plan judgment calls in summaries and single-task PR bodies. |

### Re-run validation (only checks that re-ran)

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint passed. |
| `npm run type-check` | Pass | TypeScript checking passed. |
| `npm test` | Pass | 2,923 passed, 1 skipped by its restricted-Git fixture guard. |
| `npm run build` | Pass | Rebuilt and normalized both bundles. |
| `npm run docs-refs-check` | Pass | All references resolved. |
| `npm run sync-templates:check` | Pass | All canon-managed mirrors matched. |
| Targeted plan, reroute and recovery checks | Pass | 44 passed. The three reroute evidence regressions and the problem detection cases were run against the pre-fix scanner first. |

## Iteration 3 — addressing review round 2

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/validation.ts` | Adds the shared plan scaffold check and uses it in the phase gate. |
| `src/orchestrator/phases/plan.ts` | Uses the same check to reset an unfinished plan to pending while preserving an explicit block. |
| `src/orchestrator/main.ts` | Uses the shared check for evidence recovery. Withholds continue commands when a failed session left a bundle member's plan unfinished. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Document the additional completeness requirement after a failed plan session. |
| `tests/run-task-safety-routing.test.ts` | Exercises an untouched rendered scaffold and both clean and failed bundle returns with an in-progress sibling. |
| `tests/recovery-hints.test.ts` | Exercises a rendered adopter override and verifies that manual completion refuses it. |
| `dist/cli/index.js`, `dist/orchestrator/run-task.js` | Rebuilt both bundles. |

### Findings addressed

- **1. Untouched rendered plan.** The phase gate, successful-session reset and evidence recovery now recognize the scaffold produced by the existing task template resolver and renderer. An explicitly blocked task keeps its block and the stop explains why there is no continue command. Leaving an untouched scaffold in progress resets it to pending. The same guard refuses manual completion of a pristine adopter override with a rendered title.
- **2. Unfinished bundle sibling.** After a returned non-zero planner exit, canon counts siblings without a `done` or `blocked` plan as incomplete even when they have written text. The stop names the incomplete sibling and still lists the entire bundle in the replan command. A clean return keeps the phase-gate-based behavior. The tests run both cases with the same fake agy planner.
- **Optional findings 3–10.** Deferred for this tightening round. The existing scope Blocker records the documentation follow-up in `docs/architecture.md` and `docs/patterns.md`.

### AC deltas

- **AC-3 — Met.** The routing regressions use a rendered managed scaffold that the agent leaves untouched. They assert the blocked and pending outcomes and the absence of implementation advancement. The built CLI refused an artifact created by `canon task new` and accepted the same task after its plan was filled in. Raw and missing plans were also refused.
- **AC-12 — Met.** The recovery test verifies refusal for a rendered adopter override in a bundle. The new returned-exit cases verify that an unfinished sibling suppresses continue only when the session failed.

### Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-1 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='explicit block with populated plan' tests/run-task-safety-routing.test.ts` | `123f2977590d56c12588874a6a2ac713abca3fc2` with the current test in an isolated checkout | Evidence recovery logged that it auto-advanced the blocked plan. Actual `done`, expected `blocked`. | The same case passed in the targeted routing suite. |
| AC-3 and AC-12 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='rendered scaffold|bundle with an in-progress sibling|continue commands are omitted' tests/run-task-safety-routing.test.ts tests/recovery-hints.test.ts` | `bb8ab3ff4aab632b570e1393d720a0ad6b3e540e` with the regression tests | The blocked scaffold got continue commands. The in-progress scaffold advanced to done. Manual completion accepted a rendered override. The agy exit-3 bundle offered continue to the partial sibling. | All four regressions passed. The clean-exit bundle control retained its continue commands. |

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | The AC-1 baseline replay and this round's four regressions are recorded above. The scaffold routing case asserts the reset and subsequent evidence rejection separately, and the recovery hint test verifies CLI refusal from the blocked state. The agy cases hold statuses and artifact bodies fixed and assert the two different responses to exit 0 and exit 3. The clean-return control passed before and after. Prior coverage in `tests/run-task-safety-routing.test.ts` still checks AC-2, bundle state, full-send, paths and reruns. Round 2's pre-fix gate lost the amendment heading, plan heading or approval checkbox in the three reviewed cases. The earlier Markdown and round-boundary cases in `tests/run-task-validation.test.ts` still exercise the problem detector and gate directly. `tests/run-task-prompts.test.ts` pins the evidence exclusions, admitted files and accepted-entry cleanup, which failed when removed, as well as both fast-tier goldens. `tests/recovery-hints.test.ts` exercises the emitted commands and checks the next phase. `tests/task-cli.test.ts` pins clearing a blocked plan on spec-review reset and preserving the other statuses. |
| Restatement sweep | Searched for `every plan passes`, `continue.*phase gate`, `isTemplateUnfilled`, `isPlanTemplateUnfilled` and `isPristineTaskArtifact` this round. Updated the pipeline guide and its mirror with the failed-session condition. The recovery skill already requires complete plans. Prior sweeps covered plan and failure precedence, reset commands, full-send claims, reroute append wording and QA judgment calls. Their out-of-scope precedence hits in `docs/architecture.md` and `docs/patterns.md` remain in the existing Blocker. |
| Sibling parity | The plan post-session check, evidence recovery and manual completion all use the rendered scaffold check. The plan-stop hint also goes through the manual phase gate. The existing resolver compares against the supervising project's managed or overridden template, and the artifact and metadata still come from the active task directory. Reroute gates still require current-round evidence and honor exemption. The failed-exit status requirement applies to the continue hint for the whole bundle. Clean exits still allow artifact-based recovery, and a returned exit with explicit plan block still takes the spec-problem stop. Fast-tier combined authoring, other phase template detectors, stop paths, and QA plan-call reporting retain their prior contracts. |

### Re-run validation (only checks that re-ran)

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint passed. |
| `npm run type-check` | Pass | TypeScript checking passed. |
| `npm test` | Pass | 2,925 passed, 1 skipped by its restricted-Git fixture guard. |
| `npm run build` | Pass | Both committed bundles rebuilt. |
| `npm run docs-refs-check` | Pass | All references resolved. |
| `npm run sync-templates:check` | Pass | All canon-managed files matched their mirrors. |
| Targeted plan, reroute and recovery checks | Pass | 24 passed. |
| Built CLI scaffold check | Pass | `canon task new` created the artifact. `plan done` refused the untouched, raw and missing artifacts and accepted the filled plan. |

## Iteration 4 — addressing review round 3

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/validation.ts` | Preserves the combined XS completion gate by applying the rendered-scaffold check only when the task is not eligible for combined planning. |
| `src/orchestrator/main.ts` | Checks the scaffold directly for an XS member at a separate plan stop before offering bundle continuation. |
| `tests/run-task-safety-routing.test.ts` | Covers all-XS auto-advance through spec review and withheld continue commands for an untouched XS scaffold in a full-tier bundle. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Documents the scaffold requirement for continuing after a separate plan stop. |
| `dist/cli/index.js`, `dist/orchestrator/run-task.js` | Rebuilt both shipped bundles. |

### Findings addressed

- **Finding 1, fast-tier bundle split.** The individual phase gate uses the existing XS and delicate policy to preserve combined planning. The full-tier plan stop still refuses to offer continuation when an XS sibling has an untouched scaffold. Plan-session reset and evidence recovery retain the scaffold check, as do standalone separately planned tasks. Both fast-tier bundle members reached implement in the same run. The mixed-tier fixture named the XS plan as incomplete, parked both tasks and printed the replan command for the bundle.
- **Nonblocking observations.** Deferred as the review directs. The existing scope Blocker covers the precedence documentation in `docs/architecture.md` and `docs/patterns.md`.

### AC deltas

- **Fast-tier non-goal — restored.** The regression enters the production fast-tier `runSpecReviewPhase` path and checks that both tasks end at `implement`. The same fixture passed against the pre-task implementation.
- **AC-3 and AC-12 — Met.** The full-tier stop checks the untouched XS scaffold independently of the individual phase gate. The test verifies omitted continue commands and a replan command naming both tasks. A separate smoke run with the built CLI verifies the individual gate still refuses raw and missing plans for XS, and that a delicate XS task still rejects a rendered scaffold.

### Regression evidence

| Case | Ran against | Observed result |
|---|---|---|
| Fast-tier bundle | `97914a93f9300b28cb9d18daeaa20795d0c8312d` with the new test | Spec review marked the first plan done and then threw `check-phase-gate: plan.md is still the unfilled template` for the second task. |
| Fast-tier bundle | Pre-task `123f2977590d56c12588874a6a2ac713abca3fc2` in an isolated checkout, then the final code | Both tasks reached implement in both runs. |
| Full-tier bundle with XS sibling | With the combined gate fix applied and the stop-specific scaffold check omitted | The stop printed a continue command for the untouched XS plan. With the complete fix it named the plan as incomplete and omitted the commands. |

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | The original AC-1 red-first evidence still applies. Earlier baseline and mutation checks show that `tests/run-task-safety-routing.test.ts` catches evidence advancing a blocked plan, losing the AC-3 reset, and continuing a bundle with an unfinished sibling after a failed session. The new fast-tier regression catches the gate throw on the previous implementation. Removing the stop-specific part of this revision exposed the incorrect continue command in the new mixed-tier case, as recorded above. The other routing cases cover clean and failed stops, bundle and full-send state, paths and reruns. `tests/run-task-validation.test.ts` pins section visibility and round scope and catches malformed reroute slicing that dropped valid approval or plan evidence. `tests/recovery-hints.test.ts` exercises re-review, replan, phase completion, and omitted commands and refusal for an incomplete plan. `tests/task-cli.test.ts` checks status-specific spec-review reset behavior. `tests/run-task-prompts.test.ts` checks explicit prompt rules and both original fast-tier goldens. |
| Restatement sweep | Searched for `every plan passes`, `continue.*phase gate`, `isPlanCombined`, `isPlanTemplateUnfilled`, and separate plan phase references. The pipeline guide and its mirror now name the scaffold requirement alongside the phase gate. The recovery skill's existing completeness wording remains accurate. Prior sweeps covered failure precedence, reset commands, full-send, reroute writing, QA judgment calls and the issue-150 reference. The earlier scope Blocker records the out-of-scope restatements in `docs/architecture.md` and `docs/patterns.md`. |
| Sibling parity | Checked the fast-tier approval caller in `src/orchestrator/phases/spec-review.ts`, the manual task phase gate, and the separate planning routes in `src/orchestrator/phases/plan.ts` and `src/orchestrator/main.ts`. The task-level gate preserves combined XS auto-advance and retains raw-template, missing-file and reroute checks. The separate-plan stop uses bundle context and checks a rendered scaffold for XS, while the post-session reset and evidence recovery still check all separate plans. Delicate XS still requires a filled plan. The returned-exit status condition, worktree paths, spec reset, same-round rerun, existing review routes and QA reporting remain as tested earlier. |

### Re-run validation (only checks that re-ran)

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint passed. |
| `npm run type-check` | Pass | TypeScript checking passed. |
| `npm test` | Pass | 2,927 passed, 1 skipped by its restricted-Git fixture guard. |
| `npm run build` | Pass | Both committed bundles rebuilt. |
| `npm run docs-refs-check` | Pass | All references resolved. |
| `npm run sync-templates:check` | Pass | All canon-managed files matched their mirrors. |
| Targeted plan, reroute and recovery checks | Pass | 24 passed, including both bundle cases. |
| Built CLI scaffold check | Pass | Non-delicate XS accepted the rendered scaffold and refused missing and raw plans. Delicate XS refused the rendered scaffold. |
