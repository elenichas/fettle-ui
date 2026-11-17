/**
 * A Next.js root layout's <html>, <head> and <body> in a preview frame, which is a document already: the canvas
 * compiles app/layout.tsx with these in their place (server/repo-code.ts › externalRepos). What <body> holds (the app's
 * providers, a toaster) renders; the attributes the app's CSS selects on go on the frame's own <html> and <body>
 * (any the canvas set for its themes stay, and "dark"/"light" classes are the canvas's to switch); <head> (scripts,
 * analytics) is left out.
 */
import * as React from "react"

type Props = { children?: React.ReactNode; className?: string } & Record<string, unknown>

function useAttributes(target: () => HTMLElement, props: Props) {
  React.useLayoutEffect(() => {
    const el = target()
    for (const [k, v] of Object.entries(props)) {
      if (typeof v !== "string") continue
      if (k === "className") el.classList.add(...v.split(/\s+/).filter((c) => c && !/^(dark|light)$/.test(c)))
      else if (/^(data-|lang$|dir$)/.test(k) && !el.hasAttribute(k)) el.setAttribute(k, v)
    }
    // (left on the frame's document: a frame shows one app, and its next screen sets the same ones)
  }, [])
}

export function CanvasHtml({ children, ...props }: Props) {
  useAttributes(() => document.documentElement, props)
  return <>{children}</>
}
export function CanvasBody({ children, ...props }: Props) {
  useAttributes(() => document.body, props)
  return <>{children}</>
}
export function CanvasHead(_: Props) {
  return null
}
