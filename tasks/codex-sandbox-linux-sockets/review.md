# Code Review: codex-sandbox-linux-sockets

> Reviewer: Claude (foreman) | Spec: `tasks/codex-sandbox-linux-sockets/spec.md`

Synthesized from the anchored Claude lens, the cold-Claude lens, and the injected cold-Codex review (no actionable findings).

**Scope:** Full — base `main` — reason: Round 1 (initial review)

## Stage 1 — Spec Compliance (gate)

### Validation Gate

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run (per handoff; foreman did not re-run them)
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for AC-6 (pre-fix commit `7b0ba2da`)
- [x] Self-Check evidence is not contradicted by the diff

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1 | Pass | Table form, dotted form, unrelated tables before/after, header and value comments covered. |
| AC-2 | Pass | All seven warn cases covered. The four required substrings are asserted only in the table-driven cases; missing-file and directory cases assert `warn` status only (nit). |
| AC-3 | Pass | `darwin` and `win32` return `null`. |
| AC-4 | Partial | Check is gated on `requiredAgents.has('codex')` (`src/cli/commands/doctor.ts:925`). The Claude-mode omission leg is skipped off Linux, but the spec says it must hold on any platform; only the mixed-mode Linux leg may be skipped. |
| AC-5 | Pass | Both scripts and both test harness paths use `node --import tsx`; `simple-git-hooks` unchanged. |
| AC-6 | Pass | Structural test present; red run recorded. |
| AC-7 | Pass | `src/orchestrator/agents/codex.ts` untouched. |
| AC-8 | Partial | All surfaces updated, but the `.canon/README.md` edit breaks the sentence (Finding 1). |
| AC-9 | Pass | Only `dist/cli/index.js` changed under `dist/`. Not rebuilt by the foreman. |

### Dropped Sections Check

- [x] Non-goals respected
- [x] Known Risks addressed
- [x] Human Test Plan satisfiable

### Stage 1 Verdict

- [x] **Pass** — gaps are wording/test-scope fixes, handled as Stage 2 findings
- [ ] **Fail**

## Stage 2 — Code Quality

### Summary

The doctor check, parser, provider gating, script changes and docs are correct and match the spec. Two small defects need fixing: an adopter-facing wording break and a test skip broader than AC-4 allows. Nothing in the logic is wrong.

### Findings

#### Correctness Bugs

1. **[code-bug] Broken sentence in the adopter-facing sandbox paragraph** (anchored lens; verified). `.canon/README.md:33-35` and `templates/.canon/README.md:33-35`. The new Linux and cold-review sentences were inserted before the existing continuation line `— appropriate for the checks an \`implement\` phase typically runs…`. The final new sentence has no period, and the dash clause now attaches to the cold-review sentence, so adopters read that the cold-review lens is "appropriate for the checks an implement phase typically runs". It also misdescribes the sandbox. Fix: keep the original "…enables it) — appropriate for the checks … without that sandbox." intact, then add the Linux and cold-review sentences after it. Edit the root file, run `npm run sync-templates`, then `npm run sync-templates:check`.
2. **[code-bug] AC-4 Claude-mode leg skipped off Linux** (anchored lens; verified). `tests/cli.test.ts`, test "doctor provider gating hides Codex sandbox check in Claude mode and warns in mixed mode on Linux". The whole test has `skip: process.platform !== 'linux'`. AC-4 requires the `CANON_PROVIDER=claude` omission on any platform and allows only the Linux mixed leg to be skipped. Fix: split into two tests, with the Claude-mode test unskipped.

#### Risks / Guardrails

None beyond the above.

#### Optional Cleanup / Nits

- Assert the four required warn-detail substrings for the missing-file and directory-config cases too (anchored).
- `[checkCodexSandboxNetwork()].filter(...)` at `src/cli/commands/doctor.ts:925` is awkward; a local variable would read better (anchored).
- Read errors get the same warning text as "key absent" (anchored, low; spec accepts this).
- New tests sit under the `parseCodexProjectTrust` section header at `tests/cli.test.ts:1849` (cold-Claude).

### Dismissed Cold Findings

- Dismissed (cold-Claude): parser misses inline tables, quoted keys, `[ sandbox_workspace_write ]` with inner spaces, and bracket lines inside multiline values — the spec's Judgment Calls and Known Risks accept a loose parser with harmless false-positive warnings; consistent with `parseCodexProjectTrust`.
- Dismissed (cold-Claude): `CODEX_HOME` ignored — spec Non-Goals exclude it, and the existing trust check behaves the same.
- Dismissed (cold-Claude): warns even when the sandbox mode is not workspace-write — the check targets canon's headless runs, which always use workspace-write; the warning discloses the network side effect.
- Dismissed (cold-Claude): new gating test depends on a rebuilt `dist` — AC-9 and CI's `git diff --exit-code -- dist/` already catch stale dist; the build was run per the handoff.
- Dismissed (cold-Claude): the structural guard covers only `package.json` scripts — AC-6 scopes it to `package.json` scripts; CI already uses `--import tsx`.
- Dismissed (cold-Claude): illustrative `tsx src/orchestrator/main.ts` mentions in `docs/patterns.md` and `docs/BACKLOG.md` — not canon-managed claims about the sync scripts, and the spec leaves `docs/patterns.md` and `docs/BACKLOG.md` unchanged.
- Dismissed (cold-Codex): no findings returned.

## Final Verdict

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap
- [ ] Needs re-review

## Round 2

**Scope:** Delta — base `d33bc4733dc49a83ada467b9365a29b4f38fbc15` — reason: small fix within the files already under review

Inputs: anchored Claude lens (full diff, effective handoff record), cold-Claude lens (delta), cold-Codex (delta; no findings).

### Stage 1

- Validation gate: pass. Handoff Iteration 2 re-run table has no failures. Red-first evidence for AC-6 is in the baseline section, and the Self-Check effective record is not contradicted by the diff. The foreman did not re-run the build or tests.
- All nine ACs are Met. Round 1 gaps are closed: AC-4 (the Claude-mode doctor test now runs on every platform; only the mixed-mode Linux leg is skipped) and AC-8 (`.canon/README.md` and `templates/.canon/README.md` keep the original sentence intact, then add the Linux note and the `codex exec review` exception; the two files are identical). AC-2 detail substrings are now asserted for missing and unreadable config too.
- Stage 1 verdict: **Pass**.

### Stage 2

Round 1 code-bugs (README sentence break; AC-4 skip scope) are verified fixed. No surviving code-bugs or spec-gaps.

#### Optional Cleanup / Nits

- `tests/cli.test.ts:1913`: the `// ── parseCodexProjectTrust ──` section header now sits above the two doctor provider-gating tests; the real `parseCodexProjectTrust` tests start at line 1945. Move the header below the gating tests (flagged by cold-Claude; verified).
- `src/cli/commands/doctor.ts` parser: a `[`-prefixed continuation line in a multi-line TOML value would flip scope, giving only a false-positive warning. This is accepted by the spec's loose-parser decision (anchored, low).
- No CRLF case in the pass-case tests; `trim()` handles it (anchored, low).

### Dismissed Cold Findings

- Dismissed (cold-Claude): Claude-mode test asserting exit 0 could fail on non-Linux for unrelated doctor reasons — speculative (the lens did not run it), and the prior mixed-mode test asserts the same exit status; AC-4 requires the claude leg on every platform.
- Dismissed (cold-Claude): `dist/cli/index.js` edited alongside `src` — `dist/` is tracked and the handoff records a rebuild with `npm run build`; CI's `git diff --exit-code -- dist/` guards drift.
- Dismissed (cold-Codex): no findings returned.

### Final Verdict

- [ ] Approved
- [x] Approved with nits
- [ ] Changes requested
- [ ] Spec gap
- [ ] Needs re-review
