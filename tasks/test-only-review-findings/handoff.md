# Implementation Handoff: test-only-review-findings

> Author: implementer | Spec: `tasks/test-only-review-findings/spec.md` | Plan: `tasks/test-only-review-findings/plan.md`
>
> **Per-iteration sections.** This file is cumulative across review rounds. The sections below cover Iteration 1 (initial implementation). On subsequent revisions, append a new `## Iteration N — addressing review round N-1` section near the bottom rather than rewriting the file — the reviewer reads it as the cumulative record.

## Changes

> One row per file changed — or a comma-separated list of files in the first column when they're tightly coupled (e.g. a source file with its test, or a generated artifact with its source script). The first column holds one or more tokens — each either `` `path/to/file.ext` `` or `[path/to/file.ext](url)` — separated by commas, with an optional short note after the last token. No wildcards, no unfilled `<placeholder>` text, and no prose-embedded paths. Group only files that change together for the same reason; unrelated files read better on separate rows. Every listed path must exist in `git diff <base>...HEAD` after auto-commit, except gitignored build output listed beside its generator and this task's own artifacts under `tasks/<id>/`; those may be listed without appearing in the diff and are not checked.
>
> The pre-flight coverage check reads rows ONLY from this table and from `### Changes` tables inside `## Iteration N` sections. A file-list table under any other heading is invisible to it — don't invent new coverage sections.
>
> **Deleting a file?** In this table use the `[path/to/file.ext](path/to/file.ext)` markdown-link form — **not** backticks and **not** bare prose. Backticks trip `docs-refs-check` (a backtick path-ref to a now-missing path under a `validDirs` dir reads as broken); bare prose fails this table's path parse (the first column must be a backtick-path or a markdown-link). The markdown-link is the one form that satisfies both.

> **Directory paths:** backticking a path to an existing directory is fine — `docs-refs-check` accepts it. A backticked directory path that no longer exists (for example, one this task deleted) can be reported as a missing reference, so describe removed directories in prose or use the markdown-link form above.

| File | What Changed |
|---|---|
| `src/orchestrator/docs-freshness.ts` | Added `code_review.test_findings` parsing, defaults, hard errors, unknown-key handling and docs-freshness top-level recognition. |
| `src/orchestrator/policy.ts` | Added main-checkout require helper with warn-once behavior and delicate-aware effective mode. |
| `src/orchestrator/main.ts` | Validates the section at startup in all providers, except plain `--ship`. |
| `src/orchestrator/phases/code-review.ts` | Reads the main-checkout setting before launching reviewers, applies the bundle-wide delicate override, logs one mode line and passes the mode to the foreman prompt. |
| `src/orchestrator/prompts/index.ts`, `src/orchestrator/prompts/templates/code-review-foreman.md` | Added conditional test-gap classification, Stage 2 behavior, verdict rules and carried-gap recording while preserving the default output. After PR review: archived-review guidance keeps carried gaps out of a later reroute's plan and implement scope. |
| `src/orchestrator/prompts/templates/qa.md` | Maps carried gaps to untracked risk follow-ups and excludes their Partial ACs from dropped-AC counts. |
| `src/cli/commands/doctor.ts` | Added the unconditional Code review config check. |
| `.claude/agents/code-review-anchored.md`, `templates/.claude/agents/code-review-anchored.md` | Allows Stage 2 after failed Stage 1 only when requested by the foreman and describes the conditional return form. |
| `.canon/templates/review.md`, `templates/.canon/templates/review.md` | Qualified Stage 1, Self-Check and round 3+ guidance for carrying mode. |
| `.canon/README.md`, `templates/.canon/README.md` | Documented the setting and added it to the example config. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Documented configuration, blocking cases, doctor behavior and main-checkout reads; qualified round 3+ and config inventory text. |
| `README.md` | Documented setting behavior and updated doctor/config inventories. |
| `docs/decisions.md` | Qualified existing review decisions and recorded the opt-in decision and evidence. |
| `tests/docs-freshness.test.ts` | Covers config defaults, valid and invalid values, unknown keys, loader errors and top-level recognition. |
| `tests/run-task-codex-config.test.ts` | Covers startup validation in all providers, plain ship exemption and main-checkout precedence over both differing worktree values. |
| `tests/run-task-code-review.test.ts` | Covers invalid/unreadable round stops, delicate bundle override, prompt mode and exactly one effective-mode line. |
| `tests/cli.test.ts` | Covers doctor outcomes and Gemini check visibility. |
| `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json` | Covers carry and default prompt behavior, blocking/verdict/QA rules and four carry goldens; updated three QA goldens. |
| `tests/red-first-evidence-template.test.ts` | Covers charter and review-template conditional Stage 2 wording. |
| `dist/cli/index.js`, `dist/orchestrator/run-task.js` | Rebuilt committed CLI artifacts. |

