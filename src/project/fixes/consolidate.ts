/**
 * Consolidation: turning many hand-written buttons into a few library components.
 *
 * The scanner reads every <button> written outside the library: its label, the classes that are always on,
 * the classes that depend on a condition (its states), and the nearest library component. Here they are
 * grouped by type and by look, and the reviewer decides what each becomes. The plan is saved in the project
 * and goes to the repo as a branch (Apply) or through the agent brief.
 */
import { useCallback, useMemo } from "react"
import { readStored, useStored } from "../model/store"
import type { Project } from "@/projects"
import { storageKey } from "@/lib/storage"

export type RawButton = Project["scan"]["rawButtons"][number]
type Look = RawButton["looks"][number]

/** A match's props as plain strings (the scan's JSON types them per button). */
const matchProps = (b: RawButton) => ({ ...(b.match?.props ?? {}) }) as Record<string, string>
export const buttonKey = (b: { file: string; line: number }) => `${b.file}:${b.line}`
export const groupId = (kind: string) => `buttons~${kind.toLowerCase().replace(/\W+/g, "-")}`
export const isGroup = (id: string) => id.startsWith("buttons~")
/** The one change the decisions about hand-written buttons go to the repo as (Send to repo lists it once). */
export const BUTTONS_CHANGE = "buttons~hand-written"
/** The library component a hand-written button would become: the one the scan matched, else the library's button. */
export const libraryFor = (project: Project, b: RawButton): { component: string; props: Record<string, string> } | null => {
  if (b.match) return { component: b.match.component, props: matchProps(b) }
  const lib = (project.scan.libraryButtons as Array<{ name: string }>)[0]
  return lib ? { component: lib.name, props: {} } : null
}

/** What a hand-written button becomes. */
export type Choice =
  /** Use a library component as it is. `variant` names a variant to add to it when none has this look. */
  | { action: "replace"; component: string; props: Record<string, string>; addVariant?: string }
  /** Part of a new library component, as one of its variants. */
  | { action: "new"; name: string; variant: string }
  | { action: "keep" }
  | { action: "remove" }
export type Plan = { choices: Record<string, Choice>; rules: Record<string, string> }
const EMPTY: Plan = { choices: {}, rules: {} }

/** The plan as last loaded or saved (for the export and the brief, which are plain functions). */
export const readPlan = (projectId: string): Plan => ({ ...EMPTY, ...readStored<Plan>(projectId, "consolidation", EMPTY) })
export type Consolidation = ReturnType<typeof useConsolidation>
/** The consolidation plan, saved in the project (src/projects/<id>/review/consolidation.json). */
export function useConsolidation(projectId: string) {
  const [stored, setPlan] = useStored<Plan>(projectId, "consolidation", EMPTY, storageKey("consolidate", projectId))
  const plan = useMemo(() => ({ ...EMPTY, ...stored }), [stored])
  const choose = useCallback(
    (picks: Record<string, Choice | null>) => {
      setPlan((p) => {
        const choices = { ...(p.choices ?? {}) }
        for (const [k, c] of Object.entries(picks)) c ? (choices[k] = c) : delete choices[k]
        return { ...EMPTY, ...p, choices }
      })
    },
    [setPlan],
  )
  const setRule = useCallback((kind: string, text: string) => setPlan((p) => ({ ...EMPTY, ...p, rules: { ...(p.rules ?? {}), [kind]: text } })), [setPlan])
  return { plan, choose, setRule }
}

/* ───────────────────────── reading the scan ───────────────────────── */

