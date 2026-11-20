/**
 * Setting a logic finding aside, the one way the canvas does it everywhere: Settled, with a reason (intentional, not
 * real, filed), saved with the project in src/projects/<id>/review/logic-settled.json. It used to be "Fine as it is",
 * kept in one browser only: what a browser still has is moved into the project once (fromBrowser).
 */
import type { SettleReason, Settled } from "../../model/finding"

/** Finding id → why it was set aside. */
export type LogicSettled = Record<string, Settled>

export const SETTLE_LABEL: Record<SettleReason, string> = { intentional: "Intentional", "not-real": "Not real", filed: "Filed" }
export const SETTLE_HINT: Record<SettleReason, string> = {
  intentional: "It is right as it is: the app means it to work this way",
  "not-real": "The check is wrong here: there is no problem",
  filed: "A real problem, filed to fix later (add the issue's link)",
}

/** What "Fine as it is" kept in this browser (a list of finding ids), as Settled: each was intentional. */
export function fromBrowser(raw: string | null, at: string): LogicSettled {
  let ids: unknown
  try {
    ids = JSON.parse(raw ?? "[]")
  } catch {
    return {}
  }
  if (!Array.isArray(ids)) return {}
  return Object.fromEntries(ids.filter((x): x is string => typeof x === "string").map((id) => [id, { reason: "intentional" as const, note: "Fine as it is (moved from this browser)", at }]))
}

/** One finding settled (a reason) or opened again (null). */
export function settle(all: LogicSettled, id: string, s: Omit<Settled, "at"> | null, at: string): LogicSettled {
  const next = { ...all }
  if (!s) delete next[id]
  else next[id] = { ...s, at }
  return next
}

/** For the store's shape check: each record a reason, and text where text goes. */
export function settledProblems(value: unknown): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return ["must be an object of findings"]
  const out: string[] = []
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const s = v as Partial<Settled> | null
    if (!s || typeof s !== "object") out.push(`${k} must be an object`)
    else if (!["intentional", "not-real", "filed"].includes(s.reason as string)) out.push(`${k}.reason must be intentional, not-real or filed`)
    else if (typeof s.at !== "string" || [s.note, s.url, s.by].some((x) => x !== undefined && typeof x !== "string")) out.push(`${k}: at, note, url and by must be text`)
  }
  return out
}
