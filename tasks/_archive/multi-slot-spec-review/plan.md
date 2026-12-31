# Implementation Plan: multi-slot-spec-review

> Written by: Claude (author) | Implements: `tasks/multi-slot-spec-review/spec.md` | Spec review: `approved_with_nits` (one nit, folded into Steps 5–6 and 8)

## Approach

Add an optional `roles.spec_reviewers` list. When it is empty (the default for all six presets), `runSpecReviewPhase` keeps its current single-session path. The only change there is the guard-path fix (AC-12). When the list is non-empty, the phase follows the `code_review` lens/foreman shape. It launches every listed backend in parallel as a stateless, read-only, headless lens, validates each return, and publishes `spec-review-lens-<backend>.md` only after all lenses pass. Then the `roles.spec_reviewer` backend runs a synthesis foreman that writes `spec-review.md` and sets the verdict. The lens helpers are exported from `code-review.ts` with defaults that keep `code_review` unchanged. Prompt measurement becomes role-aware through one shared Claude decision function, so the measured foreman argument and the launched argument cannot drift.

Why this shape over alternatives: it reuses the proven `code_review` parser, retry and `allSettled` contracts (one contract for both review phases), it does not touch the single-slot templates or goldens, and the role-aware `promptArgFor` change is additive (no `role` → byte-identical).

### Spec-review nit (folded in)

The spec reviewer asked that the first-pass rule "a qualifying unlisted judgment call is a Blocking finding" carry into the new prompts and stay out of amendment-only review (`docs/decisions.md` §"Judgment calls are listed in the spec; spec_review blocks on an unlisted one"). Step 5 injects that exact bullet, read from the bundled single-slot `spec-review.md` template so there is one source. Step 6 renders it only on first-pass lens and foreman prompts. Step 8 pins both cases: present verbatim on first pass, absent on reroute.

### Feasibility check

- **Exists:** confirmed by reading the code. `readLensSections`, `lensFindingsState`, `EMPTY_LENS_ITEM`, `LENS_LIST_MARKER`, `runValidatedLens`, `runNamedLens` and `oversizedPromptError` are module-private in `src/orchestrator/phases/code-review.ts:29-148`, and `CODE_REVIEW_PROMPT_BYTE_BUDGET` is exported (`:22`). `promptArgFor` is at `src/orchestrator/agents/backend.ts:80`. The completion prefix decision is inline in `claudeBackend.run` (`src/orchestrator/agents/claude.ts:360-361`). `claudePromptArg` is at `claude.ts:88`. `snapshotSpecReviewCounters` / `restoreSpecReviewCounters` are at `spec-review.ts:53-68`. `taskDirFor` is at `state.ts:287` and `resolveTaskCwd` at `state.ts:331`. `parseRolesSection` is at `docs-freshness.ts:387`, `requiredAgentBackends` / `agyReachablePhases` at `pipeline-policy.ts:523-531`, `withAgentSessionPark` / `parkAgentSessionFailure` at `main.ts:4610` / `:4553`, `usableSessionId` at `state.ts:575`, `isNoisySourceFile` at `scripts/docs-refs-check.mjs:516`, and `METRICS_SKELETON` line 12 at `metrics.ts:12`. `INTERNAL_ONLY_TEMPLATE_BASENAMES` is computed in `scripts/sync-canon-templates.mjs:44-50` and pinned in `tests/sync-canon-templates.test.ts:72-85`. tsup loads `.md` as text (`tsup.config` `loader: { '.md': 'text' }`), and tests use `tests/md-loader-register.mjs`.
- **Real path:** `main.ts:4100-4111` `runPhase` → `usableSessionId(taskIds, 'spec_reviewer', roles)` → `runSpecReviewPhase(state, cliArgs.interactive, session)`, wrapped by `withAgentSessionPark` (`main.ts:4610`). `parkAgentSessionFailure` stores a retained Claude `error.sessionId` into `sessions.spec_reviewer` for `phase === 'spec_review'` (`main.ts:4569-4573`). After the run, `checkAndRoute`'s headless recovery retry uses the returned `specReviewEntry` (`main.ts:4448`) and resumes the stored `spec_reviewer` session. In multi-slot mode that session is the foreman. Existing code that already does part of the work: `snapshot/restoreSpecReviewCounters`, the `code_review` lens pipeline (`code-review.ts:619-728`), and Claude's `--disallowedTools` plus Codex's `--sandbox read-only` under `headlessMode: 'lens'` (`claude.ts:169`; `codexPromptArg` and `runCodex` for Codex). `doctor` (`doctor.ts:977-1017`), `src/cli/deps.ts:18` and `main.ts:4984,5102` already derive from `requiredAgentBackends` / `agyReachablePhases`, so they need no edits.
- **Callers:** `runValidatedLens` and `runNamedLens` are called only in `code-review.ts:641,672,676`; the new optional trailing params keep their output. `promptArgFor` has one caller file, `code-review.ts:621,721,723` (no `role`), so its output is unchanged. `claudeBackend.run` is the only consumer of the completion decision. `parseRolesSection` feeds `loadRolesSection` → `requireRolesSection`, `resolveProviderRoles` (`policy.ts:195-209`) and `doctor.ts:977`. `requiredAgentBackends` is used by doctor, deps, `main.ts` (2 sites) and `prompts/index.ts:165` `roleView.toolExamples`; with default `[]` there is no output change, so goldens are safe. `agyReachablePhases` is used by `doctor.ts:1017`. `runSpecReviewPhase` is called from `main.ts:4111` and from tests (`run-task-safety-routing.test.ts:1669`, `run-task-safety-worktrees-pr.test.ts:1870,1924`) with 3 args; the new 4th `deps` param is optional. `promptSpecReview` is refactored to a shared task-lines helper, and the goldens pin its byte-identical output. The required `RoleConfig.spec_reviewers` field breaks typed literals listed in the spec's Interaction Dependencies. `npm run type-check` (tsconfig includes `tests/**`) enumerates the rest. The inline-JS `deepEqual` at `tests/run-task-safety-providers.test.ts:858-862` is a runtime check, so it needs `spec_reviewers: []` too.
- **Tests that can fail:** each prescribed regression test and the state that drives it are in Step 8. AC-12 case 1 fails pre-fix because the guard reads `<REPO_ROOT>/tasks/<unique-id>/spec-review.md` (missing) and resets to `pending`; Codex's spec review confirmed this. AC-6a fails without stripping because the slot holds `lens-1`. AC-8(a) fails without the prefix in the measurement because the foreman launches inline. AC-8(b) fails if `promptArgFor` ignores `role`. AC-8(c) fails with a checkout-relative pointer. Usage-limit precedence fails without the `find(kind === 'usage_limit')` because the Claude lens settles first in config order. Counter restore fails without the restore because the failing fake lens mutates counters before it fails. Stale cleanup fails without the `rmSync` loop because a pre-created `spec-review-lens-agy.md` survives.
- **Predicates:** `roles.spec_reviewers.length === 0` → single path; `>= 1` → multi-slot, so `['codex']` is multi-slot. Byte checks use `> CODE_REVIEW_PROMPT_BYTE_BUDGET`, so exactly 100,000 bytes passes, matching `code-review.ts:622,726`. `launchResumeId !== null` → measure max(resumed, fresh); `null` → fresh only. For Codex with `interactive: true`, `codexLaunchResumeId` already returns `null`. Validator boundaries: empty text, a missing or duplicate marker (`readLensSections` returns `null`), a blank section, case-insensitive signal and tags, the `(none)`, `none.`, `**none**` and `no concerns.` forms, and mixed empty-phrase plus content (counts as content). The `lensDisplayPath` predicate: when `path.relative(cwd, file)` is empty, starts with `..`, or is absolute, use the absolute path. Bundle flags: `isReroute = tasks.some(rerouted)` and `fullSendActive = tasks.some(full_send === true)` match `promptSpecReview` (`index.ts:261,298`). These are prompt framing, not a check-skip gate, so the `every()` pitfall does not apply.
- **Scope:** every file below is in the spec's Affected Files. No edits are needed to `main.ts`, `types.ts`, `codex.ts`, `agy.ts`, `doctor.ts`, `deps.ts` or `tests/run-task-prompts.golden.json`, none of which are listed.
- **Async/stateful:** `Promise.allSettled` lets every lens settle before any throw, so no orphaned lens process outlives the phase. No evidence is written until all lenses validate. Lens sessions are discarded (Step 6c) and the foreman owns `sessions.spec_reviewer`. Under `-I`, lenses finish headless before the interactive foreman opens. The foreman prompt is self-contained (inline returns or written paths), so a Claude resume-miss fresh fallback is safe (lessons-learned: "A fresh-session fallback must not reuse a prompt that assumes context the lost session held"). Re-entry after a lens failure: counters are restored, no files are published, and the next run starts every lens fresh. Stale `spec-review-lens-*.md` from an older round can remain for backends still configured, but they are overwritten before the foreman runs, and `by_path` names only files written in this run. Concurrent lens `recordMetric` appends already happen in `code_review`.

