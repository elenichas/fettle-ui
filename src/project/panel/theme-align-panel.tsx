/**
 * What is off the theme, in the Theme entry's panel (ThemeChecks): how many places break it and which parts of it,
 * each part's values and the components that use them (links that fly there), with the canvas zoomed to the tokens
 * they break, marked red. And Autofix (AutofixTheme): one press changes them to the theme's values, by rules and the
 * project's policies, on a separate branch of the app's repo; main is untouched until it is merged. No AI.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { ArrowUpRight, Check, ChevronRight, Undo2, Wand2 } from "lucide-react"
import type { Project } from "@/projects"
import type { Entry } from "../model/types"
import { scopeOf } from "../fixes/scope"
import { ROUTE } from "../fixes/issues"
import { cn } from "@/lib/utils"
import { chosen } from "../fixes/policies"
import { usePolicies } from "./policies-panel"
import { openSend } from "../model/outbox"
import { useWorkspace, workspaceApi, workspaceOf, type WorkspaceChange } from "../model/workspace"
import { closest, colourIn, hueName, rgbOf } from "../fixes/colour"
import { planThemeAlign, usedIn, type DriftItem, type DriftNote, type SwapOp } from "../fixes/theme-align"
import { componentPages, themeDriftNow } from "../canvases/components/pages"
import { builtFrom } from "../canvases/flows/flows"
import { projectPath } from "../shell/routes"
import { useNavigate } from "react-router"
import { useDraftCodes } from "../model/draft-codes"
import { PART, focusTheme, openEntryOnCanvas, placeOnCanvas, tokenOf, type ThemeFocus } from "../fixes/theme-focus"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"

const code = "font-mono text-xs"

const WHAT: Record<string, string> = {
  "theme-type-sizes": "text sizes",
  "theme-radii": "corner radii",
  "theme-colours": "colours",
  "theme-button-corners": "button corners",
}

/**
 * Autofix for what breaks the theme (all of it, or one part): it happens on the canvas at once, in the workspace
 * (workspace.ts), and can be undone; nothing goes to the repo until it is sent (Send to repo). Each part is its own
 * change, so one can be undone without the others.
 */
export function AutofixTheme({ project, only, label = "Autofix" }: { project: Project; only?: string[]; label?: string }) {
  const id = project.manifest.id
  const { choices } = usePolicies(id)
  const ws = useWorkspace(id)
  // what is still open: a value a component's or a screen's fix already took care of is not the Theme's to fix again
  const fixCodes = useDraftCodes(id)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const drift = useMemo(() => themeDriftNow(project) as DriftNote[], [project, fixCodes])
  const checks = (only ?? drift.map((n) => n.check ?? "")).filter((c) => PART[c])
  const plans = useMemo(() => checks.map((check) => ({ check, plan: planThemeAlign(drift, (p) => chosen(choices, p), [check]) })).filter((x) => x.plan.uses), [drift, choices, checks.join()])
  const done = ws.changes.filter((c) => c.check && checks.includes(c.check))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const todo = plans.filter((x) => !done.some((c) => c.check === x.check))

  const fix = async () => {
    setBusy(true)
    setErr(null)
    try {
      for (const { check, plan } of todo) await workspaceApi.change(id, { title: `${PART[check].title}: ${WHAT[check]} to the theme's values`, check, ops: plan.ops })
    } catch (e) {
      setErr(String((e as Error).message))
    } finally {
      setBusy(false)
    }
  }
  const undo = async () => {
    setBusy(true)
    try {
      for (const c of done) await workspaceApi.undo(id, c.id)
    } finally {
      setBusy(false)
    }
  }
  const fixed = done.reduce((n, c) => n + c.swapped, 0)
  return (
    <span className="contents">
      {todo.length > 0 && (
        <Button variant="ghost" size="xs" onClick={fix} disabled={busy} className={ROUTE.autofix.className} title="Changes them to the theme's values on the canvas, now. Nothing goes to the repo until you send it (Send to repo).">
          <Wand2 className="size-3" /> {busy ? "Fixing…" : label}
        </Button>
      )}
      {done.length > 0 && !todo.length && (
        <Button variant="quiet" size="xs" onClick={undo} disabled={busy} className="hover:bg-accent text-muted-foreground hover:text-foreground flex h-6 items-center rounded-md border px-2 text-xs font-medium" title={`Take back what Autofix changed here: ${fixed} place${fixed === 1 ? "" : "s"} go back to what the repo has`}>
          <Undo2 className="size-3" /> Undo
        </Button>
      )}
      {err && <span className="basis-full text-xs text-danger">{err}</span>}
    </span>
  )
}

