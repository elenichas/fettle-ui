/**
 * Merges, inside a preview frame (merges.ts has the model):
 * - mergedParts: the components as the merges make them. A value merged away renders as the one kept; a picked
 *   merge gives the kept value its combined look. Every specimen that uses the component shows it.
 * - MergeStrip: above a merged component's own specimen, what was merged into what, played once when it is new.
 * - VariantsSpecimen: every value of one prop as a tile to pick (the Variants tab), with the uses each has, the merges
 *   made, and the look a Pick and choose would give.
 * - styles of a rendered component, read and applied by path, for merging duplicate components aspect by aspect.
 */
import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from "react"
import { animate } from "motion/react"
import type { Merges, VariantMerge } from "@/project/fixes/merges"
import { mergeLabel } from "@/project/fixes/merges"

/** The project's merges, as saved. */
export async function loadMerges(project: string): Promise<Merges> {
  const r = await fetch(`/__canvas/store?project=${encodeURIComponent(project)}&key=merges`).catch(() => null)
  const body = r?.ok ? ((await r.json()) as { value?: Merges | null }) : null
  return body?.value ?? {}
}

type AnyComponent = ComponentType<Record<string, unknown>>

/** The parts with the merges applied (only the ones a variant merge touches). */
export function mergedParts(parts: Record<string, unknown>, merges: Merges): Record<string, AnyComponent> {
  const by = new Map<string, VariantMerge[]>()
  for (const m of Object.values(merges)) if (m.kind === "variant") by.set(m.component, [...(by.get(m.component) ?? []), m])
  const out: Record<string, AnyComponent> = {}
  for (const [name, list] of by) {
    const Orig = parts[name] as AnyComponent | undefined
    if (!Orig) continue
    const Merged = forwardRef<unknown, Record<string, unknown>>(function Merged(props, ref) {
      const next: Record<string, unknown> = { ...props }
      let look = ""
      for (const m of list) {
        // not given: the component's default, which may be the value merged away
        const v = (next[m.prop] as string | undefined) ?? m.defaultValue
        if (v === m.from) next[m.prop] = m.into
        if ((next[m.prop] ?? m.defaultValue) === m.into && m.mode === "pick" && m.classes) look = `${look} ${m.classes}`
      }
      // the merged look goes first, so a class the caller passes still wins (the component joins them with twMerge)
      if (look) next.className = `${look.trim()} ${(next.className as string | undefined) ?? ""}`.trim()
      return <Orig {...next} ref={ref} />
    })
    Merged.displayName = `${name}·merged`
    out[name] = Merged as unknown as AnyComponent
  }
  return out
}

const label: CSSProperties = { font: "11px/1.3 ui-sans-serif, system-ui", color: "#6b7280" }
const chip: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 999, background: "#ede9fe", color: "#6d28d9", font: "600 11px/1.5 ui-sans-serif, system-ui" }
const title = (v: string) => v[0].toUpperCase() + v.slice(1)

/** A merge just made (within the last few seconds) plays once when the frame shows it. */
const isNew = (m: { at: string }) => Date.now() - Date.parse(m.at) < 9000

/**
 * The merge made visible: the value that went (as it looked), sliding into the value kept (as it looks now), then
 * staying as a faded ghost with an arrow, and a line that says what happened.
 */
export function MergeStrip({ merges, Orig, Merged, uses }: { merges: VariantMerge[]; Orig: AnyComponent; Merged: AnyComponent; uses?: Record<string, number> }) {
  if (!merges.length) return null
  return (
    <div style={{ margin: "16px 20px 4px", padding: 12, border: "1px dashed #c4b5fd", borderRadius: 12, background: "#faf5ff" }}>
      <div style={{ ...label, color: "#6d28d9", fontWeight: 600, marginBottom: 8 }}>Merged on the canvas · not in the repo yet</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {merges.map((m) => (
          <MergeRow key={`${m.prop}-${m.from}`} m={m} Orig={Orig} Merged={Merged} uses={uses?.[m.from]} />
        ))}
      </div>
    </div>
  )
}

