# Completion Summary: gemini-provider — Add a gemini provider that runs agy (Antigravity CLI)

> For the human. This is what you need to know.

## What Changed

canon gets a third provider, `gemini`. Under it, Google's Antigravity CLI (`agy`) runs the spec review, the implementation and the cold code-review lens, while Claude still authors, plans, reviews the code and runs QA. The provider is the `mixed` role split with agy in Codex's place. Every place that used to treat "not Claude" as "Codex" now takes the Codex branch for gemini, except for a short list of gemini-specific wording, startup, retry and park messages, and pinned diff ranges. mixed and claude prompts are unchanged; the only prompt-golden changes are five added gemini keys. The cold review is pinned to one reviewed commit per round, and interactive `canon run -I` refuses to start agy when there is no terminal. The final review ended in a `spec_gap` (items S1 to S4) that the operator accepted at code review; they are listed under Follow-ups.

## Files Changed

Core:
- `src/lib/pipeline-policy.ts`: `gemini` provider, `agy` backend, role preset, the agy model matrix.
- `src/orchestrator/agents/agy.ts`: new agy backend (headless and interactive runs, stream parsing, cold review).
- `src/orchestrator/phases/code-review.ts`: agy cold lens, pinned round, neutral round records, stale-file removal.
- `src/orchestrator/prompts/index.ts`: gemini role names, pinned foreman ranges, the spec-blind cold-Gemini prompt.
- `src/orchestrator/prompts/templates/code-review-foreman.md`: range-end variable and gemini-only filtered retrieval commands.
- `src/orchestrator/main.ts`: agy startup checks, retry and park text, agy exit-status tracking.
- `src/orchestrator/policy.ts`, `src/orchestrator/docs-freshness.ts`: agy config precedence, validation, `gemini-` family rule.
- `src/cli/commands/doctor.ts`, `src/cli/deps.ts`: agy binary and catalog check; Codex checks gated off for gemini.
- `src/task/index.ts`: `gemini` in provider values; reset-spec-review keeps agy reviewer sessions.
- `src/orchestrator/git.ts`, `src/orchestrator/state.ts`, `src/orchestrator/types.ts`, `src/orchestrator/metrics.ts`, `src/orchestrator/agents/backend.ts`, `src/orchestrator/agents/codex.ts`, `src/orchestrator/agents/claude.ts`, `src/orchestrator/agents/errors.ts`, `src/orchestrator/agents/stream.ts`, `src/orchestrator/phases/spec-review.ts`, `src/orchestrator/phases/implement.ts`, `src/orchestrator/prompts/helpers.ts`, `src/orchestrator/prompts/templates/spec-review.md`, `src/orchestrator/prompts/templates/spec-review-reroute.md`: exhaustive provider and backend handling, display names, startup text.
- `dist/cli/index.js`, `dist/orchestrator/run-task.js`: rebuilt.

Docs and templates (with mirrors under `templates/`): `docs/pipeline-orchestrator.md`, `docs/architecture.md`, `docs/codebase-map.md`, `docs/patterns.md`, `docs/decisions.md` (new gemini entry), `docs/product-context.md`, `README.md`, `AGENTS.md`, `.canon/README.md`, `.canon/templates/review.md`, `.canon/templates/handoff.md`, the canon-init, canon-spec, canon-pipeline and canon-inline-review skills, `scripts/docs-refs-check.mjs`, `templates/scripts/docs-refs-check.mjs`, `templates/docs/pipeline-invocations.md`, `.github/workflows/ci.yml` (fake agy in the smoke job).

