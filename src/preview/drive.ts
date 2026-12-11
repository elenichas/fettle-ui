import { centre } from "./centre"
/**
 * Reaches a screen of the app the way a user does: by pressing things, in order.
 * A step is the visible name of a control ("Plan a stay"); "tab:Plan" looks only among navigation tabs;
 * "see:…" waits for a control without pressing it (a screen that opens by itself, after a splash).
 * "maybe:…" presses a control only if the app shows it at this width (a phone's menu button), and goes on either way.
 * "drag:<css selector>:x1,y1>x2,y2" presses, moves and releases the mouse on an element, in percent of its box
 * (drawing a box on a map or a canvas, which no control can do).
 * Each step waits for its control to appear (splash screens, transitions), so no timings are written down.
 */
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase()

function visible(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  if (r.width < 2 || r.height < 2 || (el as HTMLButtonElement).disabled) return false
  if (getComputedStyle(el).visibility === "hidden" || el.closest("[hidden], [aria-hidden='true'], [inert]")) return false
  return true
}

/** A visible control that opens a menu and is closed: aria-expanded="false" with a popup or a menu-like name. */
function closedMenu(): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>("button[aria-expanded='false'], [role='button'][aria-expanded='false'], button[aria-haspopup]:not([aria-expanded='true'])")].filter(visible)
  const named = (el: HTMLElement) => /menu|navigation|nav\b|open|toggle|more|sidebar|☰/i.test(`${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("title") ?? ""} ${el.textContent ?? ""} ${el.className}`)
  // many menu buttons say nothing of their state: a hamburger icon (lucide's "menu", a "menu" label) is the sign
  const icon = [...document.querySelectorAll<HTMLElement>("button, [role='button']")].filter((el) => visible(el) && el.getAttribute("aria-expanded") !== "true" && (!!el.querySelector("svg[class*='menu' i]") || /^(menu|open menu|toggle menu|navigation)$/i.test((el.getAttribute("aria-label") ?? el.textContent ?? "").trim())))
  return all.find(named) ?? (all.length === 1 ? all[0] : null) ?? icon[0] ?? null
}

/** An element's text as it is read out: images by their alt text, blocks apart, hidden parts left out. */
function accText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node as Text).data
  if (!(node instanceof Element) || node.getAttribute("aria-hidden") === "true") return ""
  if (node instanceof HTMLImageElement) return ` ${node.alt} `
  const label = node.getAttribute("aria-label")
  const inner = label ?? [...node.childNodes].map(accText).join("")
  return node instanceof HTMLElement && !getComputedStyle(node).display.startsWith("inline") ? ` ${inner} ` : inner
}

/** The control a drive step names, as drive() finds it (Journey studies measure it before it is pressed). */
export function find(step: string): HTMLElement | null {
  const tab = step.startsWith("tab:")
  const want = norm(tab ? step.slice(4) : step)
  const all = [...document.querySelectorAll<HTMLElement>(tab ? "[role='tab'], nav button, nav a" : "button, a[href], [role='button'], [role='tab'], [role='radio'], [role='link'], [role='menuitem'], [role='menuitemradio'], [role='menuitemcheckbox'], [role='option'], [role='checkbox'], [role='switch'], input[type='checkbox'], input[type='radio'], input[type='submit'], input[type='button']")].filter(visible)
  // a native checkbox or radio is named by its <label> (a form's "I agree to the house rules"), a submit by its value
  const name = (el: HTMLElement) => {
    const input = el instanceof HTMLInputElement ? el : null
    return norm(el.getAttribute("aria-label") ?? (input ? ([...(input.labels ?? [])].map((l) => l.textContent).join(" ") || input.value) : el.textContent) ?? "")
  }
  // the name as a screen reader reads it (an image's alt text, a space between blocks): a card that is one link reads
  // "Cappuccino buy again Cappuccino £3.50", where its text content runs together ("buy againCappuccino£3.50")
  const spoken = (el: HTMLElement) => (el.hasAttribute("aria-label") || el instanceof HTMLInputElement ? name(el) : norm(accText(el)))
  const names = (el: HTMLElement) => [name(el), spoken(el)]
  // The topmost match wins: a sheet's button over one with the same name on the page under it.
  const onTop = (els: HTMLElement[]) =>
    els.find((el) => {
      const r = el.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return !!hit && (el.contains(hit) || hit.contains(el))
    }) ?? els[0] ?? null
  // last, without spaces: a name read from the code ("A ALDER PRIVATE OFFICE", one per JSX child) against text whose
  // spacing is CSS ("AALDERPRIVATE OFFICE")
  const bare = (n: string) => n.replace(/\s+/g, "")
  return (
    onTop(all.filter((el) => names(el).some((n) => n === want))) ??
    onTop(all.filter((el) => names(el).some((n) => n.startsWith(want)))) ??
    (tab ? onTop(all.filter((el) => names(el).some((n) => n.includes(want)))) : null) ??
    (bare(want).length >= 4 ? onTop(all.filter((el) => names(el).some((n) => bare(n) === bare(want)))) : null)
  )
}

