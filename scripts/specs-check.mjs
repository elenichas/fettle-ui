/**
 * npm run specs:check: checks the fix spec (specs/fixes.json) against its schema and the code
 * (src/project/specs/fixes-spec.test.ts), then prints what the check found: the gaps and contradictions it reports
 * instead of hiding (the last section of docs/specs/fixes.md, which the test keeps up to date).
 */
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

const root = path.resolve(import.meta.dirname, "..")
const run = spawnSync("npx", ["vitest", "run", "src/project/specs"], { cwd: root, stdio: "inherit" })
if (run.status !== 0) {
  console.error("\nThe fix spec has errors (above). If only docs/specs/fixes.md is out of date: npm run specs:docs")
  process.exit(run.status ?? 1)
}
const doc = fs.readFileSync(path.join(root, "docs/specs/fixes.md"), "utf8")
const found = doc.slice(doc.indexOf("## What the check found"))
console.log(`\nThe spec is valid. ${found}`)
