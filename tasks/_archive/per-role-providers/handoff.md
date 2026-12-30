# Implementation Handoff: per-role-providers

> Author: implementer | Spec: `tasks/per-role-providers/spec.md` | Plan: `tasks/per-role-providers/plan.md`

## Changes

| File | What Changed |
|---|---|
| `.agents/skills/canon-init/SKILL.md` | Explain preset selection, role overrides and backend-specific operator guidance. |
| `.agents/skills/canon-inline-review/SKILL.md` | Explain preset selection, role overrides and backend-specific operator guidance. |
| `.agents/skills/canon-pipeline/SKILL.md` | Explain preset selection, role overrides and backend-specific operator guidance. |
| `.agents/skills/canon-spec/SKILL.md` | Explain preset selection, role overrides and backend-specific operator guidance. |
| `.canon/README.md` | Document presets, role overrides, config validation and lens permissions. |
| `.canon/templates/handoff.md` | Use roles and configured lenses in the task scaffold. |
| `.canon/templates/plan.md` | Use roles and configured lenses in the task scaffold. |
| `.canon/templates/review.md` | Use roles and configured lenses in the task scaffold. |
| `.canon/templates/spec.md` | Use roles and configured lenses in the task scaffold. |
| `.claude/skills/canon-init/SKILL.md` | Regenerate this canon-managed mirror. |
| `.claude/skills/canon-inline-review/SKILL.md` | Regenerate this canon-managed mirror. |
| `.claude/skills/canon-pipeline/SKILL.md` | Regenerate this canon-managed mirror. |
| `.claude/skills/canon-spec/SKILL.md` | Regenerate this canon-managed mirror. |
| `README.md` | Document presets, role overrides, config validation and lens permissions. |
| `dist/cli/index.js` | Rebuild the distributable bundle from source. |
| `dist/orchestrator/run-task.js` | Rebuild the distributable bundle from source. |
| `docs/BACKLOG.md` | Mark role routing and cross-harness skill support complete, and retain the Antigravity hook follow-up. |
| `docs/decisions.md` | Record effective roles, reachable models, generalized lenses and foreman recovery. |
| `docs/operator.md` | Explain configurable role holders and independent review sessions. |
| `docs/patterns.md` | Document the crashed-review guard across both phases and the bookkeeping retry. |
| `docs/pipeline-orchestrator.md` | Document presets, role overrides, config validation and lens permissions. |
| `src/cli/commands/doctor.ts` | Report effective roles and scope backend and catalog checks to reachable roles. |
| `src/cli/deps.ts` | Check the required tool set after merging the preset and roles. |
| `src/lib/pipeline-policy.ts` | Define six presets, the six-phase model matrices, and reachable agy cells. |
| `src/orchestrator/agents/agy.ts` | Resolve all active phases, measure the actual prompt argument, tag metrics and preserve failure diagnostics. |
| `src/orchestrator/agents/backend.ts` | Type role lookup and metric labels, and expose backend-specific argv rendering. |
| `src/orchestrator/agents/claude.ts` | Deny direct edit tools in fresh and resumed lens calls and record the requested metric label. |
| `src/orchestrator/agents/codex.ts` | Resolve all active phases, measure the actual prompt argument, and sandbox lens calls read-only. |
| `src/orchestrator/agents/errors.ts` | Accept usage-limit errors in every active phase and allow pinned-HEAD recovery text. |
| `src/orchestrator/docs-freshness.ts` | Parse roles, enforce backend values and list uniqueness, and report unknown keys. |
| `src/orchestrator/main.ts` | Resolve role holders for dispatch, dependency checks, resume, fix-ups and retries. Park crashed reviews before evidence recovery. |
| `src/orchestrator/metrics.ts` | Describe backend-qualified lens metrics. |
| `src/orchestrator/phases/code-review.ts` | Run the configured lenses, validate returns, check pinned HEAD at publication and forward foreman failures. |
| `src/orchestrator/phases/implement.ts` | Select the implementation backend and parked-session behavior from the effective roles. |
| `src/orchestrator/phases/plan.ts` | Run the configured author and surface usage limits before plan salvage. |
| `src/orchestrator/phases/qa.ts` | Run the configured QA backend and surface usage limits before done artifact salvage. |
| `src/orchestrator/phases/spec-review.ts` | Run the configured spec reviewer and select re-review framing from the backend. |
| `src/orchestrator/phases/spec.ts` | Run the configured author and surface usage limits before recovery. |
| `src/orchestrator/policy.ts` | Resolve live main-checkout overrides over task and bundle presets. |
| `src/orchestrator/prompts/helpers.ts` | Choose implementer startup guidance using the backend’s sandbox behavior. |
| `src/orchestrator/prompts/index.ts` | Render actual role holders, review boundaries, ordered lens findings and pinned ranges. |
| `src/orchestrator/prompts/templates/code-review-cold.md` | Render the backend or configured lenses in the phase instructions. |
| `src/orchestrator/prompts/templates/code-review-foreman.md` | Render the backend or configured lenses in the phase instructions. |
| `src/orchestrator/prompts/templates/implement-revisions.md` | Render the backend or configured lenses in the phase instructions. |
| `src/orchestrator/prompts/templates/implement.md` | Render the backend or configured lenses in the phase instructions. |
| `src/orchestrator/prompts/templates/spec-review-reroute.md` | Render the backend or configured lenses in the phase instructions. |
| `src/orchestrator/prompts/templates/spec-review.md` | Render the backend or configured lenses in the phase instructions. |
| `src/orchestrator/state.ts` | Validate tagged sessions against the effective roles, with mixed attribution for legacy sessions. |
| `src/orchestrator/types.ts` | Carry effective roles and failure metadata through the pipeline. |
| `src/task/index.ts` | Expose all presets and clear sessions incompatible with a provider change and its role overrides. |
| `templates/.agents/skills/canon-init/SKILL.md` | Regenerate this canon-managed mirror. |
| `templates/.agents/skills/canon-inline-review/SKILL.md` | Regenerate this canon-managed mirror. |
| `templates/.agents/skills/canon-pipeline/SKILL.md` | Regenerate this canon-managed mirror. |
| `templates/.agents/skills/canon-spec/SKILL.md` | Regenerate this canon-managed mirror. |
| `templates/.canon/README.md` | Regenerate this canon-managed mirror. |
| `templates/.canon/templates/handoff.md` | Regenerate this canon-managed mirror. |
| `templates/.canon/templates/plan.md` | Regenerate this canon-managed mirror. |
| `templates/.canon/templates/review.md` | Regenerate this canon-managed mirror. |
| `templates/.canon/templates/spec.md` | Regenerate this canon-managed mirror. |
| `templates/.claude/skills/canon-init/SKILL.md` | Regenerate this canon-managed mirror. |
| `templates/.claude/skills/canon-inline-review/SKILL.md` | Regenerate this canon-managed mirror. |
| `templates/.claude/skills/canon-pipeline/SKILL.md` | Regenerate this canon-managed mirror. |
| `templates/.claude/skills/canon-spec/SKILL.md` | Regenerate this canon-managed mirror. |
| `templates/docs/pipeline-orchestrator.md` | Regenerate this canon-managed mirror. |
| `tests/agent-backend.test.ts` | Check six-phase resolution, read-only lens argv and agy failure results. |
| `tests/cli.test.ts` | Check doctor dependency, roles and reachable-model behavior. |
| `tests/codex-failure-reason.test.ts` | Verify incomplete author, plan and QA sessions block on Codex usage limits. |
| `tests/completion.golden.json` | Regenerate snapshots for the changed prompt or completion contract. |
| `tests/completion.test.ts` | Verify the six preset completion values. |
| `tests/docs-freshness.test.ts` | Check accepted overrides, rejected values and warning keys. |
| `tests/pipeline-policy.test.ts` | Pin presets, model cells and reachable agy model IDs. |
| `tests/run-task-code-review.test.ts` | Exercise lens configurations, prompt budget, pinned HEAD and actual adapter failure and recovery paths. |
| `tests/run-task-codex-config.test.ts` | Check startup and ship config scope with the new presets and roles. |
| `tests/run-task-prompts.golden.json` | Regenerate snapshots for the changed prompt or completion contract. |
| `tests/run-task-prompts.test.ts` | Check mixed, Gemini and single-backend framing, plus custom review boundaries. |
| `tests/run-task-safety-base-drift.test.ts` | Reproduce stale-verdict recovery and verify both review guards and bundle session cleanup. |
| `tests/run-task-safety-providers.test.ts` | Check live overrides, old task pins and bundle preset enforcement. |
| `tests/run-task-safety-routing.test.ts` | Assert common retry wording for mixed and agy-codex. |
| `tests/run-task-validation.test.ts` | Update validation fixtures to use the role config type. |
| `tests/task-cli.test.ts` | Verify preset creation and session retention against effective overrides. |
| `.agents/skills/canon-pipeline/recovery.md` | Implement the amended recovery, role selection or fixture contract and its synced mirror. |
| `.claude/skills/canon-pipeline/recovery.md` | Implement the amended recovery, role selection or fixture contract and its synced mirror. |
| `src/orchestrator/review-loop.ts` | Implement the amended recovery, role selection or fixture contract and its synced mirror. |
| `templates/.agents/skills/canon-pipeline/recovery.md` | Implement the amended recovery, role selection or fixture contract and its synced mirror. |
| `templates/.claude/skills/canon-pipeline/recovery.md` | Implement the amended recovery, role selection or fixture contract and its synced mirror. |
| `tests/recovery-hints.test.ts` | Implement the amended recovery, role selection or fixture contract and its synced mirror. |

