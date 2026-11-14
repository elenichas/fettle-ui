/**
 * Whether review changes reached the project: a quiet "Saving…" while they travel, and a clear bar when one did not,
 * with Retry (and Discard, to go back to what is saved). Also used when saved state could not be read.
 */
import { AlertTriangle, LoaderCircle, RotateCcw } from "lucide-react"
import { useStoreStatus } from "./store"

export function SaveStatus() {
  const { saving, problems } = useStoreStatus()
  if (!saving && !problems.length) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-50 flex flex-col items-center gap-2 px-3">
      {problems.map((p) => (
        <div key={`${p.id}/${p.kind}`} role="alert" className="pointer-events-auto flex max-w-xl items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-2.5 text-[13px] text-red-900 shadow-md">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 flex-1 leading-snug">{p.error}</span>
          <button onClick={p.retry} className="flex shrink-0 items-center gap-1 rounded-md border border-red-300 bg-white px-2 py-0.5 font-medium hover:bg-red-100">
            <RotateCcw className="size-3.5" /> {p.kind === "load" ? "Try again" : "Retry"}
          </button>
          {p.discard && (
            <button onClick={p.discard} className="shrink-0 rounded-md px-2 py-0.5 font-medium hover:bg-red-100">
              Discard
            </button>
          )}
        </div>
      ))}
      {!!saving && !problems.length && (
        <div role="status" className="bg-background/95 text-muted-foreground flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] shadow-sm">
          <LoaderCircle className="size-3 animate-spin" /> Saving…
        </div>
      )}
    </div>
  )
}
