import { describe, expect, it } from "vitest"
import { migrateStorage, storageKey } from "./storage"

function memory(init: Record<string, string>) {
  const m = new Map(Object.entries(init))
  return {
    get length() { return m.size },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    dump: () => Object.fromEntries(m),
  }
}

describe("storage", () => {
  it("builds keys under one prefix", () => {
    expect(storageKey("decisions", "arden")).toBe("fettle:decisions:arden")
  })

  it("moves motioncn keys to the new prefix, once, and leaves other keys alone", () => {
    const s = memory({ "motioncn:sidebar": "false", "motioncn:decisions:a": "{}", other: "x" })
    expect(migrateStorage(s)).toBe(2)
    expect(s.dump()).toEqual({ "fettle:sidebar": "false", "fettle:decisions:a": "{}", other: "x" })
    expect(migrateStorage(s)).toBe(0)
  })

  it("keeps a value already saved under the new name", () => {
    const s = memory({ "motioncn:sidebar": "false", "fettle:sidebar": "true" })
    migrateStorage(s)
    expect(s.dump()).toEqual({ "fettle:sidebar": "true" })
  })
})
