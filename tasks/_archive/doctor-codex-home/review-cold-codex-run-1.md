<!-- round=1 reviewed_sha=cf3d7686b148989fdcbdf28fecebe15c24919fb5 scope=full base=main reason="Round 1 (initial review)" -->

The changed doctor checks resolve their config path through CODEX_HOME with the documented fallback, and the diff adds coverage for both checks and path reporting. Full-suite completion is reported as unverified, but no patch-caused failure is evident.