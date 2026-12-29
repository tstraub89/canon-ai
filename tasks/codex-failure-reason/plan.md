# Implementation Plan: codex-failure-reason

> Written by: Claude | Implements: `tasks/codex-failure-reason/spec.md`

## Approach

One shared parser in `codex.ts` pulls the *Codex failure message* out of `error` / `turn.failed` events, and both Codex runners use it. The runners attach `failureMessage` and `usageLimit` to their results. Every usage-limit stop raises one new `AgentSessionError` kind, `usage_limit`. The main loop already sends `AgentSessionError` to `parkAgentSessionFailure`, so that one park blocks every member, records the escalation (with a new `usage_limit` marker), stores or clears the session, sets the exit reason and exits 2. There is no second park path. Each stop is raised at the point where the limit-reporting call returns:

- **implement first call:** in `runImplementPhase`, right after `backend.run`, before `enforceImplementChangeGate` and the no-change revision check.
- **spec_review first call:** in `runSpecReviewPhase`, right after `backend.run`, before the template reset. Counters are restored from a pre-call snapshot first.
- **one-shot retry (implement or spec_review):** in the retry runner in `main.ts`, before post-retry evidence recovery.
- **cold code review:** in `runCodeReviewPhase`, where it already throws.

"Complete" is checked at each of these points. When the phase is complete, nothing new happens and routing is the same as today.

Non-limit failures keep today's routing. Their stop reasons gain the message: the runner warning, thrown reasons, the crashed `spec_review` escalation, the change-gate and no-change-revision reasons, the cold-review reason, and a new exit reason when implement recovery fails.

**Spec-review nit (approved_with_nits).** The delicate full-send note describes `--force` the way the reviewer asked. Canon still checks every manifest and warns. `--force` lets implement continue past manifest problems and skips the change gate only for the members whose manifest has a problem. The exact wording is in Step 6. The re-run command itself is unchanged: `canon run <ids>`, never `--force`.

**Feasibility check**

- **Exists:** Confirmed by search: `runCodex` / `runColdCodexReview` and their `onLine` handlers (`src/orchestrator/agents/codex.ts:83`, `:186`); `AgentSessionError` (`agents/errors.ts`); `AgentRunResult` / `ColdReviewResult` (`agents/backend.ts:20`, `:37`); `CodexRunResult`, `PhaseRunResult`, `Escalation` (`types.ts:205`, `:217`, `:76`); `autoBlockPhase(…, cause?)` (`state.ts:522`); `enforceImplementChangeGate`, `buildChangeGateReason`, `implementSessionFromSnapshot` and the revision hallucination block (`phases/implement.ts`); `runSpecReviewPhase` (`phases/spec-review.ts:47`); the cold-Codex throw (`phases/code-review.ts:451`); `checkImplementEvidence` (`main.ts:4309`), `retryAgentForPhase` (`:4501`), `recoverPhaseForTask` (`:4546`), `parkAgentSessionFailure` (`:4597`), `withAgentSessionPark` (`:4621`), `checkAndRoute` (`:4658`), `EXIT_STATUS_TRACKING` / `lastAgentExit` / `setLastCodexExitStatusForTest` (`:98-111`), the main-loop session store (`:5260-5287`); `promptImplementParkResume` (`prompts/index.ts:385`), which reads `escalation.cause`. Event shapes come from issue #232: `{"type":"error","message":…}` and `{"type":"turn.failed","error":{"message":…}}`. The five limit texts were confirmed in `codex-rs/protocol/src/error.rs` at tag `rust-v0.177.4` (quoted in Step 9).
- **Real path:** Headless Codex call → `streamProcess` → `onLine`. `runCodex` warns and returns the non-zero exit. `codexBackend.run` returns the result to the phase runner. The runner returns to the main loop (`main.ts:5261`), which stores the session and calls `checkAndRoute`. `checkAndRoute` either parks a crashed `spec_review` (`shouldParkCrashedReview`) or calls `recoverPhaseForTask`, which runs `tryEvidenceAdvance`, then `retryAgentForPhase` (whose result is discarded today), then evidence again. `parkAgentSessionFailure` already does most of the park: it blocks every member, records `cause`, sets the exit reason and exits 2. It stores a session only for Claude-provider tasks. That gap is extended here.
- **Callers:** `runCodex` has two callers: `codexBackend.run` and tests (`agent-backend.test.ts`, `run-task-code-review.test.ts`). The new result fields are additive, and the warning text gains `: <message>` only when there is a message. `runColdCodexReview`: `codexBackend.coldReview` and tests; additive. `AgentSessionError` has 12 `new` sites, and the new constructor field is optional. `autoBlockPhase` has many callers; the new 6th parameter is optional. `retryAgentForPhase` is called by `recoverPhaseForTask` and by tests (`run-task-reroute-preflight`, `-providers`, `-routing`). Keep its string return as a thin wrapper (Step 7d). `recoverPhaseForTask` is called twice, both in `checkAndRoute`. `checkImplementEvidence` is called by `tryEvidenceAdvance`, `recoverPhaseForTask` and `checkAndRoute`; it moves to `implement.ts` and is imported back. `parkAgentSessionFailure` is called only from `withAgentSessionPark`. The implementer fix-up at `main.ts:648` also calls `backend.run`. It stays non-fatal (Judgment Call) and gains the message only through the runner warning.
- **Tests that can fail:** AC-1 fails on old code because the message is absent from the warning. AC-6, AC-23 (e2e) and AC-9 fail because old code makes a second Codex call (the retry). AC-7 fails because the old reason contains "No Affected Files changed". AC-8 fails because old code reaches `code_review` or mentions hallucination. AC-10 fails because old code reads an older verdict or keeps the mid-session counter at 3. AC-15 fails because old mixed code passes no `resume` argv on a first pass. AC-22 fails because old code keeps the stale id. Each regression test needs one revert check (Step 9).
- **Predicates:**
  - Usage limit requires `typeof exitCode === 'number' && exitCode !== 0` and a non-null normalized message that contains a phrase, case-insensitive. `exitCode` 0 or null (signal) never counts.
  - Message normalization covers non-string, empty and whitespace-only input (→ null), multi-line input (collapsed) and input over 500 characters (499 + `…`).
  - Implement complete means every task in the run has `implement` `done` and `checkImplementEvidence(id).advanced`. spec_review complete means every task has `spec_review` `done`.
  - Resume predicate states: `blocked` or `in_progress`, AND every task's latest implement escalation has `usage_limit === true`, AND the backend is codex, AND a session is stored.
  - Delicate full-send means any task has `delicate === true && full_send === true`.
  - Snapshot restore handles fields absent at entry by deleting them.
