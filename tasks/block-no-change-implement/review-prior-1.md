# Code Review: block-no-change-implement

> Reviewer: Claude | Spec: `tasks/block-no-change-implement/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

Code review is synthesized by a foreman from its lenses: an anchored Claude lens that applies the Stage 1 / Stage 2 charter below and a cold-Claude lens that reads only the diff. In mixed and Gemini modes a third lens (cold-Codex or cold-Gemini), pre-obtained by the orchestrator as an unanchored diff review from a different model family, joins them; Claude mode has the anchored and cold-Claude lenses only. The foreman writes this single consolidated artifact and verdict.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

Lenses this round: anchored Claude (returned `STAGE_1: pass`, `OVERALL_SIGNAL: approve`), cold-Claude (returned 15 findings, `changes_requested`), cold-Codex (2 findings, P2 and P3). All three returned in charter format.

## Stage 1 — Spec Compliance (gate)

### Validation Gate

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (AC-1 and AC-2 rows ran against `afd7ccc`, before the fix commit)
- [x] Self-Check evidence in the effective record is not contradicted by the diff

The anchored lens re-ran `npm test` (2594 passed, 0 failed, 1 skipped), `npm run sync-templates:check` and the AC-17 grep in this session. Cold-Codex reports the full suite, lint, type-check, template sync, docs-refs and build reproducibility passing.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1 | Pass | Red-first test: handoff-only Changes row, implement done, exit 0 → canon exits 2, implement `blocked`, one Codex call, no code review. |
| AC-2 | Pass | Red-first test: unfilled handoff blocks with one agent call; the base run showed a second, resumed call. |
| AC-3 | Pass | Worktree bundle test: every member blocked with an escalation and the exit-marker reason; other session slots kept; backend tag cleared; uncommitted file kept; next run has no resume id. |
| AC-4 | Pass | Fresh and resumed variants for modify, add, delete, staged delete, both rename sides, `./src/lib/` and `./` entries; committed and interrupted work covered separately. |
| AC-5 | Pass | Earlier commits alone block; uncommitted, inherited-uncommitted and session-committed changes pass. |
| AC-6 | Pass | First-pass bundle names only the unchanged member; reroute passes on either member and blocks on neither; `reroute_exempt` tested both ways. |
| AC-7 | Pass | Artifact-only spec passes; `tasks/_templates/` gated both ways; all-exempt reroute passes; telemetry neither counts nor appears. |
| AC-8 | Pass | Edits outside Affected Files block and are listed. |
| AC-9 | Pass | Health, exit code, Blockers pointer and re-run command for all three headless backends; interactive omits counts. |
| AC-10 | Partial | All four specified states execute the printed accept command and reach code review, and the hint is registered in `tests/recovery-hints.test.ts`. But the AC's contract ("accept instructions … work from the state that printed them") fails in one reachable state the tests don't cover: a task with no stored `base_branch` (see Correctness Bug 1). |
| AC-11 | Pass | `implement hallucination clears only implementer pair` tests unchanged and passing. |
| AC-12 | Pass | Base ref deleted mid-session → skip warning, no block. |
| AC-13 | Pass | Codex Health `commands=5; empty=3; reasoning=12`; `/bin/zsh -lc true` not empty. |
| AC-14 | Pass | Claude dedup by tool id, two calls in one message count twice, sub-agent excluded, fallback counts only the fresh session; agy ACTIVE/DONE once, session total wins. |
| AC-15 | Pass | Empty commands and 0 reasoning with a changed Affected File do not block. |
| AC-16 | Pass | Skeleton and template notes/headers identical; ten-column header widens with old row byte-identical; fold into an Effort-header log compared byte-for-byte. |
| AC-17 | Pass | Orchestrator doc and mirror updated, `sync-templates:check` passes, architecture doc updated, trailing-Effort grep empty. |
| AC-18 | Pass | Partial Health with `reasoning=-` on failed Codex, Claude and agy sessions; `-` on interactive, sub-agent and cold rows. |
| AC-19 | Pass | Resumed no-change first pass blocks and clears session and backend tag. |
| AC-20 | Pass | Codex and agy exit 3: reason leads with the failed exit and code. |
| AC-21 | Pass | Forced missing and fused-row manifests skipped with a warning; forced valid manifest still gates. |
| AC-22 | Pass | `git diff --name-only main...HEAD` lists none of the four files; `src/orchestrator/types.ts` adds `SessionHealth` only to metric and run-result types. |
| AC-23 | Pass | All three states run the printed command and confirm no resume argument on the next call. |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail** — skip Stage 2, final verdict below is `Changes requested`

AC-10 is Partial only through Correctness Bug 1 below, a gap in one printed-hint branch rather than missing AC coverage, so it is handled as a Stage 2 code-bug.

## Stage 2 — Code Quality (only if Stage 1 passed)

### Summary

The gate, its exemptions and the Health tally are implemented cleanly, keep the decision in a pure seam (`evaluateImplementChangeGate` in `src/orchestrator/validation.ts`), and are tested against real git with fake agents. Two verified code-bugs survive, both small: one printed recovery command that fails in a reachable state, and an empty-command matcher that misses a common wrapper spelling. The rest are nits.

### Findings

#### Correctness Bugs

1. **The printed accept command fails for a task with no stored `base_branch`.** `code-bug`. Source: cold-Codex (P2, reproduced by Codex); verified by the foreman against the code. `src/orchestrator/phases/implement.ts:75` decides `--force` only from the committed-diff state, which the gate computes against `getBaseBranch()` (`src/orchestrator/git.ts:184`). That helper falls back to the default branch when `status.base_branch` is absent. Unforced `canon task accept` instead requires the stored field and throws `status.json for '<id>' is missing base_branch` (`src/task/index.ts:915-916`). Failure: a clean reroute on a branch with commits, for a task whose `status.json` has no `base_branch` (a legacy or hand-edited status), prints `canon task accept <id> implement` without `--force`, and that command fails. AGENTS.md §"Code Review Rules" names a recovery that can't succeed as a finding, and AC-10 requires the printed accept instructions to work from the state that printed them. Fix: check the stored `base_branch` for every task separately from the resolved diff; when any is missing, either print `--force` with the reason, or tell the operator to restore it with `canon task set <id> base_branch <branch>` first. Add a test for this state, run the printed command, and register it with the other accept-hint states in `tests/recovery-hints.test.ts`.

2. **Empty commands with separate shell flags are not counted as empty.** `code-bug` (low severity, diagnostic only). Flagged by 2 lenses across model families (cold-Codex P3, cold-Claude). `src/orchestrator/metrics.ts:27-31`: the wrapper regex accepts only a single flag cluster containing `c` (`-lc`, `-c`). `/bin/bash -l -c ''` and `bash --login -c ''` are shell wrappers by the spec's definition (§Decision item 3: "after removing a shell wrapper such as `/bin/zsh -lc`"), but they keep their flags as the "inner" text and record `empty=0`. The count appears in the Health cell and in the block reason. Fix: accept any sequence of flag tokens (short clusters and `--long` options) before a token that ends the flags and contains `c`. Add both spellings to the Codex Health test.

#### Risk / Guardrails

(none blocking; see nits)

#### Optional Cleanup / Nit

- **Self-contradictory accept wording when the tree is dirty and the base diff is unreadable** (anchored, cold-Claude; 2 lenses). `src/orchestrator/phases/implement.ts:75-86` prints a command that already has `--force`, then says "Use --force only if … still empty or unreadable after that step." The behavior follows the spec (lines 76 and 78 plus AC-10 case 4), and the handoff records the ambiguity as a Blocker. Consider rewording so that in this state the reason says `--force` is needed now because the diff can't be read, and can be dropped if the diff becomes readable and non-empty.
- **In a first-pass bundle block, "Commit or discard" lists the passing sibling's real work** (anchored, cold-Claude; 2 lenses). `src/orchestrator/phases/implement.ts:123` filters `dirtyOutside` only by ignored paths. This matches the spec's accept table, and "commit" is offered, but leading with commit (and naming which files belong to a task that passed) would steer the operator away from discarding valid edits. Spec Known Risks already says to commit the sibling's work.
- **Nine-column legacy-header case replaced instead of extended** (anchored, cold-Claude; 2 lenses). `tests/metrics.test.ts:47` (and the `runUpgrade` fixture in `tests/cli.test.ts`) now start from a ten-column header. Widening goes through the generic `mergeHeaderOnly`, and the fold test still covers nine-column rows, so this narrows coverage without hiding a behavior change. Consider keeping both header widths.
- **Tally edge cases** (anchored, cold-Claude). `src/orchestrator/metrics.ts:41-45` counts a `null` key on every event, so a Codex item with no `id`, or an agy step with no numeric `step_index` (`src/orchestrator/agents/agy.ts:50`), counts twice across its started/ACTIVE and completed/DONE events. A command whose first event has empty text keeps its empty mark when later text arrives. Real captured streams carry ids, so the impact is diagnostic only.
- **Pure seam has no direct unit rows** (anchored). `evaluateImplementChangeGate` (`src/orchestrator/validation.ts:1519`) is reached only through about 1 s subprocess tests. `tests/implement-change-gate.test.ts` runs 61 tests in about 41 s; the `resumed` loop doubles eight first-pass cases whose gate decision does not depend on resume. Direct unit rows for `./`, directory-prefix, ignored-path and reroute-all-unchanged cases would be cheaper.
- **Health stream fixtures are hand-built from captured shapes** (anchored). `tests/agent-backend.test.ts` fixtures follow the documented field shapes rather than copying a capture. Health blocks nothing, so the risk is diagnostic.
- **Operator guidance not extended** (anchored, cold-Claude). `.claude/skills/canon-pipeline/recovery.md` has no entry for the new implement change-gate block, and the `--force` help in `src/orchestrator/cli.ts` doesn't say it also skips the gate for tasks with manifest problems. Neither restatement is now wrong: the skill makes no completeness claim about implement blocks, and the printed reason is self-contained. Optional additions.

#### Spec Gaps

(none)

### Dismissed Cold Findings

- Dismissed (cold-Claude): a resumed reroute blocks when an earlier, interrupted session already committed the work - spec-intended. The spec's Judgment Calls row "Interrupted reroute that committed, then resumed" chose "Each session captures its own HEAD; the earlier session's commits don't count", and Known Risks ("Reroute commits made before the session's HEAD is captured don't count") names accept as the recovery. The test at `tests/implement-change-gate.test.ts:263` pins that decision.
- Dismissed (cold-Claude): `docs/lessons-learned.md` and `docs/task-quality-log.md` are dropped from Affected Files and changes - spec-intended. The spec's Decision item 1 makes `PIPELINE_TELEMETRY_FILES` ignored "both as spec entries and as changes", and those docs are in that list.
- Dismissed (cold-Claude): gitignored Affected Files never register as changes - spec-intended, listed in Known Risks ("A spec that lists only gitignored files is blocked").
- Dismissed (cold-Claude): on a reroute, uncommitted files left from before the session count - spec-intended. The change-set table counts "Uncommitted and untracked files" on a reroute, and the Judgment Call "Reroute change set" chose this to keep edits left by an interrupted reroute counting. `worktree: false` edits counting is also stated in Decision item 1.
- Dismissed (cold-Claude; also raised by the anchored lens as a risk): the gate fails open on git errors - spec-intended. The Judgment Call "Git can't compute the change set" chose "Warn and continue", and AC-12 requires it. The anchored lens notes a tension with `docs/patterns.md`'s fail-closed guidance; the spec's human-visible choice governs, and code review's pre-flight remains the backstop.
- Dismissed (cold-Claude): the gate now auto-blocks non-zero Codex/agy exits before the old completion check - spec-intended. The Judgment Call "Interactive and non-zero exits" chose to gate them, and AC-20 requires a block whose reason leads with the failed exit.
- Dismissed (cold-Claude): the revision path's change filter disagrees with the new gate on task artifacts - out of scope by explicit spec decision. Non-Goals excludes "Changing the revision check", and AC-11 requires its tests to stay unmodified. It is a check that already existed, not a regression.
- Dismissed (cold-Claude): directory entries without a trailing `/` match only that exact path - spec-intended ("Entries ending in `/` match anything beneath them"), and consistent with the existing base-drift matcher.
- Dismissed (cold-Claude): agy reasoning over-counted if a DONE `agent_response` repeats and the result carries no total - speculative. No captured agy stream shows a repeated DONE update, and the session total from the `result` event takes precedence when present.
- Dismissed (anchored, noted for completeness): two-dot `preSessionHead..HEAD` lets a session that resets HEAD backwards satisfy the gate - speculative and outside the failure class the gate targets. Code review still sees the branch diff.
- Dismissed (anchored, noted for completeness): the real-git rewrite of the successful exit-marker fixture in `tests/run-task-safety-routing.test.ts` is missing from Self-Check - it is recorded in the handoff's Deviations table, and the rewrite makes the assertion stronger.

## Final Verdict

- [ ] **Approved** — ship as-is
- [ ] **Approved with nits** — ship after addressing optional items (or not)
- [x] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
- [ ] **Spec gap** - root cause is the spec, not the code; halt for human instead of routing to implement

Address Correctness Bugs 1 and 2. The nits are optional.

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

> Round 3+: findings must be `correctness bug` or `spec gap` only — no `optional cleanup/nit` and no wording-only changes. We are tightening, not exploring.
-->

## Round 2 — verifying iteration 1's response to round 1

**Scope:** Full — base `main` — reason: delicate

Lenses this round: anchored Claude (`STAGE_1: pass`, conditional `approve`), cold-Claude (10 findings, `changes_requested`), cold-Codex (two P2s, one P3). All three returned in charter format.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: the anchored lens re-ran every required check on HEAD `84b4336`: `npm test` (2597 tests, 2596 pass, 0 fail, 1 skipped), lint, type-check, docs-refs-check, sync-templates:check, a rebuild with no `dist/` diff, and `git diff --check`. All pass. Red-first evidence for AC-1 and AC-2 is in the baseline section and ran against `afd7ccc`. The handoff, however, has **no `## Iteration 1` section** (see Stage 2, Process gap). Its Validation Outcomes, AC Coverage and Self-Check rows still describe `c62196c`, so the validation evidence for the current code comes from this round's lens, not the implementer.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met (unchanged from round 1) | Red-first test passes. |
| AC-2 | Met (unchanged from round 1) | Red-first test passes. |
| AC-3 | Met (unchanged from round 1) | Worktree bundle block test passes. |
| AC-4 | Met (unchanged from round 1) | |
| AC-5 | Met (unchanged from round 1) | |
| AC-6 | Met (unchanged from round 1) | |
| AC-7 | Met (unchanged from round 1) | |
| AC-8 | Met (unchanged from round 1) | |
| AC-9 | Met (unchanged from round 1) | |
| AC-10 | Partial | The four specified states plus the two new missing-`base_branch` states run the printed command and reach code review, and all six are registered in `tests/recovery-hints.test.ts`. But in a real worktree the clean-tree, no-`--force` command fails, because `canon task accept` misparses the first porcelain line when it is a tracked task artifact (Spec Gap 1). The fixtures don't reproduce that state. |
| AC-11 | Met | The revision path is untouched and its tests pass. |
| AC-12 | Met (unchanged from round 1) | |
| AC-13 | Met | The Codex test now asserts `commands=8; empty=5; reasoning=12`, including `/bin/bash -l -c ''` and `bash --login -c ''`. `/bin/zsh -lc true` is still not empty. |
| AC-14 | Met (unchanged from round 1) | |
| AC-15 | Met (unchanged from round 1) | |
| AC-16 | Met (unchanged from round 1) | |
| AC-17 | Met | The doc and its mirror carry the `base_branch` wording; template sync passes; the trailing-Effort grep is empty. |
| AC-18 | Met (unchanged from round 1) | |
| AC-19 | Met (unchanged from round 1) | |
| AC-20 | Met (unchanged from round 1) | |
| AC-21 | Partial | With `--force`, tasks with manifest problems are skipped with a warning, as specified. But for a `worktree: false` task, the manifest pre-flight and the gate read different checkouts. A task branch whose spec lacks Affected Files is silently ungated with no `--force` and no warning (Correctness Bug 1). |
| AC-22 | Met | None of the four protected files appear in the diff; `src/orchestrator/types.ts` adds no phase-entry field. |
| AC-23 | Met (unchanged from round 1) | |

