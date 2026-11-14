import { describe, expect, it } from "vitest"
import { requestInit } from "./request-init"

const text = async (i: RequestInit) => (i.body ? new TextDecoder().decode(i.body as ArrayBuffer) : undefined)

describe("requestInit (N01)", () => {
  it("keeps a Request's method, body and headers", async () => {
    const req = new Request("http://x/api/search", { method: "POST", body: JSON.stringify({ q: "milos" }), headers: { "Content-Type": "application/json" } })
    const i = await requestInit(req)
    expect(i.method).toBe("POST")
    expect(await text(i)).toBe('{"q":"milos"}')
    expect(new Headers(i.headers).get("content-type")).toBe("application/json")
  })
  it("lets init override the Request, as fetch(request, init) does", async () => {
    const req = new Request("http://x/api/search", { method: "POST", body: "a" })
    const i = await requestInit(req, { method: "PUT", body: "b" })
    expect(i.method).toBe("PUT")
    expect(i.body).toBe("b")
  })
  it("sends no body for GET, or for a POST without one", async () => {
    expect((await requestInit(new Request("http://x/api/a"))).body).toBeUndefined()
    expect((await requestInit(new Request("http://x/api/a", { method: "POST" }))).body).toBeUndefined()
  })
  it("leaves the original Request readable", async () => {
    const req = new Request("http://x/api/a", { method: "POST", body: "z" })
    await requestInit(req)
    expect(await req.text()).toBe("z")
  })
})
