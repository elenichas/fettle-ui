/**
 * The issue types the canvas fixes, and the one route each takes. It covers a few types well rather than
 * everything loosely: anything else is a note to settle or to change with written instructions.
 *
 * Routes:
 * - autofix: rules carry out a written policy (src/project/policies.ts). Instant, predictable, every change listed.
 * - ai: the fix changes how code behaves, or needs a choice the rules cannot make. AI fix, guided by the policies.
 * - consolidate: copies of library components; decided as a plan, applied as one change.
 * - eye: only a person can tell (text over a photo the scan can only estimate). Autofix may still help (scrims).
 */
import type { Note } from "./types"

export type Route = "autofix" | "ai" | "consolidate" | "eye"
export type IssueType = { id: string; title: string; route: Route | "other"; policies: string[]; match: (n: Note) => boolean }

const t = (n: Note) => n.text
const live = (n: Note) => t(n).startsWith("Accessibility: ")
const overPhoto = (n: Note) => n.level === "warn" && /contrast/i.test(t(n))

const lint = (rule: string) => (n: Note) => n.check === `lint-${rule}`

export const ISSUES: IssueType[] = [
  // where the code departs from the theme (scripts/theme.mjs), on the Theme entry: one decision for the whole app
  // (snap to the theme, or add the value to it), changed with written instructions until a fix across files exists
  { id: "theme-drift", title: "Off the theme", route: "other", policies: ["type-size", "shape", "colour-tokens"], match: (n) => !!n.check?.startsWith("theme-") },
  // the consistency check (scripts/consistency.mjs): a family member that differs from the rest
  { id: "consistency", title: "Inconsistent with its family", route: "autofix", policies: ["consistency"], match: (n) => !!n.check?.startsWith("consistency-") },
  // shadcn's design-system linter (src/project/lint.ts): typed by its rule, not by its wording
  { id: "lint-colours", title: "Raw palette colours", route: "autofix", policies: ["colour-tokens"], match: lint("no-raw-colors") },
  { id: "lint-arbitrary", title: "Arbitrary values", route: "autofix", policies: ["shape", "type-size"], match: lint("no-arbitrary-values") },
  { id: "lint-inline", title: "Inline styles", route: "autofix", policies: ["theme-alignment"], match: lint("no-inline-styles") },
  { id: "lint-restyle", title: "Library components restyled", route: "ai", policies: ["consolidation"], match: lint("no-restyle") },
  { id: "photo", title: "Text or icons over photos", route: "eye", policies: ["photo-text"], match: (n) => live(n) && overPhoto(n) },
  { id: "contrast", title: "Contrast", route: "autofix", policies: ["text-contrast", "translucent-text", "glass-surface"], match: (n) => /contrast/i.test(t(n)) },
  { id: "target", title: "Touch targets", route: "autofix", policies: ["touch-target"], match: (n) => /target size|touch target|44px|are \d+px, under|\d+px tall/i.test(t(n)) },
  { id: "type", title: "Type sizes", route: "autofix", policies: ["type-size"], match: (n) => /^Accessibility: Font |12px minimum|type scale|pixel sizes|text at \d/i.test(t(n)) },
  // An app with several themes: a component that sits outside its theme's scope, or borrows another theme's colours.
  { id: "theme", title: "Theme scope", route: "ai", policies: ["colour-tokens", "theme-alignment"], match: (n) => /^Accessibility: Theme |another theme's colours|outside [^ ]+ ?(scope|so the)|theme's variables do not reach|none of the [\w ]+ theme's variables/i.test(t(n)) },
  { id: "tokens", title: "Colours, radii and spacing off the theme", route: "autofix", policies: ["colour-tokens", "shape", "theme-alignment"], match: (n) => /hard-coded|inline style|tokens?\b|radi(us|i)|own font|rgb values|rounded-|colours? not in the/i.test(t(n)) },
  { id: "media", title: "Images and clickable divs", route: "autofix", policies: ["images"], match: (n) => /alt text|clickable div/i.test(t(n)) },
  { id: "fits", title: "Wider than the screen", route: "ai", policies: [], match: (n) => /^Accessibility: Fits the screen /.test(t(n)) },
  { id: "scroll", title: "Scrolling areas", route: "autofix", policies: ["scroll-region"], match: (n) => /scrolls but can't be reached|scrollable/i.test(t(n)) },
  { id: "keyboard", title: "Keyboard and names", route: "ai", policies: ["keyboard"], match: (n) => /Tab stops?|tab stop|Focus |dialog|\bARIA\b|Accessible name|arrow-key|radiogroup|keyboard|focus/i.test(t(n)) },
  { id: "states", title: "Missing states", route: "ai", policies: ["disabled-state"], match: (n) => /disabled|loading|pending|state\b|states\b/i.test(t(n)) },
  { id: "duplicates", title: "Duplicates", route: "consolidate", policies: ["consolidation"], match: (n) => /duplicate|cop(y|ies)|hand-written|written by hand|same props|merge into|surface styles/i.test(t(n)) },
]

/** The issue type of a finding, or null: outside version 1's scope (settle it, or change it with written instructions). */
export const issueOf = (n: Note): IssueType | null => ISSUES.find((i) => i.match(n)) ?? null

export const ROUTE: Record<Route | "other", { label: string; className: string; hint: string }> = {
  autofix: { label: "Autofix", className: "bg-sky-500/10 text-sky-700", hint: "Runs now: the rules fix this, following the project's policies (no AI, can be undone). Then compare and approve the result in Actions." },
  ai: { label: "AI fix", className: "bg-fuchsia-500/10 text-fuchsia-700", hint: "Opens AI fix in Actions, with these findings ready to send: it changes how the code behaves, so Claude does it, guided by the policies." },
  consolidate: { label: "Consolidate", className: "bg-violet-500/10 text-violet-700", hint: "Copies of a library component: decide a plan, then apply it." },
  eye: { label: "Check by eye", className: "bg-amber-500/15 text-amber-800", hint: "Over a photo the scan can only estimate. Autofix strengthens scrims; then look and settle it." },
  other: { label: "No automatic fix", className: "bg-zinc-100 text-zinc-600", hint: "Neither Autofix nor AI fix covers this kind. If it is real, describe the change in Actions (written instructions); if not, Settle it." },
}