Tests: `tests/agent-backend.test.ts`, `tests/agent-prompt-argv.test.ts`, `tests/cli.test.ts`, `tests/completion.test.ts`, `tests/completion.golden.json`, `tests/docs-refs-check.test.ts`, `tests/pipeline-policy.test.ts`, `tests/run-task-agy-config.test.ts` (new), `tests/run-task-code-review.test.ts`, `tests/run-task-prompts.test.ts`, `tests/run-task-prompts.golden.json` (five added gemini keys, two refreshed in round 4), `tests/run-task-safety-base-drift.test.ts`, `tests/run-task-safety-helpers.ts`, `tests/run-task-safety-providers.test.ts`, `tests/run-task-safety-routing.test.ts`, `tests/run-task-ship-helpers.ts`, `tests/run-task-validation.test.ts`, `tests/task-cli.test.ts`. The handoff's Changes table lists all 74 paths.

## How to Test

1. Set the provider to gemini (`CANON_PROVIDER=gemini`, or `canon task set <id> provider gemini` on an existing task). Run `canon doctor`. Expected: it reports that `agy` is installed and that the Gemini models canon requests are in agy's catalog. It says the check does not confirm sign-in and tells you to sign in once with an interactive `agy` session. It reports nothing about Codex.
2. Run `canon doctor` with `mixed` or `claude`. Expected: the output is unchanged and no agy check runs.
3. Create a small gemini task and run it through the pipeline. Expected: the run log shows Gemini reviewing the spec and implementing, Claude planning and reviewing, and a cold-Gemini review before the foreman. The task reaches human review.
4. Open the task's cold review file. Expected: Gemini's findings in the same format as Codex's. The file lists no paths under `tasks/`.
5. Switch an existing mixed task to gemini between runs. Expected: canon reports which stored sessions it cleared, keeps the Claude reviewer session and starts the Gemini roles fresh.
6. Run one gemini phase with `canon run <id> -I` from a real terminal. Expected: the Antigravity CLI opens with the phase prompt and accepts your input. It does not exit at once with a terminal error. The model it shows is the one canon requested, not a fallback. Run the same command with no terminal attached. Expected: canon refuses to launch agy and exits with an error.

## Test Results

These results come from the handoff's final re-run (Iteration 4, commit `8956ad1`). QA did not re-run them.

| Check | Result |
|---|---|
| `npm run lint` | Pass |
| `npm run type-check` | Pass |
| `npm test` | Pass: 2,514 passed, 2 skipped, 0 failed (Node 24.21.0; the two skips are a Linux-only Codex networking test and a restricted linked-worktree Git write). Run with `TMPDIR=/private/tmp` and `pull.rebase=false` as a per-process Git config override. |
| `npm run build` | Pass (repeat build matched both bundle hashes) |
| `npm run sync-templates:check` | Pass |
| `npm run docs-refs-check` | Pass |
| `git diff --check` | Pass |
| E2E tests | N/A: no UI surface. The fake-binary end-to-end gemini run is part of `npm test`. |

Live agy sign-in and terminal behavior are not in CI. They are covered by the Human Test Plan steps above.

## Human Verification Required

None. The latest validation table has no `human_pending` rows.

Pre-merge checklist items QA cannot confirm:
- [ ] Version correct: the release step decides the bump, and no version is proposed here.
- [ ] Changelog updated: the proposed entry below is not yet in `CHANGELOG.md`.
- [ ] PR body current: `tasks/gemini-provider/pr-body.md` is drafted from this phase, not yet posted.
- [ ] Final CI/CD checks green: not checked in this phase.
- [ ] Final diff matches spec intent: the code follows the operator-accepted decisions, but the spec text lags the code (S3) and is not amended. Confirm this is acceptable at merge.

## Proposed Changelog

### Added

- **Gemini is a third provider, running on Google's Antigravity CLI (`agy`).** Set `CANON_PROVIDER=gemini`, or pin a task with `canon task set <id> provider gemini`. agy takes the spec review, implementation and the cold code-review lens; Claude still authors, plans, reviews and runs QA. Projects on `mixed` or `claude` are unchanged. Gemini needs the `agy` binary and a one-time sign-in in an interactive `agy` session. Headless Gemini runs skip agy's tool permission prompts and have no enforced sandbox, so agy's own deny rules are the only guard.
- **`canon doctor` checks the Gemini setup.** With the gemini provider it checks that `agy` is installed and that the models canon requests are listed in agy's catalog. It does not check sign-in.
- **Gemini model settings in `.canon/config.json`.** The new `agy` section sets the Gemini model families for the light and strong sizes (`agy.models.light`, `agy.models.strong`). The `AGY_MODEL_LIGHT` and `AGY_MODEL_STRONG` variables override them. An override must be a Gemini family.

