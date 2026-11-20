/**
 * The browser an agent uses: headless Chromium (playwright-core), one private context per agent. The harness drives
 * it; the agent only ever gets screenshots back. The harness may read the page (what is under a click, the verifier's
 * check), and that never goes to the agent.
 */
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { Browser, BrowserContext, Page } from "playwright-core"
import type { Hit } from "../../src/project/canvases/studies/run.ts"
import type { Call } from "./tools.ts"

/** A Chromium to drive: Playwright's own download if there is one, else the installed Chrome. */
function browserPath(): { executablePath: string } | { channel: string } {
  const cache = path.join(os.homedir(), process.platform === "darwin" ? "Library/Caches/ms-playwright" : ".cache/ms-playwright")
  const dirs = fs.existsSync(cache) ? fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse() : []
  for (const d of dirs)
    for (const rel of ["chrome-mac/Chromium.app/Contents/MacOS/Chromium", "chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium", "chrome-linux/chrome", "chrome-win/chrome.exe"]) {
      const f = path.join(cache, d, rel)
      if (fs.existsSync(f)) return { executablePath: f }
    }
  return { channel: "chrome" }
}

export async function openBrowser(): Promise<Browser> {
  const { chromium } = await import("playwright-core")
  return chromium.launch({ headless: true, ...browserPath() })
}

export class Screen {
  private page: Page
  private constructor(
    private context: BrowserContext,
    page: Page,
    private origin: string,
  ) {
    this.page = page
    // a link that opens a new tab: the agent sees the new tab, as a person would
    context.on("page", (p) => {
      this.page = p
    })
  }

  static async open(browser: Browser, baseUrl: string, start: string, viewport: { width: number; height: number }, headers: Record<string, string>) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, extraHTTPHeaders: headers, locale: "en-GB" })
    const page = await context.newPage()
    const screen = new Screen(context, page, new URL(baseUrl).origin)
    const res = await page.goto(new URL(start, baseUrl).href, { waitUntil: "load", timeout: 30_000 })
    await screen.settle()
    return { screen, status: res?.status() ?? 0 }
  }

  /** What the address bar shows: the path within the app, or the whole address elsewhere. */
  address() {
    const u = new URL(this.page.url())
    return u.origin === this.origin ? `${u.pathname}${u.search}${u.hash}` : u.href
  }

  async shot(): Promise<Buffer> {
    return this.page.screenshot({ type: "jpeg", quality: 70, caret: "hide", animations: "disabled", timeout: 15_000 })
  }

  /** Waits for what an action started: a navigation, then a short pause for the page to draw. */
  async settle() {
    await this.page.waitForLoadState("domcontentloaded", { timeout: 5000 }).catch(() => {})
    await this.page.waitForTimeout(450)
  }

  /** The element under a point, for the report: what it is and whether a person could operate it. */
  async hitAt(x: number, y: number): Promise<Hit | undefined> {
    return this.page
      .evaluate(
        ([px, py]) => {
          const el = document.elementFromPoint(px, py)
          if (!el) return undefined
          const interactive = el.closest('a[href],button,input,select,textarea,label,summary,[role=button],[role=link],[role=tab],[role=checkbox],[role=radio],[role=option],[role=menuitem],[role=switch],[onclick],[tabindex]:not([tabindex="-1"]),[contenteditable=true]')
          const target = (interactive ?? el) as HTMLElement
          const name = (target.getAttribute("aria-label") ?? target.innerText ?? (target as HTMLInputElement).value ?? "").replace(/\s+/g, " ").trim().slice(0, 60)
          return { tag: target.tagName.toLowerCase(), role: target.getAttribute("role") ?? undefined, name: name || undefined, interactive: !!interactive }
        },
        [x, y] as const,
      )
      .catch(() => undefined)
  }

  async act(c: Exclude<Call, { tool: "screenshot" | "done" | "give_up" }>) {
    const p = this.page
    if (c.tool === "click") await p.mouse.click(c.x, c.y)
    else if (c.tool === "type") await p.keyboard.type(c.text, { delay: 15 })
    else if (c.tool === "key") await p.keyboard.press(c.name === "Space" ? " " : c.name)
    else if (c.tool === "scroll") {
      const vp = p.viewportSize() ?? { width: 1024, height: 768 }
      await p.mouse.move(vp.width / 2, vp.height / 2)
      await p.mouse.wheel(c.dx, c.dy)
    } else if (c.tool === "back") await p.goBack({ timeout: 10_000 }).catch(() => null)
    await this.settle()
  }

  /** For the verifier only. */
  probe(): Probe {
    const p = this.page
    return {
      path: () => new URL(p.url()).pathname,
      text: () => p.locator("body").innerText({ timeout: 5000 }).catch(() => ""),
      visible: async (selector) => {
        try {
          const l = p.locator(selector)
          const n = await l.count()
          for (let i = 0; i < Math.min(n, 20); i++) if (await l.nth(i).isVisible()) return true
          return false
        } catch {
          return false
        }
      },
    }
  }

  close() {
    return this.context.close().catch(() => {})
  }
}

/** What the verifier may ask of the page. */
export type Probe = { path: () => string; text: () => Promise<string>; visible: (selector: string) => Promise<boolean> }

export const hashOf = (b: Buffer) => crypto.createHash("sha1").update(b).digest("hex")
