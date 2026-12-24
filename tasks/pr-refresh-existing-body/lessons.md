### Overwrite remote content only from the create path's authoritative body

*(2026-12-24, source: pr-refresh-existing-body)*

When an update path rewrites remote content a human may have edited (here, a PR description), reuse the create path's body resolver, and skip the write whenever the resolver lands on a fallback tier (repo template, commit subjects, placeholder stub file, or bundle). Otherwise a re-run silently replaces a good description with boilerplate. Prevention: for any new write over remote content, list each fallback tier of the resolver and add a test that asserts no write request is sent for each.
