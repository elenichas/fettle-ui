/**
 * The Variants tab: a component's prop values (Button's variant: primary, dark, sulphur…) as real tiles, with the uses
 * each has in the repo. Pick two of the same prop and merge them: keep A, keep B, or pick and choose (each aspect of
 * the look from either side, with the result drawn live). A merge plays on the tiles and on the component's card,
 * and waits in Send to repo like any other change.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { GitMerge, LoaderCircle, Send, Undo2 } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { aspectClasses, combineClasses, mergeLabel, VARIANT_ASPECTS, variantMergeId, variantsOf, type Merges, type VariantAspect, type VariantInfo, type VariantMerge } from "./merges"
import { openSend } from "./outbox"
import type { VariantsState } from "@/preview/merges"

type Uses = { default: string | null; counts: Record<string, number>; unknown: Array<{ file: string; line: number; expr?: string }> }

export function VariantsTab({ project, component, merges, setMerge }: { project: Project; component: string; merges: Merges; setMerge: (id: string, m: VariantMerge | null) => void }) {
  const props = useMemo(() => variantsOf(project, component), [project, component])
  return (
    <div className="space-y-5">
      <p className="text-muted-foreground text-[12.5px] leading-snug">
        Every value {component} has, drawn as it is, with how often the app uses it. Select two of the same kind to merge them: one goes, and its uses move to the other.
      </p>
      {props.map((info) => (
        <PropVariants key={info.prop} project={project} info={info} merges={merges} setMerge={setMerge} />
      ))}
    </div>
  )
}

function PropVariants({ project, info, merges, setMerge }: { project: Project; info: VariantInfo; merges: Merges; setMerge: (id: string, m: VariantMerge | null) => void }) {
  const id = project.manifest.id
  const frame = useRef<HTMLIFrameElement>(null)
  const [h, setH] = useState(160)
  const [ready, setReady] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [uses, setUses] = useState<Uses | null>(null)
  const [mode, setMode] = useState<"choose" | "pick">("choose")
  const [picks, setPicks] = useState<Partial<Record<VariantAspect, "a" | "b">>>({})
  const [keepName, setKeepName] = useState<"a" | "b">("a")
  const [play, setPlay] = useState<{ from: string; into: string } | undefined>()
  const mine = useMemo(() => Object.values(merges).filter((m): m is VariantMerge => m.kind === "variant" && m.component === info.component && m.prop === info.prop), [merges, info])
  const gone = new Set(mine.map((m) => m.from))

  useEffect(() => {
    let live = true
    fetch(`/__canvas/variant-uses?project=${encodeURIComponent(id)}&component=${encodeURIComponent(info.component)}&prop=${encodeURIComponent(info.prop)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((u: Uses | null) => live && setUses(u), () => {})
    return () => void (live = false)
  }, [id, info])

  const [a, b] = selected
  const cls = (v?: string) => info.values.find((x) => x.value === v)?.cls ?? ""
  const kept = keepName === "a" ? a : b
  const other = keepName === "a" ? b : a
  // the look Pick and choose gives the value kept: each aspect from the side chosen (picks are by tile, A or B)
  const pickedClasses = a && b ? combineClasses(cls(kept), cls(other), Object.fromEntries(VARIANT_ASPECTS.map((x) => [x.id, (picks[x.id] ?? "a") === keepName ? "into" : "from"]))) : ""
  const state: VariantsState = useMemo(
    () => ({ selected, uses: uses ? Object.fromEntries(info.values.map((v) => [v.value, uses.counts[v.value] ?? 0])) : {}, merges, result: mode === "pick" && a && b ? { into: kept, classes: pickedClasses } : undefined, play }),
    [selected, uses, merges, mode, a, b, kept, pickedClasses, play, info],
  )
  // the tiles live in a frame (they need the app's styles): it hears what to show, and says what was clicked
  const send = useCallback(() => frame.current?.contentWindow?.postMessage({ type: "variants", ...state }, location.origin), [state])
  useEffect(() => void (ready && send()), [ready, send])
  useEffect(() => {
    const on = (e: MessageEvent<{ __preview?: boolean; type?: string; h?: number; value?: string }>) => {
      if (e.source !== frame.current?.contentWindow || !e.data?.__preview) return
      if (e.data.type === "size" && e.data.h) setH(e.data.h)
      if (e.data.type === "painted" || e.data.type === "size") setReady(true)
      if (e.data.type === "variant-click" && e.data.value) {
        const v = e.data.value
        setPlay(undefined)
        setSelected((s) => (s.includes(v) ? s.filter((x) => x !== v) : [...s, v].slice(-2)))
        setMode("choose")
        setPicks({})
        setKeepName("a")
      }
    }
    addEventListener("message", on)
    return () => removeEventListener("message", on)
  }, [])

  const merge = (from: string, into: string, how: "use" | "pick") => {
    const m: VariantMerge = {
      kind: "variant",
      component: info.component,
      file: info.file,
      prop: info.prop,
      from,
      into,
      mode: how,
      ...(uses?.default ? { defaultValue: uses.default } : {}),
      ...(how === "pick" ? { picks: Object.fromEntries(VARIANT_ASPECTS.map((x) => [x.id, (picks[x.id] ?? "a") === keepName ? "into" : "from"])), classes: pickedClasses } : {}),
      at: new Date().toISOString(),
    }
    setMerge(variantMergeId(m), m)
    setPlay({ from, into })
    setSelected([])
    setMode("choose")
  }
  const n = (v?: string) => (v && uses ? (uses.counts[v] ?? 0) : null)
  const diff = a && b ? VARIANT_ASPECTS.map((x) => ({ ...x, a: aspectClasses(cls(a))[x.id], b: aspectClasses(cls(b))[x.id] })).filter((x) => x.a || x.b) : []
  const theme = project.manifest.themes[0]?.id ?? ""

  return (
    <section>
      <h3 className="mb-1.5 flex items-baseline gap-2 text-[13px] font-semibold">
        <span className="font-mono">{info.prop}</span>
        <span className="text-muted-foreground font-normal">{info.values.length - gone.size} values{gone.size ? ` (${gone.size} merged)` : ""}</span>
      </h3>
      <div className="overflow-hidden rounded-lg border">
        <iframe ref={frame} title={`${info.component} ${info.prop} values`} src={`/preview.html?p=${id}&id=${encodeURIComponent(`variants~${info.component}~${info.prop}`)}&theme=${theme}`} style={{ height: h }} className="block w-full border-0" onLoad={() => setTimeout(() => setReady(true), 300)} />
      </div>
      {!selected.length && <p className="text-muted-foreground mt-1.5 text-[12px]">Click two values to merge them.</p>}
      {selected.length === 1 && <p className="text-muted-foreground mt-1.5 text-[12px]">Now click the value to merge “{a}” with.</p>}
      {a && b && (
        <div className="mt-2.5 space-y-2.5 rounded-lg border border-sky-200 bg-sky-50/50 p-2.5 text-[12.5px]">
          <p>
            <b>A</b> {a} <span className="text-muted-foreground">({n(a) ?? "…"} uses)</span> and <b>B</b> {b} <span className="text-muted-foreground">({n(b) ?? "…"} uses)</span>
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            <Choice on={false} onClick={() => merge(b, a, "use")} title={`Keep A (${a}) as it is`} sub={`${b} goes; its ${n(b) ?? ""} uses become ${a}`} />
            <Choice on={false} onClick={() => merge(a, b, "use")} title={`Keep B (${b}) as it is`} sub={`${a} goes; its ${n(a) ?? ""} uses become ${b}`} />
            <Choice on={mode === "pick"} onClick={() => setMode(mode === "pick" ? "choose" : "pick")} title="Pick and choose" sub="each part of the look from A or B" />
          </div>
          {mode === "pick" && (
            <div className="space-y-2">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-muted-foreground text-left">
                    <th className="py-1 font-medium">Take</th>
                    <th className="py-1 font-medium">from A · {a}</th>
                    <th className="py-1 font-medium">from B · {b}</th>
                  </tr>
                </thead>
                <tbody>
                  {diff.map((x) => (
                    <tr key={x.id} className="border-t">
                      <td className="py-1.5 pr-2 font-medium">{x.label}</td>
                      {(["a", "b"] as const).map((side) => (
                        <td key={side} className="py-1.5 pr-1">
                          <label className={cn("flex cursor-pointer items-start gap-1.5 rounded-md border px-1.5 py-1", (picks[x.id] ?? "a") === side ? "border-sky-500 bg-white" : "border-transparent")}>
                            <input type="radio" name={`${info.prop}-${x.id}`} checked={(picks[x.id] ?? "a") === side} onChange={() => setPicks((p) => ({ ...p, [x.id]: side }))} className="mt-0.5 accent-sky-600" />
                            <code className="font-mono text-[11px] break-all">{x[side] || "none"}</code>
                          </label>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground">Name it</span>
                {(["a", "b"] as const).map((side) => (
                  <label key={side} className="flex items-center gap-1">
                    <input type="radio" name={`${info.prop}-name`} checked={keepName === side} onChange={() => setKeepName(side)} className="accent-sky-600" />
                    <span className="font-mono">{side === "a" ? a : b}</span>
                  </label>
                ))}
                <span className="text-muted-foreground">· the tile “{kept}” above shows the result</span>
              </div>
              <button onClick={() => merge(other, kept, "pick")} className="bg-primary text-primary-foreground flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-medium">
                <GitMerge className="size-3.5" /> Merge into “{kept}” with this look
              </button>
            </div>
          )}
        </div>
      )}
      {!!uses?.unknown.length && <p className="text-muted-foreground mt-1.5 text-[11.5px]">{uses.unknown.length} use{uses.unknown.length === 1 ? " computes" : "s compute"} the {info.prop} (the code does not say which value): a merge that touches {uses.unknown.length === 1 ? "it" : "them"} is finished by Claude when sent.</p>}
      {!!mine.length && (
        <ul className="mt-2.5 divide-y rounded-lg border">
          {mine.map((m) => (
            <li key={m.from} className="flex items-center gap-2 px-2.5 py-2 text-[12.5px]">
              <span className="rounded-full border border-violet-300 bg-violet-50 px-2 py-0.5 text-[12px] font-semibold text-violet-700">{mergeLabel(m)}</span>
              <span className="text-muted-foreground min-w-0 flex-1 truncate">
                {m.mode === "pick" ? "a look made of both" : `as “${m.into}” is`} · {n(m.from) ?? "…"} use{n(m.from) === 1 ? "" : "s"} move
              </span>
              <button onClick={() => setMerge(variantMergeId(m), null)} className="text-muted-foreground hover:bg-accent hover:text-foreground flex h-7 items-center gap-1 rounded-md px-1.5 text-[12px]" title="Undo this merge">
                <Undo2 className="size-3.5" /> Undo
              </button>
            </li>
          ))}
          <li className="px-2.5 py-2">
            <button onClick={openSend} className="flex items-center gap-1.5 text-[12px] font-medium underline underline-offset-2">
              <Send className="size-3.5" /> Waiting in Send to repo
            </button>
          </li>
        </ul>
      )}
      {!uses && <p className="text-muted-foreground mt-1.5 flex items-center gap-1 text-[11.5px]"><LoaderCircle className="size-3 animate-spin" /> Counting uses in the repo…</p>}
    </section>
  )
}

function Choice({ on, onClick, title, sub }: { on: boolean; onClick: () => void; title: string; sub: string }) {
  return (
    <button onClick={onClick} className={cn("flex flex-col items-start gap-0.5 rounded-md border p-2 text-left transition-colors", on ? "border-foreground bg-foreground text-background" : "bg-background hover:bg-accent")}>
      <span className="text-[12.5px] font-semibold">{title}</span>
      <span className={cn("text-[11.5px] leading-snug", on ? "opacity-80" : "text-muted-foreground")}>{sub}</span>
    </button>
  )
}
