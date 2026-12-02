# Code Review: gemini-provider

> Reviewer: Claude | Spec: `tasks/gemini-provider/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

Code review is synthesized by a foreman from its lenses: an anchored Claude lens that applies the Stage 1 / Stage 2 charter below and a cold-Claude lens that reads only the diff. In mixed mode a third, cold-Codex lens, pre-obtained by the orchestrator as an unanchored diff review from a different model family, joins them; Claude mode has the anchored and cold-Claude lenses only. The foreman writes this single consolidated artifact and verdict.

The anchored review runs in two stages on the first round. **Stage 1 is a gate.** If it fails, skip Stage 2 entirely and send back — do not write code-quality findings against code that's about to change.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

Reviewed head: `aeca0b7ede22924ca294304bc0ac036cdd3d3f23` (merge base with `main`: `38570148fdc1f22e3bd9d58fb08f83ac3a790142`). Lenses: anchored Claude, cold-Claude, and the injected cold-Codex findings (this task is pinned to `mixed`). All three returned in charter format.

## Stage 1 — Spec Compliance (gate)

### Validation Gate

Did the implementer's `handoff.md` pass all applicable checks?

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (Red-First Evidence row against pre-fix code, a [wrong-premise] Blocker, or the environment-bound escape's outcome) — no AC is red-first
- [x] Self-Check evidence in the effective record is not contradicted by the diff — one soft spot: the `tests/run-task-validation.test.ts` row listed as a preservation guard cannot fail (nit N2)

Anchored lens re-ran five test files in full (236 tests) and 31 filtered gemini/agy tests across the code-review, routing, base-drift, providers, cli, task-cli and validation files: all pass. Cold-Claude ran `npx tsc --noEmit`: clean. Neither lens re-ran the full suite or `npm run build`; those results come from the handoff.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1: Provider parsing and preset | Pass | `src/lib/pipeline-policy.ts` `PROVIDERS`, `ROLE_ASSIGNMENTS`, cold-lens flags; literal rows in `tests/pipeline-policy.test.ts`. |
| AC-2: Exhaustive branches | Pass | Grep re-run: the only hit is `src/lib/pipeline-policy.ts:498` (raw parser input vs `'codex'` hint), listed in the handoff audit. |
| AC-3: Gemini dispatch and branch outcomes | Pass | Dispatch/display names, re-review and park-resume as mixed, retry text without "commit", agy park hint and crash reason all tested and passing. |
| AC-4: Mixed and claude unchanged | Pass | Prompt golden: 0 changed, 0 removed, 5 added `gemini_*` keys. Completion golden: only provider lists gain `gemini`. |
| AC-5: Task CLI | Pass | `tests/task-cli.test.ts` pin, mixed→gemini switch clears codex implementer and keeps claude reviewer; completions from `PROVIDERS`. |
| AC-6: Session safety | Pass | Tagging and reset matrix tested. The validation row is vacuous (nit N2) but the behavior holds. |
| AC-7: agy argv | Pass | `tests/agent-prompt-argv.test.ts` pins fresh, resumed, interactive and cold argv plus cwd. See spec gap S1 for the interactive prompt. |
| AC-7b: Process transport | Pass | Interactive uses `runCommandOrDie`; headless uses detached `streamProcess`; stdin test passes. |
| AC-8: Stream parsing and failure semantics | Pass | SUCCESS/ERROR/missing/CANCELED/unknown/malformed/SUCCESS+non-zero and spawn/stall/signal covered; every `runAgy` call given a metrics context records one row. The one-shot retry records none because the shared `retryAgentForPhase` passes no metrics context for any backend, as on `main` for Codex; the retry path is outside the adapter AC-8 verifies, so this is nit N1, not an AC failure. |
| AC-9: Failed-run routing | Pass | Crash parks (ERROR/4 and missing result/0), recorded-done advance, implement retry with `--conversation`. |
| AC-10: Prompts | Pass | Gemini goldens carry no `codex`; startup says the orchestrator owns commits. |
| AC-11: Cold review runs and hard-fails | Partial | Pin, HEAD-move, merge-base/file-list failure parks, records, stale-file removal and foreman ranges are tested. The prompt is not spec-blind when the range contains `tasks/` (finding C1). |
| AC-12: Model matrix and config | Pass | Per-cell literals, delicate→XL, `codex.implement_effort` isolation, precedence, non-Gemini rejection. |
| AC-13: Doctor and init | Pass | Missing agy, catalog pass with not-logged-in stderr, non-Gemini override, missing id, list failure, no Codex checks. No negative test for mixed/claude (nit N6). |
| AC-14: `--ship` skips agy | Pass | Plain-ship test with agy absent and invalid override passes. |
| AC-15: Test fixtures | Pass | Fake agy in both helpers and CI smoke; e2e gemini run passes. |
| AC-16: Docs and guidance | Partial | Spec grep is clean, but the provider-switch instruction (C2) and the product-context roadmap (C3) still restate the two-provider world. |
| AC-17: Build | Pass | Handoff reports rebuild and repeat-hash match; lenses did not re-run the build. CI enforces it. |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail** — skip Stage 2, final verdict below is `Changes requested`

The two Partial ACs are narrow defects in otherwise complete work, so they are routed as Stage 2 correctness findings rather than a Stage 1 send-back.

## Stage 2 — Code Quality (only if Stage 1 passed)

### Summary

The implementation is broad and careful: the exhaustive `Record`/`switch` conversion is clean, the explicit `SUCCESS` rule and pinned round are well tested, and mixed/claude goldens are untouched. The blocking issues are narrow: the cold-Gemini prompt contradicts its own spec-blind rule when task artifacts are in range, its inline file list is unbounded in a single argv string, and two docs still describe the old provider set. One finding (S1) is a spec gap the implementer should not try to fix this round.

### Findings

#### Correctness Bugs

- **C1 — Cold-Gemini prompt exposes `tasks/` artifacts** (`code-bug`; flagged by 3 lenses: cold-Codex P2, anchored, cold-Claude). `src/orchestrator/prompts/index.ts:646-652` tells agy to run an unfiltered `git diff <base>..<head>` and lists every path from `getPathsInRange(coldRange)` (`src/orchestrator/phases/code-review.ts:480`), while also saying "Do not open, list, or search anything under `tasks/`". Failure: once a range contains committed task artifacts, the prompt lists `tasks/<id>/spec.md`/`handoff.md`/`review.md` and the prescribed command prints their contents, so the spec-blind lens (Decision §4 *Prompt*, AC-11) sees the spec. Verified: `commitQaArtifacts` (`src/orchestrator/main.ts:1165`) commits task artifacts on the task branch at QA end, so a `--reroute` after QA puts them in the next full range; other routes (a committed amendment, a delta range spanning a human_review commit) are inferred examples. The pinned range here contains no `tasks/` paths, so this round's cold review was not affected. Fix: exclude `tasks/` from the file list and add a pathspec exclusion (for example `-- . ':(exclude)tasks'`) to the diff command; add a test with a `tasks/` file in range.
- **C2 — Provider-switch instruction omits `gemini`** (`code-bug`; flagged by 2 lenses: cold-Codex P2, anchored). `docs/pipeline-orchestrator.md:271` and `templates/docs/pipeline-orchestrator.md:271` still say "Switch an existing task with `canon task set <id> provider claude` (or `mixed`)" directly below a paragraph that lists Gemini. AGENTS.md's Code Review Rules make a stale contract restatement a P2, and AC-16 requires every provider listing to name `gemini`. Fix: name all three values (for example `provider <mixed|claude|gemini>`) in the root doc, then `npm run sync-templates`.
- **C3 — Product-context roadmap still lists Gemini as future** (`code-bug`; anchored). `docs/product-context.md:134` reads "Future: Additional agent-CLI adapters (Gemini, Aider)", while `README.md` now says "beyond Claude Code, Codex CLI and Antigravity" and the handoff Changes row claims the roadmap was updated. Fix: update the roadmap line to match the README.
- **C4 — Unbounded changed-file list in the cold-Gemini argv** (`code-bug`, low severity; flagged by 2 lenses: cold-Codex P2, cold-Claude). `promptColdReviewAgy` (`src/orchestrator/prompts/index.ts:664-669`) embeds every changed path into the single `-p` argument built at `src/orchestrator/agents/agy.ts:132-133`. On Linux a single argument is capped near 128 KiB, so a very large range (for example 1,500 paths of about 125 bytes) fails to spawn with `E2BIG`, parks the mandatory cold lens, and re-parks deterministically on every re-run of the same range. Fix: cap the inline list by bytes, and when truncated say how many paths were omitted and tell agy to get the full list with `git diff --name-only <base>..<head>` (with the C1 `tasks/` exclusion). The foreman's own argv exposure to long findings predates this task and is not part of this finding.

#### Risk / Guardrails

(none beyond the correctness items above)

#### Optional Cleanup / Nit

- **N1 — One-shot retry records no metrics row** (cold-Codex P3, anchored). `retryAgentForPhase` calls `backend.run` without `metricsContext` (`src/orchestrator/main.ts:4485`), so an agy retry leaves no row. The same call exists on `main` for Codex retries, so this predates the task; fixing it for every backend is reasonable but not required here.
- **N2 — Vacuous validation test** (anchored). `tests/run-task-validation.test.ts:4894` passes on `main` unchanged because `validateStatus` never reads `session_backends` or `phases.*.agent`. Consider either dropping the "preservation guard" claim or asserting something that can fail.
- **N3 — Override validation accepts effort-suffixed ids** (anchored, cold-Claude). `isGeminiFamily` (`src/lib/pipeline-policy.ts:84`) accepts `gemini-4-hydrogen-high`, which resolves to `gemini-4-hydrogen-high-high`, while `docs/pipeline-orchestrator.md:283` says an override must not carry an effort suffix. Doctor catches it as a missing catalog id; run startup does not. Either reject a trailing `-low|-medium|-high|-xhigh` or soften the doc.
- **N4 — Git-probe park hint points at agy sign-in** (cold-Claude). A failed merge-base or file-list probe in `src/orchestrator/phases/code-review.ts:476-480` throws an `agent: 'agy'` error, so the park prints the agy cause list (`src/orchestrator/main.ts:4538`: sign-in, model availability, network). The reason text does name the merge base, so this is a misleading hint, not lost information.
- **N5 — `agy models` probe has no timeout** (anchored, cold-Claude). `spawnSync('agy', ['models'], …)` at `src/cli/commands/doctor.ts:936` can hang doctor on network or auth trouble. A modest `timeout` with a clear failure message would bound it.
- **N6 — No negative doctor test for mixed/claude** (anchored). AC-13's "no agy check runs" for mixed/claude holds by the `requiredAgents.has('agy')` gate but no new test pins it.
- **N8 — A dead agy conversation id has no reset escape** (cold-Claude, low confidence, inferred, not reproduced). `--conversation <id>` has no fresh-session fallback, and `reset-spec-review` deliberately keeps the agy reviewer session (Decision §2, AC-6). If a stored id is deleted or expires, every re-run resumes it and parks again; the only escape found is switching provider away and back (`src/task/index.ts` has no per-slot session clear). Codex has the same shape. Worth a recovery-doc line or a follow-up; new recovery paths are outside this task.
- **N7 — Codex config section still gates gemini runs** (anchored). `requireCodexSection()` (`src/orchestrator/main.ts:5027`) still stops a gemini run on a malformed `codex` section. claude mode behaves the same and the spec does not require skipping it.

#### Spec Gaps

- **S1 — Interactive agy with a stored session gets a resume prompt in a fresh session** (`spec-gap`; flagged by 3 lenses: cold-Codex P2, anchored, cold-Claude). `src/orchestrator/agents/agy.ts:70,77` applies `toResumePrompt` whenever `resumeId` is set, logs "resuming", but the interactive argv has no `--conversation`, so agy starts fresh with the startup block stripped and the "[Resumed session …]" banner; upstream, spec_review also selects the "spec has been revised since your last review" prompt for the stored session. Failure: `canon run <id> -I` on a gemini task whose spec_review holds an agy session. This is the code the spec asks for: Decision §2 says "resume startup stripping behave as in mixed", AC-7 pins an interactive argv without `--conversation`, and Codex interactive has the identical shape (`src/orchestrator/agents/codex.ts:40,59`). The fix (treat a gemini interactive launch as fresh when choosing the phase prompt and rendering it, or resume interactively if agy supports `--conversation` with `--prompt-interactive`) is a sixth gemini-specific exception the spec does not grant, and fixing it for mixed is out of scope under the "Existing providers" non-goal. **Implementer: leave this as is this round.** It needs a human decision: amend the spec with the exception, or accept it in Known Risks alongside a mixed follow-up.

### Anchored findings not upheld

- Cold prompt omits the headless block (anchored, spec gap): not upheld. AC-10's shared headless block is about phase runs; Codex's cold review (`codex exec review`) receives no headless block either, and the block's write-artifact and phase-command instructions conflict with a read-only lens. Handoff Blocker #2 records the reasoning.
- `agy models` output parse may misread bullets or tables (anchored, low confidence): not upheld. Cold-Claude ran the real `agy models` and confirmed the first token of each id line is the id and the header line is harmless.

### Dismissed Cold Findings

- Dismissed (cold-Claude): cold-Gemini runs with `--dangerously-skip-permissions --mode accept-edits` and nothing detects edits - the spec's Human-decided Judgment Call "Read-only enforcement for agy" (`tasks/gemini-provider/spec.md:102`) explicitly chose prompt-only read-only with no snapshot check, and Known Risks "No enforced read-only" (`tasks/gemini-provider/spec.md:368`) accepts the consequence.
- Dismissed (cold-Claude): the foreman's full range re-resolves `baseBranch` instead of reusing the merge-base SHA - the spec's Judgment Call "Foreman full-range form" (`tasks/gemini-provider/spec.md:123`) chose `<base branch>...<pinned SHA>` deliberately, noting that moving the base forward does not change the merge base with a pinned head.
- Dismissed (cold-Claude): `RESUMED_REVIEW_IS_RE_REVIEW.gemini = true` claims a revision after a crash-park resume - Decision §2 (`tasks/gemini-provider/spec.md:56`) requires spec_review re-review detection to behave as in mixed, and AC-3 tests it.
- Dismissed (cold-Claude): the canon provenance stamp records no agy version - Non-Goals "Provenance and allowlist" (`tasks/gemini-provider/spec.md:135`) rules out stamp changes; agy model and effort land in invocation metrics instead.
- Dismissed (cold-Claude): `docs/decisions.md:539,547` restate the two-provider contract - both sit in entries dated 2026-10 ("Provider-scoped orchestrator cold lens" and "Per-task provider pins and backend-tagged sessions"), before this task, which AC-16's verify command explicitly exempts; the new gemini decision entry records the current contract.
- Partially upheld (cold-Claude): unbounded prompt inputs could hit `E2BIG` - the cold-Gemini file-list part is upheld as C4; the foreman's exposure to long cold findings predates this task (cold-Codex findings were already uncapped) and is not a finding here.

All five cold-Codex findings are upheld: C1, S1, C4, C2 and N1.

## Final Verdict

- [ ] **Approved** — ship as-is
- [ ] **Approved with nits** — ship after addressing optional items (or not)
- [x] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
- [ ] **Spec gap** - root cause is the spec, not the code; halt for human instead of routing to implement

Implementer scope for the next round: C1–C4 (required), N1–N8 (optional). S1 is for the human, not the implementer: it needs a spec amendment or an explicit acceptance.

---

<!--
On re-review, append below this line:

Heading rule for ANY append to this file: only real review rounds may use a
`## Round N` heading. The verdict parser scopes to the latest `## Round` body —
an administrative block (pre-flight rejection, halt note, audit stamp) headed
`## Round …` with no verdict checkbox makes the parser return no verdict and
breaks routing. Administrative appends use a non-Round heading (e.g.
`## Pre-Flight Rejection (round N)`) and omit the verdict checkbox entirely.

