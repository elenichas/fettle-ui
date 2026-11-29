import { useEffect, useRef, useState } from "react"
import { motion } from "motion/react"
import { Ellipsis, FolderGit2, LoaderCircle, PanelLeft, Plus, RefreshCw, RotateCcw, Trash2 } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { confirmDialog } from "@/components/confirm"
import { AddProject } from "./add-project"
import { projects } from "@/projects"
import { cn } from "@/lib/utils"
import { ago, type RepoStatus } from "../model/repo-status"
import { BusyMark, tabTitle, useCanvasTabs, type CanvasId } from "./canvas-switch"
import { screenGraph } from "../canvases/map/map"
import { componentPages } from "../canvases/components/pages"
import type { Project } from "@/projects"
import { projectPath } from "./routes"
import { APP_NAME, LogoMark } from "./logo"
import { ThemeMenu } from "./theme-menu"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"

type Props = {
  current: string
  status: Record<string, RepoStatus>
  scanning: string | null
  checkNow: () => void
  /** The open canvas of the current project, and how to switch. */
  canvas?: CanvasId
  setCanvas?: (c: CanvasId) => void
}

function Dot({ s, busy }: { s?: RepoStatus; busy?: boolean }) {
  if (busy) return <LoaderCircle className="size-3 shrink-0 animate-spin text-info" />
  const color = !s ? "bg-muted-foreground/40" : s.error ? "bg-danger" : s.behind || s.packages?.missing ? "bg-warning" : "bg-success"
  return (
    <span className="relative flex size-2.5 shrink-0">
      {s && !s.error && !s.behind && !s.packages?.missing && <span className={cn("absolute inset-0 animate-ping rounded-full opacity-40", color)} />}
      <span className={cn("relative size-2.5 rounded-full", color)} />
    </span>
  )
}

/**
 * What the number next to each canvas counts: components, screens. Kept per project: the count builds every
 * component page (its lint and consistency notes among them) and the screen graph, and the sidebar renders with its
 * canvas, on every check result a frame reports. A project that was scanned again is a new object, counted again.
 */
const counted = new WeakMap<Project, Partial<Record<CanvasId, number | null>>>()
function countOf(p: Project, c: CanvasId) {
  const known = counted.get(p) ?? {}
  if (!(c in known)) counted.set(p, { ...known, [c]: count(p, c) })
  return counted.get(p)![c] ?? null
}
function count(p: Project, c: CanvasId) {
  if (c === "journeys") return screenGraph(p).nodes.filter((n) => !n.terminal).length
  // the audit's count needs the live checks: shown on the canvas itself
  if (c === "audit" || c === "overview" || c === "studies") return null
  // the same pages the Components canvas shows (with what is new from main and the button groups), so the numbers agree
  return componentPages(p, []).reduce((n, pg) => n + pg.sections.reduce((m, s) => m + s.entries.length, 0), 0)
}

/** A connection problem in words: the raw git output goes in the tooltip, not the list. */
const problemOf = (error: string) =>
  /fetch failed|could not read from remote|unable to access|could not resolve host/i.test(error)
    ? "Couldn't reach the repo's remote. Showing the last copy pulled."
    : /not a git repository|no such file|ENOENT/i.test(error)
      ? "The repo's folder is missing or is not a git repo."
      : "Couldn't check the repo for new commits."
const describe = (s?: RepoStatus) =>
  !s
    ? "Connecting…"
    : s.error
      ? problemOf(s.error)
      : s.packages?.missing
        ? `Its packages are not installed: run ${s.packages.install} in the repo`
      : s.behind
        ? `${s.watch} has new commits; the local clone has changes or is on ${s.branch}, so pull by hand`
        : `${s.watch} @ ${s.local} · checked ${ago(s.lastCheck)}`

/** The repo's own folder name (where it lives on this machine is in the tooltip). */
const folderOf = (repo: string) => repo.replace(/\/+$/, "").split("/").pop() || repo

