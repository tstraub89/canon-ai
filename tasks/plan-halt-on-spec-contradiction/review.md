# Code Review: plan-halt-on-spec-contradiction

> Reviewer: code reviewer | Spec: `tasks/plan-halt-on-spec-contradiction/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

The orchestrator runs one anchored lens on the code reviewer's backend and zero or more configured spec-blind cold lenses. The foreman adjudicates the supplied findings and writes the review and verdict.

The anchored review runs in two stages on the first round. **Stage 1 is a gate.** If it fails, skip Stage 2 entirely and send back — do not write code-quality findings against code that's about to change. Only when the reviewer's instructions allow carrying test gaps, Stage 2 still runs and a round with only test gaps marks Stage 1 Pass.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

## Stage 1 — Spec Compliance (gate)

### Validation Gate

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (AC-1)
- [x] Self-Check evidence in the effective record is not contradicted by the diff

Run by the foreman on this branch: `npm run type-check`, `npm run docs-refs-check` and `npm run sync-templates:check` passed, and the five changed test files passed (649 tests). The anchored lens reports all 54 test files and `npm run lint` passing. Neither of us re-ran `npm run build`; that result comes from the handoff only.

### Acceptance Criteria Check

Anchored lens result: pass, no gaps.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Pass | Routing test runs `runPlanPhase` then `checkAndRoute` with a fake agent: exit 2, plan `blocked`, implement `pending`, one agent call, one `plan` escalation. The red-first row records the pre-fix run ending at `done`. |
| AC-2 | Pass | Separate `in_progress` and `done` cases with a `Spec Problems` section both stop. |
| AC-3 | Pass | `src/orchestrator/phases/plan.ts:51` keeps a planner-set block. Blocked and unblocked template cases are both tested. |
| AC-4 | Pass | Every listed case is in the `tests/run-task-validation.test.ts` table. Inputs outside that list fail; see Stage 2. |
| AC-5 | Pass | Returned agy exit 3 is tested with plan `in_progress`, `blocked` and `done`. |
| AC-6 | Pass | Bundle case parks and escalates both tasks, names only the first in the cause, and lists both in every command. |
| AC-7 | Pass | `full_send` stays true. The `--force` note appears only for the delicate task. |
| AC-8 | Pass | First-pass and worktree reroute paths are each asserted. |
| AC-9 | Pass | The rerun test stops twice, then a clean plan reaches `implement`. |
| AC-10 | Pass | `src/task/index.ts:1125` resets only a blocked plan. The printed reset enters `spec_review` with the gate re-armed. |
| AC-11 | Pass | The replan test keeps `reroute_count` at 2, offers continue and offers no re-review. |
| AC-12 | Pass | First pass, reroute, missing round section and incomplete bundle sibling are covered. |
| AC-13 | Pass | Both stop texts are asserted, and three hint sites are registered. |
| AC-14 | Pass | Prompt tests cover ordinary, round 1, round 2 and the exempt sibling. The stated evidence rule is thinner than the spec's; see Stage 2. |
| AC-15 | Pass | Two goldens pin the fast-tier output, and the test rejects `plan blocked`. The byte comparison against base is the handoff's claim and was not re-run. |
| AC-16 | Pass | The plan template and the reroute prompt both carry the spec template's columns. |
| AC-17 | Pass | `src/orchestrator/prompts/templates/qa.md` and `.canon/templates/done.md` cover both sources, reroute rounds and attribution. |
| AC-18 | Pass | Routing row, ways forward, recovery section, decision and skill edits are present. The issue #150 grep returns nothing. |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation (it has not been run)

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail** — skip Stage 2 (unless the reviewer's instructions allow carrying test gaps), final verdict below is `Changes requested`

## Stage 2 — Code Quality (only if Stage 1 passed, unless the reviewer's instructions allow carrying test gaps)

### Summary

The stop itself is sound: routing, bundle handling, exit precedence and the printed recovery commands all match the spec and are tested through real command runs. The problem is the Markdown scanner. Rewriting it changed the existing reroute gate, which now refuses artifacts that `main` accepts, and no test covers that change. The same scanner also lets some real `Spec Problems` sections go unseen. Findings 1 to 4 are all in `src/orchestrator/validation.ts` and should be fixed together in the shared scanner, not per caller.

"Confirmed" below means I ran the input against this branch, and against `main`'s `src/orchestrator/validation.ts` for the gate cases.

### Findings

#### Correctness Bugs

1. **`code-bug` — The rewritten fence scanner makes the reroute gate refuse valid artifacts.** `src/orchestrator/validation.ts:288`. Flagged by 3 lenses (anchored, cold-Claude, cold-Codex), each with at least one of these triggers. Confirmed: `checkRerouteEvidence` returns `ok: true` on `main` and `ok: false` here for all three.
   - **Inline code at the start of a line.** Two lines that each hold a complete three-backtick code span, such as `npm test` and `npm run lint`, followed by an approved `Amendment Review` section. The first span is taken as a fence opener and nothing closes it. Here the section is reported missing.
   - **Nested fences of the same length.** An `md` fence containing a `ts` fence, each closed by a bare three-backtick line, followed by `Reroute Plan`. Here the plan section is reported missing.
   - **CRLF inside an LF file.** A pasted CRLF `md` fence containing an example h2, inside the `Amendment Review` section. The marker pattern's `.` does not match the carriage return, so the fence is never seen. The section ends at the example heading and the approval box is lost.

   Impact: `canon task phase <id> spec_review done` or `plan done`, and evidence recovery, refuse a finished reroute review or plan. The first and third triggers are plain scanner errors. The second is malformed Markdown, but agents write it and `main` accepts it.

   The same flaw hides real problems from the new stop. Confirmed: one inline three-backtick line above a `Spec Problems` section with an entry makes `planHasSpecProblems` return false, so a plan marked `done` goes on to `implement`.

   Fix: ignore a trailing carriage return, do not treat a backtick line as an opener when the text after the marker contains a backtick, and count a same-length marker with an info string inside an open fence as nested. Keep the cases the rewrite fixed (a shorter fence inside a longer one, and a comment marker inside a fence).

2. **`code-bug` (test integrity) — The gate's changed scanning has no direct test.** `tests/run-task-validation.test.ts:4910`. Flagged by 2 lenses (anchored, cold-Claude). `sliceRerouteRoundSection` now scans differently, but the new fence and comment cases call only `planHasSpecProblems`, which is why finding 1 passed the suite. Add cases through `sliceRerouteRoundSection` or `checkRerouteEvidence` for the three triggers above, a shorter fence inside a longer one, and a comment marker inside a fence. Add the matching `planHasSpecProblems` cases for findings 1, 3, 4 and 5.

#### Risk / Guardrails

3. **`code-bug` — A comment opener in inline code hides every later heading.** `src/orchestrator/validation.ts:293`. Flagged by 3 lenses (anchored, cold-Claude, cold-Codex). Confirmed: a step that mentions the HTML comment opener in backticks, followed by a real `Spec Problems` section, is not detected. If the planner also misses the `blocked` command, the run goes on to `implement`. The gate has the same limit on `main`, so only the missed stop is new. Fix: ignore comment delimiters inside inline code spans on a line.

4. **`code-bug` — Indented headings are not recognized.** `src/orchestrator/validation.ts:312` and `src/orchestrator/validation.ts:341`. Flagged by 2 lenses (cold-Claude, cold-Codex). Markdown allows up to three leading spaces. Confirmed both ways: an indented `Spec Problems` heading with an entry is missed, and an indented `Steps` heading after `None.` is read as problem content and stops a clean plan. Fix: accept zero to three leading spaces for the problem heading and its closing heading.

5. **`code-bug` — Some `None` sections stop a clean plan.** `src/orchestrator/validation.ts:313`. Flagged by 2 lenses (anchored, cold-Claude). The spec exempts a section whose only content is `None`, with or without a period or a reason. Confirmed to stop: `None.` followed by a horizontal rule, `None.` followed by a separate paragraph giving the reason, `None found.`, `None identified.` and `None at this time.`. A plan marked `done` with that text blocks the whole run with exit 2. Fix: ignore a horizontal rule in the body and accept those three short forms. A separate prose paragraph after `None.` can keep stopping, because it can't be told apart from a problem. The prompt's instruction to omit an empty section limits the exposure.

6. **`code-bug` — The rerun cleanup rule leaves out problems a human accepted.** `src/orchestrator/prompts/templates/plan.md:17` and `src/orchestrator/prompts/templates/plan-reroute.md:30`. Raised by cold-Claude. Both prompts say to remove entries that the spec or amendment "now resolves". Take a two-task run where the human accepts task A's problem with a `Human` row, fixes task B's spec and replans. A's failure is accepted, not resolved, so the planner can leave the entry in place, and canon stops again on a decision already made. The same happens when continue is withheld because a plan is incomplete. Fix: say to remove entries that the spec now resolves or that a `Human` row now accepts.

7. **`code-bug` — The prompt drops part of the rule that limits stops.** `src/orchestrator/prompts/index.ts:146` and `src/orchestrator/prompts/index.ts:149`. Raised by the anchored lens. The spec says suspicion, a better design, or a risk with no concrete failing case is not a known failure, and Known Risks relies on that guard against too many stops. The prompt keeps only "A stop requires a concrete failing case." It also says "Files canon admits without a row don't count" without saying which files, so the planner can't apply the exception. Fix: add the spec's exclusion and name the admitted files in terms an adopter can check: the run's own task files, canon's telemetry files, and the docs admitted by the project's docs-freshness settings.

#### Optional Cleanup / Nit

8. `src/orchestrator/validation.ts:242` — The edited comment ends this line with a stray "The" before "Some artifacts contain multiple sections". Raised by cold-Claude.
9. `.agents/skills/canon-pipeline/recovery.md:50` — The new section points to "the printed paths", but `canon watch` prints only the summary line, so a detached operator has not seen them. Say that the newest `escalations[]` entry in the task's `status.json` holds the paths and commands, as the change-gate section above it does, and sync the mirrors. Raised by cold-Codex. Its suggestion to use `canon task status` was not checked.
10. `docs/patterns.md:275` and `docs/architecture.md:175` — Neither describes how an explicit plan block, or a `done` plan with problems, takes precedence over a non-zero exit. Both are outside Affected Files and the handoff already records them as a Blocker, so leave them for the docs follow-up. Raised by the anchored lens.

#### Spec Gaps

None.

### Dismissed Cold Findings

- Dismissed (cold-Claude): `NONE_ONLY` swallows problems that begin with "None", such as "None. AC-3 cannot pass." - The spec explicitly exempts `None` with a reason, and AC-4 requires `None — reason` to pass. Telling a reason from a problem would mean interpreting prose, and `blocked` is still the primary signal. The anchored lens raised the same point, and the same spec text answers it.
- Dismissed (cold-Claude): "No spec problems.", "No problems found.", "N/A" and "(none)" cause a stop - The spec defines only `None` as empty, and the prompt says to omit an empty section. This error is visible and costs a rerun, which Known Risks prefers to a silent miss. The `None` variants survive as finding 5.
- Dismissed (cold-Claude): heading variants such as "Spec Problems Round 2", "Spec Problem", numbered, bold or "(1)" are missed - Behavior confirmed, but both prompts give the exact heading and the spec defines detection by that name. Indentation survives as finding 4.
- Dismissed (cold-Claude): any `blocked` plan is reported as a spec problem - Decision part 3 makes a `blocked` status alone a spec-problem stop, and AC-3 requires it even when the plan is still the template. The plan prompts give the planner no other reason to set `blocked`.
- Dismissed (cold-Claude): combined fast-tier authoring still records a contradiction and continues - Non-Goals excludes fast-tier runs, and AC-15 requires that prompt to stay byte-identical. The canon-spec skill wording covers the interactive author, as the Affected Files row asks.
- Dismissed (cold-Claude): the plan template's placeholder `Author` row could reach QA - The spec template already ships the same placeholder row and QA already reads that table. The plan template says to write `None.` when there are no choices.
- Dismissed (cold-Claude): the implement and code-review prompts do not explain a retained `Spec Problems` section - The accepting `Human` row is in the spec, which the implement prompt makes binding over the plan. The finding shows no wrong result, only that an implementer may raise a Blocker.
- Dismissed (cold-Codex): the printed paths do not resolve when canon is launched from a task worktree - The paths are relative to the main checkout, as in canon's other stop messages, and AC-8 is met. The active worktree is visible in the path, so the message does not name a wrong file.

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

## Round N — verifying iteration N's response to round N-1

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

## Round 2 — verifying iteration 2's response to round 1

**Scope:** Full — base `main` — reason: delicate

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: the anchored lens returned pass with no gaps. It reports `npm test` (2,924 passed), lint, type-check, docs refs and template sync passing, and a fresh bundle matching the committed `dist/`. I ran type-check, `npm run docs-refs-check`, `npm run sync-templates:check` and the five changed test files (669 tests); all passed. I did not re-run lint, the full suite or the build.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Routing test: exit 2, plan `blocked`, implement `pending`, one agent call, one `plan` escalation. Red-first row matches the spec's reason. |
| AC-2 | Met | Separate `in_progress` and `done` cases both stop. |
| AC-3 | Partial | Holds for the raw template file only. A plan file as `canon task new` writes it is not recognized as the template, so the continue commands are offered. See finding 1. The anchored lens marked this Met; I disagree after running it. |
| AC-4 | Met | All listed cases are covered, with added detection and reroute-gate cases this round. |
| AC-5 | Met | Returned agy exit 3 is tested with plan `in_progress`, `blocked` and `done`. |
| AC-6 | Met | Both tasks park and escalate. Only the first is named, and every command lists both. |
| AC-7 | Met | `full_send` stays true. The `--force` note appears only for the delicate task. |
| AC-8 | Met | First-pass and worktree reroute paths are each asserted. |
| AC-9 | Met | Two stops, then a clean plan reaches `implement`. |
| AC-10 | Met | Only a blocked plan is reset. The printed reset enters `spec_review` with the gate re-armed. |
| AC-11 | Met | Round 2 replan keeps `reroute_count` at 2, offers continue and offers no re-review. |
| AC-12 | Met | First pass, reroute, missing round section and a template bundle sibling are covered. Finding 2 covers a half-written sibling. |
| AC-13 | Met | Both stop texts are asserted, and three hint sites are registered. |
| AC-14 | Met | Both prompts now carry the full evidence rule, the admitted files and the cleanup for accepted entries. Finding 4 is a wording nit. |
| AC-15 | Met | Goldens pin the fast-tier output. The handoff reports them unchanged this iteration; the comparison against base was not re-run. |
| AC-16 | Met | Plan template and reroute prompt carry the spec template's columns. |
| AC-17 | Met | `src/orchestrator/prompts/templates/qa.md` and `.canon/templates/done.md` cover both sources, reroute rounds and attribution. |
| AC-18 | Met | Docs and skill edits are present, and the issue #150 pointer is gone. |

### Stage 2 — Verifying Round 1 findings

- _Finding 1, gate refuses valid artifacts:_ addressed. All three inputs now return `ok: true` from `checkRerouteEvidence`, as on `main`. ✓
- _Finding 2, no direct gate tests:_ addressed in `tests/run-task-validation.test.ts`. ✓
- _Finding 3, comment opener in inline code:_ addressed for single-line code spans. ✓
- _Finding 4, indented headings:_ addressed. ✓
- _Finding 5, `None` forms and horizontal rule:_ addressed. ✓
- _Findings 6 and 7, prompt cleanup and evidence rules:_ addressed in both prompts. ✓
- _Findings 8 and 9, comment text and recovery guide:_ addressed, mirrors in sync. ✓
- _Finding 10, `docs/patterns.md` and `docs/architecture.md`:_ still open by design. Both are outside Affected Files. See finding 8.

### New findings

"Confirmed" means I ran the case on this branch.

#### Correctness Bugs

1. **`code-bug` — A plan file nobody filled in is treated as a complete plan.** `src/orchestrator/main.ts:4697`, through `src/orchestrator/validation.ts:954`. Raised by cold-Codex. `canon task new` replaces the task-id placeholder when it creates `plan.md`, but `isTemplateUnfilled` looks only for that placeholder. Confirmed in a scratch repo with a task created by `canon task new`:
   - **Plan `blocked`, file untouched:** the stop offers `canon task phase <id> plan done`, and that command succeeds. AC-3 says the text must leave these commands out and say why. Following them sends the implementer a plan with no steps.
   - **Plan `in_progress`, file untouched:** canon marks the plan `done` as "populated" and moves on. AC-3 says such a plan goes back to `pending` and never reaches `implement`. From reading, `main` has the same flaw here, so this half is not new, but the AC's outcome does not hold.

   The AC-3 and AC-12 tests miss this because they use the raw template file, which no real task contains (`tests/run-task-safety-routing.test.ts:1964` and `fixturePlanStop` in `tests/recovery-hints.test.ts`).

   Fix: `isPristineTaskArtifact` in `src/task/templates.ts` already recognizes a freshly created artifact. Use it in one shared plan check, and route all three places through it: `checkPhaseGate`, the reset in `src/orchestrator/phases/plan.ts:55`, and plan evidence recovery in `src/orchestrator/main.ts:4307`. Keep treating a missing file and the raw template as unfilled. Test both cases above with a plan rendered the way `canon task new` renders it, and check that `plan done` is refused. All the source files to edit are already in Affected Files.

#### Risk / Guardrails

2. **`code-bug` — Continue is offered for a bundle sibling whose plan may be half-written.** `src/orchestrator/main.ts:4697`. Raised by cold-Claude, including the missing test. The completeness check looks only at the file. If the planner marks task A `blocked` and then exits non-zero while task B is still `in_progress`, B's partial `plan.md` counts as complete. The stop prints `canon task phase B plan done` and never names B's files for the human to read. Confirmed that a partial `in_progress` sibling is offered for continue; that the exit code is not considered comes from reading. The spec offers continue only when every plan passes the gate, which is a minimum, and it treats an unfinished plan after a failed session as an agent failure.

   Fix: after a non-zero exit, also list as incomplete any task whose plan is neither `done` nor `blocked`. After a clean exit, keep today's behavior. Add a bundle case with a returned non-zero exit, a blocked task and an `in_progress` sibling with partial content.

#### Optional Cleanup / Nit

3. `src/orchestrator/validation.ts:298` — The nesting rule can leave the scanner inside a fence when a same-length opener in an example is literal text. Flagged by 3 lenses. Confirmed: an `md` fence containing a `ts` opener with a single closing line hides a later `Spec Problems` section, and the gate refuses that file just as `main` does. Only cold-Codex's odd case, with literal backtick and tilde openers together, is refused here and accepted on `main`, where the markers happened to cancel out. I asked for nesting in round 1, the gate failure is visible, and a missed stop also needs the planner to skip `blocked`, so this does not block. If you change it: when the nested scan ends with a fence still open, scan again with nesting off. That handles each of these examples without losing the round 1 cases.
4. `src/orchestrator/prompts/index.ts:145` — "A newer amendment can override older text" leaves out the spec's conclusion. Say "A newer amendment that overrides older text is not a contradiction." Raised by the anchored lens.
5. `src/orchestrator/prompts/index.ts:151` — In a reroute bundle, "for every task in the run" conflicts with the instruction to skip EXEMPT tasks. Limit the sentence to non-exempt tasks in the reroute prompt. Raised by the anchored lens.
6. `src/orchestrator/validation.ts:368` — A `Spec Problems` heading followed by an HTML comment on the same line is missed (confirmed). Matching the scanned `text` instead of the raw line fixes it. Raised by cold-Codex.
7. `src/orchestrator/main.ts:4673` — For a run where every task is fast tier, the printed `reset-spec-review` path would fail on the next run: the reset archives `spec-review.md`, and the fast-tier approval step does nothing when the file is missing. From reading, not run. A fast-tier run normally never has a separate plan phase, so this needs a plan reopened by hand. Leaving the option out for such runs is enough. Raised by cold-Claude.
8. `docs/architecture.md:175` and `docs/patterns.md:275` — Neither describes the plan stop taking precedence over a non-zero exit. Flagged by 2 lenses (anchored, cold-Codex). Do not edit them in this phase: they are outside Affected Files, and the handoff Blocker already carries them. QA's docs-freshness pass can update them.
9. `src/orchestrator/validation.ts:322` — A literal comment opener in plain prose, or in a code span that wraps over two lines, still hides later headings. Confirmed for prose. `main`'s gate has the same limit. Raised by the anchored lens.
10. `src/orchestrator/validation.ts:345` — `None.` followed on the next line by a bold `Problem` field counts as empty (confirmed). The prompt's own field names are bold, so treating a bold line as a new block would be reasonable. Raised by the anchored lens.

#### Spec Gaps

None.

### Dismissed Cold Findings

- Dismissed (cold-Claude): `None — except AC-3…`, `None, but…` and `None.` plus a plain continuation line count as empty - Same as round 1. Decision part 3 exempts `None` with a reason, and AC-4 requires it. Telling a reason from a problem needs prose interpretation. Finding 10 covers the one structured form.
- Dismissed (cold-Claude): near-miss headings such as "Spec Problem", numbered, bold or "(1)" are missed - Same as round 1. Both prompts give the exact heading, and the spec defines detection by that name.
- Dismissed (cold-Claude): entries written as headings at the section's own level are missed - Decision part 3 ends the section at the next heading of the same or higher level, and AC-4 tests that boundary.
- Dismissed (cold-Claude): `N/A`, `No problems.`, `None were found.` and similar cause a stop - Same as round 1. The spec defines only `None` as empty. The stop is visible and costs a rerun.
- Dismissed (cold-Claude): a rerun that exits cleanly without updating the plan is reported as a spec problem - Decision part 3 stops on content after a clean exit, and Known Risks accepts a leftover section stopping the run.
- Dismissed (cold-Claude): the tests lack `None`-prefixed failures, near-miss headings, same-level entries and `N/A` forms - These test behavior dismissed above. The missing bundle test survives in finding 2.
- Dismissed (cold-Codex): printed paths do not resolve when canon is launched from a task worktree - Same as round 1. Paths are relative to the main checkout, like canon's other stop messages, and AC-8 is met.
- Dismissed (cold-Codex): an underlined heading after `None.` is read as problem content - Confirmed, but canon's plan template, prompts and heading parsers all use `#` headings, and the result is a visible stop that a rerun can clear, not a missed problem.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

