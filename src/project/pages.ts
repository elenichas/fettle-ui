/**
 * The pages of the Components canvas, as it shows them: the manifest's pages, new components from main on Review,
 * hand-written buttons grouped by type, approved components on the page they were placed on, and the local
 * components found on flow screens. Shared by the Components canvas and the audit, so both see the same entries.
 */
import { autoId, type Project } from "@/projects"
import type { Entry, Page, Section } from "./types"
import type { Placement } from "./placements"
import { withButtonGroups } from "./consolidate"
import { withFound } from "./flows"

/** Components that arrived from main since the scan before last, as Review entries rendered with no props. */
export function newFromMain(project: Project): Section | null {
  const c = project.changes
  if (!c.added.length) return null
  const by = c.commits[0]
  return {
    title: "New from main",
    blurb: `${c.commits.length} commit${c.commits.length > 1 ? "s" : ""} since the last review (${c.from} → ${c.to}). New components are rendered with no props, so check what they need.`,
    entries: c.added.map(
      (a): Entry => ({
        id: autoId(a.file, a.name),
        title: `${a.name} · new`,
        where: `${a.file}:${a.line}`,
        confidence: "assumed",
        responsive: true,
        assumptions: ["Rendered with no props: the canvas has no sample data for it yet", ...(a.props ? [`Props: ${a.props}`] : [])],
        findings: [
          ...(by ? [{ level: "info" as const, text: `Added in ${c.commits.length > 3 ? `${c.commits.length} commits (the latest ${c.commits[0].sha})` : c.commits.map((x) => x.sha).join(", ")}: “${by.subject}” by ${by.author}.` }] : []),
          ...a.findings,
        ],
      }),
    ),
  }
}

/**
 * The Review page gets new components from main on top of what the manifest lists. Approved components are placed on
 * a library page (placements.json); they leave Review and stay put there whatever later scans say. A component from
 * main that is no longer in the inbox is rebuilt from its id.
 */
export function componentPages(project: Project, placements: Placement[]): Page[] {
  const fresh = newFromMain(project)
  let base = project.manifest.pages.map((p) => (p.kind === "review" && fresh ? { ...p, sections: [fresh, ...p.sections] } : p))
  base = withButtonGroups(project, base)
  if (!placements.length) return withFound(project, base)
  const placed = new Set(placements.map((p) => p.id))
  const known = new Map(base.flatMap((p) => p.sections.flatMap((s) => s.entries)).map((e) => [e.id, e]))
  base = base.map((p) => ({
    ...p,
    sections: p.sections.map((s) => ({ ...s, entries: s.entries.filter((e) => !placed.has(e.id)) })).filter((s) => s.entries.length || p.kind !== "review"),
  }))
  for (const pl of placements) {
    const found =
      known.get(pl.id) ??
      (pl.id.startsWith("auto~")
        ? ({ id: pl.id, title: pl.title, where: pl.where, confidence: "assumed", responsive: true, assumptions: ["Rendered with no props: the canvas has no sample data for it yet"] } satisfies Entry)
        : undefined)
    if (!found) continue
    const e: Entry = { ...found, title: found.title.replace(/ · new$/, "") }
    base = base.map((p) =>
      p.id !== pl.page
        ? p
        : {
            ...p,
            sections: p.sections.some((s) => s.title === pl.section)
              ? p.sections.map((s) => (s.title === pl.section ? { ...s, entries: [...s.entries, e] } : s))
              : [...p.sections, { title: pl.section, entries: [e] }],
          },
    )
  }
  return withFound(project, base)
}
