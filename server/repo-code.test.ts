import { describe, expect, it } from "vitest"
import { swapTransform } from "./repo-code.ts"

const swap = "/canvas/swap.ts"

describe("swapTransform", () => {
  it("wraps a function component and keeps the original under another name", () => {
    const out = swapTransform(`export function Button(props) {\n  return <button {...props} />\n}\n`, swap)!.code
    expect(out).toMatch(/^export function Button\(props, \.\.\.rest\) \{ .*__canvasRender\("Button", Button__orig, props\) \} function Button__orig\(props\) \{$/m)
    expect(out).toContain(`import { __canvasRender, __canvasDeclare } from "${swap}"`)
    expect(out).toContain(`__canvasDeclare(["Button"])`)
  })
  it("wraps a const component (arrow, forwardRef, memo) with a hoisted function at the end", () => {
    const out = swapTransform(`const Chip = ({ on }) => <i />\nexport const Card = forwardRef((p, ref) => <div ref={ref} />)\n`, swap)!.code
    expect(out).toContain("const Chip__orig = ({ on }) => <i />")
    expect(out).toContain("const Card__orig = forwardRef(")
    expect(out).toMatch(/\nfunction Chip\(props, \.\.\.rest\)/)
    expect(out).toMatch(/\nexport function Card\(props, \.\.\.rest\)/)
  })
  it("declares the originals by file, so a frame can render a local component on its own", () => {
    const out = swapTransform(`function Row() { return null }\n`, swap, "src/a.tsx")!.code
    expect(out).toContain(`__canvasDeclare(["Row"], "src/a.tsx", { Row: Row__orig })`)
  })
  it("keeps every line where it was, so source locations still match the repo", () => {
    const code = `import x from "y"\n\nexport function A() {\n  return null\n}\n\nfunction b() {}\n`
    const out = swapTransform(code, swap)!.code.split("\n")
    code.split("\n").forEach((line, i) => line.includes("function A") || expect(out[i]).toBe(line))
  })
  it("leaves a file with no components alone", () => {
    expect(swapTransform(`export const answer = 42\nfunction helper() {}\n`, swap)).toBeNull()
  })
})
