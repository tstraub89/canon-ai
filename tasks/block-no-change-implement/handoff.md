# Implementation Handoff: block-no-change-implement

> Author: implementer | Spec: `tasks/block-no-change-implement/spec.md` | Plan: `tasks/block-no-change-implement/plan.md`
>
> Cumulative through reroute round 1. Prior review findings are in `tasks/block-no-change-implement/review-prior-1.md`.

## Changes

| File | What Changed |
|---|---|
| `src/orchestrator/phases/implement.ts` | Check the manifest before scaffold and branch writes, then validate the active checkout. Choose the prompt, gate, and compatible implementer session from the active task state. Record blocks and print recovery commands. |
| `src/orchestrator/git.ts` | Collect branch or session changes and working-tree paths, preserving rename sides and Git errors. |
| `src/orchestrator/validation.ts` | Evaluate Affected Files matches and read the post-setup manifest once for both diagnostics and eligibility. |
| `src/orchestrator/agents/codex.ts` | Count command executions and sum per-turn reasoning. |
| `src/orchestrator/agents/claude.ts` | Count main-session Bash calls and final thinking tokens with a fresh tally on fallback. |
| `src/orchestrator/agents/agy.ts` | Count command steps and use the final or partial thinking total. |
| `src/orchestrator/agents/backend.ts`, `src/orchestrator/types.ts` | Carry optional session health in metrics and runner results. |
| `src/orchestrator/metrics.ts` | Classify the literal script argument in shell wrappers, including one end-of-options marker after the command flag. Format and write the Health cell. |
| `src/task/index.ts` | Read untrimmed porcelain for the implement accept dirty-tree check. |
| `templates/docs/pipeline-invocations.md` | Add the adopter Health note and column. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Document manifest timing, gate behavior, recovery, backend exits and Health. |
| `docs/architecture.md` | Describe the gate in the implement lifecycle and Health in Telemetry. |
| `README.md` | Describe the final telemetry column. |
| `docs/decisions.md` | Update the Effort rule for the wider table. |
| `docs/product-context.md` | Describe gate blocks and recovery. |
| `docs/codebase-map.md` | Document session health and locate the change-gate fixtures. |
| `tests/implement-change-gate.test.ts`, `tests/recovery-hints.test.ts` | Cover gate behavior, branch-switch state, early pre-flight and executable recovery hints, including linked-worktree accept. |
| `tests/agent-backend.test.ts` | Exercise command deduplication, wrapper arguments, reasoning, fallback and failure Health. |
| `tests/metrics.test.ts`, `tests/run-task-ship-docs-fold.test.ts`, `tests/cli.test.ts` | Pin the metrics width, old row preservation, template parity and header upgrade or fold. |
| `tests/run-task-code-review.test.ts`, `tests/claude-subagent-metrics.test.ts` | Assert the Health cell on cold reviews and sub-agents. |
| `tests/run-task-safety-routing.test.ts` | Give fixtures real Git changes and recorded implementer sessions for the resumable cases. |
| `tests/run-task-safety-providers.test.ts` | Give successful reroute and manifest-recovery fixtures an Affected File edit. |
| `tests/run-task-safety-worktrees-pr.test.ts` | Have the fake implementer edit an Affected File in the task worktree. |
| `tests/task-cli.test.ts` | Verify accept still refuses a first-line unstaged tracked source edit and prints its raw porcelain path. |
| `dist/orchestrator/run-task.js`, `dist/cli/index.js` | Rebuild both bundles. |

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

The implement change gate checks whether the work touched the task's declared files before evidence can advance or retry the phase. First passes use the branch diff and reroutes use changes from the session's starting HEAD, with working-tree edits included in both. Phase entry validates the manifest before Git writes. After branch setup, the active checkout supplies the status and manifest for prompt selection and gate eligibility. Health is diagnostic. Implement accept preserves Git's status columns so linked worktrees can use the ordinary coverage checks.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| Read one manifest snapshot in `src/orchestrator/validation.ts` and derive both the diagnostics and files from its contents. | Separate lint and path reads could consult different contents. The existing Affected Files parser is shared with other consumers. | AC-21, AC-A1 and AC-A5 |
| Resolve and validate the implementer slot using the captured statuses. | The general session resolver reads statuses on demand. Reusing its backend predicate and slot clearing keeps selection on the same snapshot, including legacy sessions and bundle mismatch handling. | AC-3, AC-A3, AC-A4 and AC-A10 |
| Rebuild the handoff as a cumulative record. | This reroute explicitly requests a rewritten handoff. Confirmed baseline and revision red-first evidence is retained below. | All |
| The original implementation captures admitted manifests before the session and refreshes current metadata for recovery. It uses real Git fixtures and the captured backend field shapes. | These choices bind recovery to the current state and reproduce checkout and stream behavior without external agent calls. | AC-1–15, AC-18–21 and AC-23 |

