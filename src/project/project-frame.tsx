import { lastHeight, rememberHeight, takeFrameSlot } from "./frame-queue"
import { useEffect, useRef, useState } from "react"
import { AnimatePresence } from "motion/react"
import { SparkleCloud } from "./sparkle-cloud"
import { VERDICT, judgeResponsive, type ResponsiveResult } from "./responsive"
import type { LayoutMetrics, LiveFinding } from "./types"
import { CircleCheck, CircleX, EyeOff, Info, Lightbulb, TriangleAlert } from "lucide-react"
import { draftKey, type Project } from "@/projects"
import { cn } from "@/lib/utils"
import { PENDING, STATUS, openFindings, type Status } from "./review-model"
import { KINDS, countKinds, kindLabel, kindOf, KIND_ORDER } from "./finding-kinds"
import type { ManualEdit, Picked } from "./manual"
import type { Plan } from "./consolidate"

/** Canvas selection colour, independent of the previewed theme (same as the main canvas). */
export const SELECT = "#0d99ff"
const labelScale = (zoom: number) => Math.min(1 / zoom, 2)
import { DECISIONS, type Decision, type Entry, type FromPreview, type Level, type ProjectTheme, type Viewport } from "./types"

/** A live scan result. `at` is when the canvas received it, so a re-check can ignore results from before a new draft. */
/** `viewports`: the widths this result covers (a width with no findings passed there). */
export type A11yResult = { issues: number; warnings: number; at?: number; findings: Array<LiveFinding & { viewport?: string }>; viewports?: string[] }

export const CONFIDENCE = {
  rendered: { label: "Rendered", className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  assumed: { label: "With assumptions", className: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  "not-rendered": { label: "Not rendered", className: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-400" },
} as const

export const LEVEL_ICON: Record<Level, { icon: typeof Info; className: string }> = {
  issue: { icon: CircleX, className: "text-red-600" },
  warn: { icon: TriangleAlert, className: "text-amber-600" },
  info: { icon: Info, className: "text-sky-600" },
}

export const DECISION_STYLE: Record<Decision, string> = {
  flag: "bg-zinc-800 text-white",
  "apply-fix": "bg-fuchsia-600 text-white",
  approved: "bg-emerald-600 text-white",
  variant: "bg-sky-600 text-white",
  merge: "bg-violet-600 text-white",
  deprecate: "bg-red-600 text-white",
  "needs-design": "bg-amber-500 text-white",
}

type Props = {
  project: Project
  entry: Entry
  widths: Viewport[]
  theme: ProjectTheme
  zoom: number
  selected: boolean
  showA11y: boolean
  decision?: Decision | null
  /** e.g. "Merge into Chip": shown instead of the bare decision when there is one */
  decisionNote?: string
  onSelect: (e: React.PointerEvent) => void
  /** Decisions shown on the canvas above the frame (approve, remove, compare). */
  actions?: React.ReactNode
  onFocus: () => void
  /** Whether there is a fix (a draft or manual edits, or you are about to make some): it replaces the original. */
  hasDraft: boolean
  /** Show the original instead of the fix, for comparing. */
  showOriginal?: boolean
  /** A fix is running: the sparkly cloud covers the component until the new version has rendered. */
  fixing?: "autofix" | "ai" | null
  status: Status
  manual?: ManualEdit[]
  inspect?: boolean
  onPicked?: (p: Picked) => void
  /** For a group of hand-written buttons: the reviewer's plan, shown as the "after" column. */
  plan?: Plan
  /** Draft keys of fixes approved on the canvas: screens of the real app render with them swapped in. */
  fixes?: string[]
  onA11y: (id: string, r: FrameA11y) => void
  /** A fix for it is merged in main: the review's notes describe code that no longer exists. */
  reviewClosed?: string
  /** The responsiveness verdict, when the component is shown at two or more widths. */
  onResponsive?: (id: string, r: ResponsiveResult | null) => void
}

/** Accessibility results for a frame: the current version, and the draft fix when there is one. */
export type FrameA11y = { current?: A11yResult; draft?: A11yResult; /** Shown in place, but on no mapped screen at this width: nothing was checked. */ unseen?: boolean }

const merge = (rs: Record<string, A11yResult>): A11yResult | undefined => {
  const list = Object.entries(rs)
  if (!list.length) return undefined
  return {
    at: Math.min(...list.map(([, r]) => r.at ?? 0)),
    issues: Math.max(...list.map(([, r]) => r.issues)),
    warnings: Math.max(...list.map(([, r]) => r.warnings)),
    findings: list.flatMap(([vp, r]) => r.findings.map((f) => ({ ...f, viewport: vp }))),
    viewports: list.map(([vp]) => vp),
  }
}

function A11yBadge({ r, prefix }: { r: A11yResult; prefix?: string }) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold",
        r.issues ? "bg-red-500/15 text-red-600" : r.warnings ? "bg-amber-500/15 text-amber-700" : "bg-emerald-500/15 text-emerald-700",
      )}
    >
      {r.issues ? <CircleX className="size-3" /> : r.warnings ? <TriangleAlert className="size-3" /> : <CircleCheck className="size-3" />}
      {prefix}
      {r.issues ? `${r.issues} a11y issue${r.issues > 1 ? "s" : ""}` : r.warnings ? `${r.warnings} to check by eye`  : "No failures"}
    </span>
  )
}

