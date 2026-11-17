/**
 * One live screen of the app, reached by replaying presses from a starting preview: the frame the User flows and
 * Map canvases share. Select it and point at anything in it to see which component it is; click to pin the trail.
 */
import { takeScreenSlot } from "./frame-queue"
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { ArrowUpRight, CircleCheck, CircleX, MousePointerClick, TriangleAlert } from "lucide-react"
import { draftKey, type Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Entry, FromPreview, LiveFinding, Located, Page, ProjectTheme, ScreenControls, Viewport } from "./types"
import { SELECT, frameOutline } from "./project-frame"
import type { Offset } from "@/canvas/move"
import { useDecisions, useDispositions } from "./decisions"
import { draftVersions, listDrafts } from "./draft-api"
import { Routing, routeFindings } from "./routing"

export type ScreenState = { a11y?: { issues: number; warnings: number; findings: LiveFinding[] }; driven?: { ok: boolean; done: number; wanted?: string }; error?: string; notShown?: string[]; /** What the user can press there (for the logic checks). */ controls?: ScreenControls }
export type Pinned = { key: string; chain: Located[]; label: string }
export const labelScale = (zoom: number) => Math.min(1 / zoom, 2.4)

/** Screens load a few at a time (each is a whole copy of the app, driven through its presses): see frame-queue. */
const takeSlot = takeScreenSlot
/** Whether you have found a component in a screen yet (the hint gets shorter after that). */
let pinnedOnce = false

export type ScreenFrameProps = {
  /** Comma-separated draft keys swapped into the screen. */
  fixes: string
  project: Project
  /** The screen's key on its canvas ("<flow>/<screen>", or a Map node id): used to fit and find it. */
  frameKey: string
  title: string
  /** For the frame's accessible name: "<flow>: <screen>". */
  label: string
  base: string
  drive: string[]
  component?: string
  /** Shown before the title (the step number on a flow). */
  step?: ReactNode
  /** More chips after the title (the Map's screen kind). */
  chips?: ReactNode
  vp: Viewport
  theme: ProjectTheme
  zoom: number
  selected: boolean
  showA11y: boolean
  state: ScreenState
  report: (s: ScreenState) => void
  pinned: Pinned | null
  entries: Record<string, Entry>
  open: (name: string) => void
  onSelect: () => void
  onFocus: () => void
  onLocated: (d: { chain: Located[]; label: string; open: boolean }) => void
  /** Where the screen was moved to, from where the canvas laid it out (User flows; the Map moves its boxes). */
  offset?: Offset
  onDrag?: (e: React.PointerEvent) => void
  /** The frames this one is on top of: drawn red. */
  overlap?: string[]
  /** False keeps the screen a title card (zoomed far out): it loads once this is true and it is near the view. */
  canMount?: boolean
}

