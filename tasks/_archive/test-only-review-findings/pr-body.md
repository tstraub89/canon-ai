## Summary

- Adds an opt-in `code_review.test_findings` setting. With `"carry"`, a code review can approve when the only problems left are test gaps. Each gap is recorded in the review and listed as a QA follow-up, so the task doesn't go back to the implementer for a test-only fix.
- The default stays `"block"`. With carry off, the rendered reviewer prompt is byte-identical to today's, and the eight existing default goldens are unchanged.
- Carry never applies to delicate tasks. It also never lets through a failing or flaky check, a test that could hide a broken feature, a removed or weakened existing test, missing red-first evidence for a bug fix, or a task whose deliverable is only tests.
- The product code still gets its full review. The anchored lens runs Stage 2 even after a Stage 1 gap, and no review is approved unless Stage 2 ran.
- The setting is read from the main checkout before the cold lens starts, so a worktree copy can't loosen the review. An invalid value stops `canon run` at startup. `canon doctor` shows a "Code review config" check in every provider, and each review round prints the mode it used.
- Docs: the setting is documented in the README, the pipeline docs and the canon README. Existing statements that said test problems always block, or that a Stage 1 failure always skips Stage 2, are qualified in place. A new entry in `docs/decisions.md` records the decision and the evidence.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

- A handoff whose Test integrity row claims coverage the tests don't give can be carried rather than blocked. Blocking it would leave the setting with little effect, since that claim usually comes with the weak test. The Restatement sweep and Sibling parity rows still block.
- A test that is removed, skipped or loosened still blocks, unless the spec asked for that change. A silenced test may have been catching a real regression.
- A round with both test gaps and a blocking finding sends everything back together, as it does today. For a bundle, that applies to every task in it.
- The foreman alone classifies test problems. The anchored lens always runs Stage 2 when carry is on, which adds some review work to rounds that go back anyway.
- Carried gaps stay out of scope for a human reroute, and the new review judges the tests again. An amendment can name a gap to make it binding.
- A bundle with one delicate member runs strict as a whole, not task by task.
- The setting is read from the main checkout, like the other config sections, so a worktree can't loosen its own review.
- Carried gaps use the existing `risk` category with a "Test gap:" prefix, not a new category, so the Follow-ups parser and gate don't change.
- Whether a gap is test-only is decided by the reviewer agents, not by a parser. A parser could only check that the words are in `review.md`.
- I didn't mark this task delicate, even though it touches the review verdict. The default prompt is pinned by golden tests, the other shared text does nothing unless carry is on, and the task size already gets a full spec review.
