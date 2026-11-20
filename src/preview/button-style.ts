/**
 * One of the theme's button styles (a design rule). The scan knows the library's buttons and their variants
 * (scripts/scan-project.mjs › libraryButtons). On the rendered component:
 * - a library button in a bare variant (outline, ghost, link…) passes, filled or not;
 * - a library button whose variant should be filled but renders bare has been restyled by its caller: an issue,
 *   which Autofix fixes by taking the classes that cancel the fill off it (server/autofix/button-variant.ts);
 * - a hand-written button whose fill and text match a variant is already the scan's "use the library's button";
 * - a hand-written button that matches none is "not one of the theme's button styles": the nearest variant is named,
 *   to change it to by hand, or Settle it.
 * When the scan knows no variants (a button styled without cva), hand-written buttons are left to the scan's notes.
 */
import { filled } from "@/lib/a11y"
import { libraryAuthor } from "./owners"

type Look = { cls?: string; fill?: string | null; text?: string | null }
export type LibraryButton = { name: string; base?: string; props?: Record<string, Record<string, Look>> }
export type ButtonFinding = { what: string; check: string; value: string; level: "fail" | "warn"; rule: string; severity: "issue" | "warning"; el: Element }

/** Variants that are meant to show what is behind them. */
export const BARE = /^(outline|ghost|link|plain|text|bare|quiet|subtle|minimal|transparent|unstyled|link-quiet)$/i

const BUTTON = 'button, input[type="button"], input[type="submit"], [role="button"]'
const NOT_BUTTONS = '[role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="link"], [role="menuitem"]'

/** The fill and text colour classes of a class list ("bg-primary", "text-white"), without states (hover:…). */
export function looksOf(cls: string): { fill: string | null; text: string | null } {
  const plain = cls.split(/\s+/).filter((c) => c && !c.includes(":"))
  const fill = plain.find((c) => /^bg-(?!clip|cover|contain|center|no-repeat|fixed|gradient|none|transparent)/.test(c)) ?? null
  const text = plain.find((c) => /^text-(?!xs|sm|base|lg|\d?xl|left|right|center|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip|\[\d)/.test(c)) ?? null
  return { fill, text }
}

/** Every variant of the library's buttons, with its look. */
export function variantsOf(buttons: LibraryButton[]): Array<{ button: string; variant: string } & { fill: string | null; text: string | null }> {
  return buttons.flatMap((b) =>
    Object.entries(b.props?.variant ?? {}).map(([variant, look]) => {
      const own = looksOf(`${b.base ?? ""} ${look.cls ?? ""}`)
      return { button: b.name, variant, fill: look.fill ?? own.fill, text: look.text ?? own.text }
    }),
  )
}

/**
 * A hand-written button's verdict: "library" when a variant has its fill and text (the scan's own finding covers it),
 * else the nearest variant (same fill, else same text, else the first), or null when nothing is known to compare.
 */
export function nearestVariant(cls: string, variants: ReturnType<typeof variantsOf>): { match: true } | { match: false; nearest: string } | null {
  if (!variants.length) return null
  const { fill, text } = looksOf(cls)
  if (variants.some((v) => v.fill === fill && (!v.text || !text || v.text === text))) return { match: true }
  const near = variants.find((v) => v.fill && v.fill === fill) ?? variants.find((v) => v.text && v.text === text) ?? variants[0]
  return { match: false, nearest: `${near.button} ${near.variant}` }
}

const label = (el: Element) => (el.getAttribute("aria-label") ?? (el.textContent ?? "").replace(/\s+/g, " ")).trim().slice(0, 24)

export function buttonStyles(roots: Element[], buttons: LibraryButton[]): ButtonFinding[] {
  if (!buttons.length) return []
  const names = new Set(buttons.map((b) => b.name))
  const variants = variantsOf(buttons)
  const out: ButtonFinding[] = []
  for (const root of roots)
    for (const el of [root, ...root.querySelectorAll(BUTTON)]) {
      if (!el.matches(BUTTON) || el.matches(NOT_BUTTONS) || el.closest("[data-canvas-label], [inert], [aria-hidden='true']")) continue
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height) continue
      const what = `button${label(el) ? ` “${label(el)}”` : ""}`
      const lib = libraryAuthor(el)
      if (lib && names.has(lib.name)) {
        const variant = String(lib.props.variant ?? "default")
        if (BARE.test(variant) || filled(el as HTMLElement)) continue
        out.push({ el, what, check: "Button style", value: `${lib.name} ${variant} renders without its fill`, level: "fail", rule: "fettle/button-restyled", severity: "issue" })
        continue
      }
      // hand-written: a <button> some other component styled itself
      if (lib) continue
      const verdict = nearestVariant(el.getAttribute("class") ?? "", variants)
      if (verdict && !verdict.match) out.push({ el, what, check: "Button style", value: `not one of the theme's (nearest: ${verdict.nearest})`, level: "warn", rule: "fettle/button-style", severity: "warning" })
    }
  return out
}
