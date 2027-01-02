import { requireDocsFreshnessConfig, resolveDocsFreshness } from './docs-freshness.js';
import { isPristineTaskArtifact } from '../task/templates.js';
import { isPlanCombined, type PolicyInput } from '../lib/pipeline-policy.js';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { parseRepeatedTablesH3, parseTable, parseTableH3, scanSpecManifest, scanTableBlocks, extractSectionBodies, scanAllTables } from './markdown-table.js';
import { followupsProblem } from './followups.js';
import { PIPELINE_TELEMETRY_FILES, getActiveCwd } from './worktree.js';
import { warn } from './cli.js';
import { decodePorcelainPath, filterGitIgnoredPaths, getTreeDriftFiles, getUnpushedBaseCommits, getLocalOnlyBaseCommits, probeOriginBranch, type SafeToPushVerdict, gitSafeAt, gitSafeAtRaw, parsePorcelainEntries, probeMergeConflicts, type MergeConflictProbe } from './git.js';
import { readStatus, shellQuoteArg, taskDirFor } from './state.js';
import type { Phase, Verdict } from './types.js';

export { followupsProblem };

export type DocsRefsFinding = { file: string; line: number; ref: string; reason: string; raw: string };
export type DocsRefsRunResult =
    | { kind: 'absent' }
    | { kind: 'clean' }
    | { kind: 'findings'; findings: DocsRefsFinding[] }
    | { kind: 'error'; output: string };

export function parseDocsRefsFindings(stderr: string): DocsRefsFinding[] {
    const findings: DocsRefsFinding[] = [];
    for (const raw of stderr.split(/\r?\n/)) {
        const match = raw.match(/^(.+?):(\d+): (.+) — (.+)$/);
        if (!match) continue;
        findings.push({ file: match[1], line: Number(match[2]), ref: match[3], reason: match[4], raw });
    }
    return findings;
}

export function filterArtifactFindings(
    findings: readonly DocsRefsFinding[], artifactPaths: readonly string[],
): DocsRefsFinding[] {
    const artifactSet = new Set(artifactPaths);
    return findings.filter(finding => artifactSet.has(finding.file));
}

export function runDocsRefsCheck(cwd: string, scriptPath: string): DocsRefsRunResult {
    if (!fs.existsSync(scriptPath)) return { kind: 'absent' };
    const result = spawnSync('node', [scriptPath], {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        encoding: 'utf8',
    });
    if (result.status === 0) return { kind: 'clean' };
    const output = `${result.stderr ?? ''}${result.stdout ? `\n${result.stdout}` : ''}`.trim();
    const findings = parseDocsRefsFindings(result.stderr ?? '');
    if (result.error || findings.length === 0) return { kind: 'error', output: output || result.error?.message || 'unknown checker error' };
    return { kind: 'findings', findings };
}

export function checkAcCoveragePlaceholders(handoffContent: string): string[] {
    if (!handoffContent.split('\n').some(line => line.trimEnd() === '## AC Coverage')) {
        return ['AC Coverage section is missing'];
    }

    const rows = parseTable(handoffContent, 'AC Coverage');
    if (rows.length === 0) return ['AC Coverage table is missing or contains no AC rows'];

    // Accepts both bare-numeric (`AC-1`) and lettered-section (`AC-A1`) ID schemes —
    // specs group ACs under section letters (A, B, C...) as often as they use flat
    // numbering, and the handoff's AC IDs mirror whatever spec.md uses. Single
    // letter only: multi-letter prefixes (`AC-XYZ9`) are not a documented scheme.
    const hasAcRow = rows.some(row => /AC-[A-Za-z]?\d+/i.test(Object.values(row)[0] ?? ''));
    if (!hasAcRow) return ['AC Coverage table is missing or contains no AC rows'];

    const PLACEHOLDER = 'Met / Partial / Not met';
    const allPlaceholder = rows.every(row => (row['Status'] ?? '') === PLACEHOLDER);

    if (allPlaceholder) {
        return ['AC Coverage table only contains template placeholder rows (Status "Met / Partial / Not met") — fill in actual AC statuses'];
    }
    return [];
}

export const SELF_CHECK_ROWS = ['Test integrity', 'Restatement sweep', 'Sibling parity'] as const;

const SELF_CHECK_MISSING =
    'Self-Check section is missing — add a baseline `## Self-Check` section to handoff.md in place, after Red-First Evidence ' +
    '(a Check / Evidence table with the rows Test integrity, Restatement sweep and Sibling parity). ' +
    'An Iteration `### Self-Check` subsection does not satisfy this check.';

function normalizeSelfCheckLabel(cell: string): string {
    return cell.replace(/[*_`]/g, '').replace(/:\s*$/, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

// Presence-and-fill only. Whether the evidence is TRUE is judged by the
// anchored code-review lens (docs/decisions.md). scanSpecManifest is reused for
// its generic visible-line/heading scan (fences and HTML comments hidden), so
// the template's commented iteration block is never read as a baseline.
export function checkSelfCheckEvidence(handoffContent: string): string[] {
    const { lines, hidden, headings } = scanSpecManifest(handoffContent);
    const baseline = headings.find(h => h.level === 2 && /^##\s+self[- ]check\s*$/i.test(h.text));
    if (!baseline) return [SELF_CHECK_MISSING];
    const end = headings.find(h => h.index > baseline.index && h.level <= 2)?.index ?? lines.length;
    const rows = scanTableBlocks(lines, hidden, baseline.index + 1, end).flatMap(block => block.rows);
    const issues: string[] = [];
    for (const label of SELF_CHECK_ROWS) {
        const matches = rows.filter(row => normalizeSelfCheckLabel(row.cells[0] ?? '') === label.toLowerCase());
        if (matches.length === 0) {
            issues.push(`Self-Check row "${label}" is missing — add it to the baseline \`## Self-Check\` table in place, with its evidence or \`N/A — <reason>\`.`);
            continue;
        }
        for (const row of matches) {
            // The label is fixed text, so everything after it is evidence: an extra
            // cell means an unescaped literal pipe (usually a regex alternation), not
            // another column. Cells with no letter or digit are dropped so a stray `|`, `—`
            // or `**` can't hide a placeholder or a bare N/A from the checks below.
            const evidence = row.cells.slice(1).filter(cell => /[\p{L}\p{N}]/u.test(cell)).join('|');
            const bare = evidence.replace(/[*_`]/g, '').trim();
            if (evidence === '') {
                issues.push(`Self-Check row "${label}" has an empty Evidence cell — fill it in the baseline \`## Self-Check\` table, or write \`N/A — <reason>\`.`);
            } else if (evidence.includes('<reason>')) {
                issues.push(`Self-Check row "${label}" still holds the \`<reason>\` placeholder — give the reason in the baseline \`## Self-Check\` table.`);
            } else if (bare.startsWith('(') && bare.endsWith(')')) {
                issues.push(`Self-Check row "${label}" still holds the template placeholder — replace it in the baseline \`## Self-Check\` table with the evidence, or \`N/A — <reason>\`.`);
            } else if (/^n\/a[\s.:—–-]*$/i.test(bare)) {
                issues.push(`Self-Check row "${label}" is a bare N/A — give the reason in the baseline \`## Self-Check\` table: \`N/A — <reason>\`.`);
            }
        }
    }
    return issues;
}

