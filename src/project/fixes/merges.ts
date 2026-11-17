/**
 * Merging: two things that should be one become one, on the canvas first and in the repo when sent.
 *
 * Two scales, one model (pick two, then Use A, Use B, or Pick and choose):
 * - variant: two values of a component's prop (Button's variant "dark" and "sulphur"). The dropped value's uses move
 *   to the one kept; Pick and choose gives the kept one a look made of both (its fill from one, its text colour from
 *   the other…). The canvas shows it at once: the component's frames render with the merge.
 * - component: two components the scan found to be duplicates (same props). One stays, the other's uses point to it;
 *   Pick and choose builds the one kept from aspects of both.
 *
 * Saved in the project (src/projects/<id>/review/merges.json), like the other decisions. Nothing reaches the repo
 * until it is sent (Send to repo).
 */
import { useCallback, useMemo } from "react"
import type { Project } from "@/projects"
import { useStored } from "../model/store"

/* ───────────────────────── the model ───────────────────────── */

/** What a variant's classes do, so a merge can take each from either side. */
export type VariantAspect = "fill" | "text" | "border" | "effects" | "hover"
export const VARIANT_ASPECTS: Array<{ id: VariantAspect; label: string }> = [
  { id: "fill", label: "Fill" },
  { id: "text", label: "Text colour" },
  { id: "border", label: "Border" },
  { id: "effects", label: "Effects" },
  { id: "hover", label: "Hover and press" },
]

/** What two duplicate components can each give the one kept. */
export type ComponentAspect = "colours" | "typography" | "spacing" | "shape"
export const COMPONENT_ASPECTS: Array<{ id: ComponentAspect; label: string; props: string[] }> = [
  { id: "colours", label: "Colours", props: ["color", "background-color", "border-top-color", "border-right-color", "border-bottom-color", "border-left-color"] },
  { id: "typography", label: "Typography", props: ["font-family", "font-size", "font-weight", "line-height", "letter-spacing", "text-transform", "text-align"] },
  { id: "spacing", label: "Spacing", props: ["padding-top", "padding-right", "padding-bottom", "padding-left", "gap", "row-gap", "column-gap", "margin-top", "margin-bottom"] },
  { id: "shape", label: "Shape", props: ["border-top-left-radius", "border-top-right-radius", "border-bottom-left-radius", "border-bottom-right-radius", "border-top-width", "border-right-width", "border-bottom-width", "border-left-width", "border-top-style", "box-shadow"] },
]

export type VariantMerge = {
  kind: "variant"
  /** the component (as the library exports it) and the file it is written in */
  component: string
  file: string
  prop: string
  /** the value that goes */
  from: string
  /** the value kept: its name stays */
  into: string
  /** the prop's default, so a use that gives no value is merged too when "from" is the default */
  defaultValue?: string
  /** use: the kept value's look as it is; pick: a look made of both */
  mode: "use" | "pick"
  /** pick: which side each aspect comes from */
  picks?: Partial<Record<VariantAspect, "from" | "into">>
  /** the classes the kept value ends up with (pick), so the canvas and the repo get the same */
  classes?: string
  at: string
}

export type DuplicateSide = { name: string; file: string; line: number; entry?: string }
export type ComponentMerge = {
  kind: "component"
  /** the component kept (its name and file stay) */
  keep: DuplicateSide
  /** the component that goes: its uses point to the one kept */
  drop: DuplicateSide
  props?: string
  mode: "use" | "pick"
  /** pick: which side each aspect comes from */
  picks?: Partial<Record<ComponentAspect, "keep" | "drop">>
  /** pick: what each aspect is, as measured on the side it comes from (for the brief) */
  values?: Partial<Record<ComponentAspect, Record<string, string>>>
  at: string
}

export type Merge = VariantMerge | ComponentMerge
export type Merges = Record<string, Merge>

export const variantMergeId = (m: Pick<VariantMerge, "component" | "prop" | "from">) => `variant-${m.component}-${m.prop}-${m.from}`.toLowerCase().replace(/[^\w-]+/g, "-")
export const componentMergeId = (a: DuplicateSide, b: DuplicateSide) => `component-${[a.name, b.name].sort().join("-")}`.toLowerCase().replace(/[^\w-]+/g, "-")

