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

### When adding a location/scope constraint, add one boundary check rather than teaching every consumer a new state

*(2026-09-03, source: worktree-root-in-repo)*

A spec that needs "X outside the new boundary should stop working" is tempting to implement by narrowing every function that looks X up — scope the lookup, and an out-of-boundary X becomes unfindable, hence "missing," for free. This task tried exactly that for three spec-review rounds: each round found a different consumer (a ship path, a teardown path, a bundle-secondary scan) that the narrowed lookup broke, because none of them was built to receive the newly-invented "out of boundary" state, and one canonical case (a blank-branch record that a scoped lookup can no longer distinguish from "never existed") couldn't be made to fail loudly at all — it silently fell through to the wrong answer. The fix that converged: leave every lookup/consumer alone, and add exactly one boundary check at the single entry point that was going to act on the result (`canon run`, before any phase). Rule of thumb: when N existing consumers each read the same resolved value, and a new constraint should block *acting* on an out-of-bounds result rather than change *what resolves*, put the check at the action's entry point, not inside resolution — resolution redefining an existing state must be re-taught to every consumer, and there are reliably more consumers (and lifecycle states) than the first pass enumerates. See also the canon-spec skill's "≥3 spec_review iterations" rule of thumb for the same convergence-vs-scope-creep tell in a different shape.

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

### When a message restates one contract value on several lines, change every line and check what the new value admits

*(2026-10-22, source: recovery-command-fixtures)*

A halt message that names the same heading on two lines (the fix line and a scope note) can be half-fixed: correcting the fix line left the scope note naming the bare heading, and code review caught it. The corrected round-numbered heading then created a second problem, because a blessed section with that heading satisfied the next human reroute gate with no new amendment. Rule of thumb: when a fix changes a value in an emitted message, grep the emitter for every line that names that value and change them together, then ask whether the replacement lets a bypass path (here, BLESS) satisfy a gate the operator is supposed to pass by hand. Test the replacement by following the printed instruction, then running the next command it implies. Canonical example: the spec_gap halt in `src/orchestrator/main.ts`, with the chained scope-BLESS-reroute fixture in `tests/recovery-hints.test.ts`.

---

### A prompt that names a file must also tell the agent to open it

*(2026-10-25, source: reroute-from-implement)*

A reroute prompt pointed the agent at the archived review (`review-prior-<n>.md`) and said its unresolved findings "remain binding", but no instruction told the agent to read it. The sentence was true and still did not get the findings read, and a cold reviewer flagged it as P2. Prevention: when a prompt cites an artifact the agent must act on, pair the citation with an explicit read step, and grep the rendered prompt for the read verb near the path. A test that only checks the path appears in the prompt cannot catch this. Canonical example: the archive guidance built in `archivedReviewGuidance()` in `src/orchestrator/prompts/index.ts`, and the implement-reroute template's step list.

---

### Classify a table by its position or header, not by what its cells contain

*(2026-11-08, source: path-scoped-pitfalls)*

A parser that decides whether a markdown table is an index (a lookup of docs or sections) by sniffing its cells misclassified tables in three consecutive review rounds. Each content rule (a path token, an em dash, a heading-like cell) fixed the layout the last reviewer reported and broke one the previous rule handled, because an explanatory table inside an entry can carry the same signals as an index. The rule that settled it was positional: only tables directly under the section heading, before the first entry, are indexes; a table inside an entry is entry content. The same pattern held for choosing a row's target cell: a header hint ("Read this doc", "Section") beat any content precedence. Prevention: when a spec needs to tell two kinds of table apart, write the rule as position or header text in the spec before implementing, and pin each real layout in a test. Do not add a content heuristic to a parser already in review. Canonical example: `knownPitfallsIndexTables` in `src/orchestrator/pitfalls.ts`, with the rule stated in `tasks/_archive/path-scoped-pitfalls/spec.md` Amendment 1.

---

### Check the legitimate values of a shape before replacing an exact-text placeholder match

