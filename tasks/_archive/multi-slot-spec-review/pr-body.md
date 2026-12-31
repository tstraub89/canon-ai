## Summary

- Adds `roles.spec_reviewers`, an ordered list of backends that each run spec review as a read-only, fresh lens. The existing `roles.spec_reviewer` then synthesizes their findings into `spec-review.md` and the verdict.
- Each lens writes `tasks/<id>/spec-review-lens-<backend>.md` after every lens validates. Workflow metrics record each lens as `<backend>:spec-review-lens`.
- The default is an empty list, so single-session spec review is unchanged. With `-I`, lenses run headless first and the interactive synthesis session opens after them.
- A failed lens parks spec review as blocked, restores the review counters, and never stores a resumable lens session.
- Fixes the unfilled-template check so it reads the task folder under `CANON_TASKS_DIR_OVERRIDE`, not the checkout.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

Results are from the task's handoff (iteration 4). I did not re-run them when writing this description.

## Notes

- Open nit: the lens validator still accepts an `approve` when a `[blocking]` line follows the `OVERALL_SIGNAL` line. The reviewer marked it optional. I can fix it before merge if you want.
- No real agent sessions were run. The human test plan in the spec (lens runs, `-I` ordering, duplicate-backend startup error, failed-lens park) still needs a live pass.
- Judgment calls I made without a spec-review decision:
  - I defaulted `roles.spec_reviewers` to `[]` in all six presets, so no one gets two extra lenses by default.
  - I allowed a one-entry list to run as multi-slot instead of collapsing it to single-session.
  - Under `-I` I kept the lenses headless and opened the interactive session only for the synthesis step, matching `code_review`.
  - I fixed the unfilled-template guard path here rather than in a separate bug task, since the new foreman uses the same guard.
  - A failed lens never keeps its session ID, so the synthesis session stays the only resumable one.
  - I forwarded `fullSendActive` to both lens and foreman prompts.
  - Stale lens files are removed when a backend leaves the list, but not when the list is emptied.
  - Counters are always snapshotted before multi-slot lenses, not only when Codex is the spec reviewer.
  - I used new `SHAPE_CHECK` / `FINDINGS` / `OVERALL_SIGNAL` markers for lenses rather than reusing the code-review markers.
  - The synthesis session keeps its stored session on re-review, while the lenses always start fresh.
  - The single-session prompt templates are untouched.
