/**
 * Wonky Watch (the spacing check), a widget at the bottom of the canvas while a component or screen is selected.
 *
 * On, the component's frame becomes a picture of itself: what is selected in it (the component at first) has its
 * spacing drawn, its padding, its gaps and those of what it holds, and what is off shows in red. A click selects as
 * in a design tool (at the selection's level; inside it, a level deeper; Escape or the path here goes up; ⌘-click
 * takes what is under the pointer). The card lists what is off in it, by kind, with the ways to fix each (one side's
 * number or the other's, or a number typed for both), and Straighten all fixes them all. A finding's
 * red tag on the canvas opens the same fixes. A fix is an edit, undone like any other.
 */
import { useEffect, useRef, useState } from "react"
import { ChevronDown, ChevronUp, CircleCheck, GripVertical, Redo2, Ruler, Undo2, Wand2 } from "lucide-react"
import type { ProblemView } from "@/preview/measure"
import type { Project } from "@/projects"
import type { Entry } from "../model/types"
import type { ManualEdit } from "../model/manual"
import { useEditorHistory, useEditorKeys } from "./editor-structure"
import { fixSpacing, markSpacing, pickSpacing, spacingCheck, useSpacingCheck, type SpacingReport } from "../model/spacing-check"
import { Button } from "@/components/ui/button"
import { FindingLink, type Link } from "./finding-link"
import { framePlace } from "../fixes/mark-finding"
import { cn } from "@/lib/utils"

/** What the frame Wonky Watch follows (the first of the component's frames to report) said last. */
function useSpacingReport(entry: string): { report: SpacingReport | null } {
  const [report, setReport] = useState<SpacingReport | null>(null)
  const follow = useRef<string | null>(null)
  useEffect(() => {
    setReport(null)
    follow.current = null
    const on = (e: Event) => {
      const d = (e as CustomEvent<SpacingReport>).detail
      if (d.entry !== entry) return
      follow.current ??= d.frame
      if (d.frame === follow.current) setReport(d)
    }
    addEventListener("fettle:spacing", on)
    return () => removeEventListener("fettle:spacing", on)
  }, [entry])
  return { report: useSpacingCheck() ? report : null }
}

/** Outside Edit, Wonky Watch's fixes are undone here (and with ⌘Z), as the Editor's toolbar undoes them in Edit. */
export type WonkyHistory = { project: Project; entry: Entry; manual: ManualEdit[]; setManual: (m: ManualEdit[]) => void; onDraftsChanged?: () => void }

/** The kinds of finding, in the order the card lists them, as a person names them. */
const KINDS: Array<[ProblemView["kind"], string]> = [
  ["moved", "Moved by hand"],
  ["padding", "Padding"],
  ["around", "Space around"],
  ["gap", "Gaps"],
  ["line", "Alignment"],
  ["radius", "Corners"],
  ["overlap", "Overlaps"],
]

const MOVED = "fettle:wonky-offset"
/**
 * The card moved by its title row, anywhere on the screen (kept in this browser). Double-click the title to put it
 * back in its place at the bottom. It never leaves the window: a resize or a taller card pulls it back in.
 */
function useCardDrag() {
  const ref = useRef<HTMLDivElement>(null)
  const [offset, setOffset] = useState<{ x: number; y: number }>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(MOVED) ?? "null") as { x: number; y: number } | null
      return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? v : { x: 0, y: 0 }
    } catch {
      return { x: 0, y: 0 }
    }
  })
  const save = (v: { x: number; y: number }) => {
    try {
      localStorage.setItem(MOVED, JSON.stringify(v))
    } catch {
      /* not kept: it still applies now */
    }
  }
  /** The offset that keeps the card inside the window, from where it would be with `o`. */
  const inside = (o: { x: number; y: number }) => {
    const el = ref.current
    if (!el) return o
    const r = el.getBoundingClientRect()
    // where it is with no offset
    const left = r.left - offsetRef.current.x
    const top = r.top - offsetRef.current.y
    const m = 8
    return {
      x: Math.round(Math.min(Math.max(o.x, m - left), window.innerWidth - m - r.width - left)),
      y: Math.round(Math.min(Math.max(o.y, m - top), window.innerHeight - m - r.height - top)),
    }
  }
  const offsetRef = useRef(offset)
  offsetRef.current = offset
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const keep = () => setOffset((o) => {
      const n = inside(o)
      return n.x === o.x && n.y === o.y ? o : n
    })
    keep()
    const ro = new ResizeObserver(keep)
    ro.observe(el)
    addEventListener("resize", keep)
    return () => (ro.disconnect(), removeEventListener("resize", keep))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    // the switch and the buttons in the title row are pressed, not dragged
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return
    e.preventDefault()
    const start = { x: e.clientX, y: e.clientY, o: offsetRef.current }
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => setOffset(inside({ x: start.o.x + ev.clientX - start.x, y: start.o.y + ev.clientY - start.y }))
    const up = () => {
      target.removeEventListener("pointermove", move)
      target.removeEventListener("pointerup", up)
      target.removeEventListener("pointercancel", up)
      save(offsetRef.current)
    }
    target.addEventListener("pointermove", move)
    target.addEventListener("pointerup", up)
    target.addEventListener("pointercancel", up)
  }
  const reset = () => (setOffset({ x: 0, y: 0 }), save({ x: 0, y: 0 }))
  const moved = offset.x !== 0 || offset.y !== 0
  return { ref, style: moved ? { transform: `translate(${offset.x}px, ${offset.y}px)` } : undefined, handle: { onPointerDown, onDoubleClick: reset }, moved }
}

