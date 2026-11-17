/**
 * The Edit tab of the component's panel: change it visually, the way a design tool's design panel does, on a layer
 * over it. Opening the tab selects the component itself; select any element inside it (on the canvas, from the layer
 * path, from the list of changes) and change its position, size, rotation, scale, corners, auto layout, opacity,
 * text, fill and stroke. Every change is checked at once like any version of the component: an edit that breaks
 * something (red text on a red button) shows as failing here and on the canvas, and one that fixes something shows
 * as fixed.
 *
 * Edits are visual only. They never change the repo's code from here: they are kept with the project and go out with
 * the decisions (the export and the agent brief), for a developer or an agent to make.
 */
import { useEffect, useMemo, useRef, useState } from "react"
import {
  AlignCenter,
  AlignCenterVertical,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartVertical,
  ArrowDown,
  ArrowRight,
  ChevronRight,
  CircleCheck,
  CircleX,
  Component as ComponentIcon,
  Eye,
  EyeOff,
  LoaderCircle,
  Minus,
  Plus,
  Radius,
  RotateCcw,
  RotateCw,
  Scaling,
  StretchVertical,
  Trash2,
  Type,
  Undo2,
  X,
  Square,
} from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Entry } from "./types"
import type { FrameA11y } from "./project-frame"
import { applyEdit, describeEdit, type ManualEdit, type Picked } from "./manual"
import { parseTranslate } from "@/preview/measure-geometry"
import { colourState, plainHex, themeColours, type ThemeColour } from "./colour-tokens"
import { Button } from "@/components/ui/button"
import { confirmDialog } from "@/components/confirm"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toSelect, fromSelect } from "@/lib/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"

type Props = {
  project: Project
  entry: Entry
  a11y?: FrameA11y
  manual: ManualEdit[]
  setManual: (edits: ManualEdit[]) => void
  picked: Picked | null
  /** Select an element of the edit layer by selector. */
  pick: (selector: string) => void
  /** Show the Checks tab. */
  openChecks: () => void
  /** The component also has a drafted fix in code: what changed since the original is not only the edits. */
  hasCode: boolean
}

/* ── colours: the theme's, resolved, and any colour as hex ── */