const places = (items: DriftItem[]) => items.reduce((n, i) => n + i.count, 0)

/** The tokens a value is about: what it becomes, or the ones it sits between (or is nearest to). */
const tokensOf = (check: string, it: DriftItem) => (it.to ? [it.to] : (it.near ?? [])).map((t) => tokenOf(check, t))

/** The changes made on the canvas for a part: its Autofix, and choices made value by value ("theme-colours:…"). */
type Fixed = WorkspaceChange[]
const fixesFor = (changes: WorkspaceChange[], check: string): Fixed => changes.filter((c) => c.check === check || c.check?.startsWith(`${check}:`))
/** The change that fixed a value on the canvas: its class was swapped for the theme's. */
const fixOf = (fixed: Fixed, it: DriftItem) => fixed.find((c) => c.ops.some((o) => o.op === "swap-classes" && o.swaps.some((w) => w.from === it.value)))
const isDone = (fixed: Fixed, it: DriftItem) => !!fixOf(fixed, it)

/**
 * The focus for a whole part: every token its values go to, each with how many places go there. Red while any of
 * them is open; green once all of them are fixed on the canvas.
 */
function partFocus(check: string, items: DriftItem[], fixed: Fixed): ThemeFocus {
  const n = new Map<string, { count: number; open: boolean }>()
  for (const it of items)
    for (const t of tokensOf(check, it)) {
      const was = n.get(t) ?? { count: 0, open: false }
      n.set(t, { count: was.count + it.count, open: was.open || !isDone(fixed, it) })
    }
  return { section: PART[check].section, tokens: [...n].map(([name, v]) => ({ name, note: v.open ? `${v.count}×` : `✓ ${v.count}`, fixed: !v.open })) }
}
const valueFocus = (check: string, it: DriftItem, fixed: Fixed): ThemeFocus => ({
  section: PART[check].section,
  tokens: tokensOf(check, it).map((name) => (isDone(fixed, it) ? { name, note: `✓ ${it.count}`, fixed: true } : { name, note: it.to ? `${it.count}×` : "?" })),
})

/**
 * The Theme entry's Checks: the source of truth (the theme, on the canvas), who breaks it (each part's values and the
 * components that use them) and how to fix it (Autofix, or a person's choice where the rules cannot say).
 */
