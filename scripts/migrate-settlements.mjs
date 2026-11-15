#!/usr/bin/env node
/**
 * Settlements of live findings used to be shared project-wide ("*"), so one could hide another component's failure on
 * an element with the same label. They are now shared per owner ("*@Button"). This moves each old "*" settlement to
 * its owner, found in the saved live results: when exactly one owner has that finding. The others are kept apart under
 * "*unscoped" (not applied) and listed, to be settled again on the canvas.
 *
 *   node scripts/migrate-settlements.mjs <project-id>
 */
import fs from "node:fs"
import path from "node:path"

const id = process.argv[2]
const root = path.resolve(import.meta.dirname, "..")
const stateDir = process.env.CANVAS_STATE ? path.resolve(process.env.CANVAS_STATE) : path.join(root, ".canvas")
const file = path.join(root, "src/projects", id, "review", "dispositions.json")
if (!fs.existsSync(file)) {
  console.log(`${id}: no settlements`)
  process.exit(0)
}
const map = JSON.parse(fs.readFileSync(file, "utf8"))
const legacy = map["*"] ?? {}
if (!Object.keys(legacy).length) {
  console.log(`${id}: nothing to migrate`)
  process.exit(0)
}
// the same normalisation as findingKey in src/project/decisions.ts
const key = (text) => text.replace(/^Accessibility: /, "").replace(/ \d+(\.\d+)?(:1|px| ?×\d+px)/g, "").replace(/ \((Phone|Tablet|Desktop)\)$/, "").replace(/\d+/g, "#").trim()
const results = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(stateDir, "results", `${id}.json`), "utf8")).results ?? {}
  } catch {
    return {}
  }
})()
const owners = new Map()
for (const r of Object.values(results))
  for (const f of r?.findings ?? []) {
    const k = key(`Accessibility: ${f.check} ${f.value} on ${f.what}`)
    if (f.owner?.name) owners.set(k, new Set([...(owners.get(k) ?? []), f.owner.name]))
  }
let moved = 0
const unscoped = {}
for (const [k, d] of Object.entries(legacy)) {
  const o = [...(owners.get(key(k)) ?? [])]
  if (o.length === 1) {
    map[`*@${o[0]}`] = { ...(map[`*@${o[0]}`] ?? {}), [k]: d }
    moved++
  } else unscoped[k] = { ...d, owners: o }
}
delete map["*"]
if (Object.keys(unscoped).length) map["*unscoped"] = Object.fromEntries(Object.entries(unscoped).map(([k, { owners: _o, ...d }]) => [k, d]))
fs.writeFileSync(file, JSON.stringify(map, null, 2) + "\n")
console.log(`${id}: ${moved} settlement${moved === 1 ? "" : "s"} moved to their owner; ${Object.keys(unscoped).length} to settle again:`)
for (const [k, d] of Object.entries(unscoped)) console.log(`  - ${k} (${d.owners.length ? `owned by ${d.owners.join(", ")}` : "no saved result"})`)