- **Scope:** Every file changed is in the spec's Affected Files. Two scope notes:
  - The new watch test (AC-14) and the worktree-routing test for the counter restore go in `tests/codex-failure-reason.test.ts`, because `tests/watch.test.ts` and `tests/task-cli.test.ts` are not in Affected Files.
  - `docs/codebase-map.md` is check-only. Its rows for `errors.ts`, `codex.ts` and implement stay accurate, so it gets no edit.

  `prompts/index.ts` needs no change: `promptImplementParkResume` already says work may be partial and reads `cause`.
- **Async/stateful:**
  - **Re-entry:** a re-run interrupted after the stop leaves implement `in_progress`. The resume predicate covers that state, and the partial-work prompt takes precedence over `promptImplementResume` (Step 5b).
  - **Ownership:** the park, not the main loop, stores the session, because the throw happens inside `runPhase` before the main-loop store (`main.ts:5269`).
  - **Stale state:** `lastAgentExit` and the new `lastSpecReviewEntry` are module-level. Both are set from the current loop iteration's phase result, and the second is overwritten each iteration (Step 7a). That matches the existing `lastAgentExit` precedent, and neither survives past the phase.
  - **Counter restore** writes `status.json` through `readStatus` / `writeStatus`, the same routing as `autoBlockPhase`, so it reaches the worktree copy on a reroute spec_review.

## Steps

### Step 1: Shared failure-message parser and runner changes

Files: `src/orchestrator/agents/codex.ts`

Add these pure, exported helpers near the top of the file:

```ts
export const CODEX_FAILURE_MESSAGE_MAX = 500;
// codex-rs/protocol/src/error.rs @ rust-v0.177.4: limits no retry can clear.
export const CODEX_USAGE_LIMIT_PHRASES = [
    'hit your usage limit',
    'workspace is out of credits',
    'hit your spend cap',
    'quota exceeded. check your plan and billing details',
    'has reached its spend limit',
] as const;

export function normalizeCodexFailureMessage(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) return null;
    return line.length > CODEX_FAILURE_MESSAGE_MAX ? `${line.slice(0, CODEX_FAILURE_MESSAGE_MAX - 1)}…` : line;
}

export function isCodexUsageLimitMessage(message: string): boolean {
    const lower = message.toLowerCase();
    return CODEX_USAGE_LIMIT_PHRASES.some(phrase => lower.includes(phrase));
}

/** Tracks the last usable turn.failed / error message; turn.failed wins. Never throws. */
export function createCodexFailureTracker(): { observe(event: unknown): void; message(): string | null } {
    let turnFailed: string | null = null;
    let error: string | null = null;
    return {
        observe(event) {
            if (!event || typeof event !== 'object') return;
            const e = event as { type?: unknown; message?: unknown; error?: unknown };
            if (e.type === 'turn.failed') {
                const nested = e.error && typeof e.error === 'object' ? (e.error as { message?: unknown }).message : undefined;
                turnFailed = normalizeCodexFailureMessage(nested) ?? turnFailed;
            } else if (e.type === 'error') {
                error = normalizeCodexFailureMessage(e.message) ?? error;
            }
        },
        message: () => turnFailed ?? error,
    };
}

/** Exit-code-gated usage-limit test shared by both runners. */
export function codexUsageLimit(exitCode: number | null, message: string | null): boolean {
    return typeof exitCode === 'number' && exitCode !== 0 && message !== null && isCodexUsageLimitMessage(message);
}
```

Only `error` and `turn.failed` events are read. `agent_message`, `command_execution`, other `item.*` events and stderr never feed the tracker (AC-13).

