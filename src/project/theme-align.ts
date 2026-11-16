/**
 * Autofix for what is off the theme (the Theme entry's findings, from scripts/theme.mjs): one change across the whole
 * app, by rules, as the project's policies say. Each value typed by hand becomes the theme's own class wherever it is
 * used; what the rules cannot decide (15px sits exactly between text-sm and text-base, a colour no theme colour is
 * close to) is left out and said why, for a person to choose. No AI: the edits are class swaps (vite.ops.ts).
 */
import type { Note } from "./types"

/** One value typed in the code (scripts/theme.mjs driftOf): what aligning it with the theme writes instead, or why the rules cannot say. */
export type DriftItem = {
  value: string
  count: number
  /** every file it is in */
  files: string[]
  /** a few places, file:line */
  at?: string[]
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

export type SwapOp = { op: "swap-classes"; file: string; swaps: Array<{ from: string; to: string }>; /** only in the tag that starts on this line */ line?: number; /** add `to` when no `from` is there */ add?: boolean }

export type Swap = { check: string; from: string; to: string; how: NonNullable<DriftItem["how"]>; count: number; files: string[]; label?: string; line?: number; add?: boolean }
export type Left = { check: string; value: string; count: number; why: string; files: string[] }
export type AlignPlan = { swaps: Swap[]; left: Left[]; ops: SwapOp[]; uses: number; files: string[] }

/** Which policy decides each check, and which choice lets the rules move a value to a step it is not (nearest). */
const POLICY: Record<string, { policy: string; moves: (choice: string) => boolean }> = {
  "theme-type-sizes": { policy: "type-size", moves: (c) => c === "snap" },
  "theme-radii": { policy: "shape", moves: (c) => c === "snap" },
  "theme-colours": { policy: "colour-tokens", moves: (c) => c === "nearest" },
  "theme-button-corners": { policy: "shape", moves: (c) => c === "snap" },
}

export const HOW: Record<NonNullable<DriftItem["how"]>, string> = {
  same: "the same value, by its theme name",
  nearest: "the theme's nearest step",
  close: "the theme colour it is (too close to tell apart)",
  library: "the library's corners",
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
        left.push({ check, value: it.value, count: it.count, why: `the Fix guide keeps these as they are (${policy})`, files: it.files })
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
