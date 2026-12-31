# Spec: doctor-codex-home — Honor CODEX_HOME in canon doctor Codex config checks

> Written by: author | Review by: spec reviewer
> Status: draft

## Problem

`canon doctor` hard-codes `~/.codex/config.toml` in its global Codex config checks instead of honoring `CODEX_HOME`:

- `checkCodexSandboxNetwork` in `src/cli/commands/doctor.ts:585-600` defaults `configPath` to `join(homedir(), '.codex', 'config.toml')` (line 587) and hard-codes `~/.codex/config.toml` in its Linux warning detail (line 597).
- `checkCodexProjectTrust` in `src/cli/commands/doctor.ts:605-610` hard-codes `const configPath = join(homedir(), '.codex', 'config.toml')` (line 607).

When `CODEX_HOME` is set to a non-empty directory, Codex CLI reads `$CODEX_HOME/config.toml`, not `~/.codex/config.toml`. This causes false passes (trust or `network_access = true` exists in `~/.codex/config.toml` while `$CODEX_HOME/config.toml` lacks it) and false warnings pointing the operator at the wrong file.

**Confirmed mechanism (GitHub issue #209):**
- Runtime behavior confirmed with `codex-cli 0.172.0` (issue #209): `CODEX_HOME=<empty temp dir> codex login status` prints `Not logged in`, while plain `codex login status` in the same shell is logged in.
- Code-level mechanism confirmed directly by reading `src/cli/commands/doctor.ts:585-690`: neither `checkCodexSandboxNetwork` nor `checkCodexProjectTrust` consults `process.env.CODEX_HOME`, and line 597 emits a literal `~/.codex/config.toml` string instead of `${configPath}`.

## Decision

Resolve the Codex config path once via a new exported helper in `src/cli/commands/doctor.ts`:

```ts
export function codexConfigPath(
    env: NodeJS.ProcessEnv = process.env,
    home: string = homedir(),
): string
```

When `env.CODEX_HOME` is a non-empty string, return `join(env.CODEX_HOME, 'config.toml')`; otherwise (when `env.CODEX_HOME` is `undefined` or `""`), return `join(home, '.codex', 'config.toml')`.

Use `codexConfigPath()` as the default `configPath` argument for both:
- `checkCodexSandboxNetwork(platform: string = process.platform, configPath: string = codexConfigPath())` — and interpolate `${configPath}` in its Linux warning detail instead of hard-coding `~/.codex/config.toml`.
- `checkCodexProjectTrust(cwd: string, configPath: string = codexConfigPath())` — preserving all existing trust lookup and warning interpolation (which already uses `${configPath}`).

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Non-empty check on `CODEX_HOME` | Treat `undefined` and `""` as unset; do not `.trim()` whitespace-only values | Call `.trim()` so whitespace-only values fall back to `~/.codex/config.toml` | Matches standard POSIX env-var path resolution (`CODEX_HOME` set vs empty/unset) and avoids silently redirecting an explicit path value. | `Author` |
| Out-of-scope `src/orchestrator/agents/codex.ts:65` error message | Leave `codex.ts:65` untouched in this task | Also update the `~/.codex/config.toml` wording in `src/orchestrator/agents/codex.ts:65` | Issue #209 is scoped to `canon doctor`; keeping the diff in `doctor.ts` minimizes blast radius. | `Author` |

## Non-Goals

- Do not modify `src/orchestrator/agents/codex.ts` (including the existing `~/.codex/config.toml` mention at line 65).
- Do not change project-local `.codex/hooks.json` checking (`checkCodexGuardHook`).
- Do not change how canon invokes `codex` or alter `CODEX_HOME` in child process environments.
- Do not update `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`, `README.md`, or `docs/decisions.md` in the implement phase (noted under Docs Impact for QA).

## Acceptance Criteria

- [ ] AC-1: `codexConfigPath(env = process.env, home = homedir())` is exported from `src/cli/commands/doctor.ts` and returns `join(env.CODEX_HOME, 'config.toml')` when `env.CODEX_HOME` is a non-empty string, and `join(home, '.codex', 'config.toml')` when `env.CODEX_HOME` is `""` or `undefined`.
- [ ] AC-2: `checkCodexProjectTrust(cwd, configPath = codexConfigPath())` reads from `codexConfigPath()` by default and includes that resolved `configPath` in its missing, unreadable, explicit non-trusted, and not-listed warning details.
- [ ] AC-3: `checkCodexSandboxNetwork(platform = process.platform, configPath = codexConfigPath())` reads from `codexConfigPath()` by default and interpolates `${configPath}` (with no literal `~/.codex/config.toml` remaining in `checkCodexSandboxNetwork`) in both its pass detail and its Linux warning detail.
- [ ] AC-4: Red-first regression tests in `tests/cli.test.ts` cover `CODEX_HOME` set (non-empty), empty (`""`), and unset (`undefined`) for `codexConfigPath`, `checkCodexProjectTrust`, and `checkCodexSandboxNetwork` (checking both check status and that the resolved path appears in the warning detail), failing on pre-fix code and passing after the fix.
- [ ] AC-5: `npm run build`, `npm run lint`, `npm run type-check`, `npm test`, and `npm run docs-refs-check` all pass, and `dist/cli/index.js` matches the rebuilt output (`git diff --exit-code -- dist/` is clean after rebuilding).

## Design

### Affected Files

| File | Change |
|---|---|
| `src/cli/commands/doctor.ts` | Add exported `codexConfigPath`, use it as default `configPath` in `checkCodexSandboxNetwork` and `checkCodexProjectTrust`, and replace the hard-coded `~/.codex/config.toml` in `checkCodexSandboxNetwork`'s warning detail with `${configPath}`. |
| `tests/cli.test.ts` | Add red-first unit tests covering `CODEX_HOME` set, empty, and unset for `codexConfigPath`, `checkCodexProjectTrust`, and `checkCodexSandboxNetwork`. |
| `dist/cli/index.js` | Rebuilt CLI bundle emitted by `npm run build`. |

### Interaction Dependencies

- `runDoctor` in `src/cli/commands/doctor.ts` calls `checkCodexSandboxNetwork()` (line 1045) and `checkCodexProjectTrust(cwd)` (line 1047) with no explicit `configPath`, so both automatically pick up `codexConfigPath()`.
- Existing callers/tests passing an explicit `configPath` to `checkCodexSandboxNetwork(platform, configPath)` in `tests/cli.test.ts` continue to work unchanged.
- `checkCodexProjectTrust`'s new optional second parameter `configPath = codexConfigPath()` is backward compatible with existing single-argument callers.

### Data Model Changes

None.

## Validation Required

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run build`
- [x] `npm run docs-refs-check`

N/A categories: End-to-end tests (no UI/E2E surface), prerender/sitemap/feed (no static-site surface), migration runner (no `status.json` schema change).

## Docs Impact

- `docs/pipeline-orchestrator.md` (and its mirror `templates/docs/pipeline-orchestrator.md`) line 72 mentions `~/.codex/config.toml` for `canon doctor`'s Linux sandbox network check.
- `README.md` line 353 mentions `~/.codex/config.toml` in the Linux sandbox network guidance.

## Known Risks

- Tests mutating `process.env.CODEX_HOME` must restore the original value (including deleting the key if it was originally `undefined`) in a `finally` block so parallel or subsequent tests in `tests/cli.test.ts` are not polluted.
- `checkCodexProjectTrust` resolves symlinks via `realpathSync` for workspace and project paths, not `configPath`; passing a temp directory path as `CODEX_HOME` works directly because `readFileSync` and `existsSync` accept it.

## Human Test Plan

1. Point `CODEX_HOME` at an empty temporary directory and run `canon doctor`.
2. Confirm the Codex project trust check reports the config file inside that temporary directory as missing (rather than checking the default home location).
3. Clear or unset `CODEX_HOME` and run `canon doctor` again; confirm it inspects the default home location instead.
4. Expected: `canon doctor` checks and names whichever Codex config directory is active.

---

## Spec Quality Checklist

> Author: complete this before marking spec done. Fix anything unchecked.

- [x] Every AC states exactly how to verify it (not just "it works")
- [x] Affected Files uses exactly one `### Affected Files` heading under `## Design` and at most one per `## Amendment…` section (a behavior-only amendment needs none), with one file per row: comma-join extra paths for the same change in the first column, put notes in the Change column, and never put a second backticked token in a first-column note (directory entries ending in `/` are fine). Marking the spec done enforces this format, and canon re-checks it before planning and implementation. Each row has a specific change description.
- [x] Plan steps (fast tier) reference actual function/file names from the codebase (N/A — full tier S task)
- [x] If this spec replaces existing behavior: frame it as one replacement ("replace X with Y; X must not exist after") and add a structural/grep AC when practical; use paired add/remove bullets only when true replacement framing doesn't fit
- [x] Non-Goals rules out the most tempting scope expansions; back load-bearing exclusions with a positive scope-bound or grep AC, not prose "NOT" alone
- [x] Symbols named in ACs actually exist in the codebase (grep-verify before marking spec done)
- [x] Known Risks covers failure modes for the trickiest ACs
- [x] Human Test Plan uses product language only (no code, no file names)
- [x] Validation Required has at least one entry marked `- [x]` (not `- [ ]`). `- [ ]` is a placeholder; the spec author flips required checks to `- [x]` before marking spec done, deletes any placeholder that does not apply, and records the N/A reason in the spec. The orchestrator's code_review pre-flight blocks if no `[x]` items are present.
- [x] (Bug/flake fixes; N/A for features/refactors) *Problem* states the confirmed mechanism and how it was confirmed, with evidence matching the mechanism class (runtime-dependent mechanisms need executed confirmation), not merely a plausible cause; *Acceptance Criteria* includes a red-first regression-test AC or an explicit environment-bound and faithful-repro-impractical escape with a deterministic alternative
- [x] (Refactors; N/A for features/bug fixes) *Problem* records the correctness audit of each behavior declared preserved, with one outcome each (correct as-is, fixed deliberately (with its own AC), split into a separate task, or kept as a named quirk) stated before any "preserve" AC
- [x] *Judgment Calls* lists every judgment call the spec makes, each with its strongest alternative and a Decided by value (`Human` or `Author`), or says `None — <reason>`