## Judgment Calls to Confirm

All 20 rows the spec marks `Author`. The `Human`-decided rows are settled and not listed.

| Call | Chosen | Strongest alternative |
|---|---|---|
| Branch rule for gemini | gemini takes the mixed/Codex branch, except the listed naming, startup, retry, park and range sites | Decide each site individually, or take the Claude branch |
| Headless permission policy | `--dangerously-skip-permissions` on every headless run; none on interactive | Inherit the operator's agy settings and document the allow rules canon needs |
| Reset keeps the agy spec_reviewer session | Keep it, as mixed keeps Codex's | Clear it, as claude does |
| Success signal | `SUCCESS` result plus exit 0; anything else is a failed run | Trust the exit code alone, as the Codex adapter does |
| Recovery after a failed agy run | Existing ladder (evidence advance, one resumed retry, crash park), unchanged | No retry after any agy failure |
| Cold-review records | Neutral `review-round-N.md` plus unparsed agy findings files | A third header-parsed record family in the delta lookup |
| Config keys | `light`/`strong` families with `AGY_MODEL_LIGHT`/`AGY_MODEL_STRONG` | Reuse Codex's `mini`/`full` names |
| Implement effort config | Fixed built-in efforts; no `agy.implement_effort`; `codex.implement_effort` not read | Mirror `codex.implement_effort`, or share it |
| Doctor on unlisted model ids | Fail, naming each id and its override | Warn, or fail only for light-family ids |
| Interactive `-I` | Supported via `agy --prompt-interactive` | Refuse `-I` for gemini |
| Task shape | One task, including the "not claude means Codex" refactor | Separate no-behavior-change prefactor task |
| agy failure semantics | Warn and return a non-zero exit, like Codex | Throw, like Claude |
| Interactive transport | Inherit the terminal, as Codex interactive does | Headless transport for every run |
| Headless execution mode | Pin `--mode accept-edits` on every headless run; interactive inherits the operator's mode | Inherit the saved `agentMode` and document "don't save `plan`" |
| Override families | An override must name a `gemini-` family; anything else is rejected | Accept any family agy lists, and relabel the lenses by the resolved family |
| Doctor's model check | Catalog presence only, with a message that says so and a sign-in instruction | A throwaway `agy -p` probe to confirm sign-in |
| Which agy settings canon owns | Model, permission flag and mode on headless runs only; every other saved agy setting stays the operator's | Pin every run-affecting setting through `--settings` |
| Cold-review range | Resolve base and head to commit SHAs before launch and name that range in the prompt | Tell agy to diff the base against `HEAD` |
| Which lenses the pin covers | The whole gemini round: agy and every foreman diff range end at the pinned head | Pin agy alone, or pin every provider's foreman too |
| Foreman full-range form | `<base branch>...<pinned SHA>` | Reuse the resolved merge-base SHA in every foreman range |

## Decisions Made

