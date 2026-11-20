/** Text over photos and see-through surfaces stays readable, and a horizontal scroller can be reached by keyboard. */
import { addClassTo } from "../jsx.ts"
import type { Element, Note } from "./element.ts"
import type { Palette } from "./palette.ts"

export function surfacesRules(el: Element, t: Palette, note: Note) {
  let { attrs } = el
  const { label, parent, overPhoto, light, selfClosing } = el
  const { pol, on, colours } = t
  const addClass = (cls: string) => void (attrs = addClassTo(attrs, cls))
  /* policy "photo-text": text over a photo is white, and its scrim is strong enough */
  if (overPhoto && pol("photo-text") !== "keep" && on("photo-text")) {
    attrs = attrs.replace(/(^|[\s"'`])((?:[\w-]+:)*)text-([a-z][\w-]*)(?=[\s"'`])/g, (m, pre: string, variant: string, tok: string) => {
      if (tok === "white" || !colours.has(tok) || variant) return m
      note("Accessibility", `${label} text-${tok} over a photo → text-white`, "photo-text")
      return `${pre}text-white`
    })
    if (pol("photo-text") === "white-and-scrim" && /\babsolute\b/.test(attrs) && /\binset-0\b/.test(attrs) && (selfClosing || /photo-scrim|from-|bg-(obsidian|black|ink)\//.test(attrs))) {
      const weak = attrs.match(/\bbg-(obsidian|black|ink)\/(\d{1,2})\b/)
      if (weak && Number(weak[2]) < 40) {
        attrs = attrs.replace(weak[0], `bg-${weak[1]}/40`)
        note("Accessibility", `${label} scrim ${weak[0]} → bg-${weak[1]}/40`, "photo-text")
      } else if (!weak && /photo-scrim/.test(attrs)) {
        addClass("bg-obsidian/40")
        note("Accessibility", `${label} scrim gets bg-obsidian/40 under it`, "photo-text")
      }
    }
  }
  /* policy "scroll-region": a horizontal scroller the keyboard can reach */
  if (pol("scroll-region") === "region" && on("scroll-region") && /\boverflow-x-auto\b/.test(attrs) && !/\btabIndex=|\brole=/.test(attrs)) {
    const named = parent?.heading ?? "More to see"
    attrs = ` tabIndex={0} role="region" aria-label="${named.replace(/"/g, "")}"` + attrs
    // the theme's own focus colour: shadcn's ring, else its primary; with neither, Tailwind's default ring colour
    const ring = ["ring", "primary", "sea"].find((c) => colours.has(c))
    addClass(`focus-visible:outline-none focus-visible:ring-2${ring ? ` focus-visible:ring-${ring}` : ""}`)
    note("Accessibility", `${label} scroller → focusable region “${named}”`, "scroll-region")
  }
  /* policy "glass-surface": a see-through white surface under light text */
  if (light && pol("glass-surface") !== "keep" && on("glass-surface"))
    attrs = attrs.replace(/\b((?:[\w-]+:)*)bg-white\/(\d{1,2})\b/g, (m, variant: string, n: string) => {
      if (Number(n) > 40) return m
      const to = pol("glass-surface") === "solid" ? `${variant}bg-ink` : `${variant}bg-ink/${Math.min(60, Number(n) + 25)}`
      note("Accessibility", `${label} ${m} → ${to} under light text`, "glass-surface")
      return to
    })
  /* policy "translucent-text": faded text colour classes (text-white/70) */
  if (pol("translucent-text") !== "keep" && on("translucent-text"))
    attrs = attrs.replace(/\b((?:[\w-]+:)*text-(?!\[)[a-z]+(?:-[a-z0-9]+)*)\/(\d{1,2})\b/g, (m, cls: string, n: string) => {
      if (Number(n) >= 90 || /^text-(xs|sm|base|lg|\dxl)$/.test(cls)) return m
      const to = pol("translucent-text") === "solid" ? cls : `${cls}/90`
      note("Accessibility", `${label} ${m} → ${to}`, "translucent-text")
      return to
    })
  Object.assign(el, { attrs })
}
