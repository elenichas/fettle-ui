import { describe, expect, it } from "vitest"
import { AGENT_TOOLS } from "../../src/project/model/agent.ts"
import type { AgentContext, AgentItem } from "../../src/project/model/agent.ts"
import { ALLOWED, checkTools, turnArgs } from "./runtime.ts"
import { sinceBlock } from "./prompt.ts"
import { describeVersions, makerOf } from "./versions.ts"
import { callTool, lineDiff, toolSchemas, type ToolCtx } from "./tools.ts"
import type { Conversation } from "./store.ts"

const flag = (args: string[], f: string) => args[args.indexOf(f) + 1]

describe("the design agent's lockdown", () => {
  const args = turnArgs({ prompt: "hi", sessionId: "00000000-0000-4000-8000-000000000000", resume: false, mcpConfigFile: "/tmp/x.json" })
  it("has no built-in tools, only Fettle's MCP server and its tools, and asks nobody", () => {
    expect(flag(args, "--tools")).toBe("")
    expect(args).toContain("--strict-mcp-config")
    expect(args).toContain("--restricted")
    expect(flag(args, "--permission-mode")).toBe("dontAsk")
    expect(flag(args, "--setting-sources")).toBe("")
    for (const b of ["Bash", "Read", "Write", "Edit", "WebFetch", "Task"]) expect(args).toContain(b)
    expect(ALLOWED).toEqual(AGENT_TOOLS.map((t) => `mcp__fettle__${t.name}`))
  })
  it("starts a session the first time and continues it after", () => {
    expect(flag(args, "--session-id")).toMatch(/^0000/)
    expect(args).not.toContain("--resume")
    const again = turnArgs({ prompt: "and then", sessionId: "s", resume: true, mcpConfigFile: "/tmp/x.json" })
    expect(flag(again, "--resume")).toBe("s")
    expect(again).not.toContain("--session-id")
  })
  it("stops a session given anything beyond Fettle's tools", () => {
    const ok = { tools: ALLOWED, mcp_servers: [{ name: "fettle", status: "connected" }] }
    expect(checkTools(ok)).toBeNull()
    expect(checkTools({ ...ok, tools: [...ALLOWED, "Bash"] })).toMatch(/beyond Fettle's: Bash/)
    expect(checkTools({ ...ok, mcp_servers: [...ok.mcp_servers, { name: "github", status: "connected" }] })).toMatch(/other MCP servers: github/)
    expect(checkTools({ ...ok, mcp_servers: [{ name: "fettle", status: "failed" }] })).toMatch(/could not reach/)
  })
  it("gives Claude Code a schema for every tool the panel lists", () => {
    expect(toolSchemas().map((t) => t.name).sort()).toEqual(AGENT_TOOLS.map((t) => t.name).sort())
  })
})

describe("the design agent's tools", () => {
  const ctx = () => {
    const items: AgentItem[] = []
    const conv = { project: "p", entry: "e", sessionId: "s", begun: true, state: "working", items } as Conversation
    return { items, ctx: { project: { id: "p" }, entry: "e", conv, base: "http://127.0.0.1:1", push: (i: AgentItem) => items.push(i), changed: () => {} } as unknown as ToolCtx }
  }
  it("proposes options for the person to choose, lettered", async () => {
    const { items, ctx: c } = ctx()
    const r = await callTool(c, "propose", { intro: "Two ways", options: [{ title: "Darken the text", what: "ink-2 to ink" }, { title: "Lighten the surface", what: "chalk" }] })
    expect(r.isError).toBeFalsy()
    expect(items[0]).toMatchObject({ kind: "options", intro: "Two ways", options: [{ id: "A", title: "Darken the text" }, { id: "B" }] })
  })
  it("says what it cannot do, and why", async () => {
    const { items, ctx: c } = ctx()
    await callTool(c, "cannot", { asked: "Open a pull request", why: "Only you send to the repo.", instead: "Send to repo" })
    expect(items[0]).toMatchObject({ kind: "cannot", asked: "Open a pull request", instead: "Send to repo" })
  })
  it("has nothing to undo before it changed anything, and no tools it was not given", async () => {
    const { ctx: c } = ctx()
    expect((await callTool(c, "undo", {})).isError).toBe(true)
    const r = await callTool(c, "run_shell", { command: "ls" })
    expect(r).toMatchObject({ isError: true, content: [{ text: "There is no tool called run_shell." }] })
  })
})

describe("what the agent is told changed", () => {
  const c = (texts: string[], fixed = true): AgentContext => ({ id: "x", title: "X", fixed, findings: texts.map((text) => ({ text, level: "fail" })) })
  it("says what the canvas no longer finds and what is new", () => {
    const s = sinceBlock(c(["b", "c"]), c(["a", "b"], false))
    expect(s).toMatch(/2 open findings on the fix now/)
    expect(s).toMatch(/No longer found: a\./)
    expect(s).toMatch(/New: c\./)
  })
  it("says nothing when nothing changed", () => expect(sinceBlock(c(["a"]), c(["a"]))).toBe(""))
})

describe("what the agent is told about the versions", () => {
  it("knows who made each version from its label", () => {
    expect(makerOf("Original")).toBe("repo")
    expect(makerOf("Autofix")).toBe("rules")
    expect(makerOf("Edited by the agent")).toBe("agent")
    expect(makerOf("Agent: darker outline")).toBe("agent")
    expect(makerOf("Edited")).toBe("person")
    expect(makerOf("Named a control")).toBe("person")
  })
  it("says which version is shown, what was undone, and the visual edits", () => {
    const t = describeVersions({
      index: 1,
      versions: [
        { n: 1, label: "Original", by: "repo", at: "" },
        { n: 2, label: "Autofix", by: "rules", at: "" },
        { n: 3, label: "Agent: outline white/50", by: "agent", at: "" },
      ],
      visual: [],
    })
    expect(t).toMatch(/shows version 2 of 3: “Autofix”/)
    expect(t).toMatch(/2\. “Autofix”, by Autofix's rules  ← shown now/)
    expect(t).toMatch(/3\. “Agent: outline white\/50”, by you, the agent  \(undone/)
    expect(t).toMatch(/No visual edits/)
  })
})

describe("what a version changed", () => {
  it("lists the lines removed and added, without what both share", () => {
    expect(lineDiff("a\nb\nc\nd", "a\nB\nc\nd")).toEqual(["- b", "+ B"])
    expect(lineDiff("a\nb", "a\nb")).toEqual([])
  })
})
