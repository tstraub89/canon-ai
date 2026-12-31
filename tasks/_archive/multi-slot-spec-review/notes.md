# Notes

Raw observations from any phase. Prefix with phase name. Distilled into the task’s `lessons.md` fragment during QA; `--ship` folds it into `docs/lessons-learned.md`.

<!-- Append below this line -->

[spec_review] Injected a Claude error with a session ID into the existing spec-review park boundary. It replaced the prior reviewer ID and passed the same-backend resume check. The Claude spec reviewer also adds a 204-byte completion prefix outside the shared prompt argument renderer.

[spec] Round 2 revision addressed all five spec_review round-1 findings. Unattended choices: `-I` matches code_review (headless lenses, interactive foreman); the taskDirFor guard fix stays in scope with red-first AC-12. Follow-up candidate (out of scope here): `promptCodeReview`'s `by_path` pointer (`src/orchestrator/prompts/index.ts:802-808`) is checkout-relative and can name a different file than `taskDirFor` wrote under `CANON_TASKS_DIR_OVERRIDE`.

[plan] Ambiguity resolved: lens `FINDINGS` counts as listed when at least one item is tagged `[blocking]`/`[nit]`; untagged lines beside a tagged item are accepted as wrapped continuation, and a section with content but no tagged item is invalid (mirrors `lensFindingsState`'s `some()` for a category). The spec says only "untagged prose is invalid".

[plan] Ambiguity resolved: `fullSendActive` is forwarded to both multi-slot builders, but the full-send rigor paragraph renders on first-pass prompts only, matching single-slot (the reroute template has no full-send block; a human wrote the amendment).

[plan] Scope contradiction (not widened): `.agents/skills/canon-inline-review/SKILL.md:12` repeats the "set an ordered list of cold reviewers" roles sentence that the three in-scope skills update to mention `spec_reviewers`. It is outside Affected Files, so it stays unchanged. The sentence is still true, just incomplete. Follow-up candidate for QA.

[implement-revision] Structured lens sections previously stripped indentation before validation, making nested evidence indistinguishable from untagged peer findings. Spec review now opts into preserved indentation; code-review callers keep the original trimmed form.

[implement-revision] In spec-lens findings, classify a leading finding tag before using indentation to identify evidence; tagged items remain findings at any depth, while untagged evidence is compared with the shallowest finding indentation.
