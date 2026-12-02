# Spec: gemini-provider — Add a gemini provider that runs agy (Antigravity CLI)

> Written by: Claude | Review by: spec reviewer
> Status: draft

## Problem

canon supports two providers: `mixed` (Claude authors, plans, reviews and runs QA; Codex reviews specs, implements and supplies the cold code-review lens) and `claude` (every role on Claude Code). There is no way to use Google's Gemini models, which the roadmap lists as a future adapter (`docs/product-context.md` §Roadmap, README "Phase 2"). Google's Antigravity CLI (binary `agy`) runs Gemini 4 models headlessly.

The backend layer is close to supporting a third CLI: phases dispatch by role through `AgentBackend` (`src/orchestrator/agents/backend.ts`), providers are role presets (`roleAssignmentFor` in `src/lib/pipeline-policy.ts`), and sessions carry a backend tag (`session_backends`). But about twenty sites are two-valued, where "not `claude`" means Codex. Examples: dispatch (`agentBackendFor`), role naming and tool examples in prompts (`roleHolder`, `toolExamples` in `src/orchestrator/prompts/index.ts`), `implementationStartup`, the `mixedProvider` template flag, retry and park text in `main.ts`, the untagged-session fallback in `storedSessionBackend`, the install hint in `src/cli/deps.ts`, the reset-spec-review clear in `src/task/index.ts`, and the `lastCodexExitStatus` tracking keyed on the literal `'codex'`. Adding a provider value without fixing them would silently give it Codex behavior.

### Verified agy CLI facts (agy 1.5.21–1.5.22, this session)

- **Headless output.** `agy --output-format stream-json --model <id> -p <prompt>` prints NDJSON.
  - The first event is `{"event":"init","conversation_id":…}`.
  - Progress arrives as `{"event":"step_update","step_update":{step_type, state, tool_name?, …}}`.
  - The last event is `{"event":"result","result":{status:"SUCCESS"|"ERROR", response, error?, usage:{total_tokens,…}}}`.
  - `-p` must come last, immediately before the prompt. `-p --output-format …` takes the flag as the prompt and errors.
