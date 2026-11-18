/**
 * Live checks for every component, without anyone opening every page: while a project's canvases are open, the
 * components with no saved result for the scanned commit are checked in hidden frames, four at a time, at phone width,
 * and saved like the canvas saves them. The Audit, To do and every status are then complete. Once all are checked it
 * stops, until the next scan or a component it has not seen.
 *
 * It stays out of the way: it waits while the canvas in front is loading frames or the tab is in the background,
 * checks plain components before ones shown in place (those replay the app: each screen is asked once which of them
 * it shows, and each is checked where it was found), and gives up on a frame sooner rather than later.
 */
import { Notice } from "../../shell/save-status"
import { useEffect, useMemo, useRef, useState } from "react"
import { LoaderCircle } from "lucide-react"
import { cn } from "@/lib/utils"
import type { Project } from "@/projects"
import type { Entry, FromPreview } from "../../model/types"
import type { A11yResult } from "../../frames/project-frame"
import { usePlacements } from "./placements"
import { componentPages } from "./pages"
import { canvasBusy, whenIdle } from "../../frames/frame-queue"
import { foundOn, rememberFound } from "../../frames/project-frame"
import { setPending } from "../../shell/pending"
import { Button } from "@/components/ui/button"
import { useOnboarding } from "../../shell/onboarding-status"

const AT_ONCE = 4
const PHONE = { w: 390, h: 844 }
const RESULTS_EVENT = "canvas:results"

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

const screenKey = (s: { base: string; drive: string[] }) => `${s.base}>${s.drive.join(">")}`

/**
 * Which of these components a screen shows, at a width: one hidden copy of the app, driven to the screen, answers for
 * all of them. (Before, each component shown in place opened the app on each screen it might be on, at phone and then
 * desktop width, until one had it: up to eight copies of the app for one component, most of them to learn it was not
 * there.)
 */
