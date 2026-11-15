import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { isVersionName, tarOf, versionName } from "./export-paths"

describe("export versions", () => {
  it("names a version by when it was made, safe as a folder name, newest sorting last", () => {
    const a = versionName(new Date("2026-11-14T19:02:11.123Z"))
    expect(a).toBe("2026-11-14T19-02-11-123Z")
    expect(isVersionName(a)).toBe(true)
    expect(isVersionName("../../etc")).toBe(false)
    expect([versionName(new Date("2026-11-15T00:00:00Z")), a].sort()[0]).toBe(a)
  })
})

describe("the download is a tar the system tar reads", () => {
  it("keeps every file, short and long paths, byte for byte", () => {
    const long = `p-audit-2026-11-14T19-02-11-123Z/${"tickets/".repeat(3)}${"x".repeat(90)}.md`
    const files: Array<[string, Uint8Array]> = [
      ["p-audit-v/llms.txt", new TextEncoder().encode("hello ✓")],
      [long, new TextEncoder().encode("# long")],
    ]
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tar-"))
    fs.writeFileSync(path.join(dir, "x.tar"), tarOf(files))
    execFileSync("tar", ["-xf", "x.tar"], { cwd: dir })
    expect(fs.readFileSync(path.join(dir, "p-audit-v/llms.txt"), "utf8")).toBe("hello ✓")
    expect(fs.readFileSync(path.join(dir, long), "utf8")).toBe("# long")
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
