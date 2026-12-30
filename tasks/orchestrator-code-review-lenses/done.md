# Completion Summary: orchestrator-code-review-lenses — Run code-review lenses from the orchestrator instead of Claude sub-agents

> For the human. This is what you need to know.

## What Changed

One paragraph, plain English. No code jargon.

## Files Changed

- `<path>` — brief note
- ...

## How to Test

1. ...
2. ...
3. Expected: ...

## Test Results

| Check | Result |
|---|---|
| Lint | Pass |
| Type-check | Pass |
| Unit tests | Pass |
| E2E tests | Pass / Skipped |
| Build | Pass |

## Human Verification Required

List any unresolved `human_pending` validation checks from handoff.md. If none remain, write "None." If the human intentionally defers a pending check, add an unbulleted line that begins exactly with `Acknowledged:` and states the rationale, such as `Acknowledged: <check> deferred until after merge because …`. Leave it out unless the human defers a check: the line itself is the waiver.

- (none / `Check name` — why it requires human verification)

## Proposed Changelog

Apply the project's changelog scope (`docs/decisions.md` §"Versioning and release policy") and the "would a user notice" test. If nothing qualifies, write: no user-facing change — omit from changelog.

- (proposed bullet(s), in the changelog's voice)

## Judgment Calls to Confirm

List every row in the spec's *Judgment Calls* section whose Decided by value is `Author`: the call, the chosen option, and the strongest alternative. These are calls the human did not explicitly make. If there are no `Author` rows, or the spec has no such section, write "None."

- (call — chosen option; alternative: …)

## Decisions Made

Any choices that were made during implementation that you should be aware of.

## Open Questions

Decisions that still need your input. Work recommended for later goes in the next section, not here.

## Follow-ups

Work that should happen after this task ships. One row per item, or write `None.` alone in place of the table. Write a literal pipe inside a cell as `\|`.

- Category: `correctness`, `risk`, `spec-gap`, `nit`, `scope`, or `observation`.
- Tracked: `untracked` (not yet decided), `dropped` (decided not to do), `post-ship` (written on base after the merge as a backlog entry or doc fix), or a reference: an `http://` or `https://` URL, a Markdown link of the form `[label](destination)` with no title and no spaces or parentheses in the destination (otherwise use a bare URL, percent-encoding any spaces), a bare issue number such as `#42`, or another canon task as `task:<id>`. Any other text counts as `untracked`; a bare task id is not a reference.

| Category | Follow-up | Tracked |
|---|---|---|
| (category) | (what remains and why it matters) | untracked |

## Quality Log

QA fills these five cells; the pipeline's QA prompt defines each one.

- Spec verdict:
- Human reroute?:
- Dropped ACs:
- Validation gaps:
- Notes:

## Root Cause

One line per blocking review finding, reroute, or dropped AC: `- <class>: <one-line cause>`, where class is `context-missing`, `context-conflicting`, `spec-gap`, `plan-error`, `execution`, or `unrequested-change`. If there were none, write "None."
