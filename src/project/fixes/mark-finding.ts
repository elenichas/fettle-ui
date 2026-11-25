/**
 * Pointing at a finding in Checks marks, in red, the element it is about in the component's or screen's frames on the
 * canvas. The element is found from what the finding says: the class typed in the code, the button's label, the text
 * or the control an accessibility check names. When nothing can be found, nothing is marked.
 */
import type { Note } from "../model/types"
import { inspect } from "@/lib/a11y"

const ATTR = "data-canvas-mark"
const STYLE_ID = "canvas-mark-style"
// (inside the frame, where the app's own theme rules: the canvas's red, written out)
const STYLE = `[${ATTR}] { outline: 3px solid #dc2626 !important; outline-offset: 3px !important; box-shadow: 0 0 0 7px rgba(220, 38, 38, 0.22) !important; border-radius: 4px; }`

/** Roles a live check names that are a group or a dialog, and how to find one. */
const GROUP_ROLES: Record<string, string> = {
  "radio group": '[role="radiogroup"]',
  "tab list": '[role="tablist"]',
  tablist: '[role="tablist"]',
  dialog: 'dialog, [role="dialog"], [role="alertdialog"]',
  group: '[role="group"], fieldset',
  list: 'ul, ol, [role="list"]',
}

const INTERACTIVE = 'button, a[href], input, select, textarea, [role="button"], [role="link"], [role="switch"], [role="checkbox"], [role="tab"]'

/** Elements that have every one of these classes. */
function byClasses(doc: Document, classes: string[]): Element[] {
  if (!classes.length) return []
  return [...doc.body.querySelectorAll("[class]")].filter((el) => classes.every((c) => el.classList.contains(c)))
}

/** The innermost elements whose text starts with this (a live finding keeps the first 24 characters of a name). */
function byText(doc: Document, text: string, within = "*"): Element[] {
  const t = text.trim().toLowerCase()
  if (!t) return []
  const says = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim().toLowerCase().startsWith(t) || (el.getAttribute("aria-label") ?? "").toLowerCase().startsWith(t)
  const hits = [...doc.body.querySelectorAll(within)].filter(says)
  return hits.filter((el) => !hits.some((o) => o !== el && el.contains(o)))
}

const named = (el: Element) => !!((el.textContent ?? "").trim() || el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.getAttribute("title") || (el as HTMLInputElement).labels?.length)

/** How a finding's element is found, decided from the finding alone (no frame needed): what pointing at it marks. */
export type MarkBy =
  | { by: "theme-value"; value: string; label?: string; add?: boolean }
  | { by: "live-group"; role: string; name?: string }
  | { by: "live-name"; role: string; name: string; ratio?: string }
  | { by: "live-size"; width: number; height: number }
  | { by: "live-unnamed" }
  | { by: "classes"; classes: string[]; from: "consistency" | "lint" }
  | { by: "inline-style"; prop?: string }
  | { by: "nothing" }

export function markedBy(note: Note): MarkBy {
  const text = note.text
  // off the theme: the value typed in the code, on a button by its label when the finding names one
  const item = note.check?.startsWith("theme-") ? note.items?.[0] : undefined
  if (item) return { by: "theme-value", value: item.value, ...(item.label ? { label: item.label } : {}), ...(item.add ? { add: true } : {}) }
  // accessibility, measured on the frame: “name” is the element's text; without one, what the check measured
  // (the role can be two words: "radio group", "tab list")
  const live = /^Accessibility: (.+?) on ((?:radio |tab |menu )?\S+)(?: “([^”]*)”)?/.exec(text)
  if (live) {
    const [, what, role, name] = live
    if (GROUP_ROLES[role]) return { by: "live-group", role, ...(name ? { name } : {}) }
    if (name) return { by: "live-name", role, name, ...(/contrast ([\d.]+):1/i.exec(what) ? { ratio: /contrast ([\d.]+):1/i.exec(what)![1] } : {}) }
    const size = /(\d+)×(\d+)px/.exec(what)
    if (size) return { by: "live-size", width: Number(size[1]), height: Number(size[2]) }
    if (/name missing/i.test(what)) return { by: "live-unnamed" }
    return { by: "nothing" }
  }
  // consistency: "this one has <classes> for its <border>"
  const own = /this one has (.+?) for its /.exec(text)?.[1]
  if (own && !/^(no|its own) /.test(own)) return { by: "classes", classes: own.split(/\s+/), from: "consistency" }
  // the linter: the class it quotes
  const quoted = /^Lint: "([^"\s]+)"/.exec(text)?.[1]
  if (quoted) return { by: "classes", classes: [quoted], from: "lint" }
  // an inline style: the elements that carry one (the linter names the properties, not the element)
  if (note.check === "lint-no-inline-styles") return { by: "inline-style", ...(/Inline style sets (\w+)/.exec(text) ? { prop: /Inline style sets (\w+)/.exec(text)![1] } : {}) }
  return { by: "nothing" }
}