/**
 * What is open on a component, one chip per kind (finding-kinds.ts), with the same words and counts as the Checks
 * tab. Nothing open: one green chip, unless the status already says so.
 */
function KindChips({ notes, quiet, checked }: { notes: Parameters<typeof countKinds>[0]; quiet: boolean; checked: boolean }) {
  const counts = countKinds(notes).filter((c) => c.kind !== "info")
  if (!counts.length)
    return checked && !quiet ? (
      <span className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[12px] font-semibold text-emerald-700">
        <CircleCheck className="size-3" /> No failures
      </span>
    ) : null
  return (
    <>
      {counts.map(({ kind, n }) => (
        <span key={kind} title={KINDS[kind].hint} className={cn("flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold", KINDS[kind].className)}>
          {kind === "render" || kind === "a11y" ? <CircleX className="size-3" /> : kind === "eye" ? <TriangleAlert className="size-3" /> : null}
          {kindLabel(kind, n)}
        </span>
      ))}
    </>
  )
}

/** About the preview (how it was made, sample content by AI, assumptions): an info icon by the name, read on hover or focus. */
function InfoTip({ lines }: { lines: string[] }) {
  if (!lines.length) return null
  return (
    <span className="group/info relative flex shrink-0 items-center" tabIndex={0} aria-label={`About this preview: ${lines.join(" ")}`} onDoubleClick={(e) => e.stopPropagation()}>
      <Info className="text-muted-foreground group-hover/info:text-foreground size-3.5" aria-hidden="true" />
      <span role="tooltip" className="bg-popover text-popover-foreground pointer-events-none invisible absolute top-full left-0 z-30 mt-1.5 w-64 space-y-1.5 rounded-lg border p-2.5 text-[12px] leading-snug font-normal whitespace-normal shadow-lg group-focus-visible/info:visible group-hover/info:visible">
        <span className="text-muted-foreground block text-[11px] font-semibold tracking-wider uppercase">About this preview</span>
        {lines.map((l) => (
          <span key={l} className="block">
            {l}
          </span>
        ))}
      </span>
    </span>
  )
}

