/** Bring an element to the middle of this frame by scrolling only this document (scrollIntoView would scroll the canvas too). */
export function centre(el: Element) {
  for (let n = el.parentElement; n; n = n.parentElement) {
    const cs = getComputedStyle(n)
    if (!/(auto|scroll)/.test(cs.overflowY) || n.scrollHeight <= n.clientHeight) continue
    const r = el.getBoundingClientRect()
    const box = n.getBoundingClientRect()
    n.scrollTop += r.top - box.top - (box.height - r.height) / 2
  }
  const r = el.getBoundingClientRect()
  window.scrollBy(0, r.top - (innerHeight - r.height) / 2)
}

