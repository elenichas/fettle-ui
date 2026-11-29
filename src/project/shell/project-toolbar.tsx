import { CanvasNav, ToolbarDivider } from "./chrome"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Check, ClipboardCopy, Columns3, Download, ListChecks, ListFilter, Monitor, RotateCcw, Smartphone, Tablet, Trash2 } from "lucide-react"
import { SHOWS, type Show } from "../canvases/components/show-filter"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Entry, Page, ProjectTheme } from "../model/types"
import { agentBrief, collectDrafts, decisionsFile, type Decisions } from "../model/decisions"
import { type CanvasId } from "./canvas-switch"
import { readPlan } from "../fixes/consolidate"
import { SendMenu, type SendCandidate } from "./send-menu"
import { AiActivity } from "./ai-activity"
import { PoliciesMenu } from "../panel/policies-panel"
import type { Applied } from "../model/review-model"
import { ZoomWidget } from "./zoom-widget"
import type { ViewStore } from "@/canvas/canvas"
import { STORAGE_PREFIX } from "@/lib/storage"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Badge } from "@/components/ui/badge"
import { confirmDialog } from "@/components/confirm"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toSelect, fromSelect } from "@/lib/select"
import { Checkbox } from "@/components/ui/checkbox"

export type ViewportMode = "phone" | "tablet" | "desktop" | "all"

type Props = {
  project: Project
  pages: Page[]
  /** How many components that arrived from main, not looked at yet, each page holds: its tab gets a dot. */
  fresh?: Record<string, number>
  page: Page
  setPage: (id: string) => void
  /** Items on the Review page still waiting for a decision. */
  reviewCount: number
  sidebarOpen: boolean
  setSidebarOpen: (open: boolean) => void
  themes: ProjectTheme[]
  theme: ProjectTheme
  setTheme: (id: string) => void
  viewport: ViewportMode
  setViewport: (v: ViewportMode) => void
  showA11y: boolean
  setShowA11y: (v: boolean) => void
  onlyMain: boolean
  setOnlyMain: (v: boolean) => void
  /** Which components the page shows, by where they stand, and how many each choice would show. */
  show: Show
  setShow: (s: Show) => void
  showCounts: Record<Show, number>
  view: ViewStore
  fit: () => void
  decisions: Decisions
  entries: Entry[]
  drafts: Set<string>
  setCanvas: (c: CanvasId) => void
  openEntry: (id: string) => void
  openEntryByKey: (draftKey: string) => void
  applied: Applied[]
  /** The components' changes waiting for Send to repo. */
  sendable: SendCandidate[]
}

const bar = "bg-background/90 pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-xl border p-1 shadow-sm backdrop-blur"

const VIEWPORT_OPTIONS: Array<{ id: ViewportMode; label: string; icon: typeof Monitor }> = [
  { id: "phone", label: "Phone 390", icon: Smartphone },
  { id: "tablet", label: "Tablet 768", icon: Tablet },
  { id: "desktop", label: "Desktop 1280", icon: Monitor },
  { id: "all", label: "All three widths", icon: Columns3 },
]

/**
 * The toolbar wraps onto two rows on narrower windows. Its height is published as --canvas-top so panels,
 * banners and "fit" keep clear of it.
 */
export function useToolbarHeight() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty("--canvas-top", `${Math.ceil(el.getBoundingClientRect().bottom) + 8}px`))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return ref
}
/** Where content can start below the toolbar, in px. */
export const canvasTop = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--canvas-top")) || 64

