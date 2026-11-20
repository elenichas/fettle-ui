import { describe, expect, it } from "vitest"
import { addConfirm, addWayBack, applyTextEdit, majorityLabel, renameLabel, textEdit } from "./autofix/journeys.ts"

const button = { name: "Button", from: "src/components/button.tsx" }

const page = `import { Link } from "react-router"
import { Card } from "../components/card"

export function Cancelled() {
  return (
    <main className="flex flex-col gap-4 p-4">
      <h1>Booking cancelled</h1>
      <Card>We have refunded you.</Card>
    </main>
  )
}
`

describe("Journey Autofix: no way back", () => {
  it("gives a page a Back control, going back with the app's router", () => {
    const r = addWayBack(page, "src/screens/cancelled.tsx", { component: "Cancelled", overlay: false, button, aliasRoot: "src" })
    if ("ai" in r) throw new Error(r.ai)
    expect(r.text).toContain('import { Link, useNavigate } from "react-router"')
    expect(r.text).toContain("  const navigate = useNavigate()\n  return (")
    expect(r.text).toContain('<main className="flex flex-col gap-4 p-4">\n      <Button onClick={() => navigate(-1)}>Back</Button>\n      <h1>')
    expect(r.text).toContain('import { Button } from "../components/button"')
  })
  it("uses the navigate the component already has, and the variant the file's quiet buttons use", () => {
    const has = page.replace("export function Cancelled() {\n", 'export function Cancelled() {\n  const go = useNavigate()\n').replace('import { Link }', "import { Link, useNavigate }").replace("<Card>", '<Button variant="secondary">Help</Button><Card>')
    const r = addWayBack(has, "src/screens/cancelled.tsx", { component: "Cancelled", overlay: false, button })
    if ("ai" in r) throw new Error(r.ai)
    expect(r.text).toContain('<Button variant="secondary" onClick={() => go(-1)}>Back</Button>')
    expect(r.text.match(/useNavigate\(\)/g)).toHaveLength(1)
  })
  it("goes back in the browser's history in an app with no router", () => {
    const r = addWayBack(page.replace(/import \{ Link \} from "react-router"\n/, ""), "a.tsx", { component: "Cancelled", overlay: false })
    if ("ai" in r) throw new Error(r.ai)
    expect(r.text).toContain('<button type="button" onClick={() => history.back()}>Back</button>')
  })
  it("gives a library Sheet its own Close", () => {
    const sheet = `import { Sheet, SheetContent } from "@/components/ui/sheet"
export function Share({ open }: { open: boolean }) {
  return (
    <Sheet open={open}>
      <SheetContent side="bottom">
        <p>Share this stay</p>
      </SheetContent>
    </Sheet>
  )
}
`
    const r = addWayBack(sheet, "src/share.tsx", { component: "Share", overlay: true, button: { name: "Button", from: "src/components/ui/button.tsx" }, aliasRoot: "src" })
    if ("ai" in r) throw new Error(r.ai)
    expect(r.text).toContain('import { Sheet, SheetContent, SheetClose } from "@/components/ui/sheet"')
    expect(r.text).toContain('<SheetContent side="bottom">\n        <SheetClose asChild>\n          <Button>Close</Button>\n        </SheetClose>')
  })
  it("leaves an overlay drawn by hand to AI", () => {
    const r = addWayBack(`export function Pop() {\n  return (\n    <div role="dialog">Hi</div>\n  )\n}\n`, "p.tsx", { component: "Pop", overlay: true })
    expect(r).toHaveProperty("ai")
  })
})

const profile = `export function Profile() {
  const cancel = () => navigate("/cancelled")
  return (
    <main>
      <Button variant="secondary" onClick={cancel}>Cancel booking</Button>
    </main>
  )
}
`

describe("Journey Autofix: no confirmation", () => {
  it("asks with the browser's confirm() when the library has no AlertDialog", () => {
    const r = addConfirm(profile, "p.tsx", { label: "Cancel booking", question: "Cancel this booking?" })
    if ("ai" in r) throw new Error(r.ai)
    expect(r.text).toContain('<Button variant="secondary" onClickCapture={(event) => {\n        if (!window.confirm("Cancel this booking?")) event.stopPropagation()\n      }} onClick={cancel}>Cancel booking</Button>')
  })
  it("puts the library's AlertDialog in front of the control when it has one", () => {
    const r = addConfirm(profile, "src/p.tsx", { label: "Cancel booking", question: "Cancel this booking?", alertDialog: { from: "src/components/ui/alert-dialog.tsx" }, aliasRoot: "src" })
    if ("ai" in r) throw new Error(r.ai)
    expect(r.text).toContain('<AlertDialogTrigger asChild>\n          <Button variant="secondary">Cancel booking</Button>')
    expect(r.text).toContain("<AlertDialogAction onClick={cancel}>Cancel booking</AlertDialogAction>")
    expect(r.text).toContain('from "./components/ui/alert-dialog"')
  })
  it("leaves a link, a control written twice, or one it cannot find to AI", () => {
    expect(addConfirm(profile.replace(" onClick={cancel}", ""), "p.tsx", { label: "Cancel booking", question: "?" })).toHaveProperty("ai")
    expect(addConfirm(profile.replace("</main>", "<b>Cancel booking</b></main>"), "p.tsx", { label: "Cancel booking", question: "?" })).toHaveProperty("ai")
    expect(addConfirm(profile, "p.tsx", { label: "Delete", question: "?" })).toHaveProperty("ai")
  })
})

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

describe("Journey Autofix: a way back in an app with a router the file does not import yet", () => {
  it("imports the router's useNavigate", () => {
    const r = addWayBack(page.replace(/import \{ Link \} from "react-router"\n/, ""), "a.tsx", { component: "Cancelled", overlay: false, router: "react-router" })
    if ("ai" in r) throw new Error(r.ai)
    expect(r.text.startsWith('import { useNavigate } from "react-router"\n')).toBe(true)
    expect(r.text).toContain('<button type="button" onClick={() => navigate(-1)}>Back</button>')
  })
})
