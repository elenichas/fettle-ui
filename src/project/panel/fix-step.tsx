/**
 * What a fix step is given, what is open on the version on screen, and the shape of an Autofix report. Fixes change
 * the component on the canvas, never the repo. The design agent is agent-panel.tsx; changing it yourself is the Editor
 * (editor-panel.tsx).
 */
import type { Project } from "@/projects"
import type { Decision, Entry } from "../model/types"
import type { FrameA11y } from "../frames/project-frame"
import type { DecisionRecord } from "../model/decisions"
import { type FixType, type Status } from "../model/review-model"
import type { ManualEdit } from "../model/manual"

export type FixProps = {
  project: Project
  entry: Entry
  status: Status
  a11y?: FrameA11y
  hasDraft: boolean
  decision?: DecisionRecord
  setDecision: (status: Decision | null, note?: string) => void
  onDraftsChanged: () => void
  manual: ManualEdit[]
  setManual: (edits: ManualEdit[]) => void
  tab: FixType | null
  setTab: (t: FixType | null) => void
}

export type AutofixReport = { created: boolean; changes: Array<{ rule: string; detail: string; policy?: string }>; /** raw palette colours the rules left: hues the theme has no token for */ left?: string[] }
