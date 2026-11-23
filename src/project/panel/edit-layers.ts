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
  // told to the server each time the frame reports (it may report the same again: the server then knows that what
  // it has is current), with where the component's code is, so an edit can start its draft
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const on = (e: Event) => (e as CustomEvent<Report>).detail.entry === entry.id && setTick((n) => n + 1)
    addEventListener("fettle:layers", on)
    return () => removeEventListener("fettle:layers", on)
  }, [entry.id])
  const latest = useRef(layers)
  latest.current = layers
  useEffect(() => {
    if (!latest.current) return
    const t = setTimeout(() => {
      const body = JSON.stringify({ project: project.manifest.id, entry: draftKey(entry.id), where: entry.where, title: entry.title, layers: latest.current })
      void fetch("/__canvas/edit-layers", { method: "PUT", headers: { "Content-Type": "application/json" }, body }).catch(() => {})
    }, 150)
    return () => clearTimeout(t)
  }, [tick, layers, project.manifest.id, entry.id, entry.where, entry.title])
  // the server asks when what it has is older than the code (an edit came while the frame had nothing new to say)
  useEffect(() => {
    const hot = import.meta.hot
    const on = (d: { project: string; entry: string }) => d.project === project.manifest.id && d.entry === draftKey(entry.id) && dispatchEvent(new CustomEvent("fettle:layers-wanted", { detail: { entry: entry.id } }))
    hot?.on("canvas:layers-wanted", on)
    return () => hot?.off("canvas:layers-wanted", on)
  }, [project.manifest.id, entry.id])
  return layers
}
