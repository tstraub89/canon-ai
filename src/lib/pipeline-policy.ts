// Pure pipeline routing policy: given a set of tasks + a resolved config,
// returns the tier, sizing, model/effort, and loop-cap decisions the
// orchestrator uses. Extracted from run-task.ts so it can be tested
// table-driven in isolation, and so drift between the several size/tier
// checks has one place to live.
//
// This file has no side effects: it reads only what is passed in. Env-var and config
// resolution lives in orchestrator/policy.ts; legacy warnings live in orchestrator/env.ts.

export const VALID_CODEX_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export type CodexEffort = (typeof VALID_CODEX_EFFORTS)[number];

export type TaskSize = 'XS' | 'S' | 'M' | 'L' | 'XL';
export const CODE_REVIEW_DELTA_LINE_THRESHOLD = 400;

export type CodeReviewPrevRecord = {
    reviewedSha: string;
    exists: boolean;
    isAncestor: boolean;
    equalsHead: boolean;
} | null;

export type CodeReviewScopeFacts = {
    isRound1: boolean;
    effectiveSize: TaskSize;
    delicate: boolean;
    baseBranch: string;
    prevRecord: CodeReviewPrevRecord;
    previousArchiveMalformed?: boolean;
    previousRecordsDisagree?: boolean;
    previousRecordConflict?: boolean;
    deltaPaths: readonly string[] | null;
    priorChangeSetPaths: readonly string[] | null;
    deltaFileStats: readonly { path: string; added: number; deleted: number }[] | null;
    taskIds: readonly string[];
    telemetryFiles: readonly string[];
};

export type CodeReviewScope = { scope: 'full' | 'delta'; base: string; reason: string };

function isReviewOwnedPath(filePath: string, facts: CodeReviewScopeFacts): boolean {
    return facts.taskIds.some(id => filePath === `tasks/${id}` || filePath.startsWith(`tasks/${id}/`)) ||
        facts.telemetryFiles.includes(filePath);
}

export function resolveCodeReviewScope(facts: CodeReviewScopeFacts): CodeReviewScope {
    const full = (reason: string): CodeReviewScope => ({ scope: 'full', base: facts.baseBranch, reason });
    if (facts.isRound1) return full('Round 1 (initial review)');
    if (facts.effectiveSize === 'XL' || facts.delicate) return full(facts.delicate ? 'delicate' : 'XL task size');
    const prev = facts.prevRecord;
    if (prev === null) return full(facts.previousRecordsDisagree
        ? 'bundle members disagree on the previous reviewed commit'
        : facts.previousRecordConflict
            ? 'round records for the previous round disagree on the reviewed commit'
            : facts.previousArchiveMalformed
                ? 'unparseable round record for the previous round'
                : 'no round record for the previous round');
    if (!prev.exists) return full(`previous reviewed commit ${prev.reviewedSha} does not resolve`);
    if (!prev.isAncestor) return full(`previous reviewed commit ${prev.reviewedSha} is not an ancestor of HEAD`);
    if (prev.equalsHead) return full('previous reviewed commit equals HEAD');
    if (facts.deltaPaths === null) return full('delta path probe failed');
    if (facts.priorChangeSetPaths === null) return full('previous change-set path probe failed');
    if (facts.deltaFileStats === null) return full('delta line-stat probe failed');

    const priorPaths = new Set(facts.priorChangeSetPaths.filter(p => !isReviewOwnedPath(p, facts)));
    const outside = facts.deltaPaths.find(p => !isReviewOwnedPath(p, facts) && !priorPaths.has(p));
    if (outside) return full(`${outside} is outside the previous round's change set`);
    const lines = facts.deltaFileStats
        .filter(stat => !isReviewOwnedPath(stat.path, facts))
        .reduce((sum, stat) => sum + stat.added + stat.deleted, 0);
    if (lines > CODE_REVIEW_DELTA_LINE_THRESHOLD) {
        return full(`delta line count ${lines} exceeds ${CODE_REVIEW_DELTA_LINE_THRESHOLD}`);
    }
    return { scope: 'delta', base: prev.reviewedSha, reason: 'delta' };
}
export type PipelineTier = 'fast' | 'full';
export type CodexPhase = ClaudePhase;
export const VALID_AGY_EFFORTS = ['low', 'medium', 'high', 'xhigh'] as const;
export type AgyEffort = (typeof VALID_AGY_EFFORTS)[number];
export type AgyPhase = CodexPhase;
export type AgyModelConfig = { model: string; effort: AgyEffort };
export const AGY_DEFAULT_FAMILIES = { light: 'gemini-helium', strong: 'gemini-4-neon' } as const;
export type AgyFamilyTier = keyof typeof AGY_DEFAULT_FAMILIES;
export function isGeminiFamily(value: unknown): value is string {
    return typeof value === 'string' && value === value.trim() && value.startsWith('gemini-') && value.length > 'gemini-'.length;
}
export type ClaudePhase = 'spec' | 'spec_review' | 'plan' | 'implement' | 'code_review' | 'qa';
export type CodexModelConfig = { model: string; effort: string };
type ClaudeMatrixConfig = { model: string; effort: string };

