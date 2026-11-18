/**
 * Onboarding's progress on every canvas, whoever started it (this page, another tab, the terminal): which project is
 * being set up, its steps and what the running one is doing. The canvas does not reload while it runs (the dev server
 * holds those reloads back, server/onboarding.ts), except once when it restarts to load the repo; when it finishes,
 * a page showing that project reloads once to show the finished setup, and the panel then says what it set up.
 */
import { useEffect, useRef, useState } from "react"
import { ChevronDown, LoaderCircle, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { storageKey } from "@/lib/storage"
import { OnboardSteps } from "./add-project"
import { parsePath, projectPath } from "./routes"

type Record = {
  id: string
  state: "running" | "done" | "failed" | "choose"
  steps: Array<{ name: string; state: "running" | "done" | "failed"; detail?: string }>
  log?: string[]
  summary?: string[]
  error?: string
  startedAt?: string
  ms?: number
}

/** Finished records the person closed (by id and start), so a reload does not bring them back. */
const SEEN = storageKey("onboarding-seen")
const seen = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN) ?? "[]")
  } catch {
    return []
  }
}
const keyOf = (r: Record) => `${r.id}@${r.startedAt ?? ""}`
/** A finished onboarding is shown for this long after it ended, unless closed. */
const RECENT_MS = 10 * 60_000

export function OnboardingPanel() {
  const [records, setRecords] = useState<Record[]>([])
  const [closed, setClosed] = useState(seen)
  /** Ids this page saw running: when one finishes, the page may reload to show it. */
  const watched = useRef(new Set<string>())

  useEffect(() => {
    let stop = false
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      const all: Record[] | null = await fetch("/__canvas/onboard")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
      if (stop) return
      // no answer: the dev server is restarting (onboarding asks it to, once); ask again
      if (all) {
        setRecords(all)
        const here = parsePath(location.pathname).project
        for (const r of all) {
          if (r.state === "running") watched.current.add(r.id)
          else if (watched.current.delete(r.id) && r.state === "done" && (!here || here === r.id)) {
            // the project in view was being set up: show the finished one (its files were held back while it ran)
            return void setTimeout(() => location.assign(projectPath(r.id, "overview")), 800)
          }
        }
      }
      timer = setTimeout(tick, all?.some((r) => r.state === "running") || !all ? 2000 : 15000)
    }
    void tick()
    return () => {
      stop = true
      clearTimeout(timer)
    }
  }, [])

  const close = (r: Record) => {
    const next = [...closed, keyOf(r)].slice(-20)
    setClosed(next)
    try {
      localStorage.setItem(SEEN, JSON.stringify(next))
    } catch {
      // private mode: it comes back on the next reload, nothing worse
    }
  }
  const shown = records.filter((r) => {
    if (closed.includes(keyOf(r))) return false
    if (r.state === "running") return true
    const ended = Date.parse(r.startedAt ?? "") + (r.ms ?? 0)
    return r.state !== "choose" && Date.now() - ended < RECENT_MS
  })
  if (!shown.length) return null
  return (
    <div className="top-canvas fixed left-1/2 z-30 flex w-md max-w-viewport -translate-x-1/2 flex-col gap-2">
      {shown.map((r) => (
        <Card key={keyOf(r)} r={r} onClose={() => close(r)} />
      ))}
    </div>
  )
}

function Card({ r, onClose }: { r: Record; onClose: () => void }) {
  const running = r.state === "running"
  const now = [...r.steps].reverse().find((s) => s.state === "running")
  return (
    <section role="status" aria-live="polite" className="bg-background rounded-xl border p-3 text-xs shadow-lg">
      <div className="flex items-start gap-2">
        {running && <LoaderCircle className="text-info mt-0.5 size-4 shrink-0 animate-spin" aria-hidden="true" />}
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">
            {running ? `Adding ${r.id}` : r.state === "done" ? `${r.id} is ready` : `Adding ${r.id} failed`}
          </h2>
          <p className="text-muted-foreground leading-snug">
            {running
              ? `${now ? `Now: ${now.name.replace(/ \(AI\)$/, "")}. ` : ""}The canvas keeps its place while this runs and reloads once when it is done.`
              : r.state === "done"
                ? r.summary?.[0] ?? "Onboarding finished."
                : r.error}
          </p>
        </div>
        {!running && (
          <span className="-m-1">
            <Button variant="quiet" size="xs" onClick={onClose} aria-label="Close">
              <X className="size-3.5" />
            </Button>
          </span>
        )}
      </div>
      <div className="mt-2">
      <Collapsible defaultOpen={running}>
        <CollapsibleTrigger>
          <span className="text-muted-foreground flex cursor-pointer items-center gap-1">
            <ChevronDown className="size-3.5" aria-hidden="true" /> {running ? "Steps" : "What it did"}
          </span>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="mt-1.5 max-h-80 space-y-2 overflow-y-auto">
          <OnboardSteps steps={r.steps} />
          {running && !!r.log?.length && <p className="text-muted-foreground truncate font-mono">{r.log[r.log.length - 1]}</p>}
          {r.state === "done" && (
            <ul className="text-muted-foreground space-y-1 leading-snug">
              {(r.summary ?? []).slice(1).map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          )}
          </div>
        </CollapsibleContent>
      </Collapsible>
      </div>
      {r.state === "done" && parsePath(location.pathname).project !== r.id && (
        <a href={projectPath(r.id, "overview")} className="bg-primary text-primary-foreground mt-2 inline-flex rounded-md px-2.5 py-1 font-medium">
          Open {r.id}
        </a>
      )}
    </section>
  )
}
