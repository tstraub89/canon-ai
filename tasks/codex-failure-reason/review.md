# Code Review: codex-failure-reason

> Reviewer: Claude | Spec: `tasks/codex-failure-reason/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

Code review is synthesized by a foreman from its lenses: an anchored Claude lens that applies the Stage 1 / Stage 2 charter below and a cold-Claude lens that reads only the diff. In mixed and Gemini modes a third lens (cold-Codex or cold-Gemini), pre-obtained by the orchestrator as an unanchored diff review from a different model family, joins them; Claude mode has the anchored and cold-Claude lenses only. The foreman writes this single consolidated artifact and verdict.

The anchored review runs in two stages on the first round. **Stage 1 is a gate.** If it fails, skip Stage 2 entirely and send back — do not write code-quality findings against code that's about to change.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

Lenses: anchored Claude (returned, `STAGE_1: pass`), cold-Claude (returned, 11 findings), and cold-Codex (injected, 3 P2 findings; it reports 198 focused tests, lint, type-check, template sync and docs-refs passing). All three lens returns were valid.

## Stage 1 — Spec Compliance (gate)

### Validation Gate

Did the implementer's `handoff.md` pass all applicable checks?

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (AC-1 and AC-6 against pre-fix commit `4ecf382`)
- [x] Self-Check evidence in the effective record is not contradicted by the diff. One exception: the Sibling-parity row says "The snapshot covers the initial and retry spec-review paths". That holds only for headless runs (Finding 1).

The anchored lens re-ran the three focused test files (198/198 pass) and `npm run sync-templates:check`. It also confirmed that `dist/orchestrator/run-task.js` matches a scratch `tsup` build.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1 | Pass | `src/orchestrator/agents/codex.ts:177` puts the message in the warning once. The red-first test is in `tests/codex-failure-reason.test.ts`. |
| AC-2 | Pass | `createCodexFailureTracker` (`src/orchestrator/agents/codex.ts:31-51`) handles selection, whitespace collapse, the 500-character cut and non-string values. Each case has a unit test. |
| AC-3 | Pass | The spawn, stall and signal reasons all carry the `${report}` suffix. The signal case is tested both ways. |
| AC-4 | Pass | `src/orchestrator/phases/code-review.ts:451-461`; the usage-limit recovery replaces "Fix the cause" (`src/orchestrator/main.ts:4544-4546`). All four cases and the delicate full-send case are tested in `tests/run-task-code-review.test.ts`. |
| AC-5 | Pass | All four enumerated stops carry the message. Decision 1 is broader than the list, and one stop misses it (Finding 2). |
| AC-6 | Pass | `src/orchestrator/phases/implement.ts:409-411` throws before the gate. The red-first test asserts a single Codex call. |
| AC-7 | Pass | First-pass and reroute no-change scenarios produce the limit block with no change-gate or accept text. |
| AC-8 | Pass | Revision with no changes, revision with a partial change and reroute with a partial change all block, with no hallucination text and no `code_review` entry. |
| AC-9 | Pass | `runRetryForPhase` (`src/orchestrator/main.ts:4457-4463`). Tests cover implement retries after an initial exit of 1 and of 0, the spec_review retry, and a completed retry that reaches `code_review`. |
| AC-10 | Partial | Met for headless runs. With `--interactive`, a headless retry that hits the limit does not restore counters (Finding 1). |
| AC-11 | Pass | `parkAgentSessionFailure` records one escalation per task, sets `cause` from the error reason and puts the full reason in the exit marker. `assertLimitBlock` checks all of this. |
| AC-12 | Pass | `implementPhaseComplete` includes the evidence check. Both the complete case and the "done with invalid evidence" cases are tested. |
| AC-13 | Pass | Classification reads only tracker events. Tests cover a non-limit retry and limit text that appears only in an agent message, command output and stderr. |
| AC-14 | Pass | `classifyIdle` returns `auto_block` on the AC-6 status. |
| AC-15 | Pass | The park stores the session id. `resumesUsageLimit` selects `promptImplementParkResume`, which carries the cause. |
| AC-16 | Pass | Re-runs after revision and reroute stops resume with their own prompts. |
| AC-17 | Pass | The `in_progress` case, an ordinary later block and a provider switch are each covered. |
| AC-18 | Pass | `git diff main -- src/orchestrator/agents/agy.ts src/orchestrator/agents/claude.ts` is empty (verified). |
| AC-19 | Pass | The docs are updated and `sync-templates:check` passes. One new sentence overstates the behavior (Finding 2). |
| AC-20 | Pass | `usageLimitRecovery` never adds `--force`. The printed commands are executed in all required scenarios. |
| AC-21 | Pass | The spec-review bundle and the implement retry bundle each block both members. |
| AC-22 | Pass | `src/orchestrator/main.ts:4554-4559` clears the implementer pair, and a test covers it. |
| AC-23 | Pass | A phrase table covers the five phrases, case variants and near misses. The out-of-credits end-to-end case makes one Codex call. |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail** — skip Stage 2, final verdict below is `Changes requested`

## Stage 2 — Code Quality (only if Stage 1 passed)

### Summary

The implementation is clean and well structured. One shared failure tracker serves both Codex runners. The stop reuses the existing agent-session park, and completion is checked at the call boundary before the change gate, the revision check and evidence recovery. Tests are thorough and drive the real orchestrator through fake CLIs. Three narrow routing gaps remain. Two of them break the recovery this task promises: the printed command either hits the review cap or blocks on the change gate. The third drops Codex's message from one stop reason.

### Findings

#### Correctness Bugs

1. **`code-bug`: spec_review counters are not restored when an interactive run's headless retry hits the limit.** Flagged by 2 lenses (anchored, cold-Codex; cold-Codex reproduced it with fake CLIs).
   - Where: `src/orchestrator/phases/spec-review.ts:131`, together with `src/orchestrator/main.ts:4457-4461`.
   - Cause: the snapshot is taken only when `backend.id === 'codex' && !interactive`. The one-shot retry always runs headless (`interactive: false`), and `runRetryForPhase` restores counters only `if (... specReviewEntry)`.
   - Failure: run `canon run A B --interactive` on a two-task bundle under cap 3, with both members at 2 and a stored reviewer session. The interactive call records `done changes_requested` for B, or a headless retry records it, and then the retry emits limit events. Both tasks park with B left at 3, so the printed `canon run A B` hits the review-cap block before Codex is called. This is the outcome the "Spec-review counters" Judgment Call and AC-10 exist to prevent, and `docs/pipeline-orchestrator.md` and `docs/patterns.md` say a retry limit restores counters.
   - Fix: snapshot whenever the reviewer backend is Codex, regardless of `interactive`, because a Codex retry can follow either kind of first call. Add a test for an interactive first call followed by a retry that hits the limit.

2. **`code-bug`: a spec_review retry that fails with a non-limit message loses Codex's message from the stop reason and the exit marker.** Flagged by 3 lenses (anchored, cold-Claude, cold-Codex; cold-Codex reproduced it).
   - Where: `src/orchestrator/main.ts:4618-4624` (`stopIncompletePhase`).
   - Cause: the message is appended, and `setExitReason` is called, only when `phase === 'implement'`.
   - Failure: the initial spec_review exits 0 without a verdict, and the headless retry exits 1 with an ordinary error (for example an auth error). The message appears in the runner warning, but the recorded exit reason is only `process.exit code=2`.
   - Why it is a code bug and not a spec gap: Decision 1 says "If the run stops because of that failure, the recorded stop reason includes the message". AC-5's list of four stops does not narrow that decision. The new docs sentence in `docs/pipeline-orchestrator.md` ("Codex exit warnings and failure stops include Codex's message when it reported one") also states the broader contract.
   - Fix: include the retry's message (falling back to the first call's) and set the exit reason for every phase this function stops, without changing routing. While there, label the message by the backend that produced it rather than hard-coding "Codex reported:". `lastAgentExit` can belong to another backend, although only Codex sets a message today. Add a test for this stop.

3. **`code-bug`: a resumed reroute after a usage-limit stop loses the change-gate baseline, so the interrupted attempt's commits don't count.** Flagged by 2 lenses (cold-Codex, P2, reproduced it; anchored, low confidence).
   - Where: `src/orchestrator/phases/implement.ts:401` (`preSessionHead`) and the usage-limit throw at `src/orchestrator/phases/implement.ts:409-411`.
   - Cause: during a reroute, Codex can commit the required Affected File changes and then hit the limit before it writes the handoff. The re-run resumes the session, but `preSessionHead` is re-read as the new `HEAD`. The resumed session finishes the handoff, and `enforceImplementChangeGate` then blocks with "This reroute changed no Affected Files" and clears the stored session.
   - Impact: the printed recovery cannot reach `code_review` (Human Test Plan step 4) even though the work was done. The gate measures from a pre-session SHA because sessions may commit, so committed work is a supported case. The same shape exists for older crash parks on reroutes, but this task adds and advertises the usage-limit resume for reroutes (AC-16).
   - Fix: when a usage-limit stop parks a reroute, persist that session's baseline (for example on the implement phase entry or the usage-limit escalation). Reuse it as `preSessionHead` when the re-run is that usage-limit continuation, so the gate counts the interrupted attempt's commits without counting commits from earlier reroutes. Add a test in which the interrupted reroute commits its Affected File change.

#### Risk / Guardrails

(none beyond the findings above)

#### Optional Cleanup / Nit

- `src/orchestrator/phases/code-review.ts:452-453` (anchored): the cold-review usage-limit reason is only "Codex hit a usage limit during code_review: …". It drops the existing context that the cold-Codex review could not be obtained and that `code_review` has not advanced. Consider keeping that subject so the operator can tell which lens failed.
- `tests/implement-change-gate.test.ts` (anchored): the new no-change revision message test and the changed mixed exit-3 change-gate test are not named in the Self-Check row. The substance is covered under AC-5. This is documentation only.

#### Spec Gaps

- `src/orchestrator/main.ts:4537-4539` (anchored, non-blocking): the delicate full-send note departs from the spec's *Re-run command* definition. The spec says `--force` "also skips the manifest check for every task". The implementation says Canon still checks every manifest, but `--force` lets implement continue past manifest problems and skips the change gate for tasks with problems. The implementation matches the actual pre-flight behavior, and the handoff records this as an `[ambiguity]` Blocker. The verdict is not `spec_gap`, because the code bugs above route back to implement. The human should amend the spec's Terms text to match the shipped wording.

### Dismissed Cold Findings

- Dismissed (cold-Claude): the printed command leaves a usage-limit resume lost behind a manifest pre-flight block. Running it into the implement manifest pre-flight appends a non-usage-limit escalation, so the following `--force` run starts fresh. Reason: the spec accepts this as a Known Risk ("Another implement block follows the usage-limit block … The latest escalation is then no longer a usage limit, so the following run starts fresh on the partial work"). AC-20 requires the printed command to meet the pre-flight.
- Dismissed (cold-Claude): the resumed mixed spec_review is told "the spec has been revised". Reason: the Judgment Call "Re-running `spec_review` after a usage limit" chose today's re-review prompt and names this cost, and the Non-Goals exclude "Changing the prompt used to resume `spec_review`".
- Dismissed (cold-Claude): counters are restored only on usage-limit parks, not on ordinary crash parks. Reason: the spec scopes the restore to usage-limit stops. Known Risks names the crashed non-limit bundle-at-cap gap, and the Non-Goals exclude non-limit routing changes.
- Dismissed (cold-Claude): `fixUpImplementArtifactRefs` does not classify usage limits. Reason: the Judgment Call "Usage limit during an artifact fix-up" chose to show the message and keep the fix-up non-fatal. The message reaches the operator through the shared `runCodex` warning.
- Dismissed (cold-Claude): a complete implement call that reports a limit and then fails the change gate gets a normal gate block. Reason: AC-12 requires today's routing, including the change gate, when the phase is complete.
- Dismissed (cold-Claude): a stale `usage_limit` escalation selects the partial-work prompt after a later Ctrl+C left implement `in_progress`. Reason: AC-17 explicitly requires the partial-work resume in the `in_progress` case. The quoted cause is the last recorded stop, and the prompt still tells Codex to inspect the tree.
- Dismissed (cold-Claude): the tracker prefers `turn.failed` over an earlier usage-limit `error`. Reason: this is the spec's *Codex failure message* definition, verified by AC-2. The lens rated its own confidence low.
- Dismissed (cold-Claude): the worktree-mode assertion reads the root fixture's `status.json` (`tests/codex-failure-reason.test.ts:483`). Reason: it checks that the park did not write the root copy, which would fail if the park wrote to the wrong checkout. The worktree status is asserted `blocked` on the next line.
- Dismissed (cold-Claude): the single-mode counter restore is weakly exercised. Reason: the bundle, retry and worktree modes record real verdicts through the phase writer and assert restoration, so the behavior is covered.
- Dismissed (cold-Claude): Codex's raw message goes unescaped into reasons and prompts (backticks). Reason: the message is a bounded single line from the operator's own Codex CLI. No realistic message with a backtick was shown, and the risk is speculative.

Cold-Codex's three findings all survived and are Findings 1–3 above.

## Final Verdict

- [ ] **Approved** — ship as-is
- [ ] **Approved with nits** — ship after addressing optional items (or not)
- [x] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
- [ ] **Spec gap** - root cause is the spec, not the code; halt for human instead of routing to implement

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

Lenses: anchored Claude (returned, `STAGE_1: pass`, signal approve), cold-Claude (returned, 13 findings), and cold-Codex (injected, 4 P2 findings; 204 targeted tests, template sync and docs-refs passed, with Git-fixture reproductions). All three lens returns were valid.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: the Iteration 2 re-run table is all Pass. Red-first rows for AC-1 and AC-6 (baseline section, against `4ecf382`) still apply. The effective Self-Check record (the Iteration 2 rows) is not contradicted by the diff. The anchored lens re-ran `tests/codex-failure-reason.test.ts` and `tests/implement-change-gate.test.ts` (120/120 pass) and confirmed that the `docs/pipeline-orchestrator.md` template mirror is identical.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met (unchanged from round 1) | The warning carries the message once; red-first row against `4ecf382`. |
| AC-2 | Met (unchanged) | `createCodexFailureTracker` and its unit tests are unchanged. |
| AC-3 | Met (unchanged) | The signal, stall and spawn reasons keep the message suffix. |
| AC-4 | Met | `src/orchestrator/phases/code-review.ts:451-458` keeps the cold-lens subject and "has not advanced" in the usage-limit reason. Both are asserted in `tests/run-task-code-review.test.ts`. |
| AC-5 | Met | `stopIncompletePhase` in `src/orchestrator/main.ts` sets a backend-labeled exit reason for every phase. A new test covers the ordinary spec-review retry failure. |
| AC-6 | Met (unchanged) | The throw before the gate is at `src/orchestrator/phases/implement.ts:422`. |
| AC-7 | Met (unchanged) | |
| AC-8 | Met (unchanged) | This holds for the stopping run. See Finding R2-2 for the resumed run. |
| AC-9 | Met | The retry context reaches both `checkAndRoute` recovery calls, and the interactive-then-retry spec_review case is tested. |
| AC-10 | Met | `src/orchestrator/phases/spec-review.ts:131` snapshots for every Codex reviewer. The interactive bundle test restores both members to 2 and reaches `exec resume` under cap 3. |
| AC-11 | Met (unchanged) | |
| AC-12 | Met (unchanged) | |
| AC-13 | Met (unchanged) | |
| AC-14 | Met (unchanged) | |
| AC-15 | Met (unchanged) | |
| AC-16 | Partial | The resumed reroute now counts the interrupted attempt's commits for the same session and amendment. However, the saved baseline is trusted without an ancestry check (R2-1) and is skipped on `--interactive` re-runs (R2-3). The revision continuation still miscounts committed work (R2-2). |
| AC-17 | Met (unchanged) | `resumesUsageLimit` was refactored onto `latestImplementBlocks`; its semantics are the same. |
| AC-18 | Met | The iteration does not touch `src/orchestrator/agents/agy.ts` or `src/orchestrator/agents/claude.ts`. |
| AC-19 | Partial | The docs are updated and the mirrors are in sync. One stale cold-review recovery restatement remains (R2-4), and one statement overclaims the interactive path (R2-3). |
| AC-20 | Met (unchanged) | |
| AC-21 | Met (unchanged) | |
| AC-22 | Met (unchanged) | |
| AC-23 | Met (unchanged) | |

### Verifying Round 1 findings

- _correctness bug 1:_ "Interactive spec_review loses the counter rollback" → **addressed**. `src/orchestrator/phases/spec-review.ts:131` drops `!interactive`, and a new interactive bundle test would fail on pre-fix code. ✓
- _correctness bug 2:_ "spec_review retry message dropped from the stop reason" → **addressed**. `stopIncompletePhase` (`src/orchestrator/main.ts`) sets the exit reason for every phase and labels the message by backend. A new test asserts the exact marker. ✓
- _correctness bug 3:_ "Resumed reroute loses the change-gate baseline" → **addressed for the reported case**. The baseline is saved as `reroute_resume` (`src/orchestrator/state.ts`, `src/orchestrator/types.ts`, `src/orchestrator/agents/errors.ts`) and reused at `src/orchestrator/phases/implement.ts:403-413`. Tests cover limits on the first call and on the retry, a second limit, another amendment and another session. New defects in this fix are R2-1 and R2-3, and its sibling site is R2-2.
- _nit:_ "Cold-review reason drops lens context" → **addressed** (`src/orchestrator/phases/code-review.ts:453-458`).
- _nit:_ "Self-Check doesn't name the change-gate tests" → **addressed** in the Iteration 2 Test-integrity row.
- _spec gap:_ "Delicate full-send note wording vs. the spec's *Re-run command* term" → **still open, non-blocking**. It awaits a human spec amendment, as round 1 decided.

### New findings

#### Correctness Bugs

R2-1. **`code-bug`: the saved reroute baseline is reused without checking that it is still an ancestor of `HEAD`, so upstream or reverted changes can satisfy the change gate.** Flagged by 3 lenses (cold-Codex P2, reproduced; cold-Claude medium; anchored low).
- Where: `src/orchestrator/phases/implement.ts:403-413`.
- Cause: `followsPark` checks only the SHA format, the session id and `reroute_count`; `resolveCommit(parkedHead)` only checks that the commit exists. The gate then diffs `parkedHead..HEAD` as two trees. Before this iteration the baseline was captured immediately before the session, so nothing could move the branch in between. The saved baseline can now be hours old, because the stop waits for the limit to clear.
- Failure: a reroute parks on a usage limit at H1. While waiting, the operator rebases the task branch onto a newer base or merges main into it, where main touched an Affected File. They then run the printed command. The resumed session writes only a handoff, and the reroute gate passes on upstream edits. Cold-Codex reproduced a reroute reaching `code_review` with no amendment edit. A `git reset` below H1 has the same effect through reversed hunks.
- Precedent: canon already refuses a stored non-ancestor SHA for code-review delta scope (`isAncestorCommit`, `src/orchestrator/git.ts:674`, used at `src/orchestrator/phases/code-review.ts:424`).
- Fix: require `isAncestorCommit(parkedHead, 'HEAD', activeCwd)`, and fall back to the current HEAD (today's behavior) when it fails. Also consider how a merge commit after H1 should count. At minimum, a rebased or reset branch must not credit changes the attempt did not make. Add a fixture in which the branch moves onto a new base between the stop and the re-run.

R2-2. **`code-bug`: a code-review revision that committed its fix before hitting the limit is blocked as a "resumed-session hallucination" after the resume.** Flagged by 3 lenses (cold-Codex P2, reproduced; anchored low; cold-Claude low).
- Where: `src/orchestrator/phases/implement.ts:432-461`.
- Cause: the no-change revision check counts only uncommitted paths (`git status --porcelain`). This task makes a usage-limit revision resumable (Decision 3, AC-16). A resumed revision whose interrupted call already committed the fix and the handoff, and that only marks the phase done, leaves a clean tree. The check then clears the session and auto-blocks with the hallucination reason, which AC-8 keeps out of usage-limit handling.
- Plausibility: the implement prompts treat committed work as normal. For example, `src/orchestrator/prompts/templates/implement-reroute.md:27` says "committed or not", and the reroute gate measures from a pre-session SHA for this reason.
- Fix: this is the round-1 Finding 3 bug class at a second site. Following the foreman rule of thumb, implement the usage-limit continuation baseline once, as a shared helper that records and validates (R2-1) the pre-session HEAD for any implement Codex call that parks on a usage limit. Route both the reroute change gate and the revision no-change check through it. For a resumed revision, count commits in `baseline..HEAD`, plus dirty files, without counting earlier rounds. Add a test in which the interrupted revision commits its fix and handoff before the limit.

R2-3. **`code-bug`: `--interactive` re-runs skip the saved baseline, which contradicts the docs.** Flagged by 2 lenses (anchored, cold-Claude).
- Where: `src/orchestrator/phases/implement.ts:408` (`!interactive`), against `docs/pipeline-orchestrator.md:414` and `.claude/skills/canon-pipeline/recovery.md:31`.
- Cause: an interactive re-run still resumes the stored session (`resumeId: shouldResume ? resumeId : null`), but `followsPark` is false, so the gate measures from the current HEAD.
- Failure: `canon run <id> --interactive` after a reroute committed its change and hit the limit. The operator finishes the handoff and exits, and the gate blocks with "This reroute changed no Affected Files" and clears the session. The docs say the original capture applies whenever "a Codex session resumes after a usage-limit block on the same amendment".
- Fix: drop `!interactive`, since the session id already pins continuity, or narrow both docs statements to headless re-runs. Whichever is chosen, it also applies to the shared helper from R2-2.

R2-4. **`code-bug` (stale restatement): the cold-Codex subsection still gives the old single-id recovery.** Flagged by 2 lenses (cold-Codex P2, anchored nit).
- Where: `docs/pipeline-orchestrator.md:563` and its `templates/docs/pipeline-orchestrator.md` mirror.
- Problem: the subsection still says "Re-run `canon run <id>` when Codex is available" and lists only the old causes. The task changed this stop. It now includes Codex's message, and a usage limit prints the bundle-wide `canon run <all ids>` command with the "once the limit clears" wording (`docs/pipeline-orchestrator.md:501`). Per the canon-ai `AGENTS.md` Code Review Rules, a stale restatement of a changed recovery contract is a P2. An operator following this subsection after a bundled cold review hits the limit would re-run only one member.
- Fix: point the subsection at the printed bundle-wide command, mention that the stop includes Codex's message and the usage-limit wording, and re-sync the mirror.

#### Risk / Guardrails

(none beyond the findings above)

#### Optional Cleanup / Nit

- `src/orchestrator/phases/code-review.ts:453-457` (anchored): since the round-1 nit restored the cold-lens subject, the cold usage-limit reason and escalation `cause` no longer name the cause class. Only the recovery clause and `usage_limit: true` mark it as a limit stop. Consider keeping "usage limit" in the reason as well.

#### Spec Gaps

- **A manifest pre-flight block between the stop and the re-run drops the usage-limit continuation.** Flagged by 3 lenses (cold-Codex P2, reproduced; cold-Claude medium; anchored, noting it is covered by Known Risks).
  - Where: `src/orchestrator/phases/implement.ts:253-259`, `:364-372` and `:403-413`.
  - Cause: `checkImplementManifest` appends a newer implement escalation without `usage_limit`. The next run then starts fresh on a first pass, or loses the reroute baseline on a reroute, which leads to a false "changed no Affected Files" block.
  - Spec evidence: this is the behavior the spec accepts in Known Risks ("Another implement block follows the usage-limit block, such as an Affected Files problem introduced before the re-run. The latest escalation is then no longer a usage limit, so the following run starts fresh on the partial work."). AC-20 requires the printed command to stop at that pre-flight, so the spec's own recovery path creates the scenario. The implementer should not change it unless the spec is amended.
  - Question for the human: should a pre-flight refusal that never launches an agent preserve a pending usage-limit continuation (session, partial-work prompt and baseline)?
- Carried forward from round 1: the delicate full-send note wording versus the spec's *Re-run command* term (non-blocking; human amendment).

### Dismissed Cold Findings

- Dismissed (cold-Claude): spec-review counters are restored only on usage-limit parks, not on crash, stall, signal or spawn parks. Reason: the spec scopes the restore to usage-limit stops. Known Risks names the crashed non-limit bundle-at-cap gap, and the Non-Goals exclude non-limit routing changes (same as round 1).
- Dismissed (cold-Claude): a stall or signal with a usage-limit message is not classified as a limit. Reason: the spec's *Usage limit* term requires "a call with a non-zero exit". Stall and signal parks keep today's routing and carry the message per AC-3.
- Dismissed (cold-Claude): the resumed mixed spec_review is told the spec was revised. Reason: the Judgment Call "Re-running `spec_review` after a usage limit" chose today's re-review prompt, and the Non-Goals exclude changing that prompt (same as round 1).
- Dismissed (cold-Claude): a retry-path park can record a stale implementer session id. Reason: the retry resumes the stored slot by existing design, and the park records the session the retry actually ran, which is what the next run should resume. AC-22's clearing rule covers only a fresh call that reports no id. The lens rated its own confidence low.
- Dismissed (cold-Claude): the tracker falls back to transient `error` events. Reason: this is the spec's *Codex failure message* definition, verified by AC-2, and the message is reported only for failed calls (same as round 1).
- Dismissed (cold-Claude): `stopIncompletePhase` reports the first call's message when the retry exits 0. Reason: AC-5 requires exactly this ("the retry's message if the retry failed with one, otherwise the first call's message").
- Dismissed (cold-Claude): the exported `retryAgentForPhase` has weaker completion semantics. Reason: only tests call it. The production path goes through `recoverPhaseForTask` with the full run context. This is speculative.
- Dismissed (cold-Claude): `fixUpImplementArtifactRefs` does not classify usage limits. Reason: the Judgment Call "Usage limit during an artifact fix-up" keeps the fix-up non-fatal and shows the message through the shared runner warning (same as round 1).
- Dismissed (cold-Claude): the mixed exit-3 change-gate test no longer covers a Codex exit with no events (`tests/implement-change-gate.test.ts:395-407`). Reason: the "exited with status N. The session failed." prefix is backend-agnostic, and the Gemini case in the same loop still covers it with no message. The message-free Codex warning is covered by the AC-2 runner tests.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

## Round 3 — verifying iteration 3's response to round 2

**Scope:** Full — base `main` — reason: delicate

Lenses: anchored Claude (returned, `STAGE_1: pass`, signal approve), cold-Claude (returned, 9 findings), and cold-Codex (injected, 3 P2 and 1 P3; 211 focused tests, lint, type-check, template sync, docs-refs and a fresh build comparison passed, with fake-CLI reproductions). All three lens returns were valid. Round 3 synthesis discipline applies: only correctness bugs and spec gaps drive the verdict, and nits are listed as non-blocking.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: the Iteration 3 re-run table is all Pass. Red-first rows for AC-1 and AC-6 (baseline section, against `4ecf382`) still apply. The effective Self-Check record (the Iteration 3 rows) is not contradicted by the diff. In this session the anchored lens ran `tests/codex-failure-reason.test.ts` and `tests/implement-change-gate.test.ts` (127/127 pass) and `tests/run-task-code-review.test.ts` (84/84 pass).

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met (unchanged from round 2) | The `runCodex` exit warning is unchanged. |
| AC-2 | Met (unchanged) | |
| AC-3 | Met (unchanged) | |
| AC-4 | Met | `src/orchestrator/phases/code-review.ts:451-464` is unchanged. Its doc restatement is fixed (R2-4). |
| AC-5 | Partial | A retry that fails without throwing still uses its own message or the first call's. A retry that throws (signal, stall or spawn error) loses the first call's message (R3-2). |
| AC-6 | Met (unchanged) | |
| AC-7 | Met (unchanged) | |
| AC-8 | Met | The stopping run still blocks before the revision check. A resumed revision credits commits from the validated baseline. |
| AC-9 | Met (unchanged) | The retry now carries `implementHead`; routing is the same. |
| AC-10 | Met (unchanged) | |
| AC-11 | Met (unchanged) | |
| AC-12 | Met (unchanged) | See the dismissed bundle-evidence finding below. |
| AC-13 | Met (unchanged) | This holds for messages under 500 characters. See R3-1. |
| AC-14 | Met (unchanged) | |
| AC-15 | Met (unchanged) | |
| AC-16 | Met | Reroute and revision continuations share `usageLimitContinuationHead` (`src/orchestrator/phases/implement.ts:281-315`), which checks session, round, ancestry and merge base. Tests cover rebase, merge, fast-forward and reset, a clean committed revision, an earlier round and an interactive reroute. |
| AC-17 | Met (unchanged) | |
| AC-18 | Met | |
| AC-19 | Partial | The cold-review subsection is fixed. The new interactive re-run statements misdescribe what happens to the Codex session (R3-3). |
| AC-20 | Met (unchanged) | |
| AC-21 | Met (unchanged) | |
| AC-22 | Met (unchanged) | |
| AC-23 | Met (unchanged) | This holds for Codex's real messages; see R3-1 for phrases beyond the display cut. |

### Verifying Round 2 findings

- _R2-1:_ "The saved baseline was not checked against history" → **addressed**. `src/orchestrator/phases/implement.ts:307` requires `isAncestorCommit`, and `:311-314` requires the same merge base with the base tip. Fixtures cover rebase, merge, fast-forward and reset. ✓
- _R2-2:_ "A committed revision fix was misread as a hallucination" → **addressed**. `src/orchestrator/phases/implement.ts:469-476` counts `continuationHead..HEAD` plus dirty paths through the shared baseline helper. Both the fixture with a fix committed before the limit and the earlier-round fixture pass. ✓
- _R2-3:_ "`--interactive` skipped the baseline" → **code addressed**. The premise was partly wrong: in interactive mode, `runCodex` (`src/orchestrator/agents/codex.ts:93-99`) never passes the stored id, so an interactive re-run opens a new Codex session in the same checkout. Crediting the same round's interrupted commits is still correct, because round identity is what matters. The docs written for this fix now say the interactive re-run continues "the same session", which is R3-3.
- _R2-4:_ "Stale cold-review recovery doc" → **addressed**. `docs/pipeline-orchestrator.md:563` and its mirror describe the failure message and the all-ids command. ✓
- _Spec gap:_ "A manifest pre-flight block drops the usage-limit continuation" → **still open, waiting on the human**. The handoff records it as a Blocker. Iteration 3 widens it: the same newer escalation now also discards the revision baseline (`src/orchestrator/phases/implement.ts:253-259`, `:445`).
- _Spec gap:_ "Delicate full-send note wording" → **still open, non-blocking**, carried forward.

### New findings

#### Correctness Bugs

R3-1. **`code-bug`: usage-limit classification runs on the message after it is cut to 500 characters.** Flagged by 3 lenses (cold-Codex P2, reproduced; anchored; cold-Claude).
- Where: `src/orchestrator/agents/codex.ts:40-45`; the cut happens before `codexUsageLimit` at `src/orchestrator/agents/codex.ts:23-27`.
- Failure: a recognized phrase that begins past roughly character 480, for example after a long wrapped HTTP error prefix, or one that straddles the cut, is not classified. Implement then makes a second Codex call. Cold-Codex reproduced the extra call. The spec's 500-character cut is a display bound (Judgment Call "Message length"). The *Usage limit* term matches against Codex's failure message.
- Fix: have the tracker keep the full normalized message for classification and truncate only the copy used in warnings, reasons and prompts. Add a test with the phrase after character 500.

R3-2. **`code-bug`: a one-shot retry that throws drops the first call's Codex message from the stop reason (AC-5).** Flagged by 2 lenses (cold-Codex P3, reproduced; anchored).
- Where: `src/orchestrator/main.ts:4445-4466` (`runRetryForPhase`), parked through `withAgentSessionPark`.
- Failure: the first implement call fails with a non-limit message (for example an auth error), and the retry is then killed or stalls before emitting a failure event. The retry's `AgentSessionError` reaches the park with only `codex session received signal SIGTERM`. The escalation and exit marker lose the first call's diagnostic.
- Why it is a bug: AC-5 requires the exit marker after failed implement recovery to use "the retry's message if the retry failed with one, otherwise the first call's message". Decision 1 requires the stop reason to include the message.
- Fix: when the retry throws an `AgentSessionError` whose reason has no Codex message, append the first call's message (labeled by backend) before re-throwing. Keep the retry's transport cause. Add a test for a first call that fails with a message followed by a retry that dies on a signal.

R3-3. **`code-bug` (docs misdescribe the session on interactive re-runs): the operator docs say an interactive re-run continues the same Codex session, but it opens a new one.** Flagged by 3 lenses (cold-Codex P2; anchored, medium; cold-Claude).
- Where: `.claude/skills/canon-pipeline/recovery.md:30` ("This also applies to interactive re-runs of the same session and round") and `docs/pipeline-orchestrator.md` ("including on an interactive re-run"), plus both `templates/` mirrors.
- Cause: `runCodex`'s interactive branch (`src/orchestrator/agents/codex.ts:93-99`) launches `codex -m … -C <cwd> <prompt>` without the stored id and returns `sessionId: null`. The interactive continuation test itself asserts `argv[0] === '-m'`.
- Failure: an operator re-runs with `--interactive` expecting Codex to remember the interrupted attempt and gets a fresh session. Its only context is the resume-framed prompt.
- Rule: per the canon-ai `AGENTS.md` Code Review Rules, a restatement that misdescribes a changed recovery contract is a P2.
- Fix: say that headless re-runs resume the stored Codex session. An interactive re-run opens a new Codex session in the same checkout, and commits from the interrupted attempt still count for the same round. Re-sync both mirrors. The code itself (crediting the baseline on interactive re-runs) can stay.

#### Spec Gaps

- **A manifest pre-flight block discards the pending usage-limit continuation.** Carried from round 2, and now wider.
  - After this iteration, the newer non-usage-limit implement escalation drops the revision baseline as well as the first-pass resume and the reroute baseline (`src/orchestrator/phases/implement.ts:253-259`, `:445`). A revision that committed its fix before the limit, then met the pre-flight on the printed re-run, gets the hallucination block once the manifest is fixed.
  - The spec accepts the general case in Known Risks, and AC-20 routes the printed command into the pre-flight.
  - Question for the human, still open: should a pre-flight refusal that never launches an agent preserve a pending usage-limit continuation?
- **Delicate full-send note wording versus the spec's *Re-run command* term.** Carried, non-blocking; needs a human spec amendment.

#### Non-blocking notes (round 3: not verdict-driving)

- The interactive continuation test exercises only the legacy `reroute_resume` record (`tests/codex-failure-reason.test.ts`, the interactive reroute case). Nothing in `src/` writes that shape any more, and it never shipped on `main`, so the legacy reader at `src/orchestrator/phases/implement.ts:291` and `:303-305` (and `reroute_resume` in `src/orchestrator/types.ts:94`) is dead code that also skips the review-round checks. Consider deleting it and porting the test to `implement_resume` while fixing R3-3 (cold-Claude).
- No test pins a continuation that should still be credited after an unrelated advance of the local base branch (anchored).
- `docs/pipeline-orchestrator.md:563` dropped "there is no two-Claude-lens fallback". The rule is still stated in `docs/decisions.md:358` (anchored).
- The cold usage-limit reason does not say "usage limit"; the implementer deferred this round-2 nit (anchored).

### Dismissed Cold Findings

- Dismissed (cold-Codex): "Check completion in the shared task worktree" (`src/orchestrator/phases/implement.ts:63-67`). Also flagged by cold-Claude, and by anchored as low and pre-existing.
  - The mechanism is real: `checkImplementEvidence` uses `worktreePath(taskId)`, which for a bundle secondary is a directory that never exists. But the code is unchanged from `main` (`git grep` shows the same `worktreePath(taskId)` evidence root at `main:src/orchestrator/main.ts:4338`), and this task only moved it.
  - With a usage limit in effect, the outcome does not get worse. Today the same misjudged evidence sends the member to the one-shot retry. That retry meets the same limit and, through the same helper, ends in the same stop, one Codex call later.
  - The fix belongs in the shared evidence helper and affects non-limit routing (`docs/patterns.md` worktree guidance), which this spec's Non-Goals exclude. Recommend a follow-up issue so the evidence check resolves a bundle secondary through the active checkout.
- Dismissed (cold-Claude): the printed command omits `--force` after a forced non-delicate manifest run, and following it erases the continuation. Reason: the spec requires this. The *Re-run command* term and the `--force` Judgment Call say never to include `--force`, and AC-20 explicitly tests "a non-delicate implement run that started with `--force` over a manifest problem that is still present (no `--force`)". The continuation loss is the carried spec gap above.
- Dismissed (cold-Claude): the resumed mixed spec review is told the spec was revised. Reason: the Judgment Call "Re-running `spec_review` after a usage limit" and the Non-Goal on the resume prompt (same as rounds 1 and 2).
- Dismissed (cold-Claude): `stopIncompletePhase` falls back to the first call's message when the retry reported none. Reason: AC-5 requires this fallback.
- Dismissed (cold-Claude): the exported `retryAgentForPhase` has no context. Reason: only tests call it. The production path passes the full run context (same as round 2).
- Dismissed (cold-Claude): the tracker reports a stale `error` event when there is no `turn.failed`. Reason: this is the spec's *Codex failure message* definition (AC-2), and the message is reported only for failed calls.
- Dismissed (cold-Claude, anchored): a cherry-picked base commit can still be credited. Reason: ancestry and merge base cannot detect it, it requires deliberately importing upstream edits during the wait, and code review is the backstop. The lenses rated it low severity, so it does not drive the verdict.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

## Round 4 — verifying iteration 4's response to round 3

**Scope:** Full — base `main` — reason: delicate

Lenses: anchored Claude (returned, `STAGE_1: pass`, signal approve), cold-Claude (returned, 13 findings; two interactive-prompt findings confirmed with a scratch probe), and cold-Codex (injected, 3 P2; 215 targeted tests, type-check, lint, template sync and docs-refs passed, with fixture reproductions). All three lens returns were valid. Round 4 synthesis discipline applies: only correctness bugs and spec gaps drive the verdict.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: the Iteration 4 re-run table is all Pass. Red-first rows for AC-1 and AC-6 (baseline, against `4ecf382`) still apply. The effective Self-Check record (Iteration 4) is not contradicted by the diff. In this session the anchored lens ran `tests/codex-failure-reason.test.ts` and `tests/implement-change-gate.test.ts` (130/130 pass) and the cold-review park group in `tests/run-task-code-review.test.ts` (4/4 pass). The cold-Claude lens ran type-check, `sync-templates:check`, `docs-refs-check` and `tests/codex-failure-reason.test.ts` (54/54); all passed.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met (unchanged from round 3) | |
| AC-2 | Met | Display truncation stays in `message()` (`src/orchestrator/agents/codex.ts:46-50`). |
| AC-3 | Met | Spawn, stall and signal errors also carry `failureMessage`. |
| AC-4 | Met | Cold-review classification uses the full message. The long-message case is tested. |
| AC-5 | Met | Was Partial. A retry that throws without its own diagnostic keeps its transport cause and appends the first call's labeled message (`src/orchestrator/main.ts:4459-4474`). Tested both ways after SIGTERM. |
| AC-6 | Met (unchanged) | |
| AC-7 | Met (unchanged) | |
| AC-8 | Met (unchanged) | |
| AC-9 | Met (unchanged) | |
| AC-10 | Met (unchanged) | |
| AC-11 | Met (unchanged) | |
| AC-12 | Met (unchanged) | |
| AC-13 | Met | Also holds for messages over 500 characters. |
| AC-14 | Met (unchanged) | |
| AC-15 | Partial | The headless resume is correct. An interactive re-run takes the same park-resume path, but the prompt sent to its fresh session claims a resumed session (R4-1). |
| AC-16 | Partial | Reroute and revision continuations resume headless as required. Crediting of the interrupted attempt's commits is lost after an ordinary base merge (R4-2). An interactive reroute continuation gets "session is being continued" framing (R4-1). |
| AC-17 | Met (unchanged) | |
| AC-18 | Met | `src/orchestrator/agents/agy.ts` and `src/orchestrator/agents/claude.ts` are untouched across the task. |
| AC-19 | Met | Was Partial. The docs and mirrors now separate a headless resume from a fresh interactive session. |
| AC-20 | Met (unchanged) | |
| AC-21 | Met (unchanged) | |
| AC-22 | Met (unchanged) | |
| AC-23 | Met | A phrase placed past the 500-character cut is classified, with one Codex call and then the park. |

### Verifying Round 3 findings

- _R3-1:_ "Classification ran on the truncated message" → **addressed**. `usageLimit()` classifies the full selected message (`src/orchestrator/agents/codex.ts:51-53`) in both runners. Long-message tests failed on `33e432e` and pass now. ✓
- _R3-2:_ "A retry that throws drops the first call's message" → **addressed** (`src/orchestrator/main.ts:4459-4474`). The usage-limit throw comes after the `try`, so it is not double-labeled. ✓
- _R3-3:_ "Docs said interactive re-runs resume the session" → **addressed for the docs and the launch banner**. The prompt itself still tells the fresh session it was resumed (R4-1).
- _Spec gap:_ "A manifest pre-flight block drops the usage-limit continuation" → **still open, waiting on the human**. It is still a Blocker in the handoff. Cold-Codex and cold-Claude raised it again this round.
- _Spec gap:_ "Delicate full-send note wording" → **still open, non-blocking**.

### New findings

#### Correctness Bugs

R4-1. **`code-bug`: an interactive re-run after a usage-limit stop opens a fresh Codex session but sends it a prompt saying the session was resumed.** Flagged by 3 lenses (cold-Codex P2, reproduced; cold-Claude, probe-confirmed; anchored).
- Where: `src/orchestrator/agents/codex.ts:84` (`resumeId && wrapForResume ? toResumePrompt(...)`, applied whether or not the run is interactive) and `src/orchestrator/phases/implement.ts:422` (`promptImplementReroute(snapshot, resumeId !== null, …)`).
- Failure, first pass: after a first-pass usage-limit stop, `canon run <id> --interactive` takes the new mixed park-resume path. The fresh session (argv starts `-m`) receives `[Resumed session — project context loaded. Skip startup boilerplate re-reads …]`, and the startup block is stripped. The agent skips reads it never did.
- Failure, reroute: on an interactive reroute continuation, the prompt says "Your session is being continued with spec amendments", and mixed mode drops the reroute startup block.
- Why now: the first-pass park-resume path is new for mixed in this task; `RESUMES_PARKED_IMPLEMENT.mixed` is `false` on `main`. R3-3 made interactive continuation a documented recovery path, so the docs and banner now say "opens a fresh Codex session" while the prompt says the opposite.
- Fix: decide "this launch resumes the stored thread" once, as `resumeId !== null && !interactive` for Codex. Use that single value both for the `toResumePrompt` wrapper in `runCodex` and for the `resumed` argument to `promptImplementReroute`. Keep the partial-work instructions and the usage-limit cause on the interactive prompt.
- Test: add an interactive continuation test that uses the `implement_resume` record canon actually writes (the current interactive test converts it to the legacy `reroute_resume` shape) and asserts the prompt. It must contain no resumed-session header or "session is being continued" text, and must keep the partial-work text.
- Cleanup: remove the legacy `reroute_resume` reader (`src/orchestrator/phases/implement.ts:290`, `:302-304`, `src/orchestrator/types.ts:94`). That format was never written by any released canon.

R4-2. **`code-bug`: committed interrupted work stops counting after an ordinary base-branch merge, and work added after the stop can be credited to the interrupted attempt.** Flagged by 3 lenses (cold-Codex P2, reproduced; anchored, as a residual limit; cold-Claude, for the commits-after-the-stop variant).
- Where: `src/orchestrator/phases/implement.ts:281-316` (`usageLimitContinuationHead`).
- Failure: a reroute commits its Affected File fix and then hits the limit. While waiting, the operator merges a base update touching only unrelated files. `resolveMergeBase(baseHead, currentHead)` moves to the new base tip, the check returns null, and the resumed reroute blocks with "This reroute changed no Affected Files" and clears the session, even though the fix is intact. Cold-Codex reproduced this.
- The converse: commits added on the task branch after the stop (operator commits, or cherry-picked base commits) pass the ancestry and merge-base checks and are credited as the agent's work.
- Root cause: the check measures from the starting commit to the current HEAD, so it cannot tell the interrupted attempt's commits apart from anything added during the pause. The round-2 ancestry and merge-base fix (R2-1) closed the rebase and reset holes conservatively but kept this conflation.
- Fix: record the HEAD at the stop alongside the starting commit in `implement_resume`, which the park already has. On continuation, credit the paths changed in `start..stopHead` only when `stopHead` is still an ancestor of the current HEAD. Add the resumed session's own changes measured from the current HEAD. Drop the merge-base comparison. This credits exactly the interrupted attempt's commits, survives unrelated merges, and never credits commits imported or added during the pause. Apply it through the shared continuation helper so the reroute gate and the revision check stay identical.
- Tests: an unrelated base merge between the stop and the re-run (credited), a commit added during the pause with no interrupted commit (not credited), and the existing rebase and reset fixtures (not credited).

#### Spec Gaps

- **A manifest pre-flight block discards the pending usage-limit continuation.** Carried from rounds 2 and 3; raised again by cold-Codex (P2) and cold-Claude.
  - `checkImplementManifest` (`src/orchestrator/phases/implement.ts:253-259`) appends a newer non-usage-limit escalation. The next run then loses the partial-work resume on a first pass, the saved baseline on a reroute or revision, and with it the credit for committed interrupted work.
  - Spec evidence: Known Risks accepts this ("The latest escalation is then no longer a usage limit, so the following run starts fresh"), and AC-20 routes the printed command into the pre-flight.
  - **Decision needed from the human:** should a pre-flight refusal that never launches an agent preserve a pending usage-limit continuation? If yes, amend the spec. A natural implementation is to look past pre-flight escalations that started no agent when finding the latest implement block.
- **Delicate full-send note wording versus the spec's *Re-run command* term.** Carried, non-blocking; needs a human spec amendment.

### Dismissed Cold Findings

- Dismissed (cold-Claude): the headless reroute continuation says "The spec has been updated since your last turn", and the round banner calls session memory prior-round. Reason: AC-16 requires the resumed reroute to use "the normal revision or reroute prompt". The prompt tells the agent to establish state from the worktree.
- Dismissed (cold-Claude): the resumed spec review is told the spec was revised. Reason: the Judgment Call "Re-running `spec_review` after a usage limit" and the Non-Goal on the resume prompt (rounds 1 to 3).
- Dismissed (cold-Claude): a stale usage-limit escalation stays latest after stops that write no escalation. Reason: AC-17 explicitly requires the partial-work resume when implement was left `in_progress` after a usage-limit stop. The prompt directs the agent to inspect the tree (round 1).
- Dismissed (cold-Claude): the delicate full-send printed command omits `--force`, unlike the change-gate reason. Reason: the spec's `--force` Judgment Call and AC-20 require this.
- Dismissed (cold-Claude): usage limits are classified only on an ordinary non-zero exit, and stderr is ignored. Reason: the spec's *Usage limit* term ("a call with a non-zero exit … Agent messages, command output and stderr never count") and AC-13.
- Dismissed (cold-Claude, anchored): usage-limit errors and the rethrown retry error leave `failureMessage` null. Reason: no reader uses `error.failureMessage` outside the retry catch, and the usage-limit throw happens after that `try` (`src/orchestrator/main.ts:4459-4482`). There is no behavioral effect.
- Dismissed (cold-Claude): the agy interactive resume banner and prompt wrapping. Reason: AC-18 requires the diff to `src/orchestrator/agents/agy.ts` to be empty, and agy failure handling is a Non-Goal (#217). This is pre-existing.
- Dismissed (cold-Claude): the re-run status is not asserted in the "usage limit blocks implement before gates or evidence recovery" loop. Reason: the re-run's argv and prompt are asserted, which is the behavior under test (AC-15/16). It is low severity and not verdict-driving in round 4.
- Folded (cold-Claude): the commits-added-after-the-park finding is part of R4-2. The interactive test that uses the legacy format is part of R4-1.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

## Round 5 — verifying iteration 5's response to round 4

**Scope:** Full — base `main` — reason: delicate

Lenses: anchored Claude returned (`STAGE_1: pass`, signal approve). Cold-Claude returned 13 findings. Cold-Codex was injected with 2 P2s, both reproduced; it reported 220 targeted tests, type-check, bundle freshness, template sync and docs-refs passing. All three returns were valid. Round 5 synthesis discipline applies: only correctness bugs and spec gaps drive the verdict.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: the Iteration 5 re-run table is all Pass and lists every required check. The baseline red-first rows for AC-1 and AC-6 (against `4ecf382`) still apply. The effective Self-Check record is Iteration 5. The diff does not contradict it: the agy and Claude runner diffs are empty, and re-running the restatement search finds no stale text.

Checks run in this session by the anchored lens:
- `tests/codex-failure-reason.test.ts` + `tests/implement-change-gate.test.ts`: 135 passed, 0 failed.
- `npm run type-check`: clean.
- `npm run sync-templates:check`: in sync.

The cold-Claude lens ran no checks this round.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met (unchanged) | |
| AC-2 | Met (unchanged) | |
| AC-3 | Met (unchanged) | |
| AC-4 | Met (unchanged) | |
| AC-5 | Met (unchanged) | |
| AC-6 | Met (unchanged) | |
| AC-7 | Met (unchanged) | |
| AC-8 | Met (unchanged) | |
| AC-9 | Met | An interactive spec review followed by a headless retry that hits the limit now also asserts there is no resumed or "revised" framing (`tests/codex-failure-reason.test.ts:584-595`). |
| AC-10 | Met | Counter restoration is unchanged. The retry still resumes the stored review session. |
| AC-11 | Met (unchanged) | |
| AC-12 | Met (unchanged) | |
| AC-13 | Met (unchanged) | |
| AC-14 | Met (unchanged) | |
| AC-15 | Met | Was Partial. The headless park-resume is unchanged. An interactive continuation now gets the full startup, the partial-work text and the cause, and no resume header (`tests/codex-failure-reason.test.ts:749-760`). |
| AC-16 | Met | Was Partial. Headless reroute and revision prompts are unchanged. Credit for interrupted commits survives an unrelated merge, and commits made during the pause are not credited (`tests/codex-failure-reason.test.ts:823-865`). |
| AC-17 | Met (unchanged) | |
| AC-18 | Met | The agy and Claude runner diffs are empty. |
| AC-19 | Met | The architecture, operator and recovery docs and their mirrors describe per-attempt ranges and fresh interactive startup. |
| AC-20 | Met (unchanged) | |
| AC-21 | Met (unchanged) | |
| AC-22 | Met (unchanged) | |
| AC-23 | Met (unchanged) | |

### Verifying Round 4 findings

- _R4-1:_ "An interactive re-run gets resumed-session framing" → **addressed**.
  - `codexLaunchResumeId` (`src/orchestrator/agents/codex.ts:70-72`) makes the resume decision once.
  - `runCodex` uses that decision for the wrapper, the banner and the argv, and so do the implement and spec-review prompt builders (`src/orchestrator/phases/implement.ts:430-444`, `src/orchestrator/phases/spec-review.ts:135-141`).
  - The legacy `reroute_resume` reader and type are removed. The tests use the record canon writes.
  - ✓
- _R4-2:_ "Credit for the interrupted attempt depends on the merge base, so an unrelated merge drops it and pause commits get credited" → **addressed**.
  - The park records a `{start, stop}` range for each attempt (`src/orchestrator/main.ts:4563-4573`).
  - Continuation keeps a range only while its stop commit is an ancestor of HEAD, and diffs each range separately in one shared collector used by both the reroute gate and the revision check (`src/orchestrator/phases/implement.ts:233-285`). The merge-base comparison is gone.
  - Fixtures cover an unrelated merge (credited), an operator commit (not credited), an operator commit plus a second limit (not credited) and a reset (not credited).
  - ✓
- _Carried spec gap:_ "A manifest pre-flight block drops the continuation" → **no longer carried as verdict-driving**.
  - The spec is not missing or ambiguous on this point. Known Risks explicitly accepts it ("The latest escalation is then no longer a usage limit, so the following run starts fresh"), and AC-20 routes the printed command into the pre-flight. The implementation follows that decision.
  - The handoff Blocker stays open for the human at `human_review`. If the risk should not be accepted, a spec amendment is the route.
- _Carried spec gap:_ "Delicate full-send note wording" → **dropped as wording-only**. The note matches the *Re-run command* definition (`tasks/codex-failure-reason/spec.md:42`).

### New findings

No `code-bug` or `spec-gap` findings survive this round. The items below are optional hardening and do not drive the verdict.

#### Optional / Nits

N5-1. **A range is still credited after the operator reverts the interrupted commit.** Flagged by 3 lenses: cold-Codex P2 (reproduced), cold-Claude, anchored.
- Where: `src/orchestrator/phases/implement.ts:265-285`.
- Failure: after a usage-limit stop, the operator runs `git revert <stop>` during the pause. The stop commit is still an ancestor, so `start..stop` still credits the Affected File. A resumed session that does nothing then passes the reroute gate or the revision check.
- Why this is not verdict-driving:
  1. A non-empty range exists only if Codex committed despite the implementer's Git-ownership instruction, which forbids `git commit` and says the sandbox blocks `.git` writes (`src/orchestrator/prompts/helpers.ts:21`).
  2. The outcome equals `main`'s for the same sequence. There, the gate ran at the stop, credited the commit, and never re-checked after a later revert.
  3. Code review still reviews the amendment.
- The cross-model agreement is recorded here, not dismissed.
- Cheap hardening: credit a range path only if that path still differs between the range's `start` and the current HEAD or working tree. A test with a revert commit should pin it.

N5-2. **Work committed by the operator during the pause is not credited.** Source: anchored.
- Where: `src/orchestrator/main.ts:4563-4572`, `src/orchestrator/phases/implement.ts:279`.
- Failure: the interrupted attempt's edits are uncommitted, so `stop` equals `start` and no range is recorded. The operator commits them during the pause. A resumed session that then touches only `handoff.md` gets the no-change block.
- This is the deliberate cost of R4-2's rule that pause commits never count. It is not a regression versus `main`, which never credited earlier sessions on a re-run. `canon task accept` recovers it.
- Possible follow-up: also record the uncommitted paths at the park.

N5-3. **`codexLaunchResumeId` also changes ordinary interactive prompts that have nothing to do with a usage limit.** Source: anchored.
- An ordinary interactive spec re-review no longer gets the "revised since your last review" preamble.
- An ordinary interactive revision no longer gets the `[Resumed session …]` header.
- These now match reality, since interactive Codex never resumes. The single decision is what R4-1 prescribed. It touches the Non-Goals "Interactive sessions" and "Changing the prompt used to resume `spec_review`" only for calls that were never resumes.
- No test pins the ordinary interactive prompts. Worth adding.

N5-4. **Range diff failures and interactive revision framing.** Source: anchored and cold-Claude.
- `getPathsInRange(...) ?? []` (`src/orchestrator/phases/implement.ts:283`) treats a failed range diff as having no paths. The other change-gate probes warn and skip instead. This is unlikely, because both ends were just checked as ancestors.
- An interactive revision continuation gets both the park-resume preface ("write handoff.md") and the revision template's "APPEND … do not rewrite". Low severity.

### Dismissed Cold Findings

- Dismissed (cold-Codex): the printed re-run drops an invocation-scoped `MAX_REVIEW_LOOPS` override, so the re-run hits the review cap.
  - The spec's *Re-run command* term requires "the same command the existing agent-session park prints" (`tasks/codex-failure-reason/spec.md:42`), and every existing park prints the same bare command, so this predates the task. The anchored lens confirmed that.
  - Recommend a follow-up issue to add a "reuse any temporary override" hint to every park.
- Dismissed (cold-Claude): the headless reroute continuation says "The spec has been updated since your last turn." AC-16 requires the normal reroute prompt. Dismissed in round 4 as well.
- Dismissed (cold-Claude): a resumed spec review is told the spec was revised. Covered by the spec_review re-run Judgment Call and the Non-Goal on its resume prompt. Dismissed in rounds 1–4.
- Dismissed (cold-Claude): a first-pass limit hit before `thread.started` gets the fresh prompt.
  - AC-22 requires "the next run starts fresh", and AC-17 conditions the partial-work resume on "a Codex session is stored".
- Dismissed (cold-Claude): a stale usage-limit escalation steers prompt selection after a Ctrl+C. AC-17 requires the partial-work resume when implement was left `in_progress`. Dismissed in round 4.
- Dismissed (cold-Claude): no session id means no ranges, so committed work goes uncredited. AC-22 again; this also needs Codex to commit against Git ownership.
- Dismissed (cold-Claude): the retry rethrow labels the first call's message "Codex reported". Wording only. AC-5 asks for the first call's backend-labeled message.
- Dismissed (cold-Claude): a usage limit during the docs-refs artifact fix-up is not parked. This is the Judgment Call "Usage limit during an artifact fix-up: Show the message; keep the fix-up non-fatal" (`tasks/codex-failure-reason/spec.md:52`).
- Dismissed (cold-Claude): the worktree spec_review test "locks in" a root-copy divergence. The cited `tests/codex-failure-reason.test.ts:2127` does not exist; the file has 865 lines. The observed-snapshot assertions at `:520-523` check the copy the agent wrote. Low confidence and not reproduced.
- Dismissed (cold-Claude): `usageLimitError` leaves `failureMessage` null. No reader is affected. Dismissed in round 4.
- Dismissed (cold-Claude): a limit is classified only on a plain non-zero exit, and `turn.failed` wins over `error`. Both follow the spec's *Usage limit* term and its event-selection rule (AC-2, AC-13).
- Folded: cold-Claude's revert finding is part of N5-1. Its interactive revision framing finding is part of N5-4.

### Verdict for this round

- [ ] Approved
- [x] Approved with nits
- [ ] Changes requested
- [ ] Spec gap
