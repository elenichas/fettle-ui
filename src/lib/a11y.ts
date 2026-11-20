/**
 * Lightweight WCAG 2.2 checks run on live DOM elements.
 * - 1.4.3 / 1.4.6  text contrast (AA 4.5:1, AAA 7:1; large text 3:1 / 4.5:1)
 * - 1.4.11         non-text contrast for icons (3:1)
 * - 2.5.8 / 2.5.5  target size (AA 24×24, AAA 44×44 CSS px)
 * - 4.1.2          interactive elements have an accessible name
 * - 2.1.1          interactive elements are keyboard focusable
 * Plus a readability hint for text under 12px.
 * Disabled / inactive controls are exempt from contrast, as WCAG allows.
 */

export type RGBA = [number, number, number, number]
type Level = "pass" | "warn" | "fail" | "info"
export type Check = { id: string; label: string; value: string; level: Level; note?: string }
export type Report = {
  tag: string
  role: string
  name: string
  checks: Check[]
  fg?: RGBA
  bg?: RGBA
  ratio?: number
}

/* ---------- colour ---------- */

let ctx: CanvasRenderingContext2D | null = null
const cache = new Map<string, RGBA>()

/** Any CSS colour (oklch, color-mix, rgb…) → sRGB via a 1px canvas. */
export function toRGBA(css: string): RGBA {
  const hit = cache.get(css)
  if (hit) return hit
  if (!ctx) {
    const c = document.createElement("canvas")
    c.width = c.height = 1
    ctx = c.getContext("2d", { willReadFrequently: true })!
  }
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillStyle = "#000"
  ctx.fillStyle = css
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
  const out: RGBA = [r, g, b, a / 255]
  cache.set(css, out)
  return out
}

const over = (top: RGBA, bottom: RGBA): RGBA => {
  const a = top[3] + bottom[3] * (1 - top[3])
  if (a === 0) return [0, 0, 0, 0]
  const mix = (i: number) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a
  return [mix(0), mix(1), mix(2), a]
}

const lum = ([r, g, b]: RGBA) => {
  const f = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
const contrast = (a: RGBA, b: RGBA) => {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}
export const hex = ([r, g, b]: RGBA) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")

/**
 * Effective background behind an element: composite ancestor backgrounds until opaque, including
 * positioned layers inside an ancestor that sit under the element and cover its centre (a sliding
 * "selected" pill, a highlight). Pure geometry, so it works off-screen too.
 */
/**
 * The average colour of a loaded image under a point-sized area of the page, or null when it cannot be read
 * (not loaded, or from another origin). Assumes object-fit: cover, centred, which is how photos behind text are set.
 */
const sampler = typeof document !== "undefined" ? document.createElement("canvas") : null
function imageColour(img: HTMLImageElement, r: DOMRect): RGBA | null {
  if (!sampler || !img.complete || !img.naturalWidth) return null
  try {
    const b = img.getBoundingClientRect()
    const cover = getComputedStyle(img).objectFit === "cover"
    const sx = cover ? Math.max(b.width / img.naturalWidth, b.height / img.naturalHeight) : b.width / img.naturalWidth
    const sy = cover ? sx : b.height / img.naturalHeight
    // where the text's box falls in the image's own pixels
    const ox = (img.naturalWidth * sx - b.width) / 2
    const oy = (img.naturalHeight * sy - b.height) / 2
    const x0 = Math.max(0, (Math.max(r.left, b.left) - b.left + ox) / sx)
    const y0 = Math.max(0, (Math.max(r.top, b.top) - b.top + oy) / sy)
    const w = Math.max(1, Math.min(r.right, b.right) / sx - Math.max(r.left, b.left) / sx)
    const h = Math.max(1, Math.min(r.bottom, b.bottom) / sy - Math.max(r.top, b.top) / sy)
    sampler.width = sampler.height = 8
    const ctx = sampler.getContext("2d", { willReadFrequently: true })!
    ctx.drawImage(img, x0, y0, w, h, 0, 0, 8, 8)
    const d = ctx.getImageData(0, 0, 8, 8).data
    let R = 0, G = 0, B = 0
    for (let i = 0; i < d.length; i += 4) (R += d[i]), (G += d[i + 1]), (B += d[i + 2])
    const n = d.length / 4
    return [R / n, G / n, B / n, 1]
  } catch {
    return null
  }
}

function effectiveBackground(el: Element): { bg: RGBA; uncertain: boolean } {
  const layers: RGBA[] = []
  let uncertain = false
  const r = el.getBoundingClientRect()
  const x = r.left + r.width / 2
  const y = r.top + r.height / 2
  const covers = (e: Element) => {
    const b = e.getBoundingClientRect()
    return b.width > 0 && b.height > 0 && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom
  }
  /** Adds an element's own background; true once the stack is opaque. */
  const add = (n: Element) => {
    const cs = getComputedStyle(n)
    if (cs.backgroundImage && cs.backgroundImage !== "none") uncertain = true
    // A photo behind the text: what shows is the picture, not the element's background colour (its loading
    // placeholder). Use the picture's average colour under the text; it varies, so the result needs an eye.
    if (n instanceof HTMLImageElement && n !== el) {
      uncertain = true
      const photo = imageColour(n, r)
      if (photo && Number(cs.opacity) > 0) layers.push(Number(cs.opacity) < 1 ? [photo[0], photo[1], photo[2], Number(cs.opacity)] : photo)
      if (photo) return Number(cs.opacity) >= 1
      if (n.complete && n.naturalWidth) return false
    }
    const c = toRGBA(cs.backgroundColor)
    if (c[3] > 0 && Number(cs.opacity) > 0) layers.push(c)
    return c[3] >= 1 && Number(cs.opacity) >= 1
  }
  let child: Element | null = null
  for (let n: Element | null = el; n; child = n, n = n.parentElement) {
    if (child) {
      // earlier positioned siblings of the path paint above n's background and below the text
      let opaque = false
      for (const s of [...n.children].reverse()) {
        if (s === child || !(s.compareDocumentPosition(child) & Node.DOCUMENT_POSITION_FOLLOWING)) continue
        const pos = getComputedStyle(s).position
        if ((pos === "absolute" || pos === "fixed") && covers(s) && add(s)) {
          opaque = true
          break
        }
      }
      if (opaque) break
    }
    if (add(n)) break
  }
  // below everything: the app's page colour, even where the canvas shows it cleared (src/preview/main.tsx)
  const page = toRGBA((globalThis as { __canvasPageBg?: () => string }).__canvasPageBg?.() || "rgb(255, 255, 255)")
  let bg: RGBA = page[3] >= 1 ? page : [255, 255, 255, 1]
  for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg)
  return { bg, uncertain }
}

