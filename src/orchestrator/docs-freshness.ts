import fs from 'node:fs';
import path from 'node:path';
import { AGENT_BACKENDS, PRIMARY_AGENT_ROLES, type AgentBackendId, type PrimaryAgentRole, type RolesOverride, isGeminiFamily, VALID_CODEX_EFFORTS, SIZE_ORDER, type TaskSize, type CodexEffort } from '../lib/pipeline-policy.js';
import { die } from './cli.js';
import { PIPELINE_TELEMETRY_FILES } from './worktree.js';

export const DOCS_FRESHNESS_CONFIG_PATH = '.canon/config.json';
export const SHIP_MERGE_METHODS = ['squash', 'rebase', 'merge'] as const;
export type ShipMergeMethod = (typeof SHIP_MERGE_METHODS)[number];
export const DEFAULT_PROTECTED_DOCS = [
    'docs/architecture.md', 'docs/codebase-map.md', 'docs/patterns.md',
    'docs/product-context.md', 'docs/decisions.md',
] as const;

export interface DocsFreshnessConfig {
    protected?: readonly string[];
    paths?: Readonly<Record<string, readonly string[]>>;
    flagOnly?: readonly string[];
}
export type DocsFreshnessLoad =
    | { ok: true; source: 'defaults' | 'file'; config: DocsFreshnessConfig | null; shipMergeMethod: ShipMergeMethod; unknownKeys: string[] }
    | { ok: false; message: string };

function invalid(problem: string): DocsFreshnessLoad {
    return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} is invalid: ${problem} Fix the file (or delete it to use canon's defaults), then re-run.` };
}
function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isStrings(value: unknown): value is string[] {
    return Array.isArray(value) && value.every((entry: unknown) => typeof entry === 'string' && entry.trim().length > 0);
}
function isPipelinePath(value: string): boolean {
    return value === 'tasks' || value.startsWith('tasks/') || (PIPELINE_TELEMETRY_FILES as readonly string[]).includes(value);
}
function docProblem(doc: string, key: string): string | null {
    if (path.posix.isAbsolute(doc) || path.win32.isAbsolute(doc) || doc.split(/[\\/]/).includes('..')) {
        return `doc path "${doc}" in ${key} must be repo-relative with no ".." segment.`;
    }
    if (/[*?[\]{}]/.test(doc)) return `doc path "${doc}" in ${key} must not contain glob characters.`;
    // Git reads a leading colon as pathspec magic when the doc is committed.
    if (doc.startsWith(':')) return `doc path "${doc}" in ${key} must not start with ":".`;
    // Allowlists compare exact file paths, so a directory entry would admit nothing.
    if (['', '.'].includes(doc.split(/[\\/]/).at(-1) ?? '')) {
        return `doc path "${doc}" in ${key} must name a file, not a directory.`;
    }
    // Normalize equivalent spellings before applying the disjoint-class rule.
    if (isPipelinePath(path.posix.normalize(doc.replaceAll('\\', '/')))) {
        return `doc path "${doc}" in ${key} is a pipeline telemetry file or task artifact; telemetry files and tasks/ paths can't be configured.`;
    }
    return null;
}