function probeScreen(project: Project, screen: { base: string; drive: string[] }, names: string[], host: HTMLElement, w: number): Promise<string[]> {
  return new Promise((resolve) => {
    const f = document.createElement("iframe")
    f.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${PHONE.h}px;border:0;opacity:0.001;z-index:-1;pointer-events:none`
    f.setAttribute("aria-hidden", "true")
    f.tabIndex = -1
    const done = (found: string[]) => {
      clearTimeout(cap)
      window.removeEventListener("message", on)
      f.remove()
      resolve(found)
    }
    const on = (m: MessageEvent<FromPreview & { __preview?: boolean }>) => {
      if (m.source !== f.contentWindow || !m.data?.__preview) return
      if (m.data.type === "probe") done(m.data.found)
      // the frame could not render at all: nothing is on it
      else if (m.data.type === "error") done([])
    }
    const cap = setTimeout(() => done([]), 14000)
    window.addEventListener("message", on)
    const p = new URLSearchParams({ p: project.manifest.id, theme: project.manifest.themes[0]?.id ?? "", id: screen.base, fixed: "1", drive: JSON.stringify(screen.drive), probe: names.join(",") })
    f.src = `/preview.html?${p}`
    host.append(f)
  })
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
        // A lone component checks itself at 0.3s and next at 3.2s: 2s of quiet only ever took the first, so one
        // second does the same. A screen (a splash, entrance animations) and a component on a driven screen check
        // again 2.5s later and find more: they keep the 2s, which waits for that second check.
        quiet = setTimeout(() => done(last), e.inPlace || e.responsive ? 2000 : 1000)
      }
    }
    // a frame that never settles still gives what it has
    const cap = setTimeout(() => done(last), e.inPlace ? 12000 : 8000)
    window.addEventListener("message", on)
    f.src = srcOf(project, e, screen)
    host.append(f)
  })
}

/**
 * Not while the project is being onboarded: its samples are still being written and repaired, and results saved now
 * would describe ones it then replaces (onboarding clears them when it is done, and the canvas reloads to check afresh).
 */
export function BackgroundChecks({ project }: { project: Project }) {
  return useOnboarding(project.manifest.id)?.state === "running" ? null : <RunChecks project={project} />
}

function RunChecks({ project }: { project: Project }) {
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
      /** Work through a list, four at a time, standing aside while the canvas in front loads or the tab is hidden. */
      const pool = async <T,>(items: T[], each: (item: T, w: number) => Promise<void>) => {
        const list = [...items]
        await Promise.all(
          Array.from({ length: AT_ONCE }, async (_, w) => {
            for (let item = list.shift(); item !== undefined && !stop; item = list.shift()) {
              if (canvasBusy.busy() > 0 || document.visibilityState !== "visible") {
                setProgress((p) => ({ ...p, paused: true }))
                await whenIdle(canvasBusy)
                setProgress((p) => ({ ...p, paused: false }))
              }
              if (stop) return
              await each(item, w)
              setProgress((p) => ({ ...p, now: Object.fromEntries(Object.entries(p.now).filter(([k]) => Number(k) !== w)) }))
            }
          }),
        )
      }
      const frames = () => host.current ?? document.body
      const titleOf = (e: Entry) => e.title.replace(/ · new$/, "")
      const now = (w: number, text: string) => setProgress((p) => ({ ...p, now: { ...p.now, [w]: text } }))
      /** An entry is done: its result is kept (null: on none of its screens), or it is left for the next time. */
      const finish = async (e: Entry, r: A11yResult | null) => {
        setProgress((p) => ({ ...p, done: p.done + 1 }))
        // a plain component that showed nothing in time is tried again next time, not saved as a pass
        if (!r && !e.inPlace) return
        // not on any of its screens is a result too (for this commit): it is not looked for again
        const shown = e.inPlace?.screens.map((x) => x.drive.join(">")).join("|") ?? ""
        const result = r ? { ...r, shown, theme: project.manifest.themes[0]?.name } : { issues: 0, warnings: 0, findings: [], unseen: true, shown }
        // a check counts once its result is kept: one that could not be saved is retried, not called done
        const ok = await fetch(`/__canvas/results?project=${encodeURIComponent(id)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entry: e.id, result }) }).then((r) => r.ok, () => false)
        if (!ok) return setProgress((p) => ({ ...p, failed: [...p.failed, titleOf(e)] }))
        window.dispatchEvent(new CustomEvent(RESULTS_EVENT, { detail: { project: id, entry: e.id } }))
      }
      const own = async (e: Entry, w: number) => {
        now(w, titleOf(e))
        const r = await checkOne(project, e, frames(), 0, e.responsive ? PHONE.w : (e.w ?? 420), e.responsive ? "Phone" : "Frame")
        if (!stop) await finish(e, r)
      }
      // plain components, each in its own frame
      await pool(queue.filter((e) => !e.inPlace && !/^screen-/.test(e.id)), own)
      // Components shown in place: at phone width and then desktop (some parts only exist on one: a desktop side
      // navigation), each screen they may be on is asked once which of them it shows; each is then checked on the
      // first of its screens that has it (the one it was found on last time, before the others).
      let left = queue.filter((e) => e.inPlace)
      for (const [width, label] of [[PHONE.w, "Phone"], [1280, "Desktop"]] as const) {
        if (!left.length || stop) break
        const candidates = (e: Entry) => {
          const known = foundOn(id, e.id)
          return e.inPlace!.screens.slice(0, 4).map((s, i) => ({ s, i })).sort((a, b) => Number(screenKey(b.s) === known) - Number(screenKey(a.s) === known))
        }
        const asked = new Map<string, { screen: { title: string; base: string; drive: string[] }; names: Set<string> }>()
        for (const e of left)
          for (const { s } of candidates(e)) {
            const x = asked.get(screenKey(s)) ?? { screen: s, names: new Set<string>() }
            x.names.add(e.inPlace!.component)
            asked.set(screenKey(s), x)
          }
        const shows = new Map<string, Set<string>>()
        await pool([...asked], async ([k, x], w) => {
          now(w, `“${x.screen.title}” at ${label.toLowerCase()} width, looking for ${x.names.size} component${x.names.size === 1 ? "" : "s"} on it`)
          shows.set(k, new Set(await probeScreen(project, x.screen, [...x.names], frames(), width)))
        })
        const found = left.flatMap((e) => {
          const hit = candidates(e).find(({ s }) => shows.get(screenKey(s))?.has(e.inPlace!.component))
          return hit ? [{ e, ...hit }] : []
        })
        const checked = new Set<string>()
        await pool(found, async ({ e, s, i }, w) => {
          now(w, `${titleOf(e)}, on “${s.title}” at ${label.toLowerCase()} width`)
          const r = await checkOne(project, e, frames(), i, width, label)
          if (!r || stop) return
          rememberFound(id, e.id, screenKey(s))
          checked.add(e.id)
          await finish(e, r)
        })
        left = left.filter((e) => !checked.has(e.id))
      }
      // on none of its screens at either width
      if (!stop) for (const e of left) await finish(e, null)
      // whole screens are the heaviest: last (they count in the Audit's coverage, so they are checked too)
      await pool(queue.filter((e) => !e.inPlace && /^screen-/.test(e.id)), own)
    }
    void run()
    return () => void (stop = true)
  }, [id, entries, project, round])

  return (
    <>
      <div ref={host} aria-hidden="true" />
      {left > 0 && (
        <Notice order={20}>
          <div className="bg-background/95 text-muted-foreground flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs shadow-sm" role="status" title="Every component is checked for accessibility issues in a hidden frame, so the Audit and the Components canvas list them without you opening each one. A component that only exists inside the app is looked for on the user-flow screens it appears on. The Components and Audit tabs show a blue dot until this is done.">
            <LoaderCircle className={cn("size-3", !progress.paused && "animate-spin")} />
            <span>
              {progress.paused
                ? `Checks for the Audit paused while the canvas loads · ${left} left`
                : `Checking components for the Audit · ${left} left`}
              {!progress.paused && Object.values(progress.now)[0] && <span className="text-muted-foreground/80 max-lg:hidden"> · now {String(Object.values(progress.now)[0]).split(",")[0]}</span>}
            </span>
          </div>
        </Notice>
      )}
      {progress.failed.length > 0 && left === 0 && (
        <Notice order={21}>
          <div className="flex items-center gap-2 rounded-full border border-warning/40 bg-warning/5 px-2.5 py-1 text-xs text-warning shadow-sm" role="status">
            <span title={progress.failed.join(", ")}>
              {progress.failed.length} background check{progress.failed.length === 1 ? "" : "s"} could not be saved, so {progress.failed.length === 1 ? "it does" : "they do"} not count yet
            </span>
            <Button variant="attention" size="xs" onClick={() => setRound((n) => n + 1)}>
              Retry
            </Button>
          </div>
        </Notice>
      )}
    </>
  )
}
