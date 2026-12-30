### A fresh-session fallback must not reuse a prompt that assumes context the lost session held

*(2026-12-30, source: orchestrator-code-review-lenses)*

A resume miss fell back to a fresh Claude session with the same short bookkeeping prompt. That prompt assumed the lost session's review context, so the fresh session could set a verdict with no review behind it. The fallback sat in the shared Claude runner for every phase. For `code_review` the fix was to forbid the fallback and stop with a re-run message; other phases still fall back. Prevention: for every retry or fallback that starts a new session, check whether its prompt depends on state only the lost session held (findings, diff, prior verdict). If it does, forbid the fallback or carry the full prompt. Grep the call sites that pass `freshOnResumeMiss` in `src/orchestrator/main.ts` and the option in `src/orchestrator/agents/claude.ts`.

---

### A gate's validator must accept every form the downstream prompt calls valid

*(2026-12-30, source: orchestrator-code-review-lenses)*

The lens-return validator rejected an explicit "Stage 2 did not run" statement, but the foreman template and the carry charter both called that form valid. A carry-mode lens that reported a skip was retried and then parked, so the foreman's documented handling never ran. Round 3 of code review caught it. Prevention: when a gate and a downstream consumer describe the same input, list every form the consumer's prompt names as valid, and add a test for each form that runs through the gate. Also add a test that renders the charter's canonical sentence and checks the validator accepts it, so a wording change fails loudly. Canonical example: `STAGE_2_NOT_RUN` in `src/orchestrator/phases/code-review.ts`, used in the carry branch of the anchored return check.
