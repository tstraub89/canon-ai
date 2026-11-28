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
