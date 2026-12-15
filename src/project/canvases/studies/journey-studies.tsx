/**
 * Journey studies on the Studies canvas: each traced journey measured on the live app at a phone's and a desktop's
 * size, with no AI (clicks, typing, scrolls, pointer travel, target sizes, choices, words, thumb reach, a way back,
 * and the Keystroke-Level Model's time), drawn as the pointer's path; and other ways to reach its goal, proposed by
 * AI as prototypes and measured and checked the same way.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AlertTriangle, ArrowLeft, Check, Gauge, Loader2, Monitor, MousePointerClick, RotateCcw, Smartphone, Sparkles, Square, Trash2, X } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { confirmDialog } from "@/components/confirm"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { Flow } from "../flows/flows"
import { screenGraph } from "../map/map"
import type { AltBrief, AltFile } from "./alternatives"
import { type JourneyMeasure, type JourneyTotals, type StepMetric, type StudyViewport, KLM, STUDY_VIEWPORTS, TARGET, contractOf, coverage, fewestSteps, sharedScreens, sharedStarts, stepMetrics, subjectKey, totals } from "./journey-metrics"
import { type MeasureTarget, altTarget, flowTarget, useMeasurer } from "./journey-measurer"
import { PointerTrail, StepWireframe } from "./pointer-diagram"
import { journeysApi, useJourneyStudies } from "./studies-api"

/* ───────────── measuring, a journey after another ───────────── */

export type Runner = ReturnType<typeof useJourneyRunner>

/** Measures journeys one after another, at each size, and keeps each result as it comes. */
export function useJourneyRunner(project: Project) {
  const { element, measure, cancel, reset, done, isCancelled } = useMeasurer(project)
  const [state, setState] = useState<{ busy: boolean; label?: string; done: number; of: number; keys: string[] }>({ busy: false, done: 0, of: 0, keys: [] })
  const busy = useRef(false)
  // Stop pressed: nothing starts by itself again (new alternatives wait) until someone measures on purpose
  const stoppedByHand = useRef(false)
  const id = project.manifest.id
  const run = useCallback(
    async (targets: Array<{ target: MeasureTarget; title: string }>, o: { auto?: boolean } = {}) => {
      if (busy.current || !targets.length || (o.auto && stoppedByHand.current)) return
      if (!o.auto) stoppedByHand.current = false
      busy.current = true
      reset()
      const keys = targets.flatMap((t) => STUDY_VIEWPORTS.map((vp) => subjectKey(t.target.subject, vp.id)))
      setState({ busy: true, done: 0, of: keys.length, keys })
      let n = 0
      try {
        for (const t of targets)
          for (const vp of STUDY_VIEWPORTS) {
            if (isCancelled()) break
            setState((s) => ({ ...s, label: `${t.title} · ${vp.label}` }))
            const j = await measure(t.target, vp)
            // a run that was stopped, or left, keeps what it had: a half-measured journey never replaces a whole one
            if (isCancelled()) break
            await journeysApi.saveMeasure(id, subjectKey(t.target.subject, vp.id), j).catch(() => {})
            setState((s) => ({ ...s, done: ++n }))
          }
      } finally {
        busy.current = false
        done()
        setState({ busy: false, done: 0, of: 0, keys: [] })
      }
    },
    [measure, reset, done, isCancelled, id],
  )
  const stop = useCallback(() => {
    stoppedByHand.current = true
    cancel()
  }, [cancel])
  const paused = useCallback(() => stoppedByHand.current, [])
  return { element, ...state, run, stop, paused }
}

/* ───────────── small pieces ───────────── */

