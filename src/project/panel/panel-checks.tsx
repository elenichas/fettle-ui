/**
 * The Checks tab: only what the canvas found, grouped, with a hint of which fix suits each group.
 * With a fix on screen it re-checks the fix (scanner rules on the fixed code, live scan on the fixed render).
 */
import { findingRows } from "../model/finding-text"
import { createContext, useContext, useEffect, useState } from "react"
import { Archive, ArrowUpRight, Check, ChevronDown, ChevronRight, Eye, PenTool, Sparkles, Tag, Undo2, Wand2 } from "lucide-react"
import { markFinding, selectorFor } from "../fixes/mark-finding"
import { themeDriftNow } from "../canvases/components/pages"
import { useDraftCodes } from "../model/draft-codes"
import { FindingLink, TARGET_CURSOR, type Link } from "./finding-link"
import { buttonsIn } from "../fixes/consolidate"
import { classesOf, drawnElsewhere, openNow, remainingIn, useFixCheck } from "./fix-remaining"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Entry, Note } from "../model/types"
import { LEVEL_ICON, type FrameA11y } from "../frames/project-frame"
import { autofixBlocked, openFindings, type FixType } from "../model/review-model"
import { familyText } from "./family-text"
import { GROUPS, countGroups, groupOf } from "../model/finding-groups"
import type { FindingGroup, SettleReason } from "../model/finding"
import { OTHER, ROUTE, buttonsFor, issueOf, type IssueType, type Route } from "../fixes/issues"
import { actionById } from "../specs/fixes"
import { SETTLE_LABEL, dispositionFor, settledOf, type Disposition } from "../model/decisions"
import type { ResponsiveResult } from "../model/responsive"
import type { Reach } from "../canvases/flows/flows"
import { ThemeChecks } from "./theme-align-panel"
import { Button } from "@/components/ui/button"
import { promptDialog } from "@/components/confirm"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { myName } from "@/canvas/presence"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

export type RoutingInfo = {
  /** The repo component this entry shows, when it is exactly one. */
  self: string | null
  entries: Record<string, Entry>
  uses: (name: string) => number
  reach: Reach | null
  openEntry: (id: string) => void
  openScreen: (key: string) => void
}




/** What a finding means in plain words: why it matters, and how to fix it (rules/explain.ts). */
/**
 * The rule's "To fix" says what Autofix does when it can. Whether it can depends on this case (how the code is written,
 * the policies), so that sentence follows the button actually offered: here, the route the findings take.
 */
export function fixText(fix: string, route: Route | "other" | undefined): string {
  if (!route || route === "autofix" || route === "check-by-eye") return fix
  const sentences = fix.split(/(?<=\.)\s+/)
  const said = sentences.filter((x) => !/^Autofix\b/.test(x))
  if (said.length === sentences.length) return fix
  // what the offered action says instead (specs/fixes.json, insteadOfAutofix)
  const instead = route === "other" ? "" : (actionById(route).insteadOfAutofix ?? "")
  return [...said, instead].filter(Boolean).join(" ")
}

/**
 * Settle a finding that a fix will not change, for one of the reasons everything is set aside for
 * (src/project/model/finding.ts): kept on purpose, not a real problem (the check is wrong here, or you looked and it
 * is fine), or filed elsewhere. Saved with the project; everyone sees the reason.
 */
