# Spec Review: ship-refuses-dirty-worktree

> Reviewer: Codex | Spec: `tasks/ship-refuses-dirty-worktree/spec.md`

## Shape Check

No concerns.

## Feasibility Check

- [x] Existing affected files contain the identified implementation and test entry points
- [x] The proposed checks fit the existing Git, forge, and telemetry interfaces
- [x] The in-place recovery fits the existing branch and merge-proof guards

## Issues Found

### Correctness Issues

None.

### Missing Edge Cases

- **Non-blocking — preserve file identity when rolling back a fragment removal** (`spec.md:47`, `spec.md:66`, `spec.md:132`, `spec.md:170`). I read “restored” as restoring the same copy under the spec's content-and-mode rule. The current rollback recreates removed fragments with `writeFileSync` from a path and a string, so the proposed fragment list needs more information (`src/orchestrator/telemetry-fold.ts:50`, `src/orchestrator/telemetry-fold.ts:113`, `src/orchestrator/telemetry-fold.ts:128`). In a forced-unlink probe, restoring the executable main-checkout fragment kept its bytes and dropped its executable bit while the worktree copy stayed executable. Decision 3 would then refuse the retry. Include mode and symlink identity in the rollback and assert that identity in AC-13(b)'s fixture. This fits the existing fold scope.

- **Non-blocking — use the repository's path filters when comparing a working file to a committed blob** (`spec.md:61`, `spec.md:167`). I read the planned blob IDs as Git's stored form for the path. A temporary-repository probe with `text eol=crlf` confirmed that an unchanged CRLF working file hashes differently from its LF blob with raw stdin hashing. Hashing with the path's filters produced the expected match. Handle this in the plan so a routine handoff edit can ship alongside unrelated, unchanged files with normalized line endings.

### Type Safety / Interface Gaps

None.

## Verdict

- [ ] **Approved** — spec is implementable as written
- [x] **Approved with nits** — implementable, with the observations above for the plan phase
- [ ] **Changes requested** — spec must be revised before plan phase

## Amendment Review

- [x] **Changes requested**

### Blocking findings

1. **P1 — D4 can gate a stale base and archive a pending check** (`spec.md:262`, `spec.md:287`, `spec.md:379`). After a forge-UI merge, the local base can still be behind. D4 compares against its current `HEAD` and gates its working files before the existing cleanup path switches to the declared base and fast-forwards it (`src/orchestrator/main.ts:3245`, `src/orchestrator/main.ts:3287`, `src/orchestrator/main.ts:1842`). In a scratch Git fixture, W differed from local M, the local handoff contained only a passed row, and the fast-forward added a pending row. D4 would pass on the old copy and archive the new one. A stale M can also select the wrong carry branch of D4. Define how merged-state checks use the base and working files that will actually be archived, and exercise AC-5 with the local base still behind after the forge merge.

2. **P1 — The merged-copy route can skip the gate and put discarded worktree status back in the archive** (`spec.md:287`, `spec.md:379`). Start with a live worktree whose local `human_review` has been marked done and a newer merged folder whose status is still at `human_review` and whose handoff has a new pending row. The worktree status edit alone makes a non-empty patch. Today the gate loop skips tasks based on worktree status, and the archive loop reads worktree status again and writes it into the selected archive folder (`src/orchestrator/main.ts:2911`, `src/orchestrator/main.ts:3156`, `src/orchestrator/main.ts:3443`). Changing only the gate's artifact path lets the pending row through and can overwrite fields from the merge, contrary to D4 and AC-5(b). Specify the phase/skip rule and the final `status.json` source for the merged-copy route. Test a locally completed task with an unreviewed merged check and a field changed in merged status.

