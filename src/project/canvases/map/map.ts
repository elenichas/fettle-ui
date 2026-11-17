/**
 * The journey map: every flow merged into one graph. A screen that several flows pass through is one node; an edge
 * is what the user does to get from one screen to the next, with the state change in the repo that makes it happen.
 * Pure functions over the project's flows and scan (the Map canvas draws them, the agent export writes them out).
 */
import type { Project } from "@/projects"
import { builtFrom, screenKey, untraced, viaState, type FlowScreen, type ScreenKind, type Via } from "../flows/flows"

export type MapNode = {
  id: string
  title: string
  kind: ScreenKind
  /** The kind was worked out from the step's state change, not written in the flow. */
  kindGuessed: boolean
  component?: string
  /** How to render it: the occurrence reached in the fewest presses (the fastest to show). */
  base: string
  drive: string[]
  /** Every flow screen that is this node. */
  at: Array<{ flow: string; screen: string; title: string }>
  /** A place a flow leads to that the canvas cannot show (an exit with no screen). */
  terminal?: boolean
}
export type EdgeState = "traced" | "changed" | "unchecked"
export type MapEdge = { id: string; from: string; to: string; action: string; vias: Via[]; state: EdgeState; flows: string[] }
/** A transition the scanner found that no flow cites. `near` is the node whose component holds it. */
export type Gap = { call: string; file: string; lines: number[]; inside: string | null; near?: string }
export type ScreenGraph = {
  nodes: MapNode[]
  edges: MapEdge[]
  gaps: Gap[]
  coverage: { traced: number; total: number }
  /** "<flow>/<screen>" → node id. */
  byScreen: Record<string, string>
  /** Where each flow starts (node ids, in flow order, once each). */
  starts: string[]
}

export const SCREEN_KIND_LABEL: Record<ScreenKind, string> = {
  page: "Page",
  sheet: "Sheet",
  modal: "Modal",
  drawer: "Drawer",
  menu: "Menu",
  toast: "Toast",
  "form-state": "Form state",
  "validation-error": "Validation error",
  "empty-state": "Empty state",
  confirmation: "Confirmation",
}

export const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "x"

/**
 * The kind a step's state change suggests: `setXOpen(true)` (or an opener the project lists in
 * config.navigation.also) opens a sheet; names with Modal, Menu, Drawer or Toast say what they open.
 */
export function guessKind(project: Project, via?: Via): ScreenKind {
  const name = via?.call.match(/^(set\w+)\(true\)$/)?.[1]
  if (!name) return "page"
  if (/modal|dialog/i.test(name)) return "modal"
  if (/menu/i.test(name)) return "menu"
  if (/drawer/i.test(name)) return "drawer"
  if (/toast|snack/i.test(name)) return "toast"
  const also = (project.config as { navigation?: { also?: string[] } }).navigation?.also ?? []
  if (/open$|sheet/i.test(name) || also.includes(name)) return "sheet"
  return "page"
}

const worst = (a: EdgeState, b: EdgeState): EdgeState => (a === "changed" || b === "changed" ? "changed" : a === "traced" || b === "traced" ? "traced" : "unchecked")