/** Press, move and release on an element (both mouse and pointer events, which map and canvas libraries listen to). */
async function drag(spec: string): Promise<boolean> {
  const m = spec.match(/^(.+):([\d.]+),([\d.]+)>([\d.]+),([\d.]+)$/)
  if (!m) return false
  const [, selector, x1, y1, x2, y2] = m
  let el: HTMLElement | null = null
  for (const until = Date.now() + 9000; !el && Date.now() < until; ) {
    el = document.querySelector<HTMLElement>(selector)
    if (!el || !visible(el)) (el = null), await wait(150)
  }
  if (!el) return false
  const r = el.getBoundingClientRect()
  const at = (px: string, py: string) => ({ clientX: r.left + (r.width * Number(px)) / 100, clientY: r.top + (r.height * Number(py)) / 100 })
  const fire = (type: string, p: { clientX: number; clientY: number }) => {
    const target = document.elementFromPoint(p.clientX, p.clientY) ?? el!
    const init = { bubbles: true, cancelable: true, view: window, button: 0, buttons: type.endsWith("up") ? 0 : 1, ...p }
    target.dispatchEvent(type.startsWith("pointer") ? new PointerEvent(type, { ...init, pointerId: 1, pointerType: "mouse", isPrimary: true }) : new MouseEvent(type, init))
  }
  const a = at(x1, y1)
  const b = at(x2, y2)
  fire("pointerdown", a)
  fire("mousedown", a)
  for (let i = 1; i <= 8; i++) {
    const p = { clientX: a.clientX + ((b.clientX - a.clientX) * i) / 8, clientY: a.clientY + ((b.clientY - a.clientY) * i) / 8 }
    fire("pointermove", p)
    fire("mousemove", p)
    await wait(30)
  }
  fire("pointerup", b)
  fire("mouseup", b)
  return true
}

/**
 * Press a control the way a mouse does: pointer and mouse down, up, then click. Menus and popovers (Radix, Headless UI)
 * often open on pointer down, which a bare click() never sends.
 */
function press(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true, view: window, button: 0 }
  el.dispatchEvent(new PointerEvent("pointerdown", { ...at, buttons: 1, pointerId: 1, pointerType: "mouse", isPrimary: true }))
  el.dispatchEvent(new MouseEvent("mousedown", { ...at, buttons: 1 }))
  el.dispatchEvent(new PointerEvent("pointerup", { ...at, buttons: 0, pointerId: 1, pointerType: "mouse", isPrimary: true }))
  el.dispatchEvent(new MouseEvent("mouseup", { ...at, buttons: 0 }))
  el.click()
}

