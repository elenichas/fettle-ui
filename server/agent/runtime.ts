/**
 * The design agent's runtime: one turn of the conversation is one run of headless Claude Code on the person's own
 * account, continuing the same session (--resume), with Fettle's tools as its only tools (an MCP server in this dev
 * server) and nothing else:
 *
 * - no built-in tools (--tools ""), and every one named again as disallowed: no shell, no files, no web;
 * - only Fettle's MCP server (--strict-mcp-config), only its tools allowed, anything else denied without asking;
 * - no user, project or local settings (--restricted, --setting-sources ""), so no hooks or permissions from them;
 * - an empty working folder of its own, outside any repo; the session's first message is checked: anything beyond
 *   Fettle's tools stops the turn before it acts.
 *
 * No tool sends to the repo or runs a command (tools.ts). The turn's words and tool calls reach the panel as they come.
 */
import { spawn, type ChildProcess } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { AgentContext, AgentItem } from "../../src/project/model/agent.ts"
import { AGENT_TOOLS } from "../../src/project/model/agent.ts"
import { loggedAi } from "../ai.ts"
import { isPage } from "../page-draft.ts"
import { root, stateDir } from "../paths.ts"
import type { LoadedProject } from "../projects.ts"
import { startScreenServer } from "../studies/mcp.ts"
import { DENIED_BUILTINS, agentEnv } from "../studies/lockdown.ts"
import { AGENT_SYSTEM, contextBlock, sinceBlock } from "./prompt.ts"
import { type Conversation, readConversation, saveConversation } from "./store.ts"
import { callTool, currentCode, policyLines, readSpec, toolSchemas, type ToolCtx } from "./tools.ts"
import { stateLine, syncChanges, versionsNow } from "./versions.ts"

const SERVER_NAME = "fettle"
/** The tools that change the component, and what the frame says while one runs. */
const CHANGING: Record<string, string> = { autofix: "Running Autofix", edit: "Editing it", write_code: "Writing a new version", undo: "Undoing its change" }

export const ALLOWED = AGENT_TOOLS.map((t) => `mcp__${SERVER_NAME}__${t.name}`)
const TURN_TIMEOUT_MS = Number(process.env.CANVAS_AGENT_TIMEOUT_MS ?? 10 * 60_000)

/** The arguments for one turn. Exported for the test that holds the lockdown in place. */
export function turnArgs(o: { prompt: string; sessionId: string; resume: boolean; mcpConfigFile: string; model?: string }): string[] {
  return [
    "-p",
    o.prompt,
    ...(o.resume ? ["--resume", o.sessionId] : ["--session-id", o.sessionId]),
    ...(o.model ? ["--model", o.model] : []),
    "--tools",
    "",
    "--mcp-config",
    o.mcpConfigFile,
    "--strict-mcp-config",
    "--allowedTools",
    ...ALLOWED,
    "--disallowedTools",
    ...DENIED_BUILTINS,
    "--permission-mode",
    "dontAsk",
    "--restricted",
    "--setting-sources",
    "",
    "--system-prompt",
    AGENT_SYSTEM,
    // the brief and the tools as they are now, every turn: a conversation outlives a change to either (a new edit
    // action, a tool that takes more), and a recorded snapshot would keep the old ones
    "--system-prompt-snapshot",
    "off",
    "--output-format",
    "stream-json",
    "--verbose",
  ]
}

/** The session's first message must list only Fettle's tools and server. What is wrong, or null. */
export function checkTools(init: { tools?: unknown; mcp_servers?: unknown }): string | null {
  const tools = Array.isArray(init.tools) ? (init.tools as string[]) : null
  if (!tools) return "Claude Code did not say which tools the agent has."
  const extra = tools.filter((t) => !ALLOWED.includes(t))
  if (extra.length) return `The agent was given tools beyond Fettle's: ${extra.slice(0, 8).join(", ")}. It was stopped before doing anything.`
  const servers = Array.isArray(init.mcp_servers) ? (init.mcp_servers as Array<{ name?: string; status?: string }>) : []
  const others = servers.filter((s) => s.name !== SERVER_NAME)
  if (others.length) return `The agent was given other MCP servers: ${others.map((s) => s.name).join(", ")}. It was stopped before doing anything.`
  const ours = servers.find((s) => s.name === SERVER_NAME)
  if (!ours || ours.status !== "connected" || !tools.length) return "The agent could not reach Fettle's tools."
  return null
}

