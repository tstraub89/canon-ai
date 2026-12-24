## Summary

- Re-running `canon run <id> --pr` on a task that already has an open draft PR now updates that PR's description on GitHub. Before, it pushed the branch and left the description stale, so an edit to `pr-body.md` or a QA rerun never reached the PR (#220).
- The new description comes from `CANON_PR_BODY` if it is set, otherwise from the task's `pr-body.md`.
- If neither holds a real body (missing file, the placeholder stub, or a multi-task bundle), the existing description is left alone and the command says why.
- A failed update stops the command with the PR number and the GitHub error. The PR number is pinned first, so `--ship` still finds the PR.
- The refresh replaces edits made to the PR description directly on GitHub. The `--pr` docs, the canon-pipeline skill, `canon run --help` and the README describe this.

## Validation

- [x] `npm run lint`
- [x] `npm run type-check`
- [x] `npm test`
- [x] `npm run docs-refs-check`
- [x] `npm run build` (rebuild + commit `dist/` if `src/` changed)

## Notes

- Live GitHub behavior is not yet checked. The tests use a fake `gh`. Before relying on it, run the Human Test Plan in the spec against a throwaway task with an open draft PR.
- Judgment calls: the existing-PR output keeps the `Existing draft PR: #<n> (<url>)` line unchanged and adds a second line for updated vs. left unchanged. I didn't change the wording of the existing line because callers and tests depend on it.
- Judgment calls: the PATCH sends only `body`. I didn't also sync the title from `status.json`, so a retitled PR keeps its title.

Closes #220
