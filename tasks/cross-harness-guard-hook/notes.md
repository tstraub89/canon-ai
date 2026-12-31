# Notes

Raw observations from any phase. Prefix with phase name. Distilled into the task’s `lessons.md` fragment during QA; `--ship` folds it into `docs/lessons-learned.md`.

<!-- Append below this line -->

- spec (revision 1): Spec review round 1 asked for `docs/codebase-map.md` and `docs/decisions.md` in scope. Added both to Affected Files with AC-14, and extended the retired-claim grep to `README.md`, which repeats the same rule.
- spec (revision 1): Antigravity transcripts on this machine confirm `write_file` / `edit_file` with `args.Path`. No live hook stdin payload was captured, so the "not yet verified live" caveat stays. Open question for the human: capture one before shipping and drop the caveat?
- [plan] Spec gap, not acted on: Antigravity's `run_command` takes an optional `args.Cwd` (70 of 599 recorded calls in local transcripts carry it), and the hooks doc says `payload.cwd` is only where commands run "by default". The spec resolves against `payload.cwd` alone, so a relative `status.json` write or a bare `gh pr merge` in a call that sets a different `Cwd` can be missed or checked against the wrong directory. The plan follows the spec. Question for the human: honor `args.Cwd` in a follow-up?
- [plan] `docs-refs-check` fails on backticked `.codex/hooks.json` and `.agents/hooks.json` in docs because neither file exists in this repo (confirmed with a temporary doc for the Codex path). The plan writes them as `<project>/.codex/hooks.json`, which passes.

[implement-revision] Antigravity `run_command` can include `args.Cwd`; the hook spec and plan currently define rule resolution against `payload.cwd` only. The guard and its tests retain that contract pending a spec amendment that decides whether and how `args.Cwd` should affect path and branch lookup.

[implement-reroute] The human amendment resolves the Antigravity `run_command` directory gap: a non-empty string `args.Cwd` overrides `payload.cwd`, relative to it, with leading `~/` expanded; empty or non-string values fall back to `payload.cwd`. `write_file` and `edit_file` remain resolved against `payload.cwd` because their amended contract does not include `Cwd`.
