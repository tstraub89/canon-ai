# Implementation Plan: block-no-change-implement

> Written by: Claude | Implements: `tasks/block-no-change-implement/spec.md`

## Approach

Add a post-session **change gate** inside `runImplementPhase` (`src/orchestrator/phases/implement.ts`) for every non-revision pass, and a **Health** column to invocation telemetry fed by per-backend stream counters. The gate is three layers:

1. **Collect** (git, `src/orchestrator/git.ts`): one helper returns the change set for the pass, or a failure.
2. **Decide** (pure, `src/orchestrator/validation.ts`): which gated tasks have no Affected File in that change set, whether that blocks, and which other files changed.
3. **Act** (`implement.ts`): build the reason, clear the implementer session on every member, `autoBlockPhase`, `setExitReason`, `process.exit(2)`.

It runs after `backend.run(...)` returns and before the existing `if (isRevision)` block. Because it exits before `runImplementPhase` returns, the main loop never stores the new session and `checkAndRoute` (evidence check, `recoverPhaseForTask`, `retryAgentForPhase`) never runs. `main.ts` is not touched (AC-22).

Spec review verdict: **approved**, no nits. Nothing to carry over.

### Feasibility check

- **Exists** (found by search, not recalled): `runImplementPhase`, `shouldUseImplementRevision`, `manifestFailures` (`lintSpecManifestForTasks`) in `implement.ts`. `getAffectedFiles`, `getPathsInRange`, `resolveCommit`, `gitSafeAtRaw`, `parsePorcelain` in `git.ts`. `parseAffectedFilesFromSpec`, `isPipelineOwnedTaskArtifact` in `validation.ts`. `PIPELINE_TELEMETRY_FILES` in `src/orchestrator/worktree.ts`. `autoBlockPhase`, `clearSessionPair`, `readStatus`, `writeStatus` in `src/orchestrator/state.ts`. `setExitReason` in `src/orchestrator/cli.ts`. `recordMetric` and `METRICS_SKELETON` in `metrics.ts`. `MetricEntry`, `CodexRunResult` and `ClaudeRunResult` in `types.ts`. `AgentRunResult` in `backend.ts`. `reroute_exempt` is not on the `PhaseEntry` type; it is read through a cast, as in `getRerouteExemptInfo` (`src/orchestrator/prompts/index.ts`) and `validation.ts:352`. Use the same cast and add no type field (AC-22). Test helpers: `setupInvocationLoggingCliTools` already supports `FAKE_AGENT_EDIT_SCRIPT`, `FAKE_AGENT_COMPLETE_PHASE`, `FAKE_CODEX_THREAD_ID` and `FAKE_AGENT_ARGV_LOG`. `makeGitFixture`, `writeAffectedFilesSpec`, `runNodeInline`, `runReviewLoopMain` and `combinedOutput` are in `tests/run-task-safety-helpers.ts`.
- **Real path:** `main()` → loop → `withAgentSessionPark` → `runPhase` → `runImplementPhase(state, interactive, session, force)` (`main.ts:4157`) → `backend.run` → *(new gate)* → existing revision check → return → main loop stores the session (`main.ts:5259`) → `checkAndRoute('implement')` → `checkImplementEvidence` / `recoverPhaseForTask`. The only existing code on the path that checks changes is the `isRevision` porcelain block. It stays as it is (AC-11), and the gate never runs when `isRevision` is true.
- **Callers:** `runImplementPhase` is called from `main.ts:4157` (unchanged) and directly by tests: the hallucination tests (revision rounds, so no gate) and the invocation-parity rows in `tests/run-task-safety-routing.test.ts` (`implement` fresh, resume and reroute rows). The parity rows will now block (see Step 9). `runCodex`, `runClaude` and `runAgy` only gain an optional `health` field on their results, so callers are unaffected. `recordMetric` gains one optional entry field.
- **Tests that can fail:** AC-1 fails on pre-fix code because implement is accepted and the run reaches code review: `claude` appears in the agent log and the exit is 0. AC-2 fails pre-fix because the agent log has a second, resumed `codex` call (needs `FAKE_CODEX_THREAD_ID` so a session is stored and the retry resumes). AC-19 fails pre-fix because nothing blocks. AC-13/14/18 fail pre-fix because the Health cell does not exist. AC-16 fails pre-fix on the header literal. Each new test must be run once against a build with the gate call commented out, and must go red (Step 10).
- **Predicates:** see Step 2. Boundaries: zero gated tasks → pass. Empty change set → every gated task is unchanged. First pass blocks on `unchanged.length > 0`; a reroute blocks on `unchanged.length === gated.length`. Exit code `0`, non-zero, or `null` (`null` is shown as `unknown`). Health present or absent. An Affected entry ending in `/` matches by prefix, any other entry by exact path. A leading `./` is normalized away. `reroute_exempt` is read only on a reroute pass and counts only when it is exactly `true`.
- **Scope:** every file in the steps is in the spec's Affected Files. One exception is possible (Risks below). `tests/run-task-safety-base-drift.test.ts` drives implement, but its fake agents write `initial-fixture.txt`, which is in the fixture's Affected Files, and its raised-cap test is a revision round. Grep found no other test file outside Affected Files that drives a non-revision implement session.
- **Async/stateful:** the pre-session HEAD lives in a local variable of one `runImplementPhase` call and is never saved. Re-entry (the next `canon run`) captures a fresh one, so nothing is inherited across rounds. Cancellation mid-session means the gate never runs (an accepted Known Risk). If the process is stopped during the bundle `autoBlockPhase` loop, members are written in turn (existing behavior, a Non-Goal). Ownership: status writes go through `readStatus`/`writeStatus`, which resolve the worktree copy via `taskDirFor`, the same as the revision block.

## Steps

### Step 1: Health type and metrics column

Files: `src/orchestrator/types.ts`, `src/orchestrator/metrics.ts`, `templates/docs/pipeline-invocations.md`

1. `types.ts`: add

   ```ts
   /** Per-session agent health counts; `reasoning` is null when the agent reported none. */
   export type SessionHealth = { commands: number; empty: number; reasoning: number | null };
   ```

   Add `health?: SessionHealth` to `MetricEntry`, `CodexRunResult` and `ClaudeRunResult`. Do **not** touch `PhaseEntry` or `StatusJson` (AC-22).
2. `metrics.ts`:
   - Header: `| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort | Health |`, with an 11-cell separator.
   - New note line after the Effort note (copy it verbatim into the template):
     `> Health: each non-interactive main agent session records \`commands=<n>; empty=<n>; reasoning=<n>\`: shell commands run, commands left empty once a shell wrapper such as \`/bin/zsh -lc\` is removed, and reasoning tokens (\`-\` when the agent reported none). Interactive sessions, Claude sub-agent rows and cold reviews record \`-\`. Older rows may have no Health cell.`
   - Row: append ` ${formatHealthCell(entry.health)} |` after the Effort cell.
   - Export the shared helpers here. All three backends already import `recordMetric` from this module. `backend.ts` would create an import cycle, and `stream.ts` is outside Affected Files.

     ```ts
     export function formatHealthCell(health: SessionHealth | undefined): string // '-' when undefined; else `commands=${c}; empty=${e}; reasoning=${r ?? '-'}`
     export function isEmptyShellCommand(command: string): boolean
     export function createSessionHealthTally(): {
         command(key: string | number | null, text: unknown): void; // dedupe by key when non-null; text: string → empty check, otherwise never empty
         addReasoning(n: unknown): void;     // per-turn / per-step increment, ignores non-finite
         setReasoningTotal(n: unknown): void; // session total, overrides the running sum
         snapshot(): SessionHealth;           // reasoning = total ?? sum ?? null
     }
     ```

   - `isEmptyShellCommand`: trim. If the text matches `^(?:\S*/)?(?:sh|bash|zsh|dash|ksh)\s+-[A-Za-z]*c[A-Za-z]*\s+([\s\S]*)$`, use capture group 1 as the inner command, otherwise use the whole text. The command is empty when `inner.replace(/["']/g, '').trim() === ''`. So `/bin/zsh -lc ''`, `/bin/bash -lc ""` and `''` are empty, and `/bin/zsh -lc true` and `/bin/zsh -lc 'echo hi'` are not.
