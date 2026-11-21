/**
 * The issue types the canvas fixes, and the one route each takes. It covers a few types well rather than
 * everything loosely: anything else is a note to settle or to change with written instructions.
 *
 * Routes:
 * - autofix: rules carry out a written policy (src/project/fixes/policies.ts). Instant, predictable, every change listed.
 * - ai: the fix changes how code behaves, or needs a choice the rules cannot make. AI fix, guided by the policies.
 * - consolidate: copies of library components; decided as a plan, applied as one change.
 * - edit: one visual property to change (a colour, a size, a corner): quicker by hand in the Edit tab than by asking
 *   Claude. It is where a type goes when the rules have nothing to change for it (its `byHand`).
 * - name: a control with no accessible name. A person says what it does, and that is written as its label. No AI.
 * - eye: only a person can tell (text over a photo the scan can only estimate). Autofix may still help (scrims).
 */
import type { Note } from "../model/types"
import { SOFT } from "@/lib/tones"

export type Route = "autofix" | "ai" | "edit" | "name" | "consolidate" | "eye"
export type IssueType = { id: string; title: string; route: Route; policies: string[]; /** when the rules cannot act: a small visual change a person makes in the Edit tab, not a job for AI */ byHand?: boolean; match: (n: Note) => boolean }

const t = (n: Note) => n.text
const live = (n: Note) => t(n).startsWith("Accessibility: ")
const overPhoto = (n: Note) => n.level === "warn" && /contrast/i.test(t(n))

const lint = (rule: string) => (n: Note) => n.check === `lint-${rule}`

