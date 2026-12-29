# Spec: codex-failure-reason — Show why Codex failed and stop on usage limits

> Written by: Claude | Review by: spec reviewer
> Status: draft

## Problem

GitHub issue #232. When a headless Codex session fails, canon prints only `Codex exited with status 1`. If the cause is a usage limit, canon then retries the same session, which cannot succeed.

**Confirmed mechanism** (deterministic; traced in the code, with the trigger values taken from real runs):

- `codex exec --json` reports the reason on stdout and exits 1. Issue #232 records the two events, an `error` and a `turn.failed`, both carrying the same message. Local Codex session files from 2026-12-24 (codex-cli 0.177.4) record the same failure as a `task_complete` error: `You’ve hit your usage limit. … try again at 2:29 AM.`
- The Codex source at tag `rust-v0.177.4` shows that `codex exec --json` copies the core error text into both events. The core has five kinds of limit message (listed under *Usage limit* below), and a retry cannot clear any of them. Only the first has been seen in local runs. "You've reached your usage limit" was found only in the interactive UI code.
- `onLine` in `runCodex` and the separate `onLine` in `runColdCodexReview` (`src/orchestrator/agents/codex.ts`) have no branch for either event, so the message is dropped.
- `runCodex` returns the non-zero exit code. For implement, `checkAndRoute` in `src/orchestrator/main.ts` calls `recoverPhaseForTask`, which resumes the session through `retryAgentForPhase`. That function also ignores the retry's result.
- The cold review reports a fixed "could not be obtained" reason with a list of guesses.

A usage limit during implement also takes these wrong paths (traced, not executed):

- **First pass or reroute with no Affected File changed:** `enforceImplementChangeGate` blocks, tells the operator to check Blockers or accept the result, and clears the implementer session.
- **Revision with no changes:** `runImplementPhase` reports a "resumed-session hallucination" and clears the session.
- **Revision or reroute with partial changes:** the previous round's `handoff.md` can satisfy `checkImplementEvidence`, so `tryEvidenceAdvance` can send unfinished work to code review.

## Decision

1. When a headless Codex call fails, canon shows the message Codex gave. If the run stops because of that failure, the recorded stop reason includes the message.
2. When the message is a usage limit and the phase is not complete when that call returns, canon stops at once. The same rule applies when the one-shot retry reports the limit: a retry that completed the phase before the limit continues as today. It does not run the change gate, the no-change revision check, evidence recovery or the one-shot retry. This includes a phase marked `done` whose handoff evidence fails. It marks the phase `blocked` for every task in the run, records an escalation, and exits 2. The reason gives Codex's message and says to re-run the printed command once the limit clears.
3. Re-running after a usage-limit stop in implement resumes the interrupted Codex session and tells it that work may be partial. Re-running after a stop in `spec_review` resumes the stored review session, as it does today after a crashed review.
4. Failures with any other message keep today's routing.

**Terms used below**

- **Codex failure message:** the message from the last `turn.failed` event, or from the last `error` event if there is no usable `turn.failed` message. It counts only when the call failed: a non-zero exit, signal, stall, spawn error, or, for the cold review, a review that was not obtained. Codex can emit `error` events for problems it recovers from, so a successful call never reports one.
- **Usage limit:** a call with a non-zero exit whose Codex failure message contains one of these phrases, ignoring case. Agent messages, command output and stderr never count.
  - `hit your usage limit` (plan limit, all plan variants)
  - `workspace is out of credits`
  - `hit your spend cap`
  - `quota exceeded. check your plan and billing details`
  - `has reached its spend limit` (API key, project or organization)
