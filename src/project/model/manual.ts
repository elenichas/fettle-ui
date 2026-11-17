/**
 * The Editor's edits: changes you make to a component on the canvas, per element, kept as data
 * (src/projects/<id>/drafts/<entry>.manual.json) and applied live in the component's edit layer: styles as CSS
 * overrides, text in place. The layer is checked like any version of the component, so an edit that breaks
 * something (red text on a red button) shows as failing at once. Nothing reaches the repo until the edits are written
 * into the code.
 */

/** One edited element: a CSS selector from the preview root, a readable label, CSS properties → values, and its text when changed. */
export type ManualEdit = { selector: string; label: string; styles: Record<string, string>; text?: string }

/** What a preview frame reports about the element selected in the Editor. */
export type Picked = {
  selector: string
  label: string
  tag: string
  computed: Record<string, string>
  /** Its words, when it holds only text (they can be edited). */
  text?: string
  /** Its layer name: the component it is the outside of, else its tag. */
  name: string
  /** Selected with it (Shift-click in the edit layer): what the Editor changes goes to all of them. */
  also?: Array<{ selector: string; label: string; tag: string }>
  /** The elements holding it, outermost first, up to the component's: select one to work on it. */
  path: Array<{ selector: string; name: string }>
  /** Text contrast against what is behind it, when the element holds text. */
  contrast?: { ratio: number; fg: string; bg: string; large: boolean }
}

/** The properties a frame reports for the selected element (what the Editor's fields show). */
export const PICKED_PROPS = [
  "color",
  "background-color",
  "opacity",
  "border-top-width",
  "border-top-style",
  "border-top-color",
  "border-radius",
  "font-size",
  "font-weight",
  "line-height",
  "text-align",
  "translate",
  "scale",
  "rotate",
  "letter-spacing",
  "align-items",
  "justify-content",
  "width",
  "height",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "gap",
  "display",
  "flex-direction",
] as const

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error ?? res.statusText)
  return data as T
}

export const manualApi = {
  list: (project: string) => call<string[]>("GET", `/__canvas/manuals?project=${encodeURIComponent(project)}`).catch(() => [] as string[]),
  get: (project: string, entry: string) => call<ManualEdit[]>("GET", `/__canvas/manual?project=${encodeURIComponent(project)}&entry=${encodeURIComponent(entry)}`).catch(() => [] as ManualEdit[]),
  put: (project: string, entry: string, edits: ManualEdit[]) => call<{ ok: true }>("PUT", "/__canvas/manual", { project, entry, edits }),
  /** Property changes, merged by the server with what others saved (applyManualOps); answers with everyone's edits. */
  patch: (project: string, entry: string, body: { ops: ManualOp[]; from: string; by: string }) =>
    call<{ ok: true; edits: ManualEdit[]; conflicts: ManualOp[] }>("PATCH", "/__canvas/manual", { project, entry, ...body }),
}

/** CSS rules for a set of edits; !important so they win over the component's own classes and inline styles. */
export const manualCss = (edits: ManualEdit[]) =>
  edits
    .filter((e) => Object.keys(e.styles).length)
    .map((e) => `${e.selector}{${Object.entries(e.styles).map(([k, v]) => `${k}:${v} !important`).join(";")}}`)
    .join("\n")

/** An edit to one element: styles to set (null or "" clears one), and new text (null puts the original back). */
export type EditChange = { selector: string; label: string; styles?: Record<string, string | null>; text?: string | null }

/** Apply one change to the list of edits, returning the new list; an element left with nothing changed drops out. */
export function applyEdit(edits: ManualEdit[], change: EditChange): ManualEdit[] {
  const i = edits.findIndex((e) => e.selector === change.selector)
  const current = i >= 0 ? edits[i] : { selector: change.selector, label: change.label, styles: {} }
  const styles = { ...current.styles }
  for (const [k, v] of Object.entries(change.styles ?? {})) {
    if (v === null || v === "") delete styles[k]
    else styles[k] = v
  }
  const next: ManualEdit = { selector: change.selector, label: current.label || change.label, styles }
  const text = change.text === undefined ? current.text : change.text === null ? undefined : change.text
  if (text !== undefined) next.text = text
  const keep = Object.keys(styles).length > 0 || next.text !== undefined
  if (i < 0) return keep ? [...edits, next] : edits
  return keep ? edits.map((e, j) => (j === i ? next : e)) : edits.filter((_, j) => j !== i)
}

