# Spec: test-only-review-findings — Let projects carry test-only code review findings to QA

> Written by: Claude | Review by: spec reviewer
> Status: approved

## Problem

Today every problem a code review finds in a test sends the task back to the implementer. The foreman prompt says "Test-integrity findings are always code-bugs", and any `code-bug` means `changes_requested`. A missing or weak test in an otherwise correct change therefore costs a full fix pass and a full re-review.

For some projects that trade is poor. One adopter's 45 tasks from December 2026 were measured from their review files and invocation telemetry:

- Non-delicate tasks had 62 `changes_requested` rounds. In 10 of them every blocking finding was about tests.
- Those 10 rounds cost about 2.5 hours of agent time (median about 8 minutes each, two outliers of 34 and 49 minutes).
- None of the 10 re-reviews found a product bug that was already there. One of the test-fix passes introduced a new product bug.

The sample is small and from one project, so it supports an opt-in, not a new default.

A project can't switch this off with its own rules today, because they would contradict canon's prompt. There is also a trap in a simple verdict change: a missing test usually fails Stage 1, and a failed Stage 1 skips the anchored lens's Stage 2 code-quality review. Approving at that point would ship product code that never had its full review.

## Decision

Add an opt-in setting, `code_review.test_findings`, to the project's canon config, with two values:

- `"block"` (default): today's behavior, unchanged.
- `"carry"`: when the only problems left are **test gaps** (defined below), the verdict is `approved_with_nits`. Each gap is recorded in `review.md` and QA lists it in the Follow-ups table. The task does not go back to the implementer.

With `"carry"`, three limits hold:

1. **The product code still gets its full review.** The anchored lens runs Stage 2 even when Stage 1 has gaps, and no review is approved unless Stage 2 ran.
2. **Some test problems still block.** See the definition below.
3. **Delicate tasks stay strict.** If any task in the run is delicate, the run behaves as `"block"`.

### What counts as a test gap

A finding is a test gap only if **all** of these are true:

- Fixing it needs changes only in test code: test files, fixtures, mocks, snapshots or helpers used only by tests.
- A reviewer has confirmed from the product code, not from the weak or missing test, that the behavior the test should cover is correct, and can cite `file:line` for it.
- None of the blocking cases below applies.

Typical test gaps: a test the spec asked for is missing; a test passes with or without the change; an assertion is weaker than the acceptance criterion; the handoff's Test integrity row claims coverage the tests don't give. This includes tests that an acceptance criterion asks for by name, as long as they cover this task's product behavior. A project rule that requires tests is judged the same way.

These always block, even when the fix is only in test code:

- A required check failed, was not run, or can't pass, including a new test that fails, is flaky, or doesn't type-check.
- The covered product behavior is wrong or can't be confirmed from the code. This includes a mock or fixture that differs from the real dependency in a way that could hide a feature not working.
- Red-first evidence the spec requires for a bug fix is missing or invalid.
- The change removed, skipped or loosened an existing test or assertion and the spec didn't call for it.
- The task's deliverable is the tests themselves: its Affected Files list only test code or test tooling.
- A file outside the spec's scope was changed and has to be reverted, even if it is a test.

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Who gets the new behavior | Opt-in setting, default unchanged | New default for every project | The evidence is 10 rounds from one project, and other projects may rely on strict tests | `Human` |
| Delicate tasks | Always strict | Let the setting apply everywhere | A missed bug there costs far more than one fix pass | `Human` |
| Test that could hide a broken feature | Blocks | Carry with a warning | The point of the setting is to skip test polish, not product risk | `Human` |
| Who fixes carried gaps | Nobody in the pipeline; QA lists them and the human picks | QA or a small extra pass fixes them | A fix after review would ship unreviewed changes | `Human` |
| Missing red-first evidence on a bug fix | Blocks | Treat as a test gap when the fix reads correct | For a bug fix, the failing-then-passing run is the only proof the diagnosed cause was the real one. Reading the code can't replace it | `Human` |
| Handoff claims test coverage that isn't there (contradicted Test integrity row) | Can be carried | Block, because the handoff is untrue | It almost always accompanies a weak or missing test, so blocking it would leave the setting with little effect. Contradicted Restatement sweep and Sibling parity rows still block, because they are about product code and docs | `Author` |
| Existing test removed, skipped or loosened | Blocks unless the spec called for it | Carry it like any weak test | A silenced test may have been catching a real regression | `Author` |
| Round with both test gaps and a blocking finding | Everything goes back together, reported as today, for every task in a bundle | Send back only the blocking finding and carry the rest | The run is making the trip anyway, and the implementer's instructions need no change | `Author` |
| Who classifies test problems | The foreman alone. The anchored lens always runs Stage 2 when carrying is on | The lens classifies Stage 1 gaps and runs Stage 2 only when all of them are test gaps | One place holds the definition, and a cautious lens can't cost the round the setting is meant to save. The price is some Stage 2 work on rounds that go back anyway | `Author` |
| Carried gaps when the human reroutes the task later | Out of scope for the reroute, like nits; the new review judges the tests afresh | Make them binding on the reroute | Matches the decision that the human picks which gaps to fix. They can name one in the amendment | `Author` |
| Bundle with one delicate member | Whole bundle is strict | Decide per task | Bundles share one review session and one diff, and delicate already applies to the whole bundle elsewhere | `Author` |
| Which copy of the config is read | Main checkout, like the `codex` and `agy` sections | Task's own checkout, like `ship` | A worktree task can't loosen its own review by editing its copy | `Author` |
| How QA labels a carried gap | Existing `risk` category, text starting "Test gap:" | New `test` category | A new category changes the Follow-ups parser, template and gate for a label the prefix already gives | `Author` |
| How the rules are enforced | Code decides whether carrying is allowed; the reviewer agents classify findings | A gate in code that parses `review.md` for the classification | Whether a gap is test-only is a judgment about code. A parser could only check that the words are present | `Author` |
| Delicate flag for this task | No | Yes, because it touches the review verdict | The default foreman prompt is pinned byte-for-byte by golden tests, the other shared text does nothing unless carrying is on, phase routing doesn't change, and the size already gets a full spec review | `Author` |

## Non-Goals

- No change to the default behavior or to canon-ai's own config. canon-ai keeps `"block"`.
- No change to phase routing, the verdict list, loop caps, or the code review pre-flight. The change does not edit `src/orchestrator/main.ts` beyond startup validation of the new section.
- No automatic fixing of carried gaps, and no new phase.
- No carrying of documentation, lint or other non-test findings.
- No change to the cold lenses. They keep reporting test problems as they do now.
- No environment variable or per-task override for the setting.

## Acceptance Criteria

**Setting**

- [ ] AC-1: The config accepts an optional `code_review` object with an optional `test_findings` of `"block"` or `"carry"`. A missing file, section or key means `"block"`. Unit tests cover each case.
- [ ] AC-2: An invalid section (`code_review` not an object, or `test_findings` any other value, including `null` and `true`) is a hard error whose message names the key, the received value and the allowed values. Unknown keys inside the section only warn, as `code_review.<key>`. The docs-freshness loader does not report `code_review` as an unknown top-level key. Unit tests cover each.
- [ ] AC-3: `canon run`, including `--dry-run`, validates the main checkout's section at startup in all three providers and stops before any phase when it is invalid. Plain `--ship` neither reads nor validates it. Tests cover an invalid value in mixed, claude and gemini mode, and a plain `--ship` that gets past validation.
- [ ] AC-4: `canon doctor` shows a separate "Code review config" check in every provider: pass with canon defaults when the file or section is absent, pass naming the configured value, warn on unknown keys, fail on an invalid section. Unit tests cover the four outcomes and that the check appears in gemini mode, where the Codex config check does not.

**When carrying applies**

- [ ] AC-5: Each code review round reads the setting from the main checkout before the cold lens starts. An unreadable or invalid setting stops the round before any reviewer is launched. A differing copy in the task's worktree has no effect. Tests cover both.
- [ ] AC-6: Carrying applies only when the setting is `"carry"` and no task in the run has `delicate: true`. Tests cover: carry with a plain task, carry with a delicate task, carry with a bundle in which only one member is delicate, and block with a plain task. Only the first produces the carry instructions.
- [ ] AC-7: Each code review round prints one line with the effective mode, and says so when a delicate task overrode `"carry"`. A test asserts the line for all three outcomes (block, carry, overridden).

**Default unchanged**

