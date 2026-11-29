<!-- round=2 reviewed_sha=97ec5355b72ea32a99170339c460ed4f9dd14638 scope=full base=main reason="delicate" -->

The new mixed-state guard rejects the retry explicitly recommended after a partial bundle merge, and two operator references misstate the command prerequisites. All 270 focused tests passed, as did type checking, template sync, and docs-reference checks.

Full review comments:

- [P2] Give a usable retry command after a partial bundle merge — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:3240-3242
  If one worktree PR merges and a later PR in the same invocation fails, the error tells the operator to rerun the whole bundle. That retry is now rejected by the mixed-state guard because one PR is merged and the other is still open. Have the initial error direct the operator to ship the merged and open groups separately, and update the same advice in `docs/pipeline-orchestrator.md:608` and its template mirror. [AGENTS.md:66–67](AGENTS.md#L66-L67)

- [P2] Document the merged-cleanup exception in the README — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/cli.ts:44-45
  `README.md:361` still says `--allow-divergent-base` bypasses the divergence block at `--ship` without exception. If the PR is already merged, its worktree remains, and the local base has an unpushed commit, the command refuses even with the flag. Update the README row to match the new CLI help: the local base must match `origin/<base>` exactly for that cleanup path. [AGENTS.md:66](AGENTS.md#L66)

- [P2] Keep the clean-source check before opening the first PR — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/.claude/skills/canon-pipeline/SKILL.md:191-191
  This checklist covers both `--pr` and `--ship`, but its first item now applies only when a PR is already open. With no PR yet and an uncommitted source or test edit, `--pr` still refuses at the human-review allowlist in `src/orchestrator/main.ts:1696–1709`. Restore the instruction to commit or revert those edits before the first `--pr`, and keep the push requirement separate for shipping an existing PR. Update the skill mirror too. [AGENTS.md:66](AGENTS.md#L66)