### Verifying Round 1 findings

- _correctness bug 1:_ "Printed accept command fails when `status.json` has no `base_branch`" → addressed ✓. `src/orchestrator/phases/implement.ts:76-77` and `:130` add `--force` when any task's trimmed `base_branch` is missing, matching accept's check at `src/task/index.ts:912-916`. The new tests at `tests/implement-change-gate.test.ts:569-573` (single task and bundle secondary) execute the printed command and reach code review, and both are registered in `tests/recovery-hints.test.ts`.
- _correctness bug 2:_ "Empty-command matcher misses separated shell flags" → addressed for the reported spellings ✓. `src/orchestrator/metrics.ts:30` accepts long options and `c`-free short options before the `-c` cluster, and `tests/agent-backend.test.ts:373-375` covers `/bin/bash -l -c ''`, `bash --login -c ''` and `bash --login -c -c ''`. The same bug class came back in another form this round (Correctness Bug 2 below).
- _nit:_ "Self-contradictory accept wording" → addressed. `src/orchestrator/phases/implement.ts:89-91` now picks "Drop --force if…" or "Use --force only if…" to match the printed command.

### New findings

#### Correctness Bugs

1. **A `worktree: false` task can be silently exempted from the gate.** `code-bug`. Source: cold-Codex (P2, reproduced by Codex); the foreman confirmed the ordering in the code. `lintSpecManifestForTasks` runs at `src/orchestrator/phases/implement.ts:152`, before `ensureBranch` at `:194`. For a `worktree: false` task, `ensureBranch` can check out the task branch in the main checkout. The gate's `parseAffectedFilesFromSpec` at `:233-236` then reads the task branch's spec. Failure: the spec on the starting branch is valid, so the pre-flight passes, but the task branch's spec has no parseable Affected Files. The parse yields nothing, the task is dropped from `gated`, and a zero-edit session reaches code review without `--force` and without the "gate skipped" warning. That contradicts the spec's Decision item 1, under which only a manifest problem **with** `--force` skips the gate, and always with a warning. Fix: build the gate's eligibility from the checkout the implementer uses, after `ensureBranch`. Re-lint there, or treat a gate-time manifest problem the same way the pre-flight does: block without `--force`; skip with a warning under `--force`. Add a `worktree: false` test where the branch switch changes the manifest.
2. **The Health empty-command matcher still misreads wrapper argv.** `code-bug`, low severity (diagnostic only). Flagged by 3 lenses (cold-Codex P3, cold-Claude, anchored). In `src/orchestrator/metrics.ts:29-32`, `/bin/bash -o pipefail -lc ''` (an option that takes an argument), `/bin/zsh -lc '' --` and `bash -c '' argv0` (trailing positional arguments) are all recorded `empty=0`, though each runs an empty script. This is the second round in which the same regex has missed a wrapper form, so patching one more spelling won't end it. Fix: split the command into shell words, skip the wrapper's options (including `-o <arg>` and `--opt=value`), take the single argument consumed by the `-c` cluster, and test that argument for emptiness. Cover the three spellings above in the Codex Health test.

