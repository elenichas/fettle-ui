/**
 * The canvas for a React project set up by onboarding (scripts/onboard): built from its config.json and setup.json
 * (the library's components, the app's screens, and what onboarding noted), not written by hand.
 */
import type { Entry, Manifest, Note, Page } from "./types"
import { appearanceThemes } from "./page-manifest"

export type Setup = {
  entries: Array<{ id: string; title: string; file: string; line: number; section: string; specimen?: boolean; /** who wrote its sample content */ sample?: "code" | "ai" }>
  /** Who wrote the flows: read from the code's links, or traced by the AI step */
  flowsBy?: "code" | "ai"
  screens: Array<{ id: string; title: string; files?: string[] }>
  notes?: string[]
  /** What the last self-check found, per entry id: why it did not render, if it did not. */
  failed?: Record<string, string>
}
type Config = Parameters<typeof appearanceThemes>[0] & { summary?: string }

export function reactManifest(config: Config, setup: Setup): Manifest {
  const sections = new Map<string, Entry[]>()
  for (const e of setup.entries) {
    const findings: Note[] = []
    if (!e.specimen) findings.push({ level: "info", text: "Shown with no props: onboarding could not write sample content for it. Settle or describe its states in a fix." })
    else if (e.sample === "ai") findings.push({ level: "info", text: "Sample content written by AI (Claude) during onboarding, from how the app uses it. Check it shows the states that matter." })
    else if (e.sample === "code") findings.push({ level: "info", text: "Sample content written from the code (no AI): its parts composed, its variants side by side, placeholder text." })
    if (setup.failed?.[e.id]) findings.push({ level: "warn", text: `The onboarding check could not render it: ${setup.failed[e.id]}` })
    sections.set(e.section, [
      ...(sections.get(e.section) ?? []),
      { id: e.id, title: e.title, where: `${e.file}:${e.line}`, confidence: e.specimen ? "rendered" : "assumed", w: 420, findings, ...(e.specimen ? {} : { assumptions: ["No sample content: rendered with no props"] }) },
    ])
  }
  const pages: Page[] = [
    { id: "foundations", title: "Foundations", kind: "library", blurb: "The app's theme: its variables, from the scan.", sections: [{ title: "Theme", entries: [{ id: "themes", title: "Theme", confidence: "rendered", w: 980 }] }] },
    { id: "components", title: "Components", kind: "library", blurb: "The library: components the app uses from several places, with sample content.", sections: [...sections].map(([title, entries]) => ({ title, entries })) },
  ]
  if (setup.screens.length) pages.push({ id: "screens", title: "Screens", kind: "library", blurb: "The whole app.", sections: [{ title: "Screens", entries: setup.screens.map((s) => ({ id: s.id, title: s.title, confidence: "rendered" as const, responsive: true, inApp: true, ...(s.files?.[0] ? { pageFile: s.files[0] } : {}) })) }] })
  // What needs a person's decision: new components from main and the hand-written buttons to consolidate are added to
  // it by pages.ts; it is left out while it is empty.
  pages.push({ id: "review", title: "Review", kind: "review", blurb: "What needs a decision: new components from main, and buttons written by hand outside the library.", sections: [] })
  return { id: config.id, name: config.name, summary: config.summary ?? `Set up by onboarding. ${setup.notes?.[0] ?? ""}`.trim(), themes: appearanceThemes(config), pages }
}