## Canon Governance

The authoritative provenance stamp for this task lives in `status.json.canon`. Reference those fields here instead of duplicating them as a second source of truth.

| Field | Source |
|---|---|
| Upstream repo | `status.json.canon.upstream_repo` |
| Upstream commit | `status.json.canon.upstream_commit` |
| Orchestrator commit | `status.json.canon.orchestrator_commit` |
| Codex CLI | `status.json.canon.codex_cli` |
| Claude Code | `status.json.canon.claude_code` |
| Canon version | `status.json.canon.canon_version` |

The Codex CLI row applies in mixed mode. Gemini runs use agy, whose resolved model and effort appear in invocation metrics.

## Intent & Rationale

The setting is parsed independently from docs freshness, validated from the main checkout at startup and at each review round, and reduced to a single effective mode before any reviewer starts. Carry-specific foreman instructions are Mustache-conditional so the default rendered review remains byte-identical. The anchored charter and QA prompt carry the corresponding rules; managed mirrors and built output are synchronized.

## Deviations from Plan

**Spec ACs are binding. Plan approach is guidance.** You may implement differently than the plan specifies if you have good reason — document it here. Undocumented deviations and silently dropped ACs are critical violations.

| Deviation | Rationale | AC impact |
|---|---|---|
| Operator edit: the Node 22 allowance first added to the existing doctor CLI tests was removed. | The runner now uses Node 24, so the original exit-status assertions hold unchanged; `tests/cli.test.ts` passes 238 of 238 on Node 24. |

## AC Coverage

Cross-reference each Acceptance Criterion from spec.md and confirm it is met. AC IDs may be flat-numbered (`AC-1`) or grouped under section letters (`AC-A1`) — mirror whatever scheme spec.md uses.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | `tests/docs-freshness.test.ts` covers missing file/section/key and both configured values. |
| AC-2 | Met | Invalid section/value messages include key, received value and allowed values; unknown nested keys and docs-freshness recognition are covered. |
| AC-3 | Met | `tests/run-task-codex-config.test.ts` covers mixed, Claude and Gemini with normal, dry-run and ship dry-run; plain ship reaches archive with invalid setting. |
| AC-4 | Met | `tests/cli.test.ts` covers default/configured/warn/fail and Gemini doctor visibility without Codex config. |
| AC-5 | Met | Round tests stop before cold reviewer on invalid or unreadable config; linked-worktree test confirms default root remains main checkout for both differing mode values. |
| AC-6 | Met | Plain carry, delicate, one-delicate bundle and plain block cases assert whether `test-gap` instructions appear. |
| AC-7 | Met | Round test asserts exactly one effective mode line for block, carry and delicate override. |
| AC-8 | Met | Existing eight prompt golden values remained unchanged and passed before regeneration and in the final suite. |
| AC-9 | Met | Carry prompt goldens cover mixed round 1, mixed round 3, Claude and Gemini; assertions cover definition, all blocking cases and both required absences. |
| AC-10 | Met | Carry prompt assertions cover all verdict and no-Stage-2 rules. |
| AC-11 | Met | Foreman prompt and anchored charter assertions cover conditional Stage 2 and the unchanged return shape. |
| AC-12 | Met | Carry prompt assertions cover heading level/location, fields, Partial AC note, Stage 1 Pass and round 3+ retention. |
| AC-13 | Met | QA prompt assertions cover final-round extraction, risk/untracked/Test gap prefix, no duplicate scope row, no test edits and dropped-AC/Root Cause handling; QA goldens updated. |
| AC-14 | Met | Required docs and mirrors updated; in-place qualifications and config/doctor inventories checked by the recorded restatement sweep. |
| AC-15 | Met | New end-of-file decision entry records the evidence, blocking cases and foreman-only classification rationale without naming an adopter. |
| AC-16 | Met | Template sync check passed; build completed and generated dist artifacts are listed above. |