- [ ] AC-8: With carrying off, the rendered foreman prompt is byte-identical to today's. The existing golden entries `promptCodeReview_round1`, `promptCodeReview_roundN`, `promptCodeReview_deltaRound`, `promptCodeReview_fullSendOutOfScope`, `claude_code_review_round1`, `claude_code_review_round2`, `gemini_code_review_round1` and `gemini_code_review_round2` pass with no change to their values in `tests/run-task-prompts.golden.json`.

**Reviewer instructions with carrying on**

- [ ] AC-9: With carrying on, the foreman prompt has a third class, `test-gap`, beside `code-bug` and `spec-gap`. It states the definition and every blocking case from this spec's "What counts as a test gap" section, and says that a test problem that isn't a test gap is a `code-bug` in every round. The sentence "Test-integrity findings are always code-bugs." and the phrase "or test integrity is compromised" don't appear. New goldens cover mixed round 1, mixed round 3 or later, claude round 1 and gemini round 1, and assertions check the two absences.
- [ ] AC-10: With carrying on, the prompt gives these verdict rules, checked by assertions on the rendered prompt:
  - Only test gaps, with or without nits, means `approved_with_nits`.
  - If any task in the run has a `code-bug` or `spec-gap` finding, nothing is carried. Test problems are reported as `code-bug` findings and today's verdict rules apply.
  - A review is never `approved` or `approved_with_nits` when the anchored lens returned without running Stage 2. Test problems are then `code-bug` findings and today's verdict rules apply, so a round with only spec gaps still gets `spec_gap`.
  - The foreman checks the product code itself for every test gap, whichever lens reported it, and treats the finding as a `code-bug` when it can't confirm the behavior.
- [ ] AC-11: With carrying on, the foreman's spawn instructions tell the anchored lens to run Stage 2 even if Stage 1 fails, and to say for each test problem in either stage whether the product behavior is correct, with a product-code citation. The charter in `.claude/agents/code-review-anchored.md` allows this only when the foreman's instructions ask for it, and says its existing rules apply unchanged otherwise. The return format stays the same, except that `STAGE_1: fail` may then come with Stage 2 findings, and the foreman prompt accepts that form only when carrying is on. Assertions cover the rendered foreman prompt and the charter text.
- [ ] AC-12: With carrying on, the prompt tells the foreman how to record a carried round in `review.md`, checked by assertions on the round 1 and round 3+ renders:
  - Each gap goes under a "Test Gaps Carried to QA" heading in that round's part of the file, below H2 level so the verdict stays inside the round's section. It gives the untested behavior, the acceptance criterion or test file, and the product-code citation.
  - Affected acceptance criteria are marked Partial with the note "test gap only", and Stage 1 is marked Pass.
  - The round 3+ tightening rule doesn't drop these gaps.

**QA**

- [ ] AC-13: The QA prompt maps each gap under "Test Gaps Carried to QA" in the final review round to one `risk` row in Follow-ups, `untracked`, with text starting "Test gap:". A gap listed there is not repeated as a `scope` row for its Partial acceptance criterion and doesn't count as a dropped criterion in the quality log or root cause. QA is told not to write or edit tests for these rows. The text is the same for every project and does nothing when the heading is absent. Assertions on the rendered prompt cover each rule, and the affected QA goldens are updated.

**Docs and packaging**

- [ ] AC-14: The setting is documented (values, default, delicate override, main-checkout rule, what still blocks) in `docs/pipeline-orchestrator.md`, `.canon/README.md` and `README.md`. Each statement elsewhere that a Stage 1 failure always skips Stage 2, or that test problems always block, or that only correctness bugs and spec gaps count from round 3 on, is qualified in place: `docs/decisions.md` §"Two-stage code review with Stage 1 as a gate", `docs/decisions.md` §"Self-Check presence at pre-flight, truth at the anchored lens", `docs/pipeline-orchestrator.md` (the round 3+ tightening paragraph), and `.canon/templates/review.md` (the Stage 1 gate, its Self-Check box and the round 3+ note). Every qualification says it applies only when the reviewer's instructions allow carrying, so the text can't loosen the default. The new doctor check is added wherever the docs list the config checks. The implementer records the search used to find these statements in the handoff's Restatement sweep row.
- [ ] AC-15: `docs/decisions.md` has a new entry with the decision, the evidence above and the blocking cases. It names no adopter.
- [ ] AC-16: `npm run sync-templates:check` passes, and `npm run build` leaves no uncommitted change in `dist/`.

