/**
 * The Edit tab of the component's panel: change it visually, the way a design tool's design panel does, on a layer
 * over it. Opening the tab selects the component itself; select any element inside it (on the canvas, from the layer
 * path, from the list of changes) and change its position, size, rotation, scale, corners, auto layout, opacity,
 * text, fill and stroke. Every change is checked at once like any version of the component: an edit that breaks
 * something (red text on a red button) shows as failing here and on the canvas, and one that fixes something shows
 * as fixed.
 *
 * Edits are visual only. They never change the repo's code from here: they are kept with the project and go out with
 * the decisions (the export and the agent brief), for a developer or an agent to make.
 */
import { useEffect, useMemo, useRef, useState } from "react"
import {
  AlignCenter,
  AlignCenterVertical,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartVertical,
  ArrowDown,
  ArrowRight,
  ChevronRight,
  Component as ComponentIcon,
  Eye,
  EyeOff,
  LoaderCircle,
  Minus,
  Plus,
  Radius,
  RotateCcw,
  RotateCw,
  Scaling,
  StretchVertical,
  Trash2,
  Type,
  X,
  Square,
} from "lucide-react"
import { draftKey, type Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Entry } from "../model/types"
import type { FrameA11y } from "../frames/project-frame"
import { applyEdit, describeEdit, type ManualEdit, type Picked } from "../model/manual"
import { applyEditOps, blueprintFor, editLibrary, findLayer, indexOf, isRoot, moveTarget, parentOf, shiftSelector, type EditLayers, type EditOp, type EditOpsResult, type InsertKind } from "../model/edit-ops"
import { addedSelector, EditorToolbar, insertTarget, LayersList, neighbour, useEditorHistory, useEditorKeys } from "./editor-structure"
import { parseTranslate } from "@/preview/measure-geometry"
import { colourState, plainHex, themeColours, type ThemeColour } from "../fixes/colour-tokens"
import { Button } from "@/components/ui/button"
import { confirmDialog } from "@/components/confirm"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toSelect, fromSelect } from "@/lib/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"

type Props = {
  project: Project
  /** What the component's frame draws (edit-layers.ts): the Layers list, and where an added element goes. */
  layers: EditLayers | null
  onDraftsChanged?: () => void
  /** The components on the canvas, by name: what another component draws is counted on it (fix-remaining.ts drawnElsewhere). */
  owners?: Record<string, unknown>
  entry: Entry
  a11y?: FrameA11y
  manual: ManualEdit[]
  setManual: (edits: ManualEdit[]) => void
  picked: Picked | null
  /** Select an element of the edit layer by selector (add: with what is selected, as Shift-click does). */
  pick: (selector: string, add?: boolean) => void
  /** Show the Checks tab. */
  openChecks: () => void
  /** The component also has a drafted fix in code: what changed since the original is not only the edits. */
  hasCode: boolean
}

/* ── colours: the theme's, resolved, and any colour as hex ── */

/** Any CSS colour → "#rrggbb" (null when see-through). Hex and rgb are read directly; anything else (oklch, a name) is painted once to find out. */
const hexCache = new Map<string, string | null>()
function toHex(css: string | undefined): string | null {
  if (!css) return null
  const plain = plainHex(css)
  if (plain || /^(transparent|#[0-9a-f]{8}|rgba?\(.*)$/i.test(css.trim())) return plain
  if (hexCache.has(css)) return hexCache.get(css)!
  let out: string | null = null
  try {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!
    ctx.fillStyle = "#000"
    ctx.fillStyle = css
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
    out = a === 0 ? null : "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")
  } catch {
    /* no canvas: unknown */
  }
  hexCache.set(css, out)
  return out
}

function useSwatches(project: Project) {
  const cfg = (project.config as { autofix?: { text: string[]; surface: string[]; border: string[]; typeScale: number[]; radius: number[] } }).autofix
  return useMemo(() => {
    const tokens = new Map(project.scan.tokens.map((t) => [t.name, t.value]))
    // the theme's own variables (what the frames are given), for tokens that point at them
    for (const [k, v] of Object.entries(project.manifest.themes[0]?.vars ?? {})) if (!tokens.has(k)) tokens.set(k, v)
    // every colour the theme has, for every role: the ones the code already uses for that role first (they are the
    // likely choice), then the rest. A colour the app never used yet (an accent) is still the theme's, and must be
    // on offer, or the only way to use it would be to type it by hand.
    const every = project.scan.tokens.map((t) => t.name).filter((n) => !/^(radius|font|shadow|spacing|breakpoint|ease|animate|text|leading|tracking|z)(-|$)/.test(n))
    const list = (names: string[] = []) => themeColours([...names, ...every.filter((n) => !names.includes(n))], tokens, toHex).filter((c) => c.hex)
    return { text: list(cfg?.text), surface: list(cfg?.surface), border: list(cfg?.border), type: cfg?.typeScale ?? [12, 14, 15, 17, 22, 26, 38], radius: cfg?.radius ?? [8, 12, 16, 24] }
  }, [project, cfg])
}

const num = (v: string | undefined) => {
  const n = parseFloat(v ?? "")
  return Number.isFinite(n) ? n : null
}
const r1 = (n: number) => Math.round(n * 10) / 10
const checker = "repeating-conic-gradient(var(--border) 0 25%, var(--card) 0 50%) 0 0/6px 6px"

/* ── the design panel's parts ── */

/** A section of the panel: a small title, its actions on the right, then its rows. */
function Section({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="border-b px-3 py-2.5">
      <header className={cn("flex h-6 items-center justify-between", children && "mb-1.5")}>
        <h3 className="text-2xs font-semibold">{title}</h3>
        <div className="flex items-center">{action}</div>
      </header>
      {children && <div className="space-y-1.5">{children}</div>}
    </section>
  )
}

const field = "bg-muted/70 flex h-7 min-w-0 items-center gap-1.5 rounded-xs border border-transparent px-1.5 hover:border-border focus-within:border-selection focus-within:bg-background"

/**
 * A number field as in a design tool: a label or icon, the value; type and press Enter, or the arrow keys (Shift: by
 * 10); drag the label sideways to scrub the value.
 */
function Num({ icon, label, value, onCommit, step = 1, min, max, suffix, title, className }: { icon?: React.ReactNode; label?: string; value: number | null; onCommit: (n: number) => void; step?: number; min?: number; max?: number; suffix?: string; title: string; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (value === null ? "" : String(r1(value)))
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n))
  const commit = (s: string) => {
    setDraft(null)
    const n = parseFloat(s)
    if (Number.isFinite(n)) onCommit(clamp(n))
  }
  const scrub = (e: React.PointerEvent) => {
    const x0 = e.clientX
    const v0 = value ?? 0
    const move = (m: PointerEvent) => onCommit(clamp(Math.round(v0 + ((m.clientX - x0) / 2) * step)))
    const up = () => (removeEventListener("pointermove", move), removeEventListener("pointerup", up))
    addEventListener("pointermove", move)
    addEventListener("pointerup", up)
  }
  return (
    <label className={cn(field, className)} title={title}>
      <span onPointerDown={scrub} className="text-muted-foreground flex w-3.5 shrink-0 cursor-ew-resize items-center justify-center text-2xs select-none">
        {icon ?? label}
      </span>
      <Input variant="flat"
        inputMode="decimal"
        aria-label={title}
        value={shown}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => draft !== null && commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit((e.target as HTMLInputElement).value)
          else if (e.key === "Escape") setDraft(null)
          else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault()
            commit(String((parseFloat(shown) || 0) + (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1)))
          }
        }}
        className="w-full min-w-0 text-xs tabular-nums"
      />
      {suffix && <span className="text-muted-foreground shrink-0 text-2xs">{suffix}</span>}
    </label>
  )
}

