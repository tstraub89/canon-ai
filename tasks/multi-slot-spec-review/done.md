# Completion Summary: multi-slot-spec-review — Support parallel multi-slot spec-review lenses and synthesis

> For the human. This is what you need to know.

## What Changed

Spec review can now run several reviewers in parallel. Set spec_reviewers under the roles section of the .canon/config.json file to an ordered list such as `["claude", "codex"]`. Each listed backend reviews the spec as a read-only, fresh lens, and canon writes its findings to `tasks/<id>/spec-review-lens-<backend>.md` once every lens returns a valid answer. The existing `roles.spec_reviewer` then synthesizes them into `spec-review.md` and the verdict. The default is an empty list, so existing projects keep the single-session flow. With `-I`, the lenses run unattended first and the interactive synthesis session opens afterward. A failed lens parks the phase as blocked, restores the review counters and keeps no resumable lens session. Duplicate or unknown backend names stop startup with an error that names the setting. Workflow metrics record each lens run as `<backend>:spec-review-lens`.

Also fixed: the check that detects an unfilled spec-review template read the checkout's task folder instead of `CANON_TASKS_DIR_OVERRIDE`. With the override set, a completed review could be reset to pending, and a stale file in the checkout could hide an unfilled template. The check now reads the folder the review writes to, in both single and multi-slot modes.

## Files Changed

Source:
- `src/lib/pipeline-policy.ts` — `spec_reviewers` on `RoleConfig` (default `[]` in all six presets), included in required backends and `agy` reachability.
- `src/orchestrator/docs-freshness.ts` — shared `parseBackendList` validates `roles.spec_reviewers`.
- `src/orchestrator/phases/spec-review.ts` — lens validator, parallel dispatch, failure mapping, artifact writes, foreman synthesis, byte budget, `taskDirFor` guard.
- `src/orchestrator/phases/code-review.ts` — exports shared lens helpers with default-preserving parameters; opt-in indentation-preserving section reader.
- `src/orchestrator/prompts/index.ts` — `promptSpecReviewLens`, `promptSpecReviewForeman`, `SpecLensInput`.
- `src/orchestrator/prompts/templates/spec-review-lens.md` (new), `src/orchestrator/prompts/templates/spec-review-foreman.md` (new).
- `src/orchestrator/agents/backend.ts`, `src/orchestrator/agents/claude.ts` — role-aware prompt-argument measurement that matches the launched argument.
- `src/orchestrator/metrics.ts` — documents `<backend>:spec-review-lens`.
- `scripts/docs-refs-check.mjs` — exempts `spec-review-lens-(?:claude|codex|agy).md`.
- `dist/cli/index.js`, `dist/orchestrator/run-task.js` — rebuilt bundles.

Tests:
- `tests/run-task-spec-review.test.ts` (new), `tests/run-task-prompts.test.ts`, `tests/pipeline-policy.test.ts`, `tests/docs-freshness.test.ts`, `tests/cli.test.ts`, `tests/run-task-safety-providers.test.ts`, `tests/sync-canon-templates.test.ts`, `tests/docs-refs-check.test.ts`.

Docs, skills and mirrors:
- `docs/pipeline-orchestrator.md`, `docs/decisions.md`, `docs/BACKLOG.md`, `README.md`, `.canon/README.md`.
- `.agents/skills/canon-init/SKILL.md`, `.agents/skills/canon-spec/SKILL.md`, `.agents/skills/canon-pipeline/SKILL.md`, and their `.claude/skills/` and `templates/` mirrors.
- `templates/docs/pipeline-orchestrator.md`, `templates/.canon/README.md`, `templates/scripts/docs-refs-check.mjs`.

## How to Test