export function ThemeChecks({ project, notes, settle }: { project: Project; notes: DriftNote[]; settle?: (texts: string[]) => ReactNode }) {
  const [open, setOpen] = useState<string | null>(null)
  const { choices } = usePolicies(project.manifest.id)
  const parts = notes.filter((n) => n.check && PART[n.check] && n.items?.length)
  const total = parts.reduce((n, p) => n + places(p.items!), 0)
  const plan = useMemo(() => planThemeAlign(parts, (p) => chosen(choices, p)), [parts, choices])
  const ws = useWorkspace(project.manifest.id)
  const fixedHere = ws.changes.filter((c) => c.check && PART[c.check.split(":")[0]]).reduce((n, c) => n + c.swapped, 0)
  const entries = useMemo(
    () => componentPages(project, []).flatMap((p) => p.sections.flatMap((s) => s.entries)).filter((e) => e.id !== "themes" && !e.id.startsWith("buttons~")),
    [project],
  )
  // leaving the panel leaves the theme as it is
  useEffect(() => () => void focusTheme(null), [])
  const fixedOf = (check?: string) => fixesFor(ws.changes, check ?? "")
  const left = (p: DriftNote) => p.items!.filter((it) => !isDone(fixedOf(p.check), it)).reduce((n, it) => n + it.count, 0)
  const remaining = parts.reduce((n, p) => n + left(p), 0)
  // what is still open first; parts fixed on the canvas after
  const ordered = [...parts].sort((a, b) => Number(left(a) === 0) - Number(left(b) === 0))
  const toggle = (check: string) => {
    const next = open === check ? null : check
    setOpen(next)
    if (!next) focusTheme(null)
  }
  return (
    <div className="space-y-3">
      <section className="space-y-1 rounded-lg border p-3">
        {remaining ? (
          <p className="text-ui leading-snug">
            <b className="text-xl font-semibold tabular-nums text-danger">{remaining}</b> place{remaining === 1 ? "" : "s"} in the code {fixedHere ? "still " : ""}break{remaining === 1 ? "s" : ""} the theme{fixedHere ? "" : <>, in <b>{parts.length}</b> of its parts</>}.
          </p>
        ) : (
          <p className="flex items-center gap-1.5 text-ui leading-snug font-medium text-success">
            <Check className="size-4 shrink-0" /> Nothing on the canvas breaks the theme now.
          </p>
        )}
        <p className="text-muted-foreground text-xs leading-snug">
          {fixedHere ? (
            <>
              <b className="text-foreground tabular-nums">{fixedHere}</b> place{fixedHere === 1 ? "" : "s"} fixed on the canvas, not in the repo yet.
            </>
          ) : !remaining ? (
            "What was open is fixed where it is written, on its components and screens. Nothing is in the repo until you send."
          ) : (
            <>
              Autofix can align <b className="text-foreground tabular-nums">{plan.uses}</b> by rules; <b className="text-foreground tabular-nums">{total - plan.uses}</b> need your choice. Open a part to see it on the theme.
            </>
          )}
        </p>
        {remaining > 0 && (
          <p className="text-muted-foreground text-xs leading-snug">
            Under each value, <span className="text-foreground">×N</span> is how many times it is written in that component or screen. A fix in a <span className="text-foreground">component</span> reaches every screen that shows it; on a <span className="text-foreground">screen</span>, that screen only.
          </p>
        )}
        {/* one row: where the fixes go (left), what can be done here (right) */}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          {fixedHere > 0 && (
            <Button variant="link" size="inline" onClick={openSend} className="text-xs">
              Open Send to repo
            </Button>
          )}
          <span className="ml-auto flex items-center gap-2">
            {remaining > 0 && settle?.(parts.filter((p) => left(p) > 0).map((p) => p.text))}
            <AutofixTheme project={project} label="Autofix all" />
          </span>
        </div>
      </section>
      {ordered.map((p) => (
        <Part key={p.check} note={p} open={open === p.check} onToggle={() => toggle(p.check!)} entries={entries} project={project} settle={settle} />
      ))}
    </div>
  )
}

