/**
 * The keyboard model of a tab list (WAI-ARIA tabs): one Tab stop, the selected tab; arrow keys, Home and End move to
 * another tab and select it. Put `onKeyDown={tabKeys}` on the role="tablist" element and `tabIndex={selected ? 0 : -1}`
 * on each role="tab".
 */
import type { KeyboardEvent } from "react"

export function tabKeys(e: KeyboardEvent<HTMLElement>) {
  const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]:not([aria-disabled="true"])')]
  const at = tabs.indexOf(document.activeElement as HTMLElement)
  if (at < 0) return
  const to = e.key === "ArrowRight" || e.key === "ArrowDown" ? (at + 1) % tabs.length : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (at - 1 + tabs.length) % tabs.length : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : -1
  if (to < 0) return
  e.preventDefault()
  tabs[to].focus()
  tabs[to].click()
}
