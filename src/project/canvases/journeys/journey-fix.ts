/**
 * Fixing a journey finding, routed like a component's: Autofix first (three rules, no AI: server/autofix/journeys.ts),
 * AI for the rest, given the whole flow in order. This file says, for a finding, which it is and what to ask for; the
 * server makes the change into the canvas workspace, and the canvas draws it as a ghost until it is sent.
 */
import type { Project } from "@/projects"
import { builtFrom, screenKey } from "../flows/flows"
import type { LogicFinding } from "../flows/flow-logic"
import type { MapNode, ScreenGraph } from "../map/map"
import type { JourneyMark } from "../../../../server/workspace"

export type JourneyFixRequest = {
  title: string
  journey: JourneyMark
  wayBack?: { file: string; component: string; overlay: boolean }
  confirm?: { files: string[]; label: string; question: string }
  labels?: { files: string[]; from: string[] }
}

const OVERLAY = ["sheet", "modal", "drawer"]
const strip = (step: string) => step.replace(/^(tab|maybe|see):/, "")

/** The files a screen is drawn from: its own component first, then what it is built from (repo files only). */
function screenFiles(project: Project, node?: MapNode): string[] {
  if (!node?.component) return []
  const lib = new Set(project.scan.components.filter((c) => c.library && /components\/ui\//.test(c.file)).map((c) => c.name))
  const names = [node.component, ...[...builtFrom(project, node.component)].filter((n) => n !== node.component && !lib.has(n))]
  return [...new Set(names.map((n) => project.scan.components.find((c) => c.name === n)?.file).filter((f): f is string => !!f))]
}

/** The screen a flow came from to reach this one: where Back goes. */
function cameFrom(graph: ScreenGraph, project: Project, node: MapNode): string | undefined {
  for (const a of node.at) {
    const f = project.flows.find((x) => x.id === a.flow)
    const i = f?.screens.findIndex((s) => s.id === a.screen) ?? -1
    if (f && i > 0) return graph.byScreen[screenKey(f.id, f.screens[i - 1].id)]
  }
  return graph.edges.find((e) => e.to === node.id)?.from
}

/** The control pressed on an edge: the last press of a flow step that goes from its start to its end. */
function pressOn(graph: ScreenGraph, project: Project, from: string, to: string): string | undefined {
  for (const f of project.flows)
    for (let i = 1; i < f.screens.length; i++) {
      const a = graph.byScreen[screenKey(f.id, f.screens[i - 1].id)]
      const b = graph.byScreen[screenKey(f.id, f.screens[i].id)]
      if (a === from && b === to && f.screens[i].drive.length) return strip(f.screens[i].drive[f.screens[i].drive.length - 1])
    }
  return undefined
}

/**
 * What Autofix is asked to do for a finding, or why it is not Autofix's (then it is an AI fix, or a person's). `dialog`:
 * the live screen showed a dialog.
 */
export function journeyFixFor(f: LogicFinding, project: Project, graph: ScreenGraph, o: { dialog?: boolean } = {}): JourneyFixRequest | { notAutofix: string } {
  const node = graph.nodes.find((n) => n.id === f.node)
  // a dead end reached by pressing is the plainest case of no way back: it gets one
  if (f.check === "no-way-back" || (f.check === "dead-end" && node && !graph.starts.includes(node.id) && node.drive.length)) {
    if (!node?.component) return { notAutofix: "The screen's component is not known, so there is no file to add a way back to." }
    const file = project.scan.components.find((c) => c.name === node.component)?.file
    if (!file) return { notAutofix: `${node.component} is not in the scan.` }
    const overlay = OVERLAY.includes(node.kind) || !!o.dialog
    const back = cameFrom(graph, project, node)
    const label = overlay ? "Close" : "Back"
    return { title: `${label} on ${node.title}`, wayBack: { file, component: node.component, overlay }, journey: { finding: f.id, rule: "no-way-back", node: node.id, ghost: { kind: "arrow", from: node.id, to: back ?? node.id, label } } }
  }
  if (f.check === "no-confirm") {
    const edge = graph.edges.find((e) => f.id === `no-confirm:${e.id}`)
    if (!edge) return { notAutofix: "The step it is about is not on the map any more." }
    const label = pressOn(graph, project, edge.from, edge.to) ?? edge.action.replace(/^(press|tap|click)\s+/i, "")
    const from = graph.nodes.find((n) => n.id === edge.from)
    return {
      title: `Confirm before ${label}`,
      confirm: { files: screenFiles(project, from), label, question: `${label}? This cannot be undone.` },
      journey: { finding: f.id, rule: "no-confirm", node: edge.from, ghost: { kind: "step", from: edge.from, to: edge.to, label: `${label}?` } },
    }
  }
  if ((f.check === "inconsistent-label" || f.check === "inconsistent-steps") && f.labels) {
    const files = [...new Set(f.labels.nodes.flatMap((id) => screenFiles(project, graph.nodes.find((n) => n.id === id))))]
    return { title: "Same label for the same action", labels: { files, from: f.labels.said }, journey: { finding: f.id, rule: "inconsistent-label", node: f.node, ghost: { kind: "label", nodes: f.labels.nodes, from: [...new Set(f.labels.said)], to: "" } } }
  }
  return { notAutofix: "No rule fixes this: it needs judgment." }
}

/**
 * The AI fix's context: every flow through the screen, in order: each step's screen, the presses that reach it, and
 * the code it cites. With the finding, and what the canvas already knows about the screen.
 */
export function flowContext(project: Project, graph: ScreenGraph, f: LogicFinding): string {
  const node = graph.nodes.find((n) => n.id === f.node)
  const lines = [`FINDING: ${f.title}. ${f.detail}`, node ? `ON: ${node.title}${node.component ? ` (${node.component}, ${project.scan.components.find((c) => c.name === node.component)?.file ?? "?"})` : ""}` : "ON: the whole app", "", "FLOWS THROUGH IT, IN ORDER"]
  const flows = node ? project.flows.filter((fl) => node.at.some((a) => a.flow === fl.id)) : project.flows
  for (const fl of flows) {
    lines.push(`${fl.title}. Goal: ${fl.goal}`)
    fl.screens.forEach((s, i) => lines.push(`  ${i + 1}. ${s.title}${s.component ? ` [${s.component}]` : ""}${i ? ` ← ${s.action ?? "next"}` : " (start)"} · presses: ${s.drive.join(" › ") || "none"}${s.via ? ` · code: ${s.via.call} in ${s.via.file}` : ""}`))
  }
  lines.push("", "Fix it in the repo's code so the journey works, using the app's own components. Keep every press the flows name working (or say which flow step must change).")
  return lines.join("\n")
}
