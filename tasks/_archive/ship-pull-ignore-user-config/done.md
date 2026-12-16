# Completion Summary: ship-pull-ignore-user-config — Make the --ship post-merge pull independent of the user's git config

> For the human. This is what you need to know.

## What Changed

`--ship` and post-merge-sync run `git pull` on the local base to catch it up with origin. None of the three pulls said how to reconcile, so each one inherited the operator's git settings. With `pull.rebase` or `branch.<base>.rebase` set, git refused to pull whenever the main checkout had any unstaged tracked edit, even for a plain fast-forward. In practice `--ship` merged the PR and then stopped before archive and cleanup. All three pulls now run `git pull --no-rebase --ff-only --no-autostash origin <base>`. They fast-forward a base that is behind, keep unrelated uncommitted edits, and never rebase, merge, or leave an autostash behind. A base that has diverged from origin stops ship after the merge with the existing guidance (`git rebase --autostash origin/<base>`, then re-run ship). Before, that case created a merge commit with `pull.rebase=false`, rebased silently with `pull.rebase=true`, and stopped with no guidance when neither was set. Stop and failure messages print the command canon actually runs. Post-PR review also found that a merged-cleanup retry could delete worktree-only task edits after a stop. Cleanup now refuses before archive and teardown when a worktree task-folder file differs from the main checkout's copy. The refusal names each file and says how to keep or discard it, and the worktree stays on disk.

## Files Changed

- `src/orchestrator/main.ts` — the post-merge pull and the merged-path fast-forward use the pinned argv; stop and failure messages name the command; new pre-archive refusal in the merged-live cleanup (`checkUnarchivedShipEdits` caller).
- `src/task/index.ts` — post-merge-sync pull uses the same argv; comment updated.
- `dist/orchestrator/run-task.js` — rebuilt bundle.
- `dist/cli/index.js` — rebuilt bundle (post-merge-sync).
- `tests/run-task-ship-worktree-state-2.test.ts` — red-first regressions for AC-2, AC-3, AC-4, A-1 and A-2; R2 and AC-21 shims updated to the new argv.
- `tests/run-task-ship-worktree-state.test.ts` — merged-cleanup test updated to assert the refusal keeps omitted task edits.
- `tests/task-cli.test.ts` — post-merge-sync regression test (AC-5).
- `docs/pipeline-orchestrator.md` — "Base fast-forward" names the new command; the `--ship` recovery text describes the keep/discard refusal.
- `templates/docs/pipeline-orchestrator.md` — synced mirror.
- `.claude/skills/canon-pipeline/recovery.md` — post-merge-sync symptom line names the new command.
- `templates/.claude/skills/canon-pipeline/recovery.md` — synced mirror.

## How to Test

1. On a machine where git pulls with rebase (`git config pull.rebase true`), take a task to the point where its PR is open and ready to ship. Leave an uncommitted edit in one of that task's files in the main checkout. Ship it.
2. Expected: the PR merges, the task is archived with your edit included, and ship finishes without stopping after the merge.
3. Make a local commit on the base that origin doesn't have. Ship an open PR with `--allow-divergent-base`.
4. Expected: the PR merges, then ship stops after the merge. The message names `git pull --no-rebase --ff-only --no-autostash origin main` and tells you to run `git rebase --autostash origin/main` and re-run ship. The base has no merge commit from canon, and its tip is unchanged by ship. Running those steps finishes cleanup.
5. After a stop like step 4, edit a task-folder file in the task's worktree (not the main checkout) and leave it uncommitted. Rebase as the stop message says and re-run ship.
6. Expected: ship refuses before archiving. It lists the worktree file that differs, and says to copy it into the main checkout or discard it. The worktree and your edit are still on disk.

## Test Results

Carried from `handoff.md` (Validation Outcomes, implement phase). QA did not re-run these checks.

| Check | Result | Notes |
|---|---|---|
| Focused ship, worktree and task CLI suites | Pass | 246 tests across `tests/run-task-ship-worktree-state.test.ts`, `tests/run-task-ship-worktree-state-2.test.ts`, `tests/task-cli.test.ts` |
| `npm test` | Pass | 2,523 tests; 2,521 passed, 2 skipped, 0 failed |
| `npm run lint` | Pass | |
| `npm run type-check` | Pass | |
| `npm run build` | Pass | Fresh build; both bundles contain the pinned argv and the A-2 guard |
| `npm run sync-templates:check` | Pass | |
| `npm run docs-refs-check` | Pass | |
| `git diff --check` | Pass | |
| Red-first AC-2, AC-3, AC-4, AC-5 | Pass (post-fix) | Pre-fix failures recorded in `handoff.md` (Red-First Evidence) against `e613554038ef4464fa4e49056d6ca5561ad7876e` |
| Red-first A-1, A-2 | Pass (post-fix) | Pre-fix failures recorded in `handoff.md` against `42c6743de9c60d1edd586cad93fb930d83ba86bc` |

No `deferred_by_spec` rows.

## Human Verification Required

None. The latest Validation Outcomes table in `handoff.md` has no `human_pending` checks.

Pre-merge checklist, not confirmed by QA:

- [ ] Version correct: the bump tier is decided at the release step, not here.
- [ ] Changelog updated: the proposed entry below is text only; the human finalizes it.
- [ ] PR body current: the draft is in `tasks/ship-pull-ignore-user-config/pr-body.md`; it is not posted.
- [ ] Final CI/CD checks green: CI has not run for this change.
- [ ] Final diff matches spec intent: code review marked every AC Met, but QA did not re-read the diff.

## Proposed Changelog

### Fixed

- **`--ship` no longer stops after a merge when your git config makes `git pull` refuse.** With `pull.rebase` or `branch.<base>.rebase` set, the base pull refused whenever the main checkout had unstaged edits, so ship stopped after the PR merged and archive and cleanup did not run. The base pull now never rebases, merges, or autostashes. A base that has diverged from origin stops ship with the rebase steps instead of creating a merge commit or rebasing silently.
- **A `--ship` retry no longer deletes task edits that exist only in the worktree.** After a stop, cleanup now refuses before archiving when a task-folder file in the worktree differs from the main checkout's copy. The refusal names each file and says how to keep or discard it, and the worktree stays on disk.

## Judgment Calls to Confirm

- Size and delicacy — chosen: S, not delicate; alternative: delicate, as several earlier ship tasks were. The change is three argument lists, message text, and one refusal in merged-live cleanup. Each failure mode is an existing, tested refusal path.

## Decisions Made

- Flags for all three pulls are `--no-rebase --ff-only --no-autostash`, not `--no-rebase --ff` on the post-merge pull. A diverged base stops rather than gaining a merge commit that the archive push would publish. This was decided by the human in the spec.
- All three base pulls were fixed, not only the post-merge pull. The repro showed `--ff-only` alone still refuses a dirty tree under `pull.rebase=true`.
- `--no-autostash` was added after post-PR review (spec amendment A-1). With `merge.autostash=true` and `rebase.autostash=false`, the pull exited 0, left a conflicted file, and parked the edit in a stash entry.
- A-2 uses mechanism (b), stop before teardown, not carrying the edits across the stop. Ignored differing additions are excluded from the refusal so R4's warn-and-complete behavior stays.
- Docs freshness scan: `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`, `.claude/skills/canon-pipeline/recovery.md` and the `docs/` tree have no remaining reference to the old base-pull commands. The worktree task-branch hint in `src/orchestrator/main.ts` and `docs/release-process.md` are exempt per the spec. QA made no doc edits.

## Open Questions

- Should the A-2 guard's fail-open gap (below, first nit) be closed before merge, or ship as a follow-up? The reviewer marked it non-blocking. Closing it means an unreadable worktree stops cleanup, and AC-18 changes with it.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| nit | `src/orchestrator/main.ts` (`checkUnarchivedShipEdits`, around line 2892): if worktree inspection errors, the guard warns and returns empty arrays, so cleanup can proceed and remove unverified task edits. Propagate the error and stop before teardown; AC-18 in `tests/run-task-ship-worktree-state-2.test.ts` pins warn-and-proceed today. | dropped |
| nit | `src/orchestrator/main.ts` (A-2 discard hint, around lines 3390–3392): `rm -f --` leaves a staged entry for an untracked addition that is also staged in the worktree index, so a retry may refuse again. Use `git rm -f` or add a note. | dropped |
| nit | `src/orchestrator/main.ts` (around line 3384): `!ignoredAdditions.includes(rel)` is an array scan; a `Set` is cleaner. | dropped |
| nit | `src/orchestrator/main.ts` A-2 guard: the `M` case (an ignored but force-tracked modified file) has no test. | dropped |
| nit | `handoff.md` Changes row for `tests/task-cli.test.ts` describes carried-forward coverage. The reviewer found it accurate; no action needed. | dropped |
| observation | Isolate the ship test helpers from the operator's global git config (a spec non-goal). The AC-8 failure reproduced only with `pull.rebase=true` on the host, so the suite still depends on the machine's git config. | dropped |
| nit | CodeRabbit on the final head: the skill does not say ignored task-folder files are unprotected by the merged-cleanup stop, and the discard hint restores tracked paths before removing additions. | #226 |

## Quality Log

- Spec verdict: changes_requested (first spec_review round, `tasks/ship-pull-ignore-user-config/.canon-run.log`). This corrects the earlier `approved` entry, which recorded the latest verdict.
- Human reroute?: Yes. Post-PR review findings (A-1 autostash, A-2 worktree edit loss) led to a human-amended spec and an implement reroute.
- Dropped ACs: 0
- Validation gaps: 0
- Notes: S-size fix; the reroute came from post-PR review of the amended spec; code review ended approved_with_nits with no unmet ACs.

## Root Cause

- spec-gap: the first spec pinned only the rebase and ff keys, so `merge.autostash=true` could make a pull exit 0 with a conflicted file (A-1).
- spec-gap: a Non-Goal left the stop-before-carry ordering alone, so a retry after a site 1 stop could tear down worktree-only edits (A-2).
- spec-gap: spec-review blocking findings on amendment A-2: its expected outcomes conflicted across the two allowed mechanisms, and the Finding 2 evidence sat under Amendment, not Problem.
- context-conflicting: amendment A-1 conflicted with the still-active Decision and AC-1 argv, and Known Risks said `merge.autoStash` stays inherited.
- execution: handoff tables carried unescaped `|` inside regex patterns, so the pre-flight rejected the handoff until iteration 1 escaped them.

Maintenance: lessons-learned.md plus this task’s fragment have 21 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
