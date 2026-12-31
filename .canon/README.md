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
Ordinary headless Codex sessions use the workspace-write sandbox
(writes confined to the worktree and temp directories; network off unless your Codex config enables it)
— appropriate for the checks an `implement` phase typically runs (lint,
type-check, unit tests, build). Other backends follow their own permissions. On Linux, network off also blocks Unix-domain
sockets, so Node subprocess piped output and tools such as the `tsx` CLI fail
with `EPERM`. Set `network_access = true` under `[sandbox_workspace_write]` in
`$CODEX_HOME/config.toml` (or `~/.codex/config.toml` when `CODEX_HOME` is unset or empty) to fix this; that also enables network access. Codex lenses use a read-only sandbox, including the `codex exec review` cold lens.

## Provider presets and review lenses

Presets are `mixed` (default), `claude`, `gemini`, `codex`, `agy` and `agy-codex`. The last three default to zero-Claude operation. The optional main-checkout `roles` section overrides `author`, `spec_reviewer`, `implementer`, `reviewer` and `qa` with `claude`, `codex` or `agy`. Use an ordered list of unique backend IDs for `cold_reviewers`. An empty list leaves the anchored lens on the reviewer's backend. Set `roles.spec_reviewers` to an ordered list of unique backend IDs to run parallel spec-review lenses; the `spec_reviewer` synthesizes their evidence into the review. The default empty list keeps a single session. Canon resolves this `RoleConfig` on each run. [Provider Selection](../docs/pipeline-orchestrator.md#provider-selection)

Claude lenses deny `Edit`, `Write` and `NotebookEdit` and use prompt restrictions for Bash. Codex lenses use a read-only sandbox. Gemini lenses use the prompt and your saved settings.

## Gemini runs

Gemini roles use the Antigravity CLI (`agy`). Headless runs pin the model and pass `--dangerously-skip-permissions` and `--mode accept-edits`. There is no enforced sandbox. Gemini lenses rely on the read-only prompt. Every other saved agy setting (sandbox, agent, MCP servers, plugins and deny rules) remains yours. Keep canon, git and the project's test commands allowed.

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
Codex resolution. Startup and doctor check it when Codex holds a role or agy holds none. Plain `--ship` skips it. See "Codex settings" in
`docs/pipeline-orchestrator.md` for precedence and validation.

Canon validates the optional `agy` section in the main checkout when Gemini holds any role. Defaults are `gemini-helium` (light) and `gemini-4-neon` (strong). Nonblank `AGY_MODEL_LIGHT` and `AGY_MODEL_STRONG` override `agy.models.light` and `agy.models.strong`. Use `gemini-` families. Canon appends the effort.

The optional `code_review.test_findings` setting accepts `"block"` (default) or
`"carry"`; delicate runs stay strict. See "Code review settings" in
`docs/pipeline-orchestrator.md`. Malformed main-checkout config JSON stops startup
in every provider.

```json
{
  "docs_freshness": {
    "protected": ["docs/architecture.md", "docs/codebase-map.md"],
    "paths": { "api/**": ["docs/api-contract.md"], "**": ["docs/ROADMAP.md"] },
    "flag_only": ["AGENTS.md"]
  },
  "ship": { "merge_method": "rebase" },
  "roles": { "cold_reviewers": ["codex"] },
  "codex": { "implement_effort": { "S": "medium" } },
  "agy": { "models": { "strong": "gemini-helium" } },
  "code_review": { "test_findings": "block" }
}
```
