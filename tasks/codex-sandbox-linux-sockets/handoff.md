# Implementation Handoff: codex-sandbox-linux-sockets

> Author: Codex | Spec: `tasks/codex-sandbox-linux-sockets/spec.md` | Plan: `tasks/codex-sandbox-linux-sockets/plan.md`

## Changes

| File | What Changed |
|---|---|
| `src/cli/commands/doctor.ts`, `tests/cli.test.ts` | Added the Linux-only Codex sandbox network check, strict loose-parser behavior, provider-gated registration, unit coverage, and doctor CLI coverage. |
| `package.json`, `tests/sync-canon-templates.test.ts` | Switched sync commands and subprocess harness to `node --import tsx`; kept the hook's npm script invocation unchanged. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Updated provider-check restatements and synchronized the template. |
| `README.md` | Documented the Linux socket failure, its config fix and network-access effect, doctor checks, and exceptions. |
| `.canon/README.md`, `templates/.canon/README.md` | Documented Linux behavior and the cold-review exception; synchronized the template. |
| `docs/codebase-map.md`, `docs/architecture.md` | Updated doctor/sandbox references and the template-sync command form. |
| `dist/cli/index.js` | Rebuilt the CLI bundle. |
| `tasks/codex-sandbox-linux-sockets/handoff.md`, `tasks/codex-sandbox-linux-sockets/notes.md` | Recorded implementation, validation, and environment observations. |

## Intent & Rationale

Warn mixed-provider Linux users when the Codex workspace-write sandbox config does not enable network access, because the same setting controls Unix-domain sockets used by Node subprocess output. Keep sandbox policy with the adopter, and use `node --import tsx` for template-sync execution to avoid the `tsx` CLI IPC socket.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| Warning-row assertion matches doctor’s rendered `!` marker instead of `⚠`. | The end-to-end output showed `!` is the actual marker printed by `printCheck`. | None; asserts the required warning row. |

## AC Coverage

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Linux pass cases cover table form, top-level dotted form, unrelated tables before and after, and comments on header/value lines. |
| AC-2 | Met | Warn cases cover absent/false/wrong table/wrong dotted scope/string/missing/unreadable config; each detail asserts the four required substrings. |
| AC-3 | Met | `darwin` and `win32` return no check row. |
| AC-4 | Met | Built-CLI tests cover Claude-mode omission and mixed-mode Linux warning with exit 0. Non-Linux execution skips the Linux-only end-to-end leg; injected-platform unit coverage remains platform-independent. This Linux run passed. |
| AC-5 | Met | Both package scripts use `node --import tsx`; the `--check` and simulated pre-commit hook tests passed. |
| AC-6 | Met | Structural test passed after the package change; its red-first run failed on the original `sync-templates` script. `git grep -n 'node_modules/.bin/tsx' -- tests scripts` returned no matches. |
| AC-7 | Met | Source grep matched only the new parser/check in `src/`; `src/orchestrator/agents/codex.ts` and existing argv-pinning tests were unchanged. |
| AC-8 | Met | Updated each listed wording surface and verified the two template pairs are synchronized. |
| AC-9 | Met | `npm run build` passed; `git diff --name-only -- dist` reports only `dist/cli/index.js`. |

## Edge Cases Considered

- Only literal `true` in `[sandbox_workspace_write]`, or as a top-level dotted key before any table header, passes.
- Comments on the setting header/value are accepted; a dotted key beneath another table and a key in a nested/different table do not pass.
- Missing and unreadable config paths warn; other platforms return `null` before reading the path.
- The current execution environment allowed piped Node subprocess output. The documented `EPERM` failure was not reproduced in this run, so no sandbox failure is reported as a test result.

## Blockers

- `[pipeline]` `tasks/codex-sandbox-linux-sockets/status.json` was already modified when this implementation began and was preserved without further edits.

## Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-6 | `node --test --import ./tests/md-loader-register.mjs --import tsx tests/cli.test.ts` | `7b0ba2da0e86ed08485a89f45cf12c220d22e846` | The new structural test failed on `package.json` script `sync-templates` (`tsx scripts/sync-canon-templates.mjs`), proving the pre-change script violates the guard. | Full `npm test` passed after switching both scripts. |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/cli.test.ts`: pass/warn/platform assertions pin the parser's scope and result, missing/unreadable handling, warning text, provider gating, and exit status. The AC-6 assertion was confirmed red before changing `package.json`; reverting parser/check behavior makes the specific pass/warn and platform assertions fail. `tests/sync-canon-templates.test.ts` exercises the real `--check` and hook subprocess forms, including staged mirror content. |
| Restatement sweep | Searched `workspace-write sandbox`, `network_access`, `sandbox_workspace_write`, `codex project trust`, `tsx scripts/sync-canon-templates`, `sync-templates:check`, `Codex sandbox baseline`, and `codex exec review` across affected docs, source, package scripts, and sync harness. All required restatements were updated in affected files. `docs/decisions.md` and `docs/patterns.md` remain unchanged per spec Decision §3; `src/orchestrator/agents/codex.ts` remains unchanged per AC-7/non-goal. |
| Sibling parity | Checked mixed vs Claude provider selection and invalid-provider skip semantics at the doctor config-check registration and in `docs/pipeline-orchestrator.md`; the same `requiredAgents.has('codex')` gate governs both Codex config checks. Checked Linux vs `darwin`/`win32` behavior with injected-platform unit tests. Both sync package scripts and both sync test subprocess paths now use `node --import tsx`; simple-git-hooks remains on `npm run sync-templates -- --stage`. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | |
| `npm run type-check` | Pass | |
| `npm test` | Pass | 2,470 passed, 0 failed, 1 skipped. |
| `npm run build` | Pass | Only `dist/cli/index.js` changed under `dist/`. |
| `npm run sync-templates:check` | Pass | `All canon-managed files in sync`. |
| `npm run docs-refs-check` | Pass | `All refs OK`. |
| `git grep -n -E 'network_access\|sandbox_workspace_write' -- src` | Pass | Only `src/cli/commands/doctor.ts` matched. |
| `git grep -n 'node_modules/.bin/tsx' -- tests scripts` | Pass | No matches. |
| `git diff --check` | Pass | |

