import fs from 'node:fs';
import path from 'node:path';

import { warn } from './cli.js';
import { REPO_ROOT } from './env.js';
import { mergeHeaderOnly } from '../lib/markdown-table.js';
import type { MetricEntry, SessionHealth } from './types.js';

export const METRICS_SKELETON = [
    '# Workflow Metrics',
    '',
    '**Review lenses.** The orchestrator also logs `<backend>:spec-review-lens` for configured spec-review lenses. The orchestrator logs `<backend>:code-review-anchored` and `<backend>:code-review-cold` as headless sessions with resolved effort and session health. Older rows with those labels may record Claude sub-agents. In the shared Health note below, “cold reviews” refers to the external Codex and Gemini review calls.',
    '',
    '> Auto-logged by canon\'s orchestrator. One row per agent invocation.',
    '> Tokens: per-invocation total (input + cache + output). Parsed from the agent\'s structured output — `claude -p --output-format stream-json` for Claude, `codex exec --json` for Codex, and `agy --output-format stream-json` for Gemini (from `result.usage.total_tokens`). Interactive invocations do not report token usage.',
    '> Sub-agent rows: a Claude session that spawns sub-agents also logs one row per top-level sub-agent, Agent `claude:<agent type>`. Their Tokens are that sub-agent\'s own cumulative usage and are separate from (not included in) the session row.',
    '> Effort: the resolved effort passed to the agent (or a rejected value); `-` when no effort is passed, including Claude sub-agents. Older rows may have no Effort cell.',
    '> Health: each non-interactive main agent session records `commands=<n>; empty=<n>; reasoning=<n>` for shell commands, commands empty after removing a shell wrapper such as `/bin/zsh -lc`, and reasoning tokens (`-` when unreported). Interactive sessions, Claude sub-agent rows and cold reviews record `-`. Older rows may have no Health cell.',
    '',
    '| Timestamp | Task | Phase | Agent | Model | Iter | Duration | Tokens | Status | Effort | Health |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
    '',
].join('\n');

export function formatHealthCell(health?: SessionHealth): string {
    return health ? `commands=${health.commands}; empty=${health.empty}; reasoning=${health.reasoning ?? '-'}` : '-';
}

