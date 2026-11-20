/**
 * The decisions about hand-written buttons, kept as one change in Send to repo: it is there as soon as a button is
 * decided to change, follows every decision after, and leaves when none is left. Nothing to confirm: making the
 * decision is the choice, and Send to repo is where it is sent or left out, as for every other change.
 *
 * A plain button replaced by a library component is written into the canvas workspace at once (no AI), so the screen
 * shows the library button straight away and Send to repo sends that same edit; the repo is untouched until then.
 * A new component, a new variant, or a button with states in code is written by Claude from the brief, when sent.
 */
import { useEffect } from "react"
import { draftKey, type Project } from "@/projects"
import { repoApi, type RepoChange } from "../model/draft-api"
import { workspaceApi, workspaceOf, type ReplaceButtonOp } from "../model/workspace"
import { BUTTONS_CHANGE, buttonGroups, buttonKey, consolidationBrief, describe, groupId, type Choice, type Plan } from "./consolidate"

/** The workspace change that holds the plain button replacements. */
const BUTTONS_CHECK = "buttons-replaced"

export function useButtonsChange(project: Project, plan: Plan, outbox: Record<string, RepoChange>) {
  const id = project.manifest.id
  const key = draftKey(BUTTONS_CHANGE)
  const changing = project.scan.rawButtons.filter((b) => plan.choices[buttonKey(b)] && plan.choices[buttonKey(b)].action !== "keep")
  const what = JSON.stringify(changing.map((b) => [buttonKey(b), plan.choices[buttonKey(b)]]))
  // a plan queued by type, from before each button was its own card: its decisions are in this one change now
  const old = buttonGroups(project).map((g) => draftKey(groupId(g.kind))).filter((k) => k !== key && outbox[k])
  useEffect(() => {
    const t = setTimeout(() => {
      for (const k of old) void repoApi.unqueue(id, k).catch(() => {})
      if (!changing.length) return void (outbox[key] && repoApi.unqueue(id, key).catch(() => {}))
      const libraryFile = (name: string) => (project.scan.libraryButtons as Array<{ name: string; file: string }>).find((l) => l.name === name)?.file
      const plain = (c: Choice, states: number): c is Extract<Choice, { action: "replace" }> => c.action === "replace" && !c.addVariant && !states && !!libraryFile(c.component)
      // plain replacements: on the canvas now, through the workspace (one change for all of them, replaced as decisions move)
      const isPlain = (b: (typeof changing)[number]) => plain(plan.choices[buttonKey(b)], b.states.length)
      const replaceOps: ReplaceButtonOp[] = changing.filter(isPlain).map((b) => {
        const c = plan.choices[buttonKey(b)] as Extract<Choice, { action: "replace" }>
        return { op: "replace-button", file: b.file, line: b.line, component: c.component, props: c.props, from: libraryFile(c.component)! }
      })
      const inWorkspace = workspaceOf(id).changes.find((c) => c.check === BUTTONS_CHECK)
      const same = JSON.stringify(inWorkspace?.ops ?? []) === JSON.stringify(replaceOps)
      if (replaceOps.length && !same) void workspaceApi.change(id, { title: `${replaceOps.length} hand-written button${replaceOps.length === 1 ? "" : "s"} → library`, check: BUTTONS_CHECK, ops: replaceOps }).catch(() => {})
      else if (!replaceOps.length && inWorkspace) void workspaceApi.undo(id, inWorkspace.id).catch(() => {})
      // the rest (removals, new components, variants, buttons with states) go to Claude from the brief, when sent
      const rest = changing.filter((b) => !isPlain(b))
      if (!rest.length) return void (outbox[key] && repoApi.unqueue(id, key).catch(() => {}))
      const counts = new Map<string, number>()
      for (const b of rest) {
        const c = plan.choices[buttonKey(b)]
        const k = c.action === "remove" ? "removed" : c.action === "new" ? `the new ${c.name}` : describe(c).replace(/ \(add variant.*$/, "")
        counts.set(k, (counts.get(k) ?? 0) + 1)
      }
      const note = [...counts].map(([k, n]) => (k === "removed" ? `${n} removed` : `${n} → ${k}`)).join(" · ")
      const restPlan: Plan = { ...plan, choices: Object.fromEntries(Object.entries(plan.choices).filter(([k]) => !changing.some((b) => buttonKey(b) === k && isPlain(b)))) }
      const item: RepoChange = { entry: key, id: BUTTONS_CHANGE, title: "Hand-written buttons", kind: "brief", brief: consolidationBrief(project, restPlan).join("\n"), note }
      if (JSON.stringify(outbox[key] ?? null) !== JSON.stringify(item)) void repoApi.queue(id, item).catch(() => {})
    }, 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [what, id, old.join(), !!outbox[key]])
}
