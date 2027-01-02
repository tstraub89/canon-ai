# Notes

Raw observations from any phase. Prefix with phase name. Distilled into the task’s `lessons.md` fragment during QA; `--ship` folds it into `docs/lessons-learned.md`.

<!-- Append below this line -->

- [plan] No spec contradiction found. Probes on current code confirmed the Problem section's traced claims: a planner-set `blocked` with a filled plan ends at plan `done`, and with a template plan ends at `pending`.
- [plan] `checkRerouteEvidence` doesn't recognize a round heading in a CRLF `plan.md`, so the plan gate refuses it today. Existing behavior, out of scope here.
- [plan] `tests/run-task-safety-routing.test.ts` already runs for about 58 s in this container, so the plan batches the new routing cases into one subprocess.
- [implement] The old reroute section scan could switch fence state on a shorter inner fence or treat a comment opener inside code as a live comment. The shared heading scan now matches the fence delimiter before reading headings for either the phase gate or the plan stop.
- [implement-revision] The shared Markdown scan can pass plan-stop tests while changing the raw slice that reroute evidence uses. Test mixed-line-ending fences and agent-written nested examples through the existing reroute gate as well as the plan-stop detector.
- [implement-revision] Task creation substitutes the template sentinels before writing artifacts. A raw-template fixture can pass while an untouched task scaffold advances. Render the scaffold with both the ID and title when testing pristine artifact checks.
- [implement-revision] A task's XS eligibility and its run's tier differ in a mixed-size bundle. The fast-tier spec-review shortcut and separate planning both reach plan completion checks. Cover both the all-XS advance and mixed-tier stop when changing those checks.
