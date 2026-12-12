---
'@bamboocss/node': patch
'@bamboocss/vite': patch
---

Production builds can drop an exported style's runtime registration when the bundler removes the export. Bamboo writes
the compiled class directly where an intrinsic JSX element reads an exact imported style. Styles passed to components or
merged at runtime keep their registrations and the CSS rules they need.
