/**
 * Runs a page project's own page inside a preview frame: its HTML, stylesheets and scripts as the repo has them,
 * with the frame's draft fixes merged in by the dev server (vite.pagedraft.ts), and its API calls answered from
 * recorded responses. Nothing here is React: the app runs as it does in a browser, beside the (empty) React root.
 */
import * as React from "react"
import { useEffect } from "react"
import { drive } from "./drive"

type Options = {
  /** The project id. */
  project: string
  /** URL prefixes the app calls its backend on. */
  api?: string[]
  /** Controls to press once the app is up, to show one of its views (a screen, not a flow: the frame is not driven). */
  then?: string[]
}

const w = window as unknown as { __canvasFixKeys?: string[]; __canvasThemeAttrs?: Record<string, string>; __canvasPageReady?: Promise<void> }

/** The frame's fixes as a query string for the app's files. */
const fixesQuery = () => (w.__canvasFixKeys?.length ? `?fixes=${w.__canvasFixKeys.join(",")}` : "")

async function mount({ project, api = ["/api/"] }: Options) {
  const base = `/__canvas/page/${project}`
  // the app's calls to its backend go to the recorded answers (or the backend, when the project names one)
  const realFetch = window.fetch.bind(window)
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
    const u = new URL(url, location.href)
    if (u.origin === location.origin && api.some((p) => u.pathname.startsWith(p))) return realFetch(`/__canvas/page-api/${project}${u.pathname}${u.search}`, init)
    return realFetch(input, init)
  }
  const res = await fetch(`${base}/${fixesQuery()}`)
  if (!res.ok) throw new Error(`Cannot load the app's page (${res.status})`)
  const doc = new DOMParser().parseFromString(await res.text(), "text/html")
  const url = (href: string) => {
    const u = new URL(href, "http://app/")
    return u.origin === "http://app" ? `${base}${u.pathname}${fixesQuery()}` : href
  }
  // head: the page's stylesheets (with the fixes), and its inline scripts (an appearance bootstrap, say)
  const sheets: Promise<unknown>[] = []
  const failures: string[] = []
  for (const el of [...doc.head.children]) {
    if (el instanceof HTMLLinkElement && el.rel === "stylesheet") {
      const link = document.createElement("link")
      link.rel = "stylesheet"
      link.href = url(el.getAttribute("href")!)
      sheets.push(new Promise((r) => ((link.onload = r), (link.onerror = () => (failures.push(`${el.getAttribute("href")} could not be loaded`), r(null))))))
      document.head.append(link)
    } else if (el instanceof HTMLScriptElement && !el.src) {
      const s = document.createElement("script")
      s.textContent = el.textContent
      document.head.append(s)
    } else if (el instanceof HTMLMetaElement && el.name && !document.head.querySelector(`meta[name="${el.name}"]`)) document.head.append(el.cloneNode())
  }
  // the canvas's theme choice wins over what the page's bootstrap read from the system
  for (const [k, v] of Object.entries(w.__canvasThemeAttrs ?? {})) document.documentElement.setAttribute(k, v)
  for (const a of [...doc.body.attributes]) document.body.setAttribute(a.name, a.value)
  // the page's own markup goes straight into body, where its CSS and scripts expect it
  const nodes = [...doc.body.childNodes].filter((n) => !(n instanceof HTMLScriptElement))
  document.body.prepend(...nodes)
  await Promise.all(sheets)
  // An error thrown by the app's own code while it starts means the preview is not the app: say so, never pass it.
  const onError = (e: ErrorEvent) => {
    if (e.filename?.includes(`/__canvas/page/${project}/`)) failures.push(`${e.message} (${e.filename.split("/").pop()?.split("?")[0]}:${e.lineno})`)
  }
  window.addEventListener("error", onError)
  // scripts in order, as the browser runs deferred scripts, with their own type (module scripts stay modules)
  for (const el of [...doc.querySelectorAll("script[src]")]) {
    const s = document.createElement("script")
    const type = el.getAttribute("type")
    if (type) s.type = type
    s.src = url(el.getAttribute("src")!)
    s.async = false
    const loaded = await new Promise<boolean>((r) => ((s.onload = () => r(true)), (s.onerror = () => r(false)), document.body.append(s)))
    if (!loaded) failures.push(`${el.getAttribute("src")} could not be loaded`)
  }
  // inline scripts in the body run too (after the files, as they were written)
  for (const el of [...doc.body.querySelectorAll("script:not([src])")]) {
    const s = document.createElement("script")
    const type = el.getAttribute("type")
    if (type) s.type = type
    s.textContent = el.textContent
    document.body.append(s)
  }
  document.dispatchEvent(new Event("DOMContentLoaded"))
  // a moment for start-up code to run (module scripts run after the rest)
  await new Promise((r) => setTimeout(r, 300))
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
export function ThemeSwatches({ themes }: { themes: ThemeScan[] }) {
  const colour = (v: string) => /^(#|rgb|hsl|oklch|color\()/i.test(v.trim())
  return (
    <div style={{ padding: 20, font: "13px -apple-system, system-ui, sans-serif", color: "#1d1d1f", background: "#fff", display: "grid", gap: 24 }}>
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
    </div>
  )
}

/** The previews a page project needs: "page" (the app), "screen-<view>" (the app driven to a view), "themes". */
export function pagePreviews(project: string, config: { views?: Array<{ id: string; drive: string[] }> }, scan: { themes?: ThemeScan[] }) {
  const out: Record<string, () => React.ReactNode> = {
    page: () => <RepoPage project={project} />,
    themes: () => <ThemeSwatches themes={scan.themes ?? []} />,
  }
  for (const v of config.views ?? []) out[`screen-${v.id}`] = () => <RepoPage project={project} then={v.drive} />
  return out
}
