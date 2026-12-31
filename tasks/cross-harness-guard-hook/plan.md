# Implementation Plan: cross-harness-guard-hook

> Written by: author | Implements: `tasks/cross-harness-guard-hook/spec.md`

## Approach

Keep one guard script. Split payload handling from rule evaluation: Claude/Codex payloads and Antigravity payloads each get a small adapter, and both call the same two evaluators (`evaluateShell`, `evaluateStatusWrite`). In `doctor.ts`, pull the matcher and `PreToolUse` walking logic out of `readGuardHookTools` into helpers that the Claude, Codex and Antigravity checks share. Then update docs, mirrors and `dist/`.

Spec review verdict: approved, no nits to carry.

### Feasibility check

- **Exists:** confirmed by reading the code. Guard: `main`, `evaluate`, `isTaskStatusFile`, `statusRuleBash`, `monitorRule`, `mergeRule` in `.claude/hooks/canon-guard.mjs`. Doctor: `GUARD_HOOK_*`, `readGuardHookTools`, `readGuardHookToolsFromProject`, `guardHookRegistration`, `checkGuardHook` (lines 95-195), `configChecks` (line 1008). The spec's README, docs and BACKLOG line numbers are current. New names in this plan do not exist yet.
- **Real path:** hook stdin → `main()` → `evaluate()` → rules → stdout, always exit 0. `canon doctor` → `doctorCmd` → `configChecks` → `printCheck`. The three shell rules already take `cwd` from the payload, so Antigravity needs no rule change.
- **Callers:** `evaluate()` is called only by `main()`. `readGuardHookTools` is called only by `guardHookRegistration` and `readGuardHookToolsFromProject`. `guardHookRegistration` is also used by `guardHookNotice` in `src/cli/commands/upgrade.ts`; its return contract does not change, but it inherits the wider matcher (`.*`, regex), so `canon upgrade` stops nagging for those matchers. That is intended and needs no edit there.
- **Tests that can fail:** named per test in the Testing Plan. The fail-open cases already pass today, so each starts from a payload the same test proves is denied, with one field broken.
- **Predicates:** boundary values are listed in Steps 1 and 2. I ran the matcher helper below against nine matcher/tool pairs, and both hook commands through `sh -c` (Codex: root, subdirectory, linked worktree, non-git directory; Antigravity: from `.agents/`) with the current script. All behaved as the spec states.
- **Scope:** every file below is in the spec's Affected Files.
- **Async/stateful:** N/A, both are synchronous one-shot processes.

### Traps to know before starting

1. **TDZ in the guard.** `main()` runs near the top of the module, above most function declarations. Functions hoist, but a new top-level `const` placed below the `try { main(); }` block throws when read, and the `catch` turns that into a silent allow. Put any new constant beside `WRAPPERS` at the top.
2. **`docs-refs-check` rejects backticked paths that do not exist here.** `.codex/hooks.json`, `.agents/hooks.json` and `.codex/config.toml` are not in this repo, and `.codex` and `.agents` are checked directories. Outside fenced blocks in README, `docs/`, `.canon/hooks/README.md` and `handoff.md`, write them as `<project>/.codex/hooks.json` in backticks (I confirmed this form passes) or without backticks.
3. **Some doctor tests run `dist/`** (`runDistCli`). Run `npm run build` before `npm test`.
4. **Existing test at `tests/cli.test.ts` around line 4729** asserts that an `agy-codex` doctor run never prints `.claude/settings`. Do not mention that path in the Codex or Antigravity check details.
5. **AC-13 greps added lines in `doctor.ts`** for `writeFile`, `mkdir`, `homedir`, `HOME`, `chmod`, `symlink` and similar. Keep those words out of new code and comments, and don't move existing lines that contain them.

## Steps

### Step 1: Antigravity support in the guard script

Files: `.claude/hooks/canon-guard.mjs`

Replace the body of `main()` after the parse, and restructure `evaluate()`:

