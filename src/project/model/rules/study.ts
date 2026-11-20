/** Studies' rules: problems two or more agents hit while using the app (src/project/canvases/studies/report.ts). */
import type { FindingRule } from "../finding"

export const studyRules: FindingRule[] = [
  { id: "study/dead-end", group: "logic", source: "study", label: "Two or more agents could not get past this screen", ref: { kind: "journey" }, fixBy: "hand" },
  { id: "study/wrong-outcome", group: "logic", source: "study", label: "Two or more agents thought they were done, but were not", ref: { kind: "journey" }, fixBy: "hand" },
  { id: "study/hesitation", group: "logic", source: "study", label: "Two or more agents hesitated at the same place", ref: { kind: "journey" }, fixBy: "hand" },
  { id: "study/misread", group: "logic", source: "study", label: "Two or more agents expected something else here", ref: { kind: "journey" }, fixBy: "hand" },
]