1. Leave `roles.spec_reviewers` unset (or `[]`), then run a full-tier task through spec review. Expected: one review session, no `spec-review-lens-*.md` files, and the same behavior as before.
2. Set `roles.spec_reviewers` to two backends that are both installed, then run spec review. Expected: both lenses run, their files appear in the task folder, the spec reviewer's `spec-review.md` cites them and sets the verdict, and workflow metrics show one `<backend>:spec-review-lens` row per lens.
3. With the same setting, run spec review with `-I`. Expected: the lenses finish unattended first, then the interactive synthesis session opens with their findings.
4. Put a duplicate or unknown backend in `roles.spec_reviewers` and start a task. Expected: startup stops and names the setting, the value received and the allowed values.
5. Remove one backend from the list (leaving at least one) and re-run spec review. Expected: the removed backend's lens file is deleted and only the remaining lenses run.
6. Make one lens fail, for example by signing that tool out, then run spec review. Expected: the phase parks as blocked and names the failed lens. After you fix it and re-run, the lenses start fresh and the synthesis session continues its own earlier session, not the failed lens's.
7. Set `CANON_TASKS_DIR_OVERRIDE` to a folder outside the checkout, then complete spec review there. Expected: spec review stays done, and an unfilled template in that folder is still caught.

## Test Results

Recorded in `tasks/multi-slot-spec-review/handoff.md` (iteration 4 re-run). QA did not re-run these checks.

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Per handoff, iteration 4 |
| `npm run type-check` | Pass | Per handoff, iteration 4 |
| `npm test` | Pass | 2,835 passed, 2 skipped (handoff). The Round 4 code-review lens recorded 2,836 passed in its own run. |
| `npm run build` | Pass | Both bundles rebuilt per handoff |
| `npm run sync-templates:check` | Pass | Per handoff, iteration 4 |
| `npm run docs-refs-check` | Pass | Per handoff, iteration 4 |
| Focused spec-review, prompt and code-review tests | Pass | 142 passed (handoff, iteration 4) |
| Red-first AC-12 (override guard) | Pass | Failure reproduced against a clean base archive (filled review reset to `pending`); the fix then passes (handoff) |
| AC-6a, AC-8 mutation checks | Pass | Handoff records that each mutation made its test fail |

Deferred by spec: none.

## Human Verification Required

No validation check is `human_pending`, so no check is waiting on a human. The following could not be confirmed in this pass and need a human run or a decision:

- No real agent sessions were launched. The Human Test Plan scenarios (1–7 in `tasks/multi-slot-spec-review/spec.md`) were not run against live backends. Scenarios 2, 3, 4, 5, 6 and 7 are covered only by unit tests with fake backends.
- The byte-budget boundary is tested against fake CLI argv. A live Claude headless foreman has not been run near the limit.
- Read-only enforcement for `agy` lenses is prompt-only, as the spec's Non-Goals state. Nothing in the test suite confirms agy's behavior.
- The Codex model cell for a spec-review lens at L and XL was checked by reading `docs/pipeline-orchestrator.md`, not by a live run.

The final diff matches the spec's intent by reading the spec, the handoff and the four review rounds. No live run confirmed it.

## Proposed Changelog

### Added

- **Spec review can run several reviewers in parallel.** Set spec_reviewers under the roles section of the .canon/config.json file to a list of backends, such as `["claude", "codex"]`. Each one reviews the spec separately and writes its own `spec-review-lens-<backend>.md` file, and the spec reviewer then combines their findings into one review and verdict. The default empty list keeps the single-reviewer flow. With `-I`, the reviewers run first and the interactive session opens with their findings. Each reviewer's run appears in workflow metrics as `<backend>:spec-review-lens`. A reviewer that fails parks spec review and names the failed backend.

### Fixed

- **Spec review reads the same task folder it writes to when `CANON_TASKS_DIR_OVERRIDE` is set.** The unfilled-template check looked in the checkout, so a finished review could be reset to pending, and a leftover file in the checkout could hide an unfilled template in the override folder.

## Judgment Calls to Confirm

All eleven rows in the spec's Judgment Calls table are `Author` calls. None was explicitly confirmed during spec review.