/** Multiply opacity of the element and its ancestors (within the frame). */
function effectiveOpacity(el: Element) {
  let o = 1
  for (let n: Element | null = el; n && !n.hasAttribute("data-frame-body"); n = n.parentElement) o *= Number(getComputedStyle(n).opacity)
  return o
}

/* ---------- semantics ---------- */

const INTERACTIVE = 'button, a[href], input, select, textarea, [role="button"], [role="slider"], [role="radio"], [role="switch"], [role="checkbox"], [role="tab"], [role="link"], [tabindex]:not([tabindex="-1"]):not([role="tablist"]):not([role="radiogroup"])'

const interactiveOf = (el: Element) => el.closest(INTERACTIVE) as HTMLElement | null

function isDisabled(el: Element) {
  return !!el.closest(':disabled, [aria-disabled="true"], [data-disabled]')
}

function roleOf(el: Element) {
  const r = el.getAttribute("role")
  if (r) return r
  const t = el.tagName.toLowerCase()
  if (t === "button") return "button"
  if (t === "a") return "link"
  if (t === "input") return (el as HTMLInputElement).type === "range" ? "slider" : "textbox"
  if (/^h[1-6]$/.test(t)) return "heading"
  if (t === "svg") return "graphic"
  return t === "span" || t === "div" || t === "p" ? "text" : t
}

function accessibleName(el: HTMLElement): string {
  const label = el.getAttribute("aria-label")
  if (label) return label.trim()
  const by = el.getAttribute("aria-labelledby")
  if (by) return by.split(" ").map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim()
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    const lbl = el.labels?.[0]?.textContent
    if (lbl) return lbl.trim()
    if ("placeholder" in el && el.placeholder) return el.placeholder
  }
  const text = (el.innerText ?? el.textContent ?? "").replace(/\s+/g, " ").trim()
  if (text) return text
  return el.getAttribute("title")?.trim() ?? ""
}

const hasOwnText = (el: Element) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim().length > 0)

/** The element whose text colour we should test for a hovered node. */
function textHost(el: Element): Element | null {
  if (hasOwnText(el)) return el
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.textContent!.trim() ? 1 : 2) })
  const t = walker.nextNode()
  return t?.parentElement ?? null
}

