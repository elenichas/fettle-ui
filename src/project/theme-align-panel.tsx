/**
 * What is off the theme, in the Theme entry's panel (ThemeChecks): how many places break it and which parts of it,
 * each part's values and the components that use them (links that fly there), with the canvas zoomed to the tokens
 * they break, marked red. And Autofix (ThemeAlign): the plan the rules make from the project's policies, what they
 * leave for a person and why, then one branch with every change, written in without AI.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { ArrowUpRight, ChevronRight, Crosshair, GitBranch, Wand2 } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { chosen } from "./policies"
import { openFixGuide, usePolicies } from "./policies-panel"
import { repoApi } from "./draft-api"
import type { Applied } from "./review-model"
import { HOW, planThemeAlign, usedIn, type DriftItem, type DriftNote } from "./theme-align"
import { componentPages } from "./pages"
import { PART, focusTheme, openEntryOnCanvas, tokenOf, type ThemeFocus } from "./theme-focus"

const code = "font-mono text-[12px]"

/** The branch that aligns them, once made: its state in a line. */
function BranchState({ a }: { a: Applied }) {
  const bad = a.state === "error" || (a.checks && !a.checks.ok)
  return (
    <p className={cn("text-[12.5px]", bad ? "text-red-700" : "text-emerald-700")}>
      {a.state === "running"
        ? "Making the branch…"
        : a.state === "error"
          ? `It did not finish: ${a.error}`
          : a.merged
            ? `Aligned: ${a.branch} is merged.`
            : `${a.branch} @ ${a.sha} aligns ${a.files.length} file${a.files.length === 1 ? "" : "s"}. ${a.checks ? (a.checks.ok ? `The repo's checks pass (${a.checks.ran.join(", ")}): push and merge it from Branches.` : "The repo's checks fail on it: look before merging.") : ""}`}
    </p>
  )
}

/**
 * Autofix for what is off the theme: the plan, as the policies say, and one branch with all of it. `only`: the checks
 * to align (one Audit row), else all of them.
 */
export function ThemeAlign({ project, only, onClose }: { project: Project; only?: string[]; onClose?: () => void }) {
  const id = project.manifest.id
  const { choices } = usePolicies(id)
  const drift = ((project.scan as unknown as { themeDrift?: DriftNote[] }).themeDrift ?? []) as DriftNote[]
  const plan = useMemo(() => planThemeAlign(drift, (p) => chosen(choices, p), only), [drift, choices, only])
  const entry = only?.length === 1 ? `theme-align-${only[0].replace(/^theme-/, "")}` : "theme-align"
  const [applied, setApplied] = useState<Applied | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => void repoApi.list(id).then((l) => setApplied(l.find((a) => a.entry === entry && !a.retired) ?? null)), [id, entry])

  const apply = () => {
    if (!confirm(`Make a branch that writes ${plan.uses} values typed by hand as the theme's own classes, in ${plan.files.length} files? No AI: each is a class swap. The repo's checks run on it, and nothing is pushed.`)) return
    setBusy(true)
    setErr(null)
    const brief = `Align with the theme: ${plan.swaps.map((s) => `${s.from} → ${s.to}`).join(", ")}.`
    repoApi
      .apply({ project: id, entry, id: "themes", title: "Align with the theme", kind: "brief", brief, ops: plan.ops })
      .then(() => {
        const poll = () =>
          void repoApi.list(id).then((l) => {
            const a = l.find((x) => x.entry === entry) ?? null
            setApplied(a)
            if (a?.state === "running") setTimeout(poll, 2500)
            else setBusy(false)
          })
        poll()
      }, (e) => (setErr(String((e as Error).message)), setBusy(false)))
  }

  const groups = [...new Set(plan.swaps.map((s) => s.how))]
  return (
    <div className="bg-muted/30 space-y-2.5 rounded-lg border p-3 text-[13px]">
      <p className="flex items-start gap-2">
        <Wand2 className="mt-0.5 size-3.5 shrink-0 text-sky-700" />
        <span className="min-w-0 flex-1">
          {plan.uses ? (
            <>
              Autofix writes <b className="tabular-nums">{plan.uses}</b> value{plan.uses === 1 ? "" : "s"} typed by hand as the theme&apos;s own classes, in <b className="tabular-nums">{plan.files.length}</b> file{plan.files.length === 1 ? "" : "s"}, on one branch. No AI.
            </>
          ) : (
            "Nothing the rules can align: what is left needs a person to choose."
          )}{" "}
          <button onClick={() => openFixGuide(["type-size", "shape", "colour-tokens"])} className="text-muted-foreground hover:text-foreground underline underline-offset-2">
            Change how (Fix guide)
          </button>
        </span>
        {onClose && (
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground text-[12px]">
            Close
          </button>
        )}
      </p>
      {groups.map((how) => {
        const list = plan.swaps.filter((s) => s.how === how)
        return (
          <section key={how}>
            <h5 className="text-muted-foreground mb-1 text-[12px] font-semibold">
              To {HOW[how]} · {list.reduce((n, s) => n + s.count, 0)}
            </h5>
            <p className="flex flex-wrap gap-x-3 gap-y-0.5">
              {list.map((s, i) => (
                <span key={`${s.from}${i}`} className="whitespace-nowrap" title={s.files.join("\n")}>
                  <code className={code}>{s.from}</code> → <code className={code}>{s.to}</code>
                  <span className="text-muted-foreground tabular-nums"> ×{s.count}</span>
                </span>
              ))}
            </p>
          </section>
        )
      })}
      {plan.left.length > 0 && (
        <section>
          <h5 className="mb-1 text-[12px] font-semibold text-amber-800">Left for you · {plan.left.reduce((n, s) => n + s.count, 0)}</h5>
          <ul className="space-y-0.5">
            {plan.left.map((l, i) => (
              <li key={`${l.value}${i}`} title={l.files.join("\n")}>
                <code className={code}>{l.value}</code>
                <span className="text-muted-foreground tabular-nums"> ×{l.count}</span>
                <span className="text-muted-foreground">: {l.why}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {applied && <BranchState a={applied} />}
      {err && <p className="text-[12.5px] text-red-700">{err}</p>}
      {plan.uses > 0 && (!applied || applied.state === "error") && (
        <button onClick={apply} disabled={busy} className="flex h-7 items-center gap-1.5 rounded-md bg-sky-600 px-2.5 text-[12px] font-medium text-white hover:bg-sky-700 disabled:opacity-50" title="Makes a local branch with every swap, with no AI, then the repo's checks run. Nothing is pushed.">
          <GitBranch className="size-3.5" /> Align on a branch
        </button>
      )}
    </div>
  )
}

const places = (items: DriftItem[]) => items.reduce((n, i) => n + i.count, 0)

/** The tokens a value is about: what it becomes, or the ones it sits between (or is nearest to). */
const tokensOf = (check: string, it: DriftItem) => (it.to ? [it.to] : (it.near ?? [])).map((t) => tokenOf(check, t))

/** The focus for a whole part: every token its values go to, each with how many places go there. */
function partFocus(check: string, items: DriftItem[]): ThemeFocus {
  const n = new Map<string, number>()
  for (const it of items) for (const t of tokensOf(check, it)) n.set(t, (n.get(t) ?? 0) + it.count)
  return { section: PART[check].section, tokens: [...n].map(([name, c]) => ({ name, note: `${c}×` })) }
}

/**
 * The Theme entry's Checks: the source of truth (the theme, on the canvas), who breaks it (each part's values and the
 * components that use them) and how to fix it (Autofix, or a person's choice where the rules cannot say).
 */
export function ThemeChecks({ project, notes, settle }: { project: Project; notes: DriftNote[]; settle?: (texts: string[]) => ReactNode }) {
  const [open, setOpen] = useState<string | null>(null)
  const [aligning, setAligning] = useState(false)
  const { choices } = usePolicies(project.manifest.id)
  const parts = notes.filter((n) => n.check && PART[n.check] && n.items?.length)
  const total = parts.reduce((n, p) => n + places(p.items!), 0)
  const plan = useMemo(() => planThemeAlign(parts, (p) => chosen(choices, p)), [parts, choices])
  const entries = useMemo(
    () => componentPages(project, []).flatMap((p) => p.sections.flatMap((s) => s.entries)).filter((e) => e.id !== "themes" && !e.id.startsWith("buttons~")),
    [project],
  )
  // leaving the panel leaves the theme as it is
  useEffect(() => () => void focusTheme(null), [])
  const toggle = (check: string, items: DriftItem[]) => {
    const next = open === check ? null : check
    setOpen(next)
    focusTheme(next ? partFocus(check, items) : null)
  }
  return (
    <div className="space-y-3">
      <section className="rounded-lg border p-3">
        <p className="text-[13px] leading-snug">
          <b className="text-[20px] font-semibold tabular-nums text-red-600">{total}</b> place{total === 1 ? "" : "s"} in the code break the theme, in <b>{parts.length}</b> of its parts.
        </p>
        <p className="text-muted-foreground mt-1 text-[12.5px]">
          Autofix can align <b className="text-foreground tabular-nums">{plan.uses}</b> by rules; <b className="text-foreground tabular-nums">{total - plan.uses}</b> need your choice. Open a part to see it on the theme.
        </p>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <button onClick={() => setAligning(!aligning)} aria-expanded={aligning} className="flex h-7 items-center gap-1 rounded-md bg-sky-500/10 px-2 text-[12px] font-medium text-sky-700">
            <Wand2 className="size-3.5" /> Autofix all
          </button>
          {settle?.(parts.map((p) => p.text))}
        </div>
        {aligning && (
          <div className="mt-2.5">
            <ThemeAlign project={project} onClose={() => setAligning(false)} />
          </div>
        )}
      </section>
      {parts.map((p) => (
        <Part key={p.check} note={p} open={open === p.check} onToggle={() => toggle(p.check!, p.items!)} entries={entries} project={project} settle={settle} />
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
  const [aligning, setAligning] = useState(false)
  const pick = (i: number) => {
    const next = row === i ? null : i
    setRow(next)
    const it = items[i]
    focusTheme(next === null ? partFocus(check, items) : { section: part.section, tokens: tokensOf(check, it).map((name) => ({ name, note: it.to ? `${it.count}×` : "?" })) })
  }
  const shown = all ? items : items.slice(0, 10)
  return (
    <section className={cn("overflow-hidden rounded-lg border", open && "border-red-300")}>
      <button onClick={onToggle} aria-expanded={open} className={cn("flex w-full items-start gap-2 px-3 py-2.5 text-left", open ? "bg-red-50" : "hover:bg-accent/50")}>
        <ChevronRight className={cn("text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform", open && "rotate-90")} />
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold">{part.title}</span>
          <span className="text-muted-foreground block text-[12px]">
            {items.length} value{items.length === 1 ? "" : "s"} · {part.what}
          </span>
        </span>
        <span className="shrink-0 rounded-full bg-red-500/15 px-2 py-0.5 text-[12px] font-semibold text-red-700 tabular-nums">{places(items)}</span>
      </button>
      {open && (
        <div className="border-t">
          <p className="text-muted-foreground flex items-center gap-1.5 px-3 pt-2 text-[12px]">
            <Crosshair className="size-3.5 text-red-600" /> Marked in red on the theme. Pick a value to see its token and who uses it.
          </p>
          <ul className="divide-y">
            {shown.map((it, i) => (
              <ValueRow key={`${it.value}${i}`} item={it} open={row === i} onPick={() => pick(i)} entries={entries} />
            ))}
          </ul>
          {items.length > 10 && (
            <button onClick={() => setAll(!all)} className="text-muted-foreground hover:text-foreground w-full border-t px-3 py-1.5 text-left text-[12px] underline underline-offset-2">
              {all ? "Show fewer" : `Show ${items.length - 10} more`}
            </button>
          )}
          <div className="flex flex-wrap items-center gap-1.5 border-t px-3 py-2">
            <button onClick={() => setAligning(!aligning)} aria-expanded={aligning} className="flex h-7 items-center gap-1 rounded-md bg-sky-500/10 px-2 text-[12px] font-medium text-sky-700">
              <Wand2 className="size-3.5" /> Autofix {part.title.toLowerCase()}
            </button>
            {settle?.([note.text])}
          </div>
          {aligning && (
            <div className="px-3 pb-3">
              <ThemeAlign project={project} only={[check]} onClose={() => setAligning(false)} />
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function ValueRow({ item: it, open, onPick, entries }: { item: DriftItem; open: boolean; onPick: () => void; entries: Array<{ id: string; title: string; where?: string }> }) {
  const used = useMemo(() => (open ? usedIn(it.at ?? it.files.map((f) => `${f}:0`), entries) : null), [open, it, entries])
  return (
    <li className={cn(open && "bg-red-50/60")}>
      <button onClick={onPick} aria-expanded={open} className="hover:bg-accent/40 flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px]">
        <code className={cn(code, "min-w-0 truncate")}>{it.label ? `“${it.label}”` : it.value}</code>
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
