# Completion Summary: pr-refresh-existing-body — Refresh existing open PR body on canon run --pr

> For the human. This is what you need to know.

## What Changed

Re-running `canon run <id> --pr` on a task that already has an open draft PR now updates that PR's description on GitHub, instead of only pushing the branch and leaving the description stale. The new description comes from the `CANON_PR_BODY` environment variable if it is set, otherwise from the task's `pr-body.md`. If neither holds a real body (the file is missing, still the placeholder stub, or the run is a multi-task bundle), the existing description is left alone and the command prints why. A failed update stops the command with the PR number and the GitHub error, and the PR stays linked so `--ship` still works. The update replaces any edits made to the PR description directly on GitHub. The help text, README, pipeline docs and the canon-pipeline skill say so.

## Files Changed

- `src/orchestrator/forge.ts` — adds `updatePRBody()`, a body-only PATCH to the existing PR.
- `src/orchestrator/main.ts` — `reportOrCreatePR()` refreshes the body on the existing-PR path and skips it on fallback; updates its doc comment.
- `src/orchestrator/cli.ts` — `canon run --help` describes the refresh.
- `README.md` — `--pr` description mentions the refresh.
- `docs/pipeline-orchestrator.md` — documents the refresh, source precedence, GitHub-side overwrite and fallback skip.
- `templates/docs/pipeline-orchestrator.md` — synced mirror of the doc above.
- `.claude/skills/canon-pipeline/SKILL.md` — step 3 explains rerun behavior.
- `templates/.claude/skills/canon-pipeline/SKILL.md` — synced mirror of the skill above.
- `tests/forge-rest.test.ts` — unit tests for the PATCH call's arguments, payload keys, cleanup, failure shape and auth gating.
- `tests/run-task-safety-worktrees-pr.test.ts` — integration tests for body refresh, `CANON_PR_BODY` precedence, fallback and bundle skips, and failure pinning.
- `tests/run-task-safety-helpers.ts` — fake `gh` gets an explicit PATCH handler with payload capture and failure injection.
- `tests/run-task-ship-helpers.ts` — fake `gh` PR-read branch answers GET only.
- `dist/cli/index.js`, `dist/orchestrator/run-task.js` — rebuilt bundles.
- `docs/codebase-map.md` — QA docs-freshness edit: the `forge.ts` row now lists "update".

## How to Test

1. On a task with an open draft PR, add a line to `tasks/<id>/pr-body.md`.
2. Run `canon run <id> --pr`.
3. Expected: the PR description on GitHub matches the edited file. The output shows the existing-PR line with the PR URL, then "Updated PR #<n> body from …".
4. Replace `tasks/<id>/pr-body.md` with the placeholder stub (or delete it) and run `canon run <id> --pr` again.
5. Expected: the GitHub description is unchanged. The output says the existing body was left unchanged and why. The command exits successfully.
6. Set `CANON_PR_BODY` to a different text and run `canon run <id> --pr` with a populated `pr-body.md`.
7. Expected: the GitHub description matches `CANON_PR_BODY`, not the file.

## Test Results

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Reported by the implementer's handoff. Not re-run in QA. |
| `npm run type-check` | Pass | Reported by the handoff. Not re-run in QA. |
| `npm test` | Pass (handoff) | Handoff: 2530 tests, 2528 passed, 2 skipped by existing environment constraints, 0 failed. Not re-run in full in QA. See the note below. |
| `npm run build` | Pass (handoff) | Handoff: two consecutive builds produced identical output. |
| `npm run sync-templates:check` | Pass | Re-run in QA after the docs edit. |
| `npm run docs-refs-check` | Pass | Re-run in QA after the docs edit. |
| `tests/run-task-signals.test.ts` (QA) | Pass | 9 of 9 pass when run alone. The cold Codex review run reported one failure in this file and did not re-run it. The failure did not reproduce here. |

The cold Codex review run reported one failure in `run-task-signals.test.ts`, a file this diff does not touch. The handoff's full run reports zero failures. QA re-ran that file alone and it passed. QA did not re-run the full suite, so the full-suite result rests on the handoff.

## Human Verification Required

- Live GitHub check. Nothing in this session ran against a real open PR. The fake `gh` shim in the tests is the only evidence. Run the spec's Human Test Plan (steps 1–5 in `tasks/pr-refresh-existing-body/spec.md`) on a throwaway task before relying on it. Confirm the PR description on GitHub matches the file, including on a PR already marked ready for review.

## Proposed Changelog

- **`canon run --pr` refreshes the description of an existing open PR.** Re-running `--pr` now updates the PR's description on GitHub from `CANON_PR_BODY` or the task's `pr-body.md`, so a PR no longer keeps a stale description after you edit the file or QA regenerates it. The refresh replaces edits made to the description in the GitHub UI. If no real body is available (missing or placeholder `pr-body.md`, or a multi-task bundle), the existing description is left unchanged and the command says why. If the update fails, the command stops with the PR number and the GitHub error, and the PR stays linked for `--ship`.

## Judgment Calls to Confirm

- Operator output on an existing PR — keep `formatExistingPRMessage()` unchanged and add a second info line for updated vs. left unchanged; alternative: change `formatExistingPRMessage()` to include the refresh status in its own text.
- PATCH payload fields — send `{ body }` only, with no `title`, `base`, `draft` or `state`; alternative: also refresh the title from `status.json`.

## Decisions Made

- Refresh sources are `CANON_PR_BODY` first, then a populated single-task `tasks/<id>/pr-body.md` read from the active checkout. Both follow the `Human` judgment calls in the spec.
- The PR number is pinned to `.pr-number` before the PATCH, so a failed update still leaves `--ship` able to find the PR.
- The integration test fixture reads its stub body from the canonical stub file, so the stub test matches the real template check. Recorded as a deviation in the handoff; no AC impact.
- QA docs-freshness: the `forge.ts` row in `docs/codebase-map.md` now says "create, update, lookup, merge and proof REST calls". The other scanned docs either already match or don't describe the PR body path.

## Open Questions

None.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| nit | The block comment above `sidecarPathFor` in `src/orchestrator/main.ts` (around line 1287) still says `--pr` "can reuse the existing PR" and no longer tells the whole story. | untracked |
| nit | `recordPinnedPRNumber` runs early in `reportOrCreatePR()` (`src/orchestrator/main.ts`, around line 1327) and again at the end (around line 1346). The second call is a no-op. Remove one. | untracked |
| nit | No test covers `CANON_PR_BODY=""` on the refresh path. The code falls through correctly because `resolveCanonPrBody` returns null for an empty value. Add a case. | untracked |
| observation | The "Existing draft PR" banner also shows for PRs that are not drafts. This predates the task and sits outside its spec. Consider rewording later. | untracked |

## Quality Log

- Spec verdict: approved
- Human reroute?: No
- Dropped ACs: 0
- Validation gaps: 0
- Notes: One code_review pre-flight rejection for unescaped pipes in the handoff's Self-Check table, fixed in handoff iteration 1; the code review then approved with nits in one round.

## Root Cause

- execution: the handoff's Self-Check evidence put a literal `|` alternation inside a table cell, which split the row into extra cells and failed the code_review pre-flight. Fixed by escaping each pipe as `\|`.

Maintenance: lessons-learned.md plus this task’s fragment have 22 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