## AC Coverage

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | The fake agent writes a handoff with only its own path, marks implement done, and returns zero. The run blocks with one agent call and never enters code review. |
| AC-2 | Met | The unfilled handoff run blocks with one call. The base invokes a second, resumed call. |
| AC-3 | Met | Both worktree members escalate, the exit marker carries the persisted reason, the unrelated session slots survive, and the retry has no resume ID. The unrelated edit remains on disk. |
| AC-4 | Met | Named fresh and resumed fixtures cover edits, additions, deletions, both sides of a rename and directories. Additional fixtures cover committed and interrupted work. |
| AC-5 | Met | Prior commits alone block. Current and inherited uncommitted changes pass. A session commit restoring the file to its base content passes when it changes the session's starting tree. |
| AC-6 | Met | Tests vary which bundle member changes, including both directions on a reroute and both outcomes when one member is reroute-exempt. |
| AC-7 | Met | Artifact-only manifests and all-exempt reroutes pass. An unchanged task template blocks and an edited template passes. Leftover telemetry neither satisfies the gate nor appears in the reason. |
| AC-8 | Met | The block names the unrelated edited file. |
| AC-9 | Met | Three headless providers report counts, the exit code, the handoff pointer and re-run command. Interactive Codex omits the counts. |
| AC-10 | Met | Six original recovery fixtures and the linked-worktree regression execute the printed accept command and reach code review. |
| AC-11 | Met | Both existing implement hallucination tests pass with their original assertions. |
| AC-12 | Met | Removing a temporary repository's base ref makes the branch diff fail. The gate warns and leaves implement unblocked. |
| AC-13 | Met | The extended Codex stream records 14 commands, 9 empty scripts and 12 reasoning tokens. The silent true command still counts as nonempty. |
| AC-14 | Met | Claude deduplicates tool IDs and ignores sub-agent events for Health. Claude fallback starts a new tally. agy deduplicates ACTIVE and DONE and prefers the session total. |
| AC-15 | Met | A session emitting an empty command and zero reasoning tokens passes after editing an Affected File. |
| AC-16 | Met | Template and skeleton match. Tests preserve previous rows through header widening, upgrade and folding into a shared log with the Effort header. |
| AC-17 | Met | The root orchestrator guide and mirror are in sync. The architecture doc covers the gate and Health. The spec's trailing-Effort search finds no matches. |
| AC-18 | Met | Tests record partial Health for Codex, Claude and agy failures, and a dash on interactive, sub-agent and cold-lens rows. |
| AC-19 | Met | The resumed no-change run uses the stored ID once and clears it and its backend tag on block. |
| AC-20 | Met | Both returned non-zero backends lead the reason with the failed exit and code. |
| AC-21 | Met | Missing and fused-row manifests skip with a warning under force. Active-checkout results govern the gate after a branch switch. |
| AC-22 | Superseded | AC-A9 narrows the original accept exclusion to the one authorized porcelain hunk. |
| AC-23 | Met | Each required test runs the printed command with its exact flags and checks that the new implementer call has no resume argument. Two more tests verify the command when the session repairs or breaks a manifest. |
| AC-A1 | Met | The malformed tracked spec remains dirty, the base tip stays put, and no task branch, worktree or agent call appears. |
| AC-A2 | Met | Repairing the main checkout spec after the same entry block lets a plain re-run start one implementer. |
| AC-A3 | Met | The destination's second-round reroute prompt names the correct amendment heading and the no-change session blocks as a reroute. |
| AC-A4 | Met | The destination prompt lists the secondary's exemption. Editing only its Affected File blocks the gated member and the bundle. |
| AC-A5 | Met | Both destination-malformed tests pass. Identical failures warn once, while a valid destination remains gated even after an entry warning. |
| AC-A6 | Met | The end-of-options stream reports three commands and two empty scripts. |
| AC-A7 | Met | The exact unforced accept command succeeds with a leading-space tracked task-artifact line, and the next run enters code review. |
| AC-A8 | Met | An unstaged tracked source edit still blocks accept and the diagnostic includes its full path. |
| AC-A9 | Met | The cumulative branch and worktree diff exclude the orchestrator entry point and status templates. The task CLI diff is one dirty-status read hunk and the type diff adds no phase-entry field. |
| AC-A10 | Met | A destination with no stored implementer starts fresh despite the caller's ID. A destination with a compatible stored session resumes that ID. Both get the destination's reroute prompt. |

## Edge Cases Considered

- A malformed starting manifest still blocks without force even when another branch holds a valid copy. Under force the destination manifest governs gate eligibility.
- The reroute comparison uses the net diff from the starting HEAD. An in-session commit that restores base contents can count when that commit changes the session's starting tree.
- For dirty-tree recovery with an unreadable base, the printed accept command includes force and says when it can be dropped after cleanup. The command for a linked worktree with a readable committed diff retains ordinary accept checks.
- A reviewer-confirmed shell grammar boundary is pinned separately from the existing provider Health streams. The matcher consumes one marker before the script.

## Blockers

None open. The amendment authorizes the accept read fix and the linked-worktree regression that resolves the prior AC-10 spec gap.

## Red-First Evidence

The **amendment focused command** exercised the red-first cases before editing production code at `9e5e1d6`:

