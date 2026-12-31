# Implementation Handoff: cross-harness-guard-hook

> Author: implementer | Spec: `tasks/cross-harness-guard-hook/spec.md` | Plan: `tasks/cross-harness-guard-hook/plan.md`

## Changes

| File | What Changed |
|---|---|
| `.claude/hooks/canon-guard.mjs`, `templates/.claude/hooks/canon-guard.mjs` | Added Antigravity handling, shared resolved status-write handling, and `resolveCommandCwd` for `run_command` `args.Cwd`; synced mirror. |
| `src/cli/commands/doctor.ts`, `dist/cli/index.js` | Added Codex and Antigravity hook recommendations/checks, shared matcher evaluation, provider gating, and rebuilt CLI distribution. |
| `tests/canon-guard.test.ts` | Added Antigravity/Codex payload tests, command execution coverage, relative status task-id coverage, and AC-15/16 directory-resolution tests. |
| `tests/cli.test.ts` | Added doctor matcher, registration, snippet, and provider-gating coverage. |
| `README.md` | Added Codex and Antigravity hook snippets/caveats and updated guard and doctor descriptions. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Generalized guard behavior to each registered harness; synced mirror. |
| `.canon/hooks/README.md` | Generalized project hook registration description. |
| `docs/BACKLOG.md` | Marked Antigravity support shipped and noted the Codex `apply_patch` gap. |
| `docs/codebase-map.md` | Documented cross-harness hook and backend-gated doctor checks. |
| `docs/decisions.md` | Documented per-harness tool coverage, registration, and fail-open limits. |
| `tasks/cross-harness-guard-hook/spec.md`, `tasks/cross-harness-guard-hook/plan.md` | Recorded the human amendment for Antigravity command working-directory resolution and its reroute plan. |
| `tasks/cross-harness-guard-hook/notes.md` | Recorded the resolved `args.Cwd` behavior and file-tool scope. |

## Intent & Rationale

Keep one standalone guard and apply each harness's payload/output contract. For Antigravity `run_command`, use a non-empty string `args.Cwd` as the effective command directory, resolved relative to `payload.cwd`; expand `~/` with the same home-directory behavior as status-path resolution. Otherwise use `payload.cwd`. Antigravity file tools and Claude/Codex payloads retain their existing directory handling.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| None | Implemented the original plan and the amended reroute plan. | None |

## AC Coverage

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Antigravity strict deny JSON and empty allow output cover shell bypasses, including loop polling and bare merge with hook process cwd different from `payload.cwd`. |
| AC-2 | Met | Shared status-write helper resolves relative and absolute repo/worktree paths and task IDs. |
| AC-3 | Met | Missing, empty, non-string and malformed fields fail open. |
| AC-4 | Met | Codex-compatible deny envelope includes `hookEventName`; allowed Bash output is empty. |
| AC-5 | Met | Existing Claude guard tests pass unchanged. |
| AC-6 | Met | Codex command tested from a non-git directory, repo root, nested directory and worktree. |
| AC-7 | Met | Antigravity command tested absent and installed from `.agents/`. |
| AC-8 | Met | Shared matcher covers spaced alternatives, wildcard and regex forms; invalid regex is skipped safely. |
| AC-9 | Met | Doctor tests cover missing, partial, split, disabled, malformed, invalid-regex and missing-script cases. |
| AC-10 | Met | Claude JSON remains first; Codex and Antigravity snippets match exported recommendations and document trust/payload caveats. |
| AC-11 | Met | Pipeline doc and mirror, hook README and backlog describe shipped coverage. |
| AC-12 | Met | Template check passes; build leaves `dist/` unchanged. |
| AC-13 | Met | No out-of-scope source/config files or doctor write APIs were added. |
| AC-14 | Met | Codebase map and decisions describe all harnesses, tool coverage and provider-gated checks. |
| AC-15 | Met | Relative, absolute, `~/` and task-worktree `args.Cwd` cases deny with exact keys and expected reasons; controls prove fallback/override behavior. |
| AC-16 | Met | Absent, empty, whitespace, number and null `args.Cwd` fall back to `payload.cwd`; missing/empty payload cwd still fails open. |

## Edge Cases Considered

- Relative `args.Cwd` resolves against `payload.cwd`, never the hook process cwd.
- `~/` uses `os.homedir()`; bare `~`, empty, whitespace-only and non-string values do not select a command directory.
- A missing or empty `payload.cwd` remains fail-open even when `args.Cwd` is supplied, per AC-3 and the amendment judgment call.
- `write_file` and `edit_file` continue to use `payload.cwd`; the amendment only changes `run_command`.
- Codex `apply_patch` remains uncovered, and Antigravity file-tool payload shape remains unverified live.

## Blockers

- None. The human amendment resolves the prior `args.Cwd` spec gap.

## Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-15 | `node --import tsx --test --test-name-pattern='AC-15 args.Cwd' tests/canon-guard.test.ts` | `4a1bf3d0bfa4397e0ebd2d9d9a67a3698d663dd1` | Four subtests (relative directory, absolute directory, home-prefixed directory, and task-worktree bare merge) failed because stdout was empty: pre-amendment code allowed each operation. The two no-`Cwd` controls passed. | After `resolveCommandCwd`, all AC-15 subtests passed with exact deny keys/reasons. AC-16 and full suite also passed. |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/canon-guard.test.ts` asserts the exact Antigravity keys, deny values/reasons, empty stdout controls and payload-cwd mismatch. The AC-15 pre-fix run above proves the four new override cases fail without the change. AC-16 assertions fail if fallback or payload-cwd fail-open behavior changes. Existing relative status test pins Claude task-id resolution. `tests/cli.test.ts` pins matcher branches, doctor details/snippets and provider gating. |
| Restatement sweep | Searched `Antigravity`, `run_command`, `args.Cwd` and `payload.cwd` across `README.md`, `docs/` and `.canon/`. Existing coverage statements in README and `docs/decisions.md` remain accurate; `docs/BACKLOG.md` names the Antigravity input fields but does not state cwd precedence. No extra doc edit was needed for this amendment. |
| Sibling parity | `args.Cwd` is applied only to Antigravity `run_command`, as amended. `write_file`/`edit_file` have no amended `Cwd` contract and remain on `payload.cwd`; Claude and Codex adapters are unchanged. Tests cover fallback and opposite-direction override, plus both shell rules that consume cwd: status write and branch lookup. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| `node --import tsx --test tests/canon-guard.test.ts` | Pass | Guard tests passed, including AC-15/16. |
| `npm run build` and `git diff --exit-code -- dist/` | Pass | The hook is not bundled; no distribution diff was produced. |
| `npm run lint` | Pass | oxlint completed without warnings. |
| `npm run type-check` | Pass | TypeScript completed without errors. |
| `npm run sync-templates:check` | Pass | Managed files in sync. |
| `npm run docs-refs-check` | Pass | All refs OK. |
| `npm test` | Pass | 2,863 passed, 2 skipped, 0 failed. |

## Human Test Plan

Not run live. The project-scoped Antigravity hook can be tried with a task worktree and a `run_command` call carrying a relative or absolute `Cwd`; expected behavior is a deny for task-state writes and task-branch merges, and normal execution for non-task paths.
