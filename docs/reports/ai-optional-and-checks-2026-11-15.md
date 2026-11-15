# Works without AI, says when it uses AI, and two new code checks

15 November 2026 · `canvas-onboarding` · tested in the sandbox on nextjs/saas-starter (public; only read), plus the earlier projects for regressions

The principle: the canvas works end to end without AI, and AI is an announced extra on top.

## 1. Making AI use clear

- **Add a project** shows whether Claude Code is installed here, and gives a choice: "Use AI for sample content and user flows". It says what AI does (through Claude Code, with the person's Claude account) and what the code does without it. Steps that use AI carry an **AI** tag while they run.
- **AI activity** (toolbar and Audit) lists every AI call for the project: what it was for, when, how long, and whether it worked. It also says what does and does not use AI. Every call is logged to `<state>/ai-log/<project>.jsonl`, both by the server (AI fix, Apply, its repair round, Combine) and by onboarding.
- **Provenance:**
  - Each component says where its sample content came from: written by AI, written from the code, or none.
  - Each flow carries a chip, "Traced by AI" or "From the code".
  - An AI run's summary no longer claims the samples came from the code.
- **Apply** says "Uses AI" and explains it before you press it, on the button ("… (uses AI)") and in its description. Plain-page fixes are still merged without AI.
- **Combine** no longer rebuilds conflicting branches with AI silently. It reports the conflicts and offers "Rebuild N with AI".

## 2. Consistency checker (no AI)

`scripts/consistency.mjs` runs in every scan and looks at two kinds of family:
- **Card-like surfaces:** a fill and a corner radius, grouped by those two. Their border, shadow and ring should agree. Padding is left alone, since compact and roomy cards are both right.
- **Uses of a library component** (`<Card className="border-0">` against the default Card).

A family needs at least 3 members and a 60% majority. Each member that differs becomes a "Consistency" finding on its component or screen, for example: "this one has border border-border for its border; 7 of 10 have no border". The same difference across components rolls up into one Audit pattern.

The new **consistency** policy has two options: "Align with the majority" (the default) or "Report only". With the first, Autofix swaps only the differing property's classes, and hover and other prefixed classes are kept. Tested on the popup-card example (3 of 10 with a border) and on Card uses that remove the border. saas-starter, landytech and Aspra currently have no differences: their 35 families are consistent.

## 3. Without AI

On saas-starter:

| | Before | After |
|---|---|---|
| Install | Failed: pnpm 12 errors on skipped build scripts | Fixed; a partial install is retried too |
| Components rendering | 0 of 16 | **16 of 16**, 15 with sample content written from the code |
| Page screens | none | **6 routes**; the 2 async server pages are listed with why they aren't shown |
| Flows | none | **3 flows, 6 screens**, from the links in the code; driven at desktop and phone width |

General changes, for any repo:
- **Server actions** (`'use server'` files) get stand-ins in previews. One such file used to break every component, by pulling in the database and `dotenv`.
- **Next.js stand-ins** (`src/preview/next/`): an in-memory router for `next/navigation` and `next/link`, `next/image` as a plain image, empty `next/headers`, `next/server` as Fetch objects. `next/font` imports give empty class names.
- **Sample content from the code** (`code-specimens.mjs`):
  - component families composed (Card with its Header, Title, Content and Footer);
  - Radix and shadcn compounds by recipe: Avatar, RadioGroup, Tabs, Select, Accordion, Table, ToggleGroup, and dialogs and menus shown open;
  - cva variants side by side;
  - fields with a placeholder.

  The AI step, when used, rewrites the same file.
- **Next.js pages as screens** (`next-routes.mjs`): every `app/**/page.tsx`, with its section layouts, rendered by a small app shell, so links move between pages inside the preview.
- **Flows from links:** `<Link href>` text and nav items (`{ href, label }`), shortest paths from "/". A link the drive can't press (shown only when signed in) is set aside and the flows rebuilt around it. Pages no link reaches are listed on their own.
- **The drive opens a closed menu by itself** when a control is hidden (a phone's hamburger), so flows need no steps specific to one width. Every app gets this.
- The onboarding summary lists each failure reason once, not once per component.

## 4. saas-starter with AI, as a reference

16 of 16 components render, and the AI wrote 3 flows with product names ("Sign up", "Sign in", "Create an account from sign-in") over 9 screens, all reached. Without AI, the same pages are reached and checked, with plain names ("From Home", "From /dashboard"). The AI adds better names and realistic sample data, not coverage.

## 5. shadcn's linter, proof of concept

[`@shadcn/lint`](https://github.com/shadcn-ui/lint) 0.2.5 has six rules: raw palette colours, arbitrary values, inline styles, classes Tailwind can't generate, classes built at runtime, and library components restyled through `className`.

- **Setup:** it's an optional tool in `tools/ui-lint/` (`npm run setup:ui-lint`), kept apart because its TypeScript parser needs TypeScript below 6.1 and motioncn uses 7.
- **Running:** the scan runs it on Tailwind v4 repos (`scripts/ui-lint.mjs`) and saves its findings with the commit. Otherwise the scan says why it didn't run.
- **Where findings go:** each finding attaches to the component or page screen whose code it's in, as typed findings with their own kinds and routes:
  - raw colours, arbitrary values and inline styles go to Autofix;
  - restyled components go to AI fix;
  - the other two are "Your call".
- **Reporting:** the Audit header says how many there are and how many are shown. Everything, including findings in files the canvas doesn't show, goes to the export as `code-checks.json`.
- **Results:** saas-starter 231 findings (192 on the canvas), landytech 84, Aspra 244, each in about 1.5s.
- **Caveat:** its token suggestions are uneven (`bg-orange-100` → `bg-muted`), so they're kept as hints and never applied on their own.

## Verified

- Typecheck and production build pass; 118 unit tests pass (23 new).
- Flows sweeps are unchanged: aspra 33, map3d 9, parcel 11, landytech 13 screens.
- saas-starter's code-only flows: all 6 screens render and are checked.
- No console errors on any canvas.

## Follow-up: isolated loading, and a decision per family

**One broken file no longer stops every component.** `parts.tsx` used to import every library file at once, so one file that failed to load (a syntax error, or an import that throws at load, like the server action that pulled in `dotenv`) left the whole project blank. Now (`src/preview/parts-loader.ts`):
- Each library file loads on its own. A file that fails breaks only its own components. Each of those renders as a failure that names the file and the reason, for example "Avatar comes from components/ui/avatar.tsx, which could not be loaded: [PARSE_ERROR] …". The reason is read from the dev server's error page, since the browser only says "failed to fetch".
- The checks list them as "doesn't render".
- A broken `specimens.tsx` no longer stops the canvas either: every component renders with no props, under a line that says why.
- A loading hiccup still reloads the frame once before calling it broken.

Tested on saas-starter by breaking `avatar.tsx` two ways (a syntax error, then a throw at load). Only Avatar failed, with the right reason, and the other 15 components and 6 screens rendered. After the file was fixed, Avatar rendered again.

**Deciding per family in the Audit** (`families.ts`, `family-decision.tsx`). Each consistency issue, and its pattern when it spans three or more components, shows the family ("Card uses, border · 10 of 12 have its own border; 2 differ") and one decision for all its members:
- **Align with the majority:** Autofix aligns them, even when the policy is "Report only".
- **Keep the difference** (with a reason): every member's issue is settled as intentional, and Autofix leaves it alone.
- **Make it a variant** (with a name): the issues go to AI fix, which is told to add the named variant and use it there.

A family without a decision follows the consistency policy. Decisions are saved in `review/families.json` and go into the export (`code-checks.json`, `familyDecisions`). Consistency issues are now titled by family and property ("Card uses: border differs from the family"), so two on one screen read apart.

Also fixed: Autofix aligned only the first property of a class list that differed in two (border and shadow).

Tested in the sandbox by giving 2 of saas-starter's 12 Card uses `border-0` (one also `shadow-none`). The Audit showed both families. Each decision was saved, and Autofix's dry run followed it: kept → only the shadow is changed; variant → AI fix with the name; align → both. The clone was restored afterwards.

## Not done yet

- Applying the linter's own suggested fixes as an Autofix.
- Answering a Next app's own `/api` calls from recordings, as plain-page apps already do.
- Code-only flows within a page (dialogs, tabs).
- The pattern-level family control is in place but untested on a real repo: no tested repo has a family that differs in three or more components.
