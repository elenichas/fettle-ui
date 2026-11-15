# Disposable preview fixture

These three source files reproduce F03. Copy them to a temporary folder outside the app, initialize it as a git repository on `main`, and connect that folder from a disposable motioncn checkout. The audit used the CLI with `--no-ai --id audit-fixture --server http://localhost:5188` to avoid depending on AI generation. Open its Screens page.

The baseline generates `page.mount: {}`. The preview's requests for `styles.css` and `app.js` return 404. Run audit does nothing, although the static heading appears and the built-in self-check reports success.

For the separate module-script case, set the disposable generated config's `page.mount` to `{ "/": "" }` and restart the dev server so the assets return 200. Change the HTML script to `type="module"`, and prefix the JavaScript with `export const marker = true;`. Reload the document fully. The baseline preview recreates that script as a classic script and logs `SyntaxError: Unexpected token 'export'`; the button remains inert. Restoring the classic source script makes Run audit update the status.

For F01, use the working classic-script variant with the test-only root mount and add `main { width: 600px; }`. Visit Screens at Phone, wait for results to save, then open Audit. Visit Screens at Desktop, wait for results to save, then return to Audit. The saved phone overflow disappears even though the source is unchanged.

All changes above belong only in a disposable copy. Source fixtures have been retained here so these scenarios can be repeated after fixes.
