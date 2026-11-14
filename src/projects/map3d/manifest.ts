/**
 * The map3d canvas: what its components are, where they live, and what a first review found.
 * Live checks (contrast, targets, names, keyboard) are not written here: the canvas runs them on every render.
 */
import type { Manifest } from "@/project/types"

const BTN = "src/components/button/BottomButton.tsx"
const NAV = "src/components/nav/TopNav.tsx"

export const manifest: Manifest = {
  id: "map3d",
  name: "map3d",
  summary: "Generate a real-world 3D map: choose an area on a map, fetch its buildings, view and export the scene.",
  themes: [{ id: "default", name: "map3d", note: "The repo's own styles", vars: {} }],
  pages: [
    {
      id: "foundations",
      title: "Foundations",
      kind: "library",
      blurb: "The colour constants in src/theme/color.ts, and how much of the UI uses them.",
      sections: [
        {
          title: "Colour",
          entries: [
            {
              id: "tokens",
              title: "Colour constants",
              where: "src/theme/color.ts",
              confidence: "rendered",
              w: 520,
              findings: [{ level: "warn", text: "Four colour constants exist, but components hard-code their own hex values instead (TopNav repeats #5b5d63 and its own BORDER_COLOR)." }],
            },
          ],
        },
      ],
    },
    {
      id: "components",
      title: "Components",
      kind: "library",
      blurb: "The shared components in src/components, with sample content.",
      sections: [
        {
          title: "Actions",
          entries: [
            { id: "next-button", title: "NextButton", where: `${BTN}:12`, confidence: "rendered", w: 420, assumptions: ["Shown in a box: the real one is pinned to the bottom right of the window"] },
            { id: "prev-button", title: "PrevButton", where: `${BTN}:49`, confidence: "rendered", w: 420, assumptions: ["Shown in a box: the real one is pinned to the bottom left of the window"] },
            { id: "button", title: "Button", where: `${BTN}:86`, confidence: "rendered", w: 420 },
            { id: "nav-button", title: "NavButton", where: `${NAV}:128`, confidence: "rendered", w: 420 },
          ],
        },
        {
          title: "Text",
          entries: [
            { id: "title", title: "Title", where: "src/components/text/Title.tsx:4", confidence: "rendered", w: 420, findings: [{ level: "warn", text: "Renders a paragraph, not a heading: screen readers get no page structure." }] },
            { id: "description", title: "Description", where: "src/components/text/Description.tsx:4", confidence: "rendered", w: 420 },
          ],
        },
        {
          title: "Layout",
          entries: [
            { id: "row", title: "Row", where: "src/components/flex/Row.tsx:4", confidence: "rendered", w: 420 },
            { id: "column", title: "Column", where: "src/components/flex/Column.tsx:3", confidence: "rendered", w: 420 },
          ],
        },
        {
          title: "Overlays",
          entries: [
            {
              id: "modal",
              title: "Modal",
              where: "src/components/modal/Modal.tsx:58",
              confidence: "rendered",
              responsive: true,
              findings: [{ level: "issue", text: "Closes only by clicking the backdrop: no Escape, no close button, and focus does not move into the dialog." }],
            },
            { id: "fullscreen-modal", title: "FullscreenModal", where: "src/components/FullscreenModal.tsx:4", confidence: "rendered", responsive: true },
          ],
        },
        {
          title: "Navigation",
          entries: [
            { id: "top-nav", title: "TopNav", where: `${NAV}:23`, confidence: "rendered", responsive: true, assumptions: ["Step 1 (processing), so Options shows"] },
          ],
        },
        {
          title: "Map",
          entries: [
            {
              id: "map",
              title: "MapComponent",
              where: "src/components/map/SelectMap.tsx:123",
              confidence: "assumed",
              responsive: true,
              assumptions: ["OpenStreetMap tiles load from the network"],
              findings: [{ level: "issue", text: "Choosing an area needs a mouse drag or touch: there is no keyboard way to choose one." }],
            },
            {
              id: "building-heights",
              title: "BuildingHeights",
              where: "src/components/map/Processing.tsx:15",
              confidence: "assumed",
              w: 520,
              assumptions: ["Two sample buildings, as the Overpass API returns them"],
              findings: [{ level: "warn", text: "Shows raw tags as JSON and every coordinate: no empty, loaded or error state a person can read." }],
            },
          ],
        },
      ],
    },
    {
      id: "screens",
      title: "Screens",
      kind: "library",
      blurb: "The app at phone, tablet and desktop widths.",
      sections: [
        {
          title: "App",
          entries: [{ id: "screen-app", title: "Choose an area", where: "src/ui/App.tsx:34", confidence: "assumed", responsive: true, inApp: true, assumptions: ["The 3D scene behind the panels is a placeholder"] }],
        },
      ],
    },
    {
      id: "review",
      title: "Review",
      kind: "review",
      blurb: "What needs a decision: the same component written several ways, and what the canvas leaves out.",
      sections: [
        {
          title: "Duplicates to merge · buttons",
          entries: [
            {
              id: "dup-buttons",
              title: "NextButton, PrevButton, Button and NavButton",
              where: `${BTN}:12 · ${BTN}:49 · ${BTN}:86 · ${NAV}:128`,
              confidence: "rendered",
              w: 560,
              findings: [{ level: "issue", text: "Four button components repeat the same styles by hand (copies of one look); only position and padding differ. Merge into one Button with a position prop." }],
            },
          ],
        },
        {
          title: "Not on the canvas",
          entries: [{ id: "nr-three", title: "3D scene", where: "src/three/", confidence: "not-rendered", w: 380, findings: [{ level: "info", text: "A react-three-fiber scene of the chosen area. Flows show a placeholder; it needs the Overpass API to have buildings." }] }],
        },
      ],
    },
  ],
}