- **Once the limit clears:** operator text must cover both ways out, because credits, caps and quotas may not reset on a timer: the limit resets, or the operator adds credits or raises the cap or quota. One wording serves all five phrases.
- **Complete:** every task in the run has the phase marked `done`. For implement, the handoff evidence check must also pass. It is judged when the Codex call that reported the limit returns, whether that call is the phase's own session or the one-shot retry.
- **Re-run command:** `canon run <all task ids>`, never with `--force`, the same command the existing agent-session park prints. `--force` is invocation-wide: it acknowledges the delicate full-send startup guard and also lets implement continue past any task's Affected Files manifest problems, skipping the change gate for each affected task, so a recovery command must not choose it for the operator. When any task in the run is delicate with full-send on, the reason adds one note: startup will refuse the command until `--force` is added, and although canon still checks every manifest, `--force` lets implement continue past the problems it finds and skips the change gate for the affected tasks, so fix any Affected Files problem first or turn full-send off. The startup guard and the manifest pre-flight print their own instructions when the re-run meets them.

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Session on re-run after a usage limit in implement | Resume the interrupted session | Start fresh on the partial work | Keeps Codex's context on partly finished work | `Human` |
| Scope of the fix | Show the message, and stop on usage limits before the gate, evidence check and retry | Show the message only; leave routing alone | A retry under a limit cannot succeed, and the other checks give wrong advice | `Human` |
| Limit reached after the phase is complete | Continue as today | Stop and redo the phase | The work is finished. The next Codex call stops the run if the limit still applies | `Author` |
| How a usage limit is recognized | Match the five phrases that Codex's core error text uses for limits | Match `hit your usage limit` only | The 0.177.4 source shows headless runs can emit all five, and a retry cannot clear any of them. Matching one would leave credit, spend-cap and quota stops on the pointless-retry path | `Human` |
| Usage limit during an artifact fix-up | Show the message; keep the fix-up non-fatal | Block the phase | The phase is already done, and the fix-up is best-effort today | `Author` |
| Re-running `spec_review` after a usage limit | Resume the stored session with today's re-review prompt | Resume with a new "review was interrupted" prompt | Same as a crashed review today. The prompt can wrongly say the spec was revised, but it also asks for a completely fresh review | `Author` |
| Usage limit in the cold code review | Block `code_review` with the usage-limit wording; the re-run starts a new cold review | Resume the cold review | Cold reviews are one-off sessions and are never stored | `Author` |
| Message length | One line, at most 500 characters, ending in `…` when cut | Keep the raw text | It goes into the exit marker, `status.json` and prompts, which need a bounded single line. Real usage-limit messages are under 200 characters | `Author` |
| Bundles | A usage-limit stop blocks every member, including finished ones | Block only unfinished members | Matches how agent-session failures and crashed spec reviews already park a bundle | `Author` |
| `--force` in the re-run command | Never include it; for a delicate full-send task, add a note that startup will ask for it and that it also lets implement continue past manifest problems | Compute it from the conditions at the stop, as the change-gate reason does today | `--force` serves two unrelated guards at once, so any computed flag can bypass a manifest that became invalid during the session, including another bundle member's. The existing agent-session park already prints the command without it, and each guard explains itself when the re-run meets it. Cost: a delicate full-send re-run takes one extra startup refusal | `Author` |
| Spec-review counters after a usage-limit stop in a bundle | Return every member's `spec_review` counters and verdict to their values at phase entry, so the interrupted round does not count | Keep the counters a member recorded mid-session and have the printed recovery honor the cap (raise `MAX_REVIEW_LOOPS` or revise) | The stop reopens every member and the resumed session reviews all specs again, so keeping a partial round's count would charge it twice, and at the cap it would block the re-run before Codex is called | `Author` |

## Non-Goals

- agy or Claude failure messages. agy's version of this gap is tracked in #217.
- Interactive sessions, which own the terminal and already show the error.
- Parsing the reset time, waiting for it, or re-running automatically.
- Switching provider or model when a limit is hit.
- Changing routing for failures that are not usage limits.
- Changing the prompt used to resume `spec_review`.
- Resuming a mixed or Gemini implement session after any other kind of block.
- Recovering from a stored Codex session that no longer exists.

## Acceptance Criteria

Tests use the existing fake-CLI fixtures and never call a real Codex. "Limit events" means an `error` event and a `turn.failed` event carrying the same usage-limit message, followed by exit 1.

**Showing the message**

