/**
 * Wonky Watch (the spacing check), a widget at the bottom of the canvas while a component or screen is selected.
 *
 * On, the component's frame becomes a picture of itself: what is selected in it (the component at first) has its
 * spacing drawn, its padding, its gaps and those of what it holds, and what is off shows in red. A click selects as
 * in a design tool (at the selection's level; inside it, a level deeper; Escape or the path here goes up; ⌘-click
 * takes what is under the pointer). The widget says what is selected, lists what is off in it with the ways to fix
 * each (one side's number or the other's, or a number typed for both), and Straighten all fixes them all. A finding's
 * red tag on the canvas opens the same fixes. A fix is an edit, undone like any other.
 */
import { useEffect, useRef, useState } from "react"
import { ChevronDown, ChevronUp, CircleCheck, CornerLeftUp, Redo2, Ruler, Undo2, Wand2 } from "lucide-react"
import type { ProblemView } from "@/preview/measure"
import type { Project } from "@/projects"
import type { Entry } from "../model/types"
import type { ManualEdit } from "../model/manual"
import { useEditorHistory, useEditorKeys } from "./editor-structure"
import { fixSpacing, markSpacing, pickSpacing, spacingCheck, useSpacingCheck, type SpacingReport, type SpacingScope } from "../model/spacing-check"
import { Button } from "@/components/ui/button"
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

