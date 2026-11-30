# Spec: codex-sandbox-linux-sockets — Warn about Codex's Linux sandbox blocking Node subprocess output

> Written by: Claude | Review by: spec reviewer
> Status: draft

## Problem

GitHub issue #196. In mixed mode, canon runs headless Codex with `--sandbox workspace-write` (fresh) or `-c sandbox_mode="workspace-write"` (resumed). Both are built in `runCodex` in `src/orchestrator/agents/codex.ts`. On Linux, Codex's workspace-write sandbox blocks Unix-domain sockets while `sandbox_workspace_write.network_access` is false, and false is Codex's default. Two things break as a result:

1. Node's `child_process` builds a child's piped stdio from Unix socket pairs, so any `spawn` / `spawnSync` that captures output gets empty stdout and `EPERM`, even for `node -e "console.log(1)"`. canon-ai's fake-binary harness tests (`tests/agent-backend.test.ts`, `tests/agent-prompt-argv.test.ts`, `tests/blast-radius.test.ts`) fail this way on clean `main`. So does any adopter validation that spawns Node subprocesses and reads their output.
2. The `tsx` CLI opens an IPC server on a Unix socket under the temp directory (`/tmp/tsx-<uid>/<pid>.pipe`). It dies with `EPERM`, so `npm run sync-templates:check` fails. Running the same script as `node --import tsx scripts/sync-canon-templates.mjs --check` opens no socket and passes. `tests/sync-canon-templates.test.ts` also spawns the `tsx` CLI directly (`tsxBin`, used by `runCheckCli` and by the simulated pre-commit hook in the "pre-commit hook stages templates changes" test), so it copies the invocation this task replaces.

**Mechanism, confirmed by executed repro.** Inside `codex sandbox -c 'sandbox_mode="workspace-write"' -c 'sandbox_workspace_write.network_access=<v>'`, with codex-cli 0.172.0, Node 24.22.3, on Linux:

| `network_access` | `spawnSync(process.execPath, ['-e','console.log(1)'])` stdout / error | `tsx scripts/sync-canon-templates.mjs --check` | `node --import tsx scripts/sync-canon-templates.mjs --check` |
|---|---|---|---|
| false | `""` / `EPERM` | crashes | `All canon-managed files in sync` |
| true | `"1\n"` / none | `All canon-managed files in sync` | `All canon-managed files in sync` |

The repro was run in the spec author's session; the issue comment records the same table for `net.createServer().listen('/tmp/…')`. The mechanism depends on the environment (Linux plus the Codex sandbox plus the config value). A faithful red-first regression test inside canon's own suite is impractical, because the suite does not run under the Codex sandbox and cannot assume `codex` is installed. The deterministic alternatives are:
- unit tests of the new doctor check over injected platform and config-file contents (AC-1 to AC-4);
- a structural assertion that no `package.json` script invokes the `tsx` CLI (AC-6);
- the documented manual repro above (Human Test Plan).

Separately, `.canon/README.md` says mixed-mode headless Codex runs use the workspace-write sandbox without naming the cold-review lens as an exception, and so does its `templates/` mirror. The cold-review lens is `runColdCodexReview`: `codex exec review` with no sandbox override, so it follows the operator's own Codex config. The root README's Trust model bullet already names it. `docs/codebase-map.md`'s "Codex sandbox baseline" row has the same omission.

**Amendment: multiline-string false pass, confirmed by executed trace.** `parseCodexSandboxNetworkAccess` in `src/cli/commands/doctor.ts` scans `config.toml` one line at a time and keeps no state for multiline strings. Two inputs were run through it on the task branch (`node --import tsx`, head `849c8f3`). Both return `true`, though neither enables network access in TOML:

- `developer_instructions = '''` / `[sandbox_workspace_write]` / `network_access = true` / `'''`. Line 2 starts with `[`, so the parser enters the table. Line 3 then matches the in-table `network_access = true` pattern.
- `developer_instructions = """` / `sandbox_workspace_write.network_access = true` / `"""`. No line starts with `[`, so no header has been seen. Line 2 matches the top-level dotted pattern.

