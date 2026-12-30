# Spec: operator-agnostic-skills — Make canon skills, agent files, and CLI setup operator-agnostic

> Written by: Antigravity | Review by: spec reviewer
> Status: draft

## Problem

Canon's interactive operator surface is still tied to Claude Code in four places:

1. **Skill discovery and Claude-only syntax.** All 9 canon-managed skills (11 files total, including `write-guide.md` and `recovery.md`) live only under `.claude/skills/`, which non-Claude operators (Antigravity, Codex CLI, etc.) do not discover natively. Several skills also use Claude-specific syntax or tools:
   - Live-shell preprocessing blocks (```` ```! ````) in `canon-changelog`, `canon-spec`, and `canon-status`, plus an inline `` `!git …` `` command in `canon-spec`.
   - `AskUserQuestion` in `canon-inline-review`, `canon-prune`, `canon-spec-review`, and `canon-sweep`.
   - `$ARGUMENTS` template placeholders in `canon-changelog`, `canon-inline-review`, `canon-spec`, and `canon-spec-review`.
   - Hard requirements for Claude's `Agent` tool with `subagent_type: spec-review-lens` in `canon-spec-review` (instructs the operator to stop and start a new Claude Code session if unavailable), and with the `Explore` sub-agent in `canon-spec` (which explicitly forbids direct file reads) and `canon-init`.
   - Unconditional `.claude/settings.json` allowlist and guard-hook setup steps in `canon-init` Phase 5.
   - Cross-skill path references to `.claude/skills/canon-*` in `canon-prune` and canon-ai-local `docs-audit`.
2. **CLI setup, diagnostics, and README.** `launchGrill` in `src/cli/commands/init.ts` checks `.claude/skills/canon-init/SKILL.md` and instructs adopters to open Claude Code and run `/canon-init`. In `src/cli/commands/doctor.ts`, `checkSkills` checks only `.claude/skills/`, `checkCanonDiscoveryNudge` tells adopters to add `RECOMMENDED_NUDGE` specifically to `CLAUDE.md`, and `doctorCmd` runs `checkRecommendedPermissions`, `checkGuardHook`, and `checkLocalSettingsGitignored` unconditionally. `README.md` restates those retired contracts.
3. **Always-loaded agent instructions bloat headless runs.** `AGENTS.md` is auto-loaded by every headless Codex, Gemini, and Claude pipeline session, yet carries `## Roles`, `## Shared Norms`, `## Workflow`, and `## Operational Notes` (~30 lines of operator-facing context). Meanwhile, canon-ai's 4 conversational operator norms live in `CLAUDE.md`, so non-Claude interactive operators miss them while Claude sessions carry both.
4. **Docs-refs directory allowlist.** `CANON_VALID_DIRS` in `scripts/docs-refs-check.mjs` does not include `.agents`, so references to the new skill directory would fail validation once created.

## Decision

1. **Canonical skills in `.agents/skills/` with `.claude/skills/` derived mirror.**
   - Move the 11 canon-managed skill files (`canon-changelog/SKILL.md`, `canon-init/SKILL.md`, `canon-init/write-guide.md`, `canon-inline-review/SKILL.md`, `canon-pipeline/SKILL.md`, `canon-pipeline/recovery.md`, `canon-prune/SKILL.md`, `canon-spec/SKILL.md`, `canon-spec-review/SKILL.md`, `canon-status/SKILL.md`, `canon-sweep/SKILL.md`) to [.agents/skills/](.agents/skills/) as the single authoritative source.
   - Keep both `.agents/skills/canon-*/...` and `.claude/skills/canon-*/...` in `CANON_OWNED` (`src/lib/canon-owned.ts`) so existing Claude Code adopters keep working through `canon upgrade`.
   - Extend `scripts/sync-canon-templates.mjs` so `npm run sync-templates` mirrors `.agents/skills/` → `.claude/skills/` and mirrors all `CANON_OWNED` entries into `templates/`, and `npm run sync-templates:check` fails on drift between `.agents/skills/` and `.claude/skills/` as well as between root and `templates/`.
     - `--stage` stages both changed root `.claude/skills/` mirror files and changed `templates/` files (so the pre-commit hook keeps root mirrors in sync with committed `.agents/skills/` edits).
     - A missing `.claude/skills/canon-*` mirror is planned as drift recreated from `.agents/skills/` on `--apply`, never as a fatal missing-source error.
     - A missing `.agents/skills/` source reports a fatal error matching the existing `/no source, no mirror/` convention (keeping the `findSyncErrors` empty-repo assertion in `tests/sync-canon-templates.test.ts` passing).
     - The canon-internal leak scan scans the canonical `.agents/skills/` sources and skips only the exact derived mirror set (built from the `.agents/skills/` → `.claude/skills/` mirror list, not a prefix match), avoiding duplicate reports without silencing non-derived files.
   - Add `'.agents'` to `CANON_VALID_DIRS` in `scripts/docs-refs-check.mjs` (and sync `templates/scripts/docs-refs-check.mjs`).

2. **Operator-neutral skill prose and syntax.**
   - Replace every ```` ```! ```` fenced block and inline `` `!…` `` command in `canon-changelog`, `canon-spec`, and `canon-status` with explicit shell-command instructions for the operator agent to run at session start.
   - Replace every `AskUserQuestion` reference in `canon-inline-review`, `canon-prune`, `canon-spec-review`, and `canon-sweep` (both prose and `allowed-tools`) with harness-neutral wording instructing the agent to ask the human directly.
   - Replace every `$ARGUMENTS` placeholder in `canon-changelog`, `canon-inline-review`, `canon-spec`, and `canon-spec-review` with plain prose referring to the user's request or arguments.
   - Update `canon-spec-review` so it dispatches 3 parallel read-only lenses via the operator's subagent tool — using `subagent_type: spec-review-lens` in Claude Code (retaining the brief note that in Claude Code `spec-review-lens` is installed by `canon upgrade`), read-only subagents in other harnesses, or running the 3 angles sequentially when the operator has no subagent tool — instead of stopping outside Claude Code.
   - Update `canon-spec` (Phase 2) and `canon-init` (exploration step) to use operator-neutral read-only subagent wording with a direct-read fallback when no subagent tool is available, removing the hard requirement for Claude's `Explore` sub-agent via `Agent` and `canon-spec`'s prohibition on direct file reads.
   - Scope `canon-init` Phase 5 (`.claude/settings.json` allowlist and guard hook) to projects using Claude Code; skip cleanly for other operators.
   - Update cross-skill references in `canon-prune` and canon-ai-local `.claude/skills/docs-audit/SKILL.md` from `.claude/skills/canon-*` to [.agents/skills/](.agents/skills/).

3. **Lean `AGENTS.md`, extracted [docs/operator.md](docs/operator.md), and `@AGENTS.md` shim in `CLAUDE.md`.**
   - Create [docs/operator.md](docs/operator.md) containing canon-ai's 4 conversational operator norms (moved from `CLAUDE.md`) and the operator-facing `## Roles`, `## Shared Norms`, `## Workflow`, and `## Operational Notes` sections (moved from `AGENTS.md`).
   - Keep `AGENTS.md` lean for every headless and interactive agent: project overview, build/test/sync commands, Adopter Scope, `## Conventions`, Boundaries, Code Review Rules, Where to Go Deeper (adding a link to [docs/operator.md](docs/operator.md)), and a one-line pointer for interactive operator sessions to read [docs/operator.md](docs/operator.md). Remove `## Roles`, `## Shared Norms`, `## Workflow`, and `## Operational Notes` from `AGENTS.md`.
   - Update the first bullet in `AGENTS.md` `## Conventions` so it states that `.agents/skills/` is authoritative for canon-managed skills and `.claude/skills/canon-*` is a derived mirror alongside `templates/` (edit `.agents/skills/`, not `.claude/skills/`).
   - Reduce `CLAUDE.md` to `@AGENTS.md` only.
   - Update the pinned `root AGENTS.md and CLAUDE.md reflect the audience split` test in `tests/cli.test.ts` to assert this three-file split.

4. **Operator-neutral `canon init`, `canon doctor`, and `README.md`.**
   - Export `launchGrill` from `src/cli/commands/init.ts`, point it at [.agents/skills/canon-init/SKILL.md](.agents/skills/canon-init/SKILL.md), and direct the user to open their coding agent and run `/canon-init`, without naming Claude Code exclusively.
   - Update `checkSkills(cwd, checkClaudeMirror = true)` in `src/cli/commands/doctor.ts` to check [.agents/skills/](.agents/skills/) (with label `.agents/skills/`) and, when `checkClaudeMirror` is `true` (driven by `shouldCheckClaudeConfig` in `doctorCmd`), also check that the same 9 `SKILL.md` mirrors exist under `.claude/skills/`, reporting any missing mirrors in the check's detail under label `.agents/skills/`.
   - Update `checkCanonDiscoveryNudge(cwd)` in `src/cli/commands/doctor.ts`:
     - Judge the files each agent actually loads, not any file on disk. A file *mentions canon* when it matches `canon` case-insensitively; `CLAUDE.md` is an *import shim* when it has a line that is exactly `@AGENTS.md` (surrounding whitespace allowed).
     - Neither file exists: warn with operator-neutral wording recommending generating a project overview and adding `RECOMMENDED_NUDGE`.
     - Only `AGENTS.md` exists: pass if it mentions canon; otherwise recommend adding the nudge to `AGENTS.md`.
     - Only `CLAUDE.md` exists: pass if it mentions canon; otherwise recommend adding the nudge to `CLAUDE.md`.
     - Both exist and `CLAUDE.md` is an import shim (Claude Code loads both files through the import; other agents load `AGENTS.md`): pass if either file mentions canon; otherwise recommend `AGENTS.md`.
     - Both exist and `CLAUDE.md` is standalone (Claude Code never loads `AGENTS.md`): pass only if `CLAUDE.md` mentions canon. Otherwise warn and recommend adding the nudge to `CLAUDE.md` or replacing it with an `@AGENTS.md` import — this includes the case where `AGENTS.md` mentions canon and `CLAUDE.md` does not, which passes today and must warn after this change.
   - Add and export `shouldCheckClaudeConfig(cwd, requiredAgents)` in `src/cli/commands/doctor.ts`, returning `true` when `requiredAgents.has('claude')` or `.claude/settings.json` or `.claude/settings.local.json` exists, and `false` otherwise. Gate `checkRecommendedPermissions`, `checkGuardHook`, and `checkLocalSettingsGitignored` (and the `checkClaudeMirror` flag passed to `checkSkills`) in `doctorCmd` behind `shouldCheckClaudeConfig`. *(Note: all three current providers include `'claude'` in `requiredAgentBackends`, so the `doctorCmd` skip branch is forward-looking plumbing for upcoming non-Claude role assignments and is verified via unit tests today.)*
   - Update `README.md` descriptions of `canon init`, `canon doctor`, skill location, and the discovery nudge to match the updated contracts.

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Canonical skill directory | `.agents/skills/` as canonical source, with `.claude/skills/` kept as a synced mirror in `CANON_OWNED` | Move to `.agents/skills/` only and remove `.claude/skills/` | Keeps existing Claude Code adopters working on `canon upgrade` while making cross-agent discovery native | `Human` |
| Home for canon-ai operator norms and workflow prose | Extract to [docs/operator.md](docs/operator.md), keep `AGENTS.md` lean with a 1-line pointer, and shrink `CLAUDE.md` to `@AGENTS.md` | Keep workflow/roles in `AGENTS.md` and norms in `CLAUDE.md` | Stops every headless Codex, Gemini, and Claude session from loading operator-only instructions, and gives non-Claude interactive operators access to the same norms | `Human` |
| `checkSkills` scope | Check `.agents/skills/` unconditionally, and also check `.claude/skills/` mirrors when `shouldCheckClaudeConfig` is `true` | Check `.agents/skills/` only | Warns Claude Code adopters when synced `.claude/skills/` mirrors are missing while staying clean for non-Claude-only setups | `Human` |
| `checkCanonDiscoveryNudge` when both `AGENTS.md` and `CLAUDE.md` exist | Prefer `AGENTS.md` when `CLAUDE.md` imports `@AGENTS.md`; recommend `CLAUDE.md` (or consolidating via `@AGENTS.md`) when `CLAUDE.md` is standalone | Unconditionally recommend `AGENTS.md` whenever it exists | Claude Code does not auto-load `AGENTS.md` unless `CLAUDE.md` imports `@AGENTS.md`, so nudging `AGENTS.md` alone would leave standalone `CLAUDE.md` repos undiscovered by Claude Code | `Human` |
| Pass rule when both files exist and `CLAUDE.md` is standalone | Pass only when `CLAUDE.md` mentions canon (an `AGENTS.md`-only mention now warns); `AGENTS.md` lacking the nudge does not warn | Keep today's "either file mentions canon" pass rule, or require both files to mention canon | The either-file rule passes a repo whose Claude Code sessions never see the nudge, contradicting the recommendation above; requiring both would add a new warning for Claude-only adopters who keep an unused `AGENTS.md`. Raised by spec_review round 1 | `Author` |
| `canon-spec-review` dispatch outside Claude Code | Parallel read-only subagents using the operator's subagent tool (using `spec-review-lens` in Claude Code), with sequential fallback when no subagent tool exists | Hard-fail outside Claude Code | Unblocks `/canon-spec-review` in Antigravity and Codex immediately while keeping Claude Code's `spec-review-lens` optimization | `Author` |
| Gating predicate for Claude-only `doctor` checks | `shouldCheckClaudeConfig` checks `requiredAgents.has('claude')` OR existence of `.claude/settings.json` / `.claude/settings.local.json` | Gate on `requiredAgents.has('claude')` only | Still validates existing Claude settings files for adopters who use Claude interactively even under a non-Claude `CANON_PROVIDER` | `Author` |
| `allowed-tools` and `effort` YAML frontmatter in `SKILL.md` | Keep both keys | Strip them as Claude-specific | Harnesses that don't use them ignore unknown frontmatter keys; keeping them preserves Claude Code permission and effort ergonomics | `Author` |

## Non-Goals

- No changes to orchestrator phases, `AgentBackend`, `Provider` presets, or `code_review` lens dispatch (separate follow-up tasks).
- No removal of `.claude/skills/` or `.claude/hooks/canon-guard.mjs` from `CANON_OWNED`.
- No new hook adapter for Antigravity or Codex.
- No changes to `canon upgrade` refusal, conflict, or staging semantics beyond syncing the updated `CANON_OWNED` set.
- No edits to `.claude/skills/docs-audit/SKILL.md` beyond updating its `.claude/skills/canon-*` references to [.agents/skills/](.agents/skills/).

## Acceptance Criteria

- [ ] AC-1: `CANON_OWNED` in `src/lib/canon-owned.ts` lists all 11 files under `.agents/skills/canon-*` and all 11 corresponding mirrors under `.claude/skills/canon-*`. `scripts/sync-canon-templates.mjs` mirrors `.agents/skills/` → `.claude/skills/` and mirrors all `CANON_OWNED` entries into `templates/`:
  - `--stage` stages both changed root `.claude/skills/` mirror files and changed `templates/` files.
  - A missing `.claude/skills/canon-*` mirror is planned as drift recreated from `.agents/skills/` on `--apply` (not reported as a fatal missing-source error).
  - A missing `.agents/skills/` source reports an error matching `/no source, no mirror/` (or keeps `findSyncErrors` empty-repo assertions in `tests/sync-canon-templates.test.ts` passing).
  - The canon-internal leak scan scans `.agents/skills/` and skips only the exact derived mirror set (not a prefix match).
  - Unit tests in `tests/sync-canon-templates.test.ts` verify `--check` drift in `.claude/skills/`, drift in `templates/.agents/skills/` and `templates/.claude/skills/`, missing `.claude/skills/` mirror recreation, missing `.agents/skills/` source error, and `--apply` / `--stage` convergence in a single pass (including staging root `.claude/skills/` mirrors).
- [ ] AC-2: Searching all 11 files under [.agents/skills/](.agents/skills/) finds zero occurrences of ```` ```! ````, `` `! ``, `AskUserQuestion`, or `$ARGUMENTS` (verified by a command output recorded in handoff). Because `.claude/skills/canon-*` is synced from `.agents/skills/`, the mirrors match.
- [ ] AC-3: Subagent fallbacks in skills:
  - In [.agents/skills/canon-spec-review/SKILL.md](.agents/skills/canon-spec-review/SKILL.md), the hard-stop instruction for missing `spec-review-lens` is replaced with instructions to dispatch 3 parallel read-only subagents (`subagent_type: spec-review-lens` in Claude Code, noting `canon upgrade` installs it there; read-only subagents otherwise — avoiding the words `general-purpose` and `Explore`; or sequential execution when the operator has no subagent tool).
  - In [.agents/skills/canon-spec/SKILL.md](.agents/skills/canon-spec/SKILL.md) (Phase 2) and [.agents/skills/canon-init/SKILL.md](.agents/skills/canon-init/SKILL.md) (exploration step), hard requirements for Claude's `Explore` sub-agent via `Agent` are replaced with operator-neutral read-only subagent wording with a direct-read fallback when no subagent tool is available, and `canon-spec`'s prohibition on direct file reads is removed.
  - `tests/run-task-prompts.test.ts` is updated to match the new `canon-spec-review` wording and passes.
- [ ] AC-4: In [.agents/skills/canon-init/SKILL.md](.agents/skills/canon-init/SKILL.md), Phase 5 states that `.claude/settings.json` allowlist and guard-hook setup apply only when using Claude Code and are skipped otherwise. Cross-skill references in [.agents/skills/canon-prune/SKILL.md](.agents/skills/canon-prune/SKILL.md) and `.claude/skills/docs-audit/SKILL.md` point to [.agents/skills/](.agents/skills/) rather than `.claude/skills/canon-*`.
- [ ] AC-5: `CANON_VALID_DIRS` in `scripts/docs-refs-check.mjs` includes `'.agents'`, and `templates/scripts/docs-refs-check.mjs` matches it. Unit tests in `tests/docs-refs-check.test.ts` verify a valid `.agents/skills/...` reference passes and a missing `.agents/skills/...` reference fails.
- [ ] AC-6: `AGENTS.md` keeps `## Conventions` (updating its first bullet so it states `.agents/skills/` is authoritative for canon-managed skills and `.claude/skills/canon-*` is a derived mirror alongside `templates/`), omits `## Roles`, `## Shared Norms`, `## Workflow`, `## Operational Notes`, and the 4 conversational operator norms, and includes a one-line pointer to [docs/operator.md](docs/operator.md) for interactive operator sessions. `CLAUDE.md` contains only `@AGENTS.md` (trimmed). [docs/operator.md](docs/operator.md) exists and contains the 4 conversational operator norms plus the moved roles, shared norms, workflow, and operational notes sections. The updated test `root AGENTS.md and CLAUDE.md reflect the audience split` in `tests/cli.test.ts` asserts all three files.
- [ ] AC-7: `launchGrill` is exported from `src/cli/commands/init.ts`, checks [.agents/skills/canon-init/SKILL.md](.agents/skills/canon-init/SKILL.md), and prints operator-neutral instructions naming `.agents/skills/canon-init/SKILL.md` and `/canon-init`, without containing `"open Claude Code"` or `"Claude will read"`. Unit tests in `tests/cli.test.ts` cover both the present and absent skill cases.
- [ ] AC-8: `checkSkills(cwd, checkClaudeMirror = true)` in `src/cli/commands/doctor.ts` checks [.agents/skills/](.agents/skills/) with label `.agents/skills/`, and when `checkClaudeMirror` is `true` also checks the same 9 `SKILL.md` files under `.claude/skills/`, reporting any missing mirrors in the check's detail under label `.agents/skills/`. `doctorCmd` passes `shouldCheckClaudeConfig(cwd, requiredAgents)` as `checkClaudeMirror`. Unit tests in `tests/cli.test.ts` cover pass and warn cases for both `.agents/skills/` and `.claude/skills/` (including `checkClaudeMirror = false` ignoring missing `.claude/skills/`).
- [ ] AC-9: `checkCanonDiscoveryNudge(cwd)` in `src/cli/commands/doctor.ts` evaluates the files each agent loads, per the file arrangements in Decision §4: (a) neither file → warn with operator-neutral wording; (b) only `AGENTS.md` → pass if it mentions canon, else warn naming `AGENTS.md`; (c) only `CLAUDE.md` → pass if it mentions canon, else warn naming `CLAUDE.md`; (d) both, `CLAUDE.md` is an `@AGENTS.md` import shim → pass if either mentions canon, else warn naming `AGENTS.md`; (e) both, standalone `CLAUDE.md` that mentions canon → pass; (f) both, standalone `CLAUDE.md` that does not mention canon → warn naming `CLAUDE.md` and the `@AGENTS.md` import option, **including when `AGENTS.md` mentions canon**. Unit tests in `tests/cli.test.ts` cover each of (a)–(f) with its expected status and the file named in the warn detail; the (f) test uses `AGENTS.md` containing `canon` and a standalone `CLAUDE.md` without it, and fails on the current code (which returns pass).
- [ ] AC-10: `shouldCheckClaudeConfig(cwd, requiredAgents)` is exported from `src/cli/commands/doctor.ts` and returns `false` when `requiredAgents` does not contain `'claude'` and neither `.claude/settings.json` nor `.claude/settings.local.json` exists; returns `true` when `requiredAgents.has('claude')`, when `.claude/settings.json` exists, or when `.claude/settings.local.json` exists. `doctorCmd` gates `checkRecommendedPermissions`, `checkGuardHook`, and `checkLocalSettingsGitignored` behind `shouldCheckClaudeConfig`. Unit tests in `tests/cli.test.ts` cover all four outcomes.
- [ ] AC-11: `README.md` is updated so its `canon init`, `canon doctor`, skill location, and discovery-nudge descriptions reflect `.agents/skills/`, operator-neutral initialization, `AGENTS.md`-first discovery guidance (with the standalone `CLAUDE.md` note), and gated Claude settings checks in `canon doctor`.
- [ ] AC-12: `git diff <base> -- src/orchestrator/` is empty (scope bound confirming no orchestrator runtime changes).
- [ ] AC-13: `npm run sync-templates:check`, `npm run docs-refs-check`, `npm run build` (leaving no uncommitted diff in `dist/`), `npm run type-check`, `npm run lint`, and `npm test` all pass.

## Design

### Affected Files

| File | Change |
|---|---|
| `src/lib/canon-owned.ts` | Add the 11 `.agents/skills/canon-*/...` entries alongside the existing `.claude/skills/canon-*/...` entries in `CANON_OWNED` |
| `scripts/sync-canon-templates.mjs` | Mirror `.agents/skills/` → `.claude/skills/` during sync/check, stage root `.claude/skills/` mirrors alongside `templates/` under `--stage`, plan missing `.claude/skills/` mirrors as drift, report missing `.agents/skills/` sources as `/no source, no mirror/` errors, skip duplicate leak scans for only the exact derived mirror set, and sync all `CANON_OWNED` entries into `templates/` |
| `scripts/docs-refs-check.mjs`, `templates/scripts/docs-refs-check.mjs` | Add `'.agents'` to `CANON_VALID_DIRS` |
| `.agents/skills/` | New canonical directory holding all 11 canon-managed skill files with operator-neutral syntax/prose |
| `.claude/skills/` | Synced mirror of the 11 canon-managed skill files; update `docs-audit/SKILL.md` references from `.claude/skills/canon-*` to `.agents/skills/canon-*` |
| `templates/.agents/skills/` | Synced mirror of `.agents/skills/` |
| `templates/.claude/skills/` | Synced mirror of `.claude/skills/canon-*` |
| `src/cli/commands/init.ts` | Export `launchGrill`, point it at `.agents/skills/canon-init/SKILL.md` with operator-neutral messaging |
| `src/cli/commands/doctor.ts` | Check `.agents/skills/` (plus `.claude/skills/` mirror when `checkClaudeMirror` is `true`) in `checkSkills`, handle `@AGENTS.md` shim vs. standalone `CLAUDE.md` in `checkCanonDiscoveryNudge`, export and wire `shouldCheckClaudeConfig` |
| `AGENTS.md` | Remove `## Roles`, `## Shared Norms`, `## Workflow`, and `## Operational Notes`; keep `## Conventions` with updated `.agents/skills/` mirror rule; add one-line pointer to `docs/operator.md` |
| `CLAUDE.md` | Reduce to `@AGENTS.md` only |
| `docs/operator.md` | New file holding the 4 conversational operator norms from `CLAUDE.md` and the moved workflow/roles/shared-norms/operational-notes sections from `AGENTS.md` |
| `README.md` | Update `canon init`, `canon doctor`, skill location, and discovery-nudge descriptions |
| `docs/BACKLOG.md` | Mark cross-harness skill install item superseded and update canon-spec-review path |
| `tests/sync-canon-templates.test.ts` | Cover `.agents/skills/` → `.claude/skills/` sync, drift detection, missing mirror recreation, missing source error, and `templates/` sync |
| `tests/docs-refs-check.test.ts` | Cover valid and broken `.agents/skills/...` references |
| `tests/cli.test.ts` | Update `root AGENTS.md and CLAUDE.md reflect the audience split`, `checkSkills`, `checkCanonDiscoveryNudge`, and add `launchGrill` and `shouldCheckClaudeConfig` tests |
| `tests/run-task-prompts.test.ts` | Update `canon-spec-review` assertions to match the new AC-3 wording |
| `.github/workflows/ci.yml` | Add `test -d .agents/skills` alongside `test -d .claude/skills` |
| `dist/cli/index.js` | Rebuilt CLI bundle |

### Interaction Dependencies

- **Template sync order:** In `scripts/sync-canon-templates.mjs`, computing `.claude/skills/` and `templates/.claude/skills/` target content from the canonical `.agents/skills/` source avoids requiring two `--apply` passes to converge.
- **Canon-internal leak scan:** `scripts/sync-canon-templates.mjs` scans all markdown files in `WHOLESALE_SYNC` (`CANON_OWNED`); skipping only the exact derived mirror set (`.claude/skills/canon-*` paths paired with `.agents/skills/canon-*` sources, not a prefix match) prevents duplicate leak reports while keeping full coverage on `.agents/skills/` and any non-derived file.
- **Forward-looking `shouldCheckClaudeConfig` gating:** All three current providers (`mixed`, `claude`, `gemini`) include `'claude'` in `requiredAgentBackends`, so `doctorCmd` will only hit the skip branch once a non-Claude role assignment lands in a follow-up task. Unit tests exercise the skip branch today.
- **Pre-existing `cli.test.ts` assertions:** Existing tests that seed `.claude/skills/canon-*` for `checkSkills`, `scaffoldTemplates`, or `runUpgrade` (e.g., lines 1392–1455, 2064, 2253, 2293, 3436) must be checked and updated where they assume `.claude/skills/` is the only skill tree.
- **`canon upgrade`:** Because both `.agents/skills/` and `.claude/skills/` are in `CANON_OWNED`, upgrading an existing adopter installs `.agents/skills/` and refreshes `.claude/skills/` in place.

### Data Model Changes

None.

## Validation Required

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run build`
- [x] `npm run sync-templates:check`
- [x] `npm run docs-refs-check`

End-to-end tests: N/A — canon-ai is a CLI with no UI surface.

## Docs Impact

- `docs/codebase-map.md`: skill locations, `docs/operator.md` row, `canon doctor` row.
- `docs/product-context.md`: onboarding step referencing Claude Code and `/canon-init`.
- `docs/architecture.md`: validation/repo layout notes if they cite `.claude/skills/` as canonical.
- `docs/pipeline-orchestrator.md`: any prose naming `.claude/skills/` as the sole skill location.
- `docs/patterns.md`: conversational-operator norms location (currently cites `CLAUDE.md`) and `.claude/skills/` references.
- `docs/decisions.md`: `.claude/skills/` reference in the JIT rule delivery decision.
- `docs/BACKLOG.md`: cross-harness skills item superseded by this task.

QA checks and updates these protected docs. `AGENTS.md`, `CLAUDE.md`, `README.md`, and [docs/operator.md](docs/operator.md) are edited directly by the implementer.

## Known Risks

- **Two-hop sync drift.** If `sync-canon-templates.mjs` reads `.claude/skills/` from disk before mirroring `.agents/skills/` → `.claude/skills/`, a single `--apply` pass would leave `templates/.claude/skills/` stale. Computing all targets from the `.agents/skills/` source content avoids this.
- **Cross-tool `SKILL.md` discovery quirks.** Some harnesses may ignore `allowed-tools` / `effort` frontmatter or use different invocation prefixes than `/canon-init`; the skill bodies themselves remain plain Markdown instructions so any agent can follow them.
- **Missed test assertions referencing `.claude/skills/`.** Existing tests in `tests/cli.test.ts` and other suites may assume `.claude/skills/` is the only managed skill path; AC-13 catches regressions when the full test suite runs.
- **New doctor warning on upgrade.** Adopters with a canon-mentioning `AGENTS.md` and a standalone `CLAUDE.md` that doesn't mention canon passed the discovery-nudge check before and warn after. This is intended (their Claude Code sessions never saw the nudge); the warn detail must name both fixes so the upgrade path is one edit. A shim with extra lines or trailing whitespace around `@AGENTS.md` must still count as a shim, or canon-ai's own `CLAUDE.md` and common hand-written shims would warn falsely — AC-9 (d) tests should include one such variant.
- **Agents skipping `docs/operator.md`.** Interactive operators rely on the one-line pointer in `AGENTS.md` (and their own slash-command skills) to load conversational norms; if an operator never reads it, it could commit without asking. The concise pointer in `AGENTS.md` keeps this visible without paying the full token cost on every headless run.

## Human Test Plan

1. Open the repository in a non-Claude coding agent (such as Antigravity) and confirm the canon skills are discovered from the shared skills directory.
2. Run the pipeline status skill and the spec-review skill in that agent. Expected: neither depends on Claude-only shell preprocessing, question dialogs, or hard-coded Claude subagent types.
3. Run project initialization in a fresh temporary repository. Expected: the completion message points to the shared init skill path without assuming Claude Code.
4. Run the health check in a repository with both a shared agent instructions file and a standalone Claude instructions file. Expected: it checks the shared skills directory and accounts for whether the Claude instructions file imports the shared file. (Note: skipping Claude-only settings checks activates once a Claude-free provider preset lands in a follow-up task and is covered by automated tests today.)
5. Inspect the shared agent instructions file, the Claude shim, and the new operator guide. Expected: headless sessions only load concise project rules and commands, while interactive operator norms live in the dedicated operator guide.

---

## Spec Quality Checklist

> Claude: complete this before marking spec done. Fix anything unchecked.

- [x] Every AC states exactly how to verify it (not just "it works")
- [x] Affected Files uses exactly one `### Affected Files` heading under `## Design` and at most one per `## Amendment…` section (a behavior-only amendment needs none), with one file per row: comma-join extra paths for the same change in the first column, put notes in the Change column, and never put a second backticked token in a first-column note (directory entries ending in `/` are fine). Marking the spec done enforces this format, and canon re-checks it before planning and implementation. Each row has a specific change description.
- [x] Plan steps (fast tier) reference actual function/file names from the codebase
- [x] If this spec replaces existing behavior: frame it as one replacement ("replace X with Y; X must not exist after") and add a structural/grep AC when practical; use paired add/remove bullets only when true replacement framing doesn't fit
- [x] Non-Goals rules out the most tempting scope expansions; back load-bearing exclusions with a positive scope-bound or grep AC, not prose "NOT" alone
- [x] Symbols named in ACs actually exist in the codebase (grep-verify before marking spec done)
- [x] Known Risks covers failure modes for the trickiest ACs
- [x] Human Test Plan uses product language only (no code, no file paths)
- [x] Validation Required has at least one entry marked `- [x]` (not `- [ ]`). `- [ ]` is a placeholder; the spec author flips required checks to `- [x]` before marking spec done, deletes any placeholder that does not apply, and records the N/A reason in the spec. The orchestrator's code_review pre-flight blocks if no `[x]` items are present.
- [x] (Bug/flake fixes; N/A for features/refactors) *Problem* states the confirmed mechanism and how it was confirmed, with evidence matching the mechanism class (runtime-dependent mechanisms need executed confirmation), not merely a plausible cause; *Acceptance Criteria* includes a red-first regression-test AC or an explicit environment-bound and faithful-repro-impractical escape with a deterministic alternative
- [x] (Refactors; N/A for features/bug fixes) *Problem* records the correctness audit of each behavior declared preserved, with one outcome each (correct as-is, fixed deliberately (with its own AC), split into a separate task, or kept as a named quirk) stated before any "preserve" AC
- [x] *Judgment Calls* lists every judgment call the spec makes, each with its strongest alternative and a Decided by value (`Human` or `Author`), or says `None — <reason>`