/** A value a field would accept, by what it asks for. */
function sampleFor(el: HTMLInputElement | HTMLTextAreaElement): string {
  const hint = `${el.getAttribute("autocomplete") ?? ""} ${el.name} ${el.id} ${el.labels?.[0]?.textContent ?? ""} ${el.getAttribute("placeholder") ?? ""}`.toLowerCase()
  const type = el instanceof HTMLInputElement ? el.type : "text"
  if (type === "email" || /e-?mail/.test(hint)) return "sam.rivera@example.com"
  if (type === "password" || /password/.test(hint)) return "Sample-pass-123"
  if (type === "tel" || /phone|mobile|tel\b/.test(hint)) return "555 0100"
  if (type === "url" || /website|url/.test(hint)) return "https://example.com"
  if (type === "number" || type === "range") return (el as HTMLInputElement).min || "1"
  if (type === "date") return new Date().toISOString().slice(0, 10)
  if (type === "time") return "10:00"
  if (/company|organi[sz]ation/.test(hint)) return "Example Co"
  if (/name/.test(hint)) return "Sam Rivera"
  if (/zip|postal|postcode/.test(hint)) return "10001"
  return "Sample"
}

/** Sets a field the way typing does, so the app's own state follows (React reads the native setter and the event). */
function type(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLSelectElement.prototype
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value)
  el.dispatchEvent(new Event("input", { bubbles: true }))
  el.dispatchEvent(new Event("change", { bubbles: true }))
}

/**
 * Before a form's button is pressed: every field the form requires and that is still empty gets a value it accepts.
 * A person fills the form before sending it; without this the browser stops the press ("Please fill out this
 * field"), the app stays where it is, and the next screen of a flow is never the one it names.
 */
function fillRequired(control: HTMLElement) {
  for (const f of toFill(control)) f.fill()
}

/**
 * What pressing a form's button makes the drive fill first: each required field that is still empty, with what it
 * would type (Journey studies count the typing and the choosing without doing it).
 */
export function toFill(control: HTMLElement): Array<{ label: string; chars: number; kind: "type" | "choose"; fill: () => void }> {
  const form = control.closest("form")
  const submits = control.matches('button:not([type="button"]):not([type="reset"]), input[type="submit"]')
  if (!form || !submits) return []
  const out: ReturnType<typeof toFill> = []
  const label = (el: HTMLElement) => ((el as HTMLInputElement).labels?.[0]?.textContent ?? el.getAttribute("aria-label") ?? el.getAttribute("placeholder") ?? el.getAttribute("name") ?? "").replace(/\s+/g, " ").trim()
  for (const el of form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input, textarea, select")) {
    if (!el.required || el.disabled || !visible(el)) continue
    if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
      const group = el.type === "radio" && el.name ? [...form.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(el.name)}"]`)] : [el]
      if (!group.some((x) => x.checked) && !out.some((o) => o.label === label(el))) out.push({ label: label(el), chars: 0, kind: "choose", fill: () => !group.some((x) => x.checked) && el.click() })
    } else if (el instanceof HTMLSelectElement) {
      if (!el.value) out.push({ label: label(el), chars: 0, kind: "choose", fill: () => type(el, [...el.options].find((o) => o.value && !o.disabled)?.value ?? "") })
    } else if (!el.value) {
      const value = sampleFor(el)
      out.push({ label: label(el), chars: value.length, kind: "type", fill: () => type(el, value) })
    }
  }
  return out
}

/** Resolves once nothing on the page has changed for a moment: entrance animations are over. */
function settled(quiet = 700, max = 6000) {
  return new Promise<void>((resolve) => {
    let t = setTimeout(done, quiet)
    const mo = new MutationObserver(() => (clearTimeout(t), (t = setTimeout(done, quiet))))
    const cap = setTimeout(done, max)
    function done() {
      mo.disconnect()
      clearTimeout(t)
      clearTimeout(cap)
      resolve()
    }
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
  })
}

/** Something on the page is still on its way: an image loading, an animation that ends (a looping one never does). */
function busy() {
  return [...document.images].some((img) => !img.complete && img.loading !== "lazy") || document.getAnimations().some((a) => a.playState === "running" && Number(a.effect?.getComputedTiming().endTime ?? 0) < 10_000)
}