3. **P1 — D5 allows a staged main-checkout edit to be discarded** (`spec.md:293`, `spec.md:391`). With a merged PR and W = M, stage an independent edit to `done.md` in the main checkout and put its working bytes back to HEAD. The scratch fixture reported `MM` for this state and confirmed the on-disk blob equaled HEAD while the real-index blob differed. The temporary index D5 builds from HEAD sees M, so the carry proceeds. The archive move and its `git add -A` then replace the staged version (`src/orchestrator/main.ts:2312`, `src/orchestrator/main.ts:3454`). Preserve or refuse real-index changes before applying or recognizing a carry, and test the staged-versus-working disagreement alongside the accepted interrupted-carry case.

4. **P1 — D2 misses an unmerged deletion hidden by `assume-unchanged`** (`spec.md:274`, `spec.md:385`). Mark a tracked code file `assume-unchanged` and delete it. In a scratch repo, `git status --porcelain=v1 -uall` returned empty and `git ls-files -v` still reported a lowercase `h` for the entry. D2's additional check requires the file to be present, so the PR can merge without the deletion and teardown removes the worktree state. Deletions outside shipped task folders are covered by the inherited code-path definition (`spec.md:45`). Distinguish absent assume-unchanged files from actual sparse omissions and add a no-merge assertion for the hidden deletion.

5. **P2 — AC-18 requires failure cases at stages where their probes never run** (`spec.md:274`, `spec.md:302`, `spec.md:316`, `spec.md:409`). D2's task-branch fetch and branch/behind checks are open-state checks. The existing merged cleanup can successfully proceed when a task-branch fetch fails because the branch was deleted (`src/orchestrator/main.ts:1903`). Meanwhile, D6's working-tree `git apply --check` runs after the merge when the PR started open. AC-18 requires every probe to fail with no merge request in both states. List the probes by state and execution point, including the behind count, the tree-id lookup, and D5's cached apply. For failures after the merge, assert the cleanup stop and preserved state instead of zero merge requests.

6. **P2 — AC-13 names the wrong red-first baseline and leaves the observation point undefined** (`spec.md:309`, `spec.md:359`, `spec.md:401`). At `a66e74e`, ship passed only the main task directory resolver to the fold and the fold queued only those fragment paths. That baseline leaves every worktree copy alone during the fold. Unconditional removal of carried worktree copies exists in the current implementation (`src/orchestrator/telemetry-fold.ts:79`). Later, successful ship independently force-removes the worktree (`src/orchestrator/main.ts:3446`, `src/orchestrator/worktree.ts:445`). A fold-level test can demonstrate the regression against the implementation that introduced it, while a post-ship assertion that the file still exists would fail after the fix too. State the baseline for this regression and assert the retained copy and warning at the fold boundary.

7. **P2 — D1's malformed-status coverage can pass without exercising the named failure** (`spec.md:266`, `spec.md:398`). A literal phases map containing only `"human_review": "done"` passes `validateStatus` and derives `spec`, as verified against the current state helpers. The pre-fix ship phase guard then exits before the gate, merge, or teardown. To reproduce the late failure, make all preceding phase entries valid and done, then replace only the `human_review` object with the string. Also retain the current rejection of a missing, null, or non-object phases map (`src/orchestrator/main.ts:2484`), which entry-by-entry validation can miss (`src/orchestrator/state.ts:418`, `src/orchestrator/state.ts:441`).

8. **P2 — AC-20 gives operators an unconditional promise that D4 breaks** (`spec.md:289`, `spec.md:421`). The skill's ship section and both wrong-phase recovery instructions already describe worktree edits reaching the archive (`.claude/skills/canon-pipeline/SKILL.md:94`, `.claude/skills/canon-pipeline/SKILL.md:107`, `.claude/skills/canon-pipeline/recovery.md:119`). AC-20 should require the equal-tree condition and the merged-copy recovery in those instructions too. Under D4, a phase edit or manual-check resolution made only in the worktree is discarded when W differs from M.

### Shape check

The original wrong-copy failure is deterministic. At `a66e74e`, the close gate reads the worktree, whereas the fold and archive take the main-checkout folder before force-removing the worktree. AC-1 and AC-2 specify red-first coverage for that mechanism. AC-10 and AC-13 need the fixture and baseline corrections above for their distinct failures.

