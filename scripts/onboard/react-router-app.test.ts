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

describe("a React app without a router", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-norouter-"))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, "src"), { recursive: true })
  fs.writeFileSync(path.join(dir, "index.html"), `<div id="root"></div><script type="module" src="/src/main.tsx"></script>`)
  fs.writeFileSync(path.join(dir, "src/main.tsx"), `import { StrictMode } from "react"\nimport { createRoot } from "react-dom/client"\nimport "./style.css"\nfunction App() { return <h1>Hi</h1> }\ncreateRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>)\n`)
  const r = routerApp(dir, { id: "plain", name: "plain", sourceDirs: ["src"] })!
  it("is one screen: its entry, without the mount, rendering what it mounted", () => {
    expect(r.entry).toBe("src/main.tsx")
    expect(r.routes).toEqual([])
    expect(r.source).not.toMatch(/createRoot\(document/)
    expect(r.source).toMatch(/export default function CanvasApp\(\) \{\s+return \(\s+<StrictMode><App \/><\/StrictMode>/)
  })
})

describe("a router imported under another name", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-router-alias-"))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, "src"), { recursive: true })
  fs.writeFileSync(path.join(dir, "src/App.tsx"), `import { BrowserRouter as Router, Routes, Route } from "react-router-dom"\nexport default function App() {\n  return (\n    <Router>\n      <Routes>\n        <Route path="/" element={<p />} />\n      </Routes>\n    </Router>\n  )\n}\n`)
  const r = routerApp(dir, { id: "alias", name: "alias", sourceDirs: ["src"] })!
  it("gets the memory router under the name the file uses", () => {
    expect(r.source).toContain(`import { Routes, Route } from "react-router-dom"`)
    expect(r.source).toContain("function Router({ children })")
    expect(r.source).not.toMatch(/\{\s*as\b/)
  })
})

describe("a Create React App entry (JSX in .js, a root variable)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-cra-"))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, "src"), { recursive: true })
  fs.writeFileSync(path.join(dir, "src/index.js"), `import React from 'react';\nimport ReactDOM from 'react-dom/client';\nimport './index.css';\nimport App from './App';\n\nconst root = ReactDOM.createRoot(document.getElementById('root'));\nroot.render(\n  <React.StrictMode>\n    <App />\n  </React.StrictMode>\n);\n`)
  const r = routerApp(dir, { id: "cra", name: "cra", sourceDirs: ["src"] })!
  it("drops the root and its render, and renders what it rendered", () => {
    expect(r.entry).toBe("src/index.js")
    expect(r.source).not.toContain("createRoot")
    expect(r.source).toMatch(/export default function CanvasApp\(\) \{\s+return \(\s+<React\.StrictMode>\s+<App \/>/)
  })
})

describe("an app in a folder of the repo (site/)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-router-sub-"))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, "site/src/components"), { recursive: true })
  fs.writeFileSync(path.join(dir, "site/src/components/Header.tsx"), "export function Header() { return null }")
  fs.writeFileSync(path.join(dir, "site/src/main.tsx"), `import { createRoot } from "react-dom/client"\nimport { BrowserRouter, Routes, Route } from "react-router"\nimport { Header } from "@/components/Header"\ncreateRoot(document.getElementById("root")!).render(<BrowserRouter><Header /><Routes><Route path="/" element={<p />} /></Routes></BrowserRouter>)\n`)
  // as detectApp leaves it: the alias root already starts with the app's folder
  const r = routerApp(dir, { id: "sub", name: "sub", appDir: "site", aliasRoot: "site/src", sourceDirs: ["site/src"] })!
  it("points @/ at the app's folder once", () => {
    expect(r.source).toContain(`import { Header } from "@repo/sub/site/src/components/Header"`)
  })
})

describe("a router around a Shell, inside an entry that wraps the app in a theme", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "canvas-router-shell-"))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, "src/theme"), { recursive: true })
  fs.writeFileSync(path.join(dir, "index.html"), `<script type="module" src="/src/main.tsx"></script>`)
  fs.writeFileSync(path.join(dir, "src/theme/ThemeProvider.tsx"), "export function ThemeProvider({ children }) { return children }")
  fs.writeFileSync(path.join(dir, "src/main.tsx"), `import { createRoot } from "react-dom/client"\nimport App from "./App"\nimport { ThemeProvider } from "./theme/ThemeProvider"\nimport "./index.css"\ncreateRoot(document.getElementById("root")!).render(<ThemeProvider><App /></ThemeProvider>)\n`)
  fs.writeFileSync(path.join(dir, "src/App.tsx"), `import { HashRouter, Routes, Route, useLocation } from "react-router-dom"\nexport default function App() {\n  return (\n    <HashRouter>\n      <Shell />\n    </HashRouter>\n  )\n}\nfunction Shell() {\n  const bare = useLocation().pathname === "/present"\n  return (\n    <main>\n      {!bare && <header />}\n      <Routes>\n        <Route path="/" element={<p />} />\n      </Routes>\n    </main>\n  )\n}\n`)
  const r = routerApp(dir, { id: "shell", name: "shell", sourceDirs: ["src"] })!
  const providers = r.source.slice(r.source.indexOf("function __RouterProviders"), r.source.indexOf("/** The app, as its entry mounts it"))
  it("takes the providers from the function with the router, not the Shell inside it", () => {
    expect(providers).toContain("<HashRouter>")
    expect(providers).not.toContain("useLocation")
  })
  it("wraps the app and its providers in what the entry wraps around <App />", () => {
    expect(r.source).toContain(`import { ThemeProvider } from "@repo/shell/src/theme/ThemeProvider"`)
    expect(r.source).toMatch(/function __EntryWrap\(\{ children \}\) \{\s+return \(\s+<ThemeProvider>\{children\}<\/ThemeProvider>/)
    expect(r.source).toContain("<__EntryWrap><__RouterProviders>{children}</__RouterProviders></__EntryWrap>")
    expect(r.source).toContain("<__EntryWrap><App /></__EntryWrap>")
  })
})