// Minimal shape the policy needs. StatusJson and TaskContext.status both
// satisfy this — callers don't have to reshape their data.
export type PolicyInput = {
    task_size?: TaskSize;
    delicate?: boolean;
};

// Config values the policy consumes. The orchestrator passes env and config values;
// this pure policy resolves model precedence per cell.
export type PolicyConfig = {
    claudeModelSpecReview?: string | null;
    claudeModelImplement?: string | null;
    claudeModelSpec: string | null;
    claudeModelPlan: string | null;
    claudeModelReview: string | null;
    claudeModelReviewLarge: string | null;
    claudeModelQa: string | null;
    claudeModelLight: string | null;
    claudeModelStrong: string | null;
    claudeModelLegacy: string | null;
    agyFamilyLight?: string;
    agyFamilyStrong?: string;
    codexModelMini: string;
    codexModelFull: string;
    // Per-size implement overrides from the main checkout's codex.implement_effort;
    // validated by the orchestrator. XL also governs delicate tasks.
    codexImplementEffort?: Partial<Record<TaskSize, CodexEffort>>;
    // null → use size-aware default (3 for XS/S/M, 5 for L/XL). A number here
    // (from MAX_REVIEW_LOOPS env var) applies uniformly across all sizes.
    maxReviewLoops: number | null;
    claudeBudget: string | null;
};

export type ClaudeModelConfig = { model: string; effort: string; budget: string };

export type PipelinePolicy = {
    tier: PipelineTier;
    // Highest scope in the bundle, ignoring `delicate`. Drives loop caps —
    // scope complexity sets how many review rounds make sense before an
    // auto-block.
    nominalSize: TaskSize;
    // Nominal size with `delicate` promoting to XL. Selects the strong Claude
    // model at high effort for spec, plan, and review; QA keeps its own default
    // model at medium effort regardless of size.
    effectiveSize: TaskSize;
    // True when the whole bundle runs the fast tier (XS, non-delicate): spec
    // and plan collapse into one author session.
    planCombined: boolean;
    maxReviewLoops: number;
    agy: (phase: AgyPhase) => AgyModelConfig;
    codex: (phase: CodexPhase) => CodexModelConfig;
    claude: (phase: ClaudePhase) => ClaudeModelConfig;
};

export const SIZE_ORDER: readonly TaskSize[] = ['XS', 'S', 'M', 'L', 'XL'];

/** Sort comparator for task sizes in canonical XS→XL order. */
export function compareTaskSize(a: TaskSize, b: TaskSize): number {
    return SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b);
}
const SINGLE_PASS_BUDGET_BY_SIZE: Record<TaskSize, string> = {
    XS: '5.00',
    S: '5.00',
    M: '10.00',
    L: '10.00',
    XL: '20.00',
};
const CODE_REVIEW_BUDGET_BY_SIZE: Record<TaskSize, string> = {
    XS: '5.00',
    S: '10.00',
    M: '15.00',
    L: '20.00',
    XL: '40.00',
};
const BUDGET_BY_PHASE_AND_SIZE: Record<ClaudePhase, Record<TaskSize, string>> = {
    spec_review: SINGLE_PASS_BUDGET_BY_SIZE,
    implement: { XS: '10.00', S: '15.00', M: '25.00', L: '40.00', XL: '60.00' },
    spec: SINGLE_PASS_BUDGET_BY_SIZE,
    plan: SINGLE_PASS_BUDGET_BY_SIZE,
    code_review: CODE_REVIEW_BUDGET_BY_SIZE,
    qa: SINGLE_PASS_BUDGET_BY_SIZE,
};

