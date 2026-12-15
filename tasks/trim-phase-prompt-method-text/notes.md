# Notes

Raw observations from any phase. Prefix with phase name. Distilled into the task’s `lessons.md` fragment during QA; `--ship` folds it into `docs/lessons-learned.md`.

<!-- Append below this line -->
[plan] The task dir already holds stale done.md, handoff.md, review.md, pr-body.md, metrics.md (untracked, from an earlier run) while the phase is plan. Left untouched; implement should overwrite handoff.md rather than trust it.
[plan] No spec contradiction found. Interpretation: in qa.md the Code is Canonical fold may be reworded as one sentence (spec only requires the literal phrase, first line of the Docs freshness bullet, editable branch). In codebase-map.md l.102, Code-is-Canonical is dropped from the inline list as well since it is no longer a standalone block (AC-14 only mandates dropping Handoff Validation, Release Rules, Commit Ownership).
[plan] Implement step 1.4 must match the committed-diff block's wording for the "applicable" predicate; read it in src/orchestrator/prompts/index.ts before wording.
