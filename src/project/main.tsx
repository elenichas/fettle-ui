import { setUrlParams, urlParam } from "./url-state"
import { Component, StrictMode, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import "@/index.css"
import { projects } from "@/projects"
import { useEffect, useState } from "react"
import { ProjectCanvas } from "./project-canvas"
import { FlowsCanvas } from "./flows-canvas"
import { MapCanvas } from "./map-canvas"
import { AuditCanvas } from "./audit-canvas"
import { BackgroundChecks } from "./background-checks"
import { SaveStatus } from "./save-status"
import { canvasFromUrl, canvasesOf, type CanvasId } from "./canvas-switch"
import { withFound } from "./flows"
import { autoId, type Project } from "@/projects"
import type { Page } from "./types"

// A new or changed draft makes Tailwind ask Vite for a full reload of every page. The preview frames
// reload themselves; the canvas has nothing to reload for, and would lose your place. Vite skips the reload
// when the path names another HTML page, so point it at one.
import.meta.hot?.on("vite:beforeFullReload", (payload: { path?: string; triggeredBy?: string }) => {
  const cause = payload.triggeredBy ?? payload.path ?? ""
  if (/[\\/]projects[\\/][\w-]+[\\/](drafts[\\/]|preview\.css)/.test(cause)) payload.path = "/__canvas-skip-reload.html"
})

const id = new URLSearchParams(location.search).get("p") ?? Object.keys(projects)[0]
const project = projects[id]
document.title = project ? `${project.manifest.name} · project canvas` : "Project canvas"

/**
 * A project holds its canvases: components, user flows, the map of every screen, and the audit of every open
 * issue. They link both ways: a component in a flow screen opens on the Components canvas, and a component lists the
 * flow screens it appears in.
 */
type Focus = { entry?: string; screen?: string; tab?: "checks" | "actions"; from?: { key: string; title: string } }

/** Every canvas, with the live checks of components nobody has opened yet running behind it. */
function Workspace({ project }: { project: Project }) {
  return (
    <>
      <Recover>
        <Canvases project={project} />
        <BackgroundChecks project={project} />
      </Recover>
      <SaveStatus />
    </>
  )
}

/** Something on a canvas failed: say so and offer a way back, instead of an empty page. */
class Recover extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" className="mx-auto mt-16 max-w-lg rounded-xl border p-5 text-sm">
        <h1 className="text-base font-semibold">This canvas could not be shown</h1>
        <p className="text-muted-foreground mt-2 leading-snug">
          Something it reads did not have the shape it expects. That is often a review file in <code>src/projects/{id}/review/</code> edited by hand or by another tool. Nothing was changed.
        </p>
        <pre className="bg-muted mt-3 overflow-auto rounded-md p-2 font-mono text-[12px] whitespace-pre-wrap">{this.state.error.message}</pre>
        <button onClick={() => location.reload()} className="bg-foreground text-background mt-3 rounded-md px-3 py-1.5 font-medium">
          Reload
        </button>
      </div>
    )
  }
}

function Canvases({ project }: { project: Project }) {
  const [canvas, setCanvasState] = useState<CanvasId>(() => {
    const c = canvasFromUrl()
    return canvasesOf(project).some((x) => x.id === c) ? c : "components"
  })
  // a link to a selected component or screen opens it
  const [focus, setFocus] = useState<Focus>(() => ({ entry: urlParam("e") ?? undefined, screen: urlParam("s") ?? undefined }))
  const go = (c: CanvasId, f: Focus = {}) => {
    // a new canvas is a step Back can return to; what was selected on the old one does not carry over.
    // The Components page stays in the hash, so coming back to Components lands on the page you left.
    setUrlParams({ c: c === "components" ? null : c, e: f.entry ?? null, s: f.screen ?? null, i: null }, c !== canvas)
    setFocus(f)
    setCanvasState(c)
  }
  // Back and Forward: the canvas (and selection) the address now names
  useEffect(() => {
    const onPop = () => {
      const c = canvasFromUrl()
      setFocus({ entry: urlParam("e") ?? undefined, screen: urlParam("s") ?? undefined })
      setCanvasState(canvasesOf(project).some((x) => x.id === c) ? c : "components")
    }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [project])
  if (canvas === "audit") return <AuditCanvas project={project} openEntry={(entry) => go("components", { entry, tab: "checks" })} openOnMap={(screen) => go("map", { screen })} setCanvas={go} />
  if (canvas === "flows" || canvas === "map") {
    // Components the flows can link to: everything in the manifest, plus new code from main.
    const pages: Page[] = withFound(project, [
      ...project.manifest.pages,
      { id: "__incoming", title: "", kind: "review", blurb: "", sections: [{ title: "", entries: project.changes.added.map((a) => ({ id: autoId(a.file, a.name), title: a.name, where: `${a.file}:${a.line}`, confidence: "assumed" as const })) }] },
    ])
    const openEntry = (entry: string, tab?: "checks" | "actions", from?: { key: string; title: string }) => go("components", { entry, tab, from })
    if (canvas === "map") return <MapCanvas project={project} pages={pages} focusScreen={focus.screen} openEntry={openEntry} openScreen={(screen) => go("flows", { screen })} setCanvas={go} />
    return <FlowsCanvas project={project} pages={pages} focusScreen={focus.screen} openEntry={openEntry} setCanvas={go} />
  }
  return <ProjectCanvas project={project} focusEntry={focus.entry} focusTab={focus.tab} focusFrom={focus.from} key={focus.entry ?? "all"} openScreen={(screen) => go("flows", { screen })} setCanvas={go} />
}

// the reconnect in project.html stands down
;(window as { __canvasStarted?: boolean }).__canvasStarted = true
dispatchEvent(new Event("canvas:started"))
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {project ? (
      <Workspace project={project} />
    ) : (
      <div className="p-8">
        <h1 className="text-lg font-semibold">No project “{id}”</h1>
        <ul className="mt-3 list-disc pl-5">
          {Object.keys(projects).map((p) => (
            <li key={p}>
              <a className="underline" href={`?p=${p}`}>{projects[p].manifest.name}</a>
            </li>
          ))}
        </ul>
      </div>
    )}
  </StrictMode>,
)