- Default `roles.spec_reviewers` is `[]` in all six presets — chosen: keep single-session; alternative: enable two lenses on `mixed`, `gemini` and `agy-codex`.
- Any non-empty list is multi-slot, including one entry — chosen: `length >= 1`; alternative: require `length >= 2` or collapse a one-entry list to single-session.
- `-I` with multi-slot — chosen: lenses run headless, then the foreman opens interactively; alternative: bypass multi-slot and run the existing single interactive reviewer.
- The unfilled-template guard path fix stays in this task with a red-first test — chosen: fix here; alternative: a separate bug task.
- Lens session IDs on failure are always discarded — chosen: discard; alternative: keep the ID in a lens-specific slot.
- `fullSendActive` goes to both lens and foreman prompts — chosen: forward to both; alternative: foreman only, or omit from multi-slot.
- Lens artifacts: write only active lenses and delete stale files when the list is non-empty — chosen: that rule; alternative: numbered archive history, or also delete when reset to `[]`.
- Counters are always snapshotted before multi-slot lenses — chosen: always; alternative: only when Codex is the primary spec reviewer.
- Lens validator uses `SHAPE_CHECK`, `FINDINGS` and `OVERALL_SIGNAL` with strict cross-section rules — chosen: new markers; alternative: reuse code review's `COLD_FINDINGS` and `COLD_OVERALL_SIGNAL` verbatim.
- Foreman keeps its stored session while lenses always start fresh — chosen: keep foreman continuity; alternative: force the foreman fresh every round.
- Single-session prompt templates stay untouched — chosen: keep both; alternative: unify single-session and multi-slot into one template.

## Decisions Made

- The lens validator's `approve` rule: an approval may not contain a `[blocking]` tag anywhere, and an untagged list item is invalid unless it is indented deeper than the shallowest tagged finding. A `[nit]` line can carry nested evidence. Confirmed by the reviewer in round 3 and round 4.
- A leading tag takes precedence over indentation, so a tagged item at any depth is a finding. Findings that begin on the section marker line count as indentation zero.
- The indentation-preserving section reader is opt-in (`preserveIndent`, off by default), so `code_review` keeps its trimmed behavior.
- On reroutes, the foreman calls the pass an amendment synthesis and leaves round numbers to the per-task `## Amendment Review` headings.
- The foreman re-reads the current spec and review on every follow-up, first-pass or reroute.
- Lens prompts omit writer startup instructions. The foreman keeps its artifact-writing instructions.
- Tests substitute backend methods directly instead of adding a `deps` parameter to `runSpecReviewPhase`. This is a deviation recorded in handoff.md; the public signature is unchanged.
- The AC-12 red-first ordering was not followed strictly. The base-archive reproduction is recorded in handoff.md, and the code-review round 1 lens accepted it as not material.
- During implement, Codex hit a usage limit and the task auto-blocked once (`auto_block_count` 1). It resumed on re-run.

## Open Questions

