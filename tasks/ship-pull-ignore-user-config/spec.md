# Spec: ship-pull-ignore-user-config — Make the --ship post-merge pull independent of the user's git config

> Written by: Claude | Review by: spec reviewer
> Status: draft

## Problem

canon runs `git pull` in three places to bring a local base up to date with `origin/<base>`:

1. **Post-merge pull.** In `mergeOpenPRsAndPull` (`src/orchestrator/main.ts`), after `--ship` merges one or more open PRs in the current run: plain `git pull origin <base>`.
2. **Merged-path fast-forward.** In `assertLocalBaseInSyncWithOrigin` (`src/orchestrator/main.ts`), when the base is strictly behind: `git pull --ff-only origin <base>`.
3. **post-merge-sync.** In `taskPostMergeSync` (`src/task/index.ts`), when the base is strictly behind: `git pull --ff-only origin <base>`.

None of them passes `--no-rebase`, so all three inherit the operator's rebase config (`pull.rebase`, `branch.<base>.rebase`). With rebase configured, git refuses to pull while the working tree has any unstaged tracked change. It refuses even when the pull would be a no-op or a pure fast-forward, and even when `--ff-only` is on the command line. canon allows such dirt at all three sites:

- Open-PR ship allows uncommitted main-checkout edits in task folders when no carry is pending.
- Merged cleanup archives the main checkout's task folder, including edits already there.
- post-merge-sync deliberately has no blanket dirty-tree check.

The pull then fails with `cannot pull with rebase: You have unstaged changes`. At site 1, ship stops with `--ship stopped after the PR merge succeeded: git pull origin <base> failed: …`; the PR is merged, but archive and cleanup wait for the operator to step in. At sites 2 and 3, ship or post-merge-sync refuses with the git error.

Site 1 also inherits the operator's choice of how to reconcile a diverged base. When the local base is ahead of origin before the merge (reachable through `--allow-divergent-base`, which bypasses `verifyBaseDivergence` at `--ship`), the merge on origin leaves the base both ahead and behind. What happens next depends on config:

| Operator's config | What the post-merge pull does today |
|---|---|
| None set | Refuses ("Need to specify how to reconcile divergent branches"); ship stops after the merge |
| `pull.rebase=false` | Creates a merge commit, which the archive push then publishes |
| `pull.rebase=true` | Rebases the local commits |

Sites 2 and 3 already refuse divergence through `--ff-only`, and canon's `--pr`/`--push` scaffold-push hint states that canon will not push a merge commit created by a plain pull.

**Mechanism confirmed by executed repro.**

- **canon test.** On a machine whose global git config has `pull.rebase=true`, the existing test "AC-8: main task dirt is archived for a clean worktree" in `tests/run-task-ship-worktree-state-2.test.ts` fails against the pre-fix code with `--ship stopped after the PR merge succeeded: git pull origin main failed: error: cannot pull with rebase: You have unstaged changes.` The same test passes with `GIT_CONFIG_GLOBAL=/dev/null`.
- **Throwaway git repos** (git 2.56.1, `GIT_CONFIG_GLOBAL=/dev/null`):
  - A plain `git pull` on a diverged base exits 128 with "Need to specify how to reconcile divergent branches". The current default config therefore refuses rather than merges.
  - On a base that is only behind, with a dirty tracked file and `pull.rebase=true`, `git pull --ff-only` still exits 128 with "cannot pull with rebase: You have unstaged changes".
  - In the same state, `git pull --no-rebase --ff-only` fast-forwards and keeps the dirty edit.

**Mechanisms confirmed after the first PR review (amendment round 1).**

- **Inherited autostash (A-1), executed repro.** This was run in a throwaway repo with git 2.56.1.
  - Config: `pull.rebase=true`, `merge.autostash=true`, `rebase.autostash=false`.
  - Setup: a dirty tracked file that the incoming fast-forward also changes.
  - Result: `git pull --no-rebase --ff-only origin main` exits 0. It prints "Created autostash" and "applying them resulted in conflicts", and leaves the file `UU` with an `autostash` entry in `git stash list`.
  - Effect: at sites 1 and 2, ship would treat this as success and continue with a conflicted main checkout.
