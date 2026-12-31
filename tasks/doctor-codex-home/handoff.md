# Implementation Handoff: doctor-codex-home

> Author: implementer | Spec: `tasks/doctor-codex-home/spec.md` | Plan: `tasks/doctor-codex-home/plan.md`
>
> **Per-iteration sections.** This file is cumulative across review rounds. The sections below cover Iteration 1 (initial implementation). On subsequent revisions, append a new `## Iteration N — addressing review round N-1` section near the bottom rather than rewriting the file — the reviewer reads it as the cumulative record.

## Changes

> One row per file changed — or a comma-separated list of files in the first column when they're tightly coupled (e.g. a source file with its test, or a generated artifact with its source script). The first column holds one or more tokens — each either `` `path/to/file.ext` `` or `[path/to/file.ext](url)` — separated by commas, with an optional short note after the last token. No wildcards, no unfilled `<placeholder>` text, and no prose-embedded paths. Group only files that change together for the same reason; unrelated files read better on separate rows. Every listed path must exist in `git diff <base>...HEAD` after auto-commit, except gitignored build output listed beside its generator and this task's own artifacts under `tasks/<id>/`; those may be listed without appearing in the diff and are not checked.
>
> The pre-flight coverage check reads rows ONLY from this table and from `### Changes` tables inside `## Iteration N` sections. A file-list table under any other heading is invisible to it — don't invent new coverage sections.
>
> **Deleting a file?** In this table use the `[path/to/file.ext](path/to/file.ext)` markdown-link form — **not** backticks and **not** bare prose. Backticks trip `docs-refs-check` (a backtick path-ref to a now-missing path under a `validDirs` dir reads as broken); bare prose fails this table's path parse (the first column must be a backtick-path or a markdown-link). The markdown-link is the one form that satisfies both.

> **Directory paths:** backticking a path to an existing directory is fine — `docs-refs-check` accepts it. A backticked directory path that no longer exists (for example, one this task deleted) can be reported as a missing reference, so describe removed directories in prose or use the markdown-link form above.

| File | What Changed |
|---|---|
| `src/cli/commands/doctor.ts`, `tests/cli.test.ts`, `dist/cli/index.js` | Resolve Codex config from `CODEX_HOME`, use that path in doctor checks, and add fallback/path regression coverage plus rebuilt CLI bundle. |
| `tasks/doctor-codex-home/handoff.md` | Record implementation, red-first, self-check, and validation evidence. |

## Canon Governance

The authoritative provenance stamp for this task lives in `status.json.canon`. Reference those fields here instead of duplicating them as a second source of truth.

| Field | Source |
|---|---|
| Upstream repo | `status.json.canon.upstream_repo` |
| Upstream commit | `status.json.canon.upstream_commit` |
| Orchestrator commit | `status.json.canon.orchestrator_commit` |
| Codex CLI | `status.json.canon.codex_cli` |
| Claude Code | `status.json.canon.claude_code` |
| Canon version | `status.json.canon.canon_version` |

Each CLI version row applies when that tool holds any role for the task. Gemini runs use agy, whose resolved model and effort appear in invocation metrics.

## Intent & Rationale

Brief explanation of the approach taken and why.

## Deviations from Plan

**Spec ACs are binding. Plan approach is guidance.** You may implement differently than the plan specifies if you have good reason — document it here. Undocumented deviations and silently dropped ACs are critical violations.

| Deviation | Rationale | AC impact |
|---|---|---|
| _(none)_ | Implementation followed the plan. | None |

## AC Coverage

Cross-reference each Acceptance Criterion from spec.md and confirm it is met. AC IDs may be flat-numbered (`AC-1`) or grouped under section letters (`AC-A1`) — mirror whatever scheme spec.md uses.

