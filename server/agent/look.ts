/**
 * The agent's eyes: a picture of the component as the canvas draws it, from the same preview page the frame shows
 * (headless Chromium, as the studies use). One browser, opened on the first look and closed when idle.
 */
import type { Browser } from "playwright-core"
import { openBrowser } from "../studies/screen.ts"

let browser: Promise<Browser> | null = null
let idle: ReturnType<typeof setTimeout> | undefined

export async function lookAt(url: string, width: number): Promise<Buffer> {
  clearTimeout(idle)
  browser ??= openBrowser().catch((e) => {
    browser = null
    throw new Error(`No browser to look with (${String((e as Error).message).split("\n")[0]}). Install Chrome, or run: npx playwright install chromium`)
  })
  const b = await browser
  const context = await b.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 })
  try {
    const page = await context.newPage()
    await page.goto(url, { waitUntil: "load", timeout: 30_000 })
    // the preview says when it has drawn (its first paint, then fonts and images); a component in place is driven to
    // its screen first, which takes a few seconds more
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {})
    await page.waitForTimeout(/[?&]drive=/.test(url) ? 4000 : 1200)
    // a component shown in place (on one of the app's screens): the preview marks it once it has driven there, and
    // the picture is of it, not of the top of the screen
    if (/[?&]focus=/.test(url)) {
      const focus = page.locator("[data-canvas-focus]").first()
      if (await focus.waitFor({ state: "attached", timeout: 15_000 }).then(() => true, () => false)) {
        await page.waitForTimeout(600)
        return await focus.screenshot({ type: "jpeg", quality: 72, animations: "disabled", caret: "hide", timeout: 15_000 })
      }
    }
    // as tall as what is drawn (a component is often far shorter than the window), within reason
    const height = await page.evaluate(() => {
      let bottom = 0
      for (const el of document.body?.querySelectorAll("*") ?? []) bottom = Math.max(bottom, el.getBoundingClientRect().bottom + window.scrollY)
      return Math.round(Math.min(2400, Math.max(160, bottom + 16, document.documentElement.scrollHeight > 900 ? document.documentElement.scrollHeight : 0)))
    })
    return await page.screenshot({ type: "jpeg", quality: 72, clip: { x: 0, y: 0, width, height }, animations: "disabled", caret: "hide", timeout: 15_000 })
  } finally {
    await context.close().catch(() => {})
    idle = setTimeout(() => {
      const was = browser
      browser = null
      void was?.then((x) => x.close()).catch(() => {})
    }, 120_000)
    idle.unref?.()
  }
}
