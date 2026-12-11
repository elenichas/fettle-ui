/**
 * Runs inside each preview frame on a project canvas: renders one preview at a real viewport width,
 * applies theme overrides, and reports its height and accessibility scan to the canvas.
 */
import { Component, StrictMode, type ComponentType, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { draftKey, loadProject, type PreviewModule, type Project } from "@/projects/core"
import { loadDraft } from "@/projects/drafts"
import { loadAlternative } from "@/projects/alternatives"
import { hex, inspect, scan, setMinText, toRGBA } from "@/lib/a11y"
import { withAxe } from "./axe"
import { buttonStyles, type LibraryButton } from "./button-style"
import { themeCheck, type ThemeScan } from "./theme-check"
import { manualApi, manualCss, PICKED_PROPS, type ManualEdit } from "@/project/model/manual"
import { createTools, textOnly } from "./measure"
import { parseTranslate } from "./measure-geometry"
import type { FromPreview, LayoutMetrics, ToPreview } from "@/project/model/types"
import { libraryAuthor, ownership, rootOf, rootsOf, setKnown, trail } from "./owners"
import { addedOutOfPlace, layersOf, placeAdded } from "./structure"
import { drive } from "./drive"
import { readControls } from "./controls"
import { autoConfirm, installPlay, installRecord } from "./play"
import { centre } from "./centre"
import { declared, localComponent, overrides } from "./swap"
import { ButtonGroupSpecimen } from "./button-groups"
import { isGroup } from "@/project/fixes/consolidate"
import { variantsOf, type VariantMerge } from "@/project/fixes/merges"
import { applyStyles, loadMerges, mergedParts, MergeStrip, readStyles, Sample, VariantsSpecimen } from "./merges"

// A project whose packages are bundled on their own (server/repo-deps.ts) gets this frame's React through here, so a
// frame always has exactly one React.
import * as SharedReact from "react"
import * as SharedReactDOM from "react-dom"
import * as SharedReactDOMClient from "react-dom/client"
import * as SharedJsx from "react/jsx-runtime"
import * as SharedJsxDev from "react/jsx-dev-runtime"
;(globalThis as { __canvasShared?: Record<string, unknown> }).__canvasShared = { react: SharedReact, "react-dom": SharedReactDOM, "react-dom/client": SharedReactDOMClient, "react/jsx-runtime": SharedJsx, "react/jsx-dev-runtime": SharedJsxDev }

const params = new URLSearchParams(location.search)
/** The frame's own address, before a page project's app moves it to its own root (src/preview/repo-page.tsx). */
const frameUrl = location.href
// only this project's files: a frame has no use for the other projects' scans and manifests (megabytes)
// (an unknown one is undefined, as before: the frame says "Unknown project")
const project = (await loadProject(params.get("p") ?? "")) as Project
const id = params.get("id") ?? ""
const post = (m: FromPreview) => parent !== window && parent.postMessage({ ...m, __preview: true }, location.origin)
// Journeys › Play presses a flow through this frame (src/preview/play.ts)
if (params.has("drive") && parent !== window) autoConfirm()
if (params.has("play") && parent !== window) installPlay()
if (params.has("record") && parent !== window) installRecord()

// Record what the app asked to focus, so the dialog check can tell "focus moved in" from "it never tried".
// A frame the person is not using does not take the focus: an app focusing a field as it starts would pull the
// keyboard away from the canvas (out of the canvas switch, the toolbar, a panel) into whichever frame loaded last.
const focusEl = HTMLElement.prototype.focus
HTMLElement.prototype.focus = function (this: HTMLElement, ...args: Parameters<HTMLElement["focus"]>) {
  ;(window as { __canvasFocused?: Element }).__canvasFocused = this
  if (parent !== window && !document.hasFocus()) return
  return focusEl.apply(this, args)
}

// Each frame gets its own storage, so frames never read each other's saved sessions
// and nothing is written to the canvas's real localStorage.
const mem = new Map<string, string>()
const memory: Storage = {
  get length() {
    return mem.size
  },
  clear: () => mem.clear(),
  getItem: (k) => mem.get(k) ?? null,
  key: (i) => [...mem.keys()][i] ?? null,
  removeItem: (k) => void mem.delete(k),
  setItem: (k, v) => void mem.set(k, String(v)),
}
Object.defineProperty(window, "localStorage", { value: memory, configurable: true })

let applied: string[] = []
let appliedAttrs: Record<string, string> = {}
function setAttrs(attrs: Record<string, string>) {
  const root = document.documentElement
  for (const k of Object.keys(appliedAttrs)) if (!(k in attrs)) root.removeAttribute(k)
  for (const [k, v] of Object.entries(attrs)) root.setAttribute(k, v)
  appliedAttrs = attrs
  ;(window as { __canvasThemeAttrs?: Record<string, string> }).__canvasThemeAttrs = attrs
}
function applyTheme(vars: Record<string, string>, attrs: Record<string, string> = {}) {
  const root = document.documentElement
  for (const k of applied) root.style.removeProperty(`--${k}`)
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(`--${k}`, v)
  applied = Object.keys(vars)
  setAttrs(attrs)
  audit(400)
}

/**
 * The app's appearances (light and dark, set by attributes on <html>): a frame shows one, but is checked in each,
 * because a colour that passes in light can fail in dark. Findings say which appearance they fail in.
 */
const appearances = () => (project?.manifest.themes ?? []).filter((t) => t.attrs && Object.keys(t.attrs).length)
function inEveryAppearance<F extends { what: string; check: string; value: string; level: string }>(run: () => F[]): F[] {
  const all = appearances()
  if (all.length < 2) return run()
  const shown = appliedAttrs
  // no transitions while switching, so computed colours are the appearance's own at once
  const still = document.createElement("style")
  still.textContent = "*,*::before,*::after{transition:none !important}"
  document.head.append(still)
  const seen = new Map<string, { f: F; in: string[] }>()
  for (const t of all) {
    for (const [k, v] of Object.entries(t.attrs!)) document.documentElement.setAttribute(k, v)
    for (const f of run()) {
      const k = `${f.check}|${f.what}`
      const e = seen.get(k) ?? { f, in: [] }
      if (!e.in.includes(t.name)) e.in.push(t.name)
      seen.set(k, e)
    }
  }
  for (const [k, v] of Object.entries(shown)) document.documentElement.setAttribute(k, v)
  still.remove()
  return [...seen.values()].map((e) => (e.in.length === all.length ? e.f : { ...e.f, value: `${e.f.value} · in ${e.in.join(" and ")}` }))
}

/**
 * A component of a scoped theme (a developer panel's own palette on .developer-panel) must get that theme's
 * variables where it is on the page, or every var() it uses is the app's. Read on the element itself, so a fix that
 * widens the theme's scope (".developer-panel, .developer-peek") counts.
 */
function themeScope(name: string, roots: Element[]): Array<{ what: string; check: string; value: string; level: string; rule: string }> {
  type T = { id: string; name: string; scope: string; appearances: Array<{ tokens: Array<{ name: string; value: string }> }> }
  const scan = project?.scan as unknown as { themes?: T[]; components: Array<{ name: string; theme?: string }> }
  const c = scan?.components.find((x) => x.name === name)
  const t = scan?.themes?.find((x) => x.id === c?.theme)
  const main = scan?.themes?.[0]
  if (!c || !t || !main || t === main) return []
  // the variables whose value is this theme's own (differs from the app's)
  const mine = t.appearances[0].tokens.filter((x) => !main.appearances.some((a) => a.tokens.some((y) => y.name === x.name && y.value === x.value))).slice(0, 6)
  const norm = (v: string) => v.trim().toLowerCase()
  const outside = roots.filter((el) => mine.filter((x) => norm(getComputedStyle(el).getPropertyValue(`--${x.name}`)) !== norm(x.value)).length > mine.length / 2)
  return outside.length
    ? [{ what: name, check: "Theme", value: `outside ${t.scope}, so the ${t.name} theme's variables do not reach it: any var() it uses is the app's`, level: "warn", rule: "fettle/theme-scope" }]
    : []
}

/** One of the theme's button styles (src/preview/button-style.ts), with who owns each button. */
function themeButtons(roots: Element[]) {
  const buttons = (project?.scan as unknown as { libraryButtons?: LibraryButton[] })?.libraryButtons ?? []
  return buttonStyles(roots, buttons).map(({ el, ...f }) => ({ ...f, ...ownership(el, { label: f.check }) }))
}

/** The render check against the theme (src/preview/theme-check.ts), in each of the theme's appearances. */
function themeValues(roots: Element[]) {
  const theme = (project?.scan as unknown as { theme?: ThemeScan })?.theme
  const shown = appliedAttrs
  const set = (attrs: Record<string, string>) => {
    for (const [k, v] of Object.entries(attrs)) document.documentElement.setAttribute(k, v)
  }
  return themeCheck(roots, theme, {
    grid: project?.config.autofix?.grid,
    tailwind: (project?.config.autofix as { styling?: string } | undefined)?.styling === "tailwind",
    appearances: appearances().map((t) => ({ name: t.name, attrs: t.attrs! })),
    apply: set,
    restore: () => set(shown),
  }).map(({ el, ...f }) => ({ ...f, ...ownership(el, { label: f.check }) }))
}

/**
 * Responsive check: at this frame's width, does anything scroll sideways or stick out past the screen?
 * (Things inside their own scrolling area, like a carousel, are fine.)
 */
function fitsTheScreen() {
  const vw = document.documentElement.clientWidth
  const out: Array<{ what: string; check: string; value: string; level: "fail"; rule: string }> = []
  const scrolls = (el: Element | null) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) if (/(auto|scroll|hidden)/.test(getComputedStyle(n).overflowX)) return true
    return false
  }
  const seen = new Set<Element>()
  for (const el of document.body.querySelectorAll("*")) {
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.right <= vw + 1 || scrolls(el.parentElement)) continue
    if ([...seen].some((s) => s.contains(el))) continue
    seen.add(el)
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 24)
    out.push({ check: "Fits the screen", value: `${Math.round(r.right - vw)}px too wide`, what: `${el.tagName.toLowerCase()}${text ? ` “${text}”` : ""}`, level: "fail", rule: "fettle/reflow" })
    if (out.length >= 3) break
  }
  return out
}

