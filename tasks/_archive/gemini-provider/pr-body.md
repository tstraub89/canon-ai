## Summary

- Adds a third provider, `gemini`. Set `CANON_PROVIDER=gemini` or pin a task with `canon task set <id> provider gemini`. The agy CLI (Antigravity) runs the spec review, the implementation and the cold code-review lens. Claude still authors, plans, reviews and runs QA.
- The gemini provider keeps the `mixed` role split with agy in Codex's place. Every branch that treated "not claude" as Codex now takes the Codex path for gemini, except naming, implementer startup, retry commit text, park and crash messages, and code_review diff ranges.
- Headless agy runs pass `--dangerously-skip-permissions` and `--mode accept-edits`. A run counts as successful only with a `SUCCESS` result and exit 0. Interactive `canon run -I` refuses to launch agy when there is no terminal.
- A gemini code_review pins every lens to one reviewed head SHA. The cold lens gets a SHA-to-SHA range and a changed-file list that excludes `tasks/` and is capped at 50,000 bytes.
- `canon doctor` checks that `agy` is installed and that the models canon requests are listed in agy's catalog. It does not check sign-in.
- Adds an `agy` section to `.canon/config.json` (`agy.models.light`, `agy.models.strong`) and the `AGY_MODEL_LIGHT` and `AGY_MODEL_STRONG` variables. Overrides must be Gemini families.
- mixed and claude behavior and prompts are unchanged. The prompt goldens gained five gemini keys and no existing key changed.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

- Known limitations accepted at code review: an interactive run with a stored agy session starts a fresh agy conversation with a resume-only prompt; a commit that lands during a gemini review is not caught before the verdict; the spec text lags the code on the cold file list and the merge-base wording; and the `tasks/` exclusion covers only the cold-Gemini prompt, not the injected diffs. Each is a follow-up.
- Live agy runs were not exercised in CI, which has no Google sign-in. The sign-in step and the interactive terminal check are manual steps in the task's Human Test Plan.
- Judgment calls I did not get confirmed in spec review:
  - I made gemini take the Codex branch everywhere except the listed exceptions, rather than deciding each site on its own.
  - I pass `--dangerously-skip-permissions` on every headless run, and nothing on interactive runs, so the operator's agy settings decide interactive prompts.
  - I kept the agy spec_reviewer session on reset, as Codex's is kept.
  - I require a `SUCCESS` result plus exit 0, and treat anything else as a failed run.
  - I reuse the existing recovery ladder after a failed agy run, with no agy-specific retry.
  - I wrote cold-review findings to plain files, and kept the neutral `review-round-N.md` record for diff scope.
  - I named the config keys `light` and `strong` with `AGY_MODEL_LIGHT` and `AGY_MODEL_STRONG`, not Codex's `mini` and `full`.
  - I left out an implement-effort setting for agy, so `codex.implement_effort` does not change gemini runs.
  - Doctor fails when any model id the matrix can request is missing from the catalog, and the message names the override to change.
  - Interactive `-I` is supported through `agy --prompt-interactive`.
  - This is one task, and it includes the refactor away from "not claude means Codex".
  - A failed agy run returns a non-zero exit with a warning and does not throw, as Codex does.
  - Interactive agy inherits the terminal, because agy cannot open `/dev/tty` with stdin disconnected.
  - Headless runs pin `--mode accept-edits`, so a saved `plan` mode cannot change an unattended run. Interactive runs keep the operator's mode.
  - An override must name a `gemini-` family. Claude ids are rejected, so the cold lens stays cross-family.
  - Doctor checks catalog presence only, and does not run a probe to confirm sign-in.
  - canon pins only the model, the permission flag and the mode on headless runs. Every other agy setting stays the operator's.
  - The cold review resolves its base and head to commit SHAs before launch and names that range in the prompt.
  - The whole gemini round is pinned, not only the agy lens, so the Claude lenses cannot approve a newer head than the cold lens reviewed.
  - The foreman's full range stays `<base branch>...<pinned SHA>`, which needs no extra merge-base resolution. A base advance that merges task commits can still change that range.