- [ ] AC-1 (red-first): When a headless `runCodex` call emits the limit events, its exit warning contains the exit status and the message exactly once. Test with a fake Codex; the test must fail on the pre-fix code because the message is absent.
- [ ] AC-2: Message selection follows the *Codex failure message* definition. Unit tests cover: `turn.failed` preferred over a different `error`; `error` only; an earlier `error` followed by a successful exit 0 (nothing reported); malformed, empty or non-string messages (ignored without throwing, and the warning still shows the exit status); a multi-line message (collapsed to one line); and a message over 500 characters (cut to 500 including `…`).
- [ ] AC-3: When `runCodex` throws for a signal, stall or spawn error and a Codex failure message was seen, the `AgentSessionError` reason contains both the existing cause and the message. With no message, the reason is unchanged. Test at least the signal case both ways.
- [ ] AC-4: When the cold Codex review is not obtained, the block reason contains the Codex failure message if there is one, and the existing generic text if there is not. For a usage limit, the recovery text says to run the *Re-run command* once the limit clears, and it replaces the generic "Fix the cause (auth, credits/quota, network)" text. A review that was obtained ignores any earlier `error` event. Test all four cases, plus a usage limit on a delicate full-send task whose printed command has no `--force` and whose reason has the delicate full-send note.
- [ ] AC-5: When a non-limit Codex failure stops the run, the message appears in the stop reason: the crashed `spec_review` escalation, the change-gate escalation, the no-change revision escalation, and the exit marker after implement recovery fails. That last stop sets no exit reason today, so it gains one. It uses the retry's message if the retry failed with one, otherwise the first call's message. Test each of the four stops.

**Stopping on a usage limit**

