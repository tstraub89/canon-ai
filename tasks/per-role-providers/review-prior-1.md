# Code Review: per-role-providers

> Reviewer: synthesis foreman (anchored lens, cold-Claude lens, injected cold-Codex findings) | Spec: `tasks/per-role-providers/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

The orchestrator runs one anchored lens plus the configured cold lenses. The foreman adjudicates the supplied findings and writes this consolidated artifact and verdict. This round had three inputs: the anchored lens, the spec-blind cold-Claude lens and the injected cold-Codex findings.

**Lens dispatch note.** The installed canon (3.27.0) told the foreman to spawn `code-review-anchored` and `code-review-cold` sub-agent types. #248 removed those agent definitions from the repository, so neither type was registered in this session. The foreman spawned both lenses as isolated general-purpose sub-agents. Each followed its charter as it stood before #248 (`git show 92a6b3d^:.claude/agents/code-review-{anchored,cold}.md`), with the same inputs and spec-blind constraints. Both returned valid charter-format results.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

## Stage 1 — Spec Compliance (gate)

### Validation Gate

Did the implementer's `handoff.md` pass all applicable checks?

- [ ] Validation Outcomes table has no `Fail` results. `npm test` is `Fail – unrelated`, but the label is not valid because the failure is caused by this diff (see F1).
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (AC-13 row against `41ba290`, `0 !== 2`)
- [x] Self-Check evidence in the effective record is not contradicted by the diff (minor omission noted in N4)

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1: Codex/agy six-phase matrices, reachable agy catalog | Met | `src/lib/pipeline-policy.ts` cells; `agyReachablePhases`/`agyResolvableModels` scope the doctor check; tests in `tests/pipeline-policy.test.ts`, `tests/agent-backend.test.ts`, `tests/cli.test.ts`. |
| AC-2: six presets, `RoleConfig`, `requiredAgentBackends` | Met | No `RoleAssignment`/`roleAssignmentFor`/`MIXED_ROLE_ASSIGNMENT` left; `REDIRECT_MESSAGES` derives from `PROVIDERS`. |
| AC-3: `roles` parsing and validation | Met | `src/orchestrator/docs-freshness.ts` parser; startup validation outside plain `--ship`; doctor "Roles config" check. |
| AC-4: live role overlay, bundle refusal, provider setter | Met | `resolveTaskRoles`/`resolveBundleRoles`; `src/task/index.ts:1483` clears sessions against the new effective roles. |
| AC-5: no provider-keyed tables, boundary rendering | Met | Only `ROLE_CONFIGS` remains; `providerRunsColdLens`/`RUNS_COLD_LENS`/`crossFamily` gone; boundary sentences tested. |
| AC-6: anchored lens via `backend.run`, dynamic cold lenses | Met | `src/orchestrator/phases/code-review.ts:665-669`; retry and failure mapping in `runValidatedLens`; tests cover the listed lens configs. This change also breaks a legacy fixture (F1). |
| AC-7: dependency and doctor scoping, zero-Claude integration | Met | `src/cli/deps.ts`, `src/cli/commands/doctor.ts`, `checkDeps` derive from `requiredAgentBackends(roles)`; fake-CLI runs delete `claude` from PATH. |
| AC-8: read-only lens argv | Met | `--disallowedTools Edit,Write,NotebookEdit` (Claude), `--sandbox read-only` / `sandbox_mode="read-only"` (Codex); argv pinned in `tests/agent-backend.test.ts`. |
| AC-9: failure message and usage-limit forwarding | Met | `spec.ts`, `plan.ts`, `qa.ts` and the foreman return `failureMessage`/`usageLimit`; usage limits throw while incomplete. Ordinary non-zero exits in these phases are not handled (F3), which AC-9 does not cover. |
| AC-10: docs and skills restatements | Partial | Named docs updated, but the `docs/patterns.md` rewrite drops load-bearing guardrail sentences (F4) and `docs/decisions.md:447` keeps a stale preset-only claim (F5). |
| AC-11: lint, type-check, test, build, sync, docs-refs | Not Met | `npm test` fails: `tests/recovery-hints.test.ts` "code_review pre-flight auto-block: the printed reset-code-review is accepted and the re-run passes pre-flight" exits 1 instead of 0. The foreman reproduced it in this session (`1 !== 0`). |
| AC-12: backend-neutral scaffolds | Met | Grep yields only the three dismissal labels in `.canon/templates/review.md`; sentinels unchanged. |
| AC-13: crashed foreman parks, session cleared, retry park | Met (with defect) | `parkCrashedReview` (`src/orchestrator/main.ts:4629`) and the retry `crashed` outcome; red-first evidence recorded. Moving the park ahead of the reviewer-block stop regresses the blocked path (F2). |
| AC-14: orchestrator-owns-commits retry line | Met | No "commit if needed" in `src/`; agy-codex retry case added. |
| AC-15: pinned-HEAD endpoint guard | Met | `src/orchestrator/phases/code-review.ts:676-684` runs before any evidence write or foreman launch; moved/stable/move-and-return cases tested. |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation

### Stage 1 Verdict

- [ ] **Pass** — proceed to Stage 2
- [x] **Fail** — final verdict below is `Changes requested`

Stage 1 fails on AC-11: the full suite has a failure that this diff causes (F1). Stage 2 findings are still recorded below, because the three lenses returned them and several are real correctness bugs the next iteration must address together.

## Stage 2 — Code Quality

### Summary

The role-routing core is solid. Policy matrices, role parsing, live overlay, dependency scoping, read-only lens argv and the pinned-HEAD guard all match the spec and are well tested. The defects cluster in recovery routing. Moving the crashed-review park changed the order of an existing stop. Opening `author` and `qa` to backends that return non-zero exits, instead of throwing, exposed the same stale-artifact path that AC-13 closes for `code_review`. The `docs/patterns.md` rule that would have flagged this was deleted in the same diff.

### Findings

#### Correctness Bugs

- **F1 — `code-bug` (test integrity). Full suite fails because of this diff.** Flagged by 2 lenses (cold-Codex P1, anchored Stage 1). `src/orchestrator/phases/code-review.ts:665-669` now runs the anchored lens through `backend.run()`. The fixture in `tests/recovery-hints.test.ts` (test starting near line 998, failing assertion `1 !== 0`) still returns the anchored findings from `coldReview()`. Its `run` stub returns exit 0 with no text, so both anchored attempts are invalid and the re-run exits 1. The test passes on `main`. The handoff labels it `Fail – unrelated`, but its cause is in this diff. Fix: in lens mode, have the stub's `run()` return a valid anchored reply, and keep its foreman side effect separate. **Scope:** `tests/recovery-hints.test.ts` is outside Affected Files, so it must be admitted by a spec amendment before the implementer can fix it. Without one, the next iteration will record the same Blocker again (see S1).
- **F2 — `code-bug`. A crashed-review park now overrides the reviewer's own `blocked` stop.** Flagged by 2 lenses (anchored, cold-Claude). `src/orchestrator/main.ts:4659-4664` runs the park before `stopForReviewerBlock` (`:4667-4669`) and treats any status other than `done` as incomplete, including `blocked`. Failure scenario: a Codex or agy foreman runs `canon task phase <id> code_review blocked`, then exits non-zero. agy turns exit 0 without `SUCCESS` into exit 1, and Codex can exit non-zero after finishing. `parkCrashedReview` then runs instead: it replaces the reviewer's block reason with "Fix the cause (auth, credits…)", clears the reviewer session, and drops the `canon task reset-code-review` guidance. The re-run starts a fresh pass without archiving the stopped `review.md`. On `main` this path reached `stopForReviewerBlock`. The spec's own rule (`tasks/per-role-providers/spec.md:95`) is that the agent's own bookkeeping wins over a trailing non-zero exit. Fix: exclude `blocked` from the park's incomplete check, or run the reviewer-block stop first. Add a test for blocked plus non-zero exit.
- **F3 — `code-bug`. A failed Codex/agy `spec`, `plan` or `qa` run can advance on a stale artifact.** Flagged by cold-Codex (P1), verified against the code. Claude throws `AgentSessionError` on a non-zero exit (`src/orchestrator/agents/claude.ts:280-283`). Codex and agy return the exit code instead. `src/orchestrator/phases/spec.ts`, `plan.ts` and `qa.ts` stop only on usage limits, so an ordinary non-zero exit reaches `checkAndRoute` → `recoverPhaseForTask` → `tryEvidenceAdvance`. That function marks `spec` done for any populated `spec.md` and `qa` done for any populated `done.md` (`src/orchestrator/main.ts:4309-4334`). Failure scenario: a spec revision round (spec reopened after `changes_requested`), or a rerouted task that still holds its earlier `done.md`. The Codex author/QA session exits 7 before editing anything, and canon marks the phase done from the old artifact. Cold-Codex reports reproducing both transitions with a simulated exit 7. This is new exposure: before this task, only Claude could hold `author` and `qa`. On `main`, `docs/patterns.md` §"A non-zero agent exit is not a completed review — recovery must park, not read the artifact" said: "When extending recovery for any phase, treat a non-zero agent exit as incomplete unless a stronger phase-specific completion signal already exists." This diff deletes that sentence (F4). Fix: when a non-Claude `spec`/`plan`/`qa` run exits non-zero and the phase is incomplete, stop before evidence recovery, as Claude's thrown error does today. Alternatively, require evidence written by the current attempt. Add a red-first test for each phase.

#### Risk / Guardrails

- **F4 — `code-bug` (stale or dropped contract restatement).** Flagged by anchored. The rewrite at `docs/patterns.md:273-275` drops three load-bearing sentences: the general rule quoted in F3, the caveat "The park reopens every bundle member, including members that already completed the phase; this is safe only while no agent session runs after `checkAndRoute()`'s routing writes" (now more relevant: see S3), and "For agy, exit 0 without a `SUCCESS` result is reported as a non-zero exit." Restore them, updated for both review phases.
- **F5 — `code-bug` (stale restatement in an implementer-owned doc).** Flagged by cold-Codex (part of its docs P2). `docs/decisions.md:447` still says `CLAUDE_MODEL_SPEC_REVIEW` and `CLAUDE_MODEL_IMPLEMENT` "matter only in `claude` provider mode". Under a `roles` override, Claude can be the spec reviewer or implementer under any preset. Say they apply wherever Claude holds that role.
- **F6 — `code-bug` (low). New park hints omit the delicate full-send `--force` note.** Flagged by cold-Codex. The crashed-foreman park (`src/orchestrator/main.ts:4629-4641`) and the pinned-HEAD park (`src/orchestrator/phases/code-review.ts:679-682`) print a plain `canon run <ids>`. For a delicate task with full-send on, startup rejects that command without `--force` (`src/orchestrator/main.ts:5155-5156`). The usage-limit path already appends `delicateFullSendForceNote()` (`src/orchestrator/main.ts:4506-4520`); reuse it in both new hints.
- **F7 — `code-bug` (low). Misattributed park reason.** Flagged by cold-Claude. Since `pinsReviewRound` also pins when `roles.reviewer === 'agy'`, a merge-base failure at `src/orchestrator/phases/code-review.ts:601-602` goes through `failAgy`, which reports "cold-Gemini review could not be obtained". Failure scenario: `roles: {reviewer: "agy", cold_reviewers: ["codex"]}` has no cold-Gemini lens. Word the error by what failed: the pinned round's merge base.

#### Optional Cleanup / Nit

- **N1** (cold-Claude): only the anchored and cold-Claude lenses pass `metricAgent` (`src/orchestrator/phases/code-review.ts:637,668`). Cold-Codex and cold-Gemini still log as bare `codex`/`agy`. Under the `codex` preset, the foreman and the cold-Codex review produce two indistinguishable `codex` rows in `code_review`, while `METRICS_SKELETON` (`src/orchestrator/metrics.ts:11`) says lenses log as `<backend>:code-review-cold`.
- **N2** (anchored): in a pinned round the foreman prompt labels the Codex cold lens's range `${base}..HEAD` while the other lenses use the pinned SHA (`src/orchestrator/prompts/index.ts`, cold-lens range rendering). This is harmless because the endpoint guard holds, but the labels are inconsistent.
- **N3** (cold-Claude, low confidence): the retry crash check `result.exitCode && !taskDone` (`src/orchestrator/main.ts:4437`) treats a `null` exit (signal) as not crashed. That leads to `stopIncompletePhase` rather than the crashed park, so recovery text and session handling differ. It does not read a stale verdict.
- **N4** (anchored): the Self-Check Test integrity row does not mention `tests/completion.test.ts`.
- **N5** (cold-Claude, low confidence, unverified): spec, plan and foreman prompts still use `CLAUDE_STARTUP` (`src/orchestrator/prompts/helpers.ts:5-11`), which has no git-ownership line, although those roles can now be Codex or Gemini.
- **N6** (anchored): Known Risks covers the read-only sandbox's `.git/index.lock` exposure only for the Codex cold lens. The Codex anchored lens now also runs `codex exec --sandbox read-only` and runs `git diff`/`git show` (`src/orchestrator/agents/codex.ts:132-136`).

#### Spec Gaps

- **S1 — `spec-gap`. Affected Files misses files this contract change breaks or makes stale.** These are `tests/recovery-hints.test.ts` (F1's fix), `src/orchestrator/review-loop.ts:82` (spec-review loop-cap text still says reset drops "the stored Claude session", although the author can now be Codex or Gemini; flagged by anchored) and `.agents/skills/canon-pipeline/recovery.md` with its three mirrors (anchored-lens and crashed-foreman recovery wording; recorded in the handoff's Blockers). The implementer correctly declined to edit them. A spec amendment must admit them.
- **S2 — `spec-gap` (low).** Flagged by 2 lenses (anchored, cold-Claude). `implementationStartup(roles)` keys on `roles.implementer` (`src/orchestrator/prompts/helpers.ts:33-35`), but the spec-review prompts also use it (`src/orchestrator/prompts/index.ts:289,306`). With a `roles` split, a Claude or Gemini spec reviewer is told "the sandbox blocks `.git` writes", and a Codex spec reviewer under a non-Codex implementer loses that note. The spec dictates this key (`tasks/per-role-providers/spec.md:57` and the Affected Files row for `src/orchestrator/prompts/helpers.ts`), so this is the spec's call. It is wording only.
- **S3 — `spec-gap` (low/medium).** Flagged by cold-Codex. When a bundle foreman records a verdict for one member, then crashes before the others, the park (`src/orchestrator/main.ts:4629-4652`) reopens every member, but the completed member keeps its incremented counters. A re-run can hit the loop cap early. AC-13 pins unchanged counters only for the no-bookkeeping case. The spec chose to mirror the `spec_review` park, which has the same documented partial-bundle behavior (the caveat F4 restores). Decide whether a discarded partial round should restore phase-entry counters, as the spec-review usage-limit park already does.

### Dismissed Cold Findings

- Dismissed (cold-Claude): agy lenses still run with `--dangerously-skip-permissions --mode accept-edits` (`src/orchestrator/agents/agy.ts:28`) - explicit Non-Goal: "Read-only enforcement for the agy cold lens or agy anchored lens (prompt-only)" (`tasks/per-role-providers/spec.md:132`) and no new agy `--mode` enforcement (`tasks/per-role-providers/spec.md:126`).
- Dismissed (cold-Claude): Claude lens keeps Bash, so `--disallowedTools` is not a full sandbox - accepted Known Risk (`tasks/per-role-providers/spec.md:234`).
- Dismissed (cold-Claude): in a pinned round the Codex cold lens reviews the live checkout, not the pinned range - explicit Non-Goal (`tasks/per-role-providers/spec.md:133`) plus the endpoint-only Known Risk; AC-15 is an endpoint check by design.
- Dismissed (cold-Claude): a foreman that writes a full round and then crashes before bookkeeping is parked and its round ignored - accepted Known Risk "Crashed-foreman park is fail-closed" (`tasks/per-role-providers/spec.md:236`).
- Dismissed (cold-Claude): an invalid `CANON_PROVIDER` makes doctor skip the Claude settings check (`src/cli/commands/doctor.ts:984`) - AC-7 requires exactly this: doctor "skips provider-specific config checks (`codex`, `agy`, `claude`)".
- Dismissed (cold-Claude): `canon task set <id> provider` throws on a malformed `.canon/config.json` (`src/task/index.ts:1483`) - AC-3/AC-4 make an invalid `roles` section a hard error, and the setter must resolve live effective roles; failing loudly is the intended contract, not silent misrouting.
- Dismissed (cold-Codex): the retry crash check covers only the task being retried (`src/orchestrator/main.ts:4437-4438`) - the retry prompt names only that task, and the spec says a self-bookkept `done` followed by a non-zero exit still advances (`tasks/per-role-providers/spec.md:95`). The other member's advance comes from its own evidence check after an exit-0 initial foreman (a non-zero initial exit already parks at `src/orchestrator/main.ts:4659`). Reading a prior verdict after an exit-0 foreman is the explicit Non-Goal at `tasks/per-role-providers/spec.md:130`, recorded as a QA follow-up.
- Dismissed (cold-Codex): `docs/product-context.md`, `docs/architecture.md` and `docs/patterns.md:42,164` still describe fixed holders and preset-keyed checks - spec Docs Impact (`tasks/per-role-providers/spec.md:222-228`) assigns these protected docs to QA, not the implementer. The `docs/decisions.md:447` part of the same finding survives as F5.

## Final Verdict

- [ ] **Approved** — ship as-is
- [ ] **Approved with nits** — ship after addressing optional items (or not)
- [x] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
- [ ] **Spec gap** - root cause is the spec, not the code; halt for human instead of routing to implement

**Foreman note on routing.** The protocol routes any code-bug to `changes_requested`, so F2–F7 go back to implement. F1's fix and S1 sit in files outside Affected Files. An implement re-run cannot fix them unless a spec amendment admits `tests/recovery-hints.test.ts`, `src/orchestrator/review-loop.ts` and the `canon-pipeline/recovery.md` files first. Without one, AC-11 will fail again in round 2. S2 and S3 need a spec decision, not code.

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

> Round 3+: findings must be `correctness bug` or `spec gap` only — no `optional cleanup/nit` and no wording-only changes. We are tightening, not exploring. Only when the reviewer's instructions allow carrying test gaps, carried test gaps stay listed, and other test problems still count as correctness bugs.
-->
