# Spec: exempt-node-modules-link-implement — Ignore canon's own node_modules link in implement checks

> Written by: Claude | Review by: spec reviewer
> Status: draft (revision 3)

## Problem

Canon links each task worktree's root `node_modules`, and each eligible npm workspace's, to the main checkout. A repo that ignores `node_modules/` with a trailing slash does not ignore those links, because that rule matches directories only. Git then reports `?? node_modules` and `?? packages/x/node_modules`. The QA-end commit, `--push` / `--pr` and `--ship` already recognise and exempt canon's verified link (`isExemptNodeModulesEntry()` and its private helper `exemptNodeModulesPath()` in `src/orchestrator/main.ts`). The implement-phase checks do not, so they treat the link as the implementer's change:

1. **The implement change gate can pass when nothing changed.** `collectImplementChangeSet()` (`src/orchestrator/git.ts`) returns every untracked path. `evaluateImplementChangeGate()` (`src/orchestrator/validation.ts`) matches a directory entry by prefix, so `packages/x/node_modules` satisfies an Affected File of `packages/x/`, and any link satisfies `./`.
2. **The gate's block message gives wrong advice.** It lists the link under "Other files that did change" and says to commit or discard it. The link also makes `dirtyOutside` non-empty in `buildChangeGateReason()`, so on an empty branch the printed accept command omits the `--force` it needs.
3. **`canon task accept <id> implement` refuses** without `--force`, naming the link as uncommitted source (`src/task/index.ts`).
4. **The code-review revision check is defeated.** `runImplementPhase()` warns, drops the session and blocks implement with exit code 2 when a revision changed nothing meaningful. The link counts as meaningful, so the check cannot fire.
5. **Two auto-commit checks have the same gap** (GitHub issue 12): `operatorAcceptedImplement()` returns false, and the empty-Changes-table branch of `autoCommitCode()` aborts (both in `src/orchestrator/main.ts`). Current call paths rarely reach either with only the link dirty.

**Mechanism confirmed.** It is deterministic: the same ignore rule and link give the same result every run.
- Items 2 and 3: observed on 2026-12-29 in a live run of the current build in a scratch repo with `node_modules/` in `.gitignore`. The block printed `Other files that did change: "node_modules"` and an accept command without `--force`; accept then failed with `working tree is not clean ... ?? node_modules`.
- Item 1: a scratch worktree with both links showed `?? node_modules` and `?? packages/x/node_modules` under `git status --porcelain=v1 -uall`. The prefix match in `evaluateImplementChangeGate()` accepts that second path for `packages/x/`. Traced, not run end to end.
- Items 4 and 5: traced in the named functions with the input `?? node_modules`. `isMeaningfulRevisionChange('node_modules')` is true, and `isPipelineOwnedPath` does not cover the path.

## Decision

Every implement-phase check that asks "what did this session change?" or "is this worktree dirty?" ignores canon's own verified `node_modules` link, using the same rule the QA-end, push and ship gates use today. There is one implementation of that rule, in a module those checks can import without an import cycle.

The rule itself does not change. An entry is canon's link only when it is untracked, sits at the root or at an eligible workspace's `node_modules`, and a filesystem probe confirms it is a symlink to the matching main-checkout path. Anything else at those paths still counts as a change.

One existing exception carries over. In a run with `worktree: false`, the active checkout is the main checkout, so the root probe compares the path with itself and exempts any resolvable untracked root `node_modules` symlink, wherever it points. An existing QA-end test pins that behavior.

The exemption applies before any decision that reads the change set or dirty set, so the gate's verdict, its message and its `--force` advice all agree.

**The link rule only removes entries.** It takes canon's verified link out of what a check reads and decides nothing else. Every entry it does not exempt goes to the check's existing criteria, unchanged:

- The change gate and the auto-commit checks ignore the running tasks' own folders (`tasks/<id>/…`) and the pipeline telemetry files.
- The revision check counts a path as meaningful only outside `tasks/`, or when it ends in `/handoff.md` or `/notes.md`. A non-exempt `node_modules` entry anywhere under `tasks/` (for example a regular file at `tasks/other/node_modules`) therefore stays not meaningful, as today. This is kept as a named quirk of that classifier.
- Implement accept ignores the accepted tasks' own folders and the pipeline telemetry files. It resolves a symlink to its target before asking whether a path is inside a task folder, and that stays as it is today (Non-Goals).

**Auto-commit never commits canon's link.** The auto-commit stages exactly the file paths the handoff Changes table lists (the handoff template's file-by-file contract), so it needs its own handling:

