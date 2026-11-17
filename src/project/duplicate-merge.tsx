/**
 * Merging two duplicate components (two the scan found with the same props): both drawn side by side with the same
 * sample content, then keep A, keep B, or pick and choose aspect by aspect (colours, typography, spacing, shape),
 * measured on both, with the result drawn live. The merge plays (the one that goes slides into the one kept), and
 * waits in Send to repo; Claude makes it in the code when it is sent.
 */
import { useEffect, useMemo, useRef, useState } from "react"
import { animate, motion } from "motion/react"
import { GitMerge, Send, Undo2, X } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { COMPONENT_ASPECTS, componentMergeId, mergeLabel, sampleProps, type ComponentAspect, type ComponentMerge, type DuplicatePair, type DuplicateSide, type Merges } from "./merges"
import { openSend } from "./outbox"
import { Button } from "@/components/ui/button"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

export const OPEN_MERGE = "canvas:open-merge"
/** Opens the merge view for a pair of duplicates (by its id) from anywhere. */
export const openMerge = (pair: string) => window.dispatchEvent(new CustomEvent(OPEN_MERGE, { detail: { pair } }))

type Styles = Array<{ path: string; styles: Record<string, string> }>
const ALL_PROPS = COMPONENT_ASPECTS.flatMap((a) => a.props)

/** Where two renders differ in one aspect: each element (by path) and property, with both values. */
function differences(a: Styles, b: Styles, aspect: ComponentAspect) {
  const props = COMPONENT_ASPECTS.find((x) => x.id === aspect)!.props
  const bOf = new Map(b.map((e) => [e.path, e.styles]))
  const out: Array<{ path: string; prop: string; a: string; b: string }> = []
  for (const e of a) {
    const other = bOf.get(e.path)
    if (!other) continue
    for (const p of props) if (e.styles[p] !== other[p]) out.push({ path: e.path, prop: p, a: e.styles[p], b: other[p] })
  }
  return out
}

