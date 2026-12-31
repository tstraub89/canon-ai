# Implementation Plan: doctor-codex-home

> Written by: author | Implements: `tasks/doctor-codex-home/spec.md`

## Approach

Add a single exported path resolver `codexConfigPath(env = process.env, home = homedir())` in `src/cli/commands/doctor.ts` and pass it as the default `configPath` parameter to both `checkCodexSandboxNetwork` and `checkCodexProjectTrust`. Replace the hard-coded `~/.codex/config.toml` literal in `checkCodexSandboxNetwork`'s Linux warning detail with `${configPath}`.

This follows the spec and leaves `runDoctor`'s existing zero-extra-arg call sites (`checkCodexSandboxNetwork()` and `checkCodexProjectTrust(cwd)`) unchanged, while allowing unit tests to exercise `CODEX_HOME` directly via both `codexConfigPath(env, home)` and the default-arg paths of the two check functions.

### Feasibility Check

- **Exists:** `src/cli/commands/doctor.ts` exports `checkCodexSandboxNetwork` (lines 585–599) and `checkCodexProjectTrust` (lines 605–716), and imports `homedir` from `os` and `join` from `path`. `tests/cli.test.ts` already imports `checkCodexSandboxNetwork` (line 57) and defines `withTempDir`, `writeExecutable`, and `runDistCli`. `dist/cli/index.js` is built by `npm run build`.
- **Real path:** `runDoctor` in `src/cli/commands/doctor.ts` calls `checkCodexSandboxNetwork()` (line 1045) and `checkCodexProjectTrust(cwd)` (line 1047) with no explicit `configPath`. With the new default parameters, both resolve `configPath` via `codexConfigPath()`. `checkCodexProjectTrust` already interpolates `${configPath}` in its missing (line 612), unreadable (line 622), explicit non-trusted (line 649), and not-listed (line 711) warning details. `checkCodexSandboxNetwork` already interpolates `${configPath}` in its pass detail (line 592) and only hard-codes `~/.codex/config.toml` in its Linux warning detail (line 597).
- **Callers:** `git grep` across the repo shows no other production callers of `checkCodexSandboxNetwork` or `checkCodexProjectTrust` outside `src/cli/commands/doctor.ts`. Existing test callers in `tests/cli.test.ts` pass explicit `configPath` arguments to `checkCodexSandboxNetwork(platform, configPath)` (lines 2058, 2086, 2088, 2092, 2104) and remain compatible.
- **Tests that can fail:**
  - `codexConfigPath` tests fail before the helper exists (import/missing export).
  - `checkCodexProjectTrust` and `checkCodexSandboxNetwork` tests with `CODEX_HOME` set to a temp directory fail on pre-fix code: pre-fix checks read `HOME/.codex/config.toml` instead of `CODEX_HOME/config.toml`, producing the wrong status and/or warning path (and `checkCodexSandboxNetwork` emits literal `~/.codex/config.toml` instead of `${configPath}`).
  - Empty (`""`) and unset (`undefined`) fallback cases pin the non-empty check and confirm fallback to `join(home, '.codex', 'config.toml')` using an isolated temp `HOME` (rather than the developer's real config).
- **Predicates:** `env.CODEX_HOME` check is strictly `env.CODEX_HOME ? join(env.CODEX_HOME, 'config.toml') : join(home, '.codex', 'config.toml')` (equivalently `env.CODEX_HOME !== undefined && env.CODEX_HOME !== ''`).
  - `undefined` → `join(home, '.codex', 'config.toml')`
  - `""` → `join(home, '.codex', 'config.toml')`
  - Non-empty string (e.g. `/tmp/codex-home`) → `join('/tmp/codex-home', 'config.toml')`
  - Whitespace-only string → NOT trimmed (per spec Judgment Call), treated as non-empty and passed directly to `join`.
- **Scope:** Only files listed in the spec's `Affected Files` change: `src/cli/commands/doctor.ts`, `tests/cli.test.ts`, and `dist/cli/index.js`. Docs updates (including `.canon/README.md` / `templates/.canon/README.md` noted in spec review) are deferred to QA Docs Impact and recorded in `tasks/doctor-codex-home/notes.md`.
- **Async/stateful:** N/A (synchronous path resolution and file reads; tests restore mutated `process.env.CODEX_HOME` and `process.env.HOME` in `finally` blocks).

### Spec Review Nits Incorporated

1. **Specific red-first reporting (AC-4):** In the handoff validation notes, distinguish that `codexConfigPath` tests fail before the helper exists, while the `CODEX_HOME`-set tests and the `checkCodexSandboxNetwork` warning-path assertion expose the actual behavior bug on pre-fix code (empty/unset cases already fall back to the default path).
2. **Isolate both `CODEX_HOME` and `HOME` in tests:** Use a temporary `HOME` directory whenever testing empty/unset `CODEX_HOME` fallback so tests never read the developer's real `~/.codex/config.toml`. Restore both `HOME` and `CODEX_HOME` in a `finally` block (deleting the key when its original value was `undefined`).
3. **Existing spawned doctor tests (`tests/cli.test.ts:2117`, `:2132`):** Build `baseEnv` as a copy of `process.env` with `CODEX_HOME` deleted (`delete baseEnv.CODEX_HOME`) rather than relying on the developer's inherited `CODEX_HOME`. (Using `delete` avoids passing a literal `"undefined"` string in child environments.)
4. **Docs Impact note (`.canon/README.md` and `templates/.canon/README.md` line 39):** Deferred out of implement per spec Non-Goals and Affected Files; logged in `tasks/doctor-codex-home/notes.md` with a `[plan]` prefix for QA.

## Steps

### Step 1: Add `codexConfigPath` and update doctor checks

Files: `src/cli/commands/doctor.ts`

1. Just above `checkCodexSandboxNetwork` (around line 585), add and export:

```ts
export function codexConfigPath(
    env: NodeJS.ProcessEnv = process.env,
    home: string = homedir(),
): string {
    return env.CODEX_HOME
        ? join(env.CODEX_HOME, 'config.toml')
        : join(home, '.codex', 'config.toml');
}
```

   Do not call `.trim()` on `env.CODEX_HOME`.

2. Update `checkCodexSandboxNetwork`:
   - Change the default parameter from `configPath: string = join(homedir(), '.codex', 'config.toml')` to `configPath: string = codexConfigPath()`.
   - In the Linux warning `detail` (line 597), replace `in ~/.codex/config.toml.` with ``in ${configPath}.`` (converting the string literal to a template literal). Leave the rest of the wording unchanged and confirm no literal `~/.codex/config.toml` remains inside `checkCodexSandboxNetwork`.
   - Pass detail already uses `${configPath}`.

3. Update `checkCodexProjectTrust`:
   - Change the signature from `export function checkCodexProjectTrust(cwd: string): Check` to `export function checkCodexProjectTrust(cwd: string, configPath: string = codexConfigPath()): Check`.
   - Remove the inner `const configPath = join(homedir(), '.codex', 'config.toml');` line (line 607).
   - Keep all existing trust parsing and warning detail lines unchanged (missing, unreadable, explicit non-trusted, and not-listed already interpolate `${configPath}`).

### Step 2: Add red-first unit tests and harden existing spawned doctor tests

Files: `tests/cli.test.ts`

1. Import `codexConfigPath` and `checkCodexProjectTrust` alongside `checkCodexSandboxNetwork` from `'../src/cli/commands/doctor.js'` (around line 57).

2. Add a small local helper (or inline `try`/`finally`) to temporarily override `HOME` and `CODEX_HOME` safely:
   - Save `prevHome = process.env.HOME` and `prevCodexHome = process.env.CODEX_HOME`.
   - Assign `process.env.HOME = homeDir`.
   - If `codexHome === undefined`, `delete process.env.CODEX_HOME`; otherwise `process.env.CODEX_HOME = codexHome`.
   - In `finally`, restore both keys (using `delete` when the saved value was `undefined`).

3. Add tests covering:
   - **`codexConfigPath`:**
     - `CODEX_HOME` set (non-empty) → `join(codexHome, 'config.toml')`.
     - `CODEX_HOME` empty (`""`) → `join(homeDir, '.codex', 'config.toml')`.
     - `CODEX_HOME` unset (`undefined`) → `join(homeDir, '.codex', 'config.toml')`.
   - **`checkCodexSandboxNetwork` (default `configPath` via `CODEX_HOME`):**
     - `CODEX_HOME` set to a temp dir whose `config.toml` sets `[sandbox_workspace_write]\nnetwork_access = true`, while `HOME/.codex/config.toml` is missing → `checkCodexSandboxNetwork('linux')` returns `status: 'pass'` and `detail` includes `${codexHome}/config.toml`.
     - `CODEX_HOME` set to a temp dir whose `config.toml` is missing/false, while `HOME/.codex/config.toml` has `network_access = true` → `checkCodexSandboxNetwork('linux')` returns `status: 'warn'`, `detail` includes `${join(codexHome, 'config.toml')}`, and `detail` does **not** include `~/.codex/config.toml`.
     - `CODEX_HOME` set to `""` and `undefined` (separately) with temp `HOME` containing `config.toml` missing → returns `status: 'warn'` and `detail` includes `join(homeDir, '.codex', 'config.toml')` (not `~/.codex/config.toml`).
   - **`checkCodexProjectTrust` (default `configPath` via `CODEX_HOME`):**
     - Use a temp `projectDir` (or `dir`) as `cwd` (no need to rely on the real repo's trust state).
     - `CODEX_HOME` set to a temp dir whose `config.toml` trusts `projectDir`, while `HOME/.codex/config.toml` is missing → `checkCodexProjectTrust(projectDir)` returns `status: 'pass'`.
     - `CODEX_HOME` set to a temp dir whose `config.toml` is missing, while `HOME/.codex/config.toml` trusts `projectDir` → returns `status: 'warn'` and `detail` includes `join(codexHome, 'config.toml')`.
     - `CODEX_HOME` set to `""` and `undefined` (separately) with temp `HOME` where `.codex/config.toml` is missing → returns `status: 'warn'` and `detail` includes `join(homeDir, '.codex', 'config.toml')`.
     - Also verify explicit non-trusted, unreadable (e.g., `config.toml` is a directory), and not-listed warning details include the resolved `configPath` (via `CODEX_HOME` or explicit `configPath`).

4. In the existing two spawned doctor tests at `tests/cli.test.ts:2117` (`doctor provider gating hides Codex sandbox check in Claude mode on every platform`) and `:2132` (`doctor mixed provider warns about Codex sandbox network on Linux`):
   - Delete `CODEX_HOME` from `baseEnv` before spawning `runDistCli(['doctor'], ...)`:

```ts
const baseEnv: NodeJS.ProcessEnv = { ...process.env, HOME: homeDir, PATH: `${binDir}:${process.env.PATH ?? ''}` };
delete baseEnv.CODEX_HOME;
```

   (Per spec-review nit; prevents a developer's `CODEX_HOME` from changing the spawned test result.)

### Step 3: Rebuild `dist/` and run validation

Files: `dist/cli/index.js`

Run:

```bash
npm run build && npm run type-check && npm run lint && npm test && npm run docs-refs-check
```

Confirm `git diff --exit-code -- dist/` is clean after rebuilding (if `dist/cli/index.js` changed, leave the rebuilt file in the diff to be committed with the task).

Note for implementer: if verifying red-first before editing `doctor.ts`, run the new `tests/cli.test.ts` cases against pre-fix `doctor.ts` and record clearly in `handoff.md` which failures come from the missing `codexConfigPath` export vs. the behavior failures (`CODEX_HOME`-set checks and `${configPath}` in the Linux warning detail).

## Testing Plan

- **Unit:** `tests/cli.test.ts` covering `codexConfigPath`, `checkCodexSandboxNetwork`, and `checkCodexProjectTrust` with `CODEX_HOME` set, empty (`""`), and unset (`undefined`), with both `HOME` and `CODEX_HOME` isolated and restored; plus `delete baseEnv.CODEX_HOME` in the two existing spawned `doctor` tests.
- **E2E:** N/A (CLI unit/spawned tests cover the behavior).
- **Manual:** Per spec Human Test Plan: run `canon doctor` with `CODEX_HOME` pointing at an empty temp dir and confirm project trust names that temp dir's config file as missing; unset `CODEX_HOME` and confirm it inspects the default home location.

## Rollback Plan

Revert the commit touching `src/cli/commands/doctor.ts`, `tests/cli.test.ts`, and `dist/cli/index.js`. No data model or state migration is involved.
