# Code Review: cross-harness-guard-hook

> Reviewer: code reviewer | Spec: `tasks/cross-harness-guard-hook/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

This is the first round after the human amendment and reroute. The three earlier rounds are archived in `tasks/cross-harness-guard-hook/review-prior-1.md`.

**Lens record:** All three inputs were valid: anchored Claude, cold-Claude, and the injected cold-Codex result (no findings). The `code-review-anchored` and `code-review-cold` agent types are not registered in this session, so both Claude lenses ran as fresh `general-purpose` sub-agents using canon's charters. The cold lens got only the diff, with `tasks/` removed, and the range. No lens was re-spawned.

**Result:** All 16 ACs are met and the earlier spec gap (SG-1, `args.Cwd`) is fixed. No blocking findings. The nit most worth a decision is NIT-1: `canon doctor` can report a hook as registered when its matcher would probably never fire.

## Stage 1 — Spec Compliance (gate)

### Validation Gate

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (AC-15, reproduced by the anchored lens against `4a1bf3d`)
- [x] Self-Check evidence in the effective record is not contradicted by the diff

Re-run by the anchored lens in the worktree, all exit code 0: `npm run lint`, `npm run type-check`, `npm run sync-templates:check`, `npm run docs-refs-check`, and `npm test` (2,864 pass, 0 fail, 1 skipped). A fresh build in a temporary copy matched `dist/`. The foreman re-ran `tests/canon-guard.test.ts` and `tests/cli.test.ts` (426 pass, 0 fail, 1 skipped).

Not run: any live Antigravity or Codex session, and the Human Test Plan.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1 | Pass | Redirect, pipes, tail, loop polling and bare merge tested from `.agents/`; exact keys asserted. |
| AC-2 | Pass | Claude and Antigravity share `evaluateStatusWrite`; relative, absolute and worktree paths tested. |
| AC-3 | Pass | Missing, empty and malformed fields fail open under test. |
| AC-4 | Pass | Deny envelope, `hookEventName` and allowed empty stdout asserted. |
| AC-5 | Pass | Existing Claude tests unchanged and passing. |
| AC-6 | Pass | Command tested from a non-git dir, root, subdirectory and worktree. |
| AC-7 | Pass | Script-absent and installed runs from `.agents/` tested. |
| AC-8 | Pass | Shared matcher follows the specified algorithm; required cases tested. See NIT-1 for a limit of that algorithm. |
| AC-9 | Pass | All required registration cases tested. |
| AC-10 | Pass | Claude block first; drift tests and caveats in place. |
| AC-11 | Pass | Docs, mirror and backlog updated; the AC's grep returns nothing. |
| AC-12 | Pass | Mirrors in sync; `dist/` matches a fresh build. |
| AC-13 | Pass | No forbidden files or write APIs in the diff. |
| AC-14 | Pass | Per-harness coverage stated; retired claims gone. |
| AC-15 | Pass | Relative, absolute, `~/` and worktree-merge cases fail with the `4a1bf3d` guard and pass now. |
| AC-16 | Pass | Fallback and fail-open cases tested; removing each guard condition fails a test. |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation (by reading; not run live)

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail** — skip Stage 2 (unless the reviewer's instructions allow carrying test gaps), final verdict below is `Changes requested`

## Stage 2 — Code Quality (only if Stage 1 passed, unless the reviewer's instructions allow carrying test gaps)

### Summary

The amendment is a small helper used at one call site, and it leaves the Claude and Codex paths alone. Its tests are effective: the anchored lens made five separate breaks to the new code, and each failed at least one AC-15 or AC-16 test. What remains concerns doctor's accuracy for hand-written configurations and documentation limits.

### Findings

#### Correctness Bugs

(none)

#### Risk / Guardrails

(none)

#### Optional Cleanup / Nit

- **NIT-1** — `src/cli/commands/doctor.ts:126` — doctor can falsely report `pass` for Codex and Antigravity matchers. Source: cold-Claude. Altitude if pursued: `spec-gap`, because the code follows AC-8 exactly.
  - Reproduced by the foreman: `run_command | write_file | edit_file` (spaces around the pipes) and `run_command|write_file|edit_file|(` (invalid regex) both pass the Antigravity check. `Bash | Edit` and `Bash|(` both pass the Codex check.
  - Antigravity's hook documentation defines `matcher` as a regex. Read that way, the spaced form matches none of the three tool names, so the guard would not run. That is inferred from the documentation, not observed live.
  - Not blocking: the spec's Judgment Calls table considered per-harness matcher rules and chose one shared, space-tolerant helper. The recommended snippet is unaffected, so only a hand-written matcher triggers this, and the effect is a wrong advisory line.
  - The table's reason covers existing Claude configurations only and does not mention this side effect. Suggested follow-up: keep the space-tolerant fallback for Claude and use regex only for the other two. **Implementer: do not change this without a spec amendment.**
- **NIT-2** — `.claude/hooks/canon-guard.mjs:63` — no live hook payload carrying `args.Cwd` has been captured. Source: anchored. The name comes from session transcripts. If the hook payload uses a different key, the guard silently falls back to `payload.cwd`, the old behavior. `docs/patterns.md:210` asks for one live run before shipping such a field, noted in the Human Test Plan and the PR body. The handoff's test plan covers it; the spec's plan does not. **For the human: try it once before shipping. For QA: carry it into the PR body.**
- **NIT-3** — `README.md` Antigravity section and `src/cli/commands/doctor.ts:118` — the snippet uses POSIX shell, but Antigravity runs hooks through `cmd /c` on Windows. Flagged by 2 lenses (anchored, cold-Claude). The README's Windows sentence covers only Claude. The failure on Windows is inferred, not run.
- **NIT-4** — `src/cli/commands/doctor.ts:142` — registration is recognized by the text `canon-guard.mjs` alone, so a command with a wrong relative path passes. Source: anchored. The rule predates this task.
- **NIT-5** — `src/cli/commands/doctor.ts:203` — the Codex warning does not say that inline `[hooks]` in `config.toml` is unchecked; only the README does. Source: cold-Claude. Someone registered inline could follow the advice and register the guard twice.
- **NIT-6** — `src/cli/commands/doctor.ts:152` — any read failure is reported as "not valid JSON", including a permission error or a directory at that path. Source: cold-Claude, which reproduced the directory case.
- **NIT-7** — Codex `apply_patch` edits to `status.json` are not guarded. Source: cold-Claude. This is a stated Non-Goal, disclosed in the README and in doctor's output. The lens reports that Codex's public documentation now describes the payload, which could unblock the follow-up; the foreman did not verify that.

#### Spec Gaps

(none blocking; see NIT-1)

SG-1 from the archived review is resolved: `resolveCommandCwd` now applies `args.Cwd`.

### Dismissed Cold Findings

- Dismissed (cold-Claude): the spaced-matcher and invalid-regex tests run only through limited cases (`tests/cli.test.ts:1956`) - the tests cover what AC-8 requires of the shared helper, and nothing they assert is wrong. New cases would belong with a change for NIT-1.
- Dismissed (cold-Claude): an empty payload `cwd` disables every rule, even for an absolute target - accurate, but required. AC-3 and AC-16 specify this fail-open, and the amendment's Judgment Calls table rejects the alternative of using `args.Cwd` alone.
- Dismissed (cold-Claude): `guardHookNotice` in `src/cli/commands/upgrade.ts` checks only Claude registration - the Judgment Calls table explicitly keeps it Claude-only, AC-13 forbids changing the file here, and `docs/decisions.md:555` documents it.
- Dismissed (cold-Claude): two test names carry AC numbers - naming preference with no effect on behavior, and other test files here use the same form.
- cold-Codex reported no findings, so there is nothing to dismiss.

## Final Verdict

- [ ] **Approved** — ship as-is
- [x] **Approved with nits** — ship after addressing optional items (or not)
- [ ] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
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
