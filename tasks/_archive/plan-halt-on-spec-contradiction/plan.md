# Implementation Plan: plan-halt-on-spec-contradiction

> Written by: author | Implements: `tasks/plan-halt-on-spec-contradiction/spec.md`

## Approach

Add one stop to `checkAndRoute('plan', …)`, next to the QA block it copies, so it runs before evidence recovery. Detection is the plan status, backed by a pure helper in `src/orchestrator/validation.ts` that reads the `Spec Problems` section. One clause builder produces the recovery text for the console, the escalation and the exit reason, so they can't drift. The stop rules reach both plan prompts from one function in `src/orchestrator/prompts/index.ts`; only section names, rerun rules and commands live in the two templates.

**Feasibility check**

- **Exists:** all confirmed by search: `checkAndRoute`, `readArtifact`, `phaseIterationCount`, `delicateFullSendForceNote`, `lastAgentExit` (`src/orchestrator/main.ts`); `sliceRerouteRoundSection`, `checkRerouteEvidence`, `checkPhaseGate` (`src/orchestrator/validation.ts`); `autoBlockPhase`, `taskDirFor` (`src/orchestrator/state.ts`); `phaseCommands` (`src/orchestrator/prompts/helpers.ts`); `taskResetSpecReview` (`src/task/index.ts`).
- **Real path:** `main` → `runPlanPhase` (sets plan `in_progress`, runs the agent, resets a template plan to `pending`) → sets `lastAgentExit` → `checkAndRoute('plan')` → `recoverPhaseForTask` → `tryEvidenceAdvance`. `runPlanPhase` sets `in_progress` first, so a `blocked` seen in `checkAndRoute` was always set by this session. I ran throwaway probes on current code: a planner that set `blocked` with a filled plan ended at plan `done`; with a template plan it ended at `pending`; on the agy backend with exit `3`, both `blocked` and `in_progress` parked as an agent failure. This confirms the spec's traced claims.
- **Callers:** `sliceRerouteRoundSection` is called only by `checkRerouteEvidence` (and tests); its contract does not change. `planFeasibilityCheck` has four call sites, two in `promptSpec` and two in `promptPlan`. `taskResetSpecReview` is called from `taskCmd` and tests. `promptPlan` is called by `runPlanPhase`.
- **Tests that can fail:** named per test in the steps. On current code AC-1/AC-2 cases end at `done`, AC-3 ends at `pending`, and AC-5's blocked case parks with the "Fix the cause" text.
- **Predicates:** I ran the detection logic below against 40 inputs in a throwaway script, covering `None` variants, fences, comments, CRLF, exempt tasks, a zero round count and a duplicate round section. One differed from plain expectation: in a CRLF `plan.md`, the round heading isn't found on a reroute. `checkRerouteEvidence` already rejects such a file today, so the stop and the gate agree. Leave it.
- **Scope:** every file changed below has an Affected Files row. `docs/architecture.md`, `docs/codebase-map.md` and `docs/lessons-learned.md` are Docs Impact only; do not edit them.
- **Async/stateful:** no in-memory state. Plan stores no session, so no agent retry can follow. `autoBlockPhase` writes through `readStatus`/`writeStatus`, which already resolve the task worktree.

No contradiction with the spec was found.

**Spec-review nits, both incorporated:** the last matching round heading wins, and an empty or comment-only section has no content (Step 2); the existing test pins are handled in Steps 5 and 7.

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Fence/comment scan | Extract the duplicated scan in `sliceRerouteRoundSection` into one private helper and reuse it | Add a third copy | The stop and the plan gate must agree on what counts as a heading | `Author` |
| Path format in the stop text | Relative to the main checkout; absolute only when outside it | Always absolute | The text is saved in `status.json`, which is committed, so an absolute path would publish a local username | `Author` |
| Proof that the fast-tier prompt is unchanged | Record two fast-tier goldens before any prompt edit | A one-time manual diff | The goldens keep proving it after this task | `Author` |
| Full-send wording in the canon-spec skill | Also correct its two "no interrupts" sentences | Change only the feasibility wording AC-18 names | The file is already in Affected Files, and the sentences become wrong once plan can stop a full-send run | `Author` |

## Steps

### Step 1: Record the fast-tier prompt baseline (AC-15)

Files: `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json`

Do this **before** editing any source or template. No golden covers the fast tier today (`baseState` is full tier).

