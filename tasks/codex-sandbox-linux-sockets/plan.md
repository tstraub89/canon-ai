# Implementation Plan: codex-sandbox-linux-sockets

> Written by: Claude | Implements: `tasks/codex-sandbox-linux-sockets/spec.md`

## Approach

Add one warn-only doctor check (`checkCodexSandboxNetwork`) with a small loose TOML parser, wire it behind `requiredAgents.has('codex')`, switch the two `sync-templates` scripts and their test harness from the `tsx` CLI to `node --import tsx`, and update the listed doc restatements. canon passes no sandbox override to Codex (Non-Goal; AC-7). Spec review was `approved` with no nits, so there is nothing to fold in.

**Feasibility check** (all found by searching the code this phase):
- **Exists:** `doctorCmd`, `requiredAgents`, `checkCodexProjectTrust`, `parseCodexProjectTrust`, `checkCodexMdDeprecated` (returns `Check | null`), `checkNodeVersion(version = process.version)` in `src/cli/commands/doctor.ts`. `homedir`, `existsSync`, `readFileSync`, `join` are already imported there. `Check` type, `writeExecutable`, `runDistCli` exist in `tests/cli.test.ts`. `tsxBin` is used at `tests/sync-canon-templates.test.ts:23,65,225` only. `git grep node_modules/.bin/tsx -- tests scripts` hits only that test file.
- **Real path:** `doctorCmd` builds `configChecks` with `...(requiredAgents.has('codex') ? [checkCodexProjectTrust(cwd)] : [])`. `requiredAgents` is already the "every provider needs it" set on an invalid provider, so the new gate inherits the skip rules. Doctor's exit code comes from `status === 'fail'` only, so a `warn` can't change it.
- **Callers:** no existing function changes its contract. The new check has one caller (`doctorCmd`). The `package.json` script change is consumed by `simple-git-hooks` (`npm run sync-templates -- --stage`, unchanged) and docs.
- **Tests that can fail:** unit tests inject `platform` and a temp `configPath`, so they reach the check without Linux. The "no `tsx` CLI" test fails on the current `package.json` (`"tsx scripts/…"`), so run it before editing `package.json` for the red run. The e2e mixed test needs `dist/` rebuilt (it runs `dist/cli/index.js`), so build before running it.
- **Predicates:** parser boundaries are empty file, header with trailing comment, `network_access = true # c`, `"true"` (string), `True`/`1` (not accepted), dotted key before vs. after the first header, `[sandbox_workspace_write.other]`, `[sandbox_workspace_write]` appearing twice. Only literal `true` passes.
- **Scope:** every file below is in Affected Files. `dist/cli/index.js` is the only `dist/` file that should change. The existing fixtures containing `sandbox_mode = "workspace-write"` must not trip the parser (`sandbox_mode` is not `network_access`).
- **Async/stateful:** N/A (synchronous, no shared state).

Environment note: if `implement` runs in a default-config Linux Codex sandbox, spawn-based tests (`runDistCli`, AC-4 e2e, `tests/sync-canon-templates.test.ts` spawns) fail with `EPERM`. Record that as a sandbox failure per spec Known Risks, not as a defect, and don't edit tests to dodge it.

## Steps

### Step 1: Red-first structural test for AC-6

Files: `tests/cli.test.ts`

Before touching `package.json`, add a test that reads `package.json` (use `path.join(process.cwd(), 'package.json')` per patterns.md worktree rule) and, for every `scripts` value, asserts no `tsx` CLI invocation. Regex on each value: `/(^|;|&&|\|\||\||\bnpx\s+|\bnpm\s+exec\s+)\s*tsx\b/`. The `test` script (`… --import tsx tests/*.test.ts`) must pass since `tsx` follows `--import`. Run it now and record the red run (two failures: `sync-templates`, `sync-templates:check`) for the handoff. Also add a one-line `git grep`-style check is not needed; AC-6's grep is run manually in Validation.

### Step 2: `package.json` scripts

Files: `package.json`

Set `"sync-templates": "node --import tsx scripts/sync-canon-templates.mjs"` and `"sync-templates:check": "node --import tsx scripts/sync-canon-templates.mjs --check"`. Leave `simple-git-hooks` alone. Re-run the Step 1 test (green) and `npm run sync-templates:check`.

### Step 3: Test harness uses `process.execPath --import tsx`

Files: `tests/sync-canon-templates.test.ts`

