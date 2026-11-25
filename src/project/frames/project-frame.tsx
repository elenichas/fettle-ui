import { ownerIn, useDispositions } from "../model/decisions"
import { useSpacingCheck, type SpacingFix, type SpacingPick, type SpacingReport } from "../model/spacing-check"
import { lastHeight, rememberHeight, takeFrameSlot } from "./frame-queue"
import { foundOn, locate, lookAgain, rememberFound, screenKey } from "./locate"
import { useEffect, useRef, useState } from "react"
import { AnimatePresence } from "motion/react"
import { SparkleCloud } from "./sparkle-cloud"
import { judgeResponsive, type ResponsiveResult } from "../model/responsive"
import type { LayoutMetrics, LiveFinding } from "../model/types"
import { CircleCheck, CircleX, EyeOff, Info, TriangleAlert } from "lucide-react"
import { draftKey, type Project } from "@/projects"
import { cn } from "@/lib/utils"
import { labelScaleCss, useViewValue, type ViewStore } from "@/canvas/canvas"
import { PENDING, type Status } from "../model/review-model"
import { drawnElsewhere, openNow, useFixCheck } from "../panel/fix-remaining"
import { Badges } from "../canvases/components/badges"
import type { EditChange, ManualEdit, Picked } from "../model/manual"
import type { Tool } from "@/preview/measure"
import type { Plan } from "../fixes/consolidate"
import type { Offset } from "@/canvas/move"

/**
 * The canvas's own frames are outlines, never cards: no rounded corners, no shadow, no fill, so nothing it draws looks
 * like UI from the app. Muted by default, the selection colour when selected, the brand colour for a fix, warning for
 * something to look at, danger for a frame on top of another (docs/user-guide/badges.md › Frames).
 */
type FrameTone = "idle" | "fix" | "attention" | "overlap"
const FRAME: Record<FrameTone, string> = { idle: "outline-1 outline-muted-foreground", fix: "outline-2 outline-primary", attention: "outline-2 outline-warning", overlap: "outline-3 outline-danger" }
/**
 * The outline of a frame, as classes (outside the box, so the preview inside keeps its size). An overlap wins over
 * all; then selection. `empty` draws it dashed: a frame with nothing to show.
 */
export const frameOutline = (selected: boolean, tone: FrameTone = "idle", empty = false) =>
  cn(tone === "overlap" ? FRAME.overlap : selected ? "outline-2 outline-selection" : FRAME[tone], empty && tone !== "overlap" && "outline-dashed")

/** A card's label keeps a readable size when the canvas is zoomed out (never more than twice its size). */
const LABEL_SCALE = labelScaleCss(2)
import { type Decision, type Entry, type FromPreview, type Level, type ProjectTheme, type Viewport } from "../model/types"
import { SOFT } from "@/lib/tones"
import { Button } from "@/components/ui/button"

/** A live scan result. `at` is when the canvas received it, so a re-check can ignore results from before a new draft. */
/** `viewports`: the widths this result covers (a width with no findings passed there). */
export type A11yResult = { issues: number; warnings: number; at?: number; findings: Array<LiveFinding & { viewport?: string }>; viewports?: string[] }

export const LEVEL_ICON: Record<Level, { icon: typeof Info; className: string }> = {
  issue: { icon: CircleX, className: "text-danger" },
  warn: { icon: TriangleAlert, className: "text-warning" },
  info: { icon: Info, className: "text-info" },
}