```js
// beside WRAPPERS, at the top of the file (see trap 1)
const CLAUDE_WRITE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit']);
const AGY_WRITE_TOOLS = new Set(['write_file', 'edit_file']);

function main() {
    if (process.env.CANON_GUARD_TEST_THROW === '1') throw new Error('test seam');
    const payload = JSON.parse(readFileSync(0, 'utf8'));
    if (isAntigravityPayload(payload)) {
        // Antigravity parses stdout strictly: only its own keys, no Claude envelope.
        const reason = evaluateAntigravity(payload);
        if (reason) process.stdout.write(JSON.stringify({ decision: 'deny', reason }));
        return;
    }
    const reason = evaluate(payload);
    // existing hookSpecificOutput write, unchanged
}

function isAntigravityPayload(payload) {
    return isRecord(payload) && payload.hookEventName === 'PreToolUse' && isRecord(payload.toolCall);
}

function evaluateAntigravity(payload) {
    const { cwd, toolCall } = payload;
    if (typeof cwd !== 'string' || cwd === '' || !isRecord(toolCall.args)) return null;
    if (toolCall.name === 'run_command') return evaluateShell(toolCall.args.CommandLine, cwd);
    if (AGY_WRITE_TOOLS.has(toolCall.name)) return evaluateStatusWrite(toolCall.args.Path, cwd);
    return null;
}

function evaluateShell(command, cwd) {
    if (typeof command !== 'string') return null;
    const commands = scan(command);
    return statusRuleBash(commands, cwd) ?? monitorRule(commands) ?? mergeRule(commands, cwd);
}

function evaluateStatusWrite(filePath, cwd) {
    return isTaskStatusFile(filePath, cwd)
        ? statusReason(path.basename(path.dirname(path.resolve(cwd, filePath))))
        : null;
}
```

`evaluate()` keeps its existing payload guard, then:

- `CLAUDE_WRITE_TOOLS.has(tool_name)` → `evaluateStatusWrite(tool_input.file_path, cwd)`
- `tool_name === 'Bash'` → `evaluateShell(tool_input.command, cwd)`
- anything else → `null`

Rules:

- `isTaskStatusFile` already rejects a non-string or empty path, so check it before `path.resolve`, as above.
- Always pass `payload.cwd`. Never use `process.cwd()`: Antigravity runs the hook from `.agents/`.
- Do not strip quotes from `Path` or guess other key names. An unknown shape fails open.
- `run_command` also accepts an optional `args.Cwd`. The spec resolves against `payload.cwd` only, so do not read it here (recorded in `notes.md`).

Then run `npm run sync-templates` to refresh `templates/.claude/hooks/canon-guard.mjs`. Never edit the mirror by hand.

### Step 2: Doctor constants, shared helpers and checks

Files: `src/cli/commands/doctor.ts`

**2a. Constants**, after `RECOMMENDED_GUARD_HOOKS`, with the same drift comment and `as const`:

```ts
export const CODEX_GUARD_HOOK_TOOLS = ['Bash'] as const;
export const RECOMMENDED_CODEX_GUARD_HOOKS = {
    hooks: {
        PreToolUse: [{
            matcher: 'Bash',
            hooks: [{
                type: 'command',
                command: 'root=$(git rev-parse --show-toplevel 2>/dev/null); test -n "$root" && test -f "$root/.claude/hooks/canon-guard.mjs" && node "$root/.claude/hooks/canon-guard.mjs" || true',
                timeout: 10,
            }],
        }],
    },
} as const;

export const AGY_GUARD_HOOK_TOOLS = ['run_command', 'write_file', 'edit_file'] as const;
// Antigravity keys hooks by name at the top level and runs them from the directory holding hooks.json.
export const RECOMMENDED_AGY_GUARD_HOOKS = {
    'canon-guard': {
        PreToolUse: [{
            matcher: 'run_command|write_file|edit_file',
            hooks: [{
                type: 'command',
                command: 'test -f ../.claude/hooks/canon-guard.mjs && node ../.claude/hooks/canon-guard.mjs || true',
                timeout: 10,
            }],
        }],
    },
} as const;
```

**2b. Shared helpers**, replacing the inline logic in `readGuardHookTools`:

