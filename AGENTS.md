# canon-ai

canon-ai is a TypeScript/Node CLI published as an npm package. It scaffolds a Claude + Codex spec-driven pipeline into other repositories by default, and canon-ai dogfoods that same pipeline on itself. That's why `tasks/`, worktree isolation, and `templates/` mirrors exist.

This is canon-ai's shared project overview. It gives both agents the same starting picture; detailed operating rules arrive just in time through skills, prompt templates, and the docs below.

## Commands

Node 24 or 26 (`engines`), TypeScript, ESM, built with `tsup`; unit tests use the Node native test runner with `tsx`.

```bash
npm run build && npm run type-check && npm run lint && npm test
npm run sync-templates:check   # root canon-managed files vs their templates/ mirrors
npm run docs-refs-check
```

`dist/` is committed and CI fails if it differs from `npm run build`; rebuild and commit `dist/` with any `src/` change. `npm run hooks` installs the pre-commit template sync.

`docs/architecture.md` holds the canonical validation and CI commands; run that section before checks. `canon run <id> --pr` opens a draft PR at `human_review`, or reuses the open one and replaces its body from `CANON_PR_BODY` or a filled-in single-task `pr-body.md`; `canon run <id> --ship` merges the approved PR (or reconciles one merged by hand), then archives the task and cleans up its worktree and branch. Other CLI subcommands: `canon --help`.

## Adopter Scope

Every string in `src/` that reaches an adopter at runtime — CLI output, error and warning text, and agent prompts (including the `.md` templates in `src/orchestrator/prompts/templates/`, which `tsup` bundles into `dist/`) — must make sense in an arbitrary repo. Before naming a path, file, or convention in one, check that an adopter has it:

- **They do:** the docs in `templates/docs/`, `.canon/templates/*`, the rest of `CANON_OWNED`, task artifacts canon creates (`spec.md`, `handoff.md`, `status.json`, …), and adopter-owned files canon expects (`AGENTS.md`, `CLAUDE.md`, `package.json`, `.claude/settings.json`).
- **They do not:** canon-ai's own tree (`src/**`, `scripts/**`, `tests/**`), `templates/` as a literal path, `docs/` files with no `templates/docs/` mirror (`BACKLOG.md`, `release-process.md`), and `CHANGELOG.md` — `canon init` does not scaffold one.

Describe what to change rather than citing a canon-ai file the reader cannot open; write "the canon-ai README" so it can't read as the adopter's own; gate anything optional on its existence ("if the project keeps one"). Watch for predicates inherited from the project canon was extracted from — a doc-read condition like "if the task touches Pro features" is unmeetable in a repo with no such concept. The test is whether an adopter can *read* the string, so source comments are exempt — `tsup` strips them (the `// <path>` module separators left in `dist/` are esbuild's own and are never printed).

## Roles

| Agent | Primary Role | Writes | Reviews |
|---|---|---|---|
| Claude | Architect, code reviewer, QA | Specs, plans, code reviews, QA summaries | Code |
| Codex (mixed mode) | Implementer, spec reviewer, cold code-review lens | Code, handoff reports | Specs |
| Gemini via agy (gemini mode) | Implementer, spec reviewer, cold code-review lens | Code, handoff reports | Specs |
| Human | Product owner, final arbiter | Product decisions, priorities | Specs, previews, test plans |

In `gemini` mode, Claude Code authors, plans, reviews code and runs QA. Gemini via the Antigravity CLI (`agy`) reviews specs, implements and supplies the cold code-review lens. See [Gemini settings](docs/pipeline-orchestrator.md#gemini-settings) for model defaults, configuration and permissions.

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

## Conventions

- Task artifacts live under `tasks/<id>/`; `tasks/<id>/notes.md` is the raw scratchpad and `docs/lessons-learned.md` is the promotion buffer.
- Root canon-managed files are authoritative; `templates/` is a derived mirror. Edit the root copy, then run `npm run sync-templates` and verify with `npm run sync-templates:check`. `AGENTS.md` and `CLAUDE.md` are not part of the managed set; they have no `templates/` mirror and need no sync. Only files in `CANON_OWNED` are mirrors. The other `templates/docs/*.md` files (architecture, codebase-map, decisions, patterns, product-context, lessons-learned and the two logs) are hand-edited adopter scaffolds, independent of the root docs.
- Use worktrees for task isolation when canon creates them.
- The managed set lives in `src/lib/canon-owned.ts` as `CANON_OWNED` and `DELIMITED`; add managed files there, not here.

## Boundaries

- **This repo is public.** Code, tests, fixtures, docs, commit messages, issues, and PR text must not name any private adopter project: no product names, task ids, file paths, or PR numbers from other repositories. Use neutral placeholders (`example-app`, `tasks/example-task/`).
- Never force-push `main`; the pipeline and release flow manage branch state.

## Code Review Rules

- When a diff changes a contract (accepted parser forms, a verdict or phase meaning, a required heading, a CLI flag), find every other place that restates it: skills, `.canon/templates/`, orchestrator prompt templates, `docs/`, and `templates/` mirrors. A restatement that is now stale or contradictory is a P2. Include relational restatements ("same as", "identical to" another size or phase) and operator instructions about where to edit config or settings.
- When a diff adds a gate, exemption, or new routing, trace it through each verdict (`approved`, `approved_with_nits`, `changes_requested`, `needs_re_review`, `spec_gap`, `sanctioned`) and each recovery path (`canon task accept`, `--reroute`, `reset-*`). Flag any path that skips the gate or advertises a recovery that can't succeed.

## Where to Go Deeper

- `docs/codebase-map.md` for file locations and entry points.
- `docs/patterns.md` for implementation pitfalls and load-bearing patterns.
- `docs/pipeline-orchestrator.md` for flags, env vars, reroute, worktrees, PR/ship, and recovery.
- `docs/release-process.md` for branch, versioning, and release-cut mechanics.
- `docs/product-context.md` for user-visible behavior and terminology.
- `docs/decisions.md` for settled rules and architecture decisions.
- `docs/lessons-learned.md` for distilled cross-task memory.
- `docs/task-quality-log.md` for QA trends and task-quality signals.

## Operational Notes

- Append short raw observations to `tasks/<id>/notes.md` with a phase prefix.
- Re-run `canon doctor` after install or when environment assumptions change.
