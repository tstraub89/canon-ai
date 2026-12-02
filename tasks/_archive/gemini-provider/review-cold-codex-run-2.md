<!-- round=2 reviewed_sha=31da4fbe237892064291e0cd2ba9d013115e7a84 scope=full base=main reason="delicate" -->

Gemini can advance an unreviewed commit to QA or reuse a stale spec verdict after an interactive startup failure; both paths were reproduced with fixtures. Build output, types, lint, template sync, and docs references checked out. The full suite had 2,512 passes, two skips, and one shipping failure also reproduced on the base commit with the local Git configuration.

Full review comments:

- [P1] Recheck HEAD before accepting a pinned review verdict — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/phases/code-review.ts:516-519
  If a source commit lands while cold-Gemini is running, the foreman still reviews the pinned commit, but its approval advances the live checkout to QA. I reproduced this with a commit to an already-allowlisted file: the new change was absent from the foreman prompt, yet `code_review` finished `approved`. Require a fresh round if the reviewed source changes before the verdict is accepted. [AGENTS.md:72](AGENTS.md#L72)

- [P2] Reject interactive Gemini runs without a usable terminal — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/agents/agy.ts:75-81
  When `canon run -I` has no controlling terminal, agy can report that it cannot open `/dev/tty` and still exit 0. This branch reports success, so spec-review recovery can read a prior round's verdict. With a fake agy reproducing that exit behavior, the pipeline reused the old `changes_requested` verdict, incremented the review counter, and exited 0 without a new review. Fail before evidence recovery if interactive agy cannot start. [AGENTS.md:72](AGENTS.md#L72)

- [P2] Align worktree guidance with Gemini's main-checkout config — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/docs/pipeline-orchestrator.md:283-283
  Gemini reads `agy.models.*` only from the main checkout, but the worktree guidance still names `codex` as the sole config exception (`docs/pipeline-orchestrator.md:391`, its adopter mirror, and `docs/architecture.md:122`). An operator following that guidance can change an in-flight worktree's model settings and silently keep using the old model. Update those restatements to include `agy`. [AGENTS.md:71](AGENTS.md#L71)

- [P3] Record metrics for the one-shot Gemini retry — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/orchestrator/agents/agy.ts:114-118
  When Gemini implementation enters the one-shot retry, `retryAgentForPhase()` calls the backend without `metricsContext`, so the retry's duration, token count, and status are dropped. I reproduced two agy invocations but only one metrics row. Pass the retry's task and phase context so both calls are counted as required by AC-8.

- [P3] Bound the Gemini model-catalog check in doctor — /Users/tstraub/canon-ai/.canon/worktrees/gemini-provider/src/cli/commands/doctor.ts:934-937
  If `agy models` stalls while fetching the catalog, the unbounded synchronous subprocess prevents `canon doctor` from printing any results, including its local checks. Give the catalog probe a timeout and report it as a failed check so the rest of the diagnostics remain available.