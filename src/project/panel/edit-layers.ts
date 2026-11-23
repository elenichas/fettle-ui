/**
 * The layers of the component open in the panel (model/edit-ops.ts): what its frame draws, reported by the frame
 * (src/preview/structure.ts), kept here for the Editor's Layers list, and told to the dev server, which the edit
 * actions (a person's or the design agent's) need to find the JSX that draws an element.
 */
import { useEffect, useRef, useState } from "react"
import { draftKey, type Project } from "@/projects"
import type { EditLayers } from "../model/edit-ops"
import type { Entry } from "../model/types"

type Report = { entry: string; draft: boolean; layers: EditLayers }

/** The layers of the version shown (the fix frame when there is one, else the original). */
export function useEditLayers(project: Project, entry: Entry, hasDraft: boolean): EditLayers | null {
  const [seen, setSeen] = useState<{ draft?: EditLayers; current?: EditLayers }>({})
  useEffect(() => setSeen({}), [entry.id])
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<Report>).detail
      if (d.entry === entry.id) setSeen((s) => ({ ...s, [d.draft ? "draft" : "current"]: d.layers }))
    }
    addEventListener("fettle:layers", on)
    return () => removeEventListener("fettle:layers", on)
  }, [entry.id])
  const layers = (hasDraft ? seen.draft : seen.current) ?? null
  // told to the server (once they settle), with where the component's code is, so an edit can start its draft
  const sent = useRef("")
  useEffect(() => {
    if (!layers) return
    const body = JSON.stringify({ project: project.manifest.id, entry: draftKey(entry.id), where: entry.where, title: entry.title, layers })
    if (body === sent.current) return
    const t = setTimeout(() => {
      sent.current = body
      void fetch("/__canvas/edit-layers", { method: "PUT", headers: { "Content-Type": "application/json" }, body }).catch(() => {})
    }, 150)
    return () => clearTimeout(t)
  }, [layers, project.manifest.id, entry.id, entry.where, entry.title])
  return layers
}
