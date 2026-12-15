# Code Review: trim-phase-prompt-method-text

> Reviewer: Claude (foreman) | Spec: `tasks/trim-phase-prompt-method-text/spec.md`

**Scope:** Full — base `main` — reason: Round 1 (initial review). The numbered cold-Codex archive header is the machine-readable record.

Lenses: anchored Claude (approve), cold-Claude (approve), cold-Codex (one P2). All three returned in charter format.

## Stage 1 — Spec Compliance (gate)

### Validation Gate

- [x] Validation Outcomes table has no `Fail` results, except the `npm test` row labeled `Fail – unrelated`. It names failures in the ship/worktree fixture suites, outside Affected Files.
- [x] All checks required by the spec's "Validation Required" section were run
- [x] No required checks were skipped without justification
- [x] Red-first evidence: none required (prompt refactor, no red-first AC)
- [x] Self-Check evidence is not contradicted by the diff

### Acceptance Criteria Check

| AC | Status | Notes |
|---|---|---|
| AC-1 | Pass | The AC grep on `implement.md` returns no matches. |
| AC-2 | Pass | All verbatim phrases are present; no diff hunk falls inside the Red-First or `{{#selfCheck}}` blocks. |
| AC-3 | Pass | The Validation Required pointer and the `docs/architecture.md` §Validation pointer are present; the old N/A clause is gone. |
| AC-4 | Pass | The flakiness paragraph keeps its contract and is shorter (53 words vs 129). |
| AC-5 | Pass | `promptImplementResume` points at each spec's Validation Required section; "included below" is gone. |
| AC-6 | Pass | The AC grep on `qa.md` returns no matches. |
| AC-7 | Pass | The Write-tool and Bash-tool clauses are present. |
| AC-8 | Pass | The breaking-change line, the entry-text-only rule and the human-finalizes line are kept. |
| AC-9 | Pass | The literal `## Judgment Calls to Confirm` heading and the product-level qualifier are in step 1. |
| AC-10 | Pass | The spec-intent check is present, with unconfirmed items routed to Human Verification Required. |
| AC-11 | Pass | `Code is Canonical` appears once, on the Docs freshness first line inside `{{#docsEditable}}`. |
| AC-12 | Pass | The gate-contract phrases survive. |
| AC-13 | Pass | Only the shared-helper bullet remains; later foreman content is unchanged. |
| AC-14 | Pass | The AC grep returns no matches. |
| AC-15 | Pass | The patterns.md section is now its own canonical home; the Trigger Table row and suppression paragraph are unchanged. |
| AC-16 | Pass | Both changelog skill copies match. |
| AC-17 | Pass | The removed-phrase assertions are now `doesNotMatch`; the kept-phrase assertions are unchanged. |
| AC-18 | Pass | The test file is deleted and has no remaining references. |
| AC-19 | Pass | No deleted rule was relocated into docs. |
| AC-20 | Pass | Only the allowed golden key families changed. |
| AC-21 | Pass (handoff claim) | The anchored lens did not rebuild; the handoff reports a reproducible SHA-256 and `dist/` carries matching changes. |

### Dropped Sections Check

- [x] Non-goals respected
- [x] Known Risks addressed or documented as accepted
- [x] Human Test Plan is satisfiable by the implementation

### Stage 1 Verdict

- [x] **Pass**
- [ ] **Fail**

## Stage 2 — Code Quality

### Summary

The diff is a clean prompt trim. Every contract a parser or gate keys on survives, the restatements were updated, and the tests were converted as specified. The only surviving issue is a cosmetic formatting nit.

### Findings

#### Correctness Bugs

(none)

#### Nits

- **Missing blank lines around the Lint & Type Safety block** — `src/orchestrator/prompts/templates/implement.md:27-29` (flagged by 2 lenses: anchored, cold-Claude). I read the file and confirmed it. The header, the suppression line and the `**Bug/Flake-Fix Red-First Checkpoint**` header are on consecutive lines. The base file had a blank line before the Red-First header. Markdown renders the Red-First header as inline bold in the same paragraph as the lint rule. The agent still sees the text, and the Red-First block itself is byte-identical, so AC-2 holds. Altitude: code-bug, low severity, cosmetic. Not blocking. A blank line before `**Bug/Flake-Fix Red-First Checkpoint**` and one before the suppression line would fix it.
- **No fallback when a spec lists no checked Validation Required rows** — `src/orchestrator/prompts/templates/implement.md:~43` (anchored and cold-Claude, low confidence). The spec accepts this under Known Risks and Judgment Calls; the code_review pre-flight still blocks a spec with no checked row. No action.

### Dismissed Cold Findings

- Dismissed (cold-Codex): [P2] the Trigger Table row for Lint / TS suppression / `any` still points to `implement.md` (`docs/patterns.md:24`; Codex cited line 100, but the row is at 24). The spec's Judgment Calls say to leave that row unchanged. Its third column is the key file for path-scoped pitfall injection, and `tests/pitfalls.test.ts` pins it. The row's key file does not claim the policy lives there. The section header, the thing that did claim a home, was updated (AC-15). Re-keying would widen pitfall injection, which the spec decided against.
- Dismissed (cold-Claude): the `any`/`unknown` guidance is now only optionally read by the implementer. This is the deliberate trade-off recorded in Judgment Calls and Known Risks.
- Dismissed (cold-Claude): the `doesNotMatch` assertions are weaker than presence assertions. This is the conversion AC-17 specifies, and the deleted matrix-sync test is redundant with `npm run sync-templates:check`.
- Dismissed (cold-Claude): the sibling-site sweep found no stale restatements, so there is nothing to act on.
- Dismissed (cold-Claude): the predicate-gated check depends on a committed-diff block that some prompt variants omit. This is low confidence, and the spec's AC-3 wording was followed as written.

### Full-Send Scope Judgment

Not applicable: no files changed outside Affected Files.

## Final Verdict

- [ ] Approved
- [x] Approved with nits
- [ ] Changes requested
- [ ] Spec gap
