/**
 * A small hand-written project for unit tests: tests must not depend on a real scan, which changes with every
 * rescan. Seven components, two flows that share their first screen, one untraced transition, one transition that
 * moved in the repo, and findings of each kind.
 *
 *   browse: Home ─Open details─▶ Details ─Share─▶ Share sheet
 *   share:  Home ─Share─────────▶ Share sheet ─Done─▶ Sent (its call is gone from the repo: "changed")
 *           exits: Share sheet → browse/details (on the canvas), Share sheet → "Print dialog" (not on the canvas)
 */
import type { Project } from "@/projects"
import type { Flow } from "../canvases/flows/flows"
import type { Page } from "../model/types"

const APP = "src/app.tsx"
const HOME = "src/screens/home.tsx"
const DETAILS = "src/screens/details.tsx"

export const flows: Flow[] = [
  {
    id: "browse",
    title: "Browse and share",
    goal: "Open an item and share it.",
    screens: [
      { id: "home", title: "Home", base: "screen-app", drive: [], component: "Home" },
      { id: "details", title: "Details", base: "screen-app", drive: ["Open details"], component: "Details", action: "Tap “Open details”", via: { file: HOME, call: 'setView("details")' } },
      { id: "share", title: "Share", base: "screen-app", drive: ["Open details", "Share"], component: "ShareSheet", action: "Tap “Share”", via: { file: DETAILS, call: "setShareOpen(true)" } },
    ],
  },
  {
    id: "share",
    title: "Share from home",
    goal: "Share straight from the home screen.",
    screens: [
      // the same screen as browse/home: same start, same presses
      { id: "start", title: "Home", base: "screen-app", drive: [], component: "Home" },
      // the same screen as browse/share, reached in fewer presses: the map keeps this drive
      { id: "sheet", title: "Share", base: "screen-app", drive: ["Share"], component: "ShareSheet", action: "Tap “Share”", via: { file: HOME, call: "setShareOpen(true)" } },
      { id: "sent", title: "Sent", base: "screen-app", drive: ["Share", "Send"], component: "ShareSheet", action: "Tap “Send”", via: { file: HOME, call: "setSent(true)" }, kind: "confirmation" },
    ],
    exits: [
      { from: "sheet", label: "See the item", to: "Details", toScreen: "browse/details" },
      { from: "sheet", label: "Print", to: "Print dialog (not on the canvas)" },
    ],
  },
]

const nav = [
  { call: 'setView("details")', file: HOME, line: 12, inside: "Home" },
  { call: "setShareOpen(true)", file: DETAILS, line: 20, inside: "Details" },
  { call: "setShareOpen(true)", file: HOME, line: 30, inside: "Home" },
  // not cited by any flow: a gap
  { call: 'setView("settings")', file: HOME, line: 40, inside: "Home" },
  // the same transition written twice in one file: one gap, not two
  { call: 'setView("settings")', file: HOME, line: 44, inside: "Home" },
  // inside a provider: not a place the user moves, so not counted
  { call: "setSignedIn(true)", file: APP, line: 8, inside: "AuthProvider" },
]

const components = [
  { name: "App", file: APP, line: 1, exported: true, library: false, props: "" },
  { name: "AuthProvider", file: APP, line: 5, exported: false, library: false, props: "" },
  { name: "Home", file: HOME, line: 3, exported: true, library: false, props: "" },
  { name: "Details", file: DETAILS, line: 3, exported: true, library: false, props: "" },
  { name: "ShareSheet", file: "src/sheets/share.tsx", line: 3, exported: true, library: false, props: "" },
  { name: "Card", file: "src/ui/card.tsx", line: 1, exported: true, library: true, props: "" },
  { name: "Button", file: "src/ui/button.tsx", line: 1, exported: true, library: true, props: "" },
]

const usage = [
  { name: "Home", file: APP, line: 20, inside: "App" },
  { name: "Details", file: APP, line: 21, inside: "App" },
  { name: "ShareSheet", file: APP, line: 22, inside: "App" },
  { name: "Card", file: HOME, line: 15, inside: "Home" },
  { name: "Card", file: DETAILS, line: 15, inside: "Details" },
  { name: "Button", file: HOME, line: 16, inside: "Home" },
  { name: "Button", file: DETAILS, line: 16, inside: "Details" },
  { name: "Button", file: "src/sheets/share.tsx", line: 9, inside: "ShareSheet" },
  { name: "Button", file: "src/ui/card.tsx", line: 9, inside: "Card" },
]

export const pages: Page[] = [
  {
    id: "components",
    title: "Components",
    kind: "library",
    blurb: "",
    sections: [
      {
        title: "Library",
        entries: [
          {
            id: "button",
            title: "Button",
            where: "src/ui/button.tsx:1",
            confidence: "rendered",
            findings: [
              { level: "issue", text: "13 hard-coded colours (#ff00cc, #00ff00, #123456) instead of brand tokens." },
              { level: "warn", text: "2 inline style objects: styling the scanner and theme cannot see." },
            ],
          },
          {
            id: "card",
            title: "Card",
            where: "src/ui/card.tsx:1",
            confidence: "rendered",
            findings: [
              { level: "issue", text: "2 hard-coded colours (#ffffff, #000000) instead of brand tokens." },
              { level: "issue", text: "Text at 10, 11px, under the 12px minimum for readability." },
              { level: "info", text: "Used on two screens." },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "screens",
    title: "Screens",
    kind: "library",
    blurb: "",
    sections: [
      {
        title: "Screens",
        entries: [
          { id: "home", title: "Home", where: `${HOME}:3`, confidence: "rendered", findings: [{ level: "issue", text: "The submit button has no disabled state while sending." }] },
          {
            id: "details",
            title: "Details",
            where: `${DETAILS}:3`,
            confidence: "rendered",
            findings: [
              { level: "warn", text: "Fixed width of 420px: it scrolls sideways on a phone." },
              { level: "issue", text: "1 hard-coded colour (#ff0000) instead of brand tokens." },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "review",
    title: "Review",
    kind: "review",
    blurb: "",
    sections: [{ title: "Duplicates", entries: [{ id: "share-sheet", title: "ShareSheet", where: "src/sheets/share.tsx:3", confidence: "assumed", findings: [{ level: "warn", text: "Two hand-written copies of the same sheet header." }] }] }],
  },
]

export const project = {
  manifest: { id: "fixture", name: "Fixture", summary: "", pages, themes: [{ id: "default", name: "Default", vars: {} }] },
  scan: {
    project: "fixture",
    repo: "../fixture",
    commit: "abc1234",
    scannedAt: "2026-11-01T00:00:00.000Z",
    components,
    usage,
    navigation: nav,
    rawButtons: [],
    libraryButtons: [],
    duplicates: [],
  },
  changes: { from: null, to: "abc1234", at: "2026-11-01T00:00:00.000Z", commits: [], changedFiles: [], added: [], removed: [] },
  config: { id: "fixture", name: "Fixture", repo: "../fixture", library: ["src/ui/button.tsx", "src/ui/card.tsx"] },
  flows,
  previews: async () => {
    throw new Error("no previews in tests")
  },
} as unknown as Project
