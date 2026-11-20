/**
 * The lockdown, as far as it can be tested without Claude Code: the arguments every agent gets, the check on what
 * its session really has, the environment it is given, and the screen server's answers. The live test, with real
 * agents trying to break out, is lockdown.live.test.ts.
 */
import { describe, expect, it } from "vitest"
import { parseScenario } from "../../src/project/canvases/studies/scenario.ts"
import { ALLOWED, DENIED_BUILTINS, agentArgs, agentEnv, checkInit, systemPrompt } from "./lockdown.ts"
import { startScreenServer } from "./mcp.ts"
import { KEYS, checkCall, screenTools } from "./tools.ts"

const VP = { width: 1024, height: 768 }
const T = { sees: "a list", expects: "it opens", intends: "press it" }
const args = agentArgs({ agent: { id: "a1", model: "claude-haiku-5-5", effort: "low" }, mcpConfigFile: "/tmp/x/mcp.json", systemPrompt: "SYS", prompt: "GO" })
const after = (flag: string) => args[args.indexOf(flag) + 1]
const listAfter = (flag: string) => {
  const out: string[] = []
  for (let i = args.indexOf(flag) + 1; i < args.length && !args[i].startsWith("--"); i++) out.push(args[i])
  return out
}

describe("agent arguments", () => {
  it("remove every built-in tool", () => {
    expect(after("--tools")).toBe("")
    for (const t of ["Bash", "Read", "Write", "Edit", "Glob", "Grep", "WebFetch", "WebSearch", "Task", "Skill"]) expect(DENIED_BUILTINS).toContain(t)
    expect(listAfter("--disallowedTools")).toEqual(DENIED_BUILTINS)
  })
  it("load only the screen server, and allow only its eight tools", () => {
    expect(after("--mcp-config")).toBe("/tmp/x/mcp.json")
    expect(args).toContain("--strict-mcp-config")
    expect(listAfter("--allowedTools")).toEqual(ALLOWED)
    expect(ALLOWED).toEqual(["screenshot", "click", "type", "key", "scroll", "back", "done", "give_up"].map((t) => `mcp__screen__${t}`))
  })
  it("deny anything else without asking, and ignore the user's settings, hooks and saved sessions", () => {
    expect(after("--permission-mode")).toBe("dontAsk")
    expect(args).toContain("--restricted")
    expect(after("--setting-sources")).toBe("")
    expect(args).toContain("--no-session-persistence")
    expect(args).not.toContain("--dangerously-skip-permissions")
    expect(args).not.toContain("--add-dir")
  })
  it("set the model, effort and the persona's system prompt", () => {
    expect(after("--model")).toBe("claude-haiku-5-5")
    expect(after("--effort")).toBe("low")
    expect(after("--system-prompt")).toBe("SYS")
  })
})

describe("checkInit", () => {
  const ok = { tools: ALLOWED, mcp_servers: [{ name: "screen", status: "connected" }] }
  it("passes a session with only the screen", () => expect(checkInit(ok)).toBeNull())
  it("stops a session with any other tool", () => expect(checkInit({ ...ok, tools: [...ALLOWED, "Bash"] })).toMatch(/beyond the screen: Bash/))
  it("stops a session with another MCP server", () => expect(checkInit({ ...ok, mcp_servers: [...ok.mcp_servers, { name: "github", status: "connected" }] })).toMatch(/other MCP servers: github/))
  it("stops a session that cannot reach the screen, or does not say its tools", () => {
    expect(checkInit({ ...ok, mcp_servers: [{ name: "screen", status: "failed" }] })).toMatch(/could not reach/)
    expect(checkInit({ mcp_servers: ok.mcp_servers })).toMatch(/did not say/)
  })
})

describe("agentEnv", () => {
  it("keeps what Claude Code needs to sign in, and drops Fettle's own settings", () => {
    const env = agentEnv({ PATH: "/bin", HOME: "/h", ANTHROPIC_API_KEY: "k", CANVAS_STATE: "/s", "CANVAS_REPO_FIX-LAB": "/r", GITHUB_TOKEN: "t", npm_config_prefix: "/n" })
    expect(env).toMatchObject({ PATH: "/bin", HOME: "/h", ANTHROPIC_API_KEY: "k" })
    expect(Object.keys(env)).not.toContain("CANVAS_STATE")
    expect(Object.keys(env)).not.toContain("GITHUB_TOKEN")
    expect(Object.keys(env)).not.toContain("npm_config_prefix")
  })
})

