Script order reproduction: use script-order.html as index.html and script-order.js as app.js in the original page fixture. Native order should be inline-before,external,inline-after. The preview runs all external scripts before all body inline scripts and produces inline-before,inline-after. Its self-check still returns ok:true.

Theme reproduction: add two config themes/appearances with attrs data-theme=broken and data-theme=safe. Add :root[data-theme="broken"] main { width:600px; }. Check Phone in Broken then Safe. The same-width pass removes Broken evidence without a source change.
