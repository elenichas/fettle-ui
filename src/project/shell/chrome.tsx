/**
 * The chrome every project canvas shares: the shell that knows whether the sidebar is open, the floating toolbar, its
 * groups and dividers, and the canvas navigation.
 *
 * Navigation lives in one place at a time: the sidebar lists the canvases while it is open; closed, the toolbar shows
 * them as tabs instead.
 */
import { forwardRef, useEffect, useState, type ComponentProps, type ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { Toggle } from "@/components/ui/toggle"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { AnimatePresence } from "motion/react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { storageKey } from "@/lib/storage"
import { Sidebar, SidebarToggle } from "./sidebar"
import { CanvasSwitch, type CanvasId } from "./canvas-switch"
import { useRepoStatus } from "../model/repo-status"
import { sidebarStartsOpen } from "../model/store"
import { TourButton } from "../tour/tour"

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
export function ToolbarToggle({ pressed, onPressedChange, hint, children }: { pressed: boolean; onPressedChange: (on: boolean) => void; hint: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Toggle size="sm" pressed={pressed} onPressedChange={onPressedChange} className="px-2 text-sm">
          {children}
        </Toggle>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{hint}</TooltipContent>
    </Tooltip>
  )
}

/** The width the screens are shown at: one of three. */
export function ViewportSwitch<V extends string>({ value, onChange, options }: { value: V; onChange: (v: V) => void; options: ReadonlyArray<readonly [V, LucideIcon]> }) {
  return (
    <ToggleGroup type="single" size="sm" value={value} onValueChange={(v) => v && onChange(v as V)} aria-label="Width of the screens">
      {options.map(([id, Icon]) => (
        <Tooltip key={id}>
          <TooltipTrigger asChild>
            <ToggleGroupItem value={id} aria-label={`${id} width`}>
              <Icon />
            </ToggleGroupItem>
          </TooltipTrigger>
          <TooltipContent>{id[0].toUpperCase() + id.slice(1)} width</TooltipContent>
        </Tooltip>
      ))}
    </ToggleGroup>
  )
}

/** The start of every toolbar: the sidebar toggle, the tour's ? button, and with the sidebar closed, the project and its canvases. */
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
      <TourButton project={project} />
      {!sidebarOpen && (
        <>
          <span className="px-1.5 text-sm font-semibold max-2xl:hidden">{project.manifest.name}</span>
          <CanvasSwitch project={project} current={current} set={setCanvas} />
        </>
      )}
    </>
  )
}