## Canon Governance

| Field | Source |
|---|---|
| Upstream repo | `status.json.canon.upstream_repo` |
| Upstream commit | `status.json.canon.upstream_commit` |
| Orchestrator commit | `status.json.canon.orchestrator_commit` |
| Codex CLI | `status.json.canon.codex_cli` |
| Claude Code | `status.json.canon.claude_code` |
| Canon version | `status.json.canon.canon_version` |

## Intent & Rationale

Resolve run roles once from the task pin and the main checkout's config. Route dependency checks, prompts and session compatibility through those same roles. In code review the configured reviewer runs the anchored lens, cold lenses run in config order, and canon publishes evidence only after the lenses validate and any pinned HEAD still matches. A crashed foreman clears the reviewer's stored session and parks before evidence recovery.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| Startup overlays the roles section returned by its validation call. The direct role resolvers read live config on each call. | One startup read binds validation and dispatch to the same file contents. | AC-3, AC-4 |
| Adapter-based crash and re-run tests live in `tests/run-task-code-review.test.ts`. The original red-first test, clean-exit recovery and explicit bundle routing checks live in `tests/run-task-safety-base-drift.test.ts`. | The review fixture already supports real Git, valid handoff evidence and the normal orchestrator entry point. Bundle checks isolate durable state and counters. | AC-13 |
| The review scaffold describes cold lenses generically in the introduction and names the three labels in the dismissal instruction. | Keeps the lens count configurable and satisfies the exact AC-12 grep. | AC-12 |
| The pinned review tests cover a stable head, a changed head and a move-and-return, including all three cold lenses. | This exercises configured ordering and the stated endpoint guarantee without using live agents. | AC-6, AC-15 |

