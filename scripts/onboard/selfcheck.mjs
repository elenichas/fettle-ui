/**
 * Onboarding's self-check: open every frame the setup produced (each component, each screen, each flow step) in a
 * headless browser against the running canvas, and say which did not render, could not be reached, or showed nothing.
 * The AI step gets the failures to repair; what still fails is listed for the person.
 */
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

/** A Chromium to drive: Playwright's own download if there is one, else the installed Chrome. */
function browserPath() {
  const cache = path.join(os.homedir(), process.platform === "darwin" ? "Library/Caches/ms-playwright" : ".cache/ms-playwright")
  const dirs = fs.existsSync(cache) ? fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse() : []
  for (const d of dirs)
    for (const rel of ["chrome-mac/Chromium.app/Contents/MacOS/Chromium", "chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium", "chrome-linux/chrome", "chrome-win/chrome.exe"]) {
      const f = path.join(cache, d, rel)
      if (fs.existsSync(f)) return { executablePath: f }
    }
  return { channel: "chrome" }
}

/**
 * targets: [{ key, id, drive?, focus?, width?, fixed? }] → { [key]: { ok, why? } }
 */
export async function selfCheck(server, project, targets, { concurrency = 4, log } = {}) {
  const { chromium } = await import("playwright-core")
  const browser = await chromium.launch({ headless: true, ...browserPath() })
  const out = {}
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
    await page.goto(`${server}/preview.html?p=none`)
    const queue = [...targets]
    // Vite may still be preparing a package when several frames ask for it at once: that one load fails. Try again.
    const one = async (t, retry = true) => {
      const q = new URLSearchParams({ p: project, id: t.id, theme: t.theme ?? "", ...(t.drive || t.fixed ? { fixed: "1" } : {}), ...(t.drive ? { drive: JSON.stringify(t.drive) } : {}), ...(t.focus ? { focus: t.focus } : {}) })
      const r = await page.evaluate(
        async ({ src, width, driven }) => {
          const f = document.createElement("iframe")
          f.style.cssText = `width:${width}px;height:800px;border:0`
          const msgs = []
          const on = (e) => e.source === f.contentWindow && e.data?.__preview && msgs.push(e.data)
          window.addEventListener("message", on)
          f.src = src
          document.body.append(f)
          const until = Date.now() + (driven ? 30000 : 12000)
          while (Date.now() < until) {
            await new Promise((res) => setTimeout(res, 300))
            if (msgs.some((m) => m.type === "error")) break
            // a driven screen is done once its steps are (a check can come in while they still run)
            if (msgs.some((m) => m.type === "a11y") && (!driven || msgs.some((m) => m.type === "driven")) && Date.now() > until - (driven ? 22000 : 8000)) break
            if (msgs.some((m) => m.type === "focus" && !m.found) || msgs.some((m) => m.type === "driven" && !m.ok)) break
          }
          const doc = f.contentDocument
          // something you can see: text, or a graphic (an icon, a photo, a drawing), with a real size
          const shown = !!doc?.body && [...doc.body.querySelectorAll("*")].some((el) => {
            const r = el.getBoundingClientRect()
            return r.width > 4 && r.height > 4 && (el.matches("svg, img, canvas, video, picture, input, button") || ((el.innerText ?? "").trim().length > 0 && el.children.length === 0))
          })
          const failText = (doc?.body?.innerText ?? "").match(/Could not render this preview\s*([^\n]*)|Could not run the app's page: ([^\n]*)|No preview named “([^”]*)”|is not exported where onboarding expected it/)
          window.removeEventListener("message", on)
          f.remove()
          return { msgs: msgs.map((m) => ({ type: m.type, ok: m.ok, found: m.found, wanted: m.wanted, done: m.done, message: m.message, issues: m.issues })), shown, failText: failText?.[0] ?? null }
        },
        { src: `/preview.html?${q}`, width: t.width ?? 1280, driven: !!t.drive },
      )
      const err = r.msgs.find((m) => m.type === "error")
      const drove = r.msgs.find((m) => m.type === "driven")
      const focus = r.msgs.find((m) => m.type === "focus")
      const why = err
        ? `does not render: ${err.message}`
        : r.failText
          ? r.failText
          : drove && !drove.ok
            ? `could not press “${drove.wanted}” (step ${drove.done + 1})`
            : focus && !focus.found
              ? "not on the screen these steps reach"
              : !r.msgs.some((m) => m.type === "a11y") && !r.shown
                ? "showed nothing"
                : !r.shown
                  ? "renders nothing visible"
                  : null
      if (why && retry && /Failed to fetch dynamically imported module|error loading dynamically imported module|Execution context was destroyed/i.test(why)) {
        await new Promise((res) => setTimeout(res, 2000))
        return one(t, false)
      }
      out[t.key] = why ? { ok: false, why } : { ok: true }
      log?.(`${why ? "✗" : "✓"} ${t.key}${why ? `: ${why}` : ""}`)
    }
    // the dev server reloads open pages when a project is added: the check's own page with them. Wait for it, try again.
    const settle = async () => {
      await page.waitForLoadState("load").catch(() => {})
      if (!page.url().includes("preview.html")) await page.goto(`${server}/preview.html?p=none`)
    }
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        for (let t = queue.shift(); t; t = queue.shift())
          await one(t).catch(async (e) => {
            if (/Execution context was destroyed|navigation/i.test(String(e.message ?? e))) {
              await new Promise((r) => setTimeout(r, 2500))
              await settle()
              return one(t, false).catch((e2) => (out[t.key] = { ok: false, why: String(e2.message ?? e2).slice(0, 200) }))
            }
            out[t.key] = { ok: false, why: String(e.message ?? e).slice(0, 200) }
          })
      }),
    )
  } finally {
    await browser.close()
  }
  return out
}