/**
 * Layout measurements at this frame's width, for comparing widths on the canvas: how wide the content is
* (the span of all visible text), how big the type is, how long lines get, and stretched images.
 */
function measureLayout(): LayoutMetrics {
  const vw = document.documentElement.clientWidth
  let left = Infinity
  let right = -Infinity
  const fonts: number[] = []
  let maxLine = 0
  let maxLineText = ""
  for (const el of document.body.querySelectorAll("*")) {
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent!.trim()).map((n) => n.textContent!.trim()).join(" ")
    if (!own) continue
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    if (r.width < 2 || r.height < 2 || cs.visibility === "hidden" || Number(cs.opacity) === 0) continue
    // only text you can see: on screen, and not covered by something on top of it (a full-screen layer, a sheet)
    if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= vw) continue
    const hit = document.elementFromPoint(Math.min(vw - 1, Math.max(0, r.left + Math.min(r.width, 40) / 2)), Math.min(innerHeight - 1, r.top + r.height / 2))
    if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) continue
    // where the text actually is, not the element's box: a full-width paragraph with a short line is short
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent!.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(n)
      const t = range.getBoundingClientRect()
      if (t.width < 1) continue
      left = Math.min(left, Math.max(0, t.left))
      right = Math.max(right, Math.min(t.right, vw))
    }
    const size = parseFloat(cs.fontSize)
    fonts.push(size)
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim()
    const lh = parseFloat(cs.lineHeight) || size * 1.4
    const lines = Math.max(1, Math.round(r.height / lh))
    if (text.length > 60) {
      const perLine = Math.round(text.length / lines)
      if (perLine > maxLine) (maxLine = perLine), (maxLineText = text.slice(0, 32))
    }
  }
  const stretched = [...document.images]
    .filter((img) => img.naturalWidth > 0 && img.getBoundingClientRect().width > img.naturalWidth * 1.3)
    .map((img) => ({ alt: img.alt || img.src.split("/").pop() || "image", ratio: Math.round((img.getBoundingClientRect().width / img.naturalWidth) * 10) / 10 }))
  fonts.sort((a, b) => a - b)
  return {
    vw,
    content: Number.isFinite(left) ? { left: Math.round(left), width: Math.round(right - left) } : { left: 0, width: 0 },
    heading: fonts.length ? fonts[fonts.length - 1] : 0,
    body: fonts.length ? fonts[Math.floor(fonts.length / 2)] : 0,
    maxLine,
    maxLineText,
    stretched,
  }
}

const focusName = params.get("focus")
let auditTimer: ReturnType<typeof setTimeout> | undefined
/** When the first change since the last scan happened (0: none pending). */
let pendingSince = 0
/**
 * True while the page is still settling: images loading (the contrast over a photo depends on it) or animations
 * running (a target measured mid-animation looks too small). Scans wait for it, up to a few seconds.
 */
