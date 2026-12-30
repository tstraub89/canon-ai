import type { AgentBackendId, ClaudePhase } from '../../lib/pipeline-policy.js';
import type { ImplementAttempt } from '../types.js';

// Non-interactive session failures propagate to main's durable park boundary.
// Phase runners must not catch these: partial output is not a completed phase.
export class AgentSessionError extends Error {
    readonly agent: AgentBackendId;
    readonly kind: 'spawn_error' | 'stalled' | 'signal' | 'exit_code' | 'usage_limit';
    readonly exitCode: number | null;
    readonly signal: NodeJS.Signals | null;
    readonly reason: string;
    readonly recovery?: string;
    readonly failureMessage: string | null;
    readonly sessionId: string | null;
    readonly implementAttempt: ImplementAttempt | undefined;

    constructor(options: {
        sessionId?: string | null;
        implementAttempt?: ImplementAttempt;
        agent: AgentSessionError['agent'];
        kind: AgentSessionError['kind'];
        reason: string;
        recovery?: string;
        failureMessage?: string | null;
        exitCode?: number | null;
        signal?: NodeJS.Signals | null;
    }) {
        super(options.reason);
        this.name = 'AgentSessionError';
        this.agent = options.agent;
        this.kind = options.kind;
        this.reason = options.reason;
        this.recovery = options.recovery;
        this.failureMessage = options.failureMessage ?? null;
        this.sessionId = options.sessionId ?? null;
        this.implementAttempt = options.implementAttempt;
        this.exitCode = options.exitCode ?? null;
        this.signal = options.signal ?? null;
    }
}

export function isAgentSessionError(error: unknown): error is AgentSessionError {
    return error instanceof AgentSessionError;
}

export function endSentence(text: string): string {
    return /[.!?…]$/.test(text) ? text : text + '.';
}

export function usageLimitError(
    phase: ClaudePhase, message: string, sessionId: string | null, implementAttempt?: ImplementAttempt,
): AgentSessionError {
    return new AgentSessionError({
        agent: 'codex',
        kind: 'usage_limit',
        reason: `Codex hit a usage limit during ${phase}: ${message}`,
        sessionId,
        implementAttempt,
    });
}
