/**
 * What is off the theme, in the Theme entry's panel (ThemeChecks): how many places break it and which parts of it,
 * each part's values and the components that use them (links that fly there), with the canvas zoomed to the tokens
 * they break, marked red. And Autofix (AutofixTheme): one press changes them to the theme's values, by rules and the
 * project's policies, on a separate branch of the app's repo; main is untouched until it is merged. No AI.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { ArrowUpRight, Check, ChevronRight, Crosshair, Undo2, Wand2 } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { chosen } from "./policies"
import { usePolicies } from "./policies-panel"
import { openChanges } from "./changes-menu"
import { useWorkspace, workspaceApi, type WorkspaceChange } from "./workspace"
import { planThemeAlign, usedIn, type DriftItem, type DriftNote } from "./theme-align"
import { componentPages } from "./pages"
import { PART, focusTheme, openEntryOnCanvas, tokenOf, type ThemeFocus } from "./theme-focus"

const code = "font-mono text-[12px]"

const WHAT: Record<string, string> = {
  "theme-type-sizes": "text sizes",
  "theme-radii": "corner radii",
  "theme-colours": "colours",
  "theme-button-corners": "button corners",
}

/**
 * Autofix for what breaks the theme (all of it, or one part): it happens on the canvas at once, in the workspace
 * (workspace.ts), and can be undone; nothing goes to the repo until it is sent from Changes. Each part is its own
 * change, so one can be undone without the others.
 */
export function AutofixTheme({ project, only, label = "Autofix" }: { project: Project; only?: string[]; label?: string }) {
  const id = project.manifest.id
  const { choices } = usePolicies(id)
  const ws = useWorkspace(id)
  const drift = ((project.scan as unknown as { themeDrift?: DriftNote[] }).themeDrift ?? []) as DriftNote[]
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
        <button onClick={fix} disabled={busy} className="flex h-7 items-center gap-1 rounded-md bg-sky-500/10 px-2 text-[12px] font-medium text-sky-700 disabled:opacity-50" title="Changes them to the theme's values on the canvas, now. Nothing goes to the repo until you send it from Changes.">
          <Wand2 className="size-3.5" /> {busy ? "Fixing…" : label}
        </button>
      )}
      {done.length > 0 && !todo.length && (
        <span className="flex items-center gap-1.5 text-[12.5px] text-emerald-700">
          <Check className="size-3.5" /> Fixed on the canvas: {fixed} place{fixed === 1 ? "" : "s"}
          <button onClick={undo} disabled={busy} className="text-muted-foreground hover:text-foreground ml-1 flex items-center gap-1 underline underline-offset-2">
            <Undo2 className="size-3" /> Undo
          </button>
        </span>
      )}
      {err && <span className="basis-full text-[12.5px] text-red-700">{err}</span>}
    </span>
  )
}

const places = (items: DriftItem[]) => items.reduce((n, i) => n + i.count, 0)

/** The tokens a value is about: what it becomes, or the ones it sits between (or is nearest to). */
const tokensOf = (check: string, it: DriftItem) => (it.to ? [it.to] : (it.near ?? [])).map((t) => tokenOf(check, t))

