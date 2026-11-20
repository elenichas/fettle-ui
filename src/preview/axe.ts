/**
 * axe-core's accessibility rules, run once per frame after Fettle's own checks (src/lib/a11y.ts), on the same roots.
 * Loaded lazily after the first render, so a frame shows as fast as before.
 *
 * - WCAG 2.2 A and AA, and best practice. AAA rules do not run.
 * - Page-level rules (landmarks, a level-one heading, the page's title and language, skip links, zoom) run on screens
 *   only: a component is a part of a page, not one.
 * - Fettle owns contrast, target size and keyboard reach: axe's rules for them do not run. axe owns names: its
 *   findings use the words of Fettle's name check ("Accessible name missing"), so the Name it fix still applies.
 * - critical and serious become issues, moderate and minor warnings; what axe cannot decide ("incomplete") is to
 *   check by eye.
 */
import type { AxeResults, ImpactValue, Result, RunOptions } from "axe-core"
import type { LiveFinding } from "@/project/model/types"
import type { FindingSeverity } from "@/project/model/finding"
import { ruleById } from "@/project/model/rules"

type Axe = typeof import("axe-core")
let loading: Promise<Axe | null> | null = null
/** axe-core, loaded once; null when it cannot load (the frame's own checks still run). */
const loadAxe = () => (loading ??= import("axe-core").then((m) => ((m as { default?: Axe }).default ?? m) as Axe).catch(() => null))

/** Rules about the whole page: on screens, never on a component's frame. */
export const PAGE_RULES = [
  "region",
  "landmark-one-main",
  "landmark-unique",
  "landmark-no-duplicate-banner",
  "landmark-no-duplicate-contentinfo",
  "landmark-no-duplicate-main",
  "landmark-banner-is-top-level",
  "landmark-main-is-top-level",
  "landmark-contentinfo-is-top-level",
  "landmark-complementary-is-top-level",
  "page-has-heading-one",
  "document-title",
  "html-has-lang",
  "html-lang-valid",
  "html-xml-lang-mismatch",
  "valid-lang",
  "bypass",
  "skip-link",
  "meta-viewport",
  "meta-viewport-large",
  "meta-refresh",
  "meta-refresh-no-exceptions",
  "frame-tested",
  "aria-hidden-body",
  "heading-order",
]

/** Rules Fettle's own checks own (rules/a11y.ts › ownedBy): not run, so nothing is found twice. */
export const OWNED = ["color-contrast", "color-contrast-enhanced", "target-size", "focus-order-semantics", "scrollable-region-focusable"]

/**
 * Rules whose fix is one attribute (server/autofix/axe-attrs.ts): the finding's value says which, as written in the
 * markup (aria-pressed="maybe", tabindex="3", id="email"), so Autofix can find it in the code.
 */
const ATTR_RULES = new Set(["aria-valid-attr", "aria-valid-attr-value", "aria-allowed-attr", "aria-prohibited-attr", "tabindex", "duplicate-id", "duplicate-id-active", "duplicate-id-aria"])
function attrOf(rule: string, n: Result["nodes"][number]): string | null {
  if (rule === "tabindex") return /tabindex="(\d+)"/i.exec(n.html)?.[0].toLowerCase() ?? null
  if (rule.startsWith("duplicate-id")) return /\bid="[^"]*"/.exec(n.html)?.[0] ?? null
  return /aria-[\w-]+(?:="[^"]*")?/.exec(n.failureSummary ?? "")?.[0] ?? null
}

/** axe rules about a missing name: said the way Fettle's own name check says it, so the Name it fix applies. */
const NAME_RULES = new Set(["button-name", "link-name", "input-button-name", "aria-command-name", "aria-toggle-field-name", "aria-input-field-name"])

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa", "best-practice"]

export function severityOfImpact(impact: ImpactValue | undefined, incomplete: boolean): FindingSeverity {
  if (incomplete) return "eye"
  return impact === "critical" || impact === "serious" ? "issue" : "warning"
}

/** The options for one run: page rules on screens only, Fettle's rules never. */
export function axeOptions(page: boolean): RunOptions {
  const off = [...OWNED, ...(page ? [] : PAGE_RULES)]
  return {
    runOnly: { type: "tag", values: TAGS },
    rules: Object.fromEntries(off.map((id) => [id, { enabled: false }])),
    resultTypes: ["violations", "incomplete"],
    // the frame is checked as it is: no scrolling, no waiting on iframes
    iframes: false,
  }
}

