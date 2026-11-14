/**
 * Paper & Parcel's user flows, traced from app.js (hash views, the assistant) and inspector.js (the developer panel).
 * Every screen is the real page, reached by pressing what a user presses. The assistant's answer is a recorded
 * reply from the app's own backend and local model (fixtures/POST_api_chat_stream.txt).
 */
import type { Flow, FlowScreen } from "@/project/flows"

const APP = "web/app.js"
const DEV = "web/inspector.js"

/** A press can take several steps: on a phone the navigation sits behind a menu button ("maybe:" presses it only there). */
function path(steps: Array<Omit<FlowScreen, "base" | "drive"> & { press?: string | string[] }>): FlowScreen[] {
  const drive: string[] = []
  return steps.map(({ press, ...s }) => {
    if (press) drive.push(...[press].flat())
    return { ...s, base: "page", drive: [...drive] }
  })
}

export const flows: Flow[] = [
  {
    id: "review",
    title: "Review the month",
    goal: "Check October's numbers: overview, sales and profit, stock, invoices.",
    screens: path([
      { id: "overview", title: "Overview", component: "Stat cards", note: "Revenue, profit, unpaid invoices and items sold." },
      { id: "sales", title: "Sales & profit", component: "Profit breakdown", press: ["maybe:Show navigation", "Sales & profit"], action: "Open “Sales & profit”", via: { file: "web/index.html", call: "#sales" } },
      { id: "units", title: "Chart by units", component: "Product sales chart", press: "Units", action: "Switch the chart to units", via: { file: APP, call: "chartMetric" } },
      { id: "stock", title: "Products & stock", component: "Data table", press: ["maybe:Show navigation", "Products & stock"], action: "Open “Products & stock”", via: { file: "web/index.html", call: "#inventory" } },
      { id: "invoices", title: "Invoices", component: "Data table", press: ["maybe:Show navigation", "Invoices"], action: "Open “Invoices”", via: { file: "web/index.html", call: "#invoices" } },
    ]),
  },
  {
    id: "ask",
    title: "Ask the assistant, then inspect the answer",
    goal: "Ask what to restock, read the answer, and follow the request in the developer tools.",
    screens: path([
      { id: "overview", title: "Overview", component: "Shop assistant" },
      { id: "answer", title: "The answer", component: "Shop assistant", press: "What should we restock?", action: "Tap a suggested question", via: { file: APP, call: "askQuestion" } },
      { id: "developer", title: "Developer tools", kind: "drawer", component: "Developer panel", press: ["maybe:Show navigation", "Developer tools"], action: "Open the developer tools", via: { file: DEV, call: "open" } },
      { id: "trace", title: "Request trace", kind: "drawer", component: "Request trace (developer)", press: "Request trace", action: "Open the “Request trace” tab", via: { file: DEV, call: "trace" } },
    ]),
  },
  {
    id: "learn",
    title: "Learn how it works",
    goal: "Read how a question travels through the app, then open the learning lab.",
    screens: path([
      { id: "how", title: "How it works", component: "Request flow", press: ["maybe:Show navigation", "How it works"], action: "Open “How it works”", via: { file: "web/index.html", call: "#how-it-works" } },
      { id: "lab", title: "Learning lab", component: "Learning lab", press: ["maybe:Show navigation", "Learning lab"], action: "Open “Learning lab”", via: { file: "web/index.html", call: "#learning-lab" } },
    ]),
    exits: [{ from: "lab", label: "Run analysis", to: "A learning run · not driven: no recorded answer for /api/learning/stream yet" }],
  },
]
