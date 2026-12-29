# Completion Summary: codex-failure-reason — Show why Codex failed and stop on usage limits

> For the human. This is what you need to know.

## What Changed

When a headless Codex call fails, canon now prints the message Codex gave (for example, "You've hit your usage limit…") next to the exit status, and any run that stops for that failure records the message in its stop reason. Before, the only text was "Codex exited with status 1".

If the message is a usage limit (plan limit, out of credits, spend cap, quota, or spend limit), canon stops after the one Codex call that reported it, or after the one-shot retry if that is the call that reported it. It does not run the change gate, the no-change revision check, evidence recovery, or a second retry. It blocks every task in the run, adds one escalation per task, and exits 2. The reason gives Codex's message and the command to re-run once the limit resets or credits, cap or quota are added. Re-running resumes the interrupted Codex session. For implement, the resumed session gets partial-work instructions. For a revision or reroute, it gets the normal prompt, and work committed before the stop still counts. The cold code review and the spec review follow the same stop. Other Codex failures keep today's routing. The agy and Claude runners are unchanged.

## Files Changed

- `src/orchestrator/agents/codex.ts` — selects and bounds the failure message, classifies usage limits in both headless runners, and picks the launch resume decision.
- `src/orchestrator/agents/backend.ts` — optional failure and counter-snapshot fields on run and cold-review results.
- `src/orchestrator/agents/errors.ts` — usage-limit error kind, failure-reason formatting, and the saved commit range.
- `src/orchestrator/types.ts` — usage-limit marker on escalations and the optional continuation fields.
- `src/orchestrator/state.ts` — records the usage-limit marker and continuation fields on an auto-block.
- `src/orchestrator/phases/implement.ts` — shared handoff-evidence check, the stop before the change gate and revision check, the commit-range continuation for reroute and revision, and the partial-work resume.
- `src/orchestrator/phases/spec-review.ts` — captures each member's review state before the Codex call and restores it when a limit interrupts the round.
- `src/orchestrator/phases/code-review.ts` — puts the cold-review failure message or usage-limit recovery text into the existing park.
- `src/orchestrator/main.ts` — usage-limit routing after the first call and the retry, failure messages in the other stop reasons, and the re-run command.
- `src/orchestrator/prompts/index.ts` — the interactive fresh-start framing for the partial-work prompt.
- `tests/codex-failure-reason.test.ts` — new file: message selection, usage-limit phrases, implement and spec-review stops, retries, resumes, counters, commit-range credit, watch.
- `tests/run-task-safety-helpers.ts` — fake Codex support for failure events and exit codes.
- `tests/implement-change-gate.test.ts` — change-gate and no-change revision reasons.
- `tests/run-task-code-review.test.ts` — cold-review failure reasons, recovery, and the delicate full-send command.
- `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` — usage-limit stop, re-run guards, counter restore, resume and interactive re-run.
- `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` — operator recovery entry for a usage limit.
- `docs/architecture.md`, `docs/product-context.md`, `docs/decisions.md`, `docs/patterns.md` — auto-block mechanisms, operator recovery, and the session-retention and parking rules.
- `dist/orchestrator/run-task.js` — rebuilt. `dist/cli/index.js` is unchanged.

## How to Test

1. Start a small task that makes Codex implement while the account is at a usage limit (or use a fake Codex that reports one).
2. Expected: the run stops after one Codex attempt. The output shows Codex's message and the `canon run <task ids>` command, with the instruction to wait for a reset or add credits, raise the cap, or raise the quota.
3. Run `canon watch` on the same task. Expected: it reports the task as auto-blocked, not crashed.
4. Once the limit clears, run the printed command. Expected: canon says it is resuming the earlier Codex session, and the work continues to code review.
5. Repeat step 1 for spec review. Expected: the stop is the same, and the printed command reaches Codex again. It does not hit the review-loop cap, even if the interrupted round had already recorded a verdict.
6. Make a non-limit Codex error happen (for example, a bad login). Expected: routing is unchanged, but the stop reason now includes Codex's message.
7. For a delicate full-send task, the printed command has no `--force`. Expected: startup asks for `--force`. Fix any Affected Files problem before adding it, since `--force` also skips the manifest check and the change gate.

## Test Results