| AC | Status | Notes |
|---|---|---|
| AC-1: export `codexConfigPath` and implement non-empty/empty/unset resolution | Met | `codexConfigPath` uses `CODEX_HOME` when truthy and otherwise the supplied/default home. Tests pin all three values. |
| AC-2: default project trust config path and include it in warning details | Met | Default argument resolves via `codexConfigPath()`; tests cover missing, unreadable, explicit non-trusted, and not-listed warning details. |
| AC-3: default sandbox network config path and interpolate it in pass/Linux warning details | Met | Both details use `configPath`; source contains no `~/.codex/config.toml` literal in `checkCodexSandboxNetwork`. |
| AC-4: red-first set/empty/unset tests for both checks and helper | Met | Regression test covers the requested states, status and details; pre-fix import fails because the resolver export is absent. |
| AC-5: required validation and rebuilt bundle | Partial | Build, lint, type-check, and docs refs pass. The focused CLI test passes. Full suite reaches its final tests but does not exit or print a summary; see Blockers. Repeated builds produce a byte-identical `dist/cli/index.js`. Base-relative `git diff --exit-code -- dist/` reports the intended generated change. |

## Edge Cases Considered

- `CODEX_HOME` and `HOME` are restored in `finally`, preserving absent variables as absent.
- Both project trust and sandbox checks use isolated temporary homes for non-empty, empty, and unset `CODEX_HOME` cases.

## Blockers

- `[unrelated test-runner failure]` `npm test` does not exit after the test cases finish printing, with default or serial test-file concurrency. After a no-output interval, interrupting the run reports `Promise resolution is still pending but the event loop has already resolved` across untouched test files, including `tests/run-task-validation.test.ts` and `tests/watch.test.ts`. The focused `npx tsx --test tests/cli.test.ts` run exits successfully. Full-suite completion remains unverified.
- `[ambiguity]` AC-5 asks for `git diff --exit-code -- dist/` to be clean after rebuilding, while also requiring the source-driven `dist/cli/index.js` change to be included. Interpreted this as requiring deterministic rebuilt output: a second build and byte comparison succeeded. The base-relative diff remains non-clean because the required generated bundle change is present; no commit is authorized in this phase to make that diff clean against HEAD.
- Docs restatements remain outside the Affected Files cap as directed by the spec’s Non-Goals. `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`, `README.md`, and `.canon/README.md` still describe the default `~/.codex/config.toml`; the related `src/orchestrator/agents/codex.ts` message is also unchanged per the spec’s non-goal.

## Red-First Evidence

> Record one row per red-first AC. “Ran against” is the commit of the pre-fix code. In place of a pre-fix failure excerpt, the only alternatives are a reference to a `[wrong-premise]` Blocker, or (for an environment-bound escape) the named alternative's outcome or a statement that it was not executable and why. If the task has no red-first ACs, leave the “none” placeholder row.

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-4 | `npx tsx --test tests/cli.test.ts` | `6ffa445876f9a7976c5ef16d0a1ac45fee88bb52` | Failed during ESM module instantiation: `src/cli/commands/doctor.ts` did not provide export `codexConfigPath`, before any non-test code changed. | Focused test file passed after the source change (249 passed, 1 skipped). |

## Self-Check

> One row per pre-handoff self-check, each with evidence a reviewer can check against the diff. **Test integrity:** each behavioral test added or changed, the assertion that pins its failure reason, and how you know it fails without the change (a Red-First Evidence row counts; regenerated snapshots and fixture-only edits are exempt and can be summarized in one line). **Restatement sweep:** the search pattern(s) you ran for each changed contract, and every hit outside Affected Files with how it was handled — updated, or recorded as a Blocker. **Sibling parity:** the parallel paths you examined for each added guard or branch, and whether each got the same treatment, or why not. A row may read `N/A — <reason>`. Write a literal pipe inside a cell as `\|`. Cite paths by the same file-citation rule as the rest of this handoff (full repository-root paths; the markdown-link form for a file that does not exist).

| Check | Evidence |
|---|---|
| Test integrity | `Codex config path and doctor checks honor CODEX_HOME and empty/unset fallback` pins resolver values, pass/warn statuses, and config-path details for sandbox and trust checks; non-trusted, not-listed, and unreadable trust warnings also assert the path. The red-first import failure is recorded above. Existing spawned doctor tests now delete inherited `CODEX_HOME`. |
| Restatement sweep | Searched `~/.codex/config\.toml`, `CODEX_HOME`, `checkCodexProjectTrust`, and `checkCodexSandboxNetwork`. No restatement exists inside the sandbox check after the change. Hits outside Affected Files: operator docs listed in Blockers are deferred by spec; `src/orchestrator/agents/codex.ts` remains unchanged per Non-Goals. |
| Sibling parity | Examined both default-argument checks called by `runDoctor`, existing explicit-path sandbox callers, project-trust warnings, and the two spawned doctor tests. Both default checks route through `codexConfigPath`; explicit sandbox paths remain supported; spawned tests clear inherited `CODEX_HOME`. `checkCodexGuardHook` is project-local and explicitly excluded by spec. |