function splitShellWords(command: string): string[] | undefined {
    // Decode literal quotes and escapes without expanding or evaluating shell input.
    const word = /\s*((?:'[^']*'|"(?:[^"\\]|\\[\s\S])*"|\\[\s\S]|[^\s'"\\;&|<>()])+)(?=\s|$)/gy;
    const words: string[] = [];
    let end = 0;
    for (const match of command.matchAll(word)) {
        end = match.index + match[0].length;
        const decoded = match[1].replace(
            /'([^']*)'|"((?:[^"\\]|\\[\s\S])*)"|\\([\s\S])/g,
            (_match, single: string | undefined, double: string | undefined, escaped: string | undefined) => {
                if (single !== undefined) return single;
                if (double !== undefined) {
                    return double.replace(/\\([$"\\`\n])/g, (_escape, literal: string) => literal === '\n' ? '' : literal);
                }
                return escaped === '\n' ? '' : escaped ?? '';
            },
        );
        words.push(decoded);
    }
    // A compound or malformed command is not a simple shell wrapper.
    return command.slice(end).trim() === '' ? words : undefined;
}

function isEmptyShellCommand(command: string): boolean {
    if (command.replace(/["']/g, '').trim() === '') return true;
    const words = splitShellWords(command);
    if (!words || !/(?:^|\/)(?:sh|bash|zsh|dash|ksh)$/.test(words[0] ?? '')) return false;

    for (let index = 1; index < words.length; index++) {
        const option = words[index];
        if (/^--[A-Za-z][A-Za-z0-9-]*(?:=[\s\S]*)?$/.test(option)) {
            if (option === '--rcfile' || option === '--init-file' || option === '--emulate') index++;
            continue;
        }
        const flags = /^[-+]([A-Za-z]+)$/.exec(option)?.[1];
        if (!flags) return false;
        if (/[oO]/.test(flags)) index++;
        if (option.startsWith('-') && flags.includes('c')) {
            const scriptIndex = words[index + 1] === '--' ? index + 2 : index + 1;
            return (words[scriptIndex] ?? '').replace(/["']/g, '').trim() === '';
        }
    }
    return false;
}

export function createSessionHealthTally() {
    const commandsWithText = new Map<string | number, boolean>();
    let commands = 0;
    let empty = 0;
    let reasoning: number | null = null;
    let total: number | null = null;
    return {
        command(key: string | number | null, text: unknown): void {
            if (key === null || !commandsWithText.has(key)) commands++;
            else if (commandsWithText.get(key)) return;
            if (typeof text === 'string' && isEmptyShellCommand(text)) empty++;
            if (key !== null) commandsWithText.set(key, typeof text === 'string');
        },
        addReasoning(value: unknown): void {
            if (typeof value === 'number' && Number.isFinite(value)) reasoning = (reasoning ?? 0) + value;
        },
        setReasoningTotal(value: unknown): void {
            if (typeof value === 'number' && Number.isFinite(value)) total = value;
        },
        snapshot(): SessionHealth {
            return { commands, empty, reasoning: total ?? reasoning };
        },
    };
}

export function getMetricsFile(taskLabel: string, activeCwd?: string): string {
    return process.env.CANON_METRICS_FILE_OVERRIDE
        ? path.resolve(process.env.CANON_METRICS_FILE_OVERRIDE)
        : path.join(process.env.CANON_TASKS_DIR_OVERRIDE ?? path.join(activeCwd ?? REPO_ROOT, 'tasks'),
            taskLabel.split('+')[0], 'metrics.md');
}

export function getSharedMetricsFile(repoRoot: string): string {
    return path.join(repoRoot, 'docs/pipeline-invocations.md');
}

export function recordMetric(entry: MetricEntry): void {
    try {
        if (!process.env.CANON_METRICS_FILE_OVERRIDE && !entry.taskId.split('+')[0]) {
            throw new Error('empty task label');
        }
        const metricsFile = getMetricsFile(entry.taskId, entry.activeCwd);
        if (!process.env.CANON_METRICS_FILE_OVERRIDE) fs.mkdirSync(path.dirname(metricsFile), { recursive: true });
        if (!fs.existsSync(metricsFile)) fs.writeFileSync(metricsFile, METRICS_SKELETON);
        else {
            const existing = fs.readFileSync(metricsFile, 'utf8');
            const currentHeader = /\| Timestamp \|[^\r\n]*/.exec(existing)?.[0];
            const skeletonHeader = /\| Timestamp \|[^\r\n]*/.exec(METRICS_SKELETON)?.[0];
            const cells = (header: string) => header.split('|').length - 2;
            if (currentHeader && skeletonHeader && cells(currentHeader) < cells(skeletonHeader)) {
                const widened = mergeHeaderOnly(METRICS_SKELETON, existing);
                if (widened !== null) fs.writeFileSync(metricsFile, widened);
            }
        }
        const safeCell = (v: string) => v.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
        const dur = (entry.durationMs / 1000).toFixed(1) + 's';
        const tok = entry.tokens != null ? String(entry.tokens) : '-';
        fs.appendFileSync(
            metricsFile,
            `| ${new Date().toISOString()} | ${entry.taskId} | ${entry.phase} | ${safeCell(entry.agent)} | ${safeCell(entry.model)} | ${entry.iteration ?? '-'} | ${dur} | ${tok} | ${entry.status} | ${safeCell(entry.effort)} | ${formatHealthCell(entry.health)} |\n`
        );
    } catch (error) {
        warn(`metrics: could not record ${entry.phase} row for '${entry.taskId}': ${error instanceof Error ? error.message : String(error)}`);
    }
}