## Round 3 — verifying iteration 3's response to round 2

**Scope:** Full — base `main` — reason: delicate

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: the anchored lens returned pass with no gaps. It reports `npm test` (2,926 passed), lint, type-check, docs refs and template sync passing, and an in-memory bundle matching the committed `dist/`. I ran type-check, `npm run docs-refs-check`, `npm run sync-templates:check` and the five changed test files (671 tests); all passed. I did not re-run lint, the full suite or the build.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Routing test and red-first row unchanged and passing. |
| AC-2 | Met | Separate `in_progress` and `done` cases both stop. |
| AC-3 | Met | The phase gate, the post-session reset and evidence recovery all recognize a plan file as `canon task new` writes it. Blocked and pending cases are tested. |
| AC-4 | Met | Every listed form is tested, plus direct reroute-gate cases. |
| AC-5 | Met | Returned agy exit 3 is tested with plan `in_progress`, `blocked` and `done`. |
| AC-6 | Met | Both tasks park and escalate. Only the first is named, and every command lists both. |
| AC-7 | Met | `full_send` stays true. The `--force` note appears only for the delicate task. |
| AC-8 | Met | First-pass and worktree reroute paths are each asserted. |
| AC-9 | Met | Two stops, then a clean plan reaches `implement`. |
| AC-10 | Met | Only a blocked plan is reset. The printed reset enters `spec_review` with the gate re-armed. |
| AC-11 | Met | The round 2 replan keeps `reroute_count` at 2 and offers no re-review. |
| AC-12 | Met | Now also covers a partial sibling after a non-zero exit, with a clean-exit control. |
| AC-13 | Met | Both stop texts are asserted, and three hint sites are registered. |
| AC-14 | Met | Prompt tests cover ordinary, round 1, round 2 and exempt-sibling prompts. |
| AC-15 | Met | The anchored lens rendered the fast-tier prompt on `main` and this branch and found it byte-identical. Finding 1 concerns fast-tier routing, not this prompt. |
| AC-16 | Met | Plan template and reroute prompt carry the spec template's columns. |
| AC-17 | Met | The QA prompt and `.canon/templates/done.md` cover both sources, reroute rounds and attribution. |
| AC-18 | Met | Docs and skill edits are present, and the issue #150 pointer is gone. |