### Spec ambiguities resolved (also in `notes.md` with `[plan]`)

1. **`FINDINGS` with continuation lines.** The spec says untagged prose is invalid but doesn't say whether a wrapped continuation line under a tagged item is allowed. Chosen: the section is `listed` when at least one item is tagged `[blocking]` / `[nit]`; untagged lines alongside a tagged item are accepted as continuation; a section with content but no tagged item is `invalid`. This mirrors `lensFindingsState`'s `some()` for a category and avoids spurious retries on wrapped LLM output.
2. **`fullSendActive` on reroute prompts.** Chosen: the flag is forwarded to both builders (per the Judgment Call), but the full-send rigor paragraph renders only in first-pass mode, matching the single-slot behavior where `spec-review-reroute.md` has no full-send block. A human wrote the amendment, so the "no human read this spec" framing doesn't apply.

## Steps

### Step 1: `spec_reviewers` in `RoleConfig`, presets, backend union and agy reachability

Files: `src/lib/pipeline-policy.ts`, `tests/pipeline-policy.test.ts`

- `RoleConfig` (`:500`) becomes:
  ```ts
  export type RoleConfig = Readonly<Record<PrimaryAgentRole, AgentBackendId>> & {
      readonly cold_reviewers: readonly AgentBackendId[];
      readonly spec_reviewers: readonly AgentBackendId[];
  };
  ```
- Add `spec_reviewers: []` to `MIXED_ROLE_CONFIG`, `singleBackendRoles()`, and the `gemini` and `agy-codex` literals in `ROLE_CONFIGS`, covering all six presets.
- `requiredAgentBackends`: `[...new Set([...PRIMARY_AGENT_ROLES.map(r => roles[r]), ...roles.spec_reviewers, ...roles.cold_reviewers])]`. Put `spec_reviewers` before `cold_reviewers`; ordering is only visible in `toolExamples`, and the default is `[]`.
- `agyReachablePhases`: add `|| (phase === 'spec_review' && roles.spec_reviewers.includes('agy'))`.
- Tests, with literal expectations per the Pure Policy discipline:
  - Add `spec_reviewers: []` to the full-roles `deepEqual` literals at `:667`, `:687-695` and `:792`.
  - Add `assert.deepEqual(roleConfigFor(p).spec_reviewers, [])` for each of the six `PROVIDERS`.
  - Dedup: `requiredAgentBackends({ ...roleConfigFor('codex'), spec_reviewers: ['agy', 'codex'] })` deep-equals `['codex', 'agy']`.
  - Reachability: `agyReachablePhases({ ...roleConfigFor('codex'), spec_reviewers: ['agy'] })` deep-equals `['spec_review']`, and `roleConfigFor('codex')` alone gives `[]`.

### Step 2: Parse `roles.spec_reviewers` through a shared `parseBackendList`

Files: `src/orchestrator/docs-freshness.ts`, `tests/docs-freshness.test.ts`, `tests/cli.test.ts`, `tests/run-task-safety-providers.test.ts`

- Inside `parseRolesSection`, replace the `cold_reviewers` block (`:409-420`) with a local helper used for both keys. Keep the three message strings byte-identical for `cold_reviewers`, because the regexes at `tests/docs-freshness.test.ts:326-328` pin them:
  ```ts
  type BackendList = { ok: true; value: AgentBackendId[] | undefined } | { ok: false; error: RolesSectionLoad };
  const parseBackendList = (key: 'cold_reviewers' | 'spec_reviewers'): BackendList => {
      if (!Object.hasOwn(roles, key)) return { ok: true, value: undefined };
      const list = roles[key];
      if (!Array.isArray(list)) return { ok: false, error: invalidRoles(`roles.${key} must be an array of ${allowed}; received ${JSON.stringify(list)}.`) };
      const out: AgentBackendId[] = [];
      for (const [index, backend] of (list as unknown[]).entries()) {
          if (!isAgentBackend(backend)) return { ok: false, error: invalidRoles(`roles.${key}[${index}] must be one of ${allowed}; received ${JSON.stringify(backend)}.`) };
          if (out.includes(backend)) return { ok: false, error: invalidRoles(`roles.${key} contains a duplicate; received ${JSON.stringify(list)}. Allowed values: ${allowed}, each at most once.`) };
          out.push(backend);
      }
      return { ok: true, value: out };
  };
  ```
  Then build the section as `{ ...section, ...(cold ? { cold_reviewers: cold } : {}), ...(spec ? { spec_reviewers: spec } : {}) }` so an absent key stays absent. The existing `deepEqual` at `:320` (`{ cold_reviewers: [] }` only) must still pass. Exclude `'spec_reviewers'` from `unknownKeys` alongside `'cold_reviewers'`.
- `tests/docs-freshness.test.ts`:
  - Add `spec_reviewers: []` to the full literal at `:317`.
  - Add `parseRolesSection('{"roles":{"spec_reviewers":[]}}')` deep-equals `{ ok: true, section: { spec_reviewers: [] }, unknownKeys: [] }`.
  - Add `["claude","codex"]` accepted in order.
  - Add rejection rows mirroring `:326-328`: `'codex'` non-array, `[42]`, `['agy','agy']`, each matching `/roles\.spec_reviewers.../` plus the received value plus `claude, codex, agy`.
  - Assert `unknownKeys` never lists `roles.spec_reviewers`.
