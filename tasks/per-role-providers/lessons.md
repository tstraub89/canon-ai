### When a backend returns an exit code where the existing backend throws, audit every phase's failure path

*(2026-12-30, source: per-role-providers)*

Claude throws `AgentSessionError` on a non-zero exit, so every phase's failure handling was written for a throw. A Codex or agy adapter returns the exit code instead, and the old path then fell through to evidence recovery. Spec, plan and QA read a populated artifact left by an earlier attempt and marked the phase done after a simulated exit 7. Code review caught it as F3. Prevention: before a new backend can hold a role, list every phase's initial route, one-shot retry and salvage path, and add a red-first test per phase that feeds a non-zero exit with a stale artifact already on disk.

---

### A park that resumes a stored session must clear it when the backend gives no resume-miss signal

*(2026-12-30, source: per-role-providers)*

A crashed-foreman park left the stored session in place, so every re-run resumed the same vanished Codex thread and failed the same way. Claude recovers because its adapter detects a resume miss and starts fresh. Codex emits no documented signal for that case. Rule of thumb: when a re-run resumes a stored session, check whether the backend reports a resume miss. If it does not, clear the session on the park rather than parsing error text. Prove it with a two-attempt test whose fake CLI rejects the resume on the first attempt and accepts a fresh start on the second.

---

### An endpoint HEAD check bounds only what it can observe

*(2026-12-30, source: per-role-providers)*

Comparing HEAD before publication catches a moved head at the endpoints. It cannot see a live-checkout lens that reviews a revision while HEAD is away and back again. Before adding a guard that claims a revision is pinned, write down which window it covers, put the blind spot in the spec's Known Risks, and record the revision the artifact actually reviewed. Otherwise the guard reads as a stronger guarantee than the code provides.