function settling() {
  const images = [...document.images].some((img) => !img.complete && img.loading !== "lazy")
  const animating = document.getAnimations().some((a) => a.playState === "running" && Number(a.effect?.getComputedTiming().endTime ?? 0) < 10_000)
  return images || animating
}
/** When the app was first rendered: checks before that measure an empty page, and would read as "no failures". */
let startedAt = 0
/** Each check's number: one that waited on axe-core while a newer one started does not report. */
let auditRun = 0
function audit(delay: number, waited = 0) {
  clearTimeout(auditTimer)
  const run = ++auditRun
  auditTimer = setTimeout(async () => {
    if (broken || !startedAt) return
    if (settling() && waited < 4000) return audit(250, waited + 250 + delay)
    pendingSince = 0
    // A component shown in place is checked on its own: the rest of the screen belongs to other entries.
    const roots = focusName ? rootsOf(focusName) : []
    if (focusName && !roots.length) return
    // only a frame that stands for a screen (a screen, or a component shown at the app's widths) has a screen to
    // fit; a specimen frame's width is just room for the sample states the canvas lays out side by side
    const screen = !focusName && new URLSearchParams(location.search).get("fixed") === "1"
    const checked = roots.length ? roots : [document.body]
    // Fettle's checks in every appearance, then axe-core's once (src/preview/axe.ts)
    const ours = await withAxe(checked, screen, (skip) => inEveryAppearance(() => checked.flatMap((el) => scan(el, (x, c) => ({ ...ownership(x, c), target: selectorOf(x) }), skip).findings)), (el) => ownership(el, { label: "" }))
    // a newer check started while this one waited on axe: it reports instead
    if (run !== auditRun) return
    const findings = [...ours, ...themeButtons(checked), ...themeValues(checked), ...(focusName ? themeScope(focusName, roots) : [])]
    const layout = screen ? fitsTheScreen() : []
    const count = (l: string) => findings.filter((f) => f.level === l).length
    const blank = nothingVisible(roots.length ? roots : [document.getElementById("root") ?? document.body])
    post({ type: "painted", blank })
    // nothing on screen yet (data still loading): no result, rather than a pass for a page that is not there. A
    // component that really renders nothing gets its result once it has had time to appear.
    if (blank && !findings.length && Date.now() - startedAt < 5000) return
    post({ type: "a11y", issues: count("fail") + layout.length, warnings: count("warn"), findings: [...findings, ...layout] })
    // the inspector reads the selected element again with every check, so its contrast and the checks agree
    if (tools.selected) reportPicked()
    post({ type: "layout", metrics: measureLayout() })
  }, delay)
}

/** Whether nothing in these elements can be seen: a frame that rendered fine but shows nothing looks broken otherwise. */
function nothingVisible(roots: Element[]) {
  const seen = (el: Element) => {
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return false
    const cs = getComputedStyle(el)
    if (cs.visibility === "hidden" || cs.opacity === "0") return false
    if (/^(IMG|svg|CANVAS|VIDEO|INPUT|BUTTON|SELECT|TEXTAREA|IFRAME|PICTURE)$/.test(el.tagName)) return true
    if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())) return true
    if (cs.backgroundImage !== "none") return true
    if (!/^(rgba\(0, 0, 0, 0\)|transparent)$/.test(cs.backgroundColor) && el !== document.body && el.id !== "root") return true
    return parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none" && !/rgba\(0, 0, 0, 0\)/.test(cs.borderTopColor)
  }
  let n = 0
  for (const root of roots) for (const el of [root, ...root.querySelectorAll("*")]) {
    if (seen(el)) return false
    if (++n > 4000) return false
  }
  return true
}

/** A preview that cannot render is a failed check, not an empty pass: the fix (or the specimen) is broken. */
let broken = false
function renderFailed(message: string) {
  // The dev server was still preparing packages (it reloads when it finds a new one): a loading hiccup, not the
  // component. Load the frame again once before calling it broken.
  if (/Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Outdated Optimize Dep/i.test(message) && !params.has("retried")) {
    const u = new URL(frameUrl)
    u.searchParams.set("retried", "1")
    return void setTimeout(() => location.replace(u), 1500)
  }
  broken = true
  post({ type: "error", message })
  post({ type: "a11y", issues: 1, warnings: 0, findings: [{ what: "this preview", check: "Renders", value: message.slice(0, 120), level: "fail", rule: "fettle/renders" }] })
}

/**
 * The frame stays the preview. A press that would load another page into it (a link the app's router no longer
 * handles here, a form sent to the app's own server) would show a page that is not the app (on this dev server,
 * motioncn's own), and checks would pass it. It is stopped and said instead. A router's own history changes stay.
 */
type NavigateEvent = Event & { destination: { url: string; sameDocument: boolean }; hashChange: boolean; downloadRequest: string | null; navigationType: string }
;(window as { navigation?: EventTarget }).navigation?.addEventListener("navigate", (e) => {
  const n = e as NavigateEvent
  const to = new URL(n.destination.url)
  if (n.destination.sameDocument || n.hashChange || n.downloadRequest !== null || n.navigationType === "reload") return
  // the preview loading itself again (a retry after a loading hiccup, a reconnect)
  if (to.origin === location.origin && to.pathname === location.pathname) return
  if (!n.cancelable) return
  n.preventDefault()
  renderFailed(`The app left the preview: it went to ${to.origin === location.origin ? to.pathname + to.search : to.href}, a page outside it (often a link its router does not handle in this preview). What it would have shown is not the app.`)
})

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error) {
    renderFailed(error.message)
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div style={{ padding: 16, font: "13px ui-monospace, monospace", color: "#b42318", background: "#fef3f2", minHeight: "100%" }}>
        <strong>This preview didn't render</strong>
        <p style={{ margin: "4px 0 0", font: "13px system-ui, sans-serif", color: "#7a271a" }}>
          {this.state.error.name === "UnloadableError"
            ? "The file this component comes from could not be loaded, so nothing from it renders. The project's other components are not affected."
            : "The component threw an error with this preview's props."}{" "}
          Its checks list it as "doesn't render".
        </p>
        <details style={{ marginTop: 8 }}>
          <summary style={{ cursor: "pointer", font: "13px system-ui, sans-serif" }}>Show the error</summary>
          <pre style={{ whiteSpace: "pre-wrap", marginTop: 6 }}>{this.state.error.message}</pre>
        </details>
      </div>
    )
  }
}

/* ─── the Editor's edits, and the Measure and Edit tools ─── */

/** The frame is the fix: it takes your edits. Loaded as one (draft=1, its draft's code swapped in), or switched to one
 * when you start editing a component that has no fix yet (the "tool" message): the same frame, not loaded again. */
