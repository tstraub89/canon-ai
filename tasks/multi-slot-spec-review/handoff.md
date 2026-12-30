# Implementation Handoff: multi-slot-spec-review

> Author: implementer | Spec: `tasks/multi-slot-spec-review/spec.md` | Plan: `tasks/multi-slot-spec-review/plan.md`

## Changes

| File | What Changed |
|---|---|
| `.agents/skills/canon-init/SKILL.md` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `.agents/skills/canon-pipeline/SKILL.md` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `.agents/skills/canon-spec/SKILL.md` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `.canon/README.md` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `.claude/skills/canon-init/SKILL.md` | Synced mirror. |
| `.claude/skills/canon-pipeline/SKILL.md` | Synced mirror. |
| `.claude/skills/canon-spec/SKILL.md` | Synced mirror. |
| `README.md` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `dist/cli/index.js` | Generated bundle. |
| `dist/orchestrator/run-task.js` | Generated bundle. |
| `docs/BACKLOG.md` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `docs/decisions.md` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `docs/pipeline-orchestrator.md` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `scripts/docs-refs-check.mjs` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `src/lib/pipeline-policy.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `src/orchestrator/agents/backend.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `src/orchestrator/agents/claude.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `src/orchestrator/docs-freshness.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `src/orchestrator/metrics.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `src/orchestrator/phases/code-review.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `src/orchestrator/phases/spec-review.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `src/orchestrator/prompts/index.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `templates/.agents/skills/canon-init/SKILL.md` | Synced mirror. |
| `templates/.agents/skills/canon-pipeline/SKILL.md` | Synced mirror. |
| `templates/.agents/skills/canon-spec/SKILL.md` | Synced mirror. |
| `templates/.canon/README.md` | Synced mirror. |
| `templates/.claude/skills/canon-init/SKILL.md` | Synced mirror. |
| `templates/.claude/skills/canon-pipeline/SKILL.md` | Synced mirror. |
| `templates/.claude/skills/canon-spec/SKILL.md` | Synced mirror. |
| `templates/docs/pipeline-orchestrator.md` | Synced mirror. |
| `templates/scripts/docs-refs-check.mjs` | Synced mirror. |
| `tests/cli.test.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `tests/docs-freshness.test.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `tests/docs-refs-check.test.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `tests/pipeline-policy.test.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `tests/run-task-prompts.test.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `tests/run-task-safety-providers.test.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `tests/sync-canon-templates.test.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `src/orchestrator/prompts/templates/spec-review-foreman.md` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `src/orchestrator/prompts/templates/spec-review-lens.md` | Implementation, documentation, or regression coverage for multi-slot spec review. |
| `tests/run-task-spec-review.test.ts` | Implementation, documentation, or regression coverage for multi-slot spec review. |

## Intent & Rationale

Add opt-in ordered spec-review lenses, run them headless in parallel, publish their validated responses and synthesize them through the configured reviewer. The empty-list path preserves the existing single session. The override guard now reads the same task directory that the reviewer writes. Shared Claude prompt preparation supplies the byte-budget calculation and the launched argument.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| The new prompts reuse the rendered existing first-pass or reroute review body instead of extracting a task-view helper. The lens strips artifact-writing instructions and the foreman keeps them. | Preserve the existing substantive review instructions and reroute/exempt framing in one source. | AC-7 requires review of the resulting prompts and broader tests listed below. |
| The phase tests substitute backend methods directly instead of adding an injectable dependencies parameter. | Exercise the real phase and state logic without changing the public function signature. | AC-6 and AC-13 have direct coverage; several prescribed edge cases remain untested. |

## AC Coverage

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Defaults, required backends and agy reachability are covered for all presets. |
| AC-2 | Met | Parser, doctor, live configuration and dependency assertions cover the list. |
| AC-3 | Met | Shared helpers retain their default messages; existing code-review tests ran in the full suite. |
| AC-4 | Met | Validator matrix and the canonical example extracted from the lens prompt are tested. |
| AC-5 | Met | The empty-list test verifies the single backend and absence of lens artifacts; existing prompt goldens remain unchanged. |
| AC-6 | Met | Tests cover parallel start, single and Gemini bundle configurations, stale cleanup, failure mapping, retries, usage-limit precedence, counter restoration and oversized lens parking. |
| AC-6a | Met | The park-boundary test checks blocked status, the foreman session and usable session ID. |
| AC-7 | Met | Tests cover first-pass and reroute framing, exempt siblings, round-two headings, full-send, ordered evidence, cross-review and follow-up framing. |
| AC-8 | Met | Near-budget prefix fallback, fresh/resumed actual Claude CLI arguments, reviewer parity, override paths and foreman oversize are tested. |
| AC-9 | Met | Template names, refs exemption including negative case, and metric wording are updated. |
| AC-10 | Met | Operator docs, skills and generated mirrors updated. |
| AC-11 | Met | All six required checks passed; the full suite passed 2,833 tests with two skipped. |
| AC-12 | Met | Single and multi-slot override guard cases pass; a clean base archive reproduces the pre-fix failure. The original red-first ordering caveat is recorded below. |
| AC-13 | Met | Headless lenses, interactive foreman, published files and interactive byte boundary are tested. |

## Blockers

- AC-12 red-first ordering was not strictly followed: the prior session wrote shared helper changes before running the guard regression. A subsequent run against a clean archive of the base commit reproduced the specified failure; a reviewer should decide whether the ordering caveat is material.
- [ambiguity] Does untagged prose on a line following a tagged finding count as a continuation? Following the plan, it is accepted as continuation when a tagged item exists; an entirely untagged findings section is rejected.

## Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-12 | `node --test --import ./tests/md-loader-register.mjs --import tsx tests/run-task-spec-review.test.ts` | A clean archive of `7c272232bbd95add1559f1bd4540a7cf9868999b`, with only the guard fixture copied in; run after the fix was already applied in the task worktree. | Filled override review reset to pending: assertion received `pending`, expected `done`. | Both filled and unfilled single-session cases and a multi-slot unfilled case passed after the guard fix. |
| AC-6a mutation | Same command with `--test-name-pattern` set to the failed-lenses test | Temporary copy of current work, session stripping removed and earlier null assertions omitted to reach the park boundary. | Parked session was `lens-1`, expected `foreman-1`. | Park boundary retains the foreman session in the unmodified code. |
| AC-8 mutation | Same command with `--test-name-pattern` set to the Claude foreman budget test | Temporary copy of current work, role removed from measurement. | Foreman received inline evidence where the test expected by-path fallback. | The role-aware measurement selects by-path and passes. |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/pipeline-policy.test.ts` asserts all six defaults, deduplicated dependencies and agy phase reachability; `tests/docs-freshness.test.ts` asserts accepted lists and specific errors; `tests/cli.test.ts` checks the doctor catalog and duplicate rejection; `tests/run-task-safety-providers.test.ts` checks live role resolution and dependencies; `tests/docs-refs-check.test.ts` verifies the three exempt names and a non-exempt name; `tests/sync-canon-templates.test.ts` pins both template basenames. `tests/run-task-spec-review.test.ts` asserts the response matrix, error mapping and retries, launch flags, true parallel start, multi-task publication and stale cleanup, foreman session retention at the park boundary, exact Claude CLI argv, budget transitions, override paths and unfilled-template reset. `tests/run-task-prompts.test.ts` checks evidence ordering, judgment-call and full-send rules, amendment/exempt framing, canonical example validity and follow-up framing. The base-archive guard failure and session-isolation and budget mutations are recorded below. Other tests were not run against reverted implementations. |
| Restatement sweep | Searched `cold_reviewers`, `spec_reviewers`, `spec-review-lens`, `SHAPE_CHECK` and `OVERALL_SIGNAL` across source, docs, skills and prompts; updated in-scope descriptions and mirrors. `docs/product-context.md` and `.agents/skills/canon-inline-review/SKILL.md` are outside Affected Files; their descriptions remain true but incomplete. |
| Sibling parity | Checked shared code-review parsing and default error messages, fresh and resumed Claude CLI argv, Codex and Gemini lens paths, both empty and nonempty configurations, interactive and headless foremen, bundle and single-task writes, and first-pass and reroute prompts. Focused tests exercise these branches; the single-session goldens remain unchanged. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | |
| `npm run type-check` | Pass | |
| `npm test` | Pass | Final run passed 2,833 tests with two skipped; the later test-only counter assertions also passed in the scoped run. |
| `npm run build` | Pass | Both dist bundles rebuilt after source changes. |
| `npm run sync-templates:check` | Pass | |
| `npm run docs-refs-check` | Pass | Rerun after handoff update. |
| Focused spec-review and prompt tests | Pass | 99 tests passed; the later expanded counter test also passed separately. |

