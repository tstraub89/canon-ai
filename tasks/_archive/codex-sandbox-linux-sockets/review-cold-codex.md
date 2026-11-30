The new doctor check ignores Codex's configurable config directory, so Linux users with `CODEX_HOME` can receive an incorrect warning. The remaining reviewed changes did not reveal another actionable issue.

Review comment:

- [P2] Honor CODEX_HOME when reading Codex config — /home/user/canon-ai/.canon/worktrees/codex-sandbox-linux-sockets/src/cli/commands/doctor.ts:564-564
  When a user sets `CODEX_HOME` to store Codex configuration outside `~/.codex`, Codex reads that location but this check still reads `~/.codex/config.toml`. Doctor can therefore warn that network access is disabled even when it is enabled in the config Codex actually uses; resolve the config path using `CODEX_HOME` as well.