- **Operator accepted code review on 2026-12-02.** The final review (round 4) returned `spec_gap`, and the operator accepted S1 and S2 as matching mixed-mode behavior, S3 as spec wording only, and S4 as a follow-up. `code_review` was accepted with `canon task accept` at `8956ad1` as `sanctioned`. The reason recorded in `tasks/gemini-provider/notes.md` is that S1 and S2 match mixed-mode behavior, S3 is spec wording only, and S4 needs one helper shared by all providers, tracked as a follow-up.
- **Cold-Gemini prompt is rendered in `src/orchestrator/prompts/index.ts`, not a standalone template.** `tests/sync-canon-templates.test.ts` pins the internal template inventory, and that file is outside the spec's Affected Files.
- **Cold-Gemini file list is capped at 50,000 UTF-8 bytes and excludes top-level `tasks/` paths.** Past the cap it gives the omitted count and a filtered `git diff --name-only` fallback over the same two SHAs. The same `:(top,exclude)tasks` pathspec filters the gemini-only cold-Claude retrieval commands. The injected diffs and shared delta lines are not filtered (see S4).
- **Gemini rounds give cold-Claude explicit pinned follow-up commands.** The existing lens charters allow follow-up diffs against a base ref or the live checkout, so the foreman prompt names the pinned range.
- **Interactive agy refuses to launch without a terminal.** Iteration 3 added this after round 2 found that agy exits 0 when it cannot open `/dev/tty`, which let a stale verdict advance. The check runs before any launch, so headless runs, retries and the cold review never take that branch.
- **Spec's "base advance leaves the merge base unchanged" claim is not fixed in the spec.** The spec_review nit and the plan both record that a base advance that merges task commits does change the merge base. The implementation keeps the spec's `<base branch>...<pinned SHA>` form as decided. The operator guide states the real behavior.
- **Docs freshness scan.** Searched the seven freshness docs (architecture, codebase-map, patterns, product-context, decisions, pipeline-orchestrator and its mirror) for two-provider wording and found no further contradictions. Left the `docs/patterns.md` corollary alone, per the S4 row.
- **Test environment needs `TMPDIR=/private/tmp` on macOS.** The default temp path under `/var` makes the bundled CLI exit 0 silently. This is a host setting, not a code change.

## Open Questions