let isFix = params.get("draft") === "1"
/** The draft this frame is fixing. A component shown in place names its own: the frame's id is the screen's. */
const fixKey = params.get("key") ?? draftKey(id)
/** Draft fixes swapped into the app in this frame: the one being fixed, and those approved on the canvas. */
const fixKeys = [...new Set([...(params.get("fixes") ?? "").split(",").filter(Boolean), ...(isFix ? [fixKey] : [])])]
const manualStyle = document.createElement("style")
const inspectStyle = document.createElement("style")
inspectStyle.textContent =
  "[data-canvas-focus]{outline:3px solid #0d99ff !important;outline-offset:3px;border-radius:4px}" +
  "[data-canvas-mark]{outline:3px solid #e11d48 !important;outline-offset:2px;box-shadow:0 0 0 6px rgba(225,29,72,.18) !important}" +
  "[data-canvas-locate]{outline:2px solid #0d99ff !important;outline-offset:2px;cursor:pointer !important}" +
  "#canvas-locate-tag{position:fixed;z-index:2147483647;pointer-events:none;background:#0d99ff;color:#fff;font:600 11px/1 ui-sans-serif,system-ui,sans-serif;padding:4px 6px;border-radius:4px;white-space:nowrap}"
document.head.append(manualStyle, inspectStyle)

/**
 * Text edits change the words in place. The original words are kept, so removing the edit puts them back; and when
 * the app renders the element again (it owns that text), the edit is put back on top.
 */
let edits: ManualEdit[] = []
const originalText = new Map<string, string>()
let writingText = false
function applyText() {
  writingText = true
  const wanted = new Map(edits.filter((e) => e.text !== undefined).map((e) => [e.selector, e.text!]))
  for (const [selector, before] of originalText) {
    if (wanted.has(selector)) continue
    const el = document.querySelector(selector)
    if (el && textOnly(el) && el.textContent !== before) el.textContent = before
    originalText.delete(selector)
  }
  for (const [selector, text] of wanted) {
    const el = document.querySelector(selector)
    if (!el || (el as HTMLElement).isContentEditable || (!textOnly(el) && el.childElementCount)) continue
    if (!originalText.has(selector)) originalText.set(selector, el.textContent ?? "")
    if (el.textContent === text) continue
    // the text node React made stays (it updates it later), only its words change
    const nodes = [...el.childNodes].filter((n) => n.nodeType === 3)
    if (nodes.length) {
      nodes[0].textContent = text
      for (const n of nodes.slice(1)) n.textContent = ""
    } else el.textContent = text
  }
  writingText = false
}
new MutationObserver(() => !writingText && edits.some((e) => e.text !== undefined) && applyText()).observe(document.documentElement, { subtree: true, characterData: true, childList: true })
// the app drawing again can take an added element out, or put its own elements before it: placed again
let replacing = 0
new MutationObserver(() => {
  if (!edits.some((e) => e.add) || replacing) return
  replacing = requestAnimationFrame(() => {
    replacing = 0
    if (addedOutOfPlace(edits)) (placeAdded(edits), applyText())
  })
}).observe(document.documentElement, { subtree: true, childList: true })

function applyManual(next: ManualEdit[]) {
  edits = next
  // what was added in the edit layer first: its styles and words are set on it like on any element
  placeAdded(edits)
  manualStyle.textContent = manualCss(edits)
  applyText()
  reportLayers()
  audit(400)
  tools.refresh()
  requestAnimationFrame(reportPicked)
  // the component's own transitions (a colour fading in) end later: report what it settles on
  clearTimeout(pickedTimer)
  pickedTimer = setTimeout(reportPicked, 450)
}
let pickedTimer: ReturnType<typeof setTimeout> | undefined
if (isFix && project) manualApi.get(project.manifest.id, fixKey).then(applyManual)

/** A selector from the preview root, by position: stable while the component's structure stays the same. */
function selectorOf(el: Element): string {
  const parts: string[] = []
  for (let n: Element | null = el; n && n.id !== "root"; n = n.parentElement) {
    const i = n.parentElement ? [...n.parentElement.children].indexOf(n) + 1 : 1
    parts.unshift(`${n.tagName.toLowerCase()}:nth-child(${i})`)
  }
  return ["#root", ...parts].join(" > ")
}
function labelOf(el: Element) {
  const text = (el.textContent ?? "").replace(/\s+/g, " ").trim()
  return `<${el.tagName.toLowerCase()}>${text ? ` “${text.length > 36 ? text.slice(0, 35) + "…" : text}”` : ""}`
}

/** Opening Edit selects the component itself (its outermost element), so the panel has something to show at once. */
async function selectRoot(name?: string) {
  // a screen is named by its route ("Home", "/details"), not by a component: there is nothing to wait for
  const components = (project?.scan as { components?: Array<{ name: string }> } | undefined)?.components
  const waitFor = focusName || (name && (!components || components.some((c) => c.name === name)))
  for (let i = 0; i < 25 && tools.tool !== "off" && !tools.selected; i++) {
    const own = (focusName ? rootsOf(focusName)[0] : undefined) ?? (name ? rootsOf(name)[0] : undefined)
    // the specimen's outermost element, once the component has had a moment to appear under its own name
    const el = own ?? (i >= 10 || !waitFor ? document.getElementById("root")?.firstElementChild : undefined)
    if (el && el.getBoundingClientRect().width > 0) return tools.select(el)
    await new Promise((r) => setTimeout(r, 200))
  }
}

/** A layer's name, as a design tool shows it: the component it is the outside of, else its tag. */
function layerName(el: Element) {
  const own = trail(el)[0]?.name
  const parent = el.parentElement && el.parentElement.id !== "root" ? trail(el.parentElement)[0]?.name : undefined
  return own && own !== parent ? own : el.tagName.toLowerCase()
}

/**
 * A name to find an element by in a list of findings: its layer name, and for a plain element (a div) what it says
 * or is labelled, and the component it is in: `div “Step 1 of 4” in FlowHeader`.
 */
