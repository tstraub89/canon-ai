# Notes

Raw observations from any phase. Prefix with phase name. Distilled into the task’s `lessons.md` fragment during QA; `--ship` folds it into `docs/lessons-learned.md`.

<!-- Append below this line -->

- [plan] Spec review nit (Docs Impact): add `.canon/README.md` and `templates/.canon/README.md` (line 39, which also tells operators to edit `~/.codex/config.toml`) to the docs sweep for QA. Not edited in implement because `tasks/doctor-codex-home/spec.md` Non-Goals excludes doc edits in implement and Affected Files covers only `src/cli/commands/doctor.ts`, `tests/cli.test.ts`, and `dist/cli/index.js`.
- [implement] `npm test` prints through its last test cases but does not exit or print the Node test summary in this environment; interrupting it yields pending-promise reports across test files. The focused `tests/cli.test.ts` command exits successfully.