## Validation Outcomes

> All applicable checks must record a result before submitting for review. Result values:
>
> | Value | Use when |
> |---|---|
> | `Pass` | Agent ran the check; it passed. |
> | `Fail` | Agent ran the check; it failed. Move unresolved failures to Blockers. |
> | `not_configured` | Check doesn't apply to this task type. Only valid for non-required checks. |
> | `N/A` | Legacy synonym for `not_configured`. Prefer `not_configured` going forward. |
> | `human_pending` | Only a human can run this (OAuth, cross-browser, deployed-only smoke). Required checks may use this state; the `human_review` gate will refuse to close the task until the human resolves it OR writes an explicit waiver in done.md. |
> | `deferred_by_spec` | Explicitly out of scope per spec. Requires a spec citation in Notes (e.g., `Spec: §Non-Goals — explicitly defers this`). |
> | `blocked` | Check would have run but infrastructure was unavailable (CI down, network out). Triage required — distinct from `Fail`. |
>
> A `Fail` row whose cause lies outside this task's diff: name the result `Fail – unrelated` explicitly, and Notes must cite a specific file reference outside this task's affected files (a sibling worktree path, a fixed-port test's own file, an unrelated spec's path) — the code reviewer only accepts `Fail – unrelated` when Notes names such a reference credibly. Pre-flight's own check is textual — naming a changed file in that row, even to say it passed, can reclassify the whole row as task-owned and reject the handoff. Don't rely on an unqualified filename escaping the check; keep Notes free of any path from this task's diff.
> Record every check in spec.md's Validation Required section here, plus any extra checks you ran. Required checks should not be marked `N/A` or `not_configured` — run the check or adjust the spec; the code reviewer verifies coverage against the spec. The `Check` cell is for human readability (the pre-flight gate no longer string-matches it against the spec), so write whatever names the check clearly — but keep a check's label identical across a baseline row and any later `### Re-run validation` row so its result updates in place.

| Check | Result | Notes |
|---|---|---|
| `npm run build` | Pass | Completed; repeat build was byte-identical for `dist/cli/index.js`. |
| `npm run lint` | Pass | Completed with no diagnostics. |
| `npm run type-check` | Pass | Completed after fixing optional-detail assertions and typing spawned-test env values. |
| `npm test` | Fail – unrelated | The test runner stalls after printing completed cases; interrupt reports pending promises in untouched `tests/run-task-validation.test.ts` and `tests/watch.test.ts`. The focused CLI test passes. |
| `npm run docs-refs-check` | Pass | `All refs OK`. |
| `dist/cli/index.js` repeat-build comparison | Pass | Rebuilding produced a byte-identical bundle. AC-5's base-relative diff interpretation is recorded under Blockers. |

## Ready for Review

- [ ] All spec ACs met (see AC Coverage table above)
- [ ] All applicable validation checks pass (no failures)
- [ ] All deviations from plan documented with rationale

---

<!--
On revision rounds, append below this line:

## Iteration N — addressing review round N-1

### Changes

> One row per file changed in this iteration, or a comma-separated list when files are tightly coupled — see the baseline Changes note above for the grouping guidance and token format. No wildcards, no unfilled `<placeholder>` text, and no prose-embedded paths. (Deleted files: `[path](path)` markdown-link form only — see the baseline Changes note.)

| File | What Changed |
|---|---|

> **Reverting a file?** Perfect revert (no longer in `git diff base...HEAD`): delete it from all prior Changes tables and omit it here. Imperfect revert (still in diff, e.g. trailing newline): add it here as "Reverted to original (describe residual diff)".

### Findings addressed

- _correctness bug:_ "<one-line summary>" → fixed at file:line
- _risk/guardrail:_ ... → ...
- _spec gap:_ ... → ...
- _optional cleanup/nit:_ ... → addressed / deferred (rationale)

### AC deltas (if any)

