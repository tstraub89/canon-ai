# Implementation Handoff: codex-failure-reason

> Author: Codex | Spec: `tasks/codex-failure-reason/spec.md` | Plan: `tasks/codex-failure-reason/plan.md`

## Changes

| File | What Changed |
|---|---|
| `src/orchestrator/agents/codex.ts` | Captures the last usable Codex failure events, bounds the displayed message, and classifies usage limits for headless sessions and cold reviews. |
| `src/orchestrator/agents/backend.ts`, `src/orchestrator/types.ts` | Adds optional failure and counter-snapshot fields to results, plus the usage-limit escalation marker. |
| `src/orchestrator/agents/errors.ts` | Adds the usage-limit error kind and shared formatting for a failure reason. |
| `src/orchestrator/state.ts` | Records an optional usage-limit marker on a phase escalation. |
| `src/orchestrator/phases/implement.ts` | Shares the handoff-evidence check, stops incomplete usage-limit calls before implement gates, reports other failure messages in gate reasons, and selects partial-work resumption. |
| `src/orchestrator/phases/spec-review.ts` | Captures phase-entry review state and restores verdict and counters when a limit interrupts the round. |
| `src/orchestrator/phases/code-review.ts` | Passes the cold Codex failure message or usage limit to the existing park. |
| `src/orchestrator/main.ts` | Handles usage-limit escalation, exit reasons and sessions for the bundle. Applies the completion rule to retry results and preserves ordinary failure messages in stop reasons. |
| `tests/codex-failure-reason.test.ts` | Covers event selection, usage-limit classification, implement and spec review stops, retries, session continuity, bundle state, worktree state and the watch classification. |
| `tests/implement-change-gate.test.ts`, `tests/run-task-safety-helpers.ts` | Shares the implement fixture, adds fake Codex result sequences, and checks ordinary change-gate and no-change revision reasons. |
| `tests/run-task-code-review.test.ts` | Exercises cold-review failure reporting, successful recovery from an earlier event and the delicate full-send command. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Documents the warnings, usage-limit stop, re-run guards, counter rollback and resumption. |
| `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | Adds operator recovery for a Codex usage limit. |
| `docs/architecture.md`, `docs/product-context.md`, `docs/decisions.md`, `docs/patterns.md` | Updates the routing, auto-block, operator recovery, and backend-tagged session contracts. |
| `dist/orchestrator/run-task.js` | Rebuilt with the orchestrator changes. |

## Canon Governance

The authoritative provenance is in `tasks/codex-failure-reason/status.json` under `canon`.

| Field | Source |
|---|---|
| Upstream repo | `canon.upstream_repo` |
| Upstream commit | `canon.upstream_commit` |
| Orchestrator commit | `canon.orchestrator_commit` |
| Codex CLI | `canon.codex_cli` |
| Claude Code | `canon.claude_code` |
| Canon version | `canon.canon_version` |

## Intent & Rationale

Codex failure events provide an actionable message even when stdout contains partial agent output. Both headless runners use one message tracker. Implement and spec review check completion at the call boundary, while the cold lens uses its existing obtained-review check. A usage-limit failure uses the established phase park to block the bundle and record one escalation per task. The escalation keeps recovery instructions in the operator reason so the partial-work prompt can use the failure cause alone.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| Retry completion checks all task IDs in the run. | The spec defines completion across the run for either call. A one-task retry can finish its target while a sibling remains incomplete. | AC-9, AC-21. Added an implement bundle retry test in which only the retried member finishes. |
| Capture review state before marking the phase in progress and pass the snapshot through the active phase result into routing. | `src/task/index.ts` fills absent review counters in its phase writer. Capturing earlier restores absent fields as well as values. Passing the snapshot explicitly keeps it scoped to the active phase. | AC-9, AC-10. Tests cover real review writes and a legacy absent counter. |
| Return the message on the phase result and consume the usage-limit flag in the phase or retry that received it. Keep the failure text in the existing error reason. | The park needs the error kind, cause and session ID. The bounded message is already in the cause, so it needs no duplicate field on the exception or a flag on phases that have already handled the limit. | AC-3 through AC-5, AC-11. |
| Exercise cold-review parks and ordinary spec-review crashes through the real orchestrator with fake CLIs. | This verifies warning, backend dispatch, resulting escalation and re-run guards together. The retry wrapper retains its existing string result. | AC-4, AC-5, AC-20. |
| Rebuilt both output entry points. The build emitted a diff only for the orchestrator bundle. | `dist/cli/index.js` is byte-identical to the base after the standard build. | AC-18, AC-19. |

## AC Coverage

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | The fake runner emits both events and exit 1. The exit warning includes the selected message exactly once. |
| AC-2 | Met | Tracker tests pin selection, whitespace normalization, malformed values, and 500 characters including the ellipsis. Runner tests pin the empty-message warning and clean-exit suppression. |
| AC-3 | Met | Fake self-signals pin the SIGTERM reason with and without a message. The runner shares the same message suffix with its stall and spawn-error branches. |
| AC-4 | Met | `tests/run-task-code-review.test.ts` verifies generic, ordinary and usage-limit reasons, obtained review after an error, and startup refusal on the unforced delicate full-send command. |
| AC-5 | Met | Spec-review crash, implement change-gate and revision escalations include the failure text. Failed implement recovery records the retry message or the first message when the retry supplies none. |
| AC-6 | Met | The changed first pass with an incomplete handoff makes exactly one Codex call and records a usage-limit block and exit reason. |
| AC-7 | Met | First-pass and reroute fixtures with no affected change produce the usage-limit reason and omit the change-gate and accept advice. |
| AC-8 | Met | Revision with no changes, revision with partial changes, and reroute with partial changes all block with a previously valid handoff. Tests exclude review entry and hallucination wording. |
| AC-9 | Met | Failed and successful first implement calls lead to a usage-limit stop on retry, even when the retry writes valid evidence without finishing the phase. Spec-review retry restores the earlier counters. A completed single-task implement retry reaches code review. |
| AC-10 | Met | Single and bundled spec review stops preserve the phase-entry verdict and counter values. The real phase writer increments the second member to 3 before the stop. The printed command resumes Codex under cap 3. |
| AC-11 | Met | Implement and spec-review stops assert one escalation per task, the full exit marker, reset and credit/cap/quota recovery text, and a cause free of operator instructions. |
| AC-12 | Met | A complete implement call with a trailing limit still reaches the change gate. A done flag with invalid evidence parks on both first pass and revision, retaining the session. |
| AC-13 | Met | Non-limit errors still retry. The same limit text in an agent message, command output and stderr does not classify the call as a usage limit. |
| AC-14 | Met | Watch's idle classifier reads the actual status produced by the AC-6 stop and returns `auto_block` for implement. |
| AC-15 | Met | The first-pass block stores the tagged Codex thread and re-runs with partial-work instructions and the failure cause. |
| AC-16 | Met | Re-running a stopped revision and reroute resumes the thread with their respective prompts. |
| AC-17 | Met | An interrupted re-run left in progress receives the partial-work prompt. A later ordinary implement block starts fresh, and switching to Claude avoids resuming the Codex ID. |
| AC-18 | Met | The base-to-working-tree diff for `src/orchestrator/agents/agy.ts` and `src/orchestrator/agents/claude.ts` is empty. |
| AC-19 | Met | The documented recovery, resumption, counter and change-gate rules match the implementation. Both managed mirrors passed the sync check. |
| AC-20 | Met | The tests execute the printed command for delicate full-send in each phase, a forced invalid manifest, a late invalid manifest, and a delicate bundle with a late sibling manifest problem. Each command respects the applicable pre-flight or startup guard. |
| AC-21 | Met | The spec-review bundle and implement retry bundle fixtures each park both tasks after one member completed the phase. |
| AC-22 | Met | A fresh limit without a thread event clears the role ID, legacy ID and backend tag. The next spawn starts fresh. |
| AC-23 | Met | The phrase table covers all five supported messages, uppercase variants and near misses. The out-of-credits integration case stops implement after one call. |

## Edge Cases Considered

- An interrupted first-pass re-run can already be in progress. A compatible stored session and the latest implement escalation select the partial-work prompt in that state.
- A resumed call can omit a new thread event. The stop keeps the attempted session ID. A fresh call without an ID clears the stale implementer slot.
- A completed cold review can contain an earlier recoverable error. Its result discards the failure message.
- An implement artifact fix-up still uses its best-effort result path. The shared Codex runner reports its message in the warning.
- The human smoke test needs a live Codex account at its limit. The executed tests use fake CLIs.

## Blockers

- [ambiguity] Does retry completion mean the retried member or the whole invocation? The plan described the retried member. This implementation uses the spec's explicit run-wide completion definition and tests the bundle case.
- [ambiguity] What should the delicate full-send note say the flag bypasses? The spec's shorthand says it skips manifest checking, while the approved plan nit and current implement pre-flight say Canon still checks every manifest and warns. The note follows the verified behavior. The flag permits progress past manifest problems and skips the change gate for tasks with those problems. The printed command itself omits the flag.

## Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-1 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern 'red-first AC-' tests/codex-failure-reason.test.ts` | `4ecf38275aa3d4ed07f0ac08d68a6a8f8004ac22` | Expected one occurrence in the warning, received zero. The warning showed only exit status 1. | Passed with the status and exactly one message in the warning. |
| AC-6 | `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern 'red-first AC-' tests/codex-failure-reason.test.ts` | `4ecf38275aa3d4ed07f0ac08d68a6a8f8004ac22` | Expected one Codex invocation, received two. The log showed insufficient handoff evidence and a one-shot retry. | Passed with one invocation, a blocked status, and the usage-limit exit reason. |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | The AC Coverage rows identify the state, message, command and count each test asserts. Red-first runs confirmed AC-1 and AC-6 against the base. Independent mutations in a temporary checkout reproduced the absent warning, extra implement retry, evidence-based retry advance, spec-review counter drift on the first call and retry, fresh argv in place of resume, and retained stale ID for AC-1, AC-6, AC-9, AC-10, AC-15 and AC-22. The ordinary failure tests require each stop's selected message and the expected recovery attempt. Successful calls, complete implement, ambient limit text and provider switching pin the boundaries that must keep their existing routing. The watch assertion consumes a real fixture status. |
| Restatement sweep | Searched for cold-Codex unavailable and hard-fail text, crashed spec review and stale verdict text, Claude-only session retention, implement change gate and session clearing, credits/quota advice, and revision hallucination text across `src/`, `docs/`, `templates/`, `.claude/`, `.canon/`, `tests/` and `README.md`. Updated the current operating rules and both managed mirrors. `docs/codebase-map.md` still describes the same modules and entry points. `docs/task-quality-log.md` describes the original crash guard as historical task evidence. `.canon/templates/status.json` initializes escalations as an empty array, so an optional field inside later escalation entries needs no scaffold change. |
| Sibling parity | Both Codex headless streams share failure-event selection. Interactive dispatch, Claude and agy use their existing contracts. First-call and retry stops share the same bundle park. The snapshot covers the initial and retry spec-review paths in the active task checkout. Tested implement first pass, revision, reroute, both retry results, worktree review state, protected startup and manifest paths, and the cold-lens success and failure boundary. Checked artifact fix-up through its existing exit-code result branch, the ordinary crash guard, and `canon task accept` recovery for a change-gate block. Usage-limit recovery uses the printed run command. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint with warnings denied. |
| `npm run type-check` | Pass | TypeScript completed without diagnostics. |
| `npm test` | Pass | 2,657 passed, 2 skipped, 0 failed on Node 24.24.0. |
| `npm run build` | Pass | Both entry points rebuilt. `dist/orchestrator/run-task.js` contains the generated change. |
| `npm run sync-templates:check` | Pass | All canon-managed files match their mirrors. |
| `npm run docs-refs-check` | Pass | Documentation references resolved. |
| `git diff --check` | Pass | No whitespace errors. |
| Affected Files and backend scope | Pass | All 22 changed paths outside the task artifacts are declared in the spec. The agy and Claude runner diffs are empty. |