3. `templates/docs/pipeline-invocations.md`: the same note line and header/separator. This file is a hand-edited scaffold, not a `CANON_OWNED` mirror, so edit it directly. Do not edit canon-ai's own `docs/pipeline-invocations.md` (spec §Interaction Dependencies).

`mergeHeaderOnly` already widens a shorter header (used for 9→10). Pin the 10→11 case in a test rather than assuming it works.

### Step 2: Pure gate decision

File: `src/orchestrator/validation.ts`

```ts
export function isChangeGateIgnoredPath(filePath: string, runTaskIds: readonly string[]): boolean {
    return isPipelineOwnedTaskArtifact(filePath, runTaskIds)
        || (PIPELINE_TELEMETRY_FILES as readonly string[]).includes(filePath);
}
export function normalizeAffectedEntry(entry: string): string // strip leading './' (repeatedly); keep a trailing '/'
export function affectedEntryMatches(entry: string, changedPath: string): boolean // entry.endsWith('/') ? changedPath.startsWith(entry) : changedPath === entry

export type ChangeGateTask = { taskId: string; affected: readonly string[] }; // gated only, already normalized and filtered
export type ChangeGateDecision = { blocked: boolean; unchangedTaskIds: string[]; otherChanged: string[] };
export function evaluateImplementChangeGate(input: {
    pass: 'first' | 'reroute';
    gated: readonly ChangeGateTask[];
    changed: readonly string[];        // raw change set, both rename sides
    runTaskIds: readonly string[];
}): ChangeGateDecision
```

- `changed` → drop ignored paths.
- A gated task is *changed* when some kept path matches one of its entries.
- `blocked`: `gated.length === 0 ? false : pass === 'first' ? unchanged.length > 0 : unchanged.length === gated.length`.
- `otherChanged`: kept paths that match no gated task's entries, sorted. This covers AC-8 and the "matches only a `reroute_exempt` member" case.

This is a pure function with no I/O, beside `verifyHandoffAgainstDiffFromData`. It is not a code-review pre-flight, so `classifyPreflightBlockers` and `validateHandoff` are not involved.

### Step 3: Change-set collector

File: `src/orchestrator/git.ts`

```ts
export type ImplementChangeSet = { ok: true; paths: string[] } | { ok: false; detail: string };
export function collectImplementChangeSet(
    cwd: string,
    source: { kind: 'branch'; baseRef: string } | { kind: 'session'; fromSha: string },
): ImplementChangeSet
```

- Uncommitted: `gitSafeAtRaw(cwd, 'status', '--porcelain=v1', '-uall')` → `parsePorcelain(stdout)`, inside a `try`, because `parsePorcelainEntries` throws on a malformed line and that counts as a failure. This gives both rename sides and decodes C-quoting (patterns.md, "Porcelain output C-quotes paths").
- `branch`: `getAffectedFiles(baseRef, cwd)`. That is the three-dot `--name-status -M -z` diff, with both rename sides.
- `session`: `getPathsInRange(\`${fromSha}..HEAD\`, cwd)`. A `null` result is a failure. A commit made during the session that restores a file's base contents still shows here, which is correct: the session changed it.
- Return the sorted union. Any probe failure gives `{ ok: false, detail }` with git's stderr.

### Step 4: Capture the pre-session HEAD

File: `src/orchestrator/phases/implement.ts`

After `activeCwd`, `isRevision` and `isRerouted` are computed (that is, after `ensureBranch`, which can switch branches on `worktree: false`) and **before** `backend.run`:

```ts
const gatePass: 'first' | 'reroute' | null = isRevision ? null : isRerouted ? 'reroute' : 'first';
const preSessionHead = gatePass === 'reroute' ? resolveCommit('HEAD', activeCwd) : null;
```

Keep the revision check first, as the prompt selection already does, because `implement.rerouted` stays `true` after a reroute (spec §Interaction Dependencies). A park-resume or plain resume is a `'first'` pass.

### Step 5: Gate and block

File: `src/orchestrator/phases/implement.ts`

Right after `backend.run(...)` and before `if (isRevision)`:

```ts
if (gatePass) enforceImplementChangeGate({
    state, pass: gatePass, result, backendName: backend.displayName, activeCwd, baseBranch,
    preSessionHead, force, manifestFailureIds: new Set(manifestFailures.map(f => f.taskId)),
    manifestProblem: manifestFailures.length > 0,
});
```

Export `enforceImplementChangeGate` (and a pure `buildChangeGateReason`, Step 6). Its logic:

1. **Gated tasks.** For each task in `state.tasks`:
   - If `manifestFailureIds.has(taskId)`: the task is skipped. This is reachable only under `--force`, because the top of `runImplementPhase` has already exited without it. Warn: `Change gate skipped for <id>: its spec's Affected Files has manifest problems and --force is set.` Use the lint result, not `parseAffectedFilesFromSpec().malformed`, because a fused-row table still yields some valid paths (AC-21, Implementation Notes).
   - If `pass === 'reroute'` and `(t.status.phases.implement as { reroute_exempt?: unknown } | undefined)?.reroute_exempt === true`: skip silently.
   - Otherwise `affected = parseAffectedFilesFromSpec(taskId).files.map(normalizeAffectedEntry).filter(p => !isChangeGateIgnoredPath(p, taskIds))`. If nothing remains, the task is not gated.
2. If no task is gated, return (AC-7).
3. **Change set:** `collectImplementChangeSet(activeCwd, pass === 'first' ? { kind: 'branch', baseRef: baseBranch } : { kind: 'session', fromSha: preSessionHead })`. On a reroute with `preSessionHead === null`, treat it as a failure. On failure: `warn(\`Change gate skipped: could not compute what the implement session changed (${detail}). Code review's pre-flight still checks the branch diff.\`)` and return (AC-12).
4. `evaluateImplementChangeGate(...)`. If not blocked, return.
5. **Block:**
   - For every `taskId`: `const s = readStatus(taskId); clearSessionPair(s, 'implementer'); writeStatus(taskId, s);` with **no** `if (s.sessions)` guard, because `clearSessionPair` also deletes `session_backends.implementer` (Implementation Notes).
   - `const reason = buildChangeGateReason(...)` (Step 6), then `warn(reason)`, `autoBlockPhase(taskIds, 'implement', tasks[0].iterations_current_loop, reason)`, `setExitReason(reason)` and `process.exit(2)`.
   - Make no git writes. The worktree stays untouched.

### Step 6: Block reason, accept hint and re-run command

File: `src/orchestrator/phases/implement.ts`

Probe the accept state inside `enforceImplementChangeGate` before building the reason (read-only):
- `dirtyOutside`: the porcelain paths of `activeCwd` (the same call as Step 3) minus `isChangeGateIgnoredPath(p, taskIds)`. This matches accept's own dirty filter (`tasks/<id>/` for the accepted ids, plus telemetry).
- `committed = getAffectedFiles(baseBranch, activeCwd)`: `ok && files.length > 0` means there is a committed diff, `!ok` means it is unreadable, and `ok && files.length === 0` means it is empty. Use the raw list with no filtering, because accept's empty-diff check counts every path.