- [ ] AC-6 (red-first): On a first implement pass with a changed Affected File and an incomplete handoff, limit events cause exactly one Codex call. The run exits 2, implement is `blocked`, and no retry or evidence recovery runs. The test must fail on the pre-fix code because a second Codex call is made.
- [ ] AC-7: On a first pass and on a reroute with no Affected File changed, limit events produce the usage-limit block. The reason contains neither the change-gate text ("No Affected Files changed", "changed no Affected Files") nor a `canon task accept` command.
- [ ] AC-8: On a code-review revision whose previous `handoff.md` still passes the evidence check, limit events that leave implement not `done` block implement and do not reach `code_review`. Test a revision with no new changes, a revision with a partial change, and a reroute with a partial change. The reason does not mention hallucination.
- [ ] AC-9: If the first Codex call ends without completing the phase, for any reason other than a usage limit, and the one-shot retry then hits the limit without completing the phase, the run ends in the usage-limit block, and evidence recovery does not run. Test implement with a first call that failed and one that exited 0, and `spec_review` with a first call that exited 0; in the `spec_review` case the counters equal their phase-entry values as in AC-10. If the retry completes the phase and then reports the limit, routing is the same as today for a successful retry: test a single-task implement retry that writes valid handoff evidence and marks implement `done` before the limit events, which reaches `code_review` with no usage-limit block.
- [ ] AC-10: Limit events during an incomplete `spec_review` block it without reading a verdict from an older `spec-review.md`. After the stop, every member's `spec_review` `verdict`, `iterations`, `iterations_current_loop`, `iterations_total` and `changes_requested_total` equal their values when the phase started, including a member that recorded a verdict during the interrupted session. The reason uses the usage-limit wording instead of the generic list of likely causes. The next `canon run` resumes the stored review session. Test a single task, and a two-task bundle under a cap of 3 that enters with both members at 2, where one member records `done changes_requested` before the limit: after the stop both counters read 2, and running the printed command reaches Codex (resuming the stored session) instead of the review-cap block.
- [ ] AC-11: Every usage-limit stop in implement and `spec_review` adds one escalation per task and sets the exit marker's reason. The reason contains Codex's message and the *Re-run command* to use once the limit clears, naming both a reset and adding credits or raising the cap or quota. The escalation's `cause` contains the failure without any operator instructions.
- [ ] AC-20: The *Re-run command* follows its definition: every usage-limit stop prints `canon run <all task ids>` with no `--force`. Tests cover: a delicate full-send task in implement, `spec_review` and the cold code review (no `--force`; the reason has the delicate full-send note); a non-delicate implement run that started with `--force` over a manifest problem that is still present (no `--force`); an implement run whose manifest was valid at the start and has a problem at the stop (no `--force`); and a bundle with a delicate full-send member whose other member's manifest became invalid during the session (no `--force`). Running each printed command as-is stops at the startup guard or the manifest pre-flight where one applies, and never skips a manifest check or change gate.
- [ ] AC-21: In a two-task bundle where one task had finished the phase, a usage-limit stop leaves both tasks `blocked`.
- [ ] AC-12: If the phase is complete when the call that reported the limit returns, routing is the same as today for any non-zero Codex exit, including the change gate. If implement is marked `done` but its handoff evidence fails, the run ends in the usage-limit block with no retry, change-gate block or revision-check block, and the session is kept. Test the complete case, and test the failed-evidence case on a first pass with no Affected File changed and on a revision with no changes.
- [ ] AC-13: A failure with any other message keeps today's routing. Tests cover a non-limit `turn.failed` during implement, which still makes one retry, and a failed call where the usage-limit text appears only in an `agent_message`, a `command_execution` item and stderr, which is not treated as a limit.
- [ ] AC-23: Each of the five usage-limit phrases is recognized, using Codex's full message text for each and at least one different letter case. Near misses are not: `You've reached your usage limit`, a temporary rate-limit message, and `Quota exceeded` without the rest of its phrase. A table-driven unit test covers all of these. One end-to-end implement test uses the out-of-credits message and gets the usage-limit block after exactly one Codex call.
- [ ] AC-14: `canon watch` reports `auto_block` for a usage-limit stop. Test it against a status produced by the stop.

**Resuming**

- [ ] AC-15: A usage-limit stop in implement stores the interrupted session's id, including on a first pass where none was stored before. The next `canon run` calls `codex exec resume` with that id. On a first pass, the prompt says that work may be partial and includes the usage-limit message. It contains neither the operator's re-run instruction nor the claim that the code changes are already complete.
- [ ] AC-16: Re-running after a usage-limit stop in a revision or a reroute resumes the stored session with the normal revision or reroute prompt.
- [ ] AC-17: On a first pass, this resume applies only when the task's latest implement escalation is a usage-limit stop and a Codex session is stored. It applies whether implement is `blocked` or was left `in_progress` by an interrupted re-run. Tests cover: the `in_progress` case (partial-work prompt); a mixed task blocked for another reason with a stored session (starts fresh, as today); and a task switched to another provider after the stop (does not resume the Codex id).
- [ ] AC-22: If a call that started a new session hits the limit without reporting a session id, the stop clears any older implementer session, and the next run starts fresh. Test with an old id already stored.

**Scope and docs**

- [ ] AC-18: `git diff <base> -- src/orchestrator/agents/agy.ts src/orchestrator/agents/claude.ts` is empty.
- [ ] AC-19: The operator docs in Affected Files describe the usage-limit stop, what the operator sees, the re-run, and the resume. These existing statements no longer contradict it: the agent-session failure and Session Resumption paragraphs in `docs/pipeline-orchestrator.md`, the session-retention rule in `docs/decisions.md` ("Per-task provider pins and backend-tagged sessions"), and the "scoped to `spec_review`" rule in `docs/patterns.md` ("A non-zero agent exit is not a completed review"). `npm run sync-templates:check` passes.

## Design

### Affected Files

| File | Change |
|---|---|
| `src/orchestrator/agents/codex.ts` | Capture the failure message in both runners, add it to warnings and thrown reasons, and flag usage limits |
| `src/orchestrator/agents/backend.ts` | Optional failure-message and usage-limit fields on run and cold-review results, so the agy and Claude backends need no change |
| `src/orchestrator/agents/errors.ts` | Let an agent-session error identify a usage-limit stop |
| `src/orchestrator/types.ts` | Same fields on Codex and phase results; a usage-limit marker on escalations |
| `src/orchestrator/state.ts` | Let an auto-block record the usage-limit marker |
| `src/orchestrator/phases/implement.ts` | Usage-limit stop before the change gate and revision check; message in their reasons; resume after a usage-limit block |
| `src/orchestrator/phases/spec-review.ts` | Pass the failure details through the phase result; snapshot each member's `spec_review` counters and verdict before the Codex call so a usage-limit stop can restore them |
| `src/orchestrator/phases/code-review.ts` | Put the failure message in the cold-review block reason; usage-limit recovery text with the re-run command |
| `src/orchestrator/main.ts` | Usage-limit stop in phase routing and after the retry; message in the other stop reasons |
| `src/orchestrator/prompts/index.ts` | Only if the partial-work resume prompt needs a wording change for this case |
| `tests/codex-failure-reason.test.ts` | New file for the message, stop and resume tests |
| `tests/run-task-safety-helpers.ts` | Fake Codex support for failure events and exit codes |
| `tests/run-task-code-review.test.ts` | Cold-review failure cases |
| `tests/implement-change-gate.test.ts` | Change-gate reason and usage-limit cases |
| `tests/run-task-safety-routing.test.ts`, `tests/run-task-safety-providers.test.ts`, `tests/run-task-safety-base-drift.test.ts`, `tests/run-task-prompts.test.ts`, `tests/agent-backend.test.ts` | Updated expectations where existing coverage asserts the changed output |
| `docs/pipeline-orchestrator.md` | Agent-session failures, crashed spec review, change gate and session resumption sections |
| `templates/docs/pipeline-orchestrator.md` | Synced mirror |
| `.claude/skills/canon-pipeline/recovery.md` | Short recovery entry for a usage-limit stop |
| `templates/.claude/skills/canon-pipeline/recovery.md` | Synced mirror |
| `docs/architecture.md` | Add the usage-limit stop to the auto-block mechanisms |
| `docs/product-context.md` | Add usage limits to the auto-block triggers and the pipeline-halt recovery step |
| `docs/decisions.md` | Amend the session-retention rule for mixed implement usage-limit stops |
| `docs/patterns.md` | Extend the non-zero-exit parking rule to implement usage-limit stops |
| `dist/orchestrator/run-task.js`, `dist/cli/index.js` | Rebuilt bundles |

### Interaction Dependencies

- **Implement change gate:** it must still run for every session that did not hit a usage limit, and for one that did but is complete.
- **Spec-review counters:** members record their verdicts from inside the Codex session through `canon task phase`, which updates the counters as it writes. Only a snapshot taken by the orchestrator before the call can undo an interrupted round.
- **Startup and entry checks:** the re-run command leaves the delicate full-send startup guard in `main.ts` and the implement manifest pre-flight to ask for `--force` themselves, as they do on any run.
- **One-shot retry:** `recoverPhaseForTask` already treats a retry that marks the phase `done` (with valid evidence, for implement) as recovered. The usage-limit check after the retry runs only when that recovery did not complete the phase.
- **Session storage:** the main loop stores a phase's session id only after the phase function returns. A stop inside the implement phase must make sure the id is stored.
- **Partial-work prompt:** `promptImplementParkResume` already covers this case and is used today only for Claude-provider tasks. `promptImplementResume` says the code is already complete, so it is wrong here.
- **Claude and Gemini tasks:** their failure and resume behavior does not change.
- **`--step` and `--full-send`:** the stop exits 2 in both, like other auto-blocks.

### Data Model Changes

Escalation entries in `status.json` gain one optional marker for usage-limit stops. Existing files stay valid, and older canon versions can ignore the field. No migration.

### Implementation Notes (non-binding)

- One shared parser for the two `onLine` handlers keeps message selection identical.
- Prefer the existing agent-session failure park over a second park path. `withAgentSessionPark` already wraps the phase run, `checkAndRoute` and the retry, and `parkAgentSessionFailure` already blocks every member, records `cause`, stores a session id and sets the exit reason. A usage-limit kind of `AgentSessionError` could carry the rest.
- The completeness check, including handoff evidence, must run before `enforceImplementChangeGate` and the no-change revision check, which both run inside `runImplementPhase`. `checkImplementEvidence` lives in `main.ts`, so move it to a shared module that is already in Affected Files or pass it in, to avoid a circular import.
- `retryAgentForPhase` returns a string that existing tests assert. Those tests are in Affected Files in case its contract changes.

## Validation Required

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run build`
- [x] `npm run sync-templates:check`
- [x] `npm run docs-refs-check`

