/**
 * Runs a page project's own page inside a preview frame: its HTML, stylesheets and scripts as the repo has them,
 * with the frame's draft fixes merged in by the dev server (vite.pagedraft.ts), and its API calls answered from
 * recorded responses. Nothing here is React: the app runs as it does in a browser, beside the (empty) React root.
 */
import * as React from "react"
import { useEffect } from "react"
import { drive } from "./drive"
import { requestInit } from "./request-init"

type Options = {
  /** The project id. */
  project: string
  /** URL prefixes the app calls its backend on. */
  api?: string[]
  /** Controls to press once the app is up, to show one of its views (a screen, not a flow: the frame is not driven). */
  then?: string[]
  /** A selector that exists once the app has started (config page.ready). Without it, a page that loads but never starts could pass. */
  ready?: string
}

const w = window as unknown as { __canvasFixKeys?: string[]; __canvasThemeAttrs?: Record<string, string>; __canvasPageReady?: Promise<void> }

/** The frame's fixes as a query string for the app's files. */
const fixesQuery = () => (w.__canvasFixKeys?.length ? `?fixes=${w.__canvasFixKeys.join(",")}` : "")

async function mount({ project, api = ["/api/"], ready }: Options) {
  const base = `/__canvas/page/${project}`
  // the app's calls to its backend go to the recorded answers (or the backend, when the project names one)
  const realFetch = window.fetch.bind(window)
  // what answered the app's calls (recorded answers, a live backend, or nothing): the canvas says so on the frame
  const seen = { recorded: 0, live: 0, missing: [] as string[] }
  const tell = () => parent !== window && parent.postMessage({ type: "recordings", ...seen, __preview: true }, location.origin)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
    const u = new URL(url, location.href)
    if (!(u.origin === location.origin && api.some((p) => u.pathname.startsWith(p)))) return realFetch(input, init)
    // A Request carries its own method, headers and body: they go along (init, when given, still wins, as in fetch)
    const sent = input instanceof Request ? await requestInit(input, init) : init
    const r = await realFetch(`/__canvas/page-api/${project}${u.pathname}${u.search}`, sent)
    const how = r.headers.get("X-Canvas-Recording")
    if (how === "none") seen.missing = [...new Set([...seen.missing, `${(sent?.method ?? "GET").toUpperCase()} ${u.pathname}${u.search}`])]
    else if (how) seen.recorded++
    else seen.live++
    tell()
    return r
  }
  // the same for XMLHttpRequest (axios and older apps use it): its calls to the backend go to the recorded answers too
  const xhrOpen = XMLHttpRequest.prototype.open
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    const u = new URL(String(url), location.href)
    if (u.origin === location.origin && api.some((p) => u.pathname.startsWith(p))) {
      const label = `${method.toUpperCase()} ${u.pathname}${u.search}`
      this.addEventListener("loadend", () => {
        const how = this.getResponseHeader("X-Canvas-Recording")
        if (how === "none") seen.missing = [...new Set([...seen.missing, label])]
        else if (how) seen.recorded++
        else if (this.status) seen.live++
        tell()
      })
      url = `/__canvas/page-api/${project}${u.pathname}${u.search}`
    }
    return (xhrOpen as (...a: unknown[]) => void).call(this, method, url, ...rest)
  } as typeof XMLHttpRequest.prototype.open
  const res = await fetch(`${base}/${fixesQuery()}`)
  if (!res.ok) throw new Error(`Cannot load the app's page (${res.status})`)
  const doc = new DOMParser().parseFromString(await res.text(), "text/html")
  const url = (href: string) => {
    const u = new URL(href, "http://app/")
    return u.origin === "http://app" ? `${base}${u.pathname}${fixesQuery()}` : href
  }
  const failures: string[] = []
  // An error thrown by the app's own code while it starts means the preview is not the app: say so, never pass it.
  const onError = (e: ErrorEvent) => {
    if (e.filename?.includes(`/__canvas/page/${project}/`) || e.filename === location.href) failures.push(`${e.message} (${e.filename.split("/").pop()?.split("?")[0]}:${e.lineno})`)
  }
  window.addEventListener("error", onError)

  /** Run one of the page's scripts as the browser would: a file waits until it has run, inline code runs at once. */
  const run = async (el: HTMLScriptElement, where: HTMLElement) => {
    const s = document.createElement("script")
    const type = el.getAttribute("type")
    if (type) s.type = type
    if (el.getAttribute("src")) {
      s.src = url(el.getAttribute("src")!)
      s.async = false
      const loaded = await new Promise<boolean>((r) => ((s.onload = () => r(true)), (s.onerror = () => r(false)), where.append(s)))
      if (!loaded) failures.push(`${el.getAttribute("src")} could not be loaded`)
    } else {
      s.textContent = el.textContent
      where.append(s)
      // an inline module runs later, like a deferred file: give it its turn
      if (type === "module") await new Promise((r) => setTimeout(r, 0))
    }
  }
  /** Deferred files and module scripts run after the page is parsed, in document order. */
  const later = (el: HTMLScriptElement) => el.getAttribute("type") === "module" || (!!el.getAttribute("src") && el.hasAttribute("defer"))
  const deferred: HTMLScriptElement[] = []

  // head, in order: the page's stylesheets (with the fixes), its blocking scripts (an appearance bootstrap, say)
  const sheets: Promise<unknown>[] = []
  for (const el of [...doc.head.children]) {
    if (el instanceof HTMLLinkElement && el.rel === "stylesheet") {
      const link = document.createElement("link")
      link.rel = "stylesheet"
      link.href = url(el.getAttribute("href")!)
      sheets.push(new Promise((r) => ((link.onload = r), (link.onerror = () => (failures.push(`${el.getAttribute("href")} could not be loaded`), r(null))))))
      document.head.append(link)
    } else if (el instanceof HTMLScriptElement) {
      if (later(el)) deferred.push(el)
      else await run(el, document.head)
    } else if (el instanceof HTMLMetaElement && el.name && !document.head.querySelector(`meta[name="${el.name}"]`)) document.head.append(el.cloneNode())
  }
  // the canvas's theme choice wins over what the page's bootstrap read from the system
  for (const [k, v] of Object.entries(w.__canvasThemeAttrs ?? {})) document.documentElement.setAttribute(k, v)
  for (const a of [...doc.body.attributes]) document.body.setAttribute(a.name, a.value)
  // the page's own markup goes straight into body, where its CSS and scripts expect it; its scripts run below, in order
  const bodyScripts = [...doc.body.querySelectorAll("script")]
  for (const el of bodyScripts) el.remove()
  document.body.prepend(...doc.body.childNodes)
  await Promise.all(sheets)
  // body scripts in document order: blocking ones now (inline and files alike), deferred and modules after
  for (const el of bodyScripts) {
    if (later(el)) deferred.push(el)
    else await run(el, document.body)
  }
  for (const el of deferred) await run(el, document.body)
  document.dispatchEvent(new Event("DOMContentLoaded"))
  // a moment for start-up code to run
  await new Promise((r) => setTimeout(r, 300))
  // what the project says the app shows once it has started (config page.ready): visible content alone does not prove it
  if (ready) {
    let ok = false
    for (const until = Date.now() + 6000; !ok && Date.now() < until; ) {
      try {
        ok = !!document.querySelector(ready)
      } catch {
        failures.push(`page.ready is not a valid selector: ${ready}`)
        break
      }
      if (!ok) await new Promise((r) => setTimeout(r, 150))
    }
    if (!ok && !failures.some((f) => f.startsWith("page.ready"))) failures.push(`it never reached its ready state (${ready})`)
  }
  window.removeEventListener("error", onError)
  if (failures.length) throw new Error(`The app's page did not start: ${failures.slice(0, 3).join("; ")}`)
}

