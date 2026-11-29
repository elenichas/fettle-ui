/**
 * The guided tour: a card that walks through the canvases, opening each one and lighting up the control it is about,
 * and the ? button that starts it (in every toolbar). It is optional: it never starts by itself. A first visit only
 * offers it, once, next to the ? button; from there it can be taken, resumed or started over at any time.
 *
 * What a stop points at is tagged in the chrome with data-tour (steps.ts lists the tags). The light follows it while
 * the canvas moves: it is measured on every frame the tour is open. When the tour ends, the canvas it was started
 * from opens again, with what was selected there.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { CircleHelp, Play, RotateCcw, Sparkles, X } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { parsePath, projectPath } from "../shell/routes"
import { setUrlParams, urlParam } from "../shell/url-state"
import { useOnboarding } from "../shell/onboarding-status"
import { placeCard, tourSteps, type Box } from "./steps"
import { canResume, tour, useTour } from "./tour-store"

const stepsOf = (project: Project) => tourSteps({ hasFlows: project.flows.length > 0 })

/** The first element with one of these tags that is on screen. */
function findTarget(tags: string[] | undefined): HTMLElement | null {
  for (const tag of tags ?? [])
    for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${tag}"]`)) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth) return el
    }
  return null
}

const PAD = 6
/** The target's box with a little room around it, kept inside the window. */
function boxOf(el: HTMLElement): Box {
  const r = el.getBoundingClientRect()
  const x = Math.max(4, r.left - PAD)
  const y = Math.max(4, r.top - PAD)
  return { x, y, w: Math.min(innerWidth - 4, r.right + PAD) - x, h: Math.min(innerHeight - 4, r.bottom + PAD) - y }
}
const same = (a: Box | null, b: Box | null) => a === b || (!!a && !!b && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5)

