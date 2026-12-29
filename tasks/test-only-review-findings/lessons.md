### Regenerated goldens pin whatever state the fixture builds, so check the state before you trust the golden

*(2026-12-29, source: test-only-review-findings)*

A carry round-3 golden was built from a fixture with one completed iteration, so it rendered "This is Round 2" and the stored golden looked right. The round-3 retention rule it was meant to pin was never in the render, and removing that rule still passed every test. Code review caught it only because the anchored lens made a scratch edit. Prevention: when a golden is named for a state (round N, a mode, a flag), assert the distinguishing text in the rendered output, such as the round heading or the rule under test, not only the golden bytes. Then remove the rule once in a scratch clone and confirm a test fails. Canonical example: `promptCodeReview_carry_round3` in `tests/run-task-prompts.test.ts`, built from `codeReviewRoundNState`.
