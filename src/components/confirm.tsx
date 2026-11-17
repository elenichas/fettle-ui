/**
 * The canvas's confirmations and short questions, as shadcn dialogs instead of the browser's confirm() and prompt():
 *
 *   if (!(await confirmDialog({ title: "Clear decisions?", action: "Clear", destructive: true }))) return
 *   const why = await promptDialog({ title: "Why is this fine?" })   // null when cancelled
 *
 * <DialogHost /> is mounted once, at the app's root.
 */
import { useEffect, useRef, useState, type ReactNode } from "react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Textarea } from "@/components/ui/textarea"
import { buttonVariants } from "@/components/ui/button"

type Ask = {
  title: string
  description?: ReactNode
  /** the button that goes ahead: "Delete", "Send"… (default "Continue") */
  action?: string
  cancel?: string
  destructive?: boolean
  /** a prompt: the field's placeholder; the answer comes back as text */
  input?: { placeholder?: string; initial?: string; required?: boolean }
}
type Pending = Ask & { resolve: (answer: string | boolean | null) => void }

let show: ((p: Pending) => void) | null = null

function ask(a: Ask) {
  return new Promise<string | boolean | null>((resolve) => {
    if (!show) return resolve(a.input ? null : false)
    show({ ...a, resolve })
  })
}

/** Whether the person went ahead. */
export const confirmDialog = (a: Omit<Ask, "input">) => ask(a) as Promise<boolean>

/** What the person wrote, or null when they cancelled. */
export const promptDialog = (a: Omit<Ask, "input" | "destructive"> & { placeholder?: string; initial?: string; required?: boolean }) =>
  ask({ ...a, input: { placeholder: a.placeholder, initial: a.initial, required: a.required } }) as Promise<string | null>

export function DialogHost() {
  const [p, setP] = useState<Pending | null>(null)
  const [text, setText] = useState("")
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    show = (next) => (setText(next.input?.initial ?? ""), setP(next))
    return () => void (show = null)
  }, [])
  const done = (answer: string | boolean | null) => (p?.resolve(answer), setP(null))
  const blocked = !!p?.input?.required && !text.trim()
  return (
    <AlertDialog open={!!p} onOpenChange={(o) => !o && done(p?.input ? null : false)}>
      {p && (
        <AlertDialogContent onOpenAutoFocus={(e) => p.input && (e.preventDefault(), field.current?.focus())}>
          <AlertDialogHeader>
            <AlertDialogTitle>{p.title}</AlertDialogTitle>
            {p.description && <AlertDialogDescription>{p.description}</AlertDialogDescription>}
          </AlertDialogHeader>
          {p.input && (
            <Textarea
              ref={field}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={p.input.placeholder}
              onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && !blocked && done(text)}
              className="min-h-20 text-ui"
            />
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>{p.cancel ?? "Cancel"}</AlertDialogCancel>
            <AlertDialogAction
              disabled={blocked}
              onClick={() => done(p.input ? text : true)}
              className={p.destructive ? buttonVariants({ variant: "destructive" }) : undefined}
            >
              {p.action ?? "Continue"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  )
}
