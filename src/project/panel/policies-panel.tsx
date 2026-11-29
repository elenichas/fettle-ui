/**
 * The project's fix policies, readable and choosable: how each kind of problem gets fixed when several fixes would be
 * valid. Autofix applies the ones its rules can carry out; the agent and Send to repo follow all of them. They are
 * part of the fix spec (specs/fixes.json) and are chosen on its page, the Specs canvas; the toolbar's Specs button
 * and every "Change policy" open it there.
 */
import { useEffect, useState } from "react"
import { useNavigate } from "react-router"
import { Badge } from "@/components/ui/badge"
import { BookOpenCheck, Sparkles, Wand2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { chosen, forTheme, policiesFor, POLICIES, type PolicyChoices, type Styling } from "../fixes/policies"
import { useStored } from "../model/store"
import { projectPath } from "../shell/routes"
import { Button } from "@/components/ui/button"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

export function usePolicies(project: string) {
  const [choices, setChoices] = useStored<PolicyChoices>(project, "policies", {})
  return { choices, choose: (id: string, option: string) => setChoices((c) => ({ ...c, [id]: option })) }
}

/** The address of the Specs canvas, at an issue type's or a policy's section. */
export const specsPath = (project: string, at?: { type?: string; policy?: string }) => `${projectPath(project, "specs")}${at?.type ? `#${at.type}` : at?.policy ? `#policy-${at.policy}` : ""}`

/** Opens the Specs canvas from anywhere (a fix's results, the Audit's "Change policy"), at these policies. */
const OPEN_SPECS = "canvas:open-specs"
export function openFixGuide(policies: string[] = []) {
  window.dispatchEvent(new CustomEvent(OPEN_SPECS, { detail: { policies } }))
}

/** The toolbar's way in to the Specs canvas (it replaced the Fix guide), with how many policies the project set. */
export function PoliciesMenu({ project }: { project: string; styling?: Styling; themes?: Array<{ id: string; name: string }> }) {
  const navigate = useNavigate()
  const { choices } = usePolicies(project)
  useEffect(() => {
    const on = (e: Event) => {
      const ids = (e as CustomEvent<{ policies: string[] }>).detail?.policies ?? []
      navigate(specsPath(project, ids[0] ? { policy: ids[0] } : undefined))
    }
    window.addEventListener(OPEN_SPECS, on)
    return () => window.removeEventListener(OPEN_SPECS, on)
  }, [navigate, project])
  const changed = Object.entries(choices).filter(([k, v]) => POLICIES.some((p) => k.split("@")[0] === p.id && v !== p.default)).length
  return (
    <Button variant="ghost" size="toolbar" data-tour="policies" tooltip="Specs: what the app can handle, and how this project fixes it (its policies)" onClick={() => navigate(specsPath(project))}>
      <BookOpenCheck /> <span className="max-2xl:sr-only">Specs</span>
      {!!changed && <Badge variant="neutral" className="px-1.5 tabular-nums">{changed} set</Badge>}
    </Button>
  )
}

/**
 * The policies with their options, chosen here (saved in the project, so everyone fixes the same way). `themes`: an app
 * with several themes can let one theme choose differently (a dense developer panel used with a mouse, say): its
 * choices are saved as "<policy>@<theme>" and apply to that theme's components. `focus`: policies to point at.
 */
export function PolicyChoicesList({ project, styling, themes = [], focus = [] }: { project: string; styling?: Styling; themes?: Array<{ id: string; name: string }>; focus?: string[] }) {
  const { choices, choose: setChoice } = usePolicies(project)
  const [theme, setTheme] = useState<string>("")
  const list = policiesFor(styling)
  const shown = forTheme(choices, theme || undefined)
  const choose = (id: string, option: string) => setChoice(theme ? `${id}@${theme}` : id, option)
  const areas = [...new Set(list.map((p) => p.area))]
  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-xs leading-snug">
        Many problems have more than one valid fix. Each policy says which one this project uses. <Wand2 className="inline size-3" /> Autofix applies it with its rules; <Sparkles className="inline size-3" /> the agent and Send to repo follow every policy. Saved in the project, so everyone fixes the same way.
      </p>
      {themes.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs" role="radiogroup" aria-label="Which theme's policies">
          <span className="text-muted-foreground">For</span>
          {[{ id: "", name: "the whole app" }, ...themes.slice(1).map((t) => ({ id: t.id, name: `${t.name} theme` }))].map((t) => (
            <Button variant="outline" size="xs" key={t.id || "all"} role="radio" aria-checked={theme === t.id} aria-pressed={theme === t.id} onClick={() => setTheme(t.id)} className="rounded-full">
              {t.name}
            </Button>
          ))}
          {theme && <span className="text-muted-foreground w-full text-xs">Choices made here apply only to components of this theme; the rest follow the whole app.</span>}
        </div>
      )}
      {areas.map((area) => (
        <section key={area}>
          <h4 className="mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">{area}</h4>
          <ul className="grid gap-3 lg:grid-cols-2">
            {list.filter((p) => p.area === area).map((p) => {
              const now = chosen(shown, p.id)
              const own = theme && choices[`${p.id}@${theme}`] !== undefined
              return (
                <li key={p.id} id={`policy-${p.id}`} data-policy={p.id} className={cn("scroll-mt-4 rounded-lg border p-2.5", focus.includes(p.id) && "border-info ring-2 ring-info/30")}>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-ui font-semibold">
                        {p.title}
                        {own && <Badge variant="warning" className="ml-1.5">this theme&apos;s own</Badge>}
                      </p>
                      <p className="text-muted-foreground text-xs leading-snug">{p.problem}</p>
                    </div>
                    <Badge variant={p.autofix ? "info" : "brand"} className="px-1.5">
                      {p.autofix ? <Wand2 className="size-3" /> : <Sparkles className="size-3" />} {p.autofix ? "Autofix + agent" : "Agent only"}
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
  )
}
