# Plan 1: Journey map

**Outcome.** The project canvas gets a **Map** canvas: every flow merged into one graph. A screen reached by
several flows is one node, and edges are the actions between screens. Each screen has a kind (page, sheet,
modal, …). The canvas shows how much of the app's navigation the flows cover, and lets you find and link to
any screen. Inspired by the Journeys tab of the Mercury Admin Map. Unlike Mercury, every node here is the live
app reached by replaying presses, and every edge cites the code that makes it happen.

**Scope.** `src/project/flows.ts`, a new `src/project/map-*.tsx`, `src/project/main.tsx`,
`src/project/canvas-switch.tsx`, `src/projects/aspra/flows.ts` (screen kinds), and docs.
**Out of scope:** changing how flows are authored (they stay hand-written in `src/projects/<id>/flows.ts`),
writing flow files from the UI, and automatic tracing of new flows.

## What exists (inspected)

- `Flow` / `FlowScreen` / `FlowExit` / `Via` live in `src/project/flows.ts:115-133`. A screen is
  `base` (preview id) + `drive` (presses), with an optional `component`, `action`, `via` and `note`.
- `viaState()` (`flows.ts:146`) marks each step `traced`, `changed` or `unchecked` against
  `scan.navigation`. `untraced()` (`flows.ts:152`) lists scanned transitions that no flow cites.
- `reachOf()` / `builtFrom()` (`flows.ts:181-219`) map components to screens. The comment there already notes
  that the same screen appears in several flows (Gate, Today).
- `flows-canvas.tsx` lays flows out as DOM rows (flexbox, `ARROW = 260`), not computed coordinates. The Map
  therefore needs its own layout. Pan and zoom come from `@/canvas/canvas` (`Canvas`, `zoomAt`, `View`).
- Each screen is an iframe of `preview.html` that runs `drive()` (`src/preview/drive.ts`). Iframes are the
  main rendering cost.
- `main.tsx` picks the canvas from `?c=flows`. The components canvas uses `location.hash` for its page id
  (`project-canvas.tsx:128,239`). There is no URL for a single screen.
- Keyboard on Flows: Escape, `+`/`-`, and Shift+1 to fit (`flows-canvas.tsx:110-112`).
- Aspra: 38 `id:` entries in `flows.ts` and 39 scanned navigation calls. `cmdk` and `src/components/ui/command.tsx`
  are already in the repo.

**Not established by inspection:** how many Aspra screens will merge. That depends on the dedupe key (see
risk R1). Also unknown: whether ~25 live iframes on one canvas stay smooth.

## Acceptance criteria

| ID | Criterion | Basis |
|---|---|---|
| JM-1 | Screens from different flows that are the same screen show as **one** node. For Aspra, Gate and Today each appear once | Comment at `flows.ts:209`; Mercury's model (one node per screen state) |
| JM-2 | Every main-line step and every `FlowExit` with `toScreen` is an edge labelled with its `action`. Edges whose `viaState` is `changed` are drawn red and dashed, as on Flows today | `flows-canvas.tsx:276` |
| JM-3 | A `FlowExit` without `toScreen` shows as a dashed terminal node ("not on canvas"), labelled with the exit's `to` | `FlowExit` type |
| JM-4 | Each screen has a kind: page, sheet, modal, drawer, menu, toast, form-state, validation-error, empty-state or confirmation. It shows as a chip on the node and can be used as a filter | Mercury `screens.json` `kind` |
| JM-5 | The toolbar shows coverage, "N of M transitions traced". M counts `scan.navigation` minus `*Provider` (the same rule as `untraced()`). Opening it lists each gap with file:line and the component it is inside | `untraced()` |
| JM-6 | Each gap can be copied as a `FlowScreen` stub, ready to paste into `flows.ts` | Flows are authored in code |
| JM-7 | Selecting a node opens a panel with: the flows through it, incoming and outgoing actions, the components it is built from, and links to "Open in Flows" and "Open component" | Mercury details pane; `reachOf()` |
| JM-8 | `F` fits the graph and `C` centres the selected node. Shift+1, `+`/`-` and Esc keep working | Mercury shortcuts; current Flows keys |
| JM-9 | ⌘K opens search across screens, flows and components (and issues once Plan 2 lands). Choosing a result switches canvas and selects it | Mercury ⌘K |
| JM-10 | `project.html?p=<id>&c=map#s=<nodeId>` opens the Map with that node selected and centred. The same works for Flows (`c=flows#s=<flow>/<screen>`) and Components (`#e=<entryId>`). The existing `#<pageId>` hashes keep working | Mercury `#<nodeId>` |
| JM-11 | Below zoom 0.15, or outside the viewport, nodes show a title card instead of a live iframe. Panning across Aspra's map doesn't freeze the page | Performance, see R2 |

## Design

**Graph model (pure, `flows.ts` or a new `map.ts`).**

