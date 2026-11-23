/**
 * The fix spec's check (npm run specs:check): it is valid, names only what exists, and docs/specs/fixes.md is made
 * from it as it is now. SPECS_WRITE=1 (npm run specs:docs) writes the page instead of comparing it.
 */
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { ROOT, checkSpec } from "./check"
import { fixesDoc } from "./doc"
import { SPEC } from "./fixes"
import { RULES } from "../model/rules"

const DOC = path.join(ROOT, "docs/specs/fixes.md")

describe("the fix spec (specs/fixes.json)", async () => {
  const report = await checkSpec()

  it("is valid and names only what exists", () => {
    expect(report.errors).toEqual([])
  })

  it("is what docs/specs/fixes.md says (npm run specs:docs)", () => {
    const doc = fixesDoc(SPEC, RULES, report)
    if (process.env.SPECS_WRITE) {
      fs.mkdirSync(path.dirname(DOC), { recursive: true })
      fs.writeFileSync(DOC, doc)
    }
    expect(fs.existsSync(DOC) ? fs.readFileSync(DOC, "utf8") : "", "docs/specs/fixes.md is out of date: run npm run specs:docs").toBe(doc)
  })
})

describe("the check", () => {
  it("catches a spec that names what does not exist", async () => {
    const broken = structuredClone(SPEC)
    const t = broken.issueTypes.find((x) => x.id === "contrast")!
    t.rules.push("fettle/no-such-rule")
    t.actions[0].policies!.push("no-such-policy")
    t.actions[0].steps!.push("noSuchStep")
    t.examples.push({ rule: "fettle/contrast", level: "issue", text: "Lint: something else" })
    broken.actions.find((a) => a.id === "autofix")!.implementation.push({ id: "ghost", fn: "ghost", file: "server/autofix/only.ts", runBy: "server/api/routes/fixes.ts", does: "nothing" })
    const { errors } = await checkSpec(broken)
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("no rule \"fettle/no-such-rule\""),
        expect.stringContaining("no policy \"no-such-policy\""),
        expect.stringContaining("step \"noSuchStep\""),
        expect.stringContaining("the example “Lint: something else”"),
        expect.stringContaining("exports no function ghost"),
      ]),
    )
  })

  it("reports a rule no issue type lists, instead of hiding it", async () => {
    const less = structuredClone(SPEC)
    const t = less.issueTypes.find((x) => x.id === "fits")!
    t.rules = []
    t.examples = []
    delete t.explanations["fettle/reflow"]
    const { findings } = await checkSpec(less)
    expect(findings.find((f) => f.title.startsWith("Rules no issue type lists"))?.items).toContain("fettle/reflow (Fits the screen)")
  })
})

describe("the spec page the app serves (/__canvas/specs/page)", async () => {
  const { specPageHtml, inline } = await import("./page")
  const html = specPageHtml(fs.readFileSync(DOC, "utf8"))
  it("has an anchor for every issue type and policy the app links to", () => {
    for (const t of SPEC.issueTypes) expect(html, t.id).toContain(`<a id="${t.id}"></a>`)
    for (const p of SPEC.policies) expect(html, p.id).toContain(`<a id="policy-${p.id}"></a>`)
  })
  it("turns the generator's Markdown into HTML, escaping what it quotes", () => {
    expect(inline("**Button:** “Autofix” on `<div>` [WCAG](https://w3.org/x) and *instead*")).toBe('<strong>Button:</strong> “Autofix” on <code>&lt;div&gt;</code> <a href="https://w3.org/x" target="_blank" rel="noreferrer">WCAG</a> and <em>instead</em>')
    expect(specPageHtml("| A | B |\n|---|---|\n| x \\| y | `z` |\n\n- one\n- two")).toContain("<td>x | y</td><td><code>z</code></td>")
    expect(html).not.toMatch(/\n\|/)
  })
})
