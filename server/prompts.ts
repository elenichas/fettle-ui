/** The prompts the canvas gives Claude: an AI fix (component or page), and a review of the flows. */
import fs from "node:fs"
import path from "node:path"
import { describeEdit } from "../src/project/model/manual.ts"
import { policyBrief } from "../src/project/fixes/policies.ts"
import type { ManualEdit } from "./drafts.ts"
import { root } from "./paths.ts"
import { pageComponent, readPolicies, readScan } from "./project-files.ts"
import type { LoadedProject } from "./projects.ts"

/** What one edit changes, for a prompt: its styles, and its new words. */
// (structure included: an element added there, with the JSX it is in the app's code; one deleted or moved elsewhere)
export const editLine = (m: ManualEdit) => `- ${m.label}: ${describeEdit(m)}`

/** AI review of the flows: what code cannot judge (a step the goal needs, an expected action that is missing). */
export function flowReviewPrompt(context: string) {
  return [
    "You review the user flows of an app for logic problems: not looks or accessibility (other checks cover those), but whether a user can do what each flow is for, get back, and recover from mistakes.",
    "Below are the app's flows (each a goal and its screens in order, with the action between them), what can be pressed on each screen that was checked live, and what deterministic checks already found. You may read the repo to confirm a guess before reporting it.",
    "",
    "Look for, for example: a step the goal needs that no flow shows (a review before paying, a way to edit what was entered); an action a user would expect on a screen that is missing (cancel, edit, undo, retry); a flow that ends without telling the user it worked; a choice that cannot be changed later; an error or empty state with no way forward.",
    "Do not repeat what the deterministic checks found. Report at most 8 problems, the clearest first. Be concrete: name the screen and the missing action. If you are unsure, say so in the detail or leave it out.",
    "",
    'Answer with JSON only: an array of {"screen": "<screen id from the list, or empty for the whole app>", "level": "warn" | "info", "title": "<under 12 words>", "detail": "<one or two sentences: what is missing and why it matters>"}.',
    "",
    context,
  ].join("\n")
}

/** AI fix: findings + the reviewer's instruction + their manual edits → a rewritten draft. */
export function autofixPrompt(p: LoadedProject, o: { entry: string; title: string; where?: string; findings: string[]; draft: string; hasDraft: boolean; instruction?: string; options?: boolean; manual: ManualEdit[]; attempt: number; proposal?: string }) {
  const cfg = JSON.parse(fs.readFileSync(path.join(root, "src/projects", p.id, "config.json"), "utf8")) as { css?: string; library?: string[]; rules?: string; tokensFrom?: string; jsxImportSource?: string }
  const rel = (f: string) => path.join(p.abs, f)
  return [
    `You are fixing a UI component for the design system of the repo at ${p.abs}.`,
    `Component: ${o.title}${o.where ? ` (source: ${rel(o.where.split(":")[0])}, line ${o.where.split(":")[1]})` : ""}.`,
    ...(o.proposal
      ? ["", `This component does not exist in the repo yet: it is a proposal drawn on the canvas, in ${path.join(root, "src/projects", p.id, "previews.tsx")} (the preview named "${o.proposal}"). Write it as a real library component: give it a name, typed props and the states the proposal shows, built from the library's parts.`]
      : []),
    "",
    ...(o.instruction ? ["What the reviewer wants (this comes first):", o.instruction, ""] : []),
    o.attempt > 1
      ? `Attempt ${o.attempt}: the canvas re-checked your previous draft and these problems are STILL failing. Fix them without undoing the rest:`
      : "Problems the canvas found:",
    ...o.findings.map((f) => `- ${f}`),
    ...(o.manual.length
      ? [
          "",
          "The reviewer already adjusted these elements by hand on the canvas. Keep their choices and write them into the code properly (token classes where a value is a token):",
          ...o.manual.map(editLine),
        ]
      : []),
    ...(o.options
      ? ["", "Show 2 or 3 clearly different options in the Draft default export, side by side, each labelled (Option A, B, C) with a one-line rationale. Export your recommended option under the component's original name."]
      : []),
    "",
    ...policyBrief(readPolicies(p.id)),
    "",
    "Do not invent product behaviour or promises (response times, prices, policies). If the design needs copy you cannot know, keep it neutral and add a // ASSUMPTION: comment next to it.",
    "",
    "Read these first:",
    ...(cfg.library ?? []).map((f) => `- ${rel(f)}: the component library. Reuse its components instead of writing new buttons, inputs or cards.`),
    ...(cfg.tokensFrom
      ? [`- ${rel(cfg.tokensFrom)}: the theme's colour constants. Use them (import them) instead of hex values; when a colour the design needs has no constant, say so in the doc comment.`]
      : cfg.css
        ? [`- ${rel(cfg.css)}: the theme tokens and utilities. Use token classes (bg-ink, text-ink-2, bg-sea, glass, rounded-2xl…), never hard-coded colours.`]
        : []),
    ...(cfg.jsxImportSource ? [`- The repo styles components with ${cfg.jsxImportSource}'s css prop: keep that style, do not introduce class names or another styling system.`] : []),
    ...(cfg.rules ? [`- ${rel(cfg.rules)}: the product's design and accessibility rules.`] : []),
    `- Existing drafts in ${path.join(root, "src/projects", p.id, "drafts")} show the expected file shape.`,
    ...(o.hasDraft ? [`- ${o.draft}: the current draft. Improve it rather than starting over, unless the reviewer asks for a redesign.`] : []),
    "",
    `Write the fixed component to ${o.draft} and do not create or change any other file. Never edit the repo itself.`,
    "The draft file must:",
    `- start with a doc comment that lists, as short bullets, what you changed and why`,
    `- import repo modules as "@repo/${p.id}/<path from the repo root, without extension>" (for example "@repo/${p.id}/${(cfg.library?.[0] ?? "src/components/ui.tsx").replace(/\.(t|j)sx?$/, "")}")${p.aliasRoot ? `; the repo's own "@/" means "${p.aliasRoot}/", so its "@/x" is "@repo/${p.id}/${p.aliasRoot}/x" here` : ""}, and npm packages normally`,
    `- export the fixed component under its original name, keeping its props so callers do not change`,
    `- export const parts = { <ComponentName> }`,
    `- export default function Draft() that renders the fixed component on a padded container${cfg.jsxImportSource ? "" : ` (<div className="ambient min-h-full p-5"> in this repo)`}, showing its main states (empty, filled, after submit, disabled if it has one) with realistic sample content`,
    cfg.rules
      ? "Fix accessibility (semantic buttons and labels, 12px minimum text, 44px touch targets, AA contrast, visible focus, alt text, state not by colour alone) and make it match the brand."
      : "Fix accessibility to WCAG 2.2 AA (semantic buttons and labels, AA contrast, targets of at least 24px, visible focus, alt text, state not by colour alone) and keep the repo's look.",
    "When done, reply with one sentence summarising the fix.",
  ].join("\n")
}