- When the handoff Changes table names a path that the link rule verifies as canon's link, auto-commit aborts before staging anything. The message names that row, says canon's link is never committed, and tells the operator to remove the row. The index and HEAD are unchanged. A listed `node_modules` path that fails verification is staged as any other listed path is today.
- When the handoff lists files next to canon's unlisted link, auto-commit stages and commits the listed files and leaves the link untracked. This already holds today, because the post-staging checks skip untracked entries; an AC pins it.
- The review-entry retry (`retryImplementAutoCommitAtReviewEntry()`) does not count canon's link as pending work. A handoff whose only uncommitted listed path is the link does not trigger a retry.

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Issue 12's two auto-commit sites, which current call paths rarely reach | Fix both | Leave them and keep the issue open | The fix is small with a shared rule, and it closes the issue | `Human` |
| Task marked delicate | Delicate | Size S without the flag | `docs/product-context.md` lists auto-commit and validation gates as delicate | `Human` |
| An accept with only the link dirty and an empty committed diff | Still needs `--force`; the block message now prints it | Let accept pass without `--force` | The empty-diff refusal is a separate, deliberate guard | `Author` |
| A root `node_modules` symlink in a `worktree: false` run | Exempt it, as the existing gates do | Apply the exemption only in a distinct task worktree, so the implement checks count the project's own symlink | One rule for every gate. The link is project setup, not implementer work, and limiting the shared rule would change a pinned QA-end behavior | `Author` |
| Workspace lookup warnings at the new call sites | Print none | Print them as the existing gates do | Worktree setup already reports them, and repeating them inside a block message or an accept error hides the real cause | `Author` |
| A handoff row that names canon's verified link | Abort before staging and name the row | Drop the row and commit the rest | Dropping it would also need the link exempted from the post-commit coverage check and from code review's handoff-to-diff check, and it would leave a handoff claiming a change that never lands. Today the row commits the link | `Human` |
| Accept's existing rule that a symlink pointing into the task folder is a task artifact | Leave it, and only remove canon's verified link from what accept reads | Judge `node_modules` entries by their own path | The gap predates this task, needs an unusual link, and canon's own link never triggers it. Changing the rule opens further cases, such as staged renames | `Human` |
| The revision check's treatment of non-exempt `node_modules` entries under `tasks/` | Keep its existing classifier: they stay not meaningful | Count them as meaningful, like the gate does outside the running tasks' folders | This task removes canon's link from what checks read; it does not change what the revision check counts (Non-Goals). Under `tasks/` such an entry is never the implementer's source work | `Author` |

## Non-Goals

- Changing what counts as canon's link. In a task worktree, a staged entry, a regular file and a symlink to anywhere else keep counting as changes (AC-6), apart from accept's existing treatment of links into the task folder, below. A real directory is outside the fixtures: the trailing-slash rule hides it from git status.
- `.env*` links that a repo does not ignore.
- What the revision check counts apart from the link. Without continued usage-limit ranges it reads uncommitted files only, so a revision that commits all of its own work is reported as unchanged. Repos whose ignore rule hides the link already behave this way. Its `tasks/` classification also stays (Decision).
- Directory rows in the handoff Changes table. The handoff contract lists files one by one; staging, coverage, code review and accept all match exact paths, and a directory row fails them today with or without the link. This task does not add directory-row support.
- The abort when the main checkout has a `package.json` but no `node_modules`, including projects with no dependencies.
- How `--pr` and `--push` stage files (GitHub issue 29).
- The parked `worktree-own-node-modules` task. It keeps the link as a fallback, so this rule stays needed.
- How accept classifies symlinks other than canon's verified link. It follows a symlink at any path, `node_modules` included, and treats one whose target is inside an accepted task's folder as a task artifact. The gate judges by the entry's own path, so the two can disagree about such a link. This is pre-existing and recorded in `notes.md` as a follow-up.
- What the task-folder rule ignores.
- Dirty-tree checks outside implement, accept and auto-commit. QA-end, `--push` / `--pr` and `--ship` keep today's behavior, proved by their existing tests passing with no changed assertions.

## Acceptance Criteria

In every AC, "link-visible worktree" means a linked task worktree of a repo whose `.gitignore` has `node_modules/`, holding canon's link, where `git status --porcelain=v1 -uall` really reports it. Each fixture asserts that status output first, so a hidden link cannot make a test pass vacuously.

