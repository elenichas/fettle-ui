/**
 * The screen server a study starts for its agents: MCP over HTTP on 127.0.0.1, one secret path per agent, and only
 * the screen tools. It speaks just enough of the protocol (initialize, tools/list, tools/call, ping) for Claude Code.
 */
import crypto from "node:crypto"
import http from "node:http"
import type { AddressInfo } from "node:net"

export type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string }
export type ToolResult = { content: Content[]; isError?: boolean }
export type Session = { tools: unknown[]; call: (name: string, args: unknown) => Promise<ToolResult> }

/** (The design agent starts one too, with its own name and instructions: server/agent/runtime.ts.) */
export async function startScreenServer(info: { name: string; instructions: string } = { name: "screen", instructions: "The browser window of the app you are testing." }) {
  const sessions = new Map<string, Session>()
  const server = http.createServer((req, res) => {
    const token = req.url?.match(/^\/mcp\/([a-f0-9]{32})$/)?.[1]
    const session = token ? sessions.get(token) : undefined
    if (!session) {
      res.statusCode = 404
      return res.end()
    }
    // no server-sent events: every answer comes back on its POST
    if (req.method !== "POST") {
      res.statusCode = 405
      res.setHeader("Allow", "POST")
      return res.end()
    }
    let body = ""
    req.on("data", (c) => (body += c))
    req.on("end", async () => {
      let msg: { id?: string | number; method?: string; params?: { name?: string; arguments?: unknown; protocolVersion?: string } }
      try {
        msg = JSON.parse(body)
      } catch {
        res.statusCode = 400
        return res.end()
      }
      // a notification: nothing to answer
      if (msg.id === undefined || msg.id === null) {
        res.statusCode = 202
        return res.end()
      }
      const reply = (payload: Record<string, unknown>) => {
        res.setHeader("Content-Type", "application/json")
        res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, ...payload }))
      }
      try {
        if (msg.method === "initialize")
          return reply({ result: { protocolVersion: msg.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: info.name, version: "1.0.0" }, instructions: info.instructions } })
        if (msg.method === "ping") return reply({ result: {} })
        if (msg.method === "tools/list") return reply({ result: { tools: session.tools } })
        if (msg.method === "tools/call") return reply({ result: await session.call(String(msg.params?.name ?? ""), msg.params?.arguments) })
        return reply({ error: { code: -32601, message: `Method not found: ${msg.method}` } })
      } catch (e) {
        return reply({ result: { content: [{ type: "text", text: `That did not work: ${String((e as Error).message ?? e).slice(0, 200)}` }], isError: true } })
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const port = (server.address() as AddressInfo).port
  return {
    /** A new agent's address. Its session ends with the server, or with remove(). */
    add(session: Session) {
      const token = crypto.randomBytes(16).toString("hex")
      sessions.set(token, session)
      return { url: `http://127.0.0.1:${port}/mcp/${token}`, remove: () => sessions.delete(token) }
    },
    close: () => new Promise<void>((resolve) => (server.closeAllConnections(), server.close(() => resolve()))),
  }
}
