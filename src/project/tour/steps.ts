/**
 * The guided tour's stops, in order, and where its card goes. Pure: no React, no DOM, so it is tested on its own.
 *
 * A stop names the canvas it shows (the tour opens it) and the controls it points at, by their data-tour tag, first
 * one shown wins: the sidebar's canvas list when the sidebar is open, the toolbar's tabs when it is closed. A stop
 * whose controls are not on screen shows its card in the middle instead, so the tour never waits on something a
 * project does not have.
 */
import type { CanvasId } from "../shell/canvas-switch"

export type TourStep = {
  id: string
  title: string
  body: string
  /** the canvas this stop is on: the tour opens it */
  canvas?: CanvasId
  /** data-tour tags of what it points at, in order of preference; none (or none on screen) puts the card in the middle */
  target?: string[]
  /** said on the card: this part uses AI (Claude), and works without it or not */
  ai?: string
  /** the user guide page with the detail, in docs/user-guide */
  guide?: string
}

const STEPS: Array<TourStep & { needsFlows?: boolean }> = [
  {
    id: "welcome",
    title: "Welcome to Fettle UI",
    body: "Fettle UI reads a React repo and lays out its components and screens on canvases. It checks them, helps you fix what it finds, and sends the fixes back to the repo as one pull request. This tour takes about a minute.",
  },
  {
    id: "projects",
    title: "Projects and canvases",
    body: "Each project is a repo. Its dot is green when the canvas has the latest from main. Under the open project are its canvases. The button at the top left shows or hides this list; with it hidden, the canvases are tabs in the toolbar.",
    target: ["sidebar", "sidebar-toggle"],
    guide: "onboarding.md",
  },
  {
    id: "overview",
    title: "Overview",
    body: "The project's home: how it was set up, where the work stands, what was checked and what to do next.",
    canvas: "overview",
    target: ["canvas-overview"],
  },
  {
    id: "components",
    title: "Components",
    body: "Every component in the library, each with its sample content. Click one to see its checks, fix it or edit it. New components from main wait on the Review page.",
    canvas: "components",
    target: ["canvas-components"],
    guide: "fixing.md",
  },
  {
    id: "badges",
    title: "Badges",
    body: "The badges under each name say what the checks found: Broken, accessibility (a11y) and design. This key explains every badge and outline. Hover a badge on a component for the detail.",
    canvas: "components",
    target: ["badges"],
    guide: "badges.md",
  },
  {
    id: "view",
    title: "How the canvas shows them",
    body: "Pick the project's theme, the width of the screens, and whether the accessibility checks show on the components.",
    canvas: "components",
    target: ["view-menu"],
  },
  {
    id: "audit",
    title: "Audit",
    body: "Each kind of problem across every component, and how many places it is in. Fix one kind everywhere at once.",
    canvas: "audit",
    target: ["canvas-audit"],
    guide: "fixing.md",
  },
  {
    id: "policies",
    title: "Fix policies",
    body: "Autofix follows the project's policies: rules that fix the same kind of problem the same way everywhere, without AI. They live on the Specs canvas.",
    canvas: "audit",
    target: ["policies"],
  },
  {
    id: "journeys",
    title: "Journeys",
    body: "Every screen once and every way between them. Each journey has its own colour and number. Follow one, play it on the live app, and fix what gets in the user's way.",
    canvas: "journeys",
    target: ["canvas-journeys"],
    guide: "journeys.md",
    needsFlows: true,
  },
  {
    id: "journey-key",
    title: "The journeys key",
    body: "Every journey, its colour and what got in the way. Press one to follow it across the map.",
    canvas: "journeys",
    target: ["journey-key"],
    needsFlows: true,
  },
  {
    id: "studies",
    title: "Studies",
    body: "What can be learnt about the app's journeys: each one measured on the app itself, then other ways to reach its goal, and Claude agents that try the app from short scenarios you write. What the agents report are ideas to check, not proof about real people.",
    canvas: "studies",
    target: ["canvas-studies"],
    ai: "Measuring uses no AI. Other ways and the agents use Claude Code on this machine; without it, what was already made still shows.",
    guide: "studies.md",
  },
  {
    id: "journeys-measured",
    title: "Journeys, measured",
    body: "Press Measure and Fettle replays every journey at a phone's and a desktop's size: presses, typing, scrolls, pointer travel, small targets and an expert's time. Open a journey for the pointer's path, and to ask for other ways to reach its goal.",
    canvas: "studies",
    target: ["journeys-measured"],
    guide: "studies.md",
    needsFlows: true,
  },
  {
    id: "specs",
    title: "Specs",
    body: "What the app can handle: every kind of problem, the tool that finds it, what it is measured against and what the app does about it, with the project's fix policies.",
    canvas: "specs",
    target: ["canvas-specs"],
  },
  {
    id: "send",
    title: "Send to repo",
    body: "Fixes show on the canvas at once; the repo only changes when you send. Everything changed waits here: tick what goes, name the branch, and it goes as one pull request.",
    canvas: "components",
    target: ["send"],
    guide: "fixing.md",
  },
  {
    id: "zoom",
    title: "Moving around",
    body: "Drag to pan and scroll or pinch to zoom. Fit brings the whole canvas back into view.",
    canvas: "components",
    target: ["zoom"],
  },
  {
    id: "done",
    title: "That's the tour",
    body: "Take it again, or start over, any time from the ? button in the toolbar.",
    target: ["tour-button"],
  },
]

/** The stops for a project: those about journeys only when it has traced flows (there is nothing to show without them). */
export function tourSteps(project: { hasFlows: boolean }): TourStep[] {
  return STEPS.filter((s) => !s.needsFlows || project.hasFlows).map(({ needsFlows: _, ...s }) => s)
}

export type Box = { x: number; y: number; w: number; h: number }
export type Side = "below" | "above" | "right" | "left" | "centre"

/**
 * Where the card goes: below what it points at, else above, else beside it (a tall sidebar), else in the middle,
 * always inside the window with a margin. Nothing to point at puts it in the middle.
 */
export function placeCard(target: Box | null, card: { w: number; h: number }, view: { w: number; h: number }, gap = 12, margin = 16): { x: number; y: number; side: Side } {
  const clampX = (x: number) => Math.max(margin, Math.min(x, view.w - card.w - margin))
  const clampY = (y: number) => Math.max(margin, Math.min(y, view.h - card.h - margin))
  const centre = { x: clampX((view.w - card.w) / 2), y: clampY((view.h - card.h) / 2), side: "centre" as const }
  if (!target) return centre
  const midX = clampX(target.x + target.w / 2 - card.w / 2)
  const midY = clampY(target.y + target.h / 2 - card.h / 2)
  if (target.y + target.h + gap + card.h <= view.h - margin) return { x: midX, y: target.y + target.h + gap, side: "below" }
  if (target.y - gap - card.h >= margin) return { x: midX, y: target.y - gap - card.h, side: "above" }
  if (target.x + target.w + gap + card.w <= view.w - margin) return { x: target.x + target.w + gap, y: midY, side: "right" }
  if (target.x - gap - card.w >= margin) return { x: target.x - gap - card.w, y: midY, side: "left" }
  return centre
}
