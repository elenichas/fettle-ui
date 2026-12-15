/** Shared shapes for project canvases (a scanned repo shown on its own canvas). */
import type { SpacingScope } from "./spacing-check"

/** How sure the canvas is that a preview looks like the real thing. */
type Confidence = "rendered" | "assumed" | "not-rendered"
export type Level = "issue" | "warn" | "info"
export type Note = {
  level: Level
  text: string
  where?: string
  /** A stable id for what was checked ("hard-coded-colours"), when the source gives one. */
  check?: string
  /** each value behind it and where it is (what is off the theme: scripts/theme.mjs) */
  items?: import("../fixes/theme-align").DriftItem[]
  /** The rule it is (src/project/model/rules), when its source says: "axe/label", "fettle/contrast". */
  rule?: string
  /** How bad it is, when its source says (axe's impact); otherwise worked out from its level (finding-groups.ts). */
  severity?: import("./finding").FindingSeverity
  /** A CSS selector for the element it is about, in the frame (axe's target), so it can be shown. */
  target?: string
}

export type Entry = {
  /** Preview id: matches a key in the project's previews module. */
  id: string
  title: string
  /** Source location, repo-relative: "components/aspra/ui.tsx:45". */
  where?: string
  confidence: Confidence
  /** What the preview had to make up to render (sample data, stubs, missing context). */
  assumptions?: string[]
  findings?: Note[]
  /** Rendered at phone, tablet and desktop widths, at device heights. */
  responsive?: boolean
  /** Width for non-responsive specimens (default 420). */
  w?: number
  /** Not in the repo: a proposal drawn from existing tokens and parts. */
  proposal?: boolean
  /**
   * A screen built from one of the app's own pages: its page file ("src/screens/confirmation.tsx"). What is written
   * in that file belongs to this screen alone, not to a component other screens share.
   */
  pageFile?: string
  /** Rendered inside the whole running app: a fixed copy of one part cannot be swapped in, so Autofix is off. */
  inApp?: boolean
  /**
   * A component that cannot be rendered alone (it is not exported): shown where it lives, on a flow screen,
   * outlined, with the checks limited to it. The screens are tried in order until one shows it.
   */
  inPlace?: { component: string; screens: Array<{ title: string; base: string; drive: string[] }> }
  /** In the code, but nothing in the app renders it (canvases/components/coverage.ts). */
  unused?: boolean
}

export type Section = { title: string; blurb?: string; entries: Entry[] }
/** "library" pages show what exists; the "review" page holds everything that needs a decision. */
export type Page = { id: string; title: string; kind?: "library" | "review"; blurb: string; sections: Section[] }

/**
 * A theme the canvas can show the app in: overrides for the repo's own CSS variables (empty = the repo's theme), and/or
 * attributes set on <html> the way the app switches its own appearance (data-theme="dark"). When a project has
 * several themes with attributes (light and dark), every frame is checked in each of them.
 */
export type ProjectTheme = { id: string; name: string; note?: string; vars: Record<string, string>; attrs?: Record<string, string> }

export type Manifest = {
  id: string
  name: string
  summary: string
  pages: Page[]
  themes: ProjectTheme[]
}

export type Viewport = { id: "phone" | "tablet" | "desktop"; label: string; w: number; h: number }
export const VIEWPORTS: Viewport[] = [
  { id: "phone", label: "Phone", w: 390, h: 844 },
  { id: "tablet", label: "Tablet", w: 768, h: 1024 },
  { id: "desktop", label: "Desktop", w: 1280, h: 800 },
]

export type Decision = "apply-fix" | "approved" | "variant" | "merge" | "deprecate" | "needs-design" | "flag"
export const DECISIONS: Array<{ id: Decision; label: string; hint: string }> = [
  { id: "apply-fix", label: "Apply this fix", hint: "The draft becomes the component; update every place it is used" },
  { id: "approved", label: "Approve", hint: "This is the canonical version" },
  { id: "variant", label: "Keep as variant", hint: "Valid, but a named variant of another component" },
  { id: "merge", label: "Merge", hint: "Replace with the canonical version" },
  { id: "deprecate", label: "Remove", hint: "Delete it and its uses" },
]

/** Messages between the canvas and a preview frame. */
export type ToPreview =
  | { type: "theme"; vars: Record<string, string>; attrs?: Record<string, string> }
  | { type: "manual"; edits: import("./manual").ManualEdit[] }
  /** The Measure tool or the Editor, on or off, and the canvas zoom (labels keep a readable size). */
  | { type: "tool"; tool: import("../../preview/measure").Tool; zoom: number; /** The component, selected when Edit opens. */ root?: string; /** The frame is the fix: it takes your edits (switched on without loading again) */ fix?: boolean; /** The spacing check (Edit): the blueprint on hover, and its findings with fixes */ spacing?: boolean }
  /** Fix a finding of the spacing check (null: all, each with its first fix), with a number or its first. */
  | { type: "spacing-fix"; id: string | null; value?: number }
  | { type: "pick"; selector: string; /** with what is selected (Shift) */ add?: boolean }
  | { type: "locate"; on: boolean }
  | { type: "consolidate"; plan: import("../fixes/consolidate").Plan }
  /** The Variants tab: what is selected, merged and being picked (src/preview/merges.tsx). */
  | ({ type: "variants" } & import("../../preview/merges").VariantsState)
  /** Duplicates: read these computed values of every element, or apply values to elements by path. */
  | { type: "styles-request"; props: string[] }
  | { type: "style-overrides"; rules: Array<{ path: string; styles: Record<string, string> }> }
  /** The component open in the panel: report its layers (model/edit-ops.ts) whenever they change. */
  | { type: "layers-watch"; on: boolean }
  /** A finding pointed at in the Editor: mark its element (null: none). */
  | { type: "mark"; selector: string | null }

