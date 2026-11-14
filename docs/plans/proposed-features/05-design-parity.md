# Plan 5: Design parity

**Outcome.** The canvas answers the question @anamhira describes from Uber: *does the shipped app match the
design?* Each screen and component can carry a design reference. You compare it with the live render and
sign it off. The canvas then tells you when code changes after sign-off, or when design tokens and code
tokens drift apart. That replaces the weekly "check engineering matched Figma" meeting with a drift report.

**Scope.**
- New `src/projects/<id>/design.json` and `design/` images.
- A `/__canvas/design` route in `vite.canvas.ts`.
- Compare views on Map, Flows and Components.
- Sign-off records.
- A token-drift checker.
- A Figma connection (D8).
- Docs.

**Out of scope:** editing Figma from the canvas, and turning Figma into code (that is the Figma
design-to-code workflow, separate from this).

## What exists (inspected)

- Screens and specimens are live iframes. The live render is already the "truth" side.
- `scan.tokens` holds the code's tokens (name and value) from the repo's `:root`. `manifest.themes` hold
  overrides.
- Decisions per entry persist (`decisions.ts`); sign-off can follow the same pattern.
- There are no design references and no Figma link anywhere in the project data.
- The **Figma MCP server is not authorized** in this environment (`plugin:figma:figma` needs authentication).
  Also, a browser page can't call MCP tools. Any Figma pull has to come from an agent or from a dev-server
  route with a token.
- The variables endpoint of Figma's REST API is limited to Enterprise plans. This comes from Figma's API
  docs as I know them; **verify it before choosing D8**. The MCP `get_variable_defs` tool works per node on
  any plan.

## Acceptance criteria

