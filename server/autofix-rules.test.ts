/** Autofix rules (server/autofix): what each may and may not change, in Tailwind classes and in plain CSS. */
import { describe, expect, it } from "vitest"
import { autofixCode, autofixCss, cssControl, cssTokenRole, growTargets, hueOf, hueToken, lintSwaps, type AutofixConfig } from "./autofix/index.ts"
import { SHOWCASE } from "./drafts.ts"

const cfg: AutofixConfig = { text: ["foreground", "muted-foreground"], surface: ["background", "muted"], border: ["border"], typeScale: [12, 14, 16, 18, 20, 24], minText: 12, radius: [4, 8], grid: 4 } as AutofixConfig
const raw = (cls: string, tokens: string) => ({ file: "a.tsx", line: 1, column: 1, rule: "no-raw-colors", message: `"${cls}" uses the raw Tailwind palette. Nearest theme tokens: ${tokens}. Use one of those, or declare --color-<name> in app/globals.css for a new color.` })

describe("Autofix rules", () => {
  it("on one finding, makes only the changes of that finding's policies", () => {
    const code = `<div><img src={a} /><button disabled={busy} className="h-11 px-4">Go</button></div>`
    const all = autofixCode(code, [], cfg)
    expect(all.changes.map((c) => c.policy)).toEqual(["images", "disabled-state"])
    const one = autofixCode(code, [], cfg, {}, new Set(["images"]))
    expect(one.changes.map((c) => c.policy)).toEqual(["images"])
    expect(one.code).toContain(`alt=""`)
    expect(one.code).not.toContain("disabled:")
    // and the other way round: the image is left as it was
    const other = autofixCode(code, [], cfg, {}, new Set(["disabled-state"]))
    expect(other.code).not.toContain("alt=")
    expect(other.code).toContain("disabled:")
  })
  it("adds classes inside a cn() call, on its own line when the call is written over several", () => {
    const one = autofixCode(`<button disabled={off} className={cn("h-11 px-4", className)}>Go</button>`, [], cfg).code
    expect(one).toContain(`className={cn("h-11 px-4", className, "disabled:`)
    expect(one).not.toContain("${cn(")
    const many = autofixCode(`<button\n  disabled={off}\n  className={cn(\n    "h-11 px-4",\n    className,\n  )}\n>Go</button>`, [], cfg).code
    expect(many).toMatch(/className,\n\s+"disabled:[^"]+",\n\s+\)\}/)
  })
  it("gives a disabled look only to a button that can be disabled, in the theme's own muted text", () => {
    const never = autofixCode(`<button onClick={go} className="h-11 px-4">Go</button>`, [], cfg)
    expect(never.code).not.toContain("disabled:")
    expect(never.changes.filter((c) => c.policy === "disabled-state")).toHaveLength(0)
    const can = autofixCode(`<button disabled={busy} className="h-11 px-4">Go</button>`, [], cfg, { "disabled-state": "muted" })
    expect(can.code).toContain("disabled:text-muted-foreground")
    expect(can.code).not.toContain("ink-3")
    expect(autofixCode(`<button {...props} className="h-11 px-4">Go</button>`, [], cfg).code).toContain("disabled:")
  })
  it("labels a field from its placeholder, never with an invented label, and never a hidden field", () => {
    expect(autofixCode(`<input type="hidden" name="redirect" value={r} />`, [], cfg).code).not.toContain("aria-label")
    expect(autofixCode(`<input name="q" />`, [], cfg).code).not.toContain("aria-label")
    expect(autofixCode(`<input name="q" placeholder="search suites..." />`, [], cfg).code).toContain(`aria-label="Search suites"`)
  })
  it("a scroller made reachable by keyboard gets the theme's own focus ring, never another project's colour", () => {
    const strip = `<div className="flex overflow-x-auto">{tags}</div>`
    const shadcn = autofixCode(strip, [{ name: "ring", value: "#3b82f6" }, { name: "primary", value: "#111111" }], cfg, { "scroll-region": "region" }).code
    expect(shadcn).toContain("focus-visible:ring-ring")
    const noRing = autofixCode(strip, [{ name: "primary", value: "#111111" }], cfg, { "scroll-region": "region" }).code
    expect(noRing).toContain("focus-visible:ring-primary")
    const bare = autofixCode(strip, [], cfg, { "scroll-region": "region" }).code
    expect(bare).toContain("focus-visible:ring-2")
    for (const out of [shadcn, noRing, bare]) expect(out).not.toContain("ring-sea")
  })
})

