<!-- round=4 reviewed_sha=3218ff513332585ba7a342b6af5f900a143704c7 scope=full base=main reason="delicate" -->

The multi-slot path can skip the required first-pass review for an exempt reroute sibling, and its lens validator accepts contradictory findings after the overall signal.

Full review comments:

- [P2] Preserve first-pass review for exempt bundle members — /Users/tstraub/canon-ai/.canon/worktrees/multi-slot-spec-review/src/orchestrator/prompts/index.ts:346-349
  When a spec-gap reroute includes an exempt sibling, this instruction tells the foreman to write reviews only for non-exempt tasks, while the evidence gate treats exempt tasks as first-pass reviews. The sibling’s existing verdict can therefore satisfy the gate without the fresh first-pass review called for in its task line, including when its prior code-review findings remain binding. Preserve the first-pass instructions and verdict handling for exempt members. See [AGENTS.md:48](AGENTS.md#L48).

- [P2] Reject findings appended after the overall signal — /Users/tstraub/canon-ai/.canon/worktrees/multi-slot-spec-review/src/orchestrator/phases/spec-review.ts:26-27
  If a lens returns `SHAPE_CHECK: none`, `FINDINGS: none`, and `OVERALL_SIGNAL: approve` followed by a blocking finding, the parser accepts the response because it checks only the first signal line and ignores the rest of that section. The malformed, contradictory response reaches synthesis instead of triggering the validation retry. Reject nonempty extra signal lines or otherwise validate all returned content.