function Settle({ texts, settle, label = "Settle", button }: { texts: string[]; settle: Settler; label?: string; button?: string }) {
  const pick = async (reason: SettleReason) => {
    const note = await promptDialog({
      title: reason === "intentional" ? "Why is it kept as it is?" : reason === "filed" ? "Where is it filed?" : "Why is it not a real problem?",
      description: `${reason === "filed" ? "A link to the issue, or a few words. " : ""}Your team sees in Fettle UI that you settled it, and why. Nothing changes in the repo.`,
      placeholder: reason === "filed" ? "https://… or the ticket" : reason === "not-real" ? "Looked at it at every width: it reads fine" : "The reason",
      action: "Settle",
      required: reason !== "not-real",
    })
    if (note === null) return
    if (reason !== "not-real" && !note.trim()) return
    const url = reason === "filed" && /^https?:\/\//.test(note.trim()) ? note.trim() : undefined
    const by = myName()
    for (const text of texts) settle.set(text, { ...dispositionFor(reason, url ? "" : note.trim(), url), by })
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={button ? "outline" : "quiet"} size="xs" className={button} tooltip={`${texts.length > 1 ? "Set these findings aside" : "Set this finding aside"} without changing the code: kept on purpose, not a real problem, or filed elsewhere. Your reason is kept with the project, and everyone sees it.`}>
          {button && <Archive className="size-3" />} {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {(["not-real", "intentional", "filed"] as const).map((r) => (
          <DropdownMenuItem key={r} onSelect={() => void pick(r)} className="flex-col items-start gap-0">
            <span className="font-medium">{SETTLE_LABEL[r]}</span>
            <span className="text-muted-foreground text-xs leading-snug">
              {r === "not-real" ? "The check is wrong here, or you looked and it is fine." : r === "intentional" ? "A real gap, kept on purpose. Needs a reason." : "Tracked elsewhere. Add the link."}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** For a live finding's text, the commit where it first appeared, if a merge brought it. */
type NewSince = (text: string) => { commit: string; log: string[] } | undefined
const NewCtx = createContext<NewSince>(() => undefined)
/** The entry whose findings are listed: where pointing at one marks its element on the canvas. */
const EntryCtx = createContext<string | null>(null)
/** The component that draws what a finding is about, when it is not this entry's own: its name, and going to it. */
const OwnerCtx = createContext<((text: string) => { name: string; reach: string; open: () => void } | null) | null>(null)
/** Naming a control that has none (the panel asks for the name and writes it where the control is drawn). */
const NameCtx = createContext<((n: Note) => void) | null>(null)

type Settler = { get: (text: string) => Disposition | undefined; set: (text: string, d: Omit<Disposition, "at"> | null) => void }

/** A finding in few words: the kind and type are already said by the card and row it is in. */
function shortText(text: string): string {
  if (text.startsWith("Consistency: ")) return familyText(text)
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

/**
 * A finding, in the one format every check uses (finding-text.ts): what is wrong, in bold on one line, and under it
 * where it is (the element or the file), with whatever leads there (`children`: the component that draws it).
 */
function FindingText({ note, struck, children }: { note: Note; struck?: boolean; children?: React.ReactNode }) {
  const { what, where } = findingRows(note, shortText)
  return (
    <span className={cn("min-w-0 flex-1", struck && "text-muted-foreground")}>
      <span className={cn("block truncate font-medium", struck && "line-through decoration-border")} title={note.text}>
        {what}
      </span>
      {(where || children) && (
        <span className="text-muted-foreground flex min-w-0 items-baseline text-xs">
          {where && <span className="truncate" title={where}>{where}</span>}
          {children}
        </span>
      )}
    </span>
  )
}

function NoteList({ notes, limit = 5, struck, settle, fixOne }: { notes: Note[]; limit?: number; struck?: boolean; settle?: Settler; /** Autofix for one finding alone */ fixOne?: (classes: string[]) => void; /** the fix offered for them, which the explanation follows */ route?: Route | "other" }) {
  const [all, setAll] = useState(false)
  const newSince = useContext(NewCtx)
  // pointing at a finding marks what it is about on the canvas, in red (fixes/mark-finding.ts)
  const entryId = useContext(EntryCtx)
  const ownerOf = useContext(OwnerCtx)
  // (and a dotted line runs from it to that element, with a red target for a pointer: finding-link.tsx)
  const [link, setLink] = useState<(Link & { text: string }) | null>(null)
  const mark = (f: Note | null, row?: HTMLElement) => {
    if (!entryId || struck) return
    const to = markFinding(entryId, f)
    setLink(f && row && to.length ? { text: f.text, from: row.getBoundingClientRect(), to } : null)
  }
  useEffect(() => () => void (entryId && markFinding(entryId, null)), [entryId])
  // the same problem in several places ("Text contrast 3.27:1" on five texts): said once, its places under it
  const by = new Map<string, Note[]>()
  for (const f of notes) {
    const k = `${f.level}|${findingRows(f, shortText).what}`
    by.set(k, [...(by.get(k) ?? []), f])
  }
  const groups = [...by.values()]
  const shown = all ? groups : groups.slice(0, limit)
  const hover = (f: Note) => ({
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => mark(f, e.currentTarget),
    onMouseLeave: () => mark(null),
    style: link?.text === f.text ? { cursor: TARGET_CURSOR } : undefined,
  })
  const lit = (f: Note) => link?.text === f.text && "bg-danger/5 text-danger"
  // drawn by another component: the fix belongs there, and reaches every screen that shows it
  const owner = (f: Note) => {
    const o = !struck && ownerOf?.(f.text)
    return o ? (
      <Button variant="link" size="inline" onClick={o.open} className="ml-1.5 shrink-0 text-xs underline underline-offset-2" title={`${o.name} draws this, so it is fixed there: ${o.reach}. Go to ${o.name}.`}>
        in {o.name} <ArrowUpRight className="size-3" />
      </Button>
    ) : null
  }
  // on the right of a finding's row: new since, Settle, Autofix
  const after = (f: Note) =>
    !struck && (
      <>
        {newSince(f.text) && (
          <span className="mt-0.5 shrink-0 rounded bg-danger px-1 py-px text-xs font-semibold text-on-status" title={`Passed before. Appeared when main moved to ${newSince(f.text)!.commit}, with:\n${newSince(f.text)!.log.join("\n") || "(commits not known)"}`}>
            New in {newSince(f.text)!.commit}
          </span>
        )}
        {settle && <Settle texts={[f.text]} settle={settle} />}
        {fixOne && classesOf(f) && (
          <Button variant="ghost" size="xs" onClick={() => fixOne(classesOf(f)!)} className={ROUTE.autofix.className} title="Autofix this one only, by rules. No AI. It can be undone.">
            <Wand2 className="size-3" /> Autofix
          </Button>
        )}
      </>
    )
  return (
    <div>
      <ul className="space-y-1.5">
        {shown.map((group, i) => {
          const [f] = group
          const L = struck ? { icon: Check, className: "text-success" } : LEVEL_ICON[f.level]
          if (group.length === 1)
            return (
              <li key={i} {...hover(f)} className={cn("-mx-1.5 flex items-start gap-2 rounded-md px-1.5 py-0.5 text-ui leading-snug transition-colors", lit(f))}>
                <L.icon className={cn("mt-0.5 size-3.5 shrink-0", L.className)} />
                <FindingText note={f} struck={struck}>
                  {owner(f)}
                </FindingText>
                {after(f)}
              </li>
            )
          const { what } = findingRows(f, shortText)
          return (
            <li key={i} className="text-ui leading-snug">
              <div className="flex min-h-6 items-center gap-2">
                <L.icon className={cn("size-3.5 shrink-0", L.className)} />
                <span className={cn("min-w-0 flex-1 font-medium", struck && "text-muted-foreground line-through decoration-border")}>
                  {what} <span className="text-muted-foreground text-xs font-normal tabular-nums">· {group.length} places</span>
                </span>
                {/* every place at once (when the kind has other problems too; otherwise its own Settle above does it) */}
                {settle && !struck && groups.length > 1 && <Settle texts={group.map((n) => n.text)} settle={settle} label="Settle all" />}
              </div>
              <ul className="pl-5.5">
                {group.map((n, j) => (
                  <li key={j} {...hover(n)} className={cn("-mx-1.5 flex min-h-6 items-center gap-2 rounded-md px-1.5 text-xs transition-colors [&_button]:h-5", lit(n))}>
                    <span className="text-muted-foreground flex min-w-0 flex-1 items-baseline">
                      <span className="truncate" title={n.text}>{findingRows(n, shortText).where ?? shortText(n.text)}</span>
                      {owner(n)}
                    </span>
                    {after(n)}
                  </li>
                ))}
              </ul>
            </li>
          )
        })}
      </ul>
      <FindingLink link={link} />
      {groups.length > limit && (
        <Button variant="link-quiet" size="inline" onClick={() => setAll((x) => !x)} className="mt-1.5 text-xs">
          {all ? "Show fewer" : `Show ${groups.length - limit} more`}
        </Button>
      )}
    </div>
  )
}

/**
 * What another component draws inside this one (a TabBar in the frame): its findings are counted on it, once, and fixed
 * there, so every screen that shows it gets the fix. Listed here so nothing seen on the frame goes unexplained.
 */
function Elsewhere({ notes, routing }: { notes: Array<Note & { owner: string }>; routing: RoutingInfo }) {
  if (!notes.length) return null
  const by = new Map<string, number>()
  for (const n of notes) by.set(n.owner, (by.get(n.owner) ?? 0) + 1)
  return (
    <section className="rounded-lg border px-3 py-2.5 text-xs">
      <h3 className="text-ui font-semibold">Drawn by other components</h3>
      <p className="text-muted-foreground mt-0.5 leading-snug">Shown in this frame, but they belong to the component that draws them: counted and fixed there, not here.</p>
      <ul className="mt-2 space-y-1">
        {[...by].map(([owner, n]) => {
          const e = routing.entries[owner]
          return (
            <li key={owner} className="flex items-center gap-2">
              <span className="min-w-0 flex-1">
                <b>{owner}</b> · {n} finding{n === 1 ? "" : "s"}
              </span>
              {e && (
                <Button variant="link" size="inline" onClick={() => routing.openEntry(e.id)} className="text-xs underline underline-offset-2">
                  Go to {owner} <ArrowUpRight className="size-3" />
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Findings a reviewer settled, with the reason, and a way to reopen them. */
function Settled({ entry, settle, map }: { entry: Entry; settle: Settler; map: Record<string, Disposition> }) {
  const list = Object.entries(map)
  if (!list.length) return null
  return (
    <Collapsible className="group">
      <CollapsibleTrigger className="flex cursor-pointer items-center gap-1 text-left flex cursor-pointer items-center gap-1.5 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
        <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" /> Settled · {list.length}
      </CollapsibleTrigger><CollapsibleContent>
      <ul className="mt-2 space-y-1.5">
        {list.map(([k, d]) => (
          <li key={k} className="flex gap-2 text-xs leading-snug">
            <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
            <span className="min-w-0 flex-1">
              <span className="text-muted-foreground">{k}</span>
              <span className="block text-xs">
                <b>{SETTLE_LABEL[settledOf(d).reason]}</b>
                {d.note && ` · ${d.note}`}
                {d.url && (
                  <>
                    {" · "}
                    <a href={d.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                      link
                    </a>
                  </>
                )}{" "}
                <span className="text-muted-foreground">
                  · {d.by ? `${d.by}, ` : ""}
                  {new Date(d.at).toLocaleDateString()}
                </span>
              </span>
            </span>
            <Button variant="link-quiet" size="inline" onClick={() => settle.set(k, null)} className="text-xs" title={`Reopen this finding on ${entry.title}`}>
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
 * Findings grouped by issue type, each with the buttons its type offers (specs/fixes.json). Autofix (and Check by eye's
 * scrims) only when the dry run shows the rules would change something for it; otherwise what the spec offers for
 * that case: the agent, with Edit as a second option where the fix is one small visual change.
 */
function Grouped({ notes, onSuggest, blocked, settle, preview }: { notes: Note[]; onSuggest?: (t: FixType, only?: string[][], /** the element to start on, for Edit */ select?: string | null, /** one finding: only its policies' rules run */ policies?: string[], /** the kind it was asked on (the agent) */ kind?: string) => void; blocked?: boolean; settle?: Settler; preview?: AutofixPreview }) {
  const acting = new Set((preview?.changes ?? []).map((c) => c.policy).filter(Boolean))
  const entryId = useContext(EntryCtx)
  const nameIt = useContext(NameCtx)
  const groups = new Map<string, { type: IssueType | null; notes: Note[] }>()
  for (const n of notes) {
    const type = issueOf(n)
    const k = type?.id ?? "other"
    groups.set(k, { type, notes: [...(groups.get(k)?.notes ?? []), n] })
  }
  return (
    <div className="divide-y">
      {[...groups.values()].map(({ type, notes: list }) => {
        const rulesAct = !!type && type.policies.some((p) => acting.has(p))
        // Autofix can act unless the dry run shows nothing for it, or it is blocked; Check by eye's rules only when they act
        const canAct = type?.route === "check-by-eye" ? rulesAct : !(blocked || (preview && !rulesAct))
        const [route, second] = buttonsFor(type, canAct)
        // text over a photo, and no scrim the rules can strengthen: only a person can judge it, with the agent's help
        const byEye = type?.route === "check-by-eye" && !rulesAct
        const press = (r: Route | "other") => {
          if (r === "name") return nameIt?.(list[0])
          // Edit starts on what the finding is about (the first of them, when there are several)
          if (r === "edit") return onSuggest?.("manual", undefined, entryId ? list.map((n) => selectorFor(entryId, n)).find(Boolean) : null)
          // this kind's findings only: their classes where each has some, and only the rules of its policies
          if (r === "autofix") return onSuggest?.("autofix", list.every((n) => classesOf(n)) ? list.map((n) => classesOf(n)!) : undefined, undefined, type?.policies)
          if (r === "check-by-eye") return onSuggest?.("autofix", undefined, undefined, type?.policies)
          if (r === "agent") return onSuggest?.("ai", undefined, undefined, undefined, type?.id ?? OTHER.id)
        }
        const can = (r: Route | "other") => r !== "other" && r !== "consolidate" && (r !== "name" || !!nameIt) && !!onSuggest
        const icon = (r: Route | "other") => (r === "autofix" ? <Wand2 className="size-3" /> : r === "agent" ? <Sparkles className="size-3" /> : r === "edit" ? <PenTool className="size-3" /> : r === "name" ? <Tag className="size-3" /> : r === "check-by-eye" ? <Eye className="size-3" /> : null)
        const label = (r: Route | "other") => (r === "agent" ? actionById("agent").button : r === "autofix" && list.length > 1 ? `${ROUTE.autofix.label} these ${list.length}` : ROUTE[r].label)
        // on the group's row: an icon and a word or two ("Ask agent", not "Ask the agent")
        const short = (r: Route | "other") => (r === "agent" ? "Ask agent" : r === "autofix" ? ROUTE.autofix.label : label(r))
        const R = ROUTE[route]
        return (
          // level 2, the kind of problem: folds open and shut; its name and count on the left, what to do on the right
          <Collapsible asChild defaultOpen key={type?.id ?? "other"}>
            <section className="group/kind px-3 py-2">
              {/* the actions keep their words (an icon and one or two); where the name and they do not fit, they go under it, on the right */}
              <div className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1">
                <CollapsibleTrigger className="hover:text-foreground flex min-w-32 flex-1 cursor-pointer items-center gap-1.5 text-left text-ui font-semibold">
                  <ChevronRight className="text-muted-foreground size-3.5 shrink-0 transition-transform group-data-[state=open]/kind:rotate-90" />
                  <span className="leading-tight">
                    {type?.title ?? OTHER.title} <span className="text-muted-foreground text-xs font-normal tabular-nums">{list.length}</span>
                  </span>
                </CollapsibleTrigger>
                <div className="ml-auto flex shrink-0 items-center gap-1">
                  {settle && <Settle texts={list.map((n) => n.text)} settle={settle} label="Settle" button={ACTION} />}
                  {second && second !== "other" && (
                    <Button variant={second === "agent" ? "ghost" : "outline"} size="xs" disabled={!can(second)} onClick={() => press(second)} className={cn("disabled:cursor-default", second === "agent" ? ROUTE[second].className : ACTION)} tooltip={ROUTE[second].hint}>
                      {icon(second)} {short(second)}
                    </Button>
                  )}
                  <Button variant={route === "agent" ? "ghost" : "outline"} size="xs"
                    disabled={!can(route)}
                    onClick={() => can(route) && press(route)}
                    className={cn("disabled:cursor-default", route === "agent" ? R.className : ACTION)}
                    tooltip={byEye ? BY_EYE : route === "check-by-eye" ? `${R.hint} ${actionById("check-by-eye").rulesActHint}` : R.hint}
                  >
                    {icon(route)} {short(route)}
                  </Button>
                </div>
              </div>
              {/* level 3, its findings: indented under its name. One finding: the Settle above is enough; several: each has its own */}
              <CollapsibleContent className="mt-1.5 pl-5">
                <NoteList notes={list} route={route} settle={list.length > 1 ? settle : undefined} fixOne={route === "autofix" && list.length > 1 && onSuggest ? (classes) => onSuggest("autofix", [classes], undefined, type?.policies) : undefined} />
              </CollapsibleContent>
            </section>
          </Collapsible>
        )
      })}
    </div>
  )
}

/** The look of a finding group's actions (Settle, Edit, Autofix…): one style, an icon each; the agent keeps its own. */
const ACTION = "h-6 gap-1 px-2 text-xs font-medium text-foreground"

/** What a person does about contrast that only they can judge (text over a photo or a see-through surface). */
const BY_EYE = actionById("check-by-eye").rulesCannotActHint!

/** What the fix took care of, as a card like the kinds above it: each finding, with a way to take that one fix back. */
function FixedCard({ notes, onRevert }: { notes: Note[]; onRevert?: (classes: string[]) => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const revert = async (n: Note) => {
    setBusy(n.text)
    setErr(null)
    try {
      await onRevert!(classesOf(n)!)
    } catch (e) {
      setErr(String((e as Error).message))
    } finally {
      setBusy(null)
    }
  }
  return (
    <section className="overflow-hidden rounded-lg border">
      <header className="bg-muted/40 flex items-center gap-2 border-b px-3 py-2" title="Findings this fix took care of. They are fixed on the canvas; the repo has them until you send the fix.">
        <span className="size-2 shrink-0 rounded-full bg-success" aria-hidden="true" />
        <h3 className="text-ui font-semibold">Fixed</h3>
        <span className="text-muted-foreground text-xs tabular-nums">{notes.length}</span>
      </header>
      <ul className="space-y-1.5 px-3 py-2.5">
        {notes.map((n) => (
          <li key={n.text} className="flex items-start gap-2 text-ui leading-snug">
            <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
            <FindingText note={n} struck />
            {onRevert && classesOf(n) && (
              <Button variant="quiet" size="xs" disabled={busy !== null} onClick={() => void revert(n)} className="hover:bg-accent text-muted-foreground hover:text-foreground flex h-6 items-center rounded-md border px-2 text-xs font-medium" title="Take this one fix back: its code goes back to what the repo has. The other fixes stay.">
                <Undo2 className="size-3" /> {busy === n.text ? "Reverting…" : "Revert"}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {err && <p className="border-t px-3 py-2 text-xs text-danger">{err}</p>}
    </section>
  )
}

/** One group of findings (finding-groups.ts) as a card: its name and count (what it means on hover), then its types. */
function GroupCard({ group, counts, children }: { group: FindingGroup; counts: ReturnType<typeof countGroups>[number]; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg border">
      {/* level 1, the category: the largest type, and its total (as the badge on the card says it) */}
      <header className="bg-muted/40 flex cursor-help items-center gap-2 border-b px-3 py-2.5" title={GROUPS[group].hint}>
        <span className={cn("size-2 shrink-0 rounded-full", GROUPS[group].dot)} aria-hidden="true" />
        <h3 className="text-sm font-semibold">{GROUPS[group].heading}</h3>
        <span className="text-muted-foreground text-sm tabular-nums">{counts.n}</span>
      </header>
      {children}
    </section>
  )
}

/** The open findings, a card per group, each grouped by issue type. */
function GroupCards({ open, ...rest }: { open: Note[] } & Omit<Parameters<typeof Grouped>[0], "notes">) {
  return (
    <>
      {countGroups(open).map((c) => (
        <GroupCard key={c.group} group={c.group} counts={c}>
          <Grouped notes={open.filter((x) => groupOf(x) === c.group)} {...rest} />
        </GroupCard>
      ))}
    </>
  )
}

export function ChecksTab(props: Parameters<typeof ChecksBody>[0] & { newSince: Record<string, string>; logs: Record<string, string[]>; /** name a control that has none */ onName?: (n: Note) => void; /** the component that draws what a finding is about, when it is another one */ ownerOf?: (text: string) => { name: string; reach: string; open: () => void } | null }) {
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
      <EntryCtx.Provider value={props.entry.id}>
        <NameCtx.Provider value={props.onName ?? null}>
          <OwnerCtx.Provider value={props.ownerOf ?? null}>
            <ChecksBody {...props} />
          </OwnerCtx.Provider>
        </NameCtx.Provider>
      </EntryCtx.Provider>
    </NewCtx.Provider>
  )
}

function ChecksBody({ project, entry, a11y, fixed, onSuggest, onRevert, settle, settled, reviewClosed, preview, routing }: { project: Project; entry: Entry; a11y?: FrameA11y; fixed: boolean; onSuggest: (t: FixType, only?: string[][], /** the element to start on, for Edit */ select?: string | null, /** one finding: only its policies' rules run */ policies?: string[], /** the kind it was asked on (the agent) */ kind?: string) => void; /** take one fix back */ onRevert?: (classes: string[]) => Promise<void>; responsive: ResponsiveResult | null; allWidths: boolean; showAllWidths: () => void; routing: RoutingInfo; settle: Settler; settled: Record<string, Disposition>; reviewClosed: boolean; preview?: AutofixPreview }) {
  // (the Theme's list follows the fixes made on components and screens)
  useDraftCodes(project.manifest.id)
  const check = useFixCheck(project, entry, fixed, a11y?.draft?.at)
  const draftNotes = check.notes
  const disposition = (t: string) => settle.get(t)

  let body: React.ReactNode
  let elsewhere: Array<Note & { owner: string }> = []
  // (a file that builds its own buttons asks about each in its own card, above: not listed again as a corner to fix)
  const asksButtons = buttonsIn(project, entry.pageFile ?? entry.where?.replace(/:\d+$/, "")).length > 0
  if (!fixed) {
    // (on a screen, a button built there is asked about in its own card, above: not listed again as a corner to fix)
    const split = drawnElsewhere(openFindings({ entry, result: a11y?.current, reviewClosed, disposition }).filter((n) => !(asksButtons && n.check === "theme-button-corners")), { entry, findings: a11y?.current?.findings, owners: routing.entries })
    const open = split.mine
    elsewhere = split.theirs
    // the Theme entry: what breaks the theme, from the scan, fixed on the canvas or not (theme-align-panel.tsx)
    const drift = entry.id === "themes" ? themeDriftNow(project).filter((n) => !disposition(n.text)) : []
    const themeView = drift.length ? (
      <ThemeChecks
        project={project}
        notes={drift}
        settle={(texts) => <Settle texts={texts} settle={settle} label={texts.length > 1 ? "Settle all" : "Settle"} button={ACTION} />}
      />
    ) : null
    body = themeView ? (
      <div className="space-y-3">
        {themeView}
        <GroupCards open={open.filter((x) => !x.check?.startsWith("theme-"))} onSuggest={onSuggest} blocked={!!autofixBlocked(entry)} settle={settle} preview={preview} />
      </div>
    ) : (
      <div>
        {open.length ? (
          <div className="space-y-3">
            <GroupCards open={open} onSuggest={onSuggest} blocked={!!autofixBlocked(entry)} settle={settle} preview={preview} />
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
    // The fix: the same list as before it, minus what the fix took care of. Findings about classes are re-checked on
    // the fix's code, rule-checkable ones by the scanner's rules, live ones on its render; what no rule can re-check
    // stays until a person settles it.
    // (the same list the header and the card count: openNow)
    const { resolved: inCode } = remainingIn(reviewClosed ? [] : (entry.findings ?? []), check)
    // and what the live checks found on the repo's version that the fix's render no longer has (once it was measured)
    const now = new Set((a11y?.draft?.findings ?? []).map((f) => `${f.check}\u0000${f.what}`))
    // (a finding counts as gone only where the fix was measured: at its width, once the fix's re-check has reached it.
    // A first re-check at fewer widths than the original's would otherwise list as fixed what it has not looked at yet)
    const measured = new Set(a11y?.draft?.viewports ?? (a11y?.draft?.findings ?? []).map((f) => f.viewport ?? "Frame"))
    const reached = (f: { viewport?: string }) => !f.viewport || f.viewport === "Frame" || measured.has(f.viewport)
    const liveGone = a11y?.draft && draftNotes !== null ? openFindings({ entry: { ...entry, findings: [] }, result: a11y?.current ? { ...a11y.current, findings: a11y.current.findings.filter((f) => reached(f) && !now.has(`${f.check}\u0000${f.what}`)) } : undefined, disposition }) : []
    const resolved = [...inCode, ...liveGone]
    const split = drawnElsewhere(openNow({ entry, fixed: true, result: a11y?.draft, reviewClosed, check, disposition }).filter((n) => !(asksButtons && n.check === "theme-button-corners")), { entry, findings: a11y?.draft?.findings, owners: routing.entries })
    const open = split.mine
    elsewhere = split.theirs
    body = (
      <div className="space-y-3">
        {draftNotes === null && <p className="text-muted-foreground text-xs">Re-checking the fix…</p>}
        {open.length ? (
          <GroupCards open={open} onSuggest={onSuggest} blocked={!!autofixBlocked(entry)} settle={settle} preview={preview} />
        ) : (
          draftNotes !== null && (
            <p className="flex items-center gap-1.5 text-ui font-medium text-success">
              <Check className="size-3.5" /> No issues left: the fix passes every check.
            </p>
          )
        )}
        {!!resolved.length && <FixedCard notes={resolved} onRevert={onRevert} />}
      </div>
    )
  }


  // Autofix all: everything the rules can change on this component, every kind at once (a finding's own Autofix
  // changes that finding only)
  const all = preview?.changes.length ?? 0
  return (
    <div className="space-y-5">
      {!autofixBlocked(entry) && all > 1 && (
        <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs">
          <span className="text-muted-foreground min-w-0 flex-1">The rules can make {all} changes in the code here (a finding can take several). Each finding&apos;s own Autofix changes that finding only.</span>
          <Button variant="ghost" size="xs" onClick={() => onSuggest("autofix")} className={ROUTE.autofix.className} title={`Autofix everything the rules can on ${entry.title}: ${all} changes, every kind at once. No AI. Each can be reverted.`}>
            <Wand2 className="size-3" /> Autofix all
          </Button>
        </div>
      )}
      <section>{body}</section>
      <Elsewhere notes={elsewhere} routing={routing} />
      <Settled entry={entry} settle={settle} map={settled} />
    </div>
  )
}