export function parseDocsFreshnessConfig(raw: string): DocsFreshnessLoad {
    let value: unknown;
    try { value = JSON.parse(raw); }
    catch (error) { return invalid(`not valid JSON (${error instanceof Error ? error.message : String(error)}).`); }
    if (!isObject(value)) return invalid('the top level must be a JSON object.');
    const unknownKeys = Object.keys(value).filter(key => !['docs_freshness', 'ship', 'codex', 'agy', 'code_review', 'roles'].includes(key));
    let shipMergeMethod: ShipMergeMethod = 'squash';
    if (Object.hasOwn(value, 'ship')) {
        const ship = value.ship;
        if (!isObject(ship)) {
            return invalid('"ship.merge_method" must be "squash", "rebase" or "merge" ("ship" must be an object).');
        }
        unknownKeys.push(...Object.keys(ship).filter(key => key !== 'merge_method').map(key => `ship.${key}`));
        if (Object.hasOwn(ship, 'merge_method')) {
            const method = ship.merge_method;
            if (typeof method !== 'string' || !SHIP_MERGE_METHODS.includes(method as ShipMergeMethod)) {
                return invalid('"ship.merge_method" must be "squash", "rebase" or "merge".');
            }
            shipMergeMethod = method as ShipMergeMethod;
        }
    }
    if (!Object.hasOwn(value, 'docs_freshness')) return { ok: true, source: 'file', config: null, shipMergeMethod, unknownKeys };
    const docs = value.docs_freshness;
    if (!isObject(docs)) return invalid('"docs_freshness" must be an object.');
    unknownKeys.push(...Object.keys(docs).filter(key => !['protected', 'paths', 'flag_only'].includes(key)).map(key => `docs_freshness.${key}`));
    const config: DocsFreshnessConfig = {};
    for (const key of ['protected', 'flag_only'] as const) {
        if (!Object.hasOwn(docs, key)) continue;
        const list = docs[key];
        if (!isStrings(list)) return invalid(`"docs_freshness.${key}" must be an array of non-empty strings.`);
        for (const doc of list) {
            const problem = docProblem(doc, `docs_freshness.${key}`);
            if (problem) return invalid(problem);
        }
        config[key === 'protected' ? 'protected' : 'flagOnly'] = list.map(doc => path.posix.normalize(doc.replaceAll('\\', '/')));
    }
    if (Object.hasOwn(docs, 'paths')) {
        if (!isObject(docs.paths)) return invalid('"docs_freshness.paths" must be an object mapping globs to arrays of doc paths.');
        const mappings: Record<string, readonly string[]> = Object.create(null) as Record<string, readonly string[]>;
        for (const [glob, list] of Object.entries(docs.paths)) {
            if (!glob.trim() || path.win32.isAbsolute(glob) || glob.startsWith('/') || glob.startsWith('./') || glob.split(/[\\/]/).includes('..')) {
                return invalid(`paths key "${glob}" must be a non-empty repo-relative glob that does not start with "/" or "./" and has no ".." segment.`);
            }
            if (!isStrings(list)) return invalid(`docs_freshness.paths["${glob}"] must be an array of non-empty strings.`);
            for (const doc of list) {
                const problem = docProblem(doc, `docs_freshness.paths["${glob}"]`);
                if (problem) return invalid(problem);
            }
            mappings[glob] = list.map(doc => path.posix.normalize(doc.replaceAll('\\', '/')));
        }
        config.paths = mappings;
    }
    return { ok: true, source: 'file', config, shipMergeMethod, unknownKeys };
}

export function loadDocsFreshnessConfig(root: string): DocsFreshnessLoad {
    try { return parseDocsFreshnessConfig(fs.readFileSync(path.join(root, DOCS_FRESHNESS_CONFIG_PATH), 'utf8')); }
    catch (error) {
        if (isObject(error) && error.code === 'ENOENT') return { ok: true, source: 'defaults', config: null, shipMergeMethod: 'squash', unknownKeys: [] };
        return invalid(`could not be read (${error instanceof Error ? error.message : String(error)}).`);
    }
}
export function requireDocsFreshnessConfig(root: string): DocsFreshnessConfig | null {
    const loaded = loadDocsFreshnessConfig(root);
    if (!loaded.ok) die(loaded.message);
    return loaded.config;
}
export function formatUnknownKeysWarning(keys: readonly string[]): string {
    return `${DOCS_FRESHNESS_CONFIG_PATH}: unknown key(s) ignored: ${keys.join(', ')}. Check for a misspelled field (for example docs_freshness).`;
}

// Codex operator policy is deliberately independent of active-checkout config loads.
export interface CodexSectionConfig {
    models: { mini?: string; full?: string };
    implementEffort: Partial<Record<TaskSize, CodexEffort>>;
}
export type CodexSectionLoad =
    | { ok: true; source: 'defaults' | 'file'; section: CodexSectionConfig; unknownKeys: string[] }
    | { ok: false; message: string };