- Ship with the Round 4 nit open? The lens validator ignores text after the `OVERALL_SIGNAL` line, so an `approve` followed by a `[blocking]` line still validates. The reviewer marked it optional, and it fails only in a missed retry, not an approval that skips the foreman. Options: merge as-is, or fix before merge.
- Accept the lens validator's current treatment of an unbulleted paragraph after a `[nit]` item under `approve`? The reviewer left it because tightening could reject valid wrapped prose.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| scope | Spec Docs Impact notes not yet written to `docs/architecture.md`, `docs/codebase-map.md`, `docs/product-context.md` and `docs/patterns.md`. Also `docs/product-context.md` and `.agents/skills/canon-inline-review/SKILL.md` still describe only single-slot or code-review lenses. | post-ship |
| nit | Lens validator ignores text after the `OVERALL_SIGNAL` line, so an `approve` followed by a `[blocking]` line validates (round 4 nit, `src/orchestrator/phases/spec-review.ts`). | untracked |
| nit | Lens validator accepts an unbulleted paragraph after a `[nit]` item under `approve`, including `**Blocking**` text (`src/orchestrator/phases/spec-review.ts`). Tightening risks rejecting wrapped prose. | untracked |
| nit | Lens validator rejects `no concerns` or `none` followed by any extra words, which costs a retry. Tell the lens to write the bare phrase. | untracked |
| nit | Lens prompt body is cut out of rendered single-session prose by splitting and replacing text (`src/orchestrator/prompts/index.ts`). A template flag would stop writer text from leaking into lenses if the source wording changes. | untracked |
| nit | `promptSpecReviewLens` ignores `isReroute` and `fullSendActive`, the foreman ignores `fullSendActive`, and `startupBackend` no longer has an effect (`src/orchestrator/prompts/index.ts`). | untracked |
| nit | Reroute lens prompt has no general definition of blocking versus nit. | untracked |
| nit | Cross-review rule opens with "No agent reviews its own output" even when the author's backend is also a lens (`src/orchestrator/prompts/index.ts`). | untracked |
| nit | `.agents/skills/canon-pipeline/recovery.md` and `.agents/skills/canon-inline-review/SKILL.md` mention only code-review lenses. | untracked |
| nit | Cleanup flagged by cold reviewers and dismissed by the foreman: unused options, a single-session prompt rendered and then discarded, an always-true assignment and an outdated comment in `src/orchestrator/agents/backend.ts`. | untracked |
| nit | Handoff Changes table repeats one generic sentence, and "All spec ACs met" stays unchecked in `tasks/multi-slot-spec-review/handoff.md`. | untracked |
| observation | When every lens succeeds, counters and status are not restored, so a lens that runs a phase command it was told not to run could leave a verdict behind. Low likelihood. Code-review lenses have the same exposure. | untracked |
| observation | Exempt bundle siblings in a reroute: the phrase "review the spec as-is under first-pass rules" (`src/orchestrator/prompts/index.ts`) conflicts with the reroute template's "no review work this round". Settle the wording for both paths. | untracked |
| observation | `promptCodeReview`'s `by_path` pointer is checkout-relative (`src/orchestrator/prompts/index.ts`), so under `CANON_TASKS_DIR_OVERRIDE` it can name a different file than the one written. Recorded as a sibling gap in the spec's Known Risks. | untracked |
| observation | The lens prompt is cut at literal marker text, so a task title containing `**Verdict rules` truncates it. Very unlikely; low severity. | untracked |
| observation | Untested in production: how often real models write text the validator rejects (trailing words after `no concerns`, untagged evidence at column 0, list items inside fenced snippets). Watch the retry rate after release. | untracked |
| observation | Confirm that `claude:spec-review-lens` metric rows cannot be confused with a sub-agent row of the same name. The spec requires the label; the phase column may differ. Not verified. | untracked |

## Quality Log

- Spec verdict: changes_requested
- Human reroute?: No
- Dropped ACs: 1
- Validation gaps: 0
- Notes: Spec review took two rounds (first changes_requested, then approved_with_nits). Code review took four rounds (three changes_requested, then approved_with_nits); AC-4 was Partial until round 4. Implement hit a Codex usage limit and auto-blocked once. Claude lenses ran as general-purpose sub-agents because the named lens agent types were not registered.

## Root Cause

- execution: the lens validator accepted an `approve` next to a `[blocking]` or untagged item once any item was tagged (AC-4 Partial in rounds 1 and 3).
- context-conflicting: the reroute foreman prompt opened with a round number from the loop counter, while the reroute heading list used a separate reroute count.
- execution: the first lens prompt reused the single-session body, which kept writer startup instructions for a read-only lens.
- execution: no test ran the multi-slot phase with a stored foreman session or near the budget with the resumed form.
- context-missing: the lens prompt never stated the one-finding-per-item format the validator parses, so evidence sub-bullets read as untagged items.
- context-conflicting: the foreman template told a resumed session to re-read the spec only "if your context is cold", which points the wrong way for a warm session.
- execution: an indented `[blocking]` finding under a `[nit]` item was treated as evidence, so a valid changes-requested review was rejected.
- context-conflicting: `docs/pipeline-orchestrator.md` stated the full Codex model for any Codex lens at L, which is false for spec-review lenses (they use the `spec_review` cell).
- context-missing: operator docs and the `canon-pipeline` skill were not extended for spec lenses (Gemini checks, read-only permissions, lens parks), so the restatement sweep missed them.

Maintenance: `lessons-learned.md` plus this task's fragment have 41 entries; a human lessons sweep is due (see `docs/lessons-learned.md` → "How to use this doc").
