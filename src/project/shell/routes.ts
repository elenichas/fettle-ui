/**
 * The canvas's addresses:
 *   /                                    → the first project
 *   /p/<project>                         → its Components canvas
 *   /p/<project>/<canvas>                → overview | components | audit | journeys | studies | specs
 *   /p/<project>/components/<page>       → a page of the Components canvas
 * What is selected stays in the query (?e= component, ?s= screen, ?f= flow, ?i= Audit issue, and the Audit's
 * filters), so a link opens the same view.
 *
 * User flows and the Map are one canvas now, Journeys: their old addresses (/flows, /map, and ?c=flows or ?c=map)
 * open it. A /flows link opens its flow laid out in a row, as User flows showed it.
 */
const CANVAS_IDS = ["overview", "components", "audit", "journeys", "studies", "specs"] as const
export type CanvasRoute = (typeof CANVAS_IDS)[number]
/** Canvases that became Journeys. */
const OLD: Record<string, { row: boolean }> = { flows: { row: true }, map: { row: false } }

export function projectPath(project: string, canvas?: string, page?: string): string {
  const c = canvas && canvas !== "components" ? `/${canvas}` : page ? "/components" : ""
  return `/p/${encodeURIComponent(project)}${c}${page && (!canvas || canvas === "components") ? `/${encodeURIComponent(page)}` : ""}`
}

/**
 * The project, canvas and Components page an address names (each undefined when it names none). `old` says the
 * address was User flows' or the Map's (it opens Journeys): `row` when it was User flows.
 */
export function parsePath(pathname: string, search = ""): { project?: string; canvas?: CanvasRoute; page?: string; old?: { row: boolean } } {
  const m = /^\/p\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?\/?$/.exec(pathname)
  if (!m) return {}
  const legacy = OLD[m[2] ?? ""] ?? OLD[new URLSearchParams(search).get("c") ?? ""]
  if (legacy) return { project: decodeURIComponent(m[1]), canvas: "journeys", page: undefined, old: legacy }
  const canvas = CANVAS_IDS.find((c) => c === m[2])
  return { project: decodeURIComponent(m[1]), canvas: canvas ?? (m[2] ? undefined : "components"), page: canvas === "components" && m[3] ? decodeURIComponent(m[3]) : undefined }
}
