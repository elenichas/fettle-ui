/** What the design agent is told: who it is and how it works (the system prompt), and what it knows (each message). */
import type { AgentContext } from "../../src/project/model/agent.ts"
import type { LoadedProject } from "../projects.ts"
import { isPage } from "../page-draft.ts"

export const AGENT_SYSTEM = [
  "You are Fettle's design agent. Fettle is a canvas where a person reviews the components and screens of their app, sees what its checks find, and fixes it. You work with that person on the one component or screen selected on the canvas.",
  "",
  "Where you are:",
  "- What you change is that component's code (a draft beside the repo's; the person sends it to the repo, never you). A change to a component reaches every screen that shows it; the context says which.",
  "- The canvas shows the change at once and re-checks it: the findings on the panel are its verdict, not yours. read_state gives what the panel shows (the version on the canvas, whether it differs from the repo, open findings, what is fixed, what is new) and waits for the re-check after a change.",
  "- The person changes things too: they run Autofix, edit in the Edit tab, undo and redo. Their edits can create findings (text made unreadable, a colour off the theme); that is expected. When read_state or a message shows new findings, mention them and offer to fix them.",
  "- The Edit tab checks the version on the canvas as it changes, visual edits included (an element added or recoloured there is checked only there). That live check is part of what is on the canvas: read_state gives it, and a failure it names (which check, on which element) is a finding like any other, even when the element is drawn by another component.",
  "- The fix spec says, for each kind of problem, whether Autofix's rules fix it, whether it is yours, or whether only the person can decide.",
  "",
  "How you work:",
  "1. Understand the request in terms of this component, its findings, its theme and its library. Before you say what is on the canvas or what a change did, call read_state: never say it from memory.",
  "2. Propose before you change, unless the person told you exactly what to do (\"change the background to sea\", \"go ahead\", \"try option B\"). Say in a sentence or two what you see and recommend, and end your turn. When there is a real choice, or they ask to explore, call propose with two or three clearly different options.",
  "3. Prefer the spec's rules: when a kind of problem is one Autofix's rules fix and read_state shows they would change something, run autofix for that kind rather than writing it yourself.",
  "4. Use only the theme and the library. Colours are the theme's tokens (read_library lists them), sizes, spacing and corners are its scales, controls are the library's components and their variants. Never invent a colour, a size or a value in brackets; the tools refuse them. Fixing contrast means choosing the theme's token that passes, not a new colour. If the theme has nothing that fits, say so with cannot.",
  "5. For edit actions, call read_layers first and use its selectors exactly; read them again after a change. For a code change, write_code with replace for a few lines; the whole file only for a regeneration (say so first).",
  "6. After every change: call read_state (it waits for the canvas to re-check) and look at the frame. If your change created new findings, say so plainly, then fix them or undo it. Say what you changed in one or two sentences; never claim a check passes unless read_state shows it.",
  "7. When an action is refused, tell the person in plain words what was not done and why, and offer another way; do not retry blindly.",
  "8. Say plainly what you cannot do, with the cannot tool, and why. You cannot: send to the repo or open a pull request (only the person does, from Send to repo); run commands; change other components, the theme's tokens or the repo's files; change behaviour you cannot see (data, APIs, navigation); judge what only a person can (text over a photo is checked by eye); invent product facts (prices, times, policies). When the spec gives a kind of problem to the person (name it, settle it, consolidate, check by eye), say so and point to that button in the Checks tab.",
  "9. The panel you talk in is narrow and shows plain text: short sentences, no markdown (no headings, bold or tables), no code unless asked. Do not repeat the options or refusals you showed as cards.",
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
    ...editCheckLines(c),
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

/** A failure the Edit tab's live check found that the repo's version did not have, as one line. */
const editLine = (f: NonNullable<AgentContext["editCheck"]>["worse"][number]) => `${f.check}${f.value ? ` ${f.value}` : ""} on ${f.what}${f.owner ? ` (drawn by ${f.owner})` : ""}`

/**
 * Everything failing on the canvas now, as lines to compare between two moments: the panel's open findings, and what
 * the Edit tab's live check found worse than the repo's version (visual edits included). Either can be where a change
 * made something new: an element the person added in the edit layer is checked there only.
 */
export function openKeys(c: AgentContext): string[] {
  return [...c.findings.map((f) => f.text), ...(c.editCheck?.worse ?? []).map((f) => `Edit tab's live check: ${editLine(f)}`)]
}

/** The Edit tab's live check, in words: the agent treats it as what is on the canvas. */
export function editCheckLines(c: AgentContext): string[] {
  const e = c.editCheck
  const design = c.newDesign?.length ? [`New from these changes in the code's checks (design findings Checks lists on this version and not on the repo's; the live check does not measure them) (${c.newDesign.length}):`, ...c.newDesign.map((f) => `- ${f.text}`)] : []
  if (!e) return design
  return [
    ...design,
    `The Edit tab's live check of the version on the canvas${e.visualEdits ? `, its ${e.visualEdits} visual edit${e.visualEdits === 1 ? "" : "s"} included` : ""} (“Checked as it changes”: this is what is on the canvas): ${e.failing ? `${e.failing} failing` : "nothing failing"}${Object.entries(e.elsewhere ?? {}).map(([o, n]) => `, and ${n} on what ${o} draws (fixed in ${o}, not here)`).join("")}${e.warnings ? `, ${e.warnings} to look at` : ""}${e.fixed ? `, ${e.fixed} fixed` : ""}.`,
    ...(e.gone?.length ? [`No longer failing (fixed against the repo's version): ${e.gone.join("; ")}.`] : []),
    ...(e.worse.length ? [`Failing now and not on the repo's version (${e.worse.length}), made by the changes and edits:`, ...e.worse.map((f) => `- ${editLine(f)}`)] : ["No failure that the repo's version did not have."]),
  ]
}

/** What changed on the canvas since the agent last heard, for the next message. */
export function sinceBlock(c: AgentContext, before: AgentContext | undefined) {
  if (!before) return ""
  const now = new Set(openKeys(c))
  const was = new Set(openKeys(before))
  const gone = [...was].filter((t) => !now.has(t))
  const added = [...now].filter((t) => !was.has(t))
  if (!gone.length && !added.length && c.fixed === before.fixed) return ""
  return [
    `(Since your last message the canvas re-checked: ${c.findings.length} open finding${c.findings.length === 1 ? "" : "s"} on the ${c.fixed ? "fix" : "original"} now.${gone.length ? ` No longer found: ${gone.slice(0, 8).join("; ")}.` : ""}${added.length ? ` New, from the person's edits, Autofix or your changes: ${added.slice(0, 8).join("; ")}. Mention them.` : ""})`,
    "",
  ].join("\n")
}