function maxSize(tasks: readonly PolicyInput[]): TaskSize {
    let max: TaskSize = 'XS';
    for (const t of tasks) {
        const size = t.task_size ?? 'M';
        if (SIZE_ORDER.indexOf(size) > SIZE_ORDER.indexOf(max)) max = size;
    }
    return max;
}

function anyDelicate(tasks: readonly PolicyInput[]): boolean {
    return tasks.some(t => t.delicate ?? false);
}

function resolveBudget(phase: ClaudePhase, effectiveSize: TaskSize, claudeBudget: string | null): string {
    return claudeBudget ?? BUDGET_BY_PHASE_AND_SIZE[phase][effectiveSize];
}

// Fast tier: XS only, non-delicate. Full tier: anything else — any S/M/L/XL,
// or any delicate task regardless of nominal size.
export function detectTier(tasks: readonly PolicyInput[]): PipelineTier {
    return tasks.some(t => (t.task_size ?? 'M') !== 'XS' || (t.delicate ?? false))
        ? 'full'
        : 'fast';
}

// Per-task answer to "does this task skip a separate plan phase?". True
// only for XS non-delicate — the fast-tier invariant. Exposed for callers
// that don't build a full policy (e.g. per-task loops inside the pipeline).
export function isPlanCombined(task: PolicyInput): boolean {
    return task.task_size === 'XS' && !(task.delicate ?? false);
}

export function getNominalSize(tasks: readonly PolicyInput[]): TaskSize {
    return maxSize(tasks);
}

export function getEffectiveSize(tasks: readonly PolicyInput[]): TaskSize {
    if (anyDelicate(tasks)) return 'XL';
    return maxSize(tasks);
}

// Per-size review-loop cap. Defaults bumped 2026-04-30 after a quality-log
// review showed M+ tasks routinely needed 3-6 spec_review cycles for
// legitimate convergence (one L-tier task hit 15+; an M-tier task hit 6+2
// escalations; another hit 4+2). The old caps (2 for S/M, 3 for L/XL) were
// auto-blocking real spec convergence and forcing manual MAX_REVIEW_LOOPS
// overrides. New floor: 3 for XS/S/M (XS/S rarely hit even 1; defensive
// cushion), 5 for L/XL (matches the manual-override sweet spot). Env override
// (PolicyConfig.maxReviewLoops) wins if non-null.
export function defaultMaxReviewLoops(nominalSize: TaskSize): number {
    return nominalSize === 'XS' || nominalSize === 'S' || nominalSize === 'M' ? 3 : 5;
}

