import { describe, expect, it } from "vitest"
import type { Flow } from "../flows/flows"
import { changeOf, codeOf, passed, planFlow, playFlow, type PlayFrame, type Snapshot } from "./play"

const snap = (url: string, more: Partial<Snapshot> = {}): Snapshot => ({ url, dialog: false, alert: false, toast: false, sig: url, ...more })

const flow: Flow = {
  id: "reserve",
  title: "Reserve",
  goal: "Reserve a stay",
  screens: [
    { id: "explore", title: "Explore", base: "app", drive: [] },
    { id: "booking", title: "Booking", base: "app", drive: ["Harbour Loft"], action: "Choose it" },
    { id: "profile", title: "Profile", base: "app", drive: ["Harbour Loft", "I agree", "Reserve"], action: "Reserve", via: { file: "src/booking.tsx", call: 'navigate("/profile")' } },
  ],
}

/** A fake app: each press moves to a screen, changes a field, or (when the app says so) does nothing. */
function fakeApp(app: Record<string, Record<string, Snapshot | "throw" | "same">>): PlayFrame & { log: string[] } {
  let at = snap("/")
  const log: string[] = []
  return {
    log,
    async open(_base, drive) {
      at = snap("/")
      for (const d of drive) {
        const next = app[at.url]?.[d]
        if (!next || next === "throw" || next === "same") return { ok: false, wanted: d, snapshot: at }
        at = next
      }
      log.push(`open ${drive.join(",")}`)
      return { ok: true, snapshot: at }
    },
    async press(step) {
      log.push(step)
      const next = app[at.url]?.[step]
      if (!next) return { found: false, after: at }
      if (next === "throw") return { found: true, error: "boom", after: at }
      if (next !== "same") at = next
      return { found: true, control: { name: step }, after: at }
    },
    async confirm() {
      log.push("confirm")
      at = app[at.url]?.["(confirm)"] as Snapshot
      return { found: true, after: at }
    },
  }
}

const healthy = {
  "/": { "Harbour Loft": snap("/booking") },
  "/booking": { "I agree": snap("/booking", { sig: "agreed" }) },
}

describe("planFlow", () => {
  it("presses only what is new since the step before", () => {
    expect(planFlow(flow).map((p) => [p.presses, p.reopen])).toEqual([[[], true], [["Harbour Loft"], false], [["I agree", "Reserve"], false]])
  })
  it("presses from where the user is when a step goes its own way, and opens again on another start", () => {
    const tabs: Flow = { ...flow, screens: [flow.screens[0], { ...flow.screens[1], drive: ["Book"] }, { ...flow.screens[1], id: "p", drive: ["Profile"] }, { ...flow.screens[1], id: "q", base: "other", drive: ["X"] }] }
    expect(planFlow(tabs).map((p) => [p.presses, p.reopen])).toEqual([[[], true], [["Book"], false], [["Profile"], false], [["X"], true]])
  })
})

describe("changeOf", () => {
  it("says what a press changed", () => {
    expect(changeOf(snap("/"), snap("/b", { heading: "Booking" }))).toEqual({ kind: "navigated", detail: "Now on “Booking”" })
    expect(changeOf(snap("/"), snap("/", { dialog: true, alert: true })).kind).toBe("confirm-asked")
    expect(changeOf(snap("/"), snap("/", { dialog: true })).kind).toBe("dialog-opened")
    expect(changeOf(snap("/", { dialog: true }), snap("/")).kind).toBe("dialog-closed")
    expect(changeOf(snap("/"), snap("/", { toast: true })).kind).toBe("toast")
    expect(changeOf(snap("/"), snap("/", { sig: "x" })).kind).toBe("content")
    expect(changeOf(snap("/"), snap("/")).kind).toBe("none")
  })
})

describe("playFlow", () => {
  it("plays a flow end to end, saying what each press changed", async () => {
    // after agreeing, Reserve navigates
    const app = fakeApp({ "/": healthy["/"], "/booking": { "I agree": snap("/booking", { sig: "agreed" }), Reserve: snap("/profile", { heading: "Profile" }) } })
    const r = await playFlow(flow, app)
    expect(passed(flow, r)).toBe(true)
    expect(r[2].presses.map((p) => p.change.kind)).toEqual(["content", "navigated"])
  })
  it("stops where a control cannot be found, with the code line", async () => {
    const r = await playFlow(flow, fakeApp(healthy), { lineOf: () => 31 })
    expect(r).toHaveLength(3)
    expect(r[2]).toMatchObject({ ok: false, broken: { why: "not-found", step: "Reserve", code: 'src/booking.tsx:31 · navigate("/profile")' } })
    expect(passed(flow, r)).toBe(false)
  })
  it("stops where a press changes nothing", async () => {
    const r = await playFlow(flow, fakeApp({ ...healthy, "/booking": { "I agree": snap("/booking", { sig: "agreed" }), Reserve: "same" } }))
    expect(r[2].broken).toMatchObject({ why: "no-change", step: "Reserve" })
  })
  it("stops where the app throws", async () => {
    const r = await playFlow(flow, fakeApp({ "/": { "Harbour Loft": "throw" } }))
    expect(r).toHaveLength(2)
    expect(r[1].broken?.why).toBe("error")
  })
  it("confirms a confirmation and goes on", async () => {
    const app = fakeApp({ "/": healthy["/"], "/booking": { "I agree": snap("/booking", { sig: "agreed" }), Reserve: snap("/booking", { dialog: true, alert: true, sig: "ask" }) } })
    ;(app as unknown as { confirm: PlayFrame["confirm"] }).confirm = async () => ({ found: true, after: snap("/profile") })
    const r = await playFlow(flow, app)
    expect(r[2]).toMatchObject({ ok: true })
    expect(r[2].presses[1]).toMatchObject({ confirmed: true, change: { kind: "confirm-asked" } })
  })
  it("names the code a step cites", () => {
    expect(codeOf(undefined)).toBeUndefined()
    expect(codeOf({ file: "a.tsx:12", call: "go()" })).toBe("a.tsx · go()")
  })
})
