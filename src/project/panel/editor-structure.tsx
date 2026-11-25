/**
 * The Editor's structure, as in a design tool: add from the app's library and theme (primary button first), the
 * layers (select, Shift-select, drag to reorder or into another layer), duplicate and delete, the keys a design tool
 * has for them, and undo/redo across both the visual edits and what was written into the code. Every structural
 * change is an EditOp (model/edit-ops.ts), applied by the same POST /__canvas/edit-ops the design agent uses.
 */
import { useEffect, useMemo, useRef, useState } from "react"
import { ChevronDown, ChevronRight, Component as ComponentIcon, Copy, EyeOff, Frame, Image as ImageIcon, LayoutList, Plus, RectangleHorizontal, Redo2, SquareDashed, Trash2, Type, Undo2 } from "lucide-react"
import { draftKey, type Project } from "@/projects"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import type { Entry } from "../model/types"
import type { ManualEdit, Picked } from "../model/manual"
import { childSelector, findLayer, indexOf, isRoot, parentOf, within, type EditLayers, type EditLibrary, type InsertKind, type LayerNode } from "../model/edit-ops"

/* ── undo and redo, across the edit layer and the code ── */

type Snap = { manual: ManualEdit[]; history: number | null }
type Steps = { past: Snap[]; future: Snap[]; seen: Snap | null; at: number }
const historyUrl = (project: string, entry: string) => `/__canvas/history?project=${encodeURIComponent(project)}&entry=${encodeURIComponent(entry)}`
/** Per component, for the session: kept when the tab closes (switching to Checks and back keeps what can be undone). */
const STEPS = new Map<string, Steps>()
const same = (a: Snap, b: Snap) => a.history === b.history && JSON.stringify(a.manual) === JSON.stringify(b.manual)

/**
 * Every change to the component is a step back: its edits and its code's version (its place in the component's
 * history) before it, whoever made it (a field, a drag on the canvas, an edit written into the code, the agent). So
 * ⌘Z undoes an edit written into the code as it undoes a colour. Changes close together (scrubbing a value, an edit
 * and the rules writing it in) are one step. With nothing recorded, undo and redo move the component's history, as
 * the header's Undo does.
 */