## Edge Cases Considered

- No red-first regression-test ACs were specified. Canon’s own default remains `block`.

## Blockers

- None. The broader config-policy descriptions in `docs/patterns.md` and the test inventory in `docs/codebase-map.md` were inspected during the sweep; they describe Codex/Agy model policy and the Codex config test surface, so they do not contradict this separate code-review setting and were left unchanged.

## Red-First Evidence

> Record one row per red-first AC. “Ran against” is the commit of the pre-fix code. In place of a pre-fix failure excerpt, the only alternatives are a reference to a `[wrong-premise]` Blocker, or (for an environment-bound escape) the named alternative's outcome or a statement that it was not executable and why. If the task has no red-first ACs, leave the “none” placeholder row.

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| None — the spec has no red-first regression-test AC. | N/A | N/A | N/A | N/A |

## Self-Check

> One row per pre-handoff self-check, each with evidence a reviewer can check against the diff. **Test integrity:** each behavioral test added or changed, the assertion that pins its failure reason, and how you know it fails without the change (a Red-First Evidence row counts; regenerated snapshots and fixture-only edits are exempt and can be summarized in one line). **Restatement sweep:** the search pattern(s) you ran for each changed contract, and every hit outside Affected Files with how it was handled — updated, or recorded as a Blocker. **Sibling parity:** the parallel paths you examined for each added guard or branch, and whether each got the same treatment, or why not. A row may read `N/A — <reason>`. Write a literal pipe inside a cell as `\|`. Cite paths by the same file-citation rule as the rest of this handoff (full repository-root paths; the markdown-link form for a file that does not exist).

| Check | Evidence |
|---|---|
| Test integrity | `tests/docs-freshness.test.ts`: literal mode/default/error assertions; `tests/run-task-codex-config.test.ts`: nonzero startup, unchanged status and no agent log; `tests/run-task-code-review.test.ts`: no cold/foreman event, still-pending status, exact mode line and carry-only prompt; `tests/cli.test.ts`: doctor status/detail; `tests/run-task-prompts.test.ts`: carry-only rules, all six blocking cases, verdict rules and both forbidden phrases; `tests/red-first-evidence-template.test.ts`: charter/template qualifications. Reverting the parser, startup gate, mode decision or conditional prompt makes these assertions fail; existing AC-8 goldens verify default bytes. |
| Restatement sweep | Ran `grep -rnEi 'stage 1\|stage 2\|test.integrity\|round.?3\|code-bug\|Codex config\|`agy` section' README.md docs .canon .claude src/orchestrator/prompts`. Updated all in-scope code-review statements in `README.md`, `docs/pipeline-orchestrator.md`, `.canon/README.md`, `docs/decisions.md`, the review template and foreman/QA prompts. Hits in `docs/patterns.md` describe Codex/Agy model-policy reads; `docs/codebase-map.md` identifies the Codex config test file; `.claude/agents/code-review-cold.md` intentionally keeps cold-lens test-integrity wording. None contradicts the separate setting, so no outside-scope edit was needed. |
| Sibling parity | Startup parse/doctor: section recognized in docs freshness, validated in mixed/Claude/Gemini, doctor unconditional; plain ship skips validation. Round handling: all providers use the main-checkout default-root helper before cold lens; delicate is bundle-wide; unknown keys warn once. Prompt parity: default branch stays unchanged; carry-specific rules reach mixed/Claude/Gemini; QA mapping is unconditional as specified. |

