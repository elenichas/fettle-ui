# Project canvas: product review and competitive analysis

13 November 2026

## Recommendation

Position this product as **a workspace for finding and fixing UI inconsistency in an existing React app**.

The most promising workflow is: inspect the real UI → identify the owning component or usage → see affected screens → approve a focused change → verify the result in the repository.

The canvas is useful because it makes relationships visible. The value customers would buy is less time investigating and repairing UI problems, with evidence that the repair worked.

Visual editing, real code components, AI assistance, component discovery, and agent context are already offered by competitors. The opportunity is to combine these into a particularly effective repair workflow. That is a positioning hypothesis to validate, not a claim that nobody else can do it.

## Scope and evidence

Reviewed the local project canvas, excluding the first animated-components playground. Inspected Foundations, Components, Review, the consolidation panel, and User flows in the browser at 1280 × 800, plus the implementation of scanning, findings, ownership, reach, drafts, decisions, and repository application. The live example was Aspra Milos: seven flows and 33 screen instances, with nine navigation transitions listed as not mapped. These are observations of this example, not measures of general scanner accuracy.

This is a product and UX review supported by source inspection. I did not execute autofixes, AI fixes, repository application, or merges. Those capabilities were assessed from code; their end-to-end reliability remains unverified. One automated double-click on a flow title timed out, so that interaction was not verified. Competitor research uses public first-party pages and documentation, not hands-on account trials. Vendor capabilities below are documented claims, not independently benchmarked results.

Existing draft plans in `docs/plans/` were considered as proposals, not shipped features. No implementation changes were made for this review.

## What works well

**The real app supplies the evidence.** Viewing production components, local helpers, and screens together is useful when a team has an imperfect component library. The product can expose what exists outside the intended system rather than only showing carefully maintained examples.

**Consolidation is a strong product feature.** Review groups hand-written buttons by type and appearance, shows their states, and lets a reviewer choose an existing component, a new variant, a new component, or an intentional exception. That turns “these look inconsistent” into a specific implementation decision. Preserving states as states rather than counting each as a duplicate is particularly useful.

**Ownership and reach connect diagnosis to action.** The code distinguishes a problem in a reusable component from a problem introduced by a caller. It also links components to usages and flow screens. These relationships can answer the expensive questions: “Where should this be fixed?” and “What else needs checking?” See [routing.tsx](../src/project/routing.tsx), [owners.ts](../src/preview/owners.ts), and [flows.ts](../src/project/flows.ts).

**The product acknowledges incomplete coverage.** Assumed previews, excluded code, and unmapped transitions are visible. Keep this transparency as coverage expands.

**Different repair methods serve different needs.** Manual adjustment, deterministic rules, and AI fixes are sensible options. Drafts, history, and an original-view comparison help a reviewer evaluate the result. These become compelling when attached to one clear issue and an explicit verification step.

## Product problems to resolve

| Priority | Finding | Why it matters | Recommended change |
|---|---|---|---|
| P0 | Evidence labels overstate certainty | “AA pass” appears beside known keyboard/focus findings. A checked preview is narrower evidence than WCAG conformance | Use “No failures in automated checks,” with rule coverage, viewport, state, commit, and timestamp. Keep manual findings open until explicitly resolved |
| P0 | “Verified” is not backed by its stated conditions | `statusOf()` returns verified when an applied record is merged. The tooltip additionally promises rescanning and passing live checks | Separate Merged, Rechecked, and Verified. Verification must reference the merged commit and required checks |
| P1 | The initial view is too small for review | Foundations opened at 32%; flows at 26%. The overview is visible, but text and controls are difficult to read | Start with a readable selected item or issue queue; offer Fit overview as a deliberate action. Keep findings in an unscaled panel |
| P1 | Review mixes several jobs | New code, duplicate consolidation, proposals, and exclusions compete for attention | Add a queue with issue type, impact, affected screens, owner, and status. Keep canvas exploration beside it |
| P1 | Project setup requires bespoke work | “Add a project” asks the user to involve an agent; the example needs config, preview renderers, and traced flows | Offer a guided connection check, automatic inventory, a first working preview, and explicit setup failures. Measure time to first useful finding |
| P1 | Reviewer decisions are browser-local | Decisions and consolidation plans use localStorage, which limits team review and continuity | Persist versioned decisions with stable issue IDs, reviewer identity, rationale, and links. Export alone does not provide collaboration |
| P1 | Applying a fix does not establish that it works | The apply handler asks an agent to edit, then stages and commits. It does not itself run build, typecheck, or interaction checks | Show the diff, run repository checks, rerender affected screens, and attach results before marking the repair complete |
| P2 | Counts and navigation are ambiguous | The sidebar showed Components 39 while the Components page showed 37; Components and User flows navigation is duplicated | Define what each count measures and use one navigation hierarchy: project → work area → section |
| P2 | Findings can become stale or misleading | Human-authored findings coexist with live scans; finding classification uses text matching | Give each issue a stable check ID, evidence source, scope, and freshness. A new render should not silently resolve an unrelated human finding |

