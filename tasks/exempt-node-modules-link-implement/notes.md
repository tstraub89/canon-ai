# Notes

Raw observations from any phase. Prefix with phase name. Distilled into the task’s `lessons.md` fragment during QA; `--ship` folds it into `docs/lessons-learned.md`.

<!-- Append below this line -->

- [spec_review] Implement accept checks artifact ownership on the resolved symlink target. A root `node_modules` link pointing into `tasks/<id>/` can therefore bypass the accept guard even when the shared link probe rejects it.
- [spec] Revision 2 resolves the review's two blockers: auto-commit aborts on a handoff row naming canon's link and leaves the link out of directory-row adds; accept judges `node_modules` entries by their own path, with the task-folder rule taking precedence. Follow-up candidate (out of scope): accept still follows leaf symlinks at other paths, so any untracked symlink whose target is inside `tasks/<id>/` is treated as a task artifact.
- [spec_review] Directory entries match descendants in the spec's Affected Files. A directory-only handoff row fails exact-path staging and diff coverage even after removing the verified link from the candidate set.
- [spec] Revision 3 resolves round 2's blockers: dropped the directory-row auto-commit behavior (handoff rows are exact file paths; directory rows are a Non-Goal) and replaced that AC-10 case with a file-row regression pin; reframed the link rule as a pure remover so each check keeps its own classifier, including the revision check's `tasks/` rule (new Judgment Call and AC-4 pin).
- [spec_review] Accept's current porcelain parser classifies a rename using only the destination. The implement change gate reads both names. A staged `node_modules` rename into the task folder needs both names when applying accept's new own-path rule.
- [spec] Human trim after round 3: dropped accept's own-path rule for `node_modules` entries (added in revision 2) and its AC-6 and AC-11 cases. Accept keeps its existing symlink resolution (Non-Goal, follow-up). The listed-link abort (AC-10) stays, approved by the human.
- [plan] Feasibility check found no spec contradictions. Choices made in the plan: the shared filter withoutCanonNodeModulesLinks() lives in worktree.ts next to the moved rule; isExemptNodeModulesEntry is not re-exported from main.ts (AC-7); new unit tests reuse makeWorkspaceNodeModulesGateFixture (workspace packages/a), and the full-run gate tests build packages/x via a new makeImplementGateFixture option. AC-6 gate variants are created inside the session script, because implement-entry worktree setup aborts on a wrong-target root symlink.
