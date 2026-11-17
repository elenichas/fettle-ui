import { describe, expect, it } from "vitest"
import { bakeEdits, classesFor, withClasses, writeClasses } from "./autofix/edit-classes.ts"

const theme = { tokens: ["foreground", "primary", "primary-foreground", "muted", "muted-foreground", "card"], typeSteps: { xs: 12, sm: 14, base: 16 } }
const notice = `export function Notice({ title, children }) {
  return (
    <div className="rounded-lg bg-primary p-4">
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </div>
  )
}`

describe("an edit made by hand, written into the code by rule", () => {
  it("turns theme colours, weights and sizes on the scale into classes, and leaves the rest", () => {
    const r = classesFor({ color: "var(--primary-foreground)", "font-weight": "700", "font-size": "16px", translate: "4px 0px", "background-color": "#ff0000" }, theme)
    expect(r.set.map((s) => s.cls)).toEqual(["text-primary-foreground", "font-bold", "text-base"])
    expect(r.rest).toEqual({ translate: "4px 0px", "background-color": "#ff0000" })
    // a size off the scale has no class: it stays a visual edit
    expect(classesFor({ "font-size": "15px" }, theme).set).toEqual([])
  })
  it("replaces the class that said the same kind of thing, and only that one", () => {
    expect(withClasses("text-sm font-medium text-foreground", [{ group: "text-colour", cls: "text-primary-foreground" }, { group: "weight", cls: "font-bold" }], theme.tokens)).toBe("text-sm text-primary-foreground font-bold")
    // the size is not the colour; a hover colour is not this colour; a template's own parts stay where they are
    expect(withClasses("text-sm hover:text-foreground ${className}", [{ group: "text-colour", cls: "text-primary" }], theme.tokens)).toBe("text-sm hover:text-foreground text-primary ${className}")
  })
  it("writes them on the one element in the code that drew what was edited", () => {
    const set = classesFor({ color: "var(--primary-foreground)" }, theme).set
    const out = writeClasses(notice, { tag: "p", cls: "text-sm font-medium text-foreground" }, set, theme.tokens)!
    expect(out).toContain('<p className="text-sm font-medium text-primary-foreground">{title}</p>')
    expect(out).toContain('<p className="mt-1 text-sm text-muted-foreground">{children}</p>')
  })
  it("never guesses: no element that fits, two that fit, or an inline style that would win", () => {
    const set = classesFor({ color: "var(--primary)" }, theme).set
    expect(writeClasses(notice, { tag: "p", cls: "text-lg" }, set, theme.tokens)).toBeNull()
    const twice = notice.replace("mt-1 text-sm text-muted-foreground", "text-sm font-medium text-foreground")
    expect(writeClasses(twice, { tag: "p", cls: "text-sm font-medium text-foreground" }, set, theme.tokens)).toBeNull()
    expect(writeClasses(`<h1 style={{ fontSize: 26 }}>{title}</h1>`, { tag: "h1", cls: "" }, set, theme.tokens)).toBeNull()
  })
  it("finds an element whose classes are a template with the caller's added", () => {
    const card = "<div className={`rounded-lg bg-card p-6 ${className}`} {...props} />"
    const out = writeClasses(card, { tag: "div", cls: "rounded-lg bg-card p-6 flex" }, classesFor({ "background-color": "var(--muted)" }, theme).set, theme.tokens)
    expect(out).toBe("<div className={`rounded-lg p-6 bg-muted ${className}`} {...props} />")
  })
  it("writes one line of code for three samples of a component, and keeps what belongs elsewhere", () => {
    const title = { tag: "p", cls: "text-sm font-medium text-foreground", author: "Notice" }
    const styles = { color: "var(--primary-foreground)", "font-weight": "700" }
    const edits = [
      { selector: "a", label: "", styles },
      { selector: "b", label: "", styles },
      { selector: "c", label: "", styles: { ...styles, translate: "2px 0px" } },
      // drawn by another component: not this code's to change
      { selector: "d", label: "", styles },
      // no class says this: it stays a visual edit
      { selector: "e", label: "", styles: { color: "#123456" } },
    ]
    const r = bakeEdits(notice, "Notice", edits, { a: title, b: title, c: title, d: { ...title, author: "Card" }, e: title }, theme)
    expect(r.code).toContain('<p className="text-sm text-primary-foreground font-bold">{title}</p>')
    expect(r.baked).toBe(3)
    expect(r.remaining.map((e) => e.selector)).toEqual(["c", "d", "e"])
    expect(r.remaining[0].styles).toEqual({ translate: "2px 0px" })
    expect(r.foreign).toEqual([{ selector: "d", author: "Card" }])
  })
})
