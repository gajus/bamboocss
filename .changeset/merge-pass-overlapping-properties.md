---
'@bamboocss/vite': patch
'@bamboocss/core': patch
---

A production build no longer changes which declaration wins on an element carrying two classes that set one value
through different properties, as `borderTop` and `borderColor` both set the top border's color.

- Merging a compound's rules into one moved its declarations to the first of them, past rules of other classes in
  between. It kept a rule in place only where its run set the same property under another condition, so `border-top`
  moved past `border-color`, `gap` past `grid-gap`, and the later of each pair, which won, became the earlier. Replayed
  through a production app's sheet, the pass reversed 3,055 pairs of competing rules that `cx` does not keep off one
  element.
- The merged rule still goes where the first of the rules it merges was, and a rule now merges only where none of the
  rules it would pass on the way holds a declaration competing with one of its own as specifically, on the same element
  or pseudo-element: the same property under another condition, as before, or a shorthand and its longhand, a logical
  property and a physical one it can resolve to, or an alias and the property it stands for. One property under one
  condition through one `cx` merge key still merges, since no element carries two classes setting it.
- What competes is read from Chromium's property data (`propertiesCompete` and `propertyFootprint` in
  `@bamboocss/core`), and checked against the longhands Chrome sets for each of 230 shorthands. The app's sheet holds
  107 more selectors (0.1%) than merging without it, for the rules that stay, and 0.04% more bytes under brotli. Keeping
  every rule that shared its run with a competing one instead would have cost it 2,208.
