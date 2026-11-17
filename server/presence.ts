/**
 * Presence for the project canvas: who has it open, on which page, where their pointer is and what they selected.
 * Kept in memory and sent over Vite's HMR socket, which every open canvas already holds; nothing is written to disk.
 *
 *   canvas → server  "presence:update"  a session's PresenceUpdate (partial after the first)
 *   canvas → server  "presence:leave"   { session } when a tab closes
 *   server → canvas  "presence:people"  Presence[]: everyone, at most every 50 ms while something changes
 *
 * Preview frames open their own HMR socket too, but never send presence, so they are not counted.
 */
import type { Plugin } from "vite"
import { PresenceRoom } from "../src/project/model/presence-model.ts"

/** How often everyone is told about changes, at most (pointer moves arrive faster than this). */
const TICK_MS = 50
/** A session that sends nothing for this long is gone (each canvas sends a heartbeat every 15 s). */
const STALE_MS = 45_000

export function canvasPresence(): Plugin {
  return {
    name: "canvas-presence",
    apply: "serve",
    configureServer(server) {
      const room = new PresenceRoom()
      /** Which sessions came over which socket, so a closed socket removes them. */
      const bySocket = new Map<unknown, Set<string>>()
      let dirty = false
      const flush = () => {
        if (!dirty) return
        dirty = false
        server.ws.send({ type: "custom", event: "presence:people", data: room.list() })
      }
      const tick = setInterval(flush, TICK_MS)
      const prune = setInterval(() => room.prune(STALE_MS) && (dirty = true), 5_000)

      server.ws.on("presence:update", (data: unknown, client: unknown) => {
        const p = room.update(data)
        if (!p) return
        bySocket.set(client, (bySocket.get(client) ?? new Set()).add(p.session))
        dirty = true
      })
      server.ws.on("presence:leave", (data: { session?: string }) => {
        if (typeof data?.session === "string" && room.remove(data.session)) dirty = true
      })
      // a socket that closes (a tab closed, a laptop that went offline) takes its sessions with it
      server.ws.on("vite:client:disconnect", (_data: unknown, client: unknown) => {
        for (const s of bySocket.get(client) ?? []) dirty = room.remove(s) || dirty
        bySocket.delete(client)
      })
      server.httpServer?.on("close", () => (clearInterval(tick), clearInterval(prune)))
    },
  }
}