/** A short name for a look, from its fill (or its text colour when it has no fill): "obsidian", "glass-smoke", "plain". */
export function lookName(l: Pick<Look, "fill" | "text" | "outline">): string {
  const clean = (s: string) => s.replace(/^(bg|text|border)-/, "").replace(/\//g, "-")
  if (l.fill !== "none") return clean(l.fill)
  if (/dashed/.test(l.outline)) return "dashed"
  if (l.text !== "inherit") return `${clean(l.text)}-text`
  return "plain"
}
const sig = (l: Look) => `${l.fill}|${l.text}|${l.outline}`
/** The look a button has when nothing special is going on: its unconditional one, else its "on" state. */
export const mainLook = (b: RawButton): Look => b.looks.find((l) => !l.when) ?? b.looks.find((l) => !l.when!.startsWith("not ")) ?? b.looks[0]

export type ButtonGroup = {
  kind: string
  buttons: RawButton[]
  /** Buttons that look the same, by fill, text colour and outline of their main look. */
  looks: Array<{ name: string; sig: string; buttons: RawButton[] }>
  /** Buttons whose look changes with a condition in code: these are states, not different buttons. */
  stateful: RawButton[]
}
export function buttonGroups(project: Project): ButtonGroup[] {
  const kinds = [...new Set(project.scan.rawButtons.map((b) => b.kind))]
  return kinds.map((kind) => {
    const buttons = project.scan.rawButtons.filter((b) => b.kind === kind)
    const looks: ButtonGroup["looks"] = []
    for (const b of buttons) {
      const s = sig(mainLook(b))
      const hit = looks.find((l) => l.sig === s)
      if (hit) hit.buttons.push(b)
      else looks.push({ name: lookName(mainLook(b)), sig: s, buttons: [b] })
    }
    return { kind, buttons, looks: looks.sort((a, b) => b.buttons.length - a.buttons.length), stateful: buttons.filter((b) => b.states.length > 0) }
  })
}

/** A component name for a new primitive made from a group: "List row" → "ListRow". */
export const primitiveName = (kind: string) =>
  kind
    .split(/\W+/)
    .map((w) => w[0]?.toUpperCase() + w.slice(1))
    .join("")

/** What the canvas would do with a button if you asked it: the library match, else a new primitive for the group. */
export function describe(c: Choice | undefined): string {
  if (!c) return "Not decided"
  if (c.action === "keep") return "Keep as it is"
  if (c.action === "remove") return "Remove"
  if (c.action === "new") return `New ${c.name}, variant "${c.variant}"`
  const props = Object.entries({ ...c.props, ...(c.addVariant ? { variant: c.addVariant } : {}) }).map(([k, v]) => ` ${k}="${v}"`).join("")
  return `<${c.component}${props}>${c.addVariant ? ` (add variant "${c.addVariant}")` : ""}`
}

/** What the plan leaves the repo with, for one group: "9 buttons → ListRow with 4 variants". */
function outcome(g: ButtonGroup, plan: Plan) {
  const picks = g.buttons.map((b) => plan.choices[buttonKey(b)])
  const decided = picks.filter(Boolean).length
  const targets = new Map<string, Set<string>>()
  for (const c of picks) {
    if (c?.action === "replace") targets.set(c.component, (targets.get(c.component) ?? new Set()).add(c.addVariant ?? c.props.variant ?? "default"))
    else if (c?.action === "new") targets.set(`${c.name} (new)`, (targets.get(`${c.name} (new)`) ?? new Set()).add(c.variant))
  }
  return {
    decided,
    total: g.buttons.length,
    removed: picks.filter((c) => c?.action === "remove").length,
    kept: picks.filter((c) => c?.action === "keep").length,
    newVariants: picks.filter((c) => c?.action === "replace" && c.addVariant).map((c) => (c as { addVariant: string }).addVariant).filter((v, i, a) => a.indexOf(v) === i),
    targets: [...targets].map(([name, variants]) => ({ name, variants: [...variants] })),
  }
}

/** The buttons built in a file (a screen's own page file) instead of taken from the library. */
export const buttonsIn = (project: Project, file: string | undefined): RawButton[] => (file ? project.scan.rawButtons.filter((b) => b.file === file) : [])

/* ───────────────────────── for the repo ───────────────────────── */

/** The plan as instructions an agent (or a person) can carry out in the repo. */
export function consolidationBrief(project: Project, plan: Plan): string[] {
  const lines: string[] = []
  for (const g of buttonGroups(project)) {
    const decided = g.buttons.filter((b) => plan.choices[buttonKey(b)])
    const rule = plan.rules[g.kind]?.trim()
    if (!decided.length && !rule) continue
    const o = outcome(g, plan)
    lines.push(`## Consolidate ${g.kind.toLowerCase()}s — ${o.decided} of ${o.total} decided`)
    if (rule) lines.push(`Rule from the reviewer: ${rule}`)
    const news = new Map<string, Set<string>>()
    for (const b of decided) {
      const c = plan.choices[buttonKey(b)]
      if (c.action === "new") news.set(c.name, (news.get(c.name) ?? new Set()).add(c.variant))
    }
    for (const [name, variants] of news) lines.push(`Create ${name} in the component library with variants: ${[...variants].join(", ")}. Take each variant's classes from the buttons below that use it.`)
    for (const v of o.newVariants) lines.push(`Add variant "${v}" to the library component named below, with the classes of the buttons that use it.`)
    for (const b of decided) {
      const c = plan.choices[buttonKey(b)]
      const states = b.states.length ? ` It has states in code (${b.states.map((s) => s.when).join("; ")}): keep them as props or state of the replacement.` : ""
      lines.push(`- ${b.file}:${b.line} "${b.label}" (${lookName(mainLook(b))}): ${c.action === "keep" ? "leave as it is." : c.action === "remove" ? "remove this button and its handler." : `replace with ${describe(c)}.`}${c.action === "keep" || c.action === "remove" ? "" : states}`)
    }
    lines.push("")
  }
  return lines
}
