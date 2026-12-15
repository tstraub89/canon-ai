<!-- round=1 reviewed_sha=fc73b27d3d1f2689a69909a3b7d9f973f62d7a68 scope=full base=main reason="Round 1 (initial review)" -->

The patch leaves the lint/type-safety policy index pointing to a prompt that no longer contains the full policy. The remaining changes do not show another confirmed defect.

Review comment:

- [P2] Update the lint-policy trigger row — /Users/tstraub/canon-ai/.canon/worktrees/trim-phase-prompt-method-text/docs/patterns.md:100-100
  The Trigger Table still points “Lint / TS suppression / `any`” to `implement.md`, but this change makes `docs/patterns.md` the canonical home and leaves only the suppression rule in the implement prompt. Contributors following the index will miss the `any` / dynamic typing guidance; update the row to point to this section. This stale restatement conflicts with the repository’s contract-sweep guidance (AGENTS.md, “Code Review Rules”).