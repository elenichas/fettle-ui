/**
 * Edit actions: what a person can do to a component or screen in the Editor, and what the design agent can do with
 * the same tools. One list of actions, one way to apply them, so a person and the agent edit alike.
 *
 * SHARED CONTRACT (next phase, 2026-11-23): the editor branch owns this file and implements it; the agent branch
 * calls it. Change it only through the coordinator. Applying: POST /__canvas/edit-ops (see EditOpsRequest).
 *
 * Selectors are CSS selectors from the preview root, as the Editor's picks already are (model/manual.ts Picked).
 * Inserted elements come from the project's own library and theme where it has them (a "button" is the app's
 * Button in the asked variant, not a styled rectangle), so what is added already looks like the app.
 */

/** What can be added. "component": one of the project's own components, by name (props in `props`). */
export type InsertKind = "button" | "card" | "text" | "heading" | "rectangle" | "image" | "icon" | "stack" | "component"

export type EditOp =
  /** CSS properties on one or more elements (the Editor's fields; values as CSS, theme tokens preferred). */
  | { op: "style"; selector: string; styles: Record<string, string> }
  /** The words of an element that holds only text. */
  | { op: "text"; selector: string; text: string }
  /** A new element inside `parent`, at `index` among its children (end when left out). */
  | {
      op: "insert"
      parent: string
      index?: number
      kind: InsertKind
      /** the library variant ("default", "secondary", "outline"…) for a button, card or component */
      variant?: string
      /** its words: a button's label, a heading's text */
      text?: string
      /** kind "component": the project's component to add */
      component?: string
      props?: Record<string, string | number | boolean>
      styles?: Record<string, string>
    }
  /** An element moved to `parent` at `index` (reordering inside the same parent included). */
  | { op: "move"; selector: string; parent: string; index: number }
  | { op: "remove"; selector: string }
  | { op: "duplicate"; selector: string }

export type EditOpsRequest = {
  project: string
  /** the entry being edited (its draft key, as every fix names it: draftKey(entry.id)) */
  entry: string
  ops: EditOp[]
  /** who made them: shown in the component's history ("Edited", "Edited by the agent") */
  by: "person" | "agent"
}

export type EditOpsResult = {
  /** how many were applied */
  applied: number
  /** written into the component's code (a class, an element in its JSX) */
  inCode: number
  /** kept as visual edits for now (written in at Send to repo) */
  visual: number
  /** what could not be done, and why in plain words */
  refused: Array<{ op: EditOp; why: string }>
}
