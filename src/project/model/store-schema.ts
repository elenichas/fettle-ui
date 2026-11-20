/**
 * What a project's review state may contain (src/projects/<id>/review/<key>.json). Checked by the dev server before it
 * writes, and by the canvas when it reads: a bad record is refused (or set aside) instead of breaking the canvas.
 * Plain functions, shared by both sides.
 */
import { settledProblems } from "../canvases/flows/logic-settle.ts"
type Problem = string

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)
const str = (v: unknown) => typeof v === "string"
const optStr = (v: unknown) => v === undefined || typeof v === "string"

/** Each record of a map, by its key. */
function eachRecord(value: unknown, check: (k: string, v: unknown) => Problem | null): Problem[] {
  if (!isObj(value)) return ["must be an object"]
  const out: Problem[] = []
  for (const [k, v] of Object.entries(value)) {
    const p = check(k, v)
    if (p) out.push(`${k}: ${p}`)
  }
  return out
}

const DISPOSITION_STATES = ["checked", "accepted", "not-an-issue"]
const DECISIONS = ["apply-fix", "approved", "variant", "merge", "deprecate", "needs-design", "flag", null]

const SCHEMAS: Record<string, (value: unknown) => Problem[]> = {
  /** logic finding → Settled { reason, note?, url?, by?, at } (src/project/canvases/flows/logic-settle.ts) */
  "logic-settled": (value) => settledProblems(value),
  /** entry (or "*" scope) → finding key → { state, note, at, reason?, url? } */
  dispositions: (value) =>
    eachRecord(value, (_k, byFinding) => {
      if (!isObj(byFinding)) return "must be an object of findings"
      for (const [f, d] of Object.entries(byFinding)) {
        if (!isObj(d)) return `${f} must be an object`
        if (!DISPOSITION_STATES.includes(d.state as string)) return `${f}.state must be one of ${DISPOSITION_STATES.join(", ")}`
        if (!str(d.note)) return `${f}.note must be text`
        if (d.reason !== undefined && !["intentional", "not-real", "filed"].includes(d.reason as string)) return `${f}.reason must be intentional, not-real or filed`
        if (!optStr(d.url)) return `${f}.url must be text`
      }
      return null
    }),
  /** entry → { status, note, at, target?, version? } */
  decisions: (value) =>
    eachRecord(value, (_k, d) => (!isObj(d) ? "must be an object" : !DECISIONS.includes((d.status ?? null) as string | null) ? `status must be one of ${DECISIONS.filter(Boolean).join(", ")}` : !optStr(d.note) ? "note must be text" : null)),
  /** issue → { state: "intentional" | "filed", note?, url?, at } */
  triage: (value) => eachRecord(value, (_k, t) => (!isObj(t) ? "must be an object" : !["intentional", "filed"].includes(t.state as string) ? "state must be intentional or filed" : !optStr(t.url) || !optStr(t.note) || !optStr(t.entry) ? "url, note and entry must be text" : null)),
  /** family key (families.ts) → { choice: align | keep | variant, note?, variant?, at } */
  families: (value) => eachRecord(value, (_k, c) => (!isObj(c) ? "must be an object" : !["align", "keep", "variant"].includes(c.choice as string) ? "choice must be align, keep or variant" : !optStr(c.note) || !optStr(c.variant) || !str(c.at) ? "note and variant must be text, at a time" : null)),
  /** policy (or "policy@theme") → option id */
  policies: (value) => eachRecord(value, (_k, v) => (str(v) ? null : "must be an option id")),
  /** merge id → a variant merge { kind, component, file, prop, from, into, mode, … } or a component merge { kind, keep, drop, mode, … } (merges.ts) */
  merges: (value) =>
    eachRecord(value, (_k, m) => {
      if (!isObj(m)) return "must be an object"
      if (!["use", "pick"].includes(m.mode as string)) return "mode must be use or pick"
      if (m.kind === "variant") return [m.component, m.file, m.prop, m.from, m.into].every(str) && m.from !== m.into ? null : "component, file, prop, from and into must be text, from and into different"
      if (m.kind === "component") return isObj(m.keep) && isObj(m.drop) && str(m.keep.name) && str(m.drop.name) && str(m.keep.file) && str(m.drop.file) ? null : "keep and drop must name a component and its file"
      return "kind must be variant or component"
    }),
}

/** Problems with a value for a key; [] when it is fine. Keys without a schema only need to be JSON objects or arrays. */
export function problemsOf(key: string, value: unknown): Problem[] {
  if (value === null) return []
  const schema = SCHEMAS[key]
  if (schema) return schema(value)
  return isObj(value) || Array.isArray(value) ? [] : ["must be an object or a list"]
}

/** A change to one record (or one record of a record): the path to it, and its new value (null removes it). */
export type StoreOp = { path: string[]; value: unknown }

/**
 * The changes between two versions of a value, per record and record of a record, so the server can apply them to
 * what it has now: two people changing different records both keep their change.
 */
export function diffOps(prev: unknown, next: unknown, depth = 2, path: string[] = []): StoreOp[] {
  if (JSON.stringify(prev) === JSON.stringify(next)) return []
  if (depth === 0 || !isObj(prev) || !isObj(next)) return [{ path, value: next ?? null }]
  const ops: StoreOp[] = []
  for (const k of new Set([...Object.keys(prev), ...Object.keys(next)])) {
    if (!(k in next)) ops.push({ path: [...path, k], value: null })
    // a record that is new here is still sent record by record (a new component's first settlements): someone else
    // may be creating the same record with other contents at the same time
    else if (!(k in prev)) ops.push(...(isObj(next[k]) && depth > 1 ? diffOps({}, next[k], depth - 1, [...path, k]) : [{ path: [...path, k], value: next[k] }]))
    else ops.push(...diffOps(prev[k], next[k], depth - 1, [...path, k]))
  }
  return ops
}

/** Apply changes to a value (the server's current one). */
export function applyOps(value: unknown, ops: StoreOp[]): unknown {
  let out: unknown = value
  for (const op of ops) {
    if (!op.path.length) {
      out = op.value
      continue
    }
    const root: Record<string, unknown> = isObj(out) ? { ...out } : {}
    let node = root
    for (const k of op.path.slice(0, -1)) {
      const child = isObj(node[k]) ? { ...(node[k] as Record<string, unknown>) } : {}
      node[k] = child
      node = child
    }
    const last = op.path[op.path.length - 1]
    if (op.value === null) delete node[last]
    else node[last] = op.value
    // a record left empty goes too
    for (let i = op.path.length - 2; i >= 0; i--) {
      let parent: Record<string, unknown> = root
      for (const k of op.path.slice(0, i)) parent = parent[k] as Record<string, unknown>
      const k = op.path[i]
      if (isObj(parent[k]) && !Object.keys(parent[k] as object).length) delete parent[k]
    }
    out = root
  }
  return out
}
