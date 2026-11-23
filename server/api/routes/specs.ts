/**
 * GET /__canvas/specs: the fix spec (specs/fixes.json) for what runs outside the bundle (the design agent's tools).
 * Read from disk on every request, so an edit to the spec is served at once. Each issue type gains `found`: its rules
 * as the registry knows them (the tool that finds it, its label, what it is measured against, where to read more),
 * which the file only names. ?raw=1 serves the file exactly as written.
 * GET /__canvas/specs/page: the same spec as people read it (docs/specs/fixes.md, made from the JSON), as a page. The
 * Fix guide and each finding's rule line link to it, at the issue type's anchor.
 */
import fs from "node:fs"
import path from "node:path"
import type { FindingRule } from "../../../src/project/model/finding.ts"
import { specPageHtml } from "../../../src/project/specs/page.ts"
import { root } from "../../paths.ts"
import type { Routes } from "../context.ts"

export function specsRoutes(): Routes {
  return {
    "/specs/page": ({ req, res, send }) => {
      if (req.method !== "GET") return
      const file = path.join(root, "docs/specs/fixes.md")
      if (!fs.existsSync(file)) return send(404, { error: "docs/specs/fixes.md is missing: run npm run specs:docs" })
      res.statusCode = 200
      res.setHeader("Content-Type", "text/html; charset=utf-8")
      res.end(specPageHtml(fs.readFileSync(file, "utf8")))
    },
    "/specs": async ({ req, url, server, send }) => {
      if (req.method !== "GET") return
      let spec: { issueTypes: Array<{ rules: string[] }> }
      try {
        spec = JSON.parse(fs.readFileSync(path.join(root, "specs/fixes.json"), "utf8"))
      } catch (e) {
        return send(500, { error: `specs/fixes.json cannot be read: ${(e as Error).message}` })
      }
      if (url.searchParams.get("raw")) return send(200, spec)
      // the registry, through Vite: its journey rules read the flows' checks, which import the browser's project list
      const { RULES } = (await server.ssrLoadModule("/src/project/model/rules/index.ts")) as { RULES: FindingRule[] }
      const found = (id: string) => {
        const r = RULES.find((x) => x.id === id)
        return r ? { id, tool: r.source, label: r.label, group: r.group, ref: r.ref, fixBy: r.fixBy, ...(r.helpUrl ? { helpUrl: r.helpUrl } : {}), ...(r.ownedBy ? { ownedBy: r.ownedBy } : {}) } : { id, unknown: true }
      }
      return send(200, { ...spec, issueTypes: spec.issueTypes.map((t) => ({ ...t, found: t.rules.map(found) })) })
    },
  }
}
