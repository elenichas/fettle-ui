/**
 * next/font/local in a preview: the canvas loads a project's fonts itself (preview.css), so a font call only gives the
 * class name and variable the app passes on, here empty. The repo's own files have their next/font imports rewritten
 * (server/repo-code.ts); this stand-in is for packages that call it (geist's font files do), which Vite pre-bundles without
 * that rewrite: bundling Next's real one failed and stopped the dev server.
 */
export default function localFont(_options?: unknown) {
  return { className: "", variable: "", style: {} }
}