Non-goals: **not fully respected.** The spec says planning in fast-tier runs does not change. Finding 1 shows that it does.

### Stage 2 — Verifying Round 2 findings

- _Finding 1, an unfilled plan counts as complete:_ addressed for the plan stop, the reset and evidence recovery. ✓ The gate half of that fix causes finding 1 below.
- _Finding 2, continue offered beside a half-written sibling:_ addressed at `src/orchestrator/main.ts:4699`, with a clean-exit control. ✓
- _Findings 3 to 10, optional:_ deferred by the implementer, which round 2 allowed.

### New findings

#### Correctness Bugs

1. **`code-bug` — A fast-tier run now crashes when a plan was never filled in, and can split the bundle.** `src/orchestrator/validation.ts:1117`, reached from `src/orchestrator/phases/spec-review.ts:159`. Raised by cold-Claude. This is a regression from iteration 3, and it follows from what I asked for in round 2: I said to put the check in `checkPhaseGate` and did not trace the fast-tier caller.

   The fast-tier step marks each task's `spec_review` and then its `plan` done, one task at a time, and handles no error. The gate now throws for an untouched plan file. Confirmed with two XS tasks made by `canon task new`, `x1` with a real plan and `x2` untouched:
   - **`main`:** both tasks reach `implement`.
   - **This branch:** an uncaught `check-phase-gate` error with a stack trace. `x1` is left at `implement` and `x2` at `plan`, with no escalation on either. From reading, the next `canon run x1 x2` then stops in `assertSamePhase`, because the tasks are at different phases.

   No test covers this path.

   Fix, within Affected Files (`src/orchestrator/phases/spec-review.ts` is not listed, so do not edit it):
   - In `checkPhaseGate`, apply the rendered-scaffold check only to tasks that are planned separately. Skip it when `isPlanCombined` is true for the task (XS and not delicate), which restores `main`'s fast-tier behavior. Keep the raw-template and missing-file checks for every task.
   - In `stopIfPlanFoundSpecProblems`, also call `isPlanTemplateUnfilled` directly when building the incomplete list. An XS task bundled into a full-tier run is planned separately, so the stop must still withhold the continue commands for it.
   - Leave the post-session reset and evidence recovery as they are. They run only after a separate plan session.

   Tests: a fast-tier bundle with one untouched plan goes through `runSpecReviewPhase` and both tasks reach `implement`, as on `main`. A full-tier bundle with an untouched XS plan still omits the continue commands. The existing refusal test for a separately planned task keeps passing.

