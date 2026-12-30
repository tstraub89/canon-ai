# Code Review: per-role-providers

> Reviewer: synthesis foreman (anchored lens, cold-Claude lens, injected cold-Codex findings) | Spec: `tasks/per-role-providers/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

The orchestrator runs one anchored lens plus the configured cold lenses. The foreman adjudicates the supplied findings and writes this consolidated artifact and verdict. This round had three inputs: the anchored lens, the spec-blind cold-Claude lens and the injected cold-Codex findings (archived as `tasks/per-role-providers/review-cold-codex-run-2.md`: no actionable findings). This is the first code-review round after the reroute. The pre-reroute round is archived in `tasks/per-role-providers/review-prior-1.md`.

**Lens dispatch note.** The installed canon (3.27.0) told the foreman to spawn `code-review-anchored` and `code-review-cold` sub-agent types, which #248 removed from the repository, so neither was registered in this session. The foreman ran both lenses as isolated general-purpose sub-agents, each given its pre-#248 charter (`git show 92a6b3d^:.claude/agents/code-review-{anchored,cold}.md`) with the protocol's inputs. The cold lens got only the diff and base ref and was barred from `tasks/` and `docs/`. Both returned valid charter-format results.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

Reviewed HEAD: `30954e2`. All source, test and doc changes are committed. Only `tasks/per-role-providers/` artifacts are uncommitted, including the spec `## Amendment` (AC-16 to AC-18).

## Stage 1 — Spec Compliance (gate)

### Validation Gate

