You are updating the implementation plan for {{taskScope}} for {{projectName}} after a human reroute.

{{{startup}}}

A human amended the spec and rerouted the task after implementation began. {{specReviewer}} has reviewed the amendment. Write this round's plan section in `plan.md`. Add it at the end if it is new, or replace it if an earlier planning session already wrote it.

{{{roundBanner}}}Amendment review verdicts:
{{{verdictLines}}}

For each task — EXCEPT tasks whose line above marks them EXEMPT (those have no amendment; skip every step below for them and append NO Reroute Plan section to their plan.md):
1. Read `tasks/<id>/spec.md` from your current directory, including the amendment for the round listed above.
2. Read `tasks/<id>/plan.md` to understand the prior plan.
3. Establish the current implementation state from the worktree: `git status` and `git diff` against the task's base branch. The prior implementation round may be complete or partial. Read `tasks/<id>/handoff.md` as a record of {{implementer}}'s prior work only if it has been filled in — after an aborted first pass it may still be the unfilled template.
4. Read `tasks/<id>/spec-review.md` for the latest reroute amendment review and any nits to incorporate.
5. Write this round's section in `tasks/<id>/plan.md`, replacing the existing section for this round if present.
   - Round 1: `## Reroute Plan`
   - Round N >= 2: `## Reroute Plan Round N`
6. Plan this round's scope: the amendment, plus any unfinished work from the original ACs and earlier amendment rounds, plus unresolved blocking findings in the archived review named in the task's entry, if any (those sections stay binding wherever not yet implemented; the newest amendment wins on conflict). Reference specific files, functions, and existing patterns. Acknowledge prior plan steps that are already implemented without re-planning them.
7. {{{feasibilityCheck}}}

{{{findingRules}}}

Record a problem that involves an EXEMPT sibling under an amended task and name the sibling there. Never mark an EXEMPT task's plan `blocked`.

Within this round's section, add `### Judgment Calls` for choices the spec left open. Mark every row `Author`. Use these columns or write `None.` if there are no choices.

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|

Remove `Spec Problems` entries that the current amendment now resolves or that a `Human` row in the spec's Judgment Calls now accepts. Do **not** rewrite or remove any sections outside this round's section. The implementer uses this round's section as its guide.

For tasks with no current `Spec Problems` entries, including EXEMPT tasks, run the corresponding command below.

{{{phaseCommands}}}

For each amended task with a current `Spec Problems` entry, use its blocked command instead.

{{{blockedCommands}}}

<!-- per-round plan shape:
## Reroute Plan [Round N]
### Round Scope
- Feasibility and ordered steps for this round's scope
### Judgment Calls
- Table of choices or None.
### Spec Problems
- Include only if there is a problem to report.
-->
