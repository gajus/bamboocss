---
'@bamboocss/vite': patch
---

Read a stylesheet a build left unminified, or one esbuild minified after LightningCSS, as a minified one is read.

- Pruning misread every class after the first of a selector list written with a space after each comma, as a sheet left
  unminified can write one. It kept unused atoms there, or failed the build saying a class it had kept had no rule.
- With `pluginLightningcss()` on Vite 7 or earlier, whose CSS minifier is esbuild, a sheet whose utilities sit in one
  sublayer comes out as `@layer utilities.s010-c0-p3000{…}`, which neither pruning nor `splitCss` read as the utilities
  layer, and the build failed saying its classes had no rule.
