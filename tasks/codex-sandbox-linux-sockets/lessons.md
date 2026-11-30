### Skip only the leg a platform gate excludes, never the whole test

*(date 2026-11-30, source: codex-sandbox-linux-sockets)*

A doctor test mixed two legs: a Claude-mode check the spec required on every platform, and a mixed-mode check that really needed Linux. The whole test got a `skip` on non-Linux hosts, so the required leg silently stopped running on macOS and Windows. Only the mixed-mode leg was allowed to skip, and code review caught it as a correctness bug. Prevention: when an AC says only one part of a test depends on the platform, split the test so the platform skip covers that part alone, and check that the unconditional part still runs on every platform. Canonical example: the provider-gating tests for the Codex sandbox network check in `tests/cli.test.ts`, which were split in iteration 2.
