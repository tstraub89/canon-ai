# Completion Summary: cross-harness-guard-hook — Support Antigravity and Codex CLI hooks in canon-guard.mjs

> For the human. This is what you need to know.

## What Changed

The guard script that blocks direct task-status writes, piped `canon run`/`canon watch` polling, and `gh pr merge` on task branches now also works in Antigravity and Codex CLI, not only Claude Code. Antigravity `run_command`, `write_file` and `edit_file` calls are checked, and a shell command's working directory comes from the call's own `Cwd` argument when it sets one. Codex CLI is covered for its `Bash` tool only; its `apply_patch` edits are not covered. `canon doctor` now checks for the Codex and Antigravity hook registrations when those backends are in use, warns with a ready-to-copy snippet when one is missing, and never writes the config files itself. The README and the protected docs (`docs/decisions.md`, `docs/codebase-map.md`) now describe per-harness coverage instead of a Claude-only rule.

## Files Changed

- `.claude/hooks/canon-guard.mjs` — Antigravity payload handling, shared status-write helper, `resolveCommandCwd` for `run_command` `args.Cwd`.
- `templates/.claude/hooks/canon-guard.mjs` — mirror of the guard script (in sync per `sync-templates:check`).
- `src/cli/commands/doctor.ts` — Codex and Antigravity recommendations and checks, shared matcher helper, backend-gated wiring.
- `dist/cli/index.js` — rebuilt CLI bundle.
- `tests/canon-guard.test.ts` — Antigravity, Codex and `sh -c` execution tests, including the `args.Cwd` cases.
- `tests/cli.test.ts` — doctor matcher, registration, snippet and provider-gating tests.
- `README.md` — Codex CLI and Antigravity snippets and caveats; updated guard and doctor descriptions.
- `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` — guard behavior generalized to registered harnesses.
- `.canon/hooks/README.md` — project hook registration wording generalized.
- `docs/BACKLOG.md` — Antigravity hook item marked shipped; Codex `apply_patch` gap noted.
- `docs/codebase-map.md` — guard hook row and `canon doctor` row updated.
- `docs/decisions.md` — guard hooks entry now states per-harness coverage and the files canon never writes.
- `tasks/cross-harness-guard-hook/spec.md`, `tasks/cross-harness-guard-hook/plan.md`, `tasks/cross-harness-guard-hook/notes.md` — the human amendment for `args.Cwd` and its reroute plan.

## How to Test

1. In a project on the default `mixed` preset, run `canon doctor`. Expected: a warning for the project's Codex hooks file and Antigravity hooks file if the hooks are not registered, each with a copyable snippet. No files are created.
2. Register the Codex snippet in the project's Codex hooks file, approve it with `/hooks` in Codex CLI, then run a benign shell command and a piped `canon run` in that repo. Expected: the benign command runs; the piped command is denied with a pointer to `canon watch`.
3. Register the Antigravity snippet in the project's Antigravity hooks file. Ask Antigravity to run `echo x > tasks/<id>/status.json` in a task worktree, and to run `gh pr merge` on a task branch. Expected: both are denied. Ordinary commands and edits to normal project files proceed.
4. Run `canon doctor` again. Expected: the Codex and Antigravity checks pass, and the Codex pass line says `apply_patch is not covered`.

## Test Results

Recorded by the implementer (`handoff.md`) and re-run by the code reviewer (`review.md`). QA did not re-run these checks.

| Check | Result |
|---|---|
| `npm run lint` | Pass (implementer and reviewer) |
| `npm run type-check` | Pass (implementer and reviewer) |
| `npm test` | Pass. Implementer: 2,863 passed, 2 skipped, 0 failed. Reviewer re-run: 2,864 passed, 1 skipped, 0 failed. The skip count differs between the two runs; not explained in the artifacts. |
| `tests/canon-guard.test.ts` and `tests/cli.test.ts` (reviewer re-run) | Pass (426 passed, 0 failed, 1 skipped) |
| `npm run build` and `git diff --exit-code -- dist/` | Pass (implementer); reviewer's fresh build matched `dist/` |
| `npm run sync-templates:check` | Pass (implementer and reviewer) |
| `npm run docs-refs-check` | Pass (implementer and reviewer) |
| AC-15 red-first run | Four new override cases failed on the pre-amendment commit `4a1bf3d` (allowed, empty stdout) and pass after the fix. |
| Retired-claim grep (AC-11, AC-14) | No matches. QA re-ran the grep on `README.md`, `docs/`, `.canon/` and `templates/`. |