```ts
function matcherCovers(matcher: unknown, tool: string): boolean {
    if (typeof matcher !== 'string') return true;
    const trimmed = matcher.trim();
    if (trimmed === '' || trimmed === '*' || trimmed === '.*') return true;
    const names = trimmed.replace(/[\^$()]/g, '').split('|').map(name => name.trim());
    if (names.includes(tool)) return true;
    try { return new RegExp(`^(?:${trimmed})$`).test(tool); }
    catch { return false; }
}

function guardedTools(preToolUse: unknown, targets: readonly string[]): Set<string> {
    const entries = Array.isArray(preToolUse) ? preToolUse : [preToolUse];
    const tools = new Set<string>();
    for (const entry of entries) {
        if (!isRecord(entry)) continue;          // also skips undefined and null
        const innerHooks = Array.isArray(entry.hooks) ? entry.hooks : [];
        const runsGuard = innerHooks.some(hook =>
            isRecord(hook) && typeof hook.command === 'string' && hook.command.includes('canon-guard.mjs'));
        if (!runsGuard) continue;
        for (const tool of targets) if (matcherCovers(entry.matcher, tool)) tools.add(tool);
    }
    return tools;
}

type HookConfig = { status: 'missing' | 'invalid' } | { status: 'ok'; value: unknown };
function readHookConfig(filePath: string): HookConfig { /* existsSync → missing; try JSON.parse(readFileSync) → ok; catch → invalid */ }

function guardScriptPresent(cwd: string): boolean { /* the statSync(...).isFile() try/catch now inside checkGuardHook */ }
```

- `readGuardHookTools(settingsPath)` becomes: read the config; if not `ok`, or the value or its `hooks` is not a record, return an empty set; otherwise `guardedTools(value.hooks.PreToolUse, GUARD_HOOK_TOOLS)`.
- `checkGuardHook` uses `guardScriptPresent`. Its labels, statuses and text stay byte-identical, including staying silent about invalid Claude settings JSON (`checkRecommendedPermissions` already reports that).

**2c. `checkCodexGuardHook(cwd): Check`** (exported). Label `.codex/hooks.json`; reads `join(cwd, '.codex', 'hooks.json')`.

- Collect `problems`: script missing (reuse the "run `canon upgrade` to restore it" wording); then either `` `.codex/hooks.json` is not valid JSON `` or, when `Bash` is not covered, "canon-guard.mjs is not registered for Bash in `.codex/hooks.json`". A missing file, a non-object value and an unrelated `Bash` hook all count as not registered.
- No problems → `pass`, detail exactly `registered for Bash (apply_patch is not covered)`.
- Otherwise → `warn`: the problems joined with `; `, then "merge this snippet into `.codex/hooks.json`, then approve the hook with `/hooks` in Codex CLI (see the canon-ai README "Guard hooks")", then a newline and `JSON.stringify(RECOMMENDED_CODEX_GUARD_HOOKS, null, 2)`. For invalid JSON, say to fix the file first.

**2d. `checkAgyGuardHook(cwd): Check`** (exported). Label `.agents/hooks.json`; reads `join(cwd, '.agents', 'hooks.json')`.

- If the parsed value is a record, loop over `Object.values(value)`. Skip any entry that is not a record (`$schema` string, `null`, array) or has `enabled === false`. Union `guardedTools(entry.PreToolUse, AGY_GUARD_HOOK_TOOLS)`.
- Only the literal `false` disables. A missing or any other `enabled` value counts as enabled.
- Problems: script missing; invalid JSON; or uncovered tools. With none covered, say "not registered in `.agents/hooks.json`"; with some covered, say "registered, but misses <tools joined with `, `>". Name the uncovered tools in both cases.
- `pass` detail exactly: `registered for run_command, write_file and edit_file (write_file/edit_file hook payload not yet verified live)`.
- `warn` embeds `JSON.stringify(RECOMMENDED_AGY_GUARD_HOOKS, null, 2)`.

**2e. Wire into `configChecks`:**

- Add `checkCodexGuardHook(cwd)` to the existing `requiredAgents.has('codex')` spread beside `checkCodexProjectTrust(cwd)`.
- Add `...(requiredAgents.has('agy') ? [checkAgyGuardHook(cwd)] : [])` directly before the `checkAgy(...)` spread.
- `requiredAgents` is empty on a provider error, so neither fires then.

### Step 3: Guard script tests

Files: `tests/canon-guard.test.ts`

Leave existing tests unchanged. Add an `agyPayload(name, args, cwd)` builder (include `conversationId`, `stepIdx` and `workspacePaths` as in the documented payload) and a `runAgy(payload, options)` helper that spawns the script like `runGuard`, asserts exit 0, and returns `{ stdout, parsed }`. An `assertAgyDenied` helper asserts `Object.keys(parsed)` deep-equals `['decision', 'reason']`, `decision === 'deny'` and a non-empty `reason`. Cases are in the Testing Plan.

### Step 4: Doctor and README tests

Files: `tests/cli.test.ts`

