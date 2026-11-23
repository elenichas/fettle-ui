/**
 * The design agent: a conversation about one component or screen, with Fettle's tools and nothing else. Shared by the
 * agent's runtime (server/agent) and its panel (src/project/panel/agent-panel.tsx), so the tools the panel lists are
 * the tools the agent is given, described in the same words.
 *
 * What it can never do is not a tool: send to the repo, run commands, read or change files outside this component's
 * fix. Claude Code is started with no built-in tools at all (server/agent/runtime.ts), only these.
 */

export type AgentToolName = "read_spec" | "read_state" | "read_code" | "read_layers" | "read_library" | "autofix" | "edit" | "write_code" | "look" | "undo" | "propose" | "cannot"

export type AgentTool = {
  name: AgentToolName
  /** shown in the panel */
  label: string
  /** what it does, in a sentence: shown in the panel, and the start of what the agent is told */
  what: string
  /** changes the component (a new version on the canvas) */
  changes: boolean
}

export const AGENT_TOOLS: AgentTool[] = [
  { name: "read_spec", label: "Read the fix spec", what: "Every kind of problem Fettle knows, and what can be done about each: by Autofix's rules, by the agent, by hand, or by eye.", changes: false },
  { name: "read_state", label: "Read what the canvas shows", what: "What the panel shows now: which version is on the canvas, whether it differs from the repo, the open findings, what is fixed, and what is new since its last change. It waits for the canvas to re-check a change.", changes: false },
  { name: "read_code", label: "Read the code", what: "The component's code as the canvas shows it: its fix when there is one, else a copy of the repo's.", changes: false },
  { name: "read_layers", label: "Read the layers", what: "The elements the frame draws, as the Editor's Layers list has them: what each is and the selector the edit actions use for it.", changes: false },
  { name: "read_library", label: "Read the library and theme", what: "The app's own components (their props and code) and the theme's tokens, so what it writes looks like the app.", changes: false },
  { name: "look", label: "Look at the frame", what: "A picture of the component as the canvas draws it, at a width it chooses, the fix or the original.", changes: false },
  { name: "autofix", label: "Run Autofix", what: "The rules, as the Checks tab runs them: for one kind of problem, or everything they can fix. No AI in the change itself.", changes: true },
  { name: "edit", label: "Edit actions", what: "The Editor's own actions: change a fill, border, radius, spacing or text; add, move, duplicate or remove an element; switch a library button's variant.", changes: true },
  { name: "write_code", label: "Write a new version", what: "A new version of the component's code: from a few changed lines up to a full regeneration with the library's components.", changes: true },
  { name: "undo", label: "Undo its change", what: "Takes back the agent's own last change, while it is still the version on the canvas.", changes: false },
  { name: "propose", label: "Propose options", what: "Shows you two or three ways to fix it before changing anything, for you to choose from.", changes: false },
  { name: "cannot", label: "Say what it cannot do", what: "Tells you plainly when something is outside what it can do here, why, and what to do instead.", changes: false },
]

/** What it is never given, said in the panel. */
export const AGENT_NEVER = ["Send to repo: only you send, from Send to repo.", "Run commands or scripts.", "Change other components, the theme or any file in the repo (it reads the library and the theme, to write like them)."]

type AgentOption = { id: string; title: string; what: string }

export type AgentItem =
  | { kind: "you"; text: string; at: string }
  | { kind: "agent"; text: string; at: string }
  /** a tool it used that changed nothing: reading, looking */
  | { kind: "tool"; tool: AgentToolName; summary: string; ok: boolean; at: string; /** a picture it looked at: GET /__canvas/agent/shot?… */ shot?: string }
  /** a change: one version in the component's history (version -1: visual edits only, kept outside the code) */
  | { kind: "change"; id: string; tool: AgentToolName; label: string; detail: string[]; version: number; /** the version's time in the history: tells it from one that replaced it */ versionAt?: string; at: string; undone?: boolean; /** kept, so the version can be used again */ kept?: boolean }
  | { kind: "options"; id: string; intro: string; options: AgentOption[]; at: string }
  | { kind: "cannot"; asked: string; why: string; instead?: string; at: string }
  | { kind: "error"; text: string; at: string }

export type AgentState = "idle" | "working" | "error"

/** One line of what the agent is given at the start, shown under "What the agent knows". */
export type AgentKnows = { label: string; detail: string; ok: boolean }

export type AgentView = {
  /** Claude Code is on this Mac */
  available: boolean
  state: AgentState
  items: AgentItem[]
  knows: AgentKnows[]
  /** each tool, and whether it works here now (edit actions need the editor; writing code a React component) */
  tools: Array<AgentTool & { available: boolean; why?: string }>
  /** what the agent is changing right now (a change tool in progress), for the cloud on the frame; none while it reads or talks */
  changing?: string
  costUsd?: number
  startedAt?: string
}

/** What the panel tells the agent about the component on screen: what only the canvas knows (its live checks). */
type AgentFinding = { text: string; level: string; check?: string; rule?: string; /** the spec's issue type, when one covers it */ issueType?: string; issueTitle?: string; route?: string; policies?: string[] }
export type AgentContext = {
  /** the entry's id on the canvas (its draft key is what the server files it under) */
  id: string
  title: string
  where?: string
  /** "component" or "screen", and what changing it reaches */
  scope?: { kind: string; text: string }
  findings: AgentFinding[]
  /** what the Checks tab lists as fixed: open on the repo's version, gone on the fix */
  fixedFindings?: AgentFinding[]
  /** whether the canvas shows a fix (a draft) */
  fixed: boolean
  /** when the canvas last checked the version shown (ms): findings are as of then */
  checkedAt?: number
  /** design findings the changes made: open on the fix, not on the repo's version (Checks lists them; the live check, which measures the render, does not) */
  newDesign?: AgentFinding[]
  /**
   * The Edit tab's live check of the version on the canvas, visual edits included ("Checked as it changes"): what
   * fails, and what the edits made worse than the repo's version, by check and element. Present when it has changes.
   */
  editCheck?: { failing: number; /** failing on elements other components draw, by component: counted on them */ elsewhere?: Record<string, number>; warnings: number; fixed: number; /** which: "<check> on <element>" */ gone?: string[]; at?: number; worse: Array<{ check: string; what: string; value?: string; owner?: string }>; visualEdits: number }
  theme?: string
  /** the preview pages the canvas draws it in (same origin), for the agent to look at, and the frame's width */
  frames?: { original?: string; fix?: string; width?: number }
  /** the issue types the app knows, for when the spec is not there yet (from src/project/fixes/issues.ts) */
  issueTypes?: Array<{ id: string; title: string; route: string; policies: string[]; byHand?: boolean }>
}
