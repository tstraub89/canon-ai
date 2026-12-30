# Completion Summary: per-role-providers — Support full-stack Codex/Gemini backends, per-role config, and read-only lenses

> For the human. This is what you need to know.

## What Changed

canon can now run every role on Codex or agy, not only Claude. Six presets exist: `mixed`, `claude` and `gemini` as before, plus `codex` (everything on Codex), `agy` (everything on agy) and `agy-codex` (agy authors and reviews, Codex spec-reviews and implements). An optional `roles` section in `.canon/config.json` overrides any role's backend and sets the cold review lenses, including `[]` for anchored-only review. Codex and agy now cover all six phases. Headless review lenses are read-only where the CLI allows it: Claude lenses cannot call the edit tools, and Codex lenses run in a read-only sandbox. A crashed code-review foreman now parks the bundle and clears its stored session, instead of reading the previous round's verdict. A failed Codex or agy run now shows its own error text, and usage limits stop spec, plan, QA and review with a re-run command. The pinned review round refuses to publish if HEAD moved. The bookkeeping retry tells every role that the orchestrator owns commits.

## Files Changed

Full list is in `tasks/per-role-providers/handoff.md` (Changes table). Main areas:

- `src/lib/pipeline-policy.ts` — six presets, six-phase Codex and agy cells, reachable agy model IDs
- `src/orchestrator/docs-freshness.ts` and `src/orchestrator/policy.ts` — `roles` parsing, validation and live overlay
- `src/orchestrator/phases/code-review.ts` — configurable lenses, anchored-lens mapping, pinned-HEAD check, crash handling
- `src/orchestrator/main.ts` — startup validation, crashed-review park, retry wording, usage-limit handling
- `src/orchestrator/agents/claude.ts`, `src/orchestrator/agents/codex.ts`, `src/orchestrator/agents/agy.ts` — lens argv, metric labels, failure messages
- `src/orchestrator/prompts/index.ts`, `src/orchestrator/prompts/helpers.ts` and the templates under `src/orchestrator/prompts/templates/` — role-holder wording, cross-review rule, lens rendering
- `src/cli/commands/doctor.ts`, `src/cli/deps.ts`, `src/task/index.ts` — checks scoped to the effective roles, provider setter
- `.canon/templates/review.md`, `.canon/templates/spec.md`, `.canon/templates/plan.md`, `.canon/templates/handoff.md` — backend-neutral scaffolds (mirrors regenerated)
- `docs/pipeline-orchestrator.md`, `docs/decisions.md`, `docs/patterns.md`, `docs/operator.md`, `docs/BACKLOG.md`, `README.md`, `.canon/README.md` — documented roles, presets and lens permissions
- `docs/architecture.md`, `docs/codebase-map.md`, `docs/product-context.md` — QA docs-freshness corrections for the new role routing
- `tests/` — pipeline-policy, agent-backend, docs-freshness, cli, code-review, prompts, safety, and recovery fixtures
- `dist/cli/index.js`, `dist/orchestrator/run-task.js` — rebuilt bundles
- `tasks/per-role-providers/lessons.md` — QA lessons fragment (new)

## How to Test

1. Run `canon doctor` in a repository with no `.claude/settings*.json` after setting the provider to `codex`, `agy` or `agy-codex` (or `CANON_PROVIDER`). Expected: no Claude checks appear, and the tools the preset needs are reported.
2. Set `roles.cold_reviewers` to an empty list in the project's config file (`.canon/config.json`) and run a code review. Expected: only the anchored review runs, then the foreman writes the verdict.
3. Set `roles.cold_reviewers` to `["agy", "agy"]`, then run `canon doctor` or start a run. Expected: startup fails with an error naming the key, the received value and the allowed values.
4. Change an existing task's provider with `canon task set <id> provider <preset>` while it holds a saved session from another backend. Expected: the provider changes and the incompatible saved session is cleared.
5. Run a code review with Codex or agy as the reviewer, and make the reviewer fail on round 2 (for example, sign out of the tool). Expected: the run stops with the tool's error text, no verdict is recorded for that round, and re-running after the fix reviews the round fresh.
6. Start a spec review with Gemini writing specs and Codex implementing. Expected: the reviewer's instructions name Gemini for spec roles and Codex for code roles, and never mention Claude.

