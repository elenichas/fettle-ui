import { describe, expect, it } from "vitest"
import { findingRows } from "./finding-text"

describe("findingRows", () => {
  it("splits an accessibility finding into the problem and the element, without the tag", () => {
    expect(findingRows({ text: "Accessibility: Content outside a landmark <img> on image “Aspra's white suites cut” (Phone)" })).toEqual({ what: "Content outside a landmark", where: "On image “Aspra's white suites cut” (Phone)" })
  })
  it("keeps a measured value with the problem", () => {
    expect(findingRows({ text: "Accessibility: Text contrast 1.86:1 on text “Aspra” (Phone)" })).toEqual({ what: "Text contrast 1.86:1", where: "On text “Aspra” (Phone)" })
  })
  it("places a code finding in its file", () => {
    expect(findingRows({ text: "Lint: Avoid inline styles", where: "src/a.tsx:12" })).toEqual({ what: "Avoid inline styles", where: "In src/a.tsx:12" })
  })
  it("has no second row when nothing says where", () => {
    expect(findingRows({ text: "Sticks out past the screen on Phone (390px wide)." }).where).toBeUndefined()
  })
})
