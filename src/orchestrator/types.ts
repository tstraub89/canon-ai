import type {
    Provider,
    RoleConfig,
    SessionSlot,
    AgentBackendId,
    ClaudeModelConfig,
    ClaudePhase,
    CodexModelConfig,
    CodexPhase,
    PipelineTier,
    PolicyConfig,
    PolicyInput,
    TaskSize,
} from '../lib/pipeline-policy.js';

export const PHASE_ORDER = ['spec', 'spec_review', 'plan', 'implement', 'code_review', 'qa', 'human_review'] as const;
export const _PHASE_STATUS_VALUES = ['pending', 'in_progress', 'done', 'changes_requested', 'blocked'] as const;
export const _VERDICT_VALUES = ['approved', 'approved_with_nits', 'changes_requested', 'needs_re_review', 'spec_gap', 'sanctioned'] as const;

export type Phase = (typeof PHASE_ORDER)[number];
export type PhaseStatus = (typeof _PHASE_STATUS_VALUES)[number];
export type Verdict = (typeof _VERDICT_VALUES)[number] | '';
export type CurrentPhase = Phase | 'complete';

export function isPhaseStatus(value: unknown): value is PhaseStatus {
    return typeof value === 'string' && _PHASE_STATUS_VALUES.includes(value as PhaseStatus);
}

export function isVerdict(value: unknown): value is Verdict {
    return typeof value === 'string' && _VERDICT_VALUES.includes(value as (typeof _VERDICT_VALUES)[number]);
}

export type PhaseEntry = {
    status: PhaseStatus;
    agent: string;
    verdict?: Verdict;
    iterations?: number;
    iterations_current_loop?: number;
    iterations_total?: number;
    changes_requested_total?: number;
    /**
     * Counts orchestrator-side pre-flight rejections (handoff validation
     * failures that reject without invoking the reviewer) in the current
     * loop. Reset to 0 when any real review verdict ends the pre-flight streak
     * (approved, approved_with_nits, changes_requested, needs_re_review, or spec_gap).
     * Watched alongside `iterations_current_loop` by the
     * review-loop auto-block — persistent pre-flight failures must trip the
     * cap so the pipeline can't bounce implement→pre-flight→implement
     * forever. Separate from `iterations_current_loop` because pre-flight
     * rejection isn't a Claude review round — counting it there would skip
     * Stage 1 on the next real review via the round-N prompt path.
     */
    preflight_rejections_current_loop?: number;
    preflight_rejections_total?: number;
    auto_block_count?: number;
    rerouted?: boolean;
    reroute_count?: number;
    /**
     * Set by `canon task accept <id> implement` when an operator has manually
     * committed work outside the pipeline and wants to advance past auto-commit.
     * Causes the post-implement dispatch to skip `autoCommitCode` — but only
     * when the current HEAD still matches `operator_accepted_sha`. If HEAD has
     * moved past the accepted commit, the flag is treated as stale and normal
     * auto-commit validation runs.
     */
    operator_accepted?: boolean;
    /** ISO date the phase was operator-accepted. Diagnostic-only. */
    operator_accepted_at?: string;
    /**
     * HEAD SHA at the time of `canon task accept`. Pairs with `operator_accepted`
     * so a stale flag from a prior accept does not silently bypass auto-commit
     * after later edits land on the task branch.
     */
    operator_accepted_sha?: string;
};

export type ImplementCommitRange = { start: string; stop: string };
export type ImplementAttempt = { cwd: string; startHead: string; interruptedRanges: readonly ImplementCommitRange[] };
export type ImplementResume = { commit_ranges: readonly ImplementCommitRange[]; session_id: string };

export type ImplementResumeRound = {
    reroute_count: number;
    code_review_iterations: number;
    code_review_preflight_rejections: number;
};

export type Escalation = {
    date: string;
    phase: Phase;
    iteration_count?: number;
    reason: string;
    /** The failure cause without operator recovery text; set when an agent session is parked. */
    cause?: string;
    /** Set when a Codex usage limit stopped the phase. */
    usage_limit?: boolean;
    /** Committed changes from interrupted implement attempts for the same session and round. */
    implement_resume?: ImplementResumeRound & ImplementResume;
};

export type CanonStamp = {
    upstream_repo: string;
    upstream_commit: string;
    orchestrator_commit: string;
    canon_version: string;
    codex_cli: string;
    claude_code: string;
};