/** What pointing at a finding marks, in plain words (docs/specs/fixes.md). axe-core's findings say their element. */
export function markedWords(note: Note): string {
  const prefix = note.target || note.rule?.startsWith("axe/") ? "the element axe-core names (its selector in the frame); failing that, " : ""
  // (the spec's examples of what is off the theme carry no list of values: each real one does)
  if (note.check?.startsWith("theme-") && !note.items?.length) return "each element with the value typed by hand, or the button the finding names"
  const m = markedBy(note)
  const words =
    m.by === "theme-value" ? (m.label ? "the button the finding names" : "each element with the value typed by hand")
    : m.by === "live-group" ? `the ${m.role} the finding names (or the only one)`
    : m.by === "live-name" ? `the ${m.role === "text" ? "element" : "control (button, link, field…)"} whose text or label starts with the name the finding quotes${m.ratio ? " (the one measuring that contrast, when the words appear twice)" : ""}`
    : m.by === "live-size" ? "the controls measuring the size the finding says"
    : m.by === "live-unnamed" ? "the controls with no name"
    : m.by === "classes" ? (m.from === "lint" ? "the elements with the class the linter quotes" : "the elements with the classes that make it differ from its family")
    : m.by === "inline-style" ? "the element with the most inline styles setting the property the linter names"
    : "nothing: the finding does not say which element"
  return prefix + words
}

/** The elements a finding is about, in one frame's document. */
function elementsFor(doc: Document, note: Note): Element[] {
  if (!doc.body) return []
  // axe-core says which element, as a selector in the frame
  if (note.target) {
    try {
      const hits = [...doc.querySelectorAll(note.target)]
      if (hits.length) return hits
    } catch {
      /* not a selector this document understands: find it by its words below */
    }
  }
  const m = markedBy(note)
  switch (m.by) {
    case "theme-value": {
      const buttons = m.label ? byText(doc, m.label, "button") : []
      if (m.add) return buttons
      const hits = byClasses(doc, [m.value])
      const both = hits.filter((el) => buttons.includes(el))
      // a finding that names its button points at that button, even when a fix on the canvas has changed its classes;
      // never at other buttons that happen to share the class (a round "+" for a round "Pay later")
      if (m.label) return both.length ? both : buttons
      return hits
    }
    case "live-group": {
      // a group or a dialog: the element with that role, by its name (its aria-label, or the words in it)
      const all = [...doc.body.querySelectorAll(GROUP_ROLES[m.role])]
      const want = (m.name ?? "").trim().toLowerCase()
      const byName = want ? all.filter((el) => (el.getAttribute("aria-label") ?? "").toLowerCase().startsWith(want) || (el.textContent ?? "").replace(/\s+/g, "").toLowerCase().startsWith(want.replace(/\s+/g, ""))) : []
      return byName.length ? byName : all.length === 1 ? all : []
    }
    case "live-name": {
      const hits = byText(doc, m.name, m.role === "text" ? "*" : INTERACTIVE)
      // the same words can be on screen twice (a caption above the sample, the text itself): for a contrast finding,
      // the one meant is the one that measures what the finding says
      if (m.ratio && hits.length > 1) {
        const off = (el: Element) => {
          try {
            return Math.abs((inspect(el).ratio ?? Infinity) - Number(m.ratio))
          } catch {
            return Infinity
          }
        }
        const best = Math.min(...hits.map(off))
        if (best < 0.3) return hits.filter((el) => off(el) === best)
      }
      return hits
    }
    case "live-size":
      return [...doc.body.querySelectorAll(INTERACTIVE)].filter((el) => {
        const r = el.getBoundingClientRect()
        return Math.abs(r.width - m.width) <= 1 && Math.abs(r.height - m.height) <= 1
      })
    case "live-unnamed":
      return [...doc.body.querySelectorAll(INTERACTIVE)].filter((el) => !named(el))
    case "classes":
      return byClasses(doc, m.classes)
    case "inline-style": {
      const hits = [...doc.body.querySelectorAll<HTMLElement>("[style]")].filter((el) => !m.prop || el.style[m.prop as "color"] !== "")
      // the canvas's own sample captions are styled inline too: the component's element is the one that sets the most
      const most = Math.max(0, ...hits.map((el) => el.style.length))
      return hits.filter((el) => el.style.length === most)
    }
    case "nothing":
      return []
  }
}

export function frames(entry: string): Document[] {
  return [...document.querySelectorAll<HTMLIFrameElement>(`[data-fit="${CSS.escape(entry)}"] iframe`)].flatMap((f) => {
    try {
      return f.contentDocument?.body ? [f.contentDocument] : []
    } catch {
      return []
    }
  })
}

