# .canon/

Files in this directory are managed by canon, except config.json (see below). **Do not edit the managed files directly.**

`canon upgrade` overwrites managed files here to keep them in sync with the installed
version of canon-ai. Any edits will be lost on the next upgrade.

## Customizing task templates

To override a task template for this project, copy it to `tasks/_templates/`:

```bash
cp .canon/templates/spec.md tasks/_templates/spec.md
```

`canon task new` checks `tasks/_templates/` first and falls back to
`.canon/templates/`. Files in `tasks/_templates/` are never touched by
`canon upgrade`.

After running `canon upgrade`, the command automatically flags any task-template
overrides that differ from a canon template changed by that upgrade. Those
override files are not updated automatically; review the delta and fold any
structural changes into your customization:

```bash
diff .canon/templates/spec.md tasks/_templates/spec.md
```

## Project-specific validation checks during `implement`

Real checks should live in project scripts such as `package.json` commands (or
the local equivalent), not in canon-side policy modules.
In mixed mode, headless Codex runs, fresh or resumed, use the workspace-write sandbox
(writes confined to the worktree and temp directories; network off unless your Codex config enables it)
— appropriate for the checks an `implement` phase typically runs (lint,
type-check, unit tests, build). In `claude` mode these checks run in Claude
sessions without that sandbox. On Linux, network off also blocks Unix-domain
sockets, so Node subprocess piped output and tools such as the `tsx` CLI fail
with `EPERM`. Set `network_access = true` under `[sandbox_workspace_write]` in
`~/.codex/config.toml` to fix this; that also enables network access. The
`codex exec review` cold-review lens has no sandbox override and follows your
own Codex sandbox settings.

## Gemini runs

In `gemini` mode, Claude Code authors, plans, reviews code and runs QA. Gemini via the Antigravity CLI (`agy`) reviews specs, implements and supplies the cold code-review lens. Headless runs pin the model and pass `--dangerously-skip-permissions` and `--mode accept-edits`. There is no enforced sandbox. The cold lens is read-only by prompt only. Every other saved agy setting (sandbox, agent, MCP servers, plugins and deny rules) remains yours. Keep canon, git and the project's test commands allowed.

Interactive agy requires a terminal on stdin and stdout and uses your saved permission and mode. Check the model agy shows because it can fall back to another model. Doctor checks the model catalog. Sign in once in an interactive `agy` session. Gemini code-review diff ranges end at the reviewed head SHA.

## Project config (config.json)

config.json in this directory is adopter-owned. `canon init` does not create it,
and `canon upgrade` never creates, changes, or refuses on it. The docs_freshness
field configures QA's protected docs, path mappings, and flag-only docs; see
"Configuring docs freshness" in the canon-ai README for the full behavior. The
optional `ship.merge_method` field selects `squash`, `rebase`, or `merge` for
`--ship` (default `squash`). Before changing local state, `--ship` checks the
configured method against the repository's allowed methods when an open PR exists.
The optional `codex` section sets `models.mini`/`models.full` and per-size
`implement_effort`; only the main checkout's copy is read, at startup and each
Codex resolution. Plain `--ship` and Gemini runs skip it. See "Codex settings" in
`docs/pipeline-orchestrator.md` for precedence and validation.

Gemini validates the optional `agy` section in the main checkout. Defaults are `gemini-helium` (light) and `gemini-4-neon` (strong). Nonblank `AGY_MODEL_LIGHT` and `AGY_MODEL_STRONG` override `agy.models.light` and `agy.models.strong`. Use `gemini-` families. Canon appends the effort.

The optional `code_review.test_findings` setting accepts `"block"` (default) or
`"carry"`. Carry applies only when no task in the run is delicate; one delicate
bundle member keeps the whole bundle strict. The main checkout's copy is read at
startup and each code review round in all providers; task worktree copies have
no effect. Plain `--ship` skips it. Failed or skipped required checks, uncertain
or incorrect product behavior, missing required red-first evidence, existing
tests weakened without spec authorization, contradicted Restatement sweep or
Sibling parity rows, test-only deliverables and out-of-scope edits still block. See
the canon-ai README's **Configuring code review test findings** section for the full rules. Malformed
main-checkout config JSON stops startup in every provider.

```json
{
  "docs_freshness": {
    "protected": ["docs/architecture.md", "docs/codebase-map.md"],
    "paths": { "api/**": ["docs/api-contract.md"], "**": ["docs/ROADMAP.md"] },
    "flag_only": ["AGENTS.md"]
  },
  "ship": { "merge_method": "rebase" },
  "codex": { "implement_effort": { "S": "medium" } },
  "agy": { "models": { "strong": "gemini-helium" } },
  "code_review": { "test_findings": "block" }
}
```