- AC-N: was Partial → now Met (file:line)

### Red-First Evidence

_Include only when this round adds or changes a red-first test or adds missing evidence._

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|

### Self-Check

_Include only when this round makes an earlier Self-Check row incomplete or untrue, and include only the rows it updates. Each row restates that check's evidence for all work on the branch, not only this round, and supersedes every earlier version of that row (earlier rows stay in place as history). This subsection never replaces the baseline `## Self-Check` section._

| Check | Evidence |
|---|---|

### Re-run validation (only checks that re-ran)

| Check | Result | Notes |
|---|---|---|
| `<lint>` | Pass | |
-->

## Iteration 2 — addressing review round 1

### Changes

| File | What Changed |
|---|---|
| `tasks/doctor-codex-home/handoff.md` | Corrected validation and restatement evidence; added isolated pre-fix behavior failures and their post-fix results. |

### Findings addressed

- _correctness bug:_ AC-5 was marked partial and `npm test` was reported as unrelated failure → updated to Pass using the anchored review run recorded in `tasks/doctor-codex-home/review.md` (2,865 passed, 1 skipped, 0 failed; 2m30s).
- _correctness bug:_ red-first evidence only showed the missing-export import failure → ran a temporary test against the pre-fix `doctor.ts` from `6ffa445876f9a7976c5ef16d0a1ac45fee88bb52` without importing `codexConfigPath`; three distinct assertions failed for sandbox status, sandbox warning path, and project trust status. The same test against current `doctor.ts` passed all three assertions. Temporary files were removed.
- _correctness bug:_ restatement sweep omitted active hits → recorded all grep hits and the scope handling below; no out-of-scope docs were edited.

### AC deltas

- AC-4: Partial → Met. Isolated pre-fix behavior failures and post-fix passes are recorded in this iteration’s Red-First Evidence table.
- AC-5: Partial → Met. The anchored review run passed `npm test`; this iteration also rebuilt the bundle and verified `git diff --exit-code -- dist/` exits 0 against committed `HEAD`.

### Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| AC-4 | `npx tsx --test tests/doctor-codex-home-red.tmp.test.ts` using a temporary import of pre-fix source | `6ffa445876f9a7976c5ef16d0a1ac45fee88bb52` | Three isolated failures: sandbox status was `warn` instead of `pass` for `CODEX_HOME/config.toml`; Linux warning detail did not include that resolved path; project trust was `warn` instead of `pass` for a trusted project in `CODEX_HOME/config.toml`. | Same three assertions against current `src/cli/commands/doctor.ts`: 3 passed, 0 failed. Temporary test and source fixture were removed. |

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | The permanent regression test in `tests/cli.test.ts` pins resolver values, both doctor check statuses, and resolved paths in warning details. The pre-fix fixture produced the three behavioral failures above; the same assertions against current `src/cli/commands/doctor.ts` passed. |
| Restatement sweep | Ran `git grep -n '~/.codex/config\\.toml' -- ':!CHANGELOG.md' ':!tasks/' ':!dist/'`. Hits outside Affected Files: `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`, `README.md`, `.canon/README.md`, `templates/.canon/README.md`, `docs/decisions.md`, and `src/orchestrator/agents/codex.ts`; these remain unchanged under the spec’s Non-Goals/scope. The matching JSDoc at `src/cli/commands/doctor.ts:478` is outside the changed function and is not a runtime contract. |

### Blockers

- None for the review findings. The operator and decisions restatements remain out of scope under `tasks/doctor-codex-home/spec.md` §Non-Goals.

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| Pre-fix behavioral regression | Pass (red observed) | Three isolated assertions failed against the pre-fix fixture for the expected path/status reasons. |
| Post-fix behavioral regression | Pass | Same three assertions passed against current `src/cli/commands/doctor.ts`. |
| `npm test` | Pass | Anchored lens ran the full suite: 2,865 passed, 1 skipped, 0 failed in 2m30s; evidence is recorded in `tasks/doctor-codex-home/review.md`. |
| `npm run build` | Pass | Rebuilt committed bundle. |
| `git diff --exit-code -- dist/` | Pass | Clean against committed `HEAD` after rebuilding. |
| `npm run docs-refs-check` | Pass | `All refs OK`. |
