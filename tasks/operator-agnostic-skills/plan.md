# Implementation Plan: operator-agnostic-skills

> Written by: Claude | Implements: `tasks/operator-agnostic-skills/spec.md`

## Approach

Spec review verdict: **approved**, no nits, so there are no review items to carry forward. Work happens in six chunks: (1) the managed-set and sync plumbing (`.agents/skills/` canonical, root `.claude/skills/canon-*` derived), (2) operator-neutral skill prose, (3) docs-refs allowlist, (4) `canon init` / `canon doctor` code, (5) the agent-file split and README, (6) CI, build, and validation. The sync script computes every derived target (root `.claude/skills/canon-*`, `templates/.agents/skills/*`, `templates/.claude/skills/canon-*`) from the `.agents/skills/` source content in one pass. That avoids the two-hop drift called out in Known Risks.

**Feasibility check**
- **Exists:** These were all found by searching the code. `CANON_OWNED` (`src/lib/canon-owned.ts:1`, literal string array; `scripts/docs-refs-check.mjs` parses it textually, so entries must stay literals). In `scripts/sync-canon-templates.mjs`: `buildSyncPlan`, `applyPlanToDisk`, `stageChangedFiles`, `describePlanEntry`, `checkSync`, `findSyncErrors`, and `main`. `CANON_VALID_DIRS` (`scripts/docs-refs-check.mjs:48`, has `.claude`/`.codex`, not `.agents`). `launchGrill` (`src/cli/commands/init.ts:155`, private). In `src/cli/commands/doctor.ts`: `checkSkills` (:394), `checkCanonDiscoveryNudge` (:323), `RECOMMENDED_NUDGE` (:200), and the `doctorCmd` config block (:1022–1034). `captureConsoleLog` (`tests/cli.test.ts:2407`). The audience-split test is at `tests/cli.test.ts:2185`. The spec-review-lens test is at `tests/run-task-prompts.test.ts:948`. CI's `test -d .claude/skills` is at `.github/workflows/ci.yml:134`. `.agents/` does not exist yet.
- **Real path:** `canon init` → `scaffoldTemplates` walks all of `templates/`, so `templates/.agents/skills/**` ships with no code change. `canon upgrade` iterates `CANON_OWNED`, so adding entries is enough. The pre-commit hook runs `npm run sync-templates -- --stage`, which goes through `main` → `buildSyncPlan` → `applyPlanToDisk` → `stageChangedFiles(changed)`. A root-mirror plan entry with a repo-relative `targetRel` is therefore written and staged by the existing code.
- **Callers:** `checkSkills` is called only by `doctorCmd` and the tests. `checkCanonDiscoveryNudge` is likewise called only by `doctorCmd` and the tests. Exporting `launchGrill` keeps the `initCmd` call site the same. `checkSync`, `findSyncErrors`, and `applySync` are called only by tests and `main`. `run-task.js` does not bundle `CANON_OWNED` (I grepped `dist/orchestrator/run-task.js`), so only `dist/cli/index.js` changes.
- **Tests that can fail:** Each new test names its triggering state in its step. The key one is AC-9 (f): `AGENTS.md` mentions canon and `CLAUDE.md` is standalone without it. Today that returns `pass` (the `tests/cli.test.ts:1303` test asserts it), so the new test fails on current code.
- **Predicates:** The shim test `/^\s*@AGENTS\.md\s*$/m` matches a line that is only `@AGENTS.md` plus whitespace, anywhere in the file. It does not match `@AGENTS.md extra` or `See @AGENTS.md`. For "mentions canon", I kept the existing `/canon/i`. An empty file counts as existing and not mentioning canon. `shouldCheckClaudeConfig` has 4 outcomes (step 4.4).
- **Scope:** Every file below is in Affected Files, with three exceptions. The task artifacts `tasks/operator-agnostic-skills/*` aren't listed. Two other carriers keep stale `.claude/skills/` wording: `docs/pipeline-orchestrator.md` (CANON_OWNED, line 5) and the other protected docs. Those are QA's per Docs Impact, so I leave them alone. Tests outside the four listed test files that read `.claude/skills/canon-*` keep passing, because the mirror is byte-identical. They are intentionally not edited.
- **Async/stateful:** N/A. These are synchronous fs checks and scripts.

