/** Onboarding a React Router app without AI: its routes, its entry as the canvas runs it, and its links. */
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
// @ts-expect-error: a plain .mjs module of the onboarding scripts
import { routerApp } from "./react-router-app.mjs"
// @ts-expect-error: a plain .mjs module of the onboarding scripts
import { linksIn } from "./next-routes.mjs"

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

describe("a React Router app whose router is in App.tsx (a Figma Make export)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-router-app-"))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, "src/app/pages"), { recursive: true })
  fs.writeFileSync(path.join(dir, "src/main.tsx"), `import { createRoot } from "react-dom/client"\nimport App from "./app/App.tsx"\ncreateRoot(document.getElementById("root")!).render(<App />)\n`)
  fs.writeFileSync(path.join(dir, "src/app/pages/Home.tsx"), `export function Home() { return null }`)
  fs.writeFileSync(
    path.join(dir, "src/app/App.tsx"),
    `import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom"\nimport { Store } from "./Store"\nimport { Home } from "./pages/Home"\n\nfunction AppRoutes() {\n  const location = useLocation()\n  return (\n    <Routes>\n      <Route path="/" element={<Home />} />\n    </Routes>\n  )\n}\n\nexport default function App() {\n  return (\n    <BrowserRouter>\n      <Store>\n        <MobileLayout>\n          <AppRoutes />\n        </MobileLayout>\n      </Store>\n    </BrowserRouter>\n  )\n}\n`,
  )
  const r = routerApp(dir, { id: "make", name: "make", sourceDirs: ["src"] })!
  it("has one default export, CanvasApp rendering the app", () => {
    expect(r.entry).toBe("src/app/App.tsx")
    expect(r.source.match(/export default/g)).toHaveLength(1)
    expect(r.source).toMatch(/^function App\(\)/m)
    expect(r.source).toMatch(/export default function CanvasApp\(\) \{\s+return \(\s+<App \/>/)
  })
  it("takes its providers from around <AppRoutes />, not from AppRoutes itself", () => {
    const providers = r.source.slice(r.source.indexOf("export function CanvasProviders"), r.source.indexOf("/** The app, as its entry mounts it"))
    expect(providers).toContain("<Store>")
    expect(providers).toContain("<BrowserRouter>")
    expect(providers).toContain("<>{children}</>")
    expect(providers).not.toContain("useLocation")
    expect(providers).not.toContain("MobileLayout")
  })
})
