import type { Flow } from "@/project/canvases/flows/flows"

export const flows: Flow[] = [
  {
    id: "reserve-stay",
    title: "Reserve a stay",
    goal: "Pick a stay, accept the house rules and reserve it",
    screens: [
      { id: "explore", title: "Explore", base: "screen-app", drive: [], component: "Explore", action: "Open the app" },
      { id: "booking", title: "Booking", base: "screen-app", drive: ["Harbour Loft"], component: "Booking", action: "Choose Harbour Loft" },
      {
        id: "profile-reserved",
        title: "Profile after reserving",
        base: "screen-app",
        drive: ["Harbour Loft", "I agree to the house rules", "Reserve"],
        component: "Profile",
        action: "Agree to the rules and press Reserve",
        via: { file: "src/screens/booking.tsx", call: 'navigate("/profile")' },
      },
    ],
  },
  {
    id: "pay-later",
    title: "Pay later",
    goal: "Book a stay without agreeing first, paying later",
    screens: [
      { id: "explore", title: "Explore", base: "screen-app", drive: [], component: "Explore", action: "Open the app" },
      { id: "booking", title: "Booking", base: "screen-app", drive: ["Harbour Loft"], component: "Booking", action: "Choose Harbour Loft" },
      {
        id: "profile-paylater",
        title: "Profile after Pay later",
        base: "screen-app",
        drive: ["Harbour Loft", "Pay later"],
        component: "Profile",
        action: "Press Pay later",
        via: { file: "src/screens/booking.tsx", call: 'navigate("/profile")' },
      },
    ],
  },
  {
    id: "browse-tabs",
    title: "Browse with the navigation",
    goal: "Move between Explore, Book and Profile using the top navigation",
    screens: [
      { id: "explore", title: "Explore", base: "screen-app", drive: [], component: "Explore", action: "Open the app" },
      { id: "book-tab", title: "Book", base: "screen-app", drive: ["Book"], component: "Booking", action: "Press Book" },
      { id: "profile-tab", title: "Profile", base: "screen-app", drive: ["Profile"], component: "Profile", action: "Press Profile" },
    ],
  },
]
