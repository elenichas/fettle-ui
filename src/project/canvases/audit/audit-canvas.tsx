/**
 * The Audit canvas: every open issue on the project, by priority, as a list to triage. Issues that recur are grouped
 * into patterns (one fix for all of them). Each issue opens on the Components canvas or on the Map, can be marked
 * intentional or filed, and the whole list can be handed to an agent as files.
 */
import { setUrlParams, urlParam } from "../../shell/url-state"
import { useEffect, useMemo, useState } from "react"
import { Wand2, ArrowUpRight, ChevronRight, CircleCheck, ExternalLink, FileCode2, Network, RotateCcw, Search } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { useRepoStatus } from "../../model/repo-status"
import { type CanvasId } from "../../shell/canvas-switch"
import { useToolbarHeight } from "../../shell/project-toolbar"
import { OTHER, ROUTE } from "../../fixes/issues"
import type { AgentRequest } from "../../panel/agent-panel"
import { KIND_LABEL, type FindingKind } from "../../model/review-model"
import { IMPACT_LABEL, PRIORITY_STYLE, countBy, filterIssues, type AuditFilter, type AuditIssue, type Impact, type Pattern, type Priority } from "./audit"
import { useAudit, type Audit } from "./audit-data"
import { AiActivity } from "../../shell/ai-activity"
import { PatternActions, whereFixed } from "../../panel/pattern-actions"
import { BadgeView, stateBadge } from "../components/badges"
import { POLICIES, chosen } from "../../fixes/policies"
import { plainFix } from "./plain-fix"
import { PoliciesMenu, openFixGuide, usePolicies } from "../../panel/policies-panel"
import { FamilyDecision } from "./family-decision"
import { ExportForAgents } from "./agent-export-button"
import { HealthList, healthOf, lintStatus } from "../../shell/project-health"
import { CanvasShell, CanvasNav, ToolbarRow, ToolbarGroup, useSidebarOpen } from "../../shell/chrome"
import { Button } from "@/components/ui/button"
import { promptDialog } from "@/components/confirm"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ANY, toSelect, fromSelect } from "@/lib/select"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"

