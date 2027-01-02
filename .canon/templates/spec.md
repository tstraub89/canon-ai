# Spec: [TASK-ID] — [Title]

> Written by: author | Review by: spec reviewer
> Status: draft | reviewed | approved | implemented

## Problem

What is broken, missing, or suboptimal? Be specific. Link to user feedback, bugs, or roadmap items if available.

> **For a bug or flake fix:** State the confirmed mechanism in *Problem* and how you confirmed it, not merely a plausible cause. Evidence must match the mechanism class: a deterministic mechanism (fixed inputs hit the same wrong branch every run) may cite a trace with the verified trigger values; a runtime-dependent mechanism (race, timing, environment/config interaction) needs executed confirmation — a throwaway prototype-fix spike that makes the symptom vanish, or a deterministic forced repro. Satisfying this is your obligation before marking the spec done; on fast-tier (XS, non-delicate) tasks the `spec_review` checkpoint is skipped and no reviewer will catch an unverified mechanism. If the mechanism is environment-bound and a faithful repro is impractical, say so and name the deterministic alternative used instead (integration fixture or documented manual repro).

## Decision

What are we building? Describe the behavior change, not implementation details.

## Judgment Calls

List each judgment call this spec makes. A judgment call is a choice between two or more defensible options where the choice changes behavior or scope. A choice a project doc already settles is not a judgment call: follow the doc and cite it.

Decided by takes exactly one of two values:
- `Human` — the human explicitly chose this option, during the question round or by redirecting at a spec gate. Approving the spec as a whole does not make a row `Human`.
- `Author` — the author's recommendation, not explicitly chosen by the human. A revision that changes a row's chosen option resets that row to `Author`.

If the spec makes no genuine calls, write `None — <reason>` instead of the table.

| Call | Chosen | Strongest alternative | Why | Decided by |
|---|---|---|---|---|
| ... | ... | ... | ... | `Author` |

## Non-Goals

What are we explicitly NOT doing in this task? This prevents scope creep.

## Acceptance Criteria

Checklist of verifiable outcomes. Each item must be testable.

> **For a bug or flake fix:** Include a regression-test AC that fails on the pre-fix code for the stated reason and passes after the fix (red-first). If the mechanism is environment-bound and a faithful repro is impractical, the AC must say so and name the deterministic alternative rather than omitting verification.
> **For a refactor:** Before any "preserve behavior" AC, run a correctness audit. For each behavior a refactor declares preserved, record in Problem whether it is correct today, and state one outcome: correct as-is, fixed deliberately (with its own AC), split into a separate task, or kept as a named quirk. A behavior confirmed correct needs only a one-line record. N/A for features and bug fixes.

- [ ] AC-1: ...
- [ ] AC-2: ...
- [ ] AC-3: ...

## Design

### Affected Files

> List protected or mapped docs here only if the implementer should edit them. The project's docs-freshness config can replace the default protected set (architecture, codebase-map, decisions, patterns, product-context) and map code paths to more docs. QA's docs-freshness corrections and telemetry files (lessons-learned, task-quality-log, pipeline-invocations) are admitted separately and do not need a row.

List files that will need changes, with a brief note on what changes.

Affected Files uses exactly one `### Affected Files` heading under `## Design` and at most one per `## Amendment…` section (a behavior-only amendment needs none), with one file per row: comma-join extra paths for the same change in the first column, put notes in the Change column, and never put a second backticked token in a first-column note (directory entries ending in `/` are fine). Marking the spec done enforces this format, and canon re-checks it before planning and implementation.

| File | Change |
|---|---|
| `<path>` | ... |

### Interaction Dependencies

Other features/components that could be affected by this change.

### Data Model Changes

Any changes to shared types, schemas, or persistent data shape. "None" if no changes.

## Validation Required

Universal change-type → check-category matrix (project command bindings are in `docs/architecture.md` §Validation):

