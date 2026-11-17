/** The theme as Autofix uses it: its colours by role, the nearest and the readable token, and its scales. */
import { chosen, type PolicyChoices } from "../../../src/project/fixes/policies.ts"
import { type RGB, contrast, distance, hexToRgb } from "../colour.ts"
import type { AutofixConfig } from "../types.ts"

export function palette(tokens: Array<{ name: string; value: string }>, cfg: AutofixConfig, choices: PolicyChoices) {
  const pol = (id: string) => chosen(choices, id)
  const hex = new Map(tokens.filter((t) => /^#[0-9a-f]{3,6}$/i.test(t.value)).map((t) => [t.name, hexToRgb(t.value)]))
  hex.set("white", [255, 255, 255])
  const pal = (names: string[]) => names.filter((n) => hex.has(n)).map((n) => ({ name: n, rgb: hex.get(n)! }))
  const TEXT = pal(cfg.text)
  const SURFACE = pal(cfg.surface)
  const BORDER = pal(cfg.border)
  const nearest = (rgb: RGB, list: typeof TEXT) => list.reduce((a, b) => (distance(rgb, b.rgb) < distance(rgb, a.rgb) ? b : a))
  const cssVar = (name: string) => (name === "white" ? "white" : `var(--${name})`)

  /**
   * Text colour: the token closest to the original that reaches AA on every surface it can sit on
   * (a ternary background has several); if none does, the one whose worst case is most legible.
   */
  const worst = (t: RGB, bgs: RGB[]) => Math.min(...bgs.map((b) => contrast(t, b)))
  const strongest = (bgs: RGB[]) => TEXT.reduce((a, b) => (worst(b.rgb, bgs) > worst(a.rgb, bgs) ? b : a))
  const textOn = (rgb: RGB, bgs: RGB[]) => {
    // policy "text-contrast": the nearest passing token, the strongest token, or keep the look (surface changes by hand)
    if (pol("text-contrast") === "strongest-token") return strongest(bgs)
    if (pol("text-contrast") === "darken-surface") return nearest(rgb, TEXT)
    const ok = TEXT.filter((t) => worst(t.rgb, bgs) >= 4.5)
    return ok.length ? nearest(rgb, ok) : strongest(bgs)
  }
  const snapType = (px: number) => (pol("type-size") === "keep" ? Math.max(px, cfg.minText) : snapTypeStep(px))
  // halfway between two steps: the larger, so text never gets harder to read
  const snapTypeStep = (px: number) => [...cfg.typeScale].sort((x, y) => x - y).filter((s) => s >= cfg.minText).reduce((a, b) => (Math.abs(b - px) <= Math.abs(a - px) ? b : a))
  // exactly halfway between two steps: the larger, as for type
  const snapRadius = (px: number) => [...cfg.radius].sort((x, y) => x - y).reduce((a, b) => (Math.abs(b - px) <= Math.abs(a - px) ? b : a))
  const snapGrid = (px: number) => Math.max(cfg.grid, Math.round(px / cfg.grid) * cfg.grid)
  return { pol, hex, TEXT, SURFACE, BORDER, nearest, cssVar, worst, textOn, snapType, snapRadius, snapGrid, cfg }
}
export type Palette = ReturnType<typeof palette>
