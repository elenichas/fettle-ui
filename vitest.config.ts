import path from "node:path"
import { defineConfig } from "vitest/config"

/**
 * Unit tests for the pure logic of the project canvas (npm test). Kept apart from vite.config.ts, which
 * loads the scanned repos and starts the canvas server: tests run on hand-written fixtures only.
 */
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: { include: ["src/**/*.test.ts", "server/**/*.test.ts", "scripts/**/*.test.ts"], environment: "node" },
})
