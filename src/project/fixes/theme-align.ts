/**
 * Autofix for what is off the theme (the Theme entry's findings, from scripts/theme.mjs): one change across the whole
 * app, by rules, as the project's policies say. Each value typed by hand becomes the theme's own class wherever it is
 * used; what the rules cannot decide (15px sits exactly between text-sm and text-base, a colour no theme colour is
 * close to) is left out and said why, for a person to choose. No AI: the edits are class swaps (server/ops.ts).
 */
import type { Note } from "../model/types"

/** One value typed in the code (scripts/theme.mjs driftOf): what aligning it with the theme writes instead, or why the rules cannot say. */
export type DriftItem = {
  value: string
  count: number
  /** every file it is in */
  files: string[]
  /** every place it is used, file:line */
  at?: string[]
  /** the theme's nearest value when it is not close enough to swap: for a person to choose */
  near?: string[]
  /** exactly halfway between these two steps: it goes to the larger */
  halfway?: string[]
  to?: string
  how?: "same" | "nearest" | "close" | "library"
  why?: string
  /** one element only (a hand-written button): the tag at this line */
  line?: number
  /** no corners written: the class is added, not swapped */
  add?: boolean
  label?: string
}
export type DriftNote = Note & { items?: DriftItem[] }

/** A colour added to the app's theme (server/ops.ts addToken). */
export type AddTokenOp = { op: "add-token"; file: string; name: string; value: string }
export type SwapOp = { op: "swap-classes"; file: string; swaps: Array<{ from: string; to: string }>; /** only in the tag that starts on this line */ line?: number; /** add `to` when no `from` is there */ add?: boolean }

type Swap = { check: string; from: string; to: string; how: NonNullable<DriftItem["how"]>; count: number; files: string[]; label?: string; line?: number; add?: boolean }
type Left = { check: string; value: string; count: number; why: string; files: string[] }
export type AlignPlan = { swaps: Swap[]; left: Left[]; ops: SwapOp[]; uses: number; files: string[] }

/** Which policy decides each check, and which choice lets the rules move a value to a step it is not (nearest). */
const POLICY: Record<string, { policy: string; moves: (choice: string) => boolean }> = {
  "theme-type-sizes": { policy: "type-size", moves: (c) => c === "snap" },
  "theme-radii": { policy: "shape", moves: (c) => c === "snap" },
  "theme-colours": { policy: "colour-tokens", moves: (c) => c === "nearest" },
  "theme-button-corners": { policy: "shape", moves: (c) => c === "snap" },
}

export function planThemeAlign(drift: DriftNote[], choice: (policy: string) => string, only?: string[]): AlignPlan {
  const swaps: Swap[] = []
  const left: Left[] = []
  for (const n of drift) {
    const check = n.check ?? ""
    if (!POLICY[check] || (only && !only.includes(check))) continue
    const { policy, moves } = POLICY[check]
    for (const it of n.items ?? []) {
      if (!it.to || !it.how) {
        left.push({ check, value: it.value, count: it.count, why: it.why ?? "the rules cannot say which theme value it should be", files: it.files })
        continue
      }
      // the same value under its theme name changes nothing anyone sees: always. Anything else follows the policy.
      if (it.how !== "same" && !moves(choice(policy))) {
        left.push({ check, value: it.value, count: it.count, why: `the project's policy (Specs) keeps these as they are (${policy})`, files: it.files })
        continue
      }
      swaps.push({ check, from: it.value, to: it.to, how: it.how, count: it.count, files: it.files, label: it.label, line: it.line, add: it.add })
    }
  }
  // one op per file for swaps that apply everywhere in it; one per element for those that apply to one tag
  const ops: SwapOp[] = []
  const byFile = new Map<string, SwapOp>()
  for (const s of swaps) {
    if (s.line != null) {
      ops.push({ op: "swap-classes", file: s.files[0], swaps: [{ from: s.from, to: s.to }], line: s.line, ...(s.add ? { add: true } : {}) })
      continue
    }
    for (const f of s.files) {
      const op = byFile.get(f) ?? { op: "swap-classes" as const, file: f, swaps: [] }
      op.swaps.push({ from: s.from, to: s.to })
      byFile.set(f, op)
    }
  }
  ops.push(...byFile.values())
  return { swaps, left, ops, uses: swaps.reduce((n, s) => n + s.count, 0), files: [...new Set(swaps.flatMap((s) => s.files))].sort() }
}

/**
 * Who uses a value: components on the canvas, components of the repo the canvas does not show yet (the scan knows
 * them: they can be put on it), and files with no component the scan knows.
 */
export type UsedIn = {
  /** in a component's code: a fix there changes every use of the component */
  components: Array<{ id: string; title: string; count: number }>
  /** written in a screen's own file: a fix there changes that screen alone */
  screens: Array<{ id: string; title: string; count: number }>
  unplaced: Array<{ name: string; file: string; line: number; count: number }>
  files: Array<{ file: string; count: number }>
}

/**
 * Which components use a value, from its places (file:line): the canvas entry that starts nearest above each place in
 * the same file is the one it is in. A place in a screen's own page file, outside any component, is that screen's. A
 * place in a file the canvas shows nothing of is named by its file.
 */
export function usedIn(at: string[], entries: Array<{ id: string; title: string; where?: string; pageFile?: string }>, /** the repo's components, from the scan */ known: Array<{ name: string; file: string; line: number }> = []): UsedIn {
  const byFile = new Map<string, Array<{ id: string; title: string; line: number }>>()
  for (const e of entries) {
    const m = e.where?.match(/^(.*):(\d+)$/)
    if (!m) continue
    byFile.set(m[1], [...(byFile.get(m[1]) ?? []), { id: e.id, title: e.title, line: Number(m[2]) }])
  }
  const comps = new Map<string, { id: string; title: string; count: number }>()
  const screenOf = new Map(entries.filter((e) => e.pageFile).map((e) => [e.pageFile!, e]))
  const screens = new Map<string, { id: string; title: string; count: number }>()
  const unplaced = new Map<string, { name: string; file: string; line: number; count: number }>()
  const files = new Map<string, number>()
  for (const place of at) {
    const m = place.match(/^(.*):(\d+)$/)
    if (!m) continue
    const line = Number(m[2])
    const owner = (byFile.get(m[1]) ?? []).filter((e) => e.line <= line).sort((a, b) => b.line - a.line)[0]
    if (owner) {
      const c = comps.get(owner.id) ?? { id: owner.id, title: owner.title, count: 0 }
      c.count++
      comps.set(owner.id, c)
      continue
    }
    const screen = screenOf.get(m[1])
    if (screen) {
      const c = screens.get(screen.id) ?? { id: screen.id, title: screen.title, count: 0 }
      c.count++
      screens.set(screen.id, c)
      continue
    }
    const repo = known.filter((c) => c.file === m[1] && c.line <= line).sort((a, b) => b.line - a.line)[0]
    if (repo) {
      const k = `${repo.file}~${repo.name}`
      const c = unplaced.get(k) ?? { ...repo, count: 0 }
      c.count++
      unplaced.set(k, c)
    } else files.set(m[1], (files.get(m[1]) ?? 0) + 1)
  }
  const byCount = <T extends { count: number }>(l: T[]) => l.sort((a, b) => b.count - a.count)
  return { components: byCount([...comps.values()]), screens: byCount([...screens.values()]), unplaced: byCount([...unplaced.values()]), files: byCount([...files].map(([file, count]) => ({ file, count }))) }
}
