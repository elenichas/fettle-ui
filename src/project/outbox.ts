/**
 * What is waiting for Send to repo besides drafted fixes and visual edits: instructions, decisions and plans the
 * reviewer approved (promote it, consolidate these buttons, remove this folder). Kept by the server
 * (/__canvas/outbox); nothing reaches the repo until the reviewer sends.
 */
import { useEffect, useState } from "react"
import { repoApi, type RepoChange } from "./draft-api"

export type Outbox = Record<string, RepoChange & { at: string }>

export function useOutbox(project: string): Outbox {
  const [box, setBox] = useState<Outbox>({})
  useEffect(() => {
    const load = () => void repoApi.outbox(project).then(setBox)
    load()
    const hot = import.meta.hot
    const on = (d: { project: string }) => d.project === project && load()
    hot?.on("canvas:outbox", on)
    return () => hot?.off("canvas:outbox", on)
  }, [project])
  return box
}

export const OPEN_SEND = "canvas:open-send"
/** Opens the Send to repo panel from anywhere (a change was added to it, say). */
export const openSend = () => window.dispatchEvent(new Event(OPEN_SEND))