`runCodex`, headless branch:
- Create `const failures = createCodexFailureTracker();` and call `failures.observe(event)` in `onLine`, after `JSON.parse`. Keep the existing branches.
- After `streamProcess`, compute `const failed = Boolean(result.spawnError) || result.stalled || Boolean(result.signal) || result.exitCode !== 0;`, then `const failureMessage = failed ? failures.message() : null;` and `const usageLimit = codexUsageLimit(result.exitCode, failureMessage);`. A successful call never reports a message (AC-2).
- Thrown reasons (AC-3) append `; Codex reported: ${failureMessage}` when a message exists, and pass `failureMessage` to the error (Step 2). Spawn error, stall and signal all do this. Without a message each reason is byte-identical to today.
- Warning (AC-1): `` `Codex exited with status ${result.exitCode ?? 0}${failureMessage ? `: ${failureMessage}` : ''} — will verify phase completion via status.json.` `` The message appears in the warning exactly once. `formatLiveTick` (`stream.ts:136`) does not render `error` or `turn.failed`, so it adds no copy.
- Return `{ ...result, sessionId, text, health, failureMessage, usageLimit }`. The interactive branch returns `failureMessage: null, usageLimit: false`.

`runColdCodexReview`:
- Add a tracker and observe each event in its `onLine`.
- After `success` is computed: `const failureMessage = success ? null : failures.message();` and `const usageLimit = !success && codexUsageLimit(result.exitCode, failureMessage);`. An obtained review ignores earlier `error` events (AC-4).
- Return `{ success, findings, durationMs, failureMessage, usageLimit }`.

`codexBackend.run`: pass the two fields through with conditional spreads, `...(result.failureMessage ? { failureMessage: result.failureMessage } : {})` and `...(result.usageLimit ? { usageLimit: true } : {})`. Existing `deepEqual` result shapes in tests then stay valid. `coldReview` already returns the runner result.

### Step 2: Types, error kind and the escalation marker

Files: `src/orchestrator/agents/backend.ts`, `src/orchestrator/types.ts`, `src/orchestrator/agents/errors.ts`, `src/orchestrator/state.ts`

- `backend.ts`: `AgentRunResult` gains `failureMessage?: string | null; usageLimit?: boolean;`. `ColdReviewResult` gains the same two optional fields. Extend the doc comment on `AgentBackend`: Codex results carry the Codex failure message and a usage-limit flag; agy and Claude leave them unset. agy and Claude code is untouched (AC-18).
- `types.ts`:
  - `CodexRunResult` gains `failureMessage?: string | null; usageLimit?: boolean;`.
  - `PhaseRunResult`'s object member gains `failureMessage?: string | null; usageLimit?: boolean; specReviewEntry?: SpecReviewCounterSnapshot;`.
  - Add `export type SpecReviewCounterFields = Pick<PhaseEntry, 'verdict' | 'iterations' | 'iterations_current_loop' | 'iterations_total' | 'changes_requested_total' | 'preflight_rejections_current_loop'>;` and `export type SpecReviewCounterSnapshot = ReadonlyArray<{ taskId: string; fields: SpecReviewCounterFields }>;`. Use the real phase-entry type name in `types.ts`.
  - `Escalation` gains `/** Set when a Codex usage limit stopped the phase. */ usage_limit?: boolean;`.

  `.canon/templates/status.json` needs no change: the field is optional on an array entry, and older canon ignores it (Data Model Changes).
- `errors.ts`:
  - `kind` becomes `'spawn_error' | 'stalled' | 'signal' | 'exit_code' | 'usage_limit'`.
  - Add `readonly failureMessage: string | null`, from an optional `failureMessage` constructor option.
  - Add a factory:

    ```ts
    export function usageLimitError(options: { agent: AgentBackendId; phase: string; message: string; sessionId: string | null; context?: string }): AgentSessionError
    ```

    `reason` (= cause) is `` `${options.context ?? `${BACKEND_DISPLAY_NAMES[agent]} hit a usage limit during ${phase}`}: ${message}` ``, with `kind: 'usage_limit'`, `failureMessage: message` and `sessionId`. The reason carries no operator instructions (AC-11 cause).
- `state.ts`: `autoBlockPhase(taskIds, phase, iterationCount, reason, cause?, options: { usageLimit?: boolean } = {})`. The escalation push adds `...(options.usageLimit ? { usage_limit: true } : {})`. Nothing else changes.

### Step 3: Move `checkImplementEvidence` and add the completeness check

Files: `src/orchestrator/phases/implement.ts`, `src/orchestrator/main.ts`

- Move `interface EvidenceResult` and `checkImplementEvidence` verbatim from `main.ts:4293-4401` into `implement.ts`. Export both. Rewrite the `splitValidation.` / `splitState.` / `splitGit.` / `splitWorktree.` prefixes as direct imports from `../validation.js`, `../state.js`, `../git.js` and `../worktree.js`. Import `REPO_ROOT` from `../env.js` and `taskDirFor` from `../state.js`. `main.ts` imports `checkImplementEvidence` and `type EvidenceResult` from `./phases/implement.js`. `implement.ts` must not import `main.ts`; nothing in it does today.
- Add to `implement.ts`:

  ```ts
  export function implementPhaseComplete(taskIds: readonly string[]): boolean {
      return taskIds.every(id => readStatus(id).phases.implement?.status === 'done' && checkImplementEvidence(id).advanced);
  }
  ```

### Step 4: Implement usage-limit stop and messages in implement reasons

Files: `src/orchestrator/phases/implement.ts`

