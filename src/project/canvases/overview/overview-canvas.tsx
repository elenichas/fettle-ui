/**
 * The project's home: what it needs on this machine, where the work stands, how much of it was really checked, and
 * the one thing to do next. Everything here is counted from what the other canvases hold (the Audit's issues, the
 * saved live checks, drafts and branches), so it never says more than they do.
 */
import { useEffect, useMemo, useState } from "react"
import { ArrowRight, CheckCircle2, GitBranch, GitMerge, GitCommitHorizontal, ListChecks, PenLine, ShieldCheck, Trash2, Wand2 } from "lucide-react"
import { buttonGroups } from "../../fixes/consolidate"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { useRepoStatus } from "../../model/repo-status"
import { type CanvasId } from "../../shell/canvas-switch"
import { useToolbarHeight } from "../../shell/project-toolbar"
import { useAudit } from "../audit/audit-data"
import { PRIORITY_STYLE, type Priority } from "../audit/audit"
import { HealthList, healthOf, lintStatus } from "../../shell/project-health"
import { listDrafts, repoApi } from "../../model/draft-api"
import { useOutbox } from "../../model/outbox"
import { duplicatePairs } from "../../fixes/merges"
import type { Applied } from "../../model/review-model"
import { projectPath } from "../../shell/routes"
import { withFound } from "../flows/flows"
import { CanvasShell, CanvasNav, ToolbarRow, ToolbarGroup, useSidebarOpen } from "../../shell/chrome"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"

type Props = { project: Project; setCanvas: (c: CanvasId) => void; /** open a component or screen in its panel */ openEntry: (id: string) => void }
type Result = { viewports?: string[]; themes?: string[]; issues?: number; unseen?: boolean; findings?: Array<{ check: string; level: string }> }

/** One component's coverage: where it was measured, or why it was not. */
export type Coverage = { id: string; title: string; page: string; state: "checked" | "broken" | "unreached" | "waiting"; widths: string[]; themes: string[]; issues: number }
export function coverageOf(entries: Array<{ id: string; title: string }>, results: Record<string, Result | undefined>, pageOf: (id: string) => string): Coverage[] {
  return entries.map((e) => {
    const r = results[e.id]
    const broken = !!r?.findings?.some((f) => f.check === "Renders" && f.level === "fail")
    return { id: e.id, title: e.title, page: pageOf(e.id), state: !r ? "waiting" : r.unseen ? "unreached" : broken ? "broken" : "checked", widths: r?.viewports ?? [], themes: r?.themes ?? [], issues: r?.issues ?? 0 }
  })
}

/** How much of the app's UI comes from its library, from the scan: the figure consolidation moves. */
export type LibraryHealth = { fromLibrary: number; byHand: number; share: number | null; groups: number; duplicates: number; unused: { dir: string; files: number } | null }
export function libraryHealth(scan: { rawButtons?: unknown[]; libraryButtons?: Array<{ name: string }>; usage?: Array<{ name: string }>; duplicates?: unknown[]; unusedKit?: { dir: string; files: number; importedBy: unknown[] } | null }, groups: number): LibraryHealth {
  const names = new Set((scan.libraryButtons ?? []).map((l) => l.name))
  const fromLibrary = (scan.usage ?? []).filter((u) => names.has(u.name)).length
  const byHand = scan.rawButtons?.length ?? 0
  const unused = scan.unusedKit && scan.unusedKit.files > 0 && !scan.unusedKit.importedBy.length ? { dir: scan.unusedKit.dir, files: scan.unusedKit.files } : null
  return { fromLibrary, byHand, share: fromLibrary + byHand ? Math.round((fromLibrary / (fromLibrary + byHand)) * 100) : null, groups, duplicates: scan.duplicates?.length ?? 0, unused }
}

/** The one thing to do next, from where the work stands. */
export function nextStep(o: { setup: number; open: number; fixable: number; drafts: number; branches: number; unmerged: number; waiting: number }): { title: string; detail: string; to: "audit" | "components" | "branches" | "setup" | "none" } {
  if (o.setup) return { title: "Finish the setup", detail: "Until it is done, some of the numbers below describe the setup, not the app.", to: "setup" }
  if (o.unmerged) return { title: `Merge what you sent`, detail: `${o.unmerged} change${o.unmerged === 1 ? " is" : "s are"} on branches you sent, with the repo's checks run. Merge the pull request (Send to repo has the link); the canvas sees the merge by itself.`, to: "branches" }
  if (o.drafts) return { title: `Send ${o.drafts} change${o.drafts === 1 ? "" : "s"} to the repo`, detail: "Changed on the canvas, not in the repo yet. Send to repo puts them on one branch and pull request when you are ready.", to: "components" }
  if (o.fixable) return { title: `Fix ${o.fixable} issue${o.fixable === 1 ? "" : "s"} with the rules`, detail: "Autofix follows the project's fix policies, with no AI, and every change can be undone.", to: "audit" }
  if (o.open) return { title: `Decide ${o.open} open issue${o.open === 1 ? "" : "s"}`, detail: "The rules cannot fix these: use AI fix, change them by hand, or settle what is intended.", to: "audit" }
  if (o.waiting) return { title: "Wait for the checks to finish", detail: `${o.waiting} component${o.waiting === 1 ? " has" : "s have"} not been measured yet. They are checked in the background.`, to: "none" }
  return { title: "Nothing is waiting on you", detail: "Every component that could be checked passes, or what was found is settled.", to: "none" }
}

export function OverviewCanvas({ project, setCanvas, openEntry }: Props) {
  const { manifest } = project
  const audit = useAudit(project)
  const repo = useRepoStatus()
  const toolbar = useToolbarHeight()
  const [sidebarOpen, setSidebarOpen] = useSidebarOpen()
  const [drafts, setDrafts] = useState<string[]>([])
  const [applied, setApplied] = useState<Applied[]>([])
  const [gapsOnly, setGapsOnly] = useState(true)
  useEffect(() => {
    void listDrafts(manifest.id).then(setDrafts)
    void repoApi.list(manifest.id).then(setApplied)
  }, [manifest.id])

  const problems = healthOf(project, repo.status[manifest.id])
  const open = audit.issues.filter((x) => x.status === "open")
  const byPriority = (["P1", "P2", "P3", "P4"] as Priority[]).map((p) => ({ p, n: open.filter((x) => x.priority.level === p).length }))
  const fixable = open.filter((x) => x.fix.route === "autofix" && (!x.entryStatus || x.entryStatus === "needs-fix" || x.entryStatus === "regressed")).length
  const live = applied.filter((a) => !a.retired)
  const unmerged = live.filter((a) => a.state === "done" && !a.merged).length
  const merged = applied.filter((a) => a.merged).length
  const coverage = useMemo(
    () => coverageOf(audit.entries.filter((e) => !e.id.startsWith("buttons~") && e.id !== "themes"), audit.results as Record<string, Result | undefined>, (id) => audit.pageOf(id)?.title ?? ""),
    [audit.entries, audit.results, audit.pageOf],
  )
  const count = (s: Coverage["state"]) => coverage.filter((c) => c.state === s).length
  const widths = [...new Set(coverage.flatMap((c) => c.widths))]
  const themes = [...new Set(coverage.flatMap((c) => c.themes))]
  const next = nextStep({ setup: problems.length, open: open.length, fixable, drafts: drafts.length, branches: live.length, unmerged, waiting: count("waiting") })
  /** The stage of the strip the next step acts on, left to right as a fix travels (-1: none). */
  const stage = unmerged ? 3 : drafts.length ? 2 : fixable ? 1 : open.length ? 0 : merged ? 4 : -1
  const go = () => (next.to === "audit" ? setCanvas("audit") : next.to === "components" ? (location.href = `${projectPath(manifest.id, "components")}?show=changed`) : next.to === "branches" ? setCanvas("components") : undefined)
  const lint = lintStatus(project)
  const health = libraryHealth(project.scan as unknown as Parameters<typeof libraryHealth>[0], buttonGroups(project).length)
  // hand-written buttons are decided in the panel of the component or screen whose file draws them (screen-buttons.tsx):
  // the link opens the one with the most
  const buttonsAt = useMemo(() => {
    const per = new Map<string, number>()
    for (const b of project.scan.rawButtons) per.set(b.file, (per.get(b.file) ?? 0) + 1)
    const entries = withFound(project, project.manifest.pages).flatMap((pg) => pg.sections.flatMap((s) => s.entries))
    const fileOf = (e: (typeof entries)[number]) => e.pageFile ?? e.where?.replace(/:\d+$/, "")
    const holders = entries.filter((e) => per.has(fileOf(e) ?? "")).sort((a, b) => (per.get(fileOf(b)!) ?? 0) - (per.get(fileOf(a)!) ?? 0))
    return { first: holders[0], places: new Set(holders.map(fileOf)).size }
  }, [project])
  const cleanup = applied.find((a) => a.entry === "unused-kit" && !a.retired)
  const [removing, setRemoving] = useState<string | null>(null)
  const outbox = useOutbox(manifest.id)
  const removeUnused = () => {
    if (!health.unused) return
    setRemoving("")
    repoApi
      .queue(manifest.id, { entry: "unused-kit", id: "unused-kit", title: `Remove unused ${health.unused.dir}`, kind: "brief", brief: `Remove ${health.unused.dir}: nothing imports it.`, note: `${health.unused.files} files nothing imports`, ops: [{ op: "remove", path: health.unused.dir }] })
      .then(() => setRemoving(null), (e: Error) => setRemoving(String(e.message)))
  }
  const rows = gapsOnly ? coverage.filter((c) => c.state !== "checked") : coverage
  const STATE: Record<Coverage["state"], { label: string; className: string; why: string }> = {
    checked: { label: "Checked", className: "bg-success/10 text-success", why: "Measured on the rendered component." },
    broken: { label: "Does not render", className: "bg-danger/10 text-danger", why: "It throws, or its sample content is missing what it needs. Nothing else about it could be checked." },
    unreached: { label: "Not reached", className: "bg-muted text-muted-foreground", why: "It lives inside a screen, and no traced flow reaches it. Trace a flow to it, or check it in the app." },
    waiting: { label: "Not measured yet", className: "bg-info/10 text-info", why: "The background checks have not got to it." },
  }

  return (
    <CanvasShell project={project} canvas="overview" setCanvas={setCanvas} sidebarOpen={sidebarOpen}>
      <ToolbarRow ref={toolbar}>
        <ToolbarGroup>
          <CanvasNav project={project} current="overview" setCanvas={setCanvas} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
        </ToolbarGroup>
      </ToolbarRow>

      <main className="pl-chrome top-canvas absolute inset-x-0 bottom-0 overflow-y-auto transition-[padding] duration-200">
        <div className="mx-auto max-w-5xl space-y-5 px-4 pb-24">
          <header>
            <p className="text-muted-foreground text-sm">
              {project.config.repo}
              <span className="ml-2 text-xs">
                · code at <code className="font-mono">{String(project.scan.commit).slice(0, 7)}</code>, scanned {new Date(project.scan.scannedAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              </span>
            </p>
            <h1 className="text-2xl font-semibold tracking-tight">{manifest.name}</h1>
          </header>

          <HealthList problems={problems} />

          {/* the one thing to do next */}
          <section aria-label="Next step" className="bg-background flex flex-wrap items-center gap-3 rounded-xl border p-4 shadow-sm">
            <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-full">
              {next.to === "none" ? <CheckCircle2 className="size-5" /> : next.to === "branches" ? <GitBranch className="size-5" /> : next.to === "components" ? <PenLine className="size-5" /> : <Wand2 className="size-5" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="text-muted-foreground block text-xs font-semibold tracking-wide uppercase">Next</span>
              <span className="block text-md font-semibold">{next.title}</span>
              <span className="text-muted-foreground block text-ui leading-snug">{next.detail}</span>
            </span>
            {next.to !== "none" && next.to !== "setup" && (
              <Button onClick={go} className="gap-1.5">
                {next.to === "audit" ? "Open the Audit" : next.to === "components" ? "Show the drafts" : "Open Components"} <ArrowRight className="size-4" />
              </Button>
            )}
          </section>

          {/* where the work stands: one row, left to right, the way a fix travels */}
          <section aria-label="Where the work stands" className="bg-border grid grid-cols-2 gap-px overflow-hidden rounded-xl border shadow-sm md:grid-cols-5">
            <Stat current={stage === 0} icon={<ListChecks className="size-4" />} n={open.length} label="open issues" onClick={() => setCanvas("audit")}>
              <span className="flex flex-wrap gap-1">
                {byPriority.filter((x) => x.n).map((x) => (
                  <span key={x.p} className={cn("rounded px-1 text-2xs font-semibold tabular-nums", PRIORITY_STYLE[x.p])}>{x.p} {x.n}</span>
                ))}
              </span>
            </Stat>
            <Stat current={stage === 1} icon={<Wand2 className="size-4" />} n={fixable} label="the rules can fix" onClick={() => setCanvas("audit")}>no AI</Stat>
            <Stat current={stage === 2} icon={<PenLine className="size-4" />} n={drafts.length} label={`change${drafts.length === 1 ? "" : "s"} not sent`} onClick={() => (location.href = `${projectPath(manifest.id, "components")}?show=changed`)}>not in the repo yet</Stat>
            <Stat current={stage === 3} icon={<GitBranch className="size-4" />} n={unmerged} label={`sent, not merged`} onClick={() => setCanvas("components")}>in a pull request</Stat>
            <Stat current={stage === 4} icon={<ShieldCheck className="size-4" />} n={merged} label="merged and verified">by the canvas, on main</Stat>
          </section>

          {/* the library: how much of the UI comes from it, and what would bring more of it in */}
          {(health.share !== null || health.duplicates > 0 || health.unused) && (
            <section aria-label="Library" className="bg-background rounded-xl border shadow-sm">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b p-4">
                <h2 className="text-md font-semibold">Library</h2>
                {health.share !== null && (
                  <p className="text-muted-foreground text-ui">
                    <b className="text-foreground tabular-nums">{health.share}%</b> of the app&apos;s buttons come from the library
                    <span className="ml-1">({health.fromLibrary} uses of library buttons, {health.byHand} written by hand)</span>
                  </p>
                )}
              </div>
              {health.share !== null && (
                <div className="px-4 pt-3" aria-hidden="true">
                  <div className="bg-muted flex h-2 overflow-hidden rounded-full">
                    <span className="bg-primary" style={{ width: `${health.share}%` }} />
                    <span className="bg-warning/60" style={{ width: `${100 - health.share}%` }} />
                  </div>
                </div>
              )}
              <ul className="divide-y text-ui">
                {health.byHand > 0 && (
                  <li className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                    <span className="min-w-0 flex-1">
                      <b className="tabular-nums">{health.byHand}</b> button{health.byHand === 1 ? "" : "s"} written by hand, in {health.groups} group{health.groups === 1 ? "" : "s"} by type.
                      <span className="text-muted-foreground"> They are in {buttonsAt.places} file{buttonsAt.places === 1 ? "" : "s"}: the panel of the component or screen that draws them measures each against the library, so you decide knowing what replacing it changes.</span>
                    </span>
                    {health.groups > 0 && buttonsAt.first && <Button variant="outline" size="compact" onClick={() => openEntry(buttonsAt.first!.id)} className="shrink-0 font-medium">Decide, starting with {buttonsAt.first.title} <ArrowRight className="size-3.5" /></Button>}
                  </li>
                )}
                {health.duplicates > 0 && (
                  <li className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                    <span className="min-w-0 flex-1">
                      <b className="tabular-nums">{health.duplicates}</b> component{health.duplicates === 1 ? "" : "s"} written twice under two names.
                      <span className="text-muted-foreground"> Merge them: keep one, or pick and choose from both.</span>
                    </span>
                    {duplicatePairs(project).map((x) => (
                      <a key={x.id} href={`${projectPath(manifest.id, "components")}?merge=${x.id}`} className="hover:bg-accent flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 font-medium">
                        <GitMerge className="size-3.5" /> Merge {x.a.name} and {x.b.name}
                      </a>
                    ))}
                  </li>
                )}
                {health.unused && (
                  <li className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                    <span className="min-w-0 flex-1">
                      <b className="tabular-nums">{health.unused.files}</b> files in <code className="font-mono text-xs">{health.unused.dir}</code> that nothing imports.
                      <span className="text-muted-foreground"> A kit that was installed and never used: it reads as the library and is not.</span>
                      {cleanup && (
                        <span className={cn("mt-1 block text-xs", cleanup.state === "error" || (cleanup.checks && !cleanup.checks.ok) ? "text-danger" : "text-success")}>
                          {cleanup.state === "running"
                            ? "Removing them on the branch being sent…"
                            : cleanup.state === "error"
                              ? `The removal did not finish: ${cleanup.error}`
                              : cleanup.merged
                                ? `Removed: ${cleanup.branch} is merged.`
                                : `Sent on ${cleanup.branch}. ${cleanup.checks?.ok ? `The repo's checks pass (${cleanup.checks.ran.join(", ")}): merge its pull request.` : "The repo's checks fail without them, so something does use them: do not merge it."}`}
                        </span>
                      )}
                      {removing && <span className="mt-1 block text-xs text-danger">{removing}</span>}
                    </span>
                    {outbox["unused-kit"] ? (
                      <span className="text-muted-foreground shrink-0 text-xs">Waiting in Send to repo (Components canvas)</span>
                    ) : (
                      (!cleanup || cleanup.state === "error") && (
                        <Button variant="outline" size="sm" onClick={removeUnused} disabled={removing === ""} title="Adds the removal to Send to repo. When you send, the folder is deleted on your branch, with no AI, and the repo's checks run.">
                          <Trash2 className="size-3.5" /> Add removal to Send to repo
                        </Button>
                      )
                    )}
                  </li>
                )}
              </ul>
            </section>
          )}

          {/* coverage: what "no issues" covers */}
          <section aria-label="Coverage" className="bg-background rounded-xl border shadow-sm">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b p-4">
              <h2 className="text-md font-semibold">What was checked</h2>
              <p className="text-muted-foreground text-ui">
                <b className="text-foreground tabular-nums">{count("checked")}</b> of <b className="text-foreground tabular-nums">{coverage.length}</b> components measured live
                {widths.length ? ` · at ${widths.join(", ")}` : ""}
                {themes.length > 1 ? ` · in ${themes.length} themes` : ""}
              </p>
              <label className="text-muted-foreground ml-auto flex items-center gap-1.5 text-ui">
                <Checkbox checked={gapsOnly} onCheckedChange={() => setGapsOnly(!gapsOnly)} /> Only the gaps
              </label>
            </div>
            <div className="flex flex-wrap gap-2 border-b px-4 py-2.5 text-xs">
              {(Object.keys(STATE) as Coverage["state"][]).map((s) => (
                <span key={s} title={STATE[s].why} className={cn("rounded-full px-2 py-0.5 font-semibold tabular-nums", STATE[s].className)}>
                  {STATE[s].label} {count(s)}
                </span>
              ))}
              <span className={cn("ml-auto", lint.state === "missing" || lint.state === "failed" ? "font-medium text-warning" : "text-muted-foreground")}>{lint.text}</span>
            </div>
            {rows.length ? (
              <div className="max-h-105 overflow-y-auto">
                <table className="w-full text-left text-ui">
                  <thead className="bg-background text-muted-foreground sticky top-0 text-xs">
                    <tr>
                      <th className="px-4 py-2 font-medium">Component</th>
                      <th className="px-2 py-2 font-medium">State</th>
                      <th className="px-2 py-2 font-medium">Widths</th>
                      {themes.length > 1 && <th className="px-2 py-2 font-medium">Themes</th>}
                      <th className="px-4 py-2 text-right font-medium">Failing</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((c) => (
                      <tr key={c.id} className="border-t">
                        <td className="px-4 py-1.5">
                          <a href={`${projectPath(manifest.id, "components")}?e=${encodeURIComponent(c.id)}`} className="font-medium underline-offset-2 hover:underline">{c.title}</a>
                          <span className="text-muted-foreground ml-1.5 text-xs">{c.page}</span>
                        </td>
                        <td className="px-2 py-1.5">
                          <span title={STATE[c.state].why} className={cn("rounded-full px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap", STATE[c.state].className)}>{STATE[c.state].label}</span>
                        </td>
                        <td className="text-muted-foreground px-2 py-1.5">{c.widths.join(", ") || "—"}</td>
                        {themes.length > 1 && <td className="text-muted-foreground px-2 py-1.5">{c.themes.length ? `${c.themes.length} of ${themes.length}` : "—"}</td>}
                        <td className="px-4 py-1.5 text-right tabular-nums">{c.state === "checked" ? c.issues : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="flex items-center gap-2 p-4 text-ui font-medium text-success">
                <CheckCircle2 className="size-4" /> No gaps: every component was measured.
              </p>
            )}
            <p className="text-muted-foreground border-t px-4 py-2.5 text-xs leading-snug">
              “No issues” on a component means: nothing failing in what is listed here. A component not reached or not rendering was not checked, and is never counted as clean.
            </p>
          </section>

          {/* what changed last */}
          {project.changes.commits.length > 0 && (
            <section aria-label="Latest changes" className="bg-background rounded-xl border p-4 shadow-sm">
              <h2 className="mb-2 text-md font-semibold">Since the scan before</h2>
              <ul className="space-y-1 text-ui">
                {project.changes.commits.slice(0, 6).map((c) => (
                  <li key={c.sha} className="flex items-baseline gap-2">
                    <GitCommitHorizontal className="text-muted-foreground size-3.5 shrink-0 translate-y-0.5" />
                    <code className="text-muted-foreground font-mono text-xs">{c.sha}</code>
                    <span className="min-w-0 truncate">{c.subject}</span>
                    <span className="text-muted-foreground ml-auto shrink-0 text-xs">{c.author}</span>
                  </li>
                ))}
              </ul>
              <p className="text-muted-foreground mt-2 text-xs">
                {project.changes.changedFiles.length} file{project.changes.changedFiles.length === 1 ? "" : "s"} changed
                {project.changes.added.length ? ` · ${project.changes.added.length} new component${project.changes.added.length === 1 ? "" : "s"} (on Review)` : ""}
                {project.changes.removed.length ? ` · ${project.changes.removed.length} removed` : ""}
              </p>
            </section>
          )}
        </div>
      </main>
    </CanvasShell>
  )
}

/** One stage of the strip: how many are there, and whether the work is at this stage now. */
function Stat({ icon, n, label, children, onClick, current }: { icon: React.ReactNode; n: number; label: string; children?: React.ReactNode; onClick?: () => void; current?: boolean }) {
  const Tag = onClick ? "button" : "div"
  return (
    <Tag onClick={onClick} aria-current={current ? "step" : undefined} className={cn("bg-card flex flex-col items-start gap-1 border-t-2 p-3.5 text-left transition-colors", current ? "border-primary" : "border-transparent", !current && n === 0 && "text-muted-foreground", onClick && "hover:bg-accent")}>
      <span className={cn("flex items-center gap-1.5 text-xs", current ? "text-primary" : "text-muted-foreground")}>
        {icon}
        {current && <span className="font-medium">Now</span>}
      </span>
      <span className={cn("text-2xl leading-none font-semibold tabular-nums", current && "text-primary")}>{n}</span>
      <span className="text-ui leading-tight font-medium">{label}</span>
      <span className="text-muted-foreground text-xs leading-tight">{children}</span>
    </Tag>
  )
}
