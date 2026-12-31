# Spec Review: doctor-codex-home

> Reviewer: spec reviewer | Spec: `tasks/doctor-codex-home/spec.md`

## Shape Check

No concerns. The spec targets the current mismatch between Codex's configured home and the two doctor checks; the stated code-level mechanism matches `src/cli/commands/doctor.ts`.

## Feasibility Check

- [x] Affected files exist and contain what the spec assumes
- [x] Proposed patterns are consistent with existing conventions
- [x] No conflicts with existing functionality

## Issues Found

### Correctness Issues

None.

### Missing Edge Cases

- [nit] AC-4's test collection can fail against pre-fix code, but the empty and unset cases for the existing checks already use the default path and generally have the expected status. Make the red-first report specific: the `CODEX_HOME`-set cases and network-warning path assertion expose the behavior change; `codexConfigPath` tests fail before the helper exists.
- [nit] Isolate both `CODEX_HOME` and `HOME` in tests. Empty and unset `CODEX_HOME` intentionally fall back through `homedir()`, so tests should use a temporary `HOME` rather than read the developer's real config. Restore `CODEX_HOME` after mutation, including its originally-undefined state.
- [nit] Existing spawned doctor tests at `tests/cli.test.ts:2117` and `:2132` inherit `...process.env` and only override `HOME`. Set `CODEX_HOME: undefined` in those child environments so a developer's configured Codex home cannot change their results; this matters especially for the Linux warning expectation.

### Type Safety / Interface Gaps

None.

### Docs Impact

- [nit] Add `.canon/README.md` and `templates/.canon/README.md` to the docs update sweep. They also tell operators to edit `~/.codex/config.toml` at line 39, and `.canon/README.md` is canon-managed. Update the authoritative root file and regenerate its mirror.

## Verdict

- [ ] **Approved** — spec is implementable as written
- [x] **Approved with nits** — implementable, with observations for the plan phase
- [ ] **Changes requested** — spec must be revised before plan phase
