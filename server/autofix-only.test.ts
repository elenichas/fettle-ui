import { describe, expect, it } from "vitest"
import { onlyLinesWith, restoreLinesWith } from "./autofix/only.ts"

const before = ['<Card className="border border-muted">', '  <p className="mt-1 text-[10px]">Note</p>', '  <button className="rounded-none">Go</button>', "</Card>"].join("\n")
const after = ['<Card className="">', '  <p className="mt-1 text-xs">Note</p>', '  <button className="rounded-md">Go</button>', "</Card>"].join("\n")

describe("Autofix for some findings only", () => {
  it("keeps the fix on the lines that carry a finding's classes, and nothing else", () => {
    expect(onlyLinesWith(before, after, [["text-[10px]"]])).toBe(before.replace("text-[10px]", "text-xs"))
    expect(onlyLinesWith(before, after, [["border", "border-muted"], ["rounded-none"]])).toBe(after.replace("text-xs", "text-[10px]"))
  })
  it("gives up when the fix added or removed lines", () => {
    expect(onlyLinesWith(before, after + "\n", [["text-[10px]"]])).toBeNull()
  })
  it("takes one fix back and keeps the others", () => {
    expect(restoreLinesWith(before, after, [["rounded-none"]])).toBe(after.replace("rounded-md", "rounded-none"))
    // every fix taken back: the original again
    expect(restoreLinesWith(before, after, [["rounded-none"], ["text-[10px]"], ["border", "border-muted"]])).toBe(before)
    expect(restoreLinesWith(before, after + "\n", [["rounded-none"]])).toBeNull()
  })
})