const secs = (s: number) => `${s.toFixed(1)}s`
const px = (n: number) => `${n.toLocaleString()} px`
const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  return s < 90 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`
}
const VP_ICON = { phone: Smartphone, desktop: Monitor }

function measuredOf(measures: Record<string, JourneyMeasure>, key: string) {
  const j = measures[key]
  if (!j) return null
  const steps = stepMetrics(j)
  return { j, steps, t: totals(j, steps) }
}

/** The note said once: what these numbers are, and what they are not. */
function Honesty() {
  return (
    <p className="text-muted-foreground text-xs leading-snug">
      Measured by replaying each journey on the app as the repo has it, with no AI. Times use the Keystroke-Level Model (an expert who makes no mistakes and never searches): a lower bound, never how long people take. Target sizes are checked against WCAG 2.2 ({TARGET.min} px at least, {TARGET.comfortable} px comfortable).
    </p>
  )
}

function Progress({ runner }: { runner: Runner }) {
  if (!runner.busy) return null
  return (
    <p role="status" className="text-muted-foreground flex items-center gap-2 text-ui">
      <Loader2 className="size-3.5 animate-spin" />
      Measuring {runner.label} ({runner.done + 1} of {runner.of})
      <Button variant="ghost" size="sm" onClick={runner.stop}>
        <Square className="size-3" /> Stop
      </Button>
    </p>
  )
}

/* ───────────── the list on the Studies canvas ───────────── */

export function JourneyStudies({ project, runner, open }: { project: Project; runner: Runner; open: (flow: string) => void }) {
  const data = useJourneyStudies(project.manifest.id)
  const flows = project.flows
  const measureAll = () => void runner.run(flows.map((f) => ({ target: flowTarget(f), title: f.title })))
  const any = flows.some((f) => data.measures[subjectKey({ kind: "flow", flow: f.id }, "phone")])
  return (
    <section aria-label="Journey studies" className="bg-background rounded-xl border shadow-sm">
      <div data-tour="journeys-measured" className="flex flex-wrap items-center gap-2 border-b p-4">
        <h2 className="text-md flex items-center gap-2 font-semibold">
          <Gauge className="text-primary size-4" /> Journeys, measured
        </h2>
        <span className="bg-success/10 text-success rounded-full px-2 py-0.5 text-2xs font-semibold">No AI</span>
        <span className="ml-auto flex items-center gap-2">
          <Progress runner={runner} />
          <Button size="sm" variant={any ? "outline" : "default"} onClick={measureAll} disabled={runner.busy || !flows.length}>
            <MousePointerClick className="size-3.5" /> {any ? "Measure again" : "Measure journeys"}
          </Button>
        </span>
        <div className="basis-full">
          <Honesty />
        </div>
      </div>
      {!flows.length ? (
        <p className="text-muted-foreground p-4 text-ui">This project has no traced journeys yet. Trace them on Journeys, then measure them here.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-ui">
            <thead className="text-muted-foreground text-xs">
              <tr>
                <th className="px-4 py-2 font-medium">Journey</th>
                <th className="px-2 py-2 text-right font-medium">Presses</th>
                <th className="px-2 py-2 text-right font-medium">Typing</th>
                <th className="px-2 py-2 text-right font-medium">Scrolls</th>
                <th className="px-2 py-2 text-right font-medium" title="Pointer travel at a desktop's size">Pointer travel</th>
                <th className="px-2 py-2 text-right font-medium" title="Keystroke-Level Model: an expert with no errors">Expert time</th>
                <th className="px-2 py-2 text-right font-medium">Small targets</th>
                <th className="px-4 py-2 font-medium">Measured</th>
              </tr>
            </thead>
            <tbody>
              {flows.map((f) => {
                const phone = measuredOf(data.measures, subjectKey({ kind: "flow", flow: f.id }, "phone"))
                const desk = measuredOf(data.measures, subjectKey({ kind: "flow", flow: f.id }, "desktop"))
                const t = phone?.t
                const busy = runner.busy && runner.keys.some((k) => k.startsWith(`${f.id}@`))
                return (
                  <tr key={f.id} className="hover:bg-muted/40 cursor-pointer border-t" onClick={() => open(f.id)}>
                    <td className="px-4 py-2">
                      <button className="text-left font-medium hover:underline" onClick={(e) => (e.stopPropagation(), open(f.id))}>
                        {f.title}
                      </button>
                      <p className="text-muted-foreground line-clamp-1 text-xs">{f.goal}</p>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{t ? t.presses : "—"}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{t ? (t.typed ? `${t.typed} chars` : "none") : "—"}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{t ? t.scrolls : "—"}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{desk ? px(desk.t.travel) : "—"}</td>
                    <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">{t ? `${secs(t.seconds)}${!desk ? "" : secs(desk.t.seconds) === secs(t.seconds) ? " · same" : ` · ${secs(desk.t.seconds)}`}` : "—"}</td>
                    <td className={cn("px-2 py-2 text-right tabular-nums", t?.underMin ? "text-danger font-semibold" : "")}>{t ? t.underMin + t.underComfortable : "—"}</td>
                    <td className="text-muted-foreground px-4 py-2 text-xs whitespace-nowrap">
                      {busy ? (
                        <span className="text-info">Measuring…</span>
                      ) : phone?.j.broken ? (
                        <span className="text-danger">Stopped at a step</span>
                      ) : phone ? (
                        ago(phone.j.at)
                      ) : (
                        "Not yet"
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="text-muted-foreground px-4 pb-3 text-xs">Presses, typing, scrolls and small targets at a phone's size. Expert time: phone · desktop (each press counts the same in this model, so the two differ only when scrolling or typing does).</p>
        </div>
      )}
    </section>
  )
}

/* ───────────── one journey ───────────── */

type Note = { tone: "warn" | "info"; text: string }

/** What is worth a look, by rules over the numbers: never a verdict about people. */
function notesOf(flow: Flow, phone: ReturnType<typeof measuredOf>, desk: ReturnType<typeof measuredOf>, project: Project): Note[] {
  const out: Note[] = []
  const graph = screenGraph(project)
  for (const m of [phone, desk]) if (m?.j.broken) out.push({ tone: "warn", text: `At a ${m.j.viewport}'s size the replay stopped: ${m.j.broken.message} The numbers cover the steps before it.` })
  if (phone) {
    const tiny = phone.steps.filter((s) => s.small === "under-min")
    if (tiny.length) out.push({ tone: "warn", text: `${tiny.map((s) => `“${s.name}” (${s.size} px)`).join(", ")} ${tiny.length === 1 ? "is" : "are"} under ${TARGET.min} px, the WCAG 2.2 minimum target size.` })
    const small = phone.steps.filter((s) => s.small === "under-comfortable")
    if (small.length) out.push({ tone: "info", text: `${small.length} target${small.length === 1 ? " is" : "s are"} under ${TARGET.comfortable} px, the comfortable size for a finger: ${small.map((s) => `“${s.name}”`).join(", ")}.` })
    const hard = phone.steps.filter((s) => s.found && s.zone === "hard")
    if (hard.length) out.push({ tone: "info", text: `On a phone, ${hard.map((s) => `“${s.name}”`).join(", ")} ${hard.length === 1 ? "sits" : "sit"} where a thumb reaches least (the top of the screen).` })
    const menu = phone.steps.filter((s) => s.found && s.menu)
    if (menu.length) out.push({ tone: "info", text: `On a phone, ${menu.map((s) => `“${s.name}”`).join(", ")} ${menu.length === 1 ? "is" : "are"} behind a menu: one more press each, counted.` })
    const scrolled = phone.steps.filter((s) => s.scrolled)
    if (scrolled.length) out.push({ tone: "info", text: `On a phone, ${scrolled.map((s) => `“${s.name}”`).join(", ")} ${scrolled.length === 1 ? "is" : "are"} below the fold: a scroll first.` })
    if (phone.t.noBack.length) out.push({ tone: "warn", text: `No way back or out on: ${phone.t.noBack.map((s) => `“${s}”`).join(", ")}.` })
    const busy = phone.steps.filter((s) => s.choices >= 12)
    if (busy.length) out.push({ tone: "info", text: `Many controls compete on ${busy.map((s) => `“${s.on || s.to}” (${s.choices})`).join(", ")}: more choices, longer decisions (Hick's law).` })
    if (phone.t.typed) out.push({ tone: "info", text: `The journey types ${phone.t.typed} characters into ${phone.t.fields} field${phone.t.fields === 1 ? "" : "s"}.` })
  }
  if (desk && desk.t.mainMoves > 240) out.push({ tone: "info", text: `At a desktop's size the main action moves up to ${px(desk.t.mainMoves)} between one step and the next: the pointer has to find it again.` })
  const fewest = fewestSteps(graph, flow)
  if (fewest && fewest.fewest < fewest.own) out.push({ tone: "info", text: `A shorter route already exists in the traced screens: ${fewest.fewest} screen change${fewest.fewest === 1 ? "" : "s"} instead of ${fewest.own} (${fewest.route.join(" → ")}).` })
  return out
}

