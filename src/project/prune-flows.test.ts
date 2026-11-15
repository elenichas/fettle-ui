import { describe, expect, it } from "vitest"
// @ts-expect-error: a plain .mjs module of the onboarding scripts
import { pruneFlowsSource } from "../../scripts/onboard/prune-flows.mjs"

/** Run the generated flows.ts (type annotations stripped) and return its flows. */
async function run(written: unknown[], failed: Record<string, string>) {
  const src = (pruneFlowsSource as (t: string, f: Record<string, string>) => string)(`export const flows: Flow[] = ${JSON.stringify(written)}\n`, failed).replace(/: Flow\[\]/g, "")
  return (await import(`data:text/javascript,${encodeURIComponent(src)}`)).flows as Array<{ id: string; screens: Array<{ id: string }> }>
}
const flow = (id: string, n: number) => ({ id, screens: Array.from({ length: n }, (_, i) => ({ id: `s${i + 1}` })) })

describe("onboarding drops unreachable flow screens (F08)", () => {
  it("keeps a healthy flow whole, and cuts a failing one before its first unreachable screen", async () => {
    const flows = await run([flow("ok", 2), flow("bad", 3)], { "bad/s2": "could not press" })
    expect(flows.find((f) => f.id === "ok")!.screens.map((s) => s.id)).toEqual(["s1", "s2"])
    expect(flows.find((f) => f.id === "bad")!.screens.map((s) => s.id)).toEqual(["s1"])
  })
  it("drops a flow whose first screen fails, and keeps one-screen and empty-free flows", async () => {
    const flows = await run([flow("gone", 2), flow("one", 1)], { "gone/s1": "does not render" })
    expect(flows.map((f) => f.id)).toEqual(["one"])
  })
})
