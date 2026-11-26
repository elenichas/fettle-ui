/**
 * Play on the Journeys canvas: one live copy of the app that moves along the picked flow, pressed step by step by
 * play.ts. The view follows it; each step says what was pressed and what changed; a step that breaks stops it, red.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { Maximize2, Pause, Play, RotateCcw, StepForward, X } from "lucide-react"
import type { Project } from "@/projects"
import { motion } from "motion/react"
import { cn } from "@/lib/utils"
import type { Flow, Via } from "../flows/flows"
import { planFlow, runStep, type PlayFrame, type Snapshot, type StepResult } from "./play"
import type { FromPlay, ToPlay } from "@/preview/play"
import type { ProjectTheme, Viewport } from "../../model/types"
import type { Box } from "../map/map-layout"
import { DWELL_MS, TRIP_MS } from "./travel"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"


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
 * Move the view from one step to the next (`from` null: to the first step), along the journey's arrow, and resolve
 * once there. `ok` false: the step is blocked, and the trip stops on its arrow.
 */
export type Travel = (from: number | null, to: number, ok: boolean, ms: number) => Promise<void>

/**
 * Plays a flow on the canvas. Each step: press its controls on the screen the user is on (the live copy waits there),
 * then travel along its arrow to the next screen, then stay a moment. The results of the last play of each flow stay
 * (by flow id) for the panel and the checks.
 */
export function usePlayer(project: Project, flow: Flow | null, theme: ProjectTheme, fixes: string, travel: Travel, lineOf: (via: Via) => number | undefined) {
  const { ref, src, frame } = useFrame(project, theme, fixes)
  const [status, setStatus] = useState<PlayStatus>("idle")
  const [at, setAt] = useState(0)
  /** The step whose screen the live copy is over (it moves once Play has travelled there). */
  const [pos, setPos] = useState(0)
  // whether Play is travelling: only the live copy shows it (it lifts off), so it is kept out of the canvas's state
  const moving = useMemo(() => {
    let on = false
    const ls = new Set<() => void>()
    return { get: () => on, set: (v: boolean) => ((on = v), ls.forEach((l) => l())), subscribe: (l: () => void) => (ls.add(l), () => void ls.delete(l)) }
  }, [])
  const [speed, setSpeed] = useState("1")
  const [results, setResults] = useState<Record<string, StepResult[]>>({})
  /** Each time Play or Step sets off (the canvas docks the card then). */
  const [runs, setRuns] = useState(0)
  // `token` changes on any stop (a pause too); `epoch` only when what was played is thrown away (restart, another flow)
  const run = useRef({ token: 0, epoch: 0, last: null as Snapshot | null, busy: false })
  const plan = useMemo(() => (flow ? planFlow(flow) : []), [flow])
  const mine = flow ? (results[flow.id] ?? []) : []
  const speedRef = useRef(speed)
  speedRef.current = speed

  const go = useCallback(
    async (from: number | null, to: number, ok: boolean) => {
      moving.set(true)
      try {
        await travel(from, to, ok, TRIP_MS[speedRef.current])
      } finally {
        moving.set(false)
      }
    },
    [travel, moving],
  )

  const stepOnce = useCallback(
    async (i: number, token: number): Promise<"ok" | "broken" | "done" | "stopped"> => {
      if (!flow || i >= plan.length) return "done"
      const epoch = run.current.epoch
      setAt(i)
      run.current.busy = true
      try {
        if (i === 0) {
          setPos(0)
          await go(null, 0, true)
          if (token !== run.current.token) return "stopped"
        }
        let r: StepResult
        try {
          r = await runStep(plan[i], frame, i === 0 ? null : run.current.last, { lineOf })
        } catch (e) {
          r = { index: i, title: plan[i].screen.title, ok: false, presses: [], broken: { why: "error", message: (e as Error).message } }
        }
        if (epoch !== run.current.epoch) return "stopped"
        // pressed on the screen the user is on; now along the arrow to where it leads (or up to where it is blocked)
        if (i > 0) await go(i - 1, i, r.ok)
        if (epoch !== run.current.epoch) return "stopped"
        if (r.ok) setPos(i)
        run.current.last = r.snapshot ?? run.current.last
        setResults((m) => ({ ...m, [flow.id]: [...(m[flow.id] ?? []).slice(0, i), r] }))
        if (token !== run.current.token) return "stopped"
        if (!r.ok) return "broken"
        return i + 1 >= plan.length ? "done" : "ok"
      } finally {
        run.current.busy = false
      }
    },
    [flow, plan, frame, go, lineOf],
  )

  const loop = useCallback(
    async (from: number, once: boolean) => {
      const token = ++run.current.token
      setRuns((n) => n + 1)
      setStatus(once ? "paused" : "playing")
      for (let i = from; ; i++) {
        const r = await stepOnce(i, token)
        if (r === "stopped") return
        if (r === "broken" || r === "done") return setStatus(r)
        setAt(i + 1)
        if (once) return setStatus("paused")
        await new Promise((ok) => setTimeout(ok, DWELL_MS[speedRef.current]))
        if (token !== run.current.token) return
      }
    },
    [stepOnce],
  )
  const next = mine.length && mine[mine.length - 1].ok ? mine.length : 0
  const restart = useCallback(() => {
    if (!flow) return
    run.current.token++
    run.current.epoch++
    run.current.last = null
    setResults((m) => ({ ...m, [flow.id]: [] }))
    setAt(0)
    setPos(0)
    void loop(0, false)
  }, [flow, loop])
  const controls = {
    play: () => (status === "idle" || status === "done" || status === "broken" ? restart() : void loop(next, false)),
    pause: () => (run.current.token++, setStatus("paused")),
    step: () => !run.current.busy && void (status === "done" || status === "broken" || status === "idle" ? (run.current.epoch++, setPos(0), loop(0, true)) : loop(next, true)),
    restart,
    stop: () => (run.current.token++, run.current.epoch++, setStatus("idle")),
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
    run.current.epoch++
    setStatus("idle")
    setAt(0)
    setPos(0)
  }, [flow?.id])
  return { ref, src, status, at, pos, moving, speed, setSpeed, results, mine, controls, runs, active: status !== "idle" && !!src }
}