/** Any CSS colour → "#rrggbb" (null when see-through). Hex and rgb are read directly; anything else (oklch, a name) is painted once to find out. */
const hexCache = new Map<string, string | null>()
export function toHex(css: string | undefined): string | null {
  if (!css) return null
  const plain = plainHex(css)
  if (plain || /^(transparent|#[0-9a-f]{8}|rgba?\(.*)$/i.test(css.trim())) return plain
  if (hexCache.has(css)) return hexCache.get(css)!
  let out: string | null = null
  try {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!
    ctx.fillStyle = "#000"
    ctx.fillStyle = css
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
    out = a === 0 ? null : "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")
  } catch {
    /* no canvas: unknown */
  }
  hexCache.set(css, out)
  return out
}

export function useSwatches(project: Project) {
  const cfg = (project.config as { autofix?: { text: string[]; surface: string[]; border: string[]; typeScale: number[]; radius: number[] } }).autofix
  return useMemo(() => {
    const tokens = new Map(project.scan.tokens.map((t) => [t.name, t.value]))
    // the theme's own variables (what the frames are given), for tokens that point at them
    for (const [k, v] of Object.entries(project.manifest.themes[0]?.vars ?? {})) if (!tokens.has(k)) tokens.set(k, v)
    const list = (names: string[] = []) => themeColours(names, tokens, toHex)
    return { text: list(cfg?.text), surface: list(cfg?.surface), border: list(cfg?.border), type: cfg?.typeScale ?? [12, 14, 15, 17, 22, 26, 38], radius: cfg?.radius ?? [8, 12, 16, 24] }
  }, [project, cfg])
}

const num = (v: string | undefined) => {
  const n = parseFloat(v ?? "")
  return Number.isFinite(n) ? n : null
}
const r1 = (n: number) => Math.round(n * 10) / 10
const checker = "repeating-conic-gradient(var(--border) 0 25%, var(--card) 0 50%) 0 0/6px 6px"

/* ── the design panel's parts ── */

/** A section of the panel: a small title, its actions on the right, then its rows. */
function Section({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="border-b px-3 py-2.5">
      <header className={cn("flex h-6 items-center justify-between", children && "mb-1.5")}>
        <h3 className="text-2xs font-semibold">{title}</h3>
        <div className="flex items-center">{action}</div>
      </header>
      {children && <div className="space-y-1.5">{children}</div>}
    </section>
  )
}

const field = "bg-muted/70 flex h-7 min-w-0 items-center gap-1.5 rounded-xs border border-transparent px-1.5 hover:border-border focus-within:border-selection focus-within:bg-background"

/**
 * A number field as in a design tool: a label or icon, the value; type and press Enter, or the arrow keys (Shift: by
 * 10); drag the label sideways to scrub the value.
 */
function Num({ icon, label, value, onCommit, step = 1, min, max, suffix, title, className }: { icon?: React.ReactNode; label?: string; value: number | null; onCommit: (n: number) => void; step?: number; min?: number; max?: number; suffix?: string; title: string; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (value === null ? "" : String(r1(value)))
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n))
  const commit = (s: string) => {
    setDraft(null)
    const n = parseFloat(s)
    if (Number.isFinite(n)) onCommit(clamp(n))
  }
  const scrub = (e: React.PointerEvent) => {
    const x0 = e.clientX
    const v0 = value ?? 0
    const move = (m: PointerEvent) => onCommit(clamp(Math.round(v0 + ((m.clientX - x0) / 2) * step)))
    const up = () => (removeEventListener("pointermove", move), removeEventListener("pointerup", up))
    addEventListener("pointermove", move)
    addEventListener("pointerup", up)
  }
  return (
    <label className={cn(field, className)} title={title}>
      <span onPointerDown={scrub} className="text-muted-foreground flex w-3.5 shrink-0 cursor-ew-resize items-center justify-center text-2xs select-none">
        {icon ?? label}
      </span>
      <Input
        inputMode="decimal"
        aria-label={title}
        value={shown}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => draft !== null && commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit((e.target as HTMLInputElement).value)
          else if (e.key === "Escape") setDraft(null)
          else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault()
            commit(String((parseFloat(shown) || 0) + (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1)))
          }
        }}
        className="w-full min-w-0 bg-transparent text-xs tabular-nums outline-none h-auto px-0 py-0 border-0 shadow-none focus-visible:ring-0 dark:bg-transparent"
      />
      {suffix && <span className="text-muted-foreground shrink-0 text-2xs">{suffix}</span>}
    </label>
  )
}

/** A row of icon buttons, one of them on (direction, alignment). */
function Segmented<T extends string>({ value, options, onPick, label }: { value: T | null; options: Array<{ id: T; icon: React.ReactNode; title: string }>; onPick: (v: T) => void; label: string }) {
  return (
    <div className="bg-muted/70 flex h-7 items-center gap-0.5 rounded-xs p-0.5" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <Button variant="ghost" size="xs" key={o.id} role="radio" aria-checked={value === o.id} title={o.title} onClick={() => onPick(o.id)} className={cn("flex-1 rounded-xs", value === o.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          {o.icon}
        </Button>
      ))}
    </div>
  )
}

/**
 * A paint row (fill, stroke, text colour) as in a design tool: its swatch, its name (a theme colour) or hex (custom),
 * a badge saying which, and reset. Pressing it opens the picker below: the theme's colours by name, or a custom one.
 */
