import { useCallback, useMemo } from "react"
import { readStored, useStored } from "./store"
import { policyBrief, type PolicyChoices } from "../fixes/policies"
import { describeEdit, manualApi, type ManualEdit } from "./manual"
import { draftKey, type Project } from "@/projects"
import { DECISIONS, type Decision, type Entry } from "./types"
import { draftApi, type DraftFile } from "./draft-api"
import { consolidationBrief, readPlan } from "../fixes/consolidate"
import { storageKey } from "@/lib/storage"
import type { SettleReason, Settled } from "./finding"

export type DecisionRecord = { status: Decision | null; note: string; at: string; /** For merge / variant: the component it goes with. */ target?: string; /** The draft version (hash) that was approved. */ version?: string }
export type Decisions = ReturnType<typeof useDecisions>

/** Review decisions for one project, saved in the project (src/projects/<id>/review/decisions.json). */
export function useDecisions(projectId: string) {
  const [map, setMap] = useStored<Record<string, DecisionRecord>>(projectId, "decisions", {}, storageKey("decisions", projectId))
  const set = useCallback(
    (id: string, status: Decision | null, note?: string, target?: string, version?: string) => {
      setMap((m) => {
        const prev = m[id]
        const next = { status, note: note ?? prev?.note ?? "", at: new Date().toISOString(), ...(target ? { target } : {}), ...(version ? { version } : {}) }
        if (!next.status && !next.note) {
          const rest = { ...m }
          delete rest[id]
          return rest
        }
        return { ...m, [id]: next }
      })
    },
    [setMap],
  )
  const clear = useCallback(() => setMap({}), [setMap])
  return { map, get: (id: string) => map[id] as DecisionRecord | undefined, set, clear, count: Object.values(map).filter((d) => d.status).length }
}

/* ───────────────────────── finding dispositions ───────────────────────── */

/**
 * What a reviewer concluded about one finding that a fix will not (or cannot) change:
 * - checked: looked at it by eye (text over a photo, a gradient) and it is fine
 * - accepted: a real gap, accepted on purpose (a product rule waived, a brand choice), with a reason
 * - not-an-issue: the check is wrong here (measured mid-animation, placeholder content, hidden content)
 * A disposition is tied to the finding's wording; if the finding changes, it is open again.
 */
export type Disposition = {
  state: "checked" | "accepted" | "not-an-issue"
  note: string
  at: string
  /** What was measured when it was settled (a contrast ratio, a target's smaller side): a clearly worse one reopens it. */
  measured?: number
  /** Why it was set aside, as everywhere (src/project/model/finding.ts). Records saved before have only `state`. */
  reason?: SettleReason
  /** Where it was filed (an issue tracker's link), for "filed". */
  url?: string
  /** Who settled it: the name they go by on the canvas (presence.tsx). Records saved before have none. */
  by?: string
}
/** The shared reasons, in plain words. */
export const SETTLE_LABEL: Record<SettleReason, string> = { intentional: "Intentional", "not-real": "Not a real problem", filed: "Filed" }
/** The state older readers (the Audit, Flows, Map) know, for each reason. */
const STATE_OF: Record<SettleReason, Disposition["state"]> = { intentional: "accepted", "not-real": "not-an-issue", filed: "accepted" }

/** A disposition as the shared Settled: its reason, or the one its older state stands for. */
export function settledOf(d: Disposition): Settled {
  const reason: SettleReason = d.reason ?? (d.state === "accepted" ? "intentional" : "not-real")
  return { reason, at: d.at, ...(d.note ? { note: d.note } : {}), ...(d.url ? { url: d.url } : {}) }
}
/** A disposition to save for a reason: the reason, and the older state it stands for so every reader still knows it. */
export const dispositionFor = (reason: SettleReason, note: string, url?: string): Omit<Disposition, "at"> => ({ state: STATE_OF[reason], reason, note, ...(url ? { url } : {}) })
/** The stable part of a finding: what was checked and on which element, without a value that drifts between scans. */
/**
 * The key a settlement is kept under. A live finding (about an element on screen) is kept without its numbers: what was
 * measured, and the element's own text, change by themselves. A finding read from the code is kept as written: its
 * numbers are what tell it apart (text-[15px] and text-[16px] are two findings, settled one at a time).
 */
const keys = new Map<string, string>()
const findingKey = (text: string) => {
  let k = keys.get(text)
  if (k === undefined) {
    if (keys.size > 20000) keys.clear()
    keys.set(text, (k = text.startsWith("Accessibility: ") ? withoutNumbers(text) : text.trim()))
  }
  return k
}
/** (how every key was kept before code findings kept their numbers: still read, so settlements saved then still apply) */
const withoutNumbers = (text: string) =>
  text
    .replace(/^Accessibility: /, "")
    .replace(/ \d+(\.\d+)?(:1|px| ?×\d+px)/g, "")
    .replace(/ \((Phone|Tablet|Desktop)\)$/, "")
    // numbers in the element's own text change by themselves (a countdown, a date, a count): “203 days” is “202 days” tomorrow
    .replace(/\d+/g, "#")
    .trim()