/** Where an element of a frame is on the page: the frame's place, plus the element's inside it at the canvas's zoom. */
function onPage(el: Element): DOMRect | null {
  const frame = el.ownerDocument.defaultView?.frameElement as HTMLIFrameElement | null
  if (!frame) return null
  return framePlace(frame, el.getBoundingClientRect())
}
/** A box in a frame's own viewport, on the page: the frame's place, plus the box inside it at the canvas's zoom. */
export function framePlace(frame: HTMLIFrameElement, r: { left: number; top: number; width: number; height: number }): DOMRect {
  const fr = frame.getBoundingClientRect()
  const scale = frame.clientWidth ? fr.width / frame.clientWidth : 1
  return new DOMRect(fr.left + r.left * scale, fr.top + r.top * scale, r.width * scale, r.height * scale)
}

/**
 * Marks what a finding is about in the entry's frames (null clears). Returns where each marked element is on the
 * page, for the line drawn from the finding to it.
 */
export function markFinding(entry: string, note: Note | null): DOMRect[] {
  const at: DOMRect[] = []
  for (const doc of frames(entry)) {
    for (const el of doc.querySelectorAll(`[${ATTR}]`)) el.removeAttribute(ATTR)
    if (!note) continue
    const els = elementsFor(doc, note)
    if (!els.length) continue
    if (!doc.getElementById(STYLE_ID)) {
      const style = doc.createElement("style")
      style.id = STYLE_ID
      style.textContent = STYLE
      doc.head.appendChild(style)
    }
    for (const el of els) el.setAttribute(ATTR, "")
    els[0].scrollIntoView({ block: "nearest", inline: "nearest" })
    for (const el of els) {
      const r = onPage(el)
      if (r) at.push(r)
    }
  }
  return at
}

/**
 * The element a finding is about, as the Edit tab names elements: by position from the preview's root (the frame's
 * own selectorOf, src/preview/main.tsx). Null when the finding's element cannot be found in the entry's frames.
 */
export function selectorFor(entry: string, note: Note): string | null {
  for (const doc of frames(entry)) {
    const el = elementsFor(doc, note)[0]
    if (!el || !doc.getElementById("root")?.contains(el)) continue
    const parts: string[] = []
    for (let n: Element | null = el; n && n.id !== "root"; n = n.parentElement) parts.unshift(`${n.tagName.toLowerCase()}:nth-child(${n.parentElement ? [...n.parentElement.children].indexOf(n) + 1 : 1})`)
    return ["#root", ...parts].join(" > ")
  }
  return null
}

/** What common icons mean on a control, by the name their library gives them (lucide-x, an "IconSearch" class…). */
const ICON_NAMES: Array<[RegExp, string]> = [
  [/\b(x|close|cross)\b/, "Close"],
  [/search|magnif/, "Search"],
  [/trash|delete|bin/, "Delete"],
  [/pencil|edit|pen\b/, "Edit"],
  [/plus|add/, "Add"],
  [/menu|hamburger/, "Open menu"],
  [/chevron-left|arrow-left|back/, "Back"],
  [/chevron-right|arrow-right|next/, "Next"],
  [/copy|clipboard/, "Copy"],
  [/settings|gear|cog/, "Settings"],
  [/bell|notif/, "Notifications"],
  [/user|profile|avatar/, "Account"],
  [/filter/, "Filter"],
  [/download/, "Download"],
  [/share/, "Share"],
  [/eye/, "Show"],
]

/**
 * A reasonable name to start from for a control that has none, read off the page: a show/hide toggle next to a
 * password field, what its icon usually means, the field it sits with. A person confirms or changes it; "" when
 * nothing on the page suggests one.
 */
export function suggestName(entry: string, note: Note): string {
  for (const doc of frames(entry)) {
    const el = elementsFor(doc, note)[0]
    if (!el) continue
    const field = el.parentElement?.querySelector("input, textarea, select") as HTMLInputElement | null
    const fieldLabel = (field?.labels?.[0]?.textContent ?? field?.getAttribute("placeholder") ?? "").replace(/\s+/g, " ").trim()
    // a toggle beside a password field shows and hides it
    if (field && (field.type === "password" || /password/i.test(field.autocomplete ?? "") || /password/i.test(fieldLabel))) return "Show password"
    const icon = [...el.querySelectorAll("svg, i, img")].map((i) => `${i.getAttribute("class") ?? ""} ${i.getAttribute("data-icon") ?? ""} ${i.getAttribute("src") ?? ""}`.toLowerCase()).join(" ")
    const meaning = ICON_NAMES.find(([re]) => re.test(icon))?.[1]
    if (meaning) return fieldLabel && /^(Show|Clear|Search)$/.test(meaning) ? `${meaning} ${fieldLabel.toLowerCase()}` : meaning
    if ((el as HTMLButtonElement).type === "submit") return "Submit"
    return fieldLabel ? `${fieldLabel} options` : ""
  }
  return ""
}
