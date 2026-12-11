/**
 * Journey studies: numbers about a journey, from measuring it on the live app (src/preview/measure-journey.ts) and
 * from the traced flows. No AI and no guessing about people: each number is a measurement (clicks, typing, scrolls,
 * pointer travel, target sizes, choices, words) or a named, published model with its assumptions said (the
 * Keystroke-Level Model's time for an expert with no errors, Fitts's index of difficulty, a thumb-reach map).
 *
 * Pure: it takes what the frame measured and gives numbers. The canvas measures (journey-measurer.ts) and shows them.
 */
import type { Flow } from "../flows/flows"
import type { ScreenGraph } from "../map/map"
import { planFlow } from "../journeys/play"

export type Rect = { x: number; y: number; w: number; h: number }
export type MeasuredControl = { name: string; rect: Rect; kind: "button" | "link" | "tab" | "choice" | "field"; back: boolean }
export type MeasuredBlock = Rect & { kind: "heading" | "text" | "image" }
/** A screen just before the journey presses its next control. Rects are in the viewport as it stands then. */
export type ScreenMeasure = {
  viewport: { w: number; h: number }
  scrollY: number
  pageH: number
  heading?: string
  dialog: boolean
  /** The controls on screen (in the viewport), and how many more there are below or above it. */
  controls: MeasuredControl[]
  offscreen: number
  blocks: MeasuredBlock[]
  /** Words in the viewport, and on the whole screen. */
  words: number
  wordsAll: number
  /** A control that goes back or closes. */
  back: boolean
  /** What the screen asks for: its fields and its groups of choices, by their labels. */
  asks: string[]
  /** Of those, the groups of choices (not plain fields). Missing in measures taken before it was kept. */
  groups?: string[]
  /** Its headings and labels, to recognise it by. */
  labels: string[]
  /** The control the journey presses next, before it is pressed. */
  target?: {
    name: string
    rect: Rect
    filled: boolean
    kind: MeasuredControl["kind"]
    fill: Array<{ label: string; chars: number; kind: "type" | "choose" }>
    /** It was behind a closed menu (a phone's navigation), opened first: one more press. */
    viaMenu?: boolean
  }
}

export type StudyViewport = { id: "phone" | "desktop"; label: string; w: number; h: number }
export const STUDY_VIEWPORTS: StudyViewport[] = [
  { id: "phone", label: "Phone", w: 390, h: 844 },
  { id: "desktop", label: "Desktop", w: 1280, h: 800 },
]

/** One press of the journey: the screen it was pressed on, and whether the control was there. */
export type MeasuredPress = { step: string; /** the journey's screen this press leads to */ to: string; from: ScreenMeasure; found: boolean }
export type Subject = { kind: "flow"; flow: string } | { kind: "alt"; flow: string; alt: string }
export type JourneyMeasure = {
  subject: Subject
  viewport: StudyViewport["id"]
  at: string
  presses: MeasuredPress[]
  /** The screen the journey ends on. */
  final?: ScreenMeasure
  /** Where it could not go on: a control that was not there, or an app that would not start. */
  broken?: { step?: string; message: string }
}

export const subjectKey = (s: Subject, vp: StudyViewport["id"]) => `${s.kind === "flow" ? s.flow : `alt:${s.flow}/${s.alt}`}@${vp}`

/* ───────────── the models ───────────── */

/**
 * The Keystroke-Level Model (Card, Moran and Newell, 1980): seconds for each thing an expert does, with no errors and
 * no searching. K a keystroke (an average typist), P pointing at a target, BB a click (press and release), H moving
 * a hand between mouse and keyboard, M a moment to decide. S, a scroll to bring the control into view, is not in the
 * original model: it is counted as one pointing movement.
 */
export const KLM = { K: 0.28, P: 1.1, BB: 0.2, H: 0.4, M: 1.35, S: 1.1 }
/** WCAG 2.2 target size: 24 px at least (2.5.8, AA); 44 px is the enhanced level (2.5.5) and the platforms' advice. */
export const TARGET = { min: 24, comfortable: 44 }

/** Fitts's index of difficulty (Shannon form): log2(D / W + 1), D the distance moved, W the target's smaller side. */
export const fittsId = (distance: number, width: number) => Math.log2(distance / Math.max(1, width) + 1)

/**
 * Where a tap is on a phone held in one hand (the right thumb): easy near the bottom middle, a stretch higher up or
 * at the edges, hard at the top. A simplification of Steven Hoober's thumb-zone observations (2013).
 */
export type Zone = "easy" | "stretch" | "hard"
export function thumbZone(p: { x: number; y: number }, vp: { w: number; h: number }): Zone {
  const x = p.x / vp.w
  const y = p.y / vp.h
  if (y < 0.25 || (y < 0.4 && (x < 0.2 || x > 0.85))) return "hard"
  if (y < 0.5 || x < 0.1 || x > 0.92) return "stretch"
  return "easy"
}

const ADVANCE = /^(continue|next|save|confirm|done|book|pay|finish|submit|reserve|send|find|search|create|add|sign ?in|log ?in|get started|start|apply|update)\b/i

export type StepMetric = {
  n: number
  step: string
  name: string
  to: string
  /** The screen it was pressed on: its heading. */
  on: string
  found: boolean
  /** Where the click lands, after any scroll that brings the control into view. */
  click: { x: number; y: number }
  /** The control was outside the viewport: a scroll first. */
  scrolled: boolean
  /** Pointer travel from the last click, in px (the first from the middle of the screen). */
  travel: number
  fitts: number
  /** The target's smaller side, and whether it is under the WCAG minimum or under the comfortable size. */
  size: number
  small: "under-min" | "under-comfortable" | null
  zone: Zone
  /** Controls on screen to choose between (Hick's law: more choices, longer decisions). */
  choices: number
  words: number
  /** Fields the press makes the journey fill first, and the characters typed into them. */
  fields: number
  typed: number
  /** A main action: a filled button, or one that moves the journey on (Continue, Save, Book…). */
  advance: boolean
  /** The control was behind a closed menu, opened first: one more press. */
  menu: boolean
  /** KLM seconds for this press (deciding, pointing, clicking, scrolling, filling, opening a menu first). */
  seconds: number
  back: boolean
}

/** Per press: where it lands, how far the pointer moves, how hard the target is, and the KLM seconds. */
export function stepMetrics(j: JourneyMeasure): StepMetric[] {
  const desktop = j.viewport === "desktop"
  let last: { x: number; y: number } | null = null
  return j.presses.map((p, i) => {
    const vp = p.from.viewport
    const t = p.from.target
    const r = t?.rect
    const inView = !!r && r.y + r.h > 0 && r.y < vp.h && r.x + r.w > 0 && r.x < vp.w
    // a control outside the viewport is scrolled to the middle of the screen before it is pressed (as drive.ts does)
    const click = r ? { x: Math.round(Math.min(vp.w, Math.max(0, r.x + r.w / 2))), y: Math.round(inView ? r.y + r.h / 2 : vp.h / 2) } : { x: vp.w / 2, y: vp.h / 2 }
    const from = last ?? { x: vp.w / 2, y: vp.h / 2 }
    const travel = r ? Math.round(Math.hypot(click.x - from.x, click.y - from.y)) : 0
    const size = r ? Math.min(r.w, r.h) : 0
    const fill = t?.fill ?? []
    const typed = fill.reduce((n, f) => n + f.chars, 0)
    const typedFields = fill.filter((f) => f.kind === "type").length
    // each field: decide, point at it, click it; typing: a hand to the keyboard (a desktop), then the keys
    const fillSeconds = fill.length * (KLM.M + KLM.P + KLM.BB) + (desktop ? typedFields * KLM.H : 0) + typed * KLM.K
    const menu = !!t?.viaMenu
    const seconds = r ? KLM.M + KLM.P + KLM.BB + (inView ? 0 : KLM.S) + fillSeconds + (menu ? KLM.M + KLM.P + KLM.BB : 0) : 0
    if (r) last = click
    return {
      n: i + 1,
      step: p.step,
      name: t?.name ?? p.step.replace(/^(tab|maybe):/, ""),
      to: p.to,
      on: p.from.heading ?? "",
      found: p.found && !!r,
      click,
      scrolled: !!r && !inView,
      travel,
      fitts: r ? Math.round(fittsId(travel, size) * 100) / 100 : 0,
      size,
      small: !r ? null : size < TARGET.min ? "under-min" : size < TARGET.comfortable ? "under-comfortable" : null,
      zone: thumbZone(click, vp),
      choices: p.from.controls.length,
      words: p.from.words,
      fields: fill.length,
      typed,
      menu,
      advance: !!t && (t.filled || ADVANCE.test(t.name)),
      seconds: Math.round(seconds * 100) / 100,
      back: p.from.back,
    }
  })
}

export type JourneyTotals = {
  presses: number
  fields: number
  typed: number
  scrolls: number
  /** Pointer travel in px, over the whole journey. */
  travel: number
  /** KLM seconds: an expert with no errors. A lower bound, never how long people take. */
  seconds: number
  maxFitts: number
  underMin: number
  underComfortable: number
  maxChoices: number
  avgChoices: number
  /** Words in the viewport, over all the screens pressed on. */
  words: number
  /** Screens after the first with nothing that goes back or closes (their headings, or the step pressed on them). */
  noBack: string[]
  zones: Record<Zone, number>
  /** How far the main action moves between steps that follow each other, at most (px). */
  mainMoves: number
  broken: boolean
}

export function totals(j: JourneyMeasure, steps = stepMetrics(j)): JourneyTotals {
  const pressed = steps.filter((s) => s.found)
  const zones: Record<Zone, number> = { easy: 0, stretch: 0, hard: 0 }
  for (const s of pressed) zones[s.zone]++
  let mainMoves = 0
  const adv = pressed.filter((s) => s.advance)
  for (let i = 1; i < adv.length; i++) if (adv[i].n === adv[i - 1].n + 1) mainMoves = Math.max(mainMoves, Math.round(Math.hypot(adv[i].click.x - adv[i - 1].click.x, adv[i].click.y - adv[i - 1].click.y)))
  const sum = (f: (s: StepMetric) => number) => pressed.reduce((n, s) => n + f(s), 0)
  return {
    presses: pressed.length + pressed.filter((s) => s.menu).length,
    fields: sum((s) => s.fields),
    typed: sum((s) => s.typed),
    scrolls: pressed.filter((s) => s.scrolled).length,
    travel: sum((s) => s.travel),
    seconds: Math.round(sum((s) => s.seconds) * 10) / 10,
    maxFitts: Math.max(0, ...pressed.map((s) => s.fitts)),
    underMin: pressed.filter((s) => s.small === "under-min").length,
    underComfortable: pressed.filter((s) => s.small === "under-comfortable").length,
    maxChoices: Math.max(0, ...pressed.map((s) => s.choices)),
    avgChoices: pressed.length ? Math.round((sum((s) => s.choices) / pressed.length) * 10) / 10 : 0,
    words: sum((s) => s.words),
    noBack: [...new Set(pressed.slice(1).filter((s) => !s.back).map((s) => s.on || `the screen before step ${s.n}`))],
    zones,
    mainMoves,
    broken: !!j.broken,
  }
}

/* ───────────── from the traced flows ───────────── */

/** A flow's presses from its start, in order (a step that starts again from its own preview repeats its presses). */
export function pressesOf(flow: Flow): string[] {
  return planFlow(flow).flatMap((p) => p.presses)
}

/** The presses this journey begins with that another journey begins with too: a shared start. */
export function sharedStarts(flows: Flow[], id: string): Array<{ flow: string; title: string; presses: string[] }> {
  const me = flows.find((f) => f.id === id)
  if (!me) return []
  const mine = pressesOf(me)
  return flows
    .filter((f) => f.id !== id && f.screens[0]?.base === me.screens[0]?.base)
    .map((f) => {
      const theirs = pressesOf(f)
      let i = 0
      while (i < mine.length && i < theirs.length && mine[i] === theirs[i]) i++
      return { flow: f.id, title: f.title, presses: mine.slice(0, i) }
    })
    .filter((s) => s.presses.length > 0)
}

/** The journey's screens that other journeys pass through as well (one screen of the Map). */
export function sharedScreens(graph: ScreenGraph, flow: Flow): Array<{ screen: string; flows: string[] }> {
  return flow.screens
    .map((s) => {
      const node = graph.nodes.find((n) => n.id === graph.byScreen[`${flow.id}/${s.id}`])
      return { screen: s.title, flows: [...new Set((node?.at ?? []).map((a) => a.flow).filter((f) => f !== flow.id))] }
    })
    .filter((s) => s.flows.length > 0)
}

/**
 * The fewest steps from the journey's first screen to its last, over every traced transition (any journey's): a
 * shorter route the app already has. Steps are screen changes; `own` is this journey's.
 */
export function fewestSteps(graph: ScreenGraph, flow: Flow): { own: number; fewest: number; route: string[] } | null {
  const first = flow.screens[0]
  const lastScreen = flow.screens[flow.screens.length - 1]
  if (!first || !lastScreen) return null
  const start = graph.byScreen[`${flow.id}/${first.id}`]
  const end = graph.byScreen[`${flow.id}/${lastScreen.id}`]
  if (!start || !end) return null
  const prev = new Map<string, string | null>([[start, null]])
  const queue = [start]
  while (queue.length) {
    const at = queue.shift()!
    if (at === end) break
    for (const e of graph.edges) if (e.from === at && !prev.has(e.to)) (prev.set(e.to, at), queue.push(e.to))
  }
  if (!prev.has(end)) return null
  const route: string[] = []
  for (let n: string | null = end; n; n = prev.get(n) ?? null) route.unshift(n)
  const title = (id: string) => graph.nodes.find((n) => n.id === id)?.title ?? id
  // the journey's own screen changes: consecutive screens that are different screens of the Map
  const own = flow.screens.map((s) => graph.byScreen[`${flow.id}/${s.id}`]).filter((n, i, all) => i === 0 || n !== all[i - 1]).length - 1
  return { own, fewest: route.length - 1, route: route.map(title) }
}

/* ───────────── what a journey must keep (for alternatives) ───────────── */

/**
 * What the journey asks of the person and where it ends: what any other way to reach the same goal must still ask
 * for. Read from the measured screens: fields and groups of choices by their labels, and the last screen's heading.
 */
/**
 * What an alternative must keep: what the journey asks for (field and choice-group labels), where it ends, and
 * where it starts (its first screen with a heading, reached after `within` presses), so presses compare like with like.
 */
export type Contract = { asks: string[]; ends?: string; starts?: { heading: string; within: number } }

const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()
/** A word matches the same word, or one that starts with it when both are 4 letters or more (suite, suites). */
const wordIs = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)))
/** `said` says `item`: every word of the item is among its words, in any case and punctuation. */
const says = (said: string, item: string) => {
  const have = key(said).split(" ").filter(Boolean)
  const want = key(item).split(" ").filter(Boolean)
  return want.length > 0 && want.every((w) => have.some((h) => wordIs(h, w)))
}

export function contractOf(j: JourneyMeasure): Contract {
  const asks = new Map<string, string>()
  // the choice groups on the screens it passes, and the fields it fills: not every field on them (a search box in a
  // header is not something the journey asks for)
  for (const p of j.presses) {
    for (const a of p.from.groups ?? p.from.asks) if (key(a)) asks.set(key(a), a)
    for (const f of p.from.target?.fill ?? []) if (key(f.label)) asks.set(key(f.label), f.label)
  }
  const screens = [...j.presses.map((p) => p.from), ...(j.final ? [j.final] : [])]
  const first = screens.findIndex((s) => !!s.heading)
  return { asks: [...asks.values()], ends: j.final?.heading, ...(first >= 0 ? { starts: { heading: screens[first].heading!, within: first } } : {}) }
}

/**
 * Does an alternative still ask for each thing (as a field or a group of choices with that label, on any of its
 * screens), end on the same heading, and start where the journey starts? Matched on the words, no AI.
 */
export function coverage(c: Contract, alt: JourneyMeasure): { asks: Array<{ item: string; met: boolean }>; ends: boolean | null; starts: boolean | null } {
  const screens = [...alt.presses.map((p) => p.from), ...(alt.final ? [alt.final] : [])]
  const asked = screens.flatMap((s) => [...s.asks, ...(s.target?.fill ?? []).map((f) => f.label)])
  // a heading is the same heading only word for word (in any case and punctuation): "Confirm your booking" is not
  // "Booking confirmed"
  const sameHeading = (a: string | undefined, b: string) => !!a && key(a) === key(b)
  const ends = c.ends ? sameHeading(alt.final?.heading, c.ends) : null
  const starts = c.starts ? screens.slice(0, c.starts.within + 1).some((s) => sameHeading(s.heading, c.starts!.heading)) : null
  return { asks: c.asks.map((item) => ({ item, met: asked.some((s) => says(s, item)) })), ends, starts }
}
