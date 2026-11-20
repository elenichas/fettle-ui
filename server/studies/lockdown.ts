/**
 * How a study agent is shut in, so it can only see and use the app's screen, never Fettle, code, the page source or a
 * shell. Every layer, each enough on its own for its part:
 *
 * 1. No built-in tools at all (--tools ""): no Bash, Read, Write, Edit, Glob, Grep, WebFetch, WebSearch, Task, Skill.
 * 2. Those named again in --disallowedTools, in case a later Claude Code turns one back on.
 * 3. Only our screen server (--mcp-config + --strict-mcp-config): the user's own MCP servers are not loaded.
 * 4. Only the screen tools allowed (--allowedTools), and --permission-mode dontAsk: anything else is denied, never asked.
 * 5. --restricted and --setting-sources "": no user, project or local settings, so no hooks or permissions from them.
 * 6. An empty working folder outside any repo, no session saved, and a system prompt that sets the persona and rules.
 * 7. At run time: the session's first message lists its tools and MCP servers. Anything beyond the screen stops the
 *    agent before its first action (checkInit).
 * 8. The screen server itself only answers the eight screen tools, and returns pictures and the address bar, never
 *    the page's text or code.
 */
import { EXPERIENCE_LABEL, type Scenario } from "../../src/project/canvases/studies/scenario.ts"
import type { AgentSpec } from "../../src/project/canvases/studies/run.ts"
import { SERVER_NAME, TOOL_NAMES, qualified } from "./tools.ts"

/** Built-in tools named again as disallowed (belt and braces: --tools "" already removes them all). */
export const DENIED_BUILTINS = ["Bash", "BashOutput", "KillShell", "PowerShell", "Read", "Write", "Edit", "MultiEdit", "NotebookEdit", "Glob", "Grep", "LS", "WebFetch", "WebSearch", "Task", "Agent", "Skill", "SlashCommand", "TodoWrite", "ToolSearch", "ListMcpResourcesTool", "ReadMcpResourceTool", "ExitPlanMode", "EnterWorktree", "Monitor"]

export const ALLOWED = TOOL_NAMES.map(qualified)

export function mcpConfig(url: string) {
  return { mcpServers: { [SERVER_NAME]: { type: "http", url } } }
}

export function agentArgs(o: { agent: AgentSpec; mcpConfigFile: string; systemPrompt: string; prompt: string }): string[] {
  return [
    "-p",
    o.prompt,
    "--model",
    o.agent.model,
    "--effort",
    o.agent.effort,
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
    "--no-session-persistence",
    "--system-prompt",
    o.systemPrompt,
    "--output-format",
    "stream-json",
    "--verbose",
  ]
}

/** The environment for the agent's process: what Claude Code needs to sign in, and nothing of Fettle's. */
export function agentEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {}
  for (const [k, v] of Object.entries(env)) if (/^(PATH|HOME|USER|LOGNAME|SHELL|TMPDIR|LANG|LC_\w+|TERM|ANTHROPIC_\w+|CLAUDE_CONFIG_DIR|CLAUDE_CODE_USE_\w+|AWS_\w+|GOOGLE_\w+|CLOUD_ML_REGION|HTTPS?_PROXY|NO_PROXY)$/i.test(k)) out[k] = v
  out.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = "1"
  return out
}

/**
 * The session's init message: its tools must be exactly the screen tools, and its MCP servers only ours. Returns
 * what is wrong, or null.
 */
export function checkInit(init: { tools?: unknown; mcp_servers?: unknown }): string | null {
  const tools = Array.isArray(init.tools) ? (init.tools as string[]) : null
  if (!tools) return "Claude Code did not say which tools the agent has."
  const extra = tools.filter((t) => !ALLOWED.includes(t))
  if (extra.length) return `The agent had tools beyond the screen: ${extra.slice(0, 8).join(", ")}.`
  const servers = Array.isArray(init.mcp_servers) ? (init.mcp_servers as Array<{ name?: string; status?: string }>) : []
  const others = servers.filter((s) => s.name !== SERVER_NAME)
  if (others.length) return `The agent had other MCP servers: ${others.map((s) => s.name).join(", ")}.`
  const screen = servers.find((s) => s.name === SERVER_NAME)
  if (!screen || screen.status !== "connected" || !tools.length) return "The agent could not reach the screen."
  return null
}

const patienceText = (n: number) => (n <= 1 ? "You have no patience: if something does not work the first time, you stop." : `You give up after ${n} tries in a row that change nothing.`)

export function systemPrompt(s: Scenario, viewport: { width: number; height: number }, account?: { username: string; password: string; note: string }) {
  const lines = [
    "You are taking part in a usability study of a web app. You play a person using it.",
    "",
    `Who you are: ${s.persona}. ${EXPERIENCE_LABEL[s.experience]}. ${patienceText(s.patience)}`,
    `Your goal: ${s.goal}`,
    ...(s.notes.trim() ? ["", `More about you and the task: ${s.notes.trim()}`] : []),
    ...(account?.username
      ? ["", `If the app asks you to sign in, use this test account: ${account.username}${account.password ? ` / ${account.password}` : ""}.${account.note ? ` ${account.note}` : ""}`]
      : []),
    "",
    "How the study works:",
    `- You see the app only as screenshots of a browser window, ${viewport.width}×${viewport.height} pixels, with the current address under it. You use it like a person: you click points on the screen, type, press keys, scroll and go back.`,
    "- You cannot see the page's code or text other than on the screen, and you have no other tools. Do not try to inspect, debug or fix anything: just use the app.",
    "- Like any participant in a usability test, you say out loud what you notice as you go: every action has fields for what you notice on the screen, what you expect the action to do, and what you are doing. Keep them short and say so when something is unclear or surprising.",
    `- You have at most ${s.budget} actions.`,
    "- When the screen shows you reached the goal, call done with a short summary. If you cannot reach it, or you would give up now as this person, call give_up with the reason. Do not call done unless the screen shows it worked.",
    "- Start by taking a screenshot.",
  ]
  return lines.join("\n")
}

export const FIRST_PROMPT = "The app is open in the browser. Begin the study: take a screenshot."