```ts
type ScreenKind = "page" | "sheet" | "modal" | "drawer" | "menu" | "toast" | "form-state" | "validation-error" | "empty-state" | "confirmation"
type MapNode = { id: string; title: string; kind: ScreenKind; component?: string; base: string; drive: string[]; at: Array<{ flow: string; screen: string }>; terminal?: boolean }
type MapEdge = { from: string; to: string; action: string; via?: Via; state: "traced" | "changed" | "unchecked"; flows: string[] }
type Gap = Nav & { near?: string /* node id whose component holds it */ }
function screenGraph(project: Project): { nodes: MapNode[]; edges: MapEdge[]; gaps: Gap[]; coverage: { traced: number; total: number } }
```

- **Node key:** an explicit `FlowScreen.mapId` when set. Otherwise `${component ?? base}:${slug(title)}`.
  For the node's `drive`, keep the occurrence with the fewest presses, since it is the fastest to render.
- **Kind:** an explicit `FlowScreen.kind` when set. Otherwise inferred: a step whose `via.call` is a
  `set*Open(true)` call or a `config.navigation.also` opener means `sheet`; anything else means `page`.
  Aspra's flows get explicit kinds wherever the inference is wrong.
- **Parallel edges:** edges with the same from, to and action merge, and their `flows` arrays combine.

**Layout (D2: hand-written).** Columns are the BFS depth from the start nodes (each flow's first screen).
Rows within a column follow first-seen flow order. Node size is the viewport's `w × h` at the current scale,
the same as Flows. Edges are SVG paths in world coordinates. Back-edges (target column ≤ source column) are
routed below the row. The layout is recomputed only when flows change.

**Rendering.** Pull the screen frame used by `flows-canvas.tsx` (the component given `pinned` at lines 213
and 290) into `src/project/screen-frame.tsx`, so Flows and Map share it. Map mounts the iframe only for nodes
in view at zoom ≥ 0.15 (JM-11). Accessibility badges and "with fixes" behave as on Flows.

**Canvas switch.** `CanvasId` gains `"map"` with a `Network` icon. `main.tsx` reads `c=map`.

## Slices

### 1a. Graph model and screen kinds
- **Areas:** `flows.ts` (types plus `screenGraph`), `src/projects/aspra/flows.ts` (explicit `kind` on its
  sheets), and unit tests.
- **Prerequisite:** T0 (Vitest and the fixture).
- **End condition:** `screenGraph(fixture)` returns the expected nodes, edges, gaps and coverage.
  A dev-only log (or test) of `screenGraph(aspra)` lists every merged node, and someone has reviewed it.
- **Tests (unit):** shared screen → one node with two `at` entries (JM-1); exit with and without `toScreen`
  (JM-2, JM-3); kind inference vs an explicit kind (JM-4); Provider transitions left out of the coverage
  count (JM-5); a changed `via` → `state: "changed"`.

### 1b. Map canvas
- **Areas:** new `map-canvas.tsx` and `map-layout.ts`, `screen-frame.tsx` (extracted), `canvas-switch.tsx`,
  `main.tsx`.
- **End condition:** `/project.html?p=aspra&c=map` shows the graph. Selecting a node opens the panel (JM-7),
  and F and C work (JM-8).
- **Tests:** unit tests for `layout()` (no overlapping node boxes; every edge ends on a node box).
  **Manual on the dev server:** JM-2, JM-7, JM-8, JM-11. Flows still behaves as before once the frame is
  extracted.

### 1c. Coverage and gaps
- **Areas:** the Map toolbar, a gaps popover, and a stub generator (`gapStub(gap): string`).
- **End condition:** the meter shows Aspra's real numbers. Copying a gap gives a stub that typechecks when
  pasted into `flows.ts`.
- **Tests:** unit tests for `gapStub`. Manual check: paste one stub and run `npm run build`.

### 1d. Search and deep links (all three canvases)
- **Areas:** new `search.tsx` (on `components/ui/command.tsx`), `main.tsx` (one URL scheme parsed in one
  place), `project-canvas.tsx` and `flows-canvas.tsx` (accept a focus from the URL).
- **End condition:** JM-9 and JM-10. Old `#<pageId>` links still open the right page.
- **Tests:** unit tests for `parseLocation()` / `formatLocation()` round-trips, including legacy hashes.
  Manual check: open each link form in a fresh tab.

## Risks

| ID | Risk | Assumption that makes it safe | Check that could disprove it |
|---|---|---|---|
| R1 | The dedupe key merges two different states, or fails to merge the same one | Aspra's titles plus components identify a state | 1a's review of the merged-node list. `mapId` overrides any wrong merge |
| R2 | Too many live iframes make the Map slow | Mounting only visible nodes keeps fewer than ~10 iframes live | Manual pan across the full map at zoom 0.3. Watch the Performance panel for long tasks over 200 ms |
| R3 | Extracting the screen frame breaks Flows | The frame has no hidden coupling to the row layout | Manual Flows check after 1b: locate, pin and a11y badges |

## Docs

Add a "Map" section to `docs/project-canvas.md`: what a node is, kinds, coverage and gaps, keys, the URL
scheme. Add a link from `README.md`.

## Readiness

Pending **D0, D1, D2**. Once they are accepted, the plan is ready to implement within the scope above.
