/**
 * The edit layer's structure (src/project/model/edit-ops.ts): elements added in the edit layer drawn in their place
 * (new ones from their HTML, copies cloned from the element they copy), and the component's layers reported to the
 * canvas, for the Layers list and for the agent.
 */
import type { ManualEdit } from "@/project/model/manual"
import { indexOf, parentOf, type EditLayers, type LayerNode } from "@/project/model/edit-ops"

const MARK = "data-fettle-add"
let placing = false

/**
 * Draw the added elements: every one placed before is taken out, then each is put in again, the shallowest first and,
 * in one parent, the first first, so each lands at its own position. Copies are cloned before anything is placed,
 * from where the code draws what they copy.
 */
export function placeAdded(edits: ManualEdit[]) {
  placing = true
  try {
    for (const n of document.querySelectorAll(`[${MARK}]`)) n.remove()
    const adds = edits.filter((e) => e.add)
    const copies = new Map<string, Element | null>()
    for (const e of adds) {
      if (!e.add!.from) continue
      let src: Element | null = null
      try {
        src = document.querySelector(e.add!.from)
      } catch {
        // not a selector this document can read
      }
      copies.set(e.selector, src ? (src.cloneNode(true) as Element) : null)
    }
    const depth = (s: string) => s.split(" > ").length
    for (const e of [...adds].sort((a, b) => depth(a.selector) - depth(b.selector) || indexOf(a.selector) - indexOf(b.selector))) {
      const ps = parentOf(e.selector)
      let parent: Element | null = null
      try {
        parent = ps ? document.querySelector(ps) : null
      } catch {
        parent = null
      }
      if (!parent) continue
      let el: Element | null
      if (e.add!.from) el = copies.get(e.selector) ?? null
      else {
        const t = document.createElement("template")
        t.innerHTML = e.add!.html ?? ""
        el = t.content.firstElementChild
      }
      if (!el) continue
      // a copy is not the element it copies: not its id, not the canvas's marks on it
      for (const n of [el, ...el.querySelectorAll("*")]) {
        n.removeAttribute("id")
        for (const a of [...n.attributes]) if (a.name.startsWith("data-canvas")) n.removeAttribute(a.name)
      }
      el.setAttribute(MARK, e.selector)
      parent.insertBefore(el, parent.children[indexOf(e.selector)] ?? null)
    }
  } finally {
    placing = false
  }
}

/** True when an added element was taken out or moved by the app drawing again (they are placed again then). */
export function addedOutOfPlace(edits: ManualEdit[]): boolean {
  if (placing) return false
  for (const e of edits) {
    if (!e.add) continue
    const placed = document.querySelector(`[${MARK}="${CSS.escape(e.selector)}"]`)
    let there: Element | null = null
    try {
      there = document.querySelector(e.selector)
    } catch {
      continue
    }
    if (!placed || there !== placed) return !!(parentOf(e.selector) && safeQuery(parentOf(e.selector)!))
  }
  return false
}
const safeQuery = (s: string) => {
  try {
    return document.querySelector(s)
  } catch {
    return null
  }
}

const SKIP = new Set(["script", "style", "template", "noscript", "link", "meta"])

/** The component's layers as drawn: each element's selector, tag, classes, name and what it is. */
export function layersOf(roots: Element[], o: { selectorOf: (el: Element) => string; nameOf: (el: Element) => string; authorOf: (el: Element) => string | undefined; instanceOf: (el: Element) => LayerNode["instance"]; textOnly: (el: Element) => boolean }): EditLayers {
  let budget = 800
  const node = (el: Element, depth: number): LayerNode => {
    budget--
    const tag = el.tagName.toLowerCase()
    const n: LayerNode = { selector: o.selectorOf(el), tag, cls: el.getAttribute("class") ?? "", name: o.nameOf(el), children: [] }
    if (o.textOnly(el)) n.text = (el.textContent ?? "").slice(0, 200)
    const author = o.authorOf(el)
    if (author) n.author = author
    const inst = o.instanceOf(el)
    if (inst) n.instance = inst
    if (el.hasAttribute(MARK)) n.added = true
    if (getComputedStyle(el).display === "none") n.hidden = true
    // an svg is one picture; past the depth or the budget, a layer is shown without what it holds
    if (tag !== "svg" && depth < 18) for (const c of el.children) if (!SKIP.has(c.tagName.toLowerCase()) && budget > 0) n.children.push(node(c, depth + 1))
    return n
  }
  return { roots: roots.map((r) => node(r, 0)) }
}