/**
 * Wait for a control to appear, up to `max`: a splash screen or a transition may be in the way. Once the page has
 * stood completely still for `still` (nothing changed, nothing animating, nothing loading), the control is not coming:
 * a step that could not be pressed used to wait the whole 9s every time, on a page that had finished long before.
 */
async function appear(look: () => HTMLElement | null, max: number, still = 3500): Promise<HTMLElement | null> {
  let changedAt = Date.now()
  const mo = new MutationObserver(() => (changedAt = Date.now()))
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
  let el = look()
  for (const until = Date.now() + max; !el && Date.now() < until; el = look()) {
    if (busy()) changedAt = Date.now()
    if (Date.now() - changedAt >= still) break
    await wait(150)
  }
  mo.disconnect()
  return el
}

/**
 * Wait for the control a step names to be on screen, and for the screen to stop moving, without pressing it (Journey
 * studies measure the screen just before the press). Says whether it came.
 */
export async function waitFor(step: string): Promise<boolean> {
  if (step.startsWith("drag:")) return true
  const maybe = step.startsWith("maybe:")
  const name = step.replace(/^(see|maybe):/, "")
  const el = await appear(() => find(name), maybe ? 1200 : 9000)
  if (el) await settled(150, 1500)
  return !!el
}

/**
 * A control not on screen may be behind a closed menu (a phone's navigation), as drive() finds it: open the menu the
 * app shows and look again. Says whether it is there now (the menu then stays open, for the press).
 */
export async function revealInMenu(step: string): Promise<boolean> {
  if (/^(see|maybe|drag):/.test(step)) return false
  const menu = closedMenu()
  if (!menu) return false
  press(menu)
  for (const until = Date.now() + 2500; Date.now() < until; ) {
    await wait(150)
    if (find(step)) return (await settled(150, 1500), true)
  }
  return false
}

/** `onPress` is told each control as it is pressed (Play highlights it). */
export async function drive(steps: string[], onStep?: (i: number) => void, onPress?: (el: HTMLElement) => void): Promise<{ ok: boolean; done: number; wanted?: string }> {
  let last: HTMLElement | null = null
  for (let i = 0; i < steps.length; i++) {
    onStep?.(i)
    if (steps[i].startsWith("drag:")) {
      if (!(await drag(steps[i].slice(5)))) return { ok: false, done: i, wanted: steps[i] }
      await wait(400)
      continue
    }
    const see = steps[i].startsWith("see:")
    // "maybe:" presses a control only where the app shows it (a menu button that exists only on a phone)
    const maybe = steps[i].startsWith("maybe:")
    const step = see ? steps[i].slice(4) : maybe ? steps[i].slice(6) : steps[i]
    let el: HTMLElement | null = await appear(() => find(step), maybe ? 1200 : 9000)
    if (!el && maybe) continue
    // Not on screen: it may be behind a closed menu (a phone's navigation). Open the menu the app shows, once,
    // and look again, so flows need no width-specific steps.
    if (!el && !see) {
      const menu = closedMenu()
      if (menu) {
        press(menu)
        for (const until = Date.now() + 2500; !el && Date.now() < until; ) {
          await wait(150)
          el = find(step)
        }
      }
    }
    // A menu or popover the previous step opened may have closed again (another frame on the canvas took the focus):
    // press the previous control once more and look again. Only while it is still on the page: a link the app has
    // removed (its route changed) would be followed by the browser itself, out of the preview.
    if (!el && i > 0 && last?.isConnected) {
      press(last)
      for (const until = Date.now() + 3000; !el && Date.now() < until; ) {
        await wait(150)
        el = find(step)
      }
    }
    if (!el) return { ok: false, done: i, wanted: step.replace(/^tab:/, "") }
    if (see) continue
    centre(el)
    fillRequired(el)
    onPress?.(el)
    press(el)
    last = el
    // the next press once the page has stopped changing (not a fixed half second: most steps settle much sooner)
    await settled(150, 1500)
  }
  await settled()
  return { ok: true, done: steps.length }
}
