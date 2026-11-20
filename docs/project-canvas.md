# Project canvas: Journeys and Audit

The project canvas (`/p/<id>`, for example `/p/<id>/audit` or `/p/<id>/components/<page>`) shows a scanned repo on four canvases, reachable from the sidebar and
the switch in the toolbar: Overview, Components, Audit and Journeys (`/p/<id>/journeys`; the old `/flows` and `/map`
open it). Journeys needs traced flows (`src/projects/<id>/flows.ts`); the Audit works for every project, React or page.

What the badges on a component mean (Broken, a11y, design, No issues, the magenta states, Not checked): [user guide › Badges](user-guide/badges.md).

## Journeys

User flows and the Map are one canvas now, Journeys: the map of every screen, the flow lens, Play, the checks on the
journey and their fixes, Record and Mermaid export. See [user guide › Journeys](user-guide/journeys.md).

## Audit

Every open finding as an issue, by priority.

- **An issue** is one check on one component: every element that fails it, at every width. Its id is
  `<component>.<check>` and does not change when only the counts or values in a finding change. Findings come from
  the review's notes and the scanner, and from the last live checks the Components canvas ran (saved per scanned
  commit). The header says how many components had live checks.
- **Priority** comes from impact and severity:

  | Impact | high | medium | low |
  |---|---|---|---|
  | Breaks a task, Accessibility | P1 | P2 | P3 |
  | Consistency | P2 | P3 | P4 |
  | Cosmetic | P3 | P4 | P4 |

  Accessibility findings are accessibility; layout and missing states at issue level break a task; tokens,
  duplicates and library use are consistency; the rest is cosmetic. A failed check or an issue is high severity, a
  warning medium. Ties go to what reaches further: uses, then screens.
- **Patterns**: a check found in three or more components, and the hand-written button groups, are grouped at the
  top: one fix for all of them.
- **Triage**: *Intentional* (with a note) and *Filed* (with a link) take an issue off the open list. They are saved
  in `src/projects/<id>/review/triage.json`, like the other review state. *Reopen* undoes it. Settling a finding on
  the Components canvas (checked, accepted, not an issue) removes it from the audit.
- **Export for agents** writes `exports/<id>/agent/` (ignored by git), replacing the last export: `llms.txt` and
  `README.md` to start from, `issues-index.json`, `issues.json`, `issues.jsonl`, `patterns.json`, `screens.json` and
  `journeys.json` (from the Map), `decisions.json`, and `tickets/<id>.md`, one per issue, each with its `dedupeKey`,
  evidence, where to fix it, affected screens, steps to see it, the fix, acceptance criteria and a checklist to
  verify before filing. The export is built in the browser, because only the browser has the live checks; the dev
  server writes it (`POST /__canvas/export`) after checking every path.
