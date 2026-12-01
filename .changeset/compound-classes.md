---
'@bamboocss/node': minor
'@bamboocss/vite': minor
---

Write one class for a class string only an element reads, in production builds. `<div className={css({ … })}>` used to
carry one atom per declaration; the markup now carries one class, and the stylesheet adds it to every rule its atoms
have, so the element matches the same rules in the same cascade sublayers and order and renders the same.

A string is compounded where it reaches nothing but the `className` or `class` of an element: written there, chosen by a
condition, joined by a template, or bound to a module-scope `const` nothing exports whose every read is one of those or
an argument of a `cx()` the compiler composes; from `css()`, patterns, `cx()` and recipe calls alike. A string handed to
a component, exported, or joined by a `cx()` left to the runtime keeps its atoms, which `cx()` merges by. A component's
`cx(styles, className)` on an element, with `className` a plain name, compiles to
`className ? cx(atoms, className) : compound`. A `cx()` written out per combination, and a recipe's lookup table, write
what every combination shares as one compound and the rest of each as another.

On the css-in-js benchmark's lane, the server-rendered HTML of `product-grid` at 400 cards went from 795 KB to 251 KB,
of `realistic-button` at 1,000 from 690 KB to 159 KB, of `tabs` from 621 KB to 152 KB, and the stylesheet each page
needs got smaller too (1,871 to 1,311 gzipped bytes for `product-grid`). The documentation site's 87 prerendered pages
went from 1,518 KB to 1,363 KB gzipped, its stylesheet from 14,842 to 14,524 gzipped bytes. Rendered in Chromium, every
element had the same computed style as with atoms: each benchmark case at three widths with `:hover`, `:focus` and
`:active` forced, and eight of the site's pages at two widths, before and after hydration.

The dev server writes atoms. Set `compoundClasses: false` in the Vite plugin options to write atoms in builds too.
