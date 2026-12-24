### Trim-based git parsing drops the first porcelain line's leading space

*(date 2026-12-24, source: block-no-change-implement)*

The shared `git()` helper in `src/task/index.ts` calls `.trim()` on all of stdout. In `git status --porcelain=v1` the first line starts with a space when its first entry is an unstaged edit (` M path`), so trimming removes it and a fixed-offset slice such as `parsePorcelainPath` reads three characters too far (` M tasks/<id>/status.json` becomes `asks/<id>/status.json`). The failure shows up only when the first entry is an unstaged tracked file, which is why the unit fixtures missed it. Before parsing porcelain, read the raw output without trimming, and add a fixture whose first line is an unstaged tracked edit.

### Read the task's status and manifest after branch setup, not before

*(date 2026-12-24, source: block-no-change-implement)*

When a `worktree: false` task is started, `ensureBranch` can switch the main checkout to a task branch whose `status.json` and spec differ from the starting branch's. Reading pass kind, exemptions, or the manifest before that switch decides the phase with the wrong checkout's data, and a manifest that is valid on the starting branch can hide a missing one on the task branch. Take one snapshot after branch setup and derive every decision from it. Add a fixture in which the two copies differ.
