import { describe, expect, it } from "vitest"
import { outcomeOf } from "../../src/project/canvases/studies/run.ts"
import { pathMatches } from "../../src/project/canvases/studies/scenario.ts"
import { textShows, verify } from "./verifier.ts"

const probe = (path: string, text: string, selectors: string[] = []) => ({ path: () => path, text: async () => text, visible: async (s: string) => selectors.includes(s) })

describe("pathMatches", () => {
  it("matches the path, with * for one segment, ignoring a trailing slash and the query", () => {
    expect(pathMatches("/profile", "/profile/")).toBe(true)
    expect(pathMatches("/profile?tab=1", "/profile")).toBe(true)
    expect(pathMatches("/stays/*", "/stays/12")).toBe(true)
    expect(pathMatches("/stays/*", "/stays/12/photos")).toBe(false)
    expect(pathMatches("/", "/booking")).toBe(false)
    expect(pathMatches("/a.b", "/axb")).toBe(false)
  })
})

describe("textShows", () => {
  it("ignores case and spacing", () => expect(textShows("you're  BOOKED", "Done!\nYou're booked\nfor two")).toBe(true))
})

describe("verify", () => {
  it("checks each of the three kinds against the page", async () => {
    expect(await verify({ kind: "path", value: "/profile" }, probe("/profile", ""))).toMatchObject({ ok: true })
    expect(await verify({ kind: "path", value: "/profile" }, probe("/booking", ""))).toEqual({ ok: false, detail: "The page is /booking, not /profile." })
    expect(await verify({ kind: "text", value: "Gift card applied" }, probe("/booking", "Harbour Loft Reserve"))).toMatchObject({ ok: false })
    expect(await verify({ kind: "element", value: "[data-done]" }, probe("/", "", ["[data-done]"]))).toMatchObject({ ok: true })
  })
  it("fails, never throws, when the page cannot be read", async () => {
    const broken = { path: () => "/", text: async () => Promise.reject(new Error("closed")), visible: async () => false }
    expect(await verify({ kind: "text", value: "x" }, broken)).toMatchObject({ ok: false, detail: expect.stringMatching(/could not run/) })
  })
})

describe("outcomeOf", () => {
  it("done only when the agent said so and the check passes", () => {
    expect(outcomeOf("done", { ok: true }).outcome).toBe("done")
    expect(outcomeOf("done", { ok: false }).outcome).toBe("wrong-outcome")
  })
  it("gave up when it stopped or was stopped, noting when it got there unawares", () => {
    for (const e of ["give_up", "budget", "patience", "timeout", "stopped"] as const) expect(outcomeOf(e, { ok: false }).outcome).toBe("gave-up")
    expect(outcomeOf("budget", { ok: true })).toEqual({ outcome: "gave-up", note: expect.stringMatching(/without seeing/) })
  })
  it("setup failure when the agent itself could not run", () => {
    expect(outcomeOf("error", { ok: true }).outcome).toBe("setup")
    expect(outcomeOf("lockdown", { ok: true }).outcome).toBe("setup")
  })
})