function MergeRow({ m, Orig, Merged, uses }: { m: VariantMerge; Orig: AnyComponent; Merged: AnyComponent; uses?: number }) {
  const ghost = useRef<HTMLDivElement>(null)
  const kept = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!isNew(m) || !ghost.current || !kept.current) return
    const dx = kept.current.getBoundingClientRect().left - ghost.current.getBoundingClientRect().left
    // the value that goes moves into the one kept and folds away; the kept one takes it in; the ghost stays behind
    void animate(ghost.current, { x: [0, dx, dx, 0], scale: [1, 0.7, 0.7, 1], opacity: [1, 0, 0, 0.45] }, { duration: 1.6, times: [0, 0.45, 0.6, 1], ease: "easeInOut" })
    void animate(kept.current, { scale: [1, 1, 1.12, 1] }, { duration: 1.2, times: [0, 0.4, 0.6, 1] })
  }, [m])
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
      <div ref={ghost} style={{ opacity: 0.45, textAlign: "center" }} title={`“${m.from}” as it was`}>
        <Orig {...{ [m.prop]: m.from }}>{title(m.from)}</Orig>
        <div style={{ ...label, textDecoration: "line-through", marginTop: 4 }}>{m.from}</div>
      </div>
      <span style={{ font: "16px ui-sans-serif, system-ui", color: "#7c3aed" }}>→</span>
      <div ref={kept} style={{ textAlign: "center" }}>
        <Merged {...{ [m.prop]: m.into }}>{title(m.into)}</Merged>
        <div style={{ ...label, marginTop: 4 }}>{m.into}</div>
      </div>
      <span style={chip}>{mergeLabel(m)}</span>
      <span style={label}>
        {m.mode === "pick" ? `“${m.into}” has a look made of both. ` : ""}
        {uses !== undefined ? `${uses} use${uses === 1 ? "" : "s"} of “${m.from}” ${uses === 1 ? "moves" : "move"} to “${m.into}”.` : ""}
      </span>
    </div>
  )
}

export type VariantsState = { selected: string[]; uses: Record<string, number>; merges: Merges; result?: { into: string; classes: string }; play?: { from: string; into: string } }

/**
 * Every value of one prop, as a tile to pick. The panel says what is selected and what is merged; a click here tells
 * the panel. A merge that was just made plays: the value that goes flies into the one kept.
 */
