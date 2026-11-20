/**
 * Play on the Journeys canvas: one live copy of the app that moves along the picked flow, pressed step by step by
 * play.ts. The view follows it; each step says what was pressed and what changed; a step that breaks stops it, red.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Pause, Play, RotateCcw, StepForward } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Flow, Via } from "../flows/flows"
import { planFlow, runStep, type PlayFrame, type Snapshot, type StepResult } from "./play"
import type { FromPlay, ToPlay } from "@/preview/play"
import type { ProjectTheme, Viewport } from "../../model/types"
import type { Box } from "../map/map-layout"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Badge } from "@/components/ui/badge"

/** Pause between steps, by speed. */
const PAUSE: Record<string, number> = { "0.5": 2400, "1": 1100, "2": 350 }

type Opened = { ok: boolean; wanted?: string; error?: string }

/** The frame Play presses: an iframe of the app in play mode, spoken to with play-* messages. */
function useFrame(project: Project, theme: ProjectTheme, fixes: string) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [src, setSrc] = useState<string | null>(null)
  const waiting = useRef<{ open?: (o: Opened) => void; answers: Map<number, (a: FromPlay) => void>; seq: number }>({ answers: new Map(), seq: 0 })
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || !e.data?.__preview) return
      const d = e.data as { type: string } & Record<string, unknown>
      const w = waiting.current
      if (d.type === "driven") (w.open?.({ ok: !!d.ok, wanted: d.wanted as string | undefined }), (w.open = undefined))
      else if (d.type === "error") (w.open?.({ ok: false, error: String(d.message) }), (w.open = undefined))
      else if (d.type === "play-answer") {
        const a = d as unknown as FromPlay
        w.answers.get(a.id)?.(a)
        w.answers.delete(a.id)
      }
    }
    window.addEventListener("message", onMsg)
    return () => window.removeEventListener("message", onMsg)
  }, [])
  const ask = useCallback((m: Omit<ToPlay, "id">, ms = 25000) => {
    const w = waiting.current
    const id = ++w.seq
    ref.current?.contentWindow?.postMessage({ ...m, id }, location.origin)
    return new Promise<FromPlay>((resolve, reject) => {
      w.answers.set(id, resolve)
      setTimeout(() => w.answers.has(id) && (w.answers.delete(id), reject(new Error("The app stopped answering."))), ms)
    })
  }, [])
  const frame: PlayFrame = useMemo(
    () => ({
      open: async (base, drive) => {
        const opened = new Promise<Opened>((resolve) => {
          waiting.current.open = resolve
          setTimeout(() => waiting.current.open === resolve && resolve({ ok: false, error: "The app did not start within 40 seconds." }), 40000)
        })
        setSrc(`/preview.html?p=${project.manifest.id}&id=${encodeURIComponent(base)}&theme=${theme.id}&fixed=1&play=1&n=${Date.now()}&drive=${encodeURIComponent(JSON.stringify(drive))}${fixes ? `&fixes=${fixes}` : ""}`)
        const o = await opened
        // the app settles after its last press before the screen counts as the start
        const snapshot = o.ok ? (await ask({ type: "play-snapshot" })).snapshot : ({ url: "", dialog: false, alert: false, toast: false, sig: "" } as Snapshot)
        return { ...o, snapshot }
      },
      press: async (step) => {
        const a = await ask({ type: "play-press", step } as Omit<ToPlay, "id">)
        return { found: !!a.found, control: a.control, error: a.error, asked: a.asked, after: a.snapshot }
      },
      confirm: async () => {
        const a = await ask({ type: "play-confirm" })
        return { found: !!a.found, control: a.control, error: a.error, after: a.snapshot }
      },
    }),
    [project.manifest.id, theme.id, fixes, ask],
  )
  return { ref, src, frame }
}

export type PlayStatus = "idle" | "playing" | "paused" | "broken" | "done"
export type Player = ReturnType<typeof usePlayer>

/**
 * Plays a flow on the canvas. `follow` is told the step being played, to move the view there. The results of the last
 * play of each flow stay (by flow id) for the panel and the checks.
 */
