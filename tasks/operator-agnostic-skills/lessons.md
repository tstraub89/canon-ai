### A pre-commit hook that regenerates a derived file silently discards hand edits to it

*(date 2026-12-30, source: operator-agnostic-skills)*

When a generated copy of a canonical file is restaged by a pre-commit hook, anyone who edited the copy loses the edit with no message, because the hook overwrites it from the source. This happened here to `.claude/skills/canon-*` while those files were still authoritative. Before changing a file's authority, grep the docs and skills for instructions that tell people to edit the old location, and make the sync step print each overwrite and name the source to edit. The reference is `scripts/sync-canon-templates.mjs`, which now prints a `[mirror] regenerated` notice on `--apply` and `--stage`.
