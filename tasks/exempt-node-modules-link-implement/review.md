# Code Review: exempt-node-modules-link-implement

> Reviewer: Claude | Spec: `tasks/exempt-node-modules-link-implement/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

Code review is synthesized by a foreman from its lenses: an anchored Claude lens that applies the Stage 1 / Stage 2 charter below and a cold-Claude lens that reads only the diff. In mixed and Gemini modes a third lens (cold-Codex or cold-Gemini), pre-obtained by the orchestrator as an unanchored diff review from a different model family, joins them; Claude mode has the anchored and cold-Claude lenses only. The foreman writes this single consolidated artifact and verdict.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

Lenses: anchored Claude (returned, `approve`), cold-Claude (returned, `approve`), cold-Codex (injected, two P2 and one P3). The anchored lens re-ran the red-first selection against a `git archive` export of `9ed8651` with the new tests overlaid: all 18 claimed red-first tests failed for the stated reason, and the full selection passes 50/50 on the branch. It also confirmed `npm run build` leaves `dist/` byte-identical and `type-check` is clean.

## Stage 1 — Spec Compliance (gate)

### Validation Gate

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification (two environment-gated `npm test` skips are unrelated and explained)
- [x] Red-first evidence recorded for each red-first AC (independently reproduced by the anchored lens against `9ed8651`)
- [x] Self-Check evidence in the effective record is not contradicted by the diff. The Restatement sweep row misses one restatement (see Finding 2); the row is incomplete rather than contradicted, so it is routed as a Stage 2 finding.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1: gate false pass | Pass | `src/orchestrator/git.ts:660` filters before the gate. Workspace `packages/x/`, root `./` and reroute cases block with exit 2 (`tests/implement-change-gate.test.ts:784-800`); red at baseline. Workspace-alias layouts are not covered; see Finding 1. |
| AC-2: gate message | Pass | `dirtyOutside` derives from the filtered set, so reason text and `--force` advice agree (`tests/implement-change-gate.test.ts:802-818`). |
| AC-3: accept | Pass | `src/task/index.ts:897` filters before the existing classifier. Root, root + workspace, dirty-source and empty-diff cases run the CLI in a child process (`tests/task-cli.test.ts:3323-3344`). |
| AC-4: revision check | Pass | Ordinary branch filtered at `src/orchestrator/phases/implement.ts:493`; continued branch uses the filtered change set. Both have red-first tests. The `tasks/other/node_modules` pin is covered link-free and link-visible (see Blocker resolution below). |
| AC-5: auto-commit checks | Pass | `operatorAcceptedImplement()` exported and filtered (`src/orchestrator/main.ts:460`); empty-Changes branch filtered (`src/orchestrator/main.ts:729-733`). |
| AC-6: narrowness | Pass | Wrong-target symlink, regular file and staged link at root and workspace still count for gate and accept; pass at baseline and after. |
| AC-7: one rule | Pass | `function exemptNodeModulesPath` appears once, in `src/orchestrator/worktree.ts:320`; forbidden-import grep is empty; no second copy found. |
| AC-8: existing gates unchanged | Pass | `tests/run-task-safety-worktrees-pr.test.ts` and `tests/run-task-ship-worktree-state.test.ts` have no diff; staging test file is additions only; existing link tests pass. |
| AC-9: docs | Pass (with Finding 2) | `docs/pipeline-orchestrator.md` and the recovery skill updated and mirrored. The reroute guidance elsewhere was not updated; see Finding 2. |
| AC-10: listed link | Pass | Abort runs before staging (`src/orchestrator/main.ts:762-779`); root and workspace listed-link cases, unlisted neighbor, retry-false and listed regular file all tested. Fails for the workspace-alias layout; see Finding 1. |

**Handoff Blocker resolution (AC-4 `tasks/other/node_modules` pin).** The implementer's split is the right reading. The link-free case is the regression pin AC-4 meant ("as today"). The link-visible case is necessarily red-first, because at baseline the visible link alone defeats the check. Both are kept. No spec change needed.

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail** — skip Stage 2 (unless the reviewer's instructions allow carrying test gaps), final verdict below is `Changes requested`

## Stage 2 — Code Quality (only if Stage 1 passed, unless the reviewer's instructions allow carrying test gaps)

### Summary

The change does what the spec asks, in the shape it asks. The shared verifier lives in `src/orchestrator/worktree.ts`, every implement-phase check filters parsed entries before any decision that reads the dirty set, failures fall closed, and the tests are honestly red-first with real link-visible fixtures. Two cold-Codex findings hold up on verification. One is a real bug in the verifier's workspace loop: the task now relies on that loop for safety decisions, and in that layout the new auto-commit guard does not fire. The other is a stale restatement in the reroute prompt that now leads implementers straight into the new abort. Both fixes are small.

### Findings

#### Correctness Bugs

1. **`code-bug` — The workspace verifier stops at the first workspace whose destination matches, so an aliased workspace hides the real one.** Source: cold-Codex (P2, reproduced by Codex); verified by the foreman against the code. `src/orchestrator/worktree.ts:349-358`.
   The loop returns `null` as soon as a workspace's canonical destination matches the entry path, even when that workspace's main-checkout `node_modules` does not verify. It never tries later workspaces that resolve to the same destination. Scenario: workspaces `packages/a` and `packages/b`. In the task worktree `packages/a` is a symlink to `packages/b`, while in the main checkout it is a real directory with no install. `ensureWorktree()` (`src/orchestrator/worktree.ts:455-493`) skips `a` because its source is missing, then links `packages/b/node_modules` to `REPO_ROOT/packages/b/node_modules`. The verifier walks the sorted list, reaches `packages/a` first (its destination is `packages/b`, so the path matches), probes `REPO_ROOT/packages/a/node_modules`, gets `not-exempt` and returns `null`.
   The result is the bug this task fixes, still live for this layout: the link satisfies a `packages/b/` Affected File in the change gate, and when the handoff lists it, the new pre-staging abort (`src/orchestrator/main.ts:762-779`) does not fire, so the link is committed. The loop predates the task. There it only made QA-end and `human_review` fail closed. This task routes the change gate and the auto-commit guard through it, where a false negative fails open.
   This is not a rule change (Non-Goals): the spec defines canon's link as a symlink at an eligible workspace's `node_modules` pointing at the matching main-checkout path, and `packages/b`'s link meets that definition. `docs/pipeline-orchestrator.md:460` already says an in-repo symlinked workspace uses its canonical destination.
   **Fix:** when a matching workspace's probe does not verify, `continue` to the next workspace. Return `null` only after the loop ends. Add a red-first test with the alias layout above, covering the change gate and a listed-link auto-commit, and confirm the AC-8 suites still pass unchanged.

2. **`code-bug` — The reroute prompt and the Human Reroute guide still tell implementers to list every path `git status --porcelain` shows, and listing canon's link now aborts auto-commit.** Source: cold-Codex (P2); verified by the foreman. `src/orchestrator/prompts/templates/implement-reroute.md:31`, `docs/pipeline-orchestrator.md:638`, `templates/docs/pipeline-orchestrator.md:638`.
   The reroute prompt says "The Changes table must list every file this task has changed — committed on the branch or dirty in the worktree (`git status --porcelain`)", and warns that an omitted untracked file will be "left out of the commit … until the QA-end check rejects it". In a link-visible worktree, `git status --porcelain` shows `?? node_modules`. An implementer following the prompt lists it, and this diff makes that row a hard stop (`src/orchestrator/main.ts:772-778`). The QA-end warning is also wrong for the link, which QA-end exempts. Per AGENTS.md §"Code Review Rules", a restatement that a contract change makes stale is a P2. The handoff's Restatement sweep row says no edit was needed outside scope, which misses this one.
   **Fix:** in the reroute prompt step 7 and in the guide paragraph at line 638 (root and mirror, via `npm run sync-templates`), add a short exception: canon's own `node_modules` links appear in `git status` but are never listed, because canon never commits them. Keep the wording adopter-neutral. Check `tests/recovery-hints.test.ts` and any prompt-snapshot tests for pinned text before editing.

#### Risk / Guardrails

(none blocking)

#### Optional Cleanup / Nit

- **Unicode-alias over-exemption (cold-Codex P3).** `src/orchestrator/worktree.ts:330-358` matches the git-reported path to the expected path after NFC normalization, then probes the configured destination, not the path git reported. This is only reachable on a filesystem that keeps NFC and NFD spellings as distinct directories (not APFS), and only with a real untracked `node_modules` in the other spelling. Very unlikely, and the logic predates the task. Since Finding 1 touches the same loop, consider probing `path.join(cwd, entryPath)`, the reported spelling, or checking that it is the same filesystem entry as the probed path.
- **A `./node_modules` (or other non-canonical) spelling misses the targeted abort** (anchored + cold-Claude: 2 lenses). `src/orchestrator/main.ts:771` matches exact strings after NFC. A differently spelled row still aborts, but through the generic "untracked on disk but git status did not report it (report this as a bug)" message. Nothing is committed either way. Whether `parseHandoffPathCell` normalizes `./` was not verified.
- **The abort names the path but not the table section** (cold-Claude). `parseHandoffChangesRows` also reads `### Changes` under `## Iteration` sections, so the row to remove may be there. Mentioning that in the message would help.
- **The recovery skill has no entry for the new listed-link stop** (anchored). Only `docs/pipeline-orchestrator.md:454` describes it. A one-line pointer in `.claude/skills/canon-pipeline/recovery.md` would help operators.
- **`docs/pipeline-orchestrator.md:131`** (anchored): "can skip work already committed at the recorded HEAD" is vaguer than the old wording about the condition (HEAD matches and nothing outside pipeline-owned paths and verified links is dirty).
- **Revision-check narrowness test** (cold-Claude). The `tasks/other/node_modules` cases cannot show that a non-canon `node_modules` outside `tasks/` (wrong-target symlink, regular file) still counts as a meaningful revision change, because the `tasks/` classifier already makes them non-meaningful. AC-6 requires narrowness only for gate and accept, and the shared filter is narrowness-tested there, so this is optional coverage.