1. Add tests `promptSpec_fast_single` and `promptSpec_fast_bundle` using `recordOrAssert`, with `{ ...baseState, tier: 'fast' as const }` and the bundle shape from the existing "plan feasibility reaches ordinary…" test.
2. In both, assert that the output includes `If the check contradicts the spec, record the contradiction in the plan and in` and does not match `/plan blocked/`.
3. Record: `UPDATE_GOLDENS=1 node --test --import ./tests/md-loader-register.mjs --import tsx tests/run-task-prompts.test.ts`. The JSON diff must only add those two keys. They must not change again in Step 5.

### Step 2: Detection helper

Files: `src/orchestrator/validation.ts`, `tests/run-task-validation.test.ts`

1. Extract `liveMarkdownLines(lines): boolean[]` (private): for each line, whether it is outside fences and multi-line HTML comments, with exactly the state rules `sliceRerouteRoundSection` has now. Extract `rerouteRoundHeadingRe(label, round)` from its regex. Use both in `sliceRerouteRoundSection`, replacing its two scans. Its behavior must not change; the existing tests in `tests/run-task-validation.test.ts` and `tests/run-task-reroute-preflight.test.ts` guard that.
2. Add and export:

```ts
// "None", with optional bullet or emphasis, alone or followed by punctuation and a reason.
// "None of the callers…" and "None-existent…" are real content.
const NONE_ONLY_RE = /^(?:[-*+][ \t]+)?[*_`]*none[*_`]*(?:$|[.,;:](?=[\s*_`]|$)|[ \t]*[—–]|[ \t]+[-(])/i;
const NEW_BLOCK_RE = /\n[ \t]*(?:\n|[-*+][ \t]|\d+[.)][ \t]|#|\||```|~~~)/;

