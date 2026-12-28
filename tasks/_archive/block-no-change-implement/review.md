# Code Review: block-no-change-implement

> Reviewer: Claude | Spec: `tasks/block-no-change-implement/spec.md`
>
> **Per-round sections.** This file is cumulative across review rounds. The Stage 1 / Stage 2 structure below covers Round 1 (initial review). On re-review, append a new `## Round N` section near the bottom rather than rewriting earlier rounds — the implementer reads only the latest round's section to know what to address.

Code review is synthesized by a foreman from its lenses: an anchored Claude lens that applies the Stage 1 / Stage 2 charter below and a cold-Claude lens that reads only the diff. In mixed and Gemini modes a third lens (cold-Codex or cold-Gemini), pre-obtained by the orchestrator as an unanchored diff review from a different model family, joins them; Claude mode has the anchored and cold-Claude lenses only. The foreman writes this single consolidated artifact and verdict.

The anchored review runs in two stages on the first round. **Stage 1 is a gate.** If it fails, skip Stage 2 entirely and send back — do not write code-quality findings against code that's about to change.

**Scope:** Full — base `main` — reason: Round 1 (initial review)

This is the first review round after the reroute. Earlier rounds are archived in `tasks/block-no-change-implement/review-prior-1.md`. Reviewed HEAD: `5108ed2`. Lens inputs: the anchored Claude lens (signal: approve), the cold-Claude lens (signal: approve) and the injected cold-Codex review (2 P2s, 1 P3).

## Stage 1 — Spec Compliance (gate)

### Validation Gate

Did the implementer's `handoff.md` pass all applicable checks?

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC. AC-1 and AC-2 were run against `afd7ccc`. AC-A1, A2, A3, A4, A6 and A7 were run against `9e5e1d6`, the commit the amendment names. Each failure matches the mechanism the spec gives.
- [x] Self-Check evidence in the effective record is not contradicted by the diff

The anchored lens re-ran these at `5108ed2`:
- **Focused tests:** `tests/implement-change-gate.test.ts`, `tests/agent-backend.test.ts`, `tests/task-cli.test.ts`, `tests/recovery-hints.test.ts` and `tests/metrics.test.ts` gave 225 pass, 0 fail.
- **Build:** `npm run build` left `dist/` byte-identical.
- **Other checks:** `npm run sync-templates:check` and `npm run docs-refs-check` both pass, and the AC-17 grep returns nothing.

Cold-Codex separately reports that type-check, lint and 218 targeted tests passed. This review did not re-run the full `npm test`, lint or type-check. For those, the handoff's Pass rows are the evidence.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1 | Pass | A handoff-only first pass exits 2 at implement with one agent call. The red-first row is at `afd7ccc`. |
| AC-2 | Pass | A no-edit run blocks with one call. Before the fix it made a second, resumed call. |
| AC-3 | Pass | Both bundle members are blocked with an escalation, and the exit marker carries the reason. Other session slots are preserved and the untracked file survives. The next run has no resume argument. |
| AC-4 | Pass | Fresh and resumed fixtures each cover modify, add, delete, staged deletion, both rename sides, directory entries (`./src/lib/`, `./`), committed work and interrupted work. |
| AC-5 | Pass | Earlier commits alone block. An uncommitted change, an interrupted reroute's leftover edit and a commit made in the session each pass. |
| AC-6 | Pass | The first-pass bundle names only the member that changed nothing. Three reroute bundle cases are covered. An exempt member neither satisfies the gate nor causes a block. |
| AC-7 | Pass | Covered: an artifact-only spec, `tasks/_templates/` in both directions, a reroute with no gated task, and a telemetry edit, which is ignored in the match and absent from the reason. |
| AC-8 | Pass | The reason lists `Other files that did change: "other.txt"`. |
| AC-9 | Pass | There is one test per provider (mixed, claude, gemini). Interactive runs omit the counts. |
| AC-10 | Pass | Six hint states plus the linked-worktree case each run the printed accept and reach code review. All are registered as actionable in `tests/recovery-hints.test.ts`. |
| AC-11 | Pass | The revision block is unchanged, and the existing hallucination tests pass with their original assertions. |
| AC-12 | Pass | A deleted base ref produces the skip warning and no block. |
| AC-13 | Pass | The Codex Health test covers the `true` command, the three empty forms and reasoning summed across turns. |
| AC-14 | Pass | Claude: deduplication, sub-agent exclusion and fallback. agy: ACTIVE and DONE counted once, and the session total preferred. |
| AC-15 | Pass | An empty command with 0 reasoning tokens plus an Affected File edit passes. |
| AC-16 | Pass | The skeleton and template headers match. Header widening, upgrade and fold each preserve old rows. |
| AC-17 | Pass | The docs are updated, the mirror is in sync and the trailing-Effort grep is empty. |
| AC-18 | Pass | Partial Health is recorded on Codex, Claude and agy failures. Interactive, sub-agent and cold rows record `-`. |
| AC-19 | Pass | A resumed no-change run blocks and clears the implementer slot and its backend tag. |
| AC-20 | Pass | Codex and Gemini reasons for exit 3 lead with the failed exit and its code. |
| AC-21 | Pass | Missing and fused-row manifests skip the gate with a warning under `--force`. A valid manifest under `--force` still blocks. |
| AC-22 | Superseded | Replaced by AC-A9. |
| AC-23 | Pass | All three states run the printed command exactly as printed and start a fresh session. |
| AC-A1 | Pass | The base tip is unchanged, the spec edit is still uncommitted, no branch or worktree exists and no agent was called. |
| AC-A2 | Pass | After the spec is fixed in the main checkout, a plain re-run starts one implementer session. |
| AC-A3 | Pass | The prompt is the round-2 reroute prompt and names `## Amendment Round 2`. The no-change session blocks as a reroute. |
| AC-A4 | Pass | The prompt treats the sibling as exempt, and an edit matching only the sibling does not satisfy the gate. |
| AC-A5 | Pass | The existing branch-switch tests pass in both modes. Each warning prints once, and the reverse case still blocks. |
| AC-A6 | Pass | `bash -c -- ''` and `/bin/zsh -lc -- ""` count as empty; `bash -c -- 'npm test'` does not. |
| AC-A7 | Pass | The test asserts the leading-space porcelain line first. The unforced accept then exits 0 and the next run enters code review. |
| AC-A8 | Pass | The refusal shows the full path of the first-line tracked source edit. |
| AC-A9 | Pass | `git diff --name-only main...HEAD` excludes `src/orchestrator/main.ts` and both status templates. The `src/task/index.ts` diff is the single dirty-check hunk. The `src/orchestrator/types.ts` diff adds no phase-entry field. |

### Dropped Sections Check

- [x] Non-goals respected (no out-of-scope work)
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail** — skip Stage 2, final verdict below is `Changes requested`

## Stage 2 — Code Quality (only if Stage 1 passed)

### Summary

The gate, the manifest snapshot taken after branch setup, the Health tallies and the accept porcelain fix all match the spec and its amendment. The tests run against real git fixtures and exercise each call site. No lens found a correctness bug that affects gating or recovery under realistic inputs. Every surviving finding has low severity:
- Health is record-only, so a miscount in it affects no run.
- The remaining gate edge cases need unusual input, such as a spec table with duplicate header names or a spec that lists a submodule.
- The rest are code-quality notes.

### Findings

#### Correctness Bugs

(none)

#### Risk / Guardrails

(none blocking; see nits)

#### Optional Cleanup / Nit