- **Worktree-only edits lost after a site 1 stop (A-2), deterministic code trace.**
  - Trigger values: an open-PR ship with `--allow-divergent-base`, a live worktree with uncommitted task-folder edits, and a local base with one unpushed commit.
  - The pull refuses, and `pullFailed` returns through `stopShip` in `src/orchestrator/main.ts` (around line 3490). That happens before the `carryCandidates` block (around line 3498), so the carry never runs.
  - The operator rebases as the guidance says and re-runs `--ship`. The task then takes the `mergedLive` path (around line 3371). There, `checkUnarchivedShipEdits` (around lines 2865–2882) only warns about the differing worktree edits.
  - Ship archives the main checkout's folder, and `git worktree remove --force` (`src/orchestrator/worktree.ts:449`) deletes the worktree with the edits.
  - Every branch is fixed on these inputs. The A-2 red-first test is the executed confirmation.

## Decision

Replace the argv at all three pull sites with `git pull --no-rebase --ff-only origin <base>`. After the change, every pull canon runs on a base:

- fast-forwards when the base is behind, keeping unrelated uncommitted edits as git normally does;
- refuses a diverged base, whatever the operator's `pull.rebase`, `branch.<base>.rebase`, `pull.ff` or `merge.ff` settings say;
- never rebases and never creates a merge commit.

At site 1 a diverged base now always stops after the merge, through the existing `pullFailed` stop path. Its resume guidance already says to run `git rebase --autostash origin/<base>` in the main checkout and re-run `--ship`, which then takes the merged path.

Every message that names one of these pulls names the command canon actually ran:

- the site 1 stop message (`--ship stopped after the PR merge succeeded: git pull … failed`);
- the site 2 failure messages.

The docs and skill text that quote the pull command change with them.

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Flags for all three pulls | `--no-rebase --ff-only` | `--no-rebase --ff` on the post-merge pull (merge when diverged) | git's real default refuses a diverged pull, and canon states it will not push a merge commit from a plain pull. `--ff` would add a merge commit that the archive push publishes without checking. `--ff-only` keeps canon's "never reconcile divergence automatically" rule and matches the other two sites. | `Human` |
| Fix all three pulls, not just the post-merge one | All three | Post-merge pull only (the original scope) | The repro shows `--ff-only` does not stop `pull.rebase=true` from refusing a dirty tree, so sites 2 and 3 have the same bug in situations canon allows. | `Human` |
| Name the real command in failure messages | Update the site 1 stop message and the site 2 messages | Leave the text as is | An operator who reruns a printed `git pull origin <base>` by hand gets their own config's pull, which may be the very failure canon just avoided. | `Human` |
| Size and delicacy | S, not delicate | Delicate, as several earlier ship tasks were | The change is three argument lists plus message text. Each failure mode is an existing, tested refusal path. It touches no phase routing, gate logic or worktree creation and cleanup. | `Author` |

## Non-Goals

- **Isolating tests from the operator's global git config** (HOME / `GIT_CONFIG_GLOBAL` isolation in the ship helpers). The new tests set the relevant config in their own fixture checkout.
- **Changing the operator-facing hint that suggests `git -C <worktree> pull --ff-only origin <task-branch>`** for a worktree behind its task branch (in the `--ship` worktree checks in `src/orchestrator/main.ts`). It is printed advice for the task branch, not a pull canon runs on a base.
- **Letting the open-PR divergence gate accept canon-safe ahead commits** (backlog item R1).
- **Changing when any of the three pulls runs**, or the stop and resume logic around them. Only argv and message text change. AC-7 enforces this.
- **Fixing the existing refusal when uncommitted edits overlap files the incoming fast-forward changes.** That refusal is git's and does not depend on config.

## Acceptance Criteria

