# Journey map and audit: report

Branch `worktree-agent-ab4a970b3c3002769`, on `canvas-onboarding` (82eb789). Implements T0, Plan 1 slices 1a–1c
and Plan 2 slices 2a–2c of `docs/plans/proposed-features/`, with the recommended option for D0–D4. How to use
both canvases: `docs/project-canvas.md`.

## What was built

**T0: unit tests.** Vitest 4.1 (Vite 8 and Node 20 compatible) with its own `vitest.config.ts`, `npm run test:unit`
(`npm test` unchanged), a step in CI, and a hand-written fixture project (`src/project/__fixtures__/project.ts`:
7 components, 2 flows sharing a screen, an untraced and a moved transition, findings of each kind). 47 tests in 5
files cover the pure logic.

**1a: graph model** (`map.ts`). `screenGraph()` merges flow screens into nodes (same start and presses, or same
component and title; `FlowScreen.mapId` overrides), turns steps and exits into edges with their `viaState`, adds a
dashed end node per exit the canvas cannot show, lists gaps (one per state change, with the node that holds it) and
coverage. Screen kinds are guessed from the state change; `FlowScreen.kind` overrides (set on Aspra's
confirmation and Parcel's developer drawer). `gapStub()` gives a flow to paste into `flows.ts`.

**1b: Map canvas** (`map-canvas.tsx`, `map-layout.ts`). A third canvas in the sidebar and switch (`?c=map`).
Hand-written layered layout: columns along the longest path from where flows start, a screen keeps the row of the
one before it, steps back are loops underneath. Live screens with kind chips; kind filter; red dashed arrows for
moved code. A selected screen shows its flows (Open in Flows), steps in and out, live checks, and the components it
is built from (Open component). `F` fits, `C` centres. The live screen frame moved from `flows-canvas.tsx` to
`screen-frame.tsx` and is shared by Flows and Map.

**1c: coverage and gaps.** "N of M transitions traced" in the Map toolbar, with a list of gaps (file:line, the
screen that holds it, Copy as flow).

**2a: issue model** (`audit.ts`). Built on `issues.ts` (issue types and routes), `review-model.ts` (kinds,
statuses), `decisions.ts` (settled findings are not issues), `flows.ts` (reach) and the map (screens counted once).
One issue per check and component, id `<component>.<check>`; P1–P4 from the D3 grid with ties broken by uses then
screens; ownership from the live checks; steps to reach the quickest screen; patterns for a check in 3+ components
and for the hand-written button groups. The Components canvas's page building moved to `pages.ts` so the audit
sees the same entries.

**2b: Audit canvas** (`audit-canvas.tsx`, `audit-data.ts`). A fourth canvas (`?c=audit`, also for projects without
flows): patterns then other issues, filters by status, priority, impact, kind and text with counts that follow the
filters, an expandable detail per issue, Open (Components canvas, Checks tab) and Map (that screen, selected).
Intentional and Filed are saved in `review/triage.json` through `/__canvas/store`. Priorities on screens (AU-9): a
flag toggle on Map and User flows.

**2c: agent export** (`agent-export.ts`, `export-paths.ts`, `agent-export-button.tsx`). Built in the browser, posted
to a new `POST /__canvas/export` (one self-contained block in `vite.canvas.ts`) that writes `exports/<id>/agent/`
(ignored by git): llms.txt, README.md, issues-index.json, issues.json, issues.jsonl, patterns.json, screens.json,
journeys.json, decisions.json and a ticket per issue (dedupeKey, evidence, where, screens, steps, fix, acceptance,
verify-before-filing). `meta` records project, repo, commit, export time, schema and live-check coverage.

## Decisions taken

- **Issue = check × component**, not one per element: the same failure at three widths, or on four elements of one
  component, is one thing to fix. Elements are listed as evidence. This keeps ids stable and lists short.
- **Check ids are derived in the browser** (known scanner findings → fixed ids; hand notes → kind + gist without
  numbers, hex values, quotes or parentheses). `Note.check` exists and wins when present, but the scanner does not
  emit it yet: that would need rescans, and the scanner is shared with onboarding.
- **Coverage counts distinct transitions** (file + call), not scanned lines: the same `setView("x")` written twice
  is one transition, which is what `untraced()` already treats as covered or not.
- **Triage lives in its own store key** (`triage`), not in decisions under `issue:` keys, so `decisionsFile()` needs
  no change.
- **Screens are listed once per Map node** in issues (an issue on the app shell was "on 28 screens" counting each
  flow's copy of Gate).
- **Frames load four at a time** (Flows and Map). Headless Chromium ran out of connections
  (`ERR_INSUFFICIENT_RESOURCES`) with a dozen app frames loading at once; the queue lets them finish in turn.
- **Map title cards below 15% zoom** (JM-11). The Aspra map opens fitted at about 15%; zooming in loads the screens.

## Also changed

- `scripts/scan-page.mjs`: an SVG `<use href="#icon">` is no longer read as navigation. Parcel's scan had 25
  icon references as "transitions" (coverage 5 of 20 instead of 5 of 8). The committed Parcel scan is not
  regenerated (sandbox repos are read-only for me); a rescan picks it up.
- `vite.canvas.ts`: one import and the `/export` block, nothing else.

## How it was tested

- `npm run test:unit`: 47 tests pass. They cover JM-1 to JM-6 (merging, edges, terminal nodes, kinds, coverage,
  stubs that close their gap), the layout (no overlaps, every edge from box to box, cycles, crowded columns), AU-1
  to AU-5 (stable ids under count changes, the rubric cell by cell, reach tie-break, ownership, screens, steps,
  patterns below and at the threshold), filters and triage, the export (every index row has its ticket, JSONL line
  count, meta, ticket sections) and the path guard (`../x`, absolute, hidden, too deep). Relaxing the guard's
  pattern makes its test fail (checked).
- `npx tsc -b` passes with the committed Aspra scan (the sandbox Aspra scan has an empty `typeSizes`, which breaks
  `aspra/previews.tsx` typing; unrelated to this work). `npx vite build --outDir /tmp/motioncn-features-build`
  passes with the sandbox repos.
- Stubs from every real gap (13 across the three projects) typecheck when pasted into a `Flow[]`.
- In the browser (own dev server on 5299, sandbox repos, Playwright screenshots): the Map on Aspra, Parcel and
  map3d (layout, live screens, kind chips, panel, `C`, coverage list, copy); the Audit on Aspra, Parcel and map3d
  after opening every Components page so live checks were saved (48 of 71 Aspra components, 23 of 23 Parcel);
  filters and counts; Filed and Intentional written to `review/triage.json` and shown after reload; Open and Map
  links; priorities on Map and Flows; Export for agents writing 43 files for Aspra. Flows still works after the
  frame extraction. No Apply, Combine or merge was used.

## What is left

- **1d (search and deep links)** is not done: no ⌘K, no `#s=<node>` URLs. Other canvases reach a Map screen through
  in-app focus only.
- **The scanner does not emit `check` ids** (`scan-project.mjs` `offBrand()`); ids rely on the regex table in
  `audit.ts`. Rescan-stability of hand-note ids rests on their wording.
- **The Aspra map is busy**: long edges cross screens (Plan → Nefeli spans ten columns). Fine at ~26 screens; past
  ~100 an ELK layout would be worth it (D2).
- **Live checks only exist for pages someone opened** on the Components canvas. The Audit and the export say how
  many; there is no "check everything" button yet.
- `docs/project-canvas.md` is new; README.md does not link to it yet (left alone to avoid conflicts).
- The `/export` route is a dev-server route like `/store`: if the dev server is exposed with `--host`, anyone on the
  network can write (checked) files under `exports/`. Worth the security review the plan asks for, together with the
  other write routes.

## Coordination with the canvas (follow-up)

Three changes make the Audit a place to work from, not a report:

1. **One "settled".** Intentional in the Audit is the canvas's Settle (Accepted, with the reason): the findings behind
   the issue are settled for everyone, so they leave To do; settling on the canvas shows in the Audit as Intentional;
   Reopen unsettles. Filed (a tracker link) stays the Audit's own.
2. **Act on a pattern.** A pattern (the same check in several components) has **Autofix all** or **AI fix all**. It
   drafts a fix for every component without one; if the rules can change nothing for some, **AI fix the N left** gives
   those to Claude. Approval stays per component on the canvas, where the fix is checked live; then Branches › Apply all.
3. **Always complete.** While any canvas of a project is open, components with no live result for the scanned commit
   are checked in the background (`background-checks.tsx`), two at a time, in each of their screens at phone and then
   desktop width. A component on none of its screens is recorded as such (not as passing), once per commit.

Tested in the sandbox as a user:
- **Intentional → canvas → Reopen:** settled findings went 0 → 4 → 0, and the canvas showed them settled with the reason.
- **Autofix all** on 10 components: 5 drafted, 5 reported as nothing to change.
- **Autofix all, then AI fix the 2 left**, on Paper & Parcel: 3 drafts in about a minute, all shown as "Fix drafted" in
  the Audit.
- **Background checks** filled Aspra's results without opening pages.
- **Regression:** all four canvases on 8 projects with no page errors; the hand-written flows still reached (33, 9, 11
  screens); 50 unit tests.
