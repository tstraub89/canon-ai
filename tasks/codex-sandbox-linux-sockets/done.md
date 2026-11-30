# Completion Summary: codex-sandbox-linux-sockets — Warn about Codex's Linux sandbox blocking Node subprocess output

> For the human. This is what you need to know.

## What Changed

On Linux, Codex's default workspace-write sandbox blocks Unix-domain sockets unless `network_access = true` is set under `[sandbox_workspace_write]` in `~/.codex/config.toml`. When that happens, any Node subprocess whose output canon captures gets empty output and `EPERM`, and the `tsx` CLI crashes because its IPC server can't open a socket. canon does not change the sandbox it gives Codex. Instead, `canon doctor` now warns on Linux (WSL included) in mixed-provider mode when that setting is missing, and the warning names the fix and says the fix also enables network access. The two template-sync scripts (`sync-templates` and `sync-templates:check`) now run through `node --import tsx` rather than the `tsx` CLI, which avoids the socket entirely. The README, the canon-managed `.canon/README.md` pair, and the pipeline and architecture docs are updated to describe the Linux behavior, the fix, and the exception that the cold-review lens (`codex exec review`) follows your own Codex sandbox settings.

## Files Changed

- `src/cli/commands/doctor.ts` — new Linux-only Codex sandbox network check (`checkCodexSandboxNetwork`) and a small parser for the `network_access` value, registered behind the same Codex-required gate as the project-trust check.
- `tests/cli.test.ts` — unit tests for the pass, warn and platform cases; end-to-end doctor tests for the Claude-mode omission (every platform) and the mixed-mode Linux warning; the structural test that no `package.json` script invokes the `tsx` CLI.
- `tests/sync-canon-templates.test.ts` — the `--check` run and the simulated pre-commit hook now invoke `process.execPath --import tsx`.
- `package.json` — `sync-templates` and `sync-templates:check` use `node --import tsx`. `simple-git-hooks` is unchanged.
- `dist/cli/index.js` — rebuilt CLI bundle (the only file under `dist/` that changed).
- `README.md` — Trust model sandbox bullet (Linux socket failure, config fix, network-access effect, exceptions), plus the install paragraph and `canon doctor` row.
- `.canon/README.md` and `templates/.canon/README.md` — sandbox sentence keeps its original continuation, then adds the Linux note and the cold-review exception. The two files are identical.
- `docs/codebase-map.md` — "Codex sandbox baseline" row names the cold-review exception; the `canon doctor` row lists the new check.
- `docs/architecture.md` — §Validation "Canon-managed template sync" row shows the `node --import tsx` command form.
- `docs/pipeline-orchestrator.md` and `templates/docs/pipeline-orchestrator.md` — §"Provider Selection" claude-mode and invalid-provider sentences also name the Linux sandbox network check. The two files are identical.

## How to Test

1. On a Linux machine with Codex installed, make sure `~/.codex/config.toml` has no `[sandbox_workspace_write]` section with `network_access = true`. In a mixed-mode project, run `canon doctor`. Expected: a warning row for the Codex sandbox network check. The detail explains that canon's Codex runs can't read Node subprocess output, shows the config line to add, and says the setting also enables network access. Doctor still finishes without failing.
2. Add `network_access = true` under `[sandbox_workspace_write]` in that config file and run `canon doctor` again. Expected: the row passes.
3. Run `canon doctor` with `CANON_PROVIDER=claude`. Expected: no Codex sandbox row at all.
4. On a Mac, run `canon doctor` in a mixed-mode project. Expected: no Codex sandbox row.
5. Read the Trust model notes in `README.md` and in `.canon/README.md`. Expected: both explain the Linux behavior and its fix, and both say the Codex code-review lens follows your own Codex settings.
6. Make a change to a canon-managed root file and commit it. Expected: the pre-commit hook still copies the change into its `templates/` mirror and stages it.

## Test Results

Results below come from the handoff's latest validation tables. The full `npm test` run was done at iteration 1. Iteration 2 changed `tests/cli.test.ts` and re-ran only the targeted doctor tests and the sync-template tests, so the full suite has not been re-run since that change.

| Check | Result |
|---|---|
| Lint (`npm run lint`) | Pass |
| Type-check (`npm run type-check`) | Pass |
| Unit tests (`npm test`, full suite) | Pass at iteration 1: 2,470 passed, 0 failed, 1 skipped. The skipped test is the Linux-only mixed-mode doctor leg on non-Linux hosts. Not re-run in full after iteration 2. |
| Targeted re-run (iteration 2) | Pass: the four selected doctor tests (provider gating, Codex sandbox network check); `tests/sync-canon-templates.test.ts`, 20 passed, 0 failed |
| Red-first check for the package-script guard (AC-6) | Recorded: the new structural test failed on the original `sync-templates` script, then passed after the change |
| E2E tests | N/A. canon-ai has no E2E surface (`docs/architecture.md` §Validation). The doctor end-to-end tests run inside `npm test`. |
| Build (`npm run build`) | Pass; only `dist/cli/index.js` changed under `dist/` |
| Template sync (`npm run sync-templates:check`) | Pass: `All canon-managed files in sync` |
| Docs refs (`npm run docs-refs-check`) | Pass: `All refs OK` |
| Source grep for `network_access` / `sandbox_workspace_write` | Pass: only the new check and its parser in `src/cli/commands/doctor.ts` match |
| `git grep` for `node_modules/.bin/tsx` in `tests` and `scripts` | Pass: no matches |
| `git diff --check` | Pass |