function codexMatrix(config: PolicyConfig): Record<CodexPhase, Record<TaskSize, CodexModelConfig>> {
    // Rows: phase × effective size.
    //
    //   spec_review: read-heavy, structured output → mini handles up through
    //                L; effort scales with size. XL/delicate needs full-model
    //                shape-checking because that's where expensive mistakes lurk.
    //                M and L both run at high (M raised from medium 2026-07):
    //                task-history analysis across canon-ai and galleryplanner
    //                showed M's iteration overhead was concentrated almost
    //                entirely in reroute severity, not implement-quality —
    //                non-rerouted tasks were flat across M/L (~1.0-1.4 rounds),
    //                but M's rerouted tasks averaged worse than L's (5.15 vs
    //                4.83). M's lighter spec_review effort is the leading
    //                hypothesis (not a proven sole cause — see decisions.md).
    //                S raised from medium 2026-10: a replay of approved specs
    //                with known gaps caught more at high than medium with no
    //                extra false blocks on clean specs (see decisions.md).
    //   implement:   XS medium, S/M high, L xhigh; XL/delicate stays full/high.
    //                The 2026-11 re-measurement found XS/S time roughly doubled
    //                without measured return; M/L defaults are judgment calls.
    //                PolicyConfig.codexImplementEffort overrides each size;
    //                XL governs delicate tasks. See docs/decisions.md.
    //   code_review: Codex review and its cold lens use high effort at every
    //                size: mini at XS/S/M, full at L and XL/delicate (2026-11).
    //                A full-model replay recovered P1s missed by mini on a
    //                delicate task; L has the highest post-PR defect-fix rate
    //                in the adopter sample (see decisions.md).
    //
    // The `XS` row under spec_review is unused in practice (XS fast tier skips
    // Codex spec review entirely) but kept for completeness and testability.
    // The `S` row is active — S is full tier and runs spec_review.
    return {
        spec: {
            XS:  { model: config.codexModelMini, effort: 'medium' },
            S:   { model: config.codexModelMini, effort: 'medium' },
            M:   { model: config.codexModelFull, effort: 'medium' },
            L:   { model: config.codexModelFull, effort: 'medium' },
            XL:  { model: config.codexModelFull, effort: 'high' },
        },
        plan: {
            XS:  { model: config.codexModelMini, effort: 'medium' },
            S:   { model: config.codexModelMini, effort: 'medium' },
            M:   { model: config.codexModelFull, effort: 'medium' },
            L:   { model: config.codexModelFull, effort: 'medium' },
            XL:  { model: config.codexModelFull, effort: 'high' },
        },
        qa: {
            XS:  { model: config.codexModelMini, effort: 'medium' },
            S:   { model: config.codexModelMini, effort: 'medium' },
            M:   { model: config.codexModelMini, effort: 'medium' },
            L:   { model: config.codexModelMini, effort: 'medium' },
            XL:  { model: config.codexModelMini, effort: 'medium' },
        },
        spec_review: {
            XS: { model: config.codexModelMini, effort: 'medium' },
            S:  { model: config.codexModelMini, effort: 'high' },
            M:  { model: config.codexModelMini, effort: 'high' },
            L:  { model: config.codexModelMini, effort: 'high' },
            XL: { model: config.codexModelFull, effort: 'high' },
        },
        implement: {
            XS: { model: config.codexModelMini, effort: config.codexImplementEffort?.XS ?? 'medium' },
            S:  { model: config.codexModelMini, effort: config.codexImplementEffort?.S ?? 'high' },
            M:  { model: config.codexModelMini, effort: config.codexImplementEffort?.M ?? 'high' },
            L:  { model: config.codexModelMini, effort: config.codexImplementEffort?.L ?? 'xhigh' },
            XL: { model: config.codexModelFull, effort: config.codexImplementEffort?.XL ?? 'high' },
        },
        code_review: {
            XS: { model: config.codexModelMini, effort: 'high' },
            S:  { model: config.codexModelMini, effort: 'high' },
            M:  { model: config.codexModelMini, effort: 'high' },
            L:  { model: config.codexModelFull, effort: 'high' },
            XL: { model: config.codexModelFull, effort: 'high' },
        },
    };
}

type AgyCell = { tier: AgyFamilyTier; effort: AgyEffort };

