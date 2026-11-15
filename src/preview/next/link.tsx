/** next/link in a preview: a real link that moves the in-memory router (./router.ts) instead of the frame. */
import * as React from "react"
import { navigate } from "./router"

type Href = string | { pathname?: string; query?: Record<string, string | number | string[]>; hash?: string }
const hrefOf = (h: Href) => {
  if (typeof h === "string") return h
  const q = h.query ? `?${new URLSearchParams(Object.entries(h.query).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, String(v)]])))}` : ""
  return `${h.pathname ?? ""}${q}${h.hash ? `#${h.hash}` : ""}`
}
type Props = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: Href; replace?: boolean; scroll?: boolean; prefetch?: boolean | null; shallow?: boolean; passHref?: boolean; legacyBehavior?: boolean; locale?: string | false }

const Link = React.forwardRef<HTMLAnchorElement, Props>(function Link({ href, replace, scroll: _s, prefetch: _p, shallow: _sh, passHref: _ph, legacyBehavior: _l, locale: _lo, onClick, ...rest }, ref) {
  const to = hrefOf(href)
  return (
    <a
      ref={ref}
      href={to}
      {...rest}
      onClick={(e) => {
        onClick?.(e)
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || rest.target === "_blank") return
        if (/^[a-z]+:/i.test(to) && !to.startsWith(location.origin)) return
        e.preventDefault()
        navigate(to, replace ? "replace" : "push")
      }}
    />
  )
})
export default Link
