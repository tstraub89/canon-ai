# Notes

Raw observations from any phase. Prefix with phase name. Distilled into the task’s `lessons.md` fragment during QA; `--ship` folds it into `docs/lessons-learned.md`.

<!-- Append below this line -->
- spec (revision 1): spec_review round 1 flagged AC-9's "either file mentions canon" pass rule as suppressing the standalone-CLAUDE.md recommendation. Rewrote the check to judge the files each agent loads; with a standalone CLAUDE.md only a CLAUDE.md mention passes (new warn for AGENTS.md-only mentions). Recorded as an Author judgment call; requiring both files to mention canon was rejected to avoid new noise for Claude-only adopters.
- [plan] `canon-prune` still dispatches "one read-only `Agent` per doc group"; the spec neutralizes subagent wording only for canon-spec-review, canon-spec and canon-init, and AC-2 doesn't ban `Agent`. Left unchanged; follow-up candidate.
- [plan] `docs/pipeline-orchestrator.md:5` (CANON_OWNED) still names `.claude/skills/canon-pipeline/SKILL.md` as the skill location; Docs Impact assigns it to QA, so the implementer leaves it.
- [plan] Added a `[mirror] regenerated …` stderr notice in sync `--apply`/`--stage` so a direct edit to a generated `.claude/skills/canon-*` file isn't silently overwritten by the pre-commit hook (in-scope file, not spec-mandated).
- [implement] The sync planner must derive both `.claude/skills/` and `templates/.claude/skills/` from `.agents/skills/` content in the same plan; reading the existing Claude mirror would leave the template one pass behind.
