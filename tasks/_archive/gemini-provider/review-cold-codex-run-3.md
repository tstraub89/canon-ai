<!-- round=3 reviewed_sha=e171f6398b6fc710c970233bc2b10b773bc187ea scope=full base=main reason="delicate" -->

A Gemini review can advance a commit none of the lenses reviewed, and interactive agy can start a fresh conversation with a resume-only prompt. The build, static checks, and 318 focused tests passed; the full suite hit shipping-fixture failures also observed on the base, and two affected cases passed with a canonical macOS temporary path.

Full review comments:

- [P1] Recheck the reviewed commit before advancing to QA — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/phases/code-review.ts:516-519
  If a commit changes an already-allowlisted file while cold-Gemini is running, the Claude foreman still reviews the old pinned SHA, but `checkAndRoute()` accepts its approval and advances the newer checkout to QA. The path allowlist cannot detect a content change to an already-listed file. Compare the live head with the reviewed SHA before honoring an approval, and require a fresh review if they differ ([docs/patterns.md:180–182](docs/patterns.md#bind-a-gate-or-record-to-the-state-the-action-actually-used)).

- [P2] Use a fresh prompt when interactive agy starts fresh — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/agents/agy.ts:73-80
  When `canon run -I` picks up a Gemini task with a stored session ID, `runAgy()` logs that it is resuming and strips the project startup instructions, but the interactive command does not pass `--conversation`. The new conversation receives a prompt that tells it to skip loading context it never received. Treat the launch as fresh when building and rendering the prompt, or actually resume the stored conversation ([docs/patterns.md:273–275](docs/patterns.md#every-agent-invocation-path-must-carry-each-request-flag)).

- [P2] Exclude task artifacts from cold-Claude diff retrieval — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/prompts/templates/code-review-foreman.md:35-36
  On a truncated full Gemini review, the new instructions tell both Claude lenses to retrieve the remainder with an unrestricted `git diff`. If a rerouted branch contains a committed spec past the 50 KB cutoff, following that command shows it to cold-Claude even though the prompt requires that lens to remain spec-blind. Give cold-Claude a separate retrieval command that excludes `tasks/`, while retaining the full diff for the anchored lens.

- [P2] Align the anchored reviewer charter with pinned ranges — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/prompts/templates/code-review-foreman.md:113-116
  The Gemini foreman tells the anchored reviewer to verify files against the pinned range, but `.claude/agents/code-review-anchored.md:41` and its shipped mirror still explicitly require `git diff HEAD -- <file>`. If a fix exists only as an uncommitted edit, the latter command can show it as landed even though the reviewed commit lacks it. Update both copies to prefer the supplied pinned range and retain the existing guidance for unpinned rounds ([AGENTS.md:71](AGENTS.md#code-review-rules)).

- [P3] Bound the agy catalog check in doctor — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/cli/commands/doctor.ts:934-937
  `agy models` makes network requests, but the synchronous probe has no timeout. If the CLI hangs while fetching the catalog, `canon doctor` never prints even the checks it already collected. Give the probe a deadline and report a timed-out catalog check as a failure.