None. The operator accepted the final `spec_gap` at code review (see Decisions Made), so S1 to S4 are tracked as Follow-ups rather than open decisions.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| spec-gap | S1: interactive `-I` with a stored agy session sends a resume-only prompt into a fresh agy conversation (`src/orchestrator/agents/agy.ts`). Decide, then amend the spec. | untracked |
| spec-gap | S2: a pinned gemini verdict can advance a head no lens reviewed. The code_review pre-flight also runs on live HEAD before the pin, and the anchored charter (`.claude/agents/code-review-anchored.md`) still says `git diff HEAD`. | untracked |
| spec-gap | S3: spec wording for the cold-Gemini file list and the cold prompt location lags the code. Decision §4 also still says moving the base forward leaves the merge base with the pinned head unchanged; a base advance that merges task commits does change it. | untracked |
| spec-gap | S4: spec-blind `tasks/` exclusion for the injected diffs and the shared delta retrieval lines (`src/orchestrator/git.ts`), and the `docs/patterns.md` corollary. | untracked |
| risk | `src/orchestrator/agents/agy.ts` drops `result.error`, so a structured agy failure such as an unavailable model shows only a generic exit warning. | untracked |
| risk | `checkAgy(cwd)` in `src/cli/commands/doctor.ts` validates the current checkout, but runs read the agy section from the main checkout. Same pattern as the Codex config check. | untracked |
| risk | Interactive `canon run -I` with a non-terminal stdout auto-detaches (`src/orchestrator/main.ts`), so the no-terminal error reaches only the run log. The stale-verdict hazard stays closed. | untracked |
| risk | Mixed rounds keep live-HEAD diff ranges while the round record names the pinned head (spec Known Risk). Pinning mixed and claude is a separate task. | untracked |
| scope | `.claude/skills/canon-pipeline/recovery.md` (and its mirror under `templates/`) says reaching XL guarantees a model swap. It does not when `AGY_MODEL_STRONG` resolves to the same family as the light one. Make the advice conditional. | post-ship |
| scope | Agy doc omissions named in the final review: `docs/codebase-map.md` (around lines 41 and 46), `README.md` (around lines 194, 350, 367 and 432 to 437), and `docs/decisions.md` (around line 625). They omit the agy config check, the invalid-section behavior and the terminal requirement. Fix with the S1 to S4 amendment. | post-ship |
| nit | N1: the one-shot retry records no metrics row (`retryAgentForPhase` in `src/orchestrator/main.ts`). It predates this task and affects every backend. | untracked |
| nit | N3: `isGeminiFamily` in `src/lib/pipeline-policy.ts` accepts effort-suffixed ids, which the docs say are not allowed. | untracked |
| nit | N4: a failed merge-base or file-list probe in `src/orchestrator/phases/code-review.ts` gets the agy sign-in park hint. | untracked |
| nit | N5: the `agy models` probe in `src/cli/commands/doctor.ts` has no timeout. | untracked |
| nit | N6: no negative doctor test that mixed and claude run no agy check. | untracked |
| nit | N7: `requireCodexSection()` in `src/orchestrator/main.ts` still stops a gemini run on a malformed `codex` section. | untracked |
| nit | N8: a dead agy conversation id has no reset escape; `reset-spec-review` keeps the reviewer session by design. | untracked |
| nit | N9: Gemini-only cold-Claude retrieval commands in the foreman template had no tasks exclusion. Folded into S4. | untracked |
| nit | N10: the fallback `git diff --name-only` in `src/orchestrator/prompts/index.ts` C-quotes non-ASCII paths. Add `-c core.quotePath=false`. | untracked |
| nit | N11: the omitted-count wording in `src/orchestrator/prompts/index.ts` reads "1 changed paths omitted". | untracked |
| nit | N12: when agy exits 0 without `SUCCESS`, the routing text says "exited with status 1" (`src/orchestrator/main.ts`). | untracked |
| nit | N13: `runColdAgyReview` in `src/orchestrator/agents/agy.ts` records metrics without try/finally. | untracked |
| nit | N14: `src/orchestrator/docs-freshness.ts` reports an unreadable `.canon/config.json` as an invalid agy section. | untracked |
| nit | N15: when every changed path is under `tasks/`, the cold prompt renders an empty scope and agy still runs. | untracked |
| nit | The agy backend's cold-review entry point in `src/orchestrator/agents/agy.ts` returns `success: false` for a missing range, which blames agy for a caller bug. | untracked |
| observation | Pin mixed and claude rounds to the reviewed head the way gemini rounds are pinned. This also closes the live-HEAD gap. | untracked |
| observation | The bundled CLI exits 0 silently when invoked through the macOS `/var` temp path, and the worktree ship fixture fails under `pull.rebase=true`. Both reproduce on the base commit, so they predate this task, but they make the test suite look broken on a default macOS setup. | untracked |

## Quality Log

- Spec verdict: changes_requested
- Human reroute?: No
- Dropped ACs: 2
- Validation gaps: 0
- Notes: Spec verdict is inferred from status.json (4 reviews, 3 changes_requested) because the review file keeps only the last verdict. Dropped ACs were AC-11 (cold prompt not spec-blind) and AC-16 (doc restatements), both fixed by round 4. Code review ended in an operator-accepted spec_gap.

## Root Cause

- context-conflicting: the cold-Gemini diff included committed `tasks/` artifacts (C1, C7). The `docs/patterns.md` corollary assumed task artifacts stay uncommitted until the QA-end commit, which a `--reroute` after QA breaks.
- spec-gap: the spec set no size limit on the cold-Gemini file list, so a very large range could exceed the argument limit (C4).
- execution: the Codex-era restatements of the provider list and the main-checkout config exception were not all updated, despite the AC-16 grep (C2, C3, C5).
- execution: the interactive launch did not check for a terminal, although the spec's Problem section recorded that agy exits 0 without one (C6).
- spec-gap: the verdict policy for a moved live HEAD at verdict time is unspecified (S2), and the interactive resume prompt is unspecified (S1). Both route to spec_gap.

Maintenance: lessons-learned.md plus this task’s fragment have 18 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
