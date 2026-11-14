# Fresh-repo onboarding: landytech-wealth-case-study

14 November 2026 · `canvas-onboarding` · sandbox only (clones in the scratchpad; the repo was only read)

The first end-to-end onboarding of a repo the canvas had never seen. It was started from **Add a project** in the UI, with nothing set up beforehand. The repo is a React 19 + Vite 7 + Tailwind v4 + shadcn app with React Router. It has a staff workspace and a client portal, a store that fetches its own data, and two brand themes on `[data-theme]`.

## Result

| Run | What it showed |
|---|---|
| 1 (UI, as shipped) | Finished on its own. 19 of 19 components rendered after the AI wrote sample content, and it reported 28 of 28 flow screens reached. On the canvas, though, 13 of 14 flow screens were blank, and it found 1 theme and 1 token. |
| 2 (fixes 1–6) | Two brand themes, 101 tokens, 25 library components. Screens that could not be reached now failed with a precise reason and were left out. The flows started in the wrong place. |
| 3 (fixes 1–8) | 26 of 26 components render. 4 flows, 26 of 26 screens reached, all 13 rendering real app content on the canvas, with their accessibility issues listed. Both themes switch the colours. |

## What was wrong, and fixed

1. **A flow check passed on a page that was not the app.** Pressing a link swaps the route, and the link leaves the page. When the next step's control was missing, the drive pressed the previous control again. That control was now a removed `<a href>`, which the browser followed itself, out of the preview. The frame then loaded motioncn's own playground at that URL, and the check saw something visible and passed it. Fixes: the drive presses the previous control again only while it is still on the page (`drive.ts`). The preview blocks any navigation out of itself and reports it as a render failure (`preview/main.tsx`, Navigation API).
2. **The self-check stopped before a driven screen's steps finished.** It stopped 8 seconds after the first accessibility result, so a missing control was reported as "renders nothing visible" instead of "could not press …". It now waits for the drive's own result (`selfcheck.mjs`).
3. **Brand themes on a data attribute were missed.** `[data-theme="alder"]` alongside `:root, [data-theme="landytech"]` is now an appearance of the app theme, named from its value (`detect.mjs`).
4. **Tokens in an imported stylesheet were missed.** The scanner now follows the stylesheet's own `@import`s and accepts `:root` in a selector list (`css-tokens.mjs`). It also stops at the end of `:root`. Before, a `.dark` block after it could be read as part of it: next-template had 40 tokens, which were really 20 counted twice.
5. **A long shared kit file was taken for a screen.** `wealth-ui.tsx` (419 lines, imported by 6 pages) was over the 400-line cutoff. A file that 3 or more files import, and that exports 3 or more components, is now library (`setup.mjs`).
6. **The whole-app screen routed only part of the app.** The AI is now asked to keep every route, in a memory router when the app uses a browser router (`ai.mjs`).
7. **The flows did not know where they start.** The AI is now told to read what `screen-app` renders first, and to press through a landing page when there is one (`ai.mjs`).
8. **A missing clone folder read as "git not found".** `--into <dir>` is now created if it does not exist (`onboard.mjs`).

Fixes 3–5 were compared old against new on every existing project. The library and themes are unchanged, and tokens are unchanged apart from next-template's correction. The flows sweeps are unchanged: aspra 33 (28 with no failures, 5 to check by eye), map3d 9, parcel 11.

## Also seen, not changed

- One AI-written sample portalled into an element that also had text in it (a React warning). It was fixed in the sandbox project only, since it is generated content.
- Without AI (`--no-ai`), the whole-app screen fails with "No preview named “screen-app”". That is expected, but the message could say it needs the AI step.
- The Foundations swatches show the root variables only, not the Alder brand's.
- Two shadcn parts in the repo (Badge, Tabs) are imported by nothing. They are left out of the library, on purpose.

## Not covered

A private repo, a monorepo with several apps, a non-React app, and real backends. The case study fetches only its own JSON.
