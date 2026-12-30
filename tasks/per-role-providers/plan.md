# Implementation Plan: per-role-providers

> Written by: Claude | Implements: `tasks/per-role-providers/spec.md`

## Approach

Replace the preset-keyed role model with a `RoleConfig` value that every caller reads: the preset table in `src/lib/pipeline-policy.ts` gives the base, the main checkout's `.canon/config.json` `roles` section overrides it key-by-key, and every phase, prompt, CLI check and park reads backend capabilities or role holders from the merged value instead of switching on the preset name. Then generalize `runCodeReviewPhase` to run the anchored lens through `backend.run` on any backend and 0..N cold lenses from `roles.cold_reviewers`, add read-only lens flags, forward failure text and usage limits from every phase, and extend the crashed-review park to `code_review`.

Order: pure policy first (types compile against it), then config loading, then the backend adapters, then prompts and templates, then phases, then `main.ts`, then CLI, then scaffolds, skills and docs, then tests, then build and validation. Each step leaves `npm run type-check` passing where practical; steps 1–3 will break compilation across `src/` until the renames land, so do steps 1–4 as one chunk before running type-check.

### Spec-review nit (incorporated)

The spec reviewer (`approved_with_nits`) read AC-13's "parks with today's `no_session` outcome" as preserving today's behavior: a bookkeeping retry with no stored `reviewer` session launches no agent, writes no `blocked` status, adds no escalation, and stops with exit 2 through `stopIncompletePhase` (`src/orchestrator/main.ts:4615`). This plan follows that reading (Step 18c): only the non-zero foreman exit and the non-zero retry exit get the durable park and the `reviewer` session clear. The `no_session` test asserts exit 2, `code_review` not `blocked`, no escalation and no agent launch.

### Feasibility check

- **Exists.** Every symbol the spec names exists today: `CodexPhase`/`AgyPhase`/`codexMatrix`/`AGY_CELLS`/`agyResolvableModels`/`RoleAssignment`/`roleAssignmentFor`/`MIXED_ROLE_ASSIGNMENT`/`RUNS_COLD_LENS`/`providerRunsColdLens`/`CODE_REVIEW_COLD_BACKENDS` (`src/lib/pipeline-policy.ts`); `requireCodexSection`/`resolveTaskProvider`/`resolveBundleProvider` (`src/orchestrator/policy.ts`); `parseDocsFreshnessConfig` (`src/orchestrator/docs-freshness.ts`); `RETRY_COMMIT_LINE` (`main.ts:4341`), `shouldParkCrashedReview` (`main.ts:4346`), `runRetryForPhase` (`main.ts:4359`), `recoverPhaseForTask` (`main.ts:4443`), `RETAINS_FAILED_SESSION_ON_PARK` (`main.ts:4497`), `parkAgentSessionFailure` (`main.ts:4528`), `stopIncompletePhase` (`main.ts:4615`), `checkAndRoute` (`main.ts:4624`); `clearSessionPair`/`storeSessionId`/`autoBlockPhase` (`state.ts:489/506/531`); `RESUMES_PARKED_IMPLEMENT` (`implement.ts:23`), `RESUMED_REVIEW_IS_RE_REVIEW` (`spec-review.ts:18`); `IMPLEMENTATION_STARTUP` (`helpers.ts:34`); `TOOL_EXAMPLES`/`RESUME_DROPS_REROUTE_STARTUP`/`COLD_LENS_VIEW`/`PINS_REVIEW_ROUND` (`prompts/index.ts`); `runValidatedLens`/`oversizedPromptError` (`code-review.ts`); `usageLimitError` (`errors.ts`); `METRICS_SKELETON` (`metrics.ts`); `hardDeps`/`checkDeps` (`src/cli/deps.ts`); `checkAgyModels`/`agentBackendsEveryProviderNeeds`/`shouldCheckClaudeConfig` (`doctor.ts`). The spec's `phasePrimaryRole` is exported as `splitPolicy.phasePrimaryRole` (used at `main.ts:4367`).
- **Real path.** `runCodeReviewPhase` today calls `backend.coldReview` for the anchored lens and distinguishes it only by `metricAgent === 'claude:code-review-anchored'`; the Codex/agy `coldReview` implementations ignore the prompt (`codex exec review --base`; agy needs `range`), so the anchored lens must move to `backend.run`. `runAgy` returns `capturedStderr` from `streamProcess` but drops it, so the agy `failureMessage` is a new derivation, not a pass-through. A Claude foreman never reaches `checkAndRoute`'s crash branch (`runClaude` throws `AgentSessionError` on a non-zero exit) and `EXIT_STATUS_TRACKING.claude` is `null`, so the widened park only changes Codex/agy behavior.
- **Callers.** `roleAssignmentFor`/`RoleAssignment`/`MIXED_ROLE_ASSIGNMENT` are used in `main.ts` (`assignmentForTasks`), `state.ts` (`storedSessionBackend`, `clearMismatchedSessions`, `usableSessionId`), `task/index.ts:1480`, all five phase files, `backend.ts`, `deps.ts`, `doctor.ts`, and tests listed in AC-2. `checkDeps` is also called by `src/cli/commands/init.ts` with no arguments, so new parameters must be optional (init.ts is outside Affected Files and must stay unchanged). `retryAgentForPhase` (exported, `main.ts:4352`) is called by `tests/run-task-reroute-preflight.test.ts` (outside Affected Files): widen its return union only; do not change its parameters. `runCodex` is called positionally by `tests/agent-prompt-argv.test.ts` (outside Affected Files): add new parameters only at the end, optional. `tests/claude-subagent-metrics.test.ts` (outside Affected Files) expects metric rows `claude:code-review-anchored` and `claude:code-review-cold`; the Claude anchored lens must keep emitting exactly that agent string. `src/cli/commands/completion.ts` derives provider values from `TASK_SET_FIELD_VALUES` and needs no edit. `src/orchestrator/review-archive.ts` needs no edit.
- **Tests that can fail.** Tests pinning `Accepted values: mixed, claude, gemini` (`tests/task-cli.test.ts` ~L3262/3281, `tests/run-task-safety-providers.test.ts` ~L156, `tests/cli.test.ts` ~L4617/4642/4651, `tests/pipeline-policy.test.ts` ~L681 which also expects `Codex-only mode is not supported yet`) all change. `tests/run-task-safety-base-drift.test.ts` ~L1001 asserts `shouldParkCrashedReview('code_review', 1) === false` (AC-13 flips it). `tests/run-task-safety-routing.test.ts` ~L1771 expects the mixed "commit if needed" line. `tests/run-task-code-review.test.ts` `makeDeps` (~L268–335) routes the anchored lens through the reviewer fake's `coldReview` keyed on `metricAgent`; it must route through `run` with `headlessMode: 'lens'`. `tests/run-task-codex-config.test.ts` ~L84–147 loops over providers. `tests/completion.test.ts` L35 and `tests/completion.golden.json` list three providers. `tests/run-task-prompts.golden.json` regenerates. Red-first targets: the AC-13 park tests fail on today's code because `shouldParkCrashedReview('code_review', …)` is false and evidence recovery advances from round 1's verdict.
- **Predicates.** The `codex` section predicate stays `!runBackends || runBackends.includes('codex') || !runBackends.includes('agy')`, now computed from `requiredAgentBackends(runRoles)`. Checked against the spec table: `claude` → {claude} → validates; `mixed` → validates; `codex` → validates; `agy-codex` → includes codex → validates; `agy` → {agy} → skips; `gemini` → {claude, agy} → skips (unchanged). `pinsReviewRound(roles) = roles.reviewer === 'agy' || roles.cold_reviewers.includes('agy')`: `gemini` → true (unchanged), `mixed`/`claude` → false (unchanged), `agy`/`agy-codex` → true. `agyReachablePhases(roles)`: `gemini` holds `spec_reviewer`+`implementer`+cold agy → {spec_review, implement, code_review} → today's three IDs (verified by reading `AGY_CELLS`: helium-medium, helium-high, 4-neon-high); `agy-codex` adds spec/plan/qa/code_review via author/reviewer/qa → adds `gemini-4-neon-medium` (spec/plan M/L strong medium).
- **Scope.** Every file this plan edits is in the spec's Affected Files table. Files that must stay unchanged: `src/cli/commands/init.ts`, `src/cli/commands/completion.ts`, `src/orchestrator/review-archive.ts`, `src/orchestrator/git.ts` (the pinned-head guard uses the phase's existing `deps.resolveCommit`), `tests/agent-prompt-argv.test.ts`, `tests/claude-subagent-metrics.test.ts`, `tests/run-task-reroute-preflight.test.ts`. One plan decision needs a field the spec does not list: an optional `recovery` string on `AgentSessionError` (`errors.ts`, in scope) so the pinned-head park does not print the "Fix the cause (…crash causes…)" text; see Step 17. `docs/patterns.md`'s main-checkout config-section list (add `roles`) is left for QA per the spec's Docs Impact; the implementer edits only its crash-guard section.
- **Async/stateful.** The lenses run in parallel under `Promise.allSettled`; the pinned-head guard must run after `allSettled` returns and before the first artifact write. The crashed-foreman session clear must run after the main loop's `storeSessionId` (`main.ts` main loop: `runPhase` → `storeSessionId` → `checkAndRoute`), so doing it inside `checkAndRoute` is correct; doing it inside `runCodeReviewPhase` would be undone by `storeSessionId`. Roles are resolved once per process at startup (`runRoles`, next to `runProvider`) so a mid-run edit of `.canon/config.json` cannot change backends between phases of one run; the next `canon run` picks up the edit (the spec's "live" means "read from the main checkout at run start, never stored in `status.json`").

### Decisions recorded for an unattended run