## Amendment Review

- [x] **Changes requested**

### Blocking findings

1. **P1 — A failed carry can leave a partial patch that the retry archives** (`spec.md:309`, `spec.md:315`, `spec.md:319`, `spec.md:333`). In a scratch repo, I ran the specified `git apply --check --whitespace=nowarn` and `git apply --whitespace=nowarn` on the same two-file patch under a 512-byte output file limit. The check exited 0. The apply exited 128 with “File too large,” after replacing the first file and truncating the second to 512 bytes. Restoring the preserved shared docs alone leaves this partial carry in the main checkout. On retry, D4 accepts the main checkout as the archive source. Require a carry failure to restore the affected task files or leave a state that blocks ordinary merged cleanup until the carry is repaired. AC-18 needs a failure after a write, since a shim that exits before Git runs cannot exercise this case.

2. **P1 — D4 can proceed without verifying that the merged copy is present** (`spec.md:299`, `spec.md:305`, `spec.md:337`). The named sync helper warns and returns when its fetch or behind-count probe fails (`src/orchestrator/main.ts:1842`). For a forge-merged PR, keep local base behind with a passed check in its handoff and add a pending row to the actual merged handoff. Force the helper's `HEAD..origin/<base>` count to fail. The local checkout stays stale, and the existing forge proof can still pass because it verifies the task tip against the merged PR head, independent of the local base (`src/orchestrator/main.ts:2116`, `src/orchestrator/main.ts:2145`). Ship can then tear down the worktree and archive the old folder before the final push is attempted (`src/orchestrator/main.ts:3443`, `src/orchestrator/main.ts:3491`). D4 needs a positive base-sync result before it gates or destroys anything, with an AC-18 row where the forge is reachable and the base probe fails.

3. **P1 — A mixed-PR bundle can replace the merged task's files after its gate** (`spec.md:299`, `spec.md:309`, `spec.md:458`). Ship accepts multiple task branches on one base (`src/orchestrator/main.ts:2944`, `src/orchestrator/main.ts:2243`). In one invocation, let task A already be merged and task B have an open PR. The early D4 sync and gate can pass on A, then B's merge changes A's handoff to include a pending check. The existing post-merge pull loads that change (`src/orchestrator/main.ts:2280`), and D6 only compares open-PR carry candidates, so A's unchecked handoff can reach the archive. Define when D4 validates the final base in a mixed bundle and add a fixture where the fake merge advances A's task folder during B's merge. Also retain the pre-mutation ordering of the open-PR refusals when composing the two paths.

4. **P1 — D2's flagged-entry comparison misses an executable-bit edit** (`spec.md:283`, `spec.md:415`). In a scratch repo, `chmod +x` on a tracked `assume-unchanged` code file produced empty porcelain output and a working blob hash identical to the indexed blob, while the index still recorded mode `100644`. D2 therefore admits the merge and teardown even though the PR lacks that file-mode edit. Compare Git-recorded file type and mode as well as blob content for hidden entries. Add the mode-only row to AC-6. Which absence rule wins for an entry with both flags? I read absent `skip-worktree` paths as omissions, consistent with the sparse-checkout promise. Git reports `s` for the combined flags, which I verified in the same scratch repo. Specify that precedence and test it.

5. **P2 — The documented wrong-phase commands update the wrong checkout after an external merge** (`spec.md:301`, `spec.md:481`). When the merge captured a status at `code_review`, D4 now reads that status from the main checkout. The recovery in both skills runs ordinary `canon task phase` commands (`.claude/skills/canon-pipeline/SKILL.md:98`, `.claude/skills/canon-pipeline/recovery.md:106`). Even when invoked from the main checkout, those commands resolve the live worktree's status and gate artifacts (`src/task/index.ts:99`, `src/task/index.ts:459`, `src/orchestrator/state.ts:331`). Following the commands leaves the status D4 checks at `code_review` and the next ship refuses again. AC-20 needs an executable recovery for the merged-copy status and a fixture that follows it with the worktree still live.

