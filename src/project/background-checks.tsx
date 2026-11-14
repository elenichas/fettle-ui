/**
 * Live checks for every component, without anyone opening every page: while a project's canvases are open, the
 * components with no saved result for the scanned commit are checked in hidden frames, two at a time, at phone width,
 * and saved like the canvas saves them. The Audit, To do and every status are then complete. Once all are checked it
 * stops, until the next scan or a component it has not seen.
 */
import { Notice } from "./save-status"
import { useEffect, useMemo, useRef, useState } from "react"
import { LoaderCircle } from "lucide-react"
import type { Project } from "@/projects"
import type { Entry, FromPreview } from "./types"
import type { A11yResult } from "./project-frame"
import { usePlacements } from "./placements"
import { componentPages } from "./pages"

const AT_ONCE = 2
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
  return `preview.html?${p}`
}

/**
 * A component's check: in its own frame, or for one shown in place, on each of its screens in turn, at phone width and
 * then desktop (some parts only exist on one: a desktop side navigation). null when it is on none of them.
 */
async function checkComponent(project: Project, e: Entry, host: HTMLElement): Promise<A11yResult | null> {
  if (!e.inPlace) return checkOne(project, e, host, 0, e.responsive ? PHONE.w : (e.w ?? 420), "Phone")
  for (const [w, label] of [[PHONE.w, "Phone"], [1280, "Desktop"]] as const)
    for (let i = 0; i < Math.min(4, e.inPlace.screens.length); i++) {
      const r = await checkOne(project, e, host, i, w, label)
      if (r) return r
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
        quiet = setTimeout(() => done(last), 3500)
      }
    }
    // a frame that never settles still gives what it has
    const cap = setTimeout(() => done(last), e.inPlace ? 30000 : 18000)
    window.addEventListener("message", on)
    f.src = srcOf(project, e, screen)
    host.append(f)
  })
}

export function BackgroundChecks({ project }: { project: Project }) {
  const id = project.manifest.id
  const placements = usePlacements(id)
  const entries = useMemo(
    () => componentPages(project, placements.list).flatMap((p) => p.sections.flatMap((s) => s.entries)).filter((e) => !e.proposal && e.confidence !== "not-rendered" && !/^screen-/.test(e.id)),
    [project, placements.list],
  )
  const [left, setLeft] = useState(0)
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let stop = false
    const run = async () => {
      // let the canvas you are looking at load first
      await new Promise((r) => setTimeout(r, 5000))
      if (stop) return
      const saved = await fetch(`/__canvas/results?project=${encodeURIComponent(id)}`).then((r) => (r.ok ? r.json() : { results: {} }), () => ({ results: {} }))
      const queue = entries.filter((e) => !saved.results?.[e.id])
      setLeft(queue.length)
      const worker = async () => {
        for (let e = queue.shift(); e && !stop; e = queue.shift()) {
          const r = await checkComponent(project, e, host.current ?? document.body)
          if (stop) return
          // not on any of its screens is a result too (for this commit): it is not looked for again
          const shown = e.inPlace?.screens.map((x) => x.drive.join(">")).join("|") ?? ""
          const result = r ? { ...r, shown, theme: project.manifest.themes[0]?.name } : { issues: 0, warnings: 0, findings: [], unseen: true, shown }
          await fetch(`/__canvas/results?project=${encodeURIComponent(id)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entry: e.id, result }) }).catch(() => {})
          window.dispatchEvent(new CustomEvent(RESULTS_EVENT, { detail: { project: id, entry: e.id } }))
          setLeft((n) => Math.max(0, n - 1))
        }
      }
      await Promise.all(Array.from({ length: AT_ONCE }, worker))
    }
    void run()
    return () => void (stop = true)
  }, [id, entries, project])

  return (
    <>
      <div ref={host} aria-hidden="true" />
      {left > 0 && (
        <Notice order={20}>
          <div className="bg-background/95 text-muted-foreground flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] shadow-sm" role="status">
            <LoaderCircle className="size-3 animate-spin" /> Checking {left} component{left === 1 ? "" : "s"} in the background
          </div>
        </Notice>
      )}
    </>
  )
}