// Mirrors the built-in Codex cells except L implement, which runs high instead of
// xhigh (see docs/decisions.md). Codex implement-effort overrides are independent.
const AGY_CELLS: Record<AgyPhase, Record<TaskSize, AgyCell>> = {
    spec: {
        XS:  { tier: 'light', effort: 'medium' },
        S:   { tier: 'light', effort: 'medium' },
        M:   { tier: 'strong', effort: 'medium' },
        L:   { tier: 'strong', effort: 'medium' },
        XL:  { tier: 'strong', effort: 'high' },
    },
    plan: {
        XS:  { tier: 'light', effort: 'medium' },
        S:   { tier: 'light', effort: 'medium' },
        M:   { tier: 'strong', effort: 'medium' },
        L:   { tier: 'strong', effort: 'medium' },
        XL:  { tier: 'strong', effort: 'high' },
    },
    qa: {
        XS:  { tier: 'light', effort: 'medium' },
        S:   { tier: 'light', effort: 'medium' },
        M:   { tier: 'light', effort: 'medium' },
        L:   { tier: 'light', effort: 'medium' },
        XL:  { tier: 'light', effort: 'medium' },
    },
    spec_review: {
        XS: { tier: 'light', effort: 'medium' },
        S:  { tier: 'light', effort: 'high' },
        M:  { tier: 'light', effort: 'high' },
        L:  { tier: 'light', effort: 'high' },
        XL: { tier: 'strong', effort: 'high' },
    },
    implement: {
        XS: { tier: 'light', effort: 'medium' },
        S:  { tier: 'light', effort: 'high' },
        M:  { tier: 'light', effort: 'high' },
        L:  { tier: 'light', effort: 'high' },
        XL: { tier: 'strong', effort: 'high' },
    },
    code_review: {
        XS: { tier: 'light', effort: 'high' },
        S:  { tier: 'light', effort: 'high' },
        M:  { tier: 'light', effort: 'high' },
        L:  { tier: 'strong', effort: 'high' },
        XL: { tier: 'strong', effort: 'high' },
    },
};

function resolveAgyCell({ tier, effort }: AgyCell, config: PolicyConfig): AgyModelConfig {
    const family = tier === 'light' ? config.agyFamilyLight : config.agyFamilyStrong;
    return { model: `${family ?? AGY_DEFAULT_FAMILIES[tier]}-${effort}`, effort };
}

export function agyResolvableModels(config: PolicyConfig, phases: readonly AgyPhase[]): { model: string; tier: AgyFamilyTier }[] {
    const models = new Map<string, { model: string; tier: AgyFamilyTier }>();
    for (const phase of phases) {
        for (const cell of Object.values(AGY_CELLS[phase])) {
            const { model } = resolveAgyCell(cell, config);
            models.set(`${cell.tier}:${model}`, { model, tier: cell.tier });
        }
    }
    return [...models.values()].sort((a, b) => a.model.localeCompare(b.model));
}

type ClaudeTier = 'light' | 'strong' | 'qa';
type ClaudeCell = { tier: ClaudeTier; effort: 'medium' | 'high' };

// Keep the model ID covered by field evidence; the decision entry explains why it is not the moving `haiku` alias.
const QA_DEFAULT_MODEL = 'claude-haiku-5-5';

// Every phase/size cell is explicit so a retune changes one table entry.
const CLAUDE_CELLS: Record<ClaudePhase, Record<TaskSize, ClaudeCell>> = {
    spec_review: {
        XS: { tier: 'light', effort: 'medium' },
        S: { tier: 'light', effort: 'medium' },
        M: { tier: 'strong', effort: 'medium' },
        L: { tier: 'strong', effort: 'medium' },
        XL: { tier: 'strong', effort: 'high' },
    },
    implement: {
        XS: { tier: 'light', effort: 'medium' },
        S: { tier: 'light', effort: 'medium' },
        M: { tier: 'strong', effort: 'medium' },
        L: { tier: 'strong', effort: 'medium' },
        XL: { tier: 'strong', effort: 'high' },
    },
    spec: {
        XS: { tier: 'light', effort: 'medium' },
        S: { tier: 'light', effort: 'medium' },
        M: { tier: 'strong', effort: 'medium' },
        L: { tier: 'strong', effort: 'medium' },
        XL: { tier: 'strong', effort: 'high' },
    },
    plan: {
        XS: { tier: 'light', effort: 'medium' },
        S: { tier: 'light', effort: 'medium' },
        M: { tier: 'strong', effort: 'medium' },
        L: { tier: 'strong', effort: 'medium' },
        XL: { tier: 'strong', effort: 'high' },
    },
    code_review: {
        XS: { tier: 'light', effort: 'medium' },
        S: { tier: 'light', effort: 'medium' },
        M: { tier: 'strong', effort: 'medium' },
        L: { tier: 'strong', effort: 'medium' },
        XL: { tier: 'strong', effort: 'high' },
    },
    qa: {
        XS: { tier: 'qa', effort: 'medium' },
        S: { tier: 'qa', effort: 'medium' },
        M: { tier: 'qa', effort: 'medium' },
        L: { tier: 'qa', effort: 'medium' },
        XL: { tier: 'qa', effort: 'medium' },
    },
};

