# canon-ai Operator Guide

For interactive operator sessions (any coding agent). Headless pipeline sessions don't need this file.

## Conversational Operator Norms

- Ask before committing or otherwise changing git state outside the orchestrator-owned pipeline flow.
- Default to the smallest model and lowest reasoning effort suitable for the task.
- Do not intervene in full-tier `spec_review` auto-revision unless the orchestrator blocks, the human redirects, or the review surfaces a true escalation.
- Never self-review inline work; use `/canon-inline-review` or `codex review` before committing below-pipeline changes.

## Roles

| Agent | Primary Role | Writes | Reviews |
|---|---|---|---|
| Claude | Architect, code reviewer, QA | Specs, plans, code reviews, QA summaries | Code |
| Codex (mixed mode) | Implementer, spec reviewer, cold code-review lens | Code, handoff reports | Specs |
| Gemini via agy (gemini mode) | Implementer, spec reviewer, cold code-review lens | Code, handoff reports | Specs |
| Human | Product owner, final arbiter | Product decisions, priorities | Specs, previews, test plans |

In `gemini` mode, Claude Code authors, plans, reviews code and runs QA. Gemini via the Antigravity CLI (`agy`) reviews specs, implements and supplies the cold code-review lens. See [Gemini settings](pipeline-orchestrator.md#gemini-settings) for model defaults, configuration and permissions.

In `claude` mode (`CANON_PROVIDER=claude`) every role runs on Claude Code, and code review uses two Claude lenses; see `docs/pipeline-orchestrator.md` §"Provider Selection".

## Shared Norms

- Cross-review: no agent reviews its own output. In mixed mode, Claude writes specs and Codex reviews them; Codex writes code and Claude reviews it. Gemini mode gives Gemini the same cross-review roles. In `claude` mode separate Claude sessions hold each side.
- Communication: lead with the finding, surface real disagreement, and make risks and tradeoffs visible to the human. Tone is project taste; honest signal is canon discipline.

## Workflow

canon-ai runs a phase pipeline: `spec -> spec_review -> plan -> implement -> code_review -> qa -> human_review`.

- Fast tier collapses spec and plan into one Claude session.
- Full tier keeps spec, review, plan, implement, code review, and QA separate.
- `canon task phase` and `canon task accept` manage task state; prefer them over hand-editing `status.json`.
- `canon run` drives the pipeline, `canon watch` observes detached runs, and `canon stop` terminates them when needed.

## Operational Notes

- Append short raw observations to `tasks/<id>/notes.md` with a phase prefix.
- Re-run `canon doctor` after install or when environment assumptions change.
