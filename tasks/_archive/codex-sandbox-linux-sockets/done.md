# Completion Summary: codex-sandbox-linux-sockets — Warn about Codex's Linux sandbox blocking Node subprocess output

> For the human. This is what you need to know.

## What Changed

On Linux, Codex's default workspace-write sandbox blocks Unix-domain sockets unless `network_access = true` is set under `[sandbox_workspace_write]` in `~/.codex/config.toml`. When that happens, any Node subprocess whose output canon captures gets empty output and `EPERM`, and the `tsx` CLI crashes because its IPC server can't open a socket. canon does not change the sandbox it gives Codex. Instead, `canon doctor` now warns on Linux (WSL included) in mixed-provider mode when that setting is missing, and the warning names the fix and says the fix also enables network access. The two template-sync scripts (`sync-templates` and `sync-templates:check`) now run through `node --import tsx` rather than the `tsx` CLI, which avoids the socket. The README, the canon-managed `.canon/README.md` pair, and the pipeline and architecture docs describe the Linux behavior, the fix, and the exception that the cold-review lens (`codex exec review`) follows your own Codex sandbox settings.

PR review then found a false pass. The first parser read text inside a TOML multiline string as active config, so a `network_access = true` inside a `'''` or `"""` string made doctor pass. The amendment (AC-10 and AC-11) fixed that through a human reroute, and the current parser tracks multiline-string state.

**One defect is still open. Decide before merge.** This QA pass probed the current parser on the task branch. A multiline string that closes with extra quotes (`foo""""`) closes early, so the text after it is read as settings. A valid config with network access off then passes:

```toml
developer_instructions = """
foo""""
[sandbox_workspace_write]
network_access = true
"""
```

The probe returns `true` for this input, and `'''` gives the same result. The control with no extra quote returns `false`. The final code review called this a nit with a false-positive-only failure. That is wrong: it is a false pass, the failure AC-10 exists to prevent. The amendment's Known Risk makes the same wrong claim. No test covers this case. Details are in Follow-ups and Open Questions.

## Files Changed

- `src/cli/commands/doctor.ts` — the Linux-only Codex sandbox network check (`checkCodexSandboxNetwork`), the `network_access` parser (`parseCodexSandboxNetworkAccess`, with multiline-string tracking), and its registration behind the same Codex-required gate as the project-trust check.
- `tests/cli.test.ts` — unit tests for the pass, warn, platform, and multiline-string cases; end-to-end doctor tests for the Claude-mode omission (every platform) and the mixed-mode Linux warning; the structural test that no `package.json` script invokes the `tsx` CLI.
- `tests/sync-canon-templates.test.ts` — the `--check` run and the simulated pre-commit hook invoke `process.execPath --import tsx`.
- `package.json` — `sync-templates` and `sync-templates:check` use `node --import tsx`. `simple-git-hooks` is unchanged.
- `dist/cli/index.js` — rebuilt CLI bundle (the only file under `dist/` that changed).
- `README.md` — Trust model sandbox bullet (Linux socket failure, config fix, network-access effect, exceptions), plus the install paragraph and `canon doctor` row.
- `.canon/README.md` and `templates/.canon/README.md` — the sandbox sentence keeps its original continuation, then adds the Linux note and the cold-review exception. The two files are identical.
- `docs/codebase-map.md` — the "Codex sandbox baseline" row names the cold-review exception; the `canon doctor` row lists the new check.
- `docs/architecture.md` — §Validation "Canon-managed template sync" row shows the `node --import tsx` command form.
- `docs/pipeline-orchestrator.md` and `templates/docs/pipeline-orchestrator.md` — §"Provider Selection" claude-mode and invalid-provider sentences also name the Linux sandbox network check. The two files are identical.

## How to Test

1. On a Linux machine with Codex installed, make sure `~/.codex/config.toml` has no `[sandbox_workspace_write]` section with `network_access = true`. In a mixed-mode project, run `canon doctor`. Expected: a warning row for the Codex sandbox network check. The detail explains that canon's Codex runs can't read Node subprocess output, shows the config line to add, and says the setting also enables network access. Doctor still finishes without failing.
2. Add `network_access = true` under `[sandbox_workspace_write]` in that config file and run `canon doctor` again. Expected: the row passes.
3. Run `canon doctor` with `CANON_PROVIDER=claude`. Expected: no Codex sandbox row at all.
4. On a Mac, run `canon doctor` in a mixed-mode project. Expected: no Codex sandbox row.
5. Read the Trust model notes in `README.md` and in `.canon/README.md`. Expected: both explain the Linux behavior and its fix, and both say the Codex code-review lens follows your own Codex settings.
6. Make a change to a canon-managed root file and commit it. Expected: the pre-commit hook still copies the change into its `templates/` mirror and stages it.
7. Regression check for the open defect: put the config from the box above in `~/.codex/config.toml` and run `canon doctor` in a mixed-mode project on Linux. Expected once fixed: the warning row. Today it shows the pass row.

## Test Results

