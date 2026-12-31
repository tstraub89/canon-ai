# Code Review: doctor-codex-home

> Reviewer: code reviewer (synthesis foreman) | Spec: `tasks/doctor-codex-home/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

The orchestrator ran one anchored lens and the cold-Codex lens before this session. The foreman adjudicated the supplied returns and wrote the review and verdict.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

## Stage 1 — Spec Compliance (gate)

### Validation Gate

Did the implementer's `handoff.md` pass all applicable checks?

- [ ] Validation Outcomes table has no `Fail` results — `tasks/doctor-codex-home/handoff.md` records `npm test` as `Fail – unrelated` citing pending promises in `tests/run-task-validation.test.ts` and `tests/watch.test.ts`, and leaves `AC-5` as `Partial` with all `## Ready for Review` checkboxes unchecked. The anchored lens independently ran both cited test files (375/375 passed in 5.5s) and the full `npm test` suite (2865 passed, 1 skipped, 0 failed in 2m30s). (Inferred context, not verified as the cause here: `docs/lessons-learned.md:183` tracks unresolved follow-up `#196 (unit suite inside the Codex sandbox)`.)
- [x] All checks required by the spec's `§"Validation Required"` section were run (`npm run lint`, `npm run type-check`, `npm test`, `npm run build`, `npm run docs-refs-check` are all recorded; `npm test` stalled in the implementer's environment)
- [x] No required checks were skipped without justification
- [ ] Red-first evidence recorded for each red-first AC — `tasks/doctor-codex-home/handoff.md` `§"Red-First Evidence"` records only an ESM module-instantiation error on the missing `codexConfigPath` export against `6ffa445876f9a7976c5ef16d0a1ac45fee88bb52`. It does not isolate and show the behavioral failures for `checkCodexProjectTrust` and `checkCodexSandboxNetwork` (`CODEX_HOME` set and `${configPath}` in the Linux warning detail) on pre-fix code as requested by `tasks/doctor-codex-home/spec.md` AC-4 and `tasks/doctor-codex-home/plan.md`.
- [ ] Self-Check evidence in the effective record is not contradicted by the diff — `tasks/doctor-codex-home/handoff.md` `§"Self-Check"` (`Restatement sweep`) claims hits outside Affected Files for `~/.codex/config\.toml` are listed in `§"Blockers"`, but re-running `git grep -n '~/.codex/config\.toml' -- ':!CHANGELOG.md' ':!tasks/' ':!dist/'` finds two active hits outside Affected Files omitted from `§"Blockers"`: `templates/.canon/README.md:39` (the mirror of `.canon/README.md:39`, which was listed, and noted in `tasks/doctor-codex-home/notes.md:7`) and `docs/decisions.md:336` (deferred by `tasks/doctor-codex-home/spec.md` `§"Non-Goals"`, omitted from `§"Blockers"`).

### Acceptance Criteria Check

Cross-reference **every** AC from the spec.

| AC | Status | Notes |
|---|---|---|
| AC-1: export `codexConfigPath` and implement non-empty/empty/unset resolution | Met | `codexConfigPath(env = process.env, home = homedir())` exported at `src/cli/commands/doctor.ts:585-592`; returns `join(env.CODEX_HOME, 'config.toml')` when non-empty (no `.trim()`, matching `§"Judgment Calls"`) and `join(home, '.codex', 'config.toml')` when `""` or `undefined`. Tested at `tests/cli.test.ts:2058-2060`. |
| AC-2: default project trust config path and include it in warning details | Met | `checkCodexProjectTrust(cwd, configPath = codexConfigPath())` at `src/cli/commands/doctor.ts:614-723` defaults to `codexConfigPath()` and interpolates `${configPath}` in missing (`:620`), unreadable (`:630`), explicit non-trusted (`:656`), and not-listed (`:719`) warning details. |
| AC-3: default sandbox network config path and interpolate it in pass/Linux warning details | Met | `checkCodexSandboxNetwork(platform = process.platform, configPath = codexConfigPath())` at `src/cli/commands/doctor.ts:594-608` defaults to `codexConfigPath()` and interpolates `${configPath}` in both pass (`:602`) and Linux warning (`:606`) details; no literal `~/.codex/config.toml` remains inside `checkCodexSandboxNetwork`. |
| AC-4: red-first set/empty/unset tests for both checks and helper | Partial | `tests/cli.test.ts:2045-2112` covers set, `""`, and `undefined` `CODEX_HOME` for `codexConfigPath`, `checkCodexProjectTrust`, and `checkCodexSandboxNetwork` (status and resolved path in warning details) and restores `HOME`/`CODEX_HOME` in `finally`; existing spawned doctor tests (`tests/cli.test.ts:2203-2204`, `:2219-2220`) delete inherited `CODEX_HOME`. Anchored lens verified `npx tsx --test tests/cli.test.ts` passes (249 passed, 1 skipped). However, `§"Red-First Evidence"` only captured the missing-export ESM instantiation error, not behavioral failures of the two doctor checks against pre-fix code. |
| AC-5: required validation and rebuilt bundle | Partial | Anchored lens independently passed `npm run lint`, `npm run type-check`, `npm run docs-refs-check`, and `npm test` (2865 passed, 1 skipped, 0 failed in 2m30s). `dist/cli/index.js` matches `src/cli/commands/doctor.ts` in the diff; `git diff --exit-code -- dist/` exits 0 against `HEAD` (`cf3d7686b148989fdcbdf28fecebe15c24919fb5`) and shows the intended bundle diff against `main` (`1 file changed, 6 insertions(+), 4 deletions(-)`). However, `tasks/doctor-codex-home/handoff.md` still records `npm test` as `Fail – unrelated`, `AC-5` as `Partial`, and `§"Ready for Review"` unchecked. Note: the `[ambiguity]` Blocker in `handoff.md` about `git diff --exit-code -- dist/` is not a spec gap — rebuilding on top of the committed `dist/cli/index.js` produces no further diff against `HEAD`. |

