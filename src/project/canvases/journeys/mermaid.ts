/**
 * Journeys as Mermaid, to paste into docs and pull requests: the whole map (each screen once, every way between
 * them) or one flow in order. Overlays are rounded, places off the canvas are dashed circles, and arrows citing code
 * that is no longer in the repo are dotted.
 */
import { screenKey, type Flow } from "../flows/flows"
import type { MapNode, ScreenGraph } from "../map/map"

const label = (s: string) => `"${s.replace(/"/g, "#quot;").replace(/\n/g, " ")}"`
const shape = (n: MapNode, id: string) => (n.terminal ? `${id}((${label(n.title)}))` : ["sheet", "modal", "drawer", "menu", "toast"].includes(n.kind) ? `${id}(${label(n.title)})` : `${id}[${label(n.title)}]`)

export function mapMermaid(graph: ScreenGraph): string {
  const ids = new Map(graph.nodes.map((n, i) => [n.id, `s${i + 1}`]))
  const lines = ["flowchart LR", ...graph.nodes.map((n) => `  ${shape(n, ids.get(n.id)!)}`)]
  for (const e of graph.edges) lines.push(`  ${ids.get(e.from)} ${e.state === "changed" ? "-.->" : "-->"}${e.action ? `|${label(e.action)}|` : ""} ${ids.get(e.to)}`)
  const ends = graph.nodes.filter((n) => n.terminal).map((n) => ids.get(n.id))
  if (ends.length) lines.push(`  classDef offCanvas stroke-dasharray: 4 4`, `  class ${ends.join(",")} offCanvas`)
  return lines.join("\n")
}

export function flowMermaid(flow: Flow, graph: ScreenGraph): string {
  const node = (i: number) => graph.nodes.find((n) => n.id === graph.byScreen[screenKey(flow.id, flow.screens[i].id)])
  const lines = ["flowchart LR", `  %% ${flow.title}: ${flow.goal}`]
  flow.screens.forEach((s, i) => {
    const n = node(i)
    lines.push(`  ${n ? shape({ ...n, title: `${i + 1}. ${s.title}` }, `s${i + 1}`) : `s${i + 1}[${label(`${i + 1}. ${s.title}`)}]`}`)
    if (i) lines.push(`  s${i} -->|${label(s.action ?? "Next")}| s${i + 1}`)
  })
  return lines.join("\n")
}
