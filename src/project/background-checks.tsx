/**
 * Live checks for every component, without anyone opening every page: while a project's canvases are open, the
 * components with no saved result for the scanned commit are checked in hidden frames, four at a time, at phone width,
 * and saved like the canvas saves them. The Audit, To do and every status are then complete. Once all are checked it
 * stops, until the next scan or a component it has not seen.
 *
 * It stays out of the way: it waits while the canvas in front is loading frames or the tab is in the background,
 * checks plain components before ones shown in place (each of those replays the app), tries the screen a component
 * was last found on first, and gives up on a frame sooner rather than later.
 */
import { Notice } from "./save-status"
import { useEffect, useMemo, useRef, useState } from "react"
import { LoaderCircle } from "lucide-react"
import { cn } from "@/lib/utils"
import type { Project } from "@/projects"
import type { Entry, FromPreview } from "./types"
import type { A11yResult } from "./project-frame"
import { usePlacements } from "./placements"
import { componentPages } from "./pages"
import { canvasBusy, whenIdle } from "./frame-queue"
import { foundOn, rememberFound } from "./project-frame"
import { setPending } from "./pending"

const AT_ONCE = 4
const PHONE = { w: 390, h: 844 }
export const RESULTS_EVENT = "canvas:results"

export function srcOf(project: Project, e: Entry, screen = 0) {
  const theme = project.manifest.themes[0]?.id ?? ""
  const p = new URLSearchParams({ p: project.manifest.id, theme })
  const at = e.inPlace?.screens[screen]
  if (at) {
    p.set("id", at.base)
    p.set("fixed", "1")
    p.set("drive", JSON.stringify(at.drive))
    p.set("focus", e.inPlace!.component)
  } else {
    p.set("id", e.id)
    if (e.responsive) p.set("fixed", "1")
  }
  return `/preview.html?${p}`
}

/**
 * A component's check: in its own frame, or for one shown in place, on each of its screens in turn, at phone width and
 * then desktop (some parts only exist on one: a desktop side navigation). null when it is on none of them.
 */
async function checkComponent(project: Project, e: Entry, host: HTMLElement, onStep: (s: string) => void): Promise<A11yResult | null> {
  if (!e.inPlace) return checkOne(project, e, host, 0, e.responsive ? PHONE.w : (e.w ?? 420), e.responsive ? "Phone" : "Frame")
  const id = project.manifest.id
  const candidates = e.inPlace.screens.slice(0, 4).map((s, i) => ({ s, i }))
  // the screen it was found on last time first
  const known = foundOn(id, e.id)
  candidates.sort((a, b) => Number(`${b.s.base}>${b.s.drive.join(">")}` === known) - Number(`${a.s.base}>${a.s.drive.join(">")}` === known))
  for (const [w, label] of [[PHONE.w, "Phone"], [1280, "Desktop"]] as const)
    for (const [n, { s, i }] of candidates.entries()) {
      onStep(`“${s.title}” at ${label.toLowerCase()} width (screen ${n + 1} of ${candidates.length} it may be on)`)
      const r = await checkOne(project, e, host, i, w, label)
      if (r) return (rememberFound(id, e.id, `${s.base}>${s.drive.join(">")}`), r)
    }
  return null
}

