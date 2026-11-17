import { describe, expect, it } from "vitest"
import type { ScanLint } from "../model/lint"
import { healthOf, lintStatus } from "./project-health"
import type { Project } from "@/projects"

const arbitrary = (message: string) => ({ file: "a.tsx", line: 1, column: 1, rule: "no-arbitrary-values", message })

describe("what the canvas says when a detector did not run", () => {
  const project = (lint: ScanLint | undefined) => ({ manifest: { id: "p", name: "P" }, config: { repo: "../p" }, scan: { lint } }) as unknown as Project
  it("names a missing linter and a failed one, not a repo it does not apply to", () => {
    expect(lintStatus(project({ ran: false, tool: "@shadcn/lint", reason: "not installed (npm run setup:ui-lint)", findings: [] })).state).toBe("missing")
    expect(healthOf(project({ ran: false, tool: "@shadcn/lint", reason: "not installed (npm run setup:ui-lint)", findings: [] })).map((p) => [p.id, p.command])).toEqual([["lint", "npm run setup:ui-lint"]])
    expect(healthOf(project({ ran: false, tool: "@shadcn/lint", reason: "it failed: boom", findings: [] }))[0].title).toMatch(/failed/)
    expect(healthOf(project({ ran: false, tool: "@shadcn/lint", reason: "the repo does not use Tailwind v4, which the linter needs", findings: [] }))).toEqual([])
    expect(healthOf(project({ ran: true, tool: "@shadcn/lint", version: "1", findings: [] }))).toEqual([])
  })
  it("says the findings are old when they were kept from an earlier scan", () => {
    const p = project({ ran: false, tool: "@shadcn/lint", reason: "not installed (npm run setup:ui-lint)", stale: { commit: "abc1234" }, findings: [arbitrary('"text-[15px]" hardcodes an off-token value.')] })
    expect(healthOf(p)[0].effect).toMatch(/older scan, at abc1234/)
    expect(lintStatus(p).text).toMatch(/showing 1 from abc1234/)
  })
  it("names the repo's packages when none are installed", () => {
    const [p] = healthOf(project(undefined), { branch: "main", watch: "main", local: "a", remote: "a", dirty: false, behind: false, lastCheck: "", packages: { missing: true, install: "pnpm install" } })
    expect([p.id, p.command, p.where]).toEqual(["packages", "pnpm install", "../p"])
  })
})
