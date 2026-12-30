## Summary

- Codex and agy (Gemini) can now hold any pipeline role. Six presets: `mixed`, `claude` and `gemini` (unchanged), plus `codex`, `agy` and `agy-codex`. The zero-Claude presets run without a `claude` binary on `PATH`.
- A new optional `roles` section in `.canon/config.json` overrides each role's backend and sets the cold review lenses, including `[]` for anchored-only review. Duplicate or unknown backends fail at startup and name the key and the allowed values.
- Codex and agy now cover all six phases (spec, spec review, plan, implement, code review, QA).
- Headless review lenses are read-only where the CLI supports it: Claude lenses get `--disallowedTools Edit,Write,NotebookEdit`, and Codex lenses run with `sandbox_mode="read-only"`, including the `codex exec review` cold lens. agy lenses stay prompt-only.
- A non-zero exit from a code-review foreman now parks the bundle, blocks `code_review` with the backend's error text, and clears the reviewer session so the re-run starts fresh. Previously a crashed foreman could advance on the last round's verdict.
- Failed Codex and agy runs keep the tool's own error message (agy reports stderr or its exit status). Usage limits stop spec, plan, QA and review with a re-run command, which covers the phases that previously lost that text.
- The pinned review round checks HEAD again before it publishes anything. If HEAD moved while the lenses ran, the round parks and names both SHAs.
- The bookkeeping retry line says the orchestrator owns commits, for every role and preset. The old "commit if needed" wording is gone.
- Scaffolds (`review.md`, `spec.md`, `plan.md`, `handoff.md`) and role wording in prompts name the role holder instead of Claude. Run `canon upgrade` to pick these up.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

<!--
Anything reviewers should know that isn't obvious from the diff — behavior
changes that don't show up in tests, follow-up tasks already filed, risk
callouts, manual verification steps run. Optional.
-->

- The validation boxes above come from the implementation run. The suite's skipped count differs between that run and the review's run (2 vs 1), so re-run `npm test` before merging.
- The real-provider paths are covered only by fake CLIs. The Codex cold lens under the read-only sandbox and the Gemini/Codex sign-out path still need a live run. The spec's Known Risks cover `.git/index.lock` writes under read-only.
- Crashed-foreman parks clear the stored reviewer session on every bundle member, whichever member crashed. That costs the next round its resumed foreman context, but the fresh foreman gets every lens's findings.
- The pinned-HEAD check is an endpoint check. A HEAD that moves away and back during a Codex lens call goes undetected, and the archive records the pinned SHA.

**Judgment calls to confirm** (decided by the implementer, not explicitly confirmed during spec review):

- I keep the `roles` section of `.canon/config.json` as a live overlay on the task's preset rather than pinning it in `status.json`, so existing tasks pick up `roles` edits on their next run.
- `agy-codex` gets one cold lens (`cold_reviewers: ['codex']`) by default to avoid an extra same-family run. Add `"agy"` to the list for the three-lens shape.
- I added `codex`, `agy` and `agy-codex` as preset names next to the existing three, so zero-Claude setups work without a `roles` section.
- `cold_reviewers: []` is accepted for anchored-only review, and duplicate backends are rejected to prevent accidental double billing.
- Read-only lenses use flags on Claude and Codex. agy stays prompt-only, because the existing operator-owned agy settings policy covers it.
- The pinned round triggers on `roles.reviewer === 'agy' || roles.cold_reviewers.includes('agy')`, so the agy anchored lens gets the pinned head too.
- The endpoint-only HEAD check is the pinned-round guarantee, rather than running the Codex cold lens in a detached worktree at the pinned SHA.
- `canon doctor` requires only `git` and skips provider checks when `CANON_PROVIDER` is invalid, because the zero-Claude presets leave the intersection empty.
- The cross-review sentence in the spec-review prompts is rendered per boundary from the actual role holders, instead of a single cross-family flag.
- The `codex` config section keeps its current validation rule over the effective roles, so a `claude` task still rejects an invalid `codex` section while an `agy` task skips it.
- The bookkeeping retry gets one orchestrator-owns-commits line for every role. That changes the `mixed` retry text, which previously said "commit if needed".
- Crashed-foreman parks clear the reviewer session on every such park, rather than only on a confirmed resume miss, because Codex reports no resume-miss signal.
- The agy model-catalog check in `canon doctor` covers only the agy cells the effective roles reach. A `gemini` setup still needs the same three model IDs; an agy author also needs `gemini-4-neon-medium`.
- agy failure messages come from captured stderr with an exit-status fallback, because agy's stream-json output has no error event.
- Cold lenses keep the order given in `roles.cold_reviewers` in the prompt and in the artifacts.
- `RoleAssignment` is renamed to `RoleConfig` (with `PrimaryAgentRole` added and `AgentRole` kept). The rename touches every call site in `src/` and `tests/`.
