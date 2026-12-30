# Implementation Handoff: orchestrator-code-review-lenses

> Author: implementer | Spec: `tasks/orchestrator-code-review-lenses/spec.md` | Plan: `tasks/orchestrator-code-review-lenses/plan.md`

## Changes

| File | What Changed |
|---|---|
| `src/lib/canon-owned.ts` | Retires the two Claude Code code-review agent files from the managed set. |
| `src/lib/pipeline-policy.ts`, `src/orchestrator/policy.ts` | Enumerates the cold backends for each provider preset. |
| `src/orchestrator/types.ts`, `src/orchestrator/agents/backend.ts` | Defines ID-based backend lookup, optional lens framing and rendered prompts, and the resume-miss result. |
| `src/orchestrator/agents/claude.ts` | Runs stateless, headless Claude lenses and logs their resolved effort and health. Shares the argv renderer with the budget check and supports a resume-required bookkeeping call. |
| `src/orchestrator/agents/codex.ts`, `src/orchestrator/agents/agy.ts`, `src/orchestrator/prompts/helpers.ts` | Applies the read-only headless framing to lens requests. |
| `src/orchestrator/git.ts` | Applies the shared top-level task exclusion pathspec to scoped diffs on request. |
| `src/orchestrator/metrics.ts` | Documents orchestrator-run Claude lens rows alongside sub-agent telemetry. |
| `src/orchestrator/prompts/index.ts` | Renders both lens charters and renders foreman evidence inline or by path. |
| `src/orchestrator/prompts/templates/code-review-anchored.md`, `src/orchestrator/prompts/templates/code-review-cold.md` | Bundles the full charters with their respective input and return formats. |
| `src/orchestrator/prompts/templates/code-review-foreman.md` | Adjudicates supplied findings, records the review and sets the verdict. |
| `src/orchestrator/phases/code-review.ts` | Dispatches parallel lenses, validates returns with one retry, defers lens artifacts until success and bounds the Claude prompt arguments. |
| `src/orchestrator/main.ts` | Stops a bookkeeping retry on a Claude resume miss and reports the actual bundle phases and applicable startup prerequisite. |
| [.claude/agents/code-review-anchored.md](.claude/agents/code-review-anchored.md), [.claude/agents/code-review-cold.md](.claude/agents/code-review-cold.md), [templates/.claude/agents/code-review-anchored.md](templates/.claude/agents/code-review-anchored.md), [templates/.claude/agents/code-review-cold.md](templates/.claude/agents/code-review-cold.md) | Removes the four retired code-review agent files after moving their charters. |
| `.canon/templates/review.md`, `templates/.canon/templates/review.md` | Describes the orchestrator's dispatch and the foreman's consolidated verdict. |
| `.agents/skills/canon-pipeline/recovery.md`, `.claude/skills/canon-pipeline/recovery.md`, `templates/.agents/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | Documents lens parks, reviewer-set blocks and bookkeeping resume misses, with the applicable re-run requirements. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Documents lens execution, outputs, telemetry and recovery. |
| `docs/decisions.md` | Records the new dispatch and recovery decisions and marks superseded behavior. |
| `docs/BACKLOG.md`, `docs/harness-audit-2026-06.md` | Keeps retired agent paths as historical links and marks the foreman decoupling item superseded. |
| `README.md` | Updates provider, installation and interactive launch wording. |
| `scripts/docs-refs-check.mjs`, `templates/scripts/docs-refs-check.mjs`, `tests/docs-refs-check.test.ts` | Exempts the two new lens artifact names and tests their treatment. |
| `tests/pipeline-policy.test.ts`, `tests/agent-backend.test.ts` | Covers preset routing, exact lens CLI framing, metric rows and resume-required behavior. |
| `tests/run-task-code-review.test.ts` | Covers dispatch, range isolation, deferred artifacts, budget fallback, return validation and recovery. |
| `tests/recovery-hints.test.ts` | Supplies structured mock lens returns for the pre-flight reset and re-run fixture. |
| `tests/run-task-safety-helpers.ts`, `tests/run-task-safety-providers.test.ts`, `tests/run-task-safety-scaffold-push.test.ts` | Gives the fake Claude CLI read-only lens responses and checks provider synthesis and foreman recovery. |
| `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json` | Tests the lens and foreman prompt inputs and regenerates the twelve foreman goldens. |
| `tests/red-first-evidence-template.test.ts`, `tests/sync-canon-templates.test.ts` | Locates the relocated charter and pins both prompt basenames as internal. |
| `dist/cli/index.js`, `dist/orchestrator/run-task.js` | Rebuilds both bundles. |
| `tasks/orchestrator-code-review-lenses/handoff.md`, `tasks/orchestrator-code-review-lenses/notes.md` | Records implementation evidence and scope blockers. |
| `tasks/orchestrator-code-review-lenses/metrics.md` | Contains the orchestrator-recorded implementation invocation. |
| `tasks/orchestrator-code-review-lenses/status.json` | Records the orchestrator-owned phase transition through the task command. |

## Canon Governance

The authoritative provenance is the `canon` object in `tasks/orchestrator-code-review-lenses/status.json`. It records the upstream repo and commit, orchestrator commit, CLI versions and canon version.

## Intent & Rationale

The orchestrator collects validated lens returns before it starts synthesis. Each cold prompt gets the scope its transport supports. The anchored reviewer reads task documents by path, and the foreman receives every lens return inline or reads every persisted return when the full argument exceeds 100,000 bytes. The bookkeeping retry requires the stored reviewer conversation because its short prompt has no lens evidence.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| Places the lens metrics explanation in a standalone paragraph in the generated metrics header. | The paragraph defines which rows include health and preserves the shared adopter blockquotes and table. | AC-3 remains documented and the telemetry parity test passes within scope. |
| Measures the foreman argument in both resumed and fresh forms when a session ID is present. | A resume miss can restore the full startup text. The same argv builder measures both actual launch forms. | AC-12 covers the initial launch and its permitted fallback. |
| The re-review foreman explicitly reads each spec and prior review by path. | A fresh launch after a stale session still needs the task's review history and spec for adjudication. | AC-7 preserves round-N behavior in both launch forms. |
| Keeps the routing test file unchanged and updates its shared fake CLI. | Lens calls have their own log and leave the foreman invocation indices intact. The new resume-miss integration cases live in `tests/run-task-code-review.test.ts`. | AC-5, AC-7 and AC-10 are covered. |

## AC Coverage

| AC | Status | Evidence |
|---|---|---|
| AC-1 | Met | Charter tests and internal-template discovery pin the move. The four old files are deleted and the historical references are links. |
| AC-2 | Met | The git-backed test in `tests/run-task-code-review.test.ts` retains a committed decisions hunk and excludes a committed task spec. Prompt and delta-round checks pin the paths and ranges. |
| AC-3 | Met | `tests/agent-backend.test.ts` checks read-only argv, Claude config, request rejection and lens telemetry. The metrics header identifies the new lens rows and the legacy meaning of those labels. |
| AC-4 | Met | `tests/pipeline-policy.test.ts` checks all three literal backend lists and the external-lens predicate. |
| AC-5 | Met | Phase and safety fixtures check all provider combinations, delta scope, carry mode, interactive synthesis, exact persisted bytes and no writes on lens failure. |
| AC-6 | Met | Validator tests reject incomplete Stage 1 evidence, accept fenced forms and require the right fail signal. Phase tests cover retry, waiting for all lenses and usage-limit priority. |
| AC-7 | Met | The foreman prompt has four synthesis steps. The golden comparison found changes only to the twelve specified keys, and structural tests exclude spawn and blocked commands. |
| AC-8 | Met | The in-scope operator docs, review templates, decisions and README describe the new division of work. The spec assigns the additional protected docs to QA. |
| AC-9 | Met | All required commands passed. Two builds produced identical bundles. |
| AC-10 | Met | Fake-Claude fixtures confirm one resumed retry, the unchanged counters and non-parked stop, the delicate full-send startup check and the split-phase guidance. A plan retry retains its fresh fallback. |
| AC-11 | Met | The recovery skill and stop table distinguish the three stops, the skill and docs mirrors match, and both artifact names pass the exemption fixture. |
| AC-12 | Met | The byte-cap tests include a 50,000-byte diff, two large returns, an oversized spec, a by-path overflow, and the actual fake-Claude argv. |

## Edge Cases Considered

- Clean, fenced, indented, invalid and empty lens returns. An invalid reply repeats that lens once, and a session failure waits for the in-flight lenses before parking.
- Changed canon documentation remains in the cold-Claude patch. Its hunks are review material and its text does not supply the lens's instructions.
- Oversized findings move together to artifact references. The cap is checked after NUL escaping, the headless prefix and any resume wrapper.
- Round records and the newest-record readers retain their allocation and scope behavior across provider changes. A lens failure preserves earlier evidence.

## Blockers

- [scope] The restatement sweep found stale dispatch, charter and exclusion descriptions in `docs/architecture.md`, `docs/codebase-map.md`, `docs/product-context.md` and `docs/patterns.md`. These files are outside Affected Files and the spec's Docs Impact section assigns their updates to QA.
- [ambiguity] Should the shared task exclusion apply to the existing cold-Codex subprocess? The design calls the cold diff shared, while Non-Goals preserves the current external review transport. The implementation keeps Codex's `--base` invocation and applies the pathspec to cold-Claude and cold-Gemini.
- [ambiguity] Should the anchored lens use the general backend run method or the Claude lens transport? The implementation follows the plan and uses the assigned reviewer's `coldReview` entry point. The role remains `reviewer`, the metric identifies the anchored lens, and the underlying launch passes a null resume ID.
- [ambiguity] Should the delicate full-send note appear when the bundle also has different phases? The implementation gives the same force note in both cases and omits the fresh-round promise for different phases.

## Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-10 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern=resume-required tests/agent-backend.test.ts` | `23836e0` | A resume-required request invoked Claude twice, including a fresh Claude call with the bookkeeping prompt. Assertion received 2, expected 1. | The focused backend test passed. The resume-required case invoked Claude once and the non-code-review sibling retained its fallback. |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/run-task-code-review.test.ts` compares exact persisted returns and launch order, checks the git-produced decisions hunk alongside an excluded spec, observes the delayed completion before a usage-limit rejection, and checks both types of oversized prompt against the argv budget. The former phase did not launch or validate standalone Claude lenses and could only inline external findings. Its missing-session path also started a fresh bookkeeping session, reproduced in Red-First Evidence. `tests/agent-backend.test.ts` observes CLI flags and the metric cells, which the old unsupported Claude cold call could not produce, and exercises fresh and resumed Codex and agy lens framing. `tests/run-task-prompts.test.ts` requires the new input boundaries and absence of the old spawn and blocked commands. `tests/pipeline-policy.test.ts` and `tests/sync-canon-templates.test.ts` pin the literal backend and template lists. `tests/docs-refs-check.test.ts` puts a broken ref in each new artifact, which the former exemption regex would report. The provider and recovery integration tests check actual synthesis and retry effects. Goldens and fake-response fixture changes are separately scoped. |
| Restatement sweep | Searched for the retired lens basenames, foreman spawn and sub-agent wording, `code_review blocked`, missing lens and resume-miss guidance, stale Claude timing before synthesis, `review-cold-` filenames, and `METRICS_SKELETON` header parity. Updated the in-scope prompts, skills, docs and fixtures. The remaining protected doc restatements are named under Blockers. The adopter metrics template and generated header still share identical generic notes and table columns. A separate paragraph in the generated header documents the lens-specific rows and defines the shared Health note’s reference to cold reviews. Historical rows in `docs/pipeline-invocations.md`, archived tasks and the legacy sub-agent metric fixture in `tests/claude-subagent-metrics.test.ts` describe supported or historical behavior. |
| Sibling parity | Checked fresh, resumed and interactive launches in all three agent adapters. The new lens block is headless-only. The two Claude lens prompts share the same argv renderer as the foreman. Full and delta cold-Claude diffs use the shared Git pathspec, and Gemini keeps its pinned retrieval command. Codex retains its own external transport. All lens failures converge before verdict routing through the existing park. Reviewer-set blocks, scope pre-flight, `approved`, `approved_with_nits`, `changes_requested`, `needs_re_review`, `spec_gap` and operator `sanctioned` keep the existing routing. The bookkeeping stop preserves evidence advance and other phase retry behavior, with phase and force checks still at startup. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint completed. |
| `npm run type-check` | Pass | TypeScript completed. |
| `npm test` | Pass | 2,759 passed and two skipped. The adopter metrics header parity assertion passed. |
| `npm run build` | Pass | Two consecutive builds produced identical checksums for both bundles. |
| `npm run sync-templates:check` | Pass | All managed mirrors matched. |
| `npm run docs-refs-check` | Pass | All refs resolved under the configured checks. |
| Focused prompt, code-review and template tests | Pass | 209 tests passed, including the latest re-review prompt and the exact template basename list. |
| Focused resume and artifact recovery tests | Pass | Eight cases passed, covering bookkeeping, provider synthesis and review fix-up. |
| Focused telemetry and backend tests | Pass | 38 tests passed, including the adopter header parity and lens metric tests. |

## Iteration 2 — addressing review round 1

### Changes

| File | What Changed |
|---|---|
| `README.md`, `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Describes the headless Claude lens permission settings during an interactive code review and documents the findings format check. |
| `src/orchestrator/phases/code-review.ts`, `tests/run-task-code-review.test.ts` | Validates findings content across both Claude lenses. Exercises malformed, empty and valid sections through the validators and retry path. |
| `.agents/skills/canon-pipeline/recovery.md`, `.claude/skills/canon-pipeline/recovery.md`, `templates/.agents/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | Adds both new recovery sections to the contents list and regenerates the mirrors. |
| `dist/orchestrator/run-task.js` | Rebuilds the orchestrator with the tightened validators. |

### Findings addressed

- **Correctness bug 1 and AC-8.** The README trust model and operator guide explain that the foreman opens interactively while each lens still runs headlessly. The anchored and cold-Claude sessions use `--dangerously-skip-permissions` and rely on the prompt to stay read-only. The change documents the launch behavior required by AC-5.
- **Correctness bug 2 and AC-6.** Both validators distinguish a real item, the explicit `(none)` response, and an empty or placeholder-only response. A failed Stage 1 needs a real gap. In carry mode the failed Stage 1 can omit Stage 2, but a present Stage 2 section needs a finding or the explicit empty form. The retry and park tests now use malformed returns with valid signals.
- **Optional cleanup.** Added the two recovery sections to the contents list and included the relocated red-first charter test in the effective Test integrity row.

### Blockers

- [scope] The dry-run explanation says “orchestrator-run cold lenses resolve separately” in `.agents/skills/canon-pipeline/SKILL.md` and its three mirrors at `.claude/skills/canon-pipeline/SKILL.md`, `templates/.agents/skills/canon-pipeline/SKILL.md` and `templates/.claude/skills/canon-pipeline/SKILL.md`. The external cold review resolves separately, while the Claude lenses share the foreman’s phase config. All four skill entry files are outside Affected Files.
- [ambiguity] Should cold-Claude be allowed to request changes while explicitly reporting `(none)`? The verdict token is valid in general, but the cold charter pairs its empty form with approval. This revision treats a request for changes without a finding as an invalid return and uses the existing retry.

### Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-6 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='bare findings sections\|interactive carry round\|cold-Claude invalid return' tests/run-task-code-review.test.ts` | `f06434b` | Bare findings and placeholder gaps returned true. The anchored foreman received the bare Stage 2 output instead of the valid retry result. Cold-Claude produced no rejection because the first bare return bypassed retry. | All three regressions passed. The anchored lens retries once and forwards the valid second response. Cold-Claude retries and parks without writing artifacts after the second invalid response. |

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/run-task-code-review.test.ts` checks exact lens dispatch, persisted returns, excluded task paths alongside committed doc hunks, parallel failure priority, argument budgets and the resume-miss stop. Iteration 2 pins each bare or placeholder verdict as invalid, accepts both real and explicit empty findings in the allowed modes, and checks the retry output and the no-artifact park. The red run above reproduced all three validator regressions on the previous implementation. `tests/agent-backend.test.ts` covers exact prompt wrappers, resolved metric cells and the other-phase resume fallback. `tests/run-task-prompts.test.ts` checks task-context boundaries and the absence of foreman spawn and blocked commands. `tests/red-first-evidence-template.test.ts` reads the bundled anchored charter and asserts preserved red-first evidence, effective Self-Check and carry-mode requirements. The old path or a charter lacking those rules fails those assertions. `tests/pipeline-policy.test.ts` and `tests/sync-canon-templates.test.ts` pin the literal backend lists and both internal prompt basenames. `tests/docs-refs-check.test.ts` expects both new lens artifact names to exempt broken references. `tests/run-task-safety-providers.test.ts`, `tests/run-task-safety-scaffold-push.test.ts` and `tests/recovery-hints.test.ts` cover provider synthesis, review fix-up and the re-run after a pre-flight reset. Fixture updates and the twelve foreman goldens support those behavioral checks. |
| Restatement sweep | Searched the retired lens names, foreman spawn wording, reviewer-set blocked commands, session recovery, artifact basenames and metrics header parity, then checked `--interactive`, permission settings, `COLD_FINDINGS:`, `STAGE_2_FINDINGS:` and the dry-run resolver wording. The README and the authoritative operator guide now describe the headless exception and the guide restates the validator rule. Both charters already prescribe the accepted findings and empty forms. The contents list includes both recovery sections in all copies. The protected QA docs are listed under the baseline Blockers, and the dry-run restatement and its mirrors are listed under this iteration’s Blockers. The historical invocation rows and generic metrics header blockquotes remain compatible. |
| Sibling parity | The same content classifier checks Stage 2 after a pass, Stage 2 when present in carry mode, and cold-Claude findings. Stage 1 failure requires a listed gap. External Codex and Gemini findings still use their backend-specific result contracts. Anchored and cold-Claude failures use the same retry and park path before synthesis. Both Claude lenses take the headless branch in all providers even with an interactive foreman, and the Codex and Gemini transports keep their permission settings. Full and delta cold-Claude inputs retain the shared task pathspec. Checked all verdict routing, the reviewer-set block and the bookkeeping retry paths against this revision. The revision changes which lens output reaches the existing routing and keeps the routing and startup checks intact. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint completed. |
| `npm run type-check` | Pass | TypeScript completed. |
| `npm test` | Pass | 2,760 passed, two skipped, zero failures. |
| `npm run build` | Pass | Both bundles built. The orchestrator bundle changed. |
| `npm run sync-templates:check` | Pass | All managed mirrors matched. |
| `npm run docs-refs-check` | Pass | All refs resolved under the configured checks. |
| Focused lens validator and retry tests | Pass | Five cases passed, including the three regressions above and the existing fenced and indented forms. |

## Iteration 3 — addressing review round 2

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/phases/code-review.ts` | Normalizes empty forms and requires a matching charter tag for a listed finding. Keeps Stage 1 gaps free-form. |
| `tests/run-task-code-review.test.ts` | Tests every round 2 probe and checks retry and park with incomplete prose. Uses tagged findings for the oversized-return fixture. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | States that findings begin with a charter category and that clean empty forms are accepted. |
| `dist/orchestrator/run-task.js` | Rebuilds the orchestrator with the revised validator. |