- [ ] AC-1 (gate, false pass, red-first): In a link-visible worktree with an eligible workspace `packages/x` whose link is visible, a task lists `packages/x/` and the implementer changes no listed file. Implement blocks with exit code 2. A second case with Affected File `./` and only the root link visible also blocks. Both cover a first pass; one of them also covers a reroute. Verified by tests that fail on the pre-fix code because the gate passes.
- [ ] AC-2 (gate, message, red-first): In a link-visible worktree where the session changed nothing and the branch has no committed diff, the block reason does not contain `node_modules`, has no "Other files that did change" sentence and no "Commit or discard" sentence, and prints the accept command with `--force`. When another uncommitted file exists too, the reason names that file and not the link. Verified by tests on the reason text.
- [ ] AC-3 (accept, red-first): In a link-visible worktree with a committed, non-empty branch diff, a valid handoff and only the link uncommitted, `canon task accept <id> implement` succeeds without `--force`. With a workspace link visible too, it also succeeds. With another uncommitted source file present, it refuses and lists that file and not the link. With an empty committed diff, it refuses for the empty diff, not for the link. Verified by tests that run accept against the fixture repo as its own project root.
- [ ] AC-4 (revision check, red-first): In a link-visible worktree with the task's `handoff.md` and `notes.md` committed, a code-review revision that changes nothing (no new commits, no counted work from interrupted attempts, only the link uncommitted) prints the existing "produced no source-file changes" warning, drops the implementer session and blocks implement with exit code 2. This holds with and without continued usage-limit ranges. A revision that leaves an uncommitted source edit is not blocked, and neither is a continued one whose interrupted attempt committed a counted change. A revision whose only other uncommitted entry is a regular file at `tasks/other/node_modules` still blocks, as today (regression pin, not red-first). Verified by tests.
- [ ] AC-5 (auto-commit, red-first): With only the link uncommitted, `operatorAcceptedImplement()` returns true for an implement accepted at HEAD, and `autoCommitCode()` with an empty Changes table returns without aborting and without staging or committing anything. With another dirty source file, the abort still happens and lists that file and not the link. Verified by tests that call each function directly; `operatorAcceptedImplement()` may be exported for this.
- [ ] AC-6 (narrowness): In a task worktree, at a root or workspace `node_modules` path outside the task folder, each of these still counts as a change for the gate and for accept: a symlink whose target is another directory outside every task folder, a regular file, and a staged link. Verified by tests on both.
- [ ] AC-7 (one rule): The link rule is defined once, in `src/orchestrator/worktree.ts`, and the QA-end, push / PR, ship, change-set, revision, accept, `operatorAcceptedImplement()`, `autoCommitCode()` and `retryImplementAutoCommitAtReviewEntry()` checks all use it. Verified by: `grep -rnE "function exemptNodeModulesPath" src/` returns exactly one line, in `src/orchestrator/worktree.ts` (today it is in `src/orchestrator/main.ts`); `grep -nE "from '[^']*/main(\.js)?'" src/task/index.ts src/orchestrator/phases/implement.ts src/orchestrator/git.ts src/orchestrator/worktree.ts` returns nothing; and code review confirms no second copy under another name.
- [ ] AC-8 (existing gates unchanged): The existing `node_modules` tests in `tests/run-task-safety-staging.test.ts`, `tests/run-task-safety-worktrees-pr.test.ts` and `tests/run-task-ship-worktree-state.test.ts` pass with no changed assertions. Import paths in helpers may change. Verified by `npm test` and the diff.
- [ ] AC-10 (auto-commit with a listed link, red-first): In a link-visible worktree with an eligible workspace `packages/x` whose link is visible, and no operator accept:
  - The handoff Changes table lists a dirty in-scope file `src/a.ts` and `packages/x/node_modules`. `autoCommitCode()` aborts, its message names `packages/x/node_modules` and says to remove the row, `git diff --cached --name-only` is empty, HEAD is unchanged and the link is still reported `??`. The same holds when the listed link is the root `node_modules`. Red-first: the pre-fix code commits the link.
  - The handoff lists the new file `packages/x/b.ts` and not the link. `autoCommitCode()` commits `packages/x/b.ts`, HEAD's tree has no `node_modules` path, and the link is still reported `??`. Regression pin, not red-first: the pre-fix code already does this.
  - The handoff lists `src/a.ts`, already committed and clean, and `node_modules`; only the root link is uncommitted. `retryImplementAutoCommitAtReviewEntry()` returns false and HEAD is unchanged. Red-first: the pre-fix code returns true and commits the link.
  - A listed root `node_modules` that is a regular file is staged and committed as today.
  Verified by tests that call each function directly or through the existing child-process runner for the retry in `tests/run-task-safety-helpers.ts`.
