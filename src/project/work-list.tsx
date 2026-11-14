/**
 * The work list: every component on the canvas with its status and what to do next, the ones waiting on you first.
 * It doubles as search, so any component is one keystroke away (press "/" to open it).
 */
import { tabKeys } from "./tab-keys"
import { useEffect, useMemo, useRef, useState } from "react"
import { ListTodo, Search } from "lucide-react"
import { cn } from "@/lib/utils"
import type { Entry } from "./types"
import { PENDING, STATUS, WAITING, nextStep, type Status } from "./review-model"

export type Row = { entry: Entry; status: Status; page: string }

export function WorkList({ rows, open: openEntry }: { rows: Row[]; open: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState("")
  const [show, setShow] = useState<"todo" | "pending" | "all">("todo")
  const ref = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) {
        e.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
  useEffect(() => {
    if (!open) return
    setTimeout(() => input.current?.focus(), 0)
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
  }, [open])
  const todo = rows.filter((r) => WAITING.includes(r.status))
  const pending = rows.filter((r) => PENDING.includes(r.status))
  const list = useMemo(() => {
    const base = q ? rows : show === "todo" ? todo : show === "pending" ? pending : rows
    const needle = q.toLowerCase()
    return base.filter((r) => !needle || `${r.entry.title} ${r.entry.where ?? ""} ${STATUS[r.status].label}`.toLowerCase().includes(needle))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, show])
  const pick = (id: string) => {
    setOpen(false)
    setQ("")
    openEntry(id)
  }

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="hover:bg-accent flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium" title="Everything waiting on you, and search (press /)">
        <ListTodo className="size-4" /> To do
        <span className={cn("rounded-full px-1.5 text-[11px] font-semibold tabular-nums", todo.length ? "bg-red-500 text-white" : "bg-muted text-muted-foreground")}>{todo.length}</span>
      </button>
      {open && (
        <div className="bg-popover text-popover-foreground absolute top-full right-0 z-20 mt-2 flex max-h-[70vh] w-[min(30rem,calc(100vw-24px))] whitespace-normal flex-col rounded-xl border shadow-lg">
          <div className="flex items-center gap-2 border-b p-2">
            <Search className="text-muted-foreground size-4" />
            <input
              ref={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && list[0]) pick(list[0].entry.id)
                if (e.key === "Escape") setOpen(false)
              }}
              placeholder="Find a component, a file or a status…"
              aria-label="Find a component"
              className="h-8 flex-1 bg-transparent text-sm outline-none"
            />
          </div>
          {!q && (
            <div role="tablist" aria-label="Show" onKeyDown={tabKeys} className="flex gap-1 border-b px-2 py-1.5">
              {(
                [
                  ["todo", `Needs you · ${todo.length}`],
                  ["pending", `On its way to main · ${pending.length}`],
                  ["all", `All · ${rows.length}`],
                ] as const
              ).map(([id, label]) => (
                <button key={id} role="tab" aria-selected={show === id} tabIndex={show === id ? 0 : -1} onClick={() => setShow(id)} className={cn("rounded-md px-2 py-1 text-[12px] font-medium", show === id ? "bg-accent" : "text-muted-foreground hover:text-foreground")}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <ul className="flex-1 overflow-y-auto p-1">
            {!list.length && <li className="text-muted-foreground p-3 text-[13px]">{q ? "Nothing matches." : show === "todo" ? "Nothing is waiting on you." : "Nothing here."}</li>}
            {list.map((r) => (
              <li key={r.entry.id}>
                <button onClick={() => pick(r.entry.id)} className="hover:bg-accent flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left">
                  <span className="flex w-full items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{r.entry.title}</span>
                    <span className={cn("shrink-0 rounded-full px-1.5 text-[11px] font-semibold", STATUS[r.status].className)}>{STATUS[r.status].label}</span>
                  </span>
                  <span className="text-muted-foreground truncate text-[11.5px]">
                    {r.page} · {nextStep(r.entry, r.status)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