export const ISSUES: IssueType[] = [
  // where the code departs from the theme (scripts/theme.mjs), on the Theme entry: aligned across the whole app by
  // rules, as the policies say (theme-align.ts); what the rules cannot decide is left for a person
  { id: "theme-drift", title: "Off the theme", route: "autofix", policies: ["type-size", "shape", "colour-tokens"], byHand: true, match: (n) => !!n.check?.startsWith("theme-") },
  // the consistency check (scripts/consistency.mjs): a family member that differs from the rest
  { id: "consistency", title: "Inconsistent with its family", route: "autofix", policies: ["consistency"], byHand: true, match: (n) => !!n.check?.startsWith("consistency-") },
  // shadcn's design-system linter (src/project/model/lint.ts): typed by its rule, not by its wording
  { id: "lint-colours", title: "Raw palette colours", route: "autofix", policies: ["colour-tokens"], byHand: true, match: lint("no-raw-colors") },
  { id: "lint-arbitrary", title: "Arbitrary values", route: "autofix", policies: ["shape", "type-size"], byHand: true, match: lint("no-arbitrary-values") },
  { id: "lint-inline", title: "Inline styles", route: "autofix", policies: ["theme-alignment"], match: lint("no-inline-styles") },
  // a class naming a colour the theme does not declare (often on a state you cannot click: focus, hover): the code has
  // to change, to one of the theme's colours, or the theme gains the colour; Claude picks the right one for the job
  { id: "lint-unknown", title: "Colours the theme doesn't have", route: "ai", policies: ["colour-tokens"], match: lint("no-unknown-classes") },
  { id: "lint-restyle", title: "Library components restyled", route: "ai", policies: ["consolidation"], match: lint("no-restyle") },
  // one of the theme's button styles (src/preview/button-style.ts): a library button restyled bare gets its variant
  // back by rule; a hand-written one that matches no variant is changed to the nearest by hand, or settled
  { id: "button-style", title: "The theme's button styles", route: "autofix", policies: ["theme-alignment"], byHand: true, match: (n) => /^Accessibility: Button style /.test(t(n)) },
  // the render check against the theme (src/preview/theme-check.ts): a value a hair off a token is the token typed by
  // hand (the rules write the token); one further off, or none close, needs a choice
  { id: "theme-value", title: "Values typed by hand", route: "autofix", policies: ["colour-tokens", "type-size", "shape"], byHand: true, match: (n) => /^Accessibility: Theme value .* is almost /.test(t(n)) },
  { id: "theme-value-near", title: "Values off the theme", route: "ai", policies: ["theme-alignment", "colour-tokens"], match: (n) => /^Accessibility: Theme value /.test(t(n)) },
  { id: "photo", title: "Text or icons over photos", route: "eye", policies: ["photo-text"], match: (n) => live(n) && overPhoto(n) },
  { id: "contrast", title: "Contrast", route: "autofix", policies: ["text-contrast", "translucent-text", "glass-surface"], byHand: true, match: (n) => /contrast/i.test(t(n)) },
  { id: "target", title: "Touch targets", route: "autofix", policies: ["touch-target"], byHand: true, match: (n) => /target size|touch target|44px|are \d+px, under|\d+px tall/i.test(t(n)) },
  { id: "type", title: "Type sizes", route: "autofix", policies: ["type-size"], byHand: true, match: (n) => /^Accessibility: Font |12px minimum|type scale|pixel sizes|text at \d/i.test(t(n)) },
  // An app with several themes: a component that sits outside its theme's scope, or borrows another theme's colours.
  { id: "theme", title: "Theme scope", route: "ai", policies: ["colour-tokens", "theme-alignment"], match: (n) => /^Accessibility: Theme |another theme's colours|outside [^ ]+ ?(scope|so the)|theme's variables do not reach|none of the [\w ]+ theme's variables/i.test(t(n)) },
  { id: "tokens", title: "Colours, radii and spacing off the theme", route: "autofix", policies: ["colour-tokens", "shape", "theme-alignment"], byHand: true, match: (n) => /hard-coded|inline style|tokens?\b|radi(us|i)|own font|rgb values|rounded-|colours? not in the/i.test(t(n)) },
  // (two kinds, so Autofix on one never does the other: alt text on images, buttons for clickable boxes)
  { id: "media", title: "Images without alt text", route: "autofix", policies: ["images"], match: (n) => /alt text/i.test(t(n)) },
  { id: "clickable", title: "Clickable divs", route: "autofix", policies: ["touch-target"], match: (n) => /clickable div/i.test(t(n)) },
  { id: "fits", title: "Wider than the screen", route: "ai", policies: [], match: (n) => /^Accessibility: Fits the screen /.test(t(n)) },
  { id: "scroll", title: "Scrolling areas", route: "autofix", policies: ["scroll-region"], match: (n) => /scrolls but can't be reached|scrollable/i.test(t(n)) },
  // axe-core's rules one attribute fixes (server/autofix/axe-attrs.ts)
  { id: "axe-attrs", title: "Tab order, ids and ARIA attributes", route: "autofix", policies: ["keyboard"], match: (n) => /^axe\/(tabindex|duplicate-id|aria-(valid-attr|valid-attr-value|allowed-attr|prohibited-attr)$)/.test(n.rule ?? "") || /^Accessibility: (Positive tabindex|Duplicate id|Unknown ARIA attribute|Invalid ARIA attribute value|ARIA attribute not allowed here) /.test(t(n)) },
  { id: "names", title: "Controls without a name", route: "name", policies: ["keyboard"], match: (n) => /Accessible name missing/i.test(t(n)) },
  // a radio group or tab list with a Tab stop per option: the rules make it one stop when it has the usual shape
  // (server/autofix/roving.ts); when they cannot, the panel offers AI fix instead
  { id: "roving", title: "One Tab stop per group", route: "autofix", policies: ["keyboard"], match: (n) => /^Accessibility: Keyboard \d+ Tab stops on (radio group|tab list)/.test(t(n)) },
  { id: "keyboard", title: "Keyboard and names", route: "ai", policies: ["keyboard"], match: (n) => /Tab stops?|tab stop|Focus |dialog|\bARIA\b|Accessible name|arrow-key|radiogroup|keyboard|focus/i.test(t(n)) },
  { id: "states", title: "Missing states", route: "ai", policies: ["disabled-state"], match: (n) => /disabled|loading|pending|state\b|states\b/i.test(t(n)) },
  // the rest of what axe-core finds (labels, heading order, lists, controls inside controls) needs judgment
  { id: "axe", title: "Structure and labels", route: "ai", policies: ["keyboard"], match: (n) => !!n.rule?.startsWith("axe/") },
  { id: "duplicates", title: "Duplicates", route: "consolidate", policies: ["consolidation"], match: (n) => /duplicate|cop(y|ies)|hand-written|written by hand|same props|merge into|surface styles/i.test(t(n)) },
]

/** The issue type of a finding, or null: outside version 1's scope (settle it, or change it with written instructions). */
export const issueOf = (n: Note): IssueType | null => ISSUES.find((i) => i.match(n)) ?? null

export const ROUTE: Record<Route | "other", { label: string; className: string; hint: string }> = {
  autofix: { label: "Autofix", className: SOFT.info, hint: "Runs now: the rules fix this, following the project's policies (no AI, can be undone). What it fixed moves to Fixed in this list, where each fix can be taken back." },
  ai: { label: "AI fix", className: SOFT.brand, hint: "Opens the AI fix tab, with these findings ready to send: it changes how the code behaves, so Claude does it, guided by the policies." },
  edit: { label: "Edit", className: SOFT.neutral, hint: "A small visual change (a colour, a size, a corner): open the Edit tab, click the element and change it yourself. It is checked as you go. No AI." },
  name: { label: "Name it", className: SOFT.info, hint: "A screen reader announces this as just “button”. Say what it does, and that is written as its label. No AI; it can be undone." },
  consolidate: { label: "Consolidate", className: SOFT.brand, hint: "Copies of a library component: decide a plan, then apply it." },
  eye: { label: "Check by eye", className: SOFT.warning, hint: "Over a photo the scan can only estimate. Autofix strengthens scrims; then look and settle it." },
  other: { label: "No automatic fix", className: SOFT.neutral, hint: "Neither Autofix nor AI fix covers this kind. If it is real, describe the change in the AI fix tab (written instructions); if not, Settle it." },
}
