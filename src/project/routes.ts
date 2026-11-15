/**
 * The canvas's addresses:
 *   /                                    → the first project
 *   /p/<project>                         → its Components canvas
 *   /p/<project>/<canvas>                → overview | components | audit | flows | map
 *   /p/<project>/components/<page>       → a page of the Components canvas
 * What is selected stays in the query (?e= component, ?s= screen, ?i= Audit issue, and the Audit's filters), so a
 * link opens the same view. Old links (project.html?p=…&c=…#page) are sent here by project.html.
 */
export const CANVAS_IDS = ["overview", "components", "audit", "flows", "map"] as const
export type CanvasRoute = (typeof CANVAS_IDS)[number]

export function projectPath(project: string, canvas?: string, page?: string): string {
  const c = canvas && canvas !== "components" ? `/${canvas}` : page ? "/components" : ""
  return `/p/${encodeURIComponent(project)}${c}${page && (!canvas || canvas === "components") ? `/${encodeURIComponent(page)}` : ""}`
}

/** The project, canvas and Components page an address names (each undefined when it names none). */
export function parsePath(pathname: string): { project?: string; canvas?: CanvasRoute; page?: string } {
  const m = /^\/p\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?\/?$/.exec(pathname)
  if (!m) return {}
  const canvas = CANVAS_IDS.find((c) => c === m[2])
  return { project: decodeURIComponent(m[1]), canvas: canvas ?? (m[2] ? undefined : "components"), page: canvas === "components" && m[3] ? decodeURIComponent(m[3]) : undefined }
}
