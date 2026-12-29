# Spec Review: exempt-node-modules-link-implement

> Reviewer: spec reviewer | Spec: `tasks/exempt-node-modules-link-implement/spec.md`

## Shape Check

No concerns.

## Feasibility Check

- [x] Affected files exist and contain what the spec assumes
- [x] Proposed patterns are consistent with existing conventions
- [ ] No conflicts with existing functionality

## Issues Found

### Correctness Issues

None.

### Missing Edge Cases

- **Blocking — using only the rename destination can let implement accept skip a staged source change.** The own-path rule at `tasks/exempt-node-modules-link-implement/spec.md:37` and the staged-link case in AC-6 leave the treatment of rename pairs unspecified. Consider `R  packages/x/node_modules -> tasks/example-task/node_modules`, where the tracked symlink points to an existing directory outside the task folder. With an otherwise clean worktree, a valid handoff and an earlier committed branch diff, current accept refuses because it takes the rename destination and follows the link outside the task folder (`src/task/index.ts:894–910`, `src/task/index.ts:1213–1226`, `src/task/index.ts:1241–1251`). Applying the new own-path rule to that same destination alone would classify the whole staged rename as a task artifact and let accept advance, leaving the source removal outside the committed diff. I checked the real porcelain parser and the gate with this input. The parser returns both names and the gate counts the source-side change (`src/orchestrator/git.ts:580–602`, `src/orchestrator/validation.ts:1526–1543`). In a temporary filesystem fixture, resolving the destination leaf put it outside the task folder, while resolving only its parent put it inside. Specify that accept checks both sides of a staged rename involving `node_modules` and refuses if either side is outside the accepted task folders. Add that case to AC-6 as a regression pin.

### Type Safety / Interface Gaps

None.

## Verdict

- [ ] **Approved** — spec is implementable as written
- [ ] **Approved with nits** — implementable, but noting observations for plan phase
- [x] **Changes requested** — spec must be revised before plan phase (list items above)
