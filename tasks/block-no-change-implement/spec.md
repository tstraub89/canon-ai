# Spec: block-no-change-implement — Block implement runs that change nothing, and record agent session health

> Written by: Claude | Review by: spec reviewer
> Status: draft

## Problem

Issues: [#231](https://github.com/tstraub89/canon-ai/issues/231) and [#213](https://github.com/tstraub89/canon-ai/issues/213).

An implement session can end normally without doing the work, and canon has no signal for it.

- **#231:** a degraded Codex session ran 22 empty shell commands out of 29, exited normally and made no edits. Re-running `canon run <id>` resumed the same degraded session.
- **#213:** an implement commit held only `handoff.md`. Validation had run, and passed, on the unchanged tree.

**Mechanism, confirmed by reading the code.** It is deterministic: the same handoff and tree take the same path every run.

1. `runImplementPhase` (`src/orchestrator/phases/implement.ts`) checks for changes only when `isRevision` is true. A first pass, a resumed pass and a reroute have no check.
2. `checkImplementEvidence` (`src/orchestrator/main.ts`) needs one listed file to exist on disk. It never asks whether that file changed, so an untouched file, or the task's own `handoff.md`, is enough.
3. `verifyHandoffAgainstDiffFromData` (`src/orchestrator/validation.ts`) rejects listed files that are missing from the diff, but exempts the task's own artifacts. A handoff listing only `tasks/<id>/handoff.md` passes.
4. When evidence does fail, `recoverPhaseForTask` calls `retryAgentForPhase`, which resumes the same stored session.

Codex's `--json` stream already carries the signals that would explain such a session. A live run on codex-cli 0.177.4 emitted `item.completed` events with `item.type: "command_execution"` and a `command` string, and `reasoning_output_tokens` in the `turn.completed` usage. `runCodex` keeps only input and output token totals. The same run was healthy at low effort and reported 0 reasoning tokens, so low reasoning alone does not show a problem.

The other two implementers expose the same signals, also confirmed with one live run each (Claude Code 2.1.353, agy 1.6.3). The empty-command failure itself has only been seen on Codex.

| Backend | Shell command | Reasoning tokens |
|---|---|---|
| Codex | `item.completed` with `item.type: "command_execution"`; text in `item.command`, inside a shell wrapper | `usage.reasoning_output_tokens` on each `turn.completed` |
| Claude | `tool_use` block named `Bash` in an `assistant` event; text in `input.command`, no wrapper | `usage.output_tokens_details.thinking_tokens` on the final `result` event only |
| agy | `step_update` with `step_type: "tool"` and `tool_name: "run_command"`, sent as `ACTIVE` then `DONE`; text in `tool_info.parameters.CommandLine` | `usage.thinking_tokens` on each `DONE` `agent_response` step, and the session total on the `result` event |

## Decision

**1. A change gate after every non-revision implement session.** When the implementer session returns, and before canon checks handoff evidence or retries, canon compares what changed with each gated task's Affected Files. If the check fails, canon blocks implement for the whole bundle, with no automatic retry.

- **First pass, including a resumed one:** every gated task must have changed at least one of its own Affected Files.
- **Reroute:** at least one gated task must have. Canon requires a shared-branch reroute to name every task, so a sibling may correctly need no edits.
- **No gated tasks in the run:** the gate passes, on either kind of pass.

The gate runs only when the session returns to canon. The reroute change set's pre-session HEAD is captured in memory at the start of each reroute session and never saved, so a new reroute can't inherit an earlier round's HEAD.

The rest applies to every pass:

- **Affected Files** are the paths in the task's spec, including amendment tables. Entries ending in `/` match anything beneath them. Either side of a rename counts.
- **Task artifacts and telemetry don't count.** Paths under `tasks/<id>/` for any task in the run, and `PIPELINE_TELEMETRY_FILES`, are ignored, both as spec entries and as changes. Other paths under `tasks/`, such as `tasks/_templates/`, count normally.
- **What counts as changed depends on the pass:**

| Pass | Change set |
|---|---|
| First pass, or a resumed first pass | The branch's committed diff against its base, plus uncommitted and untracked files |
| Reroute | Uncommitted and untracked files, plus anything committed while this session ran. Earlier rounds' commits don't count, and neither do commits made by an earlier, interrupted session of the same reroute |
| Revision after code review or a pre-flight rejection | Not gated here; the existing revision check is unchanged |

- **Tasks that are not gated:**
  - a task whose Affected Files are all ignored paths;
  - a bundle member marked `reroute_exempt` for the current reroute;
  - a task whose Affected Files are missing or malformed, meaning the existing manifest pre-flight reports a problem for it, **and the current run has `--force`**. Canon warns that the gate was skipped for that task. Without `--force`, the implement phase's manifest pre-flight already blocks before any session starts. `--force` does not bypass the gate otherwise.
- **`worktree: false` tasks** use the main checkout, so edits already there count as changes.

**2. What the block does.** It follows the existing auto-block path: implement becomes `blocked` with an escalation on every bundle member, the reason is recorded as the run's exit reason, and canon exits `2`. It clears the stored implementer session on every member, so the next `canon run` starts a fresh session. It leaves the worktree untouched. The reason states:

- first, if the session exited non-zero, that it failed and with which code, so a quota or sign-in failure doesn't read as a finished session that did nothing;
- which tasks changed none of their Affected Files, and any other non-ignored files that did change;
- the session's exit code, and its health counts when available;
- to check Blockers in `handoff.md`, because the implementer may have stopped for a good reason;
- how to continue: re-run `canon run <ids>` for a fresh session, or accept the result if no change is correct.

The printed re-run command adds `--force` exactly when the re-run would otherwise stop before an implementer starts: some task in the run has a manifest problem, or some task is delicate with full-send on. The reason then says why `--force` is there and that fixing the spec's Affected Files (or turning full-send off) removes the need. No other flag is added.

The accept instructions depend on the worktree and branch:

| State at the block | Instructions |
|---|---|
| Uncommitted files outside the ignored paths | Commit or discard them first, then accept. Accept refuses a dirty tree, and `--force` would leave the files uncommitted, so code review would never see them |
| Clean, branch has a committed diff | `canon task accept <ids> implement` |
| Clean, branch has no committed diff, or the diff against the base can't be read | `canon task accept <ids> implement --force`, because accept refuses both without it |

In every state, the reason says to fill in `handoff.md` before accepting, because code review's pre-flight still checks it. In the first state, it says to add `--force` only if, after that step, the branch still has no committed diff or its diff against the base still can't be read.

**3. Session health in the metrics table.** The invocation table gains a last column, **Health**. Every non-interactive main session, on Codex, Claude or agy, records `commands=<n>; empty=<n>; reasoning=<n>`. Every other row records `-`: interactive sessions, Claude sub-agent rows and cold-lens reviews. The counts are recorded and shown in the block reason. Nothing blocks on them.

- Each shell command counts once, however many events describe it: by `tool_use` block id on Claude and by `step_index` on agy. An agy command still running when the session ends counts. File edits and other tools are not commands.
- A command is empty when nothing but whitespace or empty quotes remains after removing a shell wrapper such as `/bin/zsh -lc`. A command with no output is not empty.
- On Claude, only the main session's commands count. Sub-agent events (those with a `parent_tool_use_id`) don't, and their `result` events don't set the reasoning total.
- When Claude can't find the stored session and canon falls back to a fresh one, only the fresh session's counts are recorded.
- `reasoning` is the session total. If the session ends before a total arrives, it is the sum of what was reported so far, or `-` if nothing was reported.

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Bundle #213 and #231 | One task | Separate tasks | The gate needs the session reset, and the counts explain the block | `Human` |
| Block on health counts | Record only | Block on several empty commands | No baseline of normal sessions exists yet | `Human` |
| Reroute that changes nothing | Block | Let it pass if the branch already has changes | All but one of the archived post-implementation reroutes sampled asked for edits, and accept covers a spec-only one | `Human` |
| Reroute change set | Uncommitted files plus commits made during the session | Compare file contents before and after the session | Keeps edits left by an interrupted reroute counting, with no new saved state | `Author` |
| No-change result | Block right away; the operator re-runs | Retry once in a fresh session, then block | A re-run already starts fresh, and it avoids new retry logic and a second session's cost on a delicate path | `Human` |
| Bundle on a first pass | Every gated member must have a change | One change anywhere in the bundle | A member that did nothing would otherwise hide behind its sibling | `Author` |
| Bundle on a reroute | One gated member must have a change | Every gated member | Siblings must be named even when they need no edits, and the strict rule would block them on every run | `Human` |
| Missing or malformed Affected Files under `--force` | Skip the gate for that task, with a warning | Block | The operator already chose to run past the manifest problem, and there is nothing reliable to compare | `Human` |
| Which providers are gated | All | Codex only | The gate reads git, not the agent's stream | `Author` |
| Interactive and non-zero exits | Gated too, when the backend returns | Gate only clean non-interactive exits | The missing work is the same, and the reason leads with a failed exit | `Author` |
| Git can't compute the change set | Warn and continue | Block | Matches the existing revision check, and code review's pre-flight already blocks when the branch diff can't be read | `Author` |
| Health scope | Codex, Claude and agy | Codex only | Each provider needs its own baseline before any threshold, and the column is being added anyway | `Human` |
| Claude sub-agent commands | Left out of the session's counts | Add them to the session's counts | Matches the token column, where sub-agent usage is separate | `Author` |
| Health format | One column with named counts | Three numeric columns | Keeps a wide table readable, and named counts can be extended | `Author` |
| Canon stopped after the agent marked implement done, before the gate ran | Accept the gap: the next run goes to code review ungated, as it does today | Check the branch again at code-review entry, or save a pending record in `status.json` | The window is narrow and code review is the backstop. Two spec-review rounds showed that both alternatives add recovery problems: they can block valid reverts, undo `reset-code-review`, or read the wrong checkout | `Human` |
| Interrupted reroute that committed, then resumed | Each session captures its own HEAD; the earlier session's commits don't count | Keep the first session's HEAD | Keeping it needs saved state. Agents rarely commit themselves, uncommitted edits still count, and accept covers the rest | `Author` |
| `--force` in the printed re-run | Only when the re-run would stop without it | Repeat whatever flags this run had | Doesn't spread `--force` to runs that don't need it; covers both known stops | `Author` |

## Non-Goals

- Retrying a no-change session automatically.
- Blocking or warning on empty commands or low reasoning.
- Catching partly finished work. A session that changes one Affected File passes this gate; code review judges completeness.
- Stopping a session mid-run, or a second model that watches it.
- Health counts for interactive sessions, Claude sub-agents or cold-lens reviews.
- Changing the revision check, `retryAgentForPhase`, or `canon task accept`.
- Gating a run that restarts at code review because canon was stopped after the agent marked implement done (see Known Risks). Code-review entry is unchanged, and `status.json` and its template gain no field (AC-22).
- Making a bundle auto-block atomic across members. `autoBlockPhase` writes each member in turn, as it does for every existing auto-block.
- Stale validation results (#214, #128).

## Acceptance Criteria

The gate ACs (1–12, 15, 19–21 and 23) are verified by tests that run the implement phase against a real temporary git repository with a fake agent. Each asserts the exit code, `status.json` and the agent-call log where relevant. Where an AC lists several cases, each case has its own named test.

- [ ] AC-1 (red-first): On a first pass, the agent fills `handoff.md` with a Changes row for only its own `tasks/<id>/handoff.md`, marks implement done and exits 0. Canon exits `2`, implement is `blocked`, and code review never starts. On the pre-fix code, the same test fails because implement is accepted.
- [ ] AC-2 (red-first): On a first pass, the agent exits 0 with no edits and leaves the handoff unfilled. Canon blocks, and the agent log shows exactly one call. On the pre-fix code, the test fails because the log shows a second, resumed call.
- [ ] AC-3: After a block, every bundle member has implement `blocked`, a new escalation, the block reason as the run's exit reason, and no stored implementer session or backend tag. Other session slots are unchanged, and uncommitted files are still present. The next implement pass starts without a resume id.
- [ ] AC-4: First and resumed passes proceed when an Affected File was modified, added, deleted or renamed; when the match is through a directory entry; and when the change was already committed on the branch or left uncommitted by an interrupted run.
- [ ] AC-5: On a reroute whose branch already has committed changes to Affected Files, a session that adds nothing is blocked. The same reroute proceeds when an Affected File is uncommitted, including one left by an interrupted reroute, and when the session itself committed one.
- [ ] AC-6: In a two-task bundle on a first pass where one member changed nothing, both are blocked and the reason names only that member. On a reroute, the same bundle proceeds when either gated member changed and is blocked when neither did. A change that matches only a `reroute_exempt` member does not satisfy the gate, and such a member never causes a block.
- [ ] AC-7: A spec whose Affected Files are all under its own `tasks/<id>/` is not blocked. A spec listing a file under `tasks/_templates/` is gated and passes when that file changes. A reroute in which no task is gated is not blocked. A leftover edit to a telemetry file neither satisfies the gate nor appears in the reason.
- [ ] AC-8: Edits only to files outside Affected Files are blocked, and the reason lists those files instead of saying nothing changed.
- [ ] AC-9: The block reason contains the exit code, the Blockers pointer and the re-run command. For a non-interactive session on any backend it also contains the three health counts; for an interactive session it omits them.
- [ ] AC-10: The accept instructions in the reason work from the state that printed them, in four states:
  - an empty branch with a clean tree (with `--force`);
  - a reroute whose branch has commits, with a clean tree (without it);
  - a reroute whose branch has commits, with uncommitted edits outside Affected Files. The reason says to commit or discard first, and the command succeeds once they are discarded.
  - a reroute whose base branch can't be resolved, with uncommitted edits outside Affected Files. Once the edits are discarded, the printed `--force` command succeeds.

  After accept, implement is `done` and the next phase is `code_review`, and the next `canon run` enters code review. The reason also says to fill in `handoff.md` first. The hint is registered in `tests/recovery-hints.test.ts` as actionable, covering all four states.
- [ ] AC-11: Existing revision-round behavior is unchanged: the existing `implement hallucination clears only implementer pair` tests pass with their assertions unmodified.
- [ ] AC-12: If git can't produce the change set, canon warns that the gate was skipped and continues. A test forces the failure and asserts the warning and that no block is recorded.
- [ ] AC-13: Given a Codex stream with normal commands, a command with no output (`/bin/zsh -lc true`), empty commands (`/bin/zsh -lc ''`, `/bin/bash -lc ""` and an empty string) and two completed turns, the metrics row's Health cell holds the right command, empty and summed reasoning counts. `/bin/zsh -lc true` is not counted as empty.
- [ ] AC-14: Each backend's Health cell is right for a stream in the shape shown in Problem, with one normal and one empty command and a known reasoning total. For Claude, a `Bash` call from a sub-agent is not counted. For agy, a command's `ACTIVE` and `DONE` events count once, and the total is not added to the per-step values. Repeated Claude events for one `tool_use` id count once, while two `Bash` calls in one message count twice. After a fallback from a missing Claude session, only the fresh session's counts appear.
- [ ] AC-15: A first-pass session with empty commands and 0 reasoning tokens that does change an Affected File is not blocked.
- [ ] AC-16: `METRICS_SKELETON` and `templates/docs/pipeline-invocations.md` have identical notes and headers ending in `Effort | Health |`. Recording into a fragment with the older header widens the header and leaves old rows byte-for-byte unchanged. Folding new rows into a shared log with the older header still succeeds.
- [ ] AC-17: `docs/pipeline-orchestrator.md` describes the gate, its exemptions, its recovery and the Health column, and its template mirror matches (`npm run sync-templates:check`). `docs/architecture.md` describes both in its implement step and Telemetry section. No doc still calls Effort the trailing column: `grep -rnE "trailing (\*\*)?Effort|Effort in a trailing" README.md docs templates/docs` returns nothing.
- [ ] AC-18: Health is still recorded when a session fails partway: command counts so far, with `reasoning=-` when none was reported (always the case for a Claude session with no `result` event). Health is `-` for interactive, Claude sub-agent and cold-lens rows.
- [ ] AC-19: A resumed first pass whose session changes nothing, on a branch with no earlier changes, is blocked, and its stored session is cleared.
- [ ] AC-20: A Codex or agy session that exits non-zero with no edits is blocked, and the reason leads with the failed exit and its code.
- [ ] AC-21: Under `--force`, a task whose Affected Files are missing or malformed is not blocked, and canon warns that the gate was skipped for it. This includes a table that still yields some valid paths, such as one with two rows fused into one line. With a valid spec, `--force` does not bypass the gate.
- [ ] AC-22: `git diff --name-only` against the base lists none of `src/orchestrator/main.ts`, `src/task/index.ts`, `.canon/templates/status.json` and `templates/.canon/templates/status.json`, so retry, code-review entry, accept and the status format are untouched. The diff to `src/orchestrator/types.ts` adds no field to the phase-entry type (verified by reading the diff).
- [ ] AC-23: The printed re-run command, run as printed, starts a fresh implementer session in each state:
  - a forced first-pass bundle where one task's manifest is malformed and the valid task changed nothing. The command includes `--force`.
  - a single delicate task with full-send on and a valid manifest. The command includes `--force`.
  - a plain task with neither condition. The command has no `--force`.

## Design

### Affected Files

| File | Change |
|---|---|
| `src/orchestrator/phases/implement.ts` | Capture HEAD before a non-revision session, run the change gate after it returns, block and clear the implementer session |
| `src/orchestrator/validation.ts` | Pure decision function: which gated tasks have no Affected File in a change set |
| `src/orchestrator/git.ts` | Helper for collecting the change set, if the existing helpers don't cover it |
| `src/orchestrator/agents/codex.ts` | Count commands, empty commands and reasoning tokens; return and record them |
| `src/orchestrator/agents/claude.ts` | Count main-session `Bash` commands and read thinking tokens; return and record them |
| `src/orchestrator/agents/agy.ts` | Count `run_command` steps and read thinking tokens; return and record them |
| `src/orchestrator/agents/backend.ts` | Optional session health on the run result |
| `src/orchestrator/types.ts` | Session health type; optional field on the metric entry and the agent run results. No phase-entry field |
| `src/orchestrator/metrics.ts` | Health column in the skeleton, notes and rows |
| `templates/docs/pipeline-invocations.md` | Matching notes and header |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Gate, recovery and Health column; the telemetry paragraph's cell counts; the statement that non-zero Codex and agy exits return for phase-completion verification |
| `docs/architecture.md` | Implement step and Telemetry section |
| `README.md` | Telemetry sentence: Health is now the last column |
| `docs/decisions.md` | Drop "trailing" from the Effort telemetry rule |
| `docs/product-context.md` | Add no-change implements to the Auto-block triggers |
| `docs/codebase-map.md` | Telemetry rows mention health; add the new test file if tests are listed there |
| `tests/implement-change-gate.test.ts` | New: gate, exemption, accept, git-failure and printed re-run cases |
| `tests/metrics.test.ts` | Health column, header widening and cell count |
| `tests/agent-backend.test.ts` | Health parsing for Codex, Claude and agy |
| `tests/recovery-hints.test.ts` | Register the new accept hint; make the fake agent in the `spec_gap` bundle reroute test edit a file, and check the code-cap reroute test for the same need |
| `tests/run-task-ship-docs-fold.test.ts` | Older-header derivation and the assertion that Effort is last |
| `tests/run-task-code-review.test.ts` | Cell counts on cold-review rows |
| `tests/claude-subagent-metrics.test.ts` | Cell counts on sub-agent rows |
| `tests/cli.test.ts` | Upgrade widens the shared log header to include Health |
| `tests/run-task-safety-helpers.ts` | Fake agents make a real change where a test expects implement to pass |
| `tests/run-task-safety-routing.test.ts` | Same fixture adjustment where needed; metrics assertions that expect Effort last |
| `tests/run-task-safety-providers.test.ts` | Same fixture adjustment where needed |
| `tests/run-task-safety-worktrees-pr.test.ts` | Same fixture adjustment where needed |
| `tests/run-task-safety-staging.test.ts` | Same fixture adjustment where needed |
| `tests/run-task-safety-scaffold-push.test.ts` | Same fixture adjustment where needed |
| `tests/run-task-reroute-preflight.test.ts` | Same fixture adjustment where needed |
| `tests/run-task-codex-config.test.ts`, `tests/run-task-agy-config.test.ts` | Same fixture adjustment where needed |
| `dist/orchestrator/run-task.js`, `dist/cli/index.js` | Rebuilt by `npm run build` |

### Interaction Dependencies

- **Evidence and auto-commit:** the gate runs inside the implement phase, before `checkAndRoute`, so it also overrides an agent that already marked implement done. A pass continues to `checkImplementEvidence` and `autoCommitCode` unchanged.
- **Thrown session failures:** a non-zero Claude exit, and any spawn error, stall or signal, throws `AgentSessionError`. That still takes the existing park path, including Claude mode's retained session. The gate never sees those runs.
- **`implement.rerouted` stays set after a reroute.** Revision rounds must therefore be recognized first, as the phase already does for prompts.
- **Retries:** `retryAgentForPhase` passes no metrics context, so its sessions still write no metrics row.
- **`canon upgrade`** already widens the shared log header from the template. This task does not edit canon-ai's own `docs/pipeline-invocations.md`.

### Data Model Changes

None in `status.json`: the gate keeps its pre-session HEAD in memory (AC-22). The metrics table gains one trailing column; old rows stay valid.

### Implementation Notes (non-binding)

`getAffectedFiles`, `parsePorcelain`, `parseAffectedFilesFromSpec` and `isPipelineOwnedTaskArtifact` cover most of the gate. Capturing HEAD before the session is enough to find commits made during a reroute session. Capture it after `ensureBranch`, which can switch branches on `worktree: false` tasks.

`runImplementPhase` already computes the manifest problems as `manifestFailures`. The `malformed` list from `parseAffectedFilesFromSpec` covers only some of them.

Call `clearSessionPair` even when `status.sessions` is absent; the revision block's `if (s.sessions)` guard would leave a backend tag behind.

## Validation Required

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test` — full suite
- [x] `npm run build` — commit any `dist/` changes
- [x] `npm run docs-refs-check`
- [x] `npm run sync-templates:check`

End-to-end tests are N/A: canon-ai has no UI or end-to-end surface.

## Docs Impact

- Edited by this task: `README.md`, `docs/architecture.md`, `docs/codebase-map.md`, `docs/decisions.md` (wording only), `docs/product-context.md` and `docs/pipeline-orchestrator.md` (with its template mirror).
- `docs/patterns.md`: none expected. No new entry is expected in `docs/decisions.md` either. The gate computes a diff and runs no validation commands, so it fits the existing decision that the orchestrator doesn't re-run checks.

## Known Risks

- **Existing fixtures may rely on no-change implements.** Fake agents that mark implement done without editing a file will now block. Fix the fixture so it makes a real change. Don't weaken the gate or add a test-only bypass.
- **A correct no-change result gets blocked.** Examples are work that already landed on the base, or a spec-only amendment. Accept is the override, and AC-10 covers each state it can be printed from.
- **A first-pass bundle where one member correctly needs no change is blocked.** Re-running won't help. The operator commits the sibling's work, then accepts.
- **On a bundle reroute, one member's change can hide another's missing work.** Code review still checks each task's amendment.
- **A spec that lists only gitignored files is blocked**, because git doesn't report them. Canon's evidence check already rejects a handoff that lists only such files.
- **Reroute commits made before the session's HEAD is captured don't count.** This covers partial work the operator committed before the reroute, and commits made by an earlier, interrupted session of the same reroute. A resumed session that then adds nothing is blocked, and accept covers it. Uncommitted edits left by an interrupted session still count.
- **A no-change implement can still reach code review if canon is stopped at the wrong moment.** The agent's own `canon task phase <id> implement done` is saved before its session returns. If canon stops in between, the next run starts at code review, and `retryImplementAutoCommitAtReviewEntry` may commit a handoff-only change. This is today's behavior, on first passes and reroutes alike, and code review is the backstop. If a run is known to have stopped there, `canon run <id> --reroute` sends it back to implement (it needs an amendment section in the spec, as every reroute does).
- **A bundle auto-block can be interrupted after some members are written.** The next run then stops in `assertSamePhase` because the members are at different phases. This is existing `autoBlockPhase` behavior, shared by every bundle auto-block, and out of scope.
- **An accepted task can still be sent back.** Code review's pre-flight still checks the handoff. Accept only gets past this gate.
- **An agent CLI may change its event format.** The counts would then read low or `-`. Nothing depends on them, so no run is blocked.
- **The gate is only a floor.** A degraded session that makes one small edit still passes. That is accepted until the recorded counts support a threshold.

## Human Test Plan

1. Start a small task and have the implementer finish without editing any project file.
2. Expected: canon stops at implement, says none of the task's planned files changed, and tells you how to continue.
3. Run the task again. Expected: canon starts a fresh implementer session instead of resuming the old one.
4. Let that session make a real change. Expected: the task moves on to code review as usual.
5. Open the task's activity log. Expected: each implementer session, whichever agent ran it, shows how many commands ran, how many were empty and how many reasoning tokens were used.

---

## Spec Quality Checklist

> Claude: complete this before marking spec done. Fix anything unchecked.

- [x] Every AC states exactly how to verify it (not just "it works")
- [x] Affected Files uses exactly one `### Affected Files` heading under `## Design` and at most one per `## Amendment…` section (a behavior-only amendment needs none), with one file per row: comma-join extra paths for the same change in the first column, put notes in the Change column, and never put a second backticked token in a first-column note (directory entries ending in `/` are fine). Marking the spec done enforces this format, and canon re-checks it before planning and implementation. Each row has a specific change description.
- [x] Plan steps (fast tier) reference actual function/file names from the codebase — N/A (full tier)
- [x] If this spec replaces existing behavior: frame it as one replacement ("replace X with Y; X must not exist after") and add a structural/grep AC when practical; use paired add/remove bullets only when true replacement framing doesn't fit
- [x] Non-Goals rules out the most tempting scope expansions; back load-bearing exclusions with a positive scope-bound or grep AC, not prose "NOT" alone
- [x] Symbols named in ACs actually exist in the codebase (grep-verify before marking spec done)
- [x] Known Risks covers failure modes for the trickiest ACs
- [x] Human Test Plan uses product language only (no code, no file names)
- [x] Validation Required has at least one entry marked `- [x]` (not `- [ ]`). `- [ ]` is a placeholder; the spec author flips required checks to `- [x]` before marking spec done, deletes any placeholder that does not apply, and records the N/A reason in the spec. The orchestrator's code_review pre-flight blocks if no `[x]` items are present.
- [x] (Bug/flake fixes; N/A for features/refactors) *Problem* states the confirmed mechanism and how it was confirmed, with evidence matching the mechanism class (runtime-dependent mechanisms need executed confirmation), not merely a plausible cause; *Acceptance Criteria* includes a red-first regression-test AC or an explicit environment-bound and faithful-repro-impractical escape with a deterministic alternative
- [x] (Refactors; N/A for features/bug fixes) *Problem* records the correctness audit of each behavior declared preserved, with one outcome each (correct as-is, fixed deliberately (with its own AC), split into a separate task, or kept as a named quirk) stated before any "preserve" AC
- [x] *Judgment Calls* lists every judgment call the spec makes, each with its strongest alternative and a Decided by value (`Human` or `Author`), or says `None — <reason>`

## Amendment

Round 3 of code review left three bugs and one spec gap open. This amendment covers all four. Where it conflicts with the text above, this section wins. Every other AC, Non-Goal and Judgment Call still holds.

### Problem

1. **A broken spec leaves changes behind.** The round-2 fix moved the first-pass manifest pre-flight in `runImplementPhase` to after `commitTaskArtifactsToBase` and `ensureBranch`. On a first pass in worktree mode with an invalid Affected Files table, canon now commits the scaffold to the base branch and creates the worktree before it blocks. Fixing the spec in the main checkout doesn't help, because the re-run reads the worktree's copy. Reproduced by the review's anchored lens.
2. **`worktree: false` tasks can be judged on stale status.** `ensureBranch` can switch branches in the main checkout, but the pass kind and `reroute_exempt` come from the `status.json` read before the switch. A reroute that changed nothing can be judged as a first pass, and an earlier round's commit then satisfies the gate. Reproduced by the Codex lens.
3. **`bash -c -- ''` is not counted as empty.** `isEmptyShellCommand` takes the word after `-c` as the script without skipping an end-of-options `--`.
4. **The printed accept command without `--force` fails in a linked worktree.** Accept reads `git status --porcelain=v1 -uall` through `git()` in `src/task/index.ts`, which trims the output. That removes the leading space of a first line such as ` M tasks/<id>/status.json`. `parsePorcelainPath` then drops three characters and gets `asks/<id>/status.json`, so accept refuses the task's own file as uncommitted source. The mechanism is deterministic, was read in the code, and was reproduced by the implementer and the Codex lens. The bug is also in released canon.

### Decision

**Bugs 1 and 2 are one restructure of `runImplementPhase`:**

- The manifest pre-flight runs at phase entry on every pass, before any git side effect.
- After `ensureBranch`, and before implement is marked `in_progress`, canon reads each task's status and manifest once from the active checkout. The pass kind (first, resumed, reroute or revision), `reroute_exempt` and gate eligibility all come from that snapshot. So do the prompt choice and the task state the prompt is rendered from, including each member's exemption and the amendment round it names. The stored implementer session comes from it as well: a session is resumed only if the active checkout's status records it as usable, and otherwise the implementer starts fresh. Nothing after `ensureBranch` uses the earlier status for any of these. The block reason's re-run and accept instructions still read the status and manifest again after the session, because the session may have edited them.
- If the snapshot's manifest has problems and the run has no `--force`, canon blocks before a session starts, as the pre-flight does today. Under `--force`, eligibility follows the snapshot only: a manifest that was malformed at entry but is valid after branch setup is gated. Each distinct pre-flight message, and the gate-skipped warning for each task, is printed at most once per run.

**Bug 3:** skip one `--` between the `-c` option group and the script.

**Bug 4:** accept's dirty-tree check parses untrimmed porcelain output. This is the only change allowed in `src/task/index.ts`. The shared `git()` helper keeps trimming for its other callers, and what accept treats as dirty is unchanged.

### Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Accept bug | Fix it in this task | Record it as a known risk | The gate prints this command, and it fails in the default worktree mode | `Human` |
| Scope of the accept fix | Read untrimmed output in accept's dirty check only | Stop trimming in the shared `git()` helper | Its other callers rely on trimmed output | `Author` |
| `worktree: false` task started from another branch | Check the manifest in the starting checkout, then again after the switch; either can block | Skip the first check when a switch is coming | The first check is what released canon does, and the scaffold commit happens before the switch | `Author` |

### Non-Goals

- Any other change to `canon task accept`, or to other callers of `git()` in `src/task/index.ts`.
- Re-running decisions made before `ensureBranch` for a `worktree: false` task whose branches disagree: which phase runs, and the review-loop cap. These behave as in released canon. The phase may keep receiving a session id from its caller, but must not use one that the active checkout doesn't record.

This replaces "or `canon task accept`" in the original Non-Goals, only as far as Bug 4 needs.

### Acceptance Criteria

Tests use a real temporary git repository, as the original gate ACs do. "Red-first" here means the test fails on `9e5e1d6` for the reason given in this amendment's Problem.

- [ ] AC-A1 (red-first): On a first pass of a `worktree: true` task that has no branch yet, with an invalid Affected Files table and no `--force`, canon exits `2` with implement `blocked`. The malformed `spec.md` is an uncommitted edit in the main checkout when the run starts, so a scaffold commit would be visible. After the block, the base branch tip is unchanged, the edit is still uncommitted, no task branch or worktree exists, and no agent was called.
- [ ] AC-A2 (red-first): From the exact state AC-A1's block leaves, fixing the spec in the main checkout and re-running plain `canon run <id>` starts an implementer session.
- [ ] AC-A3 (red-first): A `worktree: false` task is started from a branch whose `status.json` records no reroute, while the task branch's copy records one and already has a committed Affected File. The task branch is on reroute round 2. A session that changes nothing is blocked as a reroute, and the prompt the fake agent received is the reroute prompt and names `## Amendment Round 2`.
- [ ] AC-A4 (red-first): In a `worktree: false` bundle reroute where only the task branch's `status.json` marks one member `reroute_exempt`, a change that matches only that member does not satisfy the gate, and the prompt the fake agent received treats that member as exempt rather than asking for its amendment.
- [ ] AC-A10: In AC-A3's branch split, the starting branch's `status.json` records an implementer session. If the task branch records none, the agent is called without a resume id and receives the task branch's reroute prompt. If the task branch records a different session, only that one is resumed.
- [ ] AC-A5: The existing `manifest pre-flight uses the checked-out task branch with worktree disabled` tests still pass with and without `--force`. Under `--force`, a manifest that is malformed in the same way at entry and after branch setup prints its pre-flight message once and the gate-skipped warning once per task. In the reverse case, where the starting checkout's manifest is malformed and the task branch's is valid, `--force` prints the pre-flight warning, prints no gate-skipped warning, and a session that changes nothing is blocked.
- [ ] AC-A6 (red-first): `bash -c -- ''` and `/bin/zsh -lc -- ""` count as empty. `bash -c -- 'npm test'` does not.
- [ ] AC-A7 (red-first): In a linked worktree, a reroute whose branch has commits changes nothing, and the only uncommitted files are tracked files under `tasks/<id>/`. The printed `canon task accept <id> implement`, run as printed without `--force`, succeeds, and the next `canon run` enters code review.
- [ ] AC-A8: Without `--force`, accept still refuses a tree whose first porcelain line is an unstaged edit to a tracked source file, and the error shows that file's full path.
- [ ] AC-A9 (replaces AC-22): `git diff --name-only` against the base lists none of `src/orchestrator/main.ts`, `.canon/templates/status.json` and `templates/.canon/templates/status.json`. The diff to `src/task/index.ts` touches only how accept's dirty-tree check reads git status, and the diff to `src/orchestrator/types.ts` adds no field to the phase-entry type (both verified by reading the diff).

### Affected Files

| File | Change |
|---|---|
| `src/orchestrator/phases/implement.ts` | Manifest pre-flight before git side effects; one status and manifest snapshot after branch setup |
| `src/orchestrator/metrics.ts` | Skip one end-of-options marker before the script |
| `src/task/index.ts` | Accept's dirty-tree check parses untrimmed porcelain output |
| `tests/implement-change-gate.test.ts` | AC-A1 to AC-A5, AC-A7 and AC-A10. Fixtures that pass a resume id also store it in `status.json` |
| `tests/agent-backend.test.ts` | AC-A6 |
| `tests/task-cli.test.ts` | AC-A8 |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Change-gate section, only where it describes when the manifest is checked |
| `dist/orchestrator/run-task.js`, `dist/cli/index.js` | Rebuilt by `npm run build` |

### Known Risks

- **A `worktree: false` task whose starting branch holds an old, malformed spec blocks at entry even if the task branch's spec is valid.** Checking out the task branch and re-running clears it. Released canon does the same.
- **AC-A7 can pass without testing the bug** if the first porcelain line doesn't start with a space, for example when only untracked files are present. The fixture must assert that it does before running accept.