#### Process Gap (fix alongside the code)

- **No Iteration 1 record in the handoff** (anchored; the foreman confirmed it). `tasks/block-no-change-implement/handoff.md` has no `## Iteration 1 — addressing review round 1` section. Its AC Coverage (AC-10 "four" states, AC-13 "five commands, three empty"), Validation Outcomes ("2,593 passed and 2 skipped") and Self-Check rows describe `c62196c`. `metrics.md` records that implement session as `failed`, so the implementer left no record that the round-1 fixes were validated. Append an Iteration section with `### Changes`, AC coverage deltas, `### Self-Check` and Validation Outcomes for the current code.

#### Spec Gaps

1. **The printed accept command fails in a real worktree's clean-tree state, and the fix lies in `canon task accept`, which the spec forbids changing.** `spec-gap`. Source: cold-Codex (P2, reproduced by running the printed command); the foreman confirmed the mechanism in the code. Unforced accept reads `git status --porcelain=v1 -uall` through `git()` (`src/task/index.ts:150-158`), which calls `.trim()` on all of stdout and strips the leading space of the first line. `parsePorcelainPath` (`src/task/index.ts:1216-1218`) then slices three characters. A first line ` M tasks/<id>/status.json` becomes `asks/<id>/status.json`, which isn't pipeline-owned, so accept refuses the tree as dirty (`src/task/index.ts:893-907`). In a worktree, task artifacts are tracked (committed before the pipeline) and the block itself rewrites `status.json`. So after a no-change reroute on a branch with commits, the gate prints `canon task accept <id> implement` without `--force` (correct per the spec's accept table), and that command fails. AC-10 requires the printed instructions to work from the state that printed them. The root cause is an existing parsing bug in accept, but AC-22 and the Non-Goals ("Changing … `canon task accept`") forbid touching `src/task/index.ts`, and workarounds in the gate (printing `--force`, which also skips accept's base and handoff-coverage checks, or staging artifacts) would trade one broken path for a weaker one. **Human decision needed:** amend the spec to allow the one-line fix in accept (parse untrimmed porcelain, or use the gate's `parsePorcelain`), with an AC-10 fixture whose tracked task artifacts are dirty. Alternatively, accept the gap as a Known Risk. Implementer: do not edit `src/task/index.ts` under the current spec; record this as a Blocker.

#### Optional Cleanup / Nit

- `src/orchestrator/phases/implement.ts:89-90` (anchored): "Drop --force if, after cleanup, every task records the same base_branch…" implies cleanup can restore `base_branch`, but `canon task set <id> base_branch` is refused once the task has branched (`src/orchestrator/state.ts:406-407`). In the missing-base state, say plainly that `--force` stays. The `else if` at `:84-87` also names only the missing base when the diff is empty or unreadable too.
- `tests/implement-change-gate.test.ts:569-573` (anchored): both missing-base tests use the non-worktree fixture; a worktree variant would confirm the gate and accept read the same status copy.
- `src/orchestrator/agents/agy.ts:50` (cold-Claude, carried from round 1): a `null` key counts every event, so an agy step with no numeric `step_index` counts once per state update.
- `src/orchestrator/phases/implement.ts:139` (cold-Claude): the gate's block records `iterations_current_loop` while the revision no-change block records `iterations_current_loop + 1`. Consider aligning or commenting.
- `tests/implement-change-gate.test.ts` run time (anchored): the file was about 41 s before the two new subprocess tests (about 7 s together); keep `docs/patterns.md` §"Slow Test Discipline" in view.
- Noted for follow-up, outside this task (anchored): the round-1 revision session ended `failed` in metrics, yet its edits were auto-committed and the run advanced to code review. The revision path blocks only when nothing changed, and the spec's Non-Goals exclude changing it.

### Dismissed Cold Findings

- Dismissed (cold-Claude): gitignored Affected Files never register as changes - spec-intended; Known Risks lists "A spec that lists only gitignored files is blocked." Unchanged from round 1.
- Dismissed (cold-Claude): files already dirty before the session satisfy the gate (operator WIP on `worktree: false`, leftovers from a failed session) - spec-intended. The spec's change-set table counts uncommitted and untracked files on both passes, and Decision item 1 says "`worktree: false` tasks use the main checkout, so edits already there count as changes." The "Reroute change set" Judgment Call chose this deliberately.
- Dismissed (cold-Claude): an interrupted reroute's commits don't count while its uncommitted leftovers do - spec-intended; see the Judgment Calls row "Interrupted reroute that committed, then resumed" and the matching Known Risk.
- Dismissed (cold-Claude): a transient non-zero Codex/agy exit now auto-blocks and discards the resume context - spec-intended. The "Interactive and non-zero exits" Judgment Call gates them, AC-20 requires the block, and the reason leads with the failed exit so it doesn't read as a finished session.
- Dismissed (cold-Claude): the gate's ignored-path test hardcodes `tasks/<id>/` while accept resolves `tasksDirOverride()` - speculative. The override is a test hook, and the gate uses the same repo-relative rule as `isPipelineOwnedTaskArtifact` in the handoff checks. No production state with a relocated tasks directory was shown.
- Dismissed (cold-Claude): the reason states the exit code twice on a failed session - spec-intended. Decision item 2 requires both the leading failed-exit sentence and "the session's exit code, and its health counts."
- Dismissed (cold-Claude): the revision no-change check ignores session commits and uses a different filter - existing behavior that this task doesn't change; out of scope by explicit Non-Goal ("Changing the revision check"), with AC-11 requiring its tests unchanged.
- Cold-Claude's argument-taking-option and positional-argument cases for `isEmptyShellCommand` are merged into Correctness Bug 2, and its agy `null`-key case is kept as a nit; neither is dismissed.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

Fix Correctness Bugs 1 and 2 and append the missing Iteration record. Spec Gap 1 needs a human decision and is not the implementer's to fix under the current spec. Per the foreman protocol, code-bugs take precedence over a spec gap in routing. If the code-bugs are resolved and Spec Gap 1 is still open next round, the verdict will be `spec_gap`.

## Round 3 — verifying iteration 3's response to round 2

**Scope:** Full — base `main` — reason: delicate

Lenses this round: anchored Claude (`STAGE_1: pass`, `changes_requested`), cold-Claude (9 findings, `changes_requested`), cold-Codex (three P2s, one P3). All three returned in charter format. Round 3 discipline applies: only correctness bugs and spec gaps drive the verdict; nits are omitted below. The handoff names the round-2 response `## Iteration 3 — addressing review round 2`. The implementer rebuilt the missing round-1 revision record as `## Iteration 2` and logged the naming as an `[ambiguity]` Blocker. That is accepted.

### Stage 1 — Acceptance Criteria Re-Check

Validation gate: the anchored lens re-ran every required check on HEAD `9e5e1d6` in this round: `npm test` (2599 tests, 2598 pass, 0 fail, 1 skipped), lint, type-check, docs-refs-check, sync-templates:check, a build with no `dist/` drift, and `git diff --check`. All passed. The handoff's Iteration 3 validation has no `Fail` rows. Red-first evidence for AC-1 and AC-2 (baseline, against `afd7ccc`) and for AC-13 and AC-21 (Iteration 3, against `84b4336`) is recorded. The effective Self-Check rows (Iteration 3) are not contradicted by the diff, except the Sibling parity row's claim that one post-setup manifest check is equivalent for first passes; Correctness Bug 1 shows it is not.

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Red-first test passes. |
| AC-2 | Met | Red-first test passes; one agent call. |
| AC-3 | Met (unchanged from round 2) | |
| AC-4 | Met (unchanged from round 2) | |
| AC-5 | Met (unchanged from round 2) | |
| AC-6 | Met (unchanged from round 2) | |
| AC-7 | Met (unchanged from round 2) | |
| AC-8 | Met (unchanged from round 2) | |
| AC-9 | Met (unchanged from round 2) | |
| AC-10 | Partial | The six registered accept fixtures pass. In a linked worktree, the printed accept command without `--force` still fails (Spec Gap 1, still open; the implementer recorded it as a `[spec-gap]` Blocker). |
| AC-11 | Met | The revision path is unchanged, and its manifest check still runs at entry. |
| AC-12 | Met (unchanged from round 2) | |
| AC-13 | Met | `tests/agent-backend.test.ts` expects `commands=14; empty=9; reasoning=12`; the anchored lens probed 36 spellings directly. One remaining miss is Correctness Bug 3. |
| AC-14 | Met (unchanged from round 2) | |
| AC-15 | Met (unchanged from round 2) | |
| AC-16 | Met (unchanged from round 2) | |
| AC-17 | Met | Docs and mirror in sync; trailing-Effort grep empty. |
| AC-18 | Met (unchanged from round 2) | |
| AC-19 | Met (unchanged from round 2) | |
| AC-20 | Met (unchanged from round 2) | |
| AC-21 | Met | For `worktree: false`, the new checked-out-branch fixtures pass with and without `--force`. Moving the pre-flight to fix that case caused Correctness Bug 1. |
| AC-22 | Met | None of the four protected files is in the diff; `src/orchestrator/types.ts` adds only Health fields. |
| AC-23 | Met (unchanged from round 2) | |

### Verifying Round 2 findings

- _correctness bug 1:_ "A `worktree: false` task can be silently exempted from the gate" → addressed for `worktree: false` ✓ (`src/orchestrator/phases/implement.ts:205`, tests in `tests/implement-change-gate.test.ts`). But the fix moved the pre-flight instead of adding a second check, which caused a regression in the default worktree mode (Correctness Bug 1 below).
- _correctness bug 2:_ "The Health matcher misreads wrapper argv" → addressed ✓ (`src/orchestrator/metrics.ts`, `splitShellWords` plus an option walk). One `--` case remains (Correctness Bug 3).
- _process gap:_ "No iteration record" → addressed ✓; Iteration 2 and Iteration 3 sections are present.
- _spec gap 1:_ "Printed accept fails because accept trims porcelain" → still open. The implementer correctly left `src/task/index.ts` untouched under AC-22 and recorded a Blocker. Cold-Codex flagged it again this round.

### New findings

#### Correctness Bugs

1. **A broken first-pass manifest now commits the scaffold and creates the worktree before blocking.** `code-bug`, medium. Flagged by 3 lenses: cold-Codex P2, the anchored lens (reproduced with a real-git scratch test) and cold-Claude. For non-revision passes, `checkImplementManifest` now runs at `src/orchestrator/phases/implement.ts:205`, after `commitTaskArtifactsToBase` (`:195`) and `ensureBranch` (`:201`). Before this iteration, and on `main`, it ran first. Failure: on a first pass of a worktree-mode task (the default) whose spec has no valid Affected Files and no `--force`, canon commits the broken scaffold to the local base branch, creates the task branch and worktree, and only then exits 2. The operator fixes the spec in the main checkout and re-runs. `worktreeAlreadyCreated` now skips the scaffold commit, and the lint reads the worktree's stale copy, so the run blocks again (reproduced by the anchored lens). Fast-tier tasks rely on this pre-flight as the backstop for edits made at the human spec gate. Fix: restore the pre-flight to its original position before any git side effect. Then, for non-revision passes, re-validate after `ensureBranch` only where the checkout can change, and use the post-setup result for gate eligibility, without printing the `--force` skip warning twice. Add a first-pass worktree-mode test asserting no base commit, no worktree and no agent call.
2. **Gate decisions after a `worktree: false` branch switch still use the task state read before the switch.** `code-bug`, medium-low. Source: cold-Codex P2 (reproduced by Codex); the anchored lens raised the same mechanism at low confidence. `isRerouted`, `wasImplementInProgress` and `reroute_exempt` (`src/orchestrator/phases/implement.ts:213-214` and the gated loop) come from `tasks`, which was read before `ensureBranch` switched the main checkout to the task branch. Failure: for a `worktree: false` task resumed from `main`, the starting branch's `status.json` shows no reroute while the task branch's copy records one. The gate then picks the first-pass comparison, an earlier round's commit satisfies it, and a reroute session that changed nothing reaches code review. This is the same class of bug as round 2's Bug 1 (deciding with data from the pre-switch checkout), so fix it once. After `ensureBranch`, re-read each task's status from the active checkout and derive the pass kind, `reroute_exempt` and manifest eligibility from that single post-setup snapshot. Add a `worktree: false` fixture whose two `status.json` copies differ.
3. **`bash -c -- ''` is counted as non-empty.** `code-bug`, low (diagnostic only). Flagged by 2 lenses (cold-Codex P3, anchored). `src/orchestrator/metrics.ts:63-64` returns the word right after the `-c` cluster without skipping an end-of-options `--`, so `--` is treated as the script. Fix: skip one `--` before reading the script argument, and test both an empty and a non-empty script in that form.

#### Spec Gaps

1. **The printed accept command without `--force` fails in a linked worktree; the fix is in accept, which the spec forbids changing.** `spec-gap`. Carried from Round 2 (Spec Gap 1); this round flagged again by cold-Codex (reproduced) and the anchored lens, and recorded by the implementer as a `[spec-gap]` Blocker with an independent linked-worktree reproduction. The mechanism is unchanged: `src/task/index.ts:150-158` trims stdout, and `src/task/index.ts:1216-1218` slices three characters, so a first line ` M tasks/<id>/status.json` reads as `asks/…`. AC-22 and the Non-Goals exclude the fix. **Human decision needed:** amend the spec to allow the one-line parse fix in accept plus a linked-worktree AC-10 fixture, or record the gap as a Known Risk. Implementer: still do not edit `src/task/index.ts`.

### Dismissed Cold Findings

- Dismissed (cold-Claude): on a reroute, files already uncommitted before the session satisfy the gate - spec-intended. The change-set table counts uncommitted files, Decision item 1 says "`worktree: false` tasks use the main checkout, so edits already there count as changes", and the "Reroute change set" Judgment Call chose this. Same as rounds 1 and 2.
- Dismissed (cold-Claude): the whole gate is skipped when either git probe fails - spec-intended; the Judgment Call "Git can't compute the change set" chose "Warn and continue", and AC-12 requires it.
- Dismissed (cold-Claude): the printed re-run's `--force` also bypasses other `canon run` checks - spec-intended. Decision item 2 says to print `--force` exactly when a manifest problem or delicate full-send would stop the re-run, and to say why. The Judgment Call "`--force` in the printed re-run" weighed this.
- Dismissed (cold-Claude): directory entries without a trailing `/`, or `.`, never match - spec-intended ("Entries ending in `/` match anything beneath them"); consistent with the base-drift matcher.
- Dismissed (cold-Claude): agy/Codex `null`-key events and repeated agy DONE updates inflate counts - speculative and diagnostic only. Captured streams carry ids and step indexes, and the agy session total takes precedence. Carried as a nit in round 2 and omitted under Round 3 discipline.
- Dismissed (cold-Claude): a Claude fallback drops the first attempt's commands; Claude reasoning field unverified - spec-intended and verified, respectively. Decision item 3 says "When Claude can't find the stored session and canon falls back to a fresh one, only the fresh session's counts are recorded." The spec's Problem table records `usage.output_tokens_details.thinking_tokens` from a live Claude Code run.
- Dismissed (cold-Claude, tagged test integrity): `tests/metrics.test.ts:50` now widens a ten-column header instead of a nine-column one - not a test-integrity defect. No assertion was weakened to admit broken behavior. The fixture moved to the immediately previous header, which is the one AC-16 names. Widening goes through the generic `mergeHeaderOnly`, and the fold test still covers nine-column rows byte-for-byte. Raised as a nit in Round 1.
- Dismissed (cold-Claude): an empty-diff first pass prints accept with `--force`, and code review's pre-flight may reject the result - does not hold. The AC-10 empty-branch fixture runs the printed `--force` command and asserts that the next `canon run` enters code review.

### Verdict for this round

- [ ] Approved
- [ ] Approved with nits
- [x] Changes requested
- [ ] Spec gap

Fix Correctness Bugs 1–3. Bugs 1 and 2 share one root: implement decides with data from before `ensureBranch`, or causes side effects before it validates. Restructure that sequence once (validate early before git side effects, then take one post-setup snapshot of status and manifest for the gate) rather than patching each read. Spec Gap 1 still needs a human decision. If it is the only open finding next round, the verdict is `spec_gap`.
