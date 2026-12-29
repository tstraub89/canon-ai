# Implementation Plan: test-only-review-findings

> Written by: Claude | Implements: `tasks/test-only-review-findings/spec.md`

## Approach

Read `code_review.test_findings` from the main checkout with its own parser and require helper (the `codex` section pattern), turn it into one boolean per round (`carryTestGaps`), and use that boolean only to add conditional text to the foreman prompt. The foreman does all classification. No code parses `review.md` for test gaps, and phase routing is untouched. With the boolean false, every new Mustache section renders to nothing, so the prompt stays byte-identical.

Order: config and policy (1), startup and doctor (2), phase (3), foreman prompt (4), charter and review template (5), QA prompt (6), docs (7), mirrors, build and checks (8).

### Feasibility check

- **Exists:** confirmed by search: `parseCodexSection` / `loadCodexSection` (`src/orchestrator/docs-freshness.ts`), `requireCodexSection` (`src/orchestrator/policy.ts`), `checkCodexConfig` (`src/cli/commands/doctor.ts`), `CodeReviewPhaseDeps` and `runCodeReviewPhase` (`src/orchestrator/phases/code-review.ts`), `promptCodeReview` and its `tightenLine` (`src/orchestrator/prompts/index.ts`), and every test helper named below.
- **Real path:** `main()` startup validation → `runCodeReviewPhase` → pre-flight → cold lens → `promptCodeReview` → foreman → `promptQa`. `REPO_ROOT` already resolves to the main checkout from a linked worktree. The phase already computes `delicate` with `some()`, which is right here: one delicate task turns the looser mode off for the whole bundle.
- **Callers:** `promptCodeReview` has one production caller, the phase; the new parameter goes last with a default. `runCodeReviewPhase` has one production caller, plus tests. `parseDocsFreshnessConfig` only gains a known key.
- **Contradiction with the spec:** the spec's note says that reading the setting after the pre-flight keeps the partial-deps tests working. It does not. `tests/recovery-hints.test.ts` ("code_review pre-flight auto-block…") re-runs the phase past the pre-flight with a hand-written deps object and expects the agent to be called, so a required new dep would throw a `TypeError`. That file is outside Affected Files. Step 3 therefore makes the dep optional with a fallback to the real helper. Recorded in `tasks/test-only-review-findings/notes.md`.
- **Tests that can fail:** each test in the Testing Plan names the state that sends it through the change.
- **Predicates:** carry is on only for `configured === 'carry' && !delicate`. Absent file, section or key → `block`. `null`, `true`, `""`, `"Carry"`, `[]` → hard error. `{}` → `block`. `delicate` missing or false → not delicate (the phase's existing `=== true` test).
- **Scope:** every file below is in the spec's Affected Files. `docs/product-context.md`, `docs/architecture.md`, `docs/codebase-map.md` and `docs/patterns.md` are QA's; do not edit them.
- **Async/stateful:** the setting is read once per round, before the first `await` and before the status changes to `in_progress`, and that value is used for the whole round. An edit during a round applies to the next one.

## Steps

### Step 1: Parse the section and decide the mode

Files: `src/orchestrator/docs-freshness.ts`, `src/orchestrator/policy.ts`, `tests/docs-freshness.test.ts`

In `src/orchestrator/docs-freshness.ts`:

- Add `'code_review'` to the known top-level keys in `parseDocsFreshnessConfig`. It must not validate the section's contents.
- After the `agy` section code, add:

```ts
export const TEST_FINDINGS_MODES = ['block', 'carry'] as const;
export type TestFindingsMode = (typeof TEST_FINDINGS_MODES)[number];
export interface CodeReviewSectionConfig { testFindings?: TestFindingsMode }
export type CodeReviewSectionLoad =
    | { ok: true; source: 'defaults' | 'file'; section: CodeReviewSectionConfig; unknownKeys: string[] }
    | { ok: false; message: string };
```

- Add `parseCodeReviewSection(raw)` and `loadCodeReviewSection(root)`, following `parseCodexSection` / `loadCodexSection`, including the separate "not valid JSON" / "could not be read" message and the `ENOENT` → `defaults` case. Leave `testFindings` undefined when the key is absent, so doctor can tell "configured" from "default".
- Use `Object.hasOwn` for presence, so an explicit `null` is an error.
- Error text names the key, the received value through `JSON.stringify`, and the allowed values, for example: `"code_review.test_findings" must be "block" or "carry"; received true.` and `"code_review" must be an object with an optional "test_findings" of "block" or "carry"; received [].` Keep the Codex wording that sends the reader to the main checkout's config. Do not suggest deleting the file.
- Unknown keys inside the section are returned as `code_review.<key>`.

In `src/orchestrator/policy.ts`:

```ts
let warnedCodeReviewKeys = false;
export function requireCodeReviewSection(root = REPO_ROOT): CodeReviewSectionConfig { /* same shape as requireCodexSection */ }

export function effectiveTestFindings(
    configured: TestFindingsMode | undefined, delicate: boolean,
): { mode: TestFindingsMode; delicateOverride: boolean } {
    const delicateOverride = configured === 'carry' && delicate;
    return { mode: delicateOverride ? 'block' : configured ?? 'block', delicateOverride };
}
```

### Step 2: Startup validation and doctor

Files: `src/orchestrator/main.ts`, `src/cli/commands/doctor.ts`, `tests/run-task-codex-config.test.ts`, `tests/cli.test.ts`

- In `main()`, after the `agy` check and before `loadDocsFreshnessConfig(configRoot)`, add `if (!cliArgs.ship || cliArgs.dryRun) splitPolicy.requireCodeReviewSection();`. Do not reuse `needsCodexSection`: this check has no provider condition.
- In doctor, add an exported `checkCodeReviewConfig(root)` beside `checkCodexConfig`, labeled `Code review config`:
  - load failure → `fail` with the loader's message
  - unknown keys → `warn` with `formatUnknownKeysWarning`
  - no configured value (no file, section or key) → `pass`, `canon defaults (test_findings: block)`
  - configured → `pass`, `main checkout's .canon/config.json: test_findings is "<value>"`
- Add it to `configChecks` unconditionally, right after `checkDocsFreshness(cwd)`.

### Step 3: Read the setting in the phase

Files: `src/orchestrator/phases/code-review.ts`, `tests/run-task-code-review.test.ts`

- Add `requireCodeReviewSection?: typeof requireCodeReviewSection;` to `CodeReviewPhaseDeps`, optional for the reason in the feasibility check, and set it in `defaultDeps`.
- After the `headSha` check and **before** the `Phase: code_review` line and the loop that sets `in_progress`:
  - move the existing `const delicate = …` up to here
  - `const testFindings = effectiveTestFindings((deps.requireCodeReviewSection ?? requireCodeReviewSection)().testFindings, delicate);`
- Call the helper with **no argument**. Passing `activeCwd` would read the worktree's copy. An invalid setting ends in `die()` with the phase still `pending`, so fixing the file and re-running is enough.
- After the `Phase: code_review` line, print exactly one `info` line:
  - block: `Code review test findings: block`
  - carry: `Code review test findings: carry (test-only gaps go to QA follow-ups)`
  - overridden: `Code review test findings: block (code_review.test_findings is "carry", but a delicate task keeps this run strict)`
- Pass `testFindings.mode === 'carry'` as the new last argument of `promptCodeReview`.

### Step 4: Conditional foreman rules

Files: `src/orchestrator/prompts/index.ts`, `src/orchestrator/prompts/templates/code-review-foreman.md`, `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json`

In `promptCodeReview`, add a last parameter `carryTestGaps = false` and pass it to the view. When it is true and `roundN >= 3`, append to `tightenLine`: ` Test gaps are not nits: keep every \`test-gap\` finding and record it under "Test Gaps Carried to QA". A test problem that is not a test gap is a \`code-bug\` and still drives the verdict.`

In the template, use `{{#carryTestGaps}}…{{/carryTestGaps}}` and `{{^carryTestGaps}}…{{/carryTestGaps}}`. Put block tags alone on their own lines (Mustache removes those lines). For inline additions, keep the leading space **inside** the section. New text must not contain "Codex", since Claude and Gemini tests forbid it, and must not mention this repo's own files or spec.

1. **Anchored lens bullets** (§1), carry only, after "It applies canon's anchored Stage 1 / Stage 2 code-review charter.":
   - Tell it to run Stage 2 this round even if Stage 1 fails, and to return `STAGE_2_FINDINGS` either way (`(none)` if Stage 2 ran and found nothing).
   - Tell it to say, for each test problem in either stage, whether the product behavior the test should cover is correct, citing product code by `file:line`, or that it could not confirm it.
   - Tell it not to classify test problems; that is the foreman's job.
2. **Valid return paragraph** (§1), inline carry-only addition after the Stage 1 fail form: this round, `STAGE_1: fail` may come with Stage 2 findings or `STAGE_2_FINDINGS: (none)`, still with `OVERALL_SIGNAL: changes_requested`; that signal is an input, not the verdict. A failed Stage 1 whose return omits `STAGE_2_FINDINGS`, or says Stage 2 was not run, is valid but means Stage 2 did not run.
3. **Classification** (§2 item 3). Keep the current `code-bug` line in the `^` branch. In the carry branch use: `code-bug`: the implementation is wrong, or a test problem does not qualify as a `test-gap`. Then add the third class with this text:

```markdown
   - `test-gap`: a test problem that meets **all** of these:
     - Fixing it needs changes only in test code: test files, fixtures, mocks, snapshots or helpers used only by tests.
     - You confirmed from the product code, not from the weak or missing test, that the behavior the test should cover is correct, and you can cite `file:line` for it. Check the product code yourself for every test gap, whichever lens reported it. This targeted check is not a new full diff review. If you can't confirm the behavior, the finding is a `code-bug`.
     - None of the blocking cases below applies.

     Typical test gaps: a test the spec asked for is missing; a test passes with or without the change; an assertion is weaker than the acceptance criterion; the handoff's Test integrity row claims coverage the tests don't give. This includes tests an acceptance criterion asks for by name, as long as they cover this task's product behavior. Judge a project rule that requires tests the same way.

     These always block as `code-bug`, even when the fix is only in test code:
     - A required check failed, was not run, or can't pass, including a new test that fails, is flaky, or doesn't type-check.
     - The covered product behavior is wrong or can't be confirmed from the code. This includes a mock or fixture that differs from the real dependency in a way that could hide a feature not working.
     - Red-first evidence the spec requires for a bug fix is missing or invalid.
     - The change removed, skipped or loosened an existing test or assertion and the spec didn't call for it.
     - The task's deliverable is the tests themselves: its Affected Files list only test code or test tooling.
     - A file outside the spec's scope was changed and has to be reverted, even if it is a test.

     A test problem that isn't a test gap is a `code-bug` in every round.
```

4. **Verdict** (§3). Leave the four existing bullets as they are. Wrap "Test-integrity findings are always code-bugs." in the `^` branch, and in the carry branch add:
   - Only `test-gap` findings, with or without nits → `approved_with_nits`.
   - If any task in this run has a `code-bug` or `spec-gap` finding, carry nothing in any task: report every test problem as a `code-bug` finding in the task it belongs to, then apply the rules above.
   - Never choose `approved` or `approved_with_nits` when the anchored lens returned without running Stage 2. Report test problems as `code-bug` findings and apply the rules above; a round with only spec gaps is still `spec_gap`. If that would leave no blocking finding, keep the Stage 1 gaps the lens reported as `code-bug` findings.
5. **`review.md` contents** (§4), carry only, in the "Include" list, for a round that carries gaps:
   - List each gap under a `### Test Gaps Carried to QA` heading in this round's part of the file: under Stage 2 in round 1, inside `## Round N` later. Never use an H2, which would cut the verdict off from the round.
   - Each entry gives the untested behavior, the acceptance criterion or test file, and the product-code `file:line`. Do not repeat it under another findings heading.
   - Mark each affected acceptance criterion Partial with the note `test gap only`, and mark Stage 1 as Pass.
   - Omit the heading when nothing is carried.

Goldens: before regenerating anything, run the prompt tests and confirm the eight entries named in AC-8 pass. See Step 6 for regeneration.

### Step 5: Anchored charter and review template

Files: `.claude/agents/code-review-anchored.md`, `.canon/templates/review.md`, `tests/red-first-evidence-template.test.ts`

Charter:

- Item 7 must keep starting `7. If Stage 1 fails`, because an existing test splits on it. Append the exception: unless the foreman's instructions for this round ask you to run Stage 2 anyway.
- "Run Stage 2 only if Stage 1 passed." gets the same exception.
- Before `## Return Format`, add a short section, `## When the foreman asks for Stage 2 after a failed Stage 1`. It applies only when the foreman's instructions ask for it; otherwise every rule in the charter applies unchanged. When asked: run Stage 2 in full, report Stage 1 gaps exactly as usual, and for each test problem in either stage say whether the product behavior is correct with a product-code `file:line`, or that it can't be confirmed.
- Return Format: qualify "If Stage 1 failed, omit Stage 2 findings…". When the foreman asked for Stage 2, include `STAGE_2_FINDINGS` (or `(none)`), and keep `STAGE_1: fail` and `OVERALL_SIGNAL: changes_requested`. Nothing else in the format changes.

Review template. Each qualification starts with "Only when the reviewer's instructions allow carrying test gaps":

- the "Stage 1 is a gate" paragraph and the blockquote under Stage 1 Verdict: Stage 2 still runs, and a round with only test gaps marks Stage 1 Pass
- the Self-Check box: a contradicted Test integrity row that is carried as a test gap doesn't fail it; contradicted Restatement sweep and Sibling parity rows still do
- the round 3+ note inside the HTML comment: carried test gaps stay listed, and other test problems still count as correctness bugs

Keep the Self-Check line's current opening words, since a test matches them. Add no H2 and no extra checkbox.

### Step 6: QA prompt and golden regeneration

Files: `src/orchestrator/prompts/templates/qa.md`, `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json`

Plain text for every project, with no Mustache condition:

- In the Follow-ups instructions, after the four sources, add a paragraph: if the final review round (the last `## Round N` section of `review.md`, or the whole file if there is none) has a "Test Gaps Carried to QA" heading, write one `risk` row per gap, Tracked `untracked`, with text starting `Test gap:`. Do not also list its Partial acceptance criterion as `scope`. Do not write or edit tests for these rows. If the heading is absent, skip this.
- Source 1: qualify "every AC whose final status is Partial" with "except one that is Partial only because of a carried test gap (below)".
- The Dropped ACs line and the Root Cause paragraph: state that an acceptance criterion that is Partial only because of a carried test gap doesn't count as dropped.

Then regenerate and check the result:

```bash
UPDATE_GOLDENS=1 node --test --import ./tests/md-loader-register.mjs --import tsx tests/run-task-prompts.test.ts
node -e 'const cp=require("child_process"),f="tests/run-task-prompts.golden.json",a=JSON.parse(cp.execFileSync("git",["show","HEAD:"+f])),b=JSON.parse(require("fs").readFileSync(f));for(const k of new Set([...Object.keys(a),...Object.keys(b)]))if(a[k]!==b[k])console.log(k in a?(k in b?"changed":"removed"):"added",k)'
```

The only acceptable output is three changed entries (`promptQa`, `promptQa_withTemplate`, `gemini_qa`) and the four added carry entries. Any changed code-review entry means the default prompt moved: fix the template, not the golden. Re-run without `UPDATE_GOLDENS`.

### Step 7: Docs

Files: `docs/pipeline-orchestrator.md`, `.canon/README.md`, `README.md`, `docs/decisions.md`

- Document the setting in the first three: the two values, the default, the delicate override (including bundles), the main-checkout rule, that it is read at startup and at each code review round in all three providers, that plain `--ship` skips it, and what still blocks. In `docs/pipeline-orchestrator.md`, put a `### Code review settings` section after `### Gemini settings`, with the full blocking list. In `README.md`, put a section after "Configuring Codex models and effort". The other two may summarize the list and point to the reference.
- Update the places that list config sections or doctor checks: `docs/pipeline-orchestrator.md` (the `canon doctor` paragraph and "Project-level resources"), `README.md` (the post-install paragraph, the `canon doctor` table row, and the paragraph on which sections come from the main checkout), and the example JSON in `.canon/README.md`. Note there that malformed main-checkout JSON now stops startup in every provider.
- Qualify in place, each time saying it applies only when the reviewer's instructions allow carrying: `docs/decisions.md` §"Two-stage code review with Stage 1 as a gate" and §"Self-Check presence at pre-flight, truth at the anchored lens", and the "Round-3+ tightening" paragraph in `docs/pipeline-orchestrator.md`.
- Add a `docs/decisions.md` entry at the end: the decision, the evidence from the spec's Problem section, the blocking cases, and why the foreman alone classifies. Say "one adopter"; name no project.
- Restatement sweep: run this and record the command and the result for each hit in the handoff's Restatement sweep row.

```bash
grep -rnEi 'stage 1|stage 2|test.integrity|round.?3|code-bug|Codex config|`agy` section' README.md docs .canon .claude src/orchestrator/prompts
```

My run found no stale statement outside the places above. `README.md`'s "fails the whole review if any AC is missing from the cross-reference table" is still true, and the round 3 mention in `docs/decisions.md` §"Model-generation re-baseline (2026-06)" describes who filters, not what blocks. The four QA-owned docs will also show hits; leave them to QA.

### Step 8: Mirrors, build and checks

Files: `templates/.claude/agents/code-review-anchored.md`, `templates/.canon/templates/review.md`, `templates/.canon/README.md`, `templates/docs/pipeline-orchestrator.md`, `dist/cli/index.js`, `dist/orchestrator/run-task.js`

1. `npm run sync-templates`, never hand-editing a mirror.
2. `npm run build` **before** `npm test`, because the Gemini doctor test runs the built CLI.
3. `npm run type-check`, `npm run lint`, `npm test`, `npm run sync-templates:check`, `npm run docs-refs-check`.
4. List all four mirrors and both `dist/` files in the handoff Changes table; the pre-flight rejects a file missing from it.

## Testing Plan

**Unit**

| AC | Test file | Input that reaches the change |
|---|---|---|
| AC-1, AC-2 | `tests/docs-freshness.test.ts` | Missing file, `{}`, `{"code_review":{}}`, both values. Invalid: section `null`, `[]`, `"x"`; value `null`, `true`, `""`, `"Carry"`, each asserting key, received value and both allowed values. Unknown key → `code_review.typo`. Malformed JSON, and a directory at the config path, fail. `parseDocsFreshnessConfig` with an invalid section still loads with no unknown keys. |
| AC-3 | `tests/run-task-codex-config.test.ts` | Copy the "invalid main Codex policy stops" loop with all three providers and `[]`, `['--dry-run']`, `['--ship', '--dry-run']`. Assert non-zero exit, the key in stderr, no agent log, unchanged status. Unset `AGY_MODEL_LIGHT` and `AGY_MODEL_STRONG`. The Gemini case fails if the Codex condition is copied. Copy the plain `--ship` archive test with an invalid section and assert it archives. |
| AC-4 | `tests/cli.test.ts` | `checkCodeReviewConfig` for absent file, absent section, configured value, unknown key and invalid value. In the existing Gemini doctor test, assert the `invalidCodex` run's output contains `Code review config`. |
| AC-5 | `tests/run-task-code-review.test.ts` | Main root and `activeCwd` hold different configs, in both directions. Inject `(root = mainRoot) => requireCodeReviewSection(root)`, so passing `activeCwd` fails the test. Add one subprocess case from a linked worktree (`makeBootstrappedTaskWorktreeFixture`, `runNodeInline`) that calls the helper with its default root. For an invalid value and an unreadable file, use `captureDie`; assert no `cold:` or `foreman` event and status still `pending`. |
| AC-6, AC-7 | `tests/run-task-code-review.test.ts` | The four combinations in AC-6, run through the phase, checking the captured prompt for `test-gap`. Capture `console.log` and assert exactly one mode line for block, carry and overridden. |
| AC-8 | `tests/run-task-prompts.test.ts` | Existing goldens, with unchanged values. |
| AC-9 to AC-12 | `tests/run-task-prompts.test.ts`, `tests/red-first-evidence-template.test.ts` | New goldens `promptCodeReview_carry_round1`, `promptCodeReview_carry_round3` (iterations 2), `claude_code_review_carry_round1` and `gemini_code_review_carry_round1` (with `AGY_PIN`). Assert every blocking case, the two absent phrases, each verdict rule, the Stage 2 instruction and the recording rules. Assert the opposite on the default prompt: no `test-gap`, no "Test Gaps Carried to QA". Assert the charter's "only when the foreman asks" text and each review template qualification. |
| AC-13 | `tests/run-task-prompts.test.ts` | One assertion per QA rule. |

Give `makeDeps` in `tests/run-task-code-review.test.ts` a `requireCodeReviewSection` that returns `{}`, so those tests don't read this repo's own config.

**E2E**: N/A, no UI surface.

**Manual**: the spec's Human Test Plan. Prompt tests prove that the instructions are present, not that a reviewer follows them.

## Rollback Plan

Projects can return to today's behavior by removing the key or setting `"block"`. Reverting the change needs no data migration: there is no `status.json` change. After a revert, a leftover `code_review` section only triggers an unknown-key warning. Gaps already carried stay in their QA follow-ups.