function invalidCodex(problem: string): CodexSectionLoad {
    return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} in the main checkout has an invalid "codex" section: ${problem} Fix that key in the main checkout's .canon/config.json, then re-run.` };
}
function unreadableCodex(error: unknown, problem: string): CodexSectionLoad {
    return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} in the main checkout ${problem}, so its "codex" section cannot be read (${error instanceof Error ? error.message : String(error)}). Fix the JSON or file access, then re-run.` };
}
export function parseCodexSection(raw: string): CodexSectionLoad {
    let value: unknown;
    try { value = JSON.parse(raw); }
    catch (error) { return unreadableCodex(error, 'is not valid JSON'); }
    if (!isObject(value)) return invalidCodex(`the top level must be a JSON object; received ${JSON.stringify(value)}.`);
    const section: CodexSectionConfig = { models: {}, implementEffort: {} };
    const unknownKeys: string[] = [];
    if (!Object.hasOwn(value, 'codex')) return { ok: true, source: 'file', section, unknownKeys };
    const codex = value.codex;
    if (!isObject(codex)) return invalidCodex(`"codex" must be an object; received ${JSON.stringify(codex)}.`);
    unknownKeys.push(...Object.keys(codex).filter(key => !['models', 'implement_effort'].includes(key)).map(key => `codex.${key}`));
    if (Object.hasOwn(codex, 'models')) {
        const models = codex.models;
        if (!isObject(models)) return invalidCodex(`"codex.models" must be an object; received ${JSON.stringify(models)}.`);
        unknownKeys.push(...Object.keys(models).filter(key => !['mini', 'full'].includes(key)).map(key => `codex.models.${key}`));
        for (const key of ['mini', 'full'] as const) {
            if (!Object.hasOwn(models, key)) continue;
            const model = models[key];
            if (typeof model !== 'string' || !model.trim()) return invalidCodex(`"codex.models.${key}" must be a non-empty string; received ${JSON.stringify(model)}.`);
            section.models[key] = model;
        }
    }
    if (Object.hasOwn(codex, 'implement_effort')) {
        const efforts = codex.implement_effort;
        if (!isObject(efforts)) return invalidCodex(`"codex.implement_effort" must be an object; received ${JSON.stringify(efforts)}.`);
        for (const [key, effort] of Object.entries(efforts)) {
            if (!(SIZE_ORDER as readonly string[]).includes(key)) return invalidCodex(`"codex.implement_effort.${key}" has value ${JSON.stringify(effort)}; allowed size keys: ${SIZE_ORDER.join('|')}.`);
            if (typeof effort !== 'string' || !(VALID_CODEX_EFFORTS as readonly string[]).includes(effort)) return invalidCodex(`"codex.implement_effort.${key}" has invalid value ${JSON.stringify(effort)}; allowed efforts: ${VALID_CODEX_EFFORTS.join('|')}.`);
            section.implementEffort[key as TaskSize] = effort as CodexEffort;
        }
    }
    return { ok: true, source: 'file', section, unknownKeys };
}
export function loadCodexSection(root: string): CodexSectionLoad {
    try { return parseCodexSection(fs.readFileSync(path.join(root, DOCS_FRESHNESS_CONFIG_PATH), 'utf8')); }
    catch (error) {
        if (isObject(error) && error.code === 'ENOENT') return { ok: true, source: 'defaults', section: { models: {}, implementEffort: {} }, unknownKeys: [] };
        return unreadableCodex(error, 'could not be read');
    }
}

export interface AgySectionConfig {
    models: { light?: string; strong?: string };
}
export type AgySectionLoad =
    | { ok: true; source: 'defaults' | 'file'; section: AgySectionConfig; unknownKeys: string[] }
    | { ok: false; message: string };

function invalidAgy(problem: string): AgySectionLoad {
    return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} in the main checkout has an invalid "agy" section: ${problem} Fix that key in the main checkout's .canon/config.json, then re-run.` };
}

