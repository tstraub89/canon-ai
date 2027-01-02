# Pipeline Snag Recovery

Patterns from real production use for when the pipeline gets stuck. Use them as first response, not last resort.

An unavailable cold-Gemini review parks code review before synthesis. Sign in with an interactive `agy` session and check model availability with `agy models`. If Neon fails, set `AGY_MODEL_STRONG=gemini-helium` before re-running the task. See the “Gemini settings” section of `docs/pipeline-orchestrator.md` for model defaults, configuration and permissions.

## Contents

- Codex usage limit (auto-block)
- Implement changed no Affected Files (auto-block)
- Plan stopped on a spec problem (auto-block)
- Auto-block on `spec_review` or `code_review` (loop cap hit)
- Code review halted on `spec_gap`
- Code review parked before synthesis (orchestrator lens failure)
- Code review foreman crashed (non-zero exit without a verdict)
- Code review bookkeeping retry could not resume
- Code review stopped without a verdict (reviewer-set `blocked`)
- Findings keep clustering in the same mechanism (try a size bump before another loop)
- `canon watch` exit 4 (orchestrator died)
- Affected Files pre-flight block (code_review auto-block)
- Phase mismatch — pipeline routes to `spec` when you expected `spec_review`
- `--ship` refuses: wrong phase
- `--ship` refuses: local base diverged after a PR merge
- `--ship` refuses: worktree or task-folder state
- Telemetry-only divergence outside task shipping
- Parallel task PRs conflict on `tasks/<id>/*` at merge time
- Agent auth 401 mid-pipeline

---

## Codex usage limit (auto-block)

Canon blocks the interrupted phase for every task in the run. The escalation and exit reason include Codex's message and a `canon run` command listing all task IDs. Run it after the limit resets or after you add credits or raise the cap or quota. The command leaves the startup guard and Affected Files pre-flight in effect. For a delicate full-send task, the stop explains that startup requires `--force` and that the flag lets implementation proceed past manifest problems and skips the change gate for tasks with those problems. Fix any manifest problems before adding the flag, or turn full-send off.

A headless re-run resumes the stored implement or spec review Codex session; an interactive one starts fresh. Work committed before the stop still counts while that commit stays in the branch history, and an interrupted spec review does not count toward the review cap. See §"Session Resumption" and §"Auto-Branch + Auto-Commit" in `docs/pipeline-orchestrator.md`.

## Implement changed no Affected Files (auto-block)

After an implement session, canon requires a change to at least one Affected File: for each gated task on a first pass, or for any one gated task on a reroute. Telemetry and the run's own `tasks/<id>/` files don't count, and a task that lists only those is exempt. Canon’s verified `node_modules` links also do not count as changes and need no cleanup before implement accept. When the run falls short of that requirement, canon blocks `implement` for every task in the run, exits `2` and clears the implementer sessions. Read the newest `escalations[]` entry and each `handoff.md` Blockers section.

- **The work is still needed:** fix the cause, then run the printed `canon run <ids>` command for a fresh session. It adds `--force` when a manifest problem or a delicate full-send task requires it.
- **No change is correct:** a human decides. Fill in `handoff.md`, commit or discard uncommitted files outside the ignored paths, then run the printed `canon task accept <ids> implement` command. It needs `--force` if a task has no `base_branch` or the committed branch diff is empty or unreadable.

If auto-commit stops on a listed dependency link, remove the link from the Changes table in `handoff.md`, including any iteration table that lists it. Then run canon again. The exception is removing a link that git already tracks: commit the removal and the task’s other changes by hand, keep the row only if the base branch has the link, then run `canon task accept <ids> implement` with every task in the run.

See "Implement change gate" in `docs/pipeline-orchestrator.md`.

## Plan stopped on a spec problem (auto-block)

Canon blocks `plan` for every task in the run and exits `2`, including under full-send. Read the affected tasks' plans and specs at the paths in the stop message. If you only saw an auto-block summary from `canon watch`, the latest `escalations[]` entry in the task's `status.json` lists the paths and recovery commands. Follow the commands for the entire run.

- **Fix and replan.** Edit the spec, then run `canon run <ids>`. During a reroute, edit the current round's amendment. The run replans that round.
- **Fix and review first.** On a first pass, a change to scope or behavior can go back through spec review. Edit the spec, run `canon task reset-spec-review <id>` for each task, then run `canon run <ids>`.
- **Continue as planned.** If the human accepts the complete plan, record the decision as a `Human` row in the spec's Judgment Calls. Run `canon task phase <id> plan done` for each task, then run `canon run <ids>`. If any plan is incomplete, the run needs another planning pass first.

