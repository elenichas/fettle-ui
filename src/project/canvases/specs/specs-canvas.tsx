/**
 * Specs: what the app can handle, read from the fix spec (specs/fixes.json) and nothing else. Every issue type in the
 * spec is something the app handles: what it is, which tool finds it, what it is measured against, what the app does
 * about it and with which button (Autofix, the agent, Edit, Name it…). The project's fix policies are chosen here too
 * (they replaced the Fix guide). A finding's rule line links to its issue type here (#<type>), a policy to
 * #policy-<id>. The same spec is served to agents at GET /__canvas/specs and written for the repo in docs/specs/fixes.md.
 */
import { useEffect, useState } from "react"
import { useLocation } from "react-router"
import { ChevronRight, FileJson, Sparkles, Wand2 } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { SOFT } from "@/lib/tones"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { type CanvasId } from "../../shell/canvas-switch"
import { CanvasNav, CanvasShell, ToolbarGroup, ToolbarRow, useSidebarOpen } from "../../shell/chrome"
import { useToolbarHeight } from "../../shell/project-toolbar"
import { AiActivity } from "../../shell/ai-activity"
import { SPEC, type SpecIssueType } from "../../specs/fixes"
import { whatTheAppDoes } from "../../specs/shows"
import { plainFix } from "../audit/plain-fix"
import { chosen } from "../../fixes/policies"
import { GROUPS, SOURCE_LABEL } from "../../model/finding-groups"
import type { FindingSource } from "../../model/finding"
import { PolicyChoicesList, usePolicies } from "../../panel/policies-panel"

const SHOWN = { checks: "a component's or screen's Checks, and the Audit", journeys: "the Journeys canvas", studies: "the Studies canvas" }
/** The tools that find it, from its rules' ids ("<tool>/<rule>"). */
const toolsOf = (t: SpecIssueType) => [...new Set(t.rules.map((r) => r.split("/")[0] as FindingSource))].map((s) => SOURCE_LABEL[s] ?? s)

/** The buttons a kind's findings get, short, for its closed row. */
const buttonsOf = (t: SpecIssueType) => [...new Map(whatTheAppDoes(t, SPEC).map((x) => [x.button, x])).values()]

function ActionBadge({ x }: { x: ReturnType<typeof buttonsOf>[number] }) {
  return (
    <Badge variant="plain" className={cn("px-1.5 whitespace-nowrap", SOFT[x.action.tone])}>
      {x.action.id === "autofix" ? <Wand2 className="size-3" /> : x.action.ai ? <Sparkles className="size-3" /> : null} {x.button}
    </Badge>
  )
}

/**
 * One kind of problem: a row that reads on its own when closed (its name, what it is, which tools find it, its
 * buttons), and opens on what the app does about it, in full.
 */
