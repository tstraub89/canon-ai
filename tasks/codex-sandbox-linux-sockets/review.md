# Code Review: codex-sandbox-linux-sockets

> Reviewer: Claude (foreman) | Spec: `tasks/codex-sandbox-linux-sockets/spec.md`

Synthesized from the anchored Claude lens, the cold-Claude lens, and the injected cold-Codex findings.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

## Stage 1 — Spec Compliance (gate)

### Validation Gate

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run (per handoff; not re-run by this review)
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (AC-6 and AC-10)
- [x] Self-Check evidence in the effective record is not contradicted by the diff

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1 | Pass | Table, dotted, surrounding tables, and comment forms covered in `tests/cli.test.ts`. |
| AC-2 | Pass | All seven warn cases asserted with the four required detail substrings. |
| AC-3 | Pass | `darwin` and `win32` return null. |
| AC-4 | Pass | Claude-mode test runs on every platform; the mixed-mode leg skips only off Linux. Not run by this review. |
| AC-5 | Pass | Both scripts and both test harness paths use `node --import tsx`. |
| AC-6 | Pass | Structural test present; red run recorded; no `node_modules/.bin/tsx` hits in `tests` or `scripts`. |
| AC-7 | Pass | `network_access` and `sandbox_workspace_write` appear in `src` only in `src/cli/commands/doctor.ts`; `src/orchestrator/agents/codex.ts` is unchanged. |
| AC-8 | Pass | All listed restatements updated; both managed mirrors identical. |
| AC-9 | Pass | Only `dist/cli/index.js` changed under `dist/`. Not rebuilt by this review. |
| AC-10 | Pass | Multiline `'''` and `"""` contents and the unterminated case produce warnings. |
| AC-11 | Pass | Settings after closed or single-line multiline values pass. |
| AC-12 | Pass | `parseCodexProjectTrust` has no diff. |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation

### Stage 1 Verdict

Pass.

## Stage 2 — Code Quality

### Summary

No code-bugs and no spec-gaps survive. The surviving items are loose-parser limits that produce only false-positive warnings, never a false pass. The spec accepts that trade-off for this check.

### Findings

#### Correctness Bugs

None.

#### Risk / Guardrails

None.

#### Optional Cleanup / Nit

1. **`CODEX_HOME` ignored** — `src/cli/commands/doctor.ts:564`. Flagged by 2 lenses (cold-Codex P2, cold-Claude). The check always reads `~/.codex/config.toml`. A Linux user who sets `CODEX_HOME` and enables the setting there gets a false warning. This holds against the code. It is an explicit spec Non-Goal (`tasks/codex-sandbox-linux-sockets/spec.md` Non-Goals, "Honoring `CODEX_HOME`, Codex `--profile` …") and a Known Risk ("give a false-positive warning … harmless"). The existing trust check behaves the same way, so I rate it a nit and a follow-up, not a code-bug. Severity: nit.
2. **Array continuation line treated as a table header** — `src/cli/commands/doctor.ts:509`. Flagged by 2 lenses (anchored, cold-Claude). A line such as `["a"],` inside a multi-line array inside `[sandbox_workspace_write]` clears the table scope, so a later `network_access = true` is missed. The result is a false-positive warning only. This is accepted under the loose-parser judgment call. Severity: nit.
3. **Inline-table, spaced-header, and quoted-header forms not recognized** — `src/cli/commands/doctor.ts:507-512`. Flagged by cold-Claude. False-positive warning only. The spec's "Config forms recognized" judgment call and Non-Goals cover inline tables. The spaced and quoted headers are the same class. Severity: nit.
4. **Multiline close detection edge cases** — `src/cli/commands/doctor.ts:517-524`. Flagged by anchored. A string ending in extra quotes (`abc""""`) can close early. The failure is a false-positive warning only, and the amendment's Known Risk accepts it. Severity: nit.
5. **Package-script guard regex is narrow** — `tests/cli.test.ts` ("package scripts do not invoke the tsx CLI binary"). Flagged by cold-Claude. It misses forms such as `env X=1 tsx` and `pnpm exec tsx`. AC-6 defines the matched forms exactly as implemented. Severity: nit.
6. **Missing CRLF and multiline-array test cases** — `tests/cli.test.ts`. Flagged by anchored. `trim()` already handles CRLF. Severity: nit.

#### Spec Gaps

None.

### Dismissed Cold Findings

- Dismissed (cold-Claude): the check does not look at the configured sandbox mode and warns even if runs override it — canon always passes `workspace-write` for headless Codex runs (`src/orchestrator/agents/codex.ts`), and the spec makes this a warn-only check by decision.
- Dismissed (cold-Claude): noisy output because the check never emits a pass for users who cannot enable network — it does emit `pass` when the setting is true, and the spec's Judgment Calls fix the severity at `warn`.
- Dismissed (cold-Claude): the doctor gating tests depend on `dist/` being built — the existing doctor end-to-end tests have the same dependency, and the build is part of the required validation (AC-9).
- Dismissed (cold-Claude): the mixed-mode doctor test is not asserted on non-Linux — on those platforms the check must not appear (AC-3), which the unit tests cover.
- Dismissed (cold-Claude): the pre-commit hook may still use the tsx binary — it runs `npm run sync-templates -- --stage`, which now resolves to `node --import tsx`. The unverified-sibling note is resolved by `package.json:22`.

## Final Verdict

- [ ] Approved
- [x] Approved with nits
- [ ] Changes requested
- [ ] Spec gap
