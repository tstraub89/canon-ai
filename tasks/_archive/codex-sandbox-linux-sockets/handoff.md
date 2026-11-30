# Implementation Handoff: codex-sandbox-linux-sockets

> Author: Codex | Spec: `tasks/codex-sandbox-linux-sockets/spec.md` | Plan: `tasks/codex-sandbox-linux-sockets/plan.md`

## Changes

| File | What Changed |
|---|---|
| `src/cli/commands/doctor.ts`, `tests/cli.test.ts`, `dist/cli/index.js` | Added the Linux Codex sandbox network check and tests; the parser now ignores TOML multiline-string contents while preserving settings after the closing delimiter; rebuilt the CLI. |
| `package.json`, `tests/sync-canon-templates.test.ts` | Changed template sync commands and subprocess harness to `node --import tsx`; the git hook still invokes `npm run sync-templates -- --stage`. |
| `README.md`, `.canon/README.md`, `templates/.canon/README.md` | Documented the Linux socket behavior and fix, provider-specific doctor check, and cold-review exception; synchronized the template pair. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`, `docs/codebase-map.md`, `docs/architecture.md` | Updated provider-check, sandbox-baseline, and template-sync command restatements; synchronized the managed mirror. |
| `tasks/codex-sandbox-linux-sockets/done.md`, `tasks/codex-sandbox-linux-sockets/handoff.md`, `tasks/codex-sandbox-linux-sockets/lessons.md`, `tasks/codex-sandbox-linux-sockets/metrics.md`, `tasks/codex-sandbox-linux-sockets/notes.md`, `tasks/codex-sandbox-linux-sockets/plan.md`, `tasks/codex-sandbox-linux-sockets/pr-body.md`, `tasks/codex-sandbox-linux-sockets/quality-log.md`, `tasks/codex-sandbox-linux-sockets/review-cold-codex-run-1.md`, `tasks/codex-sandbox-linux-sockets/review-cold-codex-run-2.md`, `tasks/codex-sandbox-linux-sockets/review-cold-codex.md`, `tasks/codex-sandbox-linux-sockets/review-prior-1.md`, `tasks/codex-sandbox-linux-sockets/review.md`, `tasks/codex-sandbox-linux-sockets/spec-review.md`, `tasks/codex-sandbox-linux-sockets/spec.md`, `tasks/codex-sandbox-linux-sockets/status.json` | Task artifacts committed on the branch or dirty in the worktree. This includes the human amendment and reroute plan, pipeline review/state artifacts, notes, and this handoff. |

## Intent & Rationale

Warn mixed-provider Linux users when the Codex workspace-write sandbox config does not enable network access, because the same setting controls Unix-domain sockets used by Node subprocess output. Keep sandbox policy with the adopter, and use `node --import tsx` for template-sync execution to avoid the `tsx` CLI IPC socket. The amendment closes a false-pass path where TOML multiline-string contents looked like active settings.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| The warning-row test matches doctor’s rendered `!` marker instead of `⚠`. | End-to-end output showed `!` is the marker `printCheck` emits. | None. |

## AC Coverage

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | `tests/cli.test.ts` calls the check on Linux for table and top-level dotted forms, unrelated tables before and after, and comments on the setting header/value. |
| AC-2 | Met | Missing, false, wrong-table, wrong dotted scope, string value, missing-file, and unreadable-file cases warn and assert all four required detail fragments. |
| AC-3 | Met | Injected `darwin` and `win32` platforms return no check. |
| AC-4 | Met | Built-CLI Claude-mode test runs on every platform and asserts no row; mixed-mode Linux test asserts the warning and exit 0. The mixed-mode leg skips only off Linux. |
| AC-5 | Met | Both scripts use `node --import tsx`; both script subprocess paths in the test harness do likewise; template sync check and hook test pass. |
| AC-6 | Met | Package-script guard passes now; its red run against the pre-change script is in Red-First Evidence. No `node_modules/.bin/tsx` references remain under tests/scripts. |
| AC-7 | Met | Source grep matches only the sandbox-network parser/check in `src/cli/commands/doctor.ts`; `src/orchestrator/agents/codex.ts` and argv-pinning tests are unchanged. |
| AC-8 | Met | All listed user-facing and operator documentation restatements are updated; both managed template pairs match their source files. |
| AC-9 | Met | `npm run build` passed; the only `dist/` change is `dist/cli/index.js`. |
| AC-10 | Met | Triple-single, triple-double, dotted-key, and unterminated string contents do not count as active settings. Warn detail assertions cover each config case. |
| AC-11 | Met | Settings after closed multiline values pass, including single-line triple-quoted values, trailing close-line comments, and comment lines mentioning a delimiter. |
| AC-12 | Met | `parseCodexProjectTrust` has no diff; its existing `tests/cli.test.ts` tests passed unmodified in the full CLI test run. |

## Edge Cases Considered

- Only literal `true` in `[sandbox_workspace_write]`, or as a top-level dotted key before any table header, passes.
- Multiline `'''` and `"""` content is ignored; escaped characters are skipped when locating a basic-string close. An unterminated multiline value remains open through EOF and therefore warns.
- Delimiters inside single-line quoted strings and comments do not open a multiline value. A string that opens and closes on one line leaves parsing active for later lines.
- The parser intentionally does not handle every TOML escape edge (for example escaped `\"""`); a misjudged close can only cause a warning, not a false pass for the amendment cases.
- `parseCodexProjectTrust` retains its prior multiline-string blind spot as specified by AC-12 and the amendment Non-Goals.
- The current execution environment allowed piped Node subprocess output. The documented `EPERM` failure was not reproduced in this run.

## Blockers

- `[pipeline]` `tasks/codex-sandbox-linux-sockets/status.json` and other task artifacts contain orchestrator/review state changes present before or during reroute; they are recorded in Changes and were not independently rewritten except for `notes.md` and this handoff.

## Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-6 | `node --test --import ./tests/md-loader-register.mjs --import tsx tests/cli.test.ts` | `7b0ba2da0e86ed08485a89f45cf12c220d22e846` | Structural test failed on `sync-templates` (`tsx scripts/sync-canon-templates.mjs`). | Full `npm test` passed after the package-script change. |
| AC-10 | `node --import tsx --test --test-name-pattern='checkCodexSandboxNetwork\|sandbox network parser' tests/cli.test.ts` | `849c8f3e6d3bb26ec028915b8a380d06171aef68` | New warn and direct-parser tests failed because multiline content returned `pass` / `true`; AC-11 closed-string pass cases passed on the old parser. | Focused parser tests passed after multiline tracking; full `npm test` passed. |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/cli.test.ts`: AC-1/2 tests assert concrete pass/warn values and four warning substrings; AC-3 injects each platform; AC-4 checks doctor output and exit status; AC-6 asserts each package script does not invoke the CLI; AC-10/11 tests assert multiline false-pass rejection and later real-setting recognition. The AC-6 red run is above. The AC-10 red run failed with actual `pass`/`true` on string contents. Mutation checks confirmed removing multiline-open tracking makes AC-10 fail again, and never resetting the close state makes AC-11 pass cases warn. `tests/sync-canon-templates.test.ts` exercises real script and hook subprocesses. |
| Restatement sweep | Searched `workspace-write sandbox`, `network_access`, `sandbox_workspace_write`, `codex project trust`, `tsx scripts/sync-canon-templates`, `sync-templates:check`, `Codex sandbox baseline`, and `codex exec review`. Updated every required hit in the affected README, `.canon` README and mirror, pipeline docs and mirror, codebase map, architecture, package scripts, tests, and doctor check. `docs/decisions.md` and `docs/patterns.md` remain unchanged per the original spec's Decision §3. |
| Sibling parity | Checked fresh/resumed Codex sandbox documentation and cold review (no sandbox override); mixed/Claude/invalid provider gating; Linux and non-Linux behavior; table and dotted config forms; basic and literal multiline strings; both sync scripts and both subprocess harness paths. `parseCodexProjectTrust` remains unchanged. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | |
| `npm run type-check` | Pass | |
| `npm test` | Pass | 2,472 passed, 0 failed, 1 skipped. |
| `node --test --import ./tests/md-loader-register.mjs --import tsx tests/cli.test.ts` | Pass | 236 passed, 0 failed; includes unchanged trust-parser tests. |
| `npm run build` | Pass | Only `dist/cli/index.js` changed under `dist/`. |
| `npm run sync-templates:check` | Pass | `All canon-managed files in sync`. |
| `npm run docs-refs-check` | Pass | `All refs OK` after this handoff rewrite. |
| `git grep -n -E 'network_access\|sandbox_workspace_write' -- src` | Pass | Only `src/cli/commands/doctor.ts` matched. |
| `git grep -n 'node_modules/.bin/tsx' -- tests scripts` | Pass | No matches. |
| `git diff --name-only -- dist` | Pass | `dist/cli/index.js` only. |
| `git diff --check` | Pass | |

## Ready for Review

- [x] All spec ACs met (see AC Coverage table above)
- [x] All applicable validation checks pass
- [x] All deviations from plan documented with rationale
