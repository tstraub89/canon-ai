### When a rule's canonical home moves, re-point every index row that names the old file

*(date 2026-12-15, source: trim-phase-prompt-method-text)*

This task moved the Lint & Type Safety rule's canonical home into the `docs/patterns.md` section and cut the implement prompt's copy. It updated the section text and the restatements it could see, but left the Trigger Table row keyed to `implement.md`, so an index lookup for `any` still points at a prompt that no longer carries the rule. The cold review flagged it as P2 and the foreman dismissed it, because the row's key file also drives pitfall injection and a test pins it. The dismissal is defensible, but it leaves a stale pointer. Prevention: when a rule's home moves, grep the trigger and index tables for the old file name, not just the section text. Then either re-point the row or record in the spec's Judgment Calls why it stays. Canonical example: the Lint / TS suppression / `any` row in the Trigger Table of `docs/patterns.md`.
