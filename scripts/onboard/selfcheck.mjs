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
export async function selfCheck(server, project, targets, { concurrency = 8, log } = {}) {
  const { chromium } = await import("playwright-core")
  const browser = await chromium.launch({ headless: true, ...browserPath() })
  const out = {}
  try {
    // one tab per worker: frames in one tab share its main thread, so four of them rendered one after another
    const open = async () => {
      const p = await browser.newPage({ viewport: { width: 1400, height: 900 } })
      await p.goto(`${server}/preview.html?p=none`)
      return p
    }
    const pages = await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, targets.length)) }, open))
    // the long ones first (a driven screen, then a whole screen, then lone components): left to the end, the last
    // few workers each waited out a screen while the others had nothing to do
    const weight = (t) => (t.drive ? 2 : t.fixed ? 1 : 0)
    const queue = [...targets].sort((a, b) => weight(b) - weight(a))
    // Vite may still be preparing a package when several frames ask for it at once: that one load fails. Try again.
    const one = async (page, t, retry = true, began = Date.now()) => {
      const q = new URLSearchParams({ p: project, id: t.id, theme: t.theme ?? "", ...(t.drive || t.fixed ? { fixed: "1" } : {}), ...(t.drive ? { drive: JSON.stringify(t.drive) } : {}), ...(t.focus ? { focus: t.focus } : {}) })
      const r = await page.evaluate(
        async ({ src, width, driven, fixed }) => {
          const f = document.createElement("iframe")
          f.style.cssText = `width:${width}px;height:800px;border:0`
          const msgs = []
          const on = (e) => e.source === f.contentWindow && e.data?.__preview && msgs.push(e.data)
          window.addEventListener("message", on)
          f.src = src
          document.body.append(f)
          // Done as soon as the frame has said what it needs to, plus a short grace for an error thrown just after the
          // first paint (an effect, the next screen after a splash). Before, every frame waited a fixed 4s (8s driven)
          // even when it had rendered in a fraction of that: most of onboarding's check time.
          const started = Date.now()
          const until = started + (driven ? 30000 : 12000)
          // a screen waits past a splash (3s from the start); a component, a moment after its first result
          const grace = driven ? 1200 : fixed ? 3000 : 400
          let drivenAt = 0
          let a11yAt = 0
          let blankAt = 0
          while (Date.now() < until) {
            await new Promise((res) => setTimeout(res, 150))
            if (msgs.some((m) => m.type === "error")) break
            if (msgs.some((m) => m.type === "focus" && !m.found) || msgs.some((m) => m.type === "driven" && !m.ok)) break
            // a driven screen is done once its steps are (a check can come in while they still run)
            if (driven && !drivenAt && msgs.some((m) => m.type === "driven")) drivenAt = Date.now()
            // A component on its own that drew nothing (no props, so nothing to show) says so with its first check, but
            // gives its result only after 5s, in case the page was still loading: each such frame held a worker for 6s
            // and more. Nothing to load here: a moment for a late render, then it is looked at as it is.
            if (!driven && !fixed) {
              const painted = msgs.filter((m) => m.type === "painted")
              if (painted.length && painted.every((m) => m.blank)) blankAt ||= Date.now()
              else blankAt = 0
              if (blankAt && Date.now() - blankAt >= 1500) break
            }
            if (!msgs.some((m) => m.type === "a11y")) continue
            a11yAt ||= Date.now()
            if (driven ? drivenAt && Date.now() - drivenAt >= grace : fixed ? Date.now() - started >= grace : Date.now() - a11yAt >= grace) break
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
          return { msgs: msgs.map((m) => ({ type: m.type, ok: m.ok, blank: m.blank, found: m.found, wanted: m.wanted, done: m.done, message: m.message, issues: m.issues })), shown, failText: failText?.[0] ?? null }
        },
        { src: `/preview.html?${q}`, width: t.width ?? 1280, driven: !!t.drive, fixed: !!t.fixed },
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
              : !r.msgs.some((m) => m.type === "a11y" || m.type === "painted") && !r.shown
                ? "showed nothing"
                : !r.shown
                  ? "renders nothing visible"
                  : null
      // a load hiccup, not the component: a module the dev server was still preparing, a frame the server reloaded, or a
      // frame that never started at all (no error, no paint, no checks: the server was busy) is tried once more
      if (why && retry && /Failed to fetch dynamically imported module|error loading dynamically imported module|Execution context was destroyed|^showed nothing$/i.test(why)) {
        await new Promise((res) => setTimeout(res, 2000))
        return one(page, t, false, began)
      }
      // how long the frame took, retries included: onboarding lists the slowest (timings in its status)
      out[t.key] = why ? { ok: false, why, ms: Date.now() - began } : { ok: true, ms: Date.now() - began }
      log?.(`${why ? "✗" : "✓"} ${t.key}${why ? `: ${why}` : ""}`)
    }
    // the dev server reloads open pages when a project is added: the check's own page with them. Wait for it, try again.
    const settle = async (page) => {
      await page.waitForLoadState("load").catch(() => {})
      if (!page.url().includes("preview.html")) await page.goto(`${server}/preview.html?p=none`)
    }
    await Promise.all(
      pages.map(async (page) => {
        for (let t = queue.shift(); t; t = queue.shift())
          await one(page, t).catch(async (e) => {
            if (/Execution context was destroyed|navigation/i.test(String(e.message ?? e))) {
              await new Promise((r) => setTimeout(r, 2500))
              await settle(page)
              return one(page, t, false).catch((e2) => (out[t.key] = { ok: false, why: String(e2.message ?? e2).slice(0, 200) }))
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