## Validation Outcomes

> All applicable checks must record a result before submitting for review. Result values:
>
> | Value | Use when |
> |---|---|
> | `Pass` | Agent ran the check; it passed. |
> | `Fail` | Agent ran the check; it failed. Move unresolved failures to Blockers. |
> | `not_configured` | Check doesn't apply to this task type. Only valid for non-required checks. |
> | `N/A` | Legacy synonym for `not_configured`. Prefer `not_configured` going forward. |
> | `human_pending` | Only a human can run this (OAuth, cross-browser, deployed-only smoke). Required checks may use this state; the `human_review` gate will refuse to close the task until the human resolves it OR writes an explicit waiver in done.md. |
> | `deferred_by_spec` | Explicitly out of scope per spec. Requires a spec citation in Notes (e.g., `Spec: §Non-Goals — explicitly defers this`). |
> | `blocked` | Check would have run but infrastructure was unavailable (CI down, network out). Triage required — distinct from `Fail`. |
>
> A `Fail` row whose cause lies outside this task's diff: name the result `Fail – unrelated` explicitly, and Notes must cite a specific file reference outside this task's affected files (a sibling worktree path, a fixed-port test's own file, an unrelated spec's path) — the code reviewer only accepts `Fail – unrelated` when Notes names such a reference credibly. Pre-flight's own check is textual — naming a changed file in that row, even to say it passed, can reclassify the whole row as task-owned and reject the handoff. Don't rely on an unqualified filename escaping the check; keep Notes free of any path from this task's diff.
> Record every check in spec.md's Validation Required section here, plus any extra checks you ran. Required checks should not be marked `N/A` or `not_configured` — run the check or adjust the spec; the code reviewer verifies coverage against the spec. The `Check` cell is for human readability (the pre-flight gate no longer string-matches it against the spec), so write whatever names the check clearly — but keep a check's label identical across a baseline row and any later `### Re-run validation` row so its result updates in place.

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Final run passed. |
| `npm run type-check` | Pass | Final run passed. |
| `npm test` | Pass | Final full suite: 2,629 passed, 1 skipped, 0 failed. |
| `npm run build` | Pass | Final build succeeded; dist output rebuilt. |
| `npm run sync-templates:check` | Pass | All canon-managed files in sync. |
| `npm run docs-refs-check` | Pass | All refs OK, including adopter fixture test. |

## Ready for Review

- [x] All spec ACs met (see AC Coverage table above)
- [x] All applicable validation checks pass (no failures)
- [x] All deviations from plan documented with rationale

---

<!--
On revision rounds, append below this line:

## Iteration N — addressing review round N-1

### Changes

> One row per file changed in this iteration, or a comma-separated list when files are tightly coupled — see the baseline Changes note above for the grouping guidance and token format. No wildcards, no unfilled `<placeholder>` text, and no prose-embedded paths. (Deleted files: `[path](path)` markdown-link form only — see the baseline Changes note.)

| File | What Changed |
|---|---|

> **Reverting a file?** Perfect revert (no longer in `git diff base...HEAD`): delete it from all prior Changes tables and omit it here. Imperfect revert (still in diff, e.g. trailing newline): add it here as "Reverted to original (describe residual diff)".

### Findings addressed

- _correctness bug:_ "<one-line summary>" → fixed at file:line
- _risk/guardrail:_ ... → ...
- _spec gap:_ ... → ...
- _optional cleanup/nit:_ ... → addressed / deferred (rationale)

### AC deltas (if any)

- AC-N: was Partial → now Met (file:line)

