<!-- round=1 reviewed_sha=64c0a6b635e5a25094584e283a3c0c476ad74530 scope=full base=main reason="Round 1 (initial review)" -->

The new lens validator accepts malformed mixed tagged and untagged findings, allowing an unclassified concern to bypass the retry gate.

Review comment:

- [P2] Reject untagged findings alongside tagged ones — /Users/tstraub/canon-ai/.canon/worktrees/multi-slot-spec-review/src/orchestrator/phases/spec-review.ts:37-38
  When a lens returns both a tagged nit and untagged prose in `FINDINGS`, `tagged` is true, so the response is accepted even with an `approve` signal. The untagged prose could describe a blocking problem, but the malformed response bypasses the retry intended to obtain a classified assessment. Validate every finding item rather than accepting the section when any item is tagged.