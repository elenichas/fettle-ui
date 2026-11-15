/**
 * The Audit canvas: every open issue on the project, by priority, as a list to triage. Issues that recur are grouped
 * into patterns (one fix for all of them). Each issue opens on the Components canvas or on the Map, can be marked
 * intentional or filed, and the whole list can be handed to an agent as files.
 */
import { setUrlParams, urlParam } from "./url-state"
import { sidebarStartsOpen } from "./store"
import { useEffect, useMemo, useState } from "react"
import { AnimatePresence } from "motion/react"
import { ArrowUpRight, ChevronRight, CircleCheck, ExternalLink, FileCode2, Network, RotateCcw, Search } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { Sidebar, SidebarToggle } from "./sidebar"
import { useRepoStatus } from "./repo-status"
import { CanvasSwitch, type CanvasId } from "./canvas-switch"
import { useToolbarHeight } from "./project-toolbar"
import { ROUTE } from "./issues"
import { KIND_LABEL, STATUS, type FindingKind } from "./review-model"
import { IMPACT_LABEL, PRIORITY_STYLE, countBy, filterIssues, type AuditFilter, type AuditIssue, type Impact, type Pattern, type Priority } from "./audit"
import { UNKNOWN_WIDTH, useAudit, type Audit } from "./audit-data"
import { AiActivity } from "./ai-activity"
import { PatternActions } from "./pattern-actions"
import { FamilyDecision } from "./family-decision"
import { ExportForAgents } from "./agent-export-button"

type Props = {
  project: Project
  /** Open an entry on the Components canvas (its Checks tab). */
  openEntry: (id: string) => void
  /** Open a flow screen on the Map. */
  openOnMap: (screenKey: string) => void
  setCanvas: (c: CanvasId) => void
}

const PRIORITIES: Priority[] = ["P1", "P2", "P3", "P4"]
const STATUSES = [
  ["open", "Open"],
  ["intentional", "Intentional"],
  ["filed", "Filed"],
  ["all", "All"],
] as const