## Ready for Review

- [x] All spec ACs met (see AC Coverage table above)
- [x] All applicable validation checks pass (no failures)
- [x] All deviations from plan documented with rationale

## Iteration 2 — addressing review round 1

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/phases/spec-review.ts` | Captures phase-entry review counters for interactive Codex calls so a later headless retry can restore them. |
| `src/orchestrator/main.ts` | Records a backend-labelled reason when phase recovery fails and carries the reroute baseline into a usage-limit park on either call. |
| `src/orchestrator/phases/implement.ts` | Uses the saved Git baseline for a usage-limit continuation of the same Codex session and amendment. |
| `src/orchestrator/agents/errors.ts`, `src/orchestrator/types.ts`, `src/orchestrator/state.ts` | Pass the baseline to the durable usage-limit escalation and associate it with the resumed session and amendment round. |
| `src/orchestrator/phases/code-review.ts`, `tests/run-task-code-review.test.ts` | Keep the cold-lens context and phase status in the usage-limit reason and check them through the fake CLI. |
| `tests/codex-failure-reason.test.ts` | Reproduces all three review findings and guards against reusing the baseline for another amendment or session. |
| `docs/architecture.md`, `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Document retry exit reasons, retries after interactive calls, and the reroute change-gate baseline. |
| `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | Explain how earlier commits count when resuming the same reroute after a usage limit. |
| `dist/orchestrator/run-task.js` | Rebuilt the orchestrator bundle. |

### Findings addressed

- **Correctness 1:** An interactive spec review can reach a headless retry. Capturing the bundle snapshot before both interactive and headless Codex calls lets the existing retry park restore the phase-entry counters and verdicts. The fixture moves the sibling from 2 to 3 during the interactive call, verifies both are restored to 2, and executes the recovery command under cap 3.
- **Correctness 2:** The shared incomplete-phase stop now records the retry failure text and its backend name, falling back to the first call's failure text when needed. The ordinary spec-review retry test asserts the recorded exit reason includes the auth message and verifies the stop adds no escalation.
- **Correctness 3:** An implement usage-limit escalation records the change gate's original HEAD for a resumable reroute. Re-running this session for the same amendment uses that HEAD and counts source commits made before the interrupted handoff. Tests exercise both the first call and the one-shot retry. A second limit keeps the original baseline, and a later amendment or different session uses a new baseline. If an old status lacks this metadata or its commit cannot be resolved, the gate captures the current HEAD.
- **Optional cleanup:** Cold-review limit stops identify the unavailable cold Codex lens and say the phase has not advanced. The cumulative Self-Check now names the ordinary change-gate and no-change revision tests explicitly.

### AC deltas

| AC | Status | Evidence |
|---|---|---|
| AC-4 | Met | The cold usage-limit reason preserves lens and phase context and continues to use the limit-specific recovery command. |
| AC-5 | Met | Failed ordinary spec-review retry records its Codex message in the exit marker. Existing implement retry preference and fallback tests still cover both sources. |
| AC-9, AC-10 | Met | The interactive bundle reaches a headless retry, restores all review counters and verdicts, then reaches Codex again under the original cap. |
| AC-16 | Met | The usage-limit continuation counts previously committed reroute work and advances to code review after writing the handoff. Session and amendment tests pin the boundary. |
| AC-19 | Met | The updated docs and recovery mirror describe these behaviors. |

### Blockers

- [ambiguity] Should the delicate full-send note use the shorthand in the spec's *Re-run command* term or describe the current manifest behavior? As documented in Iteration 1 and confirmed in round 1, this implementation follows the verified behavior and the approved plan wording. Canon checks every manifest. The flag permits continuing past manifest problems and skips the change gate for the tasks with those problems. The printed command omits the flag. The review marked the wording discrepancy non-blocking and assigned any spec amendment to the human.

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | The baseline AC table identifies each assertion, and the initial AC-1 and AC-6 red-first runs remain applicable. Iteration 1 mutations reproduced lost messages, extra recovery, counter drift and incorrect session handling. In `tests/implement-change-gate.test.ts`, the mixed exit-3 test pins the failed exit and auth text in the change-gate reason, and the no-change revision test pins the failure text in its revision escalation. In `tests/codex-failure-reason.test.ts`, an interactive spec-review retry left a sibling at 3 on pre-fix HEAD `5122dc7a4eb390106f89297383249d04b6fb6c48`, the ordinary retry marker read only `process.exit code=2`, and the committed reroute tests hit the no-change gate after both first-call and retry limits. The revised tests require restored verdict and counters, a backend-labelled exit reason, and progression to code review using the previously committed change. A second limit must preserve the saved baseline. In an isolated copy, removing both the session and round checks made both negative fixtures miss the expected change-gate block. The cold fixtures require the unavailable-lens text and phase status in their escalation as well as the existing command checks. |
| Restatement sweep | Searched for cold-lens unavailable text, crash and stale verdict handling, retained session rules, credits/quota advice, implement change-gate and hallucination reasons, and review recovery across `src/`, `docs/`, `templates/`, `.claude/`, `.canon/`, `tests/` and `README.md`. This round also searched for session starting HEAD and pre-session SHA, usage limits during a retry, and incomplete-phase exit reasons. Updated all current duplicate statements found in the operator, architecture and recovery docs and synced the managed mirrors. `docs/patterns.md` already describes the unified retry park and counter restoration. `docs/codebase-map.md` describes the same modules and entry points, while `docs/task-quality-log.md` is historical task evidence. `.canon/templates/status.json` still initializes an empty escalation array and needs no default for optional entry metadata. |
| Sibling parity | Both headless Codex streams share failure-event selection. The spec review snapshot now covers interactive and headless entry. Headless first-call and retry stops share the durable park, including the active checkout and complete-bundle exceptions. Retry diagnostics use the same stop for missing implement evidence and incomplete phases while preserving the ordinary crash park, reviewer-set block, and usage-limit routes. The reroute baseline is used only by a compatible Codex continuation whose latest implement escalations, resumed session and amendment counters agree across the bundle. First pass, revision, another amendment and a different session keep their respective gate baselines. Cold-review acquisition still uses its existing success signal and one-off session. Claude and agy retain their existing agent contracts, and artifact fix-up keeps its best-effort exit-code path. The recovery and change-gate fixtures also cover provider switches, explicit accept, worktree state and delicate startup and manifest guards. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint with warnings denied. |
| `npm run type-check` | Pass | TypeScript completed without diagnostics. |
| `npm test` | Pass | 2,663 passed, 2 skipped, 0 failed on Node 24.24.0. |
| `npm run build` | Pass | Both entry points rebuilt. Only `dist/orchestrator/run-task.js` changed. |
| `npm run sync-templates:check` | Pass | Both managed pairs match. |
| `npm run docs-refs-check` | Pass | Documentation references resolved. |
| `git diff --check` | Pass | No whitespace errors. |
| Affected Files and backend scope | Pass | The cumulative handoff covers all 22 committed paths and all 15 revision paths. All are declared in the spec. The agy and Claude runner diffs are empty. |

## Iteration 3 — addressing review round 2

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/phases/implement.ts` | Shares the usage-limit continuation baseline between the reroute gate and the revision check. Validates the original HEAD, ancestry, base and round, and uses the same rule for interactive re-runs. |
| `src/orchestrator/main.ts`, `src/orchestrator/agents/errors.ts` | Pass the implement baseline to the phase park on first calls and retries, including revisions. |
| `src/orchestrator/types.ts`, `src/orchestrator/state.ts` | Store the baseline with the session ID and amendment and review counters. Preserve read compatibility with reroute-only escalation records. |
| `tests/codex-failure-reason.test.ts` | Adds Git fixtures for history changes, a clean revision continuation, an earlier review round and an interactive continuation using a previous record format. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Describe the shared baseline rules and use the printed whole-bundle command for cold-review recovery. |
| `docs/architecture.md`, `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | Document when interrupted commits count on reroute and revision re-runs. |
| `dist/orchestrator/run-task.js` | Rebuilt the generated orchestrator. |

### Findings addressed

- **R2-1:** A saved baseline must still be an ancestor of the checkout's HEAD. Both commits must also share the same merge base with the pinned tip of the task's base branch. After a rebase or reset, the reroute gate captures the current HEAD. The same fallback applies after a merge or fast-forward that incorporates more of the task's base. The fixtures reach the no-change gate before auto-commit in all four cases.
- **R2-2:** When a code-review revision continues after a usage limit, the revision check counts the committed diff from the same validated baseline and the working-tree changes. The fixture commits the source and handoff before the limit, then only marks implement done on the re-run. It reaches code review. A separate fixture verifies that incrementing the review round prevents crediting those commits.
- **R2-3:** The same saved baseline is eligible when the operator adds `--interactive` to the continuation. The change uses the stored session and round as the continuity record and leaves the terminal invocation unchanged. The interactive fixture reaches code review with the interrupted commit and also exercises a reroute-only record from Iteration 2.
- **R2-4:** The cold-review subsection now directs operators to the printed command with all task IDs and explains the failure message and usage-limit recovery. The managed mirror matches it.
- **Optional nit deferred:** The cold-review banner, usage-limit marker and recovery instructions already identify the limit. This round leaves the escalation's wording unchanged.

### AC deltas

| AC | Status | Evidence |
|---|---|---|
| AC-8, AC-16 | Met | The resumed revision reaches code review with its previously committed work. A different review round, rebase, reset, merge or fast-forward cannot supply prior or base-branch work to the continuation check. Interactive and headless continuations use the same baseline rule. |
| AC-19 | Met | The cold-review and continuation descriptions match the implementation. Both managed mirrors match their sources. |
| AC-20 | Met | The re-run command still names every member and respects the manifest pre-flight, with the existing consequence documented in Known Risks. |

### Blockers

- [ambiguity] Should a manifest pre-flight refusal keep a pending usage-limit continuation when it stops before launching Codex? Round 2 identified this as a spec gap and instructed implement to wait for a spec amendment. This iteration follows the existing Known Risks and AC-20. A newer implement escalation can supersede the usage-limit continuation.
- [ambiguity] Should the delicate full-send recovery note use the spec's shorthand for `--force`? As recorded in the earlier iterations, the note follows the current pre-flight behavior. Canon checks every manifest, the flag allows progress past manifest problems, and it skips the change gate for affected tasks. The review leaves the wording discrepancy for a human spec amendment.

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | The baseline AC table and red-first rows retain the assertions for event precedence and normalization, warning content, signal reasons, phase routing, counters, exit status, recovery commands and tagged sessions. Iteration 1 mutations exposed the missing warning, extra retry, evidence recovery, counter drift and session errors. The tests in `tests/implement-change-gate.test.ts` pin the ordinary mixed exit-3 reason and no-change revision failure message. Iteration 2 regression tests in `tests/codex-failure-reason.test.ts` pin the interactive spec-review counter restoration, ordinary retry message, reroute advancement after both first-call and retry limits, second limit and matching amendment and session. The cold tests in `tests/run-task-code-review.test.ts` pin the lens context, blocked phase and command behavior. Iteration 3 ran the new fixtures on `afdbaf9ad3b11d57e011e0bc978d12661d665fc4`. Each branch movement wrongly passed the gate and reached auto-commit. Interactive reroute and a clean committed revision wrongly blocked. All pass with the fix. A temporary mutation removing the code-review iteration match made the old-round fixture incorrectly reach code review. |
| Restatement sweep | Searched `src/`, `docs/`, `templates/`, `.claude/`, `.canon/`, `tests/` and `README.md` for the cold-Codex single-ID command, unavailable review and hard-fail text, session starting HEAD, interrupted commits, the revision hallucination check, retry messaging, stale verdicts, credits/quota hints and provider session retention. Updated the live cold-review subsection, operator and architecture descriptions and both synced mirror pairs. `docs/patterns.md` already describes the shared incomplete-phase park. `docs/codebase-map.md` still names the same entry points. `docs/task-quality-log.md` remains a historical record and `.canon/templates/status.json` initializes the escalation array without entry metadata. |
| Sibling parity | The first implement call and the one-shot retry pass the original HEAD to the same usage-limit park. Both the reroute gate and the revision check use the validated candidate when resuming for the same session and implement round. Interactive and headless re-runs use the same comparison. The first-pass gate continues to use the task branch diff, and other revisions retain the working-tree check. Missing or rewritten history and changes integrated from the task's base trigger the fresh check. Earlier reroute-only records remain readable for reroutes. Both Codex headless streams still share failure selection, and ordinary crash, reviewer-set block, artifact fix-up, non-Codex providers and accepted-gate recovery use their existing paths. The full suite exercises these paths along with the startup and manifest pre-flight and watch classification. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint with warnings denied, re-run after the fixture portability adjustment. |
| `npm run type-check` | Pass | TypeScript completed without diagnostics after the fixture adjustment. |
| `npm test` | Pass | 2,670 passed, 2 skipped, 0 failed on Node 24.24.0. All seven Git-history and continuation fixtures also passed in a targeted run after isolating their phase bookkeeping from fixture commits. |
| `npm run build` | Pass | Both entry points rebuilt. Only `dist/orchestrator/run-task.js` changed. |
| `npm run sync-templates:check` | Pass | Both managed pairs match. |
| `npm run docs-refs-check` | Pass | Documentation references resolved. |
| `git diff --check` | Pass | No whitespace errors. |
| Affected Files and backend scope | Pass | The cumulative handoff covers all 22 committed paths and all 12 revision paths. All are declared in the spec. The agy and Claude runner diffs are empty. |

## Iteration 4 — addressing review round 3

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/agents/codex.ts` | Classifies limits on the full selected message in both runners, keeps the display bound, carries event messages on transport errors, and reports a fresh interactive launch. |
| `src/orchestrator/agents/errors.ts`, `src/orchestrator/main.ts` | Record whether a transport failure carried an event message and retain the initial diagnostic if a retry throws without one. |
| `tests/codex-failure-reason.test.ts`, `tests/run-task-code-review.test.ts`, `tests/run-task-safety-helpers.ts` | Exercise long implement and cold-review messages, signalled retries with and without their own diagnostic, and the interactive launch banner. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Clarify how message limits and interactive recovery work. |
| `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md`, `docs/architecture.md`, `docs/decisions.md` | Align the recovery and session-retention descriptions with the interactive and headless launch paths. |
| `dist/orchestrator/run-task.js` | Rebuilt the orchestrator bundle. |