export function screenGraph(project: Project): ScreenGraph {
  type Occ = { flow: string; screen: FlowScreen; key: string }
  const occs: Occ[] = project.flows.flatMap((f) => f.screens.map((s) => ({ flow: f.id, screen: s, key: screenKey(f.id, s.id) })))

  // Screens are one node when they share a key: an explicit mapId, or the same start and presses, or the same
  // component under the same title. Union-find over those keys.
  const parent = occs.map((_, i) => i)
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])))
  const owner = new Map<string, number>()
  occs.forEach((o, i) => {
    const s = o.screen
    const keys = s.mapId ? [`id:${s.mapId}`] : [`drive:${s.base}|${s.drive.join("\u0001")}`, `title:${s.component ?? s.base}|${slug(s.title)}`]
    for (const k of keys) {
      const j = owner.get(k)
      if (j === undefined) owner.set(k, i)
      else parent[root(i)] = root(j)
    }
  })

  const nodes: MapNode[] = []
  const byScreen: Record<string, string> = {}
  const taken = new Set<string>()
  const groups = new Map<number, Occ[]>()
  occs.forEach((o, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), o]))
  const unique = (id: string) => {
    let out = id
    for (let n = 2; taken.has(out); n++) out = `${id}-${n}`
    taken.add(out)
    return out
  }
  // the step that leads into each occurrence, for guessing its kind
  const viaInto = new Map<string, Via | undefined>(occs.map((o) => [o.key, o.screen.via]))
  for (const list of groups.values()) {
    const first = list[0].screen
    const fastest = list.reduce((a, b) => (b.screen.drive.length < a.screen.drive.length ? b : a))
    const explicit = list.find((o) => o.screen.kind)?.screen.kind
    const guessed = list.map((o) => guessKind(project, viaInto.get(o.key))).find((k) => k !== "page") ?? "page"
    const id = unique(first.mapId ? slug(first.mapId) : `${slug(first.component ?? first.base)}.${slug(first.title)}`)
    nodes.push({
      id,
      title: first.title,
      kind: explicit ?? guessed,
      kindGuessed: !explicit,
      component: list.find((o) => o.screen.component)?.screen.component,
      base: fastest.screen.base,
      drive: fastest.screen.drive,
      at: list.map((o) => ({ flow: o.flow, screen: o.screen.id, title: o.screen.title })),
    })
    for (const o of list) byScreen[o.key] = id
  }

  const edges = new Map<string, MapEdge>()
  const addEdge = (from: string, to: string, action: string, via: Via | undefined, flow: string) => {
    if (from === to) return
    const id = `${from}>${to}>${slug(action)}`
    const state = viaState(project, via)
    const e = edges.get(id)
    if (!e) edges.set(id, { id, from, to, action, vias: via ? [via] : [], state, flows: [flow] })
    else {
      if (via && !e.vias.some((v) => v.file === via.file && v.call === via.call)) e.vias.push(via)
      if (!e.flows.includes(flow)) e.flows.push(flow)
      e.state = worst(e.state, state)
    }
  }
  for (const f of project.flows) {
    f.screens.forEach((s, i) => i > 0 && addEdge(byScreen[screenKey(f.id, f.screens[i - 1].id)], byScreen[screenKey(f.id, s.id)], s.action ?? "", s.via, f.id))
    for (const x of f.exits ?? []) {
      const from = byScreen[screenKey(f.id, x.from)]
      if (!from) continue
      let to = x.toScreen ? byScreen[x.toScreen] : undefined
      if (!to) {
        // somewhere the canvas cannot show: one dashed node per destination, whichever flows lead there
        to = `end.${slug(x.to)}`
        const end = nodes.find((n) => n.id === to)
        if (end) {
          end.at.push({ flow: f.id, screen: x.from, title: x.label })
          if (end.kind === "page") end.kind = guessKind(project, x.via)
        }
        else (taken.add(to), nodes.push({ id: to, title: x.to, kind: guessKind(project, x.via), kindGuessed: true, base: "", drive: [], at: [{ flow: f.id, screen: x.from, title: x.label }], terminal: true }))
      }
      addEdge(from, to, x.label, x.via, f.id)
    }
  }

  // gaps: one per state change (the same call written twice in a file is one transition)
  const gapMap = new Map<string, Gap>()
  for (const n of untraced(project)) {
    const k = `${n.file}\u0001${n.call}`
    const g = gapMap.get(k)
    if (g) g.lines.push(n.line)
    else gapMap.set(k, { call: n.call, file: n.file, lines: [n.line], inside: n.inside ?? null })
  }
  const screens = nodes.filter((n) => !n.terminal && n.component)
  for (const g of gapMap.values()) {
    if (!g.inside) continue
    const own = screens.filter((n) => n.component === g.inside)
    const holding = own.length ? own : screens.filter((n) => builtFrom(project, n.component!).has(g.inside!))
    const near = holding.sort((a, b) => a.drive.length - b.drive.length)[0]
    if (near) g.near = near.id
  }
  const counted = new Set(project.scan.navigation.filter((n) => !/Provider$/.test(n.inside ?? "")).map((n) => `${n.file}\u0001${n.call}`))
  const gaps = [...gapMap.values()]
  const starts = [...new Set(project.flows.filter((f) => f.screens.length).map((f) => byScreen[screenKey(f.id, f.screens[0].id)]))]
  return { nodes, edges: [...edges.values()], gaps, coverage: { total: counted.size, traced: counted.size - gaps.length }, byScreen, starts }
}

/**
 * A gap as a flow to paste into src/projects/<id>/flows.ts: it starts on the screen that holds the transition and
 * leaves the screen it leads to, and the press that gets there, for you to fill in. It typechecks as it is.
 */
export function gapStub(gap: Gap, graph: ScreenGraph): string {
  const near = graph.nodes.find((n) => n.id === gap.near)
  const start = near ?? graph.nodes.find((n) => !n.terminal)
  const base = start?.base ?? "TODO-preview-id"
  const drive = start?.drive ?? []
  const q = (v: unknown) => JSON.stringify(v)
  const lines = [
    "  {",
    `    id: ${q(`todo-${slug(gap.call)}`)},`,
    `    title: ${q(`TODO: name this flow (${gap.call})`)},`,
    `    goal: ${q("TODO: what the user wants to do")},`,
    "    screens: [",
    `      { id: "start", title: ${q(start?.title ?? "TODO: first screen")}, base: ${q(base)}, drive: ${q(drive)}${start?.component ? `, component: ${q(start.component)}` : ""} },`,
    `      { id: "next", title: ${q(`TODO: the screen ${gap.call} shows`)}, base: ${q(base)}, drive: ${q([...drive, "TODO: the control to press"])}, action: ${q("TODO: what the user does")}, via: { file: ${q(gap.file)}, call: ${q(gap.call)} } },`,
    "    ],",
    "  },",
  ]
  return lines.join("\n")
}