- [ ] AC-1: Replace the argv at all three pull sites with `pull --no-rebase --ff-only origin <base>`. Verify: in `src/`, every `'pull'` argv passed to git (`gitSafe`/`runGit`) is exactly `'pull', '--no-rebase', '--ff-only', 'origin', <base>`. A grep of `src/` for `'pull', 'origin'` and `'pull', '--ff-only'` returns no matches.
- [ ] AC-2 (red-first, site 1 dirt): add a test in `tests/run-task-ship-worktree-state-2.test.ts`, next to the existing AC-8 case. It reproduces "AC-8: main task dirt is archived for a clean worktree" with rebase configured in the fixture's local checkout, set after fixture creation (the fixture pins `pull.rebase false` by default). Run it once with `pull.rebase true` and once with `branch.main.rebase true`. Assert what AC-8 asserts: ship exits 0, the output does not contain `--ship stopped after the PR merge succeeded`, and the main-checkout edit is in the archived task folder. Verify red-first: on the pre-fix code it fails with `cannot pull with rebase` in the stop message.
- [ ] AC-3 (red-first, site 1 divergence): add a test in which the local base has an unpushed commit (for example via `commitLocalShipBase`) and ship runs an open PR with `--allow-divergent-base`. Set `pull.rebase false` (explicit merge config) in the fixture's local checkout. Assert:
  - ship exits non-zero with `--ship stopped after the PR merge succeeded` and the base-rule guidance naming `git rebase --autostash`;
  - the stop message names `git pull --no-rebase --ff-only origin main`;
  - the local base tip equals its pre-ship tip (no merge commit, no rebase);
  - origin's base has no merge commit from canon and does not contain the unpushed commit.

  Verify red-first: on the pre-fix code, the pull creates a merge commit and the test fails on the base-tip assertion.