### Findings addressed

- **R3-1:** Both runners classify against the full normalized message selected by the existing event precedence. The copy used in warnings, reasons and prompts stays at 500 characters. The implement fixture places the usage-limit phrase beyond the cutoff and requires exactly one call and a usage-limit park. The cold-review fixture also asserts the usage-limit marker and bounded reason.
- **R3-2:** A signalled, stalled or failed-to-spawn retry still parks through the existing boundary. The retry error exposes its Codex diagnostic when present. If the retry throws without one, the park receives the retry’s transport cause and the backend-labelled message from the first call. Tests verify both choices after SIGTERM in the escalation and exit marker.
- **R3-3:** The docs and CLI launch banner say an interactive re-run opens a fresh Codex session in the active checkout. Headless recovery resumes the compatible stored session. The interactive fixture still reaches code review using committed work from the same implement round. Codex argv and continuation-baseline routing are unchanged.
- **Non-blocking notes deferred:** Kept the previous reroute record reader and left the cold-review usage-limit wording and the existing foreman fallback policy alone. No new fixture was added for a base advance that leaves the merge base unchanged.

### AC deltas

| AC | Status | Evidence |
|---|---|---|
| AC-2, AC-4, AC-23 | Met | Long-message fixtures verify bounded output and limit classification after the cutoff for implement and the cold review. The existing event precedence, exit gating and phrase tests still apply. |
| AC-3, AC-5 | Met | A retry killed by SIGTERM keeps its transport cause in either case and takes the retry or initial diagnostic as specified. Direct signal tests still verify the standalone error text. |
| AC-16, AC-19 | Met | Docs and output distinguish a headless session resume from a fresh interactive session. A compatible baseline still credits the same implement round in either mode. |

