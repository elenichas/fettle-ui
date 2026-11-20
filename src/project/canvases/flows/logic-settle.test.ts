import { describe, expect, it } from "vitest"
import { fromBrowser, settle, settledProblems } from "./logic-settle"

const AT = "2026-11-20T10:00:00.000Z"

describe("settling logic findings", () => {
  it("moves what this browser had as Fine as it is into Settled, once, as intentional", () => {
    expect(fromBrowser('["dead-end:a","inert:b"]', AT)).toEqual({
      "dead-end:a": { reason: "intentional", note: "Fine as it is (moved from this browser)", at: AT },
      "inert:b": { reason: "intentional", note: "Fine as it is (moved from this browser)", at: AT },
    })
    expect(fromBrowser(null, AT)).toEqual({})
    expect(fromBrowser("not json", AT)).toEqual({})
    expect(fromBrowser('{"a":1}', AT)).toEqual({})
  })
  it("settles with a reason and opens again", () => {
    const one = settle({}, "x", { reason: "filed", url: "https://example.com/1" }, AT)
    expect(one).toEqual({ x: { reason: "filed", url: "https://example.com/1", at: AT } })
    expect(settle(one, "x", null, AT)).toEqual({})
  })
  it("checks the saved shape", () => {
    expect(settledProblems({ x: { reason: "intentional", at: AT } })).toEqual([])
    expect(settledProblems({ x: { reason: "fine", at: AT } })).toHaveLength(1)
    expect(settledProblems([])).toHaveLength(1)
  })
})