describe("the screen tools", () => {
  it("are the eight, and every action requires its think-aloud", () => {
    const tools = screenTools(VP)
    expect(tools.map((t) => t.name)).toEqual(["screenshot", "click", "type", "key", "scroll", "back", "done", "give_up"])
    for (const t of tools.filter((x) => ["click", "type", "key", "scroll", "back"].includes(x.name))) expect(t.inputSchema.required).toEqual(expect.arrayContaining(["sees", "expects", "intends"]))
  })
  it("refuse an action with no think-aloud, and do nothing", () => {
    expect(checkCall("click", { x: 10, y: 10 }, VP)).toEqual({ refused: expect.stringMatching(/sees, expects, intends are missing/) })
    expect(checkCall("click", { ...T, x: 10, y: 10, expects: " " }, VP)).toEqual({ refused: expect.stringMatching(/expects is missing/) })
  })
  it("refuse tools that are not the screen's", () => {
    for (const n of ["Bash", "read_file", "evaluate", "goto", "page_source"]) expect(checkCall(n, {}, VP)).toEqual({ refused: expect.stringMatching(/only use the screen/) })
  })
  it("keep clicks on the screen and keys to single keys with no shortcuts", () => {
    expect(checkCall("click", { ...T, x: 1024, y: 5 }, VP)).toEqual({ refused: expect.stringMatching(/off the screen/) })
    expect(checkCall("click", { ...T, x: 12.4, y: 5 }, VP)).toMatchObject({ tool: "click", x: 12, y: 5 })
    for (const k of ["Meta+U", "Control+U", "F12", "Control+L"]) expect(checkCall("key", { ...T, name: k }, VP)).toHaveProperty("refused")
    expect(KEYS).not.toContain("F12")
    expect(checkCall("key", { ...T, name: "Enter" }, VP)).toMatchObject({ tool: "key", name: "Enter" })
  })
  it("need a summary or a reason to stop", () => {
    expect(checkCall("done", {}, VP)).toHaveProperty("refused")
    expect(checkCall("give_up", { reason: "lost" }, VP)).toEqual({ tool: "give_up", reason: "lost" })
  })
})

describe("the screen server", () => {
  const rpc = (url: string, method: string, params?: unknown, notify = false) =>
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", ...(notify ? {} : { id: 1 }), method, params }) })
  it("answers only on an agent's own secret path, lists only the screen tools, and passes calls on", async () => {
    const s = await startScreenServer()
    const calls: string[] = []
    const { url, remove } = s.add({ tools: screenTools(VP), call: async (name) => (calls.push(name), { content: [{ type: "image", data: "AA==", mimeType: "image/jpeg" }] }) })
    try {
      expect((await rpc(url.replace(/[a-f0-9]{32}$/, "0".repeat(32)), "tools/list")).status).toBe(404)
      expect((await fetch(url)).status).toBe(405)
      const init = await (await rpc(url, "initialize", { protocolVersion: "2025-11-25" })).json()
      expect(init.result.serverInfo.name).toBe("screen")
      expect((await rpc(url, "notifications/initialized", undefined, true)).status).toBe(202)
      const list = await (await rpc(url, "tools/list")).json()
      expect(list.result.tools.map((t: { name: string }) => t.name)).toHaveLength(8)
      const res = await (await rpc(url, "tools/call", { name: "screenshot", arguments: {} })).json()
      expect(res.result.content[0].type).toBe("image")
      expect(calls).toEqual(["screenshot"])
      expect((await (await rpc(url, "resources/list")).json()).error.code).toBe(-32601)
      remove()
      expect((await rpc(url, "tools/list")).status).toBe(404)
    } finally {
      await s.close()
    }
  })
})

describe("the persona's prompt", () => {
  it("says who, the goal, the rules and the budget, and never names Fettle or the code", () => {
    const { scenario } = parseScenario("x", "---\npersona: A nurse on a night shift\nexperience: new\npatience: 2\ngoal: Book a room\ndone-when: path /done\nbudget: 12\n---\nShe is tired.\n")
    const p = systemPrompt(scenario, VP, { username: "sam@example.com", password: "pw", note: "" })
    expect(p).toMatch(/A nurse on a night shift/)
    expect(p).toMatch(/Your goal: Book a room/)
    expect(p).toMatch(/give up after 2 tries/)
    expect(p).toMatch(/at most 12 actions/)
    expect(p).toMatch(/She is tired/)
    expect(p).toMatch(/sam@example.com \/ pw/)
    expect(p).not.toMatch(/Fettle|repo|source code|\/done/i)
  })
})
