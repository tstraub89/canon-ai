<!-- round=2 reviewed_sha=e182d3a0ddfba85be1913d8be65be38d61a4ccc4 scope=full base=main reason="delicate" -->

The carry can silently omit tracked evidence, publish edits from the wrong checkout, or stop after merging because it included an exempt symlink. All 217 scoped tests passed, but separate Git fixtures reproduced these failures.

Full review comments:

- [P2] Check for hidden main-checkout edits before merging — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:3157-3160
  When a carry candidate has a main-checkout task file marked `assume-unchanged`, porcelain status can miss edits to that file. I reproduced `--ship` publishing the main-only edit in the archive and leaving the original tracked path behind. Extend the pre-merge check to inspect flagged index entries in the main checkout, as it already does in the worktree, so the refusal covers all uncommitted task-folder edits ([spec D5](tasks/ship-refuses-dirty-worktree/spec.md#L309)).

- [P2] Keep tracked task files that become ignored during the carry — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2792-2793
  If an open-PR worktree changes a tracked `evidence.log` and adds a task-local `.gitignore` matching `*.log`, the patch carries both files, but the archive push drops `evidence.log`. Because the diff marks it modified rather than added, it never enters the force-stage list and remains only as an ignored local file after `--ship` reports success. I verified that the base version at least archives the committed evidence. Preserve tracked task files that become ignored at the destination, not just patch additions.

- [P2] Exclude verified dependency symlinks from carry patches — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2738-2738
  For an npm workspace inside a shipped task folder, the verified `node_modules` symlink is exempt from the dirt check but still enters the temporary index. With `node_modules/` in `.gitignore` and a populated dependency directory in the main checkout, I reproduced `--ship` merging the PR and deleting its remote branch, then failing to apply the carry. Pass the verified exemptions into patch construction so these links are neither carried nor archived ([spec exemption](tasks/ship-refuses-dirty-worktree/spec.md#L268)).

- [P3] Detect deleted status files for secondary bundle tasks — /home/user/canon-ai/.canon/worktrees/ship-refuses-dirty-worktree/src/orchestrator/main.ts:2895-2897
  When two tasks share the primary task’s worktree and the main checkout still has a branchless scaffold for the secondary, deleting the secondary’s worktree `status.json` makes `resolveShipCwd` fall back to the scaffold. I reproduced a refusal saying the secondary was at `spec_review` instead of naming the deleted file and telling the operator to restore it. Use the committed status to identify shared-worktree ownership before validating the on-disk file ([spec D1](tasks/ship-refuses-dirty-worktree/spec.md#L274-L281)).