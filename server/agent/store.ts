/**
 * The design agent's conversations on disk: one per component or screen, in <state>/agent/<project>/<entry>/
 * (conversation.json, the code of each version it made, and the pictures it looked at). Kept through restarts.
 */
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import type { AgentContext, AgentItem, AgentState } from "../../src/project/model/agent.ts"
import { stateDir } from "../paths.ts"

export type Conversation = {
  project: string
  entry: string
  /** Claude Code's session: the conversation continues across messages (--resume) */
  sessionId: string
  /** whether Claude Code has the session yet (the first message starts it) */
  begun: boolean
  state: AgentState
  items: AgentItem[]
  /** the last context the panel sent: what the agent was told, and what it is told changed since */
  context?: AgentContext
  /** when the panel last sent it */
  contextAt?: string
  /** the open findings when the agent last changed it, and when: what its change made new */
  beforeChange?: string[]
  lastChangeAt?: number
  /** a change tool in progress: what it is doing ("Running Autofix") */
  changing?: string
  costUsd?: number
  startedAt?: string
}

const agentDir = (project: string, entry: string) => path.join(stateDir, "agent", project, entry)
const file = (project: string, entry: string) => path.join(agentDir(project, entry), "conversation.json")

const fresh = (project: string, entry: string): Conversation => ({ project, entry, sessionId: crypto.randomUUID(), begun: false, state: "idle", items: [] })

/** Conversations in memory (and on globalThis, so an in-process restart of the dev server keeps them). */
const g = globalThis as { __canvasAgent?: Map<string, Conversation> }
const open = (g.__canvasAgent ??= new Map())

export function readConversation(project: string, entry: string): Conversation {
  const k = `${project}/${entry}`
  const had = open.get(k)
  if (had) return had
  let c: Conversation
  try {
    c = JSON.parse(fs.readFileSync(file(project, entry), "utf8")) as Conversation
    // a turn that was running when the process stopped did not finish
    if (c.state === "working") {
      c.changing = undefined
      c.state = "error"
      c.items.push({ kind: "error", text: "The dev server restarted while the agent was working, so it stopped. Send your message again.", at: new Date().toISOString() })
    }
  } catch {
    c = fresh(project, entry)
  }
  open.set(k, c)
  return c
}

export function saveConversation(c: Conversation) {
  fs.mkdirSync(agentDir(c.project, c.entry), { recursive: true })
  const f = file(c.project, c.entry)
  fs.writeFileSync(`${f}.tmp`, JSON.stringify(c, null, 2))
  fs.renameSync(`${f}.tmp`, f)
}

/** A new conversation: the old one's folder goes (its versions stay in the component's history). */
export function resetConversation(project: string, entry: string): Conversation {
  fs.rmSync(agentDir(project, entry), { recursive: true, force: true })
  const c = fresh(project, entry)
  open.set(`${project}/${entry}`, c)
  return c
}

/** The code of a version the agent made, kept so it can be used again after it was undone. */
export const keptCode = (project: string, entry: string, id: string) => path.join(agentDir(project, entry), "versions", `${id}.txt`)
export const shotFile = (project: string, entry: string, name: string) => path.join(agentDir(project, entry), "shots", name)
