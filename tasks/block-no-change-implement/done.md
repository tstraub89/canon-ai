# Completion Summary: block-no-change-implement — Block implement runs that change nothing, and record agent session health

> For the human. This is what you need to know.

## What Changed

Implement now blocks when the implementer finishes without changing any file its task's spec lists under Affected Files. It runs after every implement session that isn't a revision: the first pass, a resumed first pass and a reroute. A block stops the run with exit code 2, clears the stored implementer session so the next `canon run` starts fresh, and leaves the worktree alone. The block reason gives the exit code, names the tasks that changed nothing and any other files that did change, points to Blockers in `handoff.md`, and prints the re-run and accept commands. A session that exits non-zero is reported as a failed exit first. Telemetry gained a last column, Health, that counts shell commands, empty commands and reasoning tokens for headless Codex, Claude and agy sessions. Nothing blocks on those counts. Separately, `canon task accept <id> implement` now works without `--force` in a linked worktree whose only uncommitted files are tracked task artifacts. Before, its dirty-tree check misread the first line of `git status` and refused the task's own status file.

## Files Changed

- `src/orchestrator/phases/implement.ts` — manifest check before git writes, one status snapshot after branch setup, the change gate, the block, and the printed recovery commands
- `src/orchestrator/validation.ts` — Affected Files matching and the one-read manifest snapshot used for gate eligibility
- `src/orchestrator/git.ts` — change-set collection for first passes and reroutes
- `src/orchestrator/agents/codex.ts`, `src/orchestrator/agents/claude.ts`, `src/orchestrator/agents/agy.ts` — command and reasoning counts per backend
- `src/orchestrator/agents/backend.ts`, `src/orchestrator/types.ts` — optional session health on metrics and runner results
- `src/orchestrator/metrics.ts` — Health cell, shell-wrapper classification, and the wider table
- `src/task/index.ts` — accept's dirty-tree check reads untrimmed `git status` output
- `templates/docs/pipeline-invocations.md` — Health column and note
- `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` — gate, exemptions, recovery, backend exits, Health
- `docs/architecture.md`, `docs/product-context.md`, `docs/codebase-map.md`, `docs/decisions.md`, `README.md` — gate, Health and the Effort-column wording
- `tests/implement-change-gate.test.ts` — new file: gate, exemptions, branch-switch, git-failure and printed re-run cases
- `tests/recovery-hints.test.ts`, `tests/agent-backend.test.ts`, `tests/task-cli.test.ts`, `tests/metrics.test.ts`, `tests/run-task-ship-docs-fold.test.ts`, `tests/cli.test.ts`, `tests/run-task-code-review.test.ts`, `tests/claude-subagent-metrics.test.ts`, `tests/run-task-safety-routing.test.ts`, `tests/run-task-safety-providers.test.ts`, `tests/run-task-safety-worktrees-pr.test.ts` — coverage for the above and fixture updates so existing fake agents make a real change
- `dist/orchestrator/run-task.js`, `dist/cli/index.js` — rebuilt bundles

## How to Test

1. Start a small task whose spec lists Affected Files, and have the implementer finish without editing any listed file.
2. Expected: `canon run` stops at implement with exit code 2. The reason says which task changed none of its Affected Files, names any other files that did change, and points to Blockers in `handoff.md`.
3. Run the printed command. Expected: a fresh implementer session starts. It does not resume the earlier one.
4. Let that session edit a listed file. Expected: the task moves on to code review as before.
5. Open the task's metrics table. Expected: each non-interactive implementer session shows a Health value with commands, empty commands and reasoning. Interactive rows show `-`.
6. In a linked worktree with a committed branch and a clean tree, run the accept command the block prints, without `--force`. Expected: accept succeeds and the next `canon run` enters code review.

## Test Results

Results below are the implementer's, recorded in `handoff.md`'s Validation Outcomes. QA did not re-run them.

| Check | Result |
|---|---|
| Lint | Pass |
| Type-check | Pass |
| Unit tests | Pass — 2,607 passed, 2 skipped (a Linux-only check and one that needs writable repository Git metadata) |
| E2E tests | Skipped — N/A, canon-ai has no UI or end-to-end surface |
| Build | Pass — `dist/` rebuilt |
| Docs refs check | Pass |
| Template sync check | Pass |
| `git diff --check` | Pass |

Red-first evidence for AC-1, AC-2, AC-13, AC-21 and AC-A1 to AC-A7 is recorded in `handoff.md` at the commits it names.

## Human Verification Required

No validation check is `human_pending`.

Not confirmed by this QA pass or by the automated tests. These need a live run:

- The Human Test Plan in `spec.md` (five steps) has not been run with a real implementer. The gate tests use fake agents that make no edits or make one edit.
- The Health counts were checked against captured stream shapes from one live run per backend. A live run should show plausible values in the metrics table. The Claude value may read `-` if the CLI's event format has changed (see Known Risks).
- The linked-worktree accept fix was tested with a fixture. Run it once in a real linked worktree.

## Proposed Changelog

### Added

- **Implement blocks when nothing it was meant to change has changed.** After an implement session, canon checks that the task's Affected Files changed. If they did not, the run stops with exit code 2 and says which files were expected and what else changed. The block clears the implementer session, so the re-run starts fresh. Re-run the printed command, or accept the result if no change is correct.
- **Telemetry records agent session health.** The invocation table has a new last column, Health, with commands, empty commands and reasoning tokens for non-interactive Codex, Claude and agy sessions. Nothing blocks on these counts. Run `canon upgrade` to widen the shared log's header.

### Fixed

- **Accept no longer refuses task artifacts in a linked worktree.** `canon task accept <id> implement` without `--force` misread the first line of `git status` and refused the task's own tracked status file as uncommitted source.

