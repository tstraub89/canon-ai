- [ ] Approved
- [x] Approved with nits
- [ ] Changes requested
- [ ] Spec gap

# Code Review: ship-pull-ignore-user-config

> Reviewer: Claude foreman | Spec: `tasks/ship-pull-ignore-user-config/spec.md`

**Scope:** Full — base `main` — reason: Round 1 (initial review)

Lenses: anchored Claude (approve), cold-Claude (approve), cold-Codex (no actionable defects).

## Stage 1 — Spec Compliance (gate)

### Validation Gate

- [x] Validation Outcomes table has no `Fail` results
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence recorded for each red-first AC (AC-2 to AC-5, against `e613554`)
- [x] Self-Check evidence is not contradicted by the diff

The earlier pre-flight rejection (unescaped pipes in the handoff) was fixed in handoff Iteration 1 and no longer applies.

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | All three argvs are `pull --no-rebase --ff-only origin <base>`: `src/orchestrator/main.ts:1937`, `src/orchestrator/main.ts:2368`, `src/task/index.ts:1359`. |
| AC-2 | Met | `pull.rebase` and `branch.main.rebase` variants both ship and archive dirt. |
| AC-3 | Met | Divergent base with merge config stops after merge, local tip unchanged, rebase guidance printed. |
| AC-4 | Met | Merged-path fast-forward with rebase config and accepted dirt. |
| AC-5 | Met | Post-merge-sync fast-forwards under `pull.rebase=true`, unrelated dirt survives. |
| AC-6 | Met | R2 and AC-21 shims use the new argv and assert marker files. |
| AC-7 | Met | Source diff is argv and message text only (plus the stale comment noted below). |
| AC-8 | Met | Docs and recovery skill updated with `templates/` mirrors. |
| AC-9 | Met | `dist/` carries the change in both bundles. |

## Stage 2 — Findings

Surviving findings (all nits, none blocking):

1. **nit / code-bug (comment only)** — `src/task/index.ts:1338` still says `git pull --ff-only` will error on real conflicts. The spec's Affected Files row for this file asks for the adjacent comment to be updated. Flagged by anchored and cold-Claude (2 lenses). Comment-only; `tsup` strips it, so it does not reach `dist/`.
2. **nit** — `tests/run-task-ship-worktree-state-2.test.ts:151` replaced the old default-config "AC-8" test with the rebase-config loop, so the plain-config case lives only in other ship tests. Flagged by anchored and cold-Claude. Default path remains covered elsewhere.

## Dismissed Cold Findings

- Dismissed (cold-Claude): `src/orchestrator/main.ts:3220` hint lacks `--no-rebase` - spec §Non-Goals explicitly excludes this task-branch operator hint (spec.md:69).
- Dismissed (cold-Claude): `src/orchestrator/main.ts:2368` post-merge pull now hard-stops on a diverged local base - this is the intended behavior (AC-3), covered by a test and the existing rebase recovery message.
- Dismissed (cold-Claude): `--rebase` wording at `src/orchestrator/main.ts:1461` vs `rebase --autostash` hint - low-confidence, self-marked unchecked; those messages are outside this diff and the spec.
- Dismissed (cold-Claude): untested `pull.ff=only` / `pull.rebase=merges` - `--no-rebase --ff-only` is explicit on the command line, so these configs cannot change the outcome; no contract requires them.
- Dismissed (cold-Claude): AC-21 shim depends on exact argument order - the fired-marker assertion catches a non-matching shim; acceptable.
- Dismissed (anchored): AC-3 `remoteBefore` assertion possibly vacuous - the fixture pre-applies the merge on origin; the handoff documents this and the assertion is consistent.
- Cold-Codex: no findings to dismiss.

## Final Verdict

- [ ] **Approved**
- [x] **Approved with nits** — the stale comment at `src/task/index.ts:1338` and the dropped default-config test are optional cleanup.
- [ ] **Changes requested**
- [ ] **Spec gap**
