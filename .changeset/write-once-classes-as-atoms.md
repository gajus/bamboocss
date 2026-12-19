---
'@bamboocss/vite': patch
'@bamboocss/node': patch
---

Write a class string that only one element of a page carries as its atoms rather than as a compound class, in a
production build with compound classes.

A compound adds a selector beside each of its atoms to a stylesheet that every page loads, and saves only the element
carrying it a few bytes. Before compiling, the build reads which components each module renders and how often: once for
each element naming one, many times inside a list's callback, and as often as the most of any branch for elements a
condition chooses between. A string reaching only elements rendered at most once a page is then written as its atoms.

- A component handed to a prop or render callback, or a string handed to a prop other than `className`, keeps the
  compound.
- A component `lazy()`, `loadable()` or `dynamic()` loads is counted where it is rendered, however the loader's function
  picks the export: `() => import('./Card')`, `.then((m) => ({ default: m.Card }))`,
  `async () => ({ default: (await import('./Card')).Card })`, a body awaiting the module into a name before its
  `return`, or loadable's `resolveComponent`. A loader choosing between modules, or importing through a helper, keeps
  the compounds of every export of what it loads.
- A page writing more than 3% of the project's element classes, such as a layout or one of a site's few pages, keeps its
  compounds, since its classes are written into every view's HTML.
- On a production app with 884 pages, the sheet is 11.7% smaller under brotli and 14% smaller gzipped. Its pages' HTML
  is 0.68% larger under brotli. A documentation site's output is unchanged.
- Reading the graph takes about 0.4 s for 10,000 modules, once per build. The dev server, and a build with
  `pruneCss: false`, are unchanged.
