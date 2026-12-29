### Snapshot rollback state before the call on every path that can lead to a retry

*(2026-12-29, source: codex-failure-reason)*

A retry can follow any first call, so capturing the state a rollback needs only when the first call is headless misses an interactive first call whose headless retry then hits a limit. Key the capture on the backend that might run, not on how the first call was launched. The counter snapshot in `src/orchestrator/phases/spec-review.ts` had this gap, and cold review reproduced it with a fake-CLI bundle. Prevention: for any "snapshot, call, restore on stop" pattern, list every entry path and every retry path that can reach the call, and test the mixed pair.

---

### Resume a gate from the baseline saved at the stop, not from a re-read HEAD

*(2026-12-29, source: codex-failure-reason)*

When a resumed session can continue work committed before a park, the gate that checks it must use a baseline saved at the park. Re-reading HEAD on resume makes the earlier commits invisible to the gate. Ancestry alone is also not enough: a merge from the base, a rebase or a revert can keep an old commit reachable while its change is gone. Save commit ranges per attempt, credit a range only while its endpoints are still ancestors, and scope the credit to the same session and round. The implement continuation in `src/orchestrator/phases/implement.ts` needed three review rounds to get this right.

---

### Classify on the full message and bound only the copy you display

*(2026-12-29, source: codex-failure-reason)*

Truncating a message before matching it drops any phrase past the cutoff, and the miss is silent. Detection must run on the full normalized value, and the display truncation must come after it. A fake-CLI test with the key phrase past the cutoff catches this. The shared failure tracker in `src/orchestrator/agents/codex.ts` is the reference.

---

### Choose prompt framing from the launch you actually make, not from the stored ID

*(2026-12-29, source: codex-failure-reason)*

A stored session ID can still be useful for deciding what to credit, such as which round was interrupted, while the new launch is a fresh session. Prompt wrapping must follow the session the launcher actually uses. Otherwise the agent is told it resumed a conversation it did not resume, or it skips startup reads it needs. The interactive Codex launch in `src/orchestrator/agents/codex.ts` never resumes a stored thread, and the prompt builders now read one shared decision for that reason.

---

### Don't compute an invocation-wide override into a recovery command

*(2026-12-29, source: codex-failure-reason)*

A flag that serves two unrelated guards (here `--force` covers the delicate startup check and every manifest pre-flight) cannot be computed safely from the conditions at the stop. Anything that changed during the pause can be bypassed by it, including a different bundle member's manifest. Two spec-review rounds flagged this before the spec dropped it. Prevention: print the plain re-run command, and let each guard explain itself when the re-run meets it. Check any recovery command you generate for flags that silently widen scope.
