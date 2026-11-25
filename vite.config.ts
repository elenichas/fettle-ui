import fs from "node:fs"
import path from "node:path"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { canvasApi } from "./server/canvas-api.ts"
import { loadProjects } from "./server/projects.ts"
import { canvasSwap, externalRepos, repoJsx } from "./server/repo-code.ts"
import { canvasWorkspace } from "./server/workspace.ts"
import { canvasPresence } from "./server/presence.ts"
import { canvasShare } from "./server/share.ts"
import { repoPlugins } from "./server/repo-plugins.ts"

/** Repos shown on project canvases (src/projects/<id>/config.json), when they are checked out next to this one. */
const projects = loadProjects()
/** Compilers a repo brings for its own files (a Vue app's @vitejs/plugin-vue), from its own node_modules. */
const fromRepos = await repoPlugins(projects, console.log)

export default defineConfig({
  // the canvas has routes (/p/<project>/<canvas>/<page>): assets come from the root, whatever the path
  base: "/",
  plugins: [
    // first: nothing is served to someone else without the share key
    canvasShare(),
    externalRepos(projects),
    canvasWorkspace(projects),
    repoJsx(projects),
    canvasSwap(projects),
    canvasApi(projects),
    canvasPresence(),
    react(),
    ...fromRepos,
    tailwindcss(),
    {
      // A project's JSON (scan.json is megabytes) as one JSON.parse("…"), without a source map: Vite made it named
      // exports with a source map of the whole file, so a 2 MB scan.json went to every frame as 8 MB, and the map was
      // built on the dev server's one thread. (Its json settings do not reach the native plugin in Vite 8.) Everything
      // reads these as default imports.
      name: "project-json",
      enforce: "pre",
      load(id) {
        const file = id.split("?")[0]
        if (!file.endsWith(".json") || !file.startsWith(path.join(import.meta.dirname, "src/projects") + path.sep) || !fs.existsSync(file)) return null
        return { code: `export default JSON.parse(${JSON.stringify(fs.readFileSync(file, "utf8"))})\n`, map: { mappings: "" }, moduleType: "js" }
      },
    },
  ],
  resolve: {
    // A scanned repo has its own node_modules; one React for everything, or hooks fail in its components
    dedupe: ["react", "react-dom"],
    // "@/" is resolved by externalRepos() so it can mean a different root inside a scanned repo
    alias: [
      // a package that calls next/font/local (geist's fonts): pre-bundled, so the per-file rewrite in server/repo-code.ts
      // never sees it, and Next's real module does not bundle (it stopped the dev server)
      { find: /^next\/font\/local$/, replacement: path.resolve(import.meta.dirname, "src/preview/next/font-local.ts") },
      ...projects.map((p) => ({ find: `@repo/${p.id}`, replacement: p.abs })),
    ],
  },
  optimizeDeps: {
    // what the canvas itself runs on, bundled up front: finding one of these later reloads every open canvas and frame
    // (axe-core: every frame's accessibility check, found late it reloaded every frame mid-check during onboarding)
    include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime", "motion/react", "lucide-react", "axe-core"],
  },
  server: {
    // One broken draft (a fix with a bad import) must not cover the whole canvas: Vite's error overlay is sent to
    // every open page. Each preview frame reports its own failure instead ("Renders" fails on that component).
    hmr: { overlay: false },
    fs: { allow: [import.meta.dirname, ...projects.map((p) => p.abs)] },
    // repo worktrees made by "Apply in repo" live here; they are not part of this app. And the canvas's visual edits
    // (drafts/<entry>.manual.json): no module imports them, so a change to one made Vite reload every open preview
    // frame (each screen replaying its splash and steps, white meanwhile) for an edit the frames already show live.
    // The server tells the canvas itself ("canvas:manual", server/api/routes/drafts.ts).
    watch: { ignored: ["**/.canvas/**", "**/src/projects/*/drafts/*.manual.json"] },
  },
  build: {
    rolldownOptions: {
      // A project whose repo is not checked out here (CI, a fresh clone) still builds: its repo imports resolve to an
      // empty stand-in (server/repo-code.ts, "\0canvas-missing-repo"), and the names its drafts and sample content import
      // from it are undefined instead of a build error. Our own code is still type-checked by tsc -b before this.
      shimMissingExports: true,
      // the canvas (every route) and the page each preview frame loads
      input: {
        main: path.resolve(import.meta.dirname, "index.html"),
        preview: path.resolve(import.meta.dirname, "preview.html"),
      },
    },
  },
})