function claudePinFor(phase: ClaudePhase, size: TaskSize, config: PolicyConfig): string | null {
    switch (phase) {
        case 'spec_review': return config.claudeModelSpecReview ?? null;
        case 'implement': return config.claudeModelImplement ?? null;
        case 'spec': return config.claudeModelSpec;
        case 'plan': return config.claudeModelPlan;
        case 'qa': return config.claudeModelQa;
        case 'code_review': return size === 'XL' ? config.claudeModelReviewLarge : config.claudeModelReview;
    }
}

function resolveClaudeModel(phase: ClaudePhase, size: TaskSize, config: PolicyConfig): string {
    const pin = claudePinFor(phase, size, config);
    if (pin !== null) return pin;
    const tier = CLAUDE_CELLS[phase][size].tier;
    if (tier === 'qa') return config.claudeModelLegacy ?? QA_DEFAULT_MODEL;
    const tierModel = tier === 'light' ? config.claudeModelLight : config.claudeModelStrong;
    if (tierModel !== null) return tierModel;
    if (config.claudeModelLegacy !== null) return config.claudeModelLegacy;
    return tier === 'light' ? 'sonnet' : 'opus';
}

function claudeMatrix(config: PolicyConfig): Record<ClaudePhase, Record<TaskSize, ClaudeMatrixConfig>> {
    const cell = (phase: ClaudePhase, size: TaskSize): ClaudeMatrixConfig => ({
        model: resolveClaudeModel(phase, size, config),
        effort: CLAUDE_CELLS[phase][size].effort,
    });
    const row = (phase: ClaudePhase): Record<TaskSize, ClaudeMatrixConfig> => ({
        XS: cell(phase, 'XS'),
        S: cell(phase, 'S'),
        M: cell(phase, 'M'),
        L: cell(phase, 'L'),
        XL: cell(phase, 'XL'),
    });
    return {
        spec_review: row('spec_review'),
        implement: row('implement'),
        spec: row('spec'),
        plan: row('plan'),
        code_review: row('code_review'),
        qa: row('qa'),
    };
}

export function getPipelinePolicy(
    tasks: readonly PolicyInput[],
    config: PolicyConfig,
): PipelinePolicy {
    const tier = detectTier(tasks);
    const nominalSize = getNominalSize(tasks);
    const effectiveSize = getEffectiveSize(tasks);
    const matrix = codexMatrix(config);
    const claudeMat = claudeMatrix(config);
    const maxReviewLoops = config.maxReviewLoops ?? defaultMaxReviewLoops(nominalSize);
    return {
        tier,
        nominalSize,
        effectiveSize,
        planCombined: tier === 'fast',
        maxReviewLoops,
        agy: (phase) => resolveAgyCell(AGY_CELLS[phase][effectiveSize], config),
        codex: (phase) => matrix[phase][effectiveSize],
        claude: (phase) => ({
            ...claudeMat[phase][effectiveSize],
            budget: resolveBudget(phase, effectiveSize, config.claudeBudget),
        }),
    };
}


