# Notes

Raw observations from any phase. Prefix with phase name. Distilled into the task’s `lessons.md` fragment during QA; `--ship` folds it into `docs/lessons-learned.md`.

<!-- Append below this line -->

[plan] Plan written. Spec approved with no nits; no contradictions found against the code (three `'pull'` argvs at main.ts:1937, main.ts:2368, task/index.ts:1359 confirmed).
[plan] The task folder already holds handoff.md, review.md, done.md, pr-body.md and metrics.md from before this phase while status is `plan`; I left them untouched and wrote only plan.md. Implement should overwrite handoff.md as usual.
[plan] AC-3/AC-4 fixture details (which local commit the open-PR divergence gate accepts with --allow-divergent-base; which tracked task-folder file survives the fast-forward) are specified from reading helpers, not run. Implement must confirm them empirically and fall back as the plan says.
- [plan] Reroute round 1: chose A-2 mechanism (b) stop-before-teardown on the mergedLive retry; (a) would need rebuilding carry state the retry lacks. R4 (ignored differing file warns) must stay green or be updated deliberately.
