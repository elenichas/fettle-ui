/**
 * The pages of the Components canvas, as it shows them: the manifest's pages, new components from main on Review,
 * hand-written buttons grouped by type, approved components on the page they were placed on, and the local
 * components found on flow screens. Shared by the Components canvas and the audit, so both see the same entries.
 */
import { autoId, draftKey, type Project } from "@/projects"
import type { Entry, Note, Page, Section } from "../../model/types"
import type { Placement } from "./placements"
import { withFound } from "../flows/flows"
import { withEverything } from "./coverage"
import { fixedValues } from "../../model/workspace"
import { readPlan } from "../../fixes/consolidate"
import { draftCodesOf, lineHas } from "../../model/draft-codes"
import { consistencyNotes, hasLint, lintNotes, within, type ScanDeviation, type ScanLint } from "../../model/lint"
import type { DriftItem } from "../../fixes/theme-align"

/** Components that arrived from main since the scan before last, as Review entries rendered with no props. */
export function newFromMain(project: Project): Section | null {
  const c = project.changes
  // a component promoted to the library is not news to review: it goes straight to its library page (promotedEntries)
  // (nor is a new screen's own page component: it is on the Screens page, as a screen, marked New there)
  const added = c.added.filter((x) => !isPromotion(project, x) && !isScreenComponent(project, x))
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

/** A component that is a screen's own page (the one its route names): the screen shows it. */
const isScreenComponent = (project: Project, a: { name: string; file: string }) => !!project.setup?.screens?.some((s) => s.component === a.name && s.files?.[0] === a.file)
/** The screens main gained since the last review: their page component arrived with those commits. */
export const newScreens = (project: Project): string[] => (project.setup?.screens ?? []).filter((s) => project.changes.added.some((a) => a.name === s.component && a.file === s.files?.[0])).map((s) => s.id)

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
  // what arrived from main shows where components live, first and marked New: nothing is set apart to review. (A
  // project that still has a Review page of its own, a page app's, keeps getting them there.)
  const home = project.manifest.pages.find((p) => p.kind === "review") ?? project.manifest.pages.find((p) => p.id === "components") ?? project.manifest.pages.find((p) => p.id !== "foundations") ?? project.manifest.pages[0]
  let base = project.manifest.pages.map((p) => (p === home && fresh ? { ...p, sections: [fresh, ...p.sections] } : p))
  base = withPromoted(project, base)
  if (!placements.length) return withEverything(project, withFound(project, base)).filter(shown)
  const placed = new Set(placements.map((p) => p.id))
  const known = new Map(base.flatMap((p) => p.sections.flatMap((s) => s.entries)).map((e) => [e.id, e]))
  base = base.map((p) => ({
    ...p,
    sections: p.sections.map((s) => ({ ...s, entries: s.entries.filter((e) => !placed.has(e.id)) })).filter((s) => s.entries.length || (p.kind !== "review" && s.title !== fresh?.title)),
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
  return withEverything(project, withFound(project, base)).filter(shown)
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

/** What one value off the theme is, said for the component or screen that has it. */
const DRIFT_TEXT: Record<string, (it: DriftItem) => string> = {
  "theme-type-sizes": (it) => `Off the theme: text size ${it.value} is not on the theme's type scale${it.to ? ` (its nearest step is ${it.to})` : ""}.`,
  "theme-radii": (it) => `Off the theme: corner ${it.value} is not on the theme's radius scale${it.to ? ` (its nearest step is ${it.to})` : ""}.`,
  "theme-colours": (it) => `Off the theme: colour ${it.value} is not in the theme's palette${it.to ? ` (the theme has ${it.to})` : ": choose the theme colour it should be"}.`,
  "theme-button-corners": (it) => `Off the theme: the button${it.label ? ` “${it.label}”` : ""} has ${it.value} corners${it.to ? `; the library's button has ${it.to}` : ""}.`,
}

/**
 * What breaks the theme inside one component or screen: the Theme entry's findings (scripts/theme.mjs), each value
 * with only its places in this code. The same deviation the Theme counts shows where it is written, under the same
 * name, and leaves both once it is fixed on the canvas.
 */
export function driftNotes(drift: Note[] | undefined, components: Array<{ file: string; line: number }>, where: string | undefined, files: string[] | undefined, fixed: Map<string, Set<string>> = new Map()): Note[] {
  const out: Note[] = []
  for (const n of drift ?? []) {
    const say = DRIFT_TEXT[n.check ?? ""]
    if (!say) continue
    for (const it of n.items ?? []) {
      if (fixed.get(n.check!)?.has(it.value)) continue
      const at = (it.at ?? []).filter((p) => {
        const m = /^(.*):(\d+)$/.exec(p)
        return !!m && within({ file: m[1], line: Number(m[2]) }, components, where, files)
      })
      if (!at.length) continue
      out.push({ level: n.level, check: n.check, text: say(it), where: at[0], items: [{ ...it, count: at.length, at, files: [...new Set(at.map((p) => p.replace(/:\d+$/, "")))] }] })
    }
  }
  return out
}

/** Which of a screen's files are its own: its page's, or (a layout several pages share) the shortest route's. */
function screenFilesOf(project: Project): Map<string, string[]> {
  // each file is one screen's: its own page's, or (a layout several pages share) the shortest route's, so what is in a
  // shared layout is reported once, not on every page under it
  const screens = (project.setup?.screens ?? []).filter((s) => s.files?.length)
  const ownerOf = new Map<string, string>()
  for (const s of screens) ownerOf.set(s.files![0], s.id)
  for (const s of [...screens].sort((a, b) => (a.route ?? "").length - (b.route ?? "").length)) for (const f of s.files!.slice(1)) if (!ownerOf.has(f)) ownerOf.set(f, s.id)
  return new Map(screens.map((s) => [s.id, s.files!.filter((f) => ownerOf.get(f) === s.id)]))
}

/**
 * The Theme's findings as they stand with the fixes made on the canvas: a value a component's or a screen's fix no
 * longer has is not open there any more, so it leaves the Theme's count too (before the fix is sent and main
 * rescanned). Each value keeps only the places still open.
 */
function driftWithFixes(project: Project, pages: Page[], drift: Note[] | undefined): Note[] | undefined {
  const codes = draftCodesOf(project.manifest.id)
  // a button built on a screen whose fate was decided there (the shared button, a new component, kept, removed) is
  // not an open question about its corners any more
  const decided = Object.keys(readPlan(project.manifest.id).choices)
  if (!drift?.length || (!Object.keys(codes).length && !decided.length)) return drift
  const components = (project.scan as unknown as { components?: Array<{ file: string; line: number }> }).components ?? []
  const screenFiles = screenFilesOf(project)
  const done = new Set<string>()
  for (const n of drift) if (n.check === "theme-button-corners") for (const it of n.items ?? []) for (const p of it.at ?? []) if (decided.includes(p)) done.add(`${n.check}\0${it.value}\0${p}`)
  for (const e of pages.flatMap((p) => p.sections.flatMap((s) => s.entries))) {
    const code = codes[draftKey(e.id)]
    if (!code || e.inPlace || e.id === "themes") continue
    const files = screenFiles.get(e.id)
    for (const n of driftNotes(drift, components, files ? undefined : e.where, files)) {
      const it = n.items![0]
      // (a button with no corners written has no class to look for: it stays until main is rescanned)
      if (!it.add && !lineHas(code, [it.value])) for (const p of it.at ?? []) done.add(`${n.check}\0${it.value}\0${p}`)
    }
  }
  if (!done.size) return drift
  return drift
    .map((n) => ({
      ...n,
      items: n.items?.flatMap((it) => {
        if (!it.at?.length) return [it]
        const at = it.at.filter((p) => !done.has(`${n.check}\0${it.value}\0${p}`))
        return at.length ? [{ ...it, at, count: at.length, files: [...new Set(at.map((p) => p.replace(/:\d+$/, "")))] }] : []
      }),
    }))
    .filter((n) => !n.items || n.items.length)
}

/** What breaks the theme now: the scan's findings, less what the fixes on the canvas took care of. */
export function themeDriftNow(project: Project): Note[] {
  const drift = (project.scan as unknown as { themeDrift?: Note[] }).themeDrift
  return driftWithFixes(project, pagesOf(project, []), drift) ?? []
}

export function componentPages(project: Project, placements: Placement[]): Page[] {
  const drift = (project.scan as unknown as { themeDrift?: Note[] }).themeDrift
  const fixed = fixedValues(project.manifest.id)
  const base = pagesOf(project, placements)
  const pages = withThemeDrift(base, driftWithFixes(project, base, drift), fixed)
  const scan = project.scan as unknown as { lint?: ScanLint; consistency?: { deviations: ScanDeviation[] }; components?: Array<{ file: string; line: number }>; duplicates?: Duplicate[][] }
  if (!hasLint(scan.lint) && !scan.consistency?.deviations.length && !scan.duplicates?.length && !drift?.length) return pages
  const components = scan.components ?? []
  const screenFiles = screenFilesOf(project)
  const decidedButtons = Object.keys(readPlan(project.manifest.id).choices)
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
        if (e.inPlace || e.id === "themes") return dup.length ? { ...e, findings: [...(e.findings ?? []), ...dup] } : e
        const files = screenFiles.get(e.id)
        const off = driftNotes(drift, components, files ? undefined : e.where, files, fixed).filter((n) => !(n.check === "theme-button-corners" && decidedButtons.includes(n.where ?? "")))
        // the linter reports the same typed value ("text-[10px]" hardcodes…): it is said once, as what it is. That
        // holds once the value is fixed on the canvas from the Theme too: the linter's copy of it leaves with it,
        // or a colour just aligned with the theme would come back as a lint finding with nothing left to point at.
        const known = driftNotes(drift, components, files ? undefined : e.where, files)
        const same = (n: Note) => known.some((d) => d.items![0].at!.includes(n.where ?? "") && n.text.includes(`"${d.items![0].value}"`))
        const notes = [...dup, ...off, ...lintNotes(scan.lint, components, files ? undefined : e.where, files).filter((n) => !same(n)), ...consistencyNotes(scan.consistency?.deviations, components, files ? undefined : e.where, files)]
        return notes.length ? { ...e, findings: [...(e.findings ?? []), ...notes] } : e
      }),
    })),
  }))
}
