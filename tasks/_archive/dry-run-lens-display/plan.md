# Plan: dry-run-lens-display — Display configured spec_reviewers and cold_reviewers lenses in --dry-run

> Task: `dry-run-lens-display` | Spec verdict: `approved_with_nits`

## Approach

Extend `printDryRunPlan` in `src/orchestrator/main.ts` to print indented lens sub-lines under `spec_review` and `code_review` while leaving every existing primary phase line untouched. Reuse `agentBackendById` from `./agents/backend.js` and `rolesForTasks(taskIds)` inside `printDryRunPlan` — matching the exact lookup used during live lens dispatch.

**Feasibility check**
- **Exists:** Verified in code — `printDryRunPlan` lives at `src/orchestrator/main.ts:1769-1792`, `rolesForTasks` at `src/orchestrator/main.ts:244-246`, `agentBackendFor` is already imported at `src/orchestrator/main.ts:27`, and `agentBackendById` is exported at `src/orchestrator/agents/backend.ts:73`. `RoleConfig` (`src/lib/pipeline-policy.ts:500`) exposes `spec_reviewers` and `cold_reviewers` as `readonly AgentBackendId[]`.
- **Real path:** `main()` invokes `printDryRunPlan(state)` at `src/orchestrator/main.ts:5163` when `cliArgs.dryRun` is true and exits `0` immediately after. `rolesForTasks(taskIds)` returns `runRoles ?? splitPolicy.resolveBundleRoles(...)`. Live dispatch resolves lens configs through `agentBackendById(id).resolveConfig(...)` (`src/orchestrator/phases/spec-review.ts:198`, `src/orchestrator/phases/code-review.ts:639`), and all three backends' `resolveConfig` implementations (`claude.ts:355`, `codex.ts:325`, `agy.ts:197`) are pure policy/config reads with no subprocess spawns or state mutation.
- **Callers:** Only caller of `printDryRunPlan` is `main()` at `src/orchestrator/main.ts:5163`. Existing primary phase lines (`  - <phase>: <displayName> / <model> / <effort>`) stay unchanged, so existing assertions in `tests/run-task-safety-providers.test.ts:323` and `tests/run-task-codex-config.test.ts` remain valid.
- **Tests that can fail:** Three new/table-driven `--dry-run` assertions in `tests/run-task-safety-providers.test.ts` drive `runReviewLoopMain` with `.canon/config.json` `roles` overrides:
  1. Non-empty `spec_reviewers: ['codex', 'claude']` and `cold_reviewers: ['codex', 'claude']` — asserts the exact `    • spec lens: ...` lines in order directly beneath `- spec_review: ...`, and `    • anchored lens: ...` followed by `    • cold lens: ...` in order directly beneath `- code_review: ...`; fails without the change because no lens lines are printed.
  2. Empty `spec_reviewers: []` — asserts no `spec lens:` line appears; fails if `spec_review` prints a lens line unconditionally.
  3. Empty `cold_reviewers: []` — asserts `    • anchored lens: ...` is present under `- code_review: ...` and no `cold lens:` line appears; fails without the change (missing `anchored lens`) or if a bogus cold line is emitted.
  All three also assert `agent-invocations.log` does not exist.
- **Predicates:**
  - `phase === 'spec_review' && state.tier === 'fast'` — already `continue`s before the `if (role)` block, so fast-tier tasks emit neither `- spec_review:` nor any `spec lens` line.
  - `phase === 'spec_review'` — loops over `roles.spec_reviewers`; when empty (`[]`), zero lines are emitted.
  - `phase === 'code_review'` — always prints `anchored lens` using the already-resolved `backend` and `cfg`, then loops over `roles.cold_reviewers`; when empty (`[]`), only `anchored lens` is emitted.
  - Order of lens sub-lines follows array order in `roles.spec_reviewers` / `roles.cold_reviewers` verbatim.