### Dropped Sections Check

- [x] Non-goals respected (`src/orchestrator/agents/codex.ts`, `checkCodexGuardHook`, child process `CODEX_HOME`, and deferred docs were left untouched)
- [x] Known Risks addressed (`tests/cli.test.ts:80-93` restores `HOME` and `CODEX_HOME` in `finally`, deleting keys that were originally `undefined`)
- [x] Human Test Plan is satisfiable by the implementation (`runDoctor` calls `checkCodexSandboxNetwork()` and `checkCodexProjectTrust(cwd)` at `src/cli/commands/doctor.ts:1053-1055` with no explicit `configPath`, so both automatically pick up `codexConfigPath()`)

### Stage 1 Verdict

- [ ] **Pass** — proceed to Stage 2
- [x] **Fail** — skip Stage 2 (final verdict below is `Changes requested`)

## Stage 2 — Code Quality

### Summary

Not run — Stage 1 failed. Production code changes in `src/cli/commands/doctor.ts`, rebuilt output in `dist/cli/index.js`, and test assertions in `tests/cli.test.ts` satisfy AC-1 through AC-3 and the code portions of AC-4 and AC-5; all three blocking gaps are Stage 1 evidence/handoff compliance issues in `tasks/doctor-codex-home/handoff.md`.

### Findings

#### Correctness Bugs

1. **`code-bug` (Stage 1 validation gate, anchored lens) — Unsubstantiated `Fail – unrelated` for `npm test` (`tasks/doctor-codex-home/handoff.md`, `§"Validation Outcomes"`, `§"AC Coverage"` AC-5, `§"Ready for Review"`).**
   The handoff blames untouched `tests/run-task-validation.test.ts` and `tests/watch.test.ts` for a hanging `npm test` run, marks `AC-5` as `Partial`, and leaves all `§"Ready for Review"` checkboxes unchecked. The anchored lens independently ran those two cited files (375/375 passed in 5.5s) and full `npm test` (2865 passed, 1 skipped, 0 failed in 2m30s). Update `tasks/doctor-codex-home/handoff.md` in an `## Iteration 2 — addressing review round 1` section with accurate validation status and substantiate the stall only if it is specifically reproduced in the implementer's sandbox environment (note: `docs/lessons-learned.md:183` tracks unresolved follow-up `#196 (unit suite inside the Codex sandbox)`, inferred as possible context rather than verified here).

2. **`code-bug` (Stage 1 self-check contradiction, anchored lens) — Restatement sweep omits two hits outside Affected Files (`tasks/doctor-codex-home/handoff.md`, `§"Self-Check"` vs `§"Blockers"`).**
   Re-running `git grep -n '~/.codex/config\.toml' -- ':!CHANGELOG.md' ':!tasks/' ':!dist/'` finds two active hits outside Affected Files not listed in `§"Blockers"`:
   - `templates/.canon/README.md:39` (the derived mirror of `.canon/README.md:39`, which was listed in `§"Blockers"`; already noted in `tasks/doctor-codex-home/notes.md:7`).
   - `docs/decisions.md:336` (deferred by `tasks/doctor-codex-home/spec.md` `§"Non-Goals"`, but omitted from `§"Blockers"`).
   Record both in the updated handoff Restatement sweep / Blockers note (no doc edits are authorized in implement per `tasks/doctor-codex-home/spec.md` `§"Non-Goals"`).

