# Architecture

> System overview. The 30,000-foot view of how the project is structured. Agents read this when orienting for the first time, when the task touches core data flow, or when the task crosses architectural boundaries.

## How to use this doc

> **canon-ai is a CLI orchestrator, not a web/app product.** This doc describes canon-ai's own internals. When dropped into a downstream repo, this file is rewritten for that project.

---

## Tech Stack

- **Language**: TypeScript (strict, ES2022, ESM) — `tsconfig.json`
- **Runtime**: Node.js 24.x or 26.x — `package.json` `engines`
- **Test runner**: Node built-in `node --test` with `tsx` import hook for direct TS execution
- **Type checker**: `tsc --noEmit` for fast validation; `tsup` (via `npm run build`) emits the published CLI bundle in `dist/` from `src/`. `canon run` spawns the built `dist/orchestrator/run-task.js`; `tsx` is used for tests and `scripts/sync-canon-templates.mjs`.
- **Task management CLI**: `canon task` subcommands (`src/task/index.ts`) for status.json updates and phase transitions
- **External CLIs the orchestrator drives**: `claude` (Anthropic CLI), `codex` (OpenAI Codex CLI), `agy` (Google Antigravity CLI), `git`, `gh`. A CLI is required only when a role resolves to it (preset or `.canon/config.json` `roles`)
- **Persistence**: filesystem only — `status.json` files and markdown artifacts under `tasks/<id>/`
- **State machine**: `status.json` per task, with phases as nodes (see `.canon/templates/status.json`)
- **Concurrency model**: one live orchestrator per task (`guardConcurrentRun()` checks the task's pid file and heartbeat). Tasks that must share a review loop run in `bundle mode` (multiple task IDs to one orchestrator invocation).
- **Isolation**: a git worktree per task, on by default (`worktree: true` in `status.json`; `canon task set <id> worktree false` opts out before a branch exists) — keeps the supervising orchestrator's checkout shielded from in-flight implementation edits.
- **CI**: GitHub Actions (`.github/workflows/ci.yml`, plus `docs-refs-check.yml` and `auto-release.yml`); see `## CI` below.

## High-Level Architecture

```
┌──────────────────────────────────────────────────────────────┐
│  Human                                                        │
│   ↕ (chat with conversational Claude)                         │
│   ↕ (reviews spec at gate; tests against done.md)             │
└──────────────────────────────────────────────────────────────┘
        │
        ▼
┌──────────────────────────────────────────────────────────────┐
│  Conversational Claude (architect)                            │
│   • Writes spec.md (in tasks/<id>/) — grill mode for full tier│
│   • Invokes orchestrator after spec gate                      │
│   • Monitors progress                                         │
└──────────────────────────────────────────────────────────────┘
        │ canon run <id>
        ▼
┌───────────────────────────────────────────────────────────────────────────┐
│  Orchestrator (src/orchestrator/main.ts via src/orchestrator/run-task.ts) │
│   • Reads status.json → determines current phase                          │
│   • Resolves model/effort/loop-cap via pipeline-policy.ts                 │
│   • Spawns agent CLIs (claude, codex or agy) with phase prompts          │
│   • Auto-commits code after implement passes validation                   │
│   • Validates handoff at code_review entry                                │
│   • Review loop on changes_requested; auto-blocks on loop cap             │
└───────────────────────────────────────────────────────────────────────────┘
        │
        ├──── invokes ────┐                       ┌──── invokes ────┐
        ▼                 ▼                       ▼                 ▼
┌─────────────────┐  ┌─────────────────┐   ┌─────────────────┐  ┌─────────────────┐
│  Claude CLI     │  │  Codex CLI      │   │  git / gh       │  │  filesystem     │
│  (spec, plan,   │  │  (spec_review,  │   │  (branch mgmt,  │  │  (status.json,  │
│   review, qa)   │  │   implement,    │   │   worktree,     │  │   artifacts in  │
│                 │  │   cold review)  │   │   commits)      │  │   tasks/<id>/)  │
└─────────────────┘  └─────────────────┘   └─────────────────┘  └─────────────────┘
```

Each role (author, spec reviewer, implementer, reviewer, QA, and cold lenses) runs on the backend its preset or the `.canon/config.json` `roles` section names. The Codex CLI box applies when Codex holds a role (`mixed`, `codex`, `agy-codex`). `agy` runs Gemini roles when assigned (`gemini`, `agy`, `agy-codex`), and agy holding the code reviewer or a cold lens pins the code-review head. Headless lens runs are read-only where the CLI supports it (`--disallowedTools` on Claude, `--sandbox read-only` on Codex); agy lenses remain read-only by prompt only. In the `claude` provider every role runs on Claude Code. See [Gemini settings](pipeline-orchestrator.md#gemini-settings).

The orchestrator is a long-running TypeScript process. It spawns agent CLIs as subprocesses, reads their stdout/stderr, parses structured artifacts they wrote to disk, advances phase state, and loops until the task reaches `human_review`. It detaches by default when stdout is not a TTY (the normal case in the operator session); use `canon watch <id>` to block and stream phase transitions.

## Data Flow

### One-task lifecycle (full tier)

1. **Human + conversational Claude** discuss the problem. Claude creates `tasks/<id>/` with templated artifacts via `canon task new <id> "<title>"`. Status starts at `phases.spec.status = "pending"`.
2. **Spec authorship** happens in the conversation. Claude writes `spec.md` and updates status (`phases.spec.status = "done"`).
3. **Human spec gate**: human reads `spec.md`, signals approval. Claude invokes `canon run <id>`.
4. **Orchestrator boots**: reads `status.json`, derives current phase (`spec_review`), resolves policy from `pipeline-policy.ts` (tier=full, model+effort per the size/phase matrix, etc.).
5. **Spec review**: the orchestrator spawns the spec reviewer (Codex in the `mixed` provider, agy in the `gemini` provider, Claude in the `claude` provider) with the spec-review prompt and the spec file. When `roles.spec_reviewers` is non-empty, runs those read-only lenses in parallel first and passes their findings to the spec reviewer foreman. The spec reviewer writes `spec-review.md`. The orchestrator parses the verdict; if `changes_requested`, it increments the iteration count and routes back to spec; the loop-cap block itself now fires at that next `spec` phase entry, before the revision starts, not here (see "Auto-block / review loop" below).
6. **Plan**: orchestrator spawns Claude with the plan prompt. Claude writes `plan.md`.
7. **Implement**: the orchestrator spawns the implementer (Codex in the `mixed` provider, agy in the `gemini` provider, Claude in the `claude` provider) with the implement prompt + spec + plan. The implementer edits files in the worktree (or main checkout if `worktree: false`) and writes `handoff.md`. On first or resumed passes, the orchestrator requires a Git change to an Affected File for each gated task. A reroute requires a change for at least one gated task, comparing uncommitted files and the diff from the session’s starting HEAD. On a Codex usage-limit re-run, the reroute gate and revision check add the committed paths from each recorded attempt in the same round whose stop commit remains an ancestor of HEAD. The recorded ranges end at the usage-limit stops, excluding commits added during the pauses. A change-gate block clears implementer sessions before evidence recovery and reports available session health. Ordinary revisions check for an empty working-tree diff. A Codex usage limit on an incomplete implement phase parks before either check. A task is gated unless this is a revision pass, its Affected Files manifest has problems (`--force`), it is `reroute_exempt` on a reroute, or it lists only task artifacts and pipeline telemetry. If Git cannot compute the change set, the gate is skipped with a warning.
8. **Auto-commit**: `autoCommitCode()` parses every handoff Changes table → `allHandoffFiles` set. Stops before staging if a row names canon's own verified `node_modules` link. Verifies dirty tree matches handoff (every dirty tracked file is listed, and an unlisted untracked file is left out of the commit; the QA-end check rejects it unless the QA-end allowlist admits it; every listed file exists or is already committed, except gitignored build output and the listing task's own artifacts under `tasks/<id>/`). Before staging, the orchestrator runs docs-refs-check and may resume the producing session up to two times to fix broken references in that phase's own artifacts (`handoff.md` at `implement`, `review.md` at `code_review`, `done.md` and `pr-body.md` at `qa`). Stages and commits with task-titled message.
9. **Code review**: orchestrator runs the `classifyPreflightBlockers()` pre-flight (no `Fail` rows, AC coverage table populated, baseline Self-Check evidence present and filled, all required validations present). If pass, the orchestrator runs the anchored lens (Stage 1 + Stage 2) and each configured `roles.cold_reviewers` lens (defaults: cold-Claude + cold-Codex in `mixed`, cold-Claude + cold-Gemini in `gemini`, single preset lens otherwise) in parallel, validates each return (one retry on an invalid one), then spawns the reviewer role foreman to synthesize the injected findings and write `review.md`. Each round first reads `code_review.test_findings` from the main checkout: with `"carry"` and no delicate task in the run, the anchored lens runs Stage 2 even after a Stage 1 failure, and confirmed test-only gaps go to QA follow-ups instead of blocking. On `changes_requested`, routes back to implement.
10. **QA**: Claude writes `done.md` (including judgment cells for the task-quality-log row) and distills `notes.md` into the task's `lessons.md` fragment. The qa → done transition upserts the task's `quality-log.md` fragment row from `status.json` plus those judgment cells. Task runs write telemetry fragments; `--ship` folds them into the shared docs.
11. **Human review**: human tests against `done.md`, marks `phases.human_review.status = "done"`.

### State persistence

All state is files. There is no in-memory shared state between phases — every transition reads/writes the filesystem. This is what makes session resumption possible: re-running `run-task.ts <id>` from a cold start picks up wherever `status.json` last was.

### Telemetry

Task runs write three telemetry fragments under their task directories. The `metrics.md` table records duration, tokens when available, effort and Health. The Health cell counts shell commands, empty commands and reasoning tokens for each headless main session. A non-interactive Claude resume that falls back to a fresh subprocess writes one row with Health from the fresh attempt. Health is `-` on interactive, Claude sub-agent and cold-review rows. New writes widen older fragment headers while preserving historical rows. The `quality-log.md` upsert uses `status.json` and QA's five judgment cells in `done.md`. The `lessons.md` fragment holds QA's distilled notes. Bundle invocation rows live in the first member's metrics fragment and keep the joined task label. `--ship` folds fragments into `docs/pipeline-invocations.md`, `docs/task-quality-log.md`, and `docs/lessons-learned.md` before archiving, then removes them. Metrics remain append-only; quality rows reconcile by task id. Runtime writes warn on failure; a failed fold aborts ship before archive changes. Missing fragments support legacy tasks. `--pr` warns when branches still edit the shared logs, since those edits can conflict across parallel tasks.

## Boundaries & Contracts

### `status.json` is the state machine contract

Every artifact in `tasks/<id>/` is markdown for human consumption; `status.json` is the only structured contract between phases. Schema lives in `.canon/templates/status.json`:

- Top-level `status` is **derived** — it points at the first non-`done` phase. Hand-editing it produces inconsistent state. Use `canon task phase` instead.
- Each phase has at least `{ status, agent }`. Review phases also have `{ verdict, iterations }`.
- Optional `provider` (`mixed | claude | gemini | codex | agy | agy-codex`) pins the preset for role routing; absence means mixed. `canon run` overlays main-checkout `.canon/config.json` `roles` overrides live once per run (including `cold_reviewers` and optional `spec_reviewers` for parallel multi-slot spec-review lenses plus foreman synthesis) and refuses mixed-provider bundles (`--ship` without `--dry-run` skips this resolution). Optional `session_backends` records the creating backend for each stored role session; absent tags inherit the mixed assignment. `state.ts` writes and clears tags with session pairs and checks compatibility at slot use. The status template deliberately omits these optional fields; task creation stamps the provider.
- `task_size` (`XS | S | M | L | XL`) and `delicate` (boolean) are set at task creation; both feed `pipeline-policy.ts` to choose tier, model, and loop cap.
- A Codex usage-limit park marks its `escalations` entry with `usage_limit`, and an implement usage-limit park can add `implement_resume` (session id, commit ranges, review round); the implement re-run reads both.

### File-based handoff (not in-memory)

Agents do not pass data to each other through memory or stdout. Every handoff is a markdown file with a stable name (`spec.md`, `handoff.md`, `review.md`, etc.) and a documented schema (the `.canon/templates/` versions). The spec reviewer and implementer parse `spec.md` headings; the orchestrator parses `handoff.md`'s Changes table via regex (`parseHandoffFiles()` in `src/orchestrator/validation.ts`). The orchestrator parses verdict lines.

This is deliberate. File-based handoff means:
- Sessions can be resumed cold (re-running `run-task.ts` recovers full state).
- Humans can read everything an agent saw.
- Bugs in one phase don't poison another phase via in-memory leakage.

### Agent CLI subprocess contract

The orchestrator drives agent CLIs as subprocesses (`claude`, `codex` or `agy`, each only when a role holds it). It does not call APIs directly. This means:
- Agent prompt construction is the orchestrator's job.
- Agent output goes to disk; the orchestrator parses files, not stdout.
- The CLIs handle session continuity, model selection at the CLI level, and credentials.

### Worktree boundary (when enabled)

When `worktree: true`, the orchestrator creates a git worktree for the task. The supervising `run-task.ts` process runs from the main checkout; agent CLIs (especially the implementer during implement) run with CWD set to the worktree. Edits land in the worktree until merge. The supervisor's view of `scripts/`, `AGENTS.md`, etc. is shielded — this is what makes canon-on-canon work safely.

Task-scoped state is worktree-canonical once a task reaches implement: `tasks/<id>/` artifacts and per-task telemetry rows are read from and written to the worktree while the pipeline is active. REPO_ROOT remains canonical for project-level resources such as `scripts/`, `src/`, root agent files, and for pre-implement task state before the worktree exists. Managed docs and the `.canon/config.json` docs-freshness and `ship` settings are read from the active checkout: the worktree for task phases, QA-end and human-review commits, and the main checkout only for `--ship`. Make docs-freshness/ship config or managed-doc edits for an in-flight task in its worktree. Canon reads the `codex` and `agy` sections only from the main checkout at startup and when resolving models for the corresponding backend. The `agy` section applies on Gemini runs, which do not read the `codex` section. The `code_review` section is also main-checkout only: every provider validates it at startup and re-reads it each code review round. Plain `--ship` skips all three sections.

`--ship` carries task-folder edits made in the worktree into the archive without a commit to the PR. While the PR is open it first refuses uncommitted code outside the task folder, a worktree that is not at the PR branch tip, and main-checkout edits that would conflict with the carry (details in `docs/pipeline-orchestrator.md` §"Shipping & Post-Merge Reconciliation").

## Validation

The bindings below say what each category means concretely for canon-ai. The universal change-type → check-category matrix (which *categories* apply to which change types) lives in `.canon/templates/spec.md` "Validation Required".

| Category | canon-ai binding |
|---|---|
| Linting | `npm run lint` (= `oxlint --type-aware --deny-warnings src tests scripts .claude/hooks templates`, config in `.oxlintrc.json`; plain `.mjs` files get the non-type-aware rules, since TypeScript-only rules need type information) — required for all changes |
| Type checking | `npm run type-check` (= `tsc -p tsconfig.json --noEmit`) |
| Unit tests | `npm test` (= `node --test --import ./tests/md-loader-register.mjs --import tsx tests/*.test.ts`). The glob is hard-coded in the script, so `npm test -- <file>` does **not** scope the run — the extra path is appended and the full suite still runs. To scope, invoke the runner directly with the same imports: `node --test --import ./tests/md-loader-register.mjs --import tsx tests/cli.test.ts`. Report scoped runs in a Validation table only when they were actually scoped. |
| Full build | `npm run build` (= `tsup` + `scripts/normalize-dist-paths.mjs` postbuild). Emits `dist/cli/index.js` and `dist/orchestrator/run-task.js` from the two source entry points under `src/`. **Required for any change that affects `dist/` output** — i.e., changes to `src/**` or anything it transitively imports. **Committed `dist/` must match a fresh build** — CI runs `npm run build && git diff --exit-code -- dist/` (`.github/workflows/ci.yml`) and fails if the committed `dist/` is stale. When in doubt: run `npm run build` and commit any `dist/` deltas alongside source changes. A single shared source file (e.g. under `src/orchestrator/`) commonly bundles into **both** entry-point artifacts — a spec's Affected Files must declare every dist artifact the build rewrites, or the `--pr` base-drift gate rejects the undeclared one. |
| Docs references | `npm run docs-refs-check` (= `node scripts/docs-refs-check.mjs`). Validates broken refs in markdown docs (file paths, symbols, sections, anchors). Required for any change touching `docs/`, `tasks/`, `templates/`, or root-level agent files; also required when source files referenced from docs are renamed or moved. Adopter-tunable paths live in `scripts/docs-refs-config.mjs`; the checker keeps canon defaults and merges that sibling config at load time. |
| Canon-managed template sync | `npm run sync-templates:check` (= `node --import tsx scripts/sync-canon-templates.mjs --check`). Required for any change touching canon-managed root/template pairs so the `templates/` mirror stays aligned before docs refs validation runs. |
| End-to-end tests | N/A — no UI surface, no end-to-end runtime to test against. The orchestrator's behavior is exercised by unit tests on `pipeline-policy.ts` and parsers in `src/orchestrator/git.ts` and `src/orchestrator/validation.ts`. |
| Prerender / sitemap / feed | N/A — no static-site or content-distribution surface. |
| Migration runner | N/A — `status.json` schema changes are manual. When the schema changes, update `.canon/templates/status.json`, update parsers in `src/orchestrator/state.ts`, `src/orchestrator/git.ts`, and `src/orchestrator/validation.ts`, and add a row to `tests/run-task-validation.test.ts`. |
| Cross-platform | Node 24.x and 26.x are the supported versions (declared in `package.json` `engines`). CI runs tests on both via `.github/workflows/ci.yml`. |

**Spec authors**: when filling a task's "Validation Required" section, reference the categories that apply. The orchestrator and reviewers cross-check against this table to know what command corresponds to what category.

## CI

CI is configured via `.github/workflows/ci.yml`.

**Triggers**: every pull request (no branch or path filter, so each PR reports the required checks), plus pushes to `main`. Push runs use path filters that opt out of doc/task paths, then re-include root operator docs (`AGENTS.md`, `CLAUDE.md`), canon-owned docs that should still run validation (`docs/pipeline-orchestrator.md`), and `tasks/_templates/**`.

**Jobs**: `checks` runs on Node 24.x only, the oldest supported version, so accidental 26-only usage fails there. Six test jobs run in parallel across Node 24.x and 26.x:

- `checks` runs in order: `npm ci` → lockfile integrity (`npm install --package-lock-only` must leave `package-lock.json` unchanged) → (PRs to `main` only) CHANGELOG date check (`CHANGELOG.md` must have a dated `## [<package.json version>]` block) → `npm audit --omit=dev` → `npm run lint` → `npm run type-check` → `npm run sync-templates:check` → `npm run docs-refs-check` → `npm run build` → apt install `zsh fish tcsh` → `tests/completion.test.ts` → committed-`dist/` freshness check → git-install smoke test.
- `test (node N, shard M/3)` is a six-job matrix: Node 24.x and 26.x × three shards. Each job runs `npm ci` → `npm run build` → the `npm test` command with `--test-shard=M/3` over every test file except `tests/completion.test.ts`. Node assigns whole test files to shards and runs a file's tests serially, so a very large test file becomes its shard's critical path; split it rather than letting it grow.

Adopters can opt into the docs refs gate by adding `- run: npm run docs-refs-check` to their own GitHub Actions workflow file. canon does not ship `.github/workflows/` files to adopter repos, but `canon upgrade` does ship `scripts/docs-refs-check.mjs` and scaffolds the adopter-owned `scripts/docs-refs-config.mjs` if absent (adopters add the `docs-refs-check` npm script to `package.json` themselves).

**Other workflows**: `.github/workflows/docs-refs-check.yml` runs `npm run docs-refs-check` on every PR that touches `AGENTS.md`, `CLAUDE.md`, `docs/**`, `tasks/**` (except `tasks/_templates/**`) or `.github/**/*.md`, whatever the base branch. `.github/workflows/auto-release.yml` cuts the tag, GitHub release and npm publish on push to `main` (see `docs/release-process.md`).

**Concurrency**: in `ci.yml` and `docs-refs-check.yml`, a new run on the same `github.ref` cancels the in-flight one. `auto-release.yml` runs share one group: a running one is never cancelled, but a newer run replaces one still pending.

**Merge gate**: the `main` ruleset requires `checks` plus `test (node 24.x, shard 1/3)`, `test (node 24.x, shard 2/3)`, `test (node 24.x, shard 3/3)`, `test (node 26.x, shard 1/3)`, `test (node 26.x, shard 2/3)`, and `test (node 26.x, shard 3/3)` to pass before a PR merges (branches need not be up to date). Repository admins bypass the ruleset, which keeps canon's direct pushes to `main` (task scaffolds, archives, changelog bullets) working; for admins a red PR is a warning, not a block, and a bad direct push shows up as a red `main` run after it lands.

## Cross-Cutting Concerns

### Session resumption

Anthropic's `claude` CLI supports `--resume <session-id>`. The orchestrator stores per-task session IDs in `status.json` (`sessions` field) so re-runs continue the same conversation rather than starting cold. Codex sessions in mixed mode and agy sessions in Gemini mode also persist. Headless Codex resumes via `codex exec resume`, and agy resumes via `--conversation`. Interactive Codex starts a fresh session in the active checkout.

### Auto-block / review loop

Mechanisms that halt or redirect the pipeline include:
- **`autoBlockPhase()`**: the primary check runs at the next revision phase's entry (`spec` / `implement`), before that revision starts; the review phase keeps the same check as a defense-in-depth backstop. On a block it sets the review phase's status to `blocked`, bumps `auto_block_count`, pushes an escalation; its callers exit with code 2. Recover by raising `MAX_REVIEW_LOOPS` and resuming, via `canon task reset-spec-review <id>` / `canon task reset-code-review <id>` for a genuine rescope, or, for a code_review block whose root cause is the spec, by adding the next Amendment section and running `canon run <id> --reroute` (see recovery below). Lifetime counters (`iterations_total`, `auto_block_count`) are never reset.
- **Agent-session failure parks** (`parkAgentSessionFailure()`): a non-interactive agent session that fails (spawn error, stall, signal, non-zero exit in `spec`/`plan`/`qa` or crashed reviews via `parkCrashedReview()`, or a failing/invalid anchored, cold, or multi-slot `spec_review` lens) in any phase throws `AgentSessionError`; the main loop calls `autoBlockPhase()` on the current phase (review or not) and exits 2. A `plan` session that returns a non-zero exit takes the plan stop instead when it leaves an explicit `blocked` plan, or a `done` plan with a `Spec Problems` section (see `docs/pipeline-orchestrator.md`). Recover by fixing the cause and re-running the printed command. No phase reset is needed. Codex usage limits park any incomplete phase (`spec`, `spec_review`, `plan`, `implement`, `code_review`, `qa`) or an unobtained cold review. The park records Codex’s message and the re-run command, keeps the interrupted implement or spec review session when available, and restores spec review counters to their phase-entry values.
- **Implement change gate**: after a non-revision session returns and passes the usage-limit check, canon blocks the bundle if it lacks the required Affected File changes. The block clears implementer sessions and prints commands for a fresh implementation or accepting the result.
- **`routeBackTo()`**: the automatic review loop, on `changes_requested` / `needs_re_review` verdicts; distinct from the operator-invoked `canon run <id> --reroute`. Flips the target phase and all downstream to `pending`. Loop re-enters the routed phase next iteration.

### Validation gates

Gates protect the implement → review boundary:
- **Implement change gate** (post-session): checks Affected File changes before handoff evidence recovery and auto-commit. Usage-limit handling checks phase completion first.
- **`autoCommitCode()`** (pre-commit): cross-checks dirty tree against handoff Changes table both directions. Fails if files aren't accounted for.
- **`classifyPreflightBlockers()`** (pre-review, per-task): rejects handoffs with `Fail` validation outcomes, missing AC coverage tables, missing or unfilled baseline Self-Check evidence, or skipped required checks.
- **`verifyHandoffAgainstDiff()`** (pre-review, bundle-wide): post-commit cross-check that the committed diff matches the union of all bundle members' handoff Changes tables — catches hallucinated handoff entries and silent edits that slipped past the pre-commit check. Two kinds of row are exempt: gitignored build output listed beside its generator, and a row naming one of the listing task's own artifacts under `tasks/<id>/` (the pipeline may rewrite those identical to the base). A row naming another bundle member's artifact is not exempt.
