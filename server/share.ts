/**
 * Sharing the canvas with other people, safely: everything the dev server can do (push to the repo with your git
 * login, run AI fix on your Claude account) is reachable by whoever can open it. So:
 *
 * - On this computer (a request from localhost that no proxy forwarded), nothing changes.
 * - Anyone else, on your network (`npm run dev:share`) or through a Cloudflare Tunnel (`npm run share:tunnel`),
 *   needs the share link once: /?key=<key>. The key is then kept in a cookie for 30 days. Without it, a page says
 *   to ask for the link. The key is CANVAS_SHARE_KEY, or one made on first start and kept in .canvas/share-key
 *   (delete that file to make a new one, which shuts out everyone who had the old one).
 * - Behind Cloudflare Access, the signed-in email comes in Cf-Access-Authenticated-User-Email, and /__canvas/whoami
 *   hands it to the canvas, which shows it as the person's name.
 *
 * Vite's HMR socket does not go through this middleware. It is opened with a token that is only in /@vite/client,
 * and that file is behind the key.
 */
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import type { IncomingMessage } from "node:http"
import type { Plugin } from "vite"

const root = path.resolve(import.meta.dirname, "..")
const stateDir = process.env.CANVAS_STATE ? path.resolve(process.env.CANVAS_STATE) : path.join(root, ".canvas")
const COOKIE = "motioncn_share"

/** The share key: from the environment, or made once and kept with the canvas's state. */
export function shareKey(): string {
  if (process.env.CANVAS_SHARE_KEY) return process.env.CANVAS_SHARE_KEY
  const file = path.join(stateDir, "share-key")
  try {
    const k = fs.readFileSync(file, "utf8").trim()
    if (k.length >= 16) return k
  } catch {
    // none yet
  }
  const k = crypto.randomBytes(18).toString("base64url")
  fs.mkdirSync(stateDir, { recursive: true })
  fs.writeFileSync(file, k + "\n", { mode: 0o600 })
  return k
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"])
/** A request from someone else: from another address, or forwarded by a proxy or tunnel (cloudflared connects from localhost). */
export function isRemote(req: Pick<IncomingMessage, "headers"> & { socket: { remoteAddress?: string } }): boolean {
  const h = req.headers
  if (h["cf-connecting-ip"] || h["cf-ray"] || h["x-forwarded-for"] || h["forwarded"]) return true
  return !LOOPBACK.has(req.socket.remoteAddress ?? "")
}

const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))
const cookieOf = (header: string | undefined, name: string) =>
  header
    ?.split(";")
    .map((c) => c.trim().split("="))
    .find(([k]) => k === name)?.[1]

/** The email Cloudflare Access signed in, when the request came through Cloudflare. */
export function accessEmail(req: Pick<IncomingMessage, "headers">): string | null {
  const e = req.headers["cf-access-authenticated-user-email"]
  return req.headers["cf-ray"] && typeof e === "string" && /^[^\s@]{1,64}@[^\s@]{1,190}$/.test(e) ? e : null
}

const LOCKED = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fettle UI: ask for the link</title>
<style>body{font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;padding:16px;background:#f4f4f5;color:#18181b}main{max-width:28rem}h1{font-size:20px;margin:0 0 8px}</style>
<main><h1>This canvas is shared by link</h1><p>Ask the person running it for the share link (it ends in <code>?key=…</code>). You only need to open it once on this browser.</p></main></html>`

export function canvasShare(): Plugin {
  return {
    name: "canvas-share",
    apply: "serve",
    config() {
      // Vite answers only to hosts it knows: add the tunnel's (a quick tunnel is *.trycloudflare.com; a named one is
      // your own hostname, in CANVAS_SHARE_HOSTS, comma-separated)
      const hosts = (process.env.CANVAS_SHARE_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean)
      return { server: { allowedHosts: [".trycloudflare.com", ...hosts] } }
    },
    configureServer(server) {
      const key = shareKey()
      // before every other route and file: nothing is served to someone else without the key
      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? "/", "http://x")
        if (url.pathname === "/__canvas/whoami") {
          res.setHeader("Content-Type", "application/json")
          return res.end(JSON.stringify({ email: accessEmail(req), host: !isRemote(req) }))
        }
        if (!isRemote(req)) return next()
        const given = url.searchParams.get("key")
        if (given && same(given, key)) {
          const secure = req.headers["x-forwarded-proto"] === "https" || !!req.headers["cf-ray"]
          res.setHeader("Set-Cookie", `${COOKIE}=${key}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${secure ? "; Secure" : ""}`)
          url.searchParams.delete("key")
          res.statusCode = 302
          res.setHeader("Location", url.pathname + (url.search || ""))
          return res.end()
        }
        const c = cookieOf(req.headers.cookie, COOKIE)
        if (c && same(c, key)) return next()
        res.statusCode = 401
        res.setHeader("Content-Type", "text/html; charset=utf-8")
        res.end(LOCKED)
      })
      // the share link, next to Vite's own addresses
      const print = server.printUrls.bind(server)
      server.printUrls = () => {
        print()
        const urls = [...(server.resolvedUrls?.network ?? [])]
        const lines = urls.length
          ? urls.map((u) => `  ➜  Share:   ${u}?key=${key}`)
          : [`  ➜  Share:   run \`npm run dev:share\` for a network link, or \`npm run share:tunnel\` for a Cloudflare one (add ?key=${key})`]
        server.config.logger.info(lines.join("\n"))
      }
    },
  }
}
