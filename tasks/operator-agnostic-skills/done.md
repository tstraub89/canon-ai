# Completion Summary: operator-agnostic-skills — Make canon skills, agent files, and CLI setup operator-agnostic

> For the human. This is what you need to know.

## What Changed

Canon's skills now live in `.agents/skills/`, which Codex, Antigravity and other agents find without Claude Code. `.claude/skills/canon-*` is a generated copy kept for Claude Code users. The skills no longer depend on Claude-only features: the live-shell blocks, the `AskUserQuestion` prompts and the `$ARGUMENTS` placeholders are gone. `/canon-spec-review` and the spec and init skills fall back to read-only subagents or to direct reads when the agent has no subagent tool. `canon init` stops telling people to open Claude Code. `canon doctor` checks `.agents/skills/`, judges the agent instruction file each agent actually loads, and runs the Claude settings checks only when Claude Code is in use. Canon-ai's own `AGENTS.md` now holds the project overview and rules, the operator norms moved to `docs/operator.md`, and `CLAUDE.md` is a one-line `@AGENTS.md` import. No orchestrator code changed.

## Files Changed

- Canonical skills (new): `.agents/skills/canon-changelog/SKILL.md`, `.agents/skills/canon-init/SKILL.md`, `.agents/skills/canon-init/write-guide.md`, `.agents/skills/canon-inline-review/SKILL.md`, `.agents/skills/canon-pipeline/SKILL.md`, `.agents/skills/canon-pipeline/recovery.md`, `.agents/skills/canon-prune/SKILL.md`, `.agents/skills/canon-spec/SKILL.md`, `.agents/skills/canon-spec-review/SKILL.md`, `.agents/skills/canon-status/SKILL.md`, `.agents/skills/canon-sweep/SKILL.md`
- Claude mirrors (regenerated): the matching `.claude/skills/canon-*/SKILL.md` files, and `.claude/skills/docs-audit/SKILL.md` (its skill-location reference now points to `.agents/skills/`)
- Template mirrors (regenerated): `templates/.agents/skills/...` and `templates/.claude/skills/...` for the same files
- Sync and registry: `src/lib/canon-owned.ts`, `scripts/sync-canon-templates.mjs`, `tests/sync-canon-templates.test.ts`
- Docs-refs allowlist: `scripts/docs-refs-check.mjs`, `templates/scripts/docs-refs-check.mjs`, `tests/docs-refs-check.test.ts`
- CLI: `src/cli/commands/init.ts` (`launchGrill`), `src/cli/commands/doctor.ts` (`checkSkills`, `checkCanonDiscoveryNudge`, `shouldCheckClaudeConfig`), `tests/cli.test.ts`, `dist/cli/index.js` (rebuilt)
- Agent instructions: `AGENTS.md`, `CLAUDE.md`, `docs/operator.md` (new)
- Docs: `README.md`; `tests/run-task-prompts.test.ts`; `.github/workflows/ci.yml` (adds a `.agents/skills` check)
- Protected docs QA updated (stale skill-location and operator-file references only): `docs/codebase-map.md`, `docs/pipeline-orchestrator.md` and its mirror `templates/docs/pipeline-orchestrator.md`, `docs/product-context.md`, `docs/patterns.md`, `docs/decisions.md`, `docs/BACKLOG.md` (cross-harness skills item marked superseded)

## How to Test

1. In a repo with canon installed, open the skills folder. Expected: all 11 canon skills are in `.agents/skills/`, and the `.claude/skills/canon-*` copies match them.
2. Run `canon init` in a fresh folder and read the closing message. Expected: it points to `.agents/skills/canon-init/SKILL.md` and asks you to run `/canon-init` in your coding agent. It does not say to open Claude Code.
3. Run `canon doctor` in a repo whose `AGENTS.md` mentions canon and whose `CLAUDE.md` is a standalone file without the word canon. Expected: a warning that names `CLAUDE.md` and offers two fixes: add the nudge to `CLAUDE.md`, or replace its content with an `@AGENTS.md` import.
4. Change that `CLAUDE.md` to only `@AGENTS.md` (extra whitespace is fine). Run `canon doctor` again. Expected: the discovery check passes.
5. Run `canon doctor` in a repo with a `.agents/skills/` folder but no `.claude/` folder. Expected: the skills check passes, and no Claude settings warnings appear.
6. Open the repo in a non-Claude agent (Codex CLI or Antigravity) and run `/canon-spec-review` on a spec. Expected: the review runs, using read-only subagents or one pass after another, and does not stop with a "start a Claude Code session" message. (Not run; see Human Verification Required.)

