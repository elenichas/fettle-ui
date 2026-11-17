/**
 * The chrome every project canvas shares: the shell that knows whether the sidebar is open, the floating toolbar, its
 * groups and dividers, and the canvas navigation.
 *
 * Navigation lives in one place at a time: the sidebar lists the canvases while it is open; closed, the toolbar shows
 * them as tabs instead.
 */
import { forwardRef, useEffect, useState, type ComponentProps, type ReactNode } from "react"
import { AnimatePresence } from "motion/react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { storageKey } from "@/lib/storage"
import { Sidebar, SidebarToggle } from "./sidebar"
import { CanvasSwitch, type CanvasId } from "./canvas-switch"
import { useRepoStatus } from "./repo-status"
import { sidebarStartsOpen } from "./store"
import { SparkLayer } from "@/canvas/sparks"

const SIDEBAR_KEY = storageKey("sidebar")

/** Whether the canvases sidebar is open, kept as the person left it. */
export function useSidebarOpen() {
  const [open, setOpen] = useState(sidebarStartsOpen)
  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_KEY, String(open))
    } catch {
      // private mode or storage full: the sidebar still works, it just is not remembered
    }
  }, [open])
  return [open, setOpen] as const
}

/**
 * A canvas's outer frame: the background, the sidebar when it is open, and data-sidebar, which the chrome's
 * left-chrome and pl-chrome utilities read to keep clear of it.
 */
export function CanvasShell({ project, canvas, setCanvas, sidebarOpen, className, children }: {
  project: Project
  canvas: CanvasId
  setCanvas: (c: CanvasId) => void
  sidebarOpen: boolean
  className?: string
  children: ReactNode
}) {
  const repo = useRepoStatus()
  return (
    <div data-sidebar={sidebarOpen ? "open" : "closed"} className={cn("bg-canvas relative h-full w-full", className)}>
      {children}
      <SparkLayer />
      <AnimatePresence>{sidebarOpen && <Sidebar key="sidebar" current={project.manifest.id} canvas={canvas} setCanvas={setCanvas} {...repo} />}</AnimatePresence>
    </div>
  )
}

/** The floating toolbar's row, clear of the sidebar. Its groups take the pointer; the gaps between them do not. */
export const ToolbarRow = forwardRef<HTMLDivElement, { className?: string; children: ReactNode }>(function ToolbarRow({ className, children }, ref) {
  return (
    <div ref={ref} className={cn("left-chrome pointer-events-none absolute top-3 right-3 z-10 flex flex-wrap items-start justify-between gap-2 transition-[left] duration-200", className)}>
      {children}
    </div>
  )
})

/** One group of controls in the toolbar. */
export function ToolbarGroup({ className, ...props }: ComponentProps<"div">) {
  return <div {...props} className={cn("bg-background/90 pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-xl border p-1 shadow-sm backdrop-blur", className)} />
}

export function ToolbarDivider() {
  return <span className="bg-border mx-1 h-5 w-px shrink-0" aria-hidden="true" />
}

/** A toolbar button that stays pressed (a mode, a filter). */
export function toggleClass(on: boolean) {
  return cn("flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium whitespace-nowrap transition-colors [&_svg]:size-4", on ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground")
}

/** An icon-only toolbar button that stays pressed. */
export function IconToggle({ label, active, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button aria-label={label} title={label} aria-pressed={active} onClick={onClick} className={cn(toggleClass(!!active), "size-8 justify-center px-0")}>
      {children}
    </button>
  )
}

/** The start of every toolbar: the sidebar toggle, and with the sidebar closed, the project and its canvases. */
export function CanvasNav({ project, current, setCanvas, sidebarOpen, setSidebarOpen }: {
  project: Project
  current: CanvasId
  setCanvas: (c: CanvasId) => void
  sidebarOpen: boolean
  setSidebarOpen: (open: boolean) => void
}) {
  return (
    <>
      <SidebarToggle open={sidebarOpen} onToggle={() => setSidebarOpen(!sidebarOpen)} />
      {!sidebarOpen && (
        <>
          <span className="px-1.5 text-sm font-semibold max-2xl:hidden">{project.manifest.name}</span>
          <CanvasSwitch project={project} current={current} set={setCanvas} />
        </>
      )}
    </>
  )
}