#### Spec Gaps

(none)

### Dismissed Cold Findings

- Dismissed (cold-Claude): the root branch of `exemptNodeModulesPath` lacks the `cwdReal === repoRootReal` guard, so with `worktree: false` any resolvable untracked root `node_modules` symlink is exempt and a listed one gets the "canon's own link" abort. This is spec-intended: spec §Decision carries the `worktree: false` exception over, and the Judgment Calls row "A root `node_modules` symlink in a `worktree: false` run" chose it deliberately, with an existing QA-end test pinning it. The resulting misleading abort wording for an adopter's own symlink is accepted with that call.
- Dismissed (cold-Claude): after the listed-link abort, rerunning without editing the handoff skips the review-entry retry (`src/orchestrator/main.ts:668-669`), so the targeted message is not repeated. The anchored lens raised the same point as a nit. Spec AC-10 (third bullet) requires the retry to return false when the link is the only pending listed path. The run then stops at code review's pre-flight with "listed in handoff but not in diff … drop the row", which is still actionable. The behavior is intended.
- Dismissed (cold-Claude): `autoCommitCode()` stages with `git add -A` and no `nodeModulesExclusionArgs`, so a directory row such as `packages/x` stages the workspace link and then aborts at the staged-outside-handoff check. Directory rows in the Changes table are an explicit spec Non-Goal ("Directory rows in the handoff Changes table"), and they fail today with or without the link. The abort fails closed.
- Dismissed (anchored, Stage 2 risk): `parsePorcelainEntries()` throws on a porcelain line whose third column is not a space, where accept used to list it as dirty. That cannot happen with `git status --porcelain=v1` output read untrimmed through `runGit`, which the cold lens confirmed (`src/task/index.ts:897`). It is theoretical only.

