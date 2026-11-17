/**
 * Fettle UI's keys in the browser's storage, all under one prefix, so they are easy to find and to clear.
 *
 * The app was called motioncn: its keys started "motioncn:". migrateStorage() moves them to the new prefix once, on
 * start, so nobody loses their decisions, layout or settings in the rename.
 */
export const STORAGE_PREFIX = "fettle:"
const OLD_PREFIX = "motioncn:"

/** A storage key: storageKey("sidebar") → "fettle:sidebar". */
export const storageKey = (...parts: Array<string | number>) => STORAGE_PREFIX + parts.join(":")

/** Moves every "motioncn:" key to "fettle:", keeping any value already saved under the new name. */
export function migrateStorage(store: Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem"> | undefined = globalThis.localStorage) {
  if (!store) return 0
  try {
    const old: string[] = []
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i)
      if (k?.startsWith(OLD_PREFIX)) old.push(k)
    }
    for (const k of old) {
      const next = STORAGE_PREFIX + k.slice(OLD_PREFIX.length)
      const v = store.getItem(k)
      if (v !== null && store.getItem(next) === null) store.setItem(next, v)
      store.removeItem(k)
    }
    return old.length
  } catch {
    // storage blocked (private mode): nothing to move
    return 0
  }
}
