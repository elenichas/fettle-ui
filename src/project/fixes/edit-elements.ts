/**
 * What the canvas knows of the elements edited by hand in a frame: each one's tag, its classes as drawn, and the
 * component whose code drew it. The dev server uses it to write an edit into that component's code (server/autofix/
 * edit-classes.ts), so the edit is a fix to the component, shown wherever the component is.
 */
import type { Project } from "@/projects"
import { frames } from "./mark-finding"

export type EditedElement = { tag: string; cls: string; author?: string }

type Fiber = { type?: unknown; _debugOwner?: Fiber | null }
const fiberOf = (el: Element): Fiber | null => {
  for (const k in el) if (k.startsWith("__reactFiber$")) return (el as unknown as Record<string, Fiber>)[k]
  return null
}
function nameOf(type: unknown): string | null {
  if (typeof type === "function") return ((type as { displayName?: string }).displayName || type.name || "").replace(/__orig$/, "") || null
  if (type && typeof type === "object") {
    const t = type as { displayName?: string; render?: unknown; type?: unknown }
    return t.displayName ?? nameOf(t.render ?? t.type)
  }
  return null
}

/** The repo component whose code created an element (React's own record of it, as src/preview/owners.ts reads it). */
function authorOf(el: Element, known: Set<string>): string | undefined {
  for (let o = fiberOf(el)?._debugOwner ?? null, i = 0; o && i < 200; o = o._debugOwner ?? null, i++) {
    const name = nameOf(o.type)
    if (name && known.has(name)) return name
  }
  return undefined
}

/** Each selector's element, as found in the entry's frames (a selector no frame has is left out). */
export function describeElements(project: Project, entry: string, selectors: string[]): Record<string, EditedElement> {
  const known = new Set(project.scan.components.map((c) => c.name))
  const docs = frames(entry)
  const out: Record<string, EditedElement> = {}
  for (const selector of selectors) {
    for (const doc of docs) {
      let el: Element | null = null
      try {
        el = doc.querySelector(selector)
      } catch {
        // not a selector this document can read
      }
      if (!el) continue
      out[selector] = { tag: el.tagName.toLowerCase(), cls: el.getAttribute("class") ?? "", author: authorOf(el, known) }
      break
    }
  }
  return out
}