1. **Health shell matcher misses two shell grammar forms** (`code-bug`, low severity). Flagged by 2 lenses (anchored, cold-Codex), with different inputs into the same function. See `src/orchestrator/metrics.ts:50` (`isEmptyShellCommand`) and `src/orchestrator/metrics.ts:27` (`splitShellWords`).
   - **Options after `-c`.** bash and zsh keep reading options after `-c`, so `bash -c -e ''`, `zsh -c -o pipefail ''` and `bash -lc -x ''` are empty scripts. The tally records `empty=0` for them. The anchored lens confirmed this.
   - **Unquoted newlines.** These are treated as plain whitespace, so `bash -c ''` followed by `printf x` on the next line is counted as empty, although bash runs the `printf`. This comes from cold-Codex.
   - **Impact.** Health only records counts, and real agents wrap every script as a single quoted argument (`/bin/zsh -lc '…'`), so neither form is expected in practice. Fixing it means continuing to parse options after the `c` flag until the first operand, and treating an unquoted newline like `;`.
2. **A duplicate-header Affected Files table silently skips the gate** (`code-bug`, low severity). Source: cold-Codex. The foreman verified it.
   - **What happens.** For the table `| File | File |` with the row `` `src/a.ts` ``, `lintSpecManifest` returns `[]`. `parseAffectedFilesFromMarkdown` (`src/orchestrator/validation.ts:1207`) builds keyed records, so the second `File` key overwrites the first and the first column reads as the Change text. `readSpecManifestSnapshots` (`src/orchestrator/validation.ts:2114`) then yields no files. The task is treated as having only ignored entries and is skipped without a warning.
   - **Impact.** It needs a malformed table that the done-time linter accepts, and code review's pre-flight is the backstop.
   - **Fix.** Read the raw first cell, as the lint does, or have the lint reject duplicate headers.
3. **Dirty content inside a listed submodule counts as a change** (`code-bug`, low severity). Source: cold-Codex. Not reproduced by the foreman, but consistent with porcelain v1, which reports a submodule with modified or untracked content as `M`.
   - **What happens.** `collectImplementChangeSet` (`src/orchestrator/git.ts:648`) adds every porcelain path. A spec that lists a tracked submodule passes the gate when only the submodule's working tree is dirty and the recorded gitlink is unchanged.
   - **Related.** Cold-Claude notes the opposite edge: a submodule entry written as `sub/` never matches the gitlink path `sub`.
   - **Impact.** It applies only to specs that name submodules.
4. **Manifest warnings are deduplicated for the whole process** (flagged by 2 lenses: anchored, cold-Claude). `printedManifestWarnings` (`src/orchestrator/phases/implement.ts:20`) is a module-level Set, so a later implement entry in the same `canon run` process suppresses the identical warning. This matches the amendment's wording ("printed at most once per run"), and it affects only warnings. It is recorded because it keeps in-memory state across phases, which `docs/patterns.md` §"Don't introduce orchestrator state that lives only in memory across phases." warns against. A per-call Set passed through `runImplementPhase` would remove it.
5. **The TaskContext snapshot duplicates `buildPipelineState`, and the resume parameter is dead** (flagged by 2 lenses: anchored, cold-Claude).
   - **Duplication.** `src/orchestrator/phases/implement.ts:236` rebuilds each TaskContext field by hand, copying `buildPipelineState` in `src/orchestrator/main.ts`. A field added in one place will not appear in the other.
   - **Dead parameter.** `_resumeId` (`src/orchestrator/phases/implement.ts:182`) is now ignored, but `main.ts` still computes it through `usableSessionId`, which can clear the slot in the starting checkout before `ensureBranch`. The amendment's Non-Goal allows this.
   - **Provider.** `snapshot` keeps `state.provider` from before the branch switch. It matters only when `runProvider` is unset and the two branches' `status.json` files disagree on provider.