function findingName(el: Element) {
  const name = layerName(el)
  if (name !== el.tagName.toLowerCase()) return name
  const text = (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim()
  const said = text ? ` “${text.length > 24 ? text.slice(0, 23) + "…" : text}”` : ""
  const owner = trail(el)[0]?.name
  return `${name}${said}${owner ? ` in ${owner}` : ""}`
}

/** The elements holding one, outermost first, up to six: to select one of them. */
function pathOf(el: Element) {
  const out: Array<{ selector: string; name: string }> = []
  for (let n = el.parentElement; n && n.id !== "root" && n !== document.body && out.length < 6; n = n.parentElement) out.unshift({ selector: selectorOf(n), name: layerName(n) })
  return out
}

function reportPicked() {
  const picked = tools.selected
  if (!picked || !picked.isConnected) return
  const cs = getComputedStyle(picked)
  const report = inspect(picked)
  const own = edits.find((e) => e.selector === selectorOf(picked))
  post({
    type: "picked",
    selector: selectorOf(picked),
    label: own?.label ?? labelOf(picked),
    tag: picked.tagName.toLowerCase(),
    computed: Object.fromEntries(PICKED_PROPS.map((p) => [p, cs.getPropertyValue(p)])),
    text: textOnly(picked) ? (picked.textContent ?? "") : undefined,
    name: layerName(picked),
    also: tools.also.map((el) => ({ selector: selectorOf(el), label: edits.find((e) => e.selector === selectorOf(el))?.label ?? labelOf(el), tag: el.tagName.toLowerCase() })),
    path: pathOf(picked),
    contrast:
      report.ratio && report.fg && report.bg
        ? { ratio: report.ratio, fg: hex(report.fg), bg: hex(report.bg), large: parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && Number(cs.fontWeight) >= 700) }
        : undefined,
  })
}

/* ─── the layers: what the component open in the panel draws, for the Layers list and the agent ─── */

let watchingLayers = false
/** The component the Editor works on (the canvas says, with the tool). */
let editRoot: string | undefined
let layersTimer: ReturnType<typeof setTimeout> | undefined
let lastLayers = ""
function componentRoots(): Element[] {
  const named = focusName ? rootsOf(focusName) : editRoot ? rootsOf(editRoot) : []
  if (named.length) return named
  return [...(document.getElementById("root")?.children ?? [])].filter((el) => el.getBoundingClientRect().width > 0)
}
/** The layers, to the Editor: a moment after the page changes (it settles), or at once when it starts watching. */
function reportLayers(now = false) {
  if (!watchingLayers) return
  clearTimeout(layersTimer)
  layersTimer = setTimeout(() => {
    const layers = layersOf(componentRoots(), {
      selectorOf,
      nameOf: layerName,
      authorOf: (el) => trail(el)[0]?.name,
      instanceOf: (el) => {
        const lib = rootOf(el) === el ? libraryAuthor(el) : null
        if (!lib) return undefined
        const str = (v: unknown) => (typeof v === "string" ? v : undefined)
        // the variant it draws, read from its classes against the library's (React's record of the props can be the
        // one before a redraw); its props when the classes do not tell
        const scanned = (project?.scan as { libraryButtons?: Array<{ name: string; props?: Record<string, Record<string, { cls?: string }>> }> } | undefined)?.libraryButtons?.find((b) => b.name === lib.name)
        const has = new Set(el.classList)
        const best = (o?: Record<string, { cls?: string }>) => {
          const scored = Object.entries(o ?? {}).map(([k, v]) => [k, (v.cls ?? "").split(/\s+/).filter((c) => c && has.has(c)).length] as const).sort((a, b) => b[1] - a[1])
          return scored[0] && scored[0][1] > 0 && (scored[1]?.[1] ?? 0) < scored[0][1] ? scored[0][0] : undefined
        }
        return { name: lib.name, variant: best(scanned?.props?.variant) ?? str(lib.props.variant), size: best(scanned?.props?.size) ?? str(lib.props.size) }
      },
      textOnly,
    })
    const json = JSON.stringify(layers)
    if (json === lastLayers) return
    lastLayers = json
    post({ type: "layers", layers, draft: isFix })
  }, now ? 0 : 300)
}
new MutationObserver(() => watchingLayers && reportLayers()).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"], characterData: true })

/* ─── keys the Editor acts on, pressed while the pointer is in the edit layer (as in a design tool) ─── */

const EDIT_KEYS = new Set(["Delete", "Backspace", "Escape", "Enter", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "[", "]", "d", "z", "D", "Z"])
document.addEventListener(
  "keydown",
  (e) => {
    // ⌘Z / ⇧⌘Z anywhere in a frame of the component that is open (not while typing in the app's own fields): the
    // panel undoes and redoes, as its header does
    const t = e.target as HTMLElement
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || t.isContentEditable
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !typing && watchingLayers && !(isFix && tools.tool === "edit" && !tools.busy)) {
      e.preventDefault()
      return post({ type: "edit-key", key: e.key, shift: e.shiftKey, meta: true, alt: e.altKey })
    }
    if (!isFix || tools.tool !== "edit" || tools.busy || !EDIT_KEYS.has(e.key)) return
    const meta = e.metaKey || e.ctrlKey
    // a letter only with ⌘ (duplicate, undo): typing in the app is not an editor command
    if (/^[a-z]$/i.test(e.key) && !meta) return
    if ((e.key === "[" || e.key === "]") && !meta) return
    e.preventDefault()
    post({ type: "edit-key", key: e.key, shift: e.shiftKey, meta, alt: e.altKey })
  },
  true,
)

const tools = createTools({
  roots: () => (focusName ? rootsOf(focusName) : [document.getElementById("root") ?? document.body]),
  get canEdit() {
    return isFix
  },
  selectorOf,
  // (and once more when its own transitions have settled: a colour that fades in is read as it ends)
  onSelect: () => (reportPicked(), clearTimeout(pickedTimer), (pickedTimer = setTimeout(reportPicked, 450))),
  onEdit: (el, styles) => post({ type: "edit", selector: selectorOf(el), label: labelOf(el), styles }),
  onReorder: (el, index) => el.parentElement && post({ type: "reorder", selector: selectorOf(el), parent: selectorOf(el.parentElement), index }),
  onText: (el, text, before) => post({ type: "edit", selector: selectorOf(el), label: `<${el.tagName.toLowerCase()}> “${before.trim().slice(0, 36)}”`, text }),
  nameOf: layerName,
  findingNameOf: findingName,
  // Wonky Watch: what is off, and what is selected (with the layers holding it, to go up to)
  onProblems: (problems, scope) => post({ type: "spacing", problems, scope: scope ? { selector: selectorOf(scope), name: layerName(scope), path: pathOf(scope) } : null }),
  // moved by hand: a translate that is one of your edits (the app's own transforms are its business)
  movedBy: (el) => {
    const t = edits.find((x) => x.selector === selectorOf(el))?.styles.translate
    return t ? parseTranslate(t) : null
  },
})

// the canvas draws a line from a Wonky Watch option to the spot it means (src/project/panel/spacing-panel.tsx)
;(window as unknown as { __wonkySpot?: typeof tools.spot }).__wonkySpot = (id, option) => tools.spot(id, option)
;(window as unknown as { __wonkyChanges?: typeof tools.changes }).__wonkyChanges = (id) => tools.changes(id)

/* ─── locate: in a flow screen, pointing at something shows which component it is ─── */

let locating = false
let located: Element | null = null
const tag = document.createElement("div")
tag.id = "canvas-locate-tag"
function showLocated(el: Element | null) {
  located?.removeAttribute("data-canvas-locate")
  located = el
  if (!el) return void tag.remove()
  const chain = trail(el)
  const root = rootOf(el)
  located = root
  root.setAttribute("data-canvas-locate", "")
  const r = root.getBoundingClientRect()
  tag.textContent = chain[0] ? (chain[0].library ? chain[0].name : `${chain[0].name} · own markup`) : "Not a repo component"
  tag.style.left = `${Math.max(2, Math.min(r.left, innerWidth - 160))}px`
  tag.style.top = `${r.top > 24 ? r.top - 22 : r.bottom + 4}px`
  document.body.append(tag)
}
document.addEventListener("mouseover", (e) => locating && showLocated(e.target as Element))
document.addEventListener("mouseleave", () => locating && showLocated(null))
for (const type of ["click", "dblclick"] as const)
  document.addEventListener(
    type,
    (e) => {
      if (!locating) return
      e.preventDefault()
      e.stopPropagation()
      const el = e.target as Element
      post({ type: "located", chain: trail(el), label: labelOf(el), open: type === "dblclick" })
    },
    true,
  )
// In locate mode the app is a picture of itself: nothing in it reacts to the pointer.
for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "submit"] as const)
  document.addEventListener(type, (e) => locating && (e.stopPropagation(), type === "submit" && e.preventDefault()), true)

window.addEventListener("message", (e: MessageEvent<ToPreview>) => {
  if (e.origin !== location.origin || e.source !== parent) return
  if (e.data?.type === "theme") applyTheme(e.data.vars, e.data.attrs)
  else if (e.data?.type === "manual" && isFix) applyManual(e.data.edits)
  else if (e.data?.type === "tool") {
    if (e.data.fix !== undefined && e.data.fix !== isFix && project) {
      isFix = e.data.fix
      // its edits so far (none, for a component with no fix yet), and its layers again, now as the fix's
      if (isFix) manualApi.get(project.manifest.id, fixKey).then(applyManual)
      else applyManual([])
      lastLayers = ""
      if (watchingLayers) reportLayers(true)
    }
    editRoot = e.data.root
    if (e.data.spacing !== undefined) tools.setSpacing(e.data.spacing)
    tools.set(e.data.tool, e.data.zoom)
    // Edit and Wonky Watch start with the component itself selected
    if (e.data.tool !== "off" && !tools.selected) void selectRoot(e.data.root)
    // what was selected with Wonky Watch stays selected in Edit (and back): the panel is told again
    else if (e.data.tool !== "off") reportPicked()
  }
  else if (e.data?.type === "spacing-fix") tools.fix(e.data.id, e.data.value)
  else if (e.data?.type === "mark") {
    // a finding pointed at in the Editor: its element, marked
    for (const n of document.querySelectorAll("[data-canvas-mark]")) n.removeAttribute("data-canvas-mark")
    let el: Element | null = null
    try {
      el = e.data.selector ? document.querySelector(e.data.selector) : null
    } catch {
      el = null
    }
    el?.setAttribute("data-canvas-mark", "")
  }
  else if (e.data?.type === "layers-watch") {
    watchingLayers = e.data.on
    lastLayers = ""
    reportLayers(true)
  }
  else if (e.data?.type === "locate") {
    locating = e.data.on
    if (!locating) showLocated(null)
  }
  else if (e.data?.type === "styles-request") post({ type: "styles", elements: readStyles(e.data.props) })
  else if (e.data?.type === "style-overrides") applyStyles(e.data.rules)
  else if (e.data?.type === "pick") {
    // the panel picked an element by selector (e.g. from the list of edited elements)
    let el: Element | null = null
    try {
      el = document.querySelector(e.data.selector)
    } catch {
      // not a selector this document can read
    }
    if (el) tools.select(el, e.data.add)
  }
})

/**
 * What to render:
 * - "auto~<file>~<export>": any component in the repo, with no props (new code the manifest does not cover)
 * - draft=1: the entry's specimen with the draft's fixed parts swapped in, or the draft's own preview
 * - otherwise the entry's specimen as the repo has it today
 */
async function content(mod: PreviewModule): Promise<ReactNode> {
  // an alternative journey (Studies): a prototype made of the app's own components, in the app's theme
  const alt = params.get("alt")
  if (alt) {
    // one that cannot open says so (Studies shows it did not open, never that it did)
    const fail = (message: string) => (renderFailed(message), <p style={{ padding: 16 }}>{message}</p>)
    if (!/^[\w-]+\/[\w-]+$/.test(alt)) return fail(`Not an alternative: ${alt}`)
    const m = await loadAlternative(project.manifest.id, alt)
    const Alt = m?.default
    if (!Alt) return fail(`No alternative named “${alt}”, or it has no default export.`)
    return (
      <mod.Parts.Provider value={mod.parts}>
        <Alt />
      </mod.Parts.Provider>
    )
  }
  // merges made on the canvas: the components as they make them (only when the canvas asks: not the Original in Compare)
  const merges = params.has("merges") ? await loadMerges(project.manifest.id) : {}
  const node = await specimen(mod, merges)
  const merged = mergedParts(mod.parts, merges)
  if (!Object.keys(merged).length) return node
  // above a merged component's own specimen: what was merged into what (played once when it is new)
  const name = params.get("mergeview")
  const strip = name && merged[name] ? await mergeStrip(name, mod.parts[name] as ComponentType<Record<string, unknown>>, merged[name], Object.values(merges).filter((m): m is VariantMerge => m.kind === "variant" && m.component === name)) : null
  return (
    <mod.Parts.Provider value={{ ...mod.parts, ...merged }}>
      {strip}
      {node}
    </mod.Parts.Provider>
  )
}

async function mergeStrip(name: string, Orig: ComponentType<Record<string, unknown>>, Merged: ComponentType<Record<string, unknown>>, list: VariantMerge[]) {
  const uses: Record<string, number> = {}
  for (const prop of new Set(list.map((m) => m.prop))) {
    const r = await fetch(`/__canvas/variant-uses?project=${encodeURIComponent(project.manifest.id)}&component=${encodeURIComponent(name)}&prop=${encodeURIComponent(prop)}`).catch(() => null)
    const c = r?.ok ? ((await r.json()) as { counts: Record<string, number> }) : null
    for (const m of list) if (m.prop === prop && c) uses[m.from] = c.counts[m.from] ?? 0
  }
  return <MergeStrip merges={list} Orig={Orig} Merged={Merged} uses={uses} />
}

async function specimen(mod: PreviewModule, merges: Awaited<ReturnType<typeof loadMerges>>): Promise<ReactNode> {
  // the Variants tab: every value of one prop as a tile (variants~<component>~<prop>)
  if (id.startsWith("variants~")) {
    const [, name, prop] = id.split("~")
    const info = variantsOf(project, name).find((v) => v.prop === prop)
    const Orig = mod.parts[name] as ComponentType<Record<string, unknown>> | undefined
    if (!info || !Orig) return <p style={{ padding: 16 }}>{name} has no variants the canvas knows.</p>
    void merges
    return <VariantsSpecimen component={name} prop={prop} values={info.values.map((v) => v.value)} Orig={Orig} post={(m) => post(m)} />
  }
  const auto = id.startsWith("auto~") ? id.split("~") : null
  // A fix frame with no draft code (manual edits only) shows the original; the edits are layered on as CSS.
  // In a driven frame (a flow screen, a component in place) the app itself is shown: the fix is swapped into it.
  const draft = isFix && !params.has("drive") ? await loadDraft(project.manifest.id, fixKey) : undefined
  if (draft) {
    const Own = draft.default
    // A draft of a new component with no preview of its own: render its fixed export with no props.
    const Fixed = auto ? (draft.parts?.[auto[2]] as ComponentType | undefined) : undefined
    return (
      // the merges apply to the fixed parts as well (a fixed Button whose "dark" was merged away still has no "dark")
      <mod.Parts.Provider value={{ ...mod.parts, ...draft.parts, ...mergedParts({ ...mod.parts, ...draft.parts }, merges) }}>
        {Own ? <Own /> : Fixed ? <mod.AutoFrame><Fixed /></mod.AutoFrame> : mod.previews[id]?.()}
      </mod.Parts.Provider>
    )
  }
  if (auto) {
    const [, file, name] = auto
    const load = Object.entries(mod.modules).find(([k]) => k.endsWith("/" + file))?.[1]
    if (!load) return <p style={{ padding: 16 }}>Cannot load {file}.</p>
    // an export, or a component local to its file (registered as the file loads)
    const C = ((await load())[name] ?? localComponent(file, name)) as ComponentType<Record<string, unknown>> | undefined
    if (!C) return <p style={{ padding: 16 }}>{file} has no component named {name}.</p>
    // sample props (merging duplicates): the same for both, so they are compared like for like
    const sample = params.get("props")
    if (sample) return <Sample><C {...(JSON.parse(sample) as Record<string, unknown>)} /></Sample>
    // no sample content yet: its own name as the words it shows (a badge with nothing in it is an empty shape)
    const words = name.replace(/([a-z])([A-Z])/g, "$1 $2")
    return (
      <mod.AutoFrame>
        <C label={words} title={words}>{words}</C>
      </mod.AutoFrame>
    )
  }
  if (isGroup(id)) return <ButtonGroupSpecimen project={project} id={id} parts={mod.parts} />
  const render = mod.previews[id]
  return render ? render() : <p style={{ padding: 16 }}>No preview named “{id}”.</p>
}

/** Clears the app's html/body background, so the canvas shows through a component's frame. */
let clear: HTMLStyleElement | null = null
function seeThrough() {
  clear = document.createElement("style")
  clear.textContent = "html,body{background:transparent !important}"
  document.head.append(clear)
  // what the app paints behind its components, read with the clearing switched off for a moment (no paint between)
  ;(window as { __canvasPageBg?: () => string }).__canvasPageBg = () => {
    if (!clear || clear.disabled) return ""
    clear.disabled = true
    const bg = [document.body, document.documentElement].map((n) => getComputedStyle(n).backgroundColor).find((c) => toRGBA(c)[3] > 0) ?? ""
    clear.disabled = false
    return bg
  }
}
/** An app with a dark page has components made for it (light text): on the light canvas they could not be read. */
function keepDarkPage() {
  const bg = (window as { __canvasPageBg?: () => string }).__canvasPageBg?.()
  if (!bg || !clear) return
  const [r, g, b] = toRGBA(bg)
  if (0.2126 * r + 0.7152 * g + 0.0722 * b < 128) clear.disabled = true
}

async function main() {
  const el = document.getElementById("root")!
  // Device-sized frames (screens, sheets): let the preview fill the viewport like a real page.
  if (params.get("fixed") === "1") for (const n of [document.documentElement, document.body, el]) n.style.height = "100%"
  // Specimens size the frame to their content. Full-screen apps often pin html/body/#root to the window
  // (height: 100%, overflow: hidden), which would make the content as tall as the frame and collapse it.
  else {
    const free = document.createElement("style")
    free.textContent = "html,body,#root{height:auto !important;min-height:0 !important;overflow:visible !important}"
    document.head.append(free)
    // A component on its own shows the canvas behind it, not the app's page colour (a screen keeps it: it is part of
    // the screen). The contrast check still measures against the app's colour (effectiveBackground in src/lib/a11y.ts).
    if (!params.has("drive") && id !== "screen-app") seeThrough()
  }
  const root = createRoot(el)
  // the reconnect in preview.html stands down: the frame's code loaded
  ;(window as { __canvasStarted?: boolean }).__canvasStarted = true
  dispatchEvent(new Event("canvas:started"))
  if (!project) return root.render(<p>Unknown project</p>)
  const theme = project.manifest.themes.find((t) => t.id === params.get("theme"))
  if (theme) applyTheme(theme.vars, theme.attrs)
  // a page project's app reads these when it mounts (src/preview/repo-page.tsx)
  ;(window as { __canvasFixKeys?: string[] }).__canvasFixKeys = fixKeys
  const mod = await project.previews()
  keepDarkPage()
  setKnown(project.scan.components)
  // product rules (minimum text size) apply only to a project that declares its rules
  setMinText(project.config.autofix?.minText ?? 12)
  /** Which component each fix replaces, to report the ones the running app could not take. */
  const replaces: Record<string, string[]> = {}
  for (const key of fixKeys) {
    const parts = (await loadDraft(project.manifest.id, key))?.parts ?? {}
    replaces[key] = Object.keys(parts)
    Object.assign(overrides, parts)
  }
  const reportSwaps = () => {
    // only meaningful where the app itself renders (screens, components in place); specimens swap through Parts
    if (!params.has("fixes") && !params.has("drive")) return
    const missing = Object.entries(replaces).flatMap(([key, names]) => names.filter((n) => !declared.has(n)).map((n) => `${n} (${key})`))
    post({ type: "swapped", installed: Object.values(replaces).flat().filter((n) => declared.has(n)), missing })
  }
  // The whole app (a React Router app's own entry, copied: router-app.tsx) runs as its entry mounts it, StrictMode or
  // not: StrictMode's second mount runs effects' cleanups in between, which an app written without it may not survive
  // (an audio player that closes its audio engine in a cleanup, then plays on the closed one).
  const wholeApp = !!(project.config as { routerApp?: string }).routerApp && /^screen-/.test(id)
  const shown = <Boundary>{await content(mod)}</Boundary>
  root.render(wholeApp ? shown : <StrictMode>{shown}</StrictMode>)
  // checks may run from the first frame the app has drawn
  requestAnimationFrame(() => requestAnimationFrame(() => (startedAt = Date.now())))
  // Height for specimens that size to content; screens use a fixed device height instead.
  const ro = new ResizeObserver(() => post({ type: "size", h: Math.ceil(document.documentElement.scrollHeight) }))
  ro.observe(document.body)
  // A page project's app mounts itself (its scripts load in order): wait for it before driving or checking.
  // (React starts the page in an effect, a moment after rendering: wait for it to begin, so a page that fails to start
  // is reported as failing, never measured as if it had started)
  for (let i = 0; i < 40 && project.config.kind === "page" && !(window as { __canvasPageReady?: Promise<void> }).__canvasPageReady; i++) await new Promise((r) => setTimeout(r, 50))
  const page = (window as { __canvasPageReady?: Promise<void> }).__canvasPageReady
  if (page) await page.catch((e) => renderFailed(String((e as Error)?.message ?? e)))
  // A flow screen: press the controls that lead to it, then check what is on screen.
  const steps: string[] = JSON.parse(params.get("drive") ?? "[]")
  if (params.has("drive")) {
    // Journey studies measure from the very first frame (an intro that moves on by itself is still there to skip)
    const result = params.has("measure") && !steps.length ? { ok: true, done: 0 } : await drive(steps, (i) => post({ type: "step", at: i, of: steps.length }))
    post({ type: "driven", ...result })
    // The view may still be loading its data (many frames load at once): what is looked for gets a moment to appear.
    // Up to 8s while the page is still changing or loading; once it has been still for a second and a half, what is
    // not there is not coming (every screen a component was not on used to cost the whole 8s).
    const appears = async (there: () => boolean) => {
      let changedAt = Date.now()
      const watch = new MutationObserver(() => (changedAt = Date.now()))
      watch.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
      for (const until = Date.now() + 8000; !there() && Date.now() < until && (Date.now() - changedAt < 1500 || settling()); ) await new Promise((r) => setTimeout(r, 250))
      watch.disconnect()
    }
    // Asked which of several components this screen shows (the background checks, before checking each where it is):
    // one copy of the app answers for all of them, instead of one copy per component per screen it may be on.
    const probe = params.get("probe")
    if (probe !== null) {
      const names = probe.split(",").filter(Boolean)
      const here = () => names.filter((n) => rootsOf(n).length > 0)
      if (result.ok) await appears(() => here().length === names.length)
      return post({ type: "probe", found: result.ok ? here() : [] })
    }
    // what the user can press on the screen reached, for the logic checks (once its entrance has settled)
    if (result.ok && !focusName) setTimeout(() => post({ type: "controls", controls: readControls() }), 900)
    if (focusName) {
      if (result.ok) await appears(() => rootsOf(focusName).length > 0)
      const roots = result.ok ? rootsOf(focusName) : []
      for (const el of roots) el.setAttribute("data-canvas-focus", "")
      if (roots[0]) centre(roots[0])
      post({ type: "focus", found: roots.length > 0 })
      if (!roots.length) return
    }
    audit(200)
    setTimeout(() => audit(0), 2500)
    setTimeout(reportSwaps, 2600)
    return
  }
  setTimeout(reportSwaps, 3300)
  // Screens open after the app's 1.9s splash, so scan again once they have settled. A component on its own has no
  // splash: its first result comes sooner (onboarding's check waits for it on every component).
  audit(params.get("fixed") === "1" ? 900 : 300)
  setTimeout(() => audit(0), 3200)
  // and once more when slower screens (splash, entrance animations) have surely settled
  setTimeout(() => audit(0), 6000)
}
main().catch((e) => renderFailed(String((e as Error)?.message ?? e))).then(() => {
  // What you do inside a frame (open a sheet, pick an option, move focus) changes what is on screen: check it again.
  // Debounced, and ignoring the canvas's own markers, so a scan never triggers another.
  let quiet = true
  setTimeout(() => (quiet = false), 6500)
  const ours = (n: Node) => n instanceof Element && (n.id === "canvas-locate-tag" || n === manualStyle || n === inspectStyle || n.id === "canvas-drop-line")
  new MutationObserver((records) => {
    const oursOnly = (r: MutationRecord) => r.type === "childList" && [...r.addedNodes, ...r.removedNodes].length > 0 && [...r.addedNodes, ...r.removedNodes].every(ours)
    if (quiet || records.every((r) => ours(r.target) || oursOnly(r) || (r.type === "attributes" && /^data-canvas/.test(r.attributeName ?? "")))) return
    // a looping animation changes styles every frame: wait for calm, but never more than 2.5s
    const now = Date.now()
    if (!pendingSince) pendingSince = now
    if (now - pendingSince > 2500) return audit(0)
    audit(700)
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style", "open", "hidden", "aria-hidden", "aria-expanded", "aria-checked", "aria-selected"] })
  document.addEventListener("focusin", () => !quiet && audit(400))
})

// A new or edited draft reloads only this frame. Without this, Vite reloads every open page, the canvas included.
if (import.meta.hot) {
  // a page project's fix is files, not a module: the dev server says when one changed
  // a fix made on the canvas changed the repo's files as the canvas renders them (server/workspace.ts)
  // (not the Theme card: it draws the theme, not the repo's code, and reads the colours added on the canvas again
  // itself, so it changes in place instead of flashing; theme-view.tsx)
  import.meta.hot.on("canvas:workspace", (d: { project: string }) => d.project === project?.manifest.id && params.get("id") !== "themes" && location.replace(frameUrl))
  import.meta.hot.on("canvas:page-draft", (d: { project: string; entry: string }) => d.project === project?.manifest.id && fixKeys.includes(d.entry) && location.replace(frameUrl))
  import.meta.hot.accept("@/projects/drafts", () => location.replace(frameUrl))
  // alternatives (Studies) are written by Claude while other frames are open: only a frame showing one reloads
  import.meta.hot.accept("@/projects/alternatives", () => params.has("alt") && location.replace(frameUrl))
  import.meta.hot.accept(() => location.replace(frameUrl))
}