### Blockers

- [ambiguity] Should a manifest pre-flight refusal preserve a pending continuation when it stops before launching Codex? The review carries this as a spec gap awaiting an amendment. This iteration follows Known Risks and AC-20. A newer implement escalation can supersede the stored usage-limit continuation, including its reroute or revision baseline.
- [ambiguity] Should the delicate full-send note use the spec's shorthand for `--force`? The implementation still describes the verified pre-flight. Canon checks every manifest and the flag lets implement proceed past manifest problems, skipping the change gate for the tasks with those problems. The printed command omits the flag.

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | The original AC and red-first tables capture the assertions for event selection, warning content, limit detection, routing, recovery commands, watch status and session storage. Initial counterfactuals verified the retry and evidence boundaries, counter rollback, resume prompt and stale-session clear. In `tests/implement-change-gate.test.ts`, ordinary change and revision blocks assert the Codex message. In `tests/codex-failure-reason.test.ts`, the round 1 fixes pin interactive spec-review rollback, the ordinary retry exit marker, and reroute continuity. The round 2 fixes pin the baseline across retry, history movement and a clean committed revision. This round ran the final new and updated tests against `33e432efa13d63c8ca5aae4ab43b87e59ff9cf50` in a temporary checkout. The long implement message caused two Codex calls instead of one, the signalled retry without an event omitted the initial diagnostic, the interactive launch claimed to resume, and the long cold-review message missed the usage-limit marker. All four assertions pass with the fix. The signal test with a retry message passed on both versions and protects message precedence. `tests/run-task-code-review.test.ts` also retains the obtained-review and deliberate recovery guard cases. |
| Restatement sweep | Searched `src/`, `docs/`, `templates/`, `.claude/`, `.canon/`, `tests/` and `README.md` for cold Codex recovery, the interactive resume banner, stored Codex sessions, the usage-limit cutoff, failed retry reasons, session starting HEAD and the revision and change gates. Updated interactive launch text, recovery guidance, architecture and session rules, and synced both managed pairs. The README’s sandbox statement already applies to headless Codex only. The codebase map still describes the same entry points, the quality log is historical, and the status scaffold still initializes an empty escalation array. |
| Sibling parity | Both Codex headless runners classify the same selected event before display truncation and still suppress failure data on success. Spawn, stall and signal errors carry the diagnostic separately from the transport cause. The one retry invocation covers both implement recovery entries and the spec-review retry. Returned failures still use the existing message fallback and thrown failures still enter the same park. Claude and agy runner contracts are untouched. Session and round matching, ancestry and merge-base checks still govern the reroute and revision baselines for interactive and headless runs. The first-pass gate, ordinary crash and reviewer-set blocks, artifact fix-up, manifest refusals and deliberate startup guards still use their existing paths. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint with warnings denied. |
| `npm run type-check` | Pass | TypeScript completed without diagnostics. |
| `npm test` | Pass | 2,674 passed, 2 skipped, 0 failed on Node 24.24.0. |
| `npm run build` | Pass | Both entry points rebuilt. Only `dist/orchestrator/run-task.js` changed. |
| `npm run sync-templates:check` | Pass | Both managed pairs match. |
| `npm run docs-refs-check` | Pass | Documentation references resolved. |
| `git diff --check` | Pass | No whitespace errors. |
| Affected Files and backend scope | Pass | The cumulative handoff covers all 22 committed paths and 13 revision paths. All are declared in the spec. The agy and Claude runner diffs are empty. |

