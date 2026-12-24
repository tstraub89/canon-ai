# Spec: pr-refresh-existing-body — Refresh existing open PR body on canon run --pr

> Written by: Claude | Review by: spec reviewer
> Status: draft

## Problem

GitHub issue #220: `canon run <id> --pr` only sends the PR body (`CANON_PR_BODY` or `tasks/<id>/pr-body.md`) when it creates a new draft PR. On a re-run where an open PR already exists for the task branch (for example, after a `--reroute` QA rerun regenerates `pr-body.md`, or after the operator edits `tasks/<id>/pr-body.md` to fix citations or scope), `--pr` commits and pushes the updated branch but leaves the GitHub PR description stale with no indication to the operator.

**Confirmed mechanism (deterministic):** Traced directly in `src/orchestrator/main.ts` and `src/orchestrator/forge.ts`:
- `commitHumanReviewFiles()` (`src/orchestrator/main.ts:1687`, `1806`) calls `reportOrCreatePR(taskIds, branchName, cwd)` after pushing the task branch (both on the clean-tree path and the dirty-tree commit-then-push path, and from `human_review`, `complete`, and `--full-send` callers at `src/orchestrator/main.ts:4193, 4226, 4248`).
- `reportOrCreatePR()` (`src/orchestrator/main.ts:1320-1325`) calls `findOpenPRNumber(branchName, baseBranch)`. When `openPR !== null`, it runs only `lookupPRUrl(openPR)` and `info(formatExistingPRMessage(openPR, prUrl))`, then pins `.pr-number` (`recordPinnedPRNumber`). It never reads `CANON_PR_BODY` or `tasks/<id>/pr-body.md` and never calls any GitHub update endpoint.
- `src/orchestrator/forge.ts` has no PR-update helper; `createDraftPR()` (`src/orchestrator/forge.ts:126-137`) is the only function that sends a PR `body` payload.
- Neither `docs/pipeline-orchestrator.md` (`:105`, `:426`) nor `.claude/skills/canon-pipeline/SKILL.md` (`:76-82`) documents body refresh on an existing PR.

Because fixed inputs (an existing open PR returned by `findOpenPRNumber` plus a populated `tasks/<id>/pr-body.md` or `CANON_PR_BODY`) deterministically enter the `openPR !== null` branch on every run and skip body updates, code-trace confirmation is complete for this mechanism class.

## Decision

When `canon run <id> --pr` finds an already-open PR for the task branch (`openPR !== null` in `reportOrCreatePR()`), refresh that PR's body via GitHub REST (`PATCH repos/{owner}/{repo}/pulls/<n>` with `{ body }`) whenever an **authoritative** body resolves. Refreshing replaces the existing PR description on GitHub, overwriting any edits made directly to the PR description in the GitHub UI:

1. `CANON_PR_BODY` (via `resolveCanonPrBody()`), if set and non-empty.
2. Otherwise, a populated single-task `tasks/<id>/pr-body.md` in the active checkout (via `resolveQaPrBody(taskIds, cwd)` returning `{ kind: 'body-file', path }`).

When neither authoritative source resolves — i.e., `resolveQaPrBody()` returns `{ kind: 'fallback', reason }` (bundle mode, missing `pr-body.md`, or stub/blank `pr-body.md`) — skip the `PATCH` so an existing PR description is never overwritten with a bare repo template or commit-subject list, and log an informational line stating that the existing PR body was left unchanged and why.

On `PATCH` failure, pin `.pr-number` first (`recordPinnedPRNumber(taskIds, openPR)`) so `--ship` and retries remain intact, then fail loudly via `die()` with the PR number and `gh api` error text. On success (and on fallback skip), preserve the existing `Existing draft PR: #<n> (<url>)` output from `formatExistingPRMessage()` and log a separate line stating whether the PR body was updated or left unchanged.

