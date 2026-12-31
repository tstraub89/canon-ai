## Summary

- Honor `CODEX_HOME` in `canon doctor` Codex config checks (fixes #209) by resolving the config path through a shared `codexConfigPath()` helper in `src/cli/commands/doctor.ts`.
- Interpolate the resolved `configPath` in `checkCodexSandboxNetwork`'s Linux warning detail instead of hard-coding `~/.codex/config.toml`, and default `checkCodexProjectTrust` to `codexConfigPath()` as well.
- Add regression tests in `tests/cli.test.ts` covering `CODEX_HOME` set, empty, and unset for `codexConfigPath`, `checkCodexProjectTrust`, and `checkCodexSandboxNetwork`, and clear inherited `CODEX_HOME` in the two spawned doctor tests.
- Rebuild `dist/cli/index.js` and update `docs/pipeline-orchestrator.md` (and `templates/docs/pipeline-orchestrator.md`) to describe the `$CODEX_HOME/config.toml` lookup.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test` (2,865 passed, 1 skipped, 0 failed)
- [x] `npm run docs-refs-check`
- [x] `npm run build` (`dist/cli/index.js` rebuilt and clean against `HEAD`)

## Notes

- Explicit `configPath` callers of `checkCodexSandboxNetwork(platform, configPath)` and single-argument callers of `checkCodexProjectTrust(cwd)` remain backward compatible.
- The Linux-only test `doctor mixed provider warns about Codex sandbox network on Linux` (`tests/cli.test.ts:2212`) gained a `delete baseEnv.CODEX_HOME;` line and runs in Linux CI (skipped on macOS).
- Judgment calls not explicitly confirmed during spec review:
  - Treated `CODEX_HOME` as unset only when `undefined` or `""` without calling `.trim()`, matching POSIX env-var path resolution instead of silently redirecting whitespace-only values to `~/.codex/config.toml`.
  - Left the `~/.codex/config.toml` error message in `src/orchestrator/agents/codex.ts:65` untouched to keep this change scoped to `canon doctor`.