## Ready for Review

- [ ] All spec ACs met
- [x] All prescribed test cases covered
- [x] Deviations documented

## Iteration 2 — addressing review round 1

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/phases/spec-review.ts` | Classify each new findings item and reject misplaced blocking tags in approvals. |
| `src/orchestrator/prompts/index.ts`, `src/orchestrator/prompts/templates/spec-review-foreman.md` | Use read-only startup guidance for lenses and distinguish amendment synthesis from numbered review rounds. |
| `tests/run-task-spec-review.test.ts`, `tests/run-task-prompts.test.ts` | Cover malformed findings, read-only prompts, reroute headings, session retention and the resumed-versus-fresh prompt budget. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Document spec-review lens configuration, model checks, permissions and parks at the related existing statements. |
| `.agents/skills/canon-pipeline/SKILL.md`, `.claude/skills/canon-pipeline/SKILL.md`, `templates/.agents/skills/canon-pipeline/SKILL.md`, `templates/.claude/skills/canon-pipeline/SKILL.md` | Document spec-lens model selection and synchronize the mirrors. |
| `dist/orchestrator/run-task.js` | Rebuilt orchestrator bundle. |

### Findings addressed

- **1 — validator:** Reject untagged new list items and blocking tags anywhere in an approval; retain wrapped continuations and require a real blocking item for a changes-requested signal. The reviewer's four examples and mixed empty/tagged lists are covered.
- **2 — reroute round:** The foreman now calls reroutes an amendment synthesis pass, leaving round numbers to the per-task amendment headings. Tests cover round 2 and round 1 after one requested change.
- **3 — lens write instructions:** Lens prompts use the read-only startup guidance for all backends. First-pass and reroute tests check each backend's prompt for editing, artifact-writing and phase-command instructions.
- **4 — resumed foreman:** A phase-level test asserts lenses start fresh, the foreman receives its stored session, and the larger fresh fallback forces by-path mode near the byte limit. Mutating either the resumed ID or the fresh measurement made the corresponding assertion fail.
- **5 — operator statements:** Updated Gemini model/catalog checks, read-only prompt permissions, lens parks and spec-lens model-cell documentation; regenerated mirrors.
- The reviewer accepted the prior AC-12 ordering evidence and clarified that wrapped prose is a continuation but an untagged new list item is not. The historical baseline Blockers remain above as the iteration-one record.

### AC deltas

- AC-4: Partial in review round 1 → Met, with per-item validation and the review examples covered.
- AC-7: Met; reroute synthesis no longer presents an unrelated round number and lenses no longer receive writer startup instructions.
- AC-8: Met; the stored-session and larger fresh-fallback forms are now tested at the phase boundary.
- AC-10: Met; related model, permissions and park statements now include spec lenses.

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | Across the branch, `tests/pipeline-policy.test.ts`, `tests/docs-freshness.test.ts`, `tests/cli.test.ts`, `tests/run-task-safety-providers.test.ts`, `tests/docs-refs-check.test.ts` and `tests/sync-canon-templates.test.ts` pin role defaults, parsing, dependency checks, reference exemption and internal templates. `tests/run-task-spec-review.test.ts` covers validation, dispatch, sessions, failure mapping, byte budgets and override paths; the new untagged-item case failed against iteration-one code with `true` instead of `false`. The stored-session test failed when a temporary copy dropped the foreman session, and separately failed when it measured only the resumed prompt. `tests/run-task-prompts.test.ts` covers rendering and goldens; the new startup assertion failed against an archive of iteration-one HEAD on the writer instructions, and the round assertion failed there after the startup assertion was omitted. The AC-12 base reproduction and earlier session/budget mutations remain in the baseline evidence. |
| Restatement sweep | Searched `cold lens`, `cold lenses`, `spec-review lens`, `spec_reviewers`, `lens park`, `agent-session failures` and `read-only prompt` across docs, skills and prompt sources. Updated in-scope operator text and mirrors. `docs/product-context.md` and `.agents/skills/canon-inline-review/SKILL.md` are outside Affected Files; their descriptions remain true but incomplete. Existing code-review-only archive and HEAD-pinning statements describe only that phase and require no spec-review change. |
| Sibling parity | Reviewed `readLensSections` and the independent code-review validators in `src/orchestrator/phases/code-review.ts`; their behavior is unchanged. Checked first-pass and reroute lens prompts across Claude, Codex and agy; the single-session prompt keeps its existing startup and golden output. Checked stored and fresh Claude prompt measurement, the stateless lens requests, first-pass versus reroute foreman headings, and Gemini role, cold-lens and spec-lens configuration paths. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | |
| `npm run type-check` | Pass | |
| `npm test` | Pass | 2,834 passed, two skipped; the additional all-backend prompt assertions passed separately. |
| `npm run build` | Pass | Orchestrator bundle rebuilt. |
| `npm run sync-templates:check` | Pass | |
| `npm run docs-refs-check` | Pass | Rerun after this handoff update. |
| Focused spec-review and prompt tests | Pass | 100 tests passed; the expanded all-backend prompt test passed separately. |

## Iteration 3 — addressing review round 2

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/phases/code-review.ts`, `src/orchestrator/phases/spec-review.ts` | Added an opt-in indentation-preserving section reader and used it to distinguish nested evidence from untagged peer findings. |
| `src/orchestrator/prompts/index.ts`, `src/orchestrator/prompts/templates/spec-review-lens.md`, `src/orchestrator/prompts/templates/spec-review-foreman.md` | Specified bundle finding formatting and made revised-spec re-reading unconditional for first-pass and reroute follow-ups. |
| `tests/run-task-spec-review.test.ts`, `tests/run-task-prompts.test.ts` | Added nested-evidence, untagged-peer, bundle-format and resumed re-review assertions. |
| `dist/orchestrator/run-task.js` | Rebuilt the orchestrator bundle. |