export function planHasSpecProblems(planContent: string, status: RerouteStatusView): boolean {
    const impl = status.phases?.implement as
        { rerouted?: unknown; reroute_exempt?: unknown; reroute_count?: unknown } | undefined;
    // checkRerouteEvidence reports an exempt sibling as "not a reroute", so test it first.
    if (impl?.rerouted === true && impl.reroute_exempt === true) return false;
    const reroute = checkRerouteEvidence('plan', planContent, status);
    if (reroute.reroute && !reroute.ok) return false;
    const lines = planContent.split(/\r?\n/);
    const live = liveMarkdownLines(lines);
    let start = 0;
    let end = lines.length;
    if (reroute.reroute) {
        // start = LAST live line matching rerouteRoundHeadingRe('Reroute Plan', round)
        // end   = next live line after it matching any reroute-plan heading, else EOF:
        //         /^#{2,6}[ \t]+Reroute Plan(?:[ \t]+Round[ \t]+\d+)?[ \t]*$/i
    }
    for (let i = start; i < end; i += 1) {
        const heading = live[i] ? lines[i].match(/^(#{1,6})[ \t]+Spec Problems[ \t]*:?[ \t]*#*[ \t]*$/i) : null;
        if (!heading) continue;
        // stop = next live heading (before end) with level <= heading[1].length, else end
        const body = lines.slice(i + 1, stop).join('\n').replace(/<!--[\s\S]*?-->/g, '').trim();
        if (body !== '' && !(NONE_ONLY_RE.test(body) && !NEW_BLOCK_RE.test(body))) return true;
    }
    return false;
}
```

   - `tsconfig.json` uses the ES2022 lib, so `findLastIndex` fails type-check. Use a loop.
   - Do not reuse `sliceRerouteRoundSection`'s result: it ends at the next h1/h2 and would lose a `## Spec Problems` written one level too high.
   - A missing or malformed round returns `false`. Status still catches `blocked`, and the existing evidence check still refuses to advance.

3. Table-driven unit test, one row per AC-4 case: no section; content; `None`, `None.`, `None — reason`; heading in a fence; heading in a comment; first-pass section on a later reroute; section in the current round; the same section one level too high; `None` then another same-level heading; section only in an earlier round; exempt sibling with an old section. Also add: empty section, comment-only section, `None of the callers can pass` (true), `None.` followed by a bullet (true), content under a sub-heading (true), and a duplicate same-round heading in both orders (the last one decides).

### Step 3: Keep a planner-set `blocked` on a template plan

Files: `src/orchestrator/phases/plan.ts`

In the `exitCode === 0` loop, skip the reset when `readStatus(t.taskId).phases.plan?.status === 'blocked'`, before the template check. `readStatus` is already imported. Leave the usage-limit throw above it alone: the spec keeps that park.

### Step 4: The stop

Files: `src/orchestrator/main.ts`

1. Add two functions near `stopIfReviewerBlocked`. Keep each recovery command on its own source line.

```ts
function taskFileLabel(taskId: string, name: string): string {
    const file = path.join(taskDirFor(taskId), name);
    const relative = path.relative(REPO_ROOT, file);
    return relative.startsWith('..') || path.isAbsolute(relative) ? file : relative;
}

function planStopRecovery(taskIds: string[], isReroute: boolean, incompleteIds: string[]): string[] {
    const run = `\`canon run ${taskIds.join(' ')}\``;
    const options = [isReroute
        ? `Fix the spec and replan: edit the current round's amendment (do not start a new reroute), then run ${run}. It plans this round again without another amendment review.`
        : `Fix the spec and replan: edit the spec, then run ${run}. It plans again without another spec review.`];
    if (!isReroute) {
        const resets = taskIds.map(id => `\`canon task reset-spec-review ${id}\``).join('; ');
        options.push(`Fix the spec and review it again first, for a change to behavior or scope: edit the spec, run ${resets}, then ${run}.`);
    }
    if (incompleteIds.length === 0) {
        const accepts = taskIds.map(id => `\`canon task phase ${id} plan done\``).join('; ');
        options.push(`Continue as planned, if a human accepts the plan as written: record that as a \`Human\` row in the spec's Judgment Calls, run ${accepts}, then ${run}.`);
    } else {
        options.push(`Continuing as planned is not available: the plan is missing or incomplete for ${incompleteIds.join(', ')}, so the run must plan again first.`);
    }
    return options;
}
```

2. Add `stopIfPlanFoundSpecProblems(taskIds, statuses): void`:
   - `affected` is every task where plan is `blocked`, or where (`lastAgentExit === null` or plan is `done`) and `plan.md` is readable and `planHasSpecProblems(content, status)` is true. Return if none.
   - `isReroute = statuses.some(s => s.phases.implement?.rerouted === true)`, the same test `promptPlan` uses.
   - `incompleteIds` is every task in the run whose `splitValidation.checkPhaseGate(id, 'plan')` is not ok. Check all tasks, not just `affected`.
   - The cause is `Planning found a problem in the spec for task(s): <affected>. Read <plan path> and <spec path>.` with `taskFileLabel` paths for each affected task only. AC-6 needs the sibling to appear in commands but not as having a problem.
   - The reason is the cause, the options and `delicateFullSendForceNote(taskIds)`, joined. Compute it before writing any state.
   - Then `autoBlockPhase(taskIds, 'plan', phaseIterationCount(taskIds, 'plan'), reason)`, print a banner in the `stopIfReviewerBlocked` style from the same `options` array, `setExitReason(reason)`, `process.exit(2)`.
   - Do not touch `full_send`.
3. Call it in `checkAndRoute` beside the QA block: `if (phase === 'plan') stopIfPlanFoundSpecProblems(taskIds, statuses);`. It must come before the per-task loop, because that loop parks agent failures and runs evidence recovery. A non-zero exit with plan `in_progress` falls through to the existing park, as AC-5 requires.

Do not write the literal reroute flag in these strings or comments. AC-13 forbids it, and `tests/recovery-hints.test.ts` scans every `src/` line for it.

### Step 5: Prompts

Files: `src/orchestrator/prompts/index.ts`, `src/orchestrator/prompts/templates/plan.md`, `src/orchestrator/prompts/templates/plan-reroute.md`, `src/orchestrator/prompts/templates/qa.md`, `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json`

1. **Split `planFeasibilityCheck`.** Remove its last line into a constant, `FAST_TIER_FINDING_RULE`, with the text unchanged. Both `promptSpec` call sites append `\n${FAST_TIER_FINDING_RULE}`. The Step 1 goldens must still pass.
2. **Add `planFindingRules(heading)`**, where `heading` is `## Spec Problems` or `### Spec Problems`. Both plan prompts pass it to their template as `findingRules`. Text:

```text
**Sort each finding.** Give everything the feasibility check turns up one outcome:
- **You can satisfy the spec as written:** put the finding in the step it changes. No stop.
- **A known failure (defined below):** stop.
- **A known failure that a `Human` row in the spec's *Judgment Calls* already accepts:** plan it as written. No stop.
- **The spec leaves a choice open:** choose, and record it under Judgment Calls in the plan. No stop.
- **The spec text is inaccurate or incomplete, but no criterion, required check or behavior suffers:** note it in `tasks/<id>/notes.md` with a `[plan]` prefix. No stop.

A *known failure* is any of these, whatever you would call it:
- **Can't be followed:** the spec contradicts itself or the code, so a criterion can't be met as written. A newer amendment that overrides older text is not a contradiction.
- **Needs an unlisted file:** a criterion or required check can't pass without editing a file outside Affected Files, including an existing test the change will break. Files canon admits without a row don't count: this run's `tasks/<id>/` files, canon's telemetry files, and docs the project's docs-freshness settings cover.
- **Knowingly wrong result:** following the spec would produce a wrong result for an input or state you can name.

Name the evidence from the code. Suspicion, a better design, or a risk with no concrete failing case is not a known failure.

**When you find a known failure,** still write the full plan, following the spec as written, for every task in this run. Do not change the spec or widen scope to resolve it. In each affected task's plan, add a `<heading>` section with one entry per problem:
- **Problem:** what can't work.
- **Affects:** the criterion, required check or behavior.
- **Evidence:** the file and symbol, or the input and its wrong result.
- **Suggested spec change:** what would fix it.

Canon stops the run when this section has an entry, so leave the section out when there is no known failure.
```

3. **`src/orchestrator/prompts/templates/plan.md`:** render `{{{findingRules}}}` after the feasibility check. Delete the "If you encounter spec gaps…" line, which the fifth outcome replaces. Add:
   - Judgment Calls: a `## Judgment Calls` section listing only choices the spec left open, using the columns `Call | Chosen | Strongest alternative | Why | Decided by`, every row `Author`, or `None.`
   - Rerun: if `plan.md` already holds an earlier plan, revise it to match the current spec and remove `Spec Problems` entries the spec now resolves.
   - Finish: "For a task with no `Spec Problems` entry, run:" `{{{phaseCommands}}}`, then "For a task with one, run this instead of its `done` command:" `{{{blockedCommands}}}`.
4. **`src/orchestrator/prompts/templates/plan-reroute.md`:** the same, with h3 sections inside the round section and the full table header row spelled out. Also:
   - Replace every "append" instruction (intro, step 5, closing paragraph, shape comment) with "write this round's section: add it at the end, or replace it if an earlier planning session already wrote this round's section". Keep the phrase `Do **not** rewrite` for all other sections, naming this round's own section as the one exception, and keep it after the feasibility check; an existing test pins that order.
   - Keep the numbered list for planning steps and put `{{{findingRules}}}` after it, not indented.
   - Exempt rule: record a problem that involves an EXEMPT task under an amended task, naming the exempt one, and never mark an EXEMPT task's plan `blocked`.
   - Cleanup: when replacing the section, keep only `Spec Problems` entries that still hold. Earlier rounds stay untouched.
   - Add `### Judgment Calls` and `### Spec Problems` to the shape comment.
5. **`promptPlan`:** pass `blockedCommands: phaseCommands(ids, 'plan', 'blocked')`. On a reroute, `ids` excludes exempt tasks (`getRerouteExemptInfo`). Reword the two banners and the per-task line (`append ${planHeading}`) to the "write, or replace" form. Change the reroute placement string from "the appended" to "this round's". Leave the EXEMPT lines as they are.
6. **`src/orchestrator/prompts/templates/qa.md`:** in both places, list every `Author` row from the spec and from the plan, including the Judgment Calls section inside each reroute round, and mark plan rows `(from the plan)` in `done.md`. In the PR body, say in the note that the call was made during planning. A plan without the section counts as having none.
7. **Tests:**
   - AC-14: loop over `promptPlan(planState)`, a round-1 reroute and a round-2 reroute. Match each rule as a whole phrase: the three known failures, the evidence rule, four non-stop outcomes, the full-plan rule, the heading at the right level, the four fields, both commands, the no-spec-edit rule and the cleanup rule. Assert that none match `/If the check contradicts the spec, record the contradiction/`. For reroutes, assert that no line matches `/\bappend\b/i` except lines containing `EXEMPT`.
   - An exempt bundle gets `plan done` but not `plan blocked` for the exempt task, and carries the exempt rule.
   - AC-17: the QA prompt and `.canon/templates/done.md` both name the plan, reroute rounds and the `(from the plan)` mark; the prompt treats a missing section as none.
   - The existing assertions near lines 394–395 and 1057–1063 keep passing if the phrases above are kept. Update them if you reword.
   - Regenerate goldens with the Step 1 command. Only `promptPlan*`, `promptQa*` and `gemini_qa` may change. If `promptSpec_fast_*` or any other key changes, the split is wrong.

### Step 6: `reset-spec-review` and templates

Files: `src/task/index.ts`, `tests/task-cli.test.ts`, `.canon/templates/plan.md`, `.canon/templates/done.md`, `tests/run-task-prompts.test.ts`

1. In `taskResetSpecReview`, if `status.phases.plan?.status === 'blocked'`, set it to `pending` and log `Reset <id>: plan blocked → pending`. Do not use `ensurePhaseEntry`, and leave other statuses alone.
2. In `TASK_SUBCOMMAND_ARGS['reset-spec-review']`, add "returns a blocked plan to pending" before "archives prior spec-review.md." so the existing `HINT_SITES` snippet still matches.
3. CLI test rows for plan `blocked` → `pending` (with the message), `done` → `done` and `pending` → `pending` (without it). In the `blocked` row also assert that spec_review is `pending` and the gate is re-armed.
4. `.canon/templates/plan.md`: add `## Judgment Calls` after `## Approach`, with a one-paragraph instruction, `None.` as the empty form, and the spec template's exact table header. Do not mention `Spec Problems`.
5. `.canon/templates/done.md`: update "Judgment Calls to Confirm" to cover spec and plan rows, including reroute rounds, and mark plan rows `(from the plan)`.
6. AC-16 test: read the table header from `.canon/templates/spec.md` and assert that the plan template and the reroute prompt both contain it, and that the plan template has no `Spec Problems`.

### Step 7: Routing and recovery tests

Files: `tests/run-task-safety-routing.test.ts`, `tests/recovery-hints.test.ts`

`tests/run-task-safety-routing.test.ts` already takes about 58 s here and should stay near a minute, so batch the cases. One subprocess can run many: I probed a `runNodeInline` script that replaces `process.exit` with a throw of a small `Exit` class, and three cases took 0.3 s. Per case, call `setLastCodexExitStatusForTest(0)`, then `runPlanPhase(buildPipelineState(ids), false)`, then `checkAndRoute('plan', ids)`, and print one JSON result line. Use `setupInvocationLoggingCliTools` with a `FAKE_AGENT_EDIT_SCRIPT` that reads the case from an env var and writes `plan.md` and the plan status. Build fixtures with `writeReviewLoopFixture(localDir, id, 'code_review', 0)` and plan set to `pending`. Use `childEnvWithoutTasksOverride`, because an override hides path routing (AC-8).

1. **Batched table:**

| Case | Expect |
|---|---|
| `blocked`, filled plan (AC-1) | exit 2, plan `blocked`, implement `pending`, one agent call, one new plan escalation, text has `tasks/<id>/plan.md` and `tasks/<id>/spec.md` (AC-8 first pass) |
| `in_progress` with the section (AC-2) | same stop |
| `done` with the section (AC-2) | same stop |
| `blocked`, template plan (AC-3) | stays `blocked`; text has no `plan done`, and says the plan is incomplete |
| `in_progress`, template plan (AC-3) | exit 2, plan `pending`, no escalation |
| bundle: first `blocked`, second `done` (AC-6) | both `blocked` with an escalation; "task(s):" names only the first; every command names both |
| `full_send: true` (AC-7) | stops; `full_send` still `true`; no `--force` note |
| `full_send` and `delicate` (AC-7) | text has the `--force` note |

   The fixture sets `delicate: true` by default, so set it to `false` except in the last row.

2. **AC-5, through `main()`** with `runReviewLoopMain`, `provider: 'agy-codex'` (agy is the author and returns its exit code) and `FAKE_AGY_EXIT: '3'`. Two runs: `in_progress` with the section gives "before completing plan" and no "Planning found a problem"; `blocked` gives the reverse.
3. **AC-8 reroute:** `makeBootstrappedTaskWorktreeFixture`, with the worktree's task status set to plan `blocked`, `rerouted: true`, `reroute_count: 1`. Run `checkAndRoute('plan', …)` with no tasks override. The text names `.canon/worktrees/<id>/tasks/<id>/plan.md`, and the main checkout's `status.json` is unchanged.
4. **AC-9:** follow "main parks a failed plan durably and a plain rerun completes it": stop, rerun and stop again (two escalations), then rerun with a clean plan and reach `implement`.
5. **Recovery hints.** Add a helper like `emitSpecGap` that sets plan `blocked` through the real `canon task phase <id> plan blocked` command and runs `checkAndRoute('plan', …)`. Register the one new `reset-spec-review` line from Step 4 as `actionable`, covered by the first test below. Extract commands from the emitted text, never hand-write them:
   - `plan stop: the printed re-review commands reset the plan and enter spec_review` (AC-10).
   - `plan stop: the printed continue commands enter implement` (AC-12): first pass and a reroute with the round's section, each with `Spec Problems` still in the plan. Assert `Current phase: implement` in the output rather than the implement session's own exit status.
   - `plan stop: continue commands are omitted when a plan is incomplete` (AC-12): a reroute without the round's section, where `canon task phase <id> plan done` is also refused, and a bundle with one template plan.
   - `plan stop: a reroute stop replans the same round and offers no re-review` (AC-11, AC-13): `reroute_count` unchanged. Pair it with the first-pass text: `reset-spec-review` is present there and absent here, and neither contains `--reroute`.

After writing the tests, remove the Step 4 call and confirm the AC-1, AC-2 and AC-6 rows fail. Remove the Step 3 guard and confirm the AC-3 `blocked` row fails.

### Step 8: Docs and skills

Edit root files only; `npm run sync-templates` writes the mirrors. In `.agents/skills/`, never edit the `.claude/skills/` copies.

1. `docs/pipeline-orchestrator.md`:
   - Routing table, before the `qa` row: `plan` | session-set `blocked`, or a `Spec Problems` entry | blocks the whole `plan` bundle, exits `2`, no evidence recovery, applies under full-send; then the ways forward, including that a reroute offers no re-review.
   - `--full-send` row: replace "no interrupts" with no planned stops, noting that a plan stop, a `spec_gap` or an auto-block still halts.
   - `reset-spec-review` row: also returns a `blocked` plan to `pending`.
   - "Agent-session failures" paragraph: an explicit plan block keeps its own stop, like the QA block.
   - Reroute paragraph ("the author appends a reroute plan section"): or replaces that round's section when planning reruns.
2. `.agents/skills/canon-pipeline/recovery.md`: new section "Plan stopped on a spec problem (auto-block)" and a contents entry, placed before the loop-cap section. Cover symptom, the three ways forward, the reroute difference and the `--force` note. Add the plan reset to the `reset-spec-review` paragraph.
3. `.agents/skills/canon-pipeline/SKILL.md`: under `--full-send` there is no spec-gate halt, but canon still stops when the plan finds the spec can't work. Add the plan stop to the "Snag recovery" list.
4. `.agents/skills/canon-spec/SKILL.md`: in the XS steps, say the checklist is the planner's but the outcome differs: the planner records a known failure and stops the run, while here you fix the spec. Correct the full-send acknowledgment line and the "no human checkpoint exists before the PR opens" sentence to say canon still stops on a problem it can't resolve.
5. `docs/decisions.md`: new entry, "Plan stops the run when the spec can't work". Record the rule, why it uses outcomes rather than the word "contradiction", why status is backed by the section, that it applies under full-send (a failure stop, not an approval gate, so the full-send rule about human-interrupt gates doesn't cover it), the unreviewed short path, and when to narrow it. In the 2026-11 judgment-calls entry, replace the "tracked separately" sentence with a pointer to the new entry.
6. `docs/product-context.md`: name the stop in the Auto-block row and in the recovery flow (steps 1–3): read the plan's `Spec Problems`, pick a printed way forward, no manual phase reset.

Shipped files must not name canon-ai's own source paths or private projects.

### Step 9: Build and validate

Run `npm run sync-templates`, then `npm run build` and keep the `dist/` changes. Then run every check in the spec's Validation Required. Also run `grep -n "tracked separately (issue #150)" docs/decisions.md` (expect nothing), and `grep -rnE "no interrupts|uninterrupted" docs/pipeline-orchestrator.md .agents/skills` and review any hit.

List every mirror and both `dist/` files in the handoff Changes table.

## Testing Plan

- **Unit:** section detection (Step 2), prompts and goldens (Steps 1 and 5), templates and `reset-spec-review` (Step 6).
- **Integration:** routing, exit-code, worktree and rerun cases, and every printed command (Step 7).
- **E2E:** N/A, no end-to-end suite.
- **Manual:** the spec's Human Test Plan. The pipeline uses the installed canon, so run it with this branch's build or after release.

## Rollback Plan

Revert the commit and rebuild `dist/`. There is no data migration: `blocked` and `escalations` already exist. A task parked by this stop resumes on an older version with `canon run <id>`, which plans again without the stop.