Update `docs/pipeline-orchestrator.md`, `.claude/skills/canon-pipeline/SKILL.md`, their `templates/` mirrors, `src/orchestrator/cli.ts` (`RUN_USAGE` / `canon run --help`), `README.md`, and the comment above `reportOrCreatePR()` in `src/orchestrator/main.ts` to document this behavior.

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Behavior when `--pr` finds an already-open PR | Refresh the PR body via GitHub REST `PATCH repos/{owner}/{repo}/pulls/<n>`, replacing any edits made to the PR description on GitHub | Keep `--pr` non-mutating and only document/print a manual `gh pr edit` command | `--pr` already commits and pushes updated `pr-body.md`; PR descriptions are edited in `tasks/<id>/pr-body.md` rather than on GitHub, and auto-refreshing removes a silent stale-body trap while working in GraphQL-blocked environments without an extra manual command | `Human` |
| Which body sources trigger a refresh | Authoritative sources only (`CANON_PR_BODY` or populated single-task `tasks/<id>/pr-body.md`); skip `PATCH` and log reason on fallback/bundles | Run the full 4-tier creation fallback chain (including repo template and commit subjects) on refresh too | Overwriting an existing PR body with a bare repo PR template or raw commit-subject list would clobber an already-written description; bundles are rarely used and have no combined `pr-body.md` | `Human` |
| Error handling when `PATCH` fails | Pin `.pr-number` first, then fail loudly via `die()` with the PR number and `gh api` stderr | Warn and exit 0 since the branch push already succeeded | Failing loudly matches `createDraftPRForTask` on `POST` failure and ensures operators and calling agents immediately see that the PR body is still stale; pinning `.pr-number` first preserves retry/`--ship` state | `Human` |
| Operator output format on existing PR | Keep `formatExistingPRMessage(openPR, prUrl)` (`Existing draft PR: #<n> (<url>)`) unchanged and emit a second info line for body-updated vs body-unchanged | Change `formatExistingPRMessage()` text to embed refresh status | Preserves backward compatibility with existing callers and tests asserting `Existing draft PR: #<n> (<url>)` while clearly reporting refresh vs skip | `Author` |
| Fields sent in `PATCH` payload | Send `{ body }` only (no `title`, `base`, `draft`, or `state`) | Also refresh PR `title` from `status.json` | Issue #220 is scoped to refreshing the PR body; leaving title and draft/ready state untouched avoids unintended mutations on PRs already marked ready or retitled | `Author` |

## Non-Goals

- Updating the existing PR's `title`, `base`, `labels`, or `draft`/ready state (enforced by AC-1 asserting the `PATCH` payload contains only `{ body }`).
- Combining per-task `pr-body.md` files in bundle mode (enforced by AC-4 asserting bundles send no `PATCH` request).
- Overwriting an existing PR's body with the repo PR template or branch commit-subject fallback (enforced by AC-4).
- Adding a new CLI flag (e.g., `--no-refresh-body`) or changing `--push` behavior.
- Adding a PR-body diff/no-op check via an extra `GET` before `PATCH` (always sending `PATCH` when an authoritative body resolves is idempotent and avoids an extra API round-trip).
- Changing the top-level `canon --help` summary in `src/cli/index.ts`.

## Acceptance Criteria