/**
 * The number a live check measured, when a higher one is better: a contrast ratio ("3.1:1"), or a target's smaller
 * side ("20×32px"). undefined for anything else.
 */
export function measuredOf(finding: string): number | undefined {
  if (/contrast/i.test(finding)) {
    const m = finding.match(/(\d+(?:\.\d+)?):1/)
    return m ? Number(m[1]) : undefined
  }
  if (/target size/i.test(finding)) {
    const m = finding.match(/(\d+(?:\.\d+)?)\s*×\s*(\d+(?:\.\d+)?)px/)
    return m ? Math.min(Number(m[1]), Number(m[2])) : undefined
  }
  return undefined
}
/** Clearly worse than when it was settled: a contrast 0.25 lower, a target 2px smaller. Small drifts stay settled. */
const worse = (finding: string, then?: number) => {
  const now = measuredOf(finding)
  if (now === undefined || then === undefined) return false
  return /contrast/i.test(finding) ? now < then - 0.25 : now < then - 2
}

/** A bucket of settlements by their key (worked out once per bucket: every finding on every screen asks it). */
const indexed = new WeakMap<Record<string, Disposition>, Map<string, Disposition>>()
function byKeyOf(bucket: Record<string, Disposition>) {
  let m = indexed.get(bucket)
  if (!m) {
    m = new Map()
    for (const [x, d] of Object.entries(bucket)) if (!m.has(findingKey(x))) m.set(findingKey(x), d)
    indexed.set(bucket, m)
  }
  return m
}

/**
 * The settlement that applies to a finding: on its entry, or shared by its owner; none when the finding got clearly
 * worse since it was settled. Pure, for the hook below and for tests.
 */
export function lookupDisposition(map: Record<string, Record<string, Disposition>>, entry: string, finding: string, owner?: string): Disposition | undefined {
  const k = findingKey(finding)
  const find = (bucket?: Record<string, Disposition>) => bucket && (bucket[k] ?? byKeyOf(bucket).get(k))
  // a code finding settled before its key kept its numbers
  const old = (bucket?: Record<string, Disposition>) => (finding.startsWith("Accessibility: ") ? undefined : bucket?.[withoutNumbers(finding)])
  const d = find(map[entry]) ?? old(map[entry]) ?? (finding.startsWith("Accessibility: ") && owner ? find(map[`*@${owner}`]) : undefined)
  return d && !worse(finding, d.measured) ? d : undefined
}

/** Two copies of one settle (its entry's and its owner's): the same reason, words and person, saved within a moment. */
const sameSettle = (a: Disposition, b: Disposition) =>
  a.state === b.state && a.reason === b.reason && a.note === b.note && a.by === b.by && Math.abs(Date.parse(a.at) - Date.parse(b.at)) < 2000

export type Dispositions = ReturnType<typeof useDispositions>
/**
 * Settled findings. A live finding (about an element on screen) is the same finding wherever its owner shows: its
 * component, and every screen with that component. So it is shared under its owner ("*@Button"), never across owners:
 * accepting Alpha's "Save" button does not accept Beta's. Review notes stay with their entry.
 */
export function useDispositions(projectId: string) {
  const [map, setMap] = useStored<Record<string, Record<string, Disposition>>>(projectId, "dispositions", {})
  const live = (finding: string) => finding.startsWith("Accessibility: ")
  const set = useCallback(
    (entry: string, finding: string, d: Omit<Disposition, "at" | "measured"> | null, owner?: string) =>
      setMap((m) => {
        const k = findingKey(finding)
        const next = { ...m }
        const measured = measuredOf(finding)
        // one time for the copies saved together (here and under the owner), so they are known as one settle
        const at = new Date().toISOString()
        // reopening: the copy settled with this one under its owner ("*@SuiteTour") goes too, also when the caller
        // names no owner (the Settled list reopens by the key it shows, which no longer says it is a live finding)
        if (!d) {
          const was = m[entry]?.[k]
          if (was)
            for (const [key, bucket] of Object.entries(m))
              if (key.startsWith("*@") && bucket[k] && sameSettle(bucket[k], was)) {
                const rest = { ...bucket }
                delete rest[k]
                next[key] = rest
              }
        }
        for (const key of live(finding) && owner ? [entry, `*@${owner}`] : [entry]) {
          const forKey = { ...(next[key] ?? {}) }
          if (d) forKey[k] = { ...d, at, ...(measured !== undefined ? { measured } : {}) }
          else delete forKey[k]
          next[key] = forKey
        }
        return next
      }),
    [setMap],
  )
  // keys saved before numbers were ignored still match (findingKey of a key is that key, normalised)
  const byKey = useMemo(() => Object.fromEntries(Object.entries(map).map(([e, d]) => [e, Object.fromEntries(Object.entries(d).map(([k, v]) => [findingKey(k), v]))])), [map])
  const get = useCallback((entry: string, finding: string, owner?: string) => lookupDisposition(byKey, entry, finding, owner), [byKey])
  // one object while nothing in it changes: callers list it in their memos (the audit's issues), and a new object on
  // every render made those memos run on every render
  return useMemo(() => ({ map, get, set }), [map, get, set])
}