export function JourneyStudy({ project, flowId, runner, close }: { project: Project; flowId: string; runner: Runner; close: () => void }) {
  const flow = project.flows.find((f) => f.id === flowId)
  const data = useJourneyStudies(project.manifest.id, flowId)
  const [vp, setVp] = useState<StudyViewport["id"]>("phone")
  if (!flow) {
    return (
      <div className="space-y-3">
        <Back close={close} />
        <p className="text-muted-foreground text-ui">This journey is no longer traced.</p>
      </div>
    )
  }
  const phone = measuredOf(data.measures, subjectKey({ kind: "flow", flow: flow.id }, "phone"))
  const desk = measuredOf(data.measures, subjectKey({ kind: "flow", flow: flow.id }, "desktop"))
  const shown = vp === "phone" ? phone : desk
  const measure = () => void runner.run([{ target: flowTarget(flow), title: flow.title }])
  const busy = runner.busy && runner.keys.some((k) => k.startsWith(`${flow.id}@`))
  return (
    <div className="space-y-5">
      <Back close={close} />
      <header className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{flow.title}</h1>
          <p className="text-muted-foreground text-ui">Goal: {flow.goal}</p>
        </div>
        <Button size="sm" variant={phone ? "outline" : "default"} onClick={measure} disabled={runner.busy}>
          {phone ? <RotateCcw className="size-3.5" /> : <MousePointerClick className="size-3.5" />} {phone ? "Measure again" : "Measure this journey"}
        </Button>
      </header>
      <Progress runner={runner} />
      <Honesty />
      {!phone && !desk ? (
        <p className="text-muted-foreground rounded-xl border p-4 text-ui">{busy ? "Measuring…" : "Not measured yet. Measuring replays the journey on the app twice, at a phone's and a desktop's size: about a minute, no AI."}</p>
      ) : (
        <>
          <Summary phone={phone?.t} desk={desk?.t} />
          <Notes notes={notesOf(flow, phone, desk, project)} />
          <Shared project={project} flow={flow} />
          <section aria-label="Pointer path" className="bg-background space-y-3 rounded-xl border p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-md font-semibold">The pointer's path</h2>
              <ToggleGroup type="single" size="sm" value={vp} onValueChange={(v) => v && setVp(v as StudyViewport["id"])} aria-label="Size" className="ml-auto">
                {STUDY_VIEWPORTS.map((v) => {
                  const Icon = VP_ICON[v.id]
                  return (
                    <ToggleGroupItem key={v.id} value={v.id} className="gap-1.5 px-2 text-xs">
                      <Icon className="size-3.5" /> {v.label}
                    </ToggleGroupItem>
                  )
                })}
              </ToggleGroup>
            </div>
            {shown ? <Path m={shown} phone={vp === "phone"} /> : <p className="text-muted-foreground text-ui">Not measured at this size.</p>}
          </section>
          {shown && <StepsTable steps={shown.steps} phone={vp === "phone"} />}
        </>
      )}
      <Alternatives project={project} flow={flow} data={data} runner={runner} phone={phone} desk={desk} />
    </div>
  )
}