## Final Verdict

- [ ] **Approved** — ship as-is
- [ ] **Approved with nits** — ship after addressing optional items (or not)
- [x] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
- [ ] **Spec gap** - root cause is the spec, not the code; halt for human instead of routing to implement

Address Findings 1 and 2. The nits are optional. Folding the Unicode-alias nit into the Finding 1 loop change is cheap.

## Round 2 — verifying iteration 2's response to round 1

**Scope:** Full — base `main` — reason: delicate

Lenses: anchored Claude (returned, `changes_requested`, citing a spec gap), cold-Claude (returned, `changes_requested`), cold-Codex (injected, two P2 and one P3). Handoff section reviewed: `## Iteration 2 — addressing review round 1`, which responds to round 1. Red-first and Self-Check evidence were judged across the whole handoff, using the latest filled row per check.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: pass. The re-run validation shows no `Fail` rows (`npm test` 2,729 passed, two environment-gated skips, unchanged from round 1). The anchored lens reproduced both new red-first rows by restoring the 4144531 `src/orchestrator/worktree.ts` onto 401f851: gate `actual: 0, expected: 2`, and auto-commit advanced HEAD. Both pass on HEAD. The lens also confirmed `npm run build` leaves `dist/` unchanged and the template mirrors are in sync. The effective Self-Check rows are not contradicted: the Restatement sweep row records the remaining hits outside Affected Files as a `[scope]` Blocker rather than claiming them done.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Workspace-alias case added (`tests/implement-change-gate.test.ts:802-808`); red-first reproduced. Earlier cases unchanged. |
| AC-2 | Met (unchanged from round 1) | `dirtyOutside` still derives from the filtered set. |
| AC-3 | Met (unchanged from round 1) | `src/task/index.ts:897`. |
| AC-4 | Met (unchanged from round 1) | `src/orchestrator/phases/implement.ts:493`; continued revisions use the shared change set. |
| AC-5 | Met (unchanged from round 1) | The reworded skip condition in `docs/pipeline-orchestrator.md:131` now matches `operatorAcceptedImplement()`. |
| AC-6 | Met | The loop now continues past a failed same-destination probe; wrong-target, regular-file and staged cases still count (64/64 link selection). |
| AC-7 | Met | Single definition at `src/orchestrator/worktree.ts:320`; forbidden-import grep empty. |
| AC-8 | Met | No removed lines in the three existing link suites; existing assertions pass. |
| AC-9 | Met | Guide, recovery skill and mirrors updated, including the Human Reroute paragraph at `docs/pipeline-orchestrator.md:638`. The bundled reroute prompt is still stale; AC-9 does not name it (see Finding R2-1). |
| AC-10 | Met | Alias layout refuses before staging; HEAD and index preserved; link stays `??`. |

