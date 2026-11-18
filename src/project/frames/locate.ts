/**
 * Where a component shown in place is: which of the app's screens draws it, at a width.
 *
 * A component that is not exported (a local part of a screen file) can only be shown inside the running app, driven to
 * a screen that has it. Its frame used to find that screen by trying each candidate in turn, in the frame you were
 * looking at: the app loaded, played its splash, pressed its way to a screen, did not find the component, and loaded
 * again for the next screen, up to eight times, each one visible. Now the screen is found first, out of sight: one
 * hidden copy of the app per screen answers for every component looked for there (asked together, the frames of a page
 * share their probes), and the visible frame opens straight on the screen that has it.
 *
 * What a screen showed is kept for the session; the screen each component was found on is kept across visits
 * (found-on), so the next visit opens it at once.
 */
import { storageKey } from "@/lib/storage"
import type { Project } from "@/projects"
import type { Entry, FromPreview } from "../model/types"
import { takeScreenSlot } from "./frame-queue"

type Screen = { title: string; base: string; drive: string[] }

export const screenKey = (s: { base: string; drive: string[] }) => `${s.base}>${s.drive.join(">")}`

/* ── the screen each component was last found on (across visits) ── */

const FOUND = storageKey("found-on")
function foundMap(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(FOUND) ?? "{}")
  } catch {
    return {}
  }
}
/** The screen a component shown in place was last found on (tried first next time), or null when it was not. */
export const foundOn = (project: string, entry: string): string | null => foundMap()[`${project}/${entry}`] ?? null
export function rememberFound(project: string, entry: string, screen: string | null) {
  const m = foundMap()
  const k = `${project}/${entry}`
  if ((m[k] ?? null) === screen) return
  if (screen) m[k] = screen
  else delete m[k]
  try {
    localStorage.setItem(FOUND, JSON.stringify(m))
  } catch {
    /* only a nicety */
  }
}

/**
 * Components on none of their screens at a width, for the scanned commit: not looked for again on the next visit
 * (searching every candidate screen takes the better part of a minute), only once the code changes.
 */
const NOT_FOUND = storageKey("not-found-on")
const missKey = (project: Project, entry: string, w: number) => `${project.manifest.id}/${entry}@${w}`
function misses(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(NOT_FOUND) ?? "{}")
  } catch {
    return {}
  }
}
/** What a miss was: on none of these screens, at this commit (other screens to try, or new code, look again). */
const missOf = (project: Project, entry: Entry) => `${project.scan.commit}|${entry.inPlace?.screens.map(screenKey).join(";") ?? ""}`
function rememberMiss(project: Project, entry: Entry, w: number, miss: boolean) {
  const m = misses()
  const k = missKey(project, entry.id, w)
  if (miss) m[k] = missOf(project, entry)
  else if (k in m) delete m[k]
  else return
  try {
    localStorage.setItem(NOT_FOUND, JSON.stringify(m))
  } catch {
    /* only a nicety */
  }
}

/** Forget that a component was on none of its screens, so it is looked for again (on every screen, afresh). */
export function lookAgain(project: Project, entry: Entry, w: number) {
  rememberMiss(project, entry, w, false)
  const name = entry.inPlace?.component
  if (!name) return
  for (const [k, a] of asked) if (k.startsWith(`${project.manifest.id}|`) && k.endsWith(`|${w}`)) (a.names.delete(name), a.found.delete(name))
}

/* ── asking a screen which components it shows ── */

/**
 * Which of these components a screen shows, at a width: one hidden copy of the app, driven to the screen, answers for
 * all of them. On screen but transparent and behind everything (the browser slows frames that are hidden or off screen).
 */
export function probeScreen(project: Project, screen: { base: string; drive: string[] }, names: string[], w: number, h = 844, host: HTMLElement = document.body): Promise<string[]> {
  return new Promise((resolve) => {
    const f = document.createElement("iframe")
    f.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;border:0;opacity:0.001;z-index:-1;pointer-events:none`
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

/** What each screen was asked about, and showed, at a width (this session). */
const asked = new Map<string, { names: Set<string>; found: Set<string> }>()
const probeKey = (project: string, s: Screen, w: number) => `${project}|${screenKey(s)}|${w}`

type Want = { project: Project; name: string; screens: Screen[]; exclude: Set<number>; w: number; h: number; resolve: (i: number | null) => void }
let pending: Want[] = []
let timer: ReturnType<typeof setTimeout> | undefined

/**
 * The index of the first of the entry's screens that shows it at this width (null: none of them). Frames that ask
 * within a moment of each other are answered together, round by round: each one's first candidate screen, all asked
 * at once (one probe per screen, however many components are looked for on it), then the next candidate of those
 * still not found, and so on.
 */
export function locate(project: Project, entry: Entry, w: number, h: number, exclude: Iterable<number> = []): Promise<number | null> {
  const place = entry.inPlace
  if (!place?.screens.length) return Promise.resolve(null)
  const skip = new Set(exclude)
  // looked for on every screen at this commit already, and on none of them (a retry after a miss looks again)
  if (!skip.size && misses()[missKey(project, entry.id, w)] === missOf(project, entry)) return Promise.resolve(null)
  return new Promise((resolve) => {
    const answer = (i: number | null) => (rememberMiss(project, entry, w, i === null && !skip.size), resolve(i))
    pending.push({ project, name: place.component, screens: place.screens, exclude: skip, w, h, resolve: answer })
    clearTimeout(timer)
    timer = setTimeout(run, 120)
  })
}

async function run() {
  let left = pending
  pending = []
  const answer = (q: Want, s: Screen) => {
    const a = asked.get(probeKey(q.project.manifest.id, s, q.w))
    return a?.names.has(q.name) ? a.found.has(q.name) : undefined
  }
  for (let round = 0; left.length; round++) {
    const next: Want[] = []
    const probes = new Map<string, { project: Project; screen: Screen; w: number; h: number; names: Set<string> }>()
    for (const q of left) {
      const i = round < q.screens.length ? round : -1
      if (i < 0) {
        q.resolve(null)
        continue
      }
      if (q.exclude.has(i)) {
        next.push(q)
        continue
      }
      const s = q.screens[i]
      const known = answer(q, s)
      if (known === true) q.resolve(i)
      else if (known === false) next.push(q)
      else {
        const k = probeKey(q.project.manifest.id, s, q.w)
        const p = probes.get(k) ?? { project: q.project, screen: s, w: q.w, h: q.h, names: new Set<string>() }
        p.names.add(q.name)
        probes.set(k, p)
        next.push(q)
      }
    }
    // the screens of this round, a few at a time with the canvas's other screen frames (frame-queue)
    await Promise.all(
      [...probes].map(
        ([k, p]) =>
          new Promise<void>((done) => {
            const release = takeScreenSlot(() =>
              void probeScreen(p.project, p.screen, [...p.names], p.w, p.h).then((found) => {
                const a = asked.get(k) ?? { names: new Set<string>(), found: new Set<string>() }
                for (const n of p.names) a.names.add(n)
                for (const n of found) a.found.add(n)
                asked.set(k, a)
                release()
                done()
              }),
            )
          }),
      ),
    )
    // those whose screen of this round shows them are answered; the rest go on to their next candidate
    left = next.filter((q) => {
      const i = round
      if (i >= q.screens.length || q.exclude.has(i)) return true
      if (answer(q, q.screens[i]) === true) return void q.resolve(i), false
      return true
    })
  }
}