The mechanism is deterministic: these inputs take the same path on every run. AC-10's warn tests over these inputs fail on the current parser and form the red-first regression test.

## Decision

Document the Linux behavior and warn about it in `canon doctor`. canon does not change the sandbox it hands Codex.

1. **`canon doctor` warns on Linux when Codex's sandbox network access is off.** A new check runs only when:
   - Node reports the platform as `linux` (which includes WSL), and
   - Codex is a required agent: the same `requiredAgents.has('codex')` gate as `checkCodexProjectTrust`, so `CANON_PROVIDER=claude` and invalid provider values skip it.

   It reads `~/.codex/config.toml`, the same path `checkCodexProjectTrust` reads.
   - It **passes** when `network_access = true` is set for `sandbox_workspace_write`.
   - Otherwise it **warns**, in all of these cases: the key is absent, false, or any other value; the file is missing; or the file can't be read. The warning detail says three things:
     - In canon's headless Codex runs, Node subprocesses' piped output and Unix sockets (such as the `tsx` CLI's IPC pipe) fail with `EPERM`, so validation that spawns them can fail inside `implement`.
     - The fix is `network_access = true` under `[sandbox_workspace_write]` in `~/.codex/config.toml`.
     - That setting also gives those runs network access.

   On any other platform the check does not appear. It is a warning, never a failure: doctor's exit code is unchanged by it.
2. **`sync-templates` and `sync-templates:check` run through `node --import tsx`** instead of the `tsx` CLI. The script arguments are unchanged.
3. **Wording.** The restatements listed under Affected Files change: the user-facing sandbox descriptions state the Linux consequence and its fix and name the cold-review lens exception, the doctor-contents lists name the new check, and the sync-templates command restatements (including the test harness) show the new form. Restatements deliberately left as they are, because they stay true and are not exhaustive lists of doctor checks or sandbox effects:
   - `docs/decisions.md` (the two "workspace-write sandbox baseline" sentences in §"Validation runs inside agent phases (supersedes orchestrator-run `runtime_validation`)"): they record who owns the sandbox flags, which this task does not change.
   - `docs/patterns.md` §"Every agent invocation path must carry each request flag": its argv-builder list is about request flags; cold review carries no sandbox flag by design.
   - `src/orchestrator/prompts/helpers.ts` (the sandbox blocks `.git` writes): write confinement, not network; implement prompts are a Non-Goal.
   - `docs/BACKLOG.md` and `docs/lessons-learned.md`: operator-maintained and telemetry files.

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Fix strategy | Document the behavior and warn in doctor; canon passes no network override | canon passes `-c sandbox_workspace_write.network_access=true` on its headless Codex runs, so the suite just works | `docs/decisions.md` §"Validation runs inside agent phases (supersedes orchestrator-run `runtime_validation`)" leaves personal Codex defaults to the adopter's `~/.codex/config.toml`. Turning network on for every adopter widens the sandbox, which is a policy change and not a bug fix | `Human` |
| Warning severity | `warn` | `fail` on Linux, since canon-ai's own suite always breaks there without the setting | A Linux adopter whose validation spawns no Node subprocesses is unaffected by the default. A fail would push every such adopter to widen network access for no gain | `Human` |
| Scripts switched | Both `sync-templates` and `sync-templates:check` | Only `sync-templates:check`, the one the issue names | The pre-commit hook runs `sync-templates -- --stage` and hits the same `tsx` IPC socket. Keeping the two invocations the same avoids a second fix later | `Human` |
| WSL | Treated as Linux (the check runs) | Skip WSL | WSL reports `process.platform === 'linux'`, and Codex uses its Linux sandbox there | `Human` |
| Config forms recognized | A `[sandbox_workspace_write]` table with `network_access = true`, and a top-level dotted `sandbox_workspace_write.network_access = true` | Add a TOML parser dependency and accept every TOML form (inline tables, profiles) | `parseCodexProjectTrust` already sets the precedent of a loose hand-rolled parser with no TOML dependency. An unrecognized form gives a false-positive warning, which is harmless and has a documented fix | `Author` |
| Missing or unreadable config file | `warn` | Pass, or skip the check | Codex's default is network off, so a missing file means the sockets are blocked. Read errors already warn in the trust check | `Author` |

## Non-Goals

- canon passing any `network_access` / `sandbox_workspace_write` override to Codex. AC-7 checks this.
- Rewriting the fake-binary harness tests to be sandbox-safe. Under the setting they pass, and without it every piped Node subprocess fails, not just these tests.
- Honoring `CODEX_HOME`, Codex `--profile` / `profile = …`, or inline-table forms. The existing trust check doesn't honor them either. A file can be raised separately.
- Changing implement-phase prompts or handoff guidance (for example, letting the handoff mark sandbox failures `Fail – unrelated`).
- Changing `checkCodexProjectTrust` or `checkPlatform` behavior.
- Making canon-ai's own spawn-based tests (the fake-binary harnesses, the `runDistCli` doctor end-to-end tests in `tests/cli.test.ts`) pass inside a default-config Linux Codex sandbox.
- Changing the `test` script or the CI workflow. Both already use `node --import tsx`.

## Acceptance Criteria

- [ ] AC-1: Unit tests (`tests/cli.test.ts`) call the new check with the platform `linux` and a config file whose `[sandbox_workspace_write]` table sets `network_access = true`. The check returns `pass`. The same holds for the top-level dotted form `sandbox_workspace_write.network_access = true`, and for a file that also contains unrelated tables (for example `[projects."/x"]` with `trust_level`) before and after the setting, plus a trailing `#` comment on both the header line and the value line.
- [ ] AC-2: With the platform `linux`, the check returns `warn` for each of these:
  - no `sandbox_workspace_write` setting;
  - `network_access = false`;
  - `network_access = true` under a different table (for example `[projects."/x"]` or `[sandbox_workspace_write.other]`);
  - the dotted line `sandbox_workspace_write.network_access = true` appearing after any table header (for example under `[projects."/x"]`, where TOML reads it as a key of that table);
  - a non-boolean value such as `network_access = "true"`;
  - a missing config file;
  - an unreadable config file, which may be simulated with a directory at the config path.

  Each warn detail contains `network_access = true`, `[sandbox_workspace_write]`, `EPERM`, and a statement that the setting also enables network access. Tests assert those substrings.
- [ ] AC-3: With the platform `darwin` or `win32`, the check produces no doctor row, whatever the config contents. Tests cover both platforms.
- [ ] AC-4: The check is wired into `doctorCmd`'s config checks behind `requiredAgents.has('codex')`. An end-to-end doctor test with `CANON_PROVIDER=claude` prints no row for the new check on any platform. On Linux, a mixed-provider end-to-end doctor test with a `HOME` lacking the setting prints the warning row, and doctor still exits 0 when nothing else fails. The Linux-only part may be skipped on other platforms, and the handoff records it as such. These end-to-end tests spawn the built CLI and read its piped output, so inside a default-config Linux Codex sandbox they fail for the reason in Problem; the implementer records that failure with that reason (not as a code defect, and without editing the test to dodge it), and the AC is verified by an unsandboxed run of `npm test` (the operator's, or a Codex sandbox with `network_access = true`).
- [ ] AC-5: `package.json` scripts `sync-templates` and `sync-templates:check` are `node --import tsx scripts/sync-canon-templates.mjs` and `node --import tsx scripts/sync-canon-templates.mjs --check` respectively. `npm run sync-templates:check` passes. `tests/sync-canon-templates.test.ts` runs the script the same way the scripts now do: its `--check` runs and its simulated pre-commit hook invoke `process.execPath` with `--import tsx` instead of the `tsx` CLI binary, and the "pre-commit hook stages templates changes" test passes. `simple-git-hooks` (`npm run sync-templates -- --stage`) is unchanged.
- [ ] AC-6: A unit test reads `package.json` and asserts that no script value invokes the `tsx` CLI: `tsx` as a command word at the start of the value or after `;`, `&&`, `||`, `|`, `npx` or `npm exec`, while `--import tsx` stays allowed (the `test` script must pass). It fails on the pre-change `package.json`, and the handoff records the red run. `git grep -n 'node_modules/.bin/tsx' -- tests scripts` returns nothing.
- [ ] AC-7: `git grep -n -E 'network_access|sandbox_workspace_write' -- src` matches only the new doctor check and its parser. No Codex argv builder in `src/orchestrator/agents/codex.ts` changes, and the existing argv-pinning tests pass unchanged.
- [ ] AC-8: Wording restatements, checked by reading each line listed in Affected Files:
  - `README.md` Trust model sandbox bullet: states that on Linux, network off also blocks Unix-domain sockets (so Node subprocess output and tools such as the `tsx` CLI fail with `EPERM`); gives the `~/.codex/config.toml` fix; says the fix also enables network access; and still names the `codex exec review` lens and interactive sessions as exceptions.
  - `README.md` install paragraph and `canon doctor` command-table row: both list the new Linux check alongside codex project trust, under the same provider condition.
  - `.canon/README.md` and `templates/.canon/README.md`: the sandbox sentence names the `codex exec review` cold-review lens as an exception that follows your own Codex sandbox settings, and adds the Linux `network_access` note. The two files are identical afterwards (`npm run sync-templates:check`).
  - `docs/codebase-map.md`: the "Codex sandbox baseline" row notes that cold review (`codex exec review`) has no sandbox override, and the `canon doctor` row lists the Linux sandbox network check.
  - `docs/architecture.md` §Validation "Canon-managed template sync" row shows `node --import tsx scripts/sync-canon-templates.mjs --check`.
  - `docs/pipeline-orchestrator.md` and `templates/docs/pipeline-orchestrator.md` §"Provider Selection": the claude-mode sentence ("Codex and its project-trust check are not required") and the invalid-provider sentence ("skips the Codex dependency and trust checks") also name the Linux sandbox network check. The two files are identical afterwards.