- [ ] AC-1: `src/orchestrator/forge.ts` exports `updatePRBody(prNum: number, body: string)` returning `{ ok: true } | { ok: false; stderr: string }`. It writes a JSON payload containing only `{ body }` to a temporary file, invokes `ghApi(['-X', 'PATCH', 'repos/{owner}/{repo}/pulls/' + prNum, '--input', payloadPath])`, removes the temporary directory in `finally`, and returns `{ ok: true }` on success or `{ ok: false, stderr: result.stderr }` on failure. Verified by unit tests in `tests/forge-rest.test.ts` asserting the exact `gh` argv, JSON payload keys (`Object.keys(payload)` equals `['body']`), temp-file cleanup, error return shape, `--hostname` / `gh auth` gating via `exerciseForgeCalls()`, and that `updatePRBody` is included in the `forge host probe never exposes the auth token in results or output` token-leak test.
- [ ] AC-2 (Red-first regression test): When `canon run <id> --pr` runs with an already-open PR (`findOpenPRNumber` returns a PR number) and a populated single-task `tasks/<id>/pr-body.md` exists in the active checkout (worktree when `worktree: true`), `reportOrCreatePR()` calls `updatePRBody(openPR, body)` with the UTF-8 contents of that `pr-body.md`, pins `.pr-number`, prints `Existing draft PR: #<n> (<url>)` plus a confirmation line indicating the PR body was updated, and exits 0. Verified by an integration test in `tests/run-task-safety-worktrees-pr.test.ts` that fails on pre-fix code (no `PATCH` request sent) and passes after the fix.
- [ ] AC-3: When `CANON_PR_BODY` is set (non-empty) and an open PR already exists, `CANON_PR_BODY` takes precedence over `tasks/<id>/pr-body.md` (with `$LABEL` and `$TITLE` expanded via `resolveCanonPrBody()`, matching creation order) and `updatePRBody(openPR, body)` sends the expanded string. Verified by an integration test in `tests/run-task-safety-worktrees-pr.test.ts`.
- [ ] AC-4: When an open PR already exists and `CANON_PR_BODY` is unset, if `resolveQaPrBody(taskIds, cwd)` returns `{ kind: 'fallback', reason }` (covering missing `pr-body.md`, stub/blank `pr-body.md`, and multi-task bundles), `reportOrCreatePR()` does **not** call `updatePRBody()` (no `PATCH` request is sent), pins `.pr-number`, prints `Existing draft PR: #<n> (<url>)` plus an info line explaining the PR body was left unchanged and why, and exits 0. Verified by integration tests in `tests/run-task-safety-worktrees-pr.test.ts` covering missing/stub `pr-body.md` and bundle mode.
- [ ] AC-5: When `updatePRBody()` returns `{ ok: false, stderr }`, `reportOrCreatePR()` still pins `.pr-number` (`recordPinnedPRNumber(taskIds, openPR)`) before calling `die()` with a message naming `#<openPR>` and the `stderr` text, and exits non-zero. Verified by an integration test in `tests/run-task-safety-worktrees-pr.test.ts` that simulates a `PATCH` failure and asserts non-zero exit, error output containing the PR number and stderr, and the `.pr-number` sidecar file containing `<openPR>`.
- [ ] AC-6: `docs/pipeline-orchestrator.md` (Flags table `--pr` entry and the `--pr` body resolution paragraph) and `.claude/skills/canon-pipeline/SKILL.md` (`### 3. Open a draft PR`) document that re-running `canon run <id> --pr` when an open PR already exists refreshes its body from `CANON_PR_BODY` or a populated single-task `tasks/<id>/pr-body.md` — replacing any edits made to the PR description on GitHub — and leaves the body unchanged on fallback/bundles; their `templates/` mirrors are synced so `npm run sync-templates:check` and `npm run docs-refs-check` pass. In addition, `src/orchestrator/cli.ts` (`RUN_USAGE` / `canon run --help`), `README.md`, and the comment above `reportOrCreatePR()` in `src/orchestrator/main.ts` each mention refreshing an existing open PR's body alongside opening a draft PR.
- [ ] AC-7: In `tests/run-task-ship-helpers.ts`, the fake `gh` shim's `/pulls/:n` branch only handles `GET` requests (rather than answering a `PATCH` as if it were a `GET`), so an unexpected `PATCH` fails instead of silently returning fake `GET` JSON. Verified by inspecting the fake `gh` handler and running the ship test suite.
- [ ] AC-8: Rebuilt `dist/` matches `npm run build` with no diff (`git diff --exit-code -- dist/`), and all validation commands (`npm run lint`, `npm run type-check`, `npm test`, `npm run sync-templates:check`, `npm run docs-refs-check`) pass.

## Design

### Affected Files

