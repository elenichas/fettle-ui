/**
 * What is on the canvas now, as the panel's header has it: which version of the component's history is shown, and the
 * visual edits not in the code. Read fresh every time, never remembered: the person runs Autofix, edits, undoes and
 * redoes between messages. (The history is the app's: when it is wrong, that is the app's to fix, not the agent's.)
 */
import type { AgentItem } from "../../src/project/model/agent.ts"
import { readManual } from "../drafts.ts"
import { historyOf } from "../history.ts"
import type { Conversation } from "./store.ts"

export type VersionsNow = { index: number; versions: Array<{ n: number; label: string; at: string }>; visual: string[] }

export function versionsNow(project: string, entry: string): VersionsNow {
  const h = historyOf(project, entry)
  return {
    index: h?.index ?? 0,
    versions: (h?.versions ?? [{ label: "Original", at: "", code: null }]).map((v, i) => ({ n: i + 1, label: v.label, at: v.at })),
    visual: readManual(project, entry).map((m) => m.label),
  }
}

/** One line: what is on the canvas now (the panel's header says the same). The agent re-reads it, never remembers it. */
export function stateLine(v: VersionsNow, fixed: boolean) {
  const shown = v.versions[v.index]
  const visual = v.visual.length ? `, plus ${v.visual.length} visual edit${v.visual.length === 1 ? "" : "s"} from the Edit tab` : ""
  return fixed && v.index > 0
    ? `On the canvas now: a fix, version ${v.index + 1} of ${v.versions.length} (“${shown?.label}”)${visual}. read_state has the latest; read it before you say what is on the canvas.`
    : `On the canvas now: the repo's code, no fix${visual}. read_state has the latest; read it before you say what is on the canvas.`
}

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
