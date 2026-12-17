---
'@bamboocss/vite': patch
---

In a production build, an atom whose rule styles an element other than the one carrying its class — written under
`& > *`, `& svg`, `_icon`, or `& ~ p` with `_hover` — is no longer folded into the compound class written for an
element's class string. The element carries it beside the compound, as it is. A compound stood for one by a selector of
its own in the atom's rule, `._compound > *`, which names no class of the element it matches: Chrome files such a
selector under that element's tag or attribute, or nowhere, and checks it against every element there is on each style
recalculation, and the sheet held one for every compound of the atom. A production app's sheet held 2,800 of them, and
its home page of 2,300 elements restyled in 12.5 ms instead of 14.6 ms without them, with every computed style the same.
Compressed, the stylesheet came out 3 KB smaller, and the page's markup 0.2 KB and its scripts 2 KB larger.

- A runtime `cx()` written out whole leaves such an atom out of the compound of each combination, and a join of an
  imported style is handed the compound its module writes.
