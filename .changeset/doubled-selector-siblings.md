---
'@bamboocss/vite': patch
---

In a production build, a selector naming an atom in more than one place — `&&`, `&& > *`, `_dark` with `&&`, `& + &` —
is no longer rewritten with an `:is()` listing the atom and every compound class holding it at each place, which a
browser cannot file under a class and so checks against every element on each style recalculation. Where every place is
on one element, each compound gets a selector of its own, `.compound.compound`; where they are on two, as in `& + &`,
the selector is written once for each compound at the element it matches and keeps the list at the other. Chrome
restyled a production app's home page, 2,300 elements, in 5.1 ms instead of 22.3 ms, with every computed style the same
and the stylesheet the same size within 0.1%.

- A sheet pruned a second time, as when a framework copies one environment's sheet into another, comes out the same
  instead of nesting `:is()` inside `:is()`.
- A class under `:not()` or `:nth-child(… of)` is listed with its compounds instead of being replaced by each:
  `.x:not(.compound)` matched an element carrying another compound of the atom, which `.x:not(.atom)` did not.
- Where an atom and its compound classes number more than 32, `& + &` keeps the list at each element, since writing it
  once for each grows with the square of their number.