/** An element as findings name it: its role, and the first words of its name ("button “Pay later”"). */
function describe(el: Element): { what: string; tag: string } {
  const tag = el.tagName.toLowerCase()
  const role = el.getAttribute("role") ?? (tag === "a" ? "link" : tag === "img" ? "image" : /^h[1-6]$/.test(tag) ? "heading" : tag === "input" || tag === "textarea" || tag === "select" ? "field" : tag)
  // an image with no text is named by its file ("beach.jpg")
  const file = tag === "img" ? (el.getAttribute("src") ?? "").split(/[?#]/)[0].split("/").pop() : ""
  const name = (el.getAttribute("aria-label") ?? el.getAttribute("alt") ?? el.getAttribute("placeholder") ?? ((el.textContent ?? "").replace(/\s+/g, " ") || file || "")).trim().slice(0, 24)
  return { what: `${role}${name ? ` “${name}”` : ""}`, tag }
}

/** The element a node's target names, in this frame (axe gives a selector per frame level; the last is ours). */
function targetOf(t: Result["nodes"][number]["target"]): string | null {
  const last = t[t.length - 1]
  return typeof last === "string" ? last : null
}

/** axe's results as the canvas's live findings. */
export function toFindings(results: Pick<AxeResults, "violations" | "incomplete">, own: (el: Element) => object = () => ({})): LiveFinding[] {
  const out: LiveFinding[] = []
  const seen = new Set<string>()
  const add = (r: Result, incomplete: boolean) => {
    const rule = ruleById(`axe/${r.id}`)
    if (rule?.ownedBy) return
    for (const n of r.nodes) {
      const target = targetOf(n.target)
      let el: Element | null = null
      try {
        el = target && typeof document !== "undefined" ? document.querySelector(target) : null
      } catch {
        el = null
      }
      // the canvas's own captions around a sample are not the component
      if (el?.closest("[data-canvas-label]")) continue
      const { what, tag } = el ? describe(el) : { what: target ?? "element", tag: "element" }
      const severity = severityOfImpact(n.impact ?? r.impact, incomplete)
      const named = NAME_RULES.has(r.id) && !incomplete
      const f: LiveFinding = {
        what,
        check: named ? "Accessible name" : (rule?.label ?? r.help),
        value: named ? "missing" : ATTR_RULES.has(r.id) && attrOf(r.id, n) ? `<${tag}> ${attrOf(r.id, n)}` : `<${tag}>`,
        level: severity === "issue" ? "fail" : "warn",
        rule: `axe/${r.id}`,
        severity,
        ...(target ? { target } : {}),
        ...(el ? own(el) : {}),
      }
      const k = `${f.rule}|${f.what}|${target}`
      if (seen.has(k)) continue
      seen.add(k)
      out.push(f)
    }
  }
  for (const r of results.violations) add(r, false)
  for (const r of results.incomplete) add(r, true)
  return out
}

/** How long each run took, in this frame (ms): read by the canvas's checks and for measuring the cost. */
const timings: number[] = []
let running: Promise<unknown> = Promise.resolve()

/**
 * Runs axe on these roots (a component's own elements, or the body for a screen). null when axe could not load or
 * failed: the frame's own checks stand alone, with Fettle's name check counted again.
 */
async function runAxe(roots: Element[], page: boolean, own?: (el: Element) => object): Promise<LiveFinding[] | null> {
  const axe = await loadAxe()
  if (!axe) return null
  // one run at a time per frame (axe refuses a second while one runs)
  const run = running.then(async () => {
    const t0 = performance.now()
    try {
      const context = roots.length === 1 ? roots[0] : { include: roots.map((r) => [r]) as unknown as string[][] }
      const res = await axe.run(context as Parameters<Axe["run"]>[0], axeOptions(page))
      return toFindings(res, own)
    } catch {
      return null
    } finally {
      timings.push(Math.round(performance.now() - t0))
      ;(globalThis as { __axeTimings?: number[] }).__axeTimings = timings
    }
  })
  running = run.catch(() => undefined)
  return run
}

/** Fettle's checks axe-core owns while it runs: names. */
const AXE_OWNS: ReadonlySet<string> = new Set(["name"])

/**
 * Fettle's own checks (`ours`, given the checks to leave out), then axe's on the same roots: one list. Without axe
 * (it could not load or failed), Fettle's checks run whole, its name check included.
 */
export async function withAxe<F extends object>(roots: Element[], page: boolean, ours: (skip?: ReadonlySet<string>) => F[], own?: (el: Element) => object): Promise<Array<F | LiveFinding>> {
  const axe = await loadAxe()
  if (!axe) return ours()
  const mine = ours(AXE_OWNS)
  const theirs = await runAxe(roots, page, own)
  return theirs ? [...mine, ...theirs] : ours()
}
