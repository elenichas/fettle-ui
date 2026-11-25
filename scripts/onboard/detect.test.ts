import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
// @ts-expect-error: plain .mjs modules of the onboarding scripts
import { detect, detectThemes } from "./detect.mjs"
// @ts-expect-error: plain .mjs modules of the onboarding scripts
import { findLibrary, previewCss } from "./setup.mjs"
// @ts-expect-error: plain .mjs modules of the scanner
import { readCss, rootTokens } from "../css-tokens.mjs"

/** A repo on disk, from { path: contents }. */
const dirs: string[] = []
function repo(files: Record<string, string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "onboard-"))
  dirs.push(dir)
  for (const [f, text] of Object.entries(files)) fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }), fs.writeFileSync(path.join(dir, f), text)
  return dir
}
afterAll(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })))

const vars = (n: number, v: string) => Array.from({ length: n }, (_, i) => `  --c${i}: ${v};`).join("\n")
const tokensCss = `:root, [data-theme="landytech"] {\n${vars(5, "#2563eb")}\n}\n[data-theme="alder"] {\n${vars(5, "#243e60")}\n}\n`

describe("brand themes on a data attribute", () => {
  it("are appearances of the app theme, the root's own brand first", () => {
    const dir = repo({ "src/index.css": '@import "./tokens.css";\n', "src/tokens.css": tokensCss })
    const [app] = detectThemes([path.join(dir, "src/index.css"), path.join(dir, "src/tokens.css")], dir).themes
    expect(app.appearances).toEqual([
      { id: "landytech", name: "Landytech", selector: ":root", attrs: { "data-theme": "landytech" } },
      { id: "alder", name: "Alder", selector: '[data-theme="alder"]', attrs: { "data-theme": "alder" } },
    ])
  })
  it("leave light and dark as they were", () => {
    const dir = repo({ "a.css": `:root {\n${vars(5, "#fff")}\n}\n[data-theme="dark"] {\n${vars(5, "#000")}\n}\n` })
    const [app] = detectThemes([path.join(dir, "a.css")], dir).themes
    expect(app.appearances.map((a: { id: string }) => a.id)).toEqual(["light", "dark"])
  })
})

describe("tokens", () => {
  it("follow the stylesheet's own imports, and :root in a selector list", () => {
    const dir = repo({ "src/index.css": '@import "tailwindcss";\n@import "./design-system/tokens.css";\n', "src/design-system/tokens.css": tokensCss })
    const t = rootTokens(readCss(path.join(dir, "src/index.css")))
    expect(t).toHaveLength(5)
    expect(t[0]).toEqual({ name: "c0", value: "#2563eb" })
  })
  it("stop at the end of :root (a .dark block after it is not :root)", () => {
    const css = `@layer base {\n  :root {\n    --bg: #fff;\n  }\n  .dark {\n    --bg: #000;\n  }\n}\n`
    expect(rootTokens(css)).toEqual([{ name: "bg", value: "#fff" }])
  })
})

describe("the library", () => {
  it("takes a long file many screens import several parts from", () => {
    const kit = `${Array.from({ length: 6 }, (_, i) => `export function Part${i}() { return null }`).join("\n")}\n${"// ...\n".repeat(420)}`
    const page = (n: number) => `import { Part0, Part1 } from "../components/wealth-ui"\nexport function Page${n}() { return null }\n${"// ...\n".repeat(500)}`
    const dir = repo({ "src/components/wealth-ui.tsx": kit, "src/pages/a.tsx": page(1), "src/pages/b.tsx": page(2), "src/pages/c.tsx": page(3) })
    expect(findLibrary(dir, { sourceDirs: ["src"] })).toContain("src/components/wealth-ui.tsx")
  })
})

describe("a Figma Make export", () => {
  it("is a React app though react is only a peer dependency", () => {
    const pkg = { name: "@figma/my-make-file", dependencies: { vite: "6.3.5", tailwindcss: "4.1.12" }, peerDependencies: { react: "18.3.1", "react-dom": "18.3.1" } }
    const dir = repo({
      "package.json": JSON.stringify(pkg),
      "index.html": '<div id="root"></div><script type="module" src="/src/main.tsx"></script>',
      "src/main.tsx": 'import "./styles/index.css"\n',
      "src/styles/index.css": '@import "./theme.css";\n',
      "src/styles/theme.css": ":root {\n  --background: #fff;\n}\n",
      "src/app/App.tsx": "export default function App() { return null }\n",
    })
    const { react, framework, config } = detect(dir)
    expect(react).toBe(true)
    expect(framework).toBe("vite")
    expect(config.kind).toBeUndefined()
    expect(config.css).toBe("src/styles/index.css")
  })
})

describe("preview.css", () => {
  it("of a page project with Tailwind does not import a theme.css its scan never writes", () => {
    const css = previewCss({ id: "p", kind: "page", css: "" }, { styling: "tailwind" })
    expect(css).not.toContain("theme.css")
  })
})
