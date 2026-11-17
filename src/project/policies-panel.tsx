/**
 * The project's fix policies, readable and choosable: how each kind of problem gets fixed when several fixes
 * would be valid. Autofix applies the ones its rules can carry out; AI fix and Send to repo follow all of them.
 */
import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { BookOpenCheck, Sparkles, Wand2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { chosen, forTheme, policiesFor, type PolicyChoices, type Styling } from "./policies"
import { useStored } from "./store"
import { ISSUES, ROUTE } from "./issues"
import { Button } from "@/components/ui/button"

export function usePolicies(project: string) {
  const [choices, setChoices] = useStored<PolicyChoices>(project, "policies", {})
  return { choices, choose: (id: string, option: string) => setChoices((c) => ({ ...c, [id]: option })) }
}

/**
 * `themes`: an app with several themes can let one theme choose differently (a dense developer panel used with a
 * mouse, say): its choices are saved as "<policy>@<theme>" and apply to that theme's components.
 */
/** Opens the Fix guide from anywhere (the Actions tab's results), scrolled to these policies and highlighting them. */
export const OPEN_FIX_GUIDE = "canvas:open-fix-guide"
export function openFixGuide(policies: string[] = []) {
  window.dispatchEvent(new CustomEvent(OPEN_FIX_GUIDE, { detail: { policies } }))
}

export function PoliciesMenu({ project, styling, themes = [] }: { project: string; styling?: Styling; themes?: Array<{ id: string; name: string }> }) {
  const { choices, choose: setChoice } = usePolicies(project)
  const [theme, setTheme] = useState<string>("")
  const POLICIES = policiesFor(styling)
  const shown = forTheme(choices, theme || undefined)
  const choose = (id: string, option: string) => setChoice(theme ? `${id}@${theme}` : id, option)
  const [open, setOpen] = useState(false)
  /** Policies to point at, when opened from a fix's result. */
  const [focus, setFocus] = useState<string[]>([])
  const ref = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const on = (e: Event) => {
      const ids = (e as CustomEvent<{ policies: string[] }>).detail?.policies ?? []
      setFocus(ids)
      setOpen(true)
      // after it renders: bring the first one into view
      setTimeout(() => panel.current?.querySelector(`[data-policy="${ids[0]}"]`)?.scrollIntoView({ block: "nearest" }), 50)
    }
    window.addEventListener(OPEN_FIX_GUIDE, on)
    return () => window.removeEventListener(OPEN_FIX_GUIDE, on)
  }, [])
  useEffect(() => {
    if (!open) return setFocus([])
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && !panel.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
  }, [open])
  const changed = Object.entries(choices).filter(([k, v]) => POLICIES.some((p) => k.split("@")[0] === p.id && v !== p.default)).length
  const areas = [...new Set(POLICIES.map((p) => p.area))]

  return (
    <div ref={ref} className="relative">
      <Button variant="ghost" size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="gap-1.5 px-2" title="What the canvas fixes, and how this project fixes it">
        <BookOpenCheck className="size-4" /> <span className="max-2xl:sr-only">Fix guide</span>
        {!!changed && <span className="bg-muted rounded px-1 text-xs tabular-nums">{changed} set</span>}
      </Button>
      {open &&
        // in the page's body, not the toolbar: the toolbar's blur would make it the frame of this fixed panel
        createPortal(
        // the project's rulebook is a panel down the side of the window, not a small menu: fifteen policies need the room
        <div ref={panel} role="dialog" aria-label="Fix guide" className="bg-popover text-popover-foreground fixed top-3 right-3 bottom-3 z-40 flex w-152 max-w-viewport flex-col rounded-xl border whitespace-normal shadow-xl">
          <div className="border-b p-3">
            <h2 className="text-sm font-semibold">What the canvas fixes</h2>
            <p className="text-muted-foreground mt-1 text-xs leading-snug">The kinds of problem the canvas handles, each with one route. Anything else is a note to settle, or a change you describe in writing.</p>
            {/* by how each is fixed: what the rules do, what AI does, what a person decides */}
            <div className="mt-2 space-y-2.5">
              {(["autofix", "ai", "eye", "consolidate"] as const).map((route) => {
                const list = ISSUES.filter((i) => i.route === route)
                if (!list.length) return null
                return (
                  <div key={route}>
                    <p className="mb-1 flex items-center gap-1.5">
                      <span className={cn("rounded-full px-1.5 text-xs font-semibold", ROUTE[route].className)}>{ROUTE[route].label}</span>
                      <span className="text-muted-foreground text-xs">{list.length}</span>
                    </p>
                    <ul className="text-xs leading-relaxed" title={ROUTE[route].hint}>
                      {list.map((i, n) => (
                        <li key={i.id} className="inline">
                          {i.title}
                          {n < list.length - 1 && <span className="text-muted-foreground"> · </span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </div>
          </div>
          <div className="border-b p-3">
            <h2 className="text-sm font-semibold">Fix policies</h2>
            <p className="text-muted-foreground mt-1 text-xs leading-snug">
              Many problems have more than one valid fix. Each policy says which one this project uses. <Wand2 className="inline size-3" /> Autofix applies it with its rules; <Sparkles className="inline size-3" /> AI fix and Send to repo follow every policy. Saved in the project, so everyone fixes the same way.
            </p>
            {themes.length > 1 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs" role="radiogroup" aria-label="Which theme's policies">
                <span className="text-muted-foreground">For</span>
                {[{ id: "", name: "the whole app" }, ...themes.slice(1).map((t) => ({ id: t.id, name: `${t.name} theme` }))].map((t) => (
                  <Button variant="outline" size="xs" key={t.id || "all"} role="radio" aria-checked={theme === t.id} onClick={() => setTheme(t.id)} className={cn("rounded-full", theme === t.id ? "border-primary/40 bg-primary/10 text-primary" : "hover:bg-accent")}>
                    {t.name}
                  </Button>
                ))}
                {theme && <span className="text-muted-foreground w-full text-xs">Choices made here apply only to components of this theme; the rest follow the whole app.</span>}
              </div>
            )}
          </div>
          <div className="flex-1 space-y-5 overflow-y-auto p-3">
            {areas.map((area) => (
              <section key={area}>
                <h3 className="mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">{area}</h3>
                <ul className="space-y-3">
                  {POLICIES.filter((p) => p.area === area).map((p) => {
                    const now = chosen(shown, p.id)
                    const own = theme && choices[`${p.id}@${theme}`] !== undefined
                    return (
                      <li key={p.id} data-policy={p.id} className={cn("rounded-lg border p-2.5", focus.includes(p.id) && "border-info ring-2 ring-info/30")}>
                        <div className="flex items-start gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-ui font-semibold">
                              {p.title}
                              {own && <span className="ml-1.5 rounded bg-warning/12 px-1 text-xs font-semibold text-warning">this theme&apos;s own</span>}
                            </p>
                            <p className="text-muted-foreground text-xs leading-snug">{p.problem}</p>
                          </div>
                          <span className={cn("flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-xs font-semibold", p.autofix ? "bg-info/10 text-info" : "bg-primary/10 text-primary")}>
                            {p.autofix ? <Wand2 className="size-3" /> : <Sparkles className="size-3" />} {p.autofix ? "Autofix + AI" : "AI only"}
                          </span>
                        </div>
                        <fieldset className="mt-2 min-w-0 space-y-1">
                          <legend className="sr-only">{p.title}</legend>
                          {p.options.map((o) => (
                            <label key={o.id} className={cn("flex cursor-pointer gap-2 rounded-md p-1.5", now === o.id ? "bg-accent" : "hover:bg-accent/60")}>
                              <input type="radio" name={`${p.id}@${theme}`} checked={now === o.id} onChange={() => choose(p.id, o.id)} className="mt-0.5 accent-primary" />
                              <span className="min-w-0 wrap-anywhere">
                                <span className="block text-xs font-medium">
                                  {o.label}
                                  {o.id === p.default && <span className="text-muted-foreground font-normal"> · default</span>}
                                </span>
                                <span className="text-muted-foreground block text-xs leading-snug">{(styling === "css" && o.css) || o.rule}</span>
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
        </div>,
          document.body,
        )}
    </div>
  )
}
