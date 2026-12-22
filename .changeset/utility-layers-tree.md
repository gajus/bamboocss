---
'@bamboocss/vite': patch
---

An application's build writes the cascade layers inside `utilities` as a tree, which makes the sheets of lazy and
per-page chunks less than half their size and lets Chrome apply a page's CSS faster.

- The first nine layers stay where they were, `u0` to `u8`, and the rest go inside `u9`, nine to a layer: what was `u92`
  is `u9.b.a.c`. Each sheet says the order at each level as far as the last layer it uses, so the browser can still load
  a page's sheets in any order. A sheet of nine layers or fewer changes in the statement ordering them alone, if at all.
- Each chunk's sheet used to list every layer for the few it holds. A production app's 724 chunk sheets are 1.48 MB
  together where they were 3.24 MB, and the CSS of a page is 2.7% smaller at the median and 11% smaller at the 90th
  percentile under brotli.
- Chrome looks a layer up by name among its siblings, one at a time. It parses and applies the 34 sheets of that app's
  home page and styles the page for the first time in 12.5 ms where it took 18.6. Later restyles take as long as before,
  and every element computes the same styles.
- Where a library's sheet with no mixins came first in the application's CSS, the application's mixins ranked above the
  first utilities. They now rank below all of them, as they do without the library.
- The dev server, a library's build and a build with `pruneCss: false` write the layers side by side as before.
