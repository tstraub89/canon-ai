## Summary

- Code review no longer depends on the foreman spawning Claude sub-agents. canon runs the anchored and cold-Claude lenses itself, in parallel with the cold-Codex or cold-Gemini review, so the same lens path works in every provider mode.
- Each lens return is checked against its charter format. An invalid return is retried once; a lens that still fails parks `code_review` before the foreman runs, and the message names the lens.
- The foreman is now synthesis-only. The lens charters moved into bundled prompt templates, and the two `.claude/agents/code-review-*.md` files were retired.
- A code-review bookkeeping retry no longer starts a fresh session when the reviewer session cannot be resumed. It stops with a re-run message instead.
- Lens and foreman prompts are capped below the single-argument limit. Oversized evidence is passed by file path, not truncated.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

- Judgment calls the spec did not confirm explicitly:
- Lenses run concurrently, and a usage-limit error takes priority over other failures. I chose this over running them one at a time to cut wall-clock time.
- I kept three lenses for `mixed` and `gemini` and two for `claude`. Collapsing to two everywhere would be a separate change.
- A malformed lens return gets one retry, then parks without calling the foreman, rather than handing the foreman a missing lens.
- The lens headless block is new and read-only. I kept the sub-agent metrics helper because other phases still use it.
- The per-invocation Claude budget applies to each lens and to the foreman separately.
- Lens outputs are saved as `review-anchored.md` and `review-cold-claude.md` in each task directory, so the foreman can read them by path when they are too large to inline.
- When every lens output is oversized, the foreman reads all of them by path. I did not split the largest ones out alone.
- The anchored lens reads `spec.md`, `handoff.md`, and the prior `review.md` by path rather than inlining them.
- The bundle stranding that a partly finished foreman can cause is out of scope. It is a follow-up.
- Round records keep their append-per-attempt numbering. Only lens parks skip the writes.
- Changed canon docs stay in the cold-Claude diff, and the lens may review their hunks. It may not read canon docs or task artifacts for background.
- On a resume miss, the bookkeeping retry stops rather than falling back to a fresh session. A re-run starts a fresh review round.
- The `--force` note for delicate full-send tasks is stated in the stop message and in the recovery skill. I left the shared park message alone.
- The anchored compliance check requires an AC table with at least one data row and a gaps section on both Stage 1 outcomes, and at least one listed gap on a Stage 1 fail. Section markers alone would not give the foreman any AC coverage.
- Known gap: the lenses run with permissions skipped under `--interactive`. Read-only status depends on the prompt, not on tool restrictions.
