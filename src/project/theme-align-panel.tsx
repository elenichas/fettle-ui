/**
 * What is off the theme, in the panel: each value behind a finding and where it is (DriftItems), and Autofix for
 * them all (ThemeAlign): the plan the rules make from the project's policies, what they leave for a person and why,
 * then one branch with every change, written in without AI.
 */
import { useEffect, useMemo, useState } from "react"
import { ChevronRight, GitBranch, Wand2 } from "lucide-react"
import type { Project } from "@/projects"
import { cn } from "@/lib/utils"
import { chosen } from "./policies"
import { openFixGuide, usePolicies } from "./policies-panel"
import { repoApi } from "./draft-api"
import type { Applied } from "./review-model"
import { HOW, planThemeAlign, type DriftItem, type DriftNote } from "./theme-align"

const code = "font-mono text-[12px]"

/** The values behind one finding: how often, what it becomes (or why it stays), and the files it is in. */
export function DriftItems({ items }: { items: DriftItem[] }) {
  const [open, setOpen] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, 8)
  return (
    <ul className="mt-1.5 divide-y rounded-md border text-[12px]">
      {shown.map((it, i) => {
        const key = `${it.value}#${i}`
        return (
          <li key={key}>
            <button onClick={() => setOpen(open === key ? null : key)} aria-expanded={open === key} className="hover:bg-accent/50 flex w-full items-start gap-1.5 px-2 py-1.5 text-left">
              <ChevronRight className={cn("text-muted-foreground mt-0.5 size-3 shrink-0 transition-transform", open === key && "rotate-90")} />
              <span className="min-w-0 flex-1">
                <code className={code}>{it.value}</code>
                {it.label ? <span className="text-muted-foreground"> “{it.label}”</span> : null}
                <span className="text-muted-foreground tabular-nums"> ×{it.count}</span>
                {it.to ? (
                  <span className="text-muted-foreground">
                    {" "}→ <code className={cn(code, "text-foreground")}>{it.to}</code>
                  </span>
                ) : (
                  <span className="block text-amber-800">{it.why}</span>
                )}
              </span>
              <span className="text-muted-foreground shrink-0 tabular-nums">
                {it.files.length} file{it.files.length === 1 ? "" : "s"}
              </span>
            </button>
            {open === key && (
              <ul className="text-muted-foreground space-y-0.5 px-7 pb-2">
                {it.files.map((f) => {
                  const lines = (it.at ?? []).filter((a) => a.startsWith(`${f}:`)).map((a) => a.slice(f.length + 1))
                  return (
                    <li key={f} className={code}>
                      {f}
                      {lines.length ? `:${lines.join(", ")}` : ""}
                    </li>
                  )
                })}
              </ul>
            )}
          </li>
        )
      })}
      {items.length > 8 && (
        <li>
          <button onClick={() => setAll(!all)} className="text-muted-foreground hover:text-foreground w-full px-2 py-1.5 text-left underline underline-offset-2">
            {all ? "Show fewer" : `Show ${items.length - 8} more`}
          </button>
        </li>
      )}
    </ul>
  )
}

