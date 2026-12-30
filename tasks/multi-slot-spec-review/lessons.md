### Check a size budget against the argument the backend actually launches, including its added prefix

*(2026-12-30, source: multi-slot-spec-review)*

The foreman's byte budget measured the caller-rendered prompt, but Claude's headless `spec_reviewer` path prepends a completion paragraph (about 204 bytes) after rendering. A prompt measured at the limit launched about 200 bytes over it, and only a test near the boundary exposed the drift. Prevention: when a budget or limit is checked before launch, measure the exact argument the backend receives, including any role-dependent prefix it adds, and pin the measurement to the same function the launch uses. Add a test with a prompt that is under budget before the prefix and over it after. Canonical example: the prompt-argument measurement in `src/orchestrator/phases/spec-review.ts` against `claudeBackend.run` in `src/orchestrator/agents/claude.ts`.

---

### A line-structured validator needs its item grammar written into the prompt that produces the text

*(2026-12-30, source: multi-slot-spec-review)*

The lens validator parsed tagged findings and untagged evidence by indentation, but the lens prompt never said what a finding looked like. Four review rounds then found new shapes each time: evidence sub-bullets rejected, a `[blocking]` item beneath a `[nit]` accepted or rejected depending on indentation, and a bundle's task name placed where the parser could not read it. Each fix moved the edge. Prevention: before writing a validator for model output, write the item grammar (one top-level item per finding, tag first, evidence indented, the task id position for bundles) into the prompt, then test the validator on the sub-bullet, nested-tag and bundle forms. Also make a section-level check classify every item, not just one, since `some()` over tags let a single tagged item validate an approval that also held a blocking item. Canonical example: `isValidSpecReviewLensReturn` in `src/orchestrator/phases/spec-review.ts` and the format section of `src/orchestrator/prompts/templates/spec-review-lens.md`.

---

### Build a read-only prompt from a template flag, not by cutting a rendered prompt body

*(2026-12-30, source: multi-slot-spec-review)*

The first lens prompt reused the single-session review body and removed the writer's startup text by splitting and replacing the rendered prose. The read-only lens therefore still received "Edit files in the working tree only" and "Record it as a Blocker in handoff.md", and the only write guard on an agy lens is its prompt. A later reword of the source prose could leak writer instructions again without a failing test. Prevention: when two prompts share a body but differ in what the agent may do, put the difference behind a template flag or a separate template, and assert in tests that the read-only render contains no file-editing, artifact-writing or phase-command text, for first-pass and reroute forms. Canonical example: `promptSpecReviewLens` and `promptSpecReviewForeman` in `src/orchestrator/prompts/index.ts`.
