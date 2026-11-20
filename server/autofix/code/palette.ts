/** The theme as Autofix uses it: its colours by role, the nearest and the readable token, and its scales. */
import { chosen, type PolicyChoices } from "../../../src/project/fixes/policies.ts"
import { BARE_HSL, type RGB, contrast, distance, parseColour, resolveToken } from "../colour.ts"
import type { AutofixConfig } from "../types.ts"

export function palette(tokens: Array<{ name: string; value: string }>, cfg: AutofixConfig, choices: PolicyChoices, allow?: ReadonlySet<string>) {
  const pol = (id: string) => chosen(choices, id)
  // Autofix on one finding: only the rules of its policies act (a change under no policy waits for Autofix all)
  const on = (policy?: string) => !allow || (!!policy && allow.has(policy))
  // every token that is a solid colour, however the theme writes it (hex, hsl, oklch…, or var(--another))
  const raw = new Map(tokens.map((t) => [t.name, t.value]))
  const resolved = new Map(tokens.map((t) => [t.name, resolveToken(t.name, raw)]))
  const colours = new Map<string, RGB>()
  for (const [name, value] of resolved) {
    const rgb = value === null ? null : parseColour(value)
    if (rgb) colours.set(name, rgb)
  }
  colours.set("white", [255, 255, 255])
  type Tok = { name: string; rgb: RGB }
  const pal = (names: string[]): Tok[] => names.filter((n) => colours.has(n)).map((n) => ({ name: n, rgb: colours.get(n)! }))
  const TEXT = pal(cfg.text)
  const SURFACE = pal(cfg.surface)
  const BORDER = pal(cfg.border)
  /** The token nearest to a colour, or none when the theme has no colour for that role (the rule then leaves it). */
  const nearest = (rgb: RGB, list: Tok[]): Tok | undefined => (list.length ? list.reduce((a, b) => (distance(rgb, b.rgb) < distance(rgb, a.rgb) ? b : a)) : undefined)
  // shadcn's bare HSL tokens are only a colour inside hsl()
  const cssVar = (name: string) => (name === "white" ? "white" : BARE_HSL.test(resolved.get(name)?.trim() ?? "") ? `hsl(var(--${name}))` : `var(--${name})`)

  /**
   * Text colour: the token closest to the original that reaches AA on every surface it can sit on
   * (a ternary background has several); if none does, the one whose worst case is most legible.
   */
  const worst = (t: RGB, bgs: RGB[]) => Math.min(...bgs.map((b) => contrast(t, b)))
  const strongest = (bgs: RGB[]): Tok | undefined => (TEXT.length ? TEXT.reduce((a, b) => (worst(b.rgb, bgs) > worst(a.rgb, bgs) ? b : a)) : undefined)
  const textOn = (rgb: RGB, bgs: RGB[]): Tok | undefined => {
    // policy "text-contrast": the nearest passing token, the strongest token, or keep the look (surface changes by hand)
    if (pol("text-contrast") === "strongest-token") return strongest(bgs)
    if (pol("text-contrast") === "darken-surface") return nearest(rgb, TEXT)
    const ok = TEXT.filter((t) => worst(t.rgb, bgs) >= 4.5)
    return ok.length ? nearest(rgb, ok) : strongest(bgs)
  }
  const snapType = (px: number) => (pol("type-size") === "keep" ? Math.max(px, cfg.minText) : snapTypeStep(px))
  // halfway between two steps: the larger, so text never gets harder to read
  const snapTypeStep = (px: number) => {
    const steps = [...cfg.typeScale].sort((x, y) => x - y).filter((s) => s >= cfg.minText)
    return steps.length ? steps.reduce((a, b) => (Math.abs(b - px) <= Math.abs(a - px) ? b : a)) : Math.max(px, cfg.minText)
  }
  // exactly halfway between two steps: the larger, as for type
  const snapRadius = (px: number) => (cfg.radius.length ? [...cfg.radius].sort((x, y) => x - y).reduce((a, b) => (Math.abs(b - px) <= Math.abs(a - px) ? b : a)) : px)
  const snapGrid = (px: number) => Math.max(cfg.grid, Math.round(px / cfg.grid) * cfg.grid)
  return { pol, on, colours, TEXT, SURFACE, BORDER, nearest, cssVar, worst, textOn, snapType, snapRadius, snapGrid, cfg }
}
export type Palette = ReturnType<typeof palette>
