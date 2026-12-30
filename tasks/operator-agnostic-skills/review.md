# Code Review: operator-agnostic-skills

> Reviewer: Claude | Spec: `tasks/operator-agnostic-skills/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

Code review is synthesized by a foreman from its lenses: an anchored Claude lens that applies the Stage 1 / Stage 2 charter below and a cold-Claude lens that reads only the diff. In mixed and Gemini modes a third lens (cold-Codex or cold-Gemini), pre-obtained by the orchestrator as an unanchored diff review from a different model family, joins them; Claude mode has the anchored and cold-Claude lenses only. The foreman writes this single consolidated artifact and verdict.

The anchored review runs in two stages on the first round. **Stage 1 is a gate.** If it fails, skip Stage 2 entirely and send back — do not write code-quality findings against code that's about to change. Only when the reviewer's instructions allow carrying test gaps, Stage 2 still runs and a round with only test gaps marks Stage 1 Pass.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

Lens returns: anchored Claude (`STAGE_1: pass`, `OVERALL_SIGNAL: changes_requested`), cold Claude (`changes_requested`), and cold Codex (one P2, injected by the orchestrator). All three are valid. The foreman synthesized them against `tasks/operator-agnostic-skills/spec.md`.

## Stage 1 — Spec Compliance (gate)

### Validation Gate

- [x] The Validation Outcomes table has no `Fail` results.
- [x] Every check in the spec's "Validation Required" section was run. The anchored lens re-ran `sync-templates:check`, `docs-refs-check`, `npm run build` (no `dist/` diff), and the four affected test files: 436 pass, 0 fail. The full `npm test` run is recorded in the handoff but was not re-run during review.
- [x] No required check was skipped.
- [x] Red-first evidence: N/A, because no AC is phrased as red-first. The AC-9(f) "fails on current code" claim was confirmed by reading the code: main's `existingFiles.some(mentions)` returns `pass` for that fixture.
- [x] The diff does not contradict the Self-Check rows. One exception: the plan's Step 2.6 mirror-overwrite notice was dropped, but the handoff says "Deviations: None" (see F1). The plan is not the spec, so the gate holds, and the gap is tracked as a Stage 2 finding.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1 | Pass | `src/lib/canon-owned.ts` lists 11 sources and 11 mirrors. `scripts/sync-canon-templates.mjs:203-266` computes every target from the canonical bytes, so it converges in one pass. A missing mirror counts as drift, and a missing source raises the `no source, no mirror` error. The leak scan skips the exact mirror set. New tests in `tests/sync-canon-templates.test.ts` pass. |
| AC-2 | Pass | The anchored lens re-ran the grep over `.agents/skills`: no matches, exit 1. The handoff records the result but not the command (F6). |
| AC-3 | Pass (with wording defect F2) | The fallbacks are present in canon-spec-review, canon-spec and canon-init. The direct-read prohibition is removed. `tests/run-task-prompts.test.ts` is updated. The canon-spec-review dispatch paragraph contradicts itself (F2). |
| AC-4 | Pass | canon-init Phase 5 is gated to Claude Code. The canon-prune and docs-audit references point to `.agents/skills/`. |
| AC-5 | Pass | `scripts/docs-refs-check.mjs` and `templates/scripts/docs-refs-check.mjs` both allow `.agents`. Tests cover a valid reference and a missing one. |
| AC-6 | Pass | `AGENTS.md` is lean and points to `docs/operator.md`. `CLAUDE.md` is `@AGENTS.md`. `docs/operator.md` holds the moved sections. The three-file test is updated. |
| AC-7 | Pass | `launchGrill` is exported, points at `.agents/skills/canon-init/SKILL.md`, and uses neutral wording. Present and absent cases are tested. |
| AC-8 | Pass | `src/cli/commands/doctor.ts:381-393` and `doctorCmd` pass `shouldCheckClaudeConfig`. Pass, warn and skip cases are tested. |
| AC-9 | Pass | `src/cli/commands/doctor.ts:323-336` implements (a) through (f). Case (d) includes a whitespace and extra-lines shim variant, as Known Risks requires. |
| AC-10 | Pass | `shouldCheckClaudeConfig` is exported and all four outcomes are tested. The three Claude settings checks are gated. The handoff's row for this AC is mislabeled (F6). |
| AC-11 | Pass | `README.md` covers init, doctor, the skill location, and the discovery nudge with the standalone `CLAUDE.md` note. |
| AC-12 | Pass | `git diff main...HEAD -- src/orchestrator/` is empty. |
| AC-13 | Pass | Recorded as passing in the handoff. Partially re-run during review (see Validation Gate). |

### Dropped Sections Check

- [ ] Non-goals respected: one breach. `Agent` was removed from `allowed-tools` in four skills, against the Judgment Call that keeps that key for Claude Code ergonomics (F4).
- [x] Known Risks are addressed: the shim variant test is present and the warn detail names both fixes.
- [x] The Human Test Plan can be carried out.

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail**

## Stage 2 — Code Quality

### Summary

The engineering core is sound. The one-pass sync, the exact-set leak-scan skip, the discovery-nudge decision table and the doctor gating all match the spec, and the tests are meaningful. The blocking issues are all in the delivered skill prose or in sync ergonomics. The pre-commit hook now silently reverts edits to files that were authoritative until this change. The canon-spec-review dispatch instructions contradict themselves. And a mechanical find-and-replace left placeholder sentences inside code spans and stripped tool permissions. Each fix is small.

### Findings

#### Correctness Bugs

- **F1 — Hand edits to `.claude/skills/canon-*` are silently discarded and the reverted file is staged** (`code-bug`; flagged by 2 lenses: anchored and cold-Claude). `scripts/sync-canon-templates.mjs:258-265` (skill-mirror plan) and `scripts/sync-canon-templates.mjs:487-492` (apply and stage print nothing). Failure: a contributor edits `.claude/skills/canon-spec/SKILL.md`, which was the authoritative copy until this change and which `docs/patterns.md` and `docs/codebase-map.md` still name until QA updates them. The pre-commit hook (`sync-templates -- --stage`) then overwrites the edit with the `.agents/skills/` bytes and stages the result, and the edit is lost with no message. `tasks/operator-agnostic-skills/plan.md` Steps 2.5 and 2.6 planned the fix: the `[mirror]` describe text should say "edit <source>; the mirror is generated", and `--apply`/`--stage` should print `[mirror] regenerated <target> from <source>` to stderr for each mirror entry. Neither was built, and the handoff says "Deviations: None". Fix: implement Steps 2.5 and 2.6, and add a test asserting the stderr notice.
- **F2 — The canon-spec-review dispatch paragraph contradicts itself** (`code-bug`; flagged by 2 lenses: anchored and cold-Claude). `.agents/skills/canon-spec-review/SKILL.md:42`. It first says "Every call uses `subagent_type: spec-review-lens`" unconditionally, then "In other harnesses, use read-only subagents", then gives the sequential fallback. It also passes Claude-only `model: haiku` with no harness qualifier. Line 38 ("dispatching 3 parallel sub-agents"), the heading "Dispatch 3 sub-agents in one message", and the "three sub-agents found no issues" line near line 122 are false in sequential mode. A non-Claude operator following the first sentence will try a subagent type it does not have, which is the failure AC-3 exists to remove. Fix: state the harness cases once, without contradiction, and qualify `model: haiku` and the "in one message" wording as applying to Claude Code or to dispatch mode.
- **F3 — Placeholder sentences sit inside code spans as if they were literal tokens or tool names** (`code-bug`; flagged by 2 lenses: anchored and cold-Claude). Examples:
  - `.agents/skills/canon-changelog/SKILL.md:65-66,147`: `` `the request or arguments supplied by the user = "finalize"` ``, and `` `the request or arguments supplied by the user` version → use it ``.
  - `.agents/skills/canon-inline-review/SKILL.md:28-29`, `.agents/skills/canon-prune/SKILL.md:72`, `.agents/skills/canon-sweep/SKILL.md:102`, `.agents/skills/canon-spec-review/SKILL.md:28-30`: "use `ask the human directly`" and "Ask with `ask the human directly`".

  An agent may look for a tool named "ask the human directly", or compare the request against a literal string. Fix: rewrite each as plain prose, for example "if the user's arguments are `finalize`" and "ask the human directly". Then re-sync the mirrors.
- **F4 — `Agent` was stripped from `allowed-tools` in skills that still dispatch subagents** (`code-bug`; anchored lens). Affected: `.agents/skills/canon-spec/SKILL.md:5`, `.agents/skills/canon-init/SKILL.md:5`, `.agents/skills/canon-prune/SKILL.md:4`, `.agents/skills/canon-spec-review/SKILL.md:5`. The spec removed only `AskUserQuestion`. Its Judgment Call keeps `allowed-tools` "to preserve Claude Code permission and effort ergonomics", and these skills still tell Claude Code to dispatch subagents. The change is not listed in the handoff. Fix: restore `Agent` in all four. Unknown tool names are ignored by other harnesses, per that same Judgment Call.
- **F5 — The session-start commands now run as agent shell calls, and their compound `|| echo` / `echo` forms fall outside the skills' own `allowed-tools`** (`code-bug`, low; cold-Claude lens). Affected: `.agents/skills/canon-status/SKILL.md:12-19` and `.agents/skills/canon-spec/SKILL.md:20-24`. Before this change the harness ran these blocks as preprocessing. Now the agent runs them, and canon-status allows only `Bash(git branch|rev-list|log|status *)` and `Bash(canon task *)`, with no `echo`. Claude Code users therefore get permission prompts on a skill described as read-only. Canon-changelog's own orientation note warns against shell control structures for the same reason. Fix: list plain single commands (`git branch --show-current`, `git rev-list --count HEAD --not --remotes`, `canon task list`) and state in prose how to treat a failure or empty output. Drop the `echo` labels.

#### Risk / Guardrails

- **F6 — Handoff AC Coverage is inaccurate** (artifact; anchored lens). In `tasks/operator-agnostic-skills/handoff.md`, the AC-10 row describes README work, which is AC-11. The AC-11 row describes the CI smoke check, which matches no AC. AC-10 (`shouldCheckClaudeConfig` and its gating) has no row. AC-2 asks for "a command output recorded in handoff", but only the result is recorded, not the grep command. Fix the rows and record the command. Also list F1's resolution and the restored `allowed-tools`.

#### Optional Cleanup / Nit

- `scripts/sync-canon-templates.mjs:223-224`: a missing `.agents` source is reported twice: once by its own entry, and once by the paired `.claude` entry with "no source, no mirror" even when the mirror exists. That second message is misleading. Consider letting the mirror entry skip, since the source entry already reports. Flagged by anchored and cold-Claude.
- `scripts/sync-canon-templates.mjs:465`: the `--apply` help line still says it syncs only to `templates/`. It now also writes root `.claude/skills/canon-*`.
- `src/cli/commands/doctor.ts:335`: the warning says "replace CLAUDE.md with a single `@AGENTS.md` import line", while `README.md:163-169` says to put the import at the top and keep Claude-specific norms below it. Align the wording so adopters don't delete their `CLAUDE.md` content.
- `.agents/skills/canon-init/SKILL.md:22`: Phase 0 says `canon doctor` "may warn that no agent file mentions canon". After AC-9 it also warns about a standalone `CLAUDE.md` that doesn't mention canon even when `AGENTS.md` does. Consider a clause covering that case.
- `tests/cli.test.ts:1315-1331`: `new RegExp(row.target)` leaves the `.` unescaped. The (d) branch where the shim `CLAUDE.md` itself mentions canon (pass) is untested.
- `README.md:194`: the rewritten doctor paragraph dropped its explicit mention of the Claude Code version check. The table row at `README.md:350` still covers it.

#### Spec Gaps

(none)

### Dismissed Cold Findings

- Dismissed (cold-Codex): "When both files exist and `CLAUDE.md` is standalone, require `AGENTS.md` to mention canon." Cold-Claude flagged the same behavior at `src/cli/commands/doctor.ts:333`, so this is cross-model agreement, and it is dismissed only on explicit spec evidence: Judgment Calls row "Pass rule when both files exist and `CLAUDE.md` is standalone" chooses "Pass only when `CLAUDE.md` mentions canon … `AGENTS.md` lacking the nudge does not warn". It rejects "require both files" because that "would add a new warning for Claude-only adopters who keep an unused `AGENTS.md`", and AC-9(e) pins pass. The code matches the spec. If the human wants non-Claude agents covered here, that is a spec change, not a code bug.
- Dismissed (cold-Claude): "Only `AGENTS.md` exists → passes although Claude Code may not load `AGENTS.md`" (`src/cli/commands/doctor.ts:328`). Spec Decision §4 ("Only `AGENTS.md` exists: pass if it mentions canon") and AC-9(b) require pass, and main behaves the same way. Worth a follow-up question about Claude Code's native `AGENTS.md` loading, but it is not a defect in this diff.
- Dismissed (cold-Claude): the shim regex misses `@./AGENTS.md` and trailing comments, and matches inside code fences. The spec defines a shim as a line that is exactly `@AGENTS.md`, with whitespace allowed. The fence edge case has low likelihood.
- Dismissed (cold-Claude): "`shouldCheckClaudeConfig` can never return false in practice." The spec acknowledges this explicitly: Decision §4 note and Interaction Dependencies "Forward-looking `shouldCheckClaudeConfig` gating". Unit tests cover the skip branch, as the spec intends.
- Dismissed (cold-Claude): canon-spec-review dropped the "stop and tell the human to run `canon upgrade`" rule. Spec Decision §2 and AC-3 explicitly replace that hard stop with fallbacks. The contradictory replacement wording is kept as F2.
- Dismissed (cold-Claude): stale `.claude/skills/` restatements in `docs/patterns.md`, `docs/codebase-map.md`, `docs/decisions.md`, `docs/pipeline-orchestrator.md` and its `templates/docs/` mirror. The spec's Docs Impact section assigns these protected docs to QA. They do raise F1's urgency.
- Dismissed (cold-Claude): `checkSkills` doesn't check `write-guide.md`/`recovery.md` or mirror content drift. Main also checked only `SKILL.md`, and the spec (AC-8) scopes the check to the 9 `SKILL.md` files.
- Dismissed (cold-Claude): no migration note for the new standalone-`CLAUDE.md` warning. The spec's Known Risks accepts this ("New doctor warning on upgrade … intended"), and the warn detail names both fixes.

## Final Verdict

- [ ] **Approved** — ship as-is
- [ ] **Approved with nits** — ship after addressing optional items (or not)
- [x] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
- [ ] **Spec gap** - root cause is the spec, not the code; halt for human instead of routing to implement

Required: F1–F5 (re-sync mirrors after skill edits), F6 handoff corrections. Nits optional.

## Round 2 — verifying iteration 2's response to round 1

**Scope:** Delta — base `d05dc6042b3bad4d605409f133ad668650871e25` — reason: small fix within the files already under review

Lens returns: anchored Claude (`STAGE_1: pass`, `OVERALL_SIGNAL: approve`), cold Claude on the delta only (`changes_requested`, all findings low except one medium), and cold Codex on the delta (no actionable defects). All three are valid.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: Pass. The anchored lens re-ran `sync-templates:check` (in sync), `docs-refs-check` (OK), `npm run build` (no `dist/` diff), `type-check` and `lint` (clean), plus the four affected test files: 437 tests, 436 pass, 0 fail, 1 skipped. Nobody re-ran the full `npm test` during review; the handoff records it as passing. No AC is red-first. The effective Self-Check rows are not contradicted, apart from the minor test-coverage overstatement noted under nits.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | `scripts/sync-canon-templates.mjs:224-226` skips the paired `.claude` entry, so a missing source is reported once. The `--stage` stderr notice is asserted at `tests/sync-canon-templates.test.ts:313`. |
| AC-2 | Met | The grep was re-run with no matches. The command is now recorded in `tasks/operator-agnostic-skills/handoff.md`. |
| AC-3 | Met | `.agents/skills/canon-spec-review/SKILL.md:42` now states each harness case once: Claude Code `spec-review-lens`, read-only subagents elsewhere, and a sequential fallback. `model: haiku` is qualified with "if supported". |
| AC-4 | Met (unchanged from round 1) | The Phase 5 gate and the `.agents/skills/` cross-references are still in place. |
| AC-5 | Met (unchanged from round 1) | The docs-refs allowlist and its tests are unchanged. |
| AC-6 | Met (unchanged from round 1) | The three-file split and its test are unchanged. |
| AC-7 | Met (unchanged from round 1) | `launchGrill` and its tests are unchanged. |
| AC-8 | Met (unchanged from round 1) | `checkSkills` and its tests are unchanged. |
| AC-9 | Met | A new row covers a shim that itself mentions canon (`tests/cli.test.ts:1322`). Target matching now uses a literal `includes`. |
| AC-10 | Met (unchanged from round 1) | The gating is unchanged, and the handoff row is now correct. |
| AC-11 | Met | `README.md:194` restores the mention of the Claude Code version check. |
| AC-12 | Met | The `src/orchestrator/` diff is empty. |
| AC-13 | Met | Re-run as described above. The full `npm test` result comes from the handoff. |

### Verifying Round 1 findings

- _F1, silent mirror overwrite:_ addressed. `scripts/sync-canon-templates.mjs:495-499` prints a `[mirror] regenerated …` stderr notice, `:398` adds the "edit <source>" hint, and the help text at `:467` is updated. The test is at `tests/sync-canon-templates.test.ts:313`. ✓
- _F2, contradictory spec-review dispatch:_ addressed (`.agents/skills/canon-spec-review/SKILL.md:11,38,40,42,122`). ✓
- _F3, placeholder sentences in code spans:_ addressed. No leftover phrases in `.agents/skills/`, and the mirrors are in sync. ✓
- _F4, `Agent` stripped from `allowed-tools`:_ addressed. It is restored in canon-init, canon-spec, canon-prune and canon-spec-review. ✓
- _F5, compound session-start commands:_ addressed. canon-status and canon-spec now list single allowlisted commands. ✓
- _F6, handoff AC Coverage:_ addressed. ✓

### Stage 2 — New findings

#### Correctness Bugs

(none)

#### Optional Cleanup / Nit

- **`README.md:198` still says "make `CLAUDE.md` a one-line `@AGENTS.md` import"** (flagged by 2 lenses: anchored and cold-Claude). The doctor warning (`src/cli/commands/doctor.ts:335`) and `README.md:162-168` now both say to add the import as the first line and keep Claude-specific content below it. Kept as a nit, not a code bug: spec Decision §4 itself uses the wording "replacing it with an `@AGENTS.md` import", and the README's own consolidation section a few lines up gives the content-preserving procedure. Recommended one-line fix: "…or add `@AGENTS.md` as the first line of `CLAUDE.md`".
- **The missing-source test fixture changed** (flagged by 2 lenses: anchored and cold-Claude). `tests/sync-canon-templates.test.ts:123` now also deletes `templates/.agents/skills/canon-sweep/SKILL.md` so that `/no source, no mirror/` still matches. The realistic case, a source missing while its templates copy remains, now emits "exists but source … is missing" and has no assertion. Nothing pins that the paired `.claude` entry stays silent, which is the dedup this iteration added. Product behavior is correct, and the AC-1 "or" clause is satisfied. This is a coverage gap, not a weakened assertion. Suggested follow-up: add an assertion for the templates-present case and assert exactly one error.
- **The drift test regex doesn't pin the new "edit <source>; the mirror is generated" suffix** (anchored lens; `tests/sync-canon-templates.test.ts:135`).
- **The `--check` hint "edit <source>" misleads in the common case** (cold-Claude lens; `scripts/sync-canon-templates.mjs:398`). When the source was edited and the mirror is stale, the fix is `npm run sync-templates`, not another edit. Consider "run `npm run sync-templates`; edit <source>, not the mirror".
- **Leftover "In-progress tasks:" label** (anchored and cold-Claude). In `.agents/skills/canon-spec/SKILL.md:16-18`, the label now dangles above a prose instruction, and there is no guidance if `canon task list` fails.
- **canon-status session commands print unlabeled output** (cold-Claude, low confidence; `.agents/skills/canon-status/SKILL.md:12-18`). The bare branch name, integer and task list are easy to interpret from the command order.
- **`git add docs/ 2>/dev/null` and a `[ -f … ] &&` compound remain** (anchored and cold-Claude; `.agents/skills/canon-init/SKILL.md:190`). These predate this task: main has the same lines at `.claude/skills/canon-init/SKILL.md:188`. They are the same class of construct F5 removed, so worth a follow-up.
- **The `/canon-spec-review` wording "dispatch three parallel sub-agents" is stale** (cold-Claude; `docs/pipeline-orchestrator.md:186` and its `templates/docs/` mirror). The spec's Docs Impact assigns `docs/pipeline-orchestrator.md` to QA, so QA should pick this up.

### Dismissed Cold Findings

- Dismissed (cold-Codex): none. Codex reported no defects.
- None of the cold-Claude findings were dismissed outright. All are recorded above as nits: each holds against the code but is low severity, or is assigned to QA by the spec, or predates this task.

### Verdict for this round

- [ ] Approved
- [x] Approved with nits
- [ ] Changes requested
- [ ] Spec gap


---

<!--
On re-review, append below this line:

Heading rule for ANY append to this file: only real review rounds may use a
`## Round N` heading. The verdict parser scopes to the latest `## Round` body —
an administrative block (pre-flight rejection, halt note, audit stamp) headed
`## Round …` with no verdict checkbox makes the parser return no verdict and
breaks routing. Administrative appends use a non-Round heading (e.g.
`## Pre-Flight Rejection (round N)`) and omit the verdict checkbox entirely.

## Round N — verifying iteration N-1's response to round N-1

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