/** A component from the repo found around an element on screen, innermost first. */
export type Located = { name: string; file: string; line: number; library: boolean }
/**
 * Where a finding's fix belongs, worked out from who wrote the element:
 * - "component": the markup is `owner`'s own. Fix it there, and every use gets the fix.
 * - "usage": `owner` is a library component, but the caller `via` overrides its classes or places it on a surface
 *   it was not made for. The fix is in `via`.
 */
export type Ownership = { owner?: Located; via?: Located; scope?: "component" | "usage"; why?: string }
export type LiveFinding = {
  what: string
  check: string
  value: string
  level: string
  /** The rule it is ("fettle/contrast", "axe/label"). */
  rule?: string
  /** Set by sources that know (axe's impact): otherwise worked out from its level. */
  severity?: import("./finding").FindingSeverity
  /** The element, as a selector in the frame (axe's target). */
  target?: string
} & Ownership

export type FromPreview =
  | { type: "size"; h: number }
  | { type: "a11y"; issues: number; warnings: number; findings: LiveFinding[] }
  | { type: "driven"; ok: boolean; done: number; wanted?: string }
  /** A flow screen, once reached: what the user can press on it (src/preview/controls.ts). */
  | { type: "controls"; controls: ScreenControls }
  /** Driving to a flow screen: pressing step `at` (from 0) of `of`. */
  | { type: "step"; at: number; of: number }
  | { type: "focus"; found: boolean }
  /** Which of the components asked about (probe=…) are on the screen the frame was driven to. */
  | { type: "probe"; found: string[] }
  | { type: "located"; chain: Located[]; label: string; open: boolean }
  | { type: "error"; message: string }
  | ({ type: "picked" } & import("./manual").Picked)
  /** A change made with the pointer in the Editor (resize, move, text typed in place). */
  | ({ type: "edit" } & import("./manual").EditChange)
  | { type: "layout"; metrics: LayoutMetrics }
  /** The preview finished rendering and checking; blank: nothing on it can be seen (no text, image, fill or border). */
  | { type: "painted"; blank: boolean }
  /** A page app's API calls: answered from recordings, by a live backend, or not at all (no recording for them). */
  | { type: "recordings"; recorded: number; live: number; missing: string[] }
  /** Approved fixes swapped into the running app, and the parts it could not swap (their component is not replaceable). */
  | { type: "swapped"; installed: string[]; missing: string[] }
  /** A variant tile was clicked (the Variants tab). */
  | { type: "variant-click"; value: string }
  /** Every element's computed values, by path from the component's root (merging duplicates). */
  | { type: "styles"; elements: Array<{ path: string; styles: Record<string, string> }> }
  /** What the frame draws of the component, as layers (when asked: layers-watch). */
  | { type: "layers"; layers: import("./edit-ops").EditLayers; draft: boolean }
  /** An element dragged within an auto layout: to be moved to `index` among its parent's other children. */
  | { type: "reorder"; selector: string; parent: string; index: number }
  /** A key pressed in the edit layer that the Editor acts on (delete, duplicate, nudge, select parent…). */
  | { type: "edit-key"; key: string; shift: boolean; meta: boolean; alt: boolean }
  /** The spacing check's findings in what is selected, with their fixes (Edit, the edit layer). */
  | { type: "spacing"; problems: import("../../preview/measure").ProblemView[]; scope: SpacingScope | null }
  /** "Other" pressed on a finding's chip, on the canvas: the number is asked for outside the frame. */

/** A control on a flow screen, as the user meets it: on top, visible. */
export type ScreenControl = {
  name: string
  role: "button" | "link" | "tab" | "menuitem" | "switch" | "checkbox"
  href?: string
  disabled: boolean
  /** Something happens when it is pressed (a handler, a real link). null: cannot tell (not a React app). */
  handler: boolean | null
  /** It takes the user back, closes what is open, or goes home. */
  back: boolean
}
/** What a user can do on a flow screen: read from the running app after the presses, with no AI. */
export type ScreenControls = {
  /** A dialog is open on top: the controls are the dialog's. */
  dialog: boolean
  controls: ScreenControl[]
  /** Text fields the user can fill in. */
  fields: number
  /** Something submits the fields (a submit button, a Save or Continue, Enter in a form). */
  submit: boolean
  /** Navigation stays on screen (a tab bar, a menu of links). */
  nav: boolean
  /** The app is React, so handlers can be read. */
  react: boolean
  /** A step or progress indicator is on screen (Step 2 of 4, a progress bar): Journeys' No progress check. */
  progress?: boolean
}

/** One frame's layout at its width (measured in the preview), used to judge responsiveness across widths. */
export type LayoutMetrics = {
  vw: number
  /** The box around everything with text. */
  content: { left: number; width: number }
  /** Largest and median font size, px. */
  heading: number
  body: number
  /** Longest line in a text block, in characters, and where. */
  maxLine: number
  maxLineText: string
  /** Images shown larger than their resolution. */
  stretched: Array<{ alt: string; ratio: number }>
}
