# Implementation Handoff: gemini-provider

> Author: implementer | Spec: `tasks/gemini-provider/spec.md` | Plan: `tasks/gemini-provider/plan.md`

## Changes

| File | What Changed |
|---|---|
| `.canon/README.md` | `agy` config section and permission caveat |
| `.canon/templates/handoff.md` | provenance note covers gemini (no stamp change) |
| `.canon/templates/review.md` | `Dismissed (cold-Gemini)` label for gemini |
| `.claude/skills/canon-init/SKILL.md` | provider mention includes gemini |
| `.claude/skills/canon-inline-review/SKILL.md` | no-Codex guidance covers gemini adopters |
| `.claude/skills/canon-pipeline/SKILL.md` | provider mentions include gemini |
| `.claude/skills/canon-pipeline/recovery.md` | cold-lens recovery covers agy |
| `.claude/skills/canon-spec/SKILL.md` | provider mentions include gemini |
| `.github/workflows/ci.yml` | fake `agy` in the smoke job |
| `AGENTS.md` | Roles table and provider note include gemini |
| `README.md` | Providers paragraph, prerequisites, doctor, config example with an `agy` section, roadmap lines |
| `dist/cli/index.js` | rebuilt |
| `dist/orchestrator/run-task.js` | rebuilt |
| `docs/architecture.md` | provider values and agy backend |
| `docs/codebase-map.md` | agy adapter and touched entries |
| `docs/decisions.md` | new entry for the gemini provider (roles, naming, branch rule, headless permission flag and pinned `accept-edits` mode, `SUCCESS` rule, no enforced read-only, Gemini-only override families, catalog-only doctor check, pinned cold-review range and pinned gemini round, cold-lens records) |
| `docs/patterns.md` | argv-builder list includes agy; crashed-review park covers agy; agy section joins the main-checkout config exception; agy config test file listed |
| `docs/pipeline-orchestrator.md` | Provider Selection, agy matrix and config, headless permission flag and interactive terminal, cold lens, doctor gating, env vars, crashed-park paragraph, agent-session failure text, `reset-spec-review` row (agy reviewer sessions retained like Codex's) |
| `docs/product-context.md` | Provider glossary row and roadmap |
| `scripts/docs-refs-check.mjs` | exempt agy cold-review findings files |
| `src/cli/commands/doctor.ts` | agy binary and `agy models` catalog-presence check for gemini (message claims listing only, plus sign-in instruction); Codex checks gated off for gemini; agy config check for gemini, including the `gemini-` family rule |
| `src/cli/deps.ts` | exhaustive install hints; agy requirement |
| `src/lib/pipeline-policy.ts` | `gemini` provider, `agy` backend id, gemini role preset, `providerRunsColdLens`, agy phase/effort types, agy matrix and `PipelinePolicy` accessor, valid agy efforts, `PolicyConfig` agy fields; exhaustive provider switches |
| `src/orchestrator/agents/agy.ts` | Launch agy, parse stream events and final results, resume conversations, and report invocation metrics. |
| `src/orchestrator/agents/backend.ts` | exhaustive three-way dispatch; lens-neutral cold-review result type; cold-review request carries the pinned head SHA (Codex ignores it) |
| `src/orchestrator/agents/claude.ts` | Use the common backend display name. |
| `src/orchestrator/agents/codex.ts` | Use the common display name and cold-review result type. |
| `src/orchestrator/agents/errors.ts` | `agent` union gains `agy` |
| `src/orchestrator/agents/stream.ts` | live ticks for agy `step_update` tool events |
| `src/orchestrator/docs-freshness.ts` | accept the `agy` config key; parse and validate the `agy` section |
| `src/orchestrator/git.ts` | merge-base resolver returning a commit SHA, or null when it fails |
| `src/orchestrator/main.ts` | Validate agy setup for Gemini runs and route returned failures through the existing recovery ladder. |
| `src/orchestrator/metrics.ts` | skeleton Tokens note names the agy source |
| `src/orchestrator/phases/code-review.ts` | cold lens by backend, agy findings files plus neutral round record, cross-backend stale-file removal, cold-Gemini park reason and log line; for the agy lens, resolve the range base to a SHA (merge base in full scope) and pass the pinned base and head SHAs and the file list from that range; for gemini, compute the foreman's full diff from the range ending at the pinned head and pass the pinned SHA to the prompt (mixed/claude keep the live-`HEAD` diff) |
| `src/orchestrator/phases/implement.ts` | exhaustive provider handling in park-resume detection |
| `src/orchestrator/phases/spec-review.ts` | exhaustive provider handling in re-review detection |
| `src/orchestrator/policy.ts` | agy env/config precedence and defaults, `getAgyConfig`, gemini-only agy section validation including the `gemini-` family rule for env and config overrides, provider re-exports |
| `src/orchestrator/prompts/helpers.ts` | agy implementer startup (no sandbox, orchestrator owns commits); headless block shared with agy; `toResumePrompt` strips the agy startup |
| `src/orchestrator/prompts/index.ts` | Render Gemini role names, pinned foreman ranges, and the spec-blind cold-review prompt. |
| `src/orchestrator/prompts/templates/code-review-foreman.md` | cold-lens wording parameterized by lens label; no hard-coded Codex in gemini renders; every diff range ends at a range-end variable instead of a literal `HEAD` (renders `HEAD` for mixed/claude) |
| `src/orchestrator/prompts/templates/spec-review-reroute.md` | cross-family line parameterized by backend names |
| `src/orchestrator/prompts/templates/spec-review.md` | cross-family line parameterized by backend names |
| `src/orchestrator/state.ts` | Type stored session tags as backend IDs while keeping mixed attribution for untagged sessions. |
| `src/orchestrator/types.ts` | Accept agy-tagged sessions, phase agents, and metrics. |
| `src/task/index.ts` | `gemini` in provider values and redirect text; reset-spec-review's backend check becomes exhaustive and keeps agy-held spec_reviewer pairs |
| `templates/.canon/README.md` | `agy` config section and permission caveat |
| `templates/.canon/templates/handoff.md` | provenance note covers gemini (no stamp change) |
| `templates/.canon/templates/review.md` | `Dismissed (cold-Gemini)` label for gemini |
| `templates/.claude/skills/canon-init/SKILL.md` | provider mention includes gemini |
| `templates/.claude/skills/canon-inline-review/SKILL.md` | no-Codex guidance covers gemini adopters |
| `templates/.claude/skills/canon-pipeline/SKILL.md` | provider mentions include gemini |
| `templates/.claude/skills/canon-pipeline/recovery.md` | cold-lens recovery covers agy |
| `templates/.claude/skills/canon-spec/SKILL.md` | provider mentions include gemini |
| `templates/docs/pipeline-invocations.md` | Tokens note names the agy source |
| `templates/docs/pipeline-orchestrator.md` | Provider Selection, agy matrix and config, headless permission flag and interactive terminal, cold lens, doctor gating, env vars, crashed-park paragraph, agent-session failure text, `reset-spec-review` row (agy reviewer sessions retained like Codex's) |
| `templates/scripts/docs-refs-check.mjs` | exempt agy cold-review findings files |
| `tests/agent-backend.test.ts` | dispatch, session tags, init/deps for gemini |
| `tests/agent-prompt-argv.test.ts` | agy argv per builder; headless vs interactive stdin transport |
| `tests/cli.test.ts` | doctor/init gemini output, catalog-only pass with a not-logged-in stderr, non-Gemini override failure |
| `tests/completion.golden.json` | Generate Gemini provider completions for supported provider-aware shells. |
| `tests/completion.test.ts` | provider completions |
| `tests/docs-refs-check.test.ts` | agy exemption |
| `tests/pipeline-policy.test.ts` | provider, preset and agy matrix rows |
| `tests/run-task-agy-config.test.ts` | agy config precedence and validation, non-Gemini family rejection for env and config |
| `tests/run-task-code-review.test.ts` | agy cold lens ordering, hard-fail, records, stale-file removal, pinned range and foreman diff when HEAD moves after the pin; merge-base resolver cases |
| `tests/run-task-prompts.golden.json` | Add five Gemini prompt goldens. |
| `tests/run-task-prompts.test.ts` | gemini prompt assertions; foreman range cases (full/delta, injected/truncated/missing) ending at the pinned SHA |
| `tests/run-task-safety-base-drift.test.ts` | crashed agy spec_review park (non-zero exit and missing result), recorded-done advance |
| `tests/run-task-safety-helpers.ts` | fake `agy` binary |
| `tests/run-task-safety-providers.test.ts` | gemini in provider loops, branch outcomes, `--ship` skip, end-to-end run |
| `tests/run-task-safety-routing.test.ts` | agy failure ladder, missing/non-`SUCCESS` result cases, implement one-shot retry resuming the agy session |
| `tests/run-task-ship-helpers.ts` | fake `agy` binary |
| `tests/run-task-validation.test.ts` | `agy` accepted in session tags and phase agents |
| `tests/task-cli.test.ts` | gemini pin, set, reset-spec-review keeping an agy reviewer session |

## Canon Governance

The authoritative provenance stamp lives in `tasks/gemini-provider/status.json` under `canon`. This implementation phase ran under the task's mixed pin.

| Field | Source |
|---|---|
| Upstream repo | `status.json.canon.upstream_repo` |
| Upstream commit | `status.json.canon.upstream_commit` |
| Orchestrator commit | `status.json.canon.orchestrator_commit` |
| Codex CLI | `status.json.canon.codex_cli` |
| Claude Code | `status.json.canon.claude_code` |
| Canon version | `status.json.canon.canon_version` |

## Intent & Rationale

Gemini uses the existing role dispatch, session tagging, and phase recovery paths. The same agy headless builder serves phase runs, retries, and the cold lens. A returning headless run needs a successful result and exit 0. The cold lens also needs nonblank findings. The reviewed head is pinned across all Gemini lenses, and agy receives a two-SHA range and its matching changed-file list.

## Deviations from Plan

| Deviation | Rationale | AC impact |
|---|---|---|
| The cold prompt is rendered from `src/orchestrator/prompts/index.ts` instead of a standalone Markdown file. | `tests/sync-canon-templates.test.ts:74` pins the exact internal template inventory and is outside Affected Files. The existing Mustache renderer can render the cold prompt in the authorized module. | AC-10 and AC-11 exercise the actual rendered prompt and argv. |
| Share one config loader across doctor and the runner and return the family tier with model IDs. | Both callers apply exactly the same family validation and precedence. Carrying tier lets doctor report the right overrides even when both tiers resolve to the same ID. | AC-12 and AC-13. |
| Run the Gemini phase fixture through four sequential `--step` invocations. | The fixture exercises the normal orchestrator at each phase and stops with the task at QA. The shared invocation log includes the cold lens and foreman in order. | AC-15. |
| Explicitly send pinned follow-up diff commands to both Claude lenses in Gemini rounds. | The existing lens charters allow follow-up diffs against a base ref or live checkout. Supplying the pinned range in the foreman's delegation keeps those instructions bound to the reviewed commit. | AC-11. |

## AC Coverage

| AC | Status | Notes |
|---|---|---|
| AC-1 | Met | Policy tests assert the closed provider set, literal role preset, dependency set, and cold-lens flags. |
| AC-2 | Met | Exhaustive policy, backend, branch, retry, prompt, and dependency tables. The equality audit below has one raw-input hit. |
| AC-3 | Met | Role dispatch pins display names. Fixtures check resumed review wording, fresh blocked implementation, thrown-failure retention, agy-specific park messages, and retry wording. |
| AC-4 | Met | Compared all 27 existing prompt golden values with the base. Completion golden changes are confined to provider choices. See full-suite result below. |
| AC-5 | Met | Task creation pins Gemini. Switching clears the Codex implementer tag and keeps the Claude reviewer. Completions offer all three provider values. |
| AC-6 | Met | Session tags and reset behavior include agy. Legacy attribution stays mixed. Status validation accepts agy session tags and phase agents. |
| AC-7 | Met | Fake executable captures exact argv and checkout cwd for fresh, resumed, unwrapped, interactive, and cold paths. The orchestration retry asserts the conversation argument separately. |
| AC-7b | Met | Interactive fake inherits a parent-supplied line and the headless fake reads EOF. Headless uses the shared detached process runner. Live terminal access remains a human test. |
| AC-8 | Met | Captured events pin session ID, final response, tool ticks, usage, exit cases, and one metrics row. Spawn, stall, and signal cases throw the typed agy error. |
| AC-9 | Met | Returning failure and a result-less exit 0 park incomplete reviews ahead of stale verdicts. Completed review advances despite an exit failure. A failed implement invocation stores its conversation and retries it once. |
| AC-10 | Met | Gemini phase text, reroutes, and foreman rounds 1 and 2 omit Codex wording. The phase runner shares the headless completion instructions. |
| AC-11 | Met | Tests cover one cold call per bundle, exact ranges, moving HEAD, merge base and file probe failures, failed or empty results, stale findings, and mixed-to-Gemini delta continuity. |
| AC-12 | Met | Literal phase-by-size cases cover defaults, XL promotion, precedence, unknown keys, family validation, and settings isolation by provider and checkout. |
| AC-13 | Met | Fake CLI tests cover missing agy, missing catalog IDs, list failure, signed-out stderr, and rejected non-Gemini families. Codex prerequisite checks stay provider-gated. |
| AC-14 | Met | Plain ship archives a Gemini task with agy absent and the model override invalid. The fake agent invocation log stays absent. |
| AC-15 | Met | Both fixture helper paths and the CI smoke job have agy shims. The integration trace is agy spec review, Claude plan, agy implement, agy cold review, Claude foreman, then QA pending. |
| AC-16 | Met | Provider and settings docs, templates and skills include Gemini. The provider value audit finds only the dated prior decision entry. |
| AC-17 | Met | Both bundles are rebuilt. A repeat build reproduced both hashes. CI can compare them to the committed files after the orchestrator commits. |

## Edge Cases Considered

- An agy phase that returns a non-zero status can still have written complete bookkeeping. An incomplete review parks before artifact recovery. An incomplete implement can resume the conversation yielded by init.
- A transport exception parks before phase post-processing. Only the existing Claude-only branch retains a session from a thrown failure.
- A neutral scope record participates in delta lookup. Independently numbered agy findings are never parsed as scope records.
- With a shared light and strong family, doctor reports a missing ID once and names both relevant overrides.

## Blockers

- [ambiguity] The design lists a dedicated cold prompt file, and the acceptance criteria verify rendered behavior. The Affected Files table is a scope cap, so the implementation renders the prompt inside the existing module to keep the pinned template inventory intact.
- [ambiguity] The shared headless block directs a phase agent to write an artifact and advance the phase. The cold lens is explicitly read-only and spec-blind, so phase-run and retry calls receive that block and the cold lens receives only its review prompt.
- [ambiguity] The spec's full foreman range retains the branch on the left. A base advance that incorporates task commits can change its merge base even with the pinned right endpoint. The implementation uses the specified range and documents this case.
- [ambiguity] Decision §3 mentions resuming conversations and AC-7 gives interactive argv without a conversation flag. Interactive follows the exact AC-7 argv. Headless retries include the conversation ID.

## Red-First Evidence

| AC | Command | Ran against | Pre-fix failure | Post-fix result |
|---|---|---|---|---|
| None required for this feature | | | | |

## Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/pipeline-policy.test.ts`, `tests/agent-backend.test.ts`, `tests/task-cli.test.ts`, and `tests/completion.test.ts` pin literal provider, model, role, session, reset, and completion outcomes. A direct probe against the base's policy rejected Gemini. `tests/agent-prompt-argv.test.ts` checks exact argv, transport, and cold-result eligibility. `tests/run-task-safety-routing.test.ts` and `tests/run-task-safety-base-drift.test.ts` check result shape, exit status, tokens, transport errors, resumed conversation ID, and durable crash routing. `tests/run-task-safety-providers.test.ts` checks the real fake-binary order and ship without agy. `tests/run-task-code-review.test.ts` moves HEAD and checks that both ranges and the stored SHA still reference the original change. Without a pin the late file appears in the diff. Its failure rows assert no foreman or artifacts. `tests/run-task-prompts.test.ts` checks exact range suffixes, role wording, and five new goldens. `tests/run-task-agy-config.test.ts` and `tests/cli.test.ts` pin environment, parser, and catalog outcomes. `tests/docs-refs-check.test.ts` pins findings exemptions. The status validator row in `tests/run-task-validation.test.ts`, the retained agy reset case, and the text assertions for inherited mixed behavior also serve as preservation guards. |
| Restatement sweep | Searched provider equality and accepted-values forms verbatim from AC-2 and AC-16. Also searched CANON_PROVIDER, cold-Codex, Codex CLI, either/both providers, review artifact names, and reset-spec-review. `docs/decisions.md:547` is the dated historical exception. `docs/BACKLOG.md:396` is a superseded entry. `docs/pipeline-invocations.md` is the telemetry log whose header refreshes from the edited skeleton. `tests/sync-canon-templates.test.ts:74` was preserved by rendering the cold prompt inside the authorized prompt module. Protected-doc and template diffs are in the task worktree. |
| Sibling parity | Fresh and resumed headless agy, retry, and cold review use the same pinned flags. Interactive uses inherited stdio and saved settings. Init, doctor, and run check only assigned agent binaries. Doctor resolves the same agy families as run and performs a catalog-only check. Plain ship skips agy configuration and dependencies. Both task set and slot use validate backend compatibility. Cold branches share scope selection and the neutral record with Claude while preserving Codex's existing archive and argv. Full and delta Gemini ranges share the same pinned head across all lenses. |

## Validation Outcomes

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint. |
| `npm run type-check` | Pass | TypeScript no-emit check. |
| `npm test` | Pass | 2512 passed, 2 skipped, 0 failed on Node 24.21.0. The Linux-only Codex networking test and linked-worktree .git-write test skipped. Used TMPDIR=/private/tmp and GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=pull.rebase GIT_CONFIG_VALUE_0=false. |
| `npm run build` | Pass | Both bundles rebuilt and repeat hash verification passed. |
| `npm run sync-templates:check` | Pass | Canon-managed mirrors in sync. |
| `npm run docs-refs-check` | Pass | Repository references clean. |
| `git diff --check` | Pass | No whitespace errors. |

Live Antigravity sign-in and terminal behavior remain in the spec’s Human Test Plan. Fake tools exercise argv, transport, model and routing contracts in the automated suite.

The first full run used a macOS temporary path under /var. The shipped worktree test bundle silently exited 0 through that alias. The base build does the same, while the canonical /private/var path prints CLI help. With a canonical temp root, the remaining failure was AC-8 main task dirt in `tests/run-task-ship-worktree-state-2.test.ts:159`. The exported base at 3857014 reproduced the same git pull error under the local pull.rebase=true. The full rerun used TMPDIR=/private/tmp and a process-only Git config override for pull.rebase=false. Focused reruns also verified the adopter-doc and prompt inventory corrections.

## Provider Branch Audit

| Remaining AC-2 equality hit | Reason |
|---|---|
| `src/lib/pipeline-policy.ts:498` | The equality compares unknown parser input to the unsupported Codex-only selector to retain the existing error hint. Its left operand is neither a resolved provider nor a backend. |

The AC-16 search returned `docs/decisions.md:547` only. That dated decision records the previous provider set.

## Ready for Review

- [x] All spec ACs met
- [x] Applicable automated validation passed
- [x] Deviations and interpretations recorded

## Iteration 2 — addressing review round 1

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/prompts/index.ts` | Exclude the top-level tasks directory from the cold-Gemini prompt’s file list and both Git commands. Limit the inline list to 50,000 UTF-8 bytes and give an exact omitted count and pinned fallback. |
| `tests/run-task-code-review.test.ts` | Extend the moving-HEAD fixture with a committed spec and execute the rendered diff command to verify the cold scope. |
| `tests/agent-prompt-argv.test.ts` | Cover complete small lists and truncated multibyte lists with exact omitted counts and a pinned fallback. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | List all provider-switch values and document the cold-review scope, truncation, and model-family suffix handling. |
| `docs/product-context.md` | List future adapters as additions beyond the currently supported CLIs. |
| `dist/orchestrator/run-task.js` | Rebuild the bundled cold-review prompt. |

### Findings addressed

- C1. The cold-Gemini inline list omits top-level task artifacts. Its pinned patch and fallback list commands use the same Git exclusion. The real-Git fixture shows that an unrestricted patch contains the committed spec and the agy command excludes it. `src/orchestrator/prompts/index.ts:649`, `tests/run-task-code-review.test.ts:2057`.
- C2. The provider-switch command lists mixed, claude, and gemini in the shipped guide and its mirror. `docs/pipeline-orchestrator.md:271`, `templates/docs/pipeline-orchestrator.md:271`.
- C3. The roadmap lists future adapters beyond Claude Code, Codex CLI, and Antigravity. `docs/product-context.md:134`.
- C4. The inline list has a 50,000-byte budget. If paths are omitted the prompt gives the count and a filtered name-list command using the same two SHAs. `src/orchestrator/prompts/index.ts:645`, `tests/agent-prompt-argv.test.ts:172`.
- N2 and N3. Updated the evidence below to describe the status check’s actual coverage. The guide now distinguishes prefix validation from the recommendation to supply a family without the appended effort. `docs/pipeline-orchestrator.md:283`.
- Optional N1, N4, N5, N6, N7, and N8 remain deferred.

### Blockers

- [ambiguity] S1 needs a spec decision about interactive launches with a stored agy session. Round 1 explicitly holds the current AC-7 argv and mixed-equivalent resume treatment in scope. A fresh-launch prompt exception or interactive conversation addressing would require the human decision recorded in the review. `tasks/gemini-provider/review.md`.

### AC deltas

- AC-11 is ready for recheck with the committed-task fixture and bounded pinned path list. The fallback preserves the reviewed base and head.
- AC-16 is ready for recheck with the corrected provider-switch and roadmap guidance.
- AC-17 was rechecked with two matching builds. The CLI bundle matched the previous commit.

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/pipeline-policy.test.ts`, `tests/agent-backend.test.ts`, `tests/task-cli.test.ts`, and `tests/completion.test.ts` pin literal provider, model, role, session, reset, and completion outcomes. A direct probe against the base's policy rejected Gemini. `tests/agent-prompt-argv.test.ts` checks exact argv, transport, and cold-result eligibility. `tests/run-task-safety-routing.test.ts` and `tests/run-task-safety-base-drift.test.ts` check result shape, exit status, tokens, transport errors, resumed conversation ID, and durable crash routing. `tests/run-task-safety-providers.test.ts` checks the real fake-binary order and ship without agy. `tests/run-task-code-review.test.ts` moves HEAD and checks that both ranges and the stored SHA still reference the original change. Without a pin the late file appears in the diff. Its failure rows assert no foreman or artifacts. `tests/run-task-prompts.test.ts` checks exact range suffixes, role wording, and five new goldens. `tests/run-task-agy-config.test.ts` and `tests/cli.test.ts` pin environment, parser, and catalog outcomes. `tests/docs-refs-check.test.ts` pins findings exemptions. The retained agy reset case and inherited mixed wording check preserve branch behavior. The status validator row in `tests/run-task-validation.test.ts` confirms existing permissive parsing and passes without the new backend; agy-specific session persistence and compatibility are covered in `tests/agent-backend.test.ts` and `tests/task-cli.test.ts`. Iteration 2 added committed task context to the real-Git pinned-head fixture in `tests/run-task-code-review.test.ts`. It failed at aeca0b7 because the agy prompt listed the committed spec, then passed after the fix. It now executes the prompt’s Git command and verifies that the patch contains source but excludes both the task path and its text. The large-list test in `tests/agent-prompt-argv.test.ts` failed at aeca0b7 on the UTF-8 byte budget and now checks the kept prefix, exact omitted count, and filtered retrieval range. The fake-binary argv test also confirms a small list renders in full without a retrieval line. |
| Restatement sweep | Searched provider equality and accepted-values forms verbatim from AC-2 and AC-16. Also searched CANON_PROVIDER, cold-Codex, Codex CLI, either/both providers, review artifact names, and reset-spec-review. `docs/decisions.md:547` is the dated historical exception. `docs/BACKLOG.md:396` is a superseded entry. `docs/pipeline-invocations.md` is the telemetry log whose header refreshes from the edited skeleton. `tests/sync-canon-templates.test.ts:74` was preserved by rendering the cold prompt inside the authorized prompt module. Protected-doc and template diffs are in the task worktree. Iteration 2 also searched for “Switch an existing task”, “provider claude” near “mixed”, “Gemini, Aider”, “spec-blind prompt”, and effort suffix guidance. The provider switch and cold-list scope agree in `docs/pipeline-orchestrator.md` and `templates/docs/pipeline-orchestrator.md`. `docs/product-context.md` agrees with the adapter roadmap in `README.md`. The config docs describe the prefix check and the appended effort separately. The AC-2 and AC-16 reruns yielded the same raw-input and historical exceptions. |
| Sibling parity | Fresh and resumed headless agy, retry, and cold review use the same pinned flags. Interactive uses inherited stdio and saved settings. Init, doctor, and run check only assigned agent binaries. Doctor resolves the same agy families as run and performs a catalog-only check. Plain ship skips agy configuration and dependencies. Both task set and slot use validate backend compatibility. Cold branches share scope selection and the neutral record with Claude while preserving Codex's existing archive and argv. Full and delta Gemini ranges share the same pinned head across all lenses. The agy cold renderer is shared by full and delta. It omits top-level tasks paths from its inline list and uses one Git exclusion for both the patch and the fallback listing. Fallback listing disables rename detection so it includes both in-scope path names used by the counted list. The foreman’s range, Git range probes, and other provider routes use their existing inputs. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint on the final test files. |
| `npm run type-check` | Pass | TypeScript no-emit check. |
| `npm test` | Pass | 2513 passed, 2 skipped, 0 failed on Node 24.21.0. Used TMPDIR=/private/tmp and GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=pull.rebase GIT_CONFIG_VALUE_0=false. The two skips cover Linux-only Codex networking and a restricted linked-worktree Git write. The three affected regressions also passed in a focused run. |
| `npm run build` | Pass | The repeat build matched both bundle hashes. |
| `npm run sync-templates:check` | Pass | Managed files in sync. |
| `npm run docs-refs-check` | Pass | Repository refs clean. |
| `git diff --check` | Pass | Whitespace check. |

## Iteration 3 — addressing review round 2

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/agents/agy.ts` | Require terminal stdin and stdout before launching interactive agy. Fail with an actionable message if either is missing. |
| `tests/agent-prompt-argv.test.ts` | Supply a test terminal probe and retain the exact argv and stdin transport assertions. |
| `tests/run-task-safety-base-drift.test.ts` | Reproduce a stale approved verdict with interactive agy and piped stdio. Assert that canon rejects the launch and leaves the review incomplete. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Include both main-checkout config sections and document the interactive agy terminal prerequisite. |
| `docs/architecture.md` | Describe main-checkout sourcing for both the Codex and Gemini model sections. |
| `README.md` | Include both config sections in the worktree guidance and describe the agy terminal requirement. |
| `.canon/README.md`, `templates/.canon/README.md` | Document the interactive agy terminal requirement in the adopter guide. |
| `dist/orchestrator/run-task.js` | Rebuild the orchestrator with the interactive agy launch guard. |

### Findings addressed

- C5. The worktree guidance now directs operators to the main checkout for both the `codex` and `agy` sections. `docs/architecture.md:122`, `docs/pipeline-orchestrator.md:391`, `templates/docs/pipeline-orchestrator.md:391`.
- C6. Non-terminal interactive agy runs exit 1 before spawning the CLI or accepting a phase result. The regression pins the diagnostic, the absent agent launch, and the unchanged verdict and next phase. The passing terminal probe preserves the AC-7b pipe fixture. `src/orchestrator/agents/agy.ts:68`, `tests/run-task-safety-base-drift.test.ts:1954`.
- Optional nits from round 2 are deferred.

### Blockers

- [ambiguity] S1. The current interactive argv omits a conversation ID even when a stored session influences prompt selection. Round 2 leaves the choice of fresh prompt selection or interactive conversation addressing to a spec decision. The terminal guard only handles whether the launch can start.
- [ambiguity] S2. A pinned Gemini verdict may advance after the live head moves. Round 2 expressly reserves the verdict-time policy for a human decision. The reviewed head is still pinned for lens input and the round record. Recovery behavior for a moved head remains open.
- [ambiguity] S3. Round 2 defers the capped, artifact-excluding file-list wording and cold prompt location in the spec to the same amendment pass. The implementation and prior handoff describe the actual scope and placement. `tasks/gemini-provider/review.md`.

### AC deltas

- AC-7 and AC-7b. Valid interactive launches retain the same argv and inherited streams. The no-terminal launch fails before the agent runs.
- AC-9. The no-terminal interactive integration test pins the stale-verdict boundary alongside the existing headless failure cases.
- AC-16. Main-checkout config now names both model sections throughout the worktree guidance. The operator docs state the agy terminal prerequisite.
- AC-17. Repeat builds matched both bundle hashes. The CLI bundle still matches the reviewed commit.

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/pipeline-policy.test.ts`, `tests/agent-backend.test.ts`, `tests/task-cli.test.ts`, and `tests/completion.test.ts` pin literal provider, model, role, session, reset, and completion outcomes. A direct probe against the base's policy rejected Gemini. `tests/agent-prompt-argv.test.ts` checks exact argv, transport, and cold-result eligibility. `tests/run-task-safety-routing.test.ts` and `tests/run-task-safety-base-drift.test.ts` check result shape, exit status, tokens, transport errors, resumed conversation ID, and durable crash routing. `tests/run-task-safety-providers.test.ts` checks the real fake-binary order and ship without agy. `tests/run-task-code-review.test.ts` moves HEAD and checks that both ranges and the stored SHA still reference the original change. Without a pin the late file appears in the diff. Its failure rows assert no foreman or artifacts. `tests/run-task-prompts.test.ts` checks exact range suffixes, role wording, and five new goldens. `tests/run-task-agy-config.test.ts` and `tests/cli.test.ts` pin environment, parser, and catalog outcomes. `tests/docs-refs-check.test.ts` pins findings exemptions. The retained agy reset case and inherited mixed wording check preserve branch behavior. The status validator row in `tests/run-task-validation.test.ts` confirms existing permissive parsing and passes without the new backend; agy-specific session persistence and compatibility are covered in `tests/agent-backend.test.ts` and `tests/task-cli.test.ts`. Iteration 2 added committed task context to the real-Git pinned-head fixture in `tests/run-task-code-review.test.ts`. It failed at aeca0b7 because the agy prompt listed the committed spec, then passed after the fix. It now executes the prompt’s Git command and verifies that the patch contains source but excludes both the task path and its text. The large-list test in `tests/agent-prompt-argv.test.ts` failed at aeca0b7 on the UTF-8 byte budget and now checks the kept prefix, exact omitted count, and filtered retrieval range. The fake-binary argv test also confirms a small list renders in full without a retrieval line. Iteration 3 added the real no-TTY orchestration fixture in `tests/run-task-safety-base-drift.test.ts`. With the test applied to 31da4fb, fake agy launched and exited 0, canon recovered the prior Approved verdict, and the run advanced to plan. After the fix the fixture sees the terminal error and exit 1, no invocation marker, and the review still in progress with an empty verdict and plan pending. `tests/agent-prompt-argv.test.ts` supplies a passing probe only for interactive transport, verifying the same argv and inherited input. The headless cases still succeed with a false probe and observe EOF. |
| Restatement sweep | Searched provider equality and accepted-values forms verbatim from AC-2 and AC-16. Also searched CANON_PROVIDER, cold-Codex, Codex CLI, either/both providers, review artifact names, and reset-spec-review. `docs/decisions.md:547` is the dated historical exception. `docs/BACKLOG.md:396` is a superseded entry. `docs/pipeline-invocations.md` is the telemetry log whose header refreshes from the edited skeleton. `tests/sync-canon-templates.test.ts:74` was preserved by rendering the cold prompt inside the authorized prompt module. Protected-doc and template diffs are in the task worktree. Iteration 2 also searched for “Switch an existing task”, “provider claude” near “mixed”, “Gemini, Aider”, “spec-blind prompt”, and effort suffix guidance. The provider switch and cold-list scope agree in `docs/pipeline-orchestrator.md` and `templates/docs/pipeline-orchestrator.md`. `docs/product-context.md` agrees with the adapter roadmap in `README.md`. The config docs describe the prefix check and the appended effort separately. The AC-2 and AC-16 reruns yielded the same raw-input and historical exceptions. Iteration 3 searched the architecture, README, managed docs, and source for the Codex-only main-checkout exception and for interactive agy terminal instructions. `docs/architecture.md`, `docs/pipeline-orchestrator.md`, and `README.md` now describe both config sections under the main-checkout rule. The README, `.canon/README.md`, and the operator guide document the interactive stdin/stdout requirement. Both managed copies were synced. The config loader and `docs/patterns.md` already agreed. The AC-2 and AC-16 greps returned the same parser-input and historical exceptions. |
| Sibling parity | Fresh and resumed headless agy, retry, and cold review use the same pinned flags. Interactive agy requires terminal stdin and stdout, then uses inherited stdio and saved settings. Init, doctor, and run check only assigned agent binaries. Doctor resolves the same agy families as run and performs a catalog-only check. Plain ship skips agy configuration and dependencies. Both task set and slot use validate backend compatibility. Cold branches share scope selection and the neutral record with Claude while preserving Codex's existing archive and argv. Full and delta Gemini ranges share the same pinned head across all lenses. The agy cold renderer is shared by full and delta. It omits top-level tasks paths from its inline list and uses one Git exclusion for both the patch and the fallback listing. Fallback listing disables rename detection so it includes both in-scope path names used by the counted list. The foreman’s range, Git range probes, and other provider routes use their existing inputs. Iteration 3’s pre-launch error exits through the existing CLI failure path, so phase evidence recovery cannot run for a refused launch. The terminal probe runs only for interactive agy. Codex and Claude keep their existing launch paths, and agy phase, retry, and cold review headless paths still run without a TTY. The config documentation keeps docs freshness and ship settings on the active-checkout rule and directs Codex and Gemini model configuration to the main checkout. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint. |
| `npm run type-check` | Pass | TypeScript no-emit check. |
| `npm test` | Pass | 2514 passed, 2 skipped, 0 failed on Node 24.21.0. Used TMPDIR=/private/tmp and the process-only Git config override GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=pull.rebase GIT_CONFIG_VALUE_0=false. The skips were Linux-only Codex networking and a restricted linked-worktree Git write. The five affected cases also passed in a focused run. |
| `npm run build` | Pass | Repeat build matched the two bundle hashes. |
| `npm run sync-templates:check` | Pass | Managed files in sync. |
| `npm run docs-refs-check` | Pass | Repository refs clean. |
| `git diff --check` | Pass | Whitespace check. |

## Iteration 4 — addressing review round 3

### Changes

| File | What Changed |
|---|---|
| `src/orchestrator/prompts/index.ts` | Pass the same task pathspec to the cold-Gemini and foreman renderers. |
| `src/orchestrator/prompts/templates/code-review-foreman.md` | Give cold-Claude filtered pinned retrieval commands and keep the anchored lens's full pinned range. |
| `tests/run-task-prompts.test.ts` | Assert the exact anchored and cold-Claude commands in full, truncated-full, and delta prompts. |
| `tests/run-task-prompts.golden.json` | Refresh only the two Gemini foreman snapshots. |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Include Gemini's `agy` section in the main-checkout validation guidance and keep the plain ship exception explicit. |
| `dist/orchestrator/run-task.js` | Rebuild with the foreman prompt changes. |

### Findings addressed

- C7. Gemini's truncated-full instructions give the anchored lens the full pinned diff and cold-Claude the same range with the top-level task directory excluded. Cold-Claude's Gemini-only follow-up command applies that pathspec in both full and delta rounds.
- F1. The operator guide and its mirror now describe main-checkout validation of both model sections. The `agy` check applies to Gemini runs and plain `--ship` skips both checks.

### Blockers

- [ambiguity] S1. Should a stored agy session select a fresh interactive prompt or address that conversation? Round 3 reserves that decision for the spec amendment or explicit risk acceptance. This iteration preserves the current interactive routing.
- [ambiguity] S2. Should a verdict park, retry, or advance when live HEAD moves after the review pin? Round 3 reserves the verdict-time policy and the anchored charter's live-HEAD command for a human decision. The charter paths `.claude/agents/code-review-anchored.md` and `templates/.claude/agents/code-review-anchored.md` are outside Affected Files.
- [ambiguity] S3. Should the spec describe the capped, task-excluding cold-Gemini file list and its inline prompt location? Round 3 defers that wording to the same spec amendment.
- [ambiguity] S4. Should the shared delta instructions and the injected diff exclude committed task artifacts for every cold lens? Round 3 reserves the shared behavior for a human decision because a cross-provider fix would change surfaces protected by AC-4. This iteration applies the exclusion to the Gemini-only commands identified by C7. F1's related docs omissions remain assigned to that amendment.

### AC deltas

- AC-11. The new exclusions preserve the pinned range and add a pathspec to three Gemini-only cold-Claude retrieval commands.
- AC-4. All existing mixed and Claude prompt snapshots match main. Only two Gemini foreman snapshots changed in this iteration.
- AC-16. The adopter-facing main-checkout guidance and its mirror now name the Gemini model section in both relevant paragraphs.
- AC-17. The generated orchestrator bundle includes the prompt change.

### Self-Check

| Check | Evidence |
|---|---|
| Test integrity | `tests/pipeline-policy.test.ts`, `tests/agent-backend.test.ts`, `tests/task-cli.test.ts`, and `tests/completion.test.ts` pin literal provider, model, role, session, reset, and completion outcomes. A direct probe against the base's policy rejected Gemini. `tests/agent-prompt-argv.test.ts` checks exact argv, transport, and cold-result eligibility. `tests/run-task-safety-routing.test.ts` and `tests/run-task-safety-base-drift.test.ts` check result shape, exit status, tokens, transport errors, resumed conversation ID, and durable crash routing. `tests/run-task-safety-providers.test.ts` checks the real fake-binary order and ship without agy. `tests/run-task-code-review.test.ts` moves HEAD and checks that both ranges and the stored SHA still reference the original change. Without a pin the late file appears in the diff. Its failure rows assert no foreman or artifacts. `tests/run-task-prompts.test.ts` checks exact range suffixes, role wording, and five new goldens. `tests/run-task-agy-config.test.ts` and `tests/cli.test.ts` pin environment, parser, and catalog outcomes. `tests/docs-refs-check.test.ts` pins findings exemptions. The retained agy reset case and inherited mixed wording check preserve branch behavior. The status validator row in `tests/run-task-validation.test.ts` confirms existing permissive parsing and passes without the new backend; agy-specific session persistence and compatibility are covered in `tests/agent-backend.test.ts` and `tests/task-cli.test.ts`. Iteration 2 added committed task context to the real-Git pinned-head fixture in `tests/run-task-code-review.test.ts`. It failed at aeca0b7 because the agy prompt listed the committed spec, then passed after the fix. It now executes the prompt’s Git command and verifies that the patch contains source but excludes both the task path and its text. The large-list test in `tests/agent-prompt-argv.test.ts` failed at aeca0b7 on the UTF-8 byte budget and now checks the kept prefix, exact omitted count, and filtered retrieval range. The fake-binary argv test also confirms a small list renders in full without a retrieval line. Iteration 3 added the real no-TTY orchestration fixture in `tests/run-task-safety-base-drift.test.ts`. With the test applied to 31da4fb, fake agy launched and exited 0, canon recovered the prior Approved verdict, and the run advanced to plan. After the fix the fixture sees the terminal error and exit 1, no invocation marker, and the review still in progress with an empty verdict and plan pending. `tests/agent-prompt-argv.test.ts` supplies a passing probe only for interactive transport, verifying the same argv and inherited input. The headless cases still succeed with a false probe and observe EOF. Iteration 4 strengthened the full and delta foreman case in `tests/run-task-prompts.test.ts`. On e171f63 the new full follow-up assertion failed because the cold-Claude command lacked the task pathspec. The passing test now pins the filtered full and delta follow-up commands, the filtered cold-Claude truncated-full command, and the unfiltered anchored range. A key-by-key check of `tests/run-task-prompts.golden.json` confirms that this round changed only the two Gemini foreman snapshots and that all 27 keys from main still match. |
| Restatement sweep | Searched provider equality and accepted-values forms verbatim from AC-2 and AC-16. Also searched CANON_PROVIDER, cold-Codex, Codex CLI, either/both providers, review artifact names, and reset-spec-review. `docs/decisions.md:547` is the dated historical exception. `docs/BACKLOG.md:396` is a superseded entry. `docs/pipeline-invocations.md` is the telemetry log whose header refreshes from the edited skeleton. `tests/sync-canon-templates.test.ts:74` was preserved by rendering the cold prompt inside the authorized prompt module. Protected-doc and template diffs are in the task worktree. Iteration 2 also searched for “Switch an existing task”, “provider claude” near “mixed”, “Gemini, Aider”, “spec-blind prompt”, and effort suffix guidance. The provider switch and cold-list scope agree in `docs/pipeline-orchestrator.md` and `templates/docs/pipeline-orchestrator.md`. `docs/product-context.md` agrees with the adapter roadmap in `README.md`. The config docs describe the prefix check and the appended effort separately. The AC-2 and AC-16 reruns yielded the same raw-input and historical exceptions. Iteration 3 searched the architecture, README, managed docs, and source for the Codex-only main-checkout exception and for interactive agy terminal instructions. `docs/architecture.md`, `docs/pipeline-orchestrator.md`, and `README.md` now describe both config sections under the main-checkout rule. The README, `.canon/README.md`, and the operator guide document the interactive stdin/stdout requirement. Both managed copies were synced. The config loader and `docs/patterns.md` already agreed. The AC-2 and AC-16 greps returned the same parser-input and historical exceptions. Iteration 4 searched for “for the omitted remainder,” “for any follow-up diff retrieval,” “top,exclude)tasks,” and the old Codex-only config sentence. Both operator guides now agree with the startup and backend-resolution code. Round 3 assigns the shared ranges, injected diff, anchored charter restatement, and other F1 docs to the S1–S4 decision. The anchored charter and its mirror are outside Affected Files. The AC-2 and AC-16 searches yielded the same parser-input and historical exceptions. |
| Sibling parity | Fresh and resumed headless agy, retry, and cold review use the same pinned flags. Interactive agy requires terminal stdin and stdout, then uses inherited stdio and saved settings. Init, doctor, and run check only assigned agent binaries. Doctor resolves the same agy families as run and performs a catalog-only check. Plain ship skips agy configuration and dependencies. Both task set and slot use validate backend compatibility. Cold branches share scope selection and the neutral record with Claude while preserving Codex's existing archive and argv. Full and delta Gemini ranges share the same pinned head across all lenses. The agy cold renderer is shared by full and delta. It omits top-level tasks paths from its inline list and uses one Git exclusion for both the patch and the fallback listing. Fallback listing disables rename detection so it includes both in-scope path names used by the counted list. The foreman’s range, Git range probes, and other provider routes use their existing inputs. Iteration 3’s pre-launch error exits through the existing CLI failure path, so phase evidence recovery cannot run for a refused launch. The terminal probe runs only for interactive agy. Codex and Claude keep their existing launch paths, and agy phase, retry, and cold review headless paths still run without a TTY. The config documentation keeps docs freshness and ship settings on the active-checkout rule and directs Codex and Gemini model configuration to the main checkout. Iteration 4 shares one pathspec between the cold-Gemini prompt and Gemini-only cold-Claude command rendering. The exclusion reaches the truncated-full remainder plus the full and delta follow-up commands. Anchored commands still span the entire pinned range. Shared delta and injected-diff paths retain the behavior under review in S4. The corresponding mixed and Claude prompt snapshots match main. |

### Re-run validation

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | Pass | Type-aware lint. |
| `npm run type-check` | Pass | TypeScript no-emit check. |
| `npm test` | Pass | 2,514 passed, 2 skipped, 0 failed on Node 24.21.0. Used TMPDIR=/private/tmp and the process-only Git config override GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=pull.rebase GIT_CONFIG_VALUE_0=false. The skips were Linux-only Codex networking and a restricted linked-worktree Git write. Gemini's fake-binary pipeline passed. All 83 prompt tests also passed in a focused run. |
| `npm run build` | Pass | Repeat build matched both bundle hashes. The CLI bundle matches HEAD. |
| `npm run sync-templates:check` | Pass | Managed files in sync. |
| `npm run docs-refs-check` | Pass | Repository references resolve. |
| `git diff --check` | Pass | Whitespace check. The union of Changes tables covers all 74 paths committed against main and all seven current source, docs, and build paths. |