type Fixed = WorkspaceChange | undefined
/** A value fixed on the canvas: its swap is in the part's change. */
const isDone = (fixed: Fixed, it: DriftItem) => !!fixed && !!it.to && fixed.ops.some((o) => o.op === "swap-classes" && o.swaps.some((w) => w.from === it.value))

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
  const fixedHere = ws.changes.filter((c) => c.check && PART[c.check]).reduce((n, c) => n + c.swapped, 0)
  const entries = useMemo(
    () => componentPages(project, []).flatMap((p) => p.sections.flatMap((s) => s.entries)).filter((e) => e.id !== "themes" && !e.id.startsWith("buttons~")),
    [project],
  )
  // leaving the panel leaves the theme as it is
  useEffect(() => () => void focusTheme(null), [])
  const fixedOf = (check?: string) => ws.changes.find((c) => c.check === check)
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
      <section className="rounded-lg border p-3">
        {remaining ? (
          <p className="text-[13px] leading-snug">
            <b className="text-[20px] font-semibold tabular-nums text-red-600">{remaining}</b> place{remaining === 1 ? "" : "s"} in the code {fixedHere ? "still " : ""}break{remaining === 1 ? "s" : ""} the theme{fixedHere ? "" : <>, in <b>{parts.length}</b> of its parts</>}.
          </p>
        ) : (
          <p className="flex items-center gap-1.5 text-[13px] font-medium text-emerald-700">
            <Check className="size-4" /> Nothing on the canvas breaks the theme now.
          </p>
        )}
        {!fixedHere && (
          <p className="text-muted-foreground mt-1 text-[12.5px]">
            Autofix can align <b className="text-foreground tabular-nums">{plan.uses}</b> by rules; <b className="text-foreground tabular-nums">{total - plan.uses}</b> need your choice. Open a part to see it on the theme.
          </p>
        )}
        {fixedHere > 0 && (
          <p className="mt-1.5 text-[12.5px] text-emerald-700">
            <b className="tabular-nums">{fixedHere}</b> fixed on the canvas, not in the repo yet.{" "}
            <button onClick={openChanges} className="font-medium underline underline-offset-2">
              Send them from Changes
            </button>{" "}
            when you are ready.
          </p>
        )}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <AutofixTheme project={project} label="Autofix all" />
          {settle?.(parts.map((p) => p.text))}
        </div>
      </section>
      {ordered.map((p) => (
        <Part key={p.check} note={p} open={open === p.check} onToggle={() => toggle(p.check!)} entries={entries} project={project} settle={settle} />
      ))}
    </div>
  )
}

function Part({ note, open, onToggle, entries, project, settle }: { note: DriftNote; open: boolean; onToggle: () => void; entries: Array<{ id: string; title: string; where?: string }>; project: Project; settle?: (texts: string[]) => ReactNode }) {
  const check = note.check!
  const part = PART[check]
  const items = note.items!
  const [row, setRow] = useState<number | null>(null)
  const [all, setAll] = useState(false)
  const fixed = useWorkspace(project.manifest.id).changes.find((c) => c.check === check)
  const left = items.filter((it) => !isDone(fixed, it)).reduce((n, it) => n + it.count, 0)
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
    <section className={cn("overflow-hidden rounded-lg border", open && (clean ? "border-emerald-300" : "border-red-300"))}>
      <button onClick={onToggle} aria-expanded={open} className={cn("flex w-full items-start gap-2 px-3 py-2.5 text-left", open ? (clean ? "bg-emerald-50" : "bg-red-50") : "hover:bg-accent/50")}>
        <ChevronRight className={cn("text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform", open && "rotate-90")} />
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold">{part.title}</span>
          <span className="text-muted-foreground block text-[12px]">{clean ? "Fixed on the canvas, not in the repo yet." : `${items.length} value${items.length === 1 ? "" : "s"} · ${part.what}`}</span>
        </span>
        {fixed ? (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[12px] font-semibold text-emerald-700" title="Fixed on the canvas, not in the repo yet">
            <Check className="size-3" /> {fixed.swapped}
            {left ? <span className="font-normal text-amber-800">· {left} left</span> : null}
          </span>
        ) : (
          <span className="shrink-0 rounded-full bg-red-500/15 px-2 py-0.5 text-[12px] font-semibold text-red-700 tabular-nums">{places(items)}</span>
        )}
      </button>
      {open && (
        <div className="border-t">
          <p className="text-muted-foreground flex items-center gap-1.5 px-3 pt-2 text-[12px]">
            <Crosshair className={cn("size-3.5", clean ? "text-emerald-600" : "text-red-600")} />
            {clean ? "Its tokens are marked green on the theme: every place now uses them, on the canvas." : fixed ? "Red on the theme: still open. Green: fixed on the canvas." : "Marked in red on the theme. Pick a value to see its token and who uses it."}
          </p>
          <ul className="divide-y">
            {shown.map((it, i) => (
              <ValueRow key={`${it.value}${i}`} item={it} done={isDone(fixed, it)} open={row === i} onPick={() => pick(i)} entries={entries} />
            ))}
          </ul>
          {items.length > 10 && (
            <button onClick={() => setAll(!all)} className="text-muted-foreground hover:text-foreground w-full border-t px-3 py-1.5 text-left text-[12px] underline underline-offset-2">
              {all ? "Show fewer" : `Show ${items.length - 10} more`}
            </button>
          )}
          <div className="flex flex-wrap items-center gap-1.5 border-t px-3 py-2">
            <AutofixTheme project={project} only={[check]} label={`Autofix ${part.title.toLowerCase()}`} />
            {settle?.([note.text])}
          </div>
        </div>
      )}
    </section>
  )
}