## AC Coverage

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Six phases resolve on Codex and agy. Matrices test sizes and delicate promotion. Doctor sees three default IDs for gemini and four for agy or agy-codex. |
| AC-2 | Met | Six presets and primary roles feed dependency resolution, session compatibility, task redirects and shell completion. |
| AC-3 | Met | Parser, startup and doctor fixtures cover invalid shapes, allowed values, duplicates, empty lists, unknown keys, main-checkout precedence and plain ship skipping validation. |
| AC-4 | Met | Task pins and schema are unchanged. Direct resolution sees edits and rejects mixed preset bundles. The provider setter clears only incompatible session pairs. |
| AC-5 | Met | The only provider-keyed table is the preset map. Both spec-review templates use resolved review boundaries. Golden spec-review rules match the baseline for existing presets. |
| AC-6 | Met | The anchored lens uses a fresh reviewer backend call. Tests cover one retry after an empty or invalid return, no retry on non-zero or usage limit, no anchored continuity, ordered zero to three cold lenses, stale-file cleanup, archive choice and backend-specific argument budgeting. |
| AC-7 | Met | Doctor checks effective dependencies and reachable catalogs, including the new Neon ID for a Gemini author. A Codex-only re-run with no Claude on PATH completes review and QA and reaches human review. |
| AC-8 | Met | Fake CLI argv asserts fresh and resumed Claude and Codex flags, the read-only Codex cold lens and unchanged ordinary Codex sandboxing. |
| AC-9 | Met | Adapter and phase tests exercise agy diagnostics and Codex limits in spec, plan, QA, anchored review, the foreman and the bookkeeping retry. |
| AC-10 | Met | Updated the named docs and skills, synced the mirrors and recorded separate QA documentation updates below. |
| AC-11 | Met | Full test suite passes after updating the admitted fixture. |
| AC-12 | Met | The scaffold grep yields only the three dismissal labels, all in `.canon/templates/review.md`. Both completion artifact sentinels are unchanged. |
| AC-13 | Met | The same test that exposed stale verdict recovery passes. Other fixtures verify actual Codex and agy failures, diagnostics, retry failure, no-session stop and trailing failure after completion. Bundle tests verify unchanged counters and reviewer-session removal on each member. |
| AC-14 | Met | Common retry argv assertions cover mixed implementer and reviewer sessions and an agy-codex reviewer session. The source grep finds no old commit wording. |
| AC-15 | Met | Pinned rounds refuse changed endpoint HEAD before publishing or launching the foreman. Stable and move-and-return rounds publish archives with the pinned SHA. |
| AC-16 | Met | The admitted recovery fixture now runs the anchored lens and foreman separately. Recovery wording and mirrors are updated. |
| AC-17 | Met | Split-role prompts select startup from the active reviewer or implementer. |
| AC-18 | Met | Codex and agy cold lenses carry backend-specific metric labels. |