export function ScreenFrame({ fixes, project, frameKey, title, label, base, drive, component, step, chips, vp, theme, zoom, selected, showA11y, state, report, pinned, entries, open, onSelect, onFocus, onLocated, canMount = true, offset, onDrag, overlap }: ScreenFrameProps) {
  const box = useRef<HTMLDivElement>(null)
  const ref = useRef<HTMLIFrameElement>(null)
  // Screens load when they come near the viewport, a few at a time: thirty copies of the app at once is a lot.
  const [wanted, setWanted] = useState(false)
  const [mounted, setMounted] = useState(false)
  /** The press it is on while driving to the screen (null: the app is still starting). */
  const [at, setAt] = useState<number | null>(null)
  useEffect(() => {
    if (wanted || !canMount || !box.current) return
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setWanted(true), { rootMargin: "300px" })
    io.observe(box.current)
    return () => io.disconnect()
  }, [wanted, canMount])
  const release = useRef<() => void>(() => {})
  useEffect(() => {
    if (!wanted) return
    release.current = takeSlot(() => setMounted(true))
    return () => release.current()
  }, [wanted])
  // reached (or failed): the next screen can start
  useEffect(() => void ((state.driven || state.error) && release.current()), [state.driven, state.error])
  const [src] = useState(() => `/preview.html?p=${project.manifest.id}&id=${encodeURIComponent(base)}&theme=${theme.id}&fixed=1&drive=${encodeURIComponent(JSON.stringify(drive))}${fixes ? `&fixes=${fixes}` : ""}`)
  const cb = useRef({ report, onLocated })
  cb.current = { report, onLocated }
  useEffect(() => {
    const onMsg = (e: MessageEvent<FromPreview & { __preview?: boolean }>) => {
      if (e.source !== ref.current?.contentWindow || !e.data?.__preview) return
      const d = e.data
      if (d.type === "a11y") cb.current.report({ a11y: { issues: d.issues, warnings: d.warnings, findings: d.findings } })
      else if (d.type === "driven") cb.current.report({ driven: d })
      else if (d.type === "controls") cb.current.report({ controls: d.controls })
      else if (d.type === "step") setAt(d.at)
      else if (d.type === "error") cb.current.report({ error: d.message })
      else if (d.type === "located") ((pinnedOnce = true), cb.current.onLocated(d))
      else if (d.type === "swapped") cb.current.report({ notShown: d.missing })
    }
    window.addEventListener("message", onMsg)
    return () => window.removeEventListener("message", onMsg)
  }, [])
  const first = useRef(true)
  // a frame that was still loading when the theme changed gets it again once loaded
  const themeRef = useRef(theme)
  themeRef.current = theme
  const sendTheme = () => !src.includes(`&theme=${themeRef.current.id}&`) && ref.current?.contentWindow?.postMessage({ type: "theme", vars: themeRef.current.vars, attrs: themeRef.current.attrs }, location.origin)
  useEffect(() => {
    if (first.current) return void (first.current = false)
    ref.current?.contentWindow?.postMessage({ type: "theme", vars: theme.vars, attrs: theme.attrs }, location.origin)
  }, [theme])
  // A selected screen is a picture of the app you can point at: clicks find components instead of pressing buttons.
  const sendLocate = () => ref.current?.contentWindow?.postMessage({ type: "locate", on: selected }, location.origin)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(sendLocate, [selected, state.driven])

  const failed = state.driven && !state.driven.ok
  const ready = !!state.driven
  const a = state.a11y
  const k = labelScale(zoom)
  return (
    <div data-frame={frameKey} data-fit={frameKey} className="relative" style={{ width: vp.w, left: offset?.x, top: offset?.y }} onPointerDown={(e) => (onSelect(), onDrag?.(e))} title={overlap?.length ? `On top of ${overlap.join(", ")}: move it apart` : undefined}>
      <div className="absolute bottom-full left-0 flex origin-bottom-left flex-wrap items-center gap-1.5 pb-2" style={{ width: Math.max(vp.w / k, 640), transform: `scale(${k})` }} onDoubleClick={onFocus} title="Double-click to zoom to this screen">
        {selected && (
          <div className="mb-1.5 w-full" onPointerDown={(e) => e.stopPropagation()}>
            <div className="bg-background inline-flex max-w-full flex-wrap items-center gap-1 rounded-full border p-1 shadow-md">
              {!pinned ? (
                // short, and only until you have used it once: above the screen it covers the flow's own header
                <span className="text-muted-foreground flex items-center gap-1.5 px-2 py-1 text-[12px]" title="Click anything in the screen to see its component. Double-click opens it.">
                  <MousePointerClick className="size-3.5" /> {pinnedOnce ? "Click to find a component" : "Click anything to see its component · double-click opens it"}
                </span>
              ) : !pinned.chain.length ? (
                <span className="text-muted-foreground px-2 py-1 text-[12px]">{pinned.label} comes from code outside the components the scanner found.</span>
              ) : (
                pinned.chain.slice(0, 5).map((c, i) => {
                  const has = !!entries[c.name]
                  return (
                    <span key={`${c.name}${i}`} className="flex items-center gap-1">
                      {i > 0 && <span className="text-muted-foreground text-[12px]">in</span>}
                      <button
                        disabled={!has}
                        onClick={() => open(c.name)}
                        title={has ? `Open ${c.name} on the Components canvas` : `${c.file}:${c.line} · not on the Components canvas`}
                        className={cn("flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium", has ? (i === 0 ? "bg-[#0d99ff] text-white" : "bg-accent hover:bg-zinc-200") : "text-muted-foreground border border-dashed")}
                      >
                        {c.name}
                        {c.library && <span className="opacity-70">· library</span>}
                        {has && <ArrowUpRight className="size-3.5" />}
                      </button>
                    </span>
                  )
                })
              )}
            </div>
          </div>
        )}
        <span className="w-full truncate text-sm font-semibold" style={selected ? { color: SELECT } : undefined}>
          {step !== undefined && <span className="text-muted-foreground mr-1.5 tabular-nums">{step}</span>}
          {title}
        </span>
        {chips}
        {failed && <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[12px] font-semibold text-red-700">Could not reach: no “{state.driven!.wanted?.replace(/^tab:/, "")}” to press</span>}
        {showA11y && ready && !failed && a && (
          <span className={cn("flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold", a.issues ? "bg-red-500/15 text-red-600" : a.warnings ? "bg-amber-500/15 text-amber-700" : "bg-emerald-500/15 text-emerald-700")}>
            {a.issues ? <CircleX className="size-3" /> : a.warnings ? <TriangleAlert className="size-3" /> : <CircleCheck className="size-3" />}
            {a.issues ? `${a.issues} a11y issue${a.issues > 1 ? "s" : ""}` : a.warnings ? `${a.warnings} to check by eye` : "No failures"}
          </span>
        )}
        {!!state.notShown?.length && <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[12px] font-semibold text-red-700" title="The running app could not take these approved fixes, so this screen shows the repo's version of them">Fix not shown: {state.notShown.join(", ")}</span>}
        {component && <span className="text-muted-foreground shrink-0 font-mono text-[12px]">{component}</span>}
      </div>
      <div ref={box} className="relative overflow-hidden" style={{ width: vp.w, height: vp.h, ...frameOutline(selected, overlap?.length ? "overlap" : failed || state.error ? "attention" : "idle") }}>
        {mounted && <iframe ref={ref} src={src} title={label} className="block size-full border-0" onLoad={() => (sendTheme(), setTimeout(sendLocate, 300))} style={{ pointerEvents: selected ? "auto" : "none" }} />}
        {(!mounted || !ready) && (
          // readable at the zoom the flows open at (a quarter size): the text grows as the canvas zooms out
          <div className={cn("text-muted-foreground absolute inset-0 grid place-items-center p-6 text-center", mounted ? "bg-background/80 backdrop-blur-sm" : "bg-muted/60 text-5xl leading-tight font-semibold text-zinc-500")} style={mounted ? { fontSize: Math.min(20 * k, 56) } : undefined}>
            {mounted ? (
              drive.length ? (
                <span className="flex w-full max-w-xs flex-col items-center gap-3">
                  {/* which press it is on, so a screen that is slow to reach looks busy, not stuck */}
                  <span>{at === null ? "Opening the app…" : `Getting there: step ${at + 1} of ${drive.length}`}</span>
                  <span className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
                    <span className="block h-full rounded-full bg-sky-500 transition-[width]" style={{ width: `${((at ?? -0.5) + 1) / drive.length * 100}%` }} />
                  </span>
                </span>
              ) : "Opening…"
            ) : (
              title
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/** Fixes approved on the Components canvas (with draft code), swapped into every screen; and the switch to hide them. */
export function useApprovedFixes(project: Project, pages: Page[]) {
  const id = project.manifest.id
  const decisions = useDecisions(id)
  const [drafts, setDrafts] = useState<Set<string>>(new Set())
  const [versions, setVersions] = useState<Record<string, string>>({})
  useEffect(() => void (listDrafts(id).then((d) => setDrafts(new Set(d))), draftVersions(id).then(setVersions)), [id])
  const [withFixes, setWithFixes] = useState(true)
  const approved = useMemo(
    () => pages.flatMap((p) => p.sections.flatMap((s) => s.entries)).filter((e) => ["apply-fix", "approved"].includes(decisions.get(e.id)?.status ?? "") && drafts.has(draftKey(e.id)) && decisions.get(e.id)?.version === versions[draftKey(e.id)]).map((e) => draftKey(e.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pages, decisions.map, drafts, versions],
  )
  return { approved, withFixes, setWithFixes, fixes: withFixes ? approved.join(",") : "" }
}

/**
 * What each screen reported (reached, a11y), keyed by its frame key. Findings a reviewer settled (on any canvas) are
 * not shown as open here either: one truth for every canvas.
 */
export function useScreenStates(projectId: string) {
  const [states, setStates] = useState<Record<string, ScreenState>>({})
  const report = useCallback((k: string, s: ScreenState) => setStates((m) => ({ ...m, [k]: { ...m[k], ...s } })), [])
  const dispositions = useDispositions(projectId)
  const shown = useMemo(() => {
    const out: Record<string, ScreenState> = {}
    for (const [k, st] of Object.entries(states)) {
      if (!st.a11y) {
        out[k] = st
        continue
      }
      const findings = st.a11y.findings.filter((f) => !dispositions.get(k, `Accessibility: ${f.check} ${f.value} on ${f.what}`, f.owner?.name))
      out[k] = { ...st, a11y: { findings, issues: findings.filter((f) => f.level === "fail").length, warnings: findings.filter((f) => f.level === "warn").length } }
    }
    return out
  }, [states, dispositions])
  return { report, shown, dispositions }
}

/** A screen's live checks, sorted by where each fix belongs, and what only a person can judge. */
export function ScreenChecks({ state, component, entries, uses, onOpen, settle }: { state: ScreenState; component?: string; entries: Record<string, Entry>; uses: (n: string) => number; onOpen: (e: Entry, tab?: "checks" | "actions") => void; settle: (findingText: string, owner?: string) => void }) {
  const own = component ? entries[component] : undefined
  const byEye = [...new Map((state.a11y?.findings ?? []).filter((f) => f.level === "warn" && /contrast/i.test(f.check)).map((f) => [f.what, { text: `Accessibility: ${f.check} ${f.value} on ${f.what}`, owner: f.owner?.name }])).entries()]
  const routes = routeFindings(state.a11y?.findings ?? [], component)
  return (
    <section>
      <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">Accessibility on this screen · where to fix</h3>
      {!state.a11y ? (
        <p className="text-muted-foreground text-[13px]">Scanning…</p>
      ) : routes.length ? (
        <Routing routes={routes} here="this screen" entries={entries} uses={uses} onOpen={(e) => onOpen(e, "actions")} onFixHere={own ? () => onOpen(own, "actions") : undefined} />
      ) : (
        <p className="flex items-center gap-1.5 text-[13px] font-medium text-emerald-700"><CircleCheck className="size-3.5" /> No failed checks.</p>
      )}
      {!!byEye.length && (
        <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50/60 p-2.5">
          <p className="text-[13px] font-semibold">Check by eye <span className="text-muted-foreground font-normal tabular-nums">{byEye.length}</span></p>
          <p className="text-muted-foreground mt-0.5 text-[12px] leading-snug">Text or icons over a photo or gradient. The canvas can only estimate the contrast there, so these are not counted as failures. If any is hard to read, darken the scrim under it.</p>
          <ul className="mt-1.5 space-y-1">
            {byEye.map(([what, { text, owner }]) => (
              <li key={what} className="flex items-center gap-2 text-[12px] leading-snug">
                <span className="min-w-0 flex-1 truncate">{what}</span>
                <button onClick={() => settle(text, owner)} className="hover:bg-accent shrink-0 rounded border bg-white px-1.5 py-0.5 text-[12px] font-medium" title="I looked at it at this width and it reads fine. Saved for this component, wherever it shows.">
                  Looks fine
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-muted-foreground mt-2 text-[12px] leading-snug">A problem seen here is fixed where its code lives. Library fixes are made on the Components canvas and reach every screen that uses the component.</p>
    </section>
  )
}
