/**
 * Proof that two things look the same: not read from their class names, but measured on both as the browser drew
 * them, side by side in the same frame (src/preview/button-groups.tsx renders the pair and measures it).
 *
 * A hand-written button may be replaced by a library component without anyone looking only when nothing measurable
 * differs: its size, padding, corners, fill, text colour, border, type and shadow. Anything that differs is named,
 * so "use the library's button" is a decision made knowing what changes.
 */

/** The properties measured, grouped under the word a person would use for them. */
export const LOOK_GROUPS: Array<{ label: string; props: string[] }> = [
  { label: "size", props: ["width", "height"] },
  { label: "padding", props: ["padding-top", "padding-right", "padding-bottom", "padding-left"] },
  { label: "corners", props: ["border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius"] },
  { label: "fill", props: ["background-color", "background-image"] },
  { label: "text colour", props: ["color"] },
  { label: "border", props: ["border-top-width", "border-right-width", "border-bottom-width", "border-left-width", "border-top-style", "border-top-color"] },
  { label: "type", props: ["font-family", "font-size", "font-weight", "line-height", "letter-spacing", "text-transform", "text-decoration-line"] },
  { label: "shadow", props: ["box-shadow"] },
  { label: "opacity", props: ["opacity"] },
]
export const LOOK_PROPS = LOOK_GROUPS.flatMap((g) => g.props)
export type Look = Record<string, string>
export type Diff = { group: string; prop: string; before: string; after: string }
export type Proof = {
  /** what it was compared with, as written: <Button variant="dark"> */
  target: string
  identical: boolean
  diffs: Diff[]
}

const px = (v: string) => (/^-?[\d.]+px$/.test(v) ? parseFloat(v) : null)
/** Two values of one property: equal as text, or lengths within a pixel (rounding differs between layouts). */
const sameValue = (prop: string, a: string, b: string) => {
  if (a === b) return true
  const [x, y] = [px(a), px(b)]
  if (x !== null && y !== null) return Math.abs(x - y) <= (prop === "width" || prop === "height" ? 1 : 0.5)
  return false
}

/** What differs between two measured looks. A border colour only counts where there is a border to see. */
export function compareLooks(before: Look, after: Look): Diff[] {
  const noBorder = (l: Look) => ["top", "right", "bottom", "left"].every((s) => (px(l[`border-${s}-width`] ?? "0px") ?? 0) === 0)
  const diffs: Diff[] = []
  for (const g of LOOK_GROUPS)
    for (const prop of g.props) {
      if ((prop === "border-top-color" || prop === "border-top-style") && noBorder(before) && noBorder(after)) continue
      const [a, b] = [before[prop] ?? "", after[prop] ?? ""]
      if (!sameValue(prop, a, b)) diffs.push({ group: g.label, prop, before: a, after: b })
    }
  return diffs
}

/** The differences in a few words: "fill, size (48px → 44px tall)". */
export function describeDiffs(diffs: Diff[]): string {
  const groups = [...new Set(diffs.map((d) => d.group))]
  return groups
    .map((g) => {
      if (g !== "size") return g
      const h = diffs.find((d) => d.prop === "height")
      const w = diffs.find((d) => d.prop === "width")
      const part = (d: Diff | undefined, word: string) => (d ? `${Math.round(parseFloat(d.before))}px → ${Math.round(parseFloat(d.after))}px ${word}` : "")
      return `size (${[part(h, "tall"), part(w, "wide")].filter(Boolean).join(", ")})`
    })
    .join(", ")
}

/**
 * Can a button be measured out of place? Only when its own classes carry its look. One styled from its surroundings
 * (a stylesheet rule like ".toolbar button", no classes of its own) would be drawn bare here, and the comparison
 * would be of something the app never shows.
 */
export const measurable = (cls: string) => cls.split(/\s+/).filter((c) => /^(?:[\w-]+:)*(bg-|text-|border|rounded|h-|size-|p[xytrbl]?-|min-h-|shadow|font-|ring|underline)/.test(c)).length >= 2

export const proofOf = (target: string, before: Look, after: Look): Proof => {
  const diffs = compareLooks(before, after)
  return { target, identical: diffs.length === 0, diffs }
}
