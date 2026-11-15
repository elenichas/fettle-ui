/**
 * The Checks tab: only what the canvas found, grouped, with a hint of which fix suits each group.
 * With a fix on screen it re-checks the fix (scanner rules on the fixed code, live scan on the fixed render).
 */
import { createContext, useContext, useEffect, useState } from "react"
import { ArrowRight, Check, ChevronDown, Columns3, Sparkles, Wand2 } from "lucide-react"
import { draftKey, type Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Entry, Note } from "./types"
import { CONFIDENCE, LEVEL_ICON, type A11yResult, type FrameA11y } from "./project-frame"
import { autofixBlocked, openFindings, type FixType } from "./review-model"
import { KINDS, countKinds, kindLabel } from "./finding-kinds"
import { ROUTE, issueOf, type IssueType, type Route } from "./issues"
import { DISPOSITION_LABEL, type Disposition } from "./decisions"
import { VERDICT, type ResponsiveResult } from "./responsive"
import { Routing, routeFindings } from "./routing"
import type { Reach } from "./flows"

export type RoutingInfo = {
  /** The repo component this entry shows, when it is exactly one. */
  self: string | null
  entries: Record<string, Entry>
  uses: (name: string) => number
  reach: Reach | null
  openEntry: (id: string) => void
  openScreen: (key: string) => void
}

/** How far a change here reaches: what it is built from, where it is used, and the flow screens it appears in. */
function ReachSection({ r }: { r: RoutingInfo }) {
  const reach = r.reach
  if (!reach || !r.self) return null
  const link = (name: string) =>
    r.entries[name] ? (
      <button key={name} onClick={() => r.openEntry(r.entries[name].id)} className="bg-accent rounded-full px-2 py-0.5 text-[12px] font-medium hover:bg-zinc-200" title={`Open ${name}`}>
        {name}
      </button>
    ) : (
      <span key={name} className="text-muted-foreground rounded-full border border-dashed px-2 py-0.5 text-[12px]" title="Not on the canvas">
        {name}
      </span>
    )
  const row = "flex flex-wrap items-center gap-1"
  const label = "text-muted-foreground mr-1 w-full text-[12px]"
  return (
    <details className="group" open={reach.uses > 0 || reach.parts.length > 0}>
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
        <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" /> Reach · {reach.uses} use{reach.uses === 1 ? "" : "s"}, {reach.screens.length} flow screen{reach.screens.length === 1 ? "" : "s"}
      </summary>
      <div className="mt-2 space-y-3">
        {!!reach.parts.length && (
          <div className={row}>
            <span className={label}>Built from these library components. A problem inside one is fixed there, not here.</span>
            {reach.parts.map(link)}
          </div>
        )}
        {!!reach.usedIn.length && (
          <div className={row}>
            <span className={label}>Used {reach.uses} times, in these components. A fix here reaches all of them.</span>
            {reach.usedIn.slice(0, 14).map(link)}
            {reach.usedIn.length > 14 && <span className="text-muted-foreground text-[12px]">+{reach.usedIn.length - 14}</span>}
          </div>
        )}
        {!!reach.screens.length && (
          <div>
            <span className={label}>Appears in these flow screens (open one to see it in place).</span>
            <ul className="mt-1 space-y-0.5">
              {reach.screens.slice(0, 8).map((s) => (
                <li key={s.key}>
                  <button onClick={() => r.openScreen(s.key)} className="flex w-full items-baseline gap-1.5 rounded-md px-1.5 py-1 text-left text-[12.5px] hover:bg-accent">
                    <span className="font-medium">{s.title}</span>
                    <span className="text-muted-foreground truncate text-[12px]">{s.flow}</span>
                    <ArrowRight className="text-muted-foreground ml-auto size-3 shrink-0" />
                  </button>
                </li>
              ))}
              {reach.screens.length > 8 && <li className="text-muted-foreground px-1.5 text-[12px]">and {reach.screens.length - 8} more</li>}
            </ul>
          </div>
        )}
      </div>
    </details>
  )
}

