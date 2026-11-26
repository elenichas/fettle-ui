/**
 * Fixing a journey finding. A fix to how the user moves through the app follows how the app already does it: a way
 * back is made like the ways back on its other screens (the same control, in the same place, going back the same
 * way), and a confirmation like its other confirmations. That needs reading code, so it is the AI fix's, given the
 * whole flow in order and those examples ("precedents"), found on the map and the live screens with no AI. Without AI,
 * the finding shows the same examples, to fix it by hand. Only a rename (one action, one name) is Autofix's
 * (server/autofix/journeys.ts): the server makes it into the canvas workspace, and the canvas draws it as a ghost
 * until it is sent.
 */
import type { Project } from "@/projects"
import { builtFrom } from "../flows/flows"
import { DESTRUCTIVE, depths, type LogicFinding } from "../flows/flow-logic"
import type { MapEdge, MapNode, ScreenGraph } from "../map/map"
import type { ScreenControls } from "../../model/types"
import type { JourneyMark } from "../../../../server/workspace"

export type JourneyFixRequest = {
  title: string
  journey: JourneyMark
  labels?: { files: string[]; from: string[] }
}

/** How the app already does something on another screen: the control, the screen, and the code behind it if known. */
export type Precedent = { node: string; screen: string; label: string; code?: string; overlay: boolean; component?: string }

const OVERLAY: string[] = ["sheet", "modal", "drawer"]
/** The files a screen is drawn from: its own component first, then what it is built from (repo files only). */
function screenFiles(project: Project, node?: MapNode): string[] {
  if (!node?.component) return []
  const lib = new Set(project.scan.components.filter((c) => c.library && /components\/ui\//.test(c.file)).map((c) => c.name))
  const names = [node.component, ...[...builtFrom(project, node.component)].filter((n) => n !== node.component && !lib.has(n))]
  return [...new Set(names.map((n) => project.scan.components.find((c) => c.name === n)?.file).filter((f): f is string => !!f))]
}

const isOverlay = (n: MapNode, live?: ScreenControls) => OVERLAY.includes(n.kind) || !!live?.dialog
/** Words a way back says. */
const BACK = /^(back|go back|return|close|cancel|done|dismiss|home|×|✕|←|‹)\b|\b(go )?back to\b/i
const bare = (action: string) => action.replace(/^(press|tap|click|choose)\s+/i, "").replace(/^[“"']/, "")
const codeOf = (e: { vias: Array<{ call: string; file: string }> }) => (e.vias[0] ? `${e.vias[0].call} in ${e.vias[0].file}` : undefined)

/**
 * The ways back on other screens: the map's arrows that say they go back (Back, Close, “Back to trips”) or that undo
 * another arrow (A to B, and B back to A), with the code they cite; then the back controls the live screens showed.
 * The most like `node` first: an overlay's Close for an overlay, a page's Back for a page; then one whose code is known.
 */
export function waysBackElsewhere(graph: ScreenGraph, node: MapNode | undefined, live: Record<string, ScreenControls> = {}): Precedent[] {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]))
  const pairs = new Set(graph.edges.map((e) => `${e.from}>${e.to}`))
  const d = depths(graph)
  // of an arrow and its reverse, the one towards the start is the way back
  const undoes = (e: MapEdge) => pairs.has(`${e.to}>${e.from}`) && (d[e.to] ?? Infinity) < (d[e.from] ?? Infinity)
  const out: Precedent[] = []
  for (const e of graph.edges) {
    const from = nodes.get(e.from)
    if (!from || from.id === node?.id || from.terminal || e.from === e.to) continue
    if (BACK.test(bare(e.action)) || undoes(e)) out.push({ node: from.id, screen: from.title, label: e.action, code: codeOf(e), overlay: isOverlay(from, live[from.id]), component: from.component })
  }
  for (const [id, c] of Object.entries(live)) {
    const n = nodes.get(id)
    if (!n || id === node?.id) continue
    for (const x of c.controls) if (x.back && !x.disabled && x.name) out.push({ node: id, screen: n.title, label: x.name, overlay: isOverlay(n, c), component: n.component })
  }
  return rank(out, !!node && isOverlay(node, live[node.id]))
}

/**
 * The confirmations on other steps: a destructive action that goes to a modal, sheet or confirmation step first, or
 * any step into a screen that asks “Are you sure?”. (Not a result screen such as “Booking confirmed”.)
 */
export function confirmationsElsewhere(graph: ScreenGraph, node: MapNode | undefined): Precedent[] {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]))
  const out: Precedent[] = []
  for (const e of graph.edges) {
    const to = nodes.get(e.to)
    if (!to || to.terminal || e.from === node?.id) continue
    const asks = /\b(are you sure|sure\?)|^confirm\b(?!ed)/i.test(to.title) || (DESTRUCTIVE.test(e.action) && ["modal", "confirmation", "sheet", "drawer"].includes(to.kind))
    if (asks) out.push({ node: to.id, screen: to.title, label: e.action, code: codeOf(e), overlay: isOverlay(to), component: to.component })
  }
  return rank(out, true)
}