export function useEditorHistory(project: Project, entry: Entry, manual: ManualEdit[], setManual: (m: ManualEdit[]) => void, onDraftsChanged?: () => void) {
  const id = project.manifest.id
  const key = draftKey(entry.id)
  const k = `${id}/${key}`
  if (!STEPS.has(k)) STEPS.set(k, { past: [], future: [], seen: null, at: 0 })
  const steps = STEPS.get(k)!
  const [version, setVersion] = useState<{ index: number; count: number } | null>(null)
  const [, bump] = useState(0)
  /** An undo or redo on its way: the changes it brings are not new steps. */
  const applying = useRef<{ to: Snap; until: number } | null>(null)
  useEffect(() => {
    const load = () =>
      fetch(historyUrl(id, key))
        .then((r) => r.json())
        .then((h: { index: number; versions: unknown[] }) => setVersion({ index: h.index, count: h.versions.length }), () => {})
    void load()
    const hot = import.meta.hot
    const on = (d: { project: string; entry: string }) => d.project === id && d.entry === key && void load()
    hot?.on("canvas:history", on)
    return () => hot?.off("canvas:history", on)
  }, [id, key])
  const manualKey = JSON.stringify(manual)
  useEffect(() => {
    if (!version) return
    const now: Snap = { manual, history: version.index }
    const a = applying.current
    if (a && Date.now() < a.until) {
      if (same(now, a.to)) applying.current = null
      steps.seen = now
      return
    }
    applying.current = null
    if (!steps.seen || same(steps.seen, now)) return void (steps.seen = now)
    // a new step, unless this change follows another closely (one gesture, or an edit and its writing-in)
    if (Date.now() - steps.at > 1500) {
      steps.past = [...steps.past.slice(-79), steps.seen]
      steps.future = []
    }
    steps.at = Date.now()
    steps.seen = now
    bump((n) => n + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manualKey, version?.index])
  const moveHistory = async (body: Record<string, unknown>) => {
    await fetch("/__canvas/history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: id, entry: key, ...body }) }).catch(() => {})
    onDraftsChanged?.()
  }
  const go = async (dir: "undo" | "redo") => {
    const from = dir === "undo" ? steps.past : steps.future
    const to = dir === "undo" ? steps.future : steps.past
    const step = from.pop()
    const now: Snap = { manual, history: version?.index ?? null }
    if (!step) {
      // nothing recorded here: step through the component's versions, as the header does
      if (version && (dir === "undo" ? version.index > 0 : version.index < version.count - 1)) await moveHistory({ action: dir })
      return
    }
    to.push(now)
    steps.at = 0
    applying.current = { to: step, until: Date.now() + 4000 }
    bump((n) => n + 1)
    if (step.history !== null && version && step.history !== version.index) await moveHistory({ to: step.history })
    if (JSON.stringify(step.manual) !== manualKey) setManual(step.manual)
  }
  const canUndo = steps.past.length > 0 || (!!version && version.index > 0)
  const canRedo = steps.future.length > 0 || (!!version && version.index < version.count - 1)
  return { commit: (next: ManualEdit[]) => setManual(next), undo: () => go("undo"), redo: () => go("redo"), canUndo, canRedo }
}

/* ── where an added element goes ── */

const BOXES = new Set(["div", "section", "main", "article", "aside", "header", "footer", "nav", "form", "ul", "ol", "li", "fieldset", "dialog"])
/** A layer that holds others (a frame): something added goes inside it. */
export const isBox = (n: LayerNode | undefined) => !!n && !n.instance && n.text === undefined && (n.children.length > 0 || BOXES.has(n.tag))

/** Inside the selected layer when it is a frame, else right after it (as a design tool does); the component's outside when nothing is selected. */
export function insertTarget(picked: Picked | null, layers: EditLayers | null): { parent: string; index: number } | null {
  const sel = picked?.selector ?? layers?.roots[0]?.selector
  if (!sel) return null
  const node = findLayer(layers, sel)?.node
  if (isBox(node)) return { parent: sel, index: node!.children.length }
  if (isRoot(layers, sel)) return node ? { parent: sel, index: node.children.length } : null
  const parent = parentOf(sel)
  return parent ? { parent, index: indexOf(sel) + 1 } : null
}

/* ── the toolbar ── */

const ADD: Array<{ kind: InsertKind; label: string; icon: React.ReactNode; hint: string }> = [
  { kind: "card", label: "Card", icon: <Frame className="size-3.5" />, hint: "The theme's surface, with a heading and text" },
  { kind: "heading", label: "Heading", icon: <Type className="size-3.5" />, hint: "On the theme's type scale" },
  { kind: "text", label: "Text", icon: <Type className="size-3" />, hint: "On the theme's type scale" },
  { kind: "rectangle", label: "Rectangle", icon: <RectangleHorizontal className="size-3.5" />, hint: "A theme fill and radius" },
  { kind: "stack", label: "Stack (auto layout)", icon: <LayoutList className="size-3.5" />, hint: "A column to put other elements in" },
  { kind: "image", label: "Image", icon: <ImageIcon className="size-3.5" />, hint: "A placeholder picture" },
]

export function EditorToolbar(p: {
  lib: EditLibrary
  onAdd: (kind: InsertKind, variant?: string) => void
  onDuplicate: () => void
  onDelete: () => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
  canAdd: boolean
  canChange: boolean
  busy: boolean
}) {
  const b = p.lib.button
  const variants = b ? Object.keys(b.variants) : []
  const first = b?.variant
  return (
    <div role="toolbar" aria-label="Edit" className="bg-background flex items-center gap-1 rounded-xl border p-1 shadow-lg">
      <Button variant="field" size="xs" onClick={() => p.onAdd("button", first)} disabled={!p.canAdd || p.busy} className="rounded-xs" tooltip={`Add the app's ${b?.name ?? "button"}${first ? ` (${first})` : ""}: inside the selected frame, or after the selected layer`}>
        <Plus className="size-3.5" /> {first ? `${first[0].toUpperCase()}${first.slice(1)} button` : "Button"}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="quiet" size="xs" disabled={!p.canAdd || p.busy} className="rounded-xs" aria-label="Add something else">
            Add <ChevronDown className="size-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="center" sideOffset={8} className="w-60">
          <DropdownMenuLabel className="text-2xs">From the app&apos;s library and theme</DropdownMenuLabel>
          {variants.length > 1 && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="text-xs">
                <ComponentIcon className="size-3.5 text-primary" /> {b!.name}, in a variant
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {variants.map((v) => (
                  <DropdownMenuItem key={v} onSelect={() => p.onAdd("button", v)} className="text-xs">
                    {v}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
          {ADD.map((a) => (
            <DropdownMenuItem key={a.kind} onSelect={() => p.onAdd(a.kind)} className="flex-col items-start gap-0 text-xs">
              <span className="flex items-center gap-1.5">
                {a.icon} {a.label}
              </span>
              <span className="text-muted-foreground text-2xs">{a.hint}</span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <p className="text-muted-foreground px-2 py-1 text-2xs leading-snug">Written into the code when the rules can place it; otherwise added to the edit layer, written in at Send.</p>
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="bg-border mx-0.5 h-4 w-px" />
      <Button variant="quiet" size="icon-xs" onClick={p.onDuplicate} disabled={!p.canChange || p.busy} className="rounded-xs" tooltip="Duplicate (⌘D)" aria-label="Duplicate">
        <Copy className="size-3.5" />
      </Button>
      <Button variant="quiet" size="icon-xs" onClick={p.onDelete} disabled={!p.canChange || p.busy} className="rounded-xs" tooltip="Delete (⌫)" aria-label="Delete">
        <Trash2 className="size-3.5" />
      </Button>
      <span className="bg-border mx-0.5 h-4 w-px" />
      <Button variant="quiet" size="icon-xs" onClick={p.undo} disabled={!p.canUndo} className="rounded-xs" tooltip="Undo (⌘Z)" aria-label="Undo">
        <Undo2 className="size-3.5" />
      </Button>
      <Button variant="quiet" size="icon-xs" onClick={p.redo} disabled={!p.canRedo} className="rounded-xs" tooltip="Redo (⇧⌘Z)" aria-label="Redo">
        <Redo2 className="size-3.5" />
      </Button>
    </div>
  )
}

/* ── the layers ── */

type Drop = { target: string; where: "before" | "after" | "into" }

/** The move a drop makes: a parent and an index among its children without the one moved. */
export function dropMove(layers: EditLayers, dragged: string, d: Drop): { parent: string; index: number } | null {
  if (within(d.target, dragged)) return null
  if (d.where === "into") {
    const n = findLayer(layers, d.target)?.node
    return n ? { parent: d.target, index: n.children.filter((c) => c.selector !== dragged).length } : null
  }
  const parent = parentOf(d.target)
  const pn = parent ? findLayer(layers, parent)?.node : null
  if (!parent || !pn) return null
  const others = pn.children.filter((c) => c.selector !== dragged)
  const i = others.findIndex((c) => c.selector === d.target)
  return { parent, index: i + (d.where === "after" ? 1 : 0) }
}

/** The component's layers: select (Shift adds), drag to reorder or onto a frame to move into it. */
export function LayersList({ layers, picked, pick, onMove }: { layers: EditLayers | null; picked: Picked | null; pick: (selector: string, add?: boolean) => void; onMove: (selector: string, parent: string, index: number) => void }) {
  const selected = useMemo(() => new Set([picked?.selector, ...(picked?.also ?? []).map((a) => a.selector)].filter(Boolean) as string[]), [picked])
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [drag, setDrag] = useState<string | null>(null)
  const [drop, setDrop] = useState<Drop | null>(null)
  // dragging a layer, with the pointer (it works with a mouse, a pen and touch alike): a line shows where it goes,
  // or a ring the frame it goes into
  const press = useRef<{ sel: string; x: number; y: number; started: boolean } | null>(null)
  const dropRef = useRef<Drop | null>(null)
  dropRef.current = drop
  const swallowClick = useRef(false)
  const moveRef = useRef(onMove)
  moveRef.current = onMove
  const layersRef = useRef(layers)
  layersRef.current = layers
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const p = press.current
      if (!p) return
      if (!p.started && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 4) return
      if (!p.started) (p.started = true), setDrag(p.sel)
      const row = (document.elementFromPoint(e.clientX, e.clientY) as Element | null)?.closest<HTMLElement>("[data-layer-row]")
      const target = row?.dataset.selector
      if (!row || !target || within(target, p.sel)) return setDrop(null)
      const r = row.getBoundingClientRect()
      const y = (e.clientY - r.top) / r.height
      const node = findLayer(layersRef.current, target)
      const root = !node?.parent
      const box = isBox(node?.node)
      setDrop({ target, where: root ? "into" : box ? (y < 0.3 ? "before" : y > 0.7 ? "after" : "into") : y < 0.5 ? "before" : "after" })
    }
    const up = () => {
      const p = press.current
      press.current = null
      if (p?.started) {
        swallowClick.current = true
        const d = dropRef.current
        const m = d && layersRef.current ? dropMove(layersRef.current, p.sel, d) : null
        if (m) moveRef.current(p.sel, m.parent, m.index)
      }
      setDrag(null)
      setDrop(null)
    }
    addEventListener("pointermove", move)
    addEventListener("pointerup", up)
    return () => (removeEventListener("pointermove", move), removeEventListener("pointerup", up))
  }, [])
  if (!layers?.roots.length) return <p className="text-muted-foreground px-3 py-2 text-2xs">The layers show once the component has drawn.</p>
  // what holds the selection is open; the first two levels are open to start with
  const isOpen = (n: LayerNode, depth: number) => open[n.selector] ?? (depth < 2 || [...selected].some((s) => s !== n.selector && within(s, n.selector)))
  const row = (n: LayerNode, depth: number): React.ReactNode => {
    const on = selected.has(n.selector)
    const kids = n.children.length > 0
    const here = drop?.target === n.selector ? drop.where : null
    return (
      <li key={n.selector} role="treeitem" aria-selected={on} aria-expanded={kids ? isOpen(n, depth) : undefined}>
        <div
          data-layer-row=""
          tabIndex={on ? 0 : -1}
          data-selector={n.selector}
          onPointerDown={(e) => {
            if (e.button !== 0 || depth === 0 || (e.target as Element).closest("button")) return
            press.current = { sel: n.selector, x: e.clientX, y: e.clientY, started: false }
          }}
          onClick={(e) => (swallowClick.current ? (swallowClick.current = false) : pick(n.selector, e.shiftKey))}
          className={cn(
            "group relative flex h-6 cursor-default items-center gap-1 rounded-xs pr-1 text-xs select-none",
            on ? "bg-selection/15 text-foreground" : "hover:bg-accent",
            n.hidden && "opacity-50",
            here === "into" && "ring-selection bg-selection/10 ring-2",
            drag === n.selector && "opacity-40",
          )}
          style={{ paddingLeft: 4 + depth * 12 }}
          title={n.cls ? `<${n.tag} class="${n.cls}">` : `<${n.tag}>`}
        >
          {here === "before" && <span aria-hidden className="bg-selection pointer-events-none absolute right-0 -top-px h-0.5 rounded-full" style={{ left: 4 + depth * 12 }} />}
          {here === "after" && <span aria-hidden className="bg-selection pointer-events-none absolute right-0 -bottom-px h-0.5 rounded-full" style={{ left: 4 + depth * 12 }} />}
          {kids ? (
            <button onClick={(e) => (e.stopPropagation(), setOpen((o) => ({ ...o, [n.selector]: !isOpen(n, depth) })))} aria-label={isOpen(n, depth) ? "Close" : "Open"} className="text-muted-foreground flex size-4 shrink-0 items-center justify-center">
              <ChevronRight className={cn("size-3 transition-transform", isOpen(n, depth) && "rotate-90")} />
            </button>
          ) : (
            <span className="size-4 shrink-0" />
          )}
          {n.instance || /^[A-Z]/.test(n.name) ? <ComponentIcon className="size-3 shrink-0 text-primary" /> : n.text !== undefined ? <Type className="text-muted-foreground size-3 shrink-0" /> : n.tag === "img" ? <ImageIcon className="text-muted-foreground size-3 shrink-0" /> : <Frame className="text-muted-foreground size-3 shrink-0" />}
          <span className={cn("min-w-0 flex-1 truncate", (n.instance || /^[A-Z]/.test(n.name)) && "text-primary")}>
            {n.instance?.name ?? n.name}
            {n.instance?.variant && <span className="text-muted-foreground"> · {n.instance.variant}</span>}
            {n.text && <span className="text-muted-foreground"> · {n.text.slice(0, 28)}</span>}
          </span>
          {n.added && (
            <span className="text-warning flex shrink-0 items-center" title="Added in the edit layer: written into the code at Send">
              <SquareDashed className="size-3" />
            </span>
          )}
          {n.hidden && <EyeOff className="text-muted-foreground size-3 shrink-0" aria-label="Hidden" />}
        </div>
        {kids && isOpen(n, depth) && <ul role="group">{n.children.map((c) => row(c, depth + 1))}</ul>}
      </li>
    )
  }
  return (
    <ul role="tree" aria-label="Layers" aria-multiselectable className={cn("max-h-64 overflow-y-auto px-1.5 pb-2", drag && "cursor-grabbing")}>
      {layers.roots.map((r) => row(r, 0))}
    </ul>
  )
}

/* ── keys ── */

export type EditorKey = { key: string; shift: boolean; meta: boolean; alt: boolean }

/**
 * The keys a design tool has, pressed in the edit layer (the frame tells the canvas) or on the canvas with nothing
 * else focused: ⌫ delete, ⌘D duplicate, ⌘Z / ⇧⌘Z undo and redo, arrows nudge (⇧ by 10), ⌥↑ ⌥↓ and ⌘[ ⌘] reorder,
 * Esc / ⇧Enter the parent, Enter the first child, Tab / ⇧Tab the next and previous layer.
 */
/** The components whose Edit tab is open: their keys are the Editor's (usePanelUndoKeys gives way). */
const EDITING = new Map<string, number>()

export function useEditorKeys(entryId: string, act: (k: EditorKey) => boolean) {
  const ref = useRef(act)
  ref.current = act
  useEffect(() => {
    EDITING.set(entryId, (EDITING.get(entryId) ?? 0) + 1)
    return () => void EDITING.set(entryId, (EDITING.get(entryId) ?? 1) - 1)
  }, [entryId])
  useEffect(() => {
    const fromFrame = (e: Event) => {
      const d = (e as CustomEvent<EditorKey & { entry: string }>).detail
      if (d.entry === entryId) ref.current(d)
    }
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || t.isContentEditable) return
      const meta = e.metaKey || e.ctrlKey
      // with a control focused (a button, a menu), only the ⌘ keys: the rest are that control's
      const free = t === document.body || t.hasAttribute("data-layer-row")
      if (!meta && !free) return
      if (["Escape", "Tab"].includes(e.key) && !t.hasAttribute("data-layer-row")) return
      if (ref.current({ key: e.key, shift: e.shiftKey, meta, alt: e.altKey })) (e.preventDefault(), e.stopPropagation())
    }
    addEventListener("fettle:edit-key", fromFrame)
    // before the canvas's own keys (Escape there closes the panel)
    addEventListener("keydown", onKey, true)
    return () => {
      removeEventListener("fettle:edit-key", fromFrame)
      removeEventListener("keydown", onKey, true)
    }
  }, [entryId])
}

/**
 * ⌘Z / ⇧⌘Z wherever the component's panel is open (any tab, and on the canvas with it selected), except while typing
 * in a field: what the header's Undo and Redo do. In the Edit tab the Editor's own undo takes them (useEditorKeys).
 */
export function usePanelUndoKeys(entryId: string, go: (dir: "undo" | "redo") => void) {
  const ref = useRef(go)
  ref.current = go
  useEffect(() => {
    const mine = () => !(EDITING.get(entryId) ?? 0)
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !mine() || !(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "z") return
      const t = e.target as HTMLElement
      if (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || t.isContentEditable) return
      e.preventDefault()
      ref.current(e.shiftKey ? "redo" : "undo")
    }
    const fromFrame = (e: Event) => {
      const d = (e as CustomEvent<EditorKey & { entry: string }>).detail
      if (d.entry === entryId && mine() && d.meta && d.key.toLowerCase() === "z") ref.current(d.shift ? "redo" : "undo")
    }
    addEventListener("keydown", onKey)
    addEventListener("fettle:edit-key", fromFrame)
    return () => (removeEventListener("keydown", onKey), removeEventListener("fettle:edit-key", fromFrame))
  }, [entryId])
}

/** The layer next to it (Tab), the first one inside it (Enter), or its parent (Esc). */
export function neighbour(layers: EditLayers | null, sel: string, to: "next" | "prev" | "child" | "parent"): string | null {
  const f = findLayer(layers, sel)
  if (!f) return to === "parent" ? parentOf(sel) : null
  if (to === "child") return f.node.children[0]?.selector ?? null
  if (to === "parent") return f.parent?.selector ?? null
  const sibs = f.parent?.children ?? layers!.roots
  return sibs[f.index + (to === "next" ? 1 : -1)]?.selector ?? null
}

/** The selector an element added at parent/index gets. */
export const addedSelector = (parent: string, tag: string, index: number) => childSelector(parent, tag, index)