## Human Verification Required

None.

Pre-merge checklist (items I could not confirm from this QA pass):

- [ ] Version correct: unversioned at QA. The release step decides the bump.
- [ ] Changelog updated if needed: proposed entry is below. It has not landed in `CHANGELOG.md`.
- [x] PR body current: `tasks/codex-sandbox-linux-sockets/pr-body.md` was written in this QA pass.
- [ ] Final CI/CD checks green: CI has not run on the final head in this session.
- [ ] Final diff matches spec intent: needs your read of the diff.

## Proposed Changelog

Under `### Added`:

- **`canon doctor` warns when Codex's sandbox can't use Unix sockets on Linux.** For mixed-provider projects on Linux (WSL included), doctor now warns if `~/.codex/config.toml` doesn't set `network_access = true` under `[sandbox_workspace_write]`. Without it, Node subprocess output and tools such as the `tsx` CLI fail inside canon's headless Codex runs. The warning names the fix, and the fix also gives those runs network access. Doctor's exit code does not change.

The `sync-templates` script change is contributor-only and is left out of the changelog. The docs updates are wording only.

## Judgment Calls to Confirm

- Config forms recognized: a `[sandbox_workspace_write]` table with `network_access = true`, plus a top-level dotted `sandbox_workspace_write.network_access = true` before any table header. Chosen: a loose hand-rolled parser with no TOML dependency, matching `parseCodexProjectTrust`. Strongest alternative: add a TOML parser and accept every form (inline tables, profiles). Unrecognized forms produce a harmless false-positive warning.
- Missing or unreadable config file: warn. Chosen because Codex's default is network off, so a missing file means sockets are blocked. Strongest alternative: pass, or skip the check.

## Decisions Made

- The doctor warning-row test matches the `!` marker that `printCheck` actually prints, not the `⚠` the spec names. The output showed `!`. This is recorded as a deviation in the handoff.
- The parser returns true only for the literal `true`. The spec left the return type open.
- The Claude-mode doctor test runs on every platform. Only the mixed-mode Linux leg skips off Linux. This is the round-1 AC-4 fix.
- The EPERM socket failure was not reproduced in the implement run's environment, so the handoff reports no sandbox failure. This QA pass did not reproduce it either. The mechanism rests on the executed repro in the spec's Problem section, which I did not re-run here.
- `status.json` was already modified when implement began. Implement preserved it and did not edit it further.
- Changelog placement: the new check is recorded under `### Added` (a new doctor check). The release step may place it differently.

## Open Questions

- Does the Linux `npm test` pass from the implement run count as the unsandboxed run AC-4 requires for its end-to-end leg? The handoff shows that run passed and did not hit the EPERM failure, so I read it as satisfying AC-4. The alternative is to re-run `npm test` outside a default-config Codex sandbox before merge.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| nit | `tests/cli.test.ts`: the `// ── parseCodexProjectTrust ──` section header sits above the two doctor provider-gating tests. The real parser tests start below them. Move the header below the gating tests (review round 2, unresolved in the final round). | untracked |
| nit | Read errors other than a missing file get the same warning text as an absent key. The spec accepts this (review round 1, not changed). | untracked |
| nit | Parser: a `[`-prefixed continuation line inside a multi-line TOML value flips scope and can give a false-positive warning. Accepted under the loose-parser call (review round 2). | untracked |
| nit | No CRLF case in the pass-case tests. `trim()` handles it (review round 2). | untracked |
| scope | `tests/cli.test.ts` spawn-based doctor tests and the fake-binary harness tests still fail inside a default-config Linux Codex sandbox. Out of scope per the spec's Non-Goals. Issue #196. | #196 |
| scope | Handoff blocker: `tasks/codex-sandbox-linux-sockets/status.json` was already modified when implement started. It is pipeline-owned, and no action is needed in this task. | untracked |
| observation | Honor `CODEX_HOME`, Codex `--profile`, and inline-table forms in the network check. Spec Non-Goal; raise separately if adopters hit the false-positive warning. | untracked |
| observation | Implement prompts and handoff guidance could let an implementer mark sandbox failures `Fail – unrelated`. Spec Non-Goal; consider it if sandbox failures recur. | untracked |
| observation | Re-check the EPERM failure under a default-config Codex sandbox. This run did not reproduce it, so the mechanism still rests on the spec author's repro. | untracked |

## Quality Log

- Spec verdict: approved
- Human reroute?: No
- Dropped ACs: 2
- Validation gaps: 1
- Notes: Round 1 found AC-4 and AC-8 partial (a skipped Claude-mode test and a broken README sentence), both fixed in round 2. The full `npm test` was not re-run after iteration 2's test edits.

## Root Cause

- execution: The README sandbox sentence was edited by inserting the Linux and cold-review text before the existing dash continuation, which broke the sentence in `.canon/README.md` and its mirror.
- execution: The Claude-mode doctor test was skipped off Linux along with the mixed-mode test, though AC-4 allows only the Linux leg to skip.

Maintenance: lessons-learned.md plus this task’s fragment have 17 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
