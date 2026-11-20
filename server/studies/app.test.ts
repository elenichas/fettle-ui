import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { guessSettings, looksLive, parseEnv, publicSettings } from "./app.ts"

describe("looksLive", () => {
  it("asks before a link that may be the live app", () => {
    expect(looksLive("https://arden.house")).toBe(true)
    expect(looksLive("https://www.example.com/app")).toBe(true)
  })
  it("does not ask for this machine, staging or previews", () => {
    for (const u of ["http://localhost:5173", "http://127.0.0.1:5193/x", "https://staging.example.com", "https://my-app-git-fix-me.vercel.app", "https://pr-42.example.com", "https://deploy-preview-3--site.netlify.app", "not a url"]) expect(looksLive(u)).toBe(false)
  })
})

describe("parseEnv", () => {
  it("reads NAME=value lines", () => {
    expect(parseEnv("A=1\n# no\n\nB = \"two words\"\nbad line")).toEqual({ A: "1", B: "two words" })
  })
})

describe("guessSettings", () => {
  it("uses the repo's own scripts and package manager, told the port", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fettle-app-"))
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ scripts: { dev: "vite", build: "vite build", preview: "vite preview" } }))
    fs.writeFileSync(path.join(dir, "pnpm-lock.yaml"), "")
    const s = guessSettings({ id: "x", repo: dir, abs: dir })
    expect(s.dev).toBe("pnpm run dev --port {port} --strictPort --host 127.0.0.1")
    expect(s.build).toBe("pnpm run build")
    expect(s.preview).toBe("pnpm run preview --port {port} --strictPort --host 127.0.0.1")
  })
})

describe("publicSettings", () => {
  it("never hands the secrets to the canvas", () => {
    const s = guessSettings({ id: "x", repo: "/nowhere", abs: "/nowhere" })
    const out = publicSettings({ ...s, bypassToken: "tok", account: { username: "sam", password: "pw", note: "" } }, true)
    expect(JSON.stringify(out)).not.toMatch(/tok|pw/)
    expect(out.account.username).toBe("sam")
  })
})