## Design

### Affected Files

| File | Change |
|---|---|
| `src/orchestrator/docs-freshness.ts` | Parse and load the `code_review` section; admit it as a known top-level key |
| `src/orchestrator/policy.ts` | Require helper (stop on invalid, warn once on unknown keys) and the effective-mode decision |
| `src/orchestrator/main.ts` | Validate the section at startup, skipped for plain `--ship` |
| `src/orchestrator/phases/code-review.ts` | Read the setting before the cold lens, apply the delicate override, print the mode, pass it to the prompt |
| `src/orchestrator/prompts/index.ts` | Pass the effective mode to the foreman template; keep carried gaps through the round 3+ tightening line |
| `src/orchestrator/prompts/templates/code-review-foreman.md` | Conditional carry rules: spawning, valid returns, classification, verdict and review contents |
| `src/orchestrator/prompts/templates/qa.md` | Map carried test gaps to Follow-ups |
| `src/cli/commands/doctor.ts` | "Code review config" check |
| `.claude/agents/code-review-anchored.md`, `templates/.claude/agents/code-review-anchored.md` | Run Stage 2 after a failed Stage 1, only when the foreman asks |
| `.canon/templates/review.md`, `templates/.canon/templates/review.md` | Qualify the Stage 1 gate, its Self-Check box and the round 3+ note |
| `.canon/README.md`, `templates/.canon/README.md` | Document the setting |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Document the setting and qualify affected review rules |
| `README.md` | Document the setting beside the other config sections |
| `docs/decisions.md` | New entry; qualify the two existing review entries |
| `tests/docs-freshness.test.ts` | Section parsing and the known top-level key |
| `tests/run-task-codex-config.test.ts` | Startup validation across providers and plain `--ship` |
| `tests/run-task-code-review.test.ts` | Main-checkout read, delicate override, bundle, mode line |
| `tests/run-task-prompts.test.ts` | Carry prompt assertions and new golden cases |
| `tests/run-task-prompts.golden.json` | New carry goldens and updated QA goldens |
| `tests/red-first-evidence-template.test.ts` | Charter and review template assertions |
| `tests/cli.test.ts` | Doctor check outcomes, including gemini mode |
| `dist/cli/index.js`, `dist/orchestrator/run-task.js` | Rebuilt output |

### Implementation Notes (non-binding)

- `loadCodexSection` and `requireCodexSection` are the closest pattern for a main-checkout section with its own error text and warn-once behavior. Adding a field to the docs-freshness load result instead would read the wrong checkout.
- `runCodeReviewPhase` already computes whether any task is delicate, and `CodeReviewPhaseDeps` is the seam for injecting the setting in tests.
- The Codex section's startup and doctor checks are both skipped in gemini mode. The new ones must not copy that condition.
- Reading the setting after the pre-flight keeps the existing pre-flight tests, which inject partial dependencies, working.
- The anchored agent file is static, so the foreman's instruction to the lens is the only channel for the setting.

### Interaction Dependencies

- **Verdicts.** Only the choice between `changes_requested` and `approved_with_nits` changes. `approved`, `spec_gap`, `needs_re_review` and `sanctioned` keep their meaning and routing. A round with both a spec gap and test problems goes back as `changes_requested`, as today.
- **Recovery.** `canon task accept` and `reset-code-review` are unaffected, and a re-run review reads the setting again. After `--reroute`, the implementer is bound only by blocking findings from the archived review, so carried gaps stay out of scope unless the amendment names them. The review after a reroute starts at round 1 and reports any gap that is still there.
- **Older installed agent file.** A project that turns the setting on without refreshing its canon-managed files has a lens whose charter still says to skip Stage 2. If it does, AC-10 falls back to today's verdict rules. The result is today's behavior, not a skipped review.
- **Ship.** `--ship` already prints untracked Follow-ups, so carried gaps show up there with no change.

### Data Model Changes

One optional adopter-owned config section, `code_review`. No `status.json` change.