export type PipelinePhase = 'spec' | 'spec_review' | 'plan' | 'implement' | 'code_review' | 'qa' | 'human_review';
export type AgentRole = 'author' | 'spec_reviewer' | 'implementer' | 'reviewer' | 'cold_reviewer' | 'qa';
export type PrimaryAgentRole = Exclude<AgentRole, 'cold_reviewer'>;
export const AGENT_BACKENDS = ['claude', 'codex', 'agy'] as const;
export type AgentBackendId = (typeof AGENT_BACKENDS)[number];
export const BACKEND_DISPLAY_NAMES: Readonly<Record<AgentBackendId, string>> = {
    claude: 'Claude', codex: 'Codex', agy: 'Gemini',
};
export type SessionSlot = 'author' | 'spec_reviewer' | 'implementer' | 'reviewer';
export type RoleConfig = Readonly<Record<PrimaryAgentRole, AgentBackendId>> & { readonly cold_reviewers: readonly AgentBackendId[]; readonly spec_reviewers: readonly AgentBackendId[] };
export type RolesOverride = Partial<RoleConfig>;
export const PRIMARY_AGENT_ROLES: readonly PrimaryAgentRole[] = ['author', 'spec_reviewer', 'implementer', 'reviewer', 'qa'];
export const MIXED_ROLE_CONFIG: RoleConfig = {
    author: 'claude', spec_reviewer: 'codex', implementer: 'codex',
    reviewer: 'claude', qa: 'claude', spec_reviewers: [], cold_reviewers: ['claude', 'codex'],
};
const PHASE_PRIMARY_ROLE: Record<ClaudePhase, PrimaryAgentRole> = {
    spec: 'author', spec_review: 'spec_reviewer', plan: 'author', implement: 'implementer',
    code_review: 'reviewer', qa: 'qa',
};
// Phase-specific: plan shares the author role but must not overwrite spec continuity.
const PHASE_SESSION_SLOT: Record<PipelinePhase, SessionSlot | null> = {
    spec: 'author', spec_review: 'spec_reviewer', plan: null, implement: 'implementer',
    code_review: 'reviewer', qa: null, human_review: null,
};
export function roleBackendId(role: PrimaryAgentRole, roles: RoleConfig): AgentBackendId {
    return roles[role];
}
export function phasePrimaryRole(phase: PipelinePhase): PrimaryAgentRole | null {
    return phase === 'human_review' ? null : PHASE_PRIMARY_ROLE[phase];
}
export function phaseSessionSlot(phase: PipelinePhase): SessionSlot | null { return PHASE_SESSION_SLOT[phase]; }
export function requiredAgentBackends(roles: RoleConfig): AgentBackendId[] {
    return [...new Set([...PRIMARY_AGENT_ROLES.map(role => roles[role]), ...roles.spec_reviewers, ...roles.cold_reviewers])];
}

export function agyReachablePhases(roles: RoleConfig): AgyPhase[] {
    const phases = Object.keys(PHASE_PRIMARY_ROLE) as AgyPhase[];
    return phases.filter(phase => roles[PHASE_PRIMARY_ROLE[phase]] === 'agy' ||
        (phase === 'code_review' && roles.cold_reviewers.includes('agy')) ||
        (phase === 'spec_review' && roles.spec_reviewers.includes('agy')));
}

export const PROVIDERS = ['mixed', 'claude', 'gemini', 'codex', 'agy', 'agy-codex'] as const;
export type Provider = (typeof PROVIDERS)[number];

function singleBackendRoles(backend: AgentBackendId): RoleConfig {
    return {
        author: backend, spec_reviewer: backend, implementer: backend,
        reviewer: backend, qa: backend, spec_reviewers: [], cold_reviewers: [backend],
    };
}

const ROLE_CONFIGS: Record<Provider, RoleConfig> = {
    mixed: MIXED_ROLE_CONFIG,
    claude: singleBackendRoles('claude'),
    gemini: {
        author: 'claude', spec_reviewer: 'agy', implementer: 'agy',
        reviewer: 'claude', qa: 'claude', spec_reviewers: [], cold_reviewers: ['claude', 'agy'],
    },
    codex: singleBackendRoles('codex'),
    agy: singleBackendRoles('agy'),
    'agy-codex': {
        author: 'agy', spec_reviewer: 'codex', implementer: 'codex',
        reviewer: 'agy', qa: 'agy', spec_reviewers: [], cold_reviewers: ['codex'],
    },
};

export function parseProvider(value: unknown): Provider {
    const provider = PROVIDERS.find(candidate => candidate === value);
    if (provider) return provider;
    throw new Error(`Invalid provider '${String(value)}'. Accepted values: ${PROVIDERS.join(', ')}.`);
}

export function roleConfigFor(provider: Provider): RoleConfig { return ROLE_CONFIGS[provider]; }