/** WCAG 2.5.8 spacing exception: a 24px circle on the target's centre touches no other target. */
function hasSpacing(el: HTMLElement) {
  const frame = el.closest("[data-frame-body]")
  if (!frame) return false
  const zoom = el.getBoundingClientRect().width / (el.offsetWidth || 1) || 1
  const r = el.getBoundingClientRect()
  const cx = r.left + r.width / 2
  const cy = r.top + r.height / 2
  const radius = 12 * zoom
  return [...frame.querySelectorAll<HTMLElement>(INTERACTIVE)].every((o) => {
    if (o === el || o.contains(el) || el.contains(o)) return true
    const b = o.getBoundingClientRect()
    if (!b.width || !b.height) return true
    const dx = Math.max(b.left - cx, 0, cx - b.right)
    const dy = Math.max(b.top - cy, 0, cy - b.bottom)
    return Math.hypot(dx, dy) >= radius
  })
}

/** Elements faded out (e.g. a stamp at opacity 0 waiting to appear) aren't visible content. */
const isInvisible = (el: Element) => effectiveOpacity(el) < 0.15 || visuallyHidden(el) || inClosedDetails(el)
/** Content of a closed <details> is not shown (only its summary is), though the browser may still give it a box. */
const inClosedDetails = (el: Element) => {
  const d = el.closest("details:not([open])")
  return !!d && !el.closest("summary")?.parentElement?.isSameNode(d)
}
/**
 * Text kept for screen readers only (the "sr-only" pattern: a 1px box, clipped): no one sees it, so it has no
 * contrast to check. Its own box or an ancestor's within a few levels.
 */
function visuallyHidden(el: Element) {
  for (let n: Element | null = el, i = 0; n && i < 3; n = n.parentElement, i++) {
    const r = n.getBoundingClientRect()
    const cs = getComputedStyle(n)
    if (r.width <= 1 && r.height <= 1 && cs.overflow !== "visible") return true
    if (/rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)/.test(cs.clip) || /inset\(50%\)/.test(cs.clipPath)) return true
  }
  return false
}

/**
 * The project's minimum text size, a product rule (Aspra's PRODUCT.md asks for 12px). WCAG sets no minimum, so a
 * project without product rules gets no font-size warnings (0).
 */
let minText = 12
export const setMinText = (px: number) => void (minText = px)

/* ---------- the report ---------- */

