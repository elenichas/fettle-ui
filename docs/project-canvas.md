# Project canvas: Map and Audit

The project canvas (`/p/<id>`, for example `/p/<id>/audit` or `/p/<id>/components/<page>`) shows a scanned repo on four canvases, reachable from the sidebar and
the switch in the toolbar (`?c=components`, `flows`, `map`, `audit`). This page covers the two added last. The Map
and User flows need traced flows (`src/projects/<id>/flows.ts`); the Audit works for every project, React or page.

What the badges on a component mean (No issues, a11y, lint, the magenta states, Not checked): [user guide › Badges](user-guide/badges.md).

## Map

Every flow merged into one graph.

- **A screen is shown once**, whichever flows pass through it. Two flow screens are the same screen when they start
  from the same preview with the same presses, or show the same component under the same title. Set `mapId` on a
  flow screen to merge two screens anyway, or to keep them apart.
- **Arrows** are what the user does on one screen to reach the next, with the state change in the code behind it.
  A red dashed arrow cites code that is no longer in the repo: trace that flow again.
- **Kinds**: page, sheet, modal, drawer, menu, toast, form state, validation error, empty state, confirmation. The
  kind is guessed from the state change (`setXOpen(true)`, names with Modal or Menu, `config.navigation.also`); a
  dashed chip is a guess. Set `kind` on the flow screen when the guess is wrong. The toolbar filters by kind.
- **Dashed end screens** are places a flow leads that the canvas cannot show (an exit with no `toScreen`).
- **Coverage**: "N of M transitions traced" counts the state changes the scanner found (one per call and file;
  those inside a `*Provider` are left out) that some flow cites. Its list gives each gap with file and line and the
  screen that holds it. *Copy as flow* copies a flow to paste into `flows.ts`; fill in its TODOs.
- **Select a screen** to see its flows (*Open in Flows*), the steps in and out, its live checks, and the components
  it is built from (*Open component*).
- **Keys**: `F` (or Shift+1) fits the map, `C` centres the selected screen, `+` and `-` zoom, Esc deselects.
- Screens are title cards below 15% zoom, and load four at a time as they come into view.
- **Priorities** (flag button, on Map and User flows): each screen shows the highest priority of the open issues it
  shows, and how many.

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
