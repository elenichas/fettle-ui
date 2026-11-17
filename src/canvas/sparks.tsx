/**
 * Fettling is filing the rough edges off a fresh casting, and a file throws sparks. When a component is selected on
 * the canvas, a short burst of sparks flies from the pointer: the app's one flourish.
 *
 * Plain DOM and the Web Animations API, so a burst never renders React. Nothing happens when the person asks for less
 * motion (prefers-reduced-motion), and a burst cleans up after itself.
 *
 *   <SparkLayer />   once, in the canvas shell
 *   sparks()         where a selection happens: from the last press, or from the focused element (keyboard)
 */
import { useEffect, useRef } from "react"

let layer: HTMLElement | null = null
let last = { x: 0, y: 0, at: 0 }

const COLOURS = ["var(--primary)", "var(--pending)", "var(--selection)", "var(--primary)"]
const COUNT = 18

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches

/** Where the burst starts: the press that just happened, or the middle of what has the keyboard's focus. */
function origin() {
  if (performance.now() - last.at < 400) return last
  const el = document.activeElement
  if (el && el !== document.body) {
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }
  return null
}

/** A burst of sparks where the selection happened. */
export function sparks(at?: { x: number; y: number }) {
  if (!layer || reduced()) return
  const o = at ?? origin()
  if (!o) return
  const add = (el: HTMLElement) => (layer!.appendChild(el), el)

  // a ring where the file touched
  const ring = add(document.createElement("span"))
  ring.style.cssText = `position:absolute;left:${o.x - 14}px;top:${o.y - 14}px;width:28px;height:28px;border-radius:999px;border:2px solid var(--primary)`
  ring.animate([{ transform: "scale(0.2)", opacity: 0.7 }, { transform: "scale(1.8)", opacity: 0 }], { duration: 420, easing: "cubic-bezier(.2,.7,.3,1)" }).onfinish = () => ring.remove()

  for (let i = 0; i < COUNT; i++) {
    // mostly up and out, like sparks off a wheel; a few fall short
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3
    const speed = 50 + Math.random() * 70
    const dx = Math.cos(angle) * speed
    const dy = Math.sin(angle) * speed
    const fall = 26 + Math.random() * 30
    const long = 8 + Math.random() * 10
    const s = add(document.createElement("span"))
    s.style.cssText = `position:absolute;left:${o.x - 1.5}px;top:${o.y - long / 2}px;width:3px;height:${long}px;border-radius:3px;background:${COLOURS[i % COLOURS.length]};box-shadow:0 0 6px ${COLOURS[i % COLOURS.length]}`
    const turn = (angle * 180) / Math.PI + 90
    s.animate(
      [
        { transform: `translate(0,0) rotate(${turn}deg) scaleY(1)`, opacity: 1 },
        { transform: `translate(${dx * 0.75}px,${dy * 0.75}px) rotate(${turn}deg) scaleY(1)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${dx}px,${dy + fall}px) rotate(${turn + 40}deg) scaleY(0.3)`, opacity: 0 },
      ],
      { duration: 480 + Math.random() * 260, easing: "cubic-bezier(.15,.65,.35,1)" },
    ).onfinish = () => s.remove()
  }
}

/** Where bursts are drawn: over the canvas, never in the way of the pointer. */
export function SparkLayer() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    layer = ref.current
    const press = (e: PointerEvent) => (last = { x: e.clientX, y: e.clientY, at: performance.now() })
    addEventListener("pointerdown", press, true)
    return () => {
      removeEventListener("pointerdown", press, true)
      if (layer === ref.current) layer = null
    }
  }, [])
  return <div ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 overflow-hidden" />
}
