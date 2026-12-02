# Notes

Raw observations from any phase. Prefix with phase name. Distilled into the task’s `lessons.md` fragment during QA; `--ship` folds it into `docs/lessons-learned.md`.

<!-- Append below this line -->

- [spec_review] Installed agy 1.5.22 printed a TTY-open error and exited 0 when launched interactively with stdin disconnected and a new session. The probe used an empty prompt and did not verify a signed-in model run.
- [spec_review] An ordinary non-zero Codex return can still lead to implement evidence recovery or a one-shot retry. The current spec-review crash guard parks unfinished phase state and permits an already recorded done verdict.
- [spec] Round-2 revision choices (all Author, recorded in Judgment Calls): headless agy runs pass `--dangerously-skip-permissions` (probe: `--settings '{"toolPermission":"request-review"}'` yields `permission_mode: request-review` without the flag, `always-proceed` with it; soft-deny exit 0 is documented, not reproduced); reset-spec-review keeps agy reviewer sessions like Codex's; success = `SUCCESS` result + exit 0, anything else reported as non-zero; existing recovery ladder applies to agy; interactive inherits the terminal. AC-10 scoped to canon-authored wording; AC-16 grep made portable (ERE + `grep -v gemini`, `.canon` narrowed to avoid worktrees).

- [spec_review] agy 1.5.22 `models` exited 0 and listed all four distinct default matrix IDs in this session despite a not-logged-in diagnostic on stderr. It also listed `claude-opus-5-5-high`, which would satisfy every strong cell for a Claude-family override. Catalog presence and authenticated access are separate observations.
- [spec] Round-3 revision (round 2 findings were scope-expansion on two new structural cases: override families and saved execution mode; the doctor and pinned-range findings were edge-fine-tunes). Choices, all Author: overrides must be `gemini-` families (rejected at gemini startup and in doctor); headless runs pin `--mode accept-edits` (documented override of saved `agentMode`; probe showed the flag is accepted alongside a saved plan, but plan mode did not block even a small write in 3 probes, so the override's effect on a full implement prompt is documented, not observed); doctor checks catalog presence only, since a signed-out `agy models` lists every id and no status command is documented; agy cold review names a pinned base-SHA..head-SHA range and fails closed if the merge base can't be resolved. Codex's cold-review argv is unchanged.
- [spec] For the spec gate: the `--mode accept-edits` pin narrows the Human "Read-only enforcement" row's "default mode for every role" wording to a pinned edit-capable mode on headless runs. It adds no read-only enforcement. Confirm or redirect.
- [spec] Round-3 probe: pinned headless argv plus session-only `toolPermission: request-review` reported `permission_mode: always-proceed` and ran a shell command, so `accept-edits` under the skip flag does not soft-deny commands. AC-11's base-branch-moves case was dropped: moving the base forward doesn't change the merge base with a pinned head, so it couldn't fail without the pin; the no-branch-name assertion covers it.

- [spec_review] The full foreman diff is fetched from live HEAD after the cold lens returns. AC-11 now explicitly moves HEAD after pinning, so the fixture can expose a mismatch across lenses if it checks the foreman input as well as the agy request and round record.

- [spec] Round-4 revision. Round-3 blocking finding (foreman fetches its full diff from live HEAD after the pinned agy lens) labeled scope-expansion, but it shares one root with round 3's pinned-range fix: pinning one lens without the round. Resolved by pinning the whole gemini round (Decision §4 *Pinned round*, AC-11 "One head per round") rather than adding per-site hardening; mixed/claude stay on live HEAD (goldens unchanged) and the gap is a Known Risk/follow-up. New Author calls: which lenses the pin covers (gemini round only), foreman full-range form (`<base>...<pinned SHA>`, no new merge-base resolution). Interactive model-fallback nit: documented (not observed), doc caveat plus Human Test Plan step 6 check; non-goal now says canon-initiated fallback. The anchored lens agent's `git diff HEAD -- <file>` is a working-tree check, not a review range, so it is out of the pin.

- [spec_review] Read-only Git check on existing merge `3bb88f5`: with parent 2 pinned, advancing the base from parent 1 to the merge shifts the merge base and reduces the three-dot diff from 33 files to zero. The spec's chosen live-base foreman range can therefore change even with a pinned head and no history rewrite.

- [plan] Spec contradiction (from the spec_review nit): Decision §4 *Pinned round* and the "Foreman full-range form" judgment call say moving the base forward leaves the merge base with the pinned head unchanged. A base advance that merges task commits does change it, so `<base branch>...<pinned SHA>` can shrink mid-round. The plan keeps the chosen form; doc steps state the real behavior and must not repeat the claim. Spec left unchanged.
- [plan] AC-11's unresolvable-merge-base case can't be reached with real git: the code_review pre-flight three-dot `getAffectedFiles` fails first on unrelated histories. The test injects `resolveMergeBase: () => null` through `CodeReviewPhaseDeps`.
- [plan] AC-6's validation row can't fail without the change: `validateStatus` never checks `session_backends` or `phases.*.agent`. Kept as a guard row; no validator added.
- [plan] Interpretation: the agy cold review gets no `CODEX_HEADLESS` block (it tells the agent to write the phase artifact and run phase commands, which contradicts the read-only prompt; Codex's `exec review` gets none either). AC-10's headless-block check applies to `run()`.
- [plan] Interpretation: interactive agy ignores `resumeId` in argv (as interactive Codex does); the AC-7 interactive argv has no `--conversation`.
- [plan] Live captures this session (agy 1.5.22): SUCCESS stream, tool-step stream, and an unknown-model ERROR (exit 1, no `init`, `result.conversation_id: ""`) are pasted into plan.md for fixtures; `agy models` prints `<id>\t<name>` on stdout, `Fetching available models...` on stderr.

[implement] The cold-review pin resolves two SHAs for agy. The foreman uses the branch name on the left of a full diff, so a base advance that incorporates task commits can still alter that diff. Gemini foreman prompts also give the Claude lenses explicit pinned retrieval commands through their existing charters.

[implement] The internal template inventory has an exact test outside the Affected Files list. The cold-Gemini template is rendered from the existing prompt module to preserve that inventory. The fake-bin effect and prompt behavior are covered by the same tests.

[implement] The default macOS temporary path starts with /var. The pre-change bundled entry returns 0 without running when invoked through that alias and prints help using the canonical /private/var path. This accounted for the worktree ship suite's blank-output failures. The full test rerun uses TMPDIR=/private/tmp.

[implement] With a canonical temp directory, the clean-worktree ship fixture with main-checkout edits still fails under the local pull.rebase=true. The exported base reproduces the same post-merge git pull error. The final validation uses a per-process override of pull.rebase=false.

[implement-revision] A pinned commit range can still include task artifacts committed by an earlier phase. Keep the cold-Gemini inline file list, patch command, and fallback list scoped to the same reviewed files. Budget the inline list in UTF-8 bytes because it travels in one argv element.

[implement-revision] An interactive CLI can exit 0 before opening its UI. The fake agy run reproduced spec-review recovery from an earlier verdict when no terminal was attached. Reject the launch before treating it as a completed invocation.

[implement-revision] A cold-lens task exclusion needs to cover follow-up and truncated-diff retrieval commands. Keep the anchored lens's full pinned command available for its handoff checks.

[2026-12-02] Operator accepted code_review via `canon task accept` — sanctioned (agent verdict overridden). Reason: S1/S2 match mixed-mode behaviour; S3 is spec wording only; S4 (tasks/ filter for spec-blind reviewers) needs one helper shared by all providers, tracked as a follow-up.
