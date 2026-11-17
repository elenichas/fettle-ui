import type { Flow } from "@/project/canvases/flows/flows"

/** The app's flows between pages, from the links in its code (written by onboarding, no AI). */
export const flows: Flow[] = [
  {
    "id": "pages-home",
    "title": "From Home",
    "goal": "The pages reachable from Home by pressing links (read from the code, no AI).",
    "screens": [
      {
        "id": "app",
        "title": "Home",
        "base": "screen-app",
        "drive": [],
        "component": "Login"
      },
      {
        "id": "details",
        "title": "/details",
        "base": "screen-app",
        "drive": [
          "Confirm"
        ],
        "component": "Details",
        "via": {
          "file": "src/screens/login.tsx",
          "call": "navigate(\"/details\")"
        },
        "action": "Press “Confirm”"
      },
      {
        "id": "confirmation",
        "title": "/confirmation",
        "base": "screen-app",
        "drive": [
          "Confirm",
          "Submit"
        ],
        "component": "Confirmation",
        "via": {
          "file": "src/screens/details.tsx",
          "call": "navigate(\"/confirmation\")"
        },
        "action": "Press “Submit”"
      },
      {
        "id": "feedback",
        "title": "/feedback",
        "base": "screen-app",
        "drive": [
          "Confirm",
          "Submit",
          "Confirm"
        ],
        "component": "Feedback",
        "via": {
          "file": "src/screens/confirmation.tsx",
          "call": "navigate(\"/feedback\")"
        },
        "action": "Press “Confirm”"
      }
    ],
    "exits": []
  }
]
