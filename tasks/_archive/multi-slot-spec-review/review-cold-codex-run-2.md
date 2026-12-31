<!-- round=2 reviewed_sha=78afb0fa6c69db3c38bea9ea58df67696b4cb08e scope=full base=main reason="delicate" -->

Multi-slot review can skip the required first-pass review of an exempt sibling during a bundled reroute while allowing the sibling to advance on its existing verdict.

Review comment:

- [P2] Preserve first-pass review for exempt reroute siblings — /Users/tstraub/canon-ai/.canon/worktrees/multi-slot-spec-review/src/orchestrator/prompts/index.ts:348-349
  When a bundled reroute includes an exempt sibling, the multi-slot foreman is told to append reviews only for non-exempt tasks, while the retained task instructions say to review the sibling's spec under first-pass rules. The phase commands still include the exempt task, whose gate accepts its existing first-pass verdict, so it can advance without the requested review. Give exempt siblings an explicit first-pass review and verdict path rather than excluding them from the output instructions ([AGENTS.md:48](AGENTS.md#L48)).