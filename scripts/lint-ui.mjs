/**
 * Runs Fettle UI's design-system linter (tools/ui-lint, the one the scan runs on projects) on Fettle UI's own chrome,
 * so the app keeps to its theme: no raw palette colours, no one-off values, no inline styles that are not computed.
 *
 *   npm run lint:ui            report, and fail on raw colours
 *   npm run lint:ui -- --all   list every finding
 *
 * Arbitrary values the theme has no scale for (calc() widths, transition properties) and inline styles that carry
 * measured numbers (positions, sizes, colours being edited) are reported but do not fail.
 */
import path from "node:path"
import fs from "node:fs"

const root = path.resolve(import.meta.dirname, "..")
const tool = path.join(root, "tools/ui-lint")
if (!fs.existsSync(path.join(tool, "node_modules/@shadcn/lint"))) {
  console.error("The linter is not installed: npm run setup:ui-lint")
  process.exit(1)
}
const { lint } = await import(path.join(tool, "lint.mjs"))
const findings = await lint(root, { dirs: ["src/project", "src/canvas"] })
const byRule = {}
for (const f of findings) (byRule[f.rule] ??= []).push(f)
for (const [rule, list] of Object.entries(byRule)) console.log(`${String(list.length).padStart(4)}  ${rule}`)
if (process.argv.includes("--all")) for (const f of findings) console.log(`${f.file}:${f.line}  ${f.rule}  ${f.message}`)
const raw = byRule["no-raw-colors"] ?? []
if (raw.length) {
  for (const f of raw) console.error(`${f.file}:${f.line}  ${f.message}`)
  console.error(`\n${raw.length} raw colour${raw.length === 1 ? "" : "s"}: use the theme's tokens (src/index.css, src/lib/tones.ts).`)
  process.exit(1)
}
console.log(`\n${findings.length} findings, none of them raw colours.`)