export function parseAgySection(raw: string): AgySectionLoad {
    let value: unknown;
    try { value = JSON.parse(raw); }
    catch (error) { return invalidAgy(`not valid JSON (${error instanceof Error ? error.message : String(error)}).`); }
    if (!isObject(value)) return invalidAgy('the top level must be a JSON object.');
    const section: AgySectionConfig = { models: {} };
    const unknownKeys: string[] = [];
    if (!Object.hasOwn(value, 'agy')) return { ok: true, source: 'file', section, unknownKeys };
    if (!isObject(value.agy)) return invalidAgy('"agy" must be an object.');
    unknownKeys.push(...Object.keys(value.agy).filter(key => key !== 'models').map(key => `agy.${key}`));
    if (Object.hasOwn(value.agy, 'models')) {
        const models = value.agy.models;
        if (!isObject(models)) return invalidAgy('"agy.models" must be an object.');
        unknownKeys.push(...Object.keys(models).filter(key => key !== 'light' && key !== 'strong').map(key => `agy.models.${key}`));
        for (const key of ['light', 'strong'] as const) {
            if (!Object.hasOwn(models, key)) continue;
            const model = models[key];
            if (!isGeminiFamily(model)) {
                return invalidAgy(`"agy.models.${key}" must name a Gemini model family starting with "gemini-"; received ${JSON.stringify(model)}.`);
            }
            section.models[key] = model;
        }
    }
    return { ok: true, source: 'file', section, unknownKeys };
}

export function loadAgySection(root: string): AgySectionLoad {
    try { return parseAgySection(fs.readFileSync(path.join(root, DOCS_FRESHNESS_CONFIG_PATH), 'utf8')); }
    catch (error) {
        if (isObject(error) && error.code === 'ENOENT') return { ok: true, source: 'defaults', section: { models: {} }, unknownKeys: [] };
        return invalidAgy(`the file could not be read (${error instanceof Error ? error.message : String(error)}).`);
    }
}

export const TEST_FINDINGS_MODES = ['block', 'carry'] as const;
export type TestFindingsMode = (typeof TEST_FINDINGS_MODES)[number];
export interface CodeReviewSectionConfig { testFindings?: TestFindingsMode }
export type CodeReviewSectionLoad =
    | { ok: true; source: 'defaults' | 'file'; section: CodeReviewSectionConfig; unknownKeys: string[] }
    | { ok: false; message: string };

