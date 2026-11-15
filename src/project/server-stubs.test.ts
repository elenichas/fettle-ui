import { describe, expect, it } from "vitest"
import { exportNames, isServerActionFile, serverActionStub } from "../../vite.stubs"

describe("server action files get stand-ins in previews", () => {
  const actions = `'use server';\n\nimport { db } from '@/lib/db/drizzle';\nexport const signIn = validatedAction(schema, async () => {});\nexport async function signOut() {}\nexport { updateTeam as renameTeam, type Thing }\n`
  it("are recognised by their first statement, after comments", () => {
    expect(isServerActionFile(actions)).toBe(true)
    expect(isServerActionFile(`// auth\n/* x */\n"use server"\nexport async function a() {}`)).toBe(true)
    expect(isServerActionFile(`import x from "y"\n"use server"`)).toBe(false)
    expect(isServerActionFile(`"use client"\nexport function A() {}`)).toBe(false)
  })
  it("keep every export name, and nothing they import", () => {
    expect(exportNames(actions).sort()).toEqual(["renameTeam", "signIn", "signOut"])
    const stub = serverActionStub(actions, "app/(login)/actions.ts")!
    expect(stub).not.toContain("drizzle")
    expect(stub).toContain("export const signIn = action(")
    expect(stub).toContain("export const renameTeam = action(")
  })
  it("leave other files alone", () => {
    expect(serverActionStub(`export function Button() {}`, "button.tsx")).toBeNull()
  })
})