Add unit tests beside the `checkGuardHook` group using `withTempDir`, `writeGuardScript` and two small writers for the new config files. Add the README drift tests after the existing one at line 4132. Extend two existing `runDistCli` doctor tests for gating instead of adding new subprocess tests (Slow Test Discipline).

### Step 5: README

Files: `README.md`

- **`### Guard hooks (recommended)`**
  - Line 279: canon never writes the Claude settings files, `<project>/.codex/hooks.json` or `<project>/.agents/hooks.json`; when registered, the hook redirects the agent (not "Claude") away from the three bypasses.
  - Keep the Claude JSON block first. Introduce it as the Claude Code registration, without adding any other `json` fence before it.
  - After it, add `#### Codex CLI` and `#### Antigravity`, each with one `json` fence equal to its constant.
  - Codex text: merge into `<project>/.codex/hooks.json`; approve the new or changed hook with `/hooks` in Codex CLI, since it does not run until approved; covers `Bash` only, so `apply_patch` edits are not covered; `canon doctor` reads only that file, not hooks written inline in `<project>/.codex/config.toml`.
  - Antigravity text: merge into `<project>/.agents/hooks.json`; the command relies on Antigravity running hooks from `.agents/`, so this snippet is for project config, not the global one; it needs a POSIX shell; the `write_file`/`edit_file` hook payload has not been verified live, and the hook allows the call if the shape differs.
- **Coverage paragraph (line 306)**: rewrite per harness. `canon doctor` warns until the script is present and registered for each agent CLI your roles use. Claude Code: shell rules on Bash, `status.json` rule on Edit/Write/MultiEdit; PowerShell sessions (the Windows default) get only the latter. Codex CLI: Bash only. Antigravity: `run_command`, `write_file`, `edit_file`. Keep "This is a guardrail against habit, not a security boundary." Do not reuse the retired phrases in AC-14's grep.
- **Lines 194 and 350**: Claude permission, guard-hook and gitignore checks run when the provider uses Claude Code or a Claude settings file exists; Codex and Antigravity guard-hook checks run when a role requires that backend.
- **Line 540**: "guard hook for Claude Code, Codex CLI and Antigravity (registration is recommend-only; canon never writes the hook settings files)".

### Step 6: Other docs

Files: `docs/pipeline-orchestrator.md`, `.canon/hooks/README.md`, `docs/BACKLOG.md`, `docs/codebase-map.md`, `docs/decisions.md`

- **`docs/pipeline-orchestrator.md` line 68**: "If this project registers canon's guard hook, the registered agent CLI (Claude Code, Codex CLI or Antigravity) also refuses a piped …". Leave the rest. Then run `npm run sync-templates`.
- **`.canon/hooks/README.md` line 5**: "canon's guard hook for Claude Code, Codex CLI and Antigravity, installed at …"; it registers through a recommend-only entry in each tool's own hook settings. This file has no `templates/` mirror.
- **`docs/BACKLOG.md` line 230**: change to `[x]` and add one bullet: shipped by `cross-harness-guard-hook`, covering Antigravity `run_command`/`write_file`/`edit_file` and Codex `Bash`; Codex `apply_patch` is deferred until its hook payload is captured live, and `SessionStart` injection was not part of this task.
- **`docs/codebase-map.md` line 194**: rename the row to "Guard hook (Claude Code, Codex CLI, Antigravity)", keep the deny list, and name all three `RECOMMENDED_*` constants in `src/cli/commands/doctor.ts`. **Line 47**: add `checkCodexGuardHook` (when a role uses Codex) and `checkAgyGuardHook` (when a role uses Antigravity).
- **`docs/decisions.md` lines 553-559**, that entry only:
  - *What*: "When registered in Claude Code, Codex CLI or Antigravity, …". Registration is recommended for all three through the canon-ai README and `canon doctor`; `canon upgrade` and `/canon-init` cover Claude Code only. Canon never writes the two Claude settings files, `<project>/.codex/hooks.json` or `<project>/.agents/hooks.json`.
  - *Why*: unchanged.
  - *Rule*: replace the first two sentences with per-harness coverage: Claude Code `Bash`, `Edit`, `Write`, `MultiEdit` (PowerShell sessions get only the file-edit rule); Codex CLI `Bash` only, `apply_patch` not covered; Antigravity `run_command`, `write_file`, `edit_file`, with the file-tool hook payload not verified live. Keep fail-open, "guardrail against habit, not a security boundary", no adopter-settings writes, and the `/canon-init` consent sentence.
  - Confirm these edits land in the task worktree (`git status`), not the main checkout.