- Right after `const result = await backend.run(...)` (`implement.ts:294`) and before the `if (!isRevision) enforceImplementChangeGate` block:

  ```ts
  if (result.usageLimit && result.failureMessage && !implementPhaseComplete(taskIds)) {
      throw usageLimitError({ agent: result.backend, phase: 'implement', message: result.failureMessage,
          sessionId: result.sessionId ?? (shouldResume ? resumeId : null) });
  }
  ```

  This covers AC-6, AC-7, AC-8 and AC-12 (failed evidence). The gate, the revision check and the session clears in both are skipped, so the session is kept. A complete phase falls through to today's gate and routing (AC-12). The `sessionId` fallback keeps the resumed id when a resumed call reports no `thread.started`. A fresh call that reports none passes `null`, and the park then clears the stale slot (AC-22).
- Add `export function endSentence(s: string): string` to `errors.ts`. It appends `.` unless `s` already ends in `.`, `!`, `?` or `…`. `implement.ts`, `code-review.ts` and `main.ts` all import this one copy; `implement.ts` cannot import `main.ts`.
- `buildChangeGateReason`: after the `exited with status … The session failed.` sentence, push `` `${backendName} reported: ${endSentence(result.failureMessage)}` `` when `result.exitCode !== 0 && result.failureMessage` (AC-5 change gate).
- No-change revision block: when `result.exitCode !== 0 && result.failureMessage`, add one `warn` line and append `` ` ${backend.displayName} exited with status ${result.exitCode}: ${endSentence(result.failureMessage)}` `` to the `autoBlockPhase` reason (AC-5 revision). Without a message the reason is unchanged.
- Return `{ agent: result.backend, sessionId: result.sessionId, exitCode: result.exitCode, ...(result.failureMessage ? { failureMessage: result.failureMessage } : {}) }`.

### Step 5: Resume after a usage-limit implement stop

Files: `src/orchestrator/phases/implement.ts`

a. Predicate (AC-15, AC-17), placed after `resumeId` is computed:

```ts
const latestImplementEscalation = (status: StatusJson) =>
    (status.escalations ?? []).filter(entry => entry.phase === 'implement').at(-1);
const resumesUsageLimitStop = backend.id === 'codex' && resumeId !== null && !isRevision && !isRerouted &&
    tasks.every(t => latestImplementEscalation(t.status)?.usage_limit === true) &&
    tasks.some(t => t.status.phases.implement?.status === 'blocked' || t.status.phases.implement?.status === 'in_progress');
const isParkResume = resumesUsageLimitStop || (RESUMES_PARKED_IMPLEMENT[snapshot.provider] && resumeId !== null && !isRevision && !isRerouted && tasks.some(t => t.status.phases.implement?.status === 'blocked'));
```

The predicate uses `every()` per the bundle-gate pitfall. Every member gets the same escalation from one park, so `every` and `some` agree except in hand-edited states, and in those the fresh start is the conservative choice.

The provider-switch case resolves naturally. `implementSessionFromSnapshot` clears a mismatched codex id, so `resumeId` is null, and `backend.id === 'codex'` keeps Claude and Gemini behavior unchanged.

b. The existing ternary already checks `isParkResume` before `isResume`, so the `in_progress` case gets `promptImplementParkResume` and not `promptImplementResume`. Keep that order. `shouldResume` already includes `isParkResume`. `wrapForResume: !isRerouted` stays.

c. Revision and reroute after a usage-limit stop already resume with their normal prompts, because `isRevision` and `isRerouted` win and the park stored the session (AC-16). No code change.

### Step 6: Spec-review snapshot, restore and stop

Files: `src/orchestrator/phases/spec-review.ts`

- Add `export function snapshotSpecReviewCounters(taskIds: readonly string[]): SpecReviewCounterSnapshot`. It reads each status and copies the six fields of `phases.spec_review`, recording `undefined` for absent ones.
- Add `export function restoreSpecReviewCounters(snapshot: SpecReviewCounterSnapshot): void`. For each entry it `readStatus`es, then for each field either sets the snapshot value or `delete`s it when the value was absent, then `writeStatus`es. Leave `status`, `auto_block_count` and `agent` alone; the park sets them.
- In `runSpecReviewPhase`, take `const entry = snapshotSpecReviewCounters(taskIds);` immediately before `backend.run`. That is after `taskPhase(..., 'in_progress')`, which only fills `??=` defaults and does not change values.
- Right after `backend.run` and before the template-reset loop:

  ```ts
  if (result.usageLimit && result.failureMessage && !taskIds.every(id => readStatus(id).phases.spec_review?.status === 'done')) {
      restoreSpecReviewCounters(entry);
      throw usageLimitError({ agent: result.backend, phase: 'spec_review', message: result.failureMessage,
          sessionId: result.sessionId ?? resumeId });
  }
  ```

  No verdict is read from `spec-review.md` on this path (AC-10).
- Return `{ agent, sessionId, exitCode, specReviewEntry: entry, ...(result.failureMessage ? { failureMessage: result.failureMessage } : {}) }`.

### Step 7: Park, crash reason, retry and recovery exit reason

Files: `src/orchestrator/main.ts`