Make `buildChangeGateReason(input)` a pure exported function. It builds one string with sentences in this order:
1. If `exitCode !== 0`: `${backendName} exited with status ${exitCode ?? 'unknown'}: the session failed, so this is not a session that finished and did nothing.`
2. First pass: `No change to any of its Affected Files for task(s): ${unchanged.join(', ')}.` Reroute: `This reroute changed no Affected File of any task that had to change: ${unchanged.join(', ')}.` Then, if `otherChanged` is non-empty, `Other files that did change: ${first 20}${more ? ` (+${n} more)` : ''}.` (AC-8).
3. `Session: exit ${code}` and, when `result.health` is present, `; commands=…; empty=…; reasoning=…` (use `formatHealthCell`). Interactive sessions have no health, so the counts are omitted (AC-9).
4. `Check Blockers in ${taskIds.map(id => `tasks/${id}/handoff.md`).join(', ')}: the implementer may have stopped for a good reason.`
5. `To continue, re-run \`canon run ${ids}${rerunForce ? ' --force' : ''}\` for a fresh implementer session.` When `rerunForce`, add why: manifest problems (`fix the spec's Affected Files to drop --force`) and/or delicate plus full-send (`turn full-send off to drop --force`). `rerunForce = manifestProblem || tasks.some(t => t.status.full_send === true && t.status.delicate === true)`. This `some` is correct: one such task stops the whole run at startup (`main.ts:5150`). No other flag is added.
6. Accept, opening with `If no change is correct, fill in handoff.md first (code review's pre-flight still checks it), then accept:`, then:
   - **Dirty outside:** `commit or discard ${list, cap 20} first; accept refuses a dirty tree, and --force would leave them uncommitted, so code review would never see them; then run \`${acceptCommand}\``. If the base diff is **unreadable**, the command already carries `--force`, followed by `(--force because the diff against ${base} can't be read)`. Otherwise the command has no `--force`, followed by `Add --force only if, after that, the branch still has no committed diff against ${base} or that diff still can't be read.` (See notes: AC-10 state 4 expects the printed `--force` command to work once the edits are discarded, and discarding them can't make the base readable.)
   - **Clean, committed diff:** `\`${acceptCommand}\`` with no `--force`.
   - **Clean, empty or unreadable diff:** `\`${acceptCommand}\`` with `--force`, then `(accept refuses an empty or unreadable branch diff without --force)`.

Write the literal `canon task accept` on **exactly one** source line:
`const acceptCommand = \`canon task accept ${taskIds.join(' ')} implement${acceptForce ? ' --force' : ''}\`;`
`tests/recovery-hints.test.ts` scans every line of `src/` for `/--reroute|reset-code-review|reset-spec-review|canon task accept/`, comments included. Keep those tokens out of comments and any other new line.

### Step 7: Backend health counters

Files: `src/orchestrator/agents/codex.ts`, `src/orchestrator/agents/claude.ts`, `src/orchestrator/agents/agy.ts`, `src/orchestrator/agents/backend.ts`

Live captures taken during planning (codex-cli 0.177.4, Claude Code with `--output-format stream-json --verbose`, agy 1.6.4) fix the field paths. Copy these lines into test fixtures as-is (patterns.md, "keep its fakes honest").

- **Codex** (`runCodex`, non-interactive branch only). Declare `const tally = createSessionHealthTally()` before `try`. In `onLine`:
  - `item.started` / `item.completed` with `item.type === 'command_execution'` → `tally.command(item.id ?? null, item.command)`. Dedupe by `item.id`, so a command still running at session end counts once.
  - `turn.completed` → `tally.addReasoning(event.usage?.reasoning_output_tokens)`.
  - Widen the local event type (`item.id`, `item.command`, `usage.reasoning_output_tokens`).
  - In `finally`: `recordMetric({ ..., health: interactive ? undefined : tally.snapshot() })`. The interactive branch returns early with no health.
  - Return `health: tally.snapshot()` on the success path.
  - Leave `runColdCodexReview` unchanged (records `-`).

  ```json
  {"type":"item.started","item":{"id":"item_0","type":"command_execution","command":"/bin/zsh -lc 'echo hi'","aggregated_output":"","exit_code":null,"status":"in_progress"}}
  {"type":"item.completed","item":{"id":"item_0","type":"command_execution","command":"/bin/zsh -lc 'echo hi'","aggregated_output":"hi\n","exit_code":0,"status":"completed"}}
  {"type":"item.completed","item":{"id":"item_1","type":"command_execution","command":"/bin/zsh -lc true","aggregated_output":"","exit_code":0,"status":"completed"}}
  {"type":"turn.completed","usage":{"input_tokens":36708,"cached_input_tokens":29568,"cache_write_input_tokens":0,"output_tokens":74,"reasoning_output_tokens":0}}
  ```

- **Claude** (`runClaude`). Keep the tally **per attempt**. Declare `let tally: ReturnType<typeof createSessionHealthTally> | null = null;` in the outer scope and set `tally = createSessionHealthTally()` at the top of `attempt()`. A fresh fallback then replaces the failed resume's counts (AC-14).
  - `assistant` events with `event.parent_tool_use_id == null`: for each `message.content` block with `type === 'tool_use' && name === 'Bash'` → `tally.command(block.id ?? null, block.input?.command)`. Sub-agent events are those with a `parent_tool_use_id`, and they are not counted.
  - `result` event with `parent_tool_use_id == null` → `tally.setReasoningTotal(usage?.output_tokens_details?.thinking_tokens)`.
  - `finally`: `health: interactive ? undefined : tally?.snapshot()` on the main row only. Sub-agent rows get none.
  - Return `health` on the success result.

  ```json
  {"type":"assistant","message":{"id":"msg_A","content":[{"type":"tool_use","id":"toolu_1","name":"Bash","input":{"command":"echo hi","description":"Print hi"}}]},"parent_tool_use_id":null}
  {"type":"result","result":"done","session_id":"s","usage":{"input_tokens":6,"output_tokens":302,"output_tokens_details":{"thinking_tokens":154}}}
  ```

- **agy** (`streamAgy`). Create the tally inside `streamAgy` and return `health` with its result. In `onLine`:
  - `event.event === 'step_update'`: `const s = asObject(event.step_update)`.
  - If `s.step_type === 'tool' && s.tool_name === 'run_command'` → `tally.command(typeof s.step_index === 'number' ? s.step_index : null, asObject(asObject(s.tool_info)?.parameters)?.CommandLine)`. `ACTIVE` and `DONE` share a `step_index`, so a command counts once.
  - If `s.step_type === 'agent_response' && s.state === 'DONE'` → `tally.addReasoning(asObject(s.usage)?.thinking_tokens)`.
  - `result` event → `tally.setReasoningTotal(asObject(result.usage)?.thinking_tokens)`, which overrides the running sum (AC-14).
  - `runAgy` keeps `health` in an outer variable so `finally` records it even when it throws, and returns it in `AgentRunResult`. The interactive path records none. `runColdAgyReview` does not pass health (`-`).

  ```json
  {"event":"step_update","step_update":{"conversation_id":"c","step_index":2,"state":"ACTIVE","step_type":"tool","tool_name":"run_command","tool_info":{"name":"run_command","parameters":{"CommandLine":"echo hi"}}}}
  {"event":"step_update","step_update":{"conversation_id":"c","step_index":2,"state":"DONE","step_type":"tool","tool_name":"run_command","duration_seconds":0.25,"tool_info":{"name":"run_command","parameters":{"CommandLine":"echo hi"},"output":"Command exited with code 0.\n\nCommand output:\nhi\r\n"}}}
  {"event":"step_update","step_update":{"conversation_id":"c","step_index":3,"state":"DONE","step_type":"agent_response","duration_seconds":1.5,"usage":{"input_tokens":468,"output_tokens":111,"thinking_tokens":0,"cache_read_tokens":29875,"total_tokens":579}}}
  {"event":"result","result":{"conversation_id":"c","status":"SUCCESS","response":"Done.","duration_seconds":5.6,"num_turns":1,"usage":{"input_tokens":21165,"output_tokens":264,"thinking_tokens":0,"cache_read_tokens":69852,"total_tokens":21429}}}
  ```

- `backend.ts`: add `health?: SessionHealth` to `AgentRunResult` (type-only import from `../types.js`). `codexBackend.run` and `claudeBackend.run` pass `result.health` through. `runAgy` returns it directly.

Thrown failures (`AgentSessionError`) still record the partial counts through `finally` (AC-18). Retries pass no `metricsContext`, so they write no row (spec §Interaction Dependencies).

### Step 8: Docs

Files: `docs/pipeline-orchestrator.md` (then `npm run sync-templates` → `templates/docs/pipeline-orchestrator.md`), `docs/architecture.md`, `README.md`, `docs/decisions.md`, `docs/product-context.md`, `docs/codebase-map.md`

- `docs/pipeline-orchestrator.md`:
  - Line 263 (the telemetry paragraph): Effort is no longer "trailing". Add the **Health** column (what it records, `-` rows, recorded only, nothing blocks on it). Update the cell counts: old rows have nine or ten cells, new rows eleven, and rows folded before upgrade carry cells the old header doesn't show.
  - §"Phase Routing + Auto-Block": new paragraph **"An implement session that changes nothing auto-blocks."** Cover the first-pass and reroute rules, the change sets, the ignored paths, the exemptions (all-ignored specs, `reroute_exempt`, manifest problems under `--force` with a warning), the `worktree: false` note, the git-failure warn-and-continue, session clearing, the re-run (`--force` only when needed) and accept recovery, and the accepted gap when canon is stopped after the agent marks implement done.
  - Line 491's last sentence: non-zero Codex and agy exits still return for phase-completion verification, but on a non-revision implement pass the change gate runs first and the reason leads with the failed exit.
- `docs/architecture.md`: implement step 7 (replace "runs a hallucination check" with both checks). §"Telemetry": the Health column, and that a fallback-to-fresh Claude row carries only the fresh session's counts. §"Validation gates": "Three gates" → four, adding the change gate before `autoCommitCode()`.
- `README.md:485`: "Effort in a trailing column" → Effort and Health columns (Health last).
- `docs/decisions.md:619`: drop "trailing" ("the Effort telemetry column"). Wording only. It is root-only, so it has no mirror.
- `docs/product-context.md:50` (Auto-block row): add "an implement session that changes none of a task's Affected Files".
- `docs/codebase-map.md`: rows 92 and 136 (add health), row 86 (`mergeHeaderOnly` widens older headers generally), and a new test row for `tests/implement-change-gate.test.ts`.
- AC-17 check: `grep -rnE "trailing (\*\*)?Effort|Effort in a trailing" README.md docs templates/docs` must return nothing.

### Step 9: Existing tests and fixtures

Files: `tests/metrics.test.ts`, `tests/run-task-ship-docs-fold.test.ts`, `tests/run-task-code-review.test.ts`, `tests/claude-subagent-metrics.test.ts`, `tests/cli.test.ts`, `tests/recovery-hints.test.ts`, `tests/run-task-safety-helpers.ts`, `tests/run-task-safety-*.test.ts`, `tests/run-task-reroute-preflight.test.ts`, `tests/run-task-codex-config.test.ts`, `tests/run-task-agy-config.test.ts`

- Cell counts 10 → 11, with the last cell `-` on cold-review, sub-agent and interactive rows: `metrics.test.ts:39,40,59,106` (`cells[9]` stays `high`; add `cells[10]`), `claude-subagent-metrics.test.ts:75,127,139`, `run-task-code-review.test.ts:1266,1297,1327`.
- `metrics.test.ts`: the skeleton regex becomes `/Status \| Effort \| Health \|/`. Add the 10-cell-header widening case (old Effort rows byte-identical) next to the 9-cell one (AC-16).
- `run-task-ship-docs-fold.test.ts:965`: derive the legacy header from `' | Effort | Health |'` with a 9-dash separator, and assert `'| Status | Effort | Health |\n'`. Add one row-table case: a shared log with the 10-cell Effort header plus an 11-cell fragment row folds successfully (`foldMetricsFragment` doesn't look at the header, so no source change is needed).
- `cli.test.ts:3194,3297`: the expected header includes `Health`, and `canon upgrade` widens the shared log to it.
- **Fixtures that now block** (spec Known Risk: fix the fixture, never weaken the gate). Run `npm test` after Step 5 and fix each failure that comes from the gate. Prefer leaving a real edit to an Affected File:
  - `run-task-safety-routing.test.ts` invocation-parity rows (`implement` fresh, resume and reroute): before the inline script, write an uncommitted edit to the fixture's Affected File (`initial-fixture.txt` in the worktree). Uncommitted edits count on both kinds of pass, and the argv comparison is unchanged.
  - `recovery-hints.test.ts` `spec_gap fix hint in a bundle …` (line 881): make `setupCodex`'s fake codex append to `seed.txt` (cwd) when an env flag is set (for example `FAKE_AGENT_EDIT_FILE`), and pass it from that test. `gap-a` is gated and `ok-b` is `reroute_exempt`, so `gap-a` must change. Its handoff already lists `seed.txt`. The code-cap reroute test runs `--step --expect spec_review` and never reaches implement. Confirm that by running it and leave it unchanged if it passes.
  - Other `run-task-safety-*`, `run-task-reroute-preflight`, `run-task-codex-config` and `run-task-agy-config` failures: add an Affected-File edit through `FAKE_AGENT_EDIT_SCRIPT`, a fixture pre-edit, or one shared opt-in in `setupInvocationLoggingCliTools` in `tests/run-task-safety-helpers.ts`. Keep helper defaults unchanged so unrelated suites don't shift.
- `recovery-hints.test.ts` `HINT_SITES`: add an `actionable` entry for the `acceptCommand` line in `src/orchestrator/phases/implement.ts`. Its `covers` names the four AC-10 test titles from Step 10.
- AC-11: do **not** edit the `implement hallucination clears only implementer pair` tests.

### Step 10: New gate tests

File: `tests/implement-change-gate.test.ts` (new)

Fixture: `makeGitFixture` (real repo with origin) and tasks under `<localDir>/tasks` with `CANON_TASKS_DIR_OVERRIDE`. Status at implement `pending` with spec, spec_review and plan `done`. The spec comes from `writeAffectedFilesSpec`. Fake agents come from `setupInvocationLoggingCliTools` (edits via `FAKE_AGENT_EDIT_SCRIPT`, completion via `FAKE_AGENT_COMPLETE_PHASE=implement`, session via `FAKE_CODEX_THREAD_ID`). Use `worktree: false` for most cases. Use a bootstrapped worktree (`makeBootstrappedTaskWorktreeFixture`) where the case needs one (AC-10 state 4). Phase-level cases call `runImplementPhase(buildPipelineState(ids), interactive, resumeId, force)` through `runNodeInline`, as the hallucination test does. AC-1, AC-2, AC-10 and AC-23 go through `main()` (`runReviewLoopMain` / `runMainInline`), because they assert routing, the exit marker and printed commands. Before running the command under test, assert the derived phase from `status.phases` (patterns.md).

Give each case its own named `test(...)`. A table-driven loop is fine. Suggested titles:

- AC-1 `red-first: a first pass whose handoff lists only its own handoff.md is blocked before code review`: exit 2, implement `blocked`, agent log `['codex']` (no `claude`).
- AC-2 `red-first: a first pass with no edits and an unfilled handoff blocks with one agent call`: agent log has exactly one `codex`.
- AC-3 `a block clears only the implementer session on every member and keeps uncommitted files`: seed every slot and legacy key (copy the hallucination test's `sessions` object). Assert `sessions` minus `implementer`/`codex`, `session_backends.implementer` undefined, a new escalation, the exit marker `■ orchestrator exit code=2 [reason=…` containing the reason's first sentence, and the uncommitted file still on disk. Then run again and assert the argv log's last entry has no `resume`.
- AC-4, one test each: modified, added, deleted, renamed, a directory entry (`src/lib/`), already committed on the branch, uncommitted left by an interrupted run (pre-edit plus an `in_progress` resume).
- AC-5 (reroute: `rerouted: true`, `reroute_count: 1`, an `## Amendment` section, branch with earlier commits to Affected Files): `adds nothing → blocked`; `uncommitted Affected File → proceeds`; `uncommitted file left by an interrupted reroute → proceeds`; `session commits an Affected File → proceeds` (the edit script runs `git commit`).
- AC-6: `first-pass bundle blocks both and names only the unchanged member`; `reroute bundle proceeds when either gated member changed`; `reroute bundle blocks when neither changed`; `a change matching only a reroute_exempt member does not satisfy the gate`.
- AC-7: `all-artifact spec is not gated`; `tasks/_templates/ entry is gated and passes when changed`; `reroute with no gated task is not blocked`; `telemetry edit neither satisfies the gate nor appears in the reason`.
- AC-8: `edits outside Affected Files block and are listed`.
- AC-9: one test per backend (Codex in mixed, Claude with `provider: 'claude'`, agy with `provider: 'gemini'`): the reason has the exit code, the Blockers pointer, the re-run command and `commands=`. Codex with `interactive: true`: the reason has no `commands=`.
- AC-10, four tests. Each parses the printed accept command from the escalation reason, performs the printed precondition (discard via `git checkout -- <file>` / `rm`, fill in the handoff), runs the command through `taskCmd` (as in `recovery-hints.test.ts` `runPrinted`), and asserts exit 0, implement `done` and derived `code_review`. Then `canon run <id> --step` prints `Current phase: code_review`. Titles (these must match `HINT_SITES.covers` exactly):
  - `change-gate accept hint: empty branch with a clean tree accepts with --force`
  - `change-gate accept hint: reroute branch with commits and a clean tree accepts without --force`
  - `change-gate accept hint: reroute branch with commits and dirty files outside Affected Files accepts after discarding them`
  - `change-gate accept hint: reroute with an unresolvable base and dirty files accepts with --force after discarding them`
- AC-12 `git failure skips the gate with a warning`: `worktree: false`. The edit script runs `git branch -D main` from the task branch, so `git diff main...HEAD` fails. Assert the warning, a normal return, and no `blocked` and no new escalation. This uses real git and no wrapper.
- AC-15 `empty commands and zero reasoning do not block a session that changed an Affected File`: the fake codex emits `/bin/zsh -lc ''` items and `reasoning_output_tokens: 0`, and edits an Affected File.
- AC-19 `a resumed first pass that changes nothing is blocked and its session cleared`: implement `in_progress`, `sessions.implementer` set, resume id passed. The argv shows `resume`, and the session is cleared.
- AC-20: `Codex non-zero exit with no edits leads with the failed exit` and `agy non-zero exit with no edits leads with the failed exit` (`FAKE_AGY_EXIT=3`). Assert the reason **starts with** the exit sentence.
- AC-21: `--force skips the gate for a malformed manifest with a warning`; `--force skips the gate for a fused-row manifest that still yields paths`; `--force does not bypass the gate for a valid spec`.
- AC-23, three tests. Each runs the printed re-run command as printed (tokens → `main()` argv) and asserts `Phase: implement` plus a last codex argv entry with no `resume`:
  - `forced bundle with one malformed manifest` (the command includes `--force`)
  - `delicate full-send` (includes `--force`; `full_send: true, delicate: true`)
  - `plain task` (no `--force`)

Test runtime: there are about 45 subprocess cases. If the file runs well over a minute serially, add an async `runNodeInlineAsync` (`spawn` wrapped in a promise) to `tests/run-task-safety-helpers.ts` and put the cases in a `describe(..., { concurrency: 4 }, …)`, rather than merging cases (patterns.md, "Slow Test Discipline").

**Prove red** (patterns.md, "Prove each regression test can fail"): comment out the `enforceImplementChangeGate` call, run the file, and confirm AC-1, AC-2, AC-19 and every block-asserting case fail for the stated reason. Restore the call. Record this in the handoff.

`tests/agent-backend.test.ts`, health cases built from the Step 7 capture lines:
- AC-13 (Codex): normal commands; `/bin/zsh -lc true`; the empty commands `/bin/zsh -lc ''`, `/bin/bash -lc ""` and `""`; two `turn.completed` events with reasoning 5 and 7. The row ends `commands=5; empty=3; reasoning=12`.
- AC-14: Claude (one normal and one empty `Bash`; the same `tool_use` id repeated across two events counts once; two `Bash` blocks in one message count twice; a sub-agent `Bash` with `parent_tool_use_id` is not counted; a sub-agent `result` doesn't set the total). agy (`ACTIVE`+`DONE` count once; per-step 5 and 7 with a result total of 12 → `reasoning=12`, not 24). Claude fallback (the first attempt emits a `Bash` then `No conversation found with session ID` and exit 1; only the second attempt's counts appear).
- AC-18: Codex exits 1 after one command with no `turn.completed` → `commands=1; empty=0; reasoning=-` (status `failed`). Claude exits non-zero with no `result` → `reasoning=-` and the row is still written (`assert.rejects`, then read the row). Interactive Codex row → Health `-`.

Read each row through `CANON_METRICS_FILE_OVERRIDE` and split on unescaped `|`.

### Step 11: Build and validate

`npm run build` (commit `dist/orchestrator/run-task.js` and `dist/cli/index.js`), `npm run sync-templates`, then `npm run lint`, `npm run type-check`, `npm test`, `npm run docs-refs-check` and `npm run sync-templates:check`. Then check AC-22: `git diff --name-only <base>...HEAD` lists none of `src/orchestrator/main.ts`, `src/task/index.ts`, `.canon/templates/status.json` or `templates/.canon/templates/status.json`, and the `types.ts` diff doesn't touch `PhaseEntry`.

## Testing Plan

- **Unit:** health counters and `isEmptyShellCommand` through `runCodex`/`runClaude`/`runAgy` with fake binaries (`tests/agent-backend.test.ts`). Metrics header, row and widening (`tests/metrics.test.ts`). Fold and upgrade header (`tests/run-task-ship-docs-fold.test.ts`, `tests/cli.test.ts`).
- **Integration:** `tests/implement-change-gate.test.ts`, with real git and fake agents through `runImplementPhase` and `main()`, covering every gate AC, the accept hint chain and the printed re-run. Recovery-hint registry (`tests/recovery-hints.test.ts`).
- **E2E:** N/A (spec: no UI or end-to-end surface).
- **Manual:** the spec's Human Test Plan. The health field paths were confirmed by live captures during planning (Step 7). The PR body should still say they were checked against one live run per backend on the versions named in the spec.

## Risks and Open Points

- **Possible fixture file outside Affected Files.** Grep shows only in-scope test files drive a non-revision implement session with a fake agent that edits nothing. If `npm test` shows a gate-caused failure in another file, fix it through `tests/run-task-safety-helpers.ts` if possible. Otherwise list the file in the handoff Changes table as a deviation and add an `[implement]` note. Do not weaken the gate. Recorded in `notes.md`.
- **AC-10 state 4 command form** (interpretation, recorded in `notes.md`): with dirty files and an unreadable base, the printed command already carries `--force`, because discarding the edits can't make the base readable. With dirty files and a readable base, it has no `--force`, plus the conditional "add --force only if …" sentence.
- **`--force` on the printed re-run when this run had `--force` only for the dirty-repo bootstrap** (`ensureBranch({ force })`): the spec names exactly two triggers, so this is not repeated. An operator who needs it again will see `ensureBranch`'s own message.

## Rollback Plan

Revert the PR. No `status.json` field, migration or saved state is added. Metrics rows written with the eleventh cell stay readable under the older header, because fold and `mergeHeaderOnly` don't look at the header.

## Reroute Plan

### Round Scope

This round implements the spec's `## Amendment` (Bugs 1–4, AC-A1 to AC-A10). The amendment covers every open finding in `review-prior-1.md` Round 3: Correctness Bugs 1–3 and Spec Gap 1. Round 1 and Round 2 findings were verified as addressed in Round 3. All original ACs were Met in Round 3 except AC-10, which was Partial because of Spec Gap 1 and is now Bug 4. Steps 1–11 above are implemented at `9e5e1d6` and are not re-planned. Amendment-review nit (Codex, `spec.md:322`): AC-A10's "different session" means a session compatible with the run's provider. Step R2 gets this for free, because `usableSessionId` clears a backend-mismatched slot and returns `null`. AC-A10 needs no extra case.

Worktree state: `HEAD` is `9e5e1d6`. The only uncommitted files are task artifacts. `src/` has no uncommitted work.

- **Exists** (found by search): `checkImplementManifest`, `runImplementPhase`, `enforceImplementChangeGate`, `shouldUseImplementRevision` in `src/orchestrator/phases/implement.ts`. `lintSpecManifestForTasks` and `manifestPreflightMessage` in `src/orchestrator/validation.ts:2092,2103`. `lintSpecManifestForTasks` reads `taskDirFor(taskId)/spec.md`, so it reads the worktree copy once the worktree exists. `usableSessionId` (`src/orchestrator/state.ts:558`), `getStoredSessionId` (`:517`, reads `taskIds[0]`) and `currentLoopReviewRounds` (used by `buildPipelineState`, `src/orchestrator/main.ts:249`). `phaseSessionSlot` in `src/orchestrator/policy.ts` (re-exported). `isEmptyShellCommand` (not exported) in `src/orchestrator/metrics.ts:50`. In `src/task/index.ts`: `runGit` (`:135`), `git()` (`:150`, trims stdout), the accept dirty check (`:893`) and `parsePorcelainPath` (`:1216`, slices 3). The existing `fixture()`, `assertBlocked` and `assertPassed` helpers, and the `manifest pre-flight uses the checked-out task branch with worktree disabled` tests, are in `tests/implement-change-gate.test.ts:17,130,146,511`.
- **Real path:** `runPhase` (`main.ts:4140`) computes `session = usableSessionId(...)` from the **starting** checkout, then calls `runImplementPhase(state, interactive, session, force)`. Inside it, the order today is: `isRevision` from entry `tasks` → revision-only manifest check → review-loop cap → `commitTaskArtifactsToBase` (first call only) → `ensureBranch` (`git checkout` on `worktree: false`, or worktree creation) → non-revision manifest check (`:205`, Bug 1) → `isRerouted`/`wasImplementInProgress`/`reroute_exempt` from entry `tasks` (`:213-244`, Bug 2) → `taskPhase(..., 'in_progress')` → prompt from entry `state` → `backend.run(resumeId)` → gate. Accept: `taskAccept` → `git(['status','--porcelain=v1','-uall'])` → trimmed → `parsePorcelainPath(line)` → `isPipelineOwnedAcceptPath`.
- **Callers:** `runImplementPhase` is called from `main.ts:4157` (unchanged; it still passes `session`) and from tests: `tests/run-task-safety-routing.test.ts:1666` (parity rows pass `'previous-session'` for implement `resume`/`reroute` and store no session, so they must now store it; see R6), `:1704` (hallucination rows store `implementer: 'i'` with a matching backend tag, so they are unchanged, per AC-11), `tests/run-task-safety-providers.test.ts:680` and `tests/run-task-safety-worktrees-pr.test.ts:851,890` (pass `null` and store no session, so they are unaffected), and `tests/implement-change-gate.test.ts:65` (`phase({ resumeId })`, see R6). The accept dirty check has one caller, `taskAccept`. Its error contract is unchanged, except that it no longer refuses a tree whose first line is a tracked task artifact. `isEmptyShellCommand` is called only by `createSessionHealthTally`.
- **Tests that can fail** (red on `9e5e1d6`):
  - AC-A1: a first worktree pass with no `branch` and an uncommitted malformed `spec.md`. Today `commitTaskArtifactsToBase` commits it and `ensureBranch` creates the worktree before `:205` blocks, so the base tip moves and a branch and worktree exist.
  - AC-A2: from that state, the re-run reads the worktree's stale malformed copy and blocks again.
  - AC-A3: the starting branch says pending with no reroute. The entry `tasks` gives `isRerouted=false`, so the first-pass branch diff includes the earlier committed Affected File and the session passes, and the prompt is `promptImplement` rather than a reroute prompt naming `## Amendment Round 2`.
  - AC-A4: the exemption is read from the starting branch, so the member is gated and its match satisfies the gate. The prompt also asks for its amendment.
  - AC-A6: `bash -c -- ''` returns the `--` word as the script, so it counts as non-empty.
  - AC-A7: the first porcelain line ` M tasks/<id>/status.json` is trimmed to `asks/…`, so accept refuses the tree.
  - AC-A10 "task branch records none": today the passed starting-branch id is forwarded, so `resume` appears in argv. (Not a required red-first case, but it fails today.)
- **Predicates:**
  - `sessionId` (snapshot): `null` means fresh. Otherwise it is resumed only under the existing `shouldResume` conditions, re-derived from the snapshot.
  - Manifest results: empty `[]` means no problem. Non-empty without `--force` blocks. Non-empty with `--force` warns and makes the gate skip exactly those task ids.
  - Message dedupe compares the whole `manifestPreflightMessage` string. Two failures with different issue text both print.
  - Porcelain: an empty stdout gives no lines. A line shorter than 3 characters gives `null`, which counts as dirty (unchanged). A first line starting with a space must keep it.
  - `--` handling: skip exactly one `--` immediately after the `-c` cluster. `bash -c --` with no script word counts as empty (missing word → `''`), as `bash -c` alone does today.
- **Scope:** every file below is in the original or the amendment Affected Files. `tests/run-task-safety-routing.test.ts` is in the original table ("Same fixture adjustment where needed"). `tests/task-cli.test.ts` and `src/task/index.ts` are in the amendment table. `main.ts` is not touched (AC-A9).
- **Async/stateful:**
  - **Ordering:** the snapshot is read after `ensureBranch` and before `taskPhase(..., 'in_progress')`, because `wasImplementInProgress` must see the pre-mark state.
  - **Ownership:** `readStatus` resolves the active checkout (worktree copy, or the switched main checkout).
  - **Re-entry:** the dedupe set is module-level, so it is per process, which is per `canon run`.
  - **Stale state:** the block reason re-reads status and manifest after the session (unchanged; the session may edit them).
  - **Cancellation:** if canon is stopped between the entry check and `ensureBranch`, nothing has been written.

### Step R1: Manifest pre-flight at entry, re-checked after branch setup (Bug 1)

File: `src/orchestrator/phases/implement.ts`

1. Add a module-level `const printedManifestMessages = new Set<string>();`. In `checkImplementManifest(taskIds, force)`, `warn(message)` only when `printedManifestMessages.has(message)` is false, then add it. Block and exit as today when `!force`. The return value is unchanged.
2. At the top of `runImplementPhase`, replace `if (isRevision) checkImplementManifest(taskIds, force);` with an unconditional `checkImplementManifest(taskIds, force);`. It must stay before the review-loop cap, `commitTaskArtifactsToBase` and `ensureBranch`, which restores released canon's ordering for first passes. Drop the entry-time `isRevision` const. Pass kind now comes from the snapshot (R2), and the cap check does not use it.
3. After `ensureBranch`, replace `const manifestFailures = isRevision ? [] : checkImplementManifest(taskIds, force);` with an unconditional `const manifestFailures = checkImplementManifest(taskIds, force);`. In worktree mode it reads the same file as the entry check, so the message is identical and deduped. For `worktree: false` after a switch, it reads the task branch's copy. Gate eligibility uses **only** this post-setup result (spec: "a manifest that was malformed at entry but is valid after branch setup is gated").
4. The gate-skipped warning stays in the gated-tasks loop, where it is printed once per task per pass. Only non-revision passes reach it.

AC-A5's reverse case (entry malformed, task branch valid, `--force`): the entry check prints the `--force bypass` message, the post-setup result is `[]`, no gate-skipped warning prints, the task is gated, and a no-change session blocks. AC-11: revision passes still run the entry check, as they do today, plus a post-setup check that is identical in worktree mode and so prints nothing new.

### Step R2: One post-setup status snapshot (Bug 2)

File: `src/orchestrator/phases/implement.ts`

Right after the post-setup manifest check, and before `getActiveCwd`/`taskPhase`, build the snapshot:

```ts
const snapshotTasks: TaskContext[] = tasks.map(t => {
    const status = readStatus(t.taskId);
    const loop = currentLoopReviewRounds(status.phases.code_review);
    return { ...t, status, iterations: loop, iterations_current_loop: loop,
        iterations_total: status.phases.code_review?.iterations_total ?? status.phases.code_review?.iterations ?? 0,
        rerouteCount: status.phases.implement?.reroute_count ?? 0 };
});
const snapshot: PipelineState = { ...state, tasks: snapshotTasks };
const sessionId = usableSessionId(taskIds, phaseSessionSlot('implement')!, roleAssignmentFor(state.provider));
```

Import `currentLoopReviewRounds` and `usableSessionId` from `../state.js`, and `phaseSessionSlot` from `../policy.js`. Mirror `buildPipelineState`'s field derivation, but don't import `main.ts`, because that would create an import cycle. `title` and `specReviewVerdict` are carried over unchanged, since the prompt uses them only for display.

Then derive **everything** below from `snapshot`/`snapshotTasks`/`sessionId`, never from `tasks`/`state`/`resumeId`:
- `isRevision = shouldUseImplementRevision(snapshotTasks)`, `isRerouted`, `wasImplementInProgress`, `phaseLabel`, `isParkResume`, `isResume` (replace `resumeId !== null` with `sessionId !== null`) and `shouldResume`.
- The prompt calls (`promptImplementRevisions`, `promptImplementReroute(snapshot, sessionId !== null, …)`, `promptImplementParkResume`, `promptImplementResume`, `promptImplement`) all take `snapshot`. The reroute heading (`## Amendment Round N`) and the exemption come from `snapshotTasks[i].rerouteCount` and `.status` (`prompts/index.ts:500-524`).
- The gated-tasks loop reads `reroute_exempt` from `snapshotTasks`.
- `backend.run({ tasks: snapshotTasks, resumeId: shouldResume ? sessionId : null, metricsContext.iteration: snapshotTasks[0].iterations_current_loop, … })`.
- `enforceImplementChangeGate({ tasks: snapshotTasks, … })` (it uses `tasks[0].iterations_current_loop` for the escalation).
- The revision block's `autoBlockPhase(..., snapshotTasks[0].iterations_current_loop + 1, …)`.

The `resumeId` parameter stays in the signature (amendment Non-Goal: "The phase may keep receiving a session id from its caller") but is no longer used. Rename it to `_resumeId` if lint flags it as unused, and add a one-line comment that the active checkout's status is authoritative. `primaryStatus`/`worktreeAlreadyCreated` and the review-loop cap stay on the entry state (amendment Non-Goal).

AC-A10: the starting branch records `S1`. If the task branch records none, `usableSessionId` returns `null`, so the run is fresh with no `resume` in argv, and the prompt is the task branch's reroute prompt. If the task branch records `S2` with a `codex` backend tag, `S2` is resumed and `S1` never appears in argv.

### Step R3: `--` after `-c` (Bug 3)

File: `src/orchestrator/metrics.ts`

In `isEmptyShellCommand`, inside the `flags.includes('c')` branch:

```ts
let script = index + 1;
if (words[script] === '--') script++;
return (words[script] ?? '').replace(/["']/g, '').trim() === '';
```

Nothing else changes.

### Step R4: Accept reads untrimmed porcelain (Bug 4)

File: `src/task/index.ts`, accept's dirty check only (`:893`).

Replace `const dirty = git(['status', '--porcelain=v1', '-uall'], { cwd: gitCwd });` with an inline untrimmed read that keeps `git()`'s error contract:

```ts
const statusResult = runGit(['status', '--porcelain=v1', '-uall'], { cwd: gitCwd });
if (statusResult.error) throw new Error(statusResult.error.message);
if (statusResult.status !== 0) throw new Error((statusResult.stderr ?? '').trim() || 'git status --porcelain=v1 -uall failed');
const dirty = statusResult.stdout ?? '';
```

The rest is unchanged. The `filter(line => line.trim() !== '')`, `parsePorcelainPath` and the error text, which prints the untrimmed `line`, all stay as they are. Don't touch `git()`, `parsePorcelainPath` or any other caller (amendment Non-Goals, AC-A9). Note: the per-line filter uses `.trim()` only to test for emptiness, so it doesn't strip anything.

### Step R5: Docs

Files: `docs/pipeline-orchestrator.md`, then `npm run sync-templates` → `templates/docs/pipeline-orchestrator.md`

Only the change-gate paragraph (`docs/pipeline-orchestrator.md:416`): replace "The manifest pre-flight blocks missing or malformed Affected Files before the session unless `--force` is set." Say that implement checks the manifest at phase entry, before it commits the scaffold or sets up the branch, and again on the checkout the agent will use. Either check blocks without `--force`. With `--force`, the gate is skipped, with a warning, for each task whose manifest fails the second check. Don't edit other sections.

### Step R6: Tests

**`tests/implement-change-gate.test.ts`.** Each test below gets its own named test. To prove red, run the new red-first tests (AC-A1, A2, A3, A4, A6 and A7) against `9e5e1d6`'s source: temporarily `git checkout 9e5e1d6 -- <src file>`, run the tests, then restore the file with `git checkout HEAD -- <src file>` plus your edits. An easier route is to keep a copy of your edited file in the scratchpad. Record each failure reason in the handoff. Don't use bare `git stash`.

- **Fixture change** (amendment Affected Files note): `phase({ resumeId })` callers must also store that id. Add a `resumeId` handling in `phase()` that writes `sessions.implementer = resumeId` and `session_backends.implementer = 'codex'` to every member's status before running, unless the test already stored a session. That keeps the existing `resumed …` cases (`:212-300`) resuming.
- **AC-A1** `red-first: a first worktree pass with a malformed manifest blocks before any git side effect`:
  - **Setup:** a new worktree-mode fixture variant with `worktree: true`, **no** `branch` in status and the task scaffold committed on `main`. Then overwrite `spec.md` in the main checkout with a malformed table, uncommitted. Assert `git status --porcelain` shows it as ` M` before the run, and record `main`'s tip.
  - **Run:** `phase()` with no `--force`.
  - **Assert:** exit 2, implement `blocked`, `main`'s tip unchanged, the `spec.md` edit still uncommitted, `git branch --list task/<id>` empty, no worktree directory and no `git worktree list` entry, and an empty agent argv log.
- **AC-A2** `red-first: fixing the spec after an entry block lets a plain re-run start the implementer`: start from AC-A1's state, in the same test or a shared setup function. Restore a valid Affected Files table in the main checkout, then run plain `main()` (no args). Assert one codex call in argv. Have the fake agent edit the Affected File so the run doesn't block on the gate.
- **AC-A3** `red-first: a worktree-disabled reroute judged from the task branch's status blocks a no-change session`:
  - **Starting branch:** `main` (or another branch) has a `status.json` with implement `pending`, no `rerouted`, and `branch: task/<id>` recorded.
  - **Task branch:** its committed copy has `rerouted: true`, `reroute_count: 2`, a spec with `## Amendment` and `## Amendment Round 2` sections, and an earlier commit to the Affected File.
  - **Run:** start on the starting branch and call `phase()`, which builds state from the starting branch.
  - **Assert:** blocked with `/This reroute changed no Affected Files/`, and the prompt contains the reroute marker and `## Amendment Round 2`. `runCodex` passes the prompt as an argv element (`src/orchestrator/agents/codex.ts:76-77`), so it appears in `f.argv()[0].argv`.
- **AC-A4** `red-first: a worktree-disabled bundle reroute takes reroute_exempt from the task branch`: a two-task bundle. Only the task branch's copies mark member B `reroute_exempt: true`, and both copies record the reroute. The session edits only B's Affected File. Assert blocked, and that the prompt lists B as exempt (the `getRerouteExemptInfo` wording) and doesn't ask for B's amendment heading.
- **AC-A10**, two tests on AC-A3's branch split, with the starting branch recording `sessions.implementer = 'start-session'`:
  - (a) Task branch records no session: argv has no `resume`, and the prompt is the reroute prompt.
  - (b) Task branch records `'task-session'` with a `codex` tag: argv resumes `task-session`, and `start-session` doesn't appear.
  - Let the fake agent edit an Affected File in both, so the gate passes.
- **AC-A5**: keep the existing two `manifest pre-flight uses the checked-out task branch …` tests unchanged and passing. Add:
  - **Same-malformed case:** `--force: a manifest malformed at entry and after branch setup prints each warning once`. Make both branches' specs malformed identically. Assert the pre-flight message occurs exactly once in stderr (`match(...)?.length === 1`) and `Change gate skipped for <id>` exactly once.
  - **Reverse case:** `--force: a malformed starting manifest with a valid task-branch manifest is still gated`. The starting branch's spec is malformed and the task branch's is valid. Assert the pre-flight `--force bypass` message is present, `Change gate skipped` is absent, and the no-change session is blocked.
- **AC-A7** `red-first: the printed unforced accept succeeds in a linked worktree with dirty tracked task artifacts`:
  - **Setup:** use `fixture(dir, ids, true)` (linked worktree), a reroute with committed Affected-File changes on the branch, and a session that changes nothing. Make sure the gate's own `status.json` write leaves the only uncommitted paths as tracked files under `tasks/<id>/`.
  - **Before accepting:** assert that `git status --porcelain=v1 -uall` in the worktree has a first line starting with a space (amendment Known Risk), and that the printed accept command has no `--force`.
  - **Accept:** fill in the handoff and run the printed command through `taskCmd` from the worktree, as `checkAcceptHint` does. Assert exit 0 and implement `done`, then `canon run <id> --step` prints `Current phase: code_review`.
  - **Hint registry:** register this title in `tests/recovery-hints.test.ts` `HINT_SITES.covers` for the accept-hint line, next to the existing AC-10 titles. That file is in the original Affected Files.

**`tests/agent-backend.test.ts`.** AC-A6 `red-first: an end-of-options marker after -c is skipped when finding the script`. Use a Codex stream with `bash -c -- ''`, `/bin/zsh -lc -- ""` and `bash -c -- 'npm test'`. Assert `commands=3; empty=2`. Keep the existing AC-13 stream and its expected counts unchanged.

**`tests/task-cli.test.ts`.** AC-A8 `accept still refuses an unstaged tracked source edit on the first porcelain line and shows its full path`:
- **Setup:** a task at implement `done`-ready with an unstaged edit to a tracked `src/example.ts`, the only dirty path. Assert that the first porcelain line starts with ` M `.
- **Assert:** accept without `--force` fails with `/working tree is not clean/`, and the error contains ` M src/example.ts` (the full path).
- **Reuse:** start from the existing dirty-tree test near `:2201`.

**`tests/run-task-safety-routing.test.ts`.** In the parity rows, for `implement` `resume` and `reroute` (`:1622-1628`), set `status.sessions = { implementer: 'previous-session' }` and `status.session_backends = { implementer: 'codex' }` before `writeTaskStatus`. This is needed because implement now resumes only the active checkout's stored session. The argv comparison is unchanged.

Run the full `npm test` after R1–R4. Any other failure caused by the session-from-status rule is fixed the same way, by storing the id the test passes. Don't add a fallback to the passed id.

### Step R7: Build, validate, record

1. Run `npm run build` (commit `dist/orchestrator/run-task.js` and `dist/cli/index.js`), then `npm run sync-templates`, `npm run lint`, `npm run type-check`, `npm test`, `npm run docs-refs-check` and `npm run sync-templates:check`.
2. AC-A9:
   - `git diff --name-only main...HEAD` lists none of `src/orchestrator/main.ts`, `.canon/templates/status.json` or `templates/.canon/templates/status.json`.
   - `git diff main...HEAD -- src/task/index.ts` shows only the R4 hunk.
   - The `types.ts` diff adds no `PhaseEntry` field.
3. Append `## Iteration 4 — addressing reroute round 1` to `handoff.md`, with Changes, AC coverage for AC-A1 to AC-A10, red-first evidence against `9e5e1d6`, Self-Check and Validation Outcomes. Remove or mark resolved the `[spec-gap]` accept Blocker.

### Interpretations recorded (also in `notes.md`)

- **Session selection:** implement resumes only `usableSessionId(...)` read after `ensureBranch`, and ignores the caller's id. A task branch recording a session the starting branch lacks is therefore resumed. The spec allows this: it forbids only resuming a session the active checkout doesn't record.
- **"At most once per run":** a module-level dedupe set, which is per process.
