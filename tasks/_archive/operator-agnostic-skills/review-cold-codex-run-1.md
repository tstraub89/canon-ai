<!-- round=1 reviewed_sha=d05dc6042b3bad4d605409f133ad668650871e25 scope=full base=main reason="Round 1 (initial review)" -->

The discovery-nudge check can report success while an agent's loaded instruction file still omits canon. The remaining reviewed changes did not reveal another definite defect.

Review comment:

- [P2] Require AGENTS.md to mention canon — /Users/tstraub/canon-ai/.canon/worktrees/operator-agnostic-skills/src/cli/commands/doctor.ts:334-334
  When both files exist but `CLAUDE.md` is standalone, this branch returns pass if only `CLAUDE.md` mentions canon. Codex loads `AGENTS.md`, not that standalone `CLAUDE.md`, so its instructions still omit canon and `canon doctor` misses the warning; require `AGENTS.md` to mention canon in this case.