function rank(list: Precedent[], overlay: boolean): Precedent[] {
  const seen = new Set<string>()
  const score = (p: Precedent) => Number(p.overlay === overlay) * 4 + Number(!!p.code) * 2
  return list
    .filter((p) => !seen.has(`${p.node}|${p.label}`) && !!seen.add(`${p.node}|${p.label}`))
    .sort((a, b) => score(b) - score(a))
    .slice(0, 6)
}

/** What the precedents are for a finding, if it is one fixed by following them. */
export function precedentsFor(f: LogicFinding, graph: ScreenGraph, live: Record<string, ScreenControls> = {}): { what: "way back" | "confirmation"; list: Precedent[] } | null {
  const node = graph.nodes.find((n) => n.id === f.node)
  if (f.check === "no-way-back" || f.check === "dead-end") return { what: "way back", list: waysBackElsewhere(graph, node, live) }
  if (f.check === "no-confirm") return { what: "confirmation", list: confirmationsElsewhere(graph, node) }
  return null
}

/** One precedent, said plainly: “Back” on Booking details (setPhase("before") in booking-flow.tsx). */
export const sayPrecedent = (p: Precedent) => `“${p.label}” on ${p.screen}${p.code ? ` (${p.code})` : ""}`

/**
 * What Autofix is asked to do for a finding, or why it is not Autofix's (then it is an AI fix, or a person's). A way
 * back and a confirmation are never added by rule: a control dropped at the top of a screen does not go back the way
 * the app does, so it fixes nothing.
 */
export function journeyFixFor(f: LogicFinding, project: Project, graph: ScreenGraph): JourneyFixRequest | { notAutofix: string } {
  if (f.check === "no-way-back" || f.check === "dead-end") return { notAutofix: "A way back has to work like the app's other ways back (the same control, in the same place, going back the same way), so it is written by reading how the other screens do it." }
  if (f.check === "no-confirm") return { notAutofix: "A confirmation has to look and behave like the app's other confirmations, so it is written by reading how the app asks elsewhere." }
  if ((f.check === "inconsistent-label" || f.check === "inconsistent-steps") && f.labels) {
    const files = [...new Set(f.labels.nodes.flatMap((id) => screenFiles(project, graph.nodes.find((n) => n.id === id))))]
    return { title: "Same label for the same action", labels: { files, from: f.labels.said }, journey: { finding: f.id, rule: "inconsistent-label", node: f.node, ghost: { kind: "label", nodes: f.labels.nodes, from: [...new Set(f.labels.said)], to: "" } } }
  }
  return { notAutofix: "No rule fixes this: it needs judgment." }
}

/**
 * The AI fix's context: every flow through the screen, in order: each step's screen, the presses that reach it, and
 * the code it cites. With the finding, what the canvas already knows about the screen, and for a way back or a
 * confirmation, how the app already does it elsewhere.
 */
export function flowContext(project: Project, graph: ScreenGraph, f: LogicFinding, live: Record<string, ScreenControls> = {}): string {
  const node = graph.nodes.find((n) => n.id === f.node)
  const lines = [`FINDING: ${f.title}. ${f.detail}`, node ? `ON: ${node.title}${node.component ? ` (${node.component}, ${project.scan.components.find((c) => c.name === node.component)?.file ?? "?"})` : ""}` : "ON: the whole app", "", "FLOWS THROUGH IT, IN ORDER"]
  const flows = node ? project.flows.filter((fl) => node.at.some((a) => a.flow === fl.id)) : project.flows
  for (const fl of flows) {
    lines.push(`${fl.title}. Goal: ${fl.goal}`)
    fl.screens.forEach((s, i) => lines.push(`  ${i + 1}. ${s.title}${s.component ? ` [${s.component}]` : ""}${i ? ` ← ${s.action ?? "next"}` : " (start)"} · presses: ${s.drive.join(" › ") || "none"}${s.via ? ` · code: ${s.via.call} in ${s.via.file}` : ""}`))
  }
  const p = precedentsFor(f, graph, live)
  if (p) {
    lines.push("", `HOW THIS APP ALREADY DOES A ${p.what.toUpperCase()} ELSEWHERE (most like this screen first)`)
    const fileOf = (c?: string) => project.scan.components.find((x) => x.name === c)?.file
    if (p.list.length) p.list.forEach((x) => lines.push(`  - ${sayPrecedent(x)}${x.overlay ? " [overlay]" : " [page]"}${x.component ? ` · screen drawn by ${x.component}${fileOf(x.component) ? ` in ${fileOf(x.component)}` : ""}` : ""}`))
    else lines.push("  (none found on the map or the screens checked so far: search the repo for one before writing anything)")
    lines.push(
      "",
      `Read the code of these first, and make the ${p.what} the same way: the same component (a shared header, a sheet's own close, an icon button), in the same place on the screen, with the same label or icon, going ${p.what === "way back" ? "back" : "on"} with the same call (the router, the app's own state, a callback prop), to the screen the flow came from. Change the shared part rather than this screen alone when that is how the others get theirs.`,
      `Do not add a lone button the app has nowhere else. If no screen does a ${p.what} you can follow, change nothing and reply saying so.`,
    )
  }
  lines.push("", "Fix it in the repo's code so the journey works, using the app's own components. Keep every press the flows name working (or say which flow step must change).")
  return lines.join("\n")
}