## Human Verification Required

None of the Validation Outcomes rows is `human_pending`. The items below are not in the validation table. QA could not confirm them from the artifacts:

- Live Antigravity payload for `args.Cwd`. The field name comes from session transcripts, not a captured hook payload. If the live payload uses another key, the guard falls back to `payload.cwd`, which is the old behavior (review NIT-2).
- Live Antigravity `write_file` and `edit_file` hook payloads. These have not been captured. The `pass` detail and README say so.
- Human Test Plan steps 1–3 in `spec.md` (live Codex approval and piped-run flow; live Antigravity block). Not run.
- Windows: the Antigravity snippet is POSIX shell, while Antigravity runs hooks through `cmd /c` on Windows. Inferred from the documentation, not run (review NIT-3).
- Final diff against the spec's intent: QA did not read the diff. The reviewer's Stage 1 table (`review.md`) marks AC-1 to AC-16 Pass, and QA relies on that.

## Proposed Changelog

- **Antigravity and Codex CLI sessions now get the same guard as Claude Code.** Register the guard in the project's Antigravity hooks file or Codex hooks file, and it blocks direct `tasks/<id>/status.json` writes, piped `canon run` or `canon watch` and run-log polling, and `gh pr merge` on task branches. Codex CLI is covered for its shell tool only; its patch tool is not covered yet. Codex needs its hook approved with `/hooks`. Antigravity file-edit coverage is not yet verified against a live session. The guard still fails open and never edits your hook files.
- **`canon doctor` checks the Codex and Antigravity guard hooks.** When the `codex` or `agy` backend is in use and the guard is not registered, doctor warns and prints the snippet to add. Projects that use those backends will see this warning until they register the guard. Run `canon upgrade` to refresh the installed guard script.

## Judgment Calls to Confirm

Every `Author` row from the spec's *Judgment Calls* section, plus the one row in the spec's amendment:

- Guard script location — kept `.claude/hooks/canon-guard.mjs`; alternative: move it to `.canon/hooks/` with a shim for the old path.
- Antigravity `write_file` and `edit_file` — included now, with a "not yet verified live" caveat; alternative: defer them until a live payload is captured, as with Codex `apply_patch`.
- Codex `apply_patch` — not intercepted; Codex registered for `Bash` only; alternative: guess the payload shape and include it in the matcher.
- Codex hook command path — `git rev-parse --show-toplevel` then `test -f`; alternative: a bare relative path or an unverified `$CODEX_PROJECT_DIR`.
- Antigravity hook command path — `test -f ../.claude/hooks/canon-guard.mjs`; alternative: run `git rev-parse` on every call.
- `doctor` checks are project-scoped and gated on `requiredAgents`; alternative: check the user-global Codex and Gemini hook files, parse inline `[hooks]` in the Codex config file, or run whenever the project hook file exists.
- Shared matcher helper, space-tolerant and union across entries; alternative: regex-only matching for all harnesses. This also changes how Claude matchers are read (see NIT-1 below).
- `upgrade.ts` `guardHookNotice` and `/canon-init` stay Claude-only; alternative: extend both to Codex and Antigravity.
- The implementer edits `docs/codebase-map.md` and `docs/decisions.md` in this task; alternative: leave them to QA's docs-freshness pass.
- Amendment: a relative `args.Cwd` resolves against `payload.cwd`, with `~/` expanded; an empty, whitespace, or non-string value falls back to `payload.cwd`; a missing `payload.cwd` still fails open even when `args.Cwd` is set. Alternative: accept `args.Cwd` alone when `payload.cwd` is absent.

## Decisions Made

- Antigravity `run_command` uses `args.Cwd` (resolved against `payload.cwd`) as the shell rules' directory. `write_file` and `edit_file` stay on `payload.cwd`, because the amended contract does not include `Cwd` for them.
- Antigravity deny output is exactly `{ decision: "deny", reason }`. Claude's `hookSpecificOutput` envelope is kept unchanged for Claude and Codex.
- The human amendment (`args.Cwd`) was approved in the reroute that followed the `spec_gap` escalation from code review. QA did not reopen it.

## Open Questions

