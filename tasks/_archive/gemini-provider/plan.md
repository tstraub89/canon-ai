# Implementation Plan: gemini-provider

> Written by: Claude | Implements: `tasks/gemini-provider/spec.md`

## Approach

Add `gemini` as a third provider by turning every two-valued provider/backend branch into a `Record<Provider, …>` / `Record<AgentBackendId, …>` table (or a `never`-checked `switch`), then plugging a new `agy` backend into the existing `AgentBackend` dispatch. The agy adapter is modelled on `runCodex` / `runColdCodexReview` in `src/orchestrator/agents/codex.ts` (warn-and-return on a failed run, throw `AgentSessionError` on spawn error, stall or signal), with one stricter rule: a headless run succeeded only if the stream carried a `result` event with status `SUCCESS` **and** the child exited 0. In `code_review`, a gemini round pins every diff range to the head SHA the phase already resolves (`headSha` in `runCodeReviewPhase`), resolves the full-scope base to a merge-base SHA before agy starts, and writes the neutral `review-round-N.md` scope record (the claude-mode writer) plus unparsed agy findings files.

Why tables instead of `if (provider === 'claude')`: a missing key in a `Record<Provider, …>` fails `npm run type-check`, so a fourth provider cannot silently inherit Codex behavior again (AC-2). Mixed renders stay byte-identical because every new template variable renders the old literal for `mixed` (AC-4 goldens are the guard).

### Feasibility check

