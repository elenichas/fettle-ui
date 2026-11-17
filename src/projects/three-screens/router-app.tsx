// @ts-nocheck
/**
 * three-screens's own entry (src/main.tsx), copied by onboarding (no AI) so the app runs in a preview frame: the browser
 * router is a memory router starting at the screen's route, the line that mounts the app is dropped, and imports
 * point at the repo. Generated: onboard again instead of editing it.
 */
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { Route, Routes } from "react-router"
import { Login } from "@repo/three-screens/src/screens/login"
import { Details } from "@repo/three-screens/src/screens/details"
import { Confirmation } from "@repo/three-screens/src/screens/confirmation"
import { Feedback } from "@repo/three-screens/src/screens/feedback"
import { MemoryRouter as __MemoryRouter, createMemoryRouter as __createMemoryRouter } from "react-router"
/** The route this screen starts at (src/preview/router-screen.tsx sets it before this module loads). */
const __start = () => globalThis.__canvasStart ?? "/"
function BrowserRouter({ children }) {
  return <__MemoryRouter initialEntries={[__start()]}>{children}</__MemoryRouter>
}



/** Everything the app wraps around its routes (router, store, Suspense), for a component shown on its own. */
export function CanvasProviders({ children }) {
  return <__MemoryRouter initialEntries={[__start()]}>{children}</__MemoryRouter>
}

/** The app, as its entry mounts it. */
export default function CanvasApp() {
  return (
    <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/details" element={<Details />} />
        <Route path="/confirmation" element={<Confirmation />} />
        <Route path="/feedback" element={<Feedback />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>
  )
}
