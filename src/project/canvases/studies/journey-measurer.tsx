/**
 * Measures journeys on the live app: one hidden copy of it at a phone's or a desktop's size, pressed through a
 * journey the way Journeys › Play presses it (src/preview/play.ts). Before each press the frame says what the screen
 * is like and where the control is (play-measure); after the last, what the journey ended on. No AI.
 *
 * A journey is a traced flow, or an alternative (a prototype in src/projects/<id>/alternatives, opened with ?alt=).
 */
import { useCallback, useEffect, useRef, useState } from "react"
import type { Project } from "@/projects"
import type { FromPlay, ToPlay } from "@/preview/play"
import type { Flow } from "../flows/flows"
import { planFlow } from "../journeys/play"
import type { JourneyMeasure, MeasuredPress, StudyViewport, Subject } from "./journey-metrics"

/** What to measure: where the app opens, and the presses from there, by the screen each leads to. */
export type MeasureTarget = { subject: Subject; segments: Array<{ to: string; reopen: boolean; base: string; presses: string[] }> }

export function flowTarget(flow: Flow): MeasureTarget {
  return { subject: { kind: "flow", flow: flow.id }, segments: planFlow(flow).map((p) => ({ to: p.screen.title, reopen: p.reopen, base: p.screen.base, presses: p.presses })) }
}
export function altTarget(flow: string, alt: string, drive: string[]): MeasureTarget {
  return { subject: { kind: "alt", flow, alt }, segments: [{ to: "", reopen: true, base: "", presses: drive }] }
}

type Opened = { ok: boolean; wanted?: string; error?: string }
/** A message to the frame, without its id (each kind keeps its own fields). */
type Ask = ToPlay extends infer T ? (T extends { id: number } ? Omit<T, "id"> : never) : never

export function useMeasurer(project: Project) {
  const theme = project.manifest.themes[0]
  const ref = useRef<HTMLIFrameElement>(null)
  const [frame, setFrame] = useState<{ src: string; vp: StudyViewport } | null>(null)
  const waiting = useRef<{ open?: (o: Opened) => void; answers: Map<number, { resolve: (a: FromPlay) => void; reject: (e: Error) => void }>; seq: number }>({ answers: new Map(), seq: 0 })
  const cancelled = useRef(false)

  // leaving the page stops a run where it is: nothing more is pressed, nothing half-measured is kept
  useEffect(() => {
    const w = waiting.current
    return () => {
      cancelled.current = true
      w.open?.({ ok: false, error: "Stopped." })
      w.open = undefined
      for (const a of w.answers.values()) a.reject(new Error("Stopped."))
      w.answers.clear()
    }
  }, [])

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || !e.data?.__preview) return
      const d = e.data as { type: string } & Record<string, unknown>
      const w = waiting.current
      if (d.type === "driven" && !w.open) {
        // the frame started again by itself (the dev server reloaded it) in the middle of a journey: what was being
        // measured is lost, so the run stops, and keeps nothing half-measured
        cancelled.current = true
        for (const a of w.answers.values()) a.reject(new Error("The app reloaded in the middle of the journey."))
        w.answers.clear()
      } else if (d.type === "driven") (w.open?.({ ok: !!d.ok, wanted: d.wanted as string | undefined }), (w.open = undefined))
      else if (d.type === "error") (w.open?.({ ok: false, error: String(d.message) }), (w.open = undefined))
      else if (d.type === "play-answer") {
        const a = d as unknown as FromPlay
        w.answers.get(a.id)?.resolve(a)
        w.answers.delete(a.id)
      }
    }
    window.addEventListener("message", onMsg)
    return () => window.removeEventListener("message", onMsg)
  }, [])

  const ask = useCallback((m: Ask, ms = 25000) => {
    const w = waiting.current
    const id = ++w.seq
    ref.current?.contentWindow?.postMessage({ ...m, id }, location.origin)
    return new Promise<FromPlay>((resolve, reject) => {
      w.answers.set(id, { resolve, reject })
      setTimeout(() => w.answers.has(id) && (w.answers.delete(id), reject(new Error("The app stopped answering."))), ms)
    })
  }, [])

  const open = useCallback(
    (subject: Subject, base: string, vp: StudyViewport) => {
      const opened = new Promise<Opened>((resolve) => {
        waiting.current.open = resolve
        setTimeout(() => waiting.current.open === resolve && resolve({ ok: false, error: "The app did not start within 40 seconds." }), 40000)
      })
      const where = subject.kind === "alt" ? `alt=${encodeURIComponent(`${subject.flow}/${subject.alt}`)}` : `id=${encodeURIComponent(base)}`
      setFrame({ vp, src: `/preview.html?p=${project.manifest.id}&${where}&theme=${theme.id}&fixed=1&play=1&measure=1&n=${Date.now()}&drive=${encodeURIComponent("[]")}` })
      return opened
    },
    [project.manifest.id, theme.id],
  )

  /** Press through one journey at one size, measuring each screen before its press. */
  const measure = useCallback(
    async (t: MeasureTarget, vp: StudyViewport): Promise<JourneyMeasure> => {
      const out: JourneyMeasure = { subject: t.subject, viewport: vp.id, at: new Date().toISOString(), presses: [] }
      const presses: MeasuredPress[] = out.presses
      try {
        for (const seg of t.segments) {
          if (seg.reopen || !presses.length) {
            const o = await open(t.subject, seg.base, vp)
            if (!o.ok) return { ...out, broken: { message: o.error ? `The app did not start: ${o.error}` : `Could not start: no “${o.wanted}” to press.`, step: o.wanted } }
          }
          for (const step of seg.presses) {
            if (cancelled.current) return { ...out, broken: { message: "Stopped." } }
            if (step.startsWith("see:")) {
              const r = await ask({ type: "play-press", step })
              if (!r.found) return { ...out, broken: { step, message: `Waited for “${step.slice(4)}”, and it did not appear.` } }
              continue
            }
            const before = await ask({ type: "play-measure", step })
            const r = await ask({ type: "play-press", step })
            // a "maybe:" control the app does not show here is skipped, as drive() skips it
            if (step.startsWith("maybe:") && (!r.found || !before.measure?.target)) continue
            if (before.measure) presses.push({ step, to: seg.to, from: before.measure, found: !!r.found })
            if (r.error) return { ...out, broken: { step, message: `Pressing “${step}” made the app throw: ${r.error}` } }
            if (!r.found) return { ...out, broken: { step, message: `There is no “${step.replace(/^(tab|maybe):/, "")}” to press here.` } }
          }
        }
        out.final = (await ask({ type: "play-measure" })).measure
        return out
      } catch (e) {
        return { ...out, broken: { message: (e as Error).message } }
      }
    },
    [ask, open],
  )

  const cancel = useCallback(() => {
    cancelled.current = true
  }, [])
  const isCancelled = useCallback(() => cancelled.current, [])
  const reset = useCallback(() => {
    cancelled.current = false
  }, [])
  const done = useCallback(() => setFrame(null), [])

  // the copy of the app, out of sight at the size it is measured at (a frame off screen still lays out)
  const element = frame ? (
    <div aria-hidden className="pointer-events-none fixed top-0 left-0 -z-10 overflow-hidden opacity-0" style={{ width: frame.vp.w, height: frame.vp.h }}>
      <iframe key={frame.src} ref={ref} src={frame.src} title="Measuring a journey" tabIndex={-1} className="block border-0" style={{ width: frame.vp.w, height: frame.vp.h }} />
    </div>
  ) : null

  return { element, measure, cancel, reset, done, isCancelled }
}
