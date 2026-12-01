# Spec Review: worktree-own-node-modules

> Reviewer: Codex | Spec: `tasks/worktree-own-node-modules/spec.md`

## Shape Check

No concerns.

## Feasibility Check

- [x] The implement phase can await dependency setup after the synchronous `ensureBranch()`.
- [x] The staged clone and Git ignore checks have a defined fallback before placement.
- [ ] The placement and Confirm rules preserve containment if the worktree changes during setup.

## Issues Found

### Correctness Issues

- **Blocking — Placement can write outside the worktree if a destination parent changes.** `spec.md:37`, `spec.md:62`, `spec.md:67`, `spec.md:148`. The current workspace setup resolves and checks the workspace parent immediately before probing and linking (`src/orchestrator/worktree.ts:378`, `src/orchestrator/worktree.ts:395`). The revised step computes the destination before staging and then renames to it. Pause after the Checks, move `packages/a` aside, and make that path a directory symlink to another same-volume location. In a scratch fixture, the subsequent rename created `node_modules` outside the worktree, and both the final `lstat` and scoped Git status passed. Checking the final entry's type does not check the parent traversed by rename. Specify how placement is bound to a still-contained parent and how it aborts before writing if that parent changed. Extend AC-8's placement pause fixture to assert that the outside directory receives nothing.

### Missing Edge Cases

- **Blocking — Confirm can accept a cloned link whose target changed after the Checks.** `spec.md:68`, `spec.md:78`, `spec.md:145`, `spec.md:223`. Stage the valid AC-5 workspace link `node_modules/a -> ../packages/a`. After placing the root but before Confirm, move `packages/a` and replace it with a symlink to a sibling outside the worktree. A scratch fixture confirmed that the root still passes `lstat` and scoped Git status is empty, while the cloned link now resolves outside. Confirm would write `clone`, and the done marker would skip future checks. Require Confirm to check actual placed link containment before writing the marker, with the existing abort-and-preserve rule on failure. Add the retarget case to the post-placement pause tests.

### Type Safety / Interface Gaps

None.

## Verdict

- [ ] **Approved** — spec is implementable as written
- [ ] **Approved with nits** — implementable, but noting observations for plan phase
- [x] **Changes requested** — spec must be revised before plan phase
