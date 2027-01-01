# Notes

Raw observations from any phase. Prefix with phase name. Distilled into the task’s `lessons.md` fragment during QA; `--ship` folds it into `docs/lessons-learned.md`.

<!-- Append below this line -->

- [plan] No spec contradiction found. Probes on current code confirmed the Problem section's traced claims: a planner-set `blocked` with a filled plan ends at plan `done`, and with a template plan ends at `pending`.
- [plan] `checkRerouteEvidence` doesn't recognize a round heading in a CRLF `plan.md`, so the plan gate refuses it today. Existing behavior, out of scope here.
- [plan] `tests/run-task-safety-routing.test.ts` already runs for about 58 s in this container, so the plan batches the new routing cases into one subprocess.
