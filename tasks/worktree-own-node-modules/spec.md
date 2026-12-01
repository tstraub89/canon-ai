# Spec: worktree-own-node-modules — Give each task worktree its own node_modules

> Written by: Claude | Review by: spec reviewer
> Status: draft

## Problem

When canon creates a task worktree it symlinks the worktree's root `node_modules`, and each eligible npm workspace's `node_modules`, to the main checkout's installed copies (`ensureWorktree()` → `createNodeModulesSymlink()` in `src/orchestrator/worktree.ts`; documented in `docs/pipeline-orchestrator.md` §"Shared dependency links"). Sharing one dependency tree across checkouts causes three problems:

1. **Headless Codex cannot write build caches.** Mixed-mode implement and fix-up runs use Codex's `workspace-write` sandbox rooted at the worktree (`--sandbox workspace-write -C <worktree>`, or `-c sandbox_mode="workspace-write"` on resume, in `src/orchestrator/agents/codex.ts`). Tools that keep caches under `node_modules` follow the symlink out of the worktree and are denied: TypeScript `tsc -b` writing `node_modules/.tmp/*.tsbuildinfo`, Astro's `node_modules/.astro/vite-sync`, Vite's `node_modules/.vite-temp`. An adopter's `type-check` and `build` validation therefore fail inside implement. Adopter task archives show the failure on every TypeScript-project task since July 2026. Until late November an operator-side Codex setting (approval requests answered by Codex's automatic reviewer) granted an unsandboxed retry; since then the runs record `EROFS`/`EPERM` and the check as "Fail – unrelated", so implementers hand off with the project's own type-check unrun.

   **Mechanism confirmed by executed repro** (Codex CLI 0.171.0, macOS, 2026-11-30): in a scratch directory whose `node_modules` was a symlink to a directory outside it, a fresh `codex exec --sandbox workspace-write -C <dir>` run (approvals off) executing `touch node_modules/probe` failed with `Operation not permitted`. A resumed session with only `-c sandbox_mode="workspace-write"` failed the same way. The write succeeded only when the real target directory was made an extra writable root, and `.git` stayed unwritable throughout. The block is the symlink target lying outside the sandbox's writable root.

2. **A task cannot change its own dependencies in isolation.** With a shared tree, installing a package in a worktree writes through to the main checkout's `node_modules` (and the sandbox blocks it anyway). With a private tree, an implementer or operator who reinstalls inside the worktree affects only that task.

3. **Parallel tasks share mutable caches.** Two in-flight worktrees read and write the same `node_modules/.tmp` and bundler caches, so one task can leave stale incremental state for another.

**Clone cost, measured** (2026-12-01, macOS APFS, a real adopter `node_modules` of 933 MB / 75,082 entries, same volume): `cp -c -R` took 11.7 s; Node `fs.cpSync` with `COPYFILE_FICLONE_FORCE` and `verbatimSymlinks` took 20.7 s; free disk space did not measurably change. `cp -c` is not usable here: its man page states it falls back to a full `copyfile(2)` copy when cloning is unsupported.

**Symlink shapes inside installed trees, observed** (2026-12-01, scratch `npm install` with npm workspaces and a `file:` dependency): `node_modules/a -> ../packages/a` (workspace package, resolves inside the repo) and `node_modules/linked -> ../../linked` (`file:../linked`, resolves outside the repo). Spec review round 1 showed the second shape dangles or resolves to the wrong place when copied verbatim into a worktree (`notes.md`). `.bin` entries and pnpm's `.pnpm` links are relative links inside `node_modules`.

**Filesystem and git facts the design relies on, checked in scratch fixtures** (2026-12-01, macOS APFS, git 2.56.0, Node 24.21.0; details in `notes.md`):
- A directory `rename` onto an absent path or an empty directory succeeds; onto a non-empty directory it fails with `ENOTEMPTY`; onto a file, a symlink to a directory, or a dangling symlink it fails with `ENOTDIR` and leaves the entry in place.
- `git check-ignore --no-index` on the final paths of files that do not exist yet returned exactly the files that `git status --porcelain=v1 -uall` later listed once they existed, for five rule sets: `node_modules/` with `!node_modules/extra/x`; `node_modules/*` with `!node_modules/extra` (the round-1 fixture, with `status.showUntrackedFiles=no`); `/node_modules` with a workspace tree; `node_modules/**` with `!node_modules/**/` and `!*.js`; `node_modules` with a negation. It cannot see a `.gitignore` that lives inside the tree being placed: with `node_modules/*` in the repo and `node_modules/.gitignore` containing `!keep.txt`, the pre-placement query said ignored and `git status` after placement listed `node_modules/keep.txt`.
- A prototype resolver that follows each link component by component, reading paths under a not-yet-placed tree from its staging copy, classified these shapes the same under the nested worktree layout and a `CANON_WORKTREES_ROOT` layout: `node_modules/a -> ../packages/a` inside; a pnpm-style `packages/a/node_modules/dep -> ../../../node_modules/.store/dep` inside (through the staged root); `.bin/x -> ../pkg/bin/x.js` through `pkg -> .pnpm/...` inside; `node_modules/linked -> ../../linked` dangling; a link to a missing sibling dangling. Under the nested layout it also rejected a relative link that lands on an existing path outside the worktree (`node_modules/out -> ../../../../packages/a`, reaching the main checkout's `packages/a`) as escaping, an absolute link to the main checkout as absolute, and a two-link cycle as a loop. The resolver's source is in `notes.md`.

## Decision

Replace "always symlink" for worktrees that have not had dependency setup with **clone when it is safe, otherwise symlink as today**. Canon never runs a package manager.

### Where it runs

`ensureWorktree()` stops touching `node_modules` entirely, for new and reused worktrees alike: no root link, no workspace links, no repair. It still creates or reuses the worktree, keeps the pre-creation abort when the main checkout has a `package.json` but no installed `node_modules` (reworded, see Messages), and links `.env*` files into new worktrees as today.

A new **dependency step** runs from the implement phase on every implement entry for a worktree task, right after `ensureBranch()` returns. It acts only on canon's own task worktree path when git has it registered for the task branch (today's reuse precondition in `ensureWorktree()`); otherwise, and when the main checkout has no `package.json`, it does nothing and prints nothing. Because it runs after the branch is recorded and heartbeats are ticked, `canon stop` and `canon watch` see a live run throughout. All file work is non-blocking, so the heartbeat keeps updating.

### The one rule about final paths

A **final path** is any path in the set (below) inside the worktree. The step never moves, replaces or removes anything at a final path, with one exception: an **empty directory** at a final path counts as absent, and placement's rename replaces it (an empty directory holds no data). The only thing the step ever deletes is its own staging directory in the worktree's private git directory. Everything that can end in a symlink fallback is decided before the first placement; any failure from placement onward aborts naming the paths, with nothing removed.

### State, not creation markers

The step keeps exactly one marker, a **done marker** in the worktree's private git directory, written atomically when setup finishes and recording the outcome: `clone`, `symlink`, or `existing`. There is no "created" or "pending" marker. Without a done marker, the step decides from what is on disk at the root `node_modules` path:

| Root `node_modules` in the worktree (no done marker) | Step behavior | Done marker |
|---|---|---|
| Missing, or an empty directory | Full setup (below) | `clone` or `symlink` |
| Verified symlink to the main checkout's `node_modules` (a pre-change worktree, or an interrupted fallback) | Today's reuse behavior: repair missing workspace links leniently, with today's repair message | `symlink` |
| Non-empty real directory, or file | Leave the root alone. Run the Checks on the leftover directories, the root included; failure aborts naming them, nothing removed. Then today's new-worktree workspace-link behavior for missing workspace paths | `existing` |
| Wrong-target symlink, or uninspectable | Abort with today's new-worktree message; nothing written | none |

With a done marker: `clone` or `existing` → the step does nothing and prints nothing; `symlink` → today's lenient missing-workspace-link repair with today's repair message.

### Full setup

1. **Remove leftover staging.** Delete the staging directory if present.
2. **Main checkout check.** If the main checkout has a `package.json` but no `node_modules`, abort with the reworded message.
3. **Compute the set**: the root `node_modules` and each eligible workspace's `node_modules` (eligibility and today's per-workspace skip messages as today, via `resolveWorkspaceDirs()`). A final path that already exists, other than as an empty directory, is excluded and never written: a correct symlink, a real directory the branch tracks files in, or a **leftover directory** — a non-empty real directory (by `lstat`) holding no tracked files, from an interrupted earlier setup or an operator install. Today's fail-closed checks (wrong-target symlink or uninspectable entry) abort before anything is written.
4. **Gate.** Fall back to symlink when any of these hold (when leftover directories exist, a fallback instead aborts naming them, nothing removed and nothing linked — see Interrupts):
   - `package.json` or any recognised lockfile (`package-lock.json`, `npm-shrinkwrap.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lock`, `bun.lockb`) differs byte-for-byte between the worktree and the main checkout (absent on both sides counts as equal);
   - any clone **source** in the main checkout (the root `node_modules`, or a workspace's `node_modules` that would be cloned) is not a real directory by `lstat`, for example a symlink to an install elsewhere;
   - the staging directory is on a different filesystem from any final path's parent directory (a `CANON_WORKTREES_ROOT` on another volume);
   - any final path would not be git-ignored in the worktree (queried in directory form, so a `node_modules/` rule matches a directory that does not exist yet). This is a cheap pre-filter; the Checks are authoritative;
   - a strict copy-on-write probe fails: cloning one regular file from a source into staging with a clone-or-fail mode (no regular file to probe also falls back).
5. **Stage.** Clone each source into staging with a clone-or-fail mode (every file cloned, symlinks copied verbatim, never a byte copy). Any failure → delete staging, fall back.
6. **Check before placement.** Run the Checks on the staged trees, each at its final path, together with any leftover directories. Failure → delete staging, fall back (or abort naming the leftover directories if any exist).
7. **Place.** Rename each staged tree onto its final path, workspace paths first and the root last, so a final path only ever holds a complete clone and a real root directory implies every workspace path was placed. Each rename lands only where the final path is absent or an empty directory; a non-empty directory, file or symlink that appeared there during setup makes the rename fail and stays as it is. Any rename failure → delete staging, abort naming the blocking path and the paths this run already placed. Placed paths stay; the next implement entry treats them as leftover directories.
8. **Confirm.** Every placed path is a real directory by `lstat`, and `git status --porcelain=v1 -uall` limited to the placed and leftover paths reports nothing. This catches a `.gitignore` inside the placed tree, which the pre-placement Checks cannot see. Failure → abort naming the paths; nothing removed.
9. Write the done marker `clone` and print the outcome line.

**Symlink fallback** first re-reads every final path it will link; if a directory (empty or not) or file now sits at one, it aborts naming it and creates nothing, because a symlink cannot replace it and linking around it would mix trees. Otherwise it creates today's root and workspace symlinks (same targets, same strict checks, root first), prints a warning naming the reason, and writes the done marker `symlink`.

### Checks

The Checks apply to staged trees (judged at the final path each will be placed at) and to leftover directories (judged where they are). A set of trees passes when all hold:
- **Real directories.** Each tree's top is a real directory by `lstat`.
- **Ignored.** Every entry inside them other than a directory, at its final path, is git-ignored in the worktree, by the same rules `git status --porcelain=v1 -uall` applies (so `status.showUntrackedFiles` does not matter). A git error fails the Check.
- **Links stay inside.** Every symlink inside them, resolved as it will resolve once every staged tree is in place (paths under a tree not yet placed are read from its staging copy; every other path from the worktree), ends at an existing path inside the worktree. An absolute link, a link that escapes the worktree, a link loop, and a link that dangles (including one that already dangled in the main checkout) all fail. A workspace link such as `node_modules/a -> ../packages/a` passes because it resolves to the worktree's own `packages/a`; a pnpm-style workspace link into the root tree passes because the root's staged copy is read.

A failing Check names the first offending path. The Checks apply only to trees holding no tracked files; a directory the branch commits is the branch's own and is left alone.

### Interrupts and re-entry

Each row below is a point where the process can stop. The next implement entry handles it as shown, without moving or removing anything at a final path.

| ID | Stops after | On disk at re-entry | Re-entry outcome |
|---|---|---|---|
| K1 | `git worktree add`, before the branch is recorded | Registered worktree, no root `node_modules`, no done marker; `status.json` has no branch | First-implement path reuses the registered worktree without touching `node_modules`, records the branch; the step sees a missing root and runs full setup |
| K2 | During probe, staging or the pre-placement Checks | Partial staging; final paths absent | Staging deleted; full setup |
| K3 | Some workspace renames, before the root rename | Some workspace paths hold complete clones; root missing | Those are leftover directories: kept and excluded; full setup for the rest, with the pre-placement Checks covering them. If the gate falls back or a Check fails, the step aborts naming them; nothing is linked around them |
| K4 | Root rename, before Confirm or the done marker | Root and workspace paths hold complete clones | Root is a real directory: run the Checks on the leftovers; pass → done `existing`; fail → abort naming them, nothing removed |
| K5 | During symlink fallback | Root link present (created first), some workspace links missing; or nothing created | Root link present → lenient repair, done `symlink`; nothing created → full setup |

A placement or Confirm failure without an interrupt leaves the same on-disk states as K3 or K4 and re-enters the same way.

### Outcome line and messages

One info line per completed setup: dependencies cloned, linked with the reason, or existing kept. Aborts name each path the operator must inspect or remove. The abort when the main checkout has a `package.json` but no installed `node_modules` stays in the same condition but no longer claims canon always symlinks: it says canon needs the main checkout's dependencies installed to set up task worktrees. `ensureWorktree()`'s reuse message no longer mentions repairing workspace links; the step prints today's repair message when it repairs.

Unchanged: `.env*` linking (still only at creation); the dirty-tree and ship gates' `verified-symlink` exemptions (still needed for the fallback); Codex sandbox flags.

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Fix location | Give each worktree its own `node_modules` | Keep the symlink and add its real target as an extra Codex writable root (`--add-dir` fresh, `-c sandbox_workspace_write.writable_roots` resumed; both verified working) | Fixes the sandbox failure and cross-task cache sharing, isolates dependency changes, and keeps the main checkout's dependencies out of the sandboxed implementer's reach | `Human` |
| Install step | None: clone or symlink only; an opt-in install is a backlog item | Run the lockfile's package manager when cloning is not possible | Two review rounds showed the install step carries most of the risk (process groups, timeouts, heartbeat gaps, lifecycle scripts, pnpm/branch-added workspaces, re-entry); clone-only fixes the common macOS case | `Human` |
| Clone precondition | `package.json` and every recognised lockfile byte-identical | Clone whenever cloning works | A branch whose dependencies already differ would get a tree that does not match it; the symlink is no worse than today | `Author` |
| Clone primitive | Clone-or-fail per file (e.g. Node `fs.cp` with `COPYFILE_FICLONE_FORCE`), behind a one-file probe | `cp -c -R` (faster: 11.7 s vs 20.7 s measured) | `cp -c` silently byte-copies when cloning is unsupported; the probe makes the unsupported case fail before any work | `Author` |
| Symlinked clone sources | Fall back to symlinks for the whole set when the main checkout's root or any cloned workspace `node_modules` is itself a symlink | Clone the link's target tree | A verbatim copy of a source link places a link back to the shared install (spec review round 2 fixture); cloning the target instead copies a tree canon does not own and whose layout it cannot check. The fallback is today's behavior | `Author` |
| Symlinks in the clone | Copy verbatim, then require every link to resolve to an existing path inside the worktree; otherwise symlink-fall back the whole set | Rewrite escaping links to their main-checkout targets and keep cloning | Rewriting reintroduces writes outside the worktree and needs per-link rules; the common shapes (`.bin`, pnpm `.pnpm`, npm workspace links) already resolve inside, and a `file:` dependency outside the repo keeps today's working symlink | `Author` |
| Links already dangling in the main checkout | Fail the Checks (fall back) | Tolerate links that dangle in the source too | One uniform rule; such trees are rare, and the fallback behaves exactly as today | `Author` |
| When the Checks run | Before placement, on the staged trees judged at their final paths; a post-placement `git status` confirms, and its failure aborts | After placement, undoing placement on failure (round 2's design) | Undoing placement moved and deleted whatever was at a final path, including files an operator wrote there meanwhile (spec review round 2). Deciding fallback before placement removes every undo path, so the step never deletes at a final path | `Author` |
| Ignore check | Per-file ignore query on final paths before placement, plus a post-placement `git status -uall`; fall back for the whole set | Check only the root, or fall back per workspace | A root-anchored `/node_modules` rule ignores the root but not workspaces, and `node_modules/*` with a negation passes the directory query while leaving files visible; the per-file query matched `git status` on five rule sets; all-or-nothing keeps a fresh setup from mixing trees | `Author` |
| Empty directory at a final path | Treat it as absent: placement's rename replaces it; a symlink fallback aborts naming it | Claim each final path with an exclusive `mkdir` before renaming onto it | Node has no exclusive rename. An empty directory holds no data, and rename already refuses a non-empty directory, file or symlink. A `mkdir` claim adds a state where an interrupt leaves an empty canon-made root, which re-entry would read as `existing` with no dependencies | `Author` |
| Different filesystem for the worktree | Gate fallback, checked before cloning | Let the first rename fail with `EXDEV` | Fails fast without a 20 s clone, and keeps every placement failure an abort | `Author` |
| Interrupt handling | Stage in the private git directory, place by atomic rename, decide re-entry from on-disk state; never move or remove anything at a final path | Record created or pending paths and delete them on re-entry | A marker is not proof of who created a path (spec review round 1); with atomic placement a final path is always complete, so re-entry never needs to delete one | `Author` |
| Leftover directory that fails the Checks, or that stands in the way of finishing as a clone (gate fallback) | Abort naming it; nothing removed, nothing linked around it | Delete it when a recorded inode identity proves canon placed it, or link the root and remaining workspaces around it | Reachable after an interrupt (K3, K4), a placement failure, or an operator install before the first done marker. Deletion keyed on identity records risks operator data; linking around a kept workspace clone can leave its links resolving through the root symlink into the main checkout, breaking the link rule | `Author` |
| Placement | A separate step after `ensureBranch()` in the implement phase; `ensureWorktree()` does no `node_modules` work | Inside `ensureWorktree()` | Runs after the branch is recorded and heartbeats ticked, keeps `ensureWorktree()`/`ensureBranch()` synchronous, and stops the reuse path from linking workspaces before the step can choose clone (K1) | `Author` |
| Cache directories inside the clone | Cloned along with everything else | Exclude `.tmp`, `.vite`, `.astro`, `.cache` | Each worktree's copy is private, so it no longer leaks between tasks; incremental tools validate their own state; excluding names is a growing list | `Author` |
| Main checkout without installed deps | Keep the abort (reworded), also when the step needs full setup | Skip it and let the worktree start without `node_modules` | No install step exists to fill the gap | `Author` |
| Pre-change worktrees | Never migrated. The normal case (verified root symlink, no done marker) is handled exactly as today's reuse (lenient repair), then marked `symlink`. One whose root is a real directory lands in the real-directory row: strict workspace-link checks, plus the Checks if the root holds no tracked files | Migrate them to a clone on next implement entry | Rewriting a live dependency tree mid-task on a delicate surface, for a benefit that ends at ship; without a creation marker the real-root case cannot be told apart from a fresh one | `Author` |
| Wrong-target root symlink with no done marker | Abort (today's new-worktree check), for new and pre-change worktrees alike | Proceed silently, as today's reuse path does for pre-change worktrees | Without a creation marker the step cannot tell the two apart; a pre-change worktree reaches this only when the main checkout's `node_modules` was removed or moved, where the implementer would fail anyway and the message says what to fix | `Author` |

## Non-Goals

- No package-manager install of any kind (backlog: opt-in install step).
- No change to Codex sandbox flags, `--add-dir`, or `writable_roots` (AC-12 backs this).
- No migration of pre-change worktrees: none is ever re-cloned (AC-9 backs this). One with a real root directory does get the real-directory row's checks (Judgment Calls).
- No byte-copy fallback when cloning is unsupported; those worktrees keep today's symlink (AC-3 backs this).
- No rewriting of symlinks inside the clone, and no cloning through a symlinked source.
- No automatic cleanup of leftover directories; the operator removes the paths an abort names (AC-16 backs this).
- No pnpm-specific workspace discovery (`pnpm-workspace.yaml`); eligibility stays `resolveWorkspaceDirs()`.
- No change to `worktree: false` tasks (AC-10 backs this).
- No fix for `.env*` links skipped when creation is interrupted before linking (K1). That gap exists today and is unchanged.
- No protection against concurrent modification of the worktree during dependency setup (for example a workspace directory swapped for a symlink between the Checks and placement, or a package retargeted between placement and Confirm). Setup runs on a fresh worktree before any agent starts in it, and assumes nothing else writes there while it runs — the same check-then-act assumption today's linking makes. The Checks and Confirm guard against the worktree's state as found, not against tampering mid-setup. Decided by the human after spec_review round 3.

## Acceptance Criteria

Tests run the step in a child process where kill points are needed, through a test seam selected by environment variable (the existing worktree helpers already run `ensureWorktree()`/`ensureBranch()` in a child). "Seam" below means a test-only replacement for the clone primitive or the rename, or a pause at a named point. `ensureBranch()` refuses to create a worktree while the main checkout has untracked non-pipeline files (`assertRepoRootCleanBeforeFirstWorktree()`), so a fixture whose condition would make the main checkout dirty (a non-ignored `node_modules`, a visible `node_modules/extra`, a symlinked `node_modules` under a slash-only rule) sets that condition up after `ensureBranch()` creates the worktree and before the step runs, or changes the worktree's own `.gitignore`.

- [ ] AC-1 (red-first): A test creates a new task worktree through `ensureBranch()` and then runs the dependency step on a fixture repo with a `package.json`, an installed `node_modules` (a nested file and a relative symlink inside `node_modules`), identical `package-lock.json` on both sides, and a `.gitignore` of exactly `node_modules/`, with the clone primitive replaced by a seam that copies and reports success. It asserts the worktree's `node_modules` is a real directory (`lstat` not a symlink), the nested file is present, the relative symlink resolves inside the worktree, the info line says cloned, the done marker records `clone`, and no staging directory remains. On pre-change code the test fails because `node_modules` is a symlink.
- [ ] AC-2: Gate fallbacks, one row each, every row ending in today's symlinks (`probeNodeModulesEntry()` returns `verdict: 'verified-symlink'` for the root and each eligible workspace), a warning naming the reason, done marker `symlink`, no real directory at any final path, and no staging left: `package.json` differs; a lockfile differs; a lockfile exists on one side only; root `node_modules` not ignored; a workspace `node_modules` not ignored while the root is (`.gitignore` of exactly `/node_modules`); clone probe fails; a seam reports the staging directory on a different filesystem from the worktree (the clone seam is never called). A further row with `.gitignore` of exactly `node_modules` (no slash) clones.
- [ ] AC-3: Clone-or-fail: a unit test captures the options of every production clone and probe call and asserts each uses a force-clone mode and copies symlinks verbatim, and `grep -n "cp -c" src/orchestrator/worktree-deps.ts` returns nothing. Where the test host supports copy-on-write clones, one separate test runs the real primitive and asserts that writing a file inside the clone leaves the main checkout's `node_modules` unchanged; it does not share a `test()` block with assertions that must run everywhere.
- [ ] AC-4: Failures, each ending as stated with the done marker absent unless a fallback writes `symlink`. (a) The seam fails on the Nth file during staging: no real directory at any final path, no staging left, symlink fallback, warning. (b) Pre-placement ignore Check, using the fixture `.gitignore` = `node_modules/*` then `!node_modules/extra`, a file `node_modules/extra` added to the main checkout after the worktree exists, and `git config status.showUntrackedFiles no` in the repo: the gate's directory query passes, the Check names `node_modules/extra`, no final path was ever created (a pause seam at placement is never reached), symlink fallback, warning naming the path. (c) A rename seam fails for the root after the workspaces were placed: the step aborts naming the root and the placed workspace paths; the placed workspace clones remain byte-for-byte; no symlink is created; no staging remains; re-entry with the seam off finishes with done marker `clone`. (d) Confirm: with `.gitignore` = `node_modules/*` and a `node_modules/.gitignore` containing `!keep.txt` plus a file `node_modules/keep.txt` in the main checkout, the step places the clone, then aborts naming `node_modules/keep.txt`; the placed root remains; no symlink, no done marker.
- [ ] AC-5: Sources and symlinks, in a fixture with npm `workspaces` (`packages/a`), each row checked after the step: a root link `node_modules/a -> ../packages/a` clones and the worktree's `node_modules/a` resolves to the worktree's own `packages/a` (not the main checkout's); a workspace `packages/a/node_modules/dep` link into the root tree (`../../../node_modules/.store/dep`, the pnpm shape) clones and resolves inside the worktree's root clone; a `.bin` link through a linked package directory (`.bin/x -> ../pkg/bin/x.js` with `pkg -> .pnpm/pkg/node_modules/pkg`) clones; a link to a sibling directory outside the repo (`node_modules/linked -> ../../linked`, the `file:` shape) falls back to symlinks; under the nested worktree layout, a relative link that resolves to the main checkout's existing `packages/a` (`node_modules/out -> ../../../../packages/a`) falls back; an absolute link to a path in the main checkout falls back; a link that already dangles in the main checkout falls back. Source rows: the main checkout's root `node_modules` is a symlink to an installed tree outside the repo → falls back (the worktree's `node_modules` is a verified symlink, done marker `symlink`, and nothing was cloned), and the same for a workspace's `node_modules` source; a clone seam that stages the root as a symlink instead of a directory → falls back. Each fallback warning names the offending path. No row ends with done marker `clone` while any final path is a symlink.
- [ ] AC-6: Workspace outcomes follow the root, in a fixture with npm `workspaces`: a cloned root yields cloned workspace directories; a symlinked root yields today's workspace links and per-workspace info lines. A new worktree whose root `node_modules` is a committed real directory gets no root setup, today's workspace-link behavior, and done marker `existing`.
- [ ] AC-7: Fail-closed: a committed wrong-target link at a workspace path aborts full setup before anything is written (no clone, no symlink, no staging, no done marker), with today's message. A wrong-target root symlink with no done marker aborts with today's new-worktree message.
- [ ] AC-8: Interrupts. One test per row of the Interrupts table (K1–K5): it stops the process at that point (K1 by registering the worktree with git and leaving the branch unrecorded; K2–K5 by a seam that pauses there until the parent SIGKILLs the child), asserts the on-disk state in the table, runs implement entry again, and asserts the table's outcome. Operator leftovers (untracked, ignored, no done marker, root missing) at a workspace path: (a) when it passes the Checks it survives byte-for-byte, is excluded from the clone, and the root is cloned; (b) when it contains a link that escapes the worktree, the step aborts naming it, the root is never placed, and the leftover survives unchanged; (d) when the gate falls back (a lockfile differs), the step aborts naming it, creates no symlinks, and the leftover survives unchanged. Entries that appear during setup, using a pause seam after the pre-placement Checks and before the first rename: (e) an empty directory created at a missing workspace path is replaced by the clone and setup ends with done marker `clone`; (f) a directory holding one file created there survives byte-for-byte, the step aborts naming it, any paths already placed stay, no symlink is created, no done marker; (g) using a pause seam after the workspace renames and before the root rename, a file written into a placed workspace clone, followed by a rename seam failing the root, survives byte-for-byte and the step aborts. (h) Using a pause seam after the root rename and before Confirm, with the AC-4(d) fixture, a file written into the placed root survives byte-for-byte when Confirm fails and the step aborts. Empty directories present before the step (untracked, no done marker): (i) an empty root `node_modules` is cloned over and setup ends with done marker `clone`, never `existing`; (j) with a lockfile that differs, the step aborts naming the empty root, creates no symlink, and the directory survives. (c) Across all K-row and (a)–(j) tests, no file under a final path that existed at any point before the step's last action is removed, except for an empty directory replaced in (e) or (i).
- [ ] AC-9: Reuse: a done marker `clone` or `existing` makes the step a no-op (seam not called, no info line, a sentinel file inside a cloned `node_modules` survives); done marker `symlink` gets today's missing-workspace-link repair and repair message; a pre-change worktree (root verified symlink, no done marker) gets today's repair and repair message, keeps its root symlink, and ends with done marker `symlink`; a worktree path git does not have registered for the task branch gets nothing.
- [ ] AC-10: `ensureWorktree()` alone does no `node_modules` work: on a new worktree it leaves no root or workspace `node_modules`, and on reuse of a registered worktree with a missing workspace link it creates no link and its message does not mention repair. The dependency step runs only for worktree tasks, after `ensureBranch()` in the implement phase; a `worktree: false` task gets no step output and no marker. `ensureWorktree()` and `ensureBranch()` keep their synchronous signatures (`git diff` shows no `async` added to either), and the existing heartbeat tests in `tests/run-task-safety-staging.test.ts` pass unchanged.
- [ ] AC-11: Gates with real directories (regression guard; passes on current code too, because ignored directories never reach `git status`): the QA-artifacts commit and the ship gate accept a worktree whose root and workspace `node_modules` are real, git-ignored directories. Added alongside the existing exemption tests in `tests/run-task-safety-staging.test.ts` and `tests/run-task-ship-worktree-state.test.ts`; existing `verified-symlink` exemption tests pass unchanged.
- [ ] AC-12: Codex argv is unchanged: the existing argv pins in `tests/agent-backend.test.ts` pass without edits, and `git diff` on `src/orchestrator/agents/codex.ts` is empty.
- [ ] AC-13: Existing tests that depend on `ensureWorktree()` creating or repairing `node_modules` links, or assert "missing" or the repair message after worktree creation or reuse, are updated. A spec-time sweep (`grep -rln node_modules tests/`, callers of `ensureBranch()`/`ensureWorktree()` in tests) found them in `tests/run-task-safety-worktrees-pr.test.ts`, `tests/run-task-safety-staging.test.ts` and `tests/run-task-safety-helpers.ts`; tests that create links by hand (`tests/run-task-ship-worktree-state.test.ts`) or load `tsx` from canon-ai's own `node_modules` are unaffected. Updated tests run the dependency step where they need `node_modules`, and keep their symlink expectations by using fixtures without matching lockfiles or with the clone seam failing; each changed expectation is named in the handoff.
- [ ] AC-14: The main-checkout pre-check message no longer contains "symlinks node_modules" and still aborts in the same condition, both before worktree creation and when the step needs full setup (K1 with the main checkout's `node_modules` removed); a test asserts all three.
- [ ] AC-15: Docs: `docs/pipeline-orchestrator.md` §"Shared dependency links" (and its `templates/` mirror via `npm run sync-templates`) describes the gate, the clone-or-symlink outcome, the Checks, the outcome line, fallback warnings and abort messages, the workspace rule, the done marker, the final-path rule and on-disk re-entry, and that workspace-link repair applies only to linked worktrees; it no longer says worktree creation links `node_modules`. The QA-end exemption paragraph in the same doc notes that cloned, git-ignored directories never reach that gate. `docs/decisions.md` gains a dated entry recording why canon stopped sharing one dependency tree across worktrees, why it does not install, and why the step never moves or removes anything at a final path.
- [ ] AC-16: Removal is confined to staging: every removal in the dependency step goes through one helper that refuses (throws, removing nothing) any path not inside the worktree's staging directory, and a unit test passes the worktree's `node_modules` and a workspace `node_modules` path to that helper and asserts both throw and both paths survive. `grep -nE "\b(rm|rmSync|rmdir|rmdirSync|unlink|unlinkSync)\(" src/orchestrator/worktree-deps.ts` lists only lines inside that helper.

## Design

### Affected Files

| File | Change |
|---|---|
| `src/orchestrator/worktree-deps.ts` | New module: the dependency step (state table, gate, probe, staging, Checks, placement, Confirm, symlink fallback, done marker, outcome line, staging-confined removal helper) and its test seams |
| `src/orchestrator/worktree.ts` | Remove all `node_modules` work from `ensureWorktree()` (root link, workspace links, reuse repair); export the helpers the step reuses; reword the pre-check and reuse messages |
| `src/orchestrator/phases/implement.ts` | Await the dependency step after `ensureBranch()` for worktree tasks |
| `dist/orchestrator/run-task.js` | Rebuilt output |
| `src/cli/commands/watch.ts` | Update the comment listing synchronous setup windows (node_modules setup is no longer one) |
| `scripts/normalize-dist-paths.mjs` | Update the comment's stale `worktree.ts` line reference and "symlinked" wording |
| `tests/run-task-safety-helpers.ts` | Fixture options for lockfiles, `.gitignore` rules, git config, symlinked sources and installed-tree symlinks; clone, rename, filesystem and pause seams via env vars; a helper that runs `ensureBranch()` plus the step in a child process |
| `tests/worktree-node-modules-setup.test.ts` | New tests for AC-1 through AC-10, AC-14 and AC-16 |
| `tests/run-task-safety-staging.test.ts` | AC-11 QA-artifacts gate test; AC-13 expectation updates |
| `tests/run-task-ship-worktree-state.test.ts` | AC-11 ship gate test |
| `tests/run-task-safety-worktrees-pr.test.ts` | AC-13 expectation updates |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Rewrite §"Shared dependency links" and note the QA-end exemption per AC-15 (edit root, then sync the mirror) |
| `docs/decisions.md` | New dated decision entry per AC-15 |
| `docs/codebase-map.md` | Add the `worktree-deps.ts` row; update the worktree row and the dist-normalizer row's "worktree symlink" wording |

### Implementation Notes (non-binding; owned by plan/implement)

- Private git directory paths via `git -C <worktree> rev-parse --path-format=absolute --git-path canon-deps-done` and `... canon-deps-staging` (cwd must be the worktree; `gitSafeAt()` in `src/orchestrator/git.ts`). Staging there is on the main checkout's volume, so cloning from the main checkout works. The filesystem gate compares `stat().dev` of the staging parent with each final path's parent directory.
- Clone with `fs.promises.cp(src, dst, { recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE_FORCE })`; probe with `fs.promises.copyFile(oneFile, <staging>/probe, COPYFILE_FICLONE_FORCE)`.
- Ignore Check: feed the final path of every non-directory staged or leftover entry, NUL-separated, to `git -C <worktree> check-ignore --stdin -z -v -n --no-index`; any path with no matching pattern or a matching `!` pattern fails; a non-zero exit other than "none ignored" fails the Check. Measured at about 50 ms per 1,340 paths.
- Link Check: resolve each link component by component starting from the worktree's realpath, with up to 40 link hops; whenever the path being built lies under a final path this run will place, `lstat`/`readlink` the matching path in staging instead. The spec-time prototype in `notes.md` covered the shapes listed in Problem; port it with tests rather than trusting it. Containment via `isContainedIn()` against the worktree's realpath.
- Placement uses `fs.promises.rename`; do not pre-check the destination and do not retry. An empty directory left by a run is only ever the clone of an empty source.
- Write the done marker as a temp file plus rename.
- "Holds no tracked files": `git ls-files -- <path>` empty.
- `exemptNodeModulesPath()` is not exported; gate tests go through `isExemptNodeModulesEntry()` or the gate entry points.
- `ensureBranch()` returns `void`; the step can resolve the worktree via `worktreePath(taskIds[0])` and `findExistingWorktreeForBranch()`.

### Interaction Dependencies

- `exemptNodeModulesPath()` / `isExemptNodeModulesEntry()` in `src/orchestrator/main.ts` keep handling the symlink fallback; cloned directories rely on `.gitignore`, which the Checks and Confirm enforce in the same `-uall` form as those gates.
- Reroutes and code-review iterations re-enter implement; the done marker makes the step a no-op.
- `--ship` worktree cleanup (`git worktree remove --force`) removes the worktree, its cloned `node_modules`, and the private git directory with the marker; behavior unchanged.
- Mixed-mode Codex implement and fix-up runs gain writable caches without any sandbox change.

### Data Model Changes

A done marker, and transiently a staging directory, in each worktree's private git directory (removed with the worktree). Nothing is recorded in `status.json`.

## Validation Required

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test` — full suite
- [x] `npm run build` — `dist/orchestrator/run-task.js` changes and must match a fresh build
- [x] `npm run sync-templates:check` — `docs/pipeline-orchestrator.md` is canon-managed
- [x] `npm run docs-refs-check`

E2E: N/A — canon-ai has no end-to-end surface beyond the unit suite.

## Docs Impact

`docs/pipeline-orchestrator.md` (mirror `templates/docs/pipeline-orchestrator.md`), `docs/decisions.md` and `docs/codebase-map.md` are edited (Affected Files). `README.md` §"Trust model" is unaffected (no new unsandboxed execution). `docs/architecture.md` §Isolation and `docs/product-context.md` mention worktrees but not dependency setup; QA confirms they stay accurate.

## Known Risks

- **Linux ext4, Windows, cross-volume worktree roots and symlinked installs keep the bug.** Cloning is unsupported or refused there, so they fall back to symlinks and mixed-mode Codex still cannot write `node_modules` caches. The backlog's opt-in install item is the follow-up.
- **Re-entry correctness rests on atomic rename.** Placement must be a single rename of each whole directory on one filesystem; a copy-then-delete anywhere in that path reintroduces partial final paths. AC-8's K-row tests and AC-16 are the guards.
- **The pre-placement link resolver is new code.** A resolver bug that passes an escaping link would place a clone whose link writes outside the worktree. AC-5's rows cover each observed shape; Confirm does not re-check links.
- **Aborts leave work for the operator.** After a placement failure, a Confirm failure (a `.gitignore` inside the tree), or a K3/K4 interrupt followed by a gate fallback or failing Check, the operator must remove the named directories by hand before setup can finish. Each needs an interrupt, a concurrent edit, or an unusual tree.
- **Operator edits inside a canon clone before the done marker** are kept and checked, not reset; a tree that fails the Checks aborts rather than being replaced.
- **An empty directory at a final path is replaced** by a clone, or makes a symlink fallback abort. No data is lost; any entry with content survives and aborts setup.
- **Pre-change worktrees with a dangling root link now abort** on implement entry instead of proceeding (Judgment Calls, last row).
- **Clone time.** Tens of seconds for a large tree (20.7 s measured for 75k entries) plus the Checks' walk and ignore query. It is non-blocking, so heartbeats stay fresh, but it adds to every new task's first implement entry.
- **Stale clone source.** A clone copies whatever the main checkout has installed; if that install is behind its own lockfile, the worktree inherits it — the same as today's symlink.
- **Platform-gated test silently skipping.** AC-3 keeps the real-clone leg separate so required legs run everywhere; the other ACs use the copying seam and run on every host.

## Human Test Plan

1. On a Mac, in a project that uses npm and has its dependencies installed, start a new task and let it reach implementation.
2. Watch the run log when implementation starts.
   Expected: one line saying dependencies were cloned.
3. Let the implementer run the project's type check.
   Expected: it passes without any "operation not permitted" or "read-only file system" errors about build caches.
4. During that task, add a package inside the task's workspace and run the project's install there.
   Expected: the package appears in that task only; your main checkout's dependencies are unchanged.
5. Start a task and stop it while dependencies are being cloned, then start it again.
   Expected: setup finishes on the second run and the task proceeds normally; nothing you installed yourself is removed.
6. Start a task in a project whose task branch already has a different lockfile from your main checkout.
   Expected: a warning that dependencies were linked because the lockfile differs, and the task proceeds as before.
7. In a project with a local dependency that lives outside the project folder, start a task.
   Expected: a warning that dependencies were linked because a link points outside the task's workspace, and the task proceeds as before.
8. Ship a task.
   Expected: shipping and cleanup behave as before, with no complaints about dependency files.
