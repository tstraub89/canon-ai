# Code Review: pr-refresh-existing-body

> Reviewer: Claude (foreman) | Spec: `tasks/pr-refresh-existing-body/spec.md`

Synthesized from three lenses: anchored Claude, cold-Claude, and cold-Codex (injected, see `tasks/pr-refresh-existing-body/review-cold-codex.md`).

**Scope:** Full — base `main` — reason: Round 1 (initial review)

## Stage 1 — Spec Compliance (gate)

### Validation Gate

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run (lint, type-check, test, build, sync-templates:check, docs-refs-check)
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for AC-2 (ran against `d66a080`, pre-fix failure excerpt)
- [x] Self-Check evidence is not contradicted by the diff

The earlier pre-flight rejection (unescaped pipes in the Self-Check row) was fixed in handoff Iteration 1. I did not re-run the validation commands myself. The handoff reports a full pass. cold-Codex reported one failure in `run-task-signals.test.ts` (a test unrelated to this diff, unchanged here) and 2,527 other tests passing.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1: `updatePRBody` in forge.ts | Pass | Body-only payload, PATCH via `ghApi` with `--input`, temp dir removed in `finally`, `{ok:false, stderr}` on failure. `tests/forge-rest.test.ts` covers argv, keys, cleanup, call count, token-leak. |
| AC-2: refresh from `pr-body.md` (red-first) | Pass | `resolveQaPrBody(taskIds, cwd)` reads the active worktree. Pins the PR number, prints the existing-PR line plus `Updated PR #… body`. |
| AC-3: `CANON_PR_BODY` precedence | Pass | `resolveCanonPrBody` runs first, expands `$LABEL`/`$TITLE`; returns null for unset or empty. |
| AC-4: fallback/bundle skip | Pass | No PATCH, PR pinned, "left unchanged (reason)" logged. Missing, stub and bundle cases are tested. |
| AC-5: PATCH failure | Pass | `recordPinnedPRNumber` runs before `die()` with `#<n>` and stderr. |
| AC-6: docs/help/README/comment/mirrors | Pass | All carriers updated; mirrors synced. |
| AC-7: fake `gh` GET-only | Pass | Ship helper guarded on GET; safety helper has an explicit PATCH branch. |
| AC-8: dist, validation | Pass | `dist/` contains the new code and help text. Handoff reports all commands passing. |

### Dropped Sections Check

- [x] Non-goals respected (payload is `{ body }` only, no new flag, no extra GET, no bundle combining)
- [x] Known Risks addressed (fake-gh PATCH branch, pin-before-die, worktree `cwd`)
- [x] Human Test Plan is satisfiable by the implementation

### Stage 1 Verdict

- [x] **Pass** — proceed to Stage 2
- [ ] **Fail**

## Stage 2 — Code Quality

### Summary

A small, well-scoped change. `reportOrCreatePR` reuses the creation-path resolvers (`resolveCanonPrBody`, `resolveQaPrBody`) and sends only `{ body }`. It skips the PATCH when the content is fallback or a bundle, so an existing description is never clobbered with template or commit-subject text. Failure ordering matches the spec. Tests cover each AC with red-first evidence for the core one. No code bugs survived adjudication across the three lenses.

### Findings

#### Correctness Bugs

(none)

#### Risk / Guardrails

- `docs/codebase-map.md:61` — the `forge.ts` row still reads "create, lookup, merge and proof REST calls". The spec's Docs Impact assigns this to QA docs-freshness, so it is not a code defect. (anchored lens)

#### Optional Cleanup / Nit

- `src/orchestrator/main.ts:1287-1296` — the long pre-existing block comment (now sitting above `sidecarPathFor`) says `--pr` "can reuse the existing PR", which no longer tells the whole story. The new doc comment above `reportOrCreatePR` is correct. (anchored lens)
- `src/orchestrator/main.ts:1327,1346` — `recordPinnedPRNumber` now runs early and again at the end. The second call is a no-op via `alreadyPinned`. (anchored + cold-Claude)
- Test gap: no case for `CANON_PR_BODY=""` on refresh. `resolveCanonPrBody` returns null on an empty string (`src/orchestrator/main.ts:1140`), so it falls through correctly. (cold-Claude, anchored lens)

#### Spec Gaps

(none)

### Dismissed Cold Findings

- Dismissed (cold-Claude): refresh reads `pr-body.md` from `cwd` while the create path uses `getActiveCwd(taskIds)` - the lens could not show a caller passing a different `cwd`. Spec Interaction Dependencies explicitly require passing `cwd`, and all three callers funnel through `commitHumanReviewFiles`.
- Dismissed (cold-Claude): the PATCH overwrites GitHub-side edits and applies to non-draft PRs with no confirmation - this is the spec's `Human`-decided Judgment Call 1, and docs and skill state it. Not a code bug.
- Dismissed (cold-Claude): an empty or near-empty `pr-body.md` could blank the body - `resolveQaPrBody` already returns fallback for stub or blank files (AC-4 covers it), so the PATCH is skipped.
- Dismissed (cold-Claude): "Existing draft PR" banner wording shows for non-draft PRs - pre-existing and out of scope; the spec keeps `formatExistingPRMessage` unchanged.
- Dismissed (cold-Claude): a PR created from fallback content never self-heals - by design (Judgment Call 2) and it self-heals once a populated `pr-body.md` exists.
- Dismissed (cold-Claude): ship fake `gh` has no PATCH handler - ship never PATCHes; an unexpected PATCH failing is exactly AC-7's intent.
- Dismissed (cold-Codex): no actionable defects found. The single suite failure is in `run-task-signals.test.ts`, which this diff does not touch; the failure was not re-run here, so it is recorded as unverified-unrelated.

## Final Verdict

- [ ] **Approved** — ship as-is
- [x] **Approved with nits** — ship after addressing optional items (or not)
- [ ] **Changes requested** — must address Stage 1 failures or Stage 2 correctness/risk items before shipping
- [ ] **Spec gap** - root cause is the spec, not the code; halt for human instead of routing to implement
