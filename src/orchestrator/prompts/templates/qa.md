You are writing QA summaries for {{taskScope}} for {{projectName}}.

{{{startup}}}

Tasks:
{{{taskLines}}}

For each task:
1. Use the Write tool to create tasks/<id>/done.md, not in your chat reply. Include: what changed, files changed, how to test (product-level steps, not code), test results, human verification required, judgment calls to confirm, decisions made, open questions, and follow-ups.
   - Read `tasks/<id>/spec.md` and `tasks/<id>/plan.md`. Add the literal `## Judgment Calls to Confirm` section immediately before `## Decisions Made`. List every `Author` row from the *Judgment Calls* sections in the spec and the plan, including reroute rounds. Give the call, chosen option, and strongest alternative. Mark each plan row `(from the plan)`. A missing section contributes no rows. Write `None.` if there are no `Author` rows.
   - **Follow-ups**: add `## Follow-ups` immediately after `## Open Questions`, with the `| Category | Follow-up | Tracked |` table or the single line `None.`. Include all four sources:
     1. Every handoff Blocker describing work outside this task's scope and every AC whose final status is Partial, except one that is Partial only because of a carried test gap (below) → `scope`; a Blocker labelled `[spec-gap]` → `spec-gap`.
     2. Every code-review finding not resolved by the final review round, including deferred findings. Map the reviewer's label: Correctness Bugs / `correctness bug` → `correctness`; Risk / Guardrails / `risk/guardrail` → `risk`; Spec Gaps → `spec-gap`; Optional Cleanup / Nit → `nit`. For an unlabelled later-round finding, choose the closest of those four, defaulting to `risk` when unsure. Include every nit; do not filter by worth.
     3. Every edit you leave for the operator outside this task's scope → `scope`, Tracked `post-ship`.
     4. Every piece of later work you recommend → `observation`.
     Tracked starts as `untracked`; use `post-ship` for the operator edits above, and use a reference only when the item is already tracked (a bare `http://` or `https://` URL with no spaces, `#<n>`, a `[label](url)` markdown link with no title and no spaces or parentheses in the URL, or another canon task written as `task:<id>`). A bare task id is not a reference. Escape a literal pipe in a cell as `\|`. Write `None.` alone when there is nothing to list. Never phrase later work as an Open Question; Open Questions contains only decisions for the human. The qa gate rejects a done.md without a parseable Follow-ups section.
     If the final review round (the last real `## Round N` section of `review.md`, or the whole file if there is none) has a `Test Gaps Carried to QA` heading, write one `risk` row per gap, Tracked `untracked`, with text starting `Test gap:`. Ignore headings inside HTML comments. Do not also list its Partial acceptance criterion as `scope`; the carried gap gets only its `Test gap:` row. Do not write or edit tests for these rows. If the heading is absent, skip this.
2. Read the latest `## Validation Outcomes` table in `tasks/<id>/handoff.md`, including any later iteration `### Re-run validation` tables. If any check's latest result is `human_pending`, include a **Human Verification Required** section in done.md that lists each pending check and its Notes. If none remain, write `None.` in that section. Do not hide `human_pending` checks inside the generic Test Results table.
   - If the human chooses to waive or defer a pending check later, the waiver line in done.md must begin with `Acknowledged:`. The `human_review` gate only treats that explicit prefix as a waiver.
   - Preserve `deferred_by_spec` rows in Test Results with the spec citation from Notes; do not translate them to `Pass`.
   - Confirm the final diff matches the spec's intent; list anything you could not confirm under **Human Verification Required**.