export function ProjectToolbar(p: Props) {
  const toolbar = useToolbarHeight()
  const counts = (pg: Page) => pg.sections.reduce((n, s) => n + s.entries.length, 0)
  const library = p.pages.filter((pg) => pg.kind !== "review")
  const review = p.pages.find((pg) => pg.kind === "review")
  const tab = (pg: Page, badge: ReactNode) => (
    <Button variant="ghost" size="toolbar"
      key={pg.id}
      onClick={() => p.setPage(pg.id)}
      aria-current={pg.id === p.page.id ? "page" : undefined}
      
    >
      {pg.title}
      {badge}
      {/* something arrived from main on this page and was not looked at yet: the New badge's colour, as a dot */}
      {!!p.fresh?.[pg.id] && (
        <span className="relative flex size-2" title={`${p.fresh[pg.id]} new from main on this page, not looked at yet`}>
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-incoming opacity-60 motion-reduce:hidden" />
          <span className="relative inline-flex size-2 rounded-full bg-incoming" />
          <span className="sr-only">{p.fresh[pg.id]} new from main</span>
        </span>
      )}
    </Button>
  )
  const current = VIEWPORT_OPTIONS.find((v) => v.id === p.viewport) ?? VIEWPORT_OPTIONS[0]
  const sep = <ToolbarDivider />
  return (
    // one row, in sections: where you are (canvas, page) · how you look at it (view) · tools; zoom is on the canvas
    <>
    <div ref={toolbar} className="left-chrome pointer-events-none absolute top-3 right-3 z-10 transition-[left] duration-200">
      {/* menus open below it, so it does not scroll: on a narrow window it wraps instead */}
      <div className={cn(bar, "w-fit whitespace-nowrap")}>
        <CanvasNav project={p.project} current="components" setCanvas={p.setCanvas} sidebarOpen={p.sidebarOpen} setSidebarOpen={p.setSidebarOpen} />
        {sep}
        <nav className="flex items-center gap-0.5" aria-label="Pages">
          {library.map((pg) => tab(pg, <span className="text-muted-foreground text-xs tabular-nums max-2xl:hidden">{counts(pg)}</span>))}
          {review &&
            tab(
              review,
              <Badge variant={p.reviewCount ? "default" : "neutral"} className="px-1.5 tabular-nums" title={`${p.reviewCount} waiting for a decision`}>
                {p.reviewCount}
              </Badge>,
            )}
        </nav>
        {sep}
        <div className="flex items-center gap-0.5" role="group" aria-label="View">
          <ViewMenu icon={<current.icon className="size-4" />}>
            <label className="flex items-center justify-between gap-3 text-ui">
              <span className="text-muted-foreground">Theme</span>
              <Select value={toSelect(p.theme.id)} onValueChange={(v) => p.setTheme(fromSelect(v))}>
                <SelectTrigger size="sm" aria-label="Theme" title={`Theme: ${p.theme.name}${p.theme.note ? ` · ${p.theme.note}` : ""}`} className="max-w-48 min-w-0 text-ui">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {p.themes.map((t) => (
                    <SelectItem key={t.id} value={String(t.id)}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <div>
              <p className="text-muted-foreground mb-1 text-ui">Width of screens and sheets</p>
              <div className="grid grid-cols-2 gap-1">
                {VIEWPORT_OPTIONS.map((v) => (
                  <Button variant="ghost" size="sm" key={v.id} aria-pressed={p.viewport === v.id} onClick={() => p.setViewport(v.id)} >
                    <v.icon className="size-4" /> {v.label}
                  </Button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-ui" title="Hide approved changes the repo does not have yet">
              <Checkbox checked={p.onlyMain} onCheckedChange={() => p.setOnlyMain(!p.onlyMain)} /> Show only what is in main
            </label>
            <label className="flex items-center gap-2 text-ui">
              <Checkbox checked={p.showA11y} onCheckedChange={() => p.setShowA11y(!p.showA11y)} /> Accessibility checks on the components
            </label>
          </ViewMenu>
          <label className={cn("flex h-8 items-center gap-1.5 rounded-md pr-1 pl-2 text-sm font-medium", p.show !== "all" ? "bg-primary/10 text-primary" : "hover:bg-accent")} title={SHOWS.find((s) => s.id === p.show)?.hint}>
            <ListFilter className="size-4 shrink-0" />
            <span className="sr-only">Show</span>
            <Select value={toSelect(p.show)} onValueChange={(v) => p.setShow(fromSelect(v) as Show)}>
              <SelectTrigger variant="ghost" size="compact" aria-label="Show components by where they stand" className="max-w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SHOWS.map((s) => (
                  <SelectItem key={s.id} value={String(s.id)}>
                    {s.id === "all" ? "Show all" : s.label} ({p.showCounts[s.id]})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        </div>
        {sep}
        <div className="ml-auto flex items-center gap-0.5" role="group" aria-label="Tools">
          <PoliciesMenu
            project={p.project.manifest.id}
            styling={(p.project.config.autofix as { styling?: "tailwind" | "css-in-js" | "css" } | undefined)?.styling ?? "tailwind"}
            themes={(p.project.scan as unknown as { themes?: Array<{ id: string; name: string }> }).themes}
          />
          <DecisionsMenu {...p} />
          <AiActivity project={p.project.manifest.id} />
          <SendMenu project={p.project} candidates={p.sendable} openEntryByKey={p.openEntryByKey} />
        </div>
      </div>
    </div>
    <ZoomWidget view={p.view} fit={p.fit} fitLabel="Fit page (Shift+1)" />
    </>
  )
}

/** Theme, widths and what the frames show, in one menu; its button shows the width in use. */
function ViewMenu({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="toolbar" tooltip="Theme, widths and what the frames show" data-tour="view-menu">
          {icon} <span className="max-2xl:sr-only">View</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-80 flex-col gap-3 whitespace-normal">
        {children}
      </PopoverContent>
    </Popover>
  )
}

function DecisionsMenu({ project, decisions, entries, drafts }: Props) {
  const [copied, setCopied] = useState(false)
  const withDrafts = () => collectDrafts(project, Object.keys(decisions.map), drafts)
  const download = async () => {
    const file = decisionsFile(project, entries, decisions.map, await withDrafts())
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `${project.manifest.id}-decisions.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const copy = async () => {
    await navigator.clipboard.writeText(agentBrief(project, entries, decisions.map, await withDrafts()))
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }
  const clear = async () => {
    if (await confirmDialog({ title: `Clear all ${n} decisions?`, description: `For ${project.manifest.name}. This cannot be undone.`, action: "Clear decisions", destructive: true })) decisions.clear()
  }
  const reset = async () => {
    if (!(await confirmDialog({ title: "Reset this browser's view settings?", description: "Theme, width, sidebar and layout go back to how they start. Decisions and fixes are saved in the project and are not touched.", action: "Reset" }))) return
    for (const k of Object.keys(localStorage)) if (k.startsWith(STORAGE_PREFIX)) localStorage.removeItem(k)
    location.reload()
  }
  const n = decisions.count + Object.keys(readPlan(project.manifest.id).choices).length
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="toolbar" tooltip="Export the decisions, or clear them">
          <ListChecks /> <span className="max-2xl:sr-only">Decisions</span>
          <Badge variant="neutral" className="px-1.5 tabular-nums">{n}</Badge>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel className="text-muted-foreground text-xs font-normal whitespace-normal">
          {n ? `${n} decision${n > 1 ? "s" : ""} made.` : "No decisions yet. Select a frame to approve, fix, merge or flag it."} They are saved in the project (src/projects/{project.manifest.id}/review), so every canvas and teammate sees them. The export carries each fix's draft code.
        </DropdownMenuLabel>
        {[
          { label: "Download decisions.json", hint: "The file an agent reads", icon: Download, run: download },
          { label: copied ? "Copied" : "Copy agent brief", hint: "Markdown to paste into a session", icon: copied ? Check : ClipboardCopy, run: copy },
        ].map((a) => (
          <DropdownMenuItem key={a.hint} disabled={!n} onSelect={(e) => (e.preventDefault(), void a.run())}>
            <a.icon />
            <span>
              <span className="block font-medium">{a.label}</span>
              <span className="text-muted-foreground block text-xs">{a.hint}</span>
            </span>
          </DropdownMenuItem>
        ))}
        {/* the two that undo work, apart from the exports */}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" disabled={!n} onSelect={() => void clear()}>
          <Trash2 /> Clear decisions
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void reset()}>
          <RotateCcw /> Reset view settings
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