Did the implementer's `handoff.md` pass all applicable checks?

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (AC-13 against `41ba290`, `0 !== 2`; AC-16, AC-17 and AC-18 against `b9acc68`, each with a failure excerpt matching the amendment's diagnosis)
- [x] Self-Check evidence in the effective record is not contradicted by the diff

The anchored lens independently re-ran the suite in this session: `npm test` 2,820 tests, 2,819 pass, 0 fail, 1 skipped. `npm run lint`, `npm run type-check`, `npm run sync-templates:check` and `npm run docs-refs-check` all passed. It did not run `npm run build`, which writes `dist/`, so `dist/` freshness rests on the handoff's record and CI. It checked the red-first rows for presence and consistency but did not re-execute them against the pre-fix commits.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1: Codex/agy six-phase matrices, reachable agy catalog | Met | `src/lib/pipeline-policy.ts` spec/plan/qa cells; `agyReachablePhases`/`agyResolvableModels` scope the doctor check; `tests/pipeline-policy.test.ts`, `tests/cli.test.ts`. |
| AC-2: six presets, `RoleConfig`, `requiredAgentBackends` | Met | No `RoleAssignment`/`roleAssignmentFor`/`MIXED_ROLE_ASSIGNMENT` left in `src/` or `tests/`; `REDIRECT_MESSAGES` derives from `PROVIDERS`. |
| AC-3: `roles` parsing and validation | Met | `parseRolesSection`/`loadRolesSection` in `src/orchestrator/docs-freshness.ts`; startup validation skipped only for plain `--ship`; doctor "Roles config" check. |
| AC-4: live role overlay, bundle refusal, provider setter | Met | `resolveTaskRoles`/`resolveBundleRoles`; `src/task/index.ts:1483` clears sessions against effective roles. |
| AC-5: no provider-keyed tables, boundary rendering | Met | Only `ROLE_CONFIGS` remains (`src/lib/pipeline-policy.ts:543`); `providerRunsColdLens`/`RUNS_COLD_LENS`/`crossFamily` gone. |
| AC-6: anchored lens via `backend.run`, dynamic cold lenses | Met | `src/orchestrator/phases/code-review.ts:676-681`; `runValidatedLens` maps usage limit and non-zero exit (no retry) and retries an invalid exit-0 reply once. |
| AC-7: dependency and doctor scoping, zero-Claude integration | Met | `src/cli/deps.ts`, `src/cli/commands/doctor.ts`, startup derive from `requiredAgentBackends(roles)`; zero-Claude run in `tests/run-task-code-review.test.ts` (unlinks `claude`, reaches human review). |
| AC-8: read-only lens argv | Met | `src/orchestrator/agents/claude.ts:169`, `src/orchestrator/agents/codex.ts:132-136,243`; argv pinned in `tests/agent-backend.test.ts`. |
| AC-9: failure message and usage-limit forwarding | Met | spec, plan, qa and foreman forward `failureMessage`/`usageLimit`; `runValidatedLens` and `runRetryForPhase` check usage limits. |
| AC-10: docs and skills restatements | Met | Named docs and skills updated, mirrors synced. Prior F4 (`docs/patterns.md:273-277` sentences restored) and F5 (`docs/decisions.md:447`) fixed. |
| AC-11: lint, type-check, test, build, sync, docs-refs | Met | Re-run by the anchored lens in this session (above); build per handoff. |
| AC-12: backend-neutral scaffolds | Met | Grep yields only the three dismissal labels in `.canon/templates/review.md`; sentinels unchanged. |
| AC-13: crashed foreman parks, session cleared, retry park | Met | `parkCrashedReview` clears the reviewer pair on every member (`src/orchestrator/main.ts:4651-4675`); retry `crashed` outcome; red-first test in `tests/run-task-safety-base-drift.test.ts`. |
| AC-14: orchestrator-owns-commits retry line | Met | No "commit if needed" in `src/`; agy-codex case in `tests/run-task-safety-routing.test.ts`. |
| AC-15: pinned-HEAD endpoint guard | Met | `src/orchestrator/phases/code-review.ts:683-691` runs before any evidence write or foreman launch; stable, moved and move-and-return tests. |
| AC-16: recovery fixture, loop-cap wording, recovery skill | Met | `tests/recovery-hints.test.ts:1040-1052` returns anchored findings from `run()` in lens mode and passes; `src/orchestrator/review-loop.ts:82` says "stored author session"; `recovery.md` and three mirrors updated, sync check passes. |
| AC-17: role-keyed startup wording | Met | `startupFor(roles.spec_reviewer)` for both spec-review templates, `startupFor(roles.implementer)` for implement prompts (`src/orchestrator/prompts/index.ts:289,306,387,483,550`); split-role test in `tests/run-task-prompts.test.ts`. |
| AC-18: cold-lens metric tags | Met | `src/orchestrator/phases/code-review.ts:648` passes `${id}:code-review-cold`; test "external cold lenses receive backend-specific metric tags". |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail** — skip Stage 2 (unless the reviewer's instructions allow carrying test gaps), final verdict below is `Changes requested`

## Stage 2 — Code Quality (only if Stage 1 passed, unless the reviewer's instructions allow carrying test gaps)

### Summary

Every correctness finding from the pre-reroute round is fixed, as the anchored lens verified against the current code. F1 (recovery fixture) and F2 (reviewer `blocked` now wins over a trailing failure, `src/orchestrator/main.ts:4682` and `:4440-4442`) are closed. So are F3 (non-zero incomplete spec/plan/qa parks before evidence recovery, `src/orchestrator/main.ts:4723-4725`), F4 and F5 (docs), F6 (`delicateFullSendForceNote` on both new parks) and F7 (neutral pinned-round merge-base error). Cold-Codex found nothing actionable on `30954e2`. The cold-Claude findings are mostly accepted Non-Goals, accepted Known Risks or spec-mandated behavior (see Dismissed). One real, narrow recovery gap survives. The new F3 spec-phase park keeps a stale Codex/agy author session. That is the same stored-session loop the spec already accepts for `spec_review` as a QA follow-up, so it is recorded as a nit with a follow-up rather than routed back.

### Findings

#### Correctness Bugs

(none)

#### Risk / Guardrails

(none)

#### Optional Cleanup / Nit

- **N1 — spec-phase park keeps a dead non-Claude author session (record as a QA follow-up).** Flagged by the anchored lens (medium/medium); verified by code read. `src/orchestrator/phases/spec.ts:48` resumes the stored `author` session on a spec revision. When a Codex `exec resume` targets a vanished thread, it exits non-zero with no new session ID, the adapter behavior the spec confirms in Problem 7 (`tasks/per-role-providers/spec.md:16`). The new park at `src/orchestrator/main.ts:4723-4725` calls `parkAgentSessionFailure`, which clears no session for `spec` (`src/orchestrator/main.ts:4552-4580` touches sessions only for `implement`/`spec_review`). Every re-run then resumes the same dead ID and parks again, while the printed recovery says "Fix the cause …, then re-run". `plan` and `qa` always start fresh (`resumeId: null`), so they are not exposed. Claude authors are not exposed either (`freshOnResumeMiss`). **Why not routed back:** this is the exact mechanism the spec places out of scope for `spec_review` (`tasks/per-role-providers/spec.md:131`: "The same stored-session loop for a crashed `spec_review` … recorded as a follow-up for QA"), with the same evidence level: inferred, not reproduced. The park is still a strict improvement over the stale advance it replaced (prior F3). Codex and agy could not hold `author` on `main`, so this is new exposure, not a regression of shipped behavior. QA should record it beside the `spec_review` follow-up. Candidate fix: clear the `author` pair on a non-zero non-Claude spec park, as AC-13 does for the reviewer, or name the escape in the recovery text.
- **N2 — non-implement startup text is still Claude-oriented.** Flagged by 2 lenses (anchored, cold-Claude); carry-over of pre-reroute N5, which the amendment skipped. `src/orchestrator/prompts/index.ts:181,225,346,362,828` use `CLAUDE_STARTUP` for spec, plan and the foreman, and `:880` uses `QA_STARTUP` for QA. Neither has a git-ownership line, though these roles can now be Codex or agy. Wording only.
- **N3 — `docs/codebase-map.md:91` still names `implementationStartup(provider)`.** Flagged by anchored. The function is now `startupFor(backend)` (`src/orchestrator/prompts/helpers.ts:33`). `docs/codebase-map.md` is QA-owned under the spec's Docs Impact, so QA should fix it.
- **N4 — Codex lens/foreman text joins every `agent_message`.** Flagged by cold-Claude (low/medium). `src/orchestrator/agents/codex.ts:203` returns `displayChunks.join('\n\n')`. If an interim Codex message repeats a lens marker (`STAGE_1:`, `OVERALL_SIGNAL:`), `readLensSections` (`src/orchestrator/phases/code-review.ts:41`) rejects the duplicate and the anchored lens retries once, then parks. The failure is closed (no stale advance) and likely rare. No test covers a multi-message Codex lens reply.
- **N5 — a non-Claude author's own `spec`/`plan` `blocked` is overwritten by the generic park reason.** Flagged by anchored (low/low). `src/orchestrator/main.ts:4723` parks any status other than `done`. QA is exempt because its explicit-block stop runs first (`src/orchestrator/main.ts:4692`). `main` has no explicit-block stop for spec or plan either, so the impact is small.

#### Spec Gaps

(none)

### Dismissed Cold Findings

- Dismissed (cold-Claude): agy lenses are not read-only (`src/orchestrator/agents/agy.ts:29` keeps `--dangerously-skip-permissions --mode accept-edits`), and the agy lens argv is untested - explicit Non-Goals: "Read-only enforcement for the agy cold lens or agy anchored lens (prompt-only, as above)" (`tasks/per-role-providers/spec.md:132`) and "New `agy --sandbox` or `--mode` enforcement" (`tasks/per-role-providers/spec.md:126`).
- Dismissed (cold-Claude): Claude lenses keep Bash, so `--disallowedTools Edit,Write,NotebookEdit` is not a full sandbox (`src/orchestrator/agents/claude.ts:169`) - accepted Known Risk "Unvalidated `--disallowedTools` interaction with Claude headless Bash" (`tasks/per-role-providers/spec.md:234`).
- Dismissed (cold-Claude): `runValidatedLens` fails the round on any non-zero anchored exit, even with valid text (`src/orchestrator/phases/code-review.ts:117`) - the spec mandates it: "if `exitCode !== 0`, throw `AgentSessionError` with `kind: 'exit_code'` … (no retry, matching today's non-zero Claude exit)" (`tasks/per-role-providers/spec.md:72`; AC-6 at `tasks/per-role-providers/spec.md:142`). The fail-closed direction is deliberate.
- Dismissed (cold-Claude): a Claude foreman's non-zero exit keeps the reviewer session, while `recovery.md` says it is cleared (`src/orchestrator/main.ts:4668`) - the new `recovery.md` section scopes the clear to "A Codex or agy foreman" (`.agents/skills/canon-pipeline/recovery.md`, section "Code review foreman crashed"). A Claude foreman throws `AgentSessionError` and takes the existing park, and Claude recovers a vanished resume with `freshOnResumeMiss` (`tasks/per-role-providers/spec.md:16`). The doc and code agree.
- Dismissed (cold-Claude): spec/plan/qa now park on a non-Claude non-zero exit instead of evidence recovery or retry (`src/orchestrator/main.ts:4723`) - this is the intended fix for pre-reroute F3 (stale-artifact advance). It fires only when the phase is not `done`, so self-bookkept completion still advances.
- Dismissed (cold-Claude): a non-zero spec/plan/qa retry now auto-blocks for Claude too (`src/orchestrator/main.ts:4453`) - Claude's adapter throws `AgentSessionError` on a non-zero exit, so a Claude retry never returns a non-zero `exitCode` to this branch. Only Codex and agy reach it, and that is the F3 fix.
- Dismissed (cold-Claude): an exit-0 foreman at round 2+ that appends nothing can still advance on the previous round's verdict (`src/orchestrator/main.ts:4263`) - explicit Non-Goal (`tasks/per-role-providers/spec.md:130`), predates this task, recorded as a QA follow-up.
- Dismissed (cold-Claude): main-checkout `roles` overrides silently beat a task's pinned preset (`src/orchestrator/policy.ts:208`) - this is AC-4's specified live-overlay contract. Doctor reports the effective roles.
- Dismissed (cold-Claude): `checkDeps` exits on an invalid `.canon/config.json`, which now blocks `canon init` (`src/cli/deps.ts:32`) - AC-3 makes an unreadable `roles` section a hard error, and AC-7 derives the dependency set from the effective roles. Failing loudly beats guessing the required binaries.
- Dismissed (cold-Claude): `resolveProviderRoles` throws a plain `Error` outside startup (`src/orchestrator/policy.ts:206`) - same disposition as the pre-reroute round. The hard error on invalid `roles` is the AC-3/AC-4 contract, and callers surface its message.
- Dismissed (cold-Claude): doctor drops all backend checks for an invalid `CANON_PROVIDER` (`src/cli/commands/doctor.ts:983`) - AC-7 requires that doctor "skips provider-specific config checks (`codex`, `agy`, `claude`)" in that case.
- Dismissed (cold-Claude): `usageLimitError` hard-codes `agent: 'codex'` (`src/orchestrator/agents/errors.ts:54`) - Non-Goal "Claude or agy usage-limit text classification (only Codex emits `usageLimit` today)" (`tasks/per-role-providers/spec.md:129`). Only Codex can reach it.
- Dismissed (cold-Claude): `lensCountPhrase` indexes a 4-entry array, `cold_reviewers: []` is accepted, and dry-run omits cold reviewers (`src/orchestrator/prompts/index.ts:824`) - `cold_reviewers` is unique over three backends (AC-3), so at most three cold lenses plus the anchored lens; `[]` is explicitly accepted by AC-3 and tested in AC-6. Dry-run output is not in scope.

## Final Verdict

- [ ] **Approved** — ship as-is
- [x] **Approved with nits** — ship after addressing optional items (or not)
- [ ] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
- [ ] **Spec gap** - root cause is the spec, not the code; halt for human instead of routing to implement

**Foreman note.** N1 is the one finding worth a human look before merge. It routes as a nit because the spec explicitly accepts the identical `spec_review` loop as a QA follow-up. If the human wants the spec-phase case fixed in this task instead, it is a small change: clear the `author` pair in the non-Claude spec park, plus one two-attempt test modeled on AC-13's.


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