export function inspect(target: Element): Report {
  const interactive = interactiveOf(target)
  const subject = (interactive ?? target) as HTMLElement
  const disabled = isDisabled(subject)
  const checks: Check[] = []
  const report: Report = { tag: subject.tagName.toLowerCase(), role: roleOf(subject), name: "", checks }

  // --- text contrast + font. A focusable container (a scrolling region, a group) is not text: what it holds is checked
  // on its own, so reading its first text node here would report the contrast of something else.
  const container = !!interactive && /^(region|group|list|listbox|tabpanel|dialog|radiogroup|tablist)$/.test(interactive.getAttribute("role") ?? "") && interactive === target
  const host = container ? null : (textHost(target) ?? (interactive ? textHost(interactive) : null))
  if (host) {
    const cs = getComputedStyle(host)
    const size = parseFloat(cs.fontSize)
    const weight = Number(cs.fontWeight) || 400
    const large = size >= 24 || (size >= 18.66 && weight >= 700)
    const { bg, uncertain } = effectiveBackground(host)
    const fgRaw = toRGBA(cs.color)
    const fg: RGBA = [fgRaw[0], fgRaw[1], fgRaw[2], fgRaw[3] * effectiveOpacity(host)]
    const fgOn = over(fg, bg)
    const ratio = contrast(fgOn, bg)
    const aa = large ? 3 : 4.5
    const aaa = large ? 4.5 : 7
    Object.assign(report, { fg: fgOn, bg, ratio })
    checks.push({
      id: "contrast",
      label: "Text contrast",
      value: `${ratio.toFixed(2)}:1`,
      // Over a photo or gradient the number is an estimate: a shortfall is something to look at, not a failure.
      level: disabled ? "info" : ratio >= aa ? "pass" : uncertain ? "warn" : "fail",
      note: disabled
        ? "Disabled control: exempt from contrast (WCAG 1.4.3)"
        : `${ratio >= aa ? "AA ✓" : "AA ✗"} ${ratio >= aaa ? "AAA ✓" : "AAA ✗"} · needs ${aa}:1 for ${large ? "large" : "normal"} text${uncertain ? " · gradient/image behind: verify by eye" : ""}`,
    })
    checks.push({
      id: "font",
      label: "Font",
      value: `${Math.round(size * 10) / 10}px · ${weight}`,
      level: minText && size < minText ? "warn" : "pass",
      note: minText && size < minText ? `Under ${minText}px: the project's minimum text size` : large ? "Counts as large text" : "Normal text",
    })
  } else if (!container) {
    // icon / graphic: non-text contrast against its background
    const g = target.closest("svg") ?? target
    const cs = getComputedStyle(g)
    const { bg, uncertain } = effectiveBackground(g)
    const col = toRGBA(cs.color)
    if (col[3] === 0 && interactive?.matches("input")) {
      checks.push({ id: "nontext", label: "Visual", value: "custom", level: "info", note: "Input is visually hidden; its slots render the value (checked separately)" })
    } else {
    const fgOn = over([col[0], col[1], col[2], col[3] * effectiveOpacity(g)], bg)
    const ratio = contrast(fgOn, bg)
    Object.assign(report, { fg: fgOn, bg, ratio })
    checks.push({
      id: "nontext",
      label: "Graphic contrast",
      value: `${ratio.toFixed(2)}:1`,
      level: disabled ? "info" : ratio >= 3 ? "pass" : interactive && !uncertain ? "fail" : "warn",
      note: disabled ? "Disabled: exempt" : `Icons and control boundaries need 3:1 (WCAG 1.4.11)${interactive ? "" : " · decorative graphics are exempt"}${uncertain ? " · gradient/image behind: verify by eye" : ""}`,
    })
    }
  }

  // --- interactive checks
  if (interactive) {
    const name = accessibleName(interactive)
    report.name = name
    checks.push({
      id: "name",
      label: "Accessible name",
      value: name ? `“${name.length > 28 ? name.slice(0, 28) + "…" : name}”` : "missing",
      level: name ? "pass" : "fail",
      note: name ? "Screen readers announce this (WCAG 4.1.2)" : "Add aria-label or visible text (WCAG 4.1.2)",
    })
    const w = interactive.offsetWidth
    const h = interactive.offsetHeight
    const min = Math.min(w, h)
    // WCAG 2.5.8 exempts a link inside a sentence: its size is set by the text around it
    const inline = interactive.tagName === "A" && !!interactive.parentElement && [...interactive.parentElement.childNodes].some((n) => n !== interactive && n.nodeType === 3 && n.textContent!.trim().length > 1)
    const spaced = min < 24 && (inline || hasSpacing(interactive))
    checks.push({
      id: "target",
      label: "Target size",
      value: `${w}×${h}px`,
      level: min >= 24 || spaced ? "pass" : "fail",
      note:
        min >= 24
          ? `AA ✓ (24px) ${min >= 44 ? "AAA ✓" : "AAA ✗"} (44px) · WCAG 2.5.8`
          : spaced
            ? inline
              ? "Under 24px, but a link inside a sentence is exempt (WCAG 2.5.8 inline exception)"
              : "Under 24px but passes AA via the spacing exception (no other target within a 24px circle)"
            : "AA ✗: under 24px and too close to another target (WCAG 2.5.8)",
    })
    const fill = buttonFill(interactive, disabled)
    if (fill) checks.push(fill)
    const focusable = interactive.tabIndex >= 0 || interactive.matches("input, button, a[href], select, textarea")
    checks.push({
      id: "keyboard",
      label: "Keyboard",
      value: disabled ? "disabled" : focusable ? "focusable" : "not focusable",
      level: disabled ? "info" : focusable ? "pass" : "fail",
      note: disabled ? "Removed from tab order while disabled" : focusable ? "Reachable with Tab (WCAG 2.1.1)" : "Can't be reached with a keyboard (WCAG 2.1.1)",
    })
  } else {
    report.name = (textHost(target)?.textContent ?? "").trim().slice(0, 40)
  }

  return report
}

const BUTTON = 'button, input[type="button"], input[type="submit"], input[type="reset"], [role="button"]'
const painted = (cs: CSSStyleDeclaration) => toRGBA(cs.backgroundColor)[3] > 0.05 || (!!cs.backgroundImage && cs.backgroundImage !== "none")

/**
 * A button with no fill of its own shows whatever is behind it: how it reads (and its contrast) depends on where it
 * is placed, and on the canvas, where the app's page colour is cleared, it looks empty. Something to look at, not a
 * WCAG failure. A button filled by what it holds (a photo, a filled inner box over most of it) counts as filled.
 * Links, tabs, switches and the like are not buttons here.
 */
