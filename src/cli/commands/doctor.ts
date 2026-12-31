import { loadRolesSection } from '../../orchestrator/docs-freshness.js';
import { AGY_ENV, loadAgyConfig, requiredAgentBackends, roleConfigFor, resolveProviderSetting, PROVIDER_SETTING_NAME, type Provider } from '../../orchestrator/policy.js';
import { agyResolvableModels, agyReachablePhases, type AgyPhase } from '../../lib/pipeline-policy.js';
import { loadCodexSection, loadCodeReviewSection, loadDocsFreshnessConfig, resolveDocsFreshness, matchesDocsGlob, formatUnknownKeysWarning } from '../../orchestrator/docs-freshness.js';
import { execSync, spawnSync } from 'child_process';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'fs';
import { homedir } from 'os';
import { dirname, join, relative, sep as pathSep } from 'path';
import { HEARTBEAT_STALE_AFTER_MS, isHeartbeatStale } from '../../orchestrator/heartbeat.js';
import { CANON_LOG_HEADERS, getQualityLogFile, locateLogTable } from '../../orchestrator/quality-log.js';
import { gatherRunContext, isStatusJson } from '../../orchestrator/run-context.js';
import { type StatusJson } from '../../orchestrator/types.js';
import { CANON_RUNTIME_GITIGNORE_PATTERNS } from '../../lib/canon-block.js';
import { isTaskEntry, resolveProjectRoot, tasksDir } from '../../lib/project-root.js';
import { INSTALL_HINTS, isAvailable } from '../deps.js';
import { handlePreScan, type ArgDeclaration } from '../../lib/cli-args.js';

export const DOCTOR_USAGE = 'Usage: canon doctor\n\nVerify environment and canon setup.';
export const DOCTOR_ARGS: ArgDeclaration = { command: 'doctor', usage: DOCTOR_USAGE, booleanFlags: [], valueFlags: [] };

interface Check {
    label: string;
    status: 'pass' | 'warn' | 'fail';
    detail?: string;
}

export const EXPECTED_TEMPLATES = [
    'spec.md', 'plan.md', 'handoff.md', 'review.md',
    'done.md', 'spec-review.md', 'notes.md', 'status.json', 'pr-body.md',
];

// Canon's recommended .claude/settings.json permissions.allow entries.
// Kept in sync with README's "Skip the permission prompts" block — the
// `README "Skip the permission prompts" allowlist matches RECOMMENDED_ALLOW`
// test in tests/cli.test.ts will fail CI if these drift apart.
//
// Most entries are for *pipeline composition* — Claude prefers its built-in
// Read / Glob / Grep tools for raw file reads and codebase search; bash
// equivalents (`cat`, `head`, `grep`, etc.) are only reached for when
// commands need to be chained (e.g., `cat foo.json | jq '.bar'`).
export const RECOMMENDED_ALLOW = [
    'Bash(git *)',
    'Bash(gh *)',
    'Bash(sed *)',
    'Bash(awk *)',
    'Bash(ls *)',
    'Bash(find *)',
    'Bash(fd *)',
    'Bash(cat *)',
    'Bash(head *)',
    'Bash(tail *)',
    'Bash(grep *)',
    'Bash(rg *)',
    'Bash(wc *)',
    'Bash(echo *)',
    'Bash(tr *)',
    'Bash(xargs *)',
    'Bash(tee *)',
    'Bash(jq *)',
    'Bash(npm run *)',
    // Both bare and `*`-suffixed forms are required: Claude Code's `Bash(npm
    // test *)` pattern matches `npm test --watch` etc. but does not match
    // bare `npm test` (no trailing space for the glob to consume). Bare and
    // flagged forms are both common — CI runs `npm test` bare and
    // `npm audit --omit=dev` flagged.
    'Bash(npm test)',
    'Bash(npm test *)',
    'Bash(npm audit)',
    'Bash(npm audit *)',
    'Bash(npm ci)',
    'Bash(npm ci *)',
    'Bash(npx canon *)',
    'Bash(npx tsc *)',
    'Bash(canon *)',
    'Bash(codex *)',
    'Skill(canon-init)',
    'Skill(canon-spec)',
    'Skill(canon-spec:*)',
    'Skill(canon-pipeline)',
    'Skill(canon-pipeline:*)',
    'Skill(canon-status)',
    'Skill(canon-status:*)',
    'Skill(canon-changelog)',
    'Skill(canon-changelog:*)',
    'Skill(canon-spec-review)',
    'Skill(canon-spec-review:*)',
    'Skill(canon-inline-review)',
    'Skill(canon-inline-review:*)',
    'Skill(canon-sweep)',
    'Skill(canon-sweep:*)',
    'Skill(canon-prune)',
    'Skill(canon-prune:*)',
];

export const GUARD_HOOK_PATH = '.claude/hooks/canon-guard.mjs';
export const GUARD_HOOK_TOOLS = ['Bash', 'Edit', 'Write', 'MultiEdit'] as const;
// Kept identical to the README "Guard hooks" JSON block; tests/cli.test.ts checks for drift.
export const RECOMMENDED_GUARD_HOOKS = {
    hooks: {
        PreToolUse: [{
            matcher: 'Bash|Edit|Write|MultiEdit',
            hooks: [{
                type: 'command',
                command: 'test -f "$CLAUDE_PROJECT_DIR/.claude/hooks/canon-guard.mjs" && node "$CLAUDE_PROJECT_DIR/.claude/hooks/canon-guard.mjs" || true',
                timeout: 10,
            }],
        }],
    },
} as const;

export type GuardHookRegistration = 'full' | 'partial' | 'none';

export const CODEX_GUARD_HOOK_TOOLS = ['Bash'] as const;
export const RECOMMENDED_CODEX_GUARD_HOOKS = {
    hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'root=$(git rev-parse --show-toplevel 2>/dev/null); test -n "$root" && test -f "$root/.claude/hooks/canon-guard.mjs" && node "$root/.claude/hooks/canon-guard.mjs" || true', timeout: 10 }] }] },
} as const;
export const AGY_GUARD_HOOK_TOOLS = ['run_command', 'write_file', 'edit_file'] as const;
export const RECOMMENDED_AGY_GUARD_HOOKS = {
    'canon-guard': { PreToolUse: [{ matcher: 'run_command|write_file|edit_file', hooks: [{ type: 'command', command: 'test -f ../.claude/hooks/canon-guard.mjs && node ../.claude/hooks/canon-guard.mjs || true', timeout: 10 }] }] },
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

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
    const entries = Array.isArray(preToolUse) ? preToolUse : preToolUse === undefined ? [] : [preToolUse];
    const tools = new Set<string>();
    for (const entry of entries) {
        if (!isRecord(entry)) continue;
        const innerHooks = Array.isArray(entry.hooks) ? entry.hooks : [];
        if (!innerHooks.some(hook => isRecord(hook) && typeof hook.command === 'string' && hook.command.includes('canon-guard.mjs'))) continue;
        for (const tool of targets) if (matcherCovers(entry.matcher, tool)) tools.add(tool);
    }
    return tools;
}

