## Summary

- `canon doctor` now warns on Linux (WSL included) when a mixed-provider project's Codex config doesn't set `network_access = true` under `[sandbox_workspace_write]`. Codex's default workspace-write sandbox blocks Unix-domain sockets in that case, so Node subprocess output comes back empty with `EPERM`, and the `tsx` CLI dies on its IPC socket. The warning names the config line and says that the fix also enables network access. It is a warning only, and doctor's exit code is unchanged.
- The check is skipped on macOS and Windows, and it is skipped when Codex isn't a required agent (`CANON_PROVIDER=claude` or an invalid value).
- `sync-templates` and `sync-templates:check` now run as `node --import tsx scripts/sync-canon-templates.mjs`, which avoids the `tsx` CLI's socket. The template-sync test harness calls the script the same way. The pre-commit hook still runs `npm run sync-templates -- --stage`.
- canon still passes no network override to Codex. The sandbox policy stays with the adopter's `~/.codex/config.toml`.
- Docs updated: the README trust-model bullet, the install paragraph and `canon doctor` row, `.canon/README.md` and its template mirror (the cold-review lens is an exception that follows your own Codex settings), `docs/codebase-map.md`, `docs/architecture.md`, and the provider-selection section of `docs/pipeline-orchestrator.md` and its mirror.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

<!--
Anything reviewers should know that isn't obvious from the diff — behavior
changes that don't show up in tests, follow-up tasks already filed, risk
callouts, manual verification steps run. Optional.
-->

- The full `npm test` run passed (2,470 passed, 0 failed, 1 skipped) before the last round of test edits. The last round re-ran the doctor provider-gating and Codex sandbox network tests and the sync-template tests, and both passed. Please run the full suite on the final head.
- The Linux-only mixed-mode doctor test skips on other platforms. The Claude-mode doctor test runs everywhere.
- The socket failure did not reproduce in the environment where this was implemented, so the warning is based on the repro in the issue, not on a failure I saw here. The spawn-based tests still fail inside a default-config Linux Codex sandbox (#196). They are not changed by this PR.
- Judgment calls I made without explicit sign-off:
  - The config parser accepts only the literal `true`, in either a `[sandbox_workspace_write]` table or a top-level dotted key before any table header. I didn't add a TOML dependency, so inline tables and profiles produce a false-positive warning. That warning names the fix, so it's harmless.
  - A missing or unreadable `~/.codex/config.toml` warns. Codex's default is network off, so a missing file means sockets are blocked. I didn't treat it as a pass or skip the check.