function buttonFill(el: HTMLElement, disabled = false): Check | null {
  if (!el.matches(BUTTON) || el.matches('[role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="link"]')) return null
  const cs = getComputedStyle(el)
  if (painted(cs)) return { id: "fill", label: "Button fill", value: "filled", level: "pass", note: "Has a background of its own" }
  const r = el.getBoundingClientRect()
  const area = r.width * r.height
  if (area > 0)
    for (const d of el.querySelectorAll<HTMLElement>("*")) {
      const b = d.getBoundingClientRect()
      if (b.width * b.height < area * 0.6) continue
      if (/^(IMG|PICTURE|VIDEO|CANVAS)$/.test(d.tagName) || painted(getComputedStyle(d))) return { id: "fill", label: "Button fill", value: "filled", level: "pass", note: "Filled by what it holds" }
    }
  const border = parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none" ? toRGBA(cs.borderTopColor) : null
  let edge = ""
  if (border && border[3] > 0) {
    const { bg } = effectiveBackground(el)
    edge = ` · its outline is ${contrast(over(border, bg), bg).toFixed(2)}:1 against what is behind it here (3:1 to be seen, WCAG 1.4.11)`
  }
  return {
    id: "fill",
    label: "Button fill",
    value: border && border[3] > 0 ? "outline only" : "none",
    level: disabled ? "info" : "warn",
    note: `No background of its own: it shows whatever is behind it, so how it reads depends on where it is placed${edge}. Give it a fill, or settle it if it is meant to be bare.`,
  }
}

/** Quick scan of a whole frame: counts failing checks. */
export type Finding = { what: string; check: string; value: string; level: Level; /** its rule (src/project/model/rules/a11y.ts) */ rule: string; severity?: "issue" | "warning" | "eye" }
/** A check's rule id. A failed check is an issue; a warning is to check by eye, except text size (measured exactly). */
const ruleOf = (c: Check) => `fettle/${c.id}`
const severityOf = (c: Check) => (c.level === "fail" ? ("issue" as const) : c.id === "font" ? ("warning" as const) : ("eye" as const))
/** `describe` adds fields to each finding from the element it is about (e.g. which component owns it). */
/** Marks a caption the canvas adds around a component (a sample state's title): the checks leave it out. */
const CANVAS_LABEL = "data-canvas-label"

/** skip: check ids left out (the name check, while axe-core owns names). */
export function scan<X extends object = object>(root: Element, describe?: (el: Element, check: Check) => X, skip?: ReadonlySet<string>): { issues: number; warnings: number; checked: number; findings: Array<Finding & Partial<X>> } {
  let issues = 0
  let warnings = 0
  let checked = 0
  const findings: Array<Finding & Partial<X>> = []
  const seen = new Set<Element>()
  const candidates: Element[] = []
  // With a modal dialog open, only the dialog is in front of the user: what is behind it is checked when it is shown.
  const scope = openModal(root) ?? root
  scope.querySelectorAll("*").forEach((el) => {
    // captions the canvas's sample content puts around a component ("Guests", "On dark") are not the component
    if (el.closest(`[inert], [aria-hidden='true'], [${CANVAS_LABEL}]`)) return
    if (hasOwnText(el) || el.matches(INTERACTIVE)) candidates.push(el)
  })
  for (const f of structure(scope)) {
    if (f.check.level === "fail") issues++
    else warnings++
    findings.push({ what: f.what, check: f.check.label, value: f.check.value, level: f.check.level, rule: ruleOf(f.check), severity: severityOf(f.check), ...(describe?.(f.el, f.check) as Partial<X>) })
  }
  for (const el of candidates) {
    const key = interactiveOf(el) ?? el
    if (seen.has(key)) continue
    seen.add(key)
    const rect = (el as HTMLElement).getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0 || getComputedStyle(el).visibility === "hidden" || isInvisible(el)) continue
    // skip content covered by something on top (e.g. cards lower in a stack)
    const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
    if (top && !el.contains(top) && !top.contains(el) && !(interactiveOf(top) && interactiveOf(top) === interactiveOf(el))) continue
    checked++
    const rep = inspect(el)
    for (const c of rep.checks) {
      if (skip?.has(c.id)) continue
      if (c.level === "fail") issues++
      else if (c.level === "warn") warnings++
      if (c.level === "fail" || c.level === "warn") findings.push({ what: `${rep.role}${rep.name ? ` “${rep.name.slice(0, 24)}”` : ""}`, check: c.label, value: c.value, level: c.level, rule: ruleOf(c), severity: severityOf(c), ...(describe?.(el, c) as Partial<X>) })
    }
  }
  return { issues, warnings, checked, findings }
}

