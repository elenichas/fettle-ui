/**
 * Record a flow: the live screen, to click through. Each press is a step (named the way a flow's drive finds it),
 * with a plain title from the screen it led to. Save writes it into src/projects/<id>/flows.ts through the server. No
 * AI: it closes the gaps the traced flows leave.
 */
import { useEffect, useRef, useState } from "react"
import { Circle, Loader2, RotateCcw } from "lucide-react"
import type { Project } from "@/projects"
import type { Flow } from "../flows/flows"
import type { MapNode } from "../map/map"
import { slug } from "../map/map"
import type { ProjectTheme } from "../../model/types"
import type { FromRecord } from "@/preview/play"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

type Step = { name: string; heading?: string }

/** The recorded presses as a flow: the screen it started on, then one screen per press. */
export function recordedFlow(start: MapNode, steps: Step[], title: string, taken: string[]): Flow {
  const base = slug(title || `from ${start.title}`).slice(0, 40)
  let id = `recorded-${base}`
  for (let n = 2; taken.includes(id); n++) id = `recorded-${base}-${n}`
  const seen = new Set<string>()
  const sid = (t: string) => {
    let s = slug(t).slice(0, 30) || "step"
    for (let n = 2; seen.has(s); n++) s = `${slug(t).slice(0, 30)}-${n}`
    seen.add(s)
    return s
  }
  return {
    id,
    title: title || `Recorded from ${start.title}`,
    goal: `Recorded on the canvas: ${steps.map((s) => s.name).join(", then ")}`,
    screens: [
      { id: sid(start.title), title: start.title, base: start.base, drive: start.drive, ...(start.component ? { component: start.component } : {}) },
      ...steps.map((s, i) => {
        // a plain default title, from the screen it led to; no AI writes it
        const t = s.heading && s.heading !== steps[i - 1]?.heading && s.heading !== (i ? undefined : start.title) ? s.heading : `After “${s.name}”`
        return { id: sid(t), title: t, base: start.base, drive: [...start.drive, ...steps.slice(0, i + 1).map((x) => x.name)], action: `Press ${s.name}` }
      }),
    ],
  }
}

export function Recorder({ project, node, theme, fixes, onClose, onSaved }: { project: Project; node: MapNode; theme: ProjectTheme; fixes: string; onClose: () => void; onSaved: (flow: string) => void }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [steps, setSteps] = useState<Step[]>([])
  /** Starting again loads the app afresh (the presses so far cannot be taken back in it). */
  const [take, setTake] = useState(0)
  const [title, setTitle] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [src] = useState(() => `/preview.html?p=${project.manifest.id}&id=${encodeURIComponent(node.base)}&theme=${theme.id}&fixed=1&record=1&drive=${encodeURIComponent(JSON.stringify(node.drive))}${fixes ? `&fixes=${fixes}` : ""}`)
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || e.data?.type !== "record-press") return
      const d = e.data as FromRecord
      setSteps((s) => [...s, { name: d.name, heading: d.heading }])
    }
    window.addEventListener("message", on)
    return () => window.removeEventListener("message", on)
  }, [])
  const save = async () => {
    setSaving(true)
    setError(null)
    const flow = recordedFlow(node, steps, title.trim(), project.flows.map((f) => f.id))
    try {
      const r = await fetch("/__canvas/record-flow", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: project.manifest.id, flow }) })
      const d = (await r.json()) as { ok?: boolean; error?: string }
      if (!d.ok) throw new Error(d.error ?? "Not saved.")
      onSaved(flow.id)
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Circle className="text-danger size-3 fill-current" /> Record a flow from {node.title}
          </DialogTitle>
          <DialogDescription>Click through the app as a user would. Each press is a step. Save it as a flow, and it plays and is checked like the others. No AI.</DialogDescription>
        </DialogHeader>
        <div className="flex gap-4 max-md:flex-col">
          <div className="bg-muted/40 shrink-0 overflow-hidden rounded-lg border" style={{ width: 390, height: 600 }}>
            <iframe key={take} ref={ref} src={src} title={`Recording from ${node.title}`} className="block size-full border-0" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <label className="text-sm">
              <span className="text-muted-foreground mb-1 block text-xs">Name of the flow</span>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`Recorded from ${node.title}`} />
            </label>
            <div className="min-h-0 flex-1">
              <p className="text-muted-foreground mb-1 text-xs">Steps</p>
              <ol className="space-y-1 text-ui">
                <li className="text-muted-foreground">1. Starts on {node.title}</li>
                {steps.map((s, i) => (
                  <li key={i}>
                    {i + 2}. Press <span className="font-medium">“{s.name}”</span>
                    {s.heading && <span className="text-muted-foreground"> → {s.heading}</span>}
                  </li>
                ))}
              </ol>
              {!steps.length && <p className="text-muted-foreground mt-2 text-xs">Nothing pressed yet.</p>}
            </div>
            {error && <p className="text-danger text-xs">{error}</p>}
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => (setSteps([]), setTake((t) => t + 1))} disabled={!steps.length}>
            <RotateCcw /> Start again
          </Button>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={!steps.length || saving}>
            {saving && <Loader2 className="animate-spin" />} Save as a flow
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
