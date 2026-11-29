import { urlParam } from "./shell/url-state"
import { Component, StrictMode, type ReactNode } from "react"
import { createBrowserRouter, Navigate, RouterProvider, useLocation, useNavigate, useParams } from "react-router"
import { createRoot } from "react-dom/client"
import "@/index.css"
import { migrateStorage } from "@/lib/storage"
import { followSystemTheme } from "@/lib/theme"
import { TooltipProvider } from "@/components/ui/tooltip"
import { DialogHost } from "@/components/confirm"
import { APP_NAME, LogoMark } from "./shell/logo"
import { cn } from "@/lib/utils"
import { projects } from "@/projects"
import { useEffect, useState } from "react"
import { ProjectCanvas } from "./canvases/components/project-canvas"
import { JourneysCanvas } from "./canvases/journeys/journeys-canvas"
import { AuditCanvas } from "./canvases/audit/audit-canvas"
import { OverviewCanvas } from "./canvases/overview/overview-canvas"
import { StudiesCanvas } from "./canvases/studies/studies-canvas"
import { SpecsCanvas } from "./canvases/specs/specs-canvas"
import type { AgentRequest } from "./panel/agent-panel"
import { BackgroundChecks } from "./canvases/components/background-checks"
import { SaveStatus } from "./shell/save-status"
import { HealthNotice } from "./shell/project-health"
import { canvasesOf, type CanvasId } from "./shell/canvas-switch"
import { parsePath, projectPath } from "./shell/routes"
import { AddProject } from "./shell/add-project"
import { OnboardingPanel } from "./shell/onboarding-panel"
import { Tour } from "./tour/tour"
import { withFound } from "./canvases/flows/flows"
import { autoId, type Project } from "@/projects"
import type { Page } from "./model/types"
import { Button } from "@/components/ui/button"

// the app was called motioncn: its saved settings move to the new name once, before anything reads them
migrateStorage()
followSystemTheme()

// A new or changed draft makes Tailwind ask Vite for a full reload of every page. The preview frames
// reload themselves; the canvas has nothing to reload for, and would lose your place. Vite skips the reload
// when the path names another HTML page, so point it at one.
import.meta.hot?.on("vite:beforeFullReload", (payload: { path?: string; triggeredBy?: string }) => {
  const cause = payload.triggeredBy ?? payload.path ?? ""
  if (/[\\/]projects[\\/][\w-]+[\\/](drafts[\\/]|preview\.css)/.test(cause)) payload.path = "/__canvas-skip-reload.html"
  // the page is on its way somewhere else (a project was removed, and it goes to the start): reloading here would win
  if ((window as { __canvasLeaving?: boolean }).__canvasLeaving) payload.path = "/__canvas-skip-reload.html"
})


/**
 * A project holds its canvases: components, Journeys (every screen and flow), and the audit of every open
 * issue. They link both ways: a component in a flow screen opens on the Components canvas, and a component lists the
 * flow screens it appears in.
 */
type Focus = { entry?: string; screen?: string; tab?: "checks" | "actions"; from?: { key: string; title: string }; /** a flow screen, opened in its flow's row */ row?: boolean; /** opened to ask the agent about a kind of problem (the Audit), with the components to ask about next */ ask?: AgentRequest }

/** What the address says to open: the component, the screen, and a request for the agent (?t=agent&k=<kind>&next=<ids>). */
const focusFromUrl = (): Focus => {
  const kind = urlParam("t") === "agent" ? urlParam("k") : null
  return { entry: urlParam("e") ?? undefined, screen: urlParam("s") ?? undefined, ...(kind ? { tab: "actions" as const, ask: { kind, next: (urlParam("next") ?? "").split(",").filter(Boolean) } } : {}) }
}

/** Every canvas, with the live checks of components nobody has opened yet running behind it. */
function Workspace({ project }: { project: Project }) {
  return (
    <>
      <Recover>
        <Canvases project={project} />
        <BackgroundChecks project={project} />
        <HealthNotice project={project} />
      </Recover>
      <OnboardingPanel />
      <SaveStatus />
      <Tour project={project} />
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
          Something it reads did not have the shape it expects. That is often a review file in <code>src/projects/{parsePath(location.pathname).project}/review/</code> edited by hand or by another tool. Nothing was changed.
        </p>
        <pre className="bg-muted mt-3 overflow-auto rounded-md p-2 font-mono text-xs whitespace-pre-wrap">{this.state.error.message}</pre>
        <Button onClick={() => location.reload()} className="mt-3">
          Reload
        </Button>
      </div>
    )
  }
}

