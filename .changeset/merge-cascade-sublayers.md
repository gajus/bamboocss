---
'@bamboocss/core': patch
'@bamboocss/vite': patch
---

Utility sublayers whose order decides nothing share one cascade layer, so a production app's stylesheet declares 540
layers inside `utilities` where it declared 2,337.

- Each utility rule still goes into a sublayer keyed by its specificity, condition and property priority, and most of
  the orders those keys give decide nothing: a rule setting `color` and one setting `margin` never compete. Two
  sublayers now go into different layers only where they hold rules of the same specificity that set one value of one
  element or one pseudo-element of it: the same property, a shorthand and its longhand, a logical property and a
  physical one it can resolve to, or an alias. Where one is more specific, specificity decides as the order did, and
  they share a layer.
- Layers are named by position, `@layer u0, u1, …, important;`, and a minified sheet names the important layer by its
  position too. Nothing resolves differently: the cascade model that pins the winner of every competing pair in a corpus
  ranks the layers as it ranked the sublayers, and in a production app's sheet Chrome's longhands take the same winners
  in every writing mode.
- Merging a compound's rules runs over a layer, and splitting a sheet per chunk keeps two classes an element carries
  together in one sheet only where they compete in one layer, rather than wherever they shared a sublayer.
- On a production app, the stylesheet is 2.7% smaller, 2.1% gzipped and 1.5% under brotli, with 81 fewer rules. Chrome
  looks each layer up by name among its siblings one at a time, when it reads a sheet's rules and again when it orders
  every sheet's layers, which it does over whenever a sheet is added. Applying that app's sheet to its home page takes
  2.3 ms (7%) less, and adding a tenth chunk sheet, each declaring every layer, takes 1.0 ms rather than 11.5. A full
  style recalculation of the page is unchanged.