#### Spec Gaps

None.

#### Not blocking, no action needed this round

These hold against the code but are low severity. They do not affect the verdict:

- **Fence nesting** at `src/orchestrator/validation.ts:298`, flagged by 3 lenses. An example that quotes a same-length opener without its own closing line hides later headings. Round 2 finding 3 explains why this does not block. A missed stop also needs the planner to skip `blocked`.
- **Template changed after the task was created** at `src/orchestrator/validation.ts:960`, flagged by 2 lenses (anchored, cold-Claude). An untouched plan then looks filled in, which is how `main` treats every untouched plan. It needs a planner that writes nothing.
- **Blank `plan.md`** at `src/orchestrator/validation.ts:960`, raised by cold-Codex. Confirmed that the check accepts a whitespace-only file, as `main` does. It needs a planner that empties the file.
- **Re-review option for an all-fast-tier run** at `src/orchestrator/main.ts:4676`, raised by cold-Claude, which reproduced the failure. Fixing finding 1 removes the new way to reach it. What remains needs a plan reopened by hand.
- **Heading with a trailing HTML comment, and an unclosed comment opener in prose**, raised by cold-Claude. Same as round 2 findings 6 and 9.
- **`docs/architecture.md:175` and `docs/patterns.md:275`**, flagged by 2 lenses (anchored, cold-Codex). Outside Affected Files and already in the handoff Blocker, for QA's docs pass.

