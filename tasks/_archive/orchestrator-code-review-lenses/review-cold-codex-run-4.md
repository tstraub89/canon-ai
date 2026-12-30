<!-- round=4 reviewed_sha=e26563d2df2dbbd033242b1c0fe64c963edb9108 scope=full base=main reason="delicate" -->

The new dispatch can expose task context to the cold lens or send the foreman to the wrong evidence files, and malformed lens returns can bypass validation. The test suite reported 2,762 passes and two skips; lint, type checking, documentation checks, template sync, and the build comparison also passed.

Full review comments:

- [P2] Keep Claude startup context out of the cold lens — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/src/orchestrator/agents/claude.ts:376-378
  The new cold-Claude call starts a top-level Claude session, so its context is not limited to the rendered diff. In this repo, the `SessionStart` hook injects `canon task list`, including task titles and phases, before the lens can honor the prompt's instruction not to inspect tasks (`.claude/settings.json:74–80`). Isolate the cold launch from automatic project-context injection without changing the foreman's startup behavior.

- [P2] Resolve lens paths from the configured task directory — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/src/orchestrator/prompts/index.ts:794-795
  With `CANON_TASKS_DIR_OVERRIDE` pointing outside the active checkout's `tasks/` directory, the orchestrator writes lens returns through `taskDirFor`, but the oversized-prompt fallback tells the foreman to read `tasks/<id>/review-*.md`. It can therefore miss the current findings or read stale ones. The anchored prompt builds its spec and handoff paths the same way. Resolve both sets of paths from the task directory that canon actually uses (`docs/pipeline-orchestrator.md:382`).

- [P2] Quote branch ranges in lens retrieval commands — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/src/orchestrator/prompts/templates/code-review-cold.md:5-5
  The new cold prompt asks the lens to run `git diff` with the range interpolated as unquoted shell text. A valid literal base branch such as `release/$channel` becomes `release/...HEAD` when `channel` is unset, so the lens cannot retrieve the intended diff when the inline copy is truncated. Quote the range as one shell argument in both lens prompts, using the existing `shellQuoteArg` helper.

- [P2] Require actual AC evidence in anchored returns — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/src/orchestrator/phases/code-review.ts:79-81
  The anchored validator accepts `| AC-1 | | |` as its only data row. With `STAGE_1: pass` and empty findings, that response reaches synthesis without a compliance status or any evidence, bypassing the retry meant to catch incomplete returns. Require a recognized AC status and a nonempty evidence cell before counting a row.

- [P2] Reject findings that contain only a category tag — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/src/orchestrator/phases/code-review.ts:57-60
  A cold return containing only `- [correctness bug]` and `COLD_OVERALL_SIGNAL: changes_requested` passes validation. The shared check also accepts a bare tag in anchored Stage 2. Neither gives the foreman a finding it can verify, yet both skip the invalid-return retry. Require a nonempty finding body after the category tag.

- [P2] Update the remaining review-dispatch documentation — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/docs/pipeline-orchestrator.md:600-600
  `docs/architecture.md:79` and `docs/product-context.md:38` still say the foreman spawns the Claude lenses, `docs/codebase-map.md:187` points readers to the retired agent definitions, and `docs/patterns.md:148` still says the cold-Claude task exclusion is Gemini-only. Update those restatements to match orchestrator dispatch and task exclusion in every provider. [AGENTS.md:47](AGENTS.md#L47)

- [P2] Document CLAUDE_BUDGET as a per-invocation cap — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/docs/pipeline-orchestrator.md:341-343
  The Environment Variables table at `docs/pipeline-orchestrator.md:371` and its adopter mirror still call `CLAUDE_BUDGET` the maximum spend per phase. A headless review with `CLAUDE_BUDGET=15.00` now gives each of the two Claude lenses and the foreman a separate $15 cap, allowing up to $45 before retries. Update both entries so operators don't mistake the override for a review-round ceiling. [AGENTS.md:47](AGENTS.md#L47)

- [P3] Ignore quoted markers inside lens findings — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/src/orchestrator/phases/code-review.ts:37-42
  An otherwise valid finding is rejected if its fenced example contains a line such as `COLD_FINDINGS:`. The parser skips the fence delimiters but treats the quoted line as a second section marker, so a lens reviewing this very protocol can return usable evidence twice and still park the round. Unwrap an outer response fence separately and ignore markers inside fenced examples.