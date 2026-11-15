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
import { consistencyNotes, lintNotes, type ScanDeviation, type ScanLint } from "./lint"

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
function pagesOf(project: Project, placements: Placement[]): Page[] {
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

/**
 * The canvas's pages for a project: its components, with the scan's code checks on each: the design-system linter
 * (lint.ts) and the consistency check. A screen built from the app's own page (a Next.js route) gets what is in its
 * files.
 */
export function componentPages(project: Project, placements: Placement[]): Page[] {
  const pages = pagesOf(project, placements)
  const scan = project.scan as unknown as { lint?: ScanLint; consistency?: { deviations: ScanDeviation[] }; components?: Array<{ file: string; line: number }> }
  if (!scan.lint?.ran && !scan.consistency?.deviations.length) return pages
  const components = scan.components ?? []
  // each file is one screen's: its own page's, or (a layout several pages share) the shortest route's, so what is in a
  // shared layout is reported once, not on every page under it
  const screens = ((project.setup as { screens?: Array<{ id: string; route?: string; files?: string[] }> } | undefined)?.screens ?? []).filter((s) => s.files?.length)
  const ownerOf = new Map<string, string>()
  for (const s of screens) ownerOf.set(s.files![0], s.id)
  for (const s of [...screens].sort((a, b) => (a.route ?? "").length - (b.route ?? "").length)) for (const f of s.files!.slice(1)) if (!ownerOf.has(f)) ownerOf.set(f, s.id)
  const screenFiles = new Map(screens.map((s) => [s.id, s.files!.filter((f) => ownerOf.get(f) === s.id)]))
  return pages.map((p) => ({
    ...p,
    sections: p.sections.map((s) => ({
      ...s,
      entries: s.entries.map((e) => {
        if (e.inPlace) return e
        const files = screenFiles.get(e.id)
        const notes = [...lintNotes(scan.lint, components, files ? undefined : e.where, files), ...consistencyNotes(scan.consistency?.deviations, components, files ? undefined : e.where, files)]
        return notes.length ? { ...e, findings: [...(e.findings ?? []), ...notes] } : e
      }),
    })),
  }))
}