### Findings addressed

- **1 — nested findings:** Preserve raw indentation for spec-review section lines and treat a list item deeper than its tagged parent as evidence. Untagged peer items remain invalid and a blocking tag in nested evidence still prevents approval. The lens prompt requires each top-level finding to begin with a tag, followed by the task ID for bundles, and disallows headings between findings.
- **2 — revised-spec re-read:** The foreman now always re-reads the current spec and review on a follow-up, including a reroute with a nonzero review-loop count, without adding a conflicting reroute round number.

### AC deltas

- AC-4: Met; nested evidence under tagged blocking and nit findings is accepted without admitting untagged peers.
- AC-7: Met; bundle formatting and unconditional re-reading are now explicit for the affected prompts.

### Blockers

- [ambiguity] When the first finding appears on the same line as the section marker, should spaces after the colon count as list indentation? Interpretation: those spaces are the marker's separator, so the inline finding has logical indentation zero; a following list item must be indented deeper than zero to be nested. Findings that start on their own lines retain their original indentation.

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | Across the branch, `tests/pipeline-policy.test.ts`, `tests/docs-freshness.test.ts`, `tests/cli.test.ts`, `tests/run-task-safety-providers.test.ts`, `tests/docs-refs-check.test.ts` and `tests/sync-canon-templates.test.ts` pin role defaults, parsing, dependency checks, reference exemption and internal templates. `tests/run-task-spec-review.test.ts` covers validator matrices, dispatch, sessions, failure mapping, byte budgets and override paths; the new nested blocking-evidence row failed against iteration-two HEAD with `false` instead of `true` before the fix. It also checks nested nit evidence, nested blocking mentions, untagged peers and both section-reader modes. `tests/run-task-prompts.test.ts` covers prompt rendering and goldens; the new reroute follow-up assertion failed before the fix because no re-read instruction was rendered, and now checks both reroute and first-pass follow-ups plus the bundle format. The baseline and iteration-two records retain the AC-12 base reproduction and the earlier session and byte-budget mutations. |
| Restatement sweep | Searched `SHAPE_CHECK`, `FINDINGS:`, `OVERALL_SIGNAL`, `re-read the current spec`, `If your context is cold`, `readLensSections` and `LENS_LIST_MARKER` across orchestrator sources, docs and skills. Updated the in-scope spec-lens and foreman templates. The matching code-review prompt sections describe different markers and retain their existing contract; the implement revision prompt's cold-context instruction governs a different phase. Earlier searches for provider configuration, lens parks and permissions are recorded in iteration two; out-of-scope `docs/product-context.md` and `.agents/skills/canon-inline-review/SKILL.md` remain true but incomplete. |
| Sibling parity | Code-review anchored and cold validators continue to call `readLensSections` without the option and retain trimmed lines; a direct test pins both default and indentation-preserving modes, and the existing code-review tests passed. Spec-review checks both nested and top-level findings, including blocking tags in nested evidence. First-pass and reroute foreman follow-ups now share the re-read instruction while reroutes retain their per-task amendment headings. Single-session prompts and their goldens remain unchanged. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | |
| `npm run type-check` | Pass | |
| `npm test` | Pass | 2,835 passed and two skipped; two later test-only matrix rows passed in the scoped run. |
| `npm run build` | Pass | Orchestrator bundle rebuilt. |
| `npm run sync-templates:check` | Pass | |
| `npm run docs-refs-check` | Pass | Rerun after appending this handoff. |
| Focused spec-review, prompt and code-review tests | Pass | 231 passed; the later two matrix rows passed separately. |

