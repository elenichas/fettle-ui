import { storageKey } from "@/lib/storage"
/**
 * Loading frames a few at a time. Each frame is a whole copy of the app (or of a component and its packages); dozens
 * at once run the browser out of connections and memory, and none of them finish. A frame gives its turn back once
 * it has drawn (or failed), or after a while if it never reports.
 */
export function frameQueue(atOnce: number, giveUpMs: number) {
  let loading = 0
  const waiting: Array<() => void> = []
  /** Ask for a turn: `start` runs when there is one. Returns the function that gives the turn back (or leaves the line). */
  function takeSlot(start: () => void): () => void {
    let stage: "waiting" | "loading" | "done" = "waiting"
    let timer: ReturnType<typeof setTimeout> | undefined
    const go = () => {
      stage = "loading"
      loading++
      timer = setTimeout(release, giveUpMs)
      start()
    }
    function release() {
      if (stage === "loading") {
        clearTimeout(timer)
        loading--
        waiting.shift()?.()
      } else if (stage === "waiting") {
        const i = waiting.indexOf(go)
        if (i >= 0) waiting.splice(i, 1)
      }
      stage = "done"
    }
    if (loading < atOnce) go()
    else waiting.push(go)
    return release
  }
  /** How many frames are loading or waiting to: background work waits until this is 0. */
  takeSlot.busy = () => loading + waiting.length
  return takeSlot
}

/** Resolves once no canvas frame is loading and the tab is in front (checked twice a second). */
export async function whenIdle(queue: { busy: () => number }) {
  while (queue.busy() > 0 || document.visibilityState !== "visible") await new Promise((r) => setTimeout(r, 500))
}

/** Component frames on the Components canvas: six at a time. */
export const takeFrameSlot = frameQueue(6, 15_000)
/** Flow and Map screens (each a whole copy of the app, driven through its presses): four at a time. */
export const takeScreenSlot = frameQueue(4, 20_000)
/** How many frames on any canvas are loading or waiting to. */
export const canvasBusy = { busy: () => takeFrameSlot.busy() + takeScreenSlot.busy() }

/** The height a frame last had, per frame (component and width), so it starts at its size instead of growing. */
const HEIGHTS = storageKey("frame-heights")
let heights: Record<string, number> | null = null
export function lastHeight(key: string): number | undefined {
  if (!heights) {
    try {
      heights = JSON.parse(localStorage.getItem(HEIGHTS) ?? "{}")
    } catch {
      heights = {}
    }
  }
  return heights![key]
}
let saveTimer: ReturnType<typeof setTimeout> | undefined
export function rememberHeight(key: string, h: number) {
  lastHeight(key)
  if (heights![key] === h) return
  heights![key] = h
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(HEIGHTS, JSON.stringify(heights))
    } catch {
      /* storage blocked or full: heights are only a nicety */
    }
  }, 1000)
}