function invalidCodeReview(problem: string): CodeReviewSectionLoad {
    return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} in the main checkout has an invalid "code_review" section: ${problem} Fix that key in the main checkout's .canon/config.json, then re-run.` };
}
function unreadableCodeReview(error: unknown, problem: string): CodeReviewSectionLoad {
    return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} in the main checkout ${problem}, so its "code_review" section cannot be read (${error instanceof Error ? error.message : String(error)}). Fix the JSON or file access, then re-run.` };
}
export function parseCodeReviewSection(raw: string): CodeReviewSectionLoad {
    let value: unknown;
    try { value = JSON.parse(raw); }
    catch (error) { return unreadableCodeReview(error, 'is not valid JSON'); }
    if (!isObject(value)) return invalidCodeReview(`the top level must be a JSON object; received ${JSON.stringify(value)}.`);
    const section: CodeReviewSectionConfig = {};
    if (!Object.hasOwn(value, 'code_review')) return { ok: true, source: 'file', section, unknownKeys: [] };
    const rawSection = value.code_review;
    if (!isObject(rawSection)) return invalidCodeReview(`"code_review" must be an object with an optional "test_findings" of "block" or "carry"; received ${JSON.stringify(rawSection)}.`);
    const unknownKeys = Object.keys(rawSection).filter(key => key !== 'test_findings').map(key => `code_review.${key}`);
    if (Object.hasOwn(rawSection, 'test_findings')) {
        const mode = rawSection.test_findings;
        if (typeof mode !== 'string' || !(TEST_FINDINGS_MODES as readonly string[]).includes(mode)) {
            return invalidCodeReview(`"code_review.test_findings" must be "block" or "carry"; received ${JSON.stringify(mode)}.`);
        }
        section.testFindings = mode as TestFindingsMode;
    }
    return { ok: true, source: 'file', section, unknownKeys };
}
export function loadCodeReviewSection(root: string): CodeReviewSectionLoad {
    try { return parseCodeReviewSection(fs.readFileSync(path.join(root, DOCS_FRESHNESS_CONFIG_PATH), 'utf8')); }
    catch (error) {
        if (isObject(error) && error.code === 'ENOENT') return { ok: true, source: 'defaults', section: {}, unknownKeys: [] };
        return unreadableCodeReview(error, 'could not be read');
    }
}


type GlobToken = string | readonly (readonly string[])[];
// One brace level: `{a,b}` becomes a group of alternatives; a `{` with no
// closing `}` is literal, and so is a `{` inside an alternative.
function tokenizeSegment(segment: string): GlobToken[] {
    // Code points throughout, so an astral character is one token and one
    // name position.
    // oxlint-disable-next-line typescript/no-misused-spread -- code points are intended
    const chars = [...segment];
    const tokens: GlobToken[] = [];
    for (let i = 0; i < chars.length; i++) {
        const close = chars[i] === '{' ? chars.indexOf('}', i) : -1;
        if (close < 0) { tokens.push(chars[i]); continue; }
        // oxlint-disable-next-line typescript/no-misused-spread -- code points are intended
        tokens.push(chars.slice(i + 1, close).join('').split(',').map(alt => [...alt]));
        i = close;
    }
    return tokens;
}
// Tracks every name offset the pattern prefix can end at, so `*`, `?` and
// brace groups cost at most tokens x name length, with no expansion or
// backtracking.
function advance(token: string, from: ReadonlySet<number>, name: readonly string[]): Set<number> {
    const next = new Set<number>();
    if (token === '*') {
        if (from.size) for (let n = Math.min(...from); n <= name.length; n++) next.add(n);
    } else {
        for (const n of from) if (n < name.length && (token === '?' || name[n] === token)) next.add(n + 1);
    }
    return next;
}
function matchesSegment(tokens: readonly GlobToken[], segmentName: string): boolean {
    // oxlint-disable-next-line typescript/no-misused-spread -- code points are intended
    const name = [...segmentName];
    let offsets = new Set([0]);
    for (const token of tokens) {
        if (typeof token === 'string') offsets = advance(token, offsets, name);
        else {
            const merged = new Set<number>();
            for (const alt of token) {
                let altOffsets: Set<number> = offsets;
                for (const char of alt) altOffsets = advance(char, altOffsets, name);
                for (const n of altOffsets) merged.add(n);
            }
            offsets = merged;
        }
        if (!offsets.size) return false;
    }
    return offsets.has(name.length);
}
export function matchesDocsGlob(pattern: string, filePath: string): boolean {
    // Adjacent globstars describe the same paths.
    const globs = pattern.split('/').filter((segment, i, parts) => segment !== '**' || parts[i - 1] !== '**')
        .map(segment => segment === '**' ? null : tokenizeSegment(segment));
    const names = filePath.split('/');
    const memo = new Map<number, boolean>();
    // Segment-level matching memoized on (glob index, name index), so a
    // globstar never re-explores the same split.
    const match = (g: number, n: number): boolean => {
        const key = g * (names.length + 1) + n;
        const cached = memo.get(key);
        if (cached !== undefined) return cached;
        let result: boolean;
        if (g === globs.length) result = n === names.length;
        else {
            const tokens = globs[g];
            if (tokens === null) {
                result = g === globs.length - 1
                    ? n < names.length
                    : match(g + 1, n) || (n < names.length && names[n] !== '' && match(g, n + 1));
            } else {
                result = n < names.length && matchesSegment(tokens, names[n]) && match(g + 1, n + 1);
            }
        }
        memo.set(key, result);
        return result;
    };
    return match(0, 0);
}

export interface DocsFreshnessSets {
    protected: string[];
    flagOnly: string[];
    admitted: string[];
    configured: string[];
    promptEditable: string[];
    promptFlagged: string[];
    unevaluatedMappedDocs: string[];
}
export function resolveDocsFreshness(config: DocsFreshnessConfig | null, diff: readonly string[] | null): DocsFreshnessSets {
    const protectedDocs = [...new Set(config?.protected ?? DEFAULT_PROTECTED_DOCS)];
    const mappings = Object.entries(config?.paths ?? {});
    const mapped = [...new Set(mappings.flatMap(([, docs]) => [...docs]))];
    const flagOnly = [...new Set(config?.flagOnly ?? [])];
    const prompt = new Set(protectedDocs);
    const paths = diff?.filter(file => !isPipelinePath(file)) ?? [];
    for (const [glob, docs] of mappings) {
        if (paths.some(file => matchesDocsGlob(glob, file))) for (const doc of docs) prompt.add(doc);
    }
    return {
        protected: protectedDocs, flagOnly,
        admitted: [...new Set([...protectedDocs, ...mapped])].filter(doc => !flagOnly.includes(doc)),
        configured: [...new Set([...protectedDocs, ...mapped, ...flagOnly])],
        promptEditable: [...prompt].filter(doc => !flagOnly.includes(doc)),
        promptFlagged: [...prompt].filter(doc => flagOnly.includes(doc)),
        unevaluatedMappedDocs: diff === null ? mapped.filter(doc => !protectedDocs.includes(doc)) : [],
    };
}

export type RolesSectionLoad =
    | { ok: true; section: RolesOverride | null; unknownKeys: string[] }
    | { ok: false; message: string };

function invalidRoles(problem: string): RolesSectionLoad {
    return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} in the main checkout has an invalid "roles" section: ${problem} Fix that key in the main checkout's .canon/config.json, then re-run.` };
}

