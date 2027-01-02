# Lessons Learned

> Distilled cross-task insights. Task runs write lessons fragments; `canon run --ship` folds them here when a task surfaces a reusable insight that would have changed how a *different* task was approached.

## How to use this doc

This file accumulates over the lifetime of the project. Entries land here from two paths:

1. **QA distillation (automated, append-only)**: At the end of each task, the QA phase reads `tasks/<id>/notes.md` (raw scratchpad observations from any phase) and asks "would this have changed how a *different* task was approached?" If yes, it **appends** one entry to that task's `lessons.md` fragment; `--ship` folds it into this shared doc. If no, the detail stays in `notes.md` only. QA never edits, prunes, promotes, or reorganizes existing entries — appending its own task's fragment is its only lessons write. Task runs never write this shared doc directly.

2. **Lessons sweep (human-initiated and human-approved only)**: Promoting entries into permanent docs and pruning the buffer is a **human decision**. Agents never perform it autonomously, and no entry count ever auto-triggers it. Two occasions call for a sweep: (a) when this file plus the current task's lessons fragment exceed ~15 entries — the QA phase notices and *signals* it with a one-line note in the task's `done.md`, but does not act; and (b) at the end of a release milestone — a human-recognized occasion, since the QA phase has no notion of release boundaries and emits no signal for it. Either way, a human runs the sweep when they choose to (the `/canon-sweep` skill walks the triage and proposes a verdict per entry before anything is written):
   - **Promote durable truths** to the right permanent doc — `docs/patterns.md` (a pitfall), `docs/decisions.md` (a settled decision), or `AGENTS.md` / `CLAUDE.md` (a workflow / spec / review rule). Then prune the entry here.
   - **Prune task-specific entries** that turned out not to generalize. Just delete them — the detail lives in the task's `notes.md` and the git history of this file.

The goal: this file is a *staging area*, not a permanent archive. Entries that prove durable get promoted by a human; entries that don't get pruned by a human. The total count stays manageable. Tombstones from past promotions are not preserved — `git log docs/lessons-learned.md` is the audit trail. The permanent docs the sweep promotes into are pruned separately: a human runs the `/canon-prune` skill when they choose to, and no entry count or size threshold triggers it.

## Entry format

Each lesson is a short paragraph with this shape:

```markdown
### Short imperative title naming the rule

*(date YYYY-MM-DD, source: TASK-ID or `manual`)*

The rule, then the failure mode it prevents (specific incident if recent), then the concrete prevention (what to grep for, what to verify, where the canonical example lives). Reference symbols/files via the `` `SYMBOL` in `path/file.ts` `` form.
```

The title is the lesson — a future reader scanning headings should learn the rule from titles alone. Resist the urge to make it cute or descriptive of the bug; name the *rule that prevents the bug*.

---

### Name the overlap winner before finalizing a user-configured file list

*(2026-10-15, source: configurable-docs-freshness)*

When a new config lets adopters name files that an existing writer already owns (here, a telemetry log with its own unconditional append rule), the spec must state the overlap policy explicitly. Without one, admission order silently decides: a read-only call with an empty doc set still selected the telemetry file, and a configured flag-only telemetry doc would have conflicted with QA's unconditional append. Spec review caught it as F1; the fix was to reject telemetry and task-artifact paths anywhere in the config, so the sets stay disjoint. Rule of thumb: for every new user-supplied file list, enumerate the existing writers of those files and record which one wins before the config schema is final.

---

### Round-trip tests of a re-rendered row need two or more write-read cycles

*(2026-10-17, source: per-task-telemetry-fragments)*

The quality-log decoder halved backslashes once while the renderer escaped them on every write, so each QA rerun or fold doubled them. A single parse-then-render round trip passed, and only a repeated write, read, write cycle exposed it (code review C1). For any table cell that is parsed and written back out, assert the bytes are stable after at least two cycles, including values with backslashes, pipes and trailing backslashes.

---

### Don't use files an exit handler deletes as crash evidence

*(2026-10-20, source: watch-crash-not-step-done)*

A `process.on('exit')` cleanup that removes runtime files runs on every exit path, clean or not, so the files' absence says nothing about how the process ended. Here the pid and heartbeat files were gone after a crash just as after a clean step exit. Only an exit line written outside that cleanup told the two apart. Rule of thumb: before using a pid or heartbeat file to detect a crash, grep for the cleanup that removes it. If it runs on all exits, only a surviving file is evidence of an unclean exit, and an absent file proves nothing.

---

### Classify a table by its position or header, not by what its cells contain