const COLLAPSED = "fettle:wonky-collapsed"
function useCollapsed(): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED) === "1"
    } catch {
      return false
    }
  })
  return [
    v,
    (next) => {
      setV(next)
      try {
        localStorage.setItem(COLLAPSED, next ? "1" : "0")
      } catch {
        /* not kept: it still applies now */
      }
    },
  ]
}

/**
 * A compact card: the title with the switch and minimise; then Straighten all, Undo and Redo; then what is off, by
 * kind, each with its fixes. Minimised, only the title row (with the count) stays.
 */
export function WonkyWidget({ entry, edit, history }: { entry: string; edit?: boolean; history?: WonkyHistory }) {
  const on = useSpacingCheck()
  const { report } = useSpacingReport(entry)
  const here = report?.problems.filter((p) => p.inScope) ?? []
  const [collapsed, setCollapsed] = useCollapsed()
  const target = { entry, frame: report?.frame }
  const pick = (selector: string) => pickSpacing({ ...target, selector })
  const open = on && !collapsed
  /** The option pointed at: a line from it to the number it takes on the canvas. */
  const [link, setLink] = useState<Link | null>(null)
  // Use other (-1): a line to each place its number would change (both sides, the gap, the corners)
  const point = (id: string, option: number, from: HTMLElement | null) =>
    setLink(!from ? null : option < 0 ? { from: from.getBoundingClientRect(), to: [], toEach: changesOnPage(entry, id), fromTop: true } : { from: from.getBoundingClientRect(), to: spotsOnPage(entry, id, option), fromTop: true })
  useEffect(() => setLink(null), [report])
  const drag = useCardDrag()
  // fewer things off than a moment ago: said, in green, for a moment (the canvas lights up what changed)
  const [fixed, setFixed] = useState(0)
  const before = useRef<number | null>(null)
  useEffect(() => {
    if (!report) return
    const n = here.length
    if (before.current !== null && n < before.current) {
      setFixed(before.current - n)
      const t = setTimeout(() => setFixed(0), 2200)
      before.current = n
      return () => clearTimeout(t)
    }
    before.current = n
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report])
  useEffect(() => void (before.current = null), [entry])
  return (
    <div ref={drag.ref} style={drag.style} role="group" aria-label="Wonky Watch" className="bg-background pointer-events-auto relative z-20 flex w-72 max-w-full flex-col overflow-hidden rounded-xl border text-xs shadow-lg">
      {/* 1: the title (drag it to move the card; double-click puts it back), the switch, minimise */}
      <div {...drag.handle} className="flex cursor-grab touch-none items-center gap-1.5 py-1.5 pr-1 pl-1 select-none active:cursor-grabbing" title={drag.moved ? "Drag to move · double-click to put it back" : "Drag to move it anywhere"}>
        <GripVertical className="text-muted-foreground/60 size-3.5 shrink-0" aria-hidden="true" />
        <Ruler className={cn("size-3.5 shrink-0", on ? "text-primary" : "text-muted-foreground")} />
        <span className="font-semibold">Wonky Watch</span>
        {on && report && (here.length ? <span className="bg-danger/10 text-danger rounded-full px-1.5 font-semibold tabular-nums">{here.length}</span> : <CircleCheck className="text-success size-3.5" aria-label="All straight" />)}
        <button
          role="switch"
          aria-checked={on}
          aria-label="Wonky Watch"
          onClick={() => spacingCheck.set(!on)}
          title={on ? "Turn off: no more spacing overlay or fixes" : "Turn on: the spacing of what is selected, and what is off in red, with its fixes. In the frame: click to select, click again to go in, Esc to go up, ⌘-click for what is under the pointer."}
          className={cn("relative ml-auto h-4 w-7 shrink-0 rounded-full transition-colors", on ? "bg-primary" : "bg-muted-foreground/30")}
        >
          <span className={cn("absolute top-0.5 size-3 rounded-full bg-white shadow-sm transition-all", on ? "left-3.5" : "left-0.5")} />
        </button>
        <Button variant="quiet" size="icon-xs" className="size-6 shrink-0" disabled={!on} onClick={() => setCollapsed(!collapsed)} aria-expanded={open} aria-label={collapsed ? "Expand Wonky Watch" : "Minimise Wonky Watch"} tooltip={collapsed ? "Expand" : "Minimise"}>
          {collapsed ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
        </Button>
      </div>
      {/* 2: the actions (kept mounted while minimised, so the undo history keeps counting) */}
      {on && (
        <div className={cn("flex items-center gap-1 border-t px-1.5 py-1", !open && "hidden")}>
          <Button variant="default" size="xs" className="h-6 gap-1 rounded-md px-2" disabled={!here.length} onClick={() => fixSpacing({ ...target, id: null })} tooltip={here.length ? `Fix all ${here.length}, each with its first fix. Undo takes them back.` : "Nothing to straighten"}>
            <Wand2 className="size-3.5" /> Straighten all
          </Button>
          {!edit && history && <WonkyUndo {...history} />}
          {fixed > 0 ? (
            <span role="status" className="text-success animate-in fade-in zoom-in-95 ml-auto flex items-center gap-1 truncate pr-1 font-semibold">
              <CircleCheck className="size-3.5" /> {fixed > 1 ? `${fixed} fixed` : "Fixed"}
            </span>
          ) : (
            <span className="text-muted-foreground ml-auto truncate pr-1">{!report ? "Measuring…" : here.length ? `${here.length} off` : "All straight"}</span>
          )}
        </div>
      )}
      {/* 3: what is off, by kind, each with its fixes */}
      {open && here.length > 0 && (
        <div className="max-h-64 overflow-y-auto border-t" aria-label="What is off">
          {KINDS.filter(([k]) => here.some((p) => p.kind === k)).map(([k, label]) => (
            <section key={k}>
              <h3 className="bg-muted/50 text-muted-foreground px-2.5 py-0.5 text-2xs font-semibold tracking-wide uppercase">
                {label} · {here.filter((p) => p.kind === k).length}
              </h3>
              <ul className="divide-y">
                {here
                  .filter((p) => p.kind === k)
                  .map((p) => (
                    <Finding key={p.id} p={p} onPick={() => pick(p.selector)} onMark={(m) => markSpacing(entry, m ? p.selector : null)} onPoint={(option, el) => point(p.id, option, el)} onFix={(value) => fixSpacing({ ...target, id: p.id, value })} />
                  ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <FindingLink link={link} />
    </div>
  )
}

/** Undo and redo of the component's edits (Wonky Watch's fixes among them), and ⌘Z / ⇧⌘Z, while Edit is closed. */
function WonkyUndo(h: WonkyHistory) {
  const { undo, redo, canUndo, canRedo } = useEditorHistory(h.project, h.entry, h.manual, h.setManual, h.onDraftsChanged)
  useEditorKeys(h.entry.id, (k) => {
    if (!k.meta || k.key.toLowerCase() !== "z") return false
    void (k.shift ? redo() : undo())
    return true
  })
  return (
    <span className="flex items-center" role="group" aria-label="Undo and redo">
      <Button variant="quiet" size="icon-xs" className="size-6" disabled={!canUndo} onClick={() => void undo()} aria-label="Undo" tooltip="Undo (⌘Z)">
        <Undo2 className="size-3.5" />
      </Button>
      <Button variant="quiet" size="icon-xs" className="size-6" disabled={!canRedo} onClick={() => void redo()} aria-label="Redo" tooltip="Redo (⇧⌘Z)">
        <Redo2 className="size-3.5" />
      </Button>
    </span>
  )
}

type SpotFn = (id: string, option: number) => { left: number; top: number; right: number; bottom: number } | null
/** Where a finding's option points, in each of the component's frames, on the page (-1: the element itself). */
function spotsOnPage(entry: string, id: string, option: number): DOMRect[] {
  return [...document.querySelectorAll<HTMLIFrameElement>(`[data-fit="${CSS.escape(entry)}"] iframe`)].flatMap((f) => {
    try {
      const b = (f.contentWindow as unknown as { __wonkySpot?: SpotFn } | null)?.__wonkySpot?.(id, option)
      return b ? [framePlace(f, { left: b.left, top: b.top, width: b.right - b.left, height: b.bottom - b.top })] : []
    } catch {
      return []
    }
  })
}

/** What a number of your own would change, each place across the component's frames, on the page. */
function changesOnPage(entry: string, id: string): DOMRect[][] {
  const per = [...document.querySelectorAll<HTMLIFrameElement>(`[data-fit="${CSS.escape(entry)}"] iframe`)].map((f) => {
    try {
      const all = (f.contentWindow as unknown as { __wonkyChanges?: (id: string) => Array<{ left: number; top: number; right: number; bottom: number }> } | null)?.__wonkyChanges?.(id) ?? []
      return all.map((b) => framePlace(f, { left: b.left, top: b.top, width: b.right - b.left, height: b.bottom - b.top }))
    } catch {
      return []
    }
  })
  // group by place: the first place in every frame, then the second…
  const n = Math.max(0, ...per.map((p) => p.length))
  return Array.from({ length: n }, (_, i) => per.flatMap((p) => (p[i] ? [p[i]] : [])))
}

/** One thing that is off: what, where (pressed: selected), and the ways to fix it, a number for both among them. */
function Finding({ p, onPick, onMark, onPoint, onFix }: { p: ProblemView; onPick: () => void; onMark: (on: boolean) => void; onPoint: (option: number, from: HTMLElement | null) => void; onFix: (value: number) => void }) {
  // pointing at an option: the line to what it means (its number on the canvas, or the element for a number of your own)
  const hover = (option: number) => ({ onMouseEnter: (e: React.MouseEvent<HTMLElement>) => onPoint(option, e.currentTarget), onMouseLeave: () => onPoint(option, null), onFocus: (e: React.FocusEvent<HTMLElement>) => onPoint(option, e.currentTarget), onBlur: () => onPoint(option, null) })
  const [asking, setAsking] = useState(false)
  const [value, setValue] = useState(String(p.options[p.best]?.value ?? ""))
  // fixed while pointed at, it goes from the list: its mark goes with it
  const mark = useRef(onMark)
  mark.current = onMark
  useEffect(() => () => mark.current(false), [])
  return (
    <li className="flex flex-col gap-1 px-2.5 py-1.5" onMouseEnter={() => onMark(true)} onMouseLeave={() => onMark(false)}>
      <div className="flex min-w-0 items-baseline gap-1.5" title={`${p.name}: ${p.text}`}>
        <button className="max-w-[45%] shrink-0 truncate font-semibold hover:underline" onClick={onPick} title="Select it">
          {p.name}
        </button>
        <span className="text-muted-foreground min-w-0 truncate">{p.text}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {p.options.map((o, i) => (
          <Button key={o.label} variant="outline" size="xs" className="h-6 min-w-0 flex-1 rounded-md px-2" onClick={() => onFix(o.value)} {...hover(i)} title={`${o.label}: ${o.value} px`}>
            {o.label}
          </Button>
        ))}
        {p.custom && !asking && (
          <Button variant="outline" size="xs" className="h-6 min-w-0 flex-1 rounded-md px-2" onClick={() => (onPoint(-1, null), setAsking(true))} {...hover(-1)}>
            Use other
          </Button>
        )}
        {p.custom && asking && (
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault()
              const v = Math.round(Number(value))
              if (Number.isFinite(v) && v >= 0) onFix(v)
              setAsking(false)
            }}
          >
            <span className="text-muted-foreground">{p.kind === "gap" ? "Gap" : p.kind === "radius" ? "Radius" : "Both sides"}</span>
            <input autoFocus type="number" min={0} step={1} value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setAsking(false)} aria-label={`${p.text}: a number for both`} className="bg-background h-6 w-14 rounded-md border px-1.5 tabular-nums" />
            <span className="text-muted-foreground">px</span>
            <Button type="submit" size="xs" className="h-6 rounded-md px-2">
              Apply
            </Button>
          </form>
        )}
      </div>
    </li>
  )
}
