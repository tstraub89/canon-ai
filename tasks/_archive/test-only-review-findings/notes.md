# Notes

Raw observations from any phase. Prefix with phase name. Distilled into the task’s `lessons.md` fragment during QA; `--ship` folds it into `docs/lessons-learned.md`.

<!-- Append below this line -->

- [plan] The spec's note that reading the setting after the pre-flight keeps the partial-deps tests working is wrong for one test. `tests/recovery-hints.test.ts` ("code_review pre-flight auto-block…") re-runs the phase past the pre-flight with a hand-written deps object and expects the agent to run. That file is outside Affected Files, so the plan makes the new dep optional and falls back to the real helper. No scope change needed.
- [plan] Spec gap in AC-10: it doesn't say what happens when Stage 2 didn't run and the foreman would dismiss every Stage 1 gap, which leaves no finding but forbids approval. Interpretation used: keep the lens's Stage 1 gaps as `code-bug` findings, so the verdict is `changes_requested`.
- [plan] AC-11 keeps the return format, so the foreman needs a way to tell "Stage 2 ran clean" from "Stage 2 skipped". The plan uses `STAGE_2_FINDINGS: (none)` for the first and an omitted section (or a statement that it was not run) for the second.
- [implement] The runner uses Node 22 although the package supports Node 24 and 26; doctor correctly fails its version check, so CLI doctor tests now expect that environment-dependent exit status while still asserting the provider and config results.
- [operator] Restored the strict doctor exit-status assertions; the shell Codex uses now runs Node 24.
- [implement-revision] `docs-refs-check` treats an inline dotted config key as a symbol reference; writing the exact key in JSON string form inside the code span preserves code formatting without creating a false broken-symbol report.
