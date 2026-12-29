<!-- round=5 reviewed_sha=9d7f44f0b7c89ffe09bde5cdc2d35252c76e6af5 scope=full base=main reason="delicate" -->

Two reproduced recovery cases remain: a reroute can advance on reverted work, and the printed rerun can hit the review cap before reaching Codex. All 220 targeted tests passed, along with type checking, bundle freshness, template sync, and docs-reference checks.

Full review comments:

- [P2] Do not count reverted work toward the reroute gate — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/src/orchestrator/phases/implement.ts:323-325
  If Codex commits an Affected File change before hitting a usage limit and the operator reverts that commit during the pause, the stop commit is still an ancestor of `HEAD`. The saved range therefore still contributes the path. I reproduced a resumed reroute advancing to `code_review` after only marking implement done, even though the checkout had no net change from the start of the reroute. Require interrupted changes to still be present before crediting them toward the gate. (`AGENTS.md:72`)

- [P2] Tell operators to reuse a temporary review-loop override — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/src/orchestrator/main.ts:4549-4550
  If a revision at the default three-round cap was started with `MAX_REVIEW_LOOPS=4` and Codex hits its usage limit, the printed `canon run <id>` command drops that invocation-scoped override. I reproduced the rerun stopping at the review cap without calling Codex. Keep the bare command, but tell operators to reuse the temporary override when one was set. (`AGENTS.md:72`)