# Spec Review: ship-refuses-dirty-worktree

> Reviewer: Codex | Spec: `tasks/ship-refuses-dirty-worktree/spec.md`

## Shape Check

No concerns.

## Feasibility Check

- [x] Existing affected files contain the identified implementation and test entry points
- [x] The proposed probes and fixtures use existing Git and forge interfaces
- [x] The stated behavior fits the existing merge, archive, and cleanup paths

## Issues Found

### Correctness Issues

None.

### Missing Edge Cases

- **Non-blocking — apply the plain-case hint to the whole index state** (`spec.md:59`, `spec.md:104`, `spec.md:119`). Can the shortcut be omitted when an ordinary task artifact has different staged and unstaged contents? I read “only in the plain case” as permitting the general instruction in that situation. With valid `status.json` and an `MM` entry for `handoff.md`, `--push` re-stages the worktree's version and replaces the distinct staged version (`src/orchestrator/main.ts:952`, `src/orchestrator/main.ts:1751`). Use the general instruction for this case and carry the same condition into the skill guidance.

- **Non-blocking — render the bundle's task IDs in a shared-worktree push hint** (`spec.md:59`, `spec.md:113`). I read `<id>` as shorthand for the IDs sharing the PR. If AC-11's hint names only one member, the other member's modified handoff is outside the task allowlist and `--push` refuses (`src/orchestrator/main.ts:952`, `src/orchestrator/main.ts:1696`). Have AC-11 check the command alongside both listed paths.

### Type Safety / Interface Gaps

None.

## Verdict

- [ ] **Approved** — spec is implementable as written
- [x] **Approved with nits** — implementable, with the observations above for the plan phase
- [ ] **Changes requested** — spec must be revised before plan phase