End-to-end, prerender and migration checks are N/A: canon-ai is a CLI with no UI, generated site content or migrations.

## Docs Impact

- `docs/pipeline-orchestrator.md`, `docs/architecture.md`, `docs/product-context.md`, `docs/decisions.md`, `docs/patterns.md`: edited in this task.
- `docs/codebase-map.md`: check the rows for the Codex runner, agent errors and implement phase.

## Known Risks

- **A later Codex version rewords a limit message or adds a new one.** The phrases come from the 0.177.4 source. Canon would stop recognizing that limit and follow today's path, but the operator still sees the new text.
- **A false match blocks a run that could have continued.** Matching only Codex's own failure events on a failed call limits this, and a re-run recovers.
- **The stored session cannot be resumed later,** for example because Codex pruned it. The re-run fails with Codex's message, and existing failure routing applies. Stale-session recovery exists only for Claude today.
- **Another implement block follows the usage-limit block,** such as an Affected Files problem introduced before the re-run. The latest escalation is then no longer a usage limit, so the following run starts fresh on the partial work.
- **Bundles redo finished members.** This matches existing parks. The partial-work prompt tells the implementer to inspect the tree first.
- **A crashed non-limit `spec_review` in a bundle at the cap** (inferred from the same code path, not executed) can park a member whose counter already reached the cap, so its re-run hits the review-cap block. This task restores counters only for usage-limit stops, per the Non-Goal on non-limit routing; the gap stays for crashed reviews.
- **Restoring counters discards a real verdict from the interrupted round.** The resumed session reviews every spec again and records fresh verdicts, so the final counters match an uninterrupted round. If the resumed review instead fails for another reason, that member's earlier verdict is gone and the crashed-review park applies.
- **An operator adds `--force` to get past the startup guard** on a delicate full-send task and so continues past a manifest problem in some task. This coupling exists for any delicate full-send run today. The note in the reason names it, and this task does not add `--force` on the operator's behalf.
- **Routing is delicate.** A usage-limit check in the wrong place could skip the change gate or evidence check for ordinary failures. AC-8, AC-12 and AC-13 guard that boundary.

