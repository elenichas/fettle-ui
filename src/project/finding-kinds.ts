/**
 * The kinds of finding a component can have, named the same way everywhere (the card's chips, the notes under it,
 * the Checks tab), so a count on the card can be found again in the panel:
 * - render: the preview throws; nothing else about it can be checked;
 * - a11y: an automated accessibility check failed on the rendered component (contrast, target size, names…);
 * - eye: what the checks can only estimate (small text, text over a photo): a person looks and decides;
 * - code: the source code breaks a design-system rule (shadcn's linter, the consistency check), whatever it renders;
 * - theme: where the code departs from the app's theme, on the Theme entry (scripts/theme.mjs);
 * - review: the scan's other notes on the code (duplicates, missing states…);
 * - info: how the preview was made; nothing to fix.
 */
import type { Note } from "./types"

export type FindingKind = "render" | "a11y" | "eye" | "code" | "theme" | "review" | "info"

export const KINDS: Record<FindingKind, { one: string; many: string; heading: string; hint: string; className: string; dot: string }> = {
  render: { one: "doesn't render", many: "doesn't render", heading: "Doesn't render", hint: "The preview throws an error, so nothing else about it can be checked until it renders.", className: "bg-red-500/15 text-red-600", dot: "bg-red-500" },
  a11y: { one: "accessibility issue", many: "accessibility issues", heading: "Accessibility", hint: "Automated accessibility checks that failed on the rendered component: contrast, target size, names, focus.", className: "bg-red-500/15 text-red-600", dot: "bg-red-500" },
  eye: { one: "to check by eye", many: "to check by eye", heading: "To check by eye", hint: "What the checks can only estimate, like very small text or text over a photo. Look at it and settle it.", className: "bg-amber-500/15 text-amber-700", dot: "bg-amber-500" },
  code: { one: "code lint", many: "code lint", heading: "Code lint", hint: "Rules broken in the component's source code (values off the design tokens, raw colours, inconsistent with its family). Found by reading the code, not by rendering it.", className: "bg-sky-500/10 text-sky-700", dot: "bg-sky-500" },
  theme: { one: "off the theme", many: "off the theme", heading: "Off the theme", hint: "Where the app's code departs from its theme: sizes, radii and colours typed by hand, buttons shaped unlike the library's. One decision for the whole app: align with the theme, or add the value to it.", className: "bg-amber-500/15 text-amber-800", dot: "bg-amber-500" },
  review: { one: "code note", many: "code notes", heading: "Code review notes", hint: "The scan's other notes on the code: duplicates, missing states, hand-written copies.", className: "bg-zinc-100 text-zinc-700", dot: "bg-zinc-400" },
  info: { one: "note", many: "notes", heading: "About this preview", hint: "How the preview was made. Nothing to fix.", className: "bg-zinc-100 text-zinc-600", dot: "bg-zinc-300" },
}

/** The order kinds are listed in: what blocks the rest first. */
export const KIND_ORDER: FindingKind[] = ["render", "a11y", "eye", "code", "theme", "review", "info"]

export function kindOf(n: Note): FindingKind {
  if (n.level === "info") return "info"
  if (/^Accessibility: Renders /.test(n.text)) return "render"
  if (n.text.startsWith("Accessibility: ")) return n.level === "issue" ? "a11y" : "eye"
  if (n.check?.startsWith("lint-") || n.check?.startsWith("consistency-")) return "code"
  if (n.check?.startsWith("theme-")) return "theme"
  return "review"
}

/** How many of each kind, in order, leaving out kinds with none. */
export function countKinds(notes: Note[]): Array<{ kind: FindingKind; n: number }> {
  const counts = new Map<FindingKind, number>()
  for (const x of notes) counts.set(kindOf(x), (counts.get(kindOf(x)) ?? 0) + 1)
  return KIND_ORDER.filter((k) => counts.get(k)).map((kind) => ({ kind, n: counts.get(kind)! }))
}

/** "2 accessibility issues", "3 code lint", "doesn't render". */
export const kindLabel = (kind: FindingKind, n: number) => (kind === "render" ? KINDS.render.one : `${n} ${n === 1 ? KINDS[kind].one : KINDS[kind].many}`)