## Validation Required

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test` — full suite before handoff; in fix rounds, only the affected test files through the direct runner command in `docs/architecture.md`
- [x] `npm run build`
- [x] `npm run sync-templates:check`
- [x] `npm run docs-refs-check`

End-to-end tests: N/A, canon-ai has no UI surface.

## Docs Impact

- `docs/product-context.md`: the Review and Verdict terms.
- `docs/architecture.md`: the code review step.
- `docs/codebase-map.md`: the config loader and doctor rows.
- `docs/patterns.md`: the lists of config sections read from the main checkout.

QA updates these four. `docs/pipeline-orchestrator.md` and `docs/decisions.md` are edited by the implementer, so they are in Affected Files. The changelog entry is written when the task ships.

## Known Risks

- **A product bug gets labeled a test gap.** This is the main risk. The citation requirement, the foreman's own check and the "can't confirm means it blocks" rule reduce it. They rely on reviewer judgment, so they can't remove it. The setting is off by default and never applies to delicate tasks.
- **Test debt grows quietly.** Carried gaps are always listed in Follow-ups and printed at ship, but nothing forces anyone to act on them.
- **Rounds that go back anyway cost a little more.** Stage 2 now runs on them when carrying is on. Its findings do reach the implementer one round earlier.
- **Tests on prompt text can't prove reviewer behavior.** They prove the instructions are present. The Human Test Plan covers the behavior on real tasks.

## Human Test Plan

1. Run the health check in a project with no setting. Expected: it reports that code review uses canon's defaults.
2. Set test findings to "carry" and run the health check again. Expected: it shows "carry". Misspell the value. Expected: it fails and lists the allowed values.
3. With the setting on, run a normal task whose spec asks for a test, and let the review find that the test is missing or weak while the feature works. Expected: the review approves with nits, the task goes on to QA, and the QA summary has a follow-up starting "Test gap:".
4. Open that review. Expected: it includes a full code-quality review, and each carried gap says where the product code was checked.
5. Run a delicate task with the setting on. Expected: the run says it is using strict review.
6. After about ten tasks, compare how many went back for test problems only, and whether any bug shipped that a carried gap should have caught.

---

## Spec Quality Checklist

> Claude: complete this before marking spec done. Fix anything unchecked.

- [x] Every AC states exactly how to verify it (not just "it works")
- [x] Affected Files uses exactly one `### Affected Files` heading under `## Design` and at most one per `## Amendment…` section (a behavior-only amendment needs none), with one file per row: comma-join extra paths for the same change in the first column, put notes in the Change column, and never put a second backticked token in a first-column note (directory entries ending in `/` are fine). Marking the spec done enforces this format, and canon re-checks it before planning and implementation. Each row has a specific change description.
- [x] Plan steps (fast tier) reference actual function/file names from the codebase
- [x] If this spec replaces existing behavior: frame it as one replacement ("replace X with Y; X must not exist after") and add a structural/grep AC when practical; use paired add/remove bullets only when true replacement framing doesn't fit
- [x] Non-Goals rules out the most tempting scope expansions; back load-bearing exclusions with a positive scope-bound or grep AC, not prose "NOT" alone
- [x] Symbols named in ACs actually exist in the codebase (grep-verify before marking spec done)
- [x] Known Risks covers failure modes for the trickiest ACs
- [x] Human Test Plan uses product language only (no code, no file names)
- [x] Validation Required has at least one entry marked `- [x]` (not `- [ ]`). `- [ ]` is a placeholder; the spec author flips required checks to `- [x]` before marking spec done, deletes any placeholder that does not apply, and records the N/A reason in the spec. The orchestrator's code_review pre-flight blocks if no `[x]` items are present.
- [x] (Bug/flake fixes; N/A for features/refactors) *Problem* states the confirmed mechanism and how it was confirmed, with evidence matching the mechanism class (runtime-dependent mechanisms need executed confirmation), not merely a plausible cause; *Acceptance Criteria* includes a red-first regression-test AC or an explicit environment-bound and faithful-repro-impractical escape with a deterministic alternative
- [x] (Refactors; N/A for features/bug fixes) *Problem* records the correctness audit of each behavior declared preserved, with one outcome each (correct as-is, fixed deliberately (with its own AC), split into a separate task, or kept as a named quirk) stated before any "preserve" AC
- [x] *Judgment Calls* lists every judgment call the spec makes, each with its strongest alternative and a Decided by value (`Human` or `Author`), or says `None — <reason>`
