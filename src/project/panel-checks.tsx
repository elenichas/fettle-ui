/**
 * The Checks tab: only what the canvas found, grouped, with a hint of which fix suits each group.
 * With a fix on screen it re-checks the fix (scanner rules on the fixed code, live scan on the fixed render).
 */
import { createContext, useContext, useEffect, useState } from "react"
import { ArrowRight, Check, ChevronDown, Sparkles, Wand2 } from "lucide-react"
import { draftKey, type Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Entry, Note } from "./types"
import { LEVEL_ICON, type A11yResult, type FrameA11y } from "./project-frame"
import { autofixBlocked, openFindings, type FixType } from "./review-model"
import { KINDS, countKinds, kindOf, type FindingKind } from "./finding-kinds"
import { ROUTE, issueOf, type IssueType, type Route } from "./issues"
import { DISPOSITION_LABEL, type Disposition } from "./decisions"
import type { ResponsiveResult } from "./responsive"
import type { Reach } from "./flows"
import { ThemeChecks } from "./theme-align-panel"
import { Button } from "@/components/ui/button"
import { promptDialog } from "@/components/confirm"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"

export type RoutingInfo = {
  /** The repo component this entry shows, when it is exactly one. */
  self: string | null
  entries: Record<string, Entry>
  uses: (name: string) => number
  reach: Reach | null
  openEntry: (id: string) => void
  openScreen: (key: string) => void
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
function Settle({ texts, settle, label = "Settle", button }: { texts: string[]; settle: Settler; label?: string; button?: string }) {
  const [open, setOpen] = useState(false)
  const pick = async (state: Disposition["state"]) => {
    const note = state === "checked" ? "" : await promptDialog({ title: state === "accepted" ? "Why is this accepted?" : "Why is this not a real problem?", description: "Everyone sees the reason.", placeholder: "The reason", action: "Settle", required: true })
    if (note === null) return
    if (state !== "checked" && !note.trim()) return
    for (const text of texts) settle.set(text, { state, note: note.trim() })
    setOpen(false)
  }
  return (
    <span className="relative shrink-0">
      <button onClick={() => setOpen((o) => !o)} className={button ?? "text-muted-foreground hover:bg-accent hover:text-foreground rounded px-1.5 py-0.5 text-xs font-medium"} aria-expanded={open} title="Close this finding without changing the code: you looked and it is fine, it is kept on purpose, or the check is wrong here. Your reason is kept, and it no longer counts as open.">
        {label}
      </button>
      {open && (
        <span className="bg-popover absolute top-full right-0 z-10 mt-1 flex w-56 flex-col rounded-lg border p-1 shadow-lg">
          {(["checked", "accepted", "not-an-issue"] as const).map((st) => (
            <button key={st} onClick={() => pick(st)} className="hover:bg-accent rounded-md px-2 py-1.5 text-left text-xs">
              <span className="block font-medium">{DISPOSITION_LABEL[st]}</span>
              <span className="text-muted-foreground block text-xs leading-snug">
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

/** A finding in few words: the kind and type are already said by the card and row it is in. */
function shortText(text: string): string {
  const t = text.replace(/^(Accessibility|Lint|Consistency): /, "")
  // shadcn lint: '"text-md" hardcodes an off-token value. Nearest on the scale: text-sm (14px), text-base (16px).'
  const same = /^"([^"]+)" hardcodes an off-token value\. Use "([^"]+)" instead/.exec(t)
  if (same) return `${same[1]} → ${same[2]} (same value)`
  // the step Autofix snaps to (the nearer one; the larger on a tie), as Autofix will write it
  const near = /^"([^"]+)" hardcodes an off-token value\. Nearest on the scale: ([^\s,]+) \(([\d.]+)px\), ([^\s,]+) \(([\d.]+)px\)/.exec(t)
  if (near) {
    const px = Number(/\[([\d.]+)px\]/.exec(near[1])?.[1])
    const [a, an, b, bn] = [near[2], Number(near[3]), near[4], Number(near[5])]
    const to = Math.abs(an - px) < Math.abs(bn - px) ? [a, an] : Math.abs(bn - px) < Math.abs(an - px) ? [b, bn] : an >= bn ? [a, an] : [b, bn]
    return `${near[1]} → ${to[0]} (${to[1]}px, the nearest step)`
  }
  return t
}

function NoteList({ notes, limit = 5, struck, settle }: { notes: Note[]; limit?: number; struck?: boolean; settle?: Settler }) {
  const [all, setAll] = useState(false)
  const newSince = useContext(NewCtx)
  return (
    <>
      <ul className="space-y-1.5">
        {(all ? notes : notes.slice(0, limit)).map((f, i) => {
          const L = struck ? { icon: Check, className: "text-success" } : LEVEL_ICON[f.level]
          const src = struck ? null : ruleSource(f.text)
          return (
            <li key={i} className="group/item flex items-start gap-2 text-ui leading-snug" title={src ? `${src === "WCAG" ? "A WCAG requirement" : "One of the product's own design rules"}` : undefined}>
              <L.icon className={cn("mt-0.5 size-3.5 shrink-0", L.className)} />
              <span className={cn("min-w-0 flex-1", struck && "text-muted-foreground line-through decoration-border")}>
                {shortText(f.text)}
                {!struck && newSince(f.text) && (
                  <span className="ml-1.5 rounded bg-danger px-1 py-px text-xs font-semibold text-on-status" title={`Passed before. Appeared when main moved to ${newSince(f.text)!.commit}, with:\n${newSince(f.text)!.log.join("\n") || "(commits not known)"}`}>
                    New in {newSince(f.text)!.commit}
                  </span>
                )}
              </span>
              {settle && !struck && (
                <span className="opacity-0 transition-opacity group-hover/item:opacity-100 focus-within:opacity-100">
                  <Settle texts={[f.text]} settle={settle} />
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {notes.length > limit && (
        <Button variant="link" size="inline" onClick={() => setAll((x) => !x)} className="text-muted-foreground mt-1.5 text-xs underline underline-offset-2">
          {all ? "Show fewer" : `Show ${notes.length - limit} more`}
        </Button>
      )}
    </>
  )
}

/** Findings a reviewer settled, with the reason, and a way to reopen them. */
function Settled({ entry, settle, map }: { entry: Entry; settle: Settler; map: Record<string, Disposition> }) {
  const list = Object.entries(map)
  if (!list.length) return null
  return (
    <Collapsible className="group">
      <CollapsibleTrigger className="flex cursor-pointer items-center gap-1 text-left flex cursor-pointer items-center gap-1.5 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
        <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" /> Settled by a reviewer · {list.length}
      </CollapsibleTrigger><CollapsibleContent>
      <ul className="mt-2 space-y-1.5">
        {list.map(([k, d]) => (
          <li key={k} className="flex gap-2 text-xs leading-snug">
            <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
            <span className="min-w-0 flex-1">
              <span className="text-muted-foreground">{k}</span>
              <span className="block text-xs">
                <b>{DISPOSITION_LABEL[d.state]}</b>
                {d.note && ` · ${d.note}`} <span className="text-muted-foreground">· {new Date(d.at).toLocaleDateString()}</span>
              </span>
            </span>
            <Button variant="link" size="inline" onClick={() => settle.set(k, null)} className="text-muted-foreground text-xs underline underline-offset-2" title={`Reopen this finding on ${entry.title}`}>
              Reopen
            </Button>
          </li>
        ))}
      </ul>
    </CollapsibleContent></Collapsible>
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
    <div className="divide-y">
      {[...groups.values()].map(({ type, notes: list }) => {
        let route: Route | "other" = type?.route ?? "other"
        const rulesAct = !!type && type.policies.some((p) => acting.has(p))
        if (route === "autofix" && (blocked || (preview && !rulesAct))) route = "ai"
        const R = ROUTE[route]
        const go = route === "autofix" ? "autofix" : route === "ai" ? "ai" : null
        const can = !!go || (route === "eye" && rulesAct)
        return (
          <section key={type?.id ?? "other"} className="space-y-2 px-3 py-2.5">
            <header className="flex items-center gap-2">
              <h4 className="text-ui font-semibold">{type?.title ?? "Other notes"}</h4>
              <span className="text-muted-foreground text-xs tabular-nums">{list.length}</span>
              <span className="ml-auto" />
              {settle && <Settle texts={list.map((n) => n.text)} settle={settle} label={list.length > 1 ? "Settle all" : "Settle"} button="hover:bg-accent text-muted-foreground hover:text-foreground flex h-6 items-center rounded-md border px-2 text-xs font-medium" />}
              <Button variant="ghost" size="xs"
                disabled={!can}
                onClick={() => (go ? onSuggest?.(go) : can && onSuggest?.("autofix"))}
                className={cn("gap-1 px-2 text-xs disabled:cursor-default", R.className)}
                title={route === "eye" && rulesAct ? `${R.hint} Autofix strengthens the scrim first.` : R.hint}
              >
                {route === "autofix" ? <Wand2 className="size-3" /> : route === "ai" ? <Sparkles className="size-3" /> : null} {route === "ai" ? "AI fix…" : R.label}
              </Button>
            </header>
            {/* one finding: the Settle on its row is enough; several: each can also be settled on its own (on hover) */}
            <NoteList notes={list} settle={list.length > 1 ? settle : undefined} />
          </section>
        )
      })}
    </div>
  )
}

/** One kind of finding (finding-kinds.ts) as a card: its name and count (what it means on hover), then its types. */
function KindCard({ kind, n, children }: { kind: FindingKind; n: number; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg border">
      <header className="bg-muted/40 flex cursor-help items-center gap-2 border-b px-3 py-2" title={KINDS[kind].hint}>
        <span className={cn("size-2 shrink-0 rounded-full", KINDS[kind].dot)} aria-hidden="true" />
        <h3 className="text-ui font-semibold">{KINDS[kind].heading}</h3>
        <span className="text-muted-foreground text-xs tabular-nums">{n}</span>
      </header>
      {children}
    </section>
  )
}

/** Live scan of what is on the canvas, per screen width. */
function ScanByWidth({ r, before }: { r?: A11yResult; before?: A11yResult }) {
  if (!r) return <p className="text-muted-foreground text-xs">Scanning…</p>
  const widths = [...new Set(r.findings.map((f) => f.viewport).filter((v): v is string => !!v && v !== "Frame"))]
  const per = (vp?: string) => new Set(r.findings.filter((f) => f.level === "fail" && (!vp || f.viewport === vp)).map((f) => `${f.check}${f.what}`)).size
  // the same words as the frame's chip: failing, or passing with some to check by eye
  const eye = (vp?: string) => new Set(r.findings.filter((f) => f.level === "warn" && (!vp || f.viewport === vp)).map((f) => `${f.check}${f.what}`)).size
  const chip = (label: string, n: number, w: number) => (
    <span key={label} className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", n ? "bg-danger/10 text-danger" : w ? "bg-warning/12 text-warning" : "bg-success/10 text-success")}>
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

function ChecksBody({ project, entry, a11y, fixed, onSuggest, settle, settled, reviewClosed, preview }: { project: Project; entry: Entry; a11y?: FrameA11y; fixed: boolean; onSuggest: (t: FixType) => void; responsive: ResponsiveResult | null; allWidths: boolean; showAllWidths: () => void; routing: RoutingInfo; settle: Settler; settled: Record<string, Disposition>; reviewClosed: boolean; preview?: AutofixPreview }) {
  const [draftNotes, setDraftNotes] = useState<Note[] | null>(null)
  const version = a11y?.draft?.at
  useEffect(() => {
    if (!fixed) return setDraftNotes(null)
    fetch(`/__canvas/draft-findings?project=${encodeURIComponent(project.manifest.id)}&entry=${encodeURIComponent(draftKey(entry.id))}${entry.where ? `&where=${encodeURIComponent(entry.where)}` : ""}&title=${encodeURIComponent(entry.inPlace?.component ?? entry.title)}`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setDraftNotes, () => setDraftNotes([]))
  }, [fixed, project.manifest.id, entry.id, version])

  const disposition = (t: string) => settle.get(t)

  let body: React.ReactNode
  if (!fixed) {
    const open = openFindings({ entry, result: a11y?.current, reviewClosed, disposition })
    // the Theme entry: what breaks the theme, from the scan, fixed on the canvas or not (theme-align-panel.tsx)
    const drift = entry.id === "themes" ? ((project.scan as unknown as { themeDrift?: Note[] }).themeDrift ?? []).filter((n) => !disposition(n.text)) : []
    const themeView = drift.length ? (
      <ThemeChecks
        project={project}
        notes={drift}
        settle={(texts) => <Settle texts={texts} settle={settle} label={texts.length > 1 ? "Settle all" : "Settle"} button="hover:bg-accent text-muted-foreground hover:text-foreground flex h-7 items-center rounded-md border px-2 text-xs font-medium" />}
      />
    ) : null
    body = themeView ? (
      <div className="space-y-3">
        {themeView}
        {countKinds(open)
          .filter((c) => c.kind !== "info" && c.kind !== "theme")
          .map(({ kind, n }) => (
            <KindCard key={kind} kind={kind} n={n}>
              <Grouped notes={open.filter((x) => kindOf(x) === kind)} onSuggest={onSuggest} blocked={!!autofixBlocked(entry)} settle={settle} preview={preview} />
            </KindCard>
          ))}
      </div>
    ) : (
      <div>
        {open.length ? (
          <div className="space-y-3">
            {countKinds(open)
              .filter((c) => c.kind !== "info")
              .map(({ kind, n }) => (
                <KindCard key={kind} kind={kind} n={n}>
                  <Grouped notes={open.filter((x) => kindOf(x) === kind)} onSuggest={onSuggest} blocked={!!autofixBlocked(entry)} settle={settle} preview={preview} />
                </KindCard>
              ))}
          </div>
        ) : (
          <>
          <p className="flex items-center gap-1.5 text-ui font-medium text-success">
            <Check className="size-3.5" /> No issues: every check passes, or what was found is settled.
          </p>
          <Collapsible className="text-muted-foreground mt-2 text-xs">
            <CollapsibleTrigger className="flex cursor-pointer items-center gap-1 text-left cursor-pointer">What was checked</CollapsibleTrigger><CollapsibleContent>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 leading-snug">
              <li>On the rendered component: text and graphics contrast, target size, accessible names, keyboard reach and Tab stops, focus in dialogs, text size, list and tab structure, fitting the screen.</li>
              <li>In its code: the design-system linter (raw colours, one-off values, inline styles, restyled library components) and consistency with its family.</li>
              <li>Not checked by a rule: whether it reads well with a screen reader, its states beyond the sample content, and anything the sample content does not show.</li>
            </ul>
          </CollapsibleContent></Collapsible>
          </>
        )}
        {reviewClosed && <p className="text-muted-foreground mt-2 text-xs">The review&apos;s notes were closed by the fix that was merged; only the live checks of main count now.</p>}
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
          <h3 className="mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Still open in the fix · {draftNotes === null ? "…" : open.length}</h3>
          {draftNotes === null ? (
            <p className="text-muted-foreground text-ui">Re-checking the fix…</p>
          ) : open.length ? (
            <div className="overflow-hidden rounded-lg border">
              <Grouped notes={open} onSuggest={onSuggest} blocked={!!autofixBlocked(entry)} settle={settle} preview={preview} />
            </div>
          ) : (
            <p className="flex items-center gap-1.5 text-ui font-medium text-success">
              <Check className="size-3.5" /> No issues in the fix: every check passes.
            </p>
          )}
        </div>
        {!!unchecked.length && (
          <div>
            <h3 className="mb-1 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Review notes to confirm · {unchecked.length}</h3>
            <p className="text-muted-foreground mb-2 text-xs leading-snug">No rule can re-check these. Look at the fix and settle each one (it is closed automatically once the fix is merged).</p>
            <NoteList notes={unchecked} limit={20} settle={settle} />
          </div>
        )}
        {!!inherited.length && (
          <Collapsible className="group">
            <CollapsibleTrigger className="flex cursor-pointer items-center gap-1 text-left flex cursor-pointer items-center gap-1.5 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
              <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" /> Already in the original · {inherited.length}
            </CollapsibleTrigger><CollapsibleContent>
            <p className="text-muted-foreground mt-1 text-xs leading-snug">The fix did not introduce these, so they do not count against it. Fix them in their own round if they matter.</p>
            <div className="mt-2">
              <NoteList notes={inherited.map((n) => ({ ...n, text: n.text.replace(/ \(already in the original\)$/, "") }))} limit={20} />
            </div>
          </CollapsibleContent></Collapsible>
        )}
        {!!resolved.length && (
          <Collapsible className="group">
            <CollapsibleTrigger className="flex cursor-pointer items-center gap-1 text-left flex cursor-pointer items-center gap-1.5 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
              <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" /> Fixed · {resolved.length}
            </CollapsibleTrigger><CollapsibleContent>
            <div className="mt-2">
              <NoteList notes={resolved} limit={20} struck />
            </div>
          </CollapsibleContent></Collapsible>
        )}
      </div>
    )
  }


  return (
    <div className="space-y-5">
      <section>{body}</section>
      {/* a fix: how the live checks compare with the original's */}
      {fixed && (
        <section>
          <h3 className="mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Live accessibility checks · the fix</h3>
          <ScanByWidth r={a11y?.draft} before={a11y?.current} />
        </section>
      )}
      <Settled entry={entry} settle={settle} map={settled} />
    </div>
  )
}
