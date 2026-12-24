---
'@bamboocss/vite': minor
---

Production builds keep more descendant and sibling rules in the chunks that use them. When a utility targets a list of
equally specific tags or classes, Bamboo can emit direct selectors such as `.grid > td, .grid > th` for
`.grid > :is(td, th)`. This can reduce style recalculation at the cost of a slightly larger stylesheet.

Enable `reportSelectors` to see which source files contribute the most universal or positional selectors to the entry
stylesheet, with example selectors and call sites.
