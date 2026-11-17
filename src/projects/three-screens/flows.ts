import type { Flow } from "@/project/canvases/flows/flows"

/** Screens the onboarding check could not reach, left out: {"book/thank-you":"could not press “Submit” (step 2)","cancel-details/back-to-sign-in":"could not press “Submit” (step 2)","start-over/thank-you":"could not press “Submit” (step 2)","start-over/sign-in-again":"could not press “Submit” (step 2)"} */
const written: Flow[] = [
  {
    id: "book",
    title: "Sign in and send details",
    goal: "Sign in, give booking details and receive a reference number.",
    screens: [
      { id: "sign-in", title: "Sign in", base: "screen-app", drive: [], component: "Login" },
      {
        id: "details",
        title: "Your details",
        base: "screen-app",
        drive: ["Confirm"],
        component: "Details",
        action: "Confirm the sign-in form",
        via: { file: "src/screens/login.tsx", call: 'navigate("/details")' },
      },
      {
        id: "thank-you",
        title: "Thank you",
        base: "screen-app",
        drive: ["Confirm", "see:Submit", "Submit"],
        component: "Confirmation",
        action: "Submit the details form",
        via: { file: "src/screens/details.tsx", call: 'navigate("/confirmation")' },
      },
    ],
  },
  {
    id: "cancel-details",
    title: "Cancel from details",
    goal: "Change your mind on the details screen and go back to sign in.",
    screens: [
      { id: "sign-in", title: "Sign in", base: "screen-app", drive: [], component: "Login" },
      {
        id: "details",
        title: "Your details",
        base: "screen-app",
        drive: ["Confirm"],
        component: "Details",
        action: "Confirm the sign-in form",
        via: { file: "src/screens/login.tsx", call: 'navigate("/details")' },
      },
      {
        id: "back-to-sign-in",
        title: "Sign in again",
        base: "screen-app",
        drive: ["Confirm", "see:Submit", "see:Cancel", "Cancel"],
        component: "Login",
        action: "Press Cancel",
        note: "Cancel is a link to the sign-in route.",
      },
    ],
  },
  {
    id: "start-over",
    title: "Start over after sending",
    goal: "Finish a booking, then return to sign in or go back to edit the details.",
    screens: [
      { id: "sign-in", title: "Sign in", base: "screen-app", drive: [], component: "Login" },
      {
        id: "details",
        title: "Your details",
        base: "screen-app",
        drive: ["Confirm"],
        component: "Details",
        action: "Confirm the sign-in form",
        via: { file: "src/screens/login.tsx", call: 'navigate("/details")' },
      },
      {
        id: "thank-you",
        title: "Thank you",
        base: "screen-app",
        drive: ["Confirm", "see:Submit", "Submit"],
        component: "Confirmation",
        action: "Submit the details form",
        via: { file: "src/screens/details.tsx", call: 'navigate("/confirmation")' },
      },
      {
        id: "sign-in-again",
        title: "Sign in again",
        base: "screen-app",
        drive: ["Confirm", "see:Submit", "Submit", "see:Resend email", "Confirm"],
        component: "Login",
        action: "Press Confirm on the thank-you screen",
        via: { file: "src/screens/confirmation.tsx", call: 'navigate("/")' },
      },
    ],
    exits: [
      { from: "thank-you", label: "Resend email", to: "Email sent again · not driven: the button has no handler and needs a mail service" },
    ],
  },
]

const unreachable = new Set(["book/thank-you","cancel-details/back-to-sign-in","start-over/thank-you","start-over/sign-in-again"])
export const flows: Flow[] = written
  .map((f) => {
    const stop = f.screens.findIndex((s) => unreachable.has(`${f.id}/${s.id}`))
    return { ...f, screens: stop === -1 ? f.screens : f.screens.slice(0, stop) }
  })
  .filter((f) => f.screens.length)
