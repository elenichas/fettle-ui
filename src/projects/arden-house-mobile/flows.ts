import type { Flow } from "@/project/canvases/flows/flows"

/** The app's user flows (written by onboarding's AI step). */
/** Screens the onboarding check could not reach, left out: {"prepare-booked-stay/booked-profile":"could not press “Your profile and preferences” (step 7)","prepare-booked-stay/booked-stay":"could not press “Your profile and preferences” (step 7)"} */
const written: Flow[] = [
  {
    id: "plan-a-stay",
    title: "Plan and book a new stay",
    goal: "A new guest picks a suite, dates, extras and preferences, confirms the booking and lands in their trip.",
    screens: [
      { id: "new-gate", title: "Choose how to start", base: "screen-app", drive: ["Skip intro"], component: "Gate", action: "Skip the intro", via: { file: "components/aspra/app.tsx", call: 'setEntry("gate")' } },
      { id: "new-suite", title: "Choose a suite", base: "screen-app", drive: ["Skip intro", "Plan a stay"], component: "SuitePicker", action: "Plan a stay" },
      { id: "new-dates", title: "When are you coming?", base: "screen-app", drive: ["Skip intro", "Plan a stay", "Continue"], component: "DatesStep", action: "Continue" },
      { id: "new-extras", title: "Shape the stay", base: "screen-app", drive: ["Skip intro", "Plan a stay", "Continue", "Continue"], component: "ExtrasPicker", action: "Continue" },
      { id: "new-trip", title: "How do you like to travel?", base: "screen-app", drive: ["Skip intro", "Plan a stay", "Continue", "Continue", "Continue"], component: "TripPrefs", action: "Continue" },
      { id: "new-room", title: "Set up your suite", base: "screen-app", drive: ["Skip intro", "Plan a stay", "Continue", "Continue", "Continue", "Continue"], component: "SuitePrefs", action: "Continue" },
      { id: "new-review", title: "Check and confirm", base: "screen-app", drive: ["Skip intro", "Plan a stay", "Continue", "Continue", "Continue", "Continue", "Continue"], component: "Review", action: "Continue" },
      { id: "new-confirmed", title: "Booking confirmed", base: "screen-app", drive: ["Skip intro", "Plan a stay", "Continue", "Continue", "Continue", "Continue", "Continue", "Confirm booking"], component: "Confirmed", action: "Confirm booking", via: { file: "components/aspra/entry/booking-flow.tsx", call: 'setPhase("before")' } },
      { id: "new-today", title: "Today, before the stay", base: "screen-app", drive: ["Skip intro", "Plan a stay", "Continue", "Continue", "Continue", "Continue", "Continue", "Confirm booking", "Open my trip"], component: "MainApp", action: "Open my trip", via: { file: "components/aspra/app.tsx", call: 'setEntry("app")' } },
    ],
    exits: [
      { from: "new-room", label: "Set it up in 3D", to: "Suite 3D tour · not driven: needs WebGL and a 3D suite model" },
      { from: "new-suite", label: "See it in 3D", to: "Suite 3D tour · not driven: needs WebGL and a 3D suite model" },
    ],
  },
  {
    id: "prepare-booked-stay",
    title: "Prepare an existing booking",
    goal: "A guest with a booking finds it, sets their days and suite preferences, then opens their trip and reviews the stay.",
    screens: [
      { id: "booked-find", title: "Find your booking", base: "screen-app", drive: ["Skip intro", "I have a booking"], component: "BookedEntry", action: "I have a booking" },
      { id: "booked-welcome", title: "Your suite is waiting", base: "screen-app", drive: ["Skip intro", "I have a booking", "Find booking"], component: "BookedEntry", action: "Find booking", via: { file: "components/aspra/entry/guest-entry.tsx", call: 'setStage("welcome")' } },
      { id: "booked-trip", title: "Your days on Milos", base: "screen-app", drive: ["Skip intro", "I have a booking", "Find booking", "Prepare my stay"], component: "TripPrefs", action: "Prepare my stay", via: { file: "components/aspra/entry/guest-entry.tsx", call: 'setStage("trip")' } },
      { id: "booked-room", title: "Your suite", base: "screen-app", drive: ["Skip intro", "I have a booking", "Find booking", "Prepare my stay", "Continue"], component: "SuitePrefs", action: "Continue", via: { file: "components/aspra/entry/guest-entry.tsx", call: 'setStage("room")' } },
      { id: "booked-today", title: "Today, before arrival", base: "screen-app", drive: ["Skip intro", "I have a booking", "Find booking", "Prepare my stay", "Continue", "Save and open my trip"], component: "MainApp", action: "Save and open my trip", via: { file: "components/aspra/app.tsx", call: 'setEntry("app")' } },
      { id: "booked-profile", title: "Profile and preferences", base: "screen-app", drive: ["Skip intro", "I have a booking", "Find booking", "Prepare my stay", "Continue", "Save and open my trip", "Your profile and preferences"], component: "ProfileSheet", action: "Open the profile", via: { file: "components/aspra/app.tsx", call: "setProfileOpen(true)" } },
      { id: "booked-stay", title: "Your stay: dates, cost and extras", base: "screen-app", drive: ["Skip intro", "I have a booking", "Find booking", "Prepare my stay", "Continue", "Save and open my trip", "Your profile and preferences", "Your stay: dates, cost and extras"], component: "StaySheet", action: "Open your stay", via: { file: "components/aspra/app.tsx", call: "setStayOpen(true)" } },
    ],
    exits: [
      { from: "booked-room", label: "Set it up in 3D", to: "Suite 3D tour · not driven: needs WebGL and a 3D suite model" },
    ],
  },
  {
    id: "returning-guest",
    title: "Returning guest books again",
    goal: "A guest who has stayed before browses their last trip, then books the same week again with their saved preferences.",
    screens: [
      { id: "ret-welcome", title: "Welcome back", base: "screen-app", drive: ["Skip intro", "I have stayed before"], component: "ReturningEntry", action: "I have stayed before" },
      { id: "ret-journal", title: "Journal of the last trip", base: "screen-app", drive: ["Skip intro", "I have stayed before", "Look through my last trip"], component: "MainApp", action: "Look through my last trip", via: { file: "components/aspra/app.tsx", call: 'setTab("journal")' } },
      { id: "ret-today", title: "Today, after the stay", base: "screen-app", drive: ["Skip intro", "I have stayed before", "Look through my last trip", "tab:Today"], component: "TabPanel", action: "Open the Today tab" },
      { id: "ret-suite", title: "Book again: choose a suite", base: "screen-app", drive: ["Skip intro", "I have stayed before", "Look through my last trip", "tab:Today", "Book the same week again"], component: "SuitePicker", action: "Book the same week again", via: { file: "components/aspra/tabs/today.tsx", call: "event aspra:rebook" } },
      { id: "ret-dates", title: "Book again: dates", base: "screen-app", drive: ["Skip intro", "I have stayed before", "Look through my last trip", "tab:Today", "Book the same week again", "Continue"], component: "DatesStep", action: "Continue" },
      { id: "ret-extras", title: "Book again: extras", base: "screen-app", drive: ["Skip intro", "I have stayed before", "Look through my last trip", "tab:Today", "Book the same week again", "Continue", "Continue"], component: "ExtrasPicker", action: "Continue" },
      { id: "ret-review", title: "Book again: check and confirm", base: "screen-app", drive: ["Skip intro", "I have stayed before", "Look through my last trip", "tab:Today", "Book the same week again", "Continue", "Continue", "Continue"], component: "Review", action: "Continue" },
      { id: "ret-confirmed", title: "Booking confirmed", base: "screen-app", drive: ["Skip intro", "I have stayed before", "Look through my last trip", "tab:Today", "Book the same week again", "Continue", "Continue", "Continue", "Confirm booking"], component: "Confirmed", action: "Confirm booking", via: { file: "components/aspra/entry/booking-flow.tsx", call: 'setPhase("before")' } },
      { id: "ret-trip", title: "Today, with the new booking", base: "screen-app", drive: ["Skip intro", "I have stayed before", "Look through my last trip", "tab:Today", "Book the same week again", "Continue", "Continue", "Continue", "Confirm booking", "Open my trip"], component: "MainApp", action: "Open my trip", via: { file: "components/aspra/app.tsx", call: 'setTab("today")' } },
    ],
  },
]

const unreachable = new Set(["prepare-booked-stay/booked-profile","prepare-booked-stay/booked-stay"])
export const flows: Flow[] = written
  .map((f) => {
    const stop = f.screens.findIndex((s) => unreachable.has(`${f.id}/${s.id}`))
    return { ...f, screens: stop === -1 ? f.screens : f.screens.slice(0, stop) }
  })
  .filter((f) => f.screens.length)