## Human Test Plan

You need a Codex account that is at its usage limit. If you don't have one, rely on the automated tests and do steps 1 to 4 the next time a limit is hit.

1. Start or continue a small task so that Codex begins implementing while the account is at its limit.
2. Expected: the run stops after one Codex attempt. It shows Codex's own message, including the reset time if Codex gave one, and the command to run later.
3. Watch the same task. Expected: it reports that the task is blocked, not that canon crashed.
4. Once the limit resets, or after you add credits or raise the cap, run the command you were given. Expected: canon says it is resuming the earlier Codex session, and the work continues to code review.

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
- [x] Human Test Plan uses product language only (no code, no file names)
- [x] Validation Required has at least one entry marked `- [x]` (not `- [ ]`). `- [ ]` is a placeholder; the spec author flips required checks to `- [x]` before marking spec done, deletes any placeholder that does not apply, and records the N/A reason in the spec. The orchestrator's code_review pre-flight blocks if no `[x]` items are present.
- [x] (Bug/flake fixes; N/A for features/refactors) *Problem* states the confirmed mechanism and how it was confirmed, with evidence matching the mechanism class (runtime-dependent mechanisms need executed confirmation), not merely a plausible cause; *Acceptance Criteria* includes a red-first regression-test AC or an explicit environment-bound and faithful-repro-impractical escape with a deterministic alternative
- [x] (Refactors; N/A for features/bug fixes) *Problem* records the correctness audit of each behavior declared preserved, with one outcome each (correct as-is, fixed deliberately (with its own AC), split into a separate task, or kept as a named quirk) stated before any "preserve" AC
- [x] *Judgment Calls* lists every judgment call the spec makes, each with its strongest alternative and a Decided by value (`Human` or `Author`), or says `None — <reason>`