6. **P2 — AC-9 requires an interrupted carry to emit a different warning than D4 prescribes** (`spec.md:303`, `spec.md:321`, `spec.md:438`). Apply a carry, fail merge proof, and retry without changing either checkout. The worktree still produces a non-empty patch, so D4 requires a warning that those paths are excluded. D8 and AC-9 say the paths are archived from the earlier main-checkout carry, and AC-9 forbids that warning. Does the warning describe the source checkout or predict which edits will be absent from the archive? I read “not archived” as a claim about the resulting archive. Align the warning and AC with the chosen meaning so the retry can meet both.

### Shape check

The deterministic trace in Problem establishes the original wrong-copy mechanism. At `a66e74e`, the gate and archive source differ and teardown force-removes the worktree. AC-1 and AC-5 can exercise those paths. The fold regression also has a usable pre-amendment baseline. At `ff5a369`, `planTelemetryFold` queues the worktree copy whenever it exists, and AC-13 now checks at the fold boundary. The forced write-failure probe above contradicts D6's atomicity premise and identifies the failure AC-18 needs to distinguish from an apply process that never writes.

## Amendment Review

- [x] **Approved with nits**

### Non-blocking findings

1. **Document the equality requirement on retries** (`spec.md:300`, `spec.md:323`, `spec.md:489`). The current help and shipping docs describe `--allow-divergent-base` as bypassing the local-ahead commit check at ship time (`src/orchestrator/cli.ts:41`, `docs/pipeline-orchestrator.md:108`, `docs/pipeline-orchestrator.md:641`). D4's new equality check still refuses an ahead base with that flag. A post-merge hook can commit to the base before a later fold or proof failure (`src/orchestrator/main.ts:2287`), so the same check can affect D8's retry. State that merged cleanup needs a synchronized base even with the flag and that a retry must first satisfy that requirement. The strict sync rule itself is clear.

2. **Spell out which bundles the new refusal covers** (`spec.md:302`, `spec.md:388`, `spec.md:458`). Does “not all in the same PR state” include an *other* task? I read the parenthetical and AC-21(b) as limiting the rule to an invocation that would merge an open PR after validating an already-merged task under D4. That interpretation preserves the *other* state's existing flow. Use that scope explicitly in D4 and in the shipping docs, and reconcile the trailing “never refuses” sentence with D4's sync and bundle refusals.

3. **Report the actual failure when carry restoration runs** (`spec.md:312`, `spec.md:317`, `spec.md:551`). A failed Git write can trigger restoration even when M equals W. Reuse the mismatch path's stop and cleanup behavior, and give the apply error as the reason. If restoration fails, keep D6's manual recovery instruction. This distinction keeps the operator from looking for a base change that never happened.

### Shape and feasibility

The original Problem establishes a deterministic mismatch between what the gate reads and what ship archives at `a66e74e`. AC-1 and AC-5 state red-first checks for the open and externally merged routes. AC-9's fault injection writes before returning failure, so it can verify that D6 restores a changed checkout. In a scratch repository with a registered worktree, I ran both D12 phase commands with the override using the current bundled CLI. The main copy advanced to `human_review`, its quality-log fragment was created there, and the worktree status stayed byte-identical. The routing code already honors D12's override (`src/task/index.ts:99`, `src/task/index.ts:459`, `src/orchestrator/quality-log.ts:391`), so D12 does not require a source change to the task-phase command. Full ship and rollback integration remain for implementation validation.

## Amendment Review Round 2

- [x] **Changes requested**

### Blocking findings