| Check | Result |
|---|---|
| Lint (`npm run lint`) | Pass (implementer's iteration 5 run; QA did not re-run) |
| Type-check (`npm run type-check`) | Pass (same) |
| Unit tests (`npm test`) | Pass: 2,679 passed, 2 skipped, 0 failed on Node 24.24.0 (same) |
| E2E tests | Skipped: canon-ai is a CLI with no UI or E2E suite |
| Build (`npm run build`) | Pass (same; only `dist/orchestrator/run-task.js` changed) |
| `npm run sync-templates:check` | Pass (same) |
| `npm run docs-refs-check` | Pass (same) |
| `git diff --check` | Pass (same) |
| Agy and Claude runner scope (AC-18) | Pass: QA confirmed `git diff main` for `src/orchestrator/agents/agy.ts` and `src/orchestrator/agents/claude.ts` is empty |
| Docs freshness scan | Pass: QA searched the listed docs and templates for the removed `reroute_resume` reader and the old `promptImplementResume` wording and found no contradicting references. No edits made. |

Validation results come from the iteration 5 re-run table in `tasks/codex-failure-reason/handoff.md`. QA read them but did not re-run the commands.

## Human Verification Required

- **Live Codex at a usage limit.** The spec's Human Test Plan (steps 1–4) needs an account at its limit. Nothing here ran against a live account. The fake-CLI tests cover the same paths.
- **Wording of the five limit phrases.** They come from the Codex 0.177.4 source. A later Codex may reword them, and then canon follows today's routing (spec Known Risk). Check the next real limit message against the list.
- **Source diff review.** QA checked scope (28 files, agy and Claude runners unchanged, `dist/` rebuilt) and read the handoff and review artifacts. QA did not review the orchestrator source line by line.

No `human_pending` checks remain in the latest validation tables.

## Proposed Changelog

### Fixed

- **A failed Codex call now shows Codex's own message.** The warning and the stop reason include the message Codex reported, instead of only the exit status.
- **Canon stops on a Codex usage limit instead of retrying.** When Codex reports that the plan limit, credits, a spend cap, a quota or a spend limit is reached, implement and spec review stop after one attempt. Every task in the run is blocked, and the run prints the command to re-run once the limit clears: wait for the reset, or add credits or raise the cap or quota. Re-running resumes the interrupted Codex session, and work committed before the stop still counts.

## Judgment Calls to Confirm

- Limit reached after the phase is complete — continue as today; alternative: stop and redo the phase.
- Usage limit during an artifact fix-up — show the message and keep the fix-up non-fatal; alternative: block the phase.
- Re-running `spec_review` after a usage limit — resume the stored session with today's re-review prompt; alternative: a new "review was interrupted" prompt.
- Usage limit in the cold code review — block `code_review` with usage-limit wording, and the re-run starts a new cold review; alternative: resume the cold review.
- Message length — one line, at most 500 characters, ending in `…` when cut; alternative: keep the raw text.
- Bundles — a usage-limit stop blocks every member, including finished ones; alternative: block only unfinished members.
- `--force` in the re-run command — never included; a delicate full-send task gets a note instead; alternative: compute it from the stop conditions.
- Spec-review counters after a usage-limit stop in a bundle — restore every member's counters and verdict to phase-entry values; alternative: keep a partial round's counts and have the printed recovery honor the cap.

## Decisions Made

- Usage-limit stops reuse the existing agent-session park (block every task, exit 2, one escalation per task). They do not add a second park path.
- The re-run command is always `canon run <all task ids>` without `--force`. This follows the spec.
- A one-shot retry that completes the phase continues as today. Completion for the retry is judged across the whole run, following the spec's run-wide definition (the plan had said retried member only). The bundle case is tested.
- The spec-review counter snapshot is taken for every Codex reviewer call, interactive or headless. A headless retry can follow an interactive first call.
- An interactive re-run starts a fresh Codex session, because the interactive launch never receives the stored thread ID. Its banner and the recovery docs say so. A headless re-run resumes the stored session.
- Commit credit on a reroute or revision uses per-attempt commit ranges, from each attempt's start to its stop commit. A range counts only while its stop commit is still an ancestor of HEAD, and only for the same session and round. This is stricter than the spec's ancestry rule, and it was added in review rounds 2–4 (see below). An unrelated base merge keeps credit. A commit made during the pause does not count.
- A usage-limit message is classified on the full selected message. Only the copy shown in warnings and reasons is cut at 500 characters.
- Review-round history: spec_review needed two rounds to drop the computed `--force` and resolve the conflict between AC-9 and AC-12. Code review ran five rounds. Rounds 1–4 each produced routing fixes, and round 5 had no code-bug or spec-gap findings.

## Open Questions

1. **Manifest pre-flight during a pending usage-limit continuation.** If the printed re-run stops at the implement manifest pre-flight before Codex is called, the newer escalation replaces the usage-limit one. The next run then starts fresh on the partial work. This follows spec Known Risks and AC-20, and the reviewer asked for a spec amendment in rounds 4–5. Decide: keep this as an accepted risk (recommended, since the cost is a fresh start on partial work), or amend the spec.
2. **Delicate full-send note wording.** The spec's *Re-run command* term says `--force` "also skips the manifest check for every task." The shipped note says Canon still checks every manifest, and `--force` lets implement continue past problems and skips the change gate for affected tasks. Decide: amend the spec's wording to match the shipped behavior (recommended).

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| nit | Round 5 N5-1: an interrupted commit still earns credit after the operator reverts it during the pause, because the stop commit is still an ancestor of HEAD. Fix: credit a range path only if it still differs from the range start. Not verdict-driving: Codex commits only against its Git-ownership instruction. | untracked |
| nit | Round 5 N5-2: work the operator commits during the pause is not credited. The interrupted attempt's uncommitted paths are not recorded at the park. `canon task accept` covers it. | untracked |
| nit | Round 5 N5-3: no test pins the ordinary interactive spec-review and revision prompts that `codexLaunchResumeId` changed (the old "revised" preamble and `[Resumed session …]` header are gone). | untracked |
| nit | Round 5 N5-4: `getPathsInRange(...) ?? []` in `src/orchestrator/phases/implement.ts` treats a failed range diff as no paths, unlike the other gate probes, which warn and skip. An interactive revision continuation also gets both the park-resume preface and the revision template's "APPEND" wording. | untracked |
| nit | Round 3 optional nit, deferred: the cold-review usage-limit banner and escalation wording were left as they are. | untracked |
| nit | Implementer-deferred note: no fixture covers a base advance that leaves the merge base unchanged. | untracked |
| observation | Every agent-session park prints a bare `canon run` command that drops an invocation-scoped `MAX_REVIEW_LOOPS` override, so the re-run can hit the review cap. Predates this task; cold-Codex round 5 flagged it. Suggested: add a "reuse any temporary override" hint to every park. | untracked |
| observation | agy and Claude failure messages have the same gap. Out of scope per the spec's Non-Goals. | #217 |

## Quality Log

- Spec verdict: changes_requested
- Human reroute?: No
- Dropped ACs: 2
- Validation gaps: 0
- Notes: Five code-review rounds, with routing gaps found mainly by cold-Codex fake-CLI runs. AC-15 and AC-16 were partly met until round 5. Spec review needed two rounds to remove the computed `--force`.

## Root Cause

- spec-gap: the spec's re-run command computed `--force` from the stop conditions, but `--force` serves two unrelated guards (spec review rounds 1–2).
- spec-gap: AC-9 and AC-12 conflicted for a retry that completes the phase and then reports a limit (spec review round 2).
- execution: an interactive spec review took no counter snapshot, so its headless retry could advance counters (code review round 1).
- execution: `stopIncompletePhase` kept Codex's retry message only for implement (code review round 1).
- spec-gap: a resumed reroute measured its gate from a re-read HEAD, so commits made before the stop did not count (code review round 1).
- execution: reroute and revision credit relied on ancestry and merge base alone, so base merges and revision commits were mishandled (code review rounds 2 and 4).
- context-conflicting: the cold-review recovery docs said to re-run one task ID, while the usage-limit section said all IDs (code review round 2).
- execution: the completion check did not resolve a bundle member's owning worktree (code review round 3).
- execution: limit classification ran on the truncated display copy (code review round 3).
- context-conflicting: the docs said an interactive re-run resumes the session, but interactive launches start fresh (code review round 3).
- execution: an interactive fresh launch still received resume framing (code review round 4).
- execution: AC-15 and AC-16 were partly met for interactive continuations (code review round 4).
- spec-gap: the manifest pre-flight case for a pending continuation is not specified (rounds 4–5; not verdict-driving by round 5).
- execution: code review auto-blocked after three and then four attempts. The causes are the findings above.

Maintenance: lessons-learned.md plus this task's fragment have 29 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
