/**
 * What the pointer is over on Journeys (a screen, a journey in the key or on a marker), kept outside React state.
 * Hovering changes it many times a second: as state of the canvas's page it rendered the whole page again (every
 * screen's frame, the toolbar, the key) each time. Only what shows the hover reads it: the lines, the markers, the
 * key, and each screen's fade.
 */
import { useSyncExternalStore } from "react"

export type Hover = { screen: string | null; flow: string | null }
export type HoverStore = { get: () => Hover; set: (h: Partial<Hover>) => void; subscribe: (l: () => void) => () => void }

export function createHoverStore(): HoverStore {
  let hover: Hover = { screen: null, flow: null }
  const listeners = new Set<() => void>()
  return {
    get: () => hover,
    set: (h) => {
      const next = { ...hover, ...h }
      if (next.screen === hover.screen && next.flow === hover.flow) return
      hover = next
      listeners.forEach((l) => l())
    },
    subscribe: (l) => (listeners.add(l), () => void listeners.delete(l)),
  }
}

/** A value worked out from the hover: the component renders again only when that value changes. */
export function useHoverValue<T>(store: HoverStore, pick: (h: Hover) => T): T {
  return useSyncExternalStore(store.subscribe, () => pick(store.get()))
}