### Dismissed Cold Findings

- Dismissed (cold-Claude): `None, except…`, `None — but…` and `None.` plus a continuation line count as empty - Same as rounds 1 and 2. Decision part 3 exempts `None` with a reason, and AC-4 requires it.
- Dismissed (cold-Claude): `N/A`, `No problems found.`, `None needed.` and similar cause a stop - Same as rounds 1 and 2. The spec defines only `None` as empty, and the stop is visible.
- Dismissed (cold-Claude): "Spec Problem", bold, numbered or "(1)" headings are missed - Same as rounds 1 and 2. Both prompts give the exact heading.
- Dismissed (cold-Claude): on a reroute, the scan includes later h1 and h2 sections - Decision part 3 sets this range on purpose: from the current round's heading to the next reroute-plan heading or the end of the file.
- Dismissed (cold-Claude): `tryEvidenceAdvance` does not scan for spec problems itself - The spec puts the stop before evidence recovery, and the lens found no path around it.
- Dismissed (cold-Claude): the stop omits the agent's failure message after a non-zero exit - An explicit `blocked` or `done` with a problem is meant to win over the failure (Judgment Calls, "Session fails but reported a problem"). If the cause remains, the replan reports it through the normal failure stop.
- Dismissed (cold-Claude): a `blocked` plan is always reported as a spec problem - Same as round 1. Decision part 3 makes the status alone enough, and AC-3 covers the template case.
- Dismissed (cold-Claude): the template's placeholder `Author` row could reach the PR text - Same as round 1. The spec template ships the same row.
- Dismissed (cold-Claude): two recovery tests do not assert the final run's exit status - AC-10 and AC-12 require the next run to enter `spec_review` or `implement`, and the tests assert exactly that from the run's output. The first also asserts the spec gate banner.
- Dismissed (cold-Codex): a status-only block can be cleared by a rerun that does nothing - AC-9 requires a plain rerun to replan and go on when the plan records no problem. This case needs the planner to omit the required section and then, on the rerun, do no work and still exit cleanly.
- Dismissed (cold-Codex): printed paths do not resolve from inside a task worktree - Same as rounds 1 and 2. Paths are relative to the main checkout, like canon's other stop messages, and AC-8 is met.
- Dismissed (cold-Codex): an adopter template containing its own `Spec Problems` guidance triggers a stop - Canon's template has no such heading, which AC-16 requires. An adopter would have to add it, and the result is a visible stop on a plan that was never written.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

