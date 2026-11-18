import type { Flow } from "@/project/canvases/flows/flows"

const intro = ["Skip intro"]
const toSuites = [...intro, "Plan a stay"]
const toDates = [...toSuites, "Continue"]
const toExtras = [...toDates, "Continue"]
const toTrip = [...toExtras, "Continue"]
const toRoom = [...toTrip, "Continue"]
const toReview = [...toRoom, "Continue"]
const toConfirmed = [...toReview, "Confirm booking"]

const toFind = [...intro, "I have a booking"]
const toWelcome = [...toFind, "Find booking"]
const toBookedTrip = [...toWelcome, "Prepare my stay"]
const toBookedRoom = [...toBookedTrip, "Continue"]

const toTrips = [...toWelcome, "Skip, go to my trip"]

export const flows: Flow[] = [
  {
    id: "plan-a-stay",
    title: "Plan a new stay",
    goal: "A first-time guest chooses a suite, dates, extras and preferences, confirms the booking and lands in the trip.",
    screens: [
      {
        id: "gate",
        title: "Gate",
        base: "screen-app",
        drive: intro,
        component: "Gate",
        action: "Skip the splash intro",
        via: { file: "components/aspra/app.tsx", call: 'setEntry("gate")' },
      },
      { id: "suite", title: "Choose a suite", base: "screen-app", drive: toSuites, component: "SuitePicker", action: "Press Plan a stay" },
      { id: "dates", title: "Pick dates", base: "screen-app", drive: toDates, component: "DatesStep", action: "Continue from the suite" },
      { id: "extras", title: "Shape the stay", base: "screen-app", drive: toExtras, component: "ExtrasPicker", action: "Continue from the dates" },
      { id: "trip", title: "How you travel", base: "screen-app", drive: toTrip, component: "TripPrefs", action: "Continue from the extras" },
      { id: "room", title: "Set up your suite", base: "screen-app", drive: toRoom, component: "SuitePrefs", action: "Continue from the trip preferences" },
      { id: "review", title: "Check and confirm", base: "screen-app", drive: toReview, component: "Review", action: "Continue from the suite setup" },
      {
        id: "confirmed",
        title: "Booking confirmed",
        base: "screen-app",
        drive: toConfirmed,
        component: "Confirmed",
        action: "Confirm booking",
        via: { file: "components/aspra/entry/booking-flow.tsx", call: 'setPhase("before")' },
      },
      {
        id: "today",
        title: "Today",
        base: "screen-app",
        drive: [...toConfirmed, "Open my trip"],
        component: "MainApp",
        action: "Open my trip",
        via: { file: "components/aspra/app.tsx", call: 'setEntry("app")' },
      },
    ],
    exits: [
      { from: "suite", label: "See it in 3D", to: "Suite tour · not driven: needs WebGL" },
      { from: "room", label: "Set it up in 3D", to: "Suite tour · not driven: needs WebGL" },
    ],
  },
  {
    id: "booked-guest",
    title: "Prepare a booked stay",
    goal: "A guest with a booking finds it by reference, tells the hotel how they like their days and suite, and opens their trip.",
    screens: [
      { id: "find", title: "Find your booking", base: "screen-app", drive: toFind, component: "BookedEntry", action: "Press I have a booking" },
      {
        id: "welcome",
        title: "Your suite is waiting",
        base: "screen-app",
        drive: toWelcome,
        component: "BookedEntry",
        action: "Find booking with the demo reference",
        via: { file: "components/aspra/entry/guest-entry.tsx", call: 'setStage("welcome")' },
      },
      {
        id: "trip",
        title: "Your days on Milos",
        base: "screen-app",
        drive: toBookedTrip,
        component: "TripPrefs",
        action: "Prepare my stay",
        via: { file: "components/aspra/entry/guest-entry.tsx", call: 'setStage("trip")' },
      },
      {
        id: "room",
        title: "Your suite",
        base: "screen-app",
        drive: toBookedRoom,
        component: "SuitePrefs",
        action: "Continue",
        via: { file: "components/aspra/entry/guest-entry.tsx", call: 'setStage("room")' },
      },
      {
        id: "today",
        title: "Today",
        base: "screen-app",
        drive: [...toBookedRoom, "Save and open my trip"],
        component: "MainApp",
        action: "Save and open my trip",
        via: { file: "components/aspra/app.tsx", call: 'setEntry("app")' },
      },
    ],
    exits: [{ from: "room", label: "Set it up in 3D", to: "Suite tour · not driven: needs WebGL" }],
  },
  {
    id: "returning-guest",
    title: "Look back at a past stay",
    goal: "A returning guest sees what the hotel remembers and browses their last trip in the Journal.",
    screens: [
      {
        id: "returning",
        title: "Welcome back",
        base: "screen-app",
        drive: [...intro, "I have stayed before"],
        component: "ReturningEntry",
        action: "Press I have stayed before",
      },
      {
        id: "journal",
        title: "Journal",
        base: "screen-app",
        drive: [...intro, "I have stayed before", "Look through my last trip"],
        component: "MainApp",
        action: "Look through my last trip",
        via: { file: "components/aspra/app.tsx", call: 'setTab("journal")' },
      },
    ],
    exits: [
      { from: "returning", label: "Book again", to: "Booking flow for a repeat stay, as in Plan a new stay · not driven: button name depends on the past suite" },
    ],
  },
  {
    id: "manage-trip",
    title: "Plan and manage the trip",
    goal: "A guest with a booking moves between the trip tabs, opens their stay details and their preferences.",
    screens: [
      { id: "today", title: "Today", base: "screen-app", drive: toTrips, component: "TabPanel", action: "Skip, go to my trip" },
      {
        id: "plan",
        title: "Plan",
        base: "screen-app",
        drive: [...toTrips, "tab:Plan"],
        component: "TabPanel",
        action: "Open the Plan tab",
        via: { file: "components/aspra/tabs/today.tsx", call: 'setTab("plan")' },
      },
      {
        id: "stay",
        title: "Your stay",
        base: "screen-app",
        drive: [...toTrips, "tab:Plan", "Manage your stay"],
        component: "StaySheet",
        action: "Manage your stay",
        via: { file: "components/aspra/tabs/plan.tsx", call: "setStayOpen(true)" },
      },
      {
        id: "profile",
        title: "Profile and preferences",
        base: "screen-app",
        drive: [...toTrips, "tab:Plan", "Manage your stay", "Preferences"],
        component: "ProfileSheet",
        action: "Preferences",
        via: { file: "components/aspra/stay-sheet.tsx", call: "setProfileOpen(true)" },
      },
    ],
    exits: [
      { from: "today", label: "Nefeli", to: "Concierge chat · not driven: replies come from an AI service" },
      { from: "stay", label: "Set it up in 3D", to: "Suite tour · not driven: needs WebGL" },
    ],
  },
]