- **Exists:** confirmed by grep/read this session: `agentBackendFor`, `AgentBackend`, `ColdReviewRequest` (`src/orchestrator/agents/backend.ts`); `runCodex`, `runColdCodexReview`, `codexBackend` (`src/orchestrator/agents/codex.ts`); `streamProcess`, `formatLiveTick` (`src/orchestrator/agents/stream.ts`); `roleAssignmentFor`, `parseProvider`, `providerRunsColdLens`, `requiredAgentBackends`, `codexMatrix`, `PolicyConfig` (`src/lib/pipeline-policy.ts`); `getCodexConfig`, `requireCodexSection` (`src/orchestrator/policy.ts`); `parseCodexSection`, `loadCodexSection`, the top-level key whitelist in `parseDocsFreshnessConfig` (`src/orchestrator/docs-freshness.ts`); `writeRoundRecord`, `findColdCodexArchiveForRound` (`src/orchestrator/review-archive.ts`); `getScopedDiffInRange`, `getPathsInRange`, `resolveCommit`, `gitSafeAt` (`src/orchestrator/git.ts`) — there is **no** merge-base-to-SHA helper yet (only `isAncestorCommit`); `implementationStartup`, `CLAUDE_IMPLEMENTER_STARTUP`, `CODEX_HEADLESS`, `toResumePrompt` (`src/orchestrator/prompts/helpers.ts`); `roleHolder`, `roleView`, `promptCodeReview` (`src/orchestrator/prompts/index.ts`); `shouldParkCrashedReview`, `retryAgentForPhase`, `parkAgentSessionFailure`, `checkDeps`, `lastCodexExitStatus`, `setLastCodexExitStatusForTest` (`src/orchestrator/main.ts`); `storedSessionBackend`, `clearMismatchedSessions`, `usableSessionId` (`src/orchestrator/state.ts`); `TASK_SET_FIELD_VALUES`, reset-spec-review (`src/task/index.ts:1123`); `doctorCmd`, `checkCodexConfig`, `agentBackendsEveryProviderNeeds` (`src/cli/commands/doctor.ts`). Test anchors exist: `checkAndRoute parks a crashed Codex spec_review before stale-verdict recovery` and `checkAndRoute accepts a self-bookkept spec_review despite a trailing non-zero Codex exit` (`tests/run-task-safety-base-drift.test.ts:840,896`), `Claude dry run resolves all phase configs without requiring Codex` (`tests/run-task-safety-providers.test.ts:310`), `makeDeps` / `realGitDeps` (`tests/run-task-code-review.test.ts:262,349`), `archive records the SHA captured before cold-Codex if HEAD moves during the run` (`tests/run-task-code-review.test.ts:1728`).
- **Real path:** phase run → `runPhase` → phase runner → `agentBackendFor(role, roleAssignmentFor(provider)).run(...)` → backend → `streamProcess`; result returns to `main.ts:5180`, which today sets `lastCodexExitStatus` only when `phaseResult.agent === 'codex'` and coerces `exitCode ?? 0` — so the agy adapter must always return a concrete non-zero **number** for a failed run, never `null`. `checkAndRoute` reads that status for `shouldParkCrashedReview` and the warnings at `main.ts:4629-4640, 4706`. Cold review: `runCodeReviewPhase` already pins `headSha = deps.resolveCommit('HEAD')` before scope selection and already uses `${scope.base}..${headSha}` for the delta diff; only the foreman's **full** diff (`deps.getScopedDiff(baseBranch)` → `${baseBranch}...HEAD`) and the template's literal `...HEAD` / `..HEAD` ranges read live `HEAD`.
- **Callers:** `promptCodeReview` — `src/orchestrator/phases/code-review.ts:476` and `tests/run-task-code-review.test.ts:1784` plus 23 calls in `tests/run-task-prompts.test.ts`; the new trailing parameter is optional, so none change. `CodeReviewPhaseDeps` — built by `defaultDeps`, `makeDeps` and `realGitDeps` (all three gain `resolveMergeBase`), plus an untyped partial literal in `tests/recovery-hints.test.ts:998` that already omits several fields and runs a mixed round, which never calls `resolveMergeBase`; leave that file unchanged (AC-11 requires it to pass unchanged). No test pins the template variables `mixedProvider` / `coldCodexFindings` or the `lastCodexExitStatus` name; `tests/run-task-prompts.test.ts:1272` reads the foreman template source only for unrelated phrases. `storedSessionBackend` — `state.ts` (twice) and `src/task/index.ts:1123`; return type narrows from `string` to `AgentBackendId`. `setLastCodexExitStatusForTest` / `shouldParkCrashedReview` — only `tests/run-task-safety-base-drift.test.ts`; signatures stay call-compatible. `ColdCodexReviewResult` — referenced only in `backend.ts` / `codex.ts`. `implementationStartup` — five call sites in `prompts/index.ts`.
- **Tests that can fail:** listed per step under "Fails without the change". One exception: AC-6's `run-task-validation.test.ts` row cannot fail without the change — `validateStatus` (`state.ts:418`) checks only branch fields and counters, never `session_backends` or `phases.*.agent`, so `agy` is accepted today at runtime and only the type unions change. Keep the row as a guard and say so in the handoff; do **not** invent a validator. Second exception: AC-11's "merge base unresolvable" case cannot be reached with real git, because the pre-flight `getAffectedFiles(baseBranch)` (a three-dot diff) fails first on unrelated histories and auto-blocks with the scope-unverified reason; the test must inject `resolveMergeBase: () => null` through `CodeReviewPhaseDeps`.
- **Predicates:** (a) success = `sawResult && resultStatus === 'SUCCESS' && exitCode === 0`; boundaries: no `result`, unparseable line, `result` not an object, `status` non-string / `CANCELED` / unknown, `SUCCESS` with exit 1, exit 0 with `ERROR`. (b) cold-review success additionally needs `response.trim() !== ''`. (c) Gemini family: `typeof v === 'string' && v === v.trim() && v.startsWith('gemini-') && v.length > 'gemini-'.length`; boundaries: blank/whitespace env (envModel trims → unset), whitespace-only config string (rejected as blank), leading or trailing whitespace in a config string (`' gemini-4-neon'`, `'gemini-4-neon '` — rejected, since either would resolve to a broken id), bare `gemini-` (rejected), `Gemini-4-neon` (rejected, case-sensitive like agy ids), non-string config value (rejected), a value that already carries an effort suffix (`gemini-4-neon-high` — accepted by the parser as spec'd; doctor fails because `gemini-4-neon-high-high` is not in the catalog — add that as a doctor test row). (d) session id: only a non-empty string `init.conversation_id`; the observed `ERROR` result carries `conversation_id: ""` and no `init`, so the session stays `null`.
- **Scope:** every file below is in the spec's Affected Files. The agy numbered findings file is written by a local helper in `code-review.ts` (not `review-archive.ts`, which is out of scope and whose `writeNumberedRecord` is private and always writes a header).
- **Async/stateful:** `lastCodexExitStatus` becomes a (status, backend) pair reset together; the cold review runs before any Claude session and throws before writing any artifact; `HEAD` can move between pin and use — the pin is the only reference after `headSha` resolves (tested by moving `HEAD` inside a wrapped dep).

### Spec contradictions and interpretations (also in `notes.md` with `[plan]`)

1. **Base advance can change the foreman's full diff.** The spec says moving the base branch forward does not change its merge base with a pinned head (Decision §4 *Pinned round*, Judgment Call "Foreman full-range form"). spec_review verified a counterexample: when the base advance merges task commits, the merge base moves and `<base branch>...<pinned SHA>` shrinks. Implement the spec's chosen form unchanged, but every doc step below must state the real behavior: "the foreman's full range is `<base branch>...<pinned SHA>`; a base-branch advance that incorporates task commits during the round can change that diff." Do not copy the "merge base unchanged" claim into any doc or comment.
2. **No headless block on the cold review.** Decision §3 says non-interactive runs get the Codex headless block. `CODEX_HEADLESS` tells the agent to write the phase artifact and run phase commands, which contradicts the read-only, spec-blind cold prompt; Codex's own cold review (`codex exec review`) gets no headless block either. Apply `CODEX_HEADLESS` to `agyBackend.run()` headless runs only; AC-10's "non-interactive agy prompts carry the same headless block" is checked on `run()`.
3. **Interactive ignores `resumeId` in argv**, as `runCodex` does (it only wraps the prompt with `toResumePrompt`). AC-7's interactive argv has no `--conversation`.
4. **Install hint text.** No official install URL was verified this session; the hint names the tool and the sign-in step without a URL (Step 9).

### Verified agy captures (agy 1.5.22, this session — copy into test fixtures)

Fresh headless, no tools (`--output-format stream-json --model gemini-4-hydrogen-low -p …`), exit 0, stderr empty. `init.tools` list truncated here; paths neutralized:

```
{"event":"init","conversation_id":"1cc6cbf9-6aad-4e52-961d-ba4933bab8aa","init":{"model":"gemini-4-hydrogen-low","cwd":"/tmp/fixture","tools":["read_file"]}}
{"event":"step_update","step_update":{"conversation_id":"1cc6cbf9-6aad-4e52-961d-ba4933bab8aa","step_index":0,"state":"DONE","step_type":"user_input"}}
{"event":"step_update","step_update":{"conversation_id":"1cc6cbf9-6aad-4e52-961d-ba4933bab8aa","step_index":1,"state":"ACTIVE","step_type":"agent_response","text_delta":"ok"}}
{"event":"step_update","step_update":{"conversation_id":"1cc6cbf9-6aad-4e52-961d-ba4933bab8aa","step_index":1,"state":"DONE","step_type":"agent_response","text_delta":"\n","duration_seconds":2.839073,"usage":{"input_tokens":12647,"output_tokens":18,"thinking_tokens":16,"cache_read_tokens":0,"total_tokens":12665}}}
{"event":"result","result":{"conversation_id":"1cc6cbf9-6aad-4e52-961d-ba4933bab8aa","status":"SUCCESS","response":"ok\n","duration_seconds":2.857058,"num_turns":1,"usage":{"input_tokens":12647,"output_tokens":18,"thinking_tokens":16,"cache_read_tokens":0,"total_tokens":12665}}}
```

Tool step with the pinned argv (`--dangerously-skip-permissions --mode accept-edits`), exit 0 — the two tool lines drive the live ticks:

```
{"event":"step_update","step_update":{"conversation_id":"0cc20d5b-34d2-4d63-b06d-80a3be15f6ae","step_index":2,"state":"ACTIVE","step_type":"tool","tool_name":"read_file","tool_info":{"name":"read_file","parameters":{"Path":"/tmp/fixture/cap.err"}}}}
{"event":"step_update","step_update":{"conversation_id":"0cc20d5b-34d2-4d63-b06d-80a3be15f6ae","step_index":2,"state":"DONE","step_type":"tool","tool_name":"read_file","duration_seconds":0.161071,"tool_info":{"name":"read_file","parameters":{"Path":"/tmp/fixture/cap.err"}}}}
{"event":"result","result":{"conversation_id":"0cc20d5b-34d2-4d63-b06d-80a3be15f6ae","status":"SUCCESS","response":"done\n","duration_seconds":7.267534,"num_turns":1,"usage":{"input_tokens":15055,"output_tokens":272,"thinking_tokens":188,"cache_read_tokens":10617,"total_tokens":15327}}}
```

Unknown model (`--model gemini-4-bogus-high`), **exit 1, no `init` event**, error also printed to stderr (error text truncated):

```
{"event":"result","result":{"conversation_id":"","status":"ERROR","response":"","error":"invalid model selection (--model \"gemini-4-bogus-high\" --effort \"\"): model gemini-4-bogus-high is not recognized as a known model or custom model in settings"}}
```

`agy models` (exit 0): stdout is one model per line, `<id>\t<display name>`; stderr prints `Fetching available models...`. Parse the first tab/whitespace-delimited token of each non-empty stdout line:

```
gemini-4-neon-high	Gemini 4 Neon (High)
gemini-4-hydrogen-medium	Gemini 4 Hydrogen (Medium)
claude-opus-5-5-high	Claude Opus 5.5 (High)
```

## Steps

### Step 1: Pure policy — provider, backend, presets, display names, agy matrix

Files: `src/lib/pipeline-policy.ts`, `tests/pipeline-policy.test.ts`

- `export type AgentBackendId = 'claude' | 'codex' | 'agy';`
- `export type Provider = 'mixed' | 'claude' | 'gemini'; export const PROVIDERS: readonly Provider[] = ['mixed', 'claude', 'gemini'];`
- `export const BACKEND_DISPLAY_NAMES: Readonly<Record<AgentBackendId, string>> = { claude: 'Claude', codex: 'Codex', agy: 'Gemini' };` — the one home for display naming (prompts can't import `agents/backend.ts` without a cycle through the new adapter).
- Presets as a table: `const ROLE_ASSIGNMENTS: Record<Provider, RoleAssignment> = { mixed: MIXED_ROLE_ASSIGNMENT, claude: CLAUDE_ROLE_ASSIGNMENT, gemini: GEMINI_ROLE_ASSIGNMENT }` where `GEMINI_ROLE_ASSIGNMENT` is `MIXED_ROLE_ASSIGNMENT` with every `'codex'` replaced by `'agy'` (author/reviewer/qa `claude`; spec_reviewer/implementer/cold_reviewer `agy`). `roleAssignmentFor(p) => ROLE_ASSIGNMENTS[p]`.
- `parseProvider`: accept `(PROVIDERS as readonly string[]).includes(value)`; error text `Invalid provider '<v>'. Accepted values: mixed, claude, gemini.` built from `PROVIDERS.join(', ')`, keeping the existing ` Codex-only mode is not supported yet.` suffix for `'codex'` (that `=== 'codex'` compares an input string, not a `Provider` — list it in the AC-2 handoff table).
- `providerRunsColdLens` → `const RUNS_COLD_LENS: Record<Provider, boolean> = { mixed: true, gemini: true, claude: false }`.
- agy matrix, mirroring `codexMatrix`'s built-in cells (mini → light, full → strong; `codexImplementEffort` is **not** read):

```ts
export const VALID_AGY_EFFORTS = ['low', 'medium', 'high', 'xhigh'] as const;
export type AgyEffort = (typeof VALID_AGY_EFFORTS)[number];
export type AgyPhase = 'spec_review' | 'implement' | 'code_review';
export type AgyModelConfig = { model: string; effort: AgyEffort };
export const AGY_DEFAULT_FAMILIES = { light: 'gemini-4-hydrogen', strong: 'gemini-4-neon' } as const;
type AgyCell = { tier: 'light' | 'strong'; effort: AgyEffort };
const AGY_CELLS: Record<AgyPhase, Record<TaskSize, AgyCell>> = {
    spec_review: { XS: { tier: 'light', effort: 'medium' }, S: { tier: 'light', effort: 'high' }, M: { tier: 'light', effort: 'high' }, L: { tier: 'light', effort: 'high' }, XL: { tier: 'strong', effort: 'high' } },
    implement:   { XS: { tier: 'light', effort: 'medium' }, S: { tier: 'light', effort: 'high' }, M: { tier: 'light', effort: 'high' }, L: { tier: 'light', effort: 'xhigh' }, XL: { tier: 'strong', effort: 'high' } },
    code_review: { XS: { tier: 'light', effort: 'high' }, S: { tier: 'light', effort: 'high' }, M: { tier: 'light', effort: 'high' }, L: { tier: 'strong', effort: 'high' }, XL: { tier: 'strong', effort: 'high' } },
};
```

  `PolicyConfig` gains optional `agyFamilyLight?: string; agyFamilyStrong?: string;` (optional so existing `PolicyConfig` literals in tests compile; defaults come from `AGY_DEFAULT_FAMILIES` inside the pure resolver). `PipelinePolicy` gains `agy: (phase: AgyPhase) => AgyModelConfig` returning `{ model: \`${family}-${cell.effort}\`, effort: cell.effort }` at `effectiveSize` (delicate → XL already). Also export `agyResolvableModelIds(config: PolicyConfig): string[]` — the sorted distinct ids across every phase × size cell (used by doctor) — and `isGeminiFamily(value: unknown): value is string` with the predicate from the Feasibility check. Keep the file side-effect-free.
- Add a comment block above `AGY_CELLS` like the one above `codexMatrix`, saying it mirrors the Codex built-in cells and ignores `codex.implement_effort`.

Fails without the change (tests): new rows in `tests/pipeline-policy.test.ts` — `parseProvider('gemini')` returns `'gemini'`; `parseProvider('x')` message contains `mixed, claude, gemini`; `roleAssignmentFor('gemini')` deep-equals the literal map; `requiredAgentBackends(roleAssignmentFor('gemini'))` deep-equals `['claude', 'agy']` (order from `AGENT_ROLES`); `providerRunsColdLens` true/true/false. A table-driven loop over all 15 phase × size cells with **literal** expected ids under defaults (`gemini-4-hydrogen-medium`, `gemini-4-hydrogen-high`, `gemini-4-hydrogen-xhigh`, `gemini-4-neon-high`), a delicate-M row resolving to the XL cell, distinct overrides (`agyFamilyLight: 'gemini-light-x'`, `agyFamilyStrong: 'gemini-strong-x'`) so a tier swap shows as a wrong literal, and a row with `codexImplementEffort: { L: 'low', XL: 'max' }` asserting every agy cell is unchanged. `agyResolvableModelIds` under defaults deep-equals the four ids. `isGeminiFamily` boundary rows: `''`, `'  '`, `'gemini-'`, `'Gemini-4-neon'`, `' gemini-4-neon'`, `'gemini-4-neon '`, `'claude-opus-5-5'`, `42` → false; `'gemini-4-neon'` → true.

### Step 2: agy config section, env precedence, Gemini-family rule

Files: `src/orchestrator/docs-freshness.ts`, `src/orchestrator/policy.ts`, [tests/run-task-agy-config.test.ts](tests/run-task-agy-config.test.ts)

- `docs-freshness.ts`: add `'agy'` to the top-level whitelist in `parseDocsFreshnessConfig` (`['docs_freshness', 'ship', 'codex', 'agy']`) — accepted for every provider. Add, next to the Codex section loader and in the same shape (`invalidAgy` / `unreadableAgy` message builders naming `"agy"` and the main checkout):

```ts
export interface AgySectionConfig { models: { light?: string; strong?: string } }
export type AgySectionLoad =
    | { ok: true; source: 'defaults' | 'file'; section: AgySectionConfig; unknownKeys: string[] }
    | { ok: false; message: string };
export function parseAgySection(raw: string): AgySectionLoad
export function loadAgySection(root: string): AgySectionLoad
```

  Rules: `agy` must be an object; unknown keys under it warn as `agy.<key>`; `agy.models` must be an object, unknown keys `agy.models.<key>`; `agy.models.light` / `.strong` must be a non-empty string (`!v.trim()` rejected) **and** pass `isGeminiFamily`, else `invalidAgy(\`"agy.models.light" must name a Gemini model family (a value starting with "gemini-", for example "gemini-4-hydrogen"); received ${JSON.stringify(v)}.\`)`. The family check sits in the parser so doctor and the run share one message.
- `policy.ts`: do **not** add the agy env vars to the module-level `config` object. Call `envModel('AGY_MODEL_LIGHT')` / `envModel('AGY_MODEL_STRONG')` inside `resolveAgyFamilies` and `agyEnvFamilyProblem`, so they are read at call time (`docs/patterns.md` "Env-override tests must set the env var after import"). Add:

```ts
export const AGY_ENV = { light: 'AGY_MODEL_LIGHT', strong: 'AGY_MODEL_STRONG' } as const;
export function agyEnvFamilyProblem(): string | null  // first env override that is set and fails isGeminiFamily → message naming the variable
export function resolveAgyFamilies(root = REPO_ROOT): { light: string; strong: string }  // env ?? config ?? AGY_DEFAULT_FAMILIES; dies on a bad section or env value
export function requireAgyConfig(root = REPO_ROOT): void  // validate section + env, warn unknown keys once (mirror requireCodexSection's warnedCodexKeys)
export function getAgyConfig(phase: AgyPhase, tasks: readonly TaskContext[], root = REPO_ROOT): AgyModelConfig
```

  Env message: `AGY_MODEL_STRONG must name a Gemini model family (a value starting with "gemini-", for example "gemini-4-neon"); received "claude-opus-5-5". Unset it or set a gemini- family, then re-run.` Re-export `BACKEND_DISPLAY_NAMES`, `PROVIDERS`, `VALID_AGY_EFFORTS`, `AgyPhase`, `AgyModelConfig` alongside the existing re-exports. The `agy` section is read from the main checkout only (`REPO_ROOT`), exactly as `getCodexConfig` does.

Fails without the change — [tests/run-task-agy-config.test.ts](tests/run-task-agy-config.test.ts), modelled on `tests/run-task-codex-config.test.ts` (spawned `runNodeInline` with a cleaned env, `writeRel(root, '.canon/config.json', …)`): one assertion per fallback link (`docs/lessons-learned.md` "blank model overrides" lesson): env set beats config; blank env (`AGY_MODEL_LIGHT=''`) with config set reaches config; blank env and no config reaches the default; config beats default — use distinct literals per tier (`gemini-env-light`, `gemini-cfg-strong`). Startup rejection: a gemini run (`runMainInline`/`runReviewLoopMain`-style spawn of `main` on a gemini-pinned task, or a direct `requireAgyConfig()` call in a spawned process — pick whichever existing helper reaches startup with fewest fixtures) with (a) `AGY_MODEL_STRONG=claude-opus-5-5` exits non-zero with stderr naming `AGY_MODEL_STRONG`, (b) `agy: { models: { light: 'claude-opus-5-5' } }` names `agy.models.light`, (c) `agy: 'x'` names `"agy"`, (d) `agy.models.light: 7` and `'  '` are rejected; (e) the same configs on a **mixed** and a **claude** task do not fail startup (dry-run is enough: `canon run <id> --dry-run`); (f) `agy.extra: 1` warns `agy.extra` on a gemini run and is silent on mixed. Also assert a gemini dry-run plan prints `Gemini / gemini-4-hydrogen-…` for spec_review/implement.

### Step 3: Unions, metrics note, live ticks

Files: `src/orchestrator/agents/errors.ts`, `src/orchestrator/types.ts`, `src/orchestrator/metrics.ts`, `templates/docs/pipeline-invocations.md`, `src/orchestrator/agents/stream.ts`

- `errors.ts`: `readonly agent: AgentBackendId;` (import the type) instead of `'claude' | 'codex'`.
- `types.ts:175`: metric `agent: AgentBackendId | \`claude:${string}\``. `Provider` / `AgentBackendId` already come from pipeline-policy, so the other unions update automatically.
- `metrics.ts:13` and `templates/docs/pipeline-invocations.md` (same skeleton sentence): `` …`claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, `agy --output-format stream-json` (`result.usage.total_tokens`) for agy. `` Keep both copies identical (grep the sentence in `tests/` for a pin before editing).
- `stream.ts` `formatLiveTick`: agy events use an `event` key, never `type`, so Codex/Claude ticks are unaffected. Add before `return null`:

```ts
const agyEvent = event.event;
if (agyEvent === 'init') return '  → agy session init';
if (agyEvent === 'step_update') {
    const step = (event.step_update ?? {}) as { step_type?: unknown; state?: unknown; tool_name?: unknown };
    if (step.step_type === 'tool' && typeof step.tool_name === 'string') return `  ${step.state === 'ACTIVE' ? '→' : '←'} ${step.tool_name}`;
}
```

Fails without the change: a `formatLiveTick` unit row (in `tests/run-task-safety-routing.test.ts` next to the AC-8 cases) feeding the two captured tool lines expects `  → read_file` / `  ← read_file`, `init` expects `  → agy session init`, a `user_input` step returns `null`.

### Step 4: agy adapter and three-way dispatch

Files: [src/orchestrator/agents/agy.ts](src/orchestrator/agents/agy.ts), `src/orchestrator/agents/backend.ts`, `src/orchestrator/agents/codex.ts`, `src/orchestrator/agents/claude.ts`

- `backend.ts`:
  - Move the result type here as lens-neutral `export type ColdReviewResult = { success: boolean; findings: string; durationMs: number };` and make `AgentBackend.coldReview` return `Promise<ColdReviewResult>`. `codex.ts` imports it (`import type`) and drops `ColdCodexReviewResult`; `claude.ts` needs no textual change beyond compiling (its `coldReview` rejects). Do not change `runColdCodexReview`'s argv or behavior.
  - `ColdReviewRequest` gains `range?: { baseSha: string; headSha: string; files: readonly string[] }` — "the pinned range; Codex ignores it".
  - Dispatch: `const BACKENDS: Record<AgentBackendId, AgentBackend> = { claude: claudeBackend, codex: codexBackend, agy: agyBackend }; return BACKENDS[roleBackendId(role, assignment)];`
  - Update the doc comment: Codex and agy warn and return a non-zero exit code; agy also reports exit 0 without a `SUCCESS` result as non-zero.
- `codex.ts`/`claude.ts` backends: `displayName: BACKEND_DISPLAY_NAMES.codex` / `.claude` (same strings).
- [src/orchestrator/agents/agy.ts](src/orchestrator/agents/agy.ts) — mirror `codex.ts` structure:

```ts
export const AGY_HEADLESS_FLAGS = ['--output-format', 'stream-json', '--dangerously-skip-permissions', '--mode', 'accept-edits'] as const;
export function agyHeadlessArgs(model: string, resumeId: string | null, prompt: string): string[] {
    return [...AGY_HEADLESS_FLAGS, '--model', model, ...(resumeId ? ['--conversation', resumeId] : []), '-p', prompt]; // -p must be last
}
export function agyInteractiveArgs(model: string, prompt: string): string[] { return ['--model', model, '--prompt-interactive', prompt]; }

type AgyStreamState = { sessionId: string | null; sawResult: boolean; resultStatus: string | null; response: string; tokens: number | undefined };
export function parseAgyLine(line: string, state: AgyStreamState): void  // pure, exported for unit tests
export async function runAgy(prompt, interactive, resumeId, model, effort, metricsContext?, cwd = REPO_ROOT, wrapForResume = true, options: { agyBinary?: string } = {}): Promise<AgyRunResult>
export async function runColdAgyReview(range: { baseSha; headSha; files }, model, effort, activeCwd, metricsContext?, options: { agyBinary?: string } = {}): Promise<ColdReviewResult>
export const agyBackend: AgentBackend
```

  - `parseAgyLine`: `JSON.parse` in try/catch (unparseable → ignored); `event === 'init'` with a non-empty string `conversation_id` sets `sessionId` (never take it from `result.conversation_id`, which is `""` on the observed `ERROR`); `event === 'result'` sets `sawResult = true`, then if `result` is an object: `resultStatus = typeof status === 'string' ? status : null`, `response = typeof response === 'string' ? response : ''`, `tokens = typeof usage?.total_tokens === 'number' ? total_tokens : undefined`; if `result` is not an object, `resultStatus = null`. Last `result` wins. Every other event (including unknown types) is ignored except for `formatLiveTick`.
  - `runAgy` prompt handling identical to `runCodex` lines 46-48: `makePromptArgSafe`, `toResumePrompt` when `resumeId && wrapForResume`, `${CODEX_HEADLESS}\n\n…` for non-interactive only. `info(resumeId ? \`Calling Gemini (agy, resuming ${resumeId.slice(0, 8)}...)...\` : 'Calling Gemini (agy)...')`, `info(\`Model: ${model} | Effort: ${effort}\`)`.
  - Interactive: print the same banner block as Codex with "Gemini" (`─── Opening interactive Gemini session ───`, plus one line: `Check that agy shows model ${model}; agy can fall back to another model in interactive mode.`), then `runCommandOrDie(options.agyBinary ?? 'agy', agyInteractiveArgs(model, effectivePrompt), { cwd })` — the synchronous inherit-stdio runner (`stdio: 'inherit'`, not detached) Codex uses; return the same zeroed result shape as Codex interactive. `resumeId` is not put in argv (Interpretation 3).
  - Headless: `streamProcess(options.agyBinary ?? 'agy', agyHeadlessArgs(...), { cwd, label: 'agy', onLine })` (detached, stdin ignored — `streamProcess` already does both). After it resolves: print `response` to stdout if non-empty (as Codex prints display chunks); spawn error / stall / signal → `throw new AgentSessionError({ agent: 'agy', kind, reason: 'agy session spawn error: …' | 'agy session stalled' | 'agy session received signal …' })`, `status = 'failed'`. Then:

```ts
let exitCode = result.exitCode ?? 1;
if (exitCode !== 0) { status = 'failed'; warn(`agy exited with status ${exitCode} — will verify phase completion via status.json.`); }
else if (!(state.sawResult && state.resultStatus === 'SUCCESS')) {
    status = 'failed'; exitCode = 1;
    warn(`agy exited 0 without a SUCCESS result (${state.sawResult ? `status ${state.resultStatus ?? 'unreadable'}` : 'no result event'}) — treating the run as failed; will verify phase completion via status.json.`);
}
return { exitCode, sessionId: state.sessionId, capturedStdout: result.capturedStdout, text: state.response, ... };
```

    `finally`: `recordMetric({ ...metricsContext, agent: 'agy', model, effort, durationMs, status, tokens: state.tokens })` when `metricsContext` is set — exactly one row per run (AC-8).
  - `runColdAgyReview`: render `promptColdReviewAgy({ baseSha, headSha, files })` (Step 5), `makePromptArgSafe`, **no** `CODEX_HEADLESS` (Interpretation 2), argv `agyHeadlessArgs(model, null, prompt)`, `cwd: activeCwd`, `label: 'agy cold review'`. `success = sawResult && resultStatus === 'SUCCESS' && exitCode === 0 && response.trim() !== '' && !spawnError && !stalled && !signal`; `findings = response`. Never throws for a failed run (the phase throws, as with Codex). One metrics row (`agent: 'agy'`, status from `success`). Check the prompt module import does not create a cycle: `prompts/index.ts` must not import anything under `agents/` (it doesn't today — keep it that way).
  - `agyBackend`: `id: 'agy'`, `displayName: BACKEND_DISPLAY_NAMES.agy`; `resolveConfig(phase, tasks)` throws `agy has no config for phase …` outside `spec_review | implement | code_review` (as `codexBackend`), else `getAgyConfig`; `run` maps the request exactly like `codexBackend.run` (pass `request.cwd`, `request.metricsContext`, `request.wrapForResume`); `coldReview(request)`: if `!request.range` return `{ success: false, findings: '', durationMs: 0 }` (fail closed; production always passes it), else `runColdAgyReview(request.range, cfg.model, cfg.effort, request.cwd, request.metricsContext)`.

Fails without the change: argv and stream tests in Step 12.

### Step 5: Prompts — role names, startup, foreman lens wording, pinned ranges, agy cold prompt

Files: `src/orchestrator/prompts/helpers.ts`, `src/orchestrator/prompts/index.ts`, `src/orchestrator/prompts/templates/code-review-foreman.md`, `src/orchestrator/prompts/templates/spec-review.md`, `src/orchestrator/prompts/templates/spec-review-reroute.md`, [src/orchestrator/prompts/templates/cold-review-agy.md](src/orchestrator/prompts/templates/cold-review-agy.md)

- `helpers.ts`: the agy implementer startup is the existing no-sandbox text. `const IMPLEMENTATION_STARTUP: Record<Provider, string> = { mixed: CODEX_STARTUP, claude: CLAUDE_IMPLEMENTER_STARTUP, gemini: CLAUDE_IMPLEMENTER_STARTUP }` and `implementationStartup = p => IMPLEMENTATION_STARTUP[p]`. Update the comment on `CLAUDE_IMPLEMENTER_STARTUP` to say it is the no-sandbox implementer startup used by claude and gemini. `toResumePrompt` already strips it (it's in the strip list) — no change needed; add a test asserting a gemini resumed implement prompt has no startup block.
- `index.ts`:
  - `roleHolder`: `BACKEND_DISPLAY_NAMES[roleAssignmentFor(state.provider)[role]]`.
  - `roleView`: replace `mixedProvider` with `crossFamily: providerRunsColdLens(state.provider)` (rename the variable in all three templates — same output) and `toolExamples` with `const TOOL_EXAMPLES: Record<Provider, string> = { mixed: 'Claude, Codex, canon, an LLM', claude: 'Claude, canon, an LLM', gemini: 'Claude, Gemini, canon, an LLM' }`.
  - Line 522 (reroute startup): `const RESUME_DROPS_REROUTE_STARTUP: Record<Provider, boolean> = { mixed: true, gemini: true, claude: false }` → `const startup = isResumedSession && RESUME_DROPS_REROUTE_STARTUP[state.provider] ? '' : implementationStartup(state.provider);`
  - Foreman lens view table, spread into `promptCodeReview`'s view:

```ts
type ColdLensView = { coldLabel: string; coldHeading: string; coldName: string; coldCli: string; coldRun: string; coldArchiveIsRecord: boolean };
const COLD_LENS_VIEW: Record<Provider, ColdLensView> = {
    mixed:  { coldLabel: 'cold-Codex',  coldHeading: 'Cold-Codex',  coldName: 'Codex',  coldCli: 'codex', coldRun: 'ran `codex review`',        coldArchiveIsRecord: true },
    gemini: { coldLabel: 'cold-Gemini', coldHeading: 'Cold-Gemini', coldName: 'Gemini', coldCli: 'agy',   coldRun: 'ran a Gemini cold review', coldArchiveIsRecord: false },
    claude: { coldLabel: 'cold-Codex',  coldHeading: 'Cold-Codex',  coldName: 'Codex',  coldCli: 'codex', coldRun: 'ran `codex review`',        coldArchiveIsRecord: false }, // claude renders no cold-lens block; coldArchiveIsRecord false keeps its round-record sentence
};
```

  - `promptCodeReview`: rename param `coldCodexFindings` → `coldFindings` (view keys `coldFindings` / `hasColdFindings`), add trailing optional `pin: { headSha: string; coldRange: string } | null = null`. View: `rangeEnd: pin?.headSha ?? 'HEAD'`, `coldRangePinned: pin !== null`, `coldRange: pin?.coldRange ?? ''`. If `state.provider === 'gemini'`-equivalent (use `PINS_REVIEW_ROUND[state.provider]`, a `Record<Provider, boolean>` exported from `index.ts` = `{ gemini: true, mixed: false, claude: false }`) and `pin` is null, throw `new Error('gemini code_review prompts need the pinned head SHA')` — a gemini render must never fall back to `HEAD`.
  - `export function promptColdReviewAgy(input: { baseSha: string; headSha: string; files: readonly string[] }): string` rendering the new template with `fileList` = `- \`path\`` lines, or `- (no files changed in this range)` when empty. Register `'cold-review-agy.md'` in `TEMPLATES`.
- `code-review-foreman.md` (every edit renders the old bytes for `mixed`; check against `promptCodeReview_round1`, `_roundN`, `_deltaRound`, `_fullSendOutOfScope`, `claude_code_review_round1/2` goldens):
  - Every `...HEAD` / `..HEAD` → `...{{{rangeEnd}}}` / `..{{{rangeEnd}}}` (lines 40, 45, 51, 55, 65, 110, 120).
  - `{{#mixedProvider}}`/`{{^mixedProvider}}` → `{{#crossFamily}}`/`{{^crossFamily}}`.
  - Inside cross-family blocks replace the literals: line 12 `the pre-obtained {{coldLabel}} findings … Do not run \`{{coldCli}}\` yourself.`; line 60 `## Injected {{coldHeading}} Findings`; line 63 `The orchestrator {{{coldRun}}} before spawning you. … These are unanchored: {{coldName}} reviewed adversarially … Do not re-run {{coldName}}; …`; line 74 `No {{coldLabel}} findings … a missing {{coldLabel}} lens …`; line 130 `The injected {{coldLabel}} findings … Do not spawn a {{coldName}} agent or shell out to {{coldName}} yourself.`; line 142 `cold-Claude and {{coldLabel}}`; line 144 `(cold-Claude and {{coldLabel}}) … {{coldName}} P-levels … \`Dismissed ({{coldLabel}}): <finding> - <reason>\``; line 146 `cold-Claude or {{coldLabel}} finding`; line 175 `\`Dismissed ({{coldLabel}}): ...\``. Use `{{{…}}}` for values containing backticks (`coldRun`).
  - Lines 64-69 (what the cold lens reviewed) — wrap the existing two scope sections, each tag on its own line so Mustache strips it:

```
{{#coldRangePinned}}
For this round, {{coldLabel}} reviewed `{{{coldRange}}}`.
{{/coldRangePinned}}
{{^coldRangePinned}}
{{#isDeltaScope}}
For this round, cold-Codex reviewed only `{{{deltaBase}}}..{{{rangeEnd}}}`.
{{/isDeltaScope}}
{{^isDeltaScope}}
For this round, cold-Codex reviewed the full task diff against `{{{baseBranch}}}`.
{{/isDeltaScope}}
{{/coldRangePinned}}
```

  - Line 170: `{{#coldArchiveIsRecord}}The numbered cold-Codex archive header is the machine-readable record.{{/coldArchiveIsRecord}}{{^coldArchiveIsRecord}}The orchestrator writes the numbered round record with the machine-readable scope header.{{/coldArchiveIsRecord}}` (claude and gemini both get the round-record sentence — gemini writes `review-round-N.md`).
- `spec-review.md:45` and `spec-review-reroute.md:20`: `{{#crossFamily}}**Cross-review rule**: No agent reviews its own output. Claude writes specs → {{specReviewer}} reviews specs. {{implementer}} writes code → Claude reviews code.{{/crossFamily}}{{^crossFamily}}…unchanged…{{/crossFamily}}`.
- [src/orchestrator/prompts/templates/cold-review-agy.md](src/orchestrator/prompts/templates/cold-review-agy.md) — spec-blind, names only SHAs, contains no `HEAD` and no branch name, and no case-insensitive `codex`:

```
You are a cold code reviewer for {{projectName}}. Review one commit range adversarially. You have no spec, plan, or task context, and you must not look for any.

Review range: `{{{baseSha}}}..{{{headSha}}}`. Inspect it with `git diff {{{baseSha}}}..{{{headSha}}}`. For surrounding context, read files as they are at the reviewed commit with `git show {{{headSha}}}:<path>`. Review only this range: do not diff against a branch name, the working tree, or the current checkout.

Changed files in this range:
{{{fileList}}}

Rules:
- Do not open, list, or search anything under `tasks/`.
- This is a read-only review. Do not create, modify, or delete any file, and do not run any command that changes the repository or the working tree (no commit, checkout, switch, reset, stash, add, or restore).
- Report correctness bugs, missed cases, broken contracts, and behavior changes without a test. Skip wording and style.
- You may search other code files for guards, checks, or invariants that the changed code should mirror.

Output: one entry per finding, most severe first, each starting with a line in this format:
[P1] <short title> — <path>:<line>
followed by a short explanation that names the concrete input or state and the wrong result. Use P1 for data loss, security, or a broken core path; P2 for a real bug on a narrower path; P3 for a minor defect. If you find nothing, reply with exactly: No findings.
```

  `projectName` comes from `config.projectName` (as other prompts).

Fails without the change: Step 12 prompt tests and goldens.

### Step 6: Merge-base resolver and the gemini code_review round

Files: `src/orchestrator/git.ts`, `src/orchestrator/phases/code-review.ts`

- `git.ts`: `export function resolveMergeBase(baseRef: string, headSha: string, cwd: string): string | null` — `gitSafeAt(cwd, 'merge-base', baseRef, headSha)`; return the trimmed stdout only when `ok` and it matches `/^[0-9a-f]{40,64}$/`, else `null` (no merge base exits 1; a bad ref exits 128 — both `null`).
- `code-review.ts`:
  - Add `resolveMergeBase: typeof resolveMergeBase` to `CodeReviewPhaseDeps` and `defaultDeps`.
  - `const PINS_REVIEW_ROUND` — import from `prompts/index.ts` (Step 5) so prompt and phase share one table.
  - Replace the `if (providerRunsColdLens(state.provider)) { … } else { … }` block with a switch on the cold backend:

```ts
const coldBackendId = providerRunsColdLens(state.provider) ? roleAssignmentFor(state.provider).cold_reviewer : null;
let pin: { headSha: string; coldRange: string } | null = null;
switch (coldBackendId) {
    case 'codex': /* existing body unchanged */ removeTaskFile(tasks, 'review-cold-agy.md'); break;
    case 'agy': pin = await runAgyColdLens(...); break;
    case 'claude': throw new Error('claude has no cold-review lens');
    case null: /* existing neutral body unchanged */ removeTaskFile(tasks, 'review-cold-agy.md'); break;
    default: { const unreachable: never = coldBackendId; throw new Error(`unknown cold backend ${String(unreachable)}`); }
}
```

  - `runAgyColdLens` (local function, same file):
    1. `const baseSha = scope.scope === 'full' ? deps.resolveMergeBase(baseBranch, headSha, activeCwd) : scope.base;` — delta's base is the previous reviewed SHA that scope selection already verified (`prevRecord.exists`).
    2. `if (!baseSha) throw new AgentSessionError({ agent: 'agy', kind: 'exit_code', reason: \`cold-Gemini review could not be obtained for task(s) ${ids}: the merge base of '${baseBranch}' and the reviewed commit ${headSha} could not be resolved, so no pinned review range exists. Check that '${baseBranch}' shares history with the task branch — the code_review phase has not advanced.\` })` — before `coldReview`, so agy is never launched; no artifact is written.
    3. `const files = deps.getPathsInRange(\`${baseSha}..${headSha}\`, activeCwd);` — `null` throws the same way with `the changed-file list for ${baseSha}..${headSha} could not be read`.
    4. `coldBackend.coldReview({ role: 'cold_reviewer', phase: 'code_review', tasks, baseBranch: scope.base, cwd: activeCwd, metricsContext, range: { baseSha, headSha, files } })`.
    5. `!success` → `throw new AgentSessionError({ agent: 'agy', kind: 'exit_code', reason: \`cold-Gemini review could not be obtained for task(s) ${ids} (no SUCCESS result / empty response / spawn error / stall / signal). Re-run when agy is available — the code_review phase has not advanced.\` })`.
    6. Per task: write `review-cold-agy.md` (verbatim findings); write the numbered `review-cold-agy-run-N.md` through a local `writeAgyFindingsRun(taskDir, findings)` (scan `/^review-cold-agy-run-(\d+)\.md$/`, numeric max + 1, write findings verbatim, **no header**); `fs.rmSync(…'review-cold-codex.md', { force: true })`; `deps.writeRoundRecord(taskDir, { round: roundN, reviewedSha: headSha, scope: scope.scope, base: scope.base, reason: scope.reason })` (same header as the claude path, so delta lookup is unchanged).
    7. `info(\`→ cold-gemini review (${ids}): ${s}s\`)`; return `{ headSha, coldRange: \`${baseSha}..${headSha}\` }`.
  - Foreman diff: `const scopedDiff = scope.scope === 'delta' ? null : PINS_REVIEW_ROUND[state.provider] ? deps.getScopedDiffInRange(\`${baseBranch}...${headSha}\`, activeCwd) : deps.getScopedDiff(baseBranch, activeCwd);` — mixed/claude keep the existing call.
  - Pass `pin` as the new last argument to `promptCodeReview`.
  - The stale-file rule: the codex and no-lens branches remove `review-cold-agy.md`; the agy branch removes `review-cold-codex.md`.

Fails without the change: Step 12 `run-task-code-review.test.ts` cases (HEAD-move, merge-base-null, file-list, ordering, stale files).

### Step 7: Phase branch sites, session state, task CLI

Files: `src/orchestrator/phases/spec-review.ts`, `src/orchestrator/phases/implement.ts`, `src/orchestrator/state.ts`, `src/task/index.ts`

- `spec-review.ts:103`: `const RESUMED_REVIEW_IS_RE_REVIEW: Record<Provider, boolean> = { mixed: true, gemini: true, claude: false };` → `resumeId !== null && (RESUMED_REVIEW_IS_RE_REVIEW[state.provider] || specReviewCheck.count > 0)`.
- `implement.ts:104`: `const RESUMES_PARKED_IMPLEMENT: Record<Provider, boolean> = { claude: true, mixed: false, gemini: false };` → `RESUMES_PARKED_IMPLEMENT[state.provider] && resumeId !== null && …`.
- `state.ts`: `storedSessionBackend(...): AgentBackendId` (the stored field is already typed `AgentBackendId`). Compatibility logic stays a value comparison, which already treats `agy` like any other tag; untagged sessions keep `MIXED_ROLE_ASSIGNMENT` attribution.
- `task/index.ts`:
  - `TASK_SET_FIELD_VALUES.provider: PROVIDERS` (import from policy); help text at line 36: `` `canon task set <id> provider <mixed|claude|gemini>` ``.
  - Line 1123: `const RESET_CLEARS_SPEC_REVIEWER: Record<AgentBackendId, boolean> = { claude: true, codex: false, agy: false };` → `if (RESET_CLEARS_SPEC_REVIEWER[storedSessionBackend(status, 'spec_reviewer')]) clearSessionPair(status, 'spec_reviewer');`
  - Grep the rest of the file for other provider value lists or redirect text (`mixed`, `claude`) and add `gemini`.

### Step 8: main.ts — exit tracking, crash/park/retry text, deps, startup

Files: `src/orchestrator/main.ts`

- Replace `let lastCodexExitStatus = 0;` with `let lastAgentExitStatus = 0; let lastAgentExitBackend: AgentBackendId = 'codex';` and a table:

```ts
const EXIT_STATUS_TRACKING: Record<AgentBackendId, { name: string; crashCauses: string } | null> = {
    claude: null, // throws AgentSessionError instead
    codex: { name: 'Codex', crashCauses: 'out-of-credits, auth, network, or an MCP crash' },
    agy: { name: 'agy', crashCauses: 'agy sign-in (run one interactive `agy` session), model availability (check `agy models`), or network' },
};
```

  `setLastCodexExitStatusForTest(status: number, backend: AgentBackendId = 'codex')` sets both (existing callers unchanged). Line 5180: `const tracked = phaseResult?.agent ? EXIT_STATUS_TRACKING[phaseResult.agent] : null; lastAgentExitStatus = tracked ? (phaseResult?.exitCode ?? 0) : 0; if (tracked && phaseResult?.agent) lastAgentExitBackend = phaseResult.agent;`. Keep `shouldParkCrashedReview(phase, exitStatus)` as is (rename the parameter only).
- Lines 4629-4640 and 4706: build the text from `const t = EXIT_STATUS_TRACKING[lastAgentExitBackend]` (non-null whenever the status is non-zero): `${t.name} exited with status …`, `${t.name} spec review exited with status … and did not complete …`, `This is typically caused by ${t.crashCauses}.`, the park `reason` `… Fix the cause (${t.crashCauses}), then re-run …`, and `Phase '${phase}' completed despite ${t.name} exit status … (likely MCP warnings). Continuing.` — for agy drop "(likely MCP warnings)" by adding a `completedNote` field to the table (`codex: ' (likely MCP warnings)'`, `agy: ''`). Every Codex string must stay byte-identical (existing tests assert them).
- Line 4453 (retry text): `const RETRY_COMMIT_LINE: Record<Provider, string> = { claude: '…(write the artifact if missing; the orchestrator owns commits), then run:', gemini: <same as claude>, mixed: '…(write the artifact if missing, commit if needed), then run:' }`.
- Lines 4527-4529 (park): `const PARK_CAUSES: Record<AgentBackendId, string> = { claude: 'auth, budget — raise `CLAUDE_BUDGET`, network', codex: 'auth, credits/quota, network', agy: 'agy sign-in — run one interactive `agy` session, model availability — check `agy models`, network' }`; `recovery = \`Fix the cause (${PARK_CAUSES[error.agent]}), then re-run \\\`${rerun}\\\`.\`` (claude/codex text byte-identical). `const RETAINS_FAILED_SESSION_ON_PARK: Record<Provider, boolean> = { claude: true, mixed: false, gemini: false }` replaces `providerForTasks(taskIds) === 'claude'`. Keep the `error.agent === 'claude'` check: it guards the session tag written by `storeSessionId(…, 'claude')`, so list it in the AC-2 handoff table with that reason.
- Line 4892: `const DEP_LABELS: Record<AgentBackendId, string> = { claude: 'Claude Code CLI', codex: 'Codex CLI', agy: 'Antigravity CLI (agy)' }`.
- Startup (after line 5004 `requireCodexSection`): `if ((!cliArgs.ship || cliArgs.dryRun) && runProvider !== null && splitPolicy.requiredAgentBackends(splitPolicy.roleAssignmentFor(runProvider)).includes('agy')) splitPolicy.requireAgyConfig();` — plain `--ship` never reaches it (`runProvider` stays `null` when `shipping`), and `checkDeps(shipping ? [] : …, skipAgentDeps)` already skips binaries for `--ship`.
- Re-run the AC-2 grep after this step; every remaining hit gets a row in the handoff table with its reason (expected leftovers: `parseProvider`'s `'codex'` input check, `error.agent === 'claude'` session-tag guard, anything comparing stream event fields).

### Step 9: CLI dependencies and doctor

Files: `src/cli/deps.ts`, `src/cli/commands/doctor.ts`

- `deps.ts`: `const INSTALL_HINTS: Record<AgentBackendId, string> = { claude: 'npm install -g @anthropic-ai/claude-code', codex: 'npm install -g @openai/codex', agy: 'install the Antigravity CLI (agy) from Google, then sign in once with an interactive `agy` session' }`; `installHint: INSTALL_HINTS[cmd]` (type the map over `AgentBackendId`).
- `doctor.ts`, in `doctorCmd`, gated on `requiredAgents.has('agy')` (never true for mixed/claude, so their output is unchanged; `agentBackendsEveryProviderNeeds()` still yields `{claude}`):
  - env: `checkBinary('agy', true, INSTALL_HINTS.agy)` (export the map from `deps.ts`);
  - config: `checkAgyConfig(cwd)` and, when `agy` is on PATH, `checkAgyModels(cwd)`.
  - `export function checkAgyConfig(root)`: `loadAgySection` + `agyEnvFamilyProblem()`; fail with the message naming the variable/key; warn on unknown keys; pass `"main checkout's .canon/config.json agy section is valid"` / defaults text, mirroring `checkCodexConfig`.
  - `export function checkAgyModels(root, run = spawnSync)`: compute ids via `agyResolvableModelIds({ ...policyConfig(), agyFamilyLight, agyFamilyStrong })` using `resolveAgyFamilies`-equivalent logic that does **not** die (skip this check when `checkAgyConfig` failed). Run `agy models` (`cwd: root`, `encoding: 'utf8'`, `stdio: ['ignore', 'pipe', 'pipe']`); non-zero exit or spawn error → fail `agy models exited with status N: <stderr first line>`. Parse stdout as described under "Verified agy captures". Missing ids → fail listing each as `<id> (override: AGY_MODEL_LIGHT or agy.models.light)` / strong equivalent. Pass detail: `all N Gemini model ids canon resolves are listed in agy's model catalog (listing does not confirm sign-in; sign in once with an interactive \`agy\` session)`. Never mention stderr's sign-in diagnostic as a pass/fail input.
  - Codex binary/trust/sandbox checks are already gated on `requiredAgents.has('codex')`; leave them.

### Step 10: docs-refs exemption and canon templates

Files: `scripts/docs-refs-check.mjs`, `templates/scripts/docs-refs-check.mjs`, `.canon/templates/review.md`, `templates/.canon/templates/review.md`, `.canon/templates/handoff.md`, `templates/.canon/templates/handoff.md`, `.canon/README.md`, `templates/.canon/README.md`

- `scripts/docs-refs-check.mjs:524`: add `/^tasks\/[^/]+\/review-cold-agy(?:-run-\d+)?\.md$/.test(relPath) ||` beside the Codex pattern, and extend the comment at line 505. Edit the root copy, run `npm run sync-templates`, verify `npm run sync-templates:check`.
- `review.md:7,81`: name the gemini third lens: "In mixed mode a third, cold-Codex lens …; with the gemini provider the third lens is cold-Gemini, from agy; …" and "`Dismissed (cold-Codex)` in mixed mode, or `Dismissed (cold-Gemini)` with the gemini provider".
- `handoff.md:33`: "Codex CLI applies in mixed mode only; the gemini provider records no agy version (the provenance stamp is unchanged)."
- `.canon/README.md`: add the `agy` config section (`agy.models.light` / `.strong`, `gemini-` families only, main checkout only, validated only for gemini) and the permission caveat (headless runs pass `--dangerously-skip-permissions --mode accept-edits`; deny rules must not block canon, git or test commands; no sandbox).
- Sync mirrors with `npm run sync-templates` after editing roots.

### Step 11: Docs, skills, README, AGENTS

Files: `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`, `docs/product-context.md`, `docs/architecture.md`, `docs/codebase-map.md`, `docs/patterns.md`, `docs/decisions.md`, `README.md`, `AGENTS.md`, `.claude/skills/canon-spec/SKILL.md`, `templates/.claude/skills/canon-spec/SKILL.md`, `.claude/skills/canon-pipeline/SKILL.md`, `templates/.claude/skills/canon-pipeline/SKILL.md`, `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md`, `.claude/skills/canon-init/SKILL.md`, `templates/.claude/skills/canon-init/SKILL.md`, `.claude/skills/canon-inline-review/SKILL.md`, `templates/.claude/skills/canon-inline-review/SKILL.md`

Start from the AC-16 grep (today: `src/lib/pipeline-policy.ts:420,428`, `src/task/index.ts:36`, `docs/product-context.md:51`, `docs/pipeline-orchestrator.md:267,309`, `templates/docs/pipeline-orchestrator.md:267,309`, `README.md:81`, plus the dated `CANON_PROVIDER` entry in `docs/decisions.md:547`, which stays). Then grep each file for `Codex`, `cold-Codex`, `CANON_PROVIDER`, `provider` and update every restatement of the provider set or the mixed role split:

- `docs/pipeline-orchestrator.md` (root is canon-managed; edit root, then `npm run sync-templates`): Provider Selection (gemini row and role split), agy matrix table and config/env (`AGY_MODEL_LIGHT` / `AGY_MODEL_STRONG`, `agy.models.*`, `gemini-` families), headless flags and interactive terminal/model-fallback caveat, cold lens (pinned range; foreman full range is `<base branch>...<pinned SHA>` and **a base-branch advance that incorporates task commits during the round can change that diff** — Contradiction 1), doctor gating (catalog presence only, sign-in instruction), env-vars table, crashed-park paragraph (agy exit codes; exit 0 without `SUCCESS` counts as failed), agent-session failure text, `reset-spec-review` row (agy reviewer sessions retained like Codex's).
- `docs/product-context.md`: Provider glossary row and roadmap line.
- `docs/architecture.md`, `docs/codebase-map.md`: provider values; [src/orchestrator/agents/agy.ts](src/orchestrator/agents/agy.ts) entry; new template; `resolveMergeBase`.
- `docs/patterns.md`: "Every agent invocation path must carry each request flag" lists `runAgy`'s interactive/fresh/resumed builders and `runColdAgyReview`; "A non-zero agent exit is not a completed review" covers agy (and exit 0 without `SUCCESS`); the Worktree-runs operator-policy exception and Pure Policy section mention the `agy` section; Trigger Table row for `pipeline-policy.ts` lists [tests/run-task-agy-config.test.ts](tests/run-task-agy-config.test.ts).
- `docs/decisions.md`: one new dated entry (2026-12-02) covering roles, naming, branch rule, headless flags and pinned `accept-edits`, the `SUCCESS` rule, no enforced read-only, Gemini-only override families, catalog-only doctor check, pinned cold-review range and pinned gemini round (with the base-advance caveat), cold-lens records.
- `README.md`: Providers paragraph, prerequisites, doctor, config example with an `agy` section, roadmap lines.
- `AGENTS.md`: Roles table row/note for gemini (Gemini via agy on spec review, implementation, cold lens).
- Skills (root `.claude/skills/*` are canon-managed: edit root, sync mirrors): provider mentions include gemini; `recovery.md` cold-lens recovery covers a cold-Gemini park (sign-in, `agy models`, `AGY_MODEL_STRONG` to Hydrogen when Neon fails); `canon-inline-review` no-Codex guidance covers gemini adopters (agy is the cross-model reviewer when Codex is absent — wording only, no new mechanism).
- Every doc that states the AC-16 caveats lists: headless `--dangerously-skip-permissions` + `--mode accept-edits`; interactive uses saved settings and may fall back to another model (check the model shown); gemini code_review pins every lens's diff range to the reviewed head; deny rules must not block canon, git or tests; no sandbox; cold lens read-only by prompt only; doctor checks the catalog, not sign-in; canon pins only model, permission flag and mode.
- Run `npm run docs-refs-check` and `npm run sync-templates:check`.

### Step 12: Tests, fixtures, CI

Files: `tests/run-task-safety-helpers.ts`, `tests/run-task-ship-helpers.ts`, `.github/workflows/ci.yml`, `tests/agent-backend.test.ts`, `tests/agent-prompt-argv.test.ts`, `tests/run-task-safety-providers.test.ts`, `tests/run-task-safety-routing.test.ts`, `tests/run-task-safety-base-drift.test.ts`, `tests/run-task-code-review.test.ts`, `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json`, `tests/run-task-validation.test.ts`, `tests/task-cli.test.ts`, `tests/completion.test.ts`, `tests/completion.golden.json`, `tests/cli.test.ts`, `tests/docs-refs-check.test.ts`

Follow `docs/patterns.md` "Slow Test Discipline": add rows to existing loops where the scenario matches; new tests only for distinct outcomes.

- **Fake agy** (`run-task-safety-helpers.ts` invocation-logging tools at line 282, the `codex` fake near line 347 and 1661, and `run-task-ship-helpers.ts:69`): a `#!/bin/sh` fake `agy` that logs like the others, treats `--conversation` as resume, runs the completer like the codex fake, and by default prints the captured `init` line with `conversation_id ${FAKE_AGY_CONVERSATION_ID:-fake-agy-session}` and a `SUCCESS` `result` line (`response` `ok`, `usage.total_tokens` 10). Env knobs: `FAKE_AGY_RESULT` = `omit` | `CANCELED` | `ERROR` | `garbage` (an unparseable line) | `nonobject` (`"result":"x"`), `FAKE_AGY_EXIT` (exit code), `FAKE_AGY_RESPONSE`. Handle `--version` and `models` (print the default ids in `<id>\t<name>` form, overridable by `FAKE_AGY_MODELS`). Copy event lines from the captures above, not hand-written shapes.
- **CI** (`.github/workflows/ci.yml:125`): add `printf '#!/bin/sh\necho agy-shim\n' > "$SHIM_DIR/agy"` and `chmod +x` it with the others.
- **AC-1/AC-12**: Step 1 and Step 2 rows.
- **AC-3** (`tests/agent-backend.test.ts`): loop roles under `roleAssignmentFor('gemini')` asserting `agentBackendFor(role, …).id` (`agy` for spec_reviewer/implementer/cold_reviewer, `claude` otherwise) and `displayName` (`Gemini`/`Claude`). Branch outcomes: spec_review re-review prompt prefix appears for a resumed gemini review with `count === 0`, and not for claude (today's `provider !== 'claude'` already yields this for gemini, so the row pins the table rather than failing before the change); implement park-resume is false for gemini with a blocked implement and a stored session (fails if gemini were mapped like claude); failed-session retention: parking a gemini implement on `AgentSessionError({ agent: 'agy', kind: 'stalled', sessionId: 's1', … })` leaves `sessions.implementer` unset, as mixed does (a behavioral pin; it also passes if gemini were mapped `true`, because the `error.agent === 'claude'` guard blocks it — say so in the handoff); retry text: `retryAgentForPhase` on a gemini task with a fake agy captures the prompt — contains `the orchestrator owns commits`, not `commit if needed` (fails without `RETRY_COMMIT_LINE.gemini`, since today non-claude gets "commit if needed"); park hint names `agy sign-in` (fails today: `credits/quota`).
- **AC-5** (`tests/task-cli.test.ts`, `tests/completion.test.ts`, `tests/completion.golden.json`): `CANON_PROVIDER=gemini canon task new` pins `"provider": "gemini"`; `canon task set <id> provider gemini` on a mixed task with a `codex`-tagged implementer and `claude`-tagged reviewer clears only the implementer; completions list `mixed claude gemini` (regenerate only the provider value lists in the golden; every other key byte-identical). Remember the completion tests skip without zsh/fish/tcsh — check expected values by hand and record skipped shells as CI-only in the handoff.
- **AC-6**: `tests/task-cli.test.ts` reset-spec-review case with an `agy`-tagged spec_reviewer session keeps the pair and tag (fails today: only `claude` clears, so it would pass — pair it with the existing claude-clears case to pin the table; the agy row fails if `agy` were mapped `true`); session-tag test in `tests/agent-backend.test.ts`: `storeSessionId(..., 'agy')` then `usableSessionId` returns it under the gemini assignment and `null` (clearing) under mixed; `tests/run-task-validation.test.ts` row: `validateStatus` and `readStatus` accept `session_backends: { spec_reviewer: 'agy' }` and `phases.implement.agent: 'agy'` (guard row — cannot fail without the change; say so in the handoff).
- **AC-7/AC-7b** (`tests/agent-prompt-argv.test.ts`): extend the agent loop with `agy` (fake prints the captured init + SUCCESS lines) for `fresh`, `resumed`, `interactive`, `interactive-resumed`, `unwrapped`; assert the full argv literally per the AC-7 table (`-p` last, `--conversation <sid>` only on resumed headless, no `--effort`/`--sandbox`/`--settings`, `--mode` only as `--mode accept-edits` in headless, interactive has neither flag) and `cwd` (log `process.cwd()`). Cold review: call `runColdAgyReview` and assert the fresh headless argv. Transport: a fake agy that does `read line` from stdin and echoes `got:<line>` — `runAgy(..., interactive=true)` with the test supplying stdin (spawn a child `node` process that runs `runAgy` with `stdio: ['pipe', …]` and writes a line) sees the line; a headless run sees EOF immediately (`read` fails → fake prints `eof`).
- **AC-8** (`tests/run-task-safety-routing.test.ts`, mirroring the Codex failure-ladder tests): table over fake streams → expected `{ exitCode, sessionId, text, warned }`: captured SUCCESS + exit 0 → 0; ERROR + exit 1 → 1, no throw; init-only + exit 0 → non-zero + warning; `CANCELED` + exit 0 → non-zero; unknown status `WEIRD` → non-zero; unparseable result line → non-zero; `nonobject` → non-zero; SUCCESS + exit 3 → 3; spawn error, stall and signal throw `AgentSessionError` with `agent: 'agy'` — add `agy` rows to the existing scenario table at `tests/run-task-safety-routing.test.ts:682` (it spawns with `PIPELINE_STALL_TIMEOUT_MS: '1'` for the stall row; match `/agy session stalled/` etc.); an unknown event line is ignored; each run writes exactly one metrics row with `agent: 'agy'`, model and effort (use `CANON_METRICS_FILE_OVERRIDE`).
- **AC-9** (`tests/run-task-safety-base-drift.test.ts` next to lines 840/896): call `setLastCodexExitStatusForTest(1, 'agy')` on a gemini-pinned task with spec_review `in_progress` and a prior checked verdict → parked, reason contains `agy spec review exited with status 1` and `agy sign-in`, no `Codex` (fails today: reason names Codex). The missing-result variant goes end-to-end through `runMainInline` with `FAKE_AGY_RESULT=omit` and exit 0 (fails without the `SUCCESS` rule: exit 0 would set status 0 and the stale verdict would be recovered). Recorded-done + `setLastCodexExitStatusForTest(1, 'agy')` advances with `completed despite agy exit status 1`. Implement retry (`tests/run-task-safety-routing.test.ts`): a gemini implement whose fake agy emits init (`FAKE_AGY_CONVERSATION_ID=agy-impl-1`) then exits 1 without completing; assert the second agy argv equals the resumed headless form with `--conversation agy-impl-1` and its prompt contains `the orchestrator owns commits` and not `commit if needed`.
- **AC-10/AC-4** (`tests/run-task-prompts.test.ts`, golden): add gemini keys only — `gemini_spec_review`, `gemini_implement`, `gemini_qa`, `gemini_code_review_round1`, `gemini_code_review_round2` (render with `pin: { headSha: 'f'.repeat(40), coldRange: \`${'e'.repeat(40)}..${'f'.repeat(40)}\` }`); generate them with the file's existing golden-update mechanism, then `git diff tests/run-task-prompts.golden.json` must show only added keys. A no-`codex` test renders gemini spec_review, implement (fresh, revisions, reroute fresh and resumed), plan, qa and foreman rounds 1/2 from fixtures with no `codex` in injected content and asserts `!/codex/i.test(text.replaceAll('review-cold-codex.md', ''))`, that the implementer/spec reviewer are named `Gemini`, the cold lens `cold-Gemini`, the implement startup contains `the orchestrator owns commits` and not `sandbox`, and a resumed gemini reroute has no startup block. Add gemini to the existing `for (const provider of ['mixed', 'claude'] as const)` adopter-neutral loop (line 557).
- **AC-11 foreman ranges** (`tests/run-task-prompts.test.ts`): gemini foreman renders with pin `P` and base branch `main`: full + no injected diff → contains `` `git diff main...P` ``; full + truncated diff → no `HEAD` range; delta (`deltaBase = D`) with injected, truncated and missing delta → `` `D..P` `` in the header and instructions and `` `git diff main...P` `` for the anchored lens; cold statement contains `` cold-Gemini reviewed `C..P` ``. Every render: `!/\.\.\.?HEAD\b/.test(text)` and `text.includes(P)`. A gemini render without `pin` throws.
- **AC-11 phase** (`tests/run-task-code-review.test.ts`): add `resolveMergeBase` to `makeDeps` (stub returning `'c'.repeat(40)`) and `realGitDeps` (real). New cases, using a gemini `makeState` and a fake cold backend that captures the `ColdReviewRequest` (or a fake agy binary capturing the prompt for one case):
  1. Ordering and records: cold review runs before the foreman (events), writes `review-cold-agy.md`, `review-cold-agy-run-1.md` (verbatim, no `<!--` header), `review-round-1.md` with `reviewed_sha` = pinned head, and the foreman prompt contains `Injected Cold-Gemini Findings` and the findings.
  2. **Pin holds when HEAD moves** (real git, modelled on line 1728): wrap `deps.resolveMergeBase` so it first commits a new `src/added-late.ts`, then delegates. Assert the captured request `range.headSha` = original head, `range.files` omits `src/added-late.ts`, the agy prompt (render via `promptColdReviewAgy(request.range)`) has the original SHA and no `HEAD`, `findColdCodexArchiveForRound(…, 1).reviewedSha` = original head, and the foreman prompt's injected diff omits `added-late` (fails without the pinned foreman diff: `getScopedDiff` reads live `HEAD`).
  3. Merge base unresolvable: `resolveMergeBase: () => null` → `AgentSessionError` with `agent: 'agy'` and a `cold-Gemini` reason, `coldReview` never called, reviewer `run` never called, no `review-cold-agy*.md` and no round record written.
  4. Cold failure (`success: false`) → same throw before the foreman; failed file-list probe (`getPathsInRange` → `null` for the pinned range) → same.
  5. Stale files: a gemini round removes a pre-existing `review-cold-codex.md`; a mixed and a claude round remove a pre-existing `review-cold-agy.md`.
  6. Delta across a mixed → gemini switch: round-1 `review-cold-codex-run-1.md` record present, round 2 under gemini picks delta with base = recorded SHA (existing cold-vs-neutral rules) and the request's `range.baseSha` equals it.
- **AC-13** (`tests/cli.test.ts` doctor cases with fake binaries): gemini + no `agy` → fail with the Antigravity hint; fake `agy models` missing `gemini-4-neon-high` → fail naming it and `AGY_MODEL_STRONG`; `models` exits 2 → fail reporting the exit; catalog lists everything **and** stderr says not logged in → pass, detail says listed in the catalog, does not say signed in, includes the interactive sign-in instruction; `AGY_MODEL_STRONG=claude-opus-5-5` with a catalog listing `claude-opus-5-5-high` → fail naming `AGY_MODEL_STRONG`; `AGY_MODEL_STRONG=gemini-4-neon-high` → fail naming the missing `gemini-4-neon-high-high` and `AGY_MODEL_STRONG`; Codex binary/trust/sandbox checks absent. Mixed and claude doctor output unchanged (existing tests). `tests/agent-backend.test.ts`: `checkDeps(available, 'gemini')` requires `agy` with the hint.
- **AC-14** (`tests/run-task-safety-providers.test.ts` next to line 310): plain `canon run <id> --ship` on a gemini-pinned task with no `agy` on PATH spawns no agent and fails no agy check (and an invalid `AGY_MODEL_STRONG` does not stop it). Add `gemini` to the provider loops in that file where they iterate providers.
- **AC-15** end-to-end (`tests/run-task-safety-providers.test.ts`): one full-tier gemini task from spec_review through code_review with the fake binaries, asserting the agent log reads `agy` (spec_review), `claude` (plan), `agy` (implement), `agy` (cold review), `claude` (foreman) and the task reaches qa. The fake completer indexes `FAKE_AGENT_COMPLETE_SEQUENCE` by invocation count, so the cold agy call takes a sequence slot: mirror how an existing mixed run through code_review sets the sequence for its cold Codex call (check `PHASE_ORDER` in `src/orchestrator/types.ts`).
- **docs-refs** (`tests/docs-refs-check.test.ts`): `tasks/x/review-cold-agy.md` and `tasks/x/review-cold-agy-run-2.md` with a broken backticked path produce no finding; a sibling `notes-x.md` still does.

### Step 13: Build and validate

Files: `dist/cli/index.js`, `dist/orchestrator/run-task.js`

Run, in order, and record each result in the handoff: `npm run build`, `npm run type-check`, `npm run lint`, `npm test`, `npm run sync-templates:check`, `npm run docs-refs-check`, then `git diff --exit-code -- dist/` after the build is committed by the orchestrator (AC-17). Re-run the AC-2 grep and the AC-16 grep verbatim and paste both outputs, with the reason for each remaining AC-2 hit, into the handoff.

## Testing Plan

- **Unit**: pipeline-policy rows (provider set, presets, agy matrix literals, `isGeminiFamily` boundaries); agy config precedence/rejection; `parseAgyLine` / `runAgy` / `runColdAgyReview` stream and failure table; `formatLiveTick` agy rows; argv per builder; prompt goldens (added keys only), no-`codex` renders and pinned-range renders; doctor checks with fake `agy`; docs-refs exemption.
- **E2E** (fake binaries, no UI): gemini spec_review → implement → code_review run (AC-15); crashed agy spec_review park and missing-result park via `runMainInline`; implement one-shot retry resuming `--conversation`; `--ship` without agy. Real agy never runs in CI.
- **Manual**: Human Test Plan steps 1-6 in the spec, including one live gemini run (stream field paths are confirmed by this session's captures, but the full pipeline against live agy is unproven) and step 6's interactive terminal and model check. Note in the PR body that a live run is required before shipping.

## Rollback Plan

Revert the PR. No data migration: existing `status.json` files never contain `gemini`/`agy` until an operator opts in. A task pinned to `gemini` after a revert fails `parseProvider` with the accepted-values error; the operator runs `canon task set <id> provider mixed`, which clears the agy-tagged sessions. Stray `review-cold-agy*.md` files are inert (a mixed round removes `review-cold-agy.md`; numbered files are never read). An `agy` key in `.canon/config.json` produces only the unknown-key warning on older canon.