1. **Roles are read at each run's startup, not stored.** `runRoles` is pinned once per process, mirroring today's `runProvider` pin documented in `docs/pipeline-orchestrator.md` §Provider Selection. Recorded in notes.md.
2. **`promptCodeReview` signature.** Parameter 4 (`coldFindings`) becomes `coldLenses: readonly ColdLensInput[] | null` and parameter 10 (`coldClaudeFindings`) is removed; the 8 or so positional call sites in tests update. Recorded in notes.md.
3. **`code-review-cold.md` stays Claude-only.** Only the Claude cold lens renders it, so its "cold-Claude" wording becomes `{{coldLabel}}` bound to the Claude label; output is unchanged.
4. **Pinned-head park uses `AgentSessionError` with an explicit `recovery` text** so it goes through `withAgentSessionPark` (auto-block, exit 2) without new park plumbing.
5. **AC-13 main-loop tests live in `tests/run-task-safety-base-drift.test.ts`**, which already has `writeReviewLoopFixture`/`runReviewLoopMain`/`setupInvocationLoggingCliTools`.

## Steps

### Step 1: Policy matrices, presets and `RoleConfig` (pure)

Files: `src/lib/pipeline-policy.ts`

1. Widen `CodexPhase` and `AgyPhase` to `'spec' | 'spec_review' | 'plan' | 'implement' | 'code_review' | 'qa'`.
2. `codexMatrix(config)`: add rows. Use the same size keys as the `CLAUDE_CELLS` rows:
   - `spec`, `plan`: XS/S `{ model: codexModelMini, effort: 'medium' }`; M/L `{ model: codexModelFull, effort: 'medium' }`; XL (and delicate, which resolves to the XL column today) `{ model: codexModelFull, effort: 'high' }`.
   - `qa`: every size `{ model: codexModelMini, effort: 'medium' }`.
   - Existing rows unchanged.
3. `AGY_CELLS`: add `spec`/`plan` rows XS/S `light`/`medium`, M/L `strong`/`medium`, XL `strong`/`high`; `qa` row `light`/`medium` for all sizes. Existing rows unchanged.
4. `agyResolvableModels(config, phases: readonly AgyPhase[])`: iterate only the given phases' rows (dedupe IDs, keep today's output order for the `gemini` set). Add:
   ```ts
   export function agyReachablePhases(roles: RoleConfig): AgyPhase[] {
       const phases = ALL_PHASES.filter(p => {
           const role = PHASE_PRIMARY_ROLE[p];
           return role !== null && roles[role] === 'agy';
       });
       if (roles.cold_reviewers.includes('agy') && !phases.includes('code_review')) phases.push('code_review');
       return phases;
   }
   ```
   (Use the existing phase list constant; if none is exported, list the six phases literally.)