1. **P1 — The archive push publishes the local-only commits D4.1 admits** (`spec.md:574`, `spec.md:591`, `spec.md:623`). Take AC-22(a)'s sibling scaffold commit, or a local source commit outside the shipped task folder. The archive commit is made on top of it, and `commitArchiveChanges` runs `git push origin <base>` after teardown and archiving (`src/orchestrator/main.ts:2363`, `src/orchestrator/main.ts:3403`, `src/orchestrator/main.ts:3449`). I confirmed in a scratch repository that this push publishes both the archive and the sibling scaffold. On a base that rejects the direct push, the run fails after teardown and the local archive, so accepting the base does not deliver the normal flow described in the amendment. The protected-base behavior and the publication boundary need an explicit decision. The current policy leaves scaffold pushes to `--pr`/`--push` and excludes `--ship` (`docs/decisions.md:496`). Specify how a successful archive is published or left local, and have AC-22 check the remote as well as the local history. Checking that the scaffold stays in local history passes even when it was also pushed.

2. **P1 — The proposed diff can miss a shipped file renamed out of its task folder** (`spec.md:574`, `spec.md:594`). In a scratch repo, a local-only rename from `tasks/ship-edits/handoff.md` to `moved-handoff.md` made `git diff --name-only origin/main main` report only `moved-handoff.md`. D4.1 would pass the folder check even though the local base removed the handoff the gate needs. Require both sides of renames, for example with `--no-renames --name-only -z`, and add a cross-folder rename row. The new diff is a safety probe, so D9 and the tests also need to cover a failed diff before the gate. I read this as a comparison of the two committed tips, consistent with the gate's input invariant. If reverted changes in intermediate commits should also block, the probe and AC need a per-commit rule.

3. **P2 — AC-23 leaves the worktree state that decides whether it can reach D13 unspecified** (`spec.md:578`, `spec.md:589`, `spec.md:596`). With a live worktree for c, the inherited mixed-bundle guard refuses before the first merge (`spec.md:302`, `src/orchestrator/main.ts:2998`). With no live worktree for c, that guard can let the partial merge reach `stopShip`, whose current merged-group list contains only branches merged in the invocation (`src/orchestrator/main.ts:3238`). Pin c as already merged with no live worktree, assert the merge attempts for a and b, and retain AC-21(b) for the live-worktree refusal.

4. **P2 — The human test starts with a diverged base and expects first-run success** (`spec.md:575`, `spec.md:593`, `spec.md:628`). Starting the sibling task before the external merge leaves the scaffold local and the merge commit remote. The first ship invocation must refuse under D4.1. Include the refusal, rebase and retry from AC-22(b), or set up an ahead-only base by syncing after the external merge and creating the scaffold afterwards.

5. **P2 — The recovery skill and other copies of the sync rule can keep giving stale advice** (`spec.md:597`, `spec.md:603`, `spec.md:608`). Following the main pipeline skill after an external merge still directs an operator with a diverged base to `post-merge-sync` (`.claude/skills/canon-pipeline/SKILL.md:92`). `post-merge-sync` refuses when it sees differences in source paths, including code introduced on origin by the PR (`src/task/index.ts:1364`, `src/task/index.ts:1417`). AC-24 names the recovery file and one docs paragraph. Require the same rule in the main skill and its mirror, the flag and merged-state docs (`docs/pipeline-orchestrator.md:108`, `docs/pipeline-orchestrator.md:614`), and the post-merge stop guidance (`src/orchestrator/main.ts:1832`, `src/orchestrator/main.ts:3257`). Those stop messages currently say the base must match origin exactly, including on the recovery route Round 2 changes.

### Shape and feasibility

The Round 2 Why section identifies deterministic triggers. On `5463c21`, one local-only scaffold commit is enough to hit the strict `ahead > 0` refusal, and a positive behind count in the same branch selects the `post-merge-sync` hint. The current partial-merge code builds the merged command from the branches recorded by this run. Four existing targeted tests passed on that baseline, covering ahead-only, diverged, partial merge and mixed-state refusal. AC-22 supplies a red-first regression for the strict sync behavior. AC-23 needs the reachable fixture above to exercise the distinct partial-merge defect.

## Amendment Review Round 2

- [x] **Changes requested**

### Blocking findings