## Test Results

| Check | Result |
|---|---|
| Lint (`npm run lint`) | Pass (handoff, iteration 2; not re-run by QA) |
| Type-check (`npm run type-check`) | Pass (handoff, iteration 2; not re-run by QA) |
| Unit tests (`npm test`) | Pass (handoff, iteration 2; iteration 1 recorded 2,742 passed, 2 skipped; not re-run by QA) |
| Sync check (`npm run sync-templates:check`) | Pass (re-run by QA after the protected-doc edits) |
| Docs refs (`npm run docs-refs-check`) | Pass (re-run by QA after the protected-doc edits) |
| Build (`npm run build`) | Pass (handoff, iteration 2; `dist/cli/index.js` rebuilt; review confirmed no `dist/` diff) |
| E2E | Skipped: canon-ai is a CLI with no UI surface (spec Validation Required) |

Review lenses re-ran the affected test files during review (436 of 437 passing, 1 skipped, 0 failing). No `deferred_by_spec` rows.

## Human Verification Required

No `human_pending` checks remain in `handoff.md`. These items from the spec's Human Test Plan were not run and need a person:

- Open the repo in a non-Claude coding agent (Antigravity, or Codex CLI) and confirm the canon skills are discovered from `.agents/skills/`.
- In that agent, run the pipeline status skill and the spec-review skill. Confirm neither depends on Claude-only shell preprocessing, question dialogs or Claude subagent types.
- Run project initialization in a fresh temporary repo and confirm the completion message points to the shared init skill path.
- Run the health check in a repo with a shared instructions file and a standalone Claude instructions file. Confirm it checks the shared skills folder and handles the import case.
- Read `AGENTS.md`, `CLAUDE.md` and `docs/operator.md` and confirm headless sessions get only project rules and commands, while operator norms live in `docs/operator.md`.

QA confirmed the diff against the spec's intent through the Acceptance Criteria table in review round 2 (all 13 ACs Met) and the re-run checks above. QA did not independently re-read the code.

## Proposed Changelog

### Added

- Canon's skills now live in `.agents/skills/`, so Codex, Antigravity and other agents can discover them. Claude Code still works through a synced `.claude/skills/` copy. Run `canon upgrade` to add the new folder to an existing repo.
- `/canon-spec-review` runs outside Claude Code. It uses read-only subagents where the agent has them, and runs the three review passes one after another where it does not.

### Changed

- `canon init` no longer tells you to open Claude Code. It points to `.agents/skills/canon-init/SKILL.md` and asks you to run `/canon-init` in your coding agent.
- `canon doctor` checks the skills in `.agents/skills/`, and checks the `.claude/skills/` copies too when Claude Code is in use.
- `canon doctor` now checks the instruction file each agent actually loads. A standalone `CLAUDE.md` that does not mention canon now gets a warning, even if `AGENTS.md` does. The fix is to add the canon nudge to `CLAUDE.md`, or to put `@AGENTS.md` as its first line.
- Canon's skills no longer use Claude-only syntax such as live shell blocks, `AskUserQuestion` and `$ARGUMENTS`, so they behave the same in other agents.

Not in the entry: the gating of the Claude settings checks in `canon doctor`. Every current provider requires Claude, so nothing changes for users today. The two new warnings are intended and are listed as known risks in the spec; this is not a breaking change.

## Judgment Calls to Confirm

- Standalone `CLAUDE.md` pass rule (`canon doctor` discovery check) — chose: pass only when `CLAUDE.md` mentions canon, so an `AGENTS.md`-only mention now warns; alternative: require both files to mention canon.
- `canon-spec-review` outside Claude Code — chose: parallel read-only subagents where the agent has a subagent tool, `spec-review-lens` in Claude Code, and sequential passes otherwise; alternative: stop and tell the user to switch to Claude Code.
- Gate for the Claude-only `doctor` checks (`shouldCheckClaudeConfig`) — chose: run them when `claude` is a required agent or `.claude/settings.json` or `.claude/settings.local.json` exists; alternative: gate on `claude` being required only.
- `allowed-tools` and `effort` frontmatter in `SKILL.md` — chose: keep both; alternative: strip them as Claude-specific.

## Decisions Made

