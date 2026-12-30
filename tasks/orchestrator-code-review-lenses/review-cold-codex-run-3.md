<!-- round=3 reviewed_sha=23bb41f310b13dd45d501135dcdb816277bf0762 scope=full base=main reason="delicate" -->

The new review gate accepts incomplete evidence and rejects a carry-mode return the foreman is designed to handle. The full test suite had 2,761 passes and two skips; lint, type-check, template sync, docs refs, and build parity also passed.

Full review comments:

- [P2] Require a final Claude result before accepting lens evidence — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/src/orchestrator/agents/claude.ts:375-379
  If Claude exits zero without a final `result` event, `runClaude` falls back to accumulated assistant text and `coldReview` still reports success. A fake CLI that emitted a clean-looking approval and an unfinished tool call, but no final result, passed validation. Require a successful final result for both Claude lenses so an interrupted review cannot reach synthesis as completed evidence.

- [P2] Require a status and evidence in the anchored AC row — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/src/orchestrator/phases/code-review.ts:68-72
  An anchored return can claim Stage 1 passed with `| AC-1 | | |` as its only AC row. The validator counts that row because it checks the first cell and the number of delimiters, so the foreman starts without a compliance status or evidence. Require at least one row with a valid status and a nonempty evidence note before accepting the return.

- [P2] Preserve explicit Stage 2 skip reports in carry mode — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/src/orchestrator/phases/code-review.ts:77-78
  With carry enabled and a valid Stage 1 failure, `STAGE_2_FINDINGS: Stage 2 did not run` is rejected, while omitting the section is accepted. The foreman explicitly handles both forms by withholding approval, but the first now triggers a retry and can park the run before the Stage 1 gaps are adjudicated. Accept an explicit skip in this branch without treating it as a clean Stage 2 result, consistent with the [repository's contract-parity rule](AGENTS.md#L47).

- [P2] Reject category tags with no finding text — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/src/orchestrator/phases/code-review.ts:54-58
  A cold-Claude return containing only `- [correctness bug]` and a `changes_requested` signal passes validation, even though it gives the foreman nothing to verify. The same category-only check affects anchored Stage 2. Require substantive text after the tag so these incomplete returns take the retry path.

- [P2] Update the remaining lens-dispatch documentation — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/src/orchestrator/phases/code-review.ts:632-638
  The orchestrator now runs the Claude lenses before opening the foreman, but `docs/architecture.md:79` and `docs/product-context.md:38` still say the foreman spawns them, and `docs/codebase-map.md:187` still points maintainers to the removed `.claude/agents/` definitions. Update those restatements to point to orchestrator dispatch and the bundled templates, as required by [AGENTS.md](AGENTS.md#L47).

- [P3] Point historical lens links to the pre-removal files — /Users/tstraub/canon-ai/.canon/worktrees/orchestrator-code-review-lenses/docs/harness-audit-2026-06.md:50-53
  These new relative links resolve under `docs/.claude/agents/`, which does not exist. Correcting the relative prefix alone would still point to files removed by this patch. Use commit-pinned links for the historical charters here and in the matching references at `docs/BACKLOG.md:72` and `docs/BACKLOG.md:231`.