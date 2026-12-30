# Completion Summary: exempt-node-modules-link-implement — Ignore canon's own node_modules link in implement checks

> For the human. This is what you need to know.

## What Changed

In a repo whose `.gitignore` has `node_modules/` (trailing slash), git lists canon's dependency link as an untracked file. Implement treated that link as your change. An implementer that changed nothing could pass the change gate, the block message told you to commit or discard the link, and `canon task accept <id> implement` refused without `--force`. Implement now ignores canon's own verified link in the change gate, its block message, the code-review revision check and accept. Auto-commit never commits the link: if the handoff's Changes table lists it, auto-commit stops before staging, names the row, and tells you to remove it. Rows for real files still commit, and an unlisted link is left out of the commit.

Two review rounds found a gap for workspaces that alias to another workspace. Both were fixed. A reroute prompt and docs that still told implementers to list every dirty path were fixed by hand after the final review round.

## Files Changed

- `src/orchestrator/worktree.ts` — shared link rule (`exemptNodeModulesPath`), the porcelain-entry filter, and the workspace verifier that continues past a failed same-destination probe
- `src/orchestrator/git.ts` — implement change set filtered before the gate's verdict, message and `--force` advice
- `src/orchestrator/phases/implement.ts` — ordinary revision status read filtered
- `src/task/index.ts` — implement accept's dirty-tree check filtered before its existing task-artifact classifier
- `src/orchestrator/main.ts` — shared rule used by existing gates; operator-accept predicate exported; auto-commit and review-entry retry filtered; listed-link abort before staging
- `src/orchestrator/prompts/templates/implement-reroute.md` — leaves canon's link out of the Changes table, except when a tracked link is removed (operator edit)
- `tests/run-task-prompts.golden.json` — regenerated for the reroute prompt change (operator edit)
- `tests/implement-change-gate.test.ts` — gate, message, reroute, accept advice, revision and narrowness cases
- `tests/codex-failure-reason.test.ts` — revision cases after a usage-limit continuation
- `tests/task-cli.test.ts` — real implement accept cases with root and workspace links
- `tests/run-task-safety-staging.test.ts` — operator acceptance, empty handoff, pre-staging refusal, unlisted links, retry, listed regular file, alias layout, printed-recovery cases
- `tests/run-task-safety-helpers.ts` — link-visible and alias fixtures; moved verifier import
- `tests/recovery-hints.test.ts` — registers the new listed-link hint
- `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` — exemption across implement checks; listed-link recovery
- `docs/patterns.md`, `docs/architecture.md` — reroute exception and pre-staging stop (operator edit)
- `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` — links need no cleanup before accept; listed-link recovery
- `dist/cli/index.js`, `dist/orchestrator/run-task.js` — rebuilt bundles

## How to Test

1. In a project whose `.gitignore` ends its dependencies-folder rule with a slash, and whose dependencies are installed, start a small task whose implementer finishes without changing anything.
2. Expected: canon stops at implement. The message does not mention the dependencies folder, and the accept command it prints includes the force option.
3. Run the printed accept command. Expected: it succeeds.
4. Start another task, commit its work by hand, list the changes in the handoff, and accept implement without the force option. Expected: it succeeds with no complaint about uncommitted files.
5. Start a third task whose handoff lists the dependencies folder alongside a real edit. Expected: canon stops before committing, names that row and says to remove it; nothing is committed. Remove the row and rerun. Expected: the real edit is committed and the dependencies folder is not.

## Test Results

Recorded by the implement phase and the operator's follow-up in `handoff.md`. QA did not re-run these checks.

| Check | Result |
|---|---|
| Lint (`npm run lint`) | Pass |
| Type-check (`npm run type-check`) | Pass |
| Unit tests (`npm test`) | Pass — 2,732 passed, 1 skipped, 0 failed (the skip is an environment-gated Linux doctor case) |
| Focused red-first selection | Pass — each red-first case failed on the pre-fix commit for the stated reason |
| Existing dependency-link gate selection (staging, worktree/PR, ship) | Pass — 37 passed, 0 skipped; AC-8 files have no removed assertions |
| Recovery hint registry (`tests/recovery-hints.test.ts`) | Pass |
| Build (`npm run build`) | Pass — bundles rebuilt; a second build matched byte-for-byte |
| Template mirrors (`npm run sync-templates:check`) | Pass |
| Docs references (`npm run docs-refs-check`) | Pass |
| AC-7 structural checks | Pass — one verifier definition; no forbidden entry-point imports |

## Human Verification Required

None. No validation row is `human_pending`.

Not confirmed by QA:

- The spec's Human Test Plan (the five steps under How to Test) has not been run against a real project.
- The residual auto-commit case from round 2 (R2-2) is not fixed in code. A path with a staged deletion and an untracked link still stops, and the printed remedy (commit by hand, then accept) is the working route. See Open Questions.

## Proposed Changelog

- **Implement no longer counts canon's own `node_modules` link as your change.** In a repo that ignores `node_modules/` with a trailing slash, canon's dependency link showed as an untracked file. An implementer that changed nothing could pass the change gate, the block message told you to commit or discard the link, and `canon task accept <id> implement` refused without `--force`. The gate, its message, the code-review revision check and accept now ignore canon's verified link. The block message prints the `--force` accept command when it is needed.
- **Auto-commit refuses a handoff row that names canon's link.** Instead of committing the link, it stops before staging, names the row and asks you to remove it. Rows for real files still commit.

