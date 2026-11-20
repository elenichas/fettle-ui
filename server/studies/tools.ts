/**
 * The only tools a study agent has: the screen. Each action needs its think-aloud (what the agent sees, what it expects,
 * what it will do), and a call without it is refused before anything happens. No tool returns the page's text, code
 * or structure: actions return a screenshot and the address bar, as a person would see them.
 */
import type { Think, ToolName } from "../../src/project/canvases/studies/run.ts"

/** Keys an agent may press: one at a time, no shortcuts (so no view-source, no devtools, no address bar). */
export const KEYS = ["Enter", "Tab", "Escape", "Backspace", "Delete", "Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"] as const

const think = {
  sees: { type: "string", description: "What you notice on the screen now, in a sentence or two." },
  expects: { type: "string", description: "What you expect this action to do." },
  intends: { type: "string", description: "What you are doing, and what for." },
}
const thinkKeys = ["sees", "expects", "intends"]
const schema = (props: Record<string, unknown>, required: string[]) => ({ type: "object", properties: props, required, additionalProperties: false })

export function screenTools(viewport: { width: number; height: number }) {
  const w = viewport.width
  const h = viewport.height
  return [
    { name: "screenshot", description: "Look at the screen. Returns a picture of the browser window only.", inputSchema: schema({}, []) },
    {
      name: "click",
      description: `Press a point on the screen with the mouse. x and y are pixels from the top left of the screenshot (0–${w - 1}, 0–${h - 1}). Returns the screen after the click.`,
      inputSchema: schema({ ...think, x: { type: "integer", minimum: 0, maximum: w - 1 }, y: { type: "integer", minimum: 0, maximum: h - 1 } }, [...thinkKeys, "x", "y"]),
    },
    { name: "type", description: "Type text into whatever has the focus (click a field first). Returns the screen after typing.", inputSchema: schema({ ...think, text: { type: "string", maxLength: 500 } }, [...thinkKeys, "text"]) },
    { name: "key", description: `Press one key: ${KEYS.join(", ")}. Returns the screen after.`, inputSchema: schema({ ...think, name: { type: "string", enum: [...KEYS] } }, [...thinkKeys, "name"]) },
    {
      name: "scroll",
      description: "Scroll the page under the middle of the screen by dx, dy pixels (positive dy scrolls down). Returns the screen after.",
      inputSchema: schema({ ...think, dx: { type: "integer", minimum: -3000, maximum: 3000 }, dy: { type: "integer", minimum: -3000, maximum: 3000 } }, [...thinkKeys, "dx", "dy"]),
    },
    { name: "back", description: "Press the browser's Back button. Returns the screen after.", inputSchema: schema({ ...think }, thinkKeys) },
    { name: "done", description: "Say you reached the goal. Only when the screen shows it.", inputSchema: schema({ summary: { type: "string", description: "What you did and what on the screen shows it worked." } }, ["summary"]) },
    { name: "give_up", description: "Say you are stopping without reaching the goal, as this person would.", inputSchema: schema({ reason: { type: "string", description: "Why you are stopping." } }, ["reason"]) },
  ]
}
export const TOOL_NAMES: ToolName[] = ["screenshot", "click", "type", "key", "scroll", "back", "done", "give_up"]
/** The tool names as Claude Code knows them: mcp__<server>__<tool>. */
export const SERVER_NAME = "screen"
export const qualified = (t: string) => `mcp__${SERVER_NAME}__${t}`

export type Call =
  | { tool: "screenshot" }
  | { tool: "click"; think: Think; x: number; y: number }
  | { tool: "type"; think: Think; text: string }
  | { tool: "key"; think: Think; name: (typeof KEYS)[number] }
  | { tool: "scroll"; think: Think; dx: number; dy: number }
  | { tool: "back"; think: Think }
  | { tool: "done"; summary: string }
  | { tool: "give_up"; reason: string }

/** A tool call → what to do, or why it is refused (nothing happens then). */
export function checkCall(name: string, args: unknown, viewport: { width: number; height: number }): Call | { refused: string } {
  if (!TOOL_NAMES.includes(name as ToolName)) return { refused: `There is no tool called ${name}. You can only use the screen.` }
  const a = (args && typeof args === "object" ? args : {}) as Record<string, unknown>
  const str = (k: string) => (typeof a[k] === "string" ? (a[k] as string).trim() : "")
  const int = (k: string) => (typeof a[k] === "number" && Number.isFinite(a[k]) ? Math.round(a[k] as number) : NaN)
  if (name === "screenshot") return { tool: "screenshot" }
  if (name === "done") return str("summary") ? { tool: "done", summary: str("summary").slice(0, 2000) } : { refused: "Say what shows you reached the goal (summary)." }
  if (name === "give_up") return str("reason") ? { tool: "give_up", reason: str("reason").slice(0, 2000) } : { refused: "Say why you are stopping (reason)." }
  const missing = thinkKeys.filter((k) => !str(k))
  if (missing.length) return { refused: `Every action needs what you notice, expect and are doing: ${missing.join(", ")} ${missing.length > 1 ? "are" : "is"} missing. Nothing was done.` }
  const t: Think = { sees: str("sees").slice(0, 2000), expects: str("expects").slice(0, 2000), intends: str("intends").slice(0, 2000) }
  if (name === "click") {
    const x = int("x")
    const y = int("y")
    if (!(x >= 0 && x < viewport.width && y >= 0 && y < viewport.height)) return { refused: `That point is off the screen: x is 0–${viewport.width - 1} and y is 0–${viewport.height - 1}. Nothing was done.` }
    return { tool: "click", think: t, x, y }
  }
  if (name === "type") return typeof a.text === "string" && a.text.length ? { tool: "type", think: t, text: a.text.slice(0, 500) } : { refused: "Give the text to type. Nothing was done." }
  if (name === "key") return KEYS.includes(a.name as (typeof KEYS)[number]) ? { tool: "key", think: t, name: a.name as (typeof KEYS)[number] } : { refused: `Press one of: ${KEYS.join(", ")}. Nothing was done.` }
  if (name === "scroll") {
    const dx = int("dx") || 0
    const dy = int("dy") || 0
    if (!dx && !dy) return { refused: "Give dx or dy to scroll by. Nothing was done." }
    return { tool: "scroll", think: t, dx: Math.max(-3000, Math.min(3000, dx)), dy: Math.max(-3000, Math.min(3000, dy)) }
  }
  return { tool: "back", think: t }
}