*(date 2026-11-08, source: post-ship-cleanup)*

The Self-Check placeholder check moved from matching the template's exact `_(` prefix to rejecting any Evidence cell that is entirely parenthesized. That also rejects real evidence written the same way, such as `(verified both entry points against the diff)`. Two cold reviewers flagged it. The spec had accepted the shape rule as a Known Risk, so it shipped with the cost. Rule of thumb: when a check moves from exact-text matching to shape matching, list the real values that share the shape (parenthesized prose, a bare `(N/A)`) in the spec, and either accept each one or keep the exact match. Canonical example: `checkSelfCheckEvidence` in `src/orchestrator/validation.ts`, with its tests in `tests/run-task-validation.test.ts`.


<!-- Buffer swept 2026-11-25 (20 entries reviewed: 2 promoted, 15 kept in buffer, 3 pruned).
     Promotions → docs/patterns.md: new pitfall "Every agent invocation path must carry each request flag" (backend-flag-no-op recurred as the resumed-Codex --sandbox gap). Site comment: %3A head-filter encoding in lookupPRByBranch (src/orchestrator/forge.ts).
     Kept in buffer: one-boundary-check — re-evaluate if a scope/boundary task hits it; overlap-winner — re-evaluate on the next adopter file-list config; round-trip-two-cycles — re-evaluate on another parse-and-rewrite cell bug; exit-handler-files — re-evaluate if crash detection is touched; message-restates-value — graft its bypass-gate check into the clause-builder pitfall if it recurs; prompt-names-file — re-evaluate if another prompt cites an artifact without a read step; classify-table-by-position — re-evaluate if another parser churns on a content heuristic in review; shape-vs-exact-placeholder — re-evaluate if a shape check rejects real values again; gate-every-caller — graft into patterns.md "Enumerate every writer" if another gate change breaks a salvage or recovery caller; plan-file-outside-affected-files — re-evaluate if it recurs, carrier would be the plan prompt; skill-restated-selector, never-read-exceptions, carve-out-condition — re-evaluate if another skill restates runtime selection or carves out an exception; blank-value-chain — graft as a clause into patterns.md "Moving a cell between model tiers" if it recurs; metadata-only-clean — graft into patterns.md "Write-safety guards must fail closed" if another content-only gate misses git state.
     Pruned: directory-glob-depth — its boundary test landed (#201); sandbox-only-failures — root cause owned by #196 and the environment sets Codex network_access; gh-host-per-subcommand — covered by the site comment above ghApi in src/orchestrator/forge.ts.
     Unresolved follow-ups: #196 (unit suite inside the Codex sandbox).
     Prior entries are in git history. -->

---

### Gate every caller of a shared phase transition, including salvage paths

*(2026-11-15, source: ship-followup-capture)*

A new rejection in a phase gate reached a caller that did not expect it. The QA stdout-salvage path calls the qa → done transition directly, so a salvaged done.md without the new section threw out of the phase runner and left qa `in_progress` with no repair route. The plan had flagged the path and deferred it, and code review caught it in round 1. Prevention: when a gate adds a rejection to a transition, grep every call site of that transition, including recovery and salvage paths, and confirm each one either handles the rejection or is left alone on purpose. Canonical example: `runQaPhase` in `src/orchestrator/phases/qa.ts`, which calls `taskPhase` and is the path that escaped.

---

### Put a file the plan finds outside Affected Files into the spec before implement

*(2026-11-15, source: ship-followup-capture)*

The plan noticed that a salvage path, five QA test fixtures, and a recovery guide also had to change, but kept them out of the spec's Affected Files and left them as notes for the operator. Implement is capped by Affected Files, so the implementer logged them as Blockers, and code review raised three spec-gap findings that needed an amendment. Prevention: when a plan or notes entry says a file outside Affected Files must change, amend the spec's Affected Files before implement starts instead of leaving it as a note. When writing the list, grep for the tests that drive the changed gate or phase, because fixtures that supply the old input are the usual omissions.

---

### A skill's restated selector drifts from the code that selects; state the general rule, then check each path

*(2026-11-19, source: canon-prune-skill)*

The prune skill's implement-prompt guard listed the content that pitfall selection injects one surface at a time. Each review round found a path the list missed: routing-table rows, the no-H3 prose fallback, Trigger Table targets, then whole-document targets. Each enumerated fix moved the gap instead of closing it. Prevention: when a doc or skill restates what the runtime selects, write the general selector (for example, "every source the code reads for this section"), then check it against each code path in the selector's source, including fallbacks and whole-document targets. Do not add one more named case per round. Canonical example: `buildIndexRows` and the linked-target handling in `src/orchestrator/pitfalls.ts`.

---

### A "never read" rule needs its exceptions named where the skill cites a heading inside that set

*(2026-11-19, source: canon-prune-skill)*

The prune spec said canon-managed files are never read. The skill still told the agent to run the preflight in canon-sweep §"Preconditions" and to take a home from canon-sweep §"Step 2", and both sections sit in that managed set. The contradiction went to review as a correctness bug. Prevention: when a rule says a set is never read or edited and a skill points at a heading in that set, state the exception in the same sentence, name the exact sections, and say which parts of them apply (here, only the three preflight checks). Otherwise the agent either skips the reference or breaks the rule.

---

### A carve-out's condition must match the rows it covers, not a run of another skill

*(date 2026-11-20, source: canon-prune-run-lessons)*

A docs-audit carve-out said the "describes a canon mechanism" delete rule does not apply "when pruning canon-ai's own root docs with `/canon-prune`." The rows it covers are canon-managed root copies, and `/canon-prune` excludes canon-managed files from its input, so the condition could never be true for them. Two cold reviewers flagged it as unreachable. Prevention: when a carve-out covers a set of files, state the exception unconditionally for those rows and say why it applies. Do not condition it on a run of another skill that never touches those files. Before writing the wording, check the other skill's input rule for those same files. Canonical example: the docs-audit prune row in `.claude/skills/docs-audit/SKILL.md` (line 26), against the exclusion in `.claude/skills/canon-prune/SKILL.md`.

---

### A blank-value test that compares against an unset baseline cannot prove a fallback chain; assert each link by name

*(date 2026-11-25, source: empty-model-env-unset)*

A loop that checked each blank variable against its unset baseline passed, even though a blank primary variable could still shadow a set fallback in the same chain. Equal-to-unset only shows that the blank value is treated as absent. It does not show that the next source in the chain wins. Code review round 1 found that the named cases (blank `CODEX_MODEL_MINI` with `CODEX_MODEL_DEFAULT=legacy-mini`, and blank `CLAUDE_MODEL_QA` with `CLAUDE_MODEL=legacy-x`) had no assertion. Prevention: for every fallback chain that a blank value can enter, write one assertion per link (primary blank with a fallback set, fallback blank with the default reached, and the default when everything is blank), in addition to any baseline loop. Canonical example: the test `blank model overrides preserve Claude and Codex fallback precedence` in `tests/pipeline-policy.test.ts`.

---

### A "clean" verdict from a content comparison misses metadata-only changes

*(2026-11-25, source: metrics-header-mode-dirt)*

A dirt classifier that compares working content with HEAD calls a file clean when the bytes match, but git also tracks state that changes without touching content, most importantly the file mode. A `chmod +x` on a shared telemetry doc showed as ` M` with identical text, so `classifySharedDocDirtFromData` returned `clean`, and the later `git add -A` swept the mode bit into the archive commit on base. The preserve path had the same blind spot: it re-checked out HEAD and silently dropped the mode. Prevention: when a gate decides whether a file may be touched, list the git attributes it must compare (content, mode, and anything else `git diff --raw` reports) and pass each one from the caller to the classifier, since a pure function cannot see state it was not given. Probe failures must map to "unknown, abort", never to "unchanged". Canonical example: the mode probe in `src/orchestrator/main.ts` feeding `classifySharedDocDirtFromData` in `src/orchestrator/validation.ts`.

---

### Carry uncommitted edits with git's own patch machinery, not a hand-written path comparison

*(date 2026-11-29, source: ship-refuses-dirty-worktree)*

The first design for carrying worktree task-folder edits into an archive compared paths by hand: a per-path (mode, blob) comparison, a mirror that copied and deleted files, and a same-copy test for leftovers. Spec review and then code review found a new edge case in nearly every round, including case-only names, obstructions, ignored and sparse paths, CRLF filters, and renames. The redesign built a temporary index from the worktree's `HEAD`, staged the folder with `git add -A`, and applied a `git diff-tree --binary --full-index --no-renames` patch with `git apply --check` first. That removed the whole class of path-comparison bugs instead of adding a per-case guard. Prevention: when a change must move uncommitted state from one checkout to another, look first for a git plumbing command that already produces the diff (`diff-tree`, a temporary `GIT_INDEX_FILE`, `apply --check`) and avoid re-deriving clean, ignore, mode and filter rules in project code. Pin the git config that changes output (`--no-ext-diff`, `--no-textconv`, `--whitespace=nowarn`). Canonical example: the carry patch in `src/orchestrator/main.ts`.

---

### Skip only the leg a platform gate excludes, never the whole test

*(date 2026-11-30, source: codex-sandbox-linux-sockets)*

A doctor test mixed two legs: a Claude-mode check the spec required on every platform, and a mixed-mode check that really needed Linux. The whole test got a `skip` on non-Linux hosts, so the required leg silently stopped running on macOS and Windows. Only the mixed-mode leg was allowed to skip, and code review caught it as a correctness bug. Prevention: when an AC says only one part of a test depends on the platform, split the test so the platform skip covers that part alone, and check that the unconditional part still runs on every platform. Canonical example: the provider-gating tests for the Codex sandbox network check in `tests/cli.test.ts`, which were split in iteration 2.

---

### A spec-blind review's diff range must exclude the task's own committed artifacts, not assume they stay uncommitted

*(date 2026-12-02, source: gemini-provider)*

A rule in `docs/patterns.md` said a code_review diff naturally excludes task artifacts, because they stay uncommitted until the QA-end commit. That holds on the first pass only. A `--reroute` after QA leaves the artifacts committed inside the next review range, so a cold reviewer given the raw diff sees the spec and handoff. Four review rounds then found the same leak at new sites: the cold file list, the cold diff command, two cold-Claude retrieval commands, and the injected diffs. Each per-site fix moved the gap. Prevention: when a rule depends on a workflow ordering (here, when a file gets committed), list the paths that can reach the diff under each route, not only the normal one, and put the exclusion in one shared helper that every spec-blind diff surface calls. Grep for each surface (`git diff`, `getScopedDiffInRange`, retrieval commands in templates) before writing the per-site fix. Canonical example: the `:(top,exclude)tasks` pathspec in the cold-Gemini renderer in `src/orchestrator/prompts/index.ts`.

---

### When a rule's canonical home moves, re-point every index row that names the old file

*(date 2026-12-15, source: trim-phase-prompt-method-text)*

This task moved the Lint & Type Safety rule's canonical home into the `docs/patterns.md` section and cut the implement prompt's copy. It updated the section text and the restatements it could see, but left the Trigger Table row keyed to `implement.md`, so an index lookup for `any` still points at a prompt that no longer carries the rule. The cold review flagged it as P2 and the foreman dismissed it, because the row's key file also drives pitfall injection and a test pins it. The dismissal is defensible, but it leaves a stale pointer. Prevention: when a rule's home moves, grep the trigger and index tables for the old file name, not just the section text. Then either re-point the row or record in the spec's Judgment Calls why it stays. Canonical example: the Lint / TS suppression / `any` row in the Trigger Table of `docs/patterns.md`.

---

### A git flag that refuses on one config value does not override that config; test the flag against the config that triggers it

*(2026-12-15, source: ship-pull-ignore-user-config)*

Adding `--ff-only` to a pull looked like enough to make it independent of the operator's git config. The repro showed it was not: under `pull.rebase=true`, `git pull --ff-only` still refused a dirty tree with "cannot pull with rebase". Only `--no-rebase` removed that refusal. The ordering inside git was not checked. Prevention: when a command must behave the same under any operator config, list each config key that selects its mode (rebase, ff, merge strategy) and pin each one on the command line. Then run the command once with each key set, against a dirty tree and against a diverged history, before writing the fix. A flag that restricts one outcome can leave another config path open. Canonical example: the three base pulls in `src/orchestrator/main.ts` and `src/task/index.ts`, with the rebase-config tests in `tests/run-task-ship-worktree-state-2.test.ts`.

### An early stop must leave skipped side effects recoverable on the retry path, not only report the error

*(2026-12-15, source: ship-pull-ignore-user-config)*

The post-merge pull stopped ship before the step that carried worktree-only edits into the archive ran. The stop message was correct, but the operator's documented retry took a different branch (the PR was already merged) that archived the main checkout's copy and removed the worktree with `--force`, so the worktree-only edits were lost. The failure was in what the stop skipped, not in the error it reported. Prevention: for each early return in a multi-step command, list the steps it skips, then check that the path the operator takes to resume still preserves what those steps would have saved. Write the red-first test as stop, then the documented recovery, then the retry, and assert on the files. Canonical example: the merged-live refusal in `checkUnarchivedShipEdits` in `src/orchestrator/main.ts`, tested in `tests/run-task-ship-worktree-state-2.test.ts`.

---

### Overwrite remote content only from the create path's authoritative body

*(2026-12-24, source: pr-refresh-existing-body)*

When an update path rewrites remote content a human may have edited (here, a PR description), reuse the create path's body resolver, and skip the write whenever the resolver lands on a fallback tier (repo template, commit subjects, placeholder stub file, or bundle). Otherwise a re-run silently replaces a good description with boilerplate. Prevention: for any new write over remote content, list each fallback tier of the resolver and add a test that asserts no write request is sent for each.

---

### Trim-based git parsing drops the first porcelain line's leading space

*(date 2026-12-24, source: block-no-change-implement)*

The shared `git()` helper in `src/task/index.ts` calls `.trim()` on all of stdout. In `git status --porcelain=v1` the first line starts with a space when its first entry is an unstaged edit (` M path`), so trimming removes it and a fixed-offset slice such as `parsePorcelainPath` reads three characters too far (` M tasks/<id>/status.json` becomes `asks/<id>/status.json`). The failure shows up only when the first entry is an unstaged tracked file, which is why the unit fixtures missed it. Before parsing porcelain, read the raw output without trimming, and add a fixture whose first line is an unstaged tracked edit.

### Read the task's status and manifest after branch setup, not before

*(date 2026-12-24, source: block-no-change-implement)*

When a `worktree: false` task is started, `ensureBranch` can switch the main checkout to a task branch whose `status.json` and spec differ from the starting branch's. Reading pass kind, exemptions, or the manifest before that switch decides the phase with the wrong checkout's data, and a manifest that is valid on the starting branch can hide a missing one on the task branch. Take one snapshot after branch setup and derive every decision from it. Add a fixture in which the two copies differ.

---

### Regenerated goldens pin whatever state the fixture builds, so check the state before you trust the golden

*(2026-12-29, source: test-only-review-findings)*

A carry round-3 golden was built from a fixture with one completed iteration, so it rendered "This is Round 2" and the stored golden looked right. The round-3 retention rule it was meant to pin was never in the render, and removing that rule still passed every test. Code review caught it only because the anchored lens made a scratch edit. Prevention: when a golden is named for a state (round N, a mode, a flag), assert the distinguishing text in the rendered output, such as the round heading or the rule under test, not only the golden bytes. Then remove the rule once in a scratch clone and confirm a test fails. Canonical example: `promptCodeReview_carry_round3` in `tests/run-task-prompts.test.ts`, built from `codeReviewRoundNState`.

---

### Snapshot rollback state before the call on every path that can lead to a retry

*(2026-12-29, source: codex-failure-reason)*

A retry can follow any first call, so capturing the state a rollback needs only when the first call is headless misses an interactive first call whose headless retry then hits a limit. Key the capture on the backend that might run, not on how the first call was launched. The counter snapshot in `src/orchestrator/phases/spec-review.ts` had this gap, and cold review reproduced it with a fake-CLI bundle. Prevention: for any "snapshot, call, restore on stop" pattern, list every entry path and every retry path that can reach the call, and test the mixed pair.

---

### Resume a gate from the baseline saved at the stop, not from a re-read HEAD

*(2026-12-29, source: codex-failure-reason)*

When a resumed session can continue work committed before a park, the gate that checks it must use a baseline saved at the park. Re-reading HEAD on resume makes the earlier commits invisible to the gate. Ancestry alone is also not enough: a merge from the base, a rebase or a revert can keep an old commit reachable while its change is gone. Save commit ranges per attempt, credit a range only while its endpoints are still ancestors, and scope the credit to the same session and round. The implement continuation in `src/orchestrator/phases/implement.ts` needed three review rounds to get this right.

---

### Classify on the full message and bound only the copy you display

*(2026-12-29, source: codex-failure-reason)*

Truncating a message before matching it drops any phrase past the cutoff, and the miss is silent. Detection must run on the full normalized value, and the display truncation must come after it. A fake-CLI test with the key phrase past the cutoff catches this. The shared failure tracker in `src/orchestrator/agents/codex.ts` is the reference.

---

### Choose prompt framing from the launch you actually make, not from the stored ID

*(2026-12-29, source: codex-failure-reason)*

A stored session ID can still be useful for deciding what to credit, such as which round was interrupted, while the new launch is a fresh session. Prompt wrapping must follow the session the launcher actually uses. Otherwise the agent is told it resumed a conversation it did not resume, or it skips startup reads it needs. The interactive Codex launch in `src/orchestrator/agents/codex.ts` never resumes a stored thread, and the prompt builders now read one shared decision for that reason.

---

### Don't compute an invocation-wide override into a recovery command

*(2026-12-29, source: codex-failure-reason)*

A flag that serves two unrelated guards (here `--force` covers the delicate startup check and every manifest pre-flight) cannot be computed safely from the conditions at the stop. Anything that changed during the pause can be bypassed by it, including a different bundle member's manifest. Two spec-review rounds flagged this before the spec dropped it. Prevention: print the plain re-run command, and let each guard explain itself when the re-run meets it. Check any recovery command you generate for flags that silently widen scope.

---

### List every bundled prompt and snapshot that restates a changed contract in Affected Files

*(2026-12-30, source: exempt-node-modules-link-implement)*

When a spec changes what a handoff row may contain, the Affected Files table must name each place that tells implementers how to build that row: the bundled reroute prompt, its golden snapshot, and the operator docs that restate it. Here they were left out, so the prompt kept telling implementers to list every dirty path after the new abort made that advice a hard stop. Code review found it in round 2, and the implementer could not fix it because those files were outside the spec's file list. Before finalizing Affected Files, grep the prompt templates and `tests/*.golden.json` for the contract's wording (for example "Changes table" or "git status --porcelain") and add every hit that the change makes stale.

---

### A pre-commit hook that regenerates a derived file silently discards hand edits to it

*(date 2026-12-30, source: operator-agnostic-skills)*

When a generated copy of a canonical file is restaged by a pre-commit hook, anyone who edited the copy loses the edit with no message, because the hook overwrites it from the source. This happened here to `.claude/skills/canon-*` while those files were still authoritative. Before changing a file's authority, grep the docs and skills for instructions that tell people to edit the old location, and make the sync step print each overwrite and name the source to edit. The reference is `scripts/sync-canon-templates.mjs`, which now prints a `[mirror] regenerated` notice on `--apply` and `--stage`.

---

### A fresh-session fallback must not reuse a prompt that assumes context the lost session held

*(2026-12-30, source: orchestrator-code-review-lenses)*

A resume miss fell back to a fresh Claude session with the same short bookkeeping prompt. That prompt assumed the lost session's review context, so the fresh session could set a verdict with no review behind it. The fallback sat in the shared Claude runner for every phase. For `code_review` the fix was to forbid the fallback and stop with a re-run message; other phases still fall back. Prevention: for every retry or fallback that starts a new session, check whether its prompt depends on state only the lost session held (findings, diff, prior verdict). If it does, forbid the fallback or carry the full prompt. Grep the call sites that pass `freshOnResumeMiss` in `src/orchestrator/main.ts` and the option in `src/orchestrator/agents/claude.ts`.

---

### A gate's validator must accept every form the downstream prompt calls valid

*(2026-12-30, source: orchestrator-code-review-lenses)*

The lens-return validator rejected an explicit "Stage 2 did not run" statement, but the foreman template and the carry charter both called that form valid. A carry-mode lens that reported a skip was retried and then parked, so the foreman's documented handling never ran. Round 3 of code review caught it. Prevention: when a gate and a downstream consumer describe the same input, list every form the consumer's prompt names as valid, and add a test for each form that runs through the gate. Also add a test that renders the charter's canonical sentence and checks the validator accepts it, so a wording change fails loudly. Canonical example: `STAGE_2_NOT_RUN` in `src/orchestrator/phases/code-review.ts`, used in the carry branch of the anchored return check.

---

### When a backend returns an exit code where the existing backend throws, audit every phase's failure path

*(2026-12-30, source: per-role-providers)*

Claude throws `AgentSessionError` on a non-zero exit, so every phase's failure handling was written for a throw. A Codex or agy adapter returns the exit code instead, and the old path then fell through to evidence recovery. Spec, plan and QA read a populated artifact left by an earlier attempt and marked the phase done after a simulated exit 7. Code review caught it as F3. Prevention: before a new backend can hold a role, list every phase's initial route, one-shot retry and salvage path, and add a red-first test per phase that feeds a non-zero exit with a stale artifact already on disk.

---

### A park that resumes a stored session must clear it when the backend gives no resume-miss signal

*(2026-12-30, source: per-role-providers)*

A crashed-foreman park left the stored session in place, so every re-run resumed the same vanished Codex thread and failed the same way. Claude recovers because its adapter detects a resume miss and starts fresh. Codex emits no documented signal for that case. Rule of thumb: when a re-run resumes a stored session, check whether the backend reports a resume miss. If it does not, clear the session on the park rather than parsing error text. Prove it with a two-attempt test whose fake CLI rejects the resume on the first attempt and accepts a fresh start on the second.

---

### An endpoint HEAD check bounds only what it can observe

*(2026-12-30, source: per-role-providers)*

Comparing HEAD before publication catches a moved head at the endpoints. It cannot see a live-checkout lens that reviews a revision while HEAD is away and back again. Before adding a guard that claims a revision is pinned, write down which window it covers, put the blind spot in the spec's Known Risks, and record the revision the artifact actually reviewed. Otherwise the guard reads as a stronger guarantee than the code provides.

---

### Check a size budget against the argument the backend actually launches, including its added prefix

*(2026-12-30, source: multi-slot-spec-review)*

The foreman's byte budget measured the caller-rendered prompt, but Claude's headless `spec_reviewer` path prepends a completion paragraph (about 204 bytes) after rendering. A prompt measured at the limit launched about 200 bytes over it, and only a test near the boundary exposed the drift. Prevention: when a budget or limit is checked before launch, measure the exact argument the backend receives, including any role-dependent prefix it adds, and pin the measurement to the same function the launch uses. Add a test with a prompt that is under budget before the prefix and over it after. Canonical example: the prompt-argument measurement in `src/orchestrator/phases/spec-review.ts` against `claudeBackend` in `src/orchestrator/agents/claude.ts`.

---

### A line-structured validator needs its item grammar written into the prompt that produces the text

*(2026-12-30, source: multi-slot-spec-review)*

The lens validator parsed tagged findings and untagged evidence by indentation, but the lens prompt never said what a finding looked like. Four review rounds then found new shapes each time: evidence sub-bullets rejected, a `[blocking]` item beneath a `[nit]` accepted or rejected depending on indentation, and a bundle's task name placed where the parser could not read it. Each fix moved the edge. Prevention: before writing a validator for model output, write the item grammar (one top-level item per finding, tag first, evidence indented, the task id position for bundles) into the prompt, then test the validator on the sub-bullet, nested-tag and bundle forms. Also make a section-level check classify every item, not just one, since `some()` over tags let a single tagged item validate an approval that also held a blocking item. Canonical example: `isValidSpecReviewLensReturn` in `src/orchestrator/phases/spec-review.ts` and the format section of `src/orchestrator/prompts/templates/spec-review-lens.md`.

---

### Build a read-only prompt from a template flag, not by cutting a rendered prompt body

*(2026-12-30, source: multi-slot-spec-review)*

The first lens prompt reused the single-session review body and removed the writer's startup text by splitting and replacing the rendered prose. The read-only lens therefore still received "Edit files in the working tree only" and "Record it as a Blocker in handoff.md", and the only write guard on an agy lens is its prompt. A later reword of the source prose could leak writer instructions again without a failing test. Prevention: when two prompts share a body but differ in what the agent may do, put the difference behind a template flag or a separate template, and assert in tests that the read-only render contains no file-editing, artifact-writing or phase-command text, for first-pass and reroute forms. Canonical example: `promptSpecReviewLens` and `promptSpecReviewForeman` in `src/orchestrator/prompts/index.ts`.

---

### Inventory every argument a hooked tool actually receives from transcripts, not only from its documented example

*(date 2026-12-31, source: cross-harness-guard-hook)*

The Antigravity hook docs show one argument for `run_command` (`args.CommandLine`), and the spec resolved shell rules against the hook's `payload.cwd` alone. Local session transcripts showed a second argument, `args.Cwd`, on 70 of 599 `run_command` calls, and a relative `status.json` write or bare `gh pr merge` under that argument was checked against the wrong directory. The plan noted the gap in `notes.md` but followed the spec, so it surfaced only in code review round 3 and cost a reroute. Prevention: before a spec fixes the input contract of a tool a hook inspects, count the argument keys that appear in the local transcripts for that tool (grep the recorded calls, not only the docs), and decide for each key whether the rules read it. A plan that finds a spec gap should raise it before implement, not record it in notes.

---

### A shared matcher helper that replaces per-harness rules changes the existing harness too; list that side effect in the Judgment Calls

*(date 2026-12-31, source: cross-harness-guard-hook)*

The spec unified matcher evaluation across Claude, Codex and Antigravity into one space-tolerant helper, to keep existing Claude `Bash | Edit | Write | MultiEdit` configs working. The Judgment Calls row gave that as the reason and did not mention the other effect: a hand-written Antigravity matcher with spaces around the pipes, or an invalid regex, now reads as covering the tools, when Antigravity's regex matcher would never fire it. Review found it after implementation (NIT-1). Prevention: when a shared helper replaces a rule that only one backend used, state in the spec's Judgment Calls what the helper now accepts for every backend, including inputs the backend's own matcher would reject. Then test those inputs against that backend's documented matcher semantics. Canonical example: `matcherCovers` in `src/cli/commands/doctor.ts`.