/** Left rail: every canvas, with a live connection dot for project repos. */
export function Sidebar({ current, status, scanning, checkNow, canvas, setCanvas }: Props) {
  const [adding, setAdding] = useState(false)
  const s = status[current]
  // keeps "checked 12s ago" fresh: here, so only the sidebar redraws every few seconds, not the whole canvas
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 5000)
    return () => clearInterval(t)
  }, [])
  // the open project and canvas are in view when the sidebar opens, however long the list
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = nav.current?.querySelector('button[aria-current="page"]') ?? nav.current?.querySelector('a[aria-current="page"]')
    el?.scrollIntoView({ block: "nearest" })
  }, [current, canvas])
  return (
    <motion.aside
      initial={{ x: -16, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: -16, opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="bg-background/95 absolute top-3 bottom-3 left-3 z-10 flex w-sidebar flex-col rounded-xl border shadow-sm backdrop-blur"
      aria-label="Canvases"
      data-tour="sidebar"
    >
      <div className="flex items-center gap-2.5 pt-3 pr-2 pb-2 pl-4">
        <LogoMark className="size-6 shrink-0" />
        <span className="flex-1 text-sm font-semibold tracking-tight">{APP_NAME}</span>
        <ThemeMenu />
      </div>
      <nav ref={nav} className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
        <div className="flex items-center justify-between px-2 pt-2 pb-1">
          <span className="text-muted-foreground text-2xs font-semibold tracking-wider uppercase">Projects</span>
          <Button variant="quiet" size="icon-xs" onClick={() => setAdding((a) => !a)} aria-expanded={adding} aria-pressed={adding} aria-label="Add a project" tooltip="Add a project from a repo link" >
            <Plus className="size-4" />
          </Button>
        </div>
        {adding && <AddProject onClose={() => setAdding(false)} />}
        {Object.entries(projects).map(([id, p]) => (
          <div key={id} className="group/project relative">
          <ProjectMenu id={id} name={p.manifest.name} />
          <a
            href={projectPath(id, "overview")}
            aria-current={id === current ? "page" : undefined}
            className={cn("flex items-start gap-2.5 rounded-lg px-2 py-2", id === current ? "bg-accent" : "hover:bg-accent")}
          >
            <FolderGit2 className="text-muted-foreground mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 flex-1 pr-6">
              <span className="flex items-center gap-2">
                <span className="truncate text-sm font-medium">{p.manifest.name}</span>
                <Dot s={status[id]} busy={scanning === id} />
              </span>
              <span className="text-muted-foreground block truncate font-mono text-xs" title={p.config.repo}>{folderOf(p.config.repo)}</span>
              <span className="text-muted-foreground mt-0.5 block text-xs leading-snug" title={status[id]?.error}>{scanning === id ? "Rescanning…" : describe(status[id])}</span>
            </span>
          </a>
          {/* the canvases nested in the open project */}
          {id === current && setCanvas && (
            <CanvasList p={p} canvas={canvas} setCanvas={setCanvas} />
          )}
          </div>
        ))}
      </nav>
      {projects[current] && (
        // one line: following main, and a way to check now; what "following" does is in the tooltip
        <div className="border-t p-2 text-xs">
          <div
            className="flex items-center gap-2 rounded-md py-1 pr-1 pl-2"
            title={`New commits on ${s?.watch ?? "main"} are pulled (fast-forward only) and rescanned; new components show under Review. Checked every ${projects[current].config.watch?.intervalSec ?? 30}s.`}
          >
            <Dot s={s} busy={scanning === current} />
            <span className="min-w-0 flex-1 truncate font-medium">{s?.error ? "Not connected" : `Following ${s?.watch ?? "main"}`}</span>
            <Button variant="quiet" size="icon-compact" onClick={checkNow} aria-label={s?.error ? "Retry" : "Check now"} tooltip={s?.error ? "Retry" : "Check for new commits now"}>
              <RefreshCw className="size-3.5" />
            </Button>
          </div>
          {s?.error && (
            <Collapsible className="text-muted-foreground px-2 pb-1">
              <CollapsibleTrigger className="flex cursor-pointer items-center gap-1 text-left cursor-pointer">{problemOf(s.error)} Details</CollapsibleTrigger><CollapsibleContent>
              <code className="mt-1 block font-mono text-xs break-all">{s.error}</code>
            </CollapsibleContent></Collapsible>
          )}
        </div>
      )}
    </motion.aside>
  )
}

/**
 * Shows and hides the canvases sidebar. One fixed name, "Canvases", that says whether the sidebar is expanded (a
 * "Hide canvases" button that is "pressed" reads backwards to a screen reader).
 */
/** The canvases nested in the open project; while onboarding still makes some, they show as pending. */
function CanvasList({ p, canvas, setCanvas }: { p: Project; canvas?: CanvasId; setCanvas: (c: CanvasId) => void }) {
  const tabs = useCanvasTabs(p)
  return (
    <ul className="mt-0.5 mb-1 ml-4 space-y-0.5 border-l pl-2">
      {tabs.map((c) => (
        <li key={c.id}>
          <Button
            variant="ghost"
            size="compact"
            onClick={() => !c.pending && setCanvas(c.id)}
            data-tour={`canvas-${c.id}`}
            aria-current={c.id === canvas ? "page" : undefined}
            aria-disabled={c.pending ? true : undefined}
            title={tabTitle(c)}
            className={cn(
              "h-8 w-full justify-start gap-2 px-2 font-normal",
              c.pending ? "cursor-default opacity-60" : c.id === canvas && "font-medium",
            )}
          >
            {c.pending ? <LoaderCircle className="size-3.5 shrink-0 animate-spin" aria-hidden="true" /> : <c.icon className="size-3.5 shrink-0" />}
            <span className="flex flex-1 items-center gap-1">
              {c.label}
              <BusyMark c={c} />
            </span>
            <span className="text-xs opacity-70">{c.pending ? "Tracing…" : <span className="tabular-nums">{countOf(p, c.id)}</span>}</span>
          </Button>
        </li>
      ))}
    </ul>
  )
}

export function SidebarToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <Button variant="quiet" size="icon-sm"
      aria-label="Canvases"
      data-tour="sidebar-toggle"
      aria-expanded={open}
      aria-pressed={open}
      tooltip={open ? "Hide the canvases" : "Show the canvases"}
      onClick={onToggle}
    >
      <PanelLeft />
    </Button>
  )
}