function Back({ close }: { close: () => void }) {
  return (
    <Button variant="ghost" size="sm" onClick={close} className="-ml-2">
      <ArrowLeft className="size-4" /> Studies
    </Button>
  )
}

function Tile({ label, phone, desk, hint, bad }: { label: string; phone?: string; desk?: string; hint?: string; bad?: boolean }) {
  return (
    <div className="bg-background rounded-xl border p-3 shadow-sm" title={hint}>
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className={cn("mt-1 flex items-baseline gap-3 text-lg font-semibold tabular-nums", bad && "text-danger")}>
        <span className="flex items-center gap-1">
          <Smartphone className="text-muted-foreground size-3.5" />
          {phone ?? "—"}
        </span>
        {desk !== undefined && (
          <span className="flex items-center gap-1">
            <Monitor className="text-muted-foreground size-3.5" />
            {desk}
          </span>
        )}
      </p>
    </div>
  )
}

function Summary({ phone, desk }: { phone?: JourneyTotals; desk?: JourneyTotals }) {
  const v = <T,>(t: JourneyTotals | undefined, f: (t: JourneyTotals) => T) => (t ? String(f(t)) : undefined)
  return (
    <section aria-label="Summary" className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Tile label="Presses" phone={v(phone, (t) => t.presses)} desk={v(desk, (t) => t.presses)} />
      <Tile label="Typing" phone={v(phone, (t) => `${t.typed} ch`)} desk={v(desk, (t) => `${t.typed} ch`)} hint="Characters typed into the fields the journey fills" />
      <Tile label="Scrolls" phone={v(phone, (t) => t.scrolls)} desk={v(desk, (t) => t.scrolls)} hint="Presses whose control was outside the screen first" />
      <Tile label="Expert time" phone={v(phone, (t) => secs(t.seconds))} desk={v(desk, (t) => secs(t.seconds))} hint={`Keystroke-Level Model: decide ${KLM.M}s, point ${KLM.P}s, click ${KLM.BB}s, a key ${KLM.K}s, hand to keyboard ${KLM.H}s, scroll ${KLM.S}s`} />
      <Tile label="Pointer travel" phone={undefined} desk={v(desk, (t) => px(t.travel))} hint="How far the mouse moves over the whole journey, at a desktop's size" />
      <Tile label="Hardest target" phone={v(phone, (t) => t.maxFitts.toFixed(1))} desk={v(desk, (t) => t.maxFitts.toFixed(1))} hint="Fitts's index of difficulty, log2(distance / size + 1), of the hardest press: higher is harder" />
      <Tile label="Small targets" phone={v(phone, (t) => `${t.underMin} · ${t.underComfortable}`)} desk={v(desk, (t) => `${t.underMin} · ${t.underComfortable}`)} bad={!!phone?.underMin || !!desk?.underMin} hint={`Under ${TARGET.min} px · under ${TARGET.comfortable} px`} />
      <Tile label="Most choices" phone={v(phone, (t) => t.maxChoices)} desk={v(desk, (t) => t.maxChoices)} hint="The most controls on one screen of the journey (Hick's law: more choices, longer decisions)" />
    </section>
  )
}

