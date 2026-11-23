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

type Step = { manual: ManualEdit[]; history: number | null }
const historyUrl = (project: string, entry: string) => `/__canvas/history?project=${encodeURIComponent(project)}&entry=${encodeURIComponent(entry)}`

/**
 * Each change is a step back. A step remembers the edits and the code's version (its place in the component's
 * history) before it, so undoing a change that was written into the code takes the code back too. A run of changes
 * to the same thing (scrubbing, the colour picker) is one step.
 */
export function useEditorHistory(project: Project, entry: Entry, manual: ManualEdit[], setManual: (m: ManualEdit[]) => void, onDraftsChanged?: () => void) {
  const id = project.manifest.id
  const key = draftKey(entry.id)
  const past = useRef<Step[]>([])
  const future = useRef<Step[]>([])
  const last = useRef<{ key: string; at: number }>({ key: "", at: 0 })
  const version = useRef<number | null>(null)
  const [, bump] = useState(0)
  const manualRef = useRef(manual)
  manualRef.current = manual
  useEffect(() => {
    past.current = []
    future.current = []
    version.current = null
    const load = () =>
      fetch(historyUrl(id, key))
        .then((r) => r.json())
        .then((h: { index: number }) => void (version.current = h.index), () => {})
    void load()
    const hot = import.meta.hot
    const on = (d: { project: string; entry: string }) => d.project === id && d.entry === key && void load()
    hot?.on("canvas:history", on)
    return () => hot?.off("canvas:history", on)
  }, [id, key])
  const now = (): Step => ({ manual: manualRef.current, history: version.current })
  /** Remember the state before a change (a structural one is made on the server). */
  const record = (runKey = "") => {
    const t = Date.now()
    const run = !!runKey && runKey === last.current.key && t - last.current.at < 800
    last.current = { key: runKey, at: t }
    if (!run) past.current = [...past.current.slice(-49), now()]
    future.current = []
    bump((n) => n + 1)
  }
  const commit = (next: ManualEdit[], runKey = "") => {
    record(runKey)
    setManual(next)
  }
  const go = async (from: typeof past, to: typeof future) => {
    const step = from.current.pop()
    if (!step) return
    to.current.push(now())
    last.current = { key: "", at: 0 }
    bump((n) => n + 1)
    if (step.history !== null && version.current !== null && step.history !== version.current) {
      await fetch("/__canvas/history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: id, entry: key, to: step.history }) }).catch(() => {})
      version.current = step.history
      onDraftsChanged?.()
    }
    setManual(step.manual)
  }
  return { record, commit, undo: () => go(past, future), redo: () => go(future, past), canUndo: past.current.length > 0, canRedo: future.current.length > 0 }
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
    <div className="flex items-center gap-1 border-b px-3 py-1">
      <Button variant="field" size="xs" onClick={() => p.onAdd("button", first)} disabled={!p.canAdd || p.busy} className="rounded-xs" tooltip={`Add the app's ${b?.name ?? "button"}${first ? ` (${first})` : ""}: inside the selected frame, or after the selected layer`}>
        <Plus className="size-3.5" /> {first ? `${first[0].toUpperCase()}${first.slice(1)} button` : "Button"}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="quiet" size="xs" disabled={!p.canAdd || p.busy} className="rounded-xs" aria-label="Add something else">
            Add <ChevronDown className="size-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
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
      <span className="flex-1" />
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
          draggable={depth > 0}
          onDragStart={(e) => (setDrag(n.selector), e.dataTransfer.setData("text/plain", n.selector), (e.dataTransfer.effectAllowed = "move"))}
          onDragEnd={() => (setDrag(null), setDrop(null))}
          onDragOver={(e) => {
            if (!drag || within(n.selector, drag)) return
            e.preventDefault()
            const r = e.currentTarget.getBoundingClientRect()
            const y = (e.clientY - r.top) / r.height
            setDrop({ target: n.selector, where: depth === 0 ? "into" : y < 0.3 ? "before" : y > 0.7 || !isBox(n) ? "after" : "into" })
          }}
          onDragLeave={() => setDrop((d) => (d?.target === n.selector ? null : d))}
          onDrop={(e) => {
            e.preventDefault()
            const m = drag && drop ? dropMove(layers, drag, drop) : null
            if (m && drag) onMove(drag, m.parent, m.index)
            setDrag(null)
            setDrop(null)
          }}
          onClick={(e) => pick(n.selector, e.shiftKey)}
          className={cn(
            "group relative flex h-6 cursor-default items-center gap-1 rounded-xs pr-1 text-xs select-none",
            on ? "bg-selection/15 text-foreground" : "hover:bg-accent",
            n.hidden && "opacity-50",
            here === "into" && "ring-selection ring-1",
          )}
          style={{ paddingLeft: 4 + depth * 12 }}
          title={n.cls ? `<${n.tag} class="${n.cls}">` : `<${n.tag}>`}
        >
          {here === "before" && <span className="bg-selection absolute inset-x-0 top-0 h-0.5" />}
          {here === "after" && <span className="bg-selection absolute inset-x-0 bottom-0 h-0.5" />}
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
    <ul role="tree" aria-label="Layers" aria-multiselectable className="max-h-64 overflow-y-auto px-1.5 pb-2">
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
export function useEditorKeys(entryId: string, act: (k: EditorKey) => boolean) {
  const ref = useRef(act)
  ref.current = act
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
