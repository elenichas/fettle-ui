/**
 * What the agent is told about a component's versions: its history as it is now (every version, who made it, which one
 * the canvas shows, what was undone), and the visual edits not in the code. Read fresh every time, never remembered:
 * the person runs Autofix, edits, undoes and redoes between messages.
 */
import type { AgentItem } from "../../src/project/model/agent.ts"
import { readManual } from "../drafts.ts"
import { historyOf } from "../history.ts"
import type { Conversation } from "./store.ts"

export type Maker = "repo" | "rules" | "person" | "agent"

/** Who made a version, from its label in the history (server/history.ts: each fix names itself). */
export function makerOf(label: string): Maker {
  if (label === "Original") return "repo"
  if (/^Agent\b|by the agent/i.test(label)) return "agent"
  if (/^Autofix\b|^AI fix\b/.test(label)) return "rules"
  return "person"
}
const MAKER: Record<Maker, string> = { repo: "the repo's code", rules: "Autofix's rules", person: "the person (Edit tab, Name it, taking a fix back)", agent: "you, the agent" }

export type VersionsNow = { index: number; versions: Array<{ n: number; label: string; by: Maker; at: string }>; visual: string[] }

export function versionsNow(project: string, entry: string): VersionsNow {
  const h = historyOf(project, entry)
  return {
    index: h?.index ?? 0,
    versions: (h?.versions ?? [{ label: "Original", at: "", code: null }]).map((v, i) => ({ n: i + 1, label: v.label, by: makerOf(v.label), at: v.at })),
    visual: readManual(project, entry).map((m) => m.label),
  }
}

const time = (at: string) => (at ? new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "")

/** The history in words, for the agent. */
export function describeVersions(v: VersionsNow): string {
  const shown = v.versions[v.index]
  const lines = [
    `The canvas shows version ${v.index + 1} of ${v.versions.length}: “${shown?.label ?? "Original"}”${shown?.by === "repo" ? " (no fix: the repo's code as it is)" : ""}.`,
    "Its versions, oldest first (each later one includes the earlier ones; the history is a straight line):",
    ...v.versions.map((x, i) => `${x.n}. “${x.label}”, by ${MAKER[x.by]}${time(x.at) ? `, at ${time(x.at)}` : ""}${i === v.index ? "  ← shown now" : i > v.index ? "  (undone: Redo in the panel's header brings it back)" : ""}`),
    v.visual.length ? `Visual edits from the Edit tab, shown on the canvas but not in the code yet (written in at Send to repo): ${v.visual.join("; ")}.` : "No visual edits outside the code.",
  ]
  return lines.join("\n")
}

/** One line for each message: what is on the canvas now. */
export const versionLine = (v: VersionsNow) => `(Now on the canvas: version ${v.index + 1} of ${v.versions.length}, “${v.versions[v.index]?.label ?? "Original"}”. read_history has every version and who made it.)`

/**
 * The agent's change cards follow the history, whoever moved it: a change is on the canvas while the version it made
 * is the shown one or under it; undone when the person (or the agent) went back past it, or a new version replaced it.
 */
export function syncChanges(c: Conversation): boolean {
  const h = historyOf(c.project, c.entry)
  let changed = false
  for (const it of c.items) {
    if (it.kind !== "change" || it.version < 0) continue
    const v = h?.versions[it.version]
    const same = !!v && (!it.versionAt || v.at === it.versionAt)
    const undone = !same || (h?.index ?? 0) < it.version
    if (!!it.undone !== undone) {
      ;(it as Extract<AgentItem, { kind: "change" }>).undone = undone
      changed = true
    }
  }
  return changed
}