3. **`code-bug` (Stage 1 red-first evidence gap, anchored lens) — Red-first evidence for AC-4 does not isolate behavioral failures (`tasks/doctor-codex-home/handoff.md`, `§"Red-First Evidence"`, `§"AC Coverage"` AC-4).**
   Running `npx tsx --test tests/cli.test.ts` against `6ffa445876f9a7976c5ef16d0a1ac45fee88bb52` aborted during ESM instantiation because `codexConfigPath` was not yet exported. That proves the missing export, not that the `checkCodexProjectTrust` and `checkCodexSandboxNetwork` behavioral assertions (`CODEX_HOME` set and `${configPath}` in the Linux warning detail) fail on pre-fix code as `tasks/doctor-codex-home/spec.md` AC-4 and `tasks/doctor-codex-home/plan.md` requested. In Iteration 2, capture and record pre-fix behavioral failure output for those two checks (e.g., against a temporary copy or without the static `codexConfigPath` import) alongside the post-fix pass result.

#### Risk / Guardrails

(none)

#### Optional Cleanup / Nit

- (anchored lens, non-blocking) `src/cli/commands/doctor.ts:478` still refers to `the global \`~/.codex/config.toml\`` in the `parseCodexProjectTrust` JSDoc comment inside Affected Files. Not runtime output and not required by AC-3 (which scopes the literal check to `checkCodexSandboxNetwork`), so optional cleanup.
- (foreman note, non-blocking) The `[ambiguity]` Blocker in `tasks/doctor-codex-home/handoff.md` regarding `git diff --exit-code -- dist/` can be resolved by noting it passes cleanly against committed `HEAD` (`cf3d7686b148989fdcbdf28fecebe15c24919fb5`) after rebuilding, matching the repo's committed-`dist/` convention.

#### Spec Gaps

(none)

### Dismissed Cold Findings

(none — cold-Codex reported no findings: it confirmed both doctor checks resolve their config path through `CODEX_HOME` with the documented fallback and cover path reporting, noted full-suite completion was reported as unverified in the handoff, and found no patch-caused failure.)

## Final Verdict

- [ ] **Approved** — ship as-is
- [ ] **Approved with nits** — ship after addressing optional items (or not)
- [x] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
- [ ] **Spec gap** - root cause is the spec, not the code; halt for human instead of routing to implement

## Round 2 — verifying iteration 2's response to round 1

**Scope:** Delta — base `cf3d7686b148989fdcbdf28fecebe15c24919fb5` — reason: small fix within the files already under review

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: **Pass** (anchored lens). Round 2 delta (`cf3d7686b148989fdcbdf28fecebe15c24919fb5..e97c81ca05aa13604d3adc3364f246919e02` — note exact head `e97c81ca05aa13604d3adc3364f2469198e19e02`) modifies only `tasks/doctor-codex-home/handoff.md`; production code and tests are unchanged from Round 1. Anchored lens independently verified `npx tsx --test tests/cli.test.ts` (249 passed, 1 skipped, 0 failed), `npm run lint` (0 warnings, 0 errors), `npm run type-check` (exit 0), `npm run docs-refs-check` (`All refs OK`), and `git diff --exit-code -- dist/` (exit 0 against `HEAD`), relying on the Round 1 anchored lens full-suite `npm test` run (2,865 passed, 1 skipped, 0 failed in 2m30s) since no code changed in this delta.

| AC | Status | Notes |
|---|---|---|
| AC-1: export `codexConfigPath` and implement non-empty/empty/unset resolution | Met (unchanged from round 1) | `codexConfigPath(env = process.env, home = homedir())` at `src/cli/commands/doctor.ts:585-592`; tested at `tests/cli.test.ts:2058-2060`. |
| AC-2: default project trust config path and include it in warning details | Met (unchanged from round 1) | `checkCodexProjectTrust(cwd, configPath = codexConfigPath())` at `src/cli/commands/doctor.ts:614-723` interpolates `${configPath}` in missing (`:620`), unreadable (`:630`), explicit non-trusted (`:656`), and not-listed (`:719`) warnings; tested at `tests/cli.test.ts:2076-2109`. |
| AC-3: default sandbox network config path and interpolate it in pass/Linux warning details | Met (unchanged from round 1) | `checkCodexSandboxNetwork(platform = process.platform, configPath = codexConfigPath())` at `src/cli/commands/doctor.ts:594-608` interpolates `${configPath}` in pass (`:602`) and Linux warning (`:606`) details; no literal `~/.codex/config.toml` remains inside `checkCodexSandboxNetwork`. |
| AC-4: red-first set/empty/unset tests for both checks and helper | Met | `tasks/doctor-codex-home/handoff.md:193` now records isolated pre-fix behavioral failures (sandbox status, Linux warning path, project trust status) against `6ffa445876f9a7976c5ef16d0a1ac45fee88bb52` and post-fix passes; anchored lens verified `6ffa445876f9a7976c5ef16d0a1ac45fee88bb52:src/cli/commands/doctor.ts:585-610` produces those exact failures. Permanent tests at `tests/cli.test.ts:2045-2112` pass. |
| AC-5: required validation and rebuilt bundle | Met | Iteration 2 updates `npm test` to `Pass` citing the Round 1 anchored lens full-suite run (2,865 passed, 1 skipped, 0 failed) with an unchanged code tree; `dist/cli/index.js` is clean against `HEAD` (`git diff --exit-code -- dist/` exits 0). |