| File | Change |
|---|---|
| `src/orchestrator/forge.ts` | Add and export `updatePRBody(prNum, body)` using `ghApi` with `-X PATCH repos/{owner}/{repo}/pulls/${prNum}` and temp-file `--input` JSON `{ body }`. |
| `src/orchestrator/main.ts` | Update `reportOrCreatePR()` existing-PR branch (and its doc comment) to pin `.pr-number`, resolve an authoritative body (`resolveCanonPrBody` → `resolveQaPrBody(taskIds, cwd)`), call `splitForge.updatePRBody()` (dying on failure, logging confirmation on success), or skip `PATCH` and log the fallback reason. |
| `src/orchestrator/cli.ts` | Update `RUN_USAGE` `--pr` description so `canon run --help` mentions refreshing an existing open PR's body. |
| `README.md` | Update `--pr` descriptions to mention refreshing an existing open PR's body. |
| `docs/pipeline-orchestrator.md` | Document existing-PR body refresh (including that it replaces GitHub-side edits) and fallback skip in the `--pr` flag entry and PR body resolution paragraph. |
| `templates/docs/pipeline-orchestrator.md` | Synced `CANON_OWNED` mirror of `docs/pipeline-orchestrator.md` via `npm run sync-templates`. |
| `.claude/skills/canon-pipeline/SKILL.md` | Update `### 3. Open a draft PR` to note that re-running `canon run <task-id> --pr` refreshes an existing open PR's body from `tasks/<id>/pr-body.md` (or `CANON_PR_BODY`), replacing GitHub-side edits. |
| `templates/.claude/skills/canon-pipeline/SKILL.md` | Synced `CANON_OWNED` mirror of `.claude/skills/canon-pipeline/SKILL.md` via `npm run sync-templates`. |
| `tests/forge-rest.test.ts` | Add unit tests for `updatePRBody()` (argv, `{ body }`-only payload, failure return), include it in `exerciseForgeCalls()` / `stubGh()` so `--hostname` and `gh auth` gating cover `PATCH`, and include it in the `forge host probe never exposes the auth token in results or output` token-leak test. |
| `tests/run-task-safety-helpers.ts` | Add an explicit `PATCH /pulls/:n` handler in `setupFakeCliTools()`'s fake `gh` shim (supporting payload capture e.g. `FAKE_GH_UPDATE_PAYLOAD` and failure injection e.g. `FAKE_GH_PR_UPDATE_FAIL`), ahead of the `GET /pulls/:n` fallback branch. |
| `tests/run-task-ship-helpers.ts` | Guard the fake `gh` shim's `/pulls/:n` branch on `method === "GET"` so it does not answer a `PATCH` as if it were a `GET`. |
| `tests/run-task-safety-worktrees-pr.test.ts` | Add integration tests for existing-PR body refresh from `pr-body.md` (red-first), `CANON_PR_BODY` precedence, fallback/bundle skip with no `PATCH`, and `PATCH` failure pinning `.pr-number` before dying. |
| `dist/` | Rebuilt CLI and orchestrator bundles from `npm run build`. |

### Interaction Dependencies

- **`commitHumanReviewFiles()` callers (`src/orchestrator/main.ts:4193, 4226, 4248`)**: `human_review`, `complete`, and `--full-send` all funnel through `commitHumanReviewFiles(taskIds, cwd, true)` → `reportOrCreatePR(taskIds, branchName, cwd)`. All three automatically inherit body refresh with no duplicate logic.
- **Worktree-canonical `cwd`**: `reportOrCreatePR()` already receives `cwd` (the active checkout, i.e., worktree when `worktree: true`). Passing `cwd` into `resolveQaPrBody(taskIds, cwd)` ensures `tasks/<id>/pr-body.md` is read from the active worktree rather than a stale `REPO_ROOT` copy.
- **Fake `gh` shim in `tests/run-task-safety-helpers.ts:252`**: Currently the `/pulls/:n` branch does not check `method === "GET"`, so a `PATCH` request would silently fall into the `GET` mock unless an explicit `method === "PATCH"` branch is added first.
- **`tests/forge-rest.test.ts` host-propagation assertions**: `exerciseForgeCalls()` currently runs 5 forge functions and two tests assert `apiCalls.length === 5`; adding `updatePRBody` updates that count to `6` and `stubGh` must handle `PATCH` on `/pulls/7`.

### Data Model Changes

None.

## Validation Required

- [x] `npm run lint` — required for all changes (`oxlint --type-aware --deny-warnings`)
- [x] `npm run type-check` — required for all changes (`tsc -p tsconfig.json --noEmit`)
- [x] `npm test` — run the full unit test suite clean
- [x] `npm run build` — required because `src/orchestrator/forge.ts` and `src/orchestrator/main.ts` bundle into committed `dist/`
- [x] `npm run sync-templates:check` — required because `docs/pipeline-orchestrator.md` and `.claude/skills/canon-pipeline/SKILL.md` are `CANON_OWNED`
- [x] `npm run docs-refs-check` — required because docs and templates are modified

End-to-end tests, prerender/sitemap/feed, and migration runner are N/A per `docs/architecture.md` §Validation (CLI orchestrator with no UI, static-site, or schema-migration surface).

## Docs Impact

- `docs/pipeline-orchestrator.md` (and mapped mirror `templates/docs/pipeline-orchestrator.md` via `.canon/config.json` `docs_freshness.paths`) — listed in Affected Files for direct update by the implementer.
- `.claude/skills/canon-pipeline/SKILL.md` (and `CANON_OWNED` mirror `templates/.claude/skills/canon-pipeline/SKILL.md`) — listed in Affected Files for direct update by the implementer.
- `docs/codebase-map.md` — protected doc; its `src/orchestrator/forge.ts` row ("GitHub PR create, lookup, merge and proof REST calls") may warrant adding "update" during QA docs-freshness review.

