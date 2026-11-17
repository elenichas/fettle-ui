/**
 * Between the Theme entry's Checks and the canvas: the panel says which part of the theme, and which of its tokens, a
 * person is looking at (what breaks them); the canvas zooms the Theme card to them and marks them (theme-view.tsx's
 * HIGHLIGHT). And a link in the panel to a component that breaks the theme flies the canvas there.
 */

export const THEME_FOCUS = "canvas:theme-focus"
export const OPEN_ENTRY = "canvas:open-entry"

/** A part of the theme (theme-view.tsx's data-theme-section) and its tokens to mark, each with a short note ("49×"). */
export type ThemeFocus = { section: string; tokens: Array<{ name: string; note?: string; /** everything that goes to it is fixed on the canvas: marked green, not red */ fixed?: boolean }> } | null

export const focusTheme = (f: ThemeFocus) => window.dispatchEvent(new CustomEvent(THEME_FOCUS, { detail: f }))
export const openEntryOnCanvas = (id: string) => window.dispatchEvent(new CustomEvent(OPEN_ENTRY, { detail: { id } }))
export const PLACE_ENTRY = "canvas:place-entry"
/** A component of the repo the canvas does not show yet: put it on the Components page, then go to it. */
export type ToPlace = { name: string; file: string; line: number }
export const placeOnCanvas = (c: ToPlace) => window.dispatchEvent(new CustomEvent(PLACE_ENTRY, { detail: c }))

/**
 * Marks the focus in the Theme card's document and returns what to zoom to: the marked tokens, or the part when
 * none of them is shown. Null clears it.
 */
export function markTheme(doc: Document, f: ThemeFocus): Element[] {
  for (const el of doc.querySelectorAll("[data-hl], [data-hl-section]")) {
    el.removeAttribute("data-hl")
    el.removeAttribute("data-hl-note")
    el.removeAttribute("data-hl-section")
  }
  const root = doc.querySelector("[data-canvas-label]")
  if (!f) {
    root?.removeAttribute("data-theme-focus")
    return []
  }
  root?.setAttribute("data-theme-focus", "")
  const section = doc.querySelector(`[data-theme-section="${CSS.escape(f.section)}"]`)
  section?.setAttribute("data-hl-section", "")
  const marked: Element[] = []
  for (const t of f.tokens) {
    const el = (section ?? doc).querySelector(`[data-token="${CSS.escape(t.name)}"]`)
    if (!el) continue
    el.setAttribute("data-hl", t.fixed ? "fixed" : "")
    if (t.note) el.setAttribute("data-hl-note", t.note)
    marked.push(el)
  }
  return marked.length ? marked : section ? [section] : []
}

/** The theme token a value's fix names: rounded-t-3xl is the scale's rounded-3xl, text-ink-3/50 is the palette's ink-3. */
export function tokenOf(check: string, cls: string): string {
  if (check === "theme-radii" || check === "theme-button-corners") return cls.replace(/^rounded-(?:t|b|l|r|s|e|tl|tr|bl|br|ss|se|es|ee)-/, "rounded-")
  if (check === "theme-colours") return cls.replace(/\/\d+$/, "").replace(/^[a-z]+-/, "")
  return cls
}

/** The part of the theme each kind of finding breaks. */
export const PART: Record<string, { section: string; title: string; what: string }> = {
  "theme-type-sizes": { section: "type", title: "Type scale", what: "Text sizes typed in px instead of the scale's steps." },
  "theme-radii": { section: "radii", title: "Corner radii", what: "Corners typed in px instead of the radius scale's steps." },
  "theme-colours": { section: "palette", title: "Palette", what: "Colours typed in classes that the palette does not have." },
  "theme-button-corners": { section: "shapes", title: "Button shape", what: "Buttons written by hand with other corners than the library's." },
}