## Iteration 5 — addressing review round 4

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/agents/codex.ts`, `src/orchestrator/phases/spec-review.ts` | Share the Codex launch-resume decision so interactive calls receive fresh-session framing. Headless spec re-reviews keep their current prompt. |
| `src/orchestrator/phases/implement.ts`, `src/orchestrator/prompts/index.ts` | Give fresh interactive continuations the startup context, failure cause and partial-work instructions. Use the same interrupted-range check for reroute and revision. Remove the unreleased reroute-only record reader. |
| `src/orchestrator/main.ts`, `src/orchestrator/agents/errors.ts`, `src/orchestrator/state.ts`, `src/orchestrator/types.ts` | Capture each interrupted attempt’s end commit at the common park, after either the initial call or the retry. Persist the separate ranges for the same session and round. |
| `tests/codex-failure-reason.test.ts` | Exercise interactive first pass, reroute and spec review prompts, plus operator commits, an unrelated merge, a second limit and a reset of an interrupted commit. |
| `docs/architecture.md`, `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`, `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | Describe full startup context on interactive re-runs and commit credit bounded by each usage-limit stop. |
| `dist/orchestrator/run-task.js` | Rebuilt the orchestrator bundle. |

### Findings addressed

- **R4-1:** Codex uses the actual launch session ID to choose prompt wrapping. A fresh interactive implement call gets the full startup, partial-work instructions and failure cause, including when it continues a reroute. The reroute fixture now reads the record written by the current park. Interactive spec review also uses fresh framing, and its headless retry still uses the stored review session. The existing ordinary reroute prompt snapshot remains unchanged.
- **R4-2:** The park records bounded commit ranges from each contributing attempt's start to its stop. The same-session, same-round check uses those ranges only while their stop commits are still ancestors of the checkout’s HEAD. Both gates add the current attempt's committed diff and working-tree changes. The fixtures keep credit after an unrelated base merge, reject an affected-file commit made during the pause, and reject that commit again after a second limit. They also discard credit when the interrupted commit is removed by reset. The earlier rebase, merge, fast-forward, revision and round-isolation fixtures remain in the suite. Records written by unreleased iterations without a stop commit can still resume their stored thread, but cannot supply a bounded commit range.

