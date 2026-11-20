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

/** The elements a finding is about, in one frame's document. */
function elementsFor(doc: Document, note: Note): Element[] {
  if (!doc.body) return []
  const text = note.text
  // axe-core says which element, as a selector in the frame
  if (note.target) {
    try {
      const hits = [...doc.querySelectorAll(note.target)]
      if (hits.length) return hits
    } catch {
      /* not a selector this document understands: find it by its words below */
    }
  }
  // off the theme: the value typed in the code, on a button by its label when the finding names one
  const item = note.check?.startsWith("theme-") ? note.items?.[0] : undefined
  if (item) {
    const buttons = item.label ? byText(doc, item.label, "button") : []
    if (item.add) return buttons
    const hits = byClasses(doc, [item.value])
    const both = hits.filter((el) => buttons.includes(el))
    // a finding that names its button points at that button, even when a fix on the canvas has changed its classes;
    // never at other buttons that happen to share the class (a round "+" for a round "Pay later")
    if (item.label) return both.length ? both : buttons
    return hits
  }
  // accessibility, measured on the frame: “name” is the element's text; without one, what the check measured
  // (the role can be two words: "radio group", "tab list")
  const live = /^Accessibility: (.+?) on ((?:radio |tab |menu )?\S+)(?: “([^”]*)”)?/.exec(text)
  if (live) {
    const [, what, role, name] = live
    // a group or a dialog: the element with that role, by its name (its aria-label, or the words in it)
    const box = GROUP_ROLES[role]
    if (box) {
      const all = [...doc.body.querySelectorAll(box)]
      const want = (name ?? "").trim().toLowerCase()
      const byName = want ? all.filter((el) => (el.getAttribute("aria-label") ?? "").toLowerCase().startsWith(want) || (el.textContent ?? "").replace(/\s+/g, "").toLowerCase().startsWith(want.replace(/\s+/g, ""))) : []
      return byName.length ? byName : all.length === 1 ? all : []
    }
    if (name) {
      const hits = byText(doc, name, role === "text" ? "*" : INTERACTIVE)
      // the same words can be on screen twice (a caption above the sample, the text itself): for a contrast finding,
      // the one meant is the one that measures what the finding says
      const ratio = /contrast ([\d.]+):1/i.exec(what)?.[1]
      if (ratio && hits.length > 1) {
        const off = (el: Element) => {
          try {
            return Math.abs((inspect(el).ratio ?? Infinity) - Number(ratio))
          } catch {
            return Infinity
          }
        }
        const best = Math.min(...hits.map(off))
        if (best < 0.3) return hits.filter((el) => off(el) === best)
      }
      return hits
    }
    const controls = [...doc.body.querySelectorAll(INTERACTIVE)]
    const size = /(\d+)×(\d+)px/.exec(what)
    if (size)
      return controls.filter((el) => {
        const r = el.getBoundingClientRect()
        return Math.abs(r.width - Number(size[1])) <= 1 && Math.abs(r.height - Number(size[2])) <= 1
      })
    if (/name missing/i.test(what)) return controls.filter((el) => !named(el))
    return []
  }
  // consistency: "this one has <classes> for its <border>"
  const own = /this one has (.+?) for its /.exec(text)?.[1]
  if (own && !/^(no|its own) /.test(own)) return byClasses(doc, own.split(/\s+/))
  // the linter: the class it quotes
  const quoted = /^Lint: "([^"\s]+)"/.exec(text)?.[1]
  if (quoted) return byClasses(doc, [quoted])
  // an inline style: the elements that carry one (the linter names the properties, not the element)
  if (note.check === "lint-no-inline-styles") {
    const prop = /Inline style sets (\w+)/.exec(text)?.[1]
    const hits = [...doc.body.querySelectorAll<HTMLElement>("[style]")].filter((el) => !prop || el.style[prop as "color"] !== "")
    // the canvas's own sample captions are styled inline too: the component's element is the one that sets the most
    const most = Math.max(0, ...hits.map((el) => el.style.length))
    return hits.filter((el) => el.style.length === most)
  }
  return []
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
  const fr = frame.getBoundingClientRect()
  const scale = frame.clientWidth ? fr.width / frame.clientWidth : 1
  const r = el.getBoundingClientRect()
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
