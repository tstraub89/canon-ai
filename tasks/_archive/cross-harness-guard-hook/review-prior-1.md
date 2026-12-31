# Code Review: cross-harness-guard-hook

> Reviewer: code reviewer | Spec: `tasks/cross-harness-guard-hook/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

**Lens record:** All three inputs were returned in valid form: anchored Claude, cold-Claude, and the injected cold-Codex result (no findings). The `code-review-anchored` and `code-review-cold` agent types are not registered in this session, so both Claude lenses ran as fresh `general-purpose` sub-agents. The anchored lens was pointed at its charter in `src/orchestrator/prompts/templates/code-review-anchored.md`; the cold lens received the cold charter's instructions in its prompt, with only the diff and base ref. No lens was re-spawned.

**Result:** No lens found a wrong result against an AC in the shipped guard or doctor code. The changes are requested for missing required tests and two incomplete doc edits. One separate spec gap needs a human decision (SG-1).

## Stage 1 — Spec Compliance (gate)

### Validation Gate

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run (per the handoff)
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (the spec states none)
- [ ] Self-Check evidence in the effective record is not contradicted by the diff — the handoff's AC-3 note claims missing `cwd` is tested; only empty `cwd` is. The Self-Check "Test integrity" row says status/detail assertions "pin doctor coverage"; CB-1 and CB-2 show they do not.

Re-run during this review by the anchored lens: `tests/canon-guard.test.ts` and `tests/cli.test.ts` (405 pass, 0 fail, 1 skipped), type-check, lint, `sync-templates:check` and `docs-refs-check`, all passing. It also compared a fresh build of `dist/cli/index.js` (identical). The full `npm test` was not re-run; its pass is the handoff's claim.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1 | Partial | Code correct (lens probes). The bare `gh pr merge` lookup with process cwd ≠ `payload.cwd`, which the AC says to verify, is untested: the test uses `gh pr merge 12`. Antigravity loop polling is also untested. |
| AC-2 | Partial | Helper shared as specified; Antigravity cases tested. The Claude relative-path task ID fix is untested (CB-3). |
| AC-3 | Partial | Fails open as required. Untested: missing or non-string `cwd`, non-string `CommandLine`/`Path`, malformed `edit_file`. |
| AC-4 | Partial | Deny envelope works. The allowed-command, empty-stdout case is untested, and `hookEventName` is not asserted. |
| AC-5 | Pass | Existing Claude tests unchanged and passing. |
| AC-6 | Pass | Constants match; command tested from non-git dir, root, subdirectory and worktree. |
| AC-7 | Partial | Constants match; installed case tested. The script-absent run from `.agents/` is untested. |
| AC-8 | Partial | Helper, check and wiring present. The explicitly required spaced-matcher test is missing, as are `'.*'`, invalid-regex and wiring tests (CB-1, CB-2). |
| AC-9 | Partial | Behavior correct in lens probes. Most required test cases are missing (CB-1). |
| AC-10 | Pass | Claude block first; both new blocks have drift tests; caveats and cited lines updated. |
| AC-11 | Partial | `.canon/hooks/README.md:5` is only half generalized (CB-5). |
| AC-12 | Pass | Template sync passes; `dist/cli/index.js` matches a fresh build. |
| AC-13 | Pass | No forbidden files or write APIs in the diff. |
| AC-14 | Partial | `docs/codebase-map.md` complete; the `docs/decisions.md` entry is not (CB-6). |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation (by reading; not run live)

### Stage 1 Verdict

- [ ] **Pass** — proceed to Stage 2
- [x] **Fail** — skip Stage 2, final verdict below is `Changes requested`

## Stage 2 — Code Quality (only if Stage 1 passed, unless the reviewer's instructions allow carrying test gaps)

### Summary

Not run by the anchored lens — Stage 1 failed. The items below are its Stage 1 gaps plus the verified cold-lens findings.

### Findings

#### Correctness Bugs

All are `code-bug`. CB-1 to CB-4 are test gaps: the product code behaves correctly, so add tests and do not change behavior.

The foreman checked CB-1 to CB-3 by mutation in a temporary copy, applying all of these breaks at once: removing the `enabled === false` skip, the regex branch, the per-name trim, both `doctorCmd` calls, and the Claude `path.resolve` fix. `tests/cli.test.ts` and `tests/canon-guard.test.ts` gave the same result as the unbroken copy (404 pass, 1 fail; that one failure, "doctor docs freshness", also occurs in the unbroken copy).

- **CB-1** — `tests/cli.test.ts:1909` (also `tests/cli.test.ts:1891`) — required doctor test cases are missing or prove nothing. Flagged by 2 lenses (anchored, cold-Claude). AC-8, AC-9, and the `tests/cli.test.ts` Affected Files row.
  - The test titled "union coverage" has one enabled hook covering all three tools, so it tests neither union nor the `enabled: false` skip.
  - Add for `checkAgyGuardHook`: no registration, partial (names the missing tools), coverage split across enabled hooks, disabled-only hook that must warn, `null` and array top-level values, invalid regex, missing script, and the embedded snippet in the warning.
  - Add for `checkCodexGuardHook`: missing script.
  - Add for the shared matcher: spaced `'Bash | Edit | Write | MultiEdit'`, `'.*'`, a real regex, and an invalid regex. This helper now also decides existing Claude registrations.
- **CB-2** — `src/cli/commands/doctor.ts:1037` and `src/cli/commands/doctor.ts:1045` — no test covers the `requiredAgents` wiring. Flagged by 2 lenses (anchored, cold-Claude). Assert that doctor output includes each new label when its backend is required and omits it otherwise.
- **CB-3** — `.claude/hooks/canon-guard.mjs:49` — the Claude relative-path fix has no test. Source: anchored. AC-2. Existing relative cases pass the path from the repo root, which the old code also handled. Add a bare `status.json` with cwd inside the fixture's task folder `foo`, and assert the reason names that task ID rather than `.`.
- **CB-4** — `tests/canon-guard.test.ts:579`, `tests/canon-guard.test.ts:618`, `tests/canon-guard.test.ts:629`, `tests/canon-guard.test.ts:635` — remaining required hook cases are missing. Source: anchored. AC-1, AC-3, AC-4, AC-7. Add each case marked untested in those AC rows above.
- **CB-5** — `.canon/hooks/README.md:5` — still says the guard "registers through a recommend-only entry in Claude Code settings". Flagged by 2 lenses (anchored, cold-Claude). AC-11 requires this half generalized too. As written, it sends Codex and Antigravity users to the wrong file.
- **CB-6** — `docs/decisions.md:555` and `docs/decisions.md:559` — the guard hooks entry is incomplete. Flagged by 2 lenses for line 555 (anchored, cold-Claude); line 559 is anchored only. AC-14.
  - Line 555 still says "When registered in Claude Code settings".
  - Line 559 must state coverage per harness: Claude `Bash`/`Edit`/`Write`/`MultiEdit`; Codex `Bash` only; Antigravity `run_command`/`write_file`/`edit_file`, with the file-tool payload unverified live.

#### Risk / Guardrails

(none)

#### Optional Cleanup / Nit

All from cold-Claude, verified by reading the code unless noted. None blocks.

- `docs/pipeline-orchestrator.md:68` and its `templates/` mirror: registration is per harness, but the sentence reads as if one registration protects all three. Suggest "any harness where this project registers canon's guard hook refuses…".
- `src/cli/commands/doctor.ts:142`: registration passes on the text `canon-guard.mjs` alone, so an Antigravity command with the wrong relative path passes doctor while never running (reproduced by the lens). The substring rule predates this task.
- `README.md`: the Antigravity section could say that the hook needs a version whose payload carries `hookEventName` and `cwd`; the lens reports that older versions omit them (not verified by the foreman).
- `README.md`: the Antigravity snippet is POSIX shell, while the harness's hook documentation says Windows uses `cmd /c`. The Windows sentence covers only Claude's PowerShell tool.
- `src/cli/commands/doctor.ts:175-192`: existing Claude code was collapsed into very long lines, and the settings-path loop still exists twice.

#### Spec Gaps

- **SG-1** (`spec-gap`) — `.claude/hooks/canon-guard.mjs:60` — Antigravity's `run_command` accepts its own `args.Cwd`, which the guard ignores. Source: cold-Claude; the plan author raised the same gap in `tasks/cross-harness-guard-hook/notes.md`.
  - Reproduced by the foreman: `echo x > status.json` with `args.Cwd` set to a task folder and `payload.cwd` at the repo root is allowed. The same command with `payload.cwd` set to the task folder is denied.
  - A bare `gh pr merge` would likewise look up the wrong checkout's branch (inferred, not run).
  - The harness's hook documentation says `cwd` is only where commands run "by default". The spec resolves against `payload.cwd` alone and lists `args: { CommandLine }` only, so the code matches the spec.
  - **Implementer: do not change this without a spec amendment.** Human decision: amend this task to resolve `args.Cwd` against `payload.cwd`, or accept the gap and track a follow-up. If it is still undecided once the code-bugs are fixed, it will be the remaining finding.

### Dismissed Cold Findings

- Dismissed (cold-Claude): Antigravity payloads without `hookEventName` or `cwd` fail open - reproduced, but the spec requires it: Decision item 1 defines detection by `hookEventName`, and AC-3 requires a missing `cwd` to exit 0 with empty stdout. The documentation half is kept as a nit.
- Dismissed (cold-Claude): `guardHookNotice` in `src/cli/commands/upgrade.ts` checks only Claude registration - true, but this task did not change it, and the Judgment Calls table and AC-13 explicitly keep that file unchanged.
- Dismissed (cold-Claude): the Codex test payload has no Codex-specific fields - the guard reads only `cwd`, `tool_name` and `tool_input`, so extra fields would not change what is tested; AC-4 specifies this shape. The missing allowed case is in CB-4.
- Dismissed (cold-Claude): `matcherCovers` changes results for existing Claude matchers - intended and stated in the spec's Interaction Dependencies. The missing tests are in CB-1.
- cold-Codex reported no findings, so there is nothing to dismiss. Its statement that the new paths "are covered by tests" is contradicted by the mutation check above.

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

> Round 3+: findings must be `correctness bug` or `spec gap` only — no `optional cleanup/nit` and no wording-only changes. We are tightening, not exploring. Only when the reviewer's instructions allow carrying test gaps, carried test gaps stay listed, and other test problems still count as correctness bugs.
-->

## Round 2 — verifying iteration 2's response to round 1

**Scope:** Delta — base `49292aa0f927498635df2839ab835711305054f0` — reason: small fix within the files already under review

**Lens record:** All three inputs were valid: anchored Claude (full task diff), cold-Claude (delta only), and the injected cold-Codex result (no findings). As in round 1, the named lens agent types are not registered in this session, so both Claude lenses ran as fresh `general-purpose` sub-agents using canon's charters. No lens was re-spawned.

**Result:** The product code is correct against the spec, and five of the six round 1 code-bugs are fixed. Two small test fixes remain, CB-7 and CB-8. Neither needs a product-code change. SG-1 still needs a human decision.

### Stage 1 — Acceptance Criteria Re-Check

**Gate: Fail**, on CB-7 only. The handoff's validation tables have no `Fail` rows and cover every required check. The effective Self-Check row for Test integrity says reverting the matcher branches makes assertions fail; that is false for the regex branch.

Re-run by the anchored lens in the worktree: `npm test` (2848 pass, 0 fail, 1 skipped), `sync-templates:check` and `docs-refs-check` passed. A fresh build in a temporary copy matched `dist/cli/index.js`. Lint and type-check printed no errors, but the lens did not capture their exit codes; the handoff records both as Pass.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Redirect, pipes, tail, loop polling, bare `gh pr merge` and exact keys tested with a different process cwd. |
| AC-2 | Met | The new Claude relative-path test fails if `path.resolve` is undone. |
| AC-3 | Met | All missing and malformed field cases tested. |
| AC-4 | Met | Envelope, `hookEventName` and allowed empty stdout asserted. |
| AC-5 | Met | Existing Claude tests unchanged and passing. |
| AC-6 | Met | Constants match; command tested from non-git dir, root, subdirectory and worktree. |
| AC-7 | Met | Script-absent and installed runs from `.agents/` tested. |
| AC-8 | Partial | Code correct; every other case tested. The regex-match branch has no effective test (CB-7). |
| AC-9 | Met | All required registration cases tested; the lens's mutations each fail a test. |
| AC-10 | Met | Claude block first; drift tests and caveats in place. |
| AC-11 | Met | `.canon/hooks/README.md:5`, the pipeline doc and mirror, and the backlog entry updated. |
| AC-12 | Met | Mirrors in sync; `dist/cli/index.js` matches a fresh build. |
| AC-13 | Met | No forbidden files or write APIs in the diff. |
| AC-14 | Met | `docs/decisions.md:555` and `docs/decisions.md:559` state registration and coverage per harness. |

Non-Goals, Known Risks and the Human Test Plan remain intact. The spec states no red-first ACs.

### Verifying Round 1 findings

- CB-1 → addressed except the "a real regex" case, which continues as CB-7.
- CB-2 → addressed: removing or ungating either doctor check fails the new test (`tests/cli.test.ts:1982`).
- CB-3 → addressed.
- CB-4 → addressed.
- CB-5 → addressed.
- CB-6 → addressed.
- SG-1 → still open, and correctly left unchanged by the implementer. See below.

### Stage 2 — New and remaining findings

The anchored lens did not run Stage 2 because Stage 1 failed. These are its Stage 1 gap plus the verified cold-lens findings.

#### Correctness Bugs

- **CB-7** (`code-bug`, test integrity) — `tests/cli.test.ts:1955`, covering `src/cli/commands/doctor.ts:132`. Flagged by 2 lenses (anchored, cold-Claude). AC-8.
  - The "regex" case `^Bash$|^Edit$|^Write$|^MultiEdit$` never reaches `new RegExp`: the helper strips `^` and `$`, splits on the pipe, and matches the plain names. The `^edit_file$` case in the Antigravity test has the same problem.
  - The foreman made the regex branch always return `false` in a temporary copy. Both changed test files gave the same result as the unbroken copy (409 pass, 1 fail; that failure, "doctor docs freshness", occurs in the copy without the break too).
  - Fix: add a matcher only the regex branch can satisfy, such as `Bash|Edit|Write|Multi.*` for Claude, and assert `pass`. Restate the Test integrity Self-Check row to match.
- **CB-8** (`code-bug`, test integrity, low severity) — `tests/cli.test.ts:1993`. Source: cold-Claude. The Claude-only run has only a `doesNotMatch` assertion, so it also passes if doctor prints nothing. Fix: also assert that its output contains `.claude/hooks/canon-guard.mjs`.

#### Spec Gaps

- **SG-1** (`spec-gap`, carried from round 1) — `.claude/hooks/canon-guard.mjs:63` ignores Antigravity's `args.Cwd`. The code matches the spec. **Implementer: still do not change this without a spec amendment.** Human decision: amend the spec to resolve `args.Cwd` against `payload.cwd`, or accept the gap and track a follow-up. Without a decision, it will be the only blocking finding once CB-7 and CB-8 are fixed.

### Dismissed Cold Findings

- Dismissed (cold-Claude): the Antigravity merge test no longer covers a numbered PR, and its `gh` shim is unused (`tests/canon-guard.test.ts:596`) - accurate, but the bare form is what AC-1 requires, and the numbered lookup is shared code still covered by the Claude tests. The unused shim is harmless.
- Dismissed (cold-Claude): `.canon/hooks/README.md:5` says "project settings file" where "hook configuration" would be more exact - wording only. The canon-ai README names the exact file for each harness.
- cold-Codex reported no findings, so there is nothing to dismiss.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

## Round 3 — verifying iteration 3's response to round 2

**Scope:** Delta — base `c2c7c3b7824eb1095e19ffcfd88ec59ccc3bc5a3` — reason: small fix within the files already under review

**Lens record:** All three inputs were valid: anchored Claude (full task diff), cold-Claude (delta only), and the injected cold-Codex result (no findings). The named lens agent types are still not registered in this session, so both Claude lenses ran as fresh `general-purpose` sub-agents using canon's charters. No lens was re-spawned.

**Result:** No code-bugs remain and all 14 ACs are met. The only surviving finding is SG-1, which needs a human decision, so the verdict is `spec_gap`.

### Stage 1 — Acceptance Criteria Re-Check

**Gate: Pass.** The handoff has no `Fail` rows, covers every required check, and its effective Self-Check rows match the diff. The spec states no red-first ACs.

Re-run by the anchored lens in the worktree, all with exit code 0: `npm run lint`, `npm run type-check`, `npm test` (2848 pass, 0 fail, 1 skipped), `npm run sync-templates:check` and `npm run docs-refs-check`. A fresh build in a temporary copy matched `dist/`. The Human Test Plan was not run live.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | All bypasses, exact keys and the differing process cwd are tested. SG-1 lies outside what this AC specifies. |
| AC-2 | Met | Removing `path.resolve` from the shared helper fails both the Claude and Antigravity tests. |
| AC-3 | Met | Missing, empty and malformed fields all fail open under test. |
| AC-4 | Met | Envelope, `hookEventName` and allowed empty stdout asserted. |
| AC-5 | Met | Existing Claude tests unchanged and passing. |
| AC-6 | Met | Command tested from non-git dir, root, subdirectory and worktree. |
| AC-7 | Met | Script-absent and installed runs from `.agents/` tested. |
| AC-8 | Met | `tests/cli.test.ts:1960` now reaches the regex branch; disabling that branch fails the test. |
| AC-9 | Met | All required registration cases tested. |
| AC-10 | Met | Claude block first; drift tests and caveats in place. |
| AC-11 | Met | Docs, mirror and backlog entry updated; the AC's grep returns nothing. |
| AC-12 | Met | Mirrors in sync; `dist/` matches a fresh build. |
| AC-13 | Met | No forbidden files or write APIs in the diff. |
| AC-14 | Met | Per-harness registration and coverage stated; retired claims gone. |

### Verifying Round 2 findings

- CB-7 → fixed. The anchored lens confirmed by mutation that disabling the regex branch now fails the test.
- CB-8 → fixed. Removing the Claude guard check from doctor and rebuilding now fails `tests/cli.test.ts:1993`.
- SG-1 → still open. The spec has not been amended.

### Stage 2 — Findings

#### Correctness Bugs

(none)

#### Spec Gaps

- **SG-1** (`spec-gap`, carried from rounds 1 and 2) — `.claude/hooks/canon-guard.mjs:63`. Source: anchored this round, cold-Claude in round 1. cold-Codex also describes it as a documented spec gap.
  - Antigravity's `run_command` can carry its own `args.Cwd`, which the guard ignores because the spec resolves against `payload.cwd` only.
  - Reproduced again by the foreman: `echo x > status.json` with `args.Cwd` set to a task folder and `payload.cwd` at the repo root is allowed.
  - A bare `gh pr merge` would likewise look up the branch in the wrong directory (inferred, not run).
  - It is not rare: the plan author counted `args.Cwd` on 70 of 599 recorded calls (`tasks/cross-harness-guard-hook/notes.md`).
  - **Decision for the human:**
    - **Amend (recommended):** state that for `run_command`, a non-empty string `args.Cwd` is resolved against `payload.cwd` and used for the shell rules, and that otherwise `payload.cwd` applies. Add tests for a relative `status.json` write and a bare `gh pr merge`. The change is confined to the guard's Antigravity branch, its mirror and tests.
    - **Accept:** record the limit in the spec's Known Risks and the README, and track a follow-up.

### Dismissed Cold Findings

- Dismissed (cold-Claude): the doctor wiring test does not pin whether the Claude guard row appears for the `codex` and `gemini` providers (`tests/cli.test.ts:1993`) - accurate, but no assertion is wrong. That gating predates this task and is unchanged by it, and `shouldCheckClaudeConfig` has its own test at `tests/cli.test.ts:2385`.
- cold-Codex reported no findings, so there is nothing to dismiss.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [ ] Changes requested
- [x] Spec gap
