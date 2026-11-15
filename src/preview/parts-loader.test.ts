import { describe, expect, it } from "vitest"
import { partsLoader, reasonOf, serverReason, UnloadableError } from "./parts-loader"

const errorPage = (message: string) => `<html><head><script type="module">\n  const error = ${JSON.stringify({ message, stack: "" })}\n  try { } catch {}\n</script></head></html>`

describe("parts loader", () => {
  it("a file that fails breaks only its own components", async () => {
    const { failed, load, pick } = partsLoader()
    const good = await load("ui/button.tsx", async () => ({ Button: () => null }))
    const bad = await load("ui/avatar.tsx", async () => {
      throw new Error("database URL missing")
    })
    expect(pick(good, "ui/button.tsx", "Button")).toBe(good.Button)
    expect(failed).toEqual({ "ui/avatar.tsx": "database URL missing" })
    const Avatar = pick(bad, "ui/avatar.tsx", "Avatar") as () => null
    expect(() => Avatar()).toThrow(UnloadableError)
    expect(() => Avatar()).toThrow("Avatar comes from ui/avatar.tsx, which could not be loaded: database URL missing")
  })

  it("an export missing from a file that loaded stays undefined", async () => {
    const { load, pick } = partsLoader()
    const mod = await load("ui/card.tsx", async () => ({}))
    expect(pick(mod, "ui/card.tsx", "Card")).toBeUndefined()
  })

  it("reads the dev server's reason for a file it could not transform", async () => {
    const page = errorPage("Transform failed with 2 errors:\n\n[PARSE_ERROR] JSX expressions may not use the comma operator\n    ╭─[ x/avatar.tsx:57:10 ]\n    │\n 57 │ import")
    expect(serverReason(page)).toBe("Transform failed with 2 errors: [PARSE_ERROR] JSX expressions may not use the comma operator")
    const e = new TypeError("Failed to fetch dynamically imported module: http://localhost/x/avatar.tsx")
    expect(await reasonOf(e, async () => page)).toMatch(/PARSE_ERROR/)
  })

  it("keeps the browser's words for a loading hiccup, so the frame retries", async () => {
    const e = new TypeError("Failed to fetch dynamically imported module: http://localhost/x/avatar.tsx")
    expect(await reasonOf(e, async () => "export const Avatar = 1")).toBe(e.message)
    expect(await reasonOf(new Error("boom"))).toBe("boom")
  })
})