*(2026-11-08, source: path-scoped-pitfalls)*

A parser that decides whether a markdown table is an index (a lookup of docs or sections) by sniffing its cells misclassified tables in three consecutive review rounds. Each content rule (a path token, an em dash, a heading-like cell) fixed the layout the last reviewer reported and broke one the previous rule handled, because an explanatory table inside an entry can carry the same signals as an index. The rule that settled it was positional: only tables directly under the section heading, before the first entry, are indexes; a table inside an entry is entry content. The same pattern held for choosing a row's target cell: a header hint ("Read this doc", "Section") beat any content precedence. Prevention: when a spec needs to tell two kinds of table apart, write the rule as position or header text in the spec before implementing, and pin each real layout in a test. Do not add a content heuristic to a parser already in review. Canonical example: `knownPitfallsIndexTables` in `src/orchestrator/pitfalls.ts`, with the rule stated in `tasks/_archive/path-scoped-pitfalls/spec.md` Amendment 1.

---

### Put a file the plan finds outside Affected Files into the spec before implement

*(2026-11-15, source: ship-followup-capture)*

The plan noticed that a salvage path, five QA test fixtures, and a recovery guide also had to change, but kept them out of the spec's Affected Files and left them as notes for the operator. Implement is capped by Affected Files, so the implementer logged them as Blockers, and code review raised three spec-gap findings that needed an amendment. Prevention: when a plan or notes entry says a file outside Affected Files must change, amend the spec's Affected Files before implement starts instead of leaving it as a note. When writing the list, grep for the tests that drive the changed gate or phase, because fixtures that supply the old input are the usual omissions.

---

### Carry uncommitted edits with git's own patch machinery, not a hand-written path comparison

*(date 2026-11-29, source: ship-refuses-dirty-worktree)*

The first design for carrying worktree task-folder edits into an archive compared paths by hand: a per-path (mode, blob) comparison, a mirror that copied and deleted files, and a same-copy test for leftovers. Spec review and then code review found a new edge case in nearly every round, including case-only names, obstructions, ignored and sparse paths, CRLF filters, and renames. The redesign built a temporary index from the worktree's `HEAD`, staged the folder with `git add -A`, and applied a `git diff-tree --binary --full-index --no-renames` patch with `git apply --check` first. That removed the whole class of path-comparison bugs instead of adding a per-case guard. Prevention: when a change must move uncommitted state from one checkout to another, look first for a git plumbing command that already produces the diff (`diff-tree`, a temporary `GIT_INDEX_FILE`, `apply --check`) and avoid re-deriving clean, ignore, mode and filter rules in project code. Pin the git config that changes output (`--no-ext-diff`, `--no-textconv`, `--whitespace=nowarn`). Canonical example: the carry patch in `src/orchestrator/main.ts`.

---

### When a rule's canonical home moves, re-point every index row that names the old file

*(date 2026-12-15, source: trim-phase-prompt-method-text)*

This task moved the Lint & Type Safety rule's canonical home into the `docs/patterns.md` section and cut the implement prompt's copy. It updated the section text and the restatements it could see, but left the Trigger Table row keyed to `implement.md`, so an index lookup for `any` still points at a prompt that no longer carries the rule. The cold review flagged it as P2 and the foreman dismissed it, because the row's key file also drives pitfall injection and a test pins it. The dismissal is defensible, but it leaves a stale pointer. Prevention: when a rule's home moves, grep the trigger and index tables for the old file name, not just the section text. Then either re-point the row or record in the spec's Judgment Calls why it stays. Canonical example: the Lint / TS suppression / `any` row in the Trigger Table of `docs/patterns.md`.

---

### An early stop must leave skipped side effects recoverable on the retry path, not only report the error

*(2026-12-15, source: ship-pull-ignore-user-config)*

The post-merge pull stopped ship before the step that carried worktree-only edits into the archive ran. The stop message was correct, but the operator's documented retry took a different branch (the PR was already merged) that archived the main checkout's copy and removed the worktree with `--force`, so the worktree-only edits were lost. The failure was in what the stop skipped, not in the error it reported. Prevention: for each early return in a multi-step command, list the steps it skips, then check that the path the operator takes to resume still preserves what those steps would have saved. Write the red-first test as stop, then the documented recovery, then the retry, and assert on the files. Canonical example: the merged-live refusal in `checkUnarchivedShipEdits` in `src/orchestrator/main.ts`, tested in `tests/run-task-ship-worktree-state-2.test.ts`.

---

### Overwrite remote content only from the create path's authoritative body