## Judgment Calls to Confirm

- Accept with only the link dirty and an empty committed diff — still needs `--force`; the block message now prints it. Alternative: let accept pass without `--force`.
- A root `node_modules` symlink in a `worktree: false` run — exempted, as the existing gates do. Alternative: exempt it only in a distinct task worktree, so implement counts the project's own symlink.
- Workspace lookup warnings at the new call sites — none printed. Alternative: print them as the existing gates do.
- Revision check's treatment of non-exempt `node_modules` entries under `tasks/` — keeps its existing classifier, so they stay not meaningful. Alternative: count them as meaningful, as the gate does outside the running tasks' folders.

## Decisions Made

- The shared rule is `exemptNodeModulesPath` in `src/orchestrator/worktree.ts`, with a silent entry filter beside it. The porcelain path matcher stays private to that module. `main.ts` no longer defines the rule (AC-7).
- The verifier continues past a failed probe for an earlier workspace that resolves to the same destination. Returns `null` only after the loop. This fixed round 1 Finding 1.
- The listed-link abort runs before the first staging step, so nothing needs restoring.
- `operatorAcceptedImplement()` is exported so AC-5 can test it directly.
- The round 2 spec-gap verdict was closed by the operator, not by a reroute. The operator recorded `canon task accept … code_review` as `sanctioned` on 2026-12-30 (reason in `notes.md`), and then edited by hand: the reroute prompt and its golden snapshot, `docs/patterns.md` and `docs/architecture.md` (R2-1), and the listed-link abort text, which now prints the commit-by-hand-then-accept route (R2-2). Two tests follow that printed recovery. The operator's edits were checked by the suite run above; Codex reviewed them in two rounds with one finding each, and the final wording fix was not reviewed.

## Open Questions

- **Listed link with a staged deletion at the same path.** If a branch already tracks a `node_modules` link and the operator removes it with `git rm --cached`, the path shows as `D  node_modules` plus `?? node_modules`. Listing the deletion hits the abort, and removing the row fails the uncovered-staged-files check. Should auto-commit stage the deletion and leave the link out, or keep the abort and rely on the printed commit-by-hand route? Recommendation: keep the abort for now. It fails closed, and the printed route works. Revisit only if an operator hits it.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| scope | Reroute prompt, its golden snapshot, `docs/patterns.md` and `docs/architecture.md` were outside the spec's Affected Files. The operator edited them by hand after the round 2 spec-gap verdict (handoff Blocker `[scope]`). Listed so the Affected Files gap stays visible. | untracked |
| spec-gap | The listed-link abort has no case for a path that also has a staged deletion, so the printed remedy cannot succeed for that path. The operator's message now points to the manual route. Choice of fix is in Open Questions. | untracked |
| nit | Alias layout is covered only at the implement and auto-commit sites. QA-end, `human_review` and ship now exempt it too, with no test there. | untracked |
| nit | The alias fixture relies on `resolveWorkspaceDirs` returning `packages/a` before `packages/b`. `tests/run-task-safety-helpers.ts` does not assert that order. | untracked |
| nit | The recovery skill files the listed-link stop under "Implement changed no Affected Files". A heading keyed on the abort text would be easier to find. | untracked |
| nit | Unicode alias: `src/orchestrator/worktree.ts` matches NFC-normalized paths and probes the configured destination, not the path git reported. Reachable only on filesystems that keep NFC and NFD names distinct. Probe the reported spelling. | untracked |
| nit | A `./node_modules` or `node_modules/` row gets the generic "untracked on disk but git status did not report it (report this as a bug)" message rather than the listed-link stop. It fails closed. | untracked |
| nit | The listed-link abort names the path but not the table section. `### Changes` under `## Iteration` sections is also read. | untracked |
| nit | No test shows that a non-canon `node_modules` outside `tasks/` (wrong-target symlink, regular file) still counts as a meaningful revision change. | untracked |
| observation | Accept still follows a symlink at any path and treats one whose target is inside a task folder as a task artifact, while the gate judges by the entry's own path. Pre-existing, a spec Non-Goal, recorded in `notes.md`. | untracked |

## Quality Log

- Spec verdict: changes_requested
- Human reroute?: No
- Dropped ACs: 2
- Validation gaps: 0
- Notes: Spec review needed three changes_requested rounds before approval. Code review round 1 caught AC-1 and AC-10 missing for the workspace-alias layout. Round 2 ended in a spec-gap verdict, which the operator sanctioned and closed by hand.

## Root Cause

- execution: The workspace verifier returned on the first workspace whose destination matched, so an aliased workspace hid canon's link from the change gate and the auto-commit guard (code review round 1 Finding 1; AC-1, AC-10).
- spec-gap: Affected Files left out the bundled reroute prompt, its golden snapshot and the patterns and architecture docs, so reroute advice stayed stale after the link exemption (round 2 R2-1).
- spec-gap: The listed-link abort rule had no case for a path that also has a staged deletion, so the printed remedy cannot succeed there (round 2 R2-2).

Spec-review rounds were not classified here. The causes are in `spec-review-prior-1.md` and `spec-review.md`.

Maintenance: lessons-learned.md plus this task's fragment have 32 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