/** Draft sources for the decided entries that have one, so the export carries the actual fix. */
export async function collectDrafts(project: Project, ids: string[], have: Set<string>) {
  const out: Record<string, DraftFile & { manual?: ManualEdit[] }> = {}
  await Promise.all(
    ids.map(async (id) => {
      const manual = await manualApi.get(project.manifest.id, draftKey(id))
      if (have.has(draftKey(id))) out[id] = { ...(await draftApi(project.manifest.id, draftKey(id)).get()), ...(manual.length ? { manual } : {}) }
      else if (manual.length) out[id] = { file: "", abs: "", code: "", manual }
    }),
  )
  return out
}

/** The decisions file an agent reads: what was decided, where it lives, what the canvas found, and the drafted fix. */
export function decisionsFile(project: Project, entries: Entry[], map: Record<string, DecisionRecord>, drafts: Record<string, DraftFile & { manual?: ManualEdit[] }> = {}) {
  const settled = readStored<Record<string, Record<string, Disposition>>>(project.manifest.id, "dispositions", {})
  return {
    project: project.manifest.id,
    repo: project.config.repo,
    commit: project.scan.commit,
    exportedAt: new Date().toISOString(),
    consolidation: readPlan(project.manifest.id),
    decisions: entries
      .filter((e) => (map[e.id]?.status || map[e.id]?.note) && !e.id.startsWith("buttons~"))
      .map((e) => ({
        id: e.id,
        title: e.title,
        where: e.where ?? null,
        proposal: !!e.proposal,
        decision: map[e.id].status,
        note: map[e.id].note || null,
        findings: (e.findings ?? []).map((f) => `${f.level}: ${f.text}`),
        draft: drafts[e.id]?.code ? { file: drafts[e.id].file, code: drafts[e.id].code } : null,
        /** Style edits made on the canvas that are not in the draft's code yet (selectors are positions in the specimen). */
        manualEdits: drafts[e.id]?.manual ?? [],
        settled: settled[e.id] ?? {},
      })),
  }
}

/** The same decisions as a brief to paste into an agent session. */
export function agentBrief(project: Project, entries: Entry[], map: Record<string, DecisionRecord>, drafts: Record<string, DraftFile & { manual?: ManualEdit[] }> = {}) {
  const file = decisionsFile(project, entries, map, drafts)
  const label = (d: Decision | null) => DECISIONS.find((x) => x.id === d)?.label ?? "Note only"
  const lines = [
    `# Design system changes for ${project.manifest.name}`,
    "",
    `Repo: ${project.config.repo} (scanned at commit ${file.commit}). Decisions were made on the Fettle UI project canvas.`,
    "Apply each decision below, keep the brand tokens, then rerun `npm run scan " + project.manifest.id + "` in Fettle UI and report what changed on the canvas.",
    "",
    ...policyBrief(readStored<PolicyChoices>(project.manifest.id, "policies", {})),
    "",
  ]
  for (const d of file.decisions) {
    lines.push(`## ${d.title} — ${label(d.decision)}`)
    if (d.where) lines.push(`Where: ${d.where}`)
    if (d.proposal) lines.push("This is a proposal drawn on the canvas, not code that exists yet.")
    if (d.note) lines.push(`Note: ${d.note}`)
    for (const f of d.findings) lines.push(`- ${f}`)
    for (const m of d.manualEdits) lines.push(`- Reviewer's manual edit on ${m.label}: ${describeEdit(m)}`)
    for (const [k, v] of Object.entries(d.settled)) lines.push(`- Settled (${SETTLE_LABEL[settledOf(v).reason].toLowerCase()}${v.note ? `: ${v.note}` : ""}${v.url ? ` ${v.url}` : ""}): ${k}`)
    if (d.draft) {
      lines.push("", `The approved version, drafted on the canvas (${d.draft.file}). Make the repo component match it, then update every place it is used:`, "", "```tsx", d.draft.code.trim(), "```")
    }
    lines.push("")
  }
  // hand-written buttons the reviewer consolidated, one instruction per button
  lines.push(...consolidationBrief(project, readPlan(project.manifest.id)))
  return lines.join("\n")
}

/**
 * Whose a live finding is: the component that drew the element, as the live check reported it; else `fallback` (the
 * component the entry shows). Settlements of live findings are shared by that owner.
 */
export function ownerIn(findings: Array<{ check: string; value: string; what: string; owner?: { name: string } }> | undefined, text: string, fallback: string) {
  // compared as findings are keyed (a width named after it, a number that drifts, are the same finding)
  const k = findingKey(text)
  return findings?.find((f) => findingKey(`Accessibility: ${f.check} ${f.value} on ${f.what}`) === k)?.owner?.name ?? fallback
}
