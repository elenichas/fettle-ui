/**
 * Journey studies, inside a preview frame: what a screen is like just before a journey presses its next control.
 * Where every control is and how big, the words on screen, whether there is a way back, what the screen asks for
 * (fields and choices, by their labels), and the control about to be pressed. Read from the DOM, with no AI; the
 * canvas turns it into numbers (src/project/canvases/studies/journey-metrics.ts).
 *
 * Rects are in the frame's viewport, as the screen stands before the press (a control below the fold is outside it).
 */
import type { MeasuredBlock, MeasuredControl, Rect, ScreenMeasure } from "@/project/canvases/studies/journey-metrics"
import { find, toFill } from "./drive"

const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim()
const CONTROL = "button, a[href], [role='button'], [role='link'], [role='tab'], [role='radio'], [role='option'], [role='checkbox'], [role='switch'], [role='menuitem'], summary, input:not([type='hidden']), textarea, select"
const FIELD = /^(INPUT|TEXTAREA|SELECT)$/
/** Names of controls that take the user back, or close what is open (as src/preview/controls.ts reads them). */
const BACK = /^(back|go back|close|cancel|dismiss|previous|prev|exit|home)\b|^[×✕←‹<]|\b(close|go back|back to|dismiss|cancel)\b/i
const BACK_ICON = /(^|[\s-])(x|close|chevron-left|arrow-left|move-left|undo-2|corner-up-left|circle-x)(\s|$)/i

function shown(el: Element) {
  const r = el.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return false
  const cs = getComputedStyle(el)
  if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) return false
  return !el.closest("[hidden], [aria-hidden='true'], [inert], [data-canvas-play]")
}
const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect()
  return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }
}
const inView = (r: Rect) => r.x + r.w > 0 && r.y + r.h > 0 && r.x < innerWidth && r.y < innerHeight

/** Under something else (a sheet's backdrop): not pressable now. Only checked where it is on screen. */
function covered(el: Element) {
  const r = el.getBoundingClientRect()
  const x = r.left + r.width / 2
  const y = r.top + r.height / 2
  if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false
  const hit = document.elementFromPoint(x, y)
  return !!hit && !el.contains(hit) && !hit.contains(el) && !(hit as HTMLElement).closest?.("label")?.contains(el)
}

function topDialog(): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>("[role='dialog'], [role='alertdialog'], dialog[open], [aria-modal='true']")].filter(shown)
  return all[all.length - 1] ?? null
}

function nameOf(el: HTMLElement) {
  if (FIELD.test(el.tagName)) return fieldLabel(el)
  return norm(el.getAttribute("aria-label") ?? (norm(el.innerText || el.textContent) || el.getAttribute("title") || "")).slice(0, 80)
}
function fieldLabel(el: HTMLElement) {
  const labelled = el.getAttribute("aria-labelledby")
  const byId = labelled ? norm(labelled.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ")) : ""
  return norm((el as HTMLInputElement).labels?.[0]?.textContent || el.getAttribute("aria-label") || byId || el.getAttribute("placeholder") || el.getAttribute("name") || "").slice(0, 80)
}
function kindOf(el: HTMLElement): MeasuredControl["kind"] {
  if (FIELD.test(el.tagName)) {
    const t = (el as HTMLInputElement).type
    return t === "checkbox" || t === "radio" ? "choice" : el.tagName === "SELECT" ? "choice" : "field"
  }
  const role = el.getAttribute("role")
  if (role === "tab") return "tab"
  if (role === "radio" || role === "option" || role === "checkbox" || role === "switch" || el.hasAttribute("aria-pressed") || el.hasAttribute("aria-checked")) return "choice"
  return el.tagName === "A" ? "link" : "button"
}
/** A filled button (a solid background): how most apps mark their main action. */
function filled(el: HTMLElement) {
  const bg = getComputedStyle(el).backgroundColor
  const m = bg.match(/rgba?\(([^)]+)\)/)
  if (!m) return false
  const a = m[1].split(",").map((x) => Number(x.trim()))
  return (a[3] ?? 1) >= 0.6
}

/** The label of a group of choices: a radiogroup or fieldset's own, else the heading-like text just before them. */
function groupLabel(container: Element): string {
  const own = container.getAttribute("aria-label") ?? (container.getAttribute("aria-labelledby") ? document.getElementById(container.getAttribute("aria-labelledby")!)?.textContent : null) ?? container.querySelector(":scope > legend")?.textContent
  if (norm(own)) return norm(own).slice(0, 60)
  // the nearest text before the group, in the same parent: "Pillows" above its chips
  for (let n: Element | null = container; n && n !== document.body; n = n.parentElement) {
    for (let s = n.previousElementSibling; s; s = s.previousElementSibling) {
      const t = norm(s.textContent)
      if (t && t.length <= 60 && shown(s) && !s.querySelector(CONTROL)) return t
      if (t) break
    }
  }
  return ""
}

