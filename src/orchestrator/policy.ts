import { parseProvider, roleConfigFor, type Provider, type RoleConfig, type RolesOverride } from '../lib/pipeline-policy.js';
import {
    detectTier as policyDetectTier,
    getPipelinePolicy,
    isGeminiFamily,
    type AgyPhase,
    type AgyModelConfig,
    isPlanCombined as policyIsPlanCombined,
    type ClaudeModelConfig,
    type ClaudePhase,
    type CodexModelConfig,
    type CodexPhase,
    type PipelineTier,
    type PolicyConfig,
    type PolicyInput,
    type TaskSize,
} from '../lib/pipeline-policy.js';

import type { PipelineState, StatusJson, TaskContext } from './types.js';
import { envModel, parseMaxReviewLoops, REPO_ROOT } from './env.js';
import { loadRolesSection, loadAgySection, loadCodexSection, loadCodeReviewSection, formatUnknownKeysWarning, type CodexSectionConfig, type CodeReviewSectionConfig, type TestFindingsMode } from './docs-freshness.js';
import { die, warn } from './cli.js';

const config = {
    claudeModelSpecReview: envModel('CLAUDE_MODEL_SPEC_REVIEW'),
    claudeModelImplement: envModel('CLAUDE_MODEL_IMPLEMENT'),
    claudeModelSpec: envModel('CLAUDE_MODEL_SPEC'),
    claudeModelPlan: envModel('CLAUDE_MODEL_PLAN'),
    claudeModelReview: envModel('CLAUDE_MODEL_REVIEW'),
    claudeModelReviewLarge: envModel('CLAUDE_MODEL_REVIEW_LARGE'),
    claudeModelQa: envModel('CLAUDE_MODEL_QA'),
    claudeModelLight: envModel('CLAUDE_MODEL_LIGHT'),
    claudeModelStrong: envModel('CLAUDE_MODEL_STRONG'),
    claudeModelLegacy: envModel('CLAUDE_MODEL'),
    codexModelMini: envModel('CODEX_MODEL_MINI') ?? envModel('CODEX_MODEL_DEFAULT'),
    codexModelFull: envModel('CODEX_MODEL_FULL') ?? envModel('CODEX_MODEL_DELICATE'),
    maxReviewLoops: parseMaxReviewLoops(process.env.MAX_REVIEW_LOOPS),
    claudeBudget: process.env.CLAUDE_BUDGET?.trim() || null,
};

export function policyConfig(): PolicyConfig {
    return {
        claudeModelSpecReview: config.claudeModelSpecReview,
        claudeModelImplement: config.claudeModelImplement,
        claudeModelSpec: config.claudeModelSpec,
        claudeModelPlan: config.claudeModelPlan,
        claudeModelReview: config.claudeModelReview,
        claudeModelReviewLarge: config.claudeModelReviewLarge,
        claudeModelQa: config.claudeModelQa,
        claudeModelLight: config.claudeModelLight,
        claudeModelStrong: config.claudeModelStrong,
        claudeModelLegacy: config.claudeModelLegacy,
        codexModelMini: config.codexModelMini ?? 'gpt-6-luna',
        codexModelFull: config.codexModelFull ?? 'gpt-6.2-sol',
        maxReviewLoops: config.maxReviewLoops,
        claudeBudget: config.claudeBudget,
    };
}

export function toPolicyInputs(tasks: readonly TaskContext[]): PolicyInput[] {
    return tasks.map(t => ({ task_size: t.status.task_size, delicate: t.status.delicate }));
}

export function getClaudeConfig(phase: ClaudePhase, tasks: readonly TaskContext[]): ClaudeModelConfig {
    return getPipelinePolicy(toPolicyInputs(tasks), policyConfig()).claude(phase);
}

let warnedCodexKeys = false;
export function requireCodexSection(root = REPO_ROOT): CodexSectionConfig {
    const loaded = loadCodexSection(root);
    if (!loaded.ok) die(loaded.message);
    if (loaded.unknownKeys.length && !warnedCodexKeys) {
        warn(formatUnknownKeysWarning(loaded.unknownKeys));
        warnedCodexKeys = true;
    }
    return loaded.section;
}
let warnedCodeReviewKeys = false;
export function requireCodeReviewSection(root = REPO_ROOT): CodeReviewSectionConfig {
    const loaded = loadCodeReviewSection(root);
    if (!loaded.ok) die(loaded.message);
    if (loaded.unknownKeys.length && !warnedCodeReviewKeys) {
        warn(formatUnknownKeysWarning(loaded.unknownKeys));
        warnedCodeReviewKeys = true;
    }
    return loaded.section;
}
export function effectiveTestFindings(configured: TestFindingsMode | undefined, delicate: boolean): { mode: TestFindingsMode; delicateOverride: boolean } {
    const delicateOverride = configured === 'carry' && delicate;
    return { mode: delicateOverride ? 'block' : configured ?? 'block', delicateOverride };
}
export function getCodexConfig(phase: CodexPhase, tasks: readonly TaskContext[], root = REPO_ROOT): CodexModelConfig {
    const section = requireCodexSection(root);
    return getPipelinePolicy(toPolicyInputs(tasks), {
        ...policyConfig(),
        codexModelMini: config.codexModelMini ?? section.models.mini ?? 'gpt-6-luna',
        codexModelFull: config.codexModelFull ?? section.models.full ?? 'gpt-6.2-sol',
        codexImplementEffort: section.implementEffort,
    }).codex(phase);
}

export const AGY_ENV = { light: 'AGY_MODEL_LIGHT', strong: 'AGY_MODEL_STRONG' } as const;