type HookConfig =
    | { status: 'missing' | 'invalid' }
    | { status: 'unreadable'; message: string }
    | { status: 'ok'; value: unknown };
function readHookConfig(filePath: string): HookConfig {
    let raw: string;
    try { raw = readFileSync(filePath, 'utf8'); }
    catch (error) {
        if ((error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') return { status: 'missing' };
        return { status: 'unreadable', message: error instanceof Error ? error.message : String(error) };
    }
    try { return { status: 'ok', value: JSON.parse(raw) as unknown }; }
    catch { return { status: 'invalid' }; }
}

function guardScriptPresent(cwd: string): boolean {
    try { return statSync(join(cwd, GUARD_HOOK_PATH)).isFile(); }
    catch { return false; }
}

function readGuardHookTools(settingsPath: string): Set<string> {
    const config = readHookConfig(settingsPath);
    if (config.status !== 'ok' || !isRecord(config.value) || !isRecord(config.value.hooks)) return new Set();
    return guardedTools(config.value.hooks.PreToolUse, GUARD_HOOK_TOOLS);
}

export function guardHookRegistration(cwd: string): GuardHookRegistration {
    const tools = new Set<string>();
    for (const settingsPath of [join(cwd, '.claude', 'settings.json'), join(cwd, '.claude', 'settings.local.json')]) {
        readGuardHookTools(settingsPath).forEach(tool => tools.add(tool));
    }
    if (GUARD_HOOK_TOOLS.every(tool => tools.has(tool))) return 'full';
    return tools.size > 0 ? 'partial' : 'none';
}

export function checkGuardHook(cwd: string): Check {
    const scriptPresent = guardScriptPresent(cwd);
    const registration = guardHookRegistration(cwd);
    if (scriptPresent && registration === 'full') return { label: GUARD_HOOK_PATH, status: 'pass', detail: 'registered for Bash, Edit, Write and MultiEdit' };
    const missingTools = GUARD_HOOK_TOOLS.filter(tool => !readGuardHookToolsFromProject(cwd).has(tool));
    const problems: string[] = [];
    if (!scriptPresent) problems.push('script missing — run `canon upgrade` to restore it');
    if (registration === 'none') problems.push('not registered in `.claude/settings.json` or `.claude/settings.local.json`');
    if (registration === 'partial') problems.push(`registered, but its matcher misses ${missingTools.join(', ')} — use matcher Bash|Edit|Write|MultiEdit`);
    return { label: GUARD_HOOK_PATH, status: 'warn', detail: `${problems.join('; ')} — merge this snippet into your Claude Code settings (see the canon-ai README "Guard hooks"):
${JSON.stringify(RECOMMENDED_GUARD_HOOKS, null, 2)}` };
}

function readGuardHookToolsFromProject(cwd: string): Set<string> {
    const tools = new Set<string>();
    for (const settingsPath of [join(cwd, '.claude', 'settings.json'), join(cwd, '.claude', 'settings.local.json')]) readGuardHookTools(settingsPath).forEach(tool => tools.add(tool));
    return tools;
}

export function checkCodexGuardHook(cwd: string): Check {
    const config = readHookConfig(join(cwd, '.codex', 'hooks.json'));
    const tools = config.status === 'ok' && isRecord(config.value) && isRecord(config.value.hooks)
        ? guardedTools(config.value.hooks.PreToolUse, CODEX_GUARD_HOOK_TOOLS) : new Set<string>();
    const problems: string[] = [];
    if (!guardScriptPresent(cwd)) problems.push('script missing — run `canon upgrade` to restore it');
    if (config.status === 'unreadable') problems.push(`could not read \`.codex/hooks.json\` (${config.message})`);
    else if (config.status === 'invalid') problems.push('`.codex/hooks.json` is not valid JSON; fix the file first');
    else if (!tools.has('Bash')) problems.push('canon-guard.mjs is not registered for Bash in `.codex/hooks.json`');
    if (problems.length === 0) return { label: '.codex/hooks.json', status: 'pass', detail: 'registered for Bash (apply_patch is not covered)' };
    return { label: '.codex/hooks.json', status: 'warn', detail: `${problems.join('; ')} — merge this snippet into .codex/hooks.json, then approve the hook with /hooks in Codex CLI (inline hooks in .codex/config.toml are not checked; see the canon-ai README Guard hooks):\n${JSON.stringify(RECOMMENDED_CODEX_GUARD_HOOKS, null, 2)}` };
}

export function checkAgyGuardHook(cwd: string): Check {
    const config = readHookConfig(join(cwd, '.agents', 'hooks.json'));
    const tools = new Set<string>();
    if (config.status === 'ok' && isRecord(config.value)) {
        for (const entry of Object.values(config.value)) {
            if (!isRecord(entry) || entry.enabled === false) continue;
            guardedTools(entry.PreToolUse, AGY_GUARD_HOOK_TOOLS).forEach(tool => tools.add(tool));
        }
    }
    const missing = AGY_GUARD_HOOK_TOOLS.filter(tool => !tools.has(tool));
    const problems: string[] = [];
    if (!guardScriptPresent(cwd)) problems.push('script missing — run `canon upgrade` to restore it');
    if (config.status === 'unreadable') problems.push(`could not read \`.agents/hooks.json\` (${config.message})`);
    else if (config.status === 'invalid') problems.push('`.agents/hooks.json` is not valid JSON');
    else if (missing.length === AGY_GUARD_HOOK_TOOLS.length) problems.push(`not registered in \`.agents/hooks.json\` for ${missing.join(', ')}`);
    else if (missing.length > 0) problems.push(`registered, but misses ${missing.join(', ')}`);
    if (problems.length === 0) return { label: '.agents/hooks.json', status: 'pass', detail: 'registered for run_command, write_file and edit_file (write_file/edit_file hook payload not yet verified live)' };
    return { label: '.agents/hooks.json', status: 'warn', detail: `${problems.join('; ')} — merge this snippet into \`.agents/hooks.json\` (see the canon-ai README "Guard hooks"):\n${JSON.stringify(RECOMMENDED_AGY_GUARD_HOOKS, null, 2)}` };
}

// Canon's recommended discovery nudge for adopter AGENTS.md / CLAUDE.md files.
// Kept in sync with README's "Discovery nudge" block — the
// `README "Discovery nudge" text matches RECOMMENDED_NUDGE` test in
// tests/cli.test.ts will fail CI if these drift apart.
export const RECOMMENDED_NUDGE = [
    'This project uses canon, a spec-first multi-agent pipeline.',
    'Route new features / fixes / refactors through the canon skills.',
    'Start with `/canon-spec` rather than implementing directly.',
].join('\n');

export const MIN_CLAUDE_VERSION = { major: 2, minor: 1, patch: 72 };

export interface ParsedClaudeVersion {
    major: number;
    minor: number;
    patch: number;
}

export function parseClaudeVersion(raw: string): ParsedClaudeVersion | null {
    const match = raw.trim().match(/^(\d+)\.(\d+)\.(\d+)/);
    if (!match) return null;
    return {
        major: parseInt(match[1], 10),
        minor: parseInt(match[2], 10),
        patch: parseInt(match[3], 10),
    };
}

// --- individual checks ---

export function checkPlatform(): Check {
    const isWindows = process.platform === 'win32';
    if (!isWindows) return { label: 'platform', status: 'pass' };
    const isWSL = existsSync('/proc/version') &&
        readFileSync('/proc/version', 'utf8').toLowerCase().includes('microsoft');
    if (isWSL) return { label: 'platform (WSL)', status: 'pass' };
    return {
        label: 'platform',
        status: 'warn',
        detail: 'Windows without WSL — canon is untested here; use WSL for best results',
    };
}

/** Node majors canon is tested on; must match package.json engines.node. */
export const SUPPORTED_NODE_MAJORS: readonly number[] = [24, 26];

/** Build floor (tsup target node24), deliberately separate from supported majors. */
const NODE_BUILD_FLOOR = 24;

export function checkNodeVersion(version: string = process.version): Check {
    const match = version.match(/^v(\d+)/);
    const major = match ? parseInt(match[1], 10) : 0;
    const label = `node ${version}`;
    if (major < NODE_BUILD_FLOOR) {
        return {
            label,
            status: 'fail',
            detail: 'node 24+ required — https://nodejs.org',
        };
    }
    if (SUPPORTED_NODE_MAJORS.includes(major)) return { label, status: 'pass' };
    return {
        label,
        status: 'warn',
        detail: `untested Node major; canon supports ${SUPPORTED_NODE_MAJORS.join(' and ')} — https://nodejs.org`,
    };
}

export function checkBinary(cmd: string, required: boolean, hint: string): Check {
    if (isAvailable(cmd)) return { label: cmd, status: 'pass' };
    return {
        label: cmd,
        status: required ? 'fail' : 'warn',
        detail: hint,
    };
}

type ClaudeVersionRunner = () => string;

const defaultClaudeVersionRunner: ClaudeVersionRunner = () => execSync('claude --version', { encoding: 'utf8' });

export function checkClaudeVersion(runner: ClaudeVersionRunner = defaultClaudeVersionRunner): Check {
    let raw: string;
    try {
        raw = runner();
    } catch {
        return {
            label: 'claude (version unreadable)',
            status: 'warn',
            detail: 'Could not read `claude --version` output — verify your Claude Code install',
        };
    }

    const parsed = parseClaudeVersion(raw);
    if (!parsed) {
        const preview = raw.trim() || '<empty>';
        return {
            label: `claude (unparseable: ${preview.slice(0, 32)})`,
            status: 'warn',
            detail: 'Could not parse `claude --version` output — verify your Claude Code install',
        };
    }

    const label = `claude ${parsed.major}.${parsed.minor}.${parsed.patch}`;
    const tooOld =
        parsed.major < MIN_CLAUDE_VERSION.major ||
        (
            parsed.major === MIN_CLAUDE_VERSION.major &&
            parsed.minor < MIN_CLAUDE_VERSION.minor
        ) ||
        (
            parsed.major === MIN_CLAUDE_VERSION.major &&
            parsed.minor === MIN_CLAUDE_VERSION.minor &&
            parsed.patch < MIN_CLAUDE_VERSION.patch
        );

    if (tooOld) {
        return {
            label,
            status: 'fail',
            detail: 'Claude Code 2.1.72+ required — npm install -g @anthropic-ai/claude-code',
        };
    }

    return { label, status: 'pass' };
}

export function checkCanonDiscoveryNudge(cwd: string): Check {
    const label = 'canon discovery nudge';
    const read = (file: string) => existsSync(join(cwd, file)) ? readFileSync(join(cwd, file), 'utf8') : null;
    const agents = read('AGENTS.md');
    const claude = read('CLAUDE.md');
    const mentions = (content: string | null) => content !== null && /canon/i.test(content);
    const nudge = (file: string): Check => ({ label, status: 'warn', detail: `add this to ${file}:\n${RECOMMENDED_NUDGE}` });
    if (agents === null && claude === null) return { label, status: 'warn', detail: `no AGENTS.md or CLAUDE.md found — run your coding agent's built-in \`/init\` (for example in Claude Code or Codex) to generate a high-level project overview, then add this to it:\n${RECOMMENDED_NUDGE}` };
    if (claude === null) return mentions(agents) ? { label, status: 'pass' } : nudge('AGENTS.md');
    if (agents === null) return mentions(claude) ? { label, status: 'pass' } : nudge('CLAUDE.md');
    if (/^\s*@AGENTS\.md\s*$/m.test(claude)) return mentions(agents) || mentions(claude) ? { label, status: 'pass' } : nudge('AGENTS.md');
    if (mentions(claude)) return { label, status: 'pass' };
    return { label, status: 'warn', detail: `CLAUDE.md does not import AGENTS.md, so Claude Code never loads it — add this to CLAUDE.md, or add \`@AGENTS.md\` as its first line, keep any Claude-specific content below it, and put the nudge in AGENTS.md:\n${RECOMMENDED_NUDGE}` };
}

export function checkCodexMdDeprecated(cwd: string): Check | null {
    if (!existsSync(join(cwd, 'CODEX.md'))) return null;
    return {
        label: 'CODEX.md',
        status: 'warn',
        detail: 'deprecated — no tool reads this file; it is safe to delete',
    };
}

export function checkTemplates(cwd: string): Check {
    const dir = join(cwd, '.canon', 'templates');
    if (!existsSync(dir)) {
        return { label: '.canon/templates/', status: 'fail', detail: 'missing — run `canon init`' };
    }
    const missing = EXPECTED_TEMPLATES.filter(f => !existsSync(join(dir, f)));
    if (missing.length > 0) {
        return {
            label: '.canon/templates/',
            status: 'warn',
            detail: `missing: ${missing.join(', ')}`,
        };
    }
    return { label: '.canon/templates/', status: 'pass' };
}

export function checkCanonVersion(cwd: string): Check {
    const versionPath = join(cwd, '.canon', 'version');
    const installedVersion = process.env['CANON_VERSION'] ?? 'dev';

    if (!existsSync(versionPath)) {
        return { label: '.canon/version', status: 'warn', detail: 'missing — run `canon upgrade`' };
    }
    const vendoredVersion = readFileSync(versionPath, 'utf8').trim();
    if (vendoredVersion !== installedVersion) {
        return {
            label: '.canon/version',
            status: 'warn',
            detail: `vendored ${vendoredVersion} ≠ installed ${installedVersion} — run \`canon upgrade\``,
        };
    }
    return { label: `.canon/version (${vendoredVersion})`, status: 'pass' };
}

export function checkSkills(cwd: string, checkClaudeMirror = true): Check {
    const skillNames = ['canon-init', 'canon-spec', 'canon-pipeline', 'canon-status', 'canon-changelog', 'canon-spec-review', 'canon-inline-review', 'canon-sweep', 'canon-prune'] as const;
    const initSkill = join(cwd, '.agents', 'skills', 'canon-init', 'SKILL.md');
    if (!existsSync(initSkill)) return { label: '.agents/skills/', status: 'warn', detail: 'canon-init skill missing — run `canon init` or `canon upgrade`' };
    const problems: string[] = [];
    const missing = skillNames.slice(1).filter(name => !existsSync(join(cwd, '.agents', 'skills', name, 'SKILL.md')));
    if (missing.length) problems.push(`operational skills missing: ${missing.join(', ')} — run ` + '`canon upgrade`');
    if (checkClaudeMirror) {
        const missingMirrors = skillNames.filter(name => !existsSync(join(cwd, '.claude', 'skills', name, 'SKILL.md')));
        if (missingMirrors.length) problems.push(`.claude/skills/ mirrors missing: ${missingMirrors.join(', ')} — run ` + '`canon upgrade`');
    }
    return problems.length ? { label: '.agents/skills/', status: 'warn', detail: problems.join('; ') } : { label: '.agents/skills/', status: 'pass' };
}

export function shouldCheckClaudeConfig(cwd: string, requiredAgents: ReadonlySet<string>): boolean {
    return requiredAgents.has('claude') || existsSync(join(cwd, '.claude', 'settings.json')) || existsSync(join(cwd, '.claude', 'settings.local.json'));
}

export function checkQualityLog(cwd: string): Check {
    const label = 'docs/task-quality-log.md';
    const logPath = getQualityLogFile(cwd);

    let content: string;
    try {
        content = readFileSync(logPath, 'utf8');
    } catch (error) {
        const err = error as NodeJS.ErrnoException;
        if (err.code === 'ENOENT') {
            if (!existsSync(dirname(logPath))) {
                return {
                    label,
                    status: 'warn',
                    detail: `parent directory of ${logPath} does not exist — a missing docs directory usually means the scaffold is incomplete (re-run \`canon init\`); \`canon run --ship\` will create it when folding a task's quality-log fragment`,
                };
            }
            return {
                label,
                status: 'pass',
                detail: "not present — created when `canon run --ship` folds a task's quality-log fragment",
            };
        }
        const message = error instanceof Error ? error.message : String(error);
        return { label, status: 'warn', detail: `could not read ${logPath}: ${message}` };
    }

    if (locateLogTable(content.split('\n')) !== null) {
        return { label, status: 'pass' };
    }

    const relativePath = relative(cwd, logPath) || logPath;
    return {
        label,
        status: 'warn',
        detail: `${relativePath} has no well-formed '## Log' table — every header cell must be unique, and the header must include all of: ${CANON_LOG_HEADERS.join(', ')}`,
    };
}

/**
 * Parses the global `~/.codex/config.toml` and returns a map of project paths
 * to their declared trust level. Codex creates `[projects."<absolute-path>"]`
 * blocks the first time a user opens that workspace interactively and clicks
 * "trust"; canon spawns `codex exec` from worktree paths, so if a workspace
 * has never been opened manually, codex fails hard with no actionable output.
 *
 * Format we parse (loose — no full TOML parser dep):
 *
 *   [projects."/Users/x/repo"]
 *   trust_level = "trusted"
 *
 * Other keys inside the project block are ignored.
 */
export function parseCodexProjectTrust(tomlContent: string): Map<string, string> {
    const result = new Map<string, string>();
    const lines = tomlContent.split('\n');
    let currentProject: string | null = null;
    for (const line of lines) {
        const trimmed = line.trim();
        // TOML also allows trailing `# comment` after the closing `]`.
        const header = trimmed.match(/^\[projects\."(.+)"\]\s*(?:#.*)?$/);
        if (header) {
            currentProject = header[1];
            continue;
        }
        if (trimmed.startsWith('[')) {
            currentProject = null;
            continue;
        }
        if (currentProject) {
            // TOML allows both `"..."` and `'...'` for string values, plus an
            // inline `# comment` after the value. Accept either quote style;
            // pick whichever capture group fired.
            const trust = trimmed.match(/^trust_level\s*=\s*(?:"([^"]+)"|'([^']+)')\s*(?:#.*)?$/);
            if (trust) {
                result.set(currentProject, trust[1] ?? trust[2]);
            }
        }
    }
    return result;
}

/** Loose parse of sandbox_workspace_write.network_access; accepts only literal true. */
export function parseCodexSandboxNetworkAccess(tomlContent: string): boolean {
    let inSandboxWorkspaceWrite = false;
    let seenHeader = false;
    let multiline: "'''" | '"""' | null = null;
    for (const line of tomlContent.split('\n')) {
        if (multiline) {
            if (findTomlMultilineClose(line, 0, multiline) < 0) continue;
            multiline = null;
            continue;
        }
        const trimmed = line.trim();
        if (trimmed.startsWith('[')) {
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

type TomlMultilineDelimiter = "'''" | '"""';

function findTomlMultilineClose(line: string, start: number, delimiter: TomlMultilineDelimiter): number {
    for (let index = start; index <= line.length - delimiter.length; index++) {
        if (delimiter === '"""' && line[index] === '\\') {
            index++;
            continue;
        }
        if (line.startsWith(delimiter, index)) return index;
    }
    return -1;
}

function findTomlMultilineOpening(line: string): TomlMultilineDelimiter | null {
    for (let index = 0; index < line.length;) {
        if (line[index] === '#') return null;
        const delimiter: TomlMultilineDelimiter | null = line.startsWith("'''", index)
            ? "'''"
            : line.startsWith('"""', index) ? '"""' : null;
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
                if (quote === '"' && line[index] === '\\') index++;
                index++;
            }
            if (index < line.length) index++;
            continue;
        }
        index++;
    }
    return null;
}

export function codexConfigPath(
    env: NodeJS.ProcessEnv = process.env,
    home: string = homedir(),
): string {
    return env.CODEX_HOME
        ? join(env.CODEX_HOME, 'config.toml')
        : join(home, '.codex', 'config.toml');
}

export function checkCodexSandboxNetwork(
    platform: string = process.platform,
    configPath: string = codexConfigPath(),
): Check | null {
    if (platform !== 'linux') return null;
    const label = 'codex sandbox network (Linux)';
    let enabled = false;
    try { enabled = parseCodexSandboxNetworkAccess(readFileSync(configPath, 'utf8')); } catch { /* missing/unreadable config warns */ }
    if (enabled) return { label, status: 'pass', detail: `network_access = true in ${configPath}` };
    return {
        label,
        status: 'warn',
        detail: `In canon's headless Codex runs on Linux, Node subprocesses' piped output and Unix sockets (such as the tsx CLI's IPC pipe) fail with EPERM, so validation that spawns them can fail inside implement. Fix: set network_access = true under [sandbox_workspace_write] in ${configPath}. That setting also enables network access for those runs.`,
    };
}

function safeRealpathOrSelf(target: string): string {
    try { return realpathSync(target); } catch { return target; }
}

export function checkCodexProjectTrust(cwd: string, configPath: string = codexConfigPath()): Check {
    const label = 'codex project trust';
    if (!existsSync(configPath)) {
        return {
            label,
            status: 'warn',
            detail: `${configPath} not found — run \`codex\` once interactively to initialize, or add a [projects."<path>"] entry manually before \`canon run\``,
        };
    }

    let trustMap: Map<string, string>;
    try {
        const content = readFileSync(configPath, 'utf8');
        trustMap = parseCodexProjectTrust(content);
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { label, status: 'warn', detail: `failed to read ${configPath}: ${message}` };
    }

    // Identify the workspace root that codex would key on. Prefer the git
    // toplevel (which canon's worktree paths all live under); fall back to
    // cwd if git isn't initialized.
    let workspaceRoot = cwd;
    try {
        const out = execSync('git rev-parse --show-toplevel', { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
        if (out) workspaceRoot = out;
    } catch { /* not in a git repo — fall through */ }
    const canonicalWorkspace = safeRealpathOrSelf(workspaceRoot);

    // Direct match wins absolutely — an explicit entry for this workspace
    // overrides any parent's trust (otherwise an `untrusted` child under a
    // trusted parent would be silently reported as trusted).
    for (const [project, level] of trustMap) {
        const canonicalProject = safeRealpathOrSelf(project);
        if (canonicalProject === canonicalWorkspace) {
            if (level === 'trusted') {
                return { label, status: 'pass', detail: `${workspaceRoot} is trusted` };
            }
            return {
                label,
                status: 'warn',
                detail:
                    `${workspaceRoot} has an explicit trust_level = "${level}" in ${configPath}. ` +
                    `Change it to "trusted" or remove the block:\n` +
                    `        [projects."${workspaceRoot}"]\n` +
                    `        trust_level = "trusted"`,
            };
        }
    }

    // No exact entry — fall back to parent inheritance. Codex's trust UI treats
    // child paths as inheriting from a trusted parent; mirror that here so we
    // don't false-warn when (e.g.) `/Users/x` is trusted and the workspace is
    // `/Users/x/myrepo` with no entry of its own.
    //
    // Nearest-ancestor wins: a closer untrusted entry overrides a more distant
    // trusted one (e.g. `/Users/x` trusted + `/Users/x/repo` untrusted, with
    // workspace `/Users/x/repo/sub` → treat as untrusted). Otherwise file
    // ordering in the TOML would determine the result.
    type Ancestor = { project: string; level: string; depth: number };
    const ancestors: Ancestor[] = [];
    for (const [project, level] of trustMap) {
        const canonicalProject = safeRealpathOrSelf(project);
        // `path.sep` rather than literal `/` so Windows (and any non-POSIX
        // platform) matches `C:\Users\me\repo` against trusted parent
        // `C:\Users\me` correctly. `realpath` returns native separators, so
        // both operands here are already in the platform's form.
        //
        // Root special case: when the trusted project IS the separator
        // (`/` on POSIX or `C:\` on Windows), the project string already
        // ends with the separator. Appending another would produce `//` /
        // `C:\\`, which `startsWith` would never match against a real
        // workspace path. Compare without the separator append in that case.
        const prefix = canonicalProject.endsWith(pathSep)
            ? canonicalProject
            : `${canonicalProject}${pathSep}`;
        if (canonicalWorkspace.startsWith(prefix)) {
            ancestors.push({ project, level, depth: canonicalProject.length });
        }
    }
    if (ancestors.length > 0) {
        ancestors.sort((a, b) => b.depth - a.depth);
        const nearest = ancestors[0];
        if (nearest.level === 'trusted') {
            return {
                label,
                status: 'pass',
                detail: `inherited from trusted parent ${nearest.project}`,
            };
        }
        return {
            label,
            status: 'warn',
            detail:
                `nearest ancestor ${nearest.project} has trust_level = "${nearest.level}" — codex exec will fail. ` +
                `Add an explicit trusted entry for this workspace:\n` +
                `        [projects."${workspaceRoot}"]\n` +
                `        trust_level = "trusted"`,
        };
    }

    return {
        label,
        status: 'warn',
        detail:
            `${workspaceRoot} is not in ${configPath} — codex exec will fail hard on first invocation. ` +
            `Add this block to fix:\n` +
            `        [projects."${workspaceRoot}"]\n` +
            `        trust_level = "trusted"`,
    };
}

function readAllowFromSettings(path: string): { allow: Set<string>; status: 'ok' | 'missing' | 'invalid' } {
    if (!existsSync(path)) return { allow: new Set(), status: 'missing' };
    try {
        const parsed = JSON.parse(readFileSync(path, 'utf8')) as { permissions?: { allow?: unknown } } | null;
        const raw = parsed?.permissions?.allow;
        const allow = new Set<string>(
            Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [],
        );
        return { allow, status: 'ok' };
    } catch {
        return { allow: new Set(), status: 'invalid' };
    }
}

export function checkRecommendedPermissions(cwd: string): Check {
    const label = '.claude/settings.json';
    const committed = readAllowFromSettings(join(cwd, '.claude', 'settings.json'));
    const local = readAllowFromSettings(join(cwd, '.claude', 'settings.local.json'));

    if (committed.status === 'invalid') {
        return { label, status: 'warn', detail: 'present but not valid JSON — review manually' };
    }
    if (local.status === 'invalid') {
        return {
            label: '.claude/settings.local.json',
            status: 'warn',
            detail: 'present but not valid JSON — review manually',
        };
    }
    if (committed.status === 'missing' && local.status === 'missing') {
        return {
            label,
            status: 'warn',
            detail: 'not present — see the canon-ai README "Skip the permission prompts" for the recommended allowlist, or rerun `/canon-init`',
        };
    }

    const allow = new Set<string>([...committed.allow, ...local.allow]);
    const missing = RECOMMENDED_ALLOW.filter(p => !allow.has(p));
    if (missing.length === 0) {
        return { label, status: 'pass', detail: 'recommended canon perms present' };
    }
    if (missing.length === RECOMMENDED_ALLOW.length) {
        return {
            label,
            status: 'warn',
            detail: 'no recommended canon perms allowlisted — see the canon-ai README "Skip the permission prompts"',
        };
    }
    const preview = missing.slice(0, 3).join(', ');
    const more = missing.length > 3 ? ` (+${missing.length - 3} more)` : '';
    return {
        label,
        status: 'warn',
        detail: `missing ${missing.length} recommended perm(s): ${preview}${more} — see the canon-ai README`,
    };
}

export function checkLocalSettingsGitignored(cwd: string): Check {
    const settingsPath = join(cwd, '.claude', 'settings.local.json');
    const gitignorePath = join(cwd, '.gitignore');

    if (!existsSync(settingsPath)) return { label: '.claude/settings.local.json', status: 'pass', detail: 'not present' };

    if (!existsSync(gitignorePath)) {
        return {
            label: '.claude/settings.local.json',
            status: 'warn',
            detail: 'present but no .gitignore found — add it to .gitignore to avoid leaking local settings',
        };
    }
    const gitignore = readFileSync(gitignorePath, 'utf8');
    const isIgnored = gitignore.split('\n').some(line => {
        const trimmed = line.trim();
        return trimmed === '.claude/settings.local.json' ||
               trimmed === 'settings.local.json' ||
               trimmed === '.claude/';
    });
    if (isIgnored) return { label: '.claude/settings.local.json', status: 'pass', detail: 'gitignored' };
    return {
        label: '.claude/settings.local.json',
        status: 'warn',
        detail: 'present but not in .gitignore — add `.claude/settings.local.json` to avoid leaking local settings',
    };
}

export function checkRuntimeFilesGitignored(cwd: string): Check {
    const label = 'runtime files .gitignored';
    const gitignorePath = join(cwd, '.gitignore');

    if (!existsSync(gitignorePath)) {
        return {
            label,
            status: 'warn',
            detail: 'no .gitignore found — run `canon upgrade` to add the canon runtime block',
        };
    }

    const lines = readFileSync(gitignorePath, 'utf8').split('\n').map(line => line.trim());
    const missing = CANON_RUNTIME_GITIGNORE_PATTERNS.filter(pattern => !lines.includes(pattern));
    if (missing.length === 0) {
        return { label, status: 'pass', detail: 'all runtime patterns present' };
    }
    return {
        label,
        status: 'warn',
        detail: `missing runtime pattern(s): ${missing.join(', ')} — run \`canon upgrade\` to add them`,
    };
}

// --- active-orchestrator detection ---

/**
 * Format a millisecond age as a short human-readable string ("47s", "12m 3s",
 * "2h 14m"). Used to give doctor's stale-orchestrator warnings concrete
 * duration context without pulling in a date-formatting dep.
 */
export function formatAge(ms: number): string {
    const seconds = Math.max(0, Math.floor(ms / 1000));
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    const remSec = seconds % 60;
    if (minutes < 60) return remSec > 0 ? `${minutes}m ${remSec}s` : `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    const remMin = minutes % 60;
    return remMin > 0 ? `${hours}h ${remMin}m` : `${hours}h`;
}

/**
 * Inspect every non-archived task and report orchestrator liveness for those
 * whose status.json says `in_progress`. Returns `Check`s in this shape:
 *   - status `pass`: heartbeat is fresh (< 60s old)
 *   - status `warn`: status says in_progress but heartbeat is stale or missing
 *     → the orchestrator was likely killed; operator should `canon run <id>`
 *
 * Returns an empty array when no task is in_progress — doctor then omits the
 * section. Errors on a single task are absorbed (skip the row); only the
 * tasks we can read are reported.
 */
export function checkActiveOrchestrators(cwd: string, now: number = Date.now()): Check[] {
    const tasksDirPath = tasksDir(cwd);
    if (!existsSync(tasksDirPath)) return [];
    const checks: Check[] = [];
    let entries: string[];
    try {
        entries = readdirSync(tasksDirPath).sort();
    } catch {
        return [];
    }
    for (const id of entries) {
        if (!isTaskEntry(tasksDirPath, id)) continue;
        const ctx = gatherRunContext(id);
        const status: StatusJson | null = ctx.statusResult.kind === 'ok' && isStatusJson(ctx.statusResult.status)
            ? ctx.statusResult.status
            : null;
        if (status == null) continue;
        // Top-level `status.status` is the *current phase name* (e.g.,
        // "implement", "code_review", "complete") — NOT a phase-status value.
        // The signal that an orchestrator should be running is whether any
        // phase entry has `status: "in_progress"`. The phase handlers flip
        // their own status to in_progress at start and to done/blocked/
        // changes_requested at end; a stuck in_progress phase is exactly the
        // post-kill state we want to detect. See PHASE_STATUS_VALUES in
        // src/orchestrator/types.ts for the set; "phase X started in_progress"
        // is set in src/orchestrator/phases/<phase>.ts at phase entry.
        const phases = status.phases ?? {};
        const hasInProgressPhase = Object.values(phases).some(
            (entry) => entry?.status === 'in_progress',
        );
        if (!hasInProgressPhase) continue;

        const record = ctx.heartbeatResult.kind === 'found' ? ctx.heartbeatResult.record : null;
        const label = `orchestrator ${id}`;
        if (isHeartbeatStale(record, now)) {
            const detail = record === null
                ? `status.json shows in_progress but no .heartbeat.json — orchestrator was killed or never wrote one. Run \`canon run ${id}\` to resume.`
                : `status.json shows in_progress but last heartbeat was ${formatAge(now - record.last_update_ms)} ago (>${HEARTBEAT_STALE_AFTER_MS / 1000}s) — orchestrator likely killed. Run \`canon run ${id}\` to resume.`;
            checks.push({ label, status: 'warn', detail });
        } else if (record) {
            checks.push({
                label,
                status: 'pass',
                detail: `alive (pid ${record.pid}, heartbeat ${formatAge(now - record.last_update_ms)} ago)`,
            });
        }
    }
    return checks;
}

// --- runner ---

function printSection(title: string): void {
    console.log(`\n${title}`);
    console.log('─'.repeat(title.length));
}

function printCheck(c: Check): void {
    const icon = c.status === 'pass' ? '✓' : c.status === 'warn' ? '!' : '✗';
    const line = `  ${icon} ${c.label}`;
    console.log(c.detail ? `${line} — ${c.detail}` : line);
}

export function checkDocsFreshness(cwd: string): Check {
    const label = 'Docs freshness';
    const loaded = loadDocsFreshnessConfig(cwd);
    if (!loaded.ok) return { label, status: 'fail', detail: loaded.message };
    if (loaded.source === 'defaults') return { label, status: 'pass', detail: 'canon defaults (no config file)' };
    const sets = resolveDocsFreshness(loaded.config, null);
    const warnings: string[] = [];
    if (loaded.unknownKeys.length) warnings.push(formatUnknownKeysWarning(loaded.unknownKeys));
    for (const doc of sets.configured) {
        if (!existsSync(join(cwd, doc))) warnings.push(`configured doc missing: ${doc}`);
        else if (statSync(join(cwd, doc)).isDirectory()) warnings.push(`configured doc is a directory, not a file: ${doc}`);
    }
    const globs = Object.keys(loaded.config?.paths ?? {});
    if (globs.length) {
        const tracked = spawnSync('git', ['ls-files', '-z'], { cwd, encoding: 'utf8' });
        if (tracked.status !== 0 || tracked.error) warnings.push('could not list tracked files to check globs');
        else {
            const files = tracked.stdout.split('\0').filter(Boolean);
            for (const glob of globs) {
                if (!files.some(file => matchesDocsGlob(glob, file))) warnings.push(`glob matches no tracked file: ${glob}`);
            }
        }
    }
    const source = loaded.config === null ? '.canon/config.json (no docs_freshness; canon defaults)' : '.canon/config.json';
    const detail = `${source}: ${sets.protected.length} protected, ${globs.length} mappings, ${sets.flagOnly.length} flag-only`;
    return { label, status: warnings.length ? 'warn' : 'pass', detail: [detail, ...warnings].join('; ') };
}

export function checkCodexConfig(root: string): Check {
    const label = 'Codex config';
    const loaded = loadCodexSection(root);
    if (!loaded.ok) return { label, status: 'fail', detail: loaded.message };
    return { label, status: loaded.unknownKeys.length ? 'warn' : 'pass', detail: loaded.unknownKeys.length
        ? formatUnknownKeysWarning(loaded.unknownKeys)
        : loaded.source === 'defaults' ? 'canon defaults (no config file)' : "main checkout's .canon/config.json codex section is valid" };
}

export function checkCodeReviewConfig(root: string): Check {
    const label = 'Code review config';
    const loaded = loadCodeReviewSection(root);
    if (!loaded.ok) return { label, status: 'fail', detail: loaded.message };
    if (loaded.unknownKeys.length) return { label, status: 'warn', detail: formatUnknownKeysWarning(loaded.unknownKeys) };
    return { label, status: 'pass', detail: loaded.section.testFindings === undefined
        ? 'canon defaults (test_findings: block)'
        : `main checkout's .canon/config.json: test_findings is "${loaded.section.testFindings}"` };
}

function checkAgyModels(root: string, config: Parameters<typeof agyResolvableModels>[0], phases: readonly AgyPhase[]): Check {
    const label = 'agy model catalog';
    const listing = spawnSync('agy', ['models'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (listing.error) return { label, status: 'fail', detail: `agy models could not run: ${listing.error.message}` };
    if (listing.status !== 0) {
        const status = listing.signal ?? listing.status;
        const detail = listing.stderr.trim().split('\n')[0];
        return { label, status: 'fail', detail: `agy models exited with status ${status}${detail ? `: ${detail}` : ''}` };
    }
    const catalog = new Set(listing.stdout.split(/\r?\n/).map(line => line.trim().split(/\s+/, 1)[0]));
    const models = agyResolvableModels(config, phases);
    const missing = new Map<string, string[]>();
    for (const { model, tier } of models) {
        if (catalog.has(model)) continue;
        const overrides = missing.get(model) ?? [];
        overrides.push(`${AGY_ENV[tier]} or agy.models.${tier}`);
        missing.set(model, overrides);
    }
    if (missing.size) {
        const ids = [...missing].map(([model, keys]) => `${model} (override: ${keys.join(' or ')})`);
        return { label, status: 'fail', detail: `Missing from agy's model catalog: ${ids.join(', ')}.` };
    }
    const count = new Set(models.map(({ model }) => model)).size;
    return { label, status: 'pass', detail: `All ${count} Gemini model ids canon resolves are listed in agy's model catalog (listing does not confirm sign-in; sign in once with an interactive \`agy\` session).` };
}

function checkAgy(root: string, phases: readonly AgyPhase[]): Check[] {
    const label = 'agy config';
    const loaded = loadAgyConfig(root);
    if (!loaded.ok) return [{ label, status: 'fail', detail: loaded.message }];
    const configCheck: Check = {
        label, status: loaded.unknownKeys.length ? 'warn' : 'pass',
        detail: loaded.unknownKeys.length ? formatUnknownKeysWarning(loaded.unknownKeys)
            : loaded.source === 'defaults' ? 'canon defaults and any environment overrides (no config file)'
                : "main checkout's .canon/config.json agy section is valid",
    };
    return isAvailable('agy') ? [configCheck, checkAgyModels(root, loaded.config, phases)] : [configCheck];
}

export function doctorCmd(args: string[]): void {
    handlePreScan(DOCTOR_ARGS, args, { out: console.log, err: console.error, exit: code => process.exit(code) });
    const cwd = resolveProjectRoot();

    let provider: Provider = 'mixed';
    let providerError: string | null = null;
    try { provider = resolveProviderSetting(); }
    catch (error) { providerError = error instanceof Error ? error.message : String(error); }
    const providerCheck: Check = { label: `Provider (${PROVIDER_SETTING_NAME} setting)`, status: providerError ? 'fail' : 'pass', detail: providerError ?? provider };
    const loadedRoles = loadRolesSection(cwd);
    const roles = { ...roleConfigFor(provider), ...(loadedRoles.ok ? loadedRoles.section : null) };
    const rolesCheck: Check = !loadedRoles.ok ? { label: 'Roles config', status: 'fail', detail: loadedRoles.message }
        : loadedRoles.unknownKeys.length ? { label: 'Roles config', status: 'warn', detail: formatUnknownKeysWarning(loadedRoles.unknownKeys) }
        : { label: 'Roles config', status: 'pass', detail: providerError ? 'roles section is valid' :
            Object.entries(roles).map(([role, value]) => `${role}=${Array.isArray(value) ? JSON.stringify(value) : String(value)}`).join(', ') };
    const requiredAgents = new Set(providerError ? [] : requiredAgentBackends(roles));
    const checkClaudeConfig = !providerError && shouldCheckClaudeConfig(cwd, requiredAgents);
    const envChecks: Check[] = [
        providerCheck,
        checkPlatform(),
        checkNodeVersion(),
        checkBinary('git', true, 'https://git-scm.com/downloads'),
        ...(requiredAgents.has('claude') ? [checkBinary('claude', true, INSTALL_HINTS.claude)] : []),
        ...(requiredAgents.has('claude') && isAvailable('claude') ? [checkClaudeVersion()] : []),
        ...(requiredAgents.has('codex') ? [checkBinary('codex', true, INSTALL_HINTS.codex)] : []),
        ...(requiredAgents.has('agy') ? [checkBinary('agy', true, INSTALL_HINTS.agy)] : []),
        checkBinary('gh', false, 'brew install gh && gh auth login  (required for --pr / --ship)'),
    ];

    const codexDeprecated = checkCodexMdDeprecated(cwd);
    const canonChecks: Check[] = [
        checkCanonDiscoveryNudge(cwd),
        ...(codexDeprecated ? [codexDeprecated] : []),
        checkTemplates(cwd),
        checkCanonVersion(cwd),
        checkSkills(cwd, checkClaudeConfig),
        checkQualityLog(cwd),
    ];

    const codexSandboxNetwork = requiredAgents.has('codex') ? checkCodexSandboxNetwork() : null;
    const configChecks: Check[] = [
        ...(requiredAgents.has('codex') ? [checkCodexProjectTrust(cwd), checkCodexGuardHook(cwd)] : []),
        ...(codexSandboxNetwork ? [codexSandboxNetwork] : []),
        ...(checkClaudeConfig ? [checkRecommendedPermissions(cwd), checkGuardHook(cwd), checkLocalSettingsGitignored(cwd)] : []),
        checkRuntimeFilesGitignored(cwd),
        checkDocsFreshness(cwd),
        checkCodeReviewConfig(cwd),
        rolesCheck,
        ...(!providerError && (requiredAgents.has('codex') || !requiredAgents.has('agy')) ? [checkCodexConfig(cwd)] : []),
        ...(requiredAgents.has('agy') ? [checkAgyGuardHook(cwd), ...checkAgy(cwd, agyReachablePhases(roles))] : []),
    ];

    // Active-orchestrator section is conditional — only shows when at least
    // one task is in_progress. Surfaces "task claims in_progress but no live
    // heartbeat" within ~60s of an orchestrator death (harness pgroup kill,
    // OOM, SIGKILL) so the operator can re-resume rather than wait hours
    // before noticing. See docs/BACKLOG.md "Orchestrator dies silently in
    // background mode" for the full failure-mode story.
    const orchestratorChecks = checkActiveOrchestrators(cwd);

    console.log('\ncanon doctor\n');

    printSection('Environment');
    for (const c of envChecks) printCheck(c);

    printSection('Canon setup');
    for (const c of canonChecks) printCheck(c);

    printSection('Config');
    for (const c of configChecks) printCheck(c);

    if (orchestratorChecks.length > 0) {
        printSection('Active orchestrators');
        for (const c of orchestratorChecks) printCheck(c);
    }

    const all = [...envChecks, ...canonChecks, ...configChecks, ...orchestratorChecks];
    const failures = all.filter(c => c.status === 'fail');
    const warnings = all.filter(c => c.status === 'warn');

    console.log('');
    if (failures.length > 0) {
        console.log(`${failures.length} failure(s) — fix the above before running tasks.\n`);
        process.exit(1);
    }
    if (warnings.length > 0) {
        console.log(`${warnings.length} warning(s) — canon should work; review above.\n`);
        return;
    }
    console.log('All checks passed.\n');
}