### Verifying Round 1 findings

- _correctness bug:_ "Unsubstantiated `Fail – unrelated` for `npm test`" → addressed (`tasks/doctor-codex-home/handoff.md:180`, `:212`; AC-5 now Met in table above) ✓
- _correctness bug:_ "Restatement sweep omits two hits outside Affected Files" → addressed (`tasks/doctor-codex-home/handoff.md:200` now lists `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`, `README.md`, `.canon/README.md`, `templates/.canon/README.md`, `docs/decisions.md`, and `src/orchestrator/agents/codex.ts`, and notes `src/cli/commands/doctor.ts:478`) ✓
- _correctness bug:_ "Red-first evidence for AC-4 does not isolate behavioral failures" → addressed (`tasks/doctor-codex-home/handoff.md:193`; AC-4 now Met in table above) ✓

### Stage 2 — Findings

No blocking `code-bug` or `spec-gap` findings survive. Overall code quality is clean and minimal: the shared `codexConfigPath` helper satisfies the single-helper invariant across both doctor checks with no unnecessary surface changes.

#### Correctness Bugs

(none)

#### Risk / Guardrails

- (anchored lens, low-severity, non-blocking) `tests/cli.test.ts:2212` — `doctor mixed provider warns about Codex sandbox network on Linux` (`{ skip: process.platform !== 'linux' }`) adds `delete baseEnv.CODEX_HOME;` at line 2220 and skips on macOS without marking that test row as CI-only-verified in `tasks/doctor-codex-home/handoff.md`. Kept non-blocking rather than a `code-bug` because it is a pre-existing Linux-only test, the sole edit is 1-line env hygiene matching its non-skipped sibling at `tests/cli.test.ts:2204`, and no assertions changed (Linux CI executes it).

#### Optional Cleanup / Nit

- (anchored lens, non-blocking) `tasks/doctor-codex-home/handoff.md:193` — Iteration 2's `Red-First Evidence` row summarizes the three pre-fix behavioral failures in prose rather than pasting verbatim assertion output, references deleted temporary file [tests/doctor-codex-home-red.tmp.test.ts](tests/doctor-codex-home-red.tmp.test.ts), and omits `checkCodexProjectTrust`'s pre-fix warning-path assertion (anchored lens independently confirmed the three summarized failures against `6ffa445876f9a7976c5ef16d0a1ac45fee88bb52:src/cli/commands/doctor.ts:585-610`).
- (anchored lens, non-blocking) `tasks/doctor-codex-home/handoff.md:199` — Iteration 2's `Test integrity` row omits explicit mention of the two modified spawned doctor tests (`tests/cli.test.ts:2204`, `:2220`), though the baseline row noted them.
- (anchored lens, non-blocking) `tasks/doctor-codex-home/handoff.md:122` — Baseline `## Ready for Review` checkboxes (lines 122–124) remain unchecked after Iteration 2 updated AC-4, AC-5, and `npm test` to Met/Pass.
- (anchored lens, non-blocking) `tasks/doctor-codex-home/handoff.md:204` — Iteration 2 `### Blockers` attributes all deferred restatements to `tasks/doctor-codex-home/spec.md` `§"Non-Goals"`, whereas `.canon/README.md` and `templates/.canon/README.md` are deferred by `§"Affected Files"` scope rather than named verbatim in `§"Non-Goals"` (line 200 accurately says "Non-Goals/scope").
- (anchored lens, non-blocking) `src/cli/commands/doctor.ts:478` — Pre-existing JSDoc comment on `parseCodexProjectTrust` still mentions `` `~/.codex/config.toml` ``; non-runtime and outside AC-3's scope (carried from Round 1).
- (anchored lens, non-blocking) `src/cli/commands/doctor.ts:706` — Pre-existing ancestor-untrusted warning branch in `checkCodexProjectTrust` does not include `${configPath}`; outside the four warning branches named in AC-2.
- (anchored lens, non-blocking) `tests/cli.test.ts:2070` — Writes to `path.join(homeDir, '.codex', 'config.toml')` instead of reusing `defaultPath` defined at `tests/cli.test.ts:2054`.

#### Spec Gaps

(none)

### Dismissed Cold Findings

(none — cold-Codex reported no actionable defects in the Round 2 delta.)

### Verdict for this round

- [ ] Approved
- [x] Approved with nits
- [ ] Changes requested
- [ ] Spec gap