**Contradiction noted** (also in `notes.md`): `.agents/skills/canon-prune/SKILL.md` still says "Launch one read-only `Agent` per doc group". The spec only neutralizes `canon-spec-review`, `canon-spec`, and `canon-init` subagent use, and AC-2 doesn't ban `Agent`. I'm leaving the canon-prune wording as is, which is in scope by omission. It is a follow-up candidate.

## Steps

### Step 1: Create `.agents/skills/` and register it in `CANON_OWNED`

Files: `.agents/skills/**` (new), `src/lib/canon-owned.ts`

1. Copy each of the 11 files, so that `.claude/skills/canon-*` stays in place: `mkdir -p .agents/skills && cp -R .claude/skills/canon-* .agents/skills/`. Don't copy `docs-audit`; it stays canon-ai-local under `.claude/skills/` only.
2. In `CANON_OWNED`, add 11 literal `'.agents/skills/canon-*/…'` entries directly above the existing `.claude/skills/` block, in the same order. Keep all 11 `.claude/skills/` entries. Every entry must be a string literal, because `scripts/docs-refs-check.mjs` parses this file as text (see the `adopter scope: CANON_OWNED entries …` tests in `tests/docs-refs-check.test.ts`).

### Step 2: Root-mirror support in `scripts/sync-canon-templates.mjs`

Files: `scripts/sync-canon-templates.mjs`

1. Add exported constants after `WHOLESALE_SYNC`:
   ```js
   const SKILL_SOURCE_PREFIX = '.agents/skills/';
   const SKILL_MIRROR_PREFIX = '.claude/skills/';
   // Root mirrors derived from canonical `.agents/skills/` sources (exact pairs, not a prefix rule).
   export const ROOT_MIRRORS = CANON_OWNED
       .filter(rel => rel.startsWith(SKILL_SOURCE_PREFIX))
       .map(source => ({ source, mirror: SKILL_MIRROR_PREFIX + source.slice(SKILL_SOURCE_PREFIX.length) }))
       .filter(({ mirror }) => CANON_OWNED.includes(mirror));
   const MIRROR_SOURCE = new Map(ROOT_MIRRORS.map(({ source, mirror }) => [mirror, source]));
   ```
2. In `buildSyncPlan`, add a **root-mirror pass before** the wholesale loop. For each pair, skip silently if the source is missing, because the wholesale loop reports the `.agents` entry with the existing `no source, no mirror` / `exists but source … is missing` text. If the mirror is missing or differs from the source, push `{ kind: 'mirror', sourceRel: source, targetRel: mirror, nextContent: sourceContent }`. A missing mirror is drift, never an error (AC-1).
3. In the wholesale loop, compute `const canonicalRel = MIRROR_SOURCE.get(relPath) ?? relPath;` and read `sourcePath` from `canonicalRel`. Then:
   - When `relPath` is a derived mirror and the canonical source is missing, `continue` without pushing an error. The `.agents` entry already reports it. This keeps the empty-repo assertion (`every error matches /no source, no mirror/`) true and avoids duplicate errors.
   - Otherwise behave as today. A derived mirror's `templates/` target is compared against the `.agents` source content, not the on-disk `.claude` file. This is the single-pass convergence the spec requires.
   - Keep `sourceRel: relPath` on the plan entry, or set it to `canonicalRel`. Either works; `describePlanEntry` just prints it. Prefer `canonicalRel` so the message names the real source.