### Red-First Evidence

_Include only when this round adds or changes a red-first test or adds missing evidence._

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|

### Self-Check

_Include only when this round makes an earlier Self-Check row incomplete or untrue, and include only the rows it updates. Each row restates that check's evidence for all work on the branch, not only this round, and supersedes every earlier version of that row (earlier rows stay in place as history). This subsection never replaces the baseline `## Self-Check` section._

| Check | Evidence |
|---|---|

### Re-run validation (only checks that re-ran)

| Check | Result | Notes |
|---|---|---|
| `<lint>` | Pass | |
-->

## Iteration 1 — addressing pre-flight rejection

### Changes

| File | What Changed |
|---|---|
| `tasks/test-only-review-findings/handoff.md` | Escaped the literal alternation pipes in the baseline Restatement sweep command so the Self-Check row parses as exactly two Markdown table cells. |

### Findings addressed

- _pre-flight rejection:_ Restatement sweep row had extra cells because literal `|` characters in the grep expression were unescaped; repaired the baseline row in place with `\|` escapes.

### AC deltas

- None. No product code or tests changed in this iteration.

### Self-Check

| Check | Evidence |
|---|---|
| Restatement sweep | The baseline row now contains escaped regex alternation pipes; the command and hit classification remain unchanged. This addresses the table-structure rejection without changing the recorded search evidence. |

### Re-run validation (only checks that re-ran)

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Re-run passed. |
| `npm run type-check` | Pass | Re-run passed. |
| `npm test` | Pass | Re-run full suite: 2,629 passed, 1 skipped, 0 failed. |
| `npm run build` | Pass | Re-run passed. |
| `npm run sync-templates:check` | Pass | Re-run passed; all canon-managed files are in sync. |
| `npm run docs-refs-check` | Pass | Re-run passed; all refs OK. |

## Iteration 2 — addressing review round 1

### Changes

| File | What Changed |
|---|---|
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Moved Code review settings below the complete Gemini settings section, preserving the Gemini heading's content. |
| `src/orchestrator/prompts/templates/code-review-foreman.md` | Lists `test-gap` as a carried-mode finding altitude while preserving default rendered wording. |
| `src/orchestrator/prompts/templates/qa.md` | Tells QA to ignore headings in HTML comments and emit only the carried gap's `Test gap:` row. |
| `.canon/templates/review.md`, `templates/.canon/templates/review.md` | Qualified the Stage 2 heading for reviews whose instructions allow carrying. |
| `README.md`, `.canon/README.md`, `templates/.canon/README.md` | Formatted the config key and linked to the correct named section. |
| `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json` | Made the carry round 3 golden render Round 3, asserted the round 3+ retention rule and all required AC-10–12 prompt rules, and updated QA prompt goldens. |
| `tests/run-task-code-review.test.ts` | Asserted the code-review phase calls the config helper without a worktree root argument. |
| `dist/orchestrator/run-task.js` | Rebuilt output after foreman and QA prompt template changes. |
| `tasks/test-only-review-findings/notes.md` | Recorded docs-refs-check's symbol handling for dotted inline config keys. |
| `tasks/test-only-review-findings/handoff.md` | Corrected the stale doctor-test description and recorded the review fixes, self-check and validation. |

### Findings addressed

- _correctness bug:_ Code review settings interrupted the Gemini section → moved the section below the final Gemini settings paragraph in both docs copies.
- _correctness bug:_ The carry round 3 golden rendered Round 2 → built it from a state with two completed iterations and asserted `This is Round 3` plus round 3+ retention.
- _correctness bug:_ Required carry assertions were missing → added rendered-prompt assertions for bundle-wide blocking, Stage 2 absence, product-code confirmation/citation, conditional Stage 1 failure return, and carried-gap record fields on round 1 and round 3+.
- _correctness bug:_ No phase test pinned use of the main checkout config → the phase test now fails with a specific assertion if a root argument is passed.
- _correctness bug:_ Handoff overclaimed test coverage → corrected AC-9 through AC-12 deltas below, updated this iteration's Test integrity evidence, and removed the stale Node-major statement from the `tests/cli.test.ts` Changes description.
- _risk/guardrail:_ QA could mistake the commented template heading for the final review round → explicitly ignores headings in HTML comments; the rendered prompt test pins this, and QA goldens were regenerated.
- _optional cleanup/nit:_ Clarified QA follow-up exclusivity, carry-mode finding altitude, the Stage 2 heading, and README setting formatting/section link.

