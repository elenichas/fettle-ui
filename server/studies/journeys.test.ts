import { describe, expect, it } from "vitest"
import { altArgs, isMeasureKey } from "./journeys"

describe("making alternatives", () => {
  it("Claude Code may read the repo and write only in that journey's alternatives folder, with no shell or web", () => {
    const args = altArgs({ id: "arden", abs: "/repos/arden" }, "prepare", "the prompt")
    const allowed = args.slice(args.indexOf("--allowedTools") + 1, args.indexOf("--disallowedTools"))
    expect(allowed).toEqual(["Read(./**)", "Read(//repos/arden/**)", "Glob", "Write(src/projects/arden/alternatives/prepare/**)", "Edit(src/projects/arden/alternatives/prepare/**)"])
    expect(args.slice(args.indexOf("--disallowedTools") + 1)).toEqual(["Bash", "Grep", "WebFetch", "WebSearch"])
    expect(args.slice(0, 2)).toEqual(["-p", "the prompt"])
  })
  it("no other tools exist for it, nothing is asked, and no settings or MCP servers of the user's can widen it", () => {
    const args = altArgs({ id: "arden", abs: "/repos/arden" }, "prepare", "the prompt")
    expect(args[args.indexOf("--tools") + 1]).toBe("Read,Glob,Write,Edit")
    expect(args).toContain("--restricted")
    expect(args[args.indexOf("--permission-mode") + 1]).toBe("dontAsk")
    expect(args[args.indexOf("--setting-sources") + 1]).toBe("")
    expect(args).toContain("--strict-mcp-config")
  })
})

describe("measure keys", () => {
  it("are a journey or an alternative, at a phone's or a desktop's size", () => {
    expect(isMeasureKey("plan-a-stay@phone")).toBe(true)
    expect(isMeasureKey("alt:plan-a-stay/one-page@desktop")).toBe(true)
    expect(isMeasureKey("plan@tablet")).toBe(false)
    expect(isMeasureKey("../x@phone")).toBe(false)
  })
})