/**
 * A project's own actions: set it up again from its repo (the same steps as adding it, after taking the old setup off
 * the canvas), or remove it from the canvas. Neither touches the repo itself.
 */
function ProjectMenu({ id, name }: { id: string; name: string }) {
  const [busy, setBusy] = useState(false)
  const post = async (route: string, body: object) => {
    setBusy(true)
    try {
      const r = await fetch(`/__canvas${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      const d = (await r.json().catch(() => ({}))) as { error?: string }
      if (!r.ok) throw new Error(d.error ?? `The dev server answered ${r.status}.`)
      return true
    } catch (e) {
      await confirmDialog({ title: "That did not work", description: String((e as Error).message ?? e), action: "OK", cancel: "Close" })
      return false
    } finally {
      setBusy(false)
    }
  }
  const redo = async () => {
    const ok = await confirmDialog({
      title: `Onboard ${name} again?`,
      description:
        "The canvas sets it up from its repo again: stack, setup, scan, sample content and flows. Its fixes that were not sent, its decisions and its history on the canvas are removed. The repo is not touched. Progress shows at the top of the canvas.",
      action: "Onboard again",
      destructive: true,
    })
    // the progress panel picks it up; the canvas reloads once the new setup is done
    if (ok) await post("/onboard", { redo: id })
  }
  const remove = async () => {
    const ok = await confirmDialog({
      title: `Remove ${name} from the canvas?`,
      description: "Its setup, fixes that were not sent, decisions and history on the canvas are removed. The repo and its branches are not touched; you can add it again later.",
      action: "Remove",
      destructive: true,
    })
    if (!ok) return
    // its files going away would reload this page where it is (a project that no longer exists): go to the start instead
    ;(window as { __canvasLeaving?: boolean }).__canvasLeaving = true
    if (await post("/remove", { id })) location.assign("/")
    else (window as { __canvasLeaving?: boolean }).__canvasLeaving = false
  }
  return (
    // shown on hover or keyboard focus of the project's row, and while its menu is open
    <span className="absolute top-2 right-1 z-10 opacity-0 group-hover/project:opacity-100 focus-within:opacity-100 has-[[data-state=open]]:opacity-100">
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="quiet" size="icon-xs" aria-label={`${name}: more`} tooltip="Onboard again, or remove">
          {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Ellipsis className="size-4" />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>{name}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => void redo()}>
          <RotateCcw />
          <span>
            <span className="block font-medium">Onboard again</span>
            <span className="text-muted-foreground block text-xs">Set it up from its repo, from the start</span>
          </span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => void remove()}>
          <Trash2 /> Remove from the canvas
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    </span>
  )
}
