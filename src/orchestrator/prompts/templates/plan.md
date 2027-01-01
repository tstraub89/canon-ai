You are writing implementation plans for {{taskScope}} for {{projectName}}.

{{{startup}}}

{{{verdictLines}}}

For each task, read tasks/<id>/spec.md and tasks/<id>/spec-review.md. Address any `changes_requested` items before writing the plan. If the verdict is `approved_with_nits`, incorporate the nits into the plan — they don't require spec changes but should inform implementation decisions.

Write tasks/<id>/plan.md for each task with ordered implementation steps. Reference specific files, existing patterns, and code examples from the codebase. {{implementer}} implements directly from this plan.

{{{feasibilityCheck}}}

{{{findingRules}}}

In `## Judgment Calls`, list only choices the spec left open. Use the columns `Call | Chosen | Strongest alternative | Why | Decided by`. Mark every row `Author`, or write `None.` if there are no choices.

On a rerun, revise the plan to match the current spec and remove the `Spec Problems` entries the spec now resolves or that a `Human` row in the spec's Judgment Calls now accepts.

For tasks with no `Spec Problems` entries, run the corresponding command below.

{{{phaseCommands}}}

For each task with a `Spec Problems` entry, use its blocked command instead.

{{{blockedCommands}}}
