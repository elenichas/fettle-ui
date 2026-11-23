/**
 * The Editor's edits: changes you make to a component on the canvas, per element, kept as data
 * (src/projects/<id>/drafts/<entry>.manual.json) and applied live in the component's edit layer: styles as CSS
 * overrides, text in place. The layer is checked like any version of the component, so an edit that breaks
 * something (red text on a red button) shows as failing at once. Nothing reaches the repo until the edits are written
 * into the code.
 */

/**
 * One edited element: a CSS selector from the preview root, a readable label, CSS properties → values, and its text
 * when changed. Structure that is not in the code yet (model/edit-ops.ts) is an edit too:
 * - `add`: an element added in the edit layer, at its selector's place (new from the library and theme, or a copy of
 *   one the code draws, for a duplicate or a move);
 * - `hidden`: an element the code draws, deleted ("removed") or moved elsewhere ("moved"): hidden in the edit layer.
 */
export type ManualEdit = { selector: string; label: string; styles: Record<string, string>; text?: string; add?: AddedElement; hidden?: "removed" | "moved" }

/**
 * An element added in the edit layer. `html` draws it (new elements); `from` is the element it copies (a duplicate,
 * or where a moved one came from), by its selector in the code's own layout (without any added element). `jsx` is how
 * it is written in the code, for Send.
 */
export type AddedElement = { kind: string; html?: string; from?: string; jsx?: string; /** what it was asked as (its variant, words, props): to make it again with other props */ variant?: string; text?: string; props?: Record<string, string | number | boolean> }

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

/**
 * An edit to one element: styles to set (null or "" clears one), and new text (null puts the original back); for
 * structure (edit-ops.ts), what was added there and whether the code's element is hidden (null clears either).
 */
export type EditChange = { selector: string; label: string; styles?: Record<string, string | null>; text?: string | null; add?: AddedElement | null; hidden?: "removed" | "moved" | null }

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
  // what it is (added, deleted, moved) stays with it unless the change says otherwise
  const add = change.add === undefined ? current.add : (change.add ?? undefined)
  if (add) next.add = add
  const hidden = change.hidden === undefined ? current.hidden : (change.hidden ?? undefined)
  if (hidden && styles.display === "none") next.hidden = hidden
  const keep = Object.keys(styles).length > 0 || next.text !== undefined || !!next.add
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
  const what = e.add ? [e.add.from ? (e.add.kind === "move" ? "moved here" : "copy added here") : "added here", ...(e.add.jsx ? [`code: ${e.add.jsx.replace(/\s*\n\s*/g, " ")}`] : [])] : e.hidden ? [e.hidden === "moved" ? "moved elsewhere" : "deleted"] : []
  const styles = Object.entries(e.styles).filter(([k]) => !(e.hidden && k === "display")).map(([k, v]) => `${k} ${v}`)
  return [...what, ...styles, ...(e.text !== undefined ? [`text “${e.text}”`] : [])].join("; ")
}

/* ─── several people editing one component (docs/user-guide/sharing.md) ─── */

/**
 * A change to one property of one element: a CSS property, or "#text" for its words. `was` is the value the person
 * saw before changing it, so the server can tell when someone else changed it in between. null means not set.
 */
export type ManualOp = { selector: string; label: string; key: string; value: string | null; was: string | null }

const TEXT = "#text"
/** Structure travels as two more keys: what was added there (as JSON), and whether the code's element is hidden. */
const ADD = "#add"
const HIDDEN = "#hidden"
const valueOf = (edits: ManualEdit[], selector: string, key: string): string | null => {
  const e = edits.find((x) => x.selector === selector)
  if (!e) return null
  if (key === ADD) return e.add ? JSON.stringify(e.add) : null
  if (key === HIDDEN) return e.hidden ?? null
  return (key === TEXT ? e.text : e.styles[key]) ?? null
}
const changeFor = (op: ManualOp): EditChange =>
  op.key === TEXT
    ? { selector: op.selector, label: op.label, text: op.value }
    : op.key === ADD
      ? { selector: op.selector, label: op.label, add: op.value ? (JSON.parse(op.value) as AddedElement) : null }
      : op.key === HIDDEN
        ? { selector: op.selector, label: op.label, hidden: (op.value as ManualEdit["hidden"]) ?? null }
        : { selector: op.selector, label: op.label, styles: { [op.key]: op.value } }

/** The property changes from one list of edits to another. */
export function manualOps(prev: ManualEdit[], next: ManualEdit[]): ManualOp[] {
  const ops: ManualOp[] = []
  const selectors = [...new Set([...prev, ...next].map((e) => e.selector))]
  for (const selector of selectors) {
    const a = prev.find((e) => e.selector === selector)
    const b = next.find((e) => e.selector === selector)
    const label = b?.label || a?.label || selector
    // (structure first: an added element must exist before its styles are set, and hidden needs its display)
    const keys = new Set([...(a?.add || b?.add ? [ADD] : []), ...Object.keys(a?.styles ?? {}), ...Object.keys(b?.styles ?? {}), ...(a?.text !== undefined || b?.text !== undefined ? [TEXT] : []), ...(a?.hidden || b?.hidden ? [HIDDEN] : [])])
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
    edits = applyEdit(edits, changeFor(op))
  }
  return { edits, conflicts }
}

/** "fill on Button label, text on Title" from changes, for a message. */
export const describeOps = (ops: ManualOp[]) =>
  [...new Set(ops.map((o) => `${o.key === TEXT ? "text" : o.key === ADD ? (o.value ? "added" : "removed") : o.key === HIDDEN ? "deleted" : o.key} on ${o.label}`))].slice(0, 3).join(", ") + (ops.length > 3 ? "…" : "")