## Known Risks

- **Fake `gh` shim false positive**: If `tests/run-task-safety-helpers.ts` did not gate `method === "PATCH"` before its generic `/pulls/:n` branch, `PATCH` calls would return fake `GET` JSON and exit 0 without verifying the payload or failure path. Mitigated by requiring an explicit `PATCH` branch with payload capture and failure injection.
- **Existing `--pr` idempotency tests without `pr-body.md`**: Three existing tests in `tests/run-task-safety-worktrees-pr.test.ts` (`1171`, `1322`, `1419`) run `--pr` against an existing open PR with no `pr-body.md` in the temp worktree. Skipping `PATCH` on fallback (AC-4) keeps those tests passing without clobbering, while asserting no `PATCH` is sent.
- **Unpinning `.pr-number` on `PATCH` failure**: If `die()` ran before `recordPinnedPRNumber(taskIds, openPR)`, a task whose PR was opened externally (without a prior `.pr-number` sidecar) would fail to record its PR number when `PATCH` errors. Pinning `.pr-number` before `updatePRBody()` (AC-5) prevents this.
- **Worktree vs main-checkout `pr-body.md`**: Reading `pr-body.md` from `REPO_ROOT` instead of `cwd` would send a stale pre-QA stub or miss worktree edits. Passing `cwd` to `resolveQaPrBody(taskIds, cwd)` avoids this.

## Human Test Plan

1. On a task that already has an open draft pull request, edit the task's pull-request summary file to add a new line or fix a note.
2. Re-run the command that pushes the task branch and manages its pull request.
3. Expected: The command pushes the branch, updates the open pull request's description on GitHub to match the edited summary file, and prints confirmation alongside the pull request URL.
4. Repeat on a task with an open pull request whose summary file is missing or still a placeholder template.
5. Expected: The command pushes the branch, leaves the existing pull request description on GitHub untouched, and prints a message explaining why the description was not updated.

---

## Spec Quality Checklist

- [x] Every AC states exactly how to verify it (not just "it works")
- [x] Affected Files uses exactly one `### Affected Files` heading under `## Design` and at most one per `## Amendment…` section (a behavior-only amendment needs none), with one file per row: comma-join extra paths for the same change in the first column, put notes in the Change column, and never put a second backticked token in a first-column note (directory entries ending in `/` are fine). Marking the spec done enforces this format, and canon re-checks it before planning and implementation. Each row has a specific change description.
- [x] Plan steps (fast tier) reference actual function/file names from the codebase (N/A — full-tier S task)
- [x] If this spec replaces existing behavior: frame it as one replacement ("replace X with Y; X must not exist after") and add a structural/grep AC when practical; use paired add/remove bullets only when true replacement framing doesn't fit (N/A — extends existing-PR branch rather than replacing a symbol)
- [x] Non-Goals rules out the most tempting scope expansions; back load-bearing exclusions with a positive scope-bound or grep AC, not prose "NOT" alone
- [x] Symbols named in ACs actually exist in the codebase (grep-verify before marking spec done)
- [x] Known Risks covers failure modes for the trickiest ACs
- [x] Human Test Plan uses product language only (no code, no file names)
- [x] Validation Required has at least one entry marked `- [x]` (not `- [ ]`). `- [ ]` is a placeholder; the spec author flips required checks to `- [x]` before marking spec done, deletes any placeholder that does not apply, and records the N/A reason in the spec. The orchestrator's code_review pre-flight blocks if no `[x]` items are present.
- [x] (Bug/flake fixes; N/A for features/refactors) *Problem* states the confirmed mechanism and how it was confirmed, with evidence matching the mechanism class (runtime-dependent mechanisms need executed confirmation), not merely a plausible cause; *Acceptance Criteria* includes a red-first regression-test AC or an explicit environment-bound and faithful-repro-impractical escape with a deterministic alternative
- [x] (Refactors; N/A for features/bug fixes) *Problem* records the correctness audit of each behavior declared preserved, with one outcome each (correct as-is, fixed deliberately (with its own AC), split into a separate task, or kept as a named quirk) stated before any "preserve" AC (N/A — bug fix)
- [x] *Judgment Calls* lists every judgment call the spec makes, each with its strongest alternative and a Decided by value (`Human` or `Author`), or says `None — <reason>`
