# QA Summary: doctor-codex-home

> Honor `CODEX_HOME` in `canon doctor` Codex config checks (`tasks/doctor-codex-home/spec.md`, GitHub issue `#209`).

## What Changed

- Added exported helper `codexConfigPath(env = process.env, home = homedir())` in `src/cli/commands/doctor.ts`, returning `join(env.CODEX_HOME, 'config.toml')` when `env.CODEX_HOME` is non-empty and `join(home, '.codex', 'config.toml')` when `env.CODEX_HOME` is `undefined` or `""` (no `.trim()`).
- Updated `checkCodexSandboxNetwork(platform = process.platform, configPath = codexConfigPath())` in `src/cli/commands/doctor.ts` to default to `codexConfigPath()` and interpolate `${configPath}` in its Linux warning detail instead of a hard-coded `~/.codex/config.toml`.
- Updated `checkCodexProjectTrust(cwd, configPath = codexConfigPath())` in `src/cli/commands/doctor.ts` to default to `codexConfigPath()`, preserving its existing `${configPath}` interpolation in missing, unreadable, explicit non-trusted, and not-listed warnings.
- Added regression tests in `tests/cli.test.ts` covering `CODEX_HOME` set, empty (`""`), and unset (`undefined`) for `codexConfigPath`, `checkCodexProjectTrust`, and `checkCodexSandboxNetwork` (verifying both check status and resolved config path in warning details), and updated the two spawned doctor tests to clear inherited `CODEX_HOME`.
- Rebuilt `dist/cli/index.js` so the committed CLI bundle matches `src/cli/commands/doctor.ts`.
- Docs freshness (QA): updated `docs/pipeline-orchestrator.md` (and synced `templates/docs/pipeline-orchestrator.md`) so the `canon doctor` Linux sandbox network check description names `$CODEX_HOME/config.toml` with the `~/.codex/config.toml` fallback.

## Files Changed

- `src/cli/commands/doctor.ts` — add `codexConfigPath`, default both Codex config checks to it, and interpolate `${configPath}` in `checkCodexSandboxNetwork`.
- `tests/cli.test.ts` — add `CODEX_HOME` set/empty/unset regression coverage and clear inherited `CODEX_HOME` in spawned doctor tests.
- `dist/cli/index.js` — rebuilt CLI bundle.
- `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` — QA docs-freshness update for `canon doctor`'s Codex config path.
- `tasks/doctor-codex-home/handoff.md` — implementation and iteration 2 evidence.

## How to Test

1. Point `CODEX_HOME` at an empty temporary directory and run `canon doctor`.
2. Confirm the Codex project trust check reports the config file inside that temporary directory as missing (rather than checking the default home location).
3. Clear or unset `CODEX_HOME` and run `canon doctor` again; confirm it inspects the default home location instead.
4. Expected: `canon doctor` checks and names whichever Codex config directory is active.

## Test Results

| Check | Result | Notes |
|---|---|---|
| `npm run build` | Pass | Rebuilt `dist/cli/index.js`; repeat build is byte-identical. |
| `npm run lint` | Pass | No diagnostics. |
| `npm run type-check` | Pass | Exited 0. |
| `npm test` | Pass | Round 1 anchored lens full-suite run: 2,865 passed, 1 skipped, 0 failed in 2m30s (no code changed in Iteration 2); Round 2 verified `npx tsx --test tests/cli.test.ts` (249 passed, 1 skipped, 0 failed). |
| `npm run docs-refs-check` | Pass | `All refs OK`. |
| `git diff --exit-code -- dist/` | Pass | Clean against committed `HEAD` after rebuilding. |
| `npm run sync-templates:check` | Pass | Verified after QA docs-freshness edit to `docs/pipeline-orchestrator.md`. |
| Pre-fix behavioral regression | Pass (red observed) | Isolated three failures against `6ffa445876f9a7976c5ef16d0a1ac45fee88bb52`: sandbox status, Linux warning path, and project trust status. |
| Post-fix behavioral regression | Pass | Same three assertions passed against current `src/cli/commands/doctor.ts`. |

## Human Verification Required

None.

## Judgment Calls to Confirm

- **Non-empty check on `CODEX_HOME`**: Chosen — treat `undefined` and `""` as unset; do not `.trim()` whitespace-only values. Strongest alternative — call `.trim()` so whitespace-only values fall back to `~/.codex/config.toml`.
- **Out-of-scope `src/orchestrator/agents/codex.ts:65` error message**: Chosen — leave `src/orchestrator/agents/codex.ts:65` untouched in this task. Strongest alternative — also update the `~/.codex/config.toml` wording in `src/orchestrator/agents/codex.ts:65`.

## Decisions Made

