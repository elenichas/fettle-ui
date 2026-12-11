/**
 * Alternative journeys: other ways to reach a journey's goal, proposed by AI as clickable prototypes made of the
 * app's own components and theme. AI proposes; it never judges. Each one is then measured on the canvas like the
 * journey itself, and checked with no AI against what the journey must keep (journey-metrics.ts: contractOf).
 *
 *   src/projects/<id>/alternatives/<flow>/<alt>.tsx   export default function Prototype()
 *   src/projects/<id>/alternatives/<flow>/<alt>.json  { title, idea, drive, keeps }
 *
 * A proposal is a mock-up: it is not wired to the app's data or logic, and the canvas says so wherever it shows one.
 */
import type { Flow } from "../flows/flows"
import type { Contract, JourneyTotals, StepMetric } from "./journey-metrics"

type AltMeta = {
  title: string
  /** One sentence: what changes, and why it should be easier. */
  idea: string
  /** The visible names of the controls to press, in order, from its first screen to its last. */
  drive: string[]
  /** How it keeps each thing the journey asks for. */
  keeps?: string
}
export type AltFile = AltMeta & { id: string; flow: string; file: string; made: string; problems: string[] }

export const isAltId = (s: string) => /^[a-z0-9][a-z0-9-]{0,40}$/.test(s)

/** A meta file as written: what is wrong with it, if anything (the canvas cannot measure it without a drive). */
export function altProblems(meta: unknown, hasCode: boolean, parse?: string | null): string[] {
  const out: string[] = []
  const m = meta as Partial<AltMeta> | null
  if (!m || typeof m !== "object") return ["Its .json file could not be read."]
  if (!m.title || typeof m.title !== "string") out.push("It has no title.")
  if (!Array.isArray(m.drive) || !m.drive.length || m.drive.some((s) => typeof s !== "string" || !s.trim())) out.push("It does not say which controls to press (drive), so it cannot be measured.")
  if (!hasCode) out.push("Its prototype (.tsx) is missing.")
  if (parse) out.push(`Its prototype does not compile: ${parse}`)
  return out
}

/** What the agent is told about the journey: its steps, its numbers, what it must keep, and the code behind it. */
export type AltBrief = {
  flow: Flow
  /** Repo files of the components its screens are (from the scan), to read first. */
  files: Array<{ component: string; file: string }>
  contract: Contract
  phone?: { totals: JourneyTotals; steps: StepMetric[] }
  desktop?: { totals: JourneyTotals }
  count: number
  /** What the person asked for, if anything ("fewer steps", "one page"). */
  ask?: string
}

const line = (s: StepMetric) =>
  `  ${s.n}. on “${s.on || "?"}” press “${s.name}” → ${s.to}${s.fields ? `; fills ${s.fields} field${s.fields === 1 ? "" : "s"} (${s.typed} characters)` : ""}${s.scrolled ? "; scrolls first" : ""}; ${s.choices} controls on screen; ${s.words} words; ${s.small ? `target ${s.size}px (small)` : `target ${s.size}px`}; thumb: ${s.zone}`

export function altPrompt(projectId: string, b: AltBrief): string {
  const dir = `src/projects/${projectId}/alternatives/${b.flow.id}`
  const t = b.phone?.totals
  return [
    `You are a product designer. Propose ${b.count} different ways for a person to reach the goal of one journey in this app, each as a clickable prototype made only from the app's own components and theme.`,
    "",
    `Journey: “${b.flow.title}”. Goal: ${b.flow.goal}`,
    "Its screens, in order (title · repo component):",
    ...b.flow.screens.map((s, i) => `  ${i + 1}. ${s.title}${s.component ? ` · ${s.component}` : ""}${s.action ? ` (reached by pressing “${s.action}”)` : ""}`),
    "",
    ...(t && b.phone
      ? [
          "Measured on the app at a phone's size (no AI: replayed and measured):",
          ...b.phone.steps.map(line),
          `  Total: ${t.presses} presses, ${t.typed} characters typed, ${t.scrolls} scrolls, ${t.underMin} targets under 24px, ${t.underComfortable} under 44px, about ${t.seconds}s for an expert (Keystroke-Level Model).${t.noBack.length ? ` No way back on: ${t.noBack.join(", ")}.` : ""}`,
          ...(b.desktop ? [`  At a desktop's size: ${b.desktop.totals.presses} presses, pointer travel ${b.desktop.totals.travel}px, about ${b.desktop.totals.seconds}s.`] : []),
          "",
        ]
      : []),
    "What every alternative must keep (Fettle checks this on the prototype, with no AI, by these exact words):",
    ...(b.contract.asks.length ? b.contract.asks.map((a) => `  - it asks for “${a}” (a field, or a group of choices, labelled with these words: a heading or plain text does not count)`) : ["  - (the journey asks for nothing: no fields or choices were found)"]),
    ...(b.contract.ends ? [`  - its last screen's main heading is “${b.contract.ends}”`] : []),
    ...(b.contract.starts ? [`  - it starts where the journey starts: its first screen${b.contract.starts.within ? ` (or one of its first ${b.contract.starts.within + 1})` : ""} has the main heading “${b.contract.starts.heading}”, recreated as the app shows it, so presses compare like with like`] : []),
    "",
    ...(b.ask ? [`The person asked for: ${b.ask}`, ""] : []),
    "Read first: the journey's components, how the app lays out a screen, and its theme (tokens, utility classes):",
    ...b.files.map((f) => `  - ${f.file} (${f.component})`),
    "",
    `Write ${b.count} alternatives, each as two files in ${dir}/ (create the folder), named with a short kebab-case id (for example "one-page" or "chips-first"):`,
    `  ${dir}/<id>.tsx — \`export default function Prototype()\`: a self-contained, clickable prototype that walks through the whole alternative journey, from its first screen to the goal, keeping its own state with useState.`,
    `  ${dir}/<id>.json — {"title": "…", "idea": "one sentence: what changes and why it is easier", "drive": ["…"], "keeps": "how it still asks for each thing above"}`,
    "",
    "Rules for the prototype:",
    `  - Build it from the app's own components, imported from "@repo/${projectId}/<path in the repo, without the extension>", and style it only with the app's theme: the classes and tokens its own screens use. No new colours, fonts or icon sets.`,
    "  - If a component needs the app's providers (a store, a theme), wrap the prototype in them, as the app does.",
    "  - Sample data like the app's own; no network calls, no reading or writing storage, no timers that wait for real work.",
    "  - It must work at a phone's width (390px) and at a desktop's (1280px).",
    "  - Each control a person presses has a visible text label (or an aria-label). Choices the original pre-selects may stay pre-selected.",
    `  - "drive" lists the visible names of the controls to press, in order, from the prototype's first screen to its last: Fettle presses them by those names, exactly, and measures each screen. Include only the presses needed to reach the goal, as the original's steps above do.`,
    "  - Make each alternative a genuinely different idea (fewer screens, a different order, choices merged, a summary to edit instead of steps…), not a restyle.",
    "  - Do not change any file outside that folder.",
    "",
    "When done, reply with one line per alternative: its id and its idea.",
  ].join("\n")
}
