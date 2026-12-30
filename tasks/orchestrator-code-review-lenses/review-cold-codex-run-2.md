<!-- round=2 reviewed_sha=be194cfaf9c200916b69123a8ca4a2248399be84 scope=full base=main reason="delicate" -->

The new validation can pass incomplete lens evidence to synthesis, and the by-path fallback can point at the wrong task directory. The full test suite reported 2,760 passes and two skips; type-check, lint, template sync, and docs-reference checks also passed.

Full review comments:

- [P2] Resolve lens artifact paths from the active task directory — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/src/orchestrator/prompts/index.ts:794-795
  With `CANON_TASKS_DIR_OVERRIDE` set, `runCodeReviewPhase` writes lens evidence under the override via `taskDirFor()`, but the oversized-prompt fallback tells the foreman to read it from `tasks/<id>/`. The foreman can then read stale files or find no evidence at all. The anchored prompt has the same mismatch for its spec and handoff inputs. Resolve both prompts' paths from the same task directory used for writes.

- [P2] Require a status and evidence in anchored AC rows — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/src/orchestrator/phases/code-review.ts:64-69
  A Stage 1 pass with `| AC-1 | | |` as its only data row passes validation and reaches the foreman as checked evidence, even though the lens reported neither a status nor an evidence note for any criterion. Require at least one row with a charter-defined status and a nonempty evidence note so an unfinished AC table triggers the retry.

- [P2] Reject lens responses that only report incomplete work — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/src/orchestrator/phases/code-review.ts:47-54
  `lensFindingsState` treats nearly any prose containing a letter or digit as a listed finding. A cold lens that writes `Review incomplete: unable to inspect the diff.` under `COLD_FINDINGS:` and ends with `COLD_OVERALL_SIGNAL: approve` passes validation, so canon skips the retry and sends the foreman no completed cold review. Require a structured finding entry or the explicit `(none)` form rather than counting arbitrary prose as evidence.

- [P2] Update docs that still put lens dispatch in the foreman — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/docs/pipeline-orchestrator.md:600-600
  `docs/architecture.md:79` and `docs/product-context.md:38` still say the foreman spawns the Claude lenses, and `docs/codebase-map.md:187` directs maintainers to the deleted `.claude/agents/` lens files. Update those restatements before merge so readers can find the bundled prompts and diagnose lens failures as orchestrator failures, as required by [AGENTS.md:47](AGENTS.md#L47).