type Props = {
  project: Project
  entry: Entry
  /** The components on the canvas, by name: what one of them draws inside this frame is counted on it, not here. */
  owners?: Record<string, Entry>
  widths: Viewport[]
  theme: ProjectTheme
  /** Where the canvas is looking: read only by what needs the zoom (a frame with a tool on), never rendered from. */
  view: ViewStore
  selected: boolean
  showA11y: boolean
  decision?: Decision | null
  /** e.g. "Merge into Chip": shown instead of the bare decision when there is one */
  decisionNote?: string
  onSelect: (e: React.PointerEvent) => void
  /** Where the frame was moved to, from where the canvas laid it out (src/canvas/move.tsx). */
  offset?: Offset
  /** Starts moving the frame (a press that moves). */
  onDrag?: (e: React.PointerEvent) => void
  /** The frames this one is on top of: drawn red. */
  overlap?: string[]
  /** Decisions shown on the canvas above the frame (approve, remove, compare). */
  actions?: React.ReactNode
  onFocus: () => void
  /** Whether there is a fix (a draft or manual edits, or you are about to make some): it replaces the original. */
  hasDraft: boolean
  /** Whether the fix has code (a draft file), which its frame loads; without it the fix is only edits, made in place */
  hasCode?: boolean
  /** The last saved check of the component (all widths, background checks among them): what the badges count until this frame has measured. */
  saved?: A11yResult
  /** Show the original instead of the fix, for comparing. */
  showOriginal?: boolean
  /** A fix is running: the sparkly cloud covers the component until the new version has rendered. */
  fixing?: "autofix" | "ai" | "agent" | null
  status: Status
  manual?: ManualEdit[]
  /** Measure or Edit, on this component (off on the others). */
  tool?: Tool
  onPicked?: (p: Picked) => void
  /** A change made with the pointer in the Editor. */
  onEdit?: (c: EditChange) => void
  /** Select an element in the edit layer by selector (the Editor panel's "Select parent", its list of edits). */
  pick?: { selector: string; n: number; add?: boolean }
  /** For a group of hand-written buttons: the reviewer's plan, shown as the "after" column. */
  plan?: Plan
  /** Draft keys of fixes made on the canvas: screens of the real app render with them swapped in. */
  fixes?: string[]
  onA11y: (id: string, r: FrameA11y) => void
  /** A fix for it is merged in main: the review's notes describe code that no longer exists. */
  reviewClosed?: string
  /** Merges made on the canvas: the frames render with them (key: their fingerprint), the card names them. */
  merges?: { key: string; /** this card is the component whose variants were merged: its frame shows them */ view?: string; labels: Array<{ text: string; hint: string }>; /** this card's component was merged into another */ into?: string }
  /** The responsiveness verdict, when the component is shown at two or more widths. */
  onResponsive?: (id: string, r: ResponsiveResult | null) => void
  /**
   * What decides which version a frame shows (the fixes, edits and merges on the canvas) has been read. Until then no
   * frame loads: one that did would load the repo's version, then load again with the fix once the list arrived.
   */
  ready?: boolean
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



/** About the preview (how it was made, sample content by AI, assumptions): an info icon by the name, read on hover or focus. */
function InfoTip({ lines }: { lines: string[] }) {
  if (!lines.length) return null
  return (
    <span className="group/info relative flex shrink-0 items-center" tabIndex={0} aria-label={`About this preview: ${lines.join(" ")}`} onDoubleClick={(e) => e.stopPropagation()}>
      <Info className="text-muted-foreground group-hover/info:text-foreground size-3.5" aria-hidden="true" />
      <span role="tooltip" className="bg-popover text-popover-foreground pointer-events-none invisible absolute top-full left-0 z-30 mt-1.5 w-64 space-y-1.5 rounded-lg border p-2.5 text-xs leading-snug font-normal whitespace-normal shadow-lg group-focus-visible/info:visible group-hover/info:visible">
        <span className="text-muted-foreground block text-2xs font-semibold tracking-wider uppercase">About this preview</span>
        {lines.map((l) => (
          <span key={l} className="block">
            {l}
          </span>
        ))}
      </span>
    </span>
  )
}

/**
 * One component on the project canvas: label, live preview frame(s), and what the review found.
 * A fix replaces the original in place (the original stays one toggle away); while a fix runs, a sparkly
 * cloud covers it, and it goes poof once the fixed version has rendered.
 */
export function ProjectFrame({ offset, onDrag, overlap, project, entry, owners, widths, theme, view, selected, showA11y, saved, decision, decisionNote, onResponsive, hasDraft, hasCode = hasDraft, showOriginal, fixing, status, manual, tool = "off", onPicked, onEdit, pick, fixes, plan, onSelect, onFocus, onA11y, actions, reviewClosed, merges, ready = true }: Props) {
  const dispositions = useDispositions(project.manifest.id)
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
  // a fix's findings are re-checked on its code, as the panel does: the card counts the same list (openNow)
  const fixCheck = useFixCheck(project, entry, kind === "draft", shown?.at)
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
  const [cloud, setCloud] = useState<null | "autofix" | "ai" | "agent">(null)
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

  /** Canvas fixes the running app could not swap in: this frame does not show them. */
  const [notShown, setNotShown] = useState<string[]>([])
  return (
    <div data-frame={entry.id} data-fit={entry.id} className="relative" style={{ width, left: offset?.x, top: offset?.y }} onPointerDown={(e) => (onSelect(e), onDrag?.(e))} title={overlap?.length ? `On top of ${overlap.join(", ")}: move it apart` : undefined}>
      {/* Label: counter-scaled so it stays readable when zoomed out (capped, so it never outgrows the frame) */}
      <div
        className="absolute bottom-full left-0 z-20 flex focus-within:z-40 hover:z-40 origin-bottom-left flex-wrap items-center gap-1.5 pb-2"
        style={{ width: `calc(${width}px / ${LABEL_SCALE})`, transform: `scale(${LABEL_SCALE})` }}
        onDoubleClick={onFocus}
        title="Double-click to zoom to this frame"
      >
        {actions && (
          <div className="mb-1.5 w-full" onPointerDown={(e) => e.stopPropagation()}>
            {actions}
          </div>
        )}
        <span className="flex w-full min-w-0 items-center gap-1.5">
          {/* the name is how the keyboard selects a component: Tab to it, Enter or Space to open its checks and actions */}
          <span
            role="button"
            tabIndex={0}
            aria-pressed={selected}
            aria-label={`${entry.title}${selected ? ", selected" : ": select to see its checks and actions"}`}
            onKeyDown={(e) => {
              if (e.key !== "Enter" && e.key !== " ") return
              e.preventDefault()
              onSelect(e as unknown as React.PointerEvent)
            }}
            className={cn("focus-visible:ring-ring min-w-0 truncate rounded-sm text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-offset-2", selected && "text-selection")}
          >
            {entry.title}
          </span>
          <InfoTip
            lines={[
              ...(entry.findings ?? []).filter((n) => n.level === "info").map((n) => n.text),
              ...(entry.confidence === "assumed" ? [`Rendered with assumptions: ${(entry.assumptions ?? ["sample props"]).join("; ")}`] : []),
              ...(entry.inApp && fixes?.length && kind === "current" ? [`Shown with ${fixes.length} fix${fixes.length > 1 ? "es" : ""} made on the canvas; the repo does not have them yet.`] : []),
              ...(notShown.length ? [`The running app could not take these fixes, so this shows the repo's version of them: ${notShown.join(", ")}.`] : []),
            ]}
          />
        </span>
        {/* five colours, as few words as possible (badges.tsx): the state, then what is open (of the fix, when there is one) */}
        <Badges
          status={status}
          decision={decision ? { status: decision, note: decisionNote } : undefined}
          checked={showA11y && !!(kind === "draft" ? shown : (shown ?? saved))}
          notes={(() => {
            // what a reviewer settled is not open: the card counts what the panel lists, nothing more
            const result = kind === "draft" ? (showA11y ? shown : undefined) : showA11y ? (shown ?? saved) : undefined
            const disposition = (t: string) => dispositions.get(entry.id, t, ownerIn(result?.findings, t, entry.inPlace?.component ?? entry.title))
            return drawnElsewhere(openNow({ entry, fixed: kind === "draft", result, reviewClosed: !!reviewClosed, check: fixCheck, disposition }), { entry, findings: result?.findings, owners }).mine
          })()}
        />
        {/* what was merged into what, said in full on hover */}
        {entry.unused && (
          <span title="In the code, but nothing in the app renders it" className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap", SOFT.neutral)}>
            Unused
          </span>
        )}
        {merges?.labels.map((l) => (
          <span key={l.text} title={l.hint} className="shrink-0 rounded-full border border-primary/40 bg-primary/5 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-primary">
            {l.text}
          </span>
        ))}
      </div>
      {merges?.into && <p className="mb-2 -mt-1 text-xs font-medium text-primary">Merged into {merges.into} on the canvas: its uses will use {merges.into}.</p>}

      {entry.confidence === "not-rendered" ? (
        <div className={cn("text-muted-foreground flex min-h-48 flex-col items-center justify-center gap-2 p-6 text-center", frameOutline(selected, overlap?.length ? "overlap" : "idle", true))}>
          <EyeOff className="size-7 opacity-60" />
          <span className="text-foreground font-mono text-sm">{entry.where}</span>
          {/* why there is nothing to draw (a provider, a 3D scene's parts, the app's shell, an unused kit) */}
          {entry.findings?.filter((n) => n.level === "info").map((n) => (
            <span key={n.text} className="max-w-sm text-sm leading-snug">
              {n.text}
            </span>
          ))}
        </div>
      ) : (
        <div className={cn("relative", PENDING.includes(status) && "rounded-2xl outline-3 outline-offset-8 outline-pending outline-dotted", merges?.into && "opacity-45 grayscale")} title={PENDING.includes(status) ? "Changed on the canvas or sent: main does not have it yet" : undefined}>
          <div className="flex items-start gap-12">
            {versions.map((v) => (
              // one frame whether it shows the original or the fix: starting to edit does not load it again
              <div key={compare ? v : "one"}>
                {compare && <p className={cn("mb-2 text-ui font-semibold tracking-wider uppercase", v === "draft" ? "text-primary" : "text-muted-foreground")}>{v === "draft" ? "Fix" : "Original"}</p>}
                <div className="flex items-start gap-8">
                  {frames.map((f) => (
                    <PreviewFrame
                      key={`${compare ? v : "one"}-${f.vp?.id ?? "one"}`}
                      project={project}
                      entry={entry}
                      draft={v === "draft"}
                      code={v === "draft" && hasCode}
                      // a fix to a component shows wherever the component is drawn: on the screens of the app, and
                      // in any other component's sample that holds it. Its own fix is the Fix frame's, not the Original's.
                      fixes={(entry.inApp ? fixes : fixes?.filter((k) => !k.startsWith("screen-")))?.filter((k) => v === "draft" || k !== draftKey(entry.id))}
                      plan={plan}
                      merges={compare && v === "current" ? undefined : merges?.key || undefined}
                      mergeView={merges?.view}
                      manual={v === "draft" ? manual : undefined}
                      tool={v === "draft" ? tool : tool === "measure" ? "measure" : "off"}
                      view={view}
                      onPicked={v === "draft" ? onPicked : undefined}
                      onEdit={v === "draft" ? onEdit : undefined}
                      pick={v === "draft" ? pick : undefined}
                      vp={f.vp}
                      w={f.w}
                      h={f.h}
                      theme={theme}
                      selected={selected}
                      overlap={!!overlap?.length}
                      cloud={v === kind ? cloud : null}
                      ready={ready}
                      onA11y={(r) => {
                        setResults((m) => ({ ...m, [v]: { ...m[v], [f.vp?.label ?? "Frame"]: { ...r, at: Date.now() } } }))
                        if (v === kind) onRendered()
                      }}
                      onLayout={(m) => setLayout((x) => ({ ...x, [v]: { ...x[v], [f.vp?.label ?? "Frame"]: m } }))}
                      // (which fixes it could not take is only a question for the running app: a sample draws one component)
                      onSwapped={v === kind && entry.inApp ? setNotShown : undefined}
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
        <p className="mt-5 flex gap-2.5 text-lg leading-snug text-success" style={{ maxWidth: Math.max(width, 380) }}>
          <CircleCheck className="mt-0.5 size-4.5 shrink-0" /> The review&apos;s notes were closed by the fix merged in {reviewClosed}.
        </p>
      )}
    </div>
  )
}

function PreviewFrame({ project, entry, draft, code, fixes, plan, merges, mergeView, vp, w, h, theme, selected, overlap, onA11y, onLayout, onSwapped, onUnseen, manual, tool, view, onPicked, onEdit, pick, cloud, ready }: { project: Project; entry: Entry; /** the fix: it takes edits */ draft: boolean; /** the fix's code is loaded (draft=1) */ code: boolean; fixes?: string[]; plan?: Plan; merges?: string; mergeView?: string; vp: Viewport | null; w: number; h: number | null; theme: ProjectTheme; selected: boolean; overlap?: boolean; onA11y: (r: A11yResult) => void; onLayout?: (m: LayoutMetrics) => void; onSwapped?: (missing: string[]) => void; onUnseen?: () => void; manual?: ManualEdit[]; tool: Tool; view: ViewStore; onPicked?: (p: Picked) => void; onEdit?: (c: EditChange) => void; pick?: { selector: string; n: number; add?: boolean }; cloud?: "autofix" | "ai" | "agent" | null; ready: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  /** This frame among the component's (one per width), for Wonky Watch. */
  const frameKey = vp?.id ?? "one"
  // it starts at the height it had last time, so the page does not jump as frames load
  const heightKey = `${project.manifest.id}/${entry.id}/${vp?.id ?? "frame"}${code ? "/draft" : ""}`
  const [autoH, setAutoH] = useState(() => lastHeight(heightKey) ?? 160)
  const [error, setError] = useState<string | null>(null)
  /** For a page app: where its API answers came from, shown on the frame (recorded data is not the live app). */
  const [data, setData] = useState<{ recorded: number; live: number; missing: string[] } | null>(null)
  // A component shown in place: it opens on the screen it was found on last time; otherwise that screen is found first,
  // out of sight (locate.ts), and the frame opens straight on it (it used to try each candidate screen in view).
  const place = entry.inPlace
  const [attempt, setAttempt] = useState<number | null>(() => {
    if (!place) return null
    const i = place.screens.findIndex((x) => foundOn(project.manifest.id, entry.id) === screenKey(x))
    return i >= 0 ? i : null
  })
  const [missing, setMissing] = useState(false)
  const [locating, setLocating] = useState(false)
  const tried = useRef(new Set<number>())
  const at = place && attempt !== null ? place.screens[attempt] : undefined
  const atRef = useRef(at)
  atRef.current = at
  /** Where the drive to its screen is (a component in place, opening). */
  const [step, setStep] = useState<{ at: number; of: number } | null>(null)
  // The theme in the URL is only the starting one; later changes are posted, so frames keep their state.
  const [startTheme] = useState(theme.id)
  const applied = (fixes?.length ? `&fixes=${fixes.join(",")}` : "") + (merges ? `&merges=${merges}${mergeView ? `&mergeview=${encodeURIComponent(mergeView)}` : ""}` : "")
  // on none of its screens: shown alone instead, with sample data (it is in the code, so it is on the canvas)
  const aloneId = place && entry.where ? `auto~${entry.where.split(":")[0]}~${place.component}` : null
  const src = place && missing && aloneId
    ? `/preview.html?p=${project.manifest.id}&id=${encodeURIComponent(aloneId)}&theme=${startTheme}${h ? "&fixed=1" : ""}${samplePropsOf(project, aloneId)}`
    : place && !at
    ? null
    : at
    ? `/preview.html?p=${project.manifest.id}&id=${encodeURIComponent(at.base)}&theme=${startTheme}&fixed=1&drive=${encodeURIComponent(JSON.stringify(at.drive))}&focus=${encodeURIComponent(place!.component)}${code ? `&draft=1&key=${draftKey(entry.id)}` : ""}${applied}`
    : `/preview.html?p=${project.manifest.id}&id=${encodeURIComponent(entry.id)}&theme=${startTheme}${h ? "&fixed=1" : ""}${code ? "&draft=1" : ""}${applied}${samplePropsOf(project, entry.id)}`
  // until the preview says it rendered, the frame says it is loading (a white box looks like an empty component)
  const [painted, setPainted] = useState<null | "ok" | "blank" | "error">(null)
  useEffect(() => (setPainted(null), setStep(null)), [src])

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
    if ((near || keep) && !mounted && ready && src) {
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
  }, [near, keep, mounted, ready, !!src])
  // in view, a component in place with no screen yet: find the one that shows it at this width
  useEffect(() => {
    if (!place || attempt !== null || missing || !ready || !(near || keep)) return
    let stop = false
    setLocating(true)
    void locate(project, entry, w, h ?? 844, tried.current).then((i) => {
      if (stop) return
      setLocating(false)
      if (i === null) (setMissing(true), onUnseenRef.current?.())
      else setAttempt(i)
    })
    return () => void (stop = true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, missing, ready, near, keep])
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
  const edited = useRef(onEdit)
  edited.current = onEdit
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
      else if (e.data.type === "painted") (setPainted(e.data.blank ? "blank" : "ok"), done(), atRef.current && rememberFound(project.manifest.id, entry.id, screenKey(atRef.current)))
      else if (e.data.type === "step") setStep({ at: e.data.at, of: e.data.of })
      else if (e.data.type === "layout") layoutRef.current?.(e.data.metrics)
      else if (e.data.type === "swapped") swappedRef.current?.(e.data.missing)
      else if (e.data.type === "recordings") setData({ recorded: e.data.recorded, live: e.data.live, missing: e.data.missing })
      else if (e.data.type === "focus" && !e.data.found) {
        // not on this screen after all (the one remembered from last time, or the app drew it later than the probe
        // looked): find it again among the others, out of sight
        rememberFound(project.manifest.id, entry.id, null)
        if (atRef.current) tried.current.add(place!.screens.indexOf(atRef.current))
        done()
        setMounted(false)
        setAttempt(null)
      }
      else if (e.data.type === "picked") {
        const { type: _t, ...p } = e.data
        picked.current?.(p as Picked)
      } else if (e.data.type === "edit") {
        const { type: _t, ...c } = e.data
        edited.current?.(c as EditChange)
      }
      // the Editor (editor-panel.tsx) listens for these: the layers of the component open in the panel, and the
      // keys pressed in its edit layer
      else if (e.data.type === "layers") dispatchEvent(new CustomEvent("fettle:layers", { detail: { entry: entry.id, draft: e.data.draft, layers: e.data.layers } }))
      else if (e.data.type === "reorder") dispatchEvent(new CustomEvent("fettle:reorder", { detail: { entry: entry.id, selector: e.data.selector, parent: e.data.parent, index: e.data.index } }))
      else if (e.data.type === "edit-key") dispatchEvent(new CustomEvent("fettle:edit-key", { detail: { entry: entry.id, ...e.data } }))
      else if (e.data.type === "spacing") dispatchEvent(new CustomEvent<SpacingReport>("fettle:spacing", { detail: { entry: entry.id, frame: frameKey, problems: e.data.problems, scope: e.data.scope } }))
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

  // The edit layer gets your edits; every frame gets the tool in use (and again whenever the frame reloads).
  const sentEdits = useRef("")
  const spacing = useSpacingCheck()
  const sendFix = (again = false) => {
    const win = ref.current?.contentWindow
    if (!win) return
    // only edits that changed: applying them restarts the frame's checks, and an unchanged list must not
    const edits = JSON.stringify(manual ?? [])
    // the tool first: it says whether the frame is the fix, which takes the edits
    win.postMessage({ type: "tool", tool, zoom: view.get().z, root: entry.inPlace?.component ?? entry.title.replace(/ · new$/, ""), fix: draft, spacing }, location.origin)
    if (draft && manual && (again || edits !== sentEdits.current)) win.postMessage({ type: "manual", edits: manual }, location.origin)
    sentEdits.current = edits
    win.postMessage({ type: "layers-watch", on: selected }, location.origin)
  }
  // the zoom matters only to a frame with a tool on (its labels keep their size): the others do not follow it, so
  // zooming a page of sixty frames is not sixty messages a step
  const zoomStep = useViewValue(view, (v) => (tool === "off" ? 0 : Math.round(v.z * 20)))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => sendFix(), [manual, tool, zoomStep, selected, draft, spacing])
  // Wonky Watch fixes a finding, or selects an element: in the frame it follows (one per component), as edits
  useEffect(() => {
    if (!draft) return
    const mine = (d: { entry: string; frame?: string }) => d.entry === entry.id && (!d.frame || d.frame === frameKey)
    const onFix = (e: Event) => {
      const d = (e as CustomEvent<SpacingFix>).detail
      if (mine(d)) ref.current?.contentWindow?.postMessage({ type: "spacing-fix", id: d.id, value: d.value }, location.origin)
    }
    const onPick = (e: Event) => {
      const d = (e as CustomEvent<SpacingPick>).detail
      if (mine(d)) ref.current?.contentWindow?.postMessage({ type: "pick", selector: d.selector }, location.origin)
    }
    addEventListener("fettle:spacing-fix", onFix)
    addEventListener("fettle:spacing-pick", onPick)
    return () => (removeEventListener("fettle:spacing-fix", onFix), removeEventListener("fettle:spacing-pick", onPick))
  }, [draft, entry.id, frameKey])
  // the Editor points at a finding: the fix frame marks its element
  useEffect(() => {
    if (!draft) return
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ entry: string; selector: string | null }>).detail
      if (d.entry === entry.id) ref.current?.contentWindow?.postMessage({ type: "mark", selector: d.selector }, location.origin)
    }
    addEventListener("fettle:mark", on)
    return () => removeEventListener("fettle:mark", on)
  }, [draft, entry.id])
  // the server asks for the layers again (edit-layers.ts): the frame says what it draws once more
  useEffect(() => {
    if (!selected) return
    const on = (e: Event) => (e as CustomEvent<{ entry: string }>).detail.entry === entry.id && ref.current?.contentWindow?.postMessage({ type: "layers-watch", on: true }, location.origin)
    addEventListener("fettle:layers-wanted", on)
    return () => removeEventListener("fettle:layers-wanted", on)
  }, [selected, entry.id])
  useEffect(() => {
    if (pick) ref.current?.contentWindow?.postMessage({ type: "pick", selector: pick.selector, add: pick.add }, location.origin)
  }, [pick])
  const sendPlan = () => plan && ref.current?.contentWindow?.postMessage({ type: "consolidate", plan }, location.origin)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void sendPlan(), [plan])

  return (
    <div>
      {vp && (
        <div className="text-muted-foreground mb-2 flex items-baseline gap-2 text-sm">
          <span className="text-foreground font-medium">{vp.label}</span>
          <span className="tabular-nums">{vp.w} × {vp.h}</span>
          {place && (missing || at) && <span className="truncate">· {missing ? "shown alone: on none of its screens at this width" : `on ${at!.title}`}</span>}
        </div>
      )}
      <div
        ref={boxRef}
        className={cn("relative overflow-hidden", frameOutline(selected, overlap ? "overlap" : error ? "attention" : draft ? "fix" : "idle"))}
        style={{ width: w, height: h ?? autoH }}
      >
        {mounted && src && <iframe
          key={reloads}
          ref={ref}
          src={src}
          title={`${entry.title}${vp ? ` at ${vp.label}` : ""}`}
          className="block size-full border-0"
          onLoad={() => (sendTheme(), setTimeout(() => (sendFix(true), sendPlan()), 300))}
          // only the selected component's preview takes the pointer and is in the Tab order: otherwise Tab would walk
          // every control of every component on the page before reaching the next name
          tabIndex={selected ? 0 : -1}
          style={{ pointerEvents: selected ? "auto" : "none" }}
        />}
        {/* Opaque until it has drawn: the app's splash, the presses that lead to its screen and the scroll to the component
            are not the component (seen through, they read as the frame flashing through other screens). The frame
            below keeps drawing: one hidden outright (opacity 0) is throttled by the browser, and its drive stalls. */}
        {(painted === null || painted === "blank") && (
          <div className={cn("pointer-events-none absolute inset-0 flex items-center justify-center p-3 text-center text-ui", painted === null ? "bg-muted text-muted-foreground" : "text-muted-foreground")}>
            {painted === null && slow ? (
              <span className="pointer-events-auto flex flex-col items-center gap-2">
                Still loading after 20 seconds.
                <Button variant="outline" size="compact" onClick={() => (setPainted(null), setReloads((n) => n + 1))}>
                  Reload this preview
                </Button>
              </span>
            ) : painted === null ? (
              <span className="animate-pulse">{
              !mounted ? (locating && place ? `Finding ${place.component} on the app's screens…` : near || keep ? "Waiting to load…" : "Loads when in view") : at ? `Opening ${at.title}${step && step.of > 0 ? ` · step ${Math.min(step.at + 1, step.of)} of ${step.of}` : ""}…` : "Loading preview…"
              }</span>
            ) : "Rendered, but nothing on it is visible"}
          </div>
        )}
        {/* On none of the screens the flows reach, at this width: shown alone, with sample data, and said so on it */}
        {missing && (
          <div className="bg-background/95 text-muted-foreground absolute inset-x-0 top-0 z-10 flex items-start gap-2 border-b p-2 text-xs leading-snug">
            <EyeOff className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="text-foreground font-medium">Shown alone, with sample data.</span> It is on none of its {place?.screens.length} screens{vp ? ` at ${vp.label.toLowerCase()} width` : ""}:{" "}
              {vp && vp.w < 768 ? "it may only show on wider screens, or after a step the user flows do not take." : "it may only show after a step the user flows do not take."} In the app it may look a bit different.
            </span>
            <span className="pointer-events-auto shrink-0">
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  lookAgain(project, entry, w)
                  tried.current.clear()
                  done()
                  setMounted(false)
                  setMissing(false)
                }}
              >
                Look again
              </Button>
            </span>
          </div>
        )}
        {data && (data.recorded > 0 || data.missing.length > 0) && (
          <span
            className={cn("pointer-events-auto absolute bottom-1.5 left-1.5 rounded px-1.5 py-0.5 text-xs font-semibold", data.missing.length ? SOFT.warning : "bg-foreground/75 text-background")}
            title={data.missing.length ? `No recorded answer for: ${data.missing.join(", ")}. The app shows what it does when that call fails.` : `${data.recorded} API call${data.recorded === 1 ? "" : "s"} answered from recordings${data.live ? `, ${data.live} by the live backend` : ""}: this is recorded data, not the live app's.`}
          >
            {data.missing.length ? `${data.missing.length} call${data.missing.length === 1 ? "" : "s"} not recorded` : data.live ? "Recorded and live data" : "Recorded data"}
          </span>
        )}
        <AnimatePresence>{cloud && <SparkleCloud key="cloud" width={w} label={cloud === "agent" ? "The agent is changing it…" : cloud === "ai" ? "Claude is fixing it…" : "Fettling…"} />}</AnimatePresence>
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


/**
 * For a component shown alone ("auto~<file>~<name>"): the props the app itself writes out for it at one of its uses
 * (the scan's sample: time="09:00" title="Breakfast on your terrace"), as the preview's props parameter. Its own words
 * read truer than the name the preview falls back to.
 */
export function samplePropsOf(project: Project, id: string) {
  const [kind, file, name] = id.split("~")
  if (kind !== "auto") return ""
  const c = (project.scan.components as Array<{ name: string; file: string; sample?: Record<string, unknown> }>).find((x) => x.file === file && x.name === name)
  return c?.sample ? `&props=${encodeURIComponent(JSON.stringify(c.sample))}` : ""
}