## Edge Cases Considered

- An empty cold-review list still runs the anchored lens and writes a neutral round record. Removing a lens cleans up its unnumbered findings and preserves numbered history.
- Codex and agy foreground behavior follows the existing interactive runners. Lens validation and diagnostic checks cover fake CLIs and leave the real-provider safeguards to the human test plan.
- Non-zero review exits park before per-task evidence recovery. A review that already finished bookkeeping and exits non-zero keeps normal completion. A clean exit still permits evidence recovery, including the prior-verdict behavior identified as a non-goal.

## Blockers

- [ambiguity] Does AC-13 require clearing the reviewer session for a Codex usage-limit stop during synthesis? The implementation follows the usage-limit recovery path; ordinary crashed-foreman parks clear the session.
- QA owns the remaining protected-doc updates in `docs/architecture.md`, `docs/codebase-map.md` and `docs/product-context.md`, per the spec.

## Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-13 | `node --test --test-name-pattern='a crashed code_review foreman cannot' --import ./tests/md-loader-register.mjs --import tsx tests/run-task-safety-base-drift.test.ts` | `41ba290ff96e7b14ad07f5af052f598f45cad8e7` | Codex returned 1. Canon printed “Auto-advanced 'code_review' ... (verdict=changes_requested)” and exited 0, failing the real status assertion `0 !== 2`. | Pass. Exits 2 with `blocked`; the review counters keep their entry values. |
| AC-16 | `node --test --test-name-pattern='code_review pre-flight auto-block' --import ./tests/md-loader-register.mjs --import tsx tests/recovery-hints.test.ts` | `b9acc68e0e8170af16229752e907cc3a0c5f32e0` | Anchored return was empty, so the re-run exited 1 instead of 0. | Pass; the foreman side effect is verified. |
| AC-17 | `node --test --test-name-pattern='split role startup follows' --import ./tests/md-loader-register.mjs --import tsx tests/run-task-prompts.test.ts` | `b9acc68e0e8170af16229752e907cc3a0c5f32e0` | The Codex spec reviewer lacked the sandbox wording, false instead of true. | Pass for both role splits and fresh/reroute prompts. |
| AC-18 | `node --test --test-name-pattern='external cold lenses receive' --import ./tests/md-loader-register.mjs --import tsx tests/run-task-code-review.test.ts` | `b9acc68e0e8170af16229752e907cc3a0c5f32e0` | agy metricAgent was undefined instead of agy:code-review-cold. | Pass for agy and Codex tags. |
| F3, F2 and F7 | Focused tests in `tests/codex-failure-reason.test.ts` and `tests/run-task-code-review.test.ts` | `b9acc68e0e8170af16229752e907cc3a0c5f32e0` | Six stale artifacts advanced after exit 7; reviewer blocks lost reset guidance; merge-base failure named an absent cold lens. | All focused tests passed in iteration 2. |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/pipeline-policy.test.ts` and `tests/agent-backend.test.ts` pin presets, all phase cells, reachable catalog IDs, exact lens permission arguments and the agy diagnostic and fallback. `tests/completion.test.ts` asserts the complete six-value provider list, which the base code cannot emit. `tests/docs-freshness.test.ts`, `tests/cli.test.ts`, `tests/run-task-codex-config.test.ts`, `tests/task-cli.test.ts` and `tests/run-task-safety-providers.test.ts` pin config values and diagnostics, main-checkout precedence, live overrides, required binaries and session compatibility. `tests/run-task-prompts.test.ts` compares cross-review boundary sentences, and `tests/run-task-safety-routing.test.ts` checks the actual retry commit instruction. `tests/run-task-code-review.test.ts` pins ordered lens calls, no anchored continuity, exclusions, argument-budget attribution, pinned endpoint SHAs, stale-verdict recovery and resumable foreman behavior. Its new cases assert reset commands and session tags after blocked bookkeeping and require the force note in printed and durable recovery text. `tests/codex-failure-reason.test.ts` pins usage-limit stops, then checks ordinary non-zero exits against stale artifacts, a valid stdout summary and a failed spec retry that writes a file. Without the new guards those paths can advance without successful bookkeeping. `tests/run-task-safety-base-drift.test.ts` retains the executed AC-13 red-first test and positive clean-exit recovery. The reroute tests in `tests/recovery-hints.test.ts`, `tests/run-task-prompts.test.ts` and `tests/run-task-code-review.test.ts` failed against committed HEAD for the exact fixture, role split and metric-label defects, then passed. |
| Restatement sweep | Rechecked the provider table, removed role symbols, old retry commit wording and task scaffold labels. The only provider-keyed source table is the preset map, and the scaffold grep only finds the three dismissal labels. Searched for the old Claude-only model pin claim, stored-Claude reset text, generic cold-Gemini failure, stale-exit recovery rules and the old Codex sandbox statement. Synced the in-scope operator docs. The loop-cap text and recovery skill copies were updated in the reroute, and the architecture, codebase map and product context remain assigned to QA. Source and test changes stay within Affected Files. |
| Sibling parity | Checked CLI startup, init and doctor, dry-run, plain ship, task-provider changes and session lookup against effective roles. Checked fresh and resumed lens argv as well as interactive and external cold invocations. For agent failures, checked initial completion, explicit blocks, bookkeeping retries, QA stdout recovery, clean exits, usage limits and partial-bundle stops. The pinned-HEAD park uses shared agent-session recovery. The review crash park uses the same full-send force note. Existing reviewer-set stops still prescribe reset after reviewing the artifact. The amendment retains completed-member counters on a partial bundle crash. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | No lint errors or warnings. |
| `npm run type-check` | Pass | TypeScript passed. |
| `npm test` | Pass | 2,818 passed, 2 skipped, 0 failed (2,820 tests). |
| `npm run build` | Pass | Both distributable bundles rebuilt and verified against a second build. |
| `npm run sync-templates:check` | Pass | All canon-managed files in sync. |
| `npm run docs-refs-check` | Pass | All references resolve. |
| Focused red-first regression | Pass | The post-fix run passed on the same scenario as the pre-fix failure. |
| `git diff --check` | Pass | No whitespace errors. |

## Ready for Review

- [x] All spec ACs met.
- [x] All applicable validation checks pass.
- [x] Deviations recorded.