- [ ] AC-4 (red-first, site 2): add a ship test on the merged path in which the local base is strictly behind `origin/<base>`, rebase is configured (`pull.rebase true`) in the local checkout, and the main checkout has an uncommitted tracked edit that merged cleanup otherwise accepts (for example an edit to the shipped task's folder). Assert that ship fast-forwards the base and completes (exits 0, the task is archived). Verify red-first: on the pre-fix code ship refuses before the gate with `cannot pull with rebase`.
- [ ] AC-5 (red-first, site 3): add a test in `tests/task-cli.test.ts` next to the existing post-merge-sync tests. Set up a base strictly behind origin, `pull.rebase true` in the repo, and a dirty tracked file that the incoming commit does not touch. Assert that `taskPostMergeSync()` succeeds, the base equals `origin/<base>`, and the dirty edit survives. Verify red-first: on the pre-fix code it throws.
- [ ] AC-6: update the existing tests that match the old argv or message text, keeping each test's original purpose:
  - the R2 shim (`"$*" = "pull origin main"`);
  - the AC-21 `git pull --ff-only` shim and its step label.

  Each failure-forcing shim must still be what produces the failure. Verify: each updated test fails if its shim condition is changed so it never matches. Preferably make it a lasting guard, for example an assertion on a marker the shim branch writes.
- [ ] AC-7 (scope bound): the only non-test changes under `src/` are the three argvs and the failure-message text that names them. Verify by reading the diff of `src/`: no change to control flow, conditions or other strings.
- [ ] AC-8: update the docs and skill text that quote these pulls to the new command:
  - `docs/pipeline-orchestrator.md` §"Base fast-forward";
  - `.claude/skills/canon-pipeline/recovery.md` (the post-merge-sync symptom line).

  Both are canon-managed; run `npm run sync-templates` and confirm their `templates/` mirrors match. Verify: `npm run sync-templates:check` passes, and a grep of `docs/`, `templates/` and `.claude/skills/` for `pull --ff-only origin` and `git pull origin <base>` finds no reference to one of these three pulls. `docs/release-process.md` and the worktree task-branch hint are exempt.
- [ ] AC-9: rebuild `dist/` with `npm run build`. Verify: `npm run build && git diff --exit-code -- dist/` is clean after commit.

## Design

### Affected Files

| File | Change |
|---|---|
| `src/orchestrator/main.ts` | Sites 1 and 2: argv to `pull --no-rebase --ff-only origin <base>`; the site 1 stop message and the site 2 failure messages name the new command |
| `src/task/index.ts` | Site 3: argv to `pull --no-rebase --ff-only origin <base>`; update the adjacent comment that names the old command |
| `dist/orchestrator/run-task.js` | Rebuilt bundle (sites 1 and 2) |
| `dist/cli/index.js` | Rebuilt bundle (site 3, which the CLI bundles from `src/task/index.ts`) |
| `tests/run-task-ship-worktree-state-2.test.ts` | Add the AC-2, AC-3 and AC-4 tests; update the R2 and AC-21 shims and the AC-21 step label |
| `tests/task-cli.test.ts` | Add the AC-5 post-merge-sync test |
| `tests/run-task-ship-helpers.ts` | Only if needed: a small helper to set local git config or to make a shim's firing observable |
| `docs/pipeline-orchestrator.md` | §"Base fast-forward": name `git pull --no-rebase --ff-only` |
| `templates/docs/pipeline-orchestrator.md` | Synced mirror |
| `.claude/skills/canon-pipeline/recovery.md` | post-merge-sync symptom line: new command |
| `templates/.claude/skills/canon-pipeline/recovery.md` | Synced mirror |

### Implementation Notes (non-binding; owned by plan/implement)

- `makeGitFixture` in `tests/run-task-ship-helpers.ts` now pins `pull.rebase false` in the fixture's local checkout. The new tests override it after fixture creation with `git -C <localDir> config …`.
- The AC-21 shim currently matches the argv prefix `"${1:-} ${2:-}" = "pull --ff-only"`. After the change, the argv starts `pull --no-rebase`, so match the full new argv instead.
- The merged-path fixture (`prepareWorktreeShipFixture(…, { merged: true, syncBase: false })`) leaves the local base behind. That fits AC-4.
- Confirm which dist bundle carries `src/task/index.ts` by grepping `dist/` after the build; list any additional rebuilt artifact in Affected Files before committing.

### Interaction Dependencies

- `stopShip` and its `shipMergedBaseRequirement` guidance are the site 1 recovery path for a diverged base. Re-running `--ship` after `git rebase --autostash origin/<base>` takes the merged path, which goes through site 2.
- The archive push (`commitArchiveChanges`) can no longer receive a merge commit from site 1.
- `.canon/hooks/post-merge.sh` runs after site 1; nothing changes there.

### Data Model Changes

None.

## Validation Required

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test` — full suite
- [x] `npm run build` — `dist/` must match a fresh build
- [x] `npm run sync-templates:check`
- [x] `npm run docs-refs-check`

End-to-end, prerender and migration checks are N/A per `docs/architecture.md` §Validation.

## Docs Impact

`docs/pipeline-orchestrator.md` (and its `templates/docs/` mirror) is edited by AC-8. QA should confirm that nothing else in the protected docs describes the post-merge pull as merging or as following the operator's config.

## Known Risks

- **Behavior change for `--allow-divergent-base` users with merge or rebase config.** Today, `pull.rebase=false` gets a published merge commit and `pull.rebase=true` gets a silent rebase. Both now stop after the merge with rebase guidance. This is intended, since it matches git's default and canon's rule against reconciling divergence, but an operator who relied on the old behavior sees a new stop. The PR is already merged at that point, and the documented resume path completes cleanup.
- **Test-shim coupling.** Shims match exact argv strings. A shim that silently stops matching lets a failure-path test pass for the wrong reason. AC-6 requires each updated shim to be shown to fire.
- **AC-4 dirt choice.** The merged path refuses some kinds of main-checkout dirt for its own reasons. The test must use dirt that merged cleanup accepts, or a refusal could be mistaken for the bug.
- **Other config that affects `git pull`.** Rebase vs. merge, fast-forward policy and autostash are pinned on the command line (`--no-rebase --ff-only --no-autostash`). Other settings such as `merge.verifySignatures` stay inherited.
- **A-2 mechanism choice.** Preserving the carry across the stop touches the carry and mismatch checks. Stopping before teardown adds a refusal on the merged retry path, which an operator must then resolve by hand. Either choice must leave the existing merged-cleanup tests (for example R4, the warning about a differing ignored main file) passing, or update them deliberately.

## Human Test Plan

1. On a machine whose git is set to rebase on pull, take a task to the point where its PR is open and ready to ship, and leave an uncommitted edit in one of that task's notes in the main checkout.
2. Ship it.
3. Expected: the PR merges, the task is archived with your edit included, and ship finishes without stopping after the merge.
4. With a local base that has a commit the remote doesn't, ship an open PR with the divergent-base override.
5. Expected: the PR merges, then ship stops and tells you to rebase the base and re-run ship. Running those steps finishes cleanup, and no merge commit appears on the base.

---

## Spec Quality Checklist

- [x] Every AC states exactly how to verify it (not just "it works")
- [x] Affected Files uses exactly one `### Affected Files` heading under `## Design`, one file per row, each with a specific change description.
- [x] Plan steps (fast tier) reference actual function/file names from the codebase — N/A (full tier)
- [x] If this spec replaces existing behavior: framed as one replacement with a grep AC (AC-1)
- [x] Non-Goals rules out the most tempting scope expansions; the load-bearing scope bound is AC-7
- [x] Symbols named in ACs actually exist in the codebase (`mergeOpenPRsAndPull`, `assertLocalBaseInSyncWithOrigin`, `taskPostMergeSync`, `stopShip`, `shipMergedBaseRequirement`, `commitArchiveChanges`, `commitLocalShipBase`, `prepareWorktreeShipFixture`, `makeGitFixture`, `verifyBaseDivergence`)
- [x] Known Risks covers failure modes for the trickiest ACs
- [x] Human Test Plan uses product language only
- [x] Validation Required has at least one entry marked `- [x]`
- [x] (Bug fix) *Problem* states the confirmed mechanism with executed repros; AC-2 through AC-5 are red-first
- [x] (Refactors) N/A
- [x] *Judgment Calls* lists every judgment call with its strongest alternative and Decided by

## Amendment

Post-PR review of [tstraub89/canon-ai#225](https://github.com/tstraub89/canon-ai/pull/225) found two problems. This amendment supersedes the following parts of the original spec:

- **The pull command, wherever the spec names it** (the Decision, AC-1's exact argv and grep, AC-3's stop-message assertion, AC-5 and AC-8's quoted command). Read `git pull --no-rebase --ff-only origin <base>` there as `git pull --no-rebase --ff-only --no-autostash origin <base>`, and the argv as `'pull', '--no-rebase', '--ff-only', '--no-autostash', 'origin', <base>`. AC-1's no-match greps still apply.
- **The Non-Goal "Changing when any of the three pulls runs, or the stop and resume logic around them" and AC-7's scope bound**, but only as far as A-2 needs.

**Finding 1 — inherited autostash hides a conflict (confirmed).** With `pull.rebase=true`, `merge.autostash=true` and `rebase.autostash=false`, and a dirty tracked file that the incoming fast-forward also changes, `git pull --no-rebase --ff-only origin main` exits 0. It leaves the file conflicted (`UU`) and its edit parked in an `autostash` stash entry. This was reproduced in a throwaway repository. At site 1 and site 2, ship would treat that as success and continue with a conflicted main checkout.

**Finding 2: a site 1 stop can lose worktree-only task edits (deterministic, confirmed by code trace).**
- **Trigger:** an open-PR ship admitted with `--allow-divergent-base`, a live worktree holding uncommitted task-folder edits (a carry candidate), and a local base with an unpushed commit, so it cannot fast-forward after the merge.
- **Before this task:** a merge-config `git pull origin <base>` reconciled the base, and the carry ran in the same invocation.
- **Now:** the trace in `src/orchestrator/main.ts` runs as follows.
  1. The pull refuses. `mergeResult` returns `pullFailed` (site 1, around line 2369).
  2. `stopShip` returns at around line 3490, before the `carryCandidates` block that applies the worktree patch (around line 3498). So the carry never runs.
  3. The operator follows the stop guidance (`git rebase --autostash origin/<base>`) and re-runs `--ship`. The PR is now merged, so the task takes the `mergedLive` path (around line 3371).
  4. On that path, `checkUnarchivedShipEdits` (around lines 2865–2882) computes the worktree edits that differ from the main checkout's copy and only calls `warn` ("…are not archived. The PR has already merged, so cleanup archives the main checkout's copy").
  5. Ship then archives the main checkout's folder and tears down the worktree with `git worktree remove --force` (`src/orchestrator/worktree.ts:449`).
- **Result:** the edits that existed only in the worktree are deleted. Every step is a fixed branch on these inputs, with no timing or environment dependence. The A-2 red-first test is the executed confirmation.

### Acceptance Criteria (amendment)

- [ ] A-1: add `--no-autostash` to all three pulls. They become `git pull --no-rebase --ff-only --no-autostash origin <base>`. The failure messages and the docs and skill text that name the command (AC-1, AC-3, AC-8) use the new form. Verify:
  - every `'pull'` argv in `src/` is exactly `'pull', '--no-rebase', '--ff-only', '--no-autostash', 'origin', <base>`;
  - a red-first test with the three config values above and an overlapping dirty tracked file in the main checkout makes ship stop through the existing pull-failure path. It must not exit 0, and no `autostash` stash entry may be created. On the pre-fix code, the pull exits 0 and the test fails.
- [ ] A-2: after a site 1 stop, no task-folder edit that exists only in the live worktree may be lost on the retry. Either the pending carry is preserved before the stop, or the retry stops before archive and teardown, names each differing worktree file, and says how to preserve or deliberately discard it. Plan chooses the mechanism; record the choice in plan.md. Verify with a red-first test:
  - set up the scenario from Finding 2, with a worktree-only edit to a task-folder file;
  - run ship; it stops at the pull;
  - reconcile the base the way the stop guidance says;
  - re-run ship;
  - assert the outcome that matches the mechanism plan.md chose:
    - **(a) carry preserved:** the retry completes (exit 0) and the worktree-only edit's content is in the archived task folder;
    - **(b) stop before teardown:** the retry exits non-zero before archive and teardown, its message names the differing file and gives recovery guidance (assert it names a way to keep the edit, such as copying it into the main checkout's task folder, and a way to discard it deliberately), and the worktree and the edit are still on disk.

  On the pre-fix code, the retry exits 0, the edit is in neither the archive nor the worktree, and the test fails under either branch.
- [ ] A-3: rebuild `dist/` and keep the `templates/` mirrors in sync (as AC-8 and AC-9).

### Affected Files

| File | Change |
|---|---|
| `src/orchestrator/main.ts` | Sites 1 and 2: add `--no-autostash` to the argv and messages; A-2 preservation or stop on the post-stop retry |
| `src/task/index.ts` | Site 3: add `--no-autostash` to the argv and comment |
| `dist/orchestrator/run-task.js` | Rebuilt bundle |
| `dist/cli/index.js` | Rebuilt bundle |
| `tests/run-task-ship-worktree-state-2.test.ts` | A-1 and A-2 tests; update the assertions that name the pull command |
| `tests/run-task-ship-worktree-state.test.ts` | Only if A-2 changes behavior that an existing merged-cleanup test pins |
| `tests/task-cli.test.ts` | Update the AC-5 expectation if it names the argv |
| `tests/run-task-ship-helpers.ts` | Only if needed for the A-1 or A-2 fixtures |
| `docs/pipeline-orchestrator.md` | Name the new pull command; describe the A-2 behavior in the `--ship` recovery text |
| `templates/docs/pipeline-orchestrator.md` | Synced mirror |
| `.claude/skills/canon-pipeline/recovery.md` | New pull command |
| `templates/.claude/skills/canon-pipeline/recovery.md` | Synced mirror |
| `.claude/skills/canon-pipeline/SKILL.md` | Describe the A-2 merged-cleanup stops (differing edits; unreadable worktree state), replacing the old warn-and-continue wording |
| `templates/.claude/skills/canon-pipeline/SKILL.md` | Synced mirror |
