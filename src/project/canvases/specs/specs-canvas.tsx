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

function IssueTypeCard({ t, choice, at }: { t: SpecIssueType; choice: (policy: string) => string; at: boolean }) {
  const says = plainFix(t.id, choice)
  const rec = t.recommended
  const recPolicy = rec.policy ? SPEC.policies.find((p) => p.id === rec.policy) : undefined
  const recOption = recPolicy?.options.find((o) => o.id === choice(recPolicy.id))
  const action = (id: string) => SPEC.actions.find((a) => a.id === id)!
  const explained = Object.entries(t.explanations)
  return (
    <li id={t.id} className={cn("scroll-mt-4 rounded-lg border p-3", at && "border-info ring-2 ring-info/30")}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 className="text-sm font-semibold">{t.title}</h3>
        <code className="text-muted-foreground text-2xs">{t.id}</code>
        <span className="text-muted-foreground text-xs">subtype {t.subtype}</span>
      </div>
      <p className="mt-1 text-xs leading-snug">{t.about}</p>
      <dl className="mt-2 grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5 text-xs">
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
                <Badge variant="plain" className={cn("mr-1.5 px-1.5", SOFT[x.action.tone])}>
                  {x.action.id === "autofix" ? <Wand2 className="size-3" /> : x.action.ai ? <Sparkles className="size-3" /> : null} {x.button}
                </Badge>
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
        <Collapsible className="mt-2">
          <CollapsibleTrigger className="text-muted-foreground hover:text-foreground group flex items-center gap-1 text-xs">
            <ChevronRight className="size-3 transition-transform group-data-[state=open]:rotate-90" /> Why it matters and how to fix it, per rule ({explained.length})
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="mt-1.5 space-y-1.5 text-xs">
              {explained.map(([rule, e]) => (
                <li key={rule}>
                  <code className="text-2xs">{rule}</code> <span className="text-muted-foreground">({SOURCE_LABEL[rule.split("/")[0] as FindingSource] ?? rule.split("/")[0]})</span>
                  <span className="block">{e.why}</span>
                  <span className="block"><span className="font-medium">To fix: </span>{e.fix}</span>
                </li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}
    </li>
  )
}

export function SpecsCanvas({ project, setCanvas }: { project: Project; setCanvas: (c: CanvasId) => void }) {
  const id = project.manifest.id
  const toolbar = useToolbarHeight()
  const [sidebarOpen, setSidebarOpen] = useSidebarOpen()
  const { choices } = usePolicies(id)
  const choice = (policy: string) => chosen(choices, policy)
  const styling = (project.config.autofix as { styling?: "tailwind" | "css-in-js" | "css" } | undefined)?.styling ?? "tailwind"
  const themes = (project.scan as unknown as { themes?: Array<{ id: string; name: string }> }).themes
  // a link to an issue type or a policy (#contrast, #policy-text-contrast): scrolled to and marked
  const { hash } = useLocation()
  const [at, setAt] = useState(hash.slice(1))
  useEffect(() => {
    const target = hash.slice(1)
    setAt(target)
    if (!target) return
    const t = setTimeout(() => document.getElementById(target)?.scrollIntoView({ block: "start" }), 50)
    return () => clearTimeout(t)
  }, [hash])

  const inChecks = SPEC.issueTypes.filter((t) => !t.fallback && (t.shownIn ?? "checks") === "checks")
  const groups = (["broken", "a11y", "design"] as const).map((g) => ({ g, list: inChecks.filter((t) => t.group === g) })).filter((x) => x.list.length)
  const elsewhere = SPEC.issueTypes.filter((t) => !t.fallback && (t.shownIn ?? "checks") !== "checks")
  const fallback = SPEC.issueTypes.filter((t) => t.fallback)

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
        <div className="mx-auto max-w-5xl px-4 pb-24">
          <header className="mb-6">
            <h1 className="text-2xl font-semibold tracking-tight">Specs</h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed">
              Everything the app can handle, and nothing it cannot. Each kind of problem below is one the app finds and does something about. The page says what each one is, which tool finds it, what it is measured against, and the button its findings get: Autofix (rules, no AI), the agent, or a person&apos;s tool such as Edit. Where no rule can fix a problem, the app asks the design agent.
            </p>
            <p className="text-muted-foreground mt-2 max-w-3xl text-xs leading-relaxed">
              Read from <code className="font-mono">specs/fixes.json</code> in this repo and from nothing else. That one file defines the actions, the {SPEC.issueTypes.length} issue types and the {SPEC.policies.length} fix policies. The design agent reads the same file at{" "}
              <a href="/__canvas/specs?raw=1" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline underline-offset-2">
                <FileJson className="size-3" /> /__canvas/specs
              </a>
              . <code className="font-mono">npm run specs:check</code> checks it against the code, and <code className="font-mono">docs/specs/fixes.md</code> is a written copy made from it.
            </p>
          </header>

          <section className="mb-8">
            <h2 className="mb-2 text-base font-semibold">What the app can do</h2>
            <ul className="grid gap-2 sm:grid-cols-2">
              {SPEC.actions.map((a) => (
                <li key={a.id} id={`action-${a.id}`} className="rounded-lg border p-2.5 text-xs">
                  <p className="flex items-center gap-1.5">
                    {/* the action by its name: the words a button may take are said where it is offered */}
                    <Badge variant="plain" className={cn("px-1.5", SOFT[a.tone])}>{a.label}</Badge>
                    <span className="text-muted-foreground">{a.by === "rules" ? "rules" : a.by === "agent" ? "the design agent" : "a person"} · {a.ai ? "uses AI" : "no AI"}</span>
                  </p>
                  <p className="mt-1 leading-snug">{a.about}</p>
                </li>
              ))}
            </ul>
          </section>

          {groups.map(({ g, list }) => (
            <section key={g} className="mb-8">
              <h2 className="text-base font-semibold">{GROUPS[g].heading}</h2>
              <p className="text-muted-foreground mb-2 text-xs">{GROUPS[g].hint}</p>
              <ul className="space-y-2">
                {list.map((t) => <IssueTypeCard key={t.id} t={t} choice={choice} at={at === t.id} />)}
              </ul>
            </section>
          ))}
          <section className="mb-8">
            <h2 className="text-base font-semibold">Anything else</h2>
            <p className="text-muted-foreground mb-2 text-xs">A finding no kind above takes.</p>
            <ul className="space-y-2">{fallback.map((t) => <IssueTypeCard key={t.id} t={t} choice={choice} at={at === t.id} />)}</ul>
          </section>
          <section className="mb-8">
            <h2 className="text-base font-semibold">{GROUPS.logic.heading}: journeys and studies</h2>
            <p className="text-muted-foreground mb-2 text-xs">{GROUPS.logic.hint} Shown on the Journeys and Studies canvases, never on a component&apos;s badges.</p>
            <ul className="space-y-2">{elsewhere.map((t) => <IssueTypeCard key={t.id} t={t} choice={choice} at={at === t.id} />)}</ul>
          </section>

          <section id="policies" className="scroll-mt-4">
            <h2 className="mb-2 text-base font-semibold">Fix policies</h2>
            <PolicyChoicesList project={id} styling={styling} themes={themes} focus={at.startsWith("policy-") ? [at.slice(7)] : []} />
          </section>
        </div>
      </main>
    </CanvasShell>
  )
}
