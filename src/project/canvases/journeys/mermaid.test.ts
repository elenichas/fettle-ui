import { describe, expect, it } from "vitest"
import { project } from "../../__fixtures__/project"
import { screenGraph } from "../map/map"
import { flowMermaid, mapMermaid } from "./mermaid"

const graph = screenGraph(project)

describe("Mermaid export", () => {
  it("writes the whole map: each screen once, overlays rounded, changed arrows dotted, places off the canvas dashed", () => {
    const m = mapMermaid(graph)
    expect(m.split("\n")[0]).toBe("flowchart LR")
    expect(m.match(/\["Home"\]/g)).toHaveLength(1)
    expect(m).toContain('("Share")')
    expect(m).toMatch(/s\d+ -\.->\|"[^"]*"\| s\d+/)
    expect(m).toContain('(("Print dialog (not on the canvas)"))')
    expect(m).toContain("class ")
  })
  it("writes one flow in order, numbered, with each step's action", () => {
    const m = flowMermaid(project.flows[0], graph)
    expect(m).toContain('s1["1. Home"]')
    expect(m).toContain('s1 -->|"Tap “Open details”"| s2')
    expect(m).toContain('s3("3. Share")')
  })
  it("keeps quotes from breaking a label", () => {
    expect(flowMermaid({ ...project.flows[0], screens: [{ ...project.flows[0].screens[0], title: 'Say "hi"' }] }, graph)).toContain("#quot;hi#quot;")
  })
})
