/**
 * Presence: who else has the canvas open, where they are, where their pointer is and what they have selected.
 * Plain functions and one small class, shared by the dev server (server/presence.ts) and the canvas (presence.tsx).
 *
 * Presence is not saved anywhere: it lives in the dev server's memory and is sent over the HMR socket that every open
 * canvas already has. A person is one browser (their name and colour are kept in localStorage); each open tab is a
 * session of that person.
 */

/** A point on the canvas, in world coordinates (the same at every zoom), or null when the pointer is off the canvas. */
export type Point = { x: number; y: number } | null

/** What a session tells the others. `room` is the canvas and page it shows (the URL path). */
export type PresenceUpdate = {
  session: string
  person: string
  name: string
  color: string
  room: string
  cursor?: Point
  /** The frame (data-frame) the session has selected on its canvas. */
  selected?: string | null
}

export type Presence = Required<PresenceUpdate> & { at: number }

/** Colours that read on the canvas's grey and on white frames, with white text on them. */
export const COLORS = ["#e5484d", "#d6409f", "#8e4ec6", "#3e63dd", "#0090ff", "#12a594", "#30a46c", "#f76b15", "#ad7f58", "#e54666"]

/** A stable colour for a person id. */
export function colorFor(id: string): string {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return COLORS[h % COLORS.length]
}

/** Initials for an avatar: "Ada Lovelace" → "AL", "ada" → "AD". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return "?"
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[words.length - 1][0]).toUpperCase()
}

/** A name or colour from the network is shown on screen: keep it short and plain. */
const cleanName = (s: unknown) => (typeof s === "string" ? s.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40) : "") || "Someone"
const cleanColor = (s: unknown, person: string) => (typeof s === "string" && /^#[0-9a-f]{6}$/i.test(s) ? s : colorFor(person))
const cleanId = (s: unknown) => (typeof s === "string" && /^[\w-]{1,64}$/.test(s) ? s : null)
const cleanPoint = (p: unknown): Point =>
  p && typeof p === "object" && Number.isFinite((p as { x: number }).x) && Number.isFinite((p as { y: number }).y) ? { x: (p as { x: number }).x, y: (p as { y: number }).y } : null

/** Screen ↔ world, for the canvas's pan and zoom (canvas.tsx `View`). */
export const toWorld = (v: { x: number; y: number; z: number }, sx: number, sy: number) => ({ x: (sx - v.x) / v.z, y: (sy - v.y) / v.z })
export const toScreen = (v: { x: number; y: number; z: number }, p: { x: number; y: number }) => ({ x: p.x * v.z + v.x, y: p.y * v.z + v.y })

/** Sessions by person, so one person with two tabs is one avatar. The person's most recent session comes first. */
export function byPerson(list: Presence[]): Presence[][] {
  const groups = new Map<string, Presence[]>()
  for (const p of [...list].sort((a, b) => b.at - a.at)) groups.set(p.person, [...(groups.get(p.person) ?? []), p])
  return [...groups.values()]
}

/** A short label for a room: "/p/aspra/components/buttons" → "components · buttons". */
export function roomLabel(room: string): string {
  const parts = room.split("/").filter(Boolean)
  return (parts[0] === "p" ? parts.slice(2) : parts).join(" · ") || "overview"
}

/** The project a room belongs to ("/p/<project>/…"), so people on other projects are not shown. */
export const projectOf = (room: string) => room.match(/^\/p\/([^/]+)/)?.[1] ?? ""

/**
 * Everyone connected, kept by the dev server. `update` merges what a session sent (fields it left out keep their
 * value) and returns false when the update was refused (no usable ids).
 */
export class PresenceRoom {
  private sessions = new Map<string, Presence>()
  constructor(private now: () => number = Date.now) {}

  update(raw: unknown): Presence | null {
    const u = (raw ?? {}) as Partial<PresenceUpdate>
    const session = cleanId(u.session)
    const prev = session ? this.sessions.get(session) : undefined
    const person = cleanId(u.person) ?? prev?.person
    if (!session || !person) return null
    const next: Presence = {
      session,
      person,
      name: u.name !== undefined ? cleanName(u.name) : (prev?.name ?? "Someone"),
      color: u.color !== undefined ? cleanColor(u.color, person) : (prev?.color ?? colorFor(person)),
      room: typeof u.room === "string" ? u.room.slice(0, 200) : (prev?.room ?? "/"),
      cursor: "cursor" in u ? cleanPoint(u.cursor) : (prev?.cursor ?? null),
      selected: "selected" in u ? (typeof u.selected === "string" ? u.selected.slice(0, 200) : null) : (prev?.selected ?? null),
      at: this.now(),
    }
    // a session that moved to another page has no pointer or selection there yet
    if (prev && next.room !== prev.room) {
      if (!("cursor" in u)) next.cursor = null
      if (!("selected" in u)) next.selected = null
    }
    this.sessions.set(session, next)
    return next
  }

  remove(session: string) {
    return this.sessions.delete(session)
  }

  /** Sessions not heard from for longer than `ms` (a laptop that went to sleep without closing its socket). */
  prune(ms: number) {
    const cutoff = this.now() - ms
    let gone = false
    for (const [id, p] of this.sessions) if (p.at < cutoff) gone = this.sessions.delete(id) || gone
    return gone
  }

  list(): Presence[] {
    return [...this.sessions.values()]
  }
}