export function WonkyWidget({ entry, edit, history }: { entry: string; edit?: boolean; history?: WonkyHistory }) {
  const on = useSpacingCheck()
  const { report } = useSpacingReport(entry)
  const here = report?.problems.filter((p) => p.inScope) ?? []
  const elsewhere = (report?.problems.length ?? 0) - here.length
  const [open, setOpen] = useState(true)
  const target = { entry, frame: report?.frame }
  const pick = (selector: string) => pickSpacing({ ...target, selector })
  const scope = report?.scope ?? null
  const up = scope?.path[scope.path.length - 1]
  return (
    <div role="group" aria-label="Wonky Watch" className="bg-background pointer-events-auto flex w-max max-w-full flex-col overflow-hidden rounded-xl border text-xs shadow-lg">
      {on && open && here.length > 0 && (
        <ul className="max-h-60 divide-y overflow-y-auto border-b" aria-label="What is off">
          {here.map((p) => (
            <Finding key={p.id} p={p} onPick={() => pick(p.selector)} onMark={(m) => markSpacing(entry, m ? p.selector : null)} onFix={(value) => fixSpacing({ ...target, id: p.id, value })} />
          ))}
        </ul>
      )}
      {on && report && (
        <div className="flex min-w-0 items-center gap-1 border-b px-2 py-1">
          <span className="text-muted-foreground shrink-0">Looking at</span>
          <Path scope={scope} title={history?.entry.title} onPick={pick} />
          {up && (
            <Button variant="quiet" size="icon-xs" className="ml-auto size-6 shrink-0" aria-label={`Up to ${up.name}`} tooltip={`Up a level, to ${up.name} (Esc in the frame)`} onClick={() => pick(up.selector)}>
              <CornerLeftUp className="size-3.5" />
            </Button>
          )}
        </div>
      )}
      <div className="flex items-center gap-1 p-1 whitespace-nowrap">
        <Button
          variant="quiet"
          size="xs"
          role="switch"
          aria-checked={on}
          onClick={() => spacingCheck.set(!on)}
          className={cn("gap-1.5 rounded-lg font-semibold", on && "bg-primary/10 text-primary")}
          tooltip={on ? "In the frame: click to select, click again to go in, Esc to go up, ⌘-click for what is under the pointer. Press to turn off." : "Turn on: see the spacing of the component and what is in it, and what is a pixel or two off (or moved by hand) in red, with its fixes"}
        >
          <Ruler className="size-3.5" /> Wonky Watch
          <span className={cn("relative h-3.5 w-6 rounded-full transition-colors", on ? "bg-primary" : "bg-muted-foreground/30")}>
            <span className={cn("absolute top-0.5 size-2.5 rounded-full bg-white shadow-sm transition-all", on ? "left-3" : "left-0.5")} />
          </span>
        </Button>
        {on && !report && <span className="text-muted-foreground px-1">Measuring…</span>}
        {on && report && (here.length ? (
          <button className="text-danger flex items-center gap-1 rounded px-1 font-medium tabular-nums hover:underline" onClick={() => setOpen(!open)} aria-expanded={open}>
            {here.length} wonky {open ? <ChevronDown className="size-3" /> : <ChevronUp className="size-3" />}
          </button>
        ) : (
          <span className="text-muted-foreground flex items-center gap-1 px-1"><CircleCheck className="text-success size-3" /> All straight</span>
        ))}
        {on && elsewhere > 0 && scope && report?.scope?.path.length !== undefined && (
          <button className="text-muted-foreground rounded px-1 tabular-nums hover:underline" onClick={() => pick(scope.path[0]?.selector ?? scope.selector)} title="What is off outside the selection: select the whole component to see it">
            +{elsewhere} outside
          </button>
        )}
        {on && here.length > 0 && (
          <Button variant="outline" size="xs" className="h-6 gap-1 rounded-lg px-2" onClick={() => fixSpacing({ ...target, id: null })} tooltip={`Straighten all ${here.length} in what is selected, each with its first fix. Undo takes them back.`}>
            <Wand2 className="size-3.5" /> Straighten all
          </Button>
        )}
        {on && !edit && history && <WonkyUndo {...history} />}
        {on && !edit && <span className="text-muted-foreground px-1 max-2xl:hidden">Click to select · again to go in · Esc: up · ⌘-click: deepest</span>}
      </div>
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
  if (!canUndo && !canRedo) return null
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

/** What is selected, after the layers holding it (the outermost first): each pressed selects it. */
function Path({ scope, title, onPick }: { scope: SpacingScope | null; title?: string; onPick: (selector: string) => void }) {
  // the outermost element of the frame: the component or screen itself
  if (!scope || !scope.path.length) return <span className="font-semibold">{title ? `all of ${title}` : "the whole component"}</span>
  // the nearest three, with an ellipsis for the rest
  const shown = scope.path.slice(-3)
  return (
    <nav aria-label="Selected, and what holds it" className="flex min-w-0 items-center gap-0.5 overflow-hidden">
      {scope.path.length > shown.length && <span className="text-muted-foreground">…›</span>}
      {shown.map((p) => (
        <span key={p.selector} className="flex shrink items-center gap-0.5 overflow-hidden">
          <button className="text-muted-foreground hover:text-foreground truncate rounded px-0.5 hover:underline" onClick={() => onPick(p.selector)} title={`Select ${p.name}`}>
            {p.name}
          </button>
          <span className="text-muted-foreground/60">›</span>
        </span>
      ))}
      <span className="shrink-0 truncate px-0.5 font-semibold">{scope.name}</span>
    </nav>
  )
}

/** One thing that is off: what, where (pressed: selected), and the ways to fix it, a number for both among them. */
function Finding({ p, onPick, onMark, onFix }: { p: ProblemView; onPick: () => void; onMark: (on: boolean) => void; onFix: (value: number) => void }) {
  const [asking, setAsking] = useState(false)
  const [value, setValue] = useState(String(p.options[p.best]?.value ?? ""))
  // fixed while pointed at, it goes from the list: its mark goes with it
  const mark = useRef(onMark)
  mark.current = onMark
  useEffect(() => () => mark.current(false), [])
  return (
    <li className="flex flex-col gap-1 px-2 py-1.5" onMouseEnter={() => onMark(true)} onMouseLeave={() => onMark(false)}>
      <div className="flex min-w-0 items-baseline gap-1.5">
        <span className="bg-danger mt-1 size-1.5 shrink-0 self-start rounded-full" />
        <button className="shrink-0 font-semibold hover:underline" onClick={onPick} title="Select it">
          {p.name}
        </button>
        <span className="text-muted-foreground min-w-0 truncate">{p.text}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1 pl-3">
        {p.options.map((o, i) => (
          <Button key={o.label} variant={i === p.best ? "destructive" : "outline"} size="xs" className="h-6 rounded-md px-2" onClick={() => onFix(o.value)}>
            {o.label}
          </Button>
        ))}
        {p.custom && !asking && (
          <Button variant="quiet" size="xs" className="h-6 rounded-md px-2" onClick={() => setAsking(true)}>
            Other…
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
            <span className="text-muted-foreground">{p.kind === "gap" ? "Gap" : "Both"}</span>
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