/** The merge in a few words: "dark → sulphur", "Line → Row". */
export const mergeLabel = (m: Merge) => (m.kind === "variant" ? `${m.from} → ${m.into}` : `${m.drop.name} → ${m.keep.name}`)
/** The merge in a sentence, for its hover, the Send to repo line and the pull request. */
export function mergeSentence(m: Merge, uses?: number): string {
  if (m.kind === "variant") {
    const look = m.mode === "pick" ? ` with a look made of both (${VARIANT_ASPECTS.filter((a) => m.picks?.[a.id] === "from").map((a) => `${a.label.toLowerCase()} from ${m.from}`).join(", ") || `all from ${m.into}`})` : ""
    return `${m.component}: merge ${m.prop} “${m.from}” into “${m.into}”${look}${uses !== undefined ? `; ${uses} use${uses === 1 ? "" : "s"} move` : ""}`
  }
  const look = m.mode === "pick" ? `, taking ${COMPONENT_ASPECTS.filter((a) => m.picks?.[a.id] === "drop").map((a) => a.label.toLowerCase()).join(", ") || "nothing"} from ${m.drop.name}` : ""
  return `Merge duplicate ${m.drop.name} into ${m.keep.name}${look}: every use of ${m.drop.name} uses ${m.keep.name}, and ${m.drop.name} is removed`
}

/** The merges, saved in the project. */
export function useMerges(project: string) {
  const [stored, setStored] = useStored<Merges>(project, "merges", {})
  const merges = useMemo(() => stored ?? {}, [stored])
  const set = useCallback((id: string, m: Merge | null) => setStored((all) => {
    const next = { ...(all ?? {}) }
    if (m) next[id] = m
    else delete next[id]
    return next
  }), [setStored])
  return { merges, set }
}

/** Merges that touch a component (by its name), and duplicates that touch an entry. */
export const variantMergesOf = (merges: Merges, component: string) => Object.values(merges).filter((m): m is VariantMerge => m.kind === "variant" && m.component === component)
export const componentMergeOf = (merges: Merges, side: { name: string; file: string }) =>
  Object.values(merges).find((m): m is ComponentMerge => m.kind === "component" && [m.keep, m.drop].some((s) => s.name === side.name && s.file === side.file))

/** A short fingerprint of the merges, so frames reload when they change. */
export const mergesKey = (merges: Merges) => {
  const s = JSON.stringify(Object.values(merges).map((m) => [m.kind, mergeLabel(m), m.mode, m.kind === "variant" ? m.classes : "", m.at]).sort())
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Object.keys(merges).length ? (h >>> 0).toString(36) : ""
}

/* ───────────────────────── variants, from the scan ───────────────────────── */

export type VariantInfo = { component: string; file: string; line: number; prop: string; values: Array<{ value: string; cls: string }> }

/** A library component's props with more than one value (the scan reads them from `prop === "x" && "…"`). */
export function variantsOf(project: Project, component: string): VariantInfo[] {
  const lib = ((project.scan as unknown as { libraryButtons?: Array<{ name: string; file: string; line: number; props?: Record<string, Record<string, { cls: string }>> }> }).libraryButtons ?? []).find((b) => b.name === component)
  if (!lib?.props) return []
  return Object.entries(lib.props)
    .filter(([, vals]) => Object.keys(vals).length > 1)
    .map(([prop, vals]) => ({ component, file: lib.file, line: lib.line, prop, values: Object.entries(vals).map(([value, v]) => ({ value, cls: v.cls })) }))
}

/** The library component an entry shows, when it is one with variants. */
export function variantComponentOf(project: Project, entry: { title: string; where?: string }): string | null {
  const file = entry.where?.split(":")[0]
  const lib = (project.scan as unknown as { libraryButtons?: Array<{ name: string; file: string }> }).libraryButtons ?? []
  const hit = lib.find((b) => b.name === entry.title && (!file || b.file === file))
  return hit && variantsOf(project, hit.name).length ? hit.name : null
}