function ValueRow({ item: it, open, onPick, entries, done }: { item: DriftItem; open: boolean; onPick: () => void; entries: Array<{ id: string; title: string; where?: string }>; /** fixed on the canvas */ done?: boolean }) {
  const used = useMemo(() => (open ? usedIn(it.at ?? it.files.map((f) => `${f}:0`), entries) : null), [open, it, entries])
  return (
    <li className={cn(open && "bg-red-50/60")}>
      <button onClick={onPick} aria-expanded={open} className="hover:bg-accent/40 flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px]">
        {done && <Check className="size-3.5 shrink-0 text-emerald-600" aria-label="Fixed on the canvas" />}
        <code className={cn(code, "min-w-0 truncate", done && "text-muted-foreground line-through")}>{it.label ? `“${it.label}”` : it.value}</code>
        <span className="text-muted-foreground shrink-0 tabular-nums">×{it.count}</span>
        <span className="ml-auto flex shrink-0 items-center gap-1">
          {it.to ? (
            <>
              <span className="text-muted-foreground" title={it.halfway ? `Halfway between ${it.halfway.join(" and ")}: the larger` : undefined}>
                {it.halfway ? "↑" : "→"}
              </span>
              <code className={cn(code, "rounded bg-emerald-500/10 px-1 text-emerald-800")}>{it.to}</code>
            </>
          ) : (
            <span className="rounded bg-amber-500/15 px-1.5 text-[11.5px] font-medium text-amber-800">{it.near?.length === 2 ? `${it.near[0]} or ${it.near[1]}?` : "your choice"}</span>
          )}
        </span>
      </button>
      {open && used && (
        <div className="space-y-1.5 px-3 pb-2.5">
          {!it.to && <p className="text-[12px] text-amber-800">{it.why}</p>}
          {it.halfway && (
            <p className="text-muted-foreground text-[12px]">
              Exactly halfway between <code className={code}>{it.halfway[0]}</code> and <code className={code}>{it.halfway[1]}</code>: it goes to the larger, <code className={code}>{it.to}</code>.
            </p>
          )}
          {it.label && <p className="text-muted-foreground text-[12px]">Its corners are <code className={code}>{it.value}</code>.</p>}
          <p className="text-muted-foreground text-[12px]">Used in</p>
          <div className="flex flex-wrap gap-1.5">
            {used.components.map((c) => (
              <button key={c.id} onClick={() => openEntryOnCanvas(c.id)} className="hover:bg-accent flex h-6 items-center gap-1 rounded-md border px-1.5 text-[12px] font-medium" title={`Fly to ${c.title} on the canvas`}>
                {c.title}
                <span className="text-muted-foreground tabular-nums">×{c.count}</span>
                <ArrowUpRight className="text-muted-foreground size-3" />
              </button>
            ))}
            {used.files.map((f) => (
              <span key={f.file} className="text-muted-foreground flex h-6 items-center rounded-md border border-dashed px-1.5 font-mono text-[11px]" title="A file the canvas shows no component of">
                {f.file.split("/").pop()} ×{f.count}
              </span>
            ))}
          </div>
        </div>
      )}
    </li>
  )
}
