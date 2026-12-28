# Spec Review: block-no-change-implement

> Reviewer: Codex | Spec: `tasks/block-no-change-implement/spec.md`

## Shape Check

No concerns.

## Feasibility Check

- [x] Affected files exist and contain what the spec assumes, with one explicitly new test file
- [x] Proposed patterns are consistent with existing conventions
- [x] No conflicts with existing functionality

## Issues Found

### Correctness Issues

None.

### Missing Edge Cases

None. An interruption after the agent records implement done and before control returns to the orchestrator still routes to code review. The spec records this as an accepted risk and AC-22 keeps code-review entry outside the change.

### Type Safety / Interface Gaps

None.

## Verification

Traced the implement phase and the handoff evidence and retry paths. The post-session gate can stop before the main loop stores the returned session or checks handoff evidence. The two red-first ACs exercise the handoff-only and empty-handoff cases through that boundary. Verified the accept prerequisites and the two conditions that require `--force` on the printed rerun.

Fourteen existing targeted tests passed for backend session handling, Claude's attempt-local session capture, metrics header compatibility, and Git rename parsing. These checks establish the baseline for the spec. AC-1 and AC-2 remain implementation-phase tests.

## Verdict

- [x] **Approved** — spec is implementable as written
- [ ] **Approved with nits** — implementable, but noting observations for plan phase
- [ ] **Changes requested** — spec must be revised before plan phase

## Amendment Review

- [x] **Changes requested**

### Blocking findings

1. **P2 `spec.md:320`** AC-A3 and AC-A4 can pass while the implement prompt still uses stale status. `runImplementPhase` passes `state` separately to the prompt renderer (`src/orchestrator/phases/implement.ts:227`). The renderer uses that state to select each member's exemption and amendment heading (`src/orchestrator/prompts/index.ts:513`). A gate that correctly blocks an edit to an exempt sibling can still send the agent looking for that sibling's nonexistent amendment. A task branch on reroute round 2 can likewise receive round 1 instructions if the renderer gets the starting branch's count of zero. Extend the two cases to assert the prompt delivered to the fake agent, including the active branch's round heading in AC-A3 and the sibling's exemption in AC-A4.
2. **P2 `spec.md:318`** AC-A1 can miss a scaffold commit before pre-flight. `commitTaskArtifactsToBase` skips the task directory when it has no dirty paths (`src/orchestrator/git.ts:138`). With a clean fixture whose malformed spec is already committed, moving pre-flight between scaffold commit and `ensureBranch` would satisfy every assertion while still committing a real operator's uncommitted malformed spec. Seed the malformed spec as a new or modified file and check the base tip and worktree state after the block. Use that state for AC-A2's retry.
3. **P2 `spec.md:322`** AC-A5 misses the `--force` case where the starting manifest is malformed and the checked-out task branch's manifest is valid. The current gate skips every task whose ID is in `manifestFailures` (`src/orchestrator/phases/implement.ts:236`). An implementation that combines both lint results for eligibility would pass the specified cases and incorrectly let this valid task through with no qualifying edit. Add the reverse checkout case and assert that the entry warning is printed, the gate-skipped warning is absent, and the no-change session blocks. This preserves AC-21's requirement that `--force` cannot bypass a valid manifest.

### Verification

Traced the four mechanisms at `9e5e1d6`. Scaffold commit and branch setup precede the non-revision manifest check. Branch setup can change the checkout before implement reads the old in-memory task status. The pre-fix health tally counted both empty `--` wrapper examples as commands and reported zero empty commands. The accept helper trims the first porcelain record before the path parser removes its three-character prefix. The amendment supplies red-first cases for all four mechanisms.

Both existing worktree-disabled manifest tests and the existing clean-reroute accept hint test passed on the baseline. The accept hint test uses a non-worktree fixture. AC-A7 supplies the linked-worktree coverage.

[ambiguity] Does the single-snapshot rule also cover the printed re-run command? I read it as governing pre-session classification and prompt rendering. Re-run guidance still uses the manifest and status after the agent returns, as required by the original recovery behavior when the session edits a spec.

## Amendment Review

- [x] **Changes requested**

### Blocking finding

**P2 `spec.md:292`, `spec.md:310`** The amendment needs a rule for using a pre-switch session ID with a post-switch prompt. Take the branch split in AC-A3 and give the starting branch's pending implement phase an old Codex session ID. The task branch records a reroute that the change gate blocked and has no implementer session. `runPhase` obtains the starting branch's ID before `ensureBranch` (`src/orchestrator/main.ts:4140`), and the switch loads the task branch's status (`src/orchestrator/git.ts:413`). With the starting branch's pending, non-rerouted state, the baseline's `shouldResume` is false. Refreshing the reroute flag makes `shouldResume` true, and keeping the existing backend call then forwards the old ID with the new reroute prompt (`src/orchestrator/phases/implement.ts:220`, `src/orchestrator/phases/implement.ts:252`). That would resume a session the task branch cleared, contrary to AC-3's fresh-session recovery guarantee. AC-A3 as written can pass with that combination. Add a cross-branch case that asserts both the active branch's reroute prompt and a fresh invocation when its session slot is empty.

[ambiguity] Does preserving the ID passed to `runImplementPhase` preserve using it even if the active checkout has cleared its session? I read the non-goal as preserving the phase dispatch interface. The backend invocation should still honor the active checkout's cleared slot. State that distinction in the amendment.

### Verification

The deterministic triggers match the baseline at `9e5e1d6`. The first-pass scaffold write precedes the current pre-flight, `ensureBranch` can replace the status file before the implement decisions, and the accept parser receives trimmed porcelain output before it strips the record prefix. I ran both empty wrapper commands through Bash or Zsh and through the health tally. Both shells exited successfully with empty scripts, and the tally left both out of the empty count. The proposed red-first cases reach the corresponding paths.

Four existing targeted tests passed. They cover implementer session clearing, both `--force` settings in the checked-out-branch manifest case, and the clean reroute accept hint. The cross-branch session mismatch above is a trace of the proposed behavior against the existing call path.

## Amendment Review

- [x] **Approved with nits**

### Review

The pre-session snapshot gives gate eligibility, prompt content, and session selection the same checkout. AC-A10 exercises both a cleared session slot and a different stored session, preserving the fresh-run guarantee while allowing a valid reroute session to continue. The entry manifest check protects the uncommitted scaffold, and the post-switch check keeps `--force` eligibility tied to the branch where the agent runs. AC-A9 limits the accept fix to the porcelain read and preserves the existing limits on phase routing and schema changes.

### Non-blocking observation

**`spec.md:322`** Qualify the different session in AC-A10 as compatible with the provider pinned for the run. [ambiguity] Does any different stored session qualify? I read this as a compatible session, per `spec.md:292` and the existing rule in `docs/decisions.md:551`. For example, a Claude-tagged ID in the task checkout of a mixed-provider run still takes the warn, clear, and fresh-start path. The selector already enforces this rule in `src/orchestrator/state.ts:558`.

### Verification

Checked the amendment's deterministic causes against `9e5e1d6`: the scaffold commit and branch creation run before the malformed-manifest halt, the branch switch precedes the stale-state decisions, and the untrimmed porcelain prefix is required by the accept parser. Bash and Zsh executed the two empty scripts successfully while the baseline tally reported zero empty commands for each. The new cases specify the inputs and observable failures for the implementer's red-first run.

Seven targeted baseline tests passed, covering backend-tag compatibility, session clearing and revision behavior, manifest checks after branch selection, and the clean-reroute accept hint.