- **Scope:** Changes touch only `src/orchestrator/main.ts`, `tests/run-task-safety-providers.test.ts`, and rebuilt `dist/orchestrator/run-task.js` — all inside the spec's Affected Files.
- **Async/stateful:** N/A — `printDryRunPlan` is synchronous and read-only.

**Spec-review nit incorporated (AC-5):**
- `git diff --exit-code -- dist/` against `HEAD` cannot be clean during `implement` because the rebuilt `dist/orchestrator/run-task.js` is uncommitted until the orchestrator commits it. Treat AC-5 as: run `npm run build`, list `dist/orchestrator/run-task.js` in the handoff Changes table, and verify a second `npm run build` leaves no further diff in `dist/` (i.e. deterministic rebuild matching what is on disk).

## Ordered Steps

### 1. Import `agentBackendById` and extend `printDryRunPlan` in `src/orchestrator/main.ts`

1. At `src/orchestrator/main.ts:27`, import `agentBackendById` alongside `agentBackendFor`:
   ```ts
   import { agentBackendById, agentBackendFor, type AgentRunResult } from './agents/backend.js';
   ```
2. In `printDryRunPlan(state: PipelineState)` (`src/orchestrator/main.ts:1769-1792`), hoist `const roles = rolesForTasks(taskIds);` before the `for` loop, keep every existing primary line verbatim, and add the indented sub-lines for `spec_review` and `code_review`:
   ```ts
   function printDryRunPlan(state: PipelineState): void {
       const { tasks } = state;
       const taskIds = tasks.map(t => t.taskId);
       const currentPhase = assertSamePhase(taskIds);

       info(`Dry run (${state.tier} tier${state.isBundle ? `, bundle: ${taskIds.join(', ')}` : ''})`);
       if (currentPhase === 'complete') {
           info('No phases remain — tasks are already complete.');
           return;
       }

       console.log('Planned phases:');
       const currentIdx = PHASE_ORDER.indexOf(currentPhase);
       const roles = rolesForTasks(taskIds);
       for (const phase of PHASE_ORDER.slice(currentIdx)) {
           if (phase === 'human_review') continue;
           if (phase === 'spec_review' && state.tier === 'fast') continue;
           const role = splitPolicy.phasePrimaryRole(phase);
           if (role) {
               const backend = agentBackendFor(role, roles);
               const cfg = backend.resolveConfig(phase, tasks);
               console.log(`  - ${phase}: ${backend.displayName} / ${cfg.model} / ${cfg.effort}`);
               if (phase === 'spec_review') {
                   for (const lensId of roles.spec_reviewers) {
                       const lensBackend = agentBackendById(lensId);
                       const lensCfg = lensBackend.resolveConfig(phase, tasks);
                       console.log(`    • spec lens: ${lensBackend.displayName} / ${lensCfg.model} / ${lensCfg.effort}`);
                   }
               } else if (phase === 'code_review') {
                   console.log(`    • anchored lens: ${backend.displayName} / ${cfg.model} / ${cfg.effort}`);
                   for (const lensId of roles.cold_reviewers) {
                       const lensBackend = agentBackendById(lensId);
                       const lensCfg = lensBackend.resolveConfig(phase, tasks);
                       console.log(`    • cold lens: ${lensBackend.displayName} / ${lensCfg.model} / ${lensCfg.effort}`);
                   }
               }
           }
       }
       console.log('  - human_review: no LLM');
   }
   ```
   - Double-check exact indentation and glyph: 4 spaces, bullet `•` (U+2022), single space, `<kind> lens: <displayName> / <model> / <effort>`.
   - Do not modify `exit` behavior, `skipAgentDeps`, or `canon doctor`.

### 2. Add `--dry-run` lens tests in `tests/run-task-safety-providers.test.ts`