## Round N — verifying iteration N-1's response to round N-1

**Scope:** Full | Delta — base `<baseBranch or prevSHA>` — reason: <trigger reason, or "delta">

### Stage 1 — Acceptance Criteria Re-Check

Re-fill this table with every AC from spec.md against the latest code. Earlier AC tables were snapshots of earlier iterations, not reusable proof. ACs whose relevant code paths did not change may be marked `Met (unchanged from round N-1)` with a one-line evidence pointer.

| AC | Status | Notes |
|---|---|---|
| AC-1: ... | Met / Partial / Not Met | ... |
| AC-2: ... | Met / Partial / Not Met | ... |

### Verifying Round N-1 findings

- _correctness bug:_ "<one-line summary>" → addressed (file:line; AC-N now Met in table above) ✓ / still open / no longer relevant
- _risk/guardrail:_ ... → ...

### New findings (only NEW issues introduced by Iteration N's changes)

(none / list)

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [ ] Changes requested
- [ ] Spec gap

> Round 3+: findings must be `correctness bug` or `spec gap` only — no `optional cleanup/nit` and no wording-only changes. We are tightening, not exploring.
-->

## Round 2 — verifying iteration 2's response to round 1

**Scope:** Full — base `main` — reason: delicate

Reviewed head: `31da4fbe237892064291e0cd2ba9d013115e7a84` (previous round: `aeca0b7ede22924ca294304bc0ac036cdd3d3f23`). Lenses: anchored Claude, cold-Claude, and the injected cold-Codex findings for `main...31da4fb`. All three returned in charter format.