### Findings addressed

- **Correctness bug 1 and AC-6.** A single classifier strips list markers, surrounding Markdown formatting, parentheses and trailing punctuation. The classifier accepts a populated section as empty when every item reports an empty form. Cold-Claude and anchored Stage 2 require a tag from their own charter to classify a finding as listed. Continuation prose is allowed. A failed Stage 1 requires a substantive free-form gap, and a cold changes-requested signal requires a tagged finding. An incomplete return uses the existing retry and park.
- **AC-12 regression check.** The test still sends two oversized valid returns through the fake Claude CLI and checks the persisted bytes and bounded foreman argument. The fixtures now use the charter tags the real lenses are asked to emit.

### Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-6 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='clean empty variants\|interactive carry round\|cold-Claude invalid return' tests/run-task-code-review.test.ts` | `be194cf` | The validators rejected `None.`, `none` and `(none).`. They accepted untagged incomplete prose, cold `No findings` with a changes request, and placeholder Stage 1 gaps. The foreman received the first malformed anchored return and the malformed cold return bypassed the park. | All three regressions passed. Anchored retries and the foreman receives the original `None.` text from the valid second return. Cold-Claude retries and parks after two invalid outputs, with no foreman call or lens artifacts. |

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/run-task-code-review.test.ts` checks exact lens dispatch, persisted returns, committed doc hunks and excluded task paths, parallel failure priority, prompt budgets and the resume-miss stop. Its validator tests pin malformed markers and signal values, carry and strict Stage 2 behavior, and the normalized empty, wrong-category and real-finding outcomes. The red run above reproduced both false rejections and false acceptances on the prior code. The retry and park fixtures distinguish incomplete prose from a valid second output, and the tagged oversized fixtures reach the byte-budget path. `tests/agent-backend.test.ts` covers stateless lens argv, resolved metrics and the other-phase resume fallback. `tests/run-task-prompts.test.ts` pins lens input boundaries and foreman synthesis. `tests/red-first-evidence-template.test.ts` checks the bundled anchored charter for the red-first, effective Self-Check and carry rules. `tests/pipeline-policy.test.ts` and `tests/sync-canon-templates.test.ts` pin the backend lists and internal template names. `tests/docs-refs-check.test.ts` checks that the two new lens artifacts exempt broken refs. The provider, scaffold-push and recovery-hints tests exercise synthesis and the preserved recovery paths. The earlier red-first rows record the two-call bookkeeping regression and the marker-only findings regression. |
| Restatement sweep | Searched the retired lens names, foreman spawn wording, blocked and resume-miss guidance, artifact basenames, metrics parity, `--interactive` permissions, and the text around `COLD_FINDINGS:` and `STAGE_2_FINDINGS:`. The operator guide and its mirror now state the category-tag and clean-empty-form rule. The anchored and cold charters already list their categories and show `(none)` as the preferred empty response. The foreman’s marker check still applies when reading persisted, validated returns, and there are no changes to the foreman goldens. The QA-owned restatements and dry-run skill wording remain recorded as scope blockers in the earlier sections. |
| Sibling parity | The shared classifier accepts clean empties in anchored Stage 2 and cold Claude, with tags matched to each lens’s own charter. Failed Stage 1 requires a free-form gap and cold `changes_requested` requires a tagged finding. Existing carry semantics still allow the anchored lens to omit Stage 2 after a failed Stage 1. Only the two Claude returns pass through this classifier. External Codex and Gemini keep their backend result contracts. Both Claude failure paths still retry once and park before publishing findings. Checked fresh, resumed and interactive launch framing, full and delta task exclusions, and the existing verdict, reviewer-blocked, and bookkeeping recovery routes in the cumulative change. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint completed. |
| `npm run type-check` | Pass | TypeScript completed. |
| `npm test` | Pass | 2,761 passed, two skipped, zero failures. |
| `npm run build` | Pass | Both bundles built. Only the orchestrator bundle changed in this iteration. |
| `npm run sync-templates:check` | Pass | The operator guide mirror and all other managed files matched. |
| `npm run docs-refs-check` | Pass | All refs resolved under the configured checks. |
| Focused validator, retry, park and byte-budget tests | Pass | Seven tests passed, including the round 2 regressions and the fake-Claude launch with oversized returns. |

## Iteration 4 — addressing review round 3

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/phases/code-review.ts`, `tests/run-task-code-review.test.ts` | Accepts a standalone Stage 2 skip report after a failed Stage 1 in carry mode. Tests eligibility, retry, persistence and foreman input. |
| `src/orchestrator/prompts/templates/code-review-anchored.md` | Gives the anchored lens the explicit skip wording for an interrupted carry review. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Documents the skip form and its effect on the foreman’s verdict. |
| `dist/orchestrator/run-task.js` | Rebuilds the validator and bundled charter. |

