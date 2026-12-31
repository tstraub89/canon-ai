import { roleBackendId, type AgentRole, type PrimaryAgentRole, type AgentBackendId, type PipelinePhase, type RoleConfig } from '../../lib/pipeline-policy.js';
import type { SessionHealth, TaskContext } from '../types.js';
import { claudeBackend, claudePromptArg, claudeRolePrompt } from './claude.js';
import { codexBackend, codexPromptArg } from './codex.js';
import { agyBackend, agyPromptArg } from './agy.js';
import type { ColdReviewRange } from '../prompts/index.js';

export type AgentMetricsContext = { taskId: string; phase: string; iteration?: number; activeCwd?: string };
export type AgentRunRequest = {
    role: AgentRole;
    phase: PipelinePhase;
    tasks: readonly TaskContext[];
    prompt: string;
    interactive: boolean;
    resumeId: string | null;
    metricsContext?: AgentMetricsContext;
    cwd?: string;
    wrapForResume?: boolean;
    headlessMode?: 'lens';
    metricAgent?: `${AgentBackendId}:${string}`;
    /** False stops a Claude resume miss without a fresh attempt. Other backends do not fall back. */
    freshOnResumeMiss?: boolean;
};
export type AgentRunResult = {
    backend: AgentBackendId;
    sessionId: string | null;
    exitCode: number | null;
    capturedStdout: string;
    text: string;
    health?: SessionHealth;
    failureMessage?: string | null;
    usageLimit?: boolean;
    resumeMissed?: boolean;
};
export type ColdReviewRequest = {
    role: AgentRole;
    phase: PipelinePhase;
    tasks: readonly TaskContext[];
    baseBranch: string;
    range?: ColdReviewRange;
    prompt?: string;
    metricAgent?: `${AgentBackendId}:${string}`;
    cwd: string;
    metricsContext?: AgentMetricsContext;
};
export type ColdReviewResult = {
    success: boolean;
    findings: string;
    durationMs: number;
    failureMessage?: string | null;
    usageLimit?: boolean;
};
export type AgentConfig = { model: string; effort: string; budget?: string };
/**
 * Non-interactive failure semantics are backend-specific. Claude throws AgentSessionError
 * on non-zero exit. Codex and agy warn and return a non-zero code. Codex can
 * include a failure message and classify it as a usage limit. agy also
 * treats an exit of zero without a SUCCESS event as a failure. All three throw
 * on spawn error, stall or signal. Interactive failures retain their terminal
 * exit behavior. Claude supports orchestrator-run code_review lenses with a
 * caller-rendered prompt. Codex and agy build their own cold-review inputs.
 */
export interface AgentBackend {
    readonly id: AgentBackendId;
    readonly displayName: string;
    resolveConfig(phase: PipelinePhase, tasks: readonly TaskContext[]): AgentConfig;
    run(request: AgentRunRequest): Promise<AgentRunResult>;
    coldReview(request: ColdReviewRequest): Promise<ColdReviewResult>;
}
const BACKENDS: Record<AgentBackendId, AgentBackend> = {
    claude: claudeBackend, codex: codexBackend, agy: agyBackend,
};
export function agentBackendById(id: AgentBackendId): AgentBackend {
    return BACKENDS[id];
}
export function agentBackendFor(role: PrimaryAgentRole, roles: RoleConfig): AgentBackend {
    return agentBackendById(roleBackendId(role, roles));
}

export function promptArgFor(
    id: AgentBackendId, prompt: string,
    options: Pick<AgentRunRequest, 'interactive' | 'resumeId' | 'wrapForResume' | 'headlessMode'> & { role?: AgentRole },
): string {
    switch (id) {
        case 'claude': return claudePromptArg(claudeRolePrompt(prompt, options), options);
        case 'codex': return codexPromptArg(prompt, options);
        case 'agy': return agyPromptArg(prompt, options);
    }
}