### Step 7: Build and validate

Files: `dist/cli/index.js`, `templates/.claude/hooks/canon-guard.mjs`, `templates/docs/pipeline-orchestrator.md`

1. `npm run sync-templates`, then `npm run build`.
2. In parallel: `npm run lint`, `npm run type-check`, `npm run sync-templates:check`, `npm run docs-refs-check`.
3. `npm test`.
4. Run the greps from AC-11, AC-13 and AC-14. AC-13 uses `main` as the base; before the auto-commit, run the same checks with `git diff origin/main`.
5. `git diff --exit-code -- dist/` can only pass once `dist/` is committed. Before that, build twice and confirm the second build changes nothing, and say so in the handoff.

If only `dist/cli/index.js` changes, as expected, the handoff needs no row for the other bundle. List both `templates/` mirrors in the handoff Changes table.

## Testing Plan

**Unit, `tests/canon-guard.test.ts`**

| Test | Why it fails without the change |
|---|---|
| Antigravity `run_command` denied, one case per shape: `>` and `>>` redirect, `tee`, `sed -i`, `perl -pi`, `mv`, `cp`, `install`; `canon run foo \| tail`, `canon watch foo \|& grep x`, `canon run foo --ship \| tail`; `tail -f` and sleep-loop on `.canon-run.log`; `gh pr merge 12` and `gh pr merge task/foo` (with `makeGhShim`) | Today the payload has no `tool_input`, so stdout is empty |
| Same payload kind with process cwd = `<repo>/.agents` (create it): `echo x > tasks/foo/status.json` with `payload.cwd` = repo, and bare `gh pr merge` with `payload.cwd` = `internalWorktree` (branch `task/foo`) while the process sits in the repo on `main` | Also fails if the code uses `process.cwd()` |
| `write_file` and `edit_file` denied for: relative path from repo; `status.json` with `payload.cwd` = `<repo>/tasks/foo`; absolute path in main, internal and external worktrees; all with process cwd = `<repo>/.agents`. Assert `reason` contains `tasks/foo/status.json` | Empty stdout today |
| Claude `Edit` with `status.json` (cwd `<repo>/tasks/foo`) and `tasks/foo/./status.json`: reason contains `tasks/foo/status.json` and not `tasks/./` | Today's reason says `tasks/./status.json` |
| Antigravity allowed, empty stdout: `cat tasks/foo/status.json`, `canon watch foo`, `gh pr merge 13`; writes to `tasks/foo/spec.md` and to `tasks/foo/status.json` in `noCanonRepo` | Guards against over-blocking |
| Antigravity fail-open: from a payload asserted denied first, break one field at a time: `cwd` missing, `''`, number; `args` missing, `null`, array, string; `CommandLine` missing, number; `Path` missing, `''`, number; `toolCall.name` = `read_file`; `CANON_GUARD_TEST_THROW=1`. Expect exit 0 and empty stdout | The denied baseline fails today, so the group is not vacuous |
| Codex-shaped `Bash` payload: denied output has exactly the three `hookSpecificOutput` keys; allowed command gives empty stdout | Preservation test, already green (AC-4) |
| `RECOMMENDED_CODEX_GUARD_HOOKS` through `sh -c`: empty stdout when the script is absent and from a non-git directory; deny from repo root, nested subdirectory and linked worktree. Commit the script in the fixture **before** `git worktree add`, or the worktree has no copy | New export |
| `RECOMMENDED_AGY_GUARD_HOOKS` through `sh -c` from `<project>/.agents`: empty stdout when absent, exact-key deny when installed | New export |
| Antigravity deny reasons are adopter-safe and end with the next action (same regexes as the existing reasons test) | Empty stdout today |

**Unit, `tests/cli.test.ts`**

- `checkCodexGuardHook`:
  - Recommended config plus script → pass with the exact detail.
  - Warn cases: file absent, script missing, unrelated `Bash` hook, guard on matcher `Edit`, invalid JSON (`/not valid JSON/`), non-object JSON (`[]`, `null`).
  - The registration warnings include `/hooks` and the snippet.