/** A row of icon buttons, one of them on (direction, alignment). */
function Segmented<T extends string>({ value, options, onPick, label }: { value: T | null; options: Array<{ id: T; icon: React.ReactNode; title: string }>; onPick: (v: T) => void; label: string }) {
  return (
    <div className="bg-muted/70 flex h-7 items-center gap-0.5 rounded-xs p-0.5" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <Button variant="quiet" size="xs" key={o.id} role="radio" aria-checked={value === o.id} aria-pressed={value === o.id} title={o.title} onClick={() => onPick(o.id)} className="flex-1 rounded-xs">
          {o.icon}
        </Button>
      ))}
    </div>
  )
}

/**
 * A paint row (fill, stroke, text colour) as in a design tool: its swatch, its name (a theme colour) or hex (custom),
 * a badge saying which, and reset. Pressing it opens the picker below: the theme's colours by name, or a custom one.
 */
function Paint({ label, value, edited, tokens, onPick, onRemove }: { label: string; value: string | undefined; edited: string | undefined; tokens: ThemeColour[]; onPick: (css: string | null) => void; onRemove?: () => void }) {
  const state = colourState(edited, toHex(value), tokens, toHex)
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<"theme" | "custom">(state.kind === "custom" || !tokens.length ? "custom" : "theme")
  useEffect(() => setMode(state.kind === "custom" || !tokens.length ? "custom" : "theme"), [state.kind, tokens.length])
  const [draft, setDraft] = useState<string | null>(null)
  const hex = state.hex
  const applyHex = (raw: string) => {
    const v = raw.trim().replace(/^#/, "")
    if (/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) onPick(`#${v.toLowerCase()}`)
    setDraft(null)
  }
  return (
    <div>
      <div className="flex items-center gap-1">
        <Button variant="field" size="compact" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-w-0 flex-1 justify-start px-1.5" title={`${label}: choose a colour`}>
          <span className="size-4 shrink-0 rounded-xs border border-foreground/10" style={{ background: hex ?? checker }} />
          <span className="min-w-0 flex-1 truncate text-xs">{state.kind === "none" ? "None" : state.kind === "theme" ? state.name : hex?.slice(1).toUpperCase()}</span>
          <span
            className={cn(
              "shrink-0 rounded-xs px-1 text-2xs font-semibold tracking-wide uppercase",
              state.kind === "theme" ? "bg-success/10 text-success" : state.kind === "custom" ? "bg-warning/20 text-warning" : "text-muted-foreground",
            )}
            title={state.kind === "theme" ? "One of the theme's colours" : state.kind === "custom" ? "Not one of the theme's colours" : undefined}
          >
            {state.kind === "theme" ? "Theme" : state.kind === "custom" ? "Custom" : ""}
          </span>
        </Button>
        {state.edited && (
          <Button variant="quiet" size="icon-xs" onClick={() => onPick(null)} className="rounded-xs" tooltip={`Back to the component's own ${label.toLowerCase()}`} aria-label={`Reset ${label.toLowerCase()}`}>
            <RotateCcw className="size-3.5" />
          </Button>
        )}
        {onRemove && (
          <Button variant="quiet" size="icon-xs" onClick={onRemove} className="rounded-xs" tooltip={`Remove the ${label.toLowerCase()}`} aria-label={`Remove the ${label.toLowerCase()}`}>
            <Minus className="size-3.5" />
          </Button>
        )}
      </div>
      {state.kind === "custom" && state.same && (
        <button onClick={() => onPick(state.same!.css)} className="mt-1 w-full rounded-xs bg-success/10 px-2 py-1 text-left text-2xs text-success hover:bg-success/20">
          This is the theme&apos;s <b>{state.same.name}</b>: use the theme colour instead.
        </button>
      )}
      {open && (
        <div className="bg-popover mt-1.5 space-y-2 rounded-lg border p-2 shadow-md">
          <div className="flex items-center gap-1">
            <ToggleGroup type="single" size="sm" value={mode} onValueChange={(v) => v && setMode(v as typeof mode)} aria-label={`${label}: from`} className="bg-muted/70 grid flex-1 grid-cols-2 gap-0.5 rounded-xs p-0.5">
              <ToggleGroupItem value="theme" disabled={!tokens.length} className="h-5.5 rounded-xs text-2xs data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm">Theme</ToggleGroupItem>
              <ToggleGroupItem value="custom" className="h-5.5 rounded-xs text-2xs data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm">Custom</ToggleGroupItem>
            </ToggleGroup>
            <Button variant="quiet" size="icon-xs" onClick={() => setOpen(false)} className="rounded-xs" aria-label="Close the picker">
              <X className="size-3.5" />
            </Button>
          </div>
          {mode === "theme" ? (
            <ul className="max-h-44 space-y-px overflow-y-auto" aria-label={`${label}: the theme's colours`}>
              {tokens.map((t) => {
                const on = state.kind === "theme" && !!state.name && t.names.includes(state.name)
                return (
                  <li key={t.name}>
                    <button onClick={() => onPick(t.css)} aria-pressed={on} title={t.names.join(" / ")} className={cn("flex h-6 w-full items-center gap-2 rounded-xs px-1 text-left text-xs", on ? "bg-selection/12 text-foreground" : "hover:bg-accent")}>
                      <span className="size-4 shrink-0 rounded-xs border border-foreground/10" style={{ background: t.value }} />
                      <span className="min-w-0 flex-1 truncate">{t.name}</span>
                      <span className="text-muted-foreground font-mono text-2xs">{t.hex?.slice(1).toUpperCase()}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <label className="relative size-7 shrink-0 cursor-pointer overflow-hidden rounded-xs border" title="Open the colour picker" style={{ background: hex ?? checker }}>
                  <input type="color" aria-label={`${label}: colour picker`} className="absolute inset-0 cursor-pointer opacity-0" value={hex ?? "#000000"} onChange={(e) => onPick(e.target.value)} />
                </label>
                <label className={cn(field, "flex-1")}>
                  <span className="text-muted-foreground font-mono text-2xs">#</span>
                  <Input variant="flat"
                    aria-label={`${label} (hex)`}
                    value={draft ?? hex?.slice(1).toUpperCase() ?? ""}
                    placeholder="RRGGBB"
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={(e) => draft !== null && applyHex(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && applyHex((e.target as HTMLInputElement).value)}
                    className="w-full min-w-0 font-mono text-xs uppercase"
                  />
                </label>
              </div>
              <p className="text-muted-foreground text-2xs leading-snug">A custom colour does not follow the theme (light, dark), and the code lint flags it once it is in the code.</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* ── the tab ── */

export function EditorTab(p: Props) {
  const { project, manual, picked, layers } = p
  const sw = useSwatches(project)
  const lib = useMemo(() => editLibrary(project.manifest.id, project.scan as never, (project.config as { autofix?: { typeSteps?: Record<string, number> } }).autofix?.typeSteps), [project])
  // undo and redo: each change is a step back, the code's version included (editor-structure.tsx)
  const h = useEditorHistory(project, p.entry, manual, p.setManual, p.onDraftsChanged)
  const commit = (next: ManualEdit[], _run?: string) => h.commit(next)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null)
  useEffect(() => setNote(null), [p.entry.id])
  // after a change the frame draws again: select what was made once it is there
  // (asked again only while the frame has not got there: once it reports anything else that is not the component's
  // outside, which a redrawn frame selects first, the person has chosen, and their choice, several layers included, stays)
  const [want, setWant] = useState<string | null>(null)
  const roots = new Set(layers?.roots.map((r) => r.selector) ?? [])
  useEffect(() => {
    if (!want) return
    if (picked?.selector === want) return setWant(null)
    if (picked && !roots.has(picked.selector) && picked.selector !== want && wantAsked.current) return setWant(null)
    let n = 0
    p.pick(want)
    wantAsked.current = true
    const t = setInterval(() => (++n > 12 ? setWant(null) : p.pick(want)), 450)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, picked?.selector])
  const wantAsked = useRef(false)
  useEffect(() => void (wantAsked.current = false), [want])

  // several selected (Shift-click on the canvas or in the layers): a change goes to every one of them, as one step
  const targets = picked ? [{ selector: picked.selector, label: picked.label }, ...(picked.also ?? [])] : []
  const set = (styles: Record<string, string | null>) =>
    picked && commit(targets.reduce((m, t) => applyEdit(m, { selector: t.selector, label: t.label, styles }), manual), `${targets.map((t) => t.selector).join("+")}|${Object.keys(styles).join(",")}`)
  const setText = (text: string | null) => picked && commit(applyEdit(manual, { selector: picked.selector, label: picked.label, text }))
  const own = picked ? manual.find((m) => m.selector === picked.selector) : undefined
  // a library component used here (its outside selected): its variant is chosen, as in a design tool's instance panel
  const pickedNode = picked ? findLayer(layers, picked.selector)?.node : undefined
  const instance = pickedNode?.instance && lib.library[pickedNode.instance.name] ? { name: pickedNode.instance.name, variant: pickedNode.instance.variant, variants: lib.library[pickedNode.instance.name].variants } : null

  /** Structure: the edit actions the design agent has too, written into the code where a rule can (POST /__canvas/edit-ops). */
  const run = async (ops: EditOp[], select?: (r: EditOpsResult) => string | null) => {
    setBusy(true)
    setNote(null)
    // a change still being saved lands first
    await new Promise((r) => setTimeout(r, 300))
    try {
      const r = await applyEditOps({ project: project.manifest.id, entry: draftKey(p.entry.id), ops, by: "person" })
      if (r.refused.length) setNote({ ok: false, text: r.refused.map((x) => x.why).join(" ") })
      else setNote({ ok: true, text: r.inCode ? (r.visual ? "Written into the component's code, and the rest in the edit layer." : "Written into the component's code: every screen that shows it has it.") : "Made in the edit layer: written into the code when you send it." })
      if (r.inCode) p.onDraftsChanged?.()
      const next = r.applied ? select?.(r) : null
      if (next) setWant(next)
    } catch (e) {
      setNote({ ok: false, text: String((e as Error).message) })
    } finally {
      setBusy(false)
    }
  }
  const add = (kind: InsertKind, variant?: string) => {
    const t = insertTarget(picked, layers)
    if (!t) return
    const op: EditOp = { op: "insert", parent: t.parent, index: t.index, kind, ...(variant ? { variant } : {}) }
    const b = blueprintFor(op, lib)
    if ("why" in b) return setNote({ ok: false, text: b.why })
    void run([op], () => addedSelector(t.parent, b.tag, t.index))
  }
  const sorted = () => [...targets].sort((a, b) => indexOf(b.selector) - indexOf(a.selector))
  const canChange = !!picked && !isRoot(layers, picked.selector)
  const duplicate = () => canChange && void run(sorted().map((t) => ({ op: "duplicate" as const, selector: t.selector })), () => (picked ? addedSelector(parentOf(picked.selector)!, picked.tag, indexOf(picked.selector) + 1) : null))
  const remove = () => canChange && void run([{ op: "remove", selector: sorted().map((t) => t.selector).join(", ") }], () => parentOf(picked!.selector))
  const move = (selector: string, parent: string, index: number) => {
    const tag = findLayer(layers, selector)?.node.tag ?? "div"
    void run([{ op: "move", selector, parent, index }], (r) =>
      // in the code it is taken out and put back; in the edit layer it is hidden and drawn again where it goes
      r.inCode ? addedSelector(shiftSelector(parent, parentOf(selector)!, indexOf(selector) + 1, -1), tag, index) : addedSelector(parent, tag, moveTarget(selector, parent, index)),
    )
  }
  const reorder = (by: number) => {
    if (!picked || !canChange) return
    const parent = parentOf(picked.selector)!
    const count = findLayer(layers, parent)?.node.children.length
    const to = indexOf(picked.selector) + by
    if (to < 0 || (count !== undefined && to > count - 1)) return
    move(picked.selector, parent, to)
  }
  const nudge = (dx: number, dy: number) => {
    if (!picked) return
    const t = parseTranslate(picked.computed.translate)
    const x = t.x + dx
    const y = t.y + dy
    set({ translate: x || y ? `${x}px ${y}px` : null })
  }
  const go = (to: "next" | "prev" | "child" | "parent") => {
    const s = picked && neighbour(layers, picked.selector, to)
    if (s) p.pick(s)
  }
  // dragged within an auto layout on the canvas: moved there, in the code where the rules can
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ entry: string; selector: string; parent: string; index: number }>).detail
      if (d.entry === p.entry.id) move(d.selector, d.parent, d.index)
    }
    addEventListener("fettle:reorder", on)
    return () => removeEventListener("fettle:reorder", on)
  })
  useEditorKeys(p.entry.id, (k) => {
    const key = k.key.toLowerCase()
    if (k.meta && key === "z") return void (k.shift ? h.redo() : h.undo()), true
    if (k.meta && key === "d") return duplicate(), true
    if (k.meta && (k.key === "[" || k.key === "]")) return reorder(k.key === "]" ? 1 : -1), true
    if (k.meta) return false
    if (k.key === "Delete" || k.key === "Backspace") return remove(), true
    if (k.alt && (k.key === "ArrowUp" || k.key === "ArrowDown")) return reorder(k.key === "ArrowDown" ? 1 : -1), true
    const step = k.shift ? 10 : 1
    if (k.key === "ArrowLeft") return nudge(-step, 0), true
    if (k.key === "ArrowRight") return nudge(step, 0), true
    if (k.key === "ArrowUp") return nudge(0, -step), true
    if (k.key === "ArrowDown") return nudge(0, step), true
    if (k.key === "Escape" || (k.key === "Enter" && k.shift)) return go("parent"), true
    if (k.key === "Enter") return go("child"), true
    if (k.key === "Tab") return go(k.shift ? "prev" : "next"), true
    return false
  })

  return (
    <div className="text-xs">
      <EditorToolbar lib={lib} onAdd={add} onDuplicate={duplicate} onDelete={remove} undo={h.undo} redo={h.redo} canUndo={h.canUndo} canRedo={h.canRedo} canAdd={!!insertTarget(picked, layers)} canChange={canChange} busy={busy} />
      <Checked a11y={p.a11y} openChecks={p.openChecks} edited={manual.length > 0 || p.hasCode} entry={p.entry} owners={p.owners} pick={p.pick} />
      {(busy || note) && (
        <p className={cn("flex items-start gap-1.5 border-b px-3 py-1.5 text-2xs leading-snug", note && !note.ok ? "bg-warning/10" : "bg-success/5")} role="status">
          {busy ? <LoaderCircle className="mt-px size-3 shrink-0 animate-spin" /> : null}
          <span className="min-w-0 flex-1">{busy ? "Changing it…" : note?.text}</span>
          {note && !busy && (
            <button onClick={() => setNote(null)} aria-label="Dismiss" className="text-muted-foreground shrink-0">
              <X className="size-3" />
            </button>
          )}
        </p>
      )}
      {!!picked?.also?.length && (
        <p className="border-b bg-selection/10 px-3 py-1.5 text-xs leading-snug">
          <b className="font-semibold">{picked.also.length + 1} layers selected.</b> <span className="text-muted-foreground">Colour, size and other changes apply to all of them; the fields show the first. Shift-click one to take it out, click anywhere to start over.</span>
        </p>
      )}
      <Section title="Layers">
        <LayersList layers={layers} picked={picked} pick={p.pick} onMove={move} />
      </Section>
      {picked && instance && Object.keys(instance.variants).length > 0 && (
        <Section title={`${instance.name} · from the library`}>
          <Select value={instance.variant ?? ""} onValueChange={(v) => v && v !== instance.variant && void run([{ op: "props", selector: picked.selector, props: { variant: v } }], () => picked.selector)}>
            <SelectTrigger size="compact" variant="field" aria-label={`${instance.name} variant`} className="w-full text-xs" disabled={busy}>
              <SelectValue placeholder="Its default variant" />
            </SelectTrigger>
            <SelectContent>
              {Object.keys(instance.variants).map((v) => (
                <SelectItem key={v} value={v} className="text-xs">
                  {v}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-muted-foreground text-2xs leading-snug">The variant is the library&apos;s own look, hover included; its other props stay as they are.</p>
        </Section>
      )}
      {!picked ? (
        <p className="text-muted-foreground flex items-center gap-2 p-4 text-xs">
          <LoaderCircle className="size-3.5 animate-spin" /> Selecting the component…
        </p>
      ) : (
        <Design {...p} picked={picked} own={own} set={set} setText={setText} sw={sw} commit={commit} />
      )}
      <Changes {...p} commit={commit} />
    </div>
  )
}

/** A failing check, once: "<check> on <what>". */
const failKey = (f: { check: string; what: string }) => `${f.check} on ${f.what}`
/** Mark an element of the edit layer (pointing at a finding), or none. */
const mark = (entry: string, selector: string | null) => dispatchEvent(new CustomEvent("fettle:mark", { detail: { entry, selector } }))

/**
 * The edit layer is checked like any version, as it changes: what fails now against the original, and by name what
 * the edits made worse (which check, on which element). Pointing at one marks the element on the canvas; pressing it
 * selects it.
 */
function Checked({ a11y, openChecks, edited, entry, owners, pick }: { a11y?: FrameA11y; openChecks: () => void; edited: boolean; entry: Entry; owners?: Record<string, unknown>; pick: (s: string) => void }) {
  const now = edited ? a11y?.draft : a11y?.current
  if (!now) return null
  const before = a11y?.current
  // counted as the header and Checks count: a failing check on an element is one, and what another component draws
  // (an IconButton inside) is that component's, said apart
  const self = entry.inPlace?.component ?? entry.title
  const ownerOf = (f: { owner?: { name: string } }) => (!entry.pageFile && owners && f.owner?.name && f.owner.name !== self && owners[f.owner.name] ? f.owner.name : null)
  const fails = (r?: typeof now) => [...new Map((r?.findings ?? []).filter((f) => f.level === "fail").map((f) => [failKey(f), f])).values()]
  const nowFails = fails(now)
  const mine = nowFails.filter((f) => !ownerOf(f))
  const theirs = new Map<string, number>()
  for (const f of nowFails) {
    const o = ownerOf(f)
    if (o) theirs.set(o, (theirs.get(o) ?? 0) + 1)
  }
  const was = new Set(edited ? fails(before).map(failKey) : [])
  const worse = edited && before ? nowFails.filter((f) => !was.has(failKey(f))) : []
  const nowKeys = new Set(nowFails.map(failKey))
  const fixed = edited && before ? [...was].filter((k) => !nowKeys.has(k)).length : 0
  return (
    <div className={cn("border-b", worse.length && "bg-danger/5")}>
      <button onClick={openChecks} className="hover:bg-accent flex w-full items-center gap-1.5 px-3 py-1 text-left text-2xs" title="Open the Checks tab">
        <span className={cn("size-1.5 shrink-0 rounded-full", mine.length ? "bg-danger" : "bg-success")} />
        <span className="min-w-0 flex-1 truncate">
          Checked as it changes: <b className="font-semibold tabular-nums">{mine.length ? `${mine.length} failing` : "nothing failing"}</b>
          {[...theirs].map(([o, n]) => (
            <span key={o} className="text-muted-foreground tabular-nums" title={`Drawn by ${o}: counted on ${o}, as in Checks`}>
              , and {n} in {o}
            </span>
          ))}
          {worse.length > 0 && <span className="text-danger font-medium tabular-nums">, {worse.length} new from these edits</span>}
          {fixed > 0 && <span className="text-success font-medium tabular-nums">, {fixed} fixed</span>}
        </span>
        <ChevronRight className="text-muted-foreground size-3 shrink-0" />
      </button>
      {worse.length > 0 && (
        <ul className="space-y-px px-2 pb-1.5" aria-label="What these edits made worse">
          {worse.slice(0, 6).map((f) => (
            <li key={failKey(f)}>
              <button
                onPointerEnter={() => f.target && mark(entry.id, f.target)}
                onPointerLeave={() => mark(entry.id, null)}
                onFocus={() => f.target && mark(entry.id, f.target)}
                onBlur={() => mark(entry.id, null)}
                onClick={() => f.target && pick(f.target)}
                className="hover:bg-danger/10 flex w-full items-start gap-1.5 rounded-xs px-1 py-0.5 text-left text-2xs leading-snug"
                title={f.target ? "Point to see it on the canvas; press to select it" : undefined}
              >
                <span className="text-danger mt-px font-semibold">✕</span>
                <span className="min-w-0 flex-1">
                  <b className="font-semibold">{f.check}</b> on {f.what}
                  {ownerOf(f) && <span className="text-muted-foreground"> (drawn by {ownerOf(f)})</span>}
                  {f.value && <span className="text-muted-foreground"> · {f.value}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Design({ picked, own, set, setText, sw, pick, manual, commit }: Props & { picked: Picked; own?: ManualEdit; set: (s: Record<string, string | null>) => void; setText: (t: string | null) => void; sw: ReturnType<typeof useSwatches>; commit: (next: ManualEdit[], key?: string) => void }) {
  const cs = picked.computed
  const t = parseTranslate(cs.translate)
  const scale = cs.scale && cs.scale !== "none" ? parseFloat(cs.scale) : 1
  const rotate = cs.rotate && cs.rotate !== "none" ? parseFloat(cs.rotate) : 0
  const stroke = (num(cs["border-top-width"]) ?? 0) > 0 && cs["border-top-style"] !== "none"
  const fill = !!toHex(cs["background-color"])
  const hidden = own?.styles.display === "none"
  // a pill's radius is computed as a huge number: it reads as "full"
  const radius = num(cs["border-radius"])
  const flex = /flex|grid/.test(cs.display ?? "")
  const row = /flex/.test(cs.display ?? "") && !cs["flex-direction"]?.startsWith("column")
  const c = picked.contrast
  const aa = c ? (c.large ? 3 : 4.5) : 0

  return (
    <>
      {/* the layer: where it is in the component, and what it is */}
      <div className="border-b px-3 py-2">
        {!!picked.path.length && (
          <nav aria-label="Layers holding it" className="text-muted-foreground mb-1 flex flex-wrap items-center gap-0.5 text-2xs">
            {picked.path.map((n) => (
              <span key={n.selector} className="flex items-center gap-0.5">
                <Button variant="ghost" size="xs" onClick={() => pick(n.selector)} className="max-w-28 truncate" title={`Select ${n.name}`}>
                  {n.name}
                </Button>
                <ChevronRight className="size-3 shrink-0 opacity-60" />
              </span>
            ))}
          </nav>
        )}
        <div className="flex items-center gap-1.5">
          {/^[A-Z]/.test(picked.name) ? <ComponentIcon className="size-3.5 shrink-0 text-primary" /> : picked.text !== undefined ? <Type className="text-muted-foreground size-3.5 shrink-0" /> : <Square className="text-muted-foreground size-3.5 shrink-0" />}
          <span className={cn("min-w-0 flex-1 truncate text-xs font-semibold", /^[A-Z]/.test(picked.name) && "text-primary")} title={picked.label}>
            {picked.name}
            {picked.text !== undefined && <span className="text-muted-foreground font-normal"> · {picked.text.slice(0, 24)}</span>}
          </span>
          <Button variant="quiet" size="icon-xs" onClick={() => set({ display: hidden ? null : "none" })} className="rounded-xs" tooltip={hidden ? "Show it" : "Hide it"} aria-label={hidden ? "Show" : "Hide"}>
            {hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          </Button>
          {own && (
            <Button variant="quiet" size="icon-xs" onClick={() => commit(manual.filter((m) => m.selector !== picked.selector))} className="rounded-xs" tooltip="Undo every change to this layer" aria-label="Reset this layer">
              <RotateCcw className="size-3.5" />
            </Button>
          )}
        </div>
      </div>

      <Section title="Position and size">
        <div className="grid grid-cols-2 gap-1.5">
          <Num label="X" title="Move across (px)" value={t.x} onCommit={(n) => set({ translate: n || t.y ? `${n}px ${t.y}px` : null })} />
          <Num label="Y" title="Move down (px)" value={t.y} onCommit={(n) => set({ translate: n || t.x ? `${t.x}px ${n}px` : null })} />
          <Num label="W" title="Width (px)" value={num(cs.width)} min={0} onCommit={(n) => set({ width: `${n}px`, "box-sizing": "border-box" })} />
          <Num label="H" title="Height (px)" value={num(cs.height)} min={0} onCommit={(n) => set({ height: `${n}px`, "box-sizing": "border-box" })} />
          <Num icon={<RotateCw className="size-3" />} title="Rotation (degrees)" suffix="°" value={rotate} onCommit={(n) => set({ rotate: n ? `${n}deg` : null })} />
          <Num icon={<Scaling className="size-3" />} title="Scale (%)" suffix="%" value={Math.round(scale * 100)} min={1} onCommit={(n) => set({ scale: n === 100 ? null : String(n / 100) })} />
          <Num icon={<Radius className="size-3" />} title="Corner radius (px; 999 is full)" value={radius !== null && radius >= 999 ? 999 : radius} min={0} onCommit={(n) => set({ "border-radius": `${n}px` })} />
          <Select value="" onValueChange={(v) => fromSelect(v) && set({ "border-radius": `${fromSelect(v)}px` })}>
            <SelectTrigger size="compact" variant="field" aria-label="Corner radius from the theme" title="The theme's radii" className="text-xs">
              <SelectValue placeholder="Theme radii…" />
            </SelectTrigger>
            <SelectContent>
              
              {[0, ...sw.radius, 999].map((r) => (
                <SelectItem key={r} value={String(r)}>
                  {r === 999 ? "Full" : `${r}px`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Section>

      <Section
        title="Auto layout"
        action={
          !flex && (
            <Button variant="quiet" size="icon-xs" onClick={() => set({ display: "flex", "flex-direction": "column" })} className="rounded-xs" tooltip="Add auto layout: lay out what it holds in a row or a column" aria-label="Add auto layout">
              <Plus className="size-3.5" />
            </Button>
          )
        }
      >
        {flex ? (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              <Segmented
                label="Direction"
                value={row ? "row" : "column"}
                onPick={(v) => set({ display: "flex", "flex-direction": v })}
                options={[
                  { id: "row", icon: <ArrowRight className="size-3.5" />, title: "In a row" },
                  { id: "column", icon: <ArrowDown className="size-3.5" />, title: "In a column" },
                ]}
              />
              <Num label="⇿" title="Gap between items (px)" value={num(cs.gap) ?? 0} min={0} onCommit={(n) => set({ gap: `${n}px` })} />
              <Num label="↔" title="Padding left and right (px)" value={num(cs["padding-left"])} min={0} onCommit={(n) => set({ "padding-left": `${n}px`, "padding-right": `${n}px` })} />
              <Num label="↕" title="Padding top and bottom (px)" value={num(cs["padding-top"])} min={0} onCommit={(n) => set({ "padding-top": `${n}px`, "padding-bottom": `${n}px` })} />
            </div>
            <Segmented
              label="Align items"
              value={(["flex-start", "center", "flex-end", "stretch"].includes(cs["align-items"]) ? cs["align-items"] : cs["align-items"] === "normal" ? "stretch" : null) as "center" | null}
              onPick={(v) => set({ "align-items": v })}
              options={[
                { id: "flex-start", icon: <AlignStartVertical className={cn("size-3.5", !row && "rotate-90")} />, title: "Align to the start" },
                { id: "center", icon: <AlignCenterVertical className={cn("size-3.5", !row && "rotate-90")} />, title: "Align to the centre" },
                { id: "flex-end", icon: <AlignEndVertical className={cn("size-3.5", !row && "rotate-90")} />, title: "Align to the end" },
                { id: "stretch", icon: <StretchVertical className={cn("size-3.5", !row && "rotate-90")} />, title: "Stretch" },
              ]}
            />
          </>
        ) : (
          (num(cs["padding-top"]) || num(cs["padding-left"])) && (
            <div className="grid grid-cols-2 gap-1.5">
              <Num label="↔" title="Padding left and right (px)" value={num(cs["padding-left"])} min={0} onCommit={(n) => set({ "padding-left": `${n}px`, "padding-right": `${n}px` })} />
              <Num label="↕" title="Padding top and bottom (px)" value={num(cs["padding-top"])} min={0} onCommit={(n) => set({ "padding-top": `${n}px`, "padding-bottom": `${n}px` })} />
            </div>
          )
        )}
      </Section>

      <Section title="Layer">
        <div className="flex items-center gap-1.5">
          <Slider min={0} max={100} value={[Math.round((num(cs.opacity) ?? 1) * 100)]} onValueChange={([v]) => set({ opacity: v === 100 ? null : String(v / 100) })} className="min-w-0 flex-1" aria-label="Opacity" />
          <Num label="◐" title="Opacity (%)" suffix="%" className="w-20" value={Math.round((num(cs.opacity) ?? 1) * 100)} min={0} max={100} onCommit={(n) => set({ opacity: n === 100 ? null : String(n / 100) })} />
        </div>
      </Section>

      {picked.text !== undefined && (
        <Section title="Text">
          <Textarea
            key={picked.selector + (own?.text ?? "") + "\0" + picked.text}
            defaultValue={picked.text}
            aria-label="Text"
            rows={2}
            onBlur={(e) => e.target.value !== picked.text && setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), (e.target as HTMLTextAreaElement).blur())}
            className="bg-muted/70 w-full resize-y rounded-xs border border-transparent px-1.5 py-1 text-xs outline-none hover:border-border focus:border-selection focus:bg-background"
          />
          {own?.text !== undefined && (
            <Button variant="link-quiet" size="inline" onClick={() => setText(null)} className="text-2xs">
              Put the original words back
            </Button>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            <Select value={toSelect(cs["font-weight"])} onValueChange={(v) => set({ "font-weight": fromSelect(v) })}>
              <SelectTrigger size="compact" variant="field" aria-label="Weight" className="w-full text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[300, 400, 500, 600, 700, 800].map((w) => (
                  <SelectItem key={w} value={String(String(w))}>
                    {{ 300: "Light", 400: "Regular", 500: "Medium", 600: "Semi bold", 700: "Bold", 800: "Extra bold" }[w]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex gap-1">
              <Num label="Aa" title="Font size (px)" value={num(cs["font-size"])} min={1} onCommit={(n) => set({ "font-size": `${n}px` })} className="flex-1" />
              <Select value="" onValueChange={(v) => fromSelect(v) && set({ "font-size": `${fromSelect(v)}px` })}>
                <SelectTrigger size="compact" variant="field" aria-label="Font size from the type scale" title="The type scale" className="w-7 justify-center px-0 *:data-[slot=select-value]:hidden">
                  <SelectValue placeholder="Scale" />
                </SelectTrigger>
                <SelectContent>
                  
                  {sw.type.map((s) => (
                    <SelectItem key={s} value={String(s)} className="text-foreground">
                      {s}px
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Num label="↨" title="Line height (px)" value={num(cs["line-height"])} min={0} onCommit={(n) => set({ "line-height": `${n}px` })} />
            <Num label="|A|" title="Letter spacing (px)" value={num(cs["letter-spacing"]) ?? 0} step={0.1} onCommit={(n) => set({ "letter-spacing": n ? `${n}px` : null })} />
          </div>
          <Segmented
            label="Text alignment"
            value={(cs["text-align"] === "start" ? "left" : cs["text-align"] === "end" ? "right" : cs["text-align"]) as "left"}
            onPick={(v) => set({ "text-align": v })}
            options={[
              { id: "left", icon: <AlignLeft className="size-3.5" />, title: "Align left" },
              { id: "center", icon: <AlignCenter className="size-3.5" />, title: "Align centre" },
              { id: "right", icon: <AlignRight className="size-3.5" />, title: "Align right" },
            ]}
          />
          <Paint label="Text colour" value={cs.color} edited={own?.styles.color} tokens={sw.text} onPick={(v) => set({ color: v })} />
          {c && (
            <p className={cn("text-2xs font-medium tabular-nums", c.ratio >= aa ? "text-success" : "text-danger")} title={`Text ${c.fg} on ${c.bg}`}>
              Contrast {c.ratio.toFixed(2)}:1 · {c.ratio >= aa ? "passes AA" : `fails AA (needs ${aa}:1)`}
            </p>
          )}
        </Section>
      )}

      <Section
        title="Fill"
        action={
          !fill && (
            <Button variant="quiet" size="icon-xs" onClick={() => set({ background: sw.surface[0]?.css ?? "#ffffff" })} className="rounded-xs" tooltip="Add a fill" aria-label="Add a fill">
              <Plus className="size-3.5" />
            </Button>
          )
        }
      >
        {fill || own?.styles.background ? <Paint label="Fill" value={cs["background-color"]} edited={own?.styles.background ?? own?.styles["background-color"]} tokens={sw.surface} onPick={(v) => set({ background: v })} onRemove={() => set({ background: "transparent" })} /> : null}
      </Section>

      <Section
        title="Stroke"
        action={
          !stroke && (
            <Button variant="quiet" size="icon-xs" onClick={() => set({ "border-width": "1px", "border-style": "solid", ...(toHex(cs["border-top-color"]) ? {} : { "border-color": sw.border[0]?.css ?? "currentColor" }) })} className="rounded-xs" tooltip="Add a stroke" aria-label="Add a stroke">
              <Plus className="size-3.5" />
            </Button>
          )
        }
      >
        {stroke ? (
          <div className="flex items-start gap-1.5">
            <div className="min-w-0 flex-1">
              <Paint label="Stroke" value={cs["border-top-color"]} edited={own?.styles["border-color"]} tokens={sw.border} onPick={(v) => set({ "border-color": v })} onRemove={() => set({ "border-width": "0px", "border-style": "none" })} />
            </div>
            <Num label="≡" title="Stroke weight (px)" className="w-16" value={num(cs["border-top-width"])} min={0} onCommit={(n) => set({ "border-width": `${n}px`, "border-style": n ? "solid" : "none" })} />
          </div>
        ) : null}
      </Section>
    </>
  )
}

/** Every changed layer the code does not have yet (select one to change it again): written in at Send. */
function Changes(p: Props & { commit: (next: ManualEdit[]) => void }) {
  const { manual, commit, picked } = p
  if (!manual.length) return null
  return (
    <Section
      title={`Changes · ${manual.length}`}
      action={
        <Button variant="danger-ghost" size="xs" onClick={async () => (await confirmDialog({ title: `Discard all ${manual.length} changes to ${p.entry.title}?`, action: "Discard", destructive: true })) && commit([])} className="rounded-xs text-2xs" title="Discard every change">
          <Trash2 className="size-3" /> Discard all
        </Button>
      }
    >
      <ul className="space-y-px">
        {manual.map((m) => (
          <li key={m.selector} className={cn("group flex items-start gap-1.5 rounded-xs px-1.5 py-1", picked?.selector === m.selector ? "bg-selection/10" : "hover:bg-accent")}>
            <button onClick={() => p.pick(m.selector)} className="min-w-0 flex-1 text-left">
              <span className="block truncate font-medium">{m.label}</span>
              <span className="text-muted-foreground block truncate text-2xs">{describeEdit(m)}</span>
            </button>
            <Button variant="danger-ghost" size="icon-xs" aria-label={`Undo the changes to ${m.label}`} onClick={() => commit(manual.filter((x) => x.selector !== m.selector))} className="mt-0.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100">
              <X className="size-3.5" />
            </Button>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-2xs leading-snug">What the rules could not write into the component&apos;s code: shown here on the canvas, kept with the project, and written in when you send it (or with the decisions: export or agent brief).</p>
    </Section>
  )
}