function Notes({ notes }: { notes: Note[] }) {
  if (!notes.length) return <p className="text-muted-foreground text-ui">Nothing stands out in the numbers.</p>
  return (
    <section aria-label="Worth a look" className="bg-background rounded-xl border p-4 shadow-sm">
      <h2 className="text-md font-semibold">Worth a look</h2>
      <p className="text-muted-foreground text-xs">Rules over the measurements above: places to look, not problems people had.</p>
      <ul className="mt-2 space-y-1.5">
        {notes.map((n, i) => (
          <li key={i} className="flex gap-2 text-ui leading-snug">
            <AlertTriangle className={cn("mt-0.5 size-3.5 shrink-0", n.tone === "warn" ? "text-warning" : "text-muted-foreground")} />
            <span>{n.text}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Shared({ project, flow }: { project: Project; flow: Flow }) {
  const graph = useMemo(() => screenGraph(project), [project])
  const starts = sharedStarts(project.flows, flow.id)
  const screens = sharedScreens(graph, flow)
  const titleOf = (id: string) => project.flows.find((f) => f.id === id)?.title ?? id
  if (!starts.length && !screens.length) return null
  return (
    <section aria-label="Shared with other journeys" className="bg-background rounded-xl border p-4 text-ui shadow-sm">
      <h2 className="text-md font-semibold">Shared with other journeys</h2>
      <ul className="mt-2 space-y-1">
        {starts.map((s) => (
          <li key={s.flow}>
            Starts like “{s.title}”: the same {s.presses.length} press{s.presses.length === 1 ? "" : "es"} ({s.presses.map((p) => `“${p.replace(/^(tab|see|maybe):/, "")}”`).join(" → ")}).
          </li>
        ))}
        {screens.map((s) => (
          <li key={s.screen}>
            “{s.screen}” is on {s.flows.map(titleOf).map((t) => `“${t}”`).join(", ")} too.
          </li>
        ))}
      </ul>
    </section>
  )
}

function Path({ m, phone }: { m: NonNullable<ReturnType<typeof measuredOf>>; phone: boolean }) {
  const vp = m.j.presses[0]?.from.viewport ?? { w: phone ? 390 : 1280, h: phone ? 844 : 800 }
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,260px)_1fr]">
      <figure className="space-y-1">
        <PointerTrail steps={m.steps} viewport={vp} phone={phone} label={`Every ${phone ? "tap" : "click"} of the journey, in order`} className={phone ? "max-w-[260px]" : ""} />
        <figcaption className="text-muted-foreground text-xs leading-snug">
          Every {phone ? "tap" : "click"}, in order{phone ? ", over the thumb's reach (green easy, amber a stretch, red hard; one hand, the right thumb)" : ", from the middle of the screen"}. Red dots are under {TARGET.min} px.
        </figcaption>
      </figure>
      <ol className="flex snap-x gap-3 overflow-x-auto pb-2">
        {m.steps.map((s, i) => {
          const p = m.j.presses[i]
          const prev = i > 0 && m.steps[i - 1].found ? m.steps[i - 1].click : undefined
          return (
            <li key={i} className={cn("shrink-0 snap-start space-y-1", phone ? "w-40" : "w-72")}>
              <StepWireframe screen={p.from} step={s} prev={phone ? undefined : prev} />
              <p className="text-xs leading-snug">
                <span className="font-semibold">
                  {s.n}. {s.name}
                </span>
                <span className="text-muted-foreground"> on {s.on ? `“${s.on}”` : "the screen"}</span>
              </p>
              <p className="text-muted-foreground text-2xs leading-snug tabular-nums">
                {!s.found ? (
                  <span className="text-danger">Not there to press</span>
                ) : (
                  <>
                    {s.size} px{phone ? ` · thumb: ${s.zone}` : ` · moved ${px(s.travel)} · ID ${s.fitts.toFixed(1)}`}
                    {s.scrolled ? " · scroll" : ""}
                    {s.fields ? ` · ${s.fields} field${s.fields === 1 ? "" : "s"}` : ""} · {secs(s.seconds)}
                  </>
                )}
              </p>
            </li>
          )
        })}
        {m.j.final && (
          <li className={cn("shrink-0 snap-start space-y-1", phone ? "w-40" : "w-72")}>
            <svg role="img" aria-label="Where the journey ends" viewBox={`0 0 ${m.j.final.viewport.w} ${m.j.final.viewport.h}`} className="bg-card block h-auto w-full rounded-md border">
              {m.j.final.blocks.map((b, i) => (
                <rect key={i} x={b.x} y={b.y + (b.kind === "image" ? 0 : b.h * 0.2)} width={Math.max(4, b.w)} height={Math.max(3, b.kind === "image" ? b.h : b.h * 0.6)} rx={4} className={b.kind === "heading" ? "fill-foreground/30" : b.kind === "image" ? "fill-muted" : "fill-foreground/12"} />
              ))}
            </svg>
            <p className="text-xs font-semibold">Ends on {m.j.final.heading ? `“${m.j.final.heading}”` : "this screen"}</p>
          </li>
        )}
      </ol>
    </div>
  )
}

function StepsTable({ steps, phone }: { steps: StepMetric[]; phone: boolean }) {
  return (
    <section aria-label="Each press" className="bg-background overflow-x-auto rounded-xl border shadow-sm">
      <table className="w-full text-left text-ui">
        <thead className="text-muted-foreground text-xs">
          <tr>
            <th className="px-4 py-2 font-medium">Press</th>
            <th className="px-2 py-2 text-right font-medium">Target</th>
            <th className="px-2 py-2 text-right font-medium">{phone ? "Thumb" : "Travel · ID"}</th>
            <th className="px-2 py-2 text-right font-medium">Choices</th>
            <th className="px-2 py-2 text-right font-medium">Words</th>
            <th className="px-2 py-2 text-right font-medium">Typing</th>
            <th className="px-2 py-2 text-right font-medium">Way back</th>
            <th className="px-4 py-2 text-right font-medium">Expert time</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((s) => (
            <tr key={s.n} className="border-t">
              <td className="px-4 py-1.5">
                <span className="font-medium">
                  {s.n}. {s.name}
                </span>
                <span className="text-muted-foreground text-xs"> → {s.to}</span>
              </td>
              <td className={cn("px-2 py-1.5 text-right tabular-nums whitespace-nowrap", s.small === "under-min" && "text-danger font-semibold", s.small === "under-comfortable" && "text-warning")}>{s.found ? `${s.size} px` : "—"}</td>
              <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{!s.found ? "—" : phone ? s.zone : `${px(s.travel)} · ${s.fitts.toFixed(1)}`}{s.scrolled ? " · scroll" : ""}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{s.choices}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{s.words}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{s.typed ? `${s.typed} ch` : s.fields ? `${s.fields} pick` : "—"}</td>
              <td className="px-2 py-1.5 text-right">{s.back ? <Check className="text-success ml-auto size-3.5" aria-label="yes" /> : <X className="text-muted-foreground ml-auto size-3.5" aria-label="no" />}</td>
              <td className="px-4 py-1.5 text-right tabular-nums">{secs(s.seconds)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/* ───────────── alternatives (AI) ───────────── */

function briefOf(project: Project, flow: Flow, phone: ReturnType<typeof measuredOf>, desk: ReturnType<typeof measuredOf>, count: number, ask: string): AltBrief {
  const comps = [...new Set(flow.screens.map((s) => s.component).filter((c): c is string => !!c))]
  const files = comps.map((c) => ({ component: c, file: project.scan.components.find((x) => x.name === c)?.file ?? "" })).filter((f) => f.file)
  const base = phone ?? desk
  return { flow, files, contract: base ? contractOf(base.j) : { asks: [] }, phone: phone ? { totals: phone.t, steps: phone.steps } : undefined, desktop: desk ? { totals: desk.t } : undefined, count, ask: ask.trim() || undefined }
}

function Alternatives({ project, flow, data, runner, phone, desk }: { project: Project; flow: Flow; data: ReturnType<typeof useJourneyStudies>; runner: Runner; phone: ReturnType<typeof measuredOf>; desk: ReturnType<typeof measuredOf> }) {
  const [ask, setAsk] = useState("")
  const [count, setCount] = useState("3")
  const [error, setError] = useState("")
  const [trying, setTrying] = useState<AltFile | null>(null)
  const id = project.manifest.id
  const alts = data.alternatives.filter((a) => a.flow === flow.id)
  const contract = (phone ?? desk) ? contractOf((phone ?? desk)!.j) : null
  const running = data.job?.state === "running"
  const propose = async () => {
    setError("")
    try {
      await journeysApi.makeAlternatives(id, briefOf(project, flow, phone, desk, Number(count), ask))
      void data.reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const run = runner.run
  const measureAlt = useCallback((a: AltFile, auto = false) => void run([{ target: altTarget(a.flow, a.id, a.drive), title: a.title }], { auto }), [run])
  // a new (or rewritten) alternative is measured as soon as it lands: once each, while nothing else is measured, and not
  // after someone pressed Stop
  const tried = useRef(new Set<string>())
  const paused = runner.paused
  useEffect(() => {
    if (runner.busy || running || paused()) return
    const stale = (a: AltFile) => {
      const m = data.measures[subjectKey({ kind: "alt", flow: a.flow, alt: a.id }, "phone")]
      return !m || m.at < a.made
    }
    const next = alts.find((a) => !a.problems.length && stale(a) && !tried.current.has(`${a.id}@${a.made}`))
    if (!next) return
    tried.current.add(`${next.id}@${next.made}`)
    measureAlt(next, true)
  }, [alts, data.measures, runner.busy, running, measureAlt, paused])
  const remove = async (a: AltFile) => {
    if (!(await confirmDialog({ title: `Delete “${a.title}”?`, description: `${a.file} and its .json are deleted.`, action: "Delete", destructive: true }))) return
    await journeysApi.deleteAlternative(id, a.flow, a.id)
    void data.reload()
  }
  return (
    <section aria-label="Alternative journeys" className="bg-background rounded-xl border shadow-sm">
      <div className="space-y-2 border-b p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-md flex items-center gap-2 font-semibold">
            <Sparkles className="text-primary size-4" /> Other ways to reach the goal
          </h2>
          <span className="bg-info/10 text-info rounded-full px-2 py-0.5 text-2xs font-semibold">Made by AI · checked without it</span>
        </div>
        <p className="text-muted-foreground text-xs leading-snug">
          Claude Code on this machine proposes alternatives as clickable prototypes, built from the app's own components and theme. It may read the repo and write only in <code className="font-mono">src/projects/{id}/alternatives/{flow.id}/</code>. A prototype is a mock-up: it is not wired to the app's data or logic, and its code runs in Fettle's preview the way the app's own code does, so read the file before you build on it. Fettle measures each one as soon as it lands, exactly like the journey, and checks, with no AI, that it starts where the journey starts, asks for the same things and ends in the same place.
        </p>
        {contract && (
          <p className="text-ui">
            <span className="text-muted-foreground">Must keep: </span>
            {contract.asks.length ? contract.asks.map((a) => `“${a}”`).join(", ") : "no fields or choices were found"}
            {contract.ends ? `; ends on “${contract.ends}”` : ""}
            {contract.starts ? `; starts on “${contract.starts.heading}”` : ""}.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Input value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="What to try (optional): fewer steps, one page, choices first…" className="h-8 max-w-md flex-1 text-ui" aria-label="What to try" />
          <ToggleGroup type="single" size="sm" value={count} onValueChange={(v) => v && setCount(v)} aria-label="How many">
            {["1", "2", "3"].map((n) => (
              <ToggleGroupItem key={n} value={n} className="px-2 text-xs tabular-nums">
                {n}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button size="sm" onClick={propose} disabled={running || !contract || data.claude === false} title={!contract ? "Measure the journey first: alternatives are compared with it" : data.claude === false ? "Needs Claude Code on this machine" : undefined}>
            {running ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />} {running ? "Claude is writing them…" : "Propose alternatives"}
          </Button>
        </div>
        {data.claude === false && <p className="text-muted-foreground text-xs">Claude Code was not found on this machine: alternatives cannot be made here. Everything else on this page works without it.</p>}
        {!contract && <p className="text-muted-foreground text-xs">Measure the journey first: each alternative is compared with it.</p>}
        {error && <p className="text-danger text-xs">{error}</p>}
        {data.job?.state === "error" && <p className="text-danger text-xs">The last request did not work: {data.job.error}</p>}
      </div>
      {alts.length ? (
        <ul className="divide-y">
          {alts.map((a) => (
            <AltRow key={a.id} a={a} data={data} contract={contract} phone={phone} desk={desk} runner={runner} measure={() => measureAlt(a)} remove={() => void remove(a)} tryIt={() => setTrying(a)} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground p-4 text-ui">{running ? "Claude is reading the journey's screens and writing prototypes. This takes a few minutes." : "No alternatives yet."}</p>
      )}
      {trying && <TryIt project={project} a={trying} close={() => setTrying(null)} />}
    </section>
  )
}

function Delta({ label, a, b, unit = "", lowerBetter = true, fmt = (n: number) => String(n) }: { label: string; a?: number; b?: number; unit?: string; lowerBetter?: boolean; fmt?: (n: number) => string }) {
  if (a === undefined || b === undefined) return null
  const d = Math.round((b - a) * 10) / 10
  const good = lowerBetter ? d < 0 : d > 0
  return (
    <span className="whitespace-nowrap">
      <span className="text-muted-foreground">{label} </span>
      <span className="tabular-nums">
        {fmt(a)}
        {unit} → {fmt(b)}
        {unit}
      </span>
      {d !== 0 && <span className={cn("ml-1 text-xs font-semibold tabular-nums", good ? "text-success" : "text-danger")}>({d > 0 ? "+" : ""}{fmt(d)})</span>}
    </span>
  )
}

function AltRow({ a, data, contract, phone, desk, runner, measure, remove, tryIt }: { a: AltFile; data: ReturnType<typeof useJourneyStudies>; contract: ReturnType<typeof contractOf> | null; phone: ReturnType<typeof measuredOf>; desk: ReturnType<typeof measuredOf>; runner: Runner; measure: () => void; remove: () => void; tryIt: () => void }) {
  const ap = measuredOf(data.measures, subjectKey({ kind: "alt", flow: a.flow, alt: a.id }, "phone"))
  const ad = measuredOf(data.measures, subjectKey({ kind: "alt", flow: a.flow, alt: a.id }, "desktop"))
  const cover = contract && ap ? coverage(contract, ap.j) : null
  const busy = runner.busy && runner.keys.some((k) => k.startsWith(`alt:${a.flow}/${a.id}@`))
  // it opened when its first control was there to press (or it asks for no presses and nothing broke)
  const opens = ap ? (ap.j.presses.length ? !!ap.j.presses[0].from.target : !ap.j.broken) : null
  const incomplete = !!(ap?.j.broken || ad?.j.broken || phone?.j.broken || desk?.j.broken)
  const allPressed = ap ? !ap.j.broken : null
  return (
    <li className="space-y-2 p-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {a.title} <span className="bg-muted text-muted-foreground ml-1 rounded px-1.5 py-0.5 text-2xs font-semibold uppercase">Proposal</span>
          </p>
          {a.idea && <p className="text-muted-foreground text-ui">{a.idea}</p>}
        </div>
        <span className="flex gap-1">
          <Button size="sm" variant="outline" onClick={tryIt} disabled={!!a.problems.length}>
            Try it
          </Button>
          <Button size="sm" variant="ghost" onClick={measure} disabled={runner.busy || !!a.problems.length} title="Measure it again">
            <RotateCcw className="size-3.5" />
          </Button>
          <Button size="sm" variant="ghost" onClick={remove} aria-label={`Delete ${a.title}`}>
            <Trash2 className="size-3.5" />
          </Button>
        </span>
      </div>
      {a.problems.length > 0 && (
        <ul className="text-danger text-xs">
          {a.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {busy && (
        <p className="text-info flex items-center gap-1.5 text-xs">
          <Loader2 className="size-3 animate-spin" /> Measuring…
        </p>
      )}
      {ap && (
        <>
          <ul className="flex flex-wrap gap-1.5 text-xs" aria-label="Checks, no AI">
            <Chip ok={opens} label="Opens" />
            {cover && cover.starts !== null && <Chip ok={cover.starts} label={cover.starts ? `Starts on “${contract?.starts?.heading}”` : `Starts elsewhere: presses don't compare`} />}
            <Chip ok={allPressed} label={allPressed ? `All ${ap.t.presses} presses found` : `Stopped: ${ap.j.broken?.message ?? ""}`} />
            {cover?.asks.map((c) => <Chip key={c.item} ok={c.met} label={`Asks for “${c.item}”`} />)}
            {cover && cover.ends !== null && <Chip ok={cover.ends} label={`Ends on “${contract?.ends}”`} />}
          </ul>
          {incomplete && <p className="text-warning text-xs">A replay stopped part-way (the journey's or this one's), so these differences cover only the steps before it.</p>}
          <p className={cn("flex flex-wrap gap-x-4 gap-y-1 text-ui", (cover?.starts === false || incomplete) && "opacity-60")} title={cover?.starts === false ? "It starts on another screen than the journey, so these differences are not like for like" : undefined}>
            <Delta label="Presses" a={phone?.t.presses} b={ap.t.presses} />
            <Delta label="Typing" a={phone?.t.typed} b={ap.t.typed} unit=" ch" />
            <Delta label="Scrolls" a={phone?.t.scrolls} b={ap.t.scrolls} />
            <Delta label="Expert time (phone)" a={phone?.t.seconds} b={ap.t.seconds} fmt={(n) => `${n.toFixed(1)}s`} />
            <Delta label="Pointer travel (desktop)" a={desk?.t.travel} b={ad?.t.travel} fmt={(n) => n.toLocaleString()} unit=" px" />
            <Delta label="Small targets" a={phone ? phone.t.underMin + phone.t.underComfortable : undefined} b={ap.t.underMin + ap.t.underComfortable} />
            <Delta label="Most choices" a={phone?.t.maxChoices} b={ap.t.maxChoices} />
          </p>
          <details className="text-ui">
            <summary className="text-muted-foreground cursor-pointer text-xs">Its pointer path</summary>
            <div className="mt-2">
              <Path m={ap} phone />
            </div>
          </details>
        </>
      )}
    </li>
  )
}

function Chip({ ok, label }: { ok: boolean | null; label: string }) {
  return (
    <li className={cn("flex items-center gap-1 rounded-full border px-2 py-0.5", ok === true ? "border-success/40 text-success" : ok === false ? "border-danger/40 text-danger" : "text-muted-foreground")}>
      {ok === true ? <Check className="size-3" /> : ok === false ? <X className="size-3" /> : null}
      {label}
    </li>
  )
}

/** The prototype, live: click through it as a person would. */
function TryIt({ project, a, close }: { project: Project; a: AltFile; close: () => void }) {
  const theme = project.manifest.themes[0]
  const [vp, setVp] = useState<StudyViewport["id"]>("phone")
  const size = STUDY_VIEWPORTS.find((v) => v.id === vp)!
  const scale = vp === "phone" ? 0.8 : 0.6
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-[min(96vw,820px)]">
        <DialogHeader>
          <DialogTitle>{a.title}</DialogTitle>
          <DialogDescription>A proposal made by AI: a clickable mock-up built from the app's components. It is not wired to the app's data or logic.</DialogDescription>
        </DialogHeader>
        <ToggleGroup type="single" size="sm" value={vp} onValueChange={(v) => v && setVp(v as StudyViewport["id"])} aria-label="Size" className="justify-start">
          {STUDY_VIEWPORTS.map((v) => (
            <ToggleGroupItem key={v.id} value={v.id} className="px-2 text-xs">
              {v.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="mx-auto overflow-hidden rounded-lg border" style={{ width: size.w * scale, height: size.h * scale }}>
          <iframe key={vp} title={`Prototype: ${a.title}`} src={`/preview.html?p=${project.manifest.id}&alt=${encodeURIComponent(`${a.flow}/${a.id}`)}&theme=${theme.id}&fixed=1&drive=${encodeURIComponent("[]")}`} className="origin-top-left border-0" style={{ width: size.w, height: size.h, transform: `scale(${scale})` }} />
        </div>
        <p className="text-muted-foreground text-xs">Its presses, as Fettle measures them: {a.drive.map((d) => `“${d}”`).join(" → ")}</p>
      </DialogContent>
    </Dialog>
  )
}
