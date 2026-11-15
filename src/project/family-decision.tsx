/**
 * One decision for a whole consistency family, in the Audit (families.ts): align the members that differ with the
 * majority, keep the difference (with a reason), or make it a named variant. Shown on a consistency issue and on its
 * pattern; every member's issue follows it.
 */
import { useState } from "react"
import { RotateCcw } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import type { Audit } from "./audit-data"
import { FAMILY_CHOICES, familyKey, familyOfCheck, type FamilyChoiceId } from "./families"

type Deviation = { family: string; label: string; prop: string; value: string; majority: string; agree: number; of: number; file: string; line: number }

export function FamilyDecision({ project, audit, check }: { project: Project; audit: Audit; check: string }) {
  const key = familyOfCheck(check)
  const [mode, setMode] = useState<null | "keep" | "variant">(null)
  const [text, setText] = useState("")
  if (!key) return null
  const scan = project.scan as unknown as { consistency?: { deviations: Deviation[] } }
  const members = (scan.consistency?.deviations ?? []).filter((d) => familyKey(d) === key)
  const d = members[0]
  const chosen = audit.families[key]
  const decide = (choice: FamilyChoiceId, note?: string) => {
    audit.setFamily(key, choice === "variant" ? { choice, variant: note } : { choice, ...(note ? { note } : {}) })
    setMode(null)
    setText("")
  }
  const label = (id: FamilyChoiceId) => FAMILY_CHOICES.find((c) => c.id === id)!
  return (
    <div className="bg-muted/40 rounded-lg border p-2.5 text-[12.5px]" data-family={key}>
      <p>
        <span className="font-semibold">{d ? `${d.label}, ${d.prop}` : "This family"}</span>
        {d && (
          <span className="text-muted-foreground">
            {" "}
            · {d.agree} of {d.of} have {d.majority}; {members.length} differ{members.length === 1 ? "s" : ""} ({[...new Set(members.map((m) => m.value))].join(", ")})
          </span>
        )}
      </p>
      {chosen ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-violet-500/15 px-1.5 text-[12px] font-semibold text-violet-800">Decided: {label(chosen.choice).label}</span>
          {chosen.variant && <span className="font-mono text-[12px]">{chosen.variant}</span>}
          {chosen.note && <span className="text-muted-foreground">“{chosen.note}”</span>}
          <button onClick={() => audit.setFamily(key, null)} className="hover:bg-accent flex h-7 items-center gap-1 rounded-md border bg-white px-2 text-[12px] font-medium" title="Undo the decision: the family follows the project's consistency policy again.">
            <RotateCcw className="size-3.5" /> Change
          </button>
          <span className="text-muted-foreground basis-full">For every member of the family. {label(chosen.choice).hint}</span>
        </div>
      ) : mode ? (
        <form onSubmit={(e) => (e.preventDefault(), text.trim() && decide(mode, text.trim()))} className="mt-1.5 flex flex-wrap items-center gap-2">
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={mode === "keep" ? "Why they differ (shown to everyone)" : "The variant's name, like bordered"}
            aria-label={mode === "keep" ? "Why the difference is kept" : "The variant's name"}
            required
            className="bg-background h-8 min-w-56 flex-1 rounded-md border px-2 text-[13px]"
          />
          <button type="submit" disabled={!text.trim()} className="bg-primary text-primary-foreground h-8 rounded-md px-3 text-[13px] font-medium disabled:opacity-50">
            {mode === "keep" ? "Keep for the family" : "Make it a variant"}
          </button>
          <button type="button" onClick={() => setMode(null)} className="text-muted-foreground hover:text-foreground h-8 px-2 text-[13px]">
            Cancel
          </button>
        </form>
      ) : (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">Decide for the whole family:</span>
          {FAMILY_CHOICES.map((c) => (
            <button
              key={c.id}
              onClick={() => (c.id === "align" ? decide("align") : (setMode(c.id), setText("")))}
              title={c.hint}
              className={cn("hover:bg-accent h-7 rounded-md border bg-white px-2 text-[12px] font-medium")}
            >
              {c.label}
              {c.id !== "align" && "…"}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
