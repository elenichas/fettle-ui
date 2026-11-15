import { ClipboardList, Component as ComponentIcon, LayoutDashboard, LoaderCircle, Network, Workflow } from "lucide-react"
import { useEffect, useRef } from "react"
import { tabKeys } from "./tab-keys"
import { useOnboarding } from "./onboarding-status"
import { pendingFor, usePending } from "./pending"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"

/** The canvases nested in a project. */
export type CanvasId = "overview" | "components" | "audit" | "flows" | "map"
export const CANVASES = [
  { id: "overview" as const, label: "Overview", hint: "The project's home: setup, where the work stands, what was checked, and what to do next", icon: LayoutDashboard, needsFlows: false },
  { id: "components" as const, label: "Components", hint: "The library, and what needs a decision", icon: ComponentIcon, needsFlows: false },
  { id: "audit" as const, label: "Audit", hint: "Each kind of problem across all components, how many places it is in, and fixing it everywhere at once", icon: ClipboardList, needsFlows: false },
  { id: "flows" as const, label: "User flows", hint: "Every flow, screen by screen", icon: Workflow, needsFlows: true },
  { id: "map" as const, label: "Map", hint: "Every screen once, and every way between them", icon: Network, needsFlows: true },
]
/** The canvases a project has: flows and the map need traced flows. */
export const canvasesOf = (project: Project) => CANVASES.filter((c) => !c.needsFlows || project.flows.length)

export type CanvasTab = (typeof CANVASES)[number] & {
  /** still being made by onboarding: shown, but not open yet */
  pending?: string
  /** open, but work still running will change it (background checks, onboarding's later steps): what that is */
  busy: string[]
}
/** Which canvases an onboarding step changes: tracing and repairing flows → flows and map; the rest → components and the Audit. */
const stepCanvases = (step: string): CanvasId[] => (/flow/i.test(step) ? ["flows", "map"] : ["overview", "components", "audit"])

/**
 * The canvases to show for a project, each with the work still running that will change it: those it has, and, while
 * its onboarding still runs, the ones it will have (user flows, the map) as pending, so it is clear they are on the way.
 */
export function useCanvasTabs(project: Project): CanvasTab[] {
  const onboarding = useOnboarding(project.config.id)
  const work = usePending(project.manifest.id)
  const running = onboarding?.state === "running"
  const step = running ? (onboarding?.step ?? "Onboarding") : undefined
  return CANVASES.flatMap((c): CanvasTab[] => {
    const busy = [...(step && stepCanvases(step).includes(c.id) ? [`Onboarding: ${step}`] : []), ...pendingFor(work, c.id)]
    if (!c.needsFlows || project.flows.length) return [{ ...c, busy }]
    return running ? [{ ...c, busy: [], pending: `Not ready yet: onboarding is still running${onboarding?.step ? ` (${onboarding.step})` : ""}. ${c.label} open once the flows are traced.` }] : []
  })
}

/** A tab's tooltip: what it is, and what is still running that will change it. */
export const tabTitle = (c: CanvasTab) => c.pending ?? (c.busy.length ? `${c.hint}\n\nStill updating:\n${c.busy.map((b) => `• ${b}`).join("\n")}` : c.hint)

/** The small mark on a tab whose canvas is still being updated. */
export function BusyMark({ c }: { c: CanvasTab }) {
  if (!c.busy.length || c.pending) return null
  return (
    <>
      <span className="relative ml-0.5 flex size-1.5" aria-hidden="true">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-sky-500 opacity-60" />
        <span className="relative inline-flex size-1.5 rounded-full bg-sky-500" />
      </span>
      <span className="sr-only"> (still updating: {c.busy.join("; ")})</span>
    </>
  )
}

/** Switching canvas by keyboard replaces the whole canvas: the new one's switch takes the focus back. */
let refocus = false

/** Switch between a project's canvases (toolbar). */
export function CanvasSwitch({ project, current, set }: { project: Project; current: CanvasId; set: (c: CanvasId) => void }) {
  const list = useCanvasTabs(project)
  const own = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!refocus) return
    const tab = () => own.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
    tab()?.focus()
    // the new canvas lays itself out after this and can drop the focus (previews never take it: see preview/main):
    // while it settles, take it back when it is on nothing. The flag stays set until then, so a mount that is undone
    // and redone (React's dev check) still gets it.
    const lost = () => !document.activeElement || document.activeElement === document.body
    const ts = [300, 800, 1600, 3000].map((ms, i, all) =>
      setTimeout(() => {
        if (lost()) tab()?.focus()
        if (i === all.length - 1) refocus = false
      }, ms),
    )
    return () => ts.forEach(clearTimeout)
  }, [])
  if (list.length < 2) return null
  return (
    <div ref={own} role="tablist" aria-label="Canvas" onKeyDown={(e) => ((refocus = /^(Arrow|Home$|End$)/.test(e.key)), tabKeys(e))} className="bg-muted flex items-center rounded-lg p-0.5">
      {list.map((c) => (
        <button
          key={c.id}
          role="tab"
          aria-selected={c.id === current}
          aria-disabled={c.pending ? true : undefined}
          tabIndex={c.id === current ? 0 : -1}
          onClick={() => !c.pending && set(c.id)}
          title={tabTitle(c)}
          className={cn(
            "flex h-7 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium whitespace-nowrap transition-colors",
            c.pending ? "text-muted-foreground/60 cursor-default" : c.id === current ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {c.pending ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : <c.icon className="size-3.5" aria-hidden="true" />}
          {/* on a narrow screen the four names do not fit: icons, with the name for screen readers and in the tooltip */}
          <span className="max-sm:sr-only">{c.label}</span>
          {c.pending && <span className="sr-only"> (not ready yet)</span>}
          <BusyMark c={c} />
        </button>
      ))}
    </div>
  )
}