export function usePlayer(project: Project, flow: Flow | null, theme: ProjectTheme, fixes: string, follow: (step: number) => void, lineOf: (via: Via) => number | undefined) {
  const { ref, src, frame } = useFrame(project, theme, fixes)
  const [status, setStatus] = useState<PlayStatus>("idle")
  const [at, setAt] = useState(0)
  const [speed, setSpeed] = useState("1")
  const [results, setResults] = useState<Record<string, StepResult[]>>({})
  const run = useRef({ token: 0, last: null as Snapshot | null, busy: false })
  const plan = useMemo(() => (flow ? planFlow(flow) : []), [flow])
  const mine = flow ? (results[flow.id] ?? []) : []

  const stepOnce = useCallback(
    async (i: number, token: number): Promise<"ok" | "broken" | "done" | "stopped"> => {
      if (!flow || i >= plan.length) return "done"
      follow(i)
      setAt(i)
      run.current.busy = true
      let r: StepResult
      try {
        r = await runStep(plan[i], frame, i === 0 ? null : run.current.last, { lineOf })
      } catch (e) {
        r = { index: i, title: plan[i].screen.title, ok: false, presses: [], broken: { why: "error", message: (e as Error).message } }
      }
      run.current.busy = false
      if (token !== run.current.token) return "stopped"
      run.current.last = r.snapshot ?? run.current.last
      setResults((m) => ({ ...m, [flow.id]: [...(m[flow.id] ?? []).slice(0, i), r] }))
      if (!r.ok) return "broken"
      return i + 1 >= plan.length ? "done" : "ok"
    },
    [flow, plan, frame, follow, lineOf],
  )

  const loop = useCallback(
    async (from: number, once: boolean) => {
      const token = ++run.current.token
      setStatus(once ? "paused" : "playing")
      for (let i = from; ; i++) {
        const r = await stepOnce(i, token)
        if (r === "stopped") return
        if (r === "broken" || r === "done") return setStatus(r)
        setAt(i + 1)
        if (once) return setStatus("paused")
        await new Promise((ok) => setTimeout(ok, PAUSE[speed]))
        if (token !== run.current.token) return
      }
    },
    [stepOnce, speed],
  )
  const next = mine.length && mine[mine.length - 1].ok ? mine.length : 0
  const restart = useCallback(() => {
    if (!flow) return
    run.current.token++
    run.current.last = null
    setResults((m) => ({ ...m, [flow.id]: [] }))
    setAt(0)
    void loop(0, false)
  }, [flow, loop])
  const controls = {
    play: () => (status === "idle" || status === "done" || status === "broken" ? restart() : void loop(next, false)),
    pause: () => (run.current.token++, setStatus("paused")),
    step: () => !run.current.busy && void loop(status === "done" || status === "broken" || status === "idle" ? 0 : next, true),
    restart,
    stop: () => (run.current.token++, setStatus("idle")),
  }
  // a fix made on the canvas reloads every copy of the app, this one too: what was playing starts again on the fix
  const restartRef = useRef(restart)
  restartRef.current = restart
  const activeRef = useRef(false)
  activeRef.current = status === "playing"
  useEffect(() => {
    const hot = import.meta.hot
    const on = (d: { project: string }) => d.project === project.manifest.id && activeRef.current && setTimeout(() => restartRef.current(), 1200)
    hot?.on("canvas:workspace", on)
    return () => hot?.off("canvas:workspace", on)
  }, [project.manifest.id])
  // another flow picked: what was playing stops
  useEffect(() => {
    run.current.token++
    setStatus("idle")
    setAt(0)
  }, [flow?.id])
  return { ref, src, status, at, speed, setSpeed, results, mine, controls, active: status !== "idle" && !!src }
}

/** The moving copy of the app, over the step being played. */
export function PlayerFrame({ player, box, vp, title }: { player: Player; box?: Box; vp: Viewport; title: string }) {
  if (!player.src || !box || player.status === "idle") return null
  const r = player.mine[player.at]
  const broken = r && !r.ok
  return (
    <div className="pointer-events-none absolute z-[5] transition-[left,top] duration-700 ease-out" style={{ left: box.x, top: box.y, width: vp.w, height: vp.h }}>
      <div className={cn("relative size-full overflow-hidden rounded-[inherit] bg-background outline-4 outline-offset-4", broken ? "outline-danger" : "outline-info")}>
        <iframe ref={player.ref} src={player.src} title={`Playing: ${title}`} className="block size-full border-0" />
      </div>
    </div>
  )
}

/** Play, pause, step, restart and speed. */
export function PlayControls({ player, compact }: { player: Player; compact?: boolean }) {
  const { status, controls, speed, setSpeed } = player
  const playing = status === "playing"
  return (
    <div className="flex flex-wrap items-center gap-1">
      {playing ? (
        <Button size="compact" variant="secondary" onClick={controls.pause}>
          <Pause /> Pause
        </Button>
      ) : (
        <Button size="compact" onClick={controls.play}>
          <Play /> {status === "paused" ? "Go on" : "Play"}
        </Button>
      )}
      <Button size="compact" variant="outline" onClick={controls.step} disabled={playing} title="Press one step, then wait">
        <StepForward /> Step
      </Button>
      <Button size="compact" variant="outline" onClick={controls.restart} title="Start again from the first step">
        <RotateCcw /> Restart
      </Button>
      {!compact && (
        <ToggleGroup type="single" size="sm" value={speed} onValueChange={(v) => v && setSpeed(v)} aria-label="Speed">
          {["0.5", "1", "2"].map((v) => (
            <ToggleGroupItem key={v} value={v} className="px-2 text-xs tabular-nums">
              {v}×
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
    </div>
  )
}

/** One step's line in the flow's panel: what was pressed, and what it did, or why it broke. */
export function StepLine({ flow, i, result, current }: { flow: Flow; i: number; result?: StepResult; current: boolean }) {
  const s = flow.screens[i]
  return (
    <li className={cn("rounded-md px-2 py-1.5 text-ui leading-snug", current && "bg-accent", result && !result.ok && "bg-danger/10")}>
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground w-4 shrink-0 tabular-nums">{i + 1}</span>
        <span className="min-w-0 flex-1 font-medium">{s.title}</span>
        {result && (result.ok ? <Badge variant="success">Played</Badge> : <Badge variant="danger">Stopped here</Badge>)}
      </div>
      {i > 0 && <p className="text-muted-foreground ml-6 text-xs">{s.action ?? "Next"}</p>}
      {result?.presses.map((p, j) => (
        <p key={j} className="ml-6 text-xs">
          Pressed <span className="font-medium">“{p.step.replace(/^tab:/, "")}”</span> · <span className="text-muted-foreground">{p.asked ? `Asked “${p.asked}”, said yes · ` : ""}{p.change.detail}{p.confirmed && !p.asked ? ", confirmed" : ""}</span>
        </p>
      ))}
      {result?.broken && (
        <div className="text-danger ml-6 mt-1 text-xs">
          <p>{result.broken.message}</p>
          {result.broken.code && <p className="mt-0.5 font-mono break-all">{result.broken.code}</p>}
        </div>
      )}
    </li>
  )
}
