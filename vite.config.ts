import path from "node:path"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { canvasApi, canvasSwap, externalRepos, loadProjects, repoJsx } from "./vite.canvas.ts"

/** Repos shown on project canvases (src/projects/<id>/config.json), when they are checked out next to this one. */
const projects = loadProjects()

export default defineConfig({
  // the canvas has routes (/p/<project>/<canvas>/<page>): assets come from the root, whatever the path
  base: "/",
  plugins: [externalRepos(projects), repoJsx(projects), canvasSwap(projects), canvasApi(projects), react(), tailwindcss()],
  resolve: {
    // A scanned repo has its own node_modules; one React for everything, or hooks fail in its components
    dedupe: ["react", "react-dom"],
    // "@/" is resolved by externalRepos() so it can mean a different root inside a scanned repo
    alias: projects.map((p) => ({ find: `@repo/${p.id}`, replacement: p.abs })),
  },
  optimizeDeps: {
    // what the canvas itself runs on, bundled up front: finding one of these later reloads every open canvas and frame
    include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime", "motion/react", "lucide-react"],
  },
  server: {
    // One broken draft (a fix with a bad import) must not cover the whole canvas: Vite's error overlay is sent to
    // every open page. Each preview frame reports its own failure instead ("Renders" fails on that component).
    hmr: { overlay: false },
    fs: { allow: [import.meta.dirname, ...projects.map((p) => p.abs)] },
    // repo worktrees made by "Apply in repo" live here; they are not part of this app
    watch: { ignored: ["**/.canvas/**"] },
  },
  build: {
    rollupOptions: {
      // the canvas (every route), the frames' page, and the redirect for old project.html links
      input: {
        main: path.resolve(import.meta.dirname, "index.html"),
        preview: path.resolve(import.meta.dirname, "preview.html"),
        project: path.resolve(import.meta.dirname, "project.html"),
      },
    },
  },
})