4. Leak scan (third pass): `if (MIRROR_SOURCE.has(relPath)) continue;` before reading. This skips exactly the derived set; `.claude/agents/*.md`, `.claude/hooks/*`, and `docs-audit` are not in `MIRROR_SOURCE`, so they still get scanned (they're scanned only if CANON_OWNED, as today).
5. `describePlanEntry`: add a `mirror` case: `` `[mirror] ${entry.targetRel} differs from ${entry.sourceRel} (edit ${entry.sourceRel}; the mirror is generated)` ``.
6. In `main`, for `--apply` / `--stage`, print one stderr line per `mirror` entry before applying: `` `[mirror] regenerated ${targetRel} from ${sourceRel}` ``. This makes an accidental direct edit to `.claude/skills/canon-*` visible when the sync overwrites it. Exit status is unchanged (0 when there are no errors).
7. `--stage` needs no change. `applyPlanToDisk` returns every `targetRel` (root mirrors included), and `stageChangedFiles` `git add`s them. Update the `--help` text: "Sync `.agents/skills/` to `.claude/skills/` and root canon-managed content to templates/", plus "`--stage` … stage changed mirror and templates/ files".

### Step 3: Operator-neutral skill prose (edit `.agents/skills/` only, then `npm run sync-templates`)

Files: `.agents/skills/canon-{changelog,spec,status,inline-review,prune,spec-review,sweep,init}/SKILL.md`, `.claude/skills/docs-audit/SKILL.md`

Keep the `allowed-tools` and `effort` frontmatter except for removing `AskUserQuestion` tokens. Keep `Agent` in `allowed-tools` (Judgment Call row "allowed-tools…").

1. **Live-shell blocks → explicit commands.**
   - `canon-status` (lines 10–17): replace the ```` ```! ```` block with "Before anything else, run each of these as its own shell command (no `echo`, pipes or `||` chains, so they match this skill's `allowed-tools`): `git branch --show-current`, `git rev-list --count HEAD --not --remotes`, `canon task list`. If `canon task list` fails, treat it as no tasks." Use a plain ```` ```bash ```` fence or a bullet list.
   - `canon-spec` (lines 15–22): do the same for `canon task list` (failure → "(none)") and `git branch --show-current`. Remove the inline `` `!git branch …` `` line.
   - `canon-changelog` (lines 13–16): do the same for `git branch --show-current` and `git log --oneline -12`. Change "Orient from the above + your tools" to "Orient from that output and your tools".
2. **`AskUserQuestion` → ask the human directly.**
   - `canon-inline-review` line 38: "ask the human directly (one short question) rather than guessing". Line 4: drop the `AskUserQuestion` token.
   - `canon-prune` line 78: "Ask the human for each batch". Line 4: drop the token.
   - `canon-spec-review` line 30: "Ask the human to pick one". Line 5: drop the token.
   - `canon-sweep` line 102: "Then ask the human for approval, offering: …". Line 4: drop the token.
3. **`$ARGUMENTS` → prose.** "the human's request (the text after the slash command, or the message that triggered this skill)" on first use in each skill, then "the request".
   - `canon-changelog` lines 11, 65, 66, 145: "Argument: the human's request …", "the request is `finalize`", "the request is a single task ID", "a version named in the request → use it".
   - `canon-inline-review` line 30: "from the request, the conversation, and any arguments".
   - `canon-spec` lines 11, 54, 69: "Task: the human's request …"; "The task as the human described it"; "detect full-send intent from the human's request".
   - `canon-spec-review` lines 28–29: "**The request names a task**" / "**The request names no task**".
4. **`canon-spec-review` dispatch (line 42).** Replace the paragraph so the following is kept and changed:
   - Keep the literal `subagent_type: spec-review-lens`, the words `canon upgrade`, the `model: haiku` hint for lens B, and the full-spec-inline instruction.
   - Replace the hard stop with this text: "Dispatch the three lenses as parallel read-only subagents in a single message. In Claude Code, use the Agent tool with `subagent_type: spec-review-lens` (installed by `canon init` / `canon upgrade`; if it is rejected, run `canon upgrade` and start a new session). In another harness, use its subagent tool with read-only subagents and give each one the same angle, scope and rubric. If the operator has no subagent tool, run the three angles yourself, sequentially, one at a time, keeping each angle's findings separate until synthesis."
   - Do NOT write `general-purpose` or `Explore`, because `tests/run-task-prompts.test.ts:983–984` asserts their absence. Keep the `#### Agent A/B/C` headings, because the test splits on them.
   - Line 38 ("dispatching 3 parallel sub-agents") stays.
5. **`canon-spec` Phase 2 (lines 49–64).** Use this text: "Delegate exploration to a read-only subagent if your harness has one (for example Claude Code's Explore subagent via the Agent tool), with a prompt covering: …. If no subagent tool is available, read the files yourself." Delete "Do not read source files directly in this conversation." AC-3 doesn't require naming Explore, and the AC-3 ban on `Explore` applies to canon-spec-review only, so naming it as an example is fine here. To keep it simplest, you may also write "read-only subagent" without naming Explore.
6. **`canon-init` Phase 1 (line 28).** Use this text: "Delegate codebase exploration to a read-only subagent if your harness has one; otherwise read these files directly. Prompt it (or yourself) to read and return:". Line 47's "re-read files the sub-agent already read" becomes "…files already read during exploration".
7. **`canon-init` Phase 5 (line 114).** Rename the heading to "Phase 5 — Claude Code permissions and guard hook (optional, Claude Code only)". Add a first paragraph: "This phase applies only when the project uses Claude Code (the human runs Claude Code, or `.claude/settings.json` / `.claude/settings.local.json` exists). Otherwise skip it entirely, say so in one line, and go to Phase 6." Step 1 gains "If `canon doctor` shows no `.claude/settings.json` line, the Claude settings checks were skipped for this project; skip this phase." Leave the JSON blocks byte-identical, because README/`RECOMMENDED_ALLOW` drift tests read other copies, and nothing else changes. Phase 6 is already conditional.
8. **Cross-skill refs.**
   - `canon-prune` lines 47, 72: change `.claude/skills/canon-sweep/SKILL.md` to `.agents/skills/canon-sweep/SKILL.md`. The `§` section names stay; docs-refs-check validates them against the new path once Step 4 lands.
   - `.claude/skills/docs-audit/SKILL.md` lines 25–26: `.claude/skills/canon-*/` → `.agents/skills/canon-*/`, and `.claude/skills/canon-prune/SKILL.md` → `.agents/skills/canon-prune/SKILL.md`. Make no other edits (Non-Goal).
9. Run `npm run sync-templates`, which regenerates `.claude/skills/canon-*` and both `templates/` trees. Then run the AC-2 check and record its output in the handoff:
   ```bash
   grep -rnE '`!|AskUserQuestion|\$ARGUMENTS' .agents/skills/ ; echo "exit=$?"
   ```
   The `` `! `` pattern also covers ```` ```! ````. Expect no matches and `exit=1`.

### Step 4: docs-refs allowlist

Files: `scripts/docs-refs-check.mjs`, `templates/scripts/docs-refs-check.mjs` (generated by sync), `tests/docs-refs-check.test.ts`

1. Add `'.agents',` to `CANON_VALID_DIRS`, next to `'.claude'`. Run `npm run sync-templates` to mirror it.
2. Add two tests modeled on `backtick file-path refs: existing path passes` / `missing path fails` (lines 56, 99):
   - In one, `docs/agents-ok.md` contains `` See `.agents/skills/example/SKILL.md`. `` and that file exists. Expect `runChecks(root)` → `[]`.
   - In the other, the same ref points at a file that doesn't exist. Expect a `missing file` finding for `` `.agents/skills/missing/SKILL.md` ``.
   - The missing-file case fails on current code: without `.agents` in the valid set, the ref is ignored and the result is `[]`.

### Step 5: `canon init`

Files: `src/cli/commands/init.ts`, `tests/cli.test.ts`

1. `export function launchGrill(cwd: string, hasExistingAgentFiles: boolean): void`. It sets `skillPath = join(cwd, '.agents', 'skills', 'canon-init', 'SKILL.md')`. If the skill is absent, the message stays the same. If present, it prints:
   ```
   Grill skill installed at .agents/skills/canon-init/SKILL.md

   To fill your scaffold docs, open your coding agent in this directory and run:

     /canon-init

   (or ask it to use the canon-init skill). The skill reads your codebase, confirms
   its inferences, and asks targeted questions to fill all docs in one pass.
   ```
   The existing-agent-files notice is unchanged. The output must not contain `open Claude Code` or `Claude will read`.
2. Tests use `captureConsoleLog` (`tests/cli.test.ts:2407`) and import `launchGrill` with the existing init import on line 19.
   - **Present:** seed `.agents/skills/canon-init/SKILL.md`. Output includes `.agents/skills/canon-init/SKILL.md` and `/canon-init`, with no `/open Claude Code/` and no `/Claude will read/`.
   - **Absent:** seed only `.claude/skills/canon-init/SKILL.md`. Output includes `grill skill not installed`. This fails on current code, which checks `.claude`.

### Step 6: `canon doctor`

Files: `src/cli/commands/doctor.ts`, `tests/cli.test.ts`

1. **`checkSkills(cwd: string, checkClaudeMirror = true): Check`.** Define `const CANON_SKILL_NAMES = ['canon-init', 'canon-spec', 'canon-pipeline', 'canon-status', 'canon-changelog', 'canon-spec-review', 'canon-inline-review', 'canon-sweep', 'canon-prune'] as const;` and use the label `.agents/skills/` throughout.
   - If `.agents/skills/canon-init/SKILL.md` is missing → `warn`, `canon-init skill missing — run \`canon init\` or \`canon upgrade\``. This early return is unchanged.
   - Collect `problems: string[]`:
     - Any of the 8 operational skills missing under `.agents/skills/` → `operational skills missing: <names> — run \`canon upgrade\``.
     - If `checkClaudeMirror`, any of the 9 names missing `.claude/skills/<name>/SKILL.md` → `.claude/skills/ mirrors missing: <names> — run \`canon upgrade\``.
   - Any problems → `warn` with `detail: problems.join('; ')`. Otherwise `pass`.
2. **`checkCanonDiscoveryNudge(cwd)`.** Rewrite it as follows:
   ```ts
   const label = 'canon discovery nudge';
   const read = (f: string) => existsSync(join(cwd, f)) ? readFileSync(join(cwd, f), 'utf8') : null;
   const agents = read('AGENTS.md'); const claude = read('CLAUDE.md');
   const mentions = (s: string | null) => s !== null && /canon/i.test(s);
   const nudge = (file: string) => ({ label, status: 'warn' as const, detail: `add this to ${file}:\n${RECOMMENDED_NUDGE}` });
   if (agents === null && claude === null) return { label, status: 'warn', detail: `no AGENTS.md or CLAUDE.md found — run your coding agent's built-in \`/init\` (for example in Claude Code or Codex) to generate a high-level project overview, then add this to it:\n${RECOMMENDED_NUDGE}` };
   if (claude === null) return mentions(agents) ? { label, status: 'pass' } : nudge('AGENTS.md');
   if (agents === null) return mentions(claude) ? { label, status: 'pass' } : nudge('CLAUDE.md');
   if (/^\s*@AGENTS\.md\s*$/m.test(claude)) return mentions(agents) || mentions(claude) ? { label, status: 'pass' } : nudge('AGENTS.md');
   if (mentions(claude)) return { label, status: 'pass' };
   return { label, status: 'warn', detail: `CLAUDE.md does not import AGENTS.md, so Claude Code never loads it — add this to CLAUDE.md, or replace CLAUDE.md with a single \`@AGENTS.md\` import line and put it in AGENTS.md:\n${RECOMMENDED_NUDGE}` };
   ```
   - The (a) wording keeps the substrings `built-in \`/init\`` and `high-level project overview` (pinned at `tests/cli.test.ts:1316–1317`) and omits `add this to CLAUDE.md`.
   - Update the `RECOMMENDED_NUDGE` comment ("for adopter CLAUDE.md files") to "for adopter AGENTS.md / CLAUDE.md files".
3. **`export function shouldCheckClaudeConfig(cwd: string, requiredAgents: ReadonlySet<string>): boolean`** returns `requiredAgents.has('claude') || existsSync(join(cwd, '.claude', 'settings.json')) || existsSync(join(cwd, '.claude', 'settings.local.json'))`.
4. **`doctorCmd`.** Compute `const checkClaudeConfig = shouldCheckClaudeConfig(cwd, requiredAgents);` once after `requiredAgents`. Pass `checkSkills(cwd, checkClaudeConfig)`. Replace the three unconditional config entries with `...(checkClaudeConfig ? [checkRecommendedPermissions(cwd), checkGuardHook(cwd), checkLocalSettingsGitignored(cwd)] : []),`, keeping their position. If `Set<AgentBackendId>` doesn't type-check against `ReadonlySet<string>`, widen at the call (`new Set<string>(…)`), not in policy code (AC-12).
5. **Tests in `tests/cli.test.ts`.** Add `shouldCheckClaudeConfig` to the doctor import (lines 27–58). Add a local helper `seedSkills(dir, tree: '.agents' | '.claude', names)`.
   - **checkSkills** (rewrite lines 1392–1455):
     - All 9 skills in both trees → pass, label `.agents/skills/`.
     - Empty dir → warn, mentions canon-init.
     - `.agents` has only canon-init → warn naming the 7 listed operational skills.
     - The existing canon-changelog and canon-prune-specific cases: seed both trees for the present names, so the `doesNotMatch(/canon-sweep/)` assertion stays valid.
     - **New:** all 9 in `.agents`, `.claude` missing `canon-status`, default flag → warn, label `.agents/skills/`, detail matches `/\.claude\/skills\/ mirrors missing: canon-status/`. This fails on current code, which reads `.claude` only and labels it `.claude/skills/`.
     - **New:** the same state with `checkSkills(dir, false)` → pass.
     - **New:** all 9 in `.claude` only → warn mentioning canon-init. This fails on current code, which passes.
   - **checkCanonDiscoveryNudge**: one test per AC-9 case, asserting status and, for warn, the named file.
     - (a) Empty dir → warn, `/built-in `\/init`/`; the existing test at :1312 stays as is.
     - (b) `AGENTS.md` only: `canon` → pass; `Agent instructions.` → warn `/add this to AGENTS\.md/`.
     - (c) `CLAUDE.md` only: `canon` → pass; no canon → warn `/add this to CLAUDE\.md/`.
     - (d) `CLAUDE.md` = `'  @AGENTS.md  \n\n## Local\nNotes.\n'` (whitespace and extra lines) with `AGENTS.md` mentioning canon → pass. The same shim with `AGENTS.md` lacking canon → warn `/add this to AGENTS\.md/` and not `/CLAUDE\.md does not import/`.
     - (e) Standalone `CLAUDE.md` with canon, `AGENTS.md` without → pass.
     - (f) Replace the `either file mentioning canon → pass` test at :1303. `AGENTS.md` = `This repo uses canon…`, `CLAUDE.md` = `Project instructions.` → warn, detail matches `/CLAUDE\.md/` and `/@AGENTS\.md/`. This fails on current code, which returns pass.
     - Keep the :1281 test. It is case (f) without canon in either file and still names CLAUDE.md.
   - **shouldCheckClaudeConfig** (4 cases, temp dirs):
     - `new Set(['codex'])` with no settings files → `false`.
     - `new Set(['claude'])` → `true`.
     - `new Set(['codex'])` with `.claude/settings.json` → `true`.
     - `new Set(['codex'])` with `.claude/settings.local.json` → `true`.
6. **Pre-existing assertions** (spec Interaction Dependencies). `tests/cli.test.ts:2064, 2158, 2253, 2293, 3436` exercise `scaffoldTemplates` / `runUpgrade` with explicit fixture template dirs and paths. They don't assume `.claude/skills/` is the only tree, so leave them unless they fail. Line 1376 (CANON_OWNED ↔ templates) passes once sync has run.

### Step 7: Agent-file split

Files: `docs/operator.md` (new), `AGENTS.md`, `CLAUDE.md`, `tests/cli.test.ts`

1. Create `docs/operator.md` with a `# canon-ai Operator Guide` heading and one line: "For interactive operator sessions (any coding agent). Headless pipeline sessions don't need this file." Below it, put:
   - `## Conversational Operator Norms`: the 4 bullets moved verbatim from `CLAUDE.md`.
   - `## Roles`, `## Shared Norms`, `## Workflow`, `## Operational Notes`: moved verbatim from `AGENTS.md`, including the gemini/claude mode paragraphs under Roles.
   - Before moving, check whether the Workflow section's links are written relative to the repo root. If they are, make them file-relative for `docs/` (for example `docs/pipeline-orchestrator.md#…` becomes `pipeline-orchestrator.md#…`). `npm run docs-refs-check` will flag anything left over.
2. `AGENTS.md`:
   - Delete those four sections.
   - Directly under the intro paragraphs, add one line: "Interactive operator sessions (any coding agent): read [docs/operator.md](docs/operator.md) for roles, workflow and conversational norms."
   - Under `## Where to Go Deeper`, add the bullet "`docs/operator.md` for roles, workflow, and interactive operator norms."
   - Replace the first `## Conventions` bullet's opening so it says the following: root canon-managed files are authoritative and `templates/` is a derived mirror. For canon-managed skills, `.agents/skills/` is authoritative and `.claude/skills/canon-*` is a derived mirror too, so edit `.agents/skills/`, never `.claude/skills/canon-*`. `npm run sync-templates` regenerates both mirrors.
   - Keep the rest of that bullet, including the pinned phrase "`AGENTS.md` and `CLAUDE.md` are not part of the managed set".
3. `CLAUDE.md`: its entire content becomes `@AGENTS.md\n`.
4. Rewrite the `root AGENTS.md and CLAUDE.md reflect the audience split` test (:2185) to read all three files. Rename it to `root AGENTS.md, CLAUDE.md and docs/operator.md reflect the audience split`; the spec's test name is a pointer, not a pin.
   - **AGENTS.md** keeps the current overview, commands and `src/lib/canon-owned.ts` / `docs/release-process.md` / `docs/pipeline-orchestrator.md` / `docs/codebase-map.md` assertions. It adds `/docs\/operator\.md/`, `/## Conventions/` and `/`\.agents\/skills\/` is authoritative/` (or whatever exact phrase step 2 writes). It asserts `doesNotMatch` for `/## Roles/`, `/## Shared Norms/`, `/## Workflow/`, `/## Operational Notes/` and the 4 norm phrases (existing). Remove the AGENTS.md assertions for the pipeline string, `Cross-review` and `Communication`; those move.
   - **CLAUDE.md**: `assert.equal(claude.trim(), '@AGENTS.md')`.
   - **docs/operator.md**: matches the 4 norm phrases, `## Roles`, `## Shared Norms`, `/Cross-review/`, `/Communication/`, `/spec -> spec_review -> plan -> implement -> code_review -> qa -> human_review/` and `## Operational Notes`.

### Step 8: README

Files: `README.md`

1. **Line 28 and §"canon init" (line 157).** "open your coding agent (Claude Code, Codex, Antigravity, …) and run `/canon-init`". The skills install under `.agents/skills/`, with a `.claude/skills/` mirror for Claude Code. Drop "grills Claude". Keep the rest.
2. **Line 194 (doctor paragraph) and the line-350 table row.**
   - Add that skills are checked under `.agents/skills/`, plus the `.claude/skills/` mirror when Claude settings apply.
   - Say the allowlist coverage, guard-hook registration and local-settings-gitignored checks run only when the provider uses Claude Code or a `.claude/settings.json` / `.claude/settings.local.json` exists.
   - The discovery nudge checks the file each agent loads.
3. **§"Discovery nudge" (line 196).** Change "If this repo uses canon, add the following to `CLAUDE.md`" to: add it to `AGENTS.md`; if `CLAUDE.md` is standalone (doesn't import `@AGENTS.md`), Claude Code never loads `AGENTS.md`, so add it to `CLAUDE.md` or make `CLAUDE.md` a one-line `@AGENTS.md` import. Leave the ```` ```text ```` block byte-identical (pinned at `tests/cli.test.ts:4087`).
4. **Line 529 and line 543.** The skill list becomes "Agent skills installed by `canon init` under `.agents/skills/` (mirrored to `.claude/skills/` for Claude Code)". Line 529 gets the same operator-neutral `/canon-init` wording.
5. Don't touch the `Skip the permission prompts` / `Guard hooks` JSON blocks, the `Claude Code (≥ X.Y.Z)` prerequisite line, the `@AGENTS.md` consolidation section headings, or the `Claude Code expands \`@path\` imports` sentence (all pinned).

### Step 9: CI, build, validate

Files: `.github/workflows/ci.yml`, `dist/cli/index.js`

1. In `ci.yml`, add `test -d .agents/skills` on the line after `test -d .claude/skills` (line 134).
2. Run `npm run sync-templates`, then `npm run build`, and commit `dist/cli/index.js`. Only that bundle should change; if `dist/orchestrator/run-task.js` changes, investigate before committing.
3. Run all of AC-13: `npm run sync-templates:check`, `npm run docs-refs-check`, `npm run build` followed by `git status --porcelain dist/` (empty), `npm run type-check`, `npm run lint`, `npm test`.
4. AC-12: `git diff origin/main -- src/orchestrator/` must be empty.
5. In the handoff Changes table, list every generated mirror (patterns.md "Declare `templates/` mirrors…"):
   - the 11 `templates/.agents/skills/**` files (new)
   - the changed `templates/.claude/skills/canon-*` files
   - the changed root `.claude/skills/canon-*` files
   - `templates/scripts/docs-refs-check.mjs`

## Testing Plan

- **Unit, `tests/sync-canon-templates.test.ts`.** `seedCanonFixture` already seeds every `CANON_OWNED` entry identically, so the seeded state starts clean. Add the following tests:
  1. **Mirror drift `--check`.** Overwrite `.claude/skills/canon-spec/SKILL.md` with `edited\n`. `checkSync` includes `.claude/skills/canon-spec/SKILL.md`, and `runCheckCli` exits 1 with stderr matching `/\[mirror\] \.claude\/skills\/canon-spec\/SKILL\.md differs from \.agents\/skills\/canon-spec\/SKILL\.md/`.
  2. **Source edit propagates to all three targets in one pass.** Write `v2\n` to `.agents/skills/canon-spec/SKILL.md`. `checkSync` contains `.claude/skills/canon-spec/SKILL.md`, `templates/.agents/skills/canon-spec/SKILL.md` and `templates/.claude/skills/canon-spec/SKILL.md`. One `applySync`, then `checkSync` → `[]`, and all three files equal `v2\n`. This guards the two-hop risk: if the mirror's template were read from disk, the second check would still list `templates/.claude/...`.
  3. **Template drift.** Overwrite `templates/.agents/skills/canon-status/SKILL.md` and `templates/.claude/skills/canon-status/SKILL.md`. Both are listed by `checkSync`.
  4. **Missing mirror recreated.** Delete `.claude/skills/canon-init/write-guide.md`. `findSyncErrors` has no entry mentioning that path. `checkSync` includes it. After `applySync`, the file exists with the source content.
  5. **Missing source.** Delete `.agents/skills/canon-sweep/SKILL.md` and `templates/.agents/skills/canon-sweep/SKILL.md`. Some error matches `/no source, no mirror/` and names `.agents/skills/canon-sweep/SKILL.md`. No error mentions `.claude/skills/canon-sweep`. The existing empty-repo test (:263) must still pass unchanged.
  6. **Leak scan dedupe and coverage.** Put `` `src/orchestrator/main.ts` `` in both `.agents/skills/canon-spec/SKILL.md` and its `.claude` mirror. Exactly one `[canon-internal-leak]` error, naming `.agents/skills/canon-spec/SKILL.md`. Also put the same ref in `.claude/agents/spec-review-lens.md` (CANON_OWNED, under `.claude/` but not derived). Its leak is reported, which proves the skip is not a prefix match.
  7. **`--stage` convergence.** Copy the pre-commit hook test (:203). Edit `.agents/skills/canon-spec/SKILL.md` only, then `git add` it and commit. The commit's `--name-only` includes `.claude/skills/canon-spec/SKILL.md`, `templates/.agents/skills/canon-spec/SKILL.md` and `templates/.claude/skills/canon-spec/SKILL.md`, and all of them equal the source.
- **Unit, `tests/docs-refs-check.test.ts`.** Step 4.2.
- **Unit, `tests/cli.test.ts`.** Steps 5.2, 6.5 and 7.4.
- **Unit, `tests/run-task-prompts.test.ts`.** The `:948` test still asserts `subagent_type: spec-review-lens`, `canon upgrade`, and no `general-purpose`/`Explore`. Change `skill` to read `.agents/skills/canon-spec-review/SKILL.md`, the canonical file. Add `assert.doesNotMatch(skill, /do not fall back to another agent type/)` and `assert.match(skill, /sequential/i)`; both fail on current text. Lines 1312/1316 may keep reading `.claude/...`, because the mirror is identical.
- **E2E:** N/A. This is a CLI with no UI. The CI smoke job (`canon init` → `test -d .agents/skills`) covers scaffolding.
- **Manual:** The Human Test Plan, done by the human at human_review.

## Rollback Plan

Revert the merge commit. There's no data migration. Adopters who upgraded in the meantime keep an extra `.agents/skills/` tree, which is harmless, and their `.claude/skills/` is still present. A revert release would leave `.agents/skills/` as untracked-by-canon files they can delete. One doctor behavior reverts too: the AC-9 (f) warning disappears.

## Open questions (unattended session — interpretation chosen)

- **Message wording** for `launchGrill`, the doctor warns and the skill fallbacks isn't pinned by the spec beyond the AC tokens. I chose the texts above.
- **Mirror-overwrite stderr notice** (Step 2.6). This is a small addition inside the in-scope sync script. It exists so a direct edit to a generated `.claude/skills/canon-*` file isn't silently reverted by the pre-commit hook.
- **canon-prune `Agent` usage** is left unchanged (see Approach).
