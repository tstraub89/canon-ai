<!-- round=1 reviewed_sha=5108ed2fe2bfe2089dd61a2589fbd12f1e7f796d scope=full base=main reason="Round 1 (initial review)" -->

Two verified cases let a no-change implementation bypass the new gate, and multiline commands can inflate the empty-command count. Type checking, lint, and 218 targeted tests passed.

Full review comments:

- [P2] Read Affected Files by column position — /Users/tstraub/canon-ai/.canon/worktrees/block-no-change-implement/src/orchestrator/validation.ts:2114-2118
  When an Affected Files table has duplicate headers such as `| File | File |`, the manifest lint accepts the path in the first cell, but `blocksToRecords` overwrites it with the second cell. The snapshot then reports no files and silently exempts the task, allowing a no-change run past the gate without `--force`. Read the raw first cell, as the lint does, so both checks use the same scope. [AGENTS.md:72](AGENTS.md#L72)

- [P2] Require a gitlink change for dirty submodules to count — /Users/tstraub/canon-ai/.canon/worktrees/block-no-change-implement/src/orchestrator/git.ts:657-661
  If a spec lists a tracked submodule and the submodule contains only local edits or untracked files, porcelain v1 reports the submodule path as modified even though its recorded commit is unchanged. I verified that an untracked file inside the submodule lets a no-op session pass the gate, while staging the submodule produces no parent-repo diff. Exclude nested dirt from the qualifying change set while still counting changes to the submodule commit. [AGENTS.md:72](AGENTS.md#L72)

- [P3] Treat unquoted newlines as shell command separators — /Users/tstraub/canon-ai/.canon/worktrees/block-no-change-implement/src/orchestrator/metrics.ts:27-29
  If an agent sends `bash -c ''` followed by `printf` on the next line, Bash executes the second command, but the tokenizer treats the newline as whitespace and the tally records `empty=1`. Treat unquoted, unescaped newlines as command separators so Health does not classify a compound command as an empty wrapper.