## Ready for Review

- [x] All spec ACs met (see AC Coverage table above)
- [x] All applicable validation checks pass
- [x] All deviations from plan documented with rationale

## Iteration 2 — addressing review round 1

### Changes

| File | What Changed |
|---|---|
| `.canon/README.md`, `templates/.canon/README.md` | Kept the original sandbox sentence and its “appropriate for implement checks” continuation together; moved the Linux consequence and cold-review exception after the completed paragraph. |
| `tests/cli.test.ts` | Split the all-platform Claude-mode doctor test from the Linux-only mixed-mode test; assert the warning detail substrings for missing and unreadable config too; moved the sandbox checks under their own section heading. |
| `src/cli/commands/doctor.ts`, `dist/cli/index.js` | Store the nullable platform check in a local before registering it. |
| `tasks/codex-sandbox-linux-sockets/handoff.md` | Appended this review-response record. |

### Findings addressed

- _correctness bug:_ The sandbox README continuation no longer describes the cold-review lens as the checks appropriate to an implement sandbox; the original sentence is intact before the added Linux explanation in `.canon/README.md` and its synchronized template.
- _correctness bug:_ The `CANON_PROVIDER=claude` doctor leg now runs on every platform; only the mixed-mode Linux leg is skipped off Linux.
- _optional cleanup/nit:_ Missing and unreadable config tests assert `network_access = true`, `[sandbox_workspace_write]`, `EPERM`, and `also enables network access` in the warning detail.
- _optional cleanup/nit:_ Replaced the inline singleton-array filter with a `codexSandboxNetwork` local.
- _optional cleanup/nit:_ Moved the tests under a `Codex sandbox network check` section heading.

### AC deltas

- AC-2: warning detail substrings are now also pinned for missing and unreadable config paths.
- AC-4: Claude-mode omission is tested on every platform; the mixed-provider warning test remains Linux-only.
- AC-8: restored the original `.canon/README.md` sentence relationship, then appended the Linux and cold-review wording.

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/cli.test.ts`: the all-platform Claude test asserts status 0 and no sandbox row, so removing the provider gate fails it; the mixed Linux test asserts status 0 and the warning row; the missing/unreadable cases assert both `warn` and all four required detail fragments. Existing parser tests assert literal-true scope and platform behavior. The AC-6 package-script guard’s pre-change failure remains recorded in baseline Red-First Evidence. `tests/sync-canon-templates.test.ts` invokes the actual script with `process.execPath --import tsx` and asserts the hook stages the mirrored file; it passed in this iteration. |
| Restatement sweep | Re-ran searches for `workspace-write sandbox`, `network_access`, `sandbox_workspace_write`, `codex project trust`, `tsx scripts/sync-canon-templates`, `sync-templates:check`, `Codex sandbox baseline`, and `codex exec review`. Both `.canon/README.md` surfaces now preserve the sentence and exception. Other hits in the affected README, codebase map, pipeline docs, architecture docs, scripts, and doctor source remain aligned. `src/orchestrator/agents/codex.ts` is unchanged; `docs/decisions.md` and `docs/patterns.md` remain unchanged per spec Decision §3. |
| Sibling parity | Rechecked provider modes and platforms: Claude-mode end-to-end omission is unconditional; mixed-mode Linux warning is skipped only off Linux; unit tests inject `linux`, `darwin`, and `win32`. The table and dotted parser forms remain covered. Both template copies are regenerated from their roots. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | |
| `npm run type-check` | Pass | |
| `npm run build` | Pass | Rebuilt `dist/cli/index.js`; no other `dist/` file changed. |
| `npm run sync-templates:check` | Pass | `All canon-managed files in sync`. |
| `node --test --import ./tests/md-loader-register.mjs --import tsx --test-name-pattern='package scripts do not invoke\|Codex sandbox network\|doctor provider gating hides' tests/cli.test.ts` | Pass | Four selected tests passed, including both provider legs. |
| `node --test --import ./tests/md-loader-register.mjs --import tsx tests/sync-canon-templates.test.ts` | Pass | 20 passed, 0 failed. |
| `npm run docs-refs-check` | Pass | `All refs OK` after this iteration’s handoff update. |
| `git diff --check` | Pass | |