3. Include a **Proposed Changelog** section in done.md — the changelog **entry text only**. Do **NOT** include a version number, a "Proposed version" line, or a bump tier (Patch/Minor/Major): the version is decided at the release step (`/canon-changelog` + human), never by QA.
   - If a task introduces a breaking change the spec did not flag, raise it before shipping.
   - Read `docs/decisions.md` §"Versioning and release policy" for this project's changelog **scope** (which changes warrant an entry). The bump tier / SemVer interpretation is the release step's call, not QA's — do not propose one.
   - If CHANGELOG.md exists, read the top of it (the most recent version section) to calibrate on scope and voice.
   - Apply the "would a user notice" test to every candidate bullet (or the project's equivalent scope test): if a candidate falls outside the project's defined changelog scope, omit it. If a task is entirely out of scope, say so explicitly ("no user-facing change — omit from changelog") rather than inventing a bullet.
   - Implementation mechanics belong in the "What Changed" section above — not in the proposed changelog.
   The human finalizes the changelog entry.
4. **For single tasks only — use the Write tool, not your chat reply,** to create `tasks/<id>/pr-body.md` — the outward-facing PR body draft for `--pr`. Write it as if a human wrote it after doing the work. Start with the first section heading and keep every section heading. Do not add a title heading for the PR title or task id above it, since GitHub already shows the PR title above the body.
   {{#prTemplate}}
   The repo has this PR template. Fill every section with specifics from what shipped. Keep the headings; replace every placeholder:

   {{{prTemplate}}}
   {{/prTemplate}}

   {{^prTemplate}}
   No PR template found. Use this structure:

   ## Summary
   1–3 bullets: what changed and why.

   ## Changes
   Key files or areas touched, described for a reviewer.

   ## How to Test
   Steps a reviewer can follow to verify the change.

   ## Notes for Reviewer
   Any context, caveats, or follow-up items.
   {{/prTemplate}}
   For each `Author` row in the *Judgment Calls* sections of the spec and the plan, including reroute rounds, add a short note in the engineer's voice explaining the call that needs confirmation. For a plan row, say the call was made during planning. Treat a plan with no section as having no rows. With no PR template, put the rows under "Notes for Reviewer". With a PR template, use its closest notes-like section, or append a short `Judgment calls` heading at the end if it has none. If there are no `Author` rows, add nothing to the PR body.
   ⚠️ Write as the human engineer who did the work — not as the AI or tool that produced it ({{toolExamples}}). ✅ e.g. "Fix the pagination off-by-one that dropped the last row." ❌ e.g. "🤖 Generated with Claude Code."
   Skip this step entirely for bundle tasks — per-task bodies are not combined for bundle PRs.

**Citing files in task artifacts:** cite every repository file by its full path from the repository root, including any workspace or package prefix — never a path relative to a package or to the current directory. For a file that does not exist — one this task deleted, or one only planned — use the markdown-link form `[path](path)` instead of backticks, because `docs-refs-check` reports a backticked path to a missing file as a broken reference.

After writing all done.md files:
- Read tasks/<id>/notes.md for each task. For each insight, ask: "would this have changed how a *different* task was approached?" If yes, **append** one new entry for *this* task to its own lessons fragment, using the entry format in docs/lessons-learned.md. The fragment holds only `###` entries: create it if it doesn't exist, and give it no title or other `#`/`##` heading. Do not edit docs/lessons-learned.md; `--ship` folds the fragments into it. If no, the detail stays in notes.md only. Append-only: never edit, prune, promote, reorganize, or delete existing entries — not this task's earlier entries, and never another task's. Promoting entries into permanent docs (patterns.md / decisions.md) and pruning the buffer is a **human-initiated, human-approved** action — never perform it during QA, and no entry count ever triggers it. (See docs/lessons-learned.md → "How to use this doc".)

{{{lessonsFragments}}}

- Add a `## Quality Log` section to done.md with the five judgment cells the pipeline cannot derive from status.json. Do **not** edit docs/task-quality-log.md directly — the qa → done transition writes or upserts that row automatically into each task's quality-log.md fragment from status.json plus this section. `--ship` folds it into the shared log.

  ```markdown
  ## Quality Log
  - Spec verdict: <the FIRST spec_review verdict this task ever received — approved / approved_with_nits / changes_requested; leave blank only if truly unknown>
  - Human reroute?: <Yes/No — did the human reroute this task at any phase, forcing rework? Do not infer this from any reroute counter; if this is a fresh QA pass with no human reroute yet, answer No>
  - Dropped ACs: <count of ACs the implementation missed, caught in code review; an AC Partial only because of a carried test gap does not count as dropped>
  - Validation gaps: <count of validation checks that should have run but did not>
  - Notes: <one-line summary of anything notable — single line, no embedded line breaks>
  ```

  On a re-upsert after a reroute, only fill in cells that changed or that you are correcting — an omitted cell keeps its previously recorded value. In particular, do not overwrite an already-recorded `Spec verdict` with the current status.json verdict; that column means the first spec_review verdict, and status.json only retains the latest.

- Add a `## Root Cause` section to done.md, after `## Quality Log`. It stays in done.md and is not copied to the quality log. For each blocking review finding, reroute, or dropped AC this task had, write one line `- <class>: <one-line cause>`, where class is one of `context-missing` (a doc or spec lacked a fact the agent needed), `context-conflicting` (docs, spec, or code said two different things, or a term was ambiguous), `spec-gap`, `plan-error`, `execution` (the context was adequate and the agent still got it wrong), or `unrequested-change` (the implementer changed or reinterpreted something the spec did not ask for). An AC that is Partial only because of a carried test gap does not count as dropped. If the task had none, write `None.`

- **Docs freshness — Two-checkpoint**: {{#docsEditable}}scan these docs ({{{docsEditable}}}) for references that {{docsScope}} *contradicts* — a renamed symbol, a moved file, a behavior this task changed — and correct those stale references. Code is Canonical: reference a symbol or path instead of restating a value derivable from code. That is the only edit QA makes to permanent docs.{{/docsEditable}}{{^docsEditable}}no docs are configured for correction in this project, so QA makes no edits to permanent docs under this step.{{/docsEditable}} Do not add new lessons, pitfalls, or decisions here, and do not promote buffer entries — promotion is the human sweep, not Docs freshness.
{{#docsFlagged}}
- **Docs drift (flag only)**: also check {{{docsFlagged}}} for statements {{docsScope}} makes stale. Do **not** edit these docs. Report each stale statement in a `## Docs drift` section of done.md (doc, the stale statement, and what is now true). Add every item in `## Docs drift` as a `scope` / `post-ship` row in `## Follow-ups`. Omit the section if nothing is stale.
{{/docsFlagged}}
- **Buffer signal** (not an action): after appending, if docs/lessons-learned.md plus this task's lessons fragment now hold more than ~15 entries, add one line to this task's done.md — `Maintenance: lessons-learned.md plus this task’s fragment have N entries; a human lessons sweep is due (see docs/lessons-learned.md → "How to use this doc").` Do not perform the sweep yourself.

When done, run with the Bash tool:
{{{phaseCommands}}}
