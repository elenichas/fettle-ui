/**
 * The Paper & Parcel canvas. The app is plain HTML, CSS and scripts (no component framework), so the canvas is built
 * from config.json and the scan (src/project/page-manifest.ts); only the summary and review notes are written here.
 */
import config from "./config.json"
import { pageManifest } from "@/project/page-manifest"

// the scan is generated (npm run scan parcel) and may not exist yet: then the canvas lists no components
const scan = Object.values(import.meta.glob<Parameters<typeof pageManifest>[1]>("./scan.json", { eager: true, import: "default" }))[0] ?? { components: [], themes: [] }

export const manifest = pageManifest(config, scan, {
  summary: "A fictional stationery shop's workspace with a local AI assistant, and a developer panel with its own dark palette.",
  review: [
    {
      title: "Themes",
      blurb: "Two themes in one app: the shop (light and dark) and the developer tools (always dark).",
      entries: [
        {
          id: "developer-peek-theme",
          title: "Which theme owns the developer tools button?",
          confidence: "rendered",
          inApp: true,
          inPlace: { component: "Developer tools button", screens: [{ title: "Overview", base: "page", drive: [] }] },
          findings: [
            {
              level: "warn",
              text: "The button that opens the developer panel copies the panel's colours as hex values, because it sits outside .developer-panel where the panel's variables live. Decide: bring it into the Developer tools theme (its scope covers the button too), or style it with the Shop theme like the sidebar's Developer tools link.",
            },
          ],
        },
      ],
    },
  ],
})
