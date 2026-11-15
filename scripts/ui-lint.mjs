/**
 * shadcn's design-system linter (@shadcn/lint) as one of the scan's detectors: hard-coded palette colours, arbitrary
 * values, inline styles, classes Tailwind cannot generate, classes built at runtime, and library components restyled
 * through className. Deterministic, no AI. Optional: it runs when tools/ui-lint is installed (npm run setup:ui-lint)
 * and the repo uses Tailwind v4, and the scan says why when it does not.
 */
import fs from "node:fs"
import path from "node:path"

const tool = path.resolve(import.meta.dirname, "../tools/ui-lint")

/** Tailwind v4: the version the repo depends on, or a stylesheet that imports "tailwindcss" (v4's entry). */
function tailwindV4(repo, cssFile) {
  const pkg = JSON.parse(fs.existsSync(path.join(repo, "package.json")) ? fs.readFileSync(path.join(repo, "package.json"), "utf8") : "{}")
  const v = { ...pkg.dependencies, ...pkg.devDependencies }.tailwindcss
  if (v) return /^[\^~>=\s]*4/.test(v) || /^(latest|next)$/.test(v)
  return !!cssFile && fs.existsSync(cssFile) && /@import\s+["']tailwindcss["']/.test(fs.readFileSync(cssFile, "utf8"))
}

/** { ran, tool, version?, reason?, findings } for the scan. */
export async function uiLint(repo, { dirs, cssFile }) {
  const base = { tool: "@shadcn/lint", findings: [] }
  if (!fs.existsSync(path.join(tool, "node_modules", "@shadcn", "lint"))) return { ...base, ran: false, reason: "not installed (npm run setup:ui-lint)" }
  if (!tailwindV4(repo, cssFile)) return { ...base, ran: false, reason: "the repo does not use Tailwind v4, which the linter needs" }
  // shadcn projects say where their components live (components.json › aliases.ui)
  const cj = path.join(repo, "components.json")
  const ui = fs.existsSync(cj) ? JSON.parse(fs.readFileSync(cj, "utf8")).aliases?.ui : undefined
  try {
    const { lint, VERSION } = await import(path.join(tool, "lint.mjs"))
    const findings = await lint(repo, { dirs, ui })
    return { ...base, ran: true, version: VERSION, findings }
  } catch (e) {
    return { ...base, ran: false, reason: `it failed: ${String(e?.message ?? e).split("\n")[0].slice(0, 200)}` }
  }
}