function Canvases({ project }: { project: Project }) {
  const id = project.manifest.id
  const navigate = useNavigate()
  const location = useLocation()
  const named = parsePath(location.pathname, location.search)
  // a canvas this project does not have (flows without traced flows) opens Components
  const canvas: CanvasId = named.canvas && canvasesOf(project).some((x) => x.id === named.canvas) ? named.canvas : "components"
  // a link to a selected component or screen opens it; Back and Forward bring back what the address names
  const [focus, setFocus] = useState<Focus>(focusFromUrl)
  useEffect(() => {
    const onPop = () => setFocus(focusFromUrl())
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])
  const go = (c: CanvasId, f: Focus = {}) => {
    // a new canvas is a step Back can return to; what was selected on the old one does not carry over
    const q = new URLSearchParams()
    if (f.entry) q.set("e", f.entry)
    if (f.screen) q.set("s", f.screen)
    if (f.row && f.screen?.includes("/")) (q.set("f", f.screen.split("/")[0]), q.set("row", "1"))
    if (f.ask) (q.set("t", "agent"), q.set("k", f.ask.kind), f.ask.next.length && q.set("next", f.ask.next.join(",")))
    const s = q.toString()
    navigate(`${projectPath(id, c)}${s ? `?${s}` : ""}`, { replace: c === canvas })
    setFocus(f)
  }
  // User flows' and the Map's old addresses open Journeys: the address says so too (a /flows link opens its flow in a row)
  useEffect(() => {
    if (!named.old) return
    const q = new URLSearchParams(location.search)
    q.delete("c")
    const s = q.get("s")
    if (named.old.row && s?.includes("/") && !q.has("f")) (q.set("f", s.split("/")[0]), q.set("row", "1"))
    navigate(`${projectPath(id, "journeys")}${q.size ? `?${q}` : ""}`, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [named.old?.row])
  /** The Components canvas's page is in the path (replacing the address: paging is not a step for Back). */
  const setPage = (page: string) => {
    const to = projectPath(id, "components", page)
    if (to !== location.pathname) navigate(`${to}${location.search}`, { replace: true })
  }
  if (canvas === "overview") return <OverviewCanvas project={project} setCanvas={go} openEntry={(entry) => go("components", { entry, tab: "checks" })} />
  if (canvas === "studies") return <StudiesCanvas project={project} setCanvas={go} />
  if (canvas === "specs") return <SpecsCanvas project={project} setCanvas={go} />
  if (canvas === "audit") return <AuditCanvas project={project} openEntry={(entry, ask) => go("components", ask ? { entry, tab: "actions", ask } : { entry, tab: "checks" })} openOnMap={(screen) => go("journeys", { screen })} setCanvas={go} />
  if (canvas === "journeys") {
    // Components the flows can link to: everything in the manifest, plus new code from main.
    const pages: Page[] = withFound(project, [
      ...project.manifest.pages,
      { id: "__incoming", title: "", kind: "review", blurb: "", sections: [{ title: "", entries: project.changes.added.map((a) => ({ id: autoId(a.file, a.name), title: a.name, where: `${a.file}:${a.line}`, confidence: "assumed" as const })) }] },
    ])
    const openEntry = (entry: string, tab?: "checks" | "actions", from?: { key: string; title: string }) => go("components", { entry, tab, from })
    return <JourneysCanvas key={focus.row ? `row:${focus.screen}` : "map"} project={project} pages={pages} focusScreen={focus.screen} openInRow={focus.row ?? named.old?.row} openEntry={openEntry} setCanvas={go} />
  }
  return <ProjectCanvas project={project} page={named.page} setPage={setPage} focusEntry={focus.entry} focusTab={focus.tab} focusFrom={focus.from} focusAsk={focus.ask} askNext={(entry, ask) => go("components", { entry, tab: "actions", ask })} key={`${focus.entry ?? "all"}${focus.ask ? `:${focus.ask.kind}` : ""}`} openScreen={(screen) => go("journeys", { screen, row: true })} setCanvas={go} />
}

/** /p/<project>/…: the project's canvases. A project changes everything, so each one starts fresh (key). */
function ProjectRoute() {
  const { project: id = "" } = useParams()
  const project = projects[id]
  useEffect(() => {
    document.title = project ? `${project.manifest.name} · ${APP_NAME}` : APP_NAME
  }, [project])
  return project ? <Workspace key={id} project={project} /> : <NoProject id={id} />
}

function NoProject({ id }: { id?: string }) {
  return (
    <div className="relative h-full min-h-screen w-full overflow-hidden">
      <GhostCanvas />
      <div className="bg-background/30 absolute inset-0 flex items-center justify-center overflow-y-auto p-4">
        <div role="dialog" aria-labelledby="no-project-title" className="bg-background w-full max-w-md rounded-2xl border p-5 shadow-xl">
          <div className="mb-3 flex items-center gap-2.5">
            <LogoMark className="size-7 shrink-0" />
            <h1 id="no-project-title" className="text-lg font-semibold">{id ? `No project “${id}”` : "No projects yet"}</h1>
          </div>
          {Object.keys(projects).length ? (
            <ul className="list-disc pl-5">
              {Object.keys(projects).map((p) => (
                <li key={p}>
                  <a className="underline" href={projectPath(p)}>{projects[p].manifest.name}</a>
                </li>
              ))}
            </ul>
          ) : (
            <>
              <p className="text-muted-foreground mb-3 text-sm">Add a repo to review: its components, user flows and an audit of every issue.</p>
              <AddProject />
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/** What a project looks like (sidebar, toolbar, frames on the canvas), blurred behind the empty state: decoration only. */
function GhostCanvas() {
  const frames = [
    "left-1/12 top-1/6 h-36 w-56",
    "left-1/3 top-1/8 h-48 w-64",
    "left-2/3 top-1/5 h-36 w-52",
    "left-1/10 top-7/12 h-44 w-60",
    "left-5/12 top-3/5 h-32 w-44",
    "left-2/3 top-1/2 h-48 w-64",
  ]
  return (
    <div aria-hidden="true" inert data-sidebar="open" className="canvas-dots pointer-events-none absolute inset-0 blur-xs select-none">
      <div className="bg-background/95 absolute top-3 bottom-3 left-3 flex w-sidebar flex-col gap-2 rounded-xl border p-3 shadow-sm">
        <div className="flex items-center gap-2.5 pb-2">
          <LogoMark className="size-6 shrink-0" />
          <span className="text-sm font-semibold tracking-tight">{APP_NAME}</span>
        </div>
        {["w-3/4", "bg-primary/20 w-1/2", "w-2/3", "w-3/5", "w-1/2"].map((w) => (
          <div key={w} className={cn("bg-muted h-6 rounded-md", w)} />
        ))}
      </div>
      <div className="left-chrome absolute top-3 right-3 flex justify-between gap-2">
        <div className="bg-background/90 flex gap-1 rounded-xl border p-1 shadow-sm">
          {["bg-primary/20 w-16", "w-14", "w-18", "w-12"].map((w) => <div key={w} className={cn("bg-muted h-7 rounded-md", w)} />)}
        </div>
        <div className="bg-background/90 flex gap-1 rounded-xl border p-1 shadow-sm">
          <div className="bg-muted h-7 w-20 rounded-md" />
          <div className="bg-primary/70 h-7 w-24 rounded-md" />
        </div>
      </div>
      <div className="left-chrome absolute inset-y-0 right-0">
        {frames.map((f, i) => (
          <div key={f} className={cn("bg-background absolute rounded-lg border p-3 shadow-sm", f)}>
            <div className="bg-muted mb-2 h-3 w-1/2 rounded" />
            <div className="bg-muted/70 mb-1.5 h-2 w-full rounded" />
            <div className="bg-muted/70 mb-3 h-2 w-4/5 rounded" />
            <div className={cn("h-7 w-24 rounded-md", i % 2 ? "bg-primary/30" : "bg-muted")} />
          </div>
        ))}
      </div>
    </div>
  )
}

function Unknown() {
  return <NoProject id={useLocation().pathname} />
}

const first = Object.keys(projects)[0]
const router = createBrowserRouter([
  // a project opens on its Overview (its home); /p/<project> alone is still its Components canvas, as old links expect
  { path: "/", element: first ? <Navigate to={projectPath(first, "overview")} replace /> : <NoProject /> },
  { path: "/p/:project/*", element: <ProjectRoute /> },
  { path: "*", element: <Unknown /> },
])

// the reconnect in index.html stands down
;(window as { __canvasStarted?: boolean }).__canvasStarted = true
dispatchEvent(new Event("canvas:started"))
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <TooltipProvider delayDuration={400}>
      <RouterProvider router={router} />
      <DialogHost />
    </TooltipProvider>
  </StrictMode>,
)
