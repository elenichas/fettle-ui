/**
 * Play, inside a preview frame (?play=1): the canvas presses a flow's steps here one at a time
 * (src/project/canvases/journeys/play.ts decides what to press and what it means). For each press: the control is
 * found as a flow's drive finds it, highlighted, pressed, and the frame says what the screen is like after it, and
 * whether the app threw. Messages are play-* both ways, with an id to match the answer to its question.
 */
import { drive } from "./drive"
import type { Snapshot } from "@/project/canvases/journeys/play"

export type ToPlay = { type: "play-snapshot" | "play-confirm"; id: number } | { type: "play-press"; id: number; step: string }
export type FromPlay = { type: "play-answer"; id: number; found?: boolean; /** the app asked window.confirm(…) on the way (answered yes) */ asked?: string; control?: { name: string; rect: { x: number; y: number; w: number; h: number } }; error?: string; snapshot: Snapshot }

const shown = (el: Element) => {
  const r = el.getBoundingClientRect()
  return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== "hidden" && !el.closest("[hidden], [aria-hidden='true']")
}
const DIALOG = "[role='dialog'], [role='alertdialog'], dialog[open], [aria-modal='true']"
const TOAST = "[role='status'], [role='alert'], [aria-live='polite'], [aria-live='assertive'], [data-sonner-toast]"

/** A short hash of a string (FNV-1a): enough to tell two screens apart. */
function hash(s: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(36)
}

function snapshot(): Snapshot {
  const dialogs = [...document.querySelectorAll(DIALOG)].filter(shown)
  const heading = (dialogs[dialogs.length - 1]?.querySelector("h1, h2, [role='heading']") ?? document.querySelector("h1"))?.textContent?.trim() || undefined
  const fields = [...document.querySelectorAll<HTMLInputElement>("input, textarea, select")].map((f) => `${f.name}=${f.type === "checkbox" || f.type === "radio" ? f.checked : f.value}`).join("&")
  // a memory router has no address of its own: the main heading says which screen it is
  const own = location.pathname.endsWith("/preview.html") ? "" : `${location.pathname}${location.search}${location.hash}`
  return {
    url: own || (document.querySelector("h1")?.textContent?.trim() ?? ""),
    dialog: dialogs.length > 0,
    alert: dialogs.some((d) => d.getAttribute("role") === "alertdialog"),
    toast: [...document.querySelectorAll(TOAST)].some((t) => shown(t) && !!t.textContent?.trim()),
    sig: hash(`${document.body.innerText.slice(0, 20000)}|${fields}`),
    heading,
  }
}

/** A ring around the pressed control, for a moment (in the system's highlight colour: the app's theme is its own). */
function highlight(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  const ring = document.createElement("div")
  ring.setAttribute("data-canvas-play", "")
  Object.assign(ring.style, { position: "fixed", left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px`, outline: "3px solid Highlight", borderRadius: "8px", pointerEvents: "none", zIndex: "2147483647", transition: "opacity 600ms" })
  document.body.append(ring)
  setTimeout(() => (ring.style.opacity = "0"), 1400)
  setTimeout(() => ring.remove(), 2100)
}

const CANCEL = /^(cancel|no|keep|not now|close|back|dismiss)\b/i

/**
 * In a frame the canvas drives (a flow screen, Play), the browser's confirm() is answered yes: nobody is there to
 * answer it, and the flow goes on past it as a person who said yes would. `seen` is told what was asked.
 */
let seen: (question: string) => void = () => {}
export function autoConfirm() {
  window.confirm = (q?: string) => (seen(String(q ?? "")), true)
}

export function installPlay() {
  let errors: string[] = []
  let asked: string | undefined
  seen = (q) => (asked = q)
  addEventListener("error", (e) => errors.push(e.message))
  addEventListener("unhandledrejection", (e) => errors.push(String((e.reason as Error)?.message ?? e.reason)))
  const answer = (m: Omit<FromPlay, "type">) => parent.postMessage({ type: "play-answer", ...m, __preview: true }, location.origin)
  const pressNamed = async (id: number, step: string) => {
    errors = []
    asked = undefined
    let control: FromPlay["control"]
    const r = await drive([step], undefined, (el) => {
      const b = el.getBoundingClientRect()
      control = { name: (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80), rect: { x: b.left, y: b.top, w: b.width, h: b.height } }
      highlight(el)
    })
    answer({ id, found: r.ok, control, error: errors[0], asked, snapshot: snapshot() })
  }
  addEventListener("message", (e: MessageEvent<ToPlay>) => {
    if (e.origin !== location.origin || e.source !== parent) return
    const d = e.data
    if (d?.type === "play-snapshot") answer({ id: d.id, error: errors[0], snapshot: snapshot() })
    else if (d?.type === "play-press") void pressNamed(d.id, d.step)
    else if (d?.type === "play-confirm") {
      // the confirmation's own confirming button: the last one in it that is not Cancel
      const dialog = [...document.querySelectorAll("[role='alertdialog']")].filter(shown).pop()
      const yes = [...(dialog?.querySelectorAll<HTMLElement>("button, [role='button']") ?? [])].filter((b) => shown(b) && !CANCEL.test(b.textContent?.trim() ?? "")).pop()
      const name = yes ? (yes.getAttribute("aria-label") ?? yes.textContent ?? "").replace(/\s+/g, " ").trim() : ""
      if (!name) answer({ id: d.id, found: false, snapshot: snapshot() })
      else void pressNamed(d.id, name)
    }
  })
}
