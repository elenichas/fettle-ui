/**
 * The project's fix policies, readable and choosable: how each kind of problem gets fixed when several fixes
 * would be valid. Autofix applies the ones its rules can carry out; AI fix and Apply in repo follow all of them.
 */
import { useEffect, useRef, useState } from "react"
import { BookOpenCheck, Sparkles, Wand2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { chosen, forTheme, policiesFor, type PolicyChoices, type Styling } from "./policies"
import { useStored } from "./store"
import { ISSUES, ROUTE } from "./issues"

export function usePolicies(project: string) {
  const [choices, setChoices] = useStored<PolicyChoices>(project, "policies", {})
  return { choices, choose: (id: string, option: string) => setChoices((c) => ({ ...c, [id]: option })) }
}

/**
 * `themes`: an app with several themes can let one theme choose differently (a dense developer panel used with a
 * mouse, say): its choices are saved as "<policy>@<theme>" and apply to that theme's components.
 */
export function PoliciesMenu({ project, styling, themes = [] }: { project: string; styling?: Styling; themes?: Array<{ id: string; name: string }> }) {
  const { choices, choose: setChoice } = usePolicies(project)
  const [theme, setTheme] = useState<string>("")
  const POLICIES = policiesFor(styling)
  const shown = forTheme(choices, theme || undefined)
  const choose = (id: string, option: string) => setChoice(theme ? `${id}@${theme}` : id, option)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
  }, [open])
  const changed = Object.entries(choices).filter(([k, v]) => POLICIES.some((p) => k.split("@")[0] === p.id && v !== p.default)).length
  const areas = [...new Set(POLICIES.map((p) => p.area))]

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="hover:bg-accent flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium" title="What the canvas fixes, and how this project fixes it">
        <BookOpenCheck className="size-4" /> Fix guide
        {!!changed && <span className="bg-muted rounded px-1 text-[11px] tabular-nums">{changed} set</span>}
      </button>
      {open && (
        <div className="bg-popover text-popover-foreground absolute top-full right-0 z-20 mt-2 flex max-h-[75vh] w-[min(34rem,calc(100vw-24px))] whitespace-normal flex-col rounded-xl border shadow-lg">
          <div className="border-b p-3">
            <h2 className="text-sm font-semibold">What the canvas fixes</h2>
            <p className="text-muted-foreground mt-1 text-xs leading-snug">The kinds of problem the canvas handles, each with one route. Anything else is a note to settle, or a change you describe in writing.</p>
            <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
              {ISSUES.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="min-w-0 truncate" title={i.title}>{i.title}</span>
                  <span className={cn("shrink-0 rounded-full px-1.5 text-[10.5px] font-semibold", ROUTE[i.route].className)} title={ROUTE[i.route].hint}>{ROUTE[i.route].label}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="border-b p-3">
            <h2 className="text-sm font-semibold">Fix policies</h2>
            <p className="text-muted-foreground mt-1 text-xs leading-snug">
              Many problems have more than one valid fix. Each policy says which one this project uses. <Wand2 className="inline size-3" /> Autofix applies it with its rules; <Sparkles className="inline size-3" /> AI fix and Apply in repo follow every policy. Saved in the project, so everyone fixes the same way.
            </p>
            {themes.length > 1 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px]" role="radiogroup" aria-label="Which theme's policies">
                <span className="text-muted-foreground">For</span>
                {[{ id: "", name: "the whole app" }, ...themes.slice(1).map((t) => ({ id: t.id, name: `${t.name} theme` }))].map((t) => (
                  <button key={t.id || "all"} role="radio" aria-checked={theme === t.id} onClick={() => setTheme(t.id)} className={cn("rounded-full border px-2 py-0.5", theme === t.id ? "bg-foreground text-background" : "hover:bg-accent")}>
                    {t.name}
                  </button>
                ))}
                {theme && <span className="text-muted-foreground w-full text-[11.5px]">Choices made here apply only to components of this theme; the rest follow the whole app.</span>}
              </div>
            )}
          </div>
          <div className="flex-1 space-y-5 overflow-y-auto p-3">
            {areas.map((area) => (
              <section key={area}>
                <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">{area}</h3>
                <ul className="space-y-3">
                  {POLICIES.filter((p) => p.area === area).map((p) => {
                    const now = chosen(shown, p.id)
                    const own = theme && choices[`${p.id}@${theme}`] !== undefined
                    return (
                      <li key={p.id} className="rounded-lg border p-2.5">
                        <div className="flex items-start gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-semibold">
                              {p.title}
                              {own && <span className="ml-1.5 rounded bg-amber-500/15 px-1 text-[10.5px] font-semibold text-amber-800">this theme&apos;s own</span>}
                            </p>
                            <p className="text-muted-foreground text-[11.5px] leading-snug">{p.problem}</p>
                          </div>
                          <span className={cn("flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold", p.autofix ? "bg-sky-500/10 text-sky-700" : "bg-fuchsia-500/10 text-fuchsia-700")}>
                            {p.autofix ? <Wand2 className="size-3" /> : <Sparkles className="size-3" />} {p.autofix ? "Autofix + AI" : "AI only"}
                          </span>
                        </div>
                        <fieldset className="mt-2 min-w-0 space-y-1">
                          <legend className="sr-only">{p.title}</legend>
                          {p.options.map((o) => (
                            <label key={o.id} className={cn("flex cursor-pointer gap-2 rounded-md p-1.5", now === o.id ? "bg-accent" : "hover:bg-accent/60")}>
                              <input type="radio" name={`${p.id}@${theme}`} checked={now === o.id} onChange={() => choose(p.id, o.id)} className="mt-0.5 accent-zinc-900" />
                              <span className="min-w-0 [overflow-wrap:anywhere]">
                                <span className="block text-[12.5px] font-medium">
                                  {o.label}
                                  {o.id === p.default && <span className="text-muted-foreground font-normal"> · default</span>}
                                </span>
                                <span className="text-muted-foreground block text-[11.5px] leading-snug">{(styling === "css" && o.css) || o.rule}</span>
                              </span>
                            </label>
                          ))}
                        </fieldset>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