## Round 4 — verifying iteration 4's response to round 3

**Scope:** Full — base `main` — reason: delicate

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: the anchored lens returned pass with no gaps. It reports `npm test` (2,928 passed), lint, type-check, docs refs and template sync passing, and an in-memory bundle matching the committed `dist/`. I ran type-check, `npm run docs-refs-check`, `npm run sync-templates:check` and the five changed test files (673 tests); all passed. I did not re-run lint, the full suite or the build.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Unchanged from round 3; the routing case passes. |
| AC-2 | Met | Unchanged from round 3; both cases pass. |
| AC-3 | Met | An untouched plan is recognized for every separately planned task. An XS task in a full-tier bundle is now checked at the stop itself. |
| AC-4 | Met | Unchanged from round 3. Every listed form is tested. |
| AC-5 | Met | Unchanged from round 3; all three exit-3 cases pass. |
| AC-6 | Met | Unchanged from round 3; the bundle case passes. |
| AC-7 | Met | Unchanged from round 3; both full-send cases pass. |
| AC-8 | Met | Unchanged from round 3; both path cases pass. |
| AC-9 | Met | Unchanged from round 3; the rerun test passes. |
| AC-10 | Met | Unchanged from round 3; CLI and printed-command tests pass. |
| AC-11 | Met | Unchanged from round 3; the same-round replan test passes. |
| AC-12 | Met | Now also covers an untouched XS sibling in a full-tier bundle. |
| AC-13 | Met | Unchanged from round 3; both texts are asserted. |
| AC-14 | Met | Unchanged from round 3; prompt tests pass. |
| AC-15 | Met | Both fast-tier goldens pass. Fast-tier routing matches `main` again. |
| AC-16 | Met | Unchanged from round 3. |
| AC-17 | Met | Unchanged from round 3. |
| AC-18 | Met | Docs are updated for the new check, and the mirrors are in sync. |