The rows marked "handoff" come from the implement handoff's latest Validation Outcomes table, on the final head. QA did not re-run them. The last row is the one check QA ran in this pass.

| Check | Result |
|---|---|
| Lint (`npm run lint`) | Pass (handoff) |
| Type-check (`npm run type-check`) | Pass (handoff) |
| Unit tests (`npm test`, full suite) | Pass (handoff, final head): 2,472 passed, 0 failed, 1 skipped. The handoff does not name the skipped test. The Linux-only mixed-mode doctor leg runs on Linux, so it is not the skip. A candidate is the conditional skip at `tests/run-task-safety-staging.test.ts:1240` (`.git/` not writable). That is inferred, not confirmed. |
| Targeted doctor and CLI tests (`node --test --import ./tests/md-loader-register.mjs --import tsx tests/cli.test.ts`) | Pass (handoff): 236 passed, 0 failed |
| Red-first, AC-6 (package-script guard) | Recorded in the handoff: failed on the original `sync-templates` script, then passed |
| Red-first, AC-10 (multiline-string false pass) | Recorded in the handoff: failed on the pre-amendment parser (`pass` / `true`), then passed |
| E2E tests | N/A. canon-ai has no E2E surface (`docs/architecture.md` §Validation). The doctor end-to-end tests run inside `npm test`. |
| Build (`npm run build`) | Pass (handoff); only `dist/cli/index.js` changed under `dist/` |
| Template sync (`npm run sync-templates:check`) | Pass (handoff): `All canon-managed files in sync` |
| Docs refs (`npm run docs-refs-check`) | Pass (handoff): `All refs OK` |
| `git grep -n -E 'network_access\|sandbox_workspace_write' -- src` | Pass (handoff): only `src/cli/commands/doctor.ts` matches |
| `git grep -n 'node_modules/.bin/tsx' -- tests scripts` | Pass (handoff): no matches |
| `git diff --check` | Pass (handoff) |
| QA probe of the parser (this pass, `node --import tsx`) | **Fail.** The early-close config above returns `true` with network access off, in both `"""` and `'''` forms. The control returns `false`. No test covers this input. |

## Human Verification Required

None.

Pre-merge checklist (items I could not confirm from this QA pass):

- [ ] Version correct: unversioned at QA. The release step decides the bump.
- [ ] Changelog updated if needed: proposed entry is below. It has not landed in `CHANGELOG.md`.
- [x] PR body current: `tasks/codex-sandbox-linux-sockets/pr-body.md` was rewritten in this QA pass. It notes the open defect.
- [ ] Final CI/CD checks green: CI has not run on the final head in this session.
- [ ] Final diff matches spec intent: not until the early-close defect is fixed or accepted (see Open Questions).

## Proposed Changelog

Under `### Added`:

- **`canon doctor` warns when Codex's sandbox can't use Unix sockets on Linux.** For mixed-provider projects on Linux (WSL included), doctor now warns if `~/.codex/config.toml` doesn't set `network_access = true` under `[sandbox_workspace_write]`. Without it, Node subprocess output and tools such as the `tsx` CLI fail inside canon's headless Codex runs. The warning names the fix, and the fix also gives those runs network access. Doctor's exit code does not change.

The `sync-templates` script change is contributor-only and is left out of the changelog. The docs updates are wording only, so they are left out too. This entry assumes the early-close defect is fixed before the release; if it ships as is, the entry claims more than the code does.

## Judgment Calls to Confirm

- Config forms recognized: a `[sandbox_workspace_write]` table with `network_access = true`, plus a top-level dotted `sandbox_workspace_write.network_access = true` before any table header. Chosen: a loose hand-rolled parser with no TOML dependency, matching `parseCodexProjectTrust`. Strongest alternative: add a TOML parser and accept every form (inline tables, profiles). Unrecognized forms produce a harmless false-positive warning. The multiline-string case is a false pass when the string closes early (see Open Questions), so the "harmless" part of this call does not cover that case.
- Missing or unreadable config file: warn. Chosen because Codex's default is network off, so a missing file means sockets are blocked. Strongest alternative: pass, or skip the check.

## Decisions Made

- The doctor warning-row test matches the `!` marker that `printCheck` actually prints, not the `⚠` the spec names. The output showed `!`. This is recorded as a deviation in the handoff.
- The parser returns true only for the literal `true`. The spec left the return type open.
- The Claude-mode doctor test runs on every platform. Only the mixed-mode Linux leg skips off Linux. This is the round-1 AC-4 fix.
- The false pass from PR review was handled as a human amendment (AC-10 and AC-11) and a reroute, not as a new task. The reroute plan is in `tasks/codex-sandbox-linux-sockets/plan.md` §"Reroute Plan".
- The EPERM socket failure was not reproduced in the implement run's environment, so the handoff reports no sandbox failure. QA did not re-run the repro either. The mechanism rests on the executed repro in the spec's Problem section, which QA did not re-run.
- `status.json` was already modified when implement began. Implement preserved it and did not edit it further.
- Changelog placement: the new check is recorded under `### Added` (a new doctor check). The release step may place it differently.

## Open Questions

