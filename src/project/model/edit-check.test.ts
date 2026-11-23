import { describe, expect, it } from "vitest"
import { editCheckOf } from "./edit-check"
import type { FrameA11y } from "../frames/project-frame"
import type { Entry } from "./types"

const f = (check: string, what: string, owner: string) => ({ check, what, value: "", level: "fail" as const, owner: { name: owner } })
const entry = { id: "sectiontitle", title: "SectionTitle" } as Entry
const owners = { SectionTitle: {}, Button: {}, TextLink: {} }

describe("the Edit tab's live check", () => {
  it("counts another component's old failures on it, and what these edits made fail here", () => {
    const current = { issues: 1, warnings: 0, findings: [f("Text contrast", "link “See all”", "TextLink")] }
    const draft = { issues: 2, warnings: 0, findings: [...current.findings, f("Text contrast", "button “Book now”", "Button")] }
    const c = editCheckOf({ current, draft } as unknown as FrameA11y, true, { entry, owners })!
    expect(c.failing).toBe(1)
    expect(c.elsewhere).toEqual({ TextLink: 1 })
    expect(c.worse.map((w) => [w.what, w.drawnBy])).toEqual([["button “Book now”", "Button"]])
  })
})
