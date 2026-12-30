<!-- round=3 reviewed_sha=5ccccd7b6128831ca0a2b92235c6da50ed1757c5 scope=full base=main reason="delicate" -->

The multi-slot reroute prompts can skip required first-pass review work for exempt bundle siblings. The documentation also gives an incorrect model expectation for L-sized Codex spec-review lenses.

Full review comments:

- [P1] Review exempt bundle siblings under first-pass rules — /Users/tstraub/canon-ai/.canon/worktrees/multi-slot-spec-review/src/orchestrator/prompts/index.ts:346-349
  On a spec-gap reroute involving an exempt bundle sibling, the generated foreman prompt says to write reviews only for non-exempt tasks, while the lens prompt also says exempt tasks require no review work. Exemption only removes the amendment requirement: the evidence gate treats these siblings as first-pass tasks, and the task lines require their specs to be reviewed as-is. The new instructions can therefore leave a sibling without a fresh review or verdict and stall the bundle, or reuse its stale first-pass verdict. Apply first-pass review instructions to exempt siblings while requiring amendment sections only for non-exempt tasks. See [AGENTS.md:48](AGENTS.md#L48) for reroute-path review.

- [P2] Distinguish spec-review lens model selection in the docs — /Users/tstraub/canon-ai/.canon/worktrees/multi-slot-spec-review/docs/pipeline-orchestrator.md:596-596
  For an L-sized task with a Codex spec-review lens, the existing statement that a Codex lens uses the full model at L is now incorrect: this lens resolves the `spec_review` cell, which uses mini at L. Qualify that statement as applying to code-review lenses and describe the spec-review cell; otherwise operators configuring lenses are given the wrong model and cost expectation. The contract-restatement sweep is required by [AGENTS.md:47](AGENTS.md#L47).