/** Set or clear one property on one element's edit, returning the new list. */
export const setStyle = (edits: ManualEdit[], pick: { selector: string; label: string }, prop: string, value: string | null) => applyEdit(edits, { ...pick, styles: { [prop]: value } })

/** The selector of an element's parent, from a selector made by the frame ("#root > div:nth-child(1) > span:nth-child(2)"); null at the root. */
export function parentSelector(selector: string): string | null {
  const parts = selector.split(" > ")
  return parts.length > 2 ? parts.slice(0, -1).join(" > ") : null
}

/** What an edit changes, in a line: "background red; text “Book now”". */
export function describeEdit(e: ManualEdit): string {
  const styles = Object.entries(e.styles).map(([k, v]) => `${k} ${v}`)
  return [...styles, ...(e.text !== undefined ? [`text “${e.text}”`] : [])].join("; ")
}

/* ─── several people editing one component (docs/user-guide/sharing.md) ─── */

/**
 * A change to one property of one element: a CSS property, or "#text" for its words. `was` is the value the person
 * saw before changing it, so the server can tell when someone else changed it in between. null means not set.
 */
export type ManualOp = { selector: string; label: string; key: string; value: string | null; was: string | null }

const TEXT = "#text"
const valueOf = (edits: ManualEdit[], selector: string, key: string): string | null => {
  const e = edits.find((x) => x.selector === selector)
  if (!e) return null
  return (key === TEXT ? e.text : e.styles[key]) ?? null
}

/** The property changes from one list of edits to another. */
export function manualOps(prev: ManualEdit[], next: ManualEdit[]): ManualOp[] {
  const ops: ManualOp[] = []
  const selectors = [...new Set([...prev, ...next].map((e) => e.selector))]
  for (const selector of selectors) {
    const a = prev.find((e) => e.selector === selector)
    const b = next.find((e) => e.selector === selector)
    const label = b?.label || a?.label || selector
    const keys = new Set([...Object.keys(a?.styles ?? {}), ...Object.keys(b?.styles ?? {}), ...(a?.text !== undefined || b?.text !== undefined ? [TEXT] : [])])
    for (const key of keys) {
      const was = valueOf(prev, selector, key)
      const value = valueOf(next, selector, key)
      if (was !== value) ops.push({ selector, label, key, value, was })
    }
  }
  return ops
}

/**
 * Apply property changes to the edits saved now. Every change is applied (the last one wins, as in a design tool);
 * `conflicts` are the ones where the saved value was no longer what the person saw: someone else changed that
 * property of that element in between.
 */
export function applyManualOps(current: ManualEdit[], ops: ManualOp[]): { edits: ManualEdit[]; conflicts: ManualOp[] } {
  let edits = current
  const conflicts: ManualOp[] = []
  for (const op of ops) {
    const now = valueOf(edits, op.selector, op.key)
    if (now !== op.was && now !== op.value) conflicts.push(op)
    edits = applyEdit(edits, op.key === TEXT ? { selector: op.selector, label: op.label, text: op.value } : { selector: op.selector, label: op.label, styles: { [op.key]: op.value } })
  }
  return { edits, conflicts }
}

/** "fill on Button label, text on Title" from changes, for a message. */
export const describeOps = (ops: ManualOp[]) =>
  [...new Set(ops.map((o) => `${o.key === TEXT ? "text" : o.key} on ${o.label}`))].slice(0, 3).join(", ") + (ops.length > 3 ? "…" : "")
