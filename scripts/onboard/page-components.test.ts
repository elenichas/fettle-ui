/** Onboarding a plain HTML/CSS app without AI: its components from the stylesheet, its views from the navigation. */
import { describe, expect, it } from "vitest"
// @ts-expect-error: a plain .mjs module of the onboarding scripts
import { pageComponentsFromCode, viewsFromLinks } from "./page-components.mjs"

describe("a page app's components, from its stylesheet", () => {
  const css = `
    .app-surface { background: #fff; }
    .sidebar { background: #eee; border-right: 1px solid #ccc; }
    .sidebar-header { padding: 8px; }
    .sidebar .brand { font-weight: 600; }
    .card { border: 1px solid #ddd; border-radius: 12px; }
    .card-title { font-size: 1rem; }
    .stat-card { background: #fafafa; }
    .active { background: #def; }
    .ghost { border: 1px solid red; }
    .label { color: #333; }
  `
  const html = `<div class="app-surface"><aside class="sidebar"><div class="sidebar-header"><a class="brand" href="#home">Shop</a></div>
    <nav><a class="nav-item active" href="#overview" data-view="overview"><svg></svg>Overview</a><a class="nav-item" href="#sales" data-view="sales">Sales &amp; profit<span class="nav-count">3</span></a></nav></aside>
    <section class="card"><h2 class="card-title label">Hi</h2></section><div class="stat-card"></div></div>`
  const r: { components: Array<{ name: string; selector: string; classes: string[] }> } = pageComponentsFromCode({ css, markup: html, html })
  it("takes the classes with a box of their own that the markup uses", () => {
    expect(r.components.map((c) => c.selector)).toEqual([".card", ".sidebar", ".stat-card"])
  })
  it("leaves out wrappers, states, parts named after a root, and classes the page never uses", () => {
    const all = r.components.map((c) => c.selector)
    for (const not of [".app-surface", ".active", ".sidebar-header", ".card-title", ".ghost", ".label"]) expect(all).not.toContain(not)
  })
  it("gives a root the classes only styled inside it", () => {
    expect(r.components.find((c) => c.selector === ".sidebar")!.classes).toEqual(["sidebar*", "brand"])
  })
  it("reads the views from the navigation links, the first with nothing to press", () => {
    expect(viewsFromLinks(html)).toEqual([
      { id: "overview", title: "Overview", drive: [] },
      { id: "sales", title: "Sales & profit", drive: ["Sales & profit"] },
    ])
  })
})
