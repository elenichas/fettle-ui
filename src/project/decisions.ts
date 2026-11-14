import { useCallback, useMemo } from "react"
import { readStored, useStored } from "./store"
import { policyBrief, type PolicyChoices } from "./policies"
import { manualApi, type ManualEdit } from "./manual"
import { draftKey, type Project } from "@/projects"
import { DECISIONS, type Decision, type Entry } from "./types"
import { draftApi, type DraftFile } from "./draft-api"
import { consolidationBrief, readPlan } from "./consolidate"

export type DecisionRecord = { status: Decision | null; note: string; at: string; /** For merge / variant: the component it goes with. */ target?: string; /** The draft version (hash) that was approved. */ version?: string }
export type Decisions = ReturnType<typeof useDecisions>

/** Review decisions for one project, saved in the project (src/projects/<id>/review/decisions.json). */
export function useDecisions(projectId: string) {
  const [map, setMap] = useStored<Record<string, DecisionRecord>>(projectId, "decisions", {}, `motioncn:decisions:${projectId}`)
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
export type Disposition = { state: "checked" | "accepted" | "not-an-issue"; note: string; at: string }
export const DISPOSITION_LABEL: Record<Disposition["state"], string> = {
  checked: "Checked by eye: fine",
  accepted: "Accepted",
  "not-an-issue": "Not an issue",
}
/** The stable part of a finding: what was checked and on which element, without a value that drifts between scans. */
export const findingKey = (text: string) =>
  text
    .replace(/^Accessibility: /, "")
    .replace(/ \d+(\.\d+)?(:1|px| ?×\d+px)/g, "")
    .replace(/ \((Phone|Tablet|Desktop)\)$/, "")
    // numbers in the element's own text change by themselves (a countdown, a date, a count): “203 days” is “202 days” tomorrow
    .replace(/\d+/g, "#")
    .trim()

export type Dispositions = ReturnType<typeof useDispositions>
export function useDispositions(projectId: string) {
  const [map, setMap] = useStored<Record<string, Record<string, Disposition>>>(projectId, "dispositions", {})
  // A finding about an element on screen is the same finding wherever that element shows (its component, and every
  // screen with it), so a live finding settled once is settled everywhere ("*"). Review notes stay with their entry.
  const shared = (finding: string) => finding.startsWith("Accessibility: ")
  const set = useCallback(
    (entry: string, finding: string, d: Omit<Disposition, "at"> | null) =>
      setMap((m) => {
        const k = findingKey(finding)
        const next = { ...m }
        for (const key of shared(finding) ? [entry, "*"] : [entry]) {
          const forKey = { ...(next[key] ?? {}) }
          if (d) forKey[k] = { ...d, at: new Date().toISOString() }
          else delete forKey[k]
          next[key] = forKey
        }
        return next
      }),
    [setMap],
  )
  // keys saved before numbers were ignored still match (findingKey of a key is that key, normalised)
  const byKey = useMemo(() => Object.fromEntries(Object.entries(map).map(([e, d]) => [e, Object.fromEntries(Object.entries(d).map(([k, v]) => [findingKey(k), v]))])), [map])
  const get = useCallback((entry: string, finding: string) => byKey[entry]?.[findingKey(finding)] ?? (shared(finding) ? byKey["*"]?.[findingKey(finding)] : undefined), [byKey])
  return { map, get, set }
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
    `Repo: ${project.config.repo} (scanned at commit ${file.commit}). Decisions were made on the motioncn project canvas.`,
    "Apply each decision below, keep the brand tokens, then rerun `npm run scan " + project.manifest.id + "` in motioncn and report what changed on the canvas.",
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
    for (const m of d.manualEdits) lines.push(`- Reviewer's manual edit on ${m.label}: ${Object.entries(m.styles).map(([k, v]) => `${k} ${v}`).join("; ")}`)
    for (const [k, v] of Object.entries(d.settled)) lines.push(`- Settled (${v.state}${v.note ? `: ${v.note}` : ""}): ${k}`)
    if (d.draft) {
      lines.push("", `The approved version, drafted on the canvas (${d.draft.file}). Make the repo component match it, then update every place it is used:`, "", "```tsx", d.draft.code.trim(), "```")
    }
    lines.push("")
  }
  // hand-written buttons the reviewer consolidated, one instruction per button
  lines.push(...consolidationBrief(project, readPlan(project.manifest.id)))
  return lines.join("\n")
}
