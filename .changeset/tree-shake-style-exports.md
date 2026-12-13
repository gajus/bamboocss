---
'@bamboocss/node': patch
'@bamboocss/vite': patch
---

Production builds can drop an exported style's runtime registration when the bundler removes the export. Bamboo writes
the compiled class directly where an intrinsic JSX element reads an exact imported style, unless the style is read
through a package whose `sideEffects` lets the bundler drop it. Styles passed to components or merged at runtime keep
their registrations and the CSS rules they need. A `vite build` of one environment that writes no SSR manifest also
drops the rules only a removed export needed; a run of several `build()` calls sharing the plugin keeps them, since a
later build can render what an earlier one removed.
