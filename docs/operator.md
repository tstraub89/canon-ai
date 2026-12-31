# canon-ai Operator Guide

For interactive operator sessions (any coding agent). Headless pipeline sessions don't need this file.

## Conversational Operator Norms

- Ask before committing or otherwise changing git state outside the orchestrator-owned pipeline flow.
- Default to the smallest model and lowest reasoning effort suitable for the task.
- Do not intervene in full-tier `spec_review` auto-revision unless the orchestrator blocks, the human redirects, or the review surfaces a true escalation.
- Never self-review inline work; use `/canon-inline-review` or `codex exec review` (or another fresh-context session when Codex is unavailable) before committing below-pipeline changes.

## Roles

| Agent | Primary Role | Writes | Reviews |
|---|---|---|---|
| Configured author | Architect and planner | Specs and plans | — (code review belongs to Configured reviewer) |
| Configured spec reviewer | Independent spec review | Spec review findings and verdict | Specs |
| Configured implementer | Implementation | Code and handoffs | — (spec review belongs to Configured spec reviewer) |
| Configured reviewer | Anchored review and synthesis | Code review findings and verdict | Implementation |
| Configured QA | Completion and human test plan | QA summaries | Implementation |
| Human | Product owner and final arbiter | Product decisions and priorities | Specs, previews and test plans |

`mixed` uses Claude and Codex. `gemini` uses Claude and Gemini. `claude`, `codex` and `agy` use one backend. `agy-codex` uses Gemini for author, reviewer and QA, with Codex for spec review, implementation and the cold lens. The main checkout's `.canon/config.json` `roles` section can override any role, including `cold_reviewers` and `spec_reviewers`. [Provider Selection](pipeline-orchestrator.md#provider-selection)

## Shared Norms

- **Cross-review.** Each review boundary uses independent sessions. Configured cold lenses review without spec context.
- Communication: lead with the finding, surface real disagreement, and make risks and tradeoffs visible to the human. Tone is project taste; honest signal is canon discipline.

## Workflow

canon-ai runs a phase pipeline: `spec -> spec_review -> plan -> implement -> code_review -> qa -> human_review`.

- Fast tier collapses spec and plan into one author session.
- Full tier keeps spec, review, plan, implement, code review, and QA separate.
- `canon task phase` and `canon task accept` manage task state; prefer them over hand-editing `status.json`.
- `canon run` drives the pipeline, `canon watch` observes detached runs, and `canon stop` terminates them when needed.

## Operational Notes

- Append short raw observations to `tasks/<id>/notes.md` with a phase prefix.
- Re-run `canon doctor` after install or when environment assumptions change.
