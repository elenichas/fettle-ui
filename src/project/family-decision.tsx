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
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"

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
    <div className="bg-muted/40 rounded-lg border p-2.5 text-xs" data-family={key}>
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
          <Badge variant="brand" className="px-1.5">Decided: {label(chosen.choice).label}</Badge>
          {chosen.variant && <span className="font-mono text-xs">{chosen.variant}</span>}
          {chosen.note && <span className="text-muted-foreground">“{chosen.note}”</span>}
          <Button variant="outline" size="compact" onClick={() => audit.setFamily(key, null)} className="gap-1 px-2 text-xs" title="Undo the decision: the family follows the project's consistency policy again.">
            <RotateCcw className="size-3.5" /> Change
          </Button>
          <span className="text-muted-foreground basis-full">For every member of the family. {label(chosen.choice).hint}</span>
        </div>
      ) : mode ? (
        <form onSubmit={(e) => (e.preventDefault(), text.trim() && decide(mode, text.trim()))} className="mt-1.5 flex flex-wrap items-center gap-2">
          <Input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={mode === "keep" ? "Why they differ (shown to everyone)" : "The variant's name, like bordered"}
            aria-label={mode === "keep" ? "Why the difference is kept" : "The variant's name"}
            required
            className="bg-background h-8 min-w-56 flex-1 px-2 text-ui"
          />
          <Button size="sm" type="submit" disabled={!text.trim()} className="px-3 text-ui">
            {mode === "keep" ? "Keep for the family" : "Make it a variant"}
          </Button>
          <Button variant="ghost" size="sm" type="button" onClick={() => setMode(null)} className="text-muted-foreground px-2 text-ui">
            Cancel
          </Button>
        </form>
      ) : (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">Decide for the whole family:</span>
          {FAMILY_CHOICES.map((c) => (
            <Button variant="outline" size="compact"
              key={c.id}
              onClick={() => (c.id === "align" ? decide("align") : (setMode(c.id), setText("")))}
              title={c.hint}
              className={cn("px-2 text-xs")}
            >
              {c.label}
              {c.id !== "align" && "…"}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}
