## Summary

- Extend `canon run <id> --dry-run` (`printDryRunPlan` in `src/orchestrator/main.ts`) to display indented lens lines beneath `spec_review` (each configured backend in `roles.spec_reviewers`, when non-empty) and `code_review` (the `anchored lens` followed by each configured backend in `roles.cold_reviewers`), resolving each lens's backend, model, and effort through `agentBackendById(...).resolveConfig(phase, tasks)` without spawning any agent CLI.
- Keep all existing primary `- <phase>: <displayName> / <model> / <effort>` lines unchanged in format and order.
- Add three `--dry-run` unit tests in `tests/run-task-safety-providers.test.ts` covering populated lenses, empty `spec_reviewers`, and empty `cold_reviewers`.
- Rebuild `dist/orchestrator/run-task.js` and update `--dry-run` descriptions in `docs/pipeline-orchestrator.md`, `.agents/skills/canon-pipeline/SKILL.md`, and their synced mirrors.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test` (2868 pass, 0 fail, 1 skip in a standalone copy; 5 unrelated failures in the linked worktree caused by an uncommitted `roles` override in the main checkout's `.canon/config.json`)
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

- Output format call (not explicitly confirmed during spec review): kept the existing `- <phase>: <displayName> / <model> / <effort>` lines intact and added indented `    • <kind> lens: <displayName> / <model> / <effort>` sub-lines underneath instead of inlining lenses on the primary phase line, so existing regex assertions remain unchanged and output stays readable with multiple lenses.
- Empty `spec_reviewers` vs. `code_review` call (not explicitly confirmed during spec review): omitted lens sub-lines under `spec_review` when `spec_reviewers` is empty, while always printing `anchored lens` (plus any `cold lens` lines) under `code_review` because code review always runs an anchored pass followed by foreman synthesis even with zero cold lenses.
- The three new test cases use size L non-delicate so the Codex `spec_review` and `code_review` models differ, ensuring a wrong-phase lookup fails.
- `--ship --dry-run` routes through the same `printDryRunPlan` path and prints lens lines too (only `--ship` without `--dry-run` skips it).
