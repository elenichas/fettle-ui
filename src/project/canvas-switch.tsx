import { ClipboardList, Component as ComponentIcon, Network, Workflow } from "lucide-react"
import { tabKeys } from "./tab-keys"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"

/** The canvases nested in a project. */
export type CanvasId = "components" | "flows" | "map" | "audit"
export const CANVASES = [
  { id: "components" as const, label: "Components", hint: "The library, and what needs a decision", icon: ComponentIcon, needsFlows: false },
  { id: "flows" as const, label: "User flows", hint: "Every flow, screen by screen", icon: Workflow, needsFlows: true },
  { id: "map" as const, label: "Map", hint: "Every screen once, and every way between them", icon: Network, needsFlows: true },
  { id: "audit" as const, label: "Audit", hint: "Every open issue, by priority, ready to triage and hand to an agent", icon: ClipboardList, needsFlows: false },
]
/** The canvases a project has: flows and the map need traced flows. */
export const canvasesOf = (project: Project) => CANVASES.filter((c) => !c.needsFlows || project.flows.length)

/** Read the canvas from the address (?c=flows). */
export const canvasFromUrl = (): CanvasId => {
  const c = new URLSearchParams(location.search).get("c")
  return CANVASES.some((x) => x.id === c) ? (c as CanvasId) : "components"
}

/** Switch between a project's canvases (toolbar). */
export function CanvasSwitch({ project, current, set }: { project: Project; current: CanvasId; set: (c: CanvasId) => void }) {
  const list = canvasesOf(project)
  if (list.length < 2) return null
  return (
    <div role="tablist" aria-label="Canvas" onKeyDown={tabKeys} className="bg-muted flex items-center rounded-lg p-0.5">
      {list.map((c) => (
        <button
          key={c.id}
          role="tab"
          aria-selected={c.id === current}
          tabIndex={c.id === current ? 0 : -1}
          onClick={() => set(c.id)}
          title={c.hint}
          className={cn("flex h-7 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium whitespace-nowrap transition-colors", c.id === current ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
        >
          <c.icon className="size-3.5" aria-hidden="true" />
          {/* on a narrow screen the four names do not fit: icons, with the name for screen readers and in the tooltip */}
          <span className="max-sm:sr-only">{c.label}</span>
        </button>
      ))}
    </div>
  )
}
