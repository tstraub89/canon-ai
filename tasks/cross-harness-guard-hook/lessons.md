### Inventory every argument a hooked tool actually receives from transcripts, not only from its documented example

*(date 2026-12-31, source: cross-harness-guard-hook)*

The Antigravity hook docs show one argument for `run_command` (`args.CommandLine`), and the spec resolved shell rules against the hook's `payload.cwd` alone. Local session transcripts showed a second argument, `args.Cwd`, on 70 of 599 `run_command` calls, and a relative `status.json` write or bare `gh pr merge` under that argument was checked against the wrong directory. The plan noted the gap in `notes.md` but followed the spec, so it surfaced only in code review round 3 and cost a reroute. Prevention: before a spec fixes the input contract of a tool a hook inspects, count the argument keys that appear in the local transcripts for that tool (grep the recorded calls, not only the docs), and decide for each key whether the rules read it. A plan that finds a spec gap should raise it before implement, not record it in notes.

---

### A shared matcher helper that replaces per-harness rules changes the existing harness too; list that side effect in the Judgment Calls

*(date 2026-12-31, source: cross-harness-guard-hook)*

The spec unified matcher evaluation across Claude, Codex and Antigravity into one space-tolerant helper, to keep existing Claude `Bash | Edit | Write | MultiEdit` configs working. The Judgment Calls row gave that as the reason and did not mention the other effect: a hand-written Antigravity matcher with spaces around the pipes, or an invalid regex, now reads as covering the tools, when Antigravity's regex matcher would never fire it. Review found it after implementation (NIT-1). Prevention: when a shared helper replaces a rule that only one backend used, state in the spec's Judgment Calls what the helper now accepts for every backend, including inputs the backend's own matcher would reject. Then test those inputs against that backend's documented matcher semantics. Canonical example: `matcherCovers` in `src/cli/commands/doctor.ts`.