type Props = {
  project: Project
  /** Open an entry on the Components canvas (its Checks tab). */
  /** Open a component on the Components canvas: on Checks, or with a request for the agent on its Agent tab. */
  openEntry: (id: string, ask?: AgentRequest) => void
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
  const lintState = lintStatus(project)
  const toolbar = useToolbarHeight()
  const [sidebarOpen, setSidebarOpen] = useSidebarOpen()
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
    <CanvasShell project={project} canvas="audit" setCanvas={setCanvas} sidebarOpen={sidebarOpen}>

      <ToolbarRow ref={toolbar}>
        <ToolbarGroup>
          <CanvasNav project={project} current="audit" setCanvas={setCanvas} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
        </ToolbarGroup>
        <ToolbarGroup>
          <PoliciesMenu
            project={project.manifest.id}
            styling={(project.config.autofix as { styling?: "tailwind" | "css-in-js" | "css" } | undefined)?.styling ?? "tailwind"}
            themes={(project.scan as unknown as { themes?: Array<{ id: string; name: string }> }).themes}
          />
          <AiActivity project={project.manifest.id} />
          <ExportForAgents project={project} audit={audit} />
        </ToolbarGroup>
      </ToolbarRow>

      <main className="pl-chrome top-canvas absolute inset-x-0 bottom-0 overflow-y-auto transition-[padding] duration-200">
        <div className="mx-auto max-w-5xl px-4 pb-24">
          <header className="mb-5">
            <p className="text-muted-foreground text-sm">
              {manifest.name}
              {/* what this report is of: the code it read, and when the checks last measured it */}
              <span className="ml-2 text-xs" title={`Scanned ${new Date(project.scan.scannedAt).toLocaleString()}`}>
                · code at <code className="font-mono">{String(project.scan.commit).slice(0, 7)}</code>, scanned {new Date(project.scan.scannedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                {audit.live.lastAt ? ` · last checked ${new Date(audit.live.lastAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}
              </span>
            </p>
            <h1 className="text-2xl font-semibold tracking-tight">Audit</h1>
            {/* which detectors this report is made of: one that did not run is said here, not left to be guessed */}
            <p className={cn("mt-1 text-xs", lintState.state === "missing" || lintState.state === "failed" ? "font-medium text-warning" : "text-muted-foreground")}>
              Detectors: live accessibility checks ({audit.live.checked} of {audit.live.total} components) · code scan · {lintState.text}
            </p>
          </header>
          <HealthList problems={healthOf(project, repo.status[manifest.id])} />

          {/* on a phone the filters wrap to several rows: they scroll away there instead of covering the list */}
          <div className="bg-background sticky top-0 z-1 mb-4 flex flex-wrap items-center gap-2 rounded-xl border p-2 shadow-sm max-sm:static">
            <div role="group" aria-label="Status" className="bg-muted flex items-center rounded-lg p-0.5">
              {STATUSES.map(([id, label]) => (
                <Button variant="quiet" size="compact" key={id} aria-pressed={filter.status === id} onClick={() => set({ status: id })} >
                  {label}
                  <span className="text-xs tabular-nums opacity-70">{id === "all" ? Object.values(byStatus).reduce((a, b) => a + (b ?? 0), 0) : (byStatus[id] ?? 0)}</span>
                </Button>
              ))}
            </div>
            <span className="bg-border h-6 w-px" />
            <div className="flex items-center gap-1" aria-label="Priority">
              {PRIORITIES.map((p) => {
                const on = filter.priority?.includes(p)
                return (
                  <Button variant="outline" size="compact"
                    key={p}
                    aria-pressed={on}
                    onClick={() => set({ priority: on ? filter.priority!.filter((x) => x !== p) : [...(filter.priority ?? []), p] })}
                    className={cn("text-xs font-semibold tabular-nums", on && PRIORITY_STYLE[p])}
                    title={PRIORITY_HINT[p]}
                  >
                    {p} <span className="font-normal opacity-80">{byPriority[p] ?? 0}</span>
                  </Button>
                )
              })}
            </div>
            <span className="bg-border h-6 w-px" />
            <Select value={toSelect(filter.impact)} onValueChange={(v) => set({ impact: fromSelect(v) as Impact | "" })}>
              <SelectTrigger variant="ghost" size="compact" aria-label="Impact">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Any impact</SelectItem>
                {impacts.map((i) => <SelectItem key={i} value={String(i)}>{IMPACT_LABEL[i]}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={toSelect(filter.kind)} onValueChange={(v) => set({ kind: fromSelect(v) as FindingKind | "" })}>
              <SelectTrigger variant="ghost" size="compact" aria-label="Kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Any kind</SelectItem>
                {kinds.map((k) => <SelectItem key={k} value={String(k)}>{KIND_LABEL[k]}</SelectItem>)}
              </SelectContent>
            </Select>
            <label className="ml-auto flex h-7 items-center gap-1.5 rounded-md border px-2">
              <Search className="text-muted-foreground size-3.5" />
              <Input variant="flat" value={filter.q} onChange={(e) => set({ q: e.target.value })} placeholder="Component or file" aria-label="Find a component or file" className="w-40 text-ui" />
            </label>
          </div>

          {!!audit.unmatchedTriage.length && <UnmatchedDecisions audit={audit} />}

          {!shown.length && (
            <div className="bg-background text-muted-foreground flex items-center gap-2 rounded-xl border p-6 text-sm">
              <CircleCheck className="size-4 text-success" />
              {all.length
                ? !open.length && filter.status === "open" && !filter.q && !filter.kind && !filter.impact && !filter.priority?.length
                  ? (
                    <span>
                      No open issues.{" "}
                      {(["intentional", "filed"] as const).filter((k) => byStatus[k]).map((k) => `${byStatus[k]} ${k === "intentional" ? "marked intentional" : "filed as a ticket"}`).join(", ")}
                      {" · "}
                      <Button variant="link" size="inline" onClick={() => set({ status: "all" })}>Show them</Button>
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
            <div className="mb-2 flex items-center gap-2 text-ui">
              <span className="text-muted-foreground">
                {groups.length} kind{groups.length === 1 ? "" : "s"} of problem · {groups.reduce((n, g) => n + g.places, 0)} places
              </span>
              <label className="ml-auto flex items-center gap-1.5">
                <span className="text-muted-foreground">Sort by</span>
                <Select value={toSelect(sort)} onValueChange={(v) => setSort(fromSelect(v) as "places" | "priority")}>
                  <SelectTrigger size="compact" aria-label="Sort by">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="places">Most places</SelectItem>
                    <SelectItem value="priority">Priority</SelectItem>
                  </SelectContent>
                </Select>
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
    </CanvasShell>
  )
}

/**
 * Decisions saved under an earlier id that can no longer be placed on one issue (a same-named component was added,
 * and the record does not say which one it was made on). Not guessed and not dropped: someone reattaches them.
 */
function UnmatchedDecisions({ audit }: { audit: Audit }) {
  return (
    <section aria-labelledby="unmatched-decisions" className="mb-4 rounded-xl border border-warning/40 bg-warning/5 p-3 text-sm text-warning">
      <h2 id="unmatched-decisions" className="font-medium">
        {audit.unmatchedTriage.length === 1 ? "An earlier decision needs" : `${audit.unmatchedTriage.length} earlier decisions need`} reattaching
      </h2>
      <p className="mt-0.5 text-xs leading-snug">
        {audit.unmatchedTriage.length === 1 ? "It was" : "They were"} saved before components with the same name were told apart, so the canvas cannot tell which one {audit.unmatchedTriage.length === 1 ? "it belongs" : "each belongs"} to. Until reattached, the issues show as open.
      </p>
      <ul className="mt-2 space-y-2">
        {audit.unmatchedTriage.map(({ key, triage, candidates }) => (
          <li key={key} className="rounded-lg border border-warning/25 bg-card p-2 text-xs">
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
                <Button variant="outline" size="compact" key={c.id} onClick={() => audit.reattach(key, c)} title={c.id}>
                  Attach to {c.entryTitle}{c.where ? ` (${c.where})` : ""}
                </Button>
              ))}
              <Button variant="quiet" size="compact" onClick={() => audit.reattach(key, null)}>
                Discard it
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}


/** Priorities on screens ("dev mode"): the highest open priority of the issues each screen shows, and how many. */
export function PriorityChip({ p }: { p?: { level: Priority; count: number } }) {
  if (!p) return null
  return (
    <Badge variant="plain" className={cn("tabular-nums", PRIORITY_STYLE[p.level])} title={`${p.count} open issue${p.count > 1 ? "s" : ""} on this screen; the highest is ${p.level}. See the Audit canvas.`}>
      {p.level} · {p.count} open
    </Badge>
  )
}

const PRIORITY_HINT: Record<Priority, string> = {
  P1: "Blocks people (accessibility or a broken task), at high severity",
  P2: "Blocks people at medium severity, or a serious inconsistency",
  P3: "Worth fixing: inconsistency, or a minor accessibility gap",
  P4: "Polish",
}

type RowContext = { project: Project; audit: Audit; openId: string | null; setOpenId: (id: string | null) => void; openEntry: (id: string, ask?: AgentRequest) => void; openOnMap: (key: string) => void }

/** One kind of problem across the project: the same check in every component it is in, or a consolidation plan. */
type CheckGroup = { id: string; title: string; issues: AuditIssue[]; places: number; components: number; priority: Priority; consolidation?: Pattern }

/** Every element or line a finding is about counts as a place: the 3 small targets in one component are 3. */
const placesOf = (x: AuditIssue) => Math.max(1, x.findings.filter((f) => !/^Decided for the whole family/.test(f)).length)

function checkGroups(issues: AuditIssue[], patterns: Pattern[], sort: "places" | "priority"): CheckGroup[] {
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

/** For an Autofix kind: in one line, what the rules will do, as the project's policies say (chosen on the Specs canvas). */
function HowFixed({ project, policies, type }: { project: Project; policies: string[]; type?: string }) {
  const { choices } = usePolicies(project.manifest.id)
  const how = plainFix(type, (id) => chosen(choices, id))
  if (!how) return null
  const titles = policies.map((id) => POLICIES.find((x) => x.id === id)?.title).filter(Boolean)
  return (
    <p className="text-muted-foreground -mt-1 flex items-start gap-2 px-9 pb-2.5 text-ui leading-snug">
      <Wand2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="text-foreground font-medium">Autofix: </span>
        {how}
      </span>
      {!!policies.length && (
        <Button variant="link" size="inline" onClick={() => openFixGuide(policies)} className="text-xs" title={`Choose how it is fixed: ${titles.join(", ")} (Specs)`}>
          Change
        </Button>
      )}
    </p>
  )
}

function CheckGroupRow({ group: g, ...ctx }: { group: CheckGroup } & RowContext) {
  const has = g.issues.some((x) => x.id === ctx.openId)
  const [open, setOpen] = useState(has)
  const route = g.issues[0].fix.route
  const R = ROUTE[route]
  const underway = g.issues.filter((x) => x.entryStatus && FIX_PROGRESS.has(x.entryStatus)).length
  const settleable = g.issues.filter((x) => x.status === "open")
  const settleAll = async () => {
    const note = await promptDialog({ title: `Why is "${g.title}" fine as it is?`, description: `In ${settleable.length === 1 ? "this component" : `all ${settleable.length} components`}. Everyone sees the reason.`, placeholder: "The reason", action: "Settle", required: true })
    if (!note?.trim()) return
    for (const x of settleable) ctx.audit.setTriage(x, { state: "intentional", note: note.trim() })
  }
  return (
    <section className="bg-background overflow-hidden rounded-xl border">
      <div className="flex items-start gap-2 px-3 py-2.5">
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 flex-1 items-start gap-2 text-left">
          <ChevronRight className={cn("text-muted-foreground mt-1 size-4 shrink-0 transition-transform", open && "rotate-90")} />
          <Badge variant="plain" className={cn("mt-0.5 shrink-0 px-1.5", PRIORITY_STYLE[g.priority])}>{g.priority}</Badge>
          <span className="min-w-0 flex-1">
            <span className="block text-md font-semibold">{g.title}</span>
            <span className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span>
                <b className="text-foreground tabular-nums">{g.places}</b> place{g.places === 1 ? "" : "s"} in <b className="text-foreground tabular-nums">{g.components}</b> component{g.components === 1 ? "" : "s"}
              </span>
              {!g.consolidation && <Badge variant="plain" className={cn("px-1.5", R.className)} title={R.hint}>{R.label}</Badge>}
              {underway > 0 && <BadgeView b={{ tone: "purple", text: `${underway} in progress`, hint: "Components changed on the canvas, sent, or being re-checked after a merge." }} />}
            </span>
          </span>
        </button>
        {!g.consolidation && (
          <div className="flex max-w-[45%] shrink-0 flex-wrap items-center justify-end gap-1.5">
            {settleable.length > 0 && (
              <Button variant="outline" size="compact" onClick={settleAll} title="Mark it fine as it is everywhere it occurs, with one reason. The components' Checks show it settled too.">
                {settleable.length > 1 ? "Settle all" : "Settle"}
              </Button>
            )}
            <PatternActions project={ctx.project} issues={g.issues} askAgent={(entry, ask) => ctx.openEntry(entry, ask)} />
          </div>
        )}
      </div>
      {g.consolidation && <p className="text-muted-foreground -mt-1 px-9 pb-2.5 text-ui">{g.consolidation.goal}</p>}
      {route === "autofix" && !g.consolidation && <HowFixed project={ctx.project} policies={g.issues[0].fix.policies ?? []} type={g.issues[0].fix.type} />}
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

const FIX_PROGRESS = new Set<string>(["changed", "applying", "apply-failed", "in-branch", "merged", "merged-failing", "removal"])

/**
 * A kind the agent fixes opens on the Agent tab of the component where it is fixed, the request ready, as How to fix
 * says (a finding another component draws is fixed in that one); anything else opens on Checks.
 */
function agentAt(project: Project, x: AuditIssue): { entry: string; ask: AgentRequest; title: string } | null {
  if (x.fix.route !== "agent") return null
  const at = whereFixed(project, x)
  if (!at) return null
  const where = at.entry === x.entry ? x.component : `${at.title} (it draws this)`
  return { entry: at.entry, ask: { kind: x.fix.type ?? OTHER.id, next: [] }, title: `Open ${where} on the Components canvas, on the Agent tab with a request about this problem ready` }
}

function IssueRow({ issue: x, project, audit, openId, setOpenId, openEntry, openOnMap }: { issue: AuditIssue } & RowContext) {
  const expanded = openId === x.id
  const at = agentAt(project, x)
  // the component's own status only when it says how a fix is getting on: "Nothing open" or "In library" on a row that
  // is an open issue would contradict it
  const st = x.entryStatus && FIX_PROGRESS.has(x.entryStatus) ? stateBadge(x.entryStatus) : null
  const onMap = project.flows.length > 0 && !!x.screens[0]
  return (
    <li data-issue={x.id} className={cn("scroll-mt-40 max-sm:scroll-mt-4", expanded && "bg-accent/30")}>
      <div className="flex items-start gap-3 px-3 py-2.5">
        <Badge variant="plain" className={cn("mt-0.5 shrink-0 px-1.5 tabular-nums", PRIORITY_STYLE[x.priority.level])} title={x.priority.rationale}>{x.priority.level}</Badge>
        <button onClick={() => setOpenId(expanded ? null : x.id)} aria-expanded={expanded} className="min-w-0 flex-1 text-left">
          <span className="block text-sm font-medium">{x.title}</span>
          <span className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="text-foreground font-medium tabular-nums">{placesOf(x)} place{placesOf(x) === 1 ? "" : "s"}</span>
            <span>{IMPACT_LABEL[x.impact]}</span>
            {x.screens.length > 0 && <span>on {x.screens.length} screen{x.screens.length > 1 ? "s" : ""}</span>}
            {x.reach.uses > 1 && <span>{x.reach.uses} uses</span>}
            {st && <BadgeView b={st} />}
            {x.triage && <TriageChip issue={x} />}
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-1">
          {/* "Open" beside an Open filter read like a status: these say where they go, and whose */}
          <Button variant="ghost" size="compact" onClick={() => (at ? openEntry(at.entry, at.ask) : openEntry(x.entry))} aria-label={at ? at.title : `View ${x.component} on the Components canvas`} className="text-xs" title={at ? at.title : `View ${x.entryTitle} on the Components canvas`}>
            View <ArrowUpRight className="size-3.5" />
          </Button>
          {onMap && (
            <Button variant="ghost" size="compact" onClick={() => openOnMap(x.screens[0].key)} aria-label={`Show ${x.screens[0].title} on the Map`} className="text-xs" title={`Show ${x.screens[0].title} on the Map`}>
              <Network className="size-3.5" /> Map
            </Button>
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
    <Badge variant="info" className="px-1.5">Filed</Badge>
  ) : (
    <Badge variant="neutral" className="px-1.5" title={x.triage.note}>Intentional</Badge>
  )
}

function IssueDetail({ issue: x, audit, project, openEntry, openOnMap }: { issue: AuditIssue; audit: Audit; project: Project; openEntry: (id: string, ask?: AgentRequest) => void; openOnMap?: () => void }) {
  // a kind the agent fixes opens on the Agent tab, its request ready, as How to fix says; anything else on Checks
  const at = agentAt(project, x)
  const [mode, setMode] = useState<null | "intentional" | "filed">(null)
  const [text, setText] = useState("")
  const h = "mb-1 text-2xs font-semibold tracking-wider text-muted-foreground uppercase"
  const save = () => {
    if (mode === "filed") audit.setTriage(x, { state: "filed", url: text.trim() })
    else if (mode === "intentional") audit.setTriage(x, { state: "intentional", note: text.trim() })
    setMode(null)
    setText("")
  }
  const own = x.ownership
  const evidence = x.evidence.filter((e) => e !== x.summary)
  return (
    <div className="grid gap-x-8 gap-y-4 px-3 pt-1 pb-4 pl-12 text-ui md:grid-cols-2">
      <section className="md:col-span-2">
        <p>{x.summary}</p>
        <ul className="text-muted-foreground mt-1.5 list-disc space-y-0.5 pl-5 text-xs">
          {evidence.slice(0, 8).map((e) => <li key={e}>{e}</li>)}
          {evidence.length > 8 && <li>and {evidence.length - 8} more</li>}
        </ul>
      </section>
      <section>
        <h3 className={h}>Where</h3>
        {x.where && (
          <p className="flex items-center gap-1.5 font-mono text-xs">
            <FileCode2 className="text-muted-foreground size-3.5 shrink-0" /> {x.where}
          </p>
        )}
        {own?.scope && (
          <p className="text-muted-foreground mt-1 text-xs">
            {own.scope === "usage" && own.via ? `Fix it where it is used: ${own.via.name} (${own.via.file}:${own.via.line}).` : own.owner ? `Fix it in ${own.owner.name} (${own.owner.file}:${own.owner.line}); every use gets it.` : null}
          </p>
        )}
        <p className="text-muted-foreground mt-1 text-xs">{x.priority.rationale}.</p>
      </section>
      <section>
        <h3 className={h}>See it</h3>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => (at ? openEntry(at.entry, at.ask) : openEntry(x.entry))} className="gap-1 text-ui" title={at ? at.title : "Opens it on the canvas, on Checks"}>
            Open on the canvas <ArrowUpRight className="size-3.5" />
          </Button>
          {openOnMap && (
            <Button variant="outline" size="sm" onClick={openOnMap} className="gap-1 text-ui">
              <Network className="size-3.5" /> {x.screens[0].title} on the Map
            </Button>
          )}
        </div>
        {/* the same steps the export gives an agent, for someone without the canvas */}
        <Collapsible className="text-muted-foreground mt-2 text-xs">
          <CollapsibleTrigger className="flex cursor-pointer items-center gap-1 text-left hover:text-foreground cursor-pointer">Steps for someone without the canvas</CollapsibleTrigger><CollapsibleContent>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5">
            {x.reproduce.map((s, i) => <li key={i}>{s}</li>)}
          </ol>
        </CollapsibleContent></Collapsible>
      </section>
      <section>
        <h3 className={h}>How to fix</h3>
        <p className="text-xs">{x.fix.hypothesis}</p>
        {x.check.startsWith("consistency-") && <div className="mt-2"><FamilyDecision project={project} audit={audit} check={x.check} /></div>}
        {x.status === "open" && <PatternActions project={project} issues={[x]} askAgent={(entry, a) => openEntry(entry, a)} />}
      </section>
      <section>
        <h3 className={h}>Done when</h3>
        <ul className="list-disc space-y-0.5 pl-5 text-xs">
          {x.acceptance.map((a) => <li key={a}>{a}</li>)}
        </ul>
      </section>
      <section className="md:col-span-2">
        {x.triage ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <TriageChip issue={x} />
            {x.triage.state === "filed" && x.triage.url && (
              <a href={x.triage.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-info hover:underline">
                {x.triage.url} <ExternalLink className="size-3" />
              </a>
            )}
            {x.triage.note && <span className="text-muted-foreground">“{x.triage.note}”</span>}
            {x.triage.by === "family" ? (
              <span className="text-muted-foreground">Kept for its whole family: change it under How to fix.</span>
            ) : (
              <Button variant="outline" size="compact" onClick={() => audit.setTriage(x, null)} className="text-xs">
                <RotateCcw className="size-3.5" /> Reopen
              </Button>
            )}
          </div>
        ) : mode ? (
          <form onSubmit={(e) => (e.preventDefault(), save())} className="flex flex-wrap items-center gap-2">
            <Input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={mode === "filed" ? "Link to the ticket" : "Why it is intended (shown to everyone)"}
              aria-label={mode === "filed" ? "Link to the ticket" : "Why it is intended"}
              type={mode === "filed" ? "url" : "text"}
              required
              className="h-8 min-w-64 flex-1 px-2 text-ui"
            />
            <Button size="sm" type="submit" disabled={!text.trim()} title={!text.trim() ? (mode === "filed" ? "Paste the ticket's link" : "Say why, so the next person knows it was a choice") : undefined} className="text-ui">
              {mode === "filed" ? "Mark filed" : "Mark intentional"}
            </Button>
            <Button variant="quiet" size="sm" type="button" onClick={() => setMode(null)} className="text-ui">
              Cancel
            </Button>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setMode("intentional")} className="text-ui" title="It is meant to be this way. It is settled on the canvas too (Accepted, with your reason): it leaves the open list and To do, and the export says so.">
              Intentional…
            </Button>
            <Button variant="outline" size="sm" onClick={() => setMode("filed")} className="text-ui" title="A ticket exists for it. Paste the link.">
              Filed…
            </Button>
            <span className="text-muted-foreground font-mono text-xs">{x.id}</span>
          </div>
        )}
      </section>
    </div>
  )
}
