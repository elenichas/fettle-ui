/**
 * Where the guided tour stands, shared by the ? button in every toolbar and the tour itself, and kept in the browser
 * so a reload resumes it: the stop it is on, whether it is running, whether it was finished, and whether the first
 * visit's "Take the tour" offer was answered. The tour never starts by itself.
 */
import { useSyncExternalStore } from "react"
import { storageKey } from "@/lib/storage"

export type TourState = {
  active: boolean
  /** the stop it is on, or stopped at (to resume) */
  step: number
  /** went through to the end once */
  finished: boolean
  /** the first visit's offer was taken or turned down */
  offered: boolean
}

const KEY = storageKey("tour")
const START: TourState = { active: false, step: 0, finished: false, offered: false }

/** What was saved, or the start: anything else in the key (an older shape, edited by hand) is ignored. */
export function readTour(raw: string | null): TourState {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<TourState> | null
    if (!v || typeof v !== "object") return START
    return {
      active: v.active === true,
      step: Number.isInteger(v.step) && (v.step as number) >= 0 ? (v.step as number) : 0,
      finished: v.finished === true,
      offered: v.offered === true,
    }
  } catch {
    return START
  }
}

let state: TourState = (() => {
  try {
    return readTour(localStorage.getItem(KEY))
  } catch {
    return START
  }
})()
const listeners = new Set<() => void>()

function set(next: Partial<TourState>) {
  state = { ...state, ...next }
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // private mode or storage full: the tour still runs, it just is not remembered
  }
  listeners.forEach((l) => l())
}

export const useTour = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  )

/** Stopped part-way: the ? menu offers to resume. */
export const canResume = (s: TourState) => !s.active && s.step > 0 && !s.finished

export const tour = {
  /** From the first stop, or from where it stopped. */
  start: (from = 0) => set({ active: true, step: from, offered: true }),
  go: (step: number) => set({ step }),
  /** Closed before the end: it can be resumed from here. */
  stop: () => set({ active: false }),
  finish: () => set({ active: false, step: 0, finished: true, offered: true }),
  /** The first visit's offer, turned down. */
  decline: () => set({ offered: true }),
}