### Stage 1 — Acceptance Criteria Re-Check

Iteration 2 touched only `src/orchestrator/prompts/index.ts` (cold-Gemini prompt), two test files, three docs and the rebuilt `dist/orchestrator/run-task.js`. Validation gate: the Iteration 2 re-run table is all Pass (handoff); the anchored lens re-ran `tests/agent-prompt-argv.test.ts`, `tests/run-task-code-review.test.ts` and `tests/run-task-prompts.test.ts` (170 pass), `npm run sync-templates:check` and `npm run docs-refs-check` (clean). The full suite and build-equality check were not re-run by any lens; those results are the handoff's. No AC is red-first. The effective Self-Check rows (Iteration 2) are not contradicted by the diff.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met (unchanged from round 1) | Policy code untouched. |
| AC-2 | Met (unchanged from round 1) | No branch code changed; only audited hit remains `src/lib/pipeline-policy.ts:498`. |
| AC-3 | Met (unchanged from round 1) | Dispatch and routing untouched. |
| AC-4 | Met | Neither golden file changed this iteration; the cold-agy prompt is Gemini-only. |
| AC-5 | Met (unchanged from round 1) | Switch doc now lists all three values. |
| AC-6 | Met (unchanged from round 1) | Session code untouched. |
| AC-7 | Met (unchanged from round 1) | `src/orchestrator/agents/agy.ts` untouched; S1 still open. |
| AC-7b | Met (unchanged from round 1) | Transport untouched. See C6 for the no-terminal case. |
| AC-8 | Met (unchanged from round 1) | Parser untouched; retry metrics remain nit N1. |
| AC-9 | Met (unchanged from round 1) | Routing untouched. |
| AC-10 | Met (unchanged from round 1) | Phase templates untouched. |
| AC-11 | Met | File list and both Git commands exclude `tasks/` via `':(top,exclude)tasks'`; the real-Git fixture executes the rendered command (`tests/run-task-code-review.test.ts:2053-2066`); the list is byte-capped with a pinned fallback. Anchored lens confirmed the pathspec against a real range from the root and from `src/`. |
| AC-12 | Met (unchanged from round 1) | Docs now separate the prefix check from the no-suffix advice. |
| AC-13 | Met (unchanged from round 1) | Doctor untouched. |
| AC-14 | Met (unchanged from round 1) | Ship untouched. |
| AC-15 | Met (unchanged from round 1) | Fixtures untouched. |
| AC-16 | Partial | C2 and C3 fixed, but the main-checkout config exception still names only `codex` in three places (C5). |
| AC-17 | Met | `dist/orchestrator/run-task.js` at `31da4fb` carries the new prompt; build equality per handoff and CI. |

### Verifying Round 1 findings