/** A specimen that is the app itself. Mounts once per frame. */
export function RepoPage(props: Options) {
  useEffect(() => {
    if (w.__canvasPageReady) return
    w.__canvasPageReady = mount(props).then(async () => {
      if (props.then?.length) await drive(props.then)
    })
    w.__canvasPageReady.catch((e) => {
      const p = document.createElement("pre")
      p.style.cssText = "padding:16px;color:#b42318;font:13px ui-monospace,monospace"
      p.textContent = `Could not run the app's page: ${String((e as Error)?.message ?? e)}`
      document.body.prepend(p)
    })
  }, [props])
  return null
}

/* ─── the generic previews of a page project: the app, its views, its themes ─── */

type ThemeScan = { id: string; name: string; scope: string; appearances: Array<{ id: string; name: string; selector: string; tokens: Array<{ name: string; value: string }> }> }

/** Every theme of the app side by side: its scope, and each appearance's colour variables. */
type Used = { value: string; count: number; at?: string[] }
/**
 * What the code really uses, next to what the theme defines: the text sizes written by hand (each one is a size the
 * type scale does not have) and the corner radii in use, most used first. Where a design system drifts shows here
 * at a glance: one radius used 78 times and six used once each.
 */
function Usage({ title, hint, items, flag }: { title: string; hint: string; items: Used[]; flag: (v: string) => boolean }) {
  if (!items.length) return null
  const max = Math.max(...items.map((i) => i.count))
  const sorted = [...items].sort((a, b) => b.count - a.count)
  return (
    <section>
      <h2 style={{ margin: "0 0 2px", fontSize: 16 }}>{title}</h2>
      <p style={{ margin: "0 0 10px", color: "#555", fontSize: 12 }}>{hint}</p>
      <div style={{ border: "1px solid #ddd", borderRadius: 10, padding: 12, display: "grid", gap: 6 }}>
        {sorted.slice(0, 16).map((i) => (
          <div key={i.value} title={(i.at ?? []).slice(0, 6).join("\n")} style={{ display: "grid", gridTemplateColumns: "190px 1fr 44px", gap: 10, alignItems: "center" }}>
            <code style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, color: flag(i.value) ? "#b45309" : "#1d1d1f", overflowWrap: "anywhere" }}>
              {i.value}
              {flag(i.value) ? " · one-off" : ""}
            </code>
            <span style={{ height: 8, borderRadius: 4, background: "#eee", overflow: "hidden" }}>
              <span style={{ display: "block", height: "100%", width: `${Math.max(2, (i.count / max) * 100)}%`, background: flag(i.value) ? "#f59e0b" : "#1d1d1f" }} />
            </span>
            <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", fontSize: 12 }}>{i.count}×</span>
          </div>
        ))}
        {sorted.length > 16 && <p style={{ margin: "4px 0 0", color: "#555", fontSize: 12 }}>and {sorted.length - 16} more, each used {sorted[16].count} time{sorted[16].count === 1 ? "" : "s"} or fewer</p>}
      </div>
    </section>
  )
}

