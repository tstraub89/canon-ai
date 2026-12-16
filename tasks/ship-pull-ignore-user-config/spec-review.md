# Spec Review: ship-pull-ignore-user-config

> Reviewer: spec reviewer | Spec: `tasks/ship-pull-ignore-user-config/spec.md`

## Shape Check

> Strategic read of the spec itself — does it solve the right problem in the right shape? **Silence is the default**; only write here if something is actually off. A concern here is the lead reason for a `changes_requested` verdict.

- Is the problem real? (Would doing nothing be fine? Is this a symptom of something else?)
- Is the framing right? (Does the spec solve the stated problem, or one adjacent to it?)
- Is there a materially simpler solution that changes the shape of the work?
- Is the AC decomposition right? (Compound ACs, missing ACs, ACs solving symptoms not causes?)
- Does the spec list every judgment call it makes? A judgment call is a choice between two or more defensible options where the choice changes behavior or scope. A choice a project doc already settles is not a judgment call: follow the doc and cite it.

No concerns.

## Feasibility Check

Does the spec's approach work against the actual codebase?

- [x] Affected files exist and contain what the spec assumes
- [x] Proposed patterns are consistent with existing conventions
- [x] No conflicts with existing functionality

## Issues Found

### Correctness Issues

> Things the spec gets wrong about the current codebase.

None.

### Missing Edge Cases

> Scenarios the spec doesn't account for.

None.

### Type Safety / Interface Gaps

> Type mismatches, missing interfaces, or signature errors.

None.

## Verdict

- [x] **Approved** — spec is implementable as written
- [ ] **Approved with nits** — implementable, but noting observations for plan phase
- [ ] **Changes requested** — spec must be revised before plan phase (list items above)

## Amendment Review
- [ ] **Approved**
- [ ] **Approved with nits**
- [x] **Changes requested**

> Findings:
>
> - **Blocking — A-2 has incompatible expected outcomes.** A-2 permits either preserving the pending carry before the site 1 stop, or stopping the retry before archive/teardown while naming the differing file. But its verification requires the retry to be stopped and name the file even when the edit has already been carried into the archive. That makes the first allowed mechanism fail the stated test (and does not say whether a successful retry is valid). Split the verification by selected mechanism or make the outcome conditional on the plan's choice.
> - **Blocking — Finding 2 lacks the required diagnosis evidence.** The amendment labels the worktree-edit loss as “reported by CodeRabbit, not yet reproduced,” while asserting that the edit is lost on retry. The diagnosis checkpoint requires a confirmed mechanism in Problem; for a deterministic path, cite a trace with verified trigger values. Add that evidence (or revise the claim and provide the checkpoint's named deterministic alternative) before implementation. A-2's proposed red-first test is useful regression coverage, but it does not establish the mechanism in the spec as currently written.

## Amendment Review
- [ ] **Approved**
- [ ] **Approved with nits**
- [x] **Changes requested**

> Findings:
>
> - **Blocking — diagnosis evidence is not in the required section.** The revised amendment now gives a deterministic trigger and code trace for Finding 2, and its A-2 test has outcomes that match either planned mechanism. However, the diagnosis checkpoint requires the confirmed mechanism and evidence in `Problem`; this trace remains only under `Amendment`. Move the confirmed Finding 2 mechanism and evidence into `Problem` before implementation. The new A-1 autostash repro should likewise be summarized there as evidence for that added bug mechanism.
> - **Blocking — the stated config behavior contradicts A-1.** A-1 requires `--no-autostash` on all three pulls, but `Known Risks` says `merge.autoStash` stays inherited. Those cannot both describe the resulting command behavior. Update the risk text to reflect the explicit no-autostash override and identify which remaining pull settings are still inherited.

## Amendment Review
- [ ] **Approved**
- [ ] **Approved with nits**
- [x] **Changes requested**

> Findings:
>
> - **Blocking — A-1 conflicts with the still-active Decision and AC-1.** The amendment requires each argv to include `--no-autostash`, but the existing Decision specifies `--no-rebase --ff-only`, and AC-1 requires that exact argv. The amendment introduction says it supersedes only the stop/resume Non-Goal and AC-7, so implementers and verification are left with incompatible requirements. Update the Decision and AC-1 (and any other restatements) to use the amended command, or explicitly state that A-1 supersedes them.

## Amendment Review
- [ ] **Approved**
- [ ] **Approved with nits**
- [x] **Changes requested**

> Findings:
>
> - **Blocking — A-2 does not verify its required recovery guidance for mechanism (b).** The criterion says a retry stopped before teardown must name each differing file and explain how to preserve or deliberately discard it. The branch-(b) test assertions require the filename and that the worktree/edit remain on disk, but do not assert the preserve/discard instructions. Add a check for that guidance so the test covers the full user-facing recovery contract.

## Amendment Review
- [x] **Approved**
- [ ] **Approved with nits**
- [ ] **Changes requested**

> Findings: none.