### Verifying Round 1 findings

- _correctness bug:_ "Workspace verifier stops at the first destination match" → addressed (`src/orchestrator/worktree.ts:349-360` probes and `continue`s, returning `null` only after the loop; red-first tests for the gate and listed-link auto-commit) ✓
- _correctness bug:_ "Reroute prompt and guide restate list-every-dirty-path" → **partially addressed.** The guide and its mirror are fixed. `src/orchestrator/prompts/templates/implement-reroute.md:31` is unchanged. The implementer correctly declined to edit it under the scope-cap rule (`src/orchestrator/prompts/templates/implement.md:23`) and recorded a `[scope]` Blocker, because that file and `tests/run-task-prompts.golden.json`, which pins it twice, are not in the spec's Affected Files. The remainder is a spec gap; see R2-1.
- _nits:_ the operator-accept wording and the recovery-skill pointer are done. The Unicode-alias, `./node_modules` spelling, abort-message section and revision-narrowness nits were deferred, which is acceptable.

### Stage 2 — New and Remaining Findings

1. **R2-1 `spec-gap` — The bundled reroute prompt still tells implementers to list every `git status --porcelain` path, and the spec's Affected Files blocks the fix.** Flagged by all three lenses (anchored, cold-Claude, cold-Codex P2). `src/orchestrator/prompts/templates/implement-reroute.md:31`.
   Scenario: a reroute in a link-visible adopter worktree. The implementer follows step 7, lists `node_modules`, and auto-commit hard-aborts at `src/orchestrator/main.ts:772-778`.
   The same contract is restated without the carve-out in `docs/patterns.md:154`. `docs/architecture.md:78` summarizes `autoCommitCode()` without the new pre-staging abort.
   The code side cannot fix this: all three files and the golden snapshot are outside Affected Files, so the root cause is the spec's scope.
   **Needed amendment:** add `src/orchestrator/prompts/templates/implement-reroute.md`, `tests/run-task-prompts.golden.json`, `docs/patterns.md` and `docs/architecture.md` to Affected Files. Extend AC-9 so the reroute prompt states the exception: canon's verified links can appear in `git status`, but they are left out of the Changes table and canon never commits them. Keep the wording adopter-neutral.

2. **R2-2 `spec-gap` — The listed-link abort dead-ends when the same path also carries a real tracked change.** Source: cold-Codex P2 (reproduced by Codex); verified by the foreman against `src/orchestrator/main.ts:763-779`. `verifiedLinks` is built from the untracked `??` entry alone, and `listedLinks` matches the listed path against it without checking for other entries at that path.
   Scenario: a branch that already committed a `node_modules` link, as the pre-fix auto-commit did. Cleaning it up with `git rm --cached node_modules` leaves `D  node_modules` and `?? node_modules`. Listing the deletion in the handoff hits the new abort. Removing the row, as the abort instructs, then fails the uncovered-staged-files check.
   It fails closed, and the manual commit plus `canon task accept … implement` escape still works. But the remedy auto-commit prints cannot succeed, which AGENTS.md §"Code Review Rules" flags for recovery paths.
   This is the spec's rule taken literally: Decision says "When the handoff Changes table names a path that the link rule verifies as canon's link, auto-commit aborts before staging anything", with no case for the same path also having a staged or tracked change. Choosing the behavior is a human call. Options:
   - Abort only when the listed path has no non-untracked entry, and stage the deletion without re-adding the link (`git add -A` on that path would re-add it).
   - Or keep the abort and make the message point to the manual-commit-and-accept escape.

#### Optional Cleanup / Nit

