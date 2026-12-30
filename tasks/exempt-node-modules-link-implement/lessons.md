### List every bundled prompt and snapshot that restates a changed contract in Affected Files

*(2026-12-30, source: exempt-node-modules-link-implement)*

When a spec changes what a handoff row may contain, the Affected Files table must name each place that tells implementers how to build that row: the bundled reroute prompt, its golden snapshot, and the operator docs that restate it. Here they were left out, so the prompt kept telling implementers to list every dirty path after the new abort made that advice a hard stop. Code review found it in round 2, and the implementer could not fix it because those files were outside the spec's file list. Before finalizing Affected Files, grep the prompt templates and `tests/*.golden.json` for the contract's wording (for example "Changes table" or "git status --porcelain") and add every hit that the change makes stale.
