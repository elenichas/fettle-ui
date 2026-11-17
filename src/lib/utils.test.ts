import { describe, expect, it } from "vitest"
import { cn } from "./utils"

describe("cn", () => {
  it("knows the theme's text sizes are sizes, not colours", () => {
    expect(cn("text-primary text-ui")).toBe("text-primary text-ui")
    expect(cn("text-danger", "text-2xs")).toBe("text-danger text-2xs")
    expect(cn("text-sm", "text-md")).toBe("text-md")
    expect(cn("text-ui", "text-xs")).toBe("text-xs")
  })
  it("knows the theme's colours are colours", () => {
    expect(cn("bg-primary", "bg-incoming")).toBe("bg-incoming")
    expect(cn("text-danger", "text-success")).toBe("text-success")
  })
})