/** Which aspect a class belongs to; null when it is neither side's to give (size, layout: it stays as the kept value has it). */
export function aspectOf(cls: string): VariantAspect | null {
  if (/^(hover|focus|focus-visible|active|group-hover):/.test(cls)) return "hover"
  const c = cls.replace(/^[\w-]+:/, "")
  if (/^bg-/.test(c)) return "fill"
  if (/^text-/.test(c)) return /^text-(xs|sm|base|lg|[2-9]?xl|\[\d|left|right|center|justify|start|end)/.test(c) ? null : "text"
  if (/^(border|ring|outline)(-|$)/.test(c)) return "border"
  if (/^(backdrop-|shadow|opacity-|blur)/.test(c)) return "effects"
  return null
}

/** The classes a picked merge gives the kept value: each aspect from the side chosen, the rest as the kept value has it. */
export function combineClasses(into: string, from: string, picks: Partial<Record<VariantAspect, "from" | "into">>): string {
  const split = (s: string) => s.split(/\s+/).filter(Boolean)
  const out: string[] = []
  for (const c of split(into)) {
    const a = aspectOf(c)
    if (!a || picks[a] !== "from") out.push(c)
  }
  for (const c of split(from)) {
    const a = aspectOf(c)
    if (a && picks[a] === "from") out.push(c)
  }
  return out.join(" ")
}

/** Classes by aspect, to show what each side would give. */
export function aspectClasses(cls: string): Record<VariantAspect, string> {
  const out: Record<VariantAspect, string> = { fill: "", text: "", border: "", effects: "", hover: "" }
  for (const c of cls.split(/\s+/).filter(Boolean)) {
    const a = aspectOf(c)
    if (a) out[a] = `${out[a]} ${c}`.trim()
  }
  return out
}

/* ───────────────────────── duplicates, from the scan ───────────────────────── */

export type DuplicatePair = { id: string; a: DuplicateSide; b: DuplicateSide; props?: string }

/** The pairs the scan found: two components with the same props. */
export function duplicatePairs(project: Project): DuplicatePair[] {
  const groups = (project.scan as unknown as { duplicates?: Array<Array<{ name: string; file: string; line: number; props?: string }>> }).duplicates ?? []
  return groups
    .filter((g) => g.length >= 2)
    .map((g) => {
      const [a, b] = g
      return { id: componentMergeId(a, b), a: { name: a.name, file: a.file, line: a.line }, b: { name: b.name, file: b.file, line: b.line }, props: a.props }
    })
}

/** Props to render a component with, from its props type ("{ label: string; strong?: boolean }"): words for text. */
export function sampleProps(type: string | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const m of (type ?? "").matchAll(/(\w+)(\?)?\s*:\s*([^;}]+)/g)) {
    const [, name, optional, t] = m
    const kind = t.trim()
    if (/^string/.test(kind)) out[name] = name === "value" ? "€ 1,240" : name[0].toUpperCase() + name.slice(1).replace(/([A-Z])/g, " $1").toLowerCase()
    else if (/^number/.test(kind)) out[name] = 3
    else if (/^boolean/.test(kind)) out[name] = !optional
    else if (/^"[^"]+"/.test(kind)) out[name] = kind.match(/^"([^"]+)"/)![1]
  }
  return out
}

/* ───────────────────────── merges on the canvas ───────────────────────── */

const isSide = (e: { where?: string; inPlace?: { component: string } }, s: DuplicateSide) => e.where === `${s.file}:${s.line}` || (!!e.inPlace && e.inPlace.component === s.name && !!e.where?.startsWith(`${s.file}:`))

/** The merges that touch one card: its variants merged, or its component merged with a duplicate (kept or dropped). */
export function entryMerges(project: Project, merges: Merges, e: { title: string; where?: string; inPlace?: { component: string } }) {
  const component = variantComponentOf(project, e)
  const variant = component ? variantMergesOf(merges, component) : []
  const dup = Object.entries(merges).find(([, m]) => m.kind === "component" && (isSide(e, m.keep) || isSide(e, m.drop))) as [string, ComponentMerge] | undefined
  return {
    ids: [...variant.map((m) => variantMergeId(m)), ...(dup ? [dup[0]] : [])],
    variant,
    view: variant.length ? component! : undefined,
    component: dup?.[1],
    role: dup ? (isSide(e, dup[1].keep) ? ("keep" as const) : ("drop" as const)) : undefined,
  }
}

/** What Claude is asked to do for a duplicate merge, with everything it needs and nothing it has to guess. */
export function componentBrief(m: ComponentMerge): string {
  const lines = [
    `Two components in this repo are duplicates (the same props${m.props ? ` ${m.props}` : ""}): ${m.keep.name} in ${m.keep.file}:${m.keep.line}, and ${m.drop.name} in ${m.drop.file}:${m.drop.line}.`,
    `Keep ${m.keep.name}. Replace every use of ${m.drop.name} with ${m.keep.name} (export it from ${m.keep.file} if it is not exported, and import it where ${m.drop.name} was used), then delete ${m.drop.name}.`,
  ]
  if (m.mode === "use") lines.push(`${m.keep.name} stays exactly as it is.`)
  else {
    const taken = COMPONENT_ASPECTS.filter((a) => m.picks?.[a.id] === "drop")
    lines.push(
      taken.length
        ? `${m.keep.name} keeps its structure and behaviour, but takes its ${taken.map((a) => a.label.toLowerCase()).join(", ")} from ${m.drop.name}. Copy those from ${m.drop.name}'s classes, element for element. Measured on the canvas, ${m.drop.name} renders with:`
        : `${m.keep.name} stays exactly as it is.`,
      ...taken.flatMap((a) => Object.entries(m.values?.[a.id] ?? {}).map(([k, v]) => `- ${a.label.toLowerCase()}: ${k} ${v}`)),
    )
  }
  lines.push("Use the repo's own classes and the theme's tokens. Change nothing else. When done, reply with one sentence listing what you changed.")
  return lines.join("\n")
}