- [ ] AC-9: `npm run build` leaves the committed `dist/cli/index.js` matching a fresh build. No other `dist/` file changes.

## Design

### Affected Files

| File | Change |
|---|---|
| `src/cli/commands/doctor.ts` | Add the exported Linux sandbox-network check and a small exported parser for the `sandbox_workspace_write.network_access` value, and register the check in `doctorCmd`'s config checks behind `requiredAgents.has('codex')` |
| `tests/cli.test.ts` | Unit tests for AC-1 to AC-3, end-to-end doctor tests for AC-4, and the `package.json` structural test for AC-6 |
| `tests/sync-canon-templates.test.ts` | Replace the `tsx` CLI binary (`tsxBin`) with `process.execPath --import tsx` in `runCheckCli` and the simulated pre-commit hook |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | §"Provider Selection" claude-mode and invalid-provider sentences name the new check; the root is edited and the mirror synced |
| `package.json` | `sync-templates` and `sync-templates:check` run via `node --import tsx` |
| `dist/cli/index.js` | Rebuilt bundle for the doctor change |
| `README.md` | Trust model sandbox bullet (Linux sockets plus the config fix), install-paragraph doctor list, and `canon doctor` command-table row |
| `.canon/README.md`, `templates/.canon/README.md` | Sandbox sentence names the cold-review lens exception and adds the Linux `network_access` note; the root is edited and the mirror synced |
| `docs/codebase-map.md` | "Codex sandbox baseline" row names the cold-review exception; the `canon doctor` row lists the new check |
| `docs/architecture.md` | §Validation "Canon-managed template sync" row shows the new command form |