- **Alias widening is untested at the existing gates** (anchored + cold-Claude: 2 lenses). The loop change also makes QA-end, `human_review` and ship exempt the alias layout, where they previously failed closed. This matches the spec's link definition (Decision) and `docs/pipeline-orchestrator.md:460`, and AC-8's assertions still pass, but only the implement and auto-commit sites have an alias test.
- **The alias fixture relies on sort order** (anchored). The red-first path depends on `resolveWorkspaceDirs` returning `packages/a` before `packages/b`. `tests/run-task-safety-helpers.ts:1856-1867` does not assert that order.
- **Recovery-skill placement** (anchored). `.claude/skills/canon-pipeline/recovery.md:40` puts the listed-link stop under "Implement changed no Affected Files (auto-block)", a different symptom. A separate heading keyed on the abort text would be easier to find.
- **Unicode-alias over-exemption** (cold-Codex P3, repeated from round 1; also noted by anchored). Still present at `src/orchestrator/worktree.ts:351-356`, and still reachable only on normalization-sensitive filesystems. If the amendment reopens this loop, probing the git-reported spelling closes it.
- **A `./node_modules` or `node_modules/` row gets a misleading message** (cold-Claude, reproduced; same as round 1). Exit 1 with "untracked on disk but git status did not report it (report this as a bug)". It fails closed.

### Dismissed Cold Findings (Round 2)

- Dismissed (cold-Claude): a directory row such as `packages/x/` makes `git add -A` stage the workspace link, so the coverage abort says to list it and the new guard then refuses that row. Directory rows are an explicit spec Non-Goal ("Directory rows in the handoff Changes table … a directory row fails them today with or without the link. This task does not add directory-row support."). The run fails closed, and code review's handoff-to-diff check rejects the directory row regardless. The doc line "ignores canon's verified links when checking whether source files are dirty" describes the dirty checks, which do filter, so it stays accurate.
- Dismissed (cold-Claude): the `worktree: false` root branch exempts any resolvable untracked root symlink and labels it "canon's own link". This is the same as round 1, and spec-intended per §Decision and the Judgment Calls row "A root `node_modules` symlink in a `worktree: false` run".
- Dismissed (cold-Claude): the review-entry retry skips a link-only pending row, so the targeted message is not repeated. This is the same as round 1. Spec AC-10's third bullet requires `retryImplementAutoCommitAtReviewEntry()` to return false there.
- Dismissed (cold-Claude): `operatorAcceptedImplement` is exported only for tests. Spec AC-5 says it "may be exported for this".

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [ ] Changes requested
- [x] Spec gap

No code-bug survives. The Finding 1 fix is correct and red-first, and every AC is met against the written spec. Both remaining blocking items need a human spec decision: R2-1 widens Affected Files to the reroute prompt, its golden snapshot, `docs/patterns.md` and `docs/architecture.md`, and R2-2 picks the abort behavior when a listed link path also has a staged or tracked change. A reroute with an amendment covering both, plus any nits worth taking, should close this.

---

<!--
On re-review, append below this line:

Heading rule for ANY append to this file: only real review rounds may use a
`## Round N` heading. The verdict parser scopes to the latest `## Round` body —
an administrative block (pre-flight rejection, halt note, audit stamp) headed
`## Round …` with no verdict checkbox makes the parser return no verdict and
breaks routing. Administrative appends use a non-Round heading (e.g.
`## Pre-Flight Rejection (round N)`) and omit the verdict checkbox entirely.

## Round N — verifying iteration N-1's response to round N-1

**Scope:** Full | Delta — base `<baseBranch or prevSHA>` — reason: <trigger reason, or "delta">

### Stage 1 — Acceptance Criteria Re-Check

Re-fill this table with every AC from spec.md against the latest code. Earlier AC tables were snapshots of earlier iterations, not reusable proof. ACs whose relevant code paths did not change may be marked `Met (unchanged from round N-1)` with a one-line evidence pointer.

| AC | Status | Notes |
|---|---|---|
| AC-1: ... | Met / Partial / Not Met | ... |
| AC-2: ... | Met / Partial / Not Met | ... |

### Verifying Round N-1 findings

- _correctness bug:_ "<one-line summary>" → addressed (file:line; AC-N now Met in table above) ✓ / still open / no longer relevant
- _risk/guardrail:_ ... → ...

### New findings (only NEW issues introduced by Iteration N's changes)

(none / list)

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [ ] Changes requested
- [ ] Spec gap

> Round 3+: findings must be `correctness bug` or `spec gap` only — no `optional cleanup/nit` and no wording-only changes. We are tightening, not exploring. Only when the reviewer's instructions allow carrying test gaps, carried test gaps stay listed, and other test problems still count as correctness bugs.
-->