## Test Results

| Check | Result |
|---|---|
| `npm run lint` | Pass (implementer's run, recorded in handoff.md; not re-run in QA) |
| `npm run type-check` | Pass (implementer's run; not re-run in QA) |
| `npm test` | Pass per handoff: 2,818 passed, 2 skipped, 0 failed. The anchored review lens reported 2,819 passed and 1 skipped on the same tree. The skipped count differs, so re-run to confirm. |
| `npm run build` | Pass (implementer's run; the review did not run the build, so `dist/` freshness rests on the handoff record and CI) |
| `npm run sync-templates:check` | Pass (implementer's run; not re-run in QA) |
| `npm run docs-refs-check` | Pass (run in QA after the docs-freshness edits: "All refs OK") |
| Red-first evidence (AC-13, AC-16, AC-17, AC-18) | Recorded in handoff.md "Red-First Evidence"; not re-executed in QA |

## Human Verification Required

None. No validation check's latest result is `human_pending` (handoff.md "Validation Outcomes" has no `human_pending` rows and no re-run tables).

Not confirmed in this session. These come from the spec's Human Test Plan and need real CLIs or a person:

- Health check in a Gemini plus Codex setup with no Claude binary on `PATH` (Human Test Plan 1). Fake-CLI tests cover the zero-Claude path only.
- An empty `cold_reviewers` run on an existing task, end to end (Human Test Plan 2). Covered by fake-CLI tests only.
- A real Claude and Codex review, including the Codex cold lens under the read-only sandbox, still completing with findings (Human Test Plan 5). The spec's Known Risks flag that `.git/index.lock` writes may fail under read-only.
- Real sign-out failure on the second review round for a Codex or agy reviewer (Human Test Plan 6).
- Gemini and Codex spec-review wording read in a live spec review (Human Test Plan 7). Prompt-golden tests cover the wording only.
- The skipped-test count discrepancy noted under Test Results.
- Whether the final diff matches the spec's intent. The spec, handoff and review all say it does, and QA read those artifacts, but QA did not re-read the full diff.

## Proposed Changelog

- **Codex and Gemini (agy) can now run every pipeline role.** Set `CANON_PROVIDER` or `canon task set <id> provider` to `codex`, `agy` or `agy-codex` to run without Claude. The default `mixed` and `claude` setups are unchanged.
- **Per-role backends and review lenses in `.canon/config.json`.** A new optional `roles` section picks the backend for each role and the cold review lenses, including none for anchored-only review. Duplicate or unknown backends fail at startup with the key and allowed values named.
- **Review lenses are read-only where the CLI supports it.** Claude review lenses cannot call the edit tools, and Codex review lenses run in a read-only sandbox. Gemini (agy) lenses stay read-only by prompt only.
- **A crashed code-review run now stops and asks you to re-run.** A non-zero exit from the reviewer blocks the review and clears its saved session, so the re-run starts fresh instead of reusing a stale verdict. A failed Codex or agy run shows the tool's own error text, and a Codex usage limit stops the run with the re-run command.
- **The pinned review round refuses to publish if the checkout's HEAD moved.** A round stops before writing its review rather than recording a verdict for a revision it did not review.

Operator note: run `canon upgrade` before using the new presets or `roles` section, because the installed scaffolds and skills changed.

## Judgment Calls to Confirm

- Live-merged `roles` vs. pinning `status.roles` — overlay main-checkout `.canon/config.json` `roles` at runtime (no `status.json` schema change); alternative: pin `status.roles` at `canon task new`.
- `agy-codex` default cold lens count — `cold_reviewers: ['codex']`; alternative: `['agy', 'codex']` to match the three-lens shape of `mixed` and `gemini`.
- New provider preset names — add `codex`, `agy`, `agy-codex`; alternative: require `roles` config for every zero-Claude setup.
- Empty `cold_reviewers` and duplicates — allow `[]`, reject duplicate backends; alternative: require at least one cold lens, or allow duplicates.
- Read-only lens permissions — `--disallowedTools Edit,Write,NotebookEdit` on Claude, `--sandbox read-only` on Codex, agy by prompt only; alternative: also force agy `--sandbox` or `--mode plan`.
- `doctor` when `CANON_PROVIDER` is invalid — check only `git`, report the provider error, skip provider-specific checks; alternative: keep intersecting `PROVIDERS`.
- `pinsReviewRound` trigger — `roles.reviewer === 'agy' || roles.cold_reviewers.includes('agy')`; alternative: trigger only on the agy cold lens.
- Cross-review rule vs. cold-lens gate — render the spec-review rule per boundary from the four role holders; gate the foreman's cold-lens section on `roles.cold_reviewers.length > 0`; alternative: one `crossFamily` boolean choosing between two sentences.
- `codex` section validation scope — keep today's predicate over the effective roles, so `claude` tasks still reject an invalid `codex` section; alternative: validate only when Codex holds a role.
- Retry commit wording — one orchestrator-owns-commits line for every role, backend and preset; alternative: "commit if needed" keyed on whether the retried role is a Codex implementer. This changes `mixed`'s retry text.
- Crashed foreman handling — park on a non-zero foreman exit, both the initial session and the bookkeeping retry; alternative: accept evidence only when `review.md` has a section for the current round.
- Foreman session after a crashed-foreman park — clear the bundle's `reviewer` session pair on every such park; alternative: clear only on a confirmed resume miss, detected from error text.
- Pinned round vs. Codex cold lens — endpoint HEAD check before publishing, with the move-and-return blind spot documented; alternative: run the Codex cold lens in a detached worktree at the pinned SHA.
- agy model-catalog check scope — check only the agy cells reachable from the effective roles; alternative: check every `AGY_CELLS` row for every agy user.
- agy failure diagnostics — `failureMessage` from captured stderr with an exit-status fallback; alternative: parse an error field from agy's stream-json events.
- `cold_reviewers` rendering and artifact order — preserve config order; alternative: sort alphabetically or by fixed backend precedence.
- `RoleConfig` rename scope — rename `RoleAssignment` to `RoleConfig` and add `PrimaryAgentRole`, keeping `AgentRole`; alternative: keep the old names, or remove `'cold_reviewer'` from `AgentRole`.

## Decisions Made

- Human reroute: No. The one implement reroute (`status.json` `implement.reroute_count` 1) was the automatic route from a `changes_requested` code review, not a person's reroute.
- The spec's `Author` judgment calls were accepted as written. No decision was changed in QA.
- Amendment (AC-16 to AC-18) followed code review round 1. The amendment fixed the stale recovery fixture, role-keyed startup wording and non-Claude cold-lens metric tags. It was carried out in the same task.
- QA resolved the handoff Blocker "QA owns the remaining protected-doc updates" by correcting `docs/architecture.md`, `docs/codebase-map.md` and `docs/product-context.md` where they described the old role routing, and by adding the role and read-only lens notes the spec's Docs Impact asked for.
- QA did not re-run the test suite, build or sync checks. It ran `docs-refs-check` only, because it edited docs. Other results are the implementer's and the review's, as recorded above.

## Open Questions

1. **Usage-limit stop during code-review synthesis:** should a Codex usage-limit stop during synthesis also clear the stored reviewer session? The handoff's Blocker raised this as an ambiguity. The current build does not clear it. Only non-usage crashed-foreman parks clear it. Decide whether that is right.
2. **Spec-phase stale author session (review nit N1):** should this task clear a non-Claude spec author's stored session after a crashed park, with a two-attempt test, or leave it as a follow-up? The reviewer recommended a follow-up because the identical `spec_review` loop is a spec Non-Goal. It is a small change if you want it in this task.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| scope | Main checkout has an uncommitted fix to the four `canon-pipeline/SKILL.md` copies (`.agents/skills/canon-pipeline/SKILL.md`, `.claude/skills/canon-pipeline/SKILL.md`, `templates/.agents/skills/canon-pipeline/SKILL.md`, `templates/.claude/skills/canon-pipeline/SKILL.md`). Resolve it against this task's rewritten copies after merge. This is an operator edit outside the task. | post-ship |
| nit | N1: a non-Claude spec author's stored session survives a crashed spec park, so each re-run resumes a dead thread and parks again (`src/orchestrator/phases/spec.ts`, `src/orchestrator/main.ts`). Candidate fix: clear the `author` pair on a non-zero non-Claude spec park, with a two-attempt test modeled on the AC-13 test. | untracked |
| nit | N2: spec, plan and foreman prompts use `CLAUDE_STARTUP` and QA uses `QA_STARTUP` in `src/orchestrator/prompts/index.ts`. Neither has a git-ownership line, though those roles can now be Codex or agy. Wording only. | untracked |
| nit | N3: `docs/codebase-map.md` named `implementationStartup(provider)`. Corrected to `startupFor(backend)` during QA docs freshness. | untracked |
| nit | N4: Codex lens and foreman text joins every agent message (`src/orchestrator/agents/codex.ts`). An interim message that repeats a lens marker makes `readLensSections` reject the reply, and no test covers a multi-message Codex reply. | untracked |
| nit | N5: a non-Claude author's own `blocked` on spec or plan is overwritten by the generic park reason in `src/orchestrator/main.ts`. QA is exempt. Impact is small. | untracked |
| observation | Exit-0 foreman runs that leave `review.md` without a new round can still advance on the previous round's verdict, for every backend. This is a spec Non-Goal that predates this task. | untracked |
| observation | The same stored-session loop may affect a crashed `spec_review` with a vanished Codex session. It was inferred from shared session helpers, not reproduced. The spec left it as a Non-Goal. | untracked |
| observation | agy lenses, anchored and cold, are read-only by prompt only and keep `--dangerously-skip-permissions`. Spec Non-Goal. | untracked |
| observation | Multi-slot `spec_reviewers` (two or more parallel spec-review lenses plus synthesis) was split into its own task, `multi-slot-spec-review`. Not yet created. | untracked |
| observation | Non-Claude `spec`, `plan` and `qa` model cells are unmeasured. Tune them from `docs/pipeline-invocations.md` and `docs/task-quality-log.md` after real runs. | untracked |
| observation | The Codex cold lens runs under `sandbox_mode="read-only"`. If real reviews fail on `.git/index.lock`, drop only the cold-lens flag and keep the lens flags on `exec`. Verify in a real run. | untracked |

## Quality Log

- Spec verdict: changes_requested
- Human reroute?: No
- Dropped ACs: 1
- Validation gaps: 0
- Notes: Spec review took five changes-requested rounds before approval, and code review round 1 requested changes (fixed by the amendment), then the re-review approved with nits; the cold-Codex lens hit a usage limit on the first code-review attempt.

## Root Cause

- spec-gap: spec_review requested changes five times (seven iterations) before approval; the revisions in notes.md added the endpoint-only pinned-HEAD scope, agy catalog scoping, the agy stderr failure message and the foreman session clear that the first draft lacked.
- spec-gap: F1 and S1: the recovery fixture in `tests/recovery-hints.test.ts` broke when the anchored lens moved to `backend.run`, and that file plus `src/orchestrator/review-loop.ts` and the recovery skill were outside Affected Files.
- spec-gap: S2: the spec keyed `implementationStartup` on the implementer, though spec-review prompts also use it, so a split role configuration gave the wrong sandbox note.
- execution: dropped AC-11: `npm test` failed on the F1 fixture, which the handoff labelled "Fail – unrelated" instead of tracing it to this diff.
- execution: F2: the crashed-review park ran before the reviewer's own `blocked` stop check, so it replaced the reviewer's block reason.
- execution: F3: a non-zero Codex or agy `spec`, `plan` or `qa` exit fell through to evidence recovery and could mark the phase done from a stale artifact; Claude throws instead, and no phase was audited for the difference.
- execution: F4: the `docs/patterns.md` rewrite dropped three load-bearing sentences.
- context-conflicting: F5: `docs/decisions.md` still said the Claude model cells matter only in `claude` provider mode, which the new role overrides contradict.
- execution: F6: the new park hints omitted the delicate full-send `--force` note.
- execution: F7: a pinned-round merge-base failure was reported as a cold-Gemini failure even when no such lens existed.
- execution: N1 (amendment AC-18): non-Claude cold lenses did not pass their `metricAgent` tag, so their metrics were indistinguishable from foreman rows.
- spec-gap: implement rerouted once (`reroute_count` 1) after code review requested changes; the cause is the F1 and S1 spec gap above.

Maintenance: lessons-learned.md plus this task’s fragment have 38 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