## Judgment Calls to Confirm

- Reroute change set — count uncommitted and untracked files plus commits made during the session; alternative: compare file contents before and after the session.
- Bundle on a first pass — every gated member must change; alternative: one change anywhere in the bundle.
- Which providers are gated — all three; alternative: Codex only, since the gate reads git, not the agent's stream.
- Interactive and non-zero exits — gated when the backend returns; alternative: gate only clean non-interactive exits.
- Git can't compute the change set — warn and continue; alternative: block.
- Claude sub-agent commands — left out of the session's counts; alternative: add them.
- Health format — one column with named counts; alternative: three numeric columns.
- Interrupted reroute that committed, then resumed — each session captures its own starting HEAD; alternative: keep the first session's HEAD.
- `--force` in the printed re-run — added only when the re-run would otherwise stop before an implementer starts; alternative: repeat whatever flags this run had.
- Scope of the accept fix — read untrimmed output in accept's dirty check only; alternative: stop trimming in the shared `git()` helper. Its other callers rely on trimmed output.
- `worktree: false` task started from another branch — check the manifest in the starting checkout and again after the switch, and either can block; alternative: skip the first check when a switch is coming.

## Decisions Made

- Implement reads one manifest snapshot after branch setup and takes the pass kind, exemptions and implementer session from that snapshot. This is the fix for the stale-status and branch-switch findings in review. The block reason's re-run and accept commands still re-read status after the session.
- The manifest pre-flight runs at phase entry, before any scaffold commit or branch creation.
- The Health shell matcher works on the literal script argument after the `-c` flag, skipping one `--`.
- The accepted gap from the spec's Known Risks stays: if canon is stopped after the agent marks implement done, the next run enters code review without the gate, as it does today.

## Open Questions

None for this pass. The accepted gaps and the choices the spec left to the author are in Judgment Calls to Confirm.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| nit | Health shell matcher still misses options after `-c` (`bash -c -e ''`, `zsh -c -o pipefail ''`) and treats an unquoted newline as a space, so `bash -c ''` followed by `printf x` counts as empty (`src/orchestrator/metrics.ts:50`, `src/orchestrator/metrics.ts:27`). Real agents quote the whole script, so this affects no run today. | untracked |
| nit | A duplicate-header Affected Files table silently yields no files, so the gate skips the task with no warning. Read the raw first cell or reject duplicate headers in the lint (`src/orchestrator/validation.ts:1207`, `src/orchestrator/validation.ts:2114`). Code review's pre-flight is the backstop. | untracked |
| nit | Dirty content inside a listed submodule counts as a change, so a spec that lists a submodule passes when only its working tree changed (`src/orchestrator/git.ts:648`). A submodule entry written as `sub/` also never matches the gitlink path `sub`. | untracked |
| nit | The manifest warning dedupe is a process-wide module Set, so a later implement entry in the same `canon run` process suppresses the same warning. A per-call Set passed through `runImplementPhase` would remove the cross-phase state (`src/orchestrator/phases/implement.ts:20`). | untracked |
| nit | The TaskContext snapshot in implement hand-copies the fields `buildPipelineState` builds. The `_resumeId` parameter is now unused, and `snapshot` keeps the pre-switch provider (`src/orchestrator/phases/implement.ts:236`, `src/orchestrator/phases/implement.ts:182`). | untracked |
| nit | When a Claude resume is not found and the fresh attempt returns no result, the Health written to metrics is the first attempt's, so it can differ from the block reason's counts (`src/orchestrator/agents/claude.ts:289`). | untracked |
| nit | The second manifest check after branch setup blocks without an exit reason, so the exit marker carries none. The gate itself sets one (`src/orchestrator/phases/implement.ts:151`). | untracked |
| nit | The block message parses porcelain with `parsePorcelain`, and accept uses `parsePorcelainPath`. The two disagree on C-quoted names and on the destination side of a staged rename into `tasks/<id>/`. The mismatch predates this task (`src/orchestrator/phases/implement.ts:136`, `src/task/index.ts`). | untracked |
| observation | Once the Health counts from real runs give a baseline, decide whether a threshold should block. The spec deliberately records only, and the gate is only a floor: a degraded session that makes one small edit still passes. | untracked |
| observation | The restart gap is accepted: if canon stops after an agent marks implement done, the next run enters code review ungated. If a run is seen stopping there, a pending record in `status.json` would close it. The spec rejected that record for now (`tasks/block-no-change-implement/spec.md`, Known Risks). | untracked |

## Quality Log

- Spec verdict: changes_requested
- Human reroute?: Yes
- Dropped ACs: 2
- Validation gaps: 0
- Notes: Two rounds of code review plus a spec-gap halt on the linked-worktree accept bug led to a reroute with a spec amendment (AC-A1 to AC-A10); AC-10 and AC-21 were partial until then.

## Root Cause

- execution: printed accept command failed for a task with no stored base_branch, since the gate's base fell back to the default branch while accept requires the field.
- execution: Health matcher counted `bash -c -- ''` as non-empty because it read `--` as the script.
- execution: Health matcher missed shell wrappers with separate flags such as `bash -l -c ''`, and options before `-c`.
- plan-error: the first-pass manifest pre-flight ran after the scaffold commit and branch creation, so a broken spec left changes behind.
- plan-error: a `worktree: false` task's pass kind and exemptions came from status read before the branch switch, and a task branch with no Affected Files was silently ungated (AC-21 partial).
- spec-gap: the printed accept command fails in a linked worktree because the fix belongs in accept, which the spec excluded. Resolved by AC-A7 and AC-A9.

Maintenance: lessons-learned.md plus this task’s fragment have 24 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
