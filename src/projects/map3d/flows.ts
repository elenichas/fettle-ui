/**
 * map3d's user flows, traced from App's `step` state (front → processing → 3D) and its modals.
 * Every screen is the real app, reached by pressing controls (and dragging on the map) from the first screen.
 * The 3D step is not driven: getting there calls the public Overpass API for buildings.
 */
import type { Flow, FlowScreen } from "@/project/flows"

const APP = "src/ui/App.tsx"
const MAP = "src/components/map/SelectMap.tsx"
const NAV = "src/components/nav/TopNav.tsx"

function path(base: string, steps: Array<Omit<FlowScreen, "base" | "drive"> & { press?: string }>): FlowScreen[] {
  const drive: string[] = []
  return steps.map(({ press, ...s }) => {
    if (press) drive.push(press)
    return { ...s, base, drive: [...drive] }
  })
}

const start: Omit<FlowScreen, "base" | "drive"> = { id: "front", title: "Choose an area", component: "App", note: "The first step: a map of New York to draw a box on." }

export const flows: Flow[] = [
  {
    id: "process",
    title: "Choose an area and process it",
    goal: "Draw a box on the map, then move on to fetching its buildings.",
    screens: path("screen-app", [
      { ...start, press: "see:Select Box" },
      { id: "draw", title: "Drawing mode", component: "MapComponent", press: "Select Box", action: "Tap “Select Box”", via: { file: MAP, call: "setIsDrag(!isDrag)" } },
      { id: "drawn", title: "Area chosen", component: "MapComponent", press: "drag:.leaflet-container:40,40>52,52", action: "Drag a small box on the map", via: { file: APP, call: "setIsNextButtonDisabled(false)" } },
      { id: "processing", title: "Processing", component: "App", press: "Next Step", action: "Next Step", via: { file: APP, call: "setStep(step + 1)" } },
      { id: "options", title: "Options", component: "TopNav", press: "Options", action: "Tap “Options”", via: { file: NAV, call: "setOpenModal(true)" } },
    ]),
    exits: [{ from: "processing", label: "Next Step again (fetch buildings)", to: "Building list and 3D scene · not driven: it calls the Overpass API" }],
  },
  {
    id: "too-big",
    title: "Choose an area that is too big",
    goal: "Draw a box across most of the map and get the size warning.",
    screens: path("screen-app", [
      { ...start, press: "see:Select Box" },
      { id: "draw", title: "Drawing mode", component: "MapComponent", press: "Select Box", action: "Tap “Select Box”", via: { file: MAP, call: "setIsDrag(!isDrag)" } },
      { id: "drawn", title: "Large area chosen", component: "MapComponent", press: "drag:.leaflet-container:12,25>95,95", action: "Drag a box across the map", via: { file: APP, call: "setIsNextButtonDisabled(false)" } },
      {
        id: "warn",
        title: "The area is too big",
        component: "Modal",
        press: "Next Step",
        action: "Next Step",
        via: { file: APP, call: "setIsWarnModal(true)" },
        note: "Whether the box is “too big” depends on the map's width: on a phone the same drag stays under the limit.",
      },
    ]),
  },
]