function Part({ note, open, onToggle, entries, project, settle }: { note: DriftNote; open: boolean; onToggle: () => void; entries: Entry[]; project: Project; settle?: (texts: string[]) => ReactNode }) {
  const check = note.check!
  const part = PART[check]
  const items = note.items!
  const [row, setRow] = useState<number | null>(null)
  const [all, setAll] = useState(false)
  const changes = useWorkspace(project.manifest.id).changes
  const fixed = useMemo(() => fixesFor(changes, check), [changes, check])
  const left = items.filter((it) => !isDone(fixed, it)).reduce((n, it) => n + it.count, 0)
  const done = places(items) - left
  const clean = !left
  // open: the theme shows this part, and again whenever it is fixed or undone
  useEffect(() => {
    if (open) focusTheme(row === null ? partFocus(check, items, fixed) : valueFocus(check, items[row], fixed))
  }, [open, fixed]) // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (i: number) => {
    const next = row === i ? null : i
    setRow(next)
    focusTheme(next === null ? partFocus(check, items, fixed) : valueFocus(check, items[i], fixed))
  }
  const shown = all ? items : items.slice(0, 10)
  return (
    <section className={cn("overflow-hidden rounded-lg border", open && (clean ? "border-success/40" : "border-danger/40"))}>
      <button onClick={onToggle} aria-expanded={open} className={cn("flex w-full items-start gap-2 px-3 py-2.5 text-left", open ? (clean ? "bg-success/5" : "bg-danger/5") : "hover:bg-accent/50")}>
        <ChevronRight className={cn("text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform", open && "rotate-90")} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{part.title}</span>
          <span className="text-muted-foreground block text-xs">{clean ? "Fixed on the canvas, not in the repo yet." : `${items.length} value${items.length === 1 ? "" : "s"} · ${part.what}`}</span>
        </span>
        {done ? (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold text-success" title="Fixed on the canvas, not in the repo yet">
            <Check className="size-3" /> {done}
            {left ? <span className="font-normal text-warning">· {left} left</span> : null}
          </span>
        ) : (
          <Badge variant="danger" className="shrink-0 tabular-nums">{places(items)}</Badge>
        )}
      </button>
      {open && (
        <div className="border-t">
          <ul className="divide-y">
            {shown.map((it, i) => (
              <ValueRow key={`${it.value}${i}`} item={it} check={check} items={items} project={project} fix={fixOf(fixed, it)} done={isDone(fixed, it)} open={row === i} onPick={() => pick(i)} entries={entries} />
            ))}
          </ul>
          {items.length > 10 && (
            <button onClick={() => setAll(!all)} className="text-muted-foreground hover:text-foreground w-full border-t px-3 py-1.5 text-left text-xs underline underline-offset-2">
              {all ? "Show fewer" : `Show ${items.length - 10} more`}
            </button>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t px-3 py-2">
            {!clean && settle?.([note.text])}
            <AutofixTheme project={project} only={[check]} label={items.length > 1 ? "Autofix all" : "Autofix"} />
          </div>
        </div>
      )}
    </section>
  )
}

function ValueRow({ item: it, open, onPick, entries, done, fix, check, items, project }: { item: DriftItem; open: boolean; onPick: () => void; entries: Entry[]; /** fixed on the canvas */ done?: boolean; fix?: WorkspaceChange; check: string; items: DriftItem[]; project: Project }) {
  const known = (project.scan as unknown as { components?: Array<{ name: string; file: string; line: number }> }).components
  const all = useMemo(() => usedIn(it.at ?? it.files.map((f) => `${f}:0`), entries, known), [it, entries, known])
  // a component the app draws as a whole screen of a user flow, or as the frame around such screens, is on the canvas
  // as the app draws it, on Journeys: it links to the first flow screen it draws
  const used = useMemo(() => {
    const screenOf = (name: string) => {
      const made = builtFrom(project, name)
      // the screen that is this component, else the first one it holds (the frame around a flow's screens)
      const fits = (is: (c: string) => boolean) => {
        for (const f of project.flows) for (const x of f.screens) if (x.component && is(x.component)) return { flow: f.title, screen: x.title, at: `${f.id}/${x.id}` }
        return null
      }
      return fits((c) => c === name) ?? fits((c) => made.has(c))
    }
    // only those with no card of their own: a library component that is also a flow screen keeps its card
    const inFlows = all.unplaced
      .map((c) => ({ name: c.name, count: c.count, on: screenOf(c.name) }))
      .filter((c): c is { name: string; count: number; on: NonNullable<ReturnType<typeof screenOf>> } => !!c.on)
    const flow = new Set(inFlows.map((c) => c.name))
    return { ...all, inFlows, unplaced: all.unplaced.filter((c) => !flow.has(c.name)) }
  }, [all, project])
  const navigate = useNavigate()
  const openScreen = (at: string) => {
    navigate(`${projectPath(project.manifest.id, "journeys")}?s=${encodeURIComponent(at)}`)
    // the canvas reads what to select from the address when it changes by Back or Forward: say it changed
    window.dispatchEvent(new PopStateEvent("popstate"))
  }
  // what a person chose for it on the canvas (another theme colour, or one added to the theme)
  const swappedTo = fix?.ops.flatMap((o) => (o.op === "swap-classes" ? o.swaps : [])).find((w) => w.from === it.value)?.to
  return (
    <li className={cn(open && "bg-danger/5")}>
      <button onClick={onPick} aria-expanded={open} className="hover:bg-accent/40 flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs">
        {done && <Check className="size-3.5 shrink-0 text-success" aria-label="Fixed on the canvas" />}
        {check === "theme-colours" && <Swatch colour={colourIn(it.value)} />}
        <code className={cn(code, "min-w-0 truncate", done && "text-muted-foreground line-through")}>{it.label ? `“${it.label}”` : it.value}</code>
        <span className="flex shrink-0 items-center gap-1">
          {done && !it.to && swappedTo ? (
            <>
              <span className="text-muted-foreground">→</span>
              {check === "theme-colours" && <Swatch colour={themeColour(project, swappedTo)} />}
              <code className={cn(code, "rounded bg-success/10 px-1 text-success")}>{swappedTo}</code>
            </>
          ) : it.to ? (
            <>
              <span className="text-muted-foreground" title={it.halfway ? `Halfway between ${it.halfway.join(" and ")}: the larger` : undefined}>
                {it.halfway ? "↑" : "→"}
              </span>
              {check === "theme-colours" && <Swatch colour={themeColour(project, it.to)} />}
              <code className={cn(code, "rounded bg-success/10 px-1 text-success")}>{it.to}</code>
            </>
          ) : (
            <Badge variant="warning" className="px-1.5">{it.near?.length === 2 ? `${it.near[0]} or ${it.near[1]}?` : "your choice"}</Badge>
          )}
        </span>
        <span className="text-muted-foreground ml-auto shrink-0 tabular-nums" title={`Used ${it.count} time${it.count === 1 ? "" : "s"}`}>×{it.count}</span>
      </button>
      {(!done || open) && (
        <div className="space-y-1.5 px-3 pb-2.5">
          {!it.to && !done && !(check === "theme-colours" && colourIn(it.value)) && <p className="text-xs text-warning">{it.why}</p>}
          {it.halfway && (
            <p className="text-muted-foreground text-xs">
              Exactly halfway between <code className={code}>{it.halfway[0]}</code> and <code className={code}>{it.halfway[1]}</code>: it goes to the larger, <code className={code}>{it.to}</code>.
            </p>
          )}
          {it.label && <p className="text-muted-foreground text-xs">Its corners are <code className={code}>{it.value}</code>.</p>}
          {open && check === "theme-colours" && colourIn(it.value) && <ColourChoice project={project} item={it} items={items} fix={fix} />}
          {used.components.length > 0 && (
            <UsedGroup label="Components" count={used.components.length}>
              {used.components.map((c) => {
                const e = entries.find((x) => x.id === c.id)
                const on = e ? (scopeOf(project, e)?.screens ?? []) : []
                return (
                  <UsedRow key={c.id} name={c.title} count={c.count} onClick={() => openEntryOnCanvas(c.id)} title={`Written ${c.count} time${c.count === 1 ? "" : "s"} in ${c.title}. Go to it on the canvas${on.length ? `. Shown on ${on.join(", ")}` : ""}`} />
                )
              })}
            </UsedGroup>
          )}
          {used.screens.length > 0 && (
            <UsedGroup label="Screens" count={used.screens.length}>
              {used.screens.map((c) => (
                <UsedRow key={c.id} name={c.title} count={c.count} onClick={() => openEntryOnCanvas(c.id)} title={`Written ${c.count} time${c.count === 1 ? "" : "s"} on the ${c.title} screen. Go to it on the canvas`} />
              ))}
            </UsedGroup>
          )}
          {used.inFlows.length > 0 && (
            <UsedGroup label="Screens in user flows" count={used.inFlows.length}>
              {used.inFlows.map((c) => (
                <UsedRow key={c.name} name={c.name} count={c.count} onClick={() => openScreen(c.on.at)} title={`Written ${c.count} time${c.count === 1 ? "" : "s"} in ${c.name}, which the app draws as a whole screen: go to ${c.on.flow} · ${c.on.screen} on Journeys`} />
              ))}
            </UsedGroup>
          )}
          {used.unplaced.length + used.files.length > 0 && (
            <UsedGroup label="Not on the canvas yet · click to add" count={used.unplaced.length + used.files.length}>
              {used.unplaced.map((c) => (
                <UsedRow key={`${c.file}~${c.name}`} name={c.name} count={c.count} dashed onClick={() => placeOnCanvas(c)} title={`Written ${c.count} time${c.count === 1 ? "" : "s"} in ${c.name} (${c.file}), which the canvas does not show yet: add it to the Components page and go to it`} />
              ))}
              {used.files.map((f) => (
                <UsedRow key={f.file} name={f.file.split("/").pop()!} count={f.count} mono title="A file the canvas shows no component of" />
              ))}
            </UsedGroup>
          )}
        </div>
      )}
    </li>
  )
}

/** One kind of place a value is used (components, screens, not on the canvas): a heading with how many, then the places wrapped densely, the most uses first; a long list shows the first few. */
function UsedGroup({ label, count, children }: { label: string; count: number; children: ReactNode[] }) {
  const [all, setAll] = useState(false)
  const FEW = 8
  return (
    <div className="pt-1">
      <p className="text-muted-foreground flex items-baseline gap-1.5 pb-1 text-2xs font-medium uppercase tracking-wide">
        {label} <span className="tabular-nums">{count}</span>
      </p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {all ? children : children.slice(0, FEW)}
        {children.length > FEW && (
          <button onClick={() => setAll(!all)} className="text-muted-foreground hover:text-foreground text-xs">
            {all ? "Show fewer" : `+${children.length - FEW} more`}
          </button>
        )}
      </div>
    </div>
  )
}

/** A place a value is used: its name as a link (goes there on the canvas), how many times, and a short note. */
function UsedRow({ name, count, title, onClick, dashed, mono, children }: { name: string; count: number; title: string; onClick?: () => void; dashed?: boolean; mono?: boolean; children?: ReactNode }) {
  const tail = (
    <span className="text-muted-foreground tabular-nums">
      ×{count}
      {children ? <> · {children}</> : null}
    </span>
  )
  if (!onClick)
    return (
      <span title={title} className="text-muted-foreground flex items-center gap-1 text-xs">
        <span className={cn(mono && "font-mono text-2xs")}>{name}</span> ×{count}
      </span>
    )
  return (
    <Button variant="link" size="inline" title={title} onClick={onClick} className="text-xs no-underline hover:no-underline">
      <span className={cn("underline underline-offset-2", dashed && "decoration-dashed")}>{name}</span>
      {tail}
      <ArrowUpRight className="text-muted-foreground size-3" />
    </Button>
  )
}

/** A class's colour part: bg-[#ff0000]/50 → prefix "bg", alpha "/50". */
const partsOf = (cls: string) => cls.match(/^([a-z]+)-.+?(\/\d+)?$/) ?? []
/** The word for a role, to name a token by: bg-… is a surface, text-… ink, border-… a line. */
const ROLE: Record<string, string> = { bg: "surface", text: "ink", border: "line", ring: "line", outline: "line", fill: "fill", stroke: "line", from: "surface", via: "surface", to: "surface" }

/**
 * A colour typed by hand: compare it with the theme's closest colour, then use that one, or make this colour part
 * of the theme under a name (its uses switch to the new token). Either happens on the canvas, and can be undone.
 */
function ColourChoice({ project, item: it, items, fix }: { project: Project; item: DriftItem; items: DriftItem[]; fix?: WorkspaceChange }) {
  const id = project.manifest.id
  const css = colourIn(it.value)!
  const rgb = useMemo(() => rgbOf(css), [css])
  const theme = (project.scan as unknown as { theme?: { colours: { palette: Array<{ name: string; value: string; class?: boolean }> } }; tokens?: Array<{ name: string }> })
  const added = workspaceOf(id).changes.flatMap((c) => c.ops).filter((o): o is Extract<typeof o, { op: "add-token" }> => o.op === "add-token")
  const palette = [...(theme.theme?.colours.palette ?? []).filter((p) => p.class !== false), ...added.map((a) => ({ name: a.name, value: a.value }))]
  const near = rgb ? closest(rgb, palette) : null
  const [, prefix = "", alpha = ""] = partsOf(it.value)
  const taken = new Set([...(theme.tokens ?? []).map((t) => t.name), ...added.map((a) => a.name)])
  const suggest = () => {
    const base = `${ROLE[prefix] ?? "colour"}-${rgb ? hueName(rgb) : "custom"}`
    let name = base
    for (let n = 2; taken.has(name); n++) name = `${base}-${n}`
    return name
  }
  const [naming, setNaming] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const swaps = (list: DriftItem[], to: (x: DriftItem) => string) => {
    const ops: SwapOp[] = []
    for (const x of list) for (const f of x.files) ops.push({ op: "swap-classes", file: f, swaps: [{ from: x.value, to: to(x) }] })
    return ops
  }
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true)
    setErr(null)
    try {
      await f()
      setNaming(null)
    } catch (e) {
      setErr(String((e as Error).message))
    } finally {
      setBusy(false)
    }
  }
  const useToken = (name: string) => run(() => workspaceApi.change(id, { title: `Palette: ${it.value} → ${prefix}-${name}${alpha}`, check: `theme-colours:${it.value}`, ops: swaps([it], () => `${prefix}-${name}${alpha}`) }))
  const [route, setRoute] = useState<"theme" | "keep" | "new" | null>(null)
  // a new colour starts from this one, so it can be nudged rather than picked from nothing
  const [other, setOther] = useState(() => (rgb ? `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}` : "#888888"))
  const add = (e: React.FormEvent) => (e.preventDefault(), void addToTheme((naming ?? "").trim(), route === "new" ? other : css))
  const open = (r: "keep" | "new") => (setRoute(r), setNaming(suggest()), setErr(null))
  const addToTheme = (name: string, value: string = css) => {
    if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name)) return setErr("A name in lower case, words joined by dashes: surface-panel.")
    if (taken.has(name)) return setErr(`The theme already has --${name}.`)
    // every value in this part that is the same colour uses the new token too, whatever it colours
    const same = items.filter((x) => {
      const c = colourIn(x.value)
      const q = c ? rgbOf(c) : null
      return q && rgb && q.every((v, i) => v === rgb[i])
    })
    const css_ = (project.config as { css?: string }).css
    if (!css_) return setErr("The project names no stylesheet for its theme (config.json, css).")
    return run(() =>
      workspaceApi.change(id, {
        title: `Palette: added --${name} (${value})`,
        check: `theme-colours:+${name}`,
        ops: [{ op: "add-token", file: css_, name, value }, ...swaps(same, (x) => `${partsOf(x.value)[1]}-${name}${partsOf(x.value)[2] ?? ""}`)],
      }),
    )
  }
  if (fix)
    return (
      <p className="flex items-center gap-1.5 text-xs text-success">
        <Check className="size-3.5" /> {fix.title.replace(/^Palette: /, "")}, on the canvas.
        <Button variant="link-quiet" size="inline" onClick={() => run(() => workspaceApi.undo(id, fix.id))} disabled={busy}>
          <Undo2 className="size-3" /> Undo
        </Button>
      </p>
    )
  const close = near && near.distance < 10
  const step = "flex w-full items-start gap-2 rounded px-1.5 py-1 text-left text-xs hover:bg-accent/50"
  const num = (n: number) => <span className="text-muted-foreground mt-px w-3 shrink-0 tabular-nums">{n}</span>
  return (
    <div className="space-y-1 rounded-md border bg-card p-2">
      <p className="flex items-center gap-1.5 pb-1 text-xs">
        <span className="size-4 shrink-0 rounded border border-foreground/15" style={{ background: css }} />
        <span>
          Typed by hand: <code className={code}>{css}</code>. Make it a theme colour:
        </span>
      </p>
      {/* 1: the theme's closest colour, or any other one of the theme's */}
      <div className={cn("rounded", route === "theme" && "bg-accent/30")}>
        <div className="flex items-start gap-2 px-1.5 py-1 text-xs">
          {num(1)}
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Replace it with a theme colour</span>
            {near && (
              <span className="mt-1 flex flex-wrap items-center gap-1.5">
                <Button variant="outline" size="compact" onClick={() => useToken(near.name)} disabled={busy} className="text-xs" title={`The theme's closest colour (${near.distance < 3 ? "looks the same" : close ? "slightly different" : "visibly different"}): replace ${it.value} with ${prefix}-${near.name}${alpha}, on the canvas`}>
                  <span className="size-3.5 rounded-sm border border-foreground/15" style={{ background: near.value }} />
                  {near.name}
                </Button>
              </span>
            )}
            {route === "theme" ? (
              <span className="mt-1.5 flex flex-wrap gap-1">
                {palette.map((t) => (
                  <button key={t.name} onClick={() => useToken(t.name)} disabled={busy} title={`Use ${t.name} (${t.value})`} className="size-5 rounded border border-foreground/15 ring-ring hover:ring-2" style={{ background: t.value }} aria-label={`Use ${t.name}`} />
                ))}
              </span>
            ) : (
              <Button variant="link" size="inline" onClick={() => setRoute("theme")} className="mt-1 text-xs">
                Pick another theme colour
              </Button>
            )}
          </span>
        </div>
      </div>
      {/* 2 and 3: keep it, or pick any colour, and add it to the theme under a name */}
      {(["keep", "new"] as const).map((r, i) =>
        route === r ? (
          <form key={r} onSubmit={add} className="space-y-1.5 rounded bg-accent/30 px-1.5 py-1 text-xs">
            <span className="flex items-start gap-2">
              {num(i + 2)}
              <span className="min-w-0 flex-1 space-y-1.5">
                <span className="block font-medium">{r === "keep" ? "Keep this colour, add it to the theme" : "Choose a new colour, add it to the theme"}</span>
                <span className="flex items-center gap-1.5 font-mono">
                  {r === "keep" ? (
                    <span className="size-7 shrink-0 rounded border border-foreground/15" style={{ background: css }} />
                  ) : (
                    <input type="color" value={other} onChange={(e) => setOther(e.target.value)} className="size-7 shrink-0 cursor-pointer rounded border bg-transparent p-0.5" aria-label="The new colour" />
                  )}
                  --
                  <Input autoFocus value={naming ?? ""} onChange={(e) => setNaming(e.target.value)} className="h-7 min-w-0 flex-1 px-1.5" aria-label="Its token name" />
                </span>
                <span className="text-muted-foreground block">
                  Its places use <code className={code}>{prefix}-{naming || "…"}</code>, added to {(project.config as { css?: string }).css ?? "the theme"}.
                </span>
                <span className="flex gap-1.5">
                  <Button size="compact" type="submit" disabled={busy || !naming?.trim()} className="text-xs">
                    Add to the theme
                  </Button>
                  <Button variant="quiet" size="compact" type="button" onClick={() => (setRoute(null), setNaming(null))} className="px-1.5 text-xs">
                    Cancel
                  </Button>
                </span>
              </span>
            </span>
          </form>
        ) : (
          <button key={r} onClick={() => open(r)} disabled={busy} className={step}>
            {num(i + 2)}
            <span className="font-medium">{r === "keep" ? "Keep this colour, add it to the theme…" : "Choose a new colour, add it to the theme…"}</span>
          </button>
        ),
      )}
      {err && <p className="text-xs text-danger">{err}</p>}
    </div>
  )
}

/** A small box of a colour, so it can be seen before deciding (nothing when the colour is not known). */
function Swatch({ colour }: { colour: string | null | undefined }) {
  if (!colour) return null
  return <span className="size-4 shrink-0 rounded border border-foreground/15" style={{ background: colour }} title={colour} aria-hidden="true" />
}

/** The colour a theme class paints (text-ink-3 → the palette's ink-3), including colours added on the canvas. */
function themeColour(project: Project, cls: string): string | null {
  const name = tokenOf("theme-colours", cls)
  const palette = (project.scan as unknown as { theme?: { colours: { palette: Array<{ name: string; value: string }> } } }).theme?.colours.palette ?? []
  const added = workspaceOf(project.manifest.id).changes.flatMap((c) => c.ops).flatMap((o) => (o.op === "add-token" ? [{ name: o.name, value: o.value }] : []))
  return [...palette, ...added].find((p) => p.name === name)?.value ?? null
}