Non-goals: respected. The Human Test Plan has not been run; it remains for human review.

### Stage 2 — Verifying Round 3 findings

- _Finding 1, a fast-tier run crashes on an unfilled plan:_ addressed at `src/orchestrator/validation.ts:1120` and `src/orchestrator/main.ts:4707`. ✓ I repeated the round 3 reproduction with two XS tasks made by `canon task new`, one left untouched. Both now reach `implement`, as on `main`. In a mixed M and XS bundle with the XS plan untouched, the stop names that plan as incomplete and omits the continue commands. Both cases have tests.

### New findings

#### Correctness Bugs

None that block. Iteration 4 introduced no defect that any lens or I found.

#### Spec Gaps

None.

#### Optional, for QA's follow-up list

These hold against the code and are low severity. None needs another implement pass before shipping.

- **Fence nesting**, `src/orchestrator/validation.ts:303`. Flagged by 3 lenses. A fenced example that quotes same-length openers as plain text, with one closing line, hides later headings. cold-Codex's new example is confirmed: a `text` fence quoting both a `json` and a `ts` opener, followed by an approved `Amendment Review`, is accepted on `main` and refused here. `main` accepts it only because an even number of markers cancels out; with one quoted opener it refuses the file too. The gate failure is visible and is fixed by editing the artifact. A missed plan stop also needs the planner to skip `blocked`. Round 2 finding 3 describes a fix.
- **Blank `plan.md`**, `src/orchestrator/validation.ts:961`. Flagged by 2 lenses (anchored, cold-Codex). A whitespace-only file counts as filled in, as on `main`, so continue can be offered for it. It needs a planner that empties the file.
- **Heading with a trailing HTML comment**, `src/orchestrator/validation.ts:370`. Flagged by 3 lenses. The section is missed unless the planner also set `blocked`. Matching the scanned text fixes it.
- **`None.` followed by a bold field on the next line**, `src/orchestrator/validation.ts:347`. Flagged by 2 lenses (anchored, cold-Claude). It counts as empty, although the entry contradicts the `None.` above it.
- **Comment opener in plain prose**, `src/orchestrator/validation.ts:324`. Raised by the anchored lens. It hides later headings, and `main`'s gate has the same limit.
- **Template changed after the task was created**, `src/orchestrator/validation.ts:961`. Raised by cold-Claude. An untouched plan then counts as filled in, which is `main`'s behavior.
- **Re-review option for an all-fast-tier run**, `src/orchestrator/main.ts:4676`. Raised by the anchored lens. The path fails on the next run, but reaching it needs a plan phase reopened by hand.
- **Planner prompt wording**, `src/orchestrator/prompts/index.ts:145` and `src/orchestrator/prompts/index.ts:151`. Raised by the anchored lens. See round 2 findings 4 and 5.
- **`docs/architecture.md:175` and `docs/patterns.md:275`.** Raised by the anchored lens. Both omit that the plan stop takes precedence over a non-zero exit. They are outside Affected Files and already in the handoff Blocker, for QA's docs pass.