/** Where the open stop's target is, measured on every frame (the canvas pans, the sidebar slides, a canvas mounts). */
function useTargetBox(tags: string[] | undefined, on: boolean) {
  const [box, setBox] = useState<Box | null>(null)
  useEffect(() => {
    if (!on) return setBox(null)
    let frame = 0
    const tick = () => {
      const el = findTarget(tags)
      const next = el ? boxOf(el) : null
      setBox((b) => (same(b, next) ? b : next))
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [tags, on])
  return box
}

/** The tour itself, over every canvas of the open project. */
export function Tour({ project }: { project: Project }) {
  const state = useTour()
  const steps = useMemo(() => stepsOf(project), [project])
  const navigate = useNavigate()
  const id = project.manifest.id
  // the address as it is now (not the router's copy, which does not see setUrlParams)
  const here = () => `${window.location.pathname}${window.location.search}`
  // where the tour was started from: it goes back there when it ends
  const returnTo = useRef<string | null>(null)
  const lastFocus = useRef<HTMLElement | null>(null)

  // a link with ?tour=1 starts it from the beginning (to send to someone new)
  useEffect(() => {
    if (urlParam("tour") === null) return
    setUrlParams({ tour: null })
    tour.start()
  }, [])

  const index = Math.min(state.step, steps.length - 1)
  const step = state.active ? steps[index] : undefined

  useEffect(() => {
    if (!state.active) return
    returnTo.current ??= here()
    lastFocus.current ??= document.activeElement as HTMLElement | null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.active])

  // each stop opens its canvas (replacing the address: the tour's stops are not steps for Back)
  useEffect(() => {
    if (!step?.canvas) return
    if (parsePath(window.location.pathname, window.location.search).canvas !== step.canvas) navigate(projectPath(id, step.canvas), { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step?.id])

  const end = (finished: boolean) => {
    if (finished) tour.finish()
    else tour.stop()
    const back = returnTo.current
    returnTo.current = null
    if (back && back !== here()) navigate(back, { replace: true })
    const focus = lastFocus.current
    lastFocus.current = null
    requestAnimationFrame(() => focus?.isConnected && focus.focus())
  }
  const next = () => (index >= steps.length - 1 ? end(true) : tour.go(index + 1))
  const back = () => index > 0 && tour.go(index - 1)

  return (
    <AnimatePresence>
      {step && <TourOverlay key="tour" step={step} index={index} total={steps.length} onNext={next} onBack={back} onClose={() => end(false)} />}
    </AnimatePresence>
  )
}

function TourOverlay({ step, index, total, onNext, onBack, onClose }: {
  step: ReturnType<typeof stepsOf>[number]
  index: number
  total: number
  onNext: () => void
  onBack: () => void
  onClose: () => void
}) {
  const target = useTargetBox(step.target, true)
  const card = useRef<HTMLDivElement>(null)
  const nextButton = useRef<HTMLButtonElement>(null)
  const reduce = useReducedMotion()
  const [size, setSize] = useState({ w: 340, h: 200 })
  const [view, setView] = useState({ w: innerWidth, h: innerHeight })
  useEffect(() => {
    const on = () => setView({ w: innerWidth, h: innerHeight })
    addEventListener("resize", on)
    return () => removeEventListener("resize", on)
  }, [])
  // the card's own size, to place it: it changes with each stop's text
  useLayoutEffect(() => {
    const el = card.current
    if (!el) return
    const measure = () => setSize((s) => (s.w === el.offsetWidth && s.h === el.offsetHeight ? s : { w: el.offsetWidth, h: el.offsetHeight }))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // each stop's Next takes the focus, so Enter goes on and a screen reader reads the new card
  useEffect(() => nextButton.current?.focus({ preventScroll: true }), [step.id])

  // Escape closes, the arrows step through; Tab stays in the card
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), onClose())
      else if (e.key === "ArrowRight") (e.preventDefault(), onNext())
      else if (e.key === "ArrowLeft") (e.preventDefault(), onBack())
      else if (e.key === "Tab" && card.current) {
        const all = [...card.current.querySelectorAll<HTMLElement>("button, a[href]")].filter((b) => !b.hasAttribute("disabled"))
        if (!all.length) return
        const at = all.indexOf(document.activeElement as HTMLElement)
        const to = e.shiftKey ? (at <= 0 ? all.length - 1 : at - 1) : at === all.length - 1 ? 0 : at + 1
        e.preventDefault()
        all[to].focus()
      }
    }
    addEventListener("keydown", on, true)
    return () => removeEventListener("keydown", on, true)
  }, [onClose, onNext, onBack])

  const pos = placeCard(target, size, view)
  const spring = reduce ? { duration: 0 } : { type: "spring" as const, stiffness: 420, damping: 38 }
  const hole = target ?? { x: view.w / 2, y: view.h / 2, w: 0, h: 0 }
  const last = index === total - 1

  return (
    <motion.div className="fixed inset-0 z-60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.15 }}>
      {/* the canvas behind does not take the pointer while the tour is open */}
      <div className="absolute inset-0" aria-hidden="true" />
      {/* the light: a hole in the dimmed canvas around what the stop is about (a point in the middle when nothing) */}
      <motion.div
        aria-hidden="true"
        className={cn("pointer-events-none absolute rounded-lg tour-light", target && "ring-ring ring-2")}
        initial={false}
        animate={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }}
        transition={spring}
      />
      <motion.div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className="bg-popover text-popover-foreground absolute top-0 left-0 w-85 max-w-viewport rounded-xl border p-4 shadow-xl"
        initial={false}
        animate={{ x: pos.x, y: pos.y }}
        transition={spring}
      >
        <div className="mb-1 flex items-center gap-2">
          <span className="text-muted-foreground flex-1 text-xs tabular-nums" aria-live="polite">
            {index + 1} of {total}
          </span>
          <Button variant="quiet" size="icon-xs" aria-label="Close the tour" tooltip="Close the tour (Esc). Resume it from the ? button." onClick={onClose}>
            <X className="size-4" />
          </Button>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step.id} initial={{ opacity: 0, y: reduce ? 0 : 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.12 }}>
            <h2 id="tour-title" className="text-base font-semibold">{step.title}</h2>
            <p id="tour-body" className="text-muted-foreground mt-1 text-sm leading-snug">{step.body}</p>
            {step.ai && (
              <p className="bg-muted mt-2 flex gap-1.5 rounded-md px-2 py-1.5 text-xs leading-snug">
                <Sparkles className="text-primary mt-px size-3.5 shrink-0" aria-hidden="true" />
                {step.ai}
              </p>
            )}
            {step.guide && (
              <p className="text-muted-foreground mt-2 text-xs">
                More in the user guide: <code className="font-mono">docs/user-guide/{step.guide}</code>
              </p>
            )}
          </motion.div>
        </AnimatePresence>
        <div className="mt-3 flex items-center gap-2">
          {/* how far along: one dot per stop */}
          <span className="flex flex-1 flex-wrap gap-1" aria-hidden="true">
            {Array.from({ length: total }, (_, i) => (
              <span key={i} className={i === index ? "bg-primary size-1.5 rounded-full" : "bg-muted-foreground/30 size-1.5 rounded-full"} />
            ))}
          </span>
          {index > 0 && (
            <Button variant="ghost" size="sm" onClick={onBack}>
              Back
            </Button>
          )}
          <Button ref={nextButton} size="sm" onClick={onNext}>
            {index === 0 ? "Start" : last ? "Done" : "Next"}
          </Button>
        </div>
      </motion.div>
    </motion.div>
  )
}

