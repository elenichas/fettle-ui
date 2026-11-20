/**
 * An agent's path over the screen graph: every screen once (as on the Map), the traced best path, and the order the
 * agent went through them. Standalone: it takes screenGraph() output and the screens an agent visited, so Journeys can
 * show it later. The Studies report uses it today.
 */
import { useMemo } from "react"
import { cn } from "@/lib/utils"
import type { ScreenGraph } from "../map/map"
import { layout } from "../map/map-layout"
import { pathMatches } from "./scenario"

type ScreenRoute = { id: string; route?: string; component?: string }

/**
 * Addresses → screen graph nodes. An address is the node whose component is that route's page; when several are
 * (the same page reached by different flows), the one in `flow` wins, then the one reached in the fewest presses.
 * Addresses with no node are returned apart, as `off`.
 */
export function nodesForAddresses(graph: ScreenGraph, screens: ScreenRoute[], addresses: string[], flow?: string): { nodes: string[]; off: string[] } {
  const nodes: string[] = []
  const off: string[] = []
  for (const address of addresses) {
    const route = screens.find((s) => s.route && pathMatches(s.route.replace(/:[\w]+\??/g, "*"), address))
    const candidates = graph.nodes.filter((n) => !n.terminal && route && (n.component ? n.component === route.component : n.base === route.id && !n.drive.length))
    const pick = candidates.find((n) => flow && n.at.some((a) => a.flow === flow) && !n.drive.length) ?? candidates.find((n) => flow && n.at.some((a) => a.flow === flow)) ?? [...candidates].sort((a, b) => a.drive.length - b.drive.length)[0]
    if (!pick) off.push(address)
    else if (nodes[nodes.length - 1] !== pick.id) nodes.push(pick.id)
  }
  return { nodes, off: [...new Set(off)] }
}

const W = 150
const H = 46

export function PathOverlay({ graph, visits, best = [], className, label }: { graph: ScreenGraph; visits: string[]; best?: string[]; className?: string; label: string }) {
  const lay = useMemo(() => layout(graph, { w: W, h: H, gapX: 200, gapY: 78 }), [graph])
  const center = (id: string) => {
    const b = lay.boxes[id]
    return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null
  }
  const order = new Map<string, number[]>()
  visits.forEach((id, i) => order.set(id, [...(order.get(id) ?? []), i + 1]))
  const bestSet = new Set(best)
  const bestEdges = new Set(best.slice(1).map((id, i) => `${best[i]}>${id}`))
  const pts = visits.map(center).filter((p): p is { x: number; y: number } => !!p)
  const pad = 16
  // the agent's path: a line through the screens in order, bent a little so a step back does not hide a step forward
  const d = pts.map((p, i) => (i === 0 ? `M${p.x},${p.y}` : `Q${(pts[i - 1].x + p.x) / 2},${(pts[i - 1].y + p.y) / 2 + (p.x <= pts[i - 1].x ? 34 : -14)} ${p.x},${p.y}`)).join(" ")
  return (
    <svg role="img" aria-label={label} viewBox={`${-pad} ${-pad} ${lay.width + pad * 2} ${lay.height + pad * 2 + 30}`} className={cn("h-auto w-full", className)}>
      <defs>
        <marker id="study-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" className="fill-primary" />
        </marker>
      </defs>
      {lay.edges.map((e) => (
        <path key={e.edge.id} d={e.d} fill="none" className={cn(bestEdges.has(`${e.edge.from}>${e.edge.to}`) ? "stroke-success" : "stroke-border")} strokeWidth={bestEdges.has(`${e.edge.from}>${e.edge.to}`) ? 2.5 : 1.25} strokeDasharray={bestEdges.has(`${e.edge.from}>${e.edge.to}`) ? "6 4" : undefined} />
      ))}
      {graph.nodes.map((n) => {
        const b = lay.boxes[n.id]
        if (!b) return null
        const steps = order.get(n.id)
        return (
          <g key={n.id}>
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={8} className={cn(steps ? "fill-primary/10 stroke-primary" : "fill-card stroke-border", bestSet.has(n.id) && !steps && "stroke-success")} strokeWidth={steps ? 2 : 1} strokeDasharray={n.terminal ? "4 3" : undefined} />
            <text x={b.x + 10} y={b.y + 19} className="fill-foreground text-2xs font-medium">
              {n.title.length > 22 ? `${n.title.slice(0, 21)}…` : n.title}
            </text>
            <text x={b.x + 10} y={b.y + 35} className="fill-muted-foreground text-2xs">
              {steps ? `step ${steps.join(", ")}` : bestSet.has(n.id) ? "on the best path" : "not visited"}
            </text>
          </g>
        )
      })}
      {pts.length > 1 && <path d={d} fill="none" className="stroke-primary" strokeWidth={2} markerEnd="url(#study-arrow)" opacity={0.85} />}
      <g transform={`translate(0, ${lay.height + 14})`} className="text-2xs">
        <line x1={0} x2={22} y1={0} y2={0} className="stroke-success" strokeWidth={2.5} strokeDasharray="6 4" />
        <text x={28} y={4} className="fill-muted-foreground">Best path (the traced flow)</text>
        <line x1={200} x2={222} y1={0} y2={0} className="stroke-primary" strokeWidth={2} />
        <text x={228} y={4} className="fill-muted-foreground">This agent, in order</text>
      </g>
    </svg>
  )
}
