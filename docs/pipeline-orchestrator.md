# Pipeline Orchestrator — Reference

Reference for driving canon's pipeline: CLI surface, flags, task-management subcommands, pipeline tiers, the model/effort matrix, environment variables, worktree mechanics, session resumption, auto-block thresholds, and recovery patterns. Read on demand when you need to know which flag to use, why canon picked a particular model, or how to recover from a stuck phase.

For **command patterns and snag-recovery flows**, see the `/canon-pipeline` skill at `.agents/skills/canon-pipeline/SKILL.md` (installed by `canon init`; `.claude/skills/canon-pipeline/SKILL.md` is its Claude Code mirror). For **adversarial pre-pipeline spec review**, strongly recommended for any spec with logic to vet, see `/canon-spec-review`.

Canon's phase prompts, skills, and templates deliver reusable roles, implementation rules, validation, git, and release guidance just in time. This file is the source of truth for *how to operate the pipeline*.

## Operator

The operator is the human running canon, usually through a conversational Claude session, which writes specs for fast-tier tasks, invokes `canon run`, monitors pipeline progress, and helps decide next moves.

An operator drives canon through a conversational coding agent or a shell. Each pipeline phase runs in an independent session on its configured backend. Pipeline agents never invoke the pipeline themselves.

Regardless of which agent or shell drives canon, keep operator coordination separate from pipeline-phase sessions so cross-review independence stays intact.

Use the shell or a conversational coding agent to drive canon. The pipeline's provider preset and role settings select the agent for each phase.

## Monitoring detached runs

A full-auto `canon run` **auto-detaches** whenever stdout is not a TTY — always true inside Claude Code's Bash tool, CI, and piped invocations. The parent prints a PID + log path and exits in ~1s; the real pipeline runs on in a separate process group so it survives harness pgroup-kills on session resume. Use `canon watch` to re-attach. One-shot and stepped modes stay in the foreground regardless of TTY: `--step`, `--expect`, `--push`, `--pr`, and `--ship` all run synchronously (a foreground `--step` runs a full LLM phase before returning — no `canon watch` needed). Bare `--reroute` auto-detaches like a plain `canon run`; monitor it with `canon watch`. `CANON_NO_DETACH=1` suppresses detaching entirely.

### `canon watch <id>`

A read-only blocking observer. Attaches to an already-running orchestrator, streams phase transitions to stderr, and exits when the run goes idle.

`canon watch --help` prints usage to stdout and exits 0 with no summary line; the summary-line contract covers watching, not help.

```bash
# Normal two-step (Bash tool or headless):
canon run <id>
canon watch <id>
```

**Exit codes:**

| Code | Meaning |
|---|---|
| `0` | Healthy stop — checkpoint (`human_review`), complete, or `--step` step-done (reported only when no crash evidence exists; a pending full-send tail remains live until it stops) |
| `2` | Bad usage, nothing to watch, unreadable state, ambiguous pid disagreement, or launch-window timeout |
| `3` | Auto-block |
| `4` | Crash — orchestrator died, or the run log's last exit marker is non-zero and not older than the task's `status.json` (a stale marker from an earlier run is ignored). For a full-send task at pending `human_review`, this also detects a dead tail; a live orchestrator keeps watch blocking even with a stale heartbeat. These checks apply whether `canon watch` attached before the run exited or after it had already died; run `canon run <id>` to resume |
| `5` | `--timeout` elapsed while still attached |

**Summary line** — always the final stdout line, stable `key=value`:

```
state=human_review reason=checkpoint phase=qa→human_review verdict=approved pid=48213
```

For a crash, the failure reason is printed on stderr; the summary line itself is unchanged.

Keys: `state`, `reason` (always); `phase`, `verdict`, `pid` when applicable. All progress (attach line, phase transitions, heartbeat-age ticks, `--follow` log stream) goes to **stderr**; stdout carries only this one line.

If the resolver detects a live disagreement between `.canon-pid` and the pid recorded in `.heartbeat.json`, `watch` exits `2` with `reason=ambiguous_pid` and a stderr diagnostic naming both pids instead of guessing which process to attach to.

**Flags:**

| Flag | Effect |
|---|---|
| `--until <phase>` | Return early (exit `0`, `reason=until`) the moment the named phase settles. Invalid phase → exit `2` before attaching. |
| `--timeout <dur>` | Cap the wait. Accepts `<int>s`, `<int>m`, or bare integer seconds. Elapsed → exit `5`. |
| `--follow` / `-f` | Additionally tail-stream the run log to stderr while watching. |

**Requires a live run.** If no orchestrator is running at invocation, `watch` classifies the current state and exits non-zero — it does not block waiting for a run to appear. For point-in-time inspection of a finished task, use `canon task status <id>`.

Do not hand-roll a poll loop (`canon task status` + `grep` + `sleep`) — use `canon watch` instead.
If this project registers canon's guard hook for a harness, that harness refuses direct edits to `tasks/<id>/status.json`, piped `canon run` (except `--dry-run` / `--help`) / `canon watch` or run-log polling, and `gh pr merge` on `task/<id>` branches (redirecting to `canon run <ids> --ship`). See the canon-ai README's "Guard hooks" section.

### `canon doctor`

Point-in-time health check. Reports environment and setup checks, config checks (including roles, docs freshness and code review config, plus backend checks based on the effective roles), and, when a run is in progress, active orchestrators with stale-heartbeat warnings. On Linux, when Codex is required, it also warns if `network_access = true` is missing under `[sandbox_workspace_write]` in `$CODEX_HOME/config.toml` (or `~/.codex/config.toml` when `CODEX_HOME` is unset or empty); without it, headless Codex implement runs can fail with EPERM when validation spawns Node subprocesses. The setting also enables network access for those runs. Does not block.

Every orchestrator exit writes a final `■ orchestrator exit code=<N> [reason=<reason>] at <timestamp>` line to `.canon-run.log`. A log that ends without this line means the process was killed un-catchably (SIGKILL/OOM) — its absence is itself a diagnostic signal.

### `canon stop <id>`

Gracefully terminate a detached run. Sends SIGTERM, then SIGKILL after 10 seconds if the process is still alive. During the launch window before the first heartbeat it waits up to `CANON_STOP_WAIT_MS` (default 30000) for proof of life before signaling. Self-heals stale `.canon-pid` / `.heartbeat.json` when the orchestrator is already dead. The orchestrator forwards the signal to its agent process groups, waits up to three seconds, then sends SIGKILL to surviving groups and allows up to one second for reaping before removing runtime markers and exiting. Phase completion is suppressed during shutdown so it cannot interrupt this cleanup.

### Other commands

- `canon init` scaffolds canon into a repo.
- `canon upgrade [--check|--dry-run] [--force] [--no-stage]` syncs canon-managed files to the installed version.
- `canon update [--channel main | --ref <ref|sha>]` updates the canon package (default: the latest final release).
- `canon completion <bash|zsh|fish|tcsh>` prints a shell completion script.

---

## Invocation surface

```bash
canon run <task-id> [<task-id> ...]
```

Multiple IDs = bundle mode (see below).

### Flags

| Flag | Alias | Effect |
|---|---|---|
| `--step` | `-1` | Run **one phase** then stop. |
| `--expect <phase>` | — | Assert the current phase matches before running — fails fast on phase mismatch. Combine with `--step` for safety. |
| `--interactive` | `-I` | Open interactive agent sessions instead of non-interactive. |
| `--push` | — | Push the task branch to remote at `human_review`, first pushing canon's own scaffold commits to base (requires `gh`; see the remote-boundary gates below). |
| `--pr` | — | Push + create a draft PR at `human_review`, or refresh the body of an existing open PR; first pushes canon's own scaffold commits to base (requires `gh`; see the remote-boundary gates below); prefers QA-drafted `tasks/<id>/pr-body.md` for single-task PRs, with a soft fallback. |
| `--reroute` | — | Reset a task once implementation has begun (eligibility rules: see Human Reroute). Full-tier tasks re-enter at `spec_review`; fast-tier tasks re-enter at `implement`. |
| `--ship` | — | Merge an open PR with the configured method (`ship.merge_method`, default `squash`), carry worktree task-folder edits, archive the task, and clean up its branch and worktree. For open PRs, refuses uncommitted code, stale or off-branch worktrees, and main-checkout edits or obstructions that would interfere with a carry. After an external merge, syncs the base and gates and archives the main checkout's task folder. Prints Post-ship and Untracked follow-ups. |
| `--allow-divergent-base` | — | At `--push`, `--pr`, and `--ship`, bypass the commit-divergence block when local `<base>` has commits absent from `origin/<base>`. Merged-PR cleanup has its own base rules; see "PR already merged" under Shipping & Post-Merge Reconciliation. At `--pr`/`--push`, a rejected scaffold push warns and continues when the remote base exists. The base-drift gate has its own `--force` override. |
| `--dry-run` | — | Print the planned phases, agents, model, and effort (including configured spec-review lenses, the anchored code-review lens, and any configured cold lenses) without spawning an LLM. |
| `--full-send` | — | Pre-clear the human spec gate and auto-open the draft PR at `human_review` (requires `gh`). Canon still halts on plan problems, review `spec_gap` and other auto-blocks. Uses the same scaffold base push as `--pr`/`--push` (see the remote-boundary gates below). On a `delicate` task, requires `--force`. Mutually exclusive with `--reroute` in one invocation. |
| `--force` | — | Bypass operator-confirmation gates after you've verified the situation: reroute amendment-heading pre-flight, spec manifest pre-flight at `--reroute` and before plan/implement, base-drift gate (merge conflicts and out-of-scope task files), the docs-refs check at `--pr`/`--push`, the dirty main-checkout guard before first worktree creation, and `--full-send` on delicate. It does **not** bypass the forge-proof merge gate, diff-computation failures, or merge-conflict probe failures. |

**Default is full auto** — without `--step`, the pipeline runs all phases to completion (or to the next human gate).

## Task management (`canon task`)

`canon task` is the lightweight lifecycle CLI that manages task directories, `status.json`, and release branches. **No AI is spawned**; it is pure filesystem and git operations. Always prefer `canon task` helpers over hand-editing `status.json` directly — the helpers re-derive the top-level `status` pointer and keep state consistent.

```bash
canon task <subcommand> [args]
```

### Subcommands

| Subcommand | Args | What it does |
|---|---|---|
| `new` | `<id> "Title" [--base <branch>]` | Scaffold `tasks/<id>/` from `.canon/templates/`. Stamps provenance in `status.json`. Auto-detects `base_branch` from current git checkout; use `--base` to override; warns when the auto-detected base differs from the remote's default branch. |
| `list` | — | Print all tasks and their current pipeline phase. |
| `status` | `<id>` | Print full `status.json` detail for a task. |
| `phase` | `<id> <phase> <status> [verdict]` | Update a task phase and re-derive the top-level `status` pointer. Phases: `spec spec_review plan implement code_review qa human_review`. Status: `pending in_progress done changes_requested blocked`. Verdicts (`spec_review` and `code_review` only): `approved approved_with_nits changes_requested needs_re_review`, plus `spec_gap` on `code_review` only; `sanctioned` is written only by `canon task accept`. |
| `accept` | `<id...> <phase> [--reason "<text>"] [--force]` | Operator accept supports `implement`, `spec_review`, and `code_review`. For `implement`, it is the escape hatch for already-committed work: it marks implement done and sets `operator_accepted` so post-implement auto-commit skips when HEAD matches the accepted commit and the only dirty paths are pipeline-owned paths or canon’s verified `node_modules` links. The implement accept dirty-tree guard also ignores verified links. For `spec_review` and `code_review`, `--reason` is required; accept writes a `sanctioned` verdict for non-advancing review verdicts, preserves already-advancing verdicts in a blocked bundle, records `operator_accepted*`, and appends the audit reason to `notes.md`. Review accept intentionally skips the implement-only diff/handoff guards. `--force` bypasses the missing-verdict guard (review phases) and the dirty-tree guard (implement). |
| `set` | `<id> <field> <value>` | Set flat task metadata with validation. Metadata fields `title`, `task_size`, `delicate`, `human_spec_gate`, and `provider` (see Provider Selection for supported presets) remain settable whenever the task is reachable; setting `human_spec_gate true` clears `full_send` with a note, while setting it `false` is refused on delicate tasks (use `canon run --full-send --force`). Topology fields `worktree` and `base_branch` are only settable before `status.branch` is recorded; once branched, `set` rejects them and points operators at recreating the task or asking the human to migrate `status.json`. Redirected: `full_send` → `canon run --full-send` to enable it (it persists until `--reroute` clears it or arming the spec gate does); `status` → `canon task phase`; `branch` → git identity, not `canon task set`; `phases`/`sessions`/`canon`/`escalations` → their owning canon task commands; `session_backends` → `canon task set <id> provider`. Immutable: `id`, `created`, `updated`, and `_`-prefixed inline-doc keys. Writes warn after dispatch has started because metadata changes take effect on the next `canon run`. |
| `reset-spec-review` | `<id>` | Clear router-relevant state for a fresh spec-review pass after an auto-block. Returns a blocked plan to `pending`, zeroes iterations, clears verdict, archives the prior `spec-review.md`, and drops the stored `sessions.author` ID (and its legacy `claude_spec` fallback) so the next pass runs against a fresh spec session. Also drops the `spec_reviewer` session pair and backend tag when the stored reviewer backend is Claude, so a reset after a loop-cap block or spec-gate halt starts a fresh Claude review; Codex and agy reviewer sessions are retained. Re-arms `human_spec_gate` unless the task is full-send, because the gate disarms itself when it halts. |
| `reset-code-review` | `<id>` | Clear router-relevant state for a fresh code-review pass after an auto-block. Zeroes the loop-local review counters, clears verdict, archives the prior `review.md` and re-scaffolds a fresh one from the task templates, and drops the stored `sessions.reviewer` ID (and its legacy `claude_review` fallback) so the next pass runs against a fresh review session. |
| `post-merge-sync` | `[<branch>]` | After a PR merge, reconcile local branch with origin. Hard-resets if the only divergence is pipeline telemetry; refuses if real new work exists. |

