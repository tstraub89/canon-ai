#!/usr/bin/env node

// src/orchestrator/docs-freshness.ts
import fs8 from "fs";
import path7 from "path";

// src/lib/pipeline-policy.ts
var VALID_CODEX_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
var AGY_DEFAULT_FAMILIES = { light: "gemini-helium", strong: "gemini-4-neon" };
function isGeminiFamily(value) {
  return typeof value === "string" && value === value.trim() && value.startsWith("gemini-") && value.length > "gemini-".length;
}
var SIZE_ORDER = ["XS", "S", "M", "L", "XL"];
function isPlanCombined(task) {
  return task.task_size === "XS" && !(task.delicate ?? false);
}
var AGY_CELLS = {
  spec: {
    XS: { tier: "light", effort: "medium" },
    S: { tier: "light", effort: "medium" },
    M: { tier: "strong", effort: "medium" },
    L: { tier: "strong", effort: "medium" },
    XL: { tier: "strong", effort: "high" }
  },
  plan: {
    XS: { tier: "light", effort: "medium" },
    S: { tier: "light", effort: "medium" },
    M: { tier: "strong", effort: "medium" },
    L: { tier: "strong", effort: "medium" },
    XL: { tier: "strong", effort: "high" }
  },
  qa: {
    XS: { tier: "light", effort: "medium" },
    S: { tier: "light", effort: "medium" },
    M: { tier: "light", effort: "medium" },
    L: { tier: "light", effort: "medium" },
    XL: { tier: "light", effort: "medium" }
  },
  spec_review: {
    XS: { tier: "light", effort: "medium" },
    S: { tier: "light", effort: "high" },
    M: { tier: "light", effort: "high" },
    L: { tier: "light", effort: "high" },
    XL: { tier: "strong", effort: "high" }
  },
  implement: {
    XS: { tier: "light", effort: "medium" },
    S: { tier: "light", effort: "high" },
    M: { tier: "light", effort: "high" },
    L: { tier: "light", effort: "high" },
    XL: { tier: "strong", effort: "high" }
  },
  code_review: {
    XS: { tier: "light", effort: "high" },
    S: { tier: "light", effort: "high" },
    M: { tier: "light", effort: "high" },
    L: { tier: "strong", effort: "high" },
    XL: { tier: "strong", effort: "high" }
  }
};
function resolveAgyCell({ tier, effort }, config3) {
  const family = tier === "light" ? config3.agyFamilyLight : config3.agyFamilyStrong;
  return { model: `${family ?? AGY_DEFAULT_FAMILIES[tier]}-${effort}`, effort };
}
function agyResolvableModels(config3, phases) {
  const models = /* @__PURE__ */ new Map();
  for (const phase of phases) {
    for (const cell of Object.values(AGY_CELLS[phase])) {
      const { model } = resolveAgyCell(cell, config3);
      models.set(`${cell.tier}:${model}`, { model, tier: cell.tier });
    }
  }
  return [...models.values()].sort((a, b) => a.model.localeCompare(b.model));
}
var AGENT_BACKENDS = ["claude", "codex", "agy"];
var PRIMARY_AGENT_ROLES = ["author", "spec_reviewer", "implementer", "reviewer", "qa"];
var MIXED_ROLE_CONFIG = {
  author: "claude",
  spec_reviewer: "codex",
  implementer: "codex",
  reviewer: "claude",
  qa: "claude",
  spec_reviewers: [],
  cold_reviewers: ["claude", "codex"]
};
var PHASE_PRIMARY_ROLE = {
  spec: "author",
  spec_review: "spec_reviewer",
  plan: "author",
  implement: "implementer",
  code_review: "reviewer",
  qa: "qa"
};
function requiredAgentBackends(roles) {
  return [.../* @__PURE__ */ new Set([...PRIMARY_AGENT_ROLES.map((role) => roles[role]), ...roles.spec_reviewers, ...roles.cold_reviewers])];
}
function agyReachablePhases(roles) {
  const phases = Object.keys(PHASE_PRIMARY_ROLE);
  return phases.filter((phase) => roles[PHASE_PRIMARY_ROLE[phase]] === "agy" || phase === "code_review" && roles.cold_reviewers.includes("agy") || phase === "spec_review" && roles.spec_reviewers.includes("agy"));
}
var PROVIDERS = ["mixed", "claude", "gemini", "codex", "agy", "agy-codex"];
function singleBackendRoles(backend) {
  return {
    author: backend,
    spec_reviewer: backend,
    implementer: backend,
    reviewer: backend,
    qa: backend,
    spec_reviewers: [],
    cold_reviewers: [backend]
  };
}
var ROLE_CONFIGS = {
  mixed: MIXED_ROLE_CONFIG,
  claude: singleBackendRoles("claude"),
  gemini: {
    author: "claude",
    spec_reviewer: "agy",
    implementer: "agy",
    reviewer: "claude",
    qa: "claude",
    spec_reviewers: [],
    cold_reviewers: ["claude", "agy"]
  },
  codex: singleBackendRoles("codex"),
  agy: singleBackendRoles("agy"),
  "agy-codex": {
    author: "agy",
    spec_reviewer: "codex",
    implementer: "codex",
    reviewer: "agy",
    qa: "agy",
    spec_reviewers: [],
    cold_reviewers: ["codex"]
  }
};
function parseProvider(value) {
  const provider = PROVIDERS.find((candidate) => candidate === value);
  if (provider) return provider;
  throw new Error(`Invalid provider '${String(value)}'. Accepted values: ${PROVIDERS.join(", ")}.`);
}
function roleConfigFor(provider) {
  return ROLE_CONFIGS[provider];
}

// src/orchestrator/cli.ts
import fs from "fs";

// src/lib/cli-args.ts
function preScanArgs(decl, args2) {
  const booleans = new Set(decl.booleanFlags);
  const values = new Set(decl.valueFlags);
  const equalsValues = new Set(decl.equalsValueFlags ?? []);
  let position = 0;
  let help = false;
  let firstError = null;
  for (let i = 0; i < args2.length; i += 1) {
    const arg = args2[i];
    if (arg === "--help" || arg === "-h") {
      const freeText2 = decl.freeTextSlots?.includes(position) ?? false;
      help = true;
      if (freeText2) {
        position += 1;
      }
      continue;
    }
    const equalsFlag = arg.includes("=") ? arg.slice(0, arg.indexOf("=")) : "";
    if (booleans.has(arg)) continue;
    if (values.has(arg)) {
      if (i + 1 < args2.length) {
        i += 1;
      }
      continue;
    }
    if (equalsValues.has(equalsFlag)) continue;
    const freeText = decl.freeTextSlots?.includes(position) ?? false;
    if (arg.startsWith("-") && !freeText) {
      if (firstError == null) firstError = { kind: "unknown", argument: arg };
      continue;
    }
    if (decl.rejectPositionals && !freeText && firstError == null) {
      firstError = { kind: "unexpected", argument: arg };
    }
    position += 1;
  }
  return help ? { kind: "help" } : firstError ?? { kind: "proceed" };
}
function unknownOptionMessage(command2, argument) {
  return `Unknown option: ${argument}
Run 'canon ${command2} --help' for usage.`;
}
function unexpectedArgumentMessage(command2, argument) {
  return `Unexpected argument: ${argument}
Run 'canon ${command2} --help' for usage.`;
}
function handlePreScan(decl, args2, io) {
  const result = preScanArgs(decl, args2);
  if (result.kind === "help") {
    io.out(decl.usage);
    io.exit(0);
  }
  if (result.kind === "unknown" || result.kind === "unexpected") {
    io.err(result.kind === "unknown" ? unknownOptionMessage(decl.command, result.argument) : unexpectedArgumentMessage(decl.command, result.argument));
    io.exit(decl.command === "watch" ? 2 : 1);
  }
  return "proceed";
}

// src/orchestrator/cli.ts
var RUN_USAGE = [
  "Usage: canon run <TASK-ID...> [options]",
  "",
  "  Single task:  canon run fix-hover-state",
  "  Bundle:       canon run fix-hover-state dark-tokens empty-cta",
  "",
  "  Bundle mode runs all tasks together per phase (one agent session each).",
  "  Fast tier (XS, non-delicate only) skips the spec-review phase. Full tier (any S/M/L/XL",
  "  or delicate task) runs the complete pipeline \u2014 any such task pulls the entire",
  "  bundle to full tier.",
  "",
  "Options:",
  "  --interactive, -I   Open interactive agent sessions",
  "  --step, -1          Run one phase then stop",
  "  --expect <phase>    Assert current phase before running",
  "  --pr                At human_review: push branch and open a draft PR, or refresh an existing PR body (requires gh).",
  "                      First pushes canon's own unpushed scaffold/telemetry commits on <base> to origin",
  "                      (creating origin/<base> if missing); any other unpushed <base> commit blocks.",
  "                      Auto-commit allow-list: tasks/<id>/**, PIPELINE_TELEMETRY_FILES, and",
  `                      protected/configured docs listed in spec.md's "### Affected Files"`,
  "                      table (all admitted docs once QA is done). Dirty files outside",
  "                      that set die with a remediation message.",
  "                      Aborts if merging origin/<base> conflicts, or branch changes files",
  "                      outside spec's Affected Files (bypass with --force).",
  "  --push              At human_review: push branch only, no PR (requires gh). Same",
  "                      allow-list and scaffold base push as --pr. Aborts if merging origin/<base> conflicts, or",
  "                      branch changes files outside spec's Affected Files (bypass with --force).",
  "  --full-send         Skip the spec gate and auto-open a draft PR after clean QA;",
  "                      pushes canon scaffold commits to base like --pr.",
  "  --force             Acknowledge high-commitment combinations and bypass",
  "                      explicit safety gates where documented (currently:",
  "                      --full-send on delicate tasks, reroute amendment gate,",
  "                      base-drift gate, docs-refs check at --pr/--push,",
  "                      dirty REPO_ROOT worktree-start gate,",
  "                      and spec manifest pre-flight at --reroute and",
  "                      before plan/implement).",
  "  --allow-divergent-base",
  "                      At --push, --pr, and --ship: bypass only the commit-divergence",
  "                      block when local <base> has commits not yet on origin/<base>.",
  "                      If the PR already merged and a live worktree remains, --ship",
  "                      fast-forwards a behind base. The base must contain origin/<base>.",
  "                      Ahead-only permits canon scaffold or telemetry commits when",
  "                      the local tip preserves the shipped task folders.",
  "                      If ahead and behind, run git rebase --autostash origin/<base>",
  "                      in the main checkout. This flag does not change merged cleanup.",
  "                      If canon's scaffold base push is rejected, warns and continues.",
  "                      At --pr/--push, does not apply when origin has no <base> branch.",
  "                      Does NOT bypass the base-drift gate; use --force for that.",
  "                      Independent of --force \u2014 both may be needed to pass both gates.",
  "  --ship              Merge the open PR with the configured method (squash by default),",
  "                      carry worktree task-folder edits, archive, and clean up the branch",
  "                      and worktree. For open PRs, refuses uncommitted code, stale or",
  "                      off-branch worktrees, and main-checkout edits or obstructions in",
  "                      folders being carried. After an external merge, syncs the base and",
  "                      checks and archives the main task folder. Lists done.md follow-ups.",
  "  --dry-run           Print each planned phase and exit without spawning any LLM",
  "  --reroute           Reset a task once implementation has begun: current phase code_review,",
  "                      qa, or human_review, or implement when it is in progress or blocked,",
  "                      its code review is blocked, or a code review already ran in the current loop",
  "                      (a review round or a pre-flight rejection).",
  "                      Bundles also admit an approved implement-pending sibling with no current-loop",
  "                      activity alongside a qualifying task on the same non-empty task branch.",
  "                      Full-tier tasks (S/M/L/XL or delicate) re-enter at spec_review; fast-tier",
  "                      tasks (XS) re-enter at implement.",
  "                      Feedback channel: append a new section to tasks/<id>/spec.md describing",
  "                      what to address. The implementer re-reads spec.md only \u2014 additions to review.md",
  "                      or PR comments are NOT consulted on reroute.",
  "                      Pre-flight requires `## Amendment` on round 1 or `## Amendment Round N`",
  "                      on round 2+. Bypass with --force. See docs/pipeline-orchestrator.md",
  '                      \xA7"Human Reroute."'
].join("\n");
var RUN_ARGS = {
  command: "run",
  usage: RUN_USAGE,
  booleanFlags: ["--interactive", "-I", "--step", "-1", "--pr", "--push", "--full-send", "--force", "--allow-divergent-base", "--ship", "--dry-run", "--reroute"],
  valueFlags: ["--expect"],
  completion: { positionals: [{ kind: "taskId", variadic: true }], valueFlags: { "--expect": "phase" } }
};
var exitReason = null;
var originalProcessExit = process.exit.bind(process);
function setExitReason(reason) {
  exitReason = reason;
}
function die(message) {
  setExitReason(message);
  console.error(`\u274C ${message}`);
  process.exit(1);
}
function warn(message) {
  console.error(`\u26A0\uFE0F  ${message}`);
}

// src/orchestrator/worktree.ts
import fs7 from "fs";
import path6 from "path";

// src/orchestrator/env.ts
import fs3 from "fs";
import path2 from "path";
import { fileURLToPath } from "url";

// src/lib/project-root.ts
import { spawnSync } from "child_process";
import fs2 from "fs";
import path from "path";
function probeProjectRoot(cwd = process.cwd()) {
  const result = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"]
  });
  const [gitDir, commonDir] = result.error || result.status !== 0 ? [] : (result.stdout ?? "").trim().split("\n").map((value) => value.trim());
  if (!gitDir || !commonDir) return { root: path.resolve(cwd), inGitRepository: false };
  if (safeRealpath(gitDir) !== safeRealpath(commonDir)) return { root: path.dirname(commonDir), inGitRepository: true };
  const top = spawnSync("git", ["rev-parse", "--show-toplevel"], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"]
  });
  const toplevel = top.error || top.status !== 0 ? "" : (top.stdout ?? "").trim();
  return { root: toplevel || path.dirname(commonDir), inGitRepository: true };
}
function resolveProjectRoot(cwd = process.cwd()) {
  return probeProjectRoot(cwd).root;
}
function isInsideGitRepository(cwd = process.cwd()) {
  return probeProjectRoot(cwd).inGitRepository;
}
function safeRealpath(value) {
  try {
    return fs2.realpathSync(value);
  } catch {
    return value;
  }
}
function tasksDirOverride() {
  const override = process.env.CANON_TASKS_DIR_OVERRIDE;
  return override ? path.resolve(override) : null;
}
function tasksDir(projectRoot = resolveProjectRoot()) {
  return tasksDirOverride() ?? path.join(projectRoot, "tasks");
}
function templatesDir(projectRoot = resolveProjectRoot()) {
  return path.join(projectRoot, ".canon", "templates");
}
function isValidTaskId(id) {
  return /^[a-z0-9][a-z0-9._-]*$/.test(id) && !id.includes("..");
}
function isTaskEntry(tasksDirPath, name) {
  if (!isValidTaskId(name)) return false;
  try {
    return fs2.lstatSync(path.join(tasksDirPath, name)).isDirectory();
  } catch {
    return false;
  }
}

// src/orchestrator/env.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path2.dirname(__filename);
function parseMaxReviewLoops(raw) {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    warn(`Invalid MAX_REVIEW_LOOPS value "${raw}"; using the size-aware default.`);
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < 0) {
    warn(`Invalid MAX_REVIEW_LOOPS value "${raw}"; using the size-aware default.`);
    return null;
  }
  return parsed;
}
function envModel(name) {
  return process.env[name]?.trim() || null;
}
var REPO_ROOT = resolveProjectRoot();
var TASKS_DIR = path2.join(REPO_ROOT, "tasks");
var WORKTREES_ROOT = process.env.CANON_WORKTREES_ROOT ? path2.resolve(REPO_ROOT, process.env.CANON_WORKTREES_ROOT) : path2.resolve(REPO_ROOT, ".canon/worktrees");
var STALL_TIMEOUT_MS = Number(process.env.PIPELINE_STALL_TIMEOUT_MS) || 10 * 60 * 1e3;
function resolveProjectName() {
  if (process.env.CANON_PROJECT_NAME) return process.env.CANON_PROJECT_NAME;
  try {
    const pkgPath = path2.join(REPO_ROOT, "package.json");
    if (fs3.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs3.readFileSync(pkgPath, "utf8"));
      if (pkg.name) return pkg.name;
    }
  } catch {
  }
  return "your project";
}
var config = {
  projectName: resolveProjectName(),
  maxContextBytes: Number.parseInt(process.env.MAX_CONTEXT_BYTES ?? String(64 * 1024), 10)
};

// src/orchestrator/git.ts
import { spawnSync as spawnSync3 } from "child_process";
import fs6 from "fs";
import path5 from "path";

// src/orchestrator/heartbeat.ts
import fs4 from "fs";
import path3 from "path";
var HEARTBEAT_FILENAME = ".heartbeat.json";
var HEARTBEAT_INTERVAL_MS = 3e4;
var HEARTBEAT_STALE_AFTER_MS = HEARTBEAT_INTERVAL_MS * 2;
function removeHeartbeat(taskDir) {
  try {
    fs4.unlinkSync(path3.join(taskDir, ".heartbeat.json"));
  } catch {
  }
}
function readHeartbeatStatus(taskDir) {
  const file = path3.join(taskDir, HEARTBEAT_FILENAME);
  let raw;
  try {
    raw = fs4.readFileSync(file, "utf8");
  } catch (error) {
    const err = error;
    if (err.code === "ENOENT") return { kind: "missing" };
    return { kind: "unreadable", reason: err.message ?? String(error) };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { kind: "corrupt", reason: `invalid JSON: ${message}` };
  }
  if (parsed === null || typeof parsed !== "object" || typeof parsed.pid !== "number" || typeof parsed.started_at_ms !== "number" || typeof parsed.last_update_ms !== "number" || !Array.isArray(parsed.task_ids)) {
    return { kind: "corrupt", reason: "wrong shape \u2014 missing or mistyped required fields" };
  }
  return { kind: "found", record: parsed };
}
function isHeartbeatStale(record, now = Date.now()) {
  if (!record) return true;
  return now - record.last_update_ms > HEARTBEAT_STALE_AFTER_MS;
}

// src/orchestrator/state.ts
import fs5 from "fs";
import { spawnSync as spawnSync2 } from "child_process";
import path4 from "path";

// src/orchestrator/types.ts
var PHASE_ORDER = ["spec", "spec_review", "plan", "implement", "code_review", "qa", "human_review"];

// src/orchestrator/state.ts
function effectiveWorktreesRoot() {
  return process.env.CANON_WORKTREES_ROOT ? path4.resolve(REPO_ROOT, process.env.CANON_WORKTREES_ROOT) : WORKTREES_ROOT;
}
function isPathInside(child, parent) {
  if (child === parent) return true;
  const rel = path4.relative(parent, child);
  return rel !== "" && !rel.startsWith("..") && !path4.isAbsolute(rel);
}
function classifyInvocationRoot(params) {
  const { activeToplevel, mainRoot, worktreesRoot } = params;
  if (!activeToplevel) return { kind: "unknown" };
  if (activeToplevel === mainRoot) return { kind: "main" };
  if (isPathInside(activeToplevel, worktreesRoot)) {
    return { kind: "canon-worktree", activeRoot: activeToplevel };
  }
  return { kind: "foreign-worktree", activeRoot: activeToplevel, mainRoot, worktreesRoot };
}
function canonicalizePath(p) {
  try {
    return fs5.realpathSync(p);
  } catch {
    return p;
  }
}
function readActiveToplevel() {
  const result = spawnSync2("git", ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"]
  });
  if (result.error || result.status !== 0) return null;
  const out = (result.stdout ?? "").trim();
  return out === "" ? null : out;
}
function assertManagedInvocationRoot() {
  if (process.env.CANON_TASKS_DIR_OVERRIDE) return;
  const activeToplevel = readActiveToplevel();
  const classification = classifyInvocationRoot({
    activeToplevel: activeToplevel ? canonicalizePath(activeToplevel) : null,
    mainRoot: canonicalizePath(REPO_ROOT),
    worktreesRoot: canonicalizePath(effectiveWorktreesRoot())
  });
  if (classification.kind !== "foreign-worktree") return;
  die(
    `Canon was invoked from a linked git worktree it does not manage:
  ${classification.activeRoot}

Canon manages task worktrees itself \u2014 it creates them under
  ${classification.worktreesRoot}
and routes task state there automatically. Running task commands from a
hand-created linked worktree is unsupported: task state would be written
here but read from the main checkout, so dirty-state, base-branch, and
worktree-safety checks would all evaluate the wrong tree.

Run canon from the main checkout instead:
  ${classification.mainRoot}
and let canon create the task's worktree. If you intend THIS directory to be
canon's managed worktrees root, set CANON_WORKTREES_ROOT accordingly.

This also covers a worktree canon itself created under an earlier default
worktrees-root location \u2014 to migrate it, move the directory under the
current root shown above and, from the main checkout, run
\`git worktree repair <new path>\` (the path argument is required for a moved worktree).`
  );
}
function listWorktreesWithBranches() {
  const result = spawnSync2("git", ["worktree", "list", "--porcelain"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  if (result.error || result.status !== 0) {
    return {
      ok: false,
      stderr: result.error ? result.error.message : (result.stderr ?? "").trim()
    };
  }
  const worktrees = [];
  let currentPath = null;
  let currentBranch = null;
  const flush = () => {
    if (currentPath && currentPath !== REPO_ROOT) {
      worktrees.push({ path: currentPath, branch: currentBranch });
    }
  };
  for (const line of (result.stdout ?? "").split("\n")) {
    if (line.startsWith("worktree ")) {
      flush();
      currentPath = line.slice("worktree ".length).trim();
      currentBranch = null;
    } else if (line.startsWith("branch refs/heads/")) {
      currentBranch = line.slice("branch refs/heads/".length).trim();
    }
  }
  flush();
  return { ok: true, worktrees };
}
function scanWorktreesForSecondaryOwnership(taskId) {
  const enumeration = listWorktreesWithBranches();
  if (!enumeration.ok) return { outcome: "enumeration-failed" };
  const matches = [];
  for (const { path: worktreePath, branch: checkedOutBranch } of enumeration.worktrees) {
    const candidateStatusPath = path4.join(worktreePath, "tasks", taskId, "status.json");
    if (!fs5.existsSync(candidateStatusPath)) continue;
    let candidate;
    try {
      candidate = readStatusFromPath(candidateStatusPath, taskId);
    } catch (err) {
      return {
        outcome: "present-but-invalid",
        worktreePath,
        error: err instanceof Error ? err.message : String(err)
      };
    }
    if (candidate.worktree !== true || checkedOutBranch === null) continue;
    const candidateBranch = candidate.branch?.trim() ?? "";
    if (candidateBranch && candidateBranch === checkedOutBranch) {
      matches.push(worktreePath);
    }
  }
  if (matches.length === 1) return { outcome: "matched", worktreePath: matches[0] };
  if (matches.length >= 2) return { outcome: "ambiguous", worktreePaths: matches };
  return { outcome: "no-match" };
}
function findExistingWorktreeForBranch(branch) {
  const result = spawnSync2("git", ["worktree", "list", "--porcelain"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  if (result.error || result.status !== 0) return null;
  const lines = (result.stdout ?? "").split("\n");
  let currentPath = null;
  for (const line of lines) {
    if (line.startsWith("worktree ")) {
      currentPath = line.slice("worktree ".length).trim();
    } else if (line.startsWith("branch refs/heads/") && currentPath && currentPath !== REPO_ROOT) {
      const lineBranch = line.slice("branch refs/heads/".length).trim();
      if (lineBranch === branch) return currentPath;
    }
  }
  return null;
}
function taskDirForRepoRoot(taskId) {
  return path4.join(process.env.CANON_TASKS_DIR_OVERRIDE ?? TASKS_DIR, taskId);
}
function taskDirFor(taskId) {
  if (process.env.CANON_TASKS_DIR_OVERRIDE) {
    return path4.join(process.env.CANON_TASKS_DIR_OVERRIDE, taskId);
  }
  return path4.join(resolveTaskCwd(taskId), "tasks", taskId);
}
function isOrphanedWorktreeState(taskId) {
  const worktreesRoot = effectiveWorktreesRoot();
  const directWorktree = path4.join(worktreesRoot, taskId);
  const directStatus = path4.join(directWorktree, "tasks", taskId, "status.json");
  if (fs5.existsSync(directStatus)) return false;
  const statusPath = path4.join(taskDirForRepoRoot(taskId), "status.json");
  try {
    const parsed = JSON.parse(fs5.readFileSync(statusPath, "utf8"));
    if (parsed.worktree !== true) return false;
    const branch = parsed.branch?.trim() ?? "";
    if (!branch) return false;
    return findExistingWorktreeForBranch(branch) === null;
  } catch {
    return false;
  }
}
function resolveTaskCwd(taskId) {
  const worktreesRoot = effectiveWorktreesRoot();
  const directWorktree = path4.join(worktreesRoot, taskId);
  const directStatus = path4.join(directWorktree, "tasks", taskId, "status.json");
  if (fs5.existsSync(directStatus)) return directWorktree;
  const statusPath = path4.join(taskDirForRepoRoot(taskId), "status.json");
  try {
    const parsed = JSON.parse(fs5.readFileSync(statusPath, "utf8"));
    if (parsed.worktree === true) {
      const branch = parsed.branch?.trim() ?? "";
      if (branch) {
        const existing = findExistingWorktreeForBranch(branch);
        if (existing) return existing;
        die(
          `Worktree for task '${taskId}' is expected but missing.
  Looked for ${directWorktree} and a worktree for branch '${branch}'.
  Restore or recreate the worktree before continuing.`
        );
      }
      const scan = scanWorktreesForSecondaryOwnership(taskId);
      switch (scan.outcome) {
        case "matched":
          return scan.worktreePath;
        case "ambiguous":
          die(
            `Multiple worktrees claim ownership of task '${taskId}':
` + scan.worktreePaths.map((worktreePath) => `  - ${worktreePath}`).join("\n") + `
  Only one worktree may record this task's branch. Resolve manually before continuing.`
          );
          break;
        case "enumeration-failed":
          die(`Could not enumerate git worktrees while resolving task '${taskId}' ('git worktree list --porcelain' failed).`);
          break;
        case "present-but-invalid":
          die(
            `Task '${taskId}' has an unreadable status.json in worktree ${scan.worktreePath}: ${scan.error}
  Fix or remove that file before continuing \u2014 ownership cannot be determined.`
          );
          break;
        case "no-match":
          break;
      }
    }
  } catch {
  }
  return REPO_ROOT;
}
function statusFileFor(taskId) {
  if (process.env.CANON_TASKS_DIR_OVERRIDE) {
    return path4.join(process.env.CANON_TASKS_DIR_OVERRIDE, taskId, "status.json");
  }
  return path4.join(resolveTaskCwd(taskId), "tasks", taskId, "status.json");
}
function validateBranchField(value, taskId, fieldName) {
  if (value === void 0) return;
  if (typeof value !== "string") {
    throw new Error(`Invalid ${fieldName} in task '${taskId}': expected string, got ${typeof value}. ${statusFieldFix(taskId, fieldName)}`);
  }
  const trimmed = value.trim();
  if (trimmed === "") return;
  if (trimmed.startsWith("-")) {
    throw new Error(`Invalid ${fieldName} in task '${taskId}': '${value}' looks like a flag, not a branch name. ${statusFieldFix(taskId, fieldName)}`);
  }
  if (/[\x00-\x1F\x7F\s:]/.test(trimmed)) {
    throw new Error(`Invalid ${fieldName} in task '${taskId}': '${value}' contains control chars, whitespace, or refspec separator. ${statusFieldFix(taskId, fieldName)}`);
  }
}
function statusFieldFix(taskId, fieldName) {
  return fieldName === "base_branch" ? `Fix it with \`canon task set ${taskId} base_branch <branch>\` (only before the task branches), or ask the human to correct it in status.json.` : `Ask the human to correct ${fieldName} in status.json.`;
}
function validateNonNegativeInt(value, taskId, fieldPath) {
  if (value === void 0) return;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error(`Invalid ${fieldPath} in task '${taskId}': expected non-negative integer, got ${JSON.stringify(value)}. ${statusFieldFix(taskId, fieldPath)}`);
  }
}
function validateStatus(taskId, parsed) {
  validateBranchField(parsed.branch, taskId, "branch");
  validateBranchField(parsed.base_branch, taskId, "base_branch");
  const phases = parsed.phases ?? {};
  for (const [phaseName, entry] of Object.entries(phases)) {
    if (!entry) continue;
    for (const field of ["iterations", "iterations_current_loop", "iterations_total", "changes_requested_total", "preflight_rejections_current_loop", "preflight_rejections_total", "auto_block_count", "reroute_count"]) {
      validateNonNegativeInt(entry[field], taskId, `phases.${phaseName}.${field}`);
    }
  }
}
function readStatusFromPath(statusFile, taskIdForErrors = "<unknown>") {
  const parsed = JSON.parse(fs5.readFileSync(statusFile, "utf8"));
  validateStatus(taskIdForErrors, parsed);
  return parsed;
}
function deriveTopLevelStatus(status) {
  for (const phase of PHASE_ORDER) {
    const phaseStatus = status.phases[phase]?.status ?? "pending";
    if (phaseStatus !== "done") return phase;
  }
  return "complete";
}
function currentLoopCount(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}
function currentLoopReviewRounds(codeReview) {
  return currentLoopCount(codeReview?.iterations_current_loop ?? codeReview?.iterations);
}
function isRerouteAdmitted(status) {
  const phase = deriveTopLevelStatus(status);
  if (phase === "code_review" || phase === "qa" || phase === "human_review") return true;
  if (phase !== "implement" || !status.phases.implement) return false;
  const implementStatus = status.phases.implement.status;
  const codeReview = status.phases.code_review;
  return implementStatus === "in_progress" || implementStatus === "blocked" || codeReview?.status === "blocked" || currentLoopReviewRounds(codeReview) > 0 || currentLoopCount(codeReview?.preflight_rejections_current_loop) > 0;
}
var LEGACY_SESSION_SLOTS = {
  author: "claude_spec",
  spec_reviewer: "codex_spec_review",
  implementer: "codex",
  reviewer: "claude_review"
};
function clearSessionPair(status, slot) {
  delete status.session_backends?.[slot];
  if (!status.sessions) return;
  delete status.sessions[slot];
  delete status.sessions[LEGACY_SESSION_SLOTS[slot]];
}
function storedSessionBackend(status, slot) {
  return status.session_backends?.[slot] ?? MIXED_ROLE_CONFIG[slot];
}
function clearMismatchedSessions(status, assignment) {
  const cleared = [];
  for (const slot of Object.keys(LEGACY_SESSION_SLOTS)) {
    if ((status.sessions?.[slot] || status.sessions?.[LEGACY_SESSION_SLOTS[slot]]) && storedSessionBackend(status, slot) !== assignment[slot]) {
      clearSessionPair(status, slot);
      cleared.push(slot);
    }
  }
  return cleared;
}

// src/orchestrator/git.ts
function gitSafeAt(cwd, ...args2) {
  const result = spawnSync3("git", args2, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  if (result.error) return { ok: false, stdout: "", stderr: result.error.message };
  return { ok: result.status === 0, stdout: (result.stdout ?? "").trim(), stderr: (result.stderr ?? "").trim() };
}
function filterGitIgnoredPaths(paths, cwd) {
  if (paths.length === 0) return /* @__PURE__ */ new Set();
  const result = spawnSync3("git", ["check-ignore", "--stdin", "-z"], {
    cwd,
    input: `${paths.join("\0")}\0`,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"]
  });
  if (result.error || result.status !== 0 && result.status !== 1) {
    return /* @__PURE__ */ new Set();
  }
  const stdout = result.stdout ?? "";
  return new Set(stdout.split("\0").filter((p) => p.length > 0));
}
var CANON_TASK_ID_PATTERN = "[a-z0-9][a-z0-9._-]*";
var SCAFFOLD_ARTIFACTS_SUBJECT = new RegExp(`^task\\(${CANON_TASK_ID_PATTERN}\\): commit artifacts pre-pipeline$`);
var SCAFFOLD_TELEMETRY_SUBJECT = new RegExp(
  `^chore: absorb pre-implement telemetry into scaffold for ${CANON_TASK_ID_PATTERN}(?:, ${CANON_TASK_ID_PATTERN})*$`
);
var C_QUOTE_ESCAPES = {
  a: 7,
  b: 8,
  t: 9,
  n: 10,
  v: 11,
  f: 12,
  r: 13,
  '"': 34,
  "\\": 92
};
function readQuotedPorcelainPath(text, start) {
  if (text[start] !== '"') return null;
  const bytes = [];
  for (let i = start + 1; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') return { path: Buffer.from(bytes).toString("utf8"), end: i + 1 };
    if (ch === "\\" && i + 1 < text.length) {
      const octal = /^[0-7]{1,3}/.exec(text.slice(i + 1))?.[0];
      if (octal !== void 0) {
        bytes.push(Number.parseInt(octal, 8));
        i += octal.length;
        continue;
      }
      const escaped = C_QUOTE_ESCAPES[text[i + 1]];
      if (escaped !== void 0) {
        bytes.push(escaped);
        i += 1;
        continue;
      }
    }
    const codePoint = text.codePointAt(i) ?? 0;
    bytes.push(...Buffer.from(String.fromCodePoint(codePoint), "utf8"));
    if (codePoint > 65535) i += 1;
  }
  return null;
}
function decodePorcelainPath(text) {
  const quoted = readQuotedPorcelainPath(text, 0);
  return quoted !== null && quoted.end === text.length ? quoted.path : text;
}
function splitRenamePaths(raw) {
  const quotedOld = readQuotedPorcelainPath(raw, 0);
  if (quotedOld !== null && raw.startsWith(" -> ", quotedOld.end)) {
    return [quotedOld.path, decodePorcelainPath(raw.slice(quotedOld.end + 4))];
  }
  const quotedNewArrow = raw.endsWith('"') ? raw.lastIndexOf(' -> "') : -1;
  const arrow = quotedNewArrow >= 0 ? quotedNewArrow : raw.indexOf(" -> ");
  if (arrow < 0) return [decodePorcelainPath(raw)];
  return [decodePorcelainPath(raw.slice(0, arrow)), decodePorcelainPath(raw.slice(arrow + 4))];
}
function parsePorcelainEntries(output) {
  return output.split("\n").filter((line) => line.length >= 3).flatMap((line) => {
    if (!line.trim()) return [];
    if (line[2] !== " ") {
      throw new Error(`Malformed git porcelain line. Preserve leading whitespace before parsing: ${JSON.stringify(line)}`);
    }
    const raw = line.slice(3).trim();
    if (!raw) return [];
    const isRenameOrCopy = /[RC]/.test(line[0] + line[1]);
    const paths = isRenameOrCopy ? splitRenamePaths(raw) : [decodePorcelainPath(raw)];
    return [{
      raw: line,
      indexStatus: line[0],
      worktreeStatus: line[1],
      paths
    }];
  });
}

// src/orchestrator/worktree.ts
var PIPELINE_TELEMETRY_FILES = [
  "docs/pipeline-invocations.md",
  "docs/task-quality-log.md",
  "docs/lessons-learned.md"
];
function classifyNodeModulesLinkFromData(input) {
  if (input.lstatKind !== "symlink") return "not-exempt";
  if (input.resolvedTarget === null || input.expectedTarget === null) return "not-exempt";
  return input.resolvedTarget === input.expectedTarget ? "verified-symlink" : "not-exempt";
}
function probeNodeModulesLstatKind(candidatePath) {
  let stat;
  try {
    stat = fs7.lstatSync(candidatePath);
  } catch (err) {
    return err.code === "ENOENT" ? "missing" : "error";
  }
  if (stat.isSymbolicLink()) return "symlink";
  if (stat.isDirectory()) return "directory";
  return "file";
}
function realpathOrNull(candidatePath) {
  try {
    return fs7.realpathSync(candidatePath);
  } catch {
    return null;
  }
}
function isAbsentPathError(err) {
  const code = err.code;
  return code === "ENOENT" || code === "ENOTDIR";
}
function resolveContainedPath(candidateAbsPath, rootAbsPath) {
  const resolvedCandidate = realpathOrNull(candidateAbsPath);
  const resolvedRoot = realpathOrNull(rootAbsPath);
  if (resolvedCandidate === null || resolvedRoot === null) return null;
  const relative4 = path6.relative(resolvedRoot, resolvedCandidate);
  const contained = relative4 !== "" && relative4 !== ".." && !relative4.startsWith(`..${path6.sep}`) && !path6.isAbsolute(relative4);
  return contained ? resolvedCandidate : null;
}
function isContainedIn(candidateAbsPath, rootAbsPath) {
  return resolveContainedPath(candidateAbsPath, rootAbsPath) !== null;
}
function extractWorkspacePatterns(pkg, emitWarnings) {
  if (typeof pkg !== "object" || pkg === null) return [];
  const workspaces = pkg.workspaces;
  let entries;
  if (Array.isArray(workspaces)) {
    entries = workspaces;
  } else if (typeof workspaces === "object" && workspaces !== null) {
    const packages = workspaces.packages;
    if (!Array.isArray(packages)) return [];
    entries = packages;
  } else {
    return [];
  }
  const patterns = [];
  for (const entry of entries) {
    if (typeof entry !== "string") continue;
    if (entry.startsWith("!")) {
      if (emitWarnings) warn(`Ignoring unsupported negated workspace pattern: ${entry}`);
      continue;
    }
    patterns.push(entry);
  }
  return patterns;
}
function resolveWorkspaceDirs(repoRoot, options = {}) {
  const emitWarnings = options.emitWarnings !== false;
  let pkg;
  try {
    pkg = JSON.parse(fs7.readFileSync(path6.join(repoRoot, "package.json"), "utf8"));
  } catch (err) {
    if (emitWarnings && !isAbsentPathError(err)) {
      warn(`Could not read or parse ${path6.join(repoRoot, "package.json")}; workspace links are disabled.`);
    }
    return [];
  }
  const patterns = extractWorkspacePatterns(pkg, emitWarnings);
  if (patterns.length === 0) return [];
  const matches = /* @__PURE__ */ new Set();
  for (const pattern of patterns) {
    const normalizedPattern = path6.normalize(pattern);
    const patternSegments = normalizedPattern.split(path6.sep);
    if (normalizedPattern === "" || normalizedPattern === "." || path6.isAbsolute(normalizedPattern) || patternSegments.includes("..")) {
      if (emitWarnings) {
        warn(`Skipping invalid workspace pattern '${pattern}': expected a relative pattern beneath REPO_ROOT.`);
      }
      continue;
    }
    try {
      for (const match of fs7.globSync(pattern, {
        cwd: repoRoot,
        exclude: (entry) => typeof entry === "string" && entry.split(/[\\/]/).includes("node_modules")
      })) {
        matches.add(match);
      }
    } catch {
      if (emitWarnings) warn(`Could not evaluate workspace pattern '${pattern}'; skipping it.`);
    }
  }
  const eligible = /* @__PURE__ */ new Set();
  for (const match of matches) {
    const normalizedNative = path6.normalize(match);
    const normalized = normalizedNative.split(path6.sep).join("/");
    const segments = normalized.split("/");
    if (normalized === "" || normalized === "." || path6.isAbsolute(normalizedNative) || segments.includes("..")) {
      if (emitWarnings) {
        warn(`Skipping invalid workspace path '${match}': expected a non-empty relative path beneath REPO_ROOT.`);
      }
      continue;
    }
    if (segments.includes("node_modules")) continue;
    const workspacePath = path6.join(repoRoot, normalizedNative);
    let workspaceStat;
    let manifestStat;
    try {
      workspaceStat = fs7.statSync(workspacePath);
      manifestStat = fs7.statSync(path6.join(workspacePath, "package.json"));
    } catch (err) {
      if (emitWarnings && !isAbsentPathError(err)) {
        warn(`Could not inspect workspace candidate '${normalized}'; skipping it.`);
      }
      continue;
    }
    if (!workspaceStat.isDirectory() || !manifestStat.isFile()) continue;
    if (!isContainedIn(workspacePath, repoRoot)) {
      if (emitWarnings) warn(`Skipping workspace outside REPO_ROOT: ${normalized}`);
      continue;
    }
    eligible.add(normalized);
  }
  return [...eligible].sort();
}
function probeNodeModulesEntry(candidatePath, expectedTargetPath) {
  const lstatKind = probeNodeModulesLstatKind(candidatePath);
  const resolvedTarget = lstatKind === "symlink" ? realpathOrNull(candidatePath) : null;
  const expectedTarget = realpathOrNull(expectedTargetPath);
  const verdict = classifyNodeModulesLinkFromData({ lstatKind, resolvedTarget, expectedTarget });
  return { verdict, lstatKind, resolvedTarget };
}
function normalizeGitPath(filePath) {
  return filePath.normalize("NFC");
}
function matchesPorcelainPath(actual, expected) {
  return normalizeGitPath(actual) === expected.normalize("NFC");
}
function untrackedPorcelainPath(entry) {
  if (entry.indexStatus !== "?" || entry.worktreeStatus !== "?") return null;
  return entry.paths.length === 1 ? entry.paths[0] : null;
}
function isNodeModulesEntryPath(filePath) {
  const segments = normalizeGitPath(filePath).split("/");
  return segments[segments.length - 1] === "node_modules";
}
function workspaceDirsForNodeModulesEntries(entries, options = {}) {
  const hasWorkspaceCandidate = entries.some((entry) => {
    const entryPath = untrackedPorcelainPath(entry);
    return entryPath !== null && !matchesPorcelainPath(entryPath, "node_modules") && isNodeModulesEntryPath(entryPath);
  });
  return hasWorkspaceCandidate ? resolveWorkspaceDirs(REPO_ROOT, options) : [];
}
function exemptNodeModulesPath(entry, cwd, resolvedWorkspaceDirs) {
  const entryPath = untrackedPorcelainPath(entry);
  if (entryPath === null) return null;
  if (matchesPorcelainPath(entryPath, "node_modules")) {
    return probeNodeModulesEntry(
      path6.join(cwd, entryPath),
      path6.join(REPO_ROOT, entryPath)
    ).verdict === "verified-symlink" ? "node_modules" : null;
  }
  if (!isNodeModulesEntryPath(entryPath)) return null;
  let cwdReal;
  let repoRootReal;
  try {
    cwdReal = fs7.realpathSync(cwd);
    repoRootReal = fs7.realpathSync(REPO_ROOT);
  } catch {
    return null;
  }
  if (cwdReal === repoRootReal) return null;
  const workspaceDirs = resolvedWorkspaceDirs ?? resolveWorkspaceDirs(REPO_ROOT);
  for (const workspace of workspaceDirs) {
    const resolvedDestination = resolveContainedPath(path6.join(cwd, workspace), cwd);
    if (resolvedDestination === null) continue;
    const relativeDestination = path6.relative(cwdReal, resolvedDestination).split(path6.sep).join("/");
    const expectedEntryPath = `${relativeDestination}/node_modules`;
    if (!matchesPorcelainPath(entryPath, expectedEntryPath)) continue;
    const probe = probeNodeModulesEntry(
      path6.join(resolvedDestination, "node_modules"),
      path6.join(REPO_ROOT, workspace, "node_modules")
    );
    if (probe.verdict === "verified-symlink") return expectedEntryPath;
  }
  return null;
}
function isExemptNodeModulesEntry(entry, cwd, resolvedWorkspaceDirs) {
  return exemptNodeModulesPath(entry, cwd, resolvedWorkspaceDirs) !== null;
}
function withoutCanonNodeModulesLinks(entries, cwd) {
  const workspaceDirs = workspaceDirsForNodeModulesEntries(entries, { emitWarnings: false });
  return entries.filter((entry) => !isExemptNodeModulesEntry(entry, cwd, workspaceDirs));
}

// src/orchestrator/docs-freshness.ts
var DOCS_FRESHNESS_CONFIG_PATH = ".canon/config.json";
var SHIP_MERGE_METHODS = ["squash", "rebase", "merge"];
var DEFAULT_PROTECTED_DOCS = [
  "docs/architecture.md",
  "docs/codebase-map.md",
  "docs/patterns.md",
  "docs/product-context.md",
  "docs/decisions.md"
];
function invalid(problem) {
  return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} is invalid: ${problem} Fix the file (or delete it to use canon's defaults), then re-run.` };
}
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isStrings(value) {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string" && entry.trim().length > 0);
}
function isPipelinePath(value) {
  return value === "tasks" || value.startsWith("tasks/") || PIPELINE_TELEMETRY_FILES.includes(value);
}
function docProblem(doc, key) {
  if (path7.posix.isAbsolute(doc) || path7.win32.isAbsolute(doc) || doc.split(/[\\/]/).includes("..")) {
    return `doc path "${doc}" in ${key} must be repo-relative with no ".." segment.`;
  }
  if (/[*?[\]{}]/.test(doc)) return `doc path "${doc}" in ${key} must not contain glob characters.`;
  if (doc.startsWith(":")) return `doc path "${doc}" in ${key} must not start with ":".`;
  if (["", "."].includes(doc.split(/[\\/]/).at(-1) ?? "")) {
    return `doc path "${doc}" in ${key} must name a file, not a directory.`;
  }
  if (isPipelinePath(path7.posix.normalize(doc.replaceAll("\\", "/")))) {
    return `doc path "${doc}" in ${key} is a pipeline telemetry file or task artifact; telemetry files and tasks/ paths can't be configured.`;
  }
  return null;
}
function parseDocsFreshnessConfig(raw) {
  let value;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    return invalid(`not valid JSON (${error instanceof Error ? error.message : String(error)}).`);
  }
  if (!isObject(value)) return invalid("the top level must be a JSON object.");
  const unknownKeys = Object.keys(value).filter((key) => !["docs_freshness", "ship", "codex", "agy", "code_review", "roles"].includes(key));
  let shipMergeMethod = "squash";
  if (Object.hasOwn(value, "ship")) {
    const ship = value.ship;
    if (!isObject(ship)) {
      return invalid('"ship.merge_method" must be "squash", "rebase" or "merge" ("ship" must be an object).');
    }
    unknownKeys.push(...Object.keys(ship).filter((key) => key !== "merge_method").map((key) => `ship.${key}`));
    if (Object.hasOwn(ship, "merge_method")) {
      const method = ship.merge_method;
      if (typeof method !== "string" || !SHIP_MERGE_METHODS.includes(method)) {
        return invalid('"ship.merge_method" must be "squash", "rebase" or "merge".');
      }
      shipMergeMethod = method;
    }
  }
  if (!Object.hasOwn(value, "docs_freshness")) return { ok: true, source: "file", config: null, shipMergeMethod, unknownKeys };
  const docs = value.docs_freshness;
  if (!isObject(docs)) return invalid('"docs_freshness" must be an object.');
  unknownKeys.push(...Object.keys(docs).filter((key) => !["protected", "paths", "flag_only"].includes(key)).map((key) => `docs_freshness.${key}`));
  const config3 = {};
  for (const key of ["protected", "flag_only"]) {
    if (!Object.hasOwn(docs, key)) continue;
    const list = docs[key];
    if (!isStrings(list)) return invalid(`"docs_freshness.${key}" must be an array of non-empty strings.`);
    for (const doc of list) {
      const problem = docProblem(doc, `docs_freshness.${key}`);
      if (problem) return invalid(problem);
    }
    config3[key === "protected" ? "protected" : "flagOnly"] = list.map((doc) => path7.posix.normalize(doc.replaceAll("\\", "/")));
  }
  if (Object.hasOwn(docs, "paths")) {
    if (!isObject(docs.paths)) return invalid('"docs_freshness.paths" must be an object mapping globs to arrays of doc paths.');
    const mappings = /* @__PURE__ */ Object.create(null);
    for (const [glob, list] of Object.entries(docs.paths)) {
      if (!glob.trim() || path7.win32.isAbsolute(glob) || glob.startsWith("/") || glob.startsWith("./") || glob.split(/[\\/]/).includes("..")) {
        return invalid(`paths key "${glob}" must be a non-empty repo-relative glob that does not start with "/" or "./" and has no ".." segment.`);
      }
      if (!isStrings(list)) return invalid(`docs_freshness.paths["${glob}"] must be an array of non-empty strings.`);
      for (const doc of list) {
        const problem = docProblem(doc, `docs_freshness.paths["${glob}"]`);
        if (problem) return invalid(problem);
      }
      mappings[glob] = list.map((doc) => path7.posix.normalize(doc.replaceAll("\\", "/")));
    }
    config3.paths = mappings;
  }
  return { ok: true, source: "file", config: config3, shipMergeMethod, unknownKeys };
}
function loadDocsFreshnessConfig(root) {
  try {
    return parseDocsFreshnessConfig(fs8.readFileSync(path7.join(root, DOCS_FRESHNESS_CONFIG_PATH), "utf8"));
  } catch (error) {
    if (isObject(error) && error.code === "ENOENT") return { ok: true, source: "defaults", config: null, shipMergeMethod: "squash", unknownKeys: [] };
    return invalid(`could not be read (${error instanceof Error ? error.message : String(error)}).`);
  }
}
function formatUnknownKeysWarning(keys) {
  return `${DOCS_FRESHNESS_CONFIG_PATH}: unknown key(s) ignored: ${keys.join(", ")}. Check for a misspelled field (for example docs_freshness).`;
}
function invalidCodex(problem) {
  return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} in the main checkout has an invalid "codex" section: ${problem} Fix that key in the main checkout's .canon/config.json, then re-run.` };
}
function unreadableCodex(error, problem) {
  return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} in the main checkout ${problem}, so its "codex" section cannot be read (${error instanceof Error ? error.message : String(error)}). Fix the JSON or file access, then re-run.` };
}
function parseCodexSection(raw) {
  let value;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    return unreadableCodex(error, "is not valid JSON");
  }
  if (!isObject(value)) return invalidCodex(`the top level must be a JSON object; received ${JSON.stringify(value)}.`);
  const section = { models: {}, implementEffort: {} };
  const unknownKeys = [];
  if (!Object.hasOwn(value, "codex")) return { ok: true, source: "file", section, unknownKeys };
  const codex = value.codex;
  if (!isObject(codex)) return invalidCodex(`"codex" must be an object; received ${JSON.stringify(codex)}.`);
  unknownKeys.push(...Object.keys(codex).filter((key) => !["models", "implement_effort"].includes(key)).map((key) => `codex.${key}`));
  if (Object.hasOwn(codex, "models")) {
    const models = codex.models;
    if (!isObject(models)) return invalidCodex(`"codex.models" must be an object; received ${JSON.stringify(models)}.`);
    unknownKeys.push(...Object.keys(models).filter((key) => !["mini", "full"].includes(key)).map((key) => `codex.models.${key}`));
    for (const key of ["mini", "full"]) {
      if (!Object.hasOwn(models, key)) continue;
      const model = models[key];
      if (typeof model !== "string" || !model.trim()) return invalidCodex(`"codex.models.${key}" must be a non-empty string; received ${JSON.stringify(model)}.`);
      section.models[key] = model;
    }
  }
  if (Object.hasOwn(codex, "implement_effort")) {
    const efforts = codex.implement_effort;
    if (!isObject(efforts)) return invalidCodex(`"codex.implement_effort" must be an object; received ${JSON.stringify(efforts)}.`);
    for (const [key, effort] of Object.entries(efforts)) {
      if (!SIZE_ORDER.includes(key)) return invalidCodex(`"codex.implement_effort.${key}" has value ${JSON.stringify(effort)}; allowed size keys: ${SIZE_ORDER.join("|")}.`);
      if (typeof effort !== "string" || !VALID_CODEX_EFFORTS.includes(effort)) return invalidCodex(`"codex.implement_effort.${key}" has invalid value ${JSON.stringify(effort)}; allowed efforts: ${VALID_CODEX_EFFORTS.join("|")}.`);
      section.implementEffort[key] = effort;
    }
  }
  return { ok: true, source: "file", section, unknownKeys };
}
function loadCodexSection(root) {
  try {
    return parseCodexSection(fs8.readFileSync(path7.join(root, DOCS_FRESHNESS_CONFIG_PATH), "utf8"));
  } catch (error) {
    if (isObject(error) && error.code === "ENOENT") return { ok: true, source: "defaults", section: { models: {}, implementEffort: {} }, unknownKeys: [] };
    return unreadableCodex(error, "could not be read");
  }
}
function invalidAgy(problem) {
  return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} in the main checkout has an invalid "agy" section: ${problem} Fix that key in the main checkout's .canon/config.json, then re-run.` };
}
function parseAgySection(raw) {
  let value;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    return invalidAgy(`not valid JSON (${error instanceof Error ? error.message : String(error)}).`);
  }
  if (!isObject(value)) return invalidAgy("the top level must be a JSON object.");
  const section = { models: {} };
  const unknownKeys = [];
  if (!Object.hasOwn(value, "agy")) return { ok: true, source: "file", section, unknownKeys };
  if (!isObject(value.agy)) return invalidAgy('"agy" must be an object.');
  unknownKeys.push(...Object.keys(value.agy).filter((key) => key !== "models").map((key) => `agy.${key}`));
  if (Object.hasOwn(value.agy, "models")) {
    const models = value.agy.models;
    if (!isObject(models)) return invalidAgy('"agy.models" must be an object.');
    unknownKeys.push(...Object.keys(models).filter((key) => key !== "light" && key !== "strong").map((key) => `agy.models.${key}`));
    for (const key of ["light", "strong"]) {
      if (!Object.hasOwn(models, key)) continue;
      const model = models[key];
      if (!isGeminiFamily(model)) {
        return invalidAgy(`"agy.models.${key}" must name a Gemini model family starting with "gemini-"; received ${JSON.stringify(model)}.`);
      }
      section.models[key] = model;
    }
  }
  return { ok: true, source: "file", section, unknownKeys };
}
function loadAgySection(root) {
  try {
    return parseAgySection(fs8.readFileSync(path7.join(root, DOCS_FRESHNESS_CONFIG_PATH), "utf8"));
  } catch (error) {
    if (isObject(error) && error.code === "ENOENT") return { ok: true, source: "defaults", section: { models: {} }, unknownKeys: [] };
    return invalidAgy(`the file could not be read (${error instanceof Error ? error.message : String(error)}).`);
  }
}
var TEST_FINDINGS_MODES = ["block", "carry"];
function invalidCodeReview(problem) {
  return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} in the main checkout has an invalid "code_review" section: ${problem} Fix that key in the main checkout's .canon/config.json, then re-run.` };
}
function unreadableCodeReview(error, problem) {
  return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} in the main checkout ${problem}, so its "code_review" section cannot be read (${error instanceof Error ? error.message : String(error)}). Fix the JSON or file access, then re-run.` };
}
function parseCodeReviewSection(raw) {
  let value;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    return unreadableCodeReview(error, "is not valid JSON");
  }
  if (!isObject(value)) return invalidCodeReview(`the top level must be a JSON object; received ${JSON.stringify(value)}.`);
  const section = {};
  if (!Object.hasOwn(value, "code_review")) return { ok: true, source: "file", section, unknownKeys: [] };
  const rawSection = value.code_review;
  if (!isObject(rawSection)) return invalidCodeReview(`"code_review" must be an object with an optional "test_findings" of "block" or "carry"; received ${JSON.stringify(rawSection)}.`);
  const unknownKeys = Object.keys(rawSection).filter((key) => key !== "test_findings").map((key) => `code_review.${key}`);
  if (Object.hasOwn(rawSection, "test_findings")) {
    const mode = rawSection.test_findings;
    if (typeof mode !== "string" || !TEST_FINDINGS_MODES.includes(mode)) {
      return invalidCodeReview(`"code_review.test_findings" must be "block" or "carry"; received ${JSON.stringify(mode)}.`);
    }
    section.testFindings = mode;
  }
  return { ok: true, source: "file", section, unknownKeys };
}
function loadCodeReviewSection(root) {
  try {
    return parseCodeReviewSection(fs8.readFileSync(path7.join(root, DOCS_FRESHNESS_CONFIG_PATH), "utf8"));
  } catch (error) {
    if (isObject(error) && error.code === "ENOENT") return { ok: true, source: "defaults", section: {}, unknownKeys: [] };
    return unreadableCodeReview(error, "could not be read");
  }
}
function tokenizeSegment(segment) {
  const chars = [...segment];
  const tokens = [];
  for (let i = 0; i < chars.length; i++) {
    const close = chars[i] === "{" ? chars.indexOf("}", i) : -1;
    if (close < 0) {
      tokens.push(chars[i]);
      continue;
    }
    tokens.push(chars.slice(i + 1, close).join("").split(",").map((alt) => [...alt]));
    i = close;
  }
  return tokens;
}
function advance(token, from, name) {
  const next = /* @__PURE__ */ new Set();
  if (token === "*") {
    if (from.size) for (let n = Math.min(...from); n <= name.length; n++) next.add(n);
  } else {
    for (const n of from) if (n < name.length && (token === "?" || name[n] === token)) next.add(n + 1);
  }
  return next;
}
function matchesSegment(tokens, segmentName) {
  const name = [...segmentName];
  let offsets = /* @__PURE__ */ new Set([0]);
  for (const token of tokens) {
    if (typeof token === "string") offsets = advance(token, offsets, name);
    else {
      const merged = /* @__PURE__ */ new Set();
      for (const alt of token) {
        let altOffsets = offsets;
        for (const char of alt) altOffsets = advance(char, altOffsets, name);
        for (const n of altOffsets) merged.add(n);
      }
      offsets = merged;
    }
    if (!offsets.size) return false;
  }
  return offsets.has(name.length);
}
function matchesDocsGlob(pattern, filePath) {
  const globs = pattern.split("/").filter((segment, i, parts) => segment !== "**" || parts[i - 1] !== "**").map((segment) => segment === "**" ? null : tokenizeSegment(segment));
  const names = filePath.split("/");
  const memo = /* @__PURE__ */ new Map();
  const match = (g, n) => {
    const key = g * (names.length + 1) + n;
    const cached = memo.get(key);
    if (cached !== void 0) return cached;
    let result;
    if (g === globs.length) result = n === names.length;
    else {
      const tokens = globs[g];
      if (tokens === null) {
        result = g === globs.length - 1 ? n < names.length : match(g + 1, n) || n < names.length && names[n] !== "" && match(g, n + 1);
      } else {
        result = n < names.length && matchesSegment(tokens, names[n]) && match(g + 1, n + 1);
      }
    }
    memo.set(key, result);
    return result;
  };
  return match(0, 0);
}
function resolveDocsFreshness(config3, diff) {
  const protectedDocs = [...new Set(config3?.protected ?? DEFAULT_PROTECTED_DOCS)];
  const mappings = Object.entries(config3?.paths ?? {});
  const mapped = [...new Set(mappings.flatMap(([, docs]) => [...docs]))];
  const flagOnly = [...new Set(config3?.flagOnly ?? [])];
  const prompt = new Set(protectedDocs);
  const paths = diff?.filter((file) => !isPipelinePath(file)) ?? [];
  for (const [glob, docs] of mappings) {
    if (paths.some((file) => matchesDocsGlob(glob, file))) for (const doc of docs) prompt.add(doc);
  }
  return {
    protected: protectedDocs,
    flagOnly,
    admitted: [.../* @__PURE__ */ new Set([...protectedDocs, ...mapped])].filter((doc) => !flagOnly.includes(doc)),
    configured: [.../* @__PURE__ */ new Set([...protectedDocs, ...mapped, ...flagOnly])],
    promptEditable: [...prompt].filter((doc) => !flagOnly.includes(doc)),
    promptFlagged: [...prompt].filter((doc) => flagOnly.includes(doc)),
    unevaluatedMappedDocs: diff === null ? mapped.filter((doc) => !protectedDocs.includes(doc)) : []
  };
}
function invalidRoles(problem) {
  return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} in the main checkout has an invalid "roles" section: ${problem} Fix that key in the main checkout's .canon/config.json, then re-run.` };
}
function isAgentBackend(value) {
  return AGENT_BACKENDS.some((backend) => backend === value);
}
function parseRolesSection(raw) {
  let value;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} in the main checkout is not valid JSON, so its policy sections (including roles, codex, agy and code_review) cannot be read (${String(error)}). Fix the JSON, then re-run.` };
  }
  if (!isObject(value)) return invalidRoles(`the top level must be a JSON object; received ${JSON.stringify(value)}.`);
  if (!Object.hasOwn(value, "roles")) return { ok: true, section: null, unknownKeys: [] };
  if (!isObject(value.roles)) return invalidRoles(`"roles" must be a JSON object; received ${JSON.stringify(value.roles)}.`);
  const roles = value.roles;
  const allowed = AGENT_BACKENDS.join(", ");
  const section = {};
  for (const role of PRIMARY_AGENT_ROLES) {
    if (!Object.hasOwn(roles, role)) continue;
    const backend = roles[role];
    if (!isAgentBackend(backend)) {
      return invalidRoles(`roles.${role} must be one of ${allowed}; received ${JSON.stringify(backend)}.`);
    }
    section[role] = backend;
  }
  const parseBackendList = (key) => {
    if (!Object.hasOwn(roles, key)) return { ok: true, value: void 0 };
    const list = roles[key];
    if (!Array.isArray(list)) return { ok: false, error: invalidRoles(`roles.${key} must be an array of ${allowed}; received ${JSON.stringify(list)}.`) };
    const out = [];
    for (const [index, backend] of list.entries()) {
      if (!isAgentBackend(backend)) return { ok: false, error: invalidRoles(`roles.${key}[${index}] must be one of ${allowed}; received ${JSON.stringify(backend)}.`) };
      if (out.includes(backend)) return { ok: false, error: invalidRoles(`roles.${key} contains a duplicate; received ${JSON.stringify(list)}. Allowed values: ${allowed}, each at most once.`) };
      out.push(backend);
    }
    return { ok: true, value: out };
  };
  const cold = parseBackendList("cold_reviewers");
  if (!cold.ok) return cold.error;
  const spec = parseBackendList("spec_reviewers");
  if (!spec.ok) return spec.error;
  const unknownKeys = Object.keys(roles).filter((key) => key !== "cold_reviewers" && key !== "spec_reviewers" && !PRIMARY_AGENT_ROLES.some((role) => role === key)).map((key) => `roles.${key}`);
  return { ok: true, section: { ...section, ...cold.value ? { cold_reviewers: cold.value } : {}, ...spec.value ? { spec_reviewers: spec.value } : {} }, unknownKeys };
}
function loadRolesSection(root) {
  try {
    return parseRolesSection(fs8.readFileSync(path7.join(root, DOCS_FRESHNESS_CONFIG_PATH), "utf8"));
  } catch (error) {
    if (isObject(error) && error.code === "ENOENT") return { ok: true, section: null, unknownKeys: [] };
    return invalidRoles(`the file could not be read (${String(error)}).`);
  }
}

// src/orchestrator/policy.ts
var config2 = {
  claudeModelSpecReview: envModel("CLAUDE_MODEL_SPEC_REVIEW"),
  claudeModelImplement: envModel("CLAUDE_MODEL_IMPLEMENT"),
  claudeModelSpec: envModel("CLAUDE_MODEL_SPEC"),
  claudeModelPlan: envModel("CLAUDE_MODEL_PLAN"),
  claudeModelReview: envModel("CLAUDE_MODEL_REVIEW"),
  claudeModelReviewLarge: envModel("CLAUDE_MODEL_REVIEW_LARGE"),
  claudeModelQa: envModel("CLAUDE_MODEL_QA"),
  claudeModelLight: envModel("CLAUDE_MODEL_LIGHT"),
  claudeModelStrong: envModel("CLAUDE_MODEL_STRONG"),
  claudeModelLegacy: envModel("CLAUDE_MODEL"),
  codexModelMini: envModel("CODEX_MODEL_MINI") ?? envModel("CODEX_MODEL_DEFAULT"),
  codexModelFull: envModel("CODEX_MODEL_FULL") ?? envModel("CODEX_MODEL_DELICATE"),
  maxReviewLoops: parseMaxReviewLoops(process.env.MAX_REVIEW_LOOPS),
  claudeBudget: process.env.CLAUDE_BUDGET?.trim() || null
};
function policyConfig() {
  return {
    claudeModelSpecReview: config2.claudeModelSpecReview,
    claudeModelImplement: config2.claudeModelImplement,
    claudeModelSpec: config2.claudeModelSpec,
    claudeModelPlan: config2.claudeModelPlan,
    claudeModelReview: config2.claudeModelReview,
    claudeModelReviewLarge: config2.claudeModelReviewLarge,
    claudeModelQa: config2.claudeModelQa,
    claudeModelLight: config2.claudeModelLight,
    claudeModelStrong: config2.claudeModelStrong,
    claudeModelLegacy: config2.claudeModelLegacy,
    codexModelMini: config2.codexModelMini ?? "gpt-6-luna",
    codexModelFull: config2.codexModelFull ?? "gpt-6.2-sol",
    maxReviewLoops: config2.maxReviewLoops,
    claudeBudget: config2.claudeBudget
  };
}
var AGY_ENV = { light: "AGY_MODEL_LIGHT", strong: "AGY_MODEL_STRONG" };
function loadAgyConfig(root) {
  const loaded = loadAgySection(root);
  if (!loaded.ok) return loaded;
  const light = envModel(AGY_ENV.light);
  const strong = envModel(AGY_ENV.strong);
  for (const [key, family] of [[AGY_ENV.light, light], [AGY_ENV.strong, strong]]) {
    if (family != null && !isGeminiFamily(family)) {
      return { ok: false, message: `${key} must name a Gemini model family starting with "gemini-"; received ${JSON.stringify(family)}.` };
    }
  }
  return {
    ok: true,
    source: loaded.source,
    unknownKeys: loaded.unknownKeys,
    config: {
      ...policyConfig(),
      agyFamilyLight: light ?? loaded.section.models.light,
      agyFamilyStrong: strong ?? loaded.section.models.strong
    }
  };
}
var PROVIDER_SETTING_NAME = "CANON_PROVIDER";
function resolveProviderSetting() {
  const value = process.env[PROVIDER_SETTING_NAME];
  return value === void 0 || value === "" ? "mixed" : parseProvider(value);
}
function resolveTaskProvider(status) {
  try {
    return status.provider === void 0 ? "mixed" : parseProvider(status.provider);
  } catch (error) {
    throw new Error(`Task '${status.id}' status.json: ${error instanceof Error ? error.message : String(error)}`);
  }
}
function resolveProviderRoles(provider, root = REPO_ROOT) {
  const loaded = loadRolesSection(root);
  if (!loaded.ok) throw new Error(loaded.message);
  return { ...roleConfigFor(provider), ...loaded.section };
}
function resolveTaskRoles(status, root = REPO_ROOT) {
  return resolveProviderRoles(resolveTaskProvider(status), root);
}

// src/cli/commands/doctor.ts
import { execSync, spawnSync as spawnSync5 } from "child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "fs";
import { homedir } from "os";
import { dirname, join, relative, sep as pathSep } from "path";

// src/orchestrator/quality-log.ts
import fs9 from "fs";
import path8 from "path";

// src/orchestrator/markdown-table.ts
function splitTableLine(line) {
  const cells = [];
  let cell = "";
  let backslashes = 0;
  for (const char of line) {
    if (char === "\\") {
      backslashes += 1;
      continue;
    }
    if (char === "|") {
      if (backslashes % 2 === 1) {
        cell += "\\".repeat((backslashes - 1) / 2) + "|";
      } else {
        cell += "\\".repeat(backslashes / 2);
        cells.push(cell);
        cell = "";
      }
      backslashes = 0;
      continue;
    }
    if (backslashes > 0) {
      cell += "\\".repeat(backslashes);
      backslashes = 0;
    }
    cell += char;
  }
  if (backslashes > 0) cell += "\\".repeat(backslashes);
  cells.push(cell);
  return cells;
}
function normalizeCells(line) {
  const cells = splitTableLine(line.trim());
  const innerCells = cells.slice(
    (cells[0] ?? "").trim() === "" ? 1 : 0,
    (cells[cells.length - 1] ?? "").trim() === "" ? -1 : void 0
  );
  return innerCells.map((cell) => cell.trim());
}
function isSeparatorRow(cells) {
  return cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell.trim()));
}
function isSectionHeading(line, sectionHeading) {
  return line.trimEnd() === `## ${sectionHeading}`;
}
function isHeadingBoundary(line) {
  return /^#{1,2}\s/.test(line);
}
function computeCommentHiddenLines(lines) {
  const hidden = new Array(lines.length).fill(false);
  let inHtmlComment = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const opensComment = /<!--/.test(line);
    const closesComment = /-->/.test(line);
    const startsInComment = inHtmlComment;
    if (opensComment && !closesComment) inHtmlComment = true;
    else if (closesComment && !opensComment) inHtmlComment = false;
    else if (opensComment && closesComment) {
      inHtmlComment = false;
    }
    hidden[i] = startsInComment || opensComment && !closesComment;
  }
  return hidden;
}
function extractSectionBodies(markdown, pattern) {
  const lines = markdown.split("\n");
  const hidden = computeCommentHiddenLines(lines);
  const bodies = [];
  let activeStart = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (hidden[i]) continue;
    const isH2 = /^## /.test(line);
    const isH1 = /^# /.test(line);
    if (isH2 || isH1) {
      if (activeStart !== -1) {
        bodies.push(lines.slice(activeStart, i).join("\n"));
        activeStart = -1;
      }
      if (isH2 && pattern.test(line)) {
        activeStart = i + 1;
      }
    }
  }
  if (activeStart !== -1) bodies.push(lines.slice(activeStart).join("\n"));
  return bodies;
}
function parseTableH3(markdown, sectionHeading) {
  const lines = markdown.split("\n");
  const headingIndex = lines.findIndex((line) => line.trimEnd() === `### ${sectionHeading}`);
  if (headingIndex === -1) return [];
  let tableStart = -1;
  let sectionEnd = lines.length;
  for (let index = headingIndex + 1; index < lines.length; index += 1) {
    if (/^#{1,3}\s/.test(lines[index])) {
      sectionEnd = index;
      break;
    }
    if (tableStart === -1 && lines[index].trimStart().startsWith("|")) {
      tableStart = index;
    }
  }
  if (tableStart === -1 || tableStart >= sectionEnd) return [];
  const headerCells = normalizeCells(lines[tableStart]);
  if (headerCells.length === 0) return [];
  let rowStart = tableStart + 1;
  if (rowStart < sectionEnd) {
    const separatorCells = normalizeCells(lines[rowStart]);
    if (isSeparatorRow(separatorCells)) rowStart += 1;
  }
  const rows = [];
  for (let index = rowStart; index < sectionEnd; index += 1) {
    const line = lines[index];
    if (!line.trimStart().startsWith("|")) break;
    const cells = normalizeCells(line);
    if (isSeparatorRow(cells)) continue;
    const row = {};
    for (let cellIndex = 0; cellIndex < headerCells.length; cellIndex += 1) {
      row[headerCells[cellIndex]] = cells[cellIndex] ?? "";
    }
    rows.push(row);
  }
  return rows;
}
function parseRepeatedTablesH3(markdown, sectionHeadings) {
  const lines = markdown.split("\n");
  const { hidden } = visibleMarkdownLines(markdown);
  const wanted = new Map(sectionHeadings.map((heading) => [`### ${heading}`, heading]));
  const matches = lines.flatMap((line, index) => {
    const heading = wanted.get(line.trimEnd());
    return heading === void 0 ? [] : [{ heading, index }];
  });
  return matches.filter(({ index }, position) => position === 0 || !hidden[index]).flatMap(({ heading, index }, position) => {
    const section = lines.slice(index);
    const readable = position === 0 ? section : section.map((line, offset) => hidden[index + offset] ? "" : line);
    return parseTableH3(readable.join("\n"), heading);
  });
}
function listContentColumn(lines, index, indent) {
  if (indent === 0) return 0;
  for (let i = index - 1; i >= 0; i -= 1) {
    const line = lines[i];
    if (line.trim() === "") continue;
    const marker = /^( *)([-*+]|\d{1,9}[.)])( +)\S/.exec(line);
    if (marker) {
      const column = marker[1].length + marker[2].length + marker[3].length;
      if (column <= indent) return column;
    }
    if (line.length - line.trimStart().length < indent) return 0;
  }
  return 0;
}
function visibleMarkdownLines(markdown) {
  const hidden = [];
  let unclosed = null;
  let comment = false;
  let fence = null;
  const source = markdown.split("\n");
  const lines = source.map((line, index) => {
    if (fence) {
      hidden.push(true);
      const close = /^([ \t]*)(`{3,}|~{3,})\s*$/.exec(line);
      if (close && close[1].length <= fence.container + 3 && close[2][0] === fence.char && close[2].length >= fence.length) {
        fence = null;
        unclosed = null;
      }
      return line;
    }
    const opener = !comment && /^([ \t]{0,3})(`{3,}|~{3,})/.exec(line);
    if (opener && (opener[2][0] !== "`" || !line.slice(opener[0].length).includes("`"))) {
      fence = { char: opener[2][0], length: opener[2].length, container: listContentColumn(source, index, opener[1].length) };
      unclosed = { kind: "fence", line: index + 1 };
      hidden.push(true);
      return line;
    }
    let visible = "";
    let i = 0;
    while (i < line.length) {
      if (comment) {
        const close = line.indexOf("-->", i);
        if (close === -1) break;
        comment = false;
        unclosed = null;
        i = close + 3;
      } else if (line.startsWith("<!-->", i) || line.startsWith("<!--->", i)) {
        i += line[i + 4] === ">" ? 5 : 6;
      } else if (line.startsWith("<!--", i) && (/^ {0,3}$/.test(line.slice(0, i)) || line.indexOf("-->", i + 4) !== -1)) {
        comment = true;
        unclosed = { kind: "comment", line: index + 1 };
        i += 4;
      } else if (line[i] === "`") {
        const run = /^`+/.exec(line.slice(i))[0];
        const rest = line.slice(i + run.length);
        const close = [...rest.matchAll(/`+/g)].find((match) => match[0].length === run.length);
        const end = close ? i + run.length + close.index + run.length : i + run.length;
        visible += line.slice(i, end);
        i = end;
      } else {
        visible += line[i];
        i += 1;
      }
    }
    hidden.push(visible.trim() === "");
    return visible;
  });
  return { lines, hidden, unclosed };
}
function scanTableBlocks(lines, hidden, start, end) {
  const blocks = [];
  let i = start;
  while (i < end) {
    if (hidden[i] || !lines[i].trimStart().startsWith("|")) {
      i += 1;
      continue;
    }
    const header = { line: i + 1, cells: normalizeCells(lines[i]) };
    i += 1;
    if (header.cells.length === 0) continue;
    const hasSeparator = i < end && !hidden[i] && isSeparatorRow(normalizeCells(lines[i]));
    if (hasSeparator) i += 1;
    const rows = [];
    while (i < end && !hidden[i] && lines[i].trimStart().startsWith("|")) {
      const cells = normalizeCells(lines[i]);
      if (!isSeparatorRow(cells)) rows.push({ line: i + 1, cells });
      i += 1;
    }
    blocks.push({ header, hasSeparator, rows });
  }
  return blocks;
}
function scanSpecManifest(markdown) {
  const { lines, hidden, unclosed } = visibleMarkdownLines(markdown);
  const headings = [];
  lines.forEach((line, index) => {
    const match = !hidden[index] && /^(#{1,6})\s/.exec(line);
    if (match) headings.push({ index, line: index + 1, level: match[1].length, text: line.trimEnd(), sectionEnd: lines.length });
  });
  headings.forEach((heading, i) => {
    heading.sectionEnd = headings.slice(i + 1).find((next) => next.level <= Math.max(3, heading.level))?.index ?? lines.length;
  });
  const sections = [];
  headings.forEach((h2, i) => {
    if (h2.level !== 2 || !/^## (?:Design|Amendment)\b/.test(h2.text)) return;
    const end = headings.slice(i + 1).find((next) => next.level <= 2)?.index ?? lines.length;
    const affectedFiles = headings.filter((h) => h.index > h2.index && h.index < end && h.text === "### Affected Files").map((heading) => ({ heading, blocks: scanTableBlocks(lines, hidden, heading.index + 1, Math.min(end, heading.sectionEnd)) }));
    sections.push({ h2, kind: /^## Design\b/.test(h2.text) ? "design" : "amendment", affectedFiles });
  });
  return { lines, hidden, headings, sections, unclosed };
}
function parseTable(markdown, sectionHeading) {
  const lines = markdown.split("\n");
  const headingIndex = lines.findIndex((line) => isSectionHeading(line, sectionHeading));
  if (headingIndex === -1) return [];
  let tableStart = -1;
  let sectionEnd = lines.length;
  for (let index = headingIndex + 1; index < lines.length; index += 1) {
    if (isHeadingBoundary(lines[index])) {
      sectionEnd = index;
      break;
    }
    if (tableStart === -1 && lines[index].trimStart().startsWith("|")) {
      tableStart = index;
    }
  }
  if (tableStart === -1 || tableStart >= sectionEnd) return [];
  const headerCells = normalizeCells(lines[tableStart]);
  if (headerCells.length === 0) return [];
  let rowStart = tableStart + 1;
  if (rowStart < sectionEnd) {
    const separatorCells = normalizeCells(lines[rowStart]);
    if (isSeparatorRow(separatorCells)) rowStart += 1;
  }
  const rows = [];
  for (let index = rowStart; index < sectionEnd; index += 1) {
    const line = lines[index];
    if (!line.trimStart().startsWith("|")) break;
    const cells = normalizeCells(line);
    if (isSeparatorRow(cells)) continue;
    const row = {};
    for (let cellIndex = 0; cellIndex < headerCells.length; cellIndex += 1) {
      row[headerCells[cellIndex]] = cells[cellIndex] ?? "";
    }
    rows.push(row);
  }
  return rows;
}

// src/orchestrator/quality-log.ts
var CANON_LOG_HEADERS = [
  "Date",
  "Task",
  "Size",
  "Spec verdict",
  "Spec iter",
  "Review iter",
  "Dropped ACs",
  "Validation gaps",
  "Human reroute?",
  "Notes"
];
var DERIVED_HEADERS = /* @__PURE__ */ new Set(["Date", "Task", "Size", "Spec iter", "Review iter"]);
var JUDGMENT_HEADERS = /* @__PURE__ */ new Set([
  "Spec verdict",
  "Human reroute?",
  "Dropped ACs",
  "Validation gaps",
  "Notes"
]);
var EARLIEST_WINS_HEADERS = /* @__PURE__ */ new Set(["Spec verdict"]);
var STANDARD_QUALITY_LOG_SKELETON = [
  "# Task Quality Log",
  "",
  "## Log",
  "",
  "| Date | Task | Size | Spec verdict | Spec iter | Review iter | Dropped ACs | Validation gaps | Human reroute? | Notes |",
  "|---|---|---|---|---|---|---|---|---|---|",
  "",
  "## Periodic Reviews",
  ""
].join("\n");
var JUDGMENT_LABELS = {
  "spec verdict": "Spec verdict",
  "human reroute?": "Human reroute?",
  "dropped acs": "Dropped ACs",
  "validation gaps": "Validation gaps",
  "notes": "Notes"
};
function getQualityLogFile(activeCwd) {
  return process.env.CANON_QUALITY_LOG_FILE_OVERRIDE ? path8.resolve(process.env.CANON_QUALITY_LOG_FILE_OVERRIDE) : path8.join(activeCwd, "docs/task-quality-log.md");
}
function normalizeCellValue(value) {
  return value.replace(/\r\n|\n/g, " ");
}
function serializeQualityLogCell(value) {
  return normalizeCellValue(value).replace(/\\/g, "\\\\").replace(/\|/g, "\\|");
}
function splitTableRowCells(line) {
  const cells = [];
  let cell = "";
  let backslashes = 0;
  for (const char of line.trim()) {
    if (char === "\\") {
      backslashes += 1;
      continue;
    }
    if (char === "|") {
      if (backslashes % 2 === 1) {
        cell += "\\".repeat((backslashes - 1) / 2) + "|";
      } else {
        cell += "\\".repeat(backslashes / 2);
        cells.push(cell);
        cell = "";
      }
      backslashes = 0;
      continue;
    }
    if (backslashes > 0) {
      cell += "\\".repeat(Math.ceil(backslashes / 2));
      backslashes = 0;
    }
    cell += char;
  }
  if (backslashes > 0) cell += "\\".repeat(Math.ceil(backslashes / 2));
  cells.push(cell);
  const innerCells = cells.slice(
    (cells[0] ?? "").trim() === "" ? 1 : 0,
    (cells[cells.length - 1] ?? "").trim() === "" ? -1 : void 0
  );
  return innerCells.map((value) => value.trim());
}
function isSeparatorRow2(cells) {
  return cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell.trim()));
}
function locateLogTable(lines) {
  const headingIndex = lines.findIndex((line) => line.trimEnd() === "## Log");
  if (headingIndex === -1) return null;
  let headerIndex = -1;
  for (let index = headingIndex + 1; index < lines.length; index += 1) {
    if (/^#{1,2}\s/.test(lines[index])) return null;
    if (lines[index].trimStart().startsWith("|")) {
      headerIndex = index;
      break;
    }
  }
  if (headerIndex === -1) return null;
  const headerCells = splitTableRowCells(lines[headerIndex]);
  const uniqueHeaders = new Set(headerCells);
  if (uniqueHeaders.size !== headerCells.length || CANON_LOG_HEADERS.some((required) => !uniqueHeaders.has(required))) {
    return null;
  }
  let dataStart = headerIndex + 1;
  if (dataStart < lines.length && isSeparatorRow2(splitTableRowCells(lines[dataStart]))) {
    dataStart += 1;
  }
  let dataEnd = dataStart;
  while (dataEnd < lines.length && lines[dataEnd].trimStart().startsWith("|")) {
    dataEnd += 1;
  }
  return { headerCells, dataStart, dataEnd };
}
function rowFromCells(headerCells, cells) {
  const row = {};
  for (let index = 0; index < headerCells.length; index += 1) {
    row[headerCells[index]] = cells[index] ?? "";
  }
  return row;
}
function parseLogRows(lines, headerCells, dataStart, dataEnd) {
  const rows = [];
  for (let index = dataStart; index < dataEnd; index += 1) {
    const cells = splitTableRowCells(lines[index]);
    if (isSeparatorRow2(cells)) continue;
    rows.push({
      lineIndex: index,
      cells: rowFromCells(headerCells, cells)
    });
  }
  return rows;
}
function parseStrayRows(lines, headerCells) {
  const periodicIndex = lines.findIndex((line) => line.trimEnd() === "## Periodic Reviews");
  if (periodicIndex === -1) return [];
  const rows = [];
  for (let index = periodicIndex + 1; index < lines.length; index += 1) {
    if (!lines[index].trimStart().startsWith("|")) continue;
    const cells = splitTableRowCells(lines[index]);
    if (isSeparatorRow2(cells) || cells.length !== headerCells.length) continue;
    rows.push({
      lineIndex: index,
      cells: rowFromCells(headerCells, cells)
    });
  }
  return rows;
}
function reconcileHistory(existingRows, headerCells) {
  const sorted = [...existingRows].sort((left, right) => left.lineIndex - right.lineIndex);
  const reconciled = {};
  for (const header of headerCells) {
    if (DERIVED_HEADERS.has(header)) continue;
    if (EARLIEST_WINS_HEADERS.has(header)) {
      const earliest = sorted.map((row) => row.cells[header] ?? "").find((value) => value.trim() !== "");
      if (earliest !== void 0) reconciled[header] = earliest;
      continue;
    }
    for (const row of sorted) {
      const value = row.cells[header] ?? "";
      if (value.trim() !== "") reconciled[header] = value;
    }
  }
  return reconciled;
}
function buildFinalRow(headerCells, derived, reconciled, qaSupplied) {
  const row = {};
  for (const header of headerCells) {
    if (header === "Date") {
      row[header] = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    } else if (header === "Task") {
      row[header] = derived.taskId;
    } else if (header === "Size") {
      const size = derived.taskSize ?? "M";
      row[header] = derived.delicate ? `${size} delicate` : size;
    } else if (header === "Spec iter") {
      row[header] = String(derived.specIterTotal ?? 0);
    } else if (header === "Review iter") {
      row[header] = String(derived.reviewIterTotal ?? 0);
    } else if (JUDGMENT_HEADERS.has(header)) {
      const supplied = qaSupplied[header];
      row[header] = supplied?.trim() ? supplied : reconciled[header] ?? "";
    } else {
      row[header] = reconciled[header] ?? "";
    }
  }
  return row;
}
function renderRowLine(headerCells, row) {
  const cells = headerCells.map((header) => serializeQualityLogCell(row[header] ?? ""));
  return `| ${cells.join(" | ")} |`;
}
function writeFileAtomic(filePath, content) {
  const tempPath = `${filePath}.tmp`;
  try {
    fs9.writeFileSync(tempPath, content, "utf8");
    fs9.renameSync(tempPath, filePath);
  } finally {
    try {
      fs9.unlinkSync(tempPath);
    } catch {
    }
  }
}
function replaceTaskRow(lines, located, taskId, buildRow) {
  const logRows = parseLogRows(
    lines,
    located.headerCells,
    located.dataStart,
    located.dataEnd
  );
  const strayRows = parseStrayRows(lines, located.headerCells);
  const taskRows = [...logRows, ...strayRows].filter((row) => (row.cells.Task ?? "").trim() === taskId);
  const finalRow = buildRow(taskRows);
  const rendered = renderRowLine(located.headerCells, finalRow);
  const removeIndexes = new Set(taskRows.map((row) => row.lineIndex));
  const updatedLines = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (index === located.dataEnd) updatedLines.push(rendered);
    if (!removeIndexes.has(index)) updatedLines.push(lines[index]);
  }
  if (located.dataEnd >= lines.length) updatedLines.push(rendered);
  return updatedLines;
}
function upsertQualityLogRow(logFilePath, derived, qaSupplied) {
  try {
    let content;
    try {
      content = fs9.readFileSync(logFilePath, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") {
        content = STANDARD_QUALITY_LOG_SKELETON;
      } else {
        const message = error instanceof Error ? error.message : String(error);
        warn(`quality-log: could not read ${logFilePath}: ${message}`);
        return;
      }
    }
    const lines = content.split("\n");
    const located = locateLogTable(lines);
    if (!located) {
      warn(
        `quality-log: ${logFilePath} has no well-formed '## Log' table with all required columns \u2014 skipping row write for '${derived.taskId}'.`
      );
      return;
    }
    const updatedLines = replaceTaskRow(lines, located, derived.taskId, (taskRows) => buildFinalRow(located.headerCells, derived, reconcileHistory(taskRows, located.headerCells), qaSupplied));
    writeFileAtomic(logFilePath, updatedLines.join("\n"));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    warn(`quality-log: unexpected error writing row for '${derived.taskId}': ${message}`);
  }
}
function parseQualityLogJudgmentBlock(doneMdContent) {
  const bodies = extractSectionBodies(doneMdContent, /^## Quality Log\b/);
  if (bodies.length === 0) return {};
  const result = {};
  for (const line of bodies[bodies.length - 1].split("\n")) {
    const match = /^-\s*([^:]+):\s*(.*)$/.exec(line.trim());
    if (!match) continue;
    const key = JUDGMENT_LABELS[match[1].trim().toLowerCase()];
    const value = match[2].trim();
    if (key && value) result[key] = value;
  }
  return result;
}
function writeQualityLogForTask(taskId, _activeCwd, donePath, status) {
  try {
    let doneContent = "";
    try {
      doneContent = fs9.readFileSync(donePath, "utf8");
    } catch {
    }
    const target = process.env.CANON_QUALITY_LOG_FILE_OVERRIDE ? path8.resolve(process.env.CANON_QUALITY_LOG_FILE_OVERRIDE) : path8.join(path8.dirname(donePath), "quality-log.md");
    if (!process.env.CANON_QUALITY_LOG_FILE_OVERRIDE) fs9.mkdirSync(path8.dirname(target), { recursive: true });
    upsertQualityLogRow(
      target,
      {
        taskId,
        taskSize: status.task_size,
        delicate: status.delicate,
        specIterTotal: status.phases.spec_review?.iterations_total ?? 0,
        reviewIterTotal: status.phases.code_review?.iterations_total ?? 0
      },
      parseQualityLogJudgmentBlock(doneContent)
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    warn(`quality-log: failed to write row for '${taskId}': ${message}`);
  }
}

// src/orchestrator/run-context.ts
import path10 from "path";
import fs11 from "fs";

// src/orchestrator/detach.ts
import { spawn } from "child_process";
import fs10 from "fs";
import path9 from "path";
var PID_FILENAME = ".canon-pid";
var LOG_FILENAME = ".canon-run.log";
function readCanonPid(taskDir) {
  const file = path9.join(taskDir, PID_FILENAME);
  try {
    const raw = fs10.readFileSync(file, "utf8").trim();
    const pid = Number.parseInt(raw, 10);
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}
function removeCanonPid(taskDir) {
  try {
    fs10.unlinkSync(path9.join(taskDir, PID_FILENAME));
  } catch {
  }
}
function runLogPathFor(taskDir) {
  return path9.join(taskDir, LOG_FILENAME);
}

// src/orchestrator/run-context.ts
var EXIT_MARKER_TAIL_BYTES = 64 * 1024;
var EXIT_MARKER_RE = /■ orchestrator exit code=(\S+) \[reason=(.*)\] at (\S+)\s*$/;
function readLastExitMarker(taskDir) {
  let fd;
  try {
    fd = fs11.openSync(runLogPathFor(taskDir), "r");
    const { size } = fs11.fstatSync(fd);
    const length = Math.min(EXIT_MARKER_TAIL_BYTES, size);
    const buffer = Buffer.allocUnsafe(length);
    if (length > 0) fs11.readSync(fd, buffer, 0, length, size - length);
    const lines = buffer.toString("utf8").split(/\r?\n/);
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      const match = lines[index].match(EXIT_MARKER_RE);
      if (!match) continue;
      const timestampMs = Date.parse(match[3]);
      if (!Number.isFinite(timestampMs)) continue;
      return { code: match[1], reason: match[2], timestampMs };
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== void 0) fs11.closeSync(fd);
  }
}
function readNewestExitMarker(taskDirs) {
  let newest = null;
  for (const taskDir of new Set(taskDirs)) {
    const marker = readLastExitMarker(taskDir);
    if (marker && (newest == null || marker.timestampMs > newest.timestampMs)) newest = marker;
  }
  return newest;
}
function statusReadResult(taskId, statusFile, readImpl) {
  try {
    if (readImpl) {
      return { kind: "ok", file: statusFile, status: readImpl(statusFile) };
    }
    return { kind: "ok", file: statusFile, status: readStatusFromPath(statusFile, taskId) };
  } catch (error) {
    if (getErrnoCode(error) === "ENOENT") {
      return { kind: "missing", file: statusFile };
    }
    return {
      kind: "error",
      file: statusFile,
      reason: errorMessage(error)
    };
  }
}
function tolerantTaskDir(taskId) {
  if (isOrphanedWorktreeState(taskId)) return taskDirForRepoRoot(taskId);
  return path10.dirname(statusFileFor(taskId));
}
function runLogCandidateDirs(ctxTaskDir, taskId, primaryTaskId = taskId) {
  const candidates = [];
  const addRepoRoot = (id) => {
    try {
      candidates.push(taskDirForRepoRoot(id));
    } catch {
    }
  };
  const addResolved = (id) => {
    try {
      candidates.push(tolerantTaskDir(id));
    } catch {
    }
  };
  addRepoRoot(primaryTaskId);
  addResolved(primaryTaskId);
  candidates.push(ctxTaskDir);
  if (taskId !== primaryTaskId) {
    addRepoRoot(taskId);
    addResolved(taskId);
  }
  return [...new Set(candidates)];
}
function defaultProbeAlive(pid) {
  process.kill(pid, 0);
}
function getErrnoCode(error) {
  if (typeof error !== "object" || error === null) return void 0;
  const code = error.code;
  return typeof code === "string" ? code : void 0;
}
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}
function isStatusJson(value) {
  if (typeof value !== "object" || value === null) return false;
  const record = value;
  return typeof record.id === "string" && typeof record.phases === "object" && record.phases !== null;
}
function probePidAlive(pid, probeImpl = defaultProbeAlive) {
  try {
    probeImpl(pid);
    return true;
  } catch (error) {
    return getErrnoCode(error) === "EPERM";
  }
}
function gatherRunContext(taskId, deps = {}) {
  const taskDir = (deps.resolveTaskDirImpl ?? tolerantTaskDir)(taskId);
  const statusFile = path10.join(taskDir, "status.json");
  const heartbeatFile = path10.join(taskDir, ".heartbeat.json");
  const statusResult = statusReadResult(taskId, statusFile, deps.readStatusImpl);
  const heartbeatResult = (deps.readHeartbeatImpl ?? readHeartbeatStatus)(taskDir);
  const canonPid = (deps.readCanonPidImpl ?? readCanonPid)(taskDir);
  const probeImpl = deps.probeAliveImpl;
  const canonAlive = canonPid != null ? probePidAlive(canonPid, probeImpl) : false;
  const heartbeatPid = heartbeatResult.kind === "found" ? heartbeatResult.record.pid : null;
  const heartbeatAlive = heartbeatPid != null ? probePidAlive(heartbeatPid, probeImpl) : false;
  const ambiguousPid = canonPid != null && heartbeatPid != null && canonPid !== heartbeatPid && canonAlive && heartbeatAlive ? { canonPid, heartbeatPid } : null;
  const heartbeatDisagrees = canonPid != null && heartbeatPid != null && heartbeatPid !== canonPid;
  let resolvedPid = null;
  if (ambiguousPid != null) {
    resolvedPid = null;
  } else if (heartbeatDisagrees) {
    resolvedPid = heartbeatPid;
  } else if (canonAlive) {
    resolvedPid = canonPid;
  } else if (heartbeatAlive) {
    resolvedPid = heartbeatPid;
  } else if (canonPid != null) {
    resolvedPid = canonPid;
  } else if (heartbeatResult.kind === "found") {
    resolvedPid = heartbeatResult.record.pid;
  }
  const launchWindow = canonPid != null && canonAlive && heartbeatResult.kind === "missing";
  return {
    taskId,
    taskDir,
    statusFile,
    heartbeatFile,
    statusResult,
    heartbeatResult,
    canonPid,
    resolvedPid,
    ambiguousPid,
    launchWindow
  };
}

// src/lib/canon-block.ts
var CANON_START_LINE_RE = /^[ \t]*# canon:start[ \t]*(?:\r?\n|$)/gm;
var CANON_END_LINE_RE = /^[ \t]*# canon:end[ \t]*(?:\r?\n|$)/gm;
var CANON_RUNTIME_GITIGNORE_PATTERNS = [
  "tasks/**/.canon-pid",
  "tasks/**/.canon-run.log",
  "tasks/**/.heartbeat.json",
  "tasks/**/.pr-number",
  ".canon/worktrees/"
];
var CANON_GITIGNORE_BLOCK = [
  "# canon:start",
  "# This block is managed by canon. Edits are overwritten on `canon upgrade`.",
  ...CANON_RUNTIME_GITIGNORE_PATTERNS,
  "# canon:end"
].join("\n") + "\n";
function findCanonBlockRange(content) {
  CANON_START_LINE_RE.lastIndex = 0;
  const startMatch = CANON_START_LINE_RE.exec(content);
  if (!startMatch) return null;
  CANON_END_LINE_RE.lastIndex = startMatch.index + startMatch[0].length;
  const endMatch = CANON_END_LINE_RE.exec(content);
  if (!endMatch) return "malformed";
  return {
    startIndex: startMatch.index,
    endIndex: endMatch.index + endMatch[0].length
  };
}
function withSingleTrailingNewline(content) {
  return content.replace(/(?:\r?\n)*$/, "") + "\n";
}
function appendCanonBlock(content, block) {
  if (content.length === 0) return block;
  if (/(?:\r?\n){2}$/.test(content)) return content + block;
  if (/\r?\n$/.test(content)) return content + "\n" + block;
  return content + "\n\n" + block;
}
function upsertCanonBlock(content, block) {
  const normalizedBlock = withSingleTrailingNewline(block);
  const range = findCanonBlockRange(content);
  if (range === "malformed") return null;
  if (range === null) return appendCanonBlock(content, normalizedBlock);
  return content.slice(0, range.startIndex) + normalizedBlock + content.slice(range.endIndex);
}

// src/cli/deps.ts
import { spawnSync as spawnSync4 } from "child_process";
var INSTALL_HINTS = {
  claude: "npm install -g @anthropic-ai/claude-code",
  codex: "npm install -g @openai/codex",
  agy: "Install the Antigravity CLI (agy) from Google, then sign in once with an interactive `agy` session."
};
function hardDeps(roles) {
  return [
    { cmd: "git", installHint: "https://git-scm.com/downloads" },
    ...requiredAgentBackends(roles).map((cmd) => ({ cmd, installHint: INSTALL_HINTS[cmd] }))
  ];
}
var SOFT_DEPS = [
  { cmd: "gh", installHint: "brew install gh && gh auth login  (required for --pr / --ship)" }
];
function isAvailable(cmd) {
  const result = spawnSync4("which", [cmd], { stdio: "ignore" });
  return result.status === 0;
}
function checkDeps(available = isAvailable, provider, root = resolveProjectRoot()) {
  let resolved;
  try {
    resolved = resolveProviderRoles(provider ?? resolveProviderSetting(), root);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
  const missing = hardDeps(resolved).filter((d) => !available(d.cmd));
  if (missing.length > 0) {
    console.error("canon init requires the following tools to be installed:\n");
    for (const dep of missing) {
      console.error(`  \u2717 ${dep.cmd}
    ${dep.installHint}`);
    }
    console.error("");
    process.exit(1);
  }
  const softMissing = SOFT_DEPS.filter((d) => !available(d.cmd));
  for (const dep of softMissing) {
    console.warn(`  \u26A0  ${dep.cmd} not found \u2014 needed later: ${dep.installHint}`);
  }
}
function checkDepForFlag(flag) {
  const flagDeps = {
    "--pr": { cmd: "gh", installHint: "brew install gh && gh auth login" },
    "--push": { cmd: "gh", installHint: "brew install gh && gh auth login" },
    "--full-send": { cmd: "gh", installHint: "brew install gh && gh auth login" }
  };
  const dep = flagDeps[flag];
  if (dep && !isAvailable(dep.cmd)) {
    console.error(`${flag} requires the GitHub CLI:
  ${dep.installHint}`);
    process.exit(1);
  }
}

// src/cli/commands/doctor.ts
var DOCTOR_USAGE = "Usage: canon doctor\n\nVerify environment and canon setup.";
var DOCTOR_ARGS = { command: "doctor", usage: DOCTOR_USAGE, booleanFlags: [], valueFlags: [] };
var EXPECTED_TEMPLATES = [
  "spec.md",
  "plan.md",
  "handoff.md",
  "review.md",
  "done.md",
  "spec-review.md",
  "notes.md",
  "status.json",
  "pr-body.md"
];
var RECOMMENDED_ALLOW = [
  "Bash(git *)",
  "Bash(gh *)",
  "Bash(sed *)",
  "Bash(awk *)",
  "Bash(ls *)",
  "Bash(find *)",
  "Bash(fd *)",
  "Bash(cat *)",
  "Bash(head *)",
  "Bash(tail *)",
  "Bash(grep *)",
  "Bash(rg *)",
  "Bash(wc *)",
  "Bash(echo *)",
  "Bash(tr *)",
  "Bash(xargs *)",
  "Bash(tee *)",
  "Bash(jq *)",
  "Bash(npm run *)",
  // Both bare and `*`-suffixed forms are required: Claude Code's `Bash(npm
  // test *)` pattern matches `npm test --watch` etc. but does not match
  // bare `npm test` (no trailing space for the glob to consume). Bare and
  // flagged forms are both common — CI runs `npm test` bare and
  // `npm audit --omit=dev` flagged.
  "Bash(npm test)",
  "Bash(npm test *)",
  "Bash(npm audit)",
  "Bash(npm audit *)",
  "Bash(npm ci)",
  "Bash(npm ci *)",
  "Bash(npx canon *)",
  "Bash(npx tsc *)",
  "Bash(canon *)",
  "Bash(codex *)",
  "Skill(canon-init)",
  "Skill(canon-spec)",
  "Skill(canon-spec:*)",
  "Skill(canon-pipeline)",
  "Skill(canon-pipeline:*)",
  "Skill(canon-status)",
  "Skill(canon-status:*)",
  "Skill(canon-changelog)",
  "Skill(canon-changelog:*)",
  "Skill(canon-spec-review)",
  "Skill(canon-spec-review:*)",
  "Skill(canon-inline-review)",
  "Skill(canon-inline-review:*)",
  "Skill(canon-sweep)",
  "Skill(canon-sweep:*)",
  "Skill(canon-prune)",
  "Skill(canon-prune:*)"
];
var GUARD_HOOK_PATH = ".claude/hooks/canon-guard.mjs";
var GUARD_HOOK_TOOLS = ["Bash", "Edit", "Write", "MultiEdit"];
var RECOMMENDED_GUARD_HOOKS = {
  hooks: {
    PreToolUse: [{
      matcher: "Bash|Edit|Write|MultiEdit",
      hooks: [{
        type: "command",
        command: 'test -f "$CLAUDE_PROJECT_DIR/.claude/hooks/canon-guard.mjs" && node "$CLAUDE_PROJECT_DIR/.claude/hooks/canon-guard.mjs" || true',
        timeout: 10
      }]
    }]
  }
};
var CODEX_GUARD_HOOK_TOOLS = ["Bash"];
var RECOMMENDED_CODEX_GUARD_HOOKS = {
  hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: 'root=$(git rev-parse --show-toplevel 2>/dev/null); test -n "$root" && test -f "$root/.claude/hooks/canon-guard.mjs" && node "$root/.claude/hooks/canon-guard.mjs" || true', timeout: 10 }] }] }
};
var AGY_GUARD_HOOK_TOOLS = ["run_command", "write_file", "edit_file"];
var RECOMMENDED_AGY_GUARD_HOOKS = {
  "canon-guard": { PreToolUse: [{ matcher: "run_command|write_file|edit_file", hooks: [{ type: "command", command: "test -f ../.claude/hooks/canon-guard.mjs && node ../.claude/hooks/canon-guard.mjs || true", timeout: 10 }] }] }
};
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function matcherCovers(matcher, tool) {
  if (typeof matcher !== "string") return true;
  const trimmed = matcher.trim();
  if (trimmed === "" || trimmed === "*" || trimmed === ".*") return true;
  const names = trimmed.replace(/[\^$()]/g, "").split("|").map((name) => name.trim());
  if (names.includes(tool)) return true;
  try {
    return new RegExp(`^(?:${trimmed})$`).test(tool);
  } catch {
    return false;
  }
}
function guardedTools(preToolUse, targets) {
  const entries = Array.isArray(preToolUse) ? preToolUse : preToolUse === void 0 ? [] : [preToolUse];
  const tools = /* @__PURE__ */ new Set();
  for (const entry of entries) {
    if (!isRecord(entry)) continue;
    const innerHooks = Array.isArray(entry.hooks) ? entry.hooks : [];
    if (!innerHooks.some((hook) => isRecord(hook) && typeof hook.command === "string" && hook.command.includes("canon-guard.mjs"))) continue;
    for (const tool of targets) if (matcherCovers(entry.matcher, tool)) tools.add(tool);
  }
  return tools;
}
function readHookConfig(filePath) {
  let raw;
  try {
    raw = readFileSync(filePath, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") return { status: "missing" };
    return { status: "unreadable", message: error instanceof Error ? error.message : String(error) };
  }
  try {
    return { status: "ok", value: JSON.parse(raw) };
  } catch {
    return { status: "invalid" };
  }
}
function guardScriptPresent(cwd) {
  try {
    return statSync(join(cwd, GUARD_HOOK_PATH)).isFile();
  } catch {
    return false;
  }
}
function readGuardHookTools(settingsPath) {
  const config3 = readHookConfig(settingsPath);
  if (config3.status !== "ok" || !isRecord(config3.value) || !isRecord(config3.value.hooks)) return /* @__PURE__ */ new Set();
  return guardedTools(config3.value.hooks.PreToolUse, GUARD_HOOK_TOOLS);
}
function guardHookRegistration(cwd) {
  const tools = /* @__PURE__ */ new Set();
  for (const settingsPath of [join(cwd, ".claude", "settings.json"), join(cwd, ".claude", "settings.local.json")]) {
    readGuardHookTools(settingsPath).forEach((tool) => tools.add(tool));
  }
  if (GUARD_HOOK_TOOLS.every((tool) => tools.has(tool))) return "full";
  return tools.size > 0 ? "partial" : "none";
}
function checkGuardHook(cwd) {
  const scriptPresent = guardScriptPresent(cwd);
  const registration = guardHookRegistration(cwd);
  if (scriptPresent && registration === "full") return { label: GUARD_HOOK_PATH, status: "pass", detail: "registered for Bash, Edit, Write and MultiEdit" };
  const missingTools = GUARD_HOOK_TOOLS.filter((tool) => !readGuardHookToolsFromProject(cwd).has(tool));
  const problems = [];
  if (!scriptPresent) problems.push("script missing \u2014 run `canon upgrade` to restore it");
  if (registration === "none") problems.push("not registered in `.claude/settings.json` or `.claude/settings.local.json`");
  if (registration === "partial") problems.push(`registered, but its matcher misses ${missingTools.join(", ")} \u2014 use matcher Bash|Edit|Write|MultiEdit`);
  return { label: GUARD_HOOK_PATH, status: "warn", detail: `${problems.join("; ")} \u2014 merge this snippet into your Claude Code settings (see the canon-ai README "Guard hooks"):
${JSON.stringify(RECOMMENDED_GUARD_HOOKS, null, 2)}` };
}
function readGuardHookToolsFromProject(cwd) {
  const tools = /* @__PURE__ */ new Set();
  for (const settingsPath of [join(cwd, ".claude", "settings.json"), join(cwd, ".claude", "settings.local.json")]) readGuardHookTools(settingsPath).forEach((tool) => tools.add(tool));
  return tools;
}
function checkCodexGuardHook(cwd) {
  const config3 = readHookConfig(join(cwd, ".codex", "hooks.json"));
  const tools = config3.status === "ok" && isRecord(config3.value) && isRecord(config3.value.hooks) ? guardedTools(config3.value.hooks.PreToolUse, CODEX_GUARD_HOOK_TOOLS) : /* @__PURE__ */ new Set();
  const problems = [];
  if (!guardScriptPresent(cwd)) problems.push("script missing \u2014 run `canon upgrade` to restore it");
  if (config3.status === "unreadable") problems.push(`could not read \`.codex/hooks.json\` (${config3.message})`);
  else if (config3.status === "invalid") problems.push("`.codex/hooks.json` is not valid JSON; fix the file first");
  else if (!tools.has("Bash")) problems.push("canon-guard.mjs is not registered for Bash in `.codex/hooks.json`");
  if (problems.length === 0) return { label: ".codex/hooks.json", status: "pass", detail: "registered for Bash (apply_patch is not covered)" };
  return { label: ".codex/hooks.json", status: "warn", detail: `${problems.join("; ")} \u2014 merge this snippet into .codex/hooks.json, then approve the hook with /hooks in Codex CLI (inline hooks in .codex/config.toml are not checked; see the canon-ai README Guard hooks):
${JSON.stringify(RECOMMENDED_CODEX_GUARD_HOOKS, null, 2)}` };
}
function checkAgyGuardHook(cwd) {
  const config3 = readHookConfig(join(cwd, ".agents", "hooks.json"));
  const tools = /* @__PURE__ */ new Set();
  if (config3.status === "ok" && isRecord(config3.value)) {
    for (const entry of Object.values(config3.value)) {
      if (!isRecord(entry) || entry.enabled === false) continue;
      guardedTools(entry.PreToolUse, AGY_GUARD_HOOK_TOOLS).forEach((tool) => tools.add(tool));
    }
  }
  const missing = AGY_GUARD_HOOK_TOOLS.filter((tool) => !tools.has(tool));
  const problems = [];
  if (!guardScriptPresent(cwd)) problems.push("script missing \u2014 run `canon upgrade` to restore it");
  if (config3.status === "unreadable") problems.push(`could not read \`.agents/hooks.json\` (${config3.message})`);
  else if (config3.status === "invalid") problems.push("`.agents/hooks.json` is not valid JSON");
  else if (missing.length === AGY_GUARD_HOOK_TOOLS.length) problems.push(`not registered in \`.agents/hooks.json\` for ${missing.join(", ")}`);
  else if (missing.length > 0) problems.push(`registered, but misses ${missing.join(", ")}`);
  if (problems.length === 0) return { label: ".agents/hooks.json", status: "pass", detail: "registered for run_command, write_file and edit_file (write_file/edit_file hook payload not yet verified live)" };
  return { label: ".agents/hooks.json", status: "warn", detail: `${problems.join("; ")} \u2014 merge this snippet into \`.agents/hooks.json\` (see the canon-ai README "Guard hooks"):
${JSON.stringify(RECOMMENDED_AGY_GUARD_HOOKS, null, 2)}` };
}
var RECOMMENDED_NUDGE = [
  "This project uses canon, a spec-first multi-agent pipeline.",
  "Route new features / fixes / refactors through the canon skills.",
  "Start with `/canon-spec` rather than implementing directly."
].join("\n");
var MIN_CLAUDE_VERSION = { major: 2, minor: 1, patch: 72 };
function parseClaudeVersion(raw) {
  const match = raw.trim().match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return {
    major: parseInt(match[1], 10),
    minor: parseInt(match[2], 10),
    patch: parseInt(match[3], 10)
  };
}
function checkPlatform() {
  const isWindows = process.platform === "win32";
  if (!isWindows) return { label: "platform", status: "pass" };
  const isWSL = existsSync("/proc/version") && readFileSync("/proc/version", "utf8").toLowerCase().includes("microsoft");
  if (isWSL) return { label: "platform (WSL)", status: "pass" };
  return {
    label: "platform",
    status: "warn",
    detail: "Windows without WSL \u2014 canon is untested here; use WSL for best results"
  };
}
var SUPPORTED_NODE_MAJORS = [24, 26];
var NODE_BUILD_FLOOR = 24;
function checkNodeVersion(version = process.version) {
  const match = version.match(/^v(\d+)/);
  const major = match ? parseInt(match[1], 10) : 0;
  const label = `node ${version}`;
  if (major < NODE_BUILD_FLOOR) {
    return {
      label,
      status: "fail",
      detail: "node 24+ required \u2014 https://nodejs.org"
    };
  }
  if (SUPPORTED_NODE_MAJORS.includes(major)) return { label, status: "pass" };
  return {
    label,
    status: "warn",
    detail: `untested Node major; canon supports ${SUPPORTED_NODE_MAJORS.join(" and ")} \u2014 https://nodejs.org`
  };
}
function checkBinary(cmd, required, hint) {
  if (isAvailable(cmd)) return { label: cmd, status: "pass" };
  return {
    label: cmd,
    status: required ? "fail" : "warn",
    detail: hint
  };
}
var defaultClaudeVersionRunner = () => execSync("claude --version", { encoding: "utf8" });
function checkClaudeVersion(runner = defaultClaudeVersionRunner) {
  let raw;
  try {
    raw = runner();
  } catch {
    return {
      label: "claude (version unreadable)",
      status: "warn",
      detail: "Could not read `claude --version` output \u2014 verify your Claude Code install"
    };
  }
  const parsed = parseClaudeVersion(raw);
  if (!parsed) {
    const preview = raw.trim() || "<empty>";
    return {
      label: `claude (unparseable: ${preview.slice(0, 32)})`,
      status: "warn",
      detail: "Could not parse `claude --version` output \u2014 verify your Claude Code install"
    };
  }
  const label = `claude ${parsed.major}.${parsed.minor}.${parsed.patch}`;
  const tooOld = parsed.major < MIN_CLAUDE_VERSION.major || parsed.major === MIN_CLAUDE_VERSION.major && parsed.minor < MIN_CLAUDE_VERSION.minor || parsed.major === MIN_CLAUDE_VERSION.major && parsed.minor === MIN_CLAUDE_VERSION.minor && parsed.patch < MIN_CLAUDE_VERSION.patch;
  if (tooOld) {
    return {
      label,
      status: "fail",
      detail: "Claude Code 2.1.72+ required \u2014 npm install -g @anthropic-ai/claude-code"
    };
  }
  return { label, status: "pass" };
}
function checkCanonDiscoveryNudge(cwd) {
  const label = "canon discovery nudge";
  const read = (file) => existsSync(join(cwd, file)) ? readFileSync(join(cwd, file), "utf8") : null;
  const agents = read("AGENTS.md");
  const claude = read("CLAUDE.md");
  const mentions = (content) => content !== null && /canon/i.test(content);
  const nudge = (file) => ({ label, status: "warn", detail: `add this to ${file}:
${RECOMMENDED_NUDGE}` });
  if (agents === null && claude === null) return { label, status: "warn", detail: `no AGENTS.md or CLAUDE.md found \u2014 run your coding agent's built-in \`/init\` (for example in Claude Code or Codex) to generate a high-level project overview, then add this to it:
${RECOMMENDED_NUDGE}` };
  if (claude === null) return mentions(agents) ? { label, status: "pass" } : nudge("AGENTS.md");
  if (agents === null) return mentions(claude) ? { label, status: "pass" } : nudge("CLAUDE.md");
  if (/^\s*@AGENTS\.md\s*$/m.test(claude)) return mentions(agents) || mentions(claude) ? { label, status: "pass" } : nudge("AGENTS.md");
  if (mentions(claude)) return { label, status: "pass" };
  return { label, status: "warn", detail: `CLAUDE.md does not import AGENTS.md, so Claude Code never loads it \u2014 add this to CLAUDE.md, or add \`@AGENTS.md\` as its first line, keep any Claude-specific content below it, and put the nudge in AGENTS.md:
${RECOMMENDED_NUDGE}` };
}
function checkCodexMdDeprecated(cwd) {
  if (!existsSync(join(cwd, "CODEX.md"))) return null;
  return {
    label: "CODEX.md",
    status: "warn",
    detail: "deprecated \u2014 no tool reads this file; it is safe to delete"
  };
}
function checkTemplates(cwd) {
  const dir = join(cwd, ".canon", "templates");
  if (!existsSync(dir)) {
    return { label: ".canon/templates/", status: "fail", detail: "missing \u2014 run `canon init`" };
  }
  const missing = EXPECTED_TEMPLATES.filter((f) => !existsSync(join(dir, f)));
  if (missing.length > 0) {
    return {
      label: ".canon/templates/",
      status: "warn",
      detail: `missing: ${missing.join(", ")}`
    };
  }
  return { label: ".canon/templates/", status: "pass" };
}
function checkCanonVersion(cwd) {
  const versionPath = join(cwd, ".canon", "version");
  const installedVersion = "3.28.0";
  if (!existsSync(versionPath)) {
    return { label: ".canon/version", status: "warn", detail: "missing \u2014 run `canon upgrade`" };
  }
  const vendoredVersion = readFileSync(versionPath, "utf8").trim();
  if (vendoredVersion !== installedVersion) {
    return {
      label: ".canon/version",
      status: "warn",
      detail: `vendored ${vendoredVersion} \u2260 installed ${installedVersion} \u2014 run \`canon upgrade\``
    };
  }
  return { label: `.canon/version (${vendoredVersion})`, status: "pass" };
}
function checkSkills(cwd, checkClaudeMirror = true) {
  const skillNames = ["canon-init", "canon-spec", "canon-pipeline", "canon-status", "canon-changelog", "canon-spec-review", "canon-inline-review", "canon-sweep", "canon-prune"];
  const initSkill = join(cwd, ".agents", "skills", "canon-init", "SKILL.md");
  if (!existsSync(initSkill)) return { label: ".agents/skills/", status: "warn", detail: "canon-init skill missing \u2014 run `canon init` or `canon upgrade`" };
  const problems = [];
  const missing = skillNames.slice(1).filter((name) => !existsSync(join(cwd, ".agents", "skills", name, "SKILL.md")));
  if (missing.length) problems.push(`operational skills missing: ${missing.join(", ")} \u2014 run \`canon upgrade\``);
  if (checkClaudeMirror) {
    const missingMirrors = skillNames.filter((name) => !existsSync(join(cwd, ".claude", "skills", name, "SKILL.md")));
    if (missingMirrors.length) problems.push(`.claude/skills/ mirrors missing: ${missingMirrors.join(", ")} \u2014 run \`canon upgrade\``);
  }
  return problems.length ? { label: ".agents/skills/", status: "warn", detail: problems.join("; ") } : { label: ".agents/skills/", status: "pass" };
}
function shouldCheckClaudeConfig(cwd, requiredAgents) {
  return requiredAgents.has("claude") || existsSync(join(cwd, ".claude", "settings.json")) || existsSync(join(cwd, ".claude", "settings.local.json"));
}
function checkQualityLog(cwd) {
  const label = "docs/task-quality-log.md";
  const logPath = getQualityLogFile(cwd);
  let content;
  try {
    content = readFileSync(logPath, "utf8");
  } catch (error) {
    const err = error;
    if (err.code === "ENOENT") {
      if (!existsSync(dirname(logPath))) {
        return {
          label,
          status: "warn",
          detail: `parent directory of ${logPath} does not exist \u2014 a missing docs directory usually means the scaffold is incomplete (re-run \`canon init\`); \`canon run --ship\` will create it when folding a task's quality-log fragment`
        };
      }
      return {
        label,
        status: "pass",
        detail: "not present \u2014 created when `canon run --ship` folds a task's quality-log fragment"
      };
    }
    const message = error instanceof Error ? error.message : String(error);
    return { label, status: "warn", detail: `could not read ${logPath}: ${message}` };
  }
  if (locateLogTable(content.split("\n")) !== null) {
    return { label, status: "pass" };
  }
  const relativePath = relative(cwd, logPath) || logPath;
  return {
    label,
    status: "warn",
    detail: `${relativePath} has no well-formed '## Log' table \u2014 every header cell must be unique, and the header must include all of: ${CANON_LOG_HEADERS.join(", ")}`
  };
}
function parseCodexProjectTrust(tomlContent) {
  const result = /* @__PURE__ */ new Map();
  const lines = tomlContent.split("\n");
  let currentProject = null;
  for (const line of lines) {
    const trimmed = line.trim();
    const header = trimmed.match(/^\[projects\."(.+)"\]\s*(?:#.*)?$/);
    if (header) {
      currentProject = header[1];
      continue;
    }
    if (trimmed.startsWith("[")) {
      currentProject = null;
      continue;
    }
    if (currentProject) {
      const trust = trimmed.match(/^trust_level\s*=\s*(?:"([^"]+)"|'([^']+)')\s*(?:#.*)?$/);
      if (trust) {
        result.set(currentProject, trust[1] ?? trust[2]);
      }
    }
  }
  return result;
}
function parseCodexSandboxNetworkAccess(tomlContent) {
  let inSandboxWorkspaceWrite = false;
  let seenHeader = false;
  let multiline = null;
  for (const line of tomlContent.split("\n")) {
    if (multiline) {
      if (findTomlMultilineClose(line, 0, multiline) < 0) continue;
      multiline = null;
      continue;
    }
    const trimmed = line.trim();
    if (trimmed.startsWith("[")) {
      seenHeader = true;
      inSandboxWorkspaceWrite = /^\[sandbox_workspace_write\]\s*(?:#.*)?$/.test(trimmed);
      continue;
    }
    if (!seenHeader && /^sandbox_workspace_write\.network_access\s*=\s*true\s*(?:#.*)?$/.test(trimmed)) return true;
    if (inSandboxWorkspaceWrite && /^network_access\s*=\s*true\s*(?:#.*)?$/.test(trimmed)) return true;
    multiline = findTomlMultilineOpening(line);
  }
  return false;
}
function findTomlMultilineClose(line, start, delimiter) {
  for (let index = start; index <= line.length - delimiter.length; index++) {
    if (delimiter === '"""' && line[index] === "\\") {
      index++;
      continue;
    }
    if (line.startsWith(delimiter, index)) return index;
  }
  return -1;
}
function findTomlMultilineOpening(line) {
  for (let index = 0; index < line.length; ) {
    if (line[index] === "#") return null;
    const delimiter = line.startsWith("'''", index) ? "'''" : line.startsWith('"""', index) ? '"""' : null;
    if (delimiter) {
      const close = findTomlMultilineClose(line, index + delimiter.length, delimiter);
      if (close < 0) return delimiter;
      index = close + delimiter.length;
      continue;
    }
    const quote = line[index];
    if (quote === '"' || quote === "'") {
      index++;
      while (index < line.length && line[index] !== quote) {
        if (quote === '"' && line[index] === "\\") index++;
        index++;
      }
      if (index < line.length) index++;
      continue;
    }
    index++;
  }
  return null;
}
function codexConfigPath(env = process.env, home = homedir()) {
  return env.CODEX_HOME ? join(env.CODEX_HOME, "config.toml") : join(home, ".codex", "config.toml");
}
function checkCodexSandboxNetwork(platform = process.platform, configPath = codexConfigPath()) {
  if (platform !== "linux") return null;
  const label = "codex sandbox network (Linux)";
  let enabled = false;
  try {
    enabled = parseCodexSandboxNetworkAccess(readFileSync(configPath, "utf8"));
  } catch {
  }
  if (enabled) return { label, status: "pass", detail: `network_access = true in ${configPath}` };
  return {
    label,
    status: "warn",
    detail: `In canon's headless Codex runs on Linux, Node subprocesses' piped output and Unix sockets (such as the tsx CLI's IPC pipe) fail with EPERM, so validation that spawns them can fail inside implement. Fix: set network_access = true under [sandbox_workspace_write] in ${configPath}. That setting also enables network access for those runs.`
  };
}
function safeRealpathOrSelf(target) {
  try {
    return realpathSync(target);
  } catch {
    return target;
  }
}
function checkCodexProjectTrust(cwd, configPath = codexConfigPath()) {
  const label = "codex project trust";
  if (!existsSync(configPath)) {
    return {
      label,
      status: "warn",
      detail: `${configPath} not found \u2014 run \`codex\` once interactively to initialize, or add a [projects."<path>"] entry manually before \`canon run\``
    };
  }
  let trustMap;
  try {
    const content = readFileSync(configPath, "utf8");
    trustMap = parseCodexProjectTrust(content);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { label, status: "warn", detail: `failed to read ${configPath}: ${message}` };
  }
  let workspaceRoot = cwd;
  try {
    const out = execSync("git rev-parse --show-toplevel", { cwd, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    if (out) workspaceRoot = out;
  } catch {
  }
  const canonicalWorkspace = safeRealpathOrSelf(workspaceRoot);
  for (const [project, level] of trustMap) {
    const canonicalProject = safeRealpathOrSelf(project);
    if (canonicalProject === canonicalWorkspace) {
      if (level === "trusted") {
        return { label, status: "pass", detail: `${workspaceRoot} is trusted` };
      }
      return {
        label,
        status: "warn",
        detail: `${workspaceRoot} has an explicit trust_level = "${level}" in ${configPath}. Change it to "trusted" or remove the block:
        [projects."${workspaceRoot}"]
        trust_level = "trusted"`
      };
    }
  }
  const ancestors = [];
  for (const [project, level] of trustMap) {
    const canonicalProject = safeRealpathOrSelf(project);
    const prefix = canonicalProject.endsWith(pathSep) ? canonicalProject : `${canonicalProject}${pathSep}`;
    if (canonicalWorkspace.startsWith(prefix)) {
      ancestors.push({ project, level, depth: canonicalProject.length });
    }
  }
  if (ancestors.length > 0) {
    ancestors.sort((a, b) => b.depth - a.depth);
    const nearest = ancestors[0];
    if (nearest.level === "trusted") {
      return {
        label,
        status: "pass",
        detail: `inherited from trusted parent ${nearest.project}`
      };
    }
    return {
      label,
      status: "warn",
      detail: `nearest ancestor ${nearest.project} has trust_level = "${nearest.level}" \u2014 codex exec will fail. Add an explicit trusted entry for this workspace:
        [projects."${workspaceRoot}"]
        trust_level = "trusted"`
    };
  }
  return {
    label,
    status: "warn",
    detail: `${workspaceRoot} is not in ${configPath} \u2014 codex exec will fail hard on first invocation. Add this block to fix:
        [projects."${workspaceRoot}"]
        trust_level = "trusted"`
  };
}
function readAllowFromSettings(path18) {
  if (!existsSync(path18)) return { allow: /* @__PURE__ */ new Set(), status: "missing" };
  try {
    const parsed = JSON.parse(readFileSync(path18, "utf8"));
    const raw = parsed?.permissions?.allow;
    const allow = new Set(
      Array.isArray(raw) ? raw.filter((x) => typeof x === "string") : []
    );
    return { allow, status: "ok" };
  } catch {
    return { allow: /* @__PURE__ */ new Set(), status: "invalid" };
  }
}
function checkRecommendedPermissions(cwd) {
  const label = ".claude/settings.json";
  const committed = readAllowFromSettings(join(cwd, ".claude", "settings.json"));
  const local = readAllowFromSettings(join(cwd, ".claude", "settings.local.json"));
  if (committed.status === "invalid") {
    return { label, status: "warn", detail: "present but not valid JSON \u2014 review manually" };
  }
  if (local.status === "invalid") {
    return {
      label: ".claude/settings.local.json",
      status: "warn",
      detail: "present but not valid JSON \u2014 review manually"
    };
  }
  if (committed.status === "missing" && local.status === "missing") {
    return {
      label,
      status: "warn",
      detail: 'not present \u2014 see the canon-ai README "Skip the permission prompts" for the recommended allowlist, or rerun `/canon-init`'
    };
  }
  const allow = /* @__PURE__ */ new Set([...committed.allow, ...local.allow]);
  const missing = RECOMMENDED_ALLOW.filter((p) => !allow.has(p));
  if (missing.length === 0) {
    return { label, status: "pass", detail: "recommended canon perms present" };
  }
  if (missing.length === RECOMMENDED_ALLOW.length) {
    return {
      label,
      status: "warn",
      detail: 'no recommended canon perms allowlisted \u2014 see the canon-ai README "Skip the permission prompts"'
    };
  }
  const preview = missing.slice(0, 3).join(", ");
  const more = missing.length > 3 ? ` (+${missing.length - 3} more)` : "";
  return {
    label,
    status: "warn",
    detail: `missing ${missing.length} recommended perm(s): ${preview}${more} \u2014 see the canon-ai README`
  };
}
function checkLocalSettingsGitignored(cwd) {
  const settingsPath = join(cwd, ".claude", "settings.local.json");
  const gitignorePath = join(cwd, ".gitignore");
  if (!existsSync(settingsPath)) return { label: ".claude/settings.local.json", status: "pass", detail: "not present" };
  if (!existsSync(gitignorePath)) {
    return {
      label: ".claude/settings.local.json",
      status: "warn",
      detail: "present but no .gitignore found \u2014 add it to .gitignore to avoid leaking local settings"
    };
  }
  const gitignore = readFileSync(gitignorePath, "utf8");
  const isIgnored = gitignore.split("\n").some((line) => {
    const trimmed = line.trim();
    return trimmed === ".claude/settings.local.json" || trimmed === "settings.local.json" || trimmed === ".claude/";
  });
  if (isIgnored) return { label: ".claude/settings.local.json", status: "pass", detail: "gitignored" };
  return {
    label: ".claude/settings.local.json",
    status: "warn",
    detail: "present but not in .gitignore \u2014 add `.claude/settings.local.json` to avoid leaking local settings"
  };
}
function checkRuntimeFilesGitignored(cwd) {
  const label = "runtime files .gitignored";
  const gitignorePath = join(cwd, ".gitignore");
  if (!existsSync(gitignorePath)) {
    return {
      label,
      status: "warn",
      detail: "no .gitignore found \u2014 run `canon upgrade` to add the canon runtime block"
    };
  }
  const lines = readFileSync(gitignorePath, "utf8").split("\n").map((line) => line.trim());
  const missing = CANON_RUNTIME_GITIGNORE_PATTERNS.filter((pattern) => !lines.includes(pattern));
  if (missing.length === 0) {
    return { label, status: "pass", detail: "all runtime patterns present" };
  }
  return {
    label,
    status: "warn",
    detail: `missing runtime pattern(s): ${missing.join(", ")} \u2014 run \`canon upgrade\` to add them`
  };
}
function formatAge(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1e3));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remSec = seconds % 60;
  if (minutes < 60) return remSec > 0 ? `${minutes}m ${remSec}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remMin = minutes % 60;
  return remMin > 0 ? `${hours}h ${remMin}m` : `${hours}h`;
}
function checkActiveOrchestrators(cwd, now = Date.now()) {
  const tasksDirPath = tasksDir(cwd);
  if (!existsSync(tasksDirPath)) return [];
  const checks = [];
  let entries;
  try {
    entries = readdirSync(tasksDirPath).sort();
  } catch {
    return [];
  }
  for (const id of entries) {
    if (!isTaskEntry(tasksDirPath, id)) continue;
    const ctx = gatherRunContext(id);
    const status = ctx.statusResult.kind === "ok" && isStatusJson(ctx.statusResult.status) ? ctx.statusResult.status : null;
    if (status == null) continue;
    const phases = status.phases ?? {};
    const hasInProgressPhase = Object.values(phases).some(
      (entry) => entry?.status === "in_progress"
    );
    if (!hasInProgressPhase) continue;
    const record = ctx.heartbeatResult.kind === "found" ? ctx.heartbeatResult.record : null;
    const label = `orchestrator ${id}`;
    if (isHeartbeatStale(record, now)) {
      const detail = record === null ? `status.json shows in_progress but no .heartbeat.json \u2014 orchestrator was killed or never wrote one. Run \`canon run ${id}\` to resume.` : `status.json shows in_progress but last heartbeat was ${formatAge(now - record.last_update_ms)} ago (>${HEARTBEAT_STALE_AFTER_MS / 1e3}s) \u2014 orchestrator likely killed. Run \`canon run ${id}\` to resume.`;
      checks.push({ label, status: "warn", detail });
    } else if (record) {
      checks.push({
        label,
        status: "pass",
        detail: `alive (pid ${record.pid}, heartbeat ${formatAge(now - record.last_update_ms)} ago)`
      });
    }
  }
  return checks;
}
function printSection(title) {
  console.log(`
${title}`);
  console.log("\u2500".repeat(title.length));
}
function printCheck(c) {
  const icon = c.status === "pass" ? "\u2713" : c.status === "warn" ? "!" : "\u2717";
  const line = `  ${icon} ${c.label}`;
  console.log(c.detail ? `${line} \u2014 ${c.detail}` : line);
}
function checkDocsFreshness(cwd) {
  const label = "Docs freshness";
  const loaded = loadDocsFreshnessConfig(cwd);
  if (!loaded.ok) return { label, status: "fail", detail: loaded.message };
  if (loaded.source === "defaults") return { label, status: "pass", detail: "canon defaults (no config file)" };
  const sets = resolveDocsFreshness(loaded.config, null);
  const warnings = [];
  if (loaded.unknownKeys.length) warnings.push(formatUnknownKeysWarning(loaded.unknownKeys));
  for (const doc of sets.configured) {
    if (!existsSync(join(cwd, doc))) warnings.push(`configured doc missing: ${doc}`);
    else if (statSync(join(cwd, doc)).isDirectory()) warnings.push(`configured doc is a directory, not a file: ${doc}`);
  }
  const globs = Object.keys(loaded.config?.paths ?? {});
  if (globs.length) {
    const tracked = spawnSync5("git", ["ls-files", "-z"], { cwd, encoding: "utf8" });
    if (tracked.status !== 0 || tracked.error) warnings.push("could not list tracked files to check globs");
    else {
      const files = tracked.stdout.split("\0").filter(Boolean);
      for (const glob of globs) {
        if (!files.some((file) => matchesDocsGlob(glob, file))) warnings.push(`glob matches no tracked file: ${glob}`);
      }
    }
  }
  const source = loaded.config === null ? ".canon/config.json (no docs_freshness; canon defaults)" : ".canon/config.json";
  const detail = `${source}: ${sets.protected.length} protected, ${globs.length} mappings, ${sets.flagOnly.length} flag-only`;
  return { label, status: warnings.length ? "warn" : "pass", detail: [detail, ...warnings].join("; ") };
}
function checkCodexConfig(root) {
  const label = "Codex config";
  const loaded = loadCodexSection(root);
  if (!loaded.ok) return { label, status: "fail", detail: loaded.message };
  return { label, status: loaded.unknownKeys.length ? "warn" : "pass", detail: loaded.unknownKeys.length ? formatUnknownKeysWarning(loaded.unknownKeys) : loaded.source === "defaults" ? "canon defaults (no config file)" : "main checkout's .canon/config.json codex section is valid" };
}
function checkCodeReviewConfig(root) {
  const label = "Code review config";
  const loaded = loadCodeReviewSection(root);
  if (!loaded.ok) return { label, status: "fail", detail: loaded.message };
  if (loaded.unknownKeys.length) return { label, status: "warn", detail: formatUnknownKeysWarning(loaded.unknownKeys) };
  return { label, status: "pass", detail: loaded.section.testFindings === void 0 ? "canon defaults (test_findings: block)" : `main checkout's .canon/config.json: test_findings is "${loaded.section.testFindings}"` };
}
function checkAgyModels(root, config3, phases) {
  const label = "agy model catalog";
  const listing = spawnSync5("agy", ["models"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  if (listing.error) return { label, status: "fail", detail: `agy models could not run: ${listing.error.message}` };
  if (listing.status !== 0) {
    const status = listing.signal ?? listing.status;
    const detail = listing.stderr.trim().split("\n")[0];
    return { label, status: "fail", detail: `agy models exited with status ${status}${detail ? `: ${detail}` : ""}` };
  }
  const catalog = new Set(listing.stdout.split(/\r?\n/).map((line) => line.trim().split(/\s+/, 1)[0]));
  const models = agyResolvableModels(config3, phases);
  const missing = /* @__PURE__ */ new Map();
  for (const { model, tier } of models) {
    if (catalog.has(model)) continue;
    const overrides = missing.get(model) ?? [];
    overrides.push(`${AGY_ENV[tier]} or agy.models.${tier}`);
    missing.set(model, overrides);
  }
  if (missing.size) {
    const ids = [...missing].map(([model, keys]) => `${model} (override: ${keys.join(" or ")})`);
    return { label, status: "fail", detail: `Missing from agy's model catalog: ${ids.join(", ")}.` };
  }
  const count = new Set(models.map(({ model }) => model)).size;
  return { label, status: "pass", detail: `All ${count} Gemini model ids canon resolves are listed in agy's model catalog (listing does not confirm sign-in; sign in once with an interactive \`agy\` session).` };
}
function checkAgy(root, phases) {
  const label = "agy config";
  const loaded = loadAgyConfig(root);
  if (!loaded.ok) return [{ label, status: "fail", detail: loaded.message }];
  const configCheck = {
    label,
    status: loaded.unknownKeys.length ? "warn" : "pass",
    detail: loaded.unknownKeys.length ? formatUnknownKeysWarning(loaded.unknownKeys) : loaded.source === "defaults" ? "canon defaults and any environment overrides (no config file)" : "main checkout's .canon/config.json agy section is valid"
  };
  return isAvailable("agy") ? [configCheck, checkAgyModels(root, loaded.config, phases)] : [configCheck];
}
function doctorCmd(args2) {
  handlePreScan(DOCTOR_ARGS, args2, { out: console.log, err: console.error, exit: (code) => process.exit(code) });
  const cwd = resolveProjectRoot();
  let provider = "mixed";
  let providerError = null;
  try {
    provider = resolveProviderSetting();
  } catch (error) {
    providerError = error instanceof Error ? error.message : String(error);
  }
  const providerCheck = { label: `Provider (${PROVIDER_SETTING_NAME} setting)`, status: providerError ? "fail" : "pass", detail: providerError ?? provider };
  const loadedRoles = loadRolesSection(cwd);
  const roles = { ...roleConfigFor(provider), ...loadedRoles.ok ? loadedRoles.section : null };
  const rolesCheck = !loadedRoles.ok ? { label: "Roles config", status: "fail", detail: loadedRoles.message } : loadedRoles.unknownKeys.length ? { label: "Roles config", status: "warn", detail: formatUnknownKeysWarning(loadedRoles.unknownKeys) } : { label: "Roles config", status: "pass", detail: providerError ? "roles section is valid" : Object.entries(roles).map(([role, value]) => `${role}=${Array.isArray(value) ? JSON.stringify(value) : String(value)}`).join(", ") };
  const requiredAgents = new Set(providerError ? [] : requiredAgentBackends(roles));
  const checkClaudeConfig = !providerError && shouldCheckClaudeConfig(cwd, requiredAgents);
  const envChecks = [
    providerCheck,
    checkPlatform(),
    checkNodeVersion(),
    checkBinary("git", true, "https://git-scm.com/downloads"),
    ...requiredAgents.has("claude") ? [checkBinary("claude", true, INSTALL_HINTS.claude)] : [],
    ...requiredAgents.has("claude") && isAvailable("claude") ? [checkClaudeVersion()] : [],
    ...requiredAgents.has("codex") ? [checkBinary("codex", true, INSTALL_HINTS.codex)] : [],
    ...requiredAgents.has("agy") ? [checkBinary("agy", true, INSTALL_HINTS.agy)] : [],
    checkBinary("gh", false, "brew install gh && gh auth login  (required for --pr / --ship)")
  ];
  const codexDeprecated = checkCodexMdDeprecated(cwd);
  const canonChecks = [
    checkCanonDiscoveryNudge(cwd),
    ...codexDeprecated ? [codexDeprecated] : [],
    checkTemplates(cwd),
    checkCanonVersion(cwd),
    checkSkills(cwd, checkClaudeConfig),
    checkQualityLog(cwd)
  ];
  const codexSandboxNetwork = requiredAgents.has("codex") ? checkCodexSandboxNetwork() : null;
  const configChecks = [
    ...requiredAgents.has("codex") ? [checkCodexProjectTrust(cwd), checkCodexGuardHook(cwd)] : [],
    ...codexSandboxNetwork ? [codexSandboxNetwork] : [],
    ...checkClaudeConfig ? [checkRecommendedPermissions(cwd), checkGuardHook(cwd), checkLocalSettingsGitignored(cwd)] : [],
    checkRuntimeFilesGitignored(cwd),
    checkDocsFreshness(cwd),
    checkCodeReviewConfig(cwd),
    rolesCheck,
    ...!providerError && (requiredAgents.has("codex") || !requiredAgents.has("agy")) ? [checkCodexConfig(cwd)] : [],
    ...requiredAgents.has("agy") ? [checkAgyGuardHook(cwd), ...checkAgy(cwd, agyReachablePhases(roles))] : []
  ];
  const orchestratorChecks = checkActiveOrchestrators(cwd);
  console.log("\ncanon doctor\n");
  printSection("Environment");
  for (const c of envChecks) printCheck(c);
  printSection("Canon setup");
  for (const c of canonChecks) printCheck(c);
  printSection("Config");
  for (const c of configChecks) printCheck(c);
  if (orchestratorChecks.length > 0) {
    printSection("Active orchestrators");
    for (const c of orchestratorChecks) printCheck(c);
  }
  const all = [...envChecks, ...canonChecks, ...configChecks, ...orchestratorChecks];
  const failures = all.filter((c) => c.status === "fail");
  const warnings = all.filter((c) => c.status === "warn");
  console.log("");
  if (failures.length > 0) {
    console.log(`${failures.length} failure(s) \u2014 fix the above before running tasks.
`);
    process.exit(1);
  }
  if (warnings.length > 0) {
    console.log(`${warnings.length} warning(s) \u2014 canon should work; review above.
`);
    return;
  }
  console.log("All checks passed.\n");
}

// src/cli/commands/init.ts
import {
  copyFileSync,
  existsSync as existsSync2,
  readFileSync as readFileSync2,
  mkdirSync,
  readdirSync as readdirSync2,
  statSync as statSync2,
  writeFileSync
} from "fs";
import { fileURLToPath as fileURLToPath2 } from "url";
import { dirname as dirname2, join as join2, relative as relative2 } from "path";

// src/lib/scaffold-paths.ts
import { lstatSync } from "fs";
import path11 from "path";
function assertNoSymlinkDestinations(root, relativePaths) {
  for (const relativePath of relativePaths) {
    let current = root;
    for (const segment of relativePath.split(/[\\/]/)) {
      current = path11.join(current, segment);
      let entry;
      try {
        entry = lstatSync(current);
      } catch (error) {
        const code = error.code;
        if (code === "ENOENT" || code === "ENOTDIR") break;
        throw error;
      }
      if (entry.isSymbolicLink()) {
        throw new Error(`Refusing to write ${relativePath}: ${current} is a symlink. Replace it with a regular file or directory before running canon init or upgrade; --force does not bypass this check.`);
      }
    }
  }
}

// src/cli/commands/init.ts
var INIT_USAGE = "Usage: canon init\n\nSet up canon in the current repo.";
var INIT_ARGS = { command: "init", usage: INIT_USAGE, booleanFlags: [], valueFlags: [] };
var packageDir = join2(dirname2(fileURLToPath2(import.meta.url)), "../..");
var templatesDir2 = join2(packageDir, "templates");
var AGENT_FILES = /* @__PURE__ */ new Set(["AGENTS.md", "CLAUDE.md"]);
function hasExistingAgentFiles(cwd) {
  return [...AGENT_FILES].some((f) => existsSync2(join2(cwd, f)));
}
function existingAgentFilesNoticeLines() {
  return [
    "\nNote: existing AGENTS.md / CLAUDE.md detected \u2014 they are adopter-owned;",
    "canon does not insert, merge, or read managed content into them."
  ];
}
function walkDir(dir, base = dir) {
  const results = [];
  for (const entry of readdirSync2(dir)) {
    const full = join2(dir, entry);
    if (statSync2(full).isDirectory()) {
      results.push(...walkDir(full, base));
    } else {
      results.push(relative2(base, full));
    }
  }
  return results;
}
function scaffoldTemplates(cwd, srcTemplatesDir) {
  const templateFiles = walkDir(srcTemplatesDir);
  assertNoSymlinkDestinations(cwd, templateFiles);
  const scaffolded = [];
  const skipped = [];
  for (const rel of templateFiles) {
    const dest = join2(cwd, rel);
    if (existsSync2(dest)) {
      skipped.push(rel);
      continue;
    }
    mkdirSync(dirname2(dest), { recursive: true });
    copyFileSync(join2(srcTemplatesDir, rel), dest);
    scaffolded.push(rel);
  }
  return { scaffolded, skipped };
}
function initCmd(args2) {
  handlePreScan(INIT_ARGS, args2, { out: console.log, err: console.error, exit: (code) => process.exit(code) });
  checkDeps();
  const cwd = process.cwd();
  assertNoSymlinkDestinations(cwd, [".gitignore", ".canon/version"]);
  const { scaffolded, skipped } = scaffoldTemplates(cwd, templatesDir2);
  const gitignorePath = join2(cwd, ".gitignore");
  const existingGitignore = existsSync2(gitignorePath) ? readFileSync2(gitignorePath, "utf8") : "";
  const gitignoreResult = upsertCanonBlock(existingGitignore, CANON_GITIGNORE_BLOCK);
  if (gitignoreResult === null) {
    console.warn("warning: .gitignore has an unclosed `# canon:start` marker \u2014 add a matching `# canon:end` line manually, then re-run `canon init`.");
  } else if (gitignoreResult !== existingGitignore) {
    mkdirSync(dirname2(gitignorePath), { recursive: true });
    writeFileSync(gitignorePath, gitignoreResult);
  }
  const pkgPath = join2(cwd, "package.json");
  const isJsProject = existsSync2(pkgPath);
  console.log("\ncanon init\n");
  if (scaffolded.length > 0) {
    console.log("Scaffolded:");
    for (const f of scaffolded) console.log(`  + ${f}`);
  }
  if (skipped.length > 0) {
    console.log("\nExisting files (will be merged during grill):");
    for (const f of skipped) console.log(`  ~ ${f}`);
  }
  if (!isJsProject) {
    console.log("\nNo package.json found \u2014 running canon directly:");
    console.log("  canon run <id>          # run the pipeline");
    console.log("  canon run <id> --pr     # push + open draft PR");
  }
  writeCanonVersion(cwd);
  const detectedExistingAgentFiles = hasExistingAgentFiles(cwd);
  console.log("");
  launchGrill(cwd, detectedExistingAgentFiles);
}
function writeCanonVersion(cwd) {
  const versionPath = join2(cwd, ".canon", "version");
  const version = "3.28.0";
  mkdirSync(dirname2(versionPath), { recursive: true });
  writeFileSync(versionPath, version + "\n");
}
function launchGrill(cwd, hasExistingAgentFiles2) {
  const skillPath = join2(cwd, ".agents", "skills", "canon-init", "SKILL.md");
  if (!existsSync2(skillPath)) {
    console.log("(grill skill not installed \u2014 fill docs manually for now)");
    return;
  }
  console.log("Grill skill installed at .agents/skills/canon-init/SKILL.md\n");
  console.log("To fill your scaffold docs, open your coding agent in this directory and run:\n");
  console.log("  /canon-init\n");
  console.log("(or ask it to use the canon-init skill). The skill reads your codebase, confirms");
  console.log("its inferences, and asks targeted questions to fill all docs in one pass.");
  if (hasExistingAgentFiles2) {
    for (const line of existingAgentFilesNoticeLines()) console.log(line);
  }
  console.log("");
}

// src/cli/commands/run-task.ts
import { spawnSync as spawnSync6 } from "child_process";
import { fileURLToPath as fileURLToPath3 } from "url";
import { dirname as dirname3, join as join3 } from "path";
var packageDir2 = join3(dirname3(fileURLToPath3(import.meta.url)), "../..");
var runTaskScript = join3(packageDir2, "dist/orchestrator/run-task.js");
function runCmd(args2) {
  handlePreScan(RUN_ARGS, args2, { out: console.log, err: console.error, exit: (code) => process.exit(code) });
  for (const arg of args2) {
    checkDepForFlag(arg);
  }
  const result = spawnSync6(process.execPath, [runTaskScript, ...args2], {
    stdio: "inherit",
    cwd: process.cwd()
  });
  process.exit(result.status ?? 1);
}

// src/cli/commands/watch.ts
import fs12 from "fs";
import path12 from "path";
import { StringDecoder } from "string_decoder";

// src/cli/commands/stop.ts
import { existsSync as existsSync3 } from "fs";
var STOP_USAGE = [
  "Usage: canon stop <task-id>",
  "",
  "Stop a detached canon run (SIGTERM, then SIGKILL after 10s). During the launch window before the child writes its first heartbeat, canon waits up to CANON_STOP_WAIT_MS for proof of life (default 30000) before deciding whether to signal."
].join("\n");
var STOP_ARGS = { command: "stop", usage: STOP_USAGE, booleanFlags: [], valueFlags: [], completion: { positionals: [{ kind: "taskId" }] } };
var SIGTERM_GRACE_MS = 1e4;
var SIGTERM_POLL_INTERVAL_MS = 200;
var STOP_WAIT_DEFAULT_MS = 3e4;
var STOP_WAIT_POLL_INTERVAL_MS = 250;
function waitForHeartbeat(dir, opts) {
  const read = opts.readImpl ?? readHeartbeatStatus;
  const sleep = opts.sleepImpl ?? sleepSync;
  const now = opts.nowImpl ?? Date.now;
  const interval = opts.pollIntervalMs ?? STOP_WAIT_POLL_INTERVAL_MS;
  const deadline = now() + opts.timeoutMs;
  let onWaitStartInvoked = false;
  const announce = () => {
    if (onWaitStartInvoked) return;
    onWaitStartInvoked = true;
    if (opts.onWaitStart) opts.onWaitStart();
  };
  while (now() < deadline) {
    const result = read(dir);
    if (result.kind === "found") return { kind: "found", record: result.record };
    if (result.kind === "corrupt") return { kind: "corrupt", reason: result.reason };
    if (result.kind === "unreadable") return { kind: "unreadable", reason: result.reason };
    if (opts.isStillAlive && !opts.isStillAlive()) return { kind: "pid-died" };
    announce();
    sleep(interval);
  }
  const final = read(dir);
  if (final.kind === "found") return { kind: "found", record: final.record };
  if (final.kind === "corrupt") return { kind: "corrupt", reason: final.reason };
  if (final.kind === "unreadable") return { kind: "unreadable", reason: final.reason };
  return { kind: "timeout" };
}
function decideStopAction(inputs) {
  const { taskId, canonPid, heartbeat, probeAlive } = inputs;
  const now = inputs.now ?? Date.now();
  const heartbeatFresh = heartbeat != null && !isHeartbeatStale(heartbeat, now);
  const heartbeatStale = heartbeat != null && isHeartbeatStale(heartbeat, now);
  if (canonPid == null && heartbeat == null) {
    return {
      kind: "noop",
      message: `canon stop: task '${taskId}' is not running detached (no .canon-pid or .heartbeat.json found, or already stopped).`
    };
  }
  if (canonPid != null && heartbeat == null) {
    if (!probeAlive(canonPid)) {
      return {
        kind: "cleanup-stale-pid",
        pid: canonPid,
        cleanCanonPid: true,
        cleanHeartbeat: false,
        message: `canon stop: PID ${canonPid} for task '${taskId}' is not alive. Cleaning up stale .canon-pid.`
      };
    }
    return {
      kind: "refuse",
      pid: canonPid,
      message: `canon stop: .canon-pid says pid=${canonPid} but no .heartbeat.json appeared. The orchestrator either crashed before its first heartbeat tick or the system is too slow. Signaling would risk hitting an unrelated process if the OS recycled the PID. Check the run log for boot output, then: rm tasks/${taskId}/.canon-pid before retrying.`
    };
  }
  if (canonPid == null && heartbeat != null) {
    const heartbeatPidAlive2 = probeAlive(heartbeat.pid);
    if (!heartbeatPidAlive2) {
      return {
        kind: "cleanup-stale-pid",
        pid: heartbeat.pid,
        cleanCanonPid: false,
        cleanHeartbeat: true,
        message: `canon stop: heartbeat PID ${heartbeat.pid} for task '${taskId}' is not alive. Cleaning up stale .heartbeat.json.`
      };
    }
    if (heartbeatStale) {
      const age = formatAge(now - heartbeat.last_update_ms);
      return {
        kind: "refuse",
        pid: heartbeat.pid,
        message: `canon stop: heartbeat is stale (${age} ago) and there is no .canon-pid, but PID ${heartbeat.pid} is alive. Cannot determine if it's our canon orchestrator or a recycled PID. Refusing to signal. If you're sure: rm tasks/${taskId}/.heartbeat.json`
      };
    }
    return {
      kind: "signal",
      pid: heartbeat.pid,
      source: ".heartbeat.json",
      message: `canon stop: sending SIGTERM to canon orchestrator (pid=${heartbeat.pid}, task='${taskId}', source=.heartbeat.json)`
    };
  }
  if (canonPid == null || heartbeat == null) {
    return {
      kind: "noop",
      message: `canon stop: task '${taskId}' is not running detached (state classification bug).`
    };
  }
  const canonAlive = probeAlive(canonPid);
  if (canonPid === heartbeat.pid) {
    if (!canonAlive) {
      return {
        kind: "cleanup-stale-pid",
        pid: canonPid,
        cleanCanonPid: true,
        cleanHeartbeat: true,
        message: `canon stop: PID ${canonPid} for task '${taskId}' is not alive. Cleaning up both .canon-pid and .heartbeat.json.`
      };
    }
    if (heartbeatStale) {
      const age = formatAge(now - heartbeat.last_update_ms);
      return {
        kind: "refuse",
        pid: canonPid,
        message: `canon stop: heartbeat is stale (${age} ago) for task '${taskId}'. Orchestrator may already be dead and PID ${canonPid} may have been recycled. Refusing to signal. If you're sure: rm tasks/${taskId}/.canon-pid tasks/${taskId}/.heartbeat.json`
      };
    }
    return {
      kind: "signal",
      pid: canonPid,
      source: ".canon-pid",
      message: `canon stop: sending SIGTERM to canon orchestrator (pid=${canonPid}, task='${taskId}', source=.canon-pid)`
    };
  }
  const heartbeatPidAlive = probeAlive(heartbeat.pid);
  if (!canonAlive && heartbeatPidAlive && heartbeatFresh) {
    return {
      kind: "signal",
      pid: heartbeat.pid,
      source: ".heartbeat.json",
      message: `canon stop: .canon-pid (${canonPid}) is stale; signaling live heartbeat PID ${heartbeat.pid} (task='${taskId}', source=.heartbeat.json)`
    };
  }
  if (canonAlive && heartbeatPidAlive && heartbeatFresh) {
    return {
      kind: "refuse",
      pid: canonPid,
      message: `canon stop: .canon-pid (${canonPid}) and heartbeat pid (${heartbeat.pid}) are both alive but disagree. This is the signature of PID reuse or a stale state. Refusing to signal. Investigate manually.`
    };
  }
  if (!canonAlive && !heartbeatPidAlive) {
    return {
      kind: "cleanup-stale-pid",
      pid: canonPid,
      cleanCanonPid: true,
      cleanHeartbeat: true,
      message: `canon stop: both .canon-pid (${canonPid}) and heartbeat pid (${heartbeat.pid}) are dead for task '${taskId}'. Cleaning up stale runtime state.`
    };
  }
  return {
    kind: "refuse",
    pid: canonPid,
    message: `canon stop: ambiguous state for task '${taskId}' \u2014 .canon-pid=${canonPid} (alive=${canonAlive}), heartbeat.pid=${heartbeat.pid} (alive=${heartbeatPidAlive}, fresh=${heartbeatFresh}). Refusing to signal. Investigate; if needed: rm tasks/${taskId}/.canon-pid tasks/${taskId}/.heartbeat.json`
  };
}
function sleepSync(ms) {
  const buf = new SharedArrayBuffer(4);
  const view = new Int32Array(buf);
  Atomics.wait(view, 0, 0, ms);
}
function readWaitTimeoutMs(deps) {
  if (typeof deps.waitTimeoutMs === "number" && deps.waitTimeoutMs >= 0) {
    return deps.waitTimeoutMs;
  }
  const raw = process.env.CANON_STOP_WAIT_MS;
  if (raw != null) {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return STOP_WAIT_DEFAULT_MS;
}
function stopCmd(args2, deps = {}) {
  const kill = deps.kill ?? ((pid2, sig) => {
    process.kill(pid2, sig);
  });
  const exit = deps.exit ?? ((code) => process.exit(code));
  const stdout = deps.stdout ?? ((s) => {
    console.log(s);
  });
  const stderr = deps.stderr ?? ((s) => {
    console.error(s);
  });
  const sleep = deps.sleepImpl ?? sleepSync;
  const now = deps.nowImpl ?? Date.now;
  const readCanonPidFn = deps.readCanonPidImpl ?? readCanonPid;
  const readHeartbeatStatusFn = deps.readHeartbeatStatusImpl ?? readHeartbeatStatus;
  const waitTimeoutMs = readWaitTimeoutMs(deps);
  handlePreScan(STOP_ARGS, args2, { out: stdout, err: stderr, exit });
  const probeAlive = (pid2) => probePidAlive(pid2, (value) => {
    kill(value, 0);
  });
  const taskId = args2[0];
  if (!taskId) {
    stderr(STOP_USAGE);
    return exit(1);
  }
  const dir = deps.dirOverride ?? tolerantTaskDir(taskId);
  if (!deps.dirOverride && !existsSync3(dir)) {
    stderr(`canon stop: task '${taskId}' not found (looked in ${dir})`);
    return exit(1);
  }
  let canonPid = readCanonPidFn(dir);
  let heartbeatStatus = readHeartbeatStatusFn(dir);
  let heartbeat = heartbeatStatus.kind === "found" ? heartbeatStatus.record : null;
  if (canonPid != null && heartbeat == null && heartbeatStatus.kind === "missing" && probeAlive(canonPid)) {
    const pidBeforeWait = canonPid;
    const waitResult = waitForHeartbeat(dir, {
      timeoutMs: waitTimeoutMs,
      readImpl: readHeartbeatStatusFn,
      sleepImpl: sleep,
      nowImpl: now,
      isStillAlive: () => probeAlive(pidBeforeWait),
      onWaitStart: () => {
        stdout(`canon stop: waiting for orchestrator's first heartbeat tick (up to ${waitTimeoutMs / 1e3}s)...`);
      }
    });
    if (waitResult.kind === "corrupt" || waitResult.kind === "unreadable") {
      stderr(
        `canon stop: .heartbeat.json is ${waitResult.kind} (${waitResult.reason}) for task '${taskId}'. Refusing to signal pid ${canonPid} without proof of life. Check ${runLogPathFor(dir)} for boot output; if you're sure: rm tasks/${taskId}/.canon-pid tasks/${taskId}/.heartbeat.json`
      );
      return exit(1);
    }
    canonPid = readCanonPidFn(dir);
    heartbeatStatus = readHeartbeatStatusFn(dir);
    heartbeat = heartbeatStatus.kind === "found" ? heartbeatStatus.record : null;
  }
  const decision = decideStopAction({
    taskId,
    canonPid,
    heartbeat,
    probeAlive,
    now: now()
  });
  if (decision.kind === "noop") {
    stdout(decision.message);
    return exit(0);
  }
  if (decision.kind === "cleanup-stale-pid") {
    stdout(decision.message);
    if (!deps.skipFsCleanup) {
      if (decision.cleanCanonPid) removeCanonPid(dir);
      if (decision.cleanHeartbeat) removeHeartbeat(dir);
    }
    return exit(0);
  }
  if (decision.kind === "refuse") {
    stderr(decision.message);
    return exit(1);
  }
  const pid = decision.pid;
  stdout(decision.message);
  try {
    kill(-pid, "SIGTERM");
  } catch {
    try {
      kill(pid, "SIGTERM");
    } catch {
    }
  }
  const sigtermDeadline = now() + SIGTERM_GRACE_MS;
  while (now() < sigtermDeadline) {
    if (!probeAlive(pid)) {
      stdout(`canon stop: task '${taskId}' stopped cleanly.`);
      if (!deps.skipFsCleanup) removeCanonPid(dir);
      return exit(0);
    }
    sleep(SIGTERM_POLL_INTERVAL_MS);
  }
  stdout(`canon stop: SIGTERM didn't take after ${SIGTERM_GRACE_MS / 1e3}s \u2014 escalating to SIGKILL.`);
  try {
    kill(-pid, "SIGKILL");
  } catch {
    try {
      kill(pid, "SIGKILL");
    } catch {
    }
  }
  sleep(500);
  if (probeAlive(pid)) {
    stderr(`canon stop: pid ${pid} survived SIGKILL \u2014 investigate manually.`);
    stderr(`  Log: ${runLogPathFor(dir)}`);
    return exit(1);
  }
  stdout(`canon stop: task '${taskId}' stopped (SIGKILL).`);
  if (!deps.skipFsCleanup) removeCanonPid(dir);
  return exit(0);
}

// src/cli/commands/watch.ts
var WATCH_USAGE = [
  "Usage: canon watch <task-id> [--until <phase>] [--timeout <dur>] [--follow|-f]",
  "",
  "Blocks on an already-detached run until the orchestrator settles, then prints one final summary line to stdout.",
  "Progress and log tailing go to stderr.",
  "Exit codes: 0 healthy stop/until, 2 usage/nothing-to-watch/read-error/ambiguous_pid/launch-window-timeout,",
  "            3 auto-block, 4 death, 5 timeout.",
  "Summary line: state=<state> reason=<reason> [phase=<phase>] [verdict=<verdict>] [pid=<pid>]",
  "Reasons: checkpoint, complete, auto_block, step_done, death, timeout, until, nothing_to_watch,",
  "         launch_window_timeout, ambiguous_pid, read_error, usage_error."
].join("\n");
var WATCH_ARGS = {
  command: "watch",
  usage: WATCH_USAGE,
  booleanFlags: ["--follow", "-f"],
  valueFlags: ["--until", "--timeout"],
  equalsValueFlags: ["--timeout"],
  completion: { positionals: [{ kind: "taskId" }], valueFlags: { "--until": "phase" } }
};
var WATCH_POLL_INTERVAL_MS = 3e3;
function blockedPhaseLivenessTrusted(_ctx, orchestratorLive, _now) {
  return orchestratorLive;
}
function sleepSync2(ms) {
  const buffer = new SharedArrayBuffer(4);
  const view = new Int32Array(buffer);
  Atomics.wait(view, 0, 0, ms);
}
function summaryStateForStatus(status) {
  return status.status ?? "unknown";
}
function getErrnoCode2(error) {
  if (typeof error !== "object" || error === null) return void 0;
  const code = error.code;
  return typeof code === "string" ? code : void 0;
}
function errorMessage2(error) {
  return error instanceof Error ? error.message : String(error);
}
function isPhaseSettled(status, phase, blockedTrusted) {
  const phaseStatus = status.phases[phase]?.status ?? "pending";
  if (phaseStatus === "done" || phaseStatus === "changes_requested") return true;
  if (phaseStatus === "blocked") return !blockedTrusted;
  return false;
}
function findFirstBlockedPhase(status) {
  for (const phase of PHASE_ORDER) {
    if ((status.phases[phase]?.status ?? "pending") === "blocked") return phase;
  }
  return null;
}
function isFullSendTailPending(status) {
  return status.full_send === true && status.status === "human_review" && (status.phases.human_review?.status ?? "pending") === "pending";
}
function findPreviousDonePhase(status, beforePhase) {
  const index = PHASE_ORDER.indexOf(beforePhase);
  for (let i = index - 1; i >= 0; i -= 1) {
    const phase = PHASE_ORDER[i];
    if ((status.phases[phase]?.status ?? "pending") === "done") return phase;
  }
  return null;
}
function formatPhaseTransition(from, to) {
  return `${from}\u2192${to}`;
}
function formatPhasePointerTransition(from, to, humanReroute) {
  const fromIdx = PHASE_ORDER.indexOf(from);
  const toIdx = PHASE_ORDER.indexOf(to);
  const backwards = fromIdx !== -1 && toIdx !== -1 && toIdx < fromIdx;
  if (!backwards) return `${from} \u2192 ${to}`;
  return `${from} \u2192 ${to} ${humanReroute ? "(reroute)" : "(review loop)"}`;
}
function displayedPhasePointer(ctx) {
  if (ctx.statusResult.kind !== "ok" || !isStatusJson(ctx.statusResult.status)) return null;
  return deriveTopLevelStatus(ctx.statusResult.status);
}
function rerouteCount(ctx) {
  if (ctx.statusResult.kind !== "ok" || !isStatusJson(ctx.statusResult.status)) return 0;
  return ctx.statusResult.status.phases.implement?.reroute_count ?? 0;
}
var REVIEW_LOOP_VERDICTS = {
  spec_review: ["changes_requested"],
  code_review: ["changes_requested", "needs_re_review"]
};
function pointerIsMidReviewLoop(ctx) {
  if (ctx.statusResult.kind !== "ok" || !isStatusJson(ctx.statusResult.status)) return false;
  for (const phase of ["spec_review", "code_review"]) {
    const entry = ctx.statusResult.status.phases[phase];
    if (entry?.status !== "done") continue;
    if (entry.verdict != null && REVIEW_LOOP_VERDICTS[phase].includes(entry.verdict)) return true;
  }
  return false;
}
function formatSummaryLine(summary) {
  const parts = [`state=${summary.state}`, `reason=${summary.reason}`];
  if (summary.phase) parts.push(`phase=${summary.phase}`);
  if (summary.verdict) parts.push(`verdict=${summary.verdict}`);
  if (summary.pid != null) parts.push(`pid=${summary.pid}`);
  return parts.join(" ");
}
function emitSummary(stdout, summary) {
  stdout(`${formatSummaryLine(summary)}
`);
}
function printUsage(stderr) {
  stderr(`${WATCH_USAGE}
`);
}
function parseDurationMs(raw) {
  const trimmed = raw.trim();
  const secondsMatch = trimmed.match(/^(\d+)s$/);
  if (secondsMatch) return Number.parseInt(secondsMatch[1], 10) * 1e3;
  const minutesMatch = trimmed.match(/^(\d+)m$/);
  if (minutesMatch) return Number.parseInt(minutesMatch[1], 10) * 6e4;
  if (/^\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10) * 1e3;
  return null;
}
function parseWatchArgs(args2) {
  let taskId = null;
  let follow = false;
  let untilPhase = null;
  let timeoutMs = null;
  let usageError = null;
  for (let index = 0; index < args2.length; index += 1) {
    const arg = args2[index];
    if (arg === "--follow" || arg === "-f") {
      follow = true;
      continue;
    }
    if (arg === "--until") {
      const value = args2[index + 1];
      if (!value) {
        usageError = "--until requires a phase argument";
        break;
      }
      index += 1;
      if (!PHASE_ORDER.includes(value)) {
        usageError = `Invalid phase for --until: ${value}`;
        break;
      }
      untilPhase = value;
      continue;
    }
    if (arg.startsWith("--timeout=")) {
      const value = arg.slice("--timeout=".length);
      const parsed = parseDurationMs(value);
      if (parsed == null) {
        usageError = `Invalid --timeout value: ${value}`;
        break;
      }
      timeoutMs = parsed;
      continue;
    }
    if (arg === "--timeout") {
      const value = args2[index + 1];
      if (!value) {
        usageError = "--timeout requires a duration argument";
        break;
      }
      index += 1;
      const parsed = parseDurationMs(value);
      if (parsed == null) {
        usageError = `Invalid --timeout value: ${value}`;
        break;
      }
      timeoutMs = parsed;
      continue;
    }
    if (arg.startsWith("-")) {
      usageError = `Unknown option: ${arg}`;
      break;
    }
    if (taskId != null) {
      usageError = "canon watch accepts exactly one TASK-ID";
      break;
    }
    taskId = arg;
  }
  if (!taskId && usageError == null) usageError = "At least one TASK-ID is required.";
  return {
    taskId: taskId ?? "",
    follow,
    untilPhase,
    timeoutMs,
    usageError
  };
}
function summarizeIdle(result) {
  switch (result.kind) {
    case "live":
      throw new Error("summarizeIdle called for live result");
    case "checkpoint":
      return { state: result.state, reason: "checkpoint", phase: result.phase, verdict: result.verdict, pid: result.pid };
    case "complete":
      return { state: result.state, reason: "complete", pid: result.pid };
    case "auto_block":
      return { state: result.state, reason: "auto_block", phase: result.phase, pid: result.pid };
    case "step_done":
      return { state: result.state, reason: "step_done", phase: result.phase, verdict: result.verdict, pid: result.pid };
    case "death":
      return { state: result.state, reason: "death", pid: result.pid };
    case "ambiguous_pid":
      return { state: result.state, reason: "ambiguous_pid" };
    case "read_error":
      return { state: "unknown", reason: "read_error" };
  }
}
function classifyStatusErrors(ctx) {
  if (ctx.statusResult.kind === "error") {
    return { kind: "read_error", file: ctx.statusResult.file, reason: ctx.statusResult.reason };
  }
  if (ctx.heartbeatResult.kind === "corrupt" || ctx.heartbeatResult.kind === "unreadable") {
    return { kind: "read_error", file: ctx.heartbeatFile, reason: ctx.heartbeatResult.reason };
  }
  return null;
}
function classifyAttach(ctx, taskId, probeAlive, now) {
  const readError = classifyStatusErrors(ctx);
  if (readError) return readError;
  const status = ctx.statusResult.kind === "ok" && isStatusJson(ctx.statusResult.status) ? ctx.statusResult.status : null;
  const state = status?.status ?? "unknown";
  if (ctx.ambiguousPid != null) {
    return {
      kind: "ambiguous_pid",
      state,
      canonPid: ctx.ambiguousPid.canonPid,
      heartbeatPid: ctx.ambiguousPid.heartbeatPid
    };
  }
  const blockedPhase = status ? findFirstBlockedPhase(status) : null;
  const orchestratorLive = ctx.resolvedPid != null && probeAlive(ctx.resolvedPid);
  const blockedTrusted = blockedPhaseLivenessTrusted(ctx, orchestratorLive, now);
  if (blockedPhase && !blockedTrusted) {
    return { kind: "auto_block", state: "blocked", phase: blockedPhase };
  }
  if (blockedPhase && blockedTrusted) {
    return { kind: "live", pid: ctx.resolvedPid, state };
  }
  if (ctx.resolvedPid != null && orchestratorLive && ctx.heartbeatResult.kind === "found" && !isHeartbeatStale(ctx.heartbeatResult.record, now)) {
    return { kind: "live", pid: ctx.resolvedPid, state };
  }
  if (ctx.launchWindow) {
    return { kind: "launch_window", state };
  }
  if (status) {
    if (isFullSendTailPending(status)) {
      if (orchestratorLive && ctx.resolvedPid != null) {
        return { kind: "live", pid: ctx.resolvedPid, state };
      }
      const heartbeatPrimary = ctx.heartbeatResult.kind === "found" ? ctx.heartbeatResult.record.task_ids[0] : void 0;
      const primaryId = typeof heartbeatPrimary === "string" && heartbeatPrimary.length > 0 ? heartbeatPrimary : taskId;
      const reason = findCrashEvidence(ctx, taskId, probeAlive, primaryId, orchestratorLive);
      if (reason) return { kind: "death", state, hint: `run \`canon run ${taskId}\` to resume`, reason };
    }
    const currentPhase = PHASE_ORDER.find((phase) => (status.phases[phase]?.status ?? "pending") !== "done");
    const currentStatus = currentPhase ? status.phases[currentPhase]?.status ?? "pending" : null;
    if (currentPhase && currentPhase !== "human_review" && (currentStatus === "pending" || currentStatus === "in_progress")) {
      const heartbeatPrimary = ctx.heartbeatResult.kind === "found" ? ctx.heartbeatResult.record.task_ids[0] : void 0;
      const primaryId = typeof heartbeatPrimary === "string" && heartbeatPrimary.length > 0 ? heartbeatPrimary : taskId;
      const reason = findCrashEvidence(ctx, taskId, probeAlive, primaryId, orchestratorLive);
      if (reason) return { kind: "death", state, hint: `run \`canon run ${taskId}\` to resume`, reason };
    }
    const inProgress = PHASE_ORDER.some((phase) => (status.phases[phase]?.status ?? "pending") === "in_progress");
    if (inProgress) {
      return {
        kind: "death",
        state,
        hint: `run \`canon run ${taskId}\` to resume`
      };
    }
  }
  return {
    kind: "nothing_to_watch",
    state,
    hint: `Use \`canon task status ${taskId}\` for a non-blocking snapshot of the task state.`
  };
}
function findCrashEvidence(ctx, taskId, probeAlive, primaryTaskId, resolvedPidAlive) {
  if (ctx.resolvedPid != null && !(resolvedPidAlive ?? probeAlive(ctx.resolvedPid))) {
    return "orchestrator died without a clean exit (runtime files left behind)";
  }
  const marker = readNewestExitMarker(runLogCandidateDirs(ctx.taskDir, taskId, primaryTaskId ?? taskId));
  if (marker && marker.code !== "0") {
    let statusMtimeMs = null;
    try {
      statusMtimeMs = fs12.statSync(ctx.statusFile).mtimeMs;
    } catch {
    }
    if (statusMtimeMs == null || marker.timestampMs >= statusMtimeMs - 1e3) {
      return `orchestrator exited non-zero: ${marker.reason}`;
    }
  }
  return null;
}
function classifyIdle(ctx, taskId, probeAlive = () => false, now = Date.now(), primaryTaskId) {
  const readError = classifyStatusErrors(ctx);
  if (readError) return readError;
  const status = ctx.statusResult.kind === "ok" && isStatusJson(ctx.statusResult.status) ? ctx.statusResult.status : null;
  if (status == null) {
    return { kind: "death", state: "unknown" };
  }
  const state = summaryStateForStatus(status);
  if (ctx.ambiguousPid != null) {
    return {
      kind: "ambiguous_pid",
      state,
      canonPid: ctx.ambiguousPid.canonPid,
      heartbeatPid: ctx.ambiguousPid.heartbeatPid
    };
  }
  const blockedPhase = findFirstBlockedPhase(status);
  const orchestratorLive = ctx.resolvedPid != null && probeAlive(ctx.resolvedPid);
  if (blockedPhase && !blockedPhaseLivenessTrusted(ctx, orchestratorLive, now)) {
    return { kind: "auto_block", state: "blocked", phase: blockedPhase, pid: ctx.resolvedPid ?? void 0 };
  }
  if (state === "human_review") {
    if (isFullSendTailPending(status)) {
      if (orchestratorLive && ctx.resolvedPid != null) {
        return { kind: "live", state, pid: ctx.resolvedPid };
      }
      const crashReason = findCrashEvidence(ctx, taskId, probeAlive, primaryTaskId, orchestratorLive);
      if (crashReason) return { kind: "death", state, pid: ctx.resolvedPid ?? void 0, reason: crashReason };
    }
    const verdict = status.phases.code_review?.verdict || void 0;
    return {
      kind: "checkpoint",
      state: "human_review",
      phase: "qa\u2192human_review",
      verdict,
      pid: ctx.resolvedPid ?? void 0
    };
  }
  if (state === "complete") {
    return { kind: "complete", state: "complete", pid: ctx.resolvedPid ?? void 0 };
  }
  const currentPhase = PHASE_ORDER.includes(state) ? state : null;
  if (currentPhase) {
    const currentPhaseStatus = status.phases[currentPhase]?.status ?? "pending";
    if (currentPhaseStatus === "changes_requested") {
      return {
        kind: "step_done",
        state,
        phase: currentPhase,
        verdict: status.phases[currentPhase]?.verdict || "changes_requested",
        pid: ctx.resolvedPid ?? void 0
      };
    }
    if (currentPhaseStatus === "pending" || currentPhaseStatus === "in_progress") {
      const previousPhase = findPreviousDonePhase(status, currentPhase);
      if (previousPhase) {
        const crashReason = findCrashEvidence(ctx, taskId, probeAlive, primaryTaskId, orchestratorLive);
        if (crashReason) return { kind: "death", state, pid: ctx.resolvedPid ?? void 0, reason: crashReason };
        return {
          kind: "step_done",
          state,
          phase: formatPhaseTransition(previousPhase, currentPhase),
          pid: ctx.resolvedPid ?? void 0
        };
      }
    }
  }
  if (PHASE_ORDER.some((phase) => (status.phases[phase]?.status ?? "pending") === "in_progress")) {
    return { kind: "death", state, pid: ctx.resolvedPid ?? void 0 };
  }
  return { kind: "death", state, pid: ctx.resolvedPid ?? void 0 };
}
function phaseSettled(ctx, phase, probeAlive, now) {
  const status = ctx.statusResult.kind === "ok" && isStatusJson(ctx.statusResult.status) ? ctx.statusResult.status : null;
  if (status == null) return false;
  const orchestratorLive = ctx.resolvedPid != null && probeAlive(ctx.resolvedPid);
  return isPhaseSettled(status, phase, blockedPhaseLivenessTrusted(ctx, orchestratorLive, now));
}
function orchestratorStillProgressing(ctx, probeAlive, now = Date.now()) {
  const orchestratorLive = ctx.resolvedPid != null && probeAlive(ctx.resolvedPid);
  if (!orchestratorLive) return false;
  const status = ctx.statusResult.kind === "ok" && isStatusJson(ctx.statusResult.status) ? ctx.statusResult.status : null;
  if (status == null) return false;
  if (findFirstBlockedPhase(status) && !blockedPhaseLivenessTrusted(ctx, orchestratorLive, now)) return false;
  if (isFullSendTailPending(status)) return true;
  const state = status.status;
  return state !== "human_review" && state !== "complete";
}
function primaryLogTaskId(ctx, fallbackTaskId) {
  if (ctx.heartbeatResult.kind === "found") {
    return ctx.heartbeatResult.record.task_ids[0] ?? fallbackTaskId;
  }
  return fallbackTaskId;
}
function newestRunLogDir(candidateDirs) {
  let newest;
  for (const dir of candidateDirs) {
    let mtimeMs;
    try {
      mtimeMs = fs12.statSync(runLogPathFor(dir)).mtimeMs;
    } catch {
      continue;
    }
    if (!newest || mtimeMs > newest.mtimeMs) newest = { dir, mtimeMs };
  }
  return newest?.dir;
}
function tailRunLog(ctx, taskId, deps, tailState, primaryTaskId) {
  const logOwnerId = primaryTaskId ?? primaryLogTaskId(ctx, taskId);
  const candidateDirs = runLogCandidateDirs(ctx.taskDir, taskId, logOwnerId);
  const logTaskDir = newestRunLogDir(candidateDirs.filter((dir) => path12.basename(dir) === logOwnerId)) ?? candidateDirs.find((dir) => fs12.existsSync(runLogPathFor(dir))) ?? candidateDirs[0];
  const logPath = runLogPathFor(logTaskDir);
  let fd;
  try {
    fd = fs12.openSync(logPath, "r");
    const stat = fs12.fstatSync(fd);
    const identity = `${logPath}:${stat.dev}:${stat.ino}`;
    if (tailState.position == null || tailState.path !== logPath) {
      const resumedLog = tailState.path != null && tailState.owner === logOwnerId;
      tailState.position = resumedLog ? 0 : stat.size;
      tailState.path = logPath;
      tailState.owner = logOwnerId;
      tailState.identity = identity;
      tailState.decoder = new StringDecoder("utf8");
      if (!resumedLog) return;
    }
    if (identity !== tailState.identity || stat.size < tailState.position) {
      tailState.position = 0;
      tailState.decoder = new StringDecoder("utf8");
    }
    tailState.identity = identity;
    if (stat.size === tailState.position) return;
    const buffer = Buffer.allocUnsafe(Math.min(64 * 1024, stat.size - tailState.position));
    while (tailState.position < stat.size) {
      const bytes = fs12.readSync(fd, buffer, 0, Math.min(buffer.length, stat.size - tailState.position), tailState.position);
      if (bytes === 0) break;
      tailState.position += bytes;
      const chunk = tailState.decoder.write(buffer.subarray(0, bytes));
      if (chunk.length > 0) deps.stderr?.(chunk);
    }
  } catch (error) {
    const code = getErrnoCode2(error);
    if (code === "ENOENT") return;
    deps.stderr?.(`canon watch: failed to tail ${logPath}: ${errorMessage2(error)}
`);
  } finally {
    if (fd !== void 0) fs12.closeSync(fd);
  }
}
function gatherContext(taskId, deps) {
  if (deps.gatherContextImpl) return deps.gatherContextImpl(taskId);
  return gatherRunContext(taskId, {
    readHeartbeatImpl: deps.readHeartbeatImpl,
    readCanonPidImpl: deps.readCanonPidImpl,
    probeAliveImpl: deps.probeAliveImpl
  });
}
function watchCmd(args2, deps = {}) {
  const exit = deps.exit ?? ((code) => process.exit(code));
  const rawStdout = deps.stdout ?? ((s) => {
    process.stdout.write(s);
  });
  const rawStderr = deps.stderr ?? ((s) => {
    process.stderr.write(s);
  });
  let dotsOpen = false;
  let atLineStart = true;
  const closeDots = () => {
    if (!dotsOpen) return;
    dotsOpen = false;
    atLineStart = true;
    rawStderr("\n");
  };
  const tick = () => {
    if (!dotsOpen && !atLineStart) rawStderr("\n");
    dotsOpen = true;
    atLineStart = false;
    rawStderr(".");
  };
  const noteWrite = (s) => {
    if (s.length > 0) atLineStart = s.endsWith("\n");
  };
  const stdout = (s) => {
    closeDots();
    rawStdout(s);
    noteWrite(s);
  };
  const stderr = (s) => {
    closeDots();
    rawStderr(s);
    noteWrite(s);
  };
  const sleep = deps.sleepImpl ?? sleepSync2;
  const now = deps.nowImpl ?? Date.now;
  const pollIntervalMs = deps.pollIntervalMs ?? WATCH_POLL_INTERVAL_MS;
  const waitTimeoutMs = deps.waitTimeoutMs ?? STOP_WAIT_DEFAULT_MS;
  const isOrchestratorAlive = (pid) => probePidAlive(pid, deps.probeAliveImpl);
  const preScan = preScanArgs(WATCH_ARGS, args2);
  if (preScan.kind === "help") {
    stdout(`${WATCH_USAGE}
`);
    return exit(0);
  }
  const parsed = parseWatchArgs(args2);
  if (parsed.usageError) {
    printUsage(stderr);
    const pointer = preScan.kind === "unknown" ? `
${unknownOptionMessage("watch", preScan.argument).split("\n")[1]}` : "";
    stderr(`canon watch: ${parsed.usageError}${pointer}
`);
    emitSummary(stdout, { state: "usage", reason: "usage_error" });
    return exit(2);
  }
  const taskId = parsed.taskId;
  const timeoutDeadline = parsed.timeoutMs == null ? null : now() + parsed.timeoutMs;
  const tailState = { position: null, decoder: new StringDecoder("utf8") };
  const withinTimeout = () => timeoutDeadline != null && now() >= timeoutDeadline;
  const remainingTimeoutMs = () => {
    if (timeoutDeadline == null) return null;
    return Math.max(0, timeoutDeadline - now());
  };
  const reportTimeout = () => {
    emitSummary(stdout, { state: "timeout", reason: "timeout" });
    return exit(5);
  };
  const reportInitialFailure = (result) => {
    switch (result.kind) {
      case "auto_block":
        emitSummary(stdout, { state: "blocked", reason: "auto_block", phase: result.phase });
        return exit(3);
      case "death":
        stderr(result.reason ? `canon watch: ${result.reason}; run \`canon run ${taskId}\` to resume
` : `canon watch: ${result.hint}
`);
        emitSummary(stdout, { state: result.state, reason: "death" });
        return exit(4);
      case "nothing_to_watch":
        stderr(`canon watch: ${result.hint}
`);
        emitSummary(stdout, { state: result.state, reason: "nothing_to_watch" });
        return exit(2);
      case "read_error":
        stderr(`canon watch: cannot read ${result.file}: ${result.reason}
`);
        stderr(`canon watch: run \`canon task status ${taskId}\` to inspect the task state.
`);
        emitSummary(stdout, { state: "unknown", reason: "read_error" });
        return exit(2);
      case "launch_window":
        stderr(`canon watch: orchestrator is still starting; try again in a moment.
`);
        emitSummary(stdout, { state: result.state, reason: "nothing_to_watch" });
        return exit(2);
      case "ambiguous_pid":
        stderr(
          `canon watch: .canon-pid (${result.canonPid}) and heartbeat pid (${result.heartbeatPid}) are both alive but disagree. Refusing to attach.
`
        );
        stderr(`canon watch: run \`canon task status ${taskId}\` to inspect the task state.
`);
        emitSummary(stdout, { state: result.state, reason: "ambiguous_pid" });
        return exit(2);
      case "live":
        throw new Error("reportInitialFailure called for live result");
    }
  };
  let rememberedPrimaryTaskId = null;
  const rememberPrimary = (observedCtx) => {
    if (observedCtx.heartbeatResult.kind !== "found") return;
    const primaryId = observedCtx.heartbeatResult.record.task_ids[0];
    if (typeof primaryId === "string" && primaryId.length > 0) rememberedPrimaryTaskId = primaryId;
  };
  let ctx = gatherContext(taskId, deps);
  rememberPrimary(ctx);
  if (parsed.untilPhase && phaseSettled(ctx, parsed.untilPhase, isOrchestratorAlive, now())) {
    emitSummary(stdout, {
      state: parsed.untilPhase,
      reason: "until",
      phase: parsed.untilPhase,
      pid: ctx.resolvedPid ?? void 0
    });
    return exit(0);
  }
  const initialAttach = classifyAttach(ctx, taskId, isOrchestratorAlive, now());
  if (initialAttach.kind !== "live" && initialAttach.kind !== "launch_window") {
    return reportInitialFailure(initialAttach);
  }
  let previousPhasePointer = displayedPhasePointer(ctx);
  let previousRerouteCount = rerouteCount(ctx);
  const reportPhasePointer = (pollCtx) => {
    let currentPhase = displayedPhasePointer(pollCtx);
    const holding = currentPhase != null && previousPhasePointer != null && pointerIsMidReviewLoop(pollCtx);
    if (holding) currentPhase = previousPhasePointer;
    const currentRerouteCount = rerouteCount(pollCtx);
    if (previousPhasePointer != null && currentPhase != null && previousPhasePointer !== currentPhase) {
      const humanReroute = currentRerouteCount > previousRerouteCount;
      stderr(`canon watch: phase ${formatPhasePointerTransition(previousPhasePointer, currentPhase, humanReroute)}
`);
    }
    previousPhasePointer = currentPhase;
    if (!holding) previousRerouteCount = currentRerouteCount;
  };
  if (initialAttach.kind === "launch_window") {
    const remaining = remainingTimeoutMs();
    if (remaining != null && remaining <= 0) return reportTimeout();
    const launchTimeout = remaining == null ? waitTimeoutMs : Math.min(waitTimeoutMs, remaining);
    const launchTimeoutCappedByWatch = remaining != null && remaining < waitTimeoutMs;
    const waitResult = waitForHeartbeat(ctx.taskDir, {
      timeoutMs: launchTimeout,
      pollIntervalMs: STOP_WAIT_POLL_INTERVAL_MS,
      readImpl: deps.readHeartbeatImpl,
      sleepImpl: sleep,
      nowImpl: now,
      isStillAlive: () => ctx.canonPid == null ? false : probePidAlive(ctx.canonPid, deps.probeAliveImpl),
      onWaitStart: () => {
        stderr(`canon watch: waiting for orchestrator's first heartbeat tick (up to ${Math.floor(launchTimeout / 1e3)}s)...
`);
      }
    });
    if (waitResult.kind === "found") {
      ctx = gatherContext(taskId, deps);
      rememberPrimary(ctx);
      const postWaitAttach = classifyAttach(ctx, taskId, isOrchestratorAlive, now());
      if (postWaitAttach.kind !== "live") {
        return reportInitialFailure(postWaitAttach);
      }
      previousPhasePointer = displayedPhasePointer(ctx);
      previousRerouteCount = rerouteCount(ctx);
    } else if (waitResult.kind === "pid-died") {
      emitSummary(stdout, { state: "in_progress", reason: "death" });
      return exit(4);
    } else if (waitResult.kind === "timeout") {
      if (launchTimeoutCappedByWatch) {
        return reportTimeout();
      }
      emitSummary(stdout, { state: "launch_window", reason: "launch_window_timeout" });
      return exit(2);
    } else {
      stderr(`canon watch: cannot read ${ctx.heartbeatFile}: ${waitResult.reason}
`);
      emitSummary(stdout, { state: "unknown", reason: "read_error" });
      return exit(2);
    }
  }
  stderr(`canon watch: attached to task '${taskId}' (pid=${ctx.resolvedPid ?? "unknown"})
`);
  if (parsed.follow) tailRunLog(ctx, taskId, { stderr }, tailState, rememberedPrimaryTaskId ?? void 0);
  for (; ; ) {
    if (withinTimeout()) return reportTimeout();
    sleep(pollIntervalMs);
    if (withinTimeout()) return reportTimeout();
    ctx = gatherContext(taskId, deps);
    rememberPrimary(ctx);
    if (parsed.untilPhase && phaseSettled(ctx, parsed.untilPhase, isOrchestratorAlive, now())) {
      emitSummary(stdout, {
        state: parsed.untilPhase,
        reason: "until",
        phase: parsed.untilPhase,
        pid: ctx.resolvedPid ?? void 0
      });
      return exit(0);
    }
    const liveResult = classifyAttach(ctx, taskId, isOrchestratorAlive, now());
    if (liveResult.kind === "live") {
      reportPhasePointer(ctx);
      const heartbeatAgeMs = now() - (ctx.heartbeatResult.kind === "found" ? ctx.heartbeatResult.record.last_update_ms : now());
      if (heartbeatAgeMs > HEARTBEAT_INTERVAL_MS) {
        stderr(`canon watch: heartbeat ${formatAge(heartbeatAgeMs)} ago
`);
      } else {
        tick();
      }
      if (parsed.follow) tailRunLog(ctx, taskId, { stderr }, tailState, rememberedPrimaryTaskId ?? void 0);
      continue;
    }
    if (liveResult.kind === "read_error") {
      stderr(`canon watch: cannot read ${liveResult.file}: ${liveResult.reason}
`);
      emitSummary(stdout, { state: "unknown", reason: "read_error" });
      return exit(2);
    }
    if (liveResult.kind === "ambiguous_pid") {
      stderr(
        `canon watch: .canon-pid (${liveResult.canonPid}) and heartbeat pid (${liveResult.heartbeatPid}) are both alive but disagree. Refusing to attach.
`
      );
      emitSummary(stdout, { state: liveResult.state, reason: "ambiguous_pid" });
      return exit(2);
    }
    if (orchestratorStillProgressing(ctx, isOrchestratorAlive, now())) {
      reportPhasePointer(ctx);
      if (ctx.heartbeatResult.kind === "found") {
        stderr(`canon watch: heartbeat ${formatAge(now() - ctx.heartbeatResult.record.last_update_ms)} ago
`);
      } else {
        tick();
      }
      if (parsed.follow) tailRunLog(ctx, taskId, { stderr }, tailState, rememberedPrimaryTaskId ?? void 0);
      continue;
    }
    stderr("canon watch: orchestrator appears idle; re-reading status.json after a grace interval...\n");
    sleep(pollIntervalMs);
    if (withinTimeout()) return reportTimeout();
    const freshCtx = gatherContext(taskId, deps);
    rememberPrimary(freshCtx);
    if (parsed.untilPhase && phaseSettled(freshCtx, parsed.untilPhase, isOrchestratorAlive, now())) {
      emitSummary(stdout, {
        state: parsed.untilPhase,
        reason: "until",
        phase: parsed.untilPhase,
        pid: freshCtx.resolvedPid ?? void 0
      });
      return exit(0);
    }
    const idleResult = classifyIdle(freshCtx, taskId, isOrchestratorAlive, now(), rememberedPrimaryTaskId ?? void 0);
    if (idleResult.kind === "live") {
      reportPhasePointer(freshCtx);
      if (parsed.follow) tailRunLog(freshCtx, taskId, { stderr }, tailState, rememberedPrimaryTaskId ?? void 0);
      continue;
    }
    if (idleResult.kind === "death" && idleResult.reason) {
      stderr(`canon watch: ${idleResult.reason}; run \`canon run ${taskId}\` to resume
`);
    }
    emitSummary(stdout, summarizeIdle(idleResult));
    switch (idleResult.kind) {
      case "checkpoint":
      case "complete":
      case "step_done":
        return exit(0);
      case "auto_block":
        return exit(3);
      case "death":
        return exit(4);
      case "ambiguous_pid":
        stderr(
          `canon watch: .canon-pid (${idleResult.canonPid}) and heartbeat pid (${idleResult.heartbeatPid}) are both alive but disagree. Refusing to attach.
`
        );
        return exit(2);
      case "read_error":
        stderr(`canon watch: cannot read ${idleResult.file}: ${idleResult.reason}
`);
        return exit(2);
    }
  }
}

// src/task/index.ts
import { spawnSync as spawnSync9 } from "child_process";
import fs17 from "fs";
import path17 from "path";

// src/orchestrator/canon-snapshot.ts
import { spawnSync as spawnSync7 } from "child_process";
import fs13 from "fs";
import path13 from "path";
var CANON_UPSTREAM_REPO = "tstraub89/canon-ai";
function isInstalledSourcePath(sourcePath) {
  return sourcePath.includes("/node_modules/") || sourcePath.includes("\\node_modules\\") || sourcePath.includes("/_npx/") || sourcePath.includes("\\_npx\\");
}
function resolveCanonVersion(explicit) {
  return explicit ?? "3.28.0" ?? "dev";
}
function resolveOrchestratorCommit(repoRoot, upstreamCommit, runGitAt) {
  const ownToplevel = captureGitOutput(repoRoot, ["rev-parse", "--show-toplevel"], runGitAt);
  if (!ownToplevel) return upstreamCommit;
  const parentDir = path13.dirname(repoRoot);
  const parentToplevel = captureGitOutput(parentDir, ["rev-parse", "--show-toplevel"], runGitAt);
  if (!parentToplevel) return upstreamCommit;
  if (path13.resolve(parentToplevel) === path13.resolve(ownToplevel)) {
    return upstreamCommit;
  }
  return captureGitOutput(path13.resolve(parentToplevel), ["rev-parse", "HEAD"], runGitAt) || upstreamCommit;
}
function defaultRunCommand(command2, args2) {
  const result = spawnSync7(command2, args2, {
    cwd: REPO_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  if (result.error) {
    return { ok: false, stdout: "", stderr: result.error.message };
  }
  return {
    ok: result.status === 0,
    stdout: (result.stdout ?? "").trim(),
    stderr: (result.stderr ?? "").trim()
  };
}
function captureGitOutput(cwd, args2, runGitAt) {
  const result = runGitAt(cwd, ...args2);
  return result.ok ? result.stdout.trim() : "";
}
function captureVersion(command2, runCommand) {
  const result = runCommand(command2, ["--version"]);
  if (!result.ok) return "<unavailable>";
  const version = result.stdout.trim();
  return version.length > 0 ? version : "<unavailable>";
}
function captureCanonSnapshot(repoRoot = REPO_ROOT, options = {}) {
  const runGitAt = options.runGitAt ?? gitSafeAt;
  const runCommand = options.runCommand ?? defaultRunCommand;
  const canonSourcePath = options.canonSourcePath ?? __dirname;
  const isInstalled = isInstalledSourcePath(canonSourcePath);
  const superprojectWorkingTree = captureGitOutput(repoRoot, ["rev-parse", "--show-superproject-working-tree"], runGitAt);
  const drivingCommit = captureGitOutput(repoRoot, ["rev-parse", "HEAD"], runGitAt) || "<unavailable>";
  const hostCommit = superprojectWorkingTree ? captureGitOutput(path13.resolve(superprojectWorkingTree), ["rev-parse", "HEAD"], runGitAt) || "<unavailable>" : null;
  let upstreamCommit;
  let orchestratorCommit;
  if (isInstalled) {
    upstreamCommit = "<unavailable>";
    orchestratorCommit = hostCommit ?? drivingCommit;
  } else if (superprojectWorkingTree) {
    upstreamCommit = drivingCommit;
    orchestratorCommit = hostCommit ?? "<unavailable>";
  } else {
    upstreamCommit = drivingCommit;
    orchestratorCommit = resolveOrchestratorCommit(repoRoot, upstreamCommit, runGitAt);
  }
  const envUpstreamRepo = process.env.CANON_UPSTREAM_REPO?.trim();
  const upstreamRepo = envUpstreamRepo ? envUpstreamRepo : CANON_UPSTREAM_REPO;
  return {
    upstream_repo: upstreamRepo,
    upstream_commit: upstreamCommit,
    orchestrator_commit: orchestratorCommit,
    canon_version: resolveCanonVersion(options.canonVersion),
    codex_cli: captureVersion("codex", runCommand),
    claude_code: captureVersion("claude", runCommand)
  };
}
function applyCanonSnapshot(status, canon) {
  const next = {
    ...status,
    canon,
    updated: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)
  };
  next.status = deriveTopLevelStatus(next);
  return next;
}
function refreshCanonSnapshotAtPath(statusFilePath, options = {}) {
  const status = JSON.parse(fs13.readFileSync(statusFilePath, "utf8"));
  const canon = captureCanonSnapshot(REPO_ROOT, options);
  const next = applyCanonSnapshot(status, canon);
  const serialized = `${JSON.stringify(next, null, 2)}
`;
  const current = fs13.readFileSync(statusFilePath, "utf8");
  if (current !== serialized) {
    fs13.writeFileSync(statusFilePath, serialized, "utf8");
  }
  return canon;
}

// src/orchestrator/review-archive.ts
import fs16 from "fs";
import path16 from "path";

// src/task/templates.ts
import fs14 from "fs";
import path14 from "path";
function tasksRoot(projectRoot) {
  return tasksDir(projectRoot);
}
function templatesRoot(projectRoot) {
  return templatesDir(projectRoot);
}
function taskTemplateOverrideRoot(projectRoot) {
  return path14.join(tasksRoot(projectRoot), "_templates");
}
function resolveTaskTemplateSource(basename2, projectRoot = resolveProjectRoot()) {
  const override = path14.join(taskTemplateOverrideRoot(projectRoot), basename2);
  if (fs14.existsSync(override)) return override;
  const managed = path14.join(templatesRoot(projectRoot), basename2);
  return fs14.existsSync(managed) ? managed : null;
}
function renderTaskTemplate(source, taskId, title) {
  return fs14.readFileSync(source, "utf8").replaceAll("[TASK-ID]", taskId).replaceAll("[Title]", title);
}
function scaffoldTaskArtifact(taskDir, basename2, taskId, title) {
  const source = resolveTaskTemplateSource(basename2);
  if (!source) return null;
  fs14.writeFileSync(path14.join(taskDir, basename2), renderTaskTemplate(source, taskId, title), "utf8");
  return source;
}
function isPristineTaskArtifact(content, basename2, taskId, title) {
  if (content.includes("[TASK-ID]")) return true;
  const source = resolveTaskTemplateSource(basename2);
  if (!source) return false;
  try {
    return content === renderTaskTemplate(source, taskId, title);
  } catch {
    return false;
  }
}

// src/orchestrator/validation.ts
import { spawnSync as spawnSync8 } from "child_process";
import fs15 from "fs";
import path15 from "path";

// src/orchestrator/followups.ts
var TEMPLATE_PLACEHOLDER_CATEGORY = "(category)";
function classifyTracked(cell) {
  const raw = cell.replace(/^[\s`]+|[\s`]+$/g, "");
  const value = raw.toLowerCase();
  if (value === "dropped") return "dropped";
  if (value === "post-ship") return "post-ship";
  if (/^https?:\/\/\S+$/.test(value) || /^#\d+$/.test(value) || /^\[[^\]]+\]\([^\s)]+\)$/.test(value) || value.startsWith("task:") && isValidTaskId(raw.slice("task:".length))) return "tracked";
  return "untracked";
}
function parseFollowups(markdown) {
  const { lines, hidden, headings } = scanSpecManifest(markdown);
  const heading = headings.filter((candidate) => candidate.level === 2 && /^## follow-ups\s*$/i.test(candidate.text)).at(-1);
  if (!heading) return { kind: "missing" };
  const start = heading.index + 1;
  const end = headings.find((candidate) => candidate.index > heading.index && candidate.level <= 2)?.index ?? lines.length;
  const blocks = scanTableBlocks(lines, hidden, start, end);
  if (blocks.length > 1) return { kind: "unparseable", reason: "more than one table" };
  const visibleBody = lines.slice(start, end).filter((_, offset) => !hidden[start + offset]).map((line) => line.trim()).filter(Boolean);
  if (blocks.length === 0) {
    if (visibleBody.length === 1 && /^none\.?$/i.test(visibleBody[0] ?? "")) return { kind: "rows", rows: [] };
    if (visibleBody.some((line) => /^none\.?$/i.test(line))) {
      return { kind: "unparseable", reason: "`None.` must be the only visible content line" };
    }
    return { kind: "unparseable", reason: "no table and no `None.` line" };
  }
  const [block] = blocks;
  const expectedHeader = ["category", "follow-up", "tracked"];
  if (block.header.cells.map((cell) => cell.toLowerCase()).join("\0") !== expectedHeader.join("\0")) {
    return { kind: "unparseable", reason: `table header on line ${block.header.line} must be Category / Follow-up / Tracked` };
  }
  if (!block.hasSeparator) {
    return { kind: "unparseable", reason: `table on line ${block.header.line} has no separator row` };
  }
  for (const row of block.rows) {
    if (row.cells.length !== 3) {
      return {
        kind: "unparseable",
        reason: `line ${row.line} has ${row.cells.length} cells, expected 3 (escape a literal pipe as \\|)`
      };
    }
  }
  if (visibleBody.some((line) => /^none\.?$/i.test(line))) {
    return { kind: "unparseable", reason: "a `None.` line cannot appear with a table" };
  }
  const placeholder = block.rows.find((row) => row.cells[0] === TEMPLATE_PLACEHOLDER_CATEGORY);
  if (placeholder) {
    return {
      kind: "unparseable",
      reason: `line ${placeholder.line} is the template's placeholder row; replace it with real rows or write \`None.\` alone`
    };
  }
  return {
    kind: "rows",
    rows: block.rows.map(({ cells }) => ({ category: cells[0], text: cells[1], tracked: classifyTracked(cells[2]) }))
  };
}
function followupsProblem(markdown) {
  const parsed = parseFollowups(markdown);
  if (parsed.kind === "rows") return null;
  if (parsed.kind === "missing") {
    return "done.md has no `## Follow-ups` section. Add it after `## Open Questions` with a `| Category | Follow-up | Tracked |` table, or the line `None.` alone";
  }
  return `done.md \`## Follow-ups\` cannot be parsed: ${parsed.reason}`;
}

// src/orchestrator/validation.ts
function computeLatestValidationResults(handoffContent) {
  const latest = /* @__PURE__ */ new Map();
  const baseline = parseTable(handoffContent, "Validation Outcomes");
  for (const row of baseline) {
    const check = (row["Check"] ?? "").trim();
    if (!check) continue;
    latest.set(normalizeCheckLabel(check), {
      check,
      result: row["Result"] ?? "",
      notes: row["Notes"] ?? ""
    });
  }
  const iterationBodies = extractSectionBodies(handoffContent, /^## Iteration\b/);
  for (const body of iterationBodies) {
    const reruns = parseRepeatedTablesH3(body, ["Re-run validation (only checks that re-ran)", "Re-run validation"]);
    for (const row of reruns) {
      const check = (row["Check"] ?? "").trim();
      if (!check) continue;
      latest.set(normalizeCheckLabel(check), {
        check,
        result: row["Result"] ?? "",
        notes: row["Notes"] ?? ""
      });
    }
  }
  return latest;
}
function normalizeCheckLabel(value) {
  return value.trim();
}
function sliceRerouteRoundSection(content, label, round) {
  const lines = content.split("\n");
  const scanned = scanMarkdownLines(lines);
  const start = lastLiveHeading(lines, scanned, rerouteRoundHeadingRe(label, round));
  if (start === -1) return null;
  const end = lines.findIndex((line, i) => i > start && scanned[i].headingVisible && /^#{1,2}[ \t]+\S/.test(line));
  return lines.slice(start, end === -1 ? lines.length : end).join("\n");
}
function rerouteRoundHeadingRe(label, round) {
  const esc = label.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[ \t]+/g, "[ \\t]+");
  return round >= 2 ? new RegExp(`^#{2,6}[ \\t]+${esc}[ \\t]+Round[ \\t]+${round}[ \\t]*$`, "i") : new RegExp(`^#{2,6}[ \\t]+${esc}[ \\t]*$`, "i");
}
function lastLiveHeading(lines, scanned, heading) {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (scanned[i].headingVisible && heading.test(lines[i])) return i;
  }
  return -1;
}
function scanMarkdownLines(lines) {
  let fence;
  let inComment = false;
  return lines.map((line) => {
    const marker = /^\s*(`{3,}|~{3,})(.*)$/.exec(line.replace(/\r$/, ""));
    const validMarker = marker && (!marker[1].startsWith("`") || !marker[2].includes("`"));
    if (fence) {
      if (validMarker && marker[1].startsWith(fence.marker)) {
        if (marker[2].trim() === "") {
          fence.depth -= 1;
          if (fence.depth === 0) fence = void 0;
        } else if (marker[1] === fence.marker) {
          fence.depth += 1;
        }
      }
      return { headingVisible: false, text: line };
    }
    if (!inComment && validMarker) {
      fence = { marker: marker[1], depth: 1 };
      return { headingVisible: false, text: line };
    }
    const wasInComment = inComment;
    const tokens = [...line.matchAll(/`+|<!--|-->/g)];
    let text = "";
    let visibleFrom = 0;
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (inComment) {
        if (token[0] === "-->") {
          inComment = false;
          visibleFrom = token.index + token[0].length;
        }
      } else if (token[0] === "<!--") {
        text += line.slice(visibleFrom, token.index);
        inComment = true;
      } else if (token[0].startsWith("`")) {
        const close = tokens.findIndex((candidate, j) => j > i && candidate[0] === token[0]);
        if (close !== -1) i = close;
      }
    }
    if (!inComment) text += line.slice(visibleFrom);
    return { headingVisible: !wasInComment && !inComment, text };
  });
}
function checkRerouteEvidence(phase, artifactContent, status) {
  if (phase !== "spec_review" && phase !== "plan") return { reroute: false };
  const impl = status.phases?.implement;
  const rerouted = typeof impl === "object" && impl !== null ? impl.rerouted : void 0;
  if (rerouted !== void 0 && typeof rerouted !== "boolean") {
    return { reroute: true, ok: false, reason: "cannot determine reroute state \u2014 status.phases.implement.rerouted is present but not a boolean" };
  }
  if (rerouted !== true) return { reroute: false };
  const rerouteExempt = impl.reroute_exempt;
  if (rerouteExempt === true) return { reroute: false };
  const round = impl.reroute_count;
  if (typeof round !== "number" || round < 1) {
    return { reroute: true, ok: false, reason: "reroute in progress but reroute_count is missing/invalid (<1) \u2014 cannot determine the amendment round" };
  }
  if (phase === "spec_review") {
    const section = sliceRerouteRoundSection(artifactContent, "Amendment Review", round);
    if (section === null) {
      const expected = round >= 2 ? `## Amendment Review Round ${round}` : "## Amendment Review";
      return { reroute: true, ok: false, reason: `no \`${expected}\` section \u2014 a fresh amendment review for round ${round} is required (the original review does not count)` };
    }
    const verdict = extractCheckedVerdict(section);
    if (!verdict) return { reroute: true, ok: false, reason: `the round-${round} Amendment Review section has no checked verdict box` };
    return { reroute: true, ok: true, verdict };
  }
  if (sliceRerouteRoundSection(artifactContent, "Reroute Plan", round) === null) {
    const expected = round >= 2 ? `## Reroute Plan Round ${round}` : "## Reroute Plan";
    return { reroute: true, ok: false, reason: `no \`${expected}\` section \u2014 the reroute plan delta for round ${round} is required` };
  }
  return { reroute: true, ok: true };
}
function isHumanPendingResult(result) {
  return /^human[_ -]?pending\b/i.test(result.trim());
}
function countHumanPendingChecks(handoffContent) {
  const latest = computeLatestValidationResults(handoffContent);
  const pending = [];
  for (const row of latest.values()) {
    if (isHumanPendingResult(row.result)) pending.push({ check: row.check, notes: row.notes });
  }
  return pending;
}
function hasHumanPendingWaiver(doneContent) {
  return /^\s*acknowledged\s*:/im.test(doneContent);
}
var DONE_MD_TEMPLATE_SENTINELS = [
  "[TASK-ID]",
  "One paragraph, plain English. No code jargon.",
  "`<path>` \u2014 brief note"
];
function isTemplateUnfilled(content) {
  if (content === null) return true;
  return content.includes("[TASK-ID]");
}
function isPlanTemplateUnfilled(content, taskId, title = "") {
  return content === null || content.trim() === "" || isPristineTaskArtifact(content, "plan.md", taskId, title);
}
function isDoneMdTemplate(donePath) {
  let content;
  try {
    content = fs15.readFileSync(donePath, "utf8");
  } catch {
    return true;
  }
  return DONE_MD_TEMPLATE_SENTINELS.some((s) => content.includes(s));
}
function extractCheckedVerdict(content) {
  const roundBodies = extractSectionBodies(content, /^## Round\b/);
  const scope = roundBodies.length > 0 ? roundBodies[roundBodies.length - 1] : content;
  if (/^- \[x\] (?:\*\*)?Approved with nits(?:\*\*)?(?:\s|$)/mi.test(scope)) return "approved_with_nits";
  if (/^- \[x\] (?:\*\*)?Approved(?:\*\*)?(?:\s|$)/mi.test(scope)) return "approved";
  if (/^- \[x\] (?:\*\*)?Changes requested(?:\*\*)?(?:\s|$)/mi.test(scope)) return "changes_requested";
  if (/^- \[x\] (?:\*\*)?Needs re-review(?:\*\*)?(?:\s|$)/mi.test(scope)) return "needs_re_review";
  if (/^- \[x\] (?:\*\*)?Spec gap(?:\*\*)?(?:\s|$)/mi.test(scope)) return "spec_gap";
  return null;
}
var PHASE_GATE_CONFIG = {
  spec: { artifactName: "spec.md" },
  spec_review: { artifactName: "spec-review.md", requiresVerdict: true, verdictMustMatchArtifact: true },
  plan: { artifactName: "plan.md" },
  implement: { artifactName: "handoff.md" },
  code_review: { artifactName: "review.md", requiresVerdict: true, verdictMustMatchArtifact: true },
  qa: { artifactName: "done.md", customTemplateCheck: isDoneMdTemplate },
  // human_review's gate logic lives in checkPhaseGate's switch below — it
  // can't be expressed by the standard artifact/verdict config because the
  // rule cross-references handoff.md (validation outcomes) + done.md
  // (waiver text).
  human_review: {}
};
function resolveTaskDirForValidation(taskId, taskDirOverride) {
  return taskDirOverride ? path15.join(taskDirOverride, taskId) : taskDirFor(taskId);
}
function checkPhaseGate(taskId, phase, verdict, taskDirOverride) {
  const config3 = PHASE_GATE_CONFIG[phase];
  const taskDir = resolveTaskDirForValidation(taskId, taskDirOverride);
  if (config3.artifactName) {
    const artifactPath = path15.join(taskDir, config3.artifactName);
    let content;
    try {
      content = fs15.readFileSync(artifactPath, "utf8");
    } catch {
      return { ok: false, reason: `${config3.artifactName} is missing for phase '${phase}'` };
    }
    const isTemplate = config3.customTemplateCheck ? config3.customTemplateCheck(artifactPath) : isTemplateUnfilled(content);
    const templateReason = `${config3.artifactName} is still the unfilled template for phase '${phase}'`;
    if (isTemplate) {
      return { ok: false, reason: templateReason };
    }
    if (phase === "qa") {
      const problem = followupsProblem(content);
      if (problem) {
        return {
          ok: false,
          reason: `${problem}. Fix done.md, then rerun \`canon task phase ${taskId} qa done\`.`
        };
      }
    }
    if (phase === "spec") {
      const issues = lintSpecManifest(content);
      if (issues.length > 0) return { ok: false, reason: `${formatManifestLintIssues(issues)}
Fix the \`### Affected Files\` table in spec.md, then rerun \`canon task phase ${taskId} spec done\`.` };
    }
    let rerouteEv = { reroute: false };
    if (phase === "spec_review" || phase === "plan") {
      let statusRaw;
      try {
        statusRaw = fs15.readFileSync(path15.join(taskDir, "status.json"), "utf8");
      } catch {
        return { ok: false, reason: `cannot determine reroute state for '${phase}': status.json in ${taskDir} is missing or unreadable` };
      }
      let st;
      try {
        st = JSON.parse(statusRaw);
      } catch {
        return { ok: false, reason: `cannot determine reroute state for '${phase}': status.json in ${taskDir} is unparseable` };
      }
      if (phase === "plan" && !isPlanCombined(st) && isPlanTemplateUnfilled(content, taskId, typeof st?.title === "string" ? st.title : void 0)) {
        return { ok: false, reason: templateReason };
      }
      rerouteEv = checkRerouteEvidence(phase, content, st);
      if (rerouteEv.reroute && !rerouteEv.ok) {
        return { ok: false, reason: `${config3.artifactName}: ${rerouteEv.reason}` };
      }
    }
    if (config3.verdictMustMatchArtifact) {
      if (!verdict) {
        return { ok: false, reason: `phase '${phase}' requires a verdict argument; none provided` };
      }
      const extracted = rerouteEv.reroute && rerouteEv.ok ? rerouteEv.verdict : extractCheckedVerdict(content);
      const scopeLabel = rerouteEv.reroute && rerouteEv.ok ? `${config3.artifactName} reroute amendment-review section` : config3.artifactName;
      if (!extracted) {
        return { ok: false, reason: `${scopeLabel} has no checked verdict checkbox` };
      }
      if (extracted !== verdict) {
        return { ok: false, reason: `verdict mismatch: status.json wants '${verdict}', ${scopeLabel} has '${extracted}'` };
      }
    }
  }
  if (config3.requiresVerdict && !config3.verdictMustMatchArtifact) {
    if (!verdict) {
      return { ok: false, reason: `phase '${phase}' requires a verdict argument; none provided` };
    }
  }
  if (phase === "human_review") {
    const handoffPath = path15.join(taskDir, "handoff.md");
    let handoffContent;
    try {
      handoffContent = fs15.readFileSync(handoffPath, "utf8");
    } catch {
      return { ok: false, reason: `closing human_review requires a handoff.md \u2014 none found in ${taskDir}` };
    }
    const pending = countHumanPendingChecks(handoffContent);
    if (pending.length === 0) return { ok: true };
    const donePath = path15.join(taskDir, "done.md");
    let doneContent = "";
    try {
      doneContent = fs15.readFileSync(donePath, "utf8");
    } catch {
    }
    if (hasHumanPendingWaiver(doneContent)) return { ok: true };
    const list = pending.map((p) => `    - ${p.check}${p.notes ? ` (${p.notes})` : ""}`).join("\n");
    return {
      ok: false,
      reason: `human_review cannot close with ${pending.length} unresolved human_pending check${pending.length === 1 ? "" : "s"}:
${list}
  Resolve: either run the check and update its row in handoff.md to Pass/Fail, or add an explicit waiver to done.md (a line beginning with "Acknowledged: ...") documenting the deferral and rationale.`
    };
  }
  return { ok: true };
}
function parseHandoffChangesRows(taskId) {
  const handoffPath = path15.join(taskDirFor(taskId), "handoff.md");
  let content;
  try {
    content = fs15.readFileSync(handoffPath, "utf8");
  } catch {
    return { files: [], malformed: [] };
  }
  const files = /* @__PURE__ */ new Set();
  const malformed = [];
  const tables = [
    parseTable(content, "Changes"),
    ...extractSectionBodies(content, /^## Iteration\b/).map((body) => parseTableH3(body, "Changes"))
  ];
  for (const rows of tables) {
    for (const row of rows) {
      const firstColumn = Object.values(row)[0] ?? "";
      if (!firstColumn.trim()) continue;
      const result = parseHandoffPathCell(firstColumn);
      for (const filePath of result.paths) files.add(filePath);
      for (const entry of result.malformed) {
        malformed.push({ cell: firstColumn.trim(), reason: entry.reason });
      }
    }
  }
  return { files: [...files], malformed };
}
function matchPathTokenAt(value, start) {
  if (value[start] === "`") {
    const close = value.indexOf("`", start + 1);
    if (close === -1) return null;
    return { label: value.slice(start + 1, close), end: close + 1 };
  }
  if (value[start] !== "[") return null;
  const labelClose = value.indexOf("]", start + 1);
  if (labelClose === -1 || value[labelClose + 1] !== "(") return null;
  const end = matchLinkTail(value, labelClose + 2);
  if (end === null) return null;
  return { label: value.slice(start + 1, labelClose), end };
}
function matchLinkTail(value, tailStart) {
  let cursor = tailStart;
  if (value[cursor] === "<") {
    cursor += 1;
    const destStart = cursor;
    let closed = false;
    while (cursor < value.length) {
      if (value[cursor] === "\\") {
        cursor += 2;
      } else if (value[cursor] === ">") {
        closed = true;
        break;
      } else {
        cursor += 1;
      }
    }
    if (!closed || cursor === destStart) return null;
    cursor += 1;
  } else {
    const destStart = cursor;
    let depth = 0;
    while (cursor < value.length) {
      const ch = value[cursor];
      if (ch === "\\") {
        cursor += 2;
      } else if (ch === "(") {
        depth += 1;
        cursor += 1;
      } else if (ch === ")" && depth > 0) {
        depth -= 1;
        cursor += 1;
      } else if (ch === ")" || (ch === " " || ch === "	") && depth === 0) {
        break;
      } else {
        cursor += 1;
      }
    }
    if (depth !== 0 || cursor === destStart) return null;
  }
  let sawWhitespace = false;
  while (value[cursor] === " " || value[cursor] === "	") {
    cursor += 1;
    sawWhitespace = true;
  }
  if (value[cursor] === ")") return cursor + 1;
  if (!sawWhitespace) return null;
  const open = value[cursor];
  if (open !== '"' && open !== "'" && open !== "(") return null;
  cursor += 1;
  if (open === "(") {
    let depth = 1;
    while (cursor < value.length && depth > 0) {
      if (value[cursor] === "\\") {
        cursor += 2;
      } else if (value[cursor] === "(") {
        depth += 1;
        cursor += 1;
      } else if (value[cursor] === ")") {
        depth -= 1;
        cursor += 1;
      } else {
        cursor += 1;
      }
    }
    if (depth !== 0) return null;
  } else {
    let closed = false;
    while (cursor < value.length) {
      if (value[cursor] === "\\") {
        cursor += 2;
      } else if (value[cursor] === open) {
        closed = true;
        cursor += 1;
        break;
      } else {
        cursor += 1;
      }
    }
    if (!closed) return null;
  }
  while (value[cursor] === " " || value[cursor] === "	") cursor += 1;
  if (value[cursor] !== ")") return null;
  return cursor + 1;
}
function findPathToken(value) {
  for (let start = 0; start < value.length; start += 1) {
    const token = matchPathTokenAt(value, start);
    if (token) return { token, start };
  }
  return null;
}
function parseHandoffPathCell(cell) {
  const trimmed = cell.trim();
  const structuralFailure = (reason) => ({
    paths: [],
    malformed: [{ token: trimmed, reason }]
  });
  if (!trimmed) return structuralFailure("empty cell");
  const first = matchPathTokenAt(trimmed, 0);
  if (!first) {
    const embedded = findPathToken(trimmed);
    if (embedded?.token && trimmed[embedded.start] === "`") {
      return structuralFailure(
        `backticked path must be at the start of the cell, optionally followed by an annotation \u2014 got: ${snippet(trimmed)}`
      );
    }
    if (embedded?.token) {
      return structuralFailure(
        `markdown link must be at the start of the cell \u2014 got: ${snippet(trimmed)}`
      );
    }
    return structuralFailure(
      `no recognized path \u2014 first column must be \`backtick-path\` or [markdown-link](url): ${snippet(trimmed)}`
    );
  }
  const tokens = [first];
  let position = first.end;
  for (; ; ) {
    const separator = /^\s*,\s*/.exec(trimmed.slice(position));
    if (!separator) break;
    const nextStart = position + separator[0].length;
    const next = matchPathTokenAt(trimmed, nextStart);
    if (!next) {
      return structuralFailure(
        `comma must be followed by another path token \u2014 got: ${snippet(trimmed)}`
      );
    }
    tokens.push(next);
    position = next.end;
  }
  const remainder = trimmed.slice(position);
  const extra = findPathToken(remainder);
  if (extra) {
    if (remainder.trimStart().startsWith("`") || remainder.trimStart().startsWith("[")) {
      return structuralFailure(
        `path tokens must be comma-separated \u2014 got: ${snippet(trimmed)}`
      );
    }
    return structuralFailure(
      `extra path token found \u2014 extra paths must be comma-joined, not left as prose or trailing annotation: ${snippet(trimmed)}`
    );
  }
  if (remainder && !/^\s/.test(remainder)) {
    return structuralFailure(
      `trailing annotation must be separated from the last path token by whitespace \u2014 got: ${snippet(trimmed)}`
    );
  }
  const paths = [];
  const malformed = [];
  for (const token of tokens) {
    const extracted = token.label.trim();
    const result = validateExtractedPath(extracted);
    if (result.kind === "ok") {
      paths.push(result.path);
    } else {
      malformed.push({ token: extracted, reason: result.reason });
    }
  }
  return { paths, malformed };
}
function snippet(value) {
  return value.length > 80 ? `${value.slice(0, 77)}...` : value;
}
function validateExtractedPath(extracted) {
  if (!extracted) return { kind: "malformed", reason: "empty path inside backticks/link" };
  if (/[*?]/.test(extracted)) {
    return {
      kind: "malformed",
      reason: `wildcard not allowed in '${extracted}' \u2014 list each file explicitly so the diff\u2192handoff check can match`
    };
  }
  if (extracted.includes("<") || extracted.includes(">")) {
    return {
      kind: "malformed",
      reason: `template placeholder left unfilled in '${extracted}' \u2014 replace with a real file path`
    };
  }
  if (/^([a-zA-Z]:)?[\\/]/.test(extracted)) {
    return {
      kind: "malformed",
      reason: `absolute path '${extracted}' not allowed \u2014 handoff paths must be repo-relative`
    };
  }
  if (extracted.split(/[\\/]/).includes("..")) {
    return {
      kind: "malformed",
      reason: `parent-directory traversal in '${extracted}' not allowed \u2014 handoff paths must be repo-relative`
    };
  }
  return { kind: "ok", path: extracted };
}
var HANDOFF_DIFF_EXEMPT_PATHS = new Set(PIPELINE_TELEMETRY_FILES);
function isPipelineOwnedTaskArtifact(filePath, taskIds) {
  return taskIds.some((id) => filePath === `tasks/${id}` || filePath.startsWith(`tasks/${id}/`));
}
var HANDOFF_COVERAGE_SURFACES = "the baseline '## Changes' table and '### Changes' tables inside '## Iteration' sections";
function verifyHandoffAgainstDiffFromData(taskIds, inputs) {
  const renamePairs = inputs.renamePairs ?? [];
  const gitIgnored = inputs.gitIgnoredHandoffFiles ?? /* @__PURE__ */ new Set();
  const coveredPaths = new Set(inputs.diffFiles);
  for (const [oldPath, newPath] of renamePairs) {
    coveredPaths.add(oldPath);
    coveredPaths.add(newPath);
  }
  const handoffFilesByTask = /* @__PURE__ */ new Map();
  const bundleHandoffFiles = /* @__PURE__ */ new Set();
  for (const taskId of taskIds) {
    const files = inputs.handoffFilesByTask.get(taskId) ?? [];
    handoffFilesByTask.set(taskId, files);
    for (const filePath of files) bundleHandoffFiles.add(filePath);
  }
  const issues = [];
  for (const taskId of taskIds) {
    const files = handoffFilesByTask.get(taskId) ?? [];
    for (const filePath of files) {
      if (gitIgnored.has(filePath)) continue;
      if (isPipelineOwnedTaskArtifact(filePath, [taskId])) continue;
      if (!coveredPaths.has(filePath)) {
        issues.push(`[${taskId}] handoff\u2192diff: ${filePath} listed in handoff but not in diff \u2014 it has no committed change against the task base. If it was untouched or rewritten with identical content, drop the row`);
      }
    }
  }
  const nearMiss = (filePath) => {
    const found = inputs.unscannedTableHits?.get(filePath) ?? [];
    return found.length > 0 ? ` \u2014 a row for it exists under ${found.join(" and ")}, which this check does not scan` : "";
  };
  let missingCoverage = false;
  for (const filePath of inputs.diffFiles) {
    if (HANDOFF_DIFF_EXEMPT_PATHS.has(filePath)) continue;
    if (isPipelineOwnedTaskArtifact(filePath, taskIds)) continue;
    if (bundleHandoffFiles.has(filePath)) continue;
    missingCoverage = true;
    issues.push(`diff\u2192handoff: ${filePath} in diff but not in any bundle handoff${nearMiss(filePath)}`);
  }
  for (const [oldPath, newPath] of renamePairs) {
    if (HANDOFF_DIFF_EXEMPT_PATHS.has(oldPath) && HANDOFF_DIFF_EXEMPT_PATHS.has(newPath)) continue;
    if (isPipelineOwnedTaskArtifact(oldPath, taskIds) || isPipelineOwnedTaskArtifact(newPath, taskIds)) continue;
    if (bundleHandoffFiles.has(oldPath) || bundleHandoffFiles.has(newPath)) continue;
    missingCoverage = true;
    issues.push(`diff\u2192handoff: rename ${oldPath} \u2192 ${newPath} \u2014 neither path in any bundle handoff${nearMiss(newPath) || nearMiss(oldPath)}`);
  }
  if (missingCoverage) {
    issues.push(
      `diff\u2192handoff: coverage rows are read only from ${HANDOFF_COVERAGE_SURFACES} \u2014 rows under any other heading or column layout are invisible to this check.`
    );
  }
  return issues;
}
function parseDiffNameStatus(stdout) {
  const diffFiles = [];
  const renamePairs = [];
  for (const line of stdout.split("\n")) {
    if (!line.trim()) continue;
    const parts = line.split("	");
    const status = parts[0];
    if ((status.startsWith("R") || status.startsWith("C")) && parts.length >= 3) {
      renamePairs.push([parts[1], parts[2]]);
    } else if (parts.length >= 2) {
      diffFiles.push(parts[1]);
    }
  }
  return { diffFiles, renamePairs };
}
function lintSpecManifest(markdown) {
  const scan = scanSpecManifest(markdown);
  const issues = [];
  const hasToken = (cell) => /`[^`]+`/.test(cell);
  for (const section of scan.sections) {
    const label = section.h2.text;
    for (const duplicate of section.affectedFiles.slice(1)) {
      issues.push({ section: label, line: duplicate.heading.line, kind: "duplicate-heading", message: "A second ### Affected Files heading is not read; merge its rows into the first table in this section." });
    }
    let row = 0;
    for (const block of section.affectedFiles[0]?.blocks ?? []) {
      if (!block.hasSeparator) issues.push({ section: label, line: block.header.line, kind: "header-less-block", message: "This line is being read as a header, so its path is not in scope. Keep each table contiguous and start it with a header followed by a |---|---| separator row." });
      for (const raw of block.rows) {
        row += 1;
        const { cells, line } = raw;
        const at = { section: label, row, line };
        if (cells.length > block.header.cells.length && cells.slice(block.header.cells.length).some(hasToken)) {
          issues.push({ ...at, kind: "fused-cells", message: `Row has ${cells.length} cells but its header has ${block.header.cells.length}; extra backticked content is not read. Put one file per row, or comma-join paths in column 1. For a literal pipe in a cell, write \\|.` });
        }
        if (!cells[0] && cells.slice(1).some(hasToken)) {
          issues.push({ ...at, kind: "empty-first-cell", message: "The first column is empty, so a path in another cell is not read. Put the path in column 1." });
        } else if (cells[0]) {
          for (const malformed of parseHandoffPathCell(cells[0]).malformed) {
            issues.push({ ...at, kind: "malformed-path", message: `First-column cell ${cells[0]}: ${malformed.reason}. Start with backticked paths, comma-join multiple paths, and move notes to the Change column.` });
          }
        }
      }
    }
  }
  const exact = scan.sections.flatMap((s) => s.affectedFiles);
  for (const heading of scan.headings) {
    if (!/(?<![a-z])affected files(?![a-z])/i.test(heading.text)) continue;
    if (exact.some((entry) => entry.heading.index === heading.index || heading.level >= 4 && heading.index > entry.heading.index && heading.index < entry.heading.sectionEnd)) continue;
    if (scanTableBlocks(scan.lines, scan.hidden, heading.index + 1, heading.sectionEnd).length === 0) continue;
    const section = scan.headings.filter((h) => h.level === 2 && h.index <= heading.index).at(-1)?.text ?? "(before any ## section)";
    issues.push({ section, line: heading.line, kind: "ignored-heading", message: `Heading ${heading.text} is not read as scope. Use exactly ### Affected Files directly under ## Design or an ## Amendment\u2026 section.` });
  }
  if (scan.unclosed) {
    const { kind, line } = scan.unclosed;
    const section = scan.headings.filter((h) => h.level === 2 && h.line <= line).at(-1)?.text ?? "(before any ## section)";
    const construct = kind === "fence" ? "code fence" : "HTML comment";
    const fix = kind === "fence" ? "Close it with a matching fence line." : "Close it with -->.";
    issues.push({ section, line, kind: "unclosed-block", message: `An unclosed ${construct} opened at line ${line} hides everything after it, including any Affected Files table. ${fix}` });
  }
  const designs = scan.sections.filter((section) => section.kind === "design");
  const hasPathRow = (section) => section.affectedFiles[0]?.blocks.some((block) => block.rows.some((raw) => Boolean(raw.cells[0]?.trim()))) ?? false;
  if (!designs.some(hasPathRow)) {
    issues.push({ section: designs[0]?.h2.text ?? "(no ## Design section)", kind: "missing-manifest", message: "No ### Affected Files table under ## Design has a row with a file in column 1, so nothing is in scope. Add one under ## Design: a header row, a |---|---| separator, then one backticked file path per row in column 1." });
  }
  return issues;
}
function formatManifestLintIssues(issues) {
  return `spec.md's Affected Files table has ${issues.length} problem(s):
` + issues.map(
    (issue) => `  - ${issue.section}${issue.row === void 0 ? "" : `, row ${issue.row}`}${issue.line === void 0 ? "" : ` (line ${issue.line})`}: ${issue.message}`
  ).join("\n");
}

// src/orchestrator/review-archive.ts
var REVIEW_ARCHIVE_PREFIX = "review-prior-";
var REVIEW_ARCHIVE_RE = new RegExp(`^${REVIEW_ARCHIVE_PREFIX}(\\d+)\\.md$`);
function newestReviewArchiveNumber(taskDir) {
  let newest = 0;
  for (const name of fs16.readdirSync(taskDir)) {
    const match = REVIEW_ARCHIVE_RE.exec(name);
    if (match) newest = Math.max(newest, Number(match[1]));
  }
  return newest;
}
function archivePriorReview(taskDir, options = {}) {
  const reviewPath = path16.join(taskDir, "review.md");
  if (!fs16.existsSync(reviewPath)) return null;
  if (options.skipUnfilledTemplate) {
    const content = fs16.readFileSync(reviewPath, "utf8");
    if (isTemplateUnfilled(content)) return null;
    if (options.scaffold && isPristineTaskArtifact(content, "review.md", options.scaffold.taskId, options.scaffold.title)) {
      return null;
    }
  }
  const archiveName = `${REVIEW_ARCHIVE_PREFIX}${newestReviewArchiveNumber(taskDir) + 1}.md`;
  fs16.renameSync(reviewPath, path16.join(taskDir, archiveName));
  return archiveName;
}
function rescaffoldReview(taskDir, identity) {
  try {
    if (fs16.existsSync(path16.join(taskDir, "review.md"))) return { outcome: "exists" };
    const source = scaffoldTaskArtifact(taskDir, "review.md", identity.taskId, identity.title);
    return source ? { outcome: "written", source } : { outcome: "no-template" };
  } catch (error) {
    return { outcome: "error", message: error instanceof Error ? error.message : String(error) };
  }
}

// src/task/index.ts
var RESET_CLEARS_SPEC_REVIEWER = { claude: true, codex: false, agy: false };
var VALID_PHASES = new Set(PHASE_ORDER);
var VALID_STATUSES = /* @__PURE__ */ new Set(["pending", "in_progress", "done", "changes_requested", "blocked"]);
var VALID_VERDICTS = /* @__PURE__ */ new Set(["approved", "approved_with_nits", "changes_requested", "needs_re_review", "spec_gap", "sanctioned"]);
var REVIEW_PHASES = /* @__PURE__ */ new Set(["spec_review", "code_review"]);
var SETTABLE_FIELDS = ["title", "task_size", "delicate", "worktree", "base_branch", "human_spec_gate", "provider"];
var SETTABLE_FIELD_SET = new Set(SETTABLE_FIELDS);
var IMMUTABLE_FIELDS = /* @__PURE__ */ new Set(["id", "created", "updated"]);
var REDIRECT_MESSAGES = {
  full_send: "persisted in status.json until `canon run --reroute` clears it or arming the gate with `canon task set <id> human_spec_gate true` does. Use `canon run --full-send <id>` to enable it; the delicate-task guard requires `--force`.",
  status: "derived from phase states. Use `canon task phase <id> <phase> <status>`.",
  branch: "load-bearing git identity; retargeting it desyncs the worktree. Not settable via `canon task set`.",
  phases: "nested orchestrator-owned state. Use `canon task phase`, `canon task reset-spec-review`, `canon task reset-code-review`, or `canon task accept` instead.",
  session_backends: `nested orchestrator-owned state. Use \`canon task set <id> provider <${PROVIDERS.join("|")}>\` to switch providers and clear incompatible sessions.`,
  sessions: "nested orchestrator-owned state. Use `canon task phase`, `canon task reset-spec-review`, `canon task reset-code-review`, or `canon task accept` instead.",
  canon: "nested orchestrator-owned state. `status.json.canon` is stamped by canon snapshot; use `CANON_UPSTREAM_REPO` to override the upstream slug, not `canon task set`.",
  escalations: "nested orchestrator-owned state. Use `canon task phase`, `canon task reset-spec-review`, `canon task reset-code-review`, or `canon task accept` instead."
};
var ACCEPT_PHASES = ["implement", "spec_review", "code_review"];
var BOOLEAN_VALUES = ["true", "false"];
var TASK_SET_FIELD_VALUES = {
  provider: PROVIDERS,
  task_size: SIZE_ORDER,
  delicate: BOOLEAN_VALUES,
  worktree: BOOLEAN_VALUES,
  human_spec_gate: BOOLEAN_VALUES
};
function today() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
}
var TASK_USAGE = [
  "Usage: canon task <subcommand> [args]",
  "",
  "Subcommands:",
  "  new <TASK-ID> <title> [--base <branch>]   Create tasks/<id>/ from .canon/templates/",
  "  list                                      Show all tasks and their current phase",
  "  status <TASK-ID>                          Show full status.json detail",
  "  phase <TASK-ID> <phase> <status> [verdict] Update a phase and its derived status",
  '  accept <TASK-ID...> <phase> [--reason "<text>"] [--force]  Accept implementation or sanction a review',
  "  set <TASK-ID> <field> <value>              Set task metadata",
  "  reset-spec-review <TASK-ID>                Reset an auto-blocked spec review",
  "  reset-code-review <TASK-ID>                Reset an auto-blocked code review",
  "  post-merge-sync [<branch>]                 Reconcile local branch after a PR merge",
  "",
  "Run 'canon task <subcommand> --help' for details."
].join("\n");
var TASK_ARGS = { command: "task", usage: TASK_USAGE, booleanFlags: [], valueFlags: [] };
var noTaskFlags = { booleanFlags: [], valueFlags: [] };
var TASK_SUBCOMMAND_ARGS = {
  new: { command: "task new", usage: "Usage: canon task new <TASK-ID> <title> [--base <branch>]\n\nCreate a task directory from .canon/templates/. The base branch is auto-detected from the current checkout; --base overrides it.", booleanFlags: [], valueFlags: ["--base"], equalsValueFlags: ["--base"], freeTextSlots: [1] },
  list: { command: "task list", usage: "Usage: canon task list\n\nShow all tasks and their current phase.", ...noTaskFlags },
  status: { command: "task status", usage: "Usage: canon task status <TASK-ID>\n\nShow full status.json detail for a task.", ...noTaskFlags, completion: { positionals: [{ kind: "taskId" }] } },
  phase: { command: "task phase", usage: `Usage: canon task phase <TASK-ID> <phase> <status> [verdict]

Phases: ${PHASE_ORDER.join(" | ")}
Pipeline phases (in order): ${PHASE_ORDER.join(" \u2192 ")}
Statuses: ${[...VALID_STATUSES].join(" | ")}
Verdicts: ${[...VALID_VERDICTS].join(" | ")}
(verdict applies to spec_review and code_review only; sanctioned is written via canon task accept --reason)`, ...noTaskFlags, completion: { positionals: [{ kind: "taskId" }, { kind: "phase" }, { kind: "phaseStatus" }, { kind: "reviewVerdict" }] } },
  accept: { command: "task accept", usage: 'Usage: canon task accept <TASK-ID...> <phase> [--reason "<text>"] [--force]\n\nAccept implement, or sanction spec_review/code_review with an audit reason. --reason is required for spec_review and code_review. --force bypasses the missing-verdict and dirty-tree guards.', booleanFlags: ["--force"], valueFlags: ["--reason"], completion: { positionals: [{ kind: "taskId", variadic: true }, { kind: "acceptPhase" }] } },
  set: { command: "task set", usage: `Usage: canon task set <TASK-ID> <field> <value>

Settable fields: ${SETTABLE_FIELDS.join(", ")}. Guarded fields redirect to canon task phase/reset/accept; immutable fields are refused.`, ...noTaskFlags, freeTextSlots: [2], completion: { positionals: [{ kind: "taskId" }, { kind: "settableField" }, { kind: "fieldValue" }] } },
  "reset-spec-review": { command: "task reset-spec-review", usage: "Usage: canon task reset-spec-review <TASK-ID>\n\nClear state for a fresh spec-review pass after an auto-block. Zeroes iterations, clears verdict, returns a blocked plan to pending, archives prior spec-review.md.", ...noTaskFlags, completion: { positionals: [{ kind: "taskId" }] } },
  "reset-code-review": { command: "task reset-code-review", usage: "Usage: canon task reset-code-review <TASK-ID>\n\nClear state for a fresh code-review pass after an auto-block. Zeroes loop counters, clears verdict, archives prior review.md.", ...noTaskFlags, completion: { positionals: [{ kind: "taskId" }] } },
  "post-merge-sync": { command: "task post-merge-sync", usage: "Usage: canon task post-merge-sync [<branch>]\n\nAfter a PR merge lands, reconcile the local branch with origin. Hard-reset when only pipeline telemetry diverged; refuse when real unmerged work is present.", ...noTaskFlags }
};
function usage() {
  return TASK_USAGE;
}
var PHASE_GATE_ERROR_PREFIX = "check-phase-gate:";
function validateTaskId(id) {
  if (isValidTaskId(id)) return;
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(id)) {
    throw new Error(`Error: invalid task ID '${id}'. Must be lowercase alphanumeric, hyphens, dots, or underscores. No slashes, spaces, or leading special characters.`);
  }
  if (id.includes("..")) {
    throw new Error(`Error: invalid task ID '${id}'. Must not contain '..'.`);
  }
  throw new Error(`Error: invalid task ID '${id}'. Must be a valid lowercase task ID.`);
}
function taskDirFromRoot(taskId, root = tasksRoot()) {
  return path17.join(root, taskId);
}
function taskDirForCwd(_cwd, taskId) {
  const override = tasksDirOverride();
  return override ? path17.join(override, taskId) : path17.join(resolveTaskCwd(taskId), "tasks", taskId);
}
function taskStatusFileForCwd(cwd, taskId) {
  return path17.join(taskDirForCwd(cwd, taskId), "status.json");
}
function taskRootForGate(cwd) {
  return tasksDirOverride() ?? path17.join(cwd, "tasks");
}
function readJsonFile(filePath) {
  try {
    return JSON.parse(fs17.readFileSync(filePath, "utf8"));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Error: failed to read ${filePath}: ${message}`);
  }
}
function writeJsonAtomic(filePath, data) {
  const tmpFile = `${filePath}.tmp`;
  fs17.writeFileSync(tmpFile, `${JSON.stringify(data, null, 2)}
`, "utf8");
  fs17.renameSync(tmpFile, filePath);
}
function writeStatusAtomic(filePath, status) {
  status.status = deriveTopLevelStatus(status);
  writeJsonAtomic(filePath, status);
}
function runGit(args2, options = {}) {
  if (options.stdio === "inherit") {
    return spawnSync9("git", args2, {
      cwd: options.cwd ?? process.cwd(),
      encoding: "utf8",
      stdio: "inherit"
    });
  }
  return spawnSync9("git", args2, {
    cwd: options.cwd ?? process.cwd(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
}
function git2(args2, options = {}) {
  const result = runGit(args2, options);
  if (result.error) {
    throw new Error(result.error.message);
  }
  if (result.status !== 0) {
    throw new Error((result.stderr ?? "").trim() || `git ${args2.join(" ")} failed`);
  }
  return (result.stdout ?? "").trim();
}
function gitOk(args2, options = {}) {
  const result = runGit(args2, options);
  return !result.error && result.status === 0;
}
function currentBranchOrEmpty(cwd) {
  const result = runGit(["branch", "--show-current"], { cwd });
  if (result.error || result.status !== 0) return "";
  return (result.stdout ?? "").trim();
}
function remoteDefaultBranchOrEmpty(cwd) {
  const result = runGit(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"], { cwd });
  if (result.error || result.status !== 0) return "";
  return (result.stdout ?? "").trim().replace(/^origin\//, "");
}
function listTemplateFiles(root = templatesRoot()) {
  if (!fs17.existsSync(root)) {
    throw new Error(`Error: templates directory not found at ${root}`);
  }
  return fs17.readdirSync(root).filter((name) => name.endsWith(".md") || name.endsWith(".json")).sort();
}
function printCreatedTask(taskId, taskDir, displayTaskDir, baseBranch) {
  console.log(`Created task: ${displayTaskDir}`);
  console.log("Files:");
  for (const file of fs17.readdirSync(taskDir).sort()) {
    console.log(file);
  }
  console.log("");
  console.log(`Next: Write the spec in ${displayTaskDir}/spec.md`);
  console.log("");
  console.log(`  Defaults: task_size=M, delicate=false, human_spec_gate=true, base_branch=${baseBranch}`);
  console.log(`  Adjust with: canon task set ${taskId} <field> <value>`);
}
function parseTaskNewArgs(args2) {
  let id = "";
  let title = "";
  let baseBranch = "";
  for (let i = 0; i < args2.length; i += 1) {
    const arg = args2[i] ?? "";
    if (arg === "--base") {
      const next = args2[i + 1];
      if (!next) throw new Error("--base requires a branch name");
      baseBranch = next;
      i += 1;
    } else if (arg.startsWith("--base=")) {
      baseBranch = arg.slice("--base=".length);
    } else if (!id) {
      id = arg;
    } else if (!title) {
      title = arg;
    } else {
      throw new Error(`Error: unexpected argument '${arg}'.`);
    }
  }
  if (!id || !title) {
    throw new Error("Error: usage: canon task new <TASK-ID> <title> [--base <branch>]");
  }
  return { id, title, baseBranch };
}
function taskNew(args2) {
  const provider = resolveProviderSetting();
  const { id, title, baseBranch: parsedBaseBranch } = parseTaskNewArgs(args2);
  let baseBranch = parsedBaseBranch;
  validateTaskId(id);
  if (title.includes("\n")) {
    throw new Error("Error: title must be single-line (no embedded newlines).");
  }
  const projectRoot = resolveProjectRoot();
  const root = tasksRoot(projectRoot);
  const taskDir = taskDirFromRoot(id, root);
  const displayTaskDir = path17.relative(safeRealpath2(process.cwd()), safeRealpath2(taskDir)) || ".";
  if (fs17.existsSync(taskDir)) {
    throw new Error(`Error: Task directory ${displayTaskDir} already exists.`);
  }
  const templateRoot = templatesRoot(projectRoot);
  const templateFiles = listTemplateFiles(templateRoot);
  let implicitBaseWarning = "";
  if (!baseBranch) {
    baseBranch = currentBranchOrEmpty(projectRoot) || "main";
    const defaultBranch = remoteDefaultBranchOrEmpty(projectRoot);
    if (defaultBranch && defaultBranch !== baseBranch) {
      implicitBaseWarning = `Warning: base_branch=${baseBranch} was taken from the current branch, not the default branch (${defaultBranch}).
  If that's unintended: canon task set ${id} base_branch ${defaultBranch}  (or pass --base <branch> to canon task new)`;
    }
  }
  fs17.mkdirSync(taskDir, { recursive: true });
  for (const basename2 of templateFiles) {
    const source = resolveTaskTemplateSource(basename2, projectRoot) ?? path17.join(templateRoot, basename2);
    fs17.writeFileSync(path17.join(taskDir, basename2), renderTaskTemplate(source, id, title), "utf8");
  }
  const statusPath = path17.join(taskDir, "status.json");
  const status = readJsonFile(statusPath);
  status.id = id;
  status.title = title;
  status.created = today();
  status.updated = today();
  status.base_branch = baseBranch;
  status.provider = provider;
  writeStatusAtomic(statusPath, status);
  try {
    refreshCanonSnapshotAtPath(statusPath);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Warning: created task without canon snapshot refresh: ${message}`);
  }
  printCreatedTask(id, taskDir, displayTaskDir, baseBranch);
  if (implicitBaseWarning) console.error(`
${implicitBaseWarning}`);
}
function derivePhase(status) {
  return deriveTopLevelStatus(status);
}
function taskList() {
  const root = tasksRoot();
  if (!fs17.existsSync(root)) {
    console.log("No tasks found.");
    return;
  }
  const rows = [];
  let invalidCount = 0;
  for (const entry of fs17.readdirSync(root).sort()) {
    if (!isTaskEntry(root, entry)) continue;
    if (isOrphanedWorktreeState(entry)) {
      invalidCount += 1;
      let title = "(untitled)";
      try {
        const frozen = readJsonFile(path17.join(taskDirForRepoRoot(entry), "status.json"));
        title = frozen.title ?? title;
      } catch {
      }
      rows.push({
        id: entry,
        title,
        phase: `INVALID: worktree missing \u2014 restore ${path17.join(effectiveWorktreesRoot(), entry)} or archive the task`
      });
      continue;
    }
    const statusPath = path17.join(taskDirForCwd(process.cwd(), entry), "status.json");
    if (!fs17.existsSync(statusPath)) continue;
    try {
      const status = readJsonFile(statusPath);
      const phase = derivePhase(status);
      rows.push({
        id: entry,
        title: status.title ?? "(untitled)",
        phase
      });
    } catch (error) {
      invalidCount += 1;
      const message = error instanceof Error ? error.message : String(error);
      rows.push({
        id: entry,
        title: "(invalid status.json)",
        phase: `INVALID: ${message}`
      });
    }
  }
  if (rows.length === 0) {
    console.log("No tasks found.");
    return;
  }
  console.log(`${"TASK".padEnd(25)} ${"TITLE".padEnd(40)} CURRENT PHASE`);
  console.log(`${"----".padEnd(25)} ${"-----".padEnd(40)} -------------`);
  for (const row of rows) {
    console.log(`${row.id.padEnd(25)} ${row.title.padEnd(40)} ${row.phase}`);
  }
  if (invalidCount > 0) {
    throw new Error(`${invalidCount} task(s) had invalid status.json \u2014 see INVALID: rows above. Ask the human to repair the malformed status.json files or remove the task dir.`);
  }
}
function taskStatus(id) {
  if (!id) throw new Error("Task ID required");
  validateTaskId(id);
  const cwd = resolveTaskCwd(id);
  const statusPath = taskStatusFileForCwd(cwd, id);
  if (!fs17.existsSync(statusPath)) {
    throw new Error(`Error: No status.json found for task ${id}`);
  }
  const status = readJsonFile(statusPath);
  console.log(JSON.stringify(status, null, 2));
}
function assertValidPhase(phase) {
  if (!VALID_PHASES.has(phase)) {
    throw new Error(`Error: invalid phase '${phase}'. Must be one of: ${PHASE_ORDER.join(", ")}`);
  }
}
function assertValidStatus(status) {
  if (!VALID_STATUSES.has(status)) {
    throw new Error(`Error: invalid status '${status}'. Must be one of: pending, in_progress, done, changes_requested, blocked`);
  }
}
function assertValidVerdict(phase, verdict) {
  if (!verdict) return;
  if (!REVIEW_PHASES.has(phase)) {
    throw new Error("Error: verdict is only valid for spec_review and code_review phases");
  }
  if (!VALID_VERDICTS.has(verdict)) {
    throw new Error(`Error: invalid verdict '${verdict}'. Must be one of: approved, approved_with_nits, changes_requested, needs_re_review, spec_gap, sanctioned`);
  }
  if (verdict === "spec_gap" && phase !== "code_review") {
    throw new Error(`Error: verdict 'spec_gap' is only valid for the code_review phase, not '${phase}'.`);
  }
  if (verdict === "sanctioned") {
    throw new Error(
      `Error: verdict 'sanctioned' cannot be set via \`canon task phase\`. Use \`canon task accept <id> ${phase} --reason "<why>"\` instead so operator_accepted audit fields and notes.md are written.`
    );
  }
}
function priorIncompletePhases(status, phase) {
  const index = PHASE_ORDER.indexOf(phase);
  if (index <= 0) return [];
  return PHASE_ORDER.slice(0, index).filter((prior) => (status.phases[prior]?.status ?? "pending") !== "done");
}
function ensurePhaseEntry(status, phase) {
  const existing = status.phases[phase];
  if (existing) return existing;
  const next = { status: "pending", agent: "" };
  status.phases[phase] = next;
  return next;
}
function updateReviewCounters(entry, verdict) {
  entry.iterations_current_loop ??= entry.iterations ?? 0;
  entry.iterations_total ??= entry.iterations ?? 0;
  entry.changes_requested_total ??= 0;
  entry.auto_block_count ??= 0;
  if (verdict === "changes_requested" || verdict === "needs_re_review") {
    entry.iterations_current_loop += 1;
    entry.iterations_total += 1;
    entry.changes_requested_total += 1;
    entry.iterations = entry.iterations_current_loop;
    entry.preflight_rejections_current_loop = 0;
  } else if (verdict === "approved" || verdict === "approved_with_nits" || verdict === "spec_gap") {
    entry.iterations_total += 1;
    entry.iterations_current_loop = 0;
    entry.iterations = 0;
    entry.preflight_rejections_current_loop = 0;
  }
}
function taskPhase(id, phaseArg, statusArg, verdictArg) {
  if (!id) throw new Error("Task ID required");
  if (!phaseArg) throw new Error("Phase required (spec, spec_review, plan, implement, code_review, qa, human_review)");
  if (!statusArg) throw new Error("Status required (pending, in_progress, done, changes_requested, blocked)");
  validateTaskId(id);
  assertValidPhase(phaseArg);
  assertValidStatus(statusArg);
  assertValidVerdict(phaseArg, verdictArg);
  const taskCwd = resolveTaskCwd(id);
  const statusPath = taskStatusFileForCwd(taskCwd, id);
  if (!fs17.existsSync(statusPath)) {
    throw new Error(`Error: No status.json found for task ${id} (looked in ${taskDirForCwd(taskCwd, id)}/)`);
  }
  const status = readJsonFile(statusPath);
  if (statusArg !== "pending") {
    const blocked = priorIncompletePhases(status, phaseArg);
    if (blocked.length > 0) {
      throw new Error(`Error: cannot mark ${phaseArg} as ${statusArg} \u2014 prior phases not done: ${blocked.join(",")}`);
    }
  }
  if (statusArg === "done" && !process.env.CANON_SKIP_PHASE_GATE) {
    const result = checkPhaseGate(id, phaseArg, verdictArg, taskRootForGate(taskCwd));
    if (!result.ok) {
      throw new Error(
        `${PHASE_GATE_ERROR_PREFIX} ${result.reason}
  Resolution: either fix the artifact (most common) or, for a known-template case, do not advance the phase to 'done'.`
      );
    }
  }
  const entry = ensurePhaseEntry(status, phaseArg);
  const previousStatus = entry.status;
  entry.status = statusArg;
  status.updated = today();
  if (statusArg === "pending" && Object.hasOwn(entry, "verdict")) {
    entry.verdict = "";
  }
  if (verdictArg && Object.hasOwn(entry, "verdict")) {
    entry.verdict = verdictArg;
  }
  if (REVIEW_PHASES.has(phaseArg)) {
    updateReviewCounters(entry, verdictArg);
  }
  if ((phaseArg === "implement" || phaseArg === "spec_review" || phaseArg === "code_review") && previousStatus === "done" && statusArg !== "done") {
    delete entry.operator_accepted;
    delete entry.operator_accepted_sha;
    delete entry.operator_accepted_at;
  }
  writeStatusAtomic(statusPath, status);
  if (phaseArg === "qa" && statusArg === "done") {
    writeQualityLogForTask(
      id,
      taskCwd,
      path17.join(taskDirForCwd(taskCwd, id), "done.md"),
      status
    );
  }
  if (verdictArg) {
    console.log(`Updated ${id}: ${phaseArg} \u2192 ${statusArg} (verdict: ${verdictArg})`);
  } else {
    console.log(`Updated ${id}: ${phaseArg} \u2192 ${statusArg}`);
  }
}
function taskAccept(ids, phaseArg, options = {}) {
  if (ids.length === 0) throw new Error('Error: usage: canon task accept <TASK-ID...> <phase> [--reason "<text>"] [--force]');
  if (!phaseArg) throw new Error("Error: phase required (implement, spec_review, or code_review)");
  for (const id of ids) validateTaskId(id);
  assertValidPhase(phaseArg);
  if (!ACCEPT_PHASES.includes(phaseArg)) {
    throw new Error(
      `Error: 'canon task accept' supports implement, spec_review, and code_review phases. Got '${phaseArg}'. For other phases use \`canon task phase <id> ${phaseArg} done [verdict]\`.`
    );
  }
  const ctxByTask = /* @__PURE__ */ new Map();
  for (const id of ids) {
    const taskCwd = resolveTaskCwd(id);
    const statusPath = taskStatusFileForCwd(taskCwd, id);
    if (!fs17.existsSync(statusPath)) {
      throw new Error(`Error: No status.json found for task ${id} (looked in ${taskDirForCwd(taskCwd, id)}/)`);
    }
    const status = readJsonFile(statusPath);
    ctxByTask.set(id, { id, taskCwd, statusPath, status });
  }
  const worktreeModes = /* @__PURE__ */ new Set();
  for (const ctx of ctxByTask.values()) {
    worktreeModes.add(ctx.status.worktree === true);
  }
  if (worktreeModes.size > 1) {
    const worktreeTasks = [];
    const mainTasks = [];
    for (const ctx of ctxByTask.values()) {
      (ctx.status.worktree === true ? worktreeTasks : mainTasks).push(ctx.id);
    }
    throw new Error(
      `Error: bundled accept cannot mix worktree and non-worktree tasks. Worktree tasks: [${worktreeTasks.join(", ")}]. Non-worktree tasks: [${mainTasks.join(", ")}]. Run accept separately for each tree.`
    );
  }
  function resolveExpectedTreeForCtx(ctx) {
    if (ctx.status.worktree === true) return ctx.taskCwd;
    return resolveProjectRoot();
  }
  const primary = ctxByTask.get(ids[0]);
  const gitCwdRaw = resolveExpectedTreeForCtx(primary);
  const gitCwd = safeRealpath2(gitCwdRaw);
  for (const ctx of ctxByTask.values()) {
    const expectedRaw = resolveExpectedTreeForCtx(ctx);
    const expected = safeRealpath2(expectedRaw);
    if (expected !== gitCwd) {
      throw new Error(
        `Error: bundled accept requires all tasks to share a working tree. Task '${ids[0]}' resolves to ${gitCwdRaw} but task '${ctx.id}' resolves to ${expectedRaw}. Run accept once per worktree.`
      );
    }
  }
  if (phaseArg === "spec_review" || phaseArg === "code_review") {
    const reason = options.reason;
    if (!reason?.trim()) {
      throw new Error(
        `Error: --reason "<text>" is required when accepting ${phaseArg}. Use it to record why the review verdict is being sanctioned.`
      );
    }
    if (!options.force) {
      for (const ctx of ctxByTask.values()) {
        const blocked = priorIncompletePhases(ctx.status, phaseArg);
        if (blocked.length > 0) {
          throw new Error(`Error: cannot accept ${phaseArg} for '${ctx.id}' \u2014 prior phases not done: ${blocked.join(",")}`);
        }
      }
    }
    const baseBranches = /* @__PURE__ */ new Set();
    for (const ctx of ctxByTask.values()) {
      const b = (ctx.status.base_branch ?? "").trim();
      if (!b) throw new Error(`Error: status.json for '${ctx.id}' is missing base_branch \u2014 cannot accept a bundled review phase.`);
      baseBranches.add(b);
    }
    if (baseBranches.size > 1) {
      throw new Error(
        `Error: bundled accept requires all tasks to share base_branch. Got: ${[...baseBranches].join(", ")}. Accept one bundle at a time.`
      );
    }
    const verdictlessTasks = [...ctxByTask.values()].filter((ctx) => !(ctx.status.phases[phaseArg]?.verdict ?? "").trim()).map((ctx) => ctx.id);
    if (verdictlessTasks.length > 0) {
      const taskList2 = verdictlessTasks.join(", ");
      const message = `Error: cannot accept ${phaseArg} for [${taskList2}] - no review verdict exists to sanction. Run the review first, or pass --force to override.`;
      if (!options.force) throw new Error(message);
      for (const id of verdictlessTasks) {
        console.error(`Warning: --force bypass: ${id} has no ${phaseArg} verdict; sanctioning anyway.`);
      }
    }
    const headRevParse2 = runGit(["rev-parse", "HEAD"], { cwd: gitCwd });
    if (headRevParse2.error || headRevParse2.status !== 0) {
      const stderr = (headRevParse2.stderr ?? "").trim() || "unknown error";
      throw new Error(
        `Error: failed to read HEAD from ${gitCwd} (${stderr}). Cannot record operator_accepted_sha for ${phaseArg}; verify the working tree has a HEAD, then re-run.`
      );
    }
    const sharedSha2 = (headRevParse2.stdout ?? "").trim();
    if (!sharedSha2) {
      throw new Error(`Error: \`git rev-parse HEAD\` from ${gitCwd} returned an empty string; refusing to accept without a usable SHA.`);
    }
    const precedingPhase = phaseArg === "spec_review" ? "spec" : "implement";
    const shouldCompletePreceding = /* @__PURE__ */ new Map();
    const projectedNextPhases = /* @__PURE__ */ new Map();
    for (const ctx of ctxByTask.values()) {
      const completePreceding = options.force === true && ctx.status.phases[phaseArg]?.status === "blocked" && ctx.status.phases[precedingPhase]?.status === "pending" && deriveTopLevelStatus(ctx.status) === precedingPhase;
      shouldCompletePreceding.set(ctx.id, completePreceding);
      const projected = structuredClone(ctx.status);
      ensurePhaseEntry(projected, phaseArg).status = "done";
      if (completePreceding) ensurePhaseEntry(projected, precedingPhase).status = "done";
      projectedNextPhases.set(ctx.id, deriveTopLevelStatus(projected));
    }
    if (new Set(projectedNextPhases.values()).size > 1) {
      const details = ids.map((id) => `${id}: ${projectedNextPhases.get(id)}`).join(", ");
      throw new Error(
        `Error: bundled accept would leave tasks at different next phases (${details}). Run accept separately for each phase-aligned group.`
      );
    }
    const originalSnapshots2 = /* @__PURE__ */ new Map();
    for (const ctx of ctxByTask.values()) {
      try {
        originalSnapshots2.set(ctx.statusPath, fs17.readFileSync(ctx.statusPath, "utf8"));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Error: failed to read ${ctx.statusPath} for rollback snapshot: ${message}`);
      }
    }
    const advancingVerdicts = /* @__PURE__ */ new Set(["approved", "approved_with_nits"]);
    const completedWrites2 = [];
    try {
      for (const ctx of ctxByTask.values()) {
        const reviewEntry = ensurePhaseEntry(ctx.status, phaseArg);
        if (shouldCompletePreceding.get(ctx.id) === true) {
          ensurePhaseEntry(ctx.status, precedingPhase).status = "done";
        }
        const currentVerdict = reviewEntry.verdict ?? "";
        if (!advancingVerdicts.has(currentVerdict)) {
          reviewEntry.verdict = "sanctioned";
          reviewEntry.operator_accepted = true;
          reviewEntry.operator_accepted_at = today();
          reviewEntry.operator_accepted_sha = sharedSha2;
        } else {
          delete reviewEntry.operator_accepted;
          delete reviewEntry.operator_accepted_at;
          delete reviewEntry.operator_accepted_sha;
        }
        reviewEntry.status = "done";
        ctx.status.updated = today();
        writeStatusAtomic(ctx.statusPath, ctx.status);
        completedWrites2.push(ctx.statusPath);
      }
    } catch (error) {
      const rollbackErrors = [];
      for (const filePath of completedWrites2) {
        const original = originalSnapshots2.get(filePath);
        if (original === void 0) continue;
        try {
          const tmpFile = `${filePath}.rollback.tmp`;
          fs17.writeFileSync(tmpFile, original, "utf8");
          fs17.renameSync(tmpFile, filePath);
        } catch (rollbackErr) {
          const message = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
          rollbackErrors.push(`    ${filePath}: ${message}`);
        }
      }
      const originalMessage = error instanceof Error ? error.message : String(error);
      if (rollbackErrors.length > 0) {
        throw new Error(
          `Error: bundled review accept failed mid-write AND rollback also failed.
  Original error: ${originalMessage}
  Rollback failures:
${rollbackErrors.join("\n")}`
        );
      }
      throw new Error(`Error: bundled review accept failed; rolled back to pre-accept state. Original error: ${originalMessage}`);
    }
    for (const ctx of ctxByTask.values()) {
      const notesPath = path17.join(taskDirForCwd(ctx.taskCwd, ctx.id), "notes.md");
      const entry = ctx.status.phases[phaseArg];
      const sanctioned = entry?.verdict === "sanctioned";
      const bundleNote = ids.length > 1 ? ` Bundle: ${ids.join(", ")}.` : "";
      const noteLine = `[${today()}] Operator accepted ${phaseArg} via \`canon task accept\` \u2014 ${sanctioned ? "sanctioned (agent verdict overridden)" : "unblocked (advancing verdict preserved)"}. Reason: ${reason}.${bundleNote}`;
      try {
        if (fs17.existsSync(notesPath)) {
          fs17.appendFileSync(notesPath, `
${noteLine}
`, "utf8");
        } else {
          fs17.writeFileSync(notesPath, `${noteLine}
`, "utf8");
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`Warning: failed to log to notes.md for ${ctx.id}: ${message}`);
      }
    }
    const label2 = ids.length === 1 ? ids[0] : `[${ids.join(", ")}]`;
    const nextPhase = deriveTopLevelStatus(ctxByTask.get(ids[0]).status);
    console.log(
      `Accepted ${label2}: ${phaseArg} \u2192 done.
  Next phase: ${nextPhase}. Run \`canon run ${ids.join(" ")}\` to continue.`
    );
    return;
  }
  if (!options.force) {
    for (const ctx of ctxByTask.values()) {
      const blocked = priorIncompletePhases(ctx.status, phaseArg);
      if (blocked.length > 0) {
        throw new Error(`Error: cannot accept ${phaseArg} for '${ctx.id}' \u2014 prior phases not done: ${blocked.join(",")}`);
      }
    }
    ensureGitAvailable();
    const statusResult = runGit(["status", "--porcelain=v1", "-uall"], { cwd: gitCwd });
    if (statusResult.error) throw new Error(statusResult.error.message);
    if (statusResult.status !== 0) throw new Error((statusResult.stderr ?? "").trim() || "git status --porcelain=v1 -uall failed");
    const entries = withoutCanonNodeModulesLinks(parsePorcelainEntries(statusResult.stdout ?? ""), gitCwd);
    const sourceDirty = entries.map((entry) => entry.raw).filter((line) => {
      const dirtyPath = parsePorcelainPath(line);
      if (!dirtyPath) return true;
      return !ids.some((id) => isPipelineOwnedAcceptPath(dirtyPath, id, gitCwd));
    });
    if (sourceDirty.length > 0) {
      throw new Error(
        `Error: working tree is not clean \u2014 accept would silently skip uncommitted changes.
  Dirty source paths (first 20):
` + sourceDirty.slice(0, 20).map((line) => `    ${line}`).join("\n") + `
  Commit or stash these changes first, or re-run with --force if you genuinely want to ignore them.`
      );
    }
    const baseBranches = /* @__PURE__ */ new Set();
    for (const ctx of ctxByTask.values()) {
      const b = (ctx.status.base_branch ?? "").trim();
      if (!b) throw new Error(`Error: status.json for '${ctx.id}' is missing base_branch \u2014 cannot determine the diff baseline for accept.`);
      baseBranches.add(b);
    }
    if (baseBranches.size > 1) {
      throw new Error(
        `Error: bundled accept requires all tasks to share base_branch. Got: ${[...baseBranches].join(", ")}. Accept one bundle at a time.`
      );
    }
    const baseBranch = [...baseBranches][0];
    if (!gitOk(["rev-parse", "--verify", baseBranch], { cwd: gitCwd })) {
      throw new Error(
        `Error: base branch '${baseBranch}' is not reachable from ${gitCwd}. Fetch it or pass --force if you know the diff baseline is intentional.`
      );
    }
    const diffResult = runGit(["diff", `${baseBranch}...HEAD`, "--name-status", "-M"], { cwd: gitCwd });
    if (diffResult.error || diffResult.status !== 0) {
      throw new Error(`Error: git diff ${baseBranch}...HEAD failed: ${(diffResult.stderr ?? "").trim() || "unknown error"}`);
    }
    const { diffFiles, renamePairs } = parseDiffNameStatus(diffResult.stdout ?? "");
    if (diffFiles.length === 0 && renamePairs.length === 0) {
      throw new Error(
        `Error: ${baseBranch}...HEAD is empty \u2014 no work has landed on this branch.
  Commit your changes on the task branch first, or pass --force to accept an empty implement phase anyway.`
      );
    }
    const handoffFilesByTask = /* @__PURE__ */ new Map();
    const allHandoffFiles = /* @__PURE__ */ new Set();
    const allMalformed = [];
    for (const ctx of ctxByTask.values()) {
      const { files, malformed } = parseHandoffChangesRows(ctx.id);
      handoffFilesByTask.set(ctx.id, files);
      for (const file of files) allHandoffFiles.add(file);
      for (const m of malformed) allMalformed.push({ taskId: ctx.id, cell: m.cell, reason: m.reason });
    }
    if (allMalformed.length > 0) {
      const lines = allMalformed.slice(0, 10).map((m) => `    [${m.taskId}] '${m.cell}': ${m.reason}`);
      const tail = allMalformed.length > 10 ? `
    (+${allMalformed.length - 10} more)` : "";
      throw new Error(
        `Error: handoff.md has malformed Changes rows \u2014 fix these before accepting.
` + lines.join("\n") + tail + `
  Use --force to accept anyway, but the code_review pre-flight will still reject the run.`
      );
    }
    const gitIgnoredHandoffFiles = filterGitIgnoredPaths([...allHandoffFiles], gitCwd);
    const coverageIssues = verifyHandoffAgainstDiffFromData(
      [...ids],
      {
        diffFiles,
        renamePairs,
        handoffFilesByTask,
        gitIgnoredHandoffFiles
      }
    );
    if (coverageIssues.length > 0) {
      const lines = coverageIssues.slice(0, 10).map((i) => `    ${i}`);
      const tail = coverageIssues.length > 10 ? `
    (+${coverageIssues.length - 10} more)` : "";
      throw new Error(
        `Error: handoff.md does not match \`git diff ${baseBranch}...HEAD\` \u2014 fix the Changes table before accepting:
` + lines.join("\n") + tail + `
  Use --force to accept anyway, but the code_review pre-flight will still reject the run.`
      );
    }
  }
  const headRevParse = runGit(["rev-parse", "HEAD"], { cwd: gitCwd });
  if (headRevParse.error || headRevParse.status !== 0) {
    const stderr = (headRevParse.stderr ?? "").trim() || "unknown error";
    throw new Error(
      `Error: failed to read HEAD from ${gitCwd} (${stderr}). Cannot pin operator_accepted_sha \u2014 accept would silently demote on the next run. Verify the working tree has a HEAD (no unborn branch / detached state issues), then re-run.`
    );
  }
  const sharedSha = (headRevParse.stdout ?? "").trim();
  if (!sharedSha) {
    throw new Error(
      `Error: \`git rev-parse HEAD\` from ${gitCwd} returned an empty string. Refusing to accept without a usable SHA \u2014 see above for the working-tree state.`
    );
  }
  const originalSnapshots = /* @__PURE__ */ new Map();
  for (const ctx of ctxByTask.values()) {
    try {
      originalSnapshots.set(ctx.statusPath, fs17.readFileSync(ctx.statusPath, "utf8"));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Error: failed to read ${ctx.statusPath} for rollback snapshot: ${message}`);
    }
  }
  const completedWrites = [];
  try {
    for (const ctx of ctxByTask.values()) {
      const implementEntry = ensurePhaseEntry(ctx.status, "implement");
      implementEntry.status = "done";
      implementEntry.operator_accepted = true;
      implementEntry.operator_accepted_at = today();
      implementEntry.operator_accepted_sha = sharedSha;
      ctx.status.updated = today();
      writeStatusAtomic(ctx.statusPath, ctx.status);
      completedWrites.push(ctx.statusPath);
    }
  } catch (error) {
    const rollbackErrors = [];
    for (const filePath of completedWrites) {
      const original = originalSnapshots.get(filePath);
      if (original === void 0) continue;
      try {
        const tmpFile = `${filePath}.rollback.tmp`;
        fs17.writeFileSync(tmpFile, original, "utf8");
        fs17.renameSync(tmpFile, filePath);
      } catch (rollbackErr) {
        const message = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
        rollbackErrors.push(`    ${filePath}: ${message}`);
      }
    }
    const originalMessage = error instanceof Error ? error.message : String(error);
    if (rollbackErrors.length > 0) {
      throw new Error(
        `Error: bundled accept failed mid-write AND rollback also failed.
  Original error: ${originalMessage}
  Rollback failures (the following status.json files are in an inconsistent state):
` + rollbackErrors.join("\n") + `
  Restore manually from git history.`
      );
    }
    throw new Error(`Error: bundled accept failed; rolled back to pre-accept state. Original error: ${originalMessage}`);
  }
  for (const ctx of ctxByTask.values()) {
    const notesPath = path17.join(taskDirForCwd(ctx.taskCwd, ctx.id), "notes.md");
    const noteLine = `[${today()}] Operator accepted implement phase via \`canon task accept\` \u2014 auto-commit will be skipped.${options.force ? " (--force)" : ""}`;
    try {
      if (fs17.existsSync(notesPath)) {
        fs17.appendFileSync(notesPath, `
${noteLine}
`, "utf8");
      } else {
        fs17.writeFileSync(notesPath, `${noteLine}
`, "utf8");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Warning: failed to log to notes.md for ${ctx.id}: ${message}`);
    }
  }
  const label = ids.length === 1 ? ids[0] : `[${ids.join(", ")}]`;
  console.log(
    `Accepted ${label}: implement \u2192 done (operator_accepted=true).` + (options.force ? " (--force)" : "") + `
  Auto-commit will be skipped on subsequent \`canon run\` invocations. The next phase (code_review) will run normally against the committed work.`
  );
}
function taskResetSpecReview(id) {
  if (!id) throw new Error("Error: usage: canon task reset-spec-review <TASK-ID>");
  validateTaskId(id);
  const taskCwd = resolveTaskCwd(id);
  const taskDir = taskDirForCwd(taskCwd, id);
  const statusPath = path17.join(taskDir, "status.json");
  if (!fs17.existsSync(statusPath)) {
    throw new Error(`Error: no status.json at ${statusPath}`);
  }
  const reviewPath = path17.join(taskDir, "spec-review.md");
  if (fs17.existsSync(reviewPath)) {
    let n = 1;
    while (fs17.existsSync(path17.join(taskDir, `spec-review-prior-${n}.md`))) n += 1;
    fs17.renameSync(reviewPath, path17.join(taskDir, `spec-review-prior-${n}.md`));
    console.log(`Archived prior spec-review.md \u2192 spec-review-prior-${n}.md`);
  }
  const status = readJsonFile(statusPath);
  const spec = ensurePhaseEntry(status, "spec");
  const specReview = ensurePhaseEntry(status, "spec_review");
  spec.status = "done";
  specReview.status = "pending";
  specReview.iterations = 0;
  specReview.iterations_current_loop = 0;
  specReview.verdict = "";
  const blockedPlan = status.phases.plan?.status === "blocked" ? status.phases.plan : void 0;
  if (blockedPlan) blockedPlan.status = "pending";
  clearSessionPair(status, "author");
  if (RESET_CLEARS_SPEC_REVIEWER[storedSessionBackend(status, "spec_reviewer")] === true) clearSessionPair(status, "spec_reviewer");
  const rearmGate = status.full_send !== true && status.human_spec_gate !== true;
  if (rearmGate) status.human_spec_gate = true;
  status.updated = today();
  writeStatusAtomic(statusPath, status);
  console.log(`Reset ${id}: spec \u2192 done, spec_review \u2192 pending (iter=0, verdict cleared, author session dropped)`);
  if (blockedPlan) console.log(`Reset ${id}: plan blocked \u2192 pending`);
  if (rearmGate) {
    console.log(
      `Re-armed the spec gate: the next \`canon run ${id}\` stops after spec_review approves. To continue past it instead, run \`canon task set ${id} human_spec_gate false\` first.`
    );
  }
}
function taskResetCodeReview(id) {
  if (!id) throw new Error("Error: usage: canon task reset-code-review <TASK-ID>");
  validateTaskId(id);
  const taskCwd = resolveTaskCwd(id);
  const taskDir = taskDirForCwd(taskCwd, id);
  const statusPath = path17.join(taskDir, "status.json");
  if (!fs17.existsSync(statusPath)) {
    throw new Error(`Error: no status.json at ${statusPath}`);
  }
  const status = readJsonFile(statusPath);
  const currentPhase = deriveTopLevelStatus(status);
  const blockedAtImplementEntry = currentPhase === "implement" && status.phases.implement?.status === "pending" && status.phases.code_review?.status === "blocked";
  if (currentPhase !== "code_review" && !blockedAtImplementEntry) {
    throw new Error(`Error: reset-code-review only operates on tasks currently at code_review. Current phase: ${currentPhase}.`);
  }
  const archivedReview = archivePriorReview(taskDir);
  if (archivedReview) {
    console.log(`Archived prior review.md \u2192 ${archivedReview}`);
  }
  const rescaffold = rescaffoldReview(taskDir, { taskId: id, title: status.title ?? "" });
  if (rescaffold.outcome === "written") {
    console.log(`Re-scaffolded review.md from ${path17.relative(process.cwd(), rescaffold.source)}`);
  } else if (rescaffold.outcome === "no-template") {
    console.warn(
      "Warning: review.md is missing and no template was found to re-scaffold it (looked for a review.md override under tasks/_templates/ and .canon/templates/review.md); the next code review will write it from scratch."
    );
  } else if (rescaffold.outcome === "error") {
    console.warn(
      `Warning: review.md is missing and could not be re-scaffolded: ${rescaffold.message}; the next code review will write it from scratch.`
    );
  }
  const implement = ensurePhaseEntry(status, "implement");
  const codeReview = ensurePhaseEntry(status, "code_review");
  implement.status = "done";
  codeReview.status = "pending";
  codeReview.iterations_current_loop = 0;
  codeReview.iterations = 0;
  codeReview.preflight_rejections_current_loop = 0;
  codeReview.verdict = "";
  clearSessionPair(status, "reviewer");
  status.updated = today();
  writeStatusAtomic(statusPath, status);
  console.log(
    `Reset ${id}: implement \u2192 done, code_review \u2192 pending (iter_current_loop=0, iterations=0, preflight_rejections_current_loop=0, verdict cleared, reviewer session dropped)`
  );
}
function ensureGitAvailable() {
  const result = spawnSync9("git", ["--version"], { stdio: "ignore" });
  if (result.error || result.status !== 0) {
    throw new Error("Error: git is required.");
  }
}
function parsePorcelainPath(line) {
  if (line.length < 3) return null;
  const raw = line.slice(3).trim();
  if (!raw) return null;
  const arrow = raw.lastIndexOf(" -> ");
  const tail = arrow >= 0 ? raw.slice(arrow + 4) : raw;
  return tail.replace(/^"|"$/g, "");
}
function isPipelineOwnedAcceptPath(filePath, taskId, gitCwd) {
  const repoRootForPaths = resolveRepoRootForAccept(gitCwd);
  const dirtyAbsolute = path17.isAbsolute(filePath) ? filePath : path17.resolve(repoRootForPaths, filePath);
  const canonicalDirty = safeRealpath2(dirtyAbsolute);
  const rootAbsolute = tasksDirOverride() ?? path17.resolve(repoRootForPaths, "tasks");
  const canonicalRoot = safeRealpath2(rootAbsolute);
  const taskCanonical = path17.join(canonicalRoot, taskId);
  if (canonicalDirty === taskCanonical) return true;
  if (canonicalDirty.startsWith(`${taskCanonical}${path17.sep}`)) return true;
  for (const telemetry of PIPELINE_TELEMETRY_FILES) {
    const telemetryAbsolute = path17.resolve(repoRootForPaths, telemetry);
    if (safeRealpath2(telemetryAbsolute) === canonicalDirty) return true;
  }
  return false;
}
function resolveRepoRootForAccept(gitCwd) {
  const result = runGit(["rev-parse", "--show-toplevel"], { cwd: gitCwd });
  if (result.error || result.status !== 0) return gitCwd;
  return (result.stdout ?? "").trim() || gitCwd;
}
function safeRealpath2(target) {
  try {
    return fs17.realpathSync(target);
  } catch {
    const parent = path17.dirname(target);
    if (parent === target) return target;
    try {
      return path17.join(fs17.realpathSync(parent), path17.basename(target));
    } catch {
      return target;
    }
  }
}
function findUntrackedClobberPaths(untracked, targetTreeFiles) {
  const conflicts = [];
  for (const u of untracked) {
    if (targetTreeFiles.has(u)) {
      conflicts.push(u);
      continue;
    }
    let p = u;
    let hit = false;
    while (true) {
      const slash = p.lastIndexOf("/");
      if (slash === -1) break;
      p = p.slice(0, slash);
      if (targetTreeFiles.has(p)) {
        conflicts.push(u);
        hit = true;
        break;
      }
    }
    if (hit) continue;
    const prefix = `${u}/`;
    for (const t of targetTreeFiles) {
      if (t.startsWith(prefix)) {
        conflicts.push(u);
        break;
      }
    }
  }
  return conflicts;
}
function taskPostMergeSync(branchArg) {
  ensureGitAvailable();
  let targetBranch = branchArg ?? "";
  if (!targetBranch) targetBranch = currentBranchOrEmpty();
  if (!targetBranch) {
    throw new Error("Error: could not determine current branch (detached HEAD?). Pass branch as arg.");
  }
  const current = currentBranchOrEmpty();
  if (current !== targetBranch) {
    throw new Error(`Error: post-merge-sync expects you to be on '${targetBranch}' (you are on '${current}').`);
  }
  console.log(`\u2192 Fetching origin/${targetBranch}...`);
  const fetch = runGit(["fetch", "origin", targetBranch]);
  if (fetch.error || fetch.status !== 0) {
    throw new Error("Error: git fetch failed.");
  }
  const ahead = Number.parseInt(git2(["rev-list", "--count", `origin/${targetBranch}..${targetBranch}`]) || "0", 10);
  const behind = Number.parseInt(git2(["rev-list", "--count", `${targetBranch}..origin/${targetBranch}`]) || "0", 10);
  if (ahead === 0 && behind === 0) {
    console.log(`\u2713 ${targetBranch} is in sync with origin/${targetBranch}.`);
    nudgeShippableTasks();
    return;
  }
  if (ahead === 0 && behind > 0) {
    console.log(`\u2192 ${targetBranch} is ${behind} commit(s) behind origin/${targetBranch}, fast-forwarding...`);
    const pull = runGit(["pull", "--no-rebase", "--ff-only", "--no-autostash", "origin", targetBranch], { stdio: "inherit" });
    if (pull.error || pull.status !== 0) throw new Error(pull.error?.message ?? "git pull failed");
    nudgeShippableTasks();
    return;
  }
  const diff = git2(["diff", "--name-only", `origin/${targetBranch}..${targetBranch}`]);
  const sourcePaths = diff.split("\n").filter(Boolean).filter(
    (file) => !/^(docs\/pipeline-invocations\.md|docs\/task-quality-log\.md|docs\/lessons-learned\.md|tasks\/)/.test(file)
  );
  if (sourcePaths.length === 0) {
    if (git2(["diff", "--name-only", "HEAD"]) || git2(["diff", "--cached", "--name-only"])) {
      throw new Error(
        "Error: working tree has dirty tracked files and post-merge-sync is about to `git reset --hard`.\n  Commit or stash the tracked changes before re-running."
      );
    }
    const localFiles = git2(["ls-files", "--others"]).split("\n").filter(Boolean);
    if (localFiles.length > 0) {
      const targetTreeFiles = new Set(
        git2(["ls-tree", "-r", `origin/${targetBranch}`, "--name-only"]).split("\n").filter(Boolean)
      );
      const conflicting = findUntrackedClobberPaths(localFiles, targetTreeFiles);
      if (conflicting.length > 0) {
        throw new Error(
          "Error: local files (untracked or gitignored) match paths tracked in `origin/" + targetBranch + "`.\n  `git reset --hard` would silently overwrite them:\n" + conflicting.map((f) => `    ${f}`).join("\n") + "\n  Move, rename, or remove these files before re-running."
        );
      }
    }
    console.log(`\u2192 ${targetBranch} is ${ahead} commit(s) ahead of origin/${targetBranch}, but only via`);
    console.log("  pipeline telemetry / task-state edits that have been absorbed by PR merges.");
    console.log(`  Hard-resetting to origin/${targetBranch}...`);
    const reset = runGit(["reset", "--hard", `origin/${targetBranch}`], { stdio: "inherit" });
    if (reset.error || reset.status !== 0) throw new Error(reset.error?.message ?? "git reset failed");
    console.log(`\u2713 ${targetBranch} reset to origin/${targetBranch} (${git2(["log", "-1", "--format=%h"])}).`);
    nudgeShippableTasks();
    return;
  }
  console.log(`\u26A0\uFE0F  ${targetBranch} is ${ahead} commit(s) ahead of origin/${targetBranch} with non-telemetry changes:`);
  console.log("");
  for (const file of sourcePaths) console.log(`    ${file}`);
  console.log("");
  console.log("Refusing to hard-reset. Either push these commits to origin");
  console.log(`(\`git push origin ${targetBranch}\`) if they're real work, or rebase manually`);
  console.log("if they conflict with the PR merge.");
  throw new Error("");
}
function nudgeShippableTasks() {
  const root = tasksRoot();
  if (!fs17.existsSync(root)) return;
  const shippable = [];
  for (const entry of fs17.readdirSync(root).sort()) {
    if (!isTaskEntry(root, entry)) continue;
    const statusPath = path17.join(root, entry, "status.json");
    if (!fs17.existsSync(statusPath)) continue;
    let status;
    try {
      status = readJsonFile(statusPath);
    } catch {
      continue;
    }
    const phase = derivePhase(status);
    if (phase !== "human_review" && phase !== "complete") continue;
    const branchName = status.branch?.trim();
    if (!branchName) continue;
    const ls = runGit(["ls-remote", "--heads", "--exit-code", "origin", branchName]);
    if (ls.error) continue;
    if (ls.status === 0) continue;
    if (ls.status === 2) shippable.push(entry);
  }
  if (shippable.length === 0) return;
  console.log("");
  console.log("\u2139 Task(s) appear merged (remote branch gone) but not yet archived:");
  for (const id of shippable) console.log(`    ${id}`);
  console.log("  Run `canon run <id> --ship` on each to archive + clean up.");
}
function taskSetValue(taskId, field, value, status) {
  switch (field) {
    case "provider": {
      const provider = parseProvider(value);
      const cleared = clearMismatchedSessions(status, resolveTaskRoles({ ...status, provider }, resolveProjectRoot()));
      status.provider = provider;
      return cleared.length ? [`Cleared sessions: ${cleared.join(", ")}.`] : [];
    }
    case "title":
      if (value.includes("\n") || value.includes("\r")) {
        throw new Error("Error: title must be single-line (no embedded newlines).");
      }
      status.title = value;
      return [];
    case "task_size":
      if (!TASK_SET_FIELD_VALUES.task_size?.includes(value)) {
        throw new Error(`Error: invalid task_size '${value}'. Must be one of: XS, S, M, L, XL.`);
      }
      status.task_size = value;
      return [];
    case "delicate":
    case "worktree": {
      const normalized = value.toLowerCase();
      if (!TASK_SET_FIELD_VALUES[field]?.includes(normalized)) {
        throw new Error(`Error: invalid ${field} '${value}'. Must be true or false.`);
      }
      status[field] = normalized === "true";
      return [];
    }
    case "human_spec_gate": {
      const normalized = value.toLowerCase();
      if (!TASK_SET_FIELD_VALUES[field]?.includes(normalized)) {
        throw new Error(`Error: invalid ${field} '${value}'. Must be true or false.`);
      }
      if (normalized === "false") {
        if (status.delicate === true) {
          throw new Error(`Error: human_spec_gate cannot be disarmed on delicate task ${taskId}. Use \`canon run --full-send --force ${taskId}\` to skip the spec gate on a delicate task, or re-run \`canon run ${taskId}\` to proceed past a gate that already halted.`);
        }
        status.human_spec_gate = false;
        return [];
      }
      status.human_spec_gate = true;
      if (status.full_send === true) {
        status.full_send = false;
        return [`Note: full-send was cleared on task ${taskId} because arming the spec gate re-introduces a human checkpoint. Run \`canon run --full-send ${taskId}\` to re-enable it.`];
      }
      return [];
    }
    case "base_branch": {
      const trimmed = value.trim();
      if (trimmed === "") {
        throw new Error("Error: base_branch must not be empty or whitespace-only.");
      }
      validateBranchField(trimmed, taskId, "base_branch");
      status.base_branch = trimmed;
      return [];
    }
    default:
      throw new Error(`Error: internal error \u2014 unsupported settable field '${field}'.`);
  }
}
function taskSetRedirectMessage(field) {
  return REDIRECT_MESSAGES[field] ?? "nested orchestrator-owned state. Use the owning canon task command instead.";
}
function specGateDoneNote(id, status) {
  if (isPlanCombined(status)) {
    return `Note: spec_review is already done on task ${id}. A fast-tier reroute skips spec_review, so the armed gate fires again only if this task is rerouted in a bundle with a full-tier task.`;
  }
  if (isRerouteAdmitted(status)) {
    return `Note: spec_review is already done on task ${id}. The armed gate fires after the next spec_review, which a full-tier reroute runs: add an amendment to the spec, then run \`canon run --reroute ${id}\`.`;
  }
  return `Note: spec_review is already done on task ${id}, so the armed gate will not fire on this pass. On a full-tier task it can fire again only if an amendment is rerouted once implementation has begun: the task reaches code_review, qa, or human_review, or is at implement with implement in progress or blocked, a blocked code review, or a code review already run in the current loop (a review round or a pre-flight rejection), or, in a bundle, alongside such a task on the same non-empty task branch.`;
}
function taskHasStarted(status) {
  return Object.values(status.phases).some((entry) => (entry?.status ?? "pending") !== "pending");
}
function taskSet(args2) {
  const [id, field, value] = args2;
  if (!id || !field || value === void 0) {
    throw new Error("Error: usage: canon task set <TASK-ID> <field> <value>");
  }
  if (args2.length > 3) {
    throw new Error(`Error: unexpected argument '${args2[3]}'. Quote multi-word values, e.g. canon task set <id> title "My Title".`);
  }
  validateTaskId(id);
  const taskCwd = resolveTaskCwd(id);
  const statusPath = taskStatusFileForCwd(taskCwd, id);
  if (!fs17.existsSync(statusPath)) {
    throw new Error(`Error: No status.json found for task ${id}`);
  }
  const status = readJsonFile(statusPath);
  const recordedBranch = (status.branch ?? "").trim();
  if (recordedBranch && (field === "worktree" || field === "base_branch")) {
    throw new Error(
      `Error: ${field} is locked once branch '${recordedBranch}' is recorded. Topology changes are only allowed before branching; recreate the task or ask the human to migrate status.json.`
    );
  }
  if (SETTABLE_FIELD_SET.has(field)) {
    const notes = taskSetValue(id, field, value, status);
    status.updated = today();
    writeStatusAtomic(statusPath, status);
    for (const note of notes) console.log(note);
    const specReviewDone = status.phases.spec_review?.status === "done";
    if (field === "human_spec_gate" && specReviewDone) {
      if (status.human_spec_gate === true) {
        console.log(specGateDoneNote(id, status));
      }
    } else if (taskHasStarted(status)) {
      console.log(`Warning: ${field} on task ${id} takes effect on the next canon run.`);
    }
    return;
  }
  if (field === "full_send") {
    throw new Error(`Error: full_send is ${taskSetRedirectMessage(field)}`);
  }
  if (field === "status") {
    throw new Error(`Error: status is ${taskSetRedirectMessage(field)}`);
  }
  if (field === "branch") {
    throw new Error(`Error: branch is ${taskSetRedirectMessage(field)}`);
  }
  if (field === "phases" || field === "sessions" || field === "session_backends" || field === "canon" || field === "escalations") {
    throw new Error(`Error: ${field} is ${taskSetRedirectMessage(field)}`);
  }
  if (IMMUTABLE_FIELDS.has(field) || field.startsWith("_")) {
    throw new Error(`Error: field '${field}' is immutable / not editable.`);
  }
  throw new Error(
    `Error: unknown field '${field}'. Settable fields: ${SETTABLE_FIELDS.join(", ")}. Other recognized fields are redirected or immutable.`
  );
}
function parseTaskAcceptArgs(rest) {
  const force = rest.includes("--force");
  let reason;
  const positional = [];
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === "--force") continue;
    if (arg === "--reason") {
      reason = rest[i + 1];
      i += 1;
      continue;
    }
    positional.push(arg);
  }
  if (positional.length < 2) {
    throw new Error('Error: usage: canon task accept <TASK-ID...> <phase> [--reason "<text>"] [--force]');
  }
  return { ids: positional.slice(0, -1), phase: positional[positional.length - 1], force, reason };
}
function taskCmd(args2) {
  const [subcommand, ...rest] = args2;
  try {
    const io = { out: console.log, err: console.error, exit: (code) => process.exit(code) };
    const decl = subcommand && Object.hasOwn(TASK_SUBCOMMAND_ARGS, subcommand) ? TASK_SUBCOMMAND_ARGS[subcommand] : void 0;
    if (decl) handlePreScan(decl, rest, io);
    else handlePreScan(TASK_ARGS, args2, io);
    if (!isInsideGitRepository()) throw new Error("Error: canon task requires a git repository; run it inside one (git init)");
    assertManagedInvocationRoot();
    switch (subcommand) {
      case "new":
        taskNew(rest);
        break;
      case "list":
        taskList();
        break;
      case "status":
        taskStatus(rest[0] ?? "");
        break;
      case "phase":
        taskPhase(rest[0] ?? "", rest[1] ?? "", rest[2] ?? "", rest[3]);
        break;
      case "set":
        taskSet(rest);
        break;
      case "accept": {
        const parsed = parseTaskAcceptArgs(rest);
        taskAccept(parsed.ids, parsed.phase, { force: parsed.force, reason: parsed.reason });
        break;
      }
      case "reset-spec-review":
        taskResetSpecReview(rest[0] ?? "");
        break;
      case "reset-code-review":
        taskResetCodeReview(rest[0] ?? "");
        break;
      case "post-merge-sync":
        taskPostMergeSync(rest[0]);
        break;
      default:
        console.error(`Unknown subcommand: ${subcommand ?? "(none)"}
${usage()}`);
        process.exit(1);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message) console.error(message);
    process.exit(1);
  }
}

// src/cli/commands/task.ts
function taskCmd2(args2) {
  taskCmd(args2);
}

// src/cli/commands/update.ts
import { existsSync as existsSync4, mkdirSync as mkdirSync2, readFileSync as readFileSync3, realpathSync as realpathSync2, writeFileSync as writeFileSync2 } from "fs";
import { fileURLToPath as fileURLToPath4 } from "url";
import { dirname as dirname4, join as join4 } from "path";
import { spawnSync as spawnSync10 } from "child_process";
var packageDir3 = join4(dirname4(fileURLToPath4(import.meta.url)), "../..");
function detectInstallType(pkgDirOverride) {
  const dir = pkgDirOverride ?? packageDir3;
  if (dir.includes("/_npx/") || dir.includes("\\_npx\\")) return { type: "npx", installRoot: null };
  const firstNodeModulesIdx = dir.indexOf("/node_modules/");
  const nodeModulesIdx = dir.lastIndexOf("/node_modules/");
  if (nodeModulesIdx !== -1) {
    const projectRoot = dir.slice(0, nodeModulesIdx);
    if (existsSync4(join4(projectRoot, "package.json"))) {
      return { type: "local", installRoot: realpathSync2(projectRoot) };
    }
    if (firstNodeModulesIdx !== nodeModulesIdx && existsSync4(projectRoot)) {
      return { type: "local", installRoot: realpathSync2(projectRoot) };
    }
  }
  return { type: "global", installRoot: null };
}
var UPDATE_CHANNELS = ["main"];
var UPDATE_USAGE = [
  "Usage: canon update [--channel main | --ref <ref|sha>]",
  "",
  "Update the canon-ai package itself. Resolves the install root (never the invocation cwd) and pins to the latest final release by default \u2014 refuses rather than falling back to an unpinned source.",
  "Writes .canon/provenance.json after a successful install (written for future tooling; nothing reads it yet).",
  "  --channel main       Pin to main\u2019s latest commit (dev)",
  "  --ref <ref>           Pin to a named ref\u2019s resolved commit (dev)",
  "  --ref <40-hex-sha>    Pin directly and skip resolution",
  "  --channel and --ref are mutually exclusive."
].join("\n");
var UPDATE_ARGS = { command: "update", usage: UPDATE_USAGE, booleanFlags: [], valueFlags: ["--channel", "--ref"], rejectPositionals: true, completion: { valueFlags: { "--channel": "updateChannel" } } };
function parseUpdateArgs(args2) {
  const options = {};
  for (let i = 0; i < args2.length; i++) {
    const arg = args2[i];
    if (arg === "--channel") {
      const value = args2[++i];
      if (value === void 0 || !UPDATE_CHANNELS.includes(value)) {
        throw new Error(`canon update: --channel only supports 'main'. Got '${value ?? "(missing)"}'.`);
      }
      options.channel = "main";
    } else if (arg === "--ref") {
      const value = args2[++i];
      if (!value) throw new Error("canon update: --ref requires a value.");
      if (value.startsWith("-")) throw new Error("canon update: --ref value must not start with '-'.");
      options.ref = value;
    } else if (arg.startsWith("-")) {
      throw new Error(unknownOptionMessage("update", arg));
    } else {
      throw new Error(unexpectedArgumentMessage("update", arg));
    }
  }
  if (options.channel && options.ref) {
    throw new Error("canon update: --channel and --ref are mutually exclusive.");
  }
  return options;
}
var GIT_RESOLUTION_TIMEOUT_MS = 3e4;
function nonInteractiveSshCommand(configuredCommand) {
  const command2 = configuredCommand?.trim();
  if (!command2) return "ssh -oBatchMode=yes";
  const compactBatchMode = /(^|\s)-oBatchMode=(?:yes|no)(?=\s|$)/i;
  if (compactBatchMode.test(command2)) return command2.replace(compactBatchMode, "$1-oBatchMode=yes");
  const splitBatchMode = /(^|\s)-o\s+BatchMode=(?:yes|no)(?=\s|$)/i;
  if (splitBatchMode.test(command2)) return command2.replace(splitBatchMode, "$1-o BatchMode=yes");
  return `${command2} -oBatchMode=yes`;
}
function defaultGitRunner(args2) {
  const result = spawnSync10("git", args2, {
    encoding: "utf8",
    timeout: GIT_RESOLUTION_TIMEOUT_MS,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: "0",
      GIT_SSH_COMMAND: nonInteractiveSshCommand(process.env.GIT_SSH_COMMAND)
    }
  });
  if (result.error) return { ok: false, stdout: "", stderr: result.error.message };
  return { ok: result.status === 0, stdout: result.stdout ?? "", stderr: (result.stderr ?? "").trim() };
}
var CANON_AI_DEP_KEYS = ["dependencies", "devDependencies", "optionalDependencies"];
var STRICT_FINAL_TAG_RE = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
var FULL_SHA_RE = /^[0-9a-f]{40}$/i;
function upstreamSlug() {
  const upstreamOverride = process.env.CANON_UPSTREAM_REPO?.trim();
  return upstreamOverride ? upstreamOverride : CANON_UPSTREAM_REPO;
}
function pnpmHint() {
  return `This looks like a pnpm install. Update it with pnpm instead: \`pnpm add -g canon-ai@<version>\` for a global install, or \`pnpm add -D canon-ai@<version>\` in your project. For a development commit (what --channel main / --ref install), use \`pnpm add -g github:${upstreamSlug()}#<sha>\` (or \`pnpm add -D \u2026\` in your project). Then run \`canon upgrade\` to refresh the templates.`;
}
function isPnpmStoreShape(installRoot) {
  const normalized = installRoot.replace(/\\/g, "/");
  return normalized.includes("/.pnpm/") || normalized.endsWith("/.pnpm") || normalized.includes("/node_modules/");
}
function layoutGate(installRoot) {
  if (!existsSync4(join4(installRoot, "package.json"))) {
    const base = `canon update: no package.json found at ${installRoot} \u2014 this doesn't look like an install root. Refusing to run npm here.`;
    return { ok: false, message: isPnpmStoreShape(installRoot) ? `${base}
${pnpmHint()}` : base };
  }
  return { ok: true };
}
function dependencyGate(installRoot) {
  const manifestPath = join4(installRoot, "package.json");
  let manifest;
  try {
    manifest = JSON.parse(readFileSync3(manifestPath, "utf8"));
  } catch {
    return {
      ok: false,
      message: `canon update: ${manifestPath} could not be parsed as JSON \u2014 refusing to update. Fix the manifest and retry.`
    };
  }
  if (typeof manifest !== "object" || manifest === null || Array.isArray(manifest)) {
    return { ok: false, message: `canon update: ${manifestPath} is not a JSON object \u2014 refusing to update.` };
  }
  const obj = manifest;
  const dependencyBlock = CANON_AI_DEP_KEYS.find((key) => {
    const block = obj[key];
    return typeof block === "object" && block !== null && !Array.isArray(block) && Object.prototype.hasOwnProperty.call(block, "canon-ai");
  });
  if (!dependencyBlock) {
    return {
      ok: false,
      message: `canon update: ${manifestPath} does not list canon-ai in dependencies, devDependencies, or optionalDependencies \u2014 refusing to run npm install here.`
    };
  }
  return { ok: true, manifest: obj, dependencyBlock };
}
function parseLsRemoteTags(stdout) {
  const tags = /* @__PURE__ */ new Map();
  for (const rawLine of stdout.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const tabIdx = line.indexOf("	");
    if (tabIdx === -1) continue;
    const sha = line.slice(0, tabIdx);
    let ref = line.slice(tabIdx + 1);
    const isPeeled = ref.endsWith("^{}");
    if (isPeeled) ref = ref.slice(0, -3);
    if (!FULL_SHA_RE.test(sha) || !ref.startsWith("refs/tags/")) continue;
    const name = ref.slice("refs/tags/".length);
    const entry = tags.get(name) ?? {};
    if (isPeeled) entry.peeledSha = sha;
    else entry.sha = sha;
    tags.set(name, entry);
  }
  return tags;
}
function compareSemver(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}
function githubHttpsUrl(slug) {
  return `https://github.com/${slug}.git`;
}
function githubSshUrl(slug) {
  return `git@github.com:${slug}.git`;
}
function runGitWithFallback(slug, buildArgs, runGit2) {
  const httpsResult = runGit2(buildArgs(githubHttpsUrl(slug)));
  if (httpsResult.ok) return { ok: true, stdout: httpsResult.stdout };
  const sshResult = runGit2(buildArgs(githubSshUrl(slug)));
  if (sshResult.ok) return { ok: true, stdout: sshResult.stdout };
  return {
    ok: false,
    httpsStderr: httpsResult.stderr,
    sshStderr: sshResult.stderr
  };
}
function resolveStable(slug, runGit2) {
  const result = runGitWithFallback(slug, (remote) => ["ls-remote", "--tags", remote], runGit2);
  if (!result.ok) {
    return {
      ok: false,
      message: `canon update: could not list release tags for ${slug} over https (${result.httpsStderr || "no output"}) or ssh (${result.sshStderr || "no output"}). Check network access and GitHub auth. Aborting \u2014 no npm install run.`
    };
  }
  const tags = parseLsRemoteTags(result.stdout);
  const finalTagNames = [...tags.keys()].filter((name) => STRICT_FINAL_TAG_RE.test(name));
  if (finalTagNames.length === 0) {
    return {
      ok: false,
      message: `canon update: no final release tags (vX.Y.Z) found on ${slug}. Aborting \u2014 no npm install run, no fallback to an unpinned source.`
    };
  }
  finalTagNames.sort((a, b) => compareSemver(a.slice(1), b.slice(1)));
  const chosen = finalTagNames[finalTagNames.length - 1];
  const entry = tags.get(chosen);
  const sha = entry?.peeledSha ?? entry?.sha;
  if (!sha) {
    return {
      ok: false,
      message: `canon update: release tag ${chosen} on ${slug} has no commit SHA. Aborting \u2014 no npm install run.`
    };
  }
  return { ok: true, sha, version: chosen.slice(1) };
}
function parseRemoteRefs(stdout) {
  const refs = /* @__PURE__ */ new Map();
  for (const rawLine of stdout.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const tabIdx = line.indexOf("	");
    if (tabIdx === -1) continue;
    const sha = line.slice(0, tabIdx);
    let ref = line.slice(tabIdx + 1);
    const isPeeled = ref.endsWith("^{}");
    if (isPeeled) ref = ref.slice(0, -3);
    if (!FULL_SHA_RE.test(sha)) continue;
    const entry = refs.get(ref) ?? {};
    if (isPeeled) entry.peeledSha = sha;
    else entry.sha = sha;
    refs.set(ref, entry);
  }
  return refs;
}
function resolveNamedRef(slug, refspec, runGit2) {
  const result = runGitWithFallback(slug, (remote) => ["ls-remote", remote, refspec], runGit2);
  if (!result.ok) {
    return {
      ok: false,
      message: `canon update: could not resolve '${refspec}' on ${slug} over https (${result.httpsStderr || "no output"}) or ssh (${result.sshStderr || "no output"}). Check network access and GitHub auth. Aborting \u2014 no npm install run.`
    };
  }
  const refs = parseRemoteRefs(result.stdout);
  const distinctShas = new Set([...refs.values()].map((entry) => entry.peeledSha ?? entry.sha).filter((sha) => sha !== void 0));
  if (distinctShas.size === 0) {
    return { ok: false, message: `canon update: no remote ref matched '${refspec}' on ${slug}. Aborting \u2014 no npm install run.` };
  }
  if (distinctShas.size > 1) {
    return { ok: false, message: `canon update: '${refspec}' matched ${distinctShas.size} distinct commits on ${slug} \u2014 ambiguous. Aborting \u2014 no npm install run.` };
  }
  return { ok: true, sha: [...distinctShas][0] };
}
function currentPinFromManifest(manifest) {
  for (const key of CANON_AI_DEP_KEYS) {
    const block = manifest[key];
    if (typeof block !== "object" || block === null || Array.isArray(block)) continue;
    const value = block["canon-ai"];
    if (typeof value !== "string") continue;
    const match = /#([0-9a-f]{40})$/i.exec(value.trim());
    if (match) return match[1].toLowerCase();
    const versionMatch = /^[~^]?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?)$/.exec(value.trim());
    if (versionMatch) return versionMatch[1];
  }
  return "unknown";
}
function bakedVersion() {
  return "3.28.0";
}
function ownPackageName(pkgDir) {
  try {
    const manifest = JSON.parse(readFileSync3(join4(pkgDir, "package.json"), "utf8"));
    return typeof manifest.name === "string" && manifest.name ? manifest.name : "canon-ai";
  } catch {
    return "canon-ai";
  }
}
var NPM_VIEW_TIMEOUT_MS = 3e4;
function defaultNpmViewRunner(args2, cwd) {
  const result = spawnSync10("npm", args2, { encoding: "utf8", timeout: NPM_VIEW_TIMEOUT_MS, ...cwd ? { cwd } : {} });
  if (result.error) return { status: null, stdout: "", stderr: result.error.message };
  return { status: result.status, stdout: result.stdout ?? "", stderr: (result.stderr ?? "").trim() };
}
function checkRegistryVersion(pkgName, version, runner, cwd, global = false) {
  const args2 = global ? ["view", "--global", `${pkgName}@${version}`, "version", "--json"] : ["view", `${pkgName}@${version}`, "version", "--json"];
  const result = runner(args2, cwd);
  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch {
    parsed = void 0;
  }
  const published = parsed === version || Array.isArray(parsed) && parsed.includes(version);
  if (result.status === 0 && published) return { ok: true };
  if (typeof parsed === "object" && parsed !== null && parsed.error?.code === "E404") {
    return {
      ok: false,
      absent: true,
      message: `canon update: ${pkgName}@${version} is not yet on the npm registry. This release exists on GitHub but has not reached npm yet \u2014 retry shortly, or install it directly with \`canon update --ref v${version}\`.`
    };
  }
  return {
    ok: false,
    absent: false,
    message: `canon update: could not verify ${pkgName}@${version} on the npm registry (${result.stderr || "no output"}). Aborting \u2014 no npm install run.`
  };
}
function formatAnnouncement(input) {
  const where = input.installType === "local" ? `local install at ${input.installRoot}` : "global install";
  const targetLabel = input.channel === "stable" ? `${input.targetVersion} (stable)` : `${input.channel} (development)`;
  return [
    "",
    `canon update \u2014 ${where}`,
    `  current: ${input.currentVersion} @ ${input.currentSha}`,
    `  target:  ${targetLabel} @ ${input.targetSha}`,
    ""
  ].join("\n");
}
function writeProvenance(root, provenance) {
  const canonDir = join4(root, ".canon");
  mkdirSync2(canonDir, { recursive: true });
  writeFileSync2(join4(canonDir, "provenance.json"), `${JSON.stringify(provenance, null, 2)}
`);
}
function updateCmd(args2, deps = {}) {
  const exit = deps.exit ?? ((code) => process.exit(code));
  const stdout = deps.stdout ?? ((message) => {
    console.log(message);
  });
  const stderr = deps.stderr ?? ((message) => {
    console.error(message);
  });
  handlePreScan(UPDATE_ARGS, args2, { out: stdout, err: stderr, exit });
  const pkgDir = deps.packageDir ?? packageDir3;
  const pkgName = ownPackageName(pkgDir);
  const cwd = deps.cwd ?? process.cwd();
  const spawn2 = deps.spawnRunner ?? ((cmd, cmdArgs, opts) => spawnSync10(cmd, cmdArgs, { stdio: "inherit", cwd: opts.cwd }));
  const runGit2 = deps.gitRunner ?? defaultGitRunner;
  const nowIso = deps.now ?? (() => (/* @__PURE__ */ new Date()).toISOString());
  let options;
  try {
    options = parseUpdateArgs(args2);
  } catch (error) {
    stderr(error instanceof Error ? error.message : String(error));
    return exit(1);
  }
  const detection = detectInstallType(pkgDir);
  if (detection.type === "npx") {
    stdout("\nRunning via npx \u2014 no persistent install to update.");
    stdout("To apply the latest templates, re-run from the latest source:\n");
    stdout(`  npx ${pkgName}@latest upgrade
`);
    return;
  }
  let manifest = null;
  let dependencyBlock = "devDependencies";
  if (detection.type === "local") {
    const installRoot = detection.installRoot;
    const layout = layoutGate(installRoot);
    if (!layout.ok) {
      stderr(layout.message);
      return exit(1);
    }
    const dependency = dependencyGate(installRoot);
    if (!dependency.ok) {
      stderr(dependency.message);
      return exit(1);
    }
    manifest = dependency.manifest;
    dependencyBlock = dependency.dependencyBlock;
  }
  const upstreamOverride = process.env.CANON_UPSTREAM_REPO?.trim();
  const slug = upstreamSlug();
  const usesRegistry = options.channel !== "main" && !options.ref && !upstreamOverride;
  const npmView = deps.npmViewRunner ?? defaultNpmViewRunner;
  let channel;
  let resolvedSha;
  let stableVersion;
  if (options.ref && FULL_SHA_RE.test(options.ref)) {
    channel = "ref";
    resolvedSha = options.ref.toLowerCase();
  } else if (options.channel === "main") {
    channel = "main";
    const result = resolveNamedRef(slug, "refs/heads/main", runGit2);
    if (!result.ok) {
      stderr(result.message);
      return exit(1);
    }
    resolvedSha = result.sha;
  } else if (options.ref) {
    channel = "ref";
    const result = resolveNamedRef(slug, options.ref, runGit2);
    if (!result.ok) {
      stderr(result.message);
      return exit(1);
    }
    resolvedSha = result.sha;
  } else {
    channel = "stable";
    const result = resolveStable(slug, runGit2);
    if (!result.ok) {
      stderr(result.message);
      return exit(1);
    }
    resolvedSha = result.sha;
    stableVersion = result.version;
  }
  if (usesRegistry) {
    const registryCwd = detection.type === "local" ? detection.installRoot : cwd;
    const registryCheck = checkRegistryVersion(pkgName, stableVersion, npmView, registryCwd, detection.type !== "local");
    if (!registryCheck.ok) {
      stderr(registryCheck.message);
      return exit(1);
    }
  }
  const target = usesRegistry ? `${pkgName}@${stableVersion}` : `github:${slug}#${resolvedSha}`;
  const currentSha = manifest ? currentPinFromManifest(manifest) : "unknown";
  stdout(formatAnnouncement({
    installType: detection.type,
    installRoot: detection.installRoot,
    currentVersion: bakedVersion(),
    currentSha,
    channel,
    targetVersion: stableVersion ?? "unknown",
    targetSha: resolvedSha
  }));
  const provenance = {
    source: target,
    channel,
    resolved_sha: resolvedSha,
    updated_at: nowIso(),
    ...stableVersion ? { version: stableVersion } : {}
  };
  if (detection.type === "local") {
    const installRoot = detection.installRoot;
    const saveFlag = dependencyBlock === "dependencies" ? "--save" : dependencyBlock === "optionalDependencies" ? "--save-optional" : "--save-dev";
    const installArgs = usesRegistry ? ["install", saveFlag, "--save-exact", target] : ["install", saveFlag, "--install-links", target];
    const result = spawn2("npm", installArgs, { cwd: installRoot });
    if (result.status !== 0) return exit(result.status ?? 1);
    try {
      writeProvenance(installRoot, provenance);
    } catch (error) {
      const detail = error instanceof Error ? ` (${error.message})` : "";
      stderr(`canon update: npm install succeeded, but provenance could not be recorded at ${join4(installRoot, ".canon", "provenance.json")}${detail}.`);
    }
  } else {
    const installArgs = usesRegistry ? ["install", "-g", target] : ["install", "-g", "--install-links", target];
    const result = spawn2("npm", installArgs, { cwd });
    if (result.status !== 0) return exit(result.status ?? 1);
    if (existsSync4(join4(cwd, ".canon"))) {
      try {
        writeProvenance(cwd, provenance);
      } catch (error) {
        const detail = error instanceof Error ? ` (${error.message})` : "";
        stderr(`canon update: npm install succeeded, but provenance could not be recorded at ${join4(cwd, ".canon", "provenance.json")}${detail}.`);
      }
    } else {
      stdout("(no .canon/ directory found in the current repo \u2014 provenance not recorded. Run `canon init` here first to persist it on future updates.)");
    }
  }
  stdout("\ncanon-ai updated. Run `canon upgrade` to sync vendored files in this repo.\n");
}

// src/cli/commands/upgrade.ts
import { existsSync as existsSync5, readFileSync as readFileSync4, writeFileSync as writeFileSync3, mkdirSync as mkdirSync3 } from "fs";
import { fileURLToPath as fileURLToPath5 } from "url";
import { basename, dirname as dirname5, join as join5, relative as relative3, resolve } from "path";
import { spawnSync as spawnSync11 } from "child_process";

// src/lib/canon-owned.ts
var CANON_OWNED = [
  ".canon/README.md",
  ".agents/skills/canon-init/SKILL.md",
  ".agents/skills/canon-spec/SKILL.md",
  ".agents/skills/canon-init/write-guide.md",
  ".agents/skills/canon-pipeline/SKILL.md",
  ".agents/skills/canon-pipeline/recovery.md",
  ".agents/skills/canon-status/SKILL.md",
  ".agents/skills/canon-changelog/SKILL.md",
  ".agents/skills/canon-spec-review/SKILL.md",
  ".agents/skills/canon-inline-review/SKILL.md",
  ".agents/skills/canon-sweep/SKILL.md",
  ".agents/skills/canon-prune/SKILL.md",
  ".claude/skills/canon-init/SKILL.md",
  ".claude/skills/canon-spec/SKILL.md",
  ".claude/skills/canon-init/write-guide.md",
  ".claude/skills/canon-pipeline/SKILL.md",
  ".claude/skills/canon-pipeline/recovery.md",
  ".claude/skills/canon-status/SKILL.md",
  ".claude/skills/canon-changelog/SKILL.md",
  ".claude/skills/canon-spec-review/SKILL.md",
  ".claude/skills/canon-inline-review/SKILL.md",
  ".claude/skills/canon-sweep/SKILL.md",
  ".claude/skills/canon-prune/SKILL.md",
  ".claude/hooks/canon-guard.mjs",
  ".claude/agents/spec-review-lens.md",
  ".canon/templates/status.json",
  ".canon/templates/spec.md",
  ".canon/templates/plan.md",
  ".canon/templates/handoff.md",
  ".canon/templates/spec-review.md",
  ".canon/templates/review.md",
  ".canon/templates/done.md",
  ".canon/templates/pr-body.md",
  ".canon/templates/notes.md",
  "docs/pipeline-orchestrator.md",
  "scripts/docs-refs-check.mjs",
  "scripts/docs-refs-check.mjs.d.ts"
];
var DELIMITED = [];

// src/lib/markdown-table.ts
var TABLE_SEPARATOR_RE = /^[^\S\r\n]*\|[-:|\s]+\|[^\S\r\n]*(?=\r?\n|$)/m;
function mergeHeaderOnly(templateContent, projectContent) {
  const projectMatch = TABLE_SEPARATOR_RE.exec(projectContent);
  const templateMatch = TABLE_SEPARATOR_RE.exec(templateContent);
  if (!projectMatch || !templateMatch) return null;
  const templateSepEnd = (templateMatch.index ?? 0) + templateMatch[0].length;
  const projectSepEnd = (projectMatch.index ?? 0) + projectMatch[0].length;
  return templateContent.slice(0, templateSepEnd) + projectContent.slice(projectSepEnd);
}

// src/cli/commands/upgrade.ts
var packageDir4 = join5(dirname5(fileURLToPath5(import.meta.url)), "../..");
var UPGRADE_USAGE = [
  "Usage: canon upgrade [--check|--dry-run] [--force] [--no-stage]",
  "",
  "Sync canon-managed files to match the installed version.",
  "  --check, --dry-run   Print the planned changes without writing files",
  "  --force              Overwrite destinations that would otherwise be refused",
  "  --no-stage           Skip the post-write git add"
].join("\n");
var UPGRADE_ARGS = { command: "upgrade", usage: UPGRADE_USAGE, booleanFlags: ["--check", "--dry-run", "--force", "--no-stage"], valueFlags: [], rejectPositionals: true };
function guardHookNotice(cwd) {
  if (!existsSync5(join5(cwd, GUARD_HOOK_PATH))) return null;
  const registration = guardHookRegistration(cwd);
  if (registration === "full") return null;
  if (registration === "partial") {
    return `Heads-up: ${GUARD_HOOK_PATH} is registered as a Claude Code hook, but its matcher does not cover every guarded tool (Bash, Edit, Write, MultiEdit) \u2014 run \`canon doctor\` to see which are missing and the settings snippet.`;
  }
  return `Heads-up: ${GUARD_HOOK_PATH} is installed but not registered as a Claude Code hook \u2014 run \`canon doctor\` for the settings snippet.`;
}
var CANON_END = "<!-- canon:end -->";
var CANON_START_RE = /<!-- canon:start[^>]* -->/;
var HEADER_ONLY_SYNC = [
  "docs/pipeline-invocations.md"
];
function mergeDelimited(templateContent, projectContent) {
  if (!CANON_START_RE.test(templateContent)) return null;
  if (!CANON_START_RE.test(projectContent)) return null;
  const templateEnd = templateContent.indexOf(CANON_END);
  const projectEnd = projectContent.indexOf(CANON_END);
  if (templateEnd === -1 || projectEnd === -1) return null;
  return templateContent.slice(0, templateEnd + CANON_END.length) + projectContent.slice(projectEnd + CANON_END.length);
}
function printDocsRefsCutoverWarning(cutoverWarnings, check) {
  if (cutoverWarnings.length === 0) return;
  console.log(`Heads-up: pre-split docs-refs checker ${check ? "would be" : "was"} replaced (inline config superseded by scripts/docs-refs-config.mjs):`);
  for (const f of cutoverWarnings) console.log(`  \u21BB ${f}`);
  console.log("");
  console.log("  If you hand-edited VALID_DIRS / NOISY_SOURCE_PATHS / MARKDOWN_ROOT_DIRS in the old");
  console.log("  checker, inspect the diff and move any custom entries into scripts/docs-refs-config.mjs:");
  if (check) {
    console.log("    (after upgrading) git diff HEAD -- scripts/docs-refs-check.mjs\n");
  } else {
    console.log("    git diff HEAD -- scripts/docs-refs-check.mjs      # what changed");
    console.log("    git show HEAD:scripts/docs-refs-check.mjs         # the pre-upgrade checker\n");
  }
}
function printStaleOverrideNudge(staleOverrides, check) {
  if (staleOverrides.length === 0) return;
  console.log(`Heads-up: canon templates ${check ? "that would be changed by this upgrade" : "changed by this upgrade"} have customized task-template overrides that ${check ? "would not be auto-updated" : "were not auto-updated"}:`);
  console.log("  These override files were NOT updated automatically; review them manually:");
  for (const overridePath of staleOverrides) {
    const name = basename(overridePath);
    console.log(`  \u21BB ${overridePath}`);
    console.log(`    diff .canon/templates/${name} ${overridePath}`);
  }
  console.log("");
}
function getTaskTemplateBasenames() {
  return CANON_OWNED.filter((rel) => rel.startsWith(".canon/templates/")).map((rel) => basename(rel));
}
function getStaleOverrides(cwd, changedOps) {
  const changedByRel = new Map(changedOps.map((op) => [op.rel, op.content]));
  if (changedByRel.size === 0) return [];
  const templateBasenames = getTaskTemplateBasenames();
  const overrideRootAbs = resolve(cwd, process.env.CANON_TASKS_DIR_OVERRIDE ?? "tasks", "_templates");
  const staleOverrides = [];
  for (const name of templateBasenames) {
    const canonRel = `.canon/templates/${name}`;
    const newTemplateContent = changedByRel.get(canonRel);
    if (newTemplateContent === void 0) continue;
    const overridePathAbs = join5(overrideRootAbs, name);
    if (!existsSync5(overridePathAbs)) continue;
    const overrideContent = readFileSync4(overridePathAbs, "utf8");
    if (overrideContent === newTemplateContent) continue;
    staleOverrides.push(relative3(cwd, overridePathAbs));
  }
  return staleOverrides;
}
function classifyDestinations(cwd, relPaths) {
  const classes = /* @__PURE__ */ new Map();
  const uniqueRelPaths = [...new Set(relPaths)];
  if (uniqueRelPaths.length === 0) return classes;
  const probe = spawnSync11("git", ["rev-parse", "--is-inside-work-tree"], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"]
  });
  const gitAvailable = probe.status === 0 && !probe.error && probe.stdout.trim() === "true";
  if (!gitAvailable) {
    for (const rel of uniqueRelPaths) {
      classes.set(rel, existsSync5(join5(cwd, rel)) ? "unverifiable" : "absent");
    }
    return classes;
  }
  const lsFiles = spawnSync11("git", ["ls-files", "-z", "--", ...uniqueRelPaths], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"]
  });
  const status = spawnSync11("git", ["status", "--porcelain=v1", "-z", "--", ...uniqueRelPaths], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"]
  });
  if (lsFiles.status !== 0 || lsFiles.error || status.status !== 0 || status.error) {
    for (const rel of uniqueRelPaths) {
      classes.set(rel, existsSync5(join5(cwd, rel)) ? "unverifiable" : "absent");
    }
    return classes;
  }
  const tracked = new Set((lsFiles.stdout ?? "").split("\0").filter(Boolean));
  const dirty = /* @__PURE__ */ new Set();
  const statusEntries = (status.stdout ?? "").split("\0");
  for (let i = 0; i < statusEntries.length; i += 1) {
    const entry = statusEntries[i];
    if (!entry) continue;
    const xy = entry.slice(0, 2);
    const rel = entry.slice(3);
    if (xy !== "??") dirty.add(rel);
    if (xy[0] === "R" || xy[0] === "C") i += 1;
  }
  for (const rel of uniqueRelPaths) {
    if (dirty.has(rel)) {
      classes.set(rel, "tracked-dirty");
      continue;
    }
    if (!tracked.has(rel)) {
      classes.set(rel, existsSync5(join5(cwd, rel)) ? "untracked-existing" : "absent");
      continue;
    }
    classes.set(rel, dirty.has(rel) ? "tracked-dirty" : "tracked-clean");
  }
  return classes;
}
function emptyRefusals() {
  return {
    trackedDirty: [],
    untrackedExisting: [],
    unverifiable: []
  };
}
function printUpgradeRefusals(refusals, prefix) {
  if (refusals.trackedDirty.length > 0) {
    console.log(`${prefix} \u2014 tracked and locally modified (commit/stash first, or pass --force):`);
    for (const f of refusals.trackedDirty) console.log(`  \u26A0 ${f}`);
    console.log("");
  }
  if (refusals.untrackedExisting.length > 0) {
    console.log(`${prefix} \u2014 exists but not tracked by git (git could not restore it after an overwrite; commit it, move it aside, or pass --force):`);
    for (const f of refusals.untrackedExisting) console.log(`  \u26A0 ${f}`);
    console.log("");
  }
  if (refusals.unverifiable.length > 0) {
    console.log(`${prefix} \u2014 git state could not be verified (git is canon upgrade's safety boundary; repair git or run inside a git repo, or pass --force):`);
    for (const f of refusals.unverifiable) console.log(`  \u26A0 ${f}`);
    console.log("");
  }
}
function runUpgrade(cwd, pkgDir, options = {}) {
  assertNoSymlinkDestinations(cwd, [
    ...CANON_OWNED,
    ...DELIMITED,
    ...HEADER_ONLY_SYNC,
    ".canon/version",
    ".gitignore",
    "scripts/docs-refs-config.mjs"
  ]);
  const upgraded = [];
  const unchanged = [];
  const skipped = [];
  const wouldUpgrade = [];
  const dirtyRefused = [];
  const refusals = emptyRefusals();
  const malformed = [];
  const cutoverWarnings = [];
  const pending = [];
  const delimitedFiles = DELIMITED;
  for (const rel of delimitedFiles) {
    const projectPath = join5(cwd, rel);
    const templatePath = join5(pkgDir, "templates", rel);
    if (!existsSync5(projectPath) || !existsSync5(templatePath)) {
      skipped.push(rel);
      continue;
    }
    const projectContent = readFileSync4(projectPath, "utf8");
    const templateContent = readFileSync4(templatePath, "utf8");
    const merged = mergeDelimited(templateContent, projectContent);
    if (merged === null) {
      skipped.push(`${rel} (no canon delimiters \u2014 run \`canon init\` to add them)`);
      continue;
    }
    if (merged === projectContent) {
      unchanged.push(rel);
      continue;
    }
    pending.push({ rel, projectPath, content: merged });
  }
  for (const rel of HEADER_ONLY_SYNC) {
    const projectPath = join5(cwd, rel);
    const templatePath = join5(pkgDir, "templates", rel);
    if (!existsSync5(templatePath)) {
      skipped.push(rel);
      continue;
    }
    const templateContent = readFileSync4(templatePath, "utf8");
    if (!existsSync5(projectPath)) {
      pending.push({ rel, projectPath, content: templateContent });
      continue;
    }
    const projectContent = readFileSync4(projectPath, "utf8");
    const merged = mergeHeaderOnly(templateContent, projectContent);
    if (merged === null) {
      skipped.push(`${rel} (no markdown table separator found \u2014 header-only sync needs the rows-below boundary)`);
      continue;
    }
    if (merged === projectContent) {
      unchanged.push(rel);
      continue;
    }
    pending.push({ rel, projectPath, content: merged });
  }
  for (const rel of CANON_OWNED) {
    const projectPath = join5(cwd, rel);
    const templatePath = join5(pkgDir, "templates", rel);
    if (!existsSync5(templatePath)) {
      skipped.push(rel);
      continue;
    }
    const templateContent = readFileSync4(templatePath, "utf8");
    if (existsSync5(projectPath)) {
      const projectContent = readFileSync4(projectPath, "utf8");
      if (projectContent === templateContent) {
        unchanged.push(rel);
        continue;
      }
    }
    pending.push({ rel, projectPath, content: templateContent });
  }
  const docsRefsCheckRel = "scripts/docs-refs-check.mjs";
  const docsRefsConfigRel = "scripts/docs-refs-config.mjs";
  const docsRefsCheckPath = join5(cwd, docsRefsCheckRel);
  const docsRefsConfigPath = join5(cwd, docsRefsConfigRel);
  const docsRefsCheckContent = existsSync5(docsRefsCheckPath) ? readFileSync4(docsRefsCheckPath, "utf8") : null;
  const docsRefsConfigExists = existsSync5(docsRefsConfigPath);
  const docsRefsConfigTemplatePath = join5(pkgDir, "templates", docsRefsConfigRel);
  const docsRefsConfigTemplateContent = existsSync5(docsRefsConfigTemplatePath) ? readFileSync4(docsRefsConfigTemplatePath, "utf8") : null;
  const isPreSplitDocsRefs = docsRefsCheckContent !== null && !docsRefsCheckContent.includes("./docs-refs-config.mjs");
  if (isPreSplitDocsRefs) {
    cutoverWarnings.push(docsRefsCheckRel);
  }
  const versionPath = join5(cwd, ".canon", "version");
  const newVersion = "3.28.0";
  const currentVersion = existsSync5(versionPath) ? readFileSync4(versionPath, "utf8").trim() : null;
  if (currentVersion !== newVersion) {
    pending.push({ rel: ".canon/version", projectPath: versionPath, content: newVersion + "\n" });
  }
  const gitignoreRel = ".gitignore";
  const gitignorePath = join5(cwd, gitignoreRel);
  const existingGitignore = existsSync5(gitignorePath) ? readFileSync4(gitignorePath, "utf8") : "";
  const desiredGitignore = upsertCanonBlock(existingGitignore, CANON_GITIGNORE_BLOCK);
  if (desiredGitignore === null) {
    malformed.push(gitignoreRel);
  } else if (desiredGitignore === existingGitignore) {
    unchanged.push(gitignoreRel);
  } else {
    pending.push({ rel: gitignoreRel, projectPath: gitignorePath, content: desiredGitignore });
  }
  const destinationClasses = classifyDestinations(cwd, [
    ...pending.map((op) => op.rel),
    docsRefsConfigRel
  ]);
  if (docsRefsConfigTemplateContent === null) {
    if (!docsRefsConfigExists) {
      skipped.push(`${docsRefsConfigRel} (missing template for cutover scaffold)`);
    }
  } else {
    const docsRefsConfigClass = destinationClasses.get(docsRefsConfigRel);
    if (docsRefsConfigClass === "absent") {
      pending.push({ rel: docsRefsConfigRel, projectPath: docsRefsConfigPath, content: docsRefsConfigTemplateContent });
    } else if (!docsRefsConfigExists) {
      pending.push({ rel: docsRefsConfigRel, projectPath: docsRefsConfigPath, content: docsRefsConfigTemplateContent });
    } else {
      const existingConfigContent = readFileSync4(docsRefsConfigPath, "utf8");
      if (existingConfigContent !== docsRefsConfigTemplateContent && (docsRefsConfigClass === "untracked-existing" || docsRefsConfigClass === "unverifiable")) {
        pending.push({ rel: docsRefsConfigRel, projectPath: docsRefsConfigPath, content: docsRefsConfigTemplateContent });
      }
    }
  }
  const clean = [];
  const trackedDirtyOps = [];
  const untrackedExistingOps = [];
  const unverifiableOps = [];
  for (const op of pending) {
    switch (destinationClasses.get(op.rel)) {
      case "tracked-dirty":
        trackedDirtyOps.push(op);
        break;
      case "untracked-existing":
        untrackedExistingOps.push(op);
        break;
      case "unverifiable":
        unverifiableOps.push(op);
        break;
      case "absent":
      case "tracked-clean":
        clean.push(op);
        break;
      default:
        unverifiableOps.push(op);
        break;
    }
  }
  const dirty = [...trackedDirtyOps, ...untrackedExistingOps, ...unverifiableOps];
  refusals.trackedDirty.push(...trackedDirtyOps.map((op) => op.rel));
  refusals.untrackedExisting.push(...untrackedExistingOps.map((op) => op.rel));
  refusals.unverifiable.push(...unverifiableOps.map((op) => op.rel));
  if (options.check) {
    const staleOverrides2 = getStaleOverrides(cwd, clean);
    for (const op of clean) wouldUpgrade.push(op.rel);
    for (const op of dirty) dirtyRefused.push(op.rel);
    return { upgraded, unchanged, skipped, wouldUpgrade, dirtyRefused, refusals, malformed, cutoverWarnings, staleOverrides: staleOverrides2 };
  }
  if (dirty.length > 0 && !options.force) {
    for (const op of dirty) dirtyRefused.push(op.rel);
    return { upgraded, unchanged, skipped, wouldUpgrade, dirtyRefused, refusals, malformed, cutoverWarnings, staleOverrides: [] };
  }
  const reportedWrites = options.force ? pending : clean;
  const staleOverrides = getStaleOverrides(cwd, reportedWrites);
  const toWrite = options.force ? pending : clean;
  assertNoSymlinkDestinations(cwd, toWrite.map((op) => op.rel));
  for (const op of toWrite) {
    mkdirSync3(dirname5(op.projectPath), { recursive: true });
    writeFileSync3(op.projectPath, op.content);
    upgraded.push(op.rel);
  }
  return { upgraded, unchanged, skipped, wouldUpgrade, dirtyRefused, refusals: emptyRefusals(), malformed, cutoverWarnings, staleOverrides };
}
function parseUpgradeArgs(args2) {
  const options = {};
  for (const arg of args2) {
    if (arg === "--check" || arg === "--dry-run") options.check = true;
    else if (arg === "--force") options.force = true;
    else if (arg === "--no-stage") options.noStage = true;
    else if (arg.startsWith("-")) {
      throw new Error(unknownOptionMessage("upgrade", arg));
    } else {
      throw new Error(unexpectedArgumentMessage("upgrade", arg));
    }
  }
  return options;
}
function upgradeCmd(args2) {
  handlePreScan(UPGRADE_ARGS, args2, { out: console.log, err: console.error, exit: (code) => process.exit(code) });
  let options;
  try {
    options = parseUpgradeArgs(args2);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
  const result = runUpgrade(process.cwd(), packageDir4, options);
  const { upgraded, unchanged, skipped, wouldUpgrade, dirtyRefused, refusals, malformed, cutoverWarnings, staleOverrides } = result;
  console.log("\ncanon upgrade" + (options.check ? " --check" : "") + "\n");
  if (options.check) {
    if (wouldUpgrade.length > 0) {
      console.log("Would update:");
      for (const f of wouldUpgrade) console.log(`  \u2191 ${f}`);
      console.log("");
    }
    if (cutoverWarnings.length > 0) {
      printDocsRefsCutoverWarning(cutoverWarnings, true);
    }
    if (staleOverrides.length > 0) {
      printStaleOverrideNudge(staleOverrides, true);
    }
    printUpgradeRefusals(refusals, "Would refuse");
    if (unchanged.length > 0) {
      console.log("Already up to date:");
      for (const f of unchanged) console.log(`  = ${f}`);
      console.log("");
    }
    if (skipped.length > 0) {
      console.log("Skipped:");
      for (const f of skipped) console.log(`  ? ${f}`);
      console.log("");
    }
    if (malformed.length > 0) {
      console.log("Malformed (manual fix needed):");
      for (const f of malformed) {
        console.log(`  \u26A0 ${f} \u2014 \`# canon:start\` has no \`# canon:end\`; add it manually, then re-run upgrade`);
      }
      console.log("");
    }
    if (wouldUpgrade.length === 0 && dirtyRefused.length === 0 && unchanged.length === 0 && skipped.length === 0 && malformed.length === 0) {
      console.log("No canon-managed files found. Run `canon init` to set up canon in this repo.\n");
    } else {
      console.log("(dry run \u2014 no files written.) Re-run without --check to apply.\n");
    }
    return;
  }
  if (dirtyRefused.length > 0) {
    printUpgradeRefusals(refusals, "Refused");
    if (malformed.length > 0) {
      console.log("Malformed (manual fix needed):");
      for (const f of malformed) {
        console.log(`  \u26A0 ${f} \u2014 \`# canon:start\` has no \`# canon:end\`; add it manually, then re-run upgrade`);
      }
      console.log("");
    }
    console.log("No files were upgraded. Resolve the refused paths and re-run, or pass `--force`.");
    process.exit(2);
  }
  if (upgraded.length > 0 && !options.noStage) {
    const r = spawnSync11("git", ["add", ...upgraded], { cwd: process.cwd(), stdio: "inherit" });
    if (r.status !== 0) {
      console.error("\nwarning: failed to stage changes \u2014 run `git add` manually.");
    }
  }
  if (upgraded.length > 0) {
    console.log("Updated:");
    for (const f of upgraded) console.log(`  \u2191 ${f}`);
    if (!options.noStage) {
      console.log("\nReview:  git diff --staged");
      console.log("Revert:  git checkout HEAD -- <file>\n");
    } else {
      console.log("\n(--no-stage: files written but not staged. Review:  git diff)");
      console.log("Stage:   git add <file>\n");
    }
  }
  if (cutoverWarnings.length > 0) {
    printDocsRefsCutoverWarning(cutoverWarnings, false);
  }
  if (staleOverrides.length > 0) {
    printStaleOverrideNudge(staleOverrides, false);
  }
  if (unchanged.length > 0) {
    console.log("Already up to date:");
    for (const f of unchanged) console.log(`  = ${f}`);
    console.log("");
  }
  if (skipped.length > 0) {
    console.log("Skipped:");
    for (const f of skipped) console.log(`  ? ${f}`);
    console.log("");
  }
  if (malformed.length > 0) {
    console.log("Malformed (manual fix needed):");
    for (const f of malformed) {
      console.log(`  \u26A0 ${f} \u2014 \`# canon:start\` has no \`# canon:end\`; add it manually, then re-run upgrade`);
    }
    console.log("");
  }
  const hookNotice = guardHookNotice(process.cwd());
  if (hookNotice) console.log(`${hookNotice}
`);
  if (upgraded.length === 0 && unchanged.length === 0 && skipped.length === 0 && malformed.length === 0) {
    console.log("No canon-managed files found. Run `canon init` to set up canon in this repo.\n");
  } else {
    console.log("Orchestrator scripts update automatically \u2014 run `npm update canon-ai` to pull the latest.\n");
  }
}

// src/cli/commands/completion.ts
var COMPLETION_SHELLS = ["bash", "zsh", "fish", "tcsh"];
var COMPLETION_USAGE = [
  "Usage: canon completion <bash|zsh|fish|tcsh>",
  "",
  "Print a shell completion script for canon.",
  "Install in bash by adding this line to ~/.bashrc:",
  '  eval "$(canon completion bash)"',
  "Install in zsh by adding this line to ~/.zshrc after compinit:",
  '  eval "$(canon completion zsh)"',
  "Install in fish by adding this line to ~/.config/fish/config.fish:",
  "  canon completion fish | source",
  "For tcsh, write the script once with `canon completion tcsh > ~/.canon-completion.tcsh`, then add `source ~/.canon-completion.tcsh` to ~/.tcshrc. A multi-line script does not survive backtick eval."
].join("\n");
var COMPLETION_ARGS = { command: "completion", usage: COMPLETION_USAGE, booleanFlags: [], valueFlags: [], rejectPositionals: true, freeTextSlots: [0], completion: { positionals: [{ kind: "shell" }] } };
function modelCommand(name, decl, path18, subcommands) {
  const slots = [...decl.completion?.positionals ?? []];
  const phase = slots.findIndex((s) => s.kind === "phase");
  const field = slots.findIndex((s) => s.kind === "settableField");
  const variadicIndex = slots.findIndex((s) => s.variadic);
  if (variadicIndex >= 0 && slots.length - variadicIndex > 2) {
    throw new Error(`Completion declaration ${path18.join(" ")} has more than one fixed positional slot after a variadic slot`);
  }
  const dependsOn = {};
  slots.forEach((slot, i) => {
    if (slot.kind === "reviewVerdict" && phase >= 0) dependsOn[i] = phase;
    if (slot.kind === "fieldValue" && field >= 0) dependsOn[i] = field;
  });
  return {
    path: path18,
    flags: [.../* @__PURE__ */ new Set([...decl.booleanFlags, ...decl.valueFlags, ...decl.equalsValueFlags ?? [], "--help", "-h"])],
    booleanFlags: [...decl.booleanFlags],
    valueFlags: [...decl.valueFlags],
    equalsValueFlags: [...decl.equalsValueFlags ?? []],
    valueFlagKinds: Object.fromEntries([.../* @__PURE__ */ new Set([...decl.valueFlags, ...decl.equalsValueFlags ?? []])].map((f) => [f, decl.completion?.valueFlags?.[f] ?? "none"])),
    positionals: slots,
    dependsOn,
    ...subcommands ? { subcommands: Object.entries(subcommands).map(([sub, d]) => modelCommand(sub, d, [...path18, sub])) } : {}
  };
}
function buildCompletionModel(registry, globalFlags) {
  const verdictsByPhase = {
    spec_review: [...VALID_VERDICTS].filter((v) => v !== "sanctioned" && v !== "spec_gap"),
    code_review: [...VALID_VERDICTS].filter((v) => v !== "sanctioned")
  };
  return {
    commands: registry.map((c) => modelCommand(c.name, c.decl, [c.name], c.subcommands)),
    globalFlags: [...globalFlags],
    values: {
      phase: [...PHASE_ORDER],
      phaseStatus: [...VALID_STATUSES],
      acceptPhase: [...ACCEPT_PHASES],
      settableField: [...SETTABLE_FIELDS],
      taskSize: [...SIZE_ORDER],
      updateChannel: [...UPDATE_CHANNELS],
      shell: [...COMPLETION_SHELLS]
    },
    verdictsByPhase,
    valuesByField: Object.fromEntries(Object.entries(TASK_SET_FIELD_VALUES).map(([k, v]) => [k, [...v ?? []]]))
  };
}
function q(value) {
  return `'${value.replace(/'/g, "'\\''")}'`;
}
function taskCmd3(model) {
  return model.commands.find((c) => c.path[0] === "task");
}
function records(model) {
  return model.commands.flatMap((c) => [c, ...c.subcommands ?? []]);
}
function positionalAction(kind, record, slotIndex, shell, model) {
  const print = (values2) => shell === "fish" ? `string split ' ' -- ${q(values2.join(" "))}` : shell === "zsh" ? `items=${q(values2.join(" "))}; print -l -- \${(s: :)items}` : `printf '%s\\n' ${values2.map(q).join(" ")}`;
  if (kind === "taskId") return shell === "fish" ? "__canon_task_ids" : "_canon_task_ids";
  if (kind === "reviewVerdict") {
    const dependency = record.dependsOn[slotIndex];
    const phaseRef = shell === "bash" ? `\${positionals[${dependency}]}` : shell === "zsh" ? `\${positionals[${dependency + 1}]}` : `$positionals[${dependency + 1}]`;
    const entries = Object.entries(model.verdictsByPhase).map(([phase, values2]) => shell === "fish" ? `case ${q(phase)}
          ${print(values2)}` : `${q(phase)}) ${print(values2)} ;;`).join(shell === "fish" ? "\n" : " ");
    return shell === "fish" ? `switch ${phaseRef}
          ${entries}
        end` : `case ${phaseRef} in ${entries} esac`;
  }
  if (kind === "fieldValue") {
    const dependency = record.dependsOn[slotIndex];
    const fieldRef = shell === "bash" ? `\${positionals[${dependency}]}` : shell === "zsh" ? `\${positionals[${dependency + 1}]}` : `$positionals[${dependency + 1}]`;
    const entries = Object.entries(model.valuesByField).map(([field, values2]) => shell === "fish" ? `case ${q(field)}
          ${print(values2)}` : `${q(field)}) ${print(values2)} ;;`).join(shell === "fish" ? "\n" : " ");
    return shell === "fish" ? `switch ${fieldRef}
          ${entries}
        end` : `case ${fieldRef} in ${entries} esac`;
  }
  const values = model.values[kind];
  return values ? print(values) : ":";
}
function valueFlagCaseEntries(model, shell) {
  return records(model).flatMap((record) => Object.entries(record.valueFlagKinds).map(([flag, kind]) => {
    const key = q(`${record.path.join(" ")}:${flag}`);
    return shell === "fish" ? `case ${key}
          set pending 1
          set valKind ${kind}
          set equalsAllowed ${record.equalsValueFlags.includes(flag) ? 1 : 0}
          continue` : `${key}) pending=1; val=${kind}; equalsAllowed=${record.equalsValueFlags.includes(flag) ? 1 : 0}; continue ;;`;
  })).join(shell === "fish" ? "\n        " : " ");
}
function equalsFlagCaseEntries(model, shell) {
  return records(model).flatMap((record) => record.equalsValueFlags.map((flag) => {
    const prefix = q(`${record.path.join(" ")}:${flag}=`);
    return shell === "fish" ? `case ${q(`${record.path.join(" ")}:${flag}=*`)}
          continue` : `${prefix}*) continue ;;`;
  })).join(shell === "fish" ? "\n        " : " ");
}
function valueKindCaseEntries(model, shell) {
  const entries = [...Object.entries(model.values), ["taskId", []]];
  return entries.map(([kind, values]) => {
    const taskIds = shell === "fish" ? "__canon_task_ids" : "_canon_task_ids";
    if (kind === "taskId") return shell === "fish" ? `case ${kind}
          ${taskIds}` : `${kind}) ${taskIds} ;;`;
    const action = shell === "fish" ? `string split ' ' -- ${q(values.join(" "))}` : shell === "zsh" ? `items=${q(values.join(" "))}; print -l -- \${(s: :)items}` : `printf '%s\\n' ${values.map(q).join(" ")}`;
    return shell === "fish" ? `case ${kind}
          ${action}` : `${kind}) ${action} ;;`;
  }).join(shell === "fish" ? "\n        " : " ");
}
function positionalCaseEntries(model, shell) {
  return records(model).flatMap((record) => {
    const slots = record.positionals;
    const variadicIndex = slots.findIndex((slot) => slot.variadic);
    if (variadicIndex >= 0 && variadicIndex === slots.length - 1) {
      const action = positionalAction(slots[variadicIndex].kind, record, variadicIndex, shell, model);
      const path18 = q(record.path.join(" "));
      return [shell === "fish" ? `case ${q(`${record.path.join(" ")}:*`)}
      if test $n -ge ${variadicIndex}
        ${action}
      end` : `${path18}:*) if [ "$n" -ge ${variadicIndex} ]; then ${action}; fi ;;`];
    }
    if (variadicIndex >= 0 && variadicIndex < slots.length - 1) {
      const taskIds = positionalAction(slots[variadicIndex].kind, record, variadicIndex, shell, model);
      const trailing = slots.slice(variadicIndex + 1).map((slot, offset) => positionalAction(slot.kind, record, variadicIndex + offset + 1, shell, model));
      const path18 = q(record.path.join(" "));
      if (shell === "fish") return [`case ${q(`${record.path.join(" ")}:*`)}
      if test $n -le ${variadicIndex}
        ${taskIds}
      else
        ${taskIds}
        ${trailing.join("\n        ")}
      end`];
      return [`${path18}:*) if [ "$n" -le ${variadicIndex} ]; then ${taskIds}; else ${taskIds}; ${trailing.join("; ")}; fi ;;`];
    }
    return slots.map((slot, index) => {
      const action = positionalAction(slot.kind, record, index, shell, model);
      return shell === "fish" ? `case ${q(`${record.path.join(" ")}:${index}`)}
      ${action}` : `${q(`${record.path.join(" ")}:${index}`)}) ${action} ;;`;
    });
  }).join(shell === "fish" ? "\n    " : " ");
}
function renderBash(model) {
  const task = taskCmd3(model);
  const flags = records(model).map((c) => `${q(c.path.join(" "))}) printf '%s\\n' ${c.flags.map(q).join(" ")} ;;`).join(" ");
  const valueFlags = valueFlagCaseEntries(model, "bash");
  const equalsFlags = equalsFlagCaseEntries(model, "bash");
  const valueKinds = valueKindCaseEntries(model, "bash");
  const positionals = positionalCaseEntries(model, "bash");
  return `# Generated by canon's completion command.
_canon_task_ids() { ( common=$(command git rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || exit 0; root=\${common%/*}; [ -d "$root/tasks" ] || exit 0; shopt -s nullglob; shopt -u failglob 2>/dev/null; for d in "$root"/tasks/*/; do d=\${d%/}; n=\${d##*/}; case $n in _*|.*) continue;; esac; printf '%s\\n' "$n"; done ); }
_canon_candidates() {
  local cur="$1"; shift; local -a w=("$@") positionals=(); local cmd= sub= path= pending=0 val=none word n=0 equalsAllowed=0
  cmd=\${w[0]-}; sub=\${w[1]-}; path="$cmd"
  if [ "$cmd" = task ] && [ -n "$sub" ] && [[ "$sub" != -* ]]; then path="task $sub"; fi
  if [ -z "$cmd" ]; then if [[ "$cur" == -* ]]; then printf '%s\\n' ${model.globalFlags.map(q).join(" ")}; else printf '%s\\n' ${model.commands.map((c) => q(c.path[0])).join(" ")}; fi; return; fi
  if [[ "$cur" == -* ]]; then case "$path" in ${flags} *) printf '%s\\n' ${model.globalFlags.map(q).join(" ")} ;; esac; return; fi
  if [ "$cmd" = task ] && [ -z "$sub" ]; then printf '%s\\n' ${(task.subcommands ?? []).map((c) => q(c.path[1])).join(" ")}; return; fi
  shift; if [ "$cmd" = task ] && [ -n "$sub" ] && [[ "$sub" != -* ]]; then shift; fi
  for word in "$@"; do
    if [ "$pending" -eq 1 ]; then if [ "$word" = '=' ] && [ "$equalsAllowed" -eq 1 ]; then continue; fi; pending=0; val=none; equalsAllowed=0; if [ "$word" = '=' ]; then continue; fi; continue; fi
    case "$path:$word" in ${valueFlags} esac
    case "$path:$word" in ${equalsFlags} esac
    case "$word" in '=') continue;; -*) continue;; esac
    positionals+=("$word")
  done
  if [ "$pending" -eq 1 ]; then if [[ "$cur" == =* ]] && [ "$equalsAllowed" -ne 1 ]; then return; fi; case "$val" in ${valueKinds} esac; return; fi
  n=\${#positionals[@]}
  case "$path:$n" in ${positionals} *) : ;; esac
}
_canon() { local cur=\${COMP_WORDS[COMP_CWORD]} candidate; local -a words=(); COMPREPLY=(); local i; for ((i=1;i<COMP_CWORD;i++)); do words+=("\${COMP_WORDS[i]}"); done; while IFS= read -r candidate; do [[ $candidate == "$cur"* ]] && COMPREPLY+=("$candidate"); done < <(_canon_candidates "$cur" "\${words[@]}"); }
complete -F _canon canon
`;
}
function renderZsh(model) {
  const commands = q(model.commands.map((c) => c.path[0]).join(" "));
  const task = taskCmd3(model);
  const subs = q((task.subcommands ?? []).map((c) => c.path[1]).join(" "));
  const flags = records(model).map((c) => `${q(c.path.join(" "))}) items=${q(c.flags.join(" "))}; print -l -- \${(s: :)items} ;;`).join(" ");
  const valueFlags = valueFlagCaseEntries(model, "zsh");
  const equalsFlags = equalsFlagCaseEntries(model, "zsh");
  const valueKinds = valueKindCaseEntries(model, "zsh");
  const positionals = positionalCaseEntries(model, "zsh");
  return `# Generated by canon's completion command.
_canon_task_ids() { emulate -L zsh; local common root d n; common=$(command git rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 0; root=\${common%/*}; [[ -d $root/tasks ]] || return 0; for d in $root/tasks/*(/N); do n=\${d:t}; [[ $n == _* || $n == .* ]] && continue; print -r -- $n; done }
_canon_candidates() {
  emulate -L zsh; local cur=$1; shift; local -a w=("$@") positionals=(); local cmd sub cmdpath word val=none pending=0 n=0 items equalsAllowed=0
  cmd=\${w[1]-}; sub=\${w[2]-}; cmdpath=$cmd
  if [[ -z $cmd ]]; then if [[ $cur == -* ]]; then items=${q(model.globalFlags.join(" "))}; else items=${commands}; fi; print -l -- \${(s: :)items}; return; fi
  if [[ $cmd == task && -n $sub && $sub != -* ]]; then cmdpath="task $sub"; fi
  if [[ $cur == -* ]]; then case "$cmdpath" in ${flags} *) items=${q(model.globalFlags.join(" "))}; print -l -- \${(s: :)items};; esac; return; fi
  if [[ $cmd == task && -z $sub ]]; then items=${subs}; print -l -- \${(s: :)items}; return; fi
  if [[ $cmd == task && -n $sub && $sub != -* ]]; then shift; shift; else shift; fi
  for word in "$@"; do
    if (( pending )); then if [[ $word == = && $equalsAllowed == 1 ]]; then continue; fi; pending=0; val=none; equalsAllowed=0; if [[ $word == = ]]; then continue; fi; continue; fi
    case "$cmdpath:$word" in ${valueFlags} esac
    case "$cmdpath:$word" in ${equalsFlags} esac
    case $word in = ) continue;; -* ) continue;; esac
    positionals+=("$word")
  done
  if (( pending )); then if [[ $cur == \\=* && $equalsAllowed != 1 ]]; then return; fi; case $val in ${valueKinds} esac; return; fi
  n=\${#positionals[@]}
  case "$cmdpath:$n" in ${positionals} *) : ;; esac
}
_canon() { local -a c; c=("\${(@f)$(_canon_candidates "\${words[CURRENT]}" "\${(@)words[2,CURRENT-1]}")}"); c=(\${c:#}); compadd -a c }
if (( $+functions[compdef] )); then compdef _canon canon; else print -u2 'canon completion: compdef not found; load compinit before this line'; fi
`;
}
function renderFish(model) {
  const commands = q(model.commands.map((c) => c.path[0]).join(" "));
  const globalFlags = q(model.globalFlags.join(" "));
  const task = taskCmd3(model);
  const subcommands = q((task.subcommands ?? []).map((c) => c.path[1]).join(" "));
  const flags = records(model).map((c) => `case ${q(c.path.join(" "))}
      string split ' ' -- ${q(c.flags.join(" "))}`).join("\n    ");
  const valueFlags = valueFlagCaseEntries(model, "fish");
  const equalsFlags = equalsFlagCaseEntries(model, "fish");
  const valueKinds = valueKindCaseEntries(model, "fish");
  const positionals = positionalCaseEntries(model, "fish");
  return `# Generated by canon's completion command.
function __canon_task_ids
  set -l common (command git rev-parse --path-format=absolute --git-common-dir 2>/dev/null); or return 0
  set -l root (string replace -r '/[^/]*$' '' -- $common)
  test -d "$root/tasks"; or return 0
  for d in $root/tasks/*/
    set -l n (string replace -r '.*/' '' -- (string replace -r '/$' '' -- $d))
    string match -q -- '_*' $n; and continue
    string match -q -- '.*' $n; and continue
    printf '%s\\n' $n
  end
end
function __canon_candidates
  set -l cur
  set -l words
  if test (count $argv) -gt 0
    set cur $argv[1]
    set -e argv[1]
    set words canon $argv
  else
    set words (commandline -opc)
    set cur (commandline -ct)
  end
  set -l countWords (count $words)
  if test $countWords -le 1
    if string match -q -- '-*' $cur; string split ' ' -- ${globalFlags}; else string split ' ' -- ${commands}; end
    return
  end
  set -l cmd $words[2]
  set -l sub ''
  set -l cmdpath $cmd
  set -l wantsSubcommands 0
  if test "$cmd" = task
    if test $countWords -le 2
      set wantsSubcommands 1
    else if string match -q -- '-*' $words[3]
      set wantsSubcommands 1
    else
      set sub $words[3]
      set cmdpath "task $sub"
      set -e words[1..3]
    end
  else
    set -e words[1..2]
  end
  if string match -q -- '-*' $cur
    switch "$cmdpath"
      ${flags}
      case '*'
        string split ' ' -- ${globalFlags}
    end
    return
  end
  if test $wantsSubcommands -eq 1
    string split ' ' -- ${subcommands}
    return
  end
  set -l pending 0
  set -l equalsAllowed 0
  set -l valKind none
  set -l positionals
  for word in $words
    if test $pending -eq 1
      if test "$word" = '='; and test $equalsAllowed -eq 1; continue; end
      set pending 0
      set valKind none
      set equalsAllowed 0
      if test "$word" = '='; continue; end
      continue
    end
    switch "$cmdpath:$word"
        ${valueFlags}
    end
    switch "$cmdpath:$word"
        ${equalsFlags}
    end
    if test "$word" = '='; continue; end
    if string match -q -- '-*' $word; continue; end
    set positionals $positionals $word
  end
  if test $pending -eq 1
    if string match -q -- '=*' $cur; and test $equalsAllowed -ne 1; return; end
    switch $valKind
        ${valueKinds}
      case '*'
        true
    end
    return
  end
  set -l n (count $positionals)
  switch "$cmdpath:$n"
    ${positionals}
    case '*'
      true
  end
end
complete -c canon -f -a '(__canon_candidates)'
`;
}
function tcshFlagProgram(model) {
  const rows = records(model).map((c) => `${c.path.join(" ")}\\t${c.flags.join(" ")}`).join("\\n").replace(/'/g, "'\\''");
  return `BEGIN { split("${rows.replace(/"/g, '\\"')}", lines, "\\n"); split(ENVIRON["COMMAND_LINE"], w, " "); cmd=w[2]; subcmd=w[3]; path=cmd; if (cmd == "task" && substr(subcmd,1,1) == "-") subcmd=""; if (cmd == "task" && subcmd != "") path=cmd " " subcmd; for (i in lines) { split(lines[i], row, "\\t"); if (row[1] == path) { print row[2]; exit } } if (cmd == "task" && subcmd == "") { print "${taskCmd3(model)?.flags.join(" ")}"; exit } print "${model.globalFlags.join(" ")}" }`;
}
function renderTcsh(model) {
  const cmdNames = model.commands.map((c) => c.path[0]).join(" ");
  const task = taskCmd3(model);
  const awk = tcshFlagProgram(model).replace(/[\r\n]/g, " ").replace(/'/g, "'\\''");
  return `# Generated by canon's completion command.
complete canon 'p/1/(${cmdNames} ${model.globalFlags.join(" ")})/' 'C/-/\`awk '\\''${awk}'\\''\`/' 'n/task/(${(task.subcommands ?? []).map((c) => c.path[1]).join(" ")})/'
`;
}
function renderCompletion(shell, model) {
  const script = shell === "bash" ? renderBash(model) : shell === "zsh" ? renderZsh(model) : shell === "fish" ? renderFish(model) : renderTcsh(model);
  return `${script.trimEnd()}
`;
}
function completionCmd(args2, registry, globalFlags, deps = {}) {
  const io = { out: deps.stdout ?? console.log, err: deps.stderr ?? console.error, exit: deps.exit ?? ((code) => process.exit(code)) };
  handlePreScan(COMPLETION_ARGS, args2, io);
  const shell = args2[0];
  const fail = (message) => {
    io.err(message);
    return io.exit(1);
  };
  if (shell === void 0) return fail(`Missing shell. Expected one of: ${COMPLETION_SHELLS.join(", ")}.
Run 'canon completion --help' for usage.`);
  if (shell.startsWith("-")) return fail(unknownOptionMessage("completion", shell));
  if (!COMPLETION_SHELLS.includes(shell)) return fail(`Unknown shell: ${shell}. Expected one of: ${COMPLETION_SHELLS.join(", ")}.
Run 'canon completion --help' for usage.`);
  io.out(renderCompletion(shell, buildCompletionModel(registry, globalFlags)).trimEnd());
}

// src/cli/registry.ts
var COMMAND_REGISTRY = [
  { name: "init", decl: INIT_ARGS },
  { name: "doctor", decl: DOCTOR_ARGS },
  { name: "task", decl: TASK_ARGS, subcommands: TASK_SUBCOMMAND_ARGS },
  { name: "run", decl: RUN_ARGS },
  { name: "watch", decl: WATCH_ARGS },
  { name: "stop", decl: STOP_ARGS },
  { name: "update", decl: UPDATE_ARGS },
  { name: "upgrade", decl: UPGRADE_ARGS },
  { name: "completion", decl: COMPLETION_ARGS }
];
var GLOBAL_FLAGS = ["--help", "-h", "--version", "-v"];

// src/cli/index.ts
var [, , command, ...args] = process.argv;
function printHelp() {
  console.log(`canon-ai \u2014 spec-first multi-agent coding pipeline

Usage: canon <command> [args]

Commands:
  init                Set up canon in the current repo
  doctor              Verify environment and canon setup
  task <subcommand>   Create tasks and track pipeline phases
  run <id...>         Run the pipeline for one or more tasks
  watch <id>          Wait on a detached run; print one summary line
  stop <id>           Stop a detached canon run
  update              Update the canon-ai package itself
  upgrade             Sync vendored files to match the installed version
  completion <shell>  Print a shell completion script

Typical workflow:
  canon task new <id> "Title"   Create the task dir, then write spec.md with Claude Code
  canon run <id>                Run the pipeline (after the spec is approved)
  canon watch <id>              Wait for a detached run to settle
  canon run <id> --pr           Open a draft PR when the task reaches human_review

Global:
  --version, -v       Print canon-ai version
  --help, -h          Show this help

Run 'canon <command> --help' for details.`);
}
function printVersion() {
  console.log("3.28.0");
}
switch (command) {
  case "doctor":
    doctorCmd(args);
    break;
  case "init":
    initCmd(args);
    break;
  case "run":
    runCmd(args);
    break;
  case "stop":
    stopCmd(args);
    break;
  case "task":
    taskCmd2(args);
    break;
  case "watch":
    watchCmd(args);
    break;
  case "update":
    updateCmd(args);
    break;
  case "upgrade":
    upgradeCmd(args);
    break;
  case "completion":
    completionCmd(args, COMMAND_REGISTRY, GLOBAL_FLAGS);
    break;
  case "--version":
  case "-v":
    printVersion();
    break;
  case "--help":
  case "-h":
  case void 0:
    printHelp();
    break;
  default:
    console.error(`Unknown command: ${command}
`);
    printHelp();
    process.exit(1);
}
