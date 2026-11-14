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
