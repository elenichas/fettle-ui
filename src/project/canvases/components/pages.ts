/**
 * The pages of the Components canvas, as it shows them: the manifest's pages, new components from main on Review,
 * hand-written buttons grouped by type, approved components on the page they were placed on, and the local
 * components found on flow screens. Shared by the Components canvas and the audit, so both see the same entries.
 */
import { autoId, type Project } from "@/projects"
import type { Entry, Note, Page, Section } from "../../model/types"
import type { Placement } from "./placements"
import { withButtonGroups } from "../../fixes/consolidate"
import { withFound } from "../flows/flows"
import { fixedValues } from "../../model/workspace"
import { consistencyNotes, hasLint, lintNotes, type ScanDeviation, type ScanLint } from "../../model/lint"

/** Components that arrived from main since the scan before last, as Review entries rendered with no props. */
export function newFromMain(project: Project): Section | null {
  const c = project.changes
  // a component promoted to the library is not news to review: it goes straight to its library page (promotedEntries)
  const added = c.added.filter((x) => !isPromotion(project, x))
  if (!added.length) return null
  const by = c.commits[0]
  return {
    title: "New from main",
    blurb: `${c.commits.length} commit${c.commits.length > 1 ? "s" : ""} since the last review (${c.from} → ${c.to}). New components are rendered with no props, so check what they need.`,
    entries: added.map(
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

/** A component main gained in a library file while losing one of the same name elsewhere: it was moved in (promoted). */
const isPromotion = (project: Project, a: { name: string; file: string }) =>
  (project.config.library ?? []).includes(a.file) && project.changes.removed.some((r) => r.name === a.name && r.file !== a.file)

/**
 * Promoted components, placed where they now live: in the section of the library page that already shows that
 * file's components (or a section of their own), with a note of where they came from. Nothing to decide.
 */
function withPromoted(project: Project, pages: Page[]): Page[] {
  const moved = project.changes.added.filter((a) => isPromotion(project, a))
  if (!moved.length) return pages
  const known = new Set(pages.flatMap((p) => p.sections.flatMap((s) => s.entries)).map((e) => e.where?.replace(/:\d+$/, "") + "~" + e.title))
  const target = pages.find((p) => p.id === "components") ?? pages.find((p) => p.kind !== "review")
  if (!target) return pages
  return pages.map((p) => {
    if (p !== target) return p
    let sections = p.sections
    for (const a of moved) {
      if (known.has(`${a.file}~${a.name}`)) continue
      const from = project.changes.removed.find((r) => r.name === a.name)?.file
      const entry: Entry = {
        id: autoId(a.file, a.name),
        title: a.name,
        where: `${a.file}:${a.line}`,
        confidence: "assumed",
        assumptions: ["Rendered with no props: it has no sample content yet"],
        findings: [{ level: "info", text: `Promoted to the library${from ? ` from ${from}` : ""} (${project.changes.to}). Give it sample content to see its states.` }],
      }
      const at = sections.findIndex((sec) => sec.entries.some((e) => e.where?.startsWith(`${a.file}:`)))
      sections = at >= 0 ? sections.map((sec, i) => (i === at ? { ...sec, entries: [...sec.entries, entry] } : sec)) : [...sections, { title: "Promoted", entries: [entry] }]
    }
    return { ...p, sections }
  })
}

/**
 * The Review page gets new components from main on top of what the manifest lists. Approved components are placed on
 * a library page (placements.json); they leave Review and stay put there whatever later scans say. A component from
 * main that is no longer in the inbox is rebuilt from its id.
 */
/** A Review page with nothing on it is left out (an onboarded project has one only while something waits there). */
const shown = (p: Page) => p.kind !== "review" || p.sections.some((s) => s.entries.length)

function pagesOf(project: Project, placements: Placement[]): Page[] {
  const fresh = newFromMain(project)
  let base = project.manifest.pages.map((p) => (p.kind === "review" && fresh ? { ...p, sections: [fresh, ...p.sections] } : p))
  base = withPromoted(project, withButtonGroups(project, base))
  if (!placements.length) return withFound(project, base).filter(shown)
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
  return withFound(project, base).filter(shown)
}

/**
 * The canvas's pages for a project: its components, with the scan's code checks on each: the design-system linter
 * (lint.ts) and the consistency check. A screen built from the app's own page (a Next.js route) gets what is in its
 * files.
 */
type Duplicate = { name: string; file: string; line: number; props?: string }
/**
 * Components the scan found written twice (the same props under two names): a note on each, naming the other, so
 * they show in Checks and the Audit groups them as Duplicates. Deciding is done by comparing the two on the canvas.
 */
export function duplicateNotes(groups: Duplicate[][] | undefined, e: Pick<Entry, "where" | "inPlace" | "title">): Note[] {
  const mine = (d: Duplicate) => e.where === `${d.file}:${d.line}` || (!!e.inPlace && e.inPlace.component === d.name && !!e.where?.startsWith(`${d.file}:`))
  return (groups ?? [])
    .filter((g) => g.some(mine))
    .map((g) => {
      const others = g.filter((d) => !mine(d))
      return {
        level: "warn" as const,
        check: "duplicate",
        text: `Duplicate of ${others.map((d) => `${d.name} (${d.file}:${d.line})`).join(" and ")}: the same props${g[0].props ? ` ${g[0].props}` : ""}. Merge them (Merge duplicates, in Checks): keep one, or pick and choose from both.`,
      }
    })
}

/**
 * Where the code departs from the theme (scripts/theme.mjs): alerts on the Theme entry, so its card shows the theme
 * alone and what is off it reads as findings, like any component's.
 */
export function withThemeDrift(pages: Page[], drift: Note[] | undefined, /** values fixed on the canvas, by check (workspace.ts): not open any more */ fixed: Map<string, Set<string>> = new Map()): Page[] {
  // what is still open: each finding with the values not fixed on the canvas, and none once all of them are
  const notes = (drift ?? [])
    .map(({ level, text, check, items }) => ({ level, text, check, items: items?.filter((i) => !fixed.get(check ?? "")?.has(i.value)) }))
    .filter((n) => !n.items || n.items.length)
  if (!notes.length) return pages
  return pages.map((p) => ({ ...p, sections: p.sections.map((s) => ({ ...s, entries: s.entries.map((e) => (e.id === "themes" ? { ...e, findings: [...(e.findings ?? []), ...notes] } : e)) })) }))
}

export function componentPages(project: Project, placements: Placement[]): Page[] {
  const pages = withThemeDrift(pagesOf(project, placements), (project.scan as unknown as { themeDrift?: Note[] }).themeDrift, fixedValues(project.manifest.id))
  const scan = project.scan as unknown as { lint?: ScanLint; consistency?: { deviations: ScanDeviation[] }; components?: Array<{ file: string; line: number }>; duplicates?: Duplicate[][] }
  if (!hasLint(scan.lint) && !scan.consistency?.deviations.length && !scan.duplicates?.length) return pages
  const components = scan.components ?? []
  // each file is one screen's: its own page's, or (a layout several pages share) the shortest route's, so what is in a
  // shared layout is reported once, not on every page under it
  const screens = ((project.setup as { screens?: Array<{ id: string; route?: string; files?: string[] }> } | undefined)?.screens ?? []).filter((s) => s.files?.length)
  const ownerOf = new Map<string, string>()
  for (const s of screens) ownerOf.set(s.files![0], s.id)
  for (const s of [...screens].sort((a, b) => (a.route ?? "").length - (b.route ?? "").length)) for (const f of s.files!.slice(1)) if (!ownerOf.has(f)) ownerOf.set(f, s.id)
  const screenFiles = new Map(screens.map((s) => [s.id, s.files!.filter((f) => ownerOf.get(f) === s.id)]))
  // an exported constant (EASE, a list of options) that onboarding listed next to the components is not one: the scan
  // knows which names are components
  const isComponent = new Set((scan.components ?? []).map((c) => (c as { name?: string }).name))
  const constant = (e: Entry) => /^[A-Z][A-Z0-9_]+$/.test(e.title) && !!e.where && !isComponent.has(e.title)
  return pages.map((p) => ({
    ...p,
    sections: p.sections.map((s) => ({
      ...s,
      entries: s.entries.filter((e) => !constant(e)).map((e) => {
        const dup = duplicateNotes(scan.duplicates, e)
        if (e.inPlace) return dup.length ? { ...e, findings: [...(e.findings ?? []), ...dup] } : e
        const files = screenFiles.get(e.id)
        const notes = [...dup, ...lintNotes(scan.lint, components, files ? undefined : e.where, files), ...consistencyNotes(scan.consistency?.deviations, components, files ? undefined : e.where, files)]
        return notes.length ? { ...e, findings: [...(e.findings ?? []), ...notes] } : e
      }),
    })),
  }))
}