/** What the screen asks for: its fields (unless `groupsOnly`), and its groups of choices, by their labels. */
function asks(scope: ParentNode, controls: HTMLElement[], groupsOnly = false): string[] {
  const out = new Set<string>()
  if (!groupsOnly) for (const el of controls) if (kindOf(el) === "field") out.add(fieldLabel(el))
  for (const g of scope.querySelectorAll("[role='radiogroup'], fieldset, [role='listbox'], select")) if (shown(g)) out.add(g.tagName === "SELECT" ? fieldLabel(g as HTMLElement) : groupLabel(g))
  // a row of chips that each say whether they are picked (aria-pressed, aria-checked): their common parent is a group
  const chips = controls.filter((el) => el.hasAttribute("aria-pressed") || el.getAttribute("role") === "radio" || el.getAttribute("aria-checked") !== null)
  const parents = new Map<Element, number>()
  for (const c of chips) if (c.parentElement) parents.set(c.parentElement, (parents.get(c.parentElement) ?? 0) + 1)
  for (const [p, n] of parents) if (n >= 2 && !p.closest("[role='radiogroup'], fieldset")) out.add(groupLabel(p))
  out.delete("")
  return [...out]
}

/** Text on the screen as blocks (for the journey's wireframe) and the words a person would read. */
function textOf(scope: Element): { blocks: MeasuredBlock[]; words: number; wordsAll: number } {
  const blocks: MeasuredBlock[] = []
  let words = 0
  let wordsAll = 0
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)
  const seen = new Set<Element>()
  const range = document.createRange()
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = norm(n.textContent)
    const parent = n.parentElement
    if (!text || !parent || !shown(parent) || parent.closest("script, style, noscript")) continue
    const count = text.split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w)).length
    wordsAll += count
    range.selectNodeContents(n)
    const r = range.getBoundingClientRect()
    const box = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }
    if (!inView(box)) continue
    words += count
    // one block per element that holds text: its box, and whether it is a heading
    const holder = parent.closest("h1, h2, h3, h4, h5, h6, [role='heading'], p, li, label, button, a, span, div") ?? parent
    if (seen.has(holder) || blocks.length >= 160) continue
    seen.add(holder)
    blocks.push({ ...rectOf(holder), kind: holder.matches("h1, h2, h3, [role='heading']") ? "heading" : "text" })
  }
  for (const img of scope.querySelectorAll("img, svg, video, canvas, picture")) {
    const r = rectOf(img)
    if (r.w >= 48 && r.h >= 48 && inView(r) && shown(img) && blocks.length < 200) blocks.push({ ...r, kind: "image" })
  }
  return { blocks, words, wordsAll }
}

/** The page's scroll position and height (the document, or the app's own scrolling main area). */
function scrolling() {
  const doc = document.scrollingElement ?? document.documentElement
  let y = doc.scrollTop
  let h = doc.scrollHeight
  if (h <= innerHeight + 2) {
    const main = [...document.querySelectorAll<HTMLElement>("main, [data-scroll], body *")].slice(0, 400).find((el) => el.scrollHeight > el.clientHeight + 40 && /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.clientHeight > innerHeight * 0.5)
    if (main) (y = main.scrollTop), (h = main.scrollHeight + (innerHeight - main.clientHeight))
  }
  return { scrollY: Math.round(y), pageH: Math.round(h) }
}

/** The screen as it stands now; `step` names the control the journey presses next (not pressed here). */
export function measureScreen(step?: string): ScreenMeasure {
  const dialog = topDialog()
  const scope = dialog ?? document.body
  const els = [...scope.querySelectorAll<HTMLElement>(CONTROL)].filter((el) => shown(el) && !(el as HTMLButtonElement).disabled && (dialog || !covered(el)) && !(el.tagName === "INPUT" && /^(hidden)$/.test((el as HTMLInputElement).type)))
  // a label wrapping its checkbox is one control, not two
  const pressable = els.filter((el) => !(el.tagName === "INPUT" && el.closest("label") && els.includes(el.closest("label") as HTMLElement)))
  const controls: MeasuredControl[] = pressable.map((el) => {
    const name = nameOf(el)
    const icon = [...el.querySelectorAll("svg")].map((s) => s.getAttribute("class") ?? "").join(" ")
    return { name, rect: rectOf(el), kind: kindOf(el), back: BACK.test(name) || (name.length <= 2 && BACK_ICON.test(icon)) }
  })
  const text = textOf(scope)
  const heading = norm((dialog?.querySelector("h1, h2, [role='heading']") ?? document.querySelector("h1") ?? document.querySelector("h2, [role='heading']"))?.textContent).slice(0, 80) || undefined
  const labels = [...new Set([...scope.querySelectorAll("h1, h2, h3, h4, [role='heading'], legend, label")].filter(shown).map((el) => norm(el.textContent).slice(0, 60)).filter(Boolean))].slice(0, 40)
  const out: ScreenMeasure = {
    viewport: { w: innerWidth, h: innerHeight },
    ...scrolling(),
    heading,
    dialog: !!dialog,
    controls: controls.filter((c) => inView(c.rect)).slice(0, 150),
    offscreen: controls.filter((c) => !inView(c.rect)).length,
    blocks: text.blocks,
    words: text.words,
    wordsAll: text.wordsAll,
    back: controls.some((c) => c.back),
    asks: asks(scope, pressable),
    groups: asks(scope, pressable, true),
    labels,
  }
  if (step && !/^see:/.test(step)) {
    const el = find(step.replace(/^maybe:/, ""))
    if (el) {
      const fill = toFill(el).map(({ label, chars, kind }) => ({ label, chars, kind }))
      out.target = { name: nameOf(el) || step, rect: rectOf(el), filled: filled(el), kind: kindOf(el), fill }
    }
  }
  return out
}
