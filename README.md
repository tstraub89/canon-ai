# Canon

![Canon](public/canon-logo.webp)

[![npm version](https://img.shields.io/npm/v/canon-ai.svg)](https://www.npmjs.com/package/canon-ai)
[![CI](https://github.com/tstraub89/canon-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/tstraub89/canon-ai/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **The law your agents work under.**
>
> A spec-first, multi-agent coding pipeline you drop into any repo.

> **Affiliation notice:** Canon is an independent open-source developer tool for orchestrating AI coding agents. It is not affiliated with, endorsed by, sponsored by, or otherwise connected to Canon Inc., Canon U.S.A., or their camera, printer, imaging, or other product lines. It does not control or interact with Canon hardware.

---

## Quick start

```bash
npm install -g @anthropic-ai/claude-code @openai/codex canon-ai

cd your-project
canon init          # scaffold canon into the repo
```

Codex CLI is needed for the default `mixed` provider and for `/canon-inline-review`. For Claude-only pipeline runs (`CANON_PROVIDER=claude`), `npm install -g @anthropic-ai/claude-code canon-ai` is enough. `/canon-inline-review` always runs `codex exec review`; without Codex, use a separate fresh review session on your agent (for example, Claude Code's built-in `/code-review` if you use Claude) for inline work instead. When Gemini holds a role, install the Antigravity CLI (`agy`) and sign in once in an interactive session. The default `gemini` preset also uses Claude Code.

Open your coding agent in `your-project` and run `/canon-init` to generate the `docs/` knowledge corpus, then:

```bash
canon task new my-first-feature "Short description"
canon run my-first-feature
```

Needs Node 24.x or 26.x and git. See [Getting started](#getting-started) below for prerequisites, permission allowlists, and the trust model before running this on a repo you care about.

## What this is

Canon is an opinionated workflow framework for AI-driven software development. It encodes a hard-won discipline — accumulated over many shipped features and many post-mortems — into scripts, templates, and rules carried out by pipeline roles, with a human as the final arbiter.

The goal: make AI coding agents reliably ship correct, on-spec, well-reviewed work without constant babysitting. Not "the agents do everything" — **the agents do the right thing, and the human catches what they miss, and over time the rules absorb every miss so the next miss never happens**.

![Canon framework](public/canon-framework.webp)

That accumulation is the canon. The protected docs corpus, the phase prompts, and the `/canon-*` skills carry the rules — not adopter agent files. Agents auto-load their own agent file at session start, and canon layers its operating rules just in time through prompts, skills, and docs. When a rule is violated and a bug ships, the lesson goes into `docs/lessons-learned.md` and eventually gets promoted into the canon, so the next agent can't make the same mistake.

## Why it exists

LLMs are extraordinary at writing code. They're mediocre at:

- **Knowing when to ask vs. assume**
- **Holding the full context of a project's conventions in their head over a long session**
- **Catching their own scope creep, dropped requirements, or silent regressions**
- **Distinguishing settled architectural decisions from open questions**

Canon is what happens when you treat those failure modes as engineering problems instead of "well, AI is what it is" shrugs. Each one gets a structural answer:

| Failure mode | Canon's answer |
|---|---|
| Agent jumps to implementation before requirements are clear | **Spec phase** before code, written conversationally with grilling for non-trivial tasks |
| Agent silently drops a requirement | **Two-stage code review** — Stage 1 is a spec-compliance gate that fails the whole review if any AC is missing from the cross-reference table |
| Agent reinvents an existing pattern | **`docs/patterns.md` trigger table** + pitfalls and lessons selected by spec Affected Files and injected into implement prompts; a Known Pitfalls section without `###` entries is injected whole except blockquotes and index tables, and a directory in Affected Files selects pitfalls citing paths inside it |
| Agent re-debates a settled decision | **`docs/decisions.md`** — agents read, don't re-propose |
| Agent forgets a past mistake | **`docs/lessons-learned.md`** — distilled cross-task wisdom that promotes into permanent rules over time |
| Reviews loop forever on the same disagreement | **Auto-block on runaway review loops** — per-size caps (see `pipeline-policy.ts`), escalation to human after the cap |
| Spec drift between conversation and pipeline | **File-based handoff protocol** — every artifact lives in `tasks/<id>/`, no copy-pasting |
| Sensitive surfaces (auth, payments) get refactored on theoretical grounds | **`delicate: true` flag** that moves spec review, implementation, and the external cold lens to the XL cells (the full Codex model in mixed mode, the strong Gemini family in Gemini mode) and triggers extra review discipline |

## How it works

Canon runs work through these pipeline roles:

- **Author / architect** writes specs and plans.
- **Spec reviewer** reviews specs on full-tier tasks.
- **Implementer** writes code and handoff reports.
- **Code reviewer** is a foreman over independent lenses.
- **QA** writes the completion summary.

### Roles and providers

**Providers.** Set `CANON_PROVIDER` to `mixed` (default), `claude`, `gemini`, `codex`, `agy` or `agy-codex`. The latter three work without Claude. `agy-codex` uses Gemini for author, code review and QA, with Codex for spec review, implementation and the cold lens. The optional `roles` section in the main checkout's .canon/config.json overrides individual roles and the ordered `cold_reviewers` list. An empty list runs only the anchored lens on the reviewer's backend. Canon builds the effective `RoleConfig` from the task's pinned preset on every run. Switch a task with `canon task set <id> provider <preset>`. Configured `roles.spec_reviewers` runs parallel spec-review lenses whose `spec-review-lens-<backend>.md` evidence is synthesized by the spec reviewer. The default empty list keeps a single review session. [Provider Selection](docs/pipeline-orchestrator.md#provider-selection)

Review boundaries use independent sessions. A split across backends adds a different model family, and configured cold lenses review without spec context.

A **human** is the product owner: approves specs, runs final behavioral tests, ships.

The orchestrator drives this. For each task:

```
spec → spec_review → plan → implement → code_review → qa → human_review
```

The human gates between `spec_review` and `plan` — they approve the spec before the pipeline advances to implementation. Within the chain: automatic loops on `changes_requested` verdicts, model selection by task size, optional git-worktree isolation, session resumption across phases, and auto-block on runaway loops. See `docs/pipeline-orchestrator.md` for the full mechanics.

The pipeline supports two tiers:

- **Fast tier** (XS tasks that are not `delicate`): spec + plan in one author session; skip the `spec_review` phase, and the human gate replaces it.
- **Full tier** (S / M / L / XL / delicate tasks): every phase runs separately, and the spec reviewer checks specs before they reach the human.

`delicate: true` promotes any task to full tier and upgrades the model and effort for spec, plan, and code review, plus moves spec review, implementation, and the external cold lens to their XL cells (the full Codex model in mixed mode, the strong Gemini family in Gemini mode); QA stays on its regular cells. Set it with `canon task set <task-id> delicate true`. Use it for sensitive surfaces — auth, payments, persistent storage, anything where a regression has unbounded blast radius.

A single command runs a task end-to-end:

```bash
canon run <task-id>
```

`--step --expect <phase>` runs one phase with a phase-mismatch guard. `--pr` pushes and opens a draft PR at `human_review`. For an existing open PR, it replaces the body from `CANON_PR_BODY` or a populated single-task `pr-body.md`, overwriting edits made on GitHub; otherwise it leaves the body unchanged. `--ship` runs *after* PR approval — it merges the PR with the configured method (squash by default; see `ship.merge_method`), deletes the branch, tears down the worktree, archives the task, pulls the base branch, and lists done.md follow-ups left to write or decide. When it does the merge, it also archives task-folder edits made in the worktree (no commit needed); after a hand merge it archives the main checkout's merged copy instead and warns about worktree edits it leaves out. For an open PR it first refuses uncommitted code outside the task folder, a worktree that is not at the PR branch tip, and conflicting main-checkout task-folder edits; each refusal names the next command. If you already merged the PR by hand, `--ship` still does the cleanup. `--reroute` resets a task once implementation has begun: current phase `code_review`, `qa`, or `human_review` (any status or verdict), or `implement` when implement is in progress or blocked, code review is blocked, or code review already ran in the current loop (a review round or a pre-flight rejection). In a bundle, a sibling at implement pending with no current-loop activity is admitted alongside a task that qualifies when both belong to the same non-empty task branch. Full-tier tasks (S/M/L/XL or delicate) re-enter at `spec_review`, fast-tier tasks (XS) re-enter at `implement`. `--full-send` skips the spec gate and auto-opens a draft PR on clean QA. `--dry-run` prints planned phases without spawning agents.

Multiple task IDs in one invocation activates **bundle mode** — `canon run id1 id2 id3` runs all tasks together per phase under a single review loop with one commit history and one PR. Any full-tier task in the bundle promotes the entire bundle to full tier.

## Getting started

### Prerequisites

- **Node 24.x or 26.x**
- **git**
- **Claude Code (≥ 2.1.72)** when Claude holds a role. Install it with `npm install -g @anthropic-ai/claude-code`.
- **Antigravity CLI** when Gemini holds a role. Install `agy` and sign in once in an interactive session.
- **Codex CLI** when Codex holds a role or you use `/canon-inline-review`. Install it with `npm install -g @openai/codex`.
- **gh** (needed for `--pr` and `--ship`; not for `--push` or plain `canon run`) — `brew install gh && gh auth login`

### Install

```bash
npm install -g canon-ai
```

Or install straight from GitHub:

```bash
npm install -g --install-links github:tstraub89/canon-ai
```

> When installing from GitHub, `--install-links` is required because npm otherwise symlinks the global install to its git cache rather than copying the committed `dist/`, which leaves the `canon` bin pointing at a transient path and command-not-found after the install reports success. The flag packs+installs as a regular dependency, which is what you want for a stable global CLI.

> **Updating.** Once installed, use `canon update` rather than re-running `npm install` by hand — it resolves the exact install this binary is running from and installs the latest release from the npm registry by default. Use `--channel main` or `--ref <ref|sha>` for a GitHub development commit; each update records what it installed in `provenance.json` under `.canon` for future tooling to read. A project-local update pins the exact version (`--save-exact`); a global update has no manifest to pin.

### Shell completion

Add the line for your shell to its startup file. For zsh, put the line after `compinit`.

- bash (`~/.bashrc`): `eval "$(canon completion bash)"`
- zsh (`~/.zshrc`, after `compinit`): `eval "$(canon completion zsh)"`
- fish (`~/.config/fish/config.fish`): `canon completion fish | source`
- tcsh: run `canon completion tcsh > ~/.canon-completion.tcsh` once, then add `source ~/.canon-completion.tcsh` to `~/.tcshrc`. A multi-line script does not survive backtick `eval`.

### Set up in a repo

```bash
cd your-project

# Install canon into this repo
canon init
```

`canon init` installs the canon task templates and `.canon/version`, agent skills under `.agents/skills/` (mirrored under `.claude/skills/` for Claude Code), the interactive spec-review lens under `.claude/agents/`, the guard hook, `scripts/docs-refs-check.mjs`, the `.gitignore` runtime block, the pipeline-orchestrator doc, and the `docs/` stubs in your project. Open your coding agent in your project directory and run `/canon-init` to start the interactive setup. The skill explores your codebase — one question at a time, with recommended answers — and generates the `docs/` knowledge corpus tailored to your project. If you want agent files, generate them separately with the built-in `/init` in Claude Code or Codex; those files are adopter-owned and canon does not scaffold, modify, or read them.

### Generate your agent files with the built-in `/init`

After setup, generate your agent files with the built-in init command for your tool. Claude Code's `/init` produces `CLAUDE.md`; Codex's init produces `AGENTS.md`. These files are high-level codebase overviews that each agent auto-loads at session start.

Optional consolidation: put the shared overview once in `AGENTS.md` and make `CLAUDE.md` import it with a single line:

```text
@AGENTS.md
```

Then append only Claude-specific operator norms below the import. Claude Code expands `@path` imports into context at launch, and Codex auto-loads `AGENTS.md` natively, so both agents converge on one shared overview while operator-only norms stay out of Codex's context.

The other installed skills (auto-trigger on natural-language phrases — see each skill's frontmatter for the trigger set):

| Skill | When it fires |
|---|---|
| `/canon-spec` | Authoring a new task — "let's add X", "start a task for…" |
| `/canon-spec-review` | Pre-flighting a spec before invoking the pipeline; strongly recommended after authoring any spec with logic to vet |
| `/canon-inline-review` | Independent cross-review of inline or below-pipeline changes before commit or PR |
| `/canon-sweep` | Triaging `docs/lessons-learned.md` — promote, keep, or prune, human-approved |
| `/canon-prune` | Pruning the permanent docs (patterns, decisions, architecture, agent files) — delete, relocate, or merge rules, human-approved; about monthly |
| `/canon-pipeline` | Driving an existing task forward (`canon run`, `--pr`, `--ship`, recovery) |
| `/canon-status` | "Where are we?" — surfaces phases and blockers across in-flight tasks |
| `/canon-changelog` | Drafting release notes (projects that version their releases) |

After setup:

```bash
# Create your first task (write the spec with your coding agent)
canon task new my-first-feature "Short description"

# Run the pipeline
canon run my-first-feature
```

Run `canon doctor` after install to verify your effective roles and environment. It checks Node and git, Claude Code's version when required, the skills under `.agents/skills/` and the `.claude/skills/` mirrors when Claude settings apply, and whether each instruction file an agent loads mentions canon (see Discovery nudge below). Recommended permissions, Claude guard-hook registration and local-settings gitignore checks run when Claude settings apply; Codex CLI and Antigravity guard-hook checks run when those backends are required. Doctor also checks project config and installed templates, plus the provider-specific Codex or Gemini tools and settings. It checks the default preset for new tasks with the main-checkout role overrides. Existing tasks keep their preset pins.

### Discovery nudge (recommended)

Add the following to `AGENTS.md`. If `CLAUDE.md` is standalone (does not import `@AGENTS.md`), Claude Code never loads `AGENTS.md`, so add it to `CLAUDE.md` or add `@AGENTS.md` as the first line of `CLAUDE.md`:

```text
This project uses canon, a spec-first multi-agent pipeline.
Route new features / fixes / refactors through the canon skills.
Start with `/canon-spec` rather than implementing directly.
```

Keep canon mentions in agent files and docs at a high level: that the project uses canon, and how and when (which skills or flows to use for what, and where the project's own canon conventions live). Don't copy canon's mechanisms (what canon injects into prompts, how phases route, what a gate checks, which files canon reads) into them: canon's own docs carry those, and a copy goes stale when canon changes.

### Independent review for inline work

For below-pipeline changes or trivial inline work, do not self-review. Use `/canon-inline-review` for an independent cross-review before committing, or `codex review` if you are not running canon. Without Codex (for example, `CANON_PROVIDER=claude` with no Codex CLI installed), run Claude Code's built-in `/code-review` in a fresh session instead; it is a separate Claude session, not a second model family.

### Skip the permission prompts (optional)

If you run Claude Code in auto mode you'll see few prompts regardless; this allowlist matters most in the default permission mode, and `canon doctor` checks your coverage against it.

Canon drives a lot of `git`, `gh`, `codex`, and `npm` invocations, plus short shell pipelines for inspecting task state (`cat tasks/X/status.json | jq '.phases'`). To avoid a Claude Code permission prompt on every step, drop these into `.claude/settings.json` under `permissions.allow`:

```json
{
  "permissions": {
    "allow": [
      "Bash(git *)",
      "Bash(gh *)",
      "Bash(sed *)",
      "Bash(awk *)",
      "Bash(ls *)",
      "Bash(find *)",
      "Bash(fd *)",
      "Bash(cat *)",
      "Bash(head *)",
      "Bash(tail *)",
      "Bash(grep *)",
      "Bash(rg *)",
      "Bash(wc *)",
      "Bash(echo *)",
      "Bash(tr *)",
      "Bash(xargs *)",
      "Bash(tee *)",
      "Bash(jq *)",
      "Bash(npm run *)",
      "Bash(npm test)",
      "Bash(npm test *)",
      "Bash(npm audit)",
      "Bash(npm audit *)",
      "Bash(npm ci)",
      "Bash(npm ci *)",
      "Bash(npx canon *)",
      "Bash(npx tsc *)",
      "Bash(canon *)",
      "Bash(codex *)",
      "Skill(canon-init)",
      "Skill(canon-spec)",
      "Skill(canon-spec:*)",
      "Skill(canon-pipeline)",
      "Skill(canon-pipeline:*)",
      "Skill(canon-status)",
      "Skill(canon-status:*)",
      "Skill(canon-changelog)",
      "Skill(canon-changelog:*)",
      "Skill(canon-spec-review)",
      "Skill(canon-spec-review:*)",
      "Skill(canon-inline-review)",
      "Skill(canon-inline-review:*)",
      "Skill(canon-sweep)",
      "Skill(canon-sweep:*)",
      "Skill(canon-prune)",
      "Skill(canon-prune:*)"
    ]
  }
}
```

> The shell-tool entries above (`cat`, `head`, `grep`, `wc`, …) are for **pipeline composition**, not raw file reads. Claude prefers its built-in `Read` / `Glob` / `Grep` tools when fetching a file's contents or searching the codebase; the bash equivalents only get reached for when commands need to be chained (e.g., `cat foo.json | jq '.bar'`, `git diff | grep "version" | head -20`).

Claude Code creates `settings.json` on first use — check what's already there before pasting. For a personal "full send" allowlist that doesn't get committed, use your local Claude Code settings file (and make sure it is gitignored — `canon doctor` will warn you if it isn't).

### Guard hooks (recommended)

`canon init` installs `.claude/hooks/canon-guard.mjs`, and `canon upgrade` keeps it current. Canon never writes adopter hook configuration, so registering the hook is optional. When registered, it redirects Claude Code, Codex CLI and Antigravity away from three pipeline bypasses:

- Direct edits to `tasks/<id>/status.json`: use the matching `canon task phase`, `canon task set`, `canon task accept`, or `canon task reset-*` command; if none covers the change, give the human the exact edit.
- Piping `canon run` (except `--dry-run` / `--help`) or `canon watch`, or polling `.canon-run.log`: run `canon run <id>` bare, then `canon watch <id>` without a pipe (and run synchronous `--pr` / `--push` / `--ship` / `--step` / `-1` / `--expect` commands unpiped).
- Any `gh pr merge` on a `task/*` PR (squash, rebase, or merge commit): use `canon run <id> --ship`, naming every task of a bundle (the hook lists the tasks whose `status.json` records that branch). `--ship` uses the project's configured method (`ship.merge_method`, squash by default). To merge by rebase or merge commit, edit `.canon/config.json` to set `ship.merge_method` to `rebase` or `merge`; the hook's deny message says so.

To register it, merge this block into the existing `hooks` key in `.claude/settings.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash|Edit|Write|MultiEdit",
        "hooks": [
          {
            "type": "command",
            "command": "test -f \"$CLAUDE_PROJECT_DIR/.claude/hooks/canon-guard.mjs\" && node \"$CLAUDE_PROJECT_DIR/.claude/hooks/canon-guard.mjs\" || true",
            "timeout": 10
          }
        ]
      }
    ]
  }
}
```

#### Codex CLI

Merge this block into the root of the project-scoped `<project>/.codex/hooks.json` (or merge its `PreToolUse` entry into an existing `hooks` key). Codex requires approval of new or changed hooks through `/hooks`; inline `[hooks]` in `<project>/.codex/config.toml` is not checked here.

```json
{
  "hooks": {
    "PreToolUse": [{
      "matcher": "Bash",
      "hooks": [{
        "type": "command",
        "command": "root=$(git rev-parse --show-toplevel 2>/dev/null); test -n \"$root\" && test -f \"$root/.claude/hooks/canon-guard.mjs\" && node \"$root/.claude/hooks/canon-guard.mjs\" || true",
        "timeout": 10
      }]
    }]
  }
}
```

Codex Bash shell rules are covered; `apply_patch` is not covered because its hook payload has not been verified.

#### Antigravity

Merge this project-scoped hook into `<project>/.agents/hooks.json`. Antigravity runs the command from `.agents/`, so the relative script path is intentional.

```json
{
  "canon-guard": {
    "PreToolUse": [{
      "matcher": "run_command|write_file|edit_file",
      "hooks": [{
        "type": "command",
        "command": "test -f ../.claude/hooks/canon-guard.mjs && node ../.claude/hooks/canon-guard.mjs || true",
        "timeout": 10
      }]
    }]
  }
}
```

The `write_file` / `edit_file` hook payload has not been verified live. `canon doctor` checks the script and registration for the required backends and prints the matching snippet. Claude's Windows PowerShell tool gets only the Edit/Write/MultiEdit `status.json` rule. This is a guardrail against habit, not a security boundary.

### Trust model

Pipeline sessions run headlessly by default. Sessions opened with `--interactive` follow your own permission settings. During code review, `--interactive` opens the foreman session and every lens still runs headlessly. Claude lenses deny `Edit`, `Write` and `NotebookEdit` through `--disallowedTools` and follow read-only instructions for Bash. Codex lenses use a read-only sandbox, including the cold `codex exec review` invocation. Gemini lenses rely on read-only prompt instructions.

- **Claude Code sessions run with `--dangerously-skip-permissions`.** Every tool call is auto-approved. This is required today because a headless session cannot answer prompts, and your project's validation commands (test suites, builds, linters) cannot be allowlisted in advance. Without additional confinement, a session can run anything your user account can run. Claude spec review and implementation also run under `--dangerously-skip-permissions`, with no OS-level write confinement unless you opt into the Claude sandbox below.
- **Headless Codex sessions outside the lenses use the workspace-write sandbox.** Codex's OS-level sandbox confines those runs' writes to the directory canon launches them in, plus temporary directories such as `/tmp` and `$TMPDIR`: the task worktree once one exists, otherwise the main checkout (a task's first spec review runs before its worktree is created, and `worktree: false` tasks never get one). Network is off unless your Codex config enables it. On Linux, network off also blocks Unix-domain sockets, so Node subprocess piped output and tools such as the `tsx` CLI fail with `EPERM`. Set `network_access = true` under `[sandbox_workspace_write]` in `$CODEX_HOME/config.toml` (or `~/.codex/config.toml` when `CODEX_HOME` is unset or empty) to fix this; that also enables network access for those runs. Interactive Codex sessions inherit your Codex sandbox settings.
- **Under that sandbox, Codex usually cannot write through the worktree's dependency links.** A task worktree's root `node_modules`, and each eligible npm workspace's `node_modules`, is a symlink to the main checkout's. When the link's target lies outside the sandbox's writable roots (the usual case), tools that keep caches there fail with `EPERM` or `EROFS`; reading dependencies is fine. Move those caches into a gitignored folder inside the project, for example `.cache/`:
  - TypeScript `tsc -b`: set `tsBuildInfoFile` to a path such as `./.cache/tsc/app.tsbuildinfo` instead of `./node_modules/.tmp/…`.
  - Vite's dependency cache: set `cacheDir: '.cache/vite'` in the Vite config.
  - Vite's default config loader bundles an ESM config into `node_modules/.vite-temp`, and no setting moves it. Run Vite with `--configLoader native` (or pass `configLoader: 'native'` in the inline config of Vite's JavaScript API) to import the config without that file, for configs the native loader supports. Setting it inside the config file is too late; the file has already been loaded.

  If an agent needs its own install (for example, the branch changes the lockfile), it must first delete every dependency symlink the install can touch: the root `node_modules` and each workspace's. That leaves real, gitignored `node_modules` directories in the worktree, which worktree removal deletes. Installing through a link can empty the main checkout's `node_modules` (`npm ci` does so through the root link, and `npm install` can through a workspace link), so never widen the sandbox to a link's target. If the install leaves a workspace's `node_modules` absent (the new lockfile hoists its dependencies), the next implement entry links it to the main checkout's again; create an empty directory there to keep it local. A sandboxed install needs network access (see above) unless the cache already holds every package, and a writable package-manager cache: npm's default `~/.npm` lies outside the sandbox, so point it inside the worktree, for example `npm ci --cache .cache/npm`.
- **Worktrees separate branch state by convention, not by enforcement.** Each task, or each bundle when you pass several task ids together, gets its own worktree and branch, and the pipeline's dirty-tree gates inspect the active worktree at phase boundaries. But Claude sessions are also given the main checkout via `--add-dir` and run with permissions skipped, so nothing stops a session from writing there, and an unrelated file dropped into the main checkout is not something those gates look for; tasks with `worktree: false` run in the main checkout outright. Validation commands run with your normal privileges.
- **Budget caps bound cost, not access.** Each headless Claude phase runs with `--max-budget-usd`; hitting the cap stops the session. It does not narrow what the session may do beforehand, and interactive sessions (`--interactive`) run uncapped.
- **Gemini headless runs pass `--dangerously-skip-permissions` and `--mode accept-edits`.** Canon leaves sandboxing to your agy settings. Canon pins the model and those two flags. Saved sandbox, agent, MCP, plugin and deny-rule settings remain yours. Keep canon, git and test commands allowed. Interactive agy requires a terminal on stdin and stdout. It uses your saved permission and mode, and can fall back to another model. Check the model it shows.
- **Your code goes to the model vendors.** A phase or lens sends prompts and repository context through the backend that runs it. Claude uses Anthropic, Codex uses OpenAI, and Gemini uses Google. The relevant account terms apply.
- **Git side effects need a flag.** The pipeline never pushes, opens PRs, merges, or publishes on its own. `--pr` pushes the task branch and opens a draft PR, stopping at `human_review`. `--ship` merges that PR with the configured method (squash by default; see `ship.merge_method`); it checks the task's phase, not whether anyone approved, so PR approval is your prerequisite (or your branch protection's), not something canon enforces. `--full-send` skips the human spec gate and opens the draft PR on clean QA, still stopping before merge. `--pr`, `--push` and full-send first push canon's own unpushed scaffold and telemetry commits on the base, creating it on origin if missing when every local-only commit is canon-safe or already published. Other unpushed base commits block unless `--allow-divergent-base` is set; that escape does not apply to a missing remote base. On a `delicate` task, `--full-send` refuses without `--force`.

#### Optional: Claude Code sandbox

This is opt-in; canon neither scaffolds nor requires it. Merge this setting into `.claude/settings.json`:

```json
{
  "sandbox": {
    "enabled": true,
    "autoAllowBashIfSandboxed": true,
    "allowUnsandboxedCommands": false,
    "excludedCommands": []
  }
}
```

Add validation commands that need system paths and must run unsandboxed to `excludedCommands`. Under canon's headless flags, as observed on Claude Code 2.1.312, the sandbox confines Bash subprocesses only: Bash writes outside the working directory and temp directory were blocked, but Claude's built-in file edit tools are not covered. Network is not confined in canon's headless runs because `--dangerously-skip-permissions` auto-approves the sandbox's network prompts, even when `network.allowedDomains` is set. Without `allowUnsandboxedCommands: false`, a session can step outside the sandbox through the `dangerouslyDisableSandbox` escape hatch and be auto-approved. The probe ran in a plain repository; canon also gives headless Claude sessions the main checkout via `--add-dir`, and whether sandboxed Bash may write there, or whether git in a linked worktree still works, was not tested. Behavior may change between Claude Code releases.

Run canon on repositories where you would be comfortable running your test suite unattended. If that is not your situation, keep it to a machine or container scoped for the purpose. An opt-in Claude sandbox for shell commands exists above. A verified default that replaces the blanket permission skip is still on the roadmap; the constraint to solve is that adopter validation commands legitimately need network and system access a sandbox may block. Security reports go through [SECURITY.md](SECURITY.md).

### Key commands

| Command | What it does |
|---|---|
| `canon init` | Install canon into the current repo. Refuses symlinks at destination files or parent directories; replace them with regular files/directories first. |
| `canon doctor` | Verify environment and canon setup — Node, git, required agent CLIs, canon skills under `.agents/skills/` (and `.claude/skills/` mirrors when Claude settings apply), Claude settings and guard-hook checks when Claude settings apply, plus Codex CLI and Antigravity guard-hook checks when those backends are required, project config, and that the instruction files each agent loads mention canon. |
| `canon completion <shell>` | Print a completion script for bash, zsh, fish, or tcsh; see Shell completion. |
| `canon task new <id> "Title" [--base <branch>]` | Scaffold a new task from templates |
| `canon task status <id>` | Show full `status.json` detail for a task. |
| `canon task list` | Show all tasks and their pipeline phase |
| `canon task phase <id> <phase> <status> [verdict]` | Advance a task phase manually (`verdict` applies to `spec_review`/`code_review`) |
| `canon task accept <id...> <phase> [--reason "<text>"] [--force]` | Accept a manually-committed `implement` phase outside the pipeline (e.g. after a manual recovery commit), or sanction a `spec_review` / `code_review` verdict with an audit reason (`--reason` is required for those two). `--force` bypasses the missing-verdict and dirty-tree guards. |
| `canon task set <id> <field> <value>` | Set task metadata (`title`, `task_size`, `delicate`, `worktree`, `base_branch`, `human_spec_gate`, `provider`). |
| `canon task reset-spec-review <id>` / `canon task reset-code-review <id>` | Reset an auto-blocked review loop. |
| `canon task post-merge-sync [<branch>]` | Reconcile the local branch after a PR merge. |
| `canon run <id>` | Run the full pipeline for a task. Auto-detaches into its own session when stdout is not a TTY (so harness/process-group kills don't take it down); opt out with `CANON_NO_DETACH=1`. |
| `canon run <id> --step --expect <phase>` | Run one phase then stop, with a phase-mismatch guard |
| `canon run <id> --pr` | Push branch and open a draft PR (at `human_review`). For an existing open PR, replace its body from `CANON_PR_BODY` or a populated single-task `pr-body.md`, overwriting edits made on GitHub; otherwise leave it unchanged. |
| `canon run <id> --push` | Push branch only, no PR |
| `canon run <id> --reroute` | Reset a task once implementation has begun: current phase `code_review`, `qa`, or `human_review` (any status or verdict), or `implement` when implement is in progress or blocked, code review is blocked, or code review already ran in the current loop (a review round or a pre-flight rejection). In a bundle, a sibling at implement pending with no current-loop activity is admitted alongside a task that qualifies when both belong to the same non-empty task branch. Requires the next amendment section (`## Amendment`, then `## Amendment Round N`) appended to `spec.md` first; full-tier re-enters at `spec_review`, fast-tier at `implement`. |
| `canon run <id> --full-send` | Skip the spec gate and auto-open a draft PR after clean QA |
| `canon run <id> --ship` | After PR approval: merge with the configured method (squash by default; see `ship.merge_method`), delete branch, tear down worktree, archive the task, pull base branch, and list done.md follow-ups left to write or decide. When it does the merge, archives task-folder edits made in the worktree (no commit needed); after a hand merge it archives the merged copy and warns about worktree edits it leaves out. For an open PR it first refuses uncommitted code outside the task folder, a worktree that is not at the PR branch tip, and conflicting main-checkout task-folder edits; each refusal names the next command. If the PR was already merged by hand, `--ship` still does the cleanup. |
| `canon run <id> --interactive` (`-I`) | Open interactive agent sessions instead of non-interactive ones (every `code_review` lens runs headlessly before the foreman opens). |
| `canon run <id> --force` | Bypass operator-confirmation gates after you have verified the situation; the full list is in `docs/pipeline-orchestrator.md`. |
| `canon run <id> --allow-divergent-base` | At `--push`, `--pr`, and `--ship`, bypass only the commit-divergence block when local `<base>` has commits not yet on `origin/<base>`. |
| `canon run <id> --dry-run` | Print each planned phase and exit without spawning any agent |
| `canon watch <id> [--until <phase>] [--timeout <dur>] [--follow]` | Block on a detached run until it settles, then print one summary line (exit 0 healthy stop, 2 usage/read error/nothing to watch/ambiguous PID/launch-window timeout, 3 auto-block, 4 death, 5 timeout). |
| `canon stop <id>` | Stop a detached canon run (SIGTERM → SIGKILL after 10s). Waits up to 30s — override via `CANON_STOP_WAIT_MS` — for the orchestrator's first heartbeat to verify the PID before signaling. |
| `canon upgrade` | Sync vendored canon-owned files to match the installed version. It does not touch adopter-owned `AGENTS.md` or `CLAUDE.md`. Refuses to overwrite canon-owned targets that are locally modified, untracked but present, or whose git state cannot be verified unless `--force` is set. Symlinks at destination files or parent directories are refused even with `--force`; replace them with regular files/directories first. Use `--check` (or `--dry-run`) to preview, `--no-stage` to skip the auto-`git add`. |
| `canon update` | Update the canon-ai package itself. Targets the install's own root (never the invocation directory) and installs the latest final release from npm by default. `--channel main` / `--ref <ref\|sha>` install a pinned GitHub development commit instead. Writes `provenance.json` in `.canon` after a successful install — recorded for future tooling, nothing reads it yet. |

Full `canon task` subcommand reference is in `docs/pipeline-orchestrator.md`.

### Customizing task templates

Task templates live in `.canon/templates/` and are managed by canon — `canon upgrade` overwrites them. To customize a template for your project, copy it to `tasks/_templates/`:

```bash
cp .canon/templates/spec.md tasks/_templates/spec.md
# edit tasks/_templates/spec.md — add your validation commands, project-specific sections, etc.
```

`canon task new` checks `tasks/_templates/` first and falls back to `.canon/templates/`. Files in `tasks/_templates/` are never touched by `canon upgrade`.

After upgrading, check whether structural changes landed in the canonical template that you should incorporate into your override:

```bash
diff .canon/templates/spec.md tasks/_templates/spec.md
```

See `.canon/README.md` for a quick reference.

### Configuring docs freshness

Create an adopter-owned `.canon/config.json` to tell QA which docs to keep current:

```json
{
  "docs_freshness": {
    "protected": ["docs/architecture.md", "docs/codebase-map.md"],
    "paths": {
      "api/**": ["docs/api-contract.md", "docs/environment-variables.md"],
      "**": ["docs/ROADMAP.md", "AGENTS.md"]
    },
    "flag_only": ["AGENTS.md"]
  }
}
```

`protected` **replaces** the defaults: architecture, codebase-map, patterns,
product-context, and decisions. Omit it to keep those defaults; use `[]` to clear
them. Add docs through `paths`, using `"**"` to check one on every task.
Globs support `**`, `*`, `?`, and `{a,b}`; wildcards match dotfiles and hidden
directories too. Brace alternatives must be one level and stay within a single
path segment; nested braces and alternatives containing slashes are unsupported.
Keys match file paths: use a glob such as `api/**` rather than a directory-only
key ending in a slash. QA scans mapped docs when the task's committed diff matches,
while every mapped doc stays eligible for QA commits across later review rounds.

`flag_only` removes docs from QA's edit permission. When selected by the protected
set or a matching mapping, QA reports stale statements in a **Docs drift** section
of the QA summary instead. An implementer may still edit a flag-only doc explicitly
listed in the spec's Affected Files.

`canon init` does not create this file and `canon upgrade` leaves it alone.
Commit the config before starting worktree-isolated tasks: each worktree reads its
branch's docs-freshness/ship settings, so uncommitted main-checkout changes are not available there. Canon reads the `roles`, `codex`, `agy` and `code_review` sections from the main checkout.
Invalid docs-freshness/ship settings stop their consumers, including reroute and ship,
and fail the docs-freshness check in `canon doctor`. Invalid Codex settings fail the
separate Codex config check when the effective roles include Codex or exclude agy.
Plain `--ship` skips those settings. Invalid `code_review` settings fail the
Code review config check and stop runs, including dry runs. Plain `--ship` skips both the role and code review checks.
Malformed main-checkout JSON stops startup and any applicable policy lookup during a run. Doctor reports
invalid config in the affected checks. Unknown keys warn. Telemetry files and task-artifact paths cannot be
configured. Without a config, the default protected set applies.

### Configuring Gemini models

Set `agy.models.light` or `agy.models.strong` in the main checkout's `.canon/config.json`. The defaults are `gemini-helium` and `gemini-4-neon`. Nonblank `AGY_MODEL_LIGHT` and `AGY_MODEL_STRONG` take precedence. Use a `gemini-` family and let canon append the effort.

```json
{
  "agy": { "models": { "strong": "gemini-helium" } }
}
```

Doctor checks catalog presence. Sign in once in an interactive `agy` session. Gemini code review pins all diff ranges to the reviewed head. See [Gemini settings](docs/pipeline-orchestrator.md#gemini-settings) for model defaults, configuration and permissions.

### Configuring the merge method

Set `ship.merge_method` to `"squash"`, `"rebase"`, or `"merge"` in the same
adopter-owned `.canon/config.json`. It defaults to `"squash"`. When an open task
PR will be merged, `--ship` checks that GitHub allows the configured method
before changing local state; the check is skipped when there is no open PR, such
as after an external merge.

```json
{
  "ship": { "merge_method": "rebase" }
}
```

### Configuring Codex models and effort

Use the optional `codex` section in `.canon/config.json`:

```json
{
  "codex": {
    "models": { "mini": "gpt-6-luna", "full": "gpt-6.2-sol" },
    "implement_effort": { "XS": "medium", "S": "high", "M": "high", "L": "xhigh", "XL": "high" }
  }
}
```

All keys are optional. Models use env → deprecated env fallback → config → built-in default: `CODEX_MODEL_MINI` → `CODEX_MODEL_DEFAULT` → `codex.models.mini` → `gpt-6-luna`, and `CODEX_MODEL_FULL` → `CODEX_MODEL_DELICATE` → `codex.models.full` → `gpt-6.2-sol`. A blank or whitespace-only env var counts as unset. Model tiers (`mini` and `full`) reach all their phases. Implement effort uses the configured size cell or its default; `XL` also governs delicate tasks. Allowed efforts are `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`. The retired `CODEX_EFFORT_*` env vars stay ignored. Spec-review, cold-lens and Claude effort are unchanged.

Only the main checkout's file is read, committed or not, at startup and each Codex resolution. Main-checkout edits reach the next invocation of an in-flight task. Worktree copies are neither validated nor applied; a non-worktree task's own edits do apply. Invalid values stop startup (including dry-run) or the next Codex lookup after an edit; unknown keys warn once per process. Claude, size and loop-cap lookups do not read this section. Plain `--ship` skips it because it spawns no agent. Startup and doctor validate it when Codex holds a role or agy holds none. Only Codex uses the model and effort settings.

Telemetry rows record resolved Effort and end with Health, which reports shell command, empty command and reasoning token counts for non-interactive main sessions. Upgrade refreshes the header and preserves historical rows. See `docs/pipeline-orchestrator.md` §"Codex settings" for details.

### Configuring code review test findings

In the `code_review` section of `.canon/config.json`, set `test_findings` to `"block"`
(default) or `"carry"`:

```json
{
  "code_review": { "test_findings": "carry" }
}
```

Run `canon upgrade` before turning on `carry`; the installed reviewer files changed with this setting.

With `carry`, the foreman may send confirmed test-only gaps to QA follow-ups.
The main checkout's setting is validated at startup and read again at each code
review round in every provider; worktree copies have no
effect. Plain `--ship` skips it. If any task in a run is delicate, including one
member of a bundle, the effective mode is `block`. Failed, skipped or
unpassable required checks; incorrect or unconfirmed product behavior; missing
required red-first evidence; existing tests removed, skipped or loosened without
spec authorization; contradicted Restatement sweep or Sibling parity rows; test-only deliverables; and out-of-scope edits that need reverting still block.
If any task has a code bug or spec gap, no test gap is carried in the run.
`canon doctor` reports this section separately in every provider.

## Architecture: two layers

Canon is two products:

### Layer 1: The Scaffold

The portable structure: orchestration scripts, task templates, the agent rules (delivered just-in-time through the per-phase prompt templates and `/canon-*` skills), knowledge corpus templates (`docs/patterns.md`, `docs/decisions.md`, etc.). `AGENTS.md` / `CLAUDE.md` are adopter-owned — canon does not ship or modify them, and they come from the built-in `/init` flow rather than `/canon-init`.

Drop this into any repo and you have:

- A working multi-agent pipeline that runs spec → review → implement → review → QA without intervention
- Templates for every artifact the pipeline produces
- The discipline (low-padding communication norms, two-stage code review, code-is-canonical, etc.) carried by the pipeline's per-phase prompts and `/canon-*` skills
- A knowledge corpus structure (`docs/patterns.md`, `docs/decisions.md`, `docs/codebase-map.md`) you fill in as your project's conventions emerge

### Layer 2: The Bootstrap CLI

`canon init` + `/canon-init` — installed as an agent skill in `.agents/skills/`. Open your coding agent and run `/canon-init`. The skill explores your codebase and generates the initial knowledge corpus: codebase map, decisions surfaced from your existing conventions, patterns you're already using. The goal: collapse the "fill in your canon as you go" cold start into a single onboarding session.

## Current scope

✅ **Built and working:**

- `canon` CLI — `init`, `doctor`, `run`, `watch`, `stop`, `task`, `update`, `upgrade`, `completion`
- Full pipeline orchestrator with phase routing, worktree isolation, session resumption, auto-block, bundle mode, `--reroute`, `--ship`. Bundled into `dist/orchestrator/run-task.js` and invoked via `canon run`.
- Pure routing policy module (tier/sizing/model/effort matrix), table-tested.
- `canon task` lifecycle CLI (new / list / status / phase / accept / set / reset-spec-review / reset-code-review / post-merge-sync), in-process TS.
- `.canon/templates/` — artifact templates (status, spec, spec-review, plan, handoff, review, done, notes, pr-body)
- Agent rules and per-agent guidance delivered just-in-time via per-phase prompt templates (`src/orchestrator/prompts/templates/`) and the `/canon-*` skills; adopters generate their own `AGENTS.md` / `CLAUDE.md` with the built-in `/init`
- `docs/` — knowledge corpus templates with detailed scaffolding
- `.claude/hooks/canon-guard.mjs` — Claude Code, Codex CLI and Antigravity guard hook (registration is recommend-only; canon never writes adopter hook settings)
- Agent skills installed by `canon init` under `.agents/skills/` (mirrored to `.claude/skills/` for Claude Code): `/canon-init` (knowledge-corpus bootstrap), `/canon-spec` (new task authoring), `/canon-spec-review` (pre-flight a spec), `/canon-inline-review` (independent cross-review of below-pipeline work), `/canon-pipeline` (drive an existing task), `/canon-status` (in-flight task map), `/canon-changelog` (release notes for versioned projects), `/canon-sweep` (triage the lessons-learned buffer), `/canon-prune` (prune the permanent docs)
- Unit-test suite covering the policy module, orchestrator extractors, and validation parsers (`npm test`)

🚧 **Stubbed with `TODO[canon]:` markers — fill in for your project:**

- Validation command bindings in `docs/architecture.md` §Validation (which commands satisfy each check category — the universal category matrix ships in `.canon/templates/spec.md`)
- Project-specific implementation conventions (state, styling, perf, testing, gating, assets, analytics) captured in `docs/patterns.md` / `docs/decisions.md` as they emerge (the implement prompt carries scope discipline, the suppression policy, and the red-first and self-check steps)
- All `docs/*.md` content (the templates teach you the format; the substance is yours — partially generated by `/canon-init`)

❌ **Not in scope for MVP:**

- Adapters for additional agentic CLIs beyond Claude Code, Codex CLI and Antigravity
- Pre-built docs-check / external-API-citation tooling (project-specific)
- Per-language project bootstrappers (Python / Rust / Go variants)

## Where to Go Deeper

- `docs/pipeline-orchestrator.md` for orchestrator mechanics, reroute, worktrees, and PR/ship flow.
- `docs/release-process.md` for release-cut mechanics and branch/version flow.
- `docs/patterns.md` for implementation pitfalls and load-bearing patterns.
- `docs/decisions.md` for settled rules and architecture decisions.
- `docs/codebase-map.md` for file locations and entry points.

## Supported platforms

- **macOS** and **Linux** are the supported targets. Canon's worktree helpers shell out to `git` for `worktree add`/`remove` and `worktree list --porcelain` parsing.
- **Windows is not supported.** Use WSL2.
- **Node**: 24.x or 26.x.

## The canon philosophy

The metaphor matters. A *canon* is a body of accumulated, authoritative work — the texts that define a tradition. It accrues over time. New work is judged against it. Once something is canonical, you don't re-debate it.

That's exactly what `docs/patterns.md`, `docs/decisions.md`, and the `docs/` knowledge corpus are. They start small. They grow as the project ships features and absorbs lessons. They become more authoritative over time. And the more authoritative they are, the better the agents perform — because the agents stop having to guess.

The implication: **the value of canon compounds with use**. A 6-month-old canon repo on a real project is dramatically more useful than a fresh canon repo on a fresh project.

## Roadmap

**Stage 1 (now)**: Layer 1 + Layer 2 ship. Full CLI, open source, installable from npm or GitHub. `/canon-init` skill for interactive project bootstrap. Validate against real projects.

**Stage 2 (next)**: Make the implementer slot pluggable — additional adapters beyond Claude Code, Codex CLI and Antigravity. All roles support the installed pipeline backends.

**Stage 3 (research)**: Productize. Hosted bootstrap service? Per-language scaffolds? Marketplace for `docs/patterns.md` starter packs (Next.js patterns, Rails patterns, etc.)? TBD based on Stage 1 validation.

## License

[MIT](LICENSE).

## Origin

Canon is the result of pulling the multi-agent pipeline out of [GalleryPlanner](https://gallery-planner.com), where it was developed and refined over several months of shipping features. The discipline encoded here was earned the hard way — every rule corresponds to a bug that shipped because the rule wasn't there yet.

That's the asset. The scripts are easy. The accumulated discipline is the moat.