- `checkAgyGuardHook`:
  - Pass (exact detail): recommended config; coverage split across two enabled hooks; `PreToolUse` as a single object; `$schema`, `null` and array siblings next to a valid hook.
  - Warn: file absent; `run_command` only (names `write_file` and `edit_file`); `enabled: false`; a split where one half is disabled; script missing; invalid JSON; invalid regex.
- Shared matcher, through the exported checks: `'Bash | Edit | Write | MultiEdit'` gives Claude `full` and Codex pass; `'.*'`, `'*'`, `''` and a missing matcher cover everything; `(write|edit)_file` covers those two but not `run_command`; `run` does not cover `run_command`. For the invalid regex use `[`. Do not use `[|Bash`: the literal split matches `Bash` by design.
- README drift: one regex per subsection, anchored from `### Guard hooks` through `#### Codex CLI` or `#### Antigravity` to the next `json` fence, deep-equal to the constant.
- Gating, inside the existing five-provider loop (around line 4739): `.codex/hooks.json` appears for `mixed`, `codex` and `agy-codex` only; `.agents/hooks.json` appears for `agy-codex` and `agy` only. In the invalid-provider test (around line 4606), neither appears. These fail if the checks are exported but not wired.

**E2E**: N/A.

**Manual**: the spec's Human Test Plan. The live Antigravity run is the only check of the real `write_file`/`edit_file` payload, so note it in the PR body.

## Rollback Plan

Revert the PR. There is no data or schema change. An adopter who already registered the Codex snippet keeps working, because that payload is handled by the original code path. A registered Antigravity snippet becomes a no-op that allows every call.

## Reroute Plan

> Reroute round 1. Implements the spec section "Amendment — Resolve Antigravity `run_command` `args.Cwd`" (AC-15, AC-16). Amendment review verdict: approved, no nits.

### Round Scope

- **Feasibility:**
  - *Exists:* `evaluateAntigravity`, `evaluateShell` and `isTaskStatusFile` in `.claude/hooks/canon-guard.mjs`; `runAgy`, `agyPayload` and `withCanonRepo` in `tests/canon-guard.test.ts`. `resolveCommandCwd` is new.
  - *Real path:* stdin → `main()` → `evaluateAntigravity()` → `evaluateShell(CommandLine, cwd)` → `statusRuleBash` / `mergeRule`. Both rules already take `cwd` as a parameter, so only the value passed in changes. Nothing on this path reads `args.Cwd` today.
  - *Callers:* `evaluateAntigravity` is called only by `main()`. `evaluateShell` has two callers, `evaluate()` (Claude/Codex, unchanged) and the `run_command` line in `evaluateAntigravity`.
  - *Tests that can fail:* I ran the helper below against the committed script in a throwaway repo, with the hook process in `.agents/`. All four AC-15 shapes (relative, absolute, `~/`, worktree merge) went from allowed to denied with the expected reason. The AC-16 cases already pass today, as expected for preservation tests; Step 1 says which wrong fix each one catches.
  - *Predicates:* absent, `null`, number, `""` and whitespace-only `args.Cwd` fall back to `payload.cwd`. A bare `~` is not expanded, the same as `isTaskStatusFile`. A directory that does not exist makes the branch lookup fail, so the call is allowed.
  - *Scope:* every file below is in the amendment's Affected Files.
  - *Async/stateful:* N/A, one-shot synchronous process.
- **Already done, do not re-plan:** Steps 1-7 of the original plan are committed at `4a1bf3d`. The archived review's round 3 marks AC-1 to AC-14 met and CB-1 to CB-8 fixed. SG-1 is its only open finding, and this amendment resolves it. Its optional nits are out of scope.
- **Superseded:** the original Step 1 rule "`run_command` also accepts an optional `args.Cwd` … do not read it here" no longer applies. `write_file` and `edit_file` still resolve against `payload.cwd` only.

#### Step 1: Write the AC-15 and AC-16 tests first

Files: `tests/canon-guard.test.ts`

Add two tests after "Antigravity malformed and unhandled payloads fail open". Use `withCanonRepo`, create `<repo>/.agents`, and run every case from there through `runAgy(agyPayload('run_command', { CommandLine, Cwd }, payloadCwd), agents, env)`. Leave existing tests unchanged.

**AC-15, `payload.cwd` = `fixture.repo` (on `main`):**

| `CommandLine` | `Cwd` | Reason must contain |
|---|---|---|
| `echo x > status.json` | `tasks/foo` | `tasks/foo/status.json` |
| `echo x > status.json` | `<repo>/tasks/foo` (absolute) | `tasks/foo/status.json` |
| `echo x > status.json` | `~/repo/tasks/foo`, with `HOME` and `USERPROFILE` set to `fixture.root` | `tasks/foo/status.json` |
| `gh pr merge` | `fixture.internalWorktree` (branch `task/foo`) | `canon run foo --ship` |

- For each row, assert that the sorted keys are exactly `['decision', 'reason']` and that `decision` is `deny`. `runAgy` already asserts exit `0`.
- Controls: both commands without `Cwd` give empty stdout. This proves `Cwd` causes the denial.
- Opposite direction: `echo x > status.json` with `payload.cwd` = `<repo>/tasks/foo` and `Cwd` = `fixture.repo` gives empty stdout. The current code wrongly denies it.
- The bare merge reads the branch from `git`, so it needs no `gh` shim.

**AC-16:**

- For `Cwd` absent, `''`, `'   '`, `123` and `null`, with `payload.cwd` = `fixture.repo`: `echo x > tasks/foo/status.json` is denied and `echo okay` gives empty stdout. The number case catches a missing type check (`path.resolve` throws, so the call is allowed). The whitespace case catches a missing `trim()` check.
- For `payload.cwd` missing and `''`, with `Cwd` = absolute `<repo>/tasks/foo`: `echo x > status.json` gives empty stdout. Use the absolute path, so the test fails if the code accepts `args.Cwd` alone. `agyPayload` always sets `cwd`, so build the missing case as an inline object, as the existing malformed-payload test does.

**Red-first evidence:** before editing the guard, run `node --import tsx --test tests/canon-guard.test.ts` and record the AC-15 failure (allowed, empty stdout). An `assert` stops at the first failing row, so use one `t.test` subtest per row to show each shape failing. If the AC-16 test fails at this point, the test is wrong.

#### Step 2: Resolve `args.Cwd` in the guard

Files: `.claude/hooks/canon-guard.mjs`, `templates/.claude/hooks/canon-guard.mjs`

In `evaluateAntigravity`, change only the `run_command` line, and add the helper below the function:

```js
    if (toolCall.name === 'run_command') {
        return evaluateShell(toolCall.args.CommandLine, resolveCommandCwd(cwd, toolCall.args.Cwd));
    }
```

```js
// Antigravity's run_command can set its own working directory; payload.cwd is only the default.
function resolveCommandCwd(cwd, argCwd) {
    if (typeof argCwd !== 'string' || argCwd.trim() === '') return cwd;
    const expanded = argCwd.startsWith('~/') ? path.join(os.homedir(), argCwd.slice(2)) : argCwd;
    return path.resolve(cwd, expanded);
}
```

- Keep the `payload.cwd` check at the top of `evaluateAntigravity` as it is. It keeps AC-3 true.
- `trim()` only tests for emptiness. Resolve the original string.
- Use a function declaration, not a top-level `const` (trap 1 in the original plan).
- Do not refactor the `~/` expansion in `isTaskStatusFile` to share code. That is outside this amendment.
- Run `npm run sync-templates` to update the mirror. Never edit it by hand.

#### Step 3: Validate and update the handoff

Files: `tasks/cross-harness-guard-hook/handoff.md`

1. Rerun `node --import tsx --test tests/canon-guard.test.ts`. Both new tests pass and no existing test changes result.
2. Run `npm run build`, then `git diff --exit-code -- dist/`. Expect no change, because the guard script is not bundled into `dist/`. If `dist/` does change, find out why before listing it.
3. Run `npm run lint`, `npm run type-check`, `npm run sync-templates:check`, `npm run docs-refs-check`, then `npm test`.
4. Append the next `## Iteration N` section to the handoff, with:
   - a Changes row for the guard and its mirror, and one for the test file;
   - AC-15 and AC-16 as met, under AC deltas;
   - a Red-First Evidence row for AC-15, run against `4a1bf3d`;
   - a note that the `args.Cwd` blocker carried in Iterations 2 and 3 is resolved by the amendment;
   - updated Self-Check rows: Test integrity (add the new tests) and Sibling parity (`write_file`/`edit_file` have no `Cwd` in the spec, and Claude/Codex payloads are unchanged).

No docs change: a search of `README.md`, `docs/` and `.canon/` found no text saying which directory Antigravity commands resolve against.

**Rollback:** revert this round's commit. The guard goes back to resolving against `payload.cwd` only.