### AC deltas

| AC | Status | Evidence |
|---|---|---|
| AC-15, AC-17 | Met | The interactive first-pass prompt includes startup, partial-work instructions and the failure cause. The existing headless session and prompt assertions still pass. |
| AC-9, AC-10 | Met | The interactive spec-review fixture checks fresh prompt framing and the same headless retry and counter restoration. |
| AC-16 | Met | Valid interrupted commits still count after an unrelated merge. Commits made during the pause and interrupted commits that disappeared from branch history do not count. The interactive reroute keeps the same phase prompt and advances with the interrupted source commit. |
| AC-19 | Met | Current continuation behavior is reflected in the architecture, operator and recovery docs and their managed mirrors. |

### Blockers

- [ambiguity] Should a manifest pre-flight refusal preserve a pending continuation when it stops before launching Codex? Round 4 continues to request a human spec amendment. This iteration follows Known Risks and AC-20. A newer implement escalation can supersede the usage-limit continuation.
- [ambiguity] Should the delicate full-send note use the spec's shorthand for `--force`? The note continues to describe the verified pre-flight. Canon checks every manifest and the flag allows progress past manifest problems while skipping the change gate for affected tasks. The printed command omits the flag.

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | The baseline AC table and red-first evidence cover event selection, normalization, warning and error text, usage-limit routing, no extra call, operator recovery and watch. Iteration 1 mutations exercised evidence, counters and session recovery. `tests/implement-change-gate.test.ts` pins the ordinary failed exit and revision reasons, and `tests/run-task-code-review.test.ts` covers cold-review success and failure, including a phrase past the display cutoff and the delicate full-send command. Iterations 2–4 in `tests/codex-failure-reason.test.ts` pin retry diagnostics and precedence, counters including the interactive-first retry, completed phase exceptions, preserved or cleared sessions, and history and review-round isolation. At `ce75f427210ee39ffba590a5b518140e123967a1`, the interactive first-pass and reroute argv lacked startup and claimed a resumed session, the unrelated merge stopped at the no-change gate, and both variants with an operator commit advanced without an attempt edit. The finished tests require full startup, no resume claims, the partial-work cause and the correct phase outcomes. The interactive spec-review prompt assertion also failed on that baseline. A focused run verifies the unchanged ordinary reroute snapshot and the three interactive prompt cases. Removing the stop-ancestor check in a temporary copy made the new interrupted-commit reset fixture miss the required no-change gate. |
| Restatement sweep | Searched `src/`, `docs/`, `templates/`, `.claude/`, `.canon/`, `tests/` and `README.md` for the interactive resume header and reroute framing, `reroute_resume`, saved HEAD and merge-base wording, pause commit credit, failure-message and exit text and cold-review recovery. Updated operator, architecture and recovery statements and synced their managed mirrors. The generic resume wrapper and reroute template still describe actual resumed calls. `docs/patterns.md` still describes the same park and evidence rules, and its unrelated merge-base examples are outside this contract. The status scaffold starts with an empty escalation array, the codebase map still names the same entry points and the README's headless sandbox statement still applies. |
| Sibling parity | The Codex runner and the implement and spec-review prompt builders share the same launch rule. Stored-session compatibility still identifies which interrupted implement round to credit. The phase call and retry pass the attempt's original start and checkout to the same durable park. Reroutes and revisions combine independently bounded ranges with the current attempt using one change collector. First passes keep their branch comparison. Ordinary revisions use working-tree changes, and both history and round discontinuities still discard previous credit. Both headless Codex streams still share message selection and classification. Claude and agy runner diffs are empty. Artifact fix-up, explicit gate accept, full-send startup, manifest refusals, and spec-review crash and usage-limit parking retain their existing routes. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint with warnings denied. |
| `npm run type-check` | Pass | TypeScript completed without diagnostics. |
| `npm test` | Pass | Final run on Node 24.24.0 had 2,679 passed, 2 skipped and 0 failed. The ordinary reroute snapshot passed after limiting the new wording to interactive usage-limit continuations. |
| `npm run build` | Pass | Both entry points rebuilt. Only `dist/orchestrator/run-task.js` changed. |
| `npm run sync-templates:check` | Pass | Both managed pairs match. |
| `npm run docs-refs-check` | Pass | Documentation references resolved. |
| `git diff --check` | Pass | No whitespace errors. |
| Affected Files and backend scope | Pass | The cumulative handoff covers all 22 committed paths and 15 revision paths, all declared in the spec. The agy and Claude runner diffs are empty. |