### Dismissed Cold Findings

- Dismissed (cold-Claude): `None - except…` and `None, except…` count as empty - Same as rounds 1 to 3. Decision part 3 exempts `None` with a reason, and AC-4 requires it.
- Dismissed (cold-Claude): entries written as headings at the section's own level are missed - Same as round 2. Decision part 3 ends the section at the next heading of the same or higher level, and AC-4 tests that boundary on purpose.
- Dismissed (cold-Claude): "Spec Problem", numbered, bold or "(1)" headings are missed - Same as rounds 1 to 3. Both prompts give the exact heading. The trailing-comment form is listed above.
- Dismissed (cold-Claude): `N/A`, `No spec problems found.` and similar cause a stop - Same as rounds 1 to 3. The spec defines only `None` as empty, the prompt says to omit an empty section, and the stop is visible.
- Dismissed (cold-Claude): the implement prompts do not explain a retained `Spec Problems` section - Same as round 1. The accepting `Human` row is in the spec, which the implement prompt makes binding over the plan, and the lens itself notes that the scope cap limits the effect.
- Dismissed (cold-Claude): the template's placeholder `Author` row could reach the PR text - Same as round 1. The spec template ships the same row.
- Dismissed (cold-Claude): the detector tests omit qualified `None` bodies, same-level entries, decorated headings and `N/A` - These are the behaviors dismissed above, so there is no wrong result for a test to pin.
- Dismissed (cold-Codex): an adopter template containing its own `Spec Problems` placeholder triggers a stop - Same as round 3. Canon's template has no such heading, which AC-16 requires. An adopter would have to add it, and the result is a visible stop on a plan that was never written.

### Verdict for this round

- [ ] Approved
- [x] Approved with nits
- [ ] Changes requested
- [ ] Spec gap