1. **P2 — D13 can tell the operator to retry a merged task alongside an unmerged task that blocks cleanup** (`spec.md:584`, `spec.md:606`). Let a merge, let b's merge fail, and give c a pushed branch whose PR was closed without merging or was never opened. D13 puts c in a's merged retry command because c has no open PR. The inherited no-merge safety check rejects c's remote branch without merge evidence and stops a's cleanup too (`src/orchestrator/main.ts:2076`, `src/orchestrator/main.ts:3286`). I ran the proposed grouped retry in a scratch fixture with that state. It exited 1 and kept a's worktree. Retrying a alone exited 0. Define recovery for tasks whose merge is unproven separately from the confirmed merged group, and add that case alongside AC-23's externally merged c.

2. **P2 — D4.5's publication guarantee conflicts with the supported post-merge hook** (`spec.md:582`, `spec.md:636`). The strict base check runs before `.canon/hooks/post-merge.sh`, and that hook is documented to stage and commit its generated changes. The final branch push includes those commits (`src/orchestrator/main.ts:2340`, `src/orchestrator/main.ts:2371`, `src/orchestrator/main.ts:3188`, `src/orchestrator/main.ts:3327`). A scratch merged-cleanup run on an equal base exited 0 and published a hook commit that added `src/generated.ts`, followed by the archive commit. D4.5's claim that no other commit can reach origin can be read as prohibiting that supported behavior. I read the classifier as governing the pre-existing local-only range at admission. State that boundary explicitly and specify how hook-generated commits fit the publication rule.

3. **P2 — The runtime help restates exact equality, and the Affected Files cap omits its source** (`spec.md:586`, `spec.md:607`, `spec.md:613`). `canon run --help` says the local base must match origin exactly even when a live-worktree cleanup meets the newly allowed ahead-only rule (`src/orchestrator/cli.ts:41`). The existing CLI test asserts that exact text (`tests/run-task-ship-worktree-state-2.test.ts:396`). D14 applies to this output, so admit `src/orchestrator/cli.ts` and name the help assertion in AC-24. Also cover the remote-boundary paragraph that still says `--ship` runs without a scaffold push (`docs/pipeline-orchestrator.md:420`), where the distinction between a separate scaffold push and the archive push matters under D4.5.

### Shape and feasibility

The baseline's strict `ahead > 0` branch explains both the refusal for a sibling scaffold and its advice on a diverged base. The existing partial-merge path records only merges performed in the invocation, which explains why its retry command omits an externally merged task. Five focused baseline tests passed, including the exact-equality help check. AC-22 names an executable red-first fixture against this code, and AC-23 now reaches the partial-merge path with a previously merged task whose worktree is absent.

## Amendment Review Round 2

- [x] **Approved**

### Findings

No findings.

### Shape and feasibility

- **AC-22.** In a scratch repository with an external squash merge and one genuine scaffold commit on local `main`, the baseline refused at one ahead and one behind and printed the old recovery command. Running `git rebase --autostash origin/main` produced zero behind and one ahead. The existing classifier accepted that commit, and the proposed tip diff contained only `tasks/other-task/spec.md`. The baseline still refused the rebased tip. These checks establish the trigger and the two red-first outcomes against `5463c21` (`spec.md:572`, `spec.md:603`, `src/orchestrator/main.ts:1880`).
- **AC-23.** I exercised a four-task scratch fixture on the baseline. It attempted both open merges and omitted the externally merged c from its retry command when b's merge failed. Running the command specified by the revised AC archived a and c together and left d active. The fixture reached the partial-merge stop with c and d outside the live-worktree guard (`spec.md:584`, `spec.md:609`, `src/orchestrator/main.ts:2998`, `src/orchestrator/main.ts:3238`).
- **Integration.** D4.5 bounds admission to the pre-existing local-only commits and defines how later hook commits reach origin through the archive push. AC-24 covers the runtime help source, its assertion and the remote-boundary docs within the file cap. The post-teardown push failure on a base that rejects direct pushes remains an explicit limitation (`spec.md:582`, `spec.md:610`, `spec.md:617`, `spec.md:641`).
