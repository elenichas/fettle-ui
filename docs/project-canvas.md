# Project canvas: Map and Audit

The project canvas (`/p/<id>`, for example `/p/<id>/audit` or `/p/<id>/components/<page>`) shows a scanned repo on four canvases, reachable from the sidebar and
the switch in the toolbar (`?c=components`, `flows`, `map`, `audit`). This page covers the two added last. The Map
and User flows need traced flows (`src/projects/<id>/flows.ts`); the Audit works for every project, React or page.

What the badges on a component mean (Broken, a11y, design, No issues, the magenta states, Not checked): [user guide › Badges](user-guide/badges.md).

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

### Logic checks (Map and User flows)

Whether the user can get where they want, and back. This is about the journey, not how screens look (the
Components canvas and the Audit cover that). **Logic** in the toolbar lists the findings, with *On <screen>* to go to
each one. **Checks** in the toolbar has two toggles, *Components* and *Logic*: turn on either, both or neither.
*Components* shows each screen's accessibility chip; *Logic* shows its logic chip. The selected screen's panel shows
the same sections (both when neither is on). The
code lives in `src/project/canvases/flows/flow-logic.ts` (pure, tested); the live screens report through `src/preview/controls.ts`.

Found by code, with no AI:

| Check | From | What it finds |
|---|---|---|
| No way back | live screen | A sheet, modal or drawer with no Close, Cancel, Done or Back control (an issue). A page reached by pressing with no Back, Home or navigation bar (a warning). An arrow on the map back towards the start counts as a way back. |
| Dead end | live screen | Nothing to press and nothing to fill in. |
| Does nothing | live screen | A button with no handler on it or around it (React apps only: elsewhere it cannot tell). Real links, submit buttons in a form and labels count as handled. |
| Can't submit | live screen | Fields, but no Save, Continue or submit button and no form that sends on Enter. Search fields are left out. |
| Same name, different place | live screen | Two links with the same name that go to different places. |
| One action, two places | map | The same action on a screen leads to different screens in different flows. |
| No confirmation | map | Delete, remove, discard, sign out and the like go straight to a page, with no modal, sheet or confirmation step. |
| Overlay on overlay | map | A sheet or modal opened on top of another. |
| Buried deep | map | More than 5 presses to reach a screen, not counting a wizard's Continue and Next. |
| Exit to nowhere | map | An exit's `toScreen` names a flow screen that does not exist. |
| No way to undo | live screens | An action whose counterpart is on none of the screens checked: Sign in but no Sign out, Subscribe but no way to cancel, Add but no Remove, Book but no way to change. |

Live checks run on each screen once it has loaded. The menu says how many have been checked: on the Map, zoom in or
move around to check more. *Fine as it is* sets a finding aside. This is remembered in this browser only, and the
findings are not sent to the repo.

**Review with AI** (optional, in the same menu): Claude reads each flow's goal, what every checked screen offers,
and what code already found. It suggests up to 8 missing steps or actions, such as a review before paying or a way to
edit or undo. It may read the repo but changes nothing. Its suggestions are labelled *AI*, are saved in
`.canvas/flow-review/<project>.json`, and the call appears in the AI activity log. Without Claude Code installed, the
code checks work as before.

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