*(2026-12-24, source: pr-refresh-existing-body)*

When an update path rewrites remote content a human may have edited (here, a PR description), reuse the create path's body resolver, and skip the write whenever the resolver lands on a fallback tier (repo template, commit subjects, placeholder stub file, or bundle). Otherwise a re-run silently replaces a good description with boilerplate. Prevention: for any new write over remote content, list each fallback tier of the resolver and add a test that asserts no write request is sent for each.

---

### Read the task's status and manifest after branch setup, not before

*(date 2026-12-24, source: block-no-change-implement)*

When a `worktree: false` task is started, `ensureBranch` can switch the main checkout to a task branch whose `status.json` and spec differ from the starting branch's. Reading pass kind, exemptions, or the manifest before that switch decides the phase with the wrong checkout's data, and a manifest that is valid on the starting branch can hide a missing one on the task branch. Take one snapshot after branch setup and derive every decision from it. Add a fixture in which the two copies differ.

---

### Snapshot rollback state before the call on every path that can lead to a retry

*(2026-12-29, source: codex-failure-reason)*

A retry can follow any first call, so capturing the state a rollback needs only when the first call is headless misses an interactive first call whose headless retry then hits a limit. Key the capture on the backend that might run, not on how the first call was launched. The counter snapshot in `src/orchestrator/phases/spec-review.ts` had this gap, and cold review reproduced it with a fake-CLI bundle. Prevention: for any "snapshot, call, restore on stop" pattern, list every entry path and every retry path that can reach the call, and test the mixed pair.

---

### Choose prompt framing from the launch you actually make, not from the stored ID

*(2026-12-29, source: codex-failure-reason)*

A stored session ID can still be useful for deciding what to credit, such as which round was interrupted, while the new launch is a fresh session. Prompt wrapping must follow the session the launcher actually uses. Otherwise the agent is told it resumed a conversation it did not resume, or it skips startup reads it needs. The interactive Codex launch in `src/orchestrator/agents/codex.ts` never resumes a stored thread, and the prompt builders now read one shared decision for that reason.

---

### Don't compute an invocation-wide override into a recovery command

*(2026-12-29, source: codex-failure-reason)*

A flag that serves two unrelated guards (here `--force` covers the delicate startup check and every manifest pre-flight) cannot be computed safely from the conditions at the stop. Anything that changed during the pause can be bypassed by it, including a different bundle member's manifest. Two spec-review rounds flagged this before the spec dropped it. Prevention: print the plain re-run command, and let each guard explain itself when the re-run meets it. Check any recovery command you generate for flags that silently widen scope.

---

### Check a size budget against the argument the backend actually launches, including its added prefix

*(2026-12-30, source: multi-slot-spec-review)*

The foreman's byte budget measured the caller-rendered prompt, but Claude's headless `spec_reviewer` path prepends a completion paragraph (about 204 bytes) after rendering. A prompt measured at the limit launched about 200 bytes over it, and only a test near the boundary exposed the drift. Prevention: when a budget or limit is checked before launch, measure the exact argument the backend receives, including any role-dependent prefix it adds, and pin the measurement to the same function the launch uses. Add a test with a prompt that is under budget before the prefix and over it after. Canonical example: the prompt-argument measurement in `src/orchestrator/phases/spec-review.ts` against `claudeBackend` in `src/orchestrator/agents/claude.ts`.

---

### Build a read-only prompt from a template flag, not by cutting a rendered prompt body

*(2026-12-30, source: multi-slot-spec-review)*

The first lens prompt reused the single-session review body and removed the writer's startup text by splitting and replacing the rendered prose. The read-only lens therefore still received "Edit files in the working tree only" and "Record it as a Blocker in handoff.md", and the only write guard on an agy lens is its prompt. A later reword of the source prose could leak writer instructions again without a failing test. Prevention: when two prompts share a body but differ in what the agent may do, put the difference behind a template flag or a separate template, and assert in tests that the read-only render contains no file-editing, artifact-writing or phase-command text, for first-pass and reroute forms. Note: `promptSpecReviewLens` in `src/orchestrator/prompts/index.ts` wraps `reviewBody` in the separate `spec-review-lens.md` template using `CLAUDE_STARTUP`, though it still slices `promptSpecReview()` rather than using a template flag.

---

### Inventory every argument a hooked tool actually receives from transcripts, not only from its documented example

*(date 2026-12-31, source: cross-harness-guard-hook)*

