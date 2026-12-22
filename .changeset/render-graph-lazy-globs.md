---
'@bamboocss/node': patch
'@bamboocss/vite': patch
---

A production build again reads each module a lazy `import.meta.glob` loads as a page of its own, as 1.68.0 did, so a
class string one element of that page carries is written as its atoms rather than as a compound class.

- 1.68.1 took what any glob reads of a module to run an unknown number of times a page, which holds for an `eager` one
  alone. Everything a router's pages or an app's modals render kept a compound where they are loaded through a glob.
- What two of those pages render once each renders once, as each loader is called for the one page it loads. What an
  `eager` glob reads keeps its compounds.
- A production app opening its modals this way writes 13,173 compounds where 1.68.1 wrote 14,131, and 724 chunk sheets
  where it wrote 791, 281 KB smaller together. Each of its 10,028 modules compiles to what it did under 1.68.0.