/* ---------- keyboard and structure ---------- */

const visible = (el: Element) => {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden" && !isInvisible(el)
}

/** The open modal dialog inside `root`, if any. */
function openModal(root: Element): Element | null {
  return [...root.querySelectorAll("[aria-modal='true'], dialog[open]")].find((d) => visible(d) && !d.closest("[inert], [aria-hidden='true']")) ?? null
}

const tabbable = (el: Element) => (el as HTMLElement).tabIndex >= 0 && !(el as HTMLButtonElement).disabled

/**
 * Checks of how things behave with a keyboard and read to a screen reader, from the DOM's structure:
 * - a radio group or a tab list is one Tab stop (arrow keys move inside it): more than one stop fails
 * - a tab list holds only tabs (list markup inside needs role="presentation")
 * - an open modal dialog has the keyboard focus inside it
 * - a scrolling area can be reached with the keyboard (it is focusable or holds something focusable)
 */
function structure(root: Element): Array<{ el: Element; what: string; check: Check }> {
  const out: Array<{ el: Element; what: string; check: Check }> = []
  const name = (el: Element) => (el.getAttribute("aria-label") ?? (el.textContent ?? "").replace(/\s+/g, " ").trim()).slice(0, 24)
  for (const g of root.querySelectorAll("[role='radiogroup'], [role='tablist']")) {
    if (!visible(g) || g.closest("[inert], [aria-hidden='true']")) continue
    const isTabs = g.getAttribute("role") === "tablist"
    const items = [...g.querySelectorAll(isTabs ? "[role='tab']" : "[role='radio']")].filter(visible)
    const stops = items.filter(tabbable).length
    const kind = isTabs ? "tab list" : "radio group"
    if (items.length > 1 && stops > 1)
      out.push({ el: g, what: `${kind} “${name(g)}”`, check: { id: "roving", label: "Keyboard", value: `${stops} Tab stops`, level: "fail", note: `A ${kind} is one Tab stop; arrow keys move between its ${isTabs ? "tabs" : "options"} (WCAG 2.1.1, ARIA pattern)` } })
    if (isTabs) {
      const stray = [...g.children].filter((c) => !["tab", "presentation", "none"].includes(c.getAttribute("role") ?? "") && !(c instanceof HTMLTemplateElement))
      if (stray.length)
        out.push({ el: g, what: `tab list “${name(g)}”`, check: { id: "aria-children", label: "ARIA structure", value: `<${stray[0].tagName.toLowerCase()}> between the list and its tabs`, level: "fail", note: 'A tablist may only hold tabs: give wrapping list items role="presentation" (WCAG 1.3.1, 4.1.2)' } })
    }
  }
  const modal = root.matches("[aria-modal='true'], dialog[open]") ? root : null
  // in a frame that is not the focused window, what the app last focused stands in for document.activeElement
  const focused = document.hasFocus() ? document.activeElement : ((window as { __canvasFocused?: Element }).__canvasFocused ?? document.activeElement)
  if (modal && !modal.contains(focused))
    out.push({ el: modal, what: `dialog “${name(modal)}”`, check: { id: "dialog-focus", label: "Focus", value: "not in the open dialog", level: "fail", note: "Opening a dialog moves focus into it, and focus stays there until it closes (WCAG 2.4.3)" } })
  for (const el of root.querySelectorAll("*")) {
    const cs = getComputedStyle(el)
    if (!/(auto|scroll)/.test(cs.overflowX + cs.overflowY)) continue
    const h = el as HTMLElement
    const scrolls = (h.scrollWidth > h.clientWidth + 2 && /(auto|scroll)/.test(cs.overflowX)) || (h.scrollHeight > h.clientHeight + 2 && /(auto|scroll)/.test(cs.overflowY))
    if (!scrolls || !visible(el) || el === document.documentElement || el === document.body || el.id === "root") continue
    if (tabbable(el) || [...el.querySelectorAll("a[href], button, input, select, textarea, [tabindex]")].some(tabbable)) continue
    out.push({ el, what: `scrolling area “${name(el)}”`, check: { id: "scroll-focus", label: "Keyboard", value: "scrolls but can't be reached", level: "fail", note: "Make it focusable (tabIndex=0 with a label) or put something focusable inside, so keyboard users can scroll it (WCAG 2.1.1)" } })
  }
  return out
}
