/** Accessibility: clickable boxes become buttons, touch targets reach 44px, buttons that can be disabled look it, images and fields get the text they need. */
import { addClassTo } from "../jsx.ts"
import type { Element, Note } from "./element.ts"
import type { Palette } from "./palette.ts"

export function a11yRules(el: Element, t: Palette, note: Note) {
  let { attrs, rename } = el
  const { name, label } = el
  const { pol, on, cfg } = t
  /* accessibility: things you click are buttons, at least 44px */
  // Adds classes without ever writing a second className: a string gets them appended, an expression
  // (cn(...), a condition) is wrapped so its result keeps them.
  const addClass = (cls: string) => void (attrs = addClassTo(attrs, cls))
  const target = pol("touch-target") === "hit-area" ? "relative after:absolute after:-inset-1 after:content-['']" : "min-h-11 min-w-11"
  if (on("touch-target") && (name === "div" || name === "span") && /\bonClick=/.test(attrs) && !/\brole=/.test(attrs)) {
    rename = "button"
    attrs = ` type="button"` + attrs
    addClass(target)
    note("Accessibility", `clickable <${name}> → <button> with a 44px ${pol("touch-target") === "hit-area" ? "hit area" : "minimum size"}`, "touch-target")
  }
  /* policy "touch-target": buttons sized under 44px */
  if (on("touch-target") && name === "button" && /\b(?:h|size|min-h)-(?:7|8|9|10)\b/.test(attrs)) {
    if (pol("touch-target") === "grow") {
      attrs = attrs.replace(/\b(h|size|min-h)-(?:7|8|9|10)\b/g, "$1-11")
      note("Accessibility", `${label} grown to 44px`, "touch-target")
    } else if (!/after:absolute/.test(attrs)) {
      addClass(target)
      note("Accessibility", `${label} keeps its size, with a 44px hit area`, "touch-target")
    }
  }
  // Only a button that can be disabled (it takes `disabled`, or passes its props on) gets a disabled look: on one
  // that never is, the classes would do nothing and the missing state would look handled. Those stay for AI fix.
  const canDisable = /\bdisabled\b(?!:)/.test(attrs) || /\{\.\.\.\w+\}/.test(attrs)
  if (on("disabled-state") && (name === "button" || rename === "button") && !/disabled:/.test(attrs) && canDisable) {
    const muted = ["ink-3", "muted-foreground"].find((t) => cfg.text?.includes(t))
    addClass(pol("disabled-state") === "muted" && muted ? `disabled:cursor-not-allowed disabled:text-${muted} disabled:opacity-70` : "disabled:opacity-45 disabled:cursor-not-allowed")
    note("States", `${rename ? "<button>" : label} gets a disabled style`, "disabled-state")
  }
  if (on("images") && name === "img" && !/\balt=/.test(attrs) && pol("images") === "decorative") {
    attrs = ` alt=""` + attrs
    note("Accessibility", "<img> gets alt=\"\" (decorative). Describe it instead if it carries meaning", "images")
  }
  // A field with no label gets one from its own placeholder. With no placeholder there is nothing true to say,
  // so nothing is invented (the finding stays, for AI fix or a person); a hidden field needs no label at all.
  if (on() && /^(textarea|input|select)$/.test(name) && !/\baria-label|\bid=/.test(attrs) && !/\btype=["']hidden["']/.test(attrs)) {
    const ph = attrs.match(/placeholder="([^"]*)"/)?.[1]?.replace(/\.+$/, "")
    if (ph) {
      const text = ph.charAt(0).toUpperCase() + ph.slice(1)
      attrs = ` aria-label="${text}"` + attrs
      note("Accessibility", `<${name}> gets a label: "${text}"`)
    }
  }
  Object.assign(el, { attrs, rename })
}