- Should someone capture one live Antigravity `run_command` payload with `args.Cwd`, plus a `write_file` and an `edit_file` payload, before merge, to drop the "not verified live" caveats? The spec and the review both ask for this. Until it happens, the caveats stay in the README and in doctor's output.
- NIT-1: doctor can report a Codex or Antigravity hook as registered when a hand-written matcher such as `run_command | write_file | edit_file` (spaced) would never match in Antigravity's regex matcher. Keep the shared space-tolerant helper, or split it so Claude keeps the tolerant form and the other two use regex only? Any change needs a spec amendment first.

## Follow-ups

| Category | Follow-up | Tracked |
|---|---|---|
| nit | NIT-1 — `src/cli/commands/doctor.ts:126`: the shared matcher can pass a hand-written Antigravity or Codex matcher that would not fire under regex matching (`run_command \| write_file \| edit_file`, `Bash \| Edit`). Recommended snippets are unaffected. Needs a spec amendment before any change. | untracked |
| nit | NIT-2 — `.claude/hooks/canon-guard.mjs:63`: no live hook payload carrying `args.Cwd` has been captured. If the key differs, the guard silently falls back to `payload.cwd`. | untracked |
| nit | NIT-3 — `README.md` Antigravity section and `src/cli/commands/doctor.ts:118`: the snippet is POSIX shell, but Antigravity runs hooks through `cmd /c` on Windows. | untracked |
| nit | NIT-4 — `src/cli/commands/doctor.ts:142`: registration is recognized by the text `canon-guard.mjs` alone, so a wrong relative path passes. This rule predates the task. | untracked |
| nit | NIT-5 — `src/cli/commands/doctor.ts:203`: the Codex warning does not say that inline hooks in the Codex config file (unchecked) are excluded; only the README says so. A user could register the guard twice. | untracked |
| nit | NIT-6 — `src/cli/commands/doctor.ts:152`: any read failure is reported as "not valid JSON", including a permission error or a directory at that path. | untracked |
| nit | NIT-7 — Codex `apply_patch` edits to `status.json` are not guarded. This is a stated Non-Goal, disclosed in the README and in doctor's output. | untracked |
| observation | Capture live Antigravity payloads for `args.Cwd`, `write_file` and `edit_file`, then remove the "not verified live" caveats from `README.md`, `doctor.ts` and `docs/decisions.md`. | untracked |
| observation | Once Codex's `apply_patch` hook payload is captured, decide whether to add `apply_patch` to the Codex matcher (currently a Non-Goal). | untracked |

## Quality Log

- Spec verdict: changes_requested
- Human reroute?: Yes
- Dropped ACs: 9
- Validation gaps: 0
- Notes: Spec review round 1 asked for the protected docs in scope; code review round 3 found the `args.Cwd` spec gap, which the human resolved by amendment and reroute; nine ACs were Partial in review round 1 (AC-1, 2, 3, 4, 7, 8, 9, 11, 14) and closed by round 3.

## Root Cause

- spec-gap: The spec resolved Antigravity `run_command` shell rules against `payload.cwd` only; the tool also takes `args.Cwd` (70 of 599 local transcript calls), which the plan noted but did not raise. Caught in code review round 3 (SG-1).
- execution: Code review round 1 found required doctor test cases missing (CB-1, `tests/cli.test.ts:1909`).
- execution: Wiring of the Codex and Antigravity checks in `doctorCmd` had no test (CB-2, `src/cli/commands/doctor.ts:1037`).
- execution: The Claude relative-path task-id fix had no test (CB-3, `.claude/hooks/canon-guard.mjs:49`).
- execution: Remaining required hook cases were missing (CB-4, `tests/canon-guard.test.ts`).
- execution: `.canon/hooks/README.md:5` was only half generalized (CB-5).
- execution: The `docs/decisions.md` guard-hooks entry was incomplete (CB-6).
- execution: The regex-match branch of the matcher had no effective test (CB-7, `tests/cli.test.ts:1955`).
- execution: A Claude-only assertion could pass with empty doctor output (CB-8, `tests/cli.test.ts:1993`).

## Docs freshness

Scanned for the retired claims in AC-11 and AC-14 (`Codex sessions are not covered`, `Shell parsing covers Claude Code's Bash tool only`, `shell rules apply only to Claude Code's Bash tool`, `| Claude Code guard hook`, `Claude Code also refuses`, `canon's Claude Code guard hook`). No matches in `README.md`, `docs/`, `.canon/` or `templates/`. QA did not do a full read of the other listed docs; the implementer updated them, and no other stale references were found.

Maintenance: lessons-learned.md plus this task’s fragment have 43 entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").