- **Resume.** `--conversation <id>` (placed before `-p`) continues a session. A resumed session recalled earlier context and kept the same conversation id.
- **Other flags.** `--prompt-interactive` (alias `-i`), `--dangerously-skip-permissions` and `--settings` (session-only settings JSON) are listed in `agy --help`. `agy --version` prints the version.
- **Interactive needs a terminal.** Launched with `--prompt-interactive`, stdin disconnected and a new session, agy 1.5.22 reported it could not open `/dev/tty` and exited 0 (spec_review probe, empty prompt).
- **Models.** `agy models` lists ids with the effort encoded:
  - `gemini-4-neon-{low,medium,high,xhigh}`
  - `gemini-4-hydrogen-{low,medium,high,xhigh}`
  - `gemini-4-carbon-{low,medium,high}`
  - plus Claude and orchestrator ids.

  The list depends on the account's subscription. `--effort` is unreliable: it was rejected for `gemini-4-neon` in plan mode, accepted without `--mode`, and that bad pairing failed mid-run. Use full ids and never pass `--effort`.
  - *Documented, not observed* (Google's headless model-selection reference, cited by spec_review): the interactive UI can fall back to another model when the requested id is unknown. So in an interactive run the model agy actually uses can differ from the `--model` canon passes.
- **Permissions.** Print mode inherits the operator's agy permission settings.
  - *Observed:* on this machine the init event reported `permission_mode: "always-proceed"` with no flags. With session-only `--settings '{"toolPermission":"request-review"}'` it reported `request-review`; adding `--dangerously-skip-permissions` to the same command reported `always-proceed`. So the effective mode depends on each operator's settings unless canon passes the flag.
  - *Documented, not observed:* a tool action that needs approval in headless mode is soft-denied: the run continues, exits 0 and prints a notice to stderr. Deny rules apply in every mode, including with `--dangerously-skip-permissions`. (A probe under `request-review` asking for one shell command still produced the file, so no soft-deny was reproduced.)
  - There is no enforced write sandbox.
- **Execution modes.** `--mode` accepts `accept-edits`, `auto` and `plan` (`agy --help`). Execution mode is separate from tool permission.
  - *Documented, not observed:* headless runs inherit the saved `agentMode`. Without one, agy starts in `auto` where the account allows it (it needs the terminal sandbox and a personal account) and in the mode named `default` otherwise. `plan` prepends a planning instruction and outlines steps before writing code. `--mode` overrides the saved mode for one run. Google's headless docs advise passing `--mode` to pin a mode in CI.
  - *Observed (this session, Hydrogen low, `--dangerously-skip-permissions`):* `--mode accept-edits` is accepted alongside session-only settings `--settings '{"agentMode":"plan"}'` (a stand-in for a saved plan mode; no saved setting was changed). A one-line "create hello.txt now" prompt wrote the file in all three runs: session-only plan alone, session-only plan plus `--mode accept-edits`, and `--mode plan`. So plan mode did not block a small imperative write. Whether it turns a full implement prompt into a plan was not tested, and the `init` event does not report the mode.
  - *Observed:* the pinned headless argv (`--dangerously-skip-permissions --mode accept-edits`) plus session-only `--settings '{"toolPermission":"request-review"}'` reported `permission_mode: "always-proceed"` and ran a shell command without asking. So under the skip flag, `accept-edits` does not ask before terminal commands even when the operator's tool permission is `request-review`.
- **Sign-in.** *Documented:* headless runs use cached credentials from one interactive sign-in. An unauthenticated headless run exits with an `authentication required` error. There is no documented status command. *Observed:* the spec_review probe saw `agy models` exit 0 and list every default id while stderr said agy was not logged in. So a successful listing does not prove sign-in.
- **Failure.** A server-side error ends the run with a `result` event of status `ERROR` and a non-zero exit. Three Gemini 4 Neon review runs ended this way (`NOT_FOUND (code 404)`) after 100–380 s of normal work. Gemini 4 Hydrogen completed every run.
  - *Documented:* the `result.status` values are `SUCCESS`, `ERROR`, `CANCELED`, `INTERRUPTED`, `INVALID`, `WAITING` and `RUNNING`. The docs map only success to exit 0 and failure to non-zero; they give no per-status exit table.
- **Cold review.** agy has no review subcommand. A prompt-based prototype ran on commit 832d7e3 with Hydrogen high. It gave agy the merge base and changed-file list, told it not to modify files, and asked for Codex's `[P1-3] title — path:line` format. It returned one usable finding in 239 s. Codex `exec review` found five P2s on the same diff; one was shared.

## Decision

Add a third provider, **`gemini`**. Its role preset keeps Claude on author, reviewer and QA, and runs the **`agy`** backend for spec_reviewer, implementer and cold_reviewer. It is the `mixed` preset with agy in Codex's place.

1. **Provider and backend values.** `Provider` accepts `gemini` everywhere it accepts `mixed` and `claude`: `CANON_PROVIDER`, `canon task new` pins, `canon task set <id> provider`, bundle resolution, shell completions, and error text listing accepted values. `AgentBackendId` gains `agy`.
2. **One rule for behavior branches.** At every site in `src/` that branches on a provider or backend value, `gemini`/`agy` takes the **mixed/Codex branch**. There are four exceptions, which take the gemini-specific behavior listed:
   - **Display naming.** Role names, tool examples and cold-lens labels say "Gemini" / "cold-Gemini".
   - **Implementer startup.** No sandbox claim; the orchestrator owns commits.
   - **The guardrail-retry instruction.** It must not tell agy to commit.
   - **Park and crash messages.** The park hint names agy sign-in or model availability rather than Codex credits, and the non-zero-exit warnings and crashed-spec_review park reason name agy rather than Codex.
   - **Review ranges in code_review.** In a gemini round every diff range given to any lens ends at the pinned head SHA (Decision §4 *Pinned round*). mixed and claude keep today's live-`HEAD` ranges.

   So for gemini:
   - spec_review re-review detection, park-resume detection, failed-session retention on park, and resume startup stripping behave as in mixed.
   - `canon task reset-spec-review` keeps a stored agy spec_reviewer session, as it keeps a Codex one, so the next review resumes it with the re-review prompt.
   - The crashed-review park tracks agy exit codes as it tracks Codex's.
   - Phase recovery is the existing ladder, unchanged: when a phase is not done after the run, evidence advance from the artifact, then one resumed-session retry, then stop for human review; an incomplete spec_review after a failed run parks first. A non-zero agy exit after `init` stores the session, so the one-shot retry resumes it with `--conversation`.

   Each such site becomes a `switch` with a `never` exhaustiveness check, or a lookup in a `Record<Provider, …>` / `Record<AgentBackendId, …>` table. Neither form type-checks when a value is missing.
3. **agy adapter.** A new backend runs `agy` in the active checkout with the resolved full model id and the prompt.
   - **Headless runs** (every non-interactive phase run, retry and cold review) are detached subprocesses with stdin ignored. They pass `--output-format stream-json`, `--dangerously-skip-permissions` (the same permission policy the Claude adapter's headless runs use) and `--mode accept-edits`. agy's own deny rules still apply.
   - **Interactive runs.** `canon run -I` opens `agy --prompt-interactive` with the prompt, attached to the operator's terminal (stdin, stdout and stderr inherited, not detached), as the Codex interactive path does. It passes no permission or mode flag, so the operator's saved agy settings decide whether agy asks before tool use and which mode it starts in; the operator can change either in the session. agy's interactive UI can fall back to another model when the requested id is unknown (documented), so canon controls only the requested model; the docs tell the operator to check that the model agy shows is the one canon requested. canon adds no fallback of its own.
   - **Sessions.** It resumes with `--conversation <id>` and captures the session id from the `init` event.
   - **Output and metrics.** The agent text comes from the final `result.response`. It records one metrics row with tokens from `result.usage.total_tokens`, and prints live progress ticks for agy tool steps.
   - **Success is explicit.** A headless run succeeded only when the stream carried a `result` event with status `SUCCESS` and the child exited 0. A run that exits 0 without one (no `result` event, an unparseable one, or any other status) warns and is reported to routing as a non-zero exit. A non-zero child exit is reported as that exit code whatever the `result` said.
   - **Failure semantics** otherwise match Codex. Spawn error, stall or signal throw `AgentSessionError`. A failed run as defined above warns and returns a non-zero exit code without throwing, so the existing "verify phase completion via status.json" path, recovery ladder and crashed-spec_review park apply.
   - **Prompts.** Non-interactive runs get the same headless block text Codex gets.
   - **Mode.** Every headless run, for every role, pins `--mode accept-edits`, so a saved `agentMode` such as `plan` cannot change what an unattended run does. `accept-edits` is chosen over `auto` because `auto` is unavailable on business and enterprise accounts. With `--dangerously-skip-permissions`, `accept-edits` runs commands without asking (observed, see Problem). The cold review's read-only rule stays prompt-only, as the Human read-only call chose.
   - **Denied bookkeeping.** If an operator deny rule blocks `canon task phase` or another bookkeeping command, the run can still exit 0 with `SUCCESS` while the phase is not done. That case takes the existing ladder (evidence advance, one resumed retry, stop for human review); this task adds no new handling for it.
4. **Cold review.** In `code_review` for `gemini`, the orchestrator runs one agy cold review per invocation (one per bundle) before the Claude foreman. The hard-fail rule is the same as cold-Codex: no completed review means the phase parks before any Claude session.
   - **Pinned range.** The phase already pins the reviewed head SHA before any review runs. Before launching agy, the orchestrator also resolves the range's base to a commit SHA: the merge base of the branch base and the pinned head in full scope, or the previous round's reviewed SHA in delta scope. The prompt names that exact base-SHA-to-head-SHA range, the changed-file list is computed from the same range, and the round record's reviewed SHA is the same pinned head. Nothing in the agy cold review refers to the live `HEAD` or a branch name. If the base cannot be resolved to a SHA, the agy cold review counts as not completed, so the hard-fail rule parks the phase; it never falls back to a branch name. Only full scope resolves a merge base; delta scope's base is the previous reviewed SHA, which scope selection already verified exists. The round record's format and its existing `base` field are unchanged. The Codex cold review's argv is unchanged.
   - **Pinned round.** In a gemini round, every lens reviews the same pinned head, and each lens keeps its scope. The foreman prompt's injected full diff, its delta diff (already computed from the pinned head today), and every diff range the foreman prompt tells itself or a Claude lens to retrieve end at the pinned head SHA, never at the live `HEAD`. Full-range instructions keep today's `<base branch>...<end>` form with the pinned SHA as the end, so the foreman needs no merge-base resolution and gains no new failure path (moving the base branch forward does not change the merge base with a pinned head). Delta-range instructions are `<delta base>..<pinned SHA>`. In a delta round the anchored lens still gets the full range and the cold-Claude lens the delta, as today. The foreman's statement of what cold-Gemini reviewed names the same pinned range. This covers diff ranges only: lenses that open files for context read the live worktree, as today. mixed and claude rounds are unchanged, so their prompts stay byte-identical.
   - **Prompt.** The prompt is spec-blind. It names the pinned range and lists the changed files. It tells the agent to inspect that range by its SHAs, not to read `tasks/` and not to modify files, and asks for Codex's finding format.
   - **Records.** Review scope uses the existing neutral round record (`review-round-N.md`, as claude mode writes), so the delta-scope lookup is unchanged. The findings go to `review-cold-agy.md` (latest) and a numbered `review-cold-agy-run-N.md`. Neither carries a parsed header, and the delta-scope lookup never reads them.
   - **Stale files.** A gemini round removes a stale `review-cold-codex.md`, as claude mode does today. A mixed or claude round removes a stale `review-cold-agy.md`.
   - **Foreman.** The foreman template renders its cold-lens blocks for gemini with the label "cold-Gemini" and no Codex wording.
5. **Models.** An agy matrix mirrors the Codex matrix's built-in cells: same phases, sizes and efforts. Codex mini cells use the light family and Codex full cells use the strong family. The matrix does not read `codex.implement_effort`.
   - **Ids.** The resolved id is `<family>-<effort>`.
   - **Defaults.** Light is `gemini-4-hydrogen`; strong is `gemini-4-neon`.
   - **Overrides,** in precedence order:
     1. env `AGY_MODEL_LIGHT` / `AGY_MODEL_STRONG` (blank means unset);
     2. `.canon/config.json` `agy.models.light` / `agy.models.strong`, read from the main checkout only (as the `codex` section is);
     3. the defaults.
   - **Gemini families only.** An override must name a Gemini family: a value that starts with `gemini-`. Any other value (for example `claude-opus-5-5`, which agy's catalog also serves) is rejected with an error naming the env variable or config key, at gemini run startup and in doctor, even when agy's catalog lists the resolved id. This keeps the "Gemini" and "cold-Gemini" labels true and keeps the cross-family review the provider promises. A malformed or blank config value is rejected the same way, as with the `codex` section.
   - **Efforts.** Valid agy efforts are `low`, `medium`, `high` and `xhigh`.
   - **Validation timing.** The `agy` section is validated only when the run's provider is `gemini`, and by doctor when the provider setting is `gemini`. The config whitelist accepts the `agy` key for every provider.
6. **Environment checks.** With provider `gemini`, `canon init`, `canon doctor` and run startup require the `agy` binary, with an install hint for the Antigravity CLI.
   - **Model check (catalog presence only).** Doctor runs `agy models`. It fails, naming each id and the override that changes it, when any id the gemini matrix can resolve to is not listed, and it fails when the command exits non-zero. A passing check says the ids are listed in agy's model catalog; it does not claim the operator is signed in, because a signed-out `agy models` can still list them. Doctor's passing message says so and tells the operator to sign in once with an interactive `agy` session.
   - **Sign-in failures** surface on the first agy run as a failed run, which takes the existing ladder; the park hint already names agy sign-in.
   - **Codex checks.** The Codex binary, project-trust and sandbox-network checks do not run for `gemini`.
   - **`--ship`.** Plain `canon run --ship` (no `--dry-run`) still resolves no provider and runs no agy check.
   - **Other providers.** `mixed` and `claude` behave as today, with no agy checks.

## Judgment Calls

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| Roles agy takes | Full `gemini` provider: agy on spec_reviewer, implementer, cold_reviewer | agy as an extra cold lens only | Operator wants Gemini implementing, not only reviewing; the `claude` provider already runs an unsandboxed implementer | `Human` |
| Model selection | Family + effort matrix mirroring Codex, light Hydrogen / strong Neon | One model (Hydrogen) everywhere until measured | Keeps the size matrix shape; ids vary by account so families are overridable | `Human` |
| Read-only enforcement for agy | Default mode for every role; cold-review prompt says don't modify; no snapshot check | `--mode plan` plus before/after `git status` hard-fail | Operator chose simplicity; plan mode is behavioral and doesn't enforce anything. "Default mode" here means no read-only mode; the headless execution mode is pinned by the *Headless execution mode* row | `Human` |
| Naming | Provider `gemini`, backend id `agy` | `agy` for both | Users choose by model family; backend ids name binaries (as `codex` does), and `gemini` is the old Gemini CLI's binary | `Human` |
| Branch rule | gemini takes the mixed/Codex branch except naming, implementer startup, retry commit text, park and crash messages, and code_review ranges pinned to the reviewed head | Decide each site individually, or take the Claude branch where agy has no sandbox | One rule the plan and review can check; agy's lifecycle (warn-and-return CLI, resumable session) matches Codex, while its lack of a sandbox only matters to the startup and commit text | `Author` |
| Headless permission policy | Pass `--dangerously-skip-permissions` on every headless run; none on interactive | Inherit the operator's agy settings and document the allow rules canon needs | Settings vary by machine (observed `always-proceed` here, `request-review` under other settings), and a soft-denied `canon task phase` exits 0 and looks like an agent skipping bookkeeping; the Claude adapter's headless runs already pass the same flag. It does not widen the cold lens beyond what the Human read-only call accepted, which assumed `always-proceed` | `Author` |
| Reset keeps the agy spec_reviewer session | Keep it, as mixed keeps Codex's | Clear it, as claude does | Follows the single branch rule; agy resumes sessions like Codex, and the re-review prompt already tells a resumed reviewer to re-read the spec fresh | `Author` |
| Success signal | `SUCCESS` result plus exit 0; anything else is a failed run | Trust the exit code alone, as the Codex adapter does | agy documents seven terminal statuses and no per-status exit table, so an exit 0 without `SUCCESS` would skip the crashed-spec_review park and allow recovery from a prior round's verdict | `Author` |
| Recovery after a failed agy run | Existing ladder (evidence advance, one resumed retry, crash park) applies unchanged | No retry after any agy failure | Same rule as Codex; a gemini-only exception would add a branch the single rule avoids | `Author` |
| Cold-review records | Neutral `review-round-N.md` for scope plus unparsed agy findings files | A third header-parsed family (`review-cold-agy-run-N.md`) in the delta lookup | Leaves the delta-scope, malformed and conflict logic that mixed depends on untouched | `Author` |
| Config keys | `light`/`strong` families with `AGY_MODEL_LIGHT`/`AGY_MODEL_STRONG` | Reuse Codex's `mini`/`full` names | agy values are families, not models; distinct names avoid implying Codex semantics | `Author` |
| Implement effort config | Fixed built-in efforts; no `agy.implement_effort`, and `codex.implement_effort` is not read | Mirror `codex.implement_effort`, or share it | Keeps v1 small and keeps Codex tuning from silently changing gemini | `Author` |
| Doctor on unlisted ids | Fail naming each id and its override | Warn, or fail only for light-family ids | A gemini task that reaches a missing id parks mid-pipeline; failing early with the override name is cheaper than a park | `Author` |
| Interactive `-I` | Supported via `agy --prompt-interactive` | Refuse `-I` for gemini | Same operator surface as Codex at little cost | `Author` |
| Task shape | One task including the "not claude means Codex" refactor | Separate no-behavior-change prefactor task | Operator approved one task; AC-3 and AC-4 guard the refactor inside it | `Author` |
| agy failure semantics | Warn-and-return a non-zero exit on failure, like Codex | Throw like Claude | Reuses the existing crashed-review park and status.json verification paths unchanged | `Author` |
| Interactive transport | Inherit the terminal, as Codex interactive does | Headless transport for every run | agy cannot open `/dev/tty` with stdin disconnected in a new session, so `-I` needs the inherited terminal | `Author` |
| Headless execution mode | Pin `--mode accept-edits` on every headless run; interactive inherits the operator's mode | Inherit the saved `agentMode` and document "don't save `plan`" as a prerequisite | Google documents that headless runs inherit `agentMode` and that `--mode` overrides it per run; a saved `plan` could make an unattended implementer return a plan. `accept-edits` works on every account type, unlike `auto`. This narrows the Human read-only row's "default mode" wording to a pinned edit-capable mode; it adds no read-only enforcement, which that row declined | `Author` |
| Override families | Overrides must name a `gemini-` family; anything else is rejected at gemini startup and in doctor | Accept any family agy's catalog lists, and relabel the lenses by the resolved family | agy also serves Claude ids, so a free override could run three Claude lenses labeled cold-Gemini and drop the cross-family review the provider exists for | `Author` |
| Doctor's model check | Catalog presence only, with a message that says so and a sign-in instruction | A throwaway `agy -p` probe in doctor to confirm sign-in | A signed-out `agy models` was observed listing every id, and no status command is documented; a probe run costs quota and time on every doctor. Sign-in failures still surface on the first run through the existing ladder | `Author` |
| Which agy settings canon owns | canon pins the model, the permission flag and the mode on headless runs; every other saved agy setting (sandbox, agent, MCP servers, plugins, deny rules) is the operator's | Pin every setting that affects a run through `--settings` | The two pinned settings are the ones that change whether an unattended run can finish its work; pinning more overrides operator configuration canon has no reason to own, and the docs name the rest as operator-owned | `Author` |
| Cold-review range | Resolve base and head to SHAs before launch and name that range in the prompt | Tell agy to diff the base against `HEAD` | `docs/patterns.md` "Bind a gate or record to the state the action actually used": the record's reviewed SHA must describe what the reviewer saw | `Author` |
| Which lenses the pin covers | Pin the whole gemini round: agy and every foreman diff range and retrieval instruction end at the pinned head | Pin every provider's foreman too, or pin agy alone | Pinning agy alone lets the Claude lenses approve a newer head using cold-Gemini findings for an older one. Pinning mixed and claude would change their prompts and goldens, which the "Existing providers" non-goal rules out, and mixed's Codex lens would still read live `HEAD`. The mixed/claude gap is recorded as a follow-up | `Author` |
| Foreman full-range form | Keep `<base branch>...<pinned SHA>` | Reuse the resolved merge-base SHA in every foreman range | Needs no extra resolution and adds no failure path; it equals the agy range unless the base branch is rewritten (moving it forward does not change the merge base) | `Author` |

## Non-Goals

- **Other provider shapes.** No Codex-only mode, and no per-role backend mixing (for example Codex implementing while agy runs the cold review). `parseProvider` still rejects any value outside `mixed`, `claude` and `gemini`.
- **Richer agy integration.** No `agy acp`, no brokering of agy's permission requests, no `--settings`, no `--sandbox`, no `--effort`, and no `--mode` value other than `accept-edits` on headless runs. The only permission flag is `--dangerously-skip-permissions` on headless runs.
- **Other agy settings.** canon pins only the model, `--dangerously-skip-permissions` and `--mode accept-edits` on headless runs. Every other saved agy setting (sandbox, agent, MCP servers, plugins, deny rules) stays operator-owned and unread.
- **Sign-in probing.** Doctor does not confirm agy sign-in (no probe run, no `agy usage`).
- **Codex cold-review range and mixed/claude foreman ranges.** The Codex cold review keeps its current argv, and mixed and claude foreman prompts keep their live-`HEAD` ranges; pinning them is out of scope.
- **Worktree reads.** The pin covers diff ranges only. Lenses that open files for context still read the live worktree.
- **New recovery.** No recovery beyond the existing ladder: no fresh-session relaunch after a failed agy run, no canon-initiated model fallback (for example Neon to Hydrogen), and no fallback to another backend. agy's own interactive model fallback is agy behavior canon neither adds nor blocks. Doctor does not inspect agy deny rules.
- **Existing providers.** No change to behavior, defaults, prompts or record files for `mixed` or `claude`. The only exception is removing a stale `review-cold-agy.md`, a file only a gemini round creates. `mixed` stays the default provider.
- **Provenance and allowlist.** No change to the canon provenance stamp in `status.json`, and no change to the doctor's recommended permission allowlist. Canon spawns agy itself; agents don't call it through Bash.
- **Prompt tuning.** No Gemini-specific prompt tuning beyond naming and the startup block.
- **Quality data.** No benchmarking Gemini against Codex, and no matrix changes based on quality data.
- **The old CLI.** No support for the old Gemini CLI (`gemini` binary).

## Acceptance Criteria

- [ ] AC-1: Provider parsing and preset.
  - `parseProvider` accepts `mixed`, `claude` and `gemini`, and rejects anything else with an error listing all three.
  - `roleAssignmentFor('gemini')` maps author/reviewer/qa → `claude` and spec_reviewer/implementer/cold_reviewer → `agy`.
  - `requiredAgentBackends` of that assignment is `{claude, agy}`.
  - `providerRunsColdLens` is true for `mixed` and `gemini`, false for `claude`.

  Verify: new rows with literal expectations in `tests/pipeline-policy.test.ts`; existing rows unchanged.
- [ ] AC-2: Exhaustive branches (structural). Every provider/backend branch named in Decision §2 is a `never`-checked `switch` or an exhaustive `Record<Provider|AgentBackendId, …>` lookup.

  Verify: run `grep -rnE "[!=]==\s*'(mixed|claude|gemini|codex|agy)'" src`. Every remaining hit is listed in the handoff with a one-line reason it does not branch on a `Provider` or `AgentBackendId` value (for example a stream event type or a metrics `claude:` prefix). The reviewer checks that list.
- [ ] AC-3: Gemini dispatch and branch outcomes (behavioral). A test dispatches each role under `gemini` and asserts the backend id and display name. Tests also cover the Decision §2 rule at:
  - spec_review re-review detection (as mixed);
  - implement park-resume detection (as mixed);
  - failed-session retention on park (as mixed);
  - the guardrail-retry text (no "commit" instruction);
  - the park hint and the crashed-spec_review park reason (name agy, not Codex).
- [ ] AC-4: Mixed and claude unchanged.
  - Every existing test for `mixed` and `claude` passes without changing its expected values.
  - Every existing key in `tests/run-task-prompts.golden.json` and `tests/completion.golden.json` is byte-identical, except the provider completion value lists, which gain `gemini`.

  Verify: full suite; `git diff` on the prompt golden file shows only added keys.
- [ ] AC-5: Task CLI.
  - `canon task new` under `CANON_PROVIDER=gemini` pins `provider: "gemini"`.
  - `canon task set <id> provider gemini` works and clears stored sessions whose backend tag no longer matches: switching mixed → gemini clears a `codex`-tagged implementer session and keeps a `claude`-tagged reviewer session.
  - Shell completions offer `mixed claude gemini`.

  Verify: cases in `tests/task-cli.test.ts` and `tests/completion.test.ts`.
- [ ] AC-6: Session safety.
  - An agy session id is stored with backend tag `agy` and is resumed only when the slot's assigned backend is `agy`.
  - `status.json` validation accepts `agy` in `session_backends` and `phases.*.agent`.
  - `canon task reset-spec-review` keeps an agy-held spec_reviewer pair and its `agy` tag, as it keeps a Codex-held one, and still clears a Claude-held one.
  - Untagged sessions keep today's attribution to the mixed assignment.

  Verify: tests alongside the existing backend-tag tests, a `tests/task-cli.test.ts` reset case with an agy-tagged reviewer session, and a `tests/run-task-validation.test.ts` row.
- [ ] AC-7: agy argv, pinned per builder with a fake `agy` binary as `docs/patterns.md` "Every agent invocation path must carry each request flag" requires:

  | Run | Argv |
  |---|---|
  | Fresh headless (phase run, cold review) | `agy --output-format stream-json --dangerously-skip-permissions --mode accept-edits --model <id> -p <prompt>` |
  | Resumed headless (phase run, one-shot retry) | `agy --output-format stream-json --dangerously-skip-permissions --mode accept-edits --model <id> --conversation <sid> -p <prompt>` |
  | Interactive | `agy --model <id> --prompt-interactive <prompt>` |

  `-p <prompt>` is last in every headless argv. Every run uses the active checkout as cwd. No argv contains `--effort`, `--sandbox` or `--settings`; `--mode` appears only as `--mode accept-edits` in headless argv; the interactive argv has neither `--dangerously-skip-permissions` nor `--mode`. Verify: argv pinned in `tests/agent-prompt-argv.test.ts`.
- [ ] AC-7b: Process transport.
  - Headless runs ignore stdin and run in a detached process group.
  - Interactive runs inherit the parent's stdin, stdout and stderr and are not detached, through the same synchronous inherit-stdio runner the Codex interactive path uses.

  Verify: a test where the fake `agy` reads a line the test supplies on the parent's stdin succeeds for the interactive builder and sees end-of-input for a headless run. Terminal access in a real session is Human Test Plan step 6, since a fake binary cannot prove `/dev/tty` access.
- [ ] AC-8: Stream parsing and failure semantics, with a fake `agy` emitting the verified event shapes:
  - The session id comes from `init.conversation_id`; the returned text is `result.response`; tokens come from `result.usage.total_tokens`.
  - A `SUCCESS` result with exit 0 returns exit code 0.
  - An `ERROR` result with a non-zero exit warns and returns that exit code without throwing.
  - Each of these, with the child exiting 0, warns and returns a non-zero exit code without throwing: a stream that ends after `init` with no `result`; a `result` with status `CANCELED`; a `result` with an unrecognized status; a malformed `result` line.
  - A `SUCCESS` result followed by a non-zero child exit returns that exit code.
  - Spawn error, stall and signal throw `AgentSessionError` with `agent: 'agy'`.
  - Unknown event types are ignored.
  - Each run records one metrics row with `agent: 'agy'`, model and effort.

  Verify: unit tests mirroring the Codex failure-ladder tests in `tests/run-task-safety-routing.test.ts`.
- [ ] AC-9: Failed-run routing covers agy, as it covers Codex. With provider `gemini`:
  - **Incomplete spec_review parks.** A failed agy spec_review run (non-zero exit) that leaves `phases.spec_review.status` `in_progress`, with a prior round's verdict checked in `spec-review.md`, parks spec_review with the agy-named crash reason and does not advance from that verdict.
  - **Missing result parks too.** The same task state after a fake agy stream that ends after `init` and exits 0 parks the same way.
  - **Recorded done advances.** A spec_review the agent marked `done` with a verdict, followed by a non-zero agy exit, advances with the existing "completed despite exit status" warning.
  - **Implement retry.** A failed agy implement run that emitted `init` and left `handoff.md` unfinished stores the agy session, then runs the one-shot retry, which resumes that session with `--conversation <sid>` and the guardrail prompt without a commit instruction.

  Verify: tests mirroring `checkAndRoute parks a crashed Codex spec_review before stale-verdict recovery` and `checkAndRoute accepts a self-bookkept spec_review despite a trailing non-zero Codex exit` in `tests/run-task-safety-base-drift.test.ts`, plus an implement retry case in `tests/run-task-safety-routing.test.ts` that asserts the retry's argv.
- [ ] AC-10: Prompts.
  - Under `gemini`, the canon-authored wording of the spec_review, implement, plan, qa and code_review foreman prompts (rounds 1 and 2) matches no case-insensitive `codex`, apart from the literal file name `review-cold-codex.md` if a cleanup instruction needs it. Injected content is out of scope: findings text, diffs, file lists, spec and task content may name Codex. The prompts name the implementer and spec reviewer "Gemini", and the cold lens "cold-Gemini".
  - The gemini implementer startup says the orchestrator owns commits and does not mention a sandbox.
  - Non-interactive agy prompts carry the same headless block text as Codex's.

  Verify: render each prompt from fixtures whose injected content contains no `codex`, then assert no case-insensitive match outside the allowed file name; plus new goldens for gemini spec_review, implement, qa and code_review rounds 1 and 2.
- [ ] AC-11: Cold review runs and hard-fails. In a gemini `code_review`:
  - One agy cold review runs per invocation (one per bundle) before the foreman, using the code_review cell's model.
  - Its prompt names the pinned range as two commit SHAs (merge base of the branch base and the pinned head in full scope; previous reviewed SHA and pinned head in delta scope) and the changed-file list computed from that range, and says not to read `tasks/` or modify files. The prompt contains no bare `HEAD` and no branch name as a range end.
  - **Pin holds when HEAD moves.** A test moves the live `HEAD` (a new commit adding a source file) after the phase pins the head and before agy is launched. The agy prompt still names the original head SHA, its file list omits the newly added file, the round record's reviewed SHA is the original head, and the foreman prompt's injected full diff omits the newly added file. A separate case makes the full-scope merge base unresolvable; the phase parks before any Claude session, as for any cold-review failure, and agy is not launched.
  - **One head per round (foreman).** In every gemini foreman render, each diff range in canon-authored wording ends at the pinned head SHA: the canon-authored text matches no `\.\.\.?HEAD\b`, and the pinned SHA appears in every range. Cases, each asserting the range text:
    - full scope with no injected diff: the retrieval instruction is `<base branch>...<pinned SHA>`;
    - full scope with a truncated diff: no range names `HEAD`;
    - delta scope with the delta injected, truncated, and not injected: the delta header and retrieval instructions are `<delta base>..<pinned SHA>`, and the anchored lens's full-range instruction is `<base branch>...<pinned SHA>`;
    - the statement of what cold-Gemini reviewed names the same pinned range.

    Render from fixtures whose injected diff and findings contain no `..HEAD`. The mixed foreman renders and their goldens are unchanged (AC-4).
  - On success, the verbatim findings go to `review-cold-agy.md` and `review-cold-agy-run-N.md`, a `review-round-N.md` scope record is written, and the foreman prompt injects the findings as cold-Gemini.
  - A run without a `SUCCESS` result and a non-empty response parks the phase, before any Claude session starts, with an `AgentSessionError` whose reason names the cold-Gemini lens.
  - Delta scope across a mixed → gemini provider switch follows the existing cold-vs-neutral rules.
  - The stale-file removals in Decision §4 happen.

  Verify: tests mirroring the cold-Codex ordering, hard-fail and archive tests in `tests/run-task-code-review.test.ts`; foreman range cases in `tests/run-task-prompts.test.ts`; `tests/recovery-hints.test.ts` still passes unchanged.
- [ ] AC-12: Model matrix and config.
  - A table-driven test pins every agy cell (phase × size) to the literal `<family>-<effort>` id under defaults. Delicate resolves to the XL cell. Setting `codex.implement_effort` leaves every agy cell unchanged.
  - Precedence: env overrides config, config overrides defaults, and blank env counts as unset.
  - A malformed `agy` section stops a gemini run at startup with an error naming the key, and does not affect `mixed` or `claude` runs. Unknown keys warn.
  - A non-Gemini family is rejected: `AGY_MODEL_STRONG=claude-opus-5-5` stops a gemini run at startup with an error naming `AGY_MODEL_STRONG`, and `agy.models.light: "claude-opus-5-5"` in config does the same naming `agy.models.light`. Neither affects a `mixed` or `claude` run.
  - `pipeline-policy.ts` stays side-effect-free.

  Verify: `tests/pipeline-policy.test.ts` rows and `tests/run-task-agy-config.test.ts`.
- [ ] AC-13: Doctor and init with provider `gemini`:
  - A missing `agy` fails with an Antigravity CLI install hint.
  - Doctor runs `agy models` and fails, naming each unlisted resolvable id and its override variable, or reports the command's failure when it exits non-zero.
  - **Catalog presence only.** A fake `agy models` that exits 0, lists every resolvable id and prints a not-logged-in diagnostic on stderr passes the check. The passing message says the ids are listed in agy's catalog, does not claim sign-in or account availability, and tells the operator to sign in once with an interactive `agy` session.
  - **Non-Gemini override.** With `AGY_MODEL_STRONG=claude-opus-5-5` and a fake catalog that lists `claude-opus-5-5-high`, doctor fails naming `AGY_MODEL_STRONG`.
  - The Codex binary, project-trust and sandbox-network checks do not run.

  With `mixed` or `claude`, no agy check runs and doctor output is unchanged. Verify: cases in `tests/cli.test.ts` and `tests/agent-backend.test.ts` with fake binaries.
- [ ] AC-14: `--ship` skips agy. Plain `canon run --ship` (no `--dry-run`) on a gemini-pinned task with no `agy` on PATH spawns no agent and fails no agy check. Verify: a test alongside the existing "dry run without Codex" case in `tests/run-task-safety-providers.test.ts`.
- [ ] AC-15: Test fixtures. The fake-binary helpers in `tests/run-task-safety-helpers.ts` and `tests/run-task-ship-helpers.ts`, and the CI smoke job, provide a fake `agy`. At least one end-to-end orchestrator test runs a gemini task through spec_review → implement → code_review with fake binaries. Verify: that test passes in the full suite.
- [ ] AC-16: Docs and guidance. Every current-state doc, skill, template and help text that lists provider values or the mixed role split names `gemini`, its role split, model defaults, config keys (overrides must be `gemini-` families), and the agy caveats: headless runs pass `--dangerously-skip-permissions` and `--mode accept-edits`; interactive runs use the operator's saved permission and mode settings, and agy may fall back to another model there, so check the model it shows; a gemini code_review pins every lens's diff range to the reviewed head; agy deny rules must not block canon, git or the project's test commands; there is no enforced sandbox; the cold lens is read-only by prompt only; doctor checks the model catalog, not sign-in, so sign in once with an interactive `agy` session; canon pins only the model, permission flag and mode, and every other saved agy setting (sandbox, agent, MCP servers, plugins, deny rules) is the operator's.

  Verify: ``grep -rnE "mixed\|claude|mixed, claude|\`mixed\` or \`claude\`|'mixed' \| 'claude'" src docs templates .canon/templates .canon/README.md .claude README.md AGENTS.md | grep -v gemini`` (portable ERE, runs on BSD and GNU grep) returns no hits outside `docs/decisions.md` entries dated before this task. Today it returns nine hits plus the existing `CANON_PROVIDER` decision entry. `npm run sync-templates:check` and `npm run docs-refs-check` pass.
- [ ] AC-17: Build. `dist/` matches a fresh `npm run build`. Verify: CI's `npm run build && git diff --exit-code -- dist/`.

## Design

### Affected Files

| File | Change |
|---|---|
| `src/lib/pipeline-policy.ts` | `gemini` provider, `agy` backend id, gemini role preset, `providerRunsColdLens`, agy phase/effort types, agy matrix and `PipelinePolicy` accessor, valid agy efforts, `PolicyConfig` agy fields; exhaustive provider switches |
| `src/orchestrator/policy.ts` | agy env/config precedence and defaults, `getAgyConfig`, gemini-only agy section validation including the `gemini-` family rule for env and config overrides, provider re-exports |
| `src/orchestrator/docs-freshness.ts` | accept the `agy` config key; parse and validate the `agy` section |
| `src/orchestrator/agents/agy.ts` | new agy backend: headless run (fresh/resumed, detached, skip-permissions flag, `--mode accept-edits`), interactive run (inherited terminal, no permission or mode flag), cold review on the pinned range, stream parsing with the explicit `SUCCESS` rule, metrics |
| `src/orchestrator/agents/backend.ts` | exhaustive three-way dispatch; lens-neutral cold-review result type; cold-review request carries the pinned head SHA (Codex ignores it) |
| `src/orchestrator/agents/codex.ts` | adopt the lens-neutral cold-review result type only |
| `src/orchestrator/agents/claude.ts` | adopt the lens-neutral cold-review result type only |
| `src/orchestrator/agents/errors.ts` | `agent` union gains `agy` |
| `src/orchestrator/agents/stream.ts` | live ticks for agy `step_update` tool events |
| `src/orchestrator/types.ts` | provider, backend and metric unions gain the new values |
| `src/orchestrator/state.ts` | exhaustive backend handling in session compatibility |
| `src/orchestrator/metrics.ts` | skeleton Tokens note names the agy source |
| `src/orchestrator/main.ts` | exhaustive retry/park text, exit-status tracking for agy, agy-named non-zero-exit warnings and crashed-spec_review park reason, dependency labels, gemini-only agy checks at startup (skipped for plain `--ship`), dry-run plan |
| `src/orchestrator/phases/code-review.ts` | cold lens by backend, agy findings files plus neutral round record, cross-backend stale-file removal, cold-Gemini park reason and log line; for the agy lens, resolve the range base to a SHA (merge base in full scope) and pass the pinned base and head SHAs and the file list from that range; for gemini, compute the foreman's full diff from the range ending at the pinned head and pass the pinned SHA to the prompt (mixed/claude keep the live-`HEAD` diff) |
| `src/orchestrator/git.ts` | merge-base resolver returning a commit SHA, or null when it fails |
| `src/orchestrator/phases/spec-review.ts` | exhaustive provider handling in re-review detection |
| `src/orchestrator/phases/implement.ts` | exhaustive provider handling in park-resume detection |
| `src/orchestrator/prompts/index.ts` | backend display names in `roleHolder`, `toolExamples` and cold-lens variables; startup choice and resume stripping by backend; foreman range-end variable (pinned SHA for gemini, `HEAD` for mixed/claude) |
| `src/orchestrator/prompts/helpers.ts` | agy implementer startup (no sandbox, orchestrator owns commits); headless block shared with agy; `toResumePrompt` strips the agy startup |
| `src/orchestrator/prompts/templates/code-review-foreman.md` | cold-lens wording parameterized by lens label; no hard-coded Codex in gemini renders; every diff range ends at a range-end variable instead of a literal `HEAD` (renders `HEAD` for mixed/claude) |
| `src/orchestrator/prompts/templates/spec-review.md` | cross-family line parameterized by backend names |
| `src/orchestrator/prompts/templates/spec-review-reroute.md` | cross-family line parameterized by backend names |
| `src/orchestrator/prompts/templates/cold-review-agy.md` | new spec-blind agy cold-review prompt naming the pinned base and head SHAs |
| `src/cli/deps.ts` | exhaustive install hints; agy requirement |
| `src/cli/commands/doctor.ts` | agy binary and `agy models` catalog-presence check for gemini (message claims listing only, plus sign-in instruction); Codex checks gated off for gemini; agy config check for gemini, including the `gemini-` family rule |
| `src/task/index.ts` | `gemini` in provider values and redirect text; reset-spec-review's backend check becomes exhaustive and keeps agy-held spec_reviewer pairs |
| `scripts/docs-refs-check.mjs`, `templates/scripts/docs-refs-check.mjs` | exempt agy cold-review findings files |
| `.canon/templates/review.md`, `templates/.canon/templates/review.md` | `Dismissed (cold-Gemini)` label for gemini |
| `.canon/templates/handoff.md`, `templates/.canon/templates/handoff.md` | provenance note covers gemini (no stamp change) |
| `.canon/README.md`, `templates/.canon/README.md` | `agy` config section and permission caveat |
| `templates/docs/pipeline-invocations.md` | Tokens note names the agy source |
| `docs/pipeline-orchestrator.md`, `templates/docs/pipeline-orchestrator.md` | Provider Selection, agy matrix and config, headless permission flag and interactive terminal, cold lens, doctor gating, env vars, crashed-park paragraph, agent-session failure text, `reset-spec-review` row (agy reviewer sessions retained like Codex's) |
| `docs/product-context.md` | Provider glossary row and roadmap |
| `docs/architecture.md` | provider values and agy backend |
| `docs/codebase-map.md` | agy adapter and touched entries |
| `docs/patterns.md` | argv-builder list includes agy; crashed-review park covers agy; agy section joins the main-checkout config exception; agy config test file listed |
| `docs/decisions.md` | new entry for the gemini provider (roles, naming, branch rule, headless permission flag and pinned `accept-edits` mode, `SUCCESS` rule, no enforced read-only, Gemini-only override families, catalog-only doctor check, pinned cold-review range and pinned gemini round, cold-lens records) |
| `README.md` | Providers paragraph, prerequisites, doctor, config example with an `agy` section, roadmap lines |
| `AGENTS.md` | Roles table and provider note include gemini |
| `.claude/skills/canon-spec/SKILL.md`, `templates/.claude/skills/canon-spec/SKILL.md` | provider mentions include gemini |
| `.claude/skills/canon-pipeline/SKILL.md`, `templates/.claude/skills/canon-pipeline/SKILL.md` | provider mentions include gemini |
| `.claude/skills/canon-pipeline/recovery.md`, `templates/.claude/skills/canon-pipeline/recovery.md` | cold-lens recovery covers agy |
| `.claude/skills/canon-init/SKILL.md`, `templates/.claude/skills/canon-init/SKILL.md` | provider mention includes gemini |
| `.claude/skills/canon-inline-review/SKILL.md`, `templates/.claude/skills/canon-inline-review/SKILL.md` | no-Codex guidance covers gemini adopters |
| `.github/workflows/ci.yml` | fake `agy` in the smoke job |
| `tests/pipeline-policy.test.ts` | provider, preset and agy matrix rows |
| `tests/agent-backend.test.ts` | dispatch, session tags, init/deps for gemini |
| `tests/agent-prompt-argv.test.ts` | agy argv per builder; headless vs interactive stdin transport |
| `tests/run-task-safety-helpers.ts` | fake `agy` binary |
| `tests/run-task-ship-helpers.ts` | fake `agy` binary |
| `tests/run-task-safety-providers.test.ts` | gemini in provider loops, branch outcomes, `--ship` skip, end-to-end run |
| `tests/run-task-safety-routing.test.ts` | agy failure ladder, missing/non-`SUCCESS` result cases, implement one-shot retry resuming the agy session |
| `tests/run-task-safety-base-drift.test.ts` | crashed agy spec_review park (non-zero exit and missing result), recorded-done advance |
| `tests/run-task-code-review.test.ts` | agy cold lens ordering, hard-fail, records, stale-file removal, pinned range and foreman diff when HEAD moves after the pin; merge-base resolver cases |
| `tests/run-task-prompts.test.ts` | gemini prompt assertions; foreman range cases (full/delta, injected/truncated/missing) ending at the pinned SHA |
| `tests/run-task-prompts.golden.json` | added gemini goldens only |
| `tests/run-task-agy-config.test.ts` | agy config precedence and validation, non-Gemini family rejection for env and config |
| `tests/run-task-validation.test.ts` | `agy` accepted in session tags and phase agents |
| `tests/task-cli.test.ts` | gemini pin, set, reset-spec-review keeping an agy reviewer session |
| `tests/completion.test.ts` | provider completions |
| `tests/completion.golden.json` | provider completions include gemini |
| `tests/cli.test.ts` | doctor/init gemini output, catalog-only pass with a not-logged-in stderr, non-Gemini override failure |
| `tests/docs-refs-check.test.ts` | agy exemption |
| `dist/cli/index.js` | rebuilt |
| `dist/orchestrator/run-task.js` | rebuilt |

### Interaction Dependencies

- **Routing and parking.** `checkAndRoute` and `shouldParkCrashedReview` depend on the agy backend reporting every failed run (including exit 0 without a `SUCCESS` result) as a non-zero exit, the way Codex reports its failures.
- **Recovery.** `retryAgentForPhase` resumes the stored agy session through the backend's headless resumed argv, so a session captured from `init` on a failed run is what the one-shot retry uses.
- **Delta scope.** Delta-scope review depends on gemini writing the neutral round record with the standard header.
- **Foreman diff timing.** The foreman's full diff is fetched after the cold lens returns. For gemini it must use the pinned head, or the Claude lenses could review a newer head than cold-Gemini and the round record.
- **Bundles.** One provider per bundle is already enforced, and the gemini cold review runs once per bundle.
- **Shipping.** `canon run --ship` without `--dry-run` spawns no agent and must skip provider resolution and agy checks (AC-14).
- **Older canon versions.** An `agy` section in an adopter's `.canon/config.json` produces only the existing unknown-key warning on canon versions that predate it.

### Data Model Changes

- **`status.json`.** `provider` accepts `gemini`, and `session_backends` values and `phases.*.agent` accept `agy`. Existing files stay valid. The provenance stamp is unchanged.
- **`.canon/config.json`.** Optional `agy.models.light` / `agy.models.strong` strings.
- **Metrics rows.** `agent` may be `agy`.
- **New task artifacts.** `review-cold-agy.md` and `review-cold-agy-run-N.md`. Gemini rounds also write the existing `review-round-N.md`.

## Validation Required

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test` — run the full suite; check here means "suite runs clean," not "new tests were added"
- [x] `npm run build` (committed `dist/` must match)
- [x] `npm run sync-templates:check`
- [x] `npm run docs-refs-check`

End-to-end tests: N/A, no UI surface (`docs/architecture.md` §Validation). A live agy run is part of the Human Test Plan, not CI, because CI has no Google sign-in.

## Docs Impact

All edited (listed in Affected Files):
- `docs/pipeline-orchestrator.md` and its mapped mirror `templates/docs/pipeline-orchestrator.md`
- `docs/architecture.md`
- `docs/codebase-map.md`
- `docs/product-context.md`
- `docs/patterns.md`
- `docs/decisions.md`

The root `docs/pipeline-invocations.md` header is telemetry and refreshes from the skeleton.

## Known Risks

- **No enforced read-only.** canon passes `--dangerously-skip-permissions` on headless runs, so agy auto-approves tool use. A cold review that edits files leaves the edits in the worktree, where they reach the next implement and review round. Mitigation is prompt-only, by operator choice. It is documented in the decision entry and `.canon/README.md`.
- **Neon instability.** Neon failed mid-run three times out of three on review sessions. Under the mirrored matrix, L tasks send only the cold review to Neon (their spec review and implementation use Hydrogen), and XL and delicate tasks send spec review, implementation and the cold review to Neon. A Neon failure in the cold review hard-fails `code_review`, so expect those tasks to park until Neon stabilizes or `AGY_MODEL_STRONG` is set to Hydrogen. Doctor confirms the id is listed, but cannot confirm it completes long runs.
- **Account-dependent models and sign-in.** Ids vary by subscription and change over time; Neon appeared only after a subscription change. Doctor catches ids missing from the catalog before a run, but not changes between doctor and run, and it does not prove sign-in: a signed-out machine passes doctor and its first agy run fails, which parks or stops through the existing ladder with an agy sign-in hint.
- **Pinned mode unproven against a saved plan mode.** `--mode accept-edits` is documented to override a saved `agentMode`, and was accepted alongside a session-only `plan` setting, but plan mode did not block even a small write in the probe, so the override's effect on a full implement prompt is documented, not observed. If agy ignores the flag, a saved `plan` could still make the implementer return a plan; that shows up as an unfinished handoff and takes the existing ladder.
- **Pinned range ends.** If the full-scope merge base cannot be resolved, the agy cold review cannot name a pinned range; it must fail the phase like any other cold-review failure rather than fall back to a branch name.
- **Pin covers ranges, not files.** A lens that opens a file for context (for example the truncated-diff remainder) reads the live worktree. If `HEAD` moves mid-round, that context can be newer than the pinned diff. Nothing in canon moves `HEAD` during code_review except an agent that ignores its read-only prompt.
- **mixed keeps the live-`HEAD` gap.** mixed rounds still give Codex and the foreman live-`HEAD` ranges while the round record names the pinned head. This task does not change that; it is a follow-up.
- **agy CLI drift.** agy auto-updated mid-session (1.5.21 → 1.5.22). Event shapes are verified only for these versions. The parser ignores unknown events, and the explicit `SUCCESS` rule (AC-8) makes a changed or missing `result` surface as a failed run, not silent success. If agy ever renames `SUCCESS` or drops the `result` event, every gemini run fails until the adapter is updated.
- **Deny rules and soft-deny.** Operator deny rules still apply with `--dangerously-skip-permissions`, and a denied action exits 0 (documented, not reproduced). A denied `canon task phase` looks like an agent that skipped bookkeeping: the phase is advanced from the artifact if it is complete, otherwise retried once and then stopped for human review. Doctor does not inspect deny rules; the docs note that canon, git and the project's test commands must not be denied.
- **Interactive terminal.** A fake binary cannot prove agy reaches `/dev/tty`. AC-7b pins the inherited-stdio transport; the live check is Human Test Plan step 6.
- **Stall detection.** agy emits nothing while a long shell command runs inside a step. A single tool step longer than the stall timeout (10 min default) is killed as a stall.
- **Mixed-mode regression.** Turning about twenty implicit branches into explicit ones risks changing a mixed or claude behavior. AC-4 (unchanged expectations and goldens) and AC-2's grep audit are the guards.
- **Cold-review quality.** In one comparison Hydrogen found fewer issues than Codex. Gemini's cold lens may be weaker, and this task does not claim parity.

## Human Test Plan

1. Run the doctor with the Gemini provider selected. Expected: it confirms the Antigravity CLI is installed and that the Gemini models canon will use are listed by the CLI, and it reminds you to sign in to the CLI once. It does not complain about Codex.
2. Create a small task with the Gemini provider and run it through the pipeline. Expected: the run log shows Gemini reviewing the spec and implementing, Claude planning and reviewing, and a cold Gemini review before the code review. The task reaches human review.
3. Open the task's cold review file. Expected: Gemini's findings, in the same format as Codex's.
4. Run an existing mixed-provider task. Expected: it behaves exactly as before, with Codex in its usual roles.
5. Switch a task from mixed to Gemini between runs. Expected: canon reports which stored sessions it cleared and starts the Gemini roles fresh.
6. Run one Gemini task phase in interactive mode. Expected: the Antigravity CLI opens in your terminal with the phase prompt loaded and accepts your input; it does not exit immediately with a terminal error. The model it shows is the one canon requested, not a fallback.

## Amendment 1 — Gemini skips the codex section (post-QA)

Gemini runs never read the `codex` section, so `canon doctor` no longer reports the Codex config check under gemini, and `canon run` startup no longer stops on a malformed `codex` section for a gemini task. Mixed, claude and unresolved-provider runs keep both checks. This resolves review nit N7.

### Affected Files

| File | Change |
|---|---|
| `tests/run-task-codex-config.test.ts` | Add a gemini startup test that ignores an invalid `codex` section |

---

## Spec Quality Checklist

- [x] Every AC states exactly how to verify it (not just "it works")
- [x] Affected Files uses exactly one `### Affected Files` heading under `## Design` and at most one per `## Amendment…` section (a behavior-only amendment needs none), with one file per row: comma-join extra paths for the same change in the first column, put notes in the Change column, and never put a second backticked token in a first-column note (directory entries ending in `/` are fine). Marking the spec done enforces this format, and canon re-checks it before planning and implementation. Each row has a specific change description.
- [x] Plan steps (fast tier) reference actual function/file names from the codebase — N/A, full tier
- [x] If this spec replaces existing behavior: frame it as one replacement and add a structural/grep AC when practical — Decision §2 replaces implicit Codex defaults; AC-2 is the grep audit
- [x] Non-Goals rules out the most tempting scope expansions; back load-bearing exclusions with a positive scope-bound or grep AC, not prose "NOT" alone — AC-1 (closed provider set), AC-4 (mixed/claude unchanged), AC-7 (no `--sandbox`/`--effort`/`--settings`, `--mode` only as `accept-edits` on headless runs), AC-12/AC-13 (non-Gemini overrides rejected), AC-13 (doctor output unchanged for mixed/claude)
- [x] Symbols named in ACs actually exist in the codebase (grep-verify before marking spec done)
- [x] Known Risks covers failure modes for the trickiest ACs
- [x] Human Test Plan uses product language only (no code, no file names)
- [x] Validation Required has at least one entry marked `- [x]`
- [x] (Bug/flake fixes) N/A — feature
- [x] (Refactors) N/A — feature; the refactor portion preserves mixed/claude behavior, guarded by AC-4
- [x] *Judgment Calls* lists every judgment call the spec makes
