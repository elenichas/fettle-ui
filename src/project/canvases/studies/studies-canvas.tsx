/**
 * Studies: what can be learnt about the app's journeys. First, with no AI: each traced journey measured on the live
 * app (journey-studies.tsx), with other ways to reach its goal that AI proposes and Fettle measures and checks the
 * same way. Then, with AI: short scenarios a panel of Claude agents tries through the app's screen only. Each AI part
 * says so, and nothing else depends on it.
 */
import { useEffect, useMemo, useState } from "react"
import { Bot, FileText, FlaskConical, Pencil, Play, Plus, Settings2, Sparkles, Trash2, X } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { storageKey } from "@/lib/storage"
import { confirmDialog } from "@/components/confirm"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { urlParam } from "../../shell/url-state"
import type { CanvasId } from "../../shell/canvas-switch"
import { useToolbarHeight } from "../../shell/project-toolbar"
import { CanvasNav, CanvasShell, ToolbarGroup, ToolbarRow, useSidebarOpen } from "../../shell/chrome"
import { type AgentSpec, type Effort, DEFAULT_PANEL, EFFORTS, MODELS, OUTCOME_LABEL, agentLabel, estimate } from "./run"
import { type Scenario, DONE_KINDS, DEFAULTS, EXPERIENCE_LABEL, type Experience, LIMITS, describeDoneWhen, draftFromFlows, isSlug, slugOf } from "./scenario"
import { type RunSummary, type ScenarioFile, type Settings, studiesApi, useStudies } from "./studies-api"
import { OUTCOME_STYLE, StudyReport } from "./study-report"
import { JourneyStudies, JourneyStudy, useJourneyRunner } from "./journey-studies"

type Props = { project: Project; setCanvas: (c: CanvasId) => void }

const PANEL_KEY = (p: string) => storageKey("studies", p, "panel")
function usePanel(project: string) {
  const [panel, setPanel] = useState<{ agents: AgentSpec[]; concurrency: number }>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PANEL_KEY(project)) ?? "null")
      if (saved?.agents?.length) return saved
    } catch {
      /* not saved, or storage blocked: the default panel */
    }
    return { agents: DEFAULT_PANEL, concurrency: 3 }
  })
  useEffect(() => {
    try {
      localStorage.setItem(PANEL_KEY(project), JSON.stringify(panel))
    } catch {
      /* the panel still works, it just is not remembered */
    }
  }, [project, panel])
  return [panel, setPanel] as const
}

const money = (n: number) => (n < 0.01 ? "under $0.01" : `$${n < 1 ? n.toFixed(2) : n.toFixed(2)}`)