### Findings addressed

- **Correctness bug 1 and AC-6.** After a failed Stage 1 with a real gap and a changes-requested signal, the carry validator accepts a standalone status such as `Stage 2 did not run` or `Not run (Stage 1 failed)`. The status is distinct from a completed Stage 2 with `(none)` and reaches the foreman verbatim. The foreman already withholds approval when Stage 2 did not run. Tests cover tagged findings after a failed Stage 1, ordinary empty findings, and the rejection of skip statements on a Stage 1 pass, in block mode or in a cold-Claude return.

### Blockers

- [ambiguity] Which wording counts as an explicit Stage 2 skip? The implementation recognizes standalone not-run status statements, including both review examples, ordinary Markdown emphasis and an optional Stage 1 failure explanation. The carry charter supplies one canonical form. Incomplete prose and a skip combined with `(none)` still fail validation.

### Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-6 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='explicit Stage 2' tests/run-task-code-review.test.ts` | `23bb41f` | The classifier returned false for the three explicit skip variants. The integration case parked after sending invalid prose first and the valid skip second, so synthesis never saw the skip. | Both cases passed. The anchored lens retries the prose once and the skip return reaches the foreman and the lens file unchanged. |

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/run-task-code-review.test.ts` pins provider dispatch, exact persisted outputs, task exclusion alongside changed docs, parallel failure priority, byte-budget fallback and resume-miss routing. Its validators exercise incomplete returns, normalized clean empties, placeholder gaps, tags and carry-mode status. The new test isolates explicit skips to failed Stage 1 in carry mode and checks a tagged finding in the same branch. The interactive fixture rejects incomplete prose, forwards the exact skip on retry, asserts the foreman approval guard and compares the persisted bytes. Both failed before this correction as recorded above. `tests/agent-backend.test.ts` covers stateless lens launch, prompt framing, metric rows and the other-phase resume fallback. `tests/run-task-prompts.test.ts` checks the input boundaries and the synthesis-only template. `tests/red-first-evidence-template.test.ts` checks preserved red-first rules, effective Self-Check and carry guidance in the bundled charter. `tests/pipeline-policy.test.ts`, `tests/sync-canon-templates.test.ts` and `tests/docs-refs-check.test.ts` pin the cold backend lists, internal charter names and the new review-artifact exemptions. Provider and recovery fixtures in `tests/run-task-safety-providers.test.ts`, `tests/run-task-safety-scaffold-push.test.ts` and `tests/recovery-hints.test.ts` check the synthesis, artifact fix-up and pre-flight reset paths. |
| Restatement sweep | Searched for the retired lens names, foreman spawn and block wording, lens artifacts, metrics parity, interactive permissions, findings markers and skip statements including “Stage 2 did not run” and “Not run — Stage 1 failed”. The anchored carry charter and the operator guide now specify the skip form. The foreman and the two-stage decision in `docs/decisions.md` already describe the skipped-stage consequence. The cold charter is unaffected because it has no Stage 2. The protected QA documentation and dry-run skill restatements remain in the earlier Blockers. |
| Sibling parity | Confirmed the skip path requires a failed Stage 1, a real gap, a changes-requested signal and carry mode. Stage 1 passes still require findings or a clean empty form. Block mode still rejects a present Stage 2 after a fail, and cold-Claude still requires its own tags or a clean approval with no findings. Codex and Gemini continue through their own result contracts. The cumulative branch uses the same prompt byte accounting for the Claude lenses and foreman, task-excluded full and delta cold-Claude diffs, and existing park, reviewer-blocked, verdict and bookkeeping recovery routes. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint completed. |
| `npm run type-check` | Pass | TypeScript completed. |
| `npm test` | Pass | 2,762 passed, two skipped, zero failures. |
| `npm run build` | Pass | Both bundles built. Only the orchestrator bundle changed. |
| `npm run sync-templates:check` | Pass | All mirrors matched. |
| `npm run docs-refs-check` | Pass | All refs resolved under the configured checks. |
| Focused validator, prompt and carry regression tests | Pass | Seven passed, including both tests in Red-First Evidence. |
