### Pin an existing gate's inputs before rewriting the scanner behind it

*(2027-01-01, source: plan-halt-on-spec-contradiction)*

When a parser that an existing gate already calls gets rewritten for a new caller, capture what the gate accepts on the base branch before the change and keep those inputs as regression tests. Here the new plan stop needed a better Markdown heading scan, and the shared scan made the reroute gate refuse artifacts that the base accepted: two complete inline code spans on adjacent lines, a nested fence of the same length, and CRLF inside an LF file. The suite stayed green because the new cases only called the new detector, not the gate. Prevention: list every caller of the function you are rewriting, run the base and the change over the inputs each existing caller already accepts, and add those as tests through the existing gate. Canonical example: `sliceRerouteRoundSection` and `planHasSpecProblems` in `src/orchestrator/validation.ts`.
