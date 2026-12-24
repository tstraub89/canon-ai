# Implementation Plan: pr-refresh-existing-body

> Written by: Claude | Implements: `tasks/pr-refresh-existing-body/spec.md`

## Approach

Add a `PATCH`-based `updatePRBody()` to `src/orchestrator/forge.ts` (mirroring `createDraftPR()`'s temp-file `--input` pattern), and call it from the `openPR !== null` branch of `reportOrCreatePR()` in `src/orchestrator/main.ts` when an authoritative body resolves. Reuse `resolveCanonPrBody()` and `resolveQaPrBody()` unchanged; do not run the template/commit-subject fallback chain on refresh.

Spec review verdict: approved, no nits.

**Feasibility check (searched in this session):**
- **Exists:** `reportOrCreatePR` (`main.ts:1310`), `recordPinnedPRNumber` (`:1299`), `resolveCanonPrBody` (`:1134`), `resolveQaPrBody` (`:1149`), `formatExistingPRMessage` (`:1280`), `getTitle`, `splitForge` import (`:21`), `ghApi`/`REPO`/`createDraftPR` (`forge.ts:55,59,126`). No `updatePRBody` exists yet.
- **Real path:** `commitHumanReviewFiles()` calls `reportOrCreatePR(taskIds, branchName, cwd)` at `main.ts:1687` and `:1806`; the `human_review`, `complete` and `--full-send` callers all go through `commitHumanReviewFiles`. `createDraftPRForTask` resolves the body from `splitWorktree.getActiveCwd(taskIds)`; the refresh uses the `cwd` parameter per the spec. In the existing-PR tests `cwd` and `getActiveCwd` should agree, but the implementer must confirm which directory the new integration test's `pr-body.md` has to live in by running it, and put the file there (record the finding in handoff).
- **Callers:** `reportOrCreatePR` is only called at `:1687` and `:1806` (module-private). Its contract gains one failure mode (`die()` on PATCH failure), which both callers already tolerate as they tolerate `createDraftPRForTask`'s `die()`. `updatePRBody` is new, so there are no other callers.
- **Tests that can fail:** AC-2/3 tests fail pre-fix because no `PATCH` is sent (fake `gh` records payload only on PATCH; assert the payload file exists and its `body` matches). AC-4 tests assert the PATCH payload file is absent (fail if code PATCHes a template body). AC-5 injects `FAKE_GH_PR_UPDATE_FAIL` and asserts nonzero exit, `#<n>` and stderr in output, and `.pr-number` content. After writing each, temporarily remove the new call and confirm the AC-2/3/5 tests go red.
- **Predicates:** body resolution: `CANON_PR_BODY` unset or `''` → `null` (falls to file). `resolveQaPrBody` fallback covers `taskIds.length !== 1`, missing file, stub/blank file. A populated file whose content is whitespace-only is already classified as a template by `isPrBodyTemplate` (confirm by reading `splitValidation.isPrBodyTemplate`; do not add a second check). Empty `body` string must never be PATCHed.
- **Scope:** all steps touch only files in the spec's Affected Files (`forge.ts`, `main.ts`, `cli.ts`, `README.md`, docs + SKILL + their `templates/` mirrors, the four test files, `dist/`).
- **Async/stateful:** synchronous, single `gh` call, no re-entry concerns. Ownership: `.pr-number` pinned before the PATCH so a failure leaves retry/`--ship` state intact. Temp dir removed in `finally`.

## Steps

### Step 1: `updatePRBody()` in forge

Files: `src/orchestrator/forge.ts`

Add after `createDraftPR`:

```ts
export function updatePRBody(prNum: number, body: string): { ok: true } | { ok: false; stderr: string } {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canon-pr-'));
    const payloadPath = path.join(dir, 'payload.json');
    try {
        fs.writeFileSync(payloadPath, JSON.stringify({ body }), 'utf8');
        const result = ghApi(['-X', 'PATCH', `${REPO}/pulls/${prNum}`, '--input', payloadPath]);
        return result.ok ? { ok: true } : { ok: false, stderr: result.stderr };
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
```

### Step 2: Refresh in `reportOrCreatePR()`

Files: `src/orchestrator/main.ts`

In the `openPR !== null` branch, after `info(formatExistingPRMessage(...))` and `prNum = openPR`:

1. `recordPinnedPRNumber(taskIds, openPR)` first (the existing trailing call stays; it is idempotent via `alreadyPinned`).
2. `const title = getTitle(splitState.readStatus(taskIds[0]))`; `let body = resolveCanonPrBody(taskIds, title)`; if `null`, `const qa = resolveQaPrBody(taskIds, cwd)`; `body-file` → `fs.readFileSync(qa.path, 'utf8')`; `fallback` → `info(\`Existing PR #${openPR} body left unchanged (${qa.reason}).\`)`.
3. If `body !== null`: `const updated = splitForge.updatePRBody(openPR, body)`; `!updated.ok` → `die(\`Failed to update body of PR #${openPR}: ${updated.stderr || 'unknown error'}\`); return;` else `info(\`Updated PR #${openPR} body from ${source}\`)` (source = `CANON_PR_BODY` or the `pr-body.md` path).

Keep `formatExistingPRMessage()` unchanged. Extend the doc comment above `reportOrCreatePR()` (the "Idempotent `--pr`" block) to say an existing open PR's body is refreshed from `CANON_PR_BODY` / populated single-task `pr-body.md`, replacing GitHub-side edits, and left unchanged on fallback/bundles. Extract the refresh into a small helper (`refreshExistingPRBody(taskIds, openPR, cwd)`) if it keeps `reportOrCreatePR` readable.

### Step 3: Test fakes

Files: `tests/run-task-safety-helpers.ts`, `tests/run-task-ship-helpers.ts`

- Safety helpers fake `gh`: before the generic `path.includes("/pulls/")` branch add `if(path.includes("/pulls/")&&method==="PATCH"){if(truth("FAKE_GH_PR_UPDATE_FAIL"))fail(e.FAKE_GH_PR_UPDATE_ERROR||"PR update failed");if(e.FAKE_GH_UPDATE_PAYLOAD)fs.copyFileSync(input,e.FAKE_GH_UPDATE_PAYLOAD);out("{}");process.exit(0);}`, and add `&&method==="GET"` to the generic branch.
- Ship helpers fake `gh` (line ~91): add `&&method==="GET"` to the `/pulls/:n` branch (AC-7). An unexpected PATCH then falls to the existing "unexpected gh api args" failure. Run the ship test suite after.

### Step 4: Unit tests for `updatePRBody`

Files: `tests/forge-rest.test.ts`

- Import `updatePRBody`. Add it to `exerciseForgeCalls()` (`updatePRBody(7, 'Body')`), bump both `apiCalls.length` assertions 5 → 6, and make `stubGh` return `{}` for `PATCH` (the default fallthrough already returns JSON; just verify).
- Add it to the token-leak test (call + include result in `exposed`).
- New test: stub runner captures argv and reads the `--input` file while the runner runs (file is deleted afterwards); assert argv equals `['api','-X','PATCH','repos/{owner}/{repo}/pulls/7','--input', <path>]` (check path via `argv.at(-1)`), `Object.keys(payload)` deepEquals `['body']`, `payload.body` equals the input, the temp dir no longer exists after return, result `{ ok: true }`. Second case: runner returns `result('', false, 'HTTP 422')` → `{ ok: false, stderr: 'HTTP 422' }` and temp dir cleaned.

### Step 5: Integration tests

Files: `tests/run-task-safety-worktrees-pr.test.ts`

Model on `main --pr on complete is idempotent when an open PR already exists` (~line 1171): same fake git/gh setup, `FAKE_GH_PR_NUMBER: '88'`, add `FAKE_GH_UPDATE_PAYLOAD: path.join(dir,'update.json')`. Use a shared local helper to cut duplication (Slow Test Discipline: one fixture, table rows for the skip cases).

- **AC-2 (red-first):** write a populated `pr-body.md` (non-stub content) under the active checkout's `tasks/task-a/`; assert exit 0, stdout has `Existing draft PR: #88 (...)` plus the updated line, payload keys `['body']`, body equals file content, `.pr-number` contains `88`.
- **AC-3:** also set `CANON_PR_BODY: 'Label $LABEL / $TITLE'`; assert payload body is the expanded string, not the file content.
- **AC-4 (table):** rows: missing `pr-body.md`; stub template `pr-body.md` (copy the stub text from `.canon/templates/pr-body.md`, as the existing stub test at ~line 1009 does); bundle (`task-a task-b`) if an existing bundle PR fixture is feasible, else assert bundle via a direct `resolveQaPrBody` unit check already covered and note it in handoff. Each: exit 0, `Existing draft PR` line, "left unchanged" line with reason, `update.json` does not exist, `.pr-number` pinned.
- **AC-5:** `FAKE_GH_PR_UPDATE_FAIL: '1'`, `FAKE_GH_PR_UPDATE_ERROR: 'HTTP 422 boom'`; assert nonzero status, combined output contains `#88` and `HTTP 422 boom`, `.pr-number` file contains `88` (use a fixture without a pre-existing sidecar).

Existing tests at ~1171/1322/1419 run without `pr-body.md`; they must keep passing (skip path).

### Step 6: Docs, help, README

Files: `src/orchestrator/cli.ts`, `README.md`, `docs/pipeline-orchestrator.md`, `.claude/skills/canon-pipeline/SKILL.md`

- `cli.ts:21` `RUN_USAGE` `--pr` line: "push branch and open a draft PR, or refresh the body of an existing open PR (requires gh)." Keep line wrapping consistent.
- `README.md:108` and `:362` (command table): mention refreshing an existing open PR's body. Check `tests` that pin README/help text via `grep -rn "open a draft PR" tests/`.
- `docs/pipeline-orchestrator.md:105` (`--pr` flag row) and `:426` (body-resolution paragraph): add that on an existing open PR, `CANON_PR_BODY` or a populated single-task `pr-body.md` replaces the PR body (overwriting GitHub-side edits, body only); fallback/bundles leave it unchanged; PATCH failure pins `.pr-number` then fails.
- `SKILL.md` §3: add the refresh sentence and adjust the "rewrite via `gh pr edit`" advice to say re-running `--pr` after editing `pr-body.md` refreshes the body (keep the GraphQL-blocked `gh api -X PATCH` note for manual edits).
- American English throughout. No private adopter names.

### Step 7: Sync, build, validate

Run `npm run sync-templates` (regenerates `templates/docs/pipeline-orchestrator.md`, `templates/.claude/skills/canon-pipeline/SKILL.md`), then `npm run build` (commits `dist/`), `npm run lint`, `npm run type-check`, `npm test`, `npm run sync-templates:check`, `npm run docs-refs-check`, `git diff --exit-code -- dist/` after build. List `templates/` mirrors and `dist/` in the handoff Changes table.

## Testing Plan

- **Unit**: `tests/forge-rest.test.ts` (argv, `{ body }`-only payload, failure shape, temp cleanup, `--hostname`/auth gating, token-leak).
- **Integration**: `tests/run-task-safety-worktrees-pr.test.ts` (refresh from file, `CANON_PR_BODY` precedence, fallback skip rows, PATCH failure pins sidecar).
- **Fake-gh honesty**: PATCH branch in safety helpers; GET-only guard in ship helpers; run the ship suite.
- **Mutation check**: remove the `updatePRBody` call and confirm AC-2/3/5 tests fail.
- **Manual**: none beyond the spec's Human Test Plan (live `gh` PATCH not exercisable here; flag in handoff).

## Rollback Plan

Revert the commit. No data or schema changes. PR bodies already refreshed on GitHub stay as written (previous bodies are not stored).