/**
 * Where Play is: a ring round the screen the user is on. It fades while Play travels (the arrow and the dot show the
 * way) and comes back on the next screen. The screens themselves never change: the live copy Play presses on runs
 * unseen behind the ring (it has to run, to prove each press), so what the canvas shows is only the journey.
 */
export function PlayerFrame({ player, box, vp, title }: { player: Player; box?: Box; vp: Viewport; title: string }) {
  const moving = useSyncExternalStore(player.moving.subscribe, player.moving.get)
  if (!player.src || !box || player.status === "idle") return null
  const broken = player.status === "broken"
  return (
    <div className="pointer-events-none absolute z-[5]" style={{ left: box.x, top: box.y, width: vp.w, height: vp.h }}>
      {/* kept where a screen is (a hidden or far-off frame can be slowed down by the browser), but never seen */}
      <iframe ref={player.ref} src={player.src} title={`Playing: ${title}`} tabIndex={-1} aria-hidden className="absolute inset-0 block size-full border-0 opacity-0" />
      <div
        className={cn(
          "absolute -inset-2 rounded-xl border-4 transition-opacity ease-out",
          broken ? "border-danger shadow-[0_0_0_8px_color-mix(in_oklab,var(--danger)_20%,transparent)]" : "border-info shadow-[0_0_0_8px_color-mix(in_oklab,var(--info)_20%,transparent)]",
          moving ? "opacity-0 duration-150" : "opacity-100 duration-300",
        )}
        aria-hidden
      />
    </div>
  )
}