a. **State.**
- `lastAgentExit` becomes `{ backend; status; message: string | null } | null`, set in the main loop from `phaseResult.failureMessage ?? null`.
- Add `let lastSpecReviewEntry: SpecReviewCounterSnapshot | null = null;`. Set it in the main loop to `currentPhase === 'spec_review' ? phaseResult?.specReviewEntry ?? null : null`, immediately after `runPhase`.
- `setLastCodexExitStatusForTest(status, backend = 'codex', message: string | null = null)` stays backward compatible.

b. **Usage-limit recovery text.** Add a pure exported builder:

```ts
export function usageLimitRecovery(taskIds: readonly string[], delicateFullSend: boolean): string {
    const rerun = `canon run ${taskIds.join(' ')}`;
    const parts = [`Once the limit clears (it resets, or you add credits or raise the cap or quota), re-run \`${rerun}\`.`];
    if (delicateFullSend) parts.push(
        'A delicate task in this run has full-send on, so startup refuses that command until you add --force. ' +
        'Canon still checks every Affected Files manifest, but --force lets implement continue past a manifest problem ' +
        'and skips the change gate for each task that has one. Fix any Affected Files problem first, or turn full-send off.');
    return parts.join(' ');
}
```

It never emits `--force` in the command (AC-20). Compute `delicateFullSend = taskIds.some(id => { const s = readStatus(id); return s.delicate === true && s.full_send === true; })` at park time.

c. **`parkAgentSessionFailure`.**
- When `error.kind === 'usage_limit'`:
  - Use `recovery = usageLimitRecovery(...)` in place of the `Fix the cause (…)` text (AC-4, AC-10).
  - Sessions, for `phase === 'implement' || phase === 'spec_review'` only. Get the slot from `phaseSessionSlot(phase)`. If `error.sessionId` is set, `storeSessionId(taskIds, slot, error.sessionId, error.agent)`. Otherwise, for implement only, `clearSessionPair(status, 'implementer')` + `writeStatus` for every task (AC-22). Then `recordPhaseAgent(taskIds, phase, error.agent)` (AC-15). `code_review` stores nothing, because cold sessions are one-off.
  - `autoBlockPhase(taskIds, phase, phaseIterationCount(taskIds, phase), reason, error.reason, { usageLimit: true })` with `reason = `${endSentence(error.reason)} ${recovery}``. The marker is set on every phase, including `code_review`. Only implement escalations are read for resume.
  - Banner title: `✋  CODEX USAGE LIMIT — ${phase} parked as blocked.` with `Reason:` / recovery lines.
  - `setExitReason(reason)`, the full reason including the re-run command (AC-11). Exit 2.
- The non-limit branch stays the same. One improvement: join with `endSentence(error.reason)` so a reason ending in a message or a `.` does not print `..`. For reasons without trailing punctuation the output is byte-identical.

d. **Retry.** Split `retryAgentForPhase`:

```ts
async function runRetryForPhase(taskId, phase, evidenceNote): Promise<{ outcome: 'done' | 'drift' | 'no_session'; failureMessage: string | null }>
export async function retryAgentForPhase(taskId, phase, evidenceNote) { return (await runRetryForPhase(taskId, phase, evidenceNote)).outcome; }
```

In `runRetryForPhase`, keep the run result as `const result = await backend.run(...)`. After it:

```ts
const complete = phase === 'implement' ? implementPhaseComplete([taskId])
    : getPhaseStatus(splitState.readStatus(taskId), phase) === 'done';
