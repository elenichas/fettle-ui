# Agent export: audit-fixture

Exported from the motioncn project canvas (`project.html?p=audit-fixture`) on 2026-11-14T18:53:24.926Z. Repo `../audit-fixture` at commit `a8d0231`.

## How to work through it

1. Read `issues-index.json`. It is sorted by priority: P1 first, then the issues that reach most uses and screens.
2. For each open issue, read its ticket in `tickets/`. Verify it before filing: follow its steps, and check the cited file and line still say what the evidence says. The repo may have moved on since the scan.
3. Search your tracker for its `dedupeKey` before filing. The same issue always has the same key, across exports.
4. File it with the ticket's text, or fix it if you were asked to. Issues in a pattern (`patterns.json`) are best fixed together, the same way.
5. Skip issues whose status is `intentional` or `filed`: a person already decided them.

## Priority

| Impact | high | medium | low |
|---|---|---|---|
| Breaks a task, Accessibility | P1 | P2 | P3 |
| Consistency | P2 | P3 | P4 |
| Cosmetic | P3 | P4 | P4 |

Severity comes from the finding: a failed check or an issue is high, a warning (check by eye) is medium.

## Fix routes

- Autofix: the canvas's rules can fix it, following the project's policies.
- AI fix: it changes how code behaves, or needs a choice the rules cannot make.
- Consolidate: copies of a library component; decide a plan, then apply it as one change.
- Check by eye: only a person can tell (text over a photo).

## Coverage

No live accessibility checks were included: the export was made before the canvas checked any component. Findings come from the review and the scanner only.