- Used one exported helper `codexConfigPath(env = process.env, home = homedir())` as the default `configPath` for both `checkCodexSandboxNetwork` and `checkCodexProjectTrust`, keeping existing explicit-argument callers backward compatible.
- Kept `docs/pipeline-orchestrator.md` (and its derived mirror `templates/docs/pipeline-orchestrator.md`) accurate during QA docs freshness without editing `README.md`, `.canon/README.md`, or `src/orchestrator/agents/codex.ts`.

## Open Questions

None.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| scope | Update `README.md:353`, `.canon/README.md:39`, and `templates/.canon/README.md:39` to mention `$CODEX_HOME/config.toml` with the `~/.codex/config.toml` fallback (outside QA docs-freshness list and spec Affected Files). | post-ship |
| scope | Update the `~/.codex/config.toml` error message wording in `src/orchestrator/agents/codex.ts:65` (excluded by spec Non-Goals). | untracked |
| scope | `docs/decisions.md:336` mentions `~/.codex/config.toml` for personal Codex defaults (general guidance, excluded by spec Non-Goals). | untracked |
| observation | Iteration 1 `npm test` hung after printing test cases inside the Codex sandbox, while the full suite passed outside it. | #196 |
| risk | `tests/cli.test.ts:2212` (`doctor mixed provider warns about Codex sandbox network on Linux`, skipped on macOS) adds `delete baseEnv.CODEX_HOME;` at line 2220 and was not marked as CI-only-verified in `tasks/doctor-codex-home/handoff.md`. | untracked |
| nit | `tasks/doctor-codex-home/handoff.md:193` — Iteration 2's `Red-First Evidence` row summarizes the three pre-fix behavioral failures in prose rather than pasting verbatim assertion output, references deleted temporary file [tests/doctor-codex-home-red.tmp.test.ts](tests/doctor-codex-home-red.tmp.test.ts), and omits `checkCodexProjectTrust`'s pre-fix warning-path assertion. | untracked |
| nit | `tasks/doctor-codex-home/handoff.md:199` — Iteration 2's `Test integrity` row omits explicit mention of the two modified spawned doctor tests (`tests/cli.test.ts:2204`, `tests/cli.test.ts:2220`). | untracked |
| nit | `tasks/doctor-codex-home/handoff.md:122` — Baseline `## Ready for Review` checkboxes (lines 122–124) remain unchecked after Iteration 2 updated AC-4, AC-5, and `npm test` to Met/Pass. | untracked |
| nit | `tasks/doctor-codex-home/handoff.md:204` — Iteration 2 `### Blockers` attributes all deferred restatements to `tasks/doctor-codex-home/spec.md` §Non-Goals, whereas `.canon/README.md` and `templates/.canon/README.md` are deferred by §Affected Files scope rather than named verbatim in §Non-Goals. | untracked |
| nit | `src/cli/commands/doctor.ts:478` — Pre-existing JSDoc comment on `parseCodexProjectTrust` still mentions `~/.codex/config.toml` (non-runtime, outside AC-3). | untracked |
| nit | `src/cli/commands/doctor.ts:706` — Pre-existing ancestor-untrusted warning branch in `checkCodexProjectTrust` does not include `${configPath}` (outside the four warning branches named in AC-2). | untracked |
| nit | `tests/cli.test.ts:2070` — Writes to `path.join(homeDir, '.codex', 'config.toml')` instead of reusing `defaultPath` defined at `tests/cli.test.ts:2054`. | untracked |

## Proposed Changelog

### Fixed

- **`canon doctor` honors `CODEX_HOME` for Codex config checks.** When `CODEX_HOME` is set, the Codex project trust and Linux sandbox network checks inspect `$CODEX_HOME/config.toml` and name that path in their output instead of hard-coding `~/.codex/config.toml`. When `CODEX_HOME` is unset or empty, they continue to check `~/.codex/config.toml`.

## Quality Log
- Spec verdict: approved_with_nits
- Human reroute?: No
- Dropped ACs: 0
- Validation gaps: 0
- Notes: Round 1 requested handoff-only updates (npm test Pass from anchored lens, restatement sweep hits, isolated pre-fix behavioral red-first evidence); Round 2 approved with nits.

## Root Cause
- execution: Iteration 1 recorded `npm test` as `Fail – unrelated` despite the full suite passing outside the Codex sandbox, leaving AC-5 partial.
- execution: Iteration 1 restatement sweep omitted two active `~/.codex/config.toml` hits (`templates/.canon/README.md:39` and `docs/decisions.md:336`) outside Affected Files.
- execution: Iteration 1 red-first evidence captured only a missing-export ESM instantiation error instead of isolated pre-fix behavioral failures for both doctor checks.

Maintenance: lessons-learned.md plus this task’s fragment have 17 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
