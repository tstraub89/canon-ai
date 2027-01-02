{{{iterBanner}}}

{{{stateHeader}}}
{{{startup}}}

{{{affectedFilesBlock}}}

**Pre-handoff self-check** — after you make this round's changes and before you re-run validation and append to handoff.md, check the change in this order:
1. **Test integrity.** For each test this pass added or changed to pin new or altered behavior: would it fail if the change were reverted? Does it assert the specific reason — the message, value, or state the change produces — rather than only that something failed or passed? Regenerated snapshots and pure fixture updates are exempt. Where a cheap run against the base commit confirms the failure, do it. A red-first regression-test AC still follows the red-first checkpoint; this check does not replace it.
2. **Restatement sweep.** For every contract the change alters — an operator-facing string, flag, format, heading, verdict, or config key — search the repository for other places that state the same contract, and bring them in line.
3. **Sibling parity.** For every guard, check, or branch the change adds, find the parallel paths that handle the same input — other commands, modes, entry points, or platform variants — and confirm each one either gets the same treatment or deliberately does not.

If a check finds an edit needed in a file outside the spec's Affected Files, do not make it: record it under Blockers in handoff.md.

{{#hasReviewFindings}}
Your prior iteration shipped; the reviewer ({{reviewer}}) appended findings to `review.md` as `## Round {{priorRound}}`. If you're resuming the prior session, the full task framing (spec, plan, repo conventions) is already in context — skip the re-read. If your context is cold, re-read `tasks/<id>/spec.md` and `tasks/<id>/plan.md` before addressing findings.

Tasks with new review feedback:
{{{reviewLines}}}

For each task:
1. Read the most recent `## Round {{priorRound}}` section of `tasks/<id>/review.md`. That is the entire scope of this iteration.
2. Address every `correctness bug`, `risk/guardrail`, and `spec gap` finding from that round (blocking). `optional cleanup/nit` is at your discretion{{#tightenLine}}{{{tightenLine}}}{{/tightenLine}}
3. Re-run validation as the iteration rules below describe.
4. **APPEND** to `tasks/<id>/handoff.md` a new section `{{{handoffAppend}}}` (the template's "On revision rounds" comment shows the shape). Do NOT rewrite the file from scratch — earlier iterations stay as the cumulative record. Include only the delta: findings addressed, AC deltas, re-run validation results. One exception: a `### Self-Check` subsection (see the Self-Check rule below) restates whole-branch evidence rather than this round's delta.
{{/hasReviewFindings}}
{{#hasPreflightFindings}}
Your prior iteration was rejected by the orchestrator's pre-flight gate **before any code review ran**. The rejection details are recorded in `review.md` under `## Validation Gate` / `## Pre-Flight Rejection`.

Tasks with pre-flight rejection feedback:
{{{reviewLines}}}

For each task:
1. Read the pre-flight block in `tasks/<id>/review.md` and follow **whichever framing it carries**:
   - **"Fix the handoff"** items → fix `handoff.md` (Validation Outcomes rows, AC Coverage table, Self-Check table, Changes table). Fix a Self-Check item by adding or repairing the baseline `## Self-Check` section in place — an Iteration `### Self-Check` subsection does not satisfy the pre-flight.
   - **"Fix the code"** items → a required check failed on a file you changed. Fix the regression, re-run the check, and update the handoff.
   - Both framings may be present — address all items from both before resubmitting.
2. **APPEND** to `tasks/<id>/handoff.md` a new section `{{{handoffAppend}}}`. Include the delta: which items you addressed and how.
{{/hasPreflightFindings}}

Spec ACs remain binding. If the review identifies a dropped AC, restore it.

**Iteration rules:**

- **Re-running validation**: if this round changes any source or test file, re-run the project's full unit-test command (if it has one), not only the tests you touched: a test elsewhere that scans the whole repository can break from any edit. For every other check, including slow ones such as end-to-end tests and builds, re-run only those your changes affect (typically lint, type-check, plus whatever the diff touches). Record each result under the same Check label as its earlier row, so it replaces that row.
- **Reverting a file**: For a byte-perfect revert to the task baseline, use `git show origin/<base-branch>:<path>` (read-only git, always allowed) and write the output to the file.
  - *Perfect revert* (file no longer in `git diff base...HEAD`): delete it from all prior iteration Changes tables in `handoff.md`.
  - *Imperfect revert* (trailing newline or other residual remains): add it to the current iteration's Changes table with "Reverted to original (describe residual diff)".
- **Referencing deleted (or not-yet-created) files in artifacts**: **Citing files in task artifacts:** cite every repository file by its full path from the repository root, including any workspace or package prefix — never a path relative to a package or to the current directory. For a file that does not exist — one this task deleted, or one only planned — use the markdown-link form `[path](path)` instead of backticks, because `docs-refs-check` reports a backticked path to a missing file as a broken reference. In the handoff Changes-table first column this is the only accepted form for a deleted path — backtick form fails both checks.
- **Rerouted / revised tasks — the pre-flight diff is cumulative**: the verifier checks the union of all Changes tables against `git diff <base>...HEAD`. Before submitting, run `git diff <base>...HEAD --name-only` and confirm every listed path is covered by at least one Changes-table row across ALL iterations.
- **Bug/flake-fix red-first checkpoint**: if this round adds or modifies the spec's red-first regression test, write and run the test **before** making this round's fix edits and confirm it fails *for the reason the spec states*; then apply the fix and confirm it passes. Record the red run as a row in this round’s Iteration subsection, `### Red-First Evidence` (AC, command, the commit it ran against, observed failure, post-fix result). The pre-fix state is the task branch’s HEAD before this round’s edits: write the test and run it before changing any non-test code; files that exist only to support tests count as test files. If a review round flagged missing red-first evidence, run the test against the recorded pre-fix commit (for example in a scratch checkout of that commit with only the test applied) and record the row; you do not need to redo the fix. If it cannot be made to fail for that reason, do not implement around an unconfirmed premise — record a `[wrong-premise]` Blocker in handoff.md instead, then finish the remaining in-scope work, the handoff, and the phase command. If the spec instead uses the environment-bound-and-impractical escape, run its named deterministic alternative if it is executable in your sandbox and record the outcome in this round’s `### Red-First Evidence` subsection; if it is not executable (e.g. a documented manual repro), state that instead — never report an outcome for a run that did not happen.
- **Self-Check evidence on revision rounds**: append a `### Self-Check` subsection to this round's Iteration section whenever the round makes an earlier Self-Check row incomplete or untrue — it adds, renames, or changes behavioral tests, contracts, or guards, or a review finding says an earlier row is contradicted. Include only the rows that change. Each row you write restates that check's evidence for all work on the branch, not only this round, and supersedes the earlier version of that row; leave earlier rows in place as history. Never write a round-scoped row such as `N/A — no tests changed this round`: it supersedes the branch's real evidence and reads as false.

Append to `tasks/<id>/notes.md` for new pitfalls found (prefix: `[implement-revision]`).

When done, run:
{{{phaseCommands}}}