The Antigravity hook docs show one argument for `run_command` (`args.CommandLine`), and the spec resolved shell rules against the hook's `payload.cwd` alone. Local session transcripts showed a second argument, `args.Cwd`, on 70 of 599 `run_command` calls, and a relative `status.json` write or bare `gh pr merge` under that argument was checked against the wrong directory. The plan noted the gap in `notes.md` but followed the spec, so it surfaced only in code review round 3 and cost a reroute. Prevention: before a spec fixes the input contract of a tool a hook inspects, count the argument keys that appear in the local transcripts for that tool (grep the recorded calls, not only the docs), and decide for each key whether the rules read it. A plan that finds a spec gap should raise it before implement, not record it in notes.

<!-- Buffer swept 2026-12-31 (42 entries reviewed: 6 promoted, 16 kept in buffer, 20 pruned).
     Promotions → docs/patterns.md:
       - Validation Gate Discipline: grep every caller of a gated phase transition including salvage/recovery paths (#9).
       - Git and npm behavior: trimming git status --porcelain drops leading space (#23); git pull --ff-only needs --no-rebase under pull.rebase=true (#20).
       - Slim prompts: forbid fresh-session fallback (freshOnResumeMiss: false) when prompt needs lost-session context (#33).
       - New pitfall "Keep prompt output grammar and its validator pinned to one contract" (#34 + #39).
     Kept in buffer:
       - overlap-winner — re-evaluate on next adopter file-list config.
       - round-trip-two-cycles — re-evaluate on next markdown table parse-and-rewrite change.
       - exit-handler-files — re-evaluate if watch.ts / heartbeat.ts crash detection is touched.
       - classify-table-by-position — re-evaluate if another markdown table classifier is added.
       - plan-file-outside-affected-files — structural follow-up tracked by issue #150 (plan.md prompt); prune once #150 lands.
       - carry-uncommitted-git-patch — re-evaluate if another task moves uncommitted state across checkouts.
       - rule-home-repoint-index — re-evaluate if another task moves a rule's canonical home.
       - early-stop-recoverable-retry — re-evaluate if another multi-step command's early return breaks retry.
       - overwrite-remote-body — re-evaluate on next remote-update path.
       - status-after-branch-setup — re-evaluate if worktree: false or ensureBranch ordering is touched.
       - snapshot-rollback-every-path — re-evaluate if another retry/restore path is added in phases/.
       - prompt-framing-from-launch — re-evaluate if another interactive/resumed prompt-framing split is added.
       - no-invocation-wide-override — re-evaluate if a new recovery hint generates CLI flags.
       - budget-against-actual-arg — re-evaluate if another prompt/arg byte budget is added.
       - read-only-prompt-template-flag — re-evaluate if another read-only prompt variant is added.
       - hook-transcript-arg-inventory — re-evaluate on next hook/tool-payload integration (apply_patch / live agy capture).
     Pruned: 20 entries already covered by docs/patterns.md / AGENTS.md / docs/decisions.md, prevented by landed code/tests, or self-evident general practice.
     Unresolved follow-ups: #150 (plan.md handling of spec gaps / files outside Affected Files), #196 (unit suite inside the Codex sandbox).
     Prior entries are in git history. -->

---

### Isolate or verify linked-worktree test failures against a standalone copy when main has local config overrides

*(2026-12-31, source: dry-run-lens-display)*

Tests in `tests/agent-backend.test.ts` and `tests/run-task-safety-worktrees-pr.test.ts` can read the main checkout's `.canon/config.json` when run from a linked worktree. Here an uncommitted `roles` override in the main checkout caused 5 unrelated failures during `npm test` in the task worktree (2863 pass, 5 fail, 1 skip), while the same changes passed 2868/0/1 in a standalone copy. Before treating worktree failures in those test files as task regressions, check whether the main checkout has an uncommitted `.canon/config.json` override and confirm in a standalone copy if needed.

---

### Pin an existing gate's inputs before rewriting the scanner behind it

*(2027-01-01, source: plan-halt-on-spec-contradiction)*

When a parser that an existing gate already calls gets rewritten for a new caller, capture what the gate accepts on the base branch before the change and keep those inputs as regression tests. Here the new plan stop needed a better Markdown heading scan, and the shared scan made the reroute gate refuse artifacts that the base accepted: two complete inline code spans on adjacent lines, a nested fence of the same length, and CRLF inside an LF file. The suite stayed green because the new cases only called the new detector, not the gate. Prevention: list every caller of the function you are rewriting, run the base and the change over the inputs each existing caller already accepts, and add those as tests through the existing gate. Canonical example: `sliceRerouteRoundSection` and `planHasSpecProblems` in `src/orchestrator/validation.ts`.
