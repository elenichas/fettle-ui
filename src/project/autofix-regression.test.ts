/**
 * Autofix against real code from the repos the canvas has been used on: each fixture is a file as its repo had it
 * (src/project/__fixtures__/autofix/<name>/input.*.txt) with that project's own tokens, settings and lint findings
 * (meta.json), and what the rules make of it (expected.*.txt, with the list of changes). A rule change that alters
 * any of them shows up here as a diff to read, before it reaches anyone's repo. To accept a new result on purpose:
 * npx vitest run src/project/autofix-regression.test.ts -u
 */
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { autofixCode, autofixCss, growTargets, lintSwaps } from "../../vite.autofix"

const dir = path.join(import.meta.dirname, "__fixtures__/autofix")
const read = (name: string, file: string) => fs.readFileSync(path.join(dir, name, file), "utf8")
const report = (code: string, changes: Array<{ rule: string; detail: string; policy?: string }>, left: string[] = []) =>
  `${changes.length} change${changes.length === 1 ? "" : "s"}${left.length ? `, ${left.length} left for a person` : ""}\n${changes.map((c) => `- [${c.policy ?? c.rule}] ${c.detail}`).join("\n")}${left.length ? `\nleft: ${left.join(" ")}` : ""}\n\n${"=".repeat(80)}\n${code}`

describe("Autofix on real code", () => {
  for (const name of ["arden-loading-overlay", "saas-login", "landytech-shell"]) {
    it(name, async () => {
      const meta = JSON.parse(read(name, "meta.json"))
      const input = read(name, "input.tsx.txt")
      const one = autofixCode(input, meta.tokens, meta.autofix)
      const two = lintSwaps(one.code, meta.lint, {}, meta.tokens.map((t: { name: string }) => t.name), Object.fromEntries(meta.tokens.map((t: { name: string; value: string }) => [t.name, t.value])))
      const three = growTargets(two.code, meta.targets)
      const changes = [...one.changes, ...two.changes, ...three.changes]
      // the rules never produce code that does not parse, and never touch what they do not report
      expect(three.code === input).toBe(changes.length === 0)
      await expect(report(three.code, changes, two.left)).toMatchFileSnapshot(path.join(dir, name, "expected.tsx.txt"))
    })
  }
  it("parcel-text-button (plain CSS)", async () => {
    const meta = JSON.parse(read("parcel-text-button", "meta.json"))
    const input = read("parcel-text-button", "input.css.txt")
    const r = autofixCss(input, { selector: meta.selector, theme: meta.theme, themes: meta.themes, policies: {} })
    // only the component's own rules change
    const changed = r.code.split("\n").filter((l, i) => l !== input.split("\n")[i])
    expect(changed.every((l) => l.includes(".text-button"))).toBe(true)
    await expect(report(changed.join("\n"), r.changes)).toMatchFileSnapshot(path.join(dir, "parcel-text-button", "expected.css.txt"))
  })
})