- Remove `tsxBin` (line 23). Add `const tsxLoader = pathToFileURL(path.resolve('node_modules/tsx/dist/loader.mjs')).href;` — confirm the real file with `ls node_modules/tsx/dist` first; alternatively `import.meta.resolve('tsx')`. Must be absolute because the pre-commit hook test runs in a temp repo where a bare `tsx` specifier does not resolve.
- `runCheckCli`: `spawnSync(process.execPath, ['--import', tsxLoader, scriptPath, '--check'], { cwd: root, encoding: 'utf8' })`. The temp `root` has no `node_modules`, so the absolute loader is needed here too.
- Hook script line: `` `"${process.execPath}" --import "${tsxLoader}" "${scriptPath}" --stage` ``. Keep the `#!/bin/sh` shape.
- Confirm `git grep -n 'node_modules/.bin/tsx' -- tests scripts` is empty.

### Step 4: Doctor check and parser

Files: `src/cli/commands/doctor.ts`

Add next to `parseCodexProjectTrust` (after `checkCodexProjectTrust`'s helpers is fine):

```ts
/** Loose parse of `sandbox_workspace_write.network_access`; mirrors parseCodexProjectTrust (no TOML dep). */
export function parseCodexSandboxNetworkAccess(tomlContent: string): boolean | null {
    let inTable = false;
    let seenHeader = false;
    for (const line of tomlContent.split('\n')) {
        const trimmed = line.trim();
        if (trimmed.startsWith('[')) {
            seenHeader = true;
            inTable = /^\[sandbox_workspace_write\]\s*(?:#.*)?$/.test(trimmed);
            continue;
        }
        const dotted = !seenHeader && /^sandbox_workspace_write\.network_access\s*=\s*true\s*(?:#.*)?$/.test(trimmed);
        const inside = inTable && /^network_access\s*=\s*true\s*(?:#.*)?$/.test(trimmed);
        if (dotted || inside) return true;
    }
    return false;
}
```

Return a plain boolean (`true` only for a literal `true`); simplify the signature to `boolean`. `[sandbox_workspace_write.other]` and `[projects."/x"]` headers set `inTable = false`; a dotted line after any header is ignored via `seenHeader`. Handle `\r\n` (trim already does).

Then:

```ts
export function checkCodexSandboxNetwork(
    platform: string = process.platform,
    configPath: string = join(homedir(), '.codex', 'config.toml'),
): Check | null {
    if (platform !== 'linux') return null;
    const label = 'codex sandbox network (Linux)';
    let enabled = false;
    try { enabled = parseCodexSandboxNetworkAccess(readFileSync(configPath, 'utf8')); } catch { enabled = false; }
    if (enabled) return { label, status: 'pass', detail: `network_access = true in ${configPath}` };
    return { label, status: 'warn', detail: '…' };
}
```

The warn detail is one string containing: `In canon's headless Codex runs on Linux, Node subprocesses' piped output and Unix sockets (such as the tsx CLI's IPC pipe) fail with EPERM, so validation that spawns them can fail inside implement. Fix: set network_access = true under [sandbox_workspace_write] in ~/.codex/config.toml. That setting also enables network access for those runs.` Make sure the literal substrings `network_access = true`, `[sandbox_workspace_write]`, `EPERM`, and `also enables network access` are present. A missing or unreadable file falls to the same warn (a directory at the path makes `readFileSync` throw).

Wire into `doctorCmd` `configChecks`, directly after the trust check, using the `checkCodexMdDeprecated` null-handling pattern:

```ts
const codexSandboxNetwork = requiredAgents.has('codex') ? checkCodexSandboxNetwork() : null;
…
...(codexSandboxNetwork ? [codexSandboxNetwork] : []),
```

Do not touch `checkCodexProjectTrust` or `checkPlatform`. Do not touch `src/orchestrator/agents/codex.ts` (AC-7).

### Step 5: Unit and e2e tests for the check

Files: `tests/cli.test.ts`

Import the two new exports. Next to the `parseCodexProjectTrust` tests add (table-driven loops per Slow Test Discipline, temp config file via `withTempDir`):
- AC-1 pass rows: `[sandbox_workspace_write]` + `network_access = true`; dotted top-level form; unrelated `[projects."/x"]` tables before and after; `# comment` on header and value lines.
- AC-2 warn rows: absent; `false`; `true` under `[projects."/x"]`; `true` under `[sandbox_workspace_write.other]`; dotted line after a header; `"true"`; missing file; directory at the path. For each, assert detail matches the four substrings.
- AC-3: `darwin` and `win32` return `null` even with a passing config.
- One row using the existing `parseCodexProjectTrust` fixture (`sandbox_mode = "workspace-write"`) expecting a warn, to pin that it isn't misread.

AC-4 e2e (one test, extend nothing else): in the style of the test at ~line 4452, with fake `claude` (`echo "2.1.72 (Claude Code)"`) and `codex` binaries and `HOME: dir`:
- `CANON_PROVIDER=claude` doctor: `assert.doesNotMatch(stdout, /codex sandbox network/)`.
- `process.platform === 'linux'` only (use `{ skip: process.platform !== 'linux' }`, and per patterns.md make skip a failure under `CI`): mixed provider doctor prints `/⚠.*codex sandbox network \(Linux\)/` (check the actual warn glyph in `printCheck`) and `status === 0`. If doctor fails for an unrelated reason in the fixture (e.g. a missing `gh` is only a warn), adjust the fixture, not the assertion. Run `npm run build` first so `dist/` is current.

Prove at least the unit rows red: temporarily make the check always return pass and confirm AC-2 rows fail.

### Step 6: Docs wording

Files: `README.md`, `.canon/README.md`, `templates/.canon/README.md`, `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`, `docs/codebase-map.md`, `docs/architecture.md`

- `README.md:312` (Trust model bullet): add that on Linux, network off also blocks Unix-domain sockets (Node subprocess piped output and the `tsx` CLI fail with `EPERM`); fix is `network_access = true` under `[sandbox_workspace_write]` in `~/.codex/config.toml`, which also enables network access. Keep the `codex exec review` lens and interactive sessions named as exceptions.
- `README.md:193` install paragraph and `README.md:342` doctor row: add "the Linux Codex sandbox network check" next to codex project trust, under the same `CANON_PROVIDER` condition.
- `.canon/README.md:33-35`: edit the root, name the `codex exec review` cold-review lens as following your own Codex sandbox settings, add the Linux `network_access` note. Adopter-scope rule: no canon-ai-only paths. Then `npm run sync-templates` to refresh `templates/.canon/README.md`.
- `docs/pipeline-orchestrator.md:267` and `:269`: the claude-mode sentence ("Codex and its project-trust check are not required") and the invalid-provider sentence ("skips the Codex dependency and trust checks") also name the Linux sandbox network check. Edit the root, then sync the `templates/` mirror.
- `docs/codebase-map.md:187`: note cold review (`codex exec review`) has no sandbox override; `:45` `canon doctor` row lists the Linux sandbox network check (`checkCodexSandboxNetwork`).
- `docs/architecture.md:135`: show `node --import tsx scripts/sync-canon-templates.mjs --check`. Line 16 mentions `tsx` for `scripts/sync-canon-templates.mjs`; it stays true.
- `docs/decisions.md`, `docs/patterns.md`, `src/orchestrator/prompts/helpers.ts`, `docs/BACKLOG.md`, `docs/lessons-learned.md`: no change (spec Decision 3).

### Step 7: Build and validate

Files: `dist/cli/index.js`

`npm run build`; confirm `git status` shows only `dist/cli/index.js` changed under `dist/`.

## Testing Plan

- **Unit**: Steps 1 and 5 (parser/check rows, platform gating, `package.json` structural test).
- **E2E**: AC-4 doctor runs (claude provider: no row; Linux mixed: warn row, exit 0). Inside a default-config Linux Codex sandbox these fail with `EPERM`; record as sandbox failures, verified by an unsandboxed `npm test`.
- **Manual**: Spec Human Test Plan items 1–6.
- **Validation**: `npm run lint`, `npm run type-check`, `npm test`, `npm run build` then `git diff --exit-code -- dist/` after commit, `npm run sync-templates:check`, `npm run docs-refs-check`, `git grep -n -E 'network_access|sandbox_workspace_write' -- src` (only doctor.ts), `git grep -n 'node_modules/.bin/tsx' -- tests scripts` (empty).
- Handoff Changes table must list the `templates/` mirrors (`templates/.canon/README.md`, `templates/docs/pipeline-orchestrator.md`) and `dist/cli/index.js`.

## Rollback Plan

Revert the commit. No data or schema changes; the doctor check is read-only and warn-only. Reverting restores `tsx` CLI script invocations.
