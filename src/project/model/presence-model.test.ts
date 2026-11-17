import { describe, expect, it } from "vitest"
import { byPerson, colorFor, COLORS, initials, PresenceRoom, projectOf, roomLabel, toScreen, toWorld } from "./presence-model"

describe("presence model", () => {
  it("gives each person a stable colour from the palette", () => {
    expect(colorFor("abc")).toBe(colorFor("abc"))
    expect(COLORS).toContain(colorFor("someone-else"))
  })

  it("makes initials", () => {
    expect(initials("Ada Lovelace")).toBe("AL")
    expect(initials("ada")).toBe("AD")
    expect(initials("  ")).toBe("?")
  })

  it("converts between screen and world at any zoom", () => {
    const v = { x: 120, y: -40, z: 0.5 }
    const w = toWorld(v, 300, 200)
    expect(toScreen(v, w)).toEqual({ x: 300, y: 200 })
  })

  it("labels rooms and finds their project", () => {
    expect(roomLabel("/p/aspra/components/buttons")).toBe("components · buttons")
    expect(roomLabel("/p/aspra")).toBe("overview")
    expect(projectOf("/p/aspra/flows")).toBe("aspra")
  })

  it("merges partial updates and refuses ones without ids", () => {
    let t = 1000
    const room = new PresenceRoom(() => t)
    expect(room.update({ name: "x" })).toBeNull()
    room.update({ session: "s1", person: "p1", name: "Ada", color: "#ff0000", room: "/p/a/components" })
    t = 2000
    const p = room.update({ session: "s1", cursor: { x: 10, y: 20 } })!
    expect(p).toMatchObject({ name: "Ada", color: "#ff0000", cursor: { x: 10, y: 20 }, at: 2000 })
  })

  it("cleans what it shows on screen", () => {
    const room = new PresenceRoom()
    const p = room.update({ session: "s1", person: "p1", name: "\u0007" + "x".repeat(100), color: "red; background:url(x)", cursor: { x: "1", y: 2 } })!
    expect(p.name).toHaveLength(40)
    expect(p.color).toMatch(/^#[0-9a-f]{6}$/i)
    expect(p.cursor).toBeNull()
  })

  it("drops the pointer and selection of a session that changes page", () => {
    const room = new PresenceRoom()
    room.update({ session: "s1", person: "p1", room: "/p/a/components", cursor: { x: 1, y: 1 }, selected: "btn" })
    const p = room.update({ session: "s1", room: "/p/a/flows" })!
    expect(p.cursor).toBeNull()
    expect(p.selected).toBeNull()
  })

  it("prunes sessions it has not heard from", () => {
    let t = 0
    const room = new PresenceRoom(() => t)
    room.update({ session: "old", person: "p1" })
    t = 50_000
    room.update({ session: "new", person: "p2" })
    expect(room.prune(45_000)).toBe(true)
    expect(room.list().map((p) => p.session)).toEqual(["new"])
  })

  it("groups a person's tabs into one", () => {
    const room = new PresenceRoom()
    room.update({ session: "a", person: "p1" })
    room.update({ session: "b", person: "p1" })
    room.update({ session: "c", person: "p2" })
    expect(byPerson(room.list()).map((g) => g.length).sort()).toEqual([1, 2])
  })
})