| Change Type | Required Check Categories |
|---|---|
| Most changes | Linting, type checking, unit tests |
| Docs references | Docs references |
| Routes / config / build | Full build |
| UI / interaction changes | End-to-end tests |
| Content / SEO / metadata | Prerender / sitemap / feed regeneration |
| Schema / migration | Migration runner + manual review |
| Cross-platform | Subset of the above on each platform |

Mark applicable checks with `- [x]` (replace `<...>` with the project's actual commands from `docs/architecture.md` §Validation). Delete any unchecked placeholder that does not apply (for example `<E2E>` with no end-to-end surface) and record the N/A reason in the spec; the pipeline ignores unchecked rows:

- [ ] `<lint>`
- [ ] `<type-check>`
- [ ] `<unit tests>` — run the full suite; check here means "suite runs clean," not "new tests were added"
- [ ] `<build>`
- [ ] `<E2E>`

If no check applies, replace the list with a single checked entry: `- [x] None — <reason>`.

## Docs Impact

Name any protected doc (by default architecture, codebase-map, decisions, patterns, product-context), plus docs mapped from paths this task touches in the project's docs-freshness config, that might go stale if this task ships. This is a heads-up, not a change; QA checks them. List a mapped doc in Affected Files only if the implementer should edit it. Use "None" when no docs might go stale.

## Known Risks

What could go wrong? Edge cases, performance concerns, or platform-specific issues.

## Human Test Plan

Steps the human should perform to verify the feature works as intended. Written for a product owner, not an engineer.

1. ...
2. ...
3. Expected: ...

---

## Spec Quality Checklist

> Author: complete this before marking spec done. Fix anything unchecked.

- [ ] Every AC states exactly how to verify it (not just "it works")
- [ ] Affected Files uses exactly one `### Affected Files` heading under `## Design` and at most one per `## Amendment…` section (a behavior-only amendment needs none), with one file per row: comma-join extra paths for the same change in the first column, put notes in the Change column, and never put a second backticked token in a first-column note (directory entries ending in `/` are fine). Marking the spec done enforces this format, and canon re-checks it before planning and implementation. Each row has a specific change description.
- [ ] Plan steps (fast tier) reference actual function/file names from the codebase
- [ ] If this spec replaces existing behavior: frame it as one replacement ("replace X with Y; X must not exist after") and add a structural/grep AC when practical; use paired add/remove bullets only when true replacement framing doesn't fit
- [ ] Non-Goals rules out the most tempting scope expansions. `### Affected Files` already bounds which files change, so do not write an AC that lists the files that may change. Back a load-bearing exclusion inside a file the spec touches with a grep or behavioral AC (e.g. "function X is not called on this path"), not prose "NOT" alone
- [ ] Symbols named in ACs actually exist in the codebase (grep-verify before marking spec done)
- [ ] Known Risks covers failure modes for the trickiest ACs
- [ ] Human Test Plan uses product language only (no code, no file names)
- [ ] Validation Required has at least one entry marked `- [x]` (not `- [ ]`). `- [ ]` is a placeholder; the spec author flips required checks to `- [x]` before marking spec done, deletes any placeholder that does not apply, and records the N/A reason in the spec. The orchestrator's code_review pre-flight blocks if no `[x]` items are present.
- [ ] (Bug/flake fixes; N/A for features/refactors) *Problem* states the confirmed mechanism and how it was confirmed, with evidence matching the mechanism class (runtime-dependent mechanisms need executed confirmation), not merely a plausible cause; *Acceptance Criteria* includes a red-first regression-test AC or an explicit environment-bound and faithful-repro-impractical escape with a deterministic alternative
- [ ] (Refactors; N/A for features/bug fixes) *Problem* records the correctness audit of each behavior declared preserved, with one outcome each (correct as-is, fixed deliberately (with its own AC), split into a separate task, or kept as a named quirk) stated before any "preserve" AC
- [ ] *Judgment Calls* lists every judgment call the spec makes, each with its strongest alternative and a Decided by value (`Human` or `Author`), or says `None — <reason>`