- The sync script prints a `[mirror] regenerated <target> from <source>` notice on `--apply` and `--stage`, and its drift text says to edit the source, not the mirror. Hand edits to `.claude/skills/canon-*` were being overwritten by the pre-commit hook without a message (review F1).
- `Agent` is back in `allowed-tools` for `canon-init`, `canon-spec`, `canon-prune` and `canon-spec-review`. The first iteration had removed it, which the handoff did not record (review F4).
- `model: haiku` in `canon-spec-review` is marked "if supported", since it is Claude-only.
- QA docs freshness: updated the stale `.claude/skills/` locations and the `CLAUDE.md` and `AGENTS.md` operator references in the protected docs listed under Files Changed. QA ran `npm run sync-templates`, which regenerated only `templates/docs/pipeline-orchestrator.md`. QA added no new lessons, pitfalls or decisions to those docs.
- `docs/BACKLOG.md` item 3 (cross-harness skill install) is marked superseded by this task, as the spec's Docs Impact asks.

## Open Questions

- Should the standalone-`CLAUDE.md` rule also require `AGENTS.md` to mention canon? Codex review flagged this as a P2 in round 1. The code follows the Author judgment call above, and the reviewers dismissed the P2 on that basis. Keep the current rule, or require both files?
- Should `canon doctor` pass a repo whose only instruction file is `AGENTS.md`? Claude Code does not load that file on its own. The spec's Decision §4 requires the pass, and the review dismissed a cold-Claude finding on that basis. Keep the spec behavior, or change it?

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| nit | `README.md:198` still says "make `CLAUDE.md` a one-line `@AGENTS.md` import". Change it to "add `@AGENTS.md` as the first line of `CLAUDE.md`", to match the doctor warning and `README.md:162-168`. | resolved (fixed on branch) |
| nit | `tests/sync-canon-templates.test.ts:123`: the missing-source fixture now also deletes the templates copy, so the case where a source is missing but its templates copy remains has no assertion. Add a test that asserts exactly one error and no report for the paired `.claude` entry. | resolved (fixed on branch) |
| nit | `tests/sync-canon-templates.test.ts:135`: the drift test regex does not pin the new "edit <source>; the mirror is generated" suffix. | resolved (fixed on branch) |
| nit | `scripts/sync-canon-templates.mjs:398`: the `--check` hint "edit <source>" misleads when the source is already edited and the mirror is stale. Say "run `npm run sync-templates`; edit the source, not the mirror". | resolved (fixed on branch) |
| nit | `.agents/skills/canon-spec/SKILL.md:16-18`: the "In-progress tasks:" label now dangles above a prose instruction, and there is no guidance if `canon task list` fails. | resolved (fixed on branch) |
| nit | `.agents/skills/canon-status/SKILL.md:12-18`: the session-start commands print unlabeled output (low confidence). | declined (low-confidence) |
| nit | `.agents/skills/canon-init/SKILL.md:190`: `git add docs/ 2>/dev/null` and a `[ -f … ] &&` compound remain. They predate this task and are the same kind of construct the round-1 F5 fix removed from `canon-status` and `canon-spec`. | resolved (fixed on branch) |
| observation | `.agents/skills/canon-prune/SKILL.md` still dispatches one read-only `Agent` per doc group. The spec neutralized only `canon-spec-review`, `canon-spec` and `canon-init`. | untracked |
| observation | The `shouldCheckClaudeConfig` skip branch is reachable only through unit tests until a Claude-free provider preset exists. Cover it end to end when that preset lands. | untracked |

## Quality Log

- Spec verdict: changes_requested
- Human reroute?: No
- Dropped ACs: 0
- Validation gaps: 0
- Notes: Spec review needed one revision (AC-9 pass rule); code review took two rounds, and round 2 was approved with nits.

## Root Cause

- execution: The round-1 plan steps for the mirror notice and edit warning were not built, and the handoff reported no deviations (F1).
- execution: The `canon-spec-review` dispatch paragraph gave contradictory harness cases (F2).
- execution: A mechanical find-and-replace left placeholder sentences inside code spans (F3).
- unrequested-change: `Agent` was removed from four skills' `allowed-tools`, though the spec removed only `AskUserQuestion` (F4).
- execution: Session-start command blocks became agent shell calls whose compound forms fell outside the skills' `allowed-tools` (F5).
- execution: The handoff's AC Coverage rows were mislabeled and the AC-2 command was not recorded (F6).

Maintenance: lessons-learned.md plus this task’s fragment have 33 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