export function ThemeSwatches({ themes, usage }: { themes: ThemeScan[]; /** from the scan: sizes and radii as the code uses them */ usage?: { typeSizes?: Used[]; radii?: Used[] } }) {
  const colour = (v: string) => /^(#|rgb|hsl|oklch|color\()/i.test(v.trim())
  const arbitrary = (v: string) => /\[[^\]]+\]/.test(v)
  return (
    // the canvas's own view of the theme's tokens, not the app's UI: the accessibility checks leave it out (a11y.ts)
    <div data-canvas-label style={{ padding: 20, font: "13px -apple-system, system-ui, sans-serif", color: "#1d1d1f", background: "#fff", display: "grid", gap: 24 }}>
      {themes.map((t) => (
        <section key={t.id}>
          <h2 style={{ margin: "0 0 2px", fontSize: 16 }}>{t.name}</h2>
          <p style={{ margin: "0 0 10px", color: "#555", fontFamily: "ui-monospace, monospace", fontSize: 12 }}>
            scope {t.scope} · {t.appearances.length > 1 ? `${t.appearances.length} appearances` : "one appearance"}
          </p>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${t.appearances.length}, minmax(0, 1fr))`, gap: 12 }}>
            {t.appearances.map((a) => (
              <div key={a.id} style={{ border: "1px solid #ddd", borderRadius: 10, padding: 12 }}>
                <div style={{ fontWeight: 600, marginBottom: 8 }}>
                  {a.name} <code style={{ fontWeight: 400, color: "#555", fontSize: 11 }}>{a.selector}</code>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: 8 }}>
                  {a.tokens.filter((x) => colour(x.value)).map((x) => (
                    <div key={x.name} style={{ display: "flex", gap: 6, alignItems: "center", minWidth: 0 }}>
                      <span style={{ width: 22, height: 22, borderRadius: 5, background: x.value, border: "1px solid #0002", flexShrink: 0 }} />
                      <span style={{ minWidth: 0, fontFamily: "ui-monospace, monospace", fontSize: 11, lineHeight: 1.3, overflowWrap: "anywhere" }}>
                        --{x.name}
                        <br />
                        <span style={{ color: "#555" }}>{x.value}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
      <Usage title="Text sizes written by hand" hint="Sizes in brackets, outside the type scale. Each is a candidate for the nearest step (Fix guide › Text sizes off the scale)." items={usage?.typeSizes ?? []} flag={() => true} />
      <Usage title="Corner radii in use" hint="Every radius the code uses, most used first. One-off values in brackets are marked." items={usage?.radii ?? []} flag={arbitrary} />
    </div>
  )
}

/** The previews a page project needs: "page" (the app), "screen-<view>" (the app driven to a view), "themes". */
export function pagePreviews(project: string, config: { views?: Array<{ id: string; drive: string[] }>; page?: { html?: string; ready?: string } }, scan: { themes?: ThemeScan[] }) {
  const ready = config.page?.ready
  const out: Record<string, () => React.ReactNode> = {
    page: () => <RepoPage project={project} ready={ready} />,
    themes: () => <ThemeSwatches themes={scan.themes ?? []} />,
  }
  for (const v of config.views ?? []) out[`screen-${v.id}`] = () => <RepoPage project={project} then={v.drive} ready={ready} />
  return out
}