Follow the existing test at `tests/run-task-safety-providers.test.ts:314-326` (`Claude dry run resolves all phase configs without requiring Codex`) and the `.canon/config.json` pattern at `tests/run-task-safety-providers.test.ts:850`. Keep the test file fast by using a single table-driven loop (or one compact parameterized test) right after line 326:

- Cases (each runs `runReviewLoopMain(localDir, tasksRoot, bins, 'dry', 3, ['--dry-run'])` on a full-tier fixture starting at `spec_review`, with `fs.mkdirSync(path.join(localDir, '.canon'), { recursive: true })` and writing `.canon/config.json` containing `{ roles: { spec_reviewers, cold_reviewers } }`):
  1. **Populated lenses** (`provider: 'claude'`, `spec_reviewers: ['codex', 'claude']`, `cold_reviewers: ['codex', 'claude']`):
     - Assert exact ordering of consecutive lines beneath `- spec_review: Claude / ...`:
       - `    • spec lens: Codex / <model> / <effort>`
       - `    • spec lens: Claude / <model> / <effort>`
     - Assert exact ordering of consecutive lines beneath `- code_review: Claude / ...`:
       - `    • anchored lens: Claude / <model> / <effort>`
       - `    • cold lens: Codex / <model> / <effort>`
       - `    • cold lens: Claude / <model> / <effort>`
     - Assert literal model/effort values (do not recompute them by calling `resolveConfig` inside the test). Confirm the fixture's `task_size` / `delicate` from `makeReviewLoopStatus` and write the expected literal `<displayName> / <model> / <effort>` strings directly.
     - Note: pass `CODEX_MODEL_MINI: undefined, CODEX_MODEL_FULL: undefined` (or rely on default `'gpt-6-luna'` / `'gpt-6.2-sol'` from `src/orchestrator/policy.ts:96-97` only if env is clean — clearing those env vars prevents ambient env leaks).
  2. **Empty `spec_reviewers`** (`provider: 'claude'`, `spec_reviewers: []`, `cold_reviewers: ['claude']`):
     - Assert `result.stdout` does not match `/spec lens:/`.
     - Assert `anchored lens` and `cold lens: Claude / ...` are present under `code_review`.
  3. **Empty `cold_reviewers`** (`provider: 'claude'`, `spec_reviewers: []`, `cold_reviewers: []`):
     - Assert `    • anchored lens: Claude / <model> / <effort>` appears directly under `- code_review: Claude / ...`.
     - Assert `result.stdout` does not match `/cold lens:/` and does not match `/spec lens:/`.
- For every case, assert `result.status === 0` and `fs.existsSync(path.join(localDir, 'agent-invocations.log')) === false`.
- Keep the existing `Claude dry run resolves all phase configs without requiring Codex` test untouched.

### 3. Rebuild bundle and run validation

1. Run:
   ```bash
   npm run build && npm run type-check && npm run lint && npm test && npm run docs-refs-check
   ```
2. Per the AC-5 nit in `spec-review.md`, confirm:
   - `dist/orchestrator/run-task.js` is the only changed file under `dist/` (check `git status --porcelain -- dist/`).
   - Running `npm run build` a second time produces identical `dist/orchestrator/run-task.js` bytes (no further changes).
   - List `dist/orchestrator/run-task.js` in the handoff Changes table alongside `src/orchestrator/main.ts` and `tests/run-task-safety-providers.test.ts`.
3. Do not edit `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`, or `.agents/skills/canon-pipeline/SKILL.md` (explicitly deferred to QA / Docs Impact per spec Non-Goals).

## Verification Notes

- Primary phase lines (`- spec: ...`, `- spec_review: ...`, `- plan: ...`, `- implement: ...`, `- code_review: ...`, `- qa: ...`, `- human_review: no LLM`) stay byte-for-byte unchanged.
- `tests/run-task-codex-config.test.ts` and `tests/run-task-safety-providers.test.ts:314-326` continue to pass without edits.
- No agent CLI is spawned during `--dry-run`.