- `tests/cli.test.ts`, in the doctor test near `:4743-4750`, which reuses the fake agy catalog already set up there:
  - Write `{ roles: { spec_reviewers: ['agy'] } }` and run doctor with `CANON_PROVIDER: 'codex'`. Assert `/Roles config.*spec_reviewers=\["agy"\]/`, that the agy binary check is listed, and that the agy model catalog check runs. Codex-only roles otherwise skip agy entirely, so this fails without Step 1's `requiredAgentBackends` and `agyReachablePhases` changes.
  - Then `{ roles: { spec_reviewers: ['agy','agy'] } }` → `✗ Roles config.*roles\.spec_reviewers.*duplicate`, exit 1.
  - Restore `savedConfig` as the test already does.
- `tests/run-task-safety-providers.test.ts:858-862`:
  - Add `spec_reviewers: []` to `base`.
  - Extend the live-edit step to also write `"spec_reviewers":["agy"]` and assert `resolveTaskRoles(a).spec_reviewers` deep-equals `['agy']`.
  - Assert `requiredAgentBackends(resolveTaskRoles(a))` includes `'agy'`. Import it from the same `policy.ts` URL; this covers the `deps.ts` input.

### Step 3: Export the lens helpers from `code-review.ts` with default-preserving params

Files: `src/orchestrator/phases/code-review.ts`, `tests/run-task-code-review.test.ts`

- `export` `EMPTY_LENS_ITEM`, `LENS_LIST_MARKER`, `readLensSections` and `oversizedPromptError`. Their bodies are unchanged. `lensFindingsState` stays private and untouched (AC-4).
- `runValidatedLens(label, agent, invoke, validate, artifactName = 'review.md')`: the final reason becomes ``It returned an invalid or empty response twice. No ${artifactName} round was written.``.
- `runNamedLens(label, backendId, run, phaseLabel = 'code-review')`: both reasons become ``The ${label} ${phaseLabel} lens failed. …``. `sessionId: error.sessionId` stays (code_review is unaffected; see Step 6c).
- Export `type LensAttempt` (spec-review needs it for its invoke closures).
- Test: one small unit in `tests/run-task-code-review.test.ts` calls the exported helpers.
  - Default `runValidatedLens` with an invoke returning `{ exitCode: 0, text: '' }` twice rejects with `/No review\.md round was written/`. With `'spec-review.md'` it rejects with `/No spec-review\.md round was written/`.
  - Default `runNamedLens` wrapping a throwing run rejects with `/code-review lens failed/`. With `'spec-review'` it rejects with `/spec-review lens failed/`.
  - All existing tests in that file stay unchanged (AC-3).

### Step 4: Role-aware prompt measurement shared with `claudeBackend.run`

Files: `src/orchestrator/agents/claude.ts`, `src/orchestrator/agents/backend.ts`

- In `claude.ts`, extract the decision at `:360-361` into one exported function and use it in `run`:
  ```ts
  /** The completion rule Claude prepends to a headless implementer or spec_reviewer prompt. */
  export function claudeRolePrompt(prompt: string,
      request: { role?: AgentRole; interactive: boolean; headlessMode?: 'lens' }): string {
      const needs = request.headlessMode !== 'lens' && !request.interactive
          && (request.role === 'implementer' || request.role === 'spec_reviewer');
      return needs ? `${PHASE_ARTIFACT_COMPLETION}\n\n${prompt}` : prompt;
  }
  // in claudeBackend.run:
  const prompt = claudeRolePrompt(request.prompt, request);
  ```
  Import `type AgentRole` from `../../lib/pipeline-policy.js`.
- In `backend.ts`, widen the options type and pass the role-prefixed prompt only to Claude:
  ```ts
  export function promptArgFor(id: AgentBackendId, prompt: string,
      options: Pick<AgentRunRequest, 'interactive' | 'resumeId' | 'wrapForResume' | 'headlessMode'> & { role?: AgentRole }): string {
      switch (id) {
          case 'claude': return claudePromptArg(claudeRolePrompt(prompt, options), options);
          ...
  ```
  With `role` undefined, `claudeRolePrompt` returns `prompt` unchanged, so `code_review`'s three call sites are byte-identical. Codex and agy add no role prefix today (`codex.ts:331-334`, `agy.ts:203-206` pass `request.prompt` straight through), so they ignore `role`. Keep the `AgentBackend` doc comment accurate if it describes this.
- Tested by AC-8(b) in Step 8.

### Step 5: Prompt builders and the shared task-lines helper

Files: `src/orchestrator/prompts/index.ts`

- **Refactor without output change.** Move the task-line computation out of `promptSpecReview` (`:259-301`) into
  `function specReviewTaskView(state): { isReroute: boolean; roundBanner: string; taskLines: string }`. Reroute branch: the `roundBanner` and exempt-aware `taskLines` from `:264-284`. First-pass branch: the `taskLines` from `:299-301`, with `roundBanner: ''`. `promptSpecReview` calls it. The existing goldens in `tests/run-task-prompts.golden.json` must pass unchanged (AC-5).
- **Judgment-call rule, one source.** Add the template import `specReviewTemplate` (already imported) and:
  ```ts
  const JUDGMENT_CALL_RULE = (() => {
      const line = specReviewTemplate.split('\n').find(l => l.startsWith('- For a judgment call:'));
      if (!line) throw new Error('spec-review.md lost its judgment-call rule');
      return line;
  })();
  ```
  Render it only in first-pass lens and foreman prompts (spec-review nit).
- **Types and labels:**
  ```ts
  export type SpecLensInput = { backend: AgentBackendId; label: string; findings?: string; path: string };
  export function specLensLabel(id: AgentBackendId): string { return `spec-${BACKEND_DISPLAY_NAMES[id]}`; }
  ```
- **Multi-slot cross-review rule** (AC-7):
  ```ts
  function multiSlotSpecCrossReviewRule(roles: RoleConfig): string {
      const name = (id: AgentBackendId) => BACKEND_DISPLAY_NAMES[id];
      const lenses = roles.spec_reviewers.map(name);
      const lensList = lenses.length === 1 ? lenses[0] : `${lenses.slice(0, -1).join(', ')} and ${lenses.at(-1)}`;
      const holders = [roles.author, ...roles.spec_reviewers, roles.spec_reviewer];
      const overlap = new Set(holders).size < holders.length;
      return `**Cross-review rule**: No agent reviews its own output. ${name(roles.author)} writes specs → ` +
          `${lensList} spec-review lens${lenses.length === 1 ? '' : 'es'} review them → ${name(roles.spec_reviewer)} synthesizes the spec review.` +
          (overlap ? ' Where one backend holds more than one of these roles, each runs in a separate session.' : '');
  }
  ```
- **`promptSpecReviewLens(state, { backend, isReroute, fullSendActive })`** renders `spec-review-lens.md` with the following view:
  - `...roleView(state)`, `projectName`, `startup: startupFor(backend)`, `lensLabel: specLensLabel(backend)`, `taskScope`;
  - `isReroute`, `roundBanner`, `taskLines` from `specReviewTaskView(state)`;
  - `fullSendActive: fullSendActive && !isReroute`, `judgmentCallRule: JUDGMENT_CALL_RULE`, `isBundle`.
  - No `phaseCommands`.
