# Notes

Raw observations from any phase. Prefix with phase name. Distilled into the task’s `lessons.md` fragment during QA; `--ship` folds it into `docs/lessons-learned.md`.

<!-- Append below this line -->

[plan] Plan check: reportOrCreatePR refresh uses its `cwd` param per spec; createDraftPRForTask uses getActiveCwd(taskIds). They should match; implementer confirms in the integration test fixture and records it in handoff. No spec contradictions found.
