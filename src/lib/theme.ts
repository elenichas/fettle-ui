/**
 * Light, dark, or as the system is: the chrome's appearance. The choice is kept in this browser (fettle:theme) and
 * applied as the "dark" class on <html>, which the tokens in src/index.css follow. index.html applies it before the
 * app loads, so a dark page never flashes white.
 *
 * Previews are not affected: each project frame renders with the project's own theme.
 */
import { useSyncExternalStore } from "react"
import { storageKey } from "./storage"

export type ThemeChoice = "light" | "dark" | "system"
export const THEME_KEY = storageKey("theme")

const listeners = new Set<() => void>()
const media = () => (typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null)

export function readChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY)
    return v === "light" || v === "dark" ? v : "system"
  } catch {
    return "system"
  }
}

/** Whether the chrome is dark for a choice, on this system. */
export const isDark = (choice: ThemeChoice) => choice === "dark" || (choice === "system" && !!media()?.matches)

function apply(choice: ThemeChoice) {
  document.documentElement.classList.toggle("dark", isDark(choice))
}

export function setThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, choice)
  } catch {
    // storage blocked: it still applies for this visit
  }
  apply(choice)
  listeners.forEach((l) => l())
}

/** Keeps the page in step with the system while the choice is "system". Call once, on start. */
export function followSystemTheme() {
  apply(readChoice())
  const m = media()
  const changed = () => readChoice() === "system" && (apply("system"), listeners.forEach((l) => l()))
  m?.addEventListener("change", changed)
  return () => m?.removeEventListener("change", changed)
}

const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l))

/** The current choice, and whether the page is dark now. */
export function useTheme() {
  const choice = useSyncExternalStore(subscribe, readChoice, () => "system" as ThemeChoice)
  return { choice, dark: isDark(choice), setChoice: setThemeChoice }
}