6. **Claude fallback can report Health from the wrong attempt** (cold-Claude). The foreman verified this by reading `src/orchestrator/agents/claude.ts:289-295`. When the resume is not found and the fresh attempt returns no result, the code returns `first.result`, whose `health` is the first attempt's. The metrics row records the second attempt's tally. The effect is that the block reason's counts can differ from the metrics row in that one degenerate path.
7. **The second manifest check sets no exit reason** (anchored). The new call to `checkImplementManifest` after `ensureBranch` (`src/orchestrator/phases/implement.ts:151`) auto-blocks without `setExitReason`, so the exit marker carries no reason. The change gate itself does set one. The entry-site check behaves the same way already.
8. **The block message and accept parse porcelain differently** (cold-Claude). `dirtyOutside` in the block message (`src/orchestrator/phases/implement.ts:136`) uses `parsePorcelain`, which decodes C-quoted paths and includes both sides of a rename. Accept's `parsePorcelainPath` only strips quotes and keeps the destination. The printed recovery could then disagree with accept for two kinds of path: a tracked task artifact whose name has non-ASCII bytes, or a staged rename into `tasks/<id>/`. Both are rare. The parser mismatch already existed before this task.

#### Spec Gaps

(none)

### Dismissed Cold Findings

- Dismissed (cold-Claude): the gate counts files that were already dirty before the session as this session's work. This is how the spec defines it. The Decision table's change set is "the branch's committed diff against its base, plus uncommitted and untracked files" on a first pass, and "Uncommitted and untracked files, plus anything committed while this session ran" on a reroute. AC-4 and AC-5 require that edits left by an interrupted run count. The Judgment Call "Reroute change set" chose this over comparing contents before and after the session.
- Dismissed (cold-Claude): a non-zero Codex or agy exit now gets a no-change block instead of verification and a retry. This is what the spec specifies. The Judgment Call "Interactive and non-zero exits" says these are "Gated too, when the backend returns", and the non-goal "Retrying a no-change session automatically" excludes a retry. AC-20 requires the reason to lead with the failed exit and its code, so a quota or sign-in failure is not mistaken for an idle session.
- Dismissed (cold-Claude): Claude's `result.usage.output_tokens_details.thinking_tokens` may not exist. The spec's Problem table records this field path from a live run on Claude Code 2.1.353. The Known Risk "An agent CLI may change its event format" accepts that the count could read `-`.
- Dismissed (cold-Claude): canon-ai's own `docs/pipeline-invocations.md` keeps the old header. The spec's Interaction Dependencies say "This task does not edit canon-ai's own `docs/pipeline-invocations.md`", and `canon upgrade` widens the header. AC-16 covers folding into a shared log that still has the older header.
- Dismissed (cold-Claude): the agy count would inflate if `step_index` were not a number or a step reported DONE twice. This is speculative. The observed stream shape in the spec's Problem table carries a numeric `step_index`, and the session total on the `result` event replaces the per-step sum.
- Dismissed (cold-Claude): `.` and directory entries without a trailing slash match only exactly. The spec defines matching as "Entries ending in `/` match anything beneath them", so an entry without a slash is an exact path. The base-drift handling of `./` is existing behavior outside this diff.
- Dismissed (anchored, scope): the gate warns and continues when git can't compute the change set. The spec's Judgment Call "Git can't compute the change set" chose this, and AC-12 pins it.
- Dismissed (anchored, scope): `.claude/skills/canon-pipeline/recovery.md` does not list the change-gate block. Nothing in the skill is stale, and the skill is outside the spec's Docs Impact. Recovery is in the printed reason and in `docs/pipeline-orchestrator.md`.

## Final Verdict

- [ ] **Approved** — ship as-is
- [x] **Approved with nits** — ship after addressing optional items (or not)
- [ ] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
- [ ] **Spec gap** - root cause is the spec, not the code; halt for human instead of routing to implement

---

<!--
On re-review, append below this line:

Heading rule for ANY append to this file: only real review rounds may use a
`## Round N` heading. The verdict parser scopes to the latest `## Round` body —
an administrative block (pre-flight rejection, halt note, audit stamp) headed
`## Round …` with no verdict checkbox makes the parser return no verdict and
breaks routing. Administrative appends use a non-Round heading (e.g.
`## Pre-Flight Rejection (round N)`) and omit the verdict checkbox entirely.
-->
