/**
 * The project's fix policies, readable and choosable: how each kind of problem gets fixed when several fixes
 * would be valid. Autofix applies the ones its rules can carry out; AI fix and Send to repo follow all of them.
 */
import { useEffect, useRef, useState } from "react"
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Badge } from "@/components/ui/badge"
import { BookOpenCheck, Sparkles, Wand2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { chosen, forTheme, policiesFor, type PolicyChoices, type Styling } from "../fixes/policies"
import { useStored } from "../model/store"
import { ISSUES, ROUTE, type Route } from "../fixes/issues"
import { SPEC, specPageUrl } from "../specs/fixes"
import { Button } from "@/components/ui/button"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

export function usePolicies(project: string) {
  const [choices, setChoices] = useStored<PolicyChoices>(project, "policies", {})
  return { choices, choose: (id: string, option: string) => setChoices((c) => ({ ...c, [id]: option })) }
}

/**
 * `themes`: an app with several themes can let one theme choose differently (a dense developer panel used with a
 * mouse, say): its choices are saved as "<policy>@<theme>" and apply to that theme's components.
 */
/** Opens the Fix guide from anywhere (a fix's results), scrolled to these policies and highlighting them. */
const OPEN_FIX_GUIDE = "canvas:open-fix-guide"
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
    if (!open) setFocus([])
  }, [open])
  const changed = Object.entries(choices).filter(([k, v]) => POLICIES.some((p) => k.split("@")[0] === p.id && v !== p.default)).length
  const areas = [...new Set(POLICIES.map((p) => p.area))]

  return (
    // the project's rulebook is a sheet down the side of the window, not a small menu: fifteen policies need the room
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="toolbar" tooltip="What the canvas fixes, and how this project fixes it">
          <BookOpenCheck /> <span className="max-2xl:sr-only">Fix guide</span>
          {!!changed && <Badge variant="neutral" className="px-1.5 tabular-nums">{changed} set</Badge>}
        </Button>
      </SheetTrigger>
      <SheetContent ref={panel} side="right" aria-describedby={undefined} className="w-152 max-w-viewport gap-0 overflow-hidden whitespace-normal sm:max-w-none">
        <SheetTitle className="sr-only">Fix guide</SheetTitle>
        <SheetDescription className="sr-only">What the canvas fixes, and the policies this project fixes it by.</SheetDescription>
          <div className="border-b p-3">
            <h2 className="text-sm font-semibold">What the canvas fixes</h2>
            <p className="text-muted-foreground mt-1 text-xs leading-snug">
              The kinds of problem the canvas handles, each with one route. Anything else is a note to settle, or a change you describe in writing.{" "}
              <a href={specPageUrl()} target="_blank" rel="noreferrer" className="text-foreground underline underline-offset-2">Read the fix spec</a>: every kind, its fixes and how it shows, the same document the agent reads.
            </p>
            {/* by how each is fixed: what the rules do, what AI does, what a person decides */}
            <div className="mt-2 space-y-2.5">
              {/* the spec's actions the Fix guide lists (specs/fixes.json, fixGuide), in its order */}
              {SPEC.actions.filter((a) => a.fixGuide).map((a) => a.id as Route).map((route) => {
                const list = ISSUES.filter((i) => i.route === route)
                if (!list.length) return null
                return (
                  <div key={route}>
                    <p className="mb-1 flex items-center gap-1.5">
                      <Badge variant="plain" className={cn("px-1.5", ROUTE[route].className)}>{ROUTE[route].label}</Badge>
                      <span className="text-muted-foreground text-xs">{list.length}</span>
                    </p>
                    <ul className="text-xs leading-relaxed" title={ROUTE[route].hint}>
                      {list.map((i, n) => (
                        <li key={i.id} className="inline">
                          <a href={specPageUrl({ type: i.id })} target="_blank" rel="noreferrer" className="underline decoration-muted-foreground/40 underline-offset-2 hover:decoration-foreground">{i.title}</a>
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
                  <Button variant="outline" size="xs" key={t.id || "all"} role="radio" aria-checked={theme === t.id} aria-pressed={theme === t.id} onClick={() => setTheme(t.id)} className="rounded-full">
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
                              {own && <Badge variant="warning" className="ml-1.5">this theme&apos;s own</Badge>}
                            </p>
                            <p className="text-muted-foreground text-xs leading-snug">
                              {p.problem}{" "}
                              <a href={specPageUrl({ policy: p.id })} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">In the spec</a>
                            </p>
                          </div>
                          <Badge variant={p.autofix ? "info" : "brand"} className="px-1.5">
                            {p.autofix ? <Wand2 className="size-3" /> : <Sparkles className="size-3" />} {p.autofix ? "Autofix + AI" : "AI only"}
                          </Badge>
                        </div>
                        <RadioGroup value={now} onValueChange={(v) => choose(p.id, v)} aria-label={p.title} className="mt-2 min-w-0 gap-1">
                          {p.options.map((o) => (
                            <label key={o.id} className={cn("flex cursor-pointer gap-2 rounded-md p-1.5", now === o.id ? "bg-accent" : "hover:bg-accent/60")}>
                              <RadioGroupItem value={o.id} className="mt-0.5" />
                              <span className="min-w-0 wrap-anywhere">
                                <span className="block text-xs font-medium">
                                  {o.label}
                                  {o.id === p.default && <span className="text-muted-foreground font-normal"> · default</span>}
                                </span>
                                <span className="text-muted-foreground block text-xs leading-snug">{(styling === "css" && o.css) || o.rule}</span>
                              </span>
                            </label>
                          ))}
                        </RadioGroup>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
          </div>
      </SheetContent>
    </Sheet>
  )
}