/** Play, pause, step, restart and speed. */
export function PlayControls({ player }: { player: Player }) {
  const { status, controls, speed, setSpeed } = player
  const playing = status === "playing"
  return (
    <div className="flex flex-wrap items-center gap-1">
      {playing ? (
        <Button size="compact" variant="secondary" onClick={controls.pause}>
          <Pause /> Pause
        </Button>
      ) : (
        <Button size="compact" onClick={controls.play} title="Press through the steps on a live copy of the app, the view following each screen. It stops where a step breaks. No AI.">
          <Play /> {status === "paused" ? "Go on" : "Play"}
        </Button>
      )}
      <Button size="icon-sm" variant="quiet" onClick={controls.step} disabled={playing} aria-label="Step" tooltip="Press one step, then wait">
        <StepForward />
      </Button>
      <Button size="icon-sm" variant="quiet" onClick={controls.restart} aria-label="Restart" tooltip="Start again from the first step">
        <RotateCcw />
      </Button>
      <ToggleGroup type="single" size="sm" value={speed} onValueChange={(v) => v && setSpeed(v)} aria-label="Speed" className="ml-auto">
        {["0.5", "1", "2"].map((v) => (
          <ToggleGroupItem key={v} value={v} className="px-1.5 text-xs tabular-nums">
            {v}×
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}


/**
 * The journey card, folded into a bar at the top of the canvas while Play runs: the screens Play travels through stay
 * in sight. It says where Play is, shows each step as it is proved (green), blocked (red) or still to come, and keeps
 * the controls. The card comes back on Expand, or once Play stops.
 */
export function PlayBar({ player, preparing, flow, index, colour, onExpand, onStop }: { player: Player; preparing?: boolean; flow: Flow; index: number; colour: string; onExpand: () => void; onStop: () => void }) {
  const { status, at, mine } = player
  const n = flow.screens.length
  const blocked = mine.find((r) => !r.ok)
  const line = preparing
    ? "Getting the journey's screens ready…"
    : status === "broken" && blocked
      ? `Blocked at step ${blocked.index + 1} of ${n}, ${flow.screens[blocked.index]?.title ?? ""}`
      : status === "done"
        ? `Played end to end, ${n} steps`
        : `${status === "paused" ? "Paused at step" : "Step"} ${Math.min(at, n - 1) + 1} of ${n}, ${flow.screens[Math.min(at, n - 1)]?.title ?? ""}`
  return (
    <motion.section
      initial={{ y: -12, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: -12, opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="bg-background/95 flex w-[min(760px,calc(100vw-32px))] flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border px-2.5 py-2 shadow-lg backdrop-blur"
      aria-label={`Playing journey ${index}, ${flow.title}`}
    >
      <span className="bg-card text-foreground grid size-6 shrink-0 place-items-center rounded-full border-2 text-xs font-bold tabular-nums" style={{ borderColor: colour }} aria-hidden>
        {index}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-ui leading-tight font-semibold">{flow.title}</p>
        <p className={cn("truncate text-xs leading-tight", status === "broken" ? "text-danger font-medium" : status === "done" ? "text-success font-medium" : "text-muted-foreground")} aria-live="polite">
          {line}
        </p>
      </div>
      <ol className="flex w-24 shrink-0 gap-0.5 max-sm:order-last max-sm:w-full" aria-label="Steps">
        {flow.screens.map((s, i) => {
          const r = mine[i]
          const state = r ? (r.ok ? "proved" : "blocked") : i === at && status === "playing" ? "playing" : "to come"
          return (
            <li
              key={s.id}
              title={`${i + 1}. ${s.title}: ${state}`}
              className={cn("h-1.5 flex-1 rounded-full", state === "proved" ? "bg-success" : state === "blocked" ? "bg-danger" : state === "playing" ? "bg-info animate-pulse" : "bg-muted")}
            >
              <span className="sr-only">{`${i + 1}. ${s.title}: ${state}`}</span>
            </li>
          )
        })}
      </ol>
      <div className="flex shrink-0 items-center gap-1">
        <PlayControls player={player} />
        <span className="bg-border mx-0.5 h-5 w-px" aria-hidden />
        <Button size="icon-sm" variant="quiet" onClick={onExpand} aria-label="Show the journey card" tooltip="Show the journey card">
          <Maximize2 />
        </Button>
        <Button size="icon-sm" variant="quiet" onClick={onStop} aria-label="Stop playing" tooltip="Stop playing">
          <X />
        </Button>
      </div>
    </motion.section>
  )
}
