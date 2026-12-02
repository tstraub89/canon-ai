<!-- round=4 reviewed_sha=8956ad1af00bcbe199c9399b3a66f6dfb7f9deaa scope=full base=main reason="delicate" -->

A Gemini review can advance a commit none of the lenses reviewed, and the new review and interactive paths do not consistently preserve their promised context. Type checking, lint, template sync, and docs-reference checks passed; the test suite had one failure that also reproduced on the merge base, plus two skips.

Full review comments:

- [P1] Apply Gemini approval only to the reviewed commit — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/phases/code-review.ts:516-519
  If a commit lands while cold-Gemini or the Claude foreman is running, the review still targets the pinned SHA, but its approval advances the live checkout to QA. I reproduced this with a commit to an already-allowlisted file: the review record and prompt omitted the edit, yet the run exited 0 and advanced to QA. Recheck the pin before routing an approval so a changed head gets a new review rather than inheriting the old one. [AGENTS.md:72](AGENTS.md#L72)

- [P2] Exclude committed task artifacts from cold-Claude input — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/prompts/templates/code-review-foreman.md:44-55
  A Gemini re-review after QA and `--reroute` can include committed `spec.md` and `handoff.md` changes in the review range. The foreman forwards the injected patch to cold-Claude, and its delta fallback commands also retrieve an unfiltered patch, so the lens sees the very context it is supposed to review without. Filter the patch and fallback commands supplied to cold-Claude; keep the anchored input unchanged.

- [P2] Match the interactive Gemini prompt to the conversation launched — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/agents/agy.ts:73-80
  When `canon run <id> -I` follows a headless Gemini run with a stored conversation, canon logs that it is resuming and strips the startup instructions, but the interactive command never receives the conversation ID. The fresh session is told it already has context it never received. Either pass `--conversation` or treat the launch as fresh before choosing and rendering the phase prompt. [docs/patterns.md:275](docs/patterns.md#L275)

- [P2] Make the anchored review charter honor the pinned range — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/prompts/templates/code-review-foreman.md:114-116
  The Gemini foreman now directs the anchored lens to verify handoff claims against the pinned range, but the lens's own charter and its shipped mirror still require `git diff HEAD -- <file>` (`.claude/agents/code-review-anchored.md:41`). If HEAD moves, following the charter checks the live checkout instead of the pinned commit. Make both charters defer to an explicitly supplied review range. [AGENTS.md:71](AGENTS.md#L71)

- [P2] Qualify the model-swap advice for Gemini overrides — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/.claude/skills/canon-pipeline/recovery.md:90-90
  The recovery skill says reaching XL guarantees a model swap, but the documented Neon fallback sets `AGY_MODEL_STRONG=gemini-4-hydrogen`, the same family as the default light tier. With that setting, an L-to-XL bump still runs `gemini-4-hydrogen-high` for spec review, so the suggested recovery does not change the reviewer. Make the advice conditional on distinct configured families and update the managed mirror. [AGENTS.md:71](AGENTS.md#L71)

- [P2] Document Gemini config validation in the doctor reference — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/README.md:350-350
  The command reference lists agy and its model catalog but omits the separate agy config check, and the configuration section still says malformed JSON fails “both doctor config checks.” With `CANON_PROVIDER=gemini`, a malformed `agy` section fails doctor before the catalog probe and stops normal runs. Update both README descriptions and the matching malformed-JSON wording in the operator guide and its mirror. [AGENTS.md:71](AGENTS.md#L71)

- [P3] Surface structured agy failure details — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/agents/agy.ts:44-49
  If agy reports a failure in `result.error` without a response or stderr output, canon discards the diagnostic. A fake stream reporting “requested model unavailable” produced only a generic exit warning for the phase run and no diagnostic for the cold run. Preserve the structured error in the failure output so the operator knows what to fix before rerunning.

- [P3] Bound the agy model-catalog probe — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/cli/commands/doctor.ts:934-937
  `agy models` can contact Google's services, but doctor waits for it synchronously without a deadline. If the probe stalls, doctor never prints even the checks it has already collected. Bound the wait and report a catalog timeout so the rest of the diagnostics remain available.