if (result.usageLimit && result.failureMessage && !complete) {
    if (phase === 'spec_review' && lastSpecReviewEntry) restoreSpecReviewCounters(lastSpecReviewEntry);
    throw usageLimitError({ agent: result.backend, phase, message: result.failureMessage, sessionId: result.sessionId ?? sessionId });
}
```

The throw propagates through `recoverPhaseForTask` and `checkAndRoute` to `withAgentSessionPark`, which parks every member of the run (AC-9). Post-retry `tryEvidenceAdvance` never runs. A retry that completed the phase before the limit returns `'done'` and continues as today (AC-9 last case).

Completeness here is judged for the retried task. The retry is a single-task session; any other unfinished member gets its own check in the same loop. This interpretation is recorded in notes.

e. **`recoverPhaseForTask`** returns `{ recovered: boolean; failureMessage: string | null }`, where `failureMessage` is the retry's message when the retry failed with one. Update its two call sites in `checkAndRoute`.

f. **Implement recovery failure exit reason** (AC-5 last stop). At both `!recovered` exits in `checkAndRoute`, the done-without-evidence branch (`:4694`) and the not-done branch (`:4719`), when `phase === 'implement'`:

```ts
const message = recovery.failureMessage ?? lastAgentExit?.message ?? null;
const reason = `Phase 'implement' did not reach 'done' for '${taskIds[i]}'. Stopping for human review.` + (message ? ` Codex reported: ${endSentence(message)}` : '');
splitCli.setExitReason(reason);
```

Keep the existing `warn` and `process.exit(2)`. Other phases are unchanged.

g. **Crashed `spec_review` reason** (AC-5 first stop). In the `shouldParkCrashedReview` branch, when `lastAgentExit?.message` is set, insert `` ` ${exitDetails.name} reported: ${endSentence(message)}` `` after "no verdict was recorded this round." and add one `warn` line. Otherwise the text is unchanged.

### Step 8: Cold-review failure reason

Files: `src/orchestrator/phases/code-review.ts`

Replace the `case 'codex'` throw:

```ts
if (!review.success) {
    const subject = `cold-Codex review could not be obtained for task(s) ${taskIds.join(', ')}`;
    if (review.usageLimit && review.failureMessage) {
        throw usageLimitError({ agent: coldBackend.id, phase: 'code_review', message: review.failureMessage, sessionId: null,
            context: `${subject}: Codex hit a usage limit` });
    }
    throw new AgentSessionError({ agent: coldBackend.id, kind: 'exit_code', failureMessage: review.failureMessage ?? null,
        reason: review.failureMessage
            ? `${subject}. Codex reported: ${endSentence(review.failureMessage)} Re-run when Codex is available — the code_review phase has not advanced.`
            : `${subject} (no findings output / spawn error / stall / signal). Re-run when Codex is available — the code_review phase has not advanced.` });
}
```

The generic text stays byte-identical when there is no message. The `agy` case is unchanged.

### Step 9: Test helpers and tests

Files: `tests/run-task-safety-helpers.ts`, `tests/codex-failure-reason.test.ts` (new), `tests/implement-change-gate.test.ts`, `tests/run-task-code-review.test.ts`, plus expectation fixes in `tests/run-task-safety-routing.test.ts`, `tests/run-task-safety-providers.test.ts`, `tests/run-task-safety-base-drift.test.ts`, `tests/run-task-prompts.test.ts` and `tests/agent-backend.test.ts`, only where an existing assertion breaks.

**Helpers** (`run-task-safety-helpers.ts`):
- In `setupInvocationLoggingCliTools`'s fake agent, after the completer and `thread.started` lines, add a Codex-only hook. When `FAKE_CODEX_RESULTS` (a JSON array) is set, run a small inline `node` script. It counts `codex` lines in `FAKE_AGENT_LOG` to get this call's 1-based index. It prints that entry's `events` as JSON lines and its `stderr`, then exits with its `exit` (default 0). A missing entry keeps today's behavior. The completer runs first, so "complete, then report the limit" is expressible. Unset `FAKE_CODEX_THREAD_ID` (`''`) for the no-session case.
- Export message constants taken from Codex 0.177.4. Each is a string that `error.rs` produces:
  - `PLAN_LIMIT = 'You’ve hit your usage limit. Upgrade to Plus to continue using Codex (https://chatgpt.com/explore/plus), or try again at 2:29 AM.'`
  - `OUT_OF_CREDITS = 'Your workspace is out of credits. Add credits to continue.'`
  - `SPEND_CAP = 'You hit your spend cap set in your workspace. Increase your spend cap to continue.'`
  - `QUOTA = 'Quota exceeded. Check your plan and billing details.'`
  - `API_SPEND = 'Your API project has reached its spend limit.'`
- Export `codexLimitEvents(message)` → `[{ type: 'error', message }, { type: 'turn.failed', error: { message } }]`.
- Move the `fixture()` function from `tests/implement-change-gate.test.ts` into this module as an exported `makeImplementGateFixture(dir, ids?, mode?)`, along with its `branch` / `seedFile` constants. Have the change-gate file import it. The new implement e2e tests reuse it rather than copy it (Slow Test Discipline).

**`tests/codex-failure-reason.test.ts`.** Keep it well under a minute. Use table loops for unit rows and one subprocess per distinct outcome.
- *Unit* (AC-2, AC-23): tracker rows: `turn.failed` beats a different `error`; `error` only; `error` then exit 0 (via the runner, nothing reported); malformed, empty or non-string `message` or `error` (no throw; warning still shows the status); multi-line collapsed; 600 characters → length 500, ending in `…`. A phrase table covers all five constants and the other variants: `You’ve hit your usage limit. Try again at 2:29 AM.`, the member out-of-credits text, the owner spend-cap text, and `Your API key/organization has reached its spend limit.` Include at least one upper-case variant of each. Near misses: `You've reached your usage limit`, `rate limit exceeded: Rate limit reached for requests`, `exceeded retry limit, last status: 429 Too Many Requests`, `Quota exceeded`. `codexUsageLimit` rows: exit 0 / null with a limit message → false.
- *Runner* (AC-1, AC-3): fake `codex` on `PATH` (same shape as `agent-backend.test.ts`'s `withHealthStream`). Limit events + exit 1: the captured warning matches `/Codex exited with status 1: You’ve hit your usage limit/`, and the message occurs once in the warning line (count occurrences). Signal case both ways: the fake kills itself with `SIGTERM` after the events → the `AgentSessionError.reason` contains `received signal SIGTERM` and the message; without events the reason equals today's string.
- *Implement e2e* (via `makeImplementGateFixture`, `FAKE_CODEX_RESULTS`):
  - AC-6 (red-first): changed Affected File, unfilled handoff, limit events. Assert exactly one `codex` invocation, exit 2, implement `blocked`, no "Attempting one-shot retry" in output, and an exit marker containing the message.
  - AC-7: first pass and reroute with no change. The reason lacks `No Affected Files changed`, `changed no Affected Files` and `canon task accept`.
  - AC-8: three rows (revision with no change, revision with a partial change, reroute with a partial change). Each starts with a passing `handoff.md` via `writeImplementEvidenceFixture`: implement `blocked`, never `code_review`, no `hallucination`.
  - AC-9: implement first call non-limit failed (`turn.failed` "stream disconnected", exit 1) or exit 0, with a changed Affected File and the retry giving limit events. The result is a usage-limit block after 2 calls with no `Retry produced artifact`. Plus the retry-completes row: the retry's edit script writes valid evidence and `FAKE_AGENT_COMPLETE_SEQUENCE=skip,implement`, then limit events. Use `--step` to show it reaches `code_review` with no usage-limit escalation.
  - AC-11 / AC-20 / AC-21: the escalation `cause` has the message and no `canon run` / `Once the limit clears`. The reason has the message, `canon run <ids>`, `resets` and `add credits or raise the cap or quota`, with no `--force` in any row. The four AC-20 implement rows are: delicate full-send (needs `--force` to start; note present); non-delicate `--force` over a malformed manifest (reuse the duplicate-column manifest from the change-gate tests); a manifest made invalid by the edit script mid-session; and a bundle with a delicate full-send member plus another member whose manifest is broken mid-session. In each row, re-run the printed command as-is and assert it stops at the startup guard (exit 1, `requires --force`) or the manifest pre-flight (exit 2, manifest message) and makes no Codex call. AC-21: a bundle where member A was `done` → both `blocked`.
  - AC-12: the complete case (evidence + done + limit) routes as today. The failed-evidence case (done + broken handoff + limit) runs on a first pass with no change and on a revision with no change: usage-limit block, one call, and the session is stored.
  - AC-13: a non-limit `turn.failed` → two Codex calls (retry). The limit text only in an `agent_message`, a `command_execution` item and stderr → treated as non-limit (two calls; no `usage_limit` marker).
  - AC-23 e2e: `OUT_OF_CREDITS` → usage-limit block after exactly one call.
  - AC-15 / AC-16 / AC-17 / AC-22 (resume): after an AC-6 stop with `FAKE_CODEX_THREAD_ID=limit-thread`, status stores `implementer: limit-thread` tagged codex. The re-run's argv contains `exec resume limit-thread`, and its prompt matches `Work may be partial` and the message but not `re-run \`canon run`, `Once the limit clears` or `The code changes are already complete`. AC-16: revision and reroute stops resume with the revision and reroute prompts. AC-17 rows: (i) status hand-set to `in_progress` after the stop → partial-work prompt; (ii) a mixed task blocked by a non-limit escalation with a stored session → no `resume`; (iii) `canon task set <id> provider claude` after the stop → no Codex id resumed. AC-22: an old id stored, a fresh first-pass call with no `thread.started` + limit → slot cleared; the next run's argv has no `resume`.
- *spec_review e2e* (`writeReviewLoopFixture` / `makeReviewLoopStatus` at `spec_review`, full tier, Codex fake):
  - AC-10 single task: an older approved `spec-review.md` + limit events → `blocked`. The verdict and counters equal entry values, there is no "out-of-credits, auth, network" text, and the re-run argv resumes the stored session.
  - AC-10 bundle: `MAX_REVIEW_LOOPS=3`, both members at 2. The edit script records `done changes_requested` for member B through the real writer: run `taskPhase` from `src/task/index.ts` via `node --import tsx`, after writing a checked `spec-review.md`. Then limit events. After the stop both counters read 2. Re-running the printed command reaches Codex (argv contains `resume`), not the review-cap block.
  - AC-9 spec_review row: first call exit 0 with a template `spec-review.md`, then the retry gives limit events. Usage-limit block; counters equal entry values.
  - AC-20 spec_review delicate full-send row.
- *Watch* (AC-14): feed the `status.json` written by the AC-6 stop into `classifyAttach` / `classifyIdle` (as `tests/watch.test.ts` does, with no live pid) → `kind: 'auto_block'`, `phase: 'implement'`.
- *Worktree routing* for `restoreSpecReviewCounters` (patterns: new task-state mutator): a fixture with both a repo-root and a worktree `status.json` on a rerouted task. Only the worktree copy changes.

**`tests/implement-change-gate.test.ts`:** switch to the moved fixture. Add the AC-5 change-gate row: a non-limit `turn.failed` + exit 1 + no change → the reason contains `Codex reported: <msg>`. Add the AC-5 no-change revision row: the reason contains the message.

**`tests/run-task-code-review.test.ts`** (AC-4): extend `makeDeps` so the fake cold review can return `failureMessage` / `usageLimit`. Rows:
- no message → generic text (existing test);
- a non-limit message → the reason contains it and not the generic guesses;
- a usage limit → `kind === 'usage_limit'` and the message is present;
- an obtained review after an earlier `error` event → success, nothing reported (runner-level, using the `runColdCodexReview` fake-binary pattern at `:929`).

Then one subprocess test runs `withAgentSessionPark('code_review', ids, () => { throw usageLimitError(...) })` on a delicate full-send task. The escalation reason has `canon run <id>` with no `--force`, the delicate full-send note, and no `Fix the cause (auth, credits/quota, network)`.

**AC-5 remaining rows** (in the new file): the crashed `spec_review` with a non-limit message, via `setLastCodexExitStatusForTest(1, 'codex', msg)` + `checkAndRoute`, following the `run-task-safety-base-drift.test.ts:852` pattern → the escalation reason contains the message. Implement recovery failure: an exit marker `[reason=Phase 'implement' did not reach 'done' …Codex reported: <msg>]`, one row each for the retry's message and the first call's message.

**Revert check** (patterns "Prove each regression test can fail"): for AC-1, AC-6, AC-9, AC-10, AC-15 and AC-22, temporarily remove the matching wiring line (the tracker `observe`, the implement throw, the retry throw, the restore call, the predicate, the clear). Confirm the test turns red, then restore it. Record this in the handoff.

### Step 10: Docs

Files: `docs/pipeline-orchestrator.md`, `.claude/skills/canon-pipeline/recovery.md`, `docs/architecture.md`, `docs/product-context.md`, `docs/decisions.md`, `docs/patterns.md`, then `npm run sync-templates` for the two mirrors.

- `docs/pipeline-orchestrator.md`:
  - In the "Agent-session failures auto-block the phase" paragraph (`:499`), say that Codex failures now show Codex's message. Add a usage-limit sentence: implement, spec_review and the cold review stop at once with no gate, evidence check or retry, unless the phase was already complete. Every member is blocked. The reason gives the message and `canon run <ids>` to run once the limit resets or credits/cap/quota are raised. Mention the delicate full-send note.
  - Amend "Other phases and providers do not retain sessions…" to except Codex usage-limit stops in implement and spec_review.
  - Crashed spec_review paragraph (`:501`): a usage limit is handled before this path and restores every member's counters and verdict to phase-entry values. Non-limit crashes now include Codex's message.
  - Change-gate text: the reason includes Codex's message.
  - Session Resumption (`:528`): a mixed implement usage-limit stop stores the Codex session, or clears a stale one when none was reported. The next run resumes it with the partial-work prompt when the latest implement escalation is a usage limit and implement is `blocked` or `in_progress`. Revision and reroute prompts take precedence.
- `recovery.md`: add a short "Codex usage limit (auto-block)" entry. It covers what the operator sees, waiting for the reset or adding credits/raising the cap, and re-running the printed command. It names no `--force`, except the delicate full-send note. Add it to Contents.
- `docs/architecture.md` §"Auto-block / review loop" (`:174`): add the usage-limit stop to the agent-session park bullet.
- `docs/product-context.md`: add Codex usage limits to the auto-block triggers (`:50`) and to pipeline-halt recovery step 1 (`:79`).
- `docs/decisions.md` §"Per-task provider pins and backend-tagged sessions", Rule: "Only Claude-provider … retain …" gains "and Codex usage-limit stops in mixed implement and spec_review, which store the Codex session (or clear a stale implement session) for the re-run". It is root-only, with no mirror.
- `docs/patterns.md` §"A non-zero agent exit is not a completed review": extend the "scoped to `spec_review`" sentence. A Codex usage limit in implement, spec_review or the retry also parks before the change gate, evidence recovery or retry, unless the phase is complete, and spec_review restores entry counters. It is root-only, with no mirror.
- `docs/codebase-map.md`: checked, no change needed (see Feasibility). Do not edit it.

### Step 11: Build and validate

Run `npm run build` (commit the rebuilt `dist/orchestrator/run-task.js` and `dist/cli/index.js`), `npm run type-check`, `npm run lint`, `npm test`, `npm run sync-templates:check` and `npm run docs-refs-check`. Confirm `git diff <base> -- src/orchestrator/agents/agy.ts src/orchestrator/agents/claude.ts` is empty (AC-18). List both `templates/` mirrors in the handoff Changes table.

## Testing Plan

- **Unit:** the parser, phrase table, normalization and exit gate (`codex-failure-reason.test.ts`); counter snapshot/restore with worktree routing; `usageLimitRecovery` with and without the delicate note.
- **Integration (fake CLIs):** the runner warning and thrown reasons; implement stop, retry, resume and session rows; spec_review stop, counters and resume; cold-review reasons and park; crashed-review and recovery exit reasons; watch `auto_block`; AC-20 re-run commands executed as printed.
- **E2E:** N/A. canon-ai is a CLI, and the fake-CLI subprocess tests run `main()` end to end.
- **Manual:** the Human Test Plan needs a Codex account at its limit. The event shape comes from a real capture (issue #232) and the 0.177.4 source, not a live run in this task. Say so in the PR body.

## Risks

- **Routing boundary.** A misplaced check could skip the gate for ordinary failures. Every new throw requires `usageLimit && failureMessage && !complete`. AC-8, AC-12 and AC-13 guard the boundary.
- **Module-level `lastSpecReviewEntry`.** It is set only from the spec_review phase result in the same loop iteration and is cleared otherwise. The worst case, a null snapshot, skips the restore on a retry. AC-9's spec_review row covers this.
- **Moved fixture.** Moving the change-gate test fixture into the helpers must not change its behavior. Run the change-gate file before and after the move.
- **Join punctuation.** Switching the existing park join to `endSentence` could change an asserted reason. Grep tests for `\.\. Fix the cause` and update any hit.
- **Residual from the spec's Known Risks.** A stale stored session, a later non-limit block, a bundle that redoes finished members, and a non-limit crashed spec_review at the cap are all unchanged by design.

## Questions Recorded (no human available)

- Retry completeness is judged for the retried task only (Step 7d), since the retry is a single-task session. Other members get their own check. Recorded in `notes.md`.
- `endSentence` is applied to the existing park join too (Step 7c). This is a text-only change, byte-identical for unpunctuated reasons.
