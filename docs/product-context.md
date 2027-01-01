# Product Context

> Source of truth for user-visible behavior, terminology, and product rules. Agents read this when their task touches user-facing logic.

## How to use this doc

This file documents the *product*, not the *code*. It exists because:

1. Code shows *what* happens, not *why* the user sees it that way.
2. Terminology drift causes confusion (one part of the system says "task," another says "job" for the same thing).
3. Business rules need a single source of truth that's not buried in conditional code.

Rule of thumb: if a non-engineer needed to understand canon-ai, they should be able to read this doc and get a complete picture without reading code.

> **canon-ai's "user" is a developer.** There is no end-user UI, no consumer surface, no auth, no billing. The product is the framework itself. Sections below adapt accordingly.

---

## Product Overview

**canon-ai is an opinionated, spec-first, multi-agent coding pipeline.** It's a TypeScript orchestrator plus a corpus of workflow rules and templates that AI agents in defined pipeline roles (author, spec reviewer, implementer, code reviewer, QA) operate under, with a human as the final arbiter.

The thesis: LLMs are excellent at writing code and bad at four specific things — knowing when to ask vs. assume; holding the full context of a project's conventions; catching their own scope creep, dropped requirements, or silent regressions; and distinguishing settled architectural decisions from open questions. canon-ai treats those failure modes as engineering problems and gives each one a structural answer (cross-review, file-based handoffs, validation gates, two-stage code review, accumulated `lessons-learned.md` that gets promoted into canon).

**Who it's for**: developers who want AI agents to ship correct, on-spec, well-reviewed work without constant babysitting — and who are willing to invest in the discipline (writing clear specs, accumulating lessons, treating canon's docs as enforcement rather than reference).

**The accumulation is the canon.** Each pattern in `docs/patterns.md`, each decision in `docs/decisions.md`, each pitfall — they're not documentation, they're *enforcement*. The pipeline delivers rules just in time through prompts and skills, and agents auto-load their own agent file at session start. When a rule is violated and a bug ships, the lesson goes into `lessons-learned.md` and eventually gets promoted into canon, so the next agent can't make the same mistake.

## Core Concepts & Terminology

| Term | Definition |
|---|---|
| **Task** | A unit of work tracked under `tasks/<id>/`. Has a spec, plan, implementation, review, QA, and human-review phases. |
| **Phase** | One stage of a task's lifecycle (`spec`, `spec_review`, `plan`, `implement`, `code_review`, `qa`, `human_review`). |
| **Spec** | The contract for what a task accomplishes. Written by the configured author, reviewed by the spec reviewer (full tier — optionally after parallel multi-slot `roles.spec_reviewers` lenses are synthesized by the spec reviewer) and approved by the human (both tiers). Approved before implementation begins. |
| **Plan** | The implementation steps the configured author lays out after spec approval. References specific files and existing patterns. |
| **Handoff** | The artifact the implementer writes after implementing — what files changed, what ACs were met, what validation outcomes are. The reviewer reads this alongside the diff. |
| **Review** | Multi-lens code review. The orchestrator runs an anchored lens on the code reviewer's backend (Stage 1 gate + Stage 2 quality) in parallel with zero or more configured cold lenses (diff only; `roles.cold_reviewers` may name Claude, Codex, or Gemini; Gemini pins diff ranges to the reviewed head), then the reviewer's foreman synthesizes all lens findings and writes one `review.md`. In `mixed` mode `cold_reviewers` defaults to Claude + Codex, in `gemini` to Claude + Gemini, and in `claude` to Claude. By default test problems block like product bugs; with `code_review.test_findings` set to `"carry"`, a review of non-delicate work can pass confirmed test-only gaps to QA follow-ups (see `docs/pipeline-orchestrator.md` §"Code review settings"). |
| **Verdict** | The review outcome: `approved`, `approved_with_nits` (optional nits, or carried test gaps when the project allows them), `changes_requested`, `needs_re_review`, `spec_gap` (blocks for operator action; see `docs/pipeline-orchestrator.md` §"Phase Routing + Auto-Block"), or `sanctioned` (operator override via `canon task accept --reason`). |
| **Done** | The QA artifact written by the configured QA backend after review passes — plain-English summary, files changed, test plan for the human. |
| **Follow-up** | Later work QA records in `done.md`'s `## Follow-ups` table: a category, the item, and a Tracked state (`untracked`, `dropped`, `post-ship`, or a reference to where it is tracked). Decided at `human_review`; `--ship` lists the `post-ship` and still-`untracked` rows. |
| **Tier** | The level of orchestrator effort applied. Fast tier (XS non-delicate) collapses spec+plan and skips the `spec_review` phase. Full tier (S/M/L/XL or any delicate) runs the complete workflow. |
| **Model tier** | The model class a policy-matrix cell selects: Codex mini or full, Gemini light or strong, and Claude light, strong, or QA. Distinct from Tier, the pipeline workflow (fast or full). |
| **Task size** | `XS` (fast-tier floor, more than trivial inline but no spec premise to challenge), `S` (smallest full-tier), `M` (default, contained), `L` (substantial), `XL` (large or sensitive). Drives tier, model, effort, and loop caps via `pipeline-policy.ts`. |
| **Delicate** | A boolean flag that promotes a task's effective size to XL, regardless of nominal size. For surfaces where regressions have unbounded blast radius (auth, billing, persistent storage, or — for canon-ai itself — the orchestrator's own routing logic). |
| **Bundle mode** | Multiple task IDs passed to one `canon run` invocation (`canon run id1 id2 ...`). Tasks share a tier, share a review loop, and loop back together on `changes_requested`. |
| **Worktree** | A separate git working tree (and branch) for a task, isolating its edits from the supervising orchestrator's view. Default-on; opt-out is a per-task flag. |
| **Review loop** | Automatic return to `implement` (or `spec`/`spec_review` revision) when a review returns `changes_requested` or `needs_re_review`; capped by the auto-block. |
| **Reroute** | Human-initiated `canon run <id> --reroute`: after the next amendment section (`## Amendment`, then `## Amendment Round N`) is appended to `spec.md`, resets a task that has begun implementation (full tier re-enters at `spec_review`, fast tier at `implement`). |
| **Auto-block** | The orchestrator marks the current phase `blocked`, records an escalation, and stops (`canon watch` reason `auto_block`). Triggers include planning finding a spec problem, a review phase reaching its loop cap (size-aware default, or `MAX_REVIEW_LOOPS` when set), failed pre-flights, implement sessions with no qualifying Affected File changes, agent-session failures, and a Codex usage limit during an unfinished phase. Requires manual intervention to resume. |
| **Provider** | Who holds the pipeline roles: `mixed` (default; Claude Code authors, plans, reviews, and QAs, while Codex CLI reviews specs, implements, and supplies the cold code-review lens), `gemini` (the same role split with Gemini via agy in the Codex roles), `claude` (every role on Claude Code), `codex` (every role on Codex CLI), `agy` (every role on Gemini via agy), or `agy-codex` (agy authors, reviews code, and runs QA, while Codex reviews specs, implements, and supplies the cold lens). Main-checkout `.canon/config.json` `roles` overrides apply live over the pinned preset (including `cold_reviewers` and optional `spec_reviewers`). Set via `CANON_PROVIDER`; pinned per task at creation, changed with `canon task set <id> provider <mixed\|claude\|gemini\|codex\|agy\|agy-codex>`. |
| **Operator** | The human running `canon`, usually through a conversational coding-agent session; the "Human" role in `docs/operator.md`. |
| **Conversational Claude** | The Claude session the human chats with directly. Writes specs, invokes the pipeline, monitors progress. Distinct from pipeline Claude sessions, which the orchestrator spawns for plan / review / QA. |
| **Pipeline Claude** | A Claude session spawned by the orchestrator for a pipeline phase (spec, plan, code_review, qa; also spec_review and implement under the `claude` provider). Does not interact with the human directly. |
| **The canon** | The accumulated rules in `docs/patterns.md`, `docs/decisions.md`, `docs/lessons-learned.md` — the doctrine all agents work under. |

## Primary User Flows

### Flow 1: Adopt canon-ai in a new repo (downstream user)

1. Install the package: `npm install -g canon-ai` (a project-local `-D` install also works; run it as `npx canon`). This pulls in the `canon` CLI plus bundled templates, skills, and orchestrator scripts.
2. Run `canon init` in the target repo. It scaffolds `.canon/` (templates, README, `version`), the canon-owned skills (`.agents/skills/` and `.claude/skills/`), `.claude/agents/spec-review-lens.md`, `.claude/hooks/canon-guard.mjs`, `scripts/docs-refs-check.mjs`, the `.gitignore` runtime block, and the `docs/` stubs with `TODO[canon]` markers.
3. In your coding agent (Claude Code, Codex CLI or Antigravity), run `/canon-init`. The skill grills on project context (stack, domain, delicate surfaces, voice) and fills the scaffolded `docs/` corpus with project-specific content. If you want agent files, generate them separately with the built-in `/init` in Claude Code or Codex.
4. Create the first task: `canon task new <id> <title>`. Write a spec conversationally with Claude (or invoke `/canon-spec`).
5. Run the pipeline: `canon run <id>`.

