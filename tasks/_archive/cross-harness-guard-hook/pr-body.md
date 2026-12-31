## Summary

- The guard script now checks Antigravity (`run_command`, `write_file`, `edit_file`) and Codex CLI (`Bash`) calls, not only Claude Code. It blocks the same bypasses: direct `status.json` writes, piped `canon run`/`canon watch` and run-log polling, and `gh pr merge` on `task/*` branches.
- Antigravity `run_command` uses the call's `Cwd` argument as the working directory when it is set, so a relative task-folder write or a bare merge in a task worktree is checked against the right place.
- `canon doctor` checks the project's Codex and Antigravity hook files (the Codex hooks file and the Antigravity hooks file in the project's agent config directory) for guard registrations when those backends are in use. It warns and prints a snippet when the guard is missing. It never writes those files.
- README, `docs/decisions.md`, `docs/codebase-map.md`, the pipeline docs and the hook README now state per-harness coverage. The old Claude-only wording is gone.
- Not covered: Codex `apply_patch` edits, and Codex hooks in the user-global Codex config directory, or inline hooks in the project's Codex config file.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

- Antigravity's hook payload for `write_file` and `edit_file` has not been captured from a live session. The guard matches on `args.Path` from the tool declarations and transcripts. The doctor output and README say so. If the live payload differs, the guard fails open.
- `args.Cwd` on `run_command` comes from session transcripts, not a captured hook payload. Before merge, run one Antigravity command that sets `Cwd` and confirm the deny. If the key differs, the guard falls back to `payload.cwd`.
- I have not run the Codex or Antigravity Human Test Plan steps in a live session. The Codex hook needs approval with `/hooks` before it fires.
- The Antigravity snippet is POSIX shell. Antigravity runs hooks through `cmd /c` on Windows, so the snippet is untested there.
- Judgment calls not explicitly confirmed during spec review:
  - The guard stays at `.claude/hooks/canon-guard.mjs` for all three harnesses rather than moving to `.canon/hooks/`.
  - Antigravity `write_file` and `edit_file` are included now, with the unverified-payload caveat, rather than deferred like Codex `apply_patch`.
  - Codex is registered for `Bash` only, and `apply_patch` is not covered.
  - The shared matcher accepts spaced alternatives such as `Bash | Edit`. For a hand-written Antigravity or Codex matcher, this can report a hook as registered when Antigravity's regex matcher would never fire it. The recommended snippets are not affected.
  - `canon upgrade` and `/canon-init` stay Claude-only.
  - The implementer updated `docs/codebase-map.md` and `docs/decisions.md` in this change rather than leaving them to the docs pass.
