# Codebase Map

> Quick-reference for agents. Start here to find the right file, then read `docs/architecture.md` for context.

## How to use this doc

This is a fast index, not a tutorial. Each row points an agent at the canonical file for an area of functionality. The goal: an agent looking at "where do I add X?" can scan this map and find the file in seconds, instead of grepping the whole repo.

Keep entries terse — one row per file/area, with at most a one-line note. Long explanations belong in `docs/patterns.md` or inline code comments.

**Refresh discipline**: When a task moves or renames a canonical file, update this map in the same PR. The QA phase scans for stale entries and flags them.

> **canon-ai is its own product.** This file describes the canon-ai repo itself (the framework's own internals), not a downstream project that adopts canon. When dropped into a downstream repo, `docs/codebase-map.md` is rewritten to describe that project.

---

## Entry Points

| What | Where |
|---|---|
| Workflow source of truth | per-phase prompts (`src/orchestrator/prompts/`) + `docs/pipeline-orchestrator.md` |
| Claude Code entry file | `CLAUDE.md` - a one-line `@AGENTS.md` import shim |
| Interactive operator guide | `docs/operator.md` - roles, workflow and conversational norms for interactive operators; headless agents skip it |
| Project pitch + adoption guide | `README.md` |
| Per-task state machine | `.canon/templates/status.json` |

## Pipeline Orchestration

| What | Where | Notes |
|---|---|---|
| Orchestrator entrypoint | `src/orchestrator/run-task.ts` | Thin wrapper that invokes `src/orchestrator/main.ts` |
| Orchestrator loop, phase dispatch, auto-commit, reroute | `src/orchestrator/main.ts` | Core control flow and phase-aware switches |
| Per-phase handlers | `src/orchestrator/phases/*.ts` | One file per phase (`spec`, `spec_review`, `plan`, `implement`, `code_review`, `qa`) |
| Gemini adapter | `src/orchestrator/agents/agy.ts` | Antigravity CLI argv, stream results, conversation IDs, metrics and the pinned cold review |
| Role-based agent interface | `src/orchestrator/agents/backend.ts` | Resolves roles using an explicit provider assignment; normalizes sessions and cold reviews |
| Agent runners | `src/orchestrator/agents/*.ts` | Shared subprocess wrappers for Claude, Codex and agy |
| Prompt builders and templates | `src/orchestrator/prompts/index.ts`, `src/orchestrator/prompts/templates/*.md` | Data prep + Mustache rendering; phase templates carry JIT operating rules for their consumers |
| CLI parsing and logging | `src/orchestrator/cli.ts` | Args, usage, `die` / `info` / `warn` |
| State I/O and session storage | `src/orchestrator/state.ts` | `status.json`, backend-tagged session writes/clears and use-time compatibility, derived status, task/worktree path helpers; exports `validateStatus`, `readStatusFromPath`, and the `--reroute` admission predicate `isRerouteAdmitted` |
| Shared run-context resolver | `src/orchestrator/run-context.ts` | Orphan-tolerant task-dir lookup, EPERM-tolerant PID probe, `gatherRunContext()` — consumed by `watch`, `doctor`, `stop`; injectable seams for tests |
| Git plumbing and porcelain parsing | `src/orchestrator/git.ts` | Branch helpers, commits, porcelain parsers |
| Docs-freshness config | `src/orchestrator/docs-freshness.ts` | Project config loader/validator (also `ship.merge_method`, the main-checkout `codex`, `agy` and `code_review` sections, and the optional `roles` section via `parseRolesSection` / `loadRolesSection`), pure set resolver, dot-aware glob matcher |
| Worktree management | `src/orchestrator/worktree.ts` | Worktree lifecycle, cleanup/detect helpers, `findExistingWorktreeForBranch`, and pipeline file registries |
| Validation gates and diff checks | `src/orchestrator/validation.ts` | Handoff validation, diff cross-checks, done.md salvage helpers |
| `canon watch` command | `src/cli/commands/watch.ts` | Blocking observer for detached runs — attach-time + idle classification, `--until`, `--timeout`, `--follow` |
| `canon stop` command | `src/cli/commands/stop.ts` | Gracefully terminates detached run; SIGTERM → SIGKILL; CASE A–D pid selection |
| `canon doctor` command | `src/cli/commands/doctor.ts` | Point-in-time health check: active orchestrators, stale heartbeats, worktree state, task-quality-log header, main-checkout `.canon/config.json` `codex` section validity (`checkCodexConfig`, skipped under Gemini) or `agy` section and model catalog (`checkAgy`, Gemini), `code_review` section validity (`checkCodeReviewConfig`, every provider), Linux Codex sandbox network access (`checkCodexSandboxNetwork`), Claude guard-hook registration plus `checkCodexGuardHook` and `checkAgyGuardHook` when Codex or Antigravity is required, and canon discovery nudge (warns when neither file exists or neither mentions canon) |
| `canon init` / `canon upgrade` | `src/cli/commands/init.ts`, `src/cli/commands/upgrade.ts` | Scaffold and refresh `CANON_OWNED` files and the `.gitignore` block |
| Canon runtime `.gitignore` block | `src/lib/canon-block.ts`, `src/cli/commands/init.ts`, `src/cli/commands/upgrade.ts`, `src/cli/commands/doctor.ts` | canon manages a `# canon:start`/`# canon:end` block in `.gitignore`; `canon upgrade` refreshes it. |
| CLI entrypoint + dispatch | `src/cli/index.ts` | `printHelp()` (command summary only; each command's usage lives with its declaration), top-level `switch` dispatch for all `canon` commands |
| Shell completion | `src/cli/commands/completion.ts` | `canon completion`, completion model builder, and bash/zsh/fish/tcsh renderers |
| CLI command registry | `src/cli/registry.ts` | Side-effect-free command declarations and global flags |
| CLI argument declarations | `src/lib/cli-args.ts` | Argument declarations, help/unknown pre-scan, and shared message builders |
| Canon-managed template sync | `scripts/sync-canon-templates.mjs` | Root → `templates/` sync command; `--stage` re-stages changed templates files |
| Pure routing policy (tier, sizing, model/effort, loop caps) | `src/lib/pipeline-policy.ts` | Side-effect-free provider presets (`PROVIDERS`, `roleConfigFor`, `RoleConfig`), model cells and budgets; table-driven; tested in isolation |
| Project root / tasks dir resolution | `src/lib/project-root.ts` | `resolveProjectRoot()`, `tasksDir()`, `templatesDir()`, `isValidTaskId()`, `isTaskEntry()`; side-effect-free, no task/orchestrator imports |
| Task management helper (status.json updates, phase transitions) | `src/task/index.ts` | `taskCmd()` implementation; `src/cli/commands/task.ts` is the thin CLI wrapper |
| `canon run` CLI dispatch wrapper | `src/cli/commands/run-task.ts` | Spawns the compiled `dist/orchestrator/run-task.js` via `spawnSync`; the installed-package entry point for `canon run` |
| `canon update` command | `src/cli/commands/update.ts` | Resolves the running install's root (`local`/`global`/`npx`, realpath-canonicalized); gates on manifest presence + `canon-ai` dependency listing; installs the latest final release from npm after resolving and verifying its tag, or installs a labeled `main`/ref/SHA development build from GitHub; writes `provenance.json` in `.canon` (write-only — no reader yet) |
| Phase routing logic (phase order, transitions) | `src/orchestrator/main.ts` (`runPhase()`, `checkAndRoute()`) | `PHASE_ORDER` is defined in `src/orchestrator/types.ts`; `main.ts` aliases it |
| Auto-commit after implement (verifies handoff vs. dirty tree) | `src/orchestrator/main.ts`, `src/orchestrator/git.ts`, `src/orchestrator/validation.ts` | |
| Implement change gate and handoff evidence check | `src/orchestrator/phases/implement.ts`, `src/orchestrator/validation.ts`, `src/orchestrator/git.ts` | `enforceImplementChangeGate()` → `evaluateImplementChangeGate()` over `collectImplementChangeSet()`; `checkImplementEvidence()` is also used by `main.ts` recovery |
| GitHub PR create, update, lookup, merge and proof REST calls | `src/orchestrator/forge.ts` | Central REST adapter for GitHub PR operations |
| Pre-flight gate before code review (validation outcomes, AC coverage, baseline Self-Check presence/fill) | `src/orchestrator/validation.ts` | |
| Handoff Changes-table parser | `src/orchestrator/validation.ts` | Extracts comma-separated backtick-path / markdown-link tokens per cell |
| Spec Affected Files parser | `src/orchestrator/validation.ts` | `scanSpecManifest` in `src/orchestrator/markdown-table.ts` shares fence/comment exclusion with `lintSpecManifest` and `lintSpecManifestForTasks`; lint gates spec done, `--reroute`, and plan/implement entry. `parseAffectedFilesFromSpec(taskId)` reads `### Affected Files` H3 tables from both `## Design` and `## Amendment` / `## Amendment Round N` H2 sections; feeds `buildAffectedFilesAllowlist()` for `verifyBaseDrift` (`--push`/`--pr`) and `buildAdmittedAllowlist()` for the `code_review` pre-flight (`src/orchestrator/phases/code-review.ts`) and full-send scope check |
| Base-drift + base-divergence gates (`--push`/`--pr`/`--ship`) | `src/orchestrator/validation.ts`, `src/orchestrator/git.ts`, `src/orchestrator/main.ts` (`commitHumanReviewFiles`) | `verifyBaseDivergence` and `verifyBaseDrift` gate each push; at `--pr`/`--push`, `commitHumanReviewFiles` first pushes canon's scaffold commits (`probeOriginBranch`/`getLocalOnlyBaseCommits` handle a missing remote base); `--ship` on a merged PR with a live worktree uses the strict `assertLocalBaseInSyncWithOrigin` path, which admits an ahead-only base only when every local-only commit passes `classifySafeToPushCommit` and the net diff from origin to the local base leaves every shipped task folder unchanged; `checkUnarchivedShipEdits` / `checkShipAdditions` in `main.ts` build and gate the worktree carry |

## Internal Orchestrator Modules

Supporting modules consumed by `src/orchestrator/main.ts` and the phase handlers. Not entry points — agents rarely need to read these directly, but they're the right place to look when tracing a specific behavior.

| What | Where | Notes |
|---|---|---|
| Type definitions | `src/orchestrator/types.ts` | `Phase`, `PhaseStatus`, `Verdict`, `PHASE_ORDER`, `StatusJson`, `CliArgs` |
| Environment constants | `src/orchestrator/env.ts` | `REPO_ROOT` from `src/lib/project-root.ts`, `WORKTREES_ROOT`, shared environment helpers, and legacy warnings |
| Init dependency checks | `src/cli/deps.ts` | Computes required binaries at check time from the provider setting or explicit provider |
| Policy config wrappers | `src/orchestrator/policy.ts` | Sole provider-setting resolver; validates task/bundle pins; `resolveTaskRoles` / `resolveBundleRoles` overlay the main-checkout `.canon/config.json` `roles` section onto the preset's `RoleConfig`; merges env > main-checkout Codex and agy config > defaults on the corresponding backend paths; model and size getters wrapping `src/lib/pipeline-policy.ts` |
| Task context extractors | `src/orchestrator/context.ts` | `extractAffectedFiles()`, `extractAcSummary()`, `extractValidationChecks()` — feeds prompt builders |
| Blast-radius map | `src/orchestrator/blast-radius.ts` | `buildBlastRadiusBlock()` — referrers of Affected Files and spec-named identifiers for implement prompts (git grep, fail-open) |
| Relevant pitfalls and lessons | `src/orchestrator/pitfalls.ts` | `buildRelevantPitfalls()` — selects matching pitfalls, Trigger Table sections, and lessons for implement prompts; a Known Pitfalls section with no `###` entries is included whole (minus blockquotes and index tables) regardless of Affected Files; output capped at `PITFALLS_BYTE_CAP` (24 KiB) |
| Signal handlers | `src/orchestrator/signals.ts` | SIGHUP survival; installed before heavy imports so the handler is always present |
| Detached-mode isolation | `src/orchestrator/detach.ts` | Process group detachment for SIGHUP-safe background runs |
| Heartbeat monitor | `src/orchestrator/heartbeat.ts` | Per-task `.heartbeat.json` writes at 30s intervals; used by `canon watch` / `canon doctor` to detect live vs. stale runs |
| Task quality log | `src/orchestrator/quality-log.ts` | Fail-soft QA row writer plus exported `CANON_LOG_HEADERS` / `locateLogTable` detection helpers used by `canon doctor` |
| Canon snapshot | `src/orchestrator/canon-snapshot.ts` | Records and compares the canon-ai git snapshot governing a run; used for provenance stamping |
| Markdown table parser | `src/orchestrator/markdown-table.ts` | Parses markdown tables including escaped-pipe cells; used by handoff and spec parsers |
| Header-only table merge | `src/lib/markdown-table.ts` | `mergeHeaderOnly`; used by `canon upgrade` and `metrics.ts` to widen older metrics headers |
| done.md Follow-ups parser | `src/orchestrator/followups.ts` | Parses and classifies `## Follow-ups`; used by the QA phase gate and `--ship` listing |
| Prompt rendering | `src/orchestrator/prompts/render.ts` | Mustache rendering with LLM-safe escape-disable; consumed by `src/orchestrator/prompts/index.ts` |
| Prompt startup constants | `src/orchestrator/prompts/helpers.ts` | Startup and headless strings for Claude, Codex and agy, `startupFor(backend)`, `PHASE_ARTIFACT_COMPLETION`, `toResumePrompt()`, `makePromptArgSafe()` (NUL-byte escaping for prompt args) |
| Agent stream handler | `src/orchestrator/agents/stream.ts` | Child process stdout/stderr muxer with stall detection and graceful kill; shared by `claude.ts`, `codex.ts` and `agy.ts` |
| Scaffold destination safety | `src/lib/scaffold-paths.ts` | Rejects symlinks in init/upgrade destination paths before writes, including dangling links and parent directories |
| Telemetry writer | `src/orchestrator/metrics.ts` | Per-task metrics fragment (duration, tokens, effort, session health); widens stale headers on the next row write |
| Telemetry fold on ship | `src/orchestrator/telemetry-fold.ts` | Folds fragments into `docs/pipeline-invocations.md`, `docs/task-quality-log.md` and `docs/lessons-learned.md` |
| Gemini cold-review scope | `src/orchestrator/phases/code-review.ts`, `src/orchestrator/git.ts`, `src/orchestrator/prompts/index.ts` | Resolves the merge base for full scope, renders the pinned range, and writes neutral round records and raw Gemini findings |
| Review archive | `src/orchestrator/review-archive.ts` | Archives prior `review.md` and cold-Codex runs before re-scaffold |
| Review loop cap | `src/orchestrator/review-loop.ts` | Loop-count result (`evaluateSpecReviewLoop`, `evaluateCodeReviewLoop`) used by `autoBlockPhase()` |
| Task artifact templates | `src/task/templates.ts` | Shared resolver and scaffolder for `canon task new` and review re-scaffold |
| Agent session errors | `src/orchestrator/agents/errors.ts` | `AgentSessionError`; phase runners must not catch it |
| Canon-managed files whitelist | `src/lib/canon-owned.ts` | `CANON_OWNED` and `DELIMITED` lists — authoritative source for which files `canon upgrade` controls |

Prompt-template content notes:
- `src/orchestrator/prompts/templates/qa.md` renders the resolved config’s Docs Freshness list and carries two-checkpoint Docs freshness guidance inline.
- `src/orchestrator/prompts/templates/spec-review-lens.md` and `src/orchestrator/prompts/templates/spec-review-foreman.md` drive optional multi-slot `spec_review` lenses and foreman synthesis when `roles.spec_reviewers` is non-empty.

## Task Lifecycle Artifacts

Every task lives in `tasks/<TASK-ID>/`. Templates live in `.canon/templates/`.

| What | Where | Author |
|---|---|---|
| Task state machine | `.canon/templates/status.json` | Updated by whichever agent acts |
| Spec template | `.canon/templates/spec.md` | Claude writes; spec reviewer reviews (full tier) |
| Spec review template | `.canon/templates/spec-review.md` | Spec reviewer |
| Plan template | `.canon/templates/plan.md` | Claude (after spec approval) |
| Implementation handoff template | `.canon/templates/handoff.md` | Implementer |
| Code review template (2-stage) | `.canon/templates/review.md` | Claude |
| QA / human-facing summary template | `.canon/templates/done.md` | Claude; changelog scope points at `docs/decisions.md` |
| QA / outward-facing PR body template | `.canon/templates/pr-body.md` | Claude |
| Per-task scratchpad | `.canon/templates/notes.md` | Any agent, any phase |

## Protected Docs (Institutional Memory)

QA’s protected set is configurable via .canon/config.json; canon-ai’s own config keeps `docs/pipeline-orchestrator.md` in it (the protected set is architecture, codebase-map, patterns, product-context, decisions, pipeline-orchestrator; the last three rows below are `--ship` fold targets, not protected).

These must stay current — the pipeline reads the protected `docs/*` corpus at session start, and phase-specific rules arrive just in time via prompt templates and skills.

| What | Where | Purpose |
|---|---|---|
| System overview, tech stack | `docs/architecture.md` | First read when orienting |
| File locations (this doc) | `docs/codebase-map.md` | Fast index |
| Settled architectural decisions | `docs/decisions.md` | Don't re-debate without strong cause |
| Patterns + Known Pitfalls | `docs/patterns.md` | Pitfalls, Trigger Table sections, and lessons selected by spec Affected Files and injected into implementer prompts; a Known Pitfalls section with no `###` entries is injected whole (minus blockquotes and index tables) |
| Product / framework context | `docs/product-context.md` | What canon-ai is, who it's for |
| Pipeline mechanics reference | `docs/pipeline-orchestrator.md` | Flags, env vars, model matrix, reroute, auto-block |
| Distilled lessons across tasks | `docs/lessons-learned.md` | QA writes task lessons fragments; `--ship` folds them here |
| Pipeline health log | `docs/task-quality-log.md` | Task quality fragments folded on `--ship`: spec outcomes, dropped ACs, validation gaps |
| Per-invocation telemetry | `docs/pipeline-invocations.md` | Task metrics fragments from `src/orchestrator/metrics.ts`, folded on `--ship` (duration, tokens, effort) |

## Tests

| What | Where | Notes |
|---|---|---|
| Pipeline policy table tests | `tests/pipeline-policy.test.ts` | Tier, sizing, model matrix, loop caps |
| Handoff/git porcelain parser | `tests/run-task-parse-porcelain.test.ts` | Edge cases for git status parsing |
| Handoff validation logic | `tests/run-task-validation.test.ts` | `validateHandoff()` cases |
| Implement change gate and recovery | `tests/implement-change-gate.test.ts` | Real Git fixtures cover first passes, reroutes, bundle rules, and printed recovery commands |
| Shared run-context resolver tests | `tests/run-context.test.ts` | Orphaned-worktree, PID fallback (CASE C/D), launch-window, EPERM |
| `canon watch` command tests | `tests/watch.test.ts` | Attach/idle branches, grace re-read, launch-window wait, `--until`, `--timeout`, read-failure, summary-line format |
| Docs refs validator | `scripts/docs-refs-check.mjs` | Markdown reference gate; run via `npm run docs-refs-check` |
| Docs refs validator tests | `tests/docs-refs-check.test.ts` | |
| Codex config tests | `tests/run-task-codex-config.test.ts` | `codex` section parsing, precedence, main-checkout-only reads; `code_review` startup validation |
| Codex failure messages and usage-limit stops | `tests/codex-failure-reason.test.ts` | Reported failure text, phase parks and session resume |
| Round-1 review metrics | `scripts/review-metrics.mjs` | canon-ai-local: counts first-round `code_review` findings per archived task by category and failure kind; flags are listed in the file header |
| Docs refs config | `scripts/docs-refs-config.mjs` | Adopter-owned tuning surface loaded by `scripts/docs-refs-check.mjs`; canon-ai-dev re-adds `templates/` here so its own gate still scans templates. |
| Canon-managed template sync | `tests/sync-canon-templates.test.ts` | Sync direction, delimiter preservation, CLI check, hook regression |
| CLI argument tests | `tests/cli-args.test.ts` | Pre-scan behavior and declaration/usage/parser agreement |
| Shell completion tests | `tests/completion.test.ts` | Completion metadata, scripts, shell syntax and smoke coverage |
| CLI integration tests | `tests/cli.test.ts` | `canon upgrade`, `canon init`, canon-block extraction and upsert |
| Orchestrator harness tests | `tests/run-task-harness.test.ts` | Affected-files extraction, AC summary, validation checks extraction |
| Task CLI tests | `tests/task-cli.test.ts` | `canon task` subcommand dispatch and argument validation |
| Signal + detach tests | `tests/run-task-signals.test.ts`, `tests/detach.test.ts` | SIGHUP handler registration, process group isolation |
| Heartbeat tests | `tests/heartbeat.test.ts` | Write intervals, stale-detection thresholds |
| Markdown table parser tests | `tests/markdown-table.test.ts` | Escaped pipes, empty cells, malformed rows |
| Follow-ups parser tests | `tests/followups.test.ts` | done.md section parsing, tracked-state classification and ship block formatting |
| `canon stop` command tests | `tests/stop.test.ts` | CASE A–D pid selection, SIGTERM → SIGKILL sequencing |
| Prompt rendering and golden tests | `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json` | Regenerate the golden when prompt templates change |
| Safety, worktree and PR gate tests | `tests/run-task-safety-*.test.ts` | Shared setup in `tests/run-task-safety-helpers.ts` |
| Ship and telemetry fold tests | `tests/run-task-ship-*.test.ts` | Shared setup in `tests/run-task-ship-helpers.ts` |
| Guard hook tests | `tests/canon-guard.test.ts` | PreToolUse deny rules |
| Docs-freshness tests | `tests/docs-freshness.test.ts` | Protected-set resolution and glob matching |
| Multi-slot spec review tests | `tests/run-task-spec-review.test.ts` | Lens validator, parallel lens dispatch, failure/counter restore, foreman synthesis and byte-budget fallback |
| Completion golden | `tests/completion.golden.json` | Regenerate when CLI declarations change |

Run via `npm test` (uses node `--test` runner with `tsx` import hook). Test files import orchestrator modules directly from `src/orchestrator/`.

## Configuration

| What | Where | Notes |
|---|---|---|
| Node/TS project metadata, npm scripts | `package.json` | `build`, `test`, `type-check`, `lint`, `sync-templates[:check]`, `docs-refs-check`, `hooks` scripts |
| Pre-commit sync hook | `package.json` | `simple-git-hooks` config plus `sync-templates` scripts |
| GitHub Actions CI workflow | `.github/workflows/ci.yml` | Triggers, matrix, audit, lint, type-check, test; see `docs/architecture.md` `## CI` |
| Release automation | `.github/workflows/auto-release.yml` | Tag, GitHub release and npm publish on push to `main`; see `docs/release-process.md` |
| Docs-refs PR gate | `.github/workflows/docs-refs-check.yml` | Runs `npm run docs-refs-check` on PRs (any base branch) touching `AGENTS.md`, `CLAUDE.md`, `docs/**`, `tasks/**` (except `tasks/_templates/**`), or `.github/**/*.md` |
| Build config | `tsup.config.ts` | Entries `cli/index` and `orchestrator/run-task`; bundles prompt `.md` files as text |
| Committed build output | `dist/` | Must match `npm run build`; CI diffs it |
| Review lens agents | `.claude/agents/*.md` | Holds only the interactive `spec-review-lens` agent used by `/canon-spec-review`; orchestrator-run `code_review` and multi-slot `spec_review` lens/foreman templates live in `src/orchestrator/prompts/templates/` (`code-review-{anchored,cold,foreman}.md`, `spec-review-{lens,foreman}.md`) |
| Skills | `.agents/skills/*/SKILL.md` | Canonical source for `CANON_OWNED` skills; `.claude/skills/canon-*` is a derived mirror. The canon-ai-local `docs-audit` lives only in `.claude/skills/` |
| oxlint config | `.oxlintrc.json` | The former ESLint `recommendedTypeChecked` rule set (type-aware via `oxlint-tsgolint`), plus oxlint's `correctness` category |
| TypeScript config (strict, ES2022, NoEmit) | `tsconfig.json` | `src/`, `tests/`, and the remaining `scripts/**/*.d.ts` tooling declaration |
| Claude permissions, SessionStart and PreToolUse guard registration | `.claude/settings.json` | Auto-shows in-progress tasks at session start and registers `canon-guard.mjs` on `PreToolUse` (opt-in for adopters) |
| Cross-harness guard hook | `.claude/hooks/canon-guard.mjs` | Claude Code, Codex CLI and Antigravity PreToolUse deny for `status.json` writes, piped `canon run` / `canon watch` and run-log polling, and every `gh pr merge` of a task PR (any strategy); registration snippets `RECOMMENDED_GUARD_HOOKS`, `RECOMMENDED_CODEX_GUARD_HOOKS` and `RECOMMENDED_AGY_GUARD_HOOKS` in `src/cli/commands/doctor.ts` |
| Codex sandbox baseline | `src/orchestrator/agents/codex.ts` | Workspace-write sandbox applies to fresh and resumed exec; cold review (`codex exec review`) and `headlessMode: 'lens'` calls pass `read-only` sandbox |
| Custom canon hooks (placeholder) | `.canon/hooks/README.md` | |
| Git ignores | `.gitignore` | |
| Canon-block stripper | `tools/strip-canon-block.mjs` | canon-ai-local helper that removes the `canon:start/end` block from root CLAUDE.md/AGENTS.md; `tests/strip-canon-block.test.ts` |
| Contributor git-hooks setup | `scripts/install-git-hooks.mjs` | One-time `npm run hooks` wrapper for contributors; skips gracefully when no `.git/` is present |
| Build dist/ path normalizer | `scripts/normalize-dist-paths.mjs` | Post-build step that normalizes worktree symlink path comments in `dist/` |

## Public Assets (README only)

| What | Where |
|---|---|
| Logo | `public/canon-logo.webp` |
| Framework diagram | `public/canon-framework.webp` |

## Feature Wiring Maps

> Common changes that touch multiple files. Use as starting checklists, not exhaustive.

**Add a new pipeline phase**:
> `src/lib/pipeline-policy.ts` (if it has model/effort needs) → `src/orchestrator/types.ts` (`PHASE_ORDER`; `VALID_PHASES` in `src/task/index.ts` derives from it) → `src/orchestrator/main.ts` (`runPhase()`, `checkAndRoute()`) → `src/orchestrator/phases/<phase>.ts` + prompt template → `.canon/templates/status.json` → `tests/completion.golden.json` (regenerate) → `docs/pipeline-orchestrator.md`

**Add a new validation check (handoff or pre-flight gate)**:
> `src/orchestrator/validation.ts` (or new validator function) → relevant test in `tests/run-task-validation.test.ts` → `.canon/templates/handoff.md` (if it adds a new section) → `docs/patterns.md` (Known Pitfalls if motivated by a real incident)

**Change pipeline tier or sizing rules**:
> `src/lib/pipeline-policy.ts` (the matrix) → `tests/pipeline-policy.test.ts` → `docs/pipeline-orchestrator.md` (model/effort matrix + tier/sizing tables)

**Change model selection**:
> `src/lib/pipeline-policy.ts` (`claudeMatrix`, `codexMatrix`, `AGY_DEFAULT_FAMILIES` / `agy` matrix; implement-effort overrides via `codexImplementEffort`) → `src/orchestrator/policy.ts` (env wiring, built-in Codex/agy defaults, `getCodexConfig()` / `getAgyConfig()` / `AGY_ENV` precedence) → `src/orchestrator/docs-freshness.ts` (`loadCodexSection()` and `loadAgySection()` for `.canon/config.json`) → env var and config docs in `docs/pipeline-orchestrator.md` → `tests/pipeline-policy.test.ts`, `tests/run-task-codex-config.test.ts`, `tests/run-task-agy-config.test.ts`

**Add a new review verdict**:
> `src/orchestrator/types.ts` (`Verdict` union) → `src/task/index.ts` (`VALID_VERDICTS` + `assertValidVerdict()` — `VALID_VERDICTS` is a second hand-maintained list of the same values (`_VERDICT_VALUES` in `src/orchestrator/types.ts`); `task phase` usage renders the verdict list) → `src/orchestrator/validation.ts` (`extractCheckedVerdict()` regex) — all three. TypeScript compiles cleanly with only the first; `canon task phase … <new_verdict>` then fails at runtime with "unknown verdict".

**Add a new task-template field or section**:
> `.canon/templates/<file>.md` → orchestrator parser if structured (e.g., `parseHandoffFiles()` in `src/orchestrator/validation.ts`) → per-phase prompt templates in `src/orchestrator/prompts/templates/`

**Add a CLI flag / `CliArgs` field**:
> `src/orchestrator/types.ts` (the `CliArgs` type) → `src/orchestrator/cli.ts` (parser + usage text) → `tests/run-task-cli.test.ts` (asserts the full parsed-object shape) → `tests/completion.golden.json` (regenerate; `RUN_ARGS` flows into `src/cli/registry.ts`) → `tests/cli-args.test.ts` — all of these. Omitting `types.ts` blocks type-check; omitting the test fails the parser-shape snapshot.

**Promote a lesson into canon**:
> `tasks/<id>/notes.md` (raw) → task `lessons.md` fragment (distilled during QA) → `docs/lessons-learned.md` (folded by `--ship`) → eventually `docs/patterns.md` Known Pitfalls or `docs/decisions.md` if it becomes a rule. The final hop (promotion + pruning the buffer) is a **human-run sweep**, never automated by QA — QA only appends to its task fragment; task runs never write the shared logs.

## Agent Config

| What | Where | Notes |
|---|---|---|
| Shared project overview | `AGENTS.md` | Auto-loaded by every headless and interactive agent; holds the project overview, commands, conventions and boundaries. Reusable rules are delivered JIT via skills/prompts |
| Task artifacts | `tasks/` | Per-task specs, plans, reviews |
