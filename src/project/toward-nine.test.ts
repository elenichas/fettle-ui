/**
 * What was added to make the canvas hold on codebases it was not built against: onboarding a plain HTML/CSS app and
 * a React Router app without AI, and rules that act by role, by meaning and by measurement.
 */
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
// @ts-expect-error: a plain .mjs module of the onboarding scripts
import { pageComponentsFromCode, viewsFromLinks } from "../../scripts/onboard/page-components.mjs"
// @ts-expect-error: a plain .mjs module of the onboarding scripts
import { routerApp } from "../../scripts/onboard/react-router-app.mjs"
// @ts-expect-error: a plain .mjs module of the onboarding scripts
import { linksIn } from "../../scripts/onboard/next-routes.mjs"
import { autofixCss, cssControl, cssTokenRole, growTargets, hueOf, hueToken } from "../../vite.autofix"
import { SHOWCASE } from "../../vite.canvas"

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

describe("a React Router app, without AI", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-router-"))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, "src/pages"), { recursive: true })
  fs.writeFileSync(path.join(dir, "src/pages/home.tsx"), `export function Home() { return <a href="/about">About us</a> }`)
  fs.writeFileSync(path.join(dir, "src/pages/about.tsx"), `export default function About() { return null }`)
  fs.writeFileSync(
    path.join(dir, "src/main.tsx"),
    `import { StrictMode } from "react"\nimport { createRoot } from "react-dom/client"\nimport { BrowserRouter, Routes, Route, Navigate } from "react-router"\nimport { Store } from "./store"\nimport { Home } from "./pages/home"\nimport About from "./pages/about"\nimport "./index.css"\n\nfunction App() {\n  return (\n    <BrowserRouter>\n      <Store>\n        <Routes>\n          <Route path="/" element={<Navigate to="/home" replace />} />\n          <Route path="/home" element={<Gate><Home /></Gate>} />\n          <Route path="/about" element={<About />} />\n          <Route path="/user/:id" element={<Home />} />\n        </Routes>\n      </Store>\n    </BrowserRouter>\n  )\n}\n\ncreateRoot(document.getElementById("root")!).render(\n  <StrictMode>\n    <App />\n  </StrictMode>,\n)\n`,
  )
  const r = routerApp(dir, { id: "demo", name: "demo", sourceDirs: ["src"] })!
  it("reads the routes: screens, redirects, and the ones that need a parameter", () => {
    expect(r.entry).toBe("src/main.tsx")
    expect(r.routes).toEqual([
      { path: "/about", page: "src/pages/about.tsx", layouts: [], component: "About" },
      { path: "/home", page: "src/pages/home.tsx", layouts: [], component: "Home" },
    ])
    expect(r.redirects).toEqual(["/"])
    expect(r.dynamic).toEqual(["/user/:id"])
  })
  it("copies the entry with a memory router, no mount, no stylesheet, and imports that point at the repo", () => {
    expect(r.source).toContain(`import { Routes, Route, Navigate } from "react-router"`)
    expect(r.source).toContain(`import { Home } from "@repo/demo/src/pages/home"`)
    expect(r.source).toContain("function BrowserRouter({ children })")
    expect(r.source).not.toContain("index.css")
    expect(r.source).not.toMatch(/createRoot\(document/)
    expect(r.source).toMatch(/export default function CanvasApp\(\) \{\s+return \(\s+<StrictMode>\s+<App \/>\s+<\/StrictMode>/)
  })
  it("exports the app's providers alone, with the routes swapped for children", () => {
    const providers = r.source.slice(r.source.indexOf("export function CanvasProviders"), r.source.indexOf("/** The app, as its entry mounts it"))
    expect(providers).toContain("<Store>")
    expect(providers).toContain("{children}")
    expect(providers).not.toContain("<Route ")
  })
  it("reads React Router links as links between screens", () => {
    expect(linksIn(`<Link to="/about">About</Link><NavLink to="/x" aria-label="Go">→</NavLink>{[{ to: "/y", label: "Why" }]}`)).toEqual([
      { to: "/about", label: "About" },
      { to: "/x", label: "Go" },
      { to: "/y", label: "Why" },
    ])
  })
})

describe("rules by role, meaning and measurement", () => {
  const theme = { id: "app", name: "App", scope: ":root", appearances: [{ id: "light", name: "Light", selector: ":root", tokens: [{ name: "background", value: "#f5f5f7" }, { name: "surface", value: "#ffffff" }, { name: "text", value: "#1d1d1f" }, { name: "secondary", value: "#414146" }, { name: "accent", value: "#0066cc" }, { name: "separator", value: "#86868b" }] }] }
  const fix = (css: string, selector: string, policies = {}) => autofixCss(css, { selector, theme, themes: [theme], policies })
  it("says what job a token's name gives it, and what is a control", () => {
    expect([cssTokenRole("surface-hover"), cssTokenRole("control-border"), cssTokenRole("secondary"), cssTokenRole("accent-soft")]).toEqual(["surface", "border", "text", "surface"])
    expect([cssControl(".text-button"), cssControl(".nav .nav-item"), cssControl(".card"), cssControl("button")]).toEqual([true, true, false, true])
  })
  it("plain CSS: faint text goes to the nearest readable text colour, unless the component draws its own surface", () => {
    expect(fix(`.note { color: #a9b0bb; }`, ".note").code).toMatch(/color: var\(--(accent|secondary|text)\)/)
    expect(fix(`.chip { color: #a9b0bb; background: #1b2028; }`, ".chip").changes).toHaveLength(0)
    // a hover fill says nothing about what the resting text sits on
    expect(fix(`.note { color: #a9b0bb; background: transparent; }.note:hover { background: #333; }`, ".note").changes.map((c) => c.policy)).toEqual(["text-contrast"])
  })
  it("plain CSS: a colour near a token of the same job becomes it; a far one is left", () => {
    expect(fix(`.box { background: #f4f4f6; }`, ".box").code).toBe(`.box { background: var(--background); }`)
    expect(fix(`.box { background: #1b2028; }`, ".box").changes).toHaveLength(0)
    // never a surface colour for text, however near
    expect(fix(`.box { background: #f4f4f6; color: #1c1c1e; }`, ".box").code).toContain("color: var(--text)")
  })
  it("plain CSS: a control under 44px and text under 12px are raised, and nothing else", () => {
    const r = fix(`.text-button { min-height: 28px; font-size: 11px; }.card { min-height: 28px; font-size: 14px; }`, ".text-button")
    expect(r.code).toBe(`.text-button { min-height: 44px; font-size: 12px; }.card { min-height: 28px; font-size: 14px; }`)
    expect(fix(`.text-button { min-height: 28px; }`, ".text-button", { "touch-target": "hit-area" }).changes).toHaveLength(0)
  })
  it("fixes the controls a measurement names, where this code draws them", () => {
    const code = `<div><Link to="/a">\n  <ArrowLeft size={14} /> Case study\n</Link><button\n ref={r}\n onClick={() => go(true)}\n aria-label="Reset demo"\n>\n <RotateCcw size={14} />\n</button><a href="/b">Other</a></div>`
    const r = growTargets(code, ["Case study", "Reset demo"])
    expect(r.code).toContain(`<Link className="inline-flex min-h-11 min-w-11 items-center" to="/a">`)
    expect(r.code).toMatch(/<button className="inline-flex min-h-11 min-w-11 items-center justify-center"/)
    expect(r.code).toContain(`<a href="/b">Other</a>`)
    expect(r.changes).toHaveLength(2)
    expect(growTargets(code, ["Case study"], { "touch-target": "wcag" }).code).toContain("min-h-6 min-w-6")
    expect(growTargets(code, []).code).toBe(code)
    // a second run changes nothing
    expect(growTargets(r.code, ["Case study", "Reset demo"]).changes).toHaveLength(0)
  })
  it("gives a hue the token that means the same, and only that", () => {
    const names = ["primary", "destructive", "success", "background"]
    const values = { primary: "222.2 47.4% 11.2%", destructive: "0 84.2% 60.2%", success: "#24633c" }
    expect(hueToken("text-red-500", names, values)).toBe("text-destructive")
    expect(hueToken("hover:bg-red-600", names, values)).toBe("hover:bg-destructive")
    expect(hueToken("bg-red-100", names, values)).toBe("bg-destructive/10")
    expect(hueToken("text-green-700", names, values)).toBe("text-success")
    // orange is nobody's meaning here, and the brand is navy
    expect(hueToken("bg-orange-600", names, values)).toBeNull()
    // a brand that IS that hue takes it
    expect(hueToken("bg-orange-600", ["primary"], { primary: "#ea580c" })).toBe("bg-primary")
    // a "destructive" that is not red is not trusted
    expect(hueToken("text-red-500", ["destructive"], { destructive: "#2563eb" })).toBeNull()
    expect(hueOf("210 40% 96.1%")).toEqual({ h: 210, s: 0.4 })
  })
  it("knows a page that shows the design system itself", () => {
    for (const p of ["/themes", "/design-system", "app/ds/page.tsx", "src/pages/styleguide.tsx"]) expect(SHOWCASE.test(p), p).toBe(true)
    for (const p of ["/dashboard", "/present", "src/pages/clients.tsx", "/adds"]) expect(SHOWCASE.test(p), p).toBe(false)
  })
})