/** Which scanner rule a finding comes from, so a fix can be re-checked rule by rule. */
function ruleOf(text: string): string | null {
  if (/hard-coded colou?r/i.test(text)) return "hex"
  if (/inline style object/i.test(text)) return "inline"
  if (/sets its own font/i.test(text)) return "font"
  if (/under the 12px minimum/i.test(text)) return "tiny"
  if (/to the type scale/i.test(text)) return "scale"
  if (/clickable div/i.test(text)) return "click"
  if (/without alt text/i.test(text)) return "alt"
  if (/none of the theme'?s tokens/i.test(text)) return "tokens"
  // a page project's scanner (scripts/scan-page.mjs) re-checks these on a fix's files too
  if (/^Uses none of the .+ theme's variables/i.test(text)) return "theme-vars"
  if (/colours? not in the .+ theme/i.test(text)) return "loose"
  if (/another theme's colours/i.test(text)) return "other-theme"
  if (/imports nothing from the component library/i.test(text)) return "library"
  return null
}

/** WCAG failures and the product's own rules (PRODUCT.md) are different things: a product rule can fail while AA passes. */
function ruleSource(text: string): "WCAG" | "Product rule" | null {
  // 44px targets and the 12px text minimum are PRODUCT.md's rules; WCAG AA asks for 24px targets and sets no font size
  if (/44px|touch target|12px minimum|^Accessibility: Font /i.test(text)) return "Product rule"
  if (/^Accessibility: (Text contrast|Graphic contrast|Target size|Accessible name|Keyboard|Focus|ARIA structure)/.test(text)) return "WCAG"
  return null
}

/** Settle a finding that a fix will not change: looked at by eye, accepted on purpose, or not a real problem. */
function Settle({ text, settle }: { text: string; settle: Settler }) {
  const [open, setOpen] = useState(false)
  const pick = (state: Disposition["state"]) => {
    const note = state === "checked" ? "" : prompt(state === "accepted" ? "Why is this accepted? (shown to everyone)" : "Why is this not a real problem? (shown to everyone)")
    if (note === null) return
    if (state !== "checked" && !note.trim()) return
    settle.set(text, { state, note: note.trim() })
    setOpen(false)
  }
  return (
    <span className="relative shrink-0">
      <button onClick={() => setOpen((o) => !o)} className="text-muted-foreground hover:bg-accent hover:text-foreground rounded px-1.5 py-0.5 text-[12px] font-medium" aria-expanded={open}>
        Settle
      </button>
      {open && (
        <span className="bg-popover absolute top-full right-0 z-10 mt-1 flex w-56 flex-col rounded-lg border p-1 shadow-lg">
          {(["checked", "accepted", "not-an-issue"] as const).map((st) => (
            <button key={st} onClick={() => pick(st)} className="hover:bg-accent rounded-md px-2 py-1.5 text-left text-[12px]">
              <span className="block font-medium">{DISPOSITION_LABEL[st]}</span>
              <span className="text-muted-foreground block text-[12px] leading-snug">
                {st === "checked" ? "I looked at it at every width; it reads fine." : st === "accepted" ? "A real gap, kept on purpose. Needs a reason." : "The check is wrong here. Needs a reason."}
              </span>
            </button>
          ))}
        </span>
      )}
    </span>
  )
}

/** For a live finding's text, the commit where it first appeared, if a merge brought it. */
type NewSince = (text: string) => { commit: string; log: string[] } | undefined
const NewCtx = createContext<NewSince>(() => undefined)

export type Settler = { get: (text: string) => Disposition | undefined; set: (text: string, d: Omit<Disposition, "at"> | null) => void }

function NoteList({ notes, limit = 5, struck, settle }: { notes: Note[]; limit?: number; struck?: boolean; settle?: Settler }) {
  const [all, setAll] = useState(false)
  const newSince = useContext(NewCtx)
  return (
    <>
      <ul className="space-y-1.5">
        {(all ? notes : notes.slice(0, limit)).map((f, i) => {
          const L = struck ? { icon: Check, className: "text-emerald-600" } : LEVEL_ICON[f.level]
          const src = struck ? null : ruleSource(f.text)
          return (
            <li key={i} className="flex gap-2 text-[13px] leading-snug">
              <L.icon className={cn("mt-0.5 size-3.5 shrink-0", L.className)} />
              <span className={cn("min-w-0 flex-1", struck && "text-muted-foreground line-through decoration-zinc-300")}>
                {f.text.replace(/^Accessibility: /, "")}
                {f.level === "warn" && /contrast/i.test(f.text) && !struck && <span className="text-muted-foreground"> · over a photo or gradient: check by eye</span>}
                {src && <span className={cn("ml-1.5 rounded px-1 py-px text-[12px] font-semibold", src === "WCAG" ? "bg-zinc-100 text-zinc-600" : "bg-amber-100 text-amber-800")}>{src}</span>}
                {!struck && newSince(f.text) && (
                  <span className="ml-1.5 rounded bg-red-600 px-1 py-px text-[12px] font-semibold text-white" title={`Passed before. Appeared when main moved to ${newSince(f.text)!.commit}, with:\n${newSince(f.text)!.log.join("\n") || "(commits not known)"}`}>
                    New in {newSince(f.text)!.commit}
                  </span>
                )}
              </span>
              {settle && !struck && <Settle text={f.text} settle={settle} />}
            </li>
          )
        })}
      </ul>
      {notes.length > limit && (
        <button onClick={() => setAll((x) => !x)} className="text-muted-foreground hover:text-foreground mt-1.5 text-xs underline underline-offset-2">
          {all ? "Show fewer" : `Show ${notes.length - limit} more`}
        </button>
      )}
    </>
  )
}

/** Findings a reviewer settled, with the reason, and a way to reopen them. */
function Settled({ entry, settle, map }: { entry: Entry; settle: Settler; map: Record<string, Disposition> }) {
  const list = Object.entries(map)
  if (!list.length) return null
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
        <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" /> Settled by a reviewer · {list.length}
      </summary>
      <ul className="mt-2 space-y-1.5">
        {list.map(([k, d]) => (
          <li key={k} className="flex gap-2 text-[12.5px] leading-snug">
            <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
            <span className="min-w-0 flex-1">
              <span className="text-muted-foreground">{k}</span>
              <span className="block text-[12px]">
                <b>{DISPOSITION_LABEL[d.state]}</b>
                {d.note && ` · ${d.note}`} <span className="text-muted-foreground">· {new Date(d.at).toLocaleDateString()}</span>
              </span>
            </span>
            <button onClick={() => settle.set(k, null)} className="text-muted-foreground hover:text-foreground shrink-0 text-[12px] underline underline-offset-2" title={`Reopen this finding on ${entry.title}`}>
              Reopen
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}

/** Policies Autofix's dry run would act on for this version (null while it runs, or when Autofix cannot run here). */
export type AutofixPreview = { changes: Array<{ rule: string; detail: string; policy?: string }> } | null

/**
 * Findings grouped by issue type, each with the one route it takes. An Autofix route is only offered when the dry run
 * shows the rules would change something for it; otherwise the honest route is AI fix.
 */
function Grouped({ notes, onSuggest, blocked, settle, preview }: { notes: Note[]; onSuggest?: (t: FixType) => void; blocked?: boolean; settle?: Settler; preview?: AutofixPreview }) {
  const acting = new Set((preview?.changes ?? []).map((c) => c.policy).filter(Boolean))
  const groups = new Map<string, { type: IssueType | null; notes: Note[] }>()
  for (const n of notes) {
    const type = issueOf(n)
    const k = type?.id ?? "other"
    groups.set(k, { type, notes: [...(groups.get(k)?.notes ?? []), n] })
  }
  return (
    <div className="space-y-4">
      {[...groups.values()].map(({ type, notes: list }) => {
        let route: Route | "other" = type?.route ?? "other"
        const rulesAct = !!type && type.policies.some((p) => acting.has(p))
        if (route === "autofix" && (blocked || (preview && !rulesAct))) route = "ai"
        const R = ROUTE[route]
        const go = route === "autofix" ? "autofix" : route === "ai" ? "ai" : null
        return (
          <section key={type?.id ?? "other"}>
            <header className="mb-1.5 flex items-center gap-2">
              <h4 className="text-[13px] font-semibold">{type?.title ?? "Other notes"}</h4>
              <span className="text-muted-foreground text-xs tabular-nums">{list.length}</span>
              {route === "eye" && rulesAct && <span className="text-muted-foreground text-[12px]">Autofix strengthens the scrim first</span>}
              <button
                disabled={!go && !(route === "eye" && rulesAct)}
                onClick={() => (go ? onSuggest?.(go) : route === "eye" && rulesAct && onSuggest?.("autofix"))}
                className={cn("ml-auto flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium disabled:cursor-default", R.className)}
                title={R.hint}
              >
                {route === "autofix" ? <Wand2 className="size-3" /> : route === "ai" ? <Sparkles className="size-3" /> : null} {R.label}
              </button>
            </header>
            <NoteList notes={list} settle={settle} />
          </section>
        )
      })}
    </div>
  )
}

const liveCount = (notes: Note[]) => notes.filter((n) => n.text.startsWith("Accessibility:")).length

/** Live scan of what is on the canvas, per screen width. */
function ScanByWidth({ r, before }: { r?: A11yResult; before?: A11yResult }) {
  if (!r) return <p className="text-muted-foreground text-xs">Scanning…</p>
  const widths = [...new Set(r.findings.map((f) => f.viewport).filter((v): v is string => !!v && v !== "Frame"))]
  const per = (vp?: string) => new Set(r.findings.filter((f) => f.level === "fail" && (!vp || f.viewport === vp)).map((f) => `${f.check}${f.what}`)).size
  // the same words as the frame's chip: failing, or passing with some to check by eye
  const eye = (vp?: string) => new Set(r.findings.filter((f) => f.level === "warn" && (!vp || f.viewport === vp)).map((f) => `${f.check}${f.what}`)).size
  const chip = (label: string, n: number, w: number) => (
    <span key={label} className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", n ? "bg-red-500/15 text-red-600" : w ? "bg-amber-500/15 text-amber-700" : "bg-emerald-500/15 text-emerald-700")}>
      {label === "All widths" ? "Accessibility" : `Accessibility at ${label.toLowerCase()} width`}: {n ? `${n} failing` : w ? `pass · ${w} to check by eye` : "pass"}
    </span>
  )
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {before && (
        <>
          <span className="text-muted-foreground text-xs">was {before.issues ? `${before.issues} issue${before.issues > 1 ? "s" : ""}` : "no failures"}</span>
          <ArrowRight className="text-muted-foreground size-3" />
        </>
      )}
      {widths.length ? widths.map((vp) => chip(vp, per(vp), eye(vp))) : chip("All widths", per(), eye())}
    </div>
  )
}

/** Responsive: the verdict, how the layout changes per width, and what to look at. */
function ResponsiveSection({ entry, r, allWidths, showAllWidths }: { entry: Entry; r: ResponsiveResult | null; allWidths: boolean; showAllWidths: () => void }) {
  if (!entry.responsive) return <p className="text-muted-foreground text-[12.5px]">Shown at one width (a specimen), so responsiveness is not judged here. Check it on the Screens page.</p>
  if (!r)
    return (
      <div className="bg-muted/60 flex items-center gap-2 rounded-lg p-2.5 text-[12.5px]">
        <span className="flex-1">{allWidths ? "Measuring each width…" : "Responsiveness is judged by comparing phone, tablet and desktop."}</span>
        {!allWidths && (
          <button onClick={showAllWidths} className="bg-primary text-primary-foreground flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[12px] font-medium">
            <Columns3 className="size-3.5" /> Show all three widths
          </button>
        )}
      </div>
    )
  return (
    <div className="space-y-2.5">
      <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-semibold", VERDICT[r.verdict].className)}>{VERDICT[r.verdict].label}</span>
      <table className="w-full text-[12px] tabular-nums">
        <thead className="text-muted-foreground text-left">
          <tr>
            <th className="py-1 font-medium">Width</th>
            <th className="py-1 font-medium">Content</th>
            <th className="py-1 font-medium">Heading</th>
            <th className="py-1 font-medium">Longest line</th>
            <th className="py-1 font-medium">Fits</th>
          </tr>
        </thead>
        <tbody>
          {r.rows.map((row) => (
            <tr key={row.vp} className="border-t">
              <td className="py-1">{row.vp} <span className="text-muted-foreground">{row.vw}</span></td>
              <td className="py-1">{row.width}px <span className="text-muted-foreground">{Math.round(row.share * 100)}%</span></td>
              <td className="py-1">{row.heading}px</td>
              <td className={cn("py-1", row.maxLine > 90 && "font-semibold text-amber-700")}>{row.maxLine ? `${row.maxLine} ch` : "—"}</td>
              <td className="py-1">{row.overflow ? <span className="font-semibold text-red-600">no</span> : "yes"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {r.notes.length ? <NoteList notes={r.notes} limit={10} /> : <p className="flex items-center gap-1.5 text-[12.5px] text-emerald-700"><Check className="size-3.5" /> Fits every width and adapts its layout.</p>}
    </div>
  )
}

export function ChecksTab(props: Parameters<typeof ChecksBody>[0] & { newSince: Record<string, string>; logs: Record<string, string[]> }) {
  const { newSince, logs } = props
  // live note texts read "Accessibility: <check> <value> on <what>"; the record is "<check> on <what>"
  const lookup: NewSince = (text) => {
    for (const [k, commit] of Object.entries(newSince)) {
      const [check, what] = k.split(" on ")
      if (text.startsWith(`Accessibility: ${check} `) && text.replace(/\d+/g, "#").includes(` on ${what}`)) return { commit, log: logs[commit] ?? [] }
    }
    return undefined
  }
  return (
    <NewCtx.Provider value={lookup}>
      <ChecksBody {...props} />
    </NewCtx.Provider>
  )
}

function ChecksBody({ project, entry, a11y, fixed, onSuggest, responsive, allWidths, showAllWidths, routing, settle, settled, reviewClosed, preview }: { project: Project; entry: Entry; a11y?: FrameA11y; fixed: boolean; onSuggest: (t: FixType) => void; responsive: ResponsiveResult | null; allWidths: boolean; showAllWidths: () => void; routing: RoutingInfo; settle: Settler; settled: Record<string, Disposition>; reviewClosed: boolean; preview?: AutofixPreview }) {
  const [draftNotes, setDraftNotes] = useState<Note[] | null>(null)
  const version = a11y?.draft?.at
  useEffect(() => {
    if (!fixed) return setDraftNotes(null)
    fetch(`/__canvas/draft-findings?project=${encodeURIComponent(project.manifest.id)}&entry=${encodeURIComponent(draftKey(entry.id))}${entry.where ? `&where=${encodeURIComponent(entry.where)}` : ""}&title=${encodeURIComponent(entry.inPlace?.component ?? entry.title)}`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setDraftNotes, () => setDraftNotes([]))
  }, [fixed, project.manifest.id, entry.id, version])

  const disposition = (t: string) => settle.get(t)
  const info = (entry.findings ?? []).filter((n) => n.level === "info")

  let body: React.ReactNode
  if (!fixed) {
    const open = openFindings({ entry, result: a11y?.current, reviewClosed, disposition })
    body = (
      <div>
        <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
          Open, by how to fix it · {open.length}
          {/* where they come from: the live checks above can pass while the review's notes are still open */}
          {open.length > 0 && <span className="ml-1.5 font-normal tracking-normal normal-case">({liveCount(open) ? `${open.length - liveCount(open)} from the review's notes, ${liveCount(open)} from live checks` : "all from the review's notes; the live checks pass"})</span>}
        </h3>
        {open.length ? (
          <Grouped notes={open} onSuggest={onSuggest} blocked={!!autofixBlocked(entry)} settle={settle} preview={preview} />
        ) : (
          <p className="flex items-center gap-1.5 text-[13px] font-medium text-emerald-700">
            <Check className="size-3.5" /> Nothing open in the checks the canvas runs.
          </p>
        )}
        {reviewClosed && <p className="text-muted-foreground mt-2 text-[12px]">The review&apos;s notes were closed by the fix that was merged; only the live checks of main count now.</p>}
      </div>
    )
  } else {
    // The fix: rule-checkable review notes are re-checked on its code, live checks on its render; the rest needs a person.
    const review = reviewClosed ? [] : (entry.findings ?? []).filter((n) => n.level !== "info")
    const live = openFindings({ entry: { ...entry, findings: [] }, result: a11y?.draft, disposition })
    const openRules = new Set((draftNotes ?? []).map((n) => ruleOf(n.text)).filter(Boolean))
    const resolved = review.filter((n) => ruleOf(n.text) && !openRules.has(ruleOf(n.text)))
    const unchecked = review.filter((n) => !ruleOf(n.text) && !disposition(n.text))
    const open = [...(draftNotes ?? []).filter((n) => n.level !== "info" && !disposition(n.text)), ...live]
    const inherited = (draftNotes ?? []).filter((n) => n.level === "info")
    body = (
      <div className="space-y-5">
        <div>
          <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">Still open in the fix · {draftNotes === null ? "…" : open.length}</h3>
          {draftNotes === null ? (
            <p className="text-muted-foreground text-[13px]">Re-checking the fix…</p>
          ) : open.length ? (
            <Grouped notes={open} onSuggest={onSuggest} blocked={!!autofixBlocked(entry)} settle={settle} preview={preview} />
          ) : (
            <p className="flex items-center gap-1.5 text-[13px] font-medium text-emerald-700">
              <Check className="size-3.5" /> Nothing open in the fix: it passes the scanner&apos;s rules and the live checks.
            </p>
          )}
        </div>
        {!!unchecked.length && (
          <div>
            <h3 className="mb-1 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">Review notes to confirm · {unchecked.length}</h3>
            <p className="text-muted-foreground mb-2 text-[12px] leading-snug">No rule can re-check these. Look at the fix and settle each one (it is closed automatically once the fix is merged).</p>
            <NoteList notes={unchecked} limit={20} settle={settle} />
          </div>
        )}
        {!!inherited.length && (
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
              <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" /> Already in the original · {inherited.length}
            </summary>
            <p className="text-muted-foreground mt-1 text-[12px] leading-snug">The fix did not introduce these, so they do not count against it. Fix them in their own round if they matter.</p>
            <div className="mt-2">
              <NoteList notes={inherited.map((n) => ({ ...n, text: n.text.replace(/ \(already in the original\)$/, "") }))} limit={20} />
            </div>
          </details>
        )}
        {!!resolved.length && (
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
              <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" /> Fixed · {resolved.length}
            </summary>
            <div className="mt-2">
              <NoteList notes={resolved} limit={20} struck />
            </div>
          </details>
        )}
      </div>
    )
  }

  // Where each live failure has to be fixed. Only worth showing when some of it is not simply "here".
  const routes = routeFindings((fixed ? a11y?.draft : a11y?.current)?.findings ?? [], routing.self)
  const elsewhere = routes.length > 0

  const summary = fixed ? [] : countKinds(openFindings({ entry, result: a11y?.current, reviewClosed, disposition })).filter((c) => c.kind !== "info")
  return (
    <div className="space-y-5">
      {!fixed && (
        <section>
          <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">What is open · {summary.reduce((s, c) => s + c.n, 0)}</h3>
          {summary.length ? (
            <ul className="space-y-1.5">
              {summary.map(({ kind, n }) => (
                <li key={kind} className="flex items-baseline gap-2 text-[12.5px] leading-snug">
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold", KINDS[kind].className)}>{kindLabel(kind, n)}</span>
                  <span className="text-muted-foreground">{KINDS[kind].hint}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-1.5 text-[13px] font-medium text-emerald-700">
              <Check className="size-3.5" /> Nothing open.
            </p>
          )}
          {summary.length > 0 && <p className="text-muted-foreground mt-1.5 text-[12px]">The same chips are on the card. Each one is listed below, with how to fix it.</p>}
        </section>
      )}
      <section>
        <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">Live accessibility checks{fixed ? " · the fix" : ""}</h3>
        <ScanByWidth r={fixed ? a11y?.draft : a11y?.current} before={fixed ? a11y?.current : undefined} />
        <p className="text-muted-foreground mt-1.5 text-[12px] leading-snug">Automated checks: contrast, target size (WCAG AA 24px), names, focus, radio groups, tabs and dialogs, and whether it fits each screen. Passing them is not an accessibility sign-off: screen readers and full keyboard journeys still need a person.</p>
      </section>
      {elsewhere && (
        <section>
          <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">Where to fix</h3>
          <Routing routes={routes} here={(entry.inApp && !entry.inPlace) || /^screen-/.test(entry.id) ? "this screen" : "this component"} entries={routing.entries} uses={routing.uses} onOpen={(e) => routing.openEntry(e.id)} onFixHere={() => onSuggest("autofix")} />
        </section>
      )}
      <ReachSection r={routing} />
      <section>
        <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">Responsive</h3>
        <ResponsiveSection entry={entry} r={responsive} allWidths={allWidths} showAllWidths={showAllWidths} />
      </section>
      <section>{body}</section>
      <Settled entry={entry} settle={settle} map={settled} />
      {!!info.length && (
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
            <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" /> Notes · {info.length}
          </summary>
          <div className="mt-2">
            <NoteList notes={info} limit={20} />
          </div>
        </details>
      )}
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
          <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" /> How it is rendered · {CONFIDENCE[entry.confidence].label.toLowerCase()}
        </summary>
        <ul className="text-muted-foreground mt-2 list-disc space-y-1 pl-5 text-xs">
          {(entry.assumptions ?? ["Real component with sample data from the repo."]).map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </details>
    </div>
  )
}