export function StudiesCanvas({ project, setCanvas }: Props) {
  const id = project.manifest.id
  const toolbar = useToolbarHeight()
  const [sidebarOpen, setSidebarOpen] = useSidebarOpen()
  const data = useStudies(id)
  const [panel, setPanel] = usePanel(id)
  const [openRun, setOpenRunState] = useState<string | null>(() => urlParam("run"))
  const [openJourney, setOpenJourneyState] = useState<string | null>(() => urlParam("journey"))
  // one hidden copy of the app measures journeys, whichever view is open (it keeps going between them)
  const runner = useJourneyRunner(project)
  const [editing, setEditing] = useState<Scenario | null>(null)
  const [setupOpen, setSetupOpen] = useState(false)
  const [message, setMessage] = useState<{ text: string; tone: "info" | "danger" } | null>(null)
  const setOpenRun = (run: string | null) => {
    const u = new URL(location.href)
    if (run) u.searchParams.set("run", run)
    else u.searchParams.delete("run")
    history.pushState(null, "", u)
    setOpenRunState(run)
  }
  const setOpenJourney = (flow: string | null) => {
    const u = new URL(location.href)
    if (flow) u.searchParams.set("journey", flow)
    else u.searchParams.delete("journey")
    history.pushState(null, "", u)
    setOpenJourneyState(flow)
    document.querySelector("main")?.scrollTo({ top: 0 })
  }
  useEffect(() => {
    const onPop = () => (setOpenRunState(urlParam("run")), setOpenJourneyState(urlParam("journey")))
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])

  const lastRun = (slug: string) => data.runs.find((r) => r.slug === slug)
  const canRun = data.claude === true && !data.running.length
  const runBlocked = data.claude === false ? "Studies need Claude Code on this machine, and it was not found. Install it, sign in, and reload." : data.running.length ? "A study is running: wait for it, or stop it." : ""

  const draft = async () => {
    const drafts = draftFromFlows(project.flows, project.setup?.screens ?? [], [])
    if (!drafts.length) return setMessage({ text: "This project has no traced flows to draft from.", tone: "info" })
    try {
      const r = await studiesApi.addScenarios(id, drafts)
      setMessage({ text: `${r.added.length ? `Drafted ${r.added.length} scenario${r.added.length === 1 ? "" : "s"} from the flows` : "No new scenarios"}${r.kept.length ? `; ${r.kept.length} already had one and ${r.kept.length === 1 ? "was" : "were"} left as ${r.kept.length === 1 ? "it was" : "they were"}` : ""}. Check each goal and done-when.`, tone: "info" })
      void data.reload()
    } catch (e) {
      setMessage({ text: (e as Error).message, tone: "danger" })
    }
  }
  const run = async (slug: string, confirmLive = false) => {
    setMessage(null)
    if (!data.settings?.saved) return setSetupOpen(true)
    try {
      const r = await studiesApi.run(id, slug, panel.agents, panel.concurrency, confirmLive)
      void data.reload()
      setOpenRun(r.id)
    } catch (e) {
      const body = (e as { body?: { confirmLive?: boolean; setup?: boolean } }).body
      if (body?.setup) return setSetupOpen(true)
      if (body?.confirmLive && (await confirmDialog({ title: "Run agents on the live app?", description: `${data.settings?.link} does not look like staging or a preview. The agents will click and type there as people would: anything they submit is real.`, action: "Run on it", destructive: true }))) return run(slug, true)
      setMessage({ text: (e as Error).message, tone: "danger" })
    }
  }
  const remove = async (s: ScenarioFile) => {
    if (!(await confirmDialog({ title: `Delete “${s.scenario.title}”?`, description: `${s.file} is deleted. Its past reports stay.`, action: "Delete", destructive: true }))) return
    await studiesApi.deleteScenario(id, s.scenario.slug)
    void data.reload()
  }

  return (
    <CanvasShell project={project} canvas="studies" setCanvas={setCanvas} sidebarOpen={sidebarOpen}>
      <ToolbarRow ref={toolbar}>
        <ToolbarGroup>
          <CanvasNav project={project} current="studies" setCanvas={setCanvas} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
        </ToolbarGroup>
      </ToolbarRow>

      <main className="pl-chrome top-canvas absolute inset-x-0 bottom-0 overflow-y-auto transition-[padding] duration-200">
        <div className="mx-auto max-w-5xl space-y-5 px-4 pb-24">
          {openRun ? (
            <StudyReport project={project} id={openRun} close={() => setOpenRun(null)} rerun={(slug) => void run(slug)} canRun={canRun} runBlocked={runBlocked} />
          ) : openJourney ? (
            <JourneyStudy project={project} flowId={openJourney} runner={runner} close={() => setOpenJourney(null)} />
          ) : (
            <>
              <header>
                <p className="text-muted-foreground text-sm">{project.manifest.name}</p>
                <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                  <FlaskConical className="text-primary size-6" /> Studies
                </h1>
                <p className="text-muted-foreground mt-1 max-w-3xl text-ui leading-snug">
                  What can be learnt about the app's journeys. First, measured on the app with no AI: presses, typing, scrolls, the pointer's path, target sizes and an expert's time, at a phone's and a desktop's size. Open a journey to see its path and to ask AI for other ways to reach its goal, which Fettle measures and checks the same way.
                </p>
              </header>

              <JourneyStudies project={project} runner={runner} open={setOpenJourney} />

              <div className="border-t pt-5">
                <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                  <Bot className="text-primary size-5" /> Agents try the app
                </h2>
                <p className="text-muted-foreground mt-1 max-w-3xl text-ui leading-snug">
                  Claude agents use the app the way a person would: they look at the screen and click, type and scroll. They never see Fettle, the code or the page source. What they report is a cheap first pass: hypotheses about where people could get stuck, not evidence about real users.
                </p>
              </div>

              <AiNotice claude={data.claude} panel={panel.agents} budget={data.scenarios.length ? Math.max(...data.scenarios.map((s) => s.scenario.budget)) : DEFAULTS.budget} />

              {message && (
                <p role="status" className={cn("flex items-start gap-2 rounded-lg border px-3 py-2 text-ui", message.tone === "danger" ? "border-danger/30 bg-danger/5 text-danger" : "bg-info/5 border-info/30")}>
                  <span className="flex-1">{message.text}</span>
                  <button onClick={() => setMessage(null)} aria-label="Dismiss" className="text-muted-foreground hover:text-foreground">
                    <X className="size-4" />
                  </button>
                </p>
              )}

              <div className="grid gap-5 md:grid-cols-2">
                <WhereItRuns settings={data.settings} live={data.live} edit={() => setSetupOpen(true)} />
                <PanelCard panel={panel} setPanel={setPanel} />
              </div>

              <section aria-label="Scenarios" className="bg-background rounded-xl border shadow-sm">
                <div className="flex flex-wrap items-center gap-2 border-b p-4">
                  <h2 className="text-md font-semibold">Scenarios</h2>
                  <p className="text-muted-foreground text-ui">
                    Files in <code className="font-mono text-xs">src/projects/{id}/studies/</code>: edit them here or in the file.
                  </p>
                  <span className="ml-auto flex gap-2">
                    <Button variant="outline" size="sm" onClick={draft} disabled={!project.flows.length} title={project.flows.length ? "One scenario per traced flow, with no AI: the goal from the flow, the start from its first screen, done-when from its last" : "This project has no traced flows"}>
                      <Sparkles className="size-3.5" /> Draft from flows
                    </Button>
                    <Button size="sm" onClick={() => setEditing(blankScenario(data.scenarios.map((s) => s.scenario.slug)))}>
                      <Plus className="size-3.5" /> New scenario
                    </Button>
                  </span>
                </div>
                {data.scenarios.length ? (
                  <ul className="divide-y">
                    {data.scenarios.map((s) => (
                      <ScenarioRow key={s.scenario.slug} s={s} last={lastRun(s.scenario.slug)} panel={panel} canRun={canRun} runBlocked={runBlocked} run={() => void run(s.scenario.slug)} edit={() => setEditing(s.scenario)} remove={() => void remove(s)} open={setOpenRun} />
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted-foreground p-4 text-ui">
                    No scenarios yet. {project.flows.length ? "Draft one per traced flow, or write your own." : "Write one: who the person is, what they want to do, and how to tell they did it."}
                  </p>
                )}
              </section>

              <RunList runs={data.runs} running={data.running} open={setOpenRun} project={id} reload={data.reload} />
            </>
          )}
        </div>
      </main>

      {runner.element}
      {editing && <ScenarioDialog project={project} initial={editing} taken={data.scenarios.map((s) => s.scenario.slug)} close={() => setEditing(null)} saved={() => (setEditing(null), void data.reload())} />}
      {setupOpen && data.settings && <SetupDialog project={id} initial={data.settings} close={() => setSetupOpen(false)} saved={() => (setSetupOpen(false), void data.reload())} />}
    </CanvasShell>
  )
}

/** The agents part says plainly that it uses AI, which models, and roughly how many calls. */
function AiNotice({ claude, panel, budget }: { claude: boolean | null; panel: AgentSpec[]; budget: number }) {
  return (
    <section aria-label="Uses AI" className={cn("flex flex-wrap items-start gap-3 rounded-xl border p-4", claude === false ? "border-warning/40 bg-warning/5" : "bg-info/5 border-info/30")}>
      <Bot className={cn("mt-0.5 size-5 shrink-0", claude === false ? "text-warning" : "text-info")} />
      <div className="min-w-0 flex-1 text-ui leading-snug">
        <p className="font-semibold">This part uses AI: Claude, through Claude Code on this machine.</p>
        <p className="text-muted-foreground mt-0.5">
          Each agent is one Claude Code session with only the app&apos;s screen as its tools. This panel runs {panel.length} agent{panel.length === 1 ? "" : "s"} ({panel.map(agentLabel).join(", ")}), about one model call per action: up to {panel.length * (budget + 2)} calls for your longest scenario ({budget} actions). It counts toward your Claude plan or API bill. Nothing else in Fettle needs this.
        </p>
        {claude === false && <p className="mt-1 font-medium text-warning">Claude Code was not found here, so Run is off. Scenarios and past reports still show.</p>}
      </div>
    </section>
  )
}

const SOURCE_LABEL = { dev: "Local dev", build: "Local build", link: "Build link" }

function WhereItRuns({ settings, live, edit }: { settings: Settings | null; live: boolean; edit: () => void }) {
  return (
    <section aria-label="Where the app runs" className="bg-background flex flex-col gap-2 rounded-xl border p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <h2 className="text-md font-semibold">Where the app runs</h2>
        <span className="ml-auto">
          <Button variant="outline" size="sm" onClick={edit}>
            <Settings2 className="size-3.5" /> {settings?.saved ? "Change" : "Set up"}
          </Button>
        </span>
      </div>
      {!settings ? (
        <p className="text-muted-foreground text-ui">Loading…</p>
      ) : (
        <>
          <p className="text-ui">
            <b>{SOURCE_LABEL[settings.source]}</b>
            {settings.source === "link" ? <span className="text-muted-foreground"> · {settings.link || "no link yet"}</span> : <code className="text-muted-foreground ml-1.5 font-mono text-xs break-all">{settings.source === "dev" ? settings.dev : `${settings.build} → ${settings.preview}`}</code>}
          </p>
          {!settings.saved && <p className="text-xs font-medium text-warning">Not set up yet: Fettle guessed this from the repo. Check it once before the first run.</p>}
          {live && <p className="text-xs font-medium text-danger">This link may be the live app: a run asks first.</p>}
          <p className="text-muted-foreground text-xs leading-snug">Before every run, Fettle checks that the app starts and its start page loads. If not, the run says setup failed, never that people could not use it.</p>
        </>
      )}
    </section>
  )
}

function PanelCard({ panel, setPanel }: { panel: { agents: AgentSpec[]; concurrency: number }; setPanel: (p: { agents: AgentSpec[]; concurrency: number }) => void }) {
  const set = (i: number, patch: Partial<AgentSpec>) => setPanel({ ...panel, agents: panel.agents.map((a, j) => (j === i ? { ...a, ...patch } : a)) })
  return (
    <section aria-label="Agents" className="bg-background flex flex-col gap-2 rounded-xl border p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <h2 className="text-md font-semibold">Agents</h2>
        <span className="text-muted-foreground text-xs">different models see the app differently</span>
        <span className="ml-auto">
          <Button variant="ghost" size="sm" onClick={() => setPanel({ agents: DEFAULT_PANEL, concurrency: 3 })} title="Haiku at low effort, Sonnet at medium, Opus at high">
            Default
          </Button>
        </span>
      </div>
      <ul className="space-y-1.5">
        {panel.agents.map((a, i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="text-muted-foreground w-5 text-xs tabular-nums">{i + 1}</span>
            <span className="w-36 shrink-0">
            <Select value={a.model} onValueChange={(v) => set(i, { model: v })}>
              <SelectTrigger size="sm" aria-label={`Agent ${i + 1} model`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(MODELS).map(([m, x]) => (
                  <SelectItem key={m} value={m}>
                    {x.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            </span>
            <span className="w-36 shrink-0">
            <Select value={a.effort} onValueChange={(v) => set(i, { effort: v as Effort })}>
              <SelectTrigger size="sm" aria-label={`Agent ${i + 1} effort`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EFFORTS.map((e) => (
                  <SelectItem key={e} value={e}>
                    {e} effort
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            </span>
            <Button variant="ghost" size="icon-sm" aria-label={`Remove agent ${i + 1}`} disabled={panel.agents.length < 2} onClick={() => setPanel({ ...panel, agents: panel.agents.filter((_, j) => j !== i) })}>
              <X className="size-3.5" />
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-2 text-ui">
        <Button variant="outline" size="sm" disabled={panel.agents.length >= 6} onClick={() => setPanel({ ...panel, agents: [...panel.agents, { id: `a${panel.agents.length + 1}`, model: "claude-sonnet-5-5", effort: "medium" }] })}>
          <Plus className="size-3.5" /> Add an agent
        </Button>
        <label className="text-muted-foreground ml-auto flex items-center gap-1.5 text-xs">
          At once
          <span className="w-16 shrink-0">
          <Select value={String(panel.concurrency)} onValueChange={(v) => setPanel({ ...panel, concurrency: Number(v) })}>
            <SelectTrigger size="sm" aria-label="Agents at once">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          </span>
        </label>
      </div>
    </section>
  )
}

function ScenarioRow({ s, last, panel, canRun, runBlocked, run, edit, remove, open }: { s: ScenarioFile; last?: RunSummary; panel: { agents: AgentSpec[]; concurrency: number }; canRun: boolean; runBlocked: string; run: () => void; edit: () => void; remove: () => void; open: (id: string) => void }) {
  const sc = s.scenario
  const est = estimate(panel.agents, sc.budget, undefined, panel.concurrency)
  const blocked = runBlocked || (s.problems.length ? "Fix the scenario first." : "")
  return (
    <li className="flex flex-wrap items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{sc.title}</p>
        <p className="text-muted-foreground text-ui leading-snug">
          {sc.goal || <i>No goal yet</i>}
          <span className="block text-xs">
            Starts at <code className="font-mono">{sc.start}</code> · done when {describeDoneWhen(sc.doneWhen)} · up to {sc.budget} actions · gives up after {sc.patience} tr{sc.patience === 1 ? "y" : "ies"} that change nothing
          </span>
        </p>
        {s.problems.length > 0 && <p className="mt-1 text-xs font-medium text-warning">{s.problems.join(" ")}</p>}
        {last && (
          <button onClick={() => open(last.id)} className="hover:bg-accent mt-1.5 -ml-1.5 flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs">
            <span className="font-medium">Last run: {last.tally}</span>
            {last.outcomes.map((o, i) => (
              <span key={i} className={cn("rounded-full px-1.5 font-semibold", OUTCOME_STYLE[o ?? "setup"])}>{o ? OUTCOME_LABEL[o as keyof typeof OUTCOME_LABEL] : "…"}</span>
            ))}
            <span className="text-muted-foreground">· {new Date(last.startedAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
          </button>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="flex gap-1">
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${sc.title}`} onClick={edit}>
            <Pencil className="size-3.5" />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={`Delete ${sc.title}`} onClick={remove}>
            <Trash2 className="size-3.5" />
          </Button>
          <Button size="sm" onClick={run} disabled={!canRun || !!s.problems.length} title={blocked || `Send ${panel.agents.length} agents to try it`}>
            <Play className="size-3.5" /> Run
          </Button>
        </span>
        <span className="text-muted-foreground text-xs" title="A rough range at API prices: the low end if the agents finish in a third of their actions, the high end if they use them all">
          about {money(est.usd[0])}–{money(est.usd[1])} · {est.minutes[0]}–{est.minutes[1]} min
        </span>
        {blocked && !s.problems.length && <span className="max-w-56 text-right text-xs text-warning">{blocked}</span>}
      </div>
    </li>
  )
}

function RunList({ runs, running, open, project, reload }: { runs: RunSummary[]; running: string[]; open: (id: string) => void; project: string; reload: () => void }) {
  if (!runs.length) return null
  const remove = async (r: RunSummary) => {
    if (!(await confirmDialog({ title: "Delete this report?", description: `${r.title}, ${new Date(r.startedAt).toLocaleString()}: its log and screenshots are deleted from this machine.`, action: "Delete", destructive: true }))) return
    await studiesApi.deleteRun(project, r.id)
    reload()
  }
  return (
    <section aria-label="Reports" className="bg-background rounded-xl border shadow-sm">
      <h2 className="border-b p-4 text-md font-semibold">Reports</h2>
      <ul className="divide-y text-ui">
        {runs.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-4 py-2">
            <FileText className="text-muted-foreground size-4 shrink-0" />
            <button onClick={() => open(r.id)} className="min-w-0 flex-1 truncate text-left font-medium underline-offset-2 hover:underline">
              {r.title}
            </button>
            <span className={cn("shrink-0 text-xs", running.includes(r.id) ? "font-medium text-info" : "text-muted-foreground")}>{r.tally}</span>
            <span className="text-muted-foreground hidden shrink-0 text-xs sm:inline">{new Date(r.startedAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
            <span className="text-muted-foreground w-16 shrink-0 text-right text-xs tabular-nums">{r.costUsd ? money(r.costUsd) : ""}</span>
            <Button variant="ghost" size="icon-sm" aria-label="Delete this report" disabled={running.includes(r.id)} onClick={() => void remove(r)}>
              <Trash2 className="size-3.5" />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ───────────── Editing a scenario ───────────── */

function blankScenario(taken: string[]): Scenario {
  let slug = "new-scenario"
  for (let n = 2; taken.includes(slug); n++) slug = `new-scenario-${n}`
  return { slug, title: "", persona: "Someone using the app for the first time", experience: DEFAULTS.experience, patience: DEFAULTS.patience, goal: "", start: DEFAULTS.start, doneWhen: { kind: "path", value: "" }, budget: DEFAULTS.budget, notes: "" }
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-ui">
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="text-muted-foreground text-xs leading-snug">{hint}</span>}
    </label>
  )
}

function ScenarioDialog({ project, initial, taken, close, saved }: { project: Project; initial: Scenario; taken: string[]; close: () => void; saved: () => void }) {
  const isNew = !taken.includes(initial.slug)
  const [s, setS] = useState<Scenario>(initial)
  const [error, setError] = useState("")
  const set = (patch: Partial<Scenario>) => setS((x) => ({ ...x, ...patch }))
  const flows = project.flows
  const save = async () => {
    const slug = isNew ? slugOf(s.title || s.goal) : s.slug
    if (!s.goal.trim()) return setError("Give it a goal.")
    if (!s.doneWhen.value.trim()) return setError("Say how to tell it is done.")
    if (isNew && taken.includes(slug)) return setError(`A scenario called ${slug} exists already: give this one another title.`)
    if (!isSlug(slug)) return setError("Give it a title with letters or digits.")
    try {
      await studiesApi.saveScenario(project.manifest.id, { ...s, slug, title: s.title.trim() || s.goal.trim(), start: s.start.startsWith("/") ? s.start : `/${s.start}` })
      saved()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const doneHint = useMemo(() => ({ path: "The page's address, like /profile. * matches one part: /stays/*", text: "Text that shows on the page when it worked, like “You're booked”.", element: "A CSS selector, or role=button[name=\"Reserve\"]." })[s.doneWhen.kind], [s.doneWhen.kind])
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-viewport overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{isNew ? "New scenario" : `Edit “${initial.title}”`}</DialogTitle>
          <DialogDescription>Saved as src/projects/{project.manifest.id}/studies/{isNew ? slugOf(s.title || s.goal || "…") : s.slug}.md</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Title">
            <Input value={s.title} onChange={(e) => set({ title: e.target.value })} placeholder="Reserve a stay" />
          </Field>
          <Field label="Goal" hint="In the persona's words: what they want to get done. Not how to do it.">
            <Textarea value={s.goal} onChange={(e) => set({ goal: e.target.value })} rows={2} placeholder="Reserve the Harbour Loft for the weekend" />
          </Field>
          <Field label="Who they are">
            <Input value={s.persona} onChange={(e) => set({ persona: e.target.value })} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Experience">
              <Select value={s.experience} onValueChange={(v) => set({ experience: v as Experience })}>
                <SelectTrigger size="sm" aria-label="Experience">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(EXPERIENCE_LABEL) as Experience[]).map((e) => (
                    <SelectItem key={e} value={e}>
                      {EXPERIENCE_LABEL[e]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Patience" hint="Gives up after this many tries in a row that change nothing. Fettle enforces it.">
              <Input type="number" min={LIMITS.patience[0]} max={LIMITS.patience[1]} value={s.patience} onChange={(e) => set({ patience: Number(e.target.value) })} />
            </Field>
            <Field label="Starts at">
              <Input value={s.start} onChange={(e) => set({ start: e.target.value })} placeholder="/" />
            </Field>
            <Field label="Budget" hint="At most this many actions. Fettle enforces it.">
              <Input type="number" min={LIMITS.budget[0]} max={LIMITS.budget[1]} value={s.budget} onChange={(e) => set({ budget: Number(e.target.value) })} />
            </Field>
          </div>
          <Field label="Done when" hint={`${doneHint} Checked on the page after the agent stops, with no AI; the agent never sees it.`}>
            <span className="flex gap-2">
              <span className="w-44 shrink-0">
              <Select value={s.doneWhen.kind} onValueChange={(v) => set({ doneWhen: { ...s.doneWhen, kind: v as Scenario["doneWhen"]["kind"] } })}>
                <SelectTrigger size="sm" aria-label="Kind of check">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DONE_KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {k === "path" ? "the page is" : k === "text" ? "this text shows" : "this element is there"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              </span>
              <Input value={s.doneWhen.value} onChange={(e) => set({ doneWhen: { ...s.doneWhen, value: e.target.value } })} />
            </span>
          </Field>
          {flows.length > 0 && (
            <Field label="Best path" hint="The traced flow the report compares each agent's path with.">
              <Select value={s.flow ?? "none"} onValueChange={(v) => set({ flow: v === "none" ? undefined : v })}>
                <SelectTrigger size="sm" aria-label="Best path">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {flows.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field label="More about them (optional)" hint="Context the persona knows: why they are here, what they care about.">
            <Textarea value={s.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} />
          </Field>
          {error && <p className="text-ui font-medium text-danger">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button onClick={() => void save()}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ───────────── Where the app runs: set up once ───────────── */

function SetupDialog({ project, initial, close, saved }: { project: string; initial: Settings; close: () => void; saved: () => void }) {
  const [s, setS] = useState<Settings>(initial)
  const [error, setError] = useState("")
  const set = (patch: Partial<Settings>) => setS((x) => ({ ...x, ...patch }))
  const save = async () => {
    if (s.source === "link" && !/^https?:\/\//.test(s.link)) return setError("Give the link, starting with http:// or https://.")
    if (s.source === "dev" && !s.dev.trim()) return setError("Give the command that starts the dev server.")
    if (s.source === "build" && (!s.build.trim() || !s.preview.trim())) return setError("Give the build command and the command that serves the build.")
    try {
      await studiesApi.saveSettings(project, s)
      saved()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-viewport overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Where the app runs</DialogTitle>
          <DialogDescription>Asked once. Kept on this machine only (in Fettle&apos;s local state), never in git.</DialogDescription>
        </DialogHeader>
        <RadioGroup value={s.source} onValueChange={(v) => set({ source: v as Settings["source"] })}>
          {(["dev", "build", "link"] as const).map((k) => (
            <label key={k} className={cn("flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-ui", s.source === k && "border-primary bg-primary/5")}>
              <span className="mt-0.5"><RadioGroupItem value={k} /></span>
              <span>
                <b>{SOURCE_LABEL[k]}</b>
                <span className="text-muted-foreground block text-xs leading-snug">{k === "dev" ? "Its dev script, on a free port, stopped after the run" : k === "build" ? "Its build, then its preview" : "Any URL: staging, a pull request preview, live"}</span>
              </span>
            </label>
          ))}
        </RadioGroup>
        <div className="grid gap-3">
          {s.source === "dev" && (
            <Field label="Start command" hint="Run in the repo's folder. {port} is the port Fettle picks (5193 and up); it is also in $PORT.">
              <Input value={s.dev} onChange={(e) => set({ dev: e.target.value })} />
            </Field>
          )}
          {s.source === "build" && (
            <>
              <Field label="Build command">
                <Input value={s.build} onChange={(e) => set({ build: e.target.value })} />
              </Field>
              <Field label="Serve the build" hint="{port} is the port Fettle picks; it is also in $PORT.">
                <Input value={s.preview} onChange={(e) => set({ preview: e.target.value })} />
              </Field>
            </>
          )}
          {s.source !== "link" ? (
            <Field label="Environment (optional)" hint="One NAME=value per line, for the commands above.">
              <Textarea value={s.env} onChange={(e) => set({ env: e.target.value })} rows={2}placeholder="VITE_API_URL=http://localhost:8787" />
            </Field>
          ) : (
            <>
              <Field label="Link">
                <Input value={s.link} onChange={(e) => set({ link: e.target.value })} placeholder="https://my-app-git-branch.vercel.app" />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Bypass header (protected previews)">
                  <Input value={s.bypassHeader} onChange={(e) => set({ bypassHeader: e.target.value })} />
                </Field>
                <Field label="Bypass token" hint={initial.bypassToken ? "One is saved: leave it, or replace it." : undefined}>
                  <Input type="password" value={s.bypassToken} onChange={(e) => set({ bypassToken: e.target.value })} autoComplete="off" />
                </Field>
              </div>
            </>
          )}
          <fieldset className="grid gap-2 rounded-lg border p-3">
            <legend className="px-1 text-ui font-medium">Test account (optional)</legend>
            <p className="text-muted-foreground text-xs">Given to the agents for when the app asks them to sign in. Use a test account, never a real one.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Input aria-label="Test account user name" placeholder="User name or email" value={s.account.username} onChange={(e) => set({ account: { ...s.account, username: e.target.value } })} autoComplete="off" />
              <Input aria-label="Test account password" type="password" placeholder="Password" value={s.account.password} onChange={(e) => set({ account: { ...s.account, password: e.target.value } })} autoComplete="new-password" />
            </div>
          </fieldset>
          {error && <p className="text-ui font-medium text-danger">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button onClick={() => void save()}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