describe("small checkboxes and radio buttons", () => {
  it("make a checkbox the live check measured too small 24 by 24, found by its label's first words", () => {
    const form = `<label className="flex gap-2">\n  <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />\n  I agree to the house rules\n</label>\n<input type="checkbox" />`
    const { code, changes } = growTargets(form, ["I agree to the house rul"])
    expect(code).toContain(`<input className="size-6 shrink-0" type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />`)
    expect(code.match(/size-6/g)).toHaveLength(1)
    expect(changes.map((c) => c.detail)).toEqual(["checkbox “I agree to the house rul” gets 24×24 (the live check measured it too small)"])
  })
  it("finds a radio button named by htmlFor, and leaves one that is big enough", () => {
    const form = `<input type="radio" id="late" /><label htmlFor="late">Late check-out</label>`
    expect(growTargets(form, ["Late check-out"]).code).toContain(`<input className="size-6 shrink-0" type="radio" id="late" />`)
    const big = `<label><input type="checkbox" className="size-6" /> Late check-out</label>`
    expect(growTargets(big, ["Late check-out"]).code).toBe(big)
  })
})

describe("raw palette colours", () => {
  it("moves a grey to the theme's token for its job, and leaves a hue, saying which", () => {
    const code = `<p className="text-gray-900 bg-gray-50 hover:bg-gray-100 text-orange-500 border-gray-300">x</p>`
    const r = lintSwaps(code, [raw("text-gray-900", "text-secondary-foreground, text-foreground"), raw("bg-gray-50", "bg-sidebar, bg-background"), raw("text-orange-500", "text-destructive, text-primary"), raw("border-gray-300", "border-sidebar-border")], {}, ["foreground", "background", "border", "muted"])
    expect(r.code).toContain("text-foreground")
    expect(r.code).toContain("bg-background")
    // the nearest token belonged to the sidebar: the theme's general border token is used instead
    expect(r.code).toContain("border-border")
    expect(r.code).toContain("text-orange-500")
    expect(r.left).toEqual(["text-orange-500"])
    expect(r.changes.every((c) => c.policy === "colour-tokens")).toBe(true)
  })
  it("leaves a grey too when the theme has no general token for it", () => {
    const r = lintSwaps(`"bg-gray-800"`, [raw("bg-gray-800", "bg-sidebar")], {}, ["foreground"])
    expect(r.changes).toHaveLength(0)
    expect(r.left).toEqual(["bg-gray-800"])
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

describe("themes that do not write their colours in hex", () => {
  const shadcn = { text: ["foreground", "muted-foreground"], surface: ["background", "muted"], border: ["border"], page: "background", typeScale: [12, 14, 16], minText: 12, radius: [4, 8], grid: 4 } as AutofixConfig
  const code = `<div style={{ background: "#fdfdfd", color: "#444444", borderColor: "#e3e3e3" }} className="bg-[#f3f3f3] text-[#333333]">x</div>`
  it("shadcn's bare HSL tokens: used, and written as hsl(var(--…)) so the CSS is valid", () => {
    const tokens = [{ name: "background", value: "0 0% 100%" }, { name: "foreground", value: "222.2 84% 4.9%" }, { name: "muted", value: "210 40% 96.1%" }, { name: "muted-foreground", value: "215.4 16.3% 46.9%" }, { name: "border", value: "214.3 31.8% 91.4%" }]
    const r = autofixCode(code, tokens, shadcn)
    expect(r.code).toContain(`background: "hsl(var(--background))"`)
    expect(r.code).toContain(`color: "hsl(var(--muted-foreground))"`)
    expect(r.code).toContain(`borderColor: "hsl(var(--border))"`)
    expect(r.code).toContain("bg-muted")
  })
  it("oklch tokens, and tokens that point at others", () => {
    const tokens = [{ name: "white-ish", value: "oklch(1 0 0)" }, { name: "background", value: "var(--white-ish)" }, { name: "foreground", value: "oklch(0.145 0 0)" }, { name: "muted", value: "oklch(0.97 0 0)" }, { name: "muted-foreground", value: "oklch(0.556 0 0)" }, { name: "border", value: "oklch(0.922 0 0)" }]
    const r = autofixCode(code, tokens, shadcn)
    expect(r.code).toContain(`background: "var(--background)"`)
    expect(r.code).toContain(`color: "var(--muted-foreground)"`)
    expect(r.changes.length).toBeGreaterThan(3)
  })
  it("a role the theme has no solid colour for: left as it is, never an error", () => {
    const r = autofixCode(code, [{ name: "background", value: "oklch(1 0 0 / 50%)" }], { ...shadcn, typeScale: [], radius: [] })
    expect(r.code).toContain(`color: "#444444"`)
    expect(r.code).toContain("bg-[#f3f3f3]")
    expect(autofixCode(`<p style={{ fontSize: 13, borderRadius: 6 }}>x</p>`, [], { ...shadcn, typeScale: [], radius: [] }).code).toContain("fontSize: 13")
  })
})


describe("Autofix leaves what it does not fix as written", () => {
  it("keeps an element no rule changed exactly as it is, line breaks and trailing commas included", () => {
    const code = `<motion.div\n  transition={{\n    damping: 32,\n    mass: 0.8,\n  }}\n  className="text-[14px]"\n>x</motion.div>`
    const out = autofixCode(code, [], cfg).code
    expect(out.split("\n")).toHaveLength(code.split("\n").length)
    expect(out).toContain("mass: 0.8,\n  }}")
  })
})