- _correctness bug:_ C1 cold-Gemini prompt exposes `tasks/` → addressed (`src/orchestrator/prompts/index.ts:649-685`; fixture proves the unfiltered diff has the spec text and the rendered command does not) ✓
- _correctness bug:_ C2 provider-switch instruction → addressed (`docs/pipeline-orchestrator.md:271`, `templates/docs/pipeline-orchestrator.md:271`) ✓
- _correctness bug:_ C3 product-context roadmap → addressed (`docs/product-context.md:134`) ✓
- _correctness bug:_ C4 unbounded file list → addressed (50,000-byte UTF-8 cap; omitted count matches the `--no-renames` fallback because `-M --name-status` keeps both rename sides; prompt stays near 52 KB, under the 128 KiB argument limit) ✓
- _nits:_ N2 and N3 addressed by handoff and doc wording; N1, N4–N8 deferred, as allowed.
- _spec gap:_ S1 → still open; unchanged code, re-recorded as a handoff Blocker. Needs the human.

### New findings

#### Correctness Bugs

- **C5 — Main-checkout config exception still names only `codex`** (`code-bug`; cold-Codex P2). `docs/pipeline-orchestrator.md:391` and `templates/docs/pipeline-orchestrator.md:391` say "the main checkout is canonical only for the `codex` config section and `--ship`", and `docs/architecture.md:122` says "The `codex` section is the exception". The `agy` section is read only from the main checkout too (`docs/pipeline-orchestrator.md:283`, `docs/patterns.md:162`). Failure: an operator follows the worktree guidance, edits `agy.models.*` in an in-flight task's worktree, and the run silently keeps the old model. AGENTS.md's Code Review Rules make this stale restatement a P2. Fix: name both sections in all three places, then `npm run sync-templates`.
- **C6 — Interactive agy with no usable terminal reports success** (`code-bug`; cold-Codex P2, reproduced by Codex with a fake agy). `src/orchestrator/agents/agy.ts:75-81` returns `exitCode: 0` whenever `runCommandOrDie` returns, and the spec's own Problem section records that agy 1.5.22 cannot open `/dev/tty` without a terminal and still exits 0 (`tasks/gemini-provider/spec.md:21`). Failure: `canon run <id> -I` from a context with no controlling terminal on a gemini task whose spec_review holds a prior round's verdict; agy exits 0 at once, the crashed-review park (which keys on non-zero exit) does not fire, and evidence recovery advances from the stale verdict. This is the exact hazard the spec's "Success signal" Judgment Call exists to prevent for headless runs. Fix in the adapter: before launching interactive agy, require a terminal on stdin and stdout and otherwise fail without launching (an `AgentSessionError` or a clear die), with a test for the no-terminal case. The AC-7b stdin test (`tests/agent-prompt-argv.test.ts:124-143`) feeds the interactive builder through a pipe, so a bare `process.stdin.isTTY` gate would break it: make the terminal probe injectable through the adapter's existing `options` argument (defaulting to the real `isTTY` checks) and have that test inject a passing probe. This is adapter-local and leaves mixed's Codex path unchanged; if the implementer believes it needs a spec exception, record a Blocker rather than skipping it.

#### Risk / Guardrails

(none beyond the above)

#### Optional Cleanup / Nit

