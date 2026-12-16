# Completion Summary: ship-pull-ignore-user-config — Make the --ship post-merge pull independent of the user's git config

> For the human. This is what you need to know.

## What Changed

`--ship` runs `git pull` in three places to bring the local base up to date with origin. None of them said how to reconcile, so each one inherited the operator's git settings. With `pull.rebase` or `branch.<base>.rebase` set, git refused to pull whenever the working tree had any unstaged tracked edit, even for a pull that would have been a plain fast-forward. In practice, `--ship` merged the PR and then stopped before archive and cleanup. All three pulls now run with `--no-rebase --ff-only`, so they fast-forward when the base is behind, keep unrelated uncommitted edits, and never rebase or create a merge commit. A base that has diverged now stops ship with the existing rebase steps (`git rebase --autostash origin/<base>`, then re-run ship). Before, that case created a merge commit with `pull.rebase=false`, rebased silently with `pull.rebase=true`, and stopped with no guidance when neither was set. The stop and failure messages now print the command canon actually runs.

## Files Changed

- `src/orchestrator/main.ts` — post-merge pull and merged-path fast-forward use `pull --no-rebase --ff-only origin <base>`; stop and failure messages name that command.
- `src/task/index.ts` — post-merge-sync pull uses the same argv.
- `dist/orchestrator/run-task.js` — rebuilt bundle.
- `dist/cli/index.js` — rebuilt bundle (post-merge-sync).
- `tests/run-task-ship-worktree-state-2.test.ts` — new regression tests (AC-2 to AC-4); the R2 and AC-21 shims updated to the new argv.
- `tests/task-cli.test.ts` — new post-merge-sync regression test (AC-5).
- `docs/pipeline-orchestrator.md` — "Base fast-forward" names the new command.
- `templates/docs/pipeline-orchestrator.md` — synced mirror.
- `.claude/skills/canon-pipeline/recovery.md` — post-merge-sync symptom line names the new command.
- `templates/.claude/skills/canon-pipeline/recovery.md` — synced mirror.

## How to Test

1. On a machine where git is set to rebase on pull (`git config pull.rebase true`), take a task to the point where its PR is open and ready to ship. Leave an uncommitted edit in one of that task's files in the main checkout. Ship it.
2. Expected: the PR merges, the task is archived with your edit included, and ship finishes without stopping after the merge.
3. Make a local commit on the base that origin doesn't have. Ship an open PR with `--allow-divergent-base`.
4. Expected: the PR merges, then ship stops and says to run `git rebase --autostash origin/main` and re-run ship. The base has no merge commit from canon, and its tip is unchanged by ship. Running those steps finishes cleanup.

## Test Results

Carried from `handoff.md` (Re-run validation, Iteration 1). QA did not re-run these checks.

| Check | Result |
|---|---|
| `npm run lint` | Pass (implement phase, handoff.md) |
| `npm run type-check` | Pass (implement phase, handoff.md) |
| `npm test` | Pass (implement phase, handoff.md): 2,520 tests; 2,518 passed, 2 skipped, 0 failed |
| `npm run build` | Pass (implement phase, handoff.md): `git diff --exit-code -- dist/` clean after a fresh build |
| `npm run sync-templates:check` | Pass (implement phase, handoff.md) |
| `npm run docs-refs-check` | Pass (implement phase, handoff.md) |
| `git diff --check` | Pass (implement phase, handoff.md) |
| Red-first AC-2 to AC-5 | Pre-fix failures recorded in handoff.md against `e613554`; post-fix pass |

## Human Verification Required

No `human_pending` checks remain in handoff.md. Before merge, these pre-merge checklist items are not confirmed by QA:

- [ ] Version correct: the bump tier is decided at the release step, not here.
- [ ] Changelog updated: the proposed entry below is text only; the human finalizes it.
- [ ] PR body current: the draft is in `tasks/ship-pull-ignore-user-config/pr-body.md`; it is not posted.
- [ ] Final CI/CD checks green: CI has not run for this change.
- [ ] Final diff matches spec intent: code review marked every AC Met, but QA did not re-read the diff.

## Proposed Changelog

- **`--ship` no longer stops after a merge when your git config makes `git pull` refuse.** With `pull.rebase` or `branch.<base>.rebase` set, the post-merge pull refused whenever the main checkout had unstaged edits, so ship stopped after the PR merged and archive and cleanup did not run. The base pull now never rebases or creates a merge commit. A base that has diverged from origin stops ship with the rebase steps instead of creating a merge commit or rebasing silently.

## Judgment Calls to Confirm

- Size and delicacy — chosen: S, not delicate; alternative: delicate, as several earlier ship tasks were. The change is three argument lists and message text, and each failure mode is an existing tested refusal path.

## Decisions Made

- Flags for all three pulls are `--no-rebase --ff-only`, not `--no-rebase --ff` on the post-merge pull. A diverged base stops rather than gaining a merge commit that the archive push would publish. This was decided by the human in the spec.
- All three base pulls were fixed, not only the post-merge pull. The repro showed `--ff-only` alone still refuses a dirty tree under `pull.rebase=true`.
- Docs freshness scan: `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md`, `.claude/skills/canon-pipeline/recovery.md` and the `docs/` tree have no remaining reference to the old pull commands. The worktree task-branch hint and `docs/release-process.md` pulls are exempt per the spec. QA made no doc edits.

## Open Questions

None.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| nit | `src/task/index.ts:1338` still says `git pull --ff-only` errors on real conflicts. Update the comment to name the new command (the spec's Affected Files row asked for this). | untracked |
| nit | `tests/run-task-ship-worktree-state-2.test.ts` (around line 151): the default-config AC-8 case was replaced by the rebase-config loop. The plain-config case now lives only in other ship tests. Restore it or record why it is not needed. | untracked |
| observation | Isolate the ship test helpers from the operator's global git config (a spec non-goal). The AC-8 failure only reproduced on a machine with `pull.rebase=true`, so the suite still depends on the host's git config. | untracked |

## Quality Log

- Spec verdict: approved
- Human reroute?: No
- Dropped ACs: 0
- Validation gaps: 0
- Notes: S-size fix. The one changes_requested round in code review was a handoff pre-flight rejection for unescaped pipes, fixed in iteration 1; final verdict approved_with_nits.

## Root Cause

- execution: handoff tables carried unescaped `|` inside regex patterns, so the pre-flight rejected the handoff until Iteration 1 escaped them.

Maintenance: lessons-learned.md plus this task’s fragment have 21 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
