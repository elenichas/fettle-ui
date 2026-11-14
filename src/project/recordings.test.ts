import { describe, expect, it } from "vitest"
import { recordingName } from "../../vite.pagedraft"

describe("recorded API answers match the request (F10)", () => {
  it("keeps the old name for requests without a query", () => {
    expect(recordingName("GET", "api/dashboard")).toBe("GET_api_dashboard")
    expect(recordingName("get", "api/learning/definition")).toBe("GET_api_learning_definition")
  })
  it("gives each query its own recording, in any parameter order", () => {
    const active = recordingName("GET", "api/items", new URLSearchParams("status=active"))
    const archived = recordingName("GET", "api/items", new URLSearchParams("status=archived"))
    expect(active).not.toBe(archived)
    expect(recordingName("GET", "api/items", new URLSearchParams("a=1&b=2"))).toBe(recordingName("GET", "api/items", new URLSearchParams("b=2&a=1")))
  })
  it("ignores cache-busting parameters", () => {
    expect(recordingName("GET", "api/items", new URLSearchParams("_=1700000000"))).toBe("GET_api_items")
  })
})

// @ts-expect-error: a plain .mjs module of the onboarding scripts
import { recordingName as recorderName } from "../../scripts/onboard/setup.mjs"
describe("the recorder names recordings as the server reads them", () => {
  it("agrees with the server, queries included", () => {
    for (const [path, q] of [["api/dashboard", ""], ["/api/items", "status=active&page=2"], ["api/items", "_=1&status=archived"]] as const)
      expect((recorderName as typeof recordingName)("GET", path, new URLSearchParams(q))).toBe(recordingName("GET", path, new URLSearchParams(q)))
  })
})

import { recordingCandidates } from "../../vite.pagedraft"
// @ts-expect-error: a plain .mjs module of the onboarding scripts
import { exactRecordingName } from "../../scripts/onboard/setup.mjs"

describe("recordings that tell requests apart by body and by exact path", () => {
  it("two bodies to one URL each have their own recording, tried before the plain one", () => {
    const a = recordingCandidates("POST", "api/search", undefined, JSON.stringify({ q: "milos", page: 1 }))
    const b = recordingCandidates("POST", "api/search", undefined, JSON.stringify({ q: "paros", page: 1 }))
    expect(a[0]).toMatch(/^POST_api_search__body-[0-9a-f]{8}$/)
    expect(a[0]).not.toBe(b[0])
    expect(a.at(-1)).toBe("POST_api_search")
  })
  it("the same JSON in another key order is the same request", () => {
    const a = recordingCandidates("POST", "api/search", undefined, '{"q":"milos","page":1}')
    const b = recordingCandidates("POST", "api/search", undefined, '{"page":1,"q":"milos"}')
    expect(a[0]).toBe(b[0])
  })
  it("paths whose plain names clash have exact names of their own", () => {
    const a = recordingCandidates("GET", "a/b")
    const b = recordingCandidates("GET", "a_b")
    expect(a.at(-1)).toBe(b.at(-1))
    expect(a[0]).not.toBe(b[0])
  })
  it("the recorder's exact name is the one the server looks for", () => {
    const search = new URLSearchParams("status=active&_=123")
    expect(exactRecordingName("GET", "/api/items", search)).toBe(recordingCandidates("GET", "api/items", search)[0])
  })
  it("a GET without a body still finds its plain recording", () => {
    expect(recordingCandidates("GET", "api/items")).toEqual([expect.stringMatching(/^GET_api_items~[0-9a-f]{8}$/), "GET_api_items"])
  })
})
