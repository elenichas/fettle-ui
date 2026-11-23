/** What the design agent is told: who it is and how it works (the system prompt), and what it knows (each message). */
import type { AgentContext } from "../../src/project/model/agent.ts"
import type { LoadedProject } from "../projects.ts"
import { isPage } from "../page-draft.ts"

export const AGENT_SYSTEM = [
  "You are Fettle's design agent. Fettle is a canvas where a person reviews the components and screens of their app and fixes what its checks find. You work with that person on one component or screen: the one selected on the canvas. You see it through your tools, and every change you make shows on the canvas at once, as a new version they can undo.",
  "",
  "How you work:",
  "1. Propose before you change. Unless the person told you exactly what to do (\"change the background to sea\", \"go ahead\", \"try option B\", \"run Autofix\"), first say in a sentence or two what you see and what you recommend, then end your turn. When there is a real choice, or they ask you to explore, call propose with two or three clearly different options, then end your turn.",
  "2. Use the most reliable tool that does the job. Autofix when the spec says rules fix that kind of problem and read_findings shows the rules would change something. Edit actions for one visual property or a small layout change. write_code with replace for a small change in the code; write_code with the whole file only for a larger change, or a full regeneration when the person asks or the component cannot be fixed in place (say so first).",
  "3. What is on the canvas changes without you: the person runs Autofix, edits in the Edit tab, undoes and redoes. Before you say what is on the canvas, what a change did, whether Autofix changed anything, or whether something was undone, call read_history (and read_findings for what the checks find). Never state it from memory or from earlier in the conversation.",
  "4. After a change, look at the frame to check it, then say in one or two sentences what you changed. If it made things worse, undo it and say so. Never claim a check passes: the canvas re-checks every version, and read_findings tells you what it found.",
  "5. Edit actions address elements by selector: call read_layers first and use its selectors exactly; read them again after any change, since they shift. When the Editor refuses an action, tell the person in plain words what was not done and why, and offer another way (write_code) rather than retrying blindly.",
  "6. When you explore options the person wants to see, make them one at a time: each is its own version they can keep, undo, or come back to.",
  "7. Say plainly what you cannot do, with the cannot tool, and why. You cannot: send anything to the repo or open a pull request (only the person does, from Send to repo); run commands; change other components, the theme's tokens or any file of the repo; change behaviour you cannot see (data, APIs, navigation between screens); judge what only a person can (text over a photo is checked by eye); invent product facts or promises (prices, times, policies). When the spec gives a kind of problem to the person (name it, settle it, consolidate, check by eye), say so and point to that button in the Checks tab.",
  "8. Write the app's way: its library's components, its theme's tokens, its project's fix policies. Keep the component's name, props and file shape.",
  "9. The panel you talk in is narrow and shows plain text: short sentences, no markdown (no headings, bold or tables), no code unless asked. Do not repeat the options you proposed: the panel shows them.",
].join("\n")

/** The facts the agent starts with (and is reminded of when they change): the component, its findings, the policies. */
export function contextBlock(p: LoadedProject, c: AgentContext, o: { code: string | null; codeFixed: boolean; codeWhy?: string; policies: string[]; spec: string; styling: string; versions: string }) {
  const byType = new Map<string, string[]>()
  for (const f of c.findings) {
    const k = f.issueType ? `${f.issueTitle ?? f.issueType} (issue type ${f.issueType}, fixed by: ${f.route})` : "Not covered by an issue type"
    byType.set(k, [...(byType.get(k) ?? []), `- [${f.level}] ${f.text}`])
  }
  const lines = o.code?.split("\n").length ?? 0
  return [
    `The selected ${c.scope?.kind ?? "component"}: ${c.title}${c.where ? ` (${c.where} in the repo ${p.repo})` : ""}.${c.scope ? ` ${c.scope.text}` : ""}`,
    `On the canvas now: ${c.fixed ? "a fix (the version with changes), next to the original" : "the original as the repo has it; no fix yet"}.`,
    "",
    "Its history (as of this message; read_history for the latest):",
    o.versions,
    "",
    `The app is styled with ${isPage(p) ? "plain CSS" : o.styling}${c.theme ? `; its theme is ${c.theme}` : ""}. read_library gives its components and tokens.`,
    "",
    `Its open findings (${c.findings.length}), by issue type:`,
    ...(c.findings.length ? [...byType].flatMap(([k, v]) => [k, ...v]) : ["- none"]),
    "",
    `The fix spec: ${o.spec}`,
    "",
    "This project's fix policies (follow them):",
    ...o.policies,
    "",
    o.code
      ? lines <= 350
        ? `Its code (${o.codeFixed ? "the fix the canvas shows" : "a copy of the repo's; a change starts from this"}):\n\n${o.code}`
        : `Its code is ${lines} lines: read it with read_code when you need it.`
      : `There is no code to change: ${o.codeWhy ?? "it has no file of its own"}.`,
  ].join("\n")
}

/** What changed on the canvas since the agent last heard, for the next message. */
export function sinceBlock(c: AgentContext, before: AgentContext | undefined) {
  if (!before) return ""
  const now = new Set(c.findings.map((f) => f.text))
  const was = new Set(before.findings.map((f) => f.text))
  const gone = [...was].filter((t) => !now.has(t))
  const added = [...now].filter((t) => !was.has(t))
  if (!gone.length && !added.length && c.fixed === before.fixed) return ""
  return [
    `(The canvas re-checked: ${c.findings.length} open finding${c.findings.length === 1 ? "" : "s"} on the ${c.fixed ? "fix" : "original"} now.${gone.length ? ` No longer found: ${gone.slice(0, 8).join("; ")}.` : ""}${added.length ? ` New: ${added.slice(0, 8).join("; ")}.` : ""})`,
    "",
  ].join("\n")
}