- [ ] AC-9 (docs): `docs/pipeline-orchestrator.md` says the change gate, the revision check, implement accept and the auto-commit checks ignore canon's verified link and that auto-commit refuses a handoff row naming it, and where it describes the exemption it no longer says it covers only the QA-end and `human_review` checks. The canon-pipeline recovery skill lists the link among the things that do not count and need no cleanup before accept. Verified by reading both and by `npm run sync-templates:check`.

## Design

### Affected Files

| File | Change |
|---|---|
| `src/orchestrator/worktree.ts` | Home of the shared link rule, moved from the orchestrator entry file |
| `src/orchestrator/git.ts` | Leave canon's link out of the implement change set |
| `src/orchestrator/phases/implement.ts` | Leave the link out of the revision check's own status read |
| `src/orchestrator/main.ts` | Use the shared rule in existing gates; apply it in the two auto-commit checks; abort on a handoff row naming the link; leave it out of the review-entry retry's pending-work check |
| `src/task/index.ts` | Leave the link out of implement accept's dirty-tree check |
| `tests/implement-change-gate.test.ts` | Gate, message, revision and narrowness cases |
| `tests/codex-failure-reason.test.ts` | Revision cases with continued usage-limit ranges |
| `tests/task-cli.test.ts` | Accept cases (AC-3, AC-6) |
| `tests/run-task-safety-staging.test.ts` | Auto-commit and review-entry retry cases (AC-5, AC-10) |
| `tests/run-task-safety-helpers.ts` | Fixture support and the moved import |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | State the exemption for the implement-phase checks |
| `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | The link does not count and needs no cleanup |
| `src/orchestrator/prompts/templates/implement-reroute.md`, `tests/run-task-prompts.golden.json` | Leave canon's link out of the Changes table (added after code review round 2) |
| `docs/patterns.md`, `docs/architecture.md` | Same exception, and the listed-link stop (added after code review round 2) |
| `tests/recovery-hints.test.ts` | Register the listed-link recovery hint (added after code review round 2) |
| `dist/cli/index.js`, `dist/orchestrator/run-task.js` | Rebuilt bundles |

### Implementation Notes

Non-binding; plan and implement own the mechanics.

- `src/orchestrator/main.ts` imports both `phases/implement.ts` and `task/index.ts`, so the rule cannot stay there. `worktree.ts` already holds the probe and workspace helpers. `git.ts` and `worktree.ts` already import each other; a type-only import of `PorcelainEntry` adds no runtime edge. The rule calls four private path helpers in `main.ts` (`normalizeGitPath`, `matchesPorcelainPath`, `untrackedPorcelainPath`, `isNodeModulesEntryPath`) that other code there also uses, so they move with it and `main.ts` imports them.
- Filtering inside `collectImplementChangeSet()` covers both `paths` and `uncommitted`, so the gate verdict, message and `--force` advice follow together. Filter parsed porcelain entries, not path strings: the rule needs the `??` status.
- `REPO_ROOT` is fixed at import. In-process accept tests therefore see canon-ai as the root, not the fixture. Run accept in a child process or pass the root in.
- Accept has its own `parsePorcelainPath()`, which does not decode C-quoted paths. `parsePorcelainEntries()` does, and keeps the status. Do not trim porcelain output before parsing: read it with `gitSafeAtRaw()` or accept's `runGit()`, not `gitSafeAt()`, which trims.
- `resolveWorkspaceDirs()` warns by default and takes an option to stay silent.
- The listed-link abort belongs before the first staging step, so nothing needs restoring.
- The revision check's non-continued branch parses porcelain into path strings with `parsePorcelain()`; the link rule needs entries with their status, so that branch needs `parsePorcelainEntries()` before filtering.
- `checkAcceptHint` in `tests/implement-change-gate.test.ts` already runs a printed accept command in a child process. `makeNodeModulesGateFixture` and `makeWorkspaceNodeModulesGateFixture` in `tests/run-task-safety-helpers.ts` build the trailing-slash repos.
- `tests/recovery-hints.test.ts` registers every `src/` line that mentions `canon task accept` or `--reroute`, and pins some lines verbatim. Avoid those phrases in new comments and leave the pinned lines alone.
- `docs/patterns.md` §"Apply a gate exemption before every decision that reads the same dirty set — not just the one that throws" applies.

### Interaction Dependencies

- Usage-limit continuation: a resumed reroute or revision reads the same change set, so it gains the exemption.
- A run with `worktree: false`: see the exception under Decision. It now also applies to the implement checks.

### Data Model Changes

None.

## Validation Required

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test` — full suite
- [x] `npm run build` — committed `dist/` matches the output
- [x] `npm run sync-templates:check`
- [x] `npm run docs-refs-check`

