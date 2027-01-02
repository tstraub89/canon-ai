<!-- round=4 reviewed_sha=6eb595257d8b5ee55d01ab27b20f20e34a141f3a scope=full base=main reason="delicate" -->

The new gate can miss reported spec problems, block on template placeholders, and offer to continue with a blank plan. Type checking and 21 focused parser tests passed, but the read-only sandbox prevented fixture-based routing tests from running.

Full review comments:

- [P2] Close Markdown fences at the first valid closing delimiter — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/validation.ts:295-304
  Inside a three-backtick `text` fence, literal lines starting with three backticks plus `json` and `ts` increase `fence.depth`. The valid closing fence then leaves the scanner inside the block. I verified that an approved `## Amendment Review` immediately afterward was accepted on `main` but is now reported missing; the same input hides a later `## Spec Problems` heading and lets the plan advance. Add a regression case for literal fence openers inside a fenced example. [AGENTS.md:48](AGENTS.md#L48)

- [P2] Match problem headings after stripping inline comments — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/validation.ts:368-371
  `## Spec Problems <!-- recorded during planning -->` followed by a real problem is a visible heading, but the detector matches the raw line and returns `false`. If the planner exits cleanly without marking `blocked`, evidence recovery can advance that plan to implementation. Match against the scanner’s comment-stripped text while still excluding headings wholly inside comments. [AGENTS.md:48](AGENTS.md#L48)

- [P2] Reject blank plans before offering to continue — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/validation.ts:961-962
  If a planner truncates a first-pass bundle sibling’s `plan.md` to zero bytes and another task triggers the stop, the blank file passes the plan gate. Canon then offers `plan done` for the entire bundle, and following the instructions starts implementation for the sibling without a plan. Treat empty and whitespace-only files as unfilled in the shared plan check. [AGENTS.md:48](AGENTS.md#L48)

- [P2] Ignore problem placeholders in untouched plan templates — /home/user/canon-ai/.canon/worktrees/plan-halt-on-spec-contradiction/src/orchestrator/main.ts:4691-4694
  An adopter override can include `## Spec Problems` with placeholder text such as `List each problem here.` If the planner exits cleanly without editing that scaffold, `runPlanPhase` correctly resets the plan to `pending`, but the routing check reads the placeholder as a finding and blocks the bundle. Keep explicit `blocked` status authoritative, but only scan for problem entries after ruling out an untouched template. [AGENTS.md:48](AGENTS.md#L48)