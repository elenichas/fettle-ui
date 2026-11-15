/**
 * Next.js's router, in memory, for previews of a Next.js app: next/navigation and next/link (stand-ins in this folder)
 * share it. Links and router.push change the path here, never the frame's own URL, so pressing through the app works
 * the way it does in the app, inside the preview. The starting path comes from the frame (?route=, else "/").
 */
import { useSyncExternalStore } from "react"

export type Location = { pathname: string; search: string }
const start = new URLSearchParams(location.search).get("route") ?? "/"
const first = new URL(start, "http://app")
let current: Location = { pathname: first.pathname, search: first.search }
const back: Location[] = []
const ahead: Location[] = []
const listeners = new Set<() => void>()

export function navigate(href: string, how: "push" | "replace" = "push") {
  const u = new URL(href, `http://app${current.pathname}`)
  // another site: not part of the app's preview
  if (u.origin !== "http://app") return
  if (how === "push") (back.push(current), (ahead.length = 0))
  current = { pathname: u.pathname, search: u.search }
  listeners.forEach((f) => f())
  ;(window as { __canvasNextPath?: string }).__canvasNextPath = current.pathname + current.search
}
export function goBack() {
  const to = back.pop()
  if (!to) return
  ahead.push(current)
  current = to
  listeners.forEach((f) => f())
}
export function goForward() {
  const to = ahead.pop()
  if (!to) return
  back.push(current)
  current = to
  listeners.forEach((f) => f())
}
/** Where a screen starts, before anything subscribes (a NextApp's first render). */
export function startAt(href: string) {
  const u = new URL(href, "http://app")
  if (listeners.size) return
  current = { pathname: u.pathname, search: u.search }
}
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f))
export const useLocation = () => useSyncExternalStore(subscribe, () => current)
export const getLocation = () => current