/** AI fix for a page project: Claude edits copies of the app's files, for one component, within its own theme. */
export function pagePrompt(p: LoadedProject, o: { title: string; where?: string; findings: string[]; draft: string; hasDraft: boolean; instruction?: string; manual: ManualEdit[]; attempt: number }) {
  const scan = readScan(p.id)
  const c = pageComponent(p.id, o.where, o.title)
  const theme = scan.themes?.find((t) => t.id === c?.theme) ?? scan.themes?.[0]
  const others = (scan.themes ?? []).filter((t) => t.id !== theme?.id)
  const files = [...new Set((c?.rules ?? []).map((r) => r.file))]
  return [
    `You are fixing one part of a web app built with plain HTML, CSS and JavaScript (no framework). The repo is at ${p.abs}; read anything there.`,
    `Component: ${o.title}: the elements matching \`${c?.selector ?? o.title}\`${files.length ? `, styled in ${files.join(", ")}` : ""}${c?.rules?.length ? ` (rules at ${c.rules.slice(0, 6).map((r) => `${r.file}:${r.line}`).join(", ")})` : ""}. Its markup is in the page and in the scripts that write HTML (template strings).`,
    ...(theme
      ? [
          "",
          `It belongs to the "${theme.name}" theme: colours come from the CSS variables defined on \`${theme.scope}\`${theme.appearances.length > 1 ? `, in ${theme.appearances.length} appearances (${theme.appearances.map((a) => `${a.name}: \`${a.selector}\``).join("; ")}). A fix must work in every appearance: the canvas checks each one` : ""}.`,
          `Use only this theme's variables: ${theme.appearances[0].tokens.map((t) => `--${t.name}`).join(", ")}.`,
          ...(others.length ? [`The app has other themes (${others.map((t) => `"${t.name}" on \`${t.scope}\``).join(", ")}). Never use their colours or variables here, and do not change their definitions.`] : []),
          "If a value the design needs has no variable, keep the closest variable and say so in your reply; do not add hex colours.",
        ]
      : []),
    "",
    ...(o.instruction ? ["What the reviewer wants (this comes first):", o.instruction, ""] : []),
    o.attempt > 1 ? `Attempt ${o.attempt}: the canvas re-checked your previous draft and these problems are STILL failing. Fix them without undoing the rest:` : "Problems the canvas found:",
    ...o.findings.map((f) => `- ${f}`),
    ...(o.manual.length ? ["", "The reviewer adjusted these elements by hand on the canvas. Keep their choices and write them into the CSS (variables where a value is a theme colour):", ...o.manual.map(editLine)] : []),
    "",
    ...policyBrief(readPolicies(p.id, theme?.id), "css"),
    "",
    `The fix is a draft: copies of the app's files are in ${o.draft}, at the same paths as in the repo (for example ${path.join(o.draft, p.page?.files[0] ?? "web/styles.css")}). Edit those copies only. Never edit the repo itself and do not create other files.`,
    "Change only what this component needs and leave every other line exactly as it is: the copies are merged back into the repo as a patch, so unrelated edits become conflicts.",
    "Prefer fixing a style in the component's own rules over adding overrides elsewhere. Keep the app's code style. Do not add dependencies.",
    "Fix accessibility to WCAG 2.2 AA (semantic controls and names, AA contrast in every appearance, targets of at least 24px, visible focus, state not by colour alone) and keep the app's look.",
    "When done, reply with one sentence summarising the fix.",
  ].join("\n")
}
