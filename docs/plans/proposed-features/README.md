# Project canvas: plans for the reference-inspired features

Status: **Plans 1 and 2 are built** (Map canvas, Audit canvas, agent export; see `docs/project-canvas.md`), so
their plan files are removed. **Plans 3 to 5 are still drafts** with decisions pending. Written 2026-11-13.

These plans extend the **project canvas** (`project.html`, `src/project/*`), the part of motioncn that scans a
repo (today: Aspra, `../arden-house-mobile`) and shows its components and user flows live. The playground
(`index.html`, `src/canvas/*`) is out of scope except where Plan 4 reuses its inspector.

| # | Plan | Inspired by | Builds on | Size |
|---|---|---|---|---|
| 1 | Journey map (built) | Mercury Admin Map (journeys graph, screen kinds, ⌘K, deep links) | `flows.ts`, `flows-canvas.tsx`, `drive.ts`, `untraced()` | M |
| 2 | Audit tab and agent export (built) | Mercury Audit tab and `agent/` data | `review-model.ts`, `routing.tsx`, `decisions.ts`, `consolidate.ts` | M–L |
| 3 | [Change over time and variants](03-change-over-time.md) | @derlukasg (git + experiments map) | `changes.json`, `scan-project.mjs`, `reachOf()`, worktrees in `vite.canvas.ts` | L |
| 4 | [Inspector 2.0](04-inspector.md) | @cabralorenzo "Inspector Interactive Component" (video not viewed, inferred from title) | `preview/main.tsx` inspect/locate modes, `owners.ts`, `lib/a11y.ts`, `manual.ts` | M |
| 5 | [Design parity](05-design-parity.md) | @anamhira (design source of truth at Uber) | live renders, `scan.tokens`, Plan 3's snapshots | M (+ Figma access) |
| 6 | [Multiplayer](06-multiplayer.md) | Figma / Miro (presence, live pointers, shared canvas) | `store.ts` per-record ops, HMR socket, `canvas.tsx` | 6a built; L2 M, L3 L |

## Recommended order

1. **Shared foundation (T0)**: unit-test runner, then
2. **Plan 1, slices 1a–1c**: graph model, screen kinds, Map canvas.
3. **Plan 2, slices 2a–2c**: issue registry, Audit tab, agent export.
4. **Plan 1, slice 1d**: search and deep links. Its search also indexes Plan 2's issues.
5. **Plan 3, slices 3a–3b**: change badges, scan history. Then 3c (before/after) after its spike.
6. **Plan 4**: independent of 1–3; can run in parallel with any of them.
7. **Plan 5**: needs Plan 3c's snapshots and a Figma access decision.
8. **Plan 3d (variants and metrics)**: last; blocked on a repo that has flags (Aspra has none).

## Shared foundation (T0): checks

What the repo has today (read from `package.json` and `.github/workflows/ci.yml`):

- `npm run build`: registry generation, `tsc -b` typecheck, `vite build`. CI runs it on every push and PR.
- `npm run registry:verify` (= `npm test`): playground registry items only.
- **No unit-test runner and no E2E harness.** The Playwright visual tests were removed in `2ea9162`.
- CI cannot exercise the project canvas: the scanned repo is not checked out there, and `vite.config.ts` drops
  `project.html` from the build when no project repo is present.

Most new logic in these plans is pure functions over `Project` data (graph building, issue ids, priority,
reach of a change). Those need unit tests.

**T0 slice (proposed, needs decision D0):**

- Add Vitest as a devDependency, with `npm run test:unit`. Leave `npm test` as is.
- Add `src/project/__fixtures__/project.ts`: a small hand-written `Project` (5 components, 2 flows, 1 shared
  screen, 1 untraced transition, findings of each kind). Tests don't depend on Aspra's scan, which changes on
  every rescan.
- Add the unit step to CI.
- End condition: `npm run test:unit` runs one passing test against the fixture locally and in CI.

**E2E gap:** no browser harness. Each plan lists manual checks on the dev server (`npm run dev`, then
`/project.html?p=aspra`). If we want them automated, the follow-up is Playwright against the dev server with
Aspra checked out. That only works locally, not in CI as it stands. Not part of T0.

## Decisions

| ID | Decision | Options | Recommendation | Status |
|---|---|---|---|---|
| D0 | Unit-test runner | Vitest / node:test + tsx / none | Vitest (Vite-native, reads the `@/` alias) | done |
| D1 | Map vs Flows rows | Map replaces rows / Map is a third canvas / toggle inside Flows | Third canvas. Rows stay the authoring view | done |
| D2 | Graph layout | Hand-written layered layout / `elkjs` / `dagre` | Hand-written first (≈40 screens, mostly linear); revisit past ~150 nodes | done |
| D3 | Priority rubric | Mercury's impact → P1–P4 grid / severity only | Mercury's grid (see Plan 2) | done |
| D4 | Where the agent export goes | Built in the browser and written by a dev-server route to `exports/<id>/agent/` / a CLI `npm run export <id>` / both | The browser plus the route first: only the browser has the live a11y results. CLI later (static findings only) | done |
| D5 | Scan history storage | Committed `src/projects/<id>/scans/` / gitignored `.canvas/scans/` | Committed. History is the point, and the files are small (~40 KB each) | pending |
| D6 | Before/after rendering | Live render from a worktree / screenshots saved per scan | Spike first (3c). Fall back to screenshots | pending |
| D7 | Metrics source | Local `metrics.json` / Amplitude / PostHog | Local file first. Adapters only for a real repo with analytics | pending |
| D8 | Figma access | Figma MCP used by an agent (needs authorizing) / REST token on the dev server / manual PNG import | Manual PNGs first, then the MCP agent workflow | pending |
| D9 | Inspector reach | Project canvas only / also replace the playground's `A11yInspector` | Project canvas only | pending |

## Documentation gap

`README.md` documents only the playground. The project canvas (`npm run scan`, `project.html?p=<id>`,
Components and Flows canvases, Apply in repo) isn't documented anywhere. Every plan below adds its section to
a new `docs/project-canvas.md`, which the first slice to land creates and the README links to.

## Readiness

**Pending decisions D0–D9.** Plans 1 and 2 are ready to implement once D0–D4 are accepted, and Plan 4 once D0
and D9 are. Plan 3 needs D5
and D6, plus the spike in 3c. Plan 5 needs D8. Plan 3d is blocked on a repo with feature flags or analytics.
None of these plans grants permission to implement.