5. Roles:
   ```ts
   export type PrimaryAgentRole = Exclude<AgentRole, 'cold_reviewer'>;
   export const PRIMARY_AGENT_ROLES: readonly PrimaryAgentRole[] = ['author', 'spec_reviewer', 'implementer', 'reviewer', 'qa'];
   export type RoleConfig = Readonly<Record<PrimaryAgentRole, AgentBackendId>> & { readonly cold_reviewers: readonly AgentBackendId[] };
   export type RolesOverride = Partial<Record<PrimaryAgentRole, AgentBackendId>> & { readonly cold_reviewers?: readonly AgentBackendId[] };
   ```
   Replace `MIXED_ROLE_ASSIGNMENT` with `MIXED_ROLE_CONFIG` (today's mixed mapping plus `cold_reviewers: ['claude', 'codex']`). Replace `ROLE_ASSIGNMENTS`, `RUNS_COLD_LENS`, `CODE_REVIEW_COLD_BACKENDS` with one table, the only `Record<Provider, …>` left in `src/`:
   ```ts
   const ROLE_CONFIGS: Readonly<Record<Provider, RoleConfig>> = {
       mixed: MIXED_ROLE_CONFIG,
       claude: { author: 'claude', spec_reviewer: 'claude', implementer: 'claude', reviewer: 'claude', qa: 'claude', cold_reviewers: ['claude'] },
       gemini: { /* today's gemini mapping */, cold_reviewers: ['claude', 'agy'] },
       codex: { all five 'codex', cold_reviewers: ['codex'] },
       agy: { all five 'agy', cold_reviewers: ['agy'] },
       'agy-codex': { author: 'agy', spec_reviewer: 'codex', implementer: 'codex', reviewer: 'agy', qa: 'agy', cold_reviewers: ['codex'] },
   };
   export function roleConfigFor(provider: Provider): RoleConfig { return ROLE_CONFIGS[provider]; }
   export function mergeRoleOverrides(base: RoleConfig, overrides: RolesOverride | null): RoleConfig { /* key-by-key; cold_reviewers replaced wholesale when present */ }
   ```
   Copy today's gemini/claude mappings from `ROLE_ASSIGNMENTS` exactly.
6. `PROVIDERS = ['mixed', 'claude', 'gemini', 'codex', 'agy', 'agy-codex'] as const`. `parseProvider`: drop the `Codex-only mode is not supported yet.` suffix; keep the `Invalid provider '…'. Accepted values: …` shape (now six values).
7. `roleBackendId(role: PrimaryAgentRole, roles: RoleConfig)`; `requiredAgentBackends(roles)` = dedupe of the five primary holders then `cold_reviewers`, in a stable order (primary roles in `PRIMARY_AGENT_ROLES` order, then cold reviewers in config order).
8. Remove `RoleAssignment`, `roleAssignmentFor`, `MIXED_ROLE_ASSIGNMENT`, `AGENT_ROLES` (if only used for the assignment), `RUNS_COLD_LENS`, `providerRunsColdLens`, `CODE_REVIEW_COLD_BACKENDS`, `codeReviewColdBackends`. Keep `AgentRole` with `'cold_reviewer'`. Keep the file I/O-free.

### Step 2: `roles` config parsing and resolution

Files: `src/orchestrator/docs-freshness.ts`, `src/orchestrator/policy.ts`

1. `docs-freshness.ts`: add `'roles'` to the known top-level keys list. Add `parseRolesSection(raw: unknown): { roles: RolesOverride | null; unknownKeys: string[] }` and `loadRolesSection(root)` following `parseCodexSection`/`loadCodexSection` exactly (ENOENT or missing section → `null`; invalid JSON handled as the codex loader does). Errors use an `invalidRoles(problem)` helper with the codex message shape:
   `` `.canon/config.json` in the main checkout has an invalid "roles" section: ${problem} Fix that key in the main checkout's .canon/config.json, then re-run. ``
   Problems (name key, received value, allowed values):
   - non-object section: `"roles" must be an object, received ${JSON.stringify(value)}.`
   - bad primary role: `roles.${key} must be one of claude, codex, agy; received ${JSON.stringify(value)}.`
   - `cold_reviewers` not an array: `roles.cold_reviewers must be an array of claude, codex, agy; received …`
   - bad entry: `roles.cold_reviewers[${i}] must be one of claude, codex, agy; received …`
   - duplicate: `roles.cold_reviewers lists ${JSON.stringify(id)} more than once; received ${JSON.stringify(arr)}. Allowed values: claude, codex, agy, each at most once.`
   - `[]` accepted. Unknown keys inside `roles` returned as `roles.<key>` for `formatUnknownKeysWarning`.
2. `policy.ts`: re-export `RoleConfig`, `RolesOverride`, `PrimaryAgentRole`, `roleConfigFor`, `MIXED_ROLE_CONFIG`, `requiredAgentBackends`, `agyReachablePhases`. Add:
   ```ts
   export function requireRolesSection(root = REPO_ROOT): RolesOverride | null // die() on error, warn unknown keys once (same warn-once flag pattern as requireCodexSection)
   export function resolveTaskRoles(status: StatusJson, root = REPO_ROOT): RoleConfig // mergeRoleOverrides(roleConfigFor(resolveTaskProvider(status)), loadRoles(root))
   export function resolveBundleRoles(statuses: StatusJson[], root = REPO_ROOT): RoleConfig // resolveBundleProvider (throws on mixed presets) then merge
   export function rolesOf(state: Pick<PipelineState, 'provider' | 'roles'>): RoleConfig // state.roles ?? roleConfigFor(state.provider)
   ```
   `resolveTaskRoles`/`resolveBundleRoles` throw (not `die`) on an invalid section so non-orchestrator callers (`task/index.ts`, `deps.ts`, `doctor.ts`) can report it their own way; startup calls `requireRolesSection` first, so the orchestrator path never reaches the throw with a bad section. Remove the `providerRunsColdLens`/`codeReviewColdBackends`/`roleAssignmentFor` re-exports.

### Step 3: Types, state, metrics, backend interface, errors

Files: `src/orchestrator/types.ts`, `src/orchestrator/state.ts`, `src/orchestrator/metrics.ts`, `src/orchestrator/agents/backend.ts`, `src/orchestrator/agents/errors.ts`

1. `types.ts`: `PipelineState.roles?: RoleConfig`; `PhaseRunResult` adds `usageLimit?: boolean`; `MetricEntry.agent: AgentBackendId | \`${AgentBackendId}:${string}\``.
2. `state.ts`: `storedSessionBackend` falls back to `MIXED_ROLE_CONFIG[slot]`; `clearMismatchedSessions(status, roles: RoleConfig)`; `usableSessionId(taskIds, slot, roles: RoleConfig)`. Behavior unchanged.
3. `metrics.ts`: `METRICS_SKELETON` comment says orchestrator-run lens rows are tagged `<backend>:code-review-anchored` / `<backend>:code-review-cold` (for example `claude:code-review-cold`, `codex:code-review-anchored`).
4. `backend.ts`: `AgentRunRequest.metricAgent?: \`${AgentBackendId}:${string}\``; widen `ColdReviewRequest.metricAgent` the same way; `agentBackendFor(role: PrimaryAgentRole, roles: RoleConfig)`. Add a measuring helper so code review does not need a new interface method (adding one would break every test fake):
   ```ts
   export function promptArgFor(id: AgentBackendId, prompt: string, opts: { interactive: boolean; resumeId: string | null; wrapForResume?: boolean; headlessMode?: 'lens' }): string {
       if (id === 'claude') return claudePromptArg(prompt, opts);
       if (id === 'codex') return codexPromptArg(prompt, opts);
       return agyPromptArg(prompt, opts);
   }
   ```
5. `errors.ts`: `usageLimitError(phase: 'spec' | 'spec_review' | 'plan' | 'implement' | 'code_review' | 'qa', …)`; keep agent `'codex'` and the reason text shape. Add optional `recovery?: string` to `AgentSessionError` (constructor option and readonly field), used by Step 17.

### Step 4: Rename callers

Files: `src/orchestrator/main.ts` (rename only here; behavior in Steps 16–18), `src/task/index.ts`, phase files (rename only here)

Replace every `roleAssignmentFor(state.provider)` with `rolesOf(state)` in phases and every `assignmentForTasks` with `rolesForTasks` (Step 16). In `src/task/index.ts`: `REDIRECT_MESSAGES.session_backends` builds the preset list with `` `<${PROVIDERS.join('|')}>` ``; `case 'provider'`: `clearMismatchedSessions(status, resolveTaskRoles({ ...status, provider }, resolveProjectRoot()))` then set `status.provider`. If `resolveTaskRoles` throws on a bad `roles` section, let the error surface as the command's error (the user must fix config before switching). Run `npm run type-check` after Steps 1–4.

### Step 5: Claude adapter

Files: `src/orchestrator/agents/claude.ts`

1. In the headless argv builder, when `options.headlessMode === 'lens'`, append `'--disallowedTools', 'Edit,Write,NotebookEdit'` immediately after `'--verbose'` (one token so the variadic flag does not swallow later args; keep it before `--add-dir cwd`/`--resume` only if those are positional-safe; putting it right after `--verbose` and before the other `--add-dir` is fine because both are flags).
2. `claudeBackend.run` passes `metricAgent: request.metricAgent` through to `runClaude`'s existing `options.metricAgent`.
3. `claudeBackend.coldReview` unchanged (still defaults to `claude:code-review-cold`). Its `resolveConfig` already covers every phase.

### Step 6: Codex adapter

Files: `src/orchestrator/agents/codex.ts`

1. Export `codexPromptArg(prompt, { interactive, resumeId, wrapForResume = true, headlessMode })` that reproduces today's inline logic exactly (`makePromptArgSafe`, `toResumePrompt` when resuming and wrapping, interactive passthrough, `${headlessMode === 'lens' ? LENS_HEADLESS : CODEX_HEADLESS}\n\n${rendered}` for headless). `runCodex` calls it, so `tests/agent-prompt-argv.test.ts` stays green without edits.
2. `runCodex(…, headlessMode?, metricAgent?)`: append `metricAgent` as a new trailing optional parameter; the metric row uses `metricAgent ?? 'codex'`. Lens sandbox: fresh `--sandbox`, `headlessMode === 'lens' ? 'read-only' : 'workspace-write'`; resume `-c`, `` `sandbox_mode="${lens ? 'read-only' : 'workspace-write'}"` ``. Interactive and non-lens headless argv unchanged.
3. `runColdCodexReview`: argv becomes `['exec', 'review', '--json', '-c', `model_reasoning_effort=${effort}`, '-c', 'sandbox_mode="read-only"', '--base', baseBranch, '-m', model]`. Honor `metricAgent` from the request (default `'codex'`, today's value — check what today's cold row records and keep it as the default).
4. `codexBackend.resolveConfig`: accept all six phases. `codexBackend.run` passes `request.headlessMode` and `request.metricAgent`.

### Step 7: agy adapter

Files: `src/orchestrator/agents/agy.ts`

1. Export `agyPromptArg(prompt, { interactive, resumeId, wrapForResume = true, headlessMode })` reproducing today's rendering (`makePromptArgSafe`, resume wrapping, `${lens ? LENS_HEADLESS : CODEX_HEADLESS}\n\n${rendered}`); `runAgy` calls it.
2. Add a failure-message helper:
   ```ts
   const AGY_FAILURE_MAX = 500;
   export function agyFailureMessage(stderr: string, fallback: string): string {
       const text = stderr.replace(/\s+/g, ' ').trim();
       if (!text) return fallback;
       return text.length > AGY_FAILURE_MAX ? `…${text.slice(-(AGY_FAILURE_MAX - 1))}` : text;
   }
   ```
   In `runAgy`: non-zero exit → `failureMessage = agyFailureMessage(result.capturedStderr ?? '', \`agy exited with status ${exitCode}\`)`; exit 0 without a `SUCCESS` result (today forced to `exitCode = 1`) → fallback `` `agy exited 0 without a SUCCESS result (${sawResult ? `status ${resultStatus}` : 'no result event'})` ``; success → no `failureMessage`. Spawn/stall/signal still throw `AgentSessionError`.
3. `runColdAgyReview`: on failure return `failureMessage` built the same way (stderr tail, else the status/result fallback, or an "empty response" message when exit 0/SUCCESS but no findings text, matching where it returns `success: false` today).
4. `runAgy` options gain `metricAgent?`; the metric row uses `metricAgent ?? 'agy'`. `agyBackend.run` passes `request.metricAgent` and `request.headlessMode`. `agyBackend.coldReview` passes `request.metricAgent` and forwards `failureMessage`.
5. `agyBackend.resolveConfig`: accept all six phases (resolve via `resolveAgyCell`).

### Step 8: Prompt helpers

Files: `src/orchestrator/prompts/helpers.ts`

Delete `IMPLEMENTATION_STARTUP`; `implementationStartup(roles: RoleConfig) = roles.implementer === 'codex' ? CODEX_STARTUP : CLAUDE_IMPLEMENTER_STARTUP`. Byte-identical for mixed/claude/gemini.

### Step 9: Prompt view and cross-review rule

Files: `src/orchestrator/prompts/index.ts`

1. Delete `TOOL_EXAMPLES`, `RESUME_DROPS_REROUTE_STARTUP`, `COLD_LENS_VIEW`, `CODEX_COLD_LENS`, `PINS_REVIEW_ROUND`. Add:
   ```ts
   export function pinsReviewRound(roles: RoleConfig): boolean { return roles.reviewer === 'agy' || roles.cold_reviewers.includes('agy'); }
   function toolExamples(roles: RoleConfig): string {
       const names = [...new Set(requiredAgentBackends(roles).map(id => BACKEND_DISPLAY_NAMES[id]))];
       return `${names.join(', ')}, canon, an LLM`;
   }
   ```
   Check the order against today's strings: mixed → `Claude, Codex, canon, an LLM`; claude → `Claude, canon, an LLM`; gemini → `Claude, Gemini, canon, an LLM`. `requiredAgentBackends` ordering from Step 1.7 gives mixed {claude(author), codex(spec_reviewer)} and gemini {claude(author), agy(spec_reviewer)}; verify with a unit assertion in Step 22.
2. Cross-review rule rendered in TypeScript and injected unescaped as `{{{crossReviewRule}}}`:
   ```ts
   export function crossReviewRule(roles: RoleConfig): string {
       const n = (id: AgentBackendId) => BACKEND_DISPLAY_NAMES[id];
       const { author: a, spec_reviewer: sr, implementer: i, reviewer: r } = roles;
       const tail = 'Reviewers use independent sessions; cold code-review lenses remain spec-blind.';
       if (a === sr && sr === i && i === r) {
           return `**Cross-review rule**: Separate ${n(a)} sessions write specs, review specs, implement code and review code. ${tail}`;
       }
       const spec = a === sr ? `Separate ${n(a)} sessions write specs and review specs.` : `${n(a)} writes specs → ${n(sr)} reviews specs.`;
       const code = i === r ? `Separate ${n(i)} sessions implement code and review code.` : `${n(i)} writes code → ${n(r)} reviews code.`;
       const sameBoundary = a === sr || i === r;
       return `**Cross-review rule**: No agent reviews its own output. ${spec} ${code}${sameBoundary ? ` ${tail}` : ''}`;
   }
   ```
   For mixed (`Claude → Codex`, `Codex → Claude`) and gemini (`Claude → Gemini`, `Gemini → Claude`) this equals today's cross branch byte for byte; for claude it equals today's same-family branch. Confirm by diffing the golden before/after (they must not change for those entries).
3. `roleView(state)` → `{ author, specReviewer, implementer, reviewer, toolExamples, crossReviewRule }` (display names via `rolesOf(state)`); drop `crossFamily`. Spec-review prompts use `implementationStartup(rolesOf(state))`. The reroute line that used `RESUME_DROPS_REROUTE_STARTUP` uses `rolesOf(state).implementer !== 'claude'`.
4. Foreman cold lenses:
   ```ts
   export interface ColdLensInput { backend: AgentBackendId; findings?: string; path?: string; range?: string }
   const COLD_LABEL: Record<AgentBackendId, string> = { claude: 'cold-Claude', codex: 'cold-Codex', agy: 'cold-Gemini' };
   ```
   (Keyed on backend, not preset, so it does not violate AC-5.) Each rendered lens view: `{ label: COLD_LABEL[b], heading: 'Cold-' + displayName, name: displayName, file: \`review-cold-${b}.md\`, findings, path, range, hasFindings, isClaude: b === 'claude' }`.
5. `promptCodeReview(state, baseBranch?, scopedDiff = null, coldLenses: readonly ColdLensInput[] | null = null, scopeInfo = null, outOfScopeFiles = [], pin = null, carryTestGaps = false, anchoredFindings = null, lensEvidence = 'inline')`: when `coldLenses` is `null`, derive `rolesOf(state).cold_reviewers.map(backend => ({ backend }))`. Guard: `if (pinsReviewRound(roles) && !pin) throw new Error('code_review prompts need the pinned head SHA when the round is pinned')`. View adds `hasColdLenses`, `coldLenses` (rendered list, config order), `hasColdClaudeLens`, `coldArchiveIsRecord: roles.cold_reviewers.includes('codex')`, `reviewer` display name, `anchoredPath`, and the agreement wording inputs. Remove `coldClaudeFindings`, `externalColdPath`, `coldLabel`/`coldHeading`/`coldName`/`coldFile` scalars.
6. `promptAnchoredReview`/`promptColdReviewClaude`/`promptColdReviewAgy`: unchanged signatures; `promptColdReviewClaude` passes `coldLabel: 'cold-Claude'` for the template variable.
7. `promptQa` uses `toolExamples(rolesOf(state))`.

### Step 10: Prompt templates

Files: `src/orchestrator/prompts/templates/{spec-review.md, spec-review-reroute.md, implement.md, implement-revisions.md, code-review-cold.md, code-review-foreman.md}`

1. `spec-review.md` L45 and `spec-review-reroute.md` L20: replace both `{{#crossFamily}}…{{/crossFamily}}{{^crossFamily}}…{{/crossFamily}}` blocks with `{{{crossReviewRule}}}`. `spec-review.md` L9 "The human grilled Claude" → "The human grilled {{author}}"; L26 "dependencies Claude missed" → "dependencies {{author}} missed".
2. `implement.md` L18 "Claude will evaluate…" → "{{reviewer}} will evaluate…". `implement-revisions.md` L16 "the reviewer (Claude)" → "the reviewer ({{reviewer}})"; L28 "before any Claude review ran" → "before any code review ran" (check the golden: this one changes for every preset; accepted, it is prose the spec asks to de-Claude). Make sure the implement prompts' views carry `reviewer` (add to the view if `roleView` is not already spread there).
3. `code-review-cold.md` L1 "You are the cold-Claude code-review lens." → "You are the {{coldLabel}} code-review lens."
4. `code-review-foreman.md`: generalize every lens reference.
   - L9: "ran the anchored lens{{#hasColdLenses}} and the {{#coldLenses}}{{label}}{{^last}}, {{/last}}{{/coldLenses}} lens(es){{/hasColdLenses}}" — prefer computing a `coldLensList` string in TS (`cold-Claude and cold-Codex`, `cold-Claude, cold-Gemini`) to avoid Mustache list punctuation; render "ran the anchored and cold-Claude lenses and the cold-Codex lens" byte-identically for mixed by building the sentence in TS (`lensRanSentence`) when the generic form would drift. Goal: mixed/claude/gemini foreman goldens unchanged wherever the content is the same; where wording must change, change it once and assert the distinguishing text per config.
   - L58–71 range lines and L73–101 inline/by_path sections: one `{{#coldLenses}}` loop emitting, per lens, the heading (`### {{heading}} findings`), its findings or path, and its range line when present; the anchored section stays separate. The by_path marker sentence keeps "the Cold-Claude return has a COLD_FINDINGS: marker" only inside `{{#hasColdClaudeLens}}`.
   - L130 "Use the three lens inputs"/"Use both Claude lens inputs": render from the lens count (`lensCountPhrase`: "Use the anchored lens input" / "Use both lens inputs" / "Use the three lens inputs" / "Use the four lens inputs").
   - L132 "The orchestrator has checked the Claude lenses' structured returns." → "The orchestrator has checked the anchored{{#hasColdClaudeLens}} and cold-Claude{{/hasColdClaudeLens}} lens returns." (marker validation runs on the anchored lens for every backend and on the Claude cold lens).
   - L134 cross-model agreement: only inside `{{#hasColdLenses}}`, naming lenses generically.
   - L136/L194 dismissal labels: list the configured labels (`{{coldLabelList}}`); "{{coldName}} P-levels are claims" → per lens, or "Cold-lens severity levels are claims".
   - L189 record line: `{{#coldArchiveIsRecord}}`/`{{^coldArchiveIsRecord}}` unchanged in meaning (now keyed on codex in cold_reviewers).
   - Any "Claude" naming the foreman itself → `{{reviewer}}`.
   Keep the template working with `coldLenses: []` (anchored-only: no cold section, no agreement sentence, no dismissed-cold-findings instruction).

### Step 11: spec, plan, qa phases

Files: `src/orchestrator/phases/spec.ts`, `src/orchestrator/phases/plan.ts`, `src/orchestrator/phases/qa.ts`

1. Backend via `agentBackendFor(role, rolesOf(state))`. Logs: `` `Phase: spec (${backend.displayName} revises specs after review feedback)` ``, `` `Phase: spec (${backend.displayName} writes ${label}…)` ``, `` `Phase: plan (${backend.displayName} writes plan…)` ``, `` `Phase: qa (${backend.displayName} writes QA…)` `` (identical text for Claude).
2. After `backend.run` and before the template-unfilled / done.md salvage checks:
   ```ts
   if (result.usageLimit && result.failureMessage && !taskIds.every(id => getPhaseStatus(readStatus(id), phase) === 'done')) {
       throw usageLimitError(phase, result.failureMessage, result.sessionId ?? resumeId ?? null);
   }
   ```
   Use whatever status reader the file already imports. Return `{ agent, sessionId, exitCode, failureMessage: result.failureMessage, usageLimit: result.usageLimit }`.

### Step 12: spec_review and implement phases

Files: `src/orchestrator/phases/spec-review.ts`, `src/orchestrator/phases/implement.ts`

1. `spec-review.ts`: delete `RESUMED_REVIEW_IS_RE_REVIEW`; use `backend.id !== 'claude'`. Backend from `rolesOf(state)`. Return `usageLimit` too.
2. `implement.ts`: delete `RESUMES_PARKED_IMPLEMENT`; use `backend.id === 'claude'` at the L423 site; backend at L410 from `snapshot.roles ?? roleConfigFor(snapshot.provider)` (use `rolesOf`). Return `usageLimit` too.

### Step 13: Code review — anchored lens via `backend.run`

Files: `src/orchestrator/phases/code-review.ts`

1. `oversizedPromptError(label, bytes, taskIds, agent: AgentBackendId)`; every caller passes the invoking backend.
2. Replace `runValidatedLens` with a backend-neutral version:
   ```ts
   type LensAttempt = { exitCode: number | null; text: string; failureMessage?: string; usageLimit?: boolean; sessionId?: string | null };
   async function runValidatedLens(label: string, agent: AgentBackendId, taskIds: string[], invoke: () => Promise<LensAttempt>, validate: (text: string) => boolean): Promise<string> {
       for (let attempt = 1; attempt <= 2; attempt += 1) {
           const r = await invoke();
           if (r.usageLimit && r.failureMessage) throw new AgentSessionError({ agent, kind: 'usage_limit', exitCode: r.exitCode, …, failureMessage: r.failureMessage, reason: `${label} hit a usage limit: ${r.failureMessage}` });
           if (r.exitCode !== 0) throw new AgentSessionError({ agent, kind: 'exit_code', exitCode: r.exitCode, failureMessage: r.failureMessage, reason: `${label} exited with status ${r.exitCode}${r.failureMessage ? `: ${endSentence(r.failureMessage)}` : ''}` });
           if (r.text.trim() && validate(r.text)) return r.text;
           if (attempt === 1) warn(`${label} returned an empty or invalid reply; retrying once.`);
       }
       throw new AgentSessionError({ agent, kind: 'exit_code', exitCode: 0, reason: `${label} returned an empty or invalid reply twice.` });
   }
   ```
   Reuse today's reason strings for the Claude path where tests pin them (grep `tests/run-task-code-review.test.ts` for the current messages before rewording). The usage-limit stop must match how `parkAgentSessionFailure` treats `kind: 'usage_limit'` today (check the fields it reads, for example `sessionId`); a lens session ID is never stored.
3. Anchored lens:
   ```ts
   const anchoredInvoke = async () => {
       const r = await backend.run({ role: 'reviewer', phase: 'code_review', tasks, prompt: anchoredPrompt, interactive: false, resumeId: null, wrapForResume: false, headlessMode: 'lens', metricAgent: `${backend.id}:code-review-anchored`, cwd: activeCwd, metricsContext });
       return { exitCode: r.exitCode, text: r.text, failureMessage: r.failureMessage, usageLimit: r.usageLimit };
   };
   ```
   Do not pass `r.sessionId` anywhere. The Claude adapter throws on a non-zero exit, which propagates unchanged (same as today). For Claude, `metricAgent` is `claude:code-review-anchored` (keeps `tests/claude-subagent-metrics.test.ts` green).
4. Cold lenses: iterate `roles.cold_reviewers` in order. Claude → `runValidatedLens` around `deps.agentBackendById('claude').coldReview(coldRequest with prompt coldClaudePrompt, metricAgent 'claude:code-review-cold')` mapped to `LensAttempt` (`success` → exit 0); codex/agy → today's `coldReview` path including usage-limit handling, with `metricAgent: \`${id}:code-review-cold\`` only if today's cold metric rows already use that shape; otherwise leave their metric agent as today (check `tests/` for `codex` cold metric expectations first). `failAgy(detail)` includes `result.failureMessage` when present.
5. Prompt size checks (before launching anything):
   - anchored: `promptArgFor(backend.id, anchoredPrompt, { interactive: false, resumeId: null, wrapForResume: false, headlessMode: 'lens' })`, attributed to `backend.id`;
   - cold-Claude (only if `cold_reviewers` includes `'claude'`): `promptArgFor('claude', coldClaudePrompt, { interactive: false, resumeId: null, headlessMode: 'lens' })`, attributed to `'claude'`;
   - foreman (later, where it is measured today): `max(promptArgFor(backend.id, prompt, { interactive, resumeId: reviewResumeId, … }), promptArgFor(backend.id, prompt, { interactive, resumeId: null }))`, attributed to `backend.id`.
   Byte measurement as today (`Buffer.byteLength`).
6. Phase log: `` `Phase: code_review (${backend.displayName}${bundle}, iteration ${maxIter + 1})` ``. Preflight stub text "no Claude review ran" → "no code review ran"; "No Claude review ran for the bundle" → "No code review ran for the bundle"; warn "rejecting handoff without Claude review" → "rejecting handoff without code review". Grep tests for these strings and update them. The `cold-${id === 'agy' ? 'gemini' : 'codex'}` log at ~L638 uses `COLD_LABEL`-style backend naming (or `BACKEND_DISPLAY_NAMES`) for all three backends.

### Step 14: Code review — pinning, publishing and the pinned-head guard

Files: `src/orchestrator/phases/code-review.ts`

1. `const roles = rolesOf(state); const pinned = pinsReviewRound(roles);`. Compute `pin = { headSha, coldRange }` whenever `pinned`; compute `agyRange` only when `roles.cold_reviewers.includes('agy')`. `scopedDiff` uses `pinned` where it used `PINS_REVIEW_ROUND[state.provider]`.
2. After `Promise.allSettled` and the existing failure selection (usage_limit first), and before any write:
   ```ts
   if (pin) {
       const nowHead = deps.resolveCommit('HEAD', activeCwd);
       if (nowHead !== pin.headSha) {
           throw new AgentSessionError({
               agent: backend.id, kind: 'exit_code', exitCode: null,
               reason: `HEAD moved during the pinned code-review round: the lenses reviewed ${pin.headSha} but the checkout is now at ${nowHead}. No review evidence was published.`,
               recovery: `Restore the checkout to the commit you want reviewed, then re-run \`canon run ${taskIds.join(' ')}\`.`,
           });
       }
   }
   ```
   (Use whatever signature `deps.resolveCommit` has today; it is already used for `headSha`.)
3. Publish loop: write `review-anchored.md`; for each backend in `['claude', 'codex', 'agy']`: if in `cold_reviewers`, write its unnumbered file (agy also `review-cold-agy-run-N.md` via `writeAgyFindings`); else `rm -f` the unnumbered `review-cold-<b>.md` (leave numbered archives). Then `cold_reviewers.includes('codex') ? deps.writeColdCodexArchive(…) : deps.writeRoundRecord(roundRecord)`.
4. Build `coldLenses: ColdLensInput[]` in config order from the settled results (findings for inline mode, path for by_path mode, range sentence for the agy lens) and pass to `promptCodeReview` in place of `codexFindings ?? geminiFindings` and `coldClaudeFindings`.

### Step 15: Code review — foreman result

Files: `src/orchestrator/phases/code-review.ts`

After the foreman `backend.run`, before the template-unfilled reset: usage-limit check as Step 11.2 with phase `'code_review'`. Return `{ agent, sessionId, exitCode, failureMessage: result.failureMessage, usageLimit: result.usageLimit }`.

### Step 16: `main.ts` — roles at startup, deps, dry run

Files: `src/orchestrator/main.ts`

1. Next to `runProvider` (inside `if (!shipping)`): `runRoles = resolveBundleRoles(statuses, REPO_ROOT)`. Replace `assignmentForTasks(taskIds)` with `rolesForTasks(taskIds) = runRoles ?? resolveBundleRoles(taskIds.map(readStatus), REPO_ROOT)`. `buildPipelineState` sets `roles: rolesForTasks(taskIds)`. `roleName(taskIds, role)` uses it.
2. Startup validation: when `!cliArgs.ship || cliArgs.dryRun`, call `requireRolesSection(configRoot)` before `checkDeps` and before `requireCodexSection`, so an invalid section stops `--dry-run` too and plain `--ship` skips it.
3. `runBackends = runRoles ? requiredAgentBackends(runRoles) : null`; keep `needsCodexSection = !runBackends || runBackends.includes('codex') || !runBackends.includes('agy')`; `requireAgyConfig` when agy is in `runBackends`; `checkDeps` (L4922) uses `requiredAgentBackends(rolesForTasks(…))`.
4. Dry-run planned phases (~L1786) and fixup (~L542) use `rolesForTasks`.
5. Retry line: delete `RETRY_COMMIT_LINE`; use `RETRY_ORCHESTRATOR_COMMITS` for every retry. Copy the text the `claude`/`gemini` entries use today.
6. `RETAINS_FAILED_SESSION_ON_PARK`: delete; in `parkAgentSessionFailure` retain when the phase's backend (`agentBackendFor(phasePrimaryRole(phase), rolesForTasks(taskIds)).id`, or `error.agent`) is `'claude'` — match `RETAINABLE_SESSION`'s existing intent.

### Step 17: `main.ts` — park recovery text and usage limit in retry

Files: `src/orchestrator/main.ts`

1. `parkAgentSessionFailure`: when `error.recovery` is set, use it instead of `` `Fix the cause (${PARK_CAUSES[error.agent]})…` `` in both the warn lines and the escalation reason.
2. `runRetryForPhase`: drop the `phase === 'implement' || phase === 'spec_review'` restriction on the usage-limit stop. Completeness: implement → `implementPhaseComplete`, spec_review → `specReviewPhaseComplete` (+ restore counters as today), others → every task's phase status is `done`.
3. `setLastCodexExitStatusForTest(status, backend = 'codex', message: string | null = null)` so unit tests can seed the failure message.

### Step 18: `main.ts` — crashed-foreman park (AC-13)

Files: `src/orchestrator/main.ts`

a. `shouldParkCrashedReview(phase, exitStatus) = (phase === 'spec_review' || phase === 'code_review') && exitStatus !== 0`.

b. Extract the spec-review park block in `checkAndRoute` into `parkCrashedReview(phase, taskIds, i, exitDetails, exitStatus, message)`. Wording uses `phase === 'spec_review' ? 'spec review' : 'code review'`, so today's spec_review text is byte-identical. For `code_review`, before `autoBlockPhase`, clear the reviewer session on every member:
   ```ts
   for (const id of taskIds) { const s = readStatus(id); clearSessionPair(s, 'reviewer'); writeStatus(id, s); }
   ```
   (Use the existing read/write helpers the reroute path at ~L4002 uses with `clearSessionPair`.) This runs inside `checkAndRoute`, after the main loop's `storeSessionId`. Then `autoBlockPhase(taskIds, phase, phaseIterationCount(taskIds, phase), reason)`, `setExitReason`, `process.exit(2)`. Review counters are not touched (no `canon task phase … done` runs).

c. Retry park: `runRetryForPhase` returns a new outcome `'crashed'` when `phase === 'code_review' && result.exitCode !== 0 && status is not done`, with `failure` = the retry's failure message (or `` `${displayName} exited with status ${result.exitCode}` `` when none). Widen the return type (and `retryAgentForPhase`'s) to include `'crashed'`. `recoverPhaseForTask` returns `{ recovered: false, failure, crashed: true }` for it without running post-retry evidence. In `checkAndRoute`, `if (crashed) parkCrashedReview(phase, taskIds, i, exitDetails ?? EXIT_STATUS_TRACKING[failure.backend], retryExitCode, failure.message)` (the park helper needs the exit code: carry it on the outcome). `no_session` (no stored session, or Claude resume miss) is unchanged: `stopIncompletePhase`, exit 2, no `blocked`, no escalation (spec-review nit). The retry still never runs fresh (`freshOnResumeMiss: false` stays).

d. A foreman that marked `code_review` done itself and exited non-zero: `phaseStatus === 'done'`, so the park branch is never reached; behavior unchanged.

### Step 19: CLI deps and doctor

Files: `src/cli/deps.ts`, `src/cli/commands/doctor.ts`

1. `deps.ts`: `hardDeps(roles: RoleConfig)`; `checkDeps(available = isAvailable, provider?: Provider, root = resolveProjectRoot())` resolves the provider as today, then `mergeRoleOverrides(roleConfigFor(provider), loadRolesSection(root))`; on a roles error print it and exit 1 the same way an invalid provider exits today. `init.ts`'s `checkDeps()` call keeps working.
2. `doctor.ts`:
   - Add a `Roles config` check: fail with the parser message on error; warn for unknown keys; pass with the effective roles (`author=…, spec_reviewer=…, implementer=…, reviewer=…, qa=…, cold_reviewers=[…]`).
   - Effective roles: provider valid → merged roles (preset roles when the roles section is invalid, plus the failed check).
   - Provider invalid: required agents = none (only `git`), `checkClaudeConfig = false`, and skip codex trust/sandbox, codex config, agy and claude version/config checks. Delete `agentBackendsEveryProviderNeeds`.
   - `shouldCheckClaudeConfig(cwd, requiredAgents)` unchanged in logic (claude required, or `.claude/settings*.json` exists) — zero-Claude presets with no Claude settings skip claude version, settings, guard hook, local-settings gitignore and `.claude/skills/` mirror checks.
   - Codex config check when the provider is valid and (`codex` required or `agy` not required).
   - `checkAgy(cwd, agyReachablePhases(roles))` → `checkAgyModels(root, config, phases)` → `agyResolvableModels(config, phases)`; the missing-ID message keeps naming `${AGY_ENV[tier]} or agy.models.${tier}`.
   - Update the comment at ~L1014.

### Step 20: Task scaffolds

Files: `.canon/templates/review.md`, `.canon/templates/spec.md`, `.canon/templates/plan.md`, `.canon/templates/handoff.md` (+ `templates/.canon/templates/*` via `npm run sync-templates`)

- `review.md` L3 `Reviewer: Claude` → `Reviewer: code reviewer`; L7 lens description → "An anchored lens runs on the code reviewer's backend, plus zero or more configured spec-blind cold lenses (Claude, Codex, or Gemini)…"; L81 dismissal instruction → "label each dismissed cold finding with the cold lens that raised it (`cold-Claude`, `cold-Codex`, or `cold-Gemini`)". No "Mixed and Gemini modes".
- `spec.md` L3 `Written by: Claude` → `Written by: author`; L111 `> Claude: complete this before marking spec done.` → `> Author: complete this before marking spec done.`
- `plan.md` L3 → `Written by: author`.
- `handoff.md` L29–33: "The Codex CLI and Claude Code rows apply when that tool holds any role for the task."
- Do not touch `done.md`/`pr-body.md` or the sentinel constants. Verify with the AC-12 grep. Note: this task's own `plan.md` header is task content, not the scaffold.

### Step 21: Skills and docs

Files: `.agents/skills/canon-{init,spec,pipeline,inline-review}/SKILL.md` (mirrors via `npm run sync-templates`), `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`, `.canon/README.md`, `templates/.canon/README.md`, `README.md`, `docs/decisions.md`, `docs/BACKLOG.md`, `docs/operator.md`, `docs/patterns.md` (crash-guard section only)

1. **Do not touch the main checkout.** The main checkout has an uncommitted edit to all four `canon-pipeline/SKILL.md` copies (line 15: "(orchestrator-run cold lenses resolve separately)" → "(the anchored and cold-Claude lenses share the `code_review` row; external cold lenses resolve separately)"). That edit is not in the worktree. In the worktree's `.agents/skills/canon-pipeline/SKILL.md`, write line 15 so it states the new truth and subsumes that fix, for example: "(the anchored lens resolves the reviewer's `code_review` cell; each cold lens resolves its own backend's `code_review` cell)". Update lines ~17 and ~54 (fixed role holders) to describe configurable roles. After the task merges, the main checkout's uncommitted copies will conflict or be redundant; Tim resolves that (recorded in notes.md).
2. Skills: describe roles as configurable (`.canon/config.json` `roles`, six presets), drop "Claude writes specs/reviews code/runs QA in every mode" claims. `canon-init`: mention the `roles` section and zero-Claude presets in setup. `canon-inline-review`: only where it claims fixed holders.
3. `docs/pipeline-orchestrator.md` (a `CANON_OWNED` file, like `.canon/README.md`: edit the root copy only and regenerate `templates/docs/pipeline-orchestrator.md` with `npm run sync-templates`): §Provider Selection → six presets, `roles` section with keys/values/`[]`/duplicates rule, per-run resolution, remove "Codex-only mode is not supported yet"; doctor section (roles check, invalid provider → git only, agy catalog reachable phases); `CANON_PROVIDER` env row values; L600 "anchored and cold-Claude lenses in every provider mode" → anchored on the reviewer's backend + configured cold lenses; read-only lens flags (Claude `--disallowedTools`, Codex `--sandbox read-only`, cold lens `sandbox_mode="read-only"`, agy prompt-only); crashed-review park covers `code_review` and drops the stored foreman session; pinned-head guard with its endpoint-only guarantee (AC-15 wording from the spec).
4. `docs/decisions.md`: §"Orchestrator-owned code-review lenses" — validation/retry for any reviewer backend; Codex/agy foreman starts fresh after a crashed-foreman park; the bookkeeping retry still never starts fresh. §"Gemini provider via Antigravity CLI" and §"Codex models and implement effort" — how `agy`/`agy-codex`/`codex` read the `agy`/`codex` sections and the new spec/plan/qa cells and the env-var reach (`CODEX_MODEL_MINI` also reaches spec/plan XS/S and qa; `CODEX_MODEL_FULL` spec/plan M/L/XL; same for agy light/strong).
5. `docs/patterns.md` §"A non-zero agent exit is not a completed review": covers `code_review` foreman exits and retries; the park clears the reviewer session.
6. `.canon/README.md` (+ mirror via sync), `README.md` L81 Providers, `docs/BACKLOG.md` L235–238 cross-harness item (zero-Claude pipelines now supported; hook adapter still open), `docs/operator.md` role table and cross-review sentence.
7. Run `npm run sync-templates` then `npm run sync-templates:check` and `npm run docs-refs-check`.

### Step 22: Tests

See Testing Plan for the full list. Update existing call sites first (renames, `promptCodeReview` signature, `makeDeps` anchored routing), then add new cases. Regenerate goldens only after the template edits, then read the golden diff: mixed/claude/gemini entries should change only where Step 10 deliberately changed prose.

### Step 23: Build and validate

`npm run build` (commit-ready `dist/`), then `npm run lint`, `npm run type-check`, `npm test`, `npm run sync-templates:check`, `npm run docs-refs-check`. Record in handoff: the AC-5 greps (`grep -rnE "Record<(splitPolicy\.)?Provider" src` → only the preset table in `pipeline-policy.ts`; `grep -rn "providerRunsColdLens\|RUNS_COLD_LENS\|crossFamily" src` → none), the AC-14 grep (`grep -rn "commit if needed" src` → none), the AC-12 grep, and AC-13 red-first evidence (run the new park tests against the pre-change `main.ts`/`code-review.ts` via `git stash` of those files or by running them before Step 18, and paste the failing assertion).

## Testing Plan

- **Unit — `tests/pipeline-policy.test.ts`**: every new codex/agy cell (spec/plan per size incl. XL and delicate, qa all sizes) and unchanged existing cells; six presets' `roleConfigFor` literals; `mergeRoleOverrides` (single key, `cold_reviewers: []`, wholesale replacement); `requiredAgentBackends` order/dedupe; `agyReachablePhases` + `agyResolvableModels`: `gemini` → exactly `gemini-helium-medium, gemini-helium-high, gemini-4-neon-high`; `agy` and `agy-codex` add `gemini-4-neon-medium`; `parseProvider('codex')` succeeds; invalid provider error lists six values with no Codex-only suffix (update L681–682).
- **Unit — `tests/docs-freshness.test.ts`**: valid roles; each invalid case (non-object, bad role value, non-array cold, bad entry, duplicate) names key, received value, allowed values; `[]` accepted; unknown `roles.foo` returned for the warning; `roles` not reported as an unknown top-level key.
- **Unit — `tests/agent-backend.test.ts`**: argv for Claude lens (`--disallowedTools Edit,Write,NotebookEdit`) vs non-lens; Codex fresh lens `--sandbox read-only`, resumed lens `-c sandbox_mode="read-only"`, non-lens `workspace-write` unchanged; cold `codex exec review` has `-c sandbox_mode="read-only"` and no `workspace-write`; `runAgy` `failureMessage` for stderr text, empty stderr (`agy exited with status 7`), exit 0 without SUCCESS, absent on success; `metricAgent` honored by each adapter; `resolveConfig` for all six phases on codex and agy; `checkDeps` with roles overrides and invalid roles (update existing L159/181/236/320 calls to `RoleConfig`).
- **Unit — `tests/codex-failure-reason.test.ts`**: Codex `usageLimit` + `failureMessage` while incomplete stops with a usage-limit error for `spec`, `plan`, `qa`, and `code_review` foreman (via phase runners with fake backends).
- **Unit — `tests/run-task-code-review.test.ts`**: update `makeDeps` so the reviewer fake's `run` handles `headlessMode === 'lens'` as the anchored lens and records requests; cases: `cold_reviewers` `[]`, `['codex']`, `['agy', 'codex']`, `['claude', 'codex']`, `['claude']` (which files exist, which `review-cold-*.md` are removed, codex archive vs `review-round-N.md`, foreman prompt lists lenses in config order); anchored mapping: non-zero exit → `exit_code` park, single call, failure message carried; exit 0 empty then valid → two calls, success; usage limit → `usage_limit`, single call; anchored `sessionId` never stored in `sessions.reviewer`; codex or agy anchored lens (metric `codex:code-review-anchored`); oversized cold-Claude prompt under a Codex reviewer → error `agent === 'claude'`; foreman usage limit; AC-15: `agy-codex` and `['agy','codex']` with `resolveCommit('HEAD')` returning a new SHA at settle (park, no files, foreman not launched, reason names both SHAs), unchanged HEAD (publishes, archive `reviewedSha` = pin head), and move-and-return (publishes, archive records pin head).
- **Unit — `tests/run-task-prompts.test.ts` + golden**: cross-review rule exact strings for mixed, gemini (equal to today's cross sentence), claude, codex (same-family with display name), partial split (agy author/spec reviewer, codex implementer/reviewer: "Separate Gemini sessions write specs and review specs. Separate Codex sessions implement code and review code." and no "Claude"), mixed split (claude author, codex spec reviewer, agy implementer and reviewer); `agy-codex` and `codex` role-holder rendering in spec-review/implement/qa prompts (no "Claude"); `toolExamples` for the three old presets unchanged; foreman with 0/1/2 cold lenses; `pinsReviewRound` guard message.
- **Integration — `tests/run-task-safety-base-drift.test.ts`**: flip the `shouldParkCrashedReview('code_review', 1)` assertion (still false for plan/implement/qa and exit 0); keep the clean-exit evidence case; `checkAndRoute` code_review park for codex and agy (seeded via `setLastCodexExitStatusForTest(1, backend, message)`): exit 2, all members `blocked` with escalation, counters unchanged, no retry launched, reason contains the message, `reviewer` session pair cleared; retry park (foreman exit 0 without bookkeeping, retry exits non-zero) → same park with the retry's message, no post-retry evidence advance, session cleared; `no_session` retry → exit 2, not `blocked`, no escalation, no agent launch; self-bookkept done + non-zero exit → advances; full-main two-attempt Codex test with `writeReviewLoopFixture(…, 'code_review', 1, …)`, `roles.reviewer: 'codex'` via `.canon/config.json`, stored reviewer session, fake codex rejecting `exec resume` → park and cleared session; second run with fake accepting → fresh `exec` (not `exec resume`) with the full foreman prompt, round completes; full-main agy foreman crash with stderr diagnostic (reason contains it) and with empty stderr (`agy exited with status N`). Red-first evidence for these.
- **Helpers — `tests/run-task-safety-helpers.ts`**: fake codex/agy recognize lens prompts (`Read-only review lens:` prefix) and emit lens replies; `FAKE_AGY_STDERR`; add `gemini-4-neon-medium` to the catalog only for fixtures with an agy author (keep the default catalog string for the gemini fixtures, or add a separate env var).
- **Integration — `tests/run-task-safety-providers.test.ts`**: zero-Claude `agy-codex` (or `codex`) pipeline with no `claude` on `PATH`, modeled on the Gemini e2e at ~L723; roles override resolution and bundle refusal; update accepted-values strings.
- **Integration — `tests/run-task-codex-config.test.ts`**: invalid `codex.implement_effort.M = "ultra"` stops startup (incl. `--dry-run`) for `mixed`, `claude`, `codex`, `agy-codex`; `agy` starts (alongside existing `gemini`); invalid `roles` stops startup incl. `--dry-run`; plain `--ship` skips the roles check.
- **Integration — `tests/cli.test.ts`**: doctor under `codex`/`agy`/`agy-codex` with no `.claude/settings*.json` skips all Claude checks; invalid `CANON_PROVIDER` requires only git and skips codex/agy/claude config checks; codex-section doctor rule per preset; agy catalog with three IDs passes `gemini`, fails `agy-codex` naming `gemini-4-neon-medium` and `AGY_MODEL_STRONG or agy.models.strong` (use the actual env name), passes after adding the ID; `Roles config` check pass/fail/warn; update accepted-values strings (~L4617/4642/4651).
- **Unit — `tests/task-cli.test.ts`**: `task set provider agy-codex` updates provider and clears mismatched sessions under a roles override; accepted-values strings.
- **Unit — `tests/completion.test.ts` + `tests/completion.golden.json`**: six providers.
- **Unit — `tests/run-task-safety-routing.test.ts`**: retry argv-parity fixture expects the orchestrator-owns-commits line for mixed `implement` and `code_review`; new `agy-codex` `code_review` retry case gets the same line.
- **Unit — `tests/run-task-validation.test.ts`**: renames only.
- **E2E**: N/A (CLI, no UI).
- **Manual**: Human Test Plan items 1–7 after merge; item 5 needs real `claude`/`codex` binaries.

## Rollback Plan

Revert the merge commit and rebuild `dist/`. No `status.json` schema change, so existing tasks keep working after a revert, except tasks whose `status.provider` was set to `codex`, `agy` or `agy-codex`: the reverted parser rejects those values, so set them back with `canon task set <id> provider mixed` (or edit `status.json`). A `.canon/config.json` `roles` section becomes an unknown top-level key after revert and only warns. Session IDs stored under the new presets are cleared by `clearMismatchedSessions` on the provider change. Review artifacts written by the new code (`review-round-N.md`, `review-cold-*.md`) are already readable by the old `review-archive.ts`.

## Reroute Plan

### Round Scope

This round covers the `## Amendment` items (F1/S1, S2, N1 → AC-16, AC-17, AC-18) and finishes AC-11 (full `npm test` green). It also re-runs every check, because this round's dist and goldens may change.

**Already implemented. Do not re-plan.** Iteration 2 lives in the uncommitted worktree diff on top of `b9acc68`, and its handoff section "Iteration 2 — addressing review round 1" records the work. That section fixes the following archived findings from `review-prior-1.md`:
- F2: reviewer-set `blocked` beats the crashed-foreman park.
- F3: failed incomplete spec/plan/qa runs park before stale-artifact recovery.
- F4 and F5: patterns/decisions restatements.
- F6: `--force` note in the crash and pinned-HEAD parks.
- F7: merge-base error attribution.

Each fix has red-first evidence recorded. The code-review round still has to verify them. Planning them again is out of scope.

**Not in scope:**
- S3 (partial-bundle counters). The amendment keeps it unchanged.
- N2–N6. The amendment skips them.
- The cold-Codex P2 on whole-bundle retry crash checks. `review-prior-1.md` dismissed it.
- The QA-owned docs (`docs/architecture.md`, `docs/product-context.md`, `docs/codebase-map.md`).

**N1 overrides an earlier deferral.** Iteration 2 deferred N1 "to preserve existing external cold-lens telemetry labels". The amendment overrides that deferral, so N1 is now required.

**Feasibility:**
- **Exists:** All verified by search:
  - `implementationStartup(roles: RoleConfig)` is at `src/orchestrator/prompts/helpers.ts:33`. Its callers are in `src/orchestrator/prompts/index.ts`:
    - `:289`: `spec-review-reroute.md`, in `promptSpecReview`
    - `:306`: `spec-review.md`, in `promptSpecReview`
    - `:387`: `promptImplement`
    - `:483`: `promptImplementRevisions`
    - `:550`: `promptImplementReroute`
  - `runCold` is at `src/orchestrator/phases/code-review.ts:638-668`. The non-Claude call at `:648` has no `metricAgent`.
  - The Codex and agy adapters already forward `request.metricAgent` (`codex.ts:343`, `agy.ts:211`) and fall back to bare `'codex'`/`'agy'`.
  - The loop-cap text is at `src/orchestrator/review-loop.ts:82` (`buildSpecReviewReason`).
  - The F1 test is in `tests/recovery-hints.test.ts:998-1079`. The `agentBackendFor` stub is at `:1038-1052`.
  - The recovery skill is at `.agents/skills/canon-pipeline/recovery.md`. Its "parked before synthesis" section is at `:87-93`, and the "bookkeeping retry could not resume" section is at `:95-97`.
  - `lensOptions` carries `headlessMode: 'lens'` (`code-review.ts:619`) and spreads into the anchored `backend.run` (`:672-675`).
- **Real path:**
  - **F1.** The path is `runCodeReviewPhase` → pre-flight (first run blocks on the `blocked` validation row, before the lenses run) → `reset-code-review` → second run → `Promise.allSettled` of `runValidatedLens('anchored', …, backend.run({...lensOptions, role:'reviewer'}))` plus a Codex cold lens through the stub's `coldReview`. Then the pinned check: `pin` is null for `mixed`+Claude, so the guard does not fire. Then the foreman calls `backend.run` (non-lens), which writes `agent-called.txt`.
  - **S2.** Only prompt rendering is involved. `rolesOf(state)` already resolves `state.roles` over the preset.
  - **N1.** `runCold` → `coldBackend.coldReview(request)` → the adapter's `recordMetric` call with `agent: request.metricAgent ?? id`.
- **Callers:**
  - `implementationStartup` has 5 callers, all listed above. No test imports it, so its signature can change.
  - The `review-loop.ts` reason string is consumed only as escalation text. A test-tree grep for "stored Claude session" and "drop the stored" found no test that pins this wording.
  - Metric labels: the only `src/` consumer is the `METRICS_SKELETON` prose (`metrics.ts:12`), which already documents `<backend>:code-review-cold`. No `src/` code branches on a bare `codex`/`agy` agent label.
- **Tests that can fail:**
  - **AC-16.** The unmodified fixture fails on its own (`resumed.status` `1 !== 0`). The run() stub returns no `text`, so `isValidAnchoredLensReturn('')` is false twice.
  - **AC-17.** Use `state.roles = { ...roles, spec_reviewer: 'codex', implementer: 'agy' }`. Pre-fix, `promptSpecReview` serves `CLAUDE_IMPLEMENTER_STARTUP`, so `/sandbox blocks/` does not match. Use `spec_reviewer: 'agy', implementer: 'codex'`. Pre-fix, it serves `CODEX_STARTUP`, so `/sandbox blocks/` matches. Assert both directions, for both the fresh (`baseState`) and reroute (`rerouteState`) spec-review prompts. Also assert that `promptImplement` under each split still keys on the implementer, so the test is two-sided.
  - **AC-18.** A wrapped cold backend records `request.metricAgent`. Run it under `roles.cold_reviewers: ['codex']` and `['agy']`. Pre-fix it is `undefined`.
- **Predicates:**
  - Startup selection is a three-valued backend check: `=== 'codex'` → `CODEX_STARTUP`. `'claude'` and `'agy'` → `CLAUDE_IMPLEMENTER_STARTUP`.
  - Every shipped preset has `spec_reviewer === implementer` (`ROLE_CONFIGS`, `pipeline-policy.ts:543-555`). So preset output, and therefore `tests/run-task-prompts.golden.json`, should not change. Only a `roles` override can show the difference. If a golden entry does change, treat it as a bug in the change, not a reason to regenerate.
  - The resumed-session check in reroute (`index.ts:550`, `implementer !== 'claude'`) stays on the implementer.
- **Scope:** All edited files are in the amendment's Affected Files table or in the original `## Design` Affected Files table:
  - Amendment table: `tests/recovery-hints.test.ts`, `src/orchestrator/review-loop.ts`, and the four `recovery.md` copies.
  - Original table: `helpers.ts`, `index.ts`, `code-review.ts`, `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json`, `tests/run-task-code-review.test.ts`, `dist/orchestrator/run-task.js`, and the handoff.
  - The build also rewrites `dist/cli/index.js` if the CLI bundle includes these modules. That file is already in Affected Files from round 1.
- **Async/stateful:**
  - **F1.** The stub's `run()` serves two callers: the anchored lens and the foreman. It must branch on `request.headlessMode === 'lens'`, and only the non-lens branch may write `agent-called.txt`. Otherwise the final assertion would pass even if the foreman never ran.
  - **N1.** `Promise.allSettled` gives each lens its own request object, so lenses share no state.
  - **S2.** The change is pure and has no state.

### Step R1: F1: fix the recovery-hints fixture (AC-16, closes AC-11)

File: `tests/recovery-hints.test.ts`

1. Run the test red-first, unmodified, and record the result (expected `1 !== 0`):
   `node --test --test-name-pattern='code_review pre-flight auto-block' --import ./tests/md-loader-register.mjs --import tsx tests/recovery-hints.test.ts`
2. In the `agentBackendFor` stub:
   - Make `run(request)` return `{ backend: 'claude', sessionId: 'fixture', exitCode: 0, text: <anchored reply> }` when `request.headlessMode === 'lens'`. Use the same valid anchored string the reviewer branch of `coldReview` returns today: `STAGE_1: pass` / `AC_TABLE:` with one `| AC-1 | Met | ok |` row / `STAGE_1_GAPS: (none)` / `STAGE_2_FINDINGS: (none)` / `OVERALL_SIGNAL: approve`.
   - Keep the `agent-called.txt` write and the bare `exitCode: 0` return for the non-lens (foreman) call only.
   - Remove the now-dead `request.role === 'reviewer'` branch from `coldReview`. The only cold lens is Codex, which returns the `COLD_FINDINGS` reply.
   - Check `isValidAnchoredLensReturn` (`code-review.ts:69`) to confirm the reply satisfies it. Check how `ANCHORED_MARKER` and `readLensSections` require the string to start. If it requires a marker line, copy the anchored reply shape used in `tests/run-task-code-review.test.ts` (`ANCHORED_LENS_RETURN` or the `makeDeps` lens reply) instead of the legacy string.
3. Re-run the focused test. It must pass, including the final `agent-called.txt === 'yes'` assertion, which proves the foreman (non-lens) call ran.
   - If the test passes the lenses and then fails on a new assertion, diagnose before editing. A new failure would come from round-2 park changes in `runCodeReviewPhase`, or from a dep that `runCodeReviewPhase` now calls and the stub lacks, such as `getScopedDiffInRange` returning null for a Claude cold prompt (not applicable here; the cold lens is Codex).
   - Change only the fixture, unless the failure exposes a real product bug. In that case, record it as a Blocker rather than widening scope.

### Step R2: F1/S1: wording in loop-cap text and recovery skill (AC-16)

1. `src/orchestrator/review-loop.ts:82`: change `drop the stored Claude session` to `drop the stored author session` (the amendment's exact wording).
   - Before editing, confirm what `canon task reset-spec-review` actually drops. Read the reset in `src/task/index.ts`, and the `reset-spec-review` row in `docs/pipeline-orchestrator.md:133`, which says it drops `sessions.author` and any Claude `spec_reviewer` pair. That makes "author session" accurate.
   - Leave the rest of the sentence unchanged.
2. `.agents/skills/canon-pipeline/recovery.md` (edit only the root copy):
   - **§"Code review parked before synthesis":**
     - Name the anchored lens as running on the configured code reviewer's backend, and the cold lenses as those configured in `roles.cold_reviewers` (any of cold-Claude, cold-Codex, cold-Gemini, or none).
     - Change "It may report a Claude lens that returned an invalid or empty response twice" to "any lens that returned an invalid or empty response twice". Only anchored and Claude lenses retry. Wording: "the anchored lens or a cold-Claude lens".
     - Keep the `CLAUDE_BUDGET` hint, and add "(when a Claude lens failed)".
   - **Line 5** (cold-Gemini intro): leave it as is. It is still accurate when an agy cold lens is configured.
   - **New section "Code review foreman crashed (non-zero exit without a verdict)":** add it to Contents after "parked before synthesis". The behavior it describes is in `docs/pipeline-orchestrator.md:567` and `parkCrashedReview`, `src/orchestrator/main.ts`. Re-read both before writing.
     - A Codex or agy foreman (or its bookkeeping retry) that exits non-zero with incomplete bookkeeping parks every bundle member as `blocked`, with the exit and diagnostic.
     - Canon does not read a verdict from the artifact.
     - The stored reviewer session is cleared on every member, so the fix is: address the named cause, then re-run `canon run <ids>` with every member. That re-runs the lenses and starts a fresh foreman.
     - Do not use `reset-code-review`.
     - A reviewer that set `blocked` itself still follows the "stopped without a verdict" section.
     - The same delicate full-send `--force` caveat applies.
   - **§"Code review bookkeeping retry could not resume" (`:97`):** change "If Claude cannot resume it" to "If the reviewer's backend cannot resume it". The resume-miss stop is backend-neutral. Check that the no-session stop is backend-neutral in `main.ts`.
   - Scan the file for other fixed-holder claims about code review and fix only those that touch anchored-lens and crashed-foreman recovery, per the amendment.
   - Do not touch `:64` (`reset-spec-review`). It is outside the amendment's stated scope, and it already says "any Claude reviewer session".
3. Run `npm run sync-templates` to regenerate `.claude/skills/canon-pipeline/recovery.md`, `templates/.agents/skills/canon-pipeline/recovery.md` and `templates/.claude/skills/canon-pipeline/recovery.md`. Then run `npm run sync-templates:check` and `npm run docs-refs-check`.
4. Adopter-scope check: the recovery skill ships to adopters, so it must not cite `src/` paths, canon-ai function names, or `review-prior` files. Describe behavior instead.

### Step R3: S2: role-keyed startup (AC-17)

Files: `src/orchestrator/prompts/helpers.ts`, `src/orchestrator/prompts/index.ts`, `tests/run-task-prompts.test.ts`

1. Write the regression test first, and run it red against the current code. Record the failing assertion.
   - Location: near the other startup tests (`tests/run-task-prompts.test.ts`, around `:1681-1700`).
   - For each split in `[{spec_reviewer:'codex', implementer:'agy'}, {spec_reviewer:'agy', implementer:'codex'}]`, set `roles = { ...roleConfigFor('mixed'), ...split }` on `baseState` and on `rerouteState`.
   - Assert that `promptSpecReview(...)` matches `/sandbox blocks/` iff `spec_reviewer === 'codex'`, and matches `/orchestrator owns commits/` otherwise.
   - Assert the inverse keying for `promptImplement(...)` and `promptImplementRevisions(...)`, which follow `implementer`.
   - Follow the file's existing pattern for building role overrides: `{ ...baseState, roles }`, as at `:1866`.
2. Change the helper to take the backend of the role being prompted: `export function startupFor(backend: AgentBackendId): string` (`=== 'codex'` → `CODEX_STARTUP`, else `CLAUDE_IMPLEMENTER_STARTUP`). Either rename it or keep the name `implementationStartup` with the new parameter. Keeping the name is acceptable but misleading for spec review, so prefer the rename and update the import in `index.ts:14`. Use a required parameter, not a defaulted role, so a new caller cannot silently key on the wrong role.
3. Callers:
   - `:289` and `:306` (spec review): pass `rolesOf(state).spec_reviewer`.
   - `:387`, `:483` and `:550` (implement, revisions, reroute): pass `rolesOf(state).implementer`.
   - Leave the resumed-session check at `:550` unchanged.
4. Re-run the new test (it should pass) and the whole `tests/run-task-prompts.test.ts`. The golden must be byte-identical, because every preset has `spec_reviewer === implementer`.
   - If the golden check fails, investigate rather than regenerate. `tests/run-task-prompts.golden.json` is in scope only to absorb an intended change, and none is expected.

### Step R4: N1: cold-lens metric tags (AC-18)

Files: `src/orchestrator/phases/code-review.ts`, `tests/run-task-code-review.test.ts`

1. Write the regression test first, and run it red.
   - Using the existing `makeDeps` fixture, wrap `deps.agentBackendById(id).coldReview` for `codex` and `agy` to capture `request.metricAgent`. The pattern is already at `:1613-1614` and `:2271-2273`.
   - Use one case with `roles.cold_reviewers: ['agy', 'codex']`, or two cases, one per backend. Under `agy`, the round must have a valid pin/range, so reuse the existing Gemini-reviewer or `agy-codex` fixtures that already run an agy cold lens.
   - Assert `metricAgent === 'codex:code-review-cold'` and `=== 'agy:code-review-cold'`. Pre-fix, both are `undefined`.
   - Optionally assert that the cold-Claude call still passes `'claude:code-review-cold'`.
2. Change `code-review.ts:648` to:
   `coldBackend.coldReview({ ...(id === 'agy' ? { ...coldRequest, range: agyRange } : coldRequest), metricAgent: \`${id}:code-review-cold\` })`
   - This matches the anchored call's `${backend.id}:code-review-anchored` form at `:674`.
   - The Claude branch keeps its explicit `'claude:code-review-cold'`. Optionally fold both branches into one template-literal value for consistency.
3. Re-run the test and the whole `tests/run-task-code-review.test.ts`, plus `tests/agent-backend.test.ts` and `tests/claude-subagent-metrics.test.ts`. Their metric-label assertions must not depend on bare cold `codex`/`agy`. If one does, update only an in-scope test file, and record any out-of-scope hit as a Blocker.

### Step R5: Build, validate, handoff

1. Run `npm run build` (rebuilds `dist/orchestrator/run-task.js`, and `dist/cli/index.js` if it is affected). Then run `npm run lint`, `npm run type-check`, `npm test`, `npm run sync-templates:check`, `npm run docs-refs-check` and `git diff --check`.
   - `npm test` must report 0 failures, which closes AC-11.
   - Report any other failure with its real output. Do not label a failure "unrelated" without a baseline run against `b9acc68` or the round-2 tree.
2. In `handoff.md`, append an "Iteration 3 — reroute round 1" section with:
   - the Changes table for this round
   - a Red-First Evidence row per AC-16, AC-17 and AC-18, with the command, the tree it ran against, the pre-fix failure, and the post-fix pass
   - a Validation table
   - AC deltas: AC-11, AC-16, AC-17 and AC-18 Met; AC-10 now Met for the recovery skill
   - Blockers cleared: F1/S1 and S2 are resolved. S3 stays as the amendment left it.
   - Leave the round-1 and round-2 sections intact.

### Reroute risks

- **Anchored stub string (R1).** If the legacy anchored string does not satisfy the current `isValidAnchoredLensReturn`, the fixture still fails with the same symptom. Step R1.2 says to verify this against the validator before re-running.
- **Golden drift (R3).** Every preset has `spec_reviewer === implementer`, so any change to `run-task-prompts.golden.json` points to a mistake in a caller, not an expected update.