For a delicate full-send task, the printed note explains the startup `--force` requirement.

## Auto-block on `spec_review` or `code_review` (loop cap hit)

When the loop cap is hit, the pipeline writes an `escalations[]` entry and stops. Four paths for a `code_review` block; a `spec_review` block has A, B and D:

**Path A — authorize more loops (simple cap bump):**
```bash
MAX_REVIEW_LOOPS=6 canon run <task-id>
```

**Path B — stale-context reset** (use when the latest review flagged stale context — for a `spec_review` block, phrases that no longer exist in the spec; for a `code_review` block, code or handoff content the review no longer matches — a session-resume staleness artifact):
```bash
# Choose the command matching the blocked review:
canon task reset-spec-review <task-id>
# or:
canon task reset-code-review <task-id>
MAX_REVIEW_LOOPS=6 canon run <task-id>
```

`reset-spec-review` marks `spec` done — accepting the current spec as-is — archives the existing review file as `*-prior-<N>.md` (so the next pass doesn't re-emit the same complaints), resets the review phase and any blocked plan to pending, clears verdict and iteration counter, drops the author and any Claude reviewer session IDs, retains Codex and agy reviewer IDs, and re-arms the spec gate unless the task is full-send (the gate disarms itself when it halts, so without this a reset after a halt would run straight through). The next run re-reviews without another spec revision; raise the cap instead when the deferred spec revision should run before review.

`reset-code-review` similarly marks `implement` done, accepting the current implementation as-is, archives the prior review and re-scaffolds `review.md`, clears the loop-local counters (`iterations`, `iterations_current_loop`, `preflight_rejections_current_loop`) and verdict, drops the reviewer session, and starts a fresh code review without another implementation pass. Raise the cap instead when the deferred implementation pass should run before review.

**Path C — spec change after a `code_review` loop-cap block:** implementation has begun, so reroute is admitted. Append the next `## Amendment` (round 1) or `## Amendment Round N` (round 2+) section to `tasks/<id>/spec.md` in the active task directory, then run:
```bash
canon run <task-id> --reroute
```

**Path D — human sanction** (a human decides; the agent does not run it unprompted): `canon task accept <task-id> spec_review|code_review --reason "<why>"` accepts the blocked review as-is; it does not amend the spec.

A `spec_review` loop-cap block is not admitted by `--reroute`. Revise the spec normally and resume through A, B or D instead.

Stop the reviewer loop once findings turn wording-only. Self-grep for flagged phrases in the current spec/code before running another expensive review pass.

**Never reset the iteration counter** to bypass the cap. Counter is durable signal of how many review rounds the task has burned — losing it hides cost from future operators.

---

## Code review halted on `spec_gap`

The whole bundle blocks. Both commands below name every task in the blocked bundle (`<ids>`), not only the `spec_gap` ones. If the spec is wrong, append `## Amendment` (or `## Amendment Round N`) to each `spec_gap` task's `spec.md` (siblings without a gap need none) and run `canon run <ids> --reroute`. To accept the implementation as-is, a human runs `canon task accept <ids> code_review --reason "<why>"`; that does not amend the spec.

## Code review parked before synthesis (orchestrator lens failure)

The anchored lens runs on the configured reviewer's backend. The configured cold lenses can include cold-Claude, cold-Codex, cold-Gemini, or none. The escalation names the failing lens. The anchored lens or cold-Claude can return an invalid or empty response twice. The orchestrator blocks every member of the run before the foreman writes a new review round.

Check the reason in the run log or status, fix the named cause (budget via `CLAUDE_BUDGET` when a Claude lens failed, auth, quota or network), then re-run `canon run <ids>` with every bundle member. Do not run `canon task reset-code-review` for a lens park. A reset archives the prior review, zeroes the current-loop counters and drops the foreman session.

A delicate full-send task requires `--force` at startup. Canon still checks every Affected Files manifest, but `--force` lets implement continue past manifest problems and skips the change gate for each task with a manifest problem. Fix any Affected Files problem first, or turn full-send off.

## Code review foreman crashed (non-zero exit without a verdict)

A Codex or agy foreman or its bookkeeping retry can exit non-zero before completing bookkeeping. Canon blocks every bundle member, records the exit and diagnostic, and does not read a verdict from the review artifact. The stored reviewer session is cleared for every member. Fix the reported cause, then re-run `canon run <ids>` with every member. This runs the lenses again and starts a fresh foreman. Do not reset code review for this park.

A delicate full-send task requires `--force` at startup. Fix any Affected Files manifest problems before adding the flag, or turn full-send off. If the reviewer set `blocked` itself, follow the stopped-without-a-verdict instructions below.

## Code review bookkeeping retry could not resume

After the foreman exits without a verdict, the one-shot bookkeeping retry requires the saved reviewer session. If the reviewer’s backend cannot resume it, re-run `canon run <ids>` with every bundle member to start a fresh review round with all lenses. A delicate full-send task has the same `--force` prerequisite and manifest caveats as a lens park. If the stop reports different phases, bring the members back to one phase before re-running. Startup rejects a bundle at different phases.

## Code review stopped without a verdict (reviewer-set `blocked`)

**Symptom:** the run exits with `✋ CODE REVIEW STOPPED — the reviewer could not reach a verdict`, and `code_review` is `blocked` with an escalation for every task in the bundle. No verdict box is checked in `review.md`.

**Cause:** the foreman set `code_review blocked` itself. This fail-safe bypasses evidence recovery and the one-shot retry. If the escalation names a failing lens, see [Code review parked before synthesis](#code-review-parked-before-synthesis-orchestrator-lens-failure).

**Fix:**
1. Read `tasks/<id>/review.md` and the run log for the stop reason.
2. Reset every task in the bundle, then run the whole bundle again. The stop's banner prints these exact commands:
   ```bash
   canon task reset-code-review <task-id-1>
   canon task reset-code-review <task-id-2>
   canon run <task-id-1> <task-id-2>
   ```
   Run all bundle members together. A `canon run` with only one ID reviews the shared branch against that one task's spec and Affected Files, so the siblings' changes look out of scope.

`reset-code-review` archives the stopped `review.md` and starts a fresh review pass. Re-running without the reset also starts a fresh pass, but without archiving the stopped review. Don't hand-check a verdict box or set a verdict with `canon task phase` to get past the stop: the review that would justify it never happened.

## Findings keep clustering in the same mechanism (try a size bump before another loop)

Most multi-round tasks are healthy — each round closes findings scattered across different, previously-untouched parts of the diff. That's normal iterative discovery, not a sizing problem; raising the loop cap (above) is the right tool for it.

Watch for a different shape instead: two or more consecutive rounds keep producing new findings clustered in the same file or mechanism, rather than scattered across the diff. That's a plausible sign the model assigned to this task has hit a capability ceiling on this specific piece of code, not that the task simply has more work in it than expected.

When that happens, before spending another expensive review round at the same size: let the smaller, cheaper model keep trying at low sizes, but bring in the big guns once a mechanism keeps generating findings at it. To raise only Codex implement effort, set `codex.implement_effort.<size>` in the main checkout's canon config (not an in-flight worktree's copy) instead of bumping `task_size`; it applies on the next Codex implement call, not to spec review or the cold review lens. Bump `task_size` up a step and resume, using the normal `canon task set` / `canon run` mechanics. A one-step bump often raises effort or budget rather than swapping the underlying model — only reaching XL (the full model) guarantees that (an M→L bump moves the cold-Codex lens to full or the cold-Gemini lens to strong) — and it interacts with the loop cap, `delicate`, `--full-send`, and bundle membership in ways worth checking in `docs/pipeline-orchestrator.md` rather than assuming.

**If the task is already auto-blocked, the bump alone may not clear it** — the cap only widens on some steps, so if the count is still at or past the new cap, raise `MAX_REVIEW_LOOPS` above it in the same run too, same as a plain cap-raise above. And if the task is already at XL and still clustering, that's a stronger signal worth treating as a probable spec or architecture problem rather than a capability one.

This is a cheap experiment, not a fix known to work — there's no controlled comparison proving a stronger model converges faster on a recurring finding specifically. Try it, and don't be surprised either way.

## `canon watch` exit 4 (orchestrator died)

Exit 4 also covers a run that exited nonzero on purpose. Read the summary's `reason` and the run log first, fix any persistent failure, then re-run `canon run <id>`; it resumes the phase.

## Affected Files pre-flight block (code_review auto-block)

The `code_review` pre-flight parks the phase as `blocked`, so `canon watch` reports `auto_block` (exit 3). This is not a loop-cap block: no escalation path applies.

Edit the `### Affected Files` table in the active checkout's `spec.md` (the worktree copy if one exists), then re-run `canon run <id>`. No phase reset. Adding the path to the spec, or rerouting to remove the change, are the only fixes: `--force` does not clear this scope check.

## Phase mismatch — pipeline routes to `spec` when you expected `spec_review`

Cause: the loop-cap checkpoint now sits at the revision phase's own entry (see "Auto-block" above), so after a `spec_review` block, `spec` really is the correct next phase — it's the deferred revision, not a stale verdict.

Fix: raise the cap and resume (see "Auto-block" above for the command). Never reset the loop counter just to make the phase match what you expected — that bypasses the exact cap the block exists to enforce.

## `--ship` refuses: wrong phase

`--ship` requires `human_review` or `complete`. An external squash or rebase can land an earlier phase in `status.json`. Use the verdict checked in `tasks/<task-id>/review.md` (`approved` or `approved_with_nits`) when closing code review. Before closing QA, check that `tasks/<task-id>/done.md` has a parseable `## Follow-ups` section with `None.` or a valid table.

After a merge outside `--ship` with a live worktree, ship reads the main checkout's task folder. Run these commands with the main checkout's absolute tasks path, the task ID, and its verdict.

```bash
CANON_TASKS_DIR_OVERRIDE=/absolute/main/tasks canon task phase example-task code_review done approved
CANON_TASKS_DIR_OVERRIDE=/absolute/main/tasks canon task phase example-task qa done
canon run example-task --ship
```

Use the phase commands without the override for open PRs and tasks without a live worktree. When `--ship` merges an open PR, it carries phase edits from the live worktree without a commit or push.

## `--ship` refuses: local base diverged after a PR merge

With a live worktree, merged cleanup requires the local base to contain `origin/<base>`. It fast-forwards a strictly behind base. An ahead-only base can add canon scaffold or telemetry commits when its tip preserves the shipped task folders.

If the local base has local-only commits and is missing commits from origin, run `git rebase --autostash origin/<base>` in the main checkout, replacing `<base>` with the task's base branch. Resolve any conflicts, then re-run `--ship`. If it refuses on the rebased commits, push those commits or rebase them off the base before retrying.

## `--ship` refuses: worktree or task-folder state

Read the refusal; it names the file or path. Common cases:

- **Unusable `status.json`** (`--ship aborted: <file> is unusable`): follow the recovery the message prints. If the file has uncommitted edits to a committed version, restore it with the `git checkout HEAD -- …` command shown; if `HEAD` has no copy (the message says so), repair or recreate it by hand, or restore a known-good version from an earlier commit. If it is already invalid in git, fix the copy the message names by hand: commit and push the fix while the PR is open, or fix it in place without committing if the PR already merged.
- **Open PR with uncommitted code outside the task folder:** commit and push it to the PR branch, or revert it.
- **Worktree off the PR branch or behind it:** run the `git checkout` or `git pull` command the message prints. If the worktree has diverged from `origin/<branch>`, reconcile without dropping local commits and push before retrying.
- **Main-checkout task-folder edits, or ignored files obstructing a carried folder:** move the edits into the worktree or revert them, and move the obstructing files aside.
- **Merged and open PRs in one bundle:** ship them separately.

## Telemetry-only divergence outside task shipping

For a task ship refusal, use the rebase instructions in §"`--ship` refuses: local base diverged after a PR merge".

Symptom: `git pull --no-rebase --ff-only --no-autostash origin <base>` fails. Local has pipeline-telemetry commits that the squash or rebase merge absorbed.

Fix:
```bash
canon task post-merge-sync
```

If local-only commits include real source changes (not just telemetry), the helper refuses and shows what's there — decide manually (push, rebase, cherry-pick).

## Parallel task PRs conflict on `tasks/<id>/*` at merge time

Cause: while task A's pipeline ran in its worktree, auto-commits touched task-A artifacts on task B's branch too. When task A merged and archived, task B's branch still has the in-flight versions.

Fix:
```bash
cd <task-B-worktree>
git fetch origin <base>
git rebase origin/<base>
# At each conflict stop:
#   task-A artifact: keep the base's side, which a rebase calls "ours"
#     git checkout --ours -- <file> && git add <file>    (git rm <file> if the base deleted it)
#   anything else: resolve by hand, then git add <file>
#   git rebase --continue
# Push only after the rebase finishes.
git push --force-with-lease origin task/<task-B-id>
```

## Agent auth 401 mid-pipeline

Fix: re-authenticate the agent named in the stop (`claude auth login` for Claude Code, `codex login` for Codex, an interactive `agy` session for Gemini), then re-invoke the same `canon run` command. A failed non-interactive agent session parks its phase as `blocked` with an escalation; the plain re-run re-enters that phase without a manual reset. For a bundle, re-run all member IDs together — every member was parked, including any that had already finished the phase.
```bash
claude auth login    # Codex: codex login; Gemini: sign in through an interactive agy session
canon run <task-id>
```