```sh
node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='red-first: (a first worktree pass|fixing the spec|a worktree-disabled|the printed unforced|an end-of-options)|branch-switch reroute selects|malformed starting manifest|task accept refuses dirty working tree' tests/agent-backend.test.ts tests/implement-change-gate.test.ts tests/task-cli.test.ts
```

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-1 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='red-first' tests/implement-change-gate.test.ts` | `afd7cccc58b2f0faa8ce39971b142a3177fd326a` | The handoff-only commit was accepted. The test saw `Current phase: code_review`. | Pass. The run exits 2 at implement with one agent call. |
| AC-2 | Same red-first command | `afd7cccc58b2f0faa8ce39971b142a3177fd326a` | The agent log had two Codex calls and the output showed the resumed retry. | Pass. The run exits 2 and the log has one call. |
| AC-13 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='checked-out task branch\|Codex Health counts' tests/agent-backend.test.ts tests/implement-change-gate.test.ts` | `84b43366820899a588d65e5eaddf6e10cc843995` with the updated tests | Codex recorded 5 empty commands instead of 9, with the expected command and reasoning counts. | Pass. The row records 9 empty commands. |
| AC-21 | Same focused command | `84b43366820899a588d65e5eaddf6e10cc843995` with the new tests | Both modes returned from the phase with empty stderr despite the missing task-branch manifest. | Pass. Unforced blocks before spawn and forced logs the exemption. |
| AC-A1 | Amendment focused command | `9e5e1d637f67d4c291b7b576f2211f4a0944e148` | The malformed scaffold moved the base tip before the block. | Pass. The branch, worktree, base tip and dirty spec assertions hold. |
| AC-A2 | Amendment focused command | `9e5e1d6` | After fixing the main checkout spec, the plain re-run still reported the missing manifest from the worktree and called zero agents. | Pass. The repaired spec reaches one Codex call. |
| AC-A3 | Amendment focused command | `9e5e1d6` | The fake agent received the first-pass prompt without the second amendment heading. | Pass. The prompt names round 2 and the run exits 2 with the reroute reason. |
| AC-A4 | Amendment focused command | `9e5e1d6` | The prompt asked the secondary for its amendment instead of marking it exempt. | Pass. The prompt records the exemption and the secondary-only edit cannot satisfy the gate. |
| AC-A6 | Amendment focused command | `9e5e1d6` | The three commands produced zero empty scripts. | Pass. The result and metrics cell report two empty scripts. |
| AC-A7 | Amendment focused command | `9e5e1d6` | The unforced command exited 1 and reported the tracked status artifact as a dirty source path. | Pass. The printed command exits 0 and the next run enters code review. |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | The baseline and amendment red-first rows give observed failures. The earlier gate-disabled run failed the selected bundle, reroute, Git and recovery assertions. The forced invalid-manifest tests pin both stderr and gating, including the entry-only warning on a valid destination and single warnings for an identical invalid destination. Missing-base cases execute the printed command and recover. The amended session tests pin the actual resume argv, round-2 prompt and the absence of the starting ID. An isolated replay against the committed source also reproduced both stale-session selections and the missing leading space in the source-dirt diagnostic. The counterexample checks the first raw porcelain line and the full path in the refusal. The telemetry tests pin backend counts, the eleventh cell, header parity and byte-for-byte fold preservation. |
| Restatement sweep | Searched for `manifest pre-flight`, `manifest failed pre-flight`, `working tree is not clean`, `missing base_branch`, implement session references, shell-wrapper descriptions and the trailing-Effort patterns. The gate paragraph in the operator guide and managed mirror explains both manifest checks and destination-based skipping. The existing session and Health descriptions still apply. The shared invocation ledger keeps its historical header until upgrade. The pipeline recovery skill describes its other named block types and the task CLI diagnostic retains the same recovery rules. |
| Sibling parity | First, resumed, reroute and revision implement passes run both validations, while the entry review-loop cap stays tied to dispatch state. The active snapshot supplies prompt context, amendment headings, exemption flags and implementer session selection. Incompatible slots still clear the bundle's implementer pair and leave other slots alone. Plan and review dispatch, evidence retry and review-entry auto-commit retain their existing paths. All three backend tallies share the shell matcher. Forced accept and review acceptance retain their previous routing. The unforced implement accept change affects only how it reads porcelain, and a source-dirt test exercises its refusal path. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| Focused amendment and parity tests | Pass | Twenty tests passed, including the original revision assertions. |
| `npm run lint` | Pass | Type-aware lint. |
| `npm run type-check` | Pass | TypeScript check. |
| `npm test` | Pass | 2,607 passed and 2 skipped. The skipped checks require Linux and writable repository Git metadata, respectively. |
| `npm run build` | Pass | Rebuilt the orchestrator and CLI bundles. |
| `npm run docs-refs-check` | Pass | All references resolved. |
| `npm run sync-templates:check` | Pass | Managed templates match. |
| `git diff --check` | Pass | No whitespace errors. |

## Ready for Review

- [x] All current spec ACs met
- [x] All required validation checks pass
- [x] Deviations recorded