export type StatusJson = {
    provider?: Provider;
    session_backends?: Partial<Record<SessionSlot, AgentBackendId>>;
    id: string;
    title?: string;
    status?: string;
    created?: string;
    updated?: string;
    branch?: string;
    base_branch?: string;
    task_size?: TaskSize;
    delicate?: boolean;
    human_spec_gate?: boolean;
    /**
     * When true: collapses the human_spec_gate interrupt and, after a clean
     * QA pass, auto-runs the PR-creation branch of the human_review flow.
     * Future human-interrupt gates should honor this flag by convention.
     */
    full_send?: boolean;
    worktree?: boolean;
    canon?: CanonStamp;
    pr?: { number: number };
    phases: Partial<Record<Phase, PhaseEntry>>;
    escalations?: Escalation[];
    sessions?: {
        author?: string | null;
        spec_reviewer?: string | null;
        implementer?: string | null;
        reviewer?: string | null;
        /** Legacy keys: read-only fallback, cleared in pairs, never written. */
        claude_spec?: string | null;
        claude_review?: string | null;
        /** @deprecated use author or reviewer */
        claude?: string | null;
        codex?: string | null;
        codex_spec_review?: string | null;
    };
};

export type CliArgs = {
    taskIds: string[];
    interactive: boolean;
    step: boolean;
    expectPhase: string | null;
    push: boolean;
    pr: boolean;
    reroute: boolean;
    ship: boolean;
    dryRun: boolean;
    fullSend: boolean;
    force: boolean;
    allowDivergentBase: boolean;
};

export type TaskContext = {
    taskId: string;
    title: string;
    specReviewVerdict: Verdict;
    iterations: number;
    iterations_current_loop: number;
    iterations_total: number;
    rerouteCount: number;
    status: StatusJson;
};

export type PipelineState = {
    provider: Provider;
    roles?: RoleConfig;
    tasks: TaskContext[];
    tier: PipelineTier;
    isBundle: boolean;
};

export type CommandResult = {
    ok: boolean;
    stdout: string;
    stderr: string;
};

/** Reasoning is null when the session reported no reasoning count. */
export type SessionHealth = { commands: number; empty: number; reasoning: number | null };

export type MetricEntry = {
    taskId: string;
    phase: string;
    agent: AgentBackendId | `${AgentBackendId}:${string}`;
    model: string;
    effort: string;
    iteration?: number;
    durationMs: number;
    status: 'ok' | 'failed';
    tokens?: number;
    health?: SessionHealth;
    activeCwd?: string;
};

export type ImplementMode = 'fresh' | 'revision' | 'reroute' | 'resume';

export type { SessionSlot } from '../lib/pipeline-policy.js';

export type ClaudeRunResult = {
    exitCode: number | null;
    signal: NodeJS.Signals | null;
    spawnError: Error | null;
    stalled: boolean;
    capturedStdout: string;
    capturedStderr: string;
    sessionId: string | null;
    processedText: string;
    health?: SessionHealth;
    resumeMissed?: boolean;
};

export type CodexRunResult = {
    text: string;
    exitCode: number | null;
    signal: NodeJS.Signals | null;
    spawnError: Error | null;
    stalled: boolean;
    capturedStdout: string;
    capturedStderr: string;
    sessionId: string | null;
    health?: SessionHealth;
    failureMessage?: string | null;
    usageLimit?: boolean;
};

export type SpecReviewCounterFields = Pick<PhaseEntry,
    'verdict' | 'iterations' | 'iterations_current_loop' | 'iterations_total' | 'changes_requested_total' | 'preflight_rejections_current_loop'>;
export type SpecReviewCounterSnapshot = ReadonlyArray<{ taskId: string; fields: SpecReviewCounterFields }>;

export type PhaseRunResult = {
    usageLimit?: boolean;
    agent: import('../lib/pipeline-policy.js').AgentBackendId | null;
    sessionId: string | null;
    exitCode: number | null;
    failureMessage?: string | null;
    specReviewEntry?: SpecReviewCounterSnapshot;
    implementAttempt?: ImplementAttempt;
} | null;

export type StreamResult = {
    exitCode: number | null;
    signal: NodeJS.Signals | null;
    spawnError: Error | null;
    stalled: boolean;
    capturedStdout: string;
    capturedStderr: string;
};

export type PhaseHandlerResult = {
    claudeResult?: ClaudeRunResult;
    codexResult?: CodexRunResult;
};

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