- Fix the early-close false pass before merge, or ship and track it? Recommendation: fix before merge. The probe input is in What Changed, and the parser change is small: a run of three or more quotes should close at its last three, because TOML allows up to two extra quotes as content. A regression test for both forms would belong with AC-10. This is a decision for you because it changes the amendment's Known Risk and the merge gate.
- Does the implement run's full `npm test` on Linux (passing, with no EPERM) count as the unsandboxed run AC-4 requires for its end-to-end leg? The handoff shows that run passed and did not hit the EPERM failure, so I read it as satisfying AC-4. The alternative is to re-run `npm test` outside a default-config Codex sandbox before merge.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| correctness | `src/cli/commands/doctor.ts:517-524` (`findTomlMultilineClose`): a closing delimiter followed by extra quotes (`foo""""`) closes the string early, so later lines in the real string are read as settings. Probe on the task branch: the `"""` and `'''` configs in What Changed return `true` with network access off. The spec's Amendment Known Risk says a misjudged close is harmless, and that is wrong. Final-round nit 4 in `tasks/codex-sandbox-linux-sockets/review.md`, reclassified here. Needs a regression test in the AC-10 style and a fix. | untracked |
| scope | Spec Non-Goal: `tests/cli.test.ts`'s spawn-based doctor tests and the fake-binary harness tests fail inside a default-config Linux Codex sandbox (EPERM on piped Node output). Not fixed here. | #196 |
| scope | Handoff Blocker `[pipeline]`: `tasks/codex-sandbox-linux-sockets/status.json` and the other task artifacts carry orchestrator and review state changes. The implementer did not rewrite them. They are pipeline-owned. | untracked |
| nit | `src/cli/commands/doctor.ts:562-568`: `checkCodexSandboxNetwork` always reads `~/.codex/config.toml` and ignores `CODEX_HOME`. A Linux user with a `CODEX_HOME` config that enables the setting gets a false warning. Cold-Codex P2 in `tasks/codex-sandbox-linux-sockets/review-cold-codex.md`, labelled nit by the final review. The spec Non-Goal covers it, and the existing trust check behaves the same way. | untracked |
| nit | `src/cli/commands/doctor.ts:507-510`: a `[`-prefixed line inside a multi-line TOML value (for example `["a"],`) clears the table scope, so a later `network_access = true` is missed. Warning only; accepted under the loose-parser call. Final-round nit 2. | untracked |
| nit | `src/cli/commands/doctor.ts:498-512`: inline tables, spaced headers (`[ sandbox_workspace_write ]`) and quoted headers are not recognized. Warning only. Final-round nit 3. | untracked |
| nit | `tests/cli.test.ts`: no test for CRLF input or a multi-line array in the pass and warn cases. `trim()` handles CRLF. Final-round nit 6; also review-prior-1 round 2. | untracked |
| nit | `tests/cli.test.ts:1930`: the `// ── parseCodexProjectTrust ──` section header sits above the doctor provider-gating tests (the mixed-mode test starts at line 1947). Move it below them. Still present; review-prior-1 round 2. | untracked |
| nit | `src/cli/commands/doctor.ts:562-571`: a read error other than a missing file gets the same warning text as an absent key. The spec accepts this. Still present; review-prior-1 round 1. | untracked |
| nit | `tests/cli.test.ts`, test "package scripts do not invoke the tsx CLI binary": the regex misses forms such as `env X=1 tsx` and `pnpm exec tsx`. AC-6 defines the matched forms exactly as implemented. Final-round nit 5. | untracked |
| observation | Re-check the EPERM failure under a default-config Codex sandbox. The implement run here did not reproduce it, so the mechanism still rests on the spec author's repro. | untracked |
| observation | If adopters hit the false-positive warning, honor `CODEX_HOME`, Codex `--profile`, and inline-table forms, or switch to a real TOML parser. Spec Non-Goal today. | untracked |
| observation | Implement prompts and handoff guidance could let an implementer mark sandbox failures `Fail – unrelated`. Spec Non-Goal; consider it if sandbox failures recur. | untracked |

## Quality Log
- Spec verdict: approved
- Human reroute?: Yes
- Dropped ACs: 2
- Validation gaps: 0
- Notes: Pre-reroute review found AC-4 and AC-8 partial, both fixed in round 2. PR review found the multiline-string false pass, handled as a human reroute with AC-10/AC-11. Final-head `npm test` is recorded as passing in the handoff. QA found an early-close false pass that no test covers.

## Root Cause

- execution: the README sandbox sentence was edited by inserting the Linux and cold-review text before the existing dash continuation, which broke the sentence in `.canon/README.md` and its mirror (pre-reroute code review).
- execution: the Claude-mode doctor test was skipped off Linux along with the mixed-mode test, though AC-4 allows only the Linux leg to skip (pre-reroute code review).
- spec-gap: the spec's parser guidance and AC-2 did not cover TOML multiline strings, so the first parser credited `network_access = true` written inside a `'''` or `"""` string (PR review, handled as a reroute).

Maintenance: lessons-learned.md plus this task’s fragment have 17 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