Carried from round 1 and still open: N1 (retry metrics; cold-Codex P3 again), N3 (`isGeminiFamily` at `src/lib/pipeline-policy.ts:84` still accepts an effort-suffixed value; the docs now describe this accurately, and the spec's rule is the prefix only, `tasks/gemini-provider/spec.md:86`; cold-Claude again), N4, N5 (`agy models` timeout; cold-Codex P3 and cold-Claude again), N6, N7, N8 (dead conversation id; cold-Claude again). New:

- **N9** (anchored) — The Gemini-only pinned cold-Claude retrieval commands in `src/orchestrator/prompts/templates/code-review-foreman.md:36,51,55,128` have no `tasks/` exclusion, the same class as C1 on the other spec-blind lens. The injected diff from `getScopedDiffInRange` (`src/orchestrator/git.ts:343-344`) has the same exposure in every provider, so this is parity, not a regression. Worth one shared exclusion helper across all spec-blind diff sites as a follow-up.
- **N10** (anchored) — The fallback `git diff --name-only --no-renames` at `src/orchestrator/prompts/index.ts:655` C-quotes non-ASCII paths under the default `core.quotePath`, while the inline list shows raw UTF-8 (`docs/patterns.md:289`). Add `-c core.quotePath=false`.
- **N11** (anchored) — "1 changed paths omitted" at `src/orchestrator/prompts/index.ts:655`.
- **N12** (cold-Claude) — When agy exits 0 without `SUCCESS`, the adapter reports exit 1 and `src/orchestrator/main.ts:4652-4656` prints "agy spec review exited with status 1", which the process did not do. The adapter's own warning names the real cause; the routing text could say "failed (no SUCCESS result)".
- **N13** (cold-Claude) — `runColdAgyReview` (`src/orchestrator/agents/agy.ts:131-139`) records metrics without `try/finally`, unlike `runAgy` and the Codex cold path, so a thrown error leaves no failed row.
- **N14** (cold-Claude) — `src/orchestrator/docs-freshness.ts:195,222` report unparseable or unreadable `.canon/config.json` as an invalid `agy` section with "Fix that key", while the Codex loader separates the unreadable case.
- **N15** (anchored) — When every changed path is under `tasks/`, the cold prompt renders an empty scope and agy still runs; harmless ("No findings." is valid) but wasted.

#### Spec Gaps

- **S1 — Interactive agy with a stored session gets a resume prompt in a fresh session** (carried from round 1; flagged again by cold-Claude). Unchanged; still needs a spec amendment or explicit acceptance.
- **S2 — A pinned gemini verdict can advance a head nobody reviewed** (`spec-gap`; flagged by 2 lenses: cold-Codex P1, reproduced with a fixture; cold-Claude medium). The round pins `headSha` (`src/orchestrator/phases/code-review.ts:396`) and every gemini lens reviews it (`src/orchestrator/phases/code-review.ts:516-519`), but nothing compares the live `HEAD` to the pinned SHA before the verdict is accepted. Failure: a commit lands during the multi-minute cold-Gemini run or the foreman session (from the operator, or from the cold agy session itself, which runs with `--dangerously-skip-permissions` and is read-only by prompt only); the foreman approves the pinned commit and the phase advances the live checkout, unreviewed commit included, to QA. Codex reproduced this with a commit to an already-allowlisted file. Why spec-gap rather than code-bug: the spec mandates the pinned round (Decision §4 *Pinned round*, `tasks/gemini-provider/spec.md:74`) but says nothing about a moved `HEAD` at verdict time; its Known Risks only cover file reads (`tasks/gemini-provider/spec.md:373`); and the Human Judgment Call "Read-only enforcement for agy" (`tasks/gemini-provider/spec.md:102`) explicitly declined before/after snapshot checks, which a `HEAD` recheck closely resembles. The pattern `docs/patterns.md` §"Bind a gate or record to the state the action actually used" is satisfied as written: the round record's reviewed SHA is pinned before the external process starts and describes what the lenses saw; the pattern does not say what a phase must do when the live state moves past that record. Choosing the response (park, force a fresh or delta round, or accept) adds a gate whose routing through each verdict and recovery path the spec must define. Mixed has a narrower version of the same gap (its foreman reads live `HEAD`, but a commit during the foreman session is equally unreviewed), so the human may want one rule for both. **Implementer: do not add this gate this round.**
- **S3 — Spec wording lags the round-1 fix** (anchored, low). Decision §4 *Prompt* and AC-11 still say "the changed-file list computed from that range" (`tasks/gemini-provider/spec.md:75,216`), and Affected Files still names a standalone [src/orchestrator/prompts/templates/cold-review-agy.md](src/orchestrator/prompts/templates/cold-review-agy.md). The code now filters `tasks/` and truncates, as round 1 required. Fold into the S1/S2 amendment pass.

### Dismissed Cold Findings

- Dismissed (cold-Claude): the cold agy session can edit or create files in the worktree and nothing checks `git status` afterwards - the Human Judgment Call "Read-only enforcement for agy" (`tasks/gemini-provider/spec.md:102`) chose prompt-only read-only with no snapshot check, and Known Risks "No enforced read-only" (`tasks/gemini-provider/spec.md:368`) accepts it. The commit half of this finding (a moved `HEAD`) is kept as S2.
- Dismissed (cold-Claude): the foreman's full range re-resolves `baseBranch` while cold-Gemini used the resolved merge base - the Judgment Call "Foreman full-range form" (`tasks/gemini-provider/spec.md:123`) chose `<base branch>...<pinned SHA>` deliberately; same dismissal as round 1.
- Dismissed (cold-Claude): cold-Gemini success requires exit 0 while cold-Codex tolerates a non-zero teardown - Decision §3 "Success is explicit" (`tasks/gemini-provider/spec.md:67`) requires `SUCCESS` plus exit 0 for every headless run, and the cold review is a headless run (`tasks/gemini-provider/spec.md:63`).
- Dismissed (cold-Claude): the provenance stamp lacks an agy version - Non-Goals "Provenance and allowlist" (`tasks/gemini-provider/spec.md:135`); same as round 1.
- Dismissed (cold-Claude): the omitted-path count can disagree with the `--no-renames` fallback, and raw path names can inject prompt text - the anchored lens verified that `-M --name-status` parsing keeps both rename sides (`src/orchestrator/git.ts:610-624`), matching the fallback's delete-plus-add listing; and the prescribed `git diff` already feeds file contents to agy verbatim, so path names add no new injection surface.
- Dismissed (cold-Claude): the `agy models` catalog parse may misread headers or bullets - round 1's cold-Claude ran the real `agy models` and confirmed the first token of each id line is the id.

All five cold-Codex findings are upheld: S2 (P1), C6 (P2), C5 (P2), N1 (P3), N5 (P3).

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

Implementer scope for the next round: C5 and C6 (required); nits optional. S1, S2 and S3 are for the human: each needs a spec amendment or an explicit acceptance before this task can be approved.

## Round 3 — verifying iteration 3's response to round 2

**Scope:** Full — base `main` — reason: delicate

Reviewed head: `e171f6398b6fc710c970233bc2b10b773bc187ea` (previous round: `31da4fbe237892064291e0cd2ba9d013115e7a84`). Lenses: anchored Claude, cold-Claude, and the injected cold-Codex findings for `main...e171f63`. All three returned in charter format. Round 3 discipline applies: only correctness bugs and spec gaps drive the verdict; nits and wording are folded below and do not.

### Stage 1 — Acceptance Criteria Re-Check

Iteration 3 changed `src/orchestrator/agents/agy.ts` (interactive terminal guard), two test files, docs and the rebuilt `dist/orchestrator/run-task.js`. Validation gate: the Iteration 3 re-run table is all Pass (handoff: 2514 pass, 2 skipped). The anchored lens ran `tests/run-task-safety-base-drift.test.ts`, `tests/agent-prompt-argv.test.ts` and `tests/run-task-safety-providers.test.ts` at `e171f63` (112/112 pass), ran the new no-terminal test against the `31da4fb` tree (fails: fake agy launched and the stale `approved` verdict advanced to plan), and rebuilt `dist/` from an export (byte-identical apart from one esbuild path comment from its scratch `node_modules` link). Lint, type-check, the full suite, `sync-templates:check` and `docs-refs-check` were not re-run by any lens; those results are the handoff's. No AC is red-first. The effective Self-Check (Iteration 3) holds, except that its Restatement-sweep claim about `docs/pipeline-orchestrator.md` covers line 391 but not line 424 (folded item F1).

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met (unchanged from round 2) | Policy untouched. |
| AC-2 | Met (unchanged from round 2) | The new guard branches on the `interactive` boolean, not a provider or backend. |
| AC-3 | Met (unchanged from round 2) | Dispatch and routing untouched. |
| AC-4 | Met | Key-by-key golden comparison against `main`: 0 changed, 0 removed, 5 `gemini_*` added; completion lists only gain `gemini`. |
| AC-5 | Met (unchanged from round 2) | Task CLI untouched. |
| AC-6 | Met (unchanged from round 2) | Session code untouched. |
| AC-7 | Met | Interactive argv unchanged once the probe passes (`tests/agent-prompt-argv.test.ts:97-99`). S1 still open. |
| AC-7b | Met | The pipe fixture injects `hasTerminal`, so inherit-vs-EOF is still proven (`tests/agent-prompt-argv.test.ts:141-143`). The probe is test-only: `agyBackend.run` passes no options. |
| AC-8 | Met (unchanged from round 2) | Headless parser untouched. |
| AC-9 | Met | New case `tests/run-task-safety-base-drift.test.ts:1954` pins that a refused interactive launch leaves spec_review incomplete; red on `31da4fb`, green on `e171f63`. |
| AC-10 | Met (unchanged from round 2) | Prompts untouched. |
| AC-11 | Met (unchanged from round 2) | Cold prompt and foreman template untouched. |
| AC-12 | Met (unchanged from round 2) | Config code untouched. |
| AC-13 | Met (unchanged from round 2) | Doctor untouched. |
| AC-14 | Met (unchanged from round 2) | Ship untouched. |
| AC-15 | Met (unchanged from round 2) | Fixtures untouched. |
| AC-16 | Met (foreman) / Partial (anchored lens) | All three round-2 sites now name both sections (`docs/architecture.md:122`, `docs/pipeline-orchestrator.md:391` and mirror) plus `README.md:431`; terminal requirement documented. The anchored lens rated this Partial and signalled `changes_requested` over `docs/pipeline-orchestrator.md:424` (F1). The foreman folds it: line 424 omits `agy` but does not contradict line 391 of the same file, which now states the rule for both sections, so under round-3 discipline it is an incomplete restatement, not a correctness bug. It rides along with C7 this round. |
| AC-17 | Met | `dist/orchestrator/run-task.js` carries the guard; rebuild matches. |

### Verifying Round 2 findings

- _correctness bug:_ C5 main-checkout config exception names only `codex` → addressed at the three cited sites ✓. A fourth, softer restatement at `docs/pipeline-orchestrator.md:424` is folded as F1.
- _correctness bug:_ C6 interactive agy with no terminal reports success → addressed (`src/orchestrator/agents/agy.ts:68-70` dies before any log, metric or launch; headless retries and the cold review never take that branch; regression test red-then-green) ✓
- _spec gaps:_ S1, S2, S3 → still open, correctly re-recorded as handoff Blockers. Re-flagged this round by cold-Codex (S2 as P1, S1 as P2) and cold-Claude.

### Stage 2 — New findings

#### Correctness Bugs

- **C7 — Gemini-only foreman instructions hand cold-Claude an unfiltered range** (`code-bug`; flagged by 2 lenses: cold-Codex P2, anchored; same class as round-1 C1). Two blocks exist only in gemini renders (inside `{{#coldRangePinned}}`) and were added by this task: the truncated-diff instruction at `src/orchestrator/prompts/templates/code-review-foreman.md:36` ("retrieve the remainder with `git diff <base>...<pinned SHA>`", given to both Claude lenses) and the cold-Claude follow-up retrieval at `src/orchestrator/prompts/templates/code-review-foreman.md:128` (`git diff <base>...<pinned SHA>` in full scope, `git diff <deltaBase>..<pinned SHA>` in delta). Failure: after a QA-end commit (`commitQaArtifacts`, `src/orchestrator/main.ts:1165`) and a `--reroute`, a gemini round with a truncated diff tells cold-Claude to run a command that prints the committed `tasks/<id>/spec.md` and `handoff.md`, breaking its spec-blind framing. In the same truncated case, mixed directs the lenses to "the changed files named in the handoff Changes table", which carries no task artifacts, so this is a gemini regression, not parity. The spec does not pin the unfiltered form: Decision §4 *Pinned round* (`tasks/gemini-provider/spec.md:74`) and AC-11 (`tasks/gemini-provider/spec.md:219-221`) fix the range (`<base branch>...<pinned SHA>`, `<delta base>..<pinned SHA>`), which a trailing pathspec leaves intact; AC-4 pins only existing (mixed/claude) golden keys, and these blocks never render for mixed. Fix: give cold-Claude its own retrieval command with the same exclusion the cold-Gemini prompt uses (`-- ':(top,exclude)tasks'`), at `:128` and for the cold-Claude half of `:36`; keep the anchored lens's full range (`:36`, `:115`) unfiltered; update the gemini goldens and the range assertions in `tests/run-task-prompts.test.ts:1729-1746`. Do not touch the shared `{{#isDeltaScope}}` lines or the injected diff; those stay in S4.
- **F1 (ride-along, not verdict-driving)** — fix `docs/pipeline-orchestrator.md:424` and its mirror in the same pass (see Folded below).

#### Spec Gaps

- **S1** (carried; flagged again by cold-Codex P2 and cold-Claude) — interactive agy with a stored session gets a resume-only prompt in a fresh conversation (`src/orchestrator/agents/agy.ts:72-80`). Unchanged from rounds 1–2.
- **S2** (carried; flagged again by cold-Codex P1 and cold-Claude medium) — a pinned gemini verdict can advance a head no lens reviewed (`src/orchestrator/phases/code-review.ts:441,494-519`). Unchanged from round 2. Add to the decision: the anchored charter `.claude/agents/code-review-anchored.md:41` (and `templates/.claude/agents/code-review-anchored.md:41`) unconditionally says "Verify handoff claims by running `git diff HEAD -- <file>`", while the gemini foreman tells the anchored lens to use the pinned range (`src/orchestrator/prompts/templates/code-review-foreman.md:115`). Both reach the lens; in a moved-`HEAD` round the charter rule reads past the pinned SHA (cold-Codex P2, anchored). The charter is outside this task's Affected Files, so the amendment that decides S2 should also decide whether this rule becomes range-aware.
- **S3** (carried) — spec wording for the cold-Gemini file list and the cold prompt's location lags the round-1 fix.
- **S4 — Spec-blind `tasks/` exclusion on the shared diff surfaces** (`spec-gap`; the remainder of the cold-Codex P2 / anchored finding after C7). The shared `{{#isDeltaScope}}` retrieval lines at `src/orchestrator/prompts/templates/code-review-foreman.md:40,51,55,118` render for mixed too, and the injected diff from `getScopedDiffInRange` (`src/orchestrator/git.ts:343-344`) has no pathspec in any provider. Filtering them changes mixed prompts and goldens, which AC-4 and the "Existing providers" non-goal (`tasks/gemini-provider/spec.md:134`) rule out for this task. This is the third round the same bug class has surfaced at a new site (C1, N9, now C7/S4); per the foreman rules of thumb it calls for one shared spec-blind exclusion helper routed through every cold-lens diff surface in every provider, which needs the human's call.

#### Folded (non-blocking under round-3 discipline)

- **F1** (anchored) — `docs/pipeline-orchestrator.md:424` and `templates/docs/pipeline-orchestrator.md:424` still say "The `codex` section is validated separately from the main checkout…" without `agy`. Line 391 of the same file now states the rule for both sections, so this is an incomplete restatement, not a contradiction. Related omissions: `docs/codebase-map.md:41,46`; `README.md:194,350,432-437` (no statement of what an invalid `agy` section does); `docs/decisions.md:625` and `README.md:367` omit the terminal requirement. Fix these in the same pass as the S1–S4 amendment.
- **F2** (anchored, inferred) — `canon run <id> -I` started with non-TTY stdout auto-detaches (`src/orchestrator/main.ts:5155`, `src/orchestrator/cli.ts:279-280`), so the new terminal error lands only in the run log. The stale-verdict hazard stays closed (the child exits 1 without recovery).
- Still-open nits from rounds 1–2: N1 (retry metrics), N3, N4, N5 (`agy models` timeout; cold-Codex P3 and cold-Claude again), N6–N8, N10–N15. Also new low items from cold-Claude: `agyBackend.coldReview` returning `{ success: false }` for a missing range blames agy for a caller bug (`src/orchestrator/agents/agy.ts:160`); doctor's `checkAgy(cwd)` (`src/cli/commands/doctor.ts:1021`) validates the current checkout while runs read the main checkout, the same pattern as `checkCodexConfig(cwd)`.

### Dismissed Cold Findings

- Dismissed (cold-Claude): the cold agy session can write to the worktree under `--dangerously-skip-permissions` - Human Judgment Call "Read-only enforcement for agy" (`tasks/gemini-provider/spec.md:102`) and Known Risks "No enforced read-only" (`tasks/gemini-provider/spec.md:368`); the commit half is S2. Same as rounds 1–2.
- Dismissed (cold-Claude): cold-Gemini requires exit 0 while cold-Codex tolerates a non-zero teardown - Decision §3 "Success is explicit" (`tasks/gemini-provider/spec.md:67`) covers every headless run, including the cold review (`tasks/gemini-provider/spec.md:63`). Same as round 2.
- Dismissed (cold-Claude): headless metrics record the requested model, not `init.model` - the spec documents model fallback only for agy's interactive UI (`tasks/gemini-provider/spec.md:29`); headless runs pin `--model`, and the lens offered no evidence of headless fallback (self-tagged low confidence).
- Dismissed (cold-Claude): the provenance stamp lacks an agy version - Non-Goals "Provenance and allowlist" (`tasks/gemini-provider/spec.md:135`). Same as rounds 1–2.
- Dismissed (cold-Claude): the `agy models` parser may misread bullets or columns - round 1's cold-Claude ran the real `agy models` and confirmed the first token is the id. The missing timeout half is kept as N5.
- Dismissed (cold-Claude): raw path names can inject text into the cold prompt - the prescribed `git diff` already feeds file contents to agy verbatim, so path names add no new injection surface. Same as round 2.
- Not dismissed, carried: the dead-conversation-id loop (N8) and the interactive resume prompt (S1).

All five cold-Codex findings are upheld: S2 (P1), S1 (P2), C7 plus S4 (P2), S2's anchored-charter addendum (P2), N5 (P3).

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

C5 and C6 are fixed. C7 is a gemini-only correctness bug the implementer can fix without a spec change, so the verdict is `changes_requested`. Implementer scope: C7 (required) and F1 (ride-along). Do not attempt S1–S4; they still need the human, either a spec amendment (then `canon run <id> --reroute`) or an explicit acceptance in Known Risks, before this task can be approved.

## Round 4 — verifying iteration 4's response to round 3

**Scope:** Full — base `main` — reason: delicate

Reviewed head: `8956ad1af00bcbe199c9399b3a66f6dfb7f9deaa` (previous round: `e171f6398b6fc710c970233bc2b10b773bc187ea`). Lenses: anchored Claude, cold-Claude, and the injected cold-Codex findings for `main...8956ad1`. All three returned in charter format. Round-4 discipline applies: only correctness bugs and spec gaps drive the verdict.

### Stage 1 — Acceptance Criteria Re-Check

Iteration 4 changed `src/orchestrator/prompts/index.ts`, `src/orchestrator/prompts/templates/code-review-foreman.md`, `tests/run-task-prompts.test.ts`, the two gemini foreman goldens, `docs/pipeline-orchestrator.md` (and mirror) and the rebuilt `dist/orchestrator/run-task.js`. Validation gate: the Iteration 4 re-run table has no Fail rows (handoff: full suite 2,514 pass, 2 skipped). The anchored lens ran `tests/run-task-prompts.test.ts`, `tests/run-task-code-review.test.ts`, `tests/agent-prompt-argv.test.ts` and `tests/sync-canon-templates.test.ts` at `8956ad1` (190/190 pass), ran the new prompt test against `e171f63` source (fails, so the red claim holds), rebuilt `dist/` from a `git archive` export (byte-identical), compared goldens key by key, ran the trailing pathspec on a real range, and rendered the foreman prompt for all three providers in six scope cases. Lint, type-check, the full suite, `sync-templates:check`, `docs-refs-check` and `git diff --check` were not re-run by any lens; those results are the handoff's (the foreman ran `docs-refs-check` after appending this section: All refs OK). No AC is red-first. The anchored lens returned `changes_requested` overall, noting that if `:51`/`:55` go to S4 the route is `spec_gap`; the foreman routes them to S4 (see S4). The effective Self-Check (Iteration 4) is not contradicted by the diff.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met (unchanged from round 3) | Policy untouched. |
| AC-2 | Met (unchanged from round 3) | New constant adds no provider branch. |
| AC-3 | Met (unchanged from round 3) | Dispatch and routing untouched. |
| AC-4 | Met | main→head: 0 changed, 0 removed, 5 `gemini_*` keys added; this iteration touched only `gemini_code_review_round1` and `gemini_code_review_round2`. Mixed and claude renders carry no exclusion text. |
| AC-5 | Met (unchanged from round 3) | |
| AC-6 | Met (unchanged from round 3) | |
| AC-7 | Met (unchanged from round 3) | S1 still open. |
| AC-7b | Met (unchanged from round 3) | |
| AC-8 | Met (unchanged from round 3) | |
| AC-9 | Met (unchanged from round 3) | |
| AC-10 | Met (unchanged from round 3) | Added text is a git pathspec; no Codex wording. |
| AC-11 | Met | Range forms intact; the pathspec is a trailing argument. Rendered: full/no-diff `git diff main...<pin>`, truncated-full names no `HEAD`, delta header and retrieval `<deltaBase>..<pin>`, anchored `main...<pin>`. Literal assertions at `tests/run-task-prompts.test.ts:1725-1750` pass. |
| AC-12 | Met (unchanged from round 3) | |
| AC-13 | Met (unchanged from round 3) | |
| AC-14 | Met (unchanged from round 3) | |
| AC-15 | Met (unchanged from round 3) | |
| AC-16 | Met | `docs/pipeline-orchestrator.md:424` and mirror now name the `agy` section, matching `src/orchestrator/main.ts:5027-5030`. Remaining doc omissions are folded into the amendment pass (below). |
| AC-17 | Met | Fresh build from an export is byte-identical to the committed `dist/`. |

### Verifying Round 3 findings

- _correctness bug:_ C7 Gemini-only foreman instructions hand cold-Claude an unfiltered range → addressed (`src/orchestrator/prompts/templates/code-review-foreman.md:36` splits anchored full vs cold-Claude filtered; `:128` filtered in full and delta; anchored `:115`, `:118` unfiltered; pathspec verified on `3857014^..8956ad1`: 10 `tasks/` paths without it, 0 with it, also from `src/`) ✓
- _ride-along:_ F1 `docs/pipeline-orchestrator.md:424` → addressed ✓
- _spec gaps:_ S1, S2, S3, S4 → still open, re-recorded as handoff Blockers.

### Stage 2 — New findings

#### Correctness Bugs

(none)

#### Spec Gaps

- **S1** (carried; flagged again by cold-Codex P2 and cold-Claude) — interactive agy with a stored session gets a resume-only prompt in a fresh conversation (`src/orchestrator/agents/agy.ts:73-80`).
- **S2** (carried; flagged again by cold-Codex P1, reproduced, plus its P2 on the anchored charter) — a pinned gemini verdict can advance a head no lens reviewed (`src/orchestrator/phases/code-review.ts:516-519`); the anchored charter `.claude/agents/code-review-anchored.md:41` and `templates/.claude/agents/code-review-anchored.md:41` still mandate `git diff HEAD -- <file>`. New related observation (cold-Claude, low): the code_review pre-flight checks (affected files, handoff-vs-diff, out-of-scope gate) run against live `HEAD` before `headSha` is resolved at `src/orchestrator/phases/code-review.ts:396`, so a commit landing in that window is reviewed but was never pre-flighted. Decide it with the rest of S2.
- **S3** (carried) — spec wording for the cold-Gemini file list and prompt location.
- **S4 — Spec-blind `tasks/` exclusion: the remaining cold-Claude surfaces, and a written project rule against it** (`spec-gap`; flagged by 3 lenses: cold-Codex P2 at `src/orchestrator/prompts/templates/code-review-foreman.md:44-55`, anchored, cold-Claude). After C7, a gemini delta render gives cold-Claude two different commands for the same delta: the truncated-delta instruction at `:51` (`git diff <deltaBase>..<pin>`, unfiltered) and the follow-up at `:128` (same range with `-- ':(top,exclude)tasks'`); `:55` (delta not injected) and `:40` (no full diff injected) also hand cold-Claude unfiltered retrievals, and the injected full and delta diffs from `getScopedDiffInRange` (`src/orchestrator/git.ts:343-344`) are unfiltered in every provider. The anchored lens notes `:51`/`:55` could be gated gemini-only (`{{#coldRangePinned}} {{{taskExclusion}}}{{/coldRangePinned}}`) without changing mixed renders, so in isolation they are implementer-fixable. Round 3 scoped C7 to `:36` and `:128` and placed `:40/:51/:55` and the injected diff in S4, so this is not an unfinished C7. Gating `:51`/`:55` would only make the commands agree; the delta diff the foreman injects and forwards to cold-Claude would still be unfiltered, so a gemini delta render still would not be spec-blind. Why this stays a spec gap and does not send the implementer back a fourth time:
  1. **A written project rule says the opposite.** `docs/patterns.md:146` states that task artifacts stay uncommitted until the QA-end commit, so the code_review diff "naturally excludes all task artifacts — don't add artifact-filtering construction to make a cold review 'spec-blind'; it already is, and extra filtering would break same-surface symmetry with the other lenses. If the commit boundary in `autoCommitCode()` ever changes, re-verify this corollary." The QA-end commit plus `--reroute` path (round 1 C1) breaks that premise, but no review round cited this rule, and C1 and C7 already add the filtering it forbids. Only the human can decide whether to amend the corollary (and to what) or accept the reroute exposure.
  2. **Per-site patching has stopped converging.** This bug class has now surfaced in four consecutive rounds at new sites (C1, N9, C7, now `:40/:51/:55` and the injected diffs). Per the foreman rule of thumb, ≥3 sites call for one shared spec-blind exclusion helper routed through every cold-lens diff surface, including `getScopedDiffInRange`; whether that helper also applies to mixed and claude (changing their injected diffs, which AC-4 and the "Existing providers" non-goal at `tasks/gemini-provider/spec.md:134` protect) is a scope decision for the human.
  The amendment that settles this should also update `docs/patterns.md:146`, `docs/pipeline-orchestrator.md:555` (and mirror), and the test at `tests/run-task-prompts.test.ts:1743-1750` to assert every cold-Claude-directed command agrees.

#### Folded (non-blocking under round-4 discipline; for the amendment pass)

- cold-Codex P2 — `.claude/skills/canon-pipeline/recovery.md:90` says reaching XL "guarantees" a model swap; with the documented Neon fallback `AGY_MODEL_STRONG=gemini-4-hydrogen`, XL and L resolve the same Hydrogen ids, so the bump changes effort, not model. Make the advice conditional on distinct families (and update the mirror).
- cold-Codex P2 — `README.md:350` lists agy and its catalog but not the separate agy config check, and the README config section's malformed-JSON wording ("both doctor config checks") predates the agy check; matching wording in `docs/pipeline-orchestrator.md`. Same family as round 3's folded F1 omissions (`docs/codebase-map.md:41,46`, `README.md:194,432-437`, `docs/decisions.md:625`).
- cold-Codex P3 — `src/orchestrator/agents/agy.ts:44-49` reads `result.status` and `result.response` but drops `result.error`, so a structured agy failure (for example, model unavailable) surfaces only as a generic exit warning.
- Still-open nits: N1 (retry metrics), N3, N4 (git-probe park hint; cold-Claude again), N5 (`agy models` timeout; cold-Codex P3 and cold-Claude again), N6–N8 (N8 dead conversation id; cold-Claude again), N10–N15, F2, and round 3's `coldReview` missing-range message and `checkAgy(cwd)` items.

### Dismissed Cold Findings

- Dismissed (cold-Claude): the cold agy session runs with permissions skipped and can edit, commit or check out in the worktree - Human Judgment Call "Read-only enforcement for agy" (`tasks/gemini-provider/spec.md:102`) and Known Risks "No enforced read-only" (`tasks/gemini-provider/spec.md:368`); the moved-`HEAD` consequence is S2. Same as rounds 1–3.
- Dismissed (cold-Claude): the foreman's full range re-resolves the live base branch - Judgment Call "Foreman full-range form" (`tasks/gemini-provider/spec.md:123`). Same as rounds 1–2.
- Dismissed (cold-Claude): cold-Gemini requires exit 0 unlike cold-Codex - Decision §3 "Success is explicit" (`tasks/gemini-provider/spec.md:67`) applies to every headless run including the cold review (`tasks/gemini-provider/spec.md:63`). The missing `try/finally` around its metric row stays a nit (round 2 N13).
- Dismissed (cold-Claude): the `agy models` parser may misread prefixes - round 1's cold-Claude ran the real `agy models` and confirmed the first token is the id; the lens says it did not check. Timeout half kept as N5.
- Dismissed (cold-Claude): the provenance stamp lacks an agy version - Non-Goals "Provenance and allowlist" (`tasks/gemini-provider/spec.md:135`).
- Dismissed (cold-Claude): `docs/decisions.md:547` restates the two-provider contract - dated 2026-10 entry, exempted by AC-16's verify command (`tasks/gemini-provider/spec.md:251`). Same as round 1.
- Dismissed (cold-Claude): `CANON_TASKS_DIR_OVERRIDE` layouts are not excluded - the override is test-only and other `tasks/` sites hard-code the name (anchored lens, round 2); fold into the S4 helper if one is built.

All eight cold-Codex findings are upheld: S2 (P1), S4 (P2), S1 (P2), S2's anchored-charter addendum (P2), and as folded items the recovery-advice P2, README doctor-reference P2, `result.error` P3 and catalog-timeout P3.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [ ] Changes requested
- [x] Spec gap

C7 and F1 are fixed and no correctness bug survives. Every remaining blocking item needs a human decision: S1 (interactive resume), S2 (moved `HEAD` at verdict time, the anchored charter's `git diff HEAD`, the pre-flight window), S3 (spec wording), and S4 (whether and how cold lenses exclude committed task artifacts, which `docs/patterns.md:146` currently forbids). Resolve each with a spec amendment followed by `canon run <id> --reroute`, or record an explicit acceptance in Known Risks; carry the folded doc items into that amendment.