### Implementation Notes (non-binding; owned by plan/implement)

- Follow the default-parameter injection style of `checkNodeVersion` / `checkClaudeVersion`. For example, `checkCodexSandboxNetwork(platform = process.platform, configPath = join(homedir(), '.codex', 'config.toml')): Check | null`, which returns `null` off Linux, as `checkCodexMdDeprecated` does.
- The parser can mirror `parseCodexProjectTrust`: track the current `[...]` header, treat only the exact `[sandbox_workspace_write]` header as the table, accept the dotted key only before any header, and strip trailing `#` comments.
- The suggested label is `codex sandbox network (Linux)`.
- `--import tsx` resolves `tsx` from the working directory. The simulated pre-commit hook runs in a temporary repo, so pass the loader by absolute path or file URL (for example resolved from this repo's `node_modules`) rather than the bare specifier there.
- A mixed-provider end-to-end doctor run needs fake `claude` (version at or above the doctor floor) and `codex` binaries on `PATH`; copy the `writeExecutable` fixtures of the existing provider doctor tests in `tests/cli.test.ts`.

### Interaction Dependencies

- The `checkCodexProjectTrust` warning already fires when `~/.codex/config.toml` is missing, so on Linux a missing file now gives two warnings. That's acceptable: they name different fixes.
- The `parseCodexProjectTrust` fixtures in `tests/cli.test.ts` already contain `sandbox_mode = "workspace-write"`; the new parser must not be confused by it.
- The pre-commit hook (`simple-git-hooks` in `package.json`) runs `npm run sync-templates -- --stage`.

### Data Model Changes

None.

## Validation Required

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test` — the full suite. Inside a Codex sandbox without `network_access`, the fake-binary harness tests fail for the reason in Problem. Record any such failure with that reason rather than editing tests.
- [x] `npm run build` — then `git diff --exit-code -- dist/` must be clean after the commit
- [x] `npm run sync-templates:check`
- [x] `npm run docs-refs-check`

E2E: N/A. canon-ai has no end-to-end surface (`docs/architecture.md` §Validation).

## Docs Impact

- `docs/codebase-map.md` and `docs/architecture.md` are edited (see Affected Files).
- `docs/pipeline-orchestrator.md` §"Provider Selection" is edited (see Affected Files). Its §"`canon doctor`" paragraph describes doctor generically and does not need a change; QA should confirm.
- `docs/decisions.md`: no change. The approach follows §"Validation runs inside agent phases (supersedes orchestrator-run `runtime_validation`)", and its sandbox-baseline sentences stay true (see Decision 3).

## Known Risks

- **The loose parser misreads valid TOML.** Inline tables (`sandbox_workspace_write = { network_access = true }`), profiles, and `CODEX_HOME` are not recognized and give a false-positive warning. The warning names the exact fix, so it's harmless. A false *pass* is the worse failure: for example, `network_access = true` under another table being credited. AC-2 pins those negative cases.
- **Codex changes its config key or sandbox behavior.** The warning would then be stale. It names the key exactly, and the README points to Codex's config.
- **Recommending network access widens the sandbox.** The warning and the README both say so, so the adopter makes an informed choice.
- **The implementer's own sandbox breaks this task's tests.** If `implement` runs in a default-config Linux Codex sandbox, the new AC-4 end-to-end tests and the existing spawn-based tests in `tests/cli.test.ts` (an Affected File) fail for the reason in Problem. The implement prompt reserves `Fail – unrelated` for files outside Affected Files, so the handoff must instead record these as sandbox failures with the Problem's reason; AC-4 names the unsandboxed run that verifies them.
- **AC-4's Linux end-to-end leg skips on macOS CI or dev machines.** The unit tests in AC-1 to AC-3 inject the platform, so the logic is verified everywhere. CI runs on Linux.

## Human Test Plan

1. On a Linux machine with Codex installed and no `[sandbox_workspace_write]` section in your Codex config, run `canon doctor` in a mixed-mode project. Expected: a warning row explaining that canon's Codex runs can't read Node subprocess output, with the config line to add. Doctor still finishes without failing.
2. Add `network_access = true` under `[sandbox_workspace_write]` in your Codex config and run `canon doctor` again. Expected: the row passes.
3. Run `canon doctor` with the provider set to `claude`. Expected: no Codex sandbox row at all.
4. On a Mac, run `canon doctor`. Expected: no Codex sandbox row.
5. Read canon's trust-model notes in the README and the pipeline README that canon installs into projects. Expected: both explain the Linux behavior and its fix, and both say the Codex code-review lens follows your own Codex settings.
6. Make a change to a canon-managed file and commit. Expected: the commit hook still copies the change into its mirror and stages it.

---

## Spec Quality Checklist

- [x] Every AC states exactly how to verify it (not just "it works")
- [x] Affected Files uses exactly one `### Affected Files` heading under `## Design`, one file per row; each row has a specific change description
- [x] Plan steps (fast tier) reference actual function/file names from the codebase — N/A, full tier
- [x] If this spec replaces existing behavior: framed as one replacement (the `tsx` CLI is replaced by `node --import tsx`, with structural AC-6)
- [x] Non-Goals rules out the most tempting scope expansions; the network-override exclusion is backed by grep AC-7
- [x] Symbols named in ACs actually exist in the codebase (`doctorCmd`, `requiredAgents`, `checkCodexProjectTrust`, `parseCodexProjectTrust`, `runCodex`, `runColdCodexReview`, `checkNodeVersion`, `checkClaudeVersion`, `checkCodexMdDeprecated`)
- [x] Known Risks covers failure modes for the trickiest ACs
- [x] Human Test Plan uses product language only
- [x] Validation Required has at least one entry marked `- [x]`
- [x] (Bug/flake fixes) *Problem* states the confirmed mechanism with executed confirmation; the environment-bound escape with deterministic alternatives is named
- [x] (Refactors) N/A
- [x] *Judgment Calls* lists every judgment call with its strongest alternative and Decided by

## Amendment

PR review found a false pass. The sandbox-network parser matches line by line, so text inside a TOML multiline string counts as real config. This valid config makes doctor pass while network access stays off:

```toml
developer_instructions = '''
[sandbox_workspace_write]
network_access = true
'''
```

TOML treats those lines as string contents. A false pass is the failure Known Risks names as worse, so the parser must ignore the contents of multiline strings.

- [ ] AC-10: The sandbox-network parser ignores every line inside a TOML multiline literal string (`'''`) or multiline basic string (`"""`), whether the string opens on a key line (`key = '''`) or after other text, until the matching closing delimiter. Unit tests in `tests/cli.test.ts` check that the check returns `warn`, with the AC-2 detail substrings, in each of these cases:
  - a `'''` string containing `[sandbox_workspace_write]` followed by `network_access = true`;
  - the same inside a `"""` string;
  - a multiline string containing the dotted line `sandbox_workspace_write.network_access = true`, with no header anywhere before it.
- [ ] AC-11: Real settings that appear after a multiline string has closed are still recognized. Unit tests check that the check returns `pass` in each of these cases:
  - a closed `'''` multiline value followed by a real `[sandbox_workspace_write]` table with `network_access = true`;
  - a single-line triple-quoted value such as `x = """abc"""` or `x = '''abc'''` (which opens and closes on one line) followed by the real table.

  The AC-1 and AC-2 cases still give the same results.
- [ ] AC-12: The `codex project trust` parser (`parseCodexProjectTrust`) is unchanged; its existing tests pass unmodified. Its own multiline-string blind spot is out of scope, like the rest of that check (see Non-Goals).

### Affected Files

| File | Change |
|---|---|
| `src/cli/commands/doctor.ts` | `parseCodexSandboxNetworkAccess` skips lines inside multiline strings (`'''` and `"""`) |
| `tests/cli.test.ts` | Unit tests for AC-10 and AC-11 |
| `dist/cli/index.js` | Rebuilt bundle |

Known risk for this amendment: the parser only needs to track multiline strings well enough to rule out false passes; it does not need to handle every TOML escape edge (for example an escaped `\"""` inside a basic string). If it misjudges where a string ends, it can produce a false-positive warning, which is harmless.