/** One MCP server for every conversation, started on first use (kept on globalThis through in-process restarts). */
const g = globalThis as { __canvasAgentMcp?: ReturnType<typeof startScreenServer>; __canvasAgentRuns?: Map<string, ChildProcess> }
const mcp = () => (g.__canvasAgentMcp ??= startScreenServer({ name: SERVER_NAME, instructions: "Fettle's tools for the component selected on the canvas: read it, look at it, and change it as a new version." }))
const runs = (g.__canvasAgentRuns ??= new Map())

export const isWorking = (project: string, entry: string) => runs.has(`${project}/${entry}`)
export function stopTurn(project: string, entry: string) {
  const child = runs.get(`${project}/${entry}`)
  if (child && child.exitCode === null) child.kill("SIGTERM")
  return !!child
}

type TurnOptions = {
  project: LoadedProject
  entry: string
  text: string
  context: AgentContext
  claudeBin: string
  /** this dev server's address */
  base: string
  /** the conversation changed: tell the panel */
  notify: (c: Conversation) => void
  /** a change was made: the canvas re-reads the component's versions */
  changed: () => void
}

/** Starts a turn. Resolves when it has started (the panel follows it by the notifications). */
export async function startTurn(o: TurnOptions): Promise<Conversation> {
  const { project: p, entry } = o
  const conv = readConversation(p.id, entry)
  if (isWorking(p.id, entry)) throw Object.assign(new Error("The agent is still working on your last message."), { status: 409 })
  const before = conv.context
  // the person may have undone, redone or changed it since: the agent's own cards say what is true now
  syncChanges(conv)
  conv.context = o.context
  conv.contextAt = new Date().toISOString()
  const push = (item: AgentItem) => {
    conv.items.push(item)
    saveConversation(conv)
    o.notify(conv)
  }
  conv.state = "working"
  conv.startedAt = new Date().toISOString()
  push({ kind: "you", text: o.text, at: conv.startedAt })

  // what it is told: everything, the first time; after that, what changed on the canvas and the message
  let prompt: string
  if (!conv.begun) {
    const code = await currentCode(p, entry, o.context)
    const { from } = await readSpec({ base: o.base, conv })
    const styling = isPage(p) ? "css" : (readStyling(p) ?? "tailwind")
    const spec = from === "built-in" ? "not in this build yet; read_spec gives the app's built-in list of issue types and what fixes each." : "read_spec gives every kind of problem and what can be done about it (by the rules, by you, by the person)."
    prompt = `${contextBlock(p, o.context, { code: code.code, codeFixed: code.fixed, codeWhy: code.why, policies: policyLines(p), spec, styling, versions: stateLine(versionsNow(p.id, entry), o.context.fixed) })}\n\n---\nThe person says:\n${o.text}`
  } else prompt = `${sinceBlock(o.context, before)}(${stateLine(versionsNow(p.id, entry), o.context.fixed)})\n\n${o.text}`

  const ctx: ToolCtx = { project: p, entry, conv, base: o.base, push, changed: o.changed }
  const server = await mcp()
  let toolsOk = false
  const { url, remove } = server.add({
    tools: toolSchemas(),
    call: async (name, args) => {
      if (!toolsOk) return { content: [{ type: "text", text: "Not ready." }], isError: true }
      const tool = name.replace(/^mcp__\w+__/, "")
      // the frame shows the agent at work only while it changes the component, not while it reads, looks or talks
      const doing = CHANGING[tool]
      if (!doing) return callTool(ctx, tool, args)
      conv.changing = doing
      saveConversation(conv)
      o.notify(conv)
      try {
        return await callTool(ctx, tool, args)
      } finally {
        conv.changing = undefined
        saveConversation(conv)
        o.notify(conv)
      }
    },
  })
  const conf = fs.mkdtempSync(path.join(os.tmpdir(), "fettle-design-agent-"))
  const confFile = path.join(conf, "mcp.json")
  fs.writeFileSync(confFile, JSON.stringify({ mcpServers: { [SERVER_NAME]: { type: "http", url } } }))
  // its own empty folder, the same every turn: Claude Code finds the session to resume by it
  const work = path.join(stateDir, "agent", "work")
  fs.mkdirSync(work, { recursive: true })
  const args = turnArgs({ prompt, sessionId: conv.sessionId, resume: conv.begun, mcpConfigFile: confFile, model: process.env.CANVAS_AGENT_MODEL })

  const key = `${p.id}/${entry}`
  const finish = (error?: string) => {
    if (error) conv.items.push({ kind: "error", text: error, at: new Date().toISOString() })
    conv.state = error ? "error" : "idle"
    conv.changing = undefined
    runs.delete(key)
    remove()
    fs.rmSync(conf, { recursive: true, force: true })
    saveConversation(conv)
    o.notify(conv)
  }

  const child = spawn(o.claudeBin, args, { cwd: work, env: agentEnv(process.env), stdio: ["ignore", "pipe", "pipe"] })
  runs.set(key, child)
  saveConversation(conv)
  o.notify(conv)
  const said = new Set<string>()
  let stderr = ""
  let failed: string | undefined
  void loggedAi(p.id, "agent", `Design agent: ${o.context.title}`, () =>
    new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => ((failed = `The agent took longer than ${Math.round(TURN_TIMEOUT_MS / 60_000)} minutes, so it was stopped.`), child.kill("SIGTERM")), TURN_TIMEOUT_MS)
      let buf = ""
      child.stdout!.on("data", (d: Buffer) => {
        buf += d.toString()
        let i: number
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim()
          buf = buf.slice(i + 1)
          if (!line) continue
          let ev: Record<string, unknown>
          try {
            ev = JSON.parse(line)
          } catch {
            continue
          }
          if (ev.type === "system" && ev.subtype === "init") {
            const wrong = checkTools(ev as { tools?: unknown; mcp_servers?: unknown })
            if (wrong) {
              failed = wrong
              child.kill("SIGTERM")
            } else {
              toolsOk = true
              conv.begun = true
            }
          } else if (ev.type === "assistant") {
            const m = ev.message as { id?: string; content?: Array<{ type: string; text?: string }> }
            ;(m?.content ?? []).forEach((b, n) => {
              const k = `${m.id}/${n}`
              if (b.type === "text" && b.text?.trim() && !said.has(k)) {
                said.add(k)
                push({ kind: "agent", text: b.text.trim(), at: new Date().toISOString() })
              }
            })
          } else if (ev.type === "result") {
            if (typeof ev.total_cost_usd === "number") conv.costUsd = (conv.costUsd ?? 0) + ev.total_cost_usd
            if (ev.is_error && !failed) failed = String(ev.result ?? ev.subtype ?? "The agent stopped with an error.").slice(0, 400)
          }
        }
      })
      child.stderr!.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-2000)))
      child.on("error", (e) => (failed = `Claude Code could not start: ${e.message}`))
      child.on("close", (code, signal) => {
        clearTimeout(timeout)
        if (!failed && signal === "SIGTERM") failed = "Stopped."
        if (!failed && code !== 0) failed = (stderr.trim() || `Claude Code stopped (exit ${code}).`).slice(-400)
        // a session that never started cannot be resumed: the next message starts it again
        if (failed && !toolsOk) conv.begun = conv.begun && !/No conversation found/i.test(stderr)
        finish(failed === "Stopped." ? undefined : failed)
        if (failed && failed !== "Stopped.") reject(new Error(failed))
        else resolve()
      })
    }),
  ).catch(() => {})
  return conv
}

function readStyling(p: LoadedProject): string | undefined {
  try {
    return (JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "config.json"), "utf8")) as { autofix?: { styling?: string } }).autofix?.styling
  } catch {
    return undefined
  }
}