function IssueTypeRow({ t, choice, at, open, setOpen }: { t: SpecIssueType; choice: (policy: string) => string; at: boolean; open: boolean; setOpen: (open: boolean) => void }) {
  const says = plainFix(t.id, choice)
  const rec = t.recommended
  const recPolicy = rec.policy ? SPEC.policies.find((p) => p.id === rec.policy) : undefined
  const recOption = recPolicy?.options.find((o) => o.id === choice(recPolicy.id))
  const action = (id: string) => SPEC.actions.find((a) => a.id === id)!
  const explained = Object.entries(t.explanations)
  return (
    <li id={t.id} className={cn("scroll-mt-16 rounded-lg border", at && "border-info ring-2 ring-info/30")}>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger className="hover:bg-accent/50 group flex w-full cursor-pointer items-start gap-2 rounded-lg px-3 py-2.5 text-left">
          <ChevronRight className="text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform group-data-[state=open]:rotate-90" />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-sm font-semibold">{t.title}</span>
              <span className="text-muted-foreground text-xs">{toolsOf(t).join(" · ") || "no tool"}</span>
            </span>
            <span className={cn("text-muted-foreground mt-0.5 block text-xs leading-snug", !open && "line-clamp-1")}>{t.about}</span>
          </span>
          <span className="hidden shrink-0 flex-wrap justify-end gap-1 sm:flex">
            {buttonsOf(t).map((x) => <ActionBadge key={x.button} x={x} />)}
          </span>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="border-t px-3 pt-2.5 pb-3 pl-9">
            <dl className="grid grid-cols-1 gap-x-3 gap-y-1.5 text-xs sm:grid-cols-[9rem_1fr]">
              <dt className="text-muted-foreground">Id</dt>
              <dd><code className="text-2xs">{t.id}</code> <span className="text-muted-foreground">· group {t.group} · subtype {t.subtype}</span></dd>
              <dt className="text-muted-foreground">Found by</dt>
              <dd>{toolsOf(t).join(", ") || "no tool"} · {t.rules.length} rule{t.rules.length === 1 ? "" : "s"}</dd>
              <dt className="text-muted-foreground">Measured against</dt>
              <dd>{t.measuredAgainst.join(" · ") || "—"}</dd>
              <dt className="text-muted-foreground">Shown in</dt>
              <dd>{t.fallback ? "Checks and the Audit, for any finding no other kind takes" : SHOWN[t.shownIn ?? "checks"]}</dd>
              <dt className="text-muted-foreground">Recommended</dt>
              <dd>
                {action(rec.action).label}: {rec.text ?? recOption?.label}
                {recPolicy && rec.text && <span className="text-muted-foreground"> · this project&apos;s {recPolicy.title.toLowerCase()} policy: {recOption?.label}</span>}
              </dd>
              <dt className="text-muted-foreground">What the app does</dt>
              <dd>
                <ul className="space-y-1">
                  {whatTheAppDoes(t, SPEC).map((x, i) => (
                    <li key={i} className="leading-snug">
                      <span className="mr-1.5"><ActionBadge x={x} /></span>
                      <span className="text-muted-foreground">{x.action.ai ? "the design agent" : x.action.by === "rules" ? "rules, no AI" : "a person, no AI"} · </span>
                      {x.when}
                    </li>
                  ))}
                  {!t.fallback && <li className="text-muted-foreground">Settle is on every finding: kept on purpose, not a real problem, or filed elsewhere.</li>}
                </ul>
              </dd>
              {says && (
                <>
                  <dt className="text-muted-foreground">Autofix, in plain words</dt>
                  <dd>{says}</dd>
                </>
              )}
            </dl>
            {explained.length > 0 && (
              <div className="mt-3">
                <h4 className="text-muted-foreground mb-1.5 text-2xs font-semibold tracking-wider uppercase">Why it matters and how to fix it, per rule</h4>
                <ul className="space-y-2 text-xs">
                  {explained.map(([rule, e]) => (
                    <li key={rule} className="rounded-md bg-muted/40 px-2.5 py-2">
                      <code className="text-2xs">{rule}</code> <span className="text-muted-foreground">({SOURCE_LABEL[rule.split("/")[0] as FindingSource] ?? rule.split("/")[0]})</span>
                      <span className="mt-0.5 block">{e.why}</span>
                      <span className="block"><span className="font-medium">To fix: </span>{e.fix}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </li>
  )
}

/** A top-level category: its title and count, what it covers, and its kinds of problem as rows. */
type Category = { id: string; title: string; hint: string; list: SpecIssueType[] }

export function SpecsCanvas({ project, setCanvas }: { project: Project; setCanvas: (c: CanvasId) => void }) {
  const id = project.manifest.id
  const toolbar = useToolbarHeight()
  const [sidebarOpen, setSidebarOpen] = useSidebarOpen()
  const { choices } = usePolicies(id)
  const choice = (policy: string) => chosen(choices, policy)
  const styling = (project.config.autofix as { styling?: "tailwind" | "css-in-js" | "css" } | undefined)?.styling ?? "tailwind"
  const themes = (project.scan as unknown as { themes?: Array<{ id: string; name: string }> }).themes
  // a link to an issue type or a policy (#contrast, #policy-text-contrast): opened, scrolled to and marked
  const { hash } = useLocation()
  const [at, setAt] = useState(hash.slice(1))
  const [open, setOpen] = useState<Set<string>>(() => new Set(hash ? [hash.slice(1)] : []))
  useEffect(() => {
    const target = hash.slice(1)
    setAt(target)
    if (!target) return
    setOpen((o) => new Set(o).add(target))
    const t = setTimeout(() => document.getElementById(target)?.scrollIntoView({ block: "start" }), 80)
    return () => clearTimeout(t)
  }, [hash])
  const toggle = (tid: string, on: boolean) => setOpen((o) => { const n = new Set(o); if (on) n.add(tid); else n.delete(tid); return n })
  const jump = (target: string) => {
    setAt(target)
    document.getElementById(target)?.scrollIntoView({ block: "start", behavior: "smooth" })
  }

  // a word to narrow the list by: a kind's name, what it is, a rule, a tool
  const [q, setQ] = useState("")
  const words = q.trim().toLowerCase()
  const matches = (t: SpecIssueType) => !words || [t.title, t.about, t.id, t.subtype, ...t.rules, ...toolsOf(t)].some((x) => x?.toLowerCase().includes(words))

  const inChecks = SPEC.issueTypes.filter((t) => !t.fallback && (t.shownIn ?? "checks") === "checks")
  const categories: Category[] = [
    ...(["a11y", "design", "broken"] as const).map((g) => ({ id: `group-${g}`, title: GROUPS[g].heading, hint: GROUPS[g].hint, list: inChecks.filter((t) => t.group === g) })),
    { id: "group-logic", title: `${GROUPS.logic.heading}: journeys and studies`, hint: `${GROUPS.logic.hint} Shown on the Journeys and Studies canvases, never on a component's badges.`, list: SPEC.issueTypes.filter((t) => !t.fallback && (t.shownIn ?? "checks") !== "checks") },
    { id: "group-other", title: "Anything else", hint: "A finding no kind above takes.", list: SPEC.issueTypes.filter((t) => t.fallback) },
  ].filter((c) => c.list.length)
  const shown = categories.map((c) => ({ ...c, list: c.list.filter(matches) }))
  const allIds = shown.flatMap((c) => c.list.map((t) => t.id))

  return (
    <CanvasShell project={project} canvas="specs" setCanvas={setCanvas} sidebarOpen={sidebarOpen}>
      <ToolbarRow ref={toolbar}>
        <ToolbarGroup>
          <CanvasNav project={project} current="specs" setCanvas={setCanvas} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
        </ToolbarGroup>
        <ToolbarGroup>
          <AiActivity project={id} />
        </ToolbarGroup>
      </ToolbarRow>
      <main className="pl-chrome top-canvas absolute inset-x-0 bottom-0 overflow-y-auto transition-[padding] duration-200">
        <div className="mx-auto flex max-w-6xl gap-8 px-4 pb-24">
          {/* contents: the categories and their kinds, to jump to; stays in view while the page scrolls */}
          <nav aria-label="Contents" className="sticky top-4 hidden max-h-[calc(100vh-8rem)] w-56 shrink-0 self-start overflow-y-auto pt-1 text-xs lg:block">
            <p className="text-muted-foreground mb-2 text-2xs font-semibold tracking-wider uppercase">Contents</p>
            <ul className="space-y-0.5">
              <li><button type="button" onClick={() => jump("actions")} className="hover:bg-accent w-full rounded px-2 py-1 text-left font-medium">What the app can do</button></li>
              {shown.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => jump(c.id)} className="hover:bg-accent flex w-full items-center gap-2 rounded px-2 py-1 text-left font-medium">
                    <span className="flex-1">{c.title}</span>
                    <span className="text-muted-foreground tabular-nums">{c.list.length}</span>
                  </button>
                  <ul className="mb-1 ml-2 border-l pl-1">
                    {c.list.map((t) => (
                      <li key={t.id}>
                        <button type="button" onClick={() => (toggle(t.id, true), setTimeout(() => jump(t.id), 30))} className={cn("text-muted-foreground hover:text-foreground hover:bg-accent w-full truncate rounded px-2 py-0.5 text-left", at === t.id && "text-foreground bg-accent")}>
                          {t.title}
                        </button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
              <li><button type="button" onClick={() => jump("policies")} className="hover:bg-accent w-full rounded px-2 py-1 text-left font-medium">Fix policies</button></li>
            </ul>
          </nav>

          <div className="min-w-0 flex-1">
            <header className="mb-6">
              <h1 className="text-2xl font-semibold tracking-tight">Specs</h1>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed">
                Everything the app can handle, and nothing it cannot. Each kind of problem below is one the app finds and does something about: what it is, which tool finds it, what it is measured against, and the button its findings get. Autofix is rules, no AI; where no rule can fix a problem, the app asks the design agent.
              </p>
              <p className="text-muted-foreground mt-2 max-w-3xl text-xs leading-relaxed">
                Read from <code className="font-mono">specs/fixes.json</code> in this repo and from nothing else: {SPEC.actions.length} actions, {SPEC.issueTypes.length} kinds of problem and {SPEC.policies.length} fix policies. The design agent reads the same file at{" "}
                <a href="/__canvas/specs?raw=1" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline underline-offset-2">
                  <FileJson className="size-3" /> /__canvas/specs
                </a>
                . <code className="font-mono">npm run specs:check</code> checks it against the code, and <code className="font-mono">docs/specs/fixes.md</code> is a written copy made from it.
              </p>
            </header>

            <section id="actions" className="mb-10 scroll-mt-16">
              <h2 className="mb-3 text-xl font-semibold tracking-tight">What the app can do</h2>
              <ul className="grid gap-2 sm:grid-cols-2">
                {SPEC.actions.map((a) => (
                  <li key={a.id} id={`action-${a.id}`} className="rounded-lg border p-2.5 text-xs">
                    <p className="flex items-center gap-1.5">
                      <Badge variant="plain" className={cn("px-1.5", SOFT[a.tone])}>{a.button ?? a.label}</Badge>
                      <span className="text-muted-foreground">{a.by === "rules" ? "rules" : a.by === "agent" ? "the design agent" : "a person"} · {a.ai ? "uses AI" : "no AI"}</span>
                    </p>
                    <p className="mt-1 leading-snug">{a.about}</p>
                  </li>
                ))}
              </ul>
            </section>

            {/* the kinds of problem: narrow them by a word, open or close them all */}
            <div className="bg-background/95 sticky top-0 z-10 -mx-1 mb-4 flex flex-wrap items-center gap-2 px-1 py-2 backdrop-blur">
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter: contrast, axe, touch, agent…" aria-label="Filter the kinds of problem" className="h-8 max-w-72 text-xs" />
              <span className="text-muted-foreground text-xs tabular-nums">{allIds.length} of {SPEC.issueTypes.length}</span>
              <span className="flex-1" />
              <Button variant="ghost" size="xs" onClick={() => setOpen(new Set(allIds))}>Open all</Button>
              <Button variant="ghost" size="xs" onClick={() => setOpen(new Set())}>Close all</Button>
            </div>

            {shown.map((c) => (
              <section key={c.id} id={c.id} className="mb-10 scroll-mt-14">
                <h2 className="flex items-baseline gap-2 text-xl font-semibold tracking-tight">
                  {c.title} <span className="text-muted-foreground text-sm font-normal tabular-nums">{c.list.length}</span>
                </h2>
                <p className="text-muted-foreground mt-1 mb-3 max-w-3xl text-xs leading-relaxed">{c.hint}</p>
                {c.list.length ? (
                  <ul className="space-y-2">
                    {c.list.map((t) => <IssueTypeRow key={t.id} t={t} choice={choice} at={at === t.id} open={open.has(t.id)} setOpen={(on) => toggle(t.id, on)} />)}
                  </ul>
                ) : (
                  <p className="text-muted-foreground text-xs">Nothing here matches “{q}”.</p>
                )}
              </section>
            ))}

            <section id="policies" className="scroll-mt-16">
              <h2 className="mb-1 text-xl font-semibold tracking-tight">Fix policies</h2>
              <p className="text-muted-foreground mb-3 max-w-3xl text-xs leading-relaxed">How this project fixes each kind of problem, where there is more than one right way. Autofix and the agent follow what is chosen here.</p>
              <PolicyChoicesList project={id} styling={styling} themes={themes} focus={at.startsWith("policy-") ? [at.slice(7)] : []} />
            </section>
          </div>
        </div>
      </main>
    </CanvasShell>
  )
}
