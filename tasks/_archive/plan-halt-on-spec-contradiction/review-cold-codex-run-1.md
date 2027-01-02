<!-- round=1 reviewed_sha=006cb4da316b41b1a4eefba8dd7a0abcce873c8d scope=full base=main reason="Round 1 (initial review)" -->

The plan gate can miss real problems or block clean plans, and the shared Markdown scanner regresses amendment-review parsing. Type checking, template sync, and the targeted parser test passed; the read-only sandbox prevented running the prompt tests.

Full review comments:

- [P2] Keep inline code from hiding real plan problems — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/validation.ts:293-297
  If the Approach section mentions the literal `<!--` in an inline code span, `liveMarkdownLines` treats it as an unclosed comment and ignores the real `## Spec Problems` heading below it. If the planner leaves the phase `in_progress`, evidence recovery then marks the plan done and starts implementation. Recognize comment delimiters only outside code spans, including when stripping comments from the section body.

- [P2] Recognize indented Markdown headings in plan sections — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/validation.ts:335-342
  Markdown permits up to three leading spaces on an ATX heading, but both heading checks require `#` in column one. A two-space-indented `## Spec Problems` with a real entry is missed if the planner forgets to mark the phase blocked. Conversely, an indented `## Steps` after `None.` is read as part of the problem section and falsely blocks the run. Apply the same indentation rule to section openers and boundaries.

- [P2] Preserve reroute verdicts after CRLF code fences — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/validation.ts:258-261
  When an amendment review has an LF round heading but a pasted CRLF code block containing an example `##` heading, the new fence matcher fails on the trailing `\r`. The slicer then ends at the example heading and drops the real approval checkbox, so `spec_review done` is refused. The base parser extracts `approved` from the same artifact. Normalize line endings before scanning the round.

- [P2] Print recovery paths that resolve from the launch directory — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/main.ts:4661-4664
  When `canon run` is launched from a managed task worktree, it keeps that working directory, but `taskFileLabel` prints paths relative to the supervising checkout. Opening the printed `.canon/worktrees/<id>/tasks/<id>/spec.md` from that worktree fails, so the recovery instructions do not lead to the file that must be edited. Print absolute paths or explicitly identify the checkout that the paths are relative to ([AGENTS.md:48](AGENTS.md#L48)).

- [P2] Tell detached users where to find the recovery commands — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/.agents/skills/canon-pipeline/recovery.md:48-50
  With the skill’s normal detached workflow, `canon watch <id>` reports `reason=auto_block phase=plan` but does not print the plan banner. This guide tells the operator to follow paths and commands they have not seen. Direct them to `canon task status <id>` and its newest `escalations[]` entry, which contains the recovery text, and mirror the instruction in the adopter copies ([AGENTS.md:47–48](AGENTS.md#L47-L48)).