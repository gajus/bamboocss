---
'@bamboocss/node': patch
'@bamboocss/vite': patch
---

A production build no longer writes a component's class string as its atoms where a file outside `include` renders the
component many times, as a benchmark's harness globbing its cases with `import.meta.glob` and rendering each a thousand
times does.

- The render graph read the inventory alone and took a component nothing there renders to be a page, rendered once, so
  each of its elements got the atoms rather than one compound class. css-in-js-bench's lanes include their cases alone,
  and 1.68.0 grew the markup of its button case 50%.
- The graph now also reads the root's other files whose text reaches into the inventory, by a relative path, an alias, a
  `#` import or a glob, directly or through one another, for what they render of it. Every build of an app reads the
  same: a package's name is not followed, since a server's bundle names a workspace package it leaves external, and the
  folders the config writes to are left out only to spare reading bundles.
- What an `eager` `import.meta.glob` reads of each module it matches now runs an unknown number of times, as what a bare
  `import()` loads does, and each module a lazy glob loads is a page of its own, as one `lazy()` loads is.
- A production app's build reads the 4,052 files of its root outside the inventory, 0.18 s once per build with listing
  them, and writes no class differently.
