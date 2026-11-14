/**
 * Reviewing what onboarding set up: which components and flows to keep, and what to call them. Onboarding's choices
 * are checked (they render, the flows can be driven) but not judged; this is where a person judges them.
 * Saved in the project's setup.json; nothing in the repo changes.
 */
import { useEffect, useRef, useState } from "react"
import { Check, ClipboardCheck, LoaderCircle } from "lucide-react"
import { cn } from "@/lib/utils"
import type { Project, SetupReview } from "@/projects"

export function SetupMenu({ project }: { project: Project }) {
  const setup = project.setup
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
  }, [open])
  if (!setup?.all) return null
  const todo = !setup.review?.reviewed
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="hover:bg-accent flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium" title="What onboarding set up: keep, leave out or rename">
        <ClipboardCheck className="size-4" /> Setup
        {todo && <span className="rounded bg-amber-500/20 px-1 text-[11px] font-semibold text-amber-800">review</span>}
      </button>
      {open && <SetupPanel project={project} onDone={() => setOpen(false)} />}
    </div>
  )
}

function SetupPanel({ project, onDone }: { project: Project; onDone: () => void }) {
  const setup = project.setup!
  const all = setup.all!
  const [r, setR] = useState<SetupReview>(() => ({ hidden: [], labels: {}, hiddenFlows: [], flowTitles: {}, ...setup.review }))
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const toggle = (key: "hidden" | "hiddenFlows", id: string) => setR((x) => ({ ...x, [key]: x[key]?.includes(id) ? x[key]!.filter((i) => i !== id) : [...(x[key] ?? []), id] }))
  const name = (key: "labels" | "flowTitles", id: string, v: string, original: string) => setR((x) => ({ ...x, [key]: { ...x[key], [id]: v === original ? "" : v } }))
  const save = async (done: boolean) => {
    setSaving(true)
    setErr(null)
    const clean = (m?: Record<string, string>) => Object.fromEntries(Object.entries(m ?? {}).filter(([, v]) => v.trim()))
    const res = await fetch("/__canvas/setup-review", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: project.manifest.id, review: { ...r, labels: clean(r.labels), flowTitles: clean(r.flowTitles), reviewed: done || r.reviewed } }) })
    setSaving(false)
    if (!res.ok) return setErr((await res.json()).error ?? "Could not save")
    if (done) onDone()
  }
  const shown = all.sections.reduce((n, s) => n + s.entries.filter((e) => !r.hidden?.includes(e.id)).length, 0)
  const total = all.sections.reduce((n, s) => n + s.entries.length, 0)
  return (
    <div className="bg-popover text-popover-foreground absolute top-full right-0 z-20 mt-2 flex max-h-[78vh] w-[min(32rem,calc(100vw-24px))] whitespace-normal flex-col rounded-xl border shadow-lg">
      <div className="border-b p-3">
        <h2 className="text-sm font-semibold">Review the setup</h2>
        <p className="text-muted-foreground mt-1 text-xs leading-snug">
          Onboarding chose these components and flows, and checked that each one renders or can be reached. Whether they are the right ones is your call: leave out what does not belong on the canvas, and give things the names your team uses.
        </p>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto p-3">
        {!!setup.notes?.length && (
          <details className="text-xs">
            <summary className="cursor-pointer font-medium">What onboarding decided ({setup.notes.length})</summary>
            <ul className="text-muted-foreground mt-1.5 list-disc space-y-1 pl-4 leading-snug">
              {setup.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          </details>
        )}
        <section>
          <h3 className="mb-1.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">Components · {shown} of {total} kept</h3>
          {all.sections.map((s) => (
            <div key={`${s.page}/${s.title}`} className="mb-3">
              <p className="text-muted-foreground mb-1 text-[11.5px]">
                {s.page} › {s.title}
              </p>
              <ul className="space-y-1">
                {s.entries.map((e) => {
                  const off = r.hidden?.includes(e.id)
                  return (
                    <li key={e.id} className={cn("flex items-center gap-2 rounded-md px-1.5 py-1", off && "opacity-50")}>
                      <input type="checkbox" checked={!off} onChange={() => toggle("hidden", e.id)} aria-label={`Keep ${e.title}`} className="accent-zinc-900" />
                      <input value={r.labels?.[e.id] || e.title} onChange={(ev) => name("labels", e.id, ev.target.value, e.title)} aria-label={`Name of ${e.title}`} className="hover:border-border focus:border-border min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-[13px]" />
                      {setup.failed?.[e.id] && <span className="shrink-0 rounded bg-red-500/10 px-1 text-[10.5px] font-semibold text-red-700" title={setup.failed[e.id]}>does not render</span>}
                      {e.where && <span className="text-muted-foreground max-w-[10rem] min-w-0 truncate font-mono text-[11px]" title={e.where}>{e.where}</span>}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </section>
        {!!all.flows.length && (
          <section>
            <h3 className="mb-1.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">User flows · {all.flows.filter((f) => !r.hiddenFlows?.includes(f.id)).length} of {all.flows.length} kept</h3>
            <ul className="space-y-1">
              {all.flows.map((f) => {
                const off = r.hiddenFlows?.includes(f.id)
                return (
                  <li key={f.id} className={cn("flex items-center gap-2 rounded-md px-1.5 py-1", off && "opacity-50")}>
                    <input type="checkbox" checked={!off} onChange={() => toggle("hiddenFlows", f.id)} aria-label={`Keep ${f.title}`} className="accent-zinc-900" />
                    <input value={r.flowTitles?.[f.id] || f.title} onChange={(ev) => name("flowTitles", f.id, ev.target.value, f.title)} aria-label={`Name of ${f.title}`} className="hover:border-border focus:border-border min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-[13px]" />
                    <span className="text-muted-foreground shrink-0 text-[11px]">{f.screens} screens</span>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t p-3">
        {err && <span className="w-full text-xs text-red-700">{err}</span>}
        <span className="text-muted-foreground mr-auto min-w-0 basis-48 text-[12px]">Saved in the project, for everyone. The repo is not changed.</span>
        <button onClick={() => void save(false)} disabled={saving} className="hover:bg-accent rounded-md border px-2.5 py-1 text-xs font-medium">Save</button>
        <button onClick={() => void save(true)} disabled={saving} className="bg-foreground text-background flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium">
          {saving ? <LoaderCircle className="size-3.5 animate-spin" /> : <Check className="size-3.5" />} Save, setup reviewed
        </button>
      </div>
    </div>
  )
}