- **`promptSpecReviewForeman(state, specLenses, evidence: 'inline' | 'by_path', { isReroute, fullSendActive, roundN })`** renders `spec-review-foreman.md` with the following view:
  - `...roleView(state)` with `crossReviewRule: multiSlotSpecCrossReviewRule(rolesOf(state))`, `startup: startupFor(rolesOf(state).spec_reviewer)`;
  - `lensList`, phrased like `promptCodeReview`'s `:813-815`, with `specLenses` in the order given (the caller passes config order);
  - `lenses: specLenses.map(l => ({ ...l, heading: l.label, hasFindings: l.findings !== undefined }))`, `lensInline: evidence === 'inline'`;
  - `isReroute`, `roundBanner`, `taskLines`, `amendmentHeadings`, a per-task list of `` `<id>`: `## Amendment Review` `` (when `rerouteCount <= 1`) or `` `## Amendment Review Round N` ``, exempt tasks omitted;
  - `isFollowUpRound: roundN > 1`, `roundN`, `fullSendActive: fullSendActive && !isReroute`, `judgmentCallRule`, `isBundle`;
  - `phaseCommands: phaseCommands(ids, 'spec_review', 'done', '<verdict>')`.
  - `roundN` is passed by the caller as `specReviewCheck.count + 1`. Do not add golden keys; `tests/run-task-prompts.golden.json` is not in scope. Use structural assertions (Step 8).
- Register both templates in the import list and the `TEMPLATES` map (`:17-45`).

### Step 6: New internal templates

Files: `src/orchestrator/prompts/templates/spec-review-lens.md`, `src/orchestrator/prompts/templates/spec-review-foreman.md`

**`spec-review-lens.md`**: a read-only charter. Copy the single-slot rule text verbatim where it applies, adapting only the "write it in spec-review.md" phrasing to the return markers:
- Identity: "You are the {{lensLabel}} spec-review lens for {{taskScope}} for {{projectName}}. A synthesis foreman adjudicates your findings." Follow it with: "Do not write `spec-review.md` or any file. Do not run `canon task phase`. Do this review yourself: spawn no sub-agents and run no review skills or other reviewers." Then `{{{startup}}}`.
- `{{^isReroute}}` first pass, with the full-send block gated on `{{#fullSendActive}}`:
  - the task list and the grounding rule;
  - the objective;
  - shape-before-implementability, including the bug-fix rung bullet, the refactor audit bullet, `{{{judgmentCallRule}}}`, framing, the simpler-solution check and AC decomposition;
  - the silence default, the implementability probe, the bundle cross-task line, the scope boundary, and the classification rules (Blocking vs nit), copied from `spec-review.md`.
- `{{#isReroute}}`: `{{{roundBanner}}}`, the task lines, and amendment review scope steps 1–6 copied from `spec-review-reroute.md`, including "EXCEPT tasks whose line above marks them EXEMPT". No judgment-call rule.
- Return format. The lens must reply in exactly this shape; it is the only output canon reads:
  ```text
  SHAPE_CHECK: no concerns
  FINDINGS:
  - [blocking] <spec section or file:line> — <what breaks, the concrete input or state, and the AC or behavior affected>
  - [nit] <spec section or file:line> — <observation>
  OVERALL_SIGNAL: approve | changes_requested
  ```
  Then the rules. A shape concern replaces `no concerns` with one line per concern under `SHAPE_CHECK:`. Use `FINDINGS: none` when there are no findings. `approve` requires `SHAPE_CHECK: no concerns` and no `[blocking]` item. `changes_requested` requires a shape concern or at least one `[blocking]` item. Include a canonical clean example (`SHAPE_CHECK: no concerns` / `FINDINGS: none` / `OVERALL_SIGNAL: approve`); Step 8 runs it through the validator (lessons-learned: "A gate's validator must accept every form the downstream prompt calls valid").

**`spec-review-foreman.md`**: model on `code-review-foreman.md`'s structure:
- Identity and setup:
  - "You are the {{specReviewer}} synthesis foreman for the spec review of {{taskScope}} for {{projectName}}." Then `{{{startup}}}`.
  - "The orchestrator ran {{lensList}} before this session. Adjudicate their findings against the spec and the code, write the review, and set the verdict. Use the supplied returns; do not run reviewers, review skills, or sub-agents."
- Round framing:
  - `{{#isFollowUpRound}}`: "This is spec review round {{roundN}}. The spec was revised after the previous round, and every lens reviewed the current spec fresh. If your context is cold, re-read the current spec.md and spec-review.md." This replaces the single-slot "completely fresh review" preamble, per the Decision.
  - `{{^isFollowUpRound}}`: "This is spec review round 1."
- Task lines: first-pass or reroute plus `{{{roundBanner}}}`, with the full-send block on first pass only.
- `## Lens Findings`:
  - `{{#lensInline}}`: one `### {{heading}}` per lens with `{{{findings}}}`, falling back to "No {{label}} findings were provided. A missing lens is not approval evidence."
  - `{{^lensInline}}`: "Before adjudicating, read each file below in full. Verify each has `SHAPE_CHECK:`, `FINDINGS:` and `OVERALL_SIGNAL:` markers. An empty read is not a clean return." Then `- {{heading}}: \`{{{path}}}\`` per lens.
- `## Foreman Protocol`:
  1. Verify each finding against the current spec and code before keeping it (grounding rule). Drop one you cannot substantiate, and merge duplicates across lenses. A verified finding stands even if other lenses approved. You may add a blocking problem every lens missed only under the same bar.
  2. Classify each kept finding Blocking or nit with the copied classification, scope boundary and silence rules. First pass also gets `{{{judgmentCallRule}}}`.
  3. Apply the copied verdict rules and batch nits into one `approved_with_nits`.
  4. Write the artifact.
     - First pass: "For each task, write tasks/<id>/spec-review.md using the template", filling Shape Check, Feasibility Check and Issues Found.
     - Reroute: the append-section instructions copied from `spec-review-reroute.md`, plus the per-task `{{#amendmentHeadings}}` list and "Record your verdict inside that section as a checked box".
- Close with `{{{crossReviewRule}}}`, the `[spec_review]` notes line, and `{{{phaseCommands}}}`.

### Step 7: Multi-slot dispatch in `runSpecReviewPhase`, guard fix, lens validator

Files: `src/orchestrator/phases/spec-review.ts`

**7a. Guard fix (AC-12), both paths.** Replace `spec-review.ts:159` with `const reviewPath = path.join(taskDirFor(t.taskId), 'spec-review.md');` inside a small `resetUnfilledSpecReviews(tasks)` helper called by both paths. Remove `resolveTaskCwd` from the `../state.js` import. `grep -n "resolveTaskCwd" src/orchestrator/phases/spec-review.ts` must return nothing.

**7b. Deps seam** (matching `CodeReviewPhaseDeps`):
```ts
export type SpecReviewPhaseDeps = {
    agentBackendFor: typeof agentBackendFor;
    agentBackendById: typeof agentBackendById;
    getActiveCwd: typeof getActiveCwd;
};
const defaultDeps: SpecReviewPhaseDeps = { agentBackendFor, agentBackendById, getActiveCwd };
export async function runSpecReviewPhase(state, interactive, resumeId, deps: SpecReviewPhaseDeps = defaultDeps)
```
Route the existing `agentBackendFor` and `getActiveCwd` calls through `deps`. Everything up to and including the loop-cap check stays as is. Then branch: `if (rolesOf(state).spec_reviewers.length > 0) return runMultiSlotSpecReview(...)`. Otherwise run the existing single-session code unchanged except 7a.

