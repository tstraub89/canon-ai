Still on the spec review; checks are done and this is the verdict.

SHAPE_CHECK: no concerns
FINDINGS:
- [nit] AC-4's red-first wording can't hold for every case. On pre-fix code, the `""` and unset cases of both checks already behave as AC-1 to AC-3 describe for status and resolved path, apart from the hard-coded `~/.codex/config.toml` text in the network warning.
  - Only the `CODEX_HOME`-set cases, and the warning-path assertion, can fail first. The plan should say so.
  - `codexConfigPath` doesn't exist pre-fix, so its tests fail only because the symbol is missing.
- [nit] Test isolation is only partly specified. Known Risks covers restoring `CODEX_HOME`, but not `HOME`.
  - The unset and empty cases that use the default argument resolve through `homedir()`. Without a temporary `HOME`, they read the developer's real `~/.codex/config.toml`.
  - `checkCodexProjectTrust` has no direct tests in `tests/cli.test.ts` today, so there is no fixture to copy.
- [nit] The existing spawned-doctor tests at `tests/cli.test.ts:2117` and `:2132` build their env from `...process.env` and override only `HOME`.
  - After the fix, a developer's own `CODEX_HOME` leaks into them.
  - On Linux, the `:2132` test expects a sandbox-network warning. It would fail if `$CODEX_HOME/config.toml` has `network_access = true`.
  - Those envs should set `CODEX_HOME: undefined`.
- [nit] Docs Impact misses a restatement: `.canon/README.md:39` and its mirror `templates/.canon/README.md:39` also tell the operator to edit `~/.codex/config.toml`.
  - `.canon/README.md` is canon-managed (`src/lib/canon-owned.ts:2`), so QA should update the root file and sync the mirror along with the two docs already listed.
OVERALL_SIGNAL: approve