### Common patterns

```bash
# Create a new task (auto-detects base branch)
canon task new feat-search "Add search to sidebar"

# Create a task targeting a release branch
canon task new feat-x "X feature" --base release/v1.6

# Check what's in flight
canon task list

# Advance a phase manually (after conversational spec approval)
canon task phase feat-search spec done
canon task phase feat-search spec_review done approved
canon task phase feat-search plan done

# After a release PR merge, for telemetry-only divergence
canon task post-merge-sync

# Initialize a release branch per your project's release setup
```

## Pipeline Tiers

The tier is set by the largest task in the run. `canon task new` creates tasks with size M by default; change it with `canon task set <task-id> task_size <size>`.

**Fast tier** (all tasks XS, non-delicate):
```
Author writes spec+plan → [human spec gate] → Implementer writes code →
Reviewer reviews code ↔ Implementer iterates → QA writes a summary → Human tests
```

- Spec and plan are written in one author session.
- The `spec_review` phase is skipped; the human spec gate replaces it.
- The plan phase auto-advances (already written during spec).

**Full tier** (any task S, M, L, XL, or `delicate`):
```
Author writes spec → Spec reviewer reviews spec → [human spec gate] → Author writes plan →
Implementer writes code → Reviewer reviews code ↔ Implementer iterates →
QA writes a summary → Human tests
```

Spec review, implementation, and the code-review lenses use the effective role configuration described under Provider Selection.

- Spec and plan are written in separate author sessions.
- The spec reviewer runs a real spec review before the gate. Spec review starts with a **Shape Check** (is the problem real? is the framing right? is there a materially simpler solution? is the AC decomposition right?) before the implementability probe. It also asks whether the spec lists every judgment call it makes. A judgment call is a choice between two or more defensible options where the choice changes behavior or scope. A choice a project doc already settles is not a judgment call: follow the doc and cite it.
- Effective size selects the model/effort cells for each backend in the matrices below.
- **Recommended pre-pipeline self-review**: after the spec is written and before invoking `canon run`, run `/canon-spec-review` (task ID optional — it defaults to the task under discussion) to dispatch three read-only lenses (structural / factual / spec-quality) at the spec, in parallel when the harness has a subagent tool and one after another otherwise and surface BLOCKING / STRONG / NIT findings inline. Catches the class of issues `spec_review` would surface across 2-3 iterations in one ~15-min pass, and its factual lens also finds gaps the `spec_review` phase tends to miss, such as a second implementation of the changed behavior that the spec does not name. Strongly recommended for every spec with logic to vet; on the fast tier it is the only automated spec review.

**Where validation happens**: Project-specific checks (lint, type-check, unit tests, e2e, etc.) run inside agent phases — the implementer runs them during `implement` and records outcomes in the handoff; the anchored lens verifies the outcomes table in Stage 1 code review and re-runs selectively when anything looks off. There is no separate orchestrator-run validation phase.

**Bundle mode**: Pass multiple task IDs to `canon run`. All tasks process together per phase (one agent session each). Tier is set by the most complex task — any S/M/L/XL/delicate pulls the whole bundle to full tier. On code-review `changes_requested`, the entire bundle loops back to implement. On code-review `spec_gap`, the whole bundle blocks until the operator chooses fix (`canon run <ids> --reroute` after amending the `spec_gap` task specs) or bless (`canon task accept <ids> code_review --reason "<why>"`).

**One pipeline at a time**: Run only one task or bundle through `canon run` at a time. A second concurrent invocation would share the working tree and corrupt both branches. Worktree mode (see below) is the exception: each task gets its own in-repo directory, so concurrent runs are possible if each task has `worktree: true`.

## Task Sizing Fields

Set by `canon task new` at task creation; change them with `canon task set <id> <field> <value>`:

| Field | Values | Purpose |
|---|---|---|
| `task_size` | `XS \| S \| M \| L \| XL` | Drives the pipeline tier and effective-size model/effort cells for each backend. XS is fast-tier; S+ runs the full pipeline (including spec review). |
| `delicate` | `true \| false` | Forces the XL bucket for each role and lens (for example, full Codex in mixed mode, strong Gemini in Gemini mode, and high Claude spec/plan/code-review effort; Claude spec-review and implement effort also rise in `claude` mode) regardless of nominal size. Set when an undetected bug has materially harder-to-recover blast radius than a normal bug — common examples: auth, payments, premium gating, persistent storage migrations, security-sensitive cryptography. Project-specific surfaces also qualify (medical PHI, scientific reproducibility, regulated data). The bar is *blast radius*, not difficulty. |
| `human_spec_gate` | `true \| false` | **Single-use latch**, not a persistent toggle. `true` arms a one-time halt after `spec_review`, before planning (default: `true`). A human can re-arm it with `canon task set <id> human_spec_gate true`; setting it `false` on a delicate task is refused. The orchestrator flips it to `false` *at the moment it halts*, but a human can also disarm it, so `false` means "fired, pre-cleared, or disarmed," not proof the gate fired. See [Spec gate is a single-use latch](#spec-gate-is-a-single-use-latch). |
| `worktree` | `true \| false` | Worktree isolation. `canon task new` scaffolds this to `true`, so worktree mode is the effective default for every scaffolded task — run `canon task set <id> worktree false` to opt out and run in the main checkout. The orchestrator treats an *absent* field as `false`, but that fallback only applies to hand-rolled `status.json` files. See Worktree Isolation below. |
| `base_branch` | string (default `"main"`) | Branch the task branches off and PRs against. Auto-set by `canon task new` from the current git checkout at task creation. |

### Task sizing guide

> Sizing ranges below are **starting heuristics**. File-count thresholds are project-dependent — a Python data project, a React app, and a Rust system tool all calibrate differently. Recalibrate after ~10 tasks if your S-tasks are routinely too small or your L-tasks too large for the loop caps to make sense.

| Size | Files touched (heuristic) | Scope |
|---|---|---|
| XS | 1–3 | More than trivial inline work (>1 file, or real logic), but little-to-no spec premise worth reviewing; smallest pipeline tier |
| S | 1–3 | Smallest full-tier task; enough logic/risk in the spec that `spec_review` earns its keep |
| M | 4–7 | May touch one context, clear interaction model |
| L | 8+ | Multiple contexts, new subsystem, or touches a sensitive surface |
| XL | — | Milestone-scale, staged implementation, multiple L-scope changes |

### Recommended default for the `delicate` flag

Canon's recommended starting policy for when to scope a task as `delicate: true`: *require evidence of real production impact, not theoretical correctness.*

A `delicate` task carries meaningful regression risk on a security-sensitive surface and promotes every phase and lens to its backend’s XL cell. QA uses the same model and effort across sizes. "It's technically wrong" is not sufficient justification on its own — a hardening pass on auth/payments/storage that no user has ever hit can take significant pipeline time, introduce regression risk, and produce zero customer-visible value. Before scoping any task as `delicate: true`, require at least one confirmed production incident or a concrete upcoming flow that depends on the fix. Note the incident in the spec's *Problem* section.

This is a default — your project can adopt a stricter or looser bar in `docs/decisions.md` if it has different risk tolerance (e.g., a medical-data project with regulatory exposure may want proactive hardening).

## Codex Model/Effort Matrix

This matrix applies to each Codex phase, the cold-Codex lens and Codex spec-review lenses.

Codex models (`mini`, `full`) and default effort come from this phase × size matrix:

| Phase | XS | S | M | L | XL / delicate |
|---|---|---|---|---|---|
| `spec` and `plan` | mini / medium | mini / medium | full / medium | full / medium | full / high |
| `qa` | mini / medium | mini / medium | mini / medium | mini / medium | mini / medium |
| `spec_review` | — (skipped) | mini / high | mini / high | mini / high | full / high |
| `implement`   | mini / medium | mini / high | mini / high | mini / xhigh | full / high |
| `code_review` | mini / high | mini / high | mini / high | full / high | full / high |

Codex is tuned for token efficiency — the mini model handles XS/S `spec`/`plan`, all `qa`, XS–L `spec_review`/`implement`, and XS–M `code_review`; the full model runs M+ `spec`/`plan`, XL/delicate `spec_review`/`implement`, and L+ `code_review` (including the cold-Codex lens). Implement effort is configurable per size through the config's `codex.implement_effort` field; spec_review and cold-lens effort remain fixed. There is no Codex effort environment override. XL/delicate defaults to full / high.

Each configured lens runs once per bundle at its effective size. A Codex code-review lens uses the full model when the bundle contains an L, XL or delicate task. A Codex spec-review lens uses the `spec_review` cell: mini through L, and full for XL or delicate tasks.

`spec_review` runs at `high` at every size that runs it; `xhigh` and `max` cost 3–5× `high`'s output tokens for marginal gain.

### Codex settings

The optional `codex` section in the adopter-owned canon config (config.json in the .canon directory) sets the two models and implement effort per size:

```json
{
  "codex": {
    "models": { "mini": "gpt-6-luna", "full": "gpt-6.2-sol" },
    "implement_effort": { "XS": "medium", "S": "high", "M": "high", "L": "xhigh", "XL": "high" }
  }
}
```

Every key is optional; partial maps fall back key by key. Model precedence is `CODEX_MODEL_MINI` → deprecated `CODEX_MODEL_DEFAULT` → `codex.models.mini` → `gpt-6-luna`, and `CODEX_MODEL_FULL` → deprecated `CODEX_MODEL_DELICATE` → `codex.models.full` → `gpt-6.2-sol`. Models reach every phase using that model, including fix-ups, the cold lens, and spec-review lenses. Implement effort uses `codex.implement_effort.<size>` → the built-in cell. Allowed size keys are `XS`, `S`, `M`, `L`, `XL`; `XL` also governs delicate tasks. Bundles use their largest or delicate member's cell. Spec-review, cold-lens and Claude effort are unchanged.

Only the **main checkout's** file is read, committed or not: once at startup (including `--dry-run`) and again at each Codex resolution. An edit on main reaches an in-flight task at its next Codex invocation. A task worktree's copy is neither validated nor applied. A non-worktree task edits the main checkout itself, so its own edits take effect. Docs freshness and ship settings retain their active-checkout rules. Malformed JSON in the main checkout cannot provide Codex settings: it stops canon at startup or at the next applicable policy lookup during a run. Doctor reports failures for the applicable config sections.

Wrong object types, empty/non-string models, invalid efforts, and unknown size keys are hard errors naming the key and value (and allowed set where applicable). Allowed efforts are `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`. Other unknown keys under `codex` or `codex.models` warn at most once per process. A malformed edit mid-run stops the next Codex call; Claude, sizing and loop-cap lookups do not read or validate this section. `canon doctor` reports it as a separate **Codex config** check. Startup and doctor validate this section when Codex holds any role or agy holds none. This includes the non-default `claude` preset, where the settings have no effect on agents. Plain `--ship` skips the check. Dry runs use the startup rule.

Invocation telemetry records resolved **Effort** (or a rejected value when recorded before spawn). Claude sub-agents record `-` for Effort. The last column, **Health**, records `commands=<n>; empty=<n>; reasoning=<n>` for non-interactive Codex, Claude and agy sessions, including counts collected before a session fails. An empty command contains only whitespace or empty quotes after removing any shell wrapper. A command that produces no output still counts as a command. Unreported reasoning appears as `-`. Anchored lenses log resolved effort and health as `<backend>:code-review-anchored`. The Claude cold lens uses `claude:code-review-cold`. Interactive invocations, legacy Claude sub-agent rows and external cold reviews have Health `-`. These counts are diagnostic.

canon widens a task's `metrics.md` header the next time it records a row, and `canon upgrade` widens the shared `docs/pipeline-invocations.md` header. Both preserve historical nine- and ten-cell rows byte-for-byte. Missing Effort or Health cells mean unknown. New eleven-cell rows can be folded into the shared log before its header is upgraded.

## Provider Selection

`CANON_PROVIDER` selects the preset for new tasks, `canon init` and `canon doctor`. Unset or empty means `mixed`.

| Preset | Author (spec and plan), reviewer and QA | Spec reviewer and implementer | Cold reviewers, in order |
|---|---|---|---|
| `mixed` | Claude | Codex | Claude, Codex |
| `claude` | Claude | Claude | Claude |
| `gemini` | Claude | Gemini | Claude, Gemini |
| `codex` | Codex | Codex | Codex |
| `agy` | Gemini | Gemini | Gemini |
| `agy-codex` | Gemini | Codex | Codex |

`canon task new` stamps the preset in `status.json.provider`. Older tasks without a pin use `mixed`. At startup, `canon run` combines that preset and the main checkout's .canon/config.json `roles` overrides into a `RoleConfig`. A bundle must have one preset. The effective roles stay fixed for the run, and the next run reads any config edits. Plain `--ship` skips provider and roles resolution. Dry runs still resolve and validate both.

All keys are optional. Set `author`, `spec_reviewer`, `implementer`, `reviewer` and `qa` to `claude`, `codex` or `agy`. Set `cold_reviewers` to an ordered list of unique backend IDs. An empty list runs only the anchored lens. Set `spec_reviewers` to an ordered list of unique backend IDs for multi-slot spec review; an empty list keeps the single-session path. Unknown keys warn and invalid values stop startup.

```json
{
  "roles": {
    "author": "agy",
    "spec_reviewer": "codex",
    "implementer": "codex",
    "reviewer": "agy",
    "qa": "agy",
    "cold_reviewers": ["agy", "codex"]
  }
}
```

`canon task set <id> provider <preset>` switches the pinned preset and clears stored sessions that are incompatible with the new effective roles. Canon also checks backend tags when resuming a session after a config edit.

Doctor reports a **Roles config** check and checks the tools required by the effective roles for new tasks. An invalid `CANON_PROVIDER` fails the provider check, requires only git among command-line tools, and skips the backend-specific configuration checks. Claude settings and mirror checks apply when Claude holds a role or Claude settings already exist.

### Gemini settings

Gemini roles use the Antigravity CLI (`agy`). Sign in once in an interactive `agy` session. Doctor checks the model IDs reachable by the effective Gemini roles against `agy models`, including the code-review cell when Gemini is configured as a cold lens and the spec-review cell when configured as a spec lens. The `gemini` preset checks three IDs. Using Gemini as author also checks `gemini-4-neon-medium` with default families. The catalog can be listed while signed out.

| Gemini phase | XS | S | M | L | XL / delicate |
|---|---|---|---|---|---|
| Spec and plan | light / medium | light / medium | strong / medium | strong / medium | strong / high |
| QA | light / medium | light / medium | light / medium | light / medium | light / medium |
| Spec review | light / medium | light / high | light / high | light / high | strong / high |
| Implementation | light / medium | light / high | light / high | light / high | strong / high |
| Code review | light / high | light / high | light / high | strong / high | strong / high |

Light defaults to `gemini-helium` and strong to `gemini-4-neon`. Canon appends the cell's effort to the family, for example `gemini-helium-high`. Set `AGY_MODEL_LIGHT` or `AGY_MODEL_STRONG` to override `agy.models.light` or `agy.models.strong` in the main checkout's optional .canon/config.json. Blank environment values fall through to config, then defaults. Each override must start with `gemini-`. Supply the family name so the effort suffix is appended only once. Canon validates the agy section when Gemini holds any role, cold lens, or spec-review lens. Plain `--ship` skips provider resolution and agy checks. Gemini uses the built-in effort matrix independently of Codex configuration.

Headless runs, including retries and the cold lens, pin the model and pass `--dangerously-skip-permissions` and `--mode accept-edits`. There is no enforced sandbox. The anchored, cold, and spec-review lenses rely on read-only prompt instructions. Canon leaves every other saved agy setting (sandbox, agent, MCP servers, plugins and deny rules) to the operator. Make sure deny rules allow canon, git and the project's test commands. A deny rule can let a run exit successfully while skipping phase bookkeeping, in which case canon uses the usual evidence check and one resumed retry.

Interactive agy requires a terminal on stdin and stdout and uses your saved permission and mode settings. Check that the model shown by agy matches the model canon requested because agy can fall back to another model. A headless run needs a `SUCCESS` result and exit status 0. Fix sign-in or model availability before retrying a failed run. Neon availability and reliability can vary by account. The strong family can be set to `gemini-helium` if needed.

### Code review settings

In the optional `code_review` section of the main checkout's
.canon/config.json, set `test_findings` to `"block"` (default) or `"carry"`. Canon validates it at
startup and reads it again at each code review round. Task worktree copies have no effect; plain `--ship` neither reads nor
validates this setting. `canon doctor` always shows a separate **Code review
config** check. Run `canon upgrade` before setting `carry`, so the installed
reviewer agent and review template support it.

`carry` applies only when no task in the run is delicate. A bundle with any
delicate member stays strict. The foreman may carry only test gaps: test-only
changes needed, with the intended product behavior confirmed from product code
and cited. These cases still block, even if the fix is test-only:

- A required check failed, was not run, or cannot pass, including a failing,
  flaky or non-type-checking new test.
- Product behavior is wrong or cannot be confirmed from code, including a mock
  or fixture mismatch that could hide a broken feature.
- Required red-first evidence for a bug fix is missing or invalid.
- An existing test or assertion was removed, skipped or loosened without
  authorization in the spec.
- The handoff's Restatement sweep or Sibling parity row is contradicted by the diff.
- The deliverable is tests or test tooling alone.
- An out-of-scope file changed and needs reverting.

A round whose only findings are carried gaps (with or without nits) is
`approved_with_nits`. The foreman lists each gap under
`### Test Gaps Carried to QA` in `review.md`. QA records each gap listed in the
final review round as an `untracked` `risk` Follow-up starting `Test gap:`.

If any task in a run has a code bug or spec gap, no test gaps are carried in
that run. After a later `--reroute`, carried gaps stay out of the implementer's scope
unless the amendment names them.

## Claude Model/Effort Matrix

Claude model and effort scale with effective task size. The light model class defaults to `sonnet`, the strong model class defaults to `opus`, and `qa` uses its own default model, `claude-haiku-5-5`:

| Phase | XS | S | M | L | XL / delicate |
|---|---|---|---|---|---|
| `spec` | sonnet / medium | sonnet / medium | opus / medium | opus / medium | opus / high |
| `spec_review` | sonnet / medium | sonnet / medium | opus / medium | opus / medium | opus / high |
| `implement` | sonnet / medium | sonnet / medium | opus / medium | opus / medium | opus / high |
| `plan` | sonnet / medium | sonnet / medium | opus / medium | opus / medium | opus / high |
| `code_review` | sonnet / medium | sonnet / medium | opus / medium | opus / medium | opus / high |
| `qa` | claude-haiku-5-5 / medium | claude-haiku-5-5 / medium | claude-haiku-5-5 / medium | claude-haiku-5-5 / medium | claude-haiku-5-5 / medium |

`spec`, `spec_review`, `plan`, `implement`, and `code_review` move to the strong model class at M, where sustained judgment matters; only XL/delicate raises effort to `high`. QA writes completion artifacts and cannot loop a task back (it can only stop the pipeline by marking `qa` blocked), so it uses its own default model rather than the light model class. Set `CLAUDE_MODEL_QA=sonnet` to run QA on the light-model model. No Claude cell runs above `high`.

## Claude Budget Matrix

Claude phase budgets scale with task size. The `code_review` curve applies separately to the anchored lens, cold-Claude lens, and foreman. The orchestrator launches the lenses concurrently, then launches the foreman for synthesis.

| Phase | XS | S | M | L | XL / delicate |
|---|---|---|---|---|---|
| `spec` / `plan` / `qa` | $5.00 | $5.00 | $10.00 | $10.00 | $20.00 |
| `spec_review` | $5.00 | $5.00 | $10.00 | $10.00 | $20.00 |
| `implement` | $10.00 | $15.00 | $25.00 | $40.00 | $60.00 |
| `code_review` | $5.00 | $10.00 | $15.00 | $20.00 | $40.00 |

`CLAUDE_BUDGET` remains a single flat env-var override: when set to a non-blank value, it applies uniformly across every phase and size, exactly as before. See `CLAUDE_BUDGET` in the Environment Variables section below.

## Environment Variables

An empty or whitespace-only model variable counts as unset, and non-empty values are trimmed.

| Variable | Default | Purpose |
|---|---|---|
| `CANON_PROVIDER` | `mixed` | Default preset for task creation, init and doctor. Accepts `mixed`, `claude`, `gemini`, `codex`, `agy` and `agy-codex`. Runs resolve the task pin and main-checkout role overrides. |
| `CLAUDE_MODEL_SPEC_REVIEW` | _(unset)_ | Pins Claude `spec_review` at every size; phase pin → light/strong variable → legacy `CLAUDE_MODEL` → default. Effort stays in the matrix. |
| `CLAUDE_MODEL_IMPLEMENT` | _(unset)_ | Pins Claude `implement` at every size with the same precedence. Effort stays in the matrix. |
| `CLAUDE_MODEL_LIGHT` | `sonnet` | Model for light-model cells: XS/S `spec`/`plan`/`code_review` and Claude `spec_review`/`implement`, unless a phase pin applies. |
| `CLAUDE_MODEL_STRONG` | `opus` | Model for strong-model cells: M and above `spec`/`plan`/`code_review` and Claude `spec_review`/`implement`, unless a phase pin applies. |
| `CLAUDE_MODEL_SPEC` | _(unset)_ | Pins the `spec` model at every size, replacing the model only; effort still comes from the matrix. |
| `CLAUDE_MODEL_PLAN` | _(unset)_ | Pins the `plan` model at every size where a separate plan phase runs (XS fast tier combines spec and plan under the `spec` cell), replacing the model only; effort still comes from the matrix. |
| `CLAUDE_MODEL_REVIEW` | _(unset)_ | Pins the `code_review` model for XS/S/M/L only, replacing the model only; effort still comes from the matrix. Does not reach XL/delicate. |
| `CLAUDE_MODEL_REVIEW_LARGE` | _(unset)_ | Pins the `code_review` model for XL/delicate only, replacing the model only; effort still comes from the matrix. `_LARGE` means task size, not model class. Does not reach XS–L. |
| `CLAUDE_MODEL_QA` | _(unset; QA default is `claude-haiku-5-5`)_ | Pins the `qa` model at every size, replacing the model only; effort still comes from the matrix. This is QA's only override besides legacy `CLAUDE_MODEL`. Set it to the model your light cells use (`sonnet` is the built-in light default) to run QA on it; `CLAUDE_MODEL_LIGHT` does not reach QA. |
| `CLAUDE_MODEL` | _(unset; deprecated)_ | Legacy catch-all model for every Claude phase, including `qa`, only where no phase pin or light/strong variable applies. Phase pin → model-tier variable (light/strong cells only) → this fallback → default (`sonnet` light, `opus` strong, `claude-haiku-5-5` for `qa`). For QA, this fallback applies when `CLAUDE_MODEL_QA` is unset. |
| `CLAUDE_BUDGET` | _(phase- and size-aware)_ | Max spend per Claude invocation (USD). For `code_review`, each Claude invocation (anchored lens, cold-Claude lens, foreman) gets this cap separately. Unset, empty or whitespace-only → resolved from the Claude Budget Matrix above (phase × size). Set → flat cap applied uniformly across every phase and size (e.g. `CLAUDE_BUDGET=15.00` overrides every phase to $15). |
| `CANON_PROJECT_NAME` | _(reads `package.json` "name" or "your project")_ | Name injected into agent prompts. |
| `CANON_WORKTREES_ROOT` | .canon/worktrees | Where task worktrees are created. When overridden, the orchestrator warns if `.claude/settings.json` or the local Claude settings file declares `additionalDirectories` and none matches the path. |
| `CANON_PR_BODY` | _(unset)_ | Literal PR body for `--pr`, overriding the normal resolution chain. Supports `$LABEL` and `$TITLE` placeholders. |
| `MAX_CONTEXT_BYTES` | `65536` | Byte cap on the spec + Affected Files preload injected into the implementer's prompt. |
| `CANON_NO_DETACH` | _(unset)_ | Set to `1` to keep full-auto runs in the foreground (no auto-detach). |
| `MAX_REVIEW_LOOPS` | _size-aware_ | Max `spec_review` and `code_review` iterations before auto-block. Unset → 3 for XS/S/M, 5 for L/XL by nominal `task_size` (`delicate` does not raise it). A non-integer or negative value warns and falls back to the default. |
| `PIPELINE_STALL_TIMEOUT_MS` | `600000` | Idle window before a stalled agent is terminated (see Streaming + Stall Detection). |
| `CANON_UPSTREAM_REPO` | _(canon's own upstream repo)_ | Overrides the upstream repo slug that `canon update` installs from and that task snapshots record. |
| `CANON_STOP_WAIT_MS` | `30000` | How long `canon stop` waits for a launching run's first heartbeat before deciding whether to signal. |
| `CANON_SKIP_PHASE_GATE` | _(unset)_ | Any non-empty value bypasses every artifact check that `canon task phase <id> <phase> done` runs, including the spec Affected Files lint and the qa Follow-ups check, and the same checks in evidence recovery (not the plan/implement pre-flights; those take `--force`). |
| `CANON_TASKS_DIR_OVERRIDE` | _(unset)_ | Points task-state reads and writes at another tasks directory, bypassing worktree routing and the missing-worktree entry check. Use it with the main checkout's absolute tasks path to close phases there after a merge outside `--ship` with a live worktree. |
| `CANON_PATTERNS_MD_PATH` | `docs/patterns.md` | Overrides the patterns doc used to select pitfalls and Trigger Table sections for implement prompts; lessons and linked pitfall docs still resolve from the docs root. |

Codex and Gemini model overrides:

| Variable | Default | Purpose |
|---|---|---|
| `AGY_MODEL_LIGHT` | `agy.models.light`, else `gemini-helium` | Light Gemini family for the built-in agy cells. |
| `AGY_MODEL_STRONG` | `agy.models.strong`, else `gemini-4-neon` | Strong Gemini family for M/L/XL/delicate `spec` and `plan`, XL/delicate `spec_review` and `implement`, and L/XL/delicate `code_review` (anchored and cold lenses). |
| `CODEX_MODEL_MINI` | `codex.models.mini`, else `gpt-6-luna` | Overrides config. Codex model for XS/S `spec`/`plan`, `qa` at all sizes, non-delicate `spec_review`/`implement` at XS–L, and XS–M `code_review` (including the cold-Codex lens). |
| `CODEX_MODEL_FULL` | `codex.models.full`, else `gpt-6.2-sol` | Overrides config. Codex model for M/L/XL/delicate `spec`/`plan`, XL/delicate `spec_review`/`implement`, and L/XL/delicate `code_review` (including the cold-Codex lens). `qa` stays on mini. |

`CODEX_MODEL_DEFAULT` and `CODEX_MODEL_DELICATE` are deprecated fallbacks for `CODEX_MODEL_MINI` / `CODEX_MODEL_FULL`; canon warns when they are set. `CODEX_EFFORT_DEFAULT` / `CODEX_EFFORT_DELICATE` are ignored with a warning; configure implement effort with `codex.implement_effort` instead.

No built-in cell uses `max`. If you set `max` in `codex.implement_effort`, the CLI and model must accept it. This was verified only with Codex CLI 0.164.0 and `gpt-6-luna`. On failure, upgrade the CLI, use a model that accepts it, or lower the configured effort. Canon validates the model-agnostic effort set, not model × effort compatibility.

These are canon's shipped defaults at the time of release and may lag
behind what your local `codex` CLI accepts. **Verify they resolve on your
install before relying on the pipeline** — a stale identifier produces a
hard failure on the first phase that needs Codex. If they don't resolve,
set `CODEX_MODEL_MINI` and `CODEX_MODEL_FULL` explicitly to identifiers
your CLI exposes, or set the config's `codex.models` field.

## Worktree Isolation

With `"worktree": true` in `status.json` — the scaffolded default from `canon task new` — implement, code_review, qa, and reroute-time spec_review/plan phases run in a git worktree directory under `.canon/worktrees/` rather than the main repo. This keeps spec files, plan drafts, and other in-flight task artifacts out of the main working tree. Set the field to `false` to opt out and run those phases in the main checkout (canon still creates the `task/<id>` branch there itself).

**Layout**: `.canon/worktrees/<task-id>/` (inside the repo). The root is configurable via `CANON_WORKTREES_ROOT`. Project tooling that walks the repository with root-anchored `**/` globs should exclude `.canon/worktrees/`. `git clean -ffdx` (double force), or removing `.canon`, destroys in-flight worktrees; plain `git clean -fdx` skips them.

**Upgrading from the previous default**: A task whose worktree predates this layout refuses to run with `canon run` until its directory is moved under `.canon/worktrees/<task-id>/` and repaired from the main checkout with `git worktree repair .canon/worktrees/<task-id>` (the path argument is required for a moved worktree), or `CANON_WORKTREES_ROOT` is pinned to the old *parent* location (for example `../dev-worktrees`, not the task directory itself). `canon` commands invoked from inside that old directory hit the existing invocation-root refusal and must be run from the main checkout, where `canon task` still reads and writes the task's real state. `--ship` on such a task still merges and archives it, leaving the old directory behind.

**Missing registered worktrees**: If a canon task worktree is deleted by hand while git still registers it, `canon run` checks every registered `task/*` worktree after the invocation-root guard and stops before any phase. This applies to normal runs and other run modes, but not `--dry-run`, `--ship`, or invocations using `CANON_TASKS_DIR_OVERRIDE` to select a task directory, such as during phase repair after a PR merge. The refusal names each missing path and branch, and gives `git worktree add -f <path> <branch>` to restore a checkout or `git worktree remove --force <path>` to discard the registration. Anything not yet committed to the branch was lost with the deleted directory. The entry check fails closed if git worktree enumeration fails; canon neither prunes nor recreates worktrees there.

**Main checkout stays on its base**: In worktree mode, the orchestrator creates the `task/<id>` branch directly in the worktree. The main checkout never checks out the task branch.

**Scaffold-to-base before worktree creation**: On the first `implement` phase call (when no task branch exists yet), the orchestrator commits the full `tasks/<id>/` scaffold — every artifact stub plus `status.json` — to the base branch with message `task(<id>): commit artifacts pre-pipeline`. If the telemetry files (`docs/lessons-learned.md`, `docs/task-quality-log.md`, `docs/pipeline-invocations.md`) are dirty (legacy rows left by an older engine; current pre-implement metrics fragments ride the task scaffold commit), a sibling commit follows: `chore: absorb pre-implement telemetry into scaffold for <id>`. Then the `task/<id>` branch is created from base, so the new worktree inherits the scaffold via its initial checkout. Without this, the worktree would boot from a base branch that has no `tasks/<id>/` and pipeline phases would have nothing to read. On re-runs of `implement` (reroutes, review iterations) the worktree already exists and the scaffold-to-base commit is skipped — re-committing it would create divergent commits that fight with the task branch's evolved artifacts at PR-merge time. The scaffold hint is printed only when an unpushed safe scaffold commit is detected; it says `--pr`, `--push` and full-send push the scaffold when every unpushed base commit carries only task artifacts and pipeline telemetry.

**Dirty source guard before first worktree**: Before the first worktree is created, the orchestrator inspects the main checkout with `git status --porcelain=v1 -uall`. Dirtiness under `tasks/`, the telemetry files, and the install record `canon update` writes (`provenance.json` under `.canon`) is allowed because canon owns those paths. Any tracked or untracked source path outside that allow-list aborts worktree creation: commit or stash intentional edits before starting, or rerun with `--force` if the new task should intentionally start from `base_branch` without those local edits.

**Task-state source of truth**: From implement onward, the worktree is canonical for task artifacts (`tasks/<id>/`) and per-task telemetry rows. The main checkout keeps the pre-implement scaffold; runtime task-state reads resolve to the worktree when it exists.

**Shared dependency links**: Worktree creation links the root `node_modules` and each eligible npm workspace's installed `node_modules` from the main checkout into the task worktree. Eligible workspaces come from non-negated `workspaces` patterns in the main checkout's `package.json` and must resolve inside both checkouts. A missing or hoisted workspace install is skipped silently; an absent worktree workspace is skipped with an info message; and an unsafe destination is skipped with a warning. A real file or directory at the workspace `node_modules` path is left untouched, while a wrong-target symlink or an uninspectable entry aborts initial setup. On later implement entries, canon repairs only missing workspace links in its registered task worktree; it leaves existing root, workspace, and `.env*` entries untouched.

**Project-level resources**: Task phases run with the active worktree as the agent's working directory, so in-flight source edits live there. Cross-worktree coordination is separate from task-state resolution. Managed docs and docs-freshness/ship settings are read from the active checkout: the worktree for task phases, QA-end and human-review commits, and the main checkout only for `--ship`. Make docs-freshness/ship config or managed-doc edits for an in-flight task in its worktree. Canon reads `roles`, `codex`, `agy` and `code_review` from the main checkout. Roles resolve at startup, model settings are re-read at each backend lookup, and code-review settings are re-read each round. Plain `--ship` skips these sections.

**Teardown**: `--ship` calls `git worktree remove --force` *before* archiving the task directory — teardown comes first so the archive write targets the main checkout.

**Bundle constraint**: All tasks in a bundle must agree on `worktree`.

## Canon Snapshot Stamping

Every task carries a provenance snapshot in `status.json.canon`. `canon task new` stamps it when the task is created, and the orchestrator refreshes it again before any real phase work begins so older tasks pick up the current canon checkout and CLI versions on the next pipeline run.

- Native checkouts record the canon checkout SHA in both `upstream_commit` and `orchestrator_commit`.
- Vendored checkouts record the submodule SHA in `upstream_commit` and the host repo SHA in `orchestrator_commit`.
- Installed-package runs record `<unavailable>` for `upstream_commit` — never the adopter's own commit — while `orchestrator_commit` still tracks the driving repository's commit (the adopter, or its host when the adopter is itself a submodule).
- Every mode additionally records the executing canon's version in `canon_version`.
- A missing `claude` or `codex` binary records `<unavailable>` for that field instead of failing the run.
- `--dry-run` is read-only and does not refresh the snapshot.

## Auto-Branch + Auto-Commit

**Auto-branch**: The orchestrator creates a `task/<TASK-ID>` branch before the implement phase and records it in `status.json`.

**Implement change gate.** After usage-limit handling, canon checks the active checkout before attempting handoff evidence recovery or retrying. A first pass, including a resume, requires at least one changed Affected File for every gated task. It counts the branch's committed diff against its base and any uncommitted or untracked files. A reroute needs a change for at least one gated member, counting uncommitted or untracked files and the diff from the HEAD captured before that session. On a Codex usage-limit continuation, the reroute gate and revision check also count the changes committed between the start and stop of each interrupted attempt for the same implement round, while those stop commits remain ancestors of the checkout’s HEAD. Each re-run measures its own changes from its starting HEAD. Commits made during pauses are outside those ranges. An interactive re-run opens a fresh session in the same checkout, reads the full startup instructions, and can still credit interrupted work from the same round. Affected Files from amendments count. Directory entries ending in `/` match descendants, and either side of a rename qualifies. For `worktree: false`, edits in the main checkout count.

The gate ignores telemetry and files under `tasks/<id>/` for every task in the run. Other paths under `tasks/`, such as `tasks/_templates/`, can count. Both the change gate and the code-review revision check ignore canon’s verified `node_modules` links using the same verification as the QA-end commit below. Other entries still go through each check’s usual path rules. A task with only ignored entries is exempt, as is a member marked reroute-exempt on the current reroute. Implement checks the manifest at phase entry before committing the scaffold or setting up the task branch, then checks it again in the checkout the agent will use. Either check blocks on missing or malformed Affected Files unless `--force` is set. With that flag, canon warns and skips the change gate for each task whose manifest fails the second check. If all tasks are exempt, the gate passes. A failed Git probe warns and lets the run continue. Code-review revisions use the existing revision check.

A change-gate block exits `2`, records an escalation for every bundle member, and clears each member's implementer session so the printed re-run starts fresh. The reason names the members with no qualifying change, lists any other changed files, and includes the exit code, any Codex failure message and any session health counts. Check Blockers in the named handoffs. The printed re-run adds `--force` if a manifest problem or a delicate task with full-send on would stop it from launching. If the result is correct, fill in the handoff for code review and follow the printed accept instructions. Commit or discard any uncommitted files outside the ignored paths first. Accept requires `--force` if any task lacks a stored `base_branch` or if the committed branch diff is still empty or unreadable.

**Auto-commit**: After implement passes validation, the orchestrator auto-commits source files listed in `handoff.md`'s Changes table — including `### Changes` tables in `## Iteration N` sections (files introduced in later review rounds are valid). If any non-task source files remain dirty after staging, the commit is aborted and the pipeline stops for manual intervention. `handoff.md` must list every changed file including both sides of renames. Specs with a missing or empty `## Validation Required` section are rejected at this gate — handoff validation cannot be bypassed by omitting the section.

Implement auto-commit ignores canon’s verified `node_modules` links when checking whether source files are dirty. If a Changes table row names a verified link, canon stops before staging, names the row, and asks the operator to remove it. Remove the link path from a row that lists other files. To remove a link that git already tracks, commit the removal and the task’s other changes by hand, keep the row only if the base branch has the link, then run `canon task accept <ids> implement` with every task in the run.

If an auto-commit fails, the next `canon run` retries it before code_review's pre-flight when a listed path still has uncommitted changes. Verified links do not trigger a retry. If the retry fails, the run stops before the pre-flight without consuming a review loop.

Before either implement auto-commit (after implement or on the review-entry retry), canon runs the shipped docs-refs checker in the active checkout. Findings in a bundle task's `handoff.md` resume the stored implementer session for up to two fix attempts; findings in other files do not trigger a fix-up. With no stored session, a failed fix session, or findings remaining, canon warns and continues with the existing commit behavior. The QA-end commit similarly checks each task's `done.md` and `pr-body.md` and can resume the in-process QA session; remaining findings warn, and the `--pr` gate remains unchanged. After code review completes, canon checks each task's `review.md` and can resume the stored reviewer session for up to two fix attempts before acting on the verdict. A review marked `blocked` gets no fix-up. If a fix session changes a file outside `review.md`, or changes a checked verdict so it no longer matches the recorded verdict, canon auto-blocks code review for the bundle; reset code review for every task and run again. With no stored reviewer session, a failed fix session, or findings remaining, canon warns with the findings and tells the operator to fix them before `--pr`. Before each fix session canon compares tracked paths Git reports as changed and non-ignored untracked paths in the active checkout, each bundle member's `status.json`, and `HEAD`; any change outside that phase's own artifacts stops the run before commit (for code review, that stop auto-blocks code review instead).

When `qa.status` reaches `done`, the orchestrator commits QA artifacts before stopping at `human_review`. The QA-end commit stages the bundled `tasks/<id>/` directories plus any dirty telemetry files or admitted docs in the active checkout, with subject `chore: QA artifacts for <task-id>` (bundles list every task id). This commit does not push or create a PR. It leaves the worktree clean for `--reroute`, avoids the `--pr` rebase stash/pop dance, and makes post-QA task state durable against local history surgery. The residual implement-to-first-QA window remains: code_review iterations before the first successful QA still have uncommitted phase artifacts. A top-level `node_modules` entry, or the canonical worktree-relative `<destination>/node_modules` for an eligible npm workspace selected by a non-negated pattern in `REPO_ROOT/package.json`, containing a regular `package.json`, not nested under `node_modules`, and contained in both `REPO_ROOT` and the active worktree, qualifies for the dependency-link exemption when a filesystem probe confirms it is an untracked symlink to the corresponding `REPO_ROOT` path. The exemption applies to the implement change gate, revision check, implement accept, auto-commit checks, QA-end commit, `human_review` commit, and ship checks. Staged entries, real files or directories, wrong-target symlinks in a distinct worktree, and entries that fail containment go through each check’s usual path rules. For an ordinary workspace directory, `<destination>` equals the declared workspace path; for an in-repo symlinked workspace, it is that directory's canonical destination. The workspace exemption applies only while a distinct task worktree is active. With `worktree: false`, any resolvable untracked root `node_modules` symlink qualifies because the active and main checkout paths are the same. The QA-end and `human_review` commit gates reject remaining dirty paths whose final segment is exactly `node_modules` before staging.

At `human_review` with `--push` or `--pr`, the orchestrator auto-commits a scoped allow-list before pushing:

- **`tasks/<id>/`** — task artifacts (spec, plan, handoff, review, done, pr-body, notes).
- **Telemetry files** (`docs/lessons-learned.md`, `docs/task-quality-log.md`, `docs/pipeline-invocations.md`) — legacy edits remain auto-committed. New task runs write `metrics.md`, `quality-log.md`, and `lessons.md` fragments in each task directory; `--ship` folds them into the shared logs (see the `--ship` sequence under Shipping & Post-Merge Reconciliation). Runtime writes are fail-soft. Missing fragments are a no-op; fold failures abort before archive-state changes. `--pr` warns on shared-log edits because parallel tasks will conflict there. A non-interactive Claude session that spawns sub-agents also writes one `claude:<agent type>` row per top-level sub-agent; duration comes from the harness and tokens from that sub-agent's own transcript (or `-` when unavailable), separate from the session row.
- **Admitted docs** — `(protected ∪ mapped) − flag_only`, resolved from the project's docs-freshness config (config.json in the .canon directory). The protected set defaults to architecture, codebase-map, patterns, product-context, and decisions; `protected` replaces it. All docs in `paths` values are mapped docs. Admission depends only on config, never on the diff. Affected Files admits protected, mapped, or flag-only docs explicitly assigned to the implementer. **QA-done widening** adds all admitted docs once any task's `qa.status === 'done'`. QA's prompt set is the protected set plus docs mapped from globs matching the task's rename-aware three-dot diff, excluding task artifacts and telemetry. Flag-only docs in that prompt set are reported in done.md's "Docs drift" section instead of edited. QA only corrects stale references; it does not promote lessons into permanent docs. Malformed JSON or invalid docs-freshness/ship settings stop every consumer without falling back to defaults. Run-start validation precedes heartbeat, status changes, reroute, and ship actions; unknown keys warn.

The `--pr` creation body resolution order is `CANON_PR_BODY` → populated `tasks/<id>/pr-body.md` (single task only) → repo PR template file → the branch commit-subject list. When an open PR already exists, re-running `--pr` refreshes only its body from non-empty `CANON_PR_BODY` or a populated single-task `tasks/<id>/pr-body.md`, replacing any edits made on GitHub. If neither authoritative source resolves, including bundles, canon leaves the existing body unchanged and reports why; a failed update pins `.pr-number` before the command fails.

If a dirty file falls outside this union, the pipeline dies with an actionable message describing the allow-list, suggesting either adding the file to `spec.md '### Affected Files'` (for configured docs) or reverting with `git checkout HEAD -- <path>` (for source/test files that should have been committed in the implement phase).

Non-managed Affected Files entries (source files, test files, fixtures) do not enter the `human_review` allow-list as individual files — those belong to the implement phase's auto-commit. Two carve-outs do apply at `human_review`: admitted or flag-only docs listed in Affected Files, and **directory-form entries** (a path ending in `/`, e.g. `dist/`) — a matching prefix is staged as one pathspec, which is the mechanism for build-generated artifacts regenerated late in the pipeline. One shared classifier decodes and normalizes porcelain paths for both the allow-list and stage-path selection. A non-exempt path whose final segment is exactly `node_modules` aborts before staging, while vendored descendants such as `dist/lambda/node_modules/pkg/index.js` remain eligible. Scoped exclusion pathspecs are added only for porcelain-visible links already verified as exempt, so canon's links cannot ride the prefix into a commit and ignored real workspace installs are not explicitly passed to `git add`.

Before staging, `--pr` and `--push` run the shipped docs-refs checker in the active checkout (skipped when the project has no checker script). Broken references in the task artifacts abort the command before anything is committed; fix them and re-run, or pass `--force` to bypass with a warning. The fix-ups described under Auto-Commit only reduce the chance this gate fires.

When a configured doc is committed via the Affected Files allow-list, an advisory warning fires per file inviting the operator to `git diff HEAD -- <path>` to verify the content before `--ship` (residual guard against same-file sibling-pipeline overlap).

The orchestrator runs remote-boundary gates before pushing at human_review. First, the base-divergence check fetches `origin/<base>` and lists commits on local `<base>` that are not yet on `origin/<base>`. At `--pr` and `--push`, including full-send, canon pushes the checked tip SHA to base when every commit has an exact canon scaffold or telemetry subject, no merge parent, and changes only paths under `tasks/` or in pipeline telemetry. If any commit is unsafe, nothing is pushed and the existing divergence gate blocks unless `--allow-divergent-base` is set. After a successful push, canon re-lists before deciding divergence, so pushed commits cause no override warning and concurrent local commits still reach the gate. If the range is empty and the remote base exists, canon pushes nothing and prints nothing.

If origin has no `<base>` branch, canon first prunes stale origin refs, then checks commits reachable from local `<base>` and from no live `origin/*` ref. If every local-only commit is canon-safe, it pushes the checked tip to create `origin/<base>`. With an empty range, it still creates the base at the pinned local tip: origin already has every commit, so this publishes only a branch. An unsafe local-only commit blocks with the complete range marked canon-safe or not and a manual push hint; `--allow-divergent-base` does not bypass this block because the PR needs a remote base to target. A rejected creation push also stops even with the flag.

A non-fast-forward rejection says origin has commits local base lacks and directs the operator to run `git pull --rebase` on base before re-running; canon never pulls, rebases, forces, or retries automatically. Other push rejections say the base may be protected and give manual push/merge guidance. With an existing remote base, `--allow-divergent-base` still attempts the safe push; if rejected it warns that the scaffold commits were not pushed, then lists the divergent commits and continues with the override. A fetch failure, including a failed prune, warns and skips the base push and divergence check. List or commit-inspection failures stop before any base push. `--ship` makes no separate scaffold push. In merged cleanup with a live worktree, the archive push publishes admitted canon scaffold or telemetry commits and any commits created by the post-merge hook. The archive push can fail after teardown on a base that rejects direct pushes. Merged cleanup with a live worktree requires a successful base fetch. Other ship paths still warn and skip the check when the remote base is missing.

Second, for `--pr` and `--push`, the base-drift gate runs immediately before each push, after the human_review commit on the dirty path. It fetches `origin/<base>`, compares the trees for scope drift, and probes `git merge-tree --write-tree HEAD origin/<base>` against the exact commit Git recorded. Any conflicted path blocks, including allowlisted paths, with merge/rebase remediation. Base advance that merges cleanly only prints an info line with the number of files outside this task's Affected Files. Task-changed files outside Affected Files still block; add legitimate paths to the spec's Affected Files table or remove unintended changes from the task branch (with `git checkout origin/<base> -- <path>` and a revert commit, or `git revert <sha>`). On a dirty-path abort, the human_review commit is soft-reset, leaving its changes staged and nothing committed or pushed. This catches conflicts before `--ship` and preserves the scope check for foreign content on the task branch. Git older than 2.38 skips the conflict check with a warning; other probe failures fail closed.

At `code_review` entry, a pre-flight checks the task's own rename-aware three-dot diff against the same Affected Files allowlist, always admitting the admitted docs, including mapped docs even when a later round no longer touches their glob. In a normal run, an out-of-scope file blocks before any review lens or the foreman runs and does not consume review-loop budget. Add the file to the affected task spec's `### Affected Files` table in the active checkout, then rerun `canon run <id>` (pass every bundle ID for a bundle); or reroute with a note to remove the file. In full-send mode, when every bundle member has `full_send: true`, the foreman judges each file as a scope expansion, spec miss, or change to remove. The first two outcomes require an `## Amendment (full-send scope)` section with an Affected Files row and reason (that heading feeds the Affected Files allowlist but never satisfies the human reroute-amendment gate); the last requires `changes_requested`. The foreman records each judgment in `review.md`, and an unjudged file auto-blocks before QA, including when a review finishes during recovery. Amend the spec and rerun `canon run <id>` to resume an unjudged-file block.

For renames, both the old path and the new path must appear in the spec's `### Affected Files` table. Both the base-drift gate's two-tree diff (`origin/<base> HEAD`) and `code_review` entry's three-dot diff (`<base>...HEAD`) use rename detection (`-M`) and surface both sides; listing only one side leaves the other as drift. `--force` bypasses conflicts and scope drift with a loud warning after the operator has verified them, but it does not bypass diff-computation or merge-conflict probe failures. `--force` and `--allow-divergent-base` are independent bypasses for distinct gates; pass both only when both the base-drift gate and the commit-divergence are intentional.

For projects that version their releases, changelog and version bump remain a manual human + Claude step; projects that don't version skip it.

## Spec gate is a single-use latch

`human_spec_gate` confuses operators because it looks like a persistent on/off setting and isn't. It is a **one-shot latch the orchestrator consumes the first time the pipeline reaches the gate.**

When the pipeline reaches the gate point with the latch armed, the orchestrator does three things in one step: (1) sets `human_spec_gate = false`, (2) prints the `✋ SPEC GATE` banner, (3) `process.exit(0)`. A human can also re-arm or disarm the latch with `canon task set`; disarming it on a delicate task is refused. The orchestrator consumes the latch at the halt so the **next** `canon run <id>` — the one the human types after approving the spec — passes straight through instead of halting on the same gate forever.

Where the gate fires by tier:

- **Fast tier (XS, non-delicate)**: at `spec_review` phase entry. (In practice the operator usually pre-clears it to `false` when writing the plan, because the human's conversational spec approval *is* the gate — so the runtime halt is often already consumed before the pipeline starts.)
- **Full tier (S/M/L/XL/delicate)**: after `spec_review` completes, before planning.
- **`--full-send`**: pre-clears the latch to `false` at launch, so the gate never fires.

On a full-tier reroute, an armed latch halts after the amendment's `spec_review`, unless that `spec_review` is closed with `canon task accept`, which is itself the human sign-off and skips the gate. A fast-tier reroute re-enters at `implement`, so it never reaches the gate. A reroute does not re-arm a consumed latch by itself; to halt after the amendment's review, run `canon task set <id> human_spec_gate true` before rerouting.

So when you inspect `status.json` mid-pipeline and see `human_spec_gate: false`, read it as **"fired, pre-cleared, or disarmed"**; the value alone does not prove the gate fired or that review was not skipped. Re-running `canon run <id>` after the banner proceeds past the consumed latch.

**Bundle rule**: the gate skip is all-or-nothing. One task in the bundle with the latch still armed re-engages the halt for the whole invocation; `--full-send` must apply to every task in the bundle to skip it.

## Phase Routing + Auto-Block

**Spec manifest lint:** Marking the spec done rejects fused path cells, header-less table blocks, malformed first-column paths, ignored Affected Files headings, duplicate exact headings within one Design or Amendment section, and empty first columns hiding a backticked token. Directory entries and comma-joined paths remain valid; a ### Affected Files table under ## Design that lists at least one file path is required; optional ## Amendment sections may omit one. Unclosed code fences and HTML comments are rejected with their opening line, since they would hide the rest of the spec. Fenced code examples and HTML-commented content are excluded from both lint and scope consumers.

`canon task phase <id> spec done` prints every issue and refuses to advance; `CANON_SKIP_PHASE_GATE=1` bypasses this artifact gate. Spec evidence recovery returns “not advanced” with the issues instead of throwing, so the one-shot agent retry sees what to fix. Before any plan or implement agent starts, a second pre-flight checks every bundle member's active-checkout spec. It auto-blocks the current phase and exits 2 on issues: fix the Affected Files table in the active checkout's spec.md and rerun `canon run <id>`. No phase reset is required. `--force` bypasses this pre-flight with a warning listing the issues; it does not bypass the spec-done gate.

`--reroute` runs the same lint on every named task before it changes any state, so a scope problem in the amendment stops the reroute before spec review is paid for. Fix the table and rerun the same `--reroute` command. `--force` bypasses this check too.

The backstops cover edits after spec review or at the human spec gate, `canon task reset-spec-review`, reroute amendments (including spec-gap reroutes and exempt bundle siblings), revision loops, and resumes after a block. Fast tier writes spec and plan together, so its implement pre-flight is the backstop. Full-send on a delicate task requires `--force`, which also bypasses these pre-flights; the spec-done gate still applies unless `CANON_SKIP_PHASE_GATE` is set.

After an agent session, canon checks the phase state and any review verdict.

| Phase | Trigger or verdict | Route |
|---|---|---|
| `spec_review` | `changes_requested` | Loop back to `spec` automatically, except reroute-amendment reviews block for human revision. |
| `code_review` | `changes_requested` / `needs_re_review` | Loop back to `implement` automatically. |
| `code_review` | `spec_gap` | Block the whole `code_review` bundle with an escalation. Fix path: amend the `spec_gap` task specs and run `canon run <ids> --reroute`. Bless path: `canon task accept <ids> code_review --reason "<why>"`. |
| `spec_review` / `code_review` | orchestrator lens park | The run exits `2` before synthesis and names the failing lens in the escalation. Fix the cause and re-run `canon run <ids>` with every bundle member and no reset. A delicate full-send task requires `--force` at startup. |
| `code_review` | reviewer-set `blocked` (no verdict) | Block the whole `code_review` bundle with an escalation and exit `2`; no evidence recovery or retry is attempted. The stop names each task's `review.md`. Recovery: `canon task reset-code-review <id>` for each task, then `canon run <ids>`. |
| `plan` | Session-set `blocked`, or a current `Spec Problems` entry after a clean session exit or with the plan marked `done` | Blocks `plan` for the whole bundle and records an escalation per task. Exits `2` before evidence recovery, including under full-send. |
| `qa` | session-set `blocked` | Block the whole `qa` bundle with an escalation and exit `2`; no evidence recovery or retry is attempted, even when `done.md` is populated. The stop names each blocked task's `done.md`. Recovery: resolve the cause, then `canon run <ids>` re-runs QA for every member. |
| `spec_review` / `code_review` | `approved` / `approved_with_nits` / `sanctioned` | Continue to the next phase. `sanctioned` is status-only and written by `canon task accept`, not by review artifacts; `canon task accept` refuses a review phase with no recorded verdict unless `--force` is passed. |

**Plan stops on a spec problem.** Read the printed paths to the affected tasks' plans and specs in their active checkout. Use the printed commands for every task in the run.

- Fix the spec and run `canon run <ids>` to replan without another spec review. On a reroute, edit the current round's amendment and run the same command to replan that round.
- For a first-pass change to behavior or scope, edit the spec, run `canon task reset-spec-review <id>` for each task, then run `canon run <ids>`. During a reroute, use the same-round replan path.
- To accept the plan as written, record the human's decision as a `Human` row in the spec's Judgment Calls, run `canon task phase <id> plan done` for each task, then run `canon run <ids>`. Canon offers this when every plan passes its phase gate and the planner has filled in every scaffold. After a non-zero session exit, each plan must also have been marked `done` or `blocked`. An incomplete plan requires another planning pass.

Full-send stays enabled through the stop. For delicate full-send tasks, startup requires `--force`.

**QA stdout salvage and the Follow-ups gate.** When the QA session streams `done.md` to stdout instead of writing it, canon saves that text to `done.md` and marks qa done unless the session blocked itself. If the saved `done.md` fails the qa gate (no parseable `## Follow-ups` section), canon warns and leaves qa not done rather than crashing, then tries evidence recovery. QA keeps no resumable session, so there is no agent retry: if `done.md` still fails the gate, the run stops for human review with exit `2`. Fix the section, then run `canon task phase <id> qa done` or `canon run <id>`.

**Auto-block on runaway loops**: When spec review or code review reaches or exceeds the size-aware cap (3 for XS/S/M, 5 for L/XL, or `MAX_REVIEW_LOOPS` if set), the orchestrator auto-blocks that review phase and appends an entry to `escalations` in `status.json`. The primary check runs at the next revision phase's entry, before a spec revision or re-implementation starts; the review phase retains the same check as a defense-in-depth backstop for unexpected state. For code review the cap check is the **sum** of `iterations_current_loop` and `preflight_rejections_current_loop` — handoffs bounced by the deterministic pre-flight gate count toward the same budget, and recovery requires resetting both counters (the block message says which). Separately, a pre-flight where every blocker is a `blocked` validation row auto-blocks immediately without consuming loop budget. On approval, `iterations_current_loop` resets to `0` while `iterations_total` (lifetime verdict count) and `auto_block_count` are preserved — history is never erased.

**Agent-session failures auto-block the phase.** Non-interactive agent spawn errors, stalls, signals, non-zero Claude exits, and spec-review or code-review lens failures auto-block the current phase, append an escalation, and exit `2`. In a bundle the stop blocks every member, including any that already finished the phase. Fix the reported cause and re-run the command for all task IDs. No phase reset is needed. Codex exit warnings and failure stops include Codex's message when it reported one. Canon checks the full message for usage limits and shows up to 500 characters on one line. If a one-shot retry ends without completing the phase, the exit reason uses the retry's failure message when available. During spec, plan, and QA, an incomplete Codex or agy phase with a non-zero exit parks before evidence recovery. QA salvages stdout only after a successful exit. An explicit plan or QA block keeps its own stop instructions when the backend returns an exit code. A populated plan section from an interrupted session can trigger the plan stop if the planner marked the plan `done`. Thrown failures and usage limits keep their own parks. Implement still verifies phase completion after a non-zero exit. Interactive agents report failures in their own terminal.

**A Codex usage limit parks interrupted work.** A headless Codex usage-limit failure in any incomplete agent phase or review lens exits `2` and blocks every task in the run. This also applies to a usage limit during the headless one-shot retry, even when the first call was interactive. The stop skips the implement change gate, revision no-change check, evidence recovery, and any further retry. If every task already marked the phase done, the usual routing applies. Implement also requires valid handoff evidence to count as complete. An obtained cold review follows the usual review flow. The escalation and exit reason show Codex's message and the command `canon run <ids>` to use when the limit resets or after you add credits or raise the cap or quota. The command lists all task IDs and omits `--force`. For delicate full-send tasks, a separate note explains that startup requires `--force`. Canon still checks every Affected Files manifest, and `--force` lets implementation proceed past manifest problems and skips the change gate for each affected task. Fix manifest problems before adding the flag, or turn full-send off.

**A crashed spec review or code-review foreman parks before verdict recovery.** A headless Codex or agy exit with a non-zero status parks the entire bundle if review bookkeeping is incomplete. Canon records an escalation with the exit and any backend diagnostic, skips artifact-based recovery, and exits `2`. A failed code-review bookkeeping retry parks before checking its artifact again. A reviewer who explicitly set `code_review blocked` keeps the stopped-review reset path, including after a trailing failure in the foreman or its bookkeeping retry. The crashed-foreman parks clear the stored reviewer session on every member, so the same `canon run` command reruns the lenses and starts the foreman with the full prompt in a fresh session. Bookkeeping retries always need a stored session. Crashed-review and pinned-HEAD recovery instructions include the startup `--force` requirement for delicate full-send tasks. Completed reviews tolerate a trailing non-zero exit, and clean exits keep evidence recovery. An agy exit of 0 without a `SUCCESS` result counts as a failed run. For a Codex usage-limit stop during spec review, canon also restores the phase-entry verdict and counters.

**`Fail – unrelated` result state**: When a required check fails due to a pre-existing flake or a test outside the task's Affected Files, the implementer may record `Fail – unrelated` in the Validation Outcomes table instead of blocking on a bare `Fail`. The deterministic pre-flight gate accepts this state — with one anti-laundering exception: if the Notes cite a file this task changed, the row is a regression (a failure in your own diff can't be relabeled unrelated). The gate does **not** otherwise judge the credibility of the "unrelated" claim; the code-review prompt instructs Claude to assess whether the explanation is credible and the failure is genuinely out of scope. This is part of the gate's deliberate division of labor — see the note below.

**The validation-outcome pre-flight is structural, not spec-matching.** The deterministic gate that runs before code review asserts only what it can judge unambiguously from the handoff's Validation Outcomes table: the spec declares at least one required check, every recorded row is filled in (no leftover template placeholder), and no row is an unexplained failure (a plain `Fail`, or a `Fail – unrelated` citing a changed file). It deliberately does **not** pair each spec-required check to a handoff row by prose — that string matching repeatedly false-blocked valid work when the spec's wording and the handoff's cell text drifted apart. Whether each specific required check was actually run (present, and not wrongly skipped or marked `N/A`/`not_configured`) is judged by the anchored lens in Stage 1 code review, which reads the outcomes table against the spec — see "Where validation happens" above. The handoff's baseline `## Self-Check` section must also contain filled Test integrity, Restatement sweep, and Sibling parity rows (evidence or `N/A — <reason>`); an Iteration subsection does not satisfy this presence check. Repair a rejected baseline section in place. The anchored lens judges truth against the cumulative diff using the latest filled row per check across baseline and Iterations; superseded rows are history. Contradictions are Stage 1 gaps; omissions are Stage 2 `risk/guardrail` findings.

If the human authorizes more iterations, override via env var rather than hand-editing `status.json`:

```bash
MAX_REVIEW_LOOPS=5 canon run <id>
```

After the normal revision-entry block, a cap-raised resume runs the deferred `spec` or `implement` revision first and returns to review only after that revision completes. Resuming without raising the cap re-blocks immediately without consuming another agent cycle.

For a genuine rescope instead of a cap increase, run the matching reset command once per blocked task:

```bash
canon task reset-spec-review <id>
canon task reset-code-review <id>
```

Both reset commands run directly from the loop-cap block state and mark the corresponding predecessor (`spec` or `implement`) done, accepting it as-is so the next run starts review without another revision. To run the deferred revision before review, raise the cap instead. No intermediate phase edit is required.

A `code_review` loop-cap block means implementation has begun, so if the spec itself must change, add the next Amendment section and run `canon run <id> --reroute` instead of resetting. A `spec_review` loop-cap block is not admitted by `--reroute`: revise the spec normally and resume with a raised cap, or run `canon task reset-spec-review <id>` to accept the current spec for re-review.

`task_size` is also a live lever here, not just a creation-time setting — `canon task set <id> task_size <size>` takes effect on the very next `canon run` (see `canon task set` above). If rounds keep producing new findings clustered in the same file or mechanism rather than a runaway-scope loop, that's a case for bumping the tier as well as the cap, not the cap alone — see "Findings keep clustering in the same mechanism" in `/canon-pipeline`'s `recovery.md`.

### Multi-slot spec review

Set `roles.spec_reviewers` to an ordered list of unique backend IDs to opt into multi-slot spec review; the default empty list keeps one review session. Each backend runs as a fresh read-only headless lens, and after every lens validates canon writes `tasks/<id>/spec-review-lens-<backend>.md`. The `spec_reviewer` backend then synthesizes the evidence and writes the verdict. Lens metrics use `<backend>:spec-review-lens`. A failed lens parks the phase and restores review counters.

With `roles.spec_reviewers` set, `--interactive` runs the lenses headless before opening the interactive foreman. With `roles.spec_reviewers` set, only the foreman may retain a resumable spec-review session after failure; a failed lens never stores a session.


## Session Resumption

Claude implement and spec review sessions retain a yielded session ID when a non-interactive failure blocks the phase. A blocked implement with a compatible Claude session resumes with instructions to continue partial work. Claude spec review resumes without asserting the spec was revised unless a previous changes-requested round occurred.

A Codex usage-limit stop retains the interrupted session in implement and spec review for a headless re-run. With `--interactive`, Codex opens a fresh session in the same checkout. When a fresh implement call hits the limit without reporting a session ID, Canon clears any old implementer ID. For a first implement pass, Canon uses the partial-work prompt when the latest implement escalation is a usage-limit stop, a compatible session is stored, and implement is blocked or in progress. The prompt includes the failure message. Revision and reroute prompts take precedence. Headless spec review resumes with its usual re-review prompt, and the cold code review starts a fresh session. Gemini follows its usual resumption rules.

The orchestrator resumes agent sessions across phases instead of spawning fresh ones — for the phases that participate in a resumption cluster. Plan and QA sessions are intentionally one-offs (never stored); QA’s session id may still be resumed in-process for the artifact fix-up above, but is never persisted. The stored reviewer session may also be resumed in-process for the code-review artifact fix-up. Code-review round 1 always starts fresh even when a prior `reviewer` session exists; only round 2+ resumes it. For participating phases, the session ID is discovered and stored in `status.json` by phase: spec → `sessions.author`, spec_review → `sessions.spec_reviewer`, implement → `sessions.implementer`, code_review → `sessions.reviewer` (spec review has its own slot so it never clobbers the implement session). Subsequent phases for the same agent can use `--resume <id>` (Claude) or `codex exec resume <id>` (headless Codex) to preserve conversation context. Gemini headless sessions use `agy --conversation <id>`. Interactive agy opens a terminal with the phase prompt and leaves session selection to the operator.

Role keys win on read; when absent, canon falls back to the old keys: author ← claude_spec, spec_reviewer ← codex_spec_review, implementer ← codex, reviewer ← claude_review. New sessions are written only to role keys, with the creating backend in the parallel `session_backends` map. Untagged role or legacy sessions are attributed to the mixed assignment. At slot use, a backend mismatch warns and clears the pair and tag before starting fresh; unrelated slots are not checked. Clears remove both keys of a pair and its backend tag; when clearing a session manually, remove both its role and legacy key to force a fresh run. Full-tier reroutes also clear the spec_reviewer / codex_spec_review pair. The phase's agent field records the backend that actually ran; it does not select a runner.

**Stale Claude session auto-recovery**: A stored Claude session ID can go stale (long usage-limit gaps, workstation rotation, aggressive `~/.claude/projects/` pruning). When `claude --resume <id>` can't find the session, the orchestrator detects the pattern and retries once with a fresh session and the full original prompt. The one-shot `code_review` bookkeeping retry stops on a resume miss because its short prompt depends on the original reviewer session. Re-run `canon run <ids>` for a fresh review round once every member is at the same phase and the startup checks pass. A delicate full-send task requires `--force`; fix manifest problems first or turn full-send off.

## Streaming + Stall Detection

Agent invocations stream NDJSON events live rather than blocking on subprocess completion. The orchestrator spawns Claude (`--output-format stream-json --verbose`), Codex (`--json`) or agy (`--output-format stream-json`), parses each event as it arrives, and renders a one-line tick (`→ Read tasks/X/spec.md`, `← turn completed`) for live progress visibility.

**Stall detection.** Every stdout line or stderr chunk resets an idle timer. If the timer fires (no output for the configured window), the orchestrator escalates: SIGTERM to the child's process group, then SIGKILL after a 3-second grace if it doesn't exit. The child is treated as failed regardless of exit code when the watchdog fires.

**Configuration.** `PIPELINE_STALL_TIMEOUT_MS` env var (default 10 minutes — long enough for normal agent reasoning bursts, short enough that a wedged process doesn't sit forever). Override per invocation when running heavier tasks:

```bash
PIPELINE_STALL_TIMEOUT_MS=1800000 canon run <id>
```


**What's preserved.** Token counts (parsed from the stream's final `result` event for Claude, accumulated from `turn.completed` events for Codex, or read from `result.usage.total_tokens` for agy), session IDs (from Claude's `system.init` / `result.session_id`, Codex's `thread.started`, or agy's `init.conversation_id`, respectively), and the assistant's final text (mirrored to stdout post-exit, so backgrounded runs and captured logs both surface what the agent said). The stale-resume detection still pattern-matches the captured stderr/stdout combined.

## Code Review Diff Injection

When configured, the cold-Codex lens runs a diff review in the active worktree: `codex exec review --json -c model_reasoning_effort=<effort> -c sandbox_mode="read-only" --base <reviewBase> -m <model>`, where canon resolves `<model>` and `<effort>` through the `code_review` policy row (mini / `high` at XS–M, full / `high` at L and XL/delicate). After every lens succeeds, canon writes the captured findings verbatim to `tasks/<id>/review-cold-codex.md` for every task in the invocation. When Claude is in `roles.cold_reviewers`, its cold findings are written to `tasks/<id>/review-cold-claude.md`. Bundles run this once over the combined branch diff, and the same findings reach every member.

The review base is the task's base branch for Round 1, effective XL or delicate tasks, an absent or unusable previous-round archive, a delta touching a path outside the previous change set, or a delta over 400 added and deleted lines. Otherwise the base is the reviewed SHA in the newest archive for round N−1. Both path sets include both sides of renames; task artifacts and telemetry do not count toward the path or line triggers. Missing, unresolvable, non-ancestor, or HEAD-equal previous SHAs force a full review, as does a failed delta path or line-stat probe. Rounds with a Codex cold lens add `tasks/<id>/review-cold-codex-run-N.md` with a header recording round, reviewed SHA, scope, base, and reason; the unnumbered file retains only the latest verbatim findings. Other rounds add `tasks/<id>/review-round-N.md` with the same header and no lens findings, and canon removes stale unnumbered findings for any lens omitted from the current config. Each family numbers independently using numeric max+1, regardless of the header's round. The round N−1 lookup reads both families, choosing the highest-numbered matching header within each family. If both families match but disagree on the reviewed SHA, the next round runs full scope; if the SHAs agree, either record is usable. The malformed-record check also reads both families.

An unavailable cold-Codex review parks `code_review` before the foreman launches. The orchestrator waits for the other lenses to finish before parking. The stop includes Codex’s failure message when available and prints a re-run command with every task ID in the invocation. For a usage limit, run that command once the limit resets or after you add credits or raise the cap or quota. Successful external cold-lens runs emit one duration line in the run log: `→ <cold-lens> review (<taskIds>): <n>s`.

The anchored lens runs on the code reviewer's backend. Canon launches it in parallel with the configured spec-blind cold lenses, including when the foreman is interactive. Each lens starts a fresh headless session. Claude lenses deny `Edit`, `Write` and `NotebookEdit` through `--disallowedTools Edit,Write,NotebookEdit`; their Bash commands follow the read-only prompt. Codex lenses use `--sandbox read-only` for fresh exec, or `-c sandbox_mode="read-only"` for resumed exec and `codex exec review`. Gemini lenses rely on the read-only prompt and operator-managed agy settings.

A configured cold-Gemini lens gets a spec-blind prompt with two commit SHAs and a byte-capped changed-file list. The list and Git commands exclude top-level task artifacts. The range begins at the merge base in full scope or the previous reviewed SHA in delta scope. Retrieval commands use the same range when the list is truncated. A failed range probe, failed agy run, or empty response parks before the foreman starts.

Canon pins the head when Gemini holds the reviewer role or supplies a cold lens. After all lenses settle, canon checks HEAD again. If it differs from the pinned SHA, canon parks with both SHAs before publishing the round's evidence or starting the foreman. This endpoint check allows a move away and back during lens calls. The Codex cold lens reads the live checkout, and its findings can describe that transient revision. The archive records the pinned SHA, which is HEAD at publication. The foreman's full diff keeps the base branch on the left, and context reads can see the live worktree.

Canon writes cold-Gemini findings verbatim to `tasks/<id>/review-cold-agy.md` and an independently numbered `tasks/<id>/review-cold-agy-run-N.md`. These findings files carry no scope headers.

The anchored lens reads each member’s spec, handoff and prior review by path. It receives a full diff capped at 50,000 bytes on full rounds and a full-diff retrieval command on delta rounds. Cold-Claude receives the capped full or delta diff with top-level task artifacts excluded. Changed documentation stays in those hunks. The foreman receives the round’s scope, base and reason and records them in `review.md`.

The anchored and cold-Claude lenses each get one retry for an invalid or empty return after exit 0. A non-zero exit or usage limit parks immediately after the other lenses settle. Findings sections must start a finding with a charter category tag or report a clean empty form such as `(none)`. A failed Stage 1 requires a real gap, and a cold-Claude changes-requested return requires a finding. After a failed Stage 1 in carry mode, the anchored lens may report `STAGE_2_FINDINGS: Stage 2 did not run` or omit that section. The foreman treats either as skipped Stage 2 and withholds approval. Any lens failure parks the phase after the in-flight lenses settle. Once all lens returns validate and any pinned head still matches, canon writes `tasks/<id>/review-anchored.md`, the configured cold findings files, and the round record. A lens park leaves the previous review and lens artifacts available. The foreman receives every return inline when the combined prompt fits the argument byte budget. For larger returns, the prompt directs it to read every findings file in full before adjudication.

## Per-Iteration Prompt Slimming

Round 2+ of code review and implement do not re-inject the full task framing. Resumed sessions already have spec/plan/repo conventions in context, and round-1 findings are durable in the artifacts. Code review selects a full or delta scope as described above, then runs all applicable lenses concurrently in fresh sessions. The foreman synthesizes the resulting findings.

Fresh, blocked-resume, and rerouted implement prompts include a capped, names-only list of tracked files that reference the spec's Affected Files and files containing identifiers named in the spec. Task artifacts under `tasks/` are excluded. Tracked generated output is excluded only when its path is marked `linguist-generated` in `.gitattributes`.

Implement prompts also carry a capped pitfalls block (24 KiB): only the Known Pitfalls and Trigger Table sections of `docs/patterns.md`, and the `docs/lessons-learned.md` entries, that match the spec's `### Affected Files`. A Known Pitfalls section with no `###` entries is included in full, whatever the Affected Files; beyond that, a spec with no parsed Affected Files selects nothing. `CANON_PATTERNS_MD_PATH` repoints the patterns doc.

**Cumulative artifacts.** `handoff.md` and `review.md` grow by section per round:
- Round 1 fills the existing template structure.
- Round 2+ APPENDS a new `## Iteration N` (handoff) or `## Round N` (review) section near the bottom.
- Earlier sections stay untouched as the cumulative record.

The append-don't-rewrite convention is enforced both in the prompts and via a comment block at the bottom of each template showing the expected shape.

**Resumed-session prompts.** The foreman receives the round number, prior handoff iteration, and this round’s findings from every lens. The foreman re-fills the AC table and appends `## Round N` to `review.md`. Implement revisions point at the prior round’s findings.

The Stage 1 AC table is redone on round 2+. Earlier AC tables were snapshots of earlier code states; a revision can fix a cited finding while regressing an unrelated AC. Every AC appears every round. ACs whose relevant code paths did not change may be marked `Met (unchanged from round N-1)` with a one-line evidence pointer rather than re-derived evidence. Implement-revision prompts are composable: after a code-review loop they point at the new `## Round N-1` of `review.md`.

**Round-3+ tightening.** When the round number reaches 3, the foreman prompt tightens synthesis only: lenses still report everything, but `optional cleanup/nit` and wording-only findings are dropped from the verdict, so only `correctness bug` and `spec gap` drive it. The review template carries the same "tightening, not exploring" note. Without this, round-by-round wording-quibble creep eats the loop budget. Only when the reviewer's instructions allow carrying test gaps, carried test gaps stay listed, and other test problems still count as correctness bugs.

## Human Reroute

`--reroute` is admitted once implementation has begun: current phase `code_review`, `qa`, or `human_review` (any status or verdict), or `implement` when implement is in progress or blocked, code review is blocked, or code review already ran in the current loop (a review round or a pre-flight rejection). In a bundle, a sibling at implement pending with no current-loop activity is admitted alongside a task that qualifies when both belong to the same non-empty task branch. Name every task of a shared-branch bundle in one reroute; a reroute that names only part of it is refused before any state changes, and the message lists the missing tasks. A task admitted as a sibling is not exempt from the amendment requirement: it needs its own Amendment section, just like the task that qualifies. Reroute sets `phases.implement.rerouted = true` so later reroute prompts read `spec.md` for new Amendment sections, establish current state from the worktree and any filled-in prior artifacts, and implement the amendment plus unfinished original ACs and earlier amendment rounds (the newest amendment wins on conflict).

**Deciding to reroute a task is a human decision.** An agent driving canon — including under `--full-send` or another autonomous mode — must obtain an explicit human decision before invoking `--reroute`; it is never something the agent infers or decides on its own initiative. `--reroute` has no interactive confirmation step of its own, so this is a documentation-level requirement, not a code-enforced one.

Write the new requirements into **`tasks/<id>/spec.md` in the active task directory** for every named task as an Amendment section — except on a spec_gap-entry reroute (every named task blocked at `code_review` with at least one `spec_gap` verdict), where only the `spec_gap` tasks need an Amendment section; approved or other non-gap siblings in the same bundle do not. If a worktree exists for the task, edit the worktree copy; edit the main checkout only before the task has a worktree. `review.md` alone is not sufficient — the spec reviewer and implementer read `spec.md` as the contract.

Full-tier reroute (any S/M/L/XL task or any `delicate` task) re-enters at the same review altitude as the original spec — `spec_review` → `plan` → `implement` — regardless of which admitted state the task was rerouted from (see the eligibility list above). The spec reviewer reviews the amendment in the context of the previously approved ACs and prior `spec-review.md`, without auditing `handoff.md`, `review.md`, or `done.md`. If the amendment is approved, the pipeline flows through to `plan` unless the operator re-armed the human spec gate first, in which case it halts at the gate. Once past `spec_review`, the author writes the current round’s plan section (`## Reroute Plan` or `## Reroute Plan Round N`) in `plan.md`, replacing that round’s section on a retry; the implementer then implements the amendment plus unfinished original ACs and earlier amendment rounds, using that reroute plan. Before `plan`, normal phase completion needs a fresh `## Amendment Review` section (`## Amendment Review Round N` from round 2) in `spec-review.md` with a checked verdict; the original review does not count, so a hand-edited or evidence-recovered reroute needs it too. Siblings marked `reroute_exempt` in a `spec_gap` bundle skip this check, as does `canon task accept <id> spec_review` for a sanctioned review.

An implement-entry reroute leaves the aborted round’s uncommitted source edits in the worktree; a modified tracked source file omitted from the handoff’s Changes table blocks the auto-commit whenever the handoff lists other uncommitted changes (if it lists none, the omitted file stays uncommitted until the QA-end check rejects it), while an untracked source file is committed only if listed. An omitted untracked source file stays out of the commit, unseen by code review, until the QA-end check rejects it. Canon’s verified `node_modules` links may appear in `git status --porcelain`. Leave them out of the Changes table because canon never commits them, unless the task removes a link that the base branch tracks; commit that removal by hand. Delete leftovers the amendment makes obsolete rather than listing them. Rerouting from `implement`, `code_review`, or a `qa` `pending`/`in_progress` entry happens before the QA-end commit, so task artifacts may still be uncommitted in the worktree. `--reroute` performs no git operation itself, so nothing is destroyed by the reroute. Do not run a manual git command that can discard uncommitted state (`reset --hard`, `checkout HEAD~N`, `stash drop`, or equivalent) in that window.

Reroute archives each named task's `review.md` to `review-prior-<n>.md` in the active task directory, where `<n>` is one greater than the highest archive number already present (or 1 when none exist). It archives every task before changing any task's `status.json`; if an archive fails, reroute aborts without mutating any member's status, while any already-completed rename remains safely preserved on disk. A `review.md` that is still the pristine scaffold is left in place and produces no archive. After archiving a filled review, reroute writes a fresh `review.md` scaffold into the task directory — from the project's `review.md` override under `tasks/_templates/` if it keeps one, otherwise from `.canon/templates/review.md` — so the code-review foreman fills the same template structure a new task starts with. If neither template exists, reroute warns and continues; the foreman then writes the file from scratch. Reroute also drops the stored `sessions.reviewer` ID (and its legacy `claude_review` fallback), so post-reroute code review starts a genuine round 1 rather than resuming a session that remembers prior rounds. Rerouted tasks’ prompts point at the newest archive when one exists; its unresolved findings remain binding unless the amendment supersedes them. Exempt siblings fall back to `review.md` when no archive exists.

If the spec reviewer returns `changes_requested` on a full-tier reroute amendment, the pipeline blocks to the human instead of routing to pipeline spec revision. The block names the rejected task's `spec.md` and `spec-review.md`; revise the amendment in `spec.md`, then re-run the normal command:

```bash
canon run <id>
```

Do **not** re-run with `--reroute` after this block. `--reroute` starts a new reroute round and increments `reroute_count`; an amendment rejection is still the same round.

A QA rerun rewrites `done.md` from scratch, so any `Acknowledged:` waiver you added to it is lost. If a check is still `human_pending` afterwards, the `human_review` gate blocks again. Review the new `done.md`, then add the waiver back if it still applies.

Fast-tier reroute is unchanged mechanically: XS, non-delicate tasks re-enter directly at `implement`. Operators may optionally append a conversational `## Reroute Plan` section to `plan.md` before rerouting; implement-reroute reads it when present and falls back to the base plan when absent.

Bare `--reroute` auto-detaches and runs the complete rerouted pipeline in the background. Stepped foreground reroutes must combine `--reroute`, `--step`, and the tier-specific expected re-entry phase in a single invocation:

```bash
# Full tier
canon run <id> --reroute --step --expect spec_review

# Fast tier
canon run <id> --reroute --step --expect implement
```

The reroute amendment convention is asymmetric: round 1 accepts a bare `## Amendment` heading, while round 2+ requires `## Amendment Round N` where `N` matches the reroute being entered. The orchestrator pre-flights `spec.md` before mutating `status.json`; if any required task is missing the required heading, the bundle aborts and the error names the task, the expected heading, and the reason. `--force` bypasses the gate and emits one warning per failing task, which is the escape hatch when you intentionally want the implementer to re-implement against the existing spec. Legacy variants like `Follow-up` and `Post-review` are no longer accepted. Do not create Amendment sections for the bless path; `canon task accept ... --reason` records `sanctioned` without changing `spec.md` or `reroute_count`.

## Shipping & Post-Merge Reconciliation

**Normal sequence**: `--pr` (push + draft PR) → mark PR ready, get it approved → `--ship` (merge + archive + cleanup, all in one). `--ship` merges the PR with the configured method (`ship.merge_method`, squash by default), deletes the remote task branch, and deletes the local branch only after tearing down the worktree that holds it, so canon controls that cleanup ordering. If you've already merged the PR externally, `--ship` detects the merge and picks up at cleanup. When the local task branch is already absent, the cleanup path can archive without forge proof. Check that the implementation has landed before using it.

Canon performs its PR operations through GitHub REST using `gh api`.

**Merge method**: Set `ship.merge_method` in the adopter-owned canon config (config.json in the .canon directory) to `squash` (default), `rebase`, or `merge`. Before any local change, `--ship` lists open PRs for the task branches and, when one exists, reads the repository merge settings through GitHub REST to confirm GitHub allows the configured method. It fails closed if the listing or repository settings cannot be read or the method is disallowed; the check is skipped when there is no open PR, including after an external merge. Rebase-merge can fail on conflicts that squash would accept. Merge-commit usually makes the protected-base pull a fast-forward; rebase-merge behaves like squash there. Rebase-merge adds several commits per task to base, including canon's QA-artifact and task-artifact commits, so changelog tools that scan `git log` will see more subjects.

**Shared-doc dirt at `--ship`**: when at least one shipped task is worktree-mode, the main checkout can carry uncommitted shared-doc dirt, most commonly telemetry rows an older engine appended. Dirty configured docs (protected, mapped, or flag-only) abort `--ship` before anything merges; the error names each file and instructs commit-or-stash, and `--force` does not bypass this gate. An uncommitted file-mode change on any shared doc, or a file mode that cannot be checked, also aborts before anything merges. Dirty telemetry files are preserved only when the uncommitted content is a byte-for-byte pure append over the HEAD copy: the suffix is backed up to disk, the working copy is reverted to HEAD, and after the archive changes are staged but before they are committed, the suffix is re-appended as an uncommitted change. If shipping stops before the archive commit, including at the merge, carry, or merge-proof step, `--ship` restores preserved telemetry appends before exiting. If a later PR fails after an earlier PR merged, the base has not been pulled and the merged tasks' worktree edits have not been carried. The retry output gives one `--ship` command for tasks merged now or earlier, another for tasks with open PRs, and an individual command for each task whose merge is unproven. Fix the reported problem before retrying the open group. Non-append telemetry dirt, or a telemetry file that cannot be read at HEAD, aborts pre-merge like configured-doc dirt. Nothing is silently discarded.

**Task worktree state at `--ship`**. A live worktree needs a valid `status.json` with valid phase entries. Restore an uncommitted broken copy from Git. If the broken file is committed and the PR has already merged, fix the worktree copy in place. Otherwise, fix and commit the file, then push the fix if the PR is open.

- **Open PR.** Ship requires the worktree to be on the task branch at the origin tip, with no uncommitted code outside the shipped task folders. Commit and push code changes to the PR or revert them. When the worktree task folder has edits to carry, ship also refuses staged and unstaged edits to that task folder in the main checkout, including edits hidden by `assume-unchanged` or `skip-worktree`. Move those edits into the worktree or revert them in the main checkout. Move ignored files out of the way if they block a path the carry adds. Ship can reuse an ignored main-checkout file that matches the addition in Git content and mode. Resolve pending checks in the worktree's `handoff.md` or add an `Acknowledged:` waiver to its `done.md`. Ship reads that copy and applies a Git-generated patch after merging. The task-folder edits reach the archive without a commit or push to the PR branch.
- **Carry stops after a merge.** If updating the local base fails, the base changed a task folder during the merge, or the patch fails, ship stops before the hook, fold, teardown, or archive. The PR is already merged and the worktree edits were not carried. Re-run `--ship` to take the merged path below, which checks the local base before cleanup. If ship reports a partially updated task folder in the main checkout, follow its restore instructions before retrying.
- **PR already merged.** This applies after an external merge or an earlier ship attempt that merged the PR. With a live worktree, ship checks the base before the phase and gate. It fast-forwards a base that is only behind and accepts an equal base. An ahead-only base can add canon scaffold or telemetry commits when its tip preserves all shipped task folders. If the base is ahead and behind, run `git rebase --autostash origin/<base>` in the main checkout, then re-run ship. If it refuses on the rebased commits, push them or rebase them off the base before retrying. `--allow-divergent-base` does not change this check. Resolve pending checks in the main checkout's `handoff.md` or add an `Acknowledged:` waiver to its `done.md`. The archive uses the main checkout's task folder, including edits already there from an interrupted carry. If task-folder edits in the live worktree differ from the main checkout, ship stops before archive and teardown and lists each file. To keep them, copy those files into the same paths in the main checkout (and apply listed deletions there), then re-run ship. To discard them deliberately, restore tracked edits in the worktree with the printed `git checkout` command, remove untracked additions, then re-run ship. If ship cannot read the worktree's task-folder state at all, it also stops before archive and teardown and leaves the worktree in place; fix the problem, or remove the worktree with the printed `git worktree remove --force` command if it holds nothing you need, then re-run ship. Worktree code omitted from the merged PR is still reported separately.
- **Neither open nor proven merged.** The existing cleanup and merge-proof checks apply. Ship checks the live worktree's status file first.

Ship open and externally merged tasks in separate invocations when the bundle has a live worktree for an externally merged task. Case-only renames are unsupported on case-insensitive filesystems.

`--ship` runs in this order.

1. Validate live worktree status files, query GitHub, verify the configured method for open PRs, and refuse mixed open and externally merged worktree bundles.
2. For open PRs, check for uncommitted code, an off-branch or behind worktree, and main-checkout edits or obstructions in task folders with a pending carry. Run the gate against the open PR's worktree.
3. Verify task branches are pushed. Classify shared-doc dirt and temporarily preserve safe telemetry appends.
4. Check out the declared base branch. For an already merged task with a live worktree, check base admission, stop if differing task-folder edits would be lost with the worktree, and check the phase and gate against the main checkout. Otherwise, run the existing base-divergence check.
5. Merge open PRs using the configured method, delete their remote branches, and update the base.
6. For open PRs with edits to carry, verify the merged task folders match their pre-merge trees. Check and apply the Git-generated patches together.
7. Run the `post-merge.sh` script in `.canon/hooks/` with Bash from the repo root if the project has one. A non-zero hook exit warns and ship continues.
8. Establish merge proof before local branch deletion and read each task's Follow-ups table. Missing or unparseable follow-ups warn without failing.
9. Fold task telemetry into the three shared logs in argument order and remove the fragments. A fold failure stops before archiving.
10. Tear down active worktrees and move each task folder to `tasks/_archive/<id>/`.
11. Stage archive changes and shared logs, re-append preserved telemetry dirt as uncommitted edits, commit and push the archive, and delete local task branches. For open or merged PRs with live worktrees, this preserves tracked task files even when Git ignores their archive names. On merged cleanup, ship warns if an ignored main-checkout file differs from the worktree's addition and Git excludes it from the archive commit.
12. Print Post-ship and Untracked follow-ups after the final Shipped line, including when resuming an externally merged task.

**`--ship` fails closed if `handoff.md` is missing at the `human_review` gate.** Closing `human_review` directly uses the same gate.

**Failure after the telemetry fold**. The fold consumes a worktree copy of a carried fragment in the same operation as the main-checkout copy when the content and mode match. It warns about any differing worktree copy and leaves it until normal worktree cleanup. A write or removal failure rolls back the shared logs and removed fragments. You can re-run ship once you fix a failure before the fold succeeds. After it succeeds, archive, commit, or push failures require manual recovery. Preserve the folded shared docs and any completed archive moves; do not reset or check out the shared docs, since the consumed fragments cannot regenerate those rows. Inspect the working tree and index, resolve the reported archive/commit/push problem, and commit and push the intended folded docs and archive changes on the declared base branch, keeping any sibling telemetry out of that commit. Complete any remaining task/archive cleanup manually as needed. Before retrying still-unarchived tasks in worktree mode, preserve their already-folded docs in a commit: the dirty-doc guard may refuse quality-row edits or classify appended metrics/lessons as sibling dirt. Do not assume a plain `--ship` retry will finish a partially archived task. If only the push failed, the `chore: archive` commit already holds the folded docs and archive moves locally: fix the push problem and run `git push origin <base>`; do not reset the local base or re-run the fold.

**Forge-proof deletion gate**: before deleting any local task branch, `--ship` requires positive merge evidence. When the `--pr` path has run, the PR number is stored in a gitignored task-local sidecar (`tasks/<id>/.pr-number`); proof requires the pinned PR to be `MERGED`, the PR base ref to match the task's `base_branch`, and the local task-branch tip to be an ancestor of, or equal to, the PR head SHA. When the sidecar is absent (tasks created before v1.11, or a worktree rebuilt without `--pr`), `--ship` falls back to a base-filtered merged-PR branch lookup, still requiring the local tip to be ancestor-or-equal to the PR head. If the PR head object cannot be materialized locally, proof is unestablished and `--ship` fails closed. If the local task branch is already absent, no proof is required because there is no local branch deletion left to protect. `--force` does not bypass this proof gate; the failure message names the manual recovery path.

**Base fast-forward**: when no PR was merged in the current run and the local base is strictly behind `origin/<base>`, `--ship` fast-forwards with `git pull --no-rebase --ff-only --no-autostash origin <base>`. For a proven external merge with a live worktree, this runs before the phase guard and gate. The forge-proof deletion gate still runs afterward.

**Base divergence guard.** Before merging an open PR, `--ship` checks for commits on local `<baseBranch>` that are absent from `origin/<baseBranch>`. `--allow-divergent-base` bypasses this check. The merged-PR rule is under "PR already merged" above.

## Customizing Canon for Your Project

Project-level customization happens in the adopter-owned agent files, when present, and the `docs/*` knowledge corpus. Edit those directly to add your project's rules, patterns, and decisions. The pipeline reads the protected `docs/*` corpus on session start and gets phase-specific guidance just in time through prompt templates and skills; it does not read adopter agent files.

Task templates are managed by canon — `canon upgrade` overwrites `.canon/templates/*`. To customize a template for your project without losing your changes on upgrade, copy it to `tasks/_templates/<file>` — `canon task new` checks there first and falls back to `.canon/templates/`.

## Related References

- `AGENTS.md` / `CLAUDE.md` — adopter-owned operator context, when present.
- Canon skills and prompt templates — reusable phase guidance delivered just in time.
- `docs/patterns.md` — implementation patterns and Known Pitfalls.
- `docs/decisions.md` — settled architectural decisions.
- `/canon-pipeline` — command patterns and snag-recovery flows for operating the pipeline.
- `/canon-spec-review` — adversarial pre-pipeline spec review (multi-agent fan-out); strongly recommended after authoring any spec with logic to vet.