function Paint({ label, value, edited, tokens, onPick, onRemove }: { label: string; value: string | undefined; edited: string | undefined; tokens: ThemeColour[]; onPick: (css: string | null) => void; onRemove?: () => void }) {
  const state = colourState(edited, toHex(value), tokens, toHex)
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<"theme" | "custom">(state.kind === "custom" || !tokens.length ? "custom" : "theme")
  useEffect(() => setMode(state.kind === "custom" || !tokens.length ? "custom" : "theme"), [state.kind, tokens.length])
  const [draft, setDraft] = useState<string | null>(null)
  const hex = state.hex
  const applyHex = (raw: string) => {
    const v = raw.trim().replace(/^#/, "")
    if (/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) onPick(`#${v.toLowerCase()}`)
    setDraft(null)
  }
  return (
    <div>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="compact" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={cn("bg-muted/70 min-w-0 gap-1.5 rounded-xs border-transparent px-1.5 hover:border-border focus-within:border-selection focus-within:bg-background", "flex-1 cursor-pointer text-left", open && "border-selection")} title={`${label}: choose a colour`}>
          <span className="size-4 shrink-0 rounded-xs border border-foreground/10" style={{ background: hex ?? checker }} />
          <span className="min-w-0 flex-1 truncate text-xs">{state.kind === "none" ? "None" : state.kind === "theme" ? state.name : hex?.slice(1).toUpperCase()}</span>
          <span
            className={cn(
              "shrink-0 rounded-xs px-1 text-2xs font-semibold tracking-wide uppercase",
              state.kind === "theme" ? "bg-success/10 text-success" : state.kind === "custom" ? "bg-warning/20 text-warning" : "text-muted-foreground",
            )}
            title={state.kind === "theme" ? "One of the theme's colours" : state.kind === "custom" ? "Not one of the theme's colours" : undefined}
          >
            {state.kind === "theme" ? "Theme" : state.kind === "custom" ? "Custom" : ""}
          </span>
        </Button>
        {state.edited && (
          <Button variant="ghost" size="icon-xs" onClick={() => onPick(null)} className="text-muted-foreground rounded-xs" tooltip={`Back to the component's own ${label.toLowerCase()}`} aria-label={`Reset ${label.toLowerCase()}`}>
            <RotateCcw className="size-3.5" />
          </Button>
        )}
        {onRemove && (
          <Button variant="ghost" size="icon-xs" onClick={onRemove} className="text-muted-foreground rounded-xs" tooltip={`Remove the ${label.toLowerCase()}`} aria-label={`Remove the ${label.toLowerCase()}`}>
            <Minus className="size-3.5" />
          </Button>
        )}
      </div>
      {state.kind === "custom" && state.same && (
        <button onClick={() => onPick(state.same!.css)} className="mt-1 w-full rounded-xs bg-success/10 px-2 py-1 text-left text-2xs text-success hover:bg-success/20">
          This is the theme&apos;s <b>{state.same.name}</b>: use the theme colour instead.
        </button>
      )}
      {open && (
        <div className="bg-popover mt-1.5 space-y-2 rounded-lg border p-2 shadow-md">
          <div className="flex items-center gap-1">
            <ToggleGroup type="single" size="sm" value={mode} onValueChange={(v) => v && setMode(v as typeof mode)} aria-label={`${label}: from`} className="bg-muted/70 grid flex-1 grid-cols-2 gap-0.5 rounded-xs p-0.5">
              <ToggleGroupItem value="theme" disabled={!tokens.length} className="h-5.5 rounded-xs text-2xs data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm">Theme</ToggleGroupItem>
              <ToggleGroupItem value="custom" className="h-5.5 rounded-xs text-2xs data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm">Custom</ToggleGroupItem>
            </ToggleGroup>
            <Button variant="ghost" size="icon-xs" onClick={() => setOpen(false)} className="text-muted-foreground rounded-xs" aria-label="Close the picker">
              <X className="size-3.5" />
            </Button>
          </div>
          {mode === "theme" ? (
            <ul className="max-h-44 space-y-px overflow-y-auto" aria-label={`${label}: the theme's colours`}>
              {tokens.map((t) => {
                const on = state.kind === "theme" && !!state.name && t.names.includes(state.name)
                return (
                  <li key={t.name}>
                    <button onClick={() => onPick(t.css)} aria-pressed={on} title={t.names.join(" / ")} className={cn("flex h-6 w-full items-center gap-2 rounded-xs px-1 text-left text-xs", on ? "bg-selection/12 text-foreground" : "hover:bg-accent")}>
                      <span className="size-4 shrink-0 rounded-xs border border-foreground/10" style={{ background: t.value }} />
                      <span className="min-w-0 flex-1 truncate">{t.name}</span>
                      <span className="text-muted-foreground font-mono text-2xs">{t.hex?.slice(1).toUpperCase()}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <label className="relative size-7 shrink-0 cursor-pointer overflow-hidden rounded-xs border" title="Open the colour picker" style={{ background: hex ?? checker }}>
                  <input type="color" aria-label={`${label}: colour picker`} className="absolute inset-0 cursor-pointer opacity-0" value={hex ?? "#000000"} onChange={(e) => onPick(e.target.value)} />
                </label>
                <label className={cn(field, "flex-1")}>
                  <span className="text-muted-foreground font-mono text-2xs">#</span>
                  <Input
                    aria-label={`${label} (hex)`}
                    value={draft ?? hex?.slice(1).toUpperCase() ?? ""}
                    placeholder="RRGGBB"
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={(e) => draft !== null && applyHex(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && applyHex((e.target as HTMLInputElement).value)}
                    className="w-full min-w-0 bg-transparent font-mono text-xs uppercase outline-none h-auto px-0 py-0 border-0 shadow-none focus-visible:ring-0 dark:bg-transparent"
                  />
                </label>
              </div>
              <p className="text-muted-foreground text-2xs leading-snug">A custom colour does not follow the theme (light, dark), and the code lint flags it once it is in the code.</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* ── the tab ── */

export function EditorTab(p: Props) {
  const { project, a11y, manual, picked } = p
  const sw = useSwatches(project)
  // undo: each change is a step back; a run of changes to the same thing (scrubbing, the colour picker) is one step
  const past = useRef<ManualEdit[][]>([])
  const last = useRef<{ key: string; at: number }>({ key: "", at: 0 })
  const [, bump] = useState(0)
  useEffect(() => void (past.current = []), [p.entry.id])
  const commit = (next: ManualEdit[], key = "") => {
    const now = Date.now()
    const run = !!key && key === last.current.key && now - last.current.at < 800
    last.current = { key, at: now }
    if (!run) past.current = [...past.current.slice(-49), manual]
    p.setManual(next)
    bump((n) => n + 1)
  }
  const undo = () => {
    const prev = past.current.pop()
    if (prev) (p.setManual(prev), bump((n) => n + 1))
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z") (e.preventDefault(), undo())
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  const set = (styles: Record<string, string | null>) => picked && commit(applyEdit(manual, { selector: picked.selector, label: picked.label, styles }), `${picked.selector}|${Object.keys(styles).join(",")}`)
  const setText = (text: string | null) => picked && commit(applyEdit(manual, { selector: picked.selector, label: picked.label, text }))
  const own = picked ? manual.find((m) => m.selector === picked.selector) : undefined

  return (
    <div className="text-xs">
      <div className="flex items-start gap-1 border-b px-3 pt-1 pb-2.5">
        <div className="min-w-0 flex-1">
          <EditChecks a11y={a11y} edits={manual.length} hasCode={p.hasCode} openDetails={p.openChecks} />
        </div>
        <Button variant="ghost" size="icon-xs" onClick={undo} disabled={!past.current.length} className={cn("text-muted-foreground rounded-xs", "mt-2")} tooltip="Undo (⌘Z)" aria-label="Undo">
          <Undo2 className="size-3.5" />
        </Button>
      </div>
      {!picked ? (
        <p className="text-muted-foreground flex items-center gap-2 p-4 text-xs">
          <LoaderCircle className="size-3.5 animate-spin" /> Selecting the component…
        </p>
      ) : (
        <Design {...p} picked={picked} own={own} set={set} setText={setText} sw={sw} commit={commit} />
      )}
      <Changes {...p} commit={commit} />
    </div>
  )
}

function Design({ picked, own, set, setText, sw, pick, manual, commit }: Props & { picked: Picked; own?: ManualEdit; set: (s: Record<string, string | null>) => void; setText: (t: string | null) => void; sw: ReturnType<typeof useSwatches>; commit: (next: ManualEdit[], key?: string) => void }) {
  const cs = picked.computed
  const t = parseTranslate(cs.translate)
  const scale = cs.scale && cs.scale !== "none" ? parseFloat(cs.scale) : 1
  const rotate = cs.rotate && cs.rotate !== "none" ? parseFloat(cs.rotate) : 0
  const stroke = (num(cs["border-top-width"]) ?? 0) > 0 && cs["border-top-style"] !== "none"
  const fill = !!toHex(cs["background-color"])
  const hidden = own?.styles.display === "none"
  // a pill's radius is computed as a huge number: it reads as "full"
  const radius = num(cs["border-radius"])
  const flex = /flex|grid/.test(cs.display ?? "")
  const row = /flex/.test(cs.display ?? "") && !cs["flex-direction"]?.startsWith("column")
  const c = picked.contrast
  const aa = c ? (c.large ? 3 : 4.5) : 0

  return (
    <>
      {/* the layer: where it is in the component, and what it is */}
      <div className="border-b px-3 py-2">
        {!!picked.path.length && (
          <nav aria-label="Layers holding it" className="text-muted-foreground mb-1 flex flex-wrap items-center gap-0.5 text-2xs">
            {picked.path.map((n) => (
              <span key={n.selector} className="flex items-center gap-0.5">
                <Button variant="ghost" size="xs" onClick={() => pick(n.selector)} className="max-w-28 truncate" title={`Select ${n.name}`}>
                  {n.name}
                </Button>
                <ChevronRight className="size-3 shrink-0 opacity-60" />
              </span>
            ))}
          </nav>
        )}
        <div className="flex items-center gap-1.5">
          {/^[A-Z]/.test(picked.name) ? <ComponentIcon className="size-3.5 shrink-0 text-primary" /> : picked.text !== undefined ? <Type className="text-muted-foreground size-3.5 shrink-0" /> : <Square className="text-muted-foreground size-3.5 shrink-0" />}
          <span className={cn("min-w-0 flex-1 truncate text-xs font-semibold", /^[A-Z]/.test(picked.name) && "text-primary")} title={picked.label}>
            {picked.name}
            {picked.text !== undefined && <span className="text-muted-foreground font-normal"> · {picked.text.slice(0, 24)}</span>}
          </span>
          <Button variant="ghost" size="icon-xs" onClick={() => set({ display: hidden ? null : "none" })} className="text-muted-foreground rounded-xs" tooltip={hidden ? "Show it" : "Hide it"} aria-label={hidden ? "Show" : "Hide"}>
            {hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          </Button>
          {own && (
            <Button variant="ghost" size="icon-xs" onClick={() => commit(manual.filter((m) => m.selector !== picked.selector))} className="text-muted-foreground rounded-xs" tooltip="Undo every change to this layer" aria-label="Reset this layer">
              <RotateCcw className="size-3.5" />
            </Button>
          )}
        </div>
      </div>

      <Section title="Position and size">
        <div className="grid grid-cols-2 gap-1.5">
          <Num label="X" title="Move across (px)" value={t.x} onCommit={(n) => set({ translate: n || t.y ? `${n}px ${t.y}px` : null })} />
          <Num label="Y" title="Move down (px)" value={t.y} onCommit={(n) => set({ translate: n || t.x ? `${t.x}px ${n}px` : null })} />
          <Num label="W" title="Width (px)" value={num(cs.width)} min={0} onCommit={(n) => set({ width: `${n}px`, "box-sizing": "border-box" })} />
          <Num label="H" title="Height (px)" value={num(cs.height)} min={0} onCommit={(n) => set({ height: `${n}px`, "box-sizing": "border-box" })} />
          <Num icon={<RotateCw className="size-3" />} title="Rotation (degrees)" suffix="°" value={rotate} onCommit={(n) => set({ rotate: n ? `${n}deg` : null })} />
          <Num icon={<Scaling className="size-3" />} title="Scale (%)" suffix="%" value={Math.round(scale * 100)} min={1} onCommit={(n) => set({ scale: n === 100 ? null : String(n / 100) })} />
          <Num icon={<Radius className="size-3" />} title="Corner radius (px; 999 is full)" value={radius !== null && radius >= 999 ? 999 : radius} min={0} onCommit={(n) => set({ "border-radius": `${n}px` })} />
          <Select value="" onValueChange={(v) => fromSelect(v) && set({ "border-radius": `${fromSelect(v)}px` })}>
            <SelectTrigger size="sm" aria-label="Corner radius from the theme" title="The theme's radii" className={cn(field, "text-muted-foreground text-xs outline-none", "data-[size=sm]:h-7")}>
              <SelectValue placeholder="Theme radii…" />
            </SelectTrigger>
            <SelectContent>
              
              {[0, ...sw.radius, 999].map((r) => (
                <SelectItem key={r} value={String(r)}>
                  {r === 999 ? "Full" : `${r}px`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Section>

      <Section
        title="Auto layout"
        action={
          !flex && (
            <Button variant="ghost" size="icon-xs" onClick={() => set({ display: "flex", "flex-direction": "column" })} className="text-muted-foreground rounded-xs" tooltip="Add auto layout: lay out what it holds in a row or a column" aria-label="Add auto layout">
              <Plus className="size-3.5" />
            </Button>
          )
        }
      >
        {flex ? (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              <Segmented
                label="Direction"
                value={row ? "row" : "column"}
                onPick={(v) => set({ display: "flex", "flex-direction": v })}
                options={[
                  { id: "row", icon: <ArrowRight className="size-3.5" />, title: "In a row" },
                  { id: "column", icon: <ArrowDown className="size-3.5" />, title: "In a column" },
                ]}
              />
              <Num label="⇿" title="Gap between items (px)" value={num(cs.gap) ?? 0} min={0} onCommit={(n) => set({ gap: `${n}px` })} />
              <Num label="↔" title="Padding left and right (px)" value={num(cs["padding-left"])} min={0} onCommit={(n) => set({ "padding-left": `${n}px`, "padding-right": `${n}px` })} />
              <Num label="↕" title="Padding top and bottom (px)" value={num(cs["padding-top"])} min={0} onCommit={(n) => set({ "padding-top": `${n}px`, "padding-bottom": `${n}px` })} />
            </div>
            <Segmented
              label="Align items"
              value={(["flex-start", "center", "flex-end", "stretch"].includes(cs["align-items"]) ? cs["align-items"] : cs["align-items"] === "normal" ? "stretch" : null) as "center" | null}
              onPick={(v) => set({ "align-items": v })}
              options={[
                { id: "flex-start", icon: <AlignStartVertical className={cn("size-3.5", !row && "rotate-90")} />, title: "Align to the start" },
                { id: "center", icon: <AlignCenterVertical className={cn("size-3.5", !row && "rotate-90")} />, title: "Align to the centre" },
                { id: "flex-end", icon: <AlignEndVertical className={cn("size-3.5", !row && "rotate-90")} />, title: "Align to the end" },
                { id: "stretch", icon: <StretchVertical className={cn("size-3.5", !row && "rotate-90")} />, title: "Stretch" },
              ]}
            />
          </>
        ) : (
          (num(cs["padding-top"]) || num(cs["padding-left"])) && (
            <div className="grid grid-cols-2 gap-1.5">
              <Num label="↔" title="Padding left and right (px)" value={num(cs["padding-left"])} min={0} onCommit={(n) => set({ "padding-left": `${n}px`, "padding-right": `${n}px` })} />
              <Num label="↕" title="Padding top and bottom (px)" value={num(cs["padding-top"])} min={0} onCommit={(n) => set({ "padding-top": `${n}px`, "padding-bottom": `${n}px` })} />
            </div>
          )
        )}
      </Section>

      <Section title="Layer">
        <div className="flex items-center gap-1.5">
          <input type="range" min={0} max={100} value={Math.round((num(cs.opacity) ?? 1) * 100)} onChange={(e) => set({ opacity: e.target.value === "100" ? null : String(Number(e.target.value) / 100) })} className="min-w-0 flex-1 accent-selection" aria-label="Opacity" />
          <Num label="◐" title="Opacity (%)" suffix="%" className="w-20" value={Math.round((num(cs.opacity) ?? 1) * 100)} min={0} max={100} onCommit={(n) => set({ opacity: n === 100 ? null : String(n / 100) })} />
        </div>
      </Section>

      {picked.text !== undefined && (
        <Section title="Text">
          <Textarea
            key={picked.selector + (own?.text ?? "")}
            defaultValue={picked.text}
            aria-label="Text"
            rows={2}
            onBlur={(e) => e.target.value !== picked.text && setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), (e.target as HTMLTextAreaElement).blur())}
            className="bg-muted/70 w-full resize-y rounded-xs border border-transparent px-1.5 py-1 text-xs outline-none hover:border-border focus:border-selection focus:bg-background"
          />
          {own?.text !== undefined && (
            <Button variant="link" size="inline" onClick={() => setText(null)} className="text-muted-foreground text-2xs underline underline-offset-2">
              Put the original words back
            </Button>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            <Select value={toSelect(cs["font-weight"])} onValueChange={(v) => set({ "font-weight": fromSelect(v) })}>
              <SelectTrigger size="sm" aria-label="Weight" className={cn(field, "text-xs outline-none", "data-[size=sm]:h-7")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[300, 400, 500, 600, 700, 800].map((w) => (
                  <SelectItem key={w} value={String(String(w))}>
                    {{ 300: "Light", 400: "Regular", 500: "Medium", 600: "Semi bold", 700: "Bold", 800: "Extra bold" }[w]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex gap-1">
              <Num label="Aa" title="Font size (px)" value={num(cs["font-size"])} min={1} onCommit={(n) => set({ "font-size": `${n}px` })} className="flex-1" />
              <Select value="" onValueChange={(v) => fromSelect(v) && set({ "font-size": `${fromSelect(v)}px` })}>
                <SelectTrigger size="sm" aria-label="Font size from the type scale" title="The type scale" className={cn(field, "w-7 px-0 text-transparent outline-none", "data-[size=sm]:h-7")}>
                  <SelectValue placeholder="Scale" />
                </SelectTrigger>
                <SelectContent>
                  
                  {sw.type.map((s) => (
                    <SelectItem key={s} value={String(s)} className="text-foreground">
                      {s}px
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Num label="↨" title="Line height (px)" value={num(cs["line-height"])} min={0} onCommit={(n) => set({ "line-height": `${n}px` })} />
            <Num label="|A|" title="Letter spacing (px)" value={num(cs["letter-spacing"]) ?? 0} step={0.1} onCommit={(n) => set({ "letter-spacing": n ? `${n}px` : null })} />
          </div>
          <Segmented
            label="Text alignment"
            value={(cs["text-align"] === "start" ? "left" : cs["text-align"] === "end" ? "right" : cs["text-align"]) as "left"}
            onPick={(v) => set({ "text-align": v })}
            options={[
              { id: "left", icon: <AlignLeft className="size-3.5" />, title: "Align left" },
              { id: "center", icon: <AlignCenter className="size-3.5" />, title: "Align centre" },
              { id: "right", icon: <AlignRight className="size-3.5" />, title: "Align right" },
            ]}
          />
          <Paint label="Text colour" value={cs.color} edited={own?.styles.color} tokens={sw.text} onPick={(v) => set({ color: v })} />
          {c && (
            <p className={cn("text-2xs font-medium tabular-nums", c.ratio >= aa ? "text-success" : "text-danger")} title={`Text ${c.fg} on ${c.bg}`}>
              Contrast {c.ratio.toFixed(2)}:1 · {c.ratio >= aa ? "passes AA" : `fails AA (needs ${aa}:1)`}
            </p>
          )}
        </Section>
      )}

      <Section
        title="Fill"
        action={
          !fill && (
            <Button variant="ghost" size="icon-xs" onClick={() => set({ background: sw.surface[0]?.css ?? "#ffffff" })} className="text-muted-foreground rounded-xs" tooltip="Add a fill" aria-label="Add a fill">
              <Plus className="size-3.5" />
            </Button>
          )
        }
      >
        {fill || own?.styles.background ? <Paint label="Fill" value={cs["background-color"]} edited={own?.styles.background ?? own?.styles["background-color"]} tokens={sw.surface} onPick={(v) => set({ background: v })} onRemove={() => set({ background: "transparent" })} /> : null}
      </Section>

      <Section
        title="Stroke"
        action={
          !stroke && (
            <Button variant="ghost" size="icon-xs" onClick={() => set({ "border-width": "1px", "border-style": "solid", ...(toHex(cs["border-top-color"]) ? {} : { "border-color": sw.border[0]?.css ?? "currentColor" }) })} className="text-muted-foreground rounded-xs" tooltip="Add a stroke" aria-label="Add a stroke">
              <Plus className="size-3.5" />
            </Button>
          )
        }
      >
        {stroke ? (
          <div className="flex items-start gap-1.5">
            <div className="min-w-0 flex-1">
              <Paint label="Stroke" value={cs["border-top-color"]} edited={own?.styles["border-color"]} tokens={sw.border} onPick={(v) => set({ "border-color": v })} onRemove={() => set({ "border-width": "0px", "border-style": "none" })} />
            </div>
            <Num label="≡" title="Stroke weight (px)" className="w-16" value={num(cs["border-top-width"])} min={0} onCommit={(n) => set({ "border-width": `${n}px`, "border-style": n ? "solid" : "none" })} />
          </div>
        ) : null}
      </Section>
    </>
  )
}

/**
 * What the edits did to the checks: the edit layer is checked like any version, and compared with the original.
 * New failures are the edits' doing; failures gone are what they fixed.
 */
function EditChecks({ a11y, edits, hasCode, openDetails }: { a11y?: FrameA11y; edits: number; hasCode: boolean; openDetails: () => void }) {
  const diff = useMemo(() => {
    const fails = (r?: FrameA11y["current"]) => new Map((r?.findings ?? []).filter((f) => f.level === "fail").map((f) => [`${f.check}|${f.what}`, f]))
    const before = fails(a11y?.current)
    const after = fails(a11y?.draft)
    return {
      caused: [...after].filter(([k]) => !before.has(k)).map(([, f]) => f),
      fixed: [...before].filter(([k]) => !after.has(k)).map(([, f]) => f),
      failing: after.size,
    }
  }, [a11y?.current, a11y?.draft])
  if (!a11y?.draft)
    return (
      <p className="text-muted-foreground mt-2 flex items-center gap-1.5 text-xs">
        <LoaderCircle className="size-3.5 animate-spin" /> Checking the edit layer…
      </p>
    )
  return (
    <div className="mt-2 space-y-1.5 text-xs">
      <button onClick={openDetails} className={cn("flex w-full items-center gap-1.5 rounded-xs px-2 py-1 text-left font-medium", diff.failing ? "bg-danger/10 text-danger" : "bg-success/10 text-success")} title="See every check">
        {diff.failing ? <CircleX className="size-3.5" /> : <CircleCheck className="size-3.5" />}
        {diff.failing ? `${diff.failing} failing check${diff.failing > 1 ? "s" : ""}` : "Passes the checks"}
        {!!edits && <span className="text-muted-foreground ml-auto font-normal">{hasCode ? "drafted fix + your edits" : "with your edits"}</span>}
      </button>
      {!!diff.caused.length && (
        <div>
          <p className="font-semibold text-danger">{hasCode ? "Failing now, not in the original" : "Your edits broke"}</p>
          <ul className="mt-0.5 space-y-0.5">
            {diff.caused.slice(0, 5).map((f) => (
              <li key={`${f.check}|${f.what}`} className="flex gap-1.5">
                <CircleX className="mt-0.5 size-3 shrink-0 text-danger" />
                <span>
                  {f.check} {f.value} on {f.what}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!!diff.fixed.length && (
        <div>
          <p className="font-semibold text-success">{hasCode ? "Fixed since the original" : "Your edits fixed"}</p>
          <ul className="mt-0.5 space-y-0.5">
            {diff.fixed.slice(0, 5).map((f) => (
              <li key={`${f.check}|${f.what}`} className="flex gap-1.5">
                <CircleCheck className="mt-0.5 size-3 shrink-0 text-success" />
                <span>
                  {f.check} on {f.what}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** Every changed layer (select one to change it again). Edits are visual: they leave with the decisions, never into the code from here. */
function Changes(p: Props & { commit: (next: ManualEdit[]) => void }) {
  const { manual, commit, picked } = p
  if (!manual.length) return null
  return (
    <Section
      title={`Changes · ${manual.length}`}
      action={
        <Button variant="ghost" size="xs" onClick={async () => (await confirmDialog({ title: `Discard all ${manual.length} changes to ${p.entry.title}?`, action: "Discard", destructive: true })) && commit([])} className="text-muted-foreground hover:text-destructive gap-1 rounded-xs px-1.5 text-2xs" title="Discard every change">
          <Trash2 className="size-3" /> Discard all
        </Button>
      }
    >
      <ul className="space-y-px">
        {manual.map((m) => (
          <li key={m.selector} className={cn("group flex items-start gap-1.5 rounded-xs px-1.5 py-1", picked?.selector === m.selector ? "bg-selection/10" : "hover:bg-accent")}>
            <button onClick={() => p.pick(m.selector)} className="min-w-0 flex-1 text-left">
              <span className="block truncate font-medium">{m.label}</span>
              <span className="text-muted-foreground block truncate text-2xs">{describeEdit(m)}</span>
            </button>
            <Button variant="ghost" size="icon-xs" aria-label={`Undo the changes to ${m.label}`} onClick={() => commit(manual.filter((x) => x.selector !== m.selector))} className="text-muted-foreground hover:text-destructive mt-0.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100">
              <X className="size-3.5" />
            </Button>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-2xs leading-snug">These changes are visual. They are kept with the project and go out with the decisions (Decisions › export or agent brief); nothing here changes the code.</p>
    </Section>
  )
}