| ID | Criterion | Basis |
|---|---|---|
| DP-1 | Dropping a PNG or WebP (≤ 10 MB) on a selected screen or component stores it in `src/projects/<id>/design/<key>.<ext>` and records it in `design.json`, with its viewport and source. Other files are rejected with a message | D8 (manual first) |
| DP-2 | **Compare** has three modes: side by side; onion skin (design over live, with an opacity slider); and **difference** (design over live with `mix-blend-mode: difference`, so matching pixels go black). Live stays interactive in side-by-side mode | Pixel comparison without screenshots |
| DP-3 | The design image scales to the frame's width. An x/y nudge (arrow keys, Shift ×10) is saved per reference | Alignment |
| DP-4 | **Sign off "matches design"** on a screen or component records the commit, date and note | Weekly QA replaced |
| DP-5 | When a component in a signed-off screen changes after its sign-off commit, the screen shows **Re-check against design** (using Plan 3a's reach) | @anamhira: "what the app truly looks like" |
| DP-6 | The **Drift** panel lists every screen and component: no design, design but not signed off, signed off, or needs re-check. It shows counts and links | Drift report |
| DP-7 | Importing a design-tokens JSON (W3C DTCG format, or a Tokens Studio export) compares it with `scan.tokens`. It reports tokens only in design, only in code, and with different values (colours compared after normalizing to RGBA) | Token drift |
| DP-8 | Token drift and re-check states become issues (checks `token-drift` and `design-recheck`) in Plan 2's registry and export | One place for findings |
| DP-9 | (After D8) Pasting a Figma frame link on a screen fetches its image into `design/` and records `{ fileKey, nodeId }`. **Refresh** re-fetches it. A missing or invalid token gives a clear error | Figma link |

## Design

```jsonc
// src/projects/<id>/design.json
{
  "refs": {
    "map:today:today": { "image": "design/today.webp", "viewport": "phone", "nudge": [0, 0],
                          "source": { "kind": "upload" } /* or { kind: "figma", fileKey, nodeId, fetchedAt } */ },
    "entry:button":    { "image": "design/button.png", "viewport": null, "nudge": [0, 0], "source": { "kind": "upload" } }
  },
  "signoff": { "map:today:today": { "commit": "43bdc14", "at": "2026-11-13T…", "note": "" } },
  "tokens": { "file": "design/tokens.json", "importedAt": "…" }
}
```

- Keys use Plan 1's node ids for screens and entry ids for components. Without Plan 1, the key is the Flows
  screen key.
- `design.json` is committed, so sign-off is shared through git, like scans.
- The route accepts `PUT /__canvas/design?project=&key=` with an image body:
  - it checks the MIME type and magic bytes, the size, and the key against `^[\w:.-]+$`;
  - it writes only inside `src/projects/<id>/design/`.

## Slices

### 5a. References and compare (DP-1 to DP-3)
- **Areas:** `vite.canvas.ts` (the route), `design.ts` (read and write `design.json`, key helpers),
  `compare-view.tsx`, and the selected-screen panels on Map and Flows plus the entry panel on Components.
- **Prerequisite:** T0. Plan 1b is optional (it supplies the node keys).
- **End condition:** an uploaded mock of an Aspra screen shows in all three compare modes and stays aligned
  at zoom 0.3 and 1.
- **Tests:** unit tests for the key and path guards, including traversal and a wrong MIME type behind a
  `.png` name; to prove the test works, remove the magic-byte check and confirm it fails. Unit tests for the
  `design.json` read-modify-write. **Manual:** the three modes, nudge persistence, live interaction in
  side-by-side mode.
- **Review trigger:** a file-writing route that takes uploads. It needs a security-focused review.

### 5b. Sign-off and drift (DP-4 to DP-6)
- **Areas:** `design.ts` (sign-off), `drift.ts` (`driftOf(project, design, changes)`, pure), `drift-panel.tsx`.
- **Prerequisite:** 5a, plus Plan 3a's `changedReach` for DP-5.
- **End condition:** sign off a screen, make a scratch commit touching one of its components (in a scratch
  clone, as in Plan 3a), rescan, and the screen shows Re-check.
- **Tests (unit):** `driftOf` on the fixture: each of the four states; a change to a component the screen
  doesn't use leaves it signed off.

### 5c. Token drift (DP-7, DP-8)
- **Areas:** `tokens-diff.ts` (parse DTCG and Tokens Studio, normalize, compare), an import button,
  `issues.ts` (new checks).
- **Prerequisite:** Plan 2a for DP-8.
- **End condition:** importing a sample tokens file with one renamed, one missing and one changed colour
  against Aspra lists exactly those three.
- **Tests (unit):** both formats; colour normalization (hex, rgb, oklch → RGBA); alias tokens
  (`{color.ink}`) resolved before comparing.

### 5d. Figma connection (DP-9): **pending D8**
- **Option 1, REST:** set a `FIGMA_TOKEN` environment variable on the dev server. The route calls the
  images endpoint for a node and saves the result. Token variables need Enterprise (to verify).
- **Option 2, agent:** with the Figma MCP authorized, an agent uses frame links pasted into `design.json` to
  fetch screenshots (and `get_variable_defs` for tokens) and writes the files. The canvas just reads them.
  No secret in the dev server.
- **Recommendation:** Option 2 first. It needs no secret handling, and the canvas already works this way for
  AI fixes. Add Option 1 if teams want one-click refresh in the UI.
- **Tests:** the URL parser for Figma links (file key, `node-id` with `-` or `:`). Manual check with a real
  file once access exists.

### 5e. Pixel score (optional)
A % difference per screen, shown in the Drift panel. Needs rasterized live screens, so it depends on
Plan 3c Option B (snapshots). Not planned further until D6 is settled.

## Risks

| ID | Risk | Assumption that makes it safe | Check that could disprove it |
|---|---|---|---|
| R1 | Difference mode is noisy (anti-aliasing, dynamic data) | It is a visual aid, not a pass/fail gate. Sign-off is a human decision | Manual check on an Aspra screen with sample data |
| R2 | Design images bloat the repo | WebP, ≤ 10 MB cap, a few dozen screens | Check the size after importing a full flow |
| R3 | Upload route abuse | Dev-server only, path and MIME guards | 5a tests plus review |
| R4 | The Figma API plan limits block token sync | Token drift works from imported JSON regardless | Verify the Figma docs before D8 |

## Docs

Add a "Design parity" section to `docs/project-canvas.md`: adding references, compare modes, sign-off,
drift, the token import formats and the Figma setup.

## Readiness

5a to 5c are ready once **D0** is accepted (5b also needs Plan 3a, and 5c's DP-8 needs Plan 2a). 5d is
pending **D8** and Figma access. 5e depends on **D6**.