**7c. Lens validator (AC-4):**
```ts
const SPEC_LENS_MARKER = /^(SHAPE_CHECK|FINDINGS|OVERALL_SIGNAL):[ \t]*(.*)$/;
const NO_CONCERNS = /^no\s+concerns$/i;
const SPEC_FINDING_TAG = /^\[(blocking|nit)\]/i;
function specLensItems(lines: readonly string[] = []): string[] {
    return lines.map(line => line.replace(LENS_LIST_MARKER, '').replace(/^[\s`*_(]+|[\s`*_().,;:!?…]+$/g, ''))
        .filter(item => /[\p{L}\p{N}]/u.test(item));
}
const isEmptyPhrase = (item: string) => EMPTY_LENS_ITEM.test(item) || NO_CONCERNS.test(item);
export function isValidSpecReviewLensReturn(text: string): boolean {
    const sections = readLensSections(text, SPEC_LENS_MARKER);
    if (!sections) return false;                              // a marker appeared twice
    const signal = sections.get('OVERALL_SIGNAL')?.[0]?.toLowerCase();
    if (signal !== 'approve' && signal !== 'changes_requested') return false;
    const shape = specLensItems(sections.get('SHAPE_CHECK'));
    const findings = specLensItems(sections.get('FINDINGS'));
    if (shape.length === 0 || findings.length === 0) return false;   // omitted or blank
    const shapeConcern = shape.some(item => !isEmptyPhrase(item));
    const substantive = findings.filter(item => !isEmptyPhrase(item));
    if (substantive.length > 0 && !substantive.some(item => SPEC_FINDING_TAG.test(item))) return false; // untagged prose
    const blocking = substantive.some(item => /^\[blocking\]/i.test(item));
    return signal === 'approve' ? !shapeConcern && !blocking : shapeConcern || blocking;
}
```
This sits on `readLensSections` and reuses `EMPTY_LENS_ITEM` / `LENS_LIST_MARKER` without touching `lensFindingsState`. Note the item regex keeps a leading `[` (only the trailing punctuation strip removes `]`-free trailing chars), so `[nit] x.` → `[nit] x`.

**7d. `runMultiSlotSpecReview`** (AC-6, 6a, 7, 8, 13), after the loop-cap check:
1. Setup:
   - `roles = rolesOf(state)`, `ids = roles.spec_reviewers`, `backend = deps.agentBackendFor('spec_reviewer', roles)`, `taskIds`, `activeCwd = deps.getActiveCwd(taskIds)`.
   - `isReroute = tasks.some(t => t.status.phases.implement?.rerouted === true)`, `fullSendActive = tasks.some(t => t.status.full_send === true)`.
   - `metricsContext = { taskId: taskIds.join('+'), phase: 'spec_review', iteration: specReviewCheck.count, activeCwd }`.
2. Log `info(\`Phase: spec_review (${ids.map(specLensLabel).join(', ')} lens${…} → ${backend.displayName} foreman)\`)`.
3. `const specReviewEntry = snapshotSpecReviewCounters(taskIds);` must come before `for (const t of tasks) taskPhase(t.taskId, 'spec_review', 'in_progress');`.
4. Render `lensPrompts = new Map(ids.map(id => [id, promptSpecReviewLens(state, { backend: id, isReroute, fullSendActive })]))`. For each, `bytes = Buffer.byteLength(promptArgFor(id, p, { interactive: false, resumeId: null, wrapForResume: false, headlessMode: 'lens' }))`. When `bytes > CODE_REVIEW_PROMPT_BYTE_BUDGET`, call `restoreSpecReviewCounters(specReviewEntry)` and throw `oversizedPromptError(\`${specLensLabel(id)} lens\`, bytes, taskIds, id)`. All checks run before any launch.
5. Run the lenses:
   ```ts
   const lensRequest = { interactive: false, resumeId: null, wrapForResume: false, headlessMode: 'lens' } as const;
   const runLens = (id: AgentBackendId) => withoutLensSession(runNamedLens(specLensLabel(id), id, () => runValidatedLens(
       specLensLabel(id), id,
       () => deps.agentBackendById(id).run({ ...lensRequest, role: 'spec_reviewer', phase: 'spec_review', tasks,
           prompt: lensPrompts.get(id)!, metricAgent: `${id}:spec-review-lens`, cwd: activeCwd, metricsContext }),
       isValidSpecReviewLensReturn, 'spec-review.md'), 'spec-review'));
   const settled = await Promise.allSettled(ids.map(runLens));
   ```
   Avoid a non-null assertion if lint forbids it; build an array of `{ id, prompt }` instead. `withoutLensSession` is a local async wrapper. It awaits the promise and, on an `AgentSessionError`, rethrows `new AgentSessionError({ agent, kind, exitCode, signal, failureMessage, reason, recovery, sessionId: null })`; it rethrows anything else unchanged. Only the returned `text` is kept from a successful lens; `result.sessionId` is never read.
6. If any rejected: call `restoreSpecReviewCounters(specReviewEntry)`, then `throw failures.find(e => isAgentSessionError(e) && e.kind === 'usage_limit') ?? failures[0]`. No files are written and no foreman runs.
7. Publish:
   - `returns = settled.map(r => (r as PromiseFulfilledResult<string>).value)`, in config order.
   - For each `id of taskIds`: `dir = taskDirFor(id)`. Write `spec-review-lens-${backend}.md` per configured lens, and for each `b of AGENT_BACKENDS` not in `ids`, run `fs.rmSync(path.join(dir, \`spec-review-lens-${b}.md\`), { force: true })`.
   - `evidenceDir = taskDirFor(taskIds[0])`.
   - `specLenses: SpecLensInput[] = ids.map((b, i) => ({ backend: b, label: specLensLabel(b), findings: returns[i], path: lensDisplayPath(path.join(evidenceDir, \`spec-review-lens-${b}.md\`), activeCwd) }))`.
   - Add `lensDisplayPath(file, cwd)`, which returns `path.relative(cwd, file)` with forward slashes when the relative path is non-empty, doesn't start with `..` and isn't absolute; otherwise `file`. The default checkout renders `tasks/<id>/spec-review-lens-<backend>.md`; the override renders the absolute written path.
8. Foreman:
   - `launchResumeId = backend.id === 'codex' ? codexLaunchResumeId(resumeId, interactive) : resumeId`.
   - `render = (e) => promptSpecReviewForeman(state, specLenses, e, { isReroute, fullSendActive, roundN: specReviewCheck.count + 1 })`.
   - `measure = (p) => Math.max(...[launchResumeId, ...(launchResumeId !== null ? [null] : [])].map(r => Buffer.byteLength(promptArgFor(backend.id, p, { role: 'spec_reviewer', interactive, resumeId: r }))))`.
   - Try `inline`, then `by_path`. If still over, call `restoreSpecReviewCounters(specReviewEntry)` and throw `oversizedPromptError('spec_review foreman', bytes, taskIds, backend.id)`.
   - Do not prepend the single-slot `isReReview` preamble.
9. Run the foreman: `backend.run({ role: 'spec_reviewer', phase: 'spec_review', tasks, prompt, interactive, resumeId: launchResumeId, metricsContext, cwd: activeCwd })`. The foreman's own `AgentSessionError` (Claude) propagates with its session ID, which is the intended retention.
10. Post-run, identical to the single path:
    - On usage limit (`result.usageLimit && result.failureMessage && !specReviewPhaseComplete(taskIds)`): `restoreSpecReviewCounters(specReviewEntry)`, then throw `usageLimitError('spec_review', result.failureMessage, result.sessionId ?? resumeId)`.
    - Run `resetUnfilledSpecReviews(tasks)`.
    - Return `{ agent, sessionId, exitCode, failureMessage?, usageLimit?, specReviewEntry }`. Always include `specReviewEntry`, because `checkAndRoute` uses it only on a usage-limit retry.

Imports to add: `fs`/`path` (already present), `AGENT_BACKENDS`, `type AgentBackendId` from `../../lib/pipeline-policy.js`, `agentBackendById`, `promptArgFor` from `../agents/backend.js`, `AgentSessionError`, `isAgentSessionError` from `../agents/errors.js`, the Step 3 exports from `./code-review.js`, and `promptSpecReviewLens`, `promptSpecReviewForeman`, `specLensLabel`, `type SpecLensInput` from `../prompts/index.js`. Check that importing `./code-review.js` from `spec-review.ts` creates no import cycle (`code-review.ts` does not import `spec-review.ts`; confirm with a grep).

### Step 8: Tests for the phase, validator, prompts and measurement

Files: `tests/run-task-spec-review.test.ts` (new), `tests/run-task-prompts.test.ts`

The new file needs its own minimal harness. Copy the *shape* of `withTempTasksAsync` / `writeTask` / `makeState` from `tests/run-task-code-review.test.ts:27-152`; spec-review fixtures have `spec_review: { status: 'pending', ... }`. A `fakeBackend(id, onRun)` returns an `AgentBackend` that records every `AgentRunRequest`. Inject via `deps`, and set `state.roles = { ...roleConfigFor('mixed'), spec_reviewer: X, spec_reviewers: [...] }`. Task ids must be unique to this file (for example `spec-review-guard-override`) so no `tasks/<id>/` exists under the real checkout. Keep the in-process tests fast. Use one table-driven child-process test for the park rows (Slow Test Discipline).

The new file covers:

1. **Validator matrix (AC-4)**, table-driven. Each row is a string and its expected boolean.
   - Rows that must pass:
     - the canonical clean example copied from the rendered lens prompt (read the code-fenced block out of `promptSpecReviewLens(...)` so a template wording change fails loudly);
     - `approve` with `[nit]` items;
     - `approve` with `SHAPE_CHECK: (none)` / `**none**` / `no concerns.`;
     - `changes_requested` with only a shape concern;
     - `changes_requested` with `[Blocking]` (case);
     - a tagged item followed by an untagged continuation line;
     - list markers (`-`, `1.`) and code-fence lines around the block.
   - Rows that must fail:
     - missing each marker in turn;
     - a duplicate marker;
     - blank `SHAPE_CHECK` or `FINDINGS`;
     - signal `maybe`;
     - `approve` with a shape concern;
     - `approve` with a `[blocking]` item;
     - `changes_requested` with `[nit]`-only findings and `no concerns`;
     - `FINDINGS` with untagged prose only.
2. **Empty list keeps the single path (AC-5)**, with `spec_reviewers: []`: one `agentBackendFor` run with `role: 'spec_reviewer'` and no `headlessMode`; `agentBackendById` is never called; no `spec-review-lens-*.md` exists.
3. **AC-12 red-first guard, single path, under the override:**
   - Case 1: the fake reviewer writes a filled `<tasksRoot>/<id>/spec-review.md` (no template id placeholder — the sentinel `isTemplateUnfilled` checks, `validation.ts:888-891` — and a checked `- [x] **Approved**` verdict) and calls `taskPhase(id, 'spec_review', 'done', 'approved')`. After the run the status is `done`. This fails pre-fix. Record the pre-fix run in the handoff's Red-First Evidence: revert line 159 locally, run, capture `pending`, restore.
   - Case 2: the fake writes the unfilled template (read `.canon/templates/spec-review.md`, which carries the placeholder sentinel) only in `<tasksRoot>/<id>/` and does not mark done. The status is `pending`.
   - Plus one multi-slot case where the foreman leaves an unfilled template, which resets to `pending`.
4. **Multi-slot dispatch (AC-6).** Rows for `['codex']`, `['claude', 'codex']` and `['agy', 'codex']`:
   - Each lens request has `role: 'spec_reviewer'`, `phase: 'spec_review'`, `interactive: false`, `resumeId: null`, `wrapForResume: false`, `headlessMode: 'lens'`, `metricAgent: '<id>:spec-review-lens'` and `cwd: activeCwd`.
   - The foreman request has role `spec_reviewer` and no `headlessMode`.
   - The foreman prompt lists the lenses in config order.
   - Every bundle member (use a 2-task bundle on one row) gets `spec-review-lens-<id>.md` with the lens text.
5. **Stale cleanup.** Pre-create `spec-review-lens-agy.md` in both bundle members and run `['claude','codex']`. The agy file is gone and the others are written.
6. **Failure mapping**, with counters.
   - Before each row, set the fixture's `phases.spec_review` to `verdict: 'changes_requested', iterations: 1, iterations_total: 2, changes_requested_total: 1`.
   - The failing fake lens writes `iterations_total: 9, verdict: 'approved'` via `readStatus`/`writeStatus` before failing, so the restore is observable.
   - Rows:
     - Claude throws (1 invoke, `kind: 'exit_code'`, reason matches `/spec-Claude spec-review lens failed/`);
     - Codex `{ exitCode: 1, usageLimit: true, failureMessage: 'limit' }` (1 invoke, `usage_limit`);
     - Codex `{ exitCode: 3 }` (1 invoke, `exit_code`);
     - agy `{ exitCode: 1, failureMessage: 'x' }` (1 invoke, `exit_code`);
     - `{ exitCode: 0, text: 'garbage' }` (2 invokes, `/No spec-review\.md round was written/`).
   - Each row asserts the counters equal the pre-run values, no lens files were written, and the foreman never ran.
7. **`usage_limit` precedence.** With `['claude','codex']`, the Claude lens throws `exit_code` and the Codex lens returns a usage limit. The thrown error has `kind === 'usage_limit'`.
8. **Lens session isolation and park (AC-6a, plus the `blocked` park status)**, run in a child process.
   - Harness: the same `spawnSync(process.execPath, ['--import', 'tests/md-loader-register.mjs', '--import', tsx, '--input-type=module', '-e', script])` shape as `tests/run-task-code-review.test.ts:3164-3180`, with `CANON_TASKS_DIR_OVERRIDE`. The script imports `withAgentSessionPark` from `src/orchestrator/main.ts`, `runSpecReviewPhase` from `src/orchestrator/phases/spec-review.ts` and `AgentSessionError` from `src/orchestrator/agents/errors.ts`, then builds the state and fake deps inline.
   - Fixture: `sessions.spec_reviewer: 'foreman-1'`, `session_backends.spec_reviewer: 'claude'`, roles `spec_reviewer: 'claude'`, `spec_reviewers: ['claude','codex']`.
   - Rows:
     - (a) The Claude lens throws `AgentSessionError({ agent: 'claude', kind: 'exit_code', sessionId: 'lens-1', reason: 'boom' })`. Expect exit 2, `spec_review.status === 'blocked'`, `sessions.spec_reviewer === 'foreman-1'` and `session_backends.spec_reviewer === 'claude'`. In the parent, `usableSessionId([id], 'spec_reviewer', roles) === 'foreman-1'`. Removing `withoutLensSession` turns this red (`lens-1`).
     - (b) An oversized lens prompt (a fixture `title` of `'x'.repeat(100_001)`). Expect exit 2, `blocked`, counters unchanged, and no lens backend invoked.
   - Plus an in-process case: with lens fakes returning `sessionId: 'lens-ok'` and the foreman returning `sessionId: 'foreman-2'`, the returned `PhaseRunResult.sessionId === 'foreman-2'` and the status `sessions.spec_reviewer` is unchanged by the phase.
9. **Foreman byte budget (AC-8).**
   - (a) Headless Claude foreman. Calibrate one lens's `[nit]` padding with `promptSpecReviewForeman` and `promptArgFor('claude', p, { interactive: false, resumeId: null })` (no role), so the no-prefix argument is `budget − floor(prefixBytes / 2)`, where `prefixBytes = Buffer.byteLength(PHASE_ARTIFACT_COMPLETION + '\n\n')`. Use the same `state`, lens inputs and `roundN` the phase will use. The phase must then launch `by_path`: the foreman prompt contains the lens paths and not the padding. Without the role in the measurement it launches inline (red).
   - (b) Put a fake `claude` on `PATH` that appends `process.argv.slice(2)` to a capture file, as in `tests/agent-prompt-argv.test.ts:37-45`. Call `claudeBackend.run({ role: 'spec_reviewer', phase: 'spec_review', tasks, prompt, interactive: false, resumeId: null | 'session-id', cwd })` and assert the argv value after `-p` equals `promptArgFor('claude', prompt, { role: 'spec_reviewer', interactive: false, resumeId })` byte-for-byte, fresh and resumed. Repeat with `role: 'reviewer'`: the captured argument equals `promptArgFor('claude', prompt, { interactive: false, resumeId })` without a role, and also equals `claudePromptArg(prompt, …)`, so the `code_review` foreman measurement is unchanged.
   - (c) Under the harness's override (`tasksRoot` outside `activeCwd`), two 60 KB `[nit]` lens returns force `by_path`. The foreman prompt contains `` `${path.join(tasksRoot, id, 'spec-review-lens-codex.md')}` `` and does not match ``/`tasks\/<id>\/spec-review-lens-/``: a backtick directly before `tasks/`. The absolute path also contains `tasks/<id>/` because `tasksRoot` ends in `tasks`. For the foreman-oversize throw (`by_path` still over budget), calibrate a fixture `title` so every lens prompt measures at or under the budget and the `by_path` foreman measures over it. Then assert the `oversizedPromptError` names `spec_review foreman`, the foreman is never launched, and the counters are restored. Whether this window exists depends on the final template sizes. If the lens prompt is the larger of the two at every title length, skip this row, rely on the lens-oversize row in item 8, and say so in the handoff.
10. **`--interactive` split (AC-13).** With `interactive: true` and a Claude foreman:
    - Every lens request has `interactive: false` and `headlessMode: 'lens'`. The foreman request has `interactive: true`.
    - The foreman fake asserts that `fs.existsSync` is true for each lens file when called.
    - Size the lens padding so the headless measurement (with `CLAUDE_HEADLESS` and the prefix) is over budget but the interactive one is under. The foreman prompt must stay inline, which proves the measurement used `interactive: true`.
11. **Display path helper.** If `lensDisplayPath` is exported for the test: the default-checkout form gives `tasks/<id>/spec-review-lens-codex.md`; an outside directory gives the absolute path.

In `tests/run-task-prompts.test.ts`:
- Add `spec_reviewers: []` to the literal at `:1866`.
- New structural tests (AC-7 and the nit). Use `baseState` / `rerouteState` with `roles: { ...roleConfigFor('mixed'), spec_reviewers: ['claude', 'codex'] }`:
  - The lens prompt names `spec-Claude` and has no `canon task phase` or `phaseCommands`.
  - The foreman prompt lists `spec-Claude` before `spec-Codex`. Reversing the config order reverses them.
  - The first-pass lens and foreman contain the exact `JUDGMENT_CALL_RULE` line. Read the expected line from `promptSpecReview(baseState)` output, the single-slot source. The reroute lens and foreman don't contain `For a judgment call`.
  - The reroute foreman contains `` `## Amendment Review` `` for `rerouteCount: 1` and `` `## Amendment Review Round 2` `` for `rerouteCount: 2`. A `reroute_exempt` sibling in a bundle state renders the EXEMPT line and has no heading entry.
  - The full-send paragraph is present when one task has `full_send: true` on first pass and absent on reroute.
  - The foreman's cross-review line is ``**Cross-review rule**: No agent reviews its own output. Claude writes specs → Claude and Codex spec-review lenses review them → Codex synthesizes the spec review. Where one backend holds more than one of these roles, each runs in a separate session.``.
  - `inline` renders the findings text; `by_path` renders each caller-supplied `path` and not the findings.
  - The `isFollowUpRound` line appears for `roundN: 2`. The foreman never contains `produce a completely fresh review`.
- Existing goldens must pass untouched. Run `npm test` without `UPDATE_GOLDENS`.

### Step 9: Template classification, docs-refs-check exemption, metrics note

Files: `tests/sync-canon-templates.test.ts`, `scripts/docs-refs-check.mjs`, `templates/scripts/docs-refs-check.mjs`, `tests/docs-refs-check.test.ts`, `src/orchestrator/metrics.ts`

- `tests/sync-canon-templates.test.ts:74-85`: insert `'spec-review-foreman.md'` and `'spec-review-lens.md'` into the sorted list (after `'qa.md'`, before `'spec-review-reroute.md'`).
- `isNoisySourceFile` (`scripts/docs-refs-check.mjs:521-528`): add `/^tasks\/[^/]+\/spec-review-lens-(?:claude|codex|agy)\.md$/.test(relPath) ||`. Regenerate the mirror with `npm run sync-templates`; don't hand-edit `templates/scripts/docs-refs-check.mjs`.
- `tests/docs-refs-check.test.ts`: extend the "raw and superseded review records are noisy" test (`:143-161`) with three `tasks/foo/spec-review-lens-{claude,codex,agy}.md` broken-ref files. `runChecks` stays `[]`, and the existing `review.md` negative assertion still fires. Add one negative: `tasks/foo/spec-review-lens-other.md` with a broken ref is reported.
- `METRICS_SKELETON` line 12 only. Rewrite the bold paragraph as `'**Review lenses.** The orchestrator logs `<backend>:code-review-anchored` and `<backend>:code-review-cold`, and `<backend>:spec-review-lens` when `roles.spec_reviewers` is set, as headless sessions with resolved effort and session health. …'`, keeping the rest of the sentence. Leave every `>` line and the table header unchanged (`tests/metrics.test.ts:98-102` parity).

### Step 10: Docs and skills

Files: `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`, `.canon/README.md`, `templates/.canon/README.md`, `README.md`, `docs/decisions.md`, `docs/BACKLOG.md`, `.agents/skills/canon-{init,spec,pipeline}/SKILL.md`, and their `.claude/skills/` and `templates/` mirrors

Edit only the roots. Then run `npm run sync-templates` to regenerate `templates/docs/pipeline-orchestrator.md`, `templates/.canon/README.md`, `.claude/skills/canon-*/SKILL.md` and `templates/{.agents,.claude}/skills/canon-*/SKILL.md`. `docs/decisions.md`, `docs/BACKLOG.md` and `README.md` are root-only; don't create mirror rows for them (patterns: "Declare `templates/` mirrors…").

- `docs/pipeline-orchestrator.md`:
  - Provider Selection (`:284`): after the `cold_reviewers` sentence, add: "Set `spec_reviewers` to an ordered list of unique backend IDs to run multi-slot spec review. The default `[]` keeps one spec-review session." AC-10's grep needs these new lines to contain the literal `spec_reviewers`.
  - New paragraph after the lens-permission paragraph (`:629`): "With `roles.spec_reviewers` set, spec review runs each listed backend as a fresh read-only headless lens in parallel, writes each return to `tasks/<id>/spec-review-lens-<backend>.md` after every lens validates, and then runs the `spec_reviewer` backend as the synthesis foreman that writes `spec-review.md` and sets the verdict. Lenses log as `<backend>:spec-review-lens`. A lens failure or usage limit parks `spec_review` before the foreman runs and restores the phase's verdict and counters. With `roles.spec_reviewers` set, `--interactive` runs the lenses headless first and then opens the interactive foreman."
  - Session Resumption (`:596`): add "With `roles.spec_reviewers` set, only the foreman retains a resumable spec-review session after a failure; a failed lens never stores a session."
- `.canon/README.md:43`: after the `cold_reviewers` sentence, add "Use `spec_reviewers` for an ordered list of spec-review lenses; a non-empty list runs them in parallel and the `spec_reviewer` backend synthesizes `spec-review.md`."
- `README.md:81`: one parallel sentence naming `spec_reviewers`, the lens files `spec-review-lens-<backend>.md`, and the synthesis foreman.
- `docs/decisions.md`: a new entry after "Orchestrator-owned code-review lenses (2026-12)", titled "Multi-slot spec-review lenses (2026-12)". It needs:
  - **Decision**: opt-in `roles.spec_reviewers`, default `[]`, any non-empty list multi-slot; lenses fresh, headless and read-only; `spec_reviewer` is foreman only.
  - **Why**: reuse the `code_review` lens contract; no cost for adopters who don't opt in.
  - **Rule**: lens session IDs are never stored; prompt-budget measurement includes backend-added role prefixes; `-I` applies to the foreman only.
- `docs/BACKLOG.md`: in the `/canon-claude-review` pointer entry (`:400-404`), add one sub-bullet. It notes that the pipeline's own `spec_review` can now run multiple lenses with synthesis via `roles.spec_reviewers` (opt-in), so pre-pipeline `/canon-spec-review` is no longer the only multi-lens spec check.
- Skills: `.agents/skills/canon-init/SKILL.md:18`, `canon-spec/SKILL.md:13` and `canon-pipeline/SKILL.md:17` share the sentence "…can override each role and set an ordered list of cold reviewers." Change each copy identically to "…can override each role, set an ordered list of cold reviewers, and set an ordered list of spec-review lenses (`spec_reviewers`) whose findings the spec reviewer synthesizes." The same sentence also appears in `.agents/skills/canon-inline-review/SKILL.md:12`. That file is not in Affected Files, so leave it unchanged. Its sentence stays true, just incomplete. The contradiction is recorded in `notes.md` as `[plan]`; don't widen scope.
- Before closing, grep the operator-text surface class for stale restatements (patterns: "Operator-facing text is often rendered by independently-authored duplicates"):
  `grep -rn "cold_reviewers\|ordered list of cold reviewers" docs/ .canon/README.md README.md .agents/skills/ src/orchestrator/prompts/`. Every hit that lists the `roles` keys should now mention `spec_reviewers` or not need to.

### Step 11: Build, sync and validate

Files: `dist/cli/index.js`, `dist/orchestrator/run-task.js`

Run in this order:
1. `npm run sync-templates`
2. `npm run build`; commit the rebuilt `dist/` (CI diffs it)
3. `npm run type-check`; fix any remaining `RoleConfig` literal *inside the Affected Files*. If one appears in a test file outside them, record it as a handoff deviation rather than widening scope silently.
4. `npm run lint`
5. `npm test`
6. `npm run sync-templates:check`
7. `npm run docs-refs-check`

Then run `grep -n "resolveTaskCwd" src/orchestrator/phases/spec-review.ts`, which must print nothing (AC-12), and `grep -n "spec_reviewers" docs/pipeline-orchestrator.md templates/docs/pipeline-orchestrator.md` (AC-10).

## Testing Plan

- **Unit, `tests/run-task-spec-review.test.ts` (new):**
  - the validator matrix, including the rendered canonical example;
  - the empty-list single path;
  - AC-12 red-first guard (single path, two cases) plus one multi-slot guard case;
  - multi-slot dispatch for 3 configs and a 2-task bundle;
  - stale cleanup;
  - failure mapping (5 rows) with observable counter restore;
  - `usage_limit` precedence;
  - the child-process park table (lens session strip; oversize lens) plus the in-process lens-success session case;
  - AC-8 (a), (b) and (c);
  - AC-13 interactive split;
  - the display-path helper.
- **Unit, existing files:**
  - `tests/pipeline-policy.test.ts`: presets, dedup, agy reachability;
  - `tests/docs-freshness.test.ts`: parse and reject;
  - `tests/cli.test.ts`: doctor requires agy and checks its catalog for `spec_reviewers: ["agy"]`, and rejects duplicates;
  - `tests/run-task-safety-providers.test.ts`: live merge and required backends;
  - `tests/run-task-code-review.test.ts`: helper export defaults vs spec-review params;
  - `tests/run-task-prompts.test.ts`: structural prompt assertions, the judgment-call nit, unchanged goldens;
  - `tests/sync-canon-templates.test.ts`: pinned basenames;
  - `tests/docs-refs-check.test.ts`: lens-file exemption and a negative case.
- **Red-first:** AC-12 case 1 run against the pre-fix guard line. Record it in the handoff Red-First Evidence. AC-6a: confirm red by temporarily removing `withoutLensSession`. AC-8(a): confirm red by temporarily dropping `role` from the foreman measurement. Note both in the handoff.
- **E2E:** N/A. canon-ai is a CLI with no UI surface. The live-run checks in the spec's Human Test Plan (real lenses on real backends) stay a human step before shipping.

## Open questions for the human (unattended session; no answer needed to proceed)

None beyond the two `[plan]` interpretations above.
