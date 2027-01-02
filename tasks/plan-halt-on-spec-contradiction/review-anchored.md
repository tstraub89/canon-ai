STAGE_1: pass

AC_TABLE:
| AC | Met/Partial/Not Met | note |
|---|---|---|
| AC-1 | Met | Routing case passes: exit 2, plan `blocked`, implement `pending`, one agent call, one `plan` escalation. The red-first row shows the pre-fix run at `123f297` ending `done`, which matches the spec's stated reason. |
| AC-2 | Met | Separate `in_progress` and `done` cases with a `Spec Problems` section both stop. |
| AC-3 | Met | `src/orchestrator/phases/plan.ts:51` keeps a planner-set block. Rendered-scaffold cases cover `blocked` (continue omitted, with the reason) and `in_progress` (reset to `pending`, never reaches implement). |
| AC-4 | Met | Every listed form is in the validation table. I also ran 15 of these forms directly against `planHasSpecProblems`, and all matched the spec. |
| AC-5 | Met | Returned agy exit 3 is tested with plan `in_progress` (agent failure), `blocked` and `done` (plan stop). |
| AC-6 | Met | Both tasks park and escalate. Only the first is named as the cause, and every command covers both. |
| AC-7 | Met | `full_send` stays true. The `--force` note appears only for the delicate task. |
| AC-8 | Met | First-pass paths and worktree reroute paths are each asserted. |
| AC-9 | Met | Two stops, then a corrected plan advances to `implement`. |
| AC-10 | Met | The CLI test covers `blocked`, `done` and `pending`. The printed reset enters `spec_review` with the gate re-armed. |
| AC-11 | Met | The round 2 replan keeps `reroute_count` at 2, offers continue, and offers no re-review. |
| AC-12 | Met | Covers first pass, reroute, missing round section, incomplete sibling, partial sibling after a failed exit, and (new) an untouched XS scaffold in a full-tier bundle. |
| AC-13 | Met | Both stop texts are asserted, neither contains `--reroute`, and three hint sites are registered. |
| AC-14 | Met | Prompt tests cover ordinary, round 1, round 2 and exempt-sibling prompts. |
| AC-15 | Met | By reading, the split-out fast-tier sentence is rejoined at the same place with the same text. Both fast-tier goldens pass, and the test rejects `plan blocked`. I did not re-render the prompt on `main`. |
| AC-16 | Met | The plan template and reroute prompt use the spec template's columns. The template has no `Spec Problems` heading. |
| AC-17 | Met | The QA prompt and `.canon/templates/done.md` cover both sources, reroute rounds, attribution and a missing section. |
| AC-18 | Met | Routing row, ways forward, recovery section, decision entry, product flow and skill edits are present. My search found no issue #150 pointer left in `docs/decisions.md`. |

STAGE_1_GAPS: (none)

Validation I ran on this tree:
- `npm test`: 2,928 passed, 0 failed, 0 skipped.
- Lint, type-check, `docs-refs-check` and `sync-templates:check` all pass.
- An in-memory esbuild bundle has the same code lines as both committed `dist/` files. Imports, path comments and numbered identifiers were normalized, and I did not run `npm run build`.
- No tracked file outside `tasks/` differs from HEAD.

Other Stage 1 checks:
- **Round 3 finding 1 is fixed.** `src/orchestrator/validation.ts:1120` skips the rendered-scaffold check for combined XS tasks. `src/orchestrator/main.ts:4707` restores it at the separate plan stop. The new fast-tier bundle test and the mixed-tier bundle test both pass.
- **Non-goals are respected.** Fast-tier planning again advances an untouched scaffold, as `main` does.
- **Known Risks and the Human Test Plan are intact.** The Human Test Plan has not been run.
- **The effective Self-Check rows are not contradicted by the diff.** All five changed behavioral test files are named.

STAGE_2_FINDINGS:
Iteration 4 introduced no new defects that I found. The items below are carried over from earlier rounds, where the foreman judged them non-blocking. I re-ran the ones marked "confirmed".
- [risk/guardrail] src/orchestrator/validation.ts:298 - An `md` example that quotes a same-length fence opener, with only one closing line, leaves the scanner inside the fence. A later `Spec Problems` section is then missed (confirmed). A missed stop also needs the planner to skip `blocked`. Severity: low. Confidence: high
- [risk/guardrail] src/orchestrator/validation.ts:322 - A literal HTML comment opener in plain prose hides every later heading, including `Spec Problems` (confirmed). Severity: low. Confidence: high
- [risk/guardrail] src/orchestrator/validation.ts:345 - `None.` followed on the next line by a bold `**Problem**` field counts as empty (confirmed), although the prompt's own field names are bold. Severity: low. Confidence: high
- [risk/guardrail] src/orchestrator/validation.ts:368 - A `Spec Problems` heading with a trailing HTML comment on the same line is not recognized (confirmed). Severity: low. Confidence: high
- [risk/guardrail] src/orchestrator/validation.ts:961 - A whitespace-only `plan.md` is not treated as unfilled (confirmed), so the plan stop can offer continue for it. By reading, `main` accepts it too. Severity: low. Confidence: high
- [risk/guardrail] src/orchestrator/main.ts:4676 - For a run where every task is fast tier, the stop still offers `reset-spec-review`. Round 3 recorded that this path fails on the next run. It needs a plan phase reopened by hand, and I did not re-run it. Severity: low. Confidence: medium
- [optional cleanup/nit] src/orchestrator/prompts/index.ts:145 - "A newer amendment can override older text" omits the spec's conclusion that such an override is not a contradiction. Severity: low. Confidence: high
- [optional cleanup/nit] src/orchestrator/prompts/index.ts:151 - In a reroute bundle, "write the full plan … for every task in the run" conflicts with the instruction to skip EXEMPT tasks. Severity: low. Confidence: medium
- [optional cleanup/nit] docs/architecture.md:175 - This line and `docs/patterns.md:275` do not say that an explicit plan block, or a `done` plan with problems, takes precedence over a non-zero exit. Both files are outside Affected Files and already recorded as a handoff Blocker, so they belong in QA's docs pass. Severity: low. Confidence: high

OVERALL_SIGNAL: approve