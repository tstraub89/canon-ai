# Spec Review: codex-sandbox-linux-sockets

> Reviewer: Codex | Spec: `tasks/codex-sandbox-linux-sockets/spec.md`

## Shape Check

No concerns. The Problem records an executed Linux repro that varies `sandbox_workspace_write.network_access`; both the piped Node subprocess and `tsx` CLI failures disappear with network access enabled. The proposed warning and `node --import tsx` script change address the confirmed effects while leaving sandbox policy unchanged.

## Feasibility Check

Does the spec's approach work against the actual codebase?

- [x] Affected files exist and contain what the spec assumes
- [x] Proposed patterns are consistent with existing conventions
- [x] No conflicts with existing functionality

## Issues Found

### Correctness Issues

None.

### Missing Edge Cases

None.

### Type Safety / Interface Gaps

None.

## Verdict

- [x] **Approved** — spec is implementable as written
- [ ] **Approved with nits** — implementable, but noting observations for plan phase
- [ ] **Changes requested** — spec must be revised before plan phase (list items above)

## Amendment Review

- [ ] **Approved**
- [ ] **Approved with nits**
- [x] **Changes requested**

> Findings:
> - **Shape Check (blocking):** The amendment describes a deterministic false pass, but the required confirmation evidence for this bug is not recorded in `## Problem`. The current implementation at `src/cli/commands/doctor.ts` (re-opened at `parseCodexSandboxNetworkAccess`) scans each line without tracking multiline-string state; with the supplied `developer_instructions = ''' ... '''` input, it reaches `[sandbox_workspace_write]` and then `network_access = true` and returns `true`. Record that concrete parser trace and its trigger values in `## Problem` so the mechanism and evidence are part of the spec's diagnosis. AC-10/11 do provide regression-test coverage, so no additional red-first AC is needed.

## Amendment Review

- [x] **Approved**
- [ ] **Approved with nits**
- [ ] **Changes requested**

> Findings: None. The revised `## Problem` gives two executed parser traces with trigger values and identifies AC-10 as the red-first regression test. AC-10 covers both multiline string forms and both table/dotted false-pass paths; AC-11 checks parsing resumes after a multiline close and after a same-line triple-quoted string. AC-12 keeps the separate trust parser out of scope. The amendment preserves AC-1/2 behavior and adds no files beyond the original affected set.