/**
 * The ? button at the start of every toolbar: take the tour, resume it where it stopped, or start it over. On a first
 * visit it offers the tour once, beside it; turning that down is remembered, and the button stays.
 */
export function TourButton({ project }: { project: Project }) {
  const state = useTour()
  const total = useMemo(() => stepsOf(project).length, [project])
  const onboarding = useOnboarding(project.config.id)
  const offer = !state.offered && !state.active && onboarding?.state !== "running"
  const resume = canResume(state)
  // the menu gives the focus back to the button when it closes: not when it started the tour, whose card has it
  const starting = useRef(false)
  const start = (from?: number) => ((starting.current = true), tour.start(from))
  return (
    <Popover open={offer} onOpenChange={(open) => !open && tour.decline()}>
      <PopoverAnchor asChild>
        <span className="inline-flex">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="quiet" size="icon-sm" aria-label="Tour and help" tooltip="Tour of the canvases" data-tour="tour-button">
                <CircleHelp />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-60" onCloseAutoFocus={(e) => starting.current && (e.preventDefault(), (starting.current = false))}>
              <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">A short tour of the canvases</DropdownMenuLabel>
              {resume ? (
                <>
                  <DropdownMenuItem onSelect={() => start(Math.min(state.step, total - 1))}>
                    <Play />
                    <span>
                      <span className="block font-medium">Resume the tour</span>
                      <span className="text-muted-foreground block text-xs">From stop {Math.min(state.step, total - 1) + 1} of {total}</span>
                    </span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => start()}>
                    <RotateCcw /> Start over
                  </DropdownMenuItem>
                </>
              ) : (
                <DropdownMenuItem onSelect={() => start()}>
                  {state.finished ? <RotateCcw /> : <Play />} {state.finished ? "Take the tour again" : "Take the tour"}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      </PopoverAnchor>
      <PopoverContent align="start" className="w-72" onOpenAutoFocus={(e) => e.preventDefault()} onCloseAutoFocus={(e) => e.preventDefault()}>
        <p className="text-sm font-semibold">New here?</p>
        <p className="text-muted-foreground mt-1 text-sm leading-snug">A one-minute tour shows each canvas and what it is for. It is here under ? whenever you want it.</p>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => tour.decline()}>
            Not now
          </Button>
          <Button size="sm" onClick={() => tour.start()}>
            Take the tour
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
