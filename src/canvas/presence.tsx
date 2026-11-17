/**
 * Multiplayer presence on the canvases: who else is here, their pointers, and the frame each has selected, live.
 * Model and server: src/project/presence-model.ts, vite.presence.ts. Plan: docs/plans/proposed-features/06-multiplayer.md
 *
 * Works only with the dev server (the HMR socket carries it); a built canvas has no socket and shows nothing.
 */
import { useEffect, useState, useSyncExternalStore, type RefObject } from "react"
import { useLocation, useNavigate } from "react-router"
import { byPerson, colorFor, initials, projectOf, roomLabel, toScreen, toWorld, type Point, type Presence, type PresenceUpdate } from "@/project/presence-model"
import { cn } from "@/lib/utils"
import { storageKey } from "@/lib/storage"
import { Button } from "@/components/ui/button"

/* ─── who I am: one per browser, kept; one session per tab ─── */

/** `signedIn`: the name is the email Cloudflare Access signed in (vite.share.ts), so it cannot be changed here. */
type Me = { person: string; name: string; color: string; signedIn?: boolean }
const ME_KEY = storageKey("me")
const rid = () => Math.random().toString(36).slice(2, 12)
const session = rid()
let me: Me = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(ME_KEY) ?? "null") as Me | null
    if (saved?.person && /^[\w-]{1,64}$/.test(saved.person) && saved.name) return { ...saved, color: saved.color || colorFor(saved.person) }
  } catch {
    // storage blocked: a name for this visit only
  }
  const person = rid()
  return { person, name: `Guest ${person.slice(0, 3).toUpperCase()}`, color: colorFor(person) }
})()

/** This tab's id, sent with its saves so it can tell its own broadcasts from other people's. */
export const presenceSession = session
export const myName = () => me.name

/* ─── everyone, from the server ─── */

let people: Presence[] = []
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))
export const usePeople = () => useSyncExternalStore(subscribe, () => people)
export const useMe = () => useSyncExternalStore(subscribe, () => me)

const hot = import.meta.hot
/**
 * Only a tab that shows a canvas announces itself. Preview frames load this module too (and share the browser's
 * name), but never draw a canvas, so they must not appear as people.
 */
let active = false
const send = (u: Partial<PresenceUpdate>) => active && hot?.send("presence:update", { session, ...u })
/** The last full state this tab announced, sent again on a heartbeat and after the server restarts. */
let mine: PresenceUpdate = { session, ...me, room: typeof location !== "undefined" ? location.pathname : "/", cursor: null, selected: null }

if (hot) {
  hot.on("presence:people", (list: Presence[]) => {
    people = list
    emit()
  })
  // a restarted dev server has forgotten everyone: say who we are again
  hot.on("vite:ws:connect", () => send(mine))
  setInterval(() => send({ room: mine.room }), 15_000)
  window.addEventListener("pagehide", () => active && hot.send("presence:leave", { session }))
}

function announce(u: Partial<PresenceUpdate>) {
  mine = { ...mine, ...u }
  send(u)
}

// Behind Cloudflare Access, the person is who signed in
if (hot)
  void fetch("/__canvas/whoami")
    .then((r) => r.json() as Promise<{ email: string | null }>)
    .then(({ email }) => {
      if (!email) return
      const person = `cf-${email.toLowerCase().replace(/[^\w-]/g, "-")}`.slice(0, 64)
      me = { person, name: email, color: colorFor(person), signedIn: true }
      announce({ person, name: me.name, color: me.color })
      emit()
    })
    .catch(() => {})

export function setMyName(name: string) {
  if (me.signedIn) return
  me = { ...me, name: name.trim().slice(0, 40) || me.name }
  try {
    localStorage.setItem(ME_KEY, JSON.stringify(me))
  } catch {
    // storage blocked: the name holds for this visit
  }
  announce({ person: me.person, name: me.name, color: me.color })
  emit()
}

/* ─── the layer drawn over a canvas ─── */

type View = { x: number; y: number; z: number }
/** The canvas's view store, as far as this layer needs it. */
type ViewSource = { get: () => View; subscribe: (l: () => void) => () => void }
const idle = () => () => {}

/**
 * Tracks this tab's pointer and selection on the canvas, and draws everyone else's on the same page. Rendered by
 * Canvas, over its world layer, so it follows pan and zoom without scaling.
 */
export function PresenceLayer({ view: store, rootRef }: { view: ViewSource; rootRef: RefObject<HTMLDivElement | null> }) {
  const room = useLocation().pathname
  const all = usePeople()
  const here = all.filter((p) => p.session !== session && p.room === room)
  // The canvas pans and zooms without rendering; this layer follows the view only while someone else is on the page.
  const view = useSyncExternalStore(here.length ? store.subscribe : idle, store.get)

  // the page this tab shows
  useEffect(() => {
    active = true
    announce({ ...me, room, cursor: null, selected: null })
  }, [room])

  // my pointer, in world coordinates, at most every 40 ms; my selection, from the frame I press on
  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    let last = 0
    let pending: Point = null
    let timer: ReturnType<typeof setTimeout> | undefined
    const flush = () => {
      timer = undefined
      last = performance.now()
      announce({ cursor: pending })
    }
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return
      const r = el.getBoundingClientRect()
      pending = toWorld(store.get(), e.clientX - r.left, e.clientY - r.top)
      const wait = 40 - (performance.now() - last)
      if (wait <= 0) flush()
      else timer ??= setTimeout(flush, wait)
    }
    const leave = () => {
      clearTimeout(timer)
      timer = undefined
      pending = null
      announce({ cursor: null })
    }
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("[data-presence-ui]")) return
      const frame = (e.target as HTMLElement).closest<HTMLElement>("[data-frame]")
      announce({ selected: frame?.dataset.frame ?? null })
    }
    el.addEventListener("pointermove", move)
    el.addEventListener("pointerleave", leave)
    el.addEventListener("pointerdown", down, true)
    return () => {
      clearTimeout(timer)
      el.removeEventListener("pointermove", move)
      el.removeEventListener("pointerleave", leave)
      el.removeEventListener("pointerdown", down, true)
    }
  }, [rootRef, store])

  const root = rootRef.current
  const rootRect = root?.getBoundingClientRect()
  return (
    <div className="pointer-events-none absolute inset-0 z-5 overflow-hidden" aria-hidden="true">
      {/* what each person has selected: a ring in their colour, with their name */}
      {root &&
        rootRect &&
        here
          .filter((p) => p.selected)
          .map((p) => {
            const el = root.querySelector<HTMLElement>(`[data-frame="${CSS.escape(p.selected!)}"]`)
            if (!el) return null
            const r = el.getBoundingClientRect()
            return (
              <div key={`sel-${p.session}`} className="absolute rounded-md" style={{ left: r.left - rootRect.left - 4, top: r.top - rootRect.top - 4, width: r.width + 8, height: r.height + 8, boxShadow: `0 0 0 2px ${p.color}` }}>
                <span className="absolute -top-5 right-0 rounded px-1.5 text-2xs leading-5 font-medium text-on-status" style={{ background: p.color }}>
                  {p.name}
                </span>
              </div>
            )
          })}
      {/* their pointers */}
      {here
        .filter((p) => p.cursor)
        .map((p) => {
          const s = toScreen(view, p.cursor!)
          return (
            <div key={`cur-${p.session}`} className="absolute top-0 left-0 transition-transform duration-75 ease-linear" style={{ transform: `translate(${s.x}px, ${s.y}px)` }}>
              <svg width="18" height="20" viewBox="0 0 18 20" className="drop-shadow-sm">
                <path d="M1 1l6.5 17 2.6-7.1L17 8.2z" fill={p.color} className="stroke-card" strokeWidth="1.5" strokeLinejoin="round" />
              </svg>
              <span className="absolute top-4 left-3 rounded-md px-1.5 py-0.5 text-2xs font-medium whitespace-nowrap text-on-status shadow-sm" style={{ background: p.color }}>
                {p.name}
              </span>
            </div>
          )
        })}
    </div>
  )
}

/* ─── who is here: avatars, at the bottom of the canvas ─── */

function Avatar({ name, color, ring, size = 28 }: { name: string; color: string; ring?: boolean; size?: number }) {
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-full text-2xs font-semibold text-on-status", ring && "ring-background ring-2")} style={{ background: color, width: size, height: size }}>
      {initials(name)}
    </span>
  )
}

/**
 * Everyone on this project: press someone to go to the page they are on. Your own avatar sets your name.
 * Only shown when the dev server carries presence.
 */
export function PresenceBar() {
  const room = useLocation().pathname
  const navigate = useNavigate()
  const all = usePeople()
  const self = useMe()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(self.name)
  if (!hot) return null
  const project = projectOf(room)
  const others = byPerson(all.filter((p) => p.person !== self.person && projectOf(p.room) === project))
  return (
    // its own controls: pressing them must not start panning the canvas or clear my selection
    <div data-presence-ui onPointerDown={(e) => e.stopPropagation()} role="group" aria-label="People on this project" className="bg-background/90 absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-xl border p-1 shadow-sm backdrop-blur max-sm:hidden">
      {others.slice(0, 6).map((sessions) => {
        const p = sessions[0]
        const where = roomLabel(p.room)
        const same = p.room === room
        return (
          <Button variant="ghost" size="xs"
            key={p.person}
            onClick={() => !same && navigate(p.room)}
            title={same ? `${p.name} is on this page` : `${p.name} is on ${where}. Press to go there.`}
            aria-label={same ? `${p.name}, on this page` : `Go to ${p.name}: ${where}`}
            className="gap-1.5 rounded-lg pr-2"
          >
            <Avatar name={p.name} color={p.color} />
            <span className="text-muted-foreground max-w-28 truncate text-xs">{same ? p.name : where}</span>
          </Button>
        )
      })}
      {others.length > 6 && <span className="text-muted-foreground px-1 text-xs">+{others.length - 6}</span>}
      {others.length > 0 && <span className="bg-border mx-0.5 h-6 w-px" aria-hidden="true" />}
      {editing ? (
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault()
            setMyName(draft)
            setEditing(false)
          }}
        >
          <Avatar name={draft || self.name} color={self.color} />
          <input autoFocus aria-label="Your name" value={draft} maxLength={40} onChange={(e) => setDraft(e.target.value)} onBlur={() => setEditing(false)} onKeyDown={(e) => e.key === "Escape" && setEditing(false)} className="h-7 w-36 rounded-md border bg-transparent px-2 text-xs outline-none" />
        </form>
      ) : (
        <Button variant="ghost" size="xs" disabled={self.signedIn} onClick={() => (setDraft(self.name), setEditing(true))} title={self.signedIn ? `You, signed in as ${self.name}` : "This is you. Press to change your name."} aria-label={`You: ${self.name}. Change your name`} className="gap-1.5 rounded-lg pr-2">
          <Avatar name={self.name} color={self.color} />
          <span className="text-muted-foreground text-xs">{others.length ? "You" : "Only you"}</span>
        </Button>
      )}
    </div>
  )
}