export function VariantsSpecimen({ component, prop, values, Orig, post }: { component: string; prop: string; values: string[]; Orig: AnyComponent; post: (m: { type: "variant-click"; value: string }) => void }) {
  const [state, setState] = useState<VariantsState>({ selected: [], uses: {}, merges: {} })
  const tiles = useRef(new Map<string, HTMLElement>())
  useEffect(() => {
    const on = (e: MessageEvent<{ type?: string } & VariantsState>) => {
      if (e.origin !== location.origin || e.source !== parent || e.data?.type !== "variants") return
      setState(e.data)
    }
    addEventListener("message", on)
    return () => removeEventListener("message", on)
  }, [])
  useLayoutEffect(() => {
    const p = state.play
    const from = p && tiles.current.get(p.from)
    const into = p && tiles.current.get(p.into)
    if (!from || !into) return
    const a = from.getBoundingClientRect()
    const b = into.getBoundingClientRect()
    void animate(from, { x: [0, b.left - a.left, b.left - a.left], y: [0, b.top - a.top, b.top - a.top], scale: [1, 0.6, 0.6], opacity: [1, 0, 0] }, { duration: 0.8, ease: "easeInOut" }).then(() => void animate(from, { x: 0, y: 0, scale: 1, opacity: 1 }, { duration: 0.01 }))
    void animate(into, { scale: [1, 1, 1.1, 1] }, { duration: 1, times: [0, 0.6, 0.8, 1] })
  }, [state.play])
  const gone = new Map(Object.values(state.merges).filter((m): m is VariantMerge => m.kind === "variant" && m.component === component && m.prop === prop).map((m) => [m.from, m.into]))
  const kept = new Set(gone.values())
  return (
    <div style={{ padding: 14, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
      {values.map((v) => {
        const i = state.selected.indexOf(v)
        const to = gone.get(v)
        const result = state.result && state.result.into === v
        return (
          <button
            key={v}
            ref={(el) => void (el ? tiles.current.set(v, el) : tiles.current.delete(v))}
            type="button"
            disabled={!!to}
            onClick={() => post({ type: "variant-click", value: v })}
            style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: "16px 8px 10px", borderRadius: 12, cursor: to ? "default" : "pointer", background: /light|outline|ghost/.test(v) ? "#e5e7eb" : "#f9fafb", border: `2px solid ${i >= 0 ? "#0d99ff" : kept.has(v) ? "#c4b5fd" : "transparent"}`, opacity: to ? 0.4 : 1 }}
            title={to ? `Merged into “${to}”` : `Select “${v}” to merge it with another`}
          >
            {i >= 0 && <span style={{ position: "absolute", top: 6, left: 6, ...chip, background: "#0d99ff", color: "#fff" }}>{"AB"[i]}</span>}
            {kept.has(v) && <span style={{ position: "absolute", top: 6, right: 6, ...chip }}>merged</span>}
            <span style={{ pointerEvents: "none" }}>
              <Orig {...{ [prop]: v }} {...(result ? { className: state.result!.classes } : {})}>
                {title(v)}
              </Orig>
            </span>
            <span style={{ ...label, color: "#111827", fontWeight: 600 }}>{v}</span>
            <span style={label}>{to ? `→ ${to}` : state.uses[v] !== undefined ? `${state.uses[v]} use${state.uses[v] === 1 ? "" : "s"}` : " "}</span>
          </button>
        )
      })}
    </div>
  )
}

/* ───────────────────────── duplicates: styles by path ───────────────────────── */

/** The rendered component's elements, outermost first, each with a path ("0", "0/1", "0/1/0") from the frame's root. */
function elements(): Array<{ path: string; el: HTMLElement }> {
  const root = document.getElementById("root")
  const start = root?.firstElementChild?.firstElementChild ?? root?.firstElementChild
  const out: Array<{ path: string; el: HTMLElement }> = []
  const walk = (el: Element, path: string) => {
    if (out.length >= 80 || !(el instanceof HTMLElement)) return
    out.push({ path, el })
    ;[...el.children].forEach((c, i) => walk(c, `${path}/${i}`))
  }
  if (start) walk(start, "0")
  return out
}

/** Each element's computed values for these properties. */
export function readStyles(props: string[]): Array<{ path: string; styles: Record<string, string> }> {
  return elements().map(({ path, el }) => {
    const cs = getComputedStyle(el)
    return { path, styles: Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p)])) }
  })
}

/** Give elements (by path) these values, over what they have; an empty list puts everything back. */
export function applyStyles(rules: Array<{ path: string; styles: Record<string, string> }>) {
  const byPath = new Map(elements().map((e) => [e.path, e.el]))
  for (const el of byPath.values()) for (const p of (el.dataset.canvasStyled ?? "").split(",").filter(Boolean)) el.style.removeProperty(p)
  for (const r of rules) {
    const el = byPath.get(r.path)
    if (!el) continue
    for (const [p, v] of Object.entries(r.styles)) el.style.setProperty(p, v, "important")
    el.dataset.canvasStyled = Object.keys(r.styles).join(",")
  }
}

/** A frame for a component rendered on its own, with sample props. */
export function Sample({ children }: { children: ReactNode }) {
  return <div style={{ padding: 20 }}>{children}</div>
}