function isAgentBackend(value: unknown): value is AgentBackendId {
    return AGENT_BACKENDS.some(backend => backend === value);
}

export function parseRolesSection(raw: string): RolesSectionLoad {
    let value: unknown;
    try { value = JSON.parse(raw); }
    catch (error) {
        return { ok: false, message: `${DOCS_FRESHNESS_CONFIG_PATH} in the main checkout is not valid JSON, so its policy sections (including roles, codex, agy and code_review) cannot be read (${String(error)}). Fix the JSON, then re-run.` };
    }
    if (!isObject(value)) return invalidRoles(`the top level must be a JSON object; received ${JSON.stringify(value)}.`);
    if (!Object.hasOwn(value, 'roles')) return { ok: true, section: null, unknownKeys: [] };
    if (!isObject(value.roles)) return invalidRoles(`"roles" must be a JSON object; received ${JSON.stringify(value.roles)}.`);

    const roles = value.roles;
    const allowed = AGENT_BACKENDS.join(', ');
    const section: Partial<Record<PrimaryAgentRole, AgentBackendId>> = {};
    for (const role of PRIMARY_AGENT_ROLES) {
        if (!Object.hasOwn(roles, role)) continue;
        const backend = roles[role];
        if (!isAgentBackend(backend)) {
            return invalidRoles(`roles.${role} must be one of ${allowed}; received ${JSON.stringify(backend)}.`);
        }
        section[role] = backend;
    }

    const parseBackendList = (key: 'cold_reviewers' | 'spec_reviewers'):
        { ok: true; value: AgentBackendId[] | undefined } | { ok: false; error: RolesSectionLoad } => {
        if (!Object.hasOwn(roles, key)) return { ok: true, value: undefined };
        const list = roles[key];
        if (!Array.isArray(list)) return { ok: false, error: invalidRoles(`roles.${key} must be an array of ${allowed}; received ${JSON.stringify(list)}.`) };
        const out: AgentBackendId[] = [];
        for (const [index, backend] of (list as unknown[]).entries()) {
            if (!isAgentBackend(backend)) return { ok: false, error: invalidRoles(`roles.${key}[${index}] must be one of ${allowed}; received ${JSON.stringify(backend)}.`) };
            if (out.includes(backend)) return { ok: false, error: invalidRoles(`roles.${key} contains a duplicate; received ${JSON.stringify(list)}. Allowed values: ${allowed}, each at most once.`) };
            out.push(backend);
        }
        return { ok: true, value: out };
    };
    const cold = parseBackendList('cold_reviewers');
    if (!cold.ok) return cold.error;
    const spec = parseBackendList('spec_reviewers');
    if (!spec.ok) return spec.error;
    const unknownKeys = Object.keys(roles)
        .filter(key => key !== 'cold_reviewers' && key !== 'spec_reviewers' && !PRIMARY_AGENT_ROLES.some(role => role === key))
        .map(key => `roles.${key}`);
    return { ok: true, section: { ...section, ...(cold.value ? { cold_reviewers: cold.value } : {}), ...(spec.value ? { spec_reviewers: spec.value } : {}) }, unknownKeys };
}

export function loadRolesSection(root: string): RolesSectionLoad {
    try { return parseRolesSection(fs.readFileSync(path.join(root, DOCS_FRESHNESS_CONFIG_PATH), 'utf8')); }
    catch (error) {
        if (isObject(error) && error.code === 'ENOENT') return { ok: true, section: null, unknownKeys: [] };
        return invalidRoles(`the file could not be read (${String(error)}).`);
    }
}
