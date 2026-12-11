import type { ComponentType } from "react"

/**
 * Alternative journeys (Studies): src/projects/<id>/alternatives/<flow>/<alt>.tsx, a clickable prototype of another
 * way to reach a journey's goal, made by AI from the app's own components and theme. Loaded only inside preview
 * frames (preview.html?alt=<flow>/<alt>), so a new one reloads just its frame. The canvas lists them through the dev
 * server (/__canvas/studies/alternatives).
 */
const files = import.meta.glob<{ default?: ComponentType }>("./*/alternatives/*/*.tsx")
export const loadAlternative = (project: string, alt: string) => files[`./${project}/alternatives/${alt}.tsx`]?.()