/** The branch that aligns them, once made: its state in a line. */
function BranchState({ a }: { a: Applied }) {
  const bad = a.state === "error" || (a.checks && !a.checks.ok)
  return (
    <p className={cn("text-[12.5px]", bad ? "text-red-700" : "text-emerald-700")}>
      {a.state === "running"
        ? "Making the branch…"
        : a.state === "error"
          ? `It did not finish: ${a.error}`
          : a.merged
            ? `Aligned: ${a.branch} is merged.`
            : `${a.branch} @ ${a.sha} aligns ${a.files.length} file${a.files.length === 1 ? "" : "s"}. ${a.checks ? (a.checks.ok ? `The repo's checks pass (${a.checks.ran.join(", ")}): push and merge it from Branches.` : "The repo's checks fail on it: look before merging.") : ""}`}
    </p>
  )
}

/**
 * Autofix for what is off the theme: the plan, as the policies say, and one branch with all of it. `only`: the checks
 * to align (one Audit row), else all of them.
 */
export function ThemeAlign({ project, only, onClose }: { project: Project; only?: string[]; onClose?: () => void }) {
  const id = project.manifest.id
  const { choices } = usePolicies(id)
  const drift = ((project.scan as unknown as { themeDrift?: DriftNote[] }).themeDrift ?? []) as DriftNote[]
  const plan = useMemo(() => planThemeAlign(drift, (p) => chosen(choices, p), only), [drift, choices, only])
  const entry = only?.length === 1 ? `theme-align-${only[0].replace(/^theme-/, "")}` : "theme-align"
  const [applied, setApplied] = useState<Applied | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => void repoApi.list(id).then((l) => setApplied(l.find((a) => a.entry === entry && !a.retired) ?? null)), [id, entry])

  const apply = () => {
    if (!confirm(`Make a branch that writes ${plan.uses} values typed by hand as the theme's own classes, in ${plan.files.length} files? No AI: each is a class swap. The repo's checks run on it, and nothing is pushed.`)) return
    setBusy(true)
    setErr(null)
    const brief = `Align with the theme: ${plan.swaps.map((s) => `${s.from} → ${s.to}`).join(", ")}.`
    repoApi
      .apply({ project: id, entry, id: "themes", title: "Align with the theme", kind: "brief", brief, ops: plan.ops })
      .then(() => {
        const poll = () =>
          void repoApi.list(id).then((l) => {
            const a = l.find((x) => x.entry === entry) ?? null
            setApplied(a)
            if (a?.state === "running") setTimeout(poll, 2500)
            else setBusy(false)
          })
        poll()
      }, (e) => (setErr(String((e as Error).message)), setBusy(false)))
  }

  const groups = [...new Set(plan.swaps.map((s) => s.how))]
  return (
    <div className="bg-muted/30 space-y-2.5 rounded-lg border p-3 text-[13px]">
      <p className="flex items-start gap-2">
        <Wand2 className="mt-0.5 size-3.5 shrink-0 text-sky-700" />
        <span className="min-w-0 flex-1">
          {plan.uses ? (
            <>
              Autofix writes <b className="tabular-nums">{plan.uses}</b> value{plan.uses === 1 ? "" : "s"} typed by hand as the theme&apos;s own classes, in <b className="tabular-nums">{plan.files.length}</b> file{plan.files.length === 1 ? "" : "s"}, on one branch. No AI.
            </>
          ) : (
            "Nothing the rules can align: what is left needs a person to choose."
          )}{" "}
          <button onClick={() => openFixGuide(["type-size", "shape", "colour-tokens"])} className="text-muted-foreground hover:text-foreground underline underline-offset-2">
            Change how (Fix guide)
          </button>
        </span>
        {onClose && (
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground text-[12px]">
            Close
          </button>
        )}
      </p>
      {groups.map((how) => {
        const list = plan.swaps.filter((s) => s.how === how)
        return (
          <section key={how}>
            <h5 className="text-muted-foreground mb-1 text-[12px] font-semibold">
              To {HOW[how]} · {list.reduce((n, s) => n + s.count, 0)}
            </h5>
            <p className="flex flex-wrap gap-x-3 gap-y-0.5">
              {list.map((s, i) => (
                <span key={`${s.from}${i}`} className="whitespace-nowrap" title={s.files.join("\n")}>
                  <code className={code}>{s.from}</code> → <code className={code}>{s.to}</code>
                  <span className="text-muted-foreground tabular-nums"> ×{s.count}</span>
                </span>
              ))}
            </p>
          </section>
        )
      })}
      {plan.left.length > 0 && (
        <section>
          <h5 className="mb-1 text-[12px] font-semibold text-amber-800">Left for you · {plan.left.reduce((n, s) => n + s.count, 0)}</h5>
          <ul className="space-y-0.5">
            {plan.left.map((l, i) => (
              <li key={`${l.value}${i}`} title={l.files.join("\n")}>
                <code className={code}>{l.value}</code>
                <span className="text-muted-foreground tabular-nums"> ×{l.count}</span>
                <span className="text-muted-foreground">: {l.why}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {applied && <BranchState a={applied} />}
      {err && <p className="text-[12.5px] text-red-700">{err}</p>}
      {plan.uses > 0 && (!applied || applied.state === "error") && (
        <button onClick={apply} disabled={busy} className="flex h-7 items-center gap-1.5 rounded-md bg-sky-600 px-2.5 text-[12px] font-medium text-white hover:bg-sky-700 disabled:opacity-50" title="Makes a local branch with every swap, with no AI, then the repo's checks run. Nothing is pushed.">
          <GitBranch className="size-3.5" /> Align on a branch
        </button>
      )}
    </div>
  )
}