The verification mismatch is concrete: [review-model.ts](../src/project/review-model.ts) assigns the status from `applied.merged`; [vite.canvas.ts](../vite.canvas.ts) computes merged using Git ancestry. Neither condition proves the checks pass. This should be fixed before making stronger trust claims.

The Aspra findings themselves are not defects in this canvas. They are evidence the canvas presents. However, showing a positive badge next to an unresolved finding without explaining the different evidence sources is a defect in the review experience. Likewise, the example's 44px target is a project requirement; it should be labelled separately from the automated accessibility rules.

## Competitors and lessons

### 1. Onlook — close competitor for visual editing of existing code

Onlook describes a visual canvas using real React components, design tokens, and repository code, with AI generation and restructuring. This substantially overlaps the product’s visual-editing story. [Source: Onlook for React](https://www.onlook.com/for/react).

**Learn:** make selection, source navigation, and immediate feedback feel straightforward. Explain the user’s task before explaining the canvas architecture.

**Differentiate:** lead with finding and resolving inconsistency across existing usages and journeys. “Real components on a canvas” is already a shared promise.

### 2. Builder Code, formerly Fusion — close competitor for design-to-repository workflows

Builder Code connects existing repositories and design systems, combines visual editing with generation, and delivers changes through pull requests. It explicitly supports cross-functional contribution through established Git review. [Source: Builder Code concepts](https://www.builder.io/c/docs/key-concepts-builder-code).

**Learn:** make the change’s destination obvious. A reviewer should understand what is a draft, what is on a branch, what is in a PR, and what has merged.

**Differentiate:** specialize in evidence-driven repairs to existing UI: a bounded issue, an owning component, affected screens, and verification. Avoid competing primarily on broad feature generation.

### 3. Piny — close competitor for local visual refinement and agent targeting

Piny offers React visual editing, JSX/component navigation, side-by-side widths, history, and copying element context for an existing coding agent. Its public page also presents agent-assisted installation. [Source: Piny](https://getpiny.com/).

**Learn:** reduce the first useful interaction to selecting an element and making a clear change. Support the agent the team already uses.

**Differentiate:** local inspection, manual editing, responsive previews, and agent briefs are useful baseline capabilities. Build value around cross-screen diagnosis, consolidation decisions, and demonstrated resolution. The current Claude-specific fix path narrows adoption unnecessarily.

### 4. Storybook + Chromatic — the strongest benchmark for verification

Storybook defines component states and interactions. Chromatic compares rendered snapshots against baselines and runs accessibility regression checks with Storybook and axe. Its documentation also describes Playwright and other integrations, so it should not be treated as limited to isolated components. [Sources: visual testing](https://www.chromatic.com/docs/visual/), [accessibility testing](https://www.chromatic.com/docs/accessibility/).

**Learn:** establish reproducible fixtures, explicit baselines, branch context, and accepted changes. A passing check needs a defined scope.

**Differentiate:** make investigating and repairing a failure easier, particularly when several screen symptoms share one owner. Integrate existing stories and test results rather than requiring teams to replace their testing stack. Root-cause thinking alone is not unique: Chromatic already explains the value of fixing component-level causes.

### 5. UXPin Merge — adjacent competitor for designing with production components

Merge brings code components into the design editor through Git or Storybook. Its documentation explains both direct and wrapped integrations, including the maintenance tradeoffs. [Source: connect your library](https://www.uxpin.com/docs/merge/merge-connect-your-library/).

**Learn:** component APIs, props, and prepared states make code components usable by designers. Be candid about integration effort and wrappers.

**Differentiate:** serve teams whose system is still incomplete: local helpers, raw buttons, inconsistent tokens, and missing states. Help them establish canonical components from the running app, then maintain them.

### 6. Knapsack — close competitor for component discovery and system organization

Knapsack documents code scanning, automatic component discovery, live updates, configurable renderers, and several frameworks. Component inventory is therefore not an exclusive advantage here. [Source: Code Sources](https://docs.knapsack.cloud/code-sources).

**Learn:** use configuration and discovery to minimize per-component setup; make component data reusable across the workspace.

**Differentiate:** connect an inconsistency in a rendered screen to a specific consolidation decision and verified source change. Prove that workflow on small React teams before pursuing multi-framework breadth.

### 7. Supernova — close competitor for design-system intelligence and agent context

Supernova’s current material includes codebase scanning, component APIs and usage, adoption measures, design/code connections, and scoped MCP distribution. Its automation material also covers delivering design-system data to code. [Sources: system management](https://www.supernova.io/design-system-management), [code automation](https://www.supernova.io/code-automation).

**Learn:** the system needs structured relationships, ownership, useful adoption measures, and reliable information for agents.

**Differentiate:** focus on a live repair session with inspectable before/after behavior across journeys. Neither “a graph of your system” nor “context for agents” is enough by itself to distinguish the product.

These are overlaps in documented product focus, not a feature-completeness ranking. The research does not establish that any competitor lacks a capability merely because its public page does not mention it.

## The differentiation to build

**Suggested promise:** “Find UI inconsistencies in your React app, fix the right component, and verify every affected flow.”

**Initial user:** a design engineer or frontend lead maintaining an existing React/Tailwind product with duplicated UI and limited design-system capacity. AI-assisted development may increase the need, but that demand should be tested in interviews.

The signature experience should be a single understandable case:

1. Open a ranked issue: several list rows appear to express the same interaction with inconsistent styles.
2. See the actual usages, states, source locations, and why they were grouped. Mark legitimate exceptions.
3. Choose an existing component or approve a new canonical component and variants.
4. Preview the change across affected screens and widths. State which usages are inferred, traced, or not rendered.
5. Create a reviewable source diff and run the required checks.
6. After merge, rerun against that commit and retain the evidence of resolution.

The defensible asset would be the quality of this evidence: accurate ownership, reproducible states, reliable impact links, preserved exceptions, and a history of accepted decisions. A graph can represent those relationships internally; users should encounter it when it helps answer a question.

Local operation is useful for adoption, but it is not automatically a privacy differentiator. AI fixes currently invoke an external CLI; the product needs an accurate account of which data leaves the machine before making privacy promises.

## Delivery priorities

| Sequence | Deliverable | Evidence of success |
|---|---|---|
| First | Honest check/status labels, readable detail view, clear count definitions | A new reviewer can explain what passed, what remains unknown, and where the change lives |
| Next | Guided setup and stable issue records, with source and freshness | A second and third unfamiliar repo reach a useful preview without hand-written app-specific setup dominating the process |
| Then | One complete consolidation-to-verification workflow | A reviewer resolves a real duplicate pattern, reviews the diff, and sees affected flows checked at the resulting commit |
| After that | Shared review, baseline history, existing test integrations, agent adapters | Two people can resume the same review and reproduce the same evidence |
| Later | Rich journey graph, Figma parity, analytics, broader frameworks | Add when observed user tasks require them and the repair workflow is already reliable |

The existing journey-map and audit plans fit this direction. Prioritize stable issue identity and a usable review queue first. A compact map that shows the selected issue’s affected screens is likely more useful initially than a large graph of everything. Before/after evidence is valuable earlier than experimentation or business analytics.

## Validation and commercial hypotheses

Run pilots with five small React teams using their own repositories. Have each team investigate one inconsistency with its usual tools and one comparable issue with this product. Capture setup time, time to locate the correct owner, accepted fixes, incorrect groupings, missed usages, and regressions. A small pilot can identify workflow failures; it cannot establish market-wide ROI.

Measure **time to a verified resolution**, including review and checks, rather than number of issues discovered. Also measure how often a suggested root cause is accepted, how much setup requires expert intervention, and whether teams return for the next review. Define verified resolution before counting it.

Test a free local inspection tier and a paid team workflow for shared decisions, history, and verification. This is a packaging hypothesis, not a pricing recommendation. Piny already offers free inspection, making inspection alone a difficult basis for a paid product. Interview the frontend lead or design-system owner about budget and willingness to pay before choosing seat, project, or usage pricing.

The strongest demo is one repair made well: discover a repeated UI problem, show why it belongs to one component, preserve valid exceptions, and produce a checked change across the affected journey.