### AC deltas

- AC-5: Partial → Met; `tests/run-task-code-review.test.ts` asserts no task-worktree root is passed to the phase's config reader.
- AC-9: Partial → Met; `tests/run-task-prompts.test.ts` renders a true Round 3 prompt and asserts its retention rule; the carry golden was regenerated.
- AC-10: Partial → Met; rendered-prompt assertions now pin bundle-wide blocking, no approval without Stage 2, `spec_gap` behavior, and foreman product-code confirmation.
- AC-11: Partial → Met; rendered-prompt assertions pin product-code `file:line` citations, Stage 2 after Stage 1 failure, conditional acceptance of that return, and absence of the exception in default mode.
- AC-12: Partial → Met; round 1 and round 3+ prompt assertions pin the heading, entry fields, Partial note and Stage 1 Pass rule; round 3+ retention is asserted.
- AC-13: Remains Met; the QA assertion additionally pins ignoring HTML-comment headings and the single `Test gap:` row.
- AC-14: Partial → Met; Gemini settings now remain under `### Gemini settings`, with Code review settings placed after its last paragraph in both docs copies.

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/run-task-prompts.test.ts` asserts literal AC-9–12 carry rules, Round 3 and carried-gap retention; reverting the round-state change gives the old Round 2 output, and removing any conditional prompt rule makes its matching assertion fail. The QA test asserts HTML-comment handling and single-row mapping. Earlier branch tests still hold: `tests/docs-freshness.test.ts` pins literal modes, defaults and errors; `tests/run-task-codex-config.test.ts` pins the startup stop, unchanged status and main-checkout read; `tests/cli.test.ts` pins doctor status and detail; `tests/red-first-evidence-template.test.ts` pins the charter and template qualifications. Reverting the parser, startup gate, mode decision or qualifications makes them fail. `tests/run-task-code-review.test.ts` asserts `roots.length === 0`, so passing the worktree root fails with that reason. Existing AC-8 goldens remain unchanged. The scoped run `node --test --import ./tests/md-loader-register.mjs --import tsx tests/run-task-prompts.test.ts tests/run-task-code-review.test.ts` passed. |
| Restatement sweep | Searched `README.md docs .canon templates/docs src/orchestrator/prompts tests/run-task-prompts.test.ts` for `Stage 2 (only if Stage 1 passed)`, `Stage 2 / Findings`, `last .*## Round N`, `code_review.test_findings`, and `Code review settings`. Relevant hits were in the changed in-scope docs/prompts/tests and their `templates/` mirrors, all updated. `docs-refs-check` initially rejected the bare dotted key as an unresolved symbol; quoting it in JSON key form fixed that reference, and the rerun passed. |

### Re-run validation (only checks that re-ran)

| Check | Result | Notes |
|---|---|---|
| `node --test --import ./tests/md-loader-register.mjs --import tsx tests/run-task-prompts.test.ts tests/run-task-code-review.test.ts` | Pass | 168 tests passed, 0 failed. |
| `npm run lint` | Pass | Passed. |
| `npm run type-check` | Pass | Passed. |
| `npm run build` | Pass | Passed; generated `dist/orchestrator/run-task.js` is listed in Changes. |
| `npm run sync-templates:check` | Pass | All canon-managed files in sync. |
| `npm run docs-refs-check` | Pass | All refs OK after formatting the dotted config key as a quoted JSON key. |
