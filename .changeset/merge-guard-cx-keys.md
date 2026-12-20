---
'@bamboocss/vite': patch
---

A production build no longer changes which declaration wins on an element carrying two classes that set one property
under one condition through different `cx` merge keys, as `srOnly` and `position` both set `position`, and `_before` and
`&::before` both style `::before`.

- Merging a compound's rules into one moved its declarations past rules of other classes in between, and it took one
  property under one condition to be set by one class of an element at most. The runtime `cx` keeps one class per merge
  key, not per property, so an element can carry two classes setting `position`, and the merge reversed 189 pairs of
  such declarations in a production app's sheet.
- A rule now merges past a rule setting its property under its condition only where both set it through the same key.
  The key is read off the atom a rule names, and in a rule naming compounds alone, off what their atoms set in the sheet
  before the prune removed them, so a sheet pruned twice in one build still comes out as once.
- The app's sheet keeps 189 more selectors (0.2%), 0.03% more bytes gzipped and 0.01% more under brotli, and its prune
  takes about a fifth longer, 0.5 s against 0.42.
