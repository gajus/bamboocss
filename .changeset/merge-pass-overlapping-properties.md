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
- A rule now stays where it is wherever a declaration of it competes with one of another rule as specific, on the same
  element or pseudo-element: the same property under another condition, as before, or a shorthand and its longhand, a
  logical property and a physical one it can resolve to, or an alias and the property it stands for. One property under
  one condition still merges, since no element carries two classes setting it.
- What competes is read from Chromium's property data (`propertiesCompete` and `propertyFootprint` in
  `@bamboocss/core`), and checked against the longhands Chrome sets for each of 230 shorthands. The app's sheet holds
  2.5% more selectors for the rules that stay, and 0.2% more bytes under brotli.
