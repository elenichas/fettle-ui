#!/usr/bin/env node
/**
 * Share the running canvas through Cloudflare (npm run share:tunnel), while it keeps running on this computer, with
 * your git login and your Claude account. Start `npm run dev` first.
 *
 * - No setup: a quick tunnel, https://<random>.trycloudflare.com. It is new each time and has no Cloudflare login.
 *   The share key (server/share.ts) is what keeps it private.
 * - With your Cloudflare account: a named tunnel on your own hostname, with Cloudflare Access in front (sign in with
 *   email or Google/GitHub). Set CANVAS_TUNNEL=<tunnel name> and see docs/user-guide/sharing.md.
 *
 * Needs cloudflared (brew install cloudflared).
 */
import { spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

const root = path.resolve(import.meta.dirname, "..")
const port = process.env.PORT ?? "5173"
const stateDir = process.env.CANVAS_STATE ? path.resolve(process.env.CANVAS_STATE) : path.join(root, ".canvas")

if (spawnSync("cloudflared", ["--version"]).error) {
  console.error("cloudflared is not installed. Install it with `brew install cloudflared`, then run this again.")
  process.exit(1)
}
const key = process.env.CANVAS_SHARE_KEY ?? (fs.existsSync(path.join(stateDir, "share-key")) ? fs.readFileSync(path.join(stateDir, "share-key"), "utf8").trim() : "")
if (!key) console.warn("No share key yet: start `npm run dev` first (it makes one), then run this again.")

const named = process.env.CANVAS_TUNNEL
const args = named ? ["tunnel", "run", named] : ["tunnel", "--no-autoupdate", "--url", `http://localhost:${port}`]
console.log(named ? `Running the named tunnel "${named}" (its hostname is in your Cloudflare dashboard)…` : `Opening a quick tunnel to http://localhost:${port}…`)
const cf = spawn("cloudflared", args, { stdio: ["ignore", "pipe", "pipe"] })
let shown = false
const watch = (chunk) => {
  const text = String(chunk)
  const m = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)
  if (m && !shown) {
    shown = true
    console.log(`\n  Share this link (it works until you stop this command):\n\n    ${m[0]}/?key=${key}\n`)
    console.log("  Anyone with it can use everything the canvas can do, including sending to the repo and AI fix. Press Ctrl+C to stop sharing.\n")
  }
  if (/ERR|error/i.test(text) && !/Thank you for trying/.test(text)) process.stderr.write(text)
}
cf.stdout.on("data", watch)
cf.stderr.on("data", watch)
cf.on("exit", (code) => process.exit(code ?? 0))
process.on("SIGINT", () => cf.kill("SIGINT"))