## Iteration 4 — addressing review round 3

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/phases/spec-review.ts`, `tests/run-task-spec-review.test.ts` | Count tagged findings at any indentation and compare untagged evidence against the shallowest finding; cover all reported cases and both verdicts. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Distinguish Codex spec-review and code-review lens model cells and synchronize the mirror. |
| `dist/orchestrator/run-task.js` | Rebuilt the orchestrator bundle. |

### Findings addressed

- **1 — indented tagged findings:** A leading finding tag takes precedence over indentation. Untagged list items remain evidence only when deeper than the shallowest finding, and a blocking tag anywhere still rejects approval. All three reported changes-requested cases and the corresponding approval case are covered. The reviewer also confirmed the iteration-three interpretation for findings on the marker line; the prior ambiguity remains above as historical record.
- **2 — Codex lens model documentation:** The matrix introduction now names spec-review lenses; its explanatory text identifies the code-review lens as full at L and the spec-review lens as using the spec-review cell, mini through L and full at XL or delicate.

### AC deltas

- AC-4: Partial in review round 3 → Met; indented tagged blocking findings are counted and untagged peer evidence remains invalid.
- AC-10: Met; the operator matrix now distinguishes the two Codex lens model rules.

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | Across the branch, `tests/pipeline-policy.test.ts`, `tests/docs-freshness.test.ts`, `tests/cli.test.ts`, `tests/run-task-safety-providers.test.ts`, `tests/docs-refs-check.test.ts` and `tests/sync-canon-templates.test.ts` pin provider defaults, parsing, dependency checks, reference exemptions and internal templates. `tests/run-task-spec-review.test.ts` covers the validation matrix, dispatch, sessions, failures, budget paths and override guard; the new indented-tagged cases were run against an archive of iteration-three HEAD and all three returned `false` before the fix. The updated matrix verifies they return `true` for changes requested, rejects approval, accepts nested nit items, and distinguishes deeper evidence from untagged peers. `tests/run-task-prompts.test.ts` covers prompt rendering and goldens. Earlier handoff sections record the AC-12 base reproduction and session and budget mutations. |
| Restatement sweep | Searched `Codex lens`, `Codex.*lens.*(full\|mini)`, `lens.*Codex.*(full\|mini)`, `cold-Codex lens`, `LENS_LIST_MARKER` and `readLensSections` across docs, skills and orchestrator sources. Updated the in-scope matrix introduction and model explanation and regenerated its mirror. Other hits describe specific phases or existing behavior; earlier iteration records cover the provider, permissions and prompt-format searches. The out-of-scope `docs/product-context.md` and `.agents/skills/canon-inline-review/SKILL.md` remain true but incomplete. |
| Sibling parity | `src/orchestrator/phases/code-review.ts` continues to use the reader's default trimmed mode and its validators are unchanged; focused code-review tests passed. Spec-review retains the round-two nested-evidence behavior, rejects untagged peers and blocking mentions in approvals, and now counts tagged items regardless of indentation. The model documentation follows the separate `spec_review` and `code_review` rows of the existing Codex matrix. Single-session prompts and goldens are unchanged. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | |
| `npm run type-check` | Pass | |
| `npm test` | Pass | 2,835 passed and two skipped. |
| `npm run build` | Pass | Orchestrator bundle rebuilt. |
| `npm run sync-templates:check` | Pass | |
| `npm run docs-refs-check` | Pass | Rerun after appending this handoff. |
| Focused spec-review and code-review tests | Pass | 142 passed. |
