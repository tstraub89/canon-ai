<!-- round=2 reviewed_sha=afdbaf9ad3b11d57e011e0bc978d12661d665fc4 scope=full base=main reason="delicate" -->

All 204 targeted tests passed, as did template sync and docs-reference checks. Separate Git fixtures reproduced both a reroute gate bypass and recovery blocks that reject valid committed work.

Full review comments:

- [P2] Exclude upstream changes from the resumed reroute gate — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/src/orchestrator/phases/implement.ts:408-413
  If a task branch is rebased onto a newer base while Codex is usage-limited, the saved HEAD can still resolve even though it no longer describes the task's history. The gate then counts upstream edits in `savedHead..HEAD`. I reproduced a reroute reaching `code_review` without an amendment edit: only the new base changed an Affected File. Validate the saved baseline against the current branch and base before crediting any changes ([AGENTS.md:72](AGENTS.md#L72)).

- [P2] Keep the reroute baseline through a manifest preflight block — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/src/orchestrator/phases/implement.ts:407-408
  If Codex commits an Affected File and leaves the manifest invalid before hitting a usage limit, the printed re-run correctly blocks at manifest preflight. But that block becomes the latest escalation and hides the saved HEAD. After fixing the manifest, Canon resumes the same session and then reports “This reroute changed no Affected Files” if Codex only finishes the handoff and bookkeeping. I reproduced all three runs. Keep the baseline for the same session and amendment through preflight refusals that never launch an agent ([AGENTS.md:72](AGENTS.md#L72)).

- [P2] Count committed revision fixes when resuming after a limit — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/src/orchestrator/phases/implement.ts:422-423
  If Codex commits a code-review fix before hitting its usage limit, the new recovery path resumes the session, but the revision check at `implement.ts:433–443` only looks for dirty files. I reproduced a resumed session marking implement done with a valid handoff and then being blocked as a hallucination because the fix was already committed. Preserve a revision baseline across the park and count commits from that revision without counting work from earlier rounds ([AGENTS.md:72](AGENTS.md#L72)).

- [P2] Align cold-review recovery docs with bundle-wide reruns — /Users/tstraub/canon-ai/.canon/worktrees/codex-failure-reason/docs/pipeline-orchestrator.md:501-501
  The new usage-limit section tells operators to re-run all task IDs, but the cold-Codex subsection at `docs/pipeline-orchestrator.md:563` and its adopter mirror still say to run `canon run <id>`. Following that subsection after a bundled cold review hits the limit retries only one member, leaving the others blocked. Point both copies to the printed bundle-wide command ([AGENTS.md:71](AGENTS.md#L71)).