> Run `canon upgrade` periodically to sync canon-owned files (templates, skills, `.canon/README.md`) to the installed package version. Project-owned overrides in `tasks/_templates/` are preserved.

### Flow 2: Run a task (the standard pipeline lifecycle)

1. **Human + conversational Claude** discuss the problem. Claude grills on shape and decomposition (full tier) or asks clarifying questions (fast tier), then writes `spec.md` in `tasks/<id>/`.
2. **Human reads the spec**, then Claude invokes `canon run <id>`. On full tier, the run stops at the spec gate after spec_review; the human approves and `canon run <id>` is run again (`--full-send` skips the gate). Fast tier has no spec_review, so the human approves before the first run.
3. **Pipeline runs**: spec_review and spec gate (full tier) → plan → implement → code_review → qa, with automatic review loops on `changes_requested` and auto-block on loop-cap hits.
4. **Human reviews `done.md` and decides each untracked follow-up** (file now, write after merge, drop, or fix in this task with `--reroute`), recording the outcome in its Tracked cell before marking the phase done with `canon task phase <id> human_review done` (pending checks in `done.md` must be completed or waived with an `Acknowledged:` line).
5. Open the draft PR with `canon run <id> --pr`; after approval, `canon run <id> --ship` merges it, tears down the worktree and archives the task, then lists post-ship follow-ups to write in the post-ship docs commit and untracked follow-ups to decide. Lessons are distilled into `lessons-learned.md`.

### Flow 3: Recover from a stuck pipeline

1. Pipeline halts (auto-block, agent-session failure, manual Ctrl+C, or unexpected error). For an agent-session failure (the phase is parked `blocked` with the failure in `escalations`), clear the reported cause and skip to step 4. For a Codex usage limit, wait for the reset or add credits or raise the cap or quota, then run the printed command for the whole bundle. These stops require no phase reset.
2. Human inspects `tasks/<id>/status.json` and the latest artifact written. For a plan stop, read the plan's `Spec Problems` and the spec at the printed paths. Choose a printed recovery path for the whole run and skip the manual phase reset in step 3. For an implement change-gate block, check the handoff's Blockers and follow the printed command for a fresh run or for accepting the result.
3. For other stops that need a phase reset, use `canon task phase <id> <phase> pending`. For a review loop-cap block, `canon task reset-spec-review <id>` or `canon task reset-code-review <id>` accepts the predecessor for re-review, archives the prior review and zeroes the loop counters. Lifetime `iterations_total` is preserved. Raise the cap to run the deferred revision, or use a human reroute when the spec needs an amendment after implementation has begun.
4. Re-run `canon run <id>` with any flags printed for the recovery. The orchestrator starts from the current phase.

### Flow 4: Self-improvement (canon-on-canon)

1. canon-ai develops **trunk-based on `main`** — task work accumulates there directly; there are no `dev` or `release/v*` branches.
2. Tasks that modify the orchestrator (`src/orchestrator/`, `pipeline-policy.ts`, templates) branch off `main` and run through canon-ai's own pipeline, with worktree isolation so the supervising orchestrator is shielded from edits to itself mid-run.
3. Trivial tweaks (≤ ~10 lines, no logic change) may still be inline; non-trivial changes go through the full pipeline.
4. A release is cut by landing a version-bump commit on `main` via a short-lived release PR, when there's enough to ship (see `docs/release-process.md`). Releases are cut from `main` via a version-bump commit (tagged `vX.Y.Z`); during accumulation between cuts, `main` is ahead of the published `canon-ai` npm package.

## Tiers, Sizes, and Authorization

(See `src/lib/pipeline-policy.ts` for the authoritative matrix; this is the human-readable summary.)