/** The review's notes under a component (not its code lint: that is in the Checks tab), grouped by kind under a heading that says what they are. */
function CardNotes({ notes, maxWidth }: { notes: NonNullable<Entry["findings"]>; maxWidth: number }) {
  // code lint is only counted on the card (its chip); the lines themselves are in the Checks tab
  // nor what is said about how the preview was made: that is the info icon next to the name
  const groups = KIND_ORDER.filter((k) => k !== "code" && k !== "info")
    .map((k) => ({ k, list: notes.filter((n) => kindOf(n) === k) }))
    .filter((g) => g.list.length)
  if (!groups.length) return null
  return (
    <div className="mt-5 space-y-4" style={{ maxWidth }}>
      {groups.map(({ k, list }) => (
        <section key={k}>
          <h4 className="text-muted-foreground mb-1.5 text-[13px] font-semibold tracking-wider uppercase" title={KINDS[k].hint}>
            {KINDS[k].heading}
            {` · ${list.length}`}
          </h4>
          <ul className="space-y-2.5">
            {list.map((f, i) => {
              const L = LEVEL_ICON[f.level]
              return (
                <li key={i} className="flex gap-2.5 text-[17px] leading-snug">
                  <L.icon className={cn("mt-0.5 size-[18px] shrink-0", L.className)} />
                  <span>{f.text.replace(/^Lint: |^Consistency: /, "")}</span>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

/**
 * One component on the project canvas: label, live preview frame(s), and what the review found.
 * A fix replaces the original in place (the original stays one toggle away); while a fix runs, a sparkly
 * cloud covers it, and it goes poof once the fixed version has rendered.
 */
export function ProjectFrame({ project, entry, widths, theme, zoom, selected, showA11y, decision, decisionNote, onResponsive, hasDraft, showOriginal, fixing, status, manual, inspect, onPicked, fixes, plan, onSelect, onFocus, onA11y, actions, reviewClosed }: Props) {
  const frames: Array<{ vp: Viewport | null; w: number; h: number | null }> = entry.responsive
    ? widths.map((vp) => ({ vp, w: vp.w, h: vp.h }))
    : [{ vp: null, w: entry.w ?? 420, h: null }]
  // Comparing: the original and the fix side by side (the fix stays the version the chips and checks describe)
  const compare = hasDraft && !!showOriginal
  const one = frames.reduce((s, f) => s + f.w, 0) + (frames.length - 1) * 32
  const width = entry.confidence === "not-rendered" ? (entry.w ?? 380) : compare ? one * 2 + 48 : one
  const kind: "current" | "draft" = hasDraft ? "draft" : "current"
  const versions: Array<"current" | "draft"> = compare ? ["current", "draft"] : [kind]
  const [results, setResults] = useState<{ current: Record<string, A11yResult>; draft: Record<string, A11yResult> }>({ current: {}, draft: {} })
  const shown = merge(results[kind])
  // Responsiveness: layout measured in each width's frame, compared across widths.
  const [layout, setLayout] = useState<{ current: Record<string, LayoutMetrics>; draft: Record<string, LayoutMetrics> }>({ current: {}, draft: {} })
  const responsive = entry.responsive
    ? judgeResponsive(
        layout[kind],
        Object.fromEntries(Object.entries(results[kind]).map(([vp, r]) => [vp, r.findings.filter((x) => x.check === "Fits the screen" && x.level === "fail").length])),
      )
    : null
  const respKey = responsive ? `${responsive.verdict}:${responsive.notes.length}:${responsive.rows.map((r) => r.width).join(",")}` : ""
  useEffect(() => {
    onResponsive?.(entry.id, responsive)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [respKey])

  // Report only the version on screen; the canvas keeps the other one, so "before" survives the swap.
  useEffect(() => {
    if (shown) onA11y(entry.id, { [kind]: shown })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results, kind])

  // The cloud: on while fixing, and after that until the fixed version has rendered (or 5s), then poof.
  const [cloud, setCloud] = useState<null | "autofix" | "ai">(null)
  const fixEnded = useRef(0)
  useEffect(() => {
    if (fixing) {
      setCloud(fixing)
      fixEnded.current = 0
      return
    }
    if (!cloud) return
    fixEnded.current = Date.now()
    const t = setTimeout(() => setCloud(null), 5000)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixing])
  const onRendered = () => {
    if (cloud && !fixing && fixEnded.current) setTimeout(() => setCloud(null), 350)
  }

  /** Approved fixes the running app could not swap in: this frame does not show them. */
  const [notShown, setNotShown] = useState<string[]>([])
  const d = DECISIONS.find((x) => x.id === decision)
  const before = results.current
  const beforeIssues = merge(before)?.issues
  return (
    <div data-frame={entry.id} data-fit={entry.id} className="relative" style={{ width }} onPointerDown={onSelect}>
      {/* Label: counter-scaled so it stays readable when zoomed out (capped, so it never outgrows the frame) */}
      <div
        className="absolute bottom-full left-0 z-20 flex focus-within:z-40 hover:z-40 origin-bottom-left flex-wrap items-center gap-1.5 pb-2"
        style={{ width: width / labelScale(zoom), transform: `scale(${labelScale(zoom)})` }}
        onDoubleClick={onFocus}
        title="Double-click to zoom to this frame"
      >
        {actions && (
          <div className="mb-1.5 w-full" onPointerDown={(e) => e.stopPropagation()}>
            {actions}
          </div>
        )}
        <span className="flex w-full min-w-0 items-center gap-1.5">
          <span className="min-w-0 truncate text-sm font-semibold" style={selected ? { color: SELECT } : undefined}>
            {entry.title}
          </span>
          <InfoTip lines={[...(entry.findings ?? []).filter((n) => n.level === "info").map((n) => n.text), ...(entry.confidence === "assumed" ? [`Rendered with assumptions: ${(entry.assumptions ?? ["sample props"]).join("; ")}`] : [])]} />
        </span>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold", STATUS[status].className)} title={STATUS[status].hint}>{STATUS[status].label}</span>
        {compare && <span className="shrink-0 rounded-full border border-dashed border-zinc-400 px-2 py-0.5 text-[12px] font-medium text-zinc-600">Comparing with the original</span>}
        {entry.inApp && !!fixes?.length && kind === "current" && <span className="shrink-0 rounded-full bg-violet-500/15 px-2 py-0.5 text-[12px] font-semibold text-violet-700" title="Fixes you approved on the canvas are shown here. The repo does not have them yet.">With {fixes.length} approved fix{fixes.length > 1 ? "es" : ""}</span>}
        {!!notShown.length && <span className="shrink-0 rounded-full bg-red-500/15 px-2 py-0.5 text-[12px] font-semibold text-red-700" title={`The running app could not take these fixes, so this frame shows the repo's version of them: ${notShown.join(", ")}`}>Not shown here: {notShown.join(", ")}</span>}
        {entry.confidence === "not-rendered" && status !== "not-on-canvas" && status !== "kept" && <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[12px] font-medium", CONFIDENCE[entry.confidence].className)}>{CONFIDENCE[entry.confidence].label}</span>}
        {entry.proposal && (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-fuchsia-500/15 px-2 py-0.5 text-[12px] font-medium text-fuchsia-700">
            <Lightbulb className="size-3" /> Proposal
          </span>
        )}
        {d && d.id !== "apply-fix" && d.id !== "approved" && <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold", DECISION_STYLE[d.id])}>{(d.id === "merge" || d.id === "variant") && decisionNote ? decisionNote : d.label}</span>}
        {/* one status chip and one checks chip; a green "No failures" next to a status that already says nothing is open is said twice */}
        {kind === "draft" ? (
          showA11y && shown && <A11yBadge r={shown} />
        ) : (
          <KindChips notes={openFindings({ entry, result: showA11y ? shown : undefined, reviewClosed: !!reviewClosed })} quiet={status === "ok" || status === "local-ok" || status === "verified"} checked={showA11y && !!shown} />
        )}
        {responsive && <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold", VERDICT[responsive.verdict].className)} title={responsive.notes.map((n) => n.text).join("\n") || "Fits and adapts at every width"}>{VERDICT[responsive.verdict].label}</span>}
        {showA11y && kind === "draft" && beforeIssues !== undefined && beforeIssues !== shown?.issues && (
          <span className="shrink-0 text-[12px] text-zinc-500">was {beforeIssues ? `${beforeIssues} issue${beforeIssues > 1 ? "s" : ""}` : "no failures"}</span>
        )}
      </div>

      {entry.confidence === "not-rendered" ? (
        <div className="bg-background text-muted-foreground flex min-h-48 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center" style={{ boxShadow: selected ? `0 0 0 3px ${SELECT}` : undefined }}>
          <EyeOff className="size-7 opacity-60" />
          <span className="text-foreground font-mono text-sm">{entry.where}</span>
        </div>
      ) : (
        <div className={cn("relative", PENDING.includes(status) && "rounded-2xl outline-2 outline-offset-8 outline-amber-400 outline-dashed")} title={PENDING.includes(status) ? "Decided on the canvas; the repo has not caught up yet" : undefined}>
          <div className="flex items-start gap-12">
            {versions.map((v) => (
              <div key={v}>
                {compare && <p className={cn("mb-2 text-[13px] font-semibold tracking-wider uppercase", v === "draft" ? "text-fuchsia-700" : "text-zinc-500")}>{v === "draft" ? "Fix" : "Original"}</p>}
                <div className="flex items-start gap-8">
                  {frames.map((f) => (
                    <PreviewFrame
                      key={`${v}-${f.vp?.id ?? "one"}`}
                      project={project}
                      entry={entry}
                      draft={v === "draft"}
                      fixes={entry.inApp ? fixes : undefined}
                      plan={plan}
                      manual={v === "draft" ? manual : undefined}
                      inspect={v === "draft" && inspect}
                      onPicked={v === "draft" ? onPicked : undefined}
                      vp={f.vp}
                      w={f.w}
                      h={f.h}
                      theme={theme}
                      selected={selected}
                      cloud={v === kind ? cloud : null}
                      onA11y={(r) => {
                        setResults((m) => ({ ...m, [v]: { ...m[v], [f.vp?.label ?? "Frame"]: { ...r, at: Date.now() } } }))
                        if (v === kind) onRendered()
                      }}
                      onLayout={(m) => setLayout((x) => ({ ...x, [v]: { ...x[v], [f.vp?.label ?? "Frame"]: m } }))}
                      onSwapped={v === kind ? setNotShown : undefined}
                      onUnseen={() => onA11y(entry.id, { unseen: true })}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!!entry.findings?.length && reviewClosed && (
        <p className="mt-5 flex gap-2.5 text-[17px] leading-snug text-emerald-700" style={{ maxWidth: Math.max(width, 380) }}>
          <CircleCheck className="mt-0.5 size-[18px] shrink-0" /> The review&apos;s notes were closed by the fix merged in {reviewClosed}.
        </p>
      )}
      {!!entry.findings?.length && !reviewClosed && <CardNotes notes={entry.findings} maxWidth={Math.max(width, 380)} />}
    </div>
  )
}

function PreviewFrame({ project, entry, draft, fixes, plan, vp, w, h, theme, selected, onA11y, onLayout, onSwapped, onUnseen, manual, inspect, onPicked, cloud }: { project: Project; entry: Entry; draft: boolean; fixes?: string[]; plan?: Plan; vp: Viewport | null; w: number; h: number | null; theme: ProjectTheme; selected: boolean; onA11y: (r: A11yResult) => void; onLayout?: (m: LayoutMetrics) => void; onSwapped?: (missing: string[]) => void; onUnseen?: () => void; manual?: ManualEdit[]; inspect?: boolean; onPicked?: (p: Picked) => void; cloud?: "autofix" | "ai" | null }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  // it starts at the height it had last time, so the page does not jump as frames load
  const heightKey = `${project.manifest.id}/${entry.id}/${vp?.id ?? "frame"}${draft ? "/draft" : ""}`
  const [autoH, setAutoH] = useState(() => lastHeight(heightKey) ?? 160)
  const [error, setError] = useState<string | null>(null)
  /** For a page app: where its API answers came from, shown on the frame (recorded data is not the live app). */
  const [data, setData] = useState<{ recorded: number; live: number; missing: string[] } | null>(null)
  // A component shown in place: the screens that may have it are tried in order until one does.
  const place = entry.inPlace
  // the screen it was found on last time is tried first, instead of replaying the app on every candidate again
  const [attempt, setAttempt] = useState(() => Math.max(0, place?.screens.findIndex((x) => foundOn(project.manifest.id, entry.id) === screenKey(x)) ?? 0))
  const [missing, setMissing] = useState(false)
  const tried = useRef(new Set<number>())
  const at = place?.screens[attempt]
  // The theme in the URL is only the starting one; later changes are posted, so frames keep their state.
  const [startTheme] = useState(theme.id)
  const applied = fixes?.length ? `&fixes=${fixes.join(",")}` : ""
  const src = at
    ? `/preview.html?p=${project.manifest.id}&id=${encodeURIComponent(at.base)}&theme=${startTheme}&fixed=1&drive=${encodeURIComponent(JSON.stringify(at.drive))}&focus=${encodeURIComponent(place!.component)}${draft ? `&draft=1&key=${draftKey(entry.id)}` : ""}${applied}`
    : `/preview.html?p=${project.manifest.id}&id=${encodeURIComponent(entry.id)}&theme=${startTheme}${h ? "&fixed=1" : ""}${draft ? "&draft=1" : ""}${applied}`
  // until the preview says it rendered, the frame says it is loading (a white box looks like an empty component)
  const [painted, setPainted] = useState<null | "ok" | "blank" | "error">(null)
  useEffect(() => setPainted(null), [src])

  // Loaded only near the view, six at a time (frame-queue), and unloaded after half a minute far away: a page of a
  // hundred components is not a hundred copies of the app at once. The selected frame, a fix and a fix being made stay.
  const keep = selected || draft || !!cloud
  const [near, setNear] = useState(false)
  const [mounted, setMounted] = useState(false)
  const release = useRef<(() => void) | null>(null)
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    let far: ReturnType<typeof setTimeout> | undefined
    const io = new IntersectionObserver(
      ([e]) => {
        clearTimeout(far)
        if (e.isIntersecting) setNear(true)
        else far = setTimeout(() => setNear(false), 30_000)
      },
      { rootMargin: "800px" },
    )
    io.observe(el)
    return () => (io.disconnect(), clearTimeout(far))
  }, [])
  useEffect(() => {
    if ((near || keep) && !mounted) {
      const r = takeFrameSlot(() => setMounted(true))
      release.current = r
      return () => (mounted ? undefined : r())
    }
    if (!near && !keep && mounted) {
      release.current?.()
      release.current = null
      setMounted(false)
      setPainted(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, keep, mounted])
  useEffect(() => () => release.current?.(), [])
  const done = () => (release.current?.(), (release.current = null))
  // a frame that has not drawn after 20s says so, with a way to try again (a slow frame and a stuck one look alike)
  const [slow, setSlow] = useState(false)
  const [reloads, setReloads] = useState(0)
  useEffect(() => {
    setSlow(false)
    if (!mounted || painted !== null) return
    const t = setTimeout(() => setSlow(true), 20_000)
    return () => clearTimeout(t)
  }, [mounted, painted, reloads, src])
  const first = useRef(true)
  const report = useRef(onA11y)
  report.current = onA11y
  const picked = useRef(onPicked)
  picked.current = onPicked
  const layoutRef = useRef(onLayout)
  layoutRef.current = onLayout
  const swappedRef = useRef(onSwapped)
  swappedRef.current = onSwapped
  const onUnseenRef = useRef(onUnseen)
  onUnseenRef.current = onUnseen

  useEffect(() => {
    const onMsg = (e: MessageEvent<FromPreview & { __preview?: boolean }>) => {
      if (e.source !== ref.current?.contentWindow || !e.data?.__preview) return
      if (e.data.type === "size" && !h) (setAutoH(e.data.h), rememberHeight(heightKey, e.data.h))
      else if (e.data.type === "a11y") report.current(e.data)
      else if (e.data.type === "error") (setError(e.data.message), setPainted("error"), done())
      else if (e.data.type === "painted") (setPainted(e.data.blank ? "blank" : "ok"), done(), at && rememberFound(project.manifest.id, entry.id, screenKey(at)))
      else if (e.data.type === "layout") layoutRef.current?.(e.data.metrics)
      else if (e.data.type === "swapped") swappedRef.current?.(e.data.missing)
      else if (e.data.type === "recordings") setData({ recorded: e.data.recorded, live: e.data.live, missing: e.data.missing })
      else if (e.data.type === "focus" && !e.data.found) (rememberFound(project.manifest.id, entry.id, null), setAttempt((n) => {
        // every candidate once, the remembered one first
        tried.current.add(n)
        const next = place?.screens.findIndex((_, i) => !tried.current.has(i)) ?? -1
        return next >= 0 ? next : (setMissing(true), onUnseenRef.current?.(), n)
      }))
      else if (e.data.type === "picked") {
        const { type: _t, ...p } = e.data
        picked.current?.(p as Picked)
      }
    }
    window.addEventListener("message", onMsg)
    return () => window.removeEventListener("message", onMsg)
  }, [h])

  // A frame still loading when the theme changes misses the message: it gets the theme again once loaded.
  const themeRef = useRef(theme)
  themeRef.current = theme
  const sendTheme = () => themeRef.current.id !== startTheme && ref.current?.contentWindow?.postMessage({ type: "theme", vars: themeRef.current.vars, attrs: themeRef.current.attrs }, location.origin)
  useEffect(() => {
    if (first.current) return void (first.current = false)
    ref.current?.contentWindow?.postMessage({ type: "theme", vars: theme.vars, attrs: theme.attrs }, location.origin)
  }, [theme])

  // Fix frames: send your manual edits and the inspect toggle (and again whenever the frame reloads).
  const sendFix = () => {
    const win = ref.current?.contentWindow
    if (!win || !draft) return
    if (manual) win.postMessage({ type: "manual", edits: manual }, location.origin)
    win.postMessage({ type: "inspect", on: !!inspect }, location.origin)
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(sendFix, [manual, inspect])
  const sendPlan = () => plan && ref.current?.contentWindow?.postMessage({ type: "consolidate", plan }, location.origin)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void sendPlan(), [plan])

  return (
    <div>
      {vp && (
        <div className="text-muted-foreground mb-2 flex items-baseline gap-2 text-sm">
          <span className="text-foreground font-medium">{vp.label}</span>
          <span className="tabular-nums">{vp.w} × {vp.h}</span>
          {at && <span className="truncate">· {missing ? "not visible on any mapped screen at this width" : `on ${at.title}`}</span>}
        </div>
      )}
      <div
        ref={boxRef}
        className={cn("bg-background relative overflow-hidden rounded-xl border shadow-sm", draft && "border-2 border-fuchsia-400", error && "border-red-400")}
        style={{ width: w, height: h ?? autoH, boxShadow: selected ? `0 0 0 3px ${SELECT}` : undefined }}
      >
        {mounted && <iframe
          key={reloads}
          ref={ref}
          src={src}
          title={`${entry.title}${vp ? ` at ${vp.label}` : ""}`}
          className="block size-full border-0"
          onLoad={() => (sendTheme(), setTimeout(() => (sendFix(), sendPlan()), 300))}
          style={{ pointerEvents: selected ? "auto" : "none" }}
        />}
        {(painted === null || painted === "blank") && !missing && (
          <div className={cn("pointer-events-none absolute inset-0 flex items-center justify-center p-3 text-center text-[13px]", painted === null ? "bg-muted/60 text-muted-foreground animate-pulse" : "text-muted-foreground")}>
            {painted === null && slow ? (
              <span className="pointer-events-auto flex flex-col items-center gap-2">
                Still loading after 20 seconds.
                <button onClick={() => (setPainted(null), setReloads((n) => n + 1))} className="bg-background text-foreground hover:bg-accent rounded-md border px-2.5 py-1 font-medium">
                  Reload this preview
                </button>
              </span>
            ) : painted === null ? (!mounted ? (near || keep ? "Waiting to load…" : "Loads when in view") : at ? `Opening ${at.title}…` : "Loading preview…") : "Rendered, but nothing on it is visible"}
          </div>
        )}
        {data && (data.recorded > 0 || data.missing.length > 0) && (
          <span
            className={cn("pointer-events-auto absolute bottom-1.5 left-1.5 rounded px-1.5 py-0.5 text-[12px] font-semibold", data.missing.length ? "bg-amber-100 text-amber-900" : "bg-zinc-900/75 text-white")}
            title={data.missing.length ? `No recorded answer for: ${data.missing.join(", ")}. The app shows what it does when that call fails.` : `${data.recorded} API call${data.recorded === 1 ? "" : "s"} answered from recordings${data.live ? `, ${data.live} by the live backend` : ""}: this is recorded data, not the live app's.`}
          >
            {data.missing.length ? `${data.missing.length} call${data.missing.length === 1 ? "" : "s"} not recorded` : data.live ? "Recorded and live data" : "Recorded data"}
          </span>
        )}
        <AnimatePresence>{cloud && <SparkleCloud key="cloud" width={w} label={cloud === "ai" ? "Claude is reimagining it…" : "Autofixing…"} />}</AnimatePresence>
      </div>
    </div>
  )
}

/** A frame's result, with what the last result found at the widths this frame did not measure. */
export function withOtherWidths(prev: A11yResult | undefined, next: A11yResult): A11yResult {
  if (!prev) return next
  const vp = (f: { viewport?: string }) => f.viewport ?? "Frame"
  const covered = new Set(next.viewports ?? next.findings.map(vp))
  if (!covered.size) covered.add("Frame")
  const kept = prev.findings.filter((f) => !covered.has(vp(f)))
  if (!kept.length) return next
  const findings = [...next.findings, ...kept]
  return { ...next, findings, issues: findings.filter((f) => f.level === "fail").length, warnings: findings.filter((f) => f.level === "warn").length, viewports: [...new Set([...covered, ...(prev.viewports ?? prev.findings.map(vp))])] }
}

/* ── where a component shown in place was found ── */

const screenKey = (s: { base: string; drive: string[] }) => `${s.base}>${s.drive.join(">")}`
const FOUND = "motioncn:found-on"
function foundMap(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(FOUND) ?? "{}")
  } catch {
    return {}
  }
}
/** The screen a component shown in place was last found on (tried first next time), or null when it was not. */
export const foundOn = (project: string, entry: string): string | null => foundMap()[`${project}/${entry}`] ?? null
export function rememberFound(project: string, entry: string, screen: string | null) {
  const m = foundMap()
  const k = `${project}/${entry}`
  if ((m[k] ?? null) === screen) return
  if (screen) m[k] = screen
  else delete m[k]
  try {
    localStorage.setItem(FOUND, JSON.stringify(m))
  } catch {
    /* only a nicety */
  }
}
