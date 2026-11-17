import type { Flow } from "@/project/canvases/flows/flows"

const B = "screen-app"
const skip = "Skip intro"
const app = "components/aspra/app.tsx"
const entry = "components/aspra/entry/guest-entry.tsx"

const plan = [skip, "Plan a stay"]
const booked = [skip, "I have a booking", "Find booking"]
const bookedIn = [...booked, "Skip, go to my trip"]

/** Screens the onboarding check could not reach, left out: {"use-the-trip/stay":"could not press “Preferences” (step 5)","use-the-trip/profile":"could not press “Preferences” (step 5)"} */
const written: Flow[] = [
  {
    id: "plan-a-stay",
    title: "Plan and book a stay",
    goal: "A new guest picks a suite, dates and extras, sets preferences, confirms, and opens their trip.",
    screens: [
      {
        id: "gate",
        title: "How would you like to start?",
        base: B,
        drive: [skip],
        component: "Gate",
        action: "Skip the intro",
        via: { file: app, call: 'setEntry("gate")' },
      },
      { id: "suite", title: "Choose a suite", base: B, drive: plan, component: "SuitePicker", action: "Press Plan a stay" },
      { id: "dates", title: "When are you coming?", base: B, drive: [...plan, "Continue"], component: "DatesStep", action: "Press Continue" },
      { id: "extras", title: "Shape the stay", base: B, drive: [...plan, "Continue", "Continue"], component: "ExtrasPicker", action: "Press Continue" },
      { id: "trip", title: "How do you like to travel?", base: B, drive: [...plan, "Continue", "Continue", "Continue"], component: "TripPrefs", action: "Press Continue" },
      { id: "room", title: "Set up your suite", base: B, drive: [...plan, "Continue", "Continue", "Continue", "Continue"], component: "SuitePrefs", action: "Press Continue" },
      { id: "review", title: "Check and confirm", base: B, drive: [...plan, "Continue", "Continue", "Continue", "Continue", "Continue"], component: "Review", action: "Press Continue" },
      {
        id: "confirmed",
        title: "Booking confirmed",
        base: B,
        drive: [...plan, "Continue", "Continue", "Continue", "Continue", "Continue", "Confirm booking"],
        component: "Confirmed",
        action: "Press Confirm booking",
        via: { file: "components/aspra/entry/booking-flow.tsx", call: 'setPhase("before")' },
      },
      {
        id: "today",
        title: "Today",
        base: B,
        drive: [...plan, "Continue", "Continue", "Continue", "Continue", "Continue", "Confirm booking", "Open my trip"],
        component: "MainApp",
        action: "Press Open my trip",
        via: { file: app, call: 'setEntry("app")' },
      },
    ],
  },
  {
    id: "prepare-booked-stay",
    title: "Prepare an existing booking",
    goal: "A guest with a booking finds it, tells the hotel how they like their days and suite, and opens their trip.",
    screens: [
      { id: "find", title: "Find your booking", base: B, drive: [skip, "I have a booking"], component: "BookedEntry", action: "Press I have a booking" },
      {
        id: "welcome",
        title: "Your suite is waiting",
        base: B,
        drive: booked,
        component: "BookedEntry",
        action: "Press Find booking",
        via: { file: entry, call: 'setStage("welcome")' },
      },
      {
        id: "trip",
        title: "Your days on Milos",
        base: B,
        drive: [...booked, "Prepare my stay"],
        component: "TripPrefs",
        action: "Press Prepare my stay",
        via: { file: entry, call: 'setStage("trip")' },
      },
      {
        id: "room",
        title: "Your suite",
        base: B,
        drive: [...booked, "Prepare my stay", "Continue"],
        component: "SuitePrefs",
        action: "Press Continue",
        via: { file: entry, call: 'setStage("room")' },
      },
      {
        id: "today",
        title: "Today",
        base: B,
        drive: [...booked, "Prepare my stay", "Continue", "Save and open my trip"],
        component: "MainApp",
        action: "Press Save and open my trip",
        via: { file: app, call: 'setEntry("app")' },
      },
    ],
  },
  {
    id: "use-the-trip",
    title: "Move around the trip",
    goal: "A booked guest moves between Today, Plan, Nefeli and Journal, and opens their profile and stay details.",
    screens: [
      { id: "today", title: "Today", base: B, drive: bookedIn, component: "MainApp", action: "Press Skip, go to my trip", via: { file: app, call: 'setEntry("app")' } },
      { id: "plan", title: "Plan", base: B, drive: [...bookedIn, "tab:Plan"], component: "TabPanel", action: "Open the Plan tab" },
      { id: "nefeli", title: "Nefeli", base: B, drive: [...bookedIn, "tab:Nefeli"], component: "TabPanel", action: "Open the Nefeli tab" },
      { id: "journal", title: "Journal", base: B, drive: [...bookedIn, "tab:Journal"], component: "TabPanel", action: "Open the Journal tab" },
      {
        id: "profile",
        title: "Profile and preferences",
        base: B,
        drive: [...bookedIn, "Preferences"],
        component: "ProfileSheet",
        action: "Press the profile button",
        via: { file: app, call: "setProfileOpen(true)" },
      },
      {
        id: "stay",
        title: "Your stay",
        base: B,
        drive: [...bookedIn, "Preferences", "Your stay: dates, cost and extras"],
        component: "StaySheet",
        action: "Press Your stay: dates, cost and extras",
        via: { file: app, call: "setStayOpen(true)" },
      },
    ],
    exits: [
      { from: "profile", label: "Set it up in 3D", to: "Suite tour · not driven: needs WebGL and a 3D model download" },
    ],
  },
  {
    id: "returning-guest",
    title: "Returning guest",
    goal: "A past guest looks back at their last trip, or books again.",
    screens: [
      { id: "welcome-back", title: "Welcome back", base: B, drive: [skip, "I have stayed before"], component: "ReturningEntry", action: "Press I have stayed before" },
      {
        id: "journal",
        title: "Journal of the last trip",
        base: B,
        drive: [skip, "I have stayed before", "Look through my last trip"],
        component: "MainApp",
        action: "Press Look through my last trip",
        via: { file: app, call: 'setTab("journal")' },
      },
    ],
    exits: [
      { from: "welcome-back", label: "Book again", to: "Book again flow · not driven: the button's name includes the suite number, which is not fixed" },
    ],
  },
]

const unreachable = new Set(["use-the-trip/stay","use-the-trip/profile"])
export const flows: Flow[] = written
  .map((f) => {
    const stop = f.screens.findIndex((s) => unreachable.has(`${f.id}/${s.id}`))
    return { ...f, screens: stop === -1 ? f.screens : f.screens.slice(0, stop) }
  })
  .filter((f) => f.screens.length)
