/** Reading a request body, and the dev server that is running now. */
import type { ViteDevServer } from "vite"

export function readBody(req: import("node:http").IncomingMessage): Promise<Record<string, string>> {
  return new Promise((resolve, reject) => {
    let data = ""
    req.on("data", (c) => (data += c))
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {})
      } catch (e) {
        reject(e)
      }
    })
  })
}

/** The dev server that is running now: a job started before an in-process restart reports through the new one. */
export const live = (server: ViteDevServer) => (globalThis as { __canvasServer?: ViteDevServer }).__canvasServer ?? server