export function loadAgyConfig(root: string): { ok: false; message: string } | {
    ok: true; source: 'defaults' | 'file'; config: PolicyConfig; unknownKeys: string[];
} {
    const loaded = loadAgySection(root);
    if (!loaded.ok) return loaded;
    const light = envModel(AGY_ENV.light);
    const strong = envModel(AGY_ENV.strong);
    for (const [key, family] of [[AGY_ENV.light, light], [AGY_ENV.strong, strong]] as const) {
        if (family != null && !isGeminiFamily(family)) {
            return { ok: false, message: `${key} must name a Gemini model family starting with "gemini-"; received ${JSON.stringify(family)}.` };
        }
    }
    return {
        ok: true, source: loaded.source, unknownKeys: loaded.unknownKeys,
        config: {
            ...policyConfig(),
            agyFamilyLight: light ?? loaded.section.models.light,
            agyFamilyStrong: strong ?? loaded.section.models.strong,
        },
    };
}

let warnedAgyKeys = false;
export function requireAgyConfig(root = REPO_ROOT): PolicyConfig {
    const loaded = loadAgyConfig(root);
    if (!loaded.ok) die(loaded.message);
    if (loaded.unknownKeys.length && !warnedAgyKeys) {
        warn(formatUnknownKeysWarning(loaded.unknownKeys));
        warnedAgyKeys = true;
    }
    return loaded.config;
}

export function getAgyConfig(phase: AgyPhase, tasks: readonly TaskContext[], root = REPO_ROOT): AgyModelConfig {
    return getPipelinePolicy(toPolicyInputs(tasks), requireAgyConfig(root)).agy(phase);
}

export function getNominalSize(tasks: readonly TaskContext[]): TaskSize {
    return getPipelinePolicy(toPolicyInputs(tasks), policyConfig()).nominalSize;
}

export function getEffectiveSize(tasks: readonly TaskContext[]): TaskSize {
    return getPipelinePolicy(toPolicyInputs(tasks), policyConfig()).effectiveSize;
}

export function getMaxReviewLoops(tasks: readonly TaskContext[]): number {
    return getPipelinePolicy(toPolicyInputs(tasks), policyConfig()).maxReviewLoops;
}

export function detectTier(statuses: readonly StatusJson[]): PipelineTier {
    return policyDetectTier(statuses.map(s => ({ task_size: s.task_size, delicate: s.delicate })));
}

export function isPlanCombined(status: StatusJson): boolean {
    return policyIsPlanCombined({ task_size: status.task_size, delicate: status.delicate });
}

export type {
    ClaudeModelConfig,
    ClaudePhase,
    CodexModelConfig,
    CodexPhase,
    PipelineTier,
    PolicyConfig,
    PolicyInput,
    TaskSize,
};

export { roleBackendId, phasePrimaryRole, phaseSessionSlot, requiredAgentBackends } from '../lib/pipeline-policy.js';
export type { AgentRole, AgentBackendId, PipelinePhase, SessionSlot } from '../lib/pipeline-policy.js';

export { parseProvider, roleConfigFor, MIXED_ROLE_CONFIG, agyReachablePhases } from '../lib/pipeline-policy.js';
export type { Provider, RoleConfig, RolesOverride, PrimaryAgentRole } from '../lib/pipeline-policy.js';
export const PROVIDER_SETTING_NAME = 'CANON_PROVIDER';
export function resolveProviderSetting(): Provider {
    const value = process.env[PROVIDER_SETTING_NAME];
    return value === undefined || value === '' ? 'mixed' : parseProvider(value);
}
export function resolveTaskProvider(status: StatusJson): Provider {
    try { return status.provider === undefined ? 'mixed' : parseProvider(status.provider); }
    catch (error) { throw new Error(`Task '${status.id}' status.json: ${error instanceof Error ? error.message : String(error)}`); }
}
export function resolveBundleProvider(statuses: readonly StatusJson[]): Provider {
    const providers = statuses.map(status => ({ id: status.id, provider: resolveTaskProvider(status) }));
    if (new Set(providers.map(task => task.provider)).size > 1) {
        throw new Error(`Cannot run a mixed-provider bundle: ${providers.map(task => `${task.id}: ${task.provider}`).join(', ')}.`);
    }
    return providers[0]?.provider ?? 'mixed';
}

let warnedRolesKeys = false;
export function requireRolesSection(root = REPO_ROOT): RolesOverride | null {
    const loaded = loadRolesSection(root);
    if (!loaded.ok) die(loaded.message);
    if (loaded.unknownKeys.length && !warnedRolesKeys) {
        warn(formatUnknownKeysWarning(loaded.unknownKeys));
        warnedRolesKeys = true;
    }
    return loaded.section;
}

export function resolveProviderRoles(provider: Provider, root = REPO_ROOT): RoleConfig {
    const loaded = loadRolesSection(root);
    if (!loaded.ok) throw new Error(loaded.message);
    return { ...roleConfigFor(provider), ...loaded.section };
}

export function resolveTaskRoles(status: StatusJson, root = REPO_ROOT): RoleConfig {
    return resolveProviderRoles(resolveTaskProvider(status), root);
}

export function resolveBundleRoles(statuses: readonly StatusJson[], root = REPO_ROOT): RoleConfig {
    return resolveProviderRoles(resolveBundleProvider(statuses), root);
}

export function rolesOf(state: Pick<PipelineState, 'provider' | 'roles'>): RoleConfig {
    return state.roles ?? roleConfigFor(state.provider);
}
