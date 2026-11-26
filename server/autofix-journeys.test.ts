import { describe, expect, it } from "vitest"
import { applyTextEdit, majorityLabel, renameLabel, textEdit } from "./autofix/journeys.ts"

const page = `import { Card } from "../components/card"

export function Cancelled() {
  return (
    <main className="flex flex-col gap-4 p-4">
      <h1>Booking cancelled</h1>
      <Card>We have refunded you.</Card>
    </main>
  )
}
`

describe("Journey Autofix: inconsistent labels", () => {
  it("renames a label in text and aria-label", () => {
    const r = renameLabel(`<Button>Go back</Button><a aria-label="Go back">←</a><p>Go back home</p>`, "Go back", "Back")
    expect(r.text).toBe(`<Button>Back</Button><a aria-label="Back">←</a><p>Go back home</p>`)
    expect(r.count).toBe(2)
  })
  it("takes the majority label, a tie going to the plainest", () => {
    expect(majorityLabel(["Next", "Continue", "Continue"])).toBe("Continue")
    expect(majorityLabel(["Go back", "Back"])).toBe("Back")
    expect(majorityLabel(["Return", "Go back"])).toBe("Return")
  })
})

describe("edit-text ops", () => {
  it("cover the changed lines, and replay to the same text", () => {
    const after = page.replace("<h1>Booking cancelled</h1>", "<h1>Cancelled</h1>")
    const op = textEdit("a.tsx", page, after)!
    expect(op.find).toBe("      <h1>Booking cancelled</h1>")
    expect(applyTextEdit(page, op)).toBe(after)
    expect(textEdit("a.tsx", page, page)).toBeNull()
  })
  it("refuse a file that changed under them", () => {
    const op = textEdit("a.tsx", page, page.replace("refunded", "paid"))!
    expect(() => applyTextEdit(page.replace("refunded", "credited"), op)).toThrow(/changed since/)
  })
})

describe("recorded flows and renamed labels in flows.ts", async () => {
  const { appendFlow, renameInFlows } = await import("./api/routes/journeys.ts")
  it("appends a recorded flow, leaving the file's own flows as written", () => {
    const text = 'import type { Flow } from "@/project/canvases/flows/flows"\n\nexport const flows: Flow[] = []\n'
    const once = appendFlow(text, { id: "r1", screens: [] })
    expect(once.startsWith(text)).toBe(true)
    expect(once).toContain('// Flows recorded on the canvas (Journeys › Record): no AI.\nflows.push({\n  "id": "r1"')
    expect(appendFlow(once, { id: "r2" }).match(/Flows recorded on the canvas/g)).toHaveLength(1)
  })
  it("renames a label in the flows' presses", () => {
    expect(renameInFlows('drive: ["Profile", "Go back"], x: "tab:Go back", t: "Go back home"', [{ from: "Go back", to: "Back" }])).toBe('drive: ["Profile", "Back"], x: "tab:Back", t: "Go back home"')
  })
})