export function AuditCanvas({ project, openEntry, openOnMap, setCanvas }: Props) {
  const { manifest } = project
  const audit = useAudit(project)
  const repo = useRepoStatus()
  const toolbar = useToolbarHeight()
  const [sidebarOpen, setSidebarOpen] = useState(sidebarStartsOpen)
  // the filters and the open issue live in the address: a link shows the same list, opened at the same issue
  const [filter, setFilter] = useState<AuditFilter>(() => ({
    priority: (urlParam("pr") ?? "").split(",").filter((p): p is Priority => /^P[1-4]$/.test(p)),
    impact: (urlParam("im") ?? "") as Impact | "",
    kind: (urlParam("k") ?? "") as FindingKind | "",
    status: (STATUSES.some(([id]) => id === urlParam("st")) ? urlParam("st") : "open") as AuditFilter["status"],
    q: urlParam("q") ?? "",
  }))
  const [openId, setOpenId] = useState<string | null>(() => urlParam("i"))
  useEffect(() => setUrlParams({ i: openId, pr: filter.priority?.join(",") || null, im: filter.impact || null, k: filter.kind || null, st: filter.status === "open" ? null : filter.status, q: filter.q || null }), [openId, filter])
  // an issue opened by a link is scrolled to once the list is there
  useEffect(() => {
    if (!openId) return
    const t = setTimeout(() => document.querySelector(`[data-issue="${CSS.escape(openId)}"]`)?.scrollIntoView({ block: "start" }), 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const set = (f: Partial<AuditFilter>) => setFilter((x) => ({ ...x, ...f }))

  const all = audit.issues
  // counts on each control: what the other filters leave
  const byStatus = countBy(filterIssues(all, { ...filter, status: "all" }), (x) => x.status)
  const byPriority = countBy(filterIssues(all, { ...filter, priority: [] }), (x) => x.priority.level)
  const shown = filterIssues(all, filter)
  const impacts = [...new Set(all.map((x) => x.impact))]
  const kinds = [...new Set(all.map((x) => x.kind))]
  // most places first (one fix that reaches the most), or most urgent first
  const [sort, setSort] = useState<"places" | "priority">(() => (urlParam("so") === "priority" ? "priority" : "places"))
  useEffect(() => setUrlParams({ so: sort === "priority" ? "priority" : null }), [sort])
  const groups = useMemo(() => checkGroups(shown, audit.patterns, sort), [shown, audit.patterns, sort])
  const open = filterIssues(all, { status: "open" })

  return (
    <div className="bg-muted/30 relative h-full w-full">
      <AnimatePresence>{sidebarOpen && <Sidebar key="sidebar" current={manifest.id} canvas="audit" setCanvas={setCanvas} {...repo} />}</AnimatePresence>

      <div ref={toolbar} className="pointer-events-none absolute top-3 right-3 z-10 flex flex-wrap items-start justify-between gap-2 transition-[left] duration-200" style={{ left: sidebarOpen ? 284 : 12 }}>
        <div className="bg-background/90 pointer-events-auto flex items-center gap-1 rounded-xl border p-1 shadow-sm backdrop-blur">
          <SidebarToggle open={sidebarOpen} onToggle={() => (localStorage.setItem("motioncn:sidebar", String(!sidebarOpen)), setSidebarOpen(!sidebarOpen))} />
          <CanvasSwitch project={project} current="audit" set={setCanvas} />
        </div>
        <div className="bg-background/90 pointer-events-auto flex items-center gap-1 rounded-xl border p-1 shadow-sm backdrop-blur">
          <AiActivity project={project.manifest.id} />
          <ExportForAgents project={project} audit={audit} />
        </div>
      </div>

      <main className="absolute inset-x-0 bottom-0 overflow-y-auto transition-[padding] duration-200" style={{ paddingLeft: sidebarOpen ? 284 : 12, top: "var(--canvas-top, 64px)" }}>
        <div className="mx-auto max-w-5xl px-4 pb-24">
          <header className="mb-5">
            <p className="text-muted-foreground text-sm">
              {manifest.name}
              {/* what this report is of: the code it read, and when the checks last measured it */}
              <span className="ml-2 text-[12px]" title={`Scanned ${new Date(project.scan.scannedAt).toLocaleString()}`}>
                · code at <code className="font-mono">{String(project.scan.commit).slice(0, 7)}</code>, scanned {new Date(project.scan.scannedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                {audit.live.lastAt ? ` · last checked ${new Date(audit.live.lastAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}
              </span>
            </p>
            <h1 className="text-2xl font-semibold tracking-tight">Audit</h1>
            <p className="text-muted-foreground mt-1 text-sm">
              {open.length} open issue{open.length === 1 ? "" : "s"}
              {PRIORITIES.map((p) => {
                const n = open.filter((x) => x.priority.level === p).length
                return n ? ` · ${n} ${p}` : ""
              }).join("")}
              .{" "}
              {!audit.live.checked
                ? "No live checks yet: these are the review's notes. The live checks are running in the background."
                : audit.live.checked < audit.live.total
                  ? `Live checks from ${audit.live.checked} of ${audit.live.total} components; ${audit.live.total - audit.live.checked === 1 ? "the other is" : "the rest are"} being checked in the background.${audit.live.unseen ? ` ${audit.live.unseen} could not be checked: they are on none of the mapped screens.` : ""}`
                  : `Live checks from all ${audit.live.total} components.${audit.live.unseen ? ` ${audit.live.unseen} could not be checked: they are on none of the mapped screens.` : ""}`}
              {/* what "checked" covers: which widths and themes were measured, and how many components each */}
              {audit.live.checked > 0 && Object.keys(audit.live.widths).length > 0 && (
                <span className="text-muted-foreground block text-[12.5px]">
                  Checked at {Object.entries(audit.live.widths).map(([w, n]) => `${w === "Frame" ? "its own size" : w} (${n})`).join(", ")}
                  {Object.keys(audit.live.themes).length > 0 && `, in ${Object.entries(audit.live.themes).map(([t, n]) => `${t} (${n})`).join(", ")}`}. A width or theme not listed was not checked.
                  {audit.live.widths[UNKNOWN_WIDTH] > 0 && ` ${audit.live.widths[UNKNOWN_WIDTH]} were checked before widths were recorded; they are being checked again in the background.`}
                </span>
              )}
              <CodeChecks project={project} issues={audit.issues} />
            </p>
          </header>

          {/* on a phone the filters wrap to several rows: they scroll away there instead of covering the list */}
          <div className="bg-background sticky top-0 z-[1] mb-4 flex flex-wrap items-center gap-2 rounded-xl border p-2 shadow-sm max-sm:static">
            <div role="group" aria-label="Status" className="bg-muted flex items-center rounded-lg p-0.5">
              {STATUSES.map(([id, label]) => (
                <button key={id} aria-pressed={filter.status === id} onClick={() => set({ status: id })} className={cn("flex h-7 items-center gap-1 rounded-md px-2 text-[13px] font-medium", filter.status === id ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                  {label}
                  <span className="text-[12px] tabular-nums opacity-70">{id === "all" ? Object.values(byStatus).reduce((a, b) => a + (b ?? 0), 0) : (byStatus[id] ?? 0)}</span>
                </button>
              ))}
            </div>
            <span className="bg-border h-6 w-px" />
            <div className="flex items-center gap-1" aria-label="Priority">
              {PRIORITIES.map((p) => {
                const on = filter.priority?.includes(p)
                return (
                  <button
                    key={p}
                    aria-pressed={on}
                    onClick={() => set({ priority: on ? filter.priority!.filter((x) => x !== p) : [...(filter.priority ?? []), p] })}
                    className={cn("flex h-7 items-center gap-1 rounded-md border px-2 text-[12px] font-semibold tabular-nums", on ? PRIORITY_STYLE[p] + " border-transparent" : "text-muted-foreground hover:bg-accent")}
                    title={PRIORITY_HINT[p]}
                  >
                    {p} <span className="font-normal opacity-80">{byPriority[p] ?? 0}</span>
                  </button>
                )
              })}
            </div>
            <span className="bg-border h-6 w-px" />
            <select aria-label="Impact" value={filter.impact} onChange={(e) => set({ impact: e.target.value as Impact | "" })} className="hover:bg-accent h-7 rounded-md bg-transparent px-1 text-[13px] font-medium outline-none">
              <option value="">Any impact</option>
              {impacts.map((i) => <option key={i} value={i}>{IMPACT_LABEL[i]}</option>)}
            </select>
            <select aria-label="Kind" value={filter.kind} onChange={(e) => set({ kind: e.target.value as FindingKind | "" })} className="hover:bg-accent h-7 rounded-md bg-transparent px-1 text-[13px] font-medium outline-none">
              <option value="">Any kind</option>
              {kinds.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
            <label className="ml-auto flex h-7 items-center gap-1.5 rounded-md border px-2">
              <Search className="text-muted-foreground size-3.5" />
              <input value={filter.q} onChange={(e) => set({ q: e.target.value })} placeholder="Component or file" aria-label="Find a component or file" className="w-40 bg-transparent text-[13px] outline-none" />
            </label>
          </div>

          {!!audit.unmatchedTriage.length && <UnmatchedDecisions audit={audit} />}

          {!shown.length && (
            <div className="bg-background text-muted-foreground flex items-center gap-2 rounded-xl border p-6 text-sm">
              <CircleCheck className="size-4 text-emerald-600" />
              {all.length
                ? !open.length && filter.status === "open" && !filter.q && !filter.kind && !filter.impact && !filter.priority?.length
                  ? (
                    <span>
                      No open issues.{" "}
                      {(["intentional", "filed"] as const).filter((k) => byStatus[k]).map((k) => `${byStatus[k]} ${k === "intentional" ? "marked intentional" : "filed as a ticket"}`).join(", ")}
                      {" · "}
                      <button onClick={() => set({ status: "all" })} className="text-foreground font-medium underline underline-offset-2">Show them</button>
                    </span>
                  )
                  : "Nothing matches these filters."
                : !audit.live.checked
                  ? "Nothing to show yet, and nothing passed yet either: no component has been checked live. The checks are running in the background; their issues appear here as they finish."
                  : audit.live.checked < audit.live.total
                    ? `No open issues in the ${audit.live.checked === 1 ? "one component" : `${audit.live.checked} components`} checked so far; ${audit.live.total - audit.live.checked === 1 ? "one is" : `${audit.live.total - audit.live.checked} are`} still being checked.`
                    : `No open issues: all ${audit.live.total} components were checked live${audit.live.unseen ? ` (${audit.live.unseen} more are on none of their screens and could not be)` : ""}, and nothing in them needs fixing.`}
            </div>
          )}

          {!!groups.length && (
            <div className="mb-2 flex items-center gap-2 text-[13px]">
              <span className="text-muted-foreground">
                {groups.length} kind{groups.length === 1 ? "" : "s"} of problem · {groups.reduce((n, g) => n + g.places, 0)} places
              </span>
              <label className="ml-auto flex items-center gap-1.5">
                <span className="text-muted-foreground">Sort by</span>
                <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as "places" | "priority")} className="hover:bg-accent h-7 rounded-md border bg-transparent px-1.5 text-[13px] font-medium outline-none">
                  <option value="places">Most places</option>
                  <option value="priority">Priority</option>
                </select>
              </label>
            </div>
          )}
          <div className="space-y-3">
            {groups.map((g) => (
              <CheckGroupRow key={g.id} group={g} {...{ project, audit, openId, setOpenId, openEntry, openOnMap }} />
            ))}
          </div>
        </div>
      </main>
    </div>
  )
}

/**
 * Decisions saved under an earlier id that can no longer be placed on one issue (a same-named component was added,
 * and the record does not say which one it was made on). Not guessed and not dropped: someone reattaches them.
 */
function UnmatchedDecisions({ audit }: { audit: Audit }) {
  return (
    <section aria-labelledby="unmatched-decisions" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      <h2 id="unmatched-decisions" className="font-medium">
        {audit.unmatchedTriage.length === 1 ? "An earlier decision needs" : `${audit.unmatchedTriage.length} earlier decisions need`} reattaching
      </h2>
      <p className="mt-0.5 text-xs leading-snug">
        {audit.unmatchedTriage.length === 1 ? "It was" : "They were"} saved before components with the same name were told apart, so the canvas cannot tell which one {audit.unmatchedTriage.length === 1 ? "it belongs" : "each belongs"} to. Until reattached, the issues show as open.
      </p>
      <ul className="mt-2 space-y-2">
        {audit.unmatchedTriage.map(({ key, triage, candidates }) => (
          <li key={key} className="rounded-lg border border-amber-200 bg-white p-2 text-xs">
            <p>
              <span className="font-medium">{triage.state === "filed" ? "Filed" : "Intentional"}</span>
              {triage.state === "filed" && triage.url ? (
                <>
                  {" as "}
                  <a href={triage.url} target="_blank" rel="noreferrer" className="break-all underline underline-offset-2">{triage.url}</a>
                </>
              ) : triage.note ? `: ${triage.note}` : ""}
              <span className="text-muted-foreground"> · {candidates[0].title}</span>
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {candidates.map((c) => (
                <button key={c.id} onClick={() => audit.reattach(key, c)} className="hover:bg-accent rounded-md border px-2 py-1 font-medium" title={c.id}>
                  Attach to {c.entryTitle}{c.where ? ` (${c.where})` : ""}
                </button>
              ))}
              <button onClick={() => audit.reattach(key, null)} className="text-muted-foreground hover:bg-accent rounded-md px-2 py-1">
                Discard it
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** What the scan's code checks covered: the design-system linter and the consistency check (no AI). */
function CodeChecks({ project, issues }: { project: Project; issues: AuditIssue[] }) {
  const scan = project.scan as unknown as { lint?: { ran: boolean; tool: string; version?: string; reason?: string; findings: unknown[] }; consistency?: { families: unknown[]; deviations: unknown[] } }
  const placed = (prefix: string) => issues.filter((x) => x.check.startsWith(prefix)).reduce((n, x) => n + x.findings.length, 0)
  const parts: string[] = []
  if (scan.lint?.ran) {
    const n = scan.lint.findings.length
    const here = placed("lint-")
    parts.push(`Design-system lint (${scan.lint.tool} ${scan.lint.version}): ${n} finding${n === 1 ? "" : "s"}, ${here} on components and screens here${n > here ? `; the other ${n - here} are in files the canvas does not show, and in the export (code-checks.json)` : ""}.`)
  } else if (scan.lint) parts.push(`Design-system lint not run: ${scan.lint.reason}.`)
  if (scan.consistency) {
    const n = scan.consistency.deviations.length
    parts.push(`Consistency: ${scan.consistency.families.length} families of look-alike surfaces and component uses, ${n ? `${n} that differ from the rest (${placed("consistency-")} here)` : "none differing from the rest"}.`)
  }
  if (!parts.length) return null
  return <span className="text-muted-foreground block text-[12.5px]">{parts.join(" ")}</span>
}

/** Priorities on screens ("dev mode"): the highest open priority of the issues each screen shows, and how many. */
export function PriorityChip({ p }: { p?: { level: Priority; count: number } }) {
  if (!p) return null
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[12px] font-semibold tabular-nums", PRIORITY_STYLE[p.level])} title={`${p.count} open issue${p.count > 1 ? "s" : ""} on this screen; the highest is ${p.level}. See the Audit canvas.`}>
      {p.level} · {p.count} open
    </span>
  )
}

const PRIORITY_HINT: Record<Priority, string> = {
  P1: "Blocks people (accessibility or a broken task), at high severity",
  P2: "Blocks people at medium severity, or a serious inconsistency",
  P3: "Worth fixing: inconsistency, or a minor accessibility gap",
  P4: "Polish",
}

type RowContext = { project: Project; audit: Audit; openId: string | null; setOpenId: (id: string | null) => void; openEntry: (id: string) => void; openOnMap: (key: string) => void }

/** One kind of problem across the project: the same check in every component it is in, or a consolidation plan. */
type CheckGroup = { id: string; title: string; issues: AuditIssue[]; places: number; components: number; priority: Priority; consolidation?: Pattern }

/** Every element or line a finding is about counts as a place: the 3 small targets in one component are 3. */
const placesOf = (x: AuditIssue) => Math.max(1, x.findings.filter((f) => !/^Decided for the whole family/.test(f)).length)

export function checkGroups(issues: AuditIssue[], patterns: Pattern[], sort: "places" | "priority"): CheckGroup[] {
  const out: CheckGroup[] = []
  const used = new Set<string>()
  for (const p of patterns.filter((p) => p.kind === "consolidation")) {
    const list = issues.filter((x) => p.children.includes(x.id))
    if (!list.length) continue
    list.forEach((x) => used.add(x.id))
    out.push({ id: p.id, title: p.title, issues: list, places: list.reduce((n, x) => n + placesOf(x), 0), components: new Set(list.map((x) => x.component)).size, priority: p.priority, consolidation: p })
  }
  const byCheck = new Map<string, AuditIssue[]>()
  for (const x of issues) if (!used.has(x.id)) byCheck.set(x.check, [...(byCheck.get(x.check) ?? []), x])
  for (const [check, list] of byCheck) {
    const first = list[0]
    // the check, without the component the issue names ("Text contrast too low: Counter" → "Text contrast too low")
    const title = first.title.replace(new RegExp(`:\\s*${first.component.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), "").split(" · ")[0]
    out.push({ id: `check.${check}`, title, issues: [...list].sort((a, b) => placesOf(b) - placesOf(a)), places: list.reduce((n, x) => n + placesOf(x), 0), components: new Set(list.map((x) => x.component)).size, priority: list.map((x) => x.priority.level).sort()[0] })
  }
  const byPlaces = (a: CheckGroup, b: CheckGroup) => b.places - a.places || b.components - a.components
  return out.sort((a, b) => (sort === "places" ? byPlaces(a, b) || a.priority.localeCompare(b.priority) : a.priority.localeCompare(b.priority) || byPlaces(a, b)))
}

function CheckGroupRow({ group: g, ...ctx }: { group: CheckGroup } & RowContext) {
  const has = g.issues.some((x) => x.id === ctx.openId)
  const [open, setOpen] = useState(has)
  const route = g.issues[0].fix.route
  const R = ROUTE[route]
  const underway = g.issues.filter((x) => x.entryStatus && FIX_PROGRESS.has(x.entryStatus)).length
  const settleable = g.issues.filter((x) => x.status === "open")
  const settleAll = () => {
    const note = prompt(`Why is "${g.title}" fine as it is, in ${settleable.length === 1 ? "this component" : `all ${settleable.length} components`}? (shown to everyone)`)
    if (!note?.trim()) return
    for (const x of settleable) ctx.audit.setTriage(x, { state: "intentional", note: note.trim() })
  }
  return (
    <section className="bg-background overflow-hidden rounded-xl border">
      <div className="flex items-start gap-2 px-3 py-2.5">
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 flex-1 items-start gap-2 text-left">
          <ChevronRight className={cn("text-muted-foreground mt-1 size-4 shrink-0 transition-transform", open && "rotate-90")} />
          <span className={cn("mt-0.5 shrink-0 rounded px-1.5 text-[12px] font-semibold", PRIORITY_STYLE[g.priority])}>{g.priority}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">{g.title}</span>
            <span className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]">
              <span>
                <b className="text-foreground tabular-nums">{g.places}</b> place{g.places === 1 ? "" : "s"} in <b className="text-foreground tabular-nums">{g.components}</b> component{g.components === 1 ? "" : "s"}
              </span>
              {!g.consolidation && <span className={cn("rounded-full px-1.5 text-[12px] font-medium", R.className)} title={R.hint}>{R.label}</span>}
              {underway > 0 && <span className="rounded-full bg-fuchsia-500/15 px-1.5 text-[12px] font-semibold text-fuchsia-700">{underway} with a fix under way</span>}
            </span>
          </span>
        </button>
        {!g.consolidation && (
          <div className="flex shrink-0 items-center gap-1.5">
            {settleable.length > 0 && (
              <button onClick={settleAll} className="hover:bg-accent text-muted-foreground hover:text-foreground flex h-7 items-center rounded-md border px-2 text-[12px] font-medium" title="Mark it fine as it is everywhere it occurs, with one reason. The components' Checks show it settled too.">
                {settleable.length > 1 ? "Settle all" : "Settle"}
              </button>
            )}
            <PatternActions project={ctx.project} issues={g.issues} />
          </div>
        )}
      </div>
      {g.consolidation && <p className="text-muted-foreground -mt-1 px-9 pb-2.5 text-[13px]">{g.consolidation.goal}</p>}
      {g.id.startsWith("check.consistency-") && <div className="px-9 pb-2.5"><FamilyDecision project={ctx.project} audit={ctx.audit} check={g.id.slice("check.".length)} /></div>}
      {open && (
        <ul className="divide-y border-t">
          {g.issues.map((x) => (
            <IssueRow key={x.id} issue={x} {...ctx} />
          ))}
        </ul>
      )}
    </section>
  )
}

const FIX_PROGRESS = new Set<string>(["fix-drafted", "sketch", "approved", "needs-code", "applying", "apply-failed", "in-branch", "merged", "merged-failing", "removal", "flagged"])

function IssueRow({ issue: x, project, audit, openId, setOpenId, openEntry, openOnMap }: { issue: AuditIssue } & RowContext) {
  const expanded = openId === x.id
  // the component's own status only when it says how a fix is getting on: "Nothing open" or "In library" on a row that
  // is an open issue would contradict it
  const st = x.entryStatus && FIX_PROGRESS.has(x.entryStatus) ? STATUS[x.entryStatus] : null
  const onMap = project.flows.length > 0 && !!x.screens[0]
  return (
    <li data-issue={x.id} className={cn("scroll-mt-40 max-sm:scroll-mt-4", expanded && "bg-accent/30")}>
      <div className="flex items-start gap-3 px-3 py-2.5">
        <span className={cn("mt-0.5 shrink-0 rounded px-1.5 text-[12px] font-semibold tabular-nums", PRIORITY_STYLE[x.priority.level])} title={x.priority.rationale}>{x.priority.level}</span>
        <button onClick={() => setOpenId(expanded ? null : x.id)} aria-expanded={expanded} className="min-w-0 flex-1 text-left">
          <span className="block text-[14px] font-medium">{x.title}</span>
          <span className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
            <span className="text-foreground font-medium tabular-nums">{placesOf(x)} place{placesOf(x) === 1 ? "" : "s"}</span>
            <span>{IMPACT_LABEL[x.impact]}</span>
            {x.screens.length > 0 && <span>on {x.screens.length} screen{x.screens.length > 1 ? "s" : ""}</span>}
            {x.reach.uses > 1 && <span>{x.reach.uses} uses</span>}
            {st && <span className={cn("rounded-full px-1.5 text-[12px] font-semibold", st.className)} title={st.hint}>{st.label}</span>}
            {x.triage && <TriageChip issue={x} />}
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-1">
          {/* "Open" beside an Open filter read like a status: these say where they go, and whose */}
          <button onClick={() => openEntry(x.entry)} aria-label={`View ${x.component} on the Components canvas`} className="hover:bg-accent flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-medium" title={`View ${x.entryTitle} on the Components canvas`}>
            View <ArrowUpRight className="size-3.5" />
          </button>
          {onMap && (
            <button onClick={() => openOnMap(x.screens[0].key)} aria-label={`Show ${x.screens[0].title} on the Map`} className="hover:bg-accent flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-medium" title={`Show ${x.screens[0].title} on the Map`}>
              <Network className="size-3.5" /> Map
            </button>
          )}
        </div>
      </div>
      {expanded && <IssueDetail issue={x} audit={audit} project={project} openEntry={openEntry} openOnMap={onMap ? () => openOnMap(x.screens[0].key) : undefined} />}
    </li>
  )
}

function TriageChip({ issue: x }: { issue: AuditIssue }) {
  if (!x.triage) return null
  return x.triage.state === "filed" ? (
    <span className="rounded-full bg-sky-500/15 px-1.5 text-[12px] font-semibold text-sky-800">Filed</span>
  ) : (
    <span className="rounded-full bg-zinc-500/15 px-1.5 text-[12px] font-semibold text-zinc-700" title={x.triage.note}>Intentional</span>
  )
}

function IssueDetail({ issue: x, audit, project, openEntry, openOnMap }: { issue: AuditIssue; audit: Audit; project: Project; openEntry: (id: string) => void; openOnMap?: () => void }) {
  const [mode, setMode] = useState<null | "intentional" | "filed">(null)
  const [text, setText] = useState("")
  const h = "mb-1 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase"
  const save = () => {
    if (mode === "filed") audit.setTriage(x, { state: "filed", url: text.trim() })
    else if (mode === "intentional") audit.setTriage(x, { state: "intentional", note: text.trim() })
    setMode(null)
    setText("")
  }
  const own = x.ownership
  const evidence = x.evidence.filter((e) => e !== x.summary)
  return (
    <div className="grid gap-x-8 gap-y-4 px-3 pt-1 pb-4 pl-12 text-[13px] md:grid-cols-2">
      <section className="md:col-span-2">
        <p>{x.summary}</p>
        <ul className="text-muted-foreground mt-1.5 list-disc space-y-0.5 pl-5 text-[12.5px]">
          {evidence.slice(0, 8).map((e) => <li key={e}>{e}</li>)}
          {evidence.length > 8 && <li>and {evidence.length - 8} more</li>}
        </ul>
      </section>
      <section>
        <h3 className={h}>Where</h3>
        {x.where && (
          <p className="flex items-center gap-1.5 font-mono text-[12px]">
            <FileCode2 className="text-muted-foreground size-3.5 shrink-0" /> {x.where}
          </p>
        )}
        {own?.scope && (
          <p className="text-muted-foreground mt-1 text-[12.5px]">
            {own.scope === "usage" && own.via ? `Fix it where it is used: ${own.via.name} (${own.via.file}:${own.via.line}).` : own.owner ? `Fix it in ${own.owner.name} (${own.owner.file}:${own.owner.line}); every use gets it.` : null}
          </p>
        )}
        <p className="text-muted-foreground mt-1 text-[12.5px]">{x.priority.rationale}.</p>
      </section>
      <section>
        <h3 className={h}>See it</h3>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => openEntry(x.entry)} className="hover:bg-accent flex h-8 items-center gap-1 rounded-md border px-2.5 text-[13px] font-medium">
            Open on the canvas <ArrowUpRight className="size-3.5" />
          </button>
          {openOnMap && (
            <button onClick={openOnMap} className="hover:bg-accent flex h-8 items-center gap-1 rounded-md border px-2.5 text-[13px] font-medium">
              <Network className="size-3.5" /> {x.screens[0].title} on the Map
            </button>
          )}
        </div>
        {/* the same steps the export gives an agent, for someone without the canvas */}
        <details className="text-muted-foreground mt-2 text-[12.5px]">
          <summary className="hover:text-foreground cursor-pointer">Steps for someone without the canvas</summary>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5">
            {x.reproduce.map((s, i) => <li key={i}>{s}</li>)}
          </ol>
        </details>
      </section>
      <section>
        <h3 className={h}>How to fix</h3>
        <p className="text-[12.5px]">{x.fix.hypothesis}</p>
        {x.check.startsWith("consistency-") && <div className="mt-2"><FamilyDecision project={project} audit={audit} check={x.check} /></div>}
        {x.status === "open" && <PatternActions project={project} issues={[x]} />}
      </section>
      <section>
        <h3 className={h}>Done when</h3>
        <ul className="list-disc space-y-0.5 pl-5 text-[12.5px]">
          {x.acceptance.map((a) => <li key={a}>{a}</li>)}
        </ul>
      </section>
      <section className="md:col-span-2">
        {x.triage ? (
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <TriageChip issue={x} />
            {x.triage.state === "filed" && x.triage.url && (
              <a href={x.triage.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sky-700 hover:underline">
                {x.triage.url} <ExternalLink className="size-3" />
              </a>
            )}
            {x.triage.note && <span className="text-muted-foreground">“{x.triage.note}”</span>}
            {x.triage.by === "family" ? (
              <span className="text-muted-foreground">Kept for its whole family: change it under How to fix.</span>
            ) : (
              <button onClick={() => audit.setTriage(x, null)} className="hover:bg-accent flex h-7 items-center gap-1 rounded-md border px-2 text-[12px] font-medium">
                <RotateCcw className="size-3.5" /> Reopen
              </button>
            )}
          </div>
        ) : mode ? (
          <form onSubmit={(e) => (e.preventDefault(), save())} className="flex flex-wrap items-center gap-2">
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={mode === "filed" ? "Link to the ticket" : "Why it is intended (shown to everyone)"}
              aria-label={mode === "filed" ? "Link to the ticket" : "Why it is intended"}
              type={mode === "filed" ? "url" : "text"}
              required
              className="bg-background h-8 min-w-64 flex-1 rounded-md border px-2 text-[13px]"
            />
            <button type="submit" disabled={!text.trim()} title={!text.trim() ? (mode === "filed" ? "Paste the ticket's link" : "Say why, so the next person knows it was a choice") : undefined} className="bg-primary text-primary-foreground h-8 rounded-md px-3 text-[13px] font-medium disabled:opacity-50">
              {mode === "filed" ? "Mark filed" : "Mark intentional"}
            </button>
            <button type="button" onClick={() => setMode(null)} className="text-muted-foreground hover:text-foreground h-8 px-2 text-[13px]">
              Cancel
            </button>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setMode("intentional")} className="hover:bg-accent h-8 rounded-md border px-3 text-[13px] font-medium" title="It is meant to be this way. It is settled on the canvas too (Accepted, with your reason): it leaves the open list and To do, and the export says so.">
              Intentional…
            </button>
            <button onClick={() => setMode("filed")} className="hover:bg-accent h-8 rounded-md border px-3 text-[13px] font-medium" title="A ticket exists for it. Paste the link.">
              Filed…
            </button>
            <span className="text-muted-foreground font-mono text-[12px]">{x.id}</span>
          </div>
        )}
      </section>
    </div>
  )
}
