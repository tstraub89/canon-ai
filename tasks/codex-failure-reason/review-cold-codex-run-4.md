<!-- round=4 reviewed_sha=ce75f427210ee39ffba590a5b518140e123967a1 scope=full base=main reason="delicate" -->

Usage-limit recovery can reject valid committed work or tell a fresh interactive session to skip startup instructions. All 215 targeted tests, type checking, lint, template sync, and docs-reference checks passed; separate fixtures reproduced the three findings.

Full review comments:

- [P2] Preserve parked work through manifest preflight refusals — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/src/orchestrator/phases/implement.ts:404-409
  If Codex commits a reroute fix before hitting the usage limit and the printed re-run fails Affected Files preflight, fixing the manifest and re-running still resumes the same Codex session but discards its saved Git baseline. I reproduced the gate reporting “This reroute changed no Affected Files” after the resumed session marked implement done. Preserve the same-round baseline across preflight refusals that never launched Codex, without bypassing the manifest check. [AGENTS.md:72](AGENTS.md#L72)

- [P2] Keep parked fixes after unrelated base-branch merges — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/src/orchestrator/phases/implement.ts:309-314
  If Codex commits an Affected File change before hitting the limit and the operator merges a base-branch update that touches only unrelated files, the merge-base comparison discards the parked work anyway. I reproduced a resumed reroute blocking for no Affected File changes even though its fix was still intact. Track the commit at the stop as well as the starting commit so the gate can credit the interrupted attempt without crediting changes imported during the pause. [AGENTS.md:72](AGENTS.md#L72)

- [P2] Keep startup instructions on interactive usage-limit recovery — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/src/orchestrator/phases/implement.ts:450-451
  After a first-pass usage-limit stop, `canon run <id> --interactive` opens a fresh Codex session but passes the stored ID into prompt rendering. The captured prompt says “project context loaded” and tells Codex to skip startup reads, even though no context was resumed. Keep the partial-work instructions, but apply the resume wrapper only when the launcher actually resumes the stored thread. [AGENTS.md:71](AGENTS.md#L71)