/** One hidden frame: resolves with its last check once the frame has been quiet for a moment (null: not on screen). */
function checkOne(project: Project, e: Entry, host: HTMLElement, screen: number, w: number, viewport: string): Promise<A11yResult | null> {
  return new Promise((resolve) => {
    const f = document.createElement("iframe")
    // on screen but transparent and behind everything: the browser slows down frames that are off screen or hidden
    f.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${PHONE.h}px;border:0;opacity:0.001;z-index:-1;pointer-events:none`
    f.setAttribute("aria-hidden", "true")
    f.tabIndex = -1
    let last: A11yResult | null = null
    let quiet: ReturnType<typeof setTimeout> | undefined
    const done = (r: A11yResult | null) => {
      clearTimeout(quiet)
      clearTimeout(cap)
      window.removeEventListener("message", on)
      f.remove()
      resolve(r)
    }
    const on = (m: MessageEvent<FromPreview & { __preview?: boolean }>) => {
      if (m.source !== f.contentWindow || !m.data?.__preview) return
      if (m.data.type === "focus" && !m.data.found) return done(null)
      if (m.data.type === "a11y") {
        last = { issues: m.data.issues, warnings: m.data.warnings, findings: m.data.findings.map((x) => ({ ...x, viewport })), viewports: [viewport], at: Date.now() }
        clearTimeout(quiet)
        quiet = setTimeout(() => done(last), 2000)
      }
    }
    // a frame that never settles still gives what it has
    const cap = setTimeout(() => done(last), e.inPlace ? 12000 : 8000)
    window.addEventListener("message", on)
    f.src = srcOf(project, e, screen)
    host.append(f)
  })
}

export function BackgroundChecks({ project }: { project: Project }) {
  const id = project.manifest.id
  const placements = usePlacements(id)
  const entries = useMemo(
    () => componentPages(project, placements.list).flatMap((p) => p.sections.flatMap((s) => s.entries)).filter((e) => !e.proposal && e.confidence !== "not-rendered"),
    [project, placements.list],
  )
  const [progress, setProgress] = useState<{ total: number; done: number; now: Record<number, string>; paused: boolean; failed: string[] }>({ total: 0, done: 0, now: {}, paused: false, failed: [] })
  /** Bumped by Retry: runs the checks again (what was saved is skipped). */
  const [round, setRound] = useState(0)
  const left = progress.total - progress.done
  const host = useRef<HTMLDivElement>(null)
  // the tabs of what these checks change say so (canvas-switch)
  useEffect(() => {
    setPending(id, "background-checks", left > 0 ? { canvases: ["components", "audit"], label: `Checking components for accessibility issues: ${progress.done} of ${progress.total} done` } : null)
  }, [id, left, progress.done, progress.total])
  useEffect(() => () => setPending(id, "background-checks", null), [id])
  useEffect(() => {
    let stop = false
    const run = async () => {
      // let the canvas you are looking at load first
      await new Promise((r) => setTimeout(r, 3000))
      if (stop) return
      const saved = await fetch(`/__canvas/results?project=${encodeURIComponent(id)}`).then((r) => (r.ok ? r.json() : { results: {} }), () => ({ results: {} }))
      // what has no result, or one saved before its width was recorded (so the Audit cannot say where it was checked)
      const due = (e: Entry) => {
        const r = saved.results?.[e.id] as { viewports?: string[]; unseen?: boolean } | undefined
        return !r || (!r.unseen && !r.viewports?.length)
      }
      // plain components first; one shown in place replays the app on each of its screens, and a whole screen is the
      // heaviest, so they wait. (Screens count in the Audit's coverage, so they are checked too.)
      const cost = (e: Entry) => (/^screen-/.test(e.id) ? 2 : e.inPlace ? 1 : 0)
      const queue = entries.filter(due).sort((a, b) => cost(a) - cost(b))
      setProgress({ total: queue.length, done: 0, now: {}, paused: false, failed: [] })
      const worker = async (w: number) => {
        for (let e = queue.shift(); e && !stop; e = queue.shift()) {
          if (canvasBusy.busy() > 0 || document.visibilityState !== "visible") {
            setProgress((p) => ({ ...p, paused: true }))
            await whenIdle(canvasBusy)
            setProgress((p) => ({ ...p, paused: false }))
          }
          if (stop) return
          const title = e.title.replace(/ · new$/, "")
          setProgress((p) => ({ ...p, now: { ...p.now, [w]: title } }))
          const r = await checkComponent(project, e, host.current ?? document.body, (step) => setProgress((p) => ({ ...p, now: { ...p.now, [w]: `${title}, looking for it on ${step}` } })))
          if (stop) return
          setProgress((p) => ({ ...p, done: p.done + 1, now: Object.fromEntries(Object.entries(p.now).filter(([k]) => Number(k) !== w)) }))
          // a plain component that showed nothing in time is tried again next time, not saved as a pass
          if (!r && !e.inPlace) continue
          // not on any of its screens is a result too (for this commit): it is not looked for again
          const shown = e.inPlace?.screens.map((x) => x.drive.join(">")).join("|") ?? ""
          const result = r ? { ...r, shown, theme: project.manifest.themes[0]?.name } : { issues: 0, warnings: 0, findings: [], unseen: true, shown }
          // a check counts once its result is kept: one that could not be saved is retried, not called done
          const ok = await fetch(`/__canvas/results?project=${encodeURIComponent(id)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entry: e.id, result }) }).then((r) => r.ok, () => false)
          if (!ok) {
            setProgress((p) => ({ ...p, failed: [...p.failed, title] }))
            continue
          }
          window.dispatchEvent(new CustomEvent(RESULTS_EVENT, { detail: { project: id, entry: e.id } }))
        }
      }
      await Promise.all(Array.from({ length: AT_ONCE }, (_, w) => worker(w)))
    }
    void run()
    return () => void (stop = true)
  }, [id, entries, project, round])

  return (
    <>
      <div ref={host} aria-hidden="true" />
      {left > 0 && (
        <Notice order={20}>
          <div className="bg-background/95 text-muted-foreground flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] shadow-sm" role="status" title="Every component is checked for accessibility issues in a hidden frame, so the Audit and the Components canvas list them without you opening each one. A component that only exists inside the app is looked for on the user-flow screens it appears on. The Components and Audit tabs show a blue dot until this is done.">
            <LoaderCircle className={cn("size-3", !progress.paused && "animate-spin")} />
            <span>
              {progress.paused
                ? `Component checks for the Audit paused while the canvas loads · ${progress.done} of ${progress.total} done`
                : `Checking components for the Audit: ${progress.done} of ${progress.total} done`}
              {!progress.paused && Object.values(progress.now)[0] && <span className="text-muted-foreground/80"> · now {Object.values(progress.now)[0]}</span>}
            </span>
          </div>
        </Notice>
      )}
      {progress.failed.length > 0 && left === 0 && (
        <Notice order={21}>
          <div className="flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[12px] text-amber-900 shadow-sm" role="status">
            <span title={progress.failed.join(", ")}>
              {progress.failed.length} background check{progress.failed.length === 1 ? "" : "s"} could not be saved, so {progress.failed.length === 1 ? "it does" : "they do"} not count yet
            </span>
            <button onClick={() => setRound((n) => n + 1)} className="rounded-md border border-amber-300 bg-white px-1.5 font-medium hover:bg-amber-100">
              Retry
            </button>
          </div>
        </Notice>
      )}
    </>
  )
}