export function DuplicateMerge({ project, pair, merges, setMerge, onClose }: { project: Project; pair: DuplicatePair; merges: Merges; setMerge: (id: string, m: ComponentMerge | null) => void; onClose: () => void }) {
  const existing = merges[pair.id] as ComponentMerge | undefined
  const sides = { a: pair.a, b: pair.b }
  const props = useMemo(() => sampleProps(pair.props), [pair.props])
  const [styles, setStyles] = useState<{ a?: Styles; b?: Styles }>({})
  const [mode, setMode] = useState<"choose" | "pick">("choose")
  const [picks, setPicks] = useState<Partial<Record<ComponentAspect, "a" | "b">>>({})
  const [keep, setKeep] = useState<"a" | "b">("a")
  const [done, setDone] = useState(false)
  const frames = { a: useRef<HTMLIFrameElement>(null), b: useRef<HTMLIFrameElement>(null), result: useRef<HTMLIFrameElement>(null) }
  const cards = { a: useRef<HTMLDivElement>(null), b: useRef<HTMLDivElement>(null) }
  const [heights, setHeights] = useState<Record<string, number>>({})
  const theme = project.manifest.themes[0]?.id ?? ""
  const src = (s: DuplicateSide) => `/preview.html?p=${project.manifest.id}&id=${encodeURIComponent(`auto~${s.file}~${s.name}`)}&theme=${theme}&props=${encodeURIComponent(JSON.stringify(props))}`
  const usage = (s: DuplicateSide) => ((project.scan as unknown as { usage?: Array<{ name: string; file: string }> }).usage ?? []).filter((u) => u.name === s.name && u.file === s.file).length

  // each frame says its height and, once asked, what every element measures
  useEffect(() => {
    const on = (e: MessageEvent<{ __preview?: boolean; type?: string; h?: number; elements?: Styles }>) => {
      if (!e.data?.__preview) return
      const which = (Object.keys(frames) as Array<keyof typeof frames>).find((k) => frames[k].current?.contentWindow === e.source)
      if (!which) return
      if (e.data.type === "size" && e.data.h) setHeights((h) => ({ ...h, [which]: e.data.h! }))
      if (e.data.type === "painted" && which !== "result") frames[which].current?.contentWindow?.postMessage({ type: "styles-request", props: ALL_PROPS }, location.origin)
      if (e.data.type === "styles" && e.data.elements && which !== "result") setStyles((s) => ({ ...s, [which]: e.data.elements }))
    }
    addEventListener("message", on)
    return () => removeEventListener("message", on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const kept = keep
  const other = keep === "a" ? "b" : "a"
  const diffs = useMemo(() => Object.fromEntries(COMPONENT_ASPECTS.map((x) => [x.id, styles.a && styles.b ? differences(styles.a, styles.b, x.id) : []])) as Record<ComponentAspect, ReturnType<typeof differences>>, [styles])
  // the result: the kept one, with each aspect picked from the other side given that side's values, element for element
  const rules = useMemo(() => {
    const from = styles[other]
    if (!from || mode !== "pick") return []
    const taken = COMPONENT_ASPECTS.filter((x) => (picks[x.id] ?? "a") === other)
    return from.map((e) => ({ path: e.path, styles: Object.fromEntries(taken.flatMap((x) => x.props.map((p) => [p, e.styles[p]]))) })).filter((r) => Object.keys(r.styles).length)
  }, [styles, other, picks, mode])
  useEffect(() => void frames.result.current?.contentWindow?.postMessage({ type: "style-overrides", rules }, location.origin), [rules, heights.result])

  const merge = (how: "use" | "pick", k: "a" | "b") => {
    const drop = k === "a" ? "b" : "a"
    const taken = COMPONENT_ASPECTS.filter((x) => (picks[x.id] ?? "a") === drop)
    const m: ComponentMerge = {
      kind: "component",
      keep: sides[k],
      drop: sides[drop],
      props: pair.props,
      mode: how,
      ...(how === "pick"
        ? {
            picks: Object.fromEntries(COMPONENT_ASPECTS.map((x) => [x.id, (picks[x.id] ?? "a") === k ? "keep" : "drop"])),
            values: Object.fromEntries(taken.map((x) => [x.id, Object.fromEntries(diffs[x.id].slice(0, 12).map((d) => [`${d.prop} (element ${d.path})`, drop === "a" ? d.a : d.b]))])),
          }
        : {}),
      at: new Date().toISOString(),
    }
    // the one that goes slides into the one kept and folds away; the kept one takes it in
    const from = cards[drop].current
    const into = cards[k].current
    if (from && into) {
      const a = from.getBoundingClientRect()
      const b = into.getBoundingClientRect()
      void animate(from, { x: [0, b.left - a.left], y: [0, b.top - a.top], scale: [1, 0.5], opacity: [1, 0] }, { duration: 0.8, ease: "easeInOut" })
      void animate(into, { scale: [1, 1, 1.06, 1] }, { duration: 1.1, times: [0, 0.6, 0.8, 1] })
    }
    setTimeout(() => {
      setMerge(componentMergeId(pair.a, pair.b), m)
      setDone(true)
      // the one that went stays in view, as a ghost of what was merged
      if (from) void animate(from, { x: 0, y: 0, scale: 1, opacity: 1 }, { duration: 0.01 })
    }, 900)
  }

  const label = (s: DuplicateSide) => `${s.name} · ${s.file.split("/").pop()}:${s.line}`
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-foreground/30 p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.section initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} role="dialog" aria-label="Merge duplicate components" className="bg-background flex max-h-[92vh] w-[min(980px,100%)] flex-col overflow-hidden rounded-2xl border shadow-2xl">
        <header className="flex items-start gap-3 border-b px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-2 text-md font-semibold">
              <GitMerge className="size-4" /> Merge duplicates: {pair.a.name} and {pair.b.name}
            </h2>
            <p className="text-muted-foreground mt-0.5 text-xs">The scan found they take the same props{pair.props ? <> (<code className="font-mono text-xs">{pair.props}</code>)</> : ""}. Both are drawn with the same sample content.</p>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close" className="text-muted-foreground">
            <X className="size-4" />
          </Button>
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-2 gap-4">
            {(["a", "b"] as const).map((k) => {
              const gone = existing && ((existing.drop.name === sides[k].name && existing.drop.file === sides[k].file) as boolean)
              return (
                <div key={k} ref={cards[k]} className={cn("rounded-xl border p-3", gone && "opacity-40 grayscale", existing && !gone && "border-primary/40 ring-2 ring-primary/25")}>
                  <p className="mb-2 flex items-center gap-2 text-xs">
                    <span className="bg-foreground text-background rounded-full px-1.5 text-2xs font-semibold">{k.toUpperCase()}</span>
                    <span className="truncate font-medium">{label(sides[k])}</span>
                    <span className="text-muted-foreground ml-auto shrink-0">used {usage(sides[k])}×</span>
                  </p>
                  <iframe ref={frames[k]} title={sides[k].name} src={src(sides[k])} style={{ height: heights[k] ?? 120 }} className="block w-full rounded-lg border-0 bg-card" />
                  {gone && <p className="mt-2 text-xs font-medium text-primary">Merged into {existing!.keep.name}</p>}
                  {existing && !gone && <p className="mt-2 text-xs font-medium text-primary">{existing.keep.name} ← {existing.drop.name}</p>}
                </div>
              )
            })}
          </div>

          {existing || done ? (
            <div className="rounded-xl border border-primary/25 bg-primary/5 p-3 text-ui">
              <p className="font-medium">
                <span className="mr-2 rounded-full border border-primary/40 bg-card px-2 py-0.5 text-xs font-semibold text-primary">{existing ? mergeLabel(existing) : "…"}</span>
                Merged on the canvas{existing?.mode === "pick" ? `, ${existing.keep.name} taking ${COMPONENT_ASPECTS.filter((a) => existing.picks?.[a.id] === "drop").map((a) => a.label.toLowerCase()).join(", ") || "nothing"} from ${existing.drop.name}` : ""}.
              </p>
              <p className="text-muted-foreground mt-1 text-xs">It waits in Send to repo. When sent, Claude replaces every use of {existing?.drop.name} with {existing?.keep.name} and removes {existing?.drop.name} (this uses AI).</p>
              <div className="mt-2 flex gap-2">
                <Button variant="outline" size="sm" onClick={openSend} className="gap-1.5 px-2.5 text-xs">
                  <Send className="size-3.5" /> Open Send to repo
                </Button>
                <Button variant="outline" size="sm" onClick={() => (setMerge(pair.id, null), setDone(false))} className="gap-1.5 px-2.5 text-xs">
                  <Undo2 className="size-3.5" /> Undo the merge
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2">
                <Option onClick={() => merge("use", "a")} title={`Keep A: ${pair.a.name}`} sub={`${pair.b.name} goes; its uses use ${pair.a.name} as it is`} />
                <Option onClick={() => merge("use", "b")} title={`Keep B: ${pair.b.name}`} sub={`${pair.a.name} goes; its uses use ${pair.b.name} as it is`} />
                <Option on={mode === "pick"} onClick={() => setMode(mode === "pick" ? "choose" : "pick")} title="Pick and choose" sub="each aspect from A or B, into one" />
              </div>
              {mode === "pick" && (
                <div className="grid grid-cols-[1fr_300px] gap-4">
                  <div className="space-y-1.5">
                    {!styles.a || !styles.b ? (
                      <p className="text-muted-foreground text-xs">Measuring both…</p>
                    ) : (
                      COMPONENT_ASPECTS.map((x) => {
                        const d = diffs[x.id]
                        const side = picks[x.id] ?? "a"
                        return (
                          <div key={x.id} className="rounded-lg border p-2.5 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="w-24 font-medium">{x.label}</span>
                              {d.length ? (
                                (["a", "b"] as const).map((k) => (
                                  <Button variant="outline" size="xs" key={k} onClick={() => setPicks((p) => ({ ...p, [x.id]: k }))} className={cn("text-xs", side === k ? "border-info bg-info/5 text-info" : "hover:bg-accent")}>
                                    from {k.toUpperCase()} · {sides[k].name}
                                  </Button>
                                ))
                              ) : (
                                <span className="text-muted-foreground">the same in both</span>
                              )}
                            </div>
                            {!!d.length && (
                              <ul className="text-muted-foreground mt-1.5 space-y-0.5 font-mono text-2xs">
                                {d.slice(0, 3).map((v) => (
                                  <li key={v.path + v.prop} className="truncate">
                                    {v.prop}: <span className={side === "a" ? "text-foreground font-semibold" : ""}>{v.a}</span> / <span className={side === "b" ? "text-foreground font-semibold" : ""}>{v.b}</span>
                                  </li>
                                ))}
                                {d.length > 3 && <li>+{d.length - 3} more</li>}
                              </ul>
                            )}
                          </div>
                        )
                      })
                    )}
                    <div className="flex items-center gap-2 pt-1 text-xs">
                      <span className="text-muted-foreground">Keep the name and file of</span>
                      <RadioGroup value={keep} onValueChange={(v) => setKeep(v as typeof keep)} aria-label="Keep the name and file of" className="flex items-center gap-3">
                        {(["a", "b"] as const).map((k) => (
                          <label key={k} className="flex cursor-pointer items-center gap-1.5">
                            <RadioGroupItem value={k} />
                            {sides[k].name}
                          </label>
                        ))}
                      </RadioGroup>
                    </div>
                  </div>
                  <div>
                    <p className="mb-1.5 text-xs font-medium">Result: {sides[kept].name}</p>
                    <iframe ref={frames.result} title="Result" src={src(sides[kept])} style={{ height: heights.result ?? 120 }} className="block w-full rounded-lg border bg-card" />
                    <Button onClick={() => merge("pick", kept)} disabled={!styles.a || !styles.b} className="mt-2 w-full gap-1.5 text-ui">
                      <GitMerge className="size-3.5" /> Merge into {sides[kept].name}
                    </Button>
                  </div>
                </div>
              )}
              <p className="text-muted-foreground text-xs">Nothing changes in the repo now: the merge waits in Send to repo, where Claude makes it in the code when you send (it moves imports and removes a component).</p>
            </>
          )}
        </div>
      </motion.section>
    </div>
  )
}

function Option({ on, onClick, title, sub }: { on?: boolean; onClick: () => void; title: string; sub: string }) {
  return (
    <button onClick={onClick} className={cn("flex flex-col items-start gap-0.5 rounded-lg border p-2.5 text-left transition-colors", on ? "border-primary bg-primary/10 text-primary" : "hover:bg-accent")}>
      <span className="text-ui font-semibold">{title}</span>
      <span className={cn("text-xs leading-snug", on ? "opacity-80" : "text-muted-foreground")}>{sub}</span>
    </button>
  )
}
