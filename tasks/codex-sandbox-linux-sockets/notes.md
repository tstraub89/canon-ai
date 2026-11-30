# Notes

Raw observations from any phase. Prefix with phase name. Distilled into the task’s `lessons.md` fragment during QA; `--ship` folds it into `docs/lessons-learned.md`.

<!-- Append below this line -->

[plan] No spec gaps found. Parser returns a boolean (true only for literal `true`); spec left the return type open. Sync-templates test loader passed by absolute file URL per spec note.
[implement] Doctor renders warning rows with `!`, while the warning detail itself carries the actionable sandbox explanation. The current execution environment allowed Node subprocess output; the documented EPERM sandbox failure was not reproduced here.
[implement-reroute] The sandbox setting parser previously credited TOML multiline-string contents as active configuration; its new string-state scan ignores quoted lines and resumes parsing after a closing delimiter.
[plan] reroute round 1: feasibility check clean; no spec contradictions. Prior review has no unresolved blocking findings (nits only).