// Compute the *current* result for each named validation check in a cumulative
// handoff. Starts with the original `## Validation Outcomes` table, then walks
// `## Iteration N` sections in order, overriding per check name with any rows
// found in the iteration's `### Re-run validation` h3 subsections, in document
// order. The result is the latest-recorded outcome per check.
export function computeLatestValidationResults(handoffContent: string): Map<string, ValidationOutcomeRow> {
    const latest = new Map<string, ValidationOutcomeRow>();
    const baseline = parseTable(handoffContent, 'Validation Outcomes');
    for (const row of baseline) {
        const check = (row['Check'] ?? '').trim();
        if (!check) continue;
        latest.set(normalizeCheckLabel(check), {
            check,
            result: row['Result'] ?? '',
            notes: row['Notes'] ?? '',
        });
    }

    const iterationBodies = extractSectionBodies(handoffContent, /^## Iteration\b/);
    for (const body of iterationBodies) {
        const reruns = parseRepeatedTablesH3(body, ['Re-run validation (only checks that re-ran)', 'Re-run validation']);
        for (const row of reruns) {
            const check = (row['Check'] ?? '').trim();
            if (!check) continue;
            latest.set(normalizeCheckLabel(check), {
                check,
                result: row['Result'] ?? '',
                notes: row['Notes'] ?? '',
            });
        }
    }

    return latest;
}

export function validateHandoff(taskId: string, changedFiles: ReadonlySet<string> = new Set<string>()): string[] {
    const handoffPath = path.join(taskDirFor(taskId), 'handoff.md');
    const specPath = path.join(taskDirFor(taskId), 'spec.md');
    const issues: string[] = [];
    try {
        const content = fs.readFileSync(handoffPath, 'utf8');
        const latestResults = computeLatestValidationResults(content);
        issues.push(...checkAcCoveragePlaceholders(content));
        issues.push(...checkSelfCheckEvidence(content));
        issues.push(...validateHandoffAgainstSpec(specPath, handoffPath, latestResults, changedFiles));
        const { malformed } = parseHandoffChangesRows(taskId);
        for (const entry of malformed) {
            issues.push(`Changes table row '${entry.cell}': ${entry.reason}`);
        }
    } catch {
        issues.push('handoff.md not found');
    }
    return issues;
}

// Intra-handoff identity for a Validation Outcomes row. Used ONLY as the map
// key in computeLatestValidationResults, so a later `### Re-run validation` row
// overrides the baseline row for the same check. It is deliberately NOT matched
// against spec.md's Validation Required items: that cross-artifact prose
// matching (the former `canonicalizeValidationCheck` with its first-backtick /
// last-word / dash-split heuristics) was the false-"required check missing"
// bug class that blocked valid work three times (#163, #200, add-xs-tier) and
// is removed entirely. Whether each required check is actually satisfied is now
// judged by Claude in Stage 1 code review — see docs/decisions.md "Validation
// runs inside agent phases." This key keeps only what intra-handoff override
// needs: the trimmed literal Check-cell text, with NO other normalization.
//
// This is the fixed point of a deliberate fail-direction argument. As an
// intra-handoff map key (baseline row ↔ its own re-run rows; never compared to
// spec.md), the one thing it must never do is collapse two GENUINELY DISTINCT
// checks to one key — that would let a later row overwrite an earlier one and
// hide a real `Fail` (a fail-OPEN gate). Every normalization that seemed
// harmless turned out to be lossy in exactly that direction and merged distinct
// commands: last-word / first-backtick-span extraction (`test:e2e` vs its
// `@cross-browser` variant, #163), dash-annotation stripping (spaced hyphens in
// quoted args), case folding (`--grep "Checkout"` vs `"checkout"`), internal-
// whitespace collapse (a double-space inside a quoted pattern), and even
// stripping backticks (a label containing a literal `` `date` `` command
// substitution). Trimming leading/trailing whitespace is the only transform
// that cannot merge distinct checks — non-empty, differently-spelled labels
// always yield different keys; identical labels are the same check by
// definition. The accepted, fail-CLOSED cost is that a re-run overrides its
// baseline only when the two Check cells are byte-identical after trim; drift
// (e.g. an annotated baseline vs a terser re-run) yields a spurious block, not
// a hidden failure, so the handoff template instructs authors to keep a check's
// label identical across its baseline and re-run rows.
function normalizeCheckLabel(value: string): string {
    return value.trim();
}

export function parseValidationRequiredChecks(specPath: string): string[] | null {
    // Return semantics:
    //   - `null`            → Validation Required section is missing entirely (no `## Validation Required` header) OR spec file is unreadable.
    //   - `[]` (empty array) → section exists but no `- [x]` items (only `- [ ]` placeholders or no items).
    //   - non-empty `string[]` → the list of checked validation requirements.
    // Callers must distinguish `null` from `[]` to emit the correct error — the
    // two cases look identical to operators but have different remediation
    // (write the section vs. mark checks `[x]`).
    try {
        const content = fs.readFileSync(specPath, 'utf8');
        const section = content.match(/## Validation Required\n\n([\s\S]*?)(?:\n## |\n# |$)/);
        if (!section) return null;
        const checks: string[] = [];
        for (const line of section[1].split('\n')) {
            const match = line.match(/^-\s+\[x\]\s+(.+?)\s*$/i);
            if (match?.[1]) checks.push(match[1].trim());
        }
        return checks;
    } catch {
        return null;
    }
}

// Reroute re-runs spec_review and plan against artifacts that already carry the
// original pass's content (the approved `spec-review.md` / `plan.md`).
// Some artifacts contain multiple sections for the same reroute round. The
// latest matching heading is authoritative. Heading convention mirrors the
// amendment convention:
// round 1 is the bare label (`## Amendment Review`, `## Reroute Plan`); round
// N >= 2 is `<label> Round N`. Horizontal-whitespace classes ([ \t]) keep each
// match on a single line (same gotcha as verifyRerouteAmendment). The round-1
// pattern anchors to end-of-line so a `<label> Round 2` heading cannot satisfy a
// round-1 check. Heading detection must ignore fenced code blocks and HTML
// comments across the whole file so earlier same-round examples do not corrupt
// the latest-match selection or the section boundary.
// Returns the slice of `content` from the latest matching reroute heading down
// to the next h1/h2 heading (or EOF), or null if that heading is absent. The
// caller extracts the round's verdict from this slice — scoping the verdict to
// the fresh section is what stops the original first-pass `- [x] Approved` box
// (still present higher in the cumulative file) from satisfying a reroute that
// was actually marked `Changes requested` or left blank.
export function sliceRerouteRoundSection(content: string, label: string, round: number): string | null {
    const lines = content.split('\n');
    const scanned = scanMarkdownLines(lines);
    const start = lastLiveHeading(lines, scanned, rerouteRoundHeadingRe(label, round));
    if (start === -1) return null;

    const end = lines.findIndex((line, i) => i > start && scanned[i].headingVisible && /^#{1,2}[ \t]+\S/.test(line));
    return lines.slice(start, end === -1 ? lines.length : end).join('\n');
}

function rerouteRoundHeadingRe(label: string, round: number): RegExp {
    const esc = label.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[ \t]+/g, '[ \\t]+');
    return round >= 2
        ? new RegExp(`^#{2,6}[ \\t]+${esc}[ \\t]+Round[ \\t]+${round}[ \\t]*$`, 'i')
        : new RegExp(`^#{2,6}[ \\t]+${esc}[ \\t]*$`, 'i');
}

function lastLiveHeading(lines: string[], scanned: MarkdownLine[], heading: RegExp): number {
    for (let i = lines.length - 1; i >= 0; i -= 1) {
        if (scanned[i].headingVisible && heading.test(lines[i])) return i;
    }
    return -1;
}

type MarkdownLine = { headingVisible: boolean; text: string };

// Keep the original slice for the reroute gate. The plan scanner also needs the
// section's text with only actual HTML comments removed.
function scanMarkdownLines(lines: string[]): MarkdownLine[] {
    let fence: { marker: string; depth: number } | undefined;
    let inComment = false;
    return lines.map(line => {
        const marker = /^\s*(`{3,}|~{3,})(.*)$/.exec(line.replace(/\r$/, ''));
        const validMarker = marker && (!marker[1].startsWith('`') || !marker[2].includes('`'));
        if (fence) {
            if (validMarker && marker[1].startsWith(fence.marker)) {
                if (marker[2].trim() === '') {
                    fence.depth -= 1;
                    if (fence.depth === 0) fence = undefined;
                } else if (marker[1] === fence.marker) {
                    // Preserve support for agent-written nested examples that
                    // use the same delimiter and supply an info string.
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
        let text = '';
        let visibleFrom = 0;
        for (let i = 0; i < tokens.length; i += 1) {
            const token = tokens[i];
            if (inComment) {
                if (token[0] === '-->') {
                    inComment = false;
                    visibleFrom = token.index + token[0].length;
                }
            } else if (token[0] === '<!--') {
                text += line.slice(visibleFrom, token.index);
                inComment = true;
            } else if (token[0].startsWith('`')) {
                // A matching backtick run protects the entire inline code span.
                const close = tokens.findIndex((candidate, j) => j > i && candidate[0] === token[0]);
                if (close !== -1) i = close;
            }
        }
        if (!inComment) text += line.slice(visibleFrom);
        return { headingVisible: !wasInComment && !inComment, text };
    });
}

// Fields are `unknown` on purpose: the status comes from untyped JSON on disk,
// so the helper must runtime-validate the reroute signal rather than trust a
// type that a corrupt status.json could violate (e.g. `rerouted: "true"`).
export type RerouteStatusView = { phases?: { implement?: unknown } };

const REROUTE_PLAN_HEADING = /^#{2,6}[ \t]+Reroute[ \t]+Plan(?:[ \t]+Round[ \t]+\d+)?[ \t]*$/i;
const SPEC_PROBLEMS_HEADING = /^ {0,3}(#{1,6})[ \t]+Spec Problems[ \t]*:?[ \t]*#*[ \t]*(?:<!--(?:(?!-->).)*-->[ \t]*)*$/i;
const NONE_ONLY = /^(?:[-*+][ \t]+)?[*_`]*none(?:[ \t]+(?:found|identified|at this time))?[*_`]*(?:$|[.,;:](?=[\s*_`]|$)|[ \t]*[—–]|[ \t]+[-(])/i;
const THEMATIC_BREAK = /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const NEW_BLOCK = /\n[ \t]*(?:\n|[-*+][ \t]|\d+[.)][ \t]|#|\||```|~~~)/;

export function planHasSpecProblems(content: string, status: RerouteStatusView): boolean {
    const impl = status.phases?.implement as
        { rerouted?: unknown; reroute_exempt?: unknown; reroute_count?: unknown } | undefined;
    const rerouted = impl?.rerouted;
    if (rerouted !== undefined && typeof rerouted !== 'boolean') return false;
    const lines = content.split(/\r?\n/);
    const scanned = scanMarkdownLines(lines);
    let start = 0;
    let end = lines.length;
    if (rerouted) {
        const round = impl?.reroute_count;
        if (impl?.reroute_exempt === true || typeof round !== 'number' || !Number.isInteger(round) || round < 1) return false;
        start = lastLiveHeading(lines, scanned, rerouteRoundHeadingRe('Reroute Plan', round));
        if (start === -1) return false;
        // A misplaced h2 Spec Problems still belongs to the current round.
        const nextRound = lines.findIndex((line, i) => i > start && scanned[i].headingVisible && REROUTE_PLAN_HEADING.test(line));
        if (nextRound !== -1) end = nextRound;
    }

    for (let i = start; i < end; i += 1) {
        if (!scanned[i].headingVisible) continue;
        const heading = SPEC_PROBLEMS_HEADING.exec(lines[i]);
        if (!heading) continue;
        const nextHeading = lines.findIndex((line, j) => {
            if (j <= i || j >= end || !scanned[j].headingVisible) return false;
            const next = /^ {0,3}(#{1,6})(?:[ \t]|$)/.exec(line);
            return next !== null && next[1].length <= heading[1].length;
        });
        const body = scanned.slice(i + 1, nextHeading === -1 ? end : nextHeading)
            .map(line => line.headingVisible && THEMATIC_BREAK.test(line.text) ? '' : line.text)
            .join('\n').trim();
        if (body !== '' && !(NONE_ONLY.test(body) && !NEW_BLOCK.test(body))) return true;
    }
    return false;
}

export type RerouteEvidence =
    | { reroute: false }
    | { reroute: true; ok: false; reason: string }
    | { reroute: true; ok: true; verdict?: Verdict };

// Single source of truth for the reroute-evidence invariant: on a reroute, a
// phase must show FRESH round-N work, not the original first-pass artifact (which
// is still present in the cumulative file). Called by BOTH gates
// (`tryEvidenceAdvance`, `checkPhaseGate`) for spec_review and plan, so they can
// never disagree. Pure — callers fail closed on a missing/unreadable status
// BEFORE invoking this, so `status` is always present + parsed here (no "unknown"
// state to mishandle). `{ reroute: false }` means "not a reroute → caller uses its
// normal first-pass logic"; `{ reroute: true, ok: false }` means the caller must
// reject; `{ reroute: true, ok: true, verdict? }` means advance (verdict set only
// for spec_review).
export function checkRerouteEvidence(phase: Phase, artifactContent: string, status: RerouteStatusView): RerouteEvidence {
    // Only spec_review and plan are reroute-gated; every other phase (code_review,
    // etc.) uses its own first-pass logic regardless of status shape.
    if (phase !== 'spec_review' && phase !== 'plan') return { reroute: false };
    // The reroute signal is status.phases.implement.rerouted. A reroute ALWAYS has a
    // populated implement entry with `rerouted === true` (a task can't reroute
    // without having implemented), so any *absence* of that positive signal —
    // implement entry missing/not an object, `rerouted` absent, or `rerouted ===
    // false` — is a first-pass and uses the normal whole-file logic. Only a
    // PRESENT-but-malformed signal (`rerouted` present yet not a boolean) is
    // indeterminate → FAIL CLOSED, since that could be a corrupted reroute whose
    // stale first-pass approval must not slip through.
    const impl = status.phases?.implement;
    const rerouted = (typeof impl === 'object' && impl !== null)
        ? (impl as { rerouted?: unknown }).rerouted
        : undefined;
    if (rerouted !== undefined && typeof rerouted !== 'boolean') {
        return { reroute: true, ok: false, reason: 'cannot determine reroute state — status.phases.implement.rerouted is present but not a boolean' };
    }
    if (rerouted !== true) return { reroute: false }; // first-pass (signal absent or false)
    const rerouteExempt = (impl as { reroute_exempt?: unknown }).reroute_exempt;
    if (rerouteExempt === true) return { reroute: false };
    const round = (impl as { reroute_count?: unknown }).reroute_count;
    // rerouteFromHumanReview always increments reroute_count to >= 1 before any
    // phase dispatch, so a rerouted task with a missing/zero/non-numeric round is an
    // invalid state — fail closed rather than guess round 1 (which would mis-target
    // round-2+ work or let a stale round-1 section satisfy a later reroute).
    if (typeof round !== 'number' || round < 1) {
        return { reroute: true, ok: false, reason: 'reroute in progress but reroute_count is missing/invalid (<1) — cannot determine the amendment round' };
    }
    if (phase === 'spec_review') {
        const section = sliceRerouteRoundSection(artifactContent, 'Amendment Review', round);
        if (section === null) {
            const expected = round >= 2 ? `## Amendment Review Round ${round}` : '## Amendment Review';
            return { reroute: true, ok: false, reason: `no \`${expected}\` section — a fresh amendment review for round ${round} is required (the original review does not count)` };
        }
        const verdict = extractCheckedVerdict(section);
        if (!verdict) return { reroute: true, ok: false, reason: `the round-${round} Amendment Review section has no checked verdict box` };
        return { reroute: true, ok: true, verdict };
    }
    // phase === 'plan'
    if (sliceRerouteRoundSection(artifactContent, 'Reroute Plan', round) === null) {
        const expected = round >= 2 ? `## Reroute Plan Round ${round}` : '## Reroute Plan';
        return { reroute: true, ok: false, reason: `no \`${expected}\` section — the reroute plan delta for round ${round} is required` };
    }
    return { reroute: true, ok: true };
}

/** Heading the code-review foreman uses for full-send scope additions. */
export const FULL_SEND_SCOPE_AMENDMENT_HEADING = '## Amendment (full-send scope)';
const HUMAN_AMENDMENT_HEADING_RE = /^#{2,6}[ \t]+Amendment\b(?![ \t]*\(full-send scope\))/im;

export function verifyRerouteAmendment(
    taskId: string,
    requiredRound: number,
): { amended: boolean; reason: string } {
    // taskDirFor resolves to the active task directory, so reroute pre-flight
    // checks the worktree spec when one exists and REPO_ROOT only before the
    // task has entered worktree-backed phases.
    const specPath = path.join(taskDirFor(taskId), 'spec.md');
    let content: string;
    try {
        content = fs.readFileSync(specPath, 'utf8');
    } catch {
        return { amended: false, reason: `spec.md missing at ${specPath}` };
    }

    // Heading-line patterns use horizontal whitespace ([ \t]) to keep the match
    // anchored to a single line. `\s+` includes `\n`, so a spec with `## Amendment`
    // followed by body text starting with "Round 1 amendment only." would falsely
    // satisfy `Amendment\s+Round\s+\d+` by spanning the blank line — making the
    // helper report `found ## Amendment Round 1` for a spec that only has bare
    // `## Amendment`.
    // Foreman-written `## Amendment (full-send scope)` sections declare scope
    // additions for the Affected Files parser; they are not human reroute
    // amendments and must not satisfy this gate.
    if (requiredRound === 1) {
        if (HUMAN_AMENDMENT_HEADING_RE.test(content)) {
            return { amended: true, reason: '' };
        }
        return {
            amended: false,
            reason: `no \`## Amendment\` heading found in ${specPath}`,
        };
    }

    const matches = content.matchAll(/^#{2,6}[ \t]+Amendment[ \t]+Round[ \t]+(\d+)\b/gim);
    let seenRound: number | null = null;
    for (const match of matches) {
        const foundRound = Number(match[1]);
        if (foundRound === requiredRound) {
            return { amended: true, reason: '' };
        }
        if (seenRound === null) {
            seenRound = foundRound;
        }
    }
    if (seenRound !== null) {
        return {
            amended: false,
            reason: `found \`## Amendment Round ${seenRound}\` in ${specPath}, expected \`## Amendment Round ${requiredRound}\``,
        };
    }
    if (HUMAN_AMENDMENT_HEADING_RE.test(content)) {
        return {
            amended: false,
            reason: `found \`## Amendment\` in ${specPath}, expected \`## Amendment Round ${requiredRound}\``,
        };
    }
    return {
        amended: false,
        reason: `no \`## Amendment Round ${requiredRound}\` heading found in ${specPath}`,
    };
}

export type ValidationOutcomeRow = {
    check: string;
    result: string;
    notes: string;
};

export type BlockerBucket = 'format' | 'regression' | 'blocked';

export type ClassifiedBlocker = {
    bucket: BlockerBucket;
    message: string;
};

export type PreflightClassificationData = {
    latestResults: Map<string, ValidationOutcomeRow>;
    requiredChecks: string[] | null;
    changedFiles: ReadonlySet<string>;
    acCoverageIssues: string[];
    selfCheckIssues: string[];
    changesTableIssues: string[];
    bundleDiffIssues: string[];
    handoffMissing: boolean;
};

export function parseValidationOutcomeRows(handoffPath: string): ValidationOutcomeRow[] {
    try {
        const content = fs.readFileSync(handoffPath, 'utf8');
        return parseTable(content, 'Validation Outcomes').map(row => ({
            check: row['Check'] ?? '',
            result: row['Result'] ?? '',
            notes: row['Notes'] ?? '',
        }));
    } catch {
        return [];
    }
}

function cleanCitedPathToken(rawToken: string): string {
    return rawToken
        .trim()
        .replace(/^[`'"[({<]+/, '')
        .replace(/[>`'"\])}.,;]+$/, '');
}

function stripCitedLocation(token: string): string {
    return token.replace(/:\d+(?::\d+)?$/, '');
}

function hasLineLocation(token: string): boolean {
    return /:\d+(?::\d+)?$/.test(token);
}

export function extractCitedFilePaths(notes: string): string[] {
    const seen = new Set<string>();
    const paths: string[] = [];
    for (const rawToken of notes.split(/\s+/)) {
        const cleaned = cleanCitedPathToken(rawToken);
        // Check for a line-location marker BEFORE stripping it, so extensionless
        // filenames like `Dockerfile:17` or `Makefile:42` are not dropped by the
        // extension filter below. The marker alone (`:1231` with no leading filename)
        // is still filtered because `withoutLocation` will be empty after stripping.
        const hasLine = hasLineLocation(cleaned);
        const withoutLocation = stripCitedLocation(cleaned);
        if (!withoutLocation || !(withoutLocation.includes('/') || withoutLocation.includes('\\') || /\.[A-Za-z0-9]+$/.test(withoutLocation) || hasLine)) {
            continue;
        }
        const normalized = withoutLocation.replace(/^\.\//, '');
        if (seen.has(normalized)) continue;
        seen.add(normalized);
        paths.push(normalized);
    }
    return paths;
}

export function matchAgainstChangedFiles(citedPath: string, changedFiles: ReadonlySet<string>): boolean {
    const normalized = citedPath.replace(/\\/g, '/').replace(/^\.\//, '');
    // Treat `../`-prefixed relative paths as absolute-style so they get the
    // suffix walk below. CI tools often emit paths relative to a subdirectory
    // (e.g. `../src/foo.ts` from the `e2e/` runner root). The suffix walk
    // correctly resolves `../src/foo.ts` → tries `src/foo.ts` at depth 1.
    const isAbsolute = normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized) || normalized.startsWith('../');
    if (!isAbsolute) {
        if (normalized.includes('/')) return changedFiles.has(normalized);

        for (const changedFile of changedFiles) {
            const lastSegment = changedFile.replace(/\\/g, '/').split('/').pop() ?? '';
            if (lastSegment === normalized) return true;
        }
        return false;
    }

    const parts = normalized.split('/');
    for (let i = 1; i < parts.length; i += 1) {
        const suffix = parts.slice(i).join('/');
        if (suffix && changedFiles.has(suffix)) return true;
    }
    return false;
}

export function isPassResult(result: string): boolean {
    return result.trim().toLowerCase().startsWith('pass');
}

// Legacy `N/A` value. Pre-enum tasks use it for "doesn't apply." Kept as a
// recognized state forever — adopters mid-flight have it in their handoffs.
export function isNAResult(result: string): boolean {
    return /^n\/?a\b/i.test(result.trim());
}

// 1b validation-result enum extensions.
//
// Replaces the binary pass/fail (+ ambiguous N/A) classification with
// finer-grained states surfaced from TokenAnxiety's ui-002 dogfood report:
// human-only checks (OAuth, cross-browser, deployed-only smoke) were being
// approved before the human actually ran them, because there was no enum
// state distinguishing "agent skipped this because it can't run it" from
// "this passed" or "this doesn't apply."

// `not_configured` — the spec doesn't require this check for this task
// type. Replaces most current N/A uses on a forward-looking basis.
export function isNotConfiguredResult(result: string): boolean {
    return /^not[_ -]?configured\b/i.test(result.trim());
}

// `human_pending` — only a human can run this check (OAuth, cross-browser,
// deployed-only smoke). Task cannot close `human_review` until resolved
// unless the human writes an explicit waiver in done.md.
export function isHumanPendingResult(result: string): boolean {
    return /^human[_ -]?pending\b/i.test(result.trim());
}

// `deferred_by_spec` — explicitly out of scope per the spec. Requires
// spec citation in the row's Notes column to be valid.
export function isDeferredBySpecResult(result: string): boolean {
    return /^deferred[_ -]?by[_ -]?spec\b/i.test(result.trim());
}

// `blocked` — check would have run but infrastructure was unavailable
// (CI down, network out). Distinct from `fail` (real defect) — triage
// is required before deciding pass/fail. Treated as a soft fail in
// validateHandoffAgainstSpec so the operator notices.
export function isBlockedResult(result: string): boolean {
    return /^blocked\b/i.test(result.trim());
}

// `fail – unrelated` — the check failed, but the failure is outside the
// task's Affected Files (pre-existing flake, unrelated test, environment
// issue). Codex is instructed to write this state when a required check
// fails for reasons it must not fix. Accepted in validateHandoffAgainstSpec
// ONLY when Notes is non-empty — the agent must name the failing test/file
// so the reviewer can assess. Unlike `blocked`, this is a deliberate "I ran
// it, it failed, it's not mine" declaration.
export function isUnrelatedFailResult(result: string): boolean {
    return /^fail\s*[–—-]\s*unrelated\b/i.test(result.trim());
}

// `pending` — verdict not yet recorded for the row. Validation result
// rows that are still in the template state or blank get this. Treated
// as "missing" by validateHandoffAgainstSpec.
//
// CRITICAL: `isPassResult` is prefix-based — `Pass / Fail / ...` would
// otherwise be parsed as a real Pass, silently approving untouched
// template rows. The `/\bPass\s*\/\s*Fail\b/i` check catches both the
// legacy template (`Pass / Fail / N/A`) and the 1b template (which
// adds more result names after `Pass / Fail / ...`). Codex P1 on the
// 1b inline change.
export function isPendingResult(result: string): boolean {
    const trimmed = result.trim();
    if (!trimmed) return true;
    if (/\bPass\s*\/\s*Fail\b/i.test(trimmed)) return true;
    return false;
}

// Classify the handoff's Validation Outcomes rows for the pre-flight gate.
//
// This gate no longer pairs each spec-required check to a handoff row by prose
// (the removed `canonicalizeValidationCheck` matching, source of the false
// "required check missing" blocks in #163 / #200 / add-xs-tier). Instead it
// makes two cheap, unambiguous assertions and leaves the judgment calls to
// Claude's Stage 1 code review (docs/decisions.md "Validation runs inside agent
// phases"):
//   1. Spec-side presence: spec.md actually declares required checks.
//   2. Per-row sanity over EVERY recorded outcome, keyed only off the literal
//      Result value (never spec matching): no unexplained Fail, no unfilled
//      placeholder row, blocked rows surfaced for triage, and a Fail – unrelated
//      row that cites a file THIS task changed is a regression (anti-laundering).
//
// Deliberately NOT enforced here anymore (moved to Stage 1 review): whether a
// *specific* required check is present, and whether a required check may be
// N/A / not_configured / deferred / human_pending. Those need spec↔handoff
// correspondence, which is exactly the prose matching that kept false-blocking.
function classifyValidationChecks(
    requiredChecks: string[] | null,
    latestResults: Map<string, ValidationOutcomeRow>,
    changedFiles: ReadonlySet<string>,
): ClassifiedBlocker[] {
    const format = (message: string): ClassifiedBlocker => ({ bucket: 'format', message });
    const regression = (message: string): ClassifiedBlocker => ({ bucket: 'regression', message });
    const blocked = (message: string): ClassifiedBlocker => ({ bucket: 'blocked', message });
    const issues: ClassifiedBlocker[] = [];

    // Spec-side presence blockers are ACCUMULATED, not early-returned: a
    // malformed Validation Required section must not suppress classification of
    // the recorded outcome rows (a plain Fail alongside a missing section is
    // still a regression — the per-row scan below always runs).
    if (requiredChecks === null) {
        issues.push(format('Validation Required section is missing from spec.md'));
    } else if (requiredChecks.length === 0) {
        issues.push(format(
            'Validation Required section in spec.md has no `[x]`-checked items — ' +
            'mark at least one required check `[x]`. The template ships with `[ ]` placeholders; ' +
            'the spec author marks the required checks before invoking canon. ' +
            'If no checks apply, use a single `[x] None — <reason>` entry to document the decision.',
        ));
    } else if (latestResults.size === 0) {
        issues.push(format(
            'spec.md lists required validation checks but handoff.md has no Validation Outcomes rows — ' +
            'record each check you ran (Check / Result / Notes).',
        ));
    }

    for (const row of latestResults.values()) {
        const label = row.check;
        const note = row.notes ? ` (${row.notes})` : '';

        // Unfilled template placeholder row — the agent left the "Pass / Fail /
        // ..." stub instead of recording a result.
        if (isPendingResult(row.result)) {
            issues.push(format(`Validation Outcomes row still in template placeholder state — fill it in or remove it: ${label}.`));
            continue;
        }
        // Pass and the deliberate non-failure states are accepted. Whether a
        // *required* check should have been skipped/deferred is Stage 1's call.
        if (
            isPassResult(row.result)
            || isNAResult(row.result)
            || isNotConfiguredResult(row.result)
            || isDeferredBySpecResult(row.result)
        ) {
            continue;
        }
        // `human_pending` is a soft state — the `human_review.done` gate
        // (via countHumanPendingChecks) enforces resolution before the task closes.
        if (isHumanPendingResult(row.result)) {
            continue;
        }
        // `blocked` means infrastructure was unavailable — surfaced for triage.
        if (isBlockedResult(row.result)) {
            issues.push(blocked(`Validation Outcomes row marked blocked: ${label}${note} — triage required (CI/network/infrastructure)`));
            continue;
        }
        // `Fail – unrelated` is accepted (Stage 1 assesses credibility), EXCEPT
        // when the cited file is one this task changed — a failure in your own
        // diff can't be laundered as unrelated. This keys off the changed-file
        // set, not spec matching, and fails safe: if the note can't be parsed
        // for a changed-file citation it is accepted and Stage 1 reviews it.
        if (isUnrelatedFailResult(row.result)) {
            if (changedFiles.size > 0) {
                const citedChangedFiles = extractCitedFilePaths(row.notes ?? '')
                    .filter(citedPath => matchAgainstChangedFiles(citedPath, changedFiles));
                if (citedChangedFiles.length > 0) {
                    issues.push(regression(
                        `Validation Outcomes row marked Fail – unrelated cites a file changed by this task: ${label}. ` +
                        `A failure in a file you modified is yours to fix; if genuinely unrelated, cite a file outside your diff. ` +
                        `(cited changed file${citedChangedFiles.length === 1 ? '' : 's'}: ${citedChangedFiles.join(', ')})`,
                    ));
                }
            }
            continue;
        }
        // Anything still here is a plain Fail or an unrecognized result — every
        // accepted/soft/blocked state above has already `continue`d, so this is
        // unconditionally an unexplained failure.
        issues.push(regression(`Validation Outcomes row did not pass: ${label} — ${row.result}${note}`));
    }

    return issues;
}

export function classifyPreflightBlockersFromData(data: PreflightClassificationData): ClassifiedBlocker[] {
    const format = (message: string): ClassifiedBlocker => ({ bucket: 'format', message });
    if (data.handoffMissing) return [format('handoff.md not found')];

    // classifyValidationChecks now inspects every recorded outcome row, so the
    // former separate "non-required plain Fail" sweep is folded into it — a
    // Fail is a Fail regardless of whether the spec named the check.
    const fromRows = classifyValidationChecks(data.requiredChecks, data.latestResults, data.changedFiles);

    return [
        ...data.acCoverageIssues.map(format),
        ...data.selfCheckIssues.map(format),
        ...data.changesTableIssues.map(format),
        ...data.bundleDiffIssues.map(format),
        ...fromRows,
    ];
}

export function classifyPreflightBlockers(
    taskId: string,
    changedFiles: ReadonlySet<string>,
    bundleDiffIssues: readonly string[] = [],
): ClassifiedBlocker[] {
    const handoffPath = path.join(taskDirFor(taskId), 'handoff.md');
    const specPath = path.join(taskDirFor(taskId), 'spec.md');
    try {
        const content = fs.readFileSync(handoffPath, 'utf8');
        const latestResults = computeLatestValidationResults(content);
        const requiredChecks = parseValidationRequiredChecks(specPath);
        const { malformed } = parseHandoffChangesRows(taskId);
        return classifyPreflightBlockersFromData({
            latestResults,
            requiredChecks,
            changedFiles,
            acCoverageIssues: checkAcCoveragePlaceholders(content),
            selfCheckIssues: checkSelfCheckEvidence(content),
            changesTableIssues: malformed.map(entry => `Changes table row '${entry.cell}': ${entry.reason}`),
            bundleDiffIssues: [...bundleDiffIssues],
            handoffMissing: false,
        });
    } catch {
        return classifyPreflightBlockersFromData({
            latestResults: new Map(),
            requiredChecks: null,
            changedFiles,
            acCoverageIssues: [],
            selfCheckIssues: [],
            changesTableIssues: [],
            bundleDiffIssues: [...bundleDiffIssues],
            handoffMissing: true,
        });
    }
}

export function validateHandoffAgainstSpec(
    specPath: string,
    handoffPath: string,
    latestResults?: Map<string, ValidationOutcomeRow>,
    changedFiles: ReadonlySet<string> = new Set<string>(),
): string[] {
    const requiredChecks = parseValidationRequiredChecks(specPath);

    let rowMap: Map<string, ValidationOutcomeRow>;
    if (latestResults) {
        rowMap = latestResults;
    } else {
        // Fallback for callers that don't yet pass cumulative results.
        // Reads the handoff and computes latest-per-check so that this
        // function is correct even when called standalone.
        try {
            const content = fs.readFileSync(handoffPath, 'utf8');
            rowMap = computeLatestValidationResults(content);
        } catch {
            rowMap = new Map<string, ValidationOutcomeRow>();
        }
    }
    return classifyValidationChecks(requiredChecks, rowMap, changedFiles).map(issue => issue.message);
}

// Count `human_pending` rows in a handoff's Validation Outcomes table (latest
// iteration's results, computed via the cumulative reader). Used by
// `checkPhaseGate` to gate `human_review.done` — a task closing the human
// gate with unresolved human_pending checks is closing on incomplete
// evidence (TokenAnxiety ui-002 pattern).
export function countHumanPendingChecks(handoffContent: string): { check: string; notes: string }[] {
    const latest = computeLatestValidationResults(handoffContent);
    const pending: { check: string; notes: string }[] = [];
    for (const row of latest.values()) {
        if (isHumanPendingResult(row.result)) pending.push({ check: row.check, notes: row.notes });
    }
    return pending;
}

// Detects an operator-written waiver for human_pending checks in done.md.
// Pattern: a line starting with "Acknowledged:" — case-insensitive, leading
// whitespace allowed. The human types this to explicitly defer follow-up.
export function hasHumanPendingWaiver(doneContent: string): boolean {
    return /^\s*acknowledged\s*:/im.test(doneContent);
}

function autoCommitAllowedSourceBypass(filePath: string): boolean {
    if (filePath.startsWith('tasks/')) return true;
    return (PIPELINE_TELEMETRY_FILES as readonly string[]).includes(filePath);
}

function toFileSet(files: ReadonlySet<string> | readonly string[]): ReadonlySet<string> {
    return files instanceof Set ? files : new Set(files);
}

export function findUncoveredTrackedChanges(
    statusOutput: string,
    handoffFiles: ReadonlySet<string> | readonly string[],
): string[] {
    const allowed = toFileSet(handoffFiles);
    return parsePorcelainEntries(statusOutput)
        .filter(entry => {
            const untrackedOnly = entry.indexStatus === '?' && entry.worktreeStatus === '?';
            if (untrackedOnly) return false;
            return entry.paths.some(filePath => !allowed.has(filePath) && !autoCommitAllowedSourceBypass(filePath));
        })
        .map(entry => entry.raw);
}

export function findStagedFilesOutsideHandoff(
    stagedNameOnlyOutput: string,
    handoffFiles: ReadonlySet<string> | readonly string[],
): string[] {
    const allowed = toFileSet(handoffFiles);
    return stagedNameOnlyOutput
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean)
        .map(decodePorcelainPath)
        .filter(filePath => !allowed.has(filePath));
}

const DONE_MD_TEMPLATE_SENTINELS = [
    '[TASK-ID]',
    'One paragraph, plain English. No code jargon.',
    '`<path>` — brief note',
];

const PR_BODY_TEMPLATE_SENTINELS = [
    '[pr-body-stub]',
    '[TASK-ID]',
];

// Generic template-detector for the most common task-artifact templates
// (spec.md, plan.md, spec-review.md, review.md). The `[TASK-ID]` sentinel
// identifies raw templates. A `null` content (file missing on disk) is
// also treated as "unfilled".
//
// Centralized here in validation.ts (rather than the duplicated copies
// previously in main.ts, code-review.ts, spec-review.ts, plan.ts) so that
// 1a-2's `checkPhaseGate` and existing post-Codex template guards share
// one definition.
//
// Matches the sentinel anywhere in the file, quoted examples included: prompt
// text or artifacts that describe the sentinel must paraphrase it, never
// reproduce it literally, or the gate reads the whole file as unfilled.
export function isTemplateUnfilled(content: string | null): boolean {
    if (content === null) return true;
    return content.includes('[TASK-ID]');
}

// Task creation substitutes the sentinels. Compare with the rendered plan
// scaffold as well, using the same override and managed-template resolution.
export function isPlanTemplateUnfilled(content: string | null, taskId: string, title = ''): boolean {
    return content === null || content.trim() === '' || isPristineTaskArtifact(content, 'plan.md', taskId, title);
}

export function isDoneMdTemplate(donePath: string): boolean {
    let content: string;
    try {
        content = fs.readFileSync(donePath, 'utf8');
    } catch {
        return true;
    }
    return DONE_MD_TEMPLATE_SENTINELS.some(s => content.includes(s));
}

export function isPrBodyTemplate(prBodyPath: string): boolean {
    let content: string;
    try {
        content = fs.readFileSync(prBodyPath, 'utf8');
    } catch {
        return true;
    }
    if (content.trim() === '') return true;
    return PR_BODY_TEMPLATE_SENTINELS.some(s => content.includes(s));
}

export function extractDoneMdFromStdout(stdout: string): string {
    const trimmed = stdout.trim();
    if (!trimmed) return '';
    if (!/^#\s+(QA Summary|Completion Summary)\b/m.test(trimmed)) return '';
    return trimmed + '\n';
}

// Match `- [x] **Approved**` and variants in a review/spec-review artifact.
//
// Review artifacts are cumulative: round 1 uses the top-level Stage 1 / Stage 2 /
// `## Final Verdict` structure; subsequent rounds append `## Round N — ...` h2
// sections each containing their own `### Verdict for this round` checkboxes.
// On multi-round reviews we must read only the *latest* round's verdict —
// otherwise a stale round-1 "Approved" can advance the pipeline even after a
// later round flipped to "Changes requested".
//
// Templates are inconsistent: `## Final Verdict` (round 1) uses bolded labels
// (`**Approved**`), but the `## Round N` re-review template uses unbolded
// labels (`- [x] Approved`). Accept both so evidence auto-advance works on
// both round-1 and round-N+ reviews.
export function extractCheckedVerdict(content: string): Verdict | null {
    const roundBodies = extractSectionBodies(content, /^## Round\b/);
    const scope = roundBodies.length > 0 ? roundBodies[roundBodies.length - 1] : content;
    // Order matters: check "Approved with nits" *before* plain "Approved" so the
    // shorter prefix doesn't shadow the longer phrase when bold markers are absent.
    if (/^- \[x\] (?:\*\*)?Approved with nits(?:\*\*)?(?:\s|$)/mi.test(scope)) return 'approved_with_nits';
    if (/^- \[x\] (?:\*\*)?Approved(?:\*\*)?(?:\s|$)/mi.test(scope)) return 'approved';
    if (/^- \[x\] (?:\*\*)?Changes requested(?:\*\*)?(?:\s|$)/mi.test(scope)) return 'changes_requested';
    if (/^- \[x\] (?:\*\*)?Needs re-review(?:\*\*)?(?:\s|$)/mi.test(scope)) return 'needs_re_review';
    if (/^- \[x\] (?:\*\*)?Spec gap(?:\*\*)?(?:\s|$)/mi.test(scope)) return 'spec_gap';
    return null;
}

// 1a-2 phase gate.
//
// Centralized invariant check called before `canon task phase <id> <phase> done`
// accepts the transition. Per BACKLOG §"Status counter consistency + artifact-
// invariant gate before phase advancement": each phase that produces an
// artifact requires that artifact to exist and be substantively filled
// (not the unfilled template). Each phase that has a verdict requires that
// verdict to be non-empty AND, when the verdict lives in the artifact,
// parseable from the artifact and consistent with what's being recorded
// in status.json.
//
// Replaces the scattered post-Codex template checks in phases/spec-review.ts,
// phases/code-review.ts, phases/plan.ts — those still fire today but the
// gate now also covers the manual `canon task phase` path so operators can't
// silently advance a phase whose artifact is template-only.

export type PhaseGateResult = { ok: true } | { ok: false; reason: string };

type PhaseGateConfig = {
    artifactName?: string;
    requiresVerdict?: boolean;
    verdictMustMatchArtifact?: boolean;
    // Phase-specific template detector. Defaults to isTemplateUnfilled.
    // qa.done.md uses a stricter multi-sentinel detector.
    customTemplateCheck?: (artifactPath: string) => boolean;
};

const PHASE_GATE_CONFIG: Record<Phase, PhaseGateConfig> = {
    spec: { artifactName: 'spec.md' },
    spec_review: { artifactName: 'spec-review.md', requiresVerdict: true, verdictMustMatchArtifact: true },
    plan: { artifactName: 'plan.md' },
    implement: { artifactName: 'handoff.md' },
    code_review: { artifactName: 'review.md', requiresVerdict: true, verdictMustMatchArtifact: true },
    qa: { artifactName: 'done.md', customTemplateCheck: isDoneMdTemplate },
    // human_review's gate logic lives in checkPhaseGate's switch below — it
    // can't be expressed by the standard artifact/verdict config because the
    // rule cross-references handoff.md (validation outcomes) + done.md
    // (waiver text).
    human_review: {},
};

function resolveTaskDirForValidation(taskId: string, taskDirOverride?: string): string {
    return taskDirOverride ? path.join(taskDirOverride, taskId) : taskDirFor(taskId);
}

export function checkPhaseGate(
    taskId: string,
    phase: Phase,
    verdict?: string,
    taskDirOverride?: string,
): PhaseGateResult {
    const config = PHASE_GATE_CONFIG[phase];
    const taskDir = resolveTaskDirForValidation(taskId, taskDirOverride);

    if (config.artifactName) {
        const artifactPath = path.join(taskDir, config.artifactName);
        let content: string;
        try {
            content = fs.readFileSync(artifactPath, 'utf8');
        } catch {
            return { ok: false, reason: `${config.artifactName} is missing for phase '${phase}'` };
        }

        const isTemplate = config.customTemplateCheck
            ? config.customTemplateCheck(artifactPath)
            : isTemplateUnfilled(content);
        const templateReason = `${config.artifactName} is still the unfilled template for phase '${phase}'`;
        if (isTemplate) {
            return { ok: false, reason: templateReason };
        }

        if (phase === 'qa') {
            const problem = followupsProblem(content);
            if (problem) {
                return {
                    ok: false,
                    reason: `${problem}. Fix done.md, then rerun \`canon task phase ${taskId} qa done\`.`,
                };
            }
        }

        if (phase === 'spec') {
            const issues = lintSpecManifest(content);
            if (issues.length > 0) return { ok: false, reason: `${formatManifestLintIssues(issues)}\nFix the \`### Affected Files\` table in spec.md, then rerun \`canon task phase ${taskId} spec done\`.` };
        }

        // Reroute evidence (spec_review + plan), shared with tryEvidenceAdvance via
        // checkRerouteEvidence so the two gates can never disagree. Only reroute-
        // capable phases read status; for them a missing/unreadable/malformed
        // status.json FAILS CLOSED — we cannot rule out a reroute, and falling back
        // to whole-file evidence would re-accept the stale first-pass artifact.
        let rerouteEv: RerouteEvidence = { reroute: false };
        if (phase === 'spec_review' || phase === 'plan') {
            let statusRaw: string;
            try { statusRaw = fs.readFileSync(path.join(taskDir, 'status.json'), 'utf8'); }
            catch { return { ok: false, reason: `cannot determine reroute state for '${phase}': status.json in ${taskDir} is missing or unreadable` }; }
            let st: RerouteStatusView & PolicyInput & { title?: unknown };
            try { st = JSON.parse(statusRaw) as typeof st; }
            catch { return { ok: false, reason: `cannot determine reroute state for '${phase}': status.json in ${taskDir} is unparseable` }; }
            // Preserve the gate for combined XS planning. An XS member of a
            // separate plan session is checked alongside the bundle at the plan stop.
            if (phase === 'plan' && !isPlanCombined(st) &&
                isPlanTemplateUnfilled(content, taskId, typeof st?.title === 'string' ? st.title : undefined)) {
                return { ok: false, reason: templateReason };
            }
            rerouteEv = checkRerouteEvidence(phase, content, st);
            if (rerouteEv.reroute && !rerouteEv.ok) {
                return { ok: false, reason: `${config.artifactName}: ${rerouteEv.reason}` };
            }
        }

        if (config.verdictMustMatchArtifact) {
            if (!verdict) {
                return { ok: false, reason: `phase '${phase}' requires a verdict argument; none provided` };
            }
            // On a reroute the verdict comes from the round's `## Amendment Review`
            // section (checkRerouteEvidence); otherwise from the whole file, which
            // already narrows code_review's `## Round N` re-reviews.
            const extracted = (rerouteEv.reroute && rerouteEv.ok) ? rerouteEv.verdict : extractCheckedVerdict(content);
            const scopeLabel = (rerouteEv.reroute && rerouteEv.ok)
                ? `${config.artifactName} reroute amendment-review section`
                : config.artifactName;
            if (!extracted) {
                return { ok: false, reason: `${scopeLabel} has no checked verdict checkbox` };
            }
            if (extracted !== verdict) {
                return { ok: false, reason: `verdict mismatch: status.json wants '${verdict}', ${scopeLabel} has '${extracted}'` };
            }
        }
    }

    if (config.requiresVerdict && !config.verdictMustMatchArtifact) {
        if (!verdict) {
            return { ok: false, reason: `phase '${phase}' requires a verdict argument; none provided` };
        }
    }

    // human_review.done: reject if any handoff validation row is human_pending
    // and the operator hasn't written an explicit waiver in done.md. Catches
    // the TokenAnxiety ui-002 pattern (task closed before the human ran OAuth
    // / cross-browser / deployed-only smoke checks).
    if (phase === 'human_review') {
        const handoffPath = path.join(taskDir, 'handoff.md');
        let handoffContent: string;
        try {
            handoffContent = fs.readFileSync(handoffPath, 'utf8');
        } catch {
            return { ok: false, reason: `closing human_review requires a handoff.md — none found in ${taskDir}` };
        }
        const pending = countHumanPendingChecks(handoffContent);
        if (pending.length === 0) return { ok: true };

        const donePath = path.join(taskDir, 'done.md');
        let doneContent = '';
        try { doneContent = fs.readFileSync(donePath, 'utf8'); } catch { /* missing — fall through */ }
        if (hasHumanPendingWaiver(doneContent)) return { ok: true };

        const list = pending.map(p => `    - ${p.check}${p.notes ? ` (${p.notes})` : ''}`).join('\n');
        return {
            ok: false,
            reason:
                `human_review cannot close with ${pending.length} unresolved human_pending check${pending.length === 1 ? '' : 's'}:\n${list}\n` +
                `  Resolve: either run the check and update its row in handoff.md to Pass/Fail, ` +
                `or add an explicit waiver to done.md (a line beginning with "Acknowledged: ...") ` +
                `documenting the deferral and rationale.`,
        };
    }

    return { ok: true };
}

export function parseHandoffFiles(taskId: string): string[] {
    return parseHandoffChangesRows(taskId).files;
}

/**
 * Parses the handoff's baseline `## Changes` and per-iteration `### Changes`
 * tables. Returns both the accepted paths and any rows whose first-column cell
 * failed strict path validation (so callers can surface actionable errors
 * instead of silently dropping the row).
 *
 * These two exact headings are deliberately the ONLY coverage surfaces.
 * Accepting shape-matched tables anywhere (e.g. anything with a `File` first
 * column) was tried and rejected: it turns informational file lists into
 * load-bearing coverage claims, so a "files reviewed, unchanged" table starts
 * failing the handoff→diff direction. Instead, rows parked under an
 * unrecognized heading are caught by `collectUnscannedTableHits` and named in
 * the rejection message so the implementer moves them in one round — GP task
 * multi-wall-ux-cleanup (2026-07-06) looped to an auto-block with zero
 * reviewer rounds because the old rejection never said which headings are
 * scanned.
 *
 * "Malformed" covers the failure classes that bit the GP starter-preview
 * bundle in 1.2.0. Comma-separated rows like `` `a.ts`, `b.ts` `` are now
 * parsed in full, removing the first-path-only behavior that silently dropped
 * siblings. The remaining malformed classes include:
 *
 *   - prose-with-embedded-paths like `` `sitemap.xml` regenerated `` (the bare
 *     filename got extracted instead of the real `public/sitemap.xml` path).
 *   - wildcards like `src/content/examples/*.md` (extracted verbatim, then
 *     failed the existence check because no file is literally named `*.md`).
 *   - left-in template placeholders like `` `<path>` ``.
 *
 * Rejecting these loudly at parse time is what the strict 1.2.0 preflight
 * was supposed to do — it just rejected too late in the wrong place.
 */
export function parseHandoffChangesRows(taskId: string): {
    files: string[];
    malformed: Array<{ cell: string; reason: string }>;
} {
    const handoffPath = path.join(taskDirFor(taskId), 'handoff.md');
    let content: string;
    try {
        content = fs.readFileSync(handoffPath, 'utf8');
    } catch {
        return { files: [], malformed: [] };
    }
    const files = new Set<string>();
    const malformed: Array<{ cell: string; reason: string }> = [];
    const tables = [
        parseTable(content, 'Changes'),
        ...extractSectionBodies(content, /^## Iteration\b/).map(body => parseTableH3(body, 'Changes')),
    ];
    for (const rows of tables) {
        for (const row of rows) {
            const firstColumn = Object.values(row)[0] ?? '';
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

export function parseAffectedFilesFromSpec(taskId: string): {
    files: string[];
    malformed: Array<{ cell: string; reason: string }>;
} {
    const specPath = path.join(taskDirFor(taskId), 'spec.md');
    let content: string;
    try {
        content = fs.readFileSync(specPath, 'utf8');
    } catch {
        return { files: [], malformed: [] };
    }
    return parseAffectedFilesFromMarkdown(content);
}

function parseAffectedFilesFromMarkdown(content: string): {
    files: string[];
    malformed: Array<{ cell: string; reason: string }>;
} {
    // Walk both `## Design` and `## Amendment` / `## Amendment Round N` H2 bodies.
    // Reroute amendments are a first-class spec surface where Codex declares
    // newly-touched files; the base-drift gate must honor them or operators have
    // to duplicate rows into the main Design table. The `\b` word boundary matches
    // both bare `## Amendment` (round 1) and `## Amendment Round N` (round 2+) and
    // rejects `## Amendments` etc. Mirrors the reroute heading gate's matching
    // strategy at L184.
    const scan = scanSpecManifest(content);
    const sections = [...scan.sections.filter(s => s.kind === 'design'), ...scan.sections.filter(s => s.kind === 'amendment')];
    const files = new Set<string>();
    const malformed: Array<{ cell: string; reason: string }> = [];
    for (const section of sections) {
        const rows = (section.affectedFiles[0]?.blocks ?? []).flatMap(block => block.rows);
        for (const { cells } of rows) {
            // Read by position: header-keyed records lose this cell when column names repeat.
            const firstColumn = cells[0] ?? '';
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

export type HandoffPathCellResult = {
    paths: string[];
    malformed: Array<{ token: string; reason: string }>;
};

type PathToken = { label: string; end: number };

function matchPathTokenAt(value: string, start: number): PathToken | null {
    if (value[start] === '`') {
        const close = value.indexOf('`', start + 1);
        if (close === -1) return null;
        return { label: value.slice(start + 1, close), end: close + 1 };
    }

    if (value[start] !== '[') return null;
    const labelClose = value.indexOf(']', start + 1);
    if (labelClose === -1 || value[labelClose + 1] !== '(') return null;

    const end = matchLinkTail(value, labelClose + 2);
    if (end === null) return null;
    return { label: value.slice(start + 1, labelClose), end };
}

/**
 * Parses the parenthesized tail of an inline markdown link, starting just
 * after its opening `(`: a destination — bare (balanced parens, no
 * whitespace) or angle-bracket-wrapped (parens need not balance) — then an
 * optional whitespace-separated title in any of CommonMark's three delimiter
 * styles (`"…"`, `'…'`, balanced `(…)`), then the closing `)`. Backslash
 * escapes are honored throughout. Returns the index just past the closing
 * `)`, or null when the tail is not a valid link tail.
 *
 * This is CommonMark's complete inline-link tail grammar, implemented after
 * three successive Codex P2s on PR #205 (escaped parens, angle destinations,
 * titles) showed that any partial scan leaves a `)` shape that truncates the
 * token in list context. The grammar is closed — destination + optional
 * title is everything `(…)` can contain — so there is no fourth case.
 * Empty destinations (`()`, `(<>)`) are rejected: a template-substitution
 * bug that strips a URL should surface loudly (see the shape check note in
 * `parseHandoffPathCell`).
 */
function matchLinkTail(value: string, tailStart: number): number | null {
    let cursor = tailStart;

    if (value[cursor] === '<') {
        cursor += 1;
        const destStart = cursor;
        let closed = false;
        while (cursor < value.length) {
            if (value[cursor] === '\\') {
                cursor += 2;
            } else if (value[cursor] === '>') {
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
            if (ch === '\\') {
                cursor += 2;
            } else if (ch === '(') {
                depth += 1;
                cursor += 1;
            } else if (ch === ')' && depth > 0) {
                depth -= 1;
                cursor += 1;
            } else if (ch === ')' || ((ch === ' ' || ch === '\t') && depth === 0)) {
                break;
            } else {
                cursor += 1;
            }
        }
        if (depth !== 0 || cursor === destStart) return null;
    }

    let sawWhitespace = false;
    while (value[cursor] === ' ' || value[cursor] === '\t') {
        cursor += 1;
        sawWhitespace = true;
    }
    if (value[cursor] === ')') return cursor + 1;

    // A title must be whitespace-separated from the destination.
    if (!sawWhitespace) return null;
    const open = value[cursor];
    if (open !== '"' && open !== "'" && open !== '(') return null;
    cursor += 1;
    if (open === '(') {
        let depth = 1;
        while (cursor < value.length && depth > 0) {
            if (value[cursor] === '\\') {
                cursor += 2;
            } else if (value[cursor] === '(') {
                depth += 1;
                cursor += 1;
            } else if (value[cursor] === ')') {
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
            if (value[cursor] === '\\') {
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
    while (value[cursor] === ' ' || value[cursor] === '\t') cursor += 1;
    if (value[cursor] !== ')') return null;
    return cursor + 1;
}

function findPathToken(value: string): { token: PathToken; start: number } | null {
    for (let start = 0; start < value.length; start += 1) {
        const token = matchPathTokenAt(value, start);
        if (token) return { token, start };
    }
    return null;
}

/**
 * Strictly parses a single handoff Changes table cell as one or more backtick
 * or markdown-link path tokens separated by commas, with an optional non-path
 * annotation after the last token. Structural violations produce one
 * malformed entry and no paths; per-path validation runs independently, so a
 * valid token and a wildcard/placeholder/absolute/traversal sibling can be
 * returned together.
 *
 * The lax pre-1.3.0 form returned only the first match. Parsing the complete
 * comma-joined list removes that silent-drop failure mode while retaining
 * strict rejection of prose-embedded paths and validation of every extracted
 * path.
 */
export function parseHandoffPathCell(cell: string): HandoffPathCellResult {
    const trimmed = cell.trim();
    const structuralFailure = (reason: string): HandoffPathCellResult => ({
        paths: [],
        malformed: [{ token: trimmed, reason }],
    });
    if (!trimmed) return structuralFailure('empty cell');

    const first = matchPathTokenAt(trimmed, 0);
    if (!first) {
        const embedded = findPathToken(trimmed);
        if (embedded?.token && trimmed[embedded.start] === '`') {
            return structuralFailure(
                `backticked path must be at the start of the cell, optionally followed by an annotation — got: ${snippet(trimmed)}`,
            );
        }
        if (embedded?.token) {
            return structuralFailure(
                `markdown link must be at the start of the cell — got: ${snippet(trimmed)}`,
            );
        }
        return structuralFailure(
            `no recognized path — first column must be \`backtick-path\` or [markdown-link](url): ${snippet(trimmed)}`,
        );
    }

    const tokens = [first];
    let position = first.end;
    for (;;) {
        const separator = /^\s*,\s*/.exec(trimmed.slice(position));
        if (!separator) break;
        const nextStart = position + separator[0].length;
        const next = matchPathTokenAt(trimmed, nextStart);
        if (!next) {
            return structuralFailure(
                `comma must be followed by another path token — got: ${snippet(trimmed)}`,
            );
        }
        tokens.push(next);
        position = next.end;
    }

    const remainder = trimmed.slice(position);
    const extra = findPathToken(remainder);
    if (extra) {
        if (remainder.trimStart().startsWith('`') || remainder.trimStart().startsWith('[')) {
            return structuralFailure(
                `path tokens must be comma-separated — got: ${snippet(trimmed)}`,
            );
        }
        return structuralFailure(
            `extra path token found — extra paths must be comma-joined, not left as prose or trailing annotation: ${snippet(trimmed)}`,
        );
    }
    if (remainder && !/^\s/.test(remainder)) {
        return structuralFailure(
            `trailing annotation must be separated from the last path token by whitespace — got: ${snippet(trimmed)}`,
        );
    }

    const paths: string[] = [];
    const malformed: Array<{ token: string; reason: string }> = [];
    for (const token of tokens) {
        const extracted = token.label.trim();
        const result = validateExtractedPath(extracted);
        if (result.kind === 'ok') {
            paths.push(result.path);
        } else {
            malformed.push({ token: extracted, reason: result.reason });
        }
    }
    return { paths, malformed };
}

function snippet(value: string): string {
    return value.length > 80 ? `${value.slice(0, 77)}...` : value;
}

type SinglePathValidation =
    | { kind: 'ok'; path: string }
    | { kind: 'malformed'; reason: string };

function validateExtractedPath(extracted: string): SinglePathValidation {
    if (!extracted) return { kind: 'malformed', reason: 'empty path inside backticks/link' };
    // Only `*` and `?` are rejected as wildcards — both are invalid characters
    // in real filenames on every supported platform, so their presence is
    // unambiguously a glob. Square brackets ARE valid in filenames (e.g.
    // `src/foo[beta].ts`) so we don't flag those even though they're shell-glob
    // character classes in principle.
    if (/[*?]/.test(extracted)) {
        return {
            kind: 'malformed',
            reason: `wildcard not allowed in '${extracted}' — list each file explicitly so the diff→handoff check can match`,
        };
    }
    if (extracted.includes('<') || extracted.includes('>')) {
        return {
            kind: 'malformed',
            reason: `template placeholder left unfilled in '${extracted}' — replace with a real file path`,
        };
    }
    // Absolute paths and `..`-traversals can never be valid repo-relative
    // entries — handoff paths must resolve under the worktree. More importantly:
    // `git check-ignore --stdin` exits 128 (no partial stdout) the moment ONE
    // input resolves outside the cwd, which would poison the entire batched
    // gitignored-filter call and silently fail back to "treat nothing as
    // gitignored" for the legitimate entries in the same handoff. Reject these
    // at the parse boundary so downstream batches stay clean.
    if (/^([a-zA-Z]:)?[\\/]/.test(extracted)) {
        return {
            kind: 'malformed',
            reason: `absolute path '${extracted}' not allowed — handoff paths must be repo-relative`,
        };
    }
    if (extracted.split(/[\\/]/).includes('..')) {
        return {
            kind: 'malformed',
            reason: `parent-directory traversal in '${extracted}' not allowed — handoff paths must be repo-relative`,
        };
    }
    return { kind: 'ok', path: extracted };
}

// Pipeline telemetry files are written by Claude QA (`done.md`) and the
// orchestrator itself (`pipeline-invocations.md`), not by Codex. After a reroute,
// prior-cycle telemetry edits can remain in the cumulative branch diff and
// otherwise trigger false diff→handoff failures on the next implement pass.
// PR #107 surfaced the bug: Codex's round-2 handoff ended up mirroring QA's
// telemetry writes just to satisfy this pre-flight. Exempt telemetry here so
// the handoff stays scoped to current-cycle Codex work; the handoff→diff check
// below still rejects telemetry paths if Codex claims them in the handoff.
const HANDOFF_DIFF_EXEMPT_PATHS: ReadonlySet<string> = new Set<string>(PIPELINE_TELEMETRY_FILES);

// Pipeline-owned task artifacts (anything under `tasks/<active-id>/`) never need
// to appear in the handoff Changes table — they describe the implementation,
// they are not part of it. Pre-existing canon-on-canon flows hide this because
// the orchestrator commits task artifacts to the base branch before code_review
// runs, so they don't appear in `git diff base...HEAD`. Adopters that commit
// task artifacts to the task branch (TokenAnxiety's pattern, surfaced via
// canon-ai issue #41) hit a preflight loop where Codex iterating to address
// nonexistent findings just appends more iteration sections to handoff/notes,
// triggering the same rejection again.
export function isPipelineOwnedTaskArtifact(filePath: string, taskIds: readonly string[]): boolean {
    return taskIds.some(id => filePath === `tasks/${id}` || filePath.startsWith(`tasks/${id}/`));
}

export function isChangeGateIgnoredPath(filePath: string, taskIds: readonly string[]): boolean {
    return isPipelineOwnedTaskArtifact(filePath, taskIds) || HANDOFF_DIFF_EXEMPT_PATHS.has(filePath);
}

export type ChangeGateTask = { taskId: string; affected: readonly string[] };

export function evaluateImplementChangeGate(
    pass: 'first' | 'reroute',
    gated: readonly ChangeGateTask[],
    changed: readonly string[],
    taskIds: readonly string[],
): { blocked: boolean; unchangedTaskIds: string[]; otherChanged: string[] } {
    const relevant = changed.filter(file => !isChangeGateIgnoredPath(file, taskIds));
    const matchedPaths = new Set<string>();
    const unchangedTaskIds: string[] = [];
    for (const task of gated) {
        const matches = relevant.filter(file => task.affected.some(entry =>
            entry.endsWith('/') ? entry === './' || file.startsWith(entry) : file === entry));
        if (matches.length === 0) unchangedTaskIds.push(task.taskId);
        for (const file of matches) matchedPaths.add(file);
    }
    const blocked = unchangedTaskIds.length > 0 &&
        (pass === 'first' || unchangedTaskIds.length === gated.length);
    return { blocked, unchangedTaskIds, otherChanged: relevant.filter(file => !matchedPaths.has(file)) };
}

export type HandoffDiffInputs = {
    diffFiles: readonly string[];
    renamePairs?: readonly (readonly [string, string])[];
    handoffFilesByTask: ReadonlyMap<string, readonly string[]>;
    /**
     * Handoff paths that are gitignored in the active worktree (e.g. build-
     * generated artifacts like `public/sitemap.xml` regenerated by a tracked
     * script). These are exempt from the handoff→diff check because they
     * cannot legitimately appear in the diff — the script that generates
     * them is the real change. Callers compute this via `filterGitIgnoredPaths`.
     */
    gitIgnoredHandoffFiles?: ReadonlySet<string>;
    /**
     * Paths that appear as valid rows in handoff tables the coverage parser
     * does NOT scan (first column header other than `File`), mapped to a
     * description of where each row was found. Used to turn a bare "not in
     * any bundle handoff" rejection into an actionable near-miss message.
     * Callers compute this via `collectUnscannedTableHits`.
     */
    unscannedTableHits?: ReadonlyMap<string, readonly string[]>;
};

/**
 * Human-readable enumeration of every surface the diff→handoff coverage
 * parser reads. Appended to rejections so the implementer knows exactly where
 * coverage rows must live instead of guessing heading names (the guessing is
 * what looped GP task multi-wall-ux-cleanup into an auto-block).
 */
export const HANDOFF_COVERAGE_SURFACES =
    "the baseline '## Changes' table and '### Changes' tables inside '## Iteration' sections";

/**
 * Scans a handoff for valid path rows in ANY table, recognized or not.
 * Returns path → list of "under <heading> (first column header '<header>')"
 * descriptions. Rows in the recognized Changes tables show up here too, but
 * that's harmless: callers only consult this map for files that are MISSING
 * coverage, and a valid row in a recognized table means the file is covered
 * and never looked up.
 */
export function collectUnscannedTableHits(handoffContent: string): Map<string, string[]> {
    const hits = new Map<string, string[]>();
    for (const table of scanAllTables(handoffContent)) {
        const firstHeader = (table.headerCells[0] ?? '').trim();
        for (const row of table.rows) {
            const firstColumn = Object.values(row)[0] ?? '';
            const parsed = parseHandoffPathCell(firstColumn);
            for (const filePath of parsed.paths) {
                const where = `'${table.heading ?? '(no heading)'}' (first column header '${firstHeader}')`;
                const existing = hits.get(filePath) ?? [];
                if (!existing.includes(where)) existing.push(where);
                hits.set(filePath, existing);
            }
        }
    }
    return hits;
}

export function verifyHandoffAgainstDiffFromData(
    taskIds: string[],
    inputs: HandoffDiffInputs,
): string[] {
    const renamePairs = inputs.renamePairs ?? [];
    const gitIgnored = inputs.gitIgnoredHandoffFiles ?? new Set<string>();
    const coveredPaths = new Set<string>(inputs.diffFiles);
    for (const [oldPath, newPath] of renamePairs) {
        coveredPaths.add(oldPath);
        coveredPaths.add(newPath);
    }

    const handoffFilesByTask = new Map<string, readonly string[]>();
    const bundleHandoffFiles = new Set<string>();
    for (const taskId of taskIds) {
        const files = inputs.handoffFilesByTask.get(taskId) ?? [];
        handoffFilesByTask.set(taskId, files);
        for (const filePath of files) bundleHandoffFiles.add(filePath);
    }

    const issues: string[] = [];
    for (const taskId of taskIds) {
        const files = handoffFilesByTask.get(taskId) ?? [];
        for (const filePath of files) {
            if (gitIgnored.has(filePath)) continue;
            // A task's own listed artifact needs no committed change: the
            // pipeline rewrites these, often with content identical to the base.
            if (isPipelineOwnedTaskArtifact(filePath, [taskId])) continue;
            if (!coveredPaths.has(filePath)) {
                issues.push(`[${taskId}] handoff→diff: ${filePath} listed in handoff but not in diff — it has no committed change against the task base. If it was untouched or rewritten with identical content, drop the row`);
            }
        }
    }

    // Near-miss context: the row exists, but in a table this check never
    // reads. Naming the table is the difference between "add the row" (wrong
    // — Codex verifies the row exists, re-closes, and loops) and "move the
    // row" (right).
    const nearMiss = (filePath: string): string => {
        const found = inputs.unscannedTableHits?.get(filePath) ?? [];
        return found.length > 0
            ? ` — a row for it exists under ${found.join(' and ')}, which this check does not scan`
            : '';
    };

    let missingCoverage = false;
    for (const filePath of inputs.diffFiles) {
        if (HANDOFF_DIFF_EXEMPT_PATHS.has(filePath)) continue;
        if (isPipelineOwnedTaskArtifact(filePath, taskIds)) continue;
        if (bundleHandoffFiles.has(filePath)) continue;
        missingCoverage = true;
        issues.push(`diff→handoff: ${filePath} in diff but not in any bundle handoff${nearMiss(filePath)}`);
    }

    for (const [oldPath, newPath] of renamePairs) {
        if (HANDOFF_DIFF_EXEMPT_PATHS.has(oldPath) && HANDOFF_DIFF_EXEMPT_PATHS.has(newPath)) continue;
        // Either side being a pipeline-owned task artifact is enough — pipeline
        // artifacts move within/between task dirs all the time (e.g., archive
        // moves) and never belong in a handoff Changes table.
        if (isPipelineOwnedTaskArtifact(oldPath, taskIds) || isPipelineOwnedTaskArtifact(newPath, taskIds)) continue;
        if (bundleHandoffFiles.has(oldPath) || bundleHandoffFiles.has(newPath)) continue;
        missingCoverage = true;
        issues.push(`diff→handoff: rename ${oldPath} → ${newPath} — neither path in any bundle handoff${nearMiss(newPath) || nearMiss(oldPath)}`);
    }

    if (missingCoverage) {
        issues.push(
            `diff→handoff: coverage rows are read only from ${HANDOFF_COVERAGE_SURFACES} — ` +
            `rows under any other heading or column layout are invisible to this check.`,
        );
    }

    return issues;
}

export type AffectedFilesAllowlist = { paths: ReadonlySet<string>; prefixes: readonly string[] };

export function buildAffectedFilesAllowlist(
    taskIds: readonly string[],
    options: { admittedDocs: readonly string[] },
): AffectedFilesAllowlist {
    const paths = new Set<string>(PIPELINE_TELEMETRY_FILES);
    const prefixes: string[] = [];
    for (const taskId of taskIds) {
        const parsed = parseAffectedFilesFromSpec(taskId);
        for (const filePath of parsed.files) {
            if (filePath.endsWith('/')) prefixes.push(filePath);
            else paths.add(filePath);
        }
        for (const malformed of parsed.malformed) {
            warn(`${taskId} spec.md Affected Files row malformed: ${malformed.reason}`);
        }
    }
    for (const doc of options.admittedDocs) paths.add(doc);
    return { paths, prefixes };
}

export function buildAdmittedAllowlist(taskIds: readonly string[], configRoot: string): AffectedFilesAllowlist {
    const sets = resolveDocsFreshness(requireDocsFreshnessConfig(configRoot), null);
    return buildAffectedFilesAllowlist(taskIds, { admittedDocs: sets.admitted });
}

export function verifyBaseDriftFromData(
    diffFiles: readonly string[],
    allowedPaths: ReadonlySet<string>,
    taskIds: readonly string[],
    allowedPrefixes: readonly string[] = [],
): string[] {
    const drift: string[] = [];
    for (const filePath of diffFiles) {
        if (allowedPaths.has(filePath)) continue;
        if (allowedPrefixes.some(prefix => filePath.startsWith(prefix))) continue;
        if (taskIds.some(taskId => filePath === `tasks/${taskId}` || filePath.startsWith(`tasks/${taskId}/`))) continue;
        drift.push(filePath);
    }
    return drift;
}

export function classifyBaseDriftFilesFromData(
    driftFiles: readonly string[],
    taskChangedFiles: ReadonlySet<string>,
): { baseAdvanced: string[]; taskChangedOutOfScope: string[] } {
    const baseAdvanced: string[] = [];
    const taskChangedOutOfScope: string[] = [];
    for (const filePath of driftFiles) {
        if (taskChangedFiles.has(filePath)) taskChangedOutOfScope.push(filePath);
        else baseAdvanced.push(filePath);
    }
    return { baseAdvanced, taskChangedOutOfScope };
}

export function buildBaseDriftAbortMessage(
    baseBranch: string,
    classification: { conflicts: readonly string[]; taskChangedOutOfScope: readonly string[] },
    hasConflict = classification.conflicts.length > 0,
): string {
    const sections = [hasConflict
        ? `--pr aborted: the task branch conflicts with origin/${baseBranch}.`
        : '--pr aborted: base-drift detected.'];
    if (hasConflict) sections.push(
        `Merging origin/${baseBranch} into this branch would conflict in:\n` +
        (classification.conflicts.length > 0
            ? classification.conflicts.map(file => `  ${file}`).join('\n')
            : '  (git did not report paths)') + '\n' +
        `Merge or rebase the base branch into the task branch, then rerun:\n` +
        `  git fetch origin ${baseBranch} && git rebase origin/${baseBranch}\n` +
        `  (or: git merge origin/${baseBranch})`
    );
    if (classification.taskChangedOutOfScope.length > 0) sections.push(
        `These task-changed files are not in the spec's Affected Files:\n` +
        classification.taskChangedOutOfScope.map(file => `  ${file}`).join('\n') + '\n' +
        `The allowlist covers task artifacts, pipeline telemetry (PIPELINE_TELEMETRY_FILES), ` +
        `and spec Affected Files entries, including directory entries.\n` +
        `Add legitimate paths to the spec's '### Affected Files' table ` +
        `(both sides of a rename), then rerun. If a sibling pipeline or stray task-branch ` +
        `commit introduced a file, remove it with:\n` +
        `  git checkout origin/${baseBranch} -- <path> && git commit -m 'revert drift on <path>'\n` +
        `  or: git revert <sha>`
    );
    if (hasConflict) sections.push(`A conflict will still block --ship's merge until it is resolved.`);
    sections.push(`Bypass with --force if you've verified the drift is intentional.`);
    return sections.join('\n\n');
}

export function parseDiffNameStatus(stdout: string): { diffFiles: string[]; renamePairs: Array<[string, string]> } {
    const diffFiles: string[] = [];
    const renamePairs: Array<[string, string]> = [];
    for (const line of stdout.split('\n')) {
        if (!line.trim()) continue;
        const parts = line.split('\t');
        const status = parts[0];
        if ((status.startsWith('R') || status.startsWith('C')) && parts.length >= 3) {
            renamePairs.push([parts[1], parts[2]]);
        } else if (parts.length >= 2) {
            diffFiles.push(parts[1]);
        }
    }
    return { diffFiles, renamePairs };
}

export function verifyHandoffAgainstDiff(taskIds: string[], baseRef: string): string[] {
    const cwd = getActiveCwd(taskIds);
    const diffResult = gitSafeAtRaw(cwd, 'diff', `${baseRef}...HEAD`, '--name-status', '-M');
    if (!diffResult.ok) {
        return [`git diff failed: ${diffResult.stderr || 'unknown error'}`];
    }
    const { diffFiles, renamePairs } = parseDiffNameStatus(diffResult.stdout);
    const handoffFilesByTask = new Map<string, readonly string[]>(
        taskIds.map(taskId => [taskId, parseHandoffFiles(taskId)]),
    );
    const allHandoffPaths = [...new Set([...handoffFilesByTask.values()].flat())];
    const gitIgnoredHandoffFiles = filterGitIgnoredPaths(allHandoffPaths, cwd);
    const unscannedTableHits = new Map<string, string[]>();
    for (const taskId of taskIds) {
        let content: string;
        try {
            content = fs.readFileSync(path.join(taskDirFor(taskId), 'handoff.md'), 'utf8');
        } catch {
            continue;
        }
        for (const [filePath, found] of collectUnscannedTableHits(content)) {
            const existing = unscannedTableHits.get(filePath) ?? [];
            for (const where of found) {
                if (!existing.includes(where)) existing.push(where);
            }
            unscannedTableHits.set(filePath, existing);
        }
    }
    return verifyHandoffAgainstDiffFromData(taskIds, {
        diffFiles,
        renamePairs,
        handoffFilesByTask,
        gitIgnoredHandoffFiles,
        unscannedTableHits,
    });
}

export function verifyBaseDrift(
    taskIds: string[],
    baseBranch: string,
    cwd: string,
): { drift: string[]; fetchFailed: boolean; diffFailed: boolean; diffError?: string; conflict?: MergeConflictProbe } {
    const docSets = resolveDocsFreshness(requireDocsFreshnessConfig(cwd), null);
    const fetchResult = gitSafeAt(cwd, 'fetch', 'origin', baseBranch);
    if (!fetchResult.ok) {
        warn(
            `Could not fetch origin/${baseBranch} (${fetchResult.stderr.trim() || 'unknown'}). ` +
            `Skipping base-drift check — re-run --pr when network access is restored if you want this verified.`,
        );
        return { drift: [], fetchFailed: true, diffFailed: false };
    }

    const driftResult = getTreeDriftFiles(`origin/${baseBranch}`, cwd);
    if (!driftResult.ok) {
        return { drift: [], fetchFailed: false, diffFailed: true, diffError: driftResult.stderr };
    }

    let admitManagedDocs = false;
    for (const taskId of taskIds) {
        try {
            if (readStatus(taskId).phases.qa?.status === 'done') {
                admitManagedDocs = true;
            }
        } catch {
            // An unreadable status does not widen the allowlist.
        }
    }
    const allowlist = buildAffectedFilesAllowlist(taskIds, { admittedDocs: admitManagedDocs ? docSets.admitted : [] });

    return {
        drift: verifyBaseDriftFromData(driftResult.files, allowlist.paths, taskIds, allowlist.prefixes),
        fetchFailed: false,
        diffFailed: false,
        conflict: probeMergeConflicts('HEAD', `origin/${baseBranch}`, cwd),
    };
}

export function verifyBaseDivergenceFromData(
    commits: readonly { sha: string; subject: string }[],
    baseBranch: string,
): string {
    if (commits.length === 0) return '';
    const noun = commits.length === 1 ? 'commit' : 'commits';
    return [
        `Base divergence detected: ${commits.length} colliding ${noun} on ${baseBranch} not yet on origin/${baseBranch}; they will collide when ${baseBranch} is pulled:`,
        ...commits.map(commit => `  ${commit.sha.slice(0, 7)}  ${commit.subject}`),
        `Fix: git push origin ${shellQuoteArg(baseBranch)}`,
        'Override: rerun with --allow-divergent-base to skip this commit-divergence check only.',
    ].join('\n');
}

export function buildMissingRemoteBaseBlock(
    baseBranch: string,
    entries: { sha: string; subject: string; verdict: SafeToPushVerdict }[],
    modePrefix: string,
): string {
    return [
        `${modePrefix} aborted: origin has no ${baseBranch} branch, and local ${baseBranch} has commits that are on no origin branch:`,
        ...entries.map(entry => `  ${entry.sha.slice(0, 7)}  ${entry.subject}  ` +
            (entry.verdict.safe ? '[canon-safe]' : `[not canon-safe: ${entry.verdict.reason}]`)),
        `Fix: push ${baseBranch} yourself (git push origin ${shellQuoteArg(baseBranch)}), then re-run.`,
        `--allow-divergent-base does not apply: the PR has no origin/${baseBranch} to target.`,
    ].join('\n');
}

export type BaseDivergenceResult = {
    commits: { sha: string; subject: string }[]; ok: boolean; stderr: string; fetchFailed: boolean;
};
export type MissingRemoteBaseDivergence = BaseDivergenceResult & { remoteMissing: true; tipSha: string };

export function verifyBaseDivergence(
    baseBranch: string,
    cwd: string,
    options: { classifyMissingRemote?: boolean } = {},
): BaseDivergenceResult | MissingRemoteBaseDivergence {
    // Explicit refspec: a configured fetch refspec that skips the base would
    // update only FETCH_HEAD and leave a stale origin/<base> to range against.
    const fetchResult = gitSafeAt(cwd, 'fetch', 'origin', `+refs/heads/${baseBranch}:refs/remotes/origin/${baseBranch}`);
    if (!fetchResult.ok) {
        if (!fs.existsSync(cwd)) {
            return { commits: [], ok: false, stderr: fetchResult.stderr, fetchFailed: false };
        }
        if (options.classifyMissingRemote && probeOriginBranch(baseBranch, cwd).kind === 'missing') {
            const local = getLocalOnlyBaseCommits(baseBranch, cwd);
            if (local.ok) {
                return { commits: local.commits, ok: true, stderr: '', fetchFailed: false, remoteMissing: true, tipSha: local.tipSha };
            }
            if (!local.pruneFailed) return { commits: [], ok: false, stderr: local.stderr, fetchFailed: false };
            fetchResult.stderr = local.stderr;
        }
        warn(
            `Could not fetch origin/${baseBranch} (${fetchResult.stderr.trim() || 'unknown'}). ` +
            `Skipping base-divergence check — re-run when network access is restored if you want this verified.`,
        );
        return { commits: [], ok: true, stderr: '', fetchFailed: true };
    }

    const result = getUnpushedBaseCommits(baseBranch, cwd);
    if (!result.ok) {
        return { commits: result.commits, ok: false, stderr: result.stderr, fetchFailed: false };
    }
    return { commits: result.commits, ok: true, stderr: '', fetchFailed: false };
}

export type SharedDocClass = 'managed' | 'telemetry';

export type SharedDocClassification =
    | { verdict: 'clean' }
    | { verdict: 'preserve'; suffix: string }
    | { verdict: 'abort'; reason: string };

export type SharedDocModeState = 'changed' | 'unchanged' | 'unknown';

export function classifySharedDocDirtFromData(
    docClass: SharedDocClass,
    porcelainCode: string | null,
    headContent: string | null,
    workingContent: string | null,
    mode: SharedDocModeState = 'unchanged',
): SharedDocClassification {
    if (porcelainCode === null) {
        return { verdict: 'clean' };
    }
    if (mode === 'changed') return { verdict: 'abort', reason: 'has an uncommitted file-mode change; commit or revert it' };
    if (mode === 'unknown') return { verdict: 'abort', reason: 'file mode could not be checked' };
    if (porcelainCode !== ' M') {
        return {
            verdict: 'abort',
            reason: `git status shows this path as '${porcelainCode.trim()}' — only a plain unstaged modification ` +
                'is eligible for preservation; staged changes, deletions, untracked files, and renames abort',
        };
    }
    if (workingContent === null) {
        return {
            verdict: 'abort',
            reason: 'present on disk but not readable at HEAD (untracked?) — cannot verify pure-append safety',
        };
    }
    if (headContent !== null && workingContent === headContent) {
        return { verdict: 'clean' };
    }
    if (docClass === 'managed') {
        return {
            verdict: 'abort',
            reason: headContent === null
                ? 'present on disk but not readable at HEAD (untracked?) — cannot verify it is safe to leave in place'
                : 'has uncommitted edits',
        };
    }
    if (headContent === null) {
        return {
            verdict: 'abort',
            reason: 'present on disk but not readable at HEAD (untracked?) — cannot verify pure-append safety',
        };
    }
    if (workingContent.startsWith(headContent)) {
        return { verdict: 'preserve', suffix: workingContent.slice(headContent.length) };
    }
    return {
        verdict: 'abort',
        reason: 'uncommitted edits are not a pure append over HEAD content — cannot safely preserve',
    };
}

export type SharedDocEntryInput = {
    relPath: string;
    docClass: SharedDocClass;
    porcelainCode: string | null;
    headContent: string | null;
    workingContent: string | null;
    mode?: SharedDocModeState;
};

export type SharedDocSetVerdict =
    | { ok: true; preserve: { relPath: string; suffix: string }[] }
    | { ok: false; abortedFiles: { relPath: string; reason: string }[] };

export function classifySharedDocSetFromData(entries: readonly SharedDocEntryInput[]): SharedDocSetVerdict {
    const preserve: { relPath: string; suffix: string }[] = [];
    const abortedFiles: { relPath: string; reason: string }[] = [];

    for (const entry of entries) {
        const result = classifySharedDocDirtFromData(
            entry.docClass,
            entry.porcelainCode,
            entry.headContent,
            entry.workingContent,
            entry.mode,
        );
        if (result.verdict === 'abort') {
            abortedFiles.push({ relPath: entry.relPath, reason: result.reason });
        } else if (result.verdict === 'preserve') {
            preserve.push({ relPath: entry.relPath, suffix: result.suffix });
        }
    }

    if (abortedFiles.length > 0) return { ok: false, abortedFiles };
    return { ok: true, preserve };
}

export function buildSharedDocAbortMessage(abortedFiles: readonly { relPath: string; reason: string }[]): string {
    const list = abortedFiles.map(file => `  - ${file.relPath}: ${file.reason}`).join('\n');
    return [
        '--ship aborted: uncommitted shared-doc edits could not be safely resolved before merging:',
        list,
        '',
        'Recovery: commit or stash your edits, then re-run --ship.',
        '--force does not bypass this gate.',
    ].join('\n');
}

export type ManifestLintKind = 'fused-cells' | 'header-less-block' | 'malformed-path' | 'empty-first-cell' | 'ignored-heading' | 'duplicate-heading' | 'missing-manifest' | 'unclosed-block';
export type ManifestLintIssue = { section: string; row?: number; line?: number; kind: ManifestLintKind; message: string };

export function lintSpecManifest(markdown: string): ManifestLintIssue[] {
    const scan = scanSpecManifest(markdown);
    const issues: ManifestLintIssue[] = [];
    const hasToken = (cell: string): boolean => /`[^`]+`/.test(cell);
    for (const section of scan.sections) {
        const label = section.h2.text;
        for (const duplicate of section.affectedFiles.slice(1)) {
            issues.push({ section: label, line: duplicate.heading.line, kind: 'duplicate-heading', message: 'A second ### Affected Files heading is not read; merge its rows into the first table in this section.' });
        }
        let row = 0;
        for (const block of section.affectedFiles[0]?.blocks ?? []) {
            if (!block.hasSeparator) issues.push({ section: label, line: block.header.line, kind: 'header-less-block', message: 'This line is being read as a header, so its path is not in scope. Keep each table contiguous and start it with a header followed by a |---|---| separator row.' });
            for (const raw of block.rows) {
                row += 1;
                const { cells, line } = raw;
                const at = { section: label, row, line };
                if (cells.length > block.header.cells.length && cells.slice(block.header.cells.length).some(hasToken)) {
                    issues.push({ ...at, kind: 'fused-cells', message: `Row has ${cells.length} cells but its header has ${block.header.cells.length}; extra backticked content is not read. Put one file per row, or comma-join paths in column 1. For a literal pipe in a cell, write \\|.` });
                }
                if (!cells[0] && cells.slice(1).some(hasToken)) {
                    issues.push({ ...at, kind: 'empty-first-cell', message: 'The first column is empty, so a path in another cell is not read. Put the path in column 1.' });
                } else if (cells[0]) {
                    for (const malformed of parseHandoffPathCell(cells[0]).malformed) {
                        issues.push({ ...at, kind: 'malformed-path', message: `First-column cell ${cells[0]}: ${malformed.reason}. Start with backticked paths, comma-join multiple paths, and move notes to the Change column.` });
                    }
                }
            }
        }
    }
    const exact = scan.sections.flatMap(s => s.affectedFiles);
    for (const heading of scan.headings) {
        if (!/(?<![a-z])affected files(?![a-z])/i.test(heading.text)) continue;
        if (exact.some(entry => entry.heading.index === heading.index ||
            (heading.level >= 4 && heading.index > entry.heading.index && heading.index < entry.heading.sectionEnd))) continue;
        if (scanTableBlocks(scan.lines, scan.hidden, heading.index + 1, heading.sectionEnd).length === 0) continue;
        const section = scan.headings.filter(h => h.level === 2 && h.index <= heading.index).at(-1)?.text ?? '(before any ## section)';
        issues.push({ section, line: heading.line, kind: 'ignored-heading', message: `Heading ${heading.text} is not read as scope. Use exactly ### Affected Files directly under ## Design or an ## Amendment… section.` });
    }
    if (scan.unclosed) {
        const { kind, line } = scan.unclosed;
        const section = scan.headings.filter(h => h.level === 2 && h.line <= line).at(-1)?.text ?? '(before any ## section)';
        const construct = kind === 'fence' ? 'code fence' : 'HTML comment';
        const fix = kind === 'fence' ? 'Close it with a matching fence line.' : 'Close it with -->.';
        issues.push({ section, line, kind: 'unclosed-block', message: `An unclosed ${construct} opened at line ${line} hides everything after it, including any Affected Files table. ${fix}` });
    }
    const designs = scan.sections.filter(section => section.kind === 'design');
    const hasPathRow = (section: typeof designs[number]) => section.affectedFiles[0]?.blocks.some(block =>
        block.rows.some(raw => Boolean(raw.cells[0]?.trim()))) ?? false;
    if (!designs.some(hasPathRow)) {
        issues.push({ section: designs[0]?.h2.text ?? '(no ## Design section)', kind: 'missing-manifest', message: 'No ### Affected Files table under ## Design has a row with a file in column 1, so nothing is in scope. Add one under ## Design: a header row, a |---|---| separator, then one backticked file path per row in column 1.' });
    }
    return issues;
}

export function formatManifestLintIssues(issues: readonly ManifestLintIssue[]): string {
    return `spec.md's Affected Files table has ${issues.length} problem(s):\n` + issues.map(issue =>
        `  - ${issue.section}${issue.row === undefined ? '' : `, row ${issue.row}`}${issue.line === undefined ? '' : ` (line ${issue.line})`}: ${issue.message}`,
    ).join('\n');
}

export type TaskManifestLint = { taskId: string; issues: ManifestLintIssue[] };

function readTaskSpecManifest(taskId: string): { markdown: string; issues: ManifestLintIssue[] } {
    const specPath = path.join(taskDirFor(taskId), 'spec.md');
    if (!fs.existsSync(specPath)) {
        return { markdown: '', issues: [{ section: '(no spec.md)', kind: 'missing-manifest', message: 'spec.md is missing from the active checkout, so no scope can be checked. Restore it before rerunning.' }] };
    }
    const markdown = fs.readFileSync(specPath, 'utf8');
    return { markdown, issues: lintSpecManifest(markdown) };
}

export function lintSpecManifestForTasks(taskIds: readonly string[]): TaskManifestLint[] {
    return taskIds.flatMap(taskId => {
        const { issues } = readTaskSpecManifest(taskId);
        return issues.length > 0 ? [{ taskId, issues }] : [];
    });
}

export function readSpecManifestSnapshots(taskIds: readonly string[]): Map<string, { issues: ManifestLintIssue[]; files: string[] }> {
    return new Map(taskIds.map(taskId => {
        const { markdown, issues } = readTaskSpecManifest(taskId);
        const files = issues.length === 0 ? parseAffectedFilesFromMarkdown(markdown).files : [];
        return [taskId, { issues, files }];
    }));
}

export function manifestPreflightMessage(failures: readonly TaskManifestLint[], phase: 'plan' | 'implement', force: boolean, taskIds: readonly string[] = failures.map(f => f.taskId)): string {
    const detail = failures.map(({ taskId, issues }) => `[${taskId}] ${formatManifestLintIssues(issues)}`).join('\n');
    return `${force ? '--force bypass: ' : ''}Spec manifest pre-flight before ${phase}:\n${detail}\n` +
        (force ? 'Proceeding with manifest issues at user request.' :
            `Fix the ### Affected Files table in each task's active-checkout spec.md, then rerun canon run ${taskIds.join(' ')}.`);
}
