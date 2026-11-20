/**
 * What a user can do on the screen a flow reached: the controls on top (not under a sheet's backdrop), whether one
 * of them leads back or closes, the fields and whether anything submits them. Read from the DOM after the presses,
 * with no AI; the Map and User flows canvases turn it into logic findings (src/project/canvases/flows/flow-logic.ts).
 */
import type { ScreenControl, ScreenControls } from "@/project/model/types"

const norm = (s: string) => s.replace(/\s+/g, " ").trim()
const CONTROL = "button, a[href], a[role='button'], [role='button'], [role='link'], [role='tab'], [role='menuitem'], [role='switch'], [role='checkbox'], summary, input[type='submit'], input[type='button']"
const FIELD = "input:not([type]), input[type='text'], input[type='email'], input[type='password'], input[type='tel'], input[type='number'], input[type='url'], input[type='date'], textarea"
/** Names of controls that take the user back, or close what is open. */
const BACK = /^(back|go back|close|cancel|dismiss|done|not now|no thanks|maybe later|got it|ok|okay|x|home|skip|exit|return|previous|prev)\b|^[×✕←‹<]|\b(close|go back|back to|dismiss|cancel)\b/i
/** Names that submit what was filled in. */
const SUBMIT = /\b(save|submit|send|continue|next|create|add|sign ?in|log ?in|sign ?up|register|join|confirm|apply|done|search|find|update|book|reserve|pay|post|finish|go|start|get started|request|subscribe)\b/i
/** Icons that mean back or close (lucide, and the usual icon names). */
const BACK_ICON = /(^|[\s-])(x|close|chevron-left|arrow-left|move-left|undo-2|corner-up-left|circle-x|square-x)(\s|$)/i
const CLICKY = ["onClick", "onClickCapture", "onPointerDown", "onPointerUp", "onMouseDown", "onMouseUp", "onTouchStart", "onTouchEnd", "onChange", "onCheckedChange", "onSelect", "onPress"]

function visible(el: Element) {
  const r = el.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return false
  const cs = getComputedStyle(el)
  if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) return false
  return !el.closest("[hidden], [aria-hidden='true'], [inert]")
}

/** Covered by something else (a sheet's backdrop, a modal): the user cannot press it now. Off-screen counts as reachable. */
function covered(el: Element) {
  const r = el.getBoundingClientRect()
  const x = r.left + r.width / 2
  const y = r.top + r.height / 2
  if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false
  const hit = document.elementFromPoint(x, y)
  return !!hit && !el.contains(hit) && !hit.contains(el) && !(hit as HTMLElement).closest?.("label")?.contains(el)
}

const propsKey = (el: Element) => Object.keys(el).find((k) => k.startsWith("__reactProps$"))
const reactProps = (el: Element, key: string) => (el as unknown as Record<string, Record<string, unknown> | undefined>)[key]

/**
 * Does pressing it do anything? true: a handler, a real link, a submit button in a form, a label's control.
 * null: cannot tell (not a React app). An ancestor's handler counts (a card that is pressed as a whole).
 */
function handled(el: HTMLElement, key: string | undefined): boolean | null {
  const href = el.getAttribute("href")
  if (el.tagName === "A" && href && href !== "#" && !/^javascript:/i.test(href)) return true
  if ((el as HTMLButtonElement).type === "submit" && (el as HTMLButtonElement).form) return true
  if (el.tagName === "SUMMARY" || el.closest("label")) return true
  if (!key) return null
  for (let n: HTMLElement | null = el; n && n !== document.body; n = n.parentElement) {
    if ((n as HTMLElement & { onclick: unknown }).onclick) return true
    const p = reactProps(n, key)
    if (p && CLICKY.some((h) => typeof p[h] === "function")) return true
  }
  return false
}

function nameOf(el: HTMLElement) {
  if (el.tagName === "INPUT") return norm(el.getAttribute("aria-label") ?? (el as HTMLInputElement).value ?? "")
  return norm(el.getAttribute("aria-label") ?? (norm(el.textContent ?? "") || el.getAttribute("title") || ""))
}

function roleOf(el: HTMLElement): ScreenControl["role"] {
  const r = el.getAttribute("role")
  if (r === "tab" || r === "link" || r === "menuitem" || r === "switch" || r === "checkbox") return r
  return el.tagName === "A" && el.hasAttribute("href") ? "link" : "button"
}

/** The dialog on top, if one is open. */
function topDialog(): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>("[role='dialog'], [role='alertdialog'], dialog[open], [aria-modal='true']")].filter(visible)
  return all[all.length - 1] ?? null
}

export function readControls(): ScreenControls {
  const dialog = topDialog()
  const scope: ParentNode = dialog ?? document.body
  const key = [...document.querySelectorAll(CONTROL)].map(propsKey).find(Boolean)
  const controls: ScreenControl[] = []
  for (const el of [...scope.querySelectorAll<HTMLElement>(CONTROL)]) {
    if (!visible(el) || (!dialog && covered(el))) continue
    const name = nameOf(el)
    const icon = [...el.querySelectorAll("svg")].map((s) => s.getAttribute("class") ?? "").join(" ")
    const href = el.tagName === "A" ? el.getAttribute("href") ?? undefined : undefined
    const disabled = (el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true"
    const home = !!href && /^\/(home|index)?\/?$/.test(href)
    controls.push({ name: name.slice(0, 80), role: roleOf(el), href, disabled, handler: disabled ? true : handled(el, key), back: BACK.test(name) || (name.length <= 2 && BACK_ICON.test(icon)) || home })
  }
  const fields = [...scope.querySelectorAll<HTMLElement>(FIELD)].filter((el) => visible(el) && !(el as HTMLInputElement).readOnly && !(dialog ? false : covered(el)))
  // a field is submitted by a submit button, a control that says so, or Enter in a form that has a submit handler
  const formSubmits = fields.some((f) => {
    const form = f.closest("form")
    if (!form) return false
    const p = key ? reactProps(form, key) : undefined
    return !!form.querySelector("[type='submit'], button:not([type])") || typeof p?.onSubmit === "function" || !!form.getAttribute("action")
  })
  const searchOnly = fields.length > 0 && fields.every((f) => (f as HTMLInputElement).type === "search" || f.getAttribute("role") === "searchbox" || /search|filter/i.test(`${f.getAttribute("placeholder") ?? ""} ${f.getAttribute("aria-label") ?? ""} ${f.getAttribute("name") ?? ""}`))
  // (a Continue that stays disabled until the fields are filled still submits them)
  const submit = formSubmits || searchOnly || controls.some((c) => SUBMIT.test(c.name))
  // navigation that stays on screen (a tab bar, a menu of links): a way to go elsewhere without a Back button
  const navs = dialog ? [] : [...document.querySelectorAll<HTMLElement>("nav, [role='navigation'], [role='tablist']")].filter(visible)
  const nav = navs.some((n) => [...n.querySelectorAll<HTMLElement>(CONTROL)].filter((c) => visible(c) && !covered(c)).length >= 2)
  // a step or progress indicator: a progress bar, a list of steps with the current one marked, or "Step 2 of 4"
  const progress = [...document.querySelectorAll("[role='progressbar'], progress, [aria-current='step']")].some(visible) || /\bstep\s+\d+\s+(of|\/)\s+\d+\b|\b\d+\s*\/\s*\d+\s+steps?\b/i.test(document.body.innerText.slice(0, 20000))
  return { dialog: !!dialog, controls, fields: fields.length, submit, nav, react: !!key, progress }
}