- **Fast tier**: `XS` non-delicate. Spec+plan in one Claude session. The `spec_review` phase is skipped (human gate replaces it). Uses the XS model/effort cells (Claude light/medium; in mixed mode Codex implementation mini/medium, configurable per size in `.canon/config.json` via `codex.implement_effort`).
- **Full tier**: anything `S`, `M`, `L`, `XL`, or `delicate`. Spec and plan in separate Claude sessions. The spec reviewer runs spec review. In mixed mode Codex implementation uses mini/high at S and M, mini/xhigh at L, and full-model/high at XL/delicate; defaults configurable per size in `.canon/config.json` via `codex.implement_effort`; see `docs/decisions.md` §"Codex models and implement effort in .canon/config.json (2026-11)" for the effort cells and §"Full-model default → GPT-6.2 Sol (2026-11)" for the current full model. Claude moves to Opus (`medium` effort) for M and L, and `high` effort for XL/delicate, on spec, plan, and code review (plus spec review and implementation when Claude holds those roles); QA runs Haiku 5.5/`medium` (see `docs/pipeline-orchestrator.md` §"Claude Model/Effort Matrix"). Gemini uses its own [Gemini matrix](pipeline-orchestrator.md#gemini-settings). In `claude` mode spec review and implementation use the Claude matrix's `spec_review` and `implement` rows.

### `delicate` flag — project-specific domains

Canon's general definition: `delicate: true` is for surfaces where a regression has **unbounded blast radius** — an undetected bug is materially harder to recover from than a normal bug. The list below names the canon-ai-specific surfaces where this applies.

- **Orchestrator phase-routing logic** (`src/orchestrator/types.ts`: `PHASE_ORDER`; `src/orchestrator/main.ts`: `runPhase()`, `checkAndRoute()`). A bug here corrupts every task that runs after the change lands.
- **Auto-commit logic** (`autoCommitCode()`). Wrong files staged, missed handoff entries, or bypassed checks lead to invisible regressions in code review.
- **Validation gates** (`classifyPreflightBlockers()` is the live code_review entry gate; `validateHandoff()` is its test-parity function and must stay in step). A buggy gate either rejects valid work (blocking everyone) or accepts invalid work (silent corruption).
- **Pipeline policy** (`src/lib/pipeline-policy.ts`). Wrong tier, wrong model, wrong loop cap — these affect cost, latency, and reliability for every subsequent task.
- **Status.json schema or parser changes** (`.canon/templates/status.json` + parsers in `src/orchestrator/validation.ts` and `src/orchestrator/state.ts`). A schema break in flight can leave in-progress tasks unrunnable.
- **Worktree machinery** (worktree creation, sync, cleanup). Bugs here corrupt git state in ways that are slow to detect and expensive to recover from.

Adopters of canon-ai add their own project-specific delicate domains to this list (typically: auth, billing, payments, persistent-storage migrations, security-relevant cryptography, regulated-data handling like PHI or PII).

## Free vs Paid

> Not applicable. canon-ai is free and open source (MIT), single-tier, and not commercially distributed. If a future product (e.g., a hosted bootstrap service) ships, this section gets a real entry.

## Business Rules

- **Repo visibility**: canon-ai is a public GitHub repository (`tstraub89/canon-ai`). The `canon-ai` npm package ships from `main`.
- **Branch policy**: canon-ai is **trunk-based** — task work accumulates on `main` between releases, and a release is cut from `main` via a version-bump commit when there's enough to ship (see `docs/release-process.md`). There are no `dev` or `release/v*` branches.
- **Changelog**: `CHANGELOG.md` lives on `main` and ships with the package. Audience is adopters who want to know what changed between versions; contributor-only changes are left out. Format follows Keep a Changelog conventions.
- **License**: MIT (`LICENSE` file at repo root).

## Voice & Tone

canon-ai ships an opinionated communication norm for agents. The shared project overview documents it:

> Communication: lead with the finding, surface real disagreement, and make risks and tradeoffs visible to the human. Tone is project taste; honest signal is canon discipline.

This applies to: spec authorship, code review, handoff writing, QA summaries, and inter-agent communication. **What's not flexible**: agents must surface real disagreement rather than yielding to politeness. The human must hear about risks and tradeoffs rather than getting filtered output. *Tone preference can be adjusted per project; honest signal is canon discipline.*

## Roadmap (Brief)

- **Current state**: canon-ai is an installable npm package with a `canon` CLI (init, doctor, upgrade, update, run, task, watch, stop, completion), bundled Claude Code skills, template overrides via `tasks/_templates/`, and a unit suite run by `npm test`. Development is trunk-based on `main`; releases are cut from `main` (see `docs/release-process.md`). Many canon-on-canon tasks have shipped through the full pipeline (see `tasks/_archive/`). External adopters provide dogfood feedback driving the hardening pass.
- **Near-term**: Continued hardening of the executable/declared canon boundary surfaced by external dogfooding (per `docs/decisions.md` "Declared Canon vs Executable Canon").
- **Future**: Additional agent CLI adapters beyond Claude Code, Codex CLI and Antigravity.

(See `docs/pipeline-orchestrator.md` for orchestrator mechanics.)