End-to-end, prerender and migration checks are N/A: canon-ai has no UI or schema migration surface.

## Docs Impact

- `docs/pipeline-orchestrator.md`: edited in this task.
- `docs/codebase-map.md`: may need the shared rule's new location. QA checks it.
- `docs/patterns.md`: its exemption entries stay true; QA may cite the new sites.
- `CHANGELOG.md`: not edited here. The entry is added when the task ships, per `docs/release-process.md`.

## Known Risks

- **Over-exempting.** A rule that matched any `node_modules` path would hide a real change and bring back silent no-change passes. AC-6 pins the narrow rule.
- **Partial exemption.** Filtering the verdict but not the message, or the reverse, swaps one wrong answer for another. AC-1 and AC-2 pin both.
- **Vacuous tests.** With a bare `node_modules` ignore rule the link is hidden and every test passes on the old code. The status assertion in each fixture and the red-first requirement guard against that.
- **Import cycle.** Importing the rule from the entry file could leave a function undefined at load. AC-7 forbids it, and the build and CLI tests exercise loading.
- **Moved helper changes an existing gate.** AC-8 holds those gates' tests fixed.
- **A listed link blocks a run on a harmless row.** The abort names the row and the fix, and the review-entry retry picks the commit up again once the row is removed. It replaces a silent commit of an absolute-path symlink.
- **Rule bleeding into classifiers.** Folding the link rule into a check's own criteria could change what that check counts at other paths. The Decision keeps the rule a pure remover, and AC-4's `tasks/other/node_modules` pin holds the revision classifier fixed.

## Human Test Plan

1. In a project with its dependencies installed, whose ignore rule for the dependencies folder ends in a slash, start a small task whose implementer finishes without changing anything.
2. Expected: canon stops at implement. The message does not mention the dependencies folder, and the accept command it prints includes the force option.
3. Run the printed accept command. Expected: it succeeds.
4. Start another task, commit its work by hand, fill in the handoff's list of changes, then accept the implement step without the force option. Expected: it succeeds with no complaint about uncommitted files.
5. Start a third task whose implementer lists the dependencies folder in the handoff's list of changes alongside a real edit. Expected: canon stops before committing, names that line and says to remove it; nothing is committed. Remove the line and rerun. Expected: the real edit is committed and the dependencies folder is not.

---

## Spec Quality Checklist

> Claude: complete this before marking spec done. Fix anything unchecked.

- [x] Every AC states exactly how to verify it (not just "it works")
- [x] Affected Files uses exactly one `### Affected Files` heading under `## Design` and at most one per `## Amendment…` section (a behavior-only amendment needs none), with one file per row: comma-join extra paths for the same change in the first column, put notes in the Change column, and never put a second backticked token in a first-column note (directory entries ending in `/` are fine). Marking the spec done enforces this format, and canon re-checks it before planning and implementation. Each row has a specific change description.
- [x] Plan steps (fast tier): N/A, full tier
- [x] If this spec replaces existing behavior: frame it as one replacement ("replace X with Y; X must not exist after") and add a structural/grep AC when practical; use paired add/remove bullets only when true replacement framing doesn't fit
- [x] Non-Goals rules out the most tempting scope expansions; back load-bearing exclusions with a positive scope-bound or grep AC, not prose "NOT" alone
- [x] Symbols named in ACs actually exist in the codebase (grep-verify before marking spec done)
- [x] Known Risks covers failure modes for the trickiest ACs
- [x] Human Test Plan uses product language only (no code, no file names)
- [x] Validation Required has at least one entry marked `- [x]` (not `- [ ]`). `- [ ]` is a placeholder; the spec author flips required checks to `- [x]` before marking spec done, deletes any placeholder that does not apply, and records the N/A reason in the spec. The orchestrator's code_review pre-flight blocks if no `[x]` items are present.
- [x] (Bug/flake fixes; N/A for features/refactors) *Problem* states the confirmed mechanism and how it was confirmed, with evidence matching the mechanism class (runtime-dependent mechanisms need executed confirmation), not merely a plausible cause; *Acceptance Criteria* includes a red-first regression-test AC or an explicit environment-bound and faithful-repro-impractical escape with a deterministic alternative
- [x] N/A, bug fix. (Refactors; N/A for features/bug fixes) *Problem* records the correctness audit of each behavior declared preserved, with one outcome each (correct as-is, fixed deliberately (with its own AC), split into a separate task, or kept as a named quirk) stated before any "preserve" AC
- [x] *Judgment Calls* lists every judgment call the spec makes, each with its strongest alternative and a Decided by value (`Human` or `Author`), or says `None — <reason>`
