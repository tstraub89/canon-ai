# Architecture Decisions

> Why things are the way they are. Agents: do not re-propose alternatives to settled decisions without strong justification and human approval.

## How to use this doc

Each decision documents a settled architectural choice — what was chosen, why, and the rule that follows. The point is to prevent future agents (and humans) from re-debating questions that are already resolved.

A good decision entry has three sections:

1. **What** was decided (one sentence)
2. **Why** (the reasoning and tradeoffs)
3. **Rule** (what agents should/shouldn't do as a result)

Decisions can be reopened, but only with **strong justification and human approval** — not because an agent prefers a different style. If a decision turns out to be wrong, write a new entry that supersedes it and notes what changed.

> **Scope: only-debatable decisions.** This file does not catalogue every choice in the codebase — only ones where the alternative was genuinely attractive at the time. Settled-by-default choices (TypeScript over JavaScript, npm over a custom resolver, etc.) don't earn entries; they're not worth re-debating.

---

## File-based handoffs between phases (vs. shared in-memory state)

**Decision**: Every cross-phase contract is a file under `tasks/<id>/`. No in-memory state passes between phases. The orchestrator reads files, writes files, and parses files when transitioning phases.

**Why**: The alternative — in-memory state, faster transitions, no parsing — was attractive on speed but lost two critical properties. **(1) Resumability**: a process crash, a CLI timeout, or a deliberate `Ctrl+C` mid-run loses everything. With files, re-running `run-task.ts <id>` from a cold start picks up wherever the filesystem says the task is. **(2) Observability**: humans can read every artifact an agent wrote or saw. Memory leaks no signal across boundaries; files leave a trail. The cost (parsing markdown tables) is acceptable — `parseHandoffFiles()` is ~20 lines.

**Rule**: When adding a new cross-phase contract, add a markdown file to `.canon/templates/` with a documented schema. Don't pass data through stdout, env vars, or in-memory orchestrator state across a phase boundary.

---

## Canon provenance stamp recorded in `status.json`

**Decision**: Every task records a canon provenance stamp in `status.json.canon`, and task artifacts should reference that field rather than duplicating canon metadata in `handoff.md` or elsewhere.

**Why**: Canon's behavior changes with the checkout that's governing the run: templates, routing, and guardrails all move with the canon commit. Without a first-class stamp, the artifacts prove what happened but not which canon snapshot governed it. That makes dogfood analysis, support, and postmortems guesswork. Writing the stamp at task creation and refreshing it before real orchestrator work preserves a durable provenance trail without forcing the handoff to become a second source of truth.

**Rule**: New task-facing provenance should read from `status.json.canon`. The canonical upstream repo slug lives in `CANON_UPSTREAM_REPO` in `src/orchestrator/canon-snapshot.ts`; do not duplicate that value in docs or handoff artifacts unless you're explicitly pointing back to the symbol. `captureCanonSnapshot()` may override the stamped slug at call time from a non-empty `CANON_UPSTREAM_REPO` env var, but the symbol remains the default source of truth.

Installed-package mode identifies canon by `canon_version` rather than a borrowed adopter commit, because no canon commit is recoverable from the published artifact. This does not bake a source SHA into `dist` (the reproducible-dist CI gate prevents that) or read the updater's `.canon` provenance receipt for a canon SHA (the write-time receipt can drift from the executing binary in a global install).

---

## Two distinct agents (Claude + Codex), never reviewing own output

This rule applies to mixed mode; see "Claude-provider review independence (2026-10)" below for the opt-in exception.

**Decision**: Claude is the architect/reviewer/QA. Codex is the implementer/spec-reviewer. Each agent reviews the *other*'s output, never its own.

**Why**: A single agent doing everything is simpler — fewer prompts, fewer model integrations, no inter-agent contracts. But every agent has a blind spot for its own work: the same priors that produced output X tend to validate output X. Cross-review is what catches dropped ACs, scope drift, and subtle correctness bugs that a self-review would rationalize. The two-model split also lets each model do what it's best at — Claude leans architectural and tone-aware, Codex leans implementation-focused — with the spec/review boundary forcing structured handoffs that reduce silent disagreements.

**Rule**: No session reviews its own output. The default mixed preset uses Codex for spec review and Claude for code review. Configured same-backend review boundaries use independent sessions.

---

## Worktree isolation default-on (vs. opt-in)

**Decision**: `.canon/templates/status.json` defaults `worktree: true`. Tasks run in a separate git worktree on a separate branch by default; opt-out is a deliberate per-task flag.

**Why**: The alternative — opt-in worktrees, simpler default — produced a real footgun before this decision: two `run-task.ts` invocations on the same branch corrupted each other's git state. Worktree isolation makes that impossible by giving each task its own working tree. The cost of default-on is one extra directory per task; the cost of default-off is occasional unrecoverable git-state corruption. Asymmetric — default to safety.

**Rule**: New tasks should keep `worktree: true` unless there's a specific reason not to (e.g., the task is canon-on-canon orchestration tweaks where the supervising orchestrator must run in the same checkout). Opting out is a deliberate per-task call, documented in `notes.md`.

---

## Worktree-canonical task state from implement onward

**Decision**: From implement onward, the task worktree is the source of truth for task-scoped state: `tasks/<id>/` artifacts and per-task telemetry rows. REPO_ROOT remains the source of truth for project-level resources and for pre-implement task state before a worktree exists.

**Why**: The previous dual-source model kept REPO_ROOT and the worktree in sync through mirror steps. That created stale parser reads, dirty REPO_ROOT task artifacts during `--ship`, and ambiguous operator guidance about which copy to amend. A single runtime resolver closes that bug class without changing the pre-implement scaffold flow.

**Rule**: Use `taskDirFor()` for general task-state reads and writes; it resolves to the worktree when one exists and REPO_ROOT otherwise. Use `taskDirForRepoRoot()` only for operations that intentionally need REPO_ROOT semantics regardless of worktree state, such as `resolveTaskCwd`, `commitTaskArtifactsToBase`, and the post-teardown archive move in `shipTasks`. Do not reintroduce REPO_ROOT mirrors of task artifacts or telemetry after plan; managed-doc coordination is a separate concern.

---

## Red-first evidence is checked in anchored Stage 1, not pre-flight

**Decision**: Red-first evidence is judged by the anchored code-review lens in Stage 1. No pre-flight or orchestrator code reads the evidence section or `[wrong-premise]` label.

**Why**: The validation-outcome pre-flight is structural, not spec-matching (`docs/pipeline-orchestrator.md`, “The validation-outcome pre-flight is structural, not spec-matching”). Identifying red-first ACs requires reading the spec, so the anchored lens is the right place for this check.

**Rule**: Check the handoff evidence across its baseline section and Iteration subsections for each AC the spec states as a red-first regression test.

---

## Self-Check presence at pre-flight, truth at the anchored lens

**Decision**: The handoff's baseline Self-Check table must contain filled Test integrity, Restatement sweep, and Sibling parity rows. The deterministic pre-flight checks presence and fill only; Self-Check issues are format blockers fixed in the baseline section in place, and consume the existing pre-flight rejection budget. An unescaped literal pipe is not an issue: the row label is fixed, so the gate reads everything after it as evidence. Iteration subsections do not satisfy this gate.

**Why**: Evidence makes the implementer's self-check claims falsifiable. Deterministic checks can require a record without trying to judge its truth or matching prose against the spec.

**Rule**: The anchored lens reads the effective record against the current cumulative diff: for each check, the latest filled row across the baseline and every Iteration subsection wins. Empty or placeholder Iteration rows supersede nothing; superseded rows are history and are not judged. Every updated row covers all branch work. A contradiction is a Stage 1 gap; an omission (such as an unmentioned changed behavioral test) is a Stage 2 `risk/guardrail` finding. Regenerated snapshots and fixture-only edits are exempt from test-integrity evidence. Only when the reviewer's instructions allow carrying test gaps, a contradicted Test integrity row that qualifies as a test gap may be carried; contradicted Restatement sweep and Sibling parity rows still block.

---

## Two-stage code review with Stage 1 as a gate

**Decision**: Code review runs in two stages. Stage 1 verifies spec compliance (validation outcomes, AC coverage, red-first evidence, Self-Check contradictions in the effective record, dropped sections); if Stage 1 fails, Stage 2 (code quality) is skipped entirely and the review sends back to the implementer. Only when the reviewer's instructions allow carrying test gaps, the anchored lens runs Stage 2 after a failed Stage 1, and a round with only test gaps marks Stage 1 Pass.

**Why**: The alternative — one review pass that mixes both — was simpler but produced two failure modes. **(1)** Stage 2 findings written against code that's about to change waste tokens (Codex re-implements; the Stage 2 nits become irrelevant or wrong). **(2)** Reviewers fall into "code quality" mode and miss spec-compliance failures because the code looks fine on its own. Stage 1 as a gate forces the reviewer to assess "does this match the spec?" before "is this well-written?" — a different lens that catches different bugs. The cost (re-running both stages on iteration) is bounded by `MAX_REVIEW_LOOPS`.

**Rule**: Reviewers must complete Stage 1 (the gate) and only proceed to Stage 2 if it passes. Failing Stage 1 means writing the gate findings, marking Stage 2 as "Not run — Stage 1 failed," and sending back. Don't skip Stage 1 for a "quick code-quality look." Only when the reviewer's instructions allow carrying test gaps, the orchestrator asks the anchored lens to run Stage 2 after Stage 1 fails; the foreman alone classifies test problems, because classification depends on checking product behavior and a parser could only check that words are present.

---

## Fast tier (XS non-delicate) skips Codex spec review

**Decision**: Tasks marked `task_size: XS` and not `delicate` skip the Codex spec review phase entirely. The human spec gate replaces it.

**Why**: The alternative — every task gets full spec review — was thorough but expensive. For fast-tier tasks (XS, non-delicate), the human-Claude conversation produces a spec the human directly approves; routing it through a Codex review pass adds latency and cost without catching real issues, because the spec has little-to-no premise worth challenging. Reserving Codex spec review for S/M/L/XL/delicate tasks (where shape concerns and decomposition are real) preserves the cost-quality tradeoff.

**Rule**: Don't add spec_review work to XS non-delicate tasks. If a task feels like it needs spec review, that's a signal to size it S (or set `delicate: true`), not to bypass the tier rule.

---

## XS is the pipeline floor; spec_review is the XS→S dividing line

**Decision**: XS exists for changes where running the pipeline beats inline work, but the spec still has little-to-no premise worth reviewing. S is the first full-tier size.

**Why**: Inline work is for trivial direct edits; Claude implements and asks Codex for review at intervals, with no task, ACs, or plan. XS is for more than a trivial one-file inline change (>1 file, or real logic): it buys the pipeline's cross-review direction, written ACs, a plan, and a real code review while still skipping Codex spec_review. S begins when the spec carries enough logic or risk that Codex challenging the premise earns its keep.

**Rule**: Choose inline below the pipeline, XS for the smallest pipeline-worthy work, and S when spec_review should run.

---

## Full-send mode collapses the spec gate and human_review stop behind one explicit flag

**Decision**: Canon can skip the human spec gate and open a draft PR when the pipeline reaches `human_review`. The explicit `status.json.full_send` mode is enabled by `canon run --full-send` and cleared by `--reroute` or by arming the gate via `canon task set`. Plan problems, review scope problems and other auto-blocks can still stop the run.

**Why**: The alternative was to rely on manual `status.json` edits or to add a separate `canon task new --full-send` creation path. That would have split the mechanism across multiple surfaces and made the opt-in easy to miss. A single file-backed flag keeps the state observable, lets the dispatcher honor it consistently at both human interrupt points, and preserves the existing review chains and PR creation path instead of creating a special pipeline.

**Rule**: When adding a new human-interrupt gate, check whether it should honor `status.json.full_send` by convention. If it should, the router must clear or bypass that gate explicitly in code; don't add a parallel flag or a one-off manual workaround.

---

## Pure routing policy extracted into `pipeline-policy.ts`

**Decision**: Tier detection, sizing, model/effort selection, and loop-cap defaults live in a pure side-effect-free module (`src/lib/pipeline-policy.ts`). The orchestrator passes resolved config in; the policy returns decisions out.

**Why**: Routing logic was originally spread across `run-task.ts` as inline conditionals. The drift was real — multiple `if (size === 'XL' || delicate) ...` checks that diverged subtly over time. Extracting into a pure module gave us **(1)** a single place to change routing, **(2)** table-driven tests in `tests/pipeline-policy.test.ts` covering every cell of the size × phase matrix, and **(3)** a clean boundary between "what does the env say?" (resolved in `src/orchestrator/policy.ts`) and "what should we do?" (decided in `pipeline-policy.ts`). The cost of extraction (one extra import, slightly more ceremony) is paid back the first time a routing rule changes.

**Rule**: Any new routing decision (model choice, effort, tier, loop cap) goes in `pipeline-policy.ts`. Add a row to `pipeline-policy.test.ts`. Do not write inline routing in `src/orchestrator/main.ts` or the phase modules.

---

## Agent CLIs as subprocesses (vs. direct API calls)

**Decision**: The orchestrator drives the `claude` and `codex` CLIs as subprocesses. It does not call Anthropic or OpenAI APIs directly.

**Why**: The alternative — direct API calls — was attractive for control (precise prompts, structured outputs, custom retries). But the CLIs already solve session continuity (`--resume <session-id>`), model selection, credential management, and the streaming UX that humans rely on when watching the pipeline. Reimplementing those layers would be a meaningful chunk of code, with no functional benefit until canon-ai needs something the CLIs can't express. The CLIs also let humans intervene mid-run (Ctrl+C, inspection, manual continuation) using the same tooling they already know.

**Rule**: New agent capabilities go through the CLI surface. If a feature requires direct API access, escalate — that's a real change in dependency shape and deserves its own decision entry.

---

## Versioning and release policy

**Decision**: canon-ai uses SemVer with strict bump-tier definitions; agent authorization scales with bump tier; `CHANGELOG.md` lives on `main` and ships with the published `canon-ai` npm package.

**Why**: SemVer is well-understood and matches user expectations for what to expect from a version bump. Tying agent authorization to bump tier means agents can ship low-risk fixes autonomously while breaking changes always involve a human — the bumps that matter most for adopters are gated. Shipping the changelog with the package gives adopters a single in-tree record of what changed between versions they install.

**Rule**:

- **SemVer interpretation**:
  - **Patch**: bug fixes only, no behavior change beyond fixing the bug.
  - **Minor**: new features (new pipeline phase, new validation gate, new template section, new agent capability) without breaking existing usage.
  - **Major**: breaking changes — anything that requires adopters to update their `.canon/templates/`, their `status.json` schema, their workflow expectations, or any canon-supplied policy in a way that breaks existing tasks mid-flight.
  - **Guidance refinements are patch-eligible**: clarifying, tightening, or adding a rule of thumb / pitfall to *existing* canon-owned guidance surfaces (`docs/*`, skills, prompts, templates) is a patch even though it ships to adopters via `canon upgrade` — it refines guidance rather than adding a capability. A *new template section*, *new managed file*, *new pipeline phase/gate*, or *new agent capability* remains minor. Categorize net-new rules of thumb under `### Added` and edits to existing rules under `### Changed`.
  - **Changed canon-supplied defaults are minor**: changing the default model or reasoning-effort the matrix selects for a phase/size (what adopters get unless they override an env var) is a **minor** behavior change, not a patch — adopters feel it as different cost/latency/quality even though it doesn't break existing tasks. It is human-authorized (minor) and goes under `### Changed`. (A pure prompt-wording refinement that does not change which model/effort runs stays patch.)

- **Agent authorization**:
  - **Patch**: agents may bump the version and commit the changelog edit autonomously.
  - **Minor**: the release/changelog step (for example, via `/canon-changelog`) — **not the QA phase** — proposes the bump tier; QA contributes changelog entry text only. The human reviews before the changelog/version-bump commit lands.
  - **Major**: human-only. If a task introduces a breaking change that the spec didn't flag, raise it during QA before shipping.

- **Changelog audience and scope**:
  - `CHANGELOG.md` lives on `main` and ships with the published `canon-ai` npm package.
  - Audience is adopters who want to know what changed between versions they install or upgrade to. Contributor-only changes (CI, linting, tests, release tooling) are left out.
  - Format follows Keep a Changelog conventions.
  - The repo is public (since the 2026-09 open-source launch); the package is published from `main` and `CHANGELOG.md` ships in the npm package (`package.json` `files`).

- **Release mechanics**: How to actually execute a release (version bump commands, lockfile refresh, tag-and-publish flow, hotfix path, auto-release workflow) lives in [`release-process.md`](release-process.md). That doc is the source of truth for *how*; this entry is the source of truth for *what counts as a bump and who authorizes it*. Notable rule from `release-process.md`: never use `sed` to bump versions in `package.json` or `package-lock.json` — use `npm version --no-git-tag-version` + `npm install --package-lock-only`. The 1.1.3 picocolors lockfile incident was caused by exactly that footgun.

---

## Canon ships zero owned content into adopter agent files

**Decision**: Adopter `AGENTS.md` and `CLAUDE.md` stay fully project-owned. Canon's reusable workflow rules ship through just-in-time prompt templates, Claude Code skills, task templates, and protected docs instead.

**Why**: The rules that pipeline agents need are delivered at the phase or skill that consumes them. Keeping a multi-hundred-line canon-owned block in every adopter agent file duplicates that context, increases session load, and makes local project guidance harder to scan. A recommend-only discovery nudge is enough for fresh sessions to learn that a repo uses canon without canon owning the file.

**Rule**: `AGENTS.md` and `CLAUDE.md` are not members of `CANON_OWNED` or `DELIMITED` in `src/lib/canon-owned.ts`. `canon init` does not create them; `canon upgrade` does not modify them. They come from the built-in `/init` (Claude Code's `/init` → `CLAUDE.md`; Codex's init → `AGENTS.md`), not from canon; canon only detects their presence so it can suggest the discovery nudge or the optional `CLAUDE.md` = `@AGENTS.md` consolidation. Recommend the built-in `/init` for creating agent files, don't describe canon as generating or reading them, and keep canon's bootstrap claims scoped to the `docs/` corpus.

---

## Canon-shipped guidance never names orchestration internals

**Decision**: Canon-managed and shipped guidance must not point adopters at canon orchestration internals — the orchestrator source under `src/orchestrator/**`, canon's CLI source elsewhere under `src/**`, or the per-phase prompt templates within the orchestrator subtree. Adopters customize task templates by copying them into `tasks/_templates/` (which `canon task new` prefers over the canon-shipped `.canon/templates/` defaults, and which `canon upgrade` never overwrites); canon's shipped surfaces otherwise stay decoupled from the implementation machinery adopters do not have. This is the broad principle; enforcement of it is split between a mechanical gate and authoring/review discipline (see Rule).

**Why**: Canon ships into adopter repos through upgradeable guidance surfaces, while the orchestration internals live only in canon's own checkout. If shipped prose points at those internals, adopters get broken references — surfaced when their `docs-refs-check` next runs (canon invokes it at `--pr`/commit time in `src/orchestrator/main.ts`, and in CI for repos that wire it up), not at `canon upgrade` itself — or instructions they cannot follow. Keeping shipped guidance on adopter-facing phases, concepts, and overridable templates preserves the contract without leaking canon's implementation details. The v2.0.0 leak (`adopter-agent-file-redesign`, a shipped skill naming the internal `implement.md` prompt template) is the canonical instance this rule guards against.

**Rule**:

- **The leak gate in `scripts/sync-canon-templates.mjs` mechanically enforces the unambiguous subset** of this principle, and the gate (run via `npm run sync-templates:check`) must pass before shipping canon-managed markdown, skills, or templates. The gate discriminates by path specificity and blocks two reference classes because they are *unambiguously* canon-internal: (1) path refs under the specific two-segment subtree `src/orchestrator/` (including its prompt templates), and (2) bare basenames of internal-only per-phase prompt templates — those under `src/orchestrator/prompts/templates/` that have no `.canon/templates/` or task-artifact counterpart (e.g. `qa.md`, `implement.md`). It deliberately does **not** blanket-block the bare `src/` or `scripts/` roots: those names are ambiguous — adopters have their own source and tooling roots, and shipped guidance legitimately references them as concepts. The specific `src/orchestrator/` prefix is unambiguous in exactly the way the orchestrator's former two-segment subtree was; a blanket top-level-prefix block would false-positive on correct adopter-facing prose.

- **For the ambiguous internals the gate cannot mechanize** — a ref to one of canon's *own* `src/**` files (e.g. `` `src/task/index.ts` ``) inside shipped guidance — the principle is upheld by authoring and code review, not the gate. When authoring or reviewing canon-managed surfaces, treat a specific canon `src/**` file path as a leak and rephrase it to name the adopter-facing concept, phase, or override point instead.

- **Either way, the fix for a flagged or spotted leak is the same**: rephrase to name the phase, adopter-facing concept, or override point — never the internal file path. Strengthening the gate to cover an additional reference class is worthwhile only when that class can be detected without false-positiving on legitimate adopter-facing usage.

---

## Canon prescribes no release model to adopters

**Decision**: Canon's adopter-facing guidance prescribes no specific release model. The `--pr` / `--ship` / `base_branch` mechanics are model-neutral by design. Adopters may use release-branch-per-version, trunk-from-main, tag-from-main, no versioning, or any hybrid — canon supports all of them because `base_branch` is recorded **per task** in `status.json` at creation.

**Why**: The alternative — shipping one concrete model as "the" canon workflow — produced recurring scope creep: prescriptive release-branch language crept back into adopter-facing surfaces multiple times because nothing pinned the stance. The orchestrator has been model-agnostic in code (`getBaseBranch()` in `src/orchestrator/git.ts` reads `base_branch` from `status.json` with no hardcoded `dev`/`release/` assumption) since before v1.0.0; the guidance lagged. Recording the stance as a settled decision is the anti-regression guard.

The per-task `base_branch` also makes hybrid repos first-class: a project that ships one surface via release branches and another straight to `main` can use canon for both — it just records the appropriate `base_branch` when creating each task.

**Rule**: Adopter-facing guidance — the skill files, every `CANON_OWNED` doc (e.g. `docs/pipeline-orchestrator.md`), task templates, prompt templates, and other shipped canon-owned surfaces — must not present any single release model as required or as the canon default. When giving a worked example, label it as one common shape and name the authority pointer (the adopter's own `decisions.md §Versioning and Release Policy` and/or their release doc). Do not re-introduce unconditional release-branch framing in shipped surfaces; if a release-model-specific step is genuinely needed, scope it within a named recipe or a conditional clause.

---

## Model-generation re-baseline (2026-06)

_Generation: Opus 4.8 / Sonnet 4.6 / GPT-5.5._

**Decision**: Re-baseline the review harness and the code_review/implement model+effort tiers for the model generation canon now runs on. Two of its changes still stand: the review lenses are instructed to over-report with severity + confidence labels and the foreman filters (find/filter split); and mixed-mode `implement` XL/delicate defaults to `high` rather than `xhigh` (now configurable; see "Codex models and implement effort in .canon/config.json (2026-11)"). It also moved L `code_review` from Opus to Sonnet 4.6, with XL/delicate staying on Opus; that routing is historical, and the current routing is in `docs/pipeline-orchestrator.md` §"Claude Model/Effort Matrix". Full analysis: [`archive/harness-audit-2026-06.md`](archive/harness-audit-2026-06.md).

**Why**:
- **Find/filter split.** Opus 4.8 and Sonnet 4.6 follow review instructions *literally*. Conservative prompts ("only high-severity," "don't nitpick") now measurably suppress real-bug recall, not just noise (CodeRabbit 100-PR planted-bug study: criticals 35→29, majors 119→81; recovered to parity once conservative language was dropped and filtering moved downstream). Canon's foreman architecture already separates synthesis from finding, so the fix is prompt wording: lenses report everything with severity+confidence; the foreman ranks and filters. The round-3+ tightening rule was likewise reworded to a *synthesis-stage* filter so it no longer instructs the lenses to self-censor.

**Deliberately NOT changed**:
- **Lens count: one anchored Claude lens + two adversarial lenses (cold-Claude, same family; cold-Codex, cross-family).** The near-clone caveat scopes to same-model additions: beyond one anchored reviewer and one same-family adversarial reviewer, added same-model reviewers tend to produce correlated misses, limited recall gain, and more noise. A lens from a different model family is the exception when evidence shows decorrelated blind spots. The archived head-to-head (`docs/archive/canon-opus48-gpt55-report.md`: 173 Codex PR findings, 0 false positives, ~76% off-AC) found Codex and cold-Claude complementary, and the operator's current practice of pre-running `codex review` before PRs confirms Codex repeatedly finds P2s the Claude lenses miss. Do not add another same-model review lens without fresh evidence; cross-family additions are evaluated on their own merits.

---

## `spec_review` M effort raised medium → high (2026-07)

**Decision**: Raise Codex `spec_review` effort for M-sized tasks from `medium` to `high`, matching L. This corrects the 2026-06 re-baseline's audit, which had judged the effort floors adequate before reroute-severity data was analyzed: M's `medium` floor was not adequate.

**Why**: A task-history analysis across canon-ai's own archive and a second production project (galleryplanner), ~145 tasks with code_review iteration data, found:
- Aggregate `code_review.iterations_total` looked worse for M (avg 2.91) than L (avg 2.21) — naively suggesting mini struggles more with M-scope implementation than L-scope.
- Controlling for whether a task hit a mid-implement reroute (`implement.reroute_count > 0`) overturned that read: **non-rerouted** M and L tasks were nearly identical (1.40 vs 1.00 avg rounds) — mini's clean-path implementation quality doesn't degrade going from M to L. The entire size-correlated gap lived in reroute rate and severity, not implement capability.
- Rerouted tasks average ~3.7x more code_review rounds than non-rerouted ones (4.39 vs 1.19) — reroute status, not size, is the dominant cost driver. And M's rerouted tasks were the worst of any size band (avg 5.15, vs. L's 4.83, S's 3.45). This is a correlational read, not a controlled isolation — M and L also differ in loop cap, budget, and QA effort, so `spec_review` effort is the leading **hypothesis** for M's worse reroute severity, not a proven sole cause. It's the one difference that plausibly acts *before* implementation (catching scope gaps pre-reroute) and it lines up with the effort-curve evidence below, which is why it's the lever this decision changes first — not because the other confounds have been ruled out.
- External corroboration: a practitioner study running GPT-5.5-driven Codex across 26 real tasks on an open-source repo found `medium → high` is the single largest quality jump (test-pass 81%→96%, review-pass doubles) for a modest cost increase (+43%), while `high → xhigh` shows diminishing-to-negative returns (test-pass regresses, cost nearly doubles again) — the OpenAI-guidance overthinking pattern, independently reproduced at the `medium`/`high` boundary this change touches.

**Rule**: `spec_review` M runs `mini/high`, like S and L (see "Codex `spec_review` S effort raised medium → high (2026-10)"). At this decision M and L also shared the same `implement` model and effort; that half is historical, since the 2026-11 config entry gives L a higher default. M and L still differ on `MAX_REVIEW_LOOPS` (3 vs. 5). Re-measure M vs. L reroute rate and severity after enough tasks; if they converge, that is evidence (not proof) that `spec_review` effort was the load-bearing difference.

---

## `CLAUDE_BUDGET` becomes phase-aware, not just size-aware (2026-07)

**Decision**: Split `CLAUDE_BUDGET`'s resolution table from a `TaskSize`-only axis into a `ClaudePhase` × `TaskSize` table. `spec`/`plan`/`qa` keep the existing size-tiered values (XS/S $5, M/L $10, XL $20); `code_review` gets its own, higher curve (XS $5, S $10, M $15, L $20, XL $40). (`spec_review` uses the single-pass curve; `implement` has its own curve, see the provider-pin entry.)

**Why**: At adoption, adding the cold-Codex third lens made `code_review` a structurally different and costlier workload than the other three Claude phases: an external diff review, two Claude lenses and a foreman — sometimes including empirical verification (reverting a fix and re-running the project's test suite to confirm a finding actually discriminates). `spec`/`plan`/`qa` are single-pass Claude sessions with no equivalent multi-lens fan-in. A uniform per-size budget can't express that gap: raising it enough to cover `code_review`'s worst case over-provisions the other three phases, where a tight ceiling is a more useful circuit breaker on a genuinely runaway session. Observed on an M-tier adopter task: `code_review` exhausted the just-raised $10 M-tier budget mid-synthesis and needed a manual `CLAUDE_BUDGET=20.00` override to complete a third review iteration.

**Rule**: See the Claude Budget Matrix in `docs/pipeline-orchestrator.md` for the full phase × size table. Only the M `code_review` cell ($15) has direct incident evidence behind it; S ($10), L ($20), and XL ($40) are extrapolations along the same ramp and may need re-tuning once real usage data accumulates — that's a follow-up curve-tuning task, not evidence the phase-aware mechanism itself is wrong. The `CLAUDE_BUDGET` env var itself is unchanged: when set to a non-blank value, it still overrides every phase and size uniformly (empty or whitespace-only counts as unset) — no new per-phase override env var was introduced.

---

## Auto-commit owned by the orchestrator (not the agent)

**Decision**: After Codex's `implement` phase passes validation, the orchestrator (`autoCommitCode()` in `src/orchestrator/main.ts`) parses the handoff Changes table and creates the implement commit. Codex does not run `git commit` itself.

**Why**: The alternative — Codex manages its own commits — produced two failure modes. **(1)** Inconsistent commit messages, untracked files swept in, partial commits left mid-implement. **(2)** No structural guarantee that the commit matches the handoff. Centralizing the commit step in the orchestrator gave us a single chokepoint to enforce: every dirty tracked file must be in the handoff Changes table (an unlisted untracked file is left uncommitted rather than blocking); every handoff file must exist or be already-committed, except gitignored build output and the listing task's own artifacts under `tasks/<id>/`, which the pipeline may rewrite identical to the base. That cross-check is the load-bearing safety property that makes code review meaningful — the reviewer knows the diff and the handoff agree before they start.

**Rule**: Codex must not run `git commit` during implement. The orchestrator owns the commit and may resume the implementer, with a bounded and scope-guarded fix-up, to correct broken references in its own handoff before committing. If `autoCommitCode()`'s constraints feel too tight (e.g., a legitimate change needs files outside the handoff table), the fix is to update the handoff, not to bypass the auto-commit.


---

## Declared Canon vs Executable Canon as a recurring audit lens

**Decision**: When reviewing canon's own changes (its harness, policy, templates, or rule files), the explicit framing is "does the executable behavior match the declared behavior?" Drift between the two — `AGENTS.md` / `CLAUDE.md` / docs promising one rule while `src/orchestrator/`, `src/task/index.ts`, or templates enforce something weaker, different, or stale — is its own bug class and gets called out as such.

**Why**: TokenAnxiety's first dogfood report (discussion #27, 2026-05-10) surfaced multiple findings that all reduced to declared/executable drift, not philosophical objections to canon:
- `code-review.ts` and `plan.ts` reject template-unfilled artifacts; `spec-review.ts` (until commit 27463ce) didn't — the rule was declared uniformly but enforced asymmetrically.
- `human_review: done` can flip true with unresolved `human_pending` validations — the declared "done means done" contract isn't enforced.

These look like separate bugs at the artifact level. They share a generator: rules added to declared canon without a corresponding executable enforcement, or with an enforcement that drifts as the harness evolves. Naming the pattern explicitly lets reviewers ask one question that catches a family of bugs, rather than re-discovering each instance.

**Rule**: When reviewing changes to canon's harness, policy, or rule files, run the declared/executable check explicitly:
1. If a change touches `AGENTS.md` / `CLAUDE.md` / `docs/patterns.md` / `docs/decisions.md` to *add or strengthen* a rule, verify the orchestrator/scripts/templates enforce it — and add the enforcement if not. A new declared rule without an executable counterpart is a half-landed change.
2. If a change touches the executable surface (orchestrator, `src/task/index.ts`, templates) to *weaken or alter* a rule, verify the declared canon still describes the executable behavior — and update the docs/rule files if not.
3. When a real bug surfaces, ask: is this a *one-off failure* (write the fix) or is it a *declared/executable drift* (write the fix AND name the family in the commit message or BACKLOG)? If the latter, look for related drift in adjacent surfaces.

Periodic application: when running an audit on canon (TokenAnxiety-style dogfood, an `architect_review`-shaped pass over the harness, or just a pre-release sweep), explicitly bucket findings as "declared bug," "executable bug," or "drift between the two." The drift bucket is usually the most productive one to mine.


---

## Canon is a quality layer, not an authoring tool

**Decision**: Canon does not compete with AI authoring tools (Cursor, Copilot, Claude Code, Codex, Devin, Aider). Canon's category is the *quality layer for AI coding agents*: a repo-local governance system that turns existing agents' output into spec-bound, independently reviewed, validation-backed, human-shippable work. Authoring-tool features (better code completion, repo search, autonomous PR generation) are explicitly out of scope; quality-layer features (spec authorship discipline, cross-agent review, validation evidence, definition-of-done enforcement) are explicitly in scope.

**Why**: The authoring-tool category is already a knife fight with deeply-resourced incumbents and is collapsing feature boundaries quickly. Canon has no credible structural advantage in raw authoring. The quality/governance category has a real gap that no incumbent owns: review bots (CodeRabbit, Bugbot, Greptile, Cursor Bugbot) live at the PR seam; instruction files (`CLAUDE.md`, `AGENTS.md`, Copilot custom instructions) live at the prompt seam; nobody sits in the full spec→implement→review→QA lifecycle with structured handoffs the way canon does. Canon's two-agent split + cross-review + validation matrix + canon-vs-task distinction is the differentiated surface. External evidence (Stack Overflow 2025 AI survey: 84% using AI, 29% trust; DORA March 2026: time saved on generation moves into verification overhead; Veracode 2025: 45% of AI-generated code samples had risky security flaws) confirms the market pain is real and downstream of authoring tools, not solved by them. Memo #30 (2026-05-10) made the strategic case in detail.

**Qualifier — what the rule does NOT mean**: "Quality layer, not authoring" describes canon's *competitive positioning*, not its full effect surface. Canon's spec phase + grill mode genuinely improves *authoring* quality at the source — by forcing scope alignment and surfacing constraints before implementation — but improving authoring is a byproduct, not the wedge. The positioning rule is: don't market canon against authoring tools, don't scope canon features around competing with authoring tools, and don't accept "but canon also helps authoring" as a reason to expand into authoring territory.

**Rule**: When scoping a new canon feature or evaluating an external request, ask: *does this make AI-authored work more spec-bound, more independently reviewed, more validation-backed, or more human-shippable?* If yes, in scope. If it's about generating better code, suggesting code, completing code, or replacing human authoring — out of scope; refer the user to the appropriate authoring tool. Reopening this decision requires evidence that the quality-layer wedge has failed at validation (pilot programs showing canon does not actually reduce rework on governed tasks), not preference for the broader scope.


---

## Track work in GitHub Issues by shape; keep BACKLOG.md for design-of-record

**Decision** (revised 2026-09-05 at the open-source launch; supersedes the 2026-05 BACKLOG-first rule): new work goes to GitHub Issues on `tstraub89/canon-ai` when it is *issue-shaped* — a bug with a reproduction, a bounded feature with a clear "done", or anything an outside contributor might pick up or follow. `docs/BACKLOG.md` is reserved for *design-of-record*: long-form entries with sequencing dependencies, unresolved design tensions, or cross-references to other entries, the kind a spec-writing session needs cold-loaded from the repo. An entry that has both a design record and a trackable outcome carries a one-line link to its issue so the two do not drift.

**Why**: the original rule was written for a private repo with one developer and no external filers, and it named its own reversal condition ("if canon goes OSS later"). Public visibility changes the trade: issues are how contributors see what is open and how the maintainer signals "wanted" without committing to a design. What the original rule got right still holds — issue bodies compress prose, and pipeline agents read the repo, not GitHub, so design that a spec needs must live in `docs/`. Hence the split by shape rather than a wholesale move.

**Rule**: when framing new work, ask which shape it is. Issue-shaped → open an issue (labels `bug` / `enhancement`), and if a BACKLOG entry already holds the design, link the two. Design-shaped → a BACKLOG entry, with an issue only once there is a concrete deliverable to track. Adopter-filed issues stay as issues regardless. Do not duplicate a full design into an issue body; point at the entry.

---

## Validation runs inside agent phases (supersedes orchestrator-run `runtime_validation`)

**Decision**: Validation execution lives inside agent phases — Codex runs project-specific checks during `implement`; Claude verifies in Stage 1 code review by reading the outcomes table critically and re-running selectively when anything looks off. The orchestrator does not run independent validation checks.

**Why**: The earlier model treated the orchestrator as an independent witness against agents hallucinating Pass results. Two findings collapse that thesis:

1. **Empirical**: agents don't fabricate test execution. The realistic failure modes are:
   - Skipping a check entirely when the spec doesn't crisply require it.
   - Interpreting a real failure as pre-existing/unrelated when it's actually consequential to the task.
   - Summarizing "10 passed, 5 skipped" as "tests pass" without naming the skips.

   All three are spec-clarity and interpretation failures, not execution failures — they don't change based on *who* ran the check. An orchestrator-run smoke still produces output that some agent has to summarize into the handoff outcomes table, and that's where the slip happens. The witness layer was never going to catch these; Stage 1 code review (Claude reading the outcomes table against the diff *and the spec*) is the only layer that does, and that layer is unaffected by the runner. The existing `Fail – unrelated` mechanism (Notes column must contain a specific file reference, assessed by Claude in Stage 1) is the right guardrail for failure-mode #2. A deterministic pre-flight layer was added on top (task `preflight-failure-routing`): a `Fail – unrelated` entry whose cited file is in the task's own branch diff is now rejected before Claude review — the "unrelated" label is invalid for a file the task changed. Entries citing a file genuinely outside the diff still pass to Stage 1 where Claude assesses credibility.

2. **Architectural**: the witness boundary was theater. The conversational Claude session runs canon with broad operator permissions; the orchestrator is a Node.js script in that same shell. There is no security/trust asymmetry between "what the orchestrator runs" and "what Codex runs in its sandbox" — both execute in the operator's terminal. Codex's tighter default sandbox is OpenAI's shipping choice; canon's Codex invocation owns the workspace-write sandbox baseline explicitly in `src/orchestrator/agents/codex.ts`. The model relied on a trust gradient that doesn't exist.

What the orchestrator does uniquely (and these stand): routes between phases and writes `status.json`; computes the diff for `affectedFiles`; spawns agent CLIs with the right session context; auto-commits per the handoff table. None of these require it to also run validation checks.

**Rule**:

1. **Validation execution stays in agent phases.** Codex runs project-specific checks (lint, type-check, unit tests, e2e, staging smoke, anything else) during `implement`. Claude verifies in Stage 1 code review by reading the `## Validation Outcomes` table — if any row looks ambiguous (vague Pass with skipped tests, missing test names, predicate-gated check unexpectedly skipped), Claude re-runs that check in its own session before approving.

2. **Adopters extend validation via project scripts, not via canon-side policy modules.** Real checks live in the project's `package.json` scripts (or equivalent) and run inside Codex's `implement` phase. Canon owns the Codex workspace-write sandbox baseline in the runner; canon does not ship project-local Codex config because Codex CLI does not auto-discover it. Adopters who want personal Codex defaults (sandbox, MCP servers, model preferences) set them in `~/.codex/config.toml` — those apply to all `codex` invocations they run, not just canon's, and canon's runner flags take precedence for canon's invocations.

3. **The orchestrator pre-computes `affectedFiles` and injects it into the implement prompt.** Predicate gating (e.g., "run e2e only if `src/` changed") moves into prompt-shaped logic inside Codex's implement session. The orchestrator already knows the committed-file set; injecting it once eliminates the need for project-side TS predicates to re-derive it.

---

## Cold independent review: cold-Claude + cold-Codex in-pipeline, PR-level Codex backstop retained

**Decision** (updated 2026-06): Canon's independent-adversarial-review direction is a three-input synthesis: anchored Claude, cold-Claude, and cold-Codex. The earlier `codex-code-review-phase` archive is superseded by an in-pipeline cold-Codex lens adopted on fresh human direction.

**Why**: A cold review pass catches lifecycle/state-machine/consistency bugs that spec-anchored code review structurally misses. The archived evidence remains relevant (`tasks/_archive/codex-code-review-phase/evidence-codex-vs-claude.md`: across 173 Codex PR findings, 0 false positives and ~76% sat off-AC), but its "park Codex" conclusion has been overtaken by current dogfood: Codex routinely finds PR P2s missed by the Claude lenses, and the operator now pre-runs `codex review` before opening PRs. This change institutionalizes that manual step inside `code_review`. PR-level Codex review remains on as a belt-and-suspenders backstop.

**Rule**: The cold-Codex lens runs in-pipeline when configured. The PR-level `codex review` remains as a final backstop. The archived `codex-code-review-phase` spec is historical reference, not the active design.

---

## Cold-Codex code-review lens: orchestrator-run, sequential, hard-fail (2026-06)

**Original decision**: During `code_review`, the orchestrator ran a sequential cold-Codex review before the Claude foreman: `codex exec review --json -c model_reasoning_effort=<effort> --base <baseBranch> -m <model>` (current invocation also passes `-c sandbox_mode="read-only"`; see §"Orchestrator-owned code-review lenses (2026-12)") in the active task worktree, where `<model>` and `<effort>` resolve through `getCodexConfig('code_review', tasks)` (see "Cold-Codex lens uses the full model at L and XL/delicate (2026-11)"). The captured `agent_message` text is written verbatim to `tasks/<id>/review-cold-codex.md` and injected into the foreman prompt as the pre-obtained third lens input.

The orchestrator-owned lens decision below supersedes sequential dispatch and specifies the configured lens set. The foreman verifies supplied findings: cold findings are checked against the diff/code, anchored findings are reconciled against spec scope, and a verified cold finding is not dismissed merely for being off-AC.

If the cold-Codex review is unavailable or incomplete, `code_review` parks before the foreman. The stop includes any Codex failure message and gives usage-limit recovery instructions when applicable. There is no new verdict, no `codex_error`, and no graceful two-Claude-lens fallback.

Bundle contract: a bundle shares one branch and one combined diff, so the orchestrator runs each configured lens once per `code_review` invocation. The same captured findings reach every member's foreman prompt/artifact, and failure is atomic across the bundle.

**Why**: Orchestrator-run was chosen over foreman-owned execution because the foreman would need a poller or a new verdict/routing path to hard-fail reliably. The orchestrator already owns Codex subprocess invocation and can halt before synthesis without changing `checkAndRoute()`. Sequential execution is the v1 tradeoff: it adds wall-clock latency, but the run log records `→ cold-codex review (<taskIds>): <n>s` so a later concurrency decision can use real data.

---

## Per-round code-review scope: full vs. delta, with a numbered cold-Codex archive (2026-09)

**Decision**: Each `code_review` round resolves a `full` or `delta` scope. Round 1, effective XL size (including delicate tasks), a missing or unusable previous-round archive, paths outside the previous change set, or more than 400 changed lines force `full`. Otherwise the configured cold lenses review the delta from the previous reviewed SHA. The anchored lens retains access to the full diff and task artifacts. Every configured lens runs each round.

Each successful cold-Codex invocation writes a numbered `tasks/<id>/review-cold-codex-run-N.md` archive with the round, reviewed SHA, scope, base, and reason. The existing `review-cold-codex.md` still holds the latest verbatim findings. Numbering is numeric max+1, independent of round number.

**Supersedes**: The fixed `--base <baseBranch>` clause of the cold-Codex decision above. The hard-fail rule remains in force. The orchestrator-owned lens decision supersedes sequential dispatch.

**Why**: Later-round archive analysis found useful cold-lens catches in the fix diff, while full re-review also generated repeat and out-of-scope findings. Delta scope keeps the fix under three lenses while preserving full review at the higher-risk boundaries.

---

## JIT rule delivery: canon rules injected per phase, not ambient auto-loaded

**Decision**: Canon's operating rules are delivered just-in-time per consuming phase via injected prompt templates (`implement.md`, `qa.md`, `spec-review.md`, etc.), agent charters (`.claude/agents/`), and skills (`.agents/skills/`, mirrored to `.claude/skills/`) — not via ambient auto-load of `AGENTS.md` / `CLAUDE.md` in every pipeline session.

**Why**: Previously, every phase auto-loaded all rules through `AGENTS.md` / `CLAUDE.md`. That meant code-review lenses carried spec-writing guidance they never use, and the implement prompt carried QA rules. Scoping each rule to the specific phase that consumes it shrinks each phase's prompt to its own job and reduces cross-rule attention dilution.

**Rule**: Pipeline-facing operating rules need a surviving JIT home in the consuming phase's prompt, charter, or skill. `AGENTS.md` / `CLAUDE.md` may still exist as operator-facing context and project additions, but they must not be the sole home for a rule required by a pipeline phase. The v2.0.0 vacate removed the canon-block copies.

---

## Guardrail prompts carry an implicit model-strength calibration (2026-07)

**Decision**: A guardrail prompt tuned to push a weaker model to find fault is not neutral once the model behind it gets stronger — the same wording shifts the reviewer's operating point. `spec_review`'s recalibration (this entry's trigger — `recalibrate-spec-review-for-stronger-reviewer`) is the first instance canon has explicitly diagnosed and corrected; treat it as the reference case for peer guardrails.

**Why**: Canon upgraded to the 5.6 Codex generation (`gpt-5.6-luna`/`gpt-5.6-sol`) without re-checking `spec_review`'s "push to find fault" framing, calibrated for an earlier, less literal reviewer. Three tasks in one week (`update-install-root-provenance`, `stable-validation-ids`, `fix-installed-provenance-version`) showed the same convergence failure — a new "blocking" finding manufactured each round on a spec whose shape was already sound, in one case attacking behavior the spec had explicitly placed in Non-Goals and verified unaffected. Vendor guidance for the generation (OpenAI's prompt guidance to state instructions once rather than push; CodeRabbit's benchmark finding the generation higher-recall/lower-precision than its predecessor, achieving precision only through stricter filtering) corroborates the mechanism: a strong, literal model executes a "keep pushing" instruction as intended, which is exactly the failure mode when the instruction is no longer necessary.

**Rule**: Whenever canon's default model generation is bumped for an agent role that carries a guardrail or review-disposition prompt (`spec_review`, `code_review` lenses, the code-review foreman's synthesis instructions, any future reviewer role), re-check that prompt's calibration against the new generation's disposition before assuming the existing wording still fits — don't wait for observed over- or under-firing across multiple tasks to notice. A "push harder" framing, a "silence is failure" framing, or an unbounded scope instruction are the specific patterns to look for; a stronger model executes them literally.

---

## Task quality-log row upserted at the qa → done transition (2026-07)

**Decision**: The task-quality-log fragment row is written by a deterministic upsert inside `taskPhase()`'s qa → done transition, keyed by task id. QA supplies `Spec verdict`, `Human reroute?`, `Dropped ACs`, `Validation gaps`, and `Notes` through the `## Quality Log` section of `done.md`; the remaining cells are derived from task state at write time. No completeness gate or new status field is added, and a log write failure warns without blocking the transition. Task runs never write the three shared logs directly: invocation metrics, quality rows, and QA lessons live in per-task fragments. `--ship` folds them into the shared logs after merge proof and before archiving, then deletes the fragments; fold failures abort before archive-state changes. Existing shared quality rows reconcile with the fragment by header name, preserving the earliest Spec verdict.

**Why**: The former prompt-only append was neither revisited after reroutes nor anchored inside the Log table. Of the judgment-like fields, only `phases.spec_review.iterations_total` and `phases.code_review.iterations_total` have sound monotonic sources in `status.json`. `implement.reroute_count` conflates genuine human-review reroutes with blocked code-review `spec_gap` recovery, while the current spec-review verdict is not necessarily the first verdict the log column represents. Growing the load-bearing status schema for these low-value signals was rejected; the upsert lets later QA passes correct judgments while retaining the earliest recorded spec verdict.

**Rule**: Do not derive `Human reroute?` from a reroute counter or `Spec verdict` from the current `status.json` verdict. Keep the writer at the qa → done transition because agent commands, done.md salvage, evidence advancement, and operator recovery all funnel through `taskPhase()`. The write must remain fail-soft.

---

## Non-interactive Codex runs get a separate headless block (2026-09)

**Decision**: Prompted, non-interactive Codex runs (the `runCodex` path) carry a separate `CODEX_HEADLESS` block instead of extending the shared startup block. The cold-Codex review lens takes no prompt and is unaffected.

**Rule**: `CODEX_HEADLESS` is prepended by `runCodex` only on non-interactive calls and must not move into the shared `CODEX_STARTUP` block, which also reaches `--interactive` sessions. The block tells the agent not to stop for confirmation, and it overrides repository guidance that says to ask or wait for approval: with no one to ask, the agent records the question in the phase artifact and continues only with authorized work. `canon run --interactive` (`-I`) keeps the operator-present prompt. `spec-review.md` stays free of 'push harder' and 'silence is failure' framing (see "Guardrail prompts carry an implicit model-strength calibration (2026-07)"). Non-interactive Gemini runs in `src/orchestrator/agents/agy.ts` reuse `CODEX_HEADLESS` and `LENS_HEADLESS`.

---

## Full-model default → GPT-6.2 Sol (2026-11)

_Generation: gpt-6-luna (mini) / gpt-6.2-sol (full)._

**Decision**: Change the full-model fallback (`CODEX_MODEL_FULL`) from `gpt-6.1-sol` to `gpt-6.2-sol`, triggered by OpenAI's 2026-11 release of GPT-6.2 Astra and Sol. The mini default stays `gpt-6-luna` because the release ships no new Luna. Effort cells, routing, and the override env-var chains are unchanged. *(Effort cells and the model precedence chain superseded by "Codex models and implement effort in .canon/config.json (2026-11)" below.)* This is a canon-supplied default change and a **minor** release item.

**Why**: OpenAI positions GPT-6.2 Sol as the direct successor to GPT-6.1 Sol at the same API price ($2 input, $0.10 cached input, $10 output per 1M tokens), reporting better results with fewer output tokens. Its launch post reports GPT-6.2 Sol within 0.5 points of GPT-6.2 Astra on FrontierCode 2.0 at about one-fifth the cost (both at `max`). GPT-6.2 Astra was rejected for the same reason as GPT-6 Astra: at $8/$40 per 1M tokens its cost does not fit canon's token-discipline thesis. `gpt-6.2-sol` at `max` was probed on Codex CLI 0.170.0 with a fresh `codex exec`, which completed; canon's full-model cells run at `high`. Treat the vendor benchmarks as a hypothesis for canon's longer, tool-heavy sessions.

Two launch-post caveats to watch: the models were more likely to omit obstacles that blocked their work (OpenAI added mitigating instructions in Codex), and they ship with tighter safeguards on higher-risk security work, which may affect the cold-Codex lens's hostile-input hunting at L and XL/delicate.

**Rule**: Roll back with `CODEX_MODEL_FULL=gpt-6.1-sol`. Measure XL/delicate `code_review` rounds, `changes_requested` rates, and reroutes in `docs/task-quality-log.md` against the GPT-6.1 Sol cohort, using this entry's date as the cohort boundary, and check handoffs for missing Blockers.

---

## Claude QA default → Haiku 5.5 (2026-10)

_Generation: Haiku 5.5 / Sonnet 5.5 / Opus 5.5._

**Decision**: The `qa` cell at every size defaults to `claude-haiku-5-5` at `medium` effort. This is a canon-supplied default change and a **minor** release item.

| Phase | XS | S | M | L | XL / delicate |
|---|---|---|---|---|---|
| `spec` | sonnet / medium | sonnet / medium | opus / medium | opus / medium | opus / high |
| `plan` | sonnet / medium | sonnet / medium | opus / medium | opus / medium | opus / high |
| `code_review` | sonnet / medium | sonnet / medium | opus / medium | opus / medium | opus / high |
| `qa` | claude-haiku-5-5 / medium | claude-haiku-5-5 / medium | claude-haiku-5-5 / medium | claude-haiku-5-5 / medium | claude-haiku-5-5 / medium |

**Why**: The operator reports an uncontrolled sample of about 37 Haiku-QA tasks, mostly S/M, across canon-ai and an adopter since about 2026-10-06: no QA phase failures, budget-cap hits, or retries; every completed task got a task-quality-log row; `done.md` summaries were about 75–115 lines, as long as or longer than the Sonnet-era summaries; and one spot-check was accurate and candid about what was unverified. In `docs/pipeline-invocations.md`, 20 canon-ai QA rows use `claude-haiku-5-5`; all are `ok`, took 44–214 seconds, and the first is dated 2026-10-16. This is operator-reported field evidence, not a controlled comparison.

QA gets its own default rather than a third model tier or a changed light-tier fallback. A third model tier would add a second name for the existing `CLAUDE_MODEL_QA` knob, which already covers every size. Keeping QA in the light tier would let `CLAUDE_MODEL_LIGHT` continue overriding it, so adopters pinning a Sonnet light model would not receive the new default. Revisit the separate default if a second Claude cell needs a Haiku-class model. The default uses the full ID `claude-haiku-5-5`, which is the model covered by the field evidence; the floating `haiku` alias could drift to a generation without this entry's evidence.

**Override precedence**: For each Claude cell, the first match wins: phase pin → model-tier variable (tiered cells only) → legacy `CLAUDE_MODEL` → default (`sonnet` light, `opus` strong, `claude-haiku-5-5` QA). Phase pins are `CLAUDE_MODEL_SPEC` and `CLAUDE_MODEL_PLAN` wherever those phases run, `CLAUDE_MODEL_REVIEW` at XS–L, `CLAUDE_MODEL_REVIEW_LARGE` at XL/delicate, and `CLAUDE_MODEL_QA` at every size (plus `CLAUDE_MODEL_SPEC_REVIEW` and `CLAUDE_MODEL_IMPLEMENT`, which apply wherever Claude holds the respective role). For QA, the pin is followed by legacy `CLAUDE_MODEL`, then the Haiku default; `CLAUDE_MODEL_LIGHT` and `CLAUDE_MODEL_STRONG` do not reach QA. Pins replace the model only; effort comes from the matrix and has no environment override.

**Pinned-adopter changes and rollback**: Adopters with `CLAUDE_MODEL_QA` set see no change. With neither `CLAUDE_MODEL_LIGHT` nor `CLAUDE_MODEL` set, QA moves from `sonnet` to Haiku as intended. With only `CLAUDE_MODEL_LIGHT=X`, QA moves from `X` to Haiku so it receives the new default. With both `CLAUDE_MODEL_LIGHT=X` and `CLAUDE_MODEL=Y`, QA moves from `X` to `Y`, because the light variable no longer reaches QA and the legacy fallback precedes the default. With only `CLAUDE_MODEL=Y`, QA remains `Y`. To roll back, set `CLAUDE_MODEL_QA` to the model that adopter previously received on QA: `sonnet` when no model override was set, `X` for a prior `CLAUDE_MODEL_LIGHT=X` case, or `Y` when a prior `CLAUDE_MODEL=Y` determined QA.

**Rule**: Measure this default by the Model column in `docs/pipeline-invocations.md`, not by the entry date, because canon-ai has used Haiku through an operator pin since before this decision. Compare `qa` rows on Sonnet with rows on `claude-haiku-5-5` for Status and Duration, and note whether `done.md` gaps surface at `human_review`. Adopter-side data exists only where an adopter keeps its own invocation log.

---

## Codex `spec_review` S effort raised medium → high (2026-10)

_Generation: gpt-6-luna (mini)._

**Decision**: Raise Codex `spec_review` effort for S-sized tasks from `medium` to `high`, matching M and L. Every size that runs Codex `spec_review` now uses `high`. This is a canon-supplied default change and a **minor** release item.

**Why**: An offline replay ran the current `spec_review` prompt with `gpt-6-luna` at `medium`, `high`, `xhigh`, and `max` against approved specs from canon-ai and one adopter, each in a checkout of its repository as of when the spec was written. Twenty specs were later amended after code review found a gap that a Claude Sonnet labeler judged visible from the spec alone, with high confidence. Fifteen were controls that shipped with no reroute and no requested code-review changes. A Sonnet judge, blind to effort, graded each review. Out of 20 known gaps, the reviewer caught 6 as blocking at `medium`, 8 at `high`, 8 at `xhigh`, and 10 at `max`. On the controls, 5 of 15 reviews were blocked only by invalid findings at both `medium` and `high`, 4 at `xhigh`, and 3 at `max`. Median output was about 2k tokens at `medium`, 4k at `high`, 14k at `xhigh`, and 21k at `max`; median wall time was 29, 50, 143, and 175 seconds. Higher effort did not increase false blocks. `high` is the cheapest step that improves recall, while `xhigh` and `max` cost 3–5× `high`'s output for a small gain.

This is one sample per spec and effort, so differences of two catches are within run-to-run noise. Seven gaps were missed at every effort; most were a second implementation of the changed behavior (a parallel listener, entry path, or component) that the spec did not name. Neither effort nor a Codex prompt probe fixed that miss class: re-running those seven at `high` with a "search for other implementations" instruction caught none. The `/canon-spec-review` factual lens on Haiku caught two of the seven with its existing scope and three with the same instruction added (one sample each), so the sibling-implementation rule lives in that lens and in the spec author's guidance, not in the Codex `spec_review` prompt.

**Rule**: `spec_review` S runs `mini/high`. Restoring `medium` requires installing the previous canon release because effort has no environment override. Do not raise `spec_review` above `high` on this evidence alone; re-run the replay with more samples first.

---

## Model-generation re-baseline (2026-09): Claude defaults → 5.5 generation

_Generation: Opus 5.5 / Sonnet 5.5._

**Decision**: Use a light (`sonnet`) and strong (`opus`) Claude model tier. Effective size selects the column, so `delicate` promotes to XL. The review foreman's lenses inherit its model and effort; budgets, loop caps, and Codex policy are unchanged. This is a minor change to canon-supplied defaults. 
The current Claude model/effort matrix is in `docs/pipeline-orchestrator.md` §"Claude Model/Effort Matrix", and override precedence is in its §"Environment Variables".

**Evidence** (vendor and third-party reports consulted 2026-09-28; full analysis in the rebaseline-claude-matrix-for-5-5 task's spec): Anthropic's Terminal-Bench 4.0 chart places Opus 5.5 high around 64% at $3.88 per attempt versus xhigh around 66% at $7.30, with max lower still. Sonnet 5.5 above medium is a poor cost/quality trade relative to Opus, and its launch guidance recommends lower effort when complementing Opus. CodeRabbit's 13-case hard-bug evaluation found 8/13 bugs with Opus 5.5 at 67% actionable precision versus 6/13 with Sonnet 5.5 at 41%; that supports Sonnet for small tasks and Opus for larger reviews. Artificial Analysis places Opus medium on its cost/intelligence frontier, while low trails medium; Anthropic warns that low effort can skip verification. An analysis of 422 archived canon tasks (tstraub89/canon-ai#68) found that implementation changes the plan's approach only 6% of the time, while plan errors account for roughly 40% of sampled non-hygiene blocking code-review findings. These early-generation data are not a controlled canon evaluation.

**Supersedes**: The Claude model/effort cells set by the 2026-06 re-baseline and the M/L QA-effort split recorded in the 2026-07 `spec_review` M entry (both since removed from this doc; see git history). The current matrix is in `docs/pipeline-orchestrator.md` §"Claude Model/Effort Matrix".

**Pinned-adopter change and rollback**: An adopter pinning `CLAUDE_MODEL_REVIEW=sonnet` or `CLAUDE_MODEL_PLAN=sonnet` now gets `medium` rather than `high` effort on M/L review or plan. This is intentional. Model choices can be restored with tier variables or phase pins. Restoring the old effort cells requires installing the previous canon release. Budget caps remain unchanged, so Opus medium on M/L plan and review may reach the existing cap sooner; `CLAUDE_BUDGET` is the escape hatch. Watch task-quality data after release and revisit the defaults if it contradicts this early evidence.

---

## Claude prompt calibration audit (2026-09)

**Decision (superseded by orchestrator-owned code-review lenses)**: A clean return in a lens charter's empty form remains valid evidence. Historically, the foreman's former quiet-output warning was removed; a return missing or outside the charter format gets one re-spawn. If still missing, the foreman writes `review.md` with no verdict and marks `code_review blocked`. The orchestrator stops for the human, blocks the whole bundle, and never recovers that stop into a verdict. Delegation is bounded to the two prescribed Claude lenses plus one re-spawn of a missing lens; those lenses review directly and spawn no sub-agents.

**Unattended contract**: `CLAUDE_HEADLESS` is prepended only by unattended `runClaude` calls, including resumed, fallback, and retry calls. It must never move into `CLAUDE_STARTUP`, which also reaches interactive sessions. The contract says to finish the phase artifact and command, record ambiguity, stay within the authorized phase, report failed checks honestly, and skip approval-gated actions unless the phase prompt authorizes them.

**Plan-quality follow-up**: A feasibility check now asks planners to verify real call paths, callers, test inputs, predicates, and scope before writing steps. The 422-task observational analysis found that implementation changed a plan's approach in about 6% of tasks, while about 40% of sampled non-hygiene blocking findings traced to a plan prescribing the wrong mechanism, a regression test that could not fail, or a missed caller/file or boundary value. These classifications were not verified against code, and the sample was small. This check rides with the calibration because it edits the same planning prompts; tstraub89/canon-ai#68 tracks the separate plan-review-phase decision.

The `/canon-spec-review` sub-agents now run under one read-only `spec-review-lens` charter, with delegation bounded by its tool list. The lens is coverage-first; synthesis does the filtering.

---

## --pr/--push push canon's own scaffold commits to base (2026-10)

**Decision**: `--pr` and `--push`, including full-send's PR step, are consent to push classifier-proven canon scaffold and telemetry commits to base. They may create a missing `origin/<base>` only when every local-only commit is canon-safe or the range is empty because every commit is already on a live origin branch.

**Why**: Every non-full-send task otherwise needed a manual base push before opening its PR. This reverses the non-goal in `tasks/_archive/full-send-tail-push-and-watch/spec.md`, which treated `--full-send` as the only consent to push scaffold commits to base.

**Rule**: The unchanged classifier and the all-or-nothing rule provide the safety: an operator commit prevents the entire push, and the push uses the checked tip SHA. Repos whose main accepts only PRs should use a pushable feature or integration branch as the task's base, or rely on `--allow-divergent-base` and the PR merge. That override tolerates a rejected scaffold push to an existing base; it cannot bypass a missing remote base. `--ship` makes no separate scaffold push. Merged-state cleanup with a live worktree admits an ahead-only base when the local-only commits are canon scaffold or telemetry commits and the local tip preserves the shipped task folders. The archive push publishes those commits.

## `--ship` merge method is repo config, squash by default (2026-11)

**Decision**: `ship.merge_method` in [.canon/config.json](../.canon/config.json) selects `squash`, `rebase`, or `merge` for `--ship`; an absent setting means `squash`. The method is repository-level config, not a `canon run` flag.

**Why**: No decision selected squash; it carried over from the 2026-05-07 extraction. One repository has one merge convention, and a repository that allows several methods leaves automatic detection ambiguous. Explicit config makes `--ship` behavior readable from the repository, and the method does not vary per run.

## Human reroute once implementation has begun (2026-10)

**Decision**: `--reroute` admits every named task at `code_review`, `qa`, or `human_review` (any status or verdict), or at `implement` when implement is `in_progress` or `blocked`, code_review is `blocked`, or either code_review current-loop counter is positive. The review-round count reads `iterations_current_loop`, falling back to legacy `iterations` when the current-loop field is absent or null; pre-flight rejections read `preflight_rejections_current_loop`. Missing, non-numeric, or non-positive counts provide no activity evidence. A single implement `pending` task with no blocked code review and no current-loop activity remains excluded, as do `spec`, `spec_review`, `plan`, and `complete`. In a bundle, a sibling at implement `pending` with code_review `pending` and zero activity is admitted alongside a task that qualifies when both record the same non-empty task branch.

**Why**: This reverses the “No reroute from implement” Non-Goal of `relax-reroute-gate-post-implement`. Its workaround hand-marked implement done, faking phase history into the same half-written state it sought to avoid. The review loop after `changes_requested` and the loop-cap auto-block also rest at implement entry, where implementation has already happened. `guardConcurrentRun()` already prevents rerouting a live run. Reroute leaves uncommitted source edits intact; prompts must cover unfinished original and earlier-amendment work alongside the newest amendment and account for dirty files in the handoff.

**Rule**: One shared predicate governs admission and the spec-gate recovery note. Every named task must qualify, or be a same-branch pending sibling of one that does; keep the narrower spec_gap exemption unchanged; a mixed spec_gap/implement-entry bundle requires amendments for every task. A reroute must also name every unfinished task that records a named task's branch; a partial shared-branch reroute is refused before any state changes, because the downstream handoff and Affected Files checks would fail after a full round. Reroute adds no git operations or persisted entry-phase field.

Writing a review-loop marker on an approved sibling was declined because it would change loop-counter semantics; admitting a sibling without shared-branch evidence was declined because an unstarted task could ride along.

## Phases route by role through agent backends (2026-10)

Provider selection and session safety are extended by "Per-task provider pins and backend-tagged sessions (2026-10)" below.

**Decision**: Pipeline phases invoke roles through the backend interface (the six presets and main-checkout overrides are documented in `docs/pipeline-orchestrator.md` §"Provider Selection"). Spec and plan share author but retain separate model pins. Cross-model review and each runner's argv, budgets and failure semantics are unchanged.

**Sessions**: spec, spec_review, implement and code_review persist author, spec_reviewer, implementer and reviewer respectively. Plan and QA remain one-offs. Role keys take precedence over legacy read fallbacks; writes use only role keys with a parallel `session_backends` backend tag, and clears remove both keys and the tag. Phase agent fields record the backend that ran rather than driving routing. In-flight task files need no bulk migration.


## Claude-provider review independence (2026-10)

**What**: The opt-in `claude` provider uses separate Claude sessions for spec authorship, spec review, implementation, and code review. Its foreman synthesizes anchored and spec-blind cold-Claude lenses. The default `mixed` preset uses two backends.

**Why**: Operators with only Claude Code, or exhausted Codex quota, need an explicit way to finish a task. Separate sessions and spec-blind lenses offer independence of context, but do not provide a second model family's perspective. This is weaker review independence than mixed mode.

**Rule**: Choose role holders from different backends for cross-family review. Same-backend review uses separate sessions and the configured cold lenses stay spec-blind. No automatic quota fallback changes the provider.

## Provider-scoped orchestrator cold lens (2026-10)

**What**: The effective `RoleConfig` selects one anchored lens on the reviewer’s backend and an ordered list of spec-blind cold lenses. The list can be empty.

**Why**: Retaining the numbered record supports delta scope on the next round; the neutral record reuses the archive's header format under a lens-neutral filename.

**Rule**: A configured Codex cold lens supplies the numbered archive. Other rounds write the neutral numbered record. Canon removes stale unnumbered findings for unconfigured backends. Scope lookup checks both record families, and disagreement on the previous reviewed SHA forces a full review.

## Per-task provider pins and backend-tagged sessions (2026-10)

**What**: `CANON_PROVIDER` selects `mixed` (default), `claude`, `gemini`, `codex`, `agy` or `agy-codex` for new tasks. `status.json.provider` keeps the preset pin, with mixed as the fallback for old tasks. Each run overlays main-checkout `roles` on the preset, checks that a bundle shares one pin, and uses those roles throughout. Plain `--ship` skips role resolution. `canon task set <id> provider <preset>` sets the pin and clears sessions incompatible with the resulting roles.

**Why**: A session id belongs to the backend that created it. A provider switch must not resume a Codex id through Claude, and an environment change must not silently reroute an existing task. This replaced the routing foundation's earlier precondition that provider pinning land before role assignments changed.

**Rule**: Every stored role session has a backend tag in `session_backends`; clears remove the role key, legacy key and tag. Untagged role and legacy sessions are attributed to the mixed assignment. Validate compatibility at slot use, warning and clearing mismatches before starting fresh. Claude implement and spec review failures retain a yielded Claude session ID when parked. A Codex usage-limit stop retains the interrupted implement or spec review session. A fresh implement call that reaches the limit without yielding an ID clears any older implementer session. Headless re-runs resume unfinished work from the stored session. Interactive Codex opens a fresh session in the same checkout. Revision and reroute prompts take precedence. Cold reviews use one-off sessions. Claude implementation budgets are provisional ($10/$15/$25/$40/$60); `CLAUDE_BUDGET` overrides all Claude phases, including spec_review and implement. Calibrate the curve against subsequent invocation metrics.

## Guard hooks: canon-managed script, recommend-only registration (2026-11)

**What**: Canon ships `.claude/hooks/canon-guard.mjs` as a canon-managed file installed by `canon init` and refreshed by `canon upgrade`. When registered with a supported harness, its `PreToolUse` hook redirects three bypasses: direct task `status.json` writes to `canon task` commands or the human; piped `canon run` / `canon watch` and run-log polling to `canon watch`; and every `gh pr merge` of a `task/*` PR (any strategy) to `canon run <id> --ship`, which merges with the configured `ship.merge_method`. Registration is recommended through the canon-ai README and `canon doctor` for Claude Code, Codex CLI and Antigravity; `canon upgrade` and `/canon-init` remain Claude-only. Canon never writes `.claude/settings.json`, `settings.local.json`, `<project>/.codex/hooks.json` or `<project>/.agents/hooks.json`.

**Why**: Prose rules were repeatedly bypassed. A deny at the tool boundary with the next command in the reason is a cheap, deterministic redirect. This does not change the decision that canon ships zero owned content inside adopter `AGENTS.md` or `CLAUDE.md`: the hook is a canon-owned file under `.claude/hooks/`, while settings remain adopter-owned and registration stays opt-in. An agent-usable override was rejected because it could not apply consistently to Edit/Write tools and would train agents to prefix the bypass.

**Rule**: Claude Code covers Bash, Edit, Write and MultiEdit; Codex CLI covers Bash only, not `apply_patch`; Antigravity covers `run_command`, `write_file` and `edit_file`, with the file-tool hook payload not verified live. A Windows session using Claude Code's PowerShell tool gets only the Edit/Write/MultiEdit task-status rule. The hook fails open on malformed input, missing fields, failed lookups, timeouts, or internal errors. Treat it as a guardrail against habit, not a security boundary. Canon does not create, merge, or modify adopter settings in `init`, `upgrade`, or `doctor`; `/canon-init` may merge the snippet only after the owner consents.

## Judgment calls are listed in the spec; spec_review blocks on an unlisted one (2026-11)

**What**: Specs carry a `## Judgment Calls` section after `## Decision`, one row per call with the chosen option, the strongest alternative, the reason, and who decided (`Human` or `Author`). A judgment call is a choice between two or more defensible options where the choice changes behavior or scope; a choice a project doc already settles is not one. `spec_review` raises a **Blocking** finding for a call the spec makes but does not list, and only when the reviewer can name the call, an unrecorded defensible alternative, and the AC or behavior that would differ. QA copies the `Author` rows into `done.md` (every task) and the PR body (single tasks).

**Why**: An audit of 30 archived S/M/L specs, across canon-ai and one adopter, found that every spec made judgment calls (median 5–7). `## Decision` stated each chosen option as plain behavior and scattered any rejected alternatives across other sections. Most calls contested later were ones the spec made silently. Separately, a published study found people adopt an agent's lean on two-sided calls about 86% of the time when the agent argues only its own side. Listing the calls makes the author enumerate them and shows the human which calls were the agent's. Blocking was chosen over a nit because `approved_with_nits` sends nits to plan, which may not edit the spec, so the row would never be written. This is the one new Blocking category since the guardrail-prompt recalibration above. The three-part bar, the rule that a missing section alone is not a finding, and the unchanged silence default keep it from rewarding manufactured findings. Rejected: folding alternatives into `## Decision` (that section's behavior framing anchors the ACs); tooling enforcement (adopters who override the spec template would not have the section).

**Rule**: Do not downgrade the check, add a tooling gate for the section, or extend it to amendment-only review without evidence. That evidence comes from two signals over the next ~10 S+ tasks:
- **Cost:** `spec_review` `iterations_total`. The baseline over the 15 most recently archived S+ tasks before this change is mean 2.3, median 1.
- **Benefit:** the `spec-gap` and `unrequested-change` lines in each `done.md` `## Root Cause` section.

If iterations rise and those lines don't fall, remove the spec_review check and keep the rule as author-side guidance only. Bulk approval of a spec does not confirm its `Author` rows. For choices the spec leaves to the planner, see “Plan stops the run when the spec can’t work” below.

---

## Plan stops the run when the spec can’t work

Separate planning sessions check the spec against the code. A concrete conflict, a required change outside Affected Files, or a known wrong result parks the bundle at `plan` unless a `Human` judgment call already accepts the result. The planner cites evidence, writes the full plan and records `Spec Problems`. Canon also uses that section after a clean session or with plan marked `done`, so skipped bookkeeping cannot advance a plan that reports a known failure.

The stop depends on the predicted outcome. A planner may call a concrete failure a gap or a risk. Keep the evidence requirement and use the rate of avoidable stops to judge whether the prompt needs a narrower rule.

This failure stop applies under full-send. After an edit, a plain run replans using the current spec or amendment. A behavior or scope change on the first pass can go back through spec review with `canon task reset-spec-review <id>`. On a reroute, planning retries the same round. A human may accept a complete plan using the printed phase commands.

Choices the spec left open go in the plan’s Judgment Calls. QA includes those calls alongside the spec’s `Author` rows. Fast-tier combined authoring follows its existing workflow.

---

## Cold-Codex lens uses the full model at L and XL/delicate (2026-11)

**Decision**: In mixed mode, the cold-Codex `code_review` cells use the mini model at XS/S/M and the full model at L and XL/delicate, with `high` effort everywhere. Effective-size promotion applies: every delicate task resolves to XL, and a bundle containing an L, XL, or delicate member runs its single cold review on the full model. `CODEX_MODEL_FULL` (or deprecated fallback `CODEX_MODEL_DELICATE`) now also steers the lens at L/XL; `CODEX_MODEL_MINI` (or `CODEX_MODEL_DEFAULT`) steers it at XS–M. It replaces the earlier policy that pinned the lens to the mini model at `high` effort at every size, including XL/delicate; the rest of §"Cold-Codex code-review lens: orchestrator-run, sequential, hard-fail (2026-06)" still applies. The lens still takes no prompt; hard failure before synthesis, one review per bundle, and verbatim findings remain unchanged (sequential dispatch was superseded by §"Orchestrator-owned code-review lenses (2026-12)"). No `spec_review` or `implement` cell changes.

**Why**: The 2026-11-03 analysis found post-PR defect-fix rates rising with size: in a private adopter project (384 task PRs), XS 16%, S 40%, M 49%, L 68%; in canon-ai (39 task PRs), S 57%, M 78%. Roughly 80% of those defects were caught by the PR-level Codex bot after the in-pipeline lens passed. The archived cold-lens finding rate also fell from ~36% before 5.6 to ~14% on 5.6-mini and ~10% on Luna, tracking the move to the mini tier rather than a model generation.

Replaying canon-ai PR #120 (delicate M) at its PR-open head with the same cold-lens invocation on `gpt-6.1-sol` at `high` recovered both P1s later found by the PR bot, with reproductions; the mini run reported no actionable regressions. A second replay, canon-ai PR #88, recovered none of the bot's roughly six hostile-input findings on either model. The evidence supports git/state reasoning more than adversarial-input hunting. The size gradient alone does not prove a model-tier effect: larger diffs contain more defects. The causal evidence is one positive and one null replay, and the positive replay was delicate. Extending to non-delicate L rests on its high leak rate and small share of tasks. This is a bounded bet to re-measure, not a settled improvement. M is common, so its cost requires stronger evidence before promotion. A separate 23-task classification found the same reviewer-catchable spec-problem rate (1.9 per task) on full-model XL/delicate specs and mini-model L specs, so `spec_review` L is unchanged. `high` keeps the replay's effort; full-model `xhigh` costs about 1.5–2× as much for diminishing returns.

**Rule**: Install the previous canon release to restore the old cold-lens cells; no per-phase Codex model override exists. Re-measure the cold-lens finding rate and post-PR defect-fix rate on L and delicate tasks after release, including unique accepted catches and whether M should follow, as tracked in `docs/BACKLOG.md`. Nominal-size review-loop caps still apply: up to five full-model cold reviews for L/XL, and up to three for delicate XS/S/M (a hard-fail retry can re-run the lens outside the cap). Any before/after `code_review` comparison for non-delicate L tasks should cut its cohort at the 2026-11 cold-lens model change, because the cold-lens model also changed for L tasks. Claude provider mode is unchanged and runs no cold-Codex lens.

## Follow-ups are a parseable done.md table, decided at human review (2026-11)

**Decision**: QA writes a parseable `## Follow-ups` table in `done.md`, or `None.`, and the QA gate requires it. The operator session brings each untracked item to the human at `human_review` before `--pr` and records the outcome in the Tracked cell. Items marked `post-ship` are written on base in the operator's post-ship docs commit and listed by `--ship`. Canon itself never prompts or files follow-ups.

**Why**: `--ship` commonly runs non-interactively, so a ship-time prompt would usually have no human to answer it. Human review already has the operator and human present. Filing conventions vary by adopter, so canon cannot choose where or how to create tracking records; it only records decisions and lists the remaining work.

## Rerouted QA rewrites done.md; earlier content is not carried forward (2026-11)

**Decision**: A rerouted task runs the same QA prompt as the first pass, and QA rewrites `done.md` from the current spec, handoff, and review. The prompt does not tell QA to carry forward anything from the earlier `done.md`, including `Acknowledged:` waivers.

**Why**: The spec, handoff, plan, and review keep the task's full history across reroutes, so a fresh rewrite is complete, and patching the old text would leave stale claims behind. Carrying waivers forward is unsafe: the `human_review` gate accepts any `Acknowledged:` line as a waiver for every `human_pending` check, so an old waiver would silently pass checks the reroute added. Losing a waiver fails safe, because the gate blocks and lists the pending checks. QA also cannot reliably tell which done.md text a human added, and its own earlier Open Questions are usually raised again from the same sources.

**Rule**: Do not add carry-forward or Edit-in-place instructions for `done.md` to the QA prompt. If a lost waiver becomes a real problem, first change the gate so each waiver matches the check it names, and only then consider carrying waivers forward.


---

## Codex models and implement effort in .canon/config.json (2026-11)

**Decision**: Add optional `codex.models.mini`, `codex.models.full`, and `codex.implement_effort.{XS,S,M,L,XL}` to the adopter-owned `.canon/config.json`. Partial maps fall back key by key. Lower implement defaults to XS medium, S high, M high, L xhigh; XL/delicate stays full/high. This is a **minor** release change. Other Codex and Claude effort cells are unchanged.

Model precedence is `CODEX_MODEL_MINI` → deprecated `CODEX_MODEL_DEFAULT` → config mini → `gpt-6-luna`, and `CODEX_MODEL_FULL` → deprecated `CODEX_MODEL_DELICATE` → config full → `gpt-6.2-sol`. Implement effort uses config size → built-in cell, with XL governing delicate tasks. Retired effort env vars stay ignored. Only the main checkout's file is read, committed or not, at startup and each Codex resolution. Worktree copies are neither validated nor applied. Non-worktree tasks can change their own settings. Plain `--ship` skips Codex reading and validation because it spawns no agent. Startup and doctor validate it when the effective roles include Codex or exclude agy. Only Codex applies it. The mini model covers XS/S author phases and all QA sizes. The full model covers M/L/XL author phases. Spec and plan use medium effort through L and high for XL/delicate.

**Why**: A 2026-11-18 re-measurement across canon-ai and one adopter compared non-delicate tasks whose implement runs all used `gpt-6-luna`, before (<3.15) versus after (≥3.15):

| Size | n before/after | Median total agent time per task | Mean code_review rounds | Tasks rerouted |
|---|---|---|---|---|
| XS | 31 / 26 | 8.8 → 18.9 min (permutation p≈0) | 1.52 → 1.19 | 16% → 8% |
| S | 48 / 35 | 19.9 → 44.5 min (p≈0) | 2.00 → 1.51 (p≈0.08) | 31% → 31% |
| M | 29 / 19 | 61 → 100 min (p≈0.1) | 3.00 → 2.79 | 31% → 37% |
| L | 8 / 18 | not measurable: 13 of 18 after-tasks are one sliced refactor batch | — | — |

Median time outside implementation did not move (XS 2.6 → 2.8 min, S 8.1 → 8.6 min), so fewer review rounds did not offset the slower implementation. The evidence is significant at XS/S only. The M and L defaults are judgment, not a measured result.

**Rule**: Roll back effort by editing `codex.implement_effort`, and measure using the Effort telemetry column on each invocation, rather than inferring effort from canon version. Session rows record resolved effort, rejected pre-spawn values are retained when recorded, and Claude sub-agent rows use `-` because canon passes no effort. Upgrade refreshes only the header; historical rows stay byte-identical and their blank Effort means unknown. Rows can be folded before upgrade even if they have more cells than the shared header. A malformed main-checkout edit stops the next Codex invocation; Claude, size and loop-cap lookups remain unaffected. Efforts are checked against the model-agnostic allowed set, not per-model support.

## Gemini provider via Antigravity CLI (2026-12)

**Decision.** `gemini` assigns spec review, implementation and the orchestrator's cold code-review lens to Gemini via `agy`. Claude authors, plans, reviews code and runs QA. Gemini follows mixed routing, session compatibility and recovery. Its implementer and retry prompts assign commits to the orchestrator and failures name agy sign-in and model availability. `agy` uses Gemini for all roles. `agy-codex` assigns Gemini to author, reviewer and QA and assigns Codex to spec review, implementation and the cold lens. Canon reads the `agy` section whenever Gemini holds any role. Doctor checks only reachable Gemini phases.

**Model and permission policy.** The Gemini matrix mirrors the built-in Codex cells except L implementation, which runs at `high` instead of `xhigh`. Google recommends `high` for complex coding, and third-party per-level results put Helium `high` at 58.1% on Terminal-Bench 4.1 against 61.6% at `xhigh`, for about 60% of the cost and time. This rests on published benchmarks, not canon task measurements. Light defaults to `gemini-helium` (it replaced `gemini-4-hydrogen` in 2026-12, when Google released Helium as its successor) and strong to `gemini-4-neon`. Overrides must be `gemini-` families. `AGY_MODEL_LIGHT` and `AGY_MODEL_STRONG` take precedence over `agy.models.light` and `agy.models.strong` from the main checkout. Headless runs pin the model, `--dangerously-skip-permissions` and `--mode accept-edits`. All other saved agy settings (sandbox, agent, MCP servers, plugins and deny rules) are operator-owned. Deny rules must allow canon, git and validation commands. There is no enforced sandbox and cold review is read-only by prompt only. Interactive runs inherit saved permission and mode settings. Verify the displayed model because agy can fall back. Doctor checks the catalog. Sign in once through an interactive `agy` session.

**Completion and review scope.** Headless success requires exit 0 and a `SUCCESS` result. Cold review also requires a nonempty response. Failure parks code review before the foreman starts. The agy cold prompt uses the merge-base SHA or prior reviewed SHA as its start. If Gemini is the reviewer or a cold lens, canon pins HEAD and checks it again after the lenses settle. The Codex cold lens still reads the live checkout, so the endpoint check allows a move away and back during a lens call. The foreman full range keeps the base branch on the left, so a base advance incorporating task commits can change it. Lenses can still read live files for context. The numbered Codex archive or neutral round record stores scope. agy findings files contain verbatim output and are excluded from scope lookup.

## Carry test-only code review findings to QA (2026-12)

**Decision**: `code_review.test_findings` is an opt-in setting with `block` as the default and `carry` as the alternative. Carry only test gaps that require test-only edits and whose product behavior the foreman confirms from product code with a citation. The foreman records carried gaps for QA follow-ups. Any delicate task keeps the entire run strict, including a bundle with one delicate member.

**Evidence**: One adopter measured 45 tasks from December 2026: among 62 changes-requested rounds on non-delicate tasks, 10 had only test findings, costing about 2.5 hours of agent time. None of those re-reviews found an existing product bug; one test-fix pass introduced a product bug. The sample is small, so this remains opt-in.

**Blocking cases**: A required check failed, was skipped or cannot pass; product behavior is wrong or cannot be confirmed; required red-first evidence is missing or invalid; an existing test was removed, skipped or loosened without spec authorization; a Restatement sweep or Sibling parity row is contradicted by the diff; the deliverable is tests or test tooling alone; or an out-of-scope file must be reverted. If any code-bug or spec-gap exists in a run, carry nothing in that run. The setting is read from the main checkout at startup and each review round in every provider; plain `--ship` skips it.

**Why the foreman classifies**: Whether a test problem is test-only depends on product behavior, which requires code judgment. A parser could only check that the words are present. The anchored lens runs Stage 2 after a failed Stage 1 when the orchestrator's anchored prompt enables carry mode, so product code still receives its full review.

## Orchestrator-owned code-review lenses (2026-12)

**Decision**: The orchestrator launches a fresh anchored lens on the code reviewer’s backend and any configured cold lenses concurrently. The anchored and cold-Claude returns are validated and retried once for an empty or invalid result after exit 0. Lens failures park after the other lenses settle. Claude lenses deny direct edits through `--disallowedTools Edit,Write,NotebookEdit` and use prompt restrictions for Bash. Codex lenses run in a read-only sandbox. Gemini lenses use read-only prompt instructions.

**Synthesis and recovery**: The foreman gets the validated findings inline or reads the persisted returns when they exceed the argument budget. Claude can start fresh with the full prompt on a resume miss. A non-zero Codex or Gemini foreman exit with incomplete bookkeeping parks the bundle and drops the stored reviewer session. A foreman that explicitly marks code review blocked keeps the stopped-review reset path, even if its process subsequently fails. The next run starts the foreman fresh. A non-zero bookkeeping retry parks the same way. Bookkeeping-only retries always require the original review session.

### Multi-slot spec-review lenses (2026-12)

**Decision:** `roles.spec_reviewers` defaults to an empty list. Any non-empty list runs fresh, read-only headless lenses, followed by the `spec_reviewer` synthesis foreman. This reuses the code-review lens contract without adding cost for adopters who do not opt in. Lens session IDs are never retained; prompt-budget measurements include backend-added role prefixes, and interactive